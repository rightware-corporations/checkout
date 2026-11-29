import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ensureOrderHistory,recordOrderState,readOrderHistory } from "../src/backend/orders/history.mjs";
function setup(t){
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE orders(ref TEXT PRIMARY KEY,state TEXT NOT NULL,total INTEGER NOT NULL); INSERT INTO orders VALUES ('A','Recebida',209800),('B','Entregue',75000);");
  return db;
}
test("Migração repetível não inventa histórico nem altera encomendas",t=>{
  const db=setup(t),before=db.prepare("SELECT * FROM orders").all();ensureOrderHistory(db);ensureOrderHistory(db);
  assert.deepEqual(db.prepare("SELECT * FROM orders").all(),before);assert.deepEqual(readOrderHistory(db,"A"),[]);assert.deepEqual(readOrderHistory(db,"B"),[]);
});
test("Estado e histórico são gravados juntos sem alterar valores",t=>{
  const db=setup(t);ensureOrderHistory(db);assert.equal(recordOrderState(db,"A","Em processamento"),"ok");assert.equal(recordOrderState(db,"A","Entregue"),"ok");
  assert.deepEqual(readOrderHistory(db,"A").map(x=>[x.previous_state,x.next_state,x.actor]),[["Em processamento","Entregue","seller-session"],["Recebida","Em processamento","seller-session"]]);
  assert.equal(db.prepare("SELECT total FROM orders WHERE ref='A'").get().total,209800);assert.deepEqual(readOrderHistory(db,"B"),[]);
});
test("Repetição, referência ausente e estado inválido não criam eventos",t=>{
  const db=setup(t);ensureOrderHistory(db);assert.equal(recordOrderState(db,"A","Recebida"),"unchanged");assert.equal(recordOrderState(db,"none","Entregue"),"missing");assert.equal(recordOrderState(db,"A","Conciliado"),"invalid");assert.deepEqual(readOrderHistory(db,"A"),[]);
});
test("Falha de histórico reverte alteração da encomenda",t=>{
  const db=setup(t);ensureOrderHistory(db);db.exec("CREATE TRIGGER fail_history BEFORE INSERT ON order_state_history BEGIN SELECT RAISE(ABORT,'fixture'); END;");assert.throws(()=>recordOrderState(db,"A","Entregue"));assert.equal(db.prepare("SELECT state FROM orders WHERE ref='A'").get().state,"Recebida");assert.deepEqual(readOrderHistory(db,"A"),[]);assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
});
