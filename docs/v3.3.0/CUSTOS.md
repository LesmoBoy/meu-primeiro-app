# Infraestrutura, quotas e atualização — candidata 3.3.0

Nenhum plano, cobrança, projeto, tarefa remota ou fornecedor foi ativado. O custo incremental efetivamente contratado nesta etapa é **zero**. As estimativas abaixo não são orçamento comercial nem autorização de despesa.

## Escolha operacional

O importador usa biblioteca padrão Python, arquivos locais e preparação de SQL administrativo em lotes. Não recebe senha no navegador, não conecta automaticamente ao Supabase e não publica fontes por conta própria. O caminho mais simples para a próxima etapa é um job de importação controlado em GitHub Actions, inicialmente manual e sem evento `schedule`, após autorização da fonte e do operador. A frequência deverá seguir a publicação oficial, com checksum/ETag e processamento apenas de arquivos alterados. Uma rotina semanal é proposta para os preços ANP; não é atualização em tempo real nem frequência garantida pela fonte.

O workflow desta candidata executa **testes sintéticos**, não um importador de produção. Supabase Cron/Edge Functions não foram instalados. Não há necessidade comprovada de mantê-los ligados para esta fundação. A credencial de um futuro importador deve pertencer a papel administrativo dedicado e restrito às operações de staging/publicação; sua criação e armazenamento requerem revisão própria. Não usar `service_role` no app.

## Referências de preço consultadas

Na [página oficial Supabase](https://supabase.com/pricing), a consulta desta pesquisa encontrou Free a US$0/mês, banco de 500MB, 5GB de egress, 1GB de arquivos e pausa por inatividade; Pro a partir de US$25/mês, com condições e excedentes próprios. Esses valores podem mudar e precisam ser reconfirmados antes de contratar. Não foram convertidos para reais por uma taxa de câmbio inventada. Não se presume que o projeto existente tenha toda a quota livre.

GitHub Pages/Actions em repositório público podem atender a prototipagem dentro das condições da conta e do serviço. Retenção e tamanho de artefatos continuam consumindo armazenamento. O projeto usa imagens de teste fixadas por digest e não cria volumes persistentes de banco. O CI não representa custo de operação de uma frota.

ANP e Nota Paraná não oferecem, na documentação revisada, contrato público de SLA e quota comercial que autorize assumir custo zero para um SaaS. A autorização comercial da ANP está pendente; Nota Paraná permanece desligado. Tiles OSM têm política de uso, sem SLA e sem permissão para baixar mapas offline em massa. Um fornecedor cartográfico ou roteador comercial autorizado poderá gerar custo separado.

## Dimensionamento inicial verificável

| Hipótese de planejamento | Volume aproximado | Implicação |
|---|---:|---|
| 1.000 usuários × 20 buscas/mês | 20.000 consultas | Considerar cache, limitações do gateway e chamadas canceladas |
| Resposta pública média de 50KB | Cerca de 1GB/mês nesse cenário | Não inclui tiles, TLS, outras telas ou sincronização pessoal |
| Resposta no teto de 1MiB | Até cerca de 20GiB/mês no mesmo cenário | O teto de segurança não deve ser confundido com média de uso |
| Cache no navegador | Até 1MiB, 200 postos e 4.000 observações por base local | Compartilhado apenas entre consultas públicas, fora dos backups pessoais |
| Volume de teste do banco | 50.000 postos e 100.000 observações sintéticos | Evidência de consulta local, não dimensionamento nacional definitivo |

O banco guarda observações históricas de forma acumulativa. Retenção, índices, staging, backups e bloat precisam entrar na medição antes de expandir nacionalmente. O benchmark local e o plano de execução estão nos relatórios PostgreSQL; não provam capacidade de atender 20.000 buscas concorrentes nem um SLA de internet.

## Condições antes de automatizar

Obter autorização de reutilização, estabelecer papel mínimo do importador, medir banco/egress reais, configurar logs sem segredos, testar arquivo parcial/rollback, definir limites e alertas e aprovar o custo. Nenhuma dessas decisões é suprida por uma API pública responder HTTP200.
