import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { ensureInventory, recordMovement } from "../src/backend/inventory/repository.mjs";
import { ensureReservations, transitionReservation } from "../src/backend/inventory/reservations.mjs";
import { ensureOrderHistory, recordOrderState } from "../src/backend/orders/history.mjs";
import { submitOrder } from "../src/backend/orders/submission.mjs";
import { deliveryBoard, parseDeliveryFilters, custodyLog, deliveryProvinces } from "../src/backend/deliveries/queries.mjs";

// The custody engine itself drives every state; the queries only read.
function setup(t) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE products(id TEXT PRIMARY KEY,state TEXT); INSERT INTO products VALUES ('P','active');
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT,price INTEGER,delivery INTEGER,max_qty INTEGER,bairro INTEGER);
    INSERT INTO links VALUES ('g','Creme gerido',99900,10000,9,1),('m','Sabonete manual',50000,5000,9,1);
    CREATE TABLE product_links(slug TEXT PRIMARY KEY REFERENCES links(slug),product_id TEXT REFERENCES products(id)); INSERT INTO product_links VALUES ('g','P');
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT REFERENCES links(slug),submission TEXT,name TEXT,phone TEXT,province TEXT,city TEXT,bairro TEXT,address TEXT,qty INTEGER,price INTEGER,delivery INTEGER,total INTEGER,state TEXT DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));`);
  ensureInventory(db); ensureOrderHistory(db); ensureReservations(db);
  recordMovement(db, { productId: "P", operation: randomUUID(), revision: 0, quantity: 50, reason: "QA" });
  return db;
}
const buy = (db, slug, name, extra = {}) => submitOrder(db, { slug, submission: randomUUID(), qty: 1, name, phone: "84 123 4567", province: "Maputo", city: "Matola", bairro: "", address: "Rua", ...extra }, { reserveStock: slug === "g" }).ref;
const go = (db, ref, event) => assert.equal(transitionReservation(db, ref, event, randomUUID()), "ok");
const board = (db, params) => deliveryBoard(db, parseDeliveryFilters(params));
const refs = (db, params) => board(db, params).rows.map(r => r.ref).sort();

function scenario(t) {
  const db = setup(t);
  const o = {
    preparar: buy(db, "g", "Ana Preparar"),
    transito: buy(db, "g", "Beto Trânsito", { province: "Gaza", city: "Xai-Xai" }),
    entregue: buy(db, "g", "Carla Entregue"),
    retorno: buy(db, "g", "Dino Retorno"),
    cancelada: buy(db, "g", "Eva Cancelada"),
    manual: buy(db, "m", "Filipe Manual"),
    manualEntregue: buy(db, "m", "Gina Manual"),
  };
  go(db, o.transito, "dispatch");
  go(db, o.entregue, "dispatch"); go(db, o.entregue, "deliver");
  go(db, o.retorno, "dispatch"); go(db, o.retorno, "return_confirmed");
  go(db, o.cancelada, "cancel");
  assert.equal(recordOrderState(db, o.manualEntregue, "Entregue"), "ok");
  return { db, o };
}

test("Etapas derivadas do motor de custódia; modo manual nunca aparece em trânsito", t => {
  const { db, o } = scenario(t);
  const stage = Object.fromEntries(board(db, { etapa: "todas" }).rows.map(r => [r.ref, r.stage]));
  assert.deepEqual(stage, {
    [o.preparar]: "por_preparar", [o.transito]: "em_transito", [o.entregue]: "entregue", [o.retorno]: "por_preparar",
    [o.cancelada]: "cancelada", [o.manual]: "por_preparar", [o.manualEntregue]: "entregue",
  });
  assert.deepEqual(refs(db, { etapa: "em_transito" }), [o.transito]);
  assert.deepEqual(refs(db, { etapa: "retornos" }), [o.retorno]);
  assert.deepEqual(refs(db, {}), [o.preparar, o.transito, o.retorno, o.manual].sort());
  const { counts } = board(db, {});
  assert.deepEqual(counts, { fila: 4, por_preparar: 3, em_transito: 1, entregue: 2, retornos: 1, cancelada: 1, todas: 7 });
});

test("Fila prioriza trânsito e depois os pedidos mais antigos", t => {
  const { db, o } = scenario(t);
  const rows = board(db, {}).rows;
  assert.equal(rows[0].ref, o.transito);
  assert.ok(rows.slice(1).every(r => r.stage === "por_preparar"));
});

test("Filtros: registo, província, pesquisa por ref, nome, produto, cidade e telefone; LIKE escapado", t => {
  const { db, o } = scenario(t);
  assert.deepEqual(refs(db, { etapa: "todas", registo: "manual" }), [o.manual, o.manualEntregue].sort());
  assert.equal(refs(db, { etapa: "todas", registo: "gerida" }).length, 5);
  assert.deepEqual(refs(db, { etapa: "todas", provincia: "Gaza" }), [o.transito]);
  assert.deepEqual(refs(db, { etapa: "todas", q: o.retorno.slice(4, 16) }), [o.retorno]);
  assert.deepEqual(refs(db, { etapa: "todas", q: "carla" }), [o.entregue]);
  assert.deepEqual(refs(db, { etapa: "todas", q: "sabonete" }), [o.manual, o.manualEntregue].sort());
  assert.deepEqual(refs(db, { etapa: "todas", q: "xai" }), [o.transito]);
  assert.equal(refs(db, { etapa: "todas", q: "841234567" }).length, 7);
  assert.deepEqual(refs(db, { etapa: "todas", q: "%" }), []);
  assert.deepEqual(refs(db, { etapa: "todas", q: "_" }), []);
  const parsed = parseDeliveryFilters({ etapa: "inventada", registo: "estafeta", q: ["x"], provincia: 3 });
  assert.deepEqual(parsed, { q: "", etapa: "fila", provincia: "", registo: "" });
  assert.deepEqual(deliveryProvinces(db), ["Gaza", "Maputo"]);
});

test("Histórico de expedições e retornos vem dos eventos persistidos, mais recentes primeiro", t => {
  const { db, o } = scenario(t);
  const log = custodyLog(db);
  assert.equal(log.length, 6);
  assert.deepEqual(log.map(e => [e.ref, e.event]), [
    [o.cancelada, "cancel"], [o.retorno, "return_confirmed"], [o.retorno, "dispatch"],
    [o.entregue, "deliver"], [o.entregue, "dispatch"], [o.transito, "dispatch"],
  ]);
  assert.deepEqual([log[1].previous_state, log[1].next_state], ["in_transit", "reserved"]);
  assert.equal(log[0].title, "Creme gerido");
});

test("Consultas são só leitura e funcionam numa base anterior à custódia", t => {
  const { db } = scenario(t);
  const snap = () => ["orders", "stock_reservations", "stock_custody_events", "inventory_movements", "order_state_history"].map(n => db.prepare(`SELECT * FROM ${n} ORDER BY rowid`).all());
  const before = JSON.stringify(snap());
  board(db, {}); board(db, { etapa: "todas", q: "a" }); custodyLog(db);
  assert.equal(JSON.stringify(snap()), before);
  const old = new DatabaseSync(":memory:"); t.after(() => old.close());
  old.exec(`CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT); INSERT INTO links VALUES ('x','Antigo');
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT,name TEXT,phone TEXT,province TEXT,city TEXT,qty INTEGER,total INTEGER,state TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO orders(ref,slug,name,phone,province,city,qty,total,state) VALUES ('ENC-1','x','A','841','Maputo','Matola',1,100,'Em processamento');`);
  assert.deepEqual(board(old, {}).rows.map(r => [r.ref, r.stage, r.custody]), [["ENC-1", "por_preparar", null]]);
  assert.deepEqual(custodyLog(old), []);
});
