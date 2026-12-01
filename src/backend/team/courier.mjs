import { queuePage } from './queue-page.mjs';
import { readSnapshot } from '../persistence/read-snapshot.mjs';
import { ownerConfigured,sessionValid } from '../identity/repository.mjs';
import { teamPrincipal } from './repository.mjs';
import { custodyFor,transitionReservationInTransaction } from '../inventory/reservations.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function ensureCourier(db){
  db.exec(`CREATE TABLE IF NOT EXISTS courier_events (
    id INTEGER PRIMARY KEY, operation TEXT UNIQUE NOT NULL, ref TEXT NOT NULL REFERENCES stock_reservations(ref),
    prior_id INTEGER NOT NULL CHECK(prior_id>=0), custody_revision INTEGER NOT NULL CHECK(custody_revision>=1),
    actor TEXT NOT NULL, assignee TEXT NOT NULL REFERENCES team_members(username),
    action TEXT NOT NULL CHECK(action IN ('assign','release','deliver','return_confirmed','approve','reject')),
    state TEXT NOT NULL CHECK(state IN ('assigned','released','pending','closed')),
    outcome TEXT CHECK(outcome IN ('deliver','return_confirmed')), reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(ref,prior_id),
    CHECK((state IN ('pending','closed') AND outcome IS NOT NULL) OR (state IN ('assigned','released') AND outcome IS NULL))
  ); CREATE INDEX IF NOT EXISTS courier_ref ON courier_events(ref,id DESC);`);
}
const latest=(db,ref)=>db.prepare('SELECT * FROM courier_events WHERE ref=? ORDER BY id DESC LIMIT 1').get(ref);
function atomic(db,fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
function owner(db,token,now){return ownerConfigured(db)&&sessionValid(db,token,now)?'owner:'+db.prepare('SELECT username FROM identity_owner WHERE id=1').get().username:null;}
const active=(db,user)=>Boolean(db.prepare("SELECT 1 FROM team_members WHERE username=? AND role='estafeta' AND state='active'").get(user));
export function actCourier(db,{token,ownerMode=false,ref,operation,revision,custodyRevision,action,assignee=null,reason,now=Date.now(),enabled=false}){
  if(!enabled)return 'disabled';
  if(typeof ref!=='string'||typeof operation!=='string'||!uuid.test(operation)||!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(custodyRevision)||custodyRevision<1||typeof reason!=='string'||!reason.trim()||reason.trim().length>240)return 'invalid';
  reason=reason.trim();
  const allowed=ownerMode?['assign','release','approve','reject']:['deliver','return_confirmed'];
  if(!allowed.includes(action)||(action==='assign'?typeof assignee!=='string':assignee!==null))return 'invalid';
  return atomic(db,()=>{
    const p=ownerMode?null:teamPrincipal(db,token,now),actor=ownerMode?owner(db,token,now):p?.role==='estafeta'?'estafeta:'+p.username:null;
    if(!actor)return 'forbidden';
    const prev=db.prepare('SELECT * FROM courier_events WHERE operation=?').get(operation);
    if(prev)return prev.actor===actor&&prev.ref===ref&&prev.prior_id===revision&&prev.custody_revision===custodyRevision&&prev.action===action&&prev.reason===reason&&(action!=='assign'||prev.assignee===assignee)?'replayed':'conflict';
    const c=custodyFor(db,ref);if(!c||c.state!=='in_transit')return 'unavailable';
    if(c.revision!==custodyRevision)return 'stale';
    const last=latest(db,ref);if((last?.id??0)!==revision)return 'stale';
    const current=last?.custody_revision===c.revision?last:null;
    let state,outcome=null,user;
    if(action==='assign'){
      if(current&&current.state!=='released')return 'conflict';
      if(!active(db,assignee))return 'unavailable';
      state='assigned';user=assignee;
    }else{
      if(!current||!['assigned','pending'].includes(current.state))return 'unavailable';
      user=current.assignee;
      if(!ownerMode){if(user!==p.username||current.state!=='assigned')return 'forbidden';state='pending';outcome=action;}
      else if(action==='release')state='released';
      else if(action==='reject'&&current.state==='pending')state='assigned';
      else if(action==='approve'&&current.state==='pending'){
        if(!active(db,user))return 'inactive';
        outcome=current.outcome;
        const result=transitionReservationInTransaction(db,ref,outcome,operation,custodyRevision);
        if(result!=='ok')return result;
        state='closed';
      }else return 'invalid';
    }
    db.prepare('INSERT INTO courier_events(operation,ref,prior_id,custody_revision,actor,assignee,action,state,outcome,reason) VALUES (?,?,?,?,?,?,?,?,?,?)').run(operation,ref,revision,custodyRevision,actor,user,action,state,outcome,reason);
    return 'ok';
  });
}
// Only current assignments for the current dispatch may expose recipient details.
export function courierWorkspace(db,token,opts={}){
  return courierWorkspacePage(db,token,opts)?.rows??null;
}
export function courierWorkspacePage(db,token,{now=Date.now(),enabled=false,page=1}={}){
  if(!enabled)return null;
  return readSnapshot(db,()=>{
    const p=teamPrincipal(db,token,now);if(p?.role!=='estafeta')return null;
    return queuePage(db,`SELECT o.ref,o.name,o.phone,o.province,o.city,o.bairro,o.address,o.qty,l.title,e.id AS revision,e.custody_revision,e.state,e.outcome
      FROM courier_events e JOIN orders o ON o.ref=e.ref JOIN links l USING(slug) JOIN stock_reservations r ON r.ref=e.ref
      WHERE e.id=(SELECT MAX(id) FROM courier_events WHERE ref=e.ref) AND e.assignee=? AND e.state IN ('assigned','pending')
      AND r.state='in_transit' AND e.custody_revision=(SELECT COUNT(*) FROM stock_custody_events WHERE ref=e.ref)
      ORDER BY e.id DESC`,[p.username],page);
  });
}
export function courierBoard(db,token,{now=Date.now(),enabled=false,page=1}={}){
  if(!enabled)return null;
  return readSnapshot(db,()=>{
    if(!owner(db,token,now))return null;
    const pagination=queuePage(db,"SELECT ref FROM stock_reservations WHERE state='in_transit' ORDER BY ref",[],page);
    const rows=pagination.rows.map(({ref})=>{const c=custodyFor(db,ref),last=latest(db,ref);return {ref,revision:last?.id??0,custodyRevision:c.revision,current:last?.custody_revision===c.revision?last:null};});
    const members=db.prepare("SELECT username FROM team_members WHERE role='estafeta' AND state='active' ORDER BY username").all();
    const history=db.prepare('SELECT id,ref,actor,assignee,action,state,outcome,reason,created FROM courier_events ORDER BY id DESC LIMIT 100').all();
    const {count,pages,page:current}=pagination;
    return {rows,members,history,pagination:{count,pages,page:current}};
  });
}
