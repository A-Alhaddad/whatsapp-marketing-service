import { createHash, randomUUID } from 'node:crypto';
import { MetaError } from './meta.mjs';

export class InputError extends Error {
  constructor(code, status = 422) { super(code); this.status = status; }
}
export function phone(value) {
  const result = typeof value === 'string' ? value.trim().replace(/^\+|^00/, '') : '';
  if (!/^[1-9]\d{7,14}$/.test(result)) throw new InputError('international_phone_required');
  return result;
}
function components(value = []) {
  if (!Array.isArray(value) || value.length > 20 || JSON.stringify(value).length > 30000) throw new InputError('invalid_components');
  return value;
}
export function campaignInput(input) {
  const template = input?.template;
  if (!/^[a-z0-9_]{1,512}$/.test(template?.name || '') || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(template?.language || '')) {
    throw new InputError('invalid_template');
  }
  if (!Array.isArray(input.recipients) || input.recipients.length < 1 || input.recipients.length > 500) throw new InputError('recipients_must_be_1_to_500');
  const seen = new Set();
  const recipients = input.recipients.map(row => {
    const to = phone(row?.to);
    if (seen.has(to)) throw new InputError('duplicate_recipient');
    seen.add(to);
    const consent = row.consent;
    const timestamp = Date.parse(consent?.at);
    if (consent?.granted !== true || typeof consent.source !== 'string' || !consent.source.trim()
      || consent.source.length > 200 || !Number.isFinite(timestamp) || timestamp > Date.now()) throw new InputError('marketing_consent_required');
    return { to, consent: { granted: true, source: consent.source.trim(), at: new Date(timestamp).toISOString() },
      ...(row.components ? { components: components(row.components) } : {}) };
  });
  return { template: { name: template.name, language: template.language, components: components(template.components) }, recipients };
}

export class Service {
  constructor(store, meta, config) { this.store = store; this.meta = meta; this.config = config; this.busy = false; }

  async create(input, key) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new InputError('idempotency_key_required');
    const normalized = campaignInput(input);
    const fingerprint = createHash('sha256').update(JSON.stringify({ ...normalized, dryRun: this.config.dryRun })).digest('hex');
    const existing = Object.values(this.store.state.campaigns).find(c => c.key === key);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new InputError('idempotency_conflict', 409);
      return { campaign: this.get(existing.id), replay: true };
    }
    if (Object.keys(this.store.state.campaigns).length >= 10000) throw new InputError('archive_data_before_more_campaigns', 409);
    await this.meta.assertTemplate(normalized.template);
    // Another request may have finished template verification while this one waited.
    const raced = Object.values(this.store.state.campaigns).find(c => c.key === key);
    if (raced) {
      if (raced.fingerprint !== fingerprint) throw new InputError('idempotency_conflict', 409);
      return { campaign: this.get(raced.id), replay: true };
    }
    const campaign = { id: randomUUID(), key, fingerprint, template: normalized.template,
      dryRun: this.config.dryRun, createdAt: new Date().toISOString(), cancelled: false,
      recipients: normalized.recipients.map(row => ({ ...row, id: randomUUID(), status: 'queued', error: null, messageId: null })) };
    this.store.update(state => { state.campaigns[campaign.id] = campaign; });
    return { campaign: this.get(campaign.id), replay: false };
  }

  get(id) {
    const c = this.store.state.campaigns[id];
    if (!c) throw new InputError('campaign_not_found', 404);
    const counts = {};
    for (const row of c.recipients) counts[row.status] = (counts[row.status] || 0) + 1;
    return { id: c.id, dry_run: c.dryRun, created_at: c.createdAt, template: c.template.name,
      processing: c.cancelled ? 'cancelled' : (counts.queued || counts.sending ? 'active' : 'finished'),
      counts, recipients: c.recipients.map(({ id, to, status, error, messageId, updatedAt }) =>
        ({ id, to, status, error, message_id: messageId, updated_at: updatedAt || null })) };
  }

  cancel(id) {
    this.get(id);
    this.store.update(state => {
      const c = state.campaigns[id]; c.cancelled = true;
      for (const row of c.recipients) if (row.status === 'queued') row.status = 'cancelled';
    });
    return this.get(id);
  }

  suppress(to, reason = 'owner_request') {
    to = phone(to);
    this.store.update(state => { state.suppressed[to] = { reason, at: new Date().toISOString() }; });
  }

  async tick() {
    if (this.busy) return;
    const campaign = Object.values(this.store.state.campaigns).find(c => !c.cancelled && c.dryRun === this.config.dryRun && c.recipients.some(r => r.status === 'queued'));
    if (!campaign) return;
    const row = campaign.recipients.find(r => r.status === 'queued');
    this.busy = true;
    try {
      if (this.store.state.suppressed[row.to]) {
        this.store.update(state => { state.campaigns[campaign.id].recipients.find(r => r.id === row.id).status = 'suppressed'; });
        return;
      }
      this.store.update(state => { state.campaigns[campaign.id].recipients.find(r => r.id === row.id).status = 'sending'; });
      let result;
      try { result = await this.meta.send(campaign, row); }
      catch (error) {
        this.store.update(state => {
          const current = state.campaigns[campaign.id].recipients.find(r => r.id === row.id);
          if (current.status !== 'sending') return; // A webhook may have already confirmed delivery.
          current.status = error instanceof MetaError && !error.uncertain ? 'failed' : 'unknown';
          current.error = error instanceof MetaError ? error.code : 'connection_uncertain';
          current.updatedAt = new Date().toISOString();
        });
        return;
      }
      this.store.update(state => {
        const current = state.campaigns[campaign.id].recipients.find(r => r.id === row.id);
        if (current.status === 'sending') current.status = result.simulated ? 'simulated' : 'accepted';
        if (!current.messageId) current.messageId = result.id || null;
        current.updatedAt = new Date().toISOString();
      });
    } finally { this.busy = false; }
  }

  webhook(body) {
    if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) return;
    for (const entry of body.entry) {
      if (String(entry.id) !== this.config.wabaId) continue;
      for (const change of Array.isArray(entry.changes) ? entry.changes : []) {
        const value = change.value;
        if (change.field !== 'messages' || String(value?.metadata?.phone_number_id) !== this.config.phoneId) continue;
        for (const message of Array.isArray(value.messages) ? value.messages : []) {
          const text = message.button?.payload || message.interactive?.button_reply?.id || message.text?.body;
          if (typeof text === 'string' && ['stop', 'unsubscribe', 'stop_marketing', 'إيقاف', 'ايقاف', 'إلغاء', 'الغاء'].includes(text.trim().toLowerCase())) {
            try { this.suppress(message.from, 'recipient_opt_out'); } catch (e) { if (!(e instanceof InputError)) throw e; }
          }
        }
        for (const receipt of Array.isArray(value.statuses) ? value.statuses : []) {
          if (!['sent', 'delivered', 'read', 'failed'].includes(receipt.status) || typeof receipt.id !== 'string') continue;
          const [cid, rid] = String(receipt.biz_opaque_callback_data || '').split(':');
          let campaign = this.store.state.campaigns[cid];
          let row = campaign?.recipients.find(r => r.id === rid);
          if (!row) {
            campaign = Object.values(this.store.state.campaigns).find(c => c.recipients.some(r => r.messageId === receipt.id));
            row = campaign?.recipients.find(r => r.messageId === receipt.id);
          }
          if (!row || campaign.dryRun || !['sending', 'unknown', 'accepted', 'sent', 'delivered', 'read', 'failed'].includes(row.status)
            || (row.messageId && row.messageId !== receipt.id) || (receipt.recipient_id && receipt.recipient_id !== row.to)) continue;
          const rank = { sending: 0, unknown: 0, accepted: 1, failed: 1, sent: 2, delivered: 3, read: 4 };
          if (rank[receipt.status] < rank[row.status] || (receipt.status === 'failed' && rank[row.status] >= 3)) continue;
          this.store.update(state => {
            const current = state.campaigns[campaign.id].recipients.find(r => r.id === row.id);
            current.status = receipt.status; current.messageId = receipt.id;
            current.error = receipt.status === 'failed' ? (receipt.errors?.[0]?.code || 'delivery_failed') : null;
            current.updatedAt = new Date().toISOString();
          });
        }
      }
    }
  }
}
