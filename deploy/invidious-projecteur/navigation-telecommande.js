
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
      let target = items[0];
      if (items.includes(current)) {
        target = null;
        const box = current.getBoundingClientRect();
        const [horizontal, vertical] = direction;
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
