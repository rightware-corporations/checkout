import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { submitOrder } from "../src/backend/orders/submission.mjs";

function setup(t) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,max_qty INTEGER NOT NULL,image TEXT NOT NULL,bairro INTEGER NOT NULL);
    CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),submission TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,province TEXT NOT NULL,city TEXT NOT NULL,bairro TEXT NOT NULL,address TEXT NOT NULL,qty INTEGER NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,total INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));
    INSERT INTO links VALUES ('a','Creme',99900,10000,2,'',1),('b','Outro',120000,5000,3,'',0);`);
  return db;
}
const input = () => ({slug:"a",submission:randomUUID(),qty:2,name:"Cliente QA",phone:"841234567",province:"Maputo",city:"Matola",bairro:"Bairro QA",address:"Rua QA"});
const count = db => db.prepare("SELECT count(*) AS n FROM orders").get().n;

test("Submissão fixa o total do servidor; replay devolve a referência original",t=>{
  const db=setup(t),data=input(),r=submitOrder(db,{...data,price:1,total:1});
  assert.equal(r.status,"created"); assert.match(r.ref,/^ENC-/);
  assert.deepEqual(submitOrder(db,data),{status:"replayed",ref:r.ref});
  assert.equal(count(db),1);
  const o=db.prepare("SELECT price,delivery,total,state FROM orders").get();
  assert.deepEqual({...o},{price:99900,delivery:10000,total:209800,state:"Recebida"});
});
test("Mesma chave com qualquer dado relevante diferente é conflito sem nova escrita",t=>{
  const db=setup(t),data=input(),r=submitOrder(db,data);
  for(const changed of [{qty:1},{name:"Outro"},{phone:"861234567"},{province:"Gaza"},{city:"Xai-Xai"},{bairro:"Outro"},{address:"Outra rua"}]) assert.deepEqual(submitOrder(db,{...data,...changed}),{status:"conflict"});
  assert.equal(count(db),1); assert.deepEqual(submitOrder(db,data),{status:"replayed",ref:r.ref});
});
test("Oferta com bairro desactivado ignora o campo; chave é limitada ao slug",t=>{
  const db=setup(t),data=input(); assert.equal(submitOrder(db,data).status,"created");
  const other={...data,slug:"b",qty:3}; const r=submitOrder(db,other);
  assert.equal(r.status,"created"); assert.equal(db.prepare("SELECT bairro FROM orders WHERE ref=?").get(r.ref).bairro,"");
  assert.deepEqual(submitOrder(db,{...other,bairro:"Ignorado"}),{status:"replayed",ref:r.ref}); assert.equal(count(db),2);
});
test("Dados inválidos, quantidade excessiva e oferta ausente não escrevem",t=>{
  const db=setup(t),data=input();
  for(const change of [{submission:"-".repeat(36)},{qty:0},{qty:3},{qty:1.5},{phone:"123"},{phone:" ".repeat(250)+"841234567".replace("8","x")},{name:""},{address:"x".repeat(241)}]) assert.equal(submitOrder(db,{...data,...change}).status,"invalid");
  assert.equal(submitOrder(db,{...data,slug:"missing"}).status,"missing"); assert.equal(count(db),0);
});
test("Replay de pedido legado conserva snapshot e estado mesmo se oferta mudou",t=>{
  const db=setup(t),d=input(); db.prepare("INSERT INTO orders(ref,slug,submission,name,phone,province,city,bairro,address,qty,price,delivery,total,state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run("ENC-LEGACY",d.slug,d.submission,d.name,d.phone,d.province,d.city,d.bairro,d.address,d.qty,99900,10000,209800,"Entregue");
  db.exec("UPDATE links SET price=120000,max_qty=1 WHERE slug='a'");
  assert.deepEqual(submitOrder(db,d),{status:"replayed",ref:"ENC-LEGACY"});
  assert.deepEqual({...db.prepare("SELECT total,state FROM orders").get()},{total:209800,state:"Entregue"});
  assert.equal(submitOrder(db,{...d,submission:randomUUID()}).status,"invalid"); assert.equal(count(db),1);
});
test("Falha SQLite faz rollback e permite retentar sem escrita parcial",t=>{
  const db=setup(t),data=input(); db.exec("CREATE TRIGGER reject_order BEFORE INSERT ON orders BEGIN SELECT RAISE(ABORT,'fixture'); END;");
  assert.throws(()=>submitOrder(db,data)); assert.equal(count(db),0); db.exec("DROP TRIGGER reject_order");
  assert.equal(submitOrder(db,data).status,"created"); assert.equal(count(db),1); assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
});
