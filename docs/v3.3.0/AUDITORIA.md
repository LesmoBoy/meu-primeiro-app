# Auditoria técnica completa — Minha Rodagem 3.3.0

Data: 03/12/2026. Candidata isolada em `codex/radar-combustivel-v3.3.0`. **Radar desativado; nenhuma liberação comercial, publicação ou migração de produção autorizada.** Consulte [RESULTADOS](RESULTADOS.md) para o SHA e a execução realmente testados; este relatório não substitui evidências.

## Resumo executivo e parecer

Foi implementado o núcleo modular do Radar de Combustível: cadastro e preços com origem/data, importador reproduzível, consulta geográfica paginada, mapa/lista, cache público separado, cálculo exato de economia e preenchimento assistido de abastecimento. A camada comunitária foi preparada com validação e moderação no servidor e permanece desligada. Identidade visual, arquitetura e regras financeiras anteriores foram preservadas.

O desenvolvimento usa dados financeiros, estabelecimentos e contas sintéticos. A pesquisa real da ANP produziu somente evidências agregadas; seus dados brutos não integram a entrega. Os termos consultados não sustentam uma declaração de autorização comercial irrestrita. Por isso as fontes, tarefas automáticas e contribuições continuam desativadas. Ausência de licença esclarecida não impediu implementar e testar os adaptadores isolados.

O parecer é de **candidata para homologação**, condicionado aos testes finais identificados em RESULTADOS, à autorização das fontes, à autenticação hospedada, aos testes Android físicos e aos controles operacionais. Não se declara o sistema livre de vulnerabilidades nem pronto para produção comercial.

## Estado verificado e escopo

O commit-base é `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, cuja árvore de runtime/SQL conferiu com `bd8f927eede3f03df396d8d23f541fb8cd309692`, CI 45930835327. Os hashes estão em `qa/v330/base-integrity.json`. Em 03/12/2026, main ainda apontava para `8f4cae36367f667ca871bd2539891ad6d1a74599` (v3.2.2); a branch v3.2.3 permaneceu independente. Nenhuma alteração nesta candidata autoriza sua quinta migração ou a sexta migração do Radar em produção.

Uma verificação HTTP pública e somente de leitura também confirmou `index.html` e `sw.js` publicados byte a byte com a referência v3.2.2, cache 3.2.2 (`qa/v330/evidence/production-readonly.json`). Isso não consulta dados de usuários, autenticação ou estado interno do Supabase e não é teste de escrita em produção.

Etapa A implementa modelos, importador, geografia e interface sob flag. Etapa B implementa economia e handoff financeiro confirmado. Etapa C implementa contratos, validação, moderação, denúncia e histórico privados, mantendo ativação condicionada. Etapa D documenta roteamento autorizado, favoritos, escala nacional e integrações empresariais futuras. Uber, 99, iFood e outros aplicativos de corrida estão fora do escopo.

## Arquitetura e arquivos

Os módulos `fuel-core`, `fuel-economy`, `fuel-geo`, `fuel-location`, `fuel-client`, `fuel-cache`, `fuel-refuel`, `fuel-community` e `fuel-ui` separam validação, cálculos, geografia, aparelho, consulta, armazenamento e interface. `fuel-config.js` concentra flags inicialmente falsas. `fuel.css` acrescenta estilos isolados. Leaflet 1.9.4, catálogo de veículos, perfis, sessão verificada, navegação e formulário existente são reutilizados; não há novos frameworks ou dependências.

O importador `tools/fuel_import.py` usa biblioteca padrão e produz catálogo validado/SQL de staging, sem rede, login ou aplicação remota. `supabase/fuel.sql` e a sexta migração são idênticos. O inventário [ARQUIVOS](ARQUIVOS.md) explica cada arquivo e registra hashes; os cinco SQLs de migração anteriores, `schema.sql`, `enterprise.sql`, dependências e arte original são comparados byte a byte com a base.

## Fontes oficiais, cobertura e licenças

API de Revendedores ANP e CSVs oficiais foram pesquisados por HTTP normal, sem contornar autenticação ou restrições. Cadastro usa identificador/CNPJ estrito, sem associação aproximada por nome. Não se fabricam coordenadas ausentes nem médias municipais como preço individual. Falta de CORS adequado impede consulta direta a partir do Pages; a arquitetura prepara ingestão administrativa e consulta pública própria.

O retrato de arquivos capturados em 27/11/2026 encontrou, em Curitiba, 351 postos, 347 coordenadas declaradas e 64 postos com 522 observações de preço: 18,23% com preço no recorte. Na RMC oficial de 29 municípios: 647 postos, 631 coordenadas, 107 com preço e 953 observações: 16,54%. Seis linhas de preço não associadas foram contadas, sem encaixe forçado. As coordenadas da API eram declaradas como não validadas; não são precisão de navegação garantida. As coletas eram de 26/10 a 18/11 em Curitiba e até 19/11 na RMC, com zero observações de até sete dias na captura. Esses números não descrevem preços de 03/12.

Termos ANP apresentam restrições comerciais que exigem esclarecimento específico do conjunto; Nota Paraná não ofereceu acesso oficial autorizado para este SaaS. Ambos permanecem sem publicação comercial. GeoMaps não teve exportação/licença homologadas. Nominatim público, APIs privadas e OSRM demonstrativo não foram ativados. [FONTES-ANP](FONTES-ANP.md), [COBERTURA-CURITIBA](COBERTURA-CURITIBA.md) e [GEOGRAFIA-SERVICOS](GEOGRAFIA-SERVICOS.md) registram URLs, formatos, hashes, frequência e limitações. Não há promessa de preços em tempo real.

## Integridade do importador e dados

O importador interpreta delimitador/codificação declarados, datas, CNPJ, combustível e decimal exato. Valida antes de publicar, limita entradas e lotes, deduplica por identidade determinística e evita arquivos inalterados por hash. Resultado inválido/parcial/interrompido não substitui o catálogo anterior. A finalização SQL é transacional e idempotente; observações antigas são histórico e não deslocam uma coleta mais recente. Não há cron, importador remoto ou credencial privada no navegador. [IMPORTACAO](IMPORTACAO.md) detalha reprodução e futuro agendamento sujeito a aprovação.

Cada preço preserva unidade, data efetiva, importação, fonte, validação e condição comercial. Seleção prioriza fonte oficial e mantém alternativas; relatos comunitários são uma camada distinta, nunca confirmação oficial. Divergências de mesma classe/data sem desempate confiável ficam ambíguas e indisponíveis para recomendação. Idade é informativa, não prova de confiabilidade.

## Cálculos financeiros e integração

Preço é inteiro em milionésimos de real, até seis casas decimais, não centavos prematuros. BigInt e razões preservam precisão; arredondamento half-up ocorre na apresentação final em centavos. Economia bruta é diferença por unidade vezes quantidade. Custos adicionais usam desvio rodoviário efetivo, consumo, manutenção/desgaste e extras informados. Custo operacional total que já inclui combustível não o soma novamente. Economia financeira direta e operacional estimada são distintas. Tempo só recebe valor monetário por escolha explícita.

Falta de consumo, distância efetiva ou parâmetros essenciais impede recomendação. O menor preço por litro pode perder após custos do deslocamento. Gasolina/etanol exige consumos reais de ambos; registros legados não são convertidos em consumo por combustível por suposição. L e M3 nunca são comparados juntos. [CALCULOS](CALCULOS.md) documenta exemplos e arredondamento.

Selecionar posto transfere contexto em memória e exige confirmar preço efetivamente pago/quantidade antes de preencher o formulário existente. O salvamento habitual exige os campos financeiros normais; nenhuma busca, rota ou compartilhamento cria despesas. O Radar não altera históricos ou o formato de backups pessoais. Como o formulário legado usa litros, GNV pode ser consultado/comparado em M3, mas seu handoff automático é bloqueado; lançamento compatível continua pelo Fechamento. Atribuição permanente de posto ao histórico é expansão futura.

## Banco, RLS, privilégios e concorrência

Três novas tabelas públicas guardam fontes, postos e observações; configurações, staging, importações, relatos, moderação, denúncias e eventos ficam em schema privado. RLS e FORCE RLS são explícitos. Catálogo público exige fontes licenciadas/publicadas e observações validadas. Acesso anônimo às cinco tabelas preexistentes não é ampliado. Nenhum cliente edita dados oficiais ou identidade privada. [BANCO](BANCO.md) e [SEGURANCA](SEGURANCA.md) trazem inventário completo de funções/grants.

São onze funções novas: oito SECURITY INVOKER e três SECURITY DEFINER privadas, justificadas por contribuição/moderação. UID é derivado da autenticação e comparado ao UID esperado, nunca confiado ao cliente. search_path é restrito e objetos qualificados. Flags ausentes negam operações. Limites, consentimento, deduplicação, plausibilidade, CAS/revisão e auditoria são validados no servidor. Quatro papéis empresariais permanecem intactos e nenhum deles concede moderação pública.

Autorização/configuração são revalidadas depois das esperas, mantidas por locks apropriados. A moderação serializa a estação para preservar uma observação apoiada por vários relatos aprovados e reativar histórico equivalente sem duplicar identidade lógica. Rejeições concorrentes e revogação durante espera recebem regressões específicas. Remover avisos do Advisor não foi usado como motivo para remover controles ou funções necessárias.

A consulta pública tem limites geográficos/paginação, mas tabelas de dados públicos publicados também permitem leitura direta revisada: isso requer quotas/limites de gateway antes de operação comercial. RLS não substitui proteção de recursos públicos contra abuso. PostGIS não foi acrescentado: filtros bounding-box/Haversine e índices existentes são avaliados em 50 mil/100 mil registros sintéticos antes de justificar extensão nova.

## Privacidade, sessão e dispositivo

O cliente público de catálogo não persiste sessão nem renova tokens; contribuições usam `RodagemCloud.verifySession` e guards de UID/perfil existentes. Conta/perfil/empresa/fechamento do módulo invalidam respostas antigas. Logout e gerenciamento local anteriores são preservados. JWT já emitido pode continuar válido até expirar; não se promete revogação instantânea de toda API.

Localização pontual só começa por ação explícita; abrir Radar não inicia jornada, watch, cronômetro, consentimento de percurso ou histórico. Coordenada precisa permanece em memória e é limpa no cancelamento/contexto. Na consulta Supabase, o centro é arredondado a três decimais para minimização. Como o raio remoto é centrado nesse valor, há aproximação de borda da ordem de 80 m; postos muito próximos do limite podem ser omitidos. O filtro local não inventa precisão ou desvio rodoviário; ampliar a borda de forma paginada consistente fica como melhoria antes da ativação geográfica comercial.

Preço compartilhado é opcional e nunca envia placa, empresa, percurso, documento fiscal integral, e-mail ou histórico financeiro. UID interno fica privado para abuso/moderação. Existe operação administrativa de anonimização configurável, sem cron ativado; não é uma promessa de exclusão automática em 90 dias. Política e exclusão foram atualizadas conforme o tratamento implementado. Retenção e processo humano precisam de homologação antes de contribuições reais.

## Offline, disponibilidade e interface

Cache público independente, canônico e limitado a 1 MiB, 200 postos/4.000 observações, sem UID, busca, posição ou perfis, não entra no snapshot de 5 MiB. Escrita atômica, erro/quota/arquivo velho não substitui a última cópia válida. Cache remoto representa só a última página consultada; offline não é toda a região. Idade e erro de atualização são explícitos. Sem `localStorage.clear()` ou apagamento cruzado.

O service worker versionado preserva escopos e precache local. Tiles OSM são carregados sob demanda apenas no mapa online, com atribuição, sem download em massa/cache de regiões/offline de mapas. Leaflet indisponível não bloqueia lista ou finanças. Consulta tem cancelamento, timeout, payload/paginação limitados e HTTP 429 sem repetição automática. A lista mantém textos para preço ausente, velho e ambíguo; estados não dependem só de cor. Capturas e testes responsivos devem apontar o CI realmente executado.

A limpeza exclusiva do cache público está disponível pela API interna, mas ainda não tem botão próprio na interface; as instruções de privacidade distinguem esse cache da remoção dos perfis. A cópia técnica legada preserva o metadado `appVersion:3.2.3` do módulo anterior; a versão desta entrega é identificada por pacote, interface, manifesto e commit. Esse metadado não muda os valores ou o formato dos registros e deve ser alinhado em uma revisão futura do exportador.

## Revisão, testes e comparação

A revisão independente encontrou e corrigiu efeito de erro GPS atrasado sobre solicitação nova, conclusão flex que sobrevivia a parâmetros/posto diferentes, mensagem de handoff que sugeria salvamento sem comprovante e moderação que retirava observação ainda apoiada por outro relato. Regressões foram acrescentadas a cada alteração. A revisão não é garantia de ausência de outras falhas. [RESULTADOS](RESULTADOS.md) distingue suítes locais/DOM, Chromium, PostgreSQL/HTTP reais isolados, pesquisa pública, testes físicos, externos e produção.

| Área | v3.2.3 | Candidata v3.3.0 |
|---|---|---|
| Finanças, perfis, empresas e backups | Fluxos auditados, homologações externas pendentes | Preservados; dados públicos fora do snapshot |
| GPS de jornada | Consentimento e lifecycle endurecidos | Mantido; localização pontual separada para Radar |
| Dados de combustível | Registro de abastecimento próprio | Cadastro/preços datados, importação e consulta isoladas |
| Economia | Métricas financeiras existentes | Motor específico com decimal exato e custos explícitos |
| Comunidade | Ausente | Preparada, protegida e desativada |
| Migrações | Cinco, quinta pendente em produção | Sexta isolada, nenhuma aplicada remotamente |
| Dependências e visual | Referência validada | Mesmas dependências e arte; seção adicional sob flag |
| Produção | v3.2.2 observada | Inalterada |

A inspeção das capturas também identificou que a montagem dinâmica colocava o Radar depois do rodapé. A inserção foi corrigida para manter o rodapé ao final do conteúdo, com regressão DOM de ordem/fallback e asserção no cenário Chromium existente. O CI47071307384 executou a correção e as regressões na árvore final, conforme RESULTADOS.md.

## Riscos residuais e critérios de homologação

Pendências de maior impacto são licença comercial das fontes, dados datados/incompletos/coordenadas não validadas, autenticação externa/hospedada, moderação e proteção operacional pública. Outros limites incluem borda geográfica aproximada, histórico crescendo sem agenda de retenção automática, cache público já baixado sem revogação remota, desempenho de rede real, dispositivos com pouco armazenamento, consumo físico de bateria e disponibilidade cartográfica. Nenhum serviço de rota autorizado está ativo; distância em linha reta não é condução ou desvio.

Critérios locais prévios são banco p95 até 250 ms em 50 mil/100 mil registros e cliente p95 até 2.500 ms em cinco pesquisas de 200 postos sintéticos, sem transformar amostra pequena em SLA. Testes físicos Android, leitor de tela/contraste reais, frota grande e autorização comercial são itens do [HOMOLOGACAO](HOMOLOGACAO.md), sem aprovação presumida.

[CUSTOS](CUSTOS.md) separa plano gratuito, crescimento e provedores futuros, sem ativar cobrança. [EXPANSAO](EXPANSAO.md) define expansão nacional por UF/lotes, cobertura observada, rotas/favoritos/empresa e critérios antes de novas integrações. [ROLLBACK](ROLLBACK.md) prepara desligamento e retorno não destrutivo antes de qualquer publicação, preservando registros, histórico e cinco tabelas anteriores.

## Entregas e decisão

Esta auditoria, resultados, inventário de arquivos, arquitetura/banco, cálculos, pesquisa/cobertura, custos, expansão, interface/capturas, changelog, homologação e rollback compõem a entrega. O PDF é gerado a partir desses documentos com hashes e validação de páginas; o ZIP deve identificar commit e CI, sem dados oficiais brutos, credenciais ou dependências instaladas. A decisão de publicar, migrar, licenciar fontes ou habilitar comunidade é futura e separada.
