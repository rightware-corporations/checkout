import {enabled} from "@/backend/commercial/runtime";
import {Access} from "@/frontend/commercial/common";
import { activateMerchant } from "@/backend/onboarding/actions";
import { localStorageUnavailable, storageUnavailableMessage } from "@/shared/runtime-storage.mjs";
import { AccessFrame, Notice } from "@/frontend/onboarding/access-frame";
import { SubmitSplash } from "@/frontend/components/pending-splash";
export const dynamic = "force-dynamic";
export const metadata = {title:"Activar conta | ORDERX"};
export default async function Page({searchParams}) {
 if(enabled()){return <Access mode="activate"/>;}

  const {erro}=await searchParams;
  return <AccessFrame title="A tua loja, pronta para operar." description="Utiliza o código de utilização única entregue pelo administrador da instalação e define a tua palavra-passe individual." eyebrow="ACTIVAÇÃO DO COMERCIANTE">
    <h2>Activar conta</h2>
    {erro && <Notice error>Não foi possível activar a conta. Verifica os dados, a validade do código e as palavras-passe.</Notice>}
    {localStorageUnavailable()?<Notice error>{storageUnavailableMessage}</Notice>:<form action={activateMerchant}>
      <label>Utilizador<input name="username" autoComplete="username" required maxLength={120} autoCapitalize="none" spellCheck={false}/></label>
      <label>Código de activação<input name="code" type="password" autoComplete="one-time-code" required minLength={64} maxLength={64} spellCheck={false}/></label>
      <label>Palavra-passe<input name="password" type="password" autoComplete="new-password" minLength={16} maxLength={256} required/></label>
      <label>Confirmar palavra-passe<input name="passwordConfirm" type="password" autoComplete="new-password" minLength={16} maxLength={256} required/></label>
      <p className="ox-onboarding-help">Usa uma palavra-passe individual com pelo menos 16 caracteres. Não partilhes o código nem a palavra-passe.</p>
      <button type="submit">Activar e continuar</button><SubmitSplash label="A activar conta"/>
    </form>}
    <nav className="ox-onboarding-links" aria-label="Outros acessos"><a href="/registo">Pedir adesão</a><a href="/entrar">Entrar na loja</a></nav>
  </AccessFrame>;
}
