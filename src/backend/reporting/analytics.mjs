import { readSnapshot } from "../persistence/read-snapshot.mjs";
// FULL-OPS-02: read-only reports. Every figure is a query over stored rows; no estimates.
// Rules are reused, not restated:
// - period: reporting/orders.mjs periodClauses (Maputo calendar days on o.created);
// - ordered/cancelled/delivered: same CASEs as commercialTotals (current order state);
// - reconciled: finance/repository.mjs collectionFor (settled collection of a delivered order);
// - delivery stages and returns: deliveries/queries.mjs deliveryStageCounts.
import { periodClauses, parseFilters } from "./orders.mjs";
import { collectionFor } from "../finance/repository.mjs";
import { deliveryStageCounts } from "../deliveries/queries.mjs";

export const GROUPINGS = Object.freeze({ dia: "Dia", semana: "Semana (início à segunda)", mes: "Mês" });
const bucket = {
  dia: "date(o.created,'+2 hours')",
  semana: "date(o.created,'+2 hours','-6 days','weekday 1')",
  mes: "strftime('%Y-%m',o.created,'+2 hours')",
};
const hasTable = (conn, name) => Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));
const where = (period, extra = []) => {
  const all = [...period.clauses, ...extra];
  return all.length ? " WHERE " + all.join(" AND ") : "";
};
const AMOUNTS = `COUNT(*) AS orders, COALESCE(SUM(o.qty),0) AS units, COALESCE(SUM(o.total),0) AS ordered,
  COALESCE(SUM(CASE WHEN o.state='Cancelada' THEN o.total ELSE 0 END),0) AS cancelled,
  COALESCE(SUM(CASE WHEN o.state='Entregue' THEN o.total ELSE 0 END),0) AS delivered,
  COUNT(CASE WHEN o.state='Cancelada' THEN 1 END) AS cancelledOrders,
  COUNT(CASE WHEN o.state='Entregue' THEN 1 END) AS deliveredOrders`;

export function parseReportParams(params = {}) {
  const pick = key => (typeof params[key] === "string" ? params[key].trim() : "");
  // Date validation is the orders report rule (rejects impossible dates such as 2026-13-01).
  const dates = parseFilters({ de: pick("de") || undefined, ate: pick("ate") || undefined });
  if (dates.error) return { error: dates.error };
  const agrupar = Object.hasOwn(GROUPINGS, pick("agrupar")) ? pick("agrupar") : "mes";
  return { filters: dates.filters, agrupar };
}

// Reconciliation of delivered orders in the period, delegated to the finance rule per order.
function reconciliation(conn, period) {
  const refs = conn.prepare("SELECT o.ref FROM orders o" + where(period, ["o.state='Entregue'"])).all(...period.args);
  const out = { settled: 0, settledOrders: 0, declared: 0, declaredOrders: 0, divergenceOrders: 0, unreconciled: 0 };
  if (!hasTable(conn, "collection_events")) {
    for (const { ref } of refs) out.unreconciled += conn.prepare("SELECT total FROM orders WHERE ref=?").get(ref).total;
    return out;
  }
  for (const { ref } of refs) {
    const c = collectionFor(conn, ref);
    out.settled += c.received; out.unreconciled += c.pending;
    if (c.status === "settled") out.settledOrders++;
    if (c.status === "declared" || c.status === "divergence") { out.declared += c.declared; out.declaredOrders++; }
    if (c.status === "divergence") out.divergenceOrders++;
  }
  return out;
}

export function salesSummary(conn, filters) {
  return readSnapshot(conn, () => salesSummaryInSnapshot(conn, filters));
}

function salesSummaryInSnapshot(conn, filters) {
  const period = periodClauses(filters);
  const totals = conn.prepare("SELECT " + AMOUNTS + " FROM orders o" + where(period)).get(...period.args);
  return { ...totals, ...reconciliation(conn, period) };
}

export function salesTimeline(conn, filters, agrupar = "mes") {
  const period = periodClauses(filters), key = bucket[agrupar] ?? bucket.mes;
  return conn.prepare(`SELECT ${key} AS period, ${AMOUNTS} FROM orders o${where(period)} GROUP BY period ORDER BY period`).all(...period.args);
}

export function salesByProduct(conn, filters) {
  const period = periodClauses(filters);
  return conn.prepare(`SELECT COALESCE(p.id,'link:'||o.slug) AS id, COALESCE(p.name,l.title) AS name, COUNT(DISTINCT o.slug) AS links, ${AMOUNTS}
    FROM orders o JOIN links l ON l.slug=o.slug LEFT JOIN product_links pl ON pl.slug=o.slug LEFT JOIN products p ON p.id=pl.product_id
    ${where(period)} GROUP BY 1,2 ORDER BY ordered DESC, name`).all(...period.args);
}

export function salesByProvince(conn, filters) {
  const period = periodClauses(filters);
  return conn.prepare(`SELECT o.province AS province, COUNT(DISTINCT o.city) AS cities, ${AMOUNTS}
    FROM orders o${where(period)} GROUP BY o.province ORDER BY orders DESC, province`).all(...period.args);
}

// Stages refer to orders created in the period; custody events are counted by their own date.
export function deliveryIndicators(conn, filters) {
  const stages = deliveryStageCounts(conn, periodClauses(filters, "o.created"));
  const events = { dispatch: 0, return_confirmed: 0, deliver: 0, cancel: 0 };
  if (hasTable(conn, "stock_custody_events")) {
    const period = periodClauses(filters, "e.created");
    for (const r of conn.prepare("SELECT event,COUNT(*) AS n FROM stock_custody_events e" + where(period) + " GROUP BY event").all(...period.args)) events[r.event] = r.n;
  }
  return { stages, events };
}

export function inventoryMovements(conn, filters) {
  return readSnapshot(conn, () => inventoryMovementsInSnapshot(conn, filters));
}

function inventoryMovementsInSnapshot(conn, filters) {
  if (!hasTable(conn, "inventory_movements")) return { products: [], recent: [] };
  const period = periodClauses(filters, "m.created");
  const products = conn.prepare(`SELECT p.id,p.name,
      COALESCE(SUM(CASE WHEN m.kind='opening' THEN m.delta END),0) AS opening,
      COALESCE(SUM(CASE WHEN m.kind='adjustment' AND m.delta>0 THEN m.delta END),0) AS entries,
      COALESCE(SUM(CASE WHEN m.delta<0 THEN -m.delta END),0) AS exits,
      COUNT(*) AS movements,
      (SELECT balance FROM inventory_movements x WHERE x.product_id=p.id ORDER BY x.id DESC LIMIT 1) AS balance
    FROM inventory_movements m JOIN products p ON p.id=m.product_id${where(period)}
    GROUP BY p.id,p.name ORDER BY p.name,p.id`).all(...period.args);
  const recent = conn.prepare(`SELECT m.id,p.name,m.kind,m.delta,m.balance,m.reason,datetime(m.created,'+2 hours') AS localTime
    FROM inventory_movements m JOIN products p ON p.id=m.product_id${where(period)} ORDER BY m.id DESC LIMIT 50`).all(...period.args);
  return { products, recent };
}

export function fullReport(conn, filters, agrupar) {
  return readSnapshot(conn, () => fullReportInSnapshot(conn, filters, agrupar));
}

function fullReportInSnapshot(conn, filters, agrupar) {
  return {
    summary: salesSummary(conn, filters), timeline: salesTimeline(conn, filters, agrupar),
    products: salesByProduct(conn, filters), provinces: salesByProvince(conn, filters),
    deliveries: deliveryIndicators(conn, filters), inventory: inventoryMovements(conn, filters),
  };
}
