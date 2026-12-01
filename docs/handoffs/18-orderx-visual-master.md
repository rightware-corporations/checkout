# 18 — OX-VISUAL-MASTER-01 (Claude)

Branch autorizada: `feat/orderx-visual-v1`. RC01 (`feat/orderx-full-integration`) **não é modificada**.
HEAD inicial: `3ad79e3827c4c124a7a6e17904110f89a171b841` (contém o tip RC01 `88f5fa8`). HEAD final: actualizado a cada checkpoint.

## Estado dos checkpoints

| CP | Âmbito | Estado |
|---|---|---|
| CP00 | Reconciliação, inventário, ferramentas, harness de captura, linha de base | concluído |
| CP01 | Design system, identidade, splash, autenticação | pendente |
| CP02 | Proprietário e comércio | pendente |
| CP03 | Operações e administração | pendente |
| CP04 | Colaboradores | pendente |
| CP05 | Comprador | pendente |
| CP06 | Auditoria visual e funcional integrada | pendente |
| CP07 | Preview privado e entrega | pendente (sem infraestrutura autorizada) |

## CP00 — reconciliação

- `origin/feat/orderx-visual-v1` = `3ad79e3`; árvore limpa à entrada. Trabalho anterior (Work, VISUAL-V1.02): `visual-v1.css`, arte `/brand/commerce-v1.svg`, separadores de acesso, cartões de checkout/recibo. Registo: `docs/design/visual-v1-implementation.md`.
- Ferramentas: a skill `frontend-design` **não está instalada**; opção oficial `frontend-design@claude-plugins-official` — **requer autorização do operador**, não instalada. Disponíveis e usadas: `rightware-design:impeccable`, `rightware-design:web-design-guidelines`, Playwright + Chromium do contentor. Sem Chrome MCP. Nenhuma dependência runtime adicionada.
- Inventário: 37 páginas = 32 operacionais + 5 de revisão (só `ORDERX_REVIEW=1` em dev; 404 em produção); 5 route handlers (3 exportações CSV, `manus-routes.json`, `maqueta/[[...path]]`).

### Harness (sem dados reais)

- `tests/visual/seed_demo.mjs <db novo> <json 0600>` — base descartável construída pelos repositórios reais na ordem de `db()`: proprietário, 4 colaboradores activos (atendimento/stock/financeiro/estafeta) + 1 convite pendente, 6 produtos (1 com editorial, 1 pausado, 2 com stock gerido, 1 sem stock), 12 encomendas fictícias em vários estados (custódia despachada/entregue/devolvida/cancelada), cobranças declarada/conferida, triagem, proposta de stock, proposta financeira, atribuição a estafeta. Segredos aleatórios só no JSON do scratchpad.
- `tests/visual/capture.py <base> <demo.json> <dir> [label]` — 28 rotas do proprietário + 7 públicas + `/colaborador` por cada perfil, a 390/820/1440; regista estado HTTP, scroll horizontal (com elementos culpados), erros de consola/página e hidratação. Evidências só no directório indicado (fora do repositório).

### Verificações executadas (CP00, HEAD 3ad79e3)

| Verificação | Resultado |
|---|---|
| Node | v24.22.3 |
| `npm ci` | OK |
| Suite unitária `node --test tests/*.test.mjs tests/operations/*.test.mjs` | 183/183 pass |
| `next build` (produção) | OK |
| Captura linha de base (flags ON só na base descartável) | 117 capturas; 0 scroll horizontal; 0 hidratação; 404 apenas nos contratos esperados (`/c/<inexistente>`, `/recebido` sem cookie de recibo) |

### Defeitos visuais da linha de base (a corrigir nos CP seguintes)

| ID | Ecrã | Defeito |
|---|---|---|
| VB01 | Shell proprietário 1440 | Rail navy termina a 100vh; em páginas longas o fundo fica branco por baixo |
| VB02 | Resumo 1440 | Valores em MT quebram em duas linhas nas métricas (5 colunas estreitas) |
| VB03 | Colaborador (4 perfis) | Sem shell nem hierarquia: “Sair” como acção primária de largura total; cada pedido repete “Confirmo” + botão primário; estados em texto corrido |
| VB04 | Landing | Subtítulo do hero com contraste insuficiente sobre navy; painel ilustrativo com raio/gradiente acima do sistema |
| VB05 | Resumo 390 | “Gestão da loja” isolado sob o nome da loja; referências longas quebram em 2 linhas |
| VB06 | Comprador | Recibo `/recebido` só alcançável por submissão real — captura a acrescentar ao harness (CP05) |

## Próxima acção

CP01: consolidar tokens (navy/azul/azul claro/fundo, Manrope, raios e sombras contidos), corrigir VB01/VB04, splash de carregamento real sem atraso artificial e sem `loading.js` (preserva 404 e redireccionamentos), ecrãs de login proprietário/colaborador e activação.
