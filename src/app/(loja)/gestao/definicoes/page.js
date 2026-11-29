import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { storeSettings } from "@/backend/settings/repository.mjs";
import { updateStoreSettings } from "@/backend/settings/actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
const messages={ok:"Definições guardadas.",unchanged:"Nenhuma alteração necessária.",invalid:"Verifica os campos e os contactos.",stale:"As definições foram alteradas. Confere a versão actual antes de guardar.",error:"Não foi possível guardar. Tenta novamente."};
export default async function Page({searchParams}){
  await requireSeller();
  const s=storeSettings(db()), {result}=await searchParams;
  const message=typeof result==="string"&&Object.hasOwn(messages,result)?messages[result]:null;
  return <Frame active="Definições"><CommandHeader eyebrow="CONTA E ADMINISTRAÇÃO" title="Definições da loja" description="Identidade comercial, contactos internos e preferências do espaço de trabalho."/>
    <p><a href="/gestao/instancia">Administração da instância</a></p>
    <section><form action={updateStoreSettings.bind(null,s.revision)}>
      <h2>Identidade comercial</h2><label>Nome da loja<input name="name" defaultValue={s.name} maxLength={100} required/></label>
      <h2>Contactos internos</h2><p>Estes contactos ficam nesta área privada. Não são publicados nem utilizados para enviar mensagens.</p>
      <label>Telefone (opcional)<input name="phone" type="tel" defaultValue={s.phone} maxLength={24}/></label>
      <label>Email (opcional)<input name="email" type="email" defaultValue={s.email} maxLength={254}/></label>
      <h2>Preferências operacionais</h2><label>Vista inicial das notificações<select name="notification_filter" defaultValue={s.notification_filter}><option value="all">Todas</option><option value="unread">Por ler</option></select></label>
      <p>Moeda: MT · Fuso horário comercial: Maputo. Estas definições não alteram preços, cobranças, stock ou permissões.</p>
      {message&&<p role={result==="ok"||result==="unchanged"?"status":"alert"}>{message}</p>}
      <button>Guardar definições</button>
    </form>{s.updated&&<p>Última actualização: {s.updated} UTC</p>}</section>
  </Frame>;
}
