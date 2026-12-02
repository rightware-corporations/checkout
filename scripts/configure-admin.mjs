// Offline provisioning of the single RIGHTWARE platform administrator (no public route creates it).
// Credentials come only from the environment of this process, never argv or logs:
//   CHECKOUT_DB=/abs/path ORDERX_ADMIN_USERNAME=... ORDERX_ADMIN_PASSWORD=... node scripts/configure-admin.mjs create|rotate
// `create` may initialise a brand-new database file (fresh volume, enrollment mode); the
// application completes the rest of the schema on first start (all ensure* are idempotent).
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { ensureOnboarding, configureAdmin } from '../src/backend/onboarding/repository.mjs';
import { ensureIdentity } from '../src/backend/identity/repository.mjs';
const path = process.env.CHECKOUT_DB;
const mode = process.argv[2];
if (!path || !isAbsolute(path) || !['create', 'rotate'].includes(mode) || (mode === 'rotate' && !existsSync(path))) {
  console.error('Use an absolute CHECKOUT_DB and mode create or rotate (rotate requires an existing database).'); process.exit(2);
}
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path);
try {
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  ensureIdentity(db);
  ensureOnboarding(db);
  const result = configureAdmin(db, { username: process.env.ORDERX_ADMIN_USERNAME, password: process.env.ORDERX_ADMIN_PASSWORD, rotate: mode === 'rotate' });
  console.log('Administrator configuration: ' + result); if (result !== 'ok') process.exitCode = 1;
} finally { db.close(); }
