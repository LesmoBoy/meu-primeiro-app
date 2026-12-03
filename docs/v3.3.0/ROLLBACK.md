# Rollback e autorização — Radar 3.3.0

Preparado antes de qualquer publicação. Base independente de retorno: `acaa49dbf5577b5555bfd51cf63306dcdb075b18` (candidata v3.2.3), runtime/SQL validados originalmente em `bd8f927eede3f03df396d8d23f541fb8cd309692`, CI45930835327. Produção observada na v3.2.2; **não há autorização para publicar, aplicar a quinta migração da v3.2.3 ou a sexta migração do Radar**.

## Desligamento operacional

1. Registrar SHA, cache, configuração e hashes antes de uma publicação autorizada. Guardar exportações administrativas e procedimentos de suporte, sem credenciais no relatório.
2. Desativar `RodagemFuelConfig.enabled`, `communityEnabled` e importações automáticas. Publicar desligamento somente com aprovação; incrementar o identificador de cache para evitar reutilizar conteúdo com o mesmo nome.
3. Se o backend já tiver sido implantado por trabalho autorizado, usar o [script de fechamento não destrutivo](sql/rollback-fuel-radar.sql): retirar publicação das fontes, desligar comunidade e revogar execução das operações de contribuição. Preservar todas as linhas, histórico, relatórios, staging e dados financeiros. Não executar `DROP`, `TRUNCATE` ou excluir migrações.
4. Confirmar que o catálogo não retorna linhas publicadas e que contribuições são negadas. As cinco tabelas anteriores e suas políticas não são alteradas. Consultas públicas já em andamento e cópias já baixadas não são apagadas retroativamente.

## Retorno do frontend

Criar commit de reversão para a árvore compatível v3.2.3, preservando alterações posteriores e a comparação de SHA esperado. Não forçar branch e não publicar automaticamente em main. O service worker de retorno precisa de identificador novo; o cache anterior do Radar não pode ser confundido com o cache ativo do app.

O cache público `minha-rodagem-fuel-public-v1` é independente das finanças e pode permanecer no dispositivo até limpeza explícita. Feature flag desligada impede seu uso pelo módulo. Não usar `localStorage.clear()`; não apagar perfis, lançamentos, sessão ou empresas para remover preços públicos. O app não implementa revogação remota de cópias offline já recebidas; isso deve entrar na decisão da licença.

O Radar não migra valores financeiros nem adiciona postos/preços aos snapshots de 5MiB. Um retorno não restaura despesas ou backups automaticamente. O handoff em memória se perde no reload; despesas só existem depois de salvar pelo formulário auditado e devem ser preservadas.

## Evidência e limites

O rollback SQL é exercitado somente em banco descartável e comprova preservação dos registros sintéticos. Os testes de cache conferem escopo e recursos locais. Não foi realizado rollback de produção, atualização física Android ou recuperação operacional com dados reais. A decisão de ativar/desativar fontes licenciadas e uma eventual retomada dos grants exige análise explícita; nunca publicar todas as fontes como licenciadas por conveniência.
