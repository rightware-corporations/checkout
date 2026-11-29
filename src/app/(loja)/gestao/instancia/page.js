import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { instanceStatus } from "@/backend/administration/instance.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Metrics } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
export default async function Page(){
  await requireSeller();
  const s=instanceStatus(db(),(await cookies()).get("seller")?.value);
  if(!s)return <Frame active="Definições"><CommandHeader title="Administração da instância" eyebrow="CONTA E ADMINISTRAÇÃO" description="Acesso reservado ao proprietário individual."/><p>Configura a conta individual antes de consultar a instância.</p><a href="/gestao/definicoes">Voltar às definições</a></Frame>;
  const c=s.configuration;
  return <Frame active="Definições"><CommandHeader title="Administração da instância" eyebrow="CONTA E ADMINISTRAÇÃO" description="Configuração efectiva e pendências desta instalação ORDERX."/><p><a href="/gestao/definicoes">Voltar às definições</a></p>
    <section><h2>Configuração do processo</h2><p>Loja única · proprietário individual. Apenas leitura. As opções são configuradas pelo operador no ambiente de execução.</p><dl>
      <dt>Modo de produção</dt><dd>{c.production?"Sim":"Não"}</dd><dt>Revisão privada</dt><dd>{c.review?"Activa":"Inactiva"}</dd>
      <dt>Activação de novas reservas</dt><dd>{c.stockEnrollment?"Permitida pela configuração":"Desactivada"}</dd><dt>Produtos já geridos por reservas</dt><dd>{s.managedProducts}</dd>
      <dt>Escrita de cobranças</dt><dd>{c.collections?"Activa":"Desactivada"}</dd><dt>Módulo estafeta</dt><dd>{c.courier?"Activo":"Desactivado"}</dd>
    </dl><p>Desactivar a activação de novas reservas não desactiva reservas existentes.</p></section>
    <Metrics metrics={[["Sessões não expiradas",s.activeSessions,"Proprietário e equipa; não equivale a utilizadores online"],["Propostas de stock",s.pendingStock,"Registos pendentes, incluindo os que possam estar obsoletos"],["Propostas financeiras",s.pendingFinance,"Registos pendentes"],["Triagens sinalizadas",s.pendingAttendance,"Encomendas abertas"],["Ocorrências de entrega",s.pendingCourier,"Em trânsito, na revisão actual"]]}/>
    <section><h2>Equipa por papel</h2>{s.roles.map(r=><article key={r.role}><h3>{r.role}</h3><p>Activos: {r.active} · Convites válidos: {r.pending} · Convites expirados: {r.expired} · Revogados: {r.revoked}</p></article>)}<p><a href="/gestao/equipa">Gerir equipa</a> · <a href="/gestao/actividade/seguranca">Histórico de segurança</a></p></section>
    <section><h2>Pendências operacionais</h2><p><a href="/gestao/equipa/correccoes">Correcções de stock</a> · <a href="/gestao/equipa/financeiro">Declarações</a> · <a href="/gestao/equipa/atendimento">Triagem</a> · <a href="/gestao/equipa/estafetas">Atribuições</a></p></section>
    <section><h2>Limites do diagnóstico</h2><p>Esta página não verifica alojamento, TLS, backups, restauro, desempenho ou aprovação comercial das funcionalidades. Não existe gestão global de lojas, faturação de planos ou telemetria externa nesta instalação.</p></section>
  </Frame>;
}
