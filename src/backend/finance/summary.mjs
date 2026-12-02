// Read-only aggregation of the latest collection event per delivered order.
// period must come from the internal reporting periodClauses helper, never raw input.
export function collectionSummary(conn, { clauses = [], args = [] } = {}) {
  const where = ["o.state='Entregue'", ...clauses].join(' AND ');
  const hasEvents = Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='collection_events'").get());
  if (!hasEvents) {
    const row = conn.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(o.total),0) AS delivered FROM orders o WHERE ${where}`).get(...args);
    return { ...row, settled: 0, settledOrders: 0, declared: 0, declaredOrders: 0, divergenceOrders: 0, unreconciled: row.delivered };
  }
  return conn.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(o.total),0) AS delivered,
    COALESCE(SUM(CASE WHEN e.status='settled' THEN o.total ELSE 0 END),0) AS settled,
    COUNT(CASE WHEN e.status='settled' THEN 1 END) AS settledOrders,
    COALESCE(SUM(CASE WHEN e.status IN ('declared','divergence') THEN e.declared ELSE 0 END),0) AS declared,
    COUNT(CASE WHEN e.status IN ('declared','divergence') THEN 1 END) AS declaredOrders,
    COUNT(CASE WHEN e.status='divergence' THEN 1 END) AS divergenceOrders,
    COALESCE(SUM(CASE WHEN e.status='settled' THEN 0 ELSE o.total END),0) AS unreconciled
    FROM orders o LEFT JOIN collection_events e ON e.id=(SELECT id FROM collection_events WHERE ref=o.ref ORDER BY id DESC LIMIT 1)
    WHERE ${where}`).get(...args);
}
