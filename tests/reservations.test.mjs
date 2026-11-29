import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { ensureInventory,recordMovement,inventoryHistory } from '../src/backend/inventory/repository.mjs';
import { ensureOrderHistory } from '../src/backend/orders/history.mjs';
import { ensureReservations,reserveOrder,reserveInTransaction,stockPosition,transitionReservation } from '../src/backend/inventory/reservations.mjs';
function setup(t, opening=10){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;CREATE TABLE products(id TEXT PRIMARY KEY,state TEXT);INSERT INTO products VALUES ('P','active');CREATE TABLE product_links(slug TEXT PRIMARY KEY,product_id TEXT REFERENCES products(id));INSERT INTO product_links VALUES ('L','P');CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT,qty INTEGER,state TEXT);INSERT INTO orders VALUES ('A','L',2,'Recebida'),('B','L',9,'Recebida');`);
  ensureInventory(db);ensureOrderHistory(db);ensureReservations(db);
  if(opening!==null)recordMovement(db,{productId:'P',operation:randomUUID(),revision:0,quantity:opening,reason:'QA'});
  return db;
}
const pos=db=>stockPosition(db,'P');
const event=(db,e)=>transitionReservation(db,'A',e,randomUUID());
test('Reserva física e disponibilidade, replay, insuficiência',t=>{const db=setup(t);assert.equal(reserveOrder(db,'A'),'ok');assert.equal(reserveOrder(db,'A'),'replayed');assert.equal(reserveOrder(db,'B'),'insufficient');assert.deepEqual(pos(db),{physical:10,reserved:2,available:8});});
test('Saldo não registado não cria reservas',t=>{const db=setup(t,null);assert.equal(reserveOrder(db,'A'),'unknown');assert.deepEqual(pos(db),{physical:null,reserved:0,available:null});});
test('Entrega após expedição baixa uma vez e grava estado/histórico',t=>{const db=setup(t);reserveOrder(db,'A');assert.equal(event(db,'deliver'),'invalid_transition');assert.equal(event(db,'dispatch'),'ok');assert.equal(event(db,'deliver'),'ok');assert.equal(event(db,'deliver'),'replayed');assert.equal(event(db,'cancel'),'conflict');assert.deepEqual(pos(db),{physical:8,reserved:0,available:8});assert.equal(inventoryHistory(db,'P').length,2);assert.equal(db.prepare("SELECT state FROM orders WHERE ref='A'").get().state,'Entregue');assert.equal(db.prepare('SELECT count(*) n FROM order_state_history').get().n,2);});
test('Retorno confirmado permite nova tentativa sem segunda reserva',t=>{const db=setup(t);reserveOrder(db,'A');event(db,'dispatch');assert.equal(event(db,'cancel'),'invalid_transition');assert.equal(event(db,'return_confirmed'),'ok');assert.deepEqual(pos(db),{physical:10,reserved:2,available:8});event(db,'dispatch');event(db,'deliver');assert.deepEqual(pos(db),{physical:8,reserved:0,available:8});});
test('Cancelamento em custódia da loja liberta sem baixa',t=>{const db=setup(t);reserveOrder(db,'A');assert.equal(event(db,'cancel'),'ok');assert.equal(event(db,'cancel'),'replayed');assert.deepEqual(pos(db),{physical:10,reserved:0,available:10});assert.equal(inventoryHistory(db,'P').length,1);assert.equal(reserveOrder(db,'A'),'conflict');});
test('Falha no histórico reverte baixa e consumo da reserva',t=>{const db=setup(t);reserveOrder(db,'A');event(db,'dispatch');db.exec("CREATE TRIGGER fail BEFORE INSERT ON order_state_history BEGIN SELECT RAISE(ABORT,'fixture'); END;");assert.throws(()=>event(db,'deliver'));assert.deepEqual(pos(db),{physical:10,reserved:2,available:8});assert.equal(inventoryHistory(db,'P').length,1);});
test('Reserva dentro da transacção do chamador pode ser revertida',t=>{const db=setup(t);assert.throws(()=>reserveInTransaction(db,'A'));db.exec('BEGIN IMMEDIATE');assert.equal(reserveInTransaction(db,'A'),'ok');db.exec('ROLLBACK');assert.deepEqual(pos(db),{physical:10,reserved:0,available:10});});
