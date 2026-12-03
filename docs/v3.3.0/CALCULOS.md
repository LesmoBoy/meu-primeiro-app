# Preços, compatibilidade e abastecimento inteligente — candidata v3.3.0

Este módulo calcula estimativas independentes. Não grava despesas, não altera abastecimentos anteriores, não divide jornadas e não modifica os cálculos financeiros auditados na v3.2.3. Preços observados não são promessa do valor que será cobrado.

## Representação exata

O preço público utiliza `priceMicros`, inteiro em milionésimos de real por unidade:

| Valor da fonte | Representação | Significado |
|---|---:|---|
| R$ 5,799/L | `5799000` | Três casas originais preservadas |
| R$ 5,799001/L | `5799001` | Seis casas preservadas |
| R$ 0,000001/L | `1` | Menor valor representável |

Não se converte R$ 5,799 para 580 centavos antes da multiplicação. O parser aceita separador decimal vírgula ou ponto, sem separador de milhar, notação exponencial ou número binário recebido como preço de entrada. Valores que exigiriam mais de seis casas são rejeitados, sem truncamento silencioso. O limite estrutural do contrato é R$ 1.000,000000 por unidade; ele não afirma que esse preço seja plausível. Limites de plausibilidade e moderação pertencem ao servidor e à fonte.

Quantidade, consumo, distância e custos do motor são strings decimais de até seis casas. As operações utilizam frações de inteiros `BigInt`, reduzidas durante as somas, multiplicações e divisões. Não há arredondamento intermediário do combustível adicional ou da economia líquida. `BigInt` permanece interno; a API retorna números seguros em centavos, booleanos e textos serializáveis em JSON.

O arredondamento final de cada valor monetário exibido é **metade para longe de zero**, simétrico: R$ 0,005 torna-se R$ 0,01 e R$ -0,005 torna-se R$ -0,01. Somar componentes já arredondados na interface pode diferir em um centavo do resultado exato; a economia líquida é sempre calculada pela fração completa, não pela soma dos centavos mostrados.

Exemplo de regressão: economia bruta R$ 0,01, combustível adicional R$ 0,004 e manutenção R$ 0,004 deixam R$ 0,002; o resultado final é R$ 0,00, embora os dois componentes apareçam individualmente como R$ 0,00. Resultado líquido abaixo de um centavo é classificado como neutro e não recomenda um deslocamento por esse valor residual.

## Unidades e compatibilidade do veículo

IDs canônicos: `gasolina-comum`, `gasolina-aditivada`, `etanol`, `diesel-s10`, `diesel-s500` e `gnv`. Os cinco primeiros usam `L`; GNV usa `M3`. Não se compara preço por litro com preço por metro cúbico nem se calcula GNV com consumo em km/L.

`RodagemFuelCore.compatibility(profile)` reutiliza a opção de combustível do veículo. Gasolina permite comum/aditivada; etanol permite etanol; Flex permite gasolina/etanol; Diesel permite S10/S500; GNV usa m³. Bicicletas, elétricos, híbrido ou combustível desconhecido não recebem um combustível presumido ou consumo padrão. Um híbrido exige especificar a energia combustível compatível antes de uma recomendação.

Os abastecimentos legados não possuem um campo que identifique o combustível de cada registro. Um ciclo de litros do perfil Flex/alternado **não comprova** o consumo específico de gasolina ou etanol. O comparador precisa de medições separadas de cada combustível, informadas e confirmadas pelo usuário; não deriva essa informação de um histórico misto.

O motor não altera a unidade nem os limites do formulário de abastecimento existente. Consultar e estimar GNV é possível com m³ e km/m³ corretos; isso não transforma o formulário legado de litros em registro de GNV. O fluxo de integração deve sinalizar esse limite e nunca converter ou salvar m³ como litros.

## Distância adicional efetiva

O parâmetro `additionalDistanceKm` representa o **deslocamento adicional total**, incluindo a volta quando aplicável. Só são aceitos os tipos:

- `additional-road`: valor efetivo informado explicitamente pelo usuário;
- `route-incremental`: diferença entre rota original e rota passando pelo posto, proveniente de resultados de roteamento compatíveis.

`straight-line`, Haversine, distância até o posto e distância total de uma rota não substituem esse parâmetro. O tipo declarado não comprova que um serviço externo tenha sido consultado. O adaptador de roteamento continua desativado até existir fornecedor autorizado e homologação; o Radar não promete desvio real com base apenas no mapa ou na linha reta.

## Fórmulas e composição dos custos

Sejam `P_ref` o preço de referência informado, `P_posto` o preço candidato, `Q` a quantidade pretendida, `D` a distância adicional efetiva e `C` o consumo real em km/unidade:

```text
Economia bruta = (P_ref − P_posto) × Q
Combustível adicional = (D ÷ C) × P_deslocamento
Economia financeira direta = economia bruta − combustível adicional − outros custos
Economia operacional estimada = economia bruta − custo adicional operacional
```

Por padrão, `P_deslocamento` é o próprio preço de referência informado. É uma hipótese explícita do cálculo de deslocamento, não a alegação de custo histórico do combustível no tanque. O usuário pode fornecer `travelFuelPriceMicros` para substituir essa hipótese. O motor retorna a hipótese em `assumptions`.

São admitidos dois modelos mutuamente exclusivos:

1. **Manutenção/desgaste por km:** combustível adicional + `D × maintenancePerKm` + outros custos + tempo monetizado, se informado.
2. **Custo operacional por km:** é obrigatório dizer se `operatingCostPerKm` já inclui combustível. Se incluir, o cálculo operacional usa `D × operatingCostPerKm` e não soma combustível novamente. Se não incluir, soma o combustível adicional uma vez. Não se adiciona também manutenção separada, pois isso tornaria sua composição ambígua.

Por isso, informar simultaneamente manutenção e custo operacional torna a estimativa indisponível, em vez de somá-los por suposição. Informar zero é diferente de omitir: `maintenancePerKm: "0"` é uma estimativa explícita do usuário; ausência de ambos os custos por km impede uma recomendação operacional completa.

Outros custos são usados quando informados. Na ausência deles, o motor declara que nenhum custo adicional foi informado; não inventa pedágio ou estacionamento. Se houver tempo adicional sem valor da hora, mostra o tempo sem convertê-lo em dinheiro. Com `additionalTimeMinutes` e `timeValuePerHour` explícitos, o custo de tempo é `minutos ÷ 60 × valor por hora`, incluído somente na economia operacional. Economia financeira direta não subtrai desgaste ou valor do tempo, que não são automaticamente desembolsos adicionais naquele abastecimento.

O consumo positivo continua obrigatório, inclusive no modelo de custo operacional completo, para que a métrica financeira direta permaneça definida. Consumo ausente, zero, negativo, inválido ou de unidade incompatível produz indisponibilidade; não há média por categoria, modelo ou ano do veículo.

## Exemplos sintéticos verificados

| Cenário | Parâmetros principais | Resultado |
|---|---|---|
| Posto compensa | Referência 6,000; candidato 5,799; 20 L; 2 km extras; 10 km/L; manutenção 0,10/km | Bruta R$ 4,02; combustível R$ 1,20; manutenção R$ 0,20; direta R$ 2,82; operacional R$ 2,62 |
| Menor preço perde | Candidato 5,790 e mesmos parâmetros, mas 10 km extras | Bruta R$ 4,20; operacional **R$ -2,80** |
| Preço maior, sem desvio | Candidato 5,900; 20 L; 0 km extras | Operacional R$ 2,00; melhor que o posto de 5,790 do exemplo anterior |
| Empate | Referência 6,000; candidato 5,800; 10 L; 2 km extras; 10 km/L; manutenção 0,40/km | Economia bruta e custo adicional R$ 2,00; líquido R$ 0,00 |
| Operacional já inclui combustível | Primeiro exemplo, custo operacional 1,00/km, sem manutenção separada | Custo operacional total R$ 2,00; líquido R$ 2,02, sem somar combustível duas vezes |

Não se salva uma despesa ao visualizar os exemplos, calcular, ordenar postos ou abrir navegação externa. O registro financeiro depende da confirmação do preço efetivamente pago, quantidade, hodômetro e demais campos no fluxo normal do aplicativo.

## Comparador gasolina × etanol

`compareGasolineEthanol()` compara:

```text
Custo gasolina por km = preço gasolina ÷ consumo real gasolina
Custo etanol por km = preço etanol ÷ consumo real etanol
```

Não usa uma regra fixa de 70%. Preço etanol abaixo de 70% da gasolina ainda pode perder se o consumo real do veículo for proporcionalmente pior. O retorno mostra custo em centavos por 100 km para cada combustível, economia por 100 km e o preferido (`gasoline`, `ethanol` ou `equal`). A escolha considera os valores racionais exatos; os números exibidos são arredondados ao final. Diferenças de qualidade, disponibilidade, partida, manutenção ou condições do veículo não são presumidas.

Exemplo sintético: gasolina 5,799 a 10 km/L e etanol 4,099 a 8 km/L resultam em R$ 57,99 e R$ 51,24 por 100 km, respectivamente; diferença exata arredondada R$ 6,75. Os consumos foram declarados para esse exemplo, não estimados por categoria.

## API implementada

```js
const estimate = RodagemFuelEconomy.recommend({
  fuel: 'gasolina-comum', unit: 'L',
  referencePriceMicros: 6000000, candidatePriceMicros: 5799000,
  quantity: '20', consumptionKmPerUnit: '10',
  additionalDistanceKm: '2', distanceKind: 'additional-road',
  maintenancePerKm: '0.10', additionalCosts: '0'
});
// estimate.operationalSavingsCents === 262
```

Entradas opcionais: `compatibleFuels`, `travelFuelPriceMicros`, `operatingCostPerKm` com `operatingCostIncludesFuel`, `additionalTimeMinutes` e `timeValuePerHour`. O retorno contém `available`, `reasons`, `message`, os três resultados em centavos, `recommended`, `classification`, componentes dos custos, hipóteses e critério de arredondamento. Falhas retornam indisponibilidade com código público, sem transformar dados ausentes em zero silencioso.

Limites de processamento: quantidade até 1.000.000 unidades, consumo até 10.000 km/unidade, distância adicional até 100.000 km, custo por km até R$ 1.000.000 e outros custos até R$ 1.000.000.000. São guardas técnicas amplas, não valores recomendados. Resultados fora do intervalo de inteiros seguros são recusados. Os campos decimais não aceitam mais de seis casas ou expoentes.

## Validação e seleção de observações

`fuel-core.js` valida fontes, identificadores, datas, limites, unidades, coordenadas e referências exatas de cada observação ao posto. Mantém `officialId` e CNPJ estrutural normalizado de 14 caracteres, inclusive formato alfanumérico; isso não equivale a validar inscrição ou situação fiscal. Coordenadas ausentes continuam nulas; coordenadas presentes exigem origem e SRID suportado. EPSG:4674 continua identificado como SIRGAS2000 declarado, sem fingir transformação geodésica exata ou precisão verificada.

Datas de observação e importação são distintas. ANP com data sem horário recebe precisão de dia; observação comunitária sem horário efetivo não é anunciada como recente de até 24h. `freshnessHours` é configurável por fonte e não comprova confiabilidade. Observações pendentes, sinalizadas ou futuras não são elegíveis. A fonte oficial validada mais recente tem precedência, ainda que desatualizada; relatos comunitários permanecem identificados em alternativas e não apagam a pesquisa oficial. Comunidade só entra na seleção quando explicitamente habilitada pelo chamador e pelos controles de ativação.

Empate de data/horário e classe de fonte com preços diferentes torna o preço selecionado indisponível como `ambiguous-price`; não escolhe o menor número. As alternativas ficam disponíveis para explicar a divergência. Nenhuma seleção transforma média municipal em preço individual de um estabelecimento.

O contrato preserva marcação sintética e permissão de redistribuição. Flags ausentes não viram permissão. Esses metadados não substituem verificação documental de licença; a integração real da fonte permanece condicionada ao tratamento de licenças e às flags do cliente e servidor.

## Evidências e limites

```sh
node qa/v330/core-test.cjs
node qa/v330/economy-test.cjs
```

Resultados locais: **26 grupos do núcleo** e **25 grupos do motor**, com **10.000 casos determinísticos de invariantes**. Relatórios: `qa/v330/core-report.json` e `qa/v330/economy-report.json`, incluindo hashes das fontes. Cobrem precisão, limites, datas, fontes divergentes, associação errada, duplicações, coordenadas, licenças, unidades, custos positivos/negativos/nulos, entrada ausente/inválida, metade de centavo, combustível contado uma vez, consumo separado Flex, pureza e segurança de entradas.

São testes puros JavaScript com dados sintéticos, sem consulta de preços reais, cadastro de veículos real, rede, banco, GPS físico ou autenticação externa. Não provam precisão de consumo, preço pago ou desvio de uma viagem real e não liberam o aplicativo para produção comercial. As regressões dos cálculos financeiros anteriores permanecem responsabilidade das suítes existentes, executadas separadamente na integração.
