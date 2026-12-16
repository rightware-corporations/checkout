export const seedProducts=[{id:"kit",name:"Kit de hidratação",description:"Rotina diária de cuidado facial",price:135000,image:""},{id:"serum",name:"Sérum facial",description:"Cuidado intensivo para a pele",price:89500,image:""},{id:"creme",name:"Creme facial",description:"Hidratação e conforto diário",price:99900,image:""}];
export const seedOffers=[{productId:"kit",slug:"kit-demo",name:"Kit de hidratação",description:"Rotina diária de cuidado facial",price:135000,delivery:10000,max:5,image:"",methods:["entrega","mpesa","emola"]}];
export const methods={entrega:"Pagamento na entrega",mpesa:"M-Pesa",emola:"e-Mola"};
export function readDemo(key,fallback){try{const s=localStorage.getItem("orderx-showcase-v2:"+key);return s?JSON.parse(s):fallback}catch{return fallback}}
export function saveDemo(key,value){try{localStorage.setItem("orderx-showcase-v2:"+key,JSON.stringify(value));return true}catch{return false}}
export function cents(value){const s=String(value).trim();return /^\d{1,7}([.,]\d{1,2})?$/.test(s)?Math.round(Number(s.replace(",","."))*100):NaN}
export function validOffer(o){return o&&(!o.bump||(typeof o.bump.id==="string"&&o.bump.id!==o.productId&&typeof o.bump.name==="string"&&o.bump.name.trim()&&o.bump.name.length<=100&&Number.isSafeInteger(o.bump.price)&&o.bump.price>0&&o.bump.price<=999999999))&&typeof o.name==="string"&&o.name.trim().length>0&&o.name.length<=100&&Number.isSafeInteger(o.price)&&o.price>0&&Number.isSafeInteger(o.delivery)&&o.delivery>=0&&Number.isInteger(o.max)&&o.max>=1&&o.max<=99&&Array.isArray(o.methods)&&o.methods.length>0&&o.methods.every(m=>Object.hasOwn(methods,m))}
export function sharePath(o){const safe={productId:o.productId,bump:o.bump,name:o.name,description:o.description,price:o.price,delivery:o.delivery,max:o.max,methods:o.methods};return "/demo/compra/"+encodeURIComponent(o.slug)+"?oferta="+encodeURIComponent(JSON.stringify(safe))}

import {plans} from "./plans.mjs";
export function currentPlan(){
 const key=readDemo("plan","basic");
 return Object.hasOwn(plans,key)?plans[key]:plans.basic;
}
