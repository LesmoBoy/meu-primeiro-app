# Checklist físico, externo e comercial — Radar 3.3.0

Esta candidata não autoriza publicação, migração remota, cobranças, novos provedores ou serviços pagos. A prova de uso local/sintético não substitui homologação externa.

## Núcleo e regressão

- [x] Base v3.2.3 verificada por hashes e mantida em branch independente.
- [x] Modelos, normalização, importador, economia e geografia separados, sem reescrever a arquitetura ou mudar branding.
- [x] Fontes não autorizadas e comunidade desativadas por padrão.
- [x] Preços com precisão de até seis casas e unidades L/M3 distintas.
- [x] Localização pontual sem iniciar jornada, alterar consentimento ou gravar percurso.
- [x] Cache público limitado, sem posição pessoal/UID e fora dos backups financeiros.
- [x] Conferir CI da árvore de runtime candidata e evidências de frontend, PostgreSQL e HTTP autenticado (SHA/run em RESULTADOS.md).
- [x] Confirmar importação interrompida, staging, retenção e revogação durante espera em PostgreSQL/HTTP isolados e dados sintéticos.

## Fontes e operação externa

- [ ] Obter esclarecimento/autorização comercial específica dos conjuntos ANP antes de redistribuir dados ou vender acesso ao Radar.
- [ ] Conferir licença, formato, fonte, data, estado cadastral e precisão por conjunto; preços podem não existir para grande parte dos postos.
- [ ] Homologar importação de arquivos alterados, falha/interrupção, credencial administrativa mínima, logs e retomada. Aprovar janela e custo antes de agendar.
- [ ] Medir cobertura real atual novamente: a pesquisa agregada da candidata é um retrato de arquivos capturados em 27/11/2026, não preço do dia.
- [ ] Escolher e autorizar fornecedor de rotas antes de executar cálculo de desvio. Nota Paraná/GeoMaps sem acesso e licença verificados continuam desligados.
- [ ] Configurar limites de gateway e monitoramento para consultas públicas diretas, quotas, crescimento histórico e egress.

## Autenticação e comunidade

- [ ] Executar Google OIDC externo com contas sintéticas em ambiente hospedado apropriado, sem reutilizar dados financeiros de produção.
- [ ] Homologar consentimento, UID, troca de conta/aparelho, expiração, moderação, denúncias e bloqueio por abuso; papel empresarial não concede moderação pública.
- [ ] Aprovar retenção, rotina administrativa de anonimização e atendimento de exclusão antes de aceitar UID real de colaborador.
- [ ] Verificar risco de JWT emitido permanecer válido até expirar; não prometer revogação instantânea de toda API após logout.

## Android e condução

- [ ] Chrome Android real: negar/conceder/revogar localização, voltar a perguntar, resposta atrasada, tela bloqueada e retorno ao Radar.
- [ ] Provar que abrir/pesquisar no Radar não liga cronômetro, captura contínua, percurso ou nova permissão de jornada.
- [ ] Conferir distância rotulada como linha reta e coordenadas declaradas aproximadas; não usar o app como instrumento de navegação de precisão.
- [ ] Conferir leitura por lista, foco, leitor de tela, contraste, navegação por teclado e largura de320px.
- [ ] Validar modo offline de preços limitado, cache vencido, falta de ruas e falha da API, sem bloquear finanças.
- [ ] Validar valor efetivamente pago, quantidade e hodômetro antes de salvar; não usar um preço observado antigo como preço garantido.
- [ ] Realizar teste de bateria e disponibilidade com aparelhos reais. Consultas pontuais não provam consumo físico reduzido.
- [ ] Usar o app parado; não exigir digitação ou comparação manual durante a condução.

## Publicação

- [ ] Revisar auditoria, custos, riscos e rollback; registrar SHA/backup e obter autorização explícita.
- [ ] Separar aprovação/publicação da v3.2.3 e de suas migrações da aprovação do Radar.
- [ ] Executar verificações pós-publicação somente após a autorização correspondente.

Responsável: ____________________ · Data: ____________________ · SHA aprovado: ____________________

**Liberação comercial não concedida. Testes físicos e autenticação externa permanecem pendentes até execução real registrada.**
