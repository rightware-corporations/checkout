import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { stockWorkspaceRows, queuePage } from '../src/backend/team/queue-page.mjs';

const oldSql = "SELECT p.id,p.name,(SELECT balance FROM inventory_movements m WHERE m.product_id=p.id ORDER BY m.id DESC LIMIT 1) AS physical, (SELECT COALESCE(SUM(qty),0) FROM stock_reservations r WHERE r.product_id=p.id AND r.state IN ('reserved','in_transit')) AS reserved FROM products p WHERE p.state='active' ORDER BY p.name,p.id";
function fixture(t) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec(`CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT,state TEXT,price INTEGER);
    CREATE TABLE inventory_movements(id INTEGER PRIMARY KEY,product_id TEXT,balance INTEGER);
    CREATE INDEX inventory_product_history ON inventory_movements(product_id,id DESC);
    CREATE TABLE stock_reservations(ref TEXT,product_id TEXT,qty INTEGER,state TEXT);
    CREATE INDEX reservations_product ON stock_reservations(product_id,state);
    INSERT INTO inventory_movements VALUES (1,'p0',12),(2,'p0',7),(3,'p1',0),(4,'p9',99);
    INSERT INTO stock_reservations VALUES ('a','p0',2,'reserved'),('b','p0',1,'in_transit'),('c','p0',5,'consumed'),('d','p0',10,'released');`);
  const insert = db.prepare('INSERT INTO products VALUES (?,?,?,?)');
  for(let i=0;i<130;i++) insert.run('p'+i,'Produto '+String(i).padStart(3,'0'),i%10===9?'archived':'active',5000);
  return db;
}
function trace(db) {
  let count=0;
  return {get count(){return count;},get isTransaction(){return db.isTransaction;},exec(sql){return db.exec(sql);},prepare(sql){count++;return db.prepare(sql);}};
}
function previousPage(conn,page) {
  const result=queuePage(conn,oldSql,[],page);
  const rows=result.rows.map(row=>{
    const m=conn.prepare('SELECT id,balance FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1').get(row.id);
    return {...row,revision:m?.id??0,physical:m?.balance??null};
  });
  return {...result,rows};
}
test('all pages preserve previous rendered projection, reservations and latest revision',t=>{
  const db=fixture(t);
  for(const page of [1,2,3,'99','0','abc',undefined]) {
    const a=stockWorkspaceRows(db,page,true),b=previousPage(db,page);
    assert.deepEqual({...a,rows:a.rows.map(r=>({...r}))},b);
    assert.equal(a.count,117);
    assert.equal(db.isTransaction,false);
  }
  const rows=stockWorkspaceRows(db,1,true).rows;
  assert.deepEqual({...rows[0]},{id:'p0',name:'Produto 000',physical:7,reserved:3,revision:2});
  assert.equal(rows[1].physical,0); assert.equal(rows[1].revision,3);
  assert.equal(rows[2].physical,null); assert.equal(rows[2].revision,0);
  assert.ok(!rows.some(r=>r.id==='p9'));
});
test('default and non-boolean opt-in preserve old narrow projection',t=>{
  const db=fixture(t);
  for(const opt of [undefined,false,'true',1]) assert.deepEqual(stockWorkspaceRows(db,1,opt),queuePage(db,oldSql,[],1));
});
test('100-product page: 102 prepares before, 2 after',t=>{
  const db=fixture(t),a=trace(db),b=trace(db);
  previousPage(a,1); stockWorkspaceRows(b,1,true);
  assert.equal(a.count,102); assert.equal(b.count,2);
  console.log('STOCK_PREPARES old='+a.count+' new='+b.count);
});
test('empty catalogue and existing transaction preserve pagination and ownership',t=>{
  const db=fixture(t); db.exec('DELETE FROM products; BEGIN');
  assert.deepEqual(stockWorkspaceRows(db,1,true),{rows:[],count:0,pages:1,page:1});
  assert.equal(db.isTransaction,true); db.exec('ROLLBACK');
});
test('query failure rolls back its own snapshot',t=>{
  const db=fixture(t); db.exec('DROP TABLE inventory_movements');
  assert.throws(()=>stockWorkspaceRows(db,1,true)); assert.equal(db.isTransaction,false);
});
