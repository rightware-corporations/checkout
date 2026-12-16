import { notFound, redirect } from "next/navigation";
import { enabled, principal, store } from "@/backend/commercial/runtime";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import { all } from "@/backend/commercial/core.mjs";
import { Shell, Form } from "@/frontend/commercial/common";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}) {
  if (!enabled() || !recoveryEnabled()) notFound();
  const admin = await principal();
  if (admin?.role !== "admin") redirect("/entrar");
  const q = String((await searchParams).q || "").slice(0,254);
  const rows = all(store(), `SELECT a.id,a.email,a.role,s.name,
    rc.account IS NOT NULL AS verified, rr.requested
    FROM accounts a JOIN shops s ON s.id=a.shop
    LEFT JOIN recovery_channels rc ON rc.account=a.id AND rc.email=a.email
    LEFT JOIN recovery_requests rr ON rr.account=a.id
    WHERE a.secret IS NOT NULL AND a.disabled=0 AND s.status='active' AND s.blocked=0
      AND (instr(lower(a.email),lower(?)) OR instr(lower(s.name),lower(?)))
    ORDER BY rr.requested DESC, a.email LIMIT 100`,q,q);
  return <Shell title="Recuperação de contas" account={admin.email}>
    <a href="/admin">Voltar à administração</a>
    <p>Confirma a identidade e o controlo do canal por procedimento independente. Nunca aproves apenas com base no e-mail ou telefone indicado.</p>
    <form method="get"><label>Pesquisar<input name="q" defaultValue={q} maxLength={254}/></label><button>Pesquisar</button></form>
    {rows.map(a => <article className="dc-card" key={a.id}>
      <h2>{a.name} · {a.role}</h2><p>{a.email} · {a.verified ? "Canal confirmado" : "Não confirmado"}</p>
      {!a.verified && <Form op="recovery-attest" values={{account:a.id,email:a.email}}>
        <label><input required type="checkbox" name="confirm" value="yes"/> Verifiquei a identidade e o controlo do canal.</label><button>Confirmar canal</button>
      </Form>}
      {a.verified && a.requested > Date.now()-900000 && <Form op="recovery-issue" values={{account:a.id}}>
        <label><input required type="checkbox" name="confirm" value="yes"/> Verifiquei novamente a identidade pelo canal confirmado.</label><button>Entregar código em privado</button>
      </Form>}
    </article>)}
    {!rows.length && <p>Sem contas elegíveis.</p>}
  </Shell>;
}
