# Requisitos de produção · candidato P0
Base auditada b8957b9. Os três documentos de entrada são o handoff 13, o plano de 30/11 e a auditoria integrada P0. O gate de Manus nessa linha é evidência histórica. O operador deve identificar o SHA final e repetir o smoke no destino.

| Componente | Evidência no código | Consequência operacional |
|---|---|---|
| Runtime | package.json e lock: Node >=24, Next 16.4.6, React 19.3.0, next build/start | Fixar patch Node 24 validado, npm ci, build em Linux compatível, processo Node de longa duração. Registar versões e SHA. |
| Dados | src/backend/persistence/sqlite.js: DatabaseSync, WAL, foreign_keys ON, busy_timeout 5000, criação de tabelas e ensureCatalog no primeiro acesso | Instância única com disco local persistente e directório gravável para SQLite, WAL e SHM. CHECKOUT_DB absoluto fora da release. Evitar réplicas e filesystem de rede. Build e ensaios usam outra base. |
| Identidade | src/backend/identity/session.js: SELLER_PASSWORD com pelo menos 12 caracteres; token aleatório de 32 bytes, digest persistido durante 8 h; cookie seller, HttpOnly, SameSite=Lax, Path=/ e Secure em produção | HTTPS público obrigatório. Conta operacional de vendedor único. Guardar segredo no gestor do operador, entregar por canal separado. Rodar a senha exige também revogar sessões existentes. |
| Exposição | src/backend/review/access.js bloqueia revisão em produção; public/maqueta e ligações em src/app/page.js são demonstração pública distinta | ORDERX_REVIEW desligado. Para entrega sem fixtures, bloquear /maqueta e descendentes no proxy **e** pedir à integração landing sem dados fictícios nem ligações mortas; validar o SHA final. |
| Operação | orders contém contacto e morada; sessions contém digests | Acesso mínimo ao volume e backup cifrado, sem dados ou cookies em evidências. Alojamento, domínio, retenção, operador e autorização de produção por decidir. |

Teste desta auditoria: Node v24.22.3 carregou node:sqlite/DatabaseSync. Revisão estática dos ficheiros indicados. Sem implantação nem ensaio no host do cliente.