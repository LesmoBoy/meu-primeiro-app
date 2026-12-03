# Interface e localização pontual — Radar 3.3.0

Estado: implementação atrás de feature flag, com dados sintéticos de homologação; sem publicação, ativação de fontes comerciais, Google externo ou execução física Android nesta etapa. Os nomes e a identidade visual existentes foram preservados.

## Entrada e navegação

Com `RodagemFuelConfig.enabled:false`, não há painel, atalho, navegação, consulta, cache ou solicitação de localização iniciada pela interface do Radar. O restante da aplicação mantém seu comportamento. Com a flag de homologação ativa, `fuel-ui.js` registra o painel `#radar`, um botão na navegação existente e um atalho em Meu veículo, reutilizando os componentes, as cores e o Leaflet 1.9.4 já incluídos no aplicativo. O hash `#radar` é restaurado quando essa flag está ativa.

O módulo oferece lista e mapa, busca por município/UF e texto do catálogo, combustível, raio, ordenação e paginação. Alterar filtros invalida os resultados anteriores e exige uma nova pesquisa explícita; não há autocomplete externo ou geocodificação Nominatim. A ordenação por economia é local aos cálculos confirmados nesta página, sem declarar como melhor um posto cujos parâmetros ainda estejam ausentes.

## Fonte, preço e cobertura

Preços preservam de três até seis casas decimais e distinguem L de m³. Cada observação mostra fonte e data efetiva. O horário de importação/cache nunca é apresentado como coleta. Para relatos comunitários com instante conhecido, a interface usa o horário local do aparelho, evitando apresentar o dia UTC como se fosse o dia local; uma pesquisa ANP com apenas data continua sem horário inventado.

Preço antigo, ausência de preço, ausência de coordenadas e divergência entre observações têm mensagens textuais, além do estilo visual. Preços oficiais e comunitários permanecem identificados separadamente. A prioridade e a resolução de conflitos pertencem ao núcleo documentado em CALCULOS.md: observação validada, prioridade oficial e nenhum preço escolhido arbitrariamente entre valores divergentes na mesma data.

Uma base ou fonte sintética aciona um aviso destacado de homologação. Estabelecimentos fictícios não oferecem navegação externa para um destino real. Para um catálogo real autorizado, a ação externa preparada é um link explícito para o destino público do posto, sem inserir a posição pessoal como origem. Coordenadas declaradas da fonte permanecem aproximadas e não são uma garantia de precisão física.

## Mapa

O mapa usa Leaflet existente e agrupamento determinístico de marcadores. Os rótulos e popups são montados com DOM e `textContent`, sem interpretar nomes, endereços ou preços externos como HTML. Agrupamentos identificam contagens de postos; não inventam um estabelecimento na coordenada do grupo.

Tiles OpenStreetMap só são solicitados ao abrir a visualização de mapa com rede, com atribuição visível. Não existe download de regiões, prefetch ou cache offline próprio de mapas. A lista e os dados públicos em cache podem continuar disponíveis quando as ruas não respondem. Não se promete SLA de terceiros.

## Localização e lifecycle

`fuel-location.js` fornece um controlador de solicitação pontual. Criá-lo não consulta posição. Somente o botão Usar minha localização inicia `getCurrentPosition`, em modo econômico, prazo padrão de 15 segundos, sem `watchPosition`. A busca manual continua disponível quando a permissão é negada ou a posição é imprecisa.

O controlador limita também uma consulta de permissão travada, valida latitude, longitude, precisão, idade e horário, e ignora retornos de tentativas canceladas. Retirar uma permissão concedida para perguntar ou bloquear cancela a tentativa e limpa a posição da interface. Fechar o módulo descarta a posição e desliga seu observador de permissão. Trocas de perfil, conta ou contexto empresarial invalidam consultas e resultados antigos.

Nada inicia jornada, cronômetro ou rastreamento, altera a preferência GPS existente ou acrescenta pontos a um percurso. A posição pessoal fica somente em memória. O cliente público arredonda a posição enviada ao servidor e não a inclui no cache. As distâncias mostradas são explicitamente em linha reta; não são quilômetros conduzidos nem desvio incremental de uma rota.

## Economia estimada

Não há consumo padrão escolhido pela categoria do veículo. O usuário informa o consumo medido para o combustível e confirma esse contexto. O histórico legado de tanques não identifica cada combustível e, por isso, não produz automaticamente duas médias para flex. O comparador gasolina/etanol exige ambos os consumos reais, sem regra fixa de 70%.

A quantidade, o preço de referência e a distância adicional efetiva por via são explícitos. O campo de distância não é preenchido por Haversine. Manutenção/desgaste fica vazio até ser informado; digitar zero conscientemente exclui esse custo. Um custo operacional informado substitui a manutenção, e a indicação de combustível já incluído impede sua dupla contagem. A interface apresenta economia bruta, financeira direta e operacional separadamente. Alterar parâmetros invalida imediatamente a recomendação anterior até recalcular.

O cálculo é uma estimativa condicionada às entradas. Não verifica uma rota externa, condições comerciais no caixa ou disponibilidade do produto e não garante economia.

## Registro de abastecimento e comunidade

Escolher um posto chama somente `RodagemFuelRefuel.prefill`, mantendo o contexto em memória. O formulário financeiro existente exige preço efetivamente pago, quantidade, data, hodômetro e tanque sob confirmação do usuário. Abrir detalhes, consultar preço, abrir mapa ou solicitar navegação não salva uma despesa. O handoff de GNV fica bloqueado no formulário que mede litros; não há conversão implícita de m³.

Contribuições permanecem desativadas. O formulário preparado só aparece na homologação que também ativar a flag comunitária, exige novo consentimento e envia os campos limitados do preço por cliente próprio. O servidor mantém autenticação, autorização, frequência, moderação e UID interno protegido. Alterar posto ou contexto limpa o rascunho comunitário; uma resposta antiga não confirma envio em outro contexto. Um relato não apaga nem recebe rótulo de observação oficial.

## Cache, falhas e acessibilidade

Carregamento, indisponibilidade, pausa por rate limit, falta de localização e ausência de resultados têm estado explícito. Uma falha de atualização não é confundida com expiração do cache. Se a página não puder ser guardada, a mensagem preserva a última cópia válida e não afirma que a página atual esteja preparada para offline. Um cache remoto parcial é apresentado como última página pública, sem promessa de cobertura completa da cidade.

Os controles têm labels, regiões de status, botões de cancelamento e estados ocupados; textos não dependem apenas de cor. CSS é limitado ao Radar e à navegação habilitada. Larguras de celular/desktop, foco, overflow e renderização real permanecem vinculados ao runner Chromium do CI, sem aprovação por simulação DOM.

## Evidências e limites

- `node qa/v330/ui-test.mjs`: 32 grupos aprovados em DOM simulado, incluindo preservação financeira e as bordas descritas.
- `node qa/v330/location-test.mjs`: 15 grupos aprovados com APIs de aparelho simuladas.
- `node qa/v330/browser-radar.cjs`: 39 cenários de renderização/interação aprovados no Chromium do CI47071307384; execução e capturas finais identificadas em RESULTADOS.md.

Os relatórios são `qa/v330/ui-report.json`, `location-report.json` e `browser-report.json`, gerado pela execução Chromium real. Não há declaração de validação física do GPS, consumo de bateria, Google OIDC externo, fonte comercial liberada ou prontidão comercial.
