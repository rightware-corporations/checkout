# ORDERX V1.3 | Operação em ambiente isolado

Esta candidata exige um processo Node 24 e um directório persistente privado para SQLite, com o ficheiro principal e os ficheiros WAL. A demonstração Vercel e o script railway-start.sh anterior não são o destino deste modo. Não apontar para a base RC03. Não há importação de contas, sessões ou encomendas antigas.

## Instalação

Origem GitHub rightware-corporations/checkout, branch feat/orderx-v13-commercial. Usar o SHA de aplicação registado no handoff 35. Uma réplica, sem outros escritores. Provisionar volume persistente em /data/orderx com escrita apenas pelo utilizador do serviço. Não incluir o volume em artefactos de build.

| Campo | Valor |
|---|---|
| Runtime | Node 24 |
| Build | npm ci && npm run build |
| Start | sh deploy/commercial-start.sh |
| ORDERX_COMMERCIAL | 1 |
| ORDERX_VOLUME | /data/orderx |
| ORDERX_COMMERCIAL_DB | /data/orderx/commercial.sqlite |
| ORDERX_ORIGIN | Origem HTTPS exacta, sem caminho nem barra final |
| PORT | Porta atribuída pelo alojamento |
| HOST_BIND | Por omissão 0.0.0.0, usar 127.0.0.1 no laboratório |

Deixar ORDERX_DEMO, ORDERX_VERCEL_PREVIEW_ONLY e VERCEL ausentes. Antes de servir tráfego, executar uma tarefa única privada com o mesmo volume montado. Fornecer ORDERX_ADMIN_EMAIL e ORDERX_ADMIN_PASSWORD por secret manager apenas a essa tarefa. Usar palavra-passe aleatória única de 12 a 128 caracteres.

```sh
node scripts/commercial-admin.mjs
node scripts/commercial-db.mjs check "$ORDERX_COMMERCIAL_DB"
```

Retirar as duas variáveis do administrador. O arranque recusa-as. O script não substitui um administrador existente. Uma instalação que não permita executar a tarefa no volume montado não está validada. O arranque verifica directório e ficheiro, mas não comprova por si só a durabilidade do volume. Verificar com reinício e substituição da instância em pré-produção.

## Operação

1. Administrador entra em /entrar. Apenas o administrador acede a /admin.
2. Comerciante pede adesão em /registo. Verificar a identidade e o contacto antes de aprovar. Entregar o código por canal privado. Não guardar capturas de códigos. Reemitir invalida o código anterior.
3. Em /activar o titular define a palavra-passe. O código é individual e válido por 24 horas. A activação não comprova pagamento.
4. O administrador confere o recebimento fora da ORDERX e regista plano, montante integral e referência única. A confirmação acrescenta um mês civil a partir do vencimento ou da data corrente se expirado. Limites de pedidos reiniciam no mês de Maputo. Cancelamentos contam. Mudança de plano apenas no fim do período pago.
5. O proprietário publica um produto com stock. Imagem por URL HTTPS opcional. O link /c/[slug] é público. Não requer credenciais. Usa pagamento na entrega. O servidor calcula o preço, baixa o stock no registo do pedido e repõe-o em caso de cancelamento. Produtos pausados não aceitam pedidos. O complemento é uma unidade de outro produto activo.
6. O proprietário convida colaboradores em /loja/equipa. Cada e-mail identifica uma única conta. Atendimento gere estados. Stock consulta produtos e repõe unidades. Financeiro vê montantes sem contactos. O estafeta vê apenas entregas atribuídas em curso. A marcação de entrega é directa nesta versão. Não reproduz a validação de custódia em duas fases da versão antiga.
7. Suspensão encerra sessões da loja. Após expiração, o proprietário pode consultar o plano, reduzir o catálogo e revogar acessos. Colaboradores e checkout ficam bloqueados. Resolver pedidos em aberto antes de suspender. A conta revogada fica reservada, sem reactivação automática.

## Backup e restauro

Criar cópia em novo ficheiro privado, com permissões restritas. Cifrar e transferir para armazenamento separado, com retenção definida pelo operador. Não incluir estes ficheiros em Git, mensagens ou evidências.

```sh
node scripts/commercial-db.mjs backup "$ORDERX_COMMERCIAL_DB" /backup/orderx-001.sqlite
node scripts/commercial-db.mjs restore /backup/orderx-001.sqlite /data/orderx/restored-001.sqlite
node scripts/commercial-db.mjs check /data/orderx/restored-001.sqlite
```

Parar escritas antes de trocar o caminho. Preservar o original e reconciliar pedidos e pagamentos posteriores ao backup. Alterar ORDERX_COMMERCIAL_DB para o novo ficheiro, arrancar em ambiente fechado, validar contas e saldos, reemitir convites pendentes. O restauro invalida sessões e convites. Para rollback, parar a instância e repor o par de revisão e base compatíveis. Nunca arrancar a versão de loja única sobre esta base.

## Critérios para abertura

HTTPS no domínio final, preservação de Origin, limite de tamanho e frequência no proxy, monitorização, protecção contra pedidos abusivos, política de dados pessoais, recuperação de credenciais e revisão de segurança. Validar backup externo, permissões do volume, reinício e duas lojas em pré-produção. Executar ensaios com dados fictícios em bases separadas. Obter autorização expressa antes de qualquer abertura pública. Não activar pagamentos automáticos.
