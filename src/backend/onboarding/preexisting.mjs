// RC03-A01: single source of truth for "this installation already holds store data".
// Used by the onboarding guard (runtime) and the production preflight (read-only), so the two
// can never diverge. Any row in any of these tables closes enrollment; nothing is modified.
// Tables that hold catalogue, sales, stock, store identity, team or legacy-session state.
export const PREEXISTING_DATA_TABLES = Object.freeze([
  "products", "product_links", "links", "orders", "inventory_movements", "stock_reservations",
  "store_settings", "team_members", "sessions",
]);

// Returns the names of the tables (from the list above) that contain at least one row.
export function preexistingData(conn) {
  const present = new Set(conn.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(r => r.name));
  return PREEXISTING_DATA_TABLES.filter(t => present.has(t) && conn.prepare(`SELECT 1 FROM "${t}" LIMIT 1`).get());
}
