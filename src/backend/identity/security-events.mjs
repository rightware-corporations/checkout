export const securityScopes=Object.freeze(['legacy','owner','team']);
export const securityActions=Object.freeze(['login_ok','login_failed','activation_ok','activation_failed','locked','owner_created','owner_rotated','invite_created','member_revoked','session_revoked']);
const limit=10000;
export function ensureSecurityEvents(conn){
  conn.exec(`CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('legacy','owner','team')),
    subject TEXT NOT NULL CHECK(length(subject) BETWEEN 1 AND 128),
    action TEXT NOT NULL CHECK(action IN ('login_ok','login_failed','activation_ok','activation_failed','locked','owner_created','owner_rotated','invite_created','member_revoked','session_revoked')),
    created TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS security_events_scope ON security_events(scope,id DESC);`);
}
// Only canonical account identifiers or fixed bucket names; never request payloads.
export function recordSecurityEvent(conn,scope,subject,action,now=Date.now()){
  if(!conn.isTransaction)throw new Error('Security event requires active transaction');
  if(!securityScopes.includes(scope)||!securityActions.includes(action)||typeof subject!=='string'||! /^(?:unknown|legacy|account:[a-z0-9][a-z0-9._@+-]{2,119})$/.test(subject))throw new Error('Invalid security event');
  const created=new Date(now).toISOString();
  const row=conn.prepare('INSERT INTO security_events(scope,subject,action,created) VALUES (?,?,?,?)').run(scope,subject,action,created);
  conn.prepare('DELETE FROM security_events WHERE id<=?').run(Number(row.lastInsertRowid)-limit);
}
export function recordSecurityFailure(conn,scope,subject,action,failures,now){
  recordSecurityEvent(conn,scope,subject,action,now);
  if(failures===8)recordSecurityEvent(conn,scope,subject,'locked',now);
}
