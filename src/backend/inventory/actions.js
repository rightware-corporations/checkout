"use server";
import { redirect } from "next/navigation";
import { requireSeller } from "../identity/require-seller";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { recordMovement } from "./repository.mjs";

export async function saveInventory(productId, revision, operation, form) {
  await requireSeller();
  const raw = field(form, "quantity");
  const quantity = /^-?\d{1,10}$/.test(raw) ? Number(raw) : NaN;
  let status;
  try { status = recordMovement(db(), {productId, revision, operation, quantity, reason:field(form,"reason")}).status; }
  catch { status = "error"; }
  const id = productId.startsWith("legacy:") ? "legacy-" + productId.slice(7) : productId;
  redirect("/gestao/produtos/" + encodeURIComponent(id) + "?stock=" + status + "#stock");
}
