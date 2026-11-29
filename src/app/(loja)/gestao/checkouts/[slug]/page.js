import { notFound } from "next/navigation";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { offerFor, offerHistory, HEADLINE_MAX, DESCRIPTION_MAX } from "@/backend/catalog/offers.mjs";
import { changeCheckoutState, editCheckout } from "@/backend/checkouts/actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Status } from "@/frontend/components/foundation-parts";
import Copy from "@/frontend/components/copy-link";
import { money } from "@/shared/money";
export const dynamic = "force-dynamic";

const stateMessages = { ok: "Estado do checkout actualizado.", unchanged: "O checkout já estava neste estado.", stale: "O checkout foi alterado entretanto. Revê o estado actual antes de repetir.", unconfirmed: "Confirma a alteração antes de continuar.", invalid: "Pedido inválido. Recarrega a página.", missing: "Checkout não encontrado.", storage: "Não foi possível guardar. Recarrega e confirma o estado actual." };
const editMessages = { ok: "Texto público guardado.", unchanged: "Sem alterações para guardar.", stale: "O checkout foi alterado entretanto. As tuas alterações não foram guardadas; revê o texto actual.", invalid: `Usa até ${HEADLINE_MAX} caracteres no título e ${DESCRIPTION_MAX} na descrição.`, missing: "Checkout não encontrado.", storage: "Não foi possível guardar. Tenta novamente." };
const eventLabels = { pause: "Checkout pausado", resume: "Checkout reactivado", edit: "Texto público editado" };
const ok = value => value === "ok" || value === "unchanged";
const pick = (messages, value) => (typeof value === "string" && Object.hasOwn(messages, value) ? messages[value] : null);

export default async function Page({ params, searchParams }) {
  await requireSeller();
  const { slug } = await params;
  const { estado, edicao } = await searchParams;
  const conn = db();
  const offer = offerFor(conn, slug);
  if (!offer) notFound();
  const paused = offer.state === "paused";
  const orders = conn.prepare("SELECT COUNT(*) AS n FROM orders WHERE slug=?").get(slug).n;
  const history = offerHistory(conn, slug);
  const stateMessage = pick(stateMessages, estado), editMessage = pick(editMessages, edicao);
  return <Frame active="Meus checkouts"><a className="ox-back" href="/gestao/checkouts">← Voltar aos checkouts</a>
    <CommandHeader eyebrow="COMÉRCIO · CHECKOUT" title={offer.title} description={`${orders} ${orders === 1 ? "encomenda" : "encomendas"} recebidas por este link.`} action={<a className="pill" href={"/c/" + slug}>Abrir checkout</a>}/>
    <section aria-labelledby="estado-oferta"><SectionHeading title="Disponibilidade" description="Pausar impede novas encomendas. Os pedidos já recebidos não mudam."/>
      <p id="estado-oferta"><Status value={paused ? "Pausado" : "Publicado"}/> · Revisão {offer.revision}</p>
      {stateMessage && <p role={ok(estado) ? "status" : "alert"}>{stateMessage}</p>}
      <form className="ox-offer-form" action={changeCheckoutState.bind(null, slug)}>
        <input type="hidden" name="revision" value={offer.revision}/>
        <input type="hidden" name="state" value={paused ? "published" : "paused"}/>
        <label className="check"><input type="checkbox" name="confirm" value="yes" required/> {paused ? "Confirmo que o link volta a aceitar encomendas" : "Confirmo que o link deixa de aceitar novas encomendas"}</label>
        <button>{paused ? "Reactivar checkout" : "Pausar checkout"}</button>
      </form>
      <div className="ox-offer-actions"><Copy path={"/c/" + slug}/></div>
    </section>
    <section><SectionHeading title="Condições publicadas" description="Fixas após a publicação, para não alterar pedidos já aceites. Para mudar preço ou entrega, cria um novo checkout."/>
      <p>{money(offer.price)} por unidade · Entrega {money(offer.delivery)} · Até {offer.max_qty} unidades · Bairro {offer.bairro ? "opcional" : "não pedido"}</p>
    </section>
    <section><SectionHeading title="Texto público" description="Aparece na página do comprador. Não altera o nome do produto nas encomendas."/>
      {editMessage && <p role={ok(edicao) ? "status" : "alert"}>{editMessage}</p>}
      <form className="ox-offer-form" action={editCheckout.bind(null, slug)} key={offer.revision}>
        <input type="hidden" name="revision" value={offer.revision}/>
        <label>Título de destaque (opcional)<input name="headline" maxLength={HEADLINE_MAX} defaultValue={offer.headline} placeholder={offer.title}/></label>
        <label>Descrição pública (opcional)<textarea name="description" maxLength={DESCRIPTION_MAX} rows={5} defaultValue={offer.description}/></label>
        <button>Guardar texto público</button>
      </form>
    </section>
    <section><SectionHeading title="Histórico do checkout"/>
      {history.length ? <ol>{history.map(e => <li key={e.revision}>{eventLabels[e.event]} · revisão {e.revision} · {e.created} UTC</li>)}</ol> : <p>Sem alterações desde a publicação.</p>}
    </section>
  </Frame>;
}
