# ORDERX · Handoff 14 — Delivery readiness
29/11/2026, Africa/Maputo. Branch exclusiva docs/ox-del-01-readiness. Baseline b8957b9446acf674218e35e92e77a1b645b7aab8; referência feat/cod03-c-p0-entrega observada em 37a664beadcaa87977f0e85ce378a0a706cb912f. Consumo e saldo Work indisponíveis em todos os checkpoints. Cada entrada identifica o HEAD de entrada; o HEAD resultante é o commit que introduz a entrada, consultável com git log --oneline -- docs/handoffs/14-delivery-readiness.md.

## DEL-01.A
HEAD inicial desta etapa: b8957b9446acf674218e35e92e77a1b645b7aab8. Ficheiros: docs/entrega/01-requisitos.md e este handoff. Auditoria A publicada antes de B. Leitura do contrato e inspecção estática; carga local de node:sqlite em Node 24 confirmada. Pendente escolher host, reconciliar landing e validar destino. Próxima acção B.

## DEL-01.B
HEAD inicial desta etapa: 9afcf802f0f43fd764a9114580a2a3e8b8bb7b27. Ficheiros: docs/entrega/02-alojamento.md e este handoff. Comparados custos publicados, limites e responsabilidades. Pesquisa documental, sem provisionamento nem medição de carga. Próxima acção C: runbook recuperável.

## DEL-01.C
HEAD inicial desta etapa: 7a9546dfd585b2eb75fe0e0edb5f6b3e445838de. Ficheiros: docs/entrega/03-operacao.md, docs/entrega/snapshot.py, docs/entrega/orderx.service, docs/entrega/Caddyfile e este handoff. Snapshot e recuperação de SQLite sintética em WAL efectivamente executados, valor 209800 recuperado; origem ausente e destino existente recusados. Caddy/systemd/TLS/cifra e recuperação integral no destino pendentes. Como a unidade exige .next/cache, criar esse directório antes do arranque. Próxima acção D.

## DEL-01.D
HEAD inicial desta etapa: b094d5e00239bb114d3ac1ec7e6078cd7d68bbfb. Ficheiros: docs/entrega/04-smoke-aceite.md e este handoff. Roteiro confrontado com rotas do comprador, confirmação e estados admitidos em orders/actions.js. Smoke real NOT_RUN: sem host autorizado. Próxima acção E: conferir reprodução e decisões.

## DEL-01.E
HEAD inicial desta etapa: 4bf0ac4dbf95431983cccc504c57632bce3062d5. Ficheiros: docs/entrega/README.md e este handoff. Pacote recuperado por git archive no checkpoint D. Script extraído idêntico ao ensaiado; nova cópia sintética verificada com valor 209800. Diff desde a baseline restrito a docs/entrega e handoff 14. Pendente aprovação de ambiente/release, TLS, restauro integral e smoke no destino. Próxima acção do operador: registar decisões da tabela e agendar G4.
