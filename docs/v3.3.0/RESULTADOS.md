# Resultados e evidências — candidata 3.3.0

Consolidado em 03/12/2026, horário de Brasília. **CI final completo aprovado, incluindo as capturas reposicionadas.** Não significa homologação física, externa ou comercial.

## Árvore realmente testada

Base `acaa49dbf5577b5555bfd51cf63306dcdb075b18`; runtime de referência `bd8f927eede3f03df396d8d23f541fb8cd309692`, CI 45930835327. A branch isolada `codex/radar-combustivel-v3.3.0` está no [PR 2 em rascunho](https://github.com/LesmoBoy/meu-primeiro-app/pull/2), com a v3.2.3 como base de revisão, sem merge/publicação.

Commit completo aprovado: `cd3db6be1ca4221055aba03853fb8b090836ba93`; [CI 47071307384](https://github.com/LesmoBoy/meu-primeiro-app/actions/runs/47071307384), três jobs aprovados. A correção final inseriu o Radar antes do rodapé e acrescentou sua regressão DOM/Chromium. Os 54 arquivos de runtime e o SQL da entrega são idênticos à árvore executada neste CI. Relatórios e capturas finais são do SHA acima.

SQL Radar e sexta migração idênticos: SHA256 `ce188e1e39eb8692aa0cf0df10755e18ce8163803c0620bf36ecbe1253ff5526`. O manifesto `qa/v330/release-inventory.json` e o consolidado `qa/v330/ci-final-summary.json` identificam fontes/evidências. Commit posterior apenas de documentação/evidências não é nova execução presumida: seus hashes de runtime/SQL devem continuar iguais ao commit testado.

## Resultados por classificação

Os caminhos de relatório abaixo são relativos a `qa/v330/`.

| Camada | Resultado aprovado | Evidência e limites |
|---|---|---|
| Node/DOM anteriores | 30 suítes preservadas | `local-summary.json`; simulações conforme cada runner |
| Núcleo de preços/dados | 26 grupos | `core-report.json`; precisão, unidades, associações, conflitos e payload sintéticos |
| Economia | 25 grupos e 10.000 invariantes | `economy-report.json`; racional exato, custos, empate, negativo e consumo |
| Geografia | 16 grupos, incluindo 288 destinos e 10.000 postos | `geo-report.json`; geodesia, agrupamento e contrato de rota desativado |
| Localização | 15 grupos | `location-report.json`; APIs do aparelho simuladas, sem GPS físico |
| Interface DOM | 32 grupos | `ui-report.json`; contextos, datas, flex e respostas antigas |
| Cliente/cache | 25 grupos | `client-cache-report.json`; quota, licença, falhas, limites e cancelamento |
| Handoff/comunidade | 27 grupos | `handoff-community-report.json`; módulos reais, DOM/Auth simulados |
| Importador | 21 grupos | `importer-report.json`; válido, duplicado, parcial, interrompido, antigo e idempotente |
| Chromium anterior | 96 cenários: 87 anteriores e 9 da v3.2.3 | `evidence/ci-legacy-*-report.json`, `ci-v323-browser-report.json`; dados sintéticos |
| Chromium Radar | 39 cenários | `browser-report.json`; Chromium 151, cliente/cache/Leaflet reais; catálogo HTTP local sintético, aparelho/identidade simulados, tiles interceptados |
| PostgreSQL anterior | Scripts pessoal/empresarial, cadeia histórica, corridas e orçamento JSONB aprovados | Jobs CI e `evidence/ci-migrations-chain-report.json`; bancos descartáveis |
| PostgreSQL Radar | 28 grupos | `fuel-postgres-report.json`; RLS/FORCE, UID, importação, moderação, rollback e carga |
| Concorrência Radar | 14 grupos | `fuel-security-races-report.json`; revogação após locks, apoio compartilhado, retiradas simultâneas, retenção e conta sintética |
| HTTP Auth/REST | 16 grupos anteriores e 14 Radar | `evidence/ci-v323-auth-http-report.json`, `fuel-http-report.json`; GoTrue/PostgREST/SDK reais em rede isolada, sem OIDC externo |
| SQL gerado pelo importador | 4 grupos | `import-sql-report.json`; execução/replay, precisão, flags e interrupção transacional |
| Rollback frontend | Reconstrução offline e dez grupos de cache da referência | `evidence/ci-v323-rollback-dry-run-report.json`; sem publicação/banco remoto |
| Dependências npm | Nenhuma vulnerabilidade conhecida informada pelo npm audit consultado | `npm-audit.json`; não cobre todo código próprio/vendor nem prova ausência de vulnerabilidades |

Os oito comandos novos de unidade/DOM/importador somam **187 grupos**; não se somam à quantidade de suítes como se fossem a mesma unidade. Os relatórios registram hashes das fontes. Nenhum dado financeiro real foi usado.

## Desempenho com critérios prévios

PostgreSQL 17 isolado no runner Ubuntu, 50.000 postos/100.000 observações sintéticos, sete amostras aquecidas por consulta. Alvo prévio: p95 até 250 ms, página 50 e resposta até 1 MiB. CI 47071307384: município **83,34 ms**, 48.412 bytes; raio **76,13 ms**, 49.155 bytes. Sem PostGIS; bounding box/Haversine e índices atenderam ao recorte. O teto técnico adicional de regressão de 1.500 ms não substitui o alvo 250 ms.

Chromium: cinco consultas HTTP locais a 200 postos, 50 linhas visíveis, p95 **2.057,30 ms**, inferior ao limite prévio de 2.500 ms. A amostra pequena é guarda de regressão, não SLA ou prova de rede móvel, concorrência hospedada ou escala nacional.

## Capturas e inspeção

`docs/v3.3.0/evidencias/radar-mobile.png` e `radar-desktop.png` vêm do runner com catálogo fictício. Não são dados reais de Curitiba, execução Android ou ruas reais: tiles foram interceptados por imagem sintética. O PDF incorpora as capturas finais com legendas/hashes. Inspeção visual é distinta das verificações Chromium de overflow, labels e foco em 320/390/1280 px; leitor de tela e contraste físico permanecem externos.

## Histórico de falhas e correções de QA

As primeiras execuções não foram aprovadas como candidata completa. Corrigimos expectativa de cache fixada em 3.2.3, comparação textual que não reconhecia o aviso válido de falha de atualização, dois valores esperados de fixtures calculados incorretamente e leitura antes da conclusão assíncrona do modal. A fórmula independente confirmou R$ 0,22/R$ 0,62 e R$ -1,98; motor e condições de preservação dos dados não foram alterados para aprovar o teste. Resumos históricos em `evidence/ci-first-failure-summary.json` e `ci-handoff-wait-review.json`.

A repetição local Docker falhou no setup por falta de espaço. Nenhum volume de procedência incerta foi removido. O CI executou o SQL final em ambiente novo; falha de setup não foi contada como aprovação. `backend/pre-ci-review.json` preserva a revisão anterior ao CI.

O workflow herdado exibiu depreciação de Node 20 interno das Actions v4, executadas pelo serviço com Node 24. Não impediu os jobs; atualização/fixação das Actions fica para manutenção própria.

## Pesquisa pública, produção e pendências

Pesquisa real de API/CSV/termos e cobertura agregada: `source-anp-review.json`, `source-geography-review.json`, `coverage-curitiba.json`. O retrato de 27/11 encontrou 64/351 postos com preços em Curitiba e 107/647 na RMC; não é preço de 03/12 ou licença comercial. Nenhum dado oficial bruto foi incluído no app/ZIP.

A leitura pública de `index.html`/`sw.js` confirmou bytes da v3.2.2, cache 3.2.2, em 03/12 (`evidence/production-readonly.json`). Metadados das branches foram consultados. Não houve autenticação privada, teste financeiro, escrita, publicação ou migração em produção. main e a candidata v3.2.3 permanecem independentes.

**Não executados/aprovados nesta candidata:** GPS/bateria/suspensão Android físicos; Google OIDC externo/Supabase hospedado; moderação humana/atendimento de privacidade; autorização comercial das fontes; roteamento autorizado; carga nacional; operação comercial e recuperação de produção. Radar, comunidade, fontes reais e tarefas automáticas continuam desligados. [HOMOLOGACAO](HOMOLOGACAO.md) e [ROLLBACK](ROLLBACK.md) orientam decisões futuras separadas.
