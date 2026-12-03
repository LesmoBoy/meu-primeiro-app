# Experimentar somente em homologação local

O arquivo público `fuel-config.js` é entregue com `enabled:false`, provedor desativado, comunidade e importações automáticas desligadas. Isso preserva o uso normal do app e impede presumir autorização da fonte.

Para experimentar em uma cópia local isolada, sem publicar ou usar finanças reais, altere apenas nessa cópia:

```js
enabled:true,
provider:'static',
staticURL:'qa/v330/demo-catalog.json',
communityEnabled:false
```

O catálogo de demonstração contém quatro postos fictícios, identificado como sintético. Não representa preço, endereço, bandeira ou oferta real. Não use esses destinos para abastecer. Abra o app por um servidor HTTP local ou ambiente de homologação autorizado; um arquivo `file://` não reproduz a PWA, o cache ou a autenticação. Não altere a configuração publicada nem execute migrações para ver essa demonstração.

A pesquisa manual não solicita localização. O mapa exige ação própria, internet e observação da política de tiles. O botão de localização faz uma solicitação pontual; recusar mantém a pesquisa manual. Os dados do catálogo podem ficar no cache público após a primeira consulta, separados dos registros financeiros.

O importador administrativo e o SQL preparado são ferramentas próprias, não uma etapa necessária para abrir o exemplo sintético. Dados reais, fontes Supabase e contribuições só poderão ser ativados após autorização e homologação específicas.
