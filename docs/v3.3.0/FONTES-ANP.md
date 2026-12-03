# Fontes oficiais ANP — verificação e limites de uso

Pesquisa de fontes públicas em 27–28/11/2026, separada dos testes financeiros sintéticos. Nenhuma credencial foi utilizada, nenhuma cobrança ou tarefa remota foi ativada e nenhuma base real foi embutida na candidata. As capturas de dados de 27/11 permanecem fora do repositório. Evidência resumida: [source-anp-review.json](../../qa/v330/source-anp-review.json).

## Decisão operacional

A API de revendedores é tecnicamente viável para cadastro geográfico; os arquivos da pesquisa ANP são tecnicamente viáveis para observações de preços associadas por CNPJ. **A reutilização comercial e a redistribuição continuam pendentes de autorização específica.** A candidata mantém fontes não publicadas e `redistributionAllowed:false`; abrir uma API sem autenticação não equivale a obter licença comercial.

Os [termos gerais da ANP](https://www.gov.br/anp/pt-br/acesso-a-informacao/termos-de-uso-privacidade-e-seguranca-1), reabertos por GET público com HTTP200, autorizam reprodução “sem fins lucrativos” com atribuição e incluem, entre as proibições, “Utilizar o conteúdo do site com finalidade comercial de venda de serviços”. O rodapé gov.br apresenta CC BY-ND 3.0 para conteúdo do site, enquanto a área de dados abertos promove conjuntos reutilizáveis. Não foi confirmada, nas fontes verificadas, uma autorização específica que resolva essa diferença para este SaaS e para cada conjunto usado. Isso exige esclarecimento do titular/revisão de licença; esta análise técnica não constitui parecer jurídico nem afirma que todos os dados da ANP tenham a mesma licença.

Não houve contato com a ANP em nome do proprietário. A pesquisa local e agregada não habilita importação comercial, publicação de dados individuais ou integração em produção. Nota Paraná, GeoMaps complementar, Nominatim e roteamento demonstrativo têm decisões próprias em [GEOGRAFIA-SERVICOS.md](GEOGRAFIA-SERVICOS.md).

## Cadastro: API de Revendedores

| Item | Verificação |
|---|---|
| Documentação | [Swagger oficial](https://revendedoresapi.anp.gov.br/swagger/index.html), [OpenAPI JSON](https://revendedoresapi.anp.gov.br/swagger/v1/swagger.json), [manual oficial](https://www.gov.br/anp/pt-br/centrais-de-conteudo/paineis-dinamicos-da-anp/paineis-dinamicos-do-abastecimento/api-revendedores-manual-usuario.pdf) |
| Endpoints documentados | GET `/v1/combustivel` e `/v1/glp`; apenas combustíveis veiculares integra o escopo inicial |
| Filtros | `cnpj`, `uf`, `municipio`, `numeropagina` (padrão1); município requer UF, conforme o manual |
| Paginação | Manual informa até5.000 registros por página. O importador exige página completa; não interpreta uma página isolada como cadastro nacional completo |
| Autenticação | OpenAPI não declara `security`/`securitySchemes`; consultas documentadas de PR/Curitiba retornaram HTTP200 sem login ou chave |
| Resposta | Envelope com `succeeded`, `searchPageFilter` e `data`; o Swagger não traz schema detalhado da resposta200. O importador valida a forma observada e recusa mudanças incompatíveis |
| Identificação | CNPJ é normalizado como texto de14 caracteres e associado exatamente. `codigoSIMP`, quando presente, é preservado como identificador oficial |
| Geografia | Latitude/longitude, SRID/SRC, origem, validação, estimativa de acurácia e data podem estar presentes. Campos vazios permanecem desconhecidos |
| Cobertura observada | Captura PR:2.939 cadastros; Curitiba:351 CNPJ únicos,347 pares de coordenadas compatíveis. Esses347 constam como “Posição Geográfica não validada”, SRID EPSG:4674 |
| Nomes e situação | Nesta captura não houve campo separado confirmado de nome fantasia/código IBGE. O nome de exibição usa a razão social conhecida. Códigos cadastrais não são traduzidos sem dicionário verificado; estado canônico fica `unknown` quando a interpretação não foi comprovada |
| CORS | Probes de origem Pages não comprovaram permissão CORS de uso direto; o cliente do Radar consulta seu próprio adaptador, não a ANP pelo navegador |
| Quotas, tarifa e SLA | Não foram confirmados QPS, quota contratual, cobrança ou SLA nas páginas verificadas. Máximo de registros por página não é autorização para requisições ilimitadas |
| Frequência | A API retorna o cadastro no instante da consulta; não foi confirmado prazo garantido de atualização. Uma captura não prova estabilidade histórica |

O importador preserva SRID EPSG:4674/SIRGAS2000 ou EPSG:4326, sem declarar transformação geodésica exata. Origem ANP não significa coordenada validada em campo. SRID não suportado deixa o posto sem posição utilizável e produz aviso; par incompleto/valor inválido é recusado. Nenhum centroide municipal substitui um posto sem coordenadas.

## Preços: pesquisa semanal ANP

Referências: [dados abertos](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos), [série histórica e arquivos](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis), [metadados oficiais](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/metadados-serie-historica-precos-combustiveis-1.pdf).

| Item | Verificação |
|---|---|
| Recursos iniciais | [Quatro últimas semanas — gasolina/etanol](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/qus/ultimas-4-semanas-gasolina-etanol.csv) e [diesel/GNV](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/qus/ultimas-4-semanas-diesel-gnv.csv) |
| Capturas | HTTP200;8.167.637 e3.676.815 bytes em27/11/2026. Uma leitura completa por recurso, conservada fora do repositório; hashes no relatório de cobertura |
| Atualização | Metadados informam pesquisa semanal e agrupamentos semanais/mensais/semestrais. A página consultada depois indicava atualização em27/11; isso não muda as datas efetivas dos registros já capturados |
| Formato observado | CSV com `;`, CRLF, amostra e arquivos interpretados como UTF-8 com BOM; aspas/acentos/CNPJ pontuado e datas `dd/mm/aaaa` |
| Campos usados | Município/UF, CNPJ da revenda, produto, valor de venda, unidade e data da coleta; endereço/bandeira podem existir. Não há latitude/longitude ou código IBGE nesses arquivos de preços |
| Precisão | Vírgula decimal, normalmente três casas. O importador usa `Decimal` e escala1.000.000, aceitando valores representáveis até seis casas sem arredondar o preço para centavos |
| Combustíveis/unidades | Gasolina comum/aditivada, etanol, dieselS10/S500 em litros; GNV em m³. Produto desconhecido ou unidade incompatível não é convertido silenciosamente |
| Associação | CNPJ normalizado e município/UF devem corresponder ao cadastro. Não há associação aproximada por nome/endereço, média municipal ou preenchimento de posto inexistente |
| Natureza | Último preço conhecido de uma pesquisa, não preço no caixa garantido, oferta de venda ou atualização em tempo real |
| Autenticação/CORS | Leitura pública sem chave nas capturas. Uso direto por navegador não é adotado; processamento ocorre localmente/no servidor sob autorização própria |
| Limites/custos | Não foram confirmados quota de download, tarifa ou SLA contratual. O importador não agenda nem repete downloads; arquivos inalterados são identificados por hash |

## Atualidade e seleção

O dia efetivo `observedOn` vem de “Data da Coleta”; `importedAt` é somente o horário da preparação. Importar um arquivo antigo hoje não torna seu preço recente. O critério inicial é configurável por fonte:168h para pesquisa de preços e24h para contribuições com horário efetivo conhecido. Esses intervalos são convenções de interface, não provas de confiabilidade.

Oficial e comunitário continuam separados. Divergência de preço na mesma data/chave não é resolvida escolhendo o menor; o importador para para revisão e o leitor pode indicar ambiguidade. Dados sem preço continuam postos sem valor. A cobertura real está em [COBERTURA-CURITIBA.md](COBERTURA-CURITIBA.md), sem incluir registros individuais no pacote.

## Bloqueios antes de uso comercial

1. Confirmar licença e autorização de redistribuição de cada recurso/API; guardar a decisão e a atribuição exigida.
2. Confirmar limites de acesso, contato operacional, estabilidade de campos e política de atualização.
3. Homologar processamento por UF/município e publicação atômica no ambiente apropriado, somente com aprovação explícita.
4. Concluir custos/observabilidade e autorização separada antes de ativar fonte, importador remoto ou agenda.

Nada nesta verificação autoriza publicar a v3.2.3, executar a quinta ou a sexta migração em produção ou anunciar cobertura completa nacional.
