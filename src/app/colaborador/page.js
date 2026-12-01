import { QueuePagination } from "@/frontend/components/queue-pagination";
import { publicLoginError } from "@/backend/identity/login-response.mjs";
import { CourierWorkspace } from "@/frontend/components/courier-workspace";
import { FinanceWorkspace } from "@/frontend/components/finance-workspace";
import { randomUUID } from "node:crypto";
import { attendancePage } from "@/backend/team/attendance.mjs";
import { updateAttendance } from "@/backend/team/attendance-actions";
import { stockRequestPage } from "@/backend/team/stock-requests.mjs";
import { inventoryFor } from "@/backend/inventory/repository.mjs";
import { proposeStock } from "@/backend/team/stock-actions";
import { cookies } from "next/headers";
import { db } from "@/backend/persistence/sqlite";
import { teamWorkspacePage } from "@/backend/team/repository.mjs";
import { enterTeam, leaveTeam } from "@/backend/team/actions";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  const token=(await cookies()).get("orderx_team")?.value;
  const {erro,stock,attendance,finance,courier,page,consulta}=await searchParams;
  const workspace=teamWorkspacePage(db(),token,{page:consulta});
  if(!workspace)return <main className="access ox-v1-access"><aside><a href="/"><img src="/brand/negativo.svg" alt="ORDERX"/></a><h1>Área de colaboradores</h1></aside><section><h2>Entrar</h2>{erro&&<p role="alert">{publicLoginError}</p>}
  <nav className="ox-v1-access-tabs" aria-label="Tipo de acesso"><a href="/gestao">Proprietário</a><a href="/colaborador" aria-current="page">Colaborador</a></nav><form action={enterTeam.bind(null,"login")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Palavra-passe<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label><button>Entrar</button></form>
  <details><summary>Activar convite</summary><form action={enterTeam.bind(null,"activate")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Código de convite<input name="code" type="password" required minLength={64} maxLength={64}/></label><label>Nova palavra-passe<input name="password" type="password" autoComplete="new-password" required minLength={16} maxLength={256}/></label><button>Activar e entrar</button></form></details><a href="/gestao">Entrada do proprietário</a></section></main>;
  const {principal}=workspace;
  if(principal.role==="estafeta")return <CourierWorkspace token={token} result={courier} page={page}/>;
  if(principal.role==="financeiro")return <FinanceWorkspace token={token} principal={principal} result={finance} page={page}/>;
  const rows=principal.role==="stock"?workspace.rows.map(row=>({...row,...inventoryFor(db(),row.id)})):workspace.rows;
  const requestPage=principal.role==="stock"?stockRequestPage(db(),token,{page}):null;
  const requests=requestPage?.rows;
  const triage=principal.role==="atendimento"?attendancePage(db(),token,{page}):null;
  const queue=triage?.rows;
  const labels={open:"Por triar",claimed:"Em triagem",reviewed:"Triagem concluída",needs_owner:"Requer proprietário"};
  return <main className="desk ox-v1-team"><header className="ox-v1-team-brand"><img src="/brand/negativo.svg" alt="ORDERX"/><span>{principal.role==="stock"?"Stock":"Atendimento"}</span></header><h1>{principal.role==="stock"?"Consulta de stock":"Consulta de encomendas"}</h1><p>{principal.username} · {principal.role==="stock"?"Consulta e propostas de correcção":"Consulta e triagem interna"}</p><form action={leaveTeam}><button>Sair</button></form>{stock&&<p role={stock==="ok"||stock==="replayed"?"status":"alert"}>{stock==="ok"||stock==="replayed"?"Proposta registada. Aguarda aprovação.":"Não foi possível registar a proposta. Actualiza e verifica os dados."}</p>}{attendance&&<p role={attendance==="ok"||attendance==="replayed"?"status":"alert"}>{attendance==="ok"||attendance==="replayed"?"Triagem actualizada.":"Não foi possível actualizar a triagem. Actualiza a página."}</p>}<section><h2>{principal.role==="stock"?"Produtos activos":"Encomendas"} · 100 por página</h2>{!rows.length?<p>Sem registos.</p>:rows.map(row=>principal.role==="stock"?<article key={row.id}><h3>{row.name}</h3><p>Físico: {row.physical??"Não registado"} · Reservado: {row.reserved}</p>{row.physical!==null&&<form action={proposeStock.bind(null,randomUUID(),row.id,row.revision)}><label>Correcção em unidades (+ ou −)<input name="delta" type="number" step="1" required/></label><label>Motivo<input name="reason" maxLength={240} required/></label><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo a proposta</label><button>Propor correcção</button></form>}</article>:<article key={row.ref}><h3>{row.ref}</h3><p>{row.title} · {row.qty} un. · {row.state}</p></article>)}<QueuePagination data={workspace.listing} root="/colaborador" param="consulta" keep={{page}} label="Paginação da consulta"/></section>{queue&&<section><h2>Fila de triagem</h2><p>Verifica a referência, o produto e a quantidade. Não confirma contacto, entrega ou cobrança.</p>{queue.length?queue.map(r=><article key={r.ref}><h3>{r.ref}</h3><p>{r.title} · {r.qty} un. · {labels[r.state]}{r.assignee===principal.username?" · Atribuída a mim":""}</p>{(r.state==="open"?[["claim","Assumir triagem"]]:r.state==="claimed"&&r.assignee===principal.username?[["reviewed","Concluir triagem"],["needs_owner","Sinalizar ao proprietário"],["release","Libertar triagem"]]:[]).map(([action,label])=><form key={action} action={updateAttendance.bind(null,r.ref,randomUUID(),r.revision,action)}><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo</label><button>{label}</button></form>)}</article>):<p>Sem encomendas para triar.</p>}<QueuePagination data={triage} root="/colaborador" keep={{consulta}}/></section>}{requests&&<section><h2>As minhas propostas</h2>{requests.length?requests.map(r=><article key={r.id}><h3>{r.name} · {r.delta} un.</h3><p>{r.state} · {r.reason}</p>{r.decision_reason&&<p>{r.decision_reason}</p>}</article>):<p>Sem propostas.</p>}<QueuePagination data={requestPage} root="/colaborador" keep={{consulta}}/></section>}</main>;
}
