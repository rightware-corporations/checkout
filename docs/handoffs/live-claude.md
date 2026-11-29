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
## FULL-QA-03 · inventário persistente (WIP)
Entrada `e922bdd` (contém baseline `5cce224`). Novo: `tests/inventory_browser.py` (fases `write`/`verify`). Build/unit/browser NOT_RUN neste checkpoint.
