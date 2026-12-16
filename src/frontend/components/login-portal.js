import { SupportLink } from "@/frontend/components/support-link";
import "server-only";
import { login } from "@/backend/identity/actions";
import { loginAdmin } from "@/backend/onboarding/actions";
import { enterTeam } from "@/backend/team/actions";
import { db } from "@/backend/persistence/sqlite";
import { ownerConfigured } from "@/backend/identity/repository.mjs";
import { publicLoginError } from "@/backend/identity/login-response.mjs";
import { localStorageUnavailable, storageUnavailableMessage } from "@/shared/runtime-storage.mjs";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import { ownerAccessMode } from "@/shared/login-profile.mjs";
import { SubmitSplash } from "./pending-splash";
import { Glyph } from "./orderx-glyph";
import "./login-portal.css";

const choices = [
  ["owner", "proprietario", "Proprietário"],
  ["team", "colaborador", "Colaborador"],
  ["admin", "administrador", "Administrador"],
];
const headings = {owner:"Entrar na loja",team:"Entrar como colaborador",admin:"Entrar como administrador"};
const descriptions = {owner:"Gere os produtos, as vendas e a operação da loja.",team:"Acede ao trabalho atribuído pelo proprietário.",admin:"Gere os pedidos de adesão e a activação da loja."};
export function LoginPortal({scope="owner", erro, estado}) {
  const demo=demoEnabled();
  if(demo) return <main className="ox-login-portal ox-v11-access">
    <header className="ox-login-top"><a href="/"><img src="/brand/positivo.svg" alt="ORDERX" width="156"/></a></header>
    <div className="ox-v11-access-grid">
      <aside className="ox-v11-access-story"><div className="ox-v11-story-copy"><h2>Da tua loja<br/>para os teus clientes.</h2></div></aside>
      <section className="ox-login-card">
        <p className="eyebrow">DEMONSTRAÇÃO</p><h1>Entrar na loja</h1>
        <p className="ox-login-description">Explora a loja Amora com dados fictícios. Não precisas de palavra-passe.</p>
        <a className="pill ox-primary" href="/demo/comercio/painel">Entrar</a>
        <p style={{marginTop:28}}>Precisas de ajuda?</p><SupportLink/>
      </section>
    </div>
  </main>;
  const mode=localStorageUnavailable()?"unavailable":scope==="owner"?ownerAccessMode(ownerConfigured(db()),Boolean(process.env.SELLER_PASSWORD)):"account";
  const action=scope==="admin"?loginAdmin:scope==="team"?enterTeam.bind(null,"login"):login;
  return <main className="ox-login-portal ox-v11-access">
    <header className="ox-login-top"><a href="/" aria-label="ORDERX — Página inicial"><img src="/brand/positivo.svg" alt="ORDERX" width="156" height="32"/></a><a href="/">Página inicial</a></header>
    <div className="ox-v11-access-grid">
    <aside className="ox-v11-access-story"><div className="ox-v11-story-copy"><p className="eyebrow">COMÉRCIO · OPERAÇÃO · EQUIPA</p><h2>Da tua loja<br/>para os teus clientes.</h2><p>Produtos, encomendas e equipa. Tudo organizado num único espaço de trabalho.</p><ul>{[["box","Catálogo de produtos"],["orders","Gestão de encomendas"],["people","Equipa e permissões"]].map(([icon,label])=><li key={icon}><Glyph name={icon}/>{label}</li>)}</ul></div></aside>
    <section className="ox-login-card" aria-label="Acesso à ORDERX">
      <p className="eyebrow">ACESSO À PLATAFORMA</p>
      <h1>{headings[scope]}</h1><p className="ox-login-description">{descriptions[scope]}</p>
      <nav className="ox-login-profiles" aria-label="Tipo de acesso">
        {choices.map(([key,param,label])=><a key={key} href={"/entrar?perfil="+param} aria-current={scope===key?"page":undefined}><Glyph name={key==="owner"?"shop":key==="team"?"people":"shield"} size={23}/><span>{label}</span></a>)}
      </nav>
      {erro==="sessao"&&scope==="admin"?<p role="alert" className="ox-login-error">O acesso foi removido deste navegador, mas não foi possível confirmar o fim da sessão no servidor. Contacta a administração se necessário.</p>:erro&&<p role="alert" className="ox-login-error">{publicLoginError}</p>}
      {estado==="activado"&&scope==="owner"&&<p role="status" className="ox-login-notice">Conta activada. Entra com as tuas credenciais.</p>}
      {mode==="unavailable"?<p role="alert" className="ox-login-error">{storageUnavailableMessage}</p>:mode==="enrollment"?<div className="ox-login-setup"><h2>Configura a tua loja</h2><p>A conta do proprietário ainda não está activada. Envia um pedido de adesão ou utiliza o código de activação recebido.</p><a className="pill" href="/registo">Pedir adesão</a><a href="/activar">Já tenho código de activação</a></div>:
      <form action={action}>
        {mode!=="legacy"&&<label>Utilizador<input name="username" autoComplete="username" required maxLength={120} autoCapitalize="none" spellCheck={false}/></label>}
        <label>Palavra-passe<input name="password" type="password" autoComplete="current-password" maxLength={256} required/></label>
        <button type="submit"><Glyph name="exit" size={19}/>Entrar</button><SubmitSplash label="A validar acesso"/>
      </form>}
      {!demo&&mode!=="unavailable"&&scope==="team"&&<details className="ox-login-invite"><summary>Activar convite</summary><form action={enterTeam.bind(null,"activate")}><label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label><label>Código de convite<input name="code" type="password" autoComplete="one-time-code" required minLength={64} maxLength={64}/></label><label>Nova palavra-passe<input name="password" type="password" autoComplete="new-password" required minLength={16} maxLength={256}/></label><button type="submit">Activar e entrar</button><SubmitSplash label="A activar convite"/></form></details>}
      {!demo&&scope==="owner"&&mode!=="unavailable"&&mode!=="enrollment"&&<p className="ox-login-help">Problemas de acesso? Contacta o responsável pela instalação.</p>}
      <SupportLink/>
    </section>
    </div>
    <footer className="ox-login-footer"><span><Glyph name="shield" size={17}/> Acesso por perfil</span><span><Glyph name="box" size={17}/> Gestão da loja</span><span>ORDERX · Um produto RIGHTWARE</span></footer>
  </main>;
}
