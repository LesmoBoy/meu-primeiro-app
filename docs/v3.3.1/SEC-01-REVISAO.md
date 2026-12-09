# SEC-01 — revisão iniciada, achado não encerrado

## Evidência disponível

Inspeção de `supabase/fuel.sql`: ao final do arquivo são concedidos USAGE em fuel_private e EXECUTE nas três operações internas de contribuição, denúncia e moderação a authenticated. Os wrappers públicos são SECURITY INVOKER, de modo que esses privilégios sustentam o funcionamento atual. Revogá-los isoladamente quebraria os wrappers; não é uma correção válida.

O runner HTTP atual configura PostgREST somente com `public`. Isso limita o teste, mas não comprova a configuração hospedada ou a resistência a exposição acidental do schema privado. As funções internas possuem controles próprios de UID/autorização; o grant constatado não prova, sozinho, uma escalada de privilégios.

## Diagnóstico preparado

`qa/v331/sec01-preflight.py` instala as seis migrações históricas em PostgreSQL17 descartável sem rede, enumera owner/BYPASSRLS, search_path, EXECUTE, USAGE e RLS/FORCE RLS e testa os privilégios padrão de uma função futura em transação revertida. Nenhuma migração histórica é alterada. O relatório separa observações de aprovação: `securityFindingClosed` permanece false.

A tentativa local falhou no setup Docker por falta de espaço, antes das consultas. `qa/v331/sec01-preflight-report.json` registra executionCompleted=false. Sintaxe Python e diff foram verificados; execução SQL não foi aprovada por esses checks. O diagnóstico foi incluído no job PostgreSQL do CI para execução em ambiente novo, preservando as suítes anteriores. Não foram removidos volumes alheios nem executadas consultas no Supabase de produção.

## Decisão técnica pendente

É necessário reduzir o acesso direto sem quebrar wrappers ou mover autorização para o frontend. Alternativa a validar: papel NOLOGIN dedicado para wrappers com privilégios mínimos, revisão das funções privilegiadas e retirada de USAGE/EXECUTE dos clientes sobre o schema privado. Qualquer uso adicional de SECURITY DEFINER exige justificativa, owner restrito, search_path seguro e testes de autorização. Ainda não foi implementada essa alteração.

Antes do fechamento: verificar defaults do owner efetivo das migrações; simular exposição indevida de schema na API local; testar anon, usuário autenticado, moderador e quatro papéis empresariais; garantir que nenhum papel empresarial concede moderação pública. Preparar nova migração incremental pelo CLI e rollback, sem alterar os seis arquivos anteriores, após validar o desenho.

Referência oficial consultada: https://supabase.com/docs/guides/api/securing-your-api.md. Grants e RLS são controles distintos; configuração de schema não substitui privilégio mínimo. O changelog oficial também foi consultado. Não houve confirmação de configuração remota, Security Advisor ou homologação externa nesta etapa.

## Endurecimento candidato após o parecer

A sétima migração foi criada pelo CLI Supabase3.4.0 em09/12, sem conexão remota. Propõe um papel RPC NOLOGIN/NOBYPASSRLS sem membros, com apenas USAGE e execução das três operações privadas; os três wrappers públicos passam a SECURITY DEFINER sob esse papel, mantendo corpo, UID esperado e search_path vazio. A elevação adicional é necessária para retirar USAGE/EXECUTE privado dos clientes sem quebrar os wrappers; não dá acesso direto a tabelas ao papel intermediário. Os definers privados preexistentes continuam sob seu owner atual: revisão hospedada de ownership permanece pendente.

A migração revoga defaults globais de EXECUTE PUBLIC/anon/authenticated para funções futuras do owner que a executar; um REVOKE somente por schema não subtrairia o default global de PUBLIC. Isso não altera os privilégios de funções históricas, mas exige grants explícitos em migrações futuras. Outros owners precisam de revisão própria.

Aplique apenas em testes/staging autorizado. Nenhum SQL foi aplicado à produção. A versão candidata ainda NÃO foi executada no PostgreSQL local, cujo Docker está sem espaço para expandir a imagem. O novo diagnóstico e as suítes PG/HTTP foram preparados para exercitar as sete migrações no CI e registrar o hash da sétima. O teste histórico de cinco migrações exclui somente os dois arquivos isolados explicitamente nomeados, cada um coberto pelas suítes do Radar.

O rollback de fechamento em sql/rollback-sec01.sql preserva dados e endurecimento, desativa a comunidade e fecha as operações mutáveis; não restaura automaticamente privilégios excessivos. Contribuição/moderação, quatro papéis, exposição PostgREST indevida e rollback precisam de testes específicos antes de encerrar SEC-01.
