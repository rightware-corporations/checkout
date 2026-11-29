"use server";
import { redirect } from "next/navigation";
import { requireSeller } from "../identity/require-seller";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { enableStockManagement } from "./policy.mjs";
import { transitionReservation } from "./reservations.mjs";

export async function enrollStock(productId,form) {
  await requireSeller();
  let result="disabled";
  if (process.env.ORDERX_ENABLE_STOCK_MANAGEMENT==="1" && field(form,"confirm")==="yes") {
    try { result=enableStockManagement(db(),productId); } catch { result="error"; }
  }
  const id=productId.startsWith("legacy:")?"legacy-"+productId.slice(7):productId;
  redirect("/gestao/produtos/"+encodeURIComponent(id)+"?policy="+result+"#stock");
}
export async function changeCustody(ref,event,operation,revision,form) {
  await requireSeller();
  let result="invalid";
  if (Number.isSafeInteger(revision) && revision>=0 && field(form,"confirm")==="yes") {
    try { result=transitionReservation(db(),ref,event,operation,revision); } catch { result="error"; }
  }
  redirect("/gestao/encomendas/"+encodeURIComponent(ref)+"?custody="+result);
}
