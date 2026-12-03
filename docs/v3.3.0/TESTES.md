# Testes do Radar de Combustível — candidata 3.3.0

Este documento distingue testes executados de casos preparados. Todos os valores financeiros, postos, contas e coordenadas do novo runner de navegador são **sintéticos**. Uma fonte marcada como sintética não representa preço real de Curitiba ou pesquisa da ANP.

## Base de referência e testes anteriores

A base de desenvolvimento é `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, cuja árvore de runtime e SQL corresponde ao commit validado `bd8f927eede3f03df396d8d23f541fb8cd309692`, CI `45930835327`. A integridade inicial foi registrada em `qa/v330/base-integrity.json`.

Antes da integração dos módulos do Radar, a validação local repetiu:

| Execução | Estado realmente observado | Evidência |
|---|---|---|
| Trinta suítes Node/DOM da v3.2.3 | Aprovadas | `qa/v330/baseline/node.log` |
| PostgreSQL pessoal e empresarial | Dois comandos concluídos com saída zero | `qa/v330/baseline/postgres-personal.log`, `postgres-enterprise.log` |
| Cadeia das cinco migrações anteriores | Saída zero em worktree isolado da v3.2.3 | `qa/v330/baseline/migrations-report.json` |
| Corridas PostgreSQL e comparação de tamanho JSONB | Dois comandos concluídos com saída zero | `qa/v330/baseline/races-report.json`, `budget-postgres-report.json` |
| Auth/REST HTTP local real da v3.2.3 | Saída zero, contas sintéticas | `qa/v330/baseline/auth-http-report.json` |

O resumo `qa/v330/baseline/backend-summary.json` contém os comandos, duração, hashes dos logs e limites da execução. Contagens de marcadores de saída não devem ser tratadas como número de cenários únicos. Os 96 fluxos Chromium anteriores foram repetidos e aprovados no CI da candidata, conforme RESULTADOS.md; a evidência histórica da referência permanece independente.

## UI e localização executadas localmente

`node qa/v330/ui-test.mjs`: **31/32 grupos aprovados** usando os módulos reais e DOM, consulta e aparelho simulados. A cobertura inclui fonte/data, preço ausente ou ambíguo, compatibilidade de unidades, cancelamento por contexto, resultados antigos, invalidação de recomendações após editar parâmetros, manutenção informada explicitamente, cache expirado versus falha de atualização, cache não gravado, subset offline, horário comunitário local, retorno por deep link e proibição de navegação para dados sintéticos. O relatório contém os hashes das fontes executadas. A revisão final acrescentou regressões do comparador gasolina/etanol: troca de posto, edição de ambos os consumos e mudança de consulta, filtros ou perfil invalidam a conclusão anterior.

`node qa/v330/location-test.mjs`: **15/15 grupos aprovados**, com geolocalização e permissões simuladas. Nenhum teste mediu GPS, bateria, precisão real ou segundo plano no Android. A origem desses resultados é distinta da renderização Chromium descrita abaixo. As duas regressões finais garantem que um erro tardio de uma solicitação cancelada não revoga uma posição posterior válida e que um callback após descarte não produz esse efeito.

`node qa/v330/handoff-community-test.mjs`: **27/27 grupos aprovados** em DOM e fronteiras públicas de Auth simulados, com módulos reais. A regressão final confirma que um evento genérico de alteração não afirma que um abastecimento apenas preenchido foi salvo. As verificações preservam os dados sintéticos anteriores, exigem confirmação do preço efetivamente pago e deixam a gravação exclusivamente com o formulário financeiro habitual. Não comprovam Google externo, Supabase hospedado ou moderação em produção.

## Novo runner de navegador

Comando executado no CI:

```sh
node qa/v330/browser-radar.cjs
```

**Execução comprovada:** 39/39 cenários aprovados no CI47071307384, commit `cd3db6be1ca4221055aba03853fb8b090836ba93`. As capturas desse mesmo ciclo foram inspecionadas visualmente; RESULTADOS.md registra o fechamento. A sintaxe isoladamente nunca foi considerada aprovação. O script exige o ambiente CI e recusa `APP_URL`, para operar somente no checkout e em armazenamento isolado.

O runner usa Chromium, Leaflet, cliente, cache, normalizadores, geografia e motor de economia reais do repositório. O catálogo é servido por um HTTP local próprio, permitindo respostas válidas, vazias, inválidas, HTTP500, HTTP429 e respostas retidas para testes de cancelamento. Somente a API do aparelho de localização/permissões e a fronteira pública de sessão são simuladas; nenhuma autorização Google externa é iniciada.

As solicitações de tiles são interceptadas e recebem uma imagem sintética. Não há download de mapas reais, teste de SLA cartográfico ou declaração de mapa offline. As saídas externas inesperadas são bloqueadas e registradas como falha.

### Trinta e nove cenários executados

| Grupo | Comportamentos verificados |
|---|---|
| Feature flag e isolamento | Flag desativada não monta navegação/painel, não consulta catálogo nem localização e não cria cache; registros financeiros permanecem intactos. |
| Pesquisa manual e cobertura | Município/região/endereço sem geocodificador; resultado vazio não bloqueia páginas financeiras; postos sem preço e sem coordenadas continuam explícitos na lista. |
| Destinos sintéticos | Um posto fictício de homologação não oferece navegação externa para um destino real; lista e mapa de teste continuam disponíveis. |
| Precisão e procedência | Preços com três e seis casas; GNV em m³ sem conversão para litros; data efetiva da observação separada da importação; preço antigo sinalizado; nomes e endereços com marcação renderizados como texto. |
| Mapa e consultas limitadas | Tiles somente ao abrir mapa; Leaflet real; paginação de 65 postos em páginas de até 50; ordenação determinística por preço/atualidade; resultados sem preço mantidos. |
| Localização pontual | Ação explícita pede uma única posição econômica, sem watch; raio/distância identificados como linha reta; permissão negada mantém busca manual; cancelamento/resposta atrasada não alteram estado; revogação para perguntar limpa localização. |
| Lifecycle e contextos | Fechar Radar, trocar conta, invalidar perfil ou ir para empresa cancela contexto anterior e não grava dados no perfil errado. Posição pessoal precisa não é persistida no cache público. |
| Falhas e offline | HTTP500, HTTP429 sem repetição automática, associação inválida posto/preço e offline conservam a última cópia pública válida; cópia envelhecida continua identificada como tal. |
| Cache separado | Catálogo público não entra no snapshot pessoal de 5MiB; não inclui UID/e-mail de conta; service worker contém código, mas não tiles, respostas de catálogo ou REST. |
| Economia | Dados essenciais ausentes ou distância apenas em linha reta não produzem recomendação; economia positiva, negativa e zero são distintas; menor preço por litro pode perder após custo do desvio; gasolina/etanol exige consumo real de ambos. |
| Abastecimento | Escolher posto só transfere contexto; cancelar preserva rascunho; preço efetivamente pago e quantidade exigem confirmação; somente o formulário financeiro normal salva e o mesmo hodômetro não duplica despesa. |
| Comunidade | Compartilhamento continua desativado e nenhuma RPC autenticada/financeira é iniciada automaticamente. Autorização/moderação/abuso são responsabilidade dos testes backend específicos. |
| Interface e desempenho | Larguras 320/390/1280, labels, foco por teclado, ausência de erros de execução e orçamento de renderização com 200 postos sintéticos. |

Os nomes exatos dos casos aprovados e hashes executados constam de qa/v330/browser-report.json; nenhum resultado foi preenchido antes da execução.

## Critérios de desempenho definidos antes da execução

- Resposta pública limitada ao orçamento de 1MiB e no máximo 200 postos no catálogo local de teste; lista renderizada com até 50 resultados por página.
- Mapa limitado pelo agrupamento existente, sem carregar a base nacional ou fazer prefetch de tiles.
- Para o percurso **HTTP sintético local → cliente → renderização Chromium**, cinco consultas a uma resposta de 200 postos devem ter p95 de até **2.500ms**, incluindo interação de pesquisa e atualização da lista. O número reduzido de amostras é declarado: esse p95 é uma guarda de regressão no CI, não um benchmark de internet ou de toda a frota.
- Falhas/latência deliberadamente injetadas, carregamento inicial do navegador e serviços externos não participam desse orçamento. Não se altera o critério depois de observar um resultado.
- Queries PostgreSQL com volume representativo, plano de execução e limites do servidor são registrados separadamente pelo backend; a guarda do navegador não os substitui.

## Artefatos previstos

- `qa/v330/browser-report.json`: cenários realmente executados, erros, classificação, versão do Chromium, tempos e hashes das fontes disponíveis.
- `qa/v330/radar-mobile.png` e `radar-desktop.png`: capturas de dados sintéticos, somente depois da execução.
- `qa/v330/radar-failure.png`: captura de falha, quando houver.

O workflow deve executar também todas as suítes anteriores, os testes novos de unidade/integração, importação, SQL e HTTP autenticado. A aprovação final deve apontar o SHA e a execução CI correspondentes, distinguindo mudanças posteriores apenas de documentação.

## Cenários que continuam exigindo homologação própria

Não são comprovados por este runner: geolocalização física/precisão/bateria no Android, conta Google externa, sessão hospedada, disponibilidade da ANP, licença comercial do dataset, API privada do Nota Paraná, serviço autorizado de roteamento, moderação humana, custos de produção e desempenho em rede/aparelhos reais. Nenhum teste físico ou de produção é declarado aprovado aqui. A produção e as migrações anteriores permanecem fora desta autorização.
