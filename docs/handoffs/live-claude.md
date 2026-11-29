# LIVE — Claude Code · REL-01
Branch `feat/orderx-full-integration` · HEAD inicial `5810c69` · Node v24.22.3 (`/opt/node24`, efémero).

## Checkpoint 1 · `9c00238`
Landing sem dados fictícios; `src/proxy.js` com bloqueio; cabeçalhos de segurança.

## Checkpoint 2 (browser NOT_RUN)
- **Falha encontrada no checkpoint 1:** `proxy` do Next não corre para caminhos codificados servidos de `public/` → `/%6Daqueta/index.html` e `/maqueta%2Findex.html` devolviam a maqueta em produção. `src/proxy.js` removido.
- Correcção: `public/maqueta` → `review/maqueta`, `public/manus-routes.json` → `review/manus-routes.json`, `review/brand` → symlink `../public/brand` (file:// continua a funcionar).
- `src/backend/review/dev-assets.js` + `src/app/maqueta/[[...path]]/route.js` + `src/app/manus-routes.json/route.js`: servidos só com `NODE_ENV=development`, contenção de path traversal, tipos permitidos.
- `tests/maqueta_browser.py`, `tests/primeiro_link_browser.py`: caminho por omissão `review/maqueta/index.html`.
- `next.config.mjs`: nosniff, X-Frame DENY, Referrer-Policy, HSTS (prod), sem x-powered-by.

Resultados: `npm ci` + `next build` PASS (Node 24.22.3). `next start` + sonda 18 caminhos (maiúsculas, %XX, %2F, //, %2e, traversal): maqueta/rotas 404 sem conteúdo; `/`, `/gestao`, `/brand` 200; `/gestao/revisao` 404.
Próxima: testes unitários, `commercial_browser.py` em prod, maqueta em dev.
