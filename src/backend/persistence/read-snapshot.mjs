// Synchronous SQLite read snapshot; reuse an enclosing transaction if present.
// Callers must finish all reads before returning (no Promise or lazy iterator).
export function readSnapshot(conn, read) {
  if (conn.isTransaction) return read();
  conn.exec('BEGIN');
  try {
    const result = read();
    conn.exec('COMMIT');
    return result;
  } catch (error) {
    conn.exec('ROLLBACK');
    throw error;
  }
}
