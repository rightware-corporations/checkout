# ORDERX · Âmbito candidato da primeira entrega
30/11/2026 · PROPOSTA TÉCNICA, não aprovação comercial · entrada eadc8200479394ee3e9724c79ce47659a662393c.

## Fronteira
Uma instalação, uma loja, SQLite persistente, proprietário individual e colaboradores convidados. A administração desta instância não é um Superadmin global da RIGHTWARE. Preservar o denominador histórico de 48 destinos em cobertura.md; não marcar E01–E06 como implementados nem converter destinos em percentagem de prontidão.

## Candidato funcional
Catálogo, checkouts imutáveis nos termos e pausáveis, compra convidada, recibo privado, encomendas/clientes, inventário/custódia, cobranças em numerário, relatórios, notificações, definições, actividade/segurança e equipa. Os módulos com flags e os perfis novos dependem de aprovação, QA e configuração efectiva; implementação não equivale a activação. A administração da instância apresenta configuração e pendências reais, sem manipular o ambiente ou dados.

## Fora do âmbito candidato imediato
B04 multi-loja real; A02/A03 adesão pública e decisão global; C15/C15.a planos e cobrança; E01–E06 painel global, adesões, lojas, utilizadores transversais, telemetria e auditoria global. C16 tickets/canais externos e B02 recuperação automática continuam sem contrato; não prometer suporte integrado ou recuperação automática. Não inventar preços, quotas ou cobrança recorrente. Pagamentos electrónicos e integrações externas não aprovados. Não apagar a matriz histórica; reavaliar no produto SaaS futuro.
A futura plataforma exige identidade e autorização globais separadas dos proprietários, isolamento de tenants comprovado, provisionamento/backup por loja, contrato de planos, auditoria administrativa e testes de fuga entre tenants. Não ampliar o modelo SQLite singleton adicionando store_id nominalmente.

## Gates antes da primeira entrega
1. Reconciliar FULL-QA-09 e estafeta: segurança, migração das equipas, privacidade, concorrência; flags off até aceitação. Rever histórico de actividades, que ainda não inclui propostas financeiras/estafeta, e distinguir relatos de provas externas.
2. Auditoria anti-AI slop: rotas e autorizações, módulos alcançáveis, duplicação de regras, migrações, fixtures excluídas da produção, dados/cache/segredos, dependências, scripts e workflows. Registar evidência e reparar defeitos comprovados. Não remover código apenas por heurística.
3. Gate funcional num SHA imutável Node 24: testes integrais, build, HTTP/Chromium, regressões comerciais, migração/backup/restauro de base descartável realista, matriz de permissões, concorrência, flags on/off. Validar o candidato de entrega, não promover automaticamente o candidato histórico 2575400.
4. Aperfeiçoamento visual por jornadas reais; revisão desktop/mobile, acessibilidade e regressão sem substituir dados reais por fixtures.
5. Gate de alojamento: escolher e autorizar host, volume SQLite persistente, HTTPS, rate limit perimetral, política no-store para checkout/recibo e áreas privadas, gestão de segredos, backup externo/restauro, monitorização e smoke real. Resolver compatibilidade do deploy com host escolhido. Nenhum deploy antes de autorização.

## Decisões ainda necessárias
Aceitação comercial da primeira versão e H-STOCK-01/H-COD-01; activação de stock/cobranças/estafeta e tratamento de dados de entrega; requisitos de apoio ao cliente; domínio, alojamento, custos e acesso. Não confundir a aprovação do desenvolvimento incremental com aceitação da entrega.
