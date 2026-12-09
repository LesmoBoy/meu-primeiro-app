# SEC-01 — endurecimento incremental validado, achado ainda parcial

Código efetivamente testado: `81abceea8a6c001ba5e53c303829035ae57d7e4e`.
CI: https://github.com/LesmoBoy/meu-primeiro-app/actions/runs/48269048977

Em 09/12/2026 os três jobs concluíram com sucesso. As suítes preservadas e os testes novos foram executados nessa árvore. O Chromium aprovou 41 cenários do Radar, incluindo regressões FIN-03/PRIV-01. Não foram transferidos os resultados do CI47167442998.

## Antes e depois no PostgreSQL17 descartável

| Controle | Antes | Após sétima migração |
|---|---|---|
| USAGE privado para authenticated | Permitido | Revogado |
| Funções privadas executáveis diretamente por authenticated | 3 | 0 |
| EXECUTE implícito em função privada futura criada pelo owner de teste | Permitido | Revogado |
| Wrappers públicos | Invoker, dependentes dos grants privados dos clientes | Três definers sob papel NOLOGIN/NOBYPASSRLS restrito |
| CREATE em public para o papel RPC após migração | Papel inexistente | Não permitido |

A migração foi reaplicada no teste. Corpo dos writers privados, verificação de UID esperado e autorizações de moderação foram mantidos. As suítes PostgreSQL do Radar, corridas, SQL do importador e GoTrue/PostgREST real local passaram com a sétima migração aplicada. As seis migrações históricas permanecem byte a byte intactas.

## Evidências e limites

Relatórios em `qa/v331/ci/48269048977/`; `report-index.json` fixa hashes, classificação, commit, execução e proveniência. Os três ZIPs originais foram baixados, seus digests conferidos e cópias preservadas fora do repositório para entrega. Isso atende à preservação desta execução; não recupera os três ZIPs anteriores que retornaram404 ao auditor nem encerra AUD-01-R1/R2.

SEC-01 continua **parcialmente corrigido**: falta provar por HTTP a exposição indevida do schema privado, cobrir explicitamente os quatro papéis empresariais nesse cenário, testar o procedimento de fechamento e verificar owners/defaults/configuração PostgREST em homologação hospedada autorizada. O PostgreSQL de teste usa postgres com privilégios administrativos; não se presume equivalência de ownership com Supabase hospedado. O runtime local não conseguiu iniciar o Docker por falta de espaço; aprovação SQL é do CI, não dessa tentativa de setup.

Nenhum SQL foi aplicado ao Supabase remoto. Não houve publicação, atualização da prévia, ativação de fontes, comunidade, serviço, cobrança ou migração de produção. A homologação integral/comercial permanece bloqueada. A aceitação independente de FIN-03 continua limitada ao escopo e commits do parecer recebido.
