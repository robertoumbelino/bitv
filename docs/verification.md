# Verificação do Bitv

## Migração para frontend estático

- Next.js mantido, com `output: 'export'`; imagens sem otimizador de servidor.
- APIs e proxy removidos. Login, biblioteca, detalhes, programação e URLs de reprodução são resolvidos no navegador.
- Navegação por History API e fallback `200.html` para o Surge. Rotas de títulos e episódios não exigem geração antecipada do catálogo.
- Marca, pacote, armazenamento e pasta local renomeados para Bitv.
- Arquivos de ambiente e configuração do backend anterior excluídos do projeto público. As credenciais reais são fornecidas somente durante os testes no navegador.

## Testes automatizados

Resultado em 5 de setembro de 2026: **20 testes aprovados**, verificação TypeScript e build estático concluídos.

A suíte cobre M3U Plus, normalização e deduplicação de catálogos, codificação de credenciais fictícias, autenticação recusada, reprodução sem proxy, erros CORS/rede sem exposição de URL, limites de leitura, UTF-8, EPG, atualização automática e persistência concorrente de favoritos/progresso.

## Teste preliminar da arquitetura

Uma página estática servida pelo Surge em HTTP foi validada no Chrome: autenticação e catálogos legíveis diretamente, prefixo M3U reconhecido e reprodução de um canal HLS confirmada visualmente. A conexão do teste foi encerrada automaticamente após 30 segundos.

## Aplicação publicada

Validada em 5 de setembro de 2026, no Chrome, em **http://bitv.surge.sh/**:

- Login pelo preset Core Play e importação dos catálogos concluídos.
- Busca global por filme e canal retornou os títulos esperados.
- Detalhes de série carregaram temporadas e episódios.
- Favorito preservado após recarregar a rota de detalhes diretamente.
- Episódio de série reproduziu com imagem, duração e avanço de dez segundos. Ao recarregar a rota com o parâmetro do episódio, o player recuperou a posição salva em 25 segundos.
- Filme reproduziu com imagem e progressão do tempo.
- Canal HLS ao vivo reproduziu com imagem e carregou a programação, incluindo horários e descrições.
- Reprodução encerrada ao navegar para fora do player.

As rotas de detalhes e de reprodução foram recarregadas no Surge sem servidor Next.js. Nenhuma credencial de teste foi incluída neste relatório, nos arquivos públicos ou no build.

Gitleaks não detectou segredos nos arquivos preparados para o repositório nem no bundle publicado. A revisão adicional também não encontrou as credenciais reais usadas na validação.

Os resultados se aplicam ao navegador, rede e conteúdos testados; não garantem compatibilidade com todos os provedores ou codecs.
