import test from "node:test";
import assert from "node:assert/strict";
import {plans,month,reason,canOrder,totalFor} from "../src/frontend/demo/plans.mjs";
import {sharePath,validOffer,seedOffers} from "../src/frontend/demo/model.mjs";
for(const [id,products,orders] of [["basic",2,60],["premium",12,10000],["scale",20,10001]]){
 const plan=plans[id];
 test(id+" products",()=>{
   const offers=Array.from({length:products},(_,i)=>({productId:String(i)}));
   assert.equal(reason(plan,[...offers,offers[0],{paused:true,productId:"extra"}]),"");
   assert.equal(Boolean(reason(plan,[...offers,{productId:"extra"}])),id!=="scale");
 });
 test(id+" orders",()=>{
   const rows=Array(orders-1).fill({month:"2026-12"});
   assert.ok(canOrder(plan,rows,"2026-12"));
   rows.push({month:"2026-12"});
   assert.equal(canOrder(plan,rows,"2026-12"),id==="scale");
   assert.ok(canOrder(plan,rows,"2027-01"));
 });
}
test("Maputo",()=>assert.equal(month(new Date("2026-12-31T22:00Z")),"2027-01"));
test("bump",()=>{
 const offer={...seedOffers[0],bump:{id:"serum",name:"Serum",price:89500}};
 assert.ok(reason(plans.basic,[offer]));
 assert.equal(reason(plans.premium,[offer]),"");
 assert.equal(totalFor(offer,2,false),280000);
 assert.equal(totalFor(offer,2,true),369500);
 assert.ok(validOffer(JSON.parse(new URL(sharePath(offer),"https://example.org").searchParams.get("oferta"))));
 assert.ok(!validOffer({...offer,bump:{...offer.bump,price:-1}}));
});
