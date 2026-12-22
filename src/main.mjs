import { configuration } from './config.mjs';
import { Store } from './store.mjs';
import { Meta } from './meta.mjs';
import { Service } from './service.mjs';
import { server } from './server.mjs';

const config = configuration();
const store = new Store(config.dataDir);
const meta = new Meta(config);
const service = new Service(store, meta, config);
const http = server(service, meta, config);
const timer = setInterval(() => { service.tick().catch(() => { console.error('worker_persistence_error'); shutdown(); }); }, config.interval);
let stopping = false;
function shutdown() {
  if (stopping) return; stopping = true;
  clearInterval(timer);
  let drained = false;
  http.close(() => { drained = true; });
  const drain = setInterval(() => {
    if (drained && !service.busy) { clearInterval(drain); store.close(); process.exit(0); }
  }, 100);
  setTimeout(() => process.exit(1), 22000).unref();
}
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
http.on('error', () => { console.error('listen_failed'); clearInterval(timer); store.close(); process.exit(1); });
http.listen(config.port, config.host, () => console.log(JSON.stringify({ event: 'started', dry_run: config.dryRun })));
