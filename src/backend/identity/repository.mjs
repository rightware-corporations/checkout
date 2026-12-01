import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { deriveKey, deriveKeySync, DUMMY_SALT, KdfBusyError } from './kdf.mjs';
import { ensureLoginThrottle, throttleSubject, activeThrottle, failThrottle, clearThrottle, loginLimit } from './throttle.mjs';
import { ensureSecurityEvents, recordSecurityEvent, recordSecurityFailure } from './security-events.mjs';
const windowMs=5*60*1000, maxFailures=8, sessionMs=8*60*60*1000;
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const validPassword=p=>typeof p==='string'&&Buffer.byteLength(p)>=16&&Buffer.byteLength(p)<=256;
const normalize=u=>typeof u==='string'?u.trim().toLowerCase():'';
const validUsername=u=>/^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(u);
const derive=deriveKeySync;
// Bounded input for derivations: invalid or oversized passwords still cost one derivation.
export const kdfInput=p=>typeof p==='string'&&Buffer.byteLength(p)<=256?p:'';
export function ensureIdentity(conn){
  conn.exec(`CREATE TABLE IF NOT EXISTS identity_owner (
    id INTEGER PRIMARY KEY CHECK(id=1),username TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL CHECK(length(salt)=32),password_hash TEXT NOT NULL CHECK(length(password_hash)=128),
    changed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ); CREATE TABLE IF NOT EXISTS identity_attempts (
    id INTEGER PRIMARY KEY CHECK(id=1), failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 8),
    until_ms INTEGER NOT NULL
  );`);
  ensureLoginThrottle(conn);
  ensureSecurityEvents(conn);
}
export function ownerConfigured(conn){return Boolean(conn.prepare('SELECT 1 FROM identity_owner WHERE id=1').get());}
function atomic(conn,fn){conn.exec('BEGIN IMMEDIATE');try{const result=fn();conn.exec('COMMIT');return result;}catch(e){conn.exec('ROLLBACK');throw e;}}
// Offline operator-only bootstrap/rotation. Never called by a public server action.
export function configureOwner(conn,{username,password,rotate=false}){
  username=normalize(username);
  if(!validUsername(username)||!validPassword(password))return 'invalid';
  const salt=randomBytes(16).toString('hex'), derived=derive(password,salt);
  return atomic(conn,()=>{
    const owner=conn.prepare('SELECT username FROM identity_owner WHERE id=1').get();
    if(owner&&(!rotate||owner.username!==username))return 'conflict';
    if(!owner&&rotate)return 'missing';
    conn.prepare(`INSERT INTO identity_owner(id,username,salt,password_hash) VALUES (1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash,changed=CURRENT_TIMESTAMP`).run(username,salt,derived);
    conn.exec("DELETE FROM sessions; DELETE FROM identity_attempts; DELETE FROM login_throttles WHERE scope='owner';");
    recordSecurityEvent(conn,'owner',throttleSubject(username),rotate?'owner_rotated':'owner_created');
    return 'ok';
  });
}
const sessionDigest=(token,owner)=>hash(owner?'owner:'+token:token);
// Legacy remains store-wide; configured owners have a separate unknown-account bucket.
// Three phases: a short read, the password derivation OUTSIDE any transaction, then one
// write transaction that re-reads the throttle and the owner record before deciding, so
// counters, lockouts, rotation and session issuance stay atomic and race-free.
function ownerSnapshot(conn){
  return conn.prepare('SELECT username,salt FROM identity_owner WHERE id=1').get()??null;
}
function settleOwnerAttempt(conn,{username,password,legacyPassword,now,salt,derived}){
  return atomic(conn,()=>{
    const a=conn.prepare('SELECT failures,until_ms FROM identity_attempts WHERE id=1').get();
    const active=a&&a.until_ms>now?a:null;
    if(active&&active.failures>=maxFailures)return {status:'limited'};
    const owner=conn.prepare('SELECT * FROM identity_owner WHERE id=1').get();
    const subject=throttleSubject(owner&&normalize(username)===owner.username?owner.username:null);
    const scoped=owner?activeThrottle(conn,'owner',subject,now):null;
    if(scoped&&scoped.failures>=loginLimit)return {status:'limited'};
    let ok=false;
    if(typeof password==='string'&&Buffer.byteLength(password)<=256){
      // A rotation between the phases changes the salt: the attempt then fails safely.
      if(owner){ok=salt===owner.salt&&typeof derived==='string'&&equal(derived,owner.password_hash)&&normalize(username)===owner.username;}
      else if(typeof legacyPassword==='string'&&legacyPassword.length>=12){ok=equal(hash(password),hash(legacyPassword));}
    }
    if(!ok){
      if(owner){
        const result=failThrottle(conn,'owner',subject,scoped,now);
        recordSecurityFailure(conn,'owner',subject,'login_failed',(scoped?.failures??0)+1,now);
        return result;
      }
      conn.prepare(`INSERT INTO identity_attempts VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET failures=excluded.failures,until_ms=excluded.until_ms`).run((active?.failures??0)+1,active?.until_ms??now+windowMs);
      recordSecurityFailure(conn,'legacy','legacy','login_failed',(active?.failures??0)+1,now);
      return {status:'invalid'};
    }
    const token=randomBytes(32).toString('hex');
    conn.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
    conn.prepare('INSERT INTO sessions(digest,expires) VALUES (?,?)').run(sessionDigest(token,Boolean(owner)),now+sessionMs);
    conn.exec('DELETE FROM identity_attempts');
    if(owner)clearThrottle(conn,'owner',subject);
    recordSecurityEvent(conn,owner?'owner':'legacy',owner?subject:'legacy','login_ok',now);
    return {status:'ok',token};
  });
}
// Synchronous variant for offline scripts and unit tests (blocks the caller during scrypt).
export function authenticate(conn,{username='',password,legacyPassword,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const owner=ownerSnapshot(conn);
  const derived=owner?derive(kdfInput(password),owner.salt):null;
  return settleOwnerAttempt(conn,{username,password,legacyPassword,now,salt:owner?.salt,derived});
}
// Request path: the derivation runs off the event loop behind the bounded KDF gate and is
// performed for every owner-mode attempt, including unknown usernames and locked buckets.
export async function authenticateAsync(conn,{username='',password,legacyPassword,now=Date.now()}){
  if(!Number.isSafeInteger(now)||now<0)return {status:'invalid'};
  const owner=ownerSnapshot(conn);
  let derived=null,busy=false;
  if(owner){
    try{derived=await deriveKey(kdfInput(password),owner.salt??DUMMY_SALT);}
    catch(error){if(!(error instanceof KdfBusyError))throw error;busy=true;}
  }
  // Overload is not evidence against the account: no counter, no session, same public reply.
  if(busy)return {status:'busy'};
  return settleOwnerAttempt(conn,{username,password,legacyPassword,now,salt:owner?.salt,derived});
}
export function sessionValid(conn,token,now=Date.now()){
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return false;
  return Boolean(conn.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires>?').get(sessionDigest(token,ownerConfigured(conn)),now));
}
export function revokeSession(conn,token,now=Date.now()){
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return;
  atomic(conn,()=>{
    const owner=conn.prepare('SELECT username FROM identity_owner WHERE id=1').get();
    const result=conn.prepare('DELETE FROM sessions WHERE digest IN (?,?)').run(sessionDigest(token,false),sessionDigest(token,true));
    if(result.changes)recordSecurityEvent(conn,owner?'owner':'legacy',owner?throttleSubject(owner.username):'legacy','session_revoked',now);
  });
}
