import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ownerConfigured, sessionValid, kdfInput } from '../identity/repository.mjs';
import { deriveKey, deriveKeySync, DUMMY_SALT, KdfBusyError } from '../identity/kdf.mjs';
import { readSnapshot } from '../persistence/read-snapshot.mjs';
import { queuePage } from './queue-page.mjs';
import { ensureLoginThrottle, throttleSubject, activeThrottle, failThrottle, clearThrottle, loginLimit } from '../identity/throttle.mjs';
import { ensureSecurityEvents, recordSecurityEvent, recordSecurityFailure } from '../identity/security-events.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const digest=token=>hash('team:'+token);
const normalize=value=>typeof value==='string'?value.trim().toLowerCase():'';
const tokenValid=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const passwordValid=value=>typeof value==='string'&&Buffer.byteLength(value)>=16&&Buffer.byteLength(value)<=256;
const derive=deriveKeySync;
const same=(a,b)=>timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
export const teamRoles=Object.freeze(['atendimento','stock','financeiro','estafeta']);
const memberSchema=`CREATE TABLE IF NOT EXISTS team_members (
    username TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('atendimento','stock','financeiro','estafeta')),
    state TEXT NOT NULL CHECK(state IN ('pending','active','revoked')),
    invite_digest TEXT UNIQUE, invite_expires INTEGER, salt TEXT, password_hash TEXT,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((state='pending' AND invite_digest IS NOT NULL AND invite_expires IS NOT NULL AND salt IS NULL AND password_hash IS NULL)
      OR (state='active' AND invite_digest IS NULL AND invite_expires IS NULL AND length(salt)=32 AND length(password_hash)=128 AND salt IS NOT NULL AND password_hash IS NOT NULL)
      OR (state='revoked' AND invite_digest IS NULL AND invite_expires IS NULL AND salt IS NULL AND password_hash IS NULL))
  );`;
function upgradeTeamRoles(conn){
  const old=conn.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='team_members'").get();
  if(!old||old.sql.includes("'estafeta'"))return;
  if(conn.isTransaction)throw new Error("Team role migration requires an idle connection");
  const fk=conn.prepare("PRAGMA foreign_keys").get().foreign_keys;
  conn.exec("PRAGMA foreign_keys=OFF");
  try{
    conn.exec("BEGIN IMMEDIATE");
    try{
      const current=conn.prepare("SELECT sql FROM sqlite_schema WHERE name='team_members' AND type='table'").get();
      if(!current.sql.includes("'estafeta'")){
        conn.exec(memberSchema.replace("IF NOT EXISTS team_members", "team_members_role_upgrade"));
        conn.exec("INSERT INTO team_members_role_upgrade(username,role,state,invite_digest,invite_expires,salt,password_hash,created) SELECT username,role,state,invite_digest,invite_expires,salt,password_hash,created FROM team_members; DROP TABLE team_members; ALTER TABLE team_members_role_upgrade RENAME TO team_members;");
        if(conn.prepare("PRAGMA foreign_key_check").all().length)throw new Error("Team role migration foreign key violation");
      }
      conn.exec("COMMIT");
    }catch(error){conn.exec("ROLLBACK");throw error;}
  }finally{conn.exec("PRAGMA foreign_keys="+(fk?"ON":"OFF"));}
}
export function ensureTeam(conn){
  conn.exec(memberSchema);
  upgradeTeamRoles(conn);
  conn.exec(`CREATE TABLE IF NOT EXISTS team_sessions (
    digest TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES team_members(username)
  ); CREATE INDEX IF NOT EXISTS team_sessions_member ON team_sessions(username);
  CREATE TABLE IF NOT EXISTS team_attempts (id INTEGER PRIMARY KEY CHECK(id=1), failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 8), until_ms INTEGER NOT NULL);`);
  ensureLoginThrottle(conn);
  ensureSecurityEvents(conn);
}
function atomic(conn,fn){conn.exec('BEGIN IMMEDIATE');try{const result=fn();conn.exec('COMMIT');return result;}catch(error){conn.exec('ROLLBACK');throw error;}}
function ownerAllowed(conn,token,now){return ownerConfigured(conn)&&sessionValid(conn,token,now);}
export function listTeam(conn,ownerToken,now=Date.now()){
  if(!ownerAllowed(conn,ownerToken,now))return null;
  return conn.prepare('SELECT username,role,state,invite_expires,created FROM team_members ORDER BY username').all();
}
export function inviteMember(conn,{ownerToken,username,role,now=Date.now()}){
  username=normalize(username);
  if(!/^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(username)||!teamRoles.includes(role)||!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  return atomic(conn,()=>{
    if(!ownerAllowed(conn,ownerToken,now))return {status:'forbidden'};
    if(conn.prepare('SELECT 1 FROM identity_owner WHERE username=?').get(username)||conn.prepare('SELECT 1 FROM team_members WHERE username=?').get(username))return {status:'conflict'};
    const code=randomBytes(32).toString('hex');
    conn.prepare("INSERT INTO team_members(username,role,state,invite_digest,invite_expires) VALUES (?,?,'pending',?,?)").run(username,role,hash(code),now+86400000);
    recordSecurityEvent(conn,'team',throttleSubject(username),'invite_created',now);
    return {status:'ok',code};
  });
}
export function revokeMember(conn,{ownerToken,username,now=Date.now()}){
  return atomic(conn,()=>{
    if(!ownerAllowed(conn,ownerToken,now))return 'forbidden';
    const result=conn.prepare("UPDATE team_members SET state='revoked',invite_digest=NULL,invite_expires=NULL,salt=NULL,password_hash=NULL WHERE username=? AND state<>'revoked'").run(normalize(username));
    if(!result.changes)return 'missing';
    conn.prepare('DELETE FROM sessions WHERE digest IN (SELECT digest FROM team_sessions WHERE username=?)').run(normalize(username));
    conn.prepare('DELETE FROM team_sessions WHERE username=?').run(normalize(username));
    clearThrottle(conn,'team',throttleSubject(normalize(username)));
    recordSecurityEvent(conn,'team',throttleSubject(normalize(username)),'member_revoked',now);
    return 'ok';
  });
}
// Preserve any already-active legacy global block until it expires; new failures are scoped.
function legacyBlocked(conn,now){const a=conn.prepare('SELECT failures,until_ms FROM team_attempts WHERE id=1').get();return Boolean(a&&a.until_ms>now&&a.failures>=loginLimit);}
function memberThrottle(conn,username,now){
  const row=conn.prepare("SELECT username FROM team_members WHERE username=? AND state IN ('pending','active')").get(normalize(username));
  const subject=throttleSubject(row?.username);
  return {subject,active:activeThrottle(conn,'team',subject,now)};
}
function failMember(conn,subject,active,now,action){
  const result=failThrottle(conn,'team',subject,active,now);
  recordSecurityFailure(conn,'team',subject,action,(active?.failures??0)+1,now);
  return result;
}
function issue(conn,username,now,action){
  const token=randomBytes(32).toString('hex'), key=digest(token);
  conn.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
  conn.prepare('INSERT INTO sessions(digest,expires) VALUES (?,?)').run(key,now+28800000);
  conn.prepare('INSERT INTO team_sessions(digest,username) VALUES (?,?)').run(key,username);
  conn.exec('DELETE FROM team_attempts');clearThrottle(conn,'team',throttleSubject(username));
  recordSecurityEvent(conn,'team',throttleSubject(username),action,now);return {status:'ok',token};
}
// Activation and login settle in one write transaction that re-reads the throttle and the
// member record; the derivation is computed beforehand, outside any transaction.
function settleActivation(conn,{username,code,password,now,salt,derived}){
  return atomic(conn,()=>{
    const {subject,active}=memberThrottle(conn,username,now);
    if(legacyBlocked(conn,now)||active?.failures>=loginLimit)return {status:'limited'};
    if(!ownerConfigured(conn)||!tokenValid(code)||!passwordValid(password))return failMember(conn,subject,active,now,'activation_failed');
    const row=conn.prepare("SELECT * FROM team_members WHERE username=? AND state='pending' AND invite_expires>?").get(normalize(username),now);
    if(!row||!same(hash(code),row.invite_digest))return failMember(conn,subject,active,now,'activation_failed');
    conn.prepare("UPDATE team_members SET state='active',invite_digest=NULL,invite_expires=NULL,salt=?,password_hash=? WHERE username=?").run(salt,derived,row.username);
    return issue(conn,row.username,now,'activation_ok');
  });
}
function settleLogin(conn,{username,password,now,salt,derived}){
  return atomic(conn,()=>{
    const {subject,active}=memberThrottle(conn,username,now);
    if(legacyBlocked(conn,now)||active?.failures>=loginLimit)return {status:'limited'};
    if(!ownerConfigured(conn)||typeof password!=='string'||Buffer.byteLength(password)>256)return failMember(conn,subject,active,now,'login_failed');
    const row=conn.prepare("SELECT * FROM team_members WHERE username=? AND state='active'").get(normalize(username));
    // Revocation or a credential change between the phases makes the salt differ: fail safely.
    if(!row||row.salt!==salt||typeof derived!=='string'||!same(derived,row.password_hash))return failMember(conn,subject,active,now,'login_failed');
    return issue(conn,row.username,now,'login_ok');
  });
}
const memberSalt=(conn,username)=>conn.prepare("SELECT salt FROM team_members WHERE username=? AND state='active'").get(normalize(username))?.salt??null;
// Synchronous variants for offline scripts and unit tests.
export function activateMember(conn,{username,code,password,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const salt=randomBytes(16).toString('hex');
  return settleActivation(conn,{username,code,password,now,salt,derived:passwordValid(password)?derive(password,salt):null});
}
export function authenticateMember(conn,{username,password,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const salt=memberSalt(conn,username);
  return settleLogin(conn,{username,password,now,salt,derived:derive(kdfInput(password),salt??DUMMY_SALT)});
}
// Request paths: exactly one derivation per attempt through the bounded KDF gate, whatever
// the username, invite or lockout state. Overload returns 'busy' without touching counters.
export async function activateMemberAsync(conn,{username,code,password,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const salt=randomBytes(16).toString('hex');
  let derived;
  try{derived=await deriveKey(kdfInput(password),salt);}
  catch(error){if(error instanceof KdfBusyError)return {status:'busy'};throw error;}
  return settleActivation(conn,{username,code,password,now,salt,derived:passwordValid(password)?derived:null});
}
export async function authenticateMemberAsync(conn,{username,password,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const salt=memberSalt(conn,username);
  let derived;
  try{derived=await deriveKey(kdfInput(password),salt??DUMMY_SALT);}
  catch(error){if(error instanceof KdfBusyError)return {status:'busy'};throw error;}
  return settleLogin(conn,{username,password,now,salt,derived});
}
export function teamPrincipal(conn,token,now=Date.now()){
  if(!tokenValid(token)||!ownerConfigured(conn))return null;
  return conn.prepare("SELECT m.username,m.role FROM team_members m JOIN team_sessions t USING(username) JOIN sessions s USING(digest) WHERE s.digest=? AND s.expires>? AND m.state='active'").get(digest(token),now)??null;
}
export function closeTeamSession(conn,token,now=Date.now()){if(tokenValid(token))atomic(conn,()=>{
  const member=conn.prepare('SELECT username FROM team_sessions WHERE digest=?').get(digest(token));
  conn.prepare('DELETE FROM team_sessions WHERE digest=?').run(digest(token));
  conn.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token));
  if(member)recordSecurityEvent(conn,'team',throttleSubject(member.username),'session_revoked',now);
});}
// Deliberately narrow read models; no customer contact, pricing, financial or administrative fields.
// Main read-only consultation for atendimento/stock, paginated (100 per page) with count and
// rows in one snapshot together with the authorization check. Projections are unchanged:
// atendimento → ref, title, qty, state; stock → active product, physical, reserved.
const workspaceQueries = {
  atendimento: 'SELECT o.ref,l.title,o.qty,o.state FROM orders o JOIN links l USING(slug) ORDER BY o.created DESC,o.ref DESC',
  stock: "SELECT p.id,p.name,(SELECT balance FROM inventory_movements m WHERE m.product_id=p.id ORDER BY m.id DESC LIMIT 1) AS physical, (SELECT COALESCE(SUM(qty),0) FROM stock_reservations r WHERE r.product_id=p.id AND r.state IN ('reserved','in_transit')) AS reserved FROM products p WHERE p.state='active' ORDER BY p.name,p.id",
};
export function teamWorkspacePage(conn,token,{page,now=Date.now()}={}){
  return readSnapshot(conn,()=>{
    const principal=teamPrincipal(conn,token,now);
    if(!principal)return null;
    const sql=workspaceQueries[principal.role];
    const listing=sql?queuePage(conn,sql,[],page):{rows:[],count:0,pages:1,page:1};
    return {principal,rows:listing.rows,listing};
  });
}
// First page only; kept for existing callers.
export function teamWorkspace(conn,token,now=Date.now()){
  return teamWorkspacePage(conn,token,{now});
}
