# Radar de Combustível — plano e limites da candidata 3.3.0

Base de desenvolvimento: `acaa49dbf5577b5555bfd51cf63306dcdb075b18`, na branch independente `codex/radar-combustivel-v3.3.0`. Os 43 arquivos de runtime e três SQLs críticos conferiram com o commit validado `bd8f927eede3f03df396d8d23f541fb8cd309692` e CI 45930835327. A produção foi consultada novamente em metadados e permanece `8f4cae3` (v3.2.2). A v3.2.3 fica disponível independentemente; nenhuma quinta ou sexta migração está autorizada em produção.

## Etapas verificáveis

1. Revalidar base, dependências, migrações e testes existentes. Baseline: 30 suítes Node e seis comandos PostgreSQL/HTTP concluídos em banco descartável; os 96 cenários Chromium serão repetidos no CI da candidata.
2. Fundação: validar documentação/fontes, normalização pura, importador local idempotente e publicação atômica, modelagem isolada e consulta municipal/geográfica paginada. Cache público limitado e separado dos perfis. Consultas reais às fontes públicas são classificadas à parte dos testes sintéticos.
3. Inteligência: escala inteira de um milionésimo de real e cálculo racional, consumo real/explicitamente informado e desvio rodoviário efetivo. Distância em linha reta jamais será tratada como desvio. Integração do formulário existente só por confirmação, sem despesas automáticas.
4. Comunidade: camada privada com UID protegido, consentimento, limites, deduplicação, denúncia, moderação e auditoria. Flags de cliente e servidor permanecem desativadas até homologação própria.
5. Expansão: documentar roteamento contratado/autorizado, favoritos e interfaces empresariais; não incluir integração com aplicativos de corrida.
6. Regressão completa, benchmark com critérios prévios, evidências Chromium, auditoria, inventário, changelog, checklist físico/externo e rollback não destrutivo antes de qualquer decisão de publicação.

## Reutilização e isolamento

Reutilizamos Leaflet 1.9.4, componentes visuais, navegação, perfis, cliente de sessão verificada, veículos e formulário financeiro auditado. Módulos novos separam dados, economia, geografia, localização pontual, cliente, cache, interface e contribuições. O importador usa biblioteca padrão Python. Sem novos frameworks ou alteração de branding.

O cache contém somente campos públicos canônicos e no máximo 1 MiB/200 postos por página. Não guarda posição pessoal, termo de busca, UID, empresa ou sessão; não entra nos snapshots pessoais de 5 MiB. Localização é explícita e pontual, mantida em memória e cancelada no fechamento ou troca de contexto. Tiles não entram no service worker, cache offline de mapas ou downloads de regiões.

## Fontes e autorização

A API pública da ANP e os CSVs foram acessados para pesquisa local; não têm CORS apropriado para uso direto pelo navegador. Termos consultados impõem restrições comerciais cuja aplicação aos conjuntos precisa ser esclarecida. Nenhuma base real será redistribuída nesta candidata; importadores remotos e fontes de produção ficam desligados. A homologação da interface usa dados declaradamente sintéticos. Nota Paraná, Nominatim público, GeoMaps sem licença/exportação verificada e roteamento demonstrativo não serão usados como integrações comerciais.

Pendências externas não bloqueiam módulos isolados, importador local, contratos e testes sintéticos. Não serão transformadas em preços, coordenadas, aprovações ou cobertura inventados.

## Critérios prévios de desempenho

Cliente: resposta limitada a 1 MiB, 100 registros no máximo por consulta, cache de até 200 postos/4.000 observações, marcadores limitados a 200 por agrupamento; consultas antigas canceladas; prazo padrão de 10 segundos sem repetição automática. Busca manual só no catálogo, sem geocodificação externa automática.

Banco descartável: medir EXPLAIN e latência com pelo menos 50.000 postos e 100.000 observações, consultas de município e raio de até 50 km, p95 alvo de 250 ms em execução aquecida e resultados de até 100 linhas. Registrar máquina/plano e falhas, sem tratar medição local como SLA comercial. Avaliar PostGIS somente com benefício demonstrado; não instalar extensões ou serviços remotos por conveniência.

Nenhuma publicação em main/Pages, migração remota, cobrança, provedor, cron remoto ou custo externo está autorizado.
