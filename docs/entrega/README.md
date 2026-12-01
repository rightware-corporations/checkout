# ORDERX · Pacote de entrega e operação

**Estado: candidata funcional integrada; aceite e produção pendentes.** Este índice actualizado em 01/12/2026 substitui a orientação de instalação baseada no pacote histórico de 30/11. A release final ainda deve ser fixada após os gates de integração e operação.

1. [Registo RC01, matriz de gates e decisões](05-release-aceite.md) — referência corrente para aceite, evidência, configuração proposta e autorização.
2. [Escopo candidato](../produto/escopo-entrega-v1.md) — proposta comercial e limites; distinguir informação histórica dos checkpoints posteriores.
3. [Instalação](../../deploy/INSTALL.md) e [modelos deploy/](../../deploy/) — usar apenas ficheiros do SHA final aprovado e a configuração de proxy validada nesse destino. Claude está a fechar o runbook operacional; não misturar modelos de releases diferentes.
4. [Operação, recuperação e rollback](03-operacao.md), [snapshot](snapshot.py) e [smoke S1–S7](04-smoke-aceite.md) — executar somente no ambiente autorizado.
5. [Alojamento](02-alojamento.md) — estimativas históricas de 29/11, não cotações vigentes; confirmar orçamento, região e titular.
6. [Handoff central](../handoffs/HANDOFF-CENTRAL.md), [Claude](../handoffs/live-claude.md), [evidências Work](../evidence/work-final-01/verificacao.txt) — estados por checkpoint.

Os documentos [00-integracao](00-integracao.md), [01-requisitos](01-requisitos.md) e [handoff 14](../handoffs/14-delivery-readiness.md) conservam o histórico de candidatos anteriores. Não instalar os SHAs antigos indicados nesses documentos nem usar a branch docs/ox-del-01-readiness como release actual. Os modelos Caddy e systemd históricos nesta pasta não substituem automaticamente os do deploy/ corrente.

## Recuperar o pacote exacto sem a sessão de um agente

Em ambiente autorizado, após fixação do SHA final (40 caracteres hexadecimais):

```sh
set -eu
: "${SHA:?SHA final aprovado, 40 caracteres}"
printf '%s\n' "$SHA" | grep -Eq '^[0-9a-f]{40}$'
git clone https://github.com/rightware-corporations/checkout.git orderx-release
cd orderx-release
git checkout --detach "$SHA"
test "$(git rev-parse HEAD)" = "$SHA"
git archive --format=zip --output="../ORDERX-OPS-$SHA.zip" "$SHA" docs/entrega deploy docs/handoffs scripts/preflight-production.mjs scripts/preflight-auth.mjs scripts/configure-owner.mjs
sha256sum "../ORDERX-OPS-$SHA.zip"
```

Guardar SHA e checksum no registo privado de entrega. Este ZIP de operação não é o código completo nem uma cópia da base. Recuperação integral exige código de release, dados cifrados recuperáveis e configuração/segredos sob custódia separada.

## Responsabilidades

RIGHTWARE e cliente aprovam âmbito e configuração; operador autoriza host/domínio/orçamento e instala sob acesso controlado; integração consolida SHA e evidência; operador e cliente registam smoke e aceite antes de abertura. Consultar a ficha G01–G12 em 05-release-aceite.md.

Nenhum custo ou deployment autorizado por este índice.
