# Smoke de produção · folha de execução
Estado inicial PENDENTE. Executor autorizado no domínio de destino, durante manutenção e antes de receber clientes. Usar navegador normal e perfil privado separados. Combinar com o cliente a marcação de uma encomenda sintética e o tratamento nos relatórios. Não apagar encomendas por SQL. Se não houver autorização para escrita, fazer apenas passos de leitura e manter piloto por validar.

Registar domínio, hora Maputo, release SHA, operador, ID interno de evidência, resultado observado e PASS/FAIL/BLOQUEADO por linha. Omitir senha, cookie, dados pessoais, consultas reais e links comerciais das evidências partilhadas.

| ID | Acção | Critério |
|---|---|---|
| S1 | Abrir HTTP, seguir para HTTPS, inspeccionar certificado e página inicial. Verificar /maqueta/index.html, /maqueta/dados.js e links públicos. | HTTPS com nome e validade correctos, HTTP redireccionado, sem fixtures expostas nem ligações mortas. |
| S2 | Em perfil privado abrir /gestao, /gestao/encomendas e /gestao/revisao/amora/gestora. Entrar pelo domínio com o vendedor. Inspeccionar atributos, nunca o valor do cookie. | Convidado sem dados privados; revisão 404 também após login; seller Secure, HttpOnly, SameSite=Lax e Path=/. |
| S3 | Criar produto sintético a 999 MT, seleccionar no catálogo, configurar até 2 unidades e taxa 100 MT. Pré-visualizar e publicar dois links distintos. | Prévia sem escrita, dois slugs distintos associados ao produto e termos correctos. |
| S4 | Abrir um link no telefone como convidado. Alternar 1 e 2 unidades, verificar validação obrigatória, enviar uma encomenda sintética de duas unidades. | Totais 1.099,00 e 2.098,00 MT. Confirmação com referência e total correctos, sem dados pessoais na URL. |
| S5 | Abrir fila e detalhe na gestão. Confirmar referência, 209800 centavos equivalentes, uma encomenda e estado Recebida. Alterar para Em processamento, recarregar. | Estado e valor persistem; convidado não abre o detalhe operacional. |
| S6 | Em janela de manutenção autorizada reiniciar serviço, voltar a abrir o mesmo link, autenticar se necessário e conferir referência/estado. Terminar sessão e voltar a abrir detalhe privado. | Produto, links e pedido persistem. Após logout, detalhe protegido. |
| S7 | Verificar última cópia externa e ensaio isolado de restauro, monitorização e contacto de suporte. | SHA e ponto de recuperação identificados, tempos medidos, alertas e responsável confirmados. |

Falha de exposição, TLS, autenticação, valor, persistência ou recuperação: manter manutenção, anotar passo e sintoma e seguir rollback C. Falha visual: encaminhar ao Manus/integração para decisão de aceite. Um gate local anterior não fecha S1–S7.

## Entrega ao cliente
- [ ] Âmbito e hora acordados; demonstrar catálogo → link → pedido → gestão. Explicar vendedor único, cobrança combinada pela loja e funcionalidades de demonstração.
- [ ] Entregar URL, instruções de acesso e canal privado de credenciais; cliente confirma entrada e saída.
- [ ] Registar proprietário de domínio, facturação, suporte e operador de recuperação; testar contacto de incidente.
- [ ] Aprovar janela de manutenção, retenção, RPO/RTO medidos e tratamento da encomenda de smoke.
- [ ] Anexar versão, resultados S1–S7 e pendências; recolher aceite datado da RIGHTWARE e cliente. Na ausência de ambiente validado, classificar entrega como demonstração controlada.

## Smoke automatizado parcial e ensaio local dos scripts
Em acesso controlado, com URL HTTPS autorizada, executar `deploy/smoke.sh https://DOMINIO`. O script verifica landing, entradas de proprietário/colaborador, redireccionamentos guest de nove áreas privadas, três CSV sem sessão (401, no-store, sem anexo), rotas de revisão, cabeçalhos de segurança e redireccionamento HTTP para o mesmo destino HTTPS. Cada pedido tem timeout; erro de transporte falha o smoke. Sem credenciais ou escrita na aplicação. Em HTTP local o script assinala TLS/HSTS/redireccionamento como NOT_RUN. A saída PARTIAL PASS nunca equivale ao aceite S1–S7. Executar `python3 tests/ops_gate_test.py` para regressão dos scripts com servidor HTTP simulado em loopback e SQLite descartável; não confundir com ensaio da aplicação, TLS ou recuperação cifrada no host.
