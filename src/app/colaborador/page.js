import { randomUUID } from "node:crypto";
import { stockRequestList } from "@/backend/team/stock-requests.mjs";
import { inventoryFor } from "@/backend/inventory/repository.mjs";
import { proposeStock } from "@/backend/team/stock-actions";
import { cookies } from "next/headers";
import { db } from "@/backend/persistence/sqlite";
import { teamWorkspace } from "@/backend/team/repository.mjs";
import { enterTeam, leaveTeam } from "@/backend/team/actions";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  const token=(await cookies()).get("orderx_team")?.value;
  const {erro,stock}=await searchParams;
  const workspace=teamWorkspace(db(),token);
  if(!workspace)return <main className="access"><aside><a href="/"><img src="/brand/negativo.svg" alt="ORDERX"/></a><h1>Área de colaboradores</h1></aside><section><h2>Entrar</h2>{erro&&<p role="alert">{erro==="limite"?"Demasiadas tentativas. Tenta novamente dentro de alguns minutos.":"Credenciais ou convite inválidos."}</p>}
  <form action={enterTeam.bind(null,"login")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Palavra-passe<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label><button>Entrar</button></form>
  <details><summary>Activar convite</summary><form action={enterTeam.bind(null,"activate")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Código de convite<input name="code" type="password" required minLength={64} maxLength={64}/></label><label>Nova palavra-passe<input name="password" type="password" autoComplete="new-password" required minLength={16} maxLength={256}/></label><button>Activar e entrar</button></form></details><a href="/gestao">Entrada do proprietário</a></section></main>;
  const {principal}=workspace;
  const rows=principal.role==="stock"?workspace.rows.map(row=>({...row,...inventoryFor(db(),row.id)})):workspace.rows;
  const requests=principal.role==="stock"?stockRequestList(db(),token):null;
  return <main className="desk"><h1>{principal.role==="stock"?"Consulta de stock":"Consulta de encomendas"}</h1><p>{principal.username} · {principal.role==="stock"?"Consulta e propostas de correcção":"Acesso apenas de leitura"}</p><form action={leaveTeam}><button>Sair</button></form>{stock&&<p role={stock==="ok"||stock==="replayed"?"status":"alert"}>{stock==="ok"||stock==="replayed"?"Proposta registada. Aguarda aprovação.":"Não foi possível registar a proposta. Actualiza e verifica os dados."}</p>}<section><h2>Até 100 registos</h2>{!rows.length?<p>Sem registos.</p>:rows.map(row=>principal.role==="stock"?<article key={row.id}><h3>{row.name}</h3><p>Físico: {row.physical??"Não registado"} · Reservado: {row.reserved}</p>{row.physical!==null&&<form action={proposeStock.bind(null,randomUUID(),row.id,row.revision)}><label>Correcção em unidades (+ ou −)<input name="delta" type="number" step="1" required/></label><label>Motivo<input name="reason" maxLength={240} required/></label><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo a proposta</label><button>Propor correcção</button></form>}</article>:<article key={row.ref}><h3>{row.ref}</h3><p>{row.title} · {row.qty} un. · {row.state}</p></article>)}</section>{requests&&<section><h2>As minhas propostas</h2>{requests.length?requests.map(r=><article key={r.id}><h3>{r.name} · {r.delta} un.</h3><p>{r.state} · {r.reason}</p>{r.decision_reason&&<p>{r.decision_reason}</p>}</article>):<p>Sem propostas.</p>}</section>}</main>;
}
