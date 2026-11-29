import { ownerConfigured, sessionValid } from '../identity/repository.mjs';
import { teamPrincipal } from './repository.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const openOrder=s=>s==='Recebida'||s==='Em processamento';
export function ensureAttendance(db){
  db.exec(`CREATE TABLE IF NOT EXISTS attendance_events (
    id INTEGER PRIMARY KEY, operation TEXT NOT NULL UNIQUE, ref TEXT NOT NULL REFERENCES orders(ref),
    prior_id INTEGER NOT NULL CHECK(prior_id>=0),
    actor TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('claim','release','reviewed','needs_owner','reopen')),
    state TEXT NOT NULL CHECK(state IN ('open','claimed','reviewed','needs_owner')),
    assignee TEXT REFERENCES team_members(username), created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(ref,prior_id), CHECK((state='open' AND assignee IS NULL) OR (state<>'open' AND assignee IS NOT NULL))
  ); CREATE INDEX IF NOT EXISTS attendance_ref ON attendance_events(ref,id DESC);`);
}
export function attendanceFor(db,ref){
  const row=db.prepare('SELECT id AS revision,state,assignee FROM attendance_events WHERE ref=? ORDER BY id DESC LIMIT 1').get(ref);
  return row??{revision:0,state:'open',assignee:null};
}
export function attendanceQueue(db,token,{owner=false,now=Date.now()}={}){
  db.exec('BEGIN');
  try{
    const p=owner?ownerConfigured(db)&&sessionValid(db,token,now):teamPrincipal(db,token,now)?.role==='atendimento';
    const rows=p?db.prepare(`SELECT o.ref,l.title,o.qty,o.state AS order_state,COALESCE(e.id,0) AS revision,
      COALESCE(e.state,'open') AS state,e.assignee FROM orders o JOIN links l USING(slug)
      LEFT JOIN attendance_events e ON e.id=(SELECT id FROM attendance_events WHERE ref=o.ref ORDER BY id DESC LIMIT 1)
      WHERE o.state IN ('Recebida','Em processamento') OR (?=1 AND e.id IS NOT NULL)
      ORDER BY CASE WHEN o.state NOT IN ('Recebida','Em processamento') THEN 4 WHEN e.state='needs_owner' THEN 0 WHEN e.state='claimed' THEN 1 WHEN e.state IS NULL OR e.state='open' THEN 2 ELSE 3 END,o.created,o.ref LIMIT 100`).all(owner?1:0):null;
    db.exec('COMMIT');return rows;
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function attendanceHistory(db,token,now=Date.now()){
  if(!ownerConfigured(db)||!sessionValid(db,token,now))return null;
  return db.prepare('SELECT id,ref,actor,action,state,assignee,created FROM attendance_events ORDER BY id DESC LIMIT 100').all();
}
export function actAttendance(db,{token,owner=false,ref,operation,revision,action,now=Date.now()}){
  if(typeof ref!=='string'||typeof operation!=='string'||!uuid.test(operation)||!Number.isSafeInteger(revision)||revision<0||!['claim','release','reviewed','needs_owner','reopen'].includes(action))return 'invalid';
  db.exec('BEGIN IMMEDIATE');
  try{
    const result=(()=>{
      const p=owner?(ownerConfigured(db)&&sessionValid(db,token,now)?{username:db.prepare('SELECT username FROM identity_owner WHERE id=1').get().username,role:'owner'}:null):teamPrincipal(db,token,now);
      if(!p||(!owner&&p.role!=='atendimento')||(owner?action!=='reopen':action==='reopen'))return 'forbidden';
      const actor=p.role+':'+p.username;
      const prev=db.prepare('SELECT * FROM attendance_events WHERE operation=?').get(operation);
      if(prev)return prev.ref===ref&&prev.prior_id===revision&&prev.actor===actor&&prev.action===action?'replayed':'conflict';
      const order=db.prepare('SELECT state FROM orders WHERE ref=?').get(ref);
      if(!order||!openOrder(order.state))return 'unavailable';
      const cur=attendanceFor(db,ref);
      if(cur.revision!==revision)return 'stale';
      let state,assignee;
      if(action==='claim'&&cur.state==='open'){state='claimed';assignee=p.username;}
      else if(action==='reopen'&&cur.state!=='open'){state='open';assignee=null;}
      else if(!owner&&cur.state==='claimed'&&cur.assignee===p.username&&['release','reviewed','needs_owner'].includes(action)){
        state=action==='release'?'open':action;assignee=state==='open'?null:p.username;
      }else return 'forbidden';
      db.prepare('INSERT INTO attendance_events(operation,ref,prior_id,actor,action,state,assignee) VALUES (?,?,?,?,?,?,?)').run(operation,ref,revision,actor,action,state,assignee);
      return 'ok';
    })();
    db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e;}
}
