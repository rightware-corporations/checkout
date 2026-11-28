import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ensureCatalog,createProduct,getProduct,updateProduct,changeProductState,publishCatalogLink,publishLegacyLink } from "../src/backend/catalog/repository.mjs";
import { parseCheckoutTerms } from "../src/shared/checkout-terms.mjs";
function setup(t){
 const db=new DatabaseSync(":memory:");t.after(()=>db.close());
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,max_qty INTEGER NOT NULL,image TEXT NOT NULL,bairro INTEGER NOT NULL); CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),total INTEGER NOT NULL);");
 ensureCatalog(db);return db;
}
const product={name:"Creme QA",description:"Fixture",price:99900,image:""};
const terms={price:"999",delivery:"100",max:"2"};
const first="000000000000000001",second="000000000000000002";
const publish=(db,id,overrides={})=>publishCatalogLink(db,{productId:id,revision:1,slug:first,terms,bairro:true,...overrides});
test("Dois links independentes, uma ficha, snapshots e encomenda preservados",t=>{
 const db=setup(t),id=createProduct(db,product);
 assert.equal(publish(db,id),"ok");assert.equal(publish(db,id,{slug:second,terms:{price:"1200",delivery:"50",max:"3"},bairro:false}),"ok");
 assert.equal(db.prepare("SELECT count(*) n FROM products").get().n,1);assert.equal(getProduct(db,id).offers.length,2);
 const a=db.prepare("SELECT * FROM links WHERE slug=?").get(first),b=db.prepare("SELECT * FROM links WHERE slug=?").get(second);
 assert.equal(a.price*2+a.delivery,209800);assert.equal(b.price*3+b.delivery,365000);assert.equal(a.bairro,1);assert.equal(b.bairro,0);
 db.prepare("INSERT INTO orders VALUES (?,?,?)").run("ENC-QA",first,209800);
 assert.equal(updateProduct(db,id,1,{...product,name:"Novo nome",price:150000}),"ok");
 assert.deepEqual(db.prepare("SELECT * FROM links WHERE slug=?").get(first),a);assert.deepEqual(db.prepare("SELECT * FROM links WHERE slug=?").get(second),b);assert.equal(db.prepare("SELECT total FROM orders").get().total,209800);assert.equal(changeProductState(db,id,2,"archived"),"linked");
});
test("Produto ausente, arquivo, revisão desactualizada e valores inválidos não publicam",t=>{
 const db=setup(t),id=createProduct(db,product);
 assert.equal(publish(db,"missing"),"unavailable");assert.equal(publish(db,id,{revision:2}),"conflict");assert.equal(publish(db,id,{terms:{...terms,price:"0"}}),"invalid");assert.equal(publish(db,id,{terms:{...terms,max:"100"}}),"invalid");assert.equal(changeProductState(db,id,1,"archived"),"ok");assert.equal(publish(db,id,{revision:2}),"unavailable");assert.equal(db.prepare("SELECT count(*) n FROM links").get().n,0);
});
test("Colisão e falha de associação revertem publicação",t=>{
 const db=setup(t),id=createProduct(db,product);assert.equal(publish(db,id),"ok");assert.throws(()=>publish(db,id));
 db.exec("CREATE TRIGGER reject_binding BEFORE INSERT ON product_links BEGIN SELECT RAISE(ABORT,'fixture'); END;");assert.throws(()=>publish(db,id,{slug:second}));
 assert.equal(db.prepare("SELECT count(*) n FROM links").get().n,1);assert.equal(getProduct(db,id).offers.length,1);assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
});
test("Alias legado reutiliza ID interno sem duplicar produto",t=>{
 const db=setup(t);publishLegacyLink(db,{slug:"legacyfixture",title:"Legado",price:100,delivery:0,max:1,image:"",bairro:0});
 assert.equal(publish(db,"legacy-legacyfixture"),"ok");assert.equal(getProduct(db,"legacy:legacyfixture").offers.length,2);ensureCatalog(db);assert.equal(db.prepare("SELECT count(*) n FROM products").get().n,1);
});
test("Validação partilhada do editor e servidor",()=>{
 assert.deepEqual(parseCheckoutTerms(terms),{price:99900,delivery:10000,max:2});assert.deepEqual(parseCheckoutTerms({price:"0,01",delivery:"0",max:"99"}),{price:1,delivery:0,max:99});
 for(const t of [{price:"0"},{price:"1.234"},{delivery:"-1"},{delivery:""},{max:"0"},{max:"1.5"},{max:"100"}])assert.equal(parseCheckoutTerms({...terms,...t}),null);
});
