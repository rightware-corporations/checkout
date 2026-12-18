import { test, after } from "node:test";
import {recordMetaOrder,recordMetaPurchase,eventDraft} from "../src/backend/commercial/meta-events.mjs";
import {metaSettings,publicPixel,parseMetaSettings,productMeta,pixelLabMock} from "../src/backend/commercial/meta.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openStore,
  register,
  provision,
  activate,
  login,
  session,
  logout,
  mutate,
  offer,
  buy,
  one,
  random,
  Rule,
} from "../src/backend/commercial/core.mjs";
const dir = mkdtempSync(join(tmpdir(), "ox-")),
  path = join(dir, "test.sqlite");
const db = openStore(path, true),
  password = random(),
  email = "admin@example.test";
after(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
await provision(db, email, password);
const admin = (await login(db, { email, password })).token;
async function tenant(name, plan, amount) {
  const email = name + "@example.test";
  register(db, { name, email, plan, phone: "840000000" });
  const shop = one(db, "SELECT shop FROM accounts WHERE email=?", email).shop;
  const code = mutate(db, admin, { op: "approve", shop });
  await activate(db, { email, password, code });
  const { token } = await login(db, { email, password });
  const payment = {
    op: "payment",
    confirm: "yes",
    reference: name,
    shop,
    amount,
    plan,
  };
  mutate(db, admin, payment);
  return { shop, token, payment, email, code };
}
const a = await tenant("alpha", "premium", "697"),
  b = await tenant("beta", "basic", "237");
const product = {
  op: "publish",
  stock: "10",
  name: "kit",
  delivery: "50",
  price: "100",
};
function add(t, extra) {
  mutate(db, t.token, { ...product, extra });
  return one(
    db,
    "SELECT id FROM products WHERE shop=? ORDER BY rowid DESC",
    t.shop,
  ).id;
}
const x = add(a),
  y = add(a, x),
  z = add(b);
const order = (id, extra) => ({
  id,
  extra,
  extraRevision: "1",
  revision: "1",
  qty: "2",
  code: random(),
  name: "QA",
  phone: "840000000",
  street: "Rua de teste",
  city: "Matola",
  province: "Maputo",
});
test("activation and payments cannot be replayed", async () => {
  await assert.rejects(
    activate(db, { email: a.email, code: a.code, password }),
    Rule,
  );
  assert.throws(() => mutate(db, admin, a.payment), Rule);
  assert.throws(() => mutate(db, b.token, a.payment), Rule);
  assert.throws(
    () => mutate(db, admin, { ...a.payment, reference: "other", amount: "1" }),
    Rule,
  );
});
test("Básico blocks bump and third product", () => {
  assert.throws(() => add(b, z), Rule);
  add(b);
  assert.throws(() => add(b), Rule);
});
test("cross-store references fail", () => {
  assert.throws(() => add(a, z), Rule);
  assert.throws(() => mutate(db, a.token, { op: "pause", id: z }), Rule);
  assert.throws(() => buy(db, order(y, z)), Rule);
  assert.equal(offer(db, z).stock, 10);
});
test("checkout uses current prices and reserves stock once", () => {
  const data = { ...order(y, x), amount: 1 };
  const id = buy(db, data);
  assert.equal(buy(db, data), id);
  assert.throws(() => buy(db, { ...data, qty: "3" }), Rule);
  assert.throws(() => buy(db, { ...data, phone: "840000001" }), Rule);
  assert.throws(() => buy(db, { ...data, extra: "" }), Rule);
  assert.equal(
    one(db, "SELECT amount FROM orders WHERE id=?", id).amount,
    35000,
  );
  assert.equal(offer(db, y).stock, 8);
  assert.equal(offer(db, x).stock, 9);
  assert.throws(
    () => mutate(db, b.token, { op: "state", id, state: "Cancelado" }),
    Rule,
  );
  mutate(db, a.token, { op: "state", id, state: "Cancelado" });
  assert.throws(
    () => mutate(db, a.token, { op: "state", id, state: "Cancelado" }),
    Rule,
  );
  assert.equal(offer(db, y).stock, 10);
  assert.equal(offer(db, x).stock, 10);
});
test("insufficient stock and invalid contact roll back", () => {
  assert.throws(() => buy(db, { ...order(y, x), qty: "11" }), Rule);
  assert.throws(() => buy(db, { ...order(y, x), phone: "0" }), Rule);
  assert.equal(offer(db, y).stock, 10);
});
test("commercial quota stops at 60 and does not count previous months", () => {
  db.prepare("UPDATE products SET stock=200 WHERE id=?").run(z);
  for (let i = 0; i < 60; i++) buy(db, order(z));
  assert.equal(offer(db, z), null);
  assert.throws(() => buy(db, order(z)), Rule);
  db.prepare("UPDATE orders SET period='2000-01' WHERE shop=?").run(b.shop);
  assert.ok(offer(db, z));
});
test("expired shops lose checkout and publishing rights", () => {
  db.prepare("UPDATE shops SET until_ms=1 WHERE id=?").run(b.shop);
  assert.equal(offer(db, z), null);
  assert.throws(
    () => mutate(db, b.token, { op: "stock", id: z, units: "1" }),
    Rule,
  );
});
test("staff duties, revocation and expiry", async () => {
  for (const role of ["stock", "support", "finance", "courier"]) {
    const email = role + "@example.test";
    const code = mutate(db, a.token, { op: "invite", role, email });
    await activate(db, { email, password, code });
    const { token, user } = await login(db, { email, password });
    assert.equal(user.role, role);
    assert.throws(() => mutate(db, token, product), Rule);
    assert.throws(
      () => mutate(db, token, { op: "stock", id: z, units: "1" }),
      Rule,
    );
    if (role === "stock") mutate(db, token, { op: "stock", id: x, units: "1" });
    else
      assert.throws(
        () => mutate(db, token, { op: "stock", id: x, units: "1" }),
        Rule,
      );
    mutate(db, a.token, { op: "revoke", member: user.id });
    assert.equal(session(db, token), null);
  }
});
test("suspension revokes sessions and blocks public offers", () => {
  mutate(db, admin, { op: "suspend", shop: a.shop });
  assert.equal(session(db, a.token), null);
  assert.equal(offer(db, y), null);
  mutate(db, admin, { op: "resume", shop: a.shop });
  assert.equal(session(db, a.token), null);
  assert.ok(offer(db, y));
  logout(db, b.token);
  assert.equal(session(db, b.token), null);
});

test("physical counts need independent approval and cannot overwrite later movements", async () => {
  const t=await tenant("warehouse","premium","697"), id=add(t);
  const email="counter@example.test";
  const code=mutate(db,t.token,{op:"invite",role:"stock",email});
  await activate(db,{email,password,code});
  const {token}=await login(db,{email,password});
  const request={op:"reportCount",id,expected:"10",counted:"7"};
  assert.throws(()=>mutate(db,t.token,request),Rule);
  assert.throws(()=>mutate(db,token,{...request,id:x}),Rule);
  mutate(db,token,request);
  assert.equal(offer(db,id).stock,10);
  const decision=()=>({op:"approveCount",id,countId:String(one(db,"SELECT id FROM commercial_counts WHERE product=? AND decision IS NULL",id).id)});
  const old=decision();
  assert.throws(()=>mutate(db,token,old),Rule);
  mutate(db,t.token,{op:"stock",id,units:"1"});
  assert.throws(()=>mutate(db,t.token,old),Rule);
  mutate(db,t.token,{...old,op:"denyCount"});
  mutate(db,token,{...request,expected:"11"});
  assert.throws(()=>mutate(db,t.token,old),Rule);
  const current=decision();
  mutate(db,t.token,current);
  assert.throws(()=>mutate(db,t.token,current),Rule);
  assert.equal(offer(db,id).stock,7);
  const {movements}=await import("../src/backend/commercial/reports.mjs");
  assert.equal(movements(db,session(db,token))[0].delta,-4);
});
test("a return records receipt once without changing order, cash or stock",async()=>{
  const t=await tenant("returns","basic","237"),product=add(t), id=buy(db,order(product));
  const f={op:"reportReturn",id};
  assert.throws(()=>mutate(db,t.token,f),Rule);
  for(const state of ["Confirmado","Em entrega","Entregue"]) mutate(db,t.token,{op:"state",id,state});
  const other=await tenant("other","basic","237");
  assert.throws(()=>mutate(db,other.token,f),Rule);
  mutate(db,t.token,f);
  assert.throws(()=>mutate(db,t.token,f),Rule);
  mutate(db,t.token,{op:"receiveReturn",id});
  assert.throws(()=>mutate(db,t.token,{op:"denyReturn",id}),Rule);
  assert.equal(offer(db,product).stock,8);
  assert.equal(one(db,"SELECT state FROM orders WHERE id=?",id).state,"Entregue");
  assert.equal(one(db,"SELECT count(*) n FROM commercial_collection_events WHERE order_id=?",id).n,0);
});

test("R19 Meta defaults off, validates numeric IDs, isolates tenants and rejects admin", async () => {
  const a = await tenant("meta-alpha", "premium", "697"), b = await tenant("meta-beta", "basic", "237");
  assert.deepEqual(metaSettings(db,a.shop),{pixel:null,enabled:0});
  assert.equal(publicPixel(db,a.shop,{ORDERX_META_PIXEL_LAB:"1"}),null);
  assert.equal(parseMetaSettings({pixel:"<script>",enabled:"yes"}),null);
  assert.equal(parseMetaSettings({pixel:"",enabled:"yes"}),null);
  assert.throws(()=>mutate(db,admin,{op:"metaSettings",pixel:"123456789012345",enabled:"yes"}),Rule);
  mutate(db,a.token,{op:"metaSettings",pixel:"123456789012345",enabled:"yes",shop:b.shop});
  assert.equal(metaSettings(db,a.shop).pixel,"123456789012345");
  assert.equal(metaSettings(db,b.shop).pixel,null);
  assert.equal(publicPixel(db,a.shop,{}),null);
  assert.equal(publicPixel(db,a.shop,{ORDERX_META_PIXEL_LAB:"1"}),"123456789012345");
  assert.throws(()=>mutate(db,b.token,{op:"metaSettings",pixel:"123456789012345",enabled:"yes"}),Rule);
  mutate(db,a.token,{op:"metaSettings",pixel:"123456789012345"});
  assert.equal(publicPixel(db,a.shop,{ORDERX_META_PIXEL_LAB:"1"}),null);
  mutate(db,a.token,{op:"metaSettings",pixel:""});
  assert.equal(metaSettings(db,a.shop).pixel,null);
});

test("R19 per-product Pixel precedence, tenant isolation and opt-out", async () => {
  const a=await tenant("pixel-shop-a","premium","697"), b=await tenant("pixel-shop-b","basic","237");
  const x=add(a), y=add(a), z=add(b), env={ORDERX_META_PIXEL_LAB:"1"};
  const mock={ORDERX_META_PIXEL_LAB:"mock",ORDERX_ORIGIN:"http://127.0.0.1:3467"};
  assert.equal(pixelLabMock(mock),true);
  assert.equal(pixelLabMock({...mock,ORDERX_ORIGIN:"https://orderx.example.com"}),false);
  mutate(db,a.token,{op:"metaSettings",pixel:"111111111111111",enabled:"yes"});
  assert.equal(publicPixel(db,a.shop,env,x),"111111111111111");
  const custom={op:"productMetaSettings",id:x,mode:"custom",pixel:"222222222222222"};
  mutate(db,a.token,custom);
  assert.equal(publicPixel(db,a.shop,env,x),"222222222222222");
  assert.equal(publicPixel(db,a.shop,mock,x),"222222222222222");
  assert.equal(publicPixel(db,a.shop,env,y),"111111111111111");
  assert.equal(publicPixel(db,b.shop,env,z),null);
  assert.throws(()=>mutate(db,b.token,custom),Rule);
  assert.throws(()=>mutate(db,b.token,{...custom,id:z}),Rule);
  assert.throws(()=>mutate(db,b.token,{op:"metaSettings",pixel:custom.pixel,enabled:"yes"}),Rule);
  assert.throws(()=>mutate(db,admin,custom),Rule);
  mutate(db,a.token,{...custom,id:y});
  assert.equal(publicPixel(db,a.shop,env,y),custom.pixel);
  mutate(db,a.token,{...custom,mode:"off",pixel:""});
  assert.equal(publicPixel(db,a.shop,env,x),null);
  mutate(db,a.token,{...custom,mode:"inherit",pixel:""});
  assert.equal(productMeta(db,a.shop,x).mode,"inherit");
  assert.equal(publicPixel(db,a.shop,env,x),"111111111111111");
  mutate(db,a.token,{op:"metaSettings",pixel:""});
  assert.equal(publicPixel(db,a.shop,env,x),null);
  assert.equal(publicPixel(db,a.shop,env,y),custom.pixel);
});

test("R19 promotional price, checkout options and store preferences remain tenant scoped",async()=>{
 const a=await tenant("r19-a","premium","697"),b=await tenant("r19-b","basic","237");
 assert.throws(()=>mutate(db,a.token,{...product,priorPrice:"99"}),Rule);
 mutate(db,a.token,{...product,priorPrice:"150",stockMin:"3"});
 const id=one(db,"SELECT id FROM products WHERE shop=?",a.shop).id;
 assert.equal(offer(db,id).prior_price,15000);
 assert.equal(offer(db,id).price,10000);
 assert.equal(offer(db,id).stock_min,3);
 const f={op:"checkoutSettings",id,revision:"1",headline:"Oferta especial",checkoutDescription:"Descrição",whatsapp:"840000000"};
 assert.throws(()=>mutate(db,b.token,f),Rule);
 mutate(db,a.token,f);
 assert.equal(offer(db,id).headline,"Oferta especial");
 assert.equal(offer(db,id).revision,2);
 const ref=buy(db,{...order(id),revision:"2"});
 assert.equal(one(db,"SELECT amount FROM orders WHERE id=?",ref).amount,25000);
 mutate(db,a.token,{op:"storePreferences",name:"Loja actualizada",phone:"840000000",stockAlert:"yes"});
 assert.equal(one(db,"SELECT name FROM shops WHERE id=?",a.shop).name,"Loja actualizada");
 assert.equal(one(db,"SELECT order_alert FROM commercial_store_preferences WHERE shop=?",a.shop).order_alert,0);
});

test("R19 Meta event ledger distinguishes orders and settled purchases, with stable IDs",async()=>{
 const a=await tenant("r19-events-a","premium","697"),b=await tenant("r19-events-b","basic","237"),x=add(a);
 const env={ORDERX_META_PIXEL_LAB:"mock",ORDERX_ORIGIN:"http://127.0.0.1:3467"};
 mutate(db,a.token,{op:"productMetaSettings",id:x,mode:"custom",pixel:"333333333333333"});
 const ref=buy(db,order(x));
 assert.equal(recordMetaOrder(db,a.shop,ref,"no",env),0);
 assert.equal(recordMetaOrder(db,b.shop,ref,"yes",env),0);
 assert.equal(recordMetaOrder(db,a.shop,ref,"yes",env),1);
 assert.equal(recordMetaOrder(db,a.shop,ref,"yes",env),0);
 assert.equal(recordMetaPurchase(db,a.shop,ref,env),0);
 const row=one(db,"SELECT * FROM commercial_meta_events WHERE shop=? AND order_id=?",a.shop,ref);
 assert.equal(row.event_name,"OrderPlaced");
 assert.equal(eventDraft(row,"https://store.example.com").custom_data.value,250);
 assert.equal(eventDraft(row,"https://store.example.com").event_id,row.event_id);
 // Use the authorised order state machine and actual collection service.
 for(const state of ["Confirmado","Em entrega","Entregue"]) mutate(db,a.token,{op:"state",id:ref,state});
 const {recordCollection}=await import("../src/backend/commercial/collections.mjs");
 recordCollection(db,a.token,{id:ref,operation:random(),revision:"0",kind:"declare",amount:"250",reason:"QA",confirm:"yes"});
 assert.equal(recordMetaPurchase(db,a.shop,ref,env),0);
 const prior=one(db,"SELECT id FROM commercial_collection_events WHERE shop=? AND order_id=?",a.shop,ref).id;
 recordCollection(db,a.token,{id:ref,operation:random(),revision:String(prior),kind:"check",amount:"250",reason:"QA",confirm:"yes"});
 assert.equal(recordMetaPurchase(db,a.shop,ref,env),1);
 assert.equal(recordMetaPurchase(db,a.shop,ref,env),0);
 assert.equal(one(db,"SELECT count(*) n FROM commercial_meta_events WHERE shop=? AND order_id=?",a.shop,ref).n,2);
});

test("R19 owner password change checks old credential and revokes every old session",async()=>{
 const a=await tenant("r19-password","basic","237");
 const {changeOwnerPassword}=await import("../src/backend/commercial/core.mjs");
 const other=(await login(db,{email:a.email,password})).token;
 const next=random();
 await assert.rejects(changeOwnerPassword(db,a.token,{currentPassword:"wrong",newPassword:next,confirmPassword:next}),Rule);
 await changeOwnerPassword(db,a.token,{currentPassword:password,newPassword:next,confirmPassword:next});
 assert.equal(session(db,a.token),null);
 assert.equal(session(db,other),null);
 await assert.rejects(login(db,{email:a.email,password}),Rule);
 assert.equal((await login(db,{email:a.email,password:next})).user.shop,a.shop);
});

test("R20 duplicate is paused, zero stock, no bump or tracking, tenant scoped",async()=>{
 const a=await tenant("r20-copy-a","basic","237"),b=await tenant("r20-copy-b","basic","237");
 const id=add(a);
 mutate(db,a.token,{op:"productMetaSettings",id,mode:"custom",pixel:"444444444444444"});
 const f={op:"duplicateProduct",id,revision:"1",confirm:"yes"};
 assert.throws(()=>mutate(db,b.token,f),Rule);
 assert.throws(()=>mutate(db,a.token,{...f,confirm:"no"}),Rule);
 mutate(db,a.token,f);
 const d=one(db,"SELECT * FROM products WHERE shop=? AND id<>?",a.shop,id);
 assert.equal(d.active,0);assert.equal(d.stock,0);assert.equal(d.extra,null);
 assert.equal(offer(db,d.id),null);
 assert.equal(productMeta(db,a.shop,d.id).mode,"off");
 assert.equal(one(db,"SELECT stock FROM products WHERE id=?",id).stock,10);
});
test("R20 product analytics include bump units, cancel exclusions and tenant scope",async()=>{
 const {topProducts,stockDaily}=await import("../src/backend/commercial/r19.mjs");
 const a=await tenant("r20-stock-a","premium","697"),b=await tenant("r20-stock-b","basic","237");
 const x=add(a),y=add(a,x),z=add(b);
 const ref=buy(db,order(y,x));buy(db,order(z));
 const ranked=topProducts(db,a.shop,7);
 assert.deepEqual(ranked.map(i=>i.units),[2,1]);
 const rows=stockDaily(db,a.shop,{days:7});
 assert.equal(rows.reduce((n,i)=>n+i.units,0),3);
 assert.equal(rows.reduce((n,i)=>n+i.pending,0),3);
 assert.equal(stockDaily(db,a.shop,{days:7,product:z}).length,0);
 mutate(db,a.token,{op:"state",id:ref,state:"Cancelado"});
 assert.equal(topProducts(db,a.shop,7).length,0);
 assert.equal(stockDaily(db,a.shop,{days:7,state:"Cancelado"}).reduce((n,i)=>n+i.cancelled,0),3);
});
