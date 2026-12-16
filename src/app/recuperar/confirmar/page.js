import { notFound } from "next/navigation";
import { enabled } from "@/backend/commercial/runtime";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import { Shell, Form, Field } from "@/frontend/commercial/common";
export const dynamic = "force-dynamic";
export default function Page() {
  if (!enabled() || !recoveryEnabled()) notFound();
  return <Shell title="Definir nova palavra-passe"><section className="dc-card gate">
    <Form op="recovery-complete">
      <Field name="email" label="E-mail" type="email" maxLength={254} autoComplete="username"/>
      <Field name="token" label="Código de recuperação" type="password" minLength={48} maxLength={48} autoComplete="one-time-code"/>
      <Field name="password" label="Nova palavra-passe" type="password" minLength={12} maxLength={128} autoComplete="new-password"/>
      <Field name="confirmation" label="Confirmar palavra-passe" type="password" minLength={12} maxLength={128} autoComplete="new-password"/>
      <button>Alterar palavra-passe</button>
    </Form>
    <a href="/recuperar">Pedir novo código</a><a href="/entrar">Voltar à entrada</a>
  </section></Shell>;
}
