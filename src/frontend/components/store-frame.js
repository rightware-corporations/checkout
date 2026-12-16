import { SupportLink } from "@/frontend/components/support-link";
import Link from "next/link";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import { available } from "@/frontend/operations/views";
import { logout } from "@/backend/identity/actions";
import { reviewEnabled } from "@/backend/review/access";
import { db } from "@/backend/persistence/sqlite";
import { storeSettings } from "@/backend/settings/repository.mjs";
import { Glyph } from "./orderx-glyph";
import { NavPending } from "./pending-splash";
import "./foundation.css";

const pages=[["Resumo","/gestao","home"],["Catálogo","/gestao/produtos","box"],["Publicar produto","/gestao/publicar","plus"],["Meus checkouts","/gestao/checkouts","link"],["Encomendas","/gestao/encomendas","orders"],["Clientes","/gestao/clientes","people"],["Stock","/gestao/stock","box"],["Entregas","/gestao/entregas","truck"],["Cobranças","/gestao/cobrancas","wallet"],["Notificações","/gestao/notificacoes","bell"],["Actividade","/gestao/actividade","clock"],["Relatórios","/gestao/relatorios","chart"],["Equipa","/gestao/equipa","people"],["Definições","/gestao/definicoes","settings"]];
const operations = {
  clientes:["people","Comércio"], ficha:["people","Comércio"],
  relatorios:["chart","Operação"], actividade:["clock","Operação"],
  cobrancas:["wallet","Operação"], tarefas:["task","Operação"], notificacoes:["bell","Operação"],
  entregas:["truck","Operação"], missao:["truck","Operação"], stock:["box","Operação"],
  movimentos:["box","Operação"], correccao:["box","Operação"],
};
const account = [
  ["minha-conta","Minha conta","people"],["recuperar","Recuperar acesso","settings"],
  ["convite","Aceitar convite","people"],["adesao","Pedir adesão","shop"],
  ["acompanhamento","Acompanhar adesão","clock"],["primeiro-uso","Primeiro uso","home"],
  ["equipa","Gestão de equipa","people"],["definicoes","Definições da loja","settings"],
];

function reviewMenu(root, role) {
  const items = [["Resumo",root,"home","Visão geral"]];
  if(demoEnabled()&&role==="gestora")items.push(["Catálogo","/demo/comercio/catalogo","box","Comércio"],["Publicar produto","/demo/comercio/novo","plus","Comércio"],["Criar checkout","/demo/comercio/criar","link","Comércio"],["Meus checkouts","/demo/comercio/checkouts","link","Comércio"],["Encomendas","/demo/comercio/encomendas","orders","Comércio"]);
  for (const [slug,label] of available(role)) {
    const [icon,group] = operations[slug];
    items.push([label,root+"/operacao/"+slug,icon,group]);
  }
  for (const [slug,label,icon] of account) {
    if (role !== "gestora" && ["adesao","acompanhamento","primeiro-uso","equipa","definicoes"].includes(slug)) continue;
    items.push([label,root+"/conta/"+slug,icon,"Conta e administração"]);
  }
  return items;
}

function Navigation({items,active}) {
  const groups = ["Visão geral","Comércio","Operação","Conta e administração"];
  return <nav aria-label="Operação da loja">{groups.map(group=>{
    const links = items.filter(([, , ,section])=>section===group);
    if (!links.length) return null;
    return <div className="ox-nav-group" key={group}>
      <p className="ox-rail-caption">{group}</p>
      {links.map(([label,url,icon])=><Link key={url} href={url} prefetch={false}
        aria-label={label} title={label} aria-current={active===label?"page":undefined}>
        <Glyph name={icon}/><span className="ox-nav-label">{label}</span><NavPending/>
      </Link>)}
    </div>;
  })}<SupportLink/></nav>;
}
export function Frame({active,children,review}){
 const root=review?`/gestao/revisao/${review.store.id}/${review.role.id}`:"/gestao";
 const items=review?reviewMenu(root,review.role.id):pages.map(([label,url,icon])=>[label,url,icon,label==="Resumo"?"Visão geral":["Stock","Entregas","Cobranças","Notificações","Actividade","Relatórios"].includes(label)?"Operação":["Definições","Equipa"].includes(label)?"Conta e administração":"Comércio"]);
 const storeName=review?review.store.name:storeSettings(db()).name;
 return <div className="workspace ox-workspace">
 <a className="ox-skip" href="#ox-content">Saltar para conteúdo</a>
 <aside className="rail ox-rail">
 <a href={root} className="ox-brand" aria-label="ORDERX — resumo"><img className="ox-logo-compact" src="/brand/simbolo.svg" alt=""/><span className="ox-brand-name" aria-hidden="true">ORDER<span className="ox-accent">X</span></span></a>
 <div className="ox-v11-store-card"><span className="ox-v11-store-symbol"><Glyph name="shop" size={20}/></span><div><strong>{storeName}</strong><small>{review?"Revisão privada":"A tua loja"}</small></div></div>
 <div className="ox-desktop-nav"><Navigation items={items} active={active}/></div>
 <details className="ox-mobile-nav"><summary><span>Menu de navegação</span><Glyph name="chevron" size={16}/></summary><Navigation items={items} active={active}/></details>
 <div className="ox-rail-footer">{review?<a className="ox-footer-link" href={demoEnabled()?"/entrar":"/gestao"}><Glyph name="shop"/><span>{demoEnabled()?"Escolher perfil":"Gestão operacional"}</span></a>:reviewEnabled()?<a className="ox-footer-link" href="/gestao/revisao"><Glyph name="home"/><span>Revisão privada</span></a>:null}{demoEnabled()?<a className="ox-footer-link" href="/entrar"><Glyph name="exit"/><span>Sair</span></a>:<form action={logout}><button title="Sair"><Glyph name="exit"/><span>Sair</span></button></form>}</div>
 </aside>
 <main className="desk ox-desk" id="ox-content" tabIndex={-1}>
 <header className="ox-topbar"><div className="ox-workspace-id"><div className="ox-store-icon"><Glyph name="shop" size={22}/></div><div><span className="ox-caption">{review?"ESPAÇO DE REVISÃO":"ESPAÇO DE TRABALHO"}</span><strong>{storeName}</strong></div></div><div className="ox-top-actions">{review&&<details className="ox-context-menu"><summary><span>Alterar contexto</span><Glyph name="chevron" size={16}/></summary><div className="ox-context-panel"><p>Simulação privada · não concede permissões.</p><strong>Loja</strong><div className="ox-context-links" role="group" aria-label="Loja">{review.stores.map(s=><a key={s.id} aria-current={s.id===review.store.id?"true":undefined} href={`/gestao/revisao/${s.id}/${review.role.id}`}>{s.name}</a>)}</div><strong>Perfil</strong><div className="ox-context-links" role="group" aria-label="Perfil">{review.roles.map(r=><a key={r.id} aria-current={r.id===review.role.id?"true":undefined} href={`/gestao/revisao/${review.store.id}/${r.id}`}>{r.label}</a>)}</div></div></details>}{!review&&<a className="ox-v11-notification-link" href="/gestao/notificacoes" aria-label="Notificações" title="Notificações"><Glyph name="bell" size={21}/></a>}<span className="ox-role">{review?review.role.label+" · simulado":"Gestão da loja"}</span></div></header>
 {review&&<div className="ox-review-notice"><span className="ox-live-dot"/><span>Demonstração · dados fictícios · alterações simuladas</span></div>}
 {children}</main></div>
}
