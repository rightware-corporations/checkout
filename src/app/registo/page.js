import { registerMerchant } from "@/backend/onboarding/actions";
import { AccessFrame, Notice } from "@/frontend/onboarding/access-frame";
import { SubmitSplash } from "@/frontend/components/pending-splash";
export const dynamic = "force-dynamic";
export const metadata = {title:"Pedir adesão | ORDERX"};
export default async function Page({searchParams}) {
  const {estado}=await searchParams;
  return <AccessFrame title="Começa a organizar as tuas vendas." description="Solicita acesso à ORDERX. A RIGHTWARE analisa a adesão antes de activar a conta da loja." eyebrow="ADESÃO DO COMERCIANTE">
    <h2>Pedir adesão</h2>
    <p>Indica os dados necessários para identificar e contactar a tua loja.</p>
    {estado==="recebido" && <Notice>Pedido recebido para tratamento. A RIGHTWARE entrará em contacto através do canal indicado, se a adesão puder avançar.</Notice>}
    {estado==="invalido" && <Notice error>Verifica os dados introduzidos e tenta novamente.</Notice>}
    {estado==="indisponivel" && <Notice error>Não foi possível processar o pedido. Tenta novamente mais tarde.</Notice>}
    <form action={registerMerchant}>
      <label>Nome da loja<input name="shopName" required maxLength={100} autoComplete="organization"/></label>
      <label>Nome do responsável<input name="contactName" required maxLength={120} autoComplete="name"/></label>
      <label>Telefone<input name="phone" type="tel" required maxLength={24} autoComplete="tel" placeholder="+258"/></label>
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
      <label>Nome de utilizador pretendido<input name="username" required minLength={3} maxLength={120} autoComplete="username" autoCapitalize="none" spellCheck={false}/></label>
      <p className="ox-onboarding-help">A palavra-passe será escolhida na activação da conta, depois da aprovação.</p>
      <button type="submit">Enviar pedido</button><SubmitSplash label="A registar pedido"/>
    </form>
    <nav className="ox-onboarding-links" aria-label="Outros acessos"><a href="/activar">Já tenho código</a><a href="/gestao">Entrar na loja</a></nav>
  </AccessFrame>;
}
