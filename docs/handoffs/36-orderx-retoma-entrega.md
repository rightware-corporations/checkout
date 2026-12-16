# RIGHTWARE | ORDERX — Retoma para entrega comercial
16 de Dezembro de 2026 · Uma missão contínua · Prioridade de entrega hoje

## Ponto de partida
Repositório rightware-corporations/checkout, branch feat/orderx-v13-commercial. HEAD verificado antes desta nota 3fa9006e9dd999d484b1bfd0f9f4808618d40028. Último SHA de aplicação ensaiado f4047971213e714fa0da8f119d429619c64f0fbc. Esta nota só altera documentação.

Lê AGENTS.md, handoffs 34 e 35, deploy/COMMERCIAL.md e docs/evidence/v13/OUTPUT.txt. Confirma o HEAD remoto e compara eventuais alterações antes de escrever. Preserva trabalho concorrente. Usa a branch comercial. A V1.1 em orderx-v11-demo.vercel.app é uma demo distinta. A V1.2 guarda dados no navegador. A V1.3 requer ORDERX_COMMERCIAL=1, Node 24 e SQLite persistente em instância única. Não misturar as bases nem usar o arranque antigo de Railway.

## Já ensaiado em laboratório
Build PASS e 253 testes PASS no ensaio anterior. Duas lojas, autenticação por e-mail e palavra-passe com encaminhamento por função, administrador, proprietário, atendimento, stock, financeiro, estafeta e comprador sem conta. Aprovação, códigos, subscrição manual, checkout e Order Bump, pedidos, suspensão, revogação, reinício, backup e restauro. A falha de serialização do complemento foi corrigida e o percurso voltou a passar. As dependências foram reutilizadas. Fazer uma instalação limpa na candidata final.

## Contrato do cliente
Simplificar a operação e preservar acesso único, criação conjunta de produto e checkout, pedidos simples e suporte WhatsApp Larson Boane. Ver src/frontend/components/support-link.js. Ucodefy e VendaPro são referências de utilização. Não copiar credenciais, dados ou conteúdo dessas contas.
Básico 237 MT/mês, 2 produtos activos e 60 pedidos sem complemento. Premium 697 MT/mês, 12 activos e 10.000 pedidos com complemento. Escala 1.237 MT/mês, ambos ilimitados com complemento.
Decisões de implementação a confirmar com o operador: um e-mail por conta, uma loja por proprietário, pagamento manual integral, mudança de plano após vencimento, pedidos cancelados contam, baixa de stock ao registar e reposição no cancelamento. Os limites mensais usam Maputo. A entrega directa pelo estafeta difere da custódia anterior em duas fases.

## Missão pendente por prioridade
1. Começar pela recuperação da palavra-passe e validação de identidade. Examinar src/backend/commercial/core.mjs, runtime.js, src/app/operar/route.js e src/frontend/commercial/common.js. Definir canal verificado, limitar tentativas, respostas uniformes, validade curta, uso único, revogação de sessões, testes de expiração e isolamento. Sem fornecedor configurado, validar em laboratório e registar a dependência externa. Nunca expor segredos em Git ou evidências.
2. Permitir fotografia directa no produto comercial. Hoje só aceita URL HTTPS. Ver src/app/loja/[vista]/page.js e src/app/(comprador)/c/[slug]/page.js. Validar conteúdo, formato, dimensões e tamanho no servidor. Isolar escrita por loja, conservar URLs antigas, testar mobile, persistência e restauro das imagens.
3. Avaliar gestão anterior contra a versão comercial. Mapear custódia, devoluções, conciliação, correcções, relatórios e dados a migrar. Identificar o que é necessário para a primeira entrega. Não religar repositórios de loja única sem isolamento. Não mudar a regra de baixa de stock sem decisão e testes contra duplicações.
4. Rever permissões por loja e função, protecção contra abuso do checkout, limites, registos, privacidade, expiração e pedidos abertos. Testar erros, concorrência, rejeição, reemissão de código, suspensão e restauro. Documentar riscos que exijam revisão independente.
5. Preparar pré-produção privada em alojamento autorizado com HTTPS, volume persistente, backup externo e rollback. Não usar o disco efémero da Vercel para SQLite. Se faltar alojamento, avançar com código e ensaios independentes. Não contratar infraestrutura, usar VPS, pedir instalação no PC, substituir a demo pública, fazer merge para main ou abrir produção sem autorização. Pagamentos automáticos dependem de aprovação separada.

## Fecho
Executar na cloud com bases descartáveis. Node 24, npm ci, npm run build, node --test tests/*.test.mjs e CHROMIUM apontado ao executável para python3 tests/commercial_v13_browser.py. Preservar tests/commercial_browser.py da versão anterior. Testar desktop e mobile com sessões separadas. Actualizar o handoff e publicar checkpoints pequenos sem force-push. Entregar SHA, matriz PASS/FAIL/BLOCKED/NOT_RUN, evidências sem dados reais, riscos e decisão GO/NO-GO. A V1.3 tem GO para laboratório e NO-GO para produção pública. Sem ferramentas de escrita ou execução, declarar o limite e entregar alterações verificáveis sem inventar commits ou ensaios.
