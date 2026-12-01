
// HomeStream : mode salon des pages de lecture Invidious.
(() => {
  if (location.pathname !== '/watch') return;
  document.documentElement.classList.add('homestream-player-page');
  let helpOpen = () => false;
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
    if (helpOpen()) return;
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
    let hideTimer;
    const icons = {
      back: '<svg viewBox="0 0 24 24"><path d="M10 19 3 12l7-7 1.4 1.4L6.8 11H21v2H6.8l4.6 4.6z"/></svg>',
      rewind: '<svg viewBox="0 0 24 24"><path d="M12 5V2L7 6.5 12 11V8a6 6 0 1 1-6 6H4a8 8 0 1 0 8-9z"/></svg>',
      play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
      forward: '<svg viewBox="0 0 24 24"><path d="M12 5V2l5 4.5L12 11V8a6 6 0 1 0 6 6h2a8 8 0 1 1-8-9z"/></svg>',
      fullscreen: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5v2H6v3zm16 0h-2V6h-3V4h5v5zM4 15h2v3h3v2H4zm14 3v-3h2v5h-5v-2z"/></svg>'
    };
    const toolbar = document.createElement('div');
    toolbar.className = 'salon-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Commandes de lecture');
    const playerBar = document.createElement('header');
    playerBar.className = 'salon-player-bar';
    const caption = document.createElement('h1');
    caption.className = 'salon-caption';
    caption.textContent = document.querySelector('h1')?.textContent.trim() || document.title;
    const timeline = document.createElement('div');
    timeline.className = 'salon-timeline';
    const elapsed = document.createElement('span');
    elapsed.className = 'salon-time';
    elapsed.textContent = '0:00';
    const progress = document.createElement('input');
    progress.className = 'salon-seek';
    progress.type = 'range';
    progress.min = 0;
    progress.max = 1000;
    progress.value = 0;
    progress.setAttribute('aria-label', 'Position dans la vidéo');
    let previewing = false;
    const total = document.createElement('span');
    total.className = 'salon-time';
    total.textContent = '0:00';
    timeline.append(elapsed, progress, total);
    const buttons = document.createElement('div');
    buttons.className = 'salon-buttons';
    const message = document.createElement('p');
    message.className = 'salon-message';
    message.setAttribute('role', 'status');
    message.hidden = true;

    function button(label, glyph, action) {
      const control = document.createElement('button');
      control.type = 'button';
      control.setAttribute('aria-label', label);
      const icon = document.createElement('span');
      icon.className = 'salon-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = icons[glyph];
      const text = document.createElement('span');
      text.className = 'salon-label';
      text.textContent = label;
      control.append(icon, text);
      control.addEventListener('click', action);
      return control;
    }
    function setIcon(control, glyph) {
      control.querySelector('.salon-icon').innerHTML = icons[glyph];
    }
    function formatTime(value) {
      if (!Number.isFinite(value) || value < 0) return '0:00';
      const seconds = Math.floor(value);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      const rest = seconds % 60;
      return (hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes)) + ':' +
        String(rest).padStart(2, '0');
    }
    function updateTimes() {
      elapsed.textContent = formatTime(time() || 0);
      const end = duration();
      total.textContent = Number.isFinite(end) && end > 0 ? formatTime(end) : '0:00';
    }
    function showMessage(text) {
      message.textContent = text;
      message.hidden = !text;
    }
    function updateState() {
      const isPlaying = playing();
      setIcon(play, isPlaying ? 'pause' : 'play');
      play.querySelector('.salon-label').textContent = isPlaying ? 'Pause' : 'Lecture';
      play.dataset.playing = String(isPlaying);
      const label = document.fullscreenElement === stage ? 'Quitter' : 'Plein écran';
      full.querySelector('.salon-label').textContent = label;
      full.setAttribute('aria-label', label);
      if (!previewing) syncTimeline();
      updateTimes();
      if (!isPlaying) reveal();
    }
    function reveal() {
      toolbar.hidden = false;
      clearTimeout(hideTimer);
      if (!playing() || toolbar.contains(document.activeElement)) return;
      hideTimer = setTimeout(() => { toolbar.hidden = true; }, 3800);
    }
    function playVideo() {
      const result = active.play();
      result?.catch(() => {
        showMessage('Appuie sur Lecture pour démarrer.');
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
          showMessage('Le navigateur a refusé le plein écran.');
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
    function handleKeys(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const infoKey = event.key === 'Info' || event.keyCode === 457 ||
        event.key === 'ColorF3Blue' || event.keyCode === 406;
      if (help.open) {
        const closing = ['Escape', 'Back', 'Backspace', 'GoBack', 'BrowserBack'].includes(event.key) ||
          [8, 461, 10009].includes(event.keyCode) || infoKey;
        if (closing) {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) help.close();
          return;
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      if (infoKey) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) toggleHelp(true);
        return;
      }
      const key = ({13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'})[event.keyCode] || event.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(key)) return;
      const focused = document.activeElement;
      const available = choices.filter(control => control.getClientRects().length);
      if (focused === progress && (key === 'Enter' || key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
        play.focus();
        return;
      }
      if (available.includes(focused) && (key === 'Enter' || key === ' ')) {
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
        if (buttons.contains(focused) && !progress.hidden) {
          progress.focus();
          return;
        }
        if (focused === stage && !document.fullscreenElement) {
          back.focus();
          return;
        }
        stage.focus({preventScroll: true});
        if (playing()) toolbar.hidden = true;
      } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const step = key === 'ArrowLeft' ? -1 : 1;
        const index = available.indexOf(focused);
        if (focused === progress) seek(Math.max(30, duration() * .05) * step);
        else if (index < 0) seek(10 * step);
        else available[(index + step + available.length) % available.length].focus();
        reveal();
      } else if (!event.repeat) {
        togglePlayback();
        reveal();
      }
    }

    function pinQuality() {
      if (!player || typeof player.qualityLevels !== 'function') return;
      let levels;
      try { levels = Array.from(player.qualityLevels()); } catch { return; }
      if (!levels.length) return;
      const eligible = levels.filter(level => level.height > 0 && level.height <= 1080);
      const pool = eligible.length ? eligible : levels;
      const target = pool.reduce((best, level) => (level.height || 0) >= (best.height || 0) ? level : best);
      if (target.enabled && levels.filter(level => level.enabled).length === 1) return;
      for (const level of levels) level.enabled = level === target;
    }

    const help = document.createElement('dialog');
    help.className = 'homestream-help';
    help.setAttribute('aria-labelledby', 'salon-help-title');
    help.innerHTML = '<h2 id="salon-help-title">Lecture</h2><dl>' +
      '<dt>Flèches</dt><dd>Choisir un bouton ou avancer de 10 s</dd>' +
      '<dt>OK</dt><dd>Lecture ou pause</dd>' +
      '<dt>Bas</dt><dd>Choisir la barre. Gauche et droite avancent par grands sauts</dd>' +
      '<dt>Haut</dt><dd>Revenir à la vidéo ou atteindre la barre du haut</dd>' +
      '<dt>Retour</dt><dd>Revenir à la liste</dd>' +
      '<dt>Bleu · Info</dt><dd>Afficher cette aide</dd></dl>' +
      '<button type="button">Fermer</button>';
    stage.append(help);
    const helpClose = help.querySelector('button');
    let beforeHelp;
    function toggleHelp(open) {
      if (!open) { if (help.open) help.close(); return; }
      if (help.open) return;
      beforeHelp = document.activeElement;
      help.showModal();
      helpClose.focus();
    }
    helpClose.addEventListener('click', () => help.close());
    help.addEventListener('close', () => (beforeHelp || stage).focus({preventScroll: true}));
    helpOpen = () => help.open;

    const back = button('Retour', 'back', returnToList);
    const rewind = button('−10 s', 'rewind', () => seek(-10));
    const play = button('Lecture', 'play', togglePlayback);
    const forward = button('+10 s', 'forward', () => seek(10));
    const full = button('Plein écran', 'fullscreen', toggleFullscreen);
    const choices = [back, rewind, play, forward, full];
    const names = ['back', 'rewind', 'play', 'forward', 'fullscreen'];
    for (const [index, name] of names.entries()) choices[index].dataset.control = name;
    stage.tabIndex = 0;
    stage.setAttribute('aria-label', 'Lecteur vidéo en mode salon');
    buttons.append(rewind, play, forward);
    playerBar.append(back, caption, full);
    toolbar.append(timeline, buttons);
    stage.append(playerBar, toolbar, message);
    for (const node of contents.children) {
      if (node!==stage && !node.contains(stage)) node.inert = true;
    }
    document.body.classList.add('homestream-cinema');
    stage.addEventListener('pointermove', reveal);
    toolbar.addEventListener('focusin', () => clearTimeout(hideTimer));
    toolbar.addEventListener('focusout', () => requestAnimationFrame(reveal));
    document.addEventListener('keydown', handleKeys, true);
    document.addEventListener('fullscreenchange', () => {
      stage.focus({preventScroll:true});
      updateState();
    });
    for (const event of ['play', 'pause', 'loadedmetadata', 'durationchange']) withMediaEvent(event, updateState);
    withMediaEvent('loadedmetadata', pinQuality);
    withMediaEvent('playing', pinQuality);
    pinQuality();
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
      updateTimes();
    });
    withMediaEvent('error', () => showMessage('Vidéo indisponible. Réessaie ou utilise Retour.'));
    stage.focus({preventScroll:true});
    updateState();
    reveal();
    if (!playing()) playVideo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
