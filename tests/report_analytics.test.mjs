import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { ensureCatalog, createProduct, publishCatalogLink } from "../src/backend/catalog/repository.mjs";
import { ensureInventory, recordMovement, inventoryFor } from "../src/backend/inventory/repository.mjs";
import { ensureReservations, transitionReservation } from "../src/backend/inventory/reservations.mjs";
import { ensureStockPolicy } from "../src/backend/inventory/policy.mjs";
import { ensureOrderHistory, recordOrderState } from "../src/backend/orders/history.mjs";
import { submitOrder } from "../src/backend/orders/submission.mjs";
import { ensureCollections, recordCollection, collectionFor } from "../src/backend/finance/repository.mjs";
import { commercialTotals } from "../src/backend/reporting/orders.mjs";
import { deliveryBoard, parseDeliveryFilters } from "../src/backend/deliveries/queries.mjs";
import { parseReportParams, salesSummary, salesTimeline, salesByProduct, salesByProvince, deliveryIndicators, inventoryMovements } from "../src/backend/reporting/analytics.mjs";
import { reportCsv } from "../src/backend/reporting/analytics-csv.mjs";

function setup(t) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,max_qty INTEGER NOT NULL,image TEXT NOT NULL,bairro INTEGER NOT NULL);
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),submission TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,province TEXT NOT NULL,city TEXT NOT NULL,bairro TEXT NOT NULL,address TEXT NOT NULL,qty INTEGER NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,total INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));`);
  ensureCatalog(db); ensureOrderHistory(db); ensureInventory(db); ensureReservations(db); ensureStockPolicy(db); ensureCollections(db);
  const product = (name, price) => { const id = createProduct(db, { name, description: "", price, image: "" }); const slug = randomUUID().replace(/-/g, "").slice(0, 18);
    assert.equal(publishCatalogLink(db, { productId: id, revision: 1, slug, terms: { price: String(price / 100), delivery: "100", max: "5" }, bairro: false }), "ok"); return { id, slug }; };
  const creme = product("Creme", 99900), sabao = product("Sabão", 20000);
  recordMovement(db, { productId: creme.id, operation: randomUUID(), revision: 0, quantity: 20, reason: "Contagem" });
  db.prepare("INSERT INTO stock_managed_products(product_id,actor) VALUES (?,'seller-session')").run(creme.id);
  const buy = (p, qty, province, created) => { const r = submitOrder(db, { slug: p.slug, submission: randomUUID(), qty, name: "=HYPERLINK(1)", phone: "841234567", province, city: province + " cidade", bairro: "", address: "Rua" });
    assert.equal(r.status, "created"); db.prepare("UPDATE orders SET created=? WHERE ref=?").run(created, r.ref); return r.ref; };
  const go = (ref, e) => assert.equal(transitionReservation(db, ref, e, randomUUID()), "ok");
  const o = {
    // 2026-01-31 22:30 UTC is already 1 Feb in Maputo.
    a: buy(creme, 2, "Maputo", "2026-01-31 22:30:00"), b: buy(creme, 1, "Gaza", "2026-01-15 10:00:00"),
    c: buy(creme, 1, "Maputo", "2026-02-09 08:00:00"), d: buy(sabao, 3, "Maputo", "2026-02-10 12:00:00"),
    e: buy(sabao, 1, "Sofala", "2026-03-01 09:00:00"),
  };
  go(o.a, "dispatch"); go(o.a, "deliver"); go(o.b, "dispatch"); go(o.b, "return_confirmed"); go(o.c, "cancel");
  assert.equal(recordOrderState(db, o.d, "Entregue"), "ok");
  const settle = (ref, declared, counted) => { recordCollection(db, { ref, operation: randomUUID(), revision: collectionFor(db, ref).revision, kind: "declare", amount: declared, reason: "QA" });
    if (counted !== undefined) recordCollection(db, { ref, operation: randomUUID(), revision: collectionFor(db, ref).revision, kind: "check", amount: counted, reason: "QA" }); };
  settle(o.a, 209800, 209800); settle(o.d, 60000, 50000);
  return { db, o, creme, sabao };
}

test("Totais sem filtro coincidem com commercialTotals; conciliado vem da regra financeira", t => {
  const { db, o } = setup(t), s = salesSummary(db, {}), c = commercialTotals(db);
  assert.deepEqual([s.orders, s.ordered, s.cancelled, s.delivered], [c.total, c.ordered, c.cancelled, c.delivered]);
  assert.equal(s.delivered, 209800 + 70000);
  assert.equal(s.settled, collectionFor(db, o.a).received); assert.equal(s.settled, 209800);
  assert.equal(s.unreconciled, 70000); assert.equal(s.settled + s.unreconciled, s.delivered);
  assert.deepEqual([s.settledOrders, s.declaredOrders, s.divergenceOrders, s.declared], [1, 1, 1, 60000]);
});

test("Período em dias de Maputo e agrupamentos dia/semana/mês", t => {
  const { db } = setup(t);
  assert.deepEqual(salesTimeline(db, {}, "mes").map(r => [r.period, r.orders]), [["2026-01", 1], ["2026-02", 3], ["2026-03", 1]]);
  assert.deepEqual(salesTimeline(db, { de: "2026-02-01", ate: "2026-02-01" }, "dia").map(r => [r.period, r.orders]), [["2026-02-01", 1]]);
  assert.deepEqual(salesTimeline(db, { de: "2026-02-01", ate: "2026-02-28" }, "semana").map(r => [r.period, r.orders]), [["2026-01-26", 1], ["2026-02-09", 2]]);
  assert.equal(salesSummary(db, { de: "2026-02-01", ate: "2026-02-28" }).orders, 3);
  assert.equal(salesSummary(db, { ate: "2026-01-31" }).orders, 1);
  // Reconciliation must honour the period too (regression: args were not bound).
  const feb = salesSummary(db, { de: "2026-02-01", ate: "2026-02-28" });
  assert.deepEqual([feb.delivered, feb.settled, feb.unreconciled, feb.divergenceOrders], [209800 + 70000, 209800, 70000, 1]);
  const jan = salesSummary(db, { de: "2026-01-01", ate: "2026-01-31" });
  assert.deepEqual([jan.delivered, jan.settled, jan.unreconciled], [0, 0, 0]);
  for (const bad of [{ de: "2026-13-01" }, { ate: "2026-00-10" }, { de: "2026-02-30" }, { de: "2026-03-01", ate: "2026-02-01" }, { de: "ontem" }]) assert.ok(parseReportParams(bad).error);
  assert.deepEqual(parseReportParams({ agrupar: "trimestre" }), { filters: {}, agrupar: "mes" });
});

test("Produto e província somam ao resumo", t => {
  const { db, creme, sabao } = setup(t), s = salesSummary(db, {});
  const products = salesByProduct(db, {}), provinces = salesByProvince(db, {});
  for (const list of [products, provinces]) for (const key of ["orders", "units", "ordered", "cancelled", "delivered"]) assert.equal(list.reduce((n, r) => n + r[key], 0), s[key], key);
  assert.deepEqual(products.map(p => [p.id, p.orders, p.units]), [[creme.id, 3, 4], [sabao.id, 2, 4]]);
  assert.deepEqual(provinces.map(p => [p.province, p.orders]), [["Maputo", 3], ["Gaza", 1], ["Sofala", 1]]);
});

test("Entregas reutilizam as etapas da central; inventário reflecte baixas", t => {
  const { db, creme } = setup(t), d = deliveryIndicators(db, {}), board = deliveryBoard(db, parseDeliveryFilters({ etapa: "todas" })).counts;
  for (const k of ["por_preparar", "em_transito", "entregue", "cancelada", "retornos"]) assert.equal(d.stages[k], board[k], k);
  assert.deepEqual(d.events, { dispatch: 2, return_confirmed: 1, deliver: 1, cancel: 1 });
  assert.equal(d.stages.gerida + d.stages.manual, 5);
  const inv = inventoryMovements(db, {}).products.find(p => p.id === creme.id);
  assert.deepEqual([inv.opening, inv.entries, inv.exits, inv.balance], [20, 0, 2, inventoryFor(db, creme.id).physical]);
});

test("CSV por secção com cabeçalho, valores em MT e células perigosas neutralizadas; consultas só leitura", t => {
  const { db } = setup(t);
  const snap = () => JSON.stringify(["orders", "inventory_movements", "stock_reservations", "collection_events"].map(n => db.prepare(`SELECT * FROM ${n}`).all()));
  const before = snap();
  const resumo = reportCsv(db, {}, "mes", "resumo");
  assert.ok(resumo.startsWith("﻿\"Indicador\";\"Valor\""));
  assert.match(resumo, /"Entregue e conciliado \(MT\)";"2098,00"/);
  assert.match(resumo, /"Entregue por conciliar \(MT\)";"700,00"/);
  for (const section of ["periodo", "produtos", "provincias", "entregas", "inventario"]) assert.ok(reportCsv(db, {}, "mes", section).split("\r\n").length > 2, section);
  db.prepare("UPDATE products SET name='=SUM(A1)' WHERE name='Creme'").run();
  assert.match(reportCsv(db, {}, "mes", "produtos"), /"Texto: =SUM\(A1\)"/);
  db.prepare("UPDATE products SET name='Creme' WHERE name='=SUM(A1)'").run();
  assert.equal(snap(), before);
});
