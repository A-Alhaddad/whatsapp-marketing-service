export class MetaError extends Error {
  constructor(code, uncertain = false) { super('Meta request failed'); this.code = code; this.uncertain = uncertain; }
}

export class Meta {
  constructor(config, fetcher = fetch) { this.config = config; this.fetcher = fetcher; }

  async request(path, { method = 'GET', body, query = {} } = {}) {
    const url = new URL(`https://graph.facebook.com/${this.config.version}/${path}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    let response;
    try {
      response = await this.fetcher(url, { method, redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${this.config.token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch { throw new MetaError('connection_uncertain', true); }
    let data;
    try { data = await response.json(); }
    catch { throw new MetaError('invalid_response', true); }
    if (!response.ok) throw new MetaError(Number.isInteger(data?.error?.code) ? data.error.code : response.status,
      response.status >= 500 || response.status === 408);
    return data;
  }

  async templates(query = {}) {
    if (this.config.dryRun) return { data: [], dry_run: true };
    const result = await this.request(`${this.config.wabaId}/message_templates`, {
      query: { fields: 'name,language,status,category,components', limit: '100', ...query },
    });
    // Never forward provider paging URLs (which can contain credentials).
    return { data: result.data || [], after: result.paging?.cursors?.after || null };
  }

  async assertTemplate(template) {
    if (this.config.dryRun) return;
    const result = await this.templates({ name: template.name });
    if (!result.data.some(t => t.name === template.name && t.language === template.language
      && t.status === 'APPROVED' && t.category === 'MARKETING')) throw new MetaError('template_not_approved_marketing');
  }

  async createTemplate(definition) {
    if (this.config.dryRun) return { id: 'simulated', status: 'SIMULATED', dry_run: true };
    const result = await this.request(`${this.config.wabaId}/message_templates`, { method: 'POST', body: definition });
    return { id: result.id, status: result.status, category: result.category };
  }

  async send(campaign, row) {
    if (this.config.dryRun) return { simulated: true };
    const result = await this.request(`${this.config.phoneId}/messages`, { method: 'POST', body: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: row.to, type: 'template',
      biz_opaque_callback_data: `${campaign.id}:${row.id}`,
      template: { name: campaign.template.name, language: { code: campaign.template.language },
        components: row.components || campaign.template.components },
    } });
    const id = result.messages?.[0]?.id;
    if (typeof id !== 'string' || !id) throw new MetaError('missing_message_id', true);
    return { id };
  }
}
