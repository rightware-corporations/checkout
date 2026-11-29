"use server";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { requireSeller } from "../identity/require-seller";
import { submitOrder } from "./submission.mjs";
import { recordOrderState } from "./history.mjs";
export async function order(slug, submission, form) {
  const result = submitOrder(db(), {
    slug, submission, qty: Number(field(form, "qty")),
    ...Object.fromEntries(["name", "phone", "province", "city", "bairro", "address"].map(key => [key, field(form, key)])),
  });
  if (result.status === "created" || result.status === "replayed") redirect("/recebido?ref=" + result.ref);
  if (result.status === "missing") redirect("/gestao");
  redirect("/c/" + encodeURIComponent(slug) + "?erro=" + (result.status === "conflict" ? "conflito" : result.status === "paused" ? "pausado" : result.status.startsWith("stock_") ? "stock" : "dados"));
}
export async function changeState(form) {
  await requireSeller();
  const state = field(form, "state");
  const ref=field(form,"ref");
  const result=recordOrderState(db(),ref,state);
  if(result==="financial") redirect("/gestao/encomendas/"+encodeURIComponent(ref)+"?custody=financial");
  if(result==="managed") redirect("/gestao/encomendas/"+encodeURIComponent(ref)+"?custody=managed");
  redirect("/gestao/encomendas");
}
