import { cookies } from "next/headers";
import { db } from "@/backend/persistence/sqlite";
import { teamWorkspace } from "@/backend/team/repository.mjs";
import { enterTeam, leaveTeam } from "@/backend/team/actions";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  const workspace=teamWorkspace(db(),(await cookies()).get("orderx_team")?.value),{erro}=await searchParams;
  if(!workspace)return <main className="access"><aside><a href="/"><img src="/brand/negativo.svg" alt="ORDERX"/></a><h1>Área de colaboradores</h1></aside><section><h2>Entrar</h2>{erro&&<p role="alert">{erro==="limite"?"Demasiadas tentativas. Tenta novamente dentro de alguns minutos.":"Credenciais ou convite inválidos."}</p>}
  <form action={enterTeam.bind(null,"login")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Palavra-passe<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label><button>Entrar</button></form>
  <details><summary>Activar convite</summary><form action={enterTeam.bind(null,"activate")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Código de convite<input name="code" type="password" required minLength={64} maxLength={64}/></label><label>Nova palavra-passe<input name="password" type="password" autoComplete="new-password" required minLength={16} maxLength={256}/></label><button>Activar e entrar</button></form></details><a href="/gestao">Entrada do proprietário</a></section></main>;
  const {principal,rows}=workspace;
  return <main className="desk"><h1>{principal.role==="stock"?"Consulta de stock":"Consulta de encomendas"}</h1><p>{principal.username} · Acesso apenas de leitura</p><form action={leaveTeam}><button>Sair</button></form><section><h2>Até 100 registos</h2>{!rows.length?<p>Sem registos.</p>:rows.map(row=>principal.role==="stock"?<article key={row.id}><h3>{row.name}</h3><p>Físico: {row.physical??"Não registado"} · Reservado: {row.reserved}</p></article>:<article key={row.ref}><h3>{row.ref}</h3><p>{row.title} · {row.qty} un. · {row.state}</p></article>)}</section></main>;
}
