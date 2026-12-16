import { notFound } from "next/navigation";
import { enabled } from "@/backend/commercial/runtime";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import { Shell, Form, Field } from "@/frontend/commercial/common";
export const dynamic = "force-dynamic";
export default function Page() {
  if (!enabled() || !recoveryEnabled()) notFound();
  return <Shell title="Recuperar palavra-passe"><section className="dc-card gate">
    <p>Indica o e-mail da conta. A recuperação depende da verificação pelo canal previamente confirmado.</p>
    <Form op="recovery-request"><Field name="email" label="E-mail" type="email" maxLength={254} autoComplete="username"/><button>Pedir recuperação</button></Form>
    <a href="/recuperar/confirmar">Já tenho um código de recuperação</a>
    <a href="/entrar">Voltar à entrada</a>
  </section></Shell>;
}
