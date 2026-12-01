import { readSnapshot } from "../persistence/read-snapshot.mjs";
// Stored timestamps are UTC. Business dates use Africa/Maputo (UTC+02:00).
const fields = ["q", "produto", "provincia", "estado", "de", "ate"];

function validDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day + "T");
}

export function parseFilters(params) {
  const filters = {};
  for (const key of fields) {
    const values = params instanceof URLSearchParams ? params.getAll(key) : params[key];
    const value = Array.isArray(values) ? values.length <= 1 ? values[0] : null : values;
    if (value === null || (value !== undefined && typeof value !== "string")) {
      return {error:"Filtro repetido ou inválido."};
    }
    if (value?.trim()) filters[key] = value.trim();
  }
  if ([filters.de, filters.ate].some(day => day && !validDay(day))) return {error:"Indica datas válidas."};
  if (filters.de && filters.ate && filters.de > filters.ate) return {error:"A data final deve ser igual ou posterior à inicial."};
  return {filters};
}

const source = `FROM orders o JOIN links l ON l.slug=o.slug
  LEFT JOIN product_links pl ON pl.slug=o.slug
  LEFT JOIN products p ON p.id=pl.product_id`;

// Maputo calendar days [de, ate] on a UTC timestamp column. Shared with reporting/analytics.mjs.
export function periodClauses(filters, column = "o.created") {
  const clauses = [], args = [];
  if (filters.de) { clauses.push(column + " >= datetime(?, '-2 hours')"); args.push(filters.de); }
  if (filters.ate) { clauses.push(column + " < datetime(?, '+1 day', '-2 hours')"); args.push(filters.ate); }
  return { clauses, args };
}

export function orderReport(conn, filters, page) {
  // The unpaged CSV uses a single lazy SELECT, not a prematurely committed snapshot.
  if (page === undefined) return orderReportQuery(conn, filters, page);
  return readSnapshot(conn, () => orderReportQuery(conn, filters, page));
}

function orderReportQuery(conn, filters, page) {
  const clauses = [], args = [];
  function add(sql, ...values) { clauses.push(sql); args.push(...values); }
  if (filters.produto) add("pl.product_id = ?", filters.produto);
  if (filters.provincia) add("o.province = ?", filters.provincia);
  if (filters.estado) add("o.state = ?", filters.estado);
  const period = periodClauses(filters);
  clauses.push(...period.clauses); args.push(...period.args);
  if (filters.q) {
    const columns = ["o.ref","o.name","o.phone","l.title","p.name","o.city"];
    add("(" + columns.map(col => "instr(lower("+col+"),lower(?)) > 0").join(" OR ") + ")", ...columns.map(()=>filters.q));
  }
  const where = clauses.length ? " WHERE " + clauses.join(" AND ") : "";
  const sql = `SELECT o.ref,o.name,o.phone,o.qty,o.total,o.state,o.province,o.city,
    datetime(o.created,'+2 hours') AS localTime,l.title ${source}${where} ORDER BY o.created DESC,o.rowid DESC`;
  if (page === undefined) return conn.prepare(sql).iterate(...args);
  const {count} = conn.prepare("SELECT COUNT(*) AS count "+source+where).get(...args);
  const pages = Math.max(1, Math.ceil(count/50));
  const current = Math.min(pages, Number.isSafeInteger(page) && page>0 ? page : 1);
  const rows = conn.prepare(sql+" LIMIT 50 OFFSET ?").all(...args,(current-1)*50);
  return {rows,count,pages,current};
}

export function reportOptions(conn) {
  return {
    products:conn.prepare("SELECT DISTINCT p.id,p.name FROM orders o JOIN product_links pl USING(slug) JOIN products p ON p.id=pl.product_id ORDER BY p.name,p.id").all(),
    provinces:conn.prepare("SELECT DISTINCT province FROM orders ORDER BY province").all().map(row=>row.province),
    states:conn.prepare("SELECT DISTINCT state FROM orders ORDER BY state").all().map(row=>row.state),
  };
}

export function commercialTotals(conn) {
  return conn.prepare(`SELECT COUNT(*) AS total, COUNT(CASE WHEN state='Recebida' THEN 1 END) AS novas,
    COALESCE(SUM(total),0) AS ordered,
    COALESCE(SUM(CASE WHEN state='Cancelada' THEN total ELSE 0 END),0) AS cancelled,
    COALESCE(SUM(CASE WHEN state='Entregue' THEN total ELSE 0 END),0) AS delivered FROM orders`).get();
}
