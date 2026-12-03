# Expansão do Radar após a fundação

A candidata mantém identificadores estáveis por CNPJ/identificador oficial, UF/município, fonte e observação. O banco não depende de Curitiba para armazenar outros municípios; a interface não deve carregar uma base nacional inteira.

## Próximas etapas e critérios

1. **Fontes e cobertura:** esclarecer licença comercial por conjunto, obter autorização quando necessária e repetir avaliação agregada em novos estados. Medir separadamente cadastro, coordenadas utilizáveis, preços associados e idade das observações. Não extrapolar os percentuais de Curitiba/RMC para o Brasil.
2. **Ingestão:** particionar trabalho por fonte, UF e período, manter checksums e retomada de staging, limitar lotes e finalizar publicação de forma atômica. Testar restauração, concorrência, divergências e correção de fontes antes de agendar tarefas reais.
3. **Escala geográfica:** medir distribuição e seletividade de índices em produção autorizada. Bounding box e Haversine foram suficientes para a medição local; PostGIS só entra com benefício demonstrado, compatibilidade e migração revisada. Ausência de coordenada nunca vira centroide de município.
4. **Rotas:** contratar/autorizar um roteador com privacidade e limites compatíveis. Comparar os totais da rota original e da rota passando pelo posto para o mesmo contexto/veículo/horário. O contrato atual não executa roteamento; linha reta não calcula desvio real.
5. **Comunidade:** concluir homologação Google externa, rate limiting, moderação, denúncias, retenção e suporte operacional. Fazer teste de abuso coordenado e auditoria de privacidade antes de ativar qualquer contribuição real. Observação comunitária não substitui a oficial.
6. **Preferências e empresas:** favoritos por perfil/empresa, postos conveniados, limites de preços e relatórios exigem armazenamento privado próprio, UID e vínculo empresarial. Reutilizar os quatro papéis existentes; ser owner de empresa não concede moderação do catálogo público.
7. **Histórico financeiro por posto:** o formulário atual recebe contexto em memória e mantém seu formato de backup anterior. Associar permanentemente um abastecimento a posto/fonte exigirá versão de metadados, validadores, compatibilidade de importação/servidor e testes; não se altera o histórico antigo implicitamente.

Alertas de preço só podem ser propostos depois de definir atualidade, preferência e consentimento. Notificações não devem alegar preço em tempo real nem demandar operação do celular durante condução. A integração com Uber, 99, iFood e outros aplicativos de corrida fica expressamente fora desta versão.
