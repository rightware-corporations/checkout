import { QueuePagination } from "@/frontend/components/queue-pagination";
import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/backend/persistence/sqlite";
import { financeWorkspace } from "@/backend/team/finance-requests.mjs";
import { proposeCash } from "@/backend/team/finance-actions";
import { leaveTeam } from "@/backend/team/actions";
import { money } from "@/shared/money";
export function FinanceWorkspace({token,principal,result,page}){
  const data=financeWorkspace(db(),token,Date.now(),page),enabled=process.env.ORDERX_ENABLE_COLLECTIONS==="1";
  return <main className="desk ox-v1-team"><header className="ox-v1-team-brand"><img src="/brand/negativo.svg" alt="ORDERX"/><span>Financeiro</span></header><h1>Declarações de numerário</h1><p>{principal.username} · Propostas sujeitas a aprovação</p><form action={leaveTeam}><button>Sair</button></form>
  {!enabled&&<p>Registo de cobranças desactivado.</p>}{result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Proposta registada. Aguarda aprovação.":"Não foi possível registar a proposta. Actualiza a página."}</p>}
  {data&&<><section><h2>Entregues por conciliar</h2>{data.rows.length?data.rows.map(r=><article key={r.ref}><h3>{r.ref}</h3><p>Esperado: {money(r.expected)} · Declarado: {r.declared===null?"Não registado":money(r.declared)}</p>{r.pendingProposal?<p>Proposta pendente.</p>:enabled&&<form action={proposeCash.bind(null,randomUUID(),r.ref,r.revision)}><label>Numerário declarado (MT)<input name="amount" inputMode="decimal" required/></label><label>Motivo<input name="reason" maxLength={240} required/></label><label><input type="checkbox" name="confirm" value="yes" required/> Confirmo a declaração proposta</label><button>Propor declaração</button></form>}</article>):<p>Sem encomendas por conciliar.</p>}<QueuePagination data={data.pagination} root="/colaborador"/></section><section><h2>As minhas propostas · últimas 100</h2>{data.requests.map(r=><article key={r.id}><h3>{r.ref}</h3><p>{money(r.amount)} · {r.state}</p><p>{r.reason}</p>{r.decision_reason&&<p>{r.decision_reason}</p>}</article>)}</section></>}
  <p>A proposta não confirma cobrança nem altera o saldo financeiro. A conferência é feita pelo proprietário.</p></main>;
}
