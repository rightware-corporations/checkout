import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { auditFeed,auditCategories } from "@/backend/audit/repository.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty } from "@/frontend/components/foundation-parts";
import "../encomendas/fila.css";
export const dynamic="force-dynamic";
const root="/gestao/actividade";
const labels={order:"Encomendas",offer:"Checkouts",state:"Estados de encomenda",custody:"Custódia",stock:"Inventário",policy:"Gestão de stock",finance:"Cobranças",approval:"Propostas e decisões",attendance:"Triagem",finance_request:"Propostas financeiras",courier:"Operações de estafeta"};
const actions={
  finance_proposed:"Proposta financeira submetida",finance_approved:"Proposta financeira aprovada",finance_rejected:"Proposta financeira rejeitada",
  courier_assign:"Entrega atribuída",courier_release:"Atribuição retirada",courier_deliver:"Entrega comunicada",courier_return_confirmed:"Retorno comunicado",
  courier_approve:"Comunicação do estafeta aprovada",courier_reject:"Comunicação do estafeta rejeitada",
  received:"Pedido recebido",pause:"Pausa",resume:"Reactivação",edit:"Edição editorial",transition:"Mudança de estado",dispatch:"Expedição",return_confirmed:"Retorno confirmado",deliver:"Entrega confirmada",cancel:"Cancelamento",opening:"Saldo inicial",adjustment:"Movimento de stock",enabled:"Reservas activadas",declared:"Numerário declarado",divergence:"Divergência",settled:"Conferência integral",proposed:"Correcção proposta",approved:"Correcção aprovada",rejected:"Correcção rejeitada",claim:"Triagem assumida",release:"Triagem libertada",reviewed:"Triagem concluída",needs_owner:"Encaminhada ao proprietário",reopen:"Triagem reaberta"};
function actor(value){return value==="seller-session"?"Sessão de vendedor (sem identidade individual registada)":value==="buyer-unidentified"?"Comprador não identificado neste histórico":value==="owner-unattributed"?"Proprietário (sem identidade individual registada)":value;}
function target(row){
  if(row.category==="offer")return "/gestao/checkouts/"+encodeURIComponent(row.target);
  if(["stock","policy","approval"].includes(row.category))return "/gestao/produtos/"+encodeURIComponent(row.target.startsWith("legacy:")?"legacy-"+row.target.slice(7):row.target)+"#stock";
  return "/gestao/encomendas/"+encodeURIComponent(row.target);
}
export default async function Page({searchParams}){
  await requireSeller();
  const params=await searchParams,feed=auditFeed(db(),(await cookies()).get("seller")?.value,params);
  const field=key=>typeof params[key]==="string"?params[key]:"";
  const href=page=>root+"?"+new URLSearchParams({...feed.filters,page:String(page)});
  return <Frame active="Actividade"><CommandHeader eyebrow="OPERAÇÃO · HISTÓRICO" title="Actividade operacional" description="Consulta os factos registados pelos módulos da loja."/>
    <p><a href="/gestao/actividade/seguranca">Histórico de segurança</a></p>
    <p>Histórico parcial dos eventos existentes. Não é uma auditoria forense imutável; não regista todos os acessos, alterações de catálogo, definições ou autenticações. As datas são UTC. Uma operação pode produzir vários factos distintos.</p>
    <section><form method="get" action={root} className="ox-report-filters"><label>Categoria<select name="category" defaultValue={field("category")}><option value="">Todas</option>{auditCategories.map(c=><option key={c} value={c}>{labels[c]}</option>)}</select></label><label>Referência exacta<input name="target" defaultValue={field("target")} maxLength={160}/></label><label>Desde (UTC)<input name="from" type="date" defaultValue={field("from")}/></label><label>Até (UTC)<input name="to" type="date" defaultValue={field("to")}/></label><button>Filtrar</button> <a href={root}>Limpar</a></form></section>
    {!feed?<p role="alert">Acesso indisponível.</p>:feed.error?<p role="alert">Filtros inválidos.</p>:<section><h2>{feed.count} factos registados</h2>{!feed.rows.length?<Empty title="Sem actividade">Não existem eventos para estes filtros.</Empty>:feed.rows.map(r=><article className="ox-report-order" key={r.event_key}><div><strong>{actions[r.action]??r.action}</strong><a href={target(r)}>{r.target}</a><small>{labels[r.category]}</small></div><div><span>{actor(r.actor)}</span><small>{r.created} UTC</small></div><div>{r.detail!==null&&<span>{r.detail}</span>}<small>{r.event_key}</small></div></article>)}<nav aria-label="Paginação de actividade">{feed.page>1&&<a href={href(feed.page-1)}>Anterior</a>} <span>Página {feed.page} de {feed.pages}</span> {feed.page<feed.pages&&<a href={href(feed.page+1)}>Seguinte</a>}</nav></section>}
  </Frame>;
}
