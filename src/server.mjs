import { createServer } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { InputError } from './service.mjs';
import { MetaError } from './meta.mjs';

const equal = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
async function rawBody(request) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new InputError('body_too_large', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function json(raw) { try { return JSON.parse(raw.toString('utf8')); } catch { throw new InputError('invalid_json', 400); } }

export function server(service, meta, config) {
  return createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (request, response) => {
    const reply = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(JSON.stringify(data));
    };
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/health') return reply(200, { status: 'ok' });
      if (url.pathname === '/webhooks/meta') {
        if (request.method === 'GET') {
          const challenge = url.searchParams.get('hub.challenge');
          if (!config.verifyToken || url.searchParams.get('hub.mode') !== 'subscribe'
            || !equal(url.searchParams.get('hub.verify_token') || '', config.verifyToken) || !/^\d{1,100}$/.test(challenge || '')) return reply(403, { error: 'verification_failed' });
          response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); response.end(challenge); return;
        }
        if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
        const raw = await rawBody(request);
        const signature = request.headers['x-hub-signature-256'];
        if (!config.appSecret || typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/.test(signature)
          || !equal(signature, `sha256=${createHmac('sha256', config.appSecret).update(raw).digest('hex')}`)) return reply(403, { error: 'invalid_signature' });
        service.webhook(json(raw));
        return reply(200, { received: true });
      }
      if (request.headers.origin || !equal(request.headers.authorization || '', `Bearer ${config.apiKey}`)) return reply(401, { error: 'unauthorized' });
      if (request.method === 'GET' && url.pathname === '/v1/status') return reply(200, { dry_run: config.dryRun,
        meta_configured: !!(config.token && config.phoneId && config.wabaId), webhook_configured: !!(config.appSecret && config.verifyToken) });
      if (request.method === 'GET' && url.pathname === '/v1/templates') {
        const after = url.searchParams.get('after');
        if (after && !/^[A-Za-z0-9=_-]{1,2000}$/.test(after)) throw new InputError('invalid_cursor');
        return reply(200, await meta.templates(after ? { after } : {}));
      }
      if (request.method === 'GET' && /^\/v1\/campaigns\/[a-f0-9-]{36}$/.test(url.pathname)) return reply(200, service.get(url.pathname.split('/')[3]));
      if (request.method !== 'POST') return reply(404, { error: 'not_found' });
      if (!request.headers['content-type']?.startsWith('application/json')) return reply(415, { error: 'json_required' });
      const input = json(await rawBody(request));
      if (url.pathname === '/v1/templates') {
        if (input?.category !== 'MARKETING' || !/^[a-z0-9_]{1,512}$/.test(input.name || '')
          || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(input.language || '') || !Array.isArray(input.components)) throw new InputError('invalid_marketing_template');
        return reply(201, await meta.createTemplate({ name: input.name, category: 'MARKETING', language: input.language,
          components: input.components, ...(input.parameter_format ? { parameter_format: input.parameter_format } : {}) }));
      }
      if (url.pathname === '/v1/campaigns') {
        const result = await service.create(input, request.headers['idempotency-key']);
        return reply(result.replay ? 200 : 202, result);
      }
      if (/^\/v1\/campaigns\/[a-f0-9-]{36}\/cancel$/.test(url.pathname)) return reply(200, service.cancel(url.pathname.split('/')[3]));
      if (url.pathname === '/v1/suppressions') { service.suppress(input?.to); return reply(200, { suppressed: true }); }
      return reply(404, { error: 'not_found' });
    } catch (error) {
      if (error instanceof InputError) return reply(error.status, { error: error.message });
      if (error instanceof MetaError) return reply(502, { error: 'meta_request_failed', code: error.code, uncertain: error.uncertain });
      // Never expose HTTP headers, payloads, tokens, or provider exception strings.
      console.error('request_failed');
      return reply(500, { error: 'internal_error' });
    }
  });
}
