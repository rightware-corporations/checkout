import {enabled} from "@/backend/commercial/runtime";
import {redirect as goCommercial} from "next/navigation";
import { localStorageUnavailable } from "@/shared/runtime-storage.mjs";
import { LoginPortal } from "@/frontend/components/login-portal";
import { QueuePagination } from "@/frontend/components/queue-pagination";
import { CourierWorkspace } from "@/frontend/components/courier-workspace";
import { FinanceWorkspace } from "@/frontend/components/finance-workspace";
import { randomUUID } from "node:crypto";
import { attendancePage } from "@/backend/team/attendance.mjs";
import { updateAttendance } from "@/backend/team/attendance-actions";
import { stockRequestPage } from "@/backend/team/stock-requests.mjs";
import { proposeStock } from "@/backend/team/stock-actions";
import { cookies } from "next/headers";
import { db } from "@/backend/persistence/sqlite";
import { teamWorkspacePage } from "@/backend/team/repository.mjs";
import { TeamHeader, proposalLabel } from "@/frontend/components/team-shell";
import { Status } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
 if(enabled()){goCommercial("/loja/painel");}

  const token=(await cookies()).get("orderx_team")?.value;
  const {erro,stock,attendance,finance,courier,page,consulta}=await searchParams;
  if(localStorageUnavailable()||!token)return <LoginPortal scope="team" erro={erro}/>;
  const workspace=teamWorkspacePage(db(),token,{page:consulta,includeStockRevision:true});
  if(!workspace)return <LoginPortal scope="team" erro={erro}/>;
  const {principal}=workspace;
  if(principal.role==="estafeta")return <CourierWorkspace token={token} result={courier} page={page}/>;
  if(principal.role==="financeiro")return <FinanceWorkspace token={token} principal={principal} result={finance} page={page}/>;
  const rows=workspace.rows;
  const requestPage=principal.role==="stock"?stockRequestPage(db(),token,{page}):null;
  const requests=requestPage?.rows;
  const triage=principal.role==="atendimento"?attendancePage(db(),token,{page}):null;
  const queue=triage?.rows;
  const labels={open:"Por triar",claimed:"Em triagem",reviewed:"Triagem concluída",needs_owner:"Requer proprietário"};
  return <main className="desk ox-v1-team"><TeamHeader role={principal.role==="stock"?"Stock":"Atendimento"} username={principal.username} title={principal.role==="stock"?"Consulta de stock":"Consulta de encomendas"} description={principal.role==="stock"?"Consulta e propostas de correcção":"Consulta e triagem interna"}/>{stock&&<p role={stock==="ok"||stock==="replayed"?"status":"alert"}>{stock==="ok"||stock==="replayed"?"Proposta registada. Aguarda aprovação.":"Não foi possível registar a proposta. Actualiza e verifica os dados."}</p>}{attendance&&<p role={attendance==="ok"||attendance==="replayed"?"status":"alert"}>{attendance==="ok"||attendance==="replayed"?"Triagem actualizada.":"Não foi possível actualizar a triagem. Actualiza a página."}</p>}<div className="ox-team-layout ox-team-layout-split">{queue&&<section className="ox-team-panel ox-team-primary"><div className="ox-team-panel-head"><h2>Fila de triagem</h2></div><p className="ox-team-note">Verifica a referência, o produto e a quantidade. Não confirma contacto, entrega ou cobrança.</p>{queue.length?queue.map(r=><article key={r.ref} className="ox-team-row"><div className="ox-team-row-main"><h3>{r.ref}</h3><p>{r.title} · {r.qty} un.{r.assignee===principal.username?" · Atribuída a mim":""}</p></div><Status value={labels[r.state]}/><div className="ox-team-actions">{(r.state==="open"?[["claim","Assumir triagem"]]:r.state==="claimed"&&r.assignee===principal.username?[["reviewed","Concluir triagem"],["needs_owner","Sinalizar ao proprietário"],["release","Libertar triagem"]]:[]).map(([action,label],i)=><form key={action} className="ox-team-form ox-team-form-inline" action={updateAttendance.bind(null,r.ref,randomUUID(),r.revision,action)}><label className="ox-team-confirm"><input name="confirm" type="checkbox" value="yes" required/> Confirmo</label><button className={i?"ox-secondary":undefined}>{label}</button></form>)}</div></article>):<p className="ox-team-empty">Sem encomendas para triar.</p>}<QueuePagination data={triage} root="/colaborador" keep={{consulta}}/></section>}<section className="ox-team-panel ox-team-consult"><div className="ox-team-panel-head"><h2>{principal.role==="stock"?"Produtos activos":"Encomendas"}<span className="ox-team-meta"> · 100 por página</span></h2></div>{!rows.length?<p className="ox-team-empty">Sem registos.</p>:rows.map(row=>principal.role==="stock"?<article key={row.id} className="ox-team-row"><div className="ox-team-row-main"><h3>{row.name}</h3><p>Físico: {row.physical??"Não registado"} · Reservado: {row.reserved}</p></div>{row.physical!==null&&<form className="ox-team-form" action={proposeStock.bind(null,randomUUID(),row.id,row.revision)}><label>Correcção em unidades (+ ou −)<input name="delta" type="number" step="1" required/></label><label>Motivo<input name="reason" maxLength={240} required/></label><label className="ox-team-confirm"><input name="confirm" type="checkbox" value="yes" required/> Confirmo a proposta</label><button>Propor correcção</button></form>}</article>:<article key={row.ref} className="ox-team-row ox-team-row-inline"><div className="ox-team-row-main"><h3>{row.ref}</h3><p>{row.title} · {row.qty} un.</p></div><Status value={row.state}/></article>)}<QueuePagination data={workspace.listing} root="/colaborador" param="consulta" keep={{page}} label="Paginação da consulta"/></section>{requests&&<section className="ox-team-panel"><div className="ox-team-panel-head"><h2>As minhas propostas</h2></div>{requests.length?requests.map(r=><article key={r.id} className="ox-team-row"><div className="ox-team-row-main"><h3>{r.name} · {r.delta} un.</h3><p>{r.reason}</p></div><Status value={proposalLabel(r.state)}/>{r.decision_reason&&<p className="ox-team-note">{r.decision_reason}</p>}</article>):<p className="ox-team-empty">Sem propostas.</p>}<QueuePagination data={requestPage} root="/colaborador" keep={{consulta}}/></section>}</div></main>;
}
