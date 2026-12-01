import { proposalLabel } from "@/frontend/components/team-shell";
import { QueuePagination } from "@/frontend/components/queue-pagination";
import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { stockRequestPage } from "@/backend/team/stock-requests.mjs";
import { reviewStock } from "@/backend/team/stock-actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty,SectionHeading } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
const messages={ok:"Decisão guardada.",replayed:"Decisão já registada.",stale:"Saldo alterado. Rejeita e solicita nova proposta.",reserved:"Movimento inferior ao reservado.",bounds:"Saldo fora dos limites.",inactive:"Colaborador revogado. Rejeita a proposta.",unavailable:"Produto indisponível."};
export default async function Page({searchParams}){
  await requireSeller();
  const {result,page}=await searchParams;
  const data=stockRequestPage(db(),(await cookies()).get("seller")?.value,{owner:true,page}),rows=data?.rows??null;
  return <Frame active="Equipa"><CommandHeader eyebrow="OPERAÇÃO · STOCK" title="Propostas de correcção" description="Aprova ou rejeita propostas. Apenas a aprovação válida altera o inventário."/><p><a href="/gestao/equipa">Voltar à equipa</a></p>
  {result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{typeof result==="string"&&Object.hasOwn(messages,result)?messages[result]:"Não foi possível guardar a decisão."}</p>}
  {rows===null?<p>Disponível apenas ao proprietário individual.</p>:<section><SectionHeading title="Propostas" description="Pendentes primeiro."/>{!rows.length?<Empty title="Sem propostas">As propostas dos colaboradores de stock aparecem aqui.</Empty>:rows.map(r=><article key={r.id}><h3>{r.name} · {r.delta>0?"+":""}{r.delta} un.</h3><p>{r.username} · {proposalLabel(r.state)} · Revisão {r.revision}</p><p>{r.reason}</p>{r.decision_reason&&<p>Decisão: {r.decision_reason}</p>}{r.state==="pending"&&<div className="ox-decision-forms">{["approve","reject"].map(d=><form key={d} action={reviewStock.bind(null,r.id,d)}><label>Motivo da decisão<input name="reason" maxLength={240} required/></label><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo a decisão</label><button className={d==="approve"?undefined:"ox-secondary"}>{d==="approve"?"Aprovar movimento":"Rejeitar proposta"}</button></form>)}</div>}</article>)}<QueuePagination data={data} root="/gestao/equipa/correccoes"/></section>}</Frame>;
}
