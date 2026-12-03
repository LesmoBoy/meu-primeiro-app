# Validação do primeiro bloco — 03/12/2026

Código efetivamente testado: `67dba8c87029341b434b6a5813e8f87b9fe0f2f4`.
CI: https://github.com/LesmoBoy/meu-primeiro-app/actions/runs/47167442998
PR em rascunho: https://github.com/LesmoBoy/meu-primeiro-app/pull/3

Três jobs aprovados: Chromium, PostgreSQL17 e GoTrue/PostgREST locais reais com dados sintéticos. Foram preservadas as suítes existentes. No navegador, 96 cenários anteriores e 41 do Radar passaram, incluindo os dois novos casos FIN-03/PRIV-01. Sete regressões financeiras e sete de privacidade também passaram. Não houve teste físico Android ou Google OIDC externo.

## Evidência canônica deste bloco

`qa/v331/ci-evidence-manifest.json` fixa commit, CI, 56 hashes de runtime/SQL, 23 relatórios com hashes, caminhos, classificação e artefatos de origem. Os três ZIPs foram baixados e tiveram SHA256 conferido contra o digest retornado pelo GitHub. Não basta contar arquivos presentes em um artefato: foram selecionados somente relatórios das etapas efetivamente executadas.

`python qa/v331/verify_ci_evidence.py` confere fontes contra o commit, bytes dos relatórios e vínculo de execução. Rejeita hash de fonte adulterado, relatório adulterado e mistura de execuções. O manifesto local anterior permanece histórico; não autoriza aprovar esta candidata nem deve ser usado no lugar do manifesto CI.

## Situação dos achados deste bloco

- FIN-03: **corrigido e verificado** para a regra exata implementada, com testes de motor, DOM e Chromium. Não altera históricos, consumo informado ou regras das despesas anteriores.
- PRIV-01: **parcialmente corrigido**. Limpeza exclusiva e opt-out verificados no navegador e DOM; expiração estrita verificada localmente. Concorrência entre abas, Android físico, expiração no Chromium e decisão sobre o padrão de retenção continuam pendentes. A expiração não é tarefa em segundo plano.
- AUD-01: **parcialmente corrigido**. Evidência canônica deste bloco separada e verificada. A migração de todo histórico e a consolidação da entrega completa v3.3.1 ainda não foram concluídas. CI aprovado não é fechamento dos demais achados.

Não houve publicação em main/Pages, atualização da prévia, operação destrutiva, migração remota, cobrança, fonte real ou comunidade ativada. A v3.3.1 continua em desenvolvimento e a homologação comercial permanece bloqueada.
