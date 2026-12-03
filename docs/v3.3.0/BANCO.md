# Banco de dados — Radar de Combustível 3.3.0

Revisão local em 03/12/2026. Esta é uma migração candidata, não aplicada ao Supabase de produção. A quinta migração da v3.2.3 e a sexta do Radar continuam dependentes de autorizações e homologações independentes.

## Integridade e isolamento da base

O desenvolvimento usa a árvore `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, derivada da candidata v3.2.3. A integridade do runtime foi comparada ao commit validado `bd8f927eede3f03df396d8d23f541fb8cd309692`. A migração incremental é `supabase/migrations/20261127081415_fuel_radar_isolated.sql`, gerada anteriormente pelo CLI e mantida byte a byte igual a `supabase/fuel.sql`.

Hash SHA-256 do SQL revisado: `ce188e1e39eb8692aa0cf0df10755e18ce8163803c0620bf36ecbe1253ff5526`.

Os dois esquemas SQL anteriores, os cinco arquivos anteriores de migração, as 25 funções existentes e suas ACLs/policies permanecem preservados. O Radar não acrescenta dados às cinco tabelas pessoais/empresariais existentes e não coloca o catálogo nos snapshots pessoais limitados a 5 MiB.

## Entidades públicas

As três tabelas públicas contêm somente informações de estabelecimentos, fontes e observações. Todas têm RLS e FORCE RLS, `SELECT` explícito para `anon`/`authenticated` e nenhuma concessão de escrita para essas contas.

| Tabela | Identificação e conteúdo | Restrições relevantes |
|---|---|---|
| `fuel_data_sources` | ID textual, rótulo, URL HTTPS, natureza oficial/comunitária, marcador sintético, janela de atualidade e nota de licença | `published=false` e `redistribution_allowed=false` por padrão; uma fonte precisa de ambas para ficar visível |
| `fuel_stations` | UUID, CNPJ normalizado ou identificador oficial, nome/razão social/bandeira, endereço, município/UF/IBGE, coordenadas/proveniência e situação cadastral | CNPJ único; associação única `(id,cnpj)`; município normalizado em maiúsculas; estação inativa não é pública |
| `fuel_price_observations` | UUID, estação+CNPJ, combustível/unidade, preço inteiro, data efetiva, instante opcional da observação, importação, fonte, validação e condições | FK composta estação+CNPJ; deduplicação por fonte/estação/combustível/data/instante/preço; somente publicadas e validadas passam a RLS |

O CNPJ aceita estruturalmente as 12 posições alfanuméricas e dois dígitos finais para compatibilidade futura. A normalização e validação dos dígitos são responsabilidades do importador; a expressão regular SQL, isoladamente, não prova validade cadastral nem vinculação comercial.

As fontes iniciais `anp-registry`, `anp-lpc` e `community` ficam desligadas. As janelas iniciais de 336, 168 e 24 horas, respectivamente, são parâmetros de indicação de idade, não garantias de qualidade, cobertura ou frequência de atualização. A importação não concede licença nem publica uma fonte.

## Coordenadas e distância

Latitude e longitude precisam existir juntas ou ser ambas ausentes. São rejeitados valores fora dos intervalos, `NaN`, infinitos, eixo isolado e coordenadas sem origem ou SRID reconhecido. `coordinate_metadata` é um objeto JSON limitado a 2 KiB; os SRIDs aceitos são `EPSG:4326` e `EPSG:4674`. A confiança é explicitamente `declared`, `official` ou `unknown`.

Aceitar um SRID declarado não constitui validação de campo, geocodificação nem transformação geodésica certificada. A consulta usa aproximação esférica sobre coordenadas geográficas, com raio de 6.371.008,8 metros. Dados declarados em SIRGAS 2000 preservam sua proveniência e exigem homologação da precisão. Coordenadas não são inventadas nem preenchidas por média municipal.

`fuel_search_stations` delimita por município+UF ou centro pontual válido com raio de 0,1 a 50 km. A caixa envolvente é aplicada antes do Haversine; há tratamento de polos e antimeridiano. Postos sem coordenadas continuam disponíveis por município, mas são excluídos da consulta por raio. A resposta declara `distanceKind=straight-line`: não é distância rodoviária ou desvio incremental.

PostGIS foi avaliado e não instalado: o índice B-tree parcial e a caixa envolvente atenderam ao alvo medido nesta candidata sem nova extensão. A expansão nacional e a carga concorrente exigirão novos planos/medições; não se promete que esta estratégia substitua indefinidamente um índice espacial.

## Preços, unidades e datas

`price_micros` é um `bigint` com escala de um milionésimo de real por unidade. R$ 5,799 corresponde a `5799000`; R$ 5,799123 corresponde a `5799123`. A importação não converte previamente para centavos. Os limites estruturais SQL são 1 a 1.000.000.000 micros; os limites comunitários são mais restritos e configuráveis. O cálculo e o arredondamento final estão documentados em `CALCULOS.md`.

Gasolinas, etanol e diesel usam `L`; GNV usa `M3`. Há `CHECK` para impedir GNV em litros ou combustível líquido em m³. A ordenação por preço exige escolher um combustível, evitando comparação entre unidades incompatíveis.

`observed_on` é a data efetiva; `observed_at`, quando conhecido, deve corresponder ao mesmo dia em `America/Sao_Paulo`. `imported_at` não substitui a coleta. A série diária ANP fica com instante de observação ausente, preservando a precisão real da fonte. Importador e normalizador rejeitam observação posterior à importação; relatos rejeitam qualquer instante futuro e observações com mais de sete dias no envio. As restrições estruturais da tabela oficial permitem datas históricas até 2200: um operador privilegiado que contorne o importador continua responsável por verificar o conteúdo antes de autorizar exposição. Não há endpoint cliente de escrita oficial.

A consulta mantém o último dia/instante efetivo de cada fonte e combustível. Para ordenação, prioriza a natureza oficial e depois a data efetiva; a comunidade não sobrescreve o registro oficial, mesmo sendo mais recente. Valores divergentes na mesma posição de seleção tornam o preço de ordenação indisponível; até duas alternativas por empate são devolvidas para sinalizar conflito. A resposta limita as observações a 48 por posto. A interface deve manter origem, idade e ambiguidade explícitas; uma observação antiga não vira preço atual por ter sido importada agora.

## Entidades privadas e dados pessoais

O schema `fuel_private` não deve ser exposto no PostgREST. As oito tabelas têm RLS e FORCE RLS sem policies de cliente, sem concessões de leitura/escrita e sem acesso a sequences para `PUBLIC`, `anon` ou `authenticated`.

| Tabela | Finalidade e campos sensíveis |
|---|---|
| `settings` | Singleton com comunidade desativada, limites de preço/frequência e retenção; ausência de configuração fecha as mutações |
| `import_runs` | UUID, fonte, SHA-256, URL de origem, contagens esperadas e estado `staging/published/failed`; não contém credencial |
| `station_stage` | Cadastros por importação, JSON máximo 8 KiB por registro |
| `observation_stage` | Observações por importação, JSON máximo 4 KiB por registro |
| `moderators` | UID e habilitação privada de moderador; cadastro administrado fora do cliente; exclusão da conta remove essa habilitação |
| `price_reports` | UID privado anulável, estação, preço, data, estado, observação publicada e revisão CAS |
| `report_events` | Relato, UID privado anulável do ator, ação, motivo limitado e data |
| `denunciations` | Relato, UID privado anulável do denunciante, motivo e data; unicidade por relato+conta |

UID de autor, ator ou denunciante é dado pessoal protegido. Não integra tabela pública, retorno da consulta, snapshot financeiro ou dataset de preços. Excluir a conta usa `ON DELETE SET NULL` nesses vínculos, preservando observações e histórico; não equivale a revogar previamente todos os access tokens. A homologação externa de sessão permanece independente.

A retenção padrão é de 90 dias, configurável entre 7 e 365. `redact_expired_identities()` é uma operação manual `SECURITY INVOKER`, sem execução concedida a clientes nem agendamento instalado: desvincula UIDs antigos e elimina motivos livres antigos, mantendo preços, decisões, revisões, ações e datas. Sua execução real depende de procedimento operacional aprovado. Não se declara retenção automática ativa. A lista de moderadores ativos exige revisão administrativa própria; a operação de retenção não a apaga.

Relatos independentes com mesmo posto/combustível/instante/preço podem apoiar uma única observação comunitária. A moderação serializa por estação, depois revalida autoridade e revisão: retirar um relato preserva a publicação enquanto houver outro aprovado; retirar o último despublica a observação. Uma aprovação posterior autorizada reutiliza a identidade histórica equivalente, sem duplicar observações ou apagar eventos. Esta correção final e três regressões adicionais exigem execução do CI com o hash final; não são inferidas dos resultados do hash anterior.

## Índices e limites de consulta

- `fuel_stations_city_idx(state,city,id)`, parcial em estações publicadas: delimitação municipal e paginação estável.
- `fuel_stations_geo_idx(latitude,longitude)`, parcial em publicadas com coordenadas: caixa envolvente antes da distância esférica.
- `fuel_observations_latest_idx(station_id,fuel,source_id,observed_on DESC,observed_at DESC,imported_at DESC)`, parcial em publicadas/validadas: últimas observações.
- `fuel_reports_rate_idx(user_id,created_at DESC)`: controle por conta sem expor a identidade.
- PKs, unicidades e a FK composta protegem associação, deduplicação e acesso determinístico.

O RPC aceita página de 1 a 100 postos, offset até 5.000, termo de até 120 caracteres, município de até 100 e ordenação em conjunto fechado. Busca de endereço usa somente o catálogo delimitado, sem geocodificador externo. O cliente acrescenta orçamento de payload/cache; o SQL não carrega uma base nacional inteira no navegador. A paginação por offset não oferece snapshot imutável entre chamadas enquanto houver novas importações.

## Importação atômica e repetível

As quatro operações administrativas são `SECURITY INVOKER`, sem `EXECUTE` concedido a clientes: `begin_import`, `stage_import_batch`, `finalize_import` e `redact_expired_identities`. Um operador com os privilégios apropriados executa o SQL gerado fora do navegador. Nenhuma `service_role` vai para o frontend.

O começo serializa fonte+checksum e exige contagens estáveis para uma importação conhecida. Lotes aceitam no máximo 500 cadastros e 500 observações e 2 MiB combinados. Repetir o mesmo registro é idempotente; conteúdo divergente para o mesmo ID é rejeitado. O estágio não altera a base pública.

A finalização bloqueia a importação e serializa por fonte, exige todas as contagens e valida estação+CNPJ antes de tratar duplicações. Um identificador divergente aborta a transação. Cadastros anteriores não são substituídos por importação mais velha; coordenadas anteriores não são apagadas por ausência na atualização. Observações antigas são acrescentadas como histórico e não ganham prioridade sobre a data efetiva recente. Uma falha parcial preserva a última base válida. Estado `published` de uma importação significa conclusão do lote; não significa autorização de redistribuição ou publicação da fonte.

## Benchmark local com dados sintéticos

Evidência da caracterização local anterior à correção final de moderação: `qa/v330/fuel-postgres-report.json`, SQL `4295fa78735b8100574d04ac072987f04314a85487605f036bfc693721ad09fd`; PostgreSQL 17 em Docker isolado, sem PostGIS. Foram utilizados 50.000 postos e 100.000 observações sintéticas. Critérios definidos antes da execução: p95 aquecido alvo de 250 ms, teto de regressão de 1.500 ms, resposta até 1 MiB e página de 50 postos.

| Consulta | Amostras aquecidas | p95 observado | Resposta | Postos |
|---|---:|---:|---:|---:|
| Município | 7 | 87,55 ms | 48.412 bytes | 50 |
| Raio | 7 | 85,93 ms | 49.155 bytes | 50 |

Os tempos incluem a invocação local Docker/psql e atendem aos critérios desse runner. Não medem rede pública, concorrência nacional, custo do Supabase, desempenho de produção ou aparelho Android. A consulta e seus índices não foram alterados pela correção final de moderação; ainda assim, o benchmark anterior não é execução da árvore SQL final. Planos auxiliares ficam em `qa/v330/backend/explain-*.json`; um relatório CI posterior com o hash final prevalece sobre essas medições locais. A repetição final local de HTTP/import-SQL encontrou falta de espaço no daemon Docker durante setup, sem testes funcionais executados e sem limpeza de volumes desconhecidos.

## Migração, rollback e homologação

Não aplicar esta migração isoladamente sobre uma produção cuja cadeia esteja incompleta. Verificar primeiro a cadeia anterior, backups, proprietários de funções, schema exposto, privilégios e versão PostgreSQL em homologação. A produção da v3.2.2 não está autorizada a receber nem a quinta nem a sexta migração.

O rollback preparado em `sql/rollback-fuel-radar.sql` fecha publicação de fontes, desabilita comunidade e revoga os seis pontos de execução mutável. Não remove tabelas, dados, funções financeiras, ACLs anteriores ou histórico. O RPC de leitura continua respondendo com catálogo vazio. A flag do frontend e a política de cópias públicas em cache precisam acompanhar uma eventual retirada; cópias offline já entregues não podem ser recolhidas remotamente.

Permanecem pendentes: licença comercial das fontes, aplicação em homologação hospedada, configuração real de schema/ownership/timeouts/limites de API, OIDC externo, revisão humana da moderação/retenção e testes físicos. A evidência local não constitui aprovação comercial ou autorização de produção.
