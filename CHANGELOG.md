# Changelog

## 3.3.0 — candidata isolada, Radar desativado — 03/12/2026

Base de desenvolvimento `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, runtime validado da v3.2.3 `bd8f927eede3f03df396d8d23f541fb8cd309692`. Não publica nem substitui a homologação independente da v3.2.3.

- Acrescenta módulos de normalização, preços exatos até seis casas, unidades L/M3, datas efetivas e proveniência. Cadastro sem preço ou coordenada permanece explícito.
- Prepara importador CSV/JSON reproduzível, associação estrita por identificador/CNPJ, deduplicação, staging em lotes e publicação transacional; falhas preservam a última base válida. Nenhuma importação ou agenda remota foi ativada.
- Prepara sexta migração isolada com RLS/FORCE RLS, grants mínimos, consulta geográfica paginada e três funções privadas SECURITY DEFINER justificadas para comunidade/moderação. Preserva byte a byte as cinco migrações anteriores e os modelos financeiros/empresariais.
- Integra mapa/lista, filtros, pesquisa municipal/endereço no catálogo, localização pontual cancelável, fontes/datas e estados de erro/offline. Não inicia jornada ou grava percurso. Cache público limitado e independente das finanças; tiles fora do cache offline.
- Implementa economia racional com consumo informado, distância adicional rodoviária e custos explícitos, sem duplicar combustível; comparador gasolina/etanol exige consumo real de ambos. Não usa distância em linha reta como desvio efetivo.
- Oferece preenchimento assistido do formulário existente mediante confirmação do preço pago e quantidade. Nenhuma visualização, rota ou contribuição cria despesas automaticamente; históricos e backups pessoais não mudam.
- Prepara contribuição voluntária, denúncia, deduplicação, limites, moderação e histórico com UID protegido, tudo desativado. Corrige revalidação após locks e retirada de observação apoiada por vários relatos, com testes de concorrência.
- Corrige callbacks antigos de localização, conclusão flex desatualizada e aviso que poderia sugerir salvamento sem comprová-lo; posiciona o Radar antes do rodapé, com regressões de ordem. Acrescenta testes de regressão locais, navegador, importador, PostgreSQL e HTTP autenticado.
- Documenta cobertura agregada de Curitiba/RMC, restrições comerciais das fontes, critérios de desempenho, custos, riscos, expansão, roteiro físico e rollback não destrutivo.

Sem novas dependências, branding, cobrança, provedores ou integração com aplicativos de corrida. Fontes ANP reais não são redistribuídas enquanto a autorização comercial estiver pendente. Testes físicos, OIDC externo e operação de produção não estão aprovados por esta candidata. Evidências atuais em [RESULTADOS](docs/v3.3.0/RESULTADOS.md).

## 3.2.3 — candidata para homologação — 27/11/2026

Base: auditoria de 26/11/2026 e commit `8f4cae36367f667ca871bd2539891ad6d1a74599`. Desenvolvimento em branch dedicada; publicação e alterações sensíveis de produção dependem de autorização final.

- Endurece a verificação de sessão no servidor, revalida identidade depois de esperas, trata expiração/renovação e impede que uma troca de conta ou perfil valide uma resposta antiga.
- Serializa a saída com a troca Google ID token já iniciada, evitando que uma resposta atrasada restabeleça a sessão depois de logout confirmado. A área da conta oferece diagnóstico manual seguro da sessão.
- Preserva fechamentos e jornadas legados acima de 24 horas, com avisos, exportação íntegra e correção apenas explícita. A taxa por hora fica indisponível para fechamentos fora do limite diário; ganhos, gastos, saldo e demais cálculos não mudam. O envio incompatível para a conta é interrompido antes de substituir a cópia válida.
- Confere conservadoramente o tamanho JSONB de novos backups, incluindo espaços, UTF-8, escapes e expoentes. Recusas preservam dados, vínculo e cópia remota. Leitura e restauração não recebem essa nova barreira de envio.
- Retoma GPS preso após suspensão, ignora callbacks antigos e interrompe captura na revogação de permissão, inclusive quando o navegador volta a perguntar. Não soma trechos desconhecidos nem promete captura contínua em segundo plano.
- Acrescenta exportação técnica e remoção explícita dos dados locais de um perfil, com confirmação, logout, locks, controle de geração e recuperação de interrupções. Outros perfis e cópias na conta permanecem preservados.
- Amplia testes de contas, empresas, quatro papéis, permissões, revogações e concorrência. Revisa individualmente as 11 funções SECURITY DEFINER expostas e duas internas, mantendo privilégios necessários, RLS e FORCE RLS.
- Prepara migração incremental mínima para retornar conflito HTTP409/PT409 sem repetição transacional de CAS lógico; o cliente reconhece o código sem depender do status dentro do erro e desativa repetição automática de RPCs. Preserva revisão, locks, autorizações e última cópia válida. A migração permanece pendente de aprovação em produção.
- Atualiza cache offline, políticas de dados, testes, documentação, roteiro físico Android e procedimento de rollback.

Não ativa cobranças, Facebook, novos provedores ou recursos pagos. Não executa migrações em produção nem reescreve a arquitetura. Resultados e cenários pendentes estão separados na [auditoria técnica](docs/v3.2.3/AUDITORIA.md); esta entrada não certifica prontidão comercial.

## 3.2.2 — referência auditada — 26/11/2026

Corrigiu consentimento GPS durante esperas, restauração empresarial de armazenamento corrompido, limites Unicode, convites, iniciais e validação de percursos no SQL. Incorporou migrações verificadas e testes PostgreSQL no CI. Google foi observado com conta real; Facebook e cobranças permaneceram desativados. A auditoria deixou documentadas as pendências de horas legadas, tamanho JSON/JSONB, testes físicos e homologação comercial.
