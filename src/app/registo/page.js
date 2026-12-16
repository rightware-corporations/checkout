import {plans} from "@/shared/subscriptions.mjs";
import {enabled} from "@/backend/commercial/runtime";
import {Access} from "@/frontend/commercial/common";
import { registerMerchant } from "@/backend/onboarding/actions";
import { localStorageUnavailable, storageUnavailableMessage } from "@/shared/runtime-storage.mjs";
import { AccessFrame, Notice } from "@/frontend/onboarding/access-frame";
import { SubmitSplash } from "@/frontend/components/pending-splash";
export const dynamic = "force-dynamic";
export const metadata = {title:"Pedir adesão | ORDERX"};
export default async function Page({searchParams}) {
 if(enabled()){
   const {plano}=await searchParams;
   const selectedPlan=typeof plano==="string"&&Object.hasOwn(plans,plano)?plano:"basic";
   return <Access mode="register" selectedPlan={selectedPlan}/>;
 }

  const {estado}=await searchParams;
  return <AccessFrame title="Começa a organizar as tuas vendas." description="Solicita acesso à ORDERX. O administrador da instalação analisa o pedido antes de activar a conta da loja." eyebrow="ADESÃO DO COMERCIANTE">
    <h2>Pedir adesão</h2>
    <p>Indica os dados necessários para identificar e contactar a tua loja.</p>
    {estado==="recebido" && <Notice>Pedido recebido para tratamento. O responsável pela administração poderá aprovar o pedido e fornecer o código de activação.</Notice>}
    {estado==="invalido" && <Notice error>Verifica os dados introduzidos e tenta novamente.</Notice>}
    {estado==="indisponivel" && <Notice error>Não foi possível processar o pedido. Tenta novamente mais tarde.</Notice>}
    {localStorageUnavailable()?<Notice error>{storageUnavailableMessage}</Notice>:<form action={registerMerchant}>
      <label>Nome da loja<input name="shopName" required maxLength={100} autoComplete="organization"/></label>
      <label>Nome do responsável<input name="contactName" required maxLength={120} autoComplete="name"/></label>
      <label>Telefone<input name="phone" type="tel" required maxLength={24} autoComplete="tel" placeholder="+258"/></label>
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
      <label>Nome de utilizador pretendido<input name="username" required minLength={3} maxLength={120} autoComplete="username" autoCapitalize="none" spellCheck={false}/></label>
      <p className="ox-onboarding-help">A palavra-passe será escolhida na activação da conta, depois da aprovação.</p>
      <button type="submit">Enviar pedido</button><SubmitSplash label="A registar pedido"/>
    </form>}
    <nav className="ox-onboarding-links" aria-label="Outros acessos"><a href="/activar">Já tenho código</a><a href="/entrar">Entrar na loja</a></nav>
  </AccessFrame>;
}
