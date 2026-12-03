# PRIV-01 — cache local do Radar

Implementação local, ainda sem homologação Chromium, múltiplas abas ou dispositivo físico.

Ajustes oferece limpeza exclusiva, opção de não armazenar consultas e escolha de remoção do cache vencido na próxima leitura. Não há exclusão em segundo plano ou serviço remoto. O padrão anterior de permitir uma cópia antiga sinalizada permanece para compatibilidade até decisão explícita do usuário. O controle estrito permite expiração efetiva na leitura; não promete remoção na hora exata enquanto o app estiver fechado.

Desabilitar offline grava uma preferência separada e remove somente `minha-rodagem-fuel-public-v1`. A limpeza funciona com o Radar desligado. Preferências corrompidas bloqueiam leitura/gravação de novas cópias. Nenhum fluxo usa localStorage.clear(). Conteúdo já exibido pode continuar na memória até fechar a página; remover cache não apaga finanças, sessões, perfis, empresas, demais caches ou cópias remotas.

A lista de postos pode revelar região de interesse sem conter latitude pessoal: essa inferência é informada no controle. O cache não deve ser tratado como anonimização comprovada. Concorrência entre abas, notificações de armazenamento e falhas de remoção exigem homologação específica; por isso o achado permanece parcialmente corrigido.

Evidência: sete grupos locais em `qa/v331/privacy-report.json`, com APIs reais do módulo e DOM/armazenamento simulados. Não são testes Android nem leitura privada de produção.
