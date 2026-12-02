"use client";
import { useActionState, useState } from "react";
import { decideApplication } from "@/backend/onboarding/actions";
import { SubmitSplash } from "@/frontend/components/pending-splash";

export function AdminDecision({id, status, canApprove}) {
  const [result, action, pending] = useActionState(decideApplication, null);
  const [dismissedCode, setDismissedCode] = useState(null);
  return <div className="ox-onboarding-decision">
    {status==="pending" && <form action={action}>
      <input type="hidden" name="id" value={id}/>
      <div className="ox-onboarding-actions">
        <button type="submit" name="decision" value="approve" disabled={pending||!canApprove}>Aprovar adesão</button>
        <button className="ox-onboarding-secondary" type="submit" name="decision" value="reject" disabled={pending}>Rejeitar</button>
      </div>
      <SubmitSplash label="A registar decisão"/>
    </form>}
    {result?.status==="approved" && typeof result.code==="string" && result.code!==dismissedCode &&
      <div className="ox-onboarding-notice" role="status">
        <strong>Adesão aprovada — código de activação</strong>
        <p>Entrega este código ao comerciante por um canal privado. O código tem utilização única e não será apresentado novamente após saíres desta página.</p>
        <label>Código de activação<input readOnly value={result.code} autoComplete="off" spellCheck={false}/></label>
        <button type="button" className="ox-onboarding-secondary" onClick={()=>setDismissedCode(result.code)}>Ocultar código</button>
      </div>}
    {result?.status==="rejected" && <p role="status">Pedido rejeitado.</p>}
    {["error","conflict","forbidden"].includes(result?.status) && <p role="alert" className="ox-onboarding-error">Não foi possível aplicar a decisão. Actualiza a página e verifica o estado do pedido.</p>}
  </div>;
}
