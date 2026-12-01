# ORDERX — RC01 · Registo de aceite e autorização de entrega

Data de referência: 01/12/2026 (Africa/Maputo).
Estado: FUNCTIONAL_CANDIDATE / ACCEPTANCE_PENDING / PRODUCTION_BLOCKED.
Este registo é um controlo de integração, não uma aprovação comercial, ordem de instalação ou autorização de abertura pública.

## 1. Identidade e cadeia de evidência

| Referência | Conteúdo |
|---|---|
| 41a9f9ca345078e5f25a7c176af7d0b783e9653f | Código de aplicação testado; árvore ef6f9f66b835fc693ffa59f3f4fc0efb36e42ac8 segundo Work |
| e7956a95f02f7edc6585c7624c434fac2e342e16 | Checkpoint de evidências, fecho de Claude e correcção exclusiva do teste de cliente |
| 75f0b45034011f3471f00419d33267aeaaee19e0 | HEAD observado nesta reconciliação; acrescenta perímetro Nginx ensaiado por Claude, sem alteração à aplicação |

A comparação 41a9f9c..75f0b45 inclui apenas docs, testes e dois modelos Nginx. Não declarar o HEAD corrente aprovado para produção. Fixar novo SHA final após integração dos gates Work/Claude; verificar diferenças desde o código testado e repetir testes afectados, build e regressão de entrega no SHA candidato. Registar o SHA real de execução, não simplesmente HEAD. Nenhuma promoção automática de 2575400, aea9705, b8957b9 ou da branch documental histórica.

## 2. Matriz de gates (estado à data, não certificado novo)

| Gate | Estado | Evidência / condição de fecho |
|---|---|---|
| G01 Runtime e regressão unitária | PASS em 41a9f9c | Node 24.22.3, npm ci, build, 183/183; [Work](../evidence/work-final-01/verificacao.txt). Revalidar alterações posteriores. |
| G02 Jornada comercial e cliente | PASS nos cenários executados | Compra 2.098 MT, recibo, duas ofertas, persistência, cliente inexistente 404; 24 capturas + seis vistas. Revisão de aceite humano ainda não registada. |
| G03 CSV, inventário físico e leitura | PASS nos cenários executados | 11/11 dirigidos (subconjunto dos 183), 3 CSV 200/400/401, saldo 13 e três movimentos após reinício; não implica suites avançadas completas. |
| G04 Identidade e equipa | PASS reportado | [Claude FULL-QA-10](../handoffs/live-claude.md): F3 mitigado nos ensaios, AS-05 9/9, paginação 3/3, regressões anteriores identificadas por SHA; saturação residual exige perímetro. |
| G05 AS-R03 | PASS no âmbito testado | Actividade financeira/estafeta, fotos HTTPS e fallback; unitários e navegação reportados. |
| G06 AS-08 | PENDING | Auditoria dirigida concluída; remover somente com prova e regressão, ou documentar adiamento explícito se não necessário à entrega. Work responsável. |
| G07 Reservas e cobranças | INCOMPLETE | Suites inventory_board_browser.py e reports_browser.py pararam por pré-condição de flags desligadas. Execução FAIL por pré-condição, restantes NOT_RUN; não classificar como PASS nem como defeito de produção confirmado. Work executa flags on/off em laboratório. |
| G08 Perímetro | PASS em laboratório; HOST_PENDING | [Ensaio Nginx](../evidence/rc01/perimeter-nginx.json): 14/20 e 137/150 pedidos rejeitados, máximo 4 autenticações concorrentes a montante no cenário distribuído, spoof XFF 0 admitidos; TLS de teste. Validar origem e limites efectivos no destino, incluindo NAT partilhado, operações legítimas e risco residual de disponibilidade. Claude responsável. |
| G09 Backup e recuperação | LOCAL_PARTIAL / HOST_PENDING | ops_gate 5/5; cópia SQLite em fixture. Backup cifrado, chave independente, recuperação da aplicação e ensaio no destino requerem evidência. Claude responsável pelo ensaio de laboratório. |
| G10 Alojamento e segurança de produção | BLOCKED | Host, domínio, persistência, TLS, acesso controlado, rate limit, segredos, monitorização e rollback por autorizar/validar. Não usar simultaneamente proxies concorrentes nas mesmas portas. |
| G11 Smoke destino S1–S7 | NOT_RUN | [Folha de execução](04-smoke-aceite.md). Smoke automatizado é parcial. Ensaio após autorização, antes de clientes. |
| G12 Aceite e go-live | PENDING | Decisão comercial, configuração efectiva, responsável de operação/recuperação, autorização de instalação e depois autorização separada de tráfego. |

PASS local, PASS reportado e PASS no destino são classes distintas. Os números de testes acima não se somam quando são subconjuntos ou reexecuções. Não calcular percentagem de completude a partir de contagem de destinos ou gates.

## 3. Perfil de entrega proposto (não aprovado)

Instância única, loja única e conta individual do proprietário. Catálogo, publicação de checkouts, compra convidada, recibo privado, fila/cliente, inventário físico e consulta operacional. Sem pagamentos electrónicos, multi-loja, superadmin global, planos SaaS ou promessa de recuperação automática. Equipas convidadas só conforme papéis e autorização acordados. Não confundir cobrança declarada com recebimento conciliado.

| Configuração | Recomendação inicial | Decisão do operador |
|---|---|---|
| ORDERX_REVIEW | 0 obrigatório em produção | Confirmar |
| ORDERX_ENABLE_STOCK_MANAGEMENT | 0 até H-STOCK-01 e QA; inscrição por produto altera comportamento persistentemente | Pendente |
| ORDERX_ENABLE_COLLECTIONS | 0 até aprovação e QA | Pendente |
| ORDERX_ENABLE_COURIER | 0 até aprovação e QA | Pendente |

Flags activas em laboratório não autorizam activação comercial. Desactivar novas inscrições de reservas não desactiva reservas existentes. Antes de mudar configuração de instalação já utilizada, apurar estado real dos produtos, reservas e operações.

## 4. Ficha de decisão (preencher fora de Git público se contiver informação privada)

| Campo | Registo |
|---|---|
| Release SHA final / evidência de build e testes | PENDENTE |
| Âmbito aceite e módulos opcionais | PENDENTE |
| Host/fornecedor, região, titular, orçamento aprovado | PENDENTE |
| Domínio e titular DNS | PENDENTE |
| Tipo de volume local persistente e capacidade medida | PENDENTE |
| Proxy escolhido, origens confiáveis, limitação e acesso de manutenção | PENDENTE |
| Proprietário de operação, substituto, contacto de incidente | PENDENTE |
| Destino externo de backup, custodiante da chave, retenção | PENDENTE |
| RPO/RTO acordados e tempos medidos em ensaio | PENDENTE |
| Janela de manutenção e autorização de encomenda sintética | PENDENTE |
| Aceite funcional RIGHTWARE/cliente, data/hora | PENDENTE |
| Autorização de instalação controlada, data/hora | PENDENTE |
| Autorização de abertura pública, data/hora | PENDENTE |

Não incluir senhas, tokens, chave privada, PII, links de checkout reais ou dados do cliente neste repositório. Se faltar qualquer autorização necessária, manter BLOCKED, não preencher por inferência.

## 5. Ordem operacional de decisão

1. Integrar Work e Claude, fechar ou adiar explicitamente G06/G07 conforme âmbito, fixar SHA e verificar evidências.
2. Obter aprovação de âmbito, host e custos; autorizar instalação controlada. Preparar acesso privado, não encaminhar tráfego público.
3. Seguir o runbook final de deploy/ do SHA aprovado, com proxy escolhido e guardas de segurança. Não usar os exemplos históricos de systemd/Caddy como substitutos automáticos. Preservar volume e configuração de serviços existentes.
4. Demonstrar recuperação cifrada e reconciliar dados, validar TLS, perímetro, autorização, S1–S7 e monitorização no destino.
5. Cliente confirma jornada e recebe instruções de acesso por canal separado. Registar aceite e autorização explícita de abertura. Caso contrário manter demonstração controlada ou NO-GO.

Em falha de segurança, integridade, valor, persistência ou recuperação: NO-GO. Não efectuar rollback destrutivo sem preservar dados e reconciliar pedidos posteriores. Não activar funcionalidades extra para fazer passar uma suite.

## 6. Guia curto para o cliente (a entregar após autorização)

O proprietário entra no endereço privado de gestão, cria um produto com nome, preço e fotografia HTTPS válida (ou alternativa visual), configura quantidades e custo de entrega, pré-visualiza e publica um link. O comprador abre esse link no telefone, confirma quantidade e total, preenche dados necessários e envia a encomenda; guarda a referência e o recibo. O proprietário acompanha a encomenda, consulta o detalhe e actualiza o estado conforme a operação real. A encomenda não representa pagamento electrónico confirmado. Usar apenas contas individuais autorizadas; terminar sessão em equipamento partilhado; reportar incidentes ao contacto acordado. Não divulgar credenciais, recibos de terceiros ou dados de compradores. Módulos opcionais só são explicados como disponíveis quando a sua activação tiver sido aprovada e verificada.

O endereço, credenciais, contacto de apoio e configuração efectiva são entregues separadamente, sem valores inventados. Este guia não é prova de aceite.

## 7. Histórico desta reconciliação

Leitura de GitHub, comparação dos SHAs e consulta de evidências Work/Claude. Não foram executados novos testes, build, Chromium, TLS, backup ou instalação nesta passagem. Não se alterou código de aplicação, configuração runtime, proxy, scripts ou flags. Preservar trabalho paralelo; qualquer estado futuro deve indicar o SHA e evidência efectiva.
