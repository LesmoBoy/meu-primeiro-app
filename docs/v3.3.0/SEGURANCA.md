# Segurança e privacidade — Radar de Combustível 3.3.0

Revisão de 03/12/2026 da candidata isolada. O sistema não é declarado livre de vulnerabilidades, homologado comercialmente ou aprovado em produção. Este documento cobre o novo plano de dados do Radar e preserva as conclusões e pendências da v3.2.3.

## Escopo, estado e confiança

SQL revisado: `supabase/fuel.sql` e sexta migração byte idênticos, SHA-256 `ce188e1e39eb8692aa0cf0df10755e18ce8163803c0620bf36ecbe1253ff5526`. Não houve alteração de produção, ativação de cobrança, provedor de autenticação ou tarefa remota. Nenhuma base oficial real foi redistribuída.

As barreiras são independentes: flag do Radar no cliente, contribuição no cliente, `settings.community_enabled=false`, e publicação+autorização de redistribuição de cada fonte no servidor. A flag de interface não é controle de autorização. SQL/RLS/ACL permanecem restritivos mesmo com cliente alterado. Configuração comunitária ausente é tratada como desativada por `IS DISTINCT FROM true` e revalidação após esperas.

Os 25 procedimentos anteriores, as policies/ACLs das cinco tabelas pessoais/empresariais, os schemas anteriores e as cinco migrações não foram reescritos. Os quatro papéis empresariais não recebem novos poderes de moderação nem de edição de preços oficiais.

## RLS, grants e superfície de API

| Superfície | `anon` | `authenticated` | Administração |
|---|---|---|---|
| Três tabelas públicas do Radar | Leitura filtrada por RLS | Mesma leitura pública | Escrita só com privilégios específicos |
| Consulta `fuel_search_stations` | `EXECUTE`, invoker | `EXECUTE`, invoker | Mesmos limites de parâmetros |
| Três wrappers mutáveis públicos | Sem execução | Execução com UID esperado, consentimento/limites e autorização interna | Sem autorização pelo papel empresarial |
| Tabelas e sequences de `fuel_private` | Sem acesso | Sem acesso | Acesso administrativo controlado |
| Três writers privados definer | Sem execução | Execução restrita pelo corpo e `auth.uid()` | Moderação requer habilitação privada |
| Importação e redação de identidade | Sem execução | Sem execução | Funções invoker, operador com privilégio explícito |
| Cinco tabelas antigas | Nenhuma ampliação | Regras anteriores | Regras anteriores |

Todas as 11 tabelas novas usam RLS e FORCE RLS. As três públicas permitem apenas `SELECT` para os papéis do aplicativo; não há policies de escrita de cliente. Fonte precisa estar publicada e autorizada; estação precisa estar publicada e não inativa; preço precisa estar publicado/validado e ter estação/fonte acessíveis por RLS. Retirar a autorização da fonte oculta dados sem apagar o histórico.

O schema `fuel_private` não deve constar da lista de schemas expostos do PostgREST. O grant `USAGE` para `authenticated` é necessário para os wrappers invoker chamarem os três writers; não concede acesso às tabelas. Mesmo uma chamada SQL direta a um writer não aceita UID arbitrário: a identidade vem de `auth.uid()`. A configuração hospedada de exposição continua exigindo conferência em homologação.

## Revisão individual dos três novos SECURITY DEFINER

São 11 funções novas: oito `SECURITY INVOKER` e três `SECURITY DEFINER`. As 11 funções definer previamente auditadas na v3.2.3 permanecem separadas e preservadas. Os três novos definers ficam no schema privado, usam `search_path=''`, identificadores de aplicação qualificados, sem SQL dinâmico e revogação explícita de `EXECUTE` para `PUBLIC`/`anon`. A elevação é necessária para manter escrita e UIDs fora do alcance direto dos clientes. FORCE RLS não substitui a autorização dentro de uma função cujo proprietário possa contornar RLS.

| Função privada | Privilégio estritamente necessário | Identidade e autorização | Concorrência e limites | Resultado público |
|---|---|---|---|---|
| `submit_report` | Inserir relato e evento privados; consultar configuração e catálogo | `auth.uid()` obrigatório, comunidade habilitada, consentimento verdadeiro, posto acessível/licenciado e combustível/unidade compatíveis | Advisory lock por conta; configuração e posto/fonte relidos com `FOR SHARE` após espera; frequência, deduplicação e plausibilidade no servidor | UUID do relato, `pending/flagged`, `published=false`; nenhum UID |
| `denounce_report` | Inserir denúncia e evento privados | UID obrigatório, comunidade habilitada, observação vinculada a relato comunitário aprovado | Advisory lock por denunciante; relato aprovado e configuração revalidados sob lock; cinco denúncias/hora e deduplicação | Apenas confirmação de recebimento |
| `moderate_report` | Ler habilitação privada, atualizar relato/revisão, inserir/retirar observação comunitária e evento | UID obrigatório e moderador privado ativo; autor não aprova o próprio relato; relato anonimizado não recebe nova aprovação | Relato `FOR UPDATE` e advisory por estação antes de revalidar configuração/moderador; CAS obrigatório; fonte comunitária e estação/fonte bloqueadas na aprovação | Estado, revisão e IDs públicos do relato/observação; sem identidade |

Os wrappers públicos `fuel_submit_report`, `fuel_denounce_observation` e `fuel_moderate_report` são invoker e verificam `expected_user_id = auth.uid()`. UID esperado ajuda a detectar troca de conta durante uma operação, mas não é fonte de autoridade. Metadata editável, papel enviado pelo navegador ou cargo empresarial não concede moderação.

As funções são criadas pelo operador de migração. Antes de implantação hospedada, revisar o proprietário efetivo e privilégios mínimos desse operador; não se presume que o teste local substitua essa revisão. Não foram removidas funções ou controles para silenciar o Advisor. Advisor hospedado e homologação externa não foram executados como parte desta revisão local.

## Abuso, fraude e integridade comunitária

O padrão é três relatos por conta/hora, configurável entre um e dez. Preços comunitários ficam, por padrão, entre R$ 0,50 e R$ 50 por unidade, em micros, com limites configuráveis. A regra é guarda de plausibilidade e exige ajuste fundamentado por combustível/região antes da ativação; não prova veracidade.

Relatos futuros são rejeitados estritamente, assim como observações anteriores a sete dias no momento do envio. Um mesmo preço/conta/posto/combustível em 24 horas é recusado. Desvio superior a 30% da referência existente recebe estado `flagged`; os demais continuam `pending`. Nenhum relato entra automaticamente no catálogo público.

Somente um moderador privado diferente do autor pode aprovar. A aprovação cria observação com fonte `community`, sem substituir registro oficial. Nova moderação usa revisão CAS; atualização concorrente/stale recebe conflito. Retirada posterior marca a observação comunitária como rejeitada/não publicada, preservando eventos e histórico oficial. Denúncia não altera o preço por si só.

A revisão final identificou que relatos diferentes podem apoiar a mesma observação única: retirar um deles não deve retirar o apoio dos demais. A correção conta outros relatos aprovados antes de despublicar e serializa todas as decisões da estação, evitando duas retiradas concorrentes que deixariam uma observação publicada sem apoio. Nova aprovação pode reativar o registro histórico equivalente com a mesma identidade. Foram acrescentadas regressões do ciclo de apoio compartilhado, duas retiradas coordenadas e revogação de moderador durante o novo advisory; sua execução no hash final aguarda CI, sem aprovação local presumida.

No hash anterior, testes de concorrência confirmaram bloqueio quando a comunidade é desligada ou o moderador é revogado durante uma espera. O hash final acrescenta a serialização compartilhada e exige repetir essa evidência. Locks compartilhados mantêm decisões de configuração/publicação estáveis até o commit. Erros de deadlock/timeout devem encerrar a transação; não há repetição automática de mutações com identidade/contexto desatualizado.

Permanecem limitações: conta múltipla/Sybil, brigading, denúncia falsa, comprovação humana do preço, fila operacional de moderação, sinais antifraude e limitação global no gateway não foram homologados. O controle SQL por conta não substitui proteção distribuída contra DDoS. Por isso a comunidade permanece desativada.

## Dados pessoais, retenção e consentimento

Não são publicados nome/e-mail do motorista, CPF, placa, empresa, percurso, documento fiscal ou comprovante. O fluxo de contribuição envia apenas estação, combustível/unidade, preço, instante e consentimento. UIDs internos de autor/moderador/denunciante são pessoais e ficam nas tabelas privadas, fora do dataset público.

Motivos de moderação/denúncia têm comprimento limitado e rejeitam controles; a UI orienta a não inserir dados pessoais. Isso reduz a superfície, mas não comprova ausência de dados pessoais em texto livre. A operação manual `fuel_private.redact_expired_identities()` remove vínculos pessoais e motivos expirados sem apagar preços ou decisões. Retenção padrão: 90 dias, ajustável de 7 a 365. Aplicativos não têm `EXECUTE`; não foi ativado cron remoto. Até existir operação aprovada e comprovada, não se promete eliminação automática após 90 dias.

Exclusão de conta anula os UIDs históricos por FK e remove a habilitação de moderador, preservando observações públicas e auditoria sem identidade. A operação de retenção não altera o registro financeiro nem apaga a lista de moderadores ativos. Pedidos de privacidade e retenção da moderação precisam de política operacional antes da abertura comercial.

Abrir o Radar não inicia jornada, cronômetro ou `watchPosition`. A localização pontual depende de ação explícita, não muda o consentimento do GPS de jornadas e não insere percurso. A posição fica em memória para consulta; conta, perfil, empresa, fechamento e cancelamento invalidam respostas antigas. Permissão negada mantém busca manual. Os testes de lifecycle são simulados; hardware Android, bateria e revogação pelo sistema permanecem pendentes de execução física.

O cache de preços é público, separado e limitado; não guarda posição precisa, UID, sessão, empresa ou termo de busca e não entra no backup pessoal. Uma requisição geográfica transmite seu centro ao servidor e pode aparecer em logs de infraestrutura: minimizar/reter esses logs exige configuração e revisão hospedada. Tiles podem revelar área visualizada ao fornecedor e não recebem cache offline/prefetch em massa.

## Entradas, associações e preservação dos dados

Consultas têm geografia, paginação, raios, tamanho de termos e ordenação limitados. Combustíveis/unidades são conjuntos fechados. Valores monetários usam inteiros exatos; estação/preço têm FK composta UUID+CNPJ para impedir associação pelo nome aproximado. Coordenadas sem par, fora do intervalo ou sem SRID/proveniência são rejeitadas; ausência permanece ausência.

Importação é administrativa, invoker e em lotes limitados, com checksum/IDs determinísticos, estágio privado, contagens exatas, associação verificada antes da deduplicação e finalização atômica. Um lote inválido/interrompido não apaga a última base válida. Histórico antigo não passa a preço recente pelo horário de importação. Importador e normalizador também rejeitam data efetiva futura em relação à importação; um operador privilegiado que ignore esses componentes ainda precisa validar o material oficial antes de publicá-lo.

SQL usa parâmetros, casts, conjuntos fechados e nomes de aplicação qualificados, sem interpolar conteúdo de usuário em comandos dinâmicos dos writers. Texto da fonte precisa ser renderizado como texto no frontend, e não como HTML; essa verificação é coberta pelos testes do cliente/navegador, separados dos testes SQL. Não há chave privada/service_role no navegador. Os runners autenticados usam segredos temporários locais, sem publicar tokens nos relatórios.

## Evidência executada e limites

| Camada | Resultado verificável | Limite da evidência |
|---|---|---|
| PostgreSQL 17 local real | 28/28 grupos em SQL anterior `4295fa78…`; repetir no hash final | Dados sintéticos; não é Supabase hospedado |
| Corridas coordenadas PostgreSQL | 11/11 grupos anteriores; 14 grupos preparados para o hash final | Revogação, fail-closed, retenção e horários futuros já exercitados; novo apoio compartilhado aguarda CI |
| HTTP Auth/REST local | 14/14 grupos históricos em SQL anterior; repetição final bloqueada no setup por disco | GoTrue/PostgREST reais, identidades sintéticas; não comprova OIDC Google externo |
| SQL gerado pelo importador | 4/4 grupos históricos em SQL anterior; repetição final bloqueada no setup por disco | Fixtures sintéticas, sem importar fonte real em produção |
| Baseline anterior | Evidências `qa/v330/baseline/` | Referência de regressão, não homologação comercial |
| Fontes oficiais | Pesquisa pública documentada em `FONTES-ANP.md` | Disponibilidade observada não concede licença comercial |

Os relatórios contêm hashes das fontes efetivamente executadas. Uma execução anterior com outro hash não deve ser apresentada como aprovação da árvore final. Falha de setup por falta de espaço no Docker não é teste funcional aprovado; logs de repetição ficam em `qa/v330/backend/`. O consolidado de entrega deve registrar a execução final e separar essa condição dos resultados anteriores.

Sintaxe Python dos runners e integridade byte a byte do SQL/migração foram verificadas após a correção. Não houve tentativa de contornar o limite do ambiente nem remoção de volumes sem origem verificável. O CI deve repetir PostgreSQL (28 grupos), races (14), HTTP autenticado (14) e SQL do importador (4), registrando os hashes executados. Se uma execução CI posterior concluir esses comandos, seus artefatos atualizam o estado pendente; este registro local continua como trilha anterior à execução.

## Pendências para habilitação

1. Homologar OIDC Google externo, sessão hospedada, expiração, renovação, logout e troca de conta, preservando os bloqueios da v3.2.3.
2. Confirmar licença comercial/redistribuição de cada fonte e coordenadas. Nota Paraná permanece sem integração ativa na ausência de autorização oficial.
3. Aplicar cadeia de migrações somente em homologação autorizada; conferir ownership, schema privado não exposto, RLS/FORCE, grants, Advisor e API/gateway/logs.
4. Aprovar e executar procedimentos de moderadores, frequência, análise de abuso, retenção e atendimento de privacidade antes de qualquer comunidade ativa.
5. Repetir testes HTTP/SQL com hashes finais, ensaio de carga concorrente hospedado e validação física Android; não inferir aprovação física de simulações.
6. Revisar e ensaiar rollback, preservação do cache e retirada de dados públicos; solicitar autorização separada para qualquer produção.

O rollback não destrutivo está em `sql/rollback-fuel-radar.sql`: fecha fontes e comunidade, revoga os seis caminhos mutáveis e preserva histórico/tabelas anteriores. Reabrir exige grants e autorização individual de fonte revisados; nunca definir todas as fontes como licenciadas automaticamente. Nenhuma pendência externa autoriza remover controle de segurança.
