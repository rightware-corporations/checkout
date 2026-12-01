# ORDERX — RC01 · Registo de aceite e autorização de entrega

Data de referência: 01/12/2026 (Africa/Maputo).
Estado: TECHNICAL_CANDIDATE_PINNED / CONTROLLED_INSTALLATION_PENDING_AUTHORIZATION / PRODUCTION_BLOCKED.
Este registo é um controlo de integração, não uma aprovação comercial, ordem de instalação ou autorização de abertura pública.

## 1. Identidade e cadeia de evidência

| Referência | Conteúdo |
|---|---|
| 41a9f9ca345078e5f25a7c176af7d0b783e9653f | Código de aplicação testado; árvore ef6f9f66b835fc693ffa59f3f4fc0efb36e42ac8 segundo Work |
| e7956a95f02f7edc6585c7624c434fac2e342e16 | Checkpoint de evidências, fecho de Claude e correcção exclusiva do teste de cliente |
| 75f0b45034011f3471f00419d33267aeaaee19e0 | Perímetro Nginx inicial e versão nova do ensaio de actualização/rollback |
| 11aaea6b9dfb0973c49d909c09e50c59e79c9958 | Work FINAL-QA publicado; remoção dirigida OrderDemo; código testado localmente em 8f5c514ee0f576f534bc4ea2a6862de17bb55a8b segundo handoff |
| bcade000fc5773eda81ef0d002abb0ec80b5312f | RC01: candidata técnica fixada para proposta de instalação controlada; inclui fecho SECURITY-OPS, sem alteração à aplicação face a 11aaea6 |

Comparação remota 11aaea6..bcade00: apenas deploy/, tests/ops e documentação/evidências; nenhuma mudança de src, public, review, configuração Next ou dependências. A comparação directa com 8f5c514 devolveu 404 no GitHub; a equivalência dessa árvore local com 11aaea6 é reportada pelo Work e não foi confirmada independentemente. SHA técnico fixado: bcade000fc5773eda81ef0d002abb0ec80b5312f. Este SHA não é aprovação comercial nem autorização para instalar. Build e regressão de instalação devem identificar o SHA exacto no destino; a suite unitária integral 183/183 pertence a 41a9f9c e não foi reexecutada nesta passagem. Não promover automaticamente HEAD futuro, 2575400, aea9705, b8957b9 ou branch documental histórica.

## 2. Matriz de gates (estado à data, não certificado novo)

| Gate | Estado | Evidência / condição de fecho |
|---|---|---|
| G01 Runtime e regressão unitária | PASS em 41a9f9c | Node 24.22.3, npm ci, build, 183/183; [Work](../evidence/work-final-01/verificacao.txt). Revalidar alterações posteriores. |
| G02 Jornada comercial e cliente | PASS nos cenários executados | Compra 2.098 MT, recibo, duas ofertas, persistência, cliente inexistente 404; 24 capturas + seis vistas. Revisão de aceite humano ainda não registada. |
| G03 CSV, inventário físico e leitura | PASS nos cenários executados | 11/11 dirigidos (subconjunto dos 183), 3 CSV 200/400/401, saldo 13 e três movimentos após reinício; não implica suites avançadas completas. |
| G04 Identidade e equipa | PASS reportado | [Claude FULL-QA-10](../handoffs/live-claude.md): F3 mitigado nos ensaios, AS-05 9/9, paginação 3/3, regressões anteriores identificadas por SHA; saturação residual exige perímetro. |
| G05 AS-R03 | PASS no âmbito testado | Actividade financeira/estafeta, fotos HTTPS e fallback; unitários e navegação reportados. |
| G06 AS-08 | PASS dirigido a OrderDemo | Removido componente e CSS exclusivo; preservados selectores partilhados, maquetas e #percurso. Build e regressão comercial PASS; quatro comparações landing/login a 390/1440 px com zero píxeis diferentes. [Work FINAL-QA](../evidence/rc01/final-qa.txt). Não equivale a auditoria global de todo código morto. |
| G07 Reservas e cobranças | LAB_PASS / COMMERCIAL_PENDING | Work FINAL-QA: inventário 7/7, relatórios 8/8, três flags on/off e reinício com digest operacional idêntico. 2.098 MT conciliados, 700 MT divergentes por conciliar, saldos 8/7. Fecha pré-condição anterior; não autoriza flags em produção. |
| G08 Perímetro | PASS em laboratório; HOST_PENDING | [Ensaio Nginx](../evidence/rc01/perimeter-nginx.json): 14/20 e 137/150 pedidos rejeitados, máximo 4 autenticações concorrentes a montante no cenário distribuído, spoof XFF 0 admitidos; TLS de teste. Validar origem e limites efectivos no destino, incluindo NAT partilhado, operações legítimas e risco residual de disponibilidade. Claude responsável. |
| G09 Backup e recuperação | LAB_PASS / HOST_PENDING | [Recuperação](../evidence/rc01/recovery-drill.json): backup age em execução/paragem, 3 pedidos e 1 membro preservados, 0 sessões antigas/0 violações FK na cópia, tokens originais preservados, novo login, 1,17 s até servir. [Actualização/rollback](../evidence/rc01/update-rollback-drill.json): e0c2ba9→75f0b45, paragem 3,18 s, R1 preserva 4 pedidos, R2 recupera 3 e exige reconciliar o posterior. Não extrapolar tempos nem compatibilidade a outros pares ou host. |
| G10 Alojamento e segurança de produção | BLOCKED | Host/domínio/volume/segredos/monitorização por autorizar; Nginx com acesso controlado ensaiado, systemd 1,3/0,6 apenas avaliação offline (sem PID 1 systemd). Confirmar unidades reais, ausência SIGSYS, escuta exclusivamente loopback, TLS, backups e restauro no destino. Caddy padrão não apto; não usar proxies concorrentes nas mesmas portas. |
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
| Release SHA candidata técnica / evidência de build e testes | bcade000fc5773eda81ef0d002abb0ec80b5312f; autorização e execução do gate no destino PENDENTES |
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

1. Integração Work/Claude reconciliada; G06/G07 fechados no âmbito de laboratório. SHA técnico fixado acima; obter autorização de instalação e confirmar build/testes no SHA exacto, sem adoptar HEAD futuro por inferência.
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


## 8. Reconciliação final dos agentes (01/12/2026)

G06/G07/G09 evoluíram para PASS no âmbito ensaiado. G08 passou acesso controlado (operador 200, outro cliente 403); G10–G12 permanecem abertos. A configuração recomendada continua flags opcionais a 0, como proposta não aprovada; a decisão de activar é comercial e independente do sucesso laboratorial. Recomenda-se VM Linux dedicada com Nginx e certbot conforme deploy/INSTALL.md, condicionada a escolha de fornecedor/região/capacidade e aprovação de orçamento. O runbook é para primeira instalação; actualizações seguem procedimento de preservação/rollback. No destino confirmar todos os listeners da porta 3000 (a simples presença de 127.0.0.1 não prova ausência de bind público), origem efectiva do operador/CDN, limite em NAT partilhado e efeitos sobre POST legítimos de equipa. Não relaxar seccomp ou acesso sem revisão; completar S1–S7 antes de substituir restrição por allow all. Os números de systemd são scores de exposição offline, não certificação. A mitigação F3 e o perímetro reduzem o risco observado, sem garantia absoluta contra enumeração ou DoS.

Não se executaram novos testes, build, host ou inspeção independente dos píxeis nesta reconciliação. A autorização de instalação controlada e a autorização de go-live permanecem separadas e pendentes. Nenhum deployment, contratação, alteração de flags ou merge.
