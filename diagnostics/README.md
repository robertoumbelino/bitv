# Diagnóstico de acesso direto

`surge-direct/` é uma página estática de teste do acesso direto ao preset Core Play, sem backend. Informe suas próprias credenciais no formulário. Elas ficam somente na memória da aba e são enviadas ao provedor.

A página verifica autenticação, catálogos e o início da playlist M3U. O teste de HLS encerra a conexão após 30 segundos. Os resultados não exibem URLs autenticadas. Uma falha de fetch pode indicar CORS ou indisponibilidade de rede; o JavaScript não distingue essas causas sozinho.

Para publicar separadamente, escolha um subdomínio de teste:

```sh
npx surge ./diagnostics/surge-direct http://SEU-SUBDOMINIO.surge.sh
```

A aplicação completa usa [bitv.surge.sh](http://bitv.surge.sh/). O arquivo `hls.min.js` acompanha sua licença Apache-2.0 em `HLS-LICENSE.txt`.
