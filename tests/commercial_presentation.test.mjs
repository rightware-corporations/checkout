import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { openStore, login, one, random, Rule, mutate } from "../src/backend/commercial/core.mjs";

test("presentation bootstrap creates isolated demo identities once, without overwriting",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"orderx-presentation-test-"));
  const dbPath=join(dir,"presentation.sqlite");
  const adminPassword=random(),ownerPassword=random();
  const env={...process.env,ORDERX_COMMERCIAL:"1",ORDERX_VOLUME:dir,ORDERX_COMMERCIAL_DB:dbPath,
    ORDERX_PRESENTATION_SEED:"1",ORDERX_PRESENTATION_ADMIN_PASSWORD:adminPassword,ORDERX_PRESENTATION_OWNER_PASSWORD:ownerPassword};
  for(const k of ["VERCEL","ORDERX_DEMO","ORDERX_VERCEL_PREVIEW_ONLY"])delete env[k];
  const run=overrides=>spawnSync(process.execPath,["scripts/commercial-presentation.mjs"],{env:{...env,...overrides},encoding:"utf8"});
  let db;
  try{
    assert.notEqual(run({ORDERX_PRESENTATION_SEED:"0"}).status,0);
    assert.notEqual(run({ORDERX_PRESENTATION_OWNER_PASSWORD:adminPassword}).status,0);
    assert.notEqual(run({ORDERX_COMMERCIAL_DB:join(dir,"commercial.sqlite")}).status,0);
    assert.equal(existsSync(dbPath),false);
    const created=run({});
    assert.equal(created.status,0,created.stderr);
    assert.ok(!created.stdout.includes(adminPassword)&&!created.stdout.includes(ownerPassword));
    assert.notEqual(run({ORDERX_PRESENTATION_ADMIN_PASSWORD:random()}).status,0);
    db=openStore(dbPath);
    const admin=await login(db,{email:"admin@orderx.example.test",password:adminPassword});
    const owner=await login(db,{email:"loja@orderx.example.test",password:ownerPassword});
    assert.equal(admin.user.role,"admin");
    assert.equal(owner.user.role,"owner");
    assert.equal(one(db,"SELECT count(*) n FROM shops").n,1);
    assert.equal(one(db,"SELECT count(*) n FROM products").n,1);
    assert.equal(one(db,"SELECT reference FROM payments").reference,"DEMO-SEM-PAGAMENTO-REAL");
    mutate(db,admin.token,{op:"payment",shop:owner.user.shop,plan:"premium",amount:"697",confirm:"yes",reference:"LAB-ONLY"});
    assert.ok(one(db,"SELECT reference FROM payments WHERE reference='DEMO-LAB-ONLY'"));
    assert.throws(()=>mutate(db,owner.token,{op:"suspend",shop:owner.user.shop}),Rule);
    await assert.rejects(login(db,{email:"admin@orderx.example.test",password:ownerPassword}),Rule);
  }finally{if(db)db.close();rmSync(dir,{recursive:true,force:true});}
});
