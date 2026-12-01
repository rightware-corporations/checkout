// URL parameters select fixed copy; they are not proof of a recorded decision.
const messages = Object.freeze({
  ok: 'Decisão registada.',
  replayed: 'Decisão já registada.',
  disabled: 'Registo de cobranças desactivado.',
  stale: 'A cobrança foi alterada. Actualiza a página.',
  inactive: 'O colaborador já não está activo.',
  closed: 'A proposta já foi decidida.'
});
export function financeDecisionMessage(result) {
  return typeof result === 'string' && Object.hasOwn(messages, result)
    ? messages[result] : 'Não foi possível registar a decisão. Verifica a proposta.';
}
