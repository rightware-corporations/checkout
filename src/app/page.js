import { SupportLink } from "@/frontend/components/support-link";
import { Glyph } from "@/frontend/components/orderx-glyph";
import "./vitrine.css";
import { plans } from "@/shared/subscriptions.mjs";
import { demoEnabled } from "@/shared/demo-mode.mjs";
export const metadata={title:"ORDERX — Gestão de encomendas | RIGHTWARE"};

const steps=[
  ["1. Registar o produto","No painel da loja, indica nome, preço em meticais e, se quiseres, uma fotografia."],
  ["2. Publicar o checkout","Define a entrega e a quantidade máxima e copia o link para a conversa com o comprador."],
  ["3. Receber e acompanhar","O comprador envia contacto e morada e recebe uma referência. Na ficha da encomenda actualizas o estado até à entrega."],
];
const faq=[
  ["O comprador precisa de uma conta?","Não. Encomenda directamente pelo link e recebe uma referência depois de enviar os dados de entrega."],
  ["A ORDERX cobra o pagamento?","Não. A ORDERX regista o pedido e o valor em meticais. O pagamento é combinado directamente com a loja."],
  ["Quem tem acesso ao painel?","O proprietário e os colaboradores convidados, cada um com o seu acesso autorizado."],
];

export default function Home(){
  return <main className="site vitrine">
    <header className="sitebar"><a href="/" aria-label="ORDERX"><img src="/brand/positivo.svg" alt="ORDERX"/></a><nav><a href="#percurso">Como funciona</a><a href="#planos">Planos</a><a className="pill" href="/entrar">Entrar ↗</a></nav></header>
    <div className="cover"><div className="coverText"><p className="eyebrow">ORDERX / GESTÃO DE ENCOMENDAS</p><h1>Da conversa<br/>à entrega.</h1><p>Transforma o interesse de quem te escreve no WhatsApp numa encomenda com produto, contacto e morada. Acompanha o pedido até chegar ao cliente.</p><a className="pill" href="/entrar">Entrar na ORDERX →</a><a className="ox-pricing-jump" href="#planos">Ver planos e preços</a></div><div className="ox-v1-cover-art ox-v11-cover-photo"><img src="/brand/v11/owner.webp" alt="Ilustração editorial de uma comerciante na sua loja"/><div className="ox-v11-cover-caption"><Glyph name="box" size={24}/><div><strong>Da encomenda à entrega</strong><span>Uma operação, um espaço de trabalho.</span></div></div></div></div>
    <section className="questions" id="percurso"><h2>Como funciona</h2><div className="steps">{steps.map(([t,d],i)=><article key={t}><span className="ox-v11-step-icon"><Glyph name={["box","link","truck"][i]} size={26}/></span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
    <section className="questions ox-pricing" id="planos" aria-labelledby="pricing-title">
      <p className="eyebrow">SUBSCRIÇÕES MENSAIS</p><h2 id="pricing-title">Escolhe o plano para a tua loja</h2>
      <p>Três opções em meticais. Os pagamentos das subscrições são confirmados manualmente.</p>
      <div className="ox-pricing-grid">{Object.entries(plans).map(([key,p])=><article key={key} className={key==="premium"?"ox-price-card ox-price-featured":"ox-price-card"}>
        <h3>{p.name}</h3><p>{p.intro}</p><div className="ox-price-value"><strong>{p.price}</strong><span> MT/mês</span></div>
        <ul><li>{p.products===Infinity?"Produtos ilimitados":p.products+" produtos activos"}</li><li>{p.orders===Infinity?"Pedidos ilimitados":p.orders.toLocaleString("de-DE")+" pedidos mensais"}</li><li>{p.bump?"Order Bump incluído":"Sem Order Bump"}</li></ul>
        <a className="pill" href={demoEnabled()?"/demo/comercio/catalogo":"/registo?plano="+key}>{demoEnabled()?"Ver demonstração":"Escolher "+p.name}</a>
      </article>)}</div>
      <p className="ox-pricing-note">O Order Bump permite oferecer um produto adicional durante o checkout. O comprador paga directamente à loja.</p>
    </section>
    <section className="questions"><h2>Antes da primeira venda</h2>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
    <footer><img width="110" src="/brand/positivo.svg" alt="ORDERX"/><SupportLink/><span>Um produto RIGHTWARE</span></footer>
  </main>;
}
