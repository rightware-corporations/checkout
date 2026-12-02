import { DatabaseSync } from "node:sqlite";

// A connection is returned only after every initialization step succeeds.
// Closing on failure releases resources; already committed migrations are not undone.
export function openInitializedDatabase(path, initialize) {
  const conn = new DatabaseSync(path);
  try {
    initialize(conn);
    return conn;
  } catch (error) {
    try { conn.close(); } catch { /* Preserve the initialization error. */ }
    throw error;
  }
}
