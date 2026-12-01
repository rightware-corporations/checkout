import { queuePage } from './queue-page.mjs';
import { readSnapshot } from '../persistence/read-snapshot.mjs';
import { randomUUID } from 'node:crypto';
import { ownerConfigured,sessionValid } from '../identity/repository.mjs';
import { teamPrincipal } from './repository.mjs';
import { inventoryFor,recordMovementInTransaction } from '../inventory/repository.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const reasonValid=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=240;
const ownerAllowed=(db,token,now)=>ownerConfigured(db)&&sessionValid(db,token,now);
function atomic(db,fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
export function ensureStockRequests(db){
  db.exec(`CREATE TABLE IF NOT EXISTS stock_correction_requests (
    id TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES team_members(username),
    product_id TEXT NOT NULL REFERENCES products(id), revision INTEGER NOT NULL CHECK(revision>0),
    delta INTEGER NOT NULL CHECK(delta<>0 AND delta BETWEEN -1000000000 AND 1000000000),
    reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
    movement TEXT UNIQUE REFERENCES inventory_movements(operation), decision_reason TEXT, decided_at TEXT,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((state='pending' AND movement IS NULL AND decision_reason IS NULL AND decided_at IS NULL) OR
      (state='approved' AND movement IS NOT NULL AND decision_reason IS NOT NULL AND decided_at IS NOT NULL) OR
      (state='rejected' AND movement IS NULL AND decision_reason IS NOT NULL AND decided_at IS NOT NULL))
  ); CREATE INDEX IF NOT EXISTS stock_requests_member ON stock_correction_requests(username,created);`);
}
export function requestStockCorrection(db,{token,id,productId,revision,delta,reason,now=Date.now()}){
  if(typeof id!=='string'||!uuid.test(id)||typeof productId!=='string'||!Number.isSafeInteger(revision)||revision<=0||!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>1000000000||!reasonValid(reason))return 'invalid';
  reason=reason.trim();
  return atomic(db,()=>{
    const p=teamPrincipal(db,token,now);if(p?.role!=='stock')return 'forbidden';
    const old=db.prepare('SELECT * FROM stock_correction_requests WHERE id=?').get(id);
    if(old)return old.username===p.username&&old.product_id===productId&&old.revision===revision&&old.delta===delta&&old.reason===reason?'replayed':'conflict';
    if(!db.prepare("SELECT 1 FROM products WHERE id=? AND state='active'").get(productId))return 'unavailable';
    if(inventoryFor(db,productId).revision!==revision)return 'stale';
    db.prepare('INSERT INTO stock_correction_requests(id,username,product_id,revision,delta,reason) VALUES (?,?,?,?,?,?)').run(id,p.username,productId,revision,delta,reason);
    return 'ok';
  });
}
export function stockRequestList(db,token,opts={}){
  return stockRequestPage(db,token,opts)?.rows??null;
}
export function stockRequestPage(db,token,{owner=false,now=Date.now(),page=1}={}){
  return readSnapshot(db,()=>{
    if(owner){
      if(!ownerAllowed(db,token,now))return null;
      return queuePage(db,"SELECT r.*,p.name FROM stock_correction_requests r JOIN products p ON p.id=r.product_id ORDER BY (r.state='pending') DESC,r.created DESC,r.id DESC",[],page);
    }
    const p=teamPrincipal(db,token,now);if(p?.role!=='stock')return null;
    return queuePage(db,'SELECT r.id,r.product_id,p.name,r.delta,r.reason,r.state,r.decision_reason,r.created FROM stock_correction_requests r JOIN products p ON p.id=r.product_id WHERE r.username=? ORDER BY r.created DESC,r.id DESC',[p.username],page);
  });
}
export function decideStockCorrection(db,{ownerToken,id,decision,reason,now=Date.now()}){
  if(typeof id!=='string'||!uuid.test(id)||!['approve','reject'].includes(decision)||!reasonValid(reason))return 'invalid';
  return atomic(db,()=>{
    if(!ownerAllowed(db,ownerToken,now))return 'forbidden';
    const r=db.prepare('SELECT * FROM stock_correction_requests WHERE id=?').get(id);if(!r)return 'missing';
    const state=decision==='approve'?'approved':'rejected';
    if(r.state!=='pending')return r.state===state&&r.decision_reason===reason.trim()?'replayed':'closed';
    let movement=null;
    if(decision==='approve'){
      if(!db.prepare("SELECT 1 FROM team_members WHERE username=? AND state='active' AND role='stock'").get(r.username))return 'inactive';
      movement=randomUUID();
      const result=recordMovementInTransaction(db,{productId:r.product_id,operation:movement,revision:r.revision,quantity:r.delta,reason:r.reason});
      if(result.status!=='ok')return result.status;
    }
    db.prepare('UPDATE stock_correction_requests SET state=?,movement=?,decision_reason=?,decided_at=CURRENT_TIMESTAMP WHERE id=?').run(state,movement,reason.trim(),id);
    return 'ok';
  });
}
