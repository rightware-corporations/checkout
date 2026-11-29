import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Empty, Status } from "@/frontend/components/foundation-parts";
import { ProductPhoto } from "@/frontend/components/product-photo";
import { money } from "@/shared/money";
export const dynamic="force-dynamic";
import { notFound } from "next/navigation";
import { getProduct } from "@/backend/catalog/repository.mjs";
import { setCatalogState } from "@/backend/catalog/actions";
import { ProductStateForm } from "@/frontend/components/catalog-form";
import { randomUUID } from "node:crypto";
import { inventoryFor, inventoryHistory } from "@/backend/inventory/repository.mjs";
import { saveInventory } from "@/backend/inventory/actions";
const stockMessages={ok:"Movimento guardado.",replayed:"Movimento já registado.",stale:"O saldo mudou. Confere o saldo actual antes de repetir.",bounds:"Movimento fora dos limites de saldo.",invalid:"Indica uma quantidade inteira válida e um motivo.",conflict:"Esta operação já foi utilizada com outros dados.",unavailable:"Produto indisponível para movimentos.",error:"Não foi possível guardar. Confere o histórico antes de repetir."};
export default async function Page({params,searchParams}){
 await requireSeller();const {id}=await params;const p=getProduct(db(),id);if(!p)notFound();
 const stock=inventoryFor(db(),p.id), movements=inventoryHistory(db(),p.id);
 const {stock:result}=await searchParams;
 const message=typeof result==="string"&&Object.hasOwn(stockMessages,result)?stockMessages[result]:null;
 const href="/gestao/produtos/"+(p.id.startsWith("legacy:")?"legacy-"+p.id.slice(7):p.id);
 return <Frame active="Catálogo"><a className="ox-back" href="/gestao/produtos">← Voltar ao catálogo</a><CommandHeader eyebrow="FICHA DO PRODUTO" title={p.name} description="Informação de catálogo e ligações comerciais." action={p.state==="active"&&<a className="pill ox-primary" href={href+"/editar"}>Editar produto</a>}/>
 <section className="ox-product-detail"><ProductPhoto key={p.image} image={p.image} name={p.name}/><div><Status value={p.state==="active"?"Activo":"Arquivado"}/><p className="ox-caption">Preço base</p><strong className="ox-product-price">{money(p.price)}</strong><p className="ox-product-description">{p.description||"Sem descrição."}</p><p className="ox-catalog-note">{stock.physical===null?"Saldo físico não registado":stock.physical+" unidades físicas"}</p></div></section>
 <section id="stock"><SectionHeading title="Stock físico" description="Saldo registado e movimentos manuais." action={<a href="/gestao/stock">Ver inventário</a>}/>
 <p><strong>{stock.physical===null?"Saldo não registado":stock.physical+" unidades"}</strong></p>
 <p className="ox-catalog-note">Não inclui reservas nem baixa automática por encomenda. Regista apenas contagens e movimentos físicos.</p>
 {message&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{message}</p>}
 {p.state==="active"&&<form action={saveInventory.bind(null,p.id,stock.revision,randomUUID())}>
 <label>{stock.revision===0?"Saldo inicial (unidades)":"Variação em unidades (+ entrada, − saída)"}<input name="quantity" type="number" min={stock.revision===0?0:-1000000000} max={1000000000} step={1} required/></label>
 <label>Motivo<input name="reason" required maxLength={240}/></label><button>{stock.revision===0?"Registar saldo inicial":"Registar movimento"}</button></form>}
 <SectionHeading title="Últimos movimentos (até 100)"/>
 {!movements.length?<Empty title="Sem movimentos">O saldo só é conhecido após o primeiro registo.</Empty>:<div className="ox-catalog-offers">{movements.map(m=><article key={m.id}><div><strong>{m.kind==="opening"?"Saldo inicial":m.delta>0?"Entrada":"Saída"} · {m.delta>0?"+":""}{m.delta} un.</strong><p>{m.reason} · {m.created} UTC</p></div><strong>Saldo: {m.balance} un.</strong></article>)}</div>}</section>
 <section><SectionHeading title="Checkouts associados" description="Os preços publicados são independentes do preço base." action={p.state==="active"&&<a className="pill ox-primary" href={"/gestao/checkouts/novo?produto="+encodeURIComponent(p.id)}>Criar checkout</a>}/>
 {!p.offers.length?<Empty title="Sem checkouts associados">Cria um checkout a partir desta ficha, sem voltar a cadastrar o produto.</Empty>:<div className="ox-catalog-offers">{p.offers.map(o=><article key={o.slug}><div><strong>{o.title}</strong><p>{money(o.price)} · Entrega {money(o.delivery)}</p></div><a href={"/c/"+encodeURIComponent(o.slug)}>Abrir checkout</a></article>)}</div>}
 </section><section><SectionHeading title="Estado do catálogo" description="O arquivo nunca elimina a ficha ou os pedidos."/><ProductStateForm product={{state:p.state,revision:p.revision,offerCount:p.offers.length}} action={setCatalogState.bind(null,p.id)}/></section></Frame>;
}
