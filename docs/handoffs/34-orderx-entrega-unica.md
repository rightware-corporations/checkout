# ORDERX V1.2 — Missão única de entrega | 16 de Dezembro de 2026

Estado actualizado — candidata local validada. Publicação Vercel pendente.
Branch feat/orderx-v11-demo-plans. Base 041452f17f271919e4eaa41e431b04a15a14b312. Ler handoffs 32 e 33.

## Resultado a apresentar ao cliente

Uma demonstração navegável de uma venda de ponta a ponta. O vendedor entra, cria um produto, copia o link e encontra o pedido após a confirmação do comprador. Uma execução contínua, uma revisão final. R00 a R08 são tarefas internas da mesma missão. Registar progresso e bloqueios aqui sem pedir aprovação por tarefa.

## Critérios de aceitação

- [x] Entrada única sem selector de perfil. Na demonstração indicar a simulação e impedir a recolha de credenciais reais. Preservar permissões existentes.
- [x] Painel com Produtos e Pedidos em destaque. Manter operações avançadas acessíveis em segundo plano.
- [x] Criar produto e configurar checkout no mesmo percurso. Copiar link e pré-visualizar directamente no produto.
- [x] Comprar pelo telemóvel com contacto, morada, quantidade, total e confirmação. Validar com e sem oferta adicional.
- [x] Ver o pedido na loja no mesmo navegador, com total e estado correctos. Explicar que dispositivos diferentes não partilham dados nesta versão.
- [x] Preservar Básico 237 MT (2 produtos activos, 60 pedidos/mês), Premium 697 MT (12, 10.000) e Escala 1.237 MT (ilimitados). Order Bump apenas nos dois últimos.
- [ ] Publicação pendente. Build, regressão e percurso completo a 390 e 1440 px. Registar SHA testado, PASS/FAIL/BLOCKED, capturas, link da candidata e limitações. Falha num passo essencial impede declarar a demonstração pronta.

## Decisões e limites

Os áudios de 13 e 15 de Dezembro pedem simplificação e remoção da escolha de perfil. Usar Ucodefy como referência principal e VendaPro como complementar. A assinatura expirada limitou a consulta da VendaPro. Não importar dados nem credenciais das referências.

A base é uma demo localStorage. Entrega de demonstração é uma proposta de âmbito para hoje. Produção exige autenticação real unificada, persistência partilhada, controlo de quotas no servidor e facturação. Não apagar módulos existentes, substituir a demo pública, alterar main ou lançar cobranças nesta missão sem decisão expressa.

## Suporte WhatsApp — concluído na branch de demonstração

Pedido do cliente integrado nesta missão. Atalho com ícone e nome Larson Boane no rodapé público, entrada e navegação do comerciante. Mensagem genérica editável, sem dados da conta ou envio automático. Contacto definido em support-link.js. Não confundir com atendimento ao comprador de cada loja.
Build PASS. Chromium 9/9 em /, /entrar e /demo/comercio/catalogo a 390, 820 e 1440 px. Link visível e accionável, destino e mensagem verificados sem abrir conversa externa. Sem overflow horizontal. Sem alteração da versão pública. Ver fecho abaixo.

## Fecho da missão de demonstração — 16/12/2026

SHA testado 4d0be598698482e95e31e665e95c927ff00ff326. Node 24.24.0 e Next 16.4.6. Build PASS, node --test tests/*.test.mjs 244/244 PASS. Executar tests/demo_v12_browser.py com CHROMIUM definido e servidor local na porta 3388 com as flags do handoff 32.

R00–R07 implementados no percurso da demo. Entrada directa sem recolher credenciais, painel de dados locais, criação e publicação conjunta, checkout numa página, pesquisa e estado dos pedidos, planos e suporte. Operações avançadas continuam com dados de exemplo independentes. O número de produtos activos depende dos links publicados. Os contactos do comprador são fictícios e não são guardados.

R08 PASS local. Chromium a 390, 820 e 1440 px com duas compras por largura no Premium. 2 × 500 MT + 100 MT = 1.100 MT. Com 1 adicional de 895 MT = 1.995 MT. Cópia e abertura do link, recibo, mudança de estado após recarga e filtro verificados. Sem erros de consola ou overflow nas observações. Prévia HTML autónoma também testada. Capturas no pacote ORDERX-V1.2-Evidencias.zip.
Preview Vercel BLOCKED. API recusou target preview e a revisão automática impediu a tentativa sem target. Sem substituição da versão pública. GO para avaliação local do percurso, NO-GO para comércio real. Faltam autenticação unificada efectiva, persistência partilhada, facturação e limites no servidor. No HTML os links usam fragmentos locais e as áreas avançadas estão disponíveis apenas no projecto Next.

