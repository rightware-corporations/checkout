import { redirect } from "next/navigation";
import { principal, store } from "@/backend/commercial/runtime";
import { all, usage, roles } from "@/backend/commercial/core.mjs";
import { platformAdmin } from "@/backend/commercial/admin-view.mjs";
import { money } from "@/shared/money";
import { plans } from "@/shared/subscriptions.mjs";
import { Shell, Form, Field, Plan } from "./common";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import "./admin.css";
const status={pending:"Pendente",approved:"A activar",active:"Activada",rejected:"Rejeitada"};
export const date=ms=>ms?new Date(ms).toLocaleDateString("pt-PT",{timeZone:"Africa/Maputo"}):"Sem pagamento";
const views={visao:"Visão geral",lojas:"Lojas",adesoes:"Adesões",utilizadores:"Utilizadores",subscricoes:"Subscrições",pagamentos:"Pagamentos",planos:"Planos",relatorios:"Relatórios",auditoria:"Auditoria",suporte:"Suporte"};
const href=v=>v==="visao"?"/admin":"/admin?v="+v;
const role=r=>r==="admin"?"Administrador":roles[r]||r;
function Metrics({data}){
 const m=data.metrics;
 const cells=[["Lojas activas",m.active,"lojas","active"],["Adesões pendentes",m.pending,"adesoes","pending"],["A aguardar activação",m.awaiting,"adesoes","approved"],["A expirar em 7 dias",m.expiring,"subscricoes"],["Subscrições expiradas",m.expired,"subscricoes","expired"],["Recebimentos do mês",money(data.income.real),"pagamentos"]];
 return <div className="oxad-metrics">{cells.map(([label,value,v,f])=><a key={label} href={href(v)+(f?"&estado="+f:"")}><span>{label}</span><strong>{value}</strong></a>)}</div>;
}
function Analytics({data}){
 const max=Math.max(1,...data.revenue.map(x=>x.amount));
 return <div className="oxad-analytics">
 <section className="oxad-panel"><h2>Recebimentos por mês</h2><p>Pagamentos registados, excluindo referências DEMO.</p>{!data.revenue.length&&<p>Sem pagamentos registados.</p>}{data.revenue.map(x=><div className="oxad-bar-row" key={x.period}><span>{x.period}</span><div className="oxad-track"><i style={{width:(100*x.amount/max)+"%"}}/></div><strong>{money(x.amount)}</strong></div>)}</section>
 <section className="oxad-panel"><h2>Distribuição de planos activos</h2>{Object.entries(plans).map(([k,p])=><div className="oxad-bar-row" key={k}><span>{p.name}</span><div className="oxad-track"><i style={{width:100*(data.planMix.find(x=>x.plan===k)?.n||0)/Math.max(1,data.metrics.active)+"%"}}/></div><strong>{data.planMix.find(x=>x.plan===k)?.n||0}</strong></div>)}</section>
 </div>
}
function ShopCard({db,s}){
 const u=usage(db,s.id);
 const action=(op,title)=><Form op={op} values={{shop:s.id}}><button className={op==="suspend"?"oxad-danger":"secondary"}>{title}</button></Form>;
 return <article className="dc-card oxad-shop"><h2>{s.name}</h2><p>{s.email} · {s.phone}</p>
 <strong>{s.blocked?"Suspensa":status[s.status]} · {plans[s.plan].name}</strong>
 {["approved","pending"].includes(s.status)&&<div className="tools">{action("approve",s.status==="approved"?"Reemitir código":"Aprovar")}{action("reject","Rejeitar")}</div>}
 {s.status==="rejected"&&action("reopen","Reabrir pedido")}
 {s.status==="active"&&<><p>{u.products} produtos activos · {u.orders} pedidos este mês</p><p>{s.until_ms>Date.now()?"Válida até":"Inactiva"} · {date(s.until_ms)}</p>
 {!s.blocked&&<details><summary>Registar pagamento manual</summary><Form op="payment" values={{shop:s.id}}><Plan value={s.plan}/><Field name="reference" label="Referência do pagamento" maxLength={80}/><Field name="amount" label="Valor recebido em MT" inputMode="decimal"/><label className="check"><input required type="checkbox" name="confirm" value="yes"/>Verifiquei o recebimento. Adicionar um mês.</label><button>Confirmar pagamento</button></Form></details>}
 <details><summary>Últimos pagamentos</summary>{all(db,"SELECT reference,paid,amount FROM payments WHERE shop=? ORDER BY paid DESC LIMIT 10",s.id).map(x=><p key={x.reference}>{date(x.paid)} · {x.reference} · {money(x.amount)}</p>)}</details>
 {s.blocked?action("resume","Reactivar"):action("suspend","Suspender loja")}</>}
 </article>
}
function Filters({data,shops=false}){
 return <form className="oxad-filters" method="get" action="/admin"><input type="hidden" name="v" value={data.view}/><label>Pesquisar<input name="q" defaultValue={data.q} placeholder="Nome, e-mail ou referência" maxLength={80}/></label>{shops&&<label>Estado<select name="estado" defaultValue={data.filter}>{Object.entries({all:"Todos",pending:"Pendentes",approved:"A activar",active:"Activas",expired:"Expiradas",suspended:"Suspensas",rejected:"Rejeitadas"}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}<button>Filtrar</button></form>
}
function Paging({data,rows}){
 const url=page=>"/admin?"+new URLSearchParams({v:data.view,q:data.q,estado:data.filter,page:String(page)});
 return <div className="oxad-pages">{data.page>1&&<a href={url(data.page-1)}>Anterior</a>}<span>Página {data.page}</span>{rows.length>25&&<a href={url(data.page+1)}>Seguinte</a>}</div>
}
function Table({headers,rows}){
 return rows.length?<div className="oxad-table" tabIndex={0} role="region" aria-label="Tabela de registos"><table><thead><tr>{headers.map(x=><th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j}>{x}</td>)}</tr>)}</tbody></table></div>:<p className="oxad-empty">Não existem registos nesta vista.</p>
}
export async function Admin({query={}}){
 const a=await principal();if(a?.role!=="admin")redirect("/entrar");
 const db=store(),data=platformAdmin(db,a,query),v=data.view;
 const nav=<nav className="oxad-nav" aria-label="Administração">{Object.entries(views).map(([k,label])=><a key={k} href={href(k)} aria-current={v===k?"page":undefined}>{label}</a>)}</nav>;
 const shopView=["visao","lojas","adesoes","subscricoes"].includes(v);
 return <Shell title={v==="visao"?"Administração":views[v]} account={a.email} nav={nav}>
 <div className="oxad">
 <p className="oxad-eyebrow">CENTRO DE CONTROLO · ORDERX</p>
 {data.income.simulated>0&&<p className="oxad-notice">Ambiente com pagamentos de demonstração: {money(data.income.simulated)} neste mês. Não incluídos nos recebimentos reais.</p>}
 {v==="visao"&&<><Metrics data={data}/><Analytics data={data}/><section className="oxad-panel"><h2>Operações rápidas</h2><div className="oxad-links"><a href="/admin?v=adesoes">Analisar adesões</a><a href="/admin?v=subscricoes">Gerir subscrições</a><a href="/admin?v=pagamentos">Consultar pagamentos</a></div></section><h2>Lojas registadas</h2></>}
 {shopView&&<><Filters data={data} shops/><div className="dc-grid">{data.shops.slice(0,25).map(s=><ShopCard key={s.id} db={db} s={s}/>)}</div>{!data.shops.length&&<p className="oxad-empty">Não existem lojas neste filtro.</p>}<Paging data={data} rows={data.shops}/></>}
 {v==="utilizadores"&&<><p>Directório global de contas. Os colaboradores são geridos pelo proprietário da respectiva loja.</p><Filters data={data}/><Table headers={["E-mail","Função","Loja","Estado"]} rows={data.users.slice(0,25).map(x=>[x.email,role(x.role),x.shop_name||"Plataforma",x.disabled?"Revogada":x.ready?"Activa":"Por activar"])}/><Paging data={data} rows={data.users}/></>}
 {v==="pagamentos"&&<><p>Recebimentos manuais do mês: <strong>{money(data.income.real)}</strong>. Registar pagamentos em Subscrições.</p><Filters data={data}/><Table headers={["Referência","Loja","Plano","Valor","Data","Validade"]} rows={data.payments.slice(0,25).map(x=>[x.reference,x.shop_name,plans[x.plan]?.name||x.plan,money(x.amount),date(x.paid),date(x.until_ms)])}/><Paging data={data} rows={data.payments}/></>}
 {v==="planos"&&<><p>Catálogo comercial vigente. Preços e limites são definidos no código, sem edição nesta versão.</p><div className="dc-grid">{Object.entries(plans).map(([k,p])=><section className="oxad-panel" key={k}><h2>{p.name}</h2><strong className="oxad-price">{p.price} MT/mês</strong><p>{Number.isFinite(p.products)?p.products:"Ilimitados"} produtos activos</p><p>{Number.isFinite(p.orders)?p.orders:"Ilimitados"} pedidos/mês</p><p>{p.bump?"Com":"Sem"} Order Bump</p><p>{data.planMix.find(x=>x.plan===k)?.n||0} lojas com subscrição activa</p></section>)}</div></>}
 {v==="relatorios"&&<><Metrics data={data}/><Analytics data={data}/><section className="oxad-panel"><h2>Indicadores operacionais agregados</h2><p>{data.aggregate.accounts} contas de lojas activadas · {data.aggregate.products} produtos publicados · {data.aggregate.orders} pedidos registados no mês</p><p>Não inclui dados pessoais dos compradores nem valores das vendas de cada loja.</p></section></>}
 {v==="auditoria"&&<><p>Histórico de operações registadas. Não constitui um registo inviolável.</p><Filters data={data}/><Table headers={["Data","Operação","Responsável","Loja"]} rows={data.events.slice(0,25).map(x=>[date(x.created),x.event,x.actor,x.shop_name])}/><Paging data={data} rows={data.events}/></>}
 {v==="suporte"&&<section className="oxad-panel"><h2>Atendimento e recuperação</h2><p>Canal de suporte: Larson Boane. Utiliza o atalho WhatsApp no rodapé.</p>{recoveryEnabled()?<a href="/admin/recuperacao">Recuperação de contas</a>:<p>Recuperação automática indisponível: fornecedor externo não configurado.</p>}<p>Não existe ainda sistema de tickets nesta versão.</p></section>}
 {recoveryEnabled()&&v==="visao"&&<p><a href="/admin/recuperacao">Recuperação de contas</a></p>}
 </div></Shell>
}
