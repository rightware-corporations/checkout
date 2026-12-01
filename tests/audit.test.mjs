import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { ensureIdentity,configureOwner,authenticate,revokeSession } from '../src/backend/identity/repository.mjs';
import { ensureTeam,inviteMember,activateMember } from '../src/backend/team/repository.mjs';
import { ensureInventory,recordMovement,inventoryFor } from '../src/backend/inventory/repository.mjs';
import { ensureReservations,transitionReservation } from '../src/backend/inventory/reservations.mjs';
import { ensureStockPolicy,enableStockManagement } from '../src/backend/inventory/policy.mjs';
import { ensureOrderHistory } from '../src/backend/orders/history.mjs';
import { ensureCollections,recordCollection } from '../src/backend/finance/repository.mjs';
import { ensureStockRequests,requestStockCorrection,decideStockCorrection } from '../src/backend/team/stock-requests.mjs';
import { ensureFinanceRequests } from '../src/backend/team/finance-requests.mjs';
import { ensureCourier } from '../src/backend/team/courier.mjs';
import { ensureAttendance,actAttendance } from '../src/backend/team/attendance.mjs';
import { submitOrder } from '../src/backend/orders/submission.mjs';
import { auditFeed,parseAuditFilters,auditCategories } from '../src/backend/audit/repository.mjs';
const now=1000,owner={username:'owner.qa',password:'qa-owner-password-2026'},password='qa-staff-password-2026';
function setup(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT,state TEXT); INSERT INTO products VALUES ('P','QA','active');
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT,price INTEGER,delivery INTEGER,max_qty INTEGER,bairro INTEGER); INSERT INTO links VALUES ('a','QA',10000,0,99,1);
    CREATE TABLE product_links(slug TEXT PRIMARY KEY REFERENCES links(slug),product_id TEXT REFERENCES products(id)); INSERT INTO product_links VALUES ('a','P');
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT REFERENCES links(slug),submission TEXT,name TEXT,phone TEXT,province TEXT,city TEXT,bairro TEXT,address TEXT,qty INTEGER,price INTEGER,delivery INTEGER,total INTEGER,state TEXT DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));
    CREATE TABLE offer_settings(slug TEXT PRIMARY KEY,state TEXT); INSERT INTO offer_settings VALUES ('a','published');
    CREATE TABLE offer_events(id INTEGER PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),event TEXT NOT NULL CHECK(event IN ('pause','resume','edit')),revision INTEGER NOT NULL CHECK(revision>=2),actor TEXT NOT NULL CHECK(actor='seller-session'),created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,revision));`);
  ensureIdentity(db);ensureTeam(db);ensureInventory(db);ensureReservations(db);ensureStockPolicy(db);ensureOrderHistory(db);ensureCollections(db);ensureStockRequests(db);ensureAttendance(db);ensureFinanceRequests(db);ensureCourier(db);
  return db;
}
function token(db){return authenticate(db,{password,legacyPassword:password,now}).token;}
function order(db){return submitOrder(db,{slug:'a',submission:randomUUID(),qty:1,name:'Private QA',phone:'849876543',province:'Maputo',city:'Matola',bairro:'QA',address:'Private address'}).ref;}
const read=(db,t,p={})=>auditFeed(db,t,p,now);
test('Audit denies unauthenticated, forged, expired and team tokens; legacy seller can read',t=>{const db=setup(t),legacy=token(db);assert.equal(read(db,legacy).count,0);assert.equal(read(db,'forged'),null);assert.equal(auditFeed(db,legacy,{},now+28800000),null);configureOwner(db,owner);assert.equal(read(db,legacy),null);const o=authenticate(db,{...owner,now}).token;const i=inviteMember(db,{ownerToken:o,username:'desk.qa',role:'atendimento',now});const s=activateMember(db,{username:'desk.qa',code:i.code,password,now}).token;assert.equal(read(db,s),null);assert.equal(read(db,o).count,0);revokeSession(db,o);assert.equal(read(db,o),null);});
test('All event categories use persisted facts without leaking private payloads',t=>{const db=setup(t);configureOwner(db,owner);const o=authenticate(db,{...owner,now}).token;function member(username,role){const i=inviteMember(db,{ownerToken:o,username,role,now});return activateMember(db,{username,code:i.code,password,now}).token;}const desk=member('desk.qa','atendimento'),stock=member('stock.qa','stock');recordMovement(db,{productId:'P',operation:randomUUID(),revision:0,quantity:5,reason:'Private reason'});enableStockManagement(db,'P');const r=order(db);assert.equal(actAttendance(db,{token:desk,ref:r,operation:randomUUID(),revision:0,action:'claim',now}),'ok');const id=randomUUID();assert.equal(requestStockCorrection(db,{token:stock,id,productId:'P',revision:inventoryFor(db,'P').revision,delta:2,reason:'Private reason',now}),'ok');assert.equal(decideStockCorrection(db,{ownerToken:o,id,decision:'approve',reason:'Private decision',now}),'ok');transitionReservation(db,r,'dispatch',randomUUID());transitionReservation(db,r,'deliver',randomUUID());assert.equal(recordCollection(db,{ref:r,operation:randomUUID(),revision:0,kind:'declare',amount:10000,reason:'Private cash',now}),'ok');db.exec("INSERT INTO offer_events(slug,event,revision,actor) VALUES ('a','edit',2,'seller-session')");member('finance.qa','financeiro');member('courier.qa','estafeta');
  db.prepare("INSERT INTO finance_requests(id,username,ref,revision,amount,reason,state,decision_reason,decided_at) VALUES (?, 'finance.qa', ?,0,100,'Private reason','rejected','Private decision',CURRENT_TIMESTAMP)").run(randomUUID(),r);
  db.prepare("INSERT INTO courier_events(operation,ref,prior_id,custody_revision,actor,assignee,action,state,reason) VALUES (?,?,0,1,'owner:owner.qa','courier.qa','assign','assigned','Private reason')").run(randomUUID(),r);
  assert.deepEqual(read(db,o,{category:'finance_request',target:r}).rows.map(x=>x.action).sort(),['finance_proposed','finance_rejected']);
  assert.equal(read(db,o,{category:'courier',target:r}).rows[0].actor,'owner:owner.qa');
  const f=read(db,o);assert.deepEqual([...new Set(f.rows.map(x=>x.category))].sort(),[...auditCategories].sort());assert.equal(new Set(f.rows.map(x=>x.event_key)).size,f.count);assert.equal(f.rows.filter(x=>x.category==='approval').length,2);assert.ok(f.rows.some(x=>x.actor==='owner-unattributed'));assert.ok(f.rows.some(x=>x.actor==='atendimento:desk.qa'));assert.ok(f.rows.some(x=>x.actor==='seller-session'));assert.ok(f.rows.some(x=>x.actor==='stock:stock.qa'));const text=JSON.stringify(f);for(const secret of ['Private','849876543','submission','password_hash'])assert.ok(!text.includes(secret));});
test('Filters are strict, exact and parameterized, including UTC dates',t=>{const db=setup(t),s=token(db),r=order(db);db.prepare('UPDATE orders SET created=? WHERE ref=?').run('2026-11-29 23:59:59',r);assert.equal(read(db,s,{category:'order',target:r,from:'2026-11-29',to:'2026-11-29'}).count,1);assert.equal(read(db,s,{from:'2026-11-30'}).count,0);assert.equal(read(db,s,{target:"' OR 1=1 --"}).count,0);for(const p of [{category:'unknown'},{from:'2026-02-30'},{from:'2026-11-30',to:'2026-11-29'},{target:['a']},{target:'x'.repeat(161)}]){assert.equal(parseAuditFilters(p),null);assert.equal(read(db,s,p).error,'invalid');}});
test('Pagination is deterministic and reads do not mutate source data',t=>{const db=setup(t),s=token(db);for(let i=0;i<105;i++)order(db);db.exec("UPDATE orders SET created='2026-11-29 10:00:00'");const before=JSON.stringify(db.prepare('SELECT * FROM orders ORDER BY ref').all());const a=read(db,s),b=read(db,s,{page:'2'}),c=read(db,s,{page:'999'});assert.equal(a.count,105);assert.equal(a.pages,3);assert.deepEqual([a.rows.length,b.rows.length,c.rows.length],[50,50,5]);assert.equal(new Set([...a.rows,...b.rows,...c.rows].map(r=>r.event_key)).size,105);assert.equal(c.page,3);assert.equal(read(db,s,{page:-1}).page,1);assert.equal(JSON.stringify(db.prepare('SELECT * FROM orders ORDER BY ref').all()),before);});
test('Rolled back event is invisible and reads release the transaction',t=>{const db=setup(t),s=token(db);db.exec('BEGIN');db.exec("INSERT INTO offer_events(slug,event,revision,actor) VALUES ('a','pause',2,'seller-session')");db.exec('ROLLBACK');assert.equal(read(db,s).count,0);assert.equal(db.isTransaction,false);db.exec('DROP TABLE offer_events');assert.throws(()=>read(db,s));assert.equal(db.isTransaction,false);});
