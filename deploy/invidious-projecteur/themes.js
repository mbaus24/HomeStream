'use strict';
var toggle_theme = document.getElementById('toggle_theme');
toggle_theme.href = 'javascript:void(0)';

const STORAGE_KEY_THEME = 'dark_mode';
const THEME_DARK = 'dark';
const THEME_LIGHT = 'light';

// TODO: theme state controlled by system
toggle_theme.addEventListener('click', function () {
    const isDarkTheme = helpers.storage.get(STORAGE_KEY_THEME) === THEME_DARK;
    const newTheme = isDarkTheme ? THEME_LIGHT : THEME_DARK;
    setTheme(newTheme);
    helpers.storage.set(STORAGE_KEY_THEME, newTheme);
    helpers.xhr('GET', '/toggle_theme?redirect=false', {}, {});
});

/** @param {THEME_DARK|THEME_LIGHT} theme */
function setTheme(theme) {
    // By default body element has .no-theme class that uses OS theme via CSS @media rules
    // It rewrites using hard className below
    if (theme === THEME_DARK) {
        toggle_theme.children[0].className = 'icon ion-ios-sunny';
        document.body.className = 'dark-theme';
    } else if (theme === THEME_LIGHT) {
        toggle_theme.children[0].className = 'icon ion-ios-moon';
        document.body.className = 'light-theme';
    } else {
        document.body.className = 'no-theme';
    }
}

// Handles theme change event caused by other tab
addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY_THEME)
        setTheme(helpers.storage.get(STORAGE_KEY_THEME));
});

// Set theme from preferences on page load
addEventListener('DOMContentLoaded', function () {
    const prefTheme = document.getElementById('dark_mode_pref').textContent;
    if (prefTheme) {
        setTheme(prefTheme);
        helpers.storage.set(STORAGE_KEY_THEME, prefTheme);
    }
});


// HomeStream : retire les Shorts connus et masque les autres vidéos très courtes.
(() => {
  function prepareShorts() {
    const contents = document.querySelector('#contents');
    if (!contents) return;
    const tagged = /^\/shorts\/|^\/hashtag\/shorts(?:[/?#]|$)/i;
    const hashtag = /(?:^|[\s(])#(?:youtube)?shorts\b/i;
    for (const card of contents.querySelectorAll('.pure-u-1.pure-u-md-1-4')) {
      const links = [...card.querySelectorAll('a[href]')];
      const isShort = links.some(link => tagged.test(link.getAttribute('href')) ||
        (link.getAttribute('href').startsWith('/watch?') && hashtag.test(link.textContent)));
      if (isShort) {
        card.classList.add('homestream-short-card');
        continue;
      }
      if (!links.some(link => link.getAttribute('href').startsWith('/watch?'))) continue;
      const duration = card.querySelector('.length')?.textContent.trim();
      if (!duration || !/^\d{1,2}:[0-5]\d$/.test(duration)) continue;
      const [minutes, seconds] = duration.split(':').map(Number);
      const total = minutes * 60 + seconds;
      if (total > 0 && total <= 180) {
        card.classList.add('homestream-brief-card');
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prepareShorts, {once:true});
  else prepareShorts();
})();

// HomeStream: navigation directionnelle dans les listes Invidious.
(() => {
  const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  const controls = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary';
  const protectedControls = 'input, select, textarea, [contenteditable], [role="slider"], .video-js';
  const listPages = /^(?:\/$|\/feed\/|\/search(?:\/|$)|\/channel\/|\/playlist(?:\/|$)|\/hashtag\/|\/subscription_manager(?:\/|$))/;

  const salon = '/salon.html';
  const home = 'http://192.168.1.10:8772/?salon=1&direct=1';
  const keys = {13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'};
  function start() {
    const contents = document.querySelector('#contents');
    if (!contents) return;
    const back = document.createElement('a');
    back.href = salon;
    back.className = 'homestream-back';
    back.textContent = /^en\b/i.test(navigator.language) ? 'Back to YouTube' : 'Retour à YouTube';
    contents.prepend(back);
    if (location.pathname !== '/watch') window.addEventListener('keydown', event => {
      if (document.querySelector('dialog.homestream-help')?.open) return;
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          event.altKey || event.ctrlKey || event.metaKey || document.fullscreenElement) return;
      const backKey = ['Escape','Back','Backspace','GoBack','BrowserBack'].includes(event.key) ||
        [8,461,10009].includes(event.keyCode);
      const editing = event.target.closest?.('input, textarea, [contenteditable]');
      if (!backKey || (editing && (event.key === 'Backspace' || event.keyCode === 8))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (editing) { back.focus(); return; }
      let referrer;
      try { referrer = new URL(document.referrer); } catch {}
      if (referrer?.origin === location.origin && history.length > 1 &&
          (referrer.pathname === salon || listPages.test(referrer.pathname))) history.back();
      else location.replace(location.pathname === '/' ? home : salon);
    },true);
    if (!listPages.test(location.pathname)) return;
    document.body.classList.add('homestream-list');
    const onSubscriptions = location.pathname === '/feed/subscriptions';
    back.textContent = /^en\b/i.test(navigator.language) ? 'For you' : 'Pour toi';
    const bar = document.createElement('nav');
    bar.className = 'homestream-list-nav';
    bar.setAttribute('aria-label','YouTube');
    bar.append(back);
    const subscriptions = document.createElement('a');
    subscriptions.href = '/salon.html?abonnements=1';
    subscriptions.textContent = /^en\b/i.test(navigator.language) ? 'Subscriptions' : 'Abonnements';
    if (onSubscriptions) subscriptions.setAttribute('aria-current','page');
    bar.append(subscriptions);
    contents.prepend(bar);
    for (const link of contents.querySelectorAll('a[href^="/watch?"]')) {
      const href = link.getAttribute('href');
      if (!/[?&]quality_dash=/.test(href)) link.setAttribute('href', href + '&quality_dash=1080');
    }

    const savedKey = 'homestream.invidious.return';
    const visibleWatchLinks = () => [...contents.querySelectorAll('a[href^="/watch?"]')]
      .filter(link => link.tabIndex >= 0 && link.getClientRects().length);
    function restoreSelection() {
      let selection;
      try { selection = JSON.parse(sessionStorage.getItem(savedKey)); } catch {}
      if (selection?.page !== location.pathname + location.search) return false;
      const previous = visibleWatchLinks().find(link => link.href === selection.video);
      if (!previous) return false;
      previous.focus({preventScroll: true});
      previous.scrollIntoView({block: 'nearest', inline: 'nearest'});
      return true;
    }
    contents.addEventListener('click', event => {
      const link = event.target.closest('a[href^="/watch?"]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      try {
        sessionStorage.setItem(savedKey, JSON.stringify({
          page: location.pathname + location.search, video: link.href
        }));
      } catch {}
    });
    if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') restoreSelection();
    window.addEventListener('pageshow', event => { if (event.persisted) restoreSelection(); });

    contents.addEventListener('keydown', move);
    document.addEventListener('keydown', event => {
      if (event.target === document.body) move(event);
    });

    function move(event) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const key = keys[event.keyCode] || event.key;
      if (event.target.matches('.searchbar input[type="search"]')) {
        const leaveUp = key === 'ArrowUp';
        if (!leaveUp && key !== 'ArrowDown') return;
        const form = event.target.closest('form');
        const searchButton = form?.querySelector('button[type="submit"]');
        const target = leaveUp ? back : visibleWatchLinks()[0] || searchButton || back;
        event.preventDefault();
        target.focus({preventScroll: true});
        target.scrollIntoView({block: 'nearest', inline: 'nearest'});
        return;
      }
      if (event.target.closest(protectedControls)) return;
      const direction = directions[key];
      const selected = document.activeElement;
      if (key === 'Enter' &&
          selected.matches('a[href], button:not([disabled]), summary') && contents.contains(selected)) {
        event.preventDefault();
        if (!event.repeat) selected.click();
        return;
      }
      if (!direction) return;
      const items = [...contents.querySelectorAll(controls)].filter(element =>
        element.tabIndex >= 0 && element.getClientRects().length && !element.closest('[inert]'));
      const current = document.activeElement;
      if (!items.length) return;
      let target = null;
      const box = current.getBoundingClientRect();
      const [horizontal, vertical] = direction;
      if (box.width || box.height) {
        let best = Infinity;
        let foundVideo = false;
        const preferVideo = vertical !== 0 && current.matches('a[href^="/watch?"]');
        for (const item of items) {
          if (item === current) continue;
          const next = item.getBoundingClientRect();
          const x = next.left - box.left + (next.width - box.width) / 2;
          const y = next.top - box.top + (next.height - box.height) / 2;
          const ahead = x * horizontal + y * vertical;
          if (ahead <= 2) continue;
          const score = ahead + 3 * Math.abs(x * vertical - y * horizontal);
          const isVideo = preferVideo && item.matches('a[href^="/watch?"]');
          if ((isVideo && !foundVideo) || (isVideo === foundVideo && score < best)) {
            target = item;
            best = score;
            foundVideo = isVideo;
          }
        }
      }
      if (!target && !contents.contains(current)) target = items[0];
      if (target) {
        event.preventDefault();
        target.focus({preventScroll: true});
        target.scrollIntoView({block: 'nearest', inline: 'nearest'});
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();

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
    if (helpOpen()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (document.fullscreenElement) document.exitFullscreen()?.catch(()=>{});
    else returnToList();
  },true);
  if (new URLSearchParams(location.search).get('listen') === '1') return;
  let helpOpen = () => false;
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
    const icons = {
      back: '<svg viewBox="0 0 24 24"><path d="M10 19 3 12l7-7 1.4 1.4L6.8 11H21v2H6.8l4.6 4.6z"/></svg>',
      rewind: '<svg viewBox="0 0 24 24"><path d="M12 5V2L7 6.5 12 11V8a6 6 0 1 1-6 6H4a8 8 0 1 0 8-9z"/></svg>',
      play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
      forward: '<svg viewBox="0 0 24 24"><path d="M12 5V2l5 4.5L12 11V8a6 6 0 1 0 6 6h2a8 8 0 1 1-8-9z"/></svg>',
      fullscreen: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5v2H6v3zm16 0h-2V6h-3V4h5v5zM4 15h2v3h3v2H4zm14 3v-3h2v5h-5v-2z"/></svg>',
      details: '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"/></svg>'
    };
    const toolbar = document.createElement('div');
    toolbar.className = 'salon-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Commandes de lecture');
    const caption = document.createElement('p');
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
      reveal();
    }
    function showDetails() {
      cinema = false;
      if (help.open) help.close();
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
        const step = key === 'ArrowLeft' ? -1 : 1;
        const index = choices.indexOf(focused);
        if (focused === progress) seek(Math.max(30, duration() * .05) * step);
        else if (index < 0) seek(10 * step);
        else choices[(index + step + choices.length) % choices.length].focus();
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
      '<dt>Haut</dt><dd>Masquer la barre</dd>' +
      '<dt>Retour</dt><dd>Revenir à la liste</dd>' +
      '<dt>Bleu · Info</dt><dd>Afficher cette aide</dd></dl>' +
      '<button type="button">Fermer</button>';
    document.body.append(help);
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
    const details = button('Détails', 'details', showDetails);
    const choices = [back, rewind, play, forward, full, details];
    const names = ['back', 'rewind', 'play', 'forward', 'fullscreen', 'details'];
    for (const [index, name] of names.entries()) choices[index].dataset.control = name;
    const reopen = button('Mode salon', 'play', enableCinema);
    reopen.className = 'salon-reopen';
    stage.before(reopen);
    stage.tabIndex = 0;
    stage.setAttribute('aria-label', 'Lecteur vidéo en mode salon');
    buttons.append(...choices);
    toolbar.append(caption, timeline, buttons);
    stage.append(toolbar, message);
    stage.addEventListener('pointermove', reveal);
    toolbar.addEventListener('focusin', () => clearTimeout(hideTimer));
    toolbar.addEventListener('focusout', () => requestAnimationFrame(reveal));
    document.addEventListener('keydown', handleKeys, true);
    document.addEventListener('fullscreenchange', updateState);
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
    withMediaEvent('error', () => { if (cinema) showMessage('Vidéo indisponible. Ouvre Détails pour consulter le lecteur.'); });
    enableCinema();
    if (!playing()) playVideo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();

// HomeStream : raccourcis couleur, aide et focus initial dans les listes.
(() => {
  if (location.pathname === '/watch') return;
  const home = 'http://192.168.1.10:8772/?salon=1&direct=1';
  const keys = {13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'};
  const arrows = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  const isClose = e => ['Escape','Back','Backspace','GoBack','BrowserBack'].includes(e.key) || [8,461,10009].includes(e.keyCode);
  const isInfo = e => e.key === 'Info' || e.keyCode === 457;
  const isBlue = e => e.key === 'ColorF3Blue' || e.keyCode === 406;
  function start() {
    const contents = document.querySelector('#contents');
    if (!contents) return;
    const nav = contents.querySelector('.homestream-list-nav');
    const hints = document.createElement('p');
    hints.className = 'homestream-hints';
    hints.setAttribute('aria-hidden', 'true');
    hints.innerHTML = '<span><i class="hs-red"></i>Accueil</span>' +
      '<span><i class="hs-green"></i>Abonnements</span>' +
      '<span><i class="hs-yellow"></i>Recherche</span>' +
      '<span><i class="hs-blue"></i>Aide</span>';
    if (nav) nav.after(hints); else contents.prepend(hints);

    const help = document.createElement('dialog');
    help.className = 'homestream-help';
    help.setAttribute('aria-labelledby', 'hs-help-title');
    help.innerHTML = '<h2 id="hs-help-title">Télécommande</h2><dl>' +
      '<dt>Flèches</dt><dd>Déplacer la sélection</dd>' +
      '<dt>OK</dt><dd>Ouvrir la vidéo ou la chaîne</dd>' +
      '<dt>Retour</dt><dd>Revenir en arrière</dd>' +
      '<dt>Rouge</dt><dd>Accueil HomeStream</dd>' +
      '<dt>Vert</dt><dd>Abonnements</dd>' +
      '<dt>Jaune</dt><dd>Champ de recherche</dd>' +
      '<dt>Bleu · Info</dt><dd>Afficher cette aide</dd></dl>' +
      '<button type="button">Fermer</button>';
    document.body.append(help);
    const close = help.querySelector('button');
    let before;
    function toggle(open) {
      if (!open) { if (help.open) help.close(); return; }
      if (help.open) return;
      before = document.activeElement;
      help.showModal();
      close.focus();
    }
    close.addEventListener('click', () => help.close());
    help.addEventListener('close', () => before?.focus());

    addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229 ||
          event.altKey || event.ctrlKey || event.metaKey) return;
      if (help.open) {
        if (isClose(event) || isInfo(event) || isBlue(event)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (!event.repeat) help.close();
          return;
        }
        if (arrows.includes(keys[event.keyCode] || event.key)) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      if (event.key === 'ColorF0Red' || event.keyCode === 403) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) location.assign(home);
        return;
      }
      if (event.key === 'ColorF1Green' || event.keyCode === 404) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) location.assign('/salon.html?abonnements=1');
        return;
      }
      if (event.key === 'ColorF2Yellow' || event.keyCode === 405) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const field = document.querySelector('.searchbar input[type="search"]');
        if (field) field.focus();
        else location.assign('/search');
        return;
      }
      if (isBlue(event) || isInfo(event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) toggle(true);
      }
    }, true);

    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const watchLinks = [...contents.querySelectorAll('a[href^="/watch?"]')]
        .filter(link => link.getClientRects().length);
      const first = watchLinks.find(link => link.tabIndex >= 0) || watchLinks[0];
      if (!first) return;
      first.focus({preventScroll: true});
      first.scrollIntoView({block: 'nearest', inline: 'nearest'});
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
