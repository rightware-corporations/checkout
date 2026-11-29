import { inventoryFor } from "./repository.mjs";

export function ensureStockPolicy(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS stock_managed_products (
    product_id TEXT PRIMARY KEY REFERENCES products(id),
    enabled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor TEXT NOT NULL CHECK(actor='seller-session')
  )`);
}
function hasPolicy(conn) {
  return Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='stock_managed_products'").get());
}
export function managesStock(conn, productId) {
  return hasPolicy(conn) && Boolean(conn.prepare("SELECT 1 FROM stock_managed_products WHERE product_id=?").get(productId));
}
export function linkManagesStock(conn, slug) {
  return hasPolicy(conn) && Boolean(conn.prepare("SELECT 1 FROM stock_managed_products m JOIN product_links p USING(product_id) WHERE p.slug=?").get(slug));
}
// One-way enrolment. Old open orders must be resolved before policy changes.
export function enableStockManagement(conn, productId) {
  if (typeof productId !== "string") return "invalid";
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = (() => {
      if (managesStock(conn, productId)) return "replayed";
      const product=conn.prepare("SELECT state FROM products WHERE id=?").get(productId);
      if (!product || product.state!=="active") return "unavailable";
      if (inventoryFor(conn,productId).physical===null) return "unknown";
      if (conn.prepare(`SELECT 1 FROM orders o JOIN product_links p ON p.slug=o.slug
        WHERE p.product_id=? AND o.state NOT IN ('Entregue','Cancelada') LIMIT 1`).get(productId)) return "pending";
      conn.prepare("INSERT INTO stock_managed_products(product_id,actor) VALUES (?,'seller-session')").run(productId);
      return "ok";
    })();
    conn.exec("COMMIT"); return result;
  } catch (error) { conn.exec("ROLLBACK"); throw error; }
}
