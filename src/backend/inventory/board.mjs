import { readSnapshot } from "../persistence/read-snapshot.mjs";
// FULL-OPS-03: read-only inventory board. Positions come from the engine
// (stockPosition, managesStock); period totals from reporting/analytics inventoryMovements.
// No movement is written here and no reservation/custody rule is restated.
import { stockPosition } from "./reservations.mjs";
import { managesStock } from "./policy.mjs";
import { inventoryMovements } from "../reporting/analytics.mjs";
import { periodClauses, parseFilters } from "../reporting/orders.mjs";

export const SITUATIONS = Object.freeze({ todos: "Todos", sem_saldo: "Sem saldo inicial", esgotado: "Esgotados", disponivel: "Com disponibilidade" });
export const MODES = Object.freeze({ gerido: "Reservas activas", manual: "Modo manual" });
export const PRODUCT_STATES = Object.freeze({ active: "Activo", archived: "Arquivado" });
const hasTable = (conn, name) => Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));

export const productRoute = id => "/gestao/produtos/" + encodeURIComponent(id.startsWith("legacy:") ? "legacy-" + id.slice(7) : id);
export const stockRoute = id => "/gestao/stock/" + encodeURIComponent(id.startsWith("legacy:") ? "legacy-" + id.slice(7) : id);
export const fromRoute = id => (String(id).startsWith("legacy-") ? "legacy:" + String(id).slice(7) : String(id));

export function parseStockFilters(params = {}) {
  const pick = key => (typeof params[key] === "string" ? params[key].trim() : "");
  const filters = {
    q: pick("q").slice(0, 100),
    situacao: Object.hasOwn(SITUATIONS, pick("situacao")) ? pick("situacao") : "todos",
    modo: Object.hasOwn(MODES, pick("modo")) ? pick("modo") : "",
    estado: Object.hasOwn(PRODUCT_STATES, pick("estado")) ? pick("estado") : "",
  };
  const dates = parseFilters({ de: pick("de") || undefined, ate: pick("ate") || undefined });
  if (dates.error) return { error: dates.error };
  return { filters: { ...filters, ...dates.filters } };
}

const situationOf = pos => (pos.physical === null ? "sem_saldo" : pos.available <= 0 ? "esgotado" : "disponivel");

export function stockBoard(conn, filters) {
  return readSnapshot(conn, () => stockBoardInSnapshot(conn, filters));
}

function stockBoardInSnapshot(conn, filters) {
  const pending = hasTable(conn, "stock_correction_requests")
    ? Object.fromEntries(conn.prepare("SELECT product_id,COUNT(*) AS n FROM stock_correction_requests WHERE state='pending' GROUP BY product_id").all().map(r => [r.product_id, r.n]))
    : {};
  const last = conn.prepare("SELECT datetime(created,'+2 hours') AS t FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1");
  const all = conn.prepare("SELECT id,name,state FROM products ORDER BY name,id").all().map(p => {
    const position = stockPosition(conn, p.id), managed = managesStock(conn, p.id);
    return { ...p, ...position, managed, situation: situationOf(position), pending: pending[p.id] ?? 0, lastMovement: last.get(p.id)?.t ?? null };
  });
  const counts = { todos: all.length, sem_saldo: 0, esgotado: 0, disponivel: 0, pendentes: 0 };
  for (const p of all) { counts[p.situation]++; if (p.pending) counts.pendentes++; }
  const q = filters.q.toLocaleLowerCase("pt");
  const rows = all.filter(p => (filters.situacao === "todos" || p.situation === filters.situacao)
    && (!filters.modo || (filters.modo === "gerido") === p.managed)
    && (!filters.estado || p.state === filters.estado)
    && (!q || p.name.toLocaleLowerCase("pt").includes(q)));
  const totals = inventoryMovements(conn, filters);
  const periodById = Object.fromEntries(totals.products.map(t => [t.id, t]));
  return { rows: rows.map(p => ({ ...p, period: periodById[p.id] ?? null })), counts, recent: totals.recent };
}

// Full history of one product (optionally within the period), newest first, with the
// proposal that produced a movement when it came from an approved staff correction.
export function productHistory(conn, productId, filters = {}, { limit = 200 } = {}) {
  return readSnapshot(conn, () => productHistoryInSnapshot(conn, productId, filters, { limit }));
}

function productHistoryInSnapshot(conn, productId, filters = {}, { limit = 200 } = {}) {
  const product = conn.prepare("SELECT id,name,state FROM products WHERE id=?").get(productId);
  if (!product) return null;
  const period = periodClauses(filters, "m.created");
  const proposals = hasTable(conn, "stock_correction_requests");
  const where = ["m.product_id=?", ...period.clauses].join(" AND ");
  const rows = conn.prepare(`SELECT m.id,m.kind,m.delta,m.balance,m.reason,datetime(m.created,'+2 hours') AS localTime
      ${proposals ? ",r.username AS proposedBy" : ",NULL AS proposedBy"}
    FROM inventory_movements m ${proposals ? "LEFT JOIN stock_correction_requests r ON r.movement=m.operation" : ""}
    WHERE ${where} ORDER BY m.id DESC LIMIT ?`).all(productId, ...period.args, Math.min(Math.max(1, limit | 0), 1000) + 1);
  return { product, position: stockPosition(conn, productId), managed: managesStock(conn, productId),
    rows: rows.slice(0, limit), truncated: rows.length > limit };
}

// Every movement in the period across products (CSV), newest first, bounded.
export function movementsLog(conn, filters = {}, limit = 10000) {
  const period = periodClauses(filters, "m.created");
  return conn.prepare(`SELECT m.id,p.name,m.kind,m.delta,m.balance,m.reason,datetime(m.created,'+2 hours') AS localTime
    FROM inventory_movements m JOIN products p ON p.id=m.product_id
    ${period.clauses.length ? "WHERE " + period.clauses.join(" AND ") : ""} ORDER BY m.id DESC LIMIT ?`).all(...period.args, limit);
}
