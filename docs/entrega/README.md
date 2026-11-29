# ORDERX · Pacote operacional · entrega de 30/11/2026
**Estado: preparação operacional concluída na baseline; produção aguarda decisão.** O candidato comercial deve ser fixado pela integração e validado pelo Manus. A branch documental não é a release a instalar.

1. [Requisitos auditados](01-requisitos.md) — conferir diferenças da baseline para o SHA final, particularmente landing, sessões, DB e revisão.
2. [Alojamento e orçamento](02-alojamento.md) — operador escolhe região, host, titular e orçamento.
3. [Instalação e recuperação](03-operacao.md) — inclui [unidade systemd](orderx.service), [proxy](Caddyfile) e [snapshot](snapshot.py). Antes de validar a unidade criar a pasta de cache: `install -d -o orderx -g orderx -m 0700 "$REL/.next/cache"`. O exemplo de backup externo pressupõe volume montado; para object storage substituir apenas a etapa de transporte, verificar download e decifração.
4. [Smoke e entrega](04-smoke-aceite.md) — preencher no destino com o cliente antes de autorizar tráfego.
5. [Histórico e testes](../handoffs/14-delivery-readiness.md).

## Recuperar o pacote sem a sessão Work
```sh
git clone --single-branch --branch docs/ox-del-01-readiness https://github.com/rightware-corporations/checkout.git orderx-ops
cd orderx-ops
OPS_SHA=$(git rev-parse HEAD)
git log --oneline -5
git archive --format=zip --output="../ORDERX-DEL-01-$OPS_SHA.zip" "$OPS_SHA" docs/entrega docs/handoffs/14-delivery-readiness.md
sha256sum "../ORDERX-DEL-01-$OPS_SHA.zip"
```
Guardar SHA e checksum no registo privado da entrega. O ZIP contém documentação/configuração; a fonte da aplicação recupera-se no SHA de release e os dados recuperam-se da cópia externa cifrada. A recuperação integral depende dos três.

## Decisões antes do primeiro cliente
| Responsável | Resultado em falta |
|---|---|
| RIGHTWARE + cliente | Âmbito P0, piloto ou demonstração, hora de 30/11, domínio, geografia dos dados, orçamento e titular da conta. |
| Integração + Manus | SHA final, tratamento da demonstração pública, P0-VIS-01, regressão e aprovação aplicáveis ao SHA escolhido. |
| Operador | Host/volume, firewall, domínio/TLS, segredo privado, destino externo de backup e chave sob custódia independente. Medir restauro, confirmar alertas, retenção e plantão. |
| Operador + cliente | Autorizar instalação, validar S1–S7, conciliar encomenda sintética, registar decisão de abrir tráfego ou entregar demonstração. |

Nenhum custo incorrido nesta missão. Data-limite e preparação do pacote não constituem autorização de deploy.