# Geografia, mapas e serviços externos — candidata v3.3.0

Pesquisa documental atualizada em 28/11/2026; as fontes abaixo são páginas públicas dos fornecedores. A [evidência de consulta](../../qa/v330/source-geography-review.json) registra URLs, resultados HTTP e hashes dos documentos. Consultar a documentação não representa homologação de uma API, autorização de reutilização comercial ou teste físico de localização.

## Decisões de integração

| Serviço | Decisão nesta candidata | Evidência e limites |
|---|---|---|
| Leaflet | Reutilizar a versão **1.9.4** já fixada no app | A [referência específica de 1.9.4](https://leafletjs.com/reference-1.9.4.html) evita confundir a integração com documentação de versões beta. Não foi adicionada biblioteca de mapas ou clustering. |
| Tiles públicos OSM | Somente exibição interativa das ruas visíveis, sob demanda | A [política de tiles](https://operations.osmfoundation.org/policies/tiles/) exige atribuição visível, URL canônica HTTPS, Referer válido e respeito ao cache HTTP. Proíbe prefetch, download de regiões e uso offline do serviço público. Não oferece SLA. |
| Nominatim público | Nenhuma consulta integrada; manter desligado | A [política](https://operations.osmfoundation.org/policies/nominatim/) limita a aplicação inteira a até uma requisição por segundo e proíbe autocomplete e consultas sistemáticas. A busca inicial usa os nomes, endereços e municípios do catálogo importado. |
| Menor Preço Nota Paraná | Adaptador sem acesso ativo; reutilização comercial pendente de autorização específica | Os [termos públicos da CELEPAR](https://gpptu.github.io/docs/MPRECO/TERMO_COND_USO/) excluem utilização comercial/publicitária e restringem automação. Não foi identificada documentação pública de API autorizando esta integração SaaS. Não foram consultados endpoints privados. |
| OSRM demo público | Roteamento externo desligado | A [política do servidor de demonstração](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) limita o uso a casos razoáveis não comerciais, até uma requisição por segundo, sem garantias de disponibilidade/atualização. Não é um backend comercial contratado. |
| GeoMapsANP | Complemento futuro, sem importação desta camada | O [comunicado oficial](https://www.gov.br/anp/pt-br/canais_atendimento/imprensa/noticias-comunicados/geomapsanp-publicados-dados-ineditos-de-abastecimento-e-novas-funcionalidades/) informa coordenadas de fiscalização, cadastro ou declaração voluntária. Exportação, licença específica e associação por CNPJ não foram homologadas para a camada. |
| PostGIS | Avaliar por medição antes de instalar | A documentação de [ST_DWithin](https://postgis.net/docs/manual-3.5/ST_DWithin.html) descreve distância em metros para `geography` e aproveitamento de índices. A candidata pode começar com município, bounding box, distância esférica e paginação; o benchmark do banco deve justificar eventual extensão. Este módulo não instala extensões. |

### OSM: ruas, cache e privacidade

Usar `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, com a atribuição a OpenStreetMap sempre visível e vinculada à informação de direitos. O navegador envia o Referer normal e respeita os cabeçalhos de cache do fornecedor. Não adicionar `Cache-Control: no-cache` às solicitações de tiles nem uma política que suprima o Referer necessário ao serviço.

O cache próprio do Radar guarda dados públicos de postos e preços. Ele não deve guardar tiles OSM, preparar regiões offline, antecipar níveis de zoom ou fazer varreduras de mapa. Sem internet, a lista e os dados públicos já disponíveis podem continuar legíveis, enquanto as ruas podem ficar indisponíveis. O service worker da PWA deve manter esse limite; não ampliar a interceptação para o domínio de tiles.

Ao abrir ruas com rede, o fornecedor recebe dados técnicos da conexão e a área visualizada. Isso é diferente de enviar um histórico de percursos. A localização pontual da pessoa deve permanecer somente na memória necessária à consulta, sem ser gravada no cache público, em favoritos, chaves de busca persistentes ou snapshots pessoais. A política e a implementação da localização pontual são tratadas pelo controlador próprio, sem iniciar o cronômetro ou o rastreamento de jornada.

Popups, nomes de postos, condições e endereços provenientes de dados externos devem ser montados com nós DOM e `textContent`. A capacidade do Leaflet de receber HTML não autoriza interpretar o texto importado como marcação executável.

### Nota Paraná: preço conhecido não é promessa de venda

A [página oficial e FAQ](https://www.notaparana.pr.gov.br/Pagina/Aplicativo-Menor-Preco) explicam que os dados são baseados em documentos fiscais e vendas anteriores. O estabelecimento não fica obrigado a praticar o mesmo valor, que não comprova menor preço do dia. Não anunciar preço em tempo real a partir dessa fonte.

A procedência do termo publicado pela CELEPAR foi identificada pelo link do aplicativo oficial no [Google Play](https://play.google.com/store/apps/details?id=br.gov.pr.celepar.sefa.mp&hl=pt-BR). O termo consultado restringe a finalidade a informação/uso próprio e exclui utilização comercial ou publicitária. O Radar destinado a empresas não deve pressupor que a possibilidade técnica de consultar o aplicativo conceda autorização de integrar seus dados.

Não foram verificados contrato comercial de API, credenciais, quotas aplicáveis, CORS ou SLA para uma integração SaaS. Isso não é uma afirmação de que nenhuma API exista: a autorização necessária não foi demonstrada. Não executar scraping, engenharia reversa ou contorno; não entrar em contato com o fornecedor automaticamente.

### Coordenadas ANP e GeoMaps

O cadastro ANP pode fornecer coordenadas declaradas em **SIRGAS2000 / EPSG:4674**, com informações de origem, data, validação e acurácia. O Radar preserva esses metadados e os valores recebidos. Não transforma uma declaração da empresa em posição fisicamente verificada.

O núcleo geométrico aceita coordenadas geográficas canônicas `EPSG:4326` e `EPSG:4674`. Para apresentação de EPSG:4674 em um mapa que utiliza latitude/longitude WGS84, os números originais são usados como aproximação explicitamente identificada. Não há transformação geodésica certificada, correção de época ou garantia de erro em metros. A acurácia declarada, quando fornecida, não se torna uma medição feita pelo Radar.

Sem coordenada, referência suportada ou par latitude/longitude válido, o posto permanece disponível na lista, mas não recebe marcador nem distância. O importador deve preservar a ausência com `null`; não usar centroide do município, posição de endereço semelhante ou média de outros postos. Referências numéricas do fornecedor precisam ser normalizadas para o identificador canônico antes do uso deste módulo.

A notícia GeoMaps de 30/12/2025 informa cobertura nacional superior a 80% naquele anúncio e atualização inicialmente quinzenal. Isso não mede a cobertura atual de Curitiba ou de qualquer posto individual. O visualizador retornou 403 no leitor durante a pesquisa inicial; não houve contorno. Não se validaram exportação autorizada, licença específica ou join CNPJ da camada. A [entrada oficial](https://www.gov.br/anp/pt-br/assuntos/exploracao-e-producao-de-oleo-e-gas/dados-tecnicos/geomapsanp) é referência para uma avaliação futura. A cobertura realmente medida nesta candidata deve ser consultada no relatório separado de Curitiba, sem extrapolação nacional.

## Contrato de `fuel-geo.js`

O módulo é puro: não consulta geolocalização, rede, Leaflet, DOM, relógio, storage ou perfis. Expõe `RodagemFuelGeo` no navegador e a mesma API por CommonJS nos testes.

| Operação | Contrato |
|---|---|
| `stationCoordinates(station)` | Retorna coordenadas suportadas com `srid`, `approximate:true` e aviso, ou `null`. |
| `distanceMeters(center, station)` | Haversine em esfera de raio médio **6.371.008,8 m**, ou `null` sem posição válida. É distância em linha reta. |
| `bounds(center, radiusKm)` | Bounding box com raio de zero a 50 km, intervalos explícitos de longitude, tratamento de polos e antimeridiano. Não representa um trajeto. |
| `withinRadius(stations, center, radiusKm)` | Filtra por distância esférica, ordena por distância/ID e retorna `{station,distanceMeters,distanceKind:'straight-line',approximate:true}`. |
| `cluster(stations, {zoom,maxMarkers})` | Agrupamento em grade determinístico, zoom 0–22, até 200 marcadores e no máximo 10.000 entradas. Reagrupa para caber, sem descartar postos conhecidos. |
| `compareRoutes(original, viaStation)` | Diferença entre totais fornecidos de rotas compatíveis; não calcula nem verifica uma rota externa. |
| `routingAdapter.route()` | Sempre recusa com `ROUTING_DISABLED`; fornecedor e integração externos estão desligados. |

Dados inválidos ou duplicados, arrays esparsos e listas excessivas falham explicitamente. Postos com posições desconhecidas são excluídos somente das operações que precisam da posição. As operações não modificam as entradas. A validação integral do catálogo, das fontes e das associações de observações pertence a `fuel-core.js`.

Um marcador de agrupamento tem `kind:'cluster'`, quantidade e `memberIds`, sem ser anunciado como posto ou ter um preço único inventado. Seu centro é uma posição visual do agregado. Marcadores individuais mantêm a posição original do posto. Nenhuma média de preços municipais ou de grupos é apresentada como preço específico por este módulo.

### Linha reta, via e desvio incremental

Haversine serve a proximidade aproximada. Não deve ser exibido como quilometragem de condução, ida e volta ou desvio efetivo para o cálculo de economia.

Um serviço de roteamento futuro precisa ter autorização e condições compatíveis, orçamento aprovado e política de dados conhecida. O operador de [routing.openstreetmap.de](https://routing.openstreetmap.de/about.html) informa que requisições de rotas são registradas; não transmitir trajetos pessoais a um servidor apenas por ele estar publicamente acessível.

`compareRoutes` exige `distanceMeters`, fornecedor (`provider`), perfil de roteamento (`profile`), veículo (`vehicleId`), contexto (`contextId`) e referência temporal UTC (`timeReference`) iguais entre os resultados. Distâncias e durações precisam ser finitas e não negativas. A função calcula `viaStation.distanceMeters − original.distanceMeters`; o total via posto não pode ser inferior ao total original nesse contrato. Duração adicional só é retornada quando ambos os resultados fornecem duração consistente. A função não prova autenticidade dos resultados; a interface deve conservar o aviso de resultados fornecidos não verificados.

Sem rotas compatíveis, a recomendação deve solicitar uma distância adicional efetiva conhecida ou ficar indisponível. O adaptador desativado não usa silenciosamente o demo OSRM, o Nominatim ou uma multiplicação da linha reta como substituto.

## Testes executados e critérios

`node qa/v330/geo-test.cjs` aprovou **16 grupos locais** com posições e identificadores sintéticos. A [evidência](../../qa/v330/geo-report.json) registra hashes e medidas. Cobertura:

- Referências geométricas conhecidas, simetria, distância zero e antípodas.
- Polos e posições equivalentes no antimeridiano, inclusive pesquisa com raio zero.
- Coordenadas ausentes, inválidas, não suportadas ou sem metadados, sem criação de posições.
- 288 destinos calculados por fórmula geodésica independente para conferir os limites de bounding boxes.
- Ordenação/filtro por raio, entradas esparsas/duplicadas, limites de listas e opções.
- Clusters determinísticos sem perda/duplicação, inclusive nas duas bordas do antimeridiano.
- Preservação de entradas congeladas, contexto de rotas e ausência de solicitações externas.
- Módulo inicializado e executado sem acesso a DOM, rede, storage, timers ou GPS.

Critério definido antes da execução: agrupar 10.000 posições sintéticas em até 200 marcadores, preservando todos os membros conhecidos, em até 1.000 ms nesse processo Node. A medida local foi de aproximadamente 101 ms; o valor exato de cada execução fica no JSON. É uma medição de execução, não um p95 de produção ou benchmark de Android. Critérios SQL e volume de dados são tratados nos testes do banco; renderização do mapa será validada no Chromium e fisicamente em etapa própria.

**Não executados por esta evidência:** GPS Android real, precisão das coordenadas de postos, bateria, navegação/roteamento externo, consulta à API Nota Paraná, importação GeoMaps, instalação PostGIS ou teste de carga de produção. Nenhum serviço pago, tarefa remota, migração ou acesso financeiro foi ativado. A liberação comercial permanece condicionada às homologações e autorizações documentadas.
