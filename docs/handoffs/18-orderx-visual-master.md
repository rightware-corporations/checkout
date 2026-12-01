# 18 — OX-VISUAL-MASTER-01 (Claude)

Branch autorizada: `feat/orderx-visual-v1`. RC01 (`feat/orderx-full-integration`) **não é modificada**.
HEAD inicial: `3ad79e3827c4c124a7a6e17904110f89a171b841` (contém o tip RC01 `88f5fa8`). HEAD final: actualizado a cada checkpoint.

## Estado dos checkpoints

| CP | Âmbito | Estado |
|---|---|---|
| CP00 | Reconciliação, inventário, ferramentas, harness de captura, linha de base | concluído |
| CP01 | Design system, identidade, splash, autenticação | concluído |
| CP02 | Proprietário e comércio | concluído (refinamento) |
| CP03 | Operações e administração | concluído (refinamento) |
| CP04 | Colaboradores | concluído |
| CP05 | Comprador | concluído |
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

## CP01–CP05 — alterações (apresentação apenas)

Nenhuma alteração a regras comerciais, RBAC, autenticação/sessões, persistência/schema, contratos HTTP, endpoints, flags ou rotas de revisão. Nenhuma dependência nova.

| Área | Alteração | Ficheiros |
|---|---|---|
| Tokens | Navy/azul/azul claro/fundo do brief como única fonte (`visual-v1.css` deixou de usar #081d3b); raios, sombras, linha, texto sobre navy, `::selection`, `accent-color`/`caret-color` | `tokens.css`, `visual-v1.css` |
| Anti-slop | Removidos gradientes radiais e anéis decorativos (login, painel de prioridade, rail, hero, colaboradores); raios 24/20 px → 16 px | `visual-v1.css` |
| Splash (V02) | `SubmitSplash`: ecrã de marca com logótipo oficial, visível **apenas** enquanto o pedido real do formulário está pendente (`useFormStatus`), em login do proprietário, login/activação de colaborador e submissão do comprador. `NavPending`: banda fixa durante a navegação real do rail (`useLinkStatus`, `prefetch={false}`). Sem `loading.js`, sem temporizadores | `pending-splash.js`, `store-frame.js`, páginas de login e checkout |
| Landing | Hero navy coerente (subtítulo #C3D2E6 sobre navy — antes cinzento sobre navy), 1 coluna a ≤760 px | `visual-v1.css` |
| Login colaborador | Painel de marca com descrição factual dos perfis; título “Entrar como colaborador”; ligação duplicada removida (os separadores já existem) | `colaborador/page.js` |
| Resumo | Valores em MT sem quebra (tamanho por container query) | `visual-v1.css` |
| Barra superior | “Gestão da loja” deixa de parecer botão (era rótulo sem acção) | `visual-v1.css` |
| Encomendas | Filtros ocupam o painel inteiro | `visual-v1.css` |
| Administração equipa | Confirmações numa linha (caixa 18 px + frase); “Revogar acesso” como acção destrutiva; “Rejeitar proposta” secundária; estados `pending/approved/rejected` → Pendente/Aprovada/Rejeitada | `equipa/*`, `team-shell.js`, `foundation-parts.js` |
| Colaboradores (V07) | `TeamHeader` comum (marca, perfil, utilizador, Sair secundário); painéis com cabeçalho; linhas com etiqueta de estado; atendimento com fila de triagem em primeiro (DOM = ordem visual); acção principal primária e restantes secundárias; estafeta com destinatário/morada estruturados; financeiro em duas colunas | `colaborador/page.js`, `courier-workspace.js`, `finance-workspace.js`, `team-shell.js` |
| Comprador (V08) | Splash na submissão; recibo com ícone desenhado (era carácter ✓) e referência identificada; eyebrow redundante removido | `c/[slug]`, `recebido`, `orderx-glyph.js` |

### Splash — decisão

O conceito 01 mostra um ecrã de marca. Um splash de página inteira na carga inicial obrigaria a atraso artificial ou a `loading.js`, que transmite 200 antes de `notFound()`/`redirect()` e quebra os contratos 404/307. O splash foi ligado aos únicos carregamentos reais perceptíveis: validação de credenciais (KDF) e registo da encomenda. Ensaio (`splash_probe`): visível durante o pedido, removido na resposta; credencial errada → alerta uniforme e `?erro=acesso`; credencial válida → `/gestao`; banda de navegação vista e removida após `/gestao/relatorios`. HTTP após CP01: `/c/<inexistente>` 404, `/recebido` 404, `/gestao/revisao` 404, `/maqueta` 404, `/gestao/encomendas` sem sessão 307→`/gestao`.

### Defeitos da linha de base — estado

| ID | Estado |
|---|---|
| VB01 | Não é defeito: rail é `sticky` (top=0 após scroll, verificado); corte só na captura de página inteira |
| VB02 | Corrigido |
| VB03 | Corrigido (CP04) |
| VB04 | Corrigido |
| VB05 | Parcial: rótulo corrigido; referências longas continuam a quebrar a 390 (formato da referência é contrato) |
| VB06 | Corrigido: harness faz a submissão real e captura o recibo nas 3 larguras |
| VD01 | Novo, corrigido: formulário do estafeta a 390 cortado por `overflow:hidden` — detector do harness alargado para conteúdo cortado |

### Verificações executadas (CP05, build final deste commit)

| Verificação | Resultado |
|---|---|
| Suite unitária | 183/183 pass |
| `next build` | OK |
| Capturas (`capture.py`, flags ON só na base descartável) | 126 capturas (28 rotas do proprietário, 9 públicas/alternativas, 4 perfis de colaborador, recibo do comprador × 3 larguras); 0 scroll horizontal; 0 conteúdo cortado; 0 hidratação; 0 erros de consola inesperados; 404 só nos contratos |
| Regressão (base descartável por ensaio) | team_security 15, login_throttle 6, finance ON 9 / OFF 2, attendance 6, courier ON 10 / OFF 1, instance 6, nav_activity 3, commercial PASS, checkout_lifecycle 10, identity_session 9, receipt_privacy 5 — todos PASS |

Falha encontrada e corrigida durante a regressão: `identity_session` localiza a consulta pelo título acessível “Encomendas · 100 por página”; a primeira versão do CP04 separou o sufixo do título. Reposto o nome acessível exacto (sufixo estilizado dentro do `h2`); os 8 ensaios que tocam `/colaborador` repetidos e PASS. Os outros 5 (throttle, navegação, comercial, ciclo de checkout, recibo) passaram no build imediatamente anterior, que só diferia nesses títulos.

Nota operacional: `checkout_lifecycle_browser.py` escreve `c03b-evidence/` na raiz por defeito; usar `ORDERX_C03B_EVIDENCE_DIR` fora do repositório (pasta removida, não publicada).

## Próxima acção

CP06: auditoria integrada — capturas com as flags por defeito (OFF), percurso de teclado e foco visível nos ecrãs principais, textos longos e valores elevados, estados vazios (base nova), contraste medido; matriz de qualidade de 100 pontos. CP07: sem infraestrutura de preview privado autorizada — fica pendente de autorização do operador.
