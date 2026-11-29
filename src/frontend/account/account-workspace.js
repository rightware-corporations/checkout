'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import './account.css';

const VIEWS = [
  ['adesao', 'A02', 'Pedir adesão'],
  ['acompanhamento', 'A03', 'Acompanhar adesão'],
  ['recuperar', 'B02', 'Recuperar acesso'],
  ['convite', 'B03', 'Aceitar convite'],
  ['primeiro-uso', 'B05', 'Primeiro uso'],
  ['minha-conta', 'B06', 'Minha conta'],
  ['equipa', 'C09', 'Gestão de equipa'],
  ['definicoes', 'C11', 'Definições da loja'],
];

const stores = { amora: 'Amora Cosméticos', 'casa-nala': 'Casa Nala' };

function ActionButton({ children, onClick, secondary = false, type = 'button' }) {
  return <button className={secondary ? 'ox-account-button secondary' : 'ox-account-button'} type={type} onClick={onClick}>{children}</button>;
}

function Notice({ children, tone = 'info' }) {
  return <div className={`ox-account-notice ${tone}`} role="status"><span aria-hidden="true" className="ox-account-notice-mark">{tone === 'success' ? '✓' : tone === 'error' ? '!' : 'i'}</span><span>{children}</span></div>;
}

function Field({ label, name, value, onChange, type = 'text', hint, required = false }) {
  return <label className="ox-account-field"><span>{label}{required && <em> obrigatório</em>}</span><input name={name} type={type} value={value} onChange={onChange} required={required} />{hint && <small>{hint}</small>}</label>;
}

function Header({ eyebrow, title, description }) {
  return <div className="ox-account-header"><div><p className="ox-account-eyebrow">{eyebrow}</p><h1>{title}</h1><p className="ox-account-lede">{description}</p></div><span className="ox-account-simulation">Simulação privada</span></div>;
}

function JourneyNav({ store, role, view }) {
  return <div className="ox-account-context"><div><span className="ox-account-kicker">CONTA E PLATAFORMA</span><strong>{stores[store] || store} · {role}</strong></div><nav aria-label="Destinos de conta">{VIEWS.map(([id, code, label]) => <Link key={id} href={`/gestao/revisao/${store}/${role}/conta/${id}`} aria-current={id === view ? 'page' : undefined}><b>{code}</b><span>{label}</span></Link>)}</nav></div>;
}

function Adesao({ followUp = false }) {
  const [values, setValues] = useState({ name: '', contact: '', description: '' });
  const [sent, setSent] = useState(false);
  const update = event => setValues(current => ({ ...current, [event.target.name]: event.target.value }));
  if (followUp) return <FollowUp />;
  return <>
    <Header eyebrow="A02 · ADESÃO" title="Pede espaço para a tua operação" description="Regista o contexto da tua loja para uma futura adesão. Este formulário é uma simulação de revisão, sem criação de conta ou envio externo." />
    <div className="ox-account-grid two">
      <form className="ox-account-card" onSubmit={event => { event.preventDefault(); setSent(true); }}>
        <div className="ox-account-card-title"><span className="ox-account-step">01</span><div><h2>Dados de contacto</h2><p>Usa valores fictícios para testar a jornada.</p></div></div>
        <Field label="Nome comercial" name="name" value={values.name} onChange={update} required hint="Ex.: Amora Cosméticos" />
        <Field label="Contacto de trabalho" name="contact" value={values.contact} onChange={update} required hint="A resposta real será definida mais tarde." />
        <label className="ox-account-field"><span>O que queres organizar?</span><textarea name="description" value={values.description} onChange={update} rows="4" placeholder="Pedidos, entregas e acompanhamento..." /></label>
        {sent && <Notice tone="success">Pedido registado apenas nesta demonstração. O próximo estado é “Recebido”.</Notice>}
        <ActionButton type="submit">Registar pedido simulado</ActionButton>
      </form>
      <aside className="ox-account-card ox-account-aside"><span className="ox-account-label">O QUE ACONTECE DEPOIS</span><h2>Sem promessas escondidas.</h2><p>A adesão passa por uma fila de análise. Nesta versão podes explorar os estados sem activar email, aprovação ou criação de credenciais.</p><Link className="ox-account-text-link" href="acompanhamento">Ver acompanhamento →</Link><div className="ox-account-mini-status"><b>Recebido</b><span>Estado inicial da simulação</span></div></aside>
    </div>
  </>;
}

function FollowUp() {
  const [state, setState] = useState('recebido');
  const states = { recebido: ['Recebido', 'O pedido chegou à fila de revisão.'], adicional: ['Informação adicional', 'A equipa precisa de contexto antes da decisão.'], analise: ['Em análise', 'A revisão está a decorrer no cenário.'], aprovado: ['Aprovado', 'A loja pode avançar para o primeiro uso.'] };
  return <><Header eyebrow="A03 · ACOMPANHAMENTO" title="Acompanha o pedido sem adivinhar" description="Uma linha de estado clara para saber onde ficou a adesão. A mudança abaixo é local e reversível." /><div className="ox-account-grid two"><section className="ox-account-card"><div className="ox-account-card-title"><span className="ox-account-step">02</span><div><h2>Estado actual</h2><p>Pedido AD-2026-004 · cenário de revisão</p></div></div><div className="ox-account-timeline">{Object.entries(states).map(([id, [label]]) => <button className={state === id ? 'active' : ''} key={id} onClick={() => setState(id)}><span>{state === id ? '●' : '○'}</span>{label}</button>)}</div><Notice tone={state === 'aprovado' ? 'success' : 'info'}>{states[state][1]} Estado escolhido apenas na memória do navegador.</Notice></section><aside className="ox-account-card ox-account-aside"><span className="ox-account-label">PRÓXIMO PASSO</span><h2>{state === 'aprovado' ? 'Configura a tua loja.' : 'Mantém os dados preparados.'}</h2><p>{state === 'aprovado' ? 'Explora a configuração inicial sem criar qualquer loja real.' : 'Quando houver uma decisão real, esta jornada precisará de um contrato de aprovação.'}</p><Link className="ox-account-text-link" href="primeiro-uso">Abrir primeiro uso →</Link></aside></div></>;
}

function Recuperar() {
  const [email, setEmail] = useState(''); const [status, setStatus] = useState('idle');
  return <><Header eyebrow="B02 · RECUPERAÇÃO" title="Retoma o acesso com segurança" description="Testa os estados de recuperação sem enviar mensagens nem alterar uma palavra-passe real." /><div className="ox-account-narrow ox-account-card"><div className="ox-account-card-title"><span className="ox-account-step">03</span><div><h2>Pedido de recuperação</h2><p>A resposta mantém o endereço privado, exista ou não uma conta.</p></div></div><form onSubmit={event => { event.preventDefault(); setStatus('sent'); }}><Field label="Email da conta" name="email" value={email} onChange={event => setEmail(event.target.value)} type="email" required hint="Resposta neutra: não revelamos se existe uma conta." /><ActionButton type="submit">Enviar pedido simulado</ActionButton></form>{status === 'sent' && <div className="ox-account-state-switch"><Notice tone="success">Mensagem neutra simulada. Nenhum email foi enviado.</Notice><div className="ox-account-actions"><ActionButton secondary onClick={() => setStatus('expired')}>Ver token expirado</ActionButton><ActionButton onClick={() => setStatus('done')}>Concluir demonstração</ActionButton></div></div>}{status === 'expired' && <Notice tone="error">O token expirou. Pede uma nova mensagem para recomeçar.</Notice>}{status === 'done' && <Notice tone="success">Palavra-passe actualizada apenas na simulação. A sessão real não foi alterada.</Notice>}</div></>;
}

function Convite() {
  const [status, setStatus] = useState('valid'); const [email, setEmail] = useState('colaborador@exemplo.test');
  const copy = { valid: ['Convite válido', 'O convite corresponde ao email indicado.'], expired: ['Convite expirado', 'O prazo desta ligação terminou.'], revoked: ['Convite revogado', 'O dono da loja retirou o convite antes da aceitação.'], accepted: ['Convite aceite', 'O aceite ficou registado apenas nesta sessão de revisão.'] };
  return <><Header eyebrow="B03 · CONVITE" title="Entra na equipa certa" description="Explora convites válidos e inválidos sem associar uma identidade ou conceder permissões reais." /><div className="ox-account-grid two"><section className="ox-account-card"><div className="ox-account-card-title"><span className="ox-account-step">04</span><div><h2>Convite para atendimento</h2><p>Amora Cosméticos · Atendimento</p></div></div><Field label="Email convidado" name="invite-email" value={email} onChange={event => setEmail(event.target.value)} type="email" required /><div className="ox-account-segmented" role="group" aria-label="Estado do convite">{['valid', 'expired', 'revoked'].map(id => <button className={status === id ? 'active' : ''} key={id} onClick={() => setStatus(id)}>{copy[id][0]}</button>)}</div><Notice tone={status === 'valid' || status === 'accepted' ? 'success' : 'error'}>{copy[status][1]} Alteração local, sem convite enviado.</Notice>{status === 'valid' && <ActionButton onClick={() => setStatus('accepted')}>Aceitar demonstração</ActionButton>}</section><aside className="ox-account-card ox-account-aside"><span className="ox-account-label">REGRA DE SEGURANÇA</span><h2>Identidade divergente bloqueia.</h2><p>Um convite real deve confirmar o email, prazo e loja antes de qualquer associação.</p><Link className="ox-account-text-link" href="equipa">Ver gestão de equipa →</Link></aside></div></>;
}

function PrimeiroUso() {
  const steps = [['identidade', 'Identidade da loja', 'Nome e contacto de referência'], ['entrega', 'Entrega', 'Província e taxa de demonstração'], ['conclusao', 'Concluído', 'Pronto para explorar o painel']]; const [current, setCurrent] = useState(0);
  return <><Header eyebrow="B05 · PRIMEIRO USO" title="Configura o essencial, por ordem" description="Um percurso de entrada curto, retomável e explícito. Nada é gravado no servidor nesta demonstração." /><div className="ox-account-card"><div className="ox-account-progress" aria-label="Progresso do primeiro uso">{steps.map(([id, label], index) => <button key={id} className={index === current ? 'active' : index < current ? 'done' : ''} onClick={() => setCurrent(index)}><span>{index < current ? '✓' : `0${index + 1}`}</span>{label}</button>)}</div><div className="ox-account-onboarding"><span className="ox-account-label">PASSO {String(current + 1).padStart(2, '0')}</span><h2>{steps[current][1]}</h2><p>{steps[current][2]}. O estado fica apenas na memória deste ecrã.</p><div className="ox-account-placeholder"><strong>{current === 0 ? 'Amora Cosméticos' : current === 1 ? 'Maputo · 100,00 MT' : 'Tudo pronto para a demonstração'}</strong><span>Dados fictícios de revisão privada</span></div><div className="ox-account-actions">{current > 0 && <ActionButton secondary onClick={() => setCurrent(value => value - 1)}>Anterior</ActionButton>}{current < steps.length - 1 ? <ActionButton onClick={() => setCurrent(value => value + 1)}>Guardar e continuar</ActionButton> : <Notice tone="success">Primeiro uso concluído apenas no cenário local.</Notice>}</div></div></div></>;
}

function MinhaConta() {
  const [saved, setSaved] = useState(false); const [name, setName] = useState('Rita Mucavele'); const [contact, setContact] = useState('rita@exemplo.test');
  return <><Header eyebrow="B06 · MINHA CONTA" title="Mantém os teus dados sob controlo" description="Perfil, contacto e palavra-passe com confirmação clara. A alteração abaixo nunca toca na sessão real." /><div className="ox-account-grid two"><form className="ox-account-card" onSubmit={event => { event.preventDefault(); setSaved(true); }}><div className="ox-account-card-title"><span className="ox-account-step">06</span><div><h2>Perfil simulado</h2><p>Dono da loja · último acesso ilustrativo hoje</p></div></div><Field label="Nome completo" name="full-name" value={name} onChange={event => setName(event.target.value)} required /><Field label="Email de contacto" name="account-contact" value={contact} onChange={event => setContact(event.target.value)} type="email" required /><Field label="Nova palavra-passe" name="password" value="" onChange={() => {}} type="password" hint="Nunca preenchida ou armazenada nesta demonstração." />{saved && <Notice tone="success">Alterações mostradas como guardadas localmente. A conta real permanece intacta.</Notice>}<ActionButton type="submit">Guardar simulação</ActionButton></form><aside className="ox-account-card ox-account-aside"><span className="ox-account-label">SESSÃO</span><h2>Vendedor único</h2><p>O acesso efectivo continua a ser protegido pelo percurso operacional existente. Esta área não muda autenticação.</p><Link className="ox-account-text-link" href="recuperar">Precisas de recuperar acesso? →</Link></aside></div></>;
}

function Equipa() {
  const [members, setMembers] = useState([{ name: 'Rita Mucavele', email: 'rita@exemplo.test', role: 'Dona', status: 'Activo' }, { name: 'Nelson Paulo', email: 'nelson@exemplo.test', role: 'Atendimento', status: 'Activo' }, { name: 'Joana Costa', email: 'joana@exemplo.test', role: 'Financeiro', status: 'Convite pendente' }]);
  return <><Header eyebrow="C09 · EQUIPA" title="Uma equipa com papéis legíveis" description="Consulta membros e estados do convite. As acções são locais e não concedem RBAC real." /><div className="ox-account-grid two"><section className="ox-account-card"><div className="ox-account-card-title"><span className="ox-account-step">09</span><div><h2>Membros da loja</h2><p>{members.length} registos fictícios · último evento hoje</p></div></div><div className="ox-account-members">{members.map((member, index) => <article key={member.email} className="ox-account-member"><div className="ox-account-avatar" aria-hidden="true">{member.name.split(' ').map(part => part[0]).join('').slice(0, 2)}</div><div><strong>{member.name}</strong><span>{member.email}</span></div><div className="ox-account-member-meta"><b className={member.status === 'Activo' ? 'good' : 'pending'}>{member.status}</b><span>{member.role}</span></div>{member.status === 'Convite pendente' && <ActionButton secondary onClick={() => setMembers(items => items.map((item, itemIndex) => itemIndex === index ? { ...item, status: 'Convite revogado' } : item))}>Revogar local</ActionButton>}</article>)}</div></section><aside className="ox-account-card ox-account-aside"><span className="ox-account-label">PRÓXIMA DECISÃO</span><h2>Convidar sem enviar.</h2><p>O convite real será definido com papéis, expiração e confirmação de identidade. Nesta versão mostramos apenas os estados.</p><Link className="ox-account-text-link" href="convite">Testar convite →</Link></aside></div></>;
}

function Definicoes() {
  const [saved, setSaved] = useState(false); const [store, setStore] = useState('Amora Cosméticos'); const [province, setProvince] = useState('Maputo');
  return <><Header eyebrow="C11 · DEFINIÇÕES" title="Define a identidade da tua loja" description="Nome, região e entrega formam uma base clara. Guardar é uma simulação protegida, não uma escrita de produção." /><div className="ox-account-grid two"><form className="ox-account-card" onSubmit={event => { event.preventDefault(); setSaved(true); }}><div className="ox-account-card-title"><span className="ox-account-step">11</span><div><h2>Identidade e entrega</h2><p>Valores ilustrativos para revisão de interface.</p></div></div><Field label="Nome da loja" name="store-name" value={store} onChange={event => setStore(event.target.value)} required /><label className="ox-account-field"><span>Província de operação</span><select value={province} onChange={event => setProvince(event.target.value)}><option>Maputo</option><option>Gaza</option><option>Inhambane</option></select></label><Field label="Entrega fixa (MT)" name="delivery" value="100,00" onChange={() => {}} hint="Regra comercial existente; não é alterada aqui." />{saved && <Notice tone="success">Definições mostradas como guardadas localmente. A loja real não foi modificada.</Notice>}<ActionButton type="submit">Guardar simulação</ActionButton></form><aside className="ox-account-card ox-account-aside"><span className="ox-account-label">ESTADO</span><h2>Pronto para rever</h2><p>Um erro de servidor real deve permitir recuperar sem perder os dados. Aqui podes submeter novamente sem efeitos externos.</p><Link className="ox-account-text-link" href="minha-conta">Voltar a minha conta →</Link></aside></div></>;
}

export default function AccountWorkspace({ view, store, role }) {
  const page = useMemo(() => ({ adesao: <Adesao />, acompanhamento: <Adesao followUp />, recuperar: <Recuperar />, convite: <Convite />, 'primeiro-uso': <PrimeiroUso />, 'minha-conta': <MinhaConta />, equipa: <Equipa />, definicoes: <Definicoes /> }[view]), [view]);
  return <div className="ox-account"><JourneyNav store={store} role={role} view={view}/>{page || <Notice tone="error">Destino não encontrado nesta frente.</Notice>}</div>;
}
