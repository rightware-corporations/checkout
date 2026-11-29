import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Empty, Status } from "@/frontend/components/foundation-parts";
import { managesStock } from "@/backend/inventory/policy.mjs";
import { stockPosition } from "@/backend/inventory/reservations.mjs";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requireSeller();
  const products = db().prepare(`SELECT p.id,p.name,p.state,
    (SELECT m.balance FROM inventory_movements m WHERE m.product_id=p.id ORDER BY m.id DESC LIMIT 1) AS physical
    FROM products p ORDER BY p.name,p.id`).all();
  return <Frame active="Catálogo"><a className="ox-back" href="/gestao/produtos">← Voltar ao catálogo</a>
    <CommandHeader eyebrow="OPERAÇÃO · INVENTÁRIO" title="Stock físico" description="Contagens e movimentos manuais persistentes."/>
    <p className="ox-catalog-note">Os produtos em modo manual não reservam automaticamente. Nos produtos com reservas activas, o disponível exclui unidades reservadas.</p>
    <section>{!products.length?<Empty title="Ainda sem produtos">Cria um produto para registar o saldo inicial.</Empty>:<div className="ox-catalog-offers">{products.map(p=><article key={p.id}><div><strong>{p.name}</strong><p>{p.physical===null?"Saldo não registado":p.physical+" unidades físicas"}</p><Status value={p.state==="active"?"Activo":"Arquivado"}/>{managesStock(db(),p.id)?<p>Reservado: {stockPosition(db(),p.id).reserved} · Disponível: {stockPosition(db(),p.id).available}</p>:<p>Modo manual</p>}</div><a href={"/gestao/produtos/"+encodeURIComponent(p.id.startsWith("legacy:")?"legacy-"+p.id.slice(7):p.id)+"#stock"}>Consultar stock</a></article>)}</div>}</section>
  </Frame>;
}
