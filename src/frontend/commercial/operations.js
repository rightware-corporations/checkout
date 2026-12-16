import { contacts, movements, orderSummary, activity } from "@/backend/commercial/reports.mjs";
import { money } from "@/shared/money";
const names={opening:"Saldo inicial",replenishment:"Reposição",sale:"Encomenda",cancellation:"Cancelamento"};
const time=ms=>new Date(ms).toLocaleString("pt-PT",{timeZone:"Africa/Maputo"});
export function StockHistory({db,a}) {
  const rows=movements(db,a);
  return <section className="dc-card"><h2>Histórico de stock</h2>
    <p>Movimentos desde a abertura do histórico. Os saldos anteriores aparecem como saldo inicial.</p>
    <p><a href="/loja/exportar/stock">Exportar stock CSV</a> · <a href="/loja/exportar/movimentos">Exportar movimentos CSV</a></p>
    {!rows.length && <p>Sem movimentos.</p>}
    {rows.map((m,i)=><p key={i}>{m.name} · {names[m.kind]} · {m.delta>0?"+":""}{m.delta} · saldo {m.balance} · {time(m.created)}</p>)}
  </section>;
}
export function Summary({db,a}) {
  const rows=orderSummary(db,a);
  return <section className="dc-card"><h2>Resumo de pedidos</h2>
    <p>Valores de encomendas por estado. Entregue não significa dinheiro conciliado.</p>
    {rows.map(x=><p key={x.state}>{x.state}: {x.n} · {money(x.total)}</p>)}
    {!rows.length && <p>Sem pedidos.</p>}
    <a href="/loja/exportar/pedidos">Exportar pedidos CSV (sem contactos)</a>
  </section>;
}
export function Operations({db,a}) {
  const clients=contacts(db,a), events=activity(db,a);
  return <>
    <Summary db={db} a={a}/>
    <details className="dc-card"><summary>Clientes</summary><p>Contactos dos pedidos da loja. Um número partilhado não comprova a mesma identidade.</p>
      {!clients.length&&<p>Sem contactos.</p>}
      {clients.map((c,i)=><p key={i}>{c.name} · {c.phone} · {c.n} pedido(s){c.shared?" · número partilhado":""}</p>)}
    </details>
    <details className="dc-card"><summary>Inventário e movimentos</summary><StockHistory db={db} a={a}/></details>
    <details className="dc-card"><summary>Actividade</summary>
      {!events.length&&<p>Sem actividade.</p>}
      {events.map((e,i)=><p key={i}>{time(e.created)} · {e.event} · {e.target.slice(0,10)}</p>)}
    </details>
  </>;
}
