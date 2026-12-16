import { SupportLink } from "@/frontend/components/support-link";
import { Glyph } from "@/frontend/components/orderx-glyph";
import "./vitrine.css";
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
    <header className="sitebar"><a href="/" aria-label="ORDERX"><img src="/brand/positivo.svg" alt="ORDERX"/></a><nav><a href="#percurso">Como funciona</a><a className="pill" href="/entrar">Entrar ↗</a></nav></header>
    <div className="cover"><div className="coverText"><p className="eyebrow">ORDERX / GESTÃO DE ENCOMENDAS</p><h1>Da conversa<br/>à entrega.</h1><p>Transforma o interesse de quem te escreve no WhatsApp numa encomenda com produto, contacto e morada. Acompanha o pedido até chegar ao cliente.</p><a className="pill" href="/entrar">Entrar na ORDERX →</a></div><div className="ox-v1-cover-art ox-v11-cover-photo"><img src="/brand/v11/owner.webp" alt="Ilustração editorial de uma comerciante na sua loja"/><div className="ox-v11-cover-caption"><Glyph name="box" size={24}/><div><strong>Da encomenda à entrega</strong><span>Uma operação, um espaço de trabalho.</span></div></div></div></div>
    <section className="questions" id="percurso"><h2>Como funciona</h2><div className="steps">{steps.map(([t,d],i)=><article key={t}><span className="ox-v11-step-icon"><Glyph name={["box","link","truck"][i]} size={26}/></span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
    <section className="questions"><h2>Antes da primeira venda</h2>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
    <footer><img width="110" src="/brand/positivo.svg" alt="ORDERX"/><SupportLink/><span>Um produto RIGHTWARE</span></footer>
  </main>;
}
