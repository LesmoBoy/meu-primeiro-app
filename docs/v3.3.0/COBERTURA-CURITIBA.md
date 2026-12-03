# Cobertura real medida — Curitiba e Região Metropolitana

Análise agregada de arquivos públicos capturados em **27/11/2026**; processamento offline em28/11. Não são dados sintéticos, transações financeiras de usuários ou execução em produção. Não houve download durante esta análise e nenhuma base individual é redistribuída. [Relatório completo](../../qa/v330/coverage-curitiba.json).

A cobertura representa somente o cadastro e os dois arquivos consultados. A data de captura da fonte, a análise e a data efetiva da observação são distintas; este documento não representa situação atual garantida no posto.

| Medida | Curitiba | RMC —29 municípios |
|---|---:|---:|
| Postos cadastrados no recorte | 351 | 647 |
| Pares de coordenadas com SRID compatível | 347 | 631 |
| Sem coordenadas utilizáveis | 4 | 16 |
| Postos com alguma observação de preço associada | 64 | 107 |
| Postos sem preço conhecido nesses arquivos | 287 | 540 |
| Cobertura de postos com preço no recorte | 18,23% | 16,54% |
| Observações associadas | 522 | 953 |
| Intervalo efetivo observado | 2026-10-26 a 2026-11-18 | 2026-10-26 a 2026-11-19 |
| Observações em até7 dias da captura | 0 | 0 |

**Coordenada presente não significa posição validada:** todos os347 pares de Curitiba e631 da RMC são declarados EPSG:4674/SIRGAS2000 e trazem o rótulo ANP “Posição Geográfica não validada”. Não houve levantamento físico, transformação exata para WGS84 ou inferência de acurácia. Todos os postos com preço no recorte também possuem coordenadas estruturais compatíveis; isso não comprova sua precisão em campo.

## Método e origem

A API de cadastro PR continha 2939 registros. Os dois CSVs tinham 69417 linhas de preços; 959 estavam no recorte RMC, 953 se associaram ao cadastro e 6 ficaram sem correspondência exata. Essas seis linhas não foram ligadas por semelhança nem convertidas em média municipal ou novo posto. Não houve duplicação de preço no recorte analisado.

O vínculo exige CNPJ normalizado e município/UF correspondentes. A lista de29 municípios segue a [AMEP](https://www.amep.pr.gov.br/Pagina/Sobre-RM-de-Curitiba), cuja página foi consultada. A normalização do nome municipal serve apenas ao filtro; não é geocodificação nem identificação aproximada de estabelecimentos.

As contagens de postos por combustível abaixo não devem ser somadas: um mesmo estabelecimento pode ter várias observações e combustíveis. Uma revenda sem um combustível específico não recebe preço inventado de outro produto.

## Combustíveis em Curitiba

| Combustível | Unidade | Postos com preço | Observações | Última data efetiva |
|---|---|---:|---:|---|
| Diesel S10 | L | 36 | 80 | 2026-11-18 |
| Diesel S500 | L | 6 | 14 | 2026-11-18 |
| Etanol | L | 57 | 156 | 2026-11-18 |
| Gasolina aditivada | L | 42 | 95 | 2026-11-18 |
| Gasolina comum | L | 64 | 175 | 2026-11-18 |
| GNV | m³ | 2 | 2 | 2026-11-11 |

## Municípios da RMC

| Município | Cadastro | Com coordenadas declaradas | Com algum preço | Sem preço no recorte |
|---|---:|---:|---:|---:|
| Curitiba | 351 | 347 | 64 | 287 |
| Adrianópolis | 2 | 1 | 0 | 2 |
| Agudos do Sul | 3 | 3 | 0 | 3 |
| Almirante Tamandaré | 8 | 8 | 0 | 8 |
| Araucária | 17 | 17 | 9 | 8 |
| Balsa Nova | 6 | 6 | 0 | 6 |
| Bocaiúva do Sul | 3 | 3 | 0 | 3 |
| Campina Grande do Sul | 15 | 15 | 0 | 15 |
| Campo do Tenente | 4 | 4 | 0 | 4 |
| Campo Largo | 25 | 25 | 8 | 17 |
| Campo Magro | 1 | 1 | 0 | 1 |
| Cerro Azul | 3 | 2 | 0 | 3 |
| Colombo | 40 | 40 | 13 | 27 |
| Contenda | 3 | 3 | 0 | 3 |
| Doutor Ulysses | 1 | 0 | 0 | 1 |
| Fazenda Rio Grande | 27 | 27 | 0 | 27 |
| Itaperuçu | 3 | 2 | 0 | 3 |
| Lapa | 10 | 10 | 0 | 10 |
| Mandirituba | 5 | 5 | 0 | 5 |
| Piên | 4 | 3 | 0 | 4 |
| Pinhais | 21 | 21 | 0 | 21 |
| Piraquara | 3 | 3 | 0 | 3 |
| Quatro Barras | 5 | 4 | 0 | 5 |
| Rio Branco do Sul | 5 | 5 | 0 | 5 |
| Rio Negro | 9 | 7 | 0 | 9 |
| São José dos Pinhais | 59 | 59 | 13 | 46 |
| Quitandinha | 4 | 4 | 0 | 4 |
| Tijucas do Sul | 8 | 4 | 0 | 8 |
| Tunas do Paraná | 2 | 2 | 0 | 2 |

## Reprodutibilidade e limites

Os três arquivos de entrada ficam fora do repositório e têm URL, tamanho, data e SHA-256 registrados no JSON. O script `qa/v330/coverage-research.py` confere esses hashes, normaliza/associa os dados e emite somente agregados. Ele não consulta rede nem gera um catálogo para servir no app.

Critérios de desempenho definidos antes da execução: até10 segundos e128MiB de RSS no runner Linux. Resultado desta execução: 0.477s e77.08MiB; aprovado para esse recorte. Isso não é SLA ou benchmark nacional.

O conteúdo dos recursos oficiais pode mudar no mesmo endereço. A página consultada em28/11 já indicava atualização em27/11; a cobertura acima permanece vinculada aos arquivos efetivamente capturados, sem presumir que eles sejam a versão mais nova existente. Uma nova captura só deverá ocorrer sob política de acesso e autorização adequadas.

**Decisão:** a baixa cobertura de preços e a idade das observações exigem rótulos de fonte/data/indisponibilidade. A candidata usa fixtures sintéticas e mantém ANP real desativada até esclarecer a licença comercial. Não há cobertura nacional, “preço em tempo real”, garantia de preço no caixa, homologação externa ou teste físico aprovado por esta pesquisa.
