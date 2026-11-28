"use client";
import { useState } from "react";
import { money } from "@/shared/money";

import { parseCheckoutTerms } from "@/shared/checkout-terms.mjs";
import { useFormStatus } from "react-dom";
function PublishButton(){const {pending}=useFormStatus();return <button type="submit" disabled={pending}>{pending?"A publicar…":"Publicar link"}</button>;}

export default function CheckoutEditor({action, children}) {
  const [preview, setPreview] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  function review(event) {
    const form = event.currentTarget.form;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const title=String(data.get("title")??"").trim();
    const terms=parseCheckoutTerms({price:data.get("price"),delivery:data.get("delivery"),max:data.get("max")});
    if(!title||!terms){setError("Indica o nome, um preço positivo, entrega válida e quantidade de 1 a 99.");return;}
    setError("");
    setQuantity(1);
    setPreview({title,...terms});
  }
  return <form action={action}>
    <div style={{display:"grid",gap:16}} onChange={() => { setPreview(null); setError(""); }}>{children}</div>
    <button type="button" className="secondary ox-checkout-preview" onClick={review}>Pré-visualizar checkout</button>
    {error && <p role="alert">{error}</p>}
    {preview && <section aria-label="Prévia do checkout">
      <p className="eyebrow">PRÉVIA DO COMPRADOR</p><h2>{preview.title}</h2>
      <p>{money(preview.price)} por unidade</p>
      <label>Quantidade da prévia<select value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>
        {Array.from({length:preview.max},(_,i)=><option key={i+1}>{i+1}</option>)}
      </select></label>
      <p>Entrega fixa · {money(preview.delivery)}</p>
      <strong aria-live="polite">Total {money(preview.price*quantity+preview.delivery)}</strong>
    </section>}
    <PublishButton/>
  </form>;
}
