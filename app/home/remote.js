'use strict';
const remoteHelp = document.querySelector('#remote-help');
const getControls = () => Array.from((remoteHelp?.open ? remoteHelp : document)
  .querySelectorAll('a:not(.skip-link), button, input, select'))
  .filter(control => control.getClientRects().length && !control.disabled);
const focusControl = control => {
  control.focus({preventScroll:true});
  control.scrollIntoView({block:'nearest',inline:'nearest'});
};
let focusBeforeHelp;
function toggleHelp() {
  if (remoteHelp.open) { remoteHelp.close(); return; }
  focusBeforeHelp = document.activeElement;
  remoteHelp.showModal();
}
if (remoteHelp && typeof remoteHelp.showModal === 'function') {
  document.querySelector('#remote-help-button').addEventListener('click', toggleHelp);
  document.querySelector('#remote-help-close').addEventListener('click', toggleHelp);
  remoteHelp.addEventListener('close', () => focusBeforeHelp?.focus());
  document.addEventListener('keydown', event => {
    if (event.keyCode === 457 || event.key === 'Info') {
      event.preventDefault();
      toggleHelp();
      return;
    }
    if (remoteHelp.open) return;
    const zones = {
      403: '[aria-labelledby=library] .cards a',
      404: '[aria-labelledby=live] .cards button',
      405: '[aria-labelledby=streaming] .cards a',
      406: '#diagnostic-link',
      ColorF0Red: '[aria-labelledby=library] .cards a',
      ColorF1Green: '[aria-labelledby=live] .cards button',
      ColorF2Yellow: '[aria-labelledby=streaming] .cards a',
      ColorF3Blue: '#diagnostic-link'
    };
    const zone = zones[event.key] || zones[event.keyCode];
    const target = zone && document.querySelector(zone);
    if (target) { event.preventDefault(); focusControl(target); }
  });
}
const status = document.querySelector('#status');
let busy = false;
const services = Array.from(document.querySelectorAll('[data-service]'));
const lastServiceKey = 'homestream.last-service';

function rememberService(control) {
  try {
    localStorage.setItem(lastServiceKey, control.dataset.service);
  } catch {
    // La navigation reste disponible si le stockage est désactivé.
  }
}

function initialService() {
  try {
    const previous = localStorage.getItem(lastServiceKey);
    const service = previous === 'molotov' ? 'prime-video' : previous;
    return services.find(control => control.dataset.service === service);
  } catch {
    return undefined;
  }
}

for (const link of services.filter(control => control.matches('a'))) {
  link.addEventListener('click', () => rememberService(link));
}
function focusLauncher() {
  const target = initialService() || document.querySelector('[data-initial-focus]') || getControls()[0];
  if (target) focusControl(target);
}
focusLauncher();
window.addEventListener('pageshow', event => {
  if (event.persisted) focusLauncher();
});

const remoteDirections = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
const legacyKeys = {13:'Enter', 37:'ArrowLeft', 38:'ArrowUp', 39:'ArrowRight', 40:'ArrowDown'};
const tvLauncher = document.body.classList.contains('launcher-projector');
if (tvLauncher) {
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('a, button, input, select')) event.preventDefault();
  });
}

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  const key = legacyKeys[event.keyCode] || event.key;
  const selected = document.activeElement;
  if (key === 'Enter' && getControls().includes(selected) && selected.matches('a, button')) {
    event.preventDefault();
    if (!event.repeat) selected.click();
    return;
  }
  const direction = remoteDirections[key];
  if (!direction) return;
  const controls = getControls();
  if (!controls.length) return;
  event.preventDefault();
  const current = document.activeElement;
  if (!controls.includes(current)) { controls[0].focus(); return; }
  const from = current.getBoundingClientRect();
  const [x, y] = direction;
  const onTile = services.includes(current);
  let target, best = Infinity;
  let foundTile = false;
  for (const control of controls) {
    if (control === current) continue;
    const to = control.getBoundingClientRect();
    const dx = to.left - from.left + (to.width - from.width) / 2;
    const dy = to.top - from.top + (to.height - from.height) / 2;
    const forward = dx * x + dy * y;
    if (forward <= 2) continue;
    const score = forward + 3 * Math.abs(dx * y - dy * x);
    const isTile = onTile && services.includes(control);
    if ((isTile && !foundTile) || (isTile === foundTile && score < best)) {
      best = score;
      target = control;
      foundTile = isTile;
    }
  }
  if (target) focusControl(target);
});

for (const button of document.querySelectorAll('button[data-app]')) {
  button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    status.textContent = 'Ouverture de ' + button.textContent + '…';
    try {
      const response = await fetch(button.dataset.app, {
        method: 'POST',
        headers: {'X-HomeStream-Action': 'launch'}
      });
      if (!response.ok) throw new Error();
      if (button.dataset.service) rememberService(button);
      status.textContent = 'Commande envoyée.';
    } catch {
      status.textContent = 'Ouverture indisponible. Essaie depuis le projecteur ou le menu VIDAA.';
    } finally {
      busy = false;
    }
  });
}
