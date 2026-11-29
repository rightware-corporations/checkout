import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { ensureCatalog, createProduct, publishCatalogLink, changeProductState } from "../src/backend/catalog/repository.mjs";
import { ensureInventory, recordMovement, inventoryFor } from "../src/backend/inventory/repository.mjs";
import { ensureReservations, stockPosition, transitionReservation } from "../src/backend/inventory/reservations.mjs";
import { ensureStockPolicy, enableStockManagement } from "../src/backend/inventory/policy.mjs";
import { ensureOrderHistory } from "../src/backend/orders/history.mjs";
import { submitOrder } from "../src/backend/orders/submission.mjs";
import { ensureIdentity, configureOwner, authenticate } from "../src/backend/identity/repository.mjs";
import { ensureTeam, inviteMember, activateMember } from "../src/backend/team/repository.mjs";
import { ensureStockRequests, requestStockCorrection, decideStockCorrection } from "../src/backend/team/stock-requests.mjs";
import { inventoryMovements } from "../src/backend/reporting/analytics.mjs";
import { parseStockFilters, stockBoard, productHistory, movementsLog, fromRoute, stockRoute } from "../src/backend/inventory/board.mjs";

function setup(t) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,max_qty INTEGER NOT NULL,image TEXT NOT NULL,bairro INTEGER NOT NULL);
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),submission TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,province TEXT NOT NULL,city TEXT NOT NULL,bairro TEXT NOT NULL,address TEXT NOT NULL,qty INTEGER NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,total INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));`);
  ensureCatalog(db); ensureOrderHistory(db); ensureInventory(db); ensureReservations(db); ensureStockPolicy(db); ensureIdentity(db); ensureTeam(db); ensureStockRequests(db);
  const product = name => createProduct(db, { name, description: "", price: 10000, image: "" });
  const link = id => { const slug = randomUUID().replace(/-/g, "").slice(0, 18); assert.equal(publishCatalogLink(db, { productId: id, revision: 1, slug, terms: { price: "100", delivery: "0", max: "5" }, bairro: false }), "ok"); return slug; };
  const move = (id, quantity) => assert.equal(recordMovement(db, { productId: id, operation: randomUUID(), revision: inventoryFor(db, id).revision, quantity, reason: "QA" }).status, "ok");
  const buy = (slug, qty) => submitOrder(db, { slug, submission: randomUUID(), qty, name: "C", phone: "841234567", province: "Maputo", city: "M", bairro: "", address: "R" });
  const p = { creme: product("Creme gerido"), sabao: product("Sabão manual"), oleo: product("Óleo sem contagem"), velho: product("Velho arquivado") };
  move(p.creme, 5); assert.equal(enableStockManagement(db, p.creme), "ok");
  const slug = link(p.creme); const r1 = buy(slug, 3).ref; buy(slug, 2);
  assert.equal(transitionReservation(db, r1, "dispatch", randomUUID()), "ok"); assert.equal(transitionReservation(db, r1, "deliver", randomUUID()), "ok");
  move(p.sabao, 3); buy(link(p.sabao), 2);
  move(p.velho, 4); assert.equal(changeProductState(db, p.velho, 1, "archived"), "ok");
  // Staff proposal approved by the owner produces the movement through the engine.
  configureOwner(db, { username: "dona.qa", password: "qa-owner-password-2026" });
  const owner = authenticate(db, { username: "dona.qa", password: "qa-owner-password-2026" }).token;
  const code = inviteMember(db, { ownerToken: owner, username: "stock.qa", role: "stock" }).code;
  const staff = activateMember(db, { username: "stock.qa", code, password: "qa-team-password-2026" }).token;
  const id = randomUUID();
  assert.equal(requestStockCorrection(db, { token: staff, id, productId: p.sabao, revision: inventoryFor(db, p.sabao).revision, delta: 4, reason: "Recontagem" }), "ok");
  assert.equal(decideStockCorrection(db, { ownerToken: owner, id, decision: "approve", reason: "ok" }), "ok");
  assert.equal(requestStockCorrection(db, { token: staff, id: randomUUID(), productId: p.creme, revision: inventoryFor(db, p.creme).revision, delta: 1, reason: "Pendente" }), "ok");
  return { db, p };
}
const board = (db, params) => stockBoard(db, parseStockFilters(params).filters);

test("Posições vêm do motor: físico, reservado e disponível; situações e contagens", t => {
  const { db, p } = setup(t), b = board(db, {});
  for (const row of b.rows) assert.deepEqual([row.physical, row.reserved, row.available], Object.values(stockPosition(db, row.id)));
  const by = Object.fromEntries(b.rows.map(r => [r.id, r]));
  assert.deepEqual([by[p.creme].physical, by[p.creme].reserved, by[p.creme].available, by[p.creme].situation, by[p.creme].managed], [2, 2, 0, "esgotado", true]);
  assert.deepEqual([by[p.sabao].physical, by[p.sabao].available, by[p.sabao].situation, by[p.sabao].managed], [7, 7, "disponivel", false]);
  assert.deepEqual([by[p.oleo].physical, by[p.oleo].available, by[p.oleo].situation], [null, null, "sem_saldo"]);
  assert.equal(by[p.creme].pending, 1); assert.equal(by[p.sabao].pending, 0);
  assert.deepEqual(b.counts, { todos: 4, sem_saldo: 1, esgotado: 1, disponivel: 2, pendentes: 1 });
});

test("Filtros por situação, reservas, estado e nome; período usa os totais dos relatórios", t => {
  const { db, p } = setup(t), ids = params => board(db, params).rows.map(r => r.id).sort();
  assert.deepEqual(ids({ situacao: "esgotado" }), [p.creme]);
  assert.deepEqual(ids({ situacao: "sem_saldo" }), [p.oleo]);
  assert.deepEqual(ids({ modo: "gerido" }), [p.creme]);
  assert.deepEqual(ids({ estado: "archived" }), [p.velho]);
  assert.deepEqual(ids({ q: "SABÃO" }), [p.sabao]);
  const totals = Object.fromEntries(inventoryMovements(db, {}).products.map(x => [x.id, x]));
  for (const row of board(db, {}).rows) assert.deepEqual(row.period ?? null, totals[row.id] ?? null);
  assert.equal(board(db, { de: "2020-01-01", ate: "2020-01-02" }).rows.every(r => r.period === null), true);
  for (const bad of [{ de: "2026-13-01" }, { de: "2026-02-02", ate: "2026-02-01" }]) assert.ok(parseStockFilters(bad).error);
  assert.deepEqual(parseStockFilters({ situacao: "inventado", modo: "x", estado: "y" }).filters, { q: "", situacao: "todos", modo: "", estado: "" });
});

test("Histórico por produto: ordem, origem de proposta aprovada, período e produto inexistente", t => {
  const { db, p } = setup(t), h = productHistory(db, p.sabao);
  assert.deepEqual(h.rows.map(m => [m.kind, m.delta, m.balance, m.proposedBy]), [["adjustment", 4, 7, "stock.qa"], ["opening", 3, 3, null]]);
  assert.deepEqual(productHistory(db, p.creme).rows.map(m => m.delta), [-3, 5]);
  assert.equal(productHistory(db, p.creme, { de: "2020-01-01", ate: "2020-01-01" }).rows.length, 0);
  assert.equal(productHistory(db, "inexistente"), null);
  assert.equal(movementsLog(db).length, 5);
  assert.equal(fromRoute(stockRoute("legacy:abc").split("/").pop()), "legacy:abc");
});

test("Consultas só de leitura", t => {
  const { db, p } = setup(t);
  const snap = () => JSON.stringify(["inventory_movements", "stock_reservations", "stock_correction_requests", "orders"].map(n => db.prepare(`SELECT * FROM ${n}`).all()));
  const before = snap(); board(db, {}); board(db, { situacao: "esgotado", de: "2026-01-01" }); productHistory(db, p.creme); movementsLog(db);
  assert.equal(snap(), before);
});
