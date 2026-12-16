import { plans } from "@/shared/subscriptions.mjs";
import { SupportLink } from "@/frontend/components/support-link";
import { Glyph } from "@/frontend/components/orderx-glyph";
import "./vitrine.css";
import {domainVerificationMetadata} from "@/backend/commercial/meta-domain.mjs";
export const metadata={title:"ORDERX — Gestão de encomendas | RIGHTWARE", ...domainVerificationMetadata()};

const steps=[
  ["1. Registar o produto","No painel da loja, indica nome, preço em meticais e, se quiseres, uma fotografia."],
  ["2. Publicar o checkout","Define o custo da entrega e o stock disponível e copia o link para a conversa com o comprador."],
  ["3. Receber e acompanhar","O comprador envia contacto e morada e recebe uma referência. Na ficha da encomenda actualizas o estado até à entrega."],
];
const faq=[
  ["Como activo a minha loja?","Escolhe um plano e envia o pedido de adesão. Após a aprovação, recebes um código individual para criar a palavra-passe. A venda fica disponível após confirmação do pagamento da subscrição."],
  ["Posso sugerir outro produto no checkout?","Nos planos Premium e Escala, podes escolher um segundo produto da loja. O comprador decide se o adiciona e vê o total actualizado antes de confirmar."],
  ["O comprador precisa de uma conta?","Não. Encomenda directamente pelo link e recebe uma referência depois de enviar os dados de entrega."],
  ["A ORDERX cobra o pagamento?","Não. A ORDERX regista o pedido e o valor em meticais. O pagamento é combinado directamente com a loja."],
  ["Quem tem acesso ao painel?","O proprietário e os colaboradores convidados, cada um com o seu acesso autorizado."],
];

function Pricing(){
 return <section id="planos" className="prices18" aria-labelledby="plans-title">
  <p className="eyebrow">PLANOS MENSAIS</p>
  <h2 id="plans-title">Escolhe o plano da tua loja</h2>
  <div className="plans18">
  {Object.entries(plans).map(([key,p])=><article key={key} className={key==="premium"?"featured18":""}>
   <h3>{p.name}</h3>
   <p className="amount18"><strong>{p.price} MT</strong> / mês</p>
   <p>{p.intro}</p>
   <ul>
    <li>{Number.isFinite(p.products)?"Até "+p.products+" produtos activos":"Produtos activos ilimitados"}</li>
    <li>{Number.isFinite(p.orders)?"Até "+String(p.orders).replace(/(\d)(?=(\d{3})+$)/g,"$1.")+" pedidos por mês":"Pedidos mensais ilimitados"}</li>
    {p.bump&&<li>Oferta adicional no checkout</li>}
   </ul>
   <a className="pill" href={"/registo?plano="+key}>Escolher {p.name}</a>
  </article>)}
  </div>
  <p className="note18">A adesão está sujeita a aprovação. A mensalidade é confirmada manualmente.</p>
 </section>
}
export default function Home(){
  return <main className="site vitrine">
    <header className="sitebar"><a href="/" aria-label="ORDERX"><img src="/brand/positivo.svg" alt="ORDERX"/></a><nav><a href="#percurso">Como funciona</a><a className="toPlans18" href="#planos">Planos</a><a className="pill" href="/entrar">Entrar ↗</a></nav></header>
    <div className="cover"><div className="coverText"><p className="eyebrow">ORDERX / GESTÃO DE ENCOMENDAS</p><h1>Da conversa<br/>à entrega.</h1><p>Transforma o interesse de quem te escreve no WhatsApp numa encomenda com produto, contacto e morada. Acompanha o pedido até chegar ao cliente.</p><a className="pill" href="#planos">Ver planos desde {plans.basic.price} MT/mês →</a></div><div className="ox-v1-cover-art ox-v11-cover-photo"><img src="/brand/v11/owner.webp" alt="Ilustração editorial de uma comerciante na sua loja"/><div className="ox-v11-cover-caption"><Glyph name="box" size={24}/><div><strong>Da encomenda à entrega</strong><span>Uma operação, um espaço de trabalho.</span></div></div></div></div>
    <Pricing/>
    <section className="questions" id="percurso"><h2>Como funciona</h2><div className="steps">{steps.map(([t,d],i)=><article key={t}><span className="ox-v11-step-icon"><Glyph name={["box","link","truck"][i]} size={26}/></span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
    <section className="questions"><h2>Antes da primeira venda</h2>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
    <footer><img width="110" src="/brand/positivo.svg" alt="ORDERX"/><SupportLink/><span>Um produto RIGHTWARE</span></footer>
  </main>;
}
