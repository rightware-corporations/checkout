import { readSnapshot } from '../persistence/read-snapshot.mjs';

// SQL and parameters are supplied by trusted repository code, never by the URL.
// Only eager SELECT results are returned, with count and rows in one snapshot.
export function queuePage(conn, sql, args, requested) {
  return readSnapshot(conn, () => {
    const count = conn.prepare(`SELECT count(*) AS n FROM (${sql})`).get(...args).n;
    const pages = Math.max(1, Math.ceil(count / 100));
    const parsed = typeof requested === 'string' && /^[0-9]+$/.test(requested) ? Number(requested) : requested;
    const page = Math.min(pages, Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1);
    const rows = conn.prepare(sql + ' LIMIT 100 OFFSET ?').all(...args, (page - 1) * 100);
    return { rows, count, pages, page };
  });
}

// Called only after the attendance repository authorizes the principal.
export function attendanceRows(conn, { owner, username, page }) {
  const sql = `SELECT o.ref,l.title,o.qty,o.state AS order_state,COALESCE(e.id,0) AS revision,
      COALESCE(e.state,'open') AS state,e.assignee FROM orders o JOIN links l USING(slug)
      LEFT JOIN attendance_events e ON e.id=(SELECT id FROM attendance_events WHERE ref=o.ref ORDER BY id DESC LIMIT 1)
      WHERE o.state IN ('Recebida','Em processamento') OR (?=1 AND e.id IS NOT NULL)
      ORDER BY CASE WHEN o.state NOT IN ('Recebida','Em processamento') THEN 4
        WHEN ?=1 THEN CASE WHEN e.state='needs_owner' THEN 0 WHEN e.state='claimed' THEN 1 WHEN e.state IS NULL OR e.state='open' THEN 2 ELSE 3 END
        WHEN e.state='claimed' AND e.assignee=? THEN 0
        WHEN e.state IS NULL OR e.state='open' THEN 1
        WHEN e.state='needs_owner' THEN 2 WHEN e.state='claimed' THEN 2 ELSE 3 END,o.created,o.ref`;
  return queuePage(conn, sql, [owner?1:0, owner?1:0, username??''], page);
}

// Only the authorized stock workspace calls this helper. Balance and revision
// refer to the same latest movement, within the same read snapshot as reservations.
// Default projection is unchanged for existing callers.
export function stockWorkspaceRows(conn, page, includeRevision = false) {
  const revision = includeRevision === true ? ', COALESCE(m.id,0) AS revision' : '';
  const sql = `SELECT p.id,p.name,m.balance AS physical,
    (SELECT COALESCE(SUM(qty),0) FROM stock_reservations r WHERE r.product_id=p.id AND r.state IN ('reserved','in_transit')) AS reserved${revision}
    FROM products p LEFT JOIN inventory_movements m ON m.id=(SELECT id FROM inventory_movements WHERE product_id=p.id ORDER BY id DESC LIMIT 1)
    WHERE p.state='active' ORDER BY p.name,p.id`;
  return queuePage(conn, sql, [], page);
}
