# Bitv — exploração do Core Play

Inspeção realizada em 05/09/2026 na aba já autenticada do usuário, pelo navegador. Este é um inventário funcional observado, anterior à implementação. Não contém credenciais, tokens de sessão nem URLs de reprodução.

## Recursos observados

| Área | Comportamento observado | Cobertura prevista no Bitv |
| --- | --- | --- |
| Navegação | Home, menus de TV e filmes por categoria, link de séries, busca e identificação da sessão com saída | Início, TV, Filmes, Séries, busca global e configurações locais |
| Home | Hero com título, descrição, gênero, duração e avaliação; assistir e mais informações; trilhos de filmes, séries e canais; setas e ver todos | Preservar os fluxos, com destaque baseado em dados disponíveis |
| Categorias | Grupos do provedor: gêneros, lançamentos, idiomas, 4K, canais regionais, esportes, eventos, conteúdo 24h e rádios | Preservar grupos e variantes; não fixar uma taxonomia pequena |
| Filmes | Grade com capas e avaliações; contagem; carregamento ao rolar | Grade eficiente e busca; não renderizar catálogo completo de uma vez |
| Detalhe de filme | Player na própria página, sinopse, gênero, duração, nota, diretor, elenco, voltar e Mais como este | Detalhe e reprodução integrados, campos condicionais e relacionados quando sustentados pelos dados |
| Séries | Grade com capa, gênero e avaliação | Catálogo próprio de séries |
| Detalhe de série | Backdrop, sinopse, ano, gênero, direção, nota, total de temporadas e episódios, assistir primeiro episódio | Modelo normalizado de série e metadados condicionais |
| Temporadas | Botões trocam lista de episódios; número, código SxxExx, duração e ação de reproduzir | Temporadas e episódios com ordenação correta |
| Player de episódio | Identificação de série/temporada/episódio, duração, tela cheia, próximo episódio, ver todos os episódios | Preservar fluxo e calcular próximo episódio pelo catálogo |
| TV | Lista lateral, seletor de categoria, filtro textual, canal selecionado destacado e player à direita | Preservar troca de canal com estado de carregamento claro |
| Variantes de canais | SD, HD, FHD e H.265 aparecem como entradas distintas | Não confundir variantes do catálogo com qualidade adaptativa de um único stream |
| EPG | Programas, horários, descrições e atualização após trocar de canal | Consultar fonte disponível do provedor/playlist; mostrar apenas dados existentes |
| Player | Reprodução automática ao abrir, play/pause no VOD, parar no ao vivo, volume, progresso/tempo do VOD e tela cheia | Player próprio com HLS e formatos compatíveis, erros e retry |

## Fluxos exercitados

- Abri a categoria de ação: a interface informou 2.367 títulos e passou de 24 para 72 cards após rolar.
- O catálogo completo informou 53.317 entradas de filmes e o de séries informou 10.436. Há duplicatas visíveis; esses números não são contagens verificadas de obras únicas.
- Abri O Guarda-Costas, observei reprodução e pausei após aproximadamente 14 segundos.
- Abri Magnatas do Crime: duas temporadas e 16 episódios exibidos. Troquei da temporada 1 para a 2 e abri o primeiro episódio.
- Acionei Próximo episódio: a página mudou para T2/E2, mas manteve o título e duração do episódio anterior. O próximo link continuava apontando ao mesmo episódio 2. O player carregou a duração de 56:48, diferente do texto da página.
- Abri Notícias: 41 entradas de canais. Filtrei por CNN, troquei de Band News para CNN Brasil e confirmei reprodução e atualização de EPG.
- Entrei em tela cheia e retornei usando Escape nativo do navegador. Parei a transmissão após o teste.
- Busquei Batman na Home e no catálogo de filmes, com digitação e Enter. O campo mudou, mas não observei filtragem nem navegação. A legenda visual era Pesquisar nesta página; busca global não foi confirmada.
- Inspecionei o cabeçalho de sessão; o clique no identificador não abriu menu adicional.

## Limites da verificação

- Não encontrei favoritos, histórico, continuar assistindo ou tela de configurações nos caminhos acessíveis desta sessão. Isso não prova ausência em outras versões ou contas.
- Não validei persistência de progresso após fechar e reabrir, autoplay ao terminar episódio, legendas, faixas de áudio, qualidade adaptativa, PiP, cast ou estados de erro.
- Responsividade ainda não foi testada com viewport de tablet/mobile.
- A origem técnica dos metadados e do EPG não foi identificada por inspeção de rede. Não assumir API privada do Core. Investigar o próprio provedor durante implementação, sem reutilizar endpoints privados do Core.
- A playlist fornecida não foi baixada nesta etapa de prévias e exploração.

## Decisões para o Bitv

- Manter favoritos, progresso, continuar assistindo, configuração de playlist, atualização de biblioteca e limpeza local conforme o briefing, mesmo sem confirmação desses recursos no Core.
- Incluir EPG na experiência de TV quando os dados estiverem disponíveis.
- Busca global deve funcionar entre canais, filmes e séries e informar resultados vazios.
- Preservar variantes de mídia e categorias, deduplicando apenas entradas realmente idênticas.
- Corrigir a inconsistência de próximo episódio e normalizar escalas de avaliação: o Core mostra notas em /5 nos cards e outra escala nos detalhes.
- Tratar texto e encoding: a Home apresentou caracteres quebrados em alguns metadados.
- O destaque da Home mudou a cada visita e chegou a trazer conteúdo adulto sem seleção explícita. Evitar destaque automático dessas categorias; preservar acesso intencional às categorias da playlist.
- Não inferir popularidade a partir de trilhos aleatórios. Usar nomes de categorias reais ou rótulos neutros de biblioteca.
- Não reproduzir timestamps técnicos do EPG na interface. Formatar horários de maneira compreensível e conferir o fuso da fonte.
