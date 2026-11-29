const LIMIT = 1000000000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureInventory(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS inventory_movements (
    id INTEGER PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
    operation TEXT NOT NULL UNIQUE, prior_id INTEGER NOT NULL CHECK(prior_id>=0),
    kind TEXT NOT NULL CHECK(kind IN ('opening','adjustment')),
    delta INTEGER NOT NULL CHECK(delta BETWEEN -1000000000 AND 1000000000),
    balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 1000000000),
    reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
    actor TEXT NOT NULL CHECK(actor='seller-session'),
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((kind='opening' AND prior_id=0 AND delta=balance) OR
          (kind='adjustment' AND prior_id>0 AND delta<>0)),
    UNIQUE(product_id,prior_id)
  );
  CREATE INDEX IF NOT EXISTS inventory_product_history ON inventory_movements(product_id,id DESC);`);
}

export function inventoryFor(conn, productId) {
  const row = conn.prepare("SELECT id,balance FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1").get(productId);
  return row ? { revision: row.id, physical: row.balance } : { revision: 0, physical: null };
}

export function reservedUnits(conn, productId) {
  if (!conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='stock_reservations'").get()) return 0;
  return conn.prepare("SELECT COALESCE(SUM(qty),0) AS qty FROM stock_reservations WHERE product_id=? AND state IN ('reserved','in_transit')").get(productId).qty;
}

export function inventoryHistory(conn, productId) {
  return conn.prepare("SELECT id,kind,delta,balance,reason,actor,created FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 100").all(productId);
}

// Manual physical count only. No order reservation, delivery or COD effects.
export function recordMovement(conn, input) {
  conn.exec("BEGIN IMMEDIATE");
  try { const result = recordMovementInTransaction(conn, input); conn.exec("COMMIT"); return result; }
  catch (error) { conn.exec("ROLLBACK"); throw error; }
}

export function recordMovementInTransaction(conn, { productId, operation, revision, quantity, reason }) {
  if (!conn.isTransaction) throw new Error("Movement requires active transaction");
  if (typeof productId !== "string" || typeof operation !== "string" || !uuid.test(operation) ||
      !Number.isSafeInteger(revision) || revision < 0 || !Number.isSafeInteger(quantity) || Math.abs(quantity) > LIMIT ||
      typeof reason !== "string" || !reason.trim() || reason.trim().length > 240 ||
      (revision === 0 ? quantity < 0 : quantity === 0)) return { status: "invalid" };
  reason = reason.trim();
  const prior = conn.prepare("SELECT * FROM inventory_movements WHERE operation=?").get(operation);
  if (prior) return prior.product_id === productId && prior.prior_id === revision && prior.delta === quantity && prior.reason === reason
    ? { status: "replayed", balance: prior.balance } : { status: "conflict" };
  const product = conn.prepare("SELECT state FROM products WHERE id=?").get(productId);
  if (!product || product.state !== "active") return { status: "unavailable" };
  const current = inventoryFor(conn, productId);
  if (current.revision !== revision) return { status: "stale" };
  const balance = (current.physical ?? 0) + quantity;
  if (balance < 0 || balance > LIMIT) return { status: "bounds" };
  if (balance < reservedUnits(conn, productId)) return { status: "reserved" };
  conn.prepare(`INSERT INTO inventory_movements(product_id,operation,prior_id,kind,delta,balance,reason,actor)
    VALUES (?,?,?,?,?,?,?,'seller-session')`).run(productId, operation, revision, revision === 0 ? "opening" : "adjustment", quantity, balance, reason);
  return { status: "ok", balance };
}
