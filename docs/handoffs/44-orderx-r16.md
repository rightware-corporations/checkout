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

Checkpoint de implementação. Build local e 18 testes comerciais passaram antes da última asserção de demonstração. Regressão integrada em curso. Não distribuir até validação.
