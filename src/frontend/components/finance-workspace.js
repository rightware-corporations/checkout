import { QueuePagination } from "@/frontend/components/queue-pagination";
import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/backend/persistence/sqlite";
import { financeWorkspace } from "@/backend/team/finance-requests.mjs";
import { proposeCash } from "@/backend/team/finance-actions";
import { TeamHeader, proposalLabel } from "./team-shell";
import { Status } from "./foundation-parts";
import { money } from "@/shared/money";
export function FinanceWorkspace({token,principal,result,page}){
  const data=financeWorkspace(db(),token,Date.now(),page),enabled=process.env.ORDERX_ENABLE_COLLECTIONS==="1";
  return <main className="desk ox-v1-team"><TeamHeader role="Financeiro" username={principal.username} title="Declarações de numerário" description="Propostas sujeitas a aprovação. A proposta não confirma cobrança nem altera o saldo financeiro; a conferência é feita pelo proprietário."/>
  {!enabled&&<p className="ox-team-pending">Registo de cobranças desactivado.</p>}{result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Proposta registada. Aguarda aprovação.":"Não foi possível registar a proposta. Actualiza a página."}</p>}
  {data&&<div className="ox-team-layout ox-team-layout-split"><section className="ox-team-panel ox-team-primary"><div className="ox-team-panel-head"><h2>Entregues por conciliar</h2></div>{data.rows.length?data.rows.map(r=><article key={r.ref} className="ox-team-row"><div className="ox-team-row-main"><h3>{r.ref}</h3><p>Esperado: {money(r.expected)} · Declarado: {r.declared===null?"Não registado":money(r.declared)}</p></div>{r.pendingProposal?<p className="ox-team-pending">Proposta pendente.</p>:enabled&&<form className="ox-team-form" action={proposeCash.bind(null,randomUUID(),r.ref,r.revision)}><label>Numerário declarado (MT)<input name="amount" inputMode="decimal" required/></label><label>Motivo<input name="reason" maxLength={240} required/></label><label className="ox-team-confirm"><input type="checkbox" name="confirm" value="yes" required/> Confirmo a declaração proposta</label><button>Propor declaração</button></form>}</article>):<p className="ox-team-empty">Sem encomendas por conciliar.</p>}<QueuePagination data={data.pagination} root="/colaborador"/></section><section className="ox-team-panel"><div className="ox-team-panel-head"><h2>As minhas propostas<span className="ox-team-meta"> · últimas 100</span></h2></div>{data.requests.length?data.requests.map(r=><article key={r.id} className="ox-team-row"><div className="ox-team-row-main"><h3>{r.ref}</h3><p>{money(r.amount)} · {r.reason}</p>{r.decision_reason&&<p className="ox-team-note">{r.decision_reason}</p>}</div><Status value={proposalLabel(r.state)}/></article>):<p className="ox-team-empty">Sem propostas.</p>}</section></div>}
  </main>;
}
