"use server";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { field } from "../forms/field";
import { requireSeller } from "../identity/require-seller";
import { randomBytes } from "node:crypto";
import { publishLegacyLink, publishCatalogLink } from "../catalog/repository.mjs";
import { parseCheckoutTerms } from "../../shared/checkout-terms.mjs";
import { setOfferState, updateOfferEditorial } from "../catalog/offers.mjs";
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

// FULL-C03.B: offer lifecycle and editorial copy. The revision comes from the rendered
// page; a stale form is refused instead of overwriting a concurrent change.
const manage = slug => "/gestao/checkouts/" + encodeURIComponent(slug);
const revisionOf = form => (/^\d{1,9}$/.test(field(form, "revision")) ? Number(field(form, "revision")) : NaN);

export async function changeCheckoutState(slug, form) {
  await requireSeller();
  let outcome;
  if (field(form, "confirm") !== "yes") outcome = "unconfirmed";
  else {
    try { outcome = setOfferState(db(), { slug, revision: revisionOf(form), state: field(form, "state") }); }
    catch { outcome = "storage"; }
  }
  redirect(manage(slug) + "?estado=" + outcome);
}

export async function editCheckout(slug, form) {
  await requireSeller();
  let outcome;
  try {
    outcome = updateOfferEditorial(db(), { slug, revision: revisionOf(form), headline: field(form, "headline"), description: String(form.get("description") ?? "") }).status;
  } catch { outcome = "storage"; }
  redirect(manage(slug) + "?edicao=" + outcome);
}
