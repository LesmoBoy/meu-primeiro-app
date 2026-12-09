# v3.3.1 — implementação em andamento

**Atualização de09/12/2026:** parecer independente registrado; endurecimento incremental SEC-01 testado no CI48269048977, sem encerrar o achado. Estado atual em [MATRIZ-ACHADOS.md](MATRIZ-ACHADOS.md) e [SEC-01-RESULTADOS.md](SEC-01-RESULTADOS.md). Registros abaixo são cronológicos.

**Estado atual:** o primeiro bloco foi validado no CI47167442998. FIN-03 corrigido e verificado neste escopo; PRIV-01 e AUD-01 parcialmente corrigidos. Detalhes e evidências em [VALIDACAO-BLOCO-1.md](VALIDACAO-BLOCO-1.md). As seções abaixo preservam o registro cronológico anterior ao CI; não substituem esse resultado.

Branch isolada `codex/security-compliance-v3.3.1`, baseada na entrega v3.3.0 `b97ff9a3f8b5e52727b52e4dcd0200f3f8f57eac`. A branch remota v3.3.0 foi conferida antes da criação. As candidatas anteriores e a prévia privada permanecem independentes. Não houve publicação, alteração de banco remoto ou ativação de serviços.

## Baseline e rastreabilidade

Os nove comandos do runner v3.3.0 passaram antes da primeira alteração, incluindo as 30 suítes anteriores. O resumo inicial e os nove logs, com hashes conferidos, estão em `qa/v331/baseline/`. Esses resultados são baseline, não aprovação da v3.3.1. Ainda é necessário consolidar manifesto canônico, hashes dos logs e separar fisicamente todo o histórico (AUD-01).

Os 18 identificadores fornecidos pelo proprietário são o escopo rastreável. O parecer independente integral não foi anexado nesta etapa; o resumo de achados fornecido e o PDF de 38 páginas são as referências disponíveis. A matriz não poderá atribuir encerramento por mera alteração de código.

## FIN-03 — primeira correção

Regra financeira documentada: custo operacional declarado como inclusivo precisa ser pelo menos preço do combustível de deslocamento dividido pelo consumo. A comparação usa razões BigInt antes de arredondamento, inclusive quando o desvio é zero. Preço de deslocamento explicitamente informado prevalece; caso contrário usa a referência já documentada. Igualdade é aceita e o combustível não é contado novamente. Custos explicitamente exclusivos de combustível permanecem independentes. A regra não reescreve histórico financeiro.

O motor recusa parâmetros inconsistentes com `INCONSISTENT_INCLUSIVE_COST`; a interface apresenta sua mensagem por textContent. Sete regressões novas passaram, assim como os 25 grupos do motor (10.000 invariantes) e 32 grupos DOM. O caso DOM agora exige aviso para custo inclusivo incoerente e recomenda apenas após correção explícita do valor. Relatórios novos ficam em qa/v331; os relatórios históricos da v3.3.0 foram restaurados, sem misturar as fontes. Regressões locais cobrem desigualdade, igualdade, diferenças inferiores a centavo, preço explícito, desvio zero, custo exclusivo e GNV. Estado: correção implementada; validação de navegador integrado e CI da candidata ainda pendentes. Não marcar o achado integralmente encerrado.

## Situação dos demais achados

AUD-01, SEC-01, SEC-02, SEC-03, FIN-01, FIN-02, IMP-01, IMP-02, IMP-03, IMP-04, GEO-01, PRIV-01, PRIV-02, COM-01, LEG-01, OPS-01 e UX-01: pendentes de implementação/verificação específica nesta versão. Planos não contam como controles ativos. ASVS, legislação, inventário de tratamento, minutas, STRIDE, DevSecOps, incidentes e recuperação também permanecem em elaboração.

Consultas iniciais às referências oficiais estão registradas em `qa/v331/official-reference-check.json`; recuperação de uma página não significa revisão concluída. O acesso inicial à página OWASP retornou erro e foi classificado como não verificado, sem inferir versão ou certificação.

Nenhuma liberação comercial concedida. Testes externos, físicos e revisão jurídica permanecem pendentes. Não aplicar novas migrações sem revisão e autorização correspondente.

## Segundo bloco — PRIV-01 e AUD-01

Implementados controles reais em Ajustes para limpeza exclusiva, opt-out de armazenamento e expiração estrita opcional na leitura. Sete grupos locais de privacidade passaram; o cliente distingue armazenamento desativado de erro de gravação. A regressão de cliente passou com 26 grupos e a DOM com32. A documentação PRIVACIDADE-CACHE.md registra inferência regional, compatibilidade e concorrência ainda pendente. O último runner completo anterior a esse ajuste de mensagem passou; uma nova rodada completa e Chromium/CI seguem pendentes.

O gerador evidence_manifest.py recusa fontes locais ou commit incompatíveis com SHA256 dos relatórios novos. O manifesto é intermediário/local, sem ID deCI ou artefato inventado e sem aprovação da candidata. Separação integral/canonização de toda a entrega segue parcial.
