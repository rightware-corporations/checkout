import { existsSync, lstatSync, mkdirSync, realpathSync, readdirSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

function requireCondition(ok, message) { if (!ok) throw new Error(message); }
function privateDirectory(path) {
  const st = lstatSync(path);
  requireCondition(st.isDirectory() && !st.isSymbolicLink() && (st.mode & 0o077) === 0, 'Database directory must be private (0700)');
}
function verifyAdmin(path) {
  const st = lstatSync(path);
  requireCondition(st.isFile() && !st.isSymbolicLink(), 'Database must be a regular file');
  const conn = new DatabaseSync(path, { readOnly: true });
  try {
    const exists = conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='admin_identity'").get();
    const row = exists && conn.prepare('SELECT username,salt,password_hash FROM admin_identity WHERE id=1').get();
    requireCondition(row && /^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(row.username) && /^[0-9a-f]{32}$/.test(row.salt) && /^[0-9a-f]{128}$/.test(row.password_hash), 'Existing database has no valid administrator; offline recovery required');
  } finally { conn.close(); }
}
function configure(env) {
  const r = spawnSync(process.execPath, ['scripts/configure-admin.mjs', 'create'], { env, stdio: 'ignore' });
  requireCondition(r.status === 0, 'Administrator bootstrap failed; inspect database offline');
}
export function prepareRailwayDatabase(env = process.env, provision = configure) {
  requireCondition(env.NODE_ENV === 'production' && !env.SELLER_PASSWORD && (!env.ORDERX_REVIEW || env.ORDERX_REVIEW === '0'), 'Production enrollment requires review off and no legacy secret');
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH || '';
  requireCondition(isAbsolute(mount) && mount !== '/' && existsSync(mount) && lstatSync(mount).isDirectory() && realpathSync(mount) === resolve(mount), 'Railway volume mount is missing or invalid');
  const dir = join(mount, 'orderx'), path = join(dir, 'checkout.sqlite');
  requireCondition(env.CHECKOUT_DB === path, 'CHECKOUT_DB must be the orderx database inside the attached volume');
  requireCondition(!existsSync(dir) || !lstatSync(dir).isSymbolicLink(), 'Database directory cannot be a symlink');
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
  privateDirectory(dir);
  if (existsSync(path)) { verifyAdmin(path); return 'existing'; }
  requireCondition(readdirSync(dir).length === 0, 'Database missing from nonempty directory (sidecars or other files); offline recovery required');
  requireCondition(env.ORDERX_BOOTSTRAP_ADMIN === '1' && env.ORDERX_ADMIN_USERNAME && env.ORDERX_ADMIN_PASSWORD, 'First startup requires explicit admin bootstrap and private credentials');
  provision(env);
  verifyAdmin(path);
  return 'created';
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    requireCondition(Number(process.versions.node.split('.')[0]) === 24, 'Node 24 required');
    requireCondition(existsSync('.next/BUILD_ID'), 'Production build missing');
    requireCondition(/^\d{1,5}$/.test(process.env.PORT || '') && Number(process.env.PORT) > 0 && Number(process.env.PORT) <= 65535, 'Valid PORT required');
    console.log('RAILWAY BOOTSTRAP PASS ' + prepareRailwayDatabase());
  } catch { console.error('RAILWAY BOOTSTRAP FAIL: check runtime configuration, volume and administrator provisioning; do not delete database'); process.exitCode = 1; }
}
