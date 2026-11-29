// FULL-OPS-01: read-only delivery queries. Stages are derived, never stored:
// - stock-managed orders follow the custody engine (stock_reservations.state);
// - manual orders only have the order state, so they are never shown "in transit".
// No courier, assignment or permission data exists, so none is invented here.

export const STAGES = Object.freeze({
  fila: "Fila de entregas",
  por_preparar: "Por preparar",
  em_transito: "Em trânsito",
  entregue: "Entregues",
  retornos: "Com retorno à loja",
  cancelada: "Canceladas",
  todas: "Todas",
});
export const TRACKING = Object.freeze({ gerida: "Custódia registada", manual: "Modo manual" });
export const HISTORY_EVENTS = Object.freeze({ dispatch: "Expedição", return_confirmed: "Retorno à loja", deliver: "Entrega confirmada", cancel: "Cancelada na loja" });
const LIMIT = 200;

const hasTable = (conn, name) => Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));

// One derived row per order. Custody tables are optional for databases created before them.
function base(conn) {
  const custody = hasTable(conn, "stock_reservations") && hasTable(conn, "stock_custody_events");
  const reservation = custody ? "r.state" : "NULL";
  const join = custody ? "LEFT JOIN stock_reservations r ON r.ref=o.ref" : "";
  const events = (event) => custody ? `(SELECT COUNT(*) FROM stock_custody_events e WHERE e.ref=o.ref AND e.event='${event}')` : "0";
  const last = custody ? "(SELECT MAX(e.created) FROM stock_custody_events e WHERE e.ref=o.ref)" : "NULL";
  return `WITH d AS (
    SELECT o.ref,o.name,o.phone,o.province,o.city,o.qty,o.total,o.state,o.created,l.title,
      ${reservation} AS custody,
      ${events("dispatch")} AS dispatches, ${events("return_confirmed")} AS returns,
      ${last} AS last_event,
      CASE
        WHEN ${reservation} IS NOT NULL THEN CASE ${reservation}
          WHEN 'reserved' THEN 'por_preparar' WHEN 'in_transit' THEN 'em_transito'
          WHEN 'consumed' THEN 'entregue' ELSE 'cancelada' END
        WHEN o.state IN ('Recebida','Em processamento') THEN 'por_preparar'
        WHEN o.state='Entregue' THEN 'entregue'
        ELSE 'cancelada'
      END AS stage
    FROM orders o JOIN links l ON l.slug=o.slug ${join}
  )`;
}

export function parseDeliveryFilters(params = {}) {
  const text = key => (typeof params[key] === "string" ? params[key].trim() : "");
  const etapa = Object.hasOwn(STAGES, text("etapa")) ? text("etapa") : "fila";
  const registo = Object.hasOwn(TRACKING, text("registo")) ? text("registo") : "";
  return { q: text("q").slice(0, 100), etapa, provincia: text("provincia").slice(0, 120), registo };
}

function where(filters) {
  const clauses = [], args = [];
  if (filters.etapa === "fila") clauses.push("stage IN ('por_preparar','em_transito')");
  else if (filters.etapa === "retornos") clauses.push("returns>0");
  else if (filters.etapa !== "todas") { clauses.push("stage=?"); args.push(filters.etapa); }
  if (filters.registo === "gerida") clauses.push("custody IS NOT NULL");
  if (filters.registo === "manual") clauses.push("custody IS NULL");
  if (filters.provincia) { clauses.push("province=?"); args.push(filters.provincia); }
  if (filters.q) {
    const like = "%" + filters.q.toLocaleLowerCase("pt").replace(/[\\%_]/g, c => "\\" + c) + "%";
    clauses.push("(lower(ref) LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\' OR lower(title) LIKE ? ESCAPE '\\' OR lower(city) LIKE ? ESCAPE '\\' OR replace(phone,' ','') LIKE ? ESCAPE '\\')");
    args.push(like, like, like, like, like.replace(/ /g, ""));
  }
  return { sql: clauses.length ? "WHERE " + clauses.join(" AND ") : "", args };
}

export function deliveryBoard(conn, filters) {
  const { sql, args } = where(filters);
  const order = filters.etapa === "fila" || filters.etapa === "por_preparar"
    ? "CASE stage WHEN 'em_transito' THEN 0 ELSE 1 END, created ASC, ref ASC"
    : "COALESCE(last_event,created) DESC, ref DESC";
  const rows = conn.prepare(`${base(conn)} SELECT ref,name,province,city,qty,total,state,title,custody,stage,dispatches,returns,
      datetime(created,'+2 hours') AS localTime, datetime(last_event,'+2 hours') AS lastEventLocal
    FROM d ${sql} ORDER BY ${order} LIMIT ${LIMIT + 1}`).all(...args);
  const counts = Object.fromEntries(Object.keys(STAGES).map(k => [k, 0]));
  for (const row of conn.prepare(`${base(conn)} SELECT stage,COUNT(*) AS n,SUM(returns>0) AS r FROM d GROUP BY stage`).all()) {
    counts[row.stage] = row.n; counts.retornos += row.r; counts.todas += row.n;
  }
  counts.fila = counts.por_preparar + counts.em_transito;
  return { rows: rows.slice(0, LIMIT), truncated: rows.length > LIMIT, counts };
}

// Stage counts for orders created in a period (reporting). Same derivation as the board.
export function deliveryStageCounts(conn, period = { clauses: [], args: [] }) {
  const where = period.clauses.length ? "WHERE " + period.clauses.map(c => c.replace("o.created", "created")).join(" AND ") : "";
  const counts = { por_preparar: 0, em_transito: 0, entregue: 0, cancelada: 0, retornos: 0, gerida: 0, manual: 0 };
  for (const r of conn.prepare(`${base(conn)} SELECT stage,COUNT(*) AS n,SUM(returns>0) AS r,SUM(custody IS NOT NULL) AS g FROM d ${where} GROUP BY stage`).all(...period.args)) {
    counts[r.stage] = r.n; counts.retornos += r.r; counts.gerida += r.g; counts.manual += r.n - r.g;
  }
  return counts;
}

export function deliveryProvinces(conn) {
  return conn.prepare("SELECT DISTINCT province FROM orders WHERE province<>'' ORDER BY province").all().map(r => r.province);
}

// Dispatches, returns and their outcomes as recorded by the custody engine.
export function custodyLog(conn, { limit = 50 } = {}) {
  if (!hasTable(conn, "stock_custody_events")) return [];
  return conn.prepare(`SELECT e.operation,e.ref,e.event,e.previous_state,e.next_state,
      datetime(e.created,'+2 hours') AS localTime,o.name,o.city,o.province,l.title,r.qty
    FROM stock_custody_events e JOIN orders o ON o.ref=e.ref JOIN links l ON l.slug=o.slug
    LEFT JOIN stock_reservations r ON r.ref=e.ref
    ORDER BY e.rowid DESC LIMIT ?`).all(Math.min(Math.max(1, limit | 0), 200));
}
