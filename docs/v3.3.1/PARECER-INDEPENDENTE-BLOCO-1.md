# Registro do parecer independente parcial — bloco 1

Recebido do proprietário em 09/12/2026. Este registro transcreve o resultado informado, sem atribuir ao implementador o papel de auditor independente.

Código testado: `67dba8c87029341b434b6a5813e8f87b9fe0f2f4`. Commit documental: `6f2794ac94bb21d3cb34b83ab462323744d16b03`. CI47167442998, PR3.

- FIN-03: aceito como corrigido e verificado apenas no escopo da regra implementada.
- PRIV-01 e AUD-01: parcialmente corrigidos.
- SEC-01 e demais achados: não encerrados.
- Homologação integral/comercial: não concedida.

A revisão independente confirmou três jobs aprovados, logs das regressões específicas, ausência de alteração de runtime entre esses dois commits e oito hashes recalculados. Os três ZIPs originais retornaram HTTP404 ao auditor. Essa limitação de obtenção independente fica registrada; não invalida automaticamente os hashes e evidências anteriormente obtidos. Não se afirma que os ZIPs ainda estejam disponíveis ou que seu digest tenha sido recalculado pelo auditor.

## Complementos rastreáveis, todos ainda pendentes

| ID | Escopo |
|---|---|
| PRIV-01-R1 | Concorrência entre abas em opt-out, limpeza e consultas pendentes |
| PRIV-01-R2 | Avaliar padrão offline desativado/expiração estrita ativada |
| PRIV-01-R3 | Chromium: botão limpa cache realmente preenchido, expiração e persistência |
| AUD-01-R1 | Completude, inventário mínimo, unicidade, relatórios obrigatórios e testes negativos |
| AUD-01-R2 | Vínculo obrigatório com execução oficial, digests e fechamento |
| OPS-R01 | Novo service worker na candidata final, upgrade de instalações, offline e ausência de mistura de versões |

Não transferir resultados desse CI a fontes posteriores. Novas alterações exigem evidência vinculada ao commit executado. FIN-03 e suas regressões serão preservados. Produção, fontes reais, comunidade, cobrança e migrações remotas permanecem bloqueadas.

## Estado verificado na retomada

Em 09/12 a branch remota ainda estava em `5343755bdc9ca2d76bf99eb2094ba3ed1300fe7b`. O CI posterior47188391848 está **cancelado no conjunto**: job PostgreSQL e Auth/REST terminaram com sucesso; Chromium terminou cancelado apesar das etapas de teste terem registrado sucesso. Não equivale a uma execução integral aprovada. O log do PostgreSQL informa diagnóstico concluído, sete funções privadas, três executáveis por authenticated e EXECUTE por padrão em função futura. Esses são resultados pré-endurecimento desse commit; não aprovam a nova migração candidata.
