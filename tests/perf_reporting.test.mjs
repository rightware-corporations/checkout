import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { collectionSummary } from '../src/backend/finance/summary.mjs';
import { csvCell, ordersCsv } from '../src/backend/reporting/csv.mjs';

function fixture(t, events = true) {
  const conn = new DatabaseSync(':memory:');
  t.after(() => conn.close());
  conn.exec(`CREATE TABLE orders(ref TEXT PRIMARY KEY,total INTEGER,state TEXT,created TEXT);
    INSERT INTO orders VALUES ('a',100,'Entregue','2026-11-30 21:59:59'),('b',200,'Entregue','2026-11-30 22:00:00'),('c',300,'Entregue','2026-12-01 09:00:00'),('d',400,'Entregue','2026-12-01 09:00:00'),('e',500,'Cancelada','2026-12-01 09:00:00'),('f',600,'Recebida','2026-12-01 09:00:00');`);
  if (events) conn.exec(`CREATE TABLE collection_events(id INTEGER PRIMARY KEY,ref TEXT,status TEXT,declared INTEGER);
    CREATE INDEX collection_ref ON collection_events(ref,id DESC);
    INSERT INTO collection_events VALUES (1,'a','declared',100),(2,'a','settled',100),(3,'b','declared',190),(4,'b','divergence',190),(5,'c','declared',250),(6,'c','declared',300),(7,'e','settled',500);`);
  return conn;
}
// Independent per-order oracle matching collectionFor's status and money rules.
function oracle(conn, from, to, events = true) {
  const rows = conn.prepare("SELECT * FROM orders WHERE state='Entregue'").all().filter(r => (!from || r.created >= from) && (!to || r.created < to));
  const out = { orders: rows.length, delivered: 0, settled: 0, settledOrders: 0, declared: 0, declaredOrders: 0, divergenceOrders: 0, unreconciled: 0 };
  for (const row of rows) {
    const last = events ? conn.prepare('SELECT * FROM collection_events WHERE ref=? ORDER BY id DESC LIMIT 1').get(row.ref) : null;
    out.delivered += row.total;
    if (last?.status === 'settled') { out.settled += row.total; out.settledOrders++; }
    else out.unreconciled += row.total;
    if (['declared','divergence'].includes(last?.status)) { out.declared += last.declared; out.declaredOrders++; }
    if (last?.status === 'divergence') out.divergenceOrders++;
  }
  return out;
}
test('aggregate matches per-order oracle, latest event only, excludes non-delivered', t => {
  const conn = fixture(t);
  assert.deepEqual({ ...collectionSummary(conn) }, oracle(conn));
  assert.deepEqual({ ...collectionSummary(conn) }, {orders:4,delivered:1000,settled:100,settledOrders:1,declared:490,declaredOrders:2,divergenceOrders:1,unreconciled:900});
});
test('Maputo day boundaries and empty period', t => {
  const conn = fixture(t);
  for (const [from,to] of [['2026-12-01','2026-12-01'],['2026-12-02','2026-12-02']]) {
    const p = { clauses:["o.created >= datetime(?, '-2 hours')", "o.created < datetime(?, '+1 day', '-2 hours')"], args:[from,to] };
    const start = conn.prepare("SELECT datetime(?,'-2 hours') AS d").get(from).d;
    const end = conn.prepare("SELECT datetime(?,'+1 day','-2 hours') AS d").get(to).d;
    assert.deepEqual({ ...collectionSummary(conn,p) }, oracle(conn,start,end));
  }
});
test('legacy missing events table retains all delivered value as unreconciled', t => {
  const conn = fixture(t,false);
  assert.deepEqual({ ...collectionSummary(conn) }, oracle(conn,undefined,undefined,false));
});
test('aggregate issues exactly two prepared statements for 5004 delivered rows', t => {
  const conn = fixture(t);
  conn.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5000) INSERT INTO orders SELECT 'x'||i,100,'Entregue','2026-12-01 09:00:00' FROM n");
  let count = 0;
  const wrapper = { prepare(sql) { count++; return conn.prepare(sql); } };
  const result = collectionSummary(wrapper);
  assert.equal(result.orders,5004); assert.equal(result.delivered,501000); assert.equal(count,2);
  assert.deepEqual({ ...result }, oracle(conn));
});
test('signed numeric values remain numeric CSV text, not formula-prefixed', () => {
  for (const n of [-5,0,5,-1.5]) assert.equal(csvCell(n), '"'+String(n)+'"');
});
test('untrusted strings still receive formula protection including full-width and invisible prefixes', () => {
  for (const value of ['-5','+258841234567','=1+1','@SUM(1)','  =1','\t=1','\u200B=1','＝1','－5']) assert.ok(csvCell(value).startsWith('"Texto: '),value);
  assert.equal(csvCell('a"b'), '"a""b"'); assert.equal(csvCell(null),'""');
});
test('orders CSV retains monetary formatting, BOM, phone protection and CRLF', () => {
  const text = ordersCsv([{ref:'ENC-1',name:'=1',phone:'+258841234567',title:'Produto',qty:2,total:209800,province:'Maputo',city:'Maputo',state:'Recebida',localTime:'2026-12-01'}]);
  assert.ok(text.startsWith('\uFEFF')); assert.ok(text.includes('"2098,00"')); assert.ok(text.includes('"Texto: =1"')); assert.ok(text.includes('"Texto: +258841234567"')); assert.ok(text.endsWith('\r\n'));
});
