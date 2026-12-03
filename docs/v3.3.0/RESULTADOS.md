# Resultados e evidências — candidata 3.3.0

Data de consolidação: 03/12/2026, horário de Brasília. **Documento em fechamento: CI final ainda pendente nesta revisão.** Aprovações históricas não aprovam fontes modificadas depois delas.

## Referência e integridade

Base `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, branch `codex/radar-combustivel-v3.3.0`. Runtime de referência `bd8f927eede3f03df396d8d23f541fb8cd309692`, CI45930835327. A conferência inicial está em `qa/v330/base-integrity.json`; a v3.2.3 permanece em sua branch independente. Metadados GitHub consultados em 03/12/2026 mantinham main em `8f4cae36367f667ca871bd2539891ad6d1a74599` (v3.2.2). Não houve escrita no Supabase de produção.

## Classificação dos testes

| Categoria | Resultado observado | Limite da conclusão |
|---|---|---|
| Baseline local da v3.2.3 | 30 suítes Node aprovadas; seis comandos PostgreSQL/HTTP concluídos com saída zero | `qa/v330/baseline/`; dados sintéticos em banco descartável |
| Unidade, DOM e integração local Radar | Execuções aprovadas; repetir conjunto após o congelamento final | `qa/v330/local-summary.json` e relatórios com hashes; aparelho e DOM simulados |
| PostgreSQL Radar histórico | 28 grupos aprovados em SQL anterior | `backend/pre-ci-review.json` identifica hashes; moderação final exige CI novo |
| Concorrência Radar histórica | 11 grupos aprovados; 14 preparados para a fonte final | Novos casos cobrem observação compartilhada e revogação durante espera |
| HTTP Auth/REST histórico | 14 grupos Radar e 16 da referência aprovados localmente | GoTrue/PostgREST/SDK reais em rede isolada; não é Google externo |
| Importador | 21 regressões locais; quatro integrações SQL históricas | Repetir SQL preparado contra a migração final |
| Chromium atual | Runner Radar e todos os fluxos anteriores preparados para CI | Não aprovado antes da execução; capturas ainda pendentes |
| Fontes públicas reais | Pesquisa de API/CSV/termos e cobertura agregada executada | Não equivale a licença comercial, ativação ou teste financeiro real |
| Android físico | Não executado nesta candidata | Precisão, bateria, suspensão e permissões físicas pendentes |
| OIDC externo e Supabase hospedado | Não executados nesta candidata | Sessão Google real e operação hospedada exigem homologação externa |
| Produção | Sem publicação, migração ou testes de escrita | Nenhuma aprovação de produção inferida |

A repetição local de backend foi impedida durante o setup por falta de espaço para camadas Docker. Não foram removidos volumes de procedência incerta. O caminho de validação final é um runner GitHub Actions novo, sem contornar restrições locais.

## Precisão e desempenho

Os testes de economia incluem 10.000 invariantes sintéticos. O alvo de banco foi definido antes da homologação: p95 aquecido até250ms em 50.000 postos/100.000 observações e páginas de até100. O runner Chromium define cinco pesquisas com200 postos sintéticos, p95 até2.500ms. Medições finais, planos, ambiente e hashes serão vinculados ao CI; não são SLA de internet ou frota nacional.

## Evidências e reprodução

`npm run test:radar` executa 30 suítes preservadas e oito comandos do Radar. O workflow `.github/workflows/browser-tests.yml` acrescenta Chromium, rollback, PostgreSQL e HTTP real isolado. Cada relatório registra sua classificação; compare `sourceSha256` com a candidata antes de reutilizar um resultado. Relatórios de revisões anteriores permanecem evidência histórica até a cópia do CI final.

Não há evidência física, financeira de produção ou autenticação externa aprovada por simulação. O checklist [HOMOLOGACAO](HOMOLOGACAO.md) e o [rollback](ROLLBACK.md) permanecem condições para eventual decisão separada de publicação.
