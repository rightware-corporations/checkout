# Escolha de alojamento · proposta para o piloto
Preços indicativos USD/mês consultados em 29/11/2026, antes de impostos, câmbio, domínio, backup externo, suporte e excedentes. Confirmar região, latência a partir de Moçambique, autorização do cliente para localização dos dados e orçamento antes de contratar.

| Opção | Estimativa | Operação e limites |
|---|---|---|
| DigitalOcean Basic Regular | 2 GiB, 1 vCPU e 50 GiB SSD por $12; 4 GiB e 2 vCPU por $24 | VM única, SQLite em disco local. RIGHTWARE gere patches, TLS, firewall, cópias externas e recuperação. A destruição da VM pode eliminar os dados. Medir memória de build e runtime em staging. |
| Render Web Service pago + Persistent Disk | Exemplo 2 GB por $25 + 10 GB × $0,25 = $27,50; confirmar custos de workspace/tráfego | Montar /var/data e apontar CHECKOUT_DB para /var/data/checkout.sqlite. Disco disponível em runtime, uma instância, interrupção durante deploy; sem disco partilhado com build ou jobs separados. Programar backup com acesso ao processo/volume e cópia para outro domínio de falha. TLS gerido; validar domínio e política de bloqueio da maqueta. |
| Infraestrutura existente da RIGHTWARE | Custo marginal por apurar: energia, disco, IP, backup e horas de suporte | Adequada apenas após confirmar disco local durável, conectividade, energia, HTTPS, monitorização e responsável pelo restauro. |

Recomendação condicional: VM com o runbook C se houver operador Linux de prevenção; Render se a equipa preferir delegar a gestão do host e confirmar bloqueio de fixtures, backups e restauro. Hipótese de capacidade, dependente de medição. Filesystem efémero ou múltiplas réplicas com cópias independentes inviabilizam esta baseline. Ambiente e contratação continuam por decidir.

Fontes: [Droplets](https://www.digitalocean.com/pricing/droplets), [backups da VM](https://www.digitalocean.com/pricing/backups), [preços Render](https://render.com/pricing), [preços por instância](https://render.com/hosting/ghost), [limites do disco](https://render.com/docs/disks).