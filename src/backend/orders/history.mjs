// Single-seller history; this module does not grant roles or reconcile payments.
import { linkManagesStock } from "../inventory/policy.mjs";
import { hasCollection } from "../finance/repository.mjs";
export const orderStates = Object.freeze(["Recebida", "Em processamento", "Entregue", "Cancelada"]);

export function ensureOrderHistory(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS order_state_history (
    id INTEGER PRIMARY KEY,
    ref TEXT NOT NULL REFERENCES orders(ref),
    previous_state TEXT NOT NULL,
    next_state TEXT NOT NULL,
    actor TEXT NOT NULL CHECK(actor='seller-session'),
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS order_history_ref ON order_state_history(ref,id);`);
}

export function recordOrderState(conn, ref, next) {
  if (typeof ref !== "string" || !orderStates.includes(next)) return "invalid";
  conn.exec("BEGIN IMMEDIATE");
  try {
    const current = conn.prepare("SELECT state FROM orders WHERE ref=?").get(ref);
    let result = "missing";
    if (current) {
      result = "unchanged";
      if (current.state !== next && hasCollection(conn,ref)) {
        result = "financial";
      } else if (current.state !== next && conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='stock_reservations'").get() && conn.prepare("SELECT 1 FROM stock_reservations WHERE ref=?").get(ref)) {
        result = "managed";
      } else if (current.state !== next && conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='stock_managed_products'").get() && linkManagesStock(conn,conn.prepare("SELECT slug FROM orders WHERE ref=?").get(ref).slug)) {
        result = "managed";
      } else if (current.state !== next) {
        conn.prepare("UPDATE orders SET state=? WHERE ref=?").run(next, ref);
        conn.prepare("INSERT INTO order_state_history(ref,previous_state,next_state,actor) VALUES (?,?,?,'seller-session')").run(ref,current.state,next);
        result = "ok";
      }
    }
    conn.exec("COMMIT");
    return result;
  } catch (error) {
    conn.exec("ROLLBACK");
    throw error;
  }
}

export function readOrderHistory(conn, ref) {
  return conn.prepare("SELECT id,previous_state,next_state,actor,created FROM order_state_history WHERE ref=? ORDER BY id DESC").all(ref).map(row=>({...row}));
}
