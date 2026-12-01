import { proposalLabel } from "@/frontend/components/team-shell";
import { QueuePagination } from "@/frontend/components/queue-pagination";
import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { financeRequestPage } from "@/backend/team/finance-requests.mjs";
import { decideCash } from "@/backend/team/finance-actions";
import { financeDecisionMessage } from "@/backend/team/finance-response.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty,SectionHeading } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  await requireSeller();
  const {result,page}=await searchParams;
  const data=financeRequestPage(db(),(await cookies()).get("seller")?.value,{page}),rows=data?.rows??null,enabled=process.env.ORDERX_ENABLE_COLLECTIONS==="1";
  return <Frame active="Equipa"><CommandHeader eyebrow="OPERAÇÃO · FINANCEIRO" title="Propostas de numerário" description="Aprovação regista apenas a declaração. A conferência integral continua separada."/><p><a href="/gestao/equipa">Voltar à equipa</a></p>
  {!enabled&&<p>Registo de cobranças desactivado.</p>}{result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{financeDecisionMessage(result)}</p>}
  {rows===null?<p>Disponível apenas ao proprietário individual.</p>:<section><SectionHeading title="Propostas" description="Pendentes primeiro."/>{rows.length?rows.map(r=><article key={r.id}><h3><a href={"/gestao/encomendas/"+encodeURIComponent(r.ref)+"#collection"}>{r.ref}</a></h3><p>{r.username} · {money(r.amount)} · {proposalLabel(r.state)}</p><p>{r.reason}</p>{r.decision_reason&&<p>{r.decision_reason}</p>}{enabled&&r.state==="pending"&&<div className="ox-decision-forms">{["approve","reject"].map(d=><form key={d} action={decideCash.bind(null,r.id,d)}><label>Motivo da decisão<input name="reason" maxLength={240} required/></label><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo</label><button className={d==="approve"?undefined:"ox-secondary"}>{d==="approve"?"Aprovar declaração":"Rejeitar proposta"}</button></form>)}</div>}</article>):<Empty title="Sem propostas">As declarações propostas aparecem aqui.</Empty>}<QueuePagination data={data} root="/gestao/equipa/financeiro"/></section>}</Frame>;
}
