# Importação oficial reproduzível — Radar3.3.0

`tools/fuel_import.py` usa biblioteca padrão Python e prepara artefatos locais. **Não baixa arquivos, não abre conexão de banco, não recebe service_role, não publica fonte e não instala agenda.** Fontes reais permanecem `redistributionAllowed:false`/licença pendente. Antes de qualquer uso comercial, cumprir [FONTES-ANP.md](FONTES-ANP.md).

## Contrato e etapas

1. Receber cadastro JSON da API completa ou CSV oficial de cadastro e um ou mais CSVs de preços já obtidos de forma autorizada. Para API com mais de uma página, é necessário reunir/validar o conjunto antes; a implementação recusa envelope parcial em vez de presumir que uma página é toda a base.
2. Validar UTF-8/BOM ou codificação explicitamente declarada, cabeçalhos únicos, delimitador`;`, aspas, campos multiline e contagem de colunas. Não há substituição silenciosa de bytes inválidos.
3. Limitar a preparação a16 arquivos,64MiB de entrada total,64MiB por arquivo e250.000 linhas por CSV. Leitura é limitada antes do parsing; ultrapassar os limites exige dividir o escopo. Os limites não constituem benchmark de toda entrada extrema possível.
4. Selecionar UF/municípios e normalizar CNPJ textual, datas, combustível/unidade e preço de escala fixa. CNPJ recebe validação estrutural, inclusive alfanumérico; isso não comprova situação fiscal.
5. Associar preço e cadastro por CNPJ exato e município/UF. UUIDs de posto/observação são determinísticos. Linhas fora do escopo, repetições e linhas sem cadastro correspondente são contadas; associação aproximada nunca é usada. Uma linha sem correspondência não cria um posto fictício.
6. Preservar coordenadas desconhecidas, proveniência e histórico conhecido. Dados anteriores são mesclados quando o destino existente ou `--existing` é usado. Novas observações mais antigas permanecem histórico; a seleção do último preço usa data efetiva, não horário do novo arquivo.
7. Gerar JSON canônico, manifesto com hashes/origem/contagens e, opcionalmente, SQL administrativo revisável. Escrita de arquivo é atômica e protegida por lock/CAS; o JSON validado é o último marcador de commit. Interrupção antes dele mantém a última cópia válida.

## Precisão, duplicação e inconsistências

`R$5,799` vira5.799.000 unidades de um milionésimo de real; não vira580 centavos antes do cálculo. Casas adicionais só são aceitas se o valor continuar exatamente representável nessa escala. Excesso de precisão significativo é recusado. Litros e m³ não são comparados nem convertidos um no outro.

Linhas idênticas são deduplicadas; cadastro divergente para o mesmo CNPJ e preços conflitantes para a mesma chave/data exigem revisão. Preservar histórico não autoriza copiar campos arbitrários de identidade: o formato canônico possui lista limitada de campos públicos.

O manifesto identifica os bytes de entrada e as opções de UF/município/codificação. Arquivos inalterados retornam `status:unchanged` e não recebem novo horário nem novas observações só porque o comando foi repetido. O importador continua lendo/hashando os arquivos locais; não implementa download condicional por ETag, que pertence a um executor futuro autorizado.

## Uso local

```sh
python tools/fuel_import.py inspect /caminho/autorizado/cadastro.json
python tools/fuel_import.py inspect /caminho/autorizado/precos.csv --encoding utf-8-sig
python tools/fuel_import.py import \
  --registry /caminho/autorizado/cadastro.json \
  --prices /caminho/autorizado/gasolina-etanol.csv /caminho/autorizado/diesel-gnv.csv \
  --city CURITIBA --state PR \
  --output /tmp/radar-homologacao/catalogo.json \
  --sql-output /tmp/radar-homologacao/catalogo.sql
```

O JSON é um artefato local de preparação, não uma recomendação para carregar a base inteira no navegador. Dados reais não devem ser copiados ao repositório ou servidos pelo adaptador estático enquanto a autorização de uso estiver pendente. A camada de consulta do banco pagina o catálogo; a interface/cache têm limites menores próprios.

O runner de preparação depende de Linux/Python com `fcntl`; não usa alternativa sem lock. Erros são emitidos como JSON em stderr com código seguro e saída não zero. Operadores devem preservar esses logs para histórico de falhas. Não há, nesta candidata, executor remoto que persista automaticamente todos os erros ou envie notificações.

## Artefato SQL e banco

O SQL opcional contém uma transação e duas importações determinísticas: cadastro `anp-registry` e preços `anp-lpc`. Usa `fuel_private.begin_import`, `stage_import_batch` e `finalize_import`; lotes têm até500 registros e aproximadamente1MiB de JSON compacto. Todos os textos/JSON são escapados sob `standard_conforming_strings=on`. Limites de tempo/espera são definidos no artefato.

As operações de importação são SECURITY INVOKER e não executáveis por `anon`/`authenticated`. O arquivo precisa de revisão e executor administrativo autorizado. Ele **não** muda `published`/`redistribution_allowed` das fontes nem habilita comunidade, provedor, cobrança ou cron. O estado interno de uma execução finalizada não equivale à autorização de exposição pública pela RLS.

Se faltar um lote ou uma validação falhar, a transação não substitui a base válida. A prova executando o SQL realmente gerado pelo CLI está em [import-sql-report.json](../../qa/v330/import-sql-report.json); foi feita apenas com fixtures sintéticas em PostgreSQL descartável. O importador Python nunca executa esse arquivo automaticamente.

## Atualização automática: avaliação e decisão

A opção inicial mais simples é preparação local/manual, após obtenção autorizada dos arquivos. Não há serviço adicional, segredo no navegador ou custo externo ativado. GitHub Actions manual com artefatos e permissões mínimas poderá ser um executor futuro; ele ainda exige decisão sobre licença, quota, armazenamento de credenciais administrativas, logs e aprovação de execução remota. Supabase Cron/Edge Functions acrescentariam implantação/operação que não é necessária para testar o núcleo e não foram ativados.

Uma agenda futura deve usar verificação de recurso alterado, backoff, limite de bytes/tempo, origem HTTPS permitida e monitoramento. Não prometer atualização automática ou custo zero contratual antes de medir o plano/volume reais. Os comandos de teste atuais trabalham com arquivos sintéticos locais; nenhuma rotina remota consulta a ANP em produção.

## Evidências

```sh
python qa/v330/importer-test.py
python qa/v330/import-sql-test.py
python qa/v330/coverage-research.py --cache-dir /workspace/radar-public-research
```

São21 grupos sintéticos do importador, quatro provas de SQL gerado em banco descartável e uma análise agregada de arquivos públicos reais já capturados. A última depende de dados externos mantidos fora do pacote; não é teste financeiro real nem CI com downloads oficiais. Hashes e classificação acompanham cada relatório. A análise agregada não emite catálogo de postos individuais.
