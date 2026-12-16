import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openStore,provision,login,register,activate,mutate,one,random,Rule} from "../src/backend/commercial/core.mjs";
import {adminOverview} from "../src/backend/commercial/admin-overview.mjs";
test("admin overview uses real scoped records and denies non-admin",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"ox-admin-overview-"));let db;
 try{
  db=openStore(join(dir,"test.sqlite"),true);
  const password=random();
  await provision(db,"admin@example.test",password);
  const a=await login(db,{email:"admin@example.test",password});
  const empty=adminOverview(db,a.user);
  assert.equal(empty.counts.total,0);assert.equal(empty.income,0);assert.equal(empty.trend.length,6);
  register(db,{name:"Loja Teste",email:"owner@example.test",phone:"841234567",plan:"premium"});
  const shop=one(db,"SELECT id FROM shops").id;
  assert.equal(adminOverview(db,a.user).counts.pending,1);
  const code=mutate(db,a.token,{op:"approve",shop});
  await activate(db,{email:"owner@example.test",password,code});
  mutate(db,a.token,{op:"payment",shop,plan:"premium",amount:"697",reference:"QA-ADMIN",confirm:"yes"});
  const data=adminOverview(db,a.user);
  assert.equal(data.counts.active,1);assert.equal(data.income,69700);
  assert.equal(data.trend.at(-1).amount,69700);assert.equal(data.distribution.find(x=>x.key==="premium").n,1);
  assert.equal(data.accountCount,2);assert.equal(data.payments[0].reference,"QA-ADMIN");
  assert.ok(data.audit.some(x=>x.event==="operation_payment"));
  assert.ok(data.accounts.every(x=>!("secret" in x)&&!("salt" in x)&&!("invite" in x)));
  const owner=await login(db,{email:"owner@example.test",password});
  assert.throws(()=>adminOverview(db,owner.user),Rule);
  assert.throws(()=>adminOverview(db,{role:"admin",id:owner.user.id}),Rule);
  mutate(db,a.token,{op:"suspend",shop});
  assert.equal(adminOverview(db,a.user).counts.suspended,1);
  assert.equal(adminOverview(db,a.user).counts.active,0);
 }finally{if(db)db.close();rmSync(dir,{recursive:true,force:true});}
});
