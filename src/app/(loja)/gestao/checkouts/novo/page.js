import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { getProduct,listProducts } from "@/backend/catalog/repository.mjs";
import { publishFromCatalog } from "@/backend/checkouts/actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,SectionHeading,Empty } from "@/frontend/components/foundation-parts";
import CheckoutEditor from "@/frontend/components/checkout-editor";
import { money } from "@/shared/money";
export const dynamic="force-dynamic";
const errors={invalid:"Verifica o preço, a entrega e a quantidade.",unavailable:"O produto já não está activo.",conflict:"A ficha foi alterada. Revê os dados actuais antes de publicar.",storage:"Não foi possível publicar. Consulta os checkouts antes de tentar novamente."};
export default async function Page({searchParams}){
 await requireSeller();const {produto,erro}=await searchParams;const conn=db();
 const products=listProducts(conn,{state:"active"}).products;
 const selected=typeof produto==="string"?getProduct(conn,produto):null;
 const p=selected?.state==="active"?selected:null;
 return <Frame active="Meus checkouts"><a className="ox-back" href="/gestao/checkouts">← Voltar aos checkouts</a><CommandHeader eyebrow="COMÉRCIO · PUBLICAÇÃO" title="Criar checkout" description="Escolhe uma ficha existente e configura uma oferta independente."/>
 <section><SectionHeading title="1. Seleccionar produto" description="Só produtos activos podem originar novas ofertas."/>
 {products.length?<form method="get" action="/gestao/checkouts/novo"><label>Produto<select name="produto" defaultValue={p?.id||""} required><option value="" disabled>Seleccionar produto</option>{products.map(item=><option key={item.id} value={item.id}>{item.name} · {money(item.price)} · {item.id.slice(-6)}</option>)}</select></label><button type="submit">Utilizar produto</button></form>:<Empty title="Sem produtos activos">Cria ou reactiva uma ficha no catálogo.</Empty>}
 <p><a href="/gestao/produtos/novo">Cadastrar produto</a></p>{typeof produto==="string"&&!p&&<p role="alert">Produto inexistente ou arquivado.</p>}</section>
 {typeof erro==="string"&&Object.hasOwn(errors,erro)&&<p role="alert">{errors[erro]}</p>}
 {p&&<section><SectionHeading title="2. Configurar oferta" description={p.name+" · preço base "+money(p.price)}/><p>Nome e fotografia vêm do catálogo. O preço publicado e a entrega ficam independentes de futuras alterações da ficha.</p>
 <CheckoutEditor key={p.id+":"+p.revision+":"+(erro||"")} action={publishFromCatalog.bind(null,p.id,p.revision)}><input type="hidden" name="title" value={p.name}/><label>Preço por unidade (MT)<input name="price" inputMode="decimal" required defaultValue={(p.price/100).toFixed(2).replace(".",",")}/></label><label>Entrega fixa (MT)<input name="delivery" inputMode="decimal" required defaultValue="0"/></label><label>Quantidade máxima<input name="max" type="number" min="1" max="99" defaultValue="2" required/></label><label className="check"><input name="bairro" type="checkbox" defaultChecked/> Incluir bairro opcional</label></CheckoutEditor></section>}
 </Frame>;
}
