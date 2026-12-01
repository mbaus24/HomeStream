
// HomeStream : mode salon des pages de lecture Invidious.
(() => {
  if (location.pathname !== '/watch') return;
  function returnToList() {
    let referrer;
    try { referrer = new URL(document.referrer); } catch {}
    const sharedVideo = referrer?.pathname === '/salon.html' && referrer.searchParams.has('video');
    if (!sharedVideo && referrer?.origin === location.origin && history.length > 1 &&
        /^(?:\/$|\/salon\.html$|\/feed\/|\/search(?:\/|$)|\/channel\/|\/playlist(?:\/|$)|\/hashtag\/)/.test(referrer.pathname)) {
      history.back();
    } else {
      location.replace('/salon.html');
    }
  }
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['Escape','Back','Backspace','GoBack','BrowserBack'].includes(event.key) &&
        ![8,461,10009].includes(event.keyCode)) return;
    if (event.target.closest?.('input, textarea, [contenteditable]') &&
        (event.key === 'Backspace' || event.keyCode === 8)) return;
    if (document.fullscreenElement && event.key === 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (document.fullscreenElement) document.exitFullscreen()?.catch(()=>{});
    else returnToList();
  },true);
  if (new URLSearchParams(location.search).get('listen') === '1') return;
  function start() {
    const stage = document.querySelector('#player-container');
    const contents = document.querySelector('#contents');
    const video = stage?.querySelector('video');
    if (!stage || !contents || !video) return;

    const player = window.videojs?.getPlayer('player');
    const active = player || video;
    const playing = () => player ? !player.paused() : !video.paused;
    const time = () => player ? player.currentTime() : video.currentTime;
    const duration = () => player ? player.duration() : video.duration;
    const ranges = () => player ? player.seekable() : video.seekable;
    const withMediaEvent = (event, handler) =>
      player ? player.on(event, handler) : video.addEventListener(event, handler);
    let cinema = false;
    let hideTimer;
    let previousSiblings = [];
    const toolbar = document.createElement('div');
    toolbar.className = 'salon-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Commandes de lecture');
    const buttons = document.createElement('div');
    buttons.className = 'salon-buttons';
    const progress = document.createElement('input');
    progress.className = 'salon-seek';
    progress.type = 'range';
    progress.min = 0;
    progress.max = 1000;
    progress.value = 0;
    progress.setAttribute('aria-label', 'Position dans la vidéo');
    let previewing = false;
    const message = document.createElement('p');
    message.className = 'salon-message';
    message.setAttribute('role', 'status');
    message.hidden = true;

    function button(label, action) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.addEventListener('click', action);
      return control;
    }
    function showMessage(text) {
      message.textContent = text;
      message.hidden = !text;
    }
    function updateState() {
      const isPlaying = playing();
      play.textContent = isPlaying ? 'Pause' : 'Lecture';
      play.dataset.playing = String(isPlaying);
      full.textContent = document.fullscreenElement === stage ? 'Quitter le plein écran' : 'Plein écran';
      if (!previewing) syncTimeline();
      reveal();
    }
    function reveal() {
      if (!cinema) return;
      toolbar.hidden = false;
      clearTimeout(hideTimer);
      if (!playing() || toolbar.contains(document.activeElement)) return;
      hideTimer = setTimeout(() => { toolbar.hidden = true; }, 3800);
    }
    function playVideo() {
      const result = active.play();
      result?.catch(() => {
        if (cinema) showMessage('Appuie sur Lecture pour démarrer.');
      });
    }
    function togglePlayback() {
      showMessage('');
      if (playing()) active.pause();
      else playVideo();
    }
    function toggleFullscreen() {
      showMessage('');
      if (document.fullscreenElement === stage) {
        document.exitFullscreen().catch(() => {});
      } else if (stage.requestFullscreen) {
        stage.requestFullscreen({navigationUI: 'hide'}).catch(() => {
          if (cinema) showMessage('Le navigateur a refusé le plein écran.');
        });
      } else {
        showMessage('Le navigateur ne propose pas le plein écran.');
      }
    }
    function seekTo(position) {
      const seekable = ranges();
      if (!Number.isFinite(position) || !seekable?.length) return;
      let target;
      for (let i = 0; i < seekable.length; i++) {
        const candidate = Math.max(seekable.start(i), Math.min(seekable.end(i), position));
        if (target === undefined || Math.abs(candidate - position) < Math.abs(target - position)) target = candidate;
      }
      if (player) player.currentTime(target);
      else video.currentTime = target;
      updateState();
    }
    function seek(delta) {
      seekTo((time() || 0) + delta);
    }
    function syncTimeline(position = time() || 0) {
      const end = duration();
      progress.hidden = !Number.isFinite(end) || end <= 0;
      if (progress.hidden) return;
      const ratio = Math.max(0, Math.min(1, position / end));
      progress.value = Math.round(ratio * 1000);
      progress.style.setProperty('--played', (ratio * 100) + '%');
      progress.setAttribute('aria-valuetext', Math.floor(position / 60) + ' min ' + Math.floor(position % 60) + ' s');
    }
    progress.addEventListener('input', () => {
      previewing = true;
      syncTimeline(Number(progress.value) / 1000 * duration());
    });
    progress.addEventListener('change', () => {
      previewing = false;
      seekTo(Number(progress.value) / 1000 * duration());
    });
    progress.addEventListener('blur', () => {
      previewing = false;
      syncTimeline();
    });
    function enableCinema() {
      cinema = true;
      const siblings = Array.from(contents.children).filter(node => node !== stage && !node.contains(stage));
      previousSiblings = siblings.filter(node => !node.inert);
      for (const node of previousSiblings) node.inert = true;
      document.body.classList.add('homestream-cinema');
      reopen.hidden = true;
      stage.focus({preventScroll: true});
      updateState();
    }
    function showDetails() {
      cinema = false;
      clearTimeout(hideTimer);
      const exit = document.fullscreenElement === stage
        ? document.exitFullscreen().catch(() => {}) : Promise.resolve();
      for (const node of previousSiblings) node.inert = false;
      document.body.classList.remove('homestream-cinema');
      toolbar.hidden = true;
      message.hidden = true;
      reopen.hidden = false;
      exit.then(() => reopen.focus());
    }

    function handleKeys(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!cinema) {
        if ((event.key === 'Enter' || event.keyCode === 13) && document.activeElement === reopen) {
          event.preventDefault();
          if (!event.repeat) enableCinema();
        }
        return;
      }
      const key = ({13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'})[event.keyCode] || event.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(key)) return;
      const focused = document.activeElement;
      if (focused === progress && (key === 'Enter' || key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
        play.focus();
        return;
      }
      if (choices.includes(focused) && (key === 'Enter' || key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) focused.click();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (key === 'ArrowDown') {
        reveal();
        (focused === progress || progress.hidden ? play : progress).focus();
        clearTimeout(hideTimer);
      } else if (key === 'ArrowUp') {
        if (choices.includes(focused) && !progress.hidden) {
          progress.focus();
          return;
        }
        stage.focus({preventScroll: true});
        if (playing()) toolbar.hidden = true;
      } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const forward = key === 'ArrowLeft' ? -1 : 1;
        const index = choices.indexOf(focused);
        if (focused === progress) seek(Math.max(30, duration() * .05) * forward);
        else if (index < 0) seek(10 * forward);
        else choices[Math.max(0, Math.min(choices.length - 1, index + forward))].focus();
      } else if (!document.fullscreenElement && stage.dataset.fullscreenTried !== 'true') {
        if (event.repeat) return;
        stage.dataset.fullscreenTried = 'true';
        if (!playing()) playVideo();
        toggleFullscreen();
      } else if (!event.repeat) togglePlayback();
    }

    const back = button('Retour', returnToList);
    const play = button('Lecture', togglePlayback);
    const full = button('Plein écran', toggleFullscreen);
    const details = button('Détails', showDetails);
    const choices = [back, play, full, details];
    for (const [index, control] of ['back', 'play', 'fullscreen', 'details'].entries()) {
      choices[index].dataset.control = control;
    }
    const reopen = button('Mode salon', enableCinema);
    reopen.className = 'salon-reopen';
    stage.before(reopen);
    stage.tabIndex = 0;
    stage.setAttribute('aria-label', 'Lecteur vidéo en mode salon');
    buttons.append(...choices);
    toolbar.append(progress, buttons);
    stage.append(toolbar, message);
    stage.addEventListener('pointermove', reveal);
    toolbar.addEventListener('focusin', () => clearTimeout(hideTimer));
    toolbar.addEventListener('focusout', () => requestAnimationFrame(reveal));
    document.addEventListener('keydown', handleKeys, true);
    document.addEventListener('fullscreenchange', updateState);
    for (const event of ['play', 'pause', 'loadedmetadata', 'durationchange']) withMediaEvent(event, updateState);
    const historyKey = 'homestream.yt.watched.v1';
    const watchedId = new URLSearchParams(location.search).get('v');
    let remembered = false;
    function rememberViewing() {
      if (remembered || !/^[A-Za-z0-9_-]{11}$/.test(watchedId || '')) return;
      let seconds = 0;
      for (let index = 0; index < video.played.length; index++) {
        seconds += video.played.end(index) - video.played.start(index);
      }
      if (seconds < 15) return;
      remembered = true;
      try {
        const previous = JSON.parse(localStorage.getItem(historyKey) || '[]');
        const history = Array.isArray(previous) ? previous : [];
        localStorage.setItem(historyKey,JSON.stringify([watchedId,...history.filter(id=>id!==watchedId)].slice(0,30)));
      } catch {}
    }
    withMediaEvent('timeupdate', () => {
      rememberViewing();
      if (!previewing) syncTimeline();
    });
    withMediaEvent('error', () => { if (cinema) showMessage('Vidéo indisponible. Ouvre Détails pour consulter le lecteur.'); });
    enableCinema();
    if (!playing()) playVideo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
