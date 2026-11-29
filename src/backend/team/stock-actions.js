"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { requestStockCorrection,decideStockCorrection } from "./stock-requests.mjs";
const field=(form,key)=>typeof form.get(key)==="string"?form.get(key):"";
export async function proposeStock(id,productId,revision,form){
  const token=(await cookies()).get("orderx_team")?.value;
  let result="invalid";
  if(field(form,"confirm")==="yes")try{result=requestStockCorrection(db(),{token,id,productId,revision,delta:Number(field(form,"delta")),reason:field(form,"reason")});}catch{result="error";}
  redirect("/colaborador?stock="+result);
}
export async function reviewStock(id,decision,form){
  const ownerToken=(await cookies()).get("seller")?.value;
  let result="invalid";
  if(field(form,"confirm")==="yes")try{result=decideStockCorrection(db(),{ownerToken,id,decision,reason:field(form,"reason")});}catch{result="error";}
  redirect("/gestao/equipa/correccoes?result="+result);
}
