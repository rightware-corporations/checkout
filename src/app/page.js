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
    <header className="sitebar"><a href="/" aria-label="ORDERX"><img src="/brand/positivo.svg" alt="ORDERX"/></a><nav><a href="#percurso">Como funciona</a><a className="pill" href="/gestao">Entrar na loja ↗</a></nav></header>
    <div className="cover"><div className="coverText"><p className="eyebrow">ORDERX / GESTÃO DE ENCOMENDAS</p><h1>Da conversa<br/>à entrega.</h1><p>Transforma o interesse de quem te escreve no WhatsApp numa encomenda com produto, contacto e morada. Acompanha o pedido até chegar ao cliente.</p><a className="pill" href="/gestao">Entrar no painel da loja →</a><a className="ox-v1-team-link" href="/colaborador">Área de colaboradores</a><a className="ox-v1-team-link" href="/registo">Pedir adesão</a><a className="ox-v1-team-link" href="/admin/login">Administração</a></div><div className="ox-v1-cover-art" aria-hidden="true"><img src="/brand/commerce-v1.svg" alt=""/></div></div>
    <section className="questions" id="percurso"><h2>Como funciona</h2><div className="steps">{steps.map(([t,d])=><article key={t}><h3>{t}</h3><p>{d}</p></article>)}</div></section>
    <section className="questions"><h2>Antes da primeira venda</h2>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
    <footer><img width="110" src="/brand/positivo.svg" alt="ORDERX"/><span>Um produto RIGHTWARE</span></footer>
  </main>;
}
