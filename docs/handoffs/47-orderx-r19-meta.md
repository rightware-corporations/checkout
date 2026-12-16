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

## META-R03 — preparação de verificação de domínio
Implementado suporte opcional à meta tag facebook-domain-verification na página inicial, exclusivamente por configuração da instalação, não pelo comerciante. Usar apenas com autorização do titular do domínio próprio e do portfólio Meta. Preferir DNS TXT quando o titular controla o DNS. Não reivindicar domínios de Railway/Vercel. O filtro rejeita os domínios dessas plataformas, código HTML, origens divergentes e modos demo/preview.
Variáveis de build (Next homepage estática): ORDERX_COMMERCIAL=1, ORDERX_ORIGIN=https://<dominio-autorizado>, ORDERX_META_VERIFICATION_DOMAIN=<dominio-autorizado>, ORDERX_META_VERIFICATION_CODE=<somente-valor-content-da-tag>. Ausentes por defeito. Verificar HTML publicado e concluir Verify Domain na Meta. Não afirmar domínio verificado antes da confirmação externa. Esta configuração não envia eventos nem exige CAPI token.
Teste unitário adicionado. CI anterior iniciado; HEAD final e execução CI devem ser confirmados separadamente.

## META-R04 — configuração por produto (requisito esclarecido pelo operador)
Cada checkout actual corresponde a um produto. O proprietário pode escolher herdar o Pixel geral, configurar ID próprio ou desactivar. A escolha específica prevalece; pode funcionar sem Pixel geral. Um ID pode ser reutilizado na mesma loja, mas não entre lojas (restrição de segurança local, não prova de titularidade Meta). Configurações aditivas e auditadas. Nunca activar envio real sem validação autorizada.
CI 49857108669 PASS no SHA ce06787. CI 49857277367 FAIL no navegador: a interceptação do SDK externo não assegurou o simulador (pedido signals/config abortado). Não repetir teste com SDK real. Implementado modo mock em loopback, stub inline sem pedidos externos, com testes de precedência, isolamento e opt-out. Validação final pendente. O Pixel do cliente não é necessário para desenvolvimento, mas a atribuição externa e a compatibilidade do iframe continuam não verificadas. Não declarar integração comercial pronta. R18/VEXEL/Railway intactas.

## R19 — incremento comercial consolidado
Adições: preço anterior opcional validado no servidor, preço actual preservado como base da cobrança, preço riscado e poupança no checkout; mínimo de stock e alertas internos; motivo opcional de reposição; Meu Checkout independente com título, descrição e contacto WhatsApp opcional; preferências de loja e alertas internos; métricas 7/30/90 dias por data de criação em Maputo, valores de pedidos/entregues/conciliados separados; relatórios acessíveis ao proprietário; navegação lateral desktop. Esquemas aditivos, operações tenant-scoped, nenhuma alteração nos planos. Não são notificações externas. Não reproduz as referências Lovable bloqueadas. CAPI, Purchase externo, diagnóstico Meta, alteração de palavra-passe, push/e-mail, fluxos avançados de stock e paridade visual final ainda não concluídos. CI deve validar HEAD exacto. Não publicar antes de GO.

## Eventos COD e diagnóstico local
Consentimento do comprador reflectido no formulário; início do checkout no frame isolado; eventos locais OrderPlaced na transacção de compra e Purchase só após conciliação integral de numerário. Requer Pixel activo e autorização. ID determinístico e unicidade por encomenda/evento, nenhuma chamada externa CAPI. Rascunho mínimo de evento CAPI sem user_data, não é payload pronto para envio. Não afirmar atribuição, deduplicação navegador/servidor ou aprovação Meta. Revogação pós-compra/retenção, parâmetros de correspondência, autorização do titular do Pixel, segredo CAPI protegido e validação externa são pré-requisitos de produção. CI 49858999566 PASS para override por produto; consolidação seguinte aguarda validação de HEAD.

## Encerramento do lote consolidado
Alteração de palavra-passe pelo proprietário com confirmação actual, rate limit e revogação de sessões/tokens de recuperação. Motivos de contagem e reposição associados ao histórico e CSV. Consentimento do Pixel vinculado ao ID exibido para impedir alteração de destinatário entre visita e compra. Testes específicos de navegador para preços, checkout, relatórios, stock, consentimento e evento de início. Não declarar validação final até CI do HEAD. Sem deploy, sem pagamentos, sem alterações a main/VEXEL/Railway.
