import { contacts, movements, orderSummary, activity } from "@/backend/commercial/reports.mjs";
import { money } from "@/shared/money";
import { collectionReport } from "@/backend/commercial/collections.mjs";
import { random } from "@/backend/commercial/core.mjs";
import { Form, Field } from "./common";
const names={correction:"Correcção aprovada",opening:"Saldo inicial",replenishment:"Reposição",sale:"Encomenda",cancellation:"Cancelamento"};
const time=ms=>new Date(ms).toLocaleString("pt-PT",{timeZone:"Africa/Maputo"});
export function StockHistory({db,a}) {
  const rows=movements(db,a);
  return <section className="dc-card"><h2>Histórico de stock</h2>
    <p>Movimentos desde a abertura do histórico. Os saldos anteriores aparecem como saldo inicial.</p>
    <p><a href="/loja/exportar/stock">Exportar stock CSV</a> · <a href="/loja/exportar/movimentos">Exportar movimentos CSV</a></p>
    {!rows.length && <p>Sem movimentos.</p>}
    {rows.map((m,i)=><p key={i}>{m.name} · {names[m.kind]} · {m.delta>0?"+":""}{m.delta} · saldo {m.balance} · {time(m.created)}{m.reason&&" · "+m.reason}</p>)}
  </section>;
}
const cashLabels={pending:"Por declarar",declared:"Por conferir",divergence:"Divergência",settled:"Conciliado"};
export function Cash({db,a}) {
  const {totals,rows}=collectionReport(db,a);
  return <details className="dc-card"><summary>Cobranças e conciliação</summary>
    <p>Numerário de pedidos entregues. Registo manual, sem cobrança automática.</p>
    <p>Esperado: {money(totals.expected)} · Conciliado: {money(totals.settled)} · Por conciliar: {money(totals.expected-totals.settled)} · Divergências: {totals.divergences}</p>
    {!rows.length&&<p>Sem entregas para conciliar.</p>}
    {rows.map(x=><article className="dc-card" key={x.id}>
      <h3>{x.product_name} · {x.id.slice(0,10)}</h3>
      {x.mine===1 && x.status==="declared" && <p>Declaraste este valor. Para uma conferência independente, pede a outra pessoa autorizada que o confira.</p>}
      <p>{money(x.amount)} · {cashLabels[x.status]}</p>
      {x.declared!==null&&<p>Declarado: {money(x.declared)}{x.counted!==null&&" · Conferido: "+money(x.counted)}</p>}
      {x.status!=="settled"&&<Form op="collection" view={a.role==="finance"?"relatorios":"operacoes"}
        values={{id:x.id,operation:random(),revision:x.revision,kind:x.status==="declared"?"check":"declare"}}>
        <Field name="amount" label={x.status==="declared"?"Valor contado (MT)":"Valor declarado (MT)"} inputMode="decimal"/>
        <Field name="reason" label="Motivo ou referência" maxLength={240}/>
        <label><input type="checkbox" required name="confirm" value="yes"/> Confirmo o registo manual.</label>
        <button>{x.status==="declared"?"Conferir numerário":"Declarar numerário"}</button>
      </Form>}
    </article>)}
  </details>;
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
    <Cash db={db} a={a}/>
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
