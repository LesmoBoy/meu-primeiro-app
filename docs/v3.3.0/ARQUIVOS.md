# Arquivos e justificativas — v3.3.0

Comparação com a árvore da v3.2.3 `acaa49dbf5577b5555bfd51cf63306dcdb075b18` (runtime validado `bd8f927eede3f03df396d8d23f541fb8cd309692`). O manifesto `qa/v330/release-inventory.json` registra SHA-256 dos 54 arquivos de runtime e inclui os arquivos elegíveis ainda não versionados. A quantidade é derivada do precache do service worker e de `sw.js`, sem depender do total da versão anterior.

A árvore de dependências, as cinco migrações históricas, os dois modelos SQL existentes e os recursos visuais/vendor originais foram comparados byte a byte com a referência. Dados oficiais brutos fora do repositório, segredos, estado privado de navegador, capturas temporárias em `qa/` e outros temporários não integram este inventário. As capturas sanitizadas de interface em `docs/v3.3.0/evidencias/` integram a documentação e não são dados reais nem homologação física.

| Arquivo | Estado | Justificativa |
|---|---|---|
| `.gitattributes` | modificado | Preservação dos bytes das evidências locais em logs, sem mudança do aplicativo. |
| `.github/workflows/browser-tests.yml` | modificado | Execução das suítes preservadas e do Radar, com evidências sanitizadas da candidata. |
| `.gitignore` | modificado | Exclusão de temporários e capturas locais; não altera o runtime. |
| `CHANGELOG.md` | modificado | Registro das alterações, limites e diferenças em relação à v3.2.3. |
| `README.md` | modificado | Entrada para execução, documentação e restrições da candidata isolada. |
| `cloud-client.js` | modificado | Somente dois RPCs de combustível protegidos pelo contexto/sessão; preserva guards e fluxos existentes. |
| `docs/v3.3.0/ARQUIVOS.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/AUDITORIA.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/BANCO.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/CALCULOS.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/COBERTURA-CURITIBA.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/CUSTOS.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/EXPANSAO.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/EXPERIMENTAR.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/FONTES-ANP.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/GEOGRAFIA-SERVICOS.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/HOMOLOGACAO.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/IMPORTACAO.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/INTERFACE.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/PLANO.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/RESULTADOS.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/ROLLBACK.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/SEGURANCA.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/TESTES.md` | novo | Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback. |
| `docs/v3.3.0/evidencias/radar-desktop.png` | novo | Captura Chromium desktop com dados sintéticos e tiles interceptados; não representa preços, postos ou mapa reais. |
| `docs/v3.3.0/evidencias/radar-mobile.png` | novo | Captura Chromium mobile com dados sintéticos e tiles interceptados; não comprova GPS físico nem mapa real. |
| `docs/v3.3.0/sql/rollback-fuel-radar.sql` | novo | Rollback SQL revisável e não destrutivo; execução remota exige autorização e homologação. |
| `exclusao-dados.html` | modificado | Distingue dados financeiros, cache público e anonimização das contribuições; não promete revogação de cópias já baixadas. |
| `fuel-cache.js` | novo | Cache público separado dos perfis, com limites de tamanho/quantidade e preservação da última cópia válida. |
| `fuel-client.js` | novo | Consultas públicas limitadas e canceláveis; validação de contrato, licença e indisponibilidade. |
| `fuel-community.js` | novo | Consentimento opcional, payload mínimo e sessão verificada; contribuições desativadas por padrão. |
| `fuel-config.js` | novo | Configuração conservadora: Radar, fontes externas e comunidade inicialmente desativados. |
| `fuel-core.js` | novo | Normalização, validação, unidades, datas e proveniência dos preços; precisão preservada. |
| `fuel-economy.js` | novo | Cálculo racional de economia bruta, deslocamento e economia líquida, com arredondamento final documentado. |
| `fuel-geo.js` | novo | Distância em linha reta, agrupamento limitado e contrato de roteamento, sem inventar desvio rodoviário. |
| `fuel-location.js` | novo | Localização pontual cancelável e guards de lifecycle, sem iniciar jornada ou histórico GPS. |
| `fuel-refuel.js` | novo | Preenchimento assistido mediante confirmação; não cria lançamento nem despesa automaticamente. |
| `fuel-ui.js` | novo | Interface mapa/lista e estados acessíveis sob feature flag; integração sem mudança de identidade visual. |
| `fuel.css` | novo | Estilos do Radar isolados e responsivos, mantendo os estilos e a arte originais. |
| `index.html` | modificado | Registro dos módulos/estilos e navegação do Radar, ocultos com a feature flag desativada. |
| `package-lock.json` | modificado | Somente metadados da versão raiz; árvore e integridades das dependências preservadas. |
| `package.json` | modificado | Versão e comandos de teste da candidata, sem novas dependências. |
| `privacidade.html` | modificado | Transparência sobre consulta pontual, catálogo público, contribuições opcionais e retenção manual de identidade privada. |
| `qa/migrations-chain-test.py` | modificado | Validação explícita da cadeia histórica e da sexta migração isolada. |
| `qa/sw-test.cjs` | modificado | Regressão do cache e do inventário offline da nova versão. |
| `qa/v323/browser-regressions.cjs` | modificado | Adaptação dos identificadores de cache/versão preservando os fluxos de regressão anteriores. |
| `qa/v323/legacy-hours-report.json` | modificado | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v323/local-suite-report.json` | modificado | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v323/sync-integration-report.json` | modificado | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/audit-pdf-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/explain-city-before.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/explain-city-index.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/explain-city.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/explain-radius-before.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/explain-radius.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/http-final.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/http.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/import-sql-final.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/postgres.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/pre-ci-review.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/backend/security-races.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/base-integrity.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/auth-http-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/auth-http.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/backend-summary.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/budget-postgres-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/budget-postgres.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/migrations-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/migrations.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/node-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/node.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/postgres-enterprise.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/postgres-personal.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/postgres-races.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/baseline/races-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/browser-radar.cjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/browser-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/build-audit-pdf.py` | novo | Geração local reproduzível do PDF, fontes Unicode, bookmarks, hashes e verificação de limites de página. |
| `qa/v330/ci-final-summary.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/client-cache-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/client-cache-test.mjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/core-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/core-test.cjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/coverage-curitiba.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/coverage-research.py` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/demo-catalog.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/economy-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/economy-test.cjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/evidence/ci-final-metadata.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-first-failure-summary.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-handoff-wait-review.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-business-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-fleet-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-google-identity-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-gps-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-profiles-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-legacy-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-migrations-chain-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-postgres-enterprise-ci.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-postgres-personal-ci.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-audit-pdf-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-auth-http-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-browser-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-device-data-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-gps-lifecycle-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-gps-review-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-legacy-baseline-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-legacy-hours-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-local-suite-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-rollback-dry-run-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/ci-v323-sync-integration-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-1.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-2.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-3.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-4.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-5.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-6.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-7.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-8.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/local-9.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/evidence/production-readonly.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/final-review.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/fuel-http-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/fuel-http-test.cjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/fuel-postgres-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/fuel-postgres-test.py` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/fuel-security-races-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/fuel-security-races-test.py` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/geo-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/geo-test.cjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/handoff-community-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/handoff-community-test.mjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/import-sql-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/import-sql-test.py` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/importer-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/importer-test.py` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/legacy-regression.log` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/local-summary.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/location-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/location-test.mjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/npm-audit.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/release-inventory.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/release-inventory.py` | novo | Inventário reproduzível do diff e hashes de runtime, com controles de dependências e arquivos preservados. |
| `qa/v330/run-local-tests.mjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `qa/v330/source-anp-review.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/source-geography-review.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/ui-report.json` | novo | Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente. |
| `qa/v330/ui-test.mjs` | novo | Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais. |
| `supabase/fuel.sql` | novo | Plano de dados isolado, grants explícitos, FORCE RLS, fontes/licenças e moderação privada; sem aplicação remota. |
| `supabase/migrations/20261127081415_fuel_radar_isolated.sql` | novo | Sexta migração incremental do Radar; não modifica as cinco migrações anteriores e não foi aplicada à produção. |
| `sw.js` | modificado | Versão da candidata e precache completo; preserva escopos, dados existentes e política de mapas. |
| `tools/fuel_import.py` | novo | Importador oficial reproduzível, validado, idempotente e em lotes; saída de staging, sem importação remota automática. |

A sexta migração do Radar permanece separada; nenhuma migração anterior foi reescrita. Os scripts deste inventário não acessam rede, navegador ou banco. A lista de arquivos não autoriza publicação, migração nem importação em produção.
