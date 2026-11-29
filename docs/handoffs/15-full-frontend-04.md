# OX-COD-04 · Revisão privada
Baseline 834a517229402a97a1c9e4e4794ab6029b88cb6c. Recuperar com git clone --branch feat/orderx-full-frontend-04 https://github.com/rightware-corporations/checkout.git. HEAD de cada checkpoint: git log --oneline -- docs/handoffs/15-full-frontend-04.md. Saldo Work indisponível.
## 01 · Logística e inventário
C07, C07.a, C13, C13.a e C13.b em app/(loja)/gestao/revisao/[loja]/[papel]/operacao; componentes em frontend/operations (layout, catálogo local de vistas, cenário em memória, tabela e logística). Dados derivados do contexto sintético autorizado. Entrada: /gestao/revisao/amora/gestora/operacao/entregas. Regressão 20/20 e build Next passaram. Browser e avaliação visual pendentes. Próximo: cobranças, tarefas, notificações.

## 02 · Operação
Entrada remota 821204f. C08/C06/C14 implementados em work.js, scenario.js, views.js e screen.js: declaração/conferência e divergência, atribuição, reagendamento, conclusão e leitura de notificações. 20/20 regressões. Chromium abriu os oito destinos a 390/820/1440 sem overflow e capturou 24 PNG; visitante encaminhado ao login, perfil/loja inválidos recusados no ensaio. Primeira tentativa de browser sem ligação por isolamento do servidor; repetida em processo agrupado. Um aviso de hidratação menciona caret-color da captura. Repetir com caret initial e confirmar diagnóstico no checkpoint final. Pequena mudança posterior no armazenamento em memória das notificações a revalidar. Próximo: clientes, ficha, relatórios e actividade. Saldo indisponível.

## 03 · Informação operacional e verificação integrada
Entrada remota 257f5da. C05/C05.a, C10 e C12 implementados em information.js, views.js e screen.js. Ficha com histórico e sinalização de ambiguidade, relatório por dia derivado dos saldos do cenário, histórico local com origem/actor, objecto, data e motivo. A subnavegação do módulo preserva o cenário enquanto o layout permanece montado; recarregar ou sair do contexto repõe a fixture. O shell existente mantém os seus atalhos originais.
Teste próprio tests/operations/review_browser.py: definir CHECKOUT_TEST_URL, SELLER_PASSWORD, ORDERX_EVIDENCE_DIR e opcional CHROMIUM_PATH num dev server com ORDERX_REVIEW=1 e SQLite temporária. Corrigida associação da etiqueta Origem após timeout do teste. Execução final passou pelos 12 destinos nas três larguras (36 PNG), login convidado, 404 de contexto/papel inválido, loja vazia, correcção recusada e válida, movimento, atribuição/entrega/declaração/conferência, tarefa, leitura, ficha ambígua, relatório vazio e histórico local. Zero marcadores de hydration no log final com caret initial. Build Node24 e 20 regressões passaram. Em processo next start com ORDERX_REVIEW=1 os 12 caminhos devolveram 404 ao convidado sem a referência sintética. Publicação via GitHub em três commits com identidade de árvore verificada; git push do terminal sem credencial. Saldo Work indisponível. Próximo: QA visual independente e reconciliação por integração; sem promoção de matriz nem autorização de regras reais.

## Integração final · unidade 1
Entrada 5810c69a39da453e1c784611535c53871835ed7b. Menu desktop/mobile em store-frame.js liga os módulos privados existentes, usa a lista de vistas operacionais por papel e mantém a gestão do vendedor separada da revisão. Sem alterações às implementações 04/05. git diff --check executado. Build/Chromium pendentes no momento deste checkpoint. Saldo Work indisponível.

## Integração final · Chromium
Runtime verificado 0e62473. Node 24: build de produção e 22/22 unitários passaram. Em Chromium, a partir de /gestao, login → Revisão privada → 20 destinos por clique no menu, a 390, 820 e 1440 px (60 visitas com URL, título, largura e ausência de pageerror verificados). Em cada largura: perfil Estafeta, menu sem correcção de stock, mudança para Casa Nala, missão vazia e regresso à gestão operacional. Evidências: 3 PNG do menu e percursos.json. Em next start com ORDERX_REVIEW=1: índice e 20 rotas privadas responderam 404 tanto para convidado como para vendedor com sessão confirmada (42 verificações). O ensaio valida o shell e os destinos; QA aprofundado de cada formulário e aceitação de produção pertencem às respectivas frentes. Sem deploy. Saldo Work indisponível.


## FULL-04.B · Consultas e CSV
Baseline indicada 5cce224; HEAD observado 12b3941. Consultas parametrizadas, datas inclusivas de Maputo, catálogo por ID, paginação, agregados em centavos e CSV autenticado. Validação JS de fórmula Unicode e escape de delimitador/aspas executada. Integração SQLite/HTTP pendente. Próximo: fila e dashboard. Saldo indisponível.


## FULL-04.B · Interface comercial
Checkpoint de consultas 2368cc2. Fila persistente com filtros combináveis e exportação integral da selecção, 50 pedidos por página e detalhe existente. Dashboard distingue bruto/cancelado/entregue. CSS local. Build e browser pendentes. Próximo: testes de consultas e CSV.


## FULL-04.B · Verificação comercial
Interface publicada em b012695. Três casos de tests/reporting_orders.test.mjs executados sobre o código de consulta e CSV em V8 com SQLite 3.54.1 (sql.js, adaptador de statements em memória). Verificados duas ofertas de um produto, limites UTC/Maputo, estado e província, pesquisa literal, 50/6 páginas com 56 linhas exportáveis, somatórios exactos e base vazia, datas inválidas e neutralização de fórmulas. Verificação isolada do handler com seller=false devolveu 401 antes de consultar a BD. Executor de projecto indisponível: node --test tests/reporting_orders.test.mjs, build Next, HTTP autenticado real e mobile por verificar por Claude no SHA integrado. Sem modificação de inventário, detalhe, persistência ou submissão. Saldo indisponível.
