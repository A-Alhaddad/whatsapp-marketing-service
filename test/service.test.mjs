import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { Store } from '../src/store.mjs';
import { Service } from '../src/service.mjs';
import { Meta, MetaError } from '../src/meta.mjs';
import { configuration } from '../src/config.mjs';
import { server } from '../src/server.mjs';

const input = () => ({ template: { name: 'offer', language: 'ar', components: [] },
  recipients: [{ to: '+966500000000', consent: { granted: true, source: 'test-opt-in', at: '2026-01-01T00:00:00Z' } }] });
const baseConfig = { dryRun: false, phoneId: '111111', wabaId: '222222', token: 'fake-meta-token',
  apiKey: 'internal-test-key-12345678901234567890', appSecret: 'test-app-secret', verifyToken: 'test-verify-token', version: 'v23.0' };
function fixture(t, send = async () => ({ id: 'wamid.test' }), config = baseConfig) {
  const dir = mkdtempSync(join(tmpdir(), 'wa-standalone-test-'));
  const store = new Store(dir);
  const calls = [];
  const meta = { assertTemplate: async () => {}, templates: async () => ({ data: [] }),
    send: async (...args) => { calls.push(args); return send(...args); } };
  const service = new Service(store, meta, config);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  return { store, service, meta, calls, dir, config };
}
function webhook(config, receipt, extras = {}) {
  return { object: 'whatsapp_business_account', entry: [{ id: config.wabaId, changes: [{ field: 'messages',
    value: { metadata: { phone_number_id: config.phoneId }, statuses: receipt ? [receipt] : [], ...extras } }] }] };
}

test('configuration defaults to simulation; live mode requires all credentials', () => {
  assert.equal(configuration({ SERVICE_API_KEY: 'x'.repeat(32) }).dryRun, true);
  assert.throws(() => configuration({ SERVICE_API_KEY: 'short' }));
  assert.throws(() => configuration({ SERVICE_API_KEY: 'x'.repeat(32), DRY_RUN: 'false' }));
});
test('a repeated request and concurrent worker tick cannot duplicate an actual send', async t => {
  const f = fixture(t);
  const [a,b] = await Promise.all([f.service.create(input(), 'same-key-001'), f.service.create(input(), 'same-key-001')]);
  assert.equal(a.campaign.id, b.campaign.id);
  await Promise.all([f.service.tick(), f.service.tick()]);
  await f.service.tick();
  assert.equal(f.calls.length, 1);
  assert.equal(f.service.get(a.campaign.id).recipients[0].status, 'accepted');
  const changed = input(); changed.template.name = 'different';
  await assert.rejects(f.service.create(changed, 'same-key-001'), /idempotency_conflict/);
});
test('consent, international numbers, duplicate recipients, and maximum batch are validated before Meta', async t => {
  const f = fixture(t); let checked = false; f.meta.assertTemplate = async () => { checked = true; };
  for (const mutate of [x => { x.recipients[0].consent.granted = false; },
    x => { x.recipients[0].to = '0550000000'; }, x => { x.recipients.push(x.recipients[0]); },
    x => { x.recipients = Array(501).fill(x.recipients[0]); }]) {
    const value = input(); mutate(value);
    await assert.rejects(f.service.create(value, 'validate-001'));
  }
  assert.equal(checked, false); assert.equal(Object.keys(f.store.state.campaigns).length, 0);
});
test('unapproved marketing template prevents queueing', async t => {
  const f = fixture(t); f.meta.assertTemplate = async () => { throw new MetaError('template_not_approved_marketing'); };
  await assert.rejects(f.service.create(input(), 'template-001'), /Meta request failed/);
  assert.equal(Object.keys(f.store.state.campaigns).length, 0);
});
test('uncertain network result is never retried automatically', async t => {
  const f = fixture(t, async () => { throw new MetaError('connection_uncertain', true); });
  const { campaign } = await f.service.create(input(), 'unknown-001');
  await f.service.tick(); await f.service.tick();
  assert.equal(f.calls.length, 1);
  assert.equal(f.service.get(campaign.id).recipients[0].status, 'unknown');
});
test('definitive rejection is failed and is not retried', async t => {
  const f = fixture(t, async () => { throw new MetaError(131049); });
  const { campaign } = await f.service.create(input(), 'failed-001');
  await f.service.tick(); await f.service.tick();
  assert.equal(f.calls.length, 1);
  assert.equal(f.service.get(campaign.id).recipients[0].error, 131049);
  assert.equal(f.service.get(campaign.id).recipients[0].status, 'failed');
});
test('out of order or duplicate receipts do not regress delivery or create messages', async t => {
  const f = fixture(t); const { campaign } = await f.service.create(input(), 'receipt-001');
  await f.service.tick();
  for (const status of ['read', 'delivered', 'sent', 'failed', 'read']) {
    f.service.webhook(webhook(f.config, { id: 'wamid.test', recipient_id: '966500000000', status }));
  }
  assert.equal(f.service.get(campaign.id).recipients[0].status, 'read');
  assert.equal(f.calls.length, 1);
});
test('a receipt racing the send response stays delivered', async t => {
  let f;
  f = fixture(t, async (campaign, row) => {
    f.service.webhook(webhook(f.config, { id: 'wamid.test', status: 'delivered', recipient_id: row.to,
      biz_opaque_callback_data: `${campaign.id}:${row.id}` }));
    return { id: 'wamid.test' };
  });
  const { campaign } = await f.service.create(input(), 'racing-001'); await f.service.tick();
  assert.equal(f.service.get(campaign.id).recipients[0].status, 'delivered');
});
test('receipt for wrong account, number or message cannot modify a campaign', async t => {
  const f = fixture(t); const { campaign } = await f.service.create(input(), 'wrong-account-001'); await f.service.tick();
  f.service.webhook(webhook({ ...f.config, wabaId: '999' }, { id: 'wamid.test', status: 'read' }));
  f.service.webhook(webhook({ ...f.config, phoneId: '999' }, { id: 'wamid.test', status: 'read' }));
  f.service.webhook(webhook(f.config, { id: 'wamid.other', status: 'read', biz_opaque_callback_data: `${campaign.id}:${campaign.recipients[0].id}` }));
  assert.equal(f.service.get(campaign.id).recipients[0].status, 'accepted');
});
test('STOP webhook suppresses queued recipients and cancellation prevents sends', async t => {
  const f = fixture(t); const { campaign } = await f.service.create(input(), 'stop-001');
  f.service.webhook(webhook(f.config, null, { messages: [{ from: '966500000000', text: { body: 'إيقاف' } }] }));
  await f.service.tick(); assert.equal(f.service.get(campaign.id).recipients[0].status, 'suppressed');
  const second = input(); second.recipients[0].to = '+966500000001';
  const next = await f.service.create(second, 'cancel-001'); f.service.cancel(next.campaign.id); await f.service.tick();
  assert.equal(f.calls.length, 0); assert.equal(f.service.get(next.campaign.id).recipients[0].status, 'cancelled');
});
test('disk persistence survives restart; interrupted sends become unknown and lock prevents two processes', async t => {
  const f = fixture(t); const { campaign } = await f.service.create(input(), 'restart-001');
  assert.throws(() => new Store(f.dir), /locked/);
  f.store.update(state => { state.campaigns[campaign.id].recipients[0].status = 'sending'; });
  f.store.close(); const reopened = new Store(f.dir);
  try { assert.equal(reopened.state.campaigns[campaign.id].recipients[0].status, 'unknown'); }
  finally { reopened.close(); }
});
test('simulation never contacts Meta and an old simulated campaign never becomes a live send', async t => {
  let calls = 0; const config = { ...baseConfig, dryRun: true };
  const f = fixture(t, undefined, config);
  const meta = new Meta(config, () => { calls++; throw Error('Must not contact Meta'); });
  const service = new Service(f.store, meta, config);
  const { campaign } = await service.create(input(), 'simulate-001');
  config.dryRun = false; await service.tick(); assert.equal(service.get(campaign.id).recipients[0].status, 'queued');
  config.dryRun = true; await service.tick();
  assert.equal(service.get(campaign.id).recipients[0].status, 'simulated'); assert.equal(calls, 0);
});
test('Meta client checks category, sanitizes paging, and carries token only in header', async () => {
  const urls = [];
  const meta = new Meta(baseConfig, async (url, options) => {
    urls.push(String(url)); assert.equal(options.headers.Authorization, 'Bearer fake-meta-token');
    assert.equal(options.redirect, 'error');
    return new Response(JSON.stringify({ data: [{ name: 'offer', language: 'ar', category: 'MARKETING', status: 'APPROVED' }],
      paging: { next: 'https://example.test/?access_token=hidden', cursors: { after: 'cursor' } } }));
  });
  await meta.assertTemplate(input().template);
  assert.deepEqual(Object.keys(await meta.templates()), ['data', 'after']);
  assert.ok(urls.every(url => !url.includes('fake-meta-token')));
  await assert.rejects(meta.assertTemplate({ name: 'missing', language: 'ar' }), /Meta request failed/);
});

test('Meta send uses the configured phone and correlation ID; server and network errors are uncertain', async () => {
  const value = input();
  const campaign = { id: 'campaign-test', template: value.template };
  const row = { id: 'row-test', to: '966500000000' };
  const meta = new Meta(baseConfig, async (url, options) => {
    assert.equal(String(url), 'https://graph.facebook.com/v23.0/111111/messages');
    const body = JSON.parse(options.body);
    assert.equal(body.biz_opaque_callback_data, 'campaign-test:row-test');
    assert.equal(body.template.language.code, 'ar');
    assert.equal(body.to, row.to);
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.accepted' }] }));
  });
  assert.deepEqual(await meta.send(campaign, row), { id: 'wamid.accepted' });
  for (const fetcher of [async () => { throw Error('private token must not leak'); },
    async () => new Response(JSON.stringify({ error: { code: 131000, message: 'private detail' } }), { status: 503 })]) {
    const failed = new Meta(baseConfig, fetcher);
    await assert.rejects(failed.send(campaign, row), error => error instanceof MetaError && error.uncertain && !error.message.includes('private'));
  }
});

test('HTTP API enforces authentication, limits bodies, and verifies webhook signature before state updates', async t => {
  const f = fixture(t); const http = server(f.service, f.meta, f.config);
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { http.closeAllConnections(); http.close(resolve); }));
  const base = `http://127.0.0.1:${http.address().port}`;
  const headers = { Authorization: `Bearer ${f.config.apiKey}`, 'Content-Type': 'application/json' };
  assert.equal((await fetch(`${base}/v1/status`)).status, 401);
  assert.equal((await fetch(`${base}/v1/status`, { headers: { ...headers, Origin: 'https://untrusted.test' } })).status, 401);
  assert.equal((await fetch(`${base}/health`)).status, 200);
  const response = await fetch(`${base}/v1/campaigns`, { method: 'POST', headers: { ...headers, 'Idempotency-Key': 'http-001' }, body: JSON.stringify(input()) });
  assert.equal(response.status, 202);
  assert.equal((await fetch(`${base}/v1/campaigns`, { method: 'POST', headers, body: JSON.stringify(input()) })).status, 422);
  assert.equal((await fetch(`${base}/v1/campaigns`, { method: 'POST', headers, body: ' '.repeat(1024 * 1024 + 1) })).status, 413);
  const payload = JSON.stringify(webhook(f.config, null, { messages: [{ from: '966500000000', text: { body: 'STOP' } }] }));
  assert.equal((await fetch(`${base}/webhooks/meta`, { method: 'POST', body: payload })).status, 403);
  assert.equal(f.store.state.suppressed['966500000000'], undefined);
  const signature = `sha256=${createHmac('sha256', f.config.appSecret).update(payload).digest('hex')}`;
  assert.equal((await fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'x-hub-signature-256': signature }, body: payload })).status, 200);
  assert.ok(f.store.state.suppressed['966500000000']);
  const verify = new URL(`${base}/webhooks/meta`); verify.search = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': f.config.verifyToken, 'hub.challenge': '12345' });
  assert.equal(await (await fetch(verify)).text(), '12345');
});
