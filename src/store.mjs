import { mkdirSync, openSync, closeSync, writeFileSync, readFileSync, renameSync, unlinkSync, fsyncSync } from 'node:fs';
import { join } from 'node:path';

// One process, local disk only. No database/server dependencies.
export class Store {
  constructor(directory) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.directory = directory;
    this.path = join(directory, 'state.json');
    this.lockPath = join(directory, 'service.lock');
    try { this.lock = openSync(this.lockPath, 'wx', 0o600); }
    catch { throw new Error('Data directory is locked. Stop the other process; see README crash recovery.'); }
    writeFileSync(this.lock, String(process.pid));
    try {
      try { this.state = JSON.parse(readFileSync(this.path, 'utf8')); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        this.state = { version: 1, campaigns: {}, suppressed: {} };
      }
      if (this.state.version !== 1 || !this.state.campaigns || !this.state.suppressed) throw new Error('Invalid data file');
      // A crash during an HTTP request is not proof that Meta did not accept it.
      this.update(state => {
        for (const campaign of Object.values(state.campaigns)) {
          for (const row of campaign.recipients) if (row.status === 'sending') row.status = 'unknown';
        }
      });
    } catch (error) { this.close(); throw error; }
  }

  update(callback) {
    const next = structuredClone(this.state);
    const result = callback(next);
    const temporary = join(this.directory, 'state.next');
    const fd = openSync(temporary, 'w', 0o600);
    try { writeFileSync(fd, JSON.stringify(next)); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temporary, this.path);
    const dir = openSync(this.directory, 'r');
    try { fsyncSync(dir); } finally { closeSync(dir); }
    this.state = next;
    return result;
  }

  close() {
    if (this.lock === undefined) return;
    closeSync(this.lock); this.lock = undefined;
    unlinkSync(this.lockPath);
  }
}
