import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { receiptFor,receiptCredential } from '../src/backend/orders/receipt.mjs';
import { submitOrder } from '../src/backend/orders/submission.mjs';
function setup(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE links(slug TEXT PRIMARY KEY,price INTEGER,delivery INTEGER,max_qty INTEGER,bairro INTEGER);
    INSERT INTO links VALUES ('a',87000,9000,3,0);
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT,submission TEXT,name TEXT,phone TEXT,province TEXT,city TEXT,bairro TEXT,address TEXT,qty INTEGER,price INTEGER,delivery INTEGER,total INTEGER,UNIQUE(slug,submission));`);
  const payload={slug:'a',submission:randomUUID(),name:'QA',phone:'849876543',province:'Maputo',city:'Matola',bairro:'',address:'QA',qty:1};
  const a=submitOrder(db,payload), b=submitOrder(db,{...payload,submission:randomUUID(),qty:2});
  assert.equal(a.status,'created');assert.equal(b.status,'created');
  return {db,payload,a,b};
}
test('Reference alone, forged or malformed credential never reveals total',t=>{
  const {db,a}=setup(t);
  for(const token of [undefined,null,'',a.ref,a.ref+':'+randomUUID(),['anything'],a.ref+':bad'])assert.equal(receiptFor(db,a.ref,token),null);
  assert.equal(receiptFor(db,['x'],'fake'),null);
  assert.equal(receiptCredential('ENC-1001',randomUUID()),null);
});
test('Only matching ref and original submission key authorize receipt; no PII returned',t=>{
  const {db,payload,a,b}=setup(t),token=receiptCredential(a.ref,payload.submission);
  assert.deepEqual({...receiptFor(db,a.ref,token)},{total:96000});
  assert.equal(receiptFor(db,b.ref,token),null);
  assert.equal(receiptFor(db,b.ref,receiptCredential(b.ref,payload.submission)),null);
  assert.equal(receiptFor(db,'ENC-'+randomUUID(),token),null);
});
test('Exact replay regenerates the same receipt credential, conflicts do not authorize another order',t=>{
  const {db,payload,a}=setup(t);
  const replay=submitOrder(db,payload);
  assert.deepEqual(replay,{status:'replayed',ref:a.ref});
  assert.equal(receiptCredential(replay.ref,payload.submission),receiptCredential(a.ref,payload.submission));
  assert.equal(submitOrder(db,{...payload,qty:3}).status,'conflict');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,2);
});
