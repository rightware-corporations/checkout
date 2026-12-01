import { QueuePagination } from "@/frontend/components/queue-pagination";
import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/backend/persistence/sqlite";
import { courierWorkspacePage } from "@/backend/team/courier.mjs";
import { reportDelivery } from "@/backend/team/courier-actions";
import { TeamHeader } from "./team-shell";
export function CourierWorkspace({token,result,page}){
  const data=courierWorkspacePage(db(),token,{enabled:process.env.ORDERX_ENABLE_COURIER==="1",page}),rows=data?.rows??null;
  return <main className="desk ox-v1-team"><TeamHeader role="Estafeta" title="Entregas atribuídas" description="Consulta apenas as tuas entregas em trânsito. Usa os contactos exclusivamente para entregar a encomenda."/>
    {result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Ocorrência registada. Aguarda confirmação.":"Não foi possível registar a ocorrência."}</p>}
    {rows===null?<p className="ox-team-empty">Área indisponível.</p>:<section className="ox-team-panel ox-team-primary"><p className="ox-team-note">Não registes dados pessoais no motivo.</p>{rows.length?rows.map(r=><article key={r.ref} className="ox-team-row ox-team-delivery"><div className="ox-team-row-main"><h2>{r.ref}</h2><p>{r.title} · {r.qty} un.</p></div><dl className="ox-team-facts"><div><dt>Destinatário</dt><dd>{r.name} · {r.phone}</dd></div><div><dt>Morada</dt><dd>{r.province} · {r.city} · {r.bairro} · {r.address}</dd></div></dl>{r.state==="pending"?<p className="ox-team-pending">Ocorrência aguarda confirmação: {r.outcome==="deliver"?"Entrega":"Retorno"}</p>:<div className="ox-team-actions">{[["deliver","Comunicar entrega"],["return_confirmed","Comunicar retorno à loja"]].map(([action,label],i)=><form key={action} className="ox-team-form" action={reportDelivery.bind(null,r.ref,randomUUID(),r.revision,r.custody_revision,action)}><label>Motivo<input name="reason" required maxLength={240}/></label><label className="ox-team-confirm"><input type="checkbox" name="confirm" value="yes" required/> Confirmo a ocorrência</label><button className={i?"ox-secondary":undefined}>{label}</button></form>)}</div>}</article>):<p className="ox-team-empty">Sem entregas atribuídas.</p>}<QueuePagination data={data} root="/colaborador"/></section>}
  </main>;
}
