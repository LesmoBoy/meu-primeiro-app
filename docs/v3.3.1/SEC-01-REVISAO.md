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
