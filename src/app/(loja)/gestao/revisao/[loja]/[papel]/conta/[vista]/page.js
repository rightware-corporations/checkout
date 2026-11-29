import { notFound } from 'next/navigation';
import { reviewContext } from '@/backend/review/private-data';
import { Frame } from '@/frontend/components/store-frame';
import AccountWorkspace from '@/frontend/account/account-workspace';

export const dynamic = 'force-dynamic';

const VIEWS = new Set(['adesao', 'acompanhamento', 'recuperar', 'convite', 'primeiro-uso', 'minha-conta', 'equipa', 'definicoes']);

export default async function Page({ params }) {
  const { loja, papel, vista } = await params;
  if (!VIEWS.has(vista)) notFound();
  const context = await reviewContext(loja, papel);
  return <Frame active="Resumo" review={context}><AccountWorkspace view={vista} store={loja} role={papel} /></Frame>;
}
