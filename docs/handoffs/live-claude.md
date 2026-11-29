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
## FULL-QA-04 · reservas e custódia (WIP)
Entrada `19e99fb`. Node v24.22.3: `node --test tests/*.test.mjs` 56/56 PASS; `npm ci` + build PASS. Novos: `tests/stock_reservation_browser.py`, `tests/stock_concurrency_processes.mjs`. Browser/concorrência NOT_RUN neste checkpoint.
