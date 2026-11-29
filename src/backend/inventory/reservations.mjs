import { randomUUID } from 'node:crypto';
import { inventoryFor, reservedUnits } from './repository.mjs';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// H-STOCK-01 candidate. Enrolment is explicit; no automatic migration of legacy orders.
export function ensureReservations(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS stock_reservations (
    ref TEXT PRIMARY KEY REFERENCES orders(ref),
    product_id TEXT NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty>0),
    state TEXT NOT NULL CHECK(state IN ('reserved','in_transit','consumed','released'))
  ); CREATE INDEX IF NOT EXISTS reservations_product ON stock_reservations(product_id,state);
  CREATE TABLE IF NOT EXISTS stock_custody_events (
    operation TEXT PRIMARY KEY, ref TEXT NOT NULL REFERENCES stock_reservations(ref),
    event TEXT NOT NULL CHECK(event IN ('dispatch','return_confirmed','deliver','cancel')),
    previous_state TEXT NOT NULL, next_state TEXT NOT NULL,
    actor TEXT NOT NULL CHECK(actor='seller-session'),
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ); CREATE INDEX IF NOT EXISTS custody_ref ON stock_custody_events(ref,created);`);
}
export function stockPosition(conn, productId) {
  const physical=inventoryFor(conn,productId).physical;
  const reserved=reservedUnits(conn,productId);
  return {physical,reserved,available:physical===null?null:physical-reserved};
}
function atomic(conn, work) {
  conn.exec('BEGIN IMMEDIATE');
  try { const result=work(); conn.exec('COMMIT'); return result; }
  catch(error) { conn.exec('ROLLBACK'); throw error; }
}
// Caller owns transaction, allowing future order insertion and reserve to be atomic.
export function reserveInTransaction(conn, ref) {
  if(!conn.isTransaction) throw new Error('Reservation requires active transaction');
  const order=conn.prepare(`SELECT o.ref,o.qty,o.state,p.product_id FROM orders o JOIN product_links p ON p.slug=o.slug WHERE o.ref=?`).get(ref);
  if(!order) return 'missing';
  const prior=conn.prepare('SELECT * FROM stock_reservations WHERE ref=?').get(ref);
  if(prior) return prior.product_id===order.product_id && prior.qty===order.qty && ['reserved','in_transit'].includes(prior.state)?'replayed':'conflict';
  if(order.state!=='Recebida'||!Number.isSafeInteger(order.qty)||order.qty<1) return 'invalid';
  const product=conn.prepare('SELECT state FROM products WHERE id=?').get(order.product_id);
  if(!product||product.state!=='active') return 'unavailable';
  const pos=stockPosition(conn,order.product_id);
  if(pos.available===null) return 'unknown';
  if(pos.available<order.qty) return 'insufficient';
  conn.prepare("INSERT INTO stock_reservations(ref,product_id,qty,state) VALUES (?,?,?,'reserved')").run(ref,order.product_id,order.qty);
  return 'ok';
}
export function reserveOrder(conn,ref) { return atomic(conn,()=>reserveInTransaction(conn,ref)); }
function setOrderState(conn,ref,previous,next) {
  if(previous===next) return;
  conn.prepare('UPDATE orders SET state=? WHERE ref=?').run(next,ref);
  conn.prepare("INSERT INTO order_state_history(ref,previous_state,next_state,actor) VALUES (?,?,?,'seller-session')").run(ref,previous,next);
}
export function custodyFor(conn,ref) {
  const reservation=conn.prepare('SELECT state,qty FROM stock_reservations WHERE ref=?').get(ref);
  if(!reservation) return null;
  const revision=conn.prepare('SELECT COUNT(*) AS revision FROM stock_custody_events WHERE ref=?').get(ref).revision;
  return {...reservation,revision};
}
export function custodyHistory(conn,ref) {
  return conn.prepare('SELECT operation,event,previous_state,next_state,created FROM stock_custody_events WHERE ref=? ORDER BY rowid DESC LIMIT 100').all(ref);
}
// Explicit custody transitions; never infer delivery or return from a status label.
export function transitionReservation(conn,ref,event,operation,expectedRevision) {
  return atomic(conn,()=>transitionReservationInTransaction(conn,ref,event,operation,expectedRevision));
}
export function transitionReservationInTransaction(conn,ref,event,operation,expectedRevision) {
  if(!conn.isTransaction)throw new Error('Custody requires active transaction');
  if(typeof ref!=='string'||typeof operation!=='string'||!uuid.test(operation)||!['dispatch','return_confirmed','deliver','cancel'].includes(event)) return 'invalid';
    const prior=conn.prepare('SELECT ref,event FROM stock_custody_events WHERE operation=?').get(operation);
    if(prior) return prior.ref===ref&&prior.event===event?'replayed':'conflict';
    const r=conn.prepare('SELECT r.*,o.state AS order_state FROM stock_reservations r JOIN orders o USING(ref) WHERE r.ref=?').get(ref);
    if(!r) return 'missing';
    if(expectedRevision!==undefined && (!Number.isSafeInteger(expectedRevision)||custodyFor(conn,ref).revision!==expectedRevision)) return 'stale';
    if((r.state==='consumed'&&event==='deliver')||(r.state==='released'&&event==='cancel')) return 'replayed';
    if(['consumed','released'].includes(r.state)||['Entregue','Cancelada'].includes(r.order_state)) return 'conflict';
    let next,orderState=r.order_state;
    if(event==='dispatch'&&r.state==='reserved'){next='in_transit';orderState='Em processamento';}
    else if(event==='return_confirmed'&&r.state==='in_transit'){next='reserved';}
    else if(event==='cancel'&&r.state==='reserved'){next='released';orderState='Cancelada';}
    else if(event==='deliver'&&r.state==='in_transit'){
      const current=inventoryFor(conn,r.product_id), pos=stockPosition(conn,r.product_id);
      if(current.physical===null||current.physical<pos.reserved) return 'insufficient';
      conn.prepare(`INSERT INTO inventory_movements(product_id,operation,prior_id,kind,delta,balance,reason,actor)
        VALUES (?,?,?,'adjustment',?,?,?,'seller-session')`).run(r.product_id,randomUUID(),current.revision,-r.qty,current.physical-r.qty,'Entrega confirmada: '+ref);
      next='consumed';orderState='Entregue';
    } else return 'invalid_transition';
    conn.prepare('UPDATE stock_reservations SET state=? WHERE ref=?').run(next,ref);
    setOrderState(conn,ref,r.order_state,orderState);
    conn.prepare("INSERT INTO stock_custody_events(operation,ref,event,previous_state,next_state,actor) VALUES (?,?,?,?,?,'seller-session')").run(operation,ref,event,r.state,next);
    return 'ok';
}
