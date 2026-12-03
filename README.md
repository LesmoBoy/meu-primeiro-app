# Minha Rodagem

PWA de jornadas, fechamentos, abastecimentos, percursos e operação empresarial. A candidata isolada **3.3.0** acrescenta o Radar de Combustível sobre a árvore validada da v3.2.3. O Radar, as fontes reais, a comunidade e as importações automáticas permanecem desativados. Produção observada na v3.2.2; nenhuma publicação ou migração remota foi autorizada.

- [Auditoria do Radar e comparação com a v3.2.3](docs/v3.3.0/AUDITORIA.md)
- [Resultados e classificação das evidências](docs/v3.3.0/RESULTADOS.md)
- [Experimentação local com postos fictícios](docs/v3.3.0/EXPERIMENTAR.md)
- [Fontes e limites de uso comercial](docs/v3.3.0/FONTES-ANP.md)
- [Homologação física e externa](docs/v3.3.0/HOMOLOGACAO.md)
- [Rollback do Radar](docs/v3.3.0/ROLLBACK.md)

A **3.2.3 continua disponível para homologação independente** na branch `codex/desenvolvimento-v3.2.3`. Suas evidências são preservadas:

- [Auditoria técnica e comparação](docs/v3.2.3/AUDITORIA.md)
- [Resultados e evidências por categoria](docs/v3.2.3/RESULTADOS.md)
- [Checklist de homologação](docs/v3.2.3/HOMOLOGACAO.md)
- [Plano de rollback](docs/v3.2.3/ROLLBACK.md)
- [Changelog](CHANGELOG.md)
- [Configuração Supabase e Google](docs/SUPABASE.md)

Para desenvolvimento, instale a árvore fixa com `npm ci`. Execute `npm run test:radar` (inclui as 30 suítes locais anteriores), os seis comandos de navegador existentes, `npm run test:v323-browser`, `npm run test:radar-browser` no CI, os runners PostgreSQL e HTTP autenticado, conforme o workflow e os relatórios. Dados e contas dos testes são sintéticos; bancos são descartáveis. O GPS físico Android e a autenticação Google externa permanecem pendentes até execução real. O importador `tools/fuel_import.py` é local, não acessa a rede nem publica dados; a licença comercial das fontes exige esclarecimento antes da ativação.

Entrar na conta não envia backups automaticamente. Logout conserva dados locais. Perfis locais não são contas com senha; cópias na nuvem e empresas conectadas dependem da autorização no servidor. Facebook e cobranças permanecem desativados.
