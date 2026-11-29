# LIVE — Claude Code · REL-01
Branch `feat/orderx-full-integration` · HEAD inicial `5810c69`.

## Checkpoint 1 (WIP, build/testes NOT_RUN)
- `src/app/page.js`: landing sem loja/encomendas fictícias (Amora, ENC-100x), sem ligações para `/maqueta`; só `/gestao`.
- `src/proxy.js` (novo): 404 em produção para `/maqueta`, `/maqueta/*`, `/manus-routes.json`. Dev inalterado; testes file:// da maqueta inalterados.
- `next.config.mjs`: cabeçalhos de segurança, HSTS só em produção, sem `x-powered-by`.
- Node 24.22.3 em `/opt/node24` (efémero no contentor).
- `order-demo.js` deixou de ser usado; não apagado.

Próxima acção: `npm ci` + `next build` com Node 24, smoke produção (bloqueio estático + percurso comercial).
