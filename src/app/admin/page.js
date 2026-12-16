import {enabled} from "@/backend/commercial/runtime";
import {Admin} from "@/frontend/commercial/admin";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import { redirect } from "next/navigation";
import { readAdminDashboard } from "@/backend/onboarding/admin-view";
import { logoutAdmin } from "@/backend/onboarding/actions";
import { AdminDecision } from "@/frontend/onboarding/admin-decision";
import { Glyph } from "@/frontend/components/orderx-glyph";
import "@/frontend/onboarding/onboarding.css";
export const dynamic = "force-dynamic";
export const metadata = {title:"Administração | ORDERX"};
const labels={pending:"Pendente",approved:"Aprovado",rejected:"Rejeitado",activated:"Activado",expired:"Expirado"};
export default async function Page({searchParams}){
 if(enabled()){return <Admin query={await searchParams}/>;}

  const demo=demoEnabled();
  const view=demo?{username:"Demonstração",ownerConfigured:false,applications:[{id:"demo-1",shopName:"Amora Cosméticos",contactName:"Comerciante fictício",username:"demo",phone:"Não aplicável",email:"demo@example.test",createdAt:"02/12/2026",status:"pending"}]}:await readAdminDashboard();
  if(!view)redirect("/admin/login");
  const invitationOpen=view.applications.some(a=>a.status==="approved");
  return <main className="ox-admin-portal">
    <header className="ox-admin-header"><div><img src="/brand/negativo.svg" width="140" height="28" alt="ORDERX"/><span>Administração RIGHTWARE</span></div>{demo?<a href="/entrar">Sair da demonstração</a>:<form action={logoutAdmin}><button type="submit">Sair</button></form>}</header>
    <div className="ox-admin-main">
      <p className="eyebrow">CENTRO ADMINISTRATIVO</p><h1>Adesão de comerciantes</h1>
      <p>Utilizador: {view.username}. Esta instalação admite uma loja. A gestão comercial permanece reservada ao comerciante.</p>
      <div className="ox-v11-admin-metrics" aria-label="Resumo dos pedidos apresentados">{[["orders","Pendentes","pending"],["check","Aprovados","approved"],["shop","Activados","activated"],["clock","Rejeitados","rejected"]].map(([icon,label,status])=><div key={status}><span><Glyph name={icon}/>{label}</span><strong>{view.applications.filter(a=>a.status===status).length}</strong><small>Nos registos apresentados</small></div>)}</div>
      <section className="ox-admin-summary"><h2>Estado da instalação</h2><strong>{view.ownerConfigured?"Conta do comerciante configurada":"Conta do comerciante por activar"}</strong><p>{view.ownerConfigured?"Não é possível aprovar uma segunda loja nesta instalação.":invitationOpen?"Já existe uma adesão aprovada a aguardar activação.":"Uma adesão pode ser aprovada após a análise."}</p></section>
      <section aria-label="Pedidos de adesão"><h2>Pedidos de adesão</h2><p>Até 100 registos, com pedidos pendentes em primeiro lugar.</p>
      {!view.applications.length?<div className="ox-admin-card"><h3>Sem pedidos registados</h3><p>Os pedidos enviados pelo formulário de adesão aparecem aqui.</p></div>:
      <div className="ox-admin-list">{view.applications.map(a=><article className="ox-admin-card" key={a.id}><div className="ox-admin-card-head"><h3>{a.shopName}</h3><span className={"ox-admin-status "+(a.status==="pending"?"is-pending":a.status==="activated"?"is-active":"")}>{labels[a.status]||"Estado indisponível"}</span></div><dl><div><dt>Responsável</dt><dd>{a.contactName}</dd></div><div><dt>Utilizador</dt><dd>{a.username}</dd></div><div><dt>Telefone</dt><dd>{a.phone}</dd></div><div><dt>Email</dt><dd>{a.email}</dd></div><div><dt>Pedido recebido</dt><dd>{a.createdAt}</dd></div>{a.expiresAt&&<div><dt>Validade do convite</dt><dd>{a.expiresAt}</dd></div>}</dl>{demo?<p>Demonstração · aprovação e activação não disponíveis.</p>:<AdminDecision id={a.id} status={a.status} canApprove={!view.ownerConfigured&&!invitationOpen}/>}</article>)}</div>}
      </section>
    </div>
  </main>;
}
