import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSnapshot } from '../src/backend/persistence/read-snapshot.mjs';
import { completeMovementRows, globalMovementExportLimit, productMovementExportLimit } from '../src/backend/inventory/export-limit.mjs';

test('Read snapshot stays consistent across a concurrent WAL write', t => {
  const dir = mkdtempSync(join(tmpdir(), 'orderx-read-'));
  const a = new DatabaseSync(join(dir, 'test.sqlite')), b = new DatabaseSync(join(dir, 'test.sqlite'));
  t.after(() => { a.close(); b.close(); rmSync(dir, { recursive: true, force: true }); });
  a.exec("PRAGMA journal_mode=WAL; CREATE TABLE orders(state TEXT); INSERT INTO orders VALUES ('Entregue')");
  const state = () => a.prepare('SELECT state FROM orders').get().state;
  const observed = readSnapshot(a, () => {
    const before = state(); b.exec("UPDATE orders SET state='Recebida'");
    return [before, state()];
  });
  assert.deepEqual(observed, ['Entregue', 'Entregue']);
  assert.equal(state(), 'Recebida'); assert.equal(a.isTransaction, false);
});
test('Snapshot releases its own transaction on error and preserves enclosing transaction', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  assert.throws(() => readSnapshot(db, () => { throw Error('QA'); }), /QA/);
  assert.equal(db.isTransaction, false);
  db.exec('BEGIN');
  assert.equal(readSnapshot(db, () => db.isTransaction), true);
  assert.throws(() => readSnapshot(db, () => { throw Error('QA'); }), /QA/);
  assert.equal(db.isTransaction, true); db.exec('ROLLBACK');
});
test('Movement exports accept the exact limit and reject the sentinel or truncated history', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE movements(id INTEGER PRIMARY KEY); WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<10001) INSERT INTO movements SELECT n FROM seq;');
  const rows = limit => db.prepare('SELECT id FROM movements ORDER BY id DESC LIMIT ?').all(limit);
  for (const limit of [productMovementExportLimit, globalMovementExportLimit]) {
    const exact = rows(limit); assert.equal(completeMovementRows(exact, limit), exact);
    assert.equal(completeMovementRows(rows(limit + 1), limit), null);
    assert.equal(completeMovementRows(exact, limit, true), null);
    assert.deepEqual(completeMovementRows([], limit), []);
  }
});
