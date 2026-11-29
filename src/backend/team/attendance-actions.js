"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { actAttendance } from "./attendance.mjs";
export async function updateAttendance(ref,operation,revision,action,form){
  const token=(await cookies()).get("orderx_team")?.value;
  let result="invalid";
  if(form.get("confirm")==="yes")try{result=actAttendance(db(),{token,ref,operation,revision,action});}catch{result="error";}
  redirect("/colaborador?attendance="+result);
}
export async function reopenAttendance(ref,operation,revision,form){
  const token=(await cookies()).get("seller")?.value;
  let result="invalid";
  if(form.get("confirm")==="yes")try{result=actAttendance(db(),{token,owner:true,ref,operation,revision,action:"reopen"});}catch{result="error";}
  redirect("/gestao/equipa/atendimento?result="+result);
}
