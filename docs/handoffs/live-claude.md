# LIVE — Claude Code · REL-01
Branch `feat/orderx-full-integration` · HEAD inicial `5810c69` · checkpoints `9c00238`, `94d81d7`, `799ac42` · Node v24.22.3.

## Estado: REL-01 PASS local em modo produção. Sem host, sem deploy, sem custos.

### Alterações (só ficheiros REL-01)
- `src/app/page.js`: landing sem Amora/ENC-100x/Superadmin/demonstrações; único destino `/gestao`; 3 passos e FAQ verificados contra o código (foto opcional, pagamento fora da ORDERX).
- `src/app/icon.svg`: ícone da marca (eliminava 404 de favicon que reprovava `commercial_browser.py`).
- **Maqueta:** `public/maqueta` → `review/maqueta`, `public/manus-routes.json` → `review/manus-routes.json`, `review/brand` symlink → `../public/brand`. Servidos só com `NODE_ENV=development` por `src/app/maqueta/[[...path]]/route.js` e `src/app/manus-routes.json/route.js` (`src/backend/review/dev-assets.js`: tipos permitidos, contenção de traversal).
  Motivo: o `proxy` do Next (checkpoint 1) **não** interceptava `/%6Daqueta/index.html` nem `/maqueta%2Findex.html` → maqueta servida em produção. Proxy removido.
- `tests/maqueta_browser.py`, `tests/primeiro_link_browser.py`: caminho por omissão `review/maqueta/index.html`.
- `next.config.mjs`: nosniff, X-Frame-Options DENY, Referrer-Policy, HSTS (prod), sem x-powered-by.
- `scripts/preflight-production.mjs` (`npm run preflight`): Node 24, node:sqlite, NODE_ENV=production, ORDERX_REVIEW off, senha ≥20, CHECKOUT_DB absoluto fora da release e dir 0700, maqueta fora de public, build presente.
- `deploy/runtime.env.example`, `deploy/Caddyfile` (TLS automático, bloqueio redundante de /maqueta e /manus-routes.json).
- `AGENTS.md`: gerado automaticamente por `next dev` 16.4.6; versionado para não sujar a árvore.
- `src/frontend/components/order-demo.js` deixou de ser usado; não apagado.

### Comandos e resultados (HEAD `799ac42`)
| Comando | Resultado |
|---|---|
| `npm ci` + `npm run build` (Node 24.22.3) | PASS |
| `node --test tests/*.test.mjs` | 28/28 PASS |
| `npm run preflight` sem env / com env de produção | FAIL esperado / PASS |
| `next start` + 11 sondas (maiúsculas, `%6D`, `%2F`, `%2e`, `..%2F`, `/gestao/revisao`) | 404 sem conteúdo, 0 falhas |
| landing prod: grep maqueta/amora/ENC-100/superadmin/demonstra | 0 ocorrências; sem overflow 390/1440 |
| `tests/commercial_browser.py` em `next start` (login → produto → 2 checkouts → compra 2098 MT → ref → estado) | PASS, 0 erros consola |
| reinício do servidor com mesma `CHECKOUT_DB` | encomenda e estado persistidos PASS |
| cookie `seller` | HttpOnly, Secure, SameSite=Lax PASS; senha errada rejeitada |
| `next dev`: `/maqueta/index.html`, `dados.js`, css, `/manus-routes.json` | 200; navegação maqueta sem erros |
| `tests/maqueta_browser.py`, `tests/primeiro_link_browser.py` (file://) | PASS |
Não executados: `run_cod02_gate.py`, suites de revisão (dono Work/ChatGPT).

### Opção de disponibilização mais rápida (sem nova pesquisa; base `docs/ox-del-01-readiness` dc0839a)
VM Linux única (opção DigitalOcean 2 GiB do pacote Work) + Caddy (TLS automático) + systemd `orderx.service` + SQLite em `/var/lib/orderx` com backup `snapshot.py`/age, seguindo `docs/entrega/03-operacao.md`. Antes de `systemctl start`: `npm run preflight` com `/etc/orderx/runtime.env`. Alternativa sem gestão de host: Render + Persistent Disk (CHECKOUT_DB=/var/data/checkout.sqlite). **Requer autorização do operador: contratação, domínio/DNS, segredo, destino de backup.** Nada foi contratado nem aberto.

### Próxima acção
ChatGPT/integração: fixar SHA final; operador: autorizar host+domínio; executar 03-operacao + 04-smoke no destino.

---
## FULL-QA-03 · inventário persistente · PASS
Entrada `e922bdd` (contém baseline `5cce224`; reservas não activadas). **Repetido no HEAD `511d86c` (inclui relatórios Work `2368cc2`): 42/42 unit, build, stock write+reinício+verify e comercial PASS.** Node v24.22.3, DB descartável em scratchpad, `next start` (NODE_ENV=production). Nenhuma alteração a backend de stock, encomendas ou relatórios.

### Ficheiros próprios
- `tests/inventory_browser.py` (novo): fase `write` e fase `verify` após reinício; confere UI e `inventory_movements` (só leitura).
- `deploy/orderx.service` (novo): modelo actualizado com `ExecStartPre` = preflight + endurecimento adicional; resolve a lacuna "o modelo histórico não executa preflight" de `docs/entrega/00-integracao.md`.
- `scripts/preflight-production.mjs`: **defeito próprio corrigido** — o valor-modelo de `deploy/runtime.env.example` passava a validação; agora é recusado.

### Resultados efectivos
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | 42/42 PASS, 0 fail/skip |
| `npm ci` + `npm run build` | PASS (`/gestao/stock` dinâmica) |
| Convidado `/gestao/stock` e ficha do produto | redirecção para login (curl 307), sem nome de produto nem saldo |
| Convidado reenvia o POST da server action capturado, sem cookie | HTTP 200 (redirect RSC), saldo e histórico inalterados |
| Produto novo → saldo inicial 10 → +5 → −2 | 13 unidades; histórico 3 (Saída −2, Entrada +5, Saldo inicial +10); DB `opening 10/10, adjustment 5/15, adjustment -2/13` |
| Saída −14 | alerta "Movimento fora dos limites de saldo.", saldo 13, 3 movimentos |
| Reinício do servidor, mesma DB | saldo 13, 3 movimentos, `/gestao/stock` "13 unidades físicas" PASS |
| `tests/commercial_browser.py` (mesmo servidor) | PASS, sem erros consola — sem regressão |
| `/maqueta/index.html`, `/%6Daqueta/...`, `/manus-routes.json` | 404 |
| `systemd-analyze verify` de `deploy/orderx.service` (caminhos adaptados) | PASS |
| preflight com env-modelo / com segredo aleatório | FAIL esperado / PASS |
NOT_RUN: `caddy validate` (Caddy não instalado), S1–S7 no destino, concorrência real, migração sobre cópia da DB real, reservas (não ligadas ao runtime).

### Para o ChatGPT
Sem defeitos no inventário. Observações: (1) o teste usa senha com "password"; o preflight de produção rejeita esse padrão — usar segredo aleatório; (2) o seletor `role=alert` colide com o anunciador de rotas do Next — limitar testes à secção.

### Disponibilização (sem contratar, sem abrir)
Release: SHA final da branch. No host autorizado: `docs/entrega/03-operacao.md` com `deploy/orderx.service`, `deploy/Caddyfile`, `/etc/orderx/runtime.env` a partir de `deploy/runtime.env.example` (0600, segredo `openssl rand -base64 32`), `/var/lib/orderx` 0700. Depois S1–S7 de `04-smoke-aceite.md` e, para stock, repetir 10/+5/−2/−14/reinício com produto sintético. Pendente autorização: host, domínio/DNS, destino de backup.

---
## FULL-QA-04 · reservas, custódia e concorrência · PASS
Entrada `19e99fb`. Node v24.22.3, `next start` (NODE_ENV=production), DB descartável em scratchpad; flag `ORDERX_ENABLE_STOCK_MANAGEMENT=1` apenas nesse servidor. Nenhuma DB real tocada; nenhuma regra de negócio alterada.

### Ficheiros próprios
- `tests/stock_reservation_browser.py` (novo): fase `flag-on` (22 verificações) e `flag-off` (2). Confere UI e DB (só leitura). Captura os POST reais de server actions, aborta-os e reenvia-os como convidado (e, quando relevante, como vendedor com formulário obsoleto/alterado), comparando snapshot integral das 6 tabelas.
- `tests/stock_concurrency_processes.mjs` (novo): N processos, cada um com ligação `DatabaseSync` própria, partida sincronizada, `submitOrder` real, sobre **cópia** da DB descartável.
- `deploy/runtime.env.example`: `ORDERX_ENABLE_STOCK_MANAGEMENT=0` explícito. `scripts/preflight-production.mjs`: indica `stock_enrolment=off|ENABLED` (não bloqueia).

### Resultados efectivos
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | 56/56 PASS, 0 fail/skip |
| `npm ci` + `npm run build` | PASS |
| Activação sem saldo físico | formulário ausente |
| Saldo inicial 5; encomenda em modo manual | sem reserva |
| Activação com encomenda antiga aberta | recusada ("Resolve primeiro…"); após cancelar a antiga, activada só para o produto A |
| Encomenda antiga após activação | "anterior à activação", sem reserva retroactiva, sem selector de estado |
| Dois links do mesmo produto, 2+2 un. | físico 5, reservado 4 |
| 3.ª encomenda 2 un. (disponível 1) | recusada, mensagem ao comprador, nenhuma linha em `orders`, sem reserva |
| Retirada manual −2 (físico 3 < reservado 4) | recusada ("Não podes retirar unidades já reservadas.") |
| Vendedor reenvia `changeState` com ref de encomenda gerida | sem alteração |
| Expedição → retorno → expedição → entrega | in_transit/Em processamento → reserved → in_transit → consumed/Entregue; baixa única "Entrega confirmada: ref"; físico 3, reservado 2; 4 eventos |
| Cancelamento na loja | released/Cancelada; reservado 0, físico inalterado |
| Reenvio de formulário de custódia obsoleto | sem alteração |
| Convidado reenvia `saveInventory`, `enrollStock`, `changeState`, `changeCustody` sem cookie | HTTP 200 (redirect RSC), snapshot integral inalterado |
| 10 contextos browser simultâneos, stock 3, 1 un. cada | 3 criadas, 7 recusadas, reservado 3 = físico |
| 12 processos / 12 ligações SQLite, disponível 4 (×3 execuções) | 4 criadas, 8 `stock_insufficient`, sem sobrevenda, 3/3 PASS |
| Produto manual: vende 3 un. com físico 1 | criado, sem reserva (comportamento anterior preservado) |
| Reinício sem flag | formulário de activação ausente; POST do vendedor recusado; os 3 produtos já inscritos continuam geridos |
| `tests/commercial_browser.py` com flag ligada e com flag desligada | PASS ×2 |
| `/gestao/stock`, `/gestao/encomendas` convidado; `/maqueta`, `/%6Daqueta` | 307 login; 404 |

### Para o ChatGPT (sem defeitos bloqueantes)
1. Contenção: a serialização depende de `BEGIN IMMEDIATE` + `busy_timeout=5000`; sob espera >5 s `submitOrder` lança `SQLITE_BUSY` e o comprador recebe erro genérico (não observado; 12 processos OK).
2. Activação é irreversível e sobrevive à flag desligada (confirmado) — decisão H-STOCK-01 deve aceitar isto explicitamente.
3. Respostas HTTP 200 a POST sem sessão são o redirect RSC para `/gestao`; nenhuma acção é executada.

NOT_RUN: migração/activação sobre cópia da DB real (inexistente nesta sessão), S1–S7 no host, mobile visual. Sem deploy, sem contratação.

---
## OX-REL-02 · Final Delivery Readiness · candidato `25754005534c788a760399dd80eea2dcbef7992d` · PASS
Validado num worktree destacado no SHA exacto (não afectado por commits posteriores). Node v24.22.3, `next start`, DB descartável, `ORDERX_ENABLE_STOCK_MANAGEMENT=0`. Sem alterações ao código da aplicação nem a regras de negócio.

| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | 57/57 PASS, 0 fail/skip |
| `npm ci` + `npm run build` | PASS (`/gestao/clientes`, `/gestao/clientes/[ref]`) |
| preflight com env de produção | PASS `stock_enrolment=off` |
| Clientes: mesmo nome em `841111111`, `+258 84 111 1111`, `258-841111111` | 1 ficha, 3 encomendas, total 3300 MT na DB |
| Clientes: outro nome no mesmo telefone | ficha separada; ambas marcadas "Telefone partilhado"; ficha da Ana não mostra a encomenda do Carlos |
| Ficha → detalhe da encomenda; ref inexistente | navega; 404 |
| Convidado `/gestao/clientes` e ficha | redirecção login, sem nome/telefone no corpo |
| `tests/commercial_browser.py` | PASS |
| Visual 390 e 1440: landing, login, checkout comprador, recebido, resumo, produtos, produto, checkouts, encomendas, encomenda, clientes, ficha, stock (24 capturas) | sem overflow horizontal, sem erros de consola; revisão manual das capturas OK |
| Exposição | `/maqueta`, `%6Daqueta`, `/manus-routes.json`, `/gestao/revisao` 404; privadas 307 |
| Backup a quente (`snapshot.py` + age) → sha256 → decifrar → integridade/FK → arranque sobre cópia | PASS; 6/6 encomendas e 2/2 produtos; link restaurado 200; backup 0,2 s, restauro+arranque 1,3 s |
| `deploy/orderx-backup.sh` ×3 com KEEP=2 | ficheiros 0600, retenção aplicada, `LAST_OK` |
| `systemd-analyze verify` orderx-backup.service/.timer | PASS |
| `deploy/smoke.sh` contra o candidato (HTTP local) | 16/16 PASS (verificações TLS/HSTS só correm com https://) |

### Para o ChatGPT (não bloqueante, não corrigido — candidato congelado)
- P2 copy: login `src/app/(loja)/gestao/page.js:24` "Explorar a demonstração pública →" aponta para `/#percurso` ("Como funciona"); não existe demonstração pública. Sugestão: "Como funciona a ORDERX →". Corrigir só num candidato seguinte.
- Ficha de cliente mostra no cabeçalho o telefone no formato do pedido mais recente (ex.: `+258 84 111 1111`); aceitável.

### Pacote de instalação — completo
`docs/entrega/` (00–04, snapshot.py, modelos históricos) + `deploy/`: `INSTALL.md` (procedimento mais curto, 7 passos, 30–45 min), `orderx.service` (preflight em cada arranque), `Caddyfile` (TLS automático), `runtime.env.example` (stock 0), `orderx-backup.sh/.service/.timer` (backup horário cifrado), `smoke.sh` (S1/S2 automáticos, não destrutivo). `caddy validate` e S1–S7 no destino NOT_RUN (sem host).

Bloqueios para disponibilizar: autorização de VM (ou Render), domínio/DNS, destino externo de backup e custódia da chave privada age. Nada contratado nem publicado.

---
## FULL-C03.B · gestão avançada de checkouts · PASS
Entrada `9ba479d`; **reconfirmado no HEAD integrado `9ed5bfc` (inclui notificações GPT `3c510eb`): 78/78 unit, build, lifecycle Chromium e comercial PASS.** Node v24.22.3, `next start` (NODE_ENV=production), DBs descartáveis, `ORDERX_ENABLE_STOCK_MANAGEMENT=0`. Sem deploy.

### Modelo
- Termos publicados em `links` (título, preço, entrega, máximo, bairro) **imutáveis**: encomendas e histórico continuam a ler o título e valores originais. Para mudar preço/entrega cria-se novo checkout (texto na UI).
- `offer_settings(slug, state published|paused, headline ≤120, description ≤1000, revision ≥1, updated)` + `offer_events(slug, event pause|resume|edit, revision, actor seller-session)`; SQL em `src/backend/catalog/offers.mjs`, executado dentro do `ensureCatalog` (migração aditiva, backfill de links existentes como `published`, idempotente). Novas publicações (catálogo e legado) registam a oferta na mesma transacção.
- Revisão optimista: cada pausa/reactivação/edição exige a revisão renderizada; obsoleta → `stale`, sem escrita.
- `submitOrder`: dentro do mesmo `BEGIN IMMEDIATE`, **depois** do replay e **antes** do insert → `paused` sem escrita. Replay idêntico de pedido aceite continua a devolver a ref; payload diferente continua `conflict`. Base sem tabela nova → comporta-se como publicado.
- Não implementado (sem regra aprovada): rascunho, províncias elegíveis, taxas, edição de termos publicados.

### Ficheiros
`src/backend/catalog/offers.mjs` (novo), `catalog/repository.mjs`, `checkouts/actions.js` (`changeCheckoutState`, `editCheckout`, ambos `requireSeller`), `orders/submission.mjs`, `orders/actions.js` (`erro=pausado`), `app/(loja)/gestao/checkouts/[slug]/page.js` (novo: disponibilidade com confirmação, condições fixas, texto público, histórico), `checkouts/page.js` (estado Publicado/Pausado, Gerir), `checkouts/layout.js` + `frontend/components/checkouts.css` (novos), `app/(comprador)/c/[slug]/page.js` (headline/descrição, página pausada sem formulário). Testes: `tests/offer_lifecycle.test.mjs` (8), `tests/checkout_lifecycle_browser.py` (10 verificações).

### Resultados
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | 72/72 PASS (64 + 8) |
| `npm run build` | PASS (`/gestao/checkouts/[slug]`) |
| Unit: migração idempotente, estados, revisão, limites, termos/encomendas intactos, pausa rejeita sem escrita, replay/conflict após pausa, reactivação | PASS |
| Unit: pausa por **outra ligação** enquanto encomenda detém o lock → pausa bloqueada até commit; encomenda seguinte `paused` | PASS |
| Chromium: publicado rev 1 → headline/descrição no comprador; título publicado inalterado | PASS |
| Comprador com formulário aberto, vendedor pausa, comprador submete | recusada, aviso "Nenhum pedido foi criado", 0 linhas novas |
| Replay do POST aceite após pausa | mesma ref, snapshot das 4 tabelas inalterado, recibo 720 MT válido |
| Ficha da encomenda | mantém "Óleo C03B" (não a headline) |
| Dois separadores na mesma revisão: um reactiva, outro guarda texto | recusado (stale), texto preservado; pausa obsoleta reenviada pelo vendedor sem efeito |
| Convidado reenvia pausa/edição; abre gestão | sem alteração; login |
| Reactivação | nova encomenda aceite; histórico edit/resume/pause/edit; revisão 5 |
| Pausa e encomenda disparadas em simultâneo (×3 execuções) | estado final pausado; encomenda existe sse comprador recebeu ref; seguinte recusada |
| Regressões `commercial_browser.py` e `release_customers_visual_browser.py` (DB nova) | PASS |
| Visual 390/1440 (comprador activo/pausado, gestão, lista) | sem overflow nem erros de consola; **corrigido** botão "Copiar link" ilegível (texto #173b80 sobre azul da secretária; agora #2155d6 sobre branco) e textarea monoespaçada; plural "1 checkout" |

### Para o ChatGPT
- Nenhum ficheiro do shell, persistência central, finanças, custódia ou notificações alterado. A migração vive no `ensureCatalog`.
- O dashboard/relatórios não mostram o estado da oferta; se quiseres, leiam `offer_settings.state` (default `published`).
- Decisões pendentes: rascunho não público, províncias elegíveis, edição de termos (exigiria versionamento de oferta).

---
## FULL-OPS-01 · central de entregas `/gestao/entregas` · PASS
Entrada `f3a9c3f`. Node v24.22.3. **Base integrada confirmada antes das alterações: 88/88 PASS.** Sem alterações a identidade, sessões, persistência central, shell, RBAC ou motor de custódia. Sem deploy.

### Implementação (só leitura)
- `src/backend/deliveries/queries.mjs`: uma linha derivada por encomenda; etapa vem de `stock_reservations.state` (reserved→por preparar, in_transit→em trânsito, consumed→entregue, released→cancelada) quando a encomenda tem reserva; caso contrário só do estado da encomenda (Recebida/Em processamento→por preparar, Entregue, Cancelada) — **modo manual nunca aparece em trânsito**. Retornos = encomendas com ≥1 `return_confirmed`. Histórico = `stock_custody_events` (expedição, retorno, entrega, cancelamento) com produto/cliente/local. Nenhuma tabela, estado, regra ou movimento novo; sem estafetas/atribuições.
- Filtros: etapa (fila, por preparar, em trânsito, entregues, retornos, canceladas, todas), pesquisa (ref, nome, produto, cidade, telefone sem espaços; `%`/`_` escapados), província, registo (custódia registada / manual). Valores desconhecidos → fila. Fila ordena trânsito primeiro, depois mais antigas; limite 200 com aviso.
- `src/app/(loja)/gestao/entregas/page.js` + `entregas.css`: separadores com contagens, filtros GET, lista com link para `/gestao/encomendas/[ref]`, histórico das últimas 50. `requireSeller`. Reutiliza `fila.css` das encomendas.

### Resultados
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | 93/93 PASS (88 + 5 em `tests/deliveries.test.mjs`) |
| `npm run build` | PASS (`ƒ /gestao/entregas`) |
| Unit (motor real: submitOrder + transitionReservation + recordOrderState) | etapas, contagens, ordenação, filtros, LIKE escapado, histórico, só leitura (snapshot de 5 tabelas), base sem tabelas de custódia |
| Chromium `tests/deliveries_browser.py` (flag stock=1 só na DB descartável) | 9/9: convidado→login; vazio; 6 encomendas + 6 eventos via UI real; contagens 4/3/1/1/1/1/6; trânsito primeiro; manual "Modo manual · Recebida"; cada separador exacto; pesquisa/filtros; histórico ordenado; links para detalhe; navegação sem escrita; 1440/390 sem overflow nem erros de consola |
| `commercial_browser.py` (flag 0) | PASS |

### Para o ChatGPT (shell é teu)
- Falta entrada de navegação: sugerido `["Entregas","/gestao/entregas","truck"]` em `store-frame.js`, secção Operação. A página usa `Frame active="Encomendas"` até lá.
- Opcional: link "Central de entregas" a partir de `/gestao/encomendas`.

---
## FULL-QA-08 · identidade, equipa e autorização · PASS com 1 achado
Entrada `27e690f`; **reexecutado no HEAD `05755b3` (propostas de stock do pessoal, GPT): 105/105 unit, build e 14/14 blocos Chromium/HTTP PASS em 2 execuções com DB nova.** Node v24.22.3, `next start` (NODE_ENV=production), DB descartável; `ORDERX_ENABLE_STOCK_MANAGEMENT=1` e `ORDERX_ENABLE_COLLECTIONS=1` **só nesse servidor**, para existirem todos os formulários privados a capturar. Proprietário criado/rodado pelo CLI oficial `scripts/configure-owner.mjs` com credenciais aleatórias só no processo de teste (env, nunca argv/log). Nenhum código de produção alterado; nenhuma regra de autorização alterada.

| # | Verificação | Resultado |
|---|---|---|
| 1 | `node --test tests/*.test.mjs` | **99/99 PASS** em `27e690f`; **105/105** em `05755b3`; 0 fail/skip; `npm ci` + build PASS |
| 2 | Login legado `SELLER_PASSWORD`; `/gestao/equipa` em modo legado | entra; gestão de equipa recusada, sem formulário |
| 2/3 | `configure-owner create` com servidor activo | cookie legado deixa de valer (307), `sessions` vazia; senha legada recusada; login do proprietário com username normalizado (`"  DONA.QA "`) |
| 4 | 4 convites (atendimento, stock) | código 64 hex só na resposta autenticada, nunca na URL; DB guarda digest; duplicado e username do proprietário → conflict |
| 5 | Convite reutilizado, código de outro utilizador, convite expirado | recusados; expirado continua `pending` e aparece "Convite expirado" (expiração simulada por SQL na DB descartável, relógio do servidor não avançável) |
| 6 | Login atendimento/stock; senha errada | entram em `/colaborador`; errada recusada. Atendimento: ref, título, qtd, estado. Stock: produto, físico 12, reservado 2. **HTML sem nome, telefone, morada, cidade, "MT", preço 870 ou total 960** |
| 7 | 19 rotas privadas (catálogo, publicar, checkouts, encomendas, ficha, clientes, cobranças, notificações, definições, equipa, stock, entregas, revisão, `/gestao`, CSV) × 6 jarros: cookie atendimento, stock, token de equipa no cookie `seller`, token de proprietário em `orderx_team`, aleatórios, nenhum | todas negadas (307/404/login; CSV 401); zero dados privados nos corpos |
| 8 | 11 server actions reais capturadas do proprietário (createInvite, removeMember, createCatalogProduct, saveInventory, publishFromCatalog, changeCheckoutState, editCheckout, changeCustody, updateStoreSettings, saveCollection, readNotification) reenviadas por atendimento, stock, token de equipa como `seller` e sem cookie | **zero alterações** no snapshot de todas as tabelas de negócio; resposta de createInvite sem código |
| 8b | Propostas de correcção de stock (`proposeStock`/`reviewStock`, novo em `05755b3`) | proposta capturada reenviada por atendimento, cookie de proprietário em `seller` e em `orderx_team`, e sem cookie → nada; legítima fica `pending` sem mexer no saldo; aprovação capturada reenviada pelo próprio colaborador de stock (auto-aprovação), atendimento, token de equipa como `seller` e sem cookie → nada; `/gestao/equipa/correccoes` não abre para equipa; aprovação do proprietário aplica +3 uma vez; reenvio da aprovação não duplica |
| 9 | Revogar `beto.stock` com sessão aberta | sessão morre no próximo pedido; `team_sessions` limpa; login recusado; reconvite recusado |
| 3 bis | `configure-owner rotate` | sessões de proprietário e de equipa invalidadas; senha antiga recusada; colaborador volta a entrar com a sua senha |
| — | Logout proprietário e colaborador | tokens invalidados no servidor (reenvio do cookie antigo → login) |
| 11 | Menu "Entregas" (desktop e mobile, menu recolhido) | abre `/gestao/entregas`, item activo, sem overflow |
| — | Auditoria estática | todas as server actions privadas chamam `requireSeller` ou validam sessão de proprietário no repositório; revisão protegida; consola sem erros |

Teste: `tests/team_security_browser.py` (14 blocos, executar só com DB descartável).

### Achado para o ChatGPT (não corrigido — regra de autorização é tua)
- **F1 · médio · colaborador obtém valores financeiros via recibo público.** O perfil atendimento recebe a referência completa (`ENC-<uuid>`); `/recebido?ref=<ref>` é público e devolve "Total encomendado 960,00 MT" sem sessão (verificado em `27e690f` e `05755b3`: HTTP 200 sem cookies). Contraria "colaboradores não recebem preços ou dados financeiros". Opções: (a) mostrar ao atendimento referência abreviada/opaca; (b) recibo ligado a um segredo da submissão em vez da ref; (c) aceitar explicitamente. Nenhum outro dado (PII) sai por este caminho.

### Riscos já conhecidos, reconfirmados por leitura
- Limite de tentativas global por loja (8/5 min) para proprietário e, separadamente, para equipa: um anónimo pode bloquear o login legítimo durante 5 min.
- `preflight-production.mjs` ainda exige `SELLER_PASSWORD` mesmo com proprietário configurado (o valor deixa de autenticar).

---
## FULL-QA-08.F1 · recibo privado + preflight do proprietário · PASS
Entrada `1fd4ea5`. Node v24.22.3, `next start` (NODE_ENV=production), DBs descartáveis. Modelo de permissões e regras de autorização inalterados; nenhum código de aplicação alterado.

### Validação da correcção F1
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **108/108 PASS** à entrada; 111/111 com `tests/preflight_auth.test.mjs`; build PASS |
| `tests/team_security_browser.py` (actualizado pelo GPT) | 15/15 PASS (inclui bloco F1) |
| `tests/checkout_lifecycle_browser.py` (actualizado) | 10/10 PASS: reenvio legítimo após pausa devolve mesma ref, define o cookie e mostra 720 MT; ref isolada negada |
| `tests/commercial_browser.py` | PASS |
| Nova sonda `tests/receipt_privacy_browser.py` | 5/5: dois compradores vêem o próprio total (também após reload); cookie `orderx_receipt` HttpOnly, Secure, SameSite=Lax, Path=/recebido (não enviado a `/`); ref isolada, 11 credenciais forjadas/trocadas (outra encomenda, ref/submissão cruzadas, minúsculas, truncada, `:x`, SQL, só submissão) e ref inexistente → **todas 404 idênticos** (sem oráculo de existência); credencial de A não abre B; `/recebido` e `/c/[slug]` com `Cache-Control: private, no-cache, no-store, max-age=0`; chave ausente do URL, do HTML do recibo e do log do servidor; nova encomenda no mesmo browser substitui a credencial (recibo anterior deixa de abrir — comportamento documentado na página) |

**Nota técnica (não é vulnerabilidade, é dependência):** o Next.js não cifra argumentos de `.bind()`; a chave de submissão viaja em campo oculto no HTML do **próprio** checkout do comprador. A credencial continua secreta porque cada render é único (verificado: dois GET → chaves diferentes) e não cacheável publicamente. Qualquer CDN/proxy futuro **não pode** cachear `/c/[slug]` nem `/recebido`. Nenhuma consulta de vendedor, equipa, CSV ou relatório devolve `orders.submission` (verificado por grep).

### Preflight com autenticação individual
- `scripts/preflight-auth.mjs` (novo): detecta o modo como a aplicação decide — linha válida em `identity_owner` ⇒ `owner`; sem base, sem tabela ou sem linha ⇒ `legacy`; ficheiro ilegível ou registo malformado ⇒ `invalid` (falha). Abre a base só em leitura (não cria ficheiro em instalação nova).
- `scripts/preflight-production.mjs`: modo legado mantém exactamente a exigência anterior (≥20 caracteres, recusa valor-modelo); modo proprietário dispensa `SELLER_PASSWORD` e avisa se ainda estiver definido (é ignorado pela aplicação). Linha final indica `auth=owner|legacy`, stock e cobranças.
- `deploy/runtime.env.example` e `deploy/INSTALL.md` (passo 4b): criar o proprietário com `configure-owner.mjs` via variáveis lidas do terminal, remover `SELLER_PASSWORD`, reiniciar.

| Estado (CLI real, DBs dos ensaios) | Resultado |
|---|---|
| DB com proprietário, sem `SELLER_PASSWORD` | PASS `auth=owner`; servidor arranca e pede utilizador |
| DB com proprietário + `SELLER_PASSWORD` | WARN (ignorado, remover) + PASS |
| DB legada sem segredo / com valor-modelo | FAIL |
| DB legada com segredo forte | PASS `auth=legacy` |
| Instalação nova sem segredo | FAIL; nenhum ficheiro criado |
| Unit `tests/preflight_auth.test.mjs` (3) | legado, proprietário, base intacta após leitura, ficheiro corrompido |

---
## FULL-OPS-02 · central de relatórios + regressão de triagem · PASS
Entrada `b317a65`. Node v24.22.3, `next start` (NODE_ENV=production), DBs descartáveis; stock/cobranças activos só nos servidores de teste. Sem alterações a identidade, equipa, finanças, persistência central ou shell.

### Validação inicial e triagem (FULL-BE-08.C.2)
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` à entrada | **116/116 PASS**; build PASS |
| `tests/attendance_concurrency_processes.mjs` (6 processos, ligação SQLite própria cada, partida sincronizada) ×3 | 1 `ok` + 5 `stale` e um único evento; corrida "concluir" (titular) vs "reabrir" (proprietário) na mesma revisão → exactamente um vence (ambos os desfechos observados); 6 tentativas alheias sobre atribuição de outro → `forbidden` |
| `tests/attendance_browser.py` (Chromium/HTTP) | 6/6: fila sem PII/preços/chave de submissão, stock sem fila; dois browsers assumem em simultâneo → `ok`/`stale`, só o titular tem acções; acção do titular reenviada por outro atendimento, stock, proprietário (`seller` e `orderx_team`), token de equipa como `seller` e sem cookie → nenhum evento; reabertura do proprietário reenviada por equipa/sem cookie → nenhum evento, página do proprietário fechada a equipa; revogação com atribuição e sessão activas → perde a fila, reenvio inerte; proprietário reabre (reenvio obsoleto inerte) e outro membro assume; "requer proprietário" chega ao proprietário; cancelada sai da fila; triagem nunca altera o estado da encomenda |

### Central de relatórios `/gestao/relatorios`
- `src/backend/reporting/analytics.mjs` (novo, só leitura): resumo, evolução (dia / semana com início à segunda / mês, data Maputo), por produto (todos os links), por província, entregas e retornos, movimentos de inventário. **Regras reutilizadas, não reescritas:** período = `periodClauses` exportado de `reporting/orders.mjs` (agora usado também por `orderReport`); encomendado/cancelado/entregue = mesmos CASE de `commercialTotals` (teste de igualdade); **conciliado = `collectionFor` das finanças, encomenda a encomenda**; etapas/retornos = `deliveryStageCounts` (mesma derivação da central de entregas, teste de igualdade com `deliveryBoard`).
- Valores mostrados separadamente: Encomendado · Cancelado · Entregue (sem prova de cobrança) · **Entregue e conciliado** (conferência igual ao total) · **Entregue por conciliar** (com nº de declarações e divergências). Valores pelo estado actual das encomendas criadas no período; eventos de custódia e movimentos contados pela sua própria data.
- `src/backend/reporting/analytics-csv.mjs` + `/gestao/relatorios/exportar?secao=resumo|periodo|produtos|provincias|entregas|inventario`: `seller()` obrigatório (401), `no-store`, `csvCell` exportado de `csv.mjs` (neutraliza fórmulas), sem colunas de PII.
- Página: filtros GET (desde/até/agrupar), métricas, tabelas com barra proporcional, pares de indicadores, últimos 50 movimentos; estados vazios sem números inventados.
- **Defeito encontrado e corrigido no meu código durante o Chromium:** com filtro de datas, a conciliação devolvia 0 (argumentos do período não ligados na consulta de encomendas entregues). Asserção de regressão acrescentada ao teste unitário.

| Verificação | Resultado |
|---|---|
| `tests/report_analytics.test.mjs` (5, motores reais: submissão, custódia, `recordOrderState`, `recordCollection`, inventário) | PASS: igualdade com `commercialTotals`, conciliado = regra financeira, entregue = conciliado + por conciliar, fronteira de dia Maputo (22:30 UTC → dia seguinte), semanas, somas por produto/província = resumo, etapas = central de entregas, baixas no inventário, CSV e só leitura |
| `tests/reports_browser.py` (Chromium, dados criados pela UI real) | 8/8: convidado/cookie forjado → login e CSV 401; base vazia sem números; valores batem com a DB (4197 / 300 / 2798 / 2098 conciliado / 700 por conciliar, 1 divergência); produto, província, entregas (3 expedições, 1 retorno, 2 entregues) e inventário (saídas = baixas) correctos; filtros dia/semana/mês, período vazio a zero, data inválida recusada; 6 CSV autenticados com nome por período; 1440/390 sem overflow |
| `node --test tests/*.test.mjs` final | **126/126 PASS** (116 + 5 relatórios + 5 auditoria GPT `cc41299`); build PASS |
| `commercial_browser.py` | PASS |

### Para o ChatGPT (shell é teu)
- Falta entrada de navegação: sugerido `["Relatórios","/gestao/relatorios","chart"]`; a página usa `Frame active="Relatórios"`.
- Exportações novas reutilizáveis: `periodClauses` (reporting/orders.mjs), `csvCell` (reporting/csv.mjs), `deliveryStageCounts` (deliveries/queries.mjs).

---
## FULL-OPS-03 · central de inventário + validação do limitador por identidade · PASS com 1 achado
Entrada `6ed4b91`; reexecutado no HEAD `cea325c` (histórico de segurança GPT). Node v24.22.3, `next start` (NODE_ENV=production), DBs descartáveis; stock activo só nos servidores de teste. Sem alterações a identidade, equipa, shell, persistência central, regras de reserva ou custódia.

### Validação de entrada
`node --test tests/*.test.mjs` **131/131 PASS** à entrada; build PASS.

### Limitador de autenticação por identidade (FULL-SEC-01.A) — `tests/login_throttle_browser.py`, HTTP real (formulários, scrypt do servidor)
| Verificação | Resultado (`6ed4b91` e `cea325c`) |
|---|---|
| 8 falhas na conta `ana` | `ana` bloqueada (mesmo com a senha certa); `bia` e o proprietário entram |
| 8 nomes desconhecidos | um único bucket `unknown` por âmbito (nenhuma linha por nome arbitrário); contas conhecidas continuam a entrar |
| Sucesso | limpa só o bucket da própria conta |
| Âmbito proprietário | nomes desconhecidos não bloqueiam o proprietário; 8 falhas no proprietário bloqueiam só o proprietário; equipa não afectada |
| Revogação | apaga o bucket do membro revogado |

**Achado para o ChatGPT (identidade é tua; não alterado) — F2 · baixo/médio · enumeração de utilizadores.** Com o bucket `unknown` saturado (8 falhas com nomes inventados), um nome **inexistente** responde `erro=limite` e um nome **existente** com senha errada responde `erro=acesso`. Confirmado na equipa (`/colaborador`) e no proprietário (`/gestao`), em `6ed4b91` e `cea325c`. Permite confirmar usernames de colaboradores e do proprietário. Mitigação sugerida: resposta pública única para `invalid` e `limited` ("Credenciais inválidas ou acesso temporariamente bloqueado"), mantendo o estado real só no `security_events`.

### Central de inventário
- `src/backend/inventory/board.mjs` (novo, só leitura): posições por `stockPosition` e `managesStock` (motor), situação **sem saldo inicial** (físico nulo) / **esgotado** (disponível ≤ 0) / **com disponibilidade**; entradas/saídas do período = `inventoryMovements` dos relatórios (mesma regra); propostas pendentes de `stock_correction_requests`; histórico por produto com origem "Proposta aprovada de <utilizador>" via `movement`; `movementsLog` para CSV. Nenhum movimento escrito.
- `/gestao/stock` reescrita: métricas, separadores por situação, filtros (nome, reservas activas/manual, estado do produto, período Maputo), tabela físico/reservado/disponível/entradas/saídas/situação/propostas, links para ficha, formulário de movimento (`#stock`), histórico e propostas de correcção; movimentos recentes.
- `/gestao/stock/[id]`: posição, histórico (200, filtro de período), link para registar movimento na ficha.
- `/gestao/stock/exportar?tipo=saldos|movimentos[&produto=]`: `seller()` (401), `no-store`, `csvCell`.
- **Defeito próprio corrigido (também nos relatórios FULL-OPS-02):** datas impossíveis (`2026-13-01`) lançavam `RangeError` (500). `parseReportParams` e `parseStockFilters` reutilizam agora `parseFilters` de `reporting/orders.mjs`; asserções de regressão acrescentadas.
- `tests/inventory_browser.py` (QA-03) adaptado ao novo formato tabular da página.

| Verificação | Resultado |
|---|---|
| `tests/inventory_board.test.mjs` (4, motores reais incl. proposta aprovada pelo proprietário) | PASS: posições = motor, situações/contagens, filtros, período = relatórios, histórico/origem, só leitura |
| `tests/inventory_board_browser.py` (Chromium, dados pela UI real) | 7/7: convidado → login/401; produto gerido esgotado (físico 2, reservado 2, disponível 0, saídas 3), manual (7, +4 aprovado), sem contagem; propostas pendentes; filtros; datas impossíveis recusadas no inventário e nos relatórios; histórico com "Proposta aprovada de caio.stock" e "Entrega confirmada: ENC-…"; ligações; 3 CSV; navegação sem escrita; 1440/390 sem overflow |
| `tests/inventory_browser.py` write + reinício + verify | PASS |
| `commercial_browser.py` | PASS |
| `node --test tests/*.test.mjs` final em `cea325c` | **140/140 PASS** (131 + 4 inventário + 5 segurança GPT); build PASS |

---
## FULL-QA-09 · segurança e financeiro integrados · PASS com 2 achados (F3 médio, F4 baixo)
Entrada `127048e`; tudo repetido no HEAD `eadc820` (inclui estafetas GPT `10a20a5`). Node v24.22.3, `next start` (NODE_ENV=production), só bases descartáveis. Nenhuma permissão, papel ou regra alterada; código de produção intacto.

| Bloco | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **148/148** à entrada; **154/154** no HEAD final (+6 estafetas); build PASS |
| `login_throttle_browser.py` (actualizado pelo GPT) | 6/6 após corrigir o seletor `get_by_role("alert")` → `locator("main")…` (colidia com o anunciador de rotas do Next) |
| Uniformidade pública | proprietário e equipa: desconhecido, conhecido com senha errada, conta bloqueada e bucket desconhecido saturado → sempre `?erro=acesso` + "Credenciais inválidas ou acesso temporariamente bloqueado." (F2 resolvido) |
| Histórico de segurança | eventos de entrada, convite, activação, revogação e configuração; filtros inválidos recusados; fechado a convidado, cookie de equipa e token de equipa como `seller` |
| Credenciais em registos | 12 segredos (senhas proprietário/legado/membros, códigos de convite, nome desconhecido e senha digitados) ausentes do dump completo da DB e dos logs do servidor (2 arranques) |
| Migração (`tests/team_migration_seed.mjs` + `team_migration_verify.py`) | bases povoadas **com o código de `e7577db`** (atendimento/stock) e **de `127048e`** (com financeiro): membros activos/pendente/revogado, sessões, triagem, propostas de stock, proposta financeira, throttles, encomendas, cobranças. Servidor actual: integrity/FK limpos, CHECK com financeiro+estafeta, tabelas byte-idênticas, sessões antigas de proprietário e equipa continuam válidas, convite pendente antigo activa, revogado continua recusado, novos papéis convidáveis; reinício idempotente sem erros |
| Perfil financeiro (`tests/finance_team_browser.py`) | on 9/9 + off 2/2, **em `127048e` e `eadc820`**: financeiro vê só refs entregues com esperado/declarado (sem PII, sem não entregues); atendimento/stock sem finanças; financeiro negado em rotas do proprietário; proposta reenviada por atendimento/stock/proprietário/nenhum → nada; 2 financeiros em simultâneo → `ok` + `pending`, um único pendente; aprovação reenviada pelo próprio financeiro/atendimento/equipa-como-seller/nenhum → nada; **aprovação regista só `declare/declared`, recebido 0, nenhum `settled`**; reenvio da aprovação não duplica; rejeição sem evento; aprovar vs rejeitar em simultâneo → `ok` + `closed`, estado coerente; revogação com proposta pendente → acesso perdido e aprovação `inactive`; flag desligada → acções `disabled` sem efeito e formulários escondidos |
| Integração (`tests/integration_nav_activity_browser.py`) | 3/3: menu Stock, Relatórios, Actividade, Entregas (desktop e mobile, item activo); actividade com factos de encomenda/estado/stock, filtros por categoria e referência, ligação à encomenda; filtros inválidos e datas impossíveis → alerta, HTTP 200 |
| `commercial_browser.py` | PASS |

### Achados para o ChatGPT (não corrigidos)
- **F3 · médio · enumeração por tempo de resposta.** Quando o bucket está bloqueado, `authenticate`/`authenticateMember` devolvem `limited` antes do scrypt. Motor (`tests/login_timing_probe.mjs`, mediana de 8): desconhecido ou conhecido não bloqueados ≈ 215–240 ms (uniforme); bucket desconhecido saturado ou conta bloqueada ≈ **0 ms**; conhecido com senha errada durante a saturação ≈ 220 ms. **HTTP real:** desconhecido saturado 66–83 ms vs membro existente 284–332 ms (amostras sem sobreposição) — a mensagem é igual, mas o tempo revela se o username existe (e se uma conta está bloqueada). Mitigação: igualar a duração das falhas (espera assíncrona até um mínimo fixo com jitter, fora da transacção e sem calcular scrypt no caminho bloqueado), ou derivação fictícia no caminho bloqueado, aceitando o custo de CPU.
- **F4 · baixo · texto do URL reflectido.** `/gestao/equipa/financeiro?result=<texto>` mostra "Decisão não registada: <texto>" (escapado, sem HTML). Um link enviado ao proprietário pode exibir instruções falsas dentro da aplicação. Mitigação: mapear `result` para mensagens fixas, como nas restantes páginas.

### Ficheiros de teste novos
`tests/login_timing_probe.mjs`, `tests/finance_team_browser.py`, `tests/team_migration_seed.mjs`, `tests/team_migration_verify.py`, `tests/integration_nav_activity_browser.py`; ajuste de seletor em `tests/login_throttle_browser.py`.

---
## FULL-QA-09.R1 · F3/F4, estafetas e instância · F3 **NÃO resolvido**; restantes PASS
Entrada `e0c2ba9` (inclui estafetas `10a20a5` e instância `39ab14a`); sem novos commits até ao fim. Node v24.22.3, `next start` (NODE_ENV=production), só bases descartáveis. Nenhum código de produção, permissão ou papel alterado.

### Base
`node --test tests/*.test.mjs` **162/162 PASS** (início e fim); build PASS; `commercial_browser.py` PASS.

### F3 · tempo de autenticação após mínimo de 600 ms — `tests/login_timing_http_probe.py`
Captura as server actions reais (login proprietário, login equipa, activação) e reenvia-as por HTTP cru, intercalado; duas execuções em bases novas (`docs/evidence/qa09-r1/login-timing-run1.json`, `run2.json`).

| Cenário (ms, min/mediana/max) | Execução 1 | Execução 2 |
|---|---|---|
| Sequencial, buckets frescos: equipa desconhecido / conhecido errado; proprietário desconhecido / proprietário errado; activação desconhecido / pendente com código errado | todos 608–617, medianas 609–610 | todos 608–621, medianas 610–613 |
| Sequencial, bucket desconhecido saturado / conta bloqueada / conhecido não bloqueado (equipa e proprietário) | 607–631, medianas 609–611 | 608–619, medianas 609–610 |
| **Concorrência controlada, 4 pedidos paralelos ao mesmo nome:** desconhecido saturado vs existente (equipa) | **627–629 vs 923–1302** | **630 vs 1027–1374** |
| idem proprietário | **624–625 vs 989–1272** | **628–629 vs 973–1283** |
| **6 paralelos** equipa / proprietário | **635–636 vs 1430–1765** / **628–631 vs 1469–1846** | **634–642 vs 1510–1881** / **628–633 vs 1487–1832** |
| Sucesso (não acolchoado) | 250–318 | 243–275 |

**Conclusão:** o mínimo de 600 ms elimina o canal sequencial (diferença residual ≤ ~20 ms, nenhuma falha sequencial > 700 ms). **Mas o canal persiste sob concorrência controlada pelo atacante:** o scrypt é síncrono e serializa no event loop, por isso K tentativas paralelas a um username existente (e ainda não bloqueado) somam ~K×220 ms acima do mínimo, enquanto um desconhecido com bucket saturado (ou conta bloqueada) fica em ~630 ms. Separação total nas duas execuções; com 4 pedidos (abaixo do limite de 8) basta uma rajada por candidato. **F3 permanece aberto.** Mitigações possíveis (decisão GPT): mover o scrypt para fora do event loop (`crypto.scrypt` assíncrono / worker pool) e/ou serializar falhas por fila com duração fixa por tentativa; aplicar o mesmo custo no caminho bloqueado; limitação perimetral por origem. Reavaliar com esta sonda.

### F4 · texto reflectido
`/gestao/equipa/financeiro?result=<texto arbitrário | HTML | valor desconhecido>` mostra só "Não foi possível registar a decisão. Verifica a proposta."; valores conhecidos usam texto fixo (ex.: `inactive` → "O colaborador já não está activo."). **Resolvido.**

### Estafetas (`10a20a5`) — `tests/courier_browser.py`, on 10/10 + off 1/1
| Verificação | Resultado |
|---|---|
| Atribuição exclusiva (dois separadores do proprietário em simultâneo) | `ok` + `stale`, um único evento |
| Isolamento | cada estafeta vê nome/telefone/morada só das suas atribuições correntes; não atribuídas, atendimento e página do proprietário fechados |
| Server actions não autorizadas | comunicação reenviada por outro estafeta, atendimento, cookies do proprietário, nenhum → nada; atribuição reenviada por estafeta, estafeta-como-seller, atendimento, nenhum → nada |
| Entrega comunicada | fica pendente; confirmação do proprietário: `consumed`, encomenda Entregue, **uma** baixa; reenvio da confirmação inerte; estafeta perde os dados |
| Aprovação concorrente | `ok` + `unavailable`, uma baixa |
| Retorno comunicado | volta à loja sem movimento de stock; após nova expedição a atribuição antiga não é corrente e os dados ficam ocultos |
| Baixa duplicada | proprietário confirma entrega directamente com comunicação pendente → reenvio da aprovação capturada antes recusado; uma baixa |
| Revogação e reatribuição | estafeta revogado perde acesso; a sua comunicação pendente → `inactive`; retirar e reatribuir a outro estafeta funciona |
| Cache | `/colaborador`, `/gestao/equipa/estafetas`, ficha da encomenda: `private, no-store` |
| `ORDERX_ENABLE_COURIER=0` | acções `disabled` sem efeito; estafeta "Área indisponível" sem dados; quadro do proprietário indisponível |
Observação (não defeito): após confirmação directa pelo proprietário, a comunicação do estafeta fica registada como `pending` histórica (já não aplicável); as contagens da instância excluem-na correctamente.

### Instância (`39ab14a`) — `tests/instance_admin_browser.py`, 6/6 em duas configurações (stock=1/cobranças=0/estafeta=1 e 0/1/0)
Fechada a convidado, cookies de equipa, token de equipa como `seller` e cookie forjado; sessão legada (sem proprietário) não recebe dados. Configuração efectiva = flags do processo. Sessões, propostas de stock/financeiras, triagens sinalizadas, ocorrências de entrega e contagens por papel/estado = contagens SQLite independentes. Sem credenciais, tokens, hashes, caminho da base ou caminhos do sistema; `private, no-store`. Acessível a partir de Definições em desktop e mobile, sem overflow.

### Ficheiros de teste novos
`tests/login_timing_http_probe.py`, `tests/courier_browser.py`, `tests/instance_admin_browser.py`; evidência `docs/evidence/qa09-r1/`.

---
## FULL-QA-10 · CLA-01 F3 · CLA-02 AS-05 · CLA-03 AS-R02 · CLA-04 · PASS
Entrada `abb08de` (168/168 Node 24.22.3). SHAs Claude: `a7a63df` (F3 + AS-05), `c9a0ff7` (AS-R02 + evidência temporal), `c4532ff` (teste Chromium identidade/paginação), este fecho. Validação final no HEAD `41a9f9c` (inclui `f409042`, `3e77a5d`, `42f0be6`, `41a9f9c` de outros agentes). Só bases descartáveis; nenhuma flag activada; sem deploy; módulos Work/GPT não editados (excepto o consumidor `/colaborador` e `queue-pagination.js`, coordenação atribuída ao Claude no handoff AS-R02).

### CLA-01 · F3 resolvido com evidência experimental
- `src/backend/identity/kdf.mjs` (novo): `crypto.scrypt` assíncrono (threadpool libuv, fora do event loop) atrás de um semáforo de processo: **2 derivações em simultâneo, fila máx. 64**; excesso → `KdfBusyError` imediato. CPU e memória limitados (~32 MiB por derivação activa).
- Proprietário (`authenticateAsync`), login de equipa (`authenticateMemberAsync`) e activação (`activateMemberAsync`) em 3 fases: leitura curta → derivação **fora de qualquer transacção** → uma transacção `BEGIN IMMEDIATE` que **re-lê** throttle, estado da conta e salt antes de decidir (rotação ou revogação a meio → falha segura; contadores atómicos; bloqueio decidido na escrita).
- **Todas as tentativas pagam exactamente uma derivação**, incluindo username desconhecido, bucket saturado, conta bloqueada e código de convite inválido. Sobrecarga → `busy`, sem contar falha nem criar sessão, mesma resposta pública e mesmo mínimo de 600 ms. Variantes síncronas mantidas só para scripts/testes.
- Evidência HTTP (`tests/login_timing_http_probe.py`, servidor de produção; `docs/evidence/qa10/login-timing-async-run{1..4}.json`):

| Rajada paralela ao mesmo nome | Antes (R1, `e0c2ba9`) | Agora (4 execuções) |
|---|---|---|
| 4×: desconhecido saturado vs existente (equipa) | 627–630 vs **923–1374** | 620–647 vs 620–631 |
| 4×: idem proprietário | 624–629 vs **973–1283** | 620–647 vs 619–631 |
| 6×: equipa / proprietário | ≈635 vs **1430–1881** | medianas iguais (≈620–664); caudas até 700–866 **em ambas** as categorias |
| Fase D (rajadas 4×, ordem aleatória, carga de fundo 4 req/s), 30 rondas: separabilidade P(desconhecido<existente) | — | **0,577 equipa · 0,581 proprietário** (0,5 = indistinguível; com 10 rondas 0,14/0,55 — flutuação, sem direcção consistente) |
| Sequencial intercalado (todas as categorias, activação incluída) | 607–631 | 608–622 |

- Unit `tests/auth_async.test.mjs` (7): resultados iguais aos síncronos; **sem transacção aberta durante o await e event loop livre** (lag < 60 ms com derivações em curso); 12 tentativas simultâneas → exactamente 8 falhas + 4 limited + 1 evento de bloqueio; caminho bloqueado custa uma derivação; rotação a meio → falha sem sessão; semáforo nunca > 2, fila 64, excesso rejeitado sem contar; activação concorrente do mesmo código → um único `ok`; revogação a meio do login → falha, sem `team_session`.
- Risco residual: com rajadas acima de 2 em simultâneo a latência sobe igualmente para todos (fila); um atacante pode encher a fila (64) e provocar `busy` a utilizadores legítimos durante o ataque — DoS limitado, não enumeração; continua recomendada limitação perimetral por origem no host.

### CLA-02 · AS-05 resolvido
- `src/backend/identity/session.js`: `replaceBrowserIdentity` revoga no servidor **apenas os tokens deste navegador** (proprietário e equipa) e apaga ambos os cookies; chamado **só após sucesso** em `openSession` e `enterTeam`; `closeSession` (logout do proprietário) e `leaveTeam` (logout de equipa) encerram ambos.
- Chromium `tests/identity_session_browser.py` 9/9: proprietário→colaborador e colaborador→proprietário no mesmo navegador (token anterior revogado, um só cookie); sessões das mesmas contas noutros dispositivos preservadas; tentativas falhadas (proprietário senha errada/desconhecido, equipa senha errada/desconhecido, activação com código inválido) **submetidas a partir do navegador autenticado** não alteram nem apagam a sessão válida; logout num navegador com os dois cookies (estado pré-correcção) revoga ambos.

### CLA-03 · AS-R02 concluído
- `teamWorkspacePage` (team/repository.mjs): consulta principal paginada a 100 com contagem, linhas e autorização no mesmo `readSnapshot`; projecções inalteradas (atendimento: ref/título/qtd/estado; stock: produto activo/físico/reservado); `teamWorkspace` mantido (1.ª página).
- `/colaborador`: `?consulta=` para a consulta principal, independente de `?page=` das filas; `QueuePagination` aceita `param` e `keep` (preserva a outra posição).
- Unit `tests/team_workspace_page.test.mjs` (3): 250 encomendas → 100/100/50 sem sobreposição; 130 produtos (13 arquivados) → 117 em 100/17; páginas inválidas/excessivas normalizadas; proprietário, token forjado e membro revogado → `null`. Chromium: 250 encomendas e 118 produtos activos paginados, sem PII/preços; fila de triagem avança sem perder a página da consulta.

### CLA-04 · validação
| Verificação | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **183/183** no HEAD final `41a9f9c` |
| `npm run build` (Node 24.22.3) | PASS |
| Regressão Chromium/HTTP em bases novas (servidor `a7a63df`+) | team_security 15/15, login_throttle 6/6, finance on 9/9 + off 2/2, attendance 6/6, courier on 10/10 + off 1/1, instance 6/6, nav/activity 3/3, commercial PASS, checkout_lifecycle 10/10, receipt_privacy 5/5 |
| Reexecução no HEAD final `41a9f9c` | commercial, checkout_lifecycle 10/10, nav/activity 3/3, identity_session 9/9 |

---
## RC01-SECURITY-OPS · preparação final de segurança operacional · PASS (validação systemd no host pendente)
Entrada `e7956a9`. Só ambientes descartáveis neste contentor (nginx 1.24, sqlite3 3.45, age, systemd 255 offline; sem systemd PID 1). Nenhum servidor real tocado, nenhum tráfego público, nenhum código de aplicação alterado. 183/183 unitários inalterados.

### Auditoria e correcções
| Item | Achado | Acção |
|---|---|---|
| Caddyfile | sem rate limiting (o Caddy 2.6 do pacote não tem módulo) | marcado "NOT FOR PUBLIC TRAFFIC"; perímetro substituído por nginx |
| Perímetro | inexistente | `deploy/nginx-orderx.conf` + `nginx-orderx-proxy.inc` + `nginx-orderx-access.inc`: POST `/gestao` e `/colaborador` limitados por cliente (10/min, burst 5, 429) e no total (6/s, burst 12); XFF só de `set_real_ip_from` declarado; cabeçalhos de reencaminhamento sobrescritos; corpo 256k; restrição ao operador até go-live |
| nginx | `http2 on;` inválido em nginx < 1.25.1 (Ubuntu/Debian estáveis) — apanhado pelo ensaio | removido (HTTP/2 opcional documentado) |
| `orderx.service` | exposição 7.1 MEDIUM | sem capacidades, Protect*/Restrict*, `SystemCallFilter=@system-service`, famílias INET/UNIX, **só rede localhost** (a app não faz pedidos de saída: verificado), sem `MemoryDenyWriteExecute`/`ProcSubset` (V8 JIT / `os.cpus()`) → **1.3 OK** |
| `orderx-backup.service` | 8.3 EXPOSED | `PrivateNetwork`, sem capacidades, `MemoryDenyWriteExecute`, etc. → **0.6 SAFE** |
| INSTALL | passo 7 dependia do Caddy; sem validação do endurecimento | nginx+certbot (webroot em dois tempos), restrição ao operador, go-live explícito; verificação `systemd-analyze security`, ausência de SIGSYS e escuta só em 127.0.0.1; os 3 blocos bash passam `bash -n`; bloco ACME passa `nginx -t` |

### Ensaios (evidência em `docs/evidence/rc01/`)
- **Perímetro** `tests/ops/perimeter_nginx_test.py` (`perimeter-nginx.json`), nginx real à frente do build de produção: por cliente 6 admitidas (autenticação real, ~620 ms) e 14×429 em ≤ 2 ms; GET não limitado; review 404; **XFF falsificado sem proxy confiável: 0 admitidas**; com proxy confiável, 150 tentativas de 75 clientes em simultâneo → 13 admitidas, **máx. 4 autenticações simultâneas na app** (fila KDF satura a 66); proprietário entra a seguir; acesso pré-go-live: operador 200, outro cliente 403. Controlo sem perímetro: 150 em simultâneo na app (acima da capacidade), latência até 7,8 s.
- **Recuperação** `tests/ops/recovery_drill.sh` (`recovery-drill.json`): app como utilizador `orderx` com umask 077 → directório 700, base/WAL/SHM 600; preflight `auth=owner`; **só escuta em 127.0.0.1**; backup cifrado com `/var/lib/orderx` **montado só de leitura** (emulação de `ReadOnlyPaths`) com a app a correr (WAL) e parada; ficheiro 600 sem texto legível; restauro literal do INSTALL §6 (sha256, age, snapshot, `DELETE FROM sessions` com FK ON) → 0 sessões/0 team_sessions/0 erros FK; contagens iguais; **tokens antigos inválidos na cópia e válidos na origem**; proprietário e colaborador voltam a entrar; restauro→serviço 1,2 s.
- **Actualização/rollback** `tests/ops/update_rollback_drill.sh` (`update-rollback-drill.json`): `e0c2ba9` → HEAD lado a lado, backup final antes da troca, symlink atómico, paragem 3,2 s, smoke PASS; R1 rollback só de binário sobre a base aberta pela nova: login e 4/4 encomendas (incl. a pós-actualização), 0 violações FK — esquema compatível para este par (sem tabelas novas/removidas); R2 release antiga + snapshot pré-actualização: login e 3/3 anteriores, a encomenda pós-actualização falta como esperado → reconciliar a partir da base viva preservada.

### Pendente no host (não verificável aqui)
Arranque real das unidades endurecidas (systemd + seccomp/IPAddress*), certbot/DNS/TLS, `smoke.sh` HTTPS, montagem e custódia da chave age fora do host, CIDR do balanceador se existir, alertas. Risco residual aceite: inundação distribuída pode esgotar o orçamento global e atrasar/recusar logins legítimos (disponibilidade), sem enumeração nem saturação da fila KDF.
