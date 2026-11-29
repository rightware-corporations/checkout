const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureCollections(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS collection_events (
    id INTEGER PRIMARY KEY, ref TEXT NOT NULL REFERENCES orders(ref),
    operation TEXT NOT NULL UNIQUE, prior_id INTEGER NOT NULL CHECK(prior_id>=0),
    kind TEXT NOT NULL CHECK(kind IN ('declare','check')),
    amount INTEGER NOT NULL CHECK(amount>=0), expected INTEGER NOT NULL CHECK(expected>0),
    declared INTEGER NOT NULL CHECK(declared>=0), counted INTEGER CHECK(counted>=0),
    status TEXT NOT NULL CHECK(status IN ('declared','divergence','settled')),
    reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
    actor TEXT NOT NULL CHECK(actor='seller-session'), created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(ref,prior_id),
    CHECK((kind='declare' AND status='declared' AND counted IS NULL AND amount=declared) OR
      (kind='check' AND counted IS NOT NULL AND amount=counted AND
        ((status='settled' AND expected=declared AND declared=counted) OR
         (status='divergence' AND (expected<>declared OR declared<>counted)))))
  ); CREATE INDEX IF NOT EXISTS collection_ref ON collection_events(ref,id DESC);`);
}

export function hasCollection(conn,ref) {
  return Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='collection_events'").get() &&
    conn.prepare('SELECT 1 FROM collection_events WHERE ref=? LIMIT 1').get(ref));
}
export function collectionFor(conn,ref) {
  const order=conn.prepare('SELECT total,state FROM orders WHERE ref=?').get(ref);
  if(!order || order.state!=='Entregue') return null;
  const last=conn.prepare('SELECT * FROM collection_events WHERE ref=? ORDER BY id DESC LIMIT 1').get(ref);
  const status=last?.status ?? 'pending';
  return {expected:order.total,revision:last?.id ?? 0,declared:last?.declared ?? null,counted:last?.counted ?? null,status,
    received:status==='settled'?order.total:0,pending:status==='settled'?0:order.total};
}
export function collectionHistory(conn,ref) {
  return conn.prepare('SELECT id,kind,amount,expected,declared,counted,status,reason,created FROM collection_events WHERE ref=? ORDER BY id DESC LIMIT 100').all(ref);
}
export function parseAmount(raw) {
  if(typeof raw!=='string'||!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(raw)) return NaN;
  const [whole,fraction='']=raw.replace(',','.').split('.');
  const value=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  return Number.isSafeInteger(value)?value:NaN;
}
// Manual recording of physical cash only. No payment processing or partial settlement.
export function recordCollection(conn,input) {
  conn.exec('BEGIN IMMEDIATE');
  try {const result=recordCollectionInTransaction(conn,input);conn.exec('COMMIT');return result;}
  catch(error){conn.exec('ROLLBACK');throw error;}
}
export function recordCollectionInTransaction(conn,{ref,operation,revision,kind,amount,reason}) {
  if(!conn.isTransaction)throw new Error('Collection requires active transaction');
  if(typeof ref!=='string'||typeof operation!=='string'||!uuid.test(operation)||!Number.isSafeInteger(revision)||revision<0||
     !['declare','check'].includes(kind)||!Number.isSafeInteger(amount)||amount<0||typeof reason!=='string'||!reason.trim()||reason.trim().length>240) return 'invalid';
  reason=reason.trim();
      const prior=conn.prepare('SELECT * FROM collection_events WHERE operation=?').get(operation);
      if(prior) return prior.ref===ref&&prior.prior_id===revision&&prior.kind===kind&&prior.amount===amount&&prior.reason===reason?'replayed':'conflict';
      const current=collectionFor(conn,ref);
      if(!current) return 'unavailable';
      if(!Number.isSafeInteger(current.expected)||current.expected<=0) return 'invalid';
      if(current.revision!==revision) return 'stale';
      if(current.status==='settled') return 'closed';
      if(kind==='check'&&current.declared===null) return 'undeclared';
      const declared=kind==='declare'?amount:current.declared;
      const counted=kind==='check'?amount:null;
      const status=kind==='declare'?'declared':counted===declared&&declared===current.expected?'settled':'divergence';
      conn.prepare(`INSERT INTO collection_events(ref,operation,prior_id,kind,amount,expected,declared,counted,status,reason,actor)
        VALUES (?,?,?,?,?,?,?,?,?,?,'seller-session')`).run(ref,operation,revision,kind,amount,current.expected,declared,counted,status,reason);
      return 'ok';
}
export function collectionReport(conn) {
  const source=`FROM orders o LEFT JOIN collection_events e ON e.id=(SELECT id FROM collection_events WHERE ref=o.ref ORDER BY id DESC LIMIT 1) WHERE o.state='Entregue'`;
  const totals=conn.prepare(`SELECT COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS delivered,
    COALESCE(SUM(CASE WHEN e.status='settled' THEN o.total ELSE 0 END),0) AS received,
    COALESCE(SUM(CASE WHEN e.status='settled' THEN 0 ELSE o.total END),0) AS pending,
    COALESCE(SUM(CASE WHEN e.status IN ('declared','divergence') THEN e.declared ELSE 0 END),0) AS declared,
    COUNT(CASE WHEN e.status='divergence' THEN 1 END) AS divergences ${source}`).get();
  const rows=conn.prepare(`SELECT o.ref,o.total,COALESCE(e.status,'pending') AS status,e.declared,e.counted ${source} ORDER BY o.rowid DESC LIMIT 100`).all();
  return {totals,rows};
}
