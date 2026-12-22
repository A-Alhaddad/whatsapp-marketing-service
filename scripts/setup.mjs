import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
try { readFileSync('.env'); console.log('.env already exists; left unchanged.'); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const text = readFileSync('.env.example', 'utf8')
    .replace('SERVICE_API_KEY=\n', `SERVICE_API_KEY=${randomBytes(32).toString('hex')}\n`)
    .replace('WEBHOOK_VERIFY_TOKEN=\n', `WEBHOOK_VERIFY_TOKEN=${randomBytes(32).toString('hex')}\n`);
  writeFileSync('.env', text, { flag: 'wx', mode: 0o600 });
  console.log('Created private .env in DRY_RUN mode. Edit META_* fields locally; no secrets printed.');
}
