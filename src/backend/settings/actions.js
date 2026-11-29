"use server";
import { redirect } from "next/navigation";
import { requireSeller } from "../identity/require-seller";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { saveSettings } from "./repository.mjs";

export async function updateStoreSettings(revision,form){
  await requireSeller();
  let result;
  try {result=saveSettings(db(),{revision,name:field(form,"name"),phone:field(form,"phone"),email:field(form,"email"),notification_filter:field(form,"notification_filter")});}
  catch {result="error";}
  redirect("/gestao/definicoes?result="+result);
}
