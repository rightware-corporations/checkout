// Project committed source events; only reading state is stored separately.
export function ensureNotifications(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS notification_reads (
    event_key TEXT PRIMARY KEY,
    read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE VIEW IF NOT EXISTS notification_events AS
    SELECT 'order:'||ref AS event_key,'order' AS category,ref AS target,created,
      'received' AS event,NULL AS detail FROM orders
    UNION ALL
    SELECT 'state:'||h.id,'state',h.ref,h.created,h.next_state,h.previous_state
      FROM order_state_history h
      WHERE NOT EXISTS (SELECT 1 FROM stock_custody_events c WHERE c.ref=h.ref AND
        ((c.event='dispatch' AND h.next_state='Em processamento') OR
         (c.event='deliver' AND h.next_state='Entregue') OR
         (c.event='cancel' AND h.next_state='Cancelada')))
    UNION ALL
    SELECT 'custody:'||operation,'custody',ref,created,event,NULL FROM stock_custody_events
    UNION ALL
    SELECT 'stock:'||id,'stock',product_id,created,kind,CAST(delta AS TEXT) FROM inventory_movements
    UNION ALL
    SELECT 'finance:'||id,'finance',ref,created,status,NULL FROM collection_events;`);
}

const pageSize=30;
export function notificationFeed(conn,{unread=false,page=1}={}) {
  const source='FROM notification_events e LEFT JOIN notification_reads r USING(event_key)';
  const where=unread?' WHERE r.event_key IS NULL':'';
  conn.exec('BEGIN');
  try {
    const totals=conn.prepare(`SELECT COUNT(*) AS total,COUNT(CASE WHEN r.event_key IS NULL THEN 1 END) AS unread ${source}`).get();
    const count=unread?totals.unread:totals.total;
    const pages=Math.max(1,Math.ceil(count/pageSize));
    const current=Math.min(pages,Number.isSafeInteger(page)&&page>0?page:1);
    const rows=conn.prepare(`SELECT e.*,r.read_at ${source}${where} ORDER BY e.created DESC,e.event_key DESC LIMIT ? OFFSET ?`).all(pageSize,(current-1)*pageSize);
    conn.exec('COMMIT');
    return {rows,total:totals.total,unread:totals.unread,count,pages,current};
  } catch(error) {conn.exec('ROLLBACK');throw error;}
}

export function markNotificationRead(conn,key) {
  if(typeof key!=='string'||!key||key.length>256)return 'invalid';
  // Select from the source view: forged/nonexistent keys cannot create read records.
  const result=conn.prepare(`INSERT OR IGNORE INTO notification_reads(event_key)
    SELECT event_key FROM notification_events WHERE event_key=?`).run(key);
  if(result.changes===1)return 'ok';
  return conn.prepare('SELECT 1 FROM notification_reads WHERE event_key=?').get(key)?'replayed':'missing';
}
