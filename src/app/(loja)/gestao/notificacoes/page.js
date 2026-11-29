import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { notificationFeed } from "@/backend/notifications/repository.mjs";
import { readNotification } from "@/backend/notifications/actions";
import { storeSettings, notificationFilter } from "@/backend/settings/repository.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Empty, Metrics } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
const custodyLabels={dispatch:"Expedição confirmada",return_confirmed:"Retorno à loja confirmado",deliver:"Entrega confirmada",cancel:"Cancelamento na loja"};
const financeLabels={declared:"Declaração de numerário",divergence:"Divergência de cobrança registada",settled:"Conferência integral registada"};
function description(e){
  if(e.category==="order")return "Nova encomenda recebida";
  if(e.category==="state")return `Estado: ${e.detail} → ${e.event}`;
  if(e.category==="custody")return custodyLabels[e.event]||"Movimento de custódia";
  if(e.category==="finance")return financeLabels[e.event]||"Registo de cobrança";
  return e.event==="opening"?`Saldo inicial: ${e.detail} un.`:`Movimento de stock: ${Number(e.detail)>0?"+":""}${e.detail} un.`;
}
function target(e){
  if(e.category!=="stock")return "/gestao/encomendas/"+encodeURIComponent(e.target)+(e.category==="finance"?"#collection":"");
  const id=e.target.startsWith("legacy:")?"legacy-"+e.target.slice(7):e.target;
  return "/gestao/produtos/"+encodeURIComponent(id)+"#stock";
}
export default async function Page({searchParams}){
  await requireSeller();
  const params=await searchParams;
  const unread=notificationFilter(storeSettings(db()),params.filter)==="unread";
  const page=typeof params.page==="string"?Number(params.page):1;
  const feed=notificationFeed(db(),{unread,page});
  const href=(p)=>"/gestao/notificacoes?filter="+(unread?"unread":"all")+"&page="+p;
  const result=params.result;
  return <Frame active="Notificações"><CommandHeader eyebrow="OPERAÇÃO · ACTIVIDADE" title="Notificações" description="Eventos reais da loja, com histórico de leitura persistente."/>
  <Metrics metrics={[["Total",feed.total,"Eventos registados"],["Por ler",feed.unread,"Partilhado pela sessão de vendedor único"]]}/>
  <section><p><a href="/gestao/notificacoes?filter=all" aria-current={!unread?"page":undefined}>Todas</a> · <a href="/gestao/notificacoes?filter=unread" aria-current={unread?"page":undefined}>Por ler</a></p>
  {result==="ok"||result==="replayed"?<p role="status">Leitura registada.</p>:result?<p role="alert">Não foi possível registar a leitura. Actualiza a página.</p>:null}
  {!feed.rows.length?<Empty title={unread?"Tudo lido":"Sem notificações"}>Os eventos persistidos aparecem nesta área.</Empty>:<div className="ox-catalog-offers">{feed.rows.map(e=><article key={e.event_key}><div><strong>{description(e)}</strong><p>{e.created} UTC · {e.read_at?"Lida":"Por ler"}</p><a href={target(e)}>{e.category==="stock"?"Abrir produto":"Abrir encomenda"}</a></div>{!e.read_at&&<form action={readNotification.bind(null,e.event_key,unread,feed.current)}><button>Marcar como lida</button></form>}</article>)}</div>}
  <p>{feed.count} eventos · Página {feed.current} de {feed.pages}</p><nav aria-label="Paginação de notificações">{feed.current>1&&<a href={href(feed.current-1)}>Anterior</a>}{feed.current<feed.pages&&<a href={href(feed.current+1)}>Seguinte</a>}</nav>
  </section><p className="ox-catalog-note">Consulta os eventos históricos já guardados. Não envia SMS, email ou WhatsApp e não distingue utilizadores dentro da sessão de vendedor único.</p></Frame>;
}
