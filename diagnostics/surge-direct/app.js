const $ = (id) => document.getElementById(id);
const host = 'http://cdc22.com';
let account, channel, player, timer;
const video = $('video');
$('environment').textContent = `Origem: ${location.origin} · Protocolo: ${location.protocol}`;
function report(label, detail, ok = true) {
  const li = document.createElement('li');
  li.className = ok ? 'ok' : 'bad';
  li.textContent = `${ok ? '✓' : '✕'} ${label}: ${detail}`;
  $('results').append(li);
}
function url(path, extra = {}) {
  const result = new URL(path, host);
  result.search = new URLSearchParams({ ...account, ...extra });
  return result.href;
}
async function api(action) {
  const response = await fetch(url('/player_api.php', action ? { action } : {}), {
    credentials: 'omit', signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
function errorText(error) {
  if (/^HTTP \d{3}$/.test(error.message)) return error.message;
  if (error.name === 'TimeoutError') return 'tempo de resposta excedido';
  return 'o navegador não conseguiu ler a resposta (CORS ou falha de rede; conferir DevTools)';
}
$('connection').addEventListener('submit', async (event) => {
  event.preventDefault();
  stop();
  $('results').replaceChildren();
  if (location.protocol !== 'http:') {
    report('Ambiente', 'abra esta página por HTTP para testar o acesso direto ao provedor HTTP', false);
    return;
  }
  account = { username: $('username').value.trim(), password: $('password').value };
  $('check').disabled = true;
  $('play').disabled = true;
  channel = undefined;
  try {
    const auth = await api();
    if (Number(auth.user_info?.auth) !== 1) throw new Error('authentication');
    report('Conta', 'HTTP 200; autenticação aceita e JSON legível pelo JavaScript (CORS permitido)');
  } catch (error) {
    report('Conta', error.message === 'authentication' ? 'credenciais não aceitas' : errorText(error), false);
    $('check').disabled = false;
    return;
  }
  for (const [label, action] of [['Canais', 'get_live_streams'], ['Filmes', 'get_vod_streams'], ['Séries', 'get_series']]) {
    try {
      const entries = await api(action);
      if (!Array.isArray(entries)) throw new Error('unexpected');
      report(label, `${entries.length.toLocaleString('pt-BR')} itens recebidos diretamente`);
      if (action === 'get_live_streams') {
        channel = entries.find((item) => Number(item.stream_id) === 513) || entries.find((item) => /CNN.*FHD/i.test(item.name)) || entries[0];
        $('play').disabled = !channel;
      }
    } catch (error) { report(label, errorText(error), false); }
  }
  try {
    const response = await fetch(url('/get.php', { type: 'm3u_plus', output: 'hls' }), {
      credentials: 'omit', signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let prefix = '';
    try {
      while (prefix.length < 128) {
        const { value, done } = await reader.read();
        if (done) break;
        prefix += decoder.decode(value, { stream: true });
      }
    } finally { await reader.cancel(); }
    report('Playlist M3U', prefix.trimStart().startsWith('#EXTM3U') ? 'HTTP 200; início da playlist lido (download interrompido após verificar o formato)' : 'resposta recebida, mas o início não é uma playlist M3U', prefix.trimStart().startsWith('#EXTM3U'));
  } catch (error) { report('Playlist M3U', errorText(error), false); }
  $('check').disabled = false;
});
function stop() {
  clearTimeout(timer);
  video.pause();
  player?.destroy();
  player = undefined;
  video.removeAttribute('src');
  video.load();
  video.hidden = true;
  $('stop').disabled = true;
  $('play').disabled = !channel;
}
$('stop').addEventListener('click', stop);
$('play').addEventListener('click', () => {
  if (!channel || !account) return;
  stop();
  const source = `${host}/live/${encodeURIComponent(account.username)}/${encodeURIComponent(account.password)}/${Number(channel.stream_id)}.m3u8`;
  video.hidden = false;
  $('play').disabled = true;
  $('stop').disabled = false;
  report('Player', `iniciando ${channel.name}`);
  let confirmed = false;
  video.ontimeupdate = () => {
    if (!confirmed && video.currentTime >= 5) {
      confirmed = true;
      report('Reprodução', 'vídeo avançou pelo menos 5 segundos; mídia recebida diretamente do provedor');
    }
  };
  const start = () => video.play().catch(() => report('Player', 'toque em reproduzir no vídeo', false));
  if (Hls.isSupported()) {
    player = new Hls({ debug: false, maxBufferLength: 10, maxMaxBufferLength: 20 });
    player.on(Hls.Events.MANIFEST_PARSED, () => { report('HLS', 'manifesto recebido e interpretado'); start(); });
    player.on(Hls.Events.ERROR, (_, data) => {
      if (data.fatal) { report('HLS', `${data.type} / ${data.details}`, false); stop(); }
    });
    player.loadSource(source);
    player.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = source;
    start();
  } else { report('Player', 'navegador sem suporte a HLS', false); stop(); return; }
  timer = setTimeout(() => {
    report('Teste encerrado', confirmed ? 'reprodução confirmada; conexão encerrada automaticamente' : 'nenhum avanço confirmado em 30 segundos', confirmed);
    stop();
  }, 30000);
});
window.addEventListener('pagehide', stop);
