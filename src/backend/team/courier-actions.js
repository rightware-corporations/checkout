"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { actCourier } from "./courier.mjs";
export async function reportDelivery(ref,operation,revision,custodyRevision,action,form){
  let result="invalid";
  if(form.get("confirm")==="yes")try{result=actCourier(db(),{token:(await cookies()).get("orderx_team")?.value,ref,operation,revision,custodyRevision,action,reason:form.get("reason"),enabled:process.env.ORDERX_ENABLE_COURIER==="1"});}catch{result="error";}
  redirect("/colaborador?courier="+result);
}
export async function manageDelivery(ref,operation,revision,custodyRevision,action,form){
  let result="invalid";
  if(form.get("confirm")==="yes")try{result=actCourier(db(),{token:(await cookies()).get("seller")?.value,ownerMode:true,ref,operation,revision,custodyRevision,action,assignee:action==="assign"?form.get("assignee"):null,reason:form.get("reason"),enabled:process.env.ORDERX_ENABLE_COURIER==="1"});}catch{result="error";}
  redirect("/gestao/equipa/estafetas?result="+result);
}
