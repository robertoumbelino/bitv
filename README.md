# Bitv

Sua biblioteca. Do seu jeito.

Player pessoal de filmes, séries e TV ao vivo, feito com Next.js, React e TypeScript. O Bitv é um frontend estático: o navegador consulta o provedor e reproduz os vídeos diretamente, sem backend ou proxy próprio.

**Aplicação:** [bitv.surge.sh](http://bitv.surge.sh/)

## Recursos

- Conexão por URL M3U ou pelo preset Core Play, com usuário e senha informados pela pessoa que utiliza o app.
- Catálogos Xtream e playlists M3U Plus, busca, categorias e filtro de conteúdo adulto.
- Detalhes, temporadas, episódios e programação quando fornecidos pelo provedor.
- TV ao vivo com HLS e vídeos compatíveis com o navegador, incluindo avanço, volume e tela cheia.
- Favoritos, progresso e preferências salvos no IndexedDB deste navegador.
- Atualização automática da biblioteca a cada seis horas enquanto o app estiver aberto, na reabertura ou ao recuperar a conexão; novas tentativas após 15 minutos em caso de falha.

O Bitv não fornece conteúdo, playlists ou contas. O preset Core Play contém apenas o endereço público do provedor, sem credenciais. A marca e a logo desse provedor pertencem aos seus respectivos titulares.

O Core Play salva a identificação do provedor, usuário e senha; a URL de conexão é montada pelo app com o host atual (`http://dde11.com`). Configurações antigas do preset, salvas como URL completa em `cdc22.com` ou `aze11.com`, são convertidas automaticamente ao abrir a versão atualizada. Playlists personalizadas continuam guardando a URL completa.

Para uma próxima troca de host, altere `CORE_PLAY_HOST` em `src/lib/connection.ts` e publique a nova versão. O cache registra a origem usada para gerar seus links e migra reprodução, episódios e EPG na reabertura, preservando os identificadores, favoritos, progresso e marcações de visto. A conta não precisa ser cadastrada novamente. Abas já abertas precisam ser recarregadas para receber a nova versão; não há consulta remota de configuração de hosts.

## Desenvolvimento

Requer Node.js 22 e npm.

```sh
npm ci
npm run dev
```

Abra [localhost:3210](http://localhost:3210/). Para reproduzir exatamente o comportamento do site estático, inclusive o fallback das rotas:

```sh
npm run build
npm start
```

O comando `start` serve somente os arquivos estáticos de `out/` para a prévia local. Não é um backend de acesso ao provedor e não precisa rodar após publicar no Surge. Use `PORT=3212 npm start` se a porta padrão já estiver ocupada.

## Publicação no Surge

```sh
npx surge login
npm run deploy
```

O build usa `output: 'export'` do Next.js. O script de pós-build cria `out/200.html`, permitindo que o Surge abra e recarregue URLs como `/title/movie%3A123` e `/watch/series%3A456?episode=ep%3A1`. A navegação acontece no navegador pela History API.

A publicação usa explicitamente **HTTP**, pois o preset atual consulta um provedor HTTP. Hospedar a página em HTTPS não torna os endereços do provedor seguros: o navegador pode bloquear essas chamadas como conteúdo misto. HTTP não criptografa a conexão. O acesso direto também depende de o provedor permitir CORS, inclusive nos recursos HLS.

## Vídeo flutuante

Use **Vídeo flutuante**, ao lado de tela cheia, para continuar assistindo sobre outros apps. Para sair, use **Voltar ao player**. O botão aparece quando o navegador oferece esse recurso para o vídeo. A abertura automática ao trocar de app ou aba depende do navegador e das permissões do aparelho. Se ela não acontecer, toque no botão antes de sair do Bitv.

## Compartilhar uma transmissão

No player, clique em **Compartilhar transmissão** e envie o link copiado. Quem abrir o link pode assistir ao filme, episódio selecionado ou canal sem conectar uma playlist. A página compartilhada não lê nem altera a biblioteca local.

O link leva o endereço da transmissão no trecho depois de `#share=`. Esse trecho não vai na requisição ao site do Bitv. **Qualquer pessoa com o link pode recuperar os dados de acesso que o provedor inclui no endereço**, inclusive usuário e senha no Core Play. Envie apenas a pessoas de confiança. O Bitv não consegue restringir o uso dessas credenciais a um único vídeo nem revogar o link. A reprodução depende da validade do endereço e dos limites de conexão do provedor.

## Assistir juntos

Em um filme ou episódio, clique em **Assistir juntos** e depois em **Copiar convite**. Mantenha a aba aberta. A outra pessoa abre o link, aceita e envia o código de resposta de volta. Cole esse código no player e clique em **Conectar**. Se o convidado estiver no celular, toque em **Liberar reprodução** após a conexão. O celular prepara o vídeo e os dois continuam pausados até alguém dar play. Se o navegador bloquear esse primeiro play, toque em **Reproduzir agora** no celular para iniciar nos dois.

Os dois podem pausar, retomar, mudar a posição e passar ao próximo episódio. Se um vídeo parar para carregar, o outro espera. Quando o convidado usa o celular, o anfitrião ajusta a reprodução para acompanhar o celular. Nos demais casos, o convidado acompanha o anfitrião. Em **Assistindo juntos**, os dois podem ver a posição do convidado, o estado do vídeo e quantos segundos já carregaram à frente. Essas informações passam diretamente entre os navegadores. Volume e tela cheia são individuais. Clique em **Assistindo juntos → Encerrar sessão** para sair. Recarregar a página também encerra a conexão.

Se o convidado estiver em outro aplicativo, o anfitrião mantém a tentativa de conexão por até 90 segundos depois de clicar em **Conectar**. Volte à aba original sem recarregá-la. Se o sistema encerrar a aba ou o canal, será preciso criar outro convite. No celular, toque em **Reproduzir** se o navegador exigir um toque para iniciar o vídeo.

O convite divide o código em blocos de até 96 caracteres para que o celular reconheça o link inteiro. Se o celular cortar o link, abra [bitv.surge.sh/j](http://bitv.surge.sh/j) e cole o convite inteiro. O trecho depois de `/j#` contém dados temporários de conexão WebRTC, que podem incluir seu IP. Esse trecho fica fora da requisição ao site. O convite não contém a senha da lista nem o endereço do vídeo.

A descoberta de endereços usa os serviços STUN públicos do Google e da Cloudflare. Eles recebem dados de rede, como IP e porta, sem o vídeo, a lista ou os comandos de reprodução. O Bitv aguarda até 12 segundos por endereços antes de gerar cada código. Depois de enviar a resposta, volte ao Bitv e mantenha as duas telas ativas.

A conexão pode funcionar em redes diferentes. O Bitv não usa servidor de sinalização nem retransmissão. Se a rede bloquear a comunicação direta, inclusive entre aparelhos no mesmo Wi-Fi, tente outra rede e gere um convite novo. Links gerados em localhost só funcionam no próprio computador.

Cada navegador reproduz o vídeo diretamente do provedor, o que exige duas reproduções simultâneas. Depois de conectar, o convidado recebe o endereço do vídeo atual pelo canal de dados WebRTC. Esse endereço pode conter credenciais reutilizáveis mesmo depois de encerrar a sessão. Aceite apenas respostas de pessoas de confiança.

## Dados e privacidade

- Usuário e senha são enviados diretamente ao provedor e permanecem na configuração local da biblioteca, no navegador. Eles não são incluídos no código nem no build.
- Não há banco de dados remoto, sessão de servidor, chave de backend ou variável de ambiente necessária para publicar.
- Credenciais e URLs autenticadas podem ser vistas pelo proprietário do navegador em suas ferramentas de desenvolvimento. Armazenamento local não é um cofre criptografado.
- Use **Configurações → Remover playlist e limpar dados locais** para remover a biblioteca e os dados locais da aplicação.
- Cada origem tem seu próprio armazenamento. Bibliotecas e favoritos de outro domínio ou de localhost não são transferidos automaticamente para o site publicado.

## Validação

```sh
npm run typecheck
npm test
npm run build
```

Os testes usam dados fictícios e requisições simuladas. Cobrem importação, normalização de metadados, URLs, erros de acesso direto, EPG, armazenamento e atualização automática. Não consultam contas reais.

A reprodução depende dos codecs, da disponibilidade e dos limites de conexão do provedor. Não há transcodificação ou suporte a DRM. Uma playlist diferente pode exigir CORS ou formatos que seu navegador não suporta.

## Estrutura

- `src/lib/provider.ts`: catálogos, metadados e EPG do provedor.
- `src/lib/direct-fetch.ts`: requisições diretas, validação de URLs e limites de leitura.
- `src/lib/navigation.tsx`: navegação do frontend estático.
- `src/lib/storage/`: persistência local.
- `src/components/` e `src/features/`: interface e player.
- `diagnostics/surge-direct/`: página independente de diagnóstico, sem credenciais embutidas.
