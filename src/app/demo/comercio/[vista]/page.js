import { notFound } from "next/navigation";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import { SupportLink } from "@/frontend/components/support-link";
import CommerceDemo from "@/frontend/demo/commerce";
import "@/frontend/components/foundation.css";
import "@/frontend/demo/shop.css";

export const dynamic="force-dynamic";
const pages={painel:"Painel",catalogo:"Produtos",encomendas:"Pedidos",planos:"Planos"};
export default async function Page({params}) {
  const {vista}=await params;
  if(!demoEnabled() || !(Object.hasOwn(pages,vista)||["novo","criar","checkouts"].includes(vista)))notFound();
  return <div className="shop12">
    <header><a href="/demo/comercio/painel"><img src="/brand/positivo.svg" width="122" alt="ORDERX"/></a>
      <span>Amora · Demo</span><a href="/entrar">Sair</a>
    </header>
    <nav aria-label="Loja">{Object.entries(pages).map(([id,title])=>
      <a key={id} href={"/demo/comercio/"+id} aria-current={(Object.hasOwn(pages,vista)?vista:"catalogo")===id?"page":undefined}>{title}</a>)}</nav>
    <main><CommerceDemo view={vista}/></main>
    <footer><SupportLink/><details><summary>Mais opções</summary>
      <a href="/demo/comercio/checkouts">Gerir links</a>
      <a href="/gestao/revisao/amora/gestora">Operações avançadas · dados de exemplo</a>
      <a href="/gestao">Outros espaços de demonstração</a>
    </details></footer>
  </div>;
}
