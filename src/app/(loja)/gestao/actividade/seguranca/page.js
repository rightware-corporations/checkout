import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { securityFeed } from "@/backend/audit/security.mjs";
import { securityScopes,securityActions } from "@/backend/identity/security-events.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty } from "@/frontend/components/foundation-parts";
import "../../encomendas/fila.css";
export const dynamic="force-dynamic";
const root="/gestao/actividade/seguranca";
const scopes={legacy:"Acesso legado",owner:"Proprietário",team:"Equipa"};
const actions={login_ok:"Entrada autenticada",login_failed:"Tentativa inválida",activation_ok:"Convite activado",activation_failed:"Activação inválida",locked:"Limite atingido",owner_created:"Proprietário configurado",owner_rotated:"Credencial do proprietário rodada; sessões revogadas",invite_created:"Convite criado",member_revoked:"Colaborador revogado",session_revoked:"Sessão encerrada"};
export default async function Page({searchParams}){
  await requireSeller();
  const params=await searchParams,feed=securityFeed(db(),(await cookies()).get("seller")?.value,params);
  const field=k=>typeof params[k]==="string"?params[k]:"";
  const href=page=>root+"?"+new URLSearchParams({...feed.filters,page:String(page)});
  return <Frame active="Actividade"><CommandHeader eyebrow="OPERAÇÃO · SEGURANÇA" title="Histórico de segurança" description="Autenticação e administração de acessos registadas a partir desta versão."/><p><a href="/gestao/actividade">Voltar à actividade operacional</a></p>
    <p>Até 10 000 eventos recentes, em UTC. Não guarda palavras-passe, tokens, códigos de convite ou nomes desconhecidos introduzidos. Regista o início do bloqueio, não cada tentativa já bloqueada. Não é um registo forense imutável.</p>
    <section><form method="get" action={root} className="ox-report-filters"><label>Âmbito<select name="scope" defaultValue={field("scope")}><option value="">Todos</option>{securityScopes.map(k=><option key={k} value={k}>{scopes[k]}</option>)}</select></label><label>Evento<select name="action" defaultValue={field("action")}><option value="">Todos</option>{securityActions.map(k=><option key={k} value={k}>{actions[k]}</option>)}</select></label><button>Filtrar</button><a href={root}>Limpar</a></form></section>
    {!feed?<p role="alert">Acesso indisponível.</p>:feed.error?<p role="alert">Filtros inválidos.</p>:<section><h2>{feed.count} eventos</h2>{feed.rows.length?feed.rows.map(r=><article className="ox-report-order" key={r.id}><div><strong>{actions[r.action]}</strong><small>{scopes[r.scope]}</small></div><div>{r.subject.startsWith("account:")?r.subject.slice(8):r.subject==="unknown"?"Identidade desconhecida":"Acesso legado"}</div><small>{r.created}</small></article>):<Empty title="Sem eventos">Nenhum evento registado para estes filtros.</Empty>}<nav aria-label="Paginação de segurança">{feed.page>1&&<a href={href(feed.page-1)}>Anterior</a>} <span>Página {feed.page} de {feed.pages}</span> {feed.page<feed.pages&&<a href={href(feed.page+1)}>Seguinte</a>}</nav></section>}
  </Frame>;
}
