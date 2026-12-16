# ORDERX R17 • Administração operacional • 16/12/2026

Continuação do handoff 44, base 46477c24b6dc0db340b91d00fe1a801eb7e0ba60 na branch work/orderx-admin-r15. Apenas laboratório, sem alterações à VEXEL, Railway ou main.

## Percursos para demonstração privada

1. Administrador → Lojas → nome da loja. Alterar nome e telefone ou enviar um aviso interno. O comerciante encontra as mensagens no Plano e o contador no Painel.
2. Comerciante → Plano → Comunicar pagamento. Submeter a referência. Administrador → Pagamentos → Conferir referência. Validar externamente o valor e a referência antes de confirmar. Recusar se não corresponder. O simples envio não concede acesso. Um pedido pendente por loja. A lista apresenta os primeiros 25, acessíveis também através da ficha de cada loja. Na apresentação utilizar exclusivamente referências fictícias.
3. Comerciante → Plano → Pedir ajuda. Administrador → Suporte → Responder → Marcar como resolvido. Uma resposta por pedido, até cinco abertos por loja. O proprietário pode marcar a resposta como lida. O atalho WhatsApp permanece disponível.
4. Administrador → Utilizadores ou Segurança → Gerir acesso. Terminar sessões, bloquear ou desbloquear uma conta comercial activada. O bloqueio individual não suspende a loja. Não permite reactivar colaboradores revogados pelo proprietário ou bloquear administradores. O desbloqueio exige novo login.
5. Administrador → Definições. Configurar horário informativo e antecedência do alerta para 3, 7, 14 ou 30 dias. Relatórios → escolher 7, 30 ou 90 dias → Exportar CSV. Agrega adesões e recebimentos por data de Maputo, excluindo referências DEMO. Não representa facturação dos comerciantes.
6. Auditoria regista autor, loja, operação e alvo. Sem conteúdo das mensagens no histórico. Tabelas adicionais platform_locks, platform_notices, platform_cases, platform_settings e platform_renewals. Sem migração destrutiva.

## Limites

Sem mudança de preços, limites ou plano durante período já pago. Sem transferência bancária, anexos de comprovativos, recibos fiscais ou envios externos automáticos. Prazos de retenção de mensagens e operação real carecem de validação. Permanecem os restantes limites de 44. Não reverter para R16 com sessões válidas sem reconciliação dos bloqueios individuais, que a versão anterior não consulta.

Build de produção e ensaio dirigido em Chromium passaram. Aguardar registo da regressão final antes de qualquer distribuição.

## Revisão de apresentação

Checkpoint 559d80fe63641e51e7b47365229f3c4b0829424d com 265 testes e regressão integral em Chromium aprovados. Após revisão das capturas, a candidata seguinte distingue visualmente a recusa da confirmação de pagamento, corrige a disposição e singular de sessões e melhora a leitura em telemóvel. Revalidação em curso.
