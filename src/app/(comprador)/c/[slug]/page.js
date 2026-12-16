import {enabled} from "@/backend/commercial/runtime";
import {store} from "@/backend/commercial/runtime";
import {offer,random} from "@/backend/commercial/core.mjs";
import {Shell} from "@/frontend/commercial/common";
import Checkout from "@/frontend/commercial/checkout";
import {publicPixel,pixelLabMock} from "@/backend/commercial/meta.mjs";
import MetaConsent from "@/frontend/commercial/meta-consent";
import { validProductImage } from "@/shared/product-image.mjs";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { db } from "@/backend/persistence/sqlite";
import { money } from "@/shared/money";
import { order } from "@/backend/orders/actions";
import { ProductPhoto } from "@/frontend/components/product-photo";
import Quantity from "@/frontend/components/quantity";
import { offerFor } from "@/backend/catalog/offers.mjs";
import { SubmitSplash } from "@/frontend/components/pending-splash";
import "../../comprador.css";
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }) {
 if(enabled()){
 const product=offer(store(),(await params).slug);
 if(!product)notFound();
 const {id,name,price,stock,delivery,revision,bump}=product;
 return <Shell publicSale title={product.storeName}><div className="dc-split">
 <article className="dc-card"><ProductPhoto image={product.image} name={name}/><h2>{product.headline||name}</h2>{product.headline&&<p>{name}</p>}<p>{product.checkout_description||product.description}</p>{product.prior_price!=null&&<p><del>{money(product.prior_price)}</del> · Poupa {money(product.prior_price-price)}</p>}<strong>{money(price)}</strong>{product.whatsapp&&<p><a href={"https://wa.me/258"+product.whatsapp} rel="noreferrer noopener">Contactar loja pelo WhatsApp</a></p>}</article>
 <Checkout item={{id,price,delivery,revision,stock,bump}} code={random()}/></div><MetaConsent pixel={publicPixel(store(),product.shop,process.env,product.id)} mock={pixelLabMock()}/></Shell>;
}

  const { slug } = await params,
    { erro } = await searchParams;
  const l = offerFor(db(), slug);
  if (!l) notFound();
  const brand = <a className="brand" href="/"><img src="/brand/positivo.svg" alt="ORDERX"/></a>;
  const header = <>
      {l.image && <ProductPhoto key={l.image} image={validProductImage(l.image) ? l.image : ""} name={l.title} />}
      <h1>{l.headline || l.title}</h1>
      {l.headline && <p className="product-name">{l.title}</p>}</>;
  if (l.state === "paused") return (
    <main className="narrow ox-v1-checkout">{brand}{header}
      <section role="status" aria-live="polite">
        <h2>Checkout temporariamente pausado</h2>
        {erro === "pausado" && <p role="alert">A loja pausou este checkout antes de a encomenda ser registada. Nenhum pedido foi criado.</p>}
        <p>Esta oferta não está a aceitar novas encomendas neste momento. Contacta a loja para confirmar quando volta a estar disponível.</p>
        <p>Se já fizeste uma encomenda, a referência recebida continua válida.</p>
      </section>
    </main>
  );
  return (
    <main className="narrow ox-v1-checkout ox-v11-buyer">{brand}<div className="ox-v11-buyer-product">{header}
      <p className="price">{money(l.price)} por unidade</p>
      {l.description && <p className="offer-description" style={{ whiteSpace: "pre-line" }}>{l.description}</p>}
      </div><section className="ox-v11-buyer-form">
        <form action={order.bind(null, slug, randomUUID())}>
          <Quantity price={l.price} delivery={l.delivery} max={l.max_qty} />
          <h2>Dados de entrega</h2>
          {[
            ["Nome completo", "name", "name"],
            ["Telefone", "phone", "tel"],
            ["Província", "province", "address-level1"],
            ["Cidade ou distrito", "city", "address-level2"],
            ...(l.bairro ? [["Bairro (opcional)", "bairro", "off"]] : []),
            ["Endereço de entrega", "address", "street-address"],
          ].map(([label, key, auto]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                autoComplete={auto}
                type={key === "phone" ? "tel" : "text"}
                maxLength={key === "bairro" ? 120 : 240}
                required={key !== "bairro"}
              />
            </label>
          ))}
          {erro && (
            <p role="alert">
              {erro === "conflito"
                ? "Esta tentativa já foi utilizada com outros dados. Confirme com o vendedor se o pedido anterior foi recebido antes de enviar novamente."
                : erro === "pausado" ? "Este checkout foi pausado pela loja e não aceitou a encomenda. Nenhum pedido foi registado."
                : erro === "stock" ? "A quantidade pedida já não está disponível. Confirme a disponibilidade com a loja."
                : "Verifique a morada, a quantidade e o telefone de Moçambique."}
            </p>
          )}
          <button>Encomendar agora</button>
          <SubmitSplash label="A registar a encomenda"/>
        </form>
      </section>
    </main>
  );
}
