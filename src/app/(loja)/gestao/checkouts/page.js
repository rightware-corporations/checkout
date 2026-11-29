import { requireSeller } from "@/backend/identity/require-seller";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,SectionHeading,Empty,Status } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
import { db } from "@/backend/persistence/sqlite";
import { money } from "@/shared/money";
import Copy from "@/frontend/components/copy-link";
export default async function Page({searchParams}){
 await requireSeller();const {publicado}=await searchParams;
 const links=db().prepare("SELECT l.*,p.product_id,COALESCE(o.state,'published') AS state FROM links l LEFT JOIN product_links p USING(slug) LEFT JOIN offer_settings o USING(slug) ORDER BY l.rowid DESC").all();
 return <Frame active="Meus checkouts"><CommandHeader eyebrow="COMÉRCIO · DISTRIBUIÇÃO" title="Meus checkouts" description="Links de venda publicados com os respectivos preços e condições." action={<a className="pill ox-primary" href="/gestao/checkouts/novo">Criar checkout</a>}/>
 <section><SectionHeading title="Links de venda" description={links.length+(links.length===1?" checkout":" checkouts")}/>
 {!links.length&&<Empty title="Sem checkouts">Cria uma oferta a partir de um produto activo.</Empty>}
 {links.map(l=><article key={l.slug} data-checkout={l.slug}><div><strong>{l.title}</strong> <Status value={l.state==="paused"?"Pausado":"Publicado"}/>{publicado===l.slug&&<p role="status">Link publicado com sucesso.</p>}<p>{money(l.price)} por unidade · Entrega {money(l.delivery)} · Até {l.max_qty} unidades</p>{l.product_id&&<p><a href={"/gestao/produtos/"+(l.product_id.startsWith("legacy:")?"legacy-"+l.product_id.slice(7):l.product_id)}>Ficha do produto</a></p>}</div><a href={"/gestao/checkouts/"+l.slug}>Gerir checkout</a>{" "}<a href={"/c/"+l.slug}>Abrir checkout</a>{" "}<Copy path={"/c/"+l.slug}/></article>)}
 </section><a className="pill" href="/gestao/publicar">Publicar produto ↗</a></Frame>;
}
