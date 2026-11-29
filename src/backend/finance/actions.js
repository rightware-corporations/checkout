"use server";
import { redirect } from "next/navigation";
import { requireSeller } from "../identity/require-seller";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { parseAmount, recordCollection } from "./repository.mjs";

export async function saveCollection(ref,kind,revision,operation,form) {
  await requireSeller();
  let result="disabled";
  if(process.env.ORDERX_ENABLE_COLLECTIONS==="1") {
    result="invalid";
    if(field(form,"confirm")==="yes") {
      try { result=recordCollection(db(),{ref,kind,revision,operation,amount:parseAmount(field(form,"amount")),reason:field(form,"reason")}); }
      catch { result="error"; }
    }
  }
  redirect("/gestao/encomendas/"+encodeURIComponent(ref)+"?collection="+result+"#collection");
}
