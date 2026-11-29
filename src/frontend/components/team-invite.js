"use client";
import { useActionState } from "react";
import { createInvite } from "@/backend/team/actions";
export function TeamInvite(){
  const [result,action,pending]=useActionState(createInvite,null);
  return <form action={action}><h2>Convidar colaborador</h2><label>Utilizador<input name="username" required minLength={3} maxLength={120}/></label>
    <label>Permissão<select name="role"><option value="atendimento">Atendimento · consulta limitada</option><option value="stock">Stock · consulta e propostas</option><option value="financeiro">Financeiro · declarações propostas</option><option value="estafeta">Estafeta · entregas atribuídas</option></select></label>
    <button disabled={pending}>{pending?"A criar…":"Criar convite"}</button>
    {result?.status==="ok"?<div role="status"><p>Convite válido por 24 horas, de utilização única. Copia o código e envia-o por canal privado. Não será mostrado novamente.</p><label>Código<input readOnly value={result.code}/></label><a href="/gestao/equipa">Actualizar lista e ocultar código</a></div>:result?<p role="alert">Não foi possível criar o convite ({result.status}).</p>:null}
  </form>;
}
