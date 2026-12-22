import { resolve } from 'node:path';

export function configuration(env = process.env) {
  const dryRun = env.DRY_RUN !== 'false';
  const config = {
    host: env.HOST || '127.0.0.1', port: Number(env.PORT || 3190),
    dataDir: resolve(env.DATA_DIR || './data'), dryRun,
    apiKey: env.SERVICE_API_KEY || '', token: env.META_ACCESS_TOKEN || '',
    phoneId: env.META_PHONE_NUMBER_ID || '', wabaId: env.META_WABA_ID || '',
    version: env.META_GRAPH_VERSION || '', appSecret: env.META_APP_SECRET || '',
    verifyToken: env.WEBHOOK_VERIFY_TOKEN || '', interval: Number(env.SEND_INTERVAL_MS || 1000),
  };
  if (config.apiKey.length < 32) throw new Error('SERVICE_API_KEY must have at least 32 characters. Run npm run setup.');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Invalid PORT');
  if (!Number.isInteger(config.interval) || config.interval < 1000) throw new Error('SEND_INTERVAL_MS must be at least 1000');
  if (!dryRun && (!config.token || !/^\d+$/.test(config.phoneId) || !/^\d+$/.test(config.wabaId)
    || !/^v\d+\.\d+$/.test(config.version) || !config.appSecret || config.verifyToken.length < 32)) {
    throw new Error('Complete all META_* credentials and WEBHOOK_VERIFY_TOKEN before enabling real sends.');
  }
  return config;
}
