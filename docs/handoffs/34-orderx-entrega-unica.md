# ORDERX V1.2 — Missão única de entrega | 16 de Dezembro de 2026

Estado inicial — âmbito proposto e registado. Implementação e validação pendentes.
Branch feat/orderx-v11-demo-plans. Base 041452f17f271919e4eaa41e431b04a15a14b312. Ler handoffs 32 e 33.

## Resultado a apresentar ao cliente

Uma demonstração navegável de uma venda de ponta a ponta. O vendedor entra, cria um produto, copia o link e encontra o pedido após a confirmação do comprador. Uma execução contínua, uma revisão final. R00 a R08 são tarefas internas da mesma missão. Registar progresso e bloqueios aqui sem pedir aprovação por tarefa.

## Critérios de aceitação

- [ ] Entrada única sem selector de perfil. Na demonstração indicar a simulação e impedir a recolha de credenciais reais. Preservar permissões existentes.
- [ ] Painel com Produtos e Pedidos em destaque. Manter operações avançadas acessíveis em segundo plano.
- [ ] Criar produto e configurar checkout no mesmo percurso. Copiar link e pré-visualizar directamente no produto.
- [ ] Comprar pelo telemóvel com contacto, morada, quantidade, total e confirmação. Validar com e sem oferta adicional.
- [ ] Ver o pedido na loja no mesmo navegador, com total e estado correctos. Explicar que dispositivos diferentes não partilham dados nesta versão.
- [ ] Preservar Básico 237 MT (2 produtos activos, 60 pedidos/mês), Premium 697 MT (12, 10.000) e Escala 1.237 MT (ilimitados). Order Bump apenas nos dois últimos.
- [ ] Build, regressão e percurso completo a 390 e 1440 px. Registar SHA testado, PASS/FAIL/BLOCKED, capturas, link da candidata e limitações. Falha num passo essencial impede declarar a demonstração pronta.

## Decisões e limites

Os áudios de 13 e 15 de Dezembro pedem simplificação e remoção da escolha de perfil. Usar Ucodefy como referência principal e VendaPro como complementar. A assinatura expirada limitou a consulta da VendaPro. Não importar dados nem credenciais das referências.

A base é uma demo localStorage. Entrega de demonstração é uma proposta de âmbito para hoje. Produção exige autenticação real unificada, persistência partilhada, controlo de quotas no servidor e facturação. Não apagar módulos existentes, substituir a demo pública, alterar main ou lançar cobranças nesta missão sem decisão expressa.

## Suporte WhatsApp — concluído na branch de demonstração

Pedido do cliente integrado nesta missão. Atalho com ícone e nome Larson Boane no rodapé público, entrada e navegação do comerciante. Mensagem genérica editável, sem dados da conta ou envio automático. Contacto definido em support-link.js. Não confundir com atendimento ao comprador de cada loja.
Build PASS. Chromium 9/9 em /, /entrar e /demo/comercio/catalogo a 390, 820 e 1440 px. Link visível e accionável, destino e mensagem verificados sem abrir conversa externa. Sem overflow horizontal. Sem alteração da versão pública. Restantes critérios continuam pendentes.
