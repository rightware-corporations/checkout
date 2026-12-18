"use client";
import { useState } from "react";
import { money } from "@/shared/money";
import MetaConsent from "./meta-consent";
export default function Checkout({ item, code, pixel, mock=false }) {
  const [qty, setQty] = useState(1),
    [extra, setExtra] = useState(false);
  const [consent,setConsent]=useState(false),[started,setStarted]=useState(false);
  const p = item,
    b = p.bump;
  return (
    <div><form className="dc-card" action="/operar" method="post" onFocus={()=>setStarted(true)}>
      <input type="hidden" name="metaConsent" value={consent?"yes":"no"}/>
      <input type="hidden" name="metaPixel" value={consent?pixel||"":""}/>
      <input type="hidden" name="op" value="buy" />
      <input type="hidden" name="id" value={p.id} />
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="revision" value={p.revision} />
      <label>
        Quantidade
        <select
          name="qty"
          value={qty}
          onChange={(e) => setQty(+e.target.value)}
        >
          {Array.from({ length: Math.min(p.stock, 99) }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
      </label>
      {b && (
        <>
          <input type="hidden" name="extraRevision" value={b.revision} />
          <label className="check optional18">
            <input
              type="checkbox"
              name="extra"
              value={b.id}
              checked={extra}
              onChange={(e) => setExtra(e.target.checked)}
            />
            <span><strong>Oferta adicional</strong><br/>Adicionar 1 × {b.name} por {money(b.price)}{b.prior_price!=null&&b.prior_price>b.price&&<> · <del>{money(b.prior_price)}</del> · Poupa {money(b.prior_price-b.price)}</>}</span>
          </label>
        </>
      )}
      <h2>Entrega</h2>
      {[
        ["name", "Nome"],
        ["phone", "Telefone"],
        ["province", "Província"],
        ["city", "Cidade ou distrito"],
        ["street", "Morada"],
      ].map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            required
            type={key === "phone" ? "tel" : "text"}
            name={key}
            maxLength={key === "street" ? 250 : 100}
          />
        </label>
      ))}
      <section aria-label="Resumo do pedido">
        <h2>Resumo do pedido</h2>
        <p>
          {qty} × {p.name} · {money(qty * p.price)}
        </p>
        {extra && b && (
          <p>
            1 × {b.name} · {money(b.price)}
          </p>
        )}
        <p>Entrega · {money(p.delivery)} · Pagamento na entrega</p>
      </section>
      <strong aria-live="polite" className="total">
        Total {money(qty * p.price + p.delivery + (extra ? b.price : 0))}
      </strong>
      <button>Confirmar pedido</button>
    </form><MetaConsent pixel={pixel} mock={mock} onConsent={setConsent} started={started}/></div>
  );
}
