# ORDERX V1.3 | Candidata comercial, 16/12/2026

Branch feat/orderx-v13-commercial, base 4f20ec722be45da590ba2e87cb822f2a690ecfb7. SHA de aplicação f4047971213e714fa0da8f119d429619c64f0fbc. Implementação em 4339ea64e530e6e4ad3cf49301db58c5902dceb0, seguida apenas da separação do teste comercial anterior e do novo ensaio, repetido com o nome definitivo. O último checkpoint de documentação não altera o runtime.

## Resultado

| Frente | Estado | Evidência |
|---|---|---|
| C01–C03 | PASS local | Duas lojas, administrador e colaboradores. Registo, aprovação, activação, entrada única, persistência e revogação. |
| C04–C05 | PASS local limitado | Pagamento manual fictício de 697 e 237 MT. Repetição de referência, montante incorrecto e expiração cobertos em testes. Sem integração com carteiras. |
| C06–C08 | PASS no percurso testado | Criação, checkout público em navegador independente, Order Bump, stock, encomenda, atribuição ao estafeta, entrega, separação de lojas. |
| C09 | PASS local | Node 24.24.0, Next 16.4.6, build e 253/253 testes, Chromium em contextos independentes, backup, reinício e restauro. |
| C10 | BLOCKED para produção | Sem domínio comercial, volume externo ou alojamento persistente validado nesta execução. Sem autorização de abertura pública. |

A oferta adicional da SQLite inicialmente falhou na passagem ao cliente React. Convertida para objecto simples e repetido o percurso. O checkout de 2 × 500 MT + entrega de 50 MT + 150 MT de complemento produziu 1.200 MT. A loja Sol não viu os dados do pedido de Amora.

## Reproduzir

Definir CHROMIUM com o executável instalado e usar Playwright Python. Executar npm ci em ambiente limpo. Nesta sessão foram reutilizadas as dependências do laboratório anterior. Executar npm run build, node --test tests/*.test.mjs e python3 tests/commercial_v13_browser.py. O teste cria ficheiros temporários, inicia o processo em 127.0.0.1:3467 e não usa contas de produção. Ver deploy/COMMERCIAL.md. Logs resumidos em docs/evidence/v13/OUTPUT.txt e capturas no pacote ORDERX-V1.3-Evidencias.zip.

## Decisões e pendências

GO para avaliação em laboratório. NO-GO público. ORDERX_COMMERCIAL=1 é um modo novo. Não migra as lojas antigas, não substitui a demonstração Vercel e não oferece sincronização a partir da demo. E-mail único por conta, uma loja por titular, pagamento manual integral e mudança de plano após vencimento. Confirmar estas regras com o operador.
O catálogo comercial usa imagem por URL. As rotinas avançadas de custódia, conciliação, correcções e relatórios da instalação antiga não foram migradas. Pagamento na entrega, sem cobrança automática. Faltam recuperação de palavra-passe, validação de canais de identidade, protecção perimetral, auditoria independente, retenção e ensaio de produção no alojamento final. Os testes funcionais não certificam segurança.
