import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { listTeam } from "@/backend/team/repository.mjs";
import { removeMember } from "@/backend/team/actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Empty } from "@/frontend/components/foundation-parts";
import { TeamInvite } from "@/frontend/components/team-invite";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  await requireSeller();
  const rows=listTeam(db(),(await cookies()).get("seller")?.value);
  const {result}=await searchParams;
  return <Frame active="Equipa"><CommandHeader eyebrow="CONTA E ADMINISTRAÇÃO" title="Equipa" description="Convites e acessos individuais, com permissões restritas."/>
    {rows===null?<section><p>Configura primeiro a conta individual do proprietário pelo procedimento administrativo. O acesso legado não pode gerir colaboradores.</p></section>:<>
    <section><TeamInvite/><p><a href="/gestao/equipa/correccoes">Rever propostas de correcção de stock</a></p><p><a href="/gestao/equipa/atendimento">Acompanhar triagem de encomendas</a></p><p><a href="/gestao/equipa/financeiro">Rever declarações de numerário</a></p><p><a href="/gestao/equipa/estafetas">Atribuir entregas e rever ocorrências</a></p></section><section><h2>Colaboradores</h2><p>Entrada dos colaboradores: <a href="/colaborador">/colaborador</a>. Atendimento faz triagem interna; stock pode propor correcções sujeitas a aprovação; financeiro propõe declarações de numerário; estafeta comunica resultados das entregas atribuídas.</p>
    {result&&<p role={result==="ok"?"status":"alert"}>{result==="ok"?"Acesso revogado.":"Não foi possível revogar o acesso."}</p>}
    {!rows.length?<Empty title="Sem colaboradores">Cria um convite individual.</Empty>:rows.map(m=><article key={m.username}><h3>{m.username}</h3><p>{m.role} · {m.state==="pending"?(m.invite_expires>Date.now()?"Convite pendente":"Convite expirado"):m.state==="active"?"Activo":"Revogado"}</p>{m.state!=="revoked"&&<form action={removeMember.bind(null,m.username)}><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo revogação definitiva</label><button className="ox-danger">Revogar acesso</button></form>}</article>)}</section></>}
  </Frame>;
}
