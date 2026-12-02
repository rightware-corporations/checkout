import { loginAdmin } from "@/backend/onboarding/actions";
import { AccessFrame, Notice } from "@/frontend/onboarding/access-frame";
import { SubmitSplash } from "@/frontend/components/pending-splash";
export const dynamic = "force-dynamic";
export const metadata = {title:"Administração RIGHTWARE | ORDERX"};
export default async function Page({searchParams}) {
  const {erro}=await searchParams;
  return <AccessFrame title="Administração ORDERX." description="Área reservada à administração RIGHTWARE para gerir a adesão dos comerciantes." eyebrow="ACESSO ADMINISTRATIVO">
    <h2>Entrar como administrador</h2>
    <p>Utiliza exclusivamente a conta administrativa autorizada.</p>
    {erro==="sessao" ? <Notice error>O acesso foi removido deste navegador, mas não foi possível confirmar o fim da sessão no servidor. Contacta a administração RIGHTWARE se necessário.</Notice> : erro && <Notice error>Credenciais inválidas ou acesso temporariamente bloqueado.</Notice>}
    <form action={loginAdmin}>
      <label>Utilizador<input name="username" autoComplete="username" required maxLength={120} autoCapitalize="none" spellCheck={false}/></label>
      <label>Palavra-passe<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>
      <button type="submit">Entrar</button><SubmitSplash label="A validar acesso administrativo"/>
    </form>
    <nav className="ox-onboarding-links" aria-label="Outros acessos"><a href="/gestao">Área do comerciante</a><a href="/">Voltar à página inicial</a></nav>
  </AccessFrame>;
}
