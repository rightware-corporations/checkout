"use server";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { requireSeller } from "../identity/require-seller";
import { randomBytes } from "node:crypto";
import { publishLegacyLink, publishCatalogLink } from "../catalog/repository.mjs";
import { parseCheckoutTerms } from "../../shared/checkout-terms.mjs";
function terms(form) { return {price:field(form,"price"),delivery:field(form,"delivery"),max:field(form,"max")}; }
export async function publish(form) {
  await requireSeller();
  const title=field(form,"title"), image=field(form,"image"), offer=parseCheckoutTerms(terms(form));
  if (
    !title ||
    title.length > 100 ||
    !offer ||
    (image &&
      (image.length > 1500 ||
        !URL.canParse(image) ||
        new URL(image).protocol !== "https:"))
  )
    redirect("/gestao/publicar?erro=produto");
  const slug = randomBytes(9).toString("hex");
  publishLegacyLink(db(), {slug,title,...offer,image,bairro:form.has("bairro") ? 1 : 0});
  redirect("/gestao/checkouts");
}

export async function publishFromCatalog(productId,revision,form) {
  await requireSeller();
  const slug=randomBytes(9).toString("hex");
  let outcome;
  try { outcome=publishCatalogLink(db(),{productId,revision,slug,terms:terms(form),bairro:form.has("bairro")}); }
  catch { outcome="storage"; }
  if(outcome!=="ok")redirect("/gestao/checkouts/novo?produto="+encodeURIComponent(productId)+"&erro="+outcome);
  redirect("/gestao/checkouts?publicado="+slug);
}
