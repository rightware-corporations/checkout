# ORDERX R19-META — primeiro incremento, 16/12/2026
Base R18 0c49387e9d8e4c2d968ad57a5fd1184058801b16. Branch work/orderx-r19-meta. R18 publicada permanece intacta.

## Implementado na candidata (não validado externamente)
- Configurações > Meta Business, apenas proprietário de subscrição activa.
- Pixel ID numérico, configuração e auditoria por loja, ID único entre lojas, esquema aditivo, desligado inicialmente.
- Gate de instalação ORDERX_META_PIXEL_LAB=1 (não activar na demonstração pública).
- Consentimento explícito por visita, revogável, sem bloquear compra. Frame experimental isolado, apenas PageView/ViewContent, sem dados do formulário. Testar com Meta Events Manager e Pixel autorizado antes de activar. A origem opaca pode limitar a atribuição ou impedir o SDK; não declarar integração concluída.
- Domínio partilhado: instrução DNS para titular autorizado, sem afirmar verificação. Nada de tags por comerciante no domínio partilhado.

## Pendências
CI, validação do navegador (incluindo ausência de pedidos externos antes de consentir, isolamento do DOM, revogação, comportamento em mobile), validação real de Meta e domínio. Não activar ambiente externo até GO.
InitiateCheckout, OrderPlaced, Purchase após liquidação COD, CAPI, deduplicação, diagnóstico real, política de privacidade, domínios próprios e verificação efectiva são trabalhos posteriores. Não enviar eventos de compra fictícios.
Não foram alterados VEXEL, Railway, main, planos ou dados de produção.
