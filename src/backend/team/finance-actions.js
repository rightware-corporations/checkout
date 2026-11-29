"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { parseAmount } from "../finance/repository.mjs";
import { proposeDeclaration,decideDeclaration } from "./finance-requests.mjs";
export async function proposeCash(id,ref,revision,form){
  let result="disabled";
  if(process.env.ORDERX_ENABLE_COLLECTIONS==="1"&&form.get("confirm")==="yes")try{result=proposeDeclaration(db(),{token:(await cookies()).get("orderx_team")?.value,id,ref,revision,amount:parseAmount(form.get("amount")),reason:form.get("reason")});}catch{result="error";}
  redirect("/colaborador?finance="+result);
}
export async function decideCash(id,decision,form){
  let result="disabled";
  if(process.env.ORDERX_ENABLE_COLLECTIONS==="1"&&form.get("confirm")==="yes")try{result=decideDeclaration(db(),{ownerToken:(await cookies()).get("seller")?.value,id,decision,reason:form.get("reason")});}catch{result="error";}
  redirect("/gestao/equipa/financeiro?result="+result);
}
