import { queuePage } from './queue-page.mjs';
import { readSnapshot } from '../persistence/read-snapshot.mjs';
import { randomUUID } from 'node:crypto';
import { ownerConfigured,sessionValid } from '../identity/repository.mjs';
import { teamPrincipal } from './repository.mjs';
import { collectionFor,recordCollectionInTransaction } from '../finance/repository.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const reasonValid=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=240;
const ownerAllowed=(db,token,now)=>ownerConfigured(db)&&sessionValid(db,token,now);
function atomic(db,fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
export function ensureFinanceRequests(db){
  db.exec(`CREATE TABLE IF NOT EXISTS finance_requests (
    id TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES team_members(username),
    ref TEXT NOT NULL REFERENCES orders(ref), revision INTEGER NOT NULL CHECK(revision>=0),
    amount INTEGER NOT NULL CHECK(amount>=0), reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
    event_operation TEXT UNIQUE REFERENCES collection_events(operation), decision_reason TEXT, decided_at TEXT,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((state='pending' AND event_operation IS NULL AND decision_reason IS NULL AND decided_at IS NULL) OR
      (state='approved' AND event_operation IS NOT NULL AND decision_reason IS NOT NULL AND decided_at IS NOT NULL) OR
      (state='rejected' AND event_operation IS NULL AND decision_reason IS NOT NULL AND decided_at IS NOT NULL))
  ); CREATE UNIQUE INDEX IF NOT EXISTS finance_requests_pending ON finance_requests(ref) WHERE state='pending';
  CREATE INDEX IF NOT EXISTS finance_requests_member ON finance_requests(username,created);`);
}
export function financeWorkspace(db,token,now=Date.now(),page=1){
  return readSnapshot(db,()=>{
    const p=teamPrincipal(db,token,now);if(p?.role!=='financeiro')return null;
    const pagination=queuePage(db,`SELECT o.ref FROM orders o WHERE o.state='Entregue' AND NOT EXISTS
      (SELECT 1 FROM collection_events e WHERE e.ref=o.ref AND e.status='settled') ORDER BY o.created,o.ref`,[],page);
    const rows=pagination.rows.map(r=>({ref:r.ref,...collectionFor(db,r.ref),pendingProposal:Boolean(db.prepare("SELECT 1 FROM finance_requests WHERE ref=? AND state='pending'").get(r.ref))}));
    const requests=db.prepare('SELECT id,ref,amount,reason,state,decision_reason,created FROM finance_requests WHERE username=? ORDER BY created DESC,id DESC LIMIT 100').all(p.username);
    const {count,pages,page:current}=pagination;
    return {rows,requests,pagination:{count,pages,page:current}};
  });
}
export function financeRequestList(db,token,now=Date.now()){
  return financeRequestPage(db,token,{now})?.rows??null;
}
export function financeRequestPage(db,token,{now=Date.now(),page=1}={}){
  return readSnapshot(db,()=>ownerAllowed(db,token,now)?queuePage(db,"SELECT * FROM finance_requests ORDER BY (state='pending') DESC,created DESC,id DESC",[],page):null);
}
export function proposeDeclaration(db,{token,id,ref,revision,amount,reason,now=Date.now()}){
  if(typeof id!=='string'||!uuid.test(id)||typeof ref!=='string'||!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(amount)||amount<0||!reasonValid(reason))return 'invalid';
  reason=reason.trim();
  return atomic(db,()=>{
    const p=teamPrincipal(db,token,now);if(p?.role!=='financeiro')return 'forbidden';
    const old=db.prepare('SELECT * FROM finance_requests WHERE id=?').get(id);
    if(old)return old.username===p.username&&old.ref===ref&&old.revision===revision&&old.amount===amount&&old.reason===reason?'replayed':'conflict';
    const current=collectionFor(db,ref);if(!current)return 'unavailable';
    if(current.status==='settled')return 'closed';if(current.revision!==revision)return 'stale';
    if(db.prepare("SELECT 1 FROM finance_requests WHERE ref=? AND state='pending'").get(ref))return 'pending';
    db.prepare('INSERT INTO finance_requests(id,username,ref,revision,amount,reason) VALUES (?,?,?,?,?,?)').run(id,p.username,ref,revision,amount,reason);return 'ok';
  });
}
export function decideDeclaration(db,{ownerToken,id,decision,reason,now=Date.now()}){
  if(typeof id!=='string'||!uuid.test(id)||!['approve','reject'].includes(decision)||!reasonValid(reason))return 'invalid';
  return atomic(db,()=>{
    if(!ownerAllowed(db,ownerToken,now))return 'forbidden';
    const r=db.prepare('SELECT * FROM finance_requests WHERE id=?').get(id);if(!r)return 'missing';
    const state=decision==='approve'?'approved':'rejected';
    if(r.state!=='pending')return r.state===state&&r.decision_reason===reason.trim()?'replayed':'closed';
    let operation=null;
    if(decision==='approve'){
      if(!db.prepare("SELECT 1 FROM team_members WHERE username=? AND state='active' AND role='financeiro'").get(r.username))return 'inactive';
      operation=randomUUID();
      const result=recordCollectionInTransaction(db,{ref:r.ref,operation,revision:r.revision,kind:'declare',amount:r.amount,reason:r.reason});
      if(result!=='ok')return result;
    }
    db.prepare('UPDATE finance_requests SET state=?,event_operation=?,decision_reason=?,decided_at=CURRENT_TIMESTAMP WHERE id=?').run(state,operation,reason.trim(),id);return 'ok';
  });
}
