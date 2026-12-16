# ORDERX R16 • 16 de Dezembro de 2026

Continuação de 43, work/orderx-admin-r15, base documental 4eab2109951d3578f2d84eca2f959dade117d5f8, aplicação anterior a8bdebfb2e48db76753b468d06b07bd217317e9b.
Só laboratório. Sem alteração à main, VEXEL, Vercel, Railway ou dados reais.

| Percurso comercial | Cobertura e limites |
| --- | --- |
| /entrar, /registo, /activar | Login unificado e activação manual. Recuperação depende de canal verificado e fornecedor. |
| /admin | Dez vistas, navegação adaptativa, filtros e páginas, detalhe por loja com ligações a contas, histórico e pagamentos. Pendentes primeiro. Expiração a sete dias exclui suspensas e sem primeiro pagamento. Rejeição e suspensão pedem confirmação. |
| Subscrições e relatórios | Pagamento manual, totais mensais de Maputo por referência, DEMO separado. Novas referências em presentation.sqlite recebem DEMO-. O histórico anterior não foi reclassificado. Planos fixos e gestão de colaboradores pelo proprietário. Suporte WhatsApp externo, sem gestão de tickets. |
| /loja/painel, produtos, historico | Alertas por estado. Stock comunica contagem, proprietário decide. Movimento posterior ou revogação impede aprovação. Correcções constam do histórico e CSV. Reposição normal permanece directa. |
| /loja/pedidos, entregas | Atendimento ou proprietário regista devolução integral após entrega. Proprietário confirma recepção ou recusa uma vez. Permanece Entregue para efeitos comerciais, sem reembolso nem reposição implícita. Estafeta mantém conclusão directa apenas das suas entregas. |
| /loja/operacoes, relatorios | Cobranças manuais pendentes primeiro, aviso para conferência independente. A mesma pessoa ainda pode conferir. |
| /c/[slug], /pedido/[ref] | Compra sem conta, imagem, quantidade e complemento discriminados antes do pagamento na entrega. |
| /operar | Sessão, papel, loja e objecto verificados no servidor. commercial_counts e commercial_returns são tabelas adicionais. Sem cópia das tabelas legadas de /gestao. |

Decisões pendentes para exploração real: custódia em duas fases, devoluções parciais e efeitos contabilísticos, separação obrigatória de funções, migração de dados legados, pagamentos automáticos. Alertas derivam de estados persistentes, sem caixa de notificações lidas. Validar recuperação externa e administrativa, perímetro, privacidade, monitorização e backup externo antes da abertura.

## Distribuição condicionada

1. Confirmar autorização, controlo de acesso, saldo e janela sem escritas. No serviço actual verificar o volume montado em /data/orderx e a base existente. Nunca reinicializar. Retirar ORDERX_PRESENTATION_SEED, ORDERX_PRESENTATION_ADMIN_PASSWORD e ORDERX_PRESENTATION_OWNER_PASSWORD depois do primeiro arranque.
2. No ambiente do serviço executar node scripts/commercial-db.mjs check /data/orderx/presentation.sqlite e node scripts/commercial-db.mjs backup /data/orderx/presentation.sqlite /data/orderx/pre-r16.sqlite com destino novo. Guardar cópia externa privada. Testar restore para outro caminho isolado, sem substituir a base activa.
3. Na cópia cloud com origin VEXEL e rightware RIGHTWARE, obter ambos os remotos, confirmar main VEXEL em 41c1e62d450eb8f241cbcb061d716d86881d9f30 e definir SHA como o commit de aplicação validado. Executar git merge-base --is-ancestor origin/main "$SHA" e, apenas se passar e houver aprovação, git push origin "$SHA":refs/heads/main. Parar se divergir. Pode accionar deploy automático.
4. Railway mantém Node 24, npm ci, npm run build, arranque sh deploy/commercial-presentation-start.sh, uma réplica, ORDERX_COMMERCIAL=1, ORDERX_VOLUME=/data/orderx, ORDERX_COMMERCIAL_DB=/data/orderx/presentation.sqlite, ORDERX_ORIGIN=https://checkout-production-b1e0f083.up.railway.app e HOST_BIND=0.0.0.0. Não activar modos Vercel/demo. Verificar SHA, login dos dois perfis fictícios, checkout, isolamento e persistência após reinício.
5. Em falha, parar escritas, guardar cópia actual e reactivar o deployment anterior. Este não exibe os novos registos. Se necessário, reconciliar diferenças e restaurar com node scripts/commercial-db.mjs restore ORIGEM DESTINO em directório novo do volume com nome presentation.sqlite, serviço parado. Ajustar volume lógico e caminho em conjunto. Restore invalida sessões, convites e pedidos de recuperação.

## Encerramento do laboratório

SHA testado 3ed0736a6bafa372acf676f700aff8902c0d8113. Os 15 ficheiros do checkpoint foram relidos no GitHub e coincidem com os locais. Os textos em docs/evidence/orderx-r16 correspondem à execução local. Os nomes admin-r15 dos testes foram preservados para comparação.

- PASS Node 24.24.0, npm 11.21.3, npm ci --no-audit --no-fund, npm run build, 262/262 testes Node, zero omitidos.
- PASS python tests/commercial_v13_browser.py, Chromium, duas lojas fictícias, 168 PNG, dos quais 144 correspondem a 24 percursos em 320/390/768/820/1024/1440. Verificação automática da largura da página, erros de consola e de página. Inspecção visual por amostragem. A matriz não percorre todas as dez vistas administrativas em cada largura.
- PASS acesso, adesão, activação, pagamento, fotografia, compra com complemento, entrega, isolamento, devolução, correcção de stock, persistência, cópia, restauro, suspensão e saída. Um erro de indentação no ensaio foi corrigido antes da execução final.
- Ressalva: duas paragens normais. Na limpeza final após as asserções, o terceiro processo descartável excedeu 35 s e foi terminado pelo ensaio. Causa não determinada. Confirmar encerramento no ambiente de apresentação.
- Não verificados: CI remoto desta revisão, serviço Railway actualizado, envio externo, testes com dados reais. A revisão visual foi amostral. Não confundir os recebimentos fictícios QA do laboratório shops.db com actividade comercial.
- GO para revisão privada com dados fictícios. NO-GO para abertura comercial ou distribuição automática. Sem transferência VEXEL.
Arquivo privado ORDERX-R16-Evidencias.zip • SHA-256 c95ca6c8f6092d985e13cab4cd6c741dfee1f498fe5b3ac9871a5ea69dd9dd69
