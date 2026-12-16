# ORDERX — Handoff 37 | Retoma comercial / auditoria estática
16/12/2026. Checkpoint documental; não altera a aplicação.
Base remota verificada: f79df8e8699a9310e81af00a00333204fa5bc263.
Última aplicação ensaiada (histórico): f4047971213e714fa0da8f119d429619c64f0fbc.
Handoff 36, AGENTS.md, handoffs 34/35, OUTPUT.txt e COMMERCIAL.md lidos. A comparação entre o SHA ensaiado e a base mostra exclusivamente documentação. GitHub declara pull/push; não confundir com capacidade de executar o projecto.
Ambiente cloud disponível: Node 22.16.0, npm 10.9.2, Chromium presente. Git ls-remote falhou por resolução DNS. Não foi possível obter a toolchain Node 24, dependências Next 16.4.6 ou os guias locais exigidos por AGENTS.md. Sem build nem novo ensaio de aplicação. Não houve instalação no computador do operador.

## Estado da missão
| Frente | Estado | Observação |
|---|---|---|
| F01 | PASS parcial | Auditoria estática de núcleo, rota de operações, acesso, catálogo, checkout, planos, recibo, backup e arranque. Não é auditoria integral de todas as rotas. |
| F02 | FAIL funcional / BLOCKED implementação | Recuperação e canal de identidade verificado não existem. |
| F03 | FAIL funcional / BLOCKED implementação | Apenas URL HTTPS; upload directo não existe. |
| F04 | PASS inventário parcial / NOT_RUN migração | Código anterior preservado; reconciliação por loja ainda necessária. |
| F05 | FAIL gate / NOT_RUN regressão | Lacunas de limitação de abuso, concorrência de credenciais, auditoria e continuidade de pedidos. |
| F06 | NOT_RUN | Não houve execução browser nem novas capturas. |
| F07 | PASS análise / BLOCKED produção | SQLite exige instância única e volume durável; Vercel Hobby não permite uso comercial; PostgreSQL exige adaptação. |
| F08 | NOT_RUN / BLOCKED entrega pública | 253/253 e build são evidência anterior; nova instalação, regressão e restauro ainda não executados. |

## Observações verificadas no código
- Os três planos correspondem ao contrato. Sessão com cookie HttpOnly, SameSite Lax, Secure em HTTPS e validação exacta de Origin no POST. Checkout calcula montante e stock no servidor, usa transacção e verifica loja. Recibo comercial mostra referência e montante, não contactos.
- Revisão de recuperação, throttling, atomicidade de autenticação e idempotência de pedido necessária antes da abertura. Revisão de continuidade de pedidos já aceites após expiração e suspensão. Não modificar regras comerciais sem registar a decisão.
- F02: adicionar desafio de recuperação separado de convites, hash, expiração curta, utilização única, resposta uniforme, revogação de todas as sessões, auditoria sem segredos, canal verificado e limite de tentativas. Sem fornecedor confirmado, não abrir recuperação pública. Administrador exige procedimento de recuperação independente.
- F03: manter URL legada; adicionar upload por proprietário autenticado com controlo de tamanho antes do parsing, descodificação real, dimensões limitadas, re-encoding JPEG/PNG/WebP sem metadados, rejeição SVG e formatos indevidos; persistência e backup/restore das fotografias. Decidir BLOB SQLite para piloto ou armazenamento de objectos para PostgreSQL, com quotas e remoção segura.
- F04: inventário anterior inclui clientes, cobranças, encomendas/exportar, entregas, equipa/correccoes, relatórios/exportar, stock/exportar, actividade/seguranca e notificacoes. Não ligar repositórios de loja única ao comercial. Reconciliar custódia, conciliação, devolução/correcção, relatórios e auditoria com shop e papel. Manter UX simples.
- F06: validar seis perfis autenticados e comprador, separação de sessões, acesso directo a rotas antigas, formulários válidos e inválidos, mobile 390, tablet 820, desktop 1440, estados vazios e erros, suporte e capturas fictícias. Reutilizar o ensaio existente sem o apagar.
- F07: runtime.js rejeita VERCEL explicitamente. Não remover a guarda para forçar SQLite em disco efémero. Preservar adaptador SQLite. Proposta PostgreSQL/Neon: repositórios async, migrações, transacções com locks/updates condicionais, quotas concorrentes, chaves e constraints por loja, pooling, backup/restore e testes de paridade. Não provisionado. Vercel Hobby é não comercial (https://vercel.com/docs/plans/hobby e https://vercel.com/legal/terms); funções não oferecem disco durável (https://vercel.com/docs/functions/runtimes). Não foi aprovado alojamento alternativo gratuito.
- F08: Node 24, npm ci, npm run build, node --test tests/*.test.mjs, CHROMIUM e python3 tests/commercial_v13_browser.py; backup, restauro, reinício, troca de instância, segurança e evidência por SHA exacto.

## Decisão
GO histórico apenas para laboratório no SHA acima. NO-GO comercial público. Nenhum novo teste dinâmico, captura, correcção runtime, merge, deployment, cobrança ou provisionamento realizado. O checkpoint não substitui a validação. Não apagar o histórico, nem a demo V1.1. Prosseguir directamente com F02 quando existir ambiente Node 24 e guias Next acessíveis; continuar tarefas independentes sempre que possível.
