import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureIdentity,configureOwner,authenticate,revokeSession } from '../src/backend/identity/repository.mjs';
import { ensureTeam,inviteMember,activateMember,revokeMember } from '../src/backend/team/repository.mjs';
import { ensureStockPolicy } from '../src/backend/inventory/policy.mjs';
import { ensureStockRequests } from '../src/backend/team/stock-requests.mjs';
import { ensureFinanceRequests } from '../src/backend/team/finance-requests.mjs';
import { ensureAttendance } from '../src/backend/team/attendance.mjs';
import { ensureCourier } from '../src/backend/team/courier.mjs';
import { instanceStatus } from '../src/backend/administration/instance.mjs';
const now=1000, owner={username:'owner.qa',password:'owner-secret-qa-2026'}, password='staff-secret-qa-2026';
function setup(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
 CREATE TABLE products(id TEXT PRIMARY KEY); INSERT INTO products VALUES ('P');
 CREATE TABLE orders(ref TEXT PRIMARY KEY,state TEXT); INSERT INTO orders VALUES ('A','Recebida'),('B','Entregue'),('C','Em processamento');
 CREATE TABLE inventory_movements(operation TEXT PRIMARY KEY);
 CREATE TABLE collection_events(operation TEXT PRIMARY KEY);
 CREATE TABLE stock_reservations(ref TEXT PRIMARY KEY REFERENCES orders(ref),state TEXT); INSERT INTO stock_reservations VALUES ('C','in_transit');
 CREATE TABLE stock_custody_events(operation TEXT PRIMARY KEY,ref TEXT); INSERT INTO stock_custody_events VALUES ('dispatch','C');`);
 ensureIdentity(db);ensureTeam(db);ensureStockPolicy(db);ensureStockRequests(db);ensureFinanceRequests(db);ensureAttendance(db);ensureCourier(db);
 return db;
}
function login(db){assert.equal(configureOwner(db,owner),'ok');return authenticate(db,{...owner,now}).token;}
function member(db,o,username,role){const i=inviteMember(db,{ownerToken:o,username,role,now});assert.equal(i.status,'ok');return activateMember(db,{username,code:i.code,password,now}).token;}
test('Only a live individual owner may read instance status',t=>{const db=setup(t);const legacy=authenticate(db,{password,legacyPassword:password,now}).token;assert.equal(instanceStatus(db,legacy,{},now),null);const o=login(db);const s=member(db,o,'staff.qa','stock');for(const token of [legacy,s,'forged',undefined])assert.equal(instanceStatus(db,token,{},now),null);assert.equal(instanceStatus(db,o,{},now+28800000),null);assert.ok(instanceStatus(db,o,{},now));revokeSession(db,o,now);assert.equal(instanceStatus(db,o,{},now),null);assert.equal(db.isTransaction,false);});
test('Only effective flag booleans are returned; no environment secrets or identities',t=>{const db=setup(t),o=login(db);const env={NODE_ENV:'production',ORDERX_REVIEW:'1',ORDERX_ENABLE_STOCK_MANAGEMENT:'0',ORDERX_ENABLE_COLLECTIONS:'1',ORDERX_ENABLE_COURIER:'true',SELLER_PASSWORD:'private-password',CHECKOUT_DB:'/private/path'};const s=instanceStatus(db,o,env,now);assert.deepEqual(s.configuration,{production:true,review:false,stockEnrollment:false,collections:true,courier:false});assert.equal(instanceStatus(db,o,{ORDERX_REVIEW:'1',ORDERX_ENABLE_COURIER:'1'},now).configuration.review,true);for(const v of ['private-password','/private/path',o,owner.username,owner.password])assert.ok(!JSON.stringify(s).includes(v));});
test('Real team states and live sessions counted without modifying records',t=>{const db=setup(t),o=login(db);member(db,o,'active.qa','financeiro');member(db,o,'revoked.qa','estafeta');revokeMember(db,{ownerToken:o,username:'revoked.qa',now});inviteMember(db,{ownerToken:o,username:'pending.qa',role:'stock',now});inviteMember(db,{ownerToken:o,username:'expired.qa',role:'stock',now});db.exec("UPDATE team_members SET invite_expires=999 WHERE username='expired.qa'; INSERT INTO sessions VALUES ('expired',999)");const before=db.prepare("SELECT total_changes() n").get().n;const s=instanceStatus(db,o,{},now);assert.equal(s.activeSessions,2);assert.deepEqual(s.roles.find(r=>r.role==='stock'),{role:'stock',active:0,pending:1,expired:1,revoked:0});assert.equal(s.roles.find(r=>r.role==='financeiro').active,1);assert.equal(s.roles.find(r=>r.role==='estafeta').revoked,1);assert.equal(db.prepare("SELECT total_changes() n").get().n,before);});
test('Pendencies are counted from persisted facts and current custody only',t=>{const db=setup(t),o=login(db);member(db,o,'staff.qa','stock');member(db,o,'fin.qa','financeiro');member(db,o,'desk.qa','atendimento');member(db,o,'courier.qa','estafeta');db.exec(`INSERT INTO stock_managed_products(product_id,actor) VALUES ('P','seller-session'); INSERT INTO stock_correction_requests(id,username,product_id,revision,delta,reason) VALUES ('S','staff.qa','P',1,1,'QA'); INSERT INTO finance_requests(id,username,ref,revision,amount,reason) VALUES ('F','fin.qa','B',0,100,'QA'); INSERT INTO attendance_events(operation,ref,prior_id,actor,action,state,assignee) VALUES ('T','A',0,'atendimento:desk.qa','needs_owner','needs_owner','desk.qa'); INSERT INTO courier_events(operation,ref,prior_id,custody_revision,actor,assignee,action,state,outcome,reason) VALUES ('C','C',0,1,'estafeta:courier.qa','courier.qa','deliver','pending','deliver','QA');`);let s=instanceStatus(db,o,{},now);assert.deepEqual([s.managedProducts,s.pendingStock,s.pendingFinance,s.pendingAttendance,s.pendingCourier],[1,1,1,1,1]);db.exec("UPDATE orders SET state='Entregue' WHERE ref='A'; UPDATE stock_reservations SET state='reserved' WHERE ref='C'");s=instanceStatus(db,o,{},now);assert.deepEqual([s.pendingAttendance,s.pendingCourier],[0,0]);assert.equal(s.managedProducts,1);assert.equal(s.configuration.stockEnrollment,false);});
