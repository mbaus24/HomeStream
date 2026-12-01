'use strict';
const query = new URLSearchParams(location.search);
const id = query.get('id') || '';
const series = query.get('series') || '';
const season = query.get('season') || '';
const page = query.get('page') || '0';
const back = document.querySelector('#back');
if (/^[a-f0-9-]{32,36}$/i.test(series) && /^[a-f0-9-]{32,36}$/i.test(season)) {
  back.href = '/series?' + new URLSearchParams({id: series, season, page});
  back.textContent = 'Retour aux épisodes';
}
const video = document.querySelector('#video');
const title = document.querySelector('#title');
const notice = document.querySelector('#notice');
const fallback = document.querySelector('#fallback');
const toggle = document.querySelector('#toggle');
const selector = document.querySelector('#track');
const subtitles = document.querySelector('#subtitles');
let subtitleTrack = null;
let current, reporting = Promise.resolve(), started = false, stopped = false, lastTime = 0;
const action = {'X-HomeStream-Action': 'catalog'};

async function prepare() {
  if (!/^[a-f0-9-]{32,36}$/i.test(id)) {
    notice.textContent = 'Titre introuvable.';
    return;
  }
  fallback.href += '#/details?id=' + encodeURIComponent(id);
  const response = await fetch('/api/jellyfin/prepare?id=' + encodeURIComponent(id), {
    method: 'POST', headers: action
  });
  if (!response.ok) {
    notice.textContent = response.status === 401
      ? 'Associe ton compte Jellyfin depuis la médiathèque.'
      : 'Lecture directe indisponible pour ce titre. Essaie dans Jellyfin.';
    return;
  }
  current = await response.json();
  title.textContent = current.name;
  video.hidden = false;
  document.querySelector('#play-actions').hidden = false;
  for (const track of current.subtitles || []) {
    subtitles.add(new Option(track.label, String(track.index)));
  }
  document.querySelector('#subtitles-label').hidden = subtitles.options.length < 2;
  video.src = current.stream;
  toggle.focus();
}

video.addEventListener('loadedmetadata', () => {
  if (current.position && current.position / 1e7 < video.duration) {
    video.currentTime = current.position / 1e7;
  }
  const tracks = video.audioTracks;
  if (!tracks || tracks.length < 2) return;
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    selector.add(new Option(track.label || track.language || 'Piste ' + (i + 1), i, false, track.enabled));
  }
  document.querySelector('#language').hidden = false;
});
selector.addEventListener('change', () => {
  for (let i = 0; i < video.audioTracks.length; i++) video.audioTracks[i].enabled = i === Number(selector.value);
});

subtitles.addEventListener('change', () => {
  if (subtitleTrack) subtitleTrack.remove();
  subtitleTrack = null;
  if (!subtitles.value) return;
  const track = current.subtitles.find(stream => String(stream.index) === subtitles.value);
  if (!track) return;
  const element = document.createElement('track');
  element.kind = 'subtitles';
  element.label = track.label;
  element.srclang = track.language;
  element.src = track.url;
  element.addEventListener('error', () => {
    if (subtitleTrack === element) notice.textContent = 'Cette piste de sous-titres est indisponible.';
  });
  video.append(element);
  subtitleTrack = element;
  element.track.mode = 'showing';
});

function send(event) {
  const args = new URLSearchParams({
    play: current.key, event, seconds: String(video.currentTime || 0), paused: video.paused ? '1' : '0'
  });
  reporting = reporting.then(() => fetch('/api/jellyfin/progress?' + args, {
    method: 'POST', headers: action, keepalive: true
  })).then(response => {
    if (!response.ok) throw new Error();
  }).catch(() => { notice.textContent = 'La progression n’a pas pu être enregistrée.'; });
  return reporting;
}

function stop() {
  if (!started || stopped) return reporting;
  stopped = true;
  return send('stop');
}

video.addEventListener('playing', () => {
  toggle.textContent = 'Pause';
  lastTime = performance.now();
  const event = started ? 'progress' : 'start';
  started = true;
  send(event);
});
video.addEventListener('pause', () => {
  toggle.textContent = 'Lire';
  if (started && !stopped && !video.ended) send('progress');
});
video.addEventListener('seeked', () => {
  if (started && !stopped) send('progress');
});
video.addEventListener('timeupdate', () => {
  if (started && !stopped && performance.now() - lastTime >= 10000) {
    lastTime = performance.now();
    send('progress');
  }
});
video.addEventListener('ended', stop);
video.addEventListener('error', () => {
  notice.textContent = 'Le projecteur n’a pas pu lire ce fichier. Essaie dans Jellyfin.';
});
toggle.addEventListener('click', () => {
  if (stopped) { location.reload(); return; }
  if (video.paused) video.play().catch(() => { notice.textContent = 'Lecture indisponible.'; });
  else video.pause();
});
document.querySelector('#full').addEventListener('click', () => {
  const fullscreen = video.requestFullscreen || video.webkitRequestFullscreen;
  if (fullscreen) fullscreen.call(video);
});
window.addEventListener('pagehide', stop);
document.querySelector('#back').addEventListener('click', async event => {
  if (!started || stopped) return;
  event.preventDefault();
  await stop();
  location.href = back.href;
});
prepare().catch(() => { notice.textContent = 'Jellyfin est momentanément indisponible.'; });
