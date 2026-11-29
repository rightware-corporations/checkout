import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureInventory, inventoryFor, inventoryHistory, recordMovement } from "../src/backend/inventory/repository.mjs";
function setup(t, path=":memory:") {
  const db=new DatabaseSync(path); t.after(()=>db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE products(id TEXT PRIMARY KEY,state TEXT NOT NULL); INSERT INTO products VALUES ('A','active'),('B','active'),('C','archived');");
  ensureInventory(db); return db;
}
const move = (db, revision=0, quantity=10, extra={}) => recordMovement(db,{productId:"A",operation:randomUUID(),revision,quantity,reason:"Contagem",...extra});
test("Migração repetível: saldo desconhecido não equivale a zero",t=>{
  const db=setup(t); ensureInventory(db); assert.deepEqual(inventoryFor(db,"A"),{revision:0,physical:null});
  assert.deepEqual(move(db,0,0),{status:"ok",balance:0}); ensureInventory(db); assert.equal(inventoryFor(db,"A").physical,0);
  assert.equal(inventoryFor(db,"B").physical,null); assert.equal(inventoryHistory(db,"A").length,1);
});
test("Abertura, entradas e saídas conservam histórico e isolam produtos",t=>{
  const db=setup(t); move(db); move(db,inventoryFor(db,"A").revision,5); move(db,inventoryFor(db,"A").revision,-2);
  assert.deepEqual(inventoryHistory(db,"A").map(x=>[x.kind,x.delta,x.balance]),[["adjustment",-2,13],["adjustment",5,15],["opening",10,10]]);
  assert.equal(inventoryFor(db,"B").physical,null); assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
});
test("Replay é idempotente e dados diferentes não substituem movimento",t=>{
  const db=setup(t), operation=randomUUID(); assert.equal(move(db,0,10,{operation}).status,"ok");
  assert.deepEqual(move(db,0,10,{operation}),{status:"replayed",balance:10}); assert.equal(move(db,0,11,{operation}).status,"conflict");
  assert.equal(move(db,0,10,{operation,productId:"B"}).status,"conflict"); assert.equal(inventoryHistory(db,"A").length,1);
});
test("Revisão obsoleta, saldo negativo e excesso não escrevem",t=>{
  const db=setup(t); move(db); const r=inventoryFor(db,"A").revision;
  assert.equal(move(db,0,3).status,"stale"); assert.equal(move(db,r,-11).status,"bounds"); assert.equal(move(db,r,1000000000).status,"bounds");
  move(db,r,-10); assert.equal(move(db,r,1).status,"stale"); assert.equal(inventoryFor(db,"A").physical,0);
});
test("Validação, arquivo e produto inexistente recusam escrita",t=>{
  const db=setup(t); for(const extra of [{quantity:1.5},{quantity:-1},{reason:" "},{reason:"x".repeat(241)},{operation:"bad"},{revision:-1}]) assert.equal(move(db,0,10,extra).status,"invalid");
  assert.equal(move(db,0,10,{productId:"C"}).status,"unavailable"); assert.equal(move(db,0,10,{productId:"missing"}).status,"unavailable"); assert.deepEqual(inventoryHistory(db,"A"),[]);
});
test("Falha de inserção reverte a operação",t=>{
  const db=setup(t); db.exec("CREATE TRIGGER fail BEFORE INSERT ON inventory_movements BEGIN SELECT RAISE(ABORT,'fixture'); END;"); assert.throws(()=>move(db));
  assert.equal(inventoryFor(db,"A").physical,null); db.exec("DROP TRIGGER fail"); assert.equal(move(db).status,"ok");
});
test("Saldo e movimentos persistem em ficheiro e segunda ligação observa revisão",t=>{
  const dir=mkdtempSync(join(tmpdir(),"orderx-stock-")); const path=join(dir,"stock.sqlite");
  try { const first=new DatabaseSync(path); try {first.exec("PRAGMA foreign_keys=ON; CREATE TABLE products(id TEXT PRIMARY KEY,state TEXT NOT NULL); INSERT INTO products VALUES ('A','active');"); ensureInventory(first); move(first);} finally {first.close();}
    const second=new DatabaseSync(path); try {ensureInventory(second); assert.equal(inventoryFor(second,"A").physical,10); assert.equal(move(second,0,2).status,"stale"); assert.equal(inventoryHistory(second,"A").length,1);} finally {second.close();}
  } finally {rmSync(dir,{recursive:true,force:true});}
});
