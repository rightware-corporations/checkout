# 18 — OX-VISUAL-MASTER-01 (Claude)

Branch autorizada: `feat/orderx-visual-v1`. RC01 (`feat/orderx-full-integration`) **não é modificada**.
HEAD inicial: `3ad79e3827c4c124a7a6e17904110f89a171b841` (contém o tip RC01 `88f5fa8`). Commits: CP00 `f468618`, CP01–CP05 `439494f`, CP06/CP07 = commit que contém esta linha (ver `git log`).

## Estado dos checkpoints

| CP | Âmbito | Estado |
|---|---|---|
| CP00 | Reconciliação, inventário, ferramentas, harness de captura, linha de base | concluído |
| CP01 | Design system, identidade, splash, autenticação | concluído |
| CP02 | Proprietário e comércio | concluído (refinamento) |
| CP03 | Operações e administração | concluído (refinamento) |
| CP04 | Colaboradores | concluído |
| CP05 | Comprador | concluído |
| CP06 | Auditoria visual e funcional integrada | concluído |
| CP10–CP13 | OX-VISUAL-MASTER-02: baseline, consolidação CSS, páginas de detalhe, regressão integral | concluído (ver abaixo) |
| CP07 | Preview privado e entrega | entrega no branch concluída; preview HTTPS **bloqueado: sem infraestrutura autorizada** |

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

### Verificações executadas (CP05, commit 439494f)

| Verificação | Resultado |
|---|---|
| Suite unitária | 183/183 pass |
| `next build` | OK |
| Capturas (`capture.py`, flags ON só na base descartável) | 126 capturas (28 rotas do proprietário, 9 públicas/alternativas, 4 perfis de colaborador, recibo do comprador × 3 larguras); 0 scroll horizontal; 0 conteúdo cortado; 0 hidratação; 0 erros de consola inesperados; 404 só nos contratos |
| Regressão (base descartável por ensaio) | team_security 15, login_throttle 6, finance ON 9 / OFF 2, attendance 6, courier ON 10 / OFF 1, instance 6, nav_activity 3, commercial PASS, checkout_lifecycle 10, identity_session 9, receipt_privacy 5 — todos PASS |

Falha encontrada e corrigida durante a regressão: `identity_session` localiza a consulta pelo título acessível “Encomendas · 100 por página”; a primeira versão do CP04 separou o sufixo do título. Reposto o nome acessível exacto (sufixo estilizado dentro do `h2`); os 8 ensaios que tocam `/colaborador` repetidos e PASS. Os outros 5 (throttle, navegação, comercial, ciclo de checkout, recibo) passaram no build imediatamente anterior, que só diferia nesses títulos.

Nota operacional: `checkout_lifecycle_browser.py` escreve `c03b-evidence/` na raiz por defeito; usar `ORDERX_C03B_EVIDENCE_DIR` fora do repositório (pasta removida, não publicada).

## CP06 — auditoria integrada (build final)

Correcções do CP06: miniatura “Sem fotografia” cortada a 390 px (legenda passa a texto acessível em miniaturas ≤88 px); foco dos campos de data. Seeder com modo `empty` e dados de stress (nome com 113 caracteres, 1 250 000,00 MT, total de 3 750 450,00 MT).

| Verificação | Resultado |
|---|---|
| `next build` / unitários | OK / 183 de 183 |
| Capturas flags ON (base descartável) | 126; 0 scroll; 0 corte; 0 hidratação; 0 erros |
| Capturas flags OFF (configuração por defeito) | 126; 0 scroll; 0 corte; 0 hidratação; 0 erros |
| Estados vazios (base só com proprietário) | 75; 0 scroll; 0 corte; 0 erros |
| Foco por teclado (`focus_probe`, 11 ecrãs × 390/1440, 40 Tabs cada) | 22/22 sem elementos focados invisíveis |
| Contraste (pares em uso) | mínimo 5,76:1 (secundário sobre fundo); todos ≥ AA |
| Splash | visível só durante o pedido real; erro → alerta uniforme; sucesso → `/gestao`; banda de navegação removida após navegar |
| Contratos HTTP | `/` `/gestao` `/colaborador` 200; `/gestao/encomendas` e `/gestao/equipa` sem sessão 307; `/c/<inexistente>`, `/recebido` sem cookie, `/gestao/revisao`, `/gestao/revisao/a/b`, `/maqueta`, `/%6Daqueta`, `/manus-routes.json` 404 |
| Regressão (13 ensaios, base descartável cada) | todos PASS (ver CP05; repetidos neste build) |

Evidências publicadas (dados fictícios, sem segredos): `docs/evidence/visual-master/` — matrizes ON/OFF/vazio, foco, splash e 47 capturas reais (13 ecrãs-chave + checkout × 390/820/1440, splash × 2). Conjunto integral (≈330 capturas) no scratchpad da sessão, não publicado.

## Matriz de cobertura V01–V08

| Grupo | Ecrãs | Estado |
|---|---|---|
| V01 Identidade/fundação | tokens, logótipo oficial, Manrope, estados, foco, selecção | coberto |
| V02 Entrada | splash (pedido real), landing, login proprietário, login colaborador, activação de convite | coberto |
| V03 Proprietário | resumo (com dados e vazio) | coberto |
| V04 Comércio | catálogo, produto, edição, novo, publicar, checkouts, checkout, clientes, ficha de cliente, encomendas, encomenda | capturados e auditados; refinamento sistémico (filtros, confirmações, miniaturas) |
| V05 Operações | stock, ficha de stock, entregas, cobranças, notificações, actividade, segurança, relatórios | capturados e auditados; sem defeitos de layout |
| V06 Administração | equipa, atendimento, correcções, financeiro, estafetas, instância, definições | coberto (hierarquia de acções, estados legíveis) |
| V07 Colaboradores | atendimento, stock, financeiro, estafeta | coberto (estrutura nova) |
| V08 Comprador | checkout, checkout pausado, erro de stock, erro de pausa, 404, recibo | coberto |

Módulos do quadro conceptual sem funcionalidade real (gráficos, métricas extra) **não** foram criados.

## Matriz de qualidade (autoavaliação, 100 pontos)

| Critério | Máx. | Pontos | Fundamento |
|---|---|---|---|
| Fidelidade ao conceito | 25 | 21 | Paleta, logótipo, rail navy, splash, colaboradores e comprador alinhados; mantidos eyebrows e composição existente das páginas de comércio (refinamento, não redesenho) |
| Hierarquia | 15 | 13 | Acções primária/secundária/destrutiva distintas; fila principal primeiro; páginas de detalhe ainda densas |
| Consistência | 15 | 12 | Tokens únicos; persistem três camadas CSS (`global` → `foundation` → `visual-v1`) |
| Responsividade | 15 | 14 | 0 scroll/corte nas 3 larguras com textos longos e valores elevados; referências UUID quebram a 390 |
| Usabilidade/acessibilidade | 15 | 14 | Foco visível 22/22; contraste AA; splash `role=status`; nomes acessíveis preservados |
| Código | 15 | 11 | Sem dependências, só apresentação; dívida: `foundation.css` (26 KB de sobreposições) por consolidar |
| **Total** | 100 | **85** | **Abaixo do alvo de 90.** Para atingir 90, é preciso consolidar as camadas CSS num único sistema e rever a densidade das páginas de detalhe, com regressão integral: trabalho dedicado, não executado nesta sessão |

## CP07 — entrega

- Código visual e build de produção no branch autorizado `feat/orderx-visual-v1`; RC01 `88f5fa8` contida e inalterada; sem merge, deploy ou force push.
- **Preview HTTPS privado: não executado.** Não existe infraestrutura autorizada; exige autorização do operador (host, domínio, acesso restrito).
- Acesso de demonstração (5 perfis + comprador): gerado pelo `seed_demo.mjs` numa base descartável; as credenciais ficam só num JSON 0600 fora do repositório e devem ser entregues ao operador por canal privado. Nenhuma credencial em Git ou nas evidências.

# OX-VISUAL-MASTER-02 — consolidação e meta 90

Baseline: `16a13c323dd0b6cb6c4c3d6230ee70a671662120`. Branch `feat/orderx-visual-v1`. Sem alterações a backend, RBAC, autenticação, persistência, regras comerciais ou contratos HTTP; `feat/orderx-perf-01` e `feat/orderx-full-integration` intocadas.

## CP10 — baseline e auditoria

- Capturas da baseline: 136 ecrãs de produção (flags ON, base de demonstração determinística, inclui estados interactivos: menu móvel, activação de convite, erro de login) + 140 da revisão privada (70 páginas × 390/1440, servidor dev com `ORDERX_REVIEW=1`, só local).
- Ferramentas novas: `tests/visual/pixel_diff.py` (antes/depois por pixel), `tests/visual/capture_review.py`, `tests/visual/style_diff.py` (estilos computados elemento a elemento entre dois servidores), `tests/visual/css/{audit,merge,organize}.mjs` (análise e consolidação conservadora; `postcss` é dependência transitiva fixada do Next, sem alterar dependências).
- Auditoria inicial: `foundation.css` 336 regras / 70 selectores repetidos / 10 classes sem uso; `global.css` 15 repetidos / 5 sem uso; `visual-v1.css` 14,6 KB global a sobrepor ambos por especificidade.

## CP11 — consolidação CSS

| Passo | Resultado | Verificação |
|---|---|---|
| m1 fusão conservadora (`merge.mjs`) em `foundation`/`global` | 96 declarações sempre sobrepostas removidas | pixel: 133/136 + 140/140 idênticos (3 = referência aleatória do recibo) |
| m2 desmontagem de `visual-v1.css` (removido) | login → `global.css`; landing → `vitrine.css`; shell → `foundation.css`; colaboradores → `team.css` (importado por `team-shell.js`); comprador → `(comprador)/comprador.css`; splash → `pending-splash.css`; aliases `--ox-v1-*` substituídos por tokens | pixel: idêntico |
| m3–m4 camadas `@layer ox-base, ox-components, ox-pages` em todos os ficheiros; overrides `.ox-workspace …` dobrados nas regras base; formato legível uniforme | precedência entre ficheiros deixa de depender de especificidade/ordem de chunks | ver alterações aceites abaixo |
| m5 selectores mortos (verificados: sem uso em JS/HTML/testes, sem geração dinâmica) | 36 selectores removidos (`ox-dashboard-grid`, `ox-disabled`, `ox-logo-full`, `ox-nav-mark`, `ox-nav-soon`, `ox-review-context`, `.hero`, `.ctas`, `.paper`, `.receiptHead/Foot`, `.sample*`, `.s1/.s2`). **Mantido** `ox-distribution-1..4` (gerado por `"ox-distribution-"+index`) | pixel |
| m6 reorganização de `foundation.css` por componente (ordenação topológica que só preserva pares dependentes; aninhamento JSX verificado) | 11 secções contínuas (shell, títulos, prioridade, métricas, estados, encomendas, stock/produtos, filtros, acções, vazios, elementos); selectores repetidos 70 → 15 (todos sobreposições `@media` com ordem relevante) | pixel + varredura de estilos |

Falhas encontradas e corrigidas durante o CP11 (pela comparação, não pelos ensaios): (1) override dos filtros na camada errada → movido para o dono `fila.css` como variante `.ox-report-filters .ox-report-links` (o mesmo nome é usado no cabeçalho da lista, onde o espaçamento entre extremos é intencional); (2) `max-width` do filtro necessário após a remoção do override; (3) alinhamento de `label.check` no detalhe de checkout; (4) bug da ferramenta de reorganização com selectores agrupados (especificidade calculada sobre a lista) que alterava o ícone das métricas a 390 px — corrigido antes do commit.

Alterações visuais aceites (varredura de estilos computados, 33 ecrãs × 390/820/1440, contra a baseline — lista exaustiva): raio do item activo do menu 6 → 8 px (token `--ox-radius-s`, antes imposto por regra genérica); borda das linhas de encomenda `#CED9E2` → `#CFD9E6` (token); largura máxima dos formulários de checkout 620 → 640 px e dos formulários de colaborador 620 px → 100 % (o botão “Comunicar retorno à loja” deixa de quebrar); na revisão, linhas de membros 16 → 15 px e borda `#E0E7EF` (valor do próprio componente). Em todos os casos vence o valor declarado pelo componente em vez de uma regra genérica de `global.css`.

Regressão do CP11 (commit `1f0d359`): unitários 183/183; 13 ensaios de navegador PASS.

## CP12 — páginas de detalhe, referências longas, formulários, acessibilidade

| Área | Alteração (apresentação; dados, formulários, acções e mensagens mantidos) |
|---|---|
| Ficha de encomenda | Reutiliza `.ox-back` + `CommandHeader` (padrão das outras fichas); referência identificada e legível; estado + total no cabeçalho; resumo e contacto em listas de definição; históricos de estados e custódia como linha temporal; grelha 2 colunas ≥1100 px (DOM = ordem de leitura); “Cancelar na loja” como acção destrutiva; “1 unidade/unidades” |
| Ficha de cliente | Regresso no topo (padrão comum) em vez de ligação solta à direita; telefone identificado; contagem de encomendas |
| Ficha de produto | Movimento de stock numa linha (quantidade · motivo · botão) e separado do histórico (o botão encostava ao título) |
| Decisões do proprietário (correcções, financeiro) | Aprovar e rejeitar lado a lado em caixas separadas (antes empilhados sem separação); título de secção `h2` (havia salto `h1`→`h3`) |
| Referências longas | Linhas de actividade/encomendas/entregas/stock: coluna lateral limitada a metade (`fit-content(50%)`); a 390 px a referência deixava de ter largura (letra a letra, actividade com 46 279 px de altura → 13 123 px) |
| Formulários | Token `--ox-fieldBorder` (#718399, 3,9:1 sobre branco, 3,6:1 sobre o fundo — WCAG 1.4.11) em todos os campos, substituindo 4 valores (3 abaixo de 3:1); `textarea` incluído na regra base (tinha borda do browser); peso de letra dos campos uniforme; estado `:user-invalid` visível só após interacção (validação inalterada) |
| Tokens | `tests/visual/css/tokenize.mjs`: literais exactamente iguais a tokens substituídos (73), branco por papel (texto sobre escuro / superfície) |
| Alvos | “Ver todas” com ≥24 px de altura |

Falhas encontradas e corrigidas no CP12: (1) a primeira versão da ficha de encomenda quebrou o ensaio comercial (`main section strong` = “Total 2098,00 MT”, contrato anterior) — o total voltou a `<strong>Total …</strong>` no resumo e as linhas temporais usam `span`; (2) a sonda de acessibilidade detectou o esmagamento das referências na actividade, que o detector de overflow não via — acrescentado detector de texto esmagado à sonda.

## CP13 — validação final (build do commit CP12)

| Verificação | Resultado |
|---|---|
| `next build` / unitários | OK / 183 de 183 |
| Capturas flags ON / OFF / base vazia | 136 / 136 / 84; 0 scroll, 0 cortes, 0 hidratação, 0 erros de consola; 404 só nos contratos |
| Revisão privada (dev, local) | 140 capturas, 70 páginas 200 |
| Acessibilidade (`a11y_probe.py`, 36 ecrãs × 390/1440, flags ON e OFF) | 0 problemas (etiquetas, nomes, alt, ids, hierarquia de títulos, alvos ≥24 px, texto esmagado) |
| Foco por teclado | 22/22 ecrãs com anel visível |
| Contratos HTTP | iguais à baseline (200/307/404, incluindo `/%6Daqueta` e `/manus-routes.json`) |
| Regressão integral (`full.sh`: todos os `tests/*_browser.py`, base descartável por ensaio, flags ON/OFF, reinícios) | 26 execuções, todas PASS — equipa, throttle, financeiro ON/OFF, atendimento, estafeta ON/OFF, instância, navegação, comercial, ciclo de checkout, identidade, privacidade do recibo, inventário escrita/persistência, reservas ON/OFF, entregas, quadro de stock, relatórios, clientes, checkout, catálogo (dev), fundação da revisão (dev), maqueta, primeiro link |
| CSS entregue (build) | 63,7 KB → 66,1 KB bruto; 12,29 KB → 12,12 KB gzip; `visual-v1.css` (14,6 KB) deixa de ser carregado em todas as rotas |

Nota de cobertura: até ao CP11 a regressão usava o executor herdado com 13 ensaios; o CP13 passa a correr todos os ensaios de navegador do repositório.

Evidências: `docs/evidence/visual-master-02/` — antes/depois (9 pares, baseline `16a13c3` vs final), comparação pixel e varredura de estilos do CP11, matrizes ON/OFF/vazio, acessibilidade, foco, resultado da regressão. Dados fictícios, sem segredos.

## Matriz de qualidade OX-VISUAL-MASTER-02 (autoavaliação, 100 pontos)

| Critério | Máx. | Antes | Agora | Fundamento |
|---|---|---|---|---|
| Fidelidade ao conceito | 25 | 21 | 22 | Fichas de detalhe mais próximas do painel de encomendas do conceito (estado, total, factos, histórico); mantêm-se eyebrows e a composição das páginas de lista |
| Hierarquia | 15 | 13 | 14 | Encomenda, cliente, produto e decisões corrigidos; páginas de lista não redesenhadas (fora do âmbito) |
| Consistência | 15 | 12 | 14 | Tokens únicos (incl. campos), camadas, padrão de regresso e de cabeçalho comuns; restam 15 sobreposições `@media` dependentes de ordem e literais hex em CSS legado (`account.css`, só revisão) |
| Responsividade | 15 | 14 | 15 | 0 scroll, 0 cortes e 0 texto esmagado nas 3 larguras, com textos longos e valores elevados |
| Usabilidade/acessibilidade | 15 | 14 | 14 | Foco 22/22, sonda 0/72, limites de campo ≥3:1, `:user-invalid`; sem ensaio com leitor de ecrã real; campos de data no formato do locale do navegador de teste |
| Código | 15 | 11 | 13 | `visual-v1.css` dissolvido, camadas, ficheiros por dono, 36 selectores mortos removidos, ferramentas reprodutíveis; `foundation.css` continua o maior ficheiro (≈950 declarações) |
| **Total** | 100 | 85 | **92** | Meta interna ≥90 atingida, sustentada pelas evidências acima |

Riscos e limites: (1) `src/app/colaborador/page.js` não foi alterado nesta passagem (ficheiro comum com `feat/orderx-perf-01`); `team.css` é importado por `team-shell.js`; (2) as 5 alterações aceites do CP11 e a borda dos campos são mudanças visíveis intencionais; (3) a pontuação é autoavaliação, a aprovação final é do operador.

## Próxima acção

Gate do operador sobre a versão visual (92/100). Integração com `feat/orderx-perf-01` a coordenar: único ficheiro comum identificado é `src/app/colaborador/page.js`, não alterado no OX-VISUAL-MASTER-02.
