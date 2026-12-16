# ORDERX R18 • Planos públicos e oferta opcional

Continua o handoff 45 na branch work/orderx-admin-r15. Base documental e82fb750c67c792eed097b55a1a7d437ca2873d2. A página inicial consultada na Railway não apresentava planos. A main VEXEL permanecia em 41c1e62d450eb8f241cbcb061d716d86881d9f30.

Decisão do operador: manter a função e ocultar o termo técnico ao público. A página /#planos usa o catálogo de src/shared/subscriptions.mjs. Básico 237 MT, dois produtos activos e 60 pedidos mensais. Premium 697 MT, 12 produtos activos e 10.000 pedidos mensais. Escala 1.237 MT, ambos ilimitados. Só os dois últimos apresentam a oferta adicional.

Escolher plano abre /registo?plano=basic, premium ou scale no modo comercial. A selecção é editável. Valores inválidos e repetidos recaem no Básico. Aprovação, activação e confirmação manual mantêm as regras da R17.

Para demonstrar a oferta opcional, criar dois produtos activos na mesma loja Premium ou Escala. Editar o primeiro em Produtos e seleccionar o segundo em Oferta adicional no checkout. O comprador pode adicionar uma unidade disponível. Não há pré-selecção. Sem produto complementar activo com stock ou sem direito no plano, o checkout omite a opção.

Sem alterações de base, autenticação, preços ou permissões. Não foram usadas as credenciais da captura na Railway. Sem deploy. Aplicam-se as restrições de apresentação privada e de actualização documentadas em 44 e 45. Substituir as credenciais temporárias partilhadas antes de uso externo.

## Fecho local
SHA 0c49387e9d8e4c2d968ad57a5fd1184058801b16. Nove ficheiros relidos no GitHub e idênticos à cópia de laboratório. Node 24, build de produção e 265/265 testes PASS. Chromium PASS em 174 combinações e seis capturas adicionais da secção de planos. 209 PNG no total, revisão visual por amostragem. Verificados preços, selecção dos três planos, parâmetros inválidos e repetidos, ausência de complemento no Básico e oferta desmarcada no Premium, compra com complemento, isolamento, reinício e restauro. Escala verificado na tabela e no registo, sem compra dedicada. Logs em docs/evidence/orderx-r18. GO para revisão privada fictícia. NO-GO para abertura comercial. Sem actualização da VEXEL ou Railway.
