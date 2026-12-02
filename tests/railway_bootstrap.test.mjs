import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareRailwayDatabase } from '../scripts/railway-bootstrap.mjs';

function fixture(t) {
  const mount = mkdtempSync(join(tmpdir(), 'orderx-railway-'));
  t.after(() => rmSync(mount, { recursive: true, force: true }));
  return { NODE_ENV: 'production', ORDERX_REVIEW: '0', RAILWAY_VOLUME_MOUNT_PATH: mount, CHECKOUT_DB: join(mount, 'orderx', 'checkout.sqlite'), ORDERX_BOOTSTRAP_ADMIN: '1', ORDERX_ADMIN_USERNAME: 'test.admin', ORDERX_ADMIN_PASSWORD: 'fixture-only-not-a-real-secret' };
}
function mockProvision(env) {
  // Fixture only: model the persisted result of the real configure-admin command.
  const c = new DatabaseSync(env.CHECKOUT_DB);
  try {
    c.exec('CREATE TABLE admin_identity(id INTEGER PRIMARY KEY,username TEXT,salt TEXT,password_hash TEXT)');
    c.prepare('INSERT INTO admin_identity VALUES (1,?,?,?)').run('test.admin', 'a'.repeat(32), 'b'.repeat(128));
  } finally { c.close(); }
}
test('explicit first bootstrap, then restart without credentials, never rotate', t => {
  const env = fixture(t); let calls = 0;
  assert.equal(prepareRailwayDatabase(env, e => { calls++; mockProvision(e); }), 'created');
  const c = new DatabaseSync(env.CHECKOUT_DB); c.exec('CREATE TABLE preserved(value TEXT); INSERT INTO preserved VALUES (\'keep\')'); c.close();
  assert.equal(prepareRailwayDatabase(env, () => assert.fail('must not reprovision')), 'existing');
  const clean = {...env}; delete clean.ORDERX_ADMIN_PASSWORD; delete clean.ORDERX_ADMIN_USERNAME; delete clean.ORDERX_BOOTSTRAP_ADMIN;
  assert.equal(prepareRailwayDatabase(clean, () => assert.fail('must not reprovision')), 'existing');
  const reopened = new DatabaseSync(env.CHECKOUT_DB); try { assert.equal(reopened.prepare('SELECT value FROM preserved').get().value, 'keep'); } finally { reopened.close(); }
  assert.equal(calls, 1);
});
test('missing bootstrap or credentials fail without provisioning', t => {
  const env = fixture(t);
  for (const key of ['ORDERX_BOOTSTRAP_ADMIN','ORDERX_ADMIN_USERNAME','ORDERX_ADMIN_PASSWORD']) { const copy = {...env}; delete copy[key]; assert.throws(() => prepareRailwayDatabase(copy, () => assert.fail('provisioned')), /First startup/); }
});
test('existing database with no administrator cannot be overwritten', t => {
  const env = fixture(t); mkdirSync(join(env.RAILWAY_VOLUME_MOUNT_PATH,'orderx'), {mode:0o700});
  const c = new DatabaseSync(env.CHECKOUT_DB); c.exec('CREATE TABLE products(id INTEGER); INSERT INTO products VALUES(7)'); c.close();
  assert.throws(() => prepareRailwayDatabase(env, () => assert.fail('overwritten')), /no valid administrator/);
  const reopened = new DatabaseSync(env.CHECKOUT_DB); try { assert.equal(reopened.prepare('SELECT id FROM products').get().id,7); } finally { reopened.close(); }
});
test('missing mount, wrong path, legacy credentials, review, development refused', t => {
  const env = fixture(t);
  for (const patch of [{RAILWAY_VOLUME_MOUNT_PATH:''},{CHECKOUT_DB:'/tmp/checkout.sqlite'},{SELLER_PASSWORD:'legacy'},{ORDERX_REVIEW:'1'},{NODE_ENV:'development'}]) assert.throws(() => prepareRailwayDatabase({...env,...patch}, () => assert.fail('provisioned')));
});
test('orphan WAL and symlink refused', t => {
  const env = fixture(t); const dir = join(env.RAILWAY_VOLUME_MOUNT_PATH,'orderx'); mkdirSync(dir,{mode:0o700});
  writeFileSync(env.CHECKOUT_DB+'-wal','orphan'); assert.throws(() => prepareRailwayDatabase(env, () => assert.fail('provisioned')), /sidecars/);
  rmSync(dir,{recursive:true}); const other=join(env.RAILWAY_VOLUME_MOUNT_PATH,'other'); mkdirSync(other,{mode:0o700}); symlinkSync(other,dir);
  assert.throws(() => prepareRailwayDatabase(env, () => assert.fail('provisioned')), /symlink|private/);
});
test('dangling database symlink and nonempty directory refused', t => {
  const env = fixture(t); const dir = join(env.RAILWAY_VOLUME_MOUNT_PATH,'orderx'); mkdirSync(dir,{mode:0o700});
  symlinkSync(join(dir,'absent'),env.CHECKOUT_DB);
  assert.throws(() => prepareRailwayDatabase(env, () => assert.fail('provisioned')), /nonempty/);
});
test('failed provisioning never reports success', t => {
  const env=fixture(t); assert.throws(() => prepareRailwayDatabase(env, () => {}));
});
