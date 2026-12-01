'use strict';
const key = 'homestream.phone';
const pair = document.querySelector('#pair');
const send = document.querySelector('#send');
const shortcut = document.querySelector('#shortcut');
const shortcutToken = document.querySelector('#shortcut-token');
const statusNode = document.querySelector('#share-status');
let token = '';
try { token = localStorage.getItem(key) || ''; } catch {}

function show() {
  pair.hidden = !!token;
  send.hidden = !token;
  shortcut.hidden = !token;
  shortcutToken.value = token ? 'Bearer ' + token : '';
  if (!token) {
    shortcut.open = false;
    shortcutToken.type = 'password';
    document.querySelector('#toggle-token').textContent = 'Afficher';
  }
}
function remember(value) {
  token = value;
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {}
  show();
}
async function post(path, data, authorization) {
  const headers = {'Content-Type': 'application/json'};
  if (authorization) headers.Authorization = 'Bearer ' + authorization;
  const result = await fetch(path, {method: 'POST', headers, body: JSON.stringify(data)});
  return {status: result.status, body: await result.json()};
}
document.querySelector('#toggle-token').addEventListener('click', event => {
  const showValue = shortcutToken.type === 'password';
  shortcutToken.type = showValue ? 'text' : 'password';
  event.currentTarget.textContent = showValue ? 'Masquer' : 'Afficher';
  if (showValue) shortcutToken.select();
});
pair.addEventListener('submit', async event => {
  event.preventDefault();
  const button = pair.querySelector('button');
  button.disabled = true;
  statusNode.textContent = 'Association en cours…';
  try {
    const response = await post('/api/share/pair', {code: document.querySelector('#code').value});
    if (response.status !== 200) {
      statusNode.textContent = 'Code incorrect, expiré ou déjà utilisé. Vérifie le code sur le projecteur.';
      return;
    }
    remember(response.body.token);
    statusNode.textContent = 'Téléphone associé.';
    document.querySelector('#link').focus();
  } catch {
    statusNode.textContent = 'HomeStream est injoignable.';
  } finally { button.disabled = false; }
});
send.addEventListener('submit', async event => {
  event.preventDefault();
  const button = send.querySelector('button');
  button.disabled = true;
  statusNode.textContent = 'Envoi au projecteur…';
  try {
    const response = await post('/api/share/youtube', {url: document.querySelector('#link').value}, token);
    if (response.status === 401) {
      remember('');
      statusNode.textContent = 'Associe de nouveau ce téléphone au projecteur.';
    } else if (response.status === 409) {
      statusNode.textContent = 'Le projecteur reçoit déjà une commande. Réessaie dans un instant.';
    } else if (response.status === 400) {
      statusNode.textContent = 'Colle un lien vers une vidéo YouTube.';
    } else if (response.status === 202) {
      statusNode.textContent = 'Lien envoyé. Si la vidéo attend, appuie sur OK sur le projecteur.';
    } else {
      statusNode.textContent = 'Projecteur injoignable. Vérifie qu’il est allumé.';
    }
  } catch {
    statusNode.textContent = 'HomeStream est injoignable.';
  } finally { button.disabled = false; }
});
show();

const shared = new URLSearchParams(location.hash.slice(1));
const suppliedCode = shared.get('code');
const suppliedLink = (shared.get('url') || '').trim();
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
if (suppliedLink && suppliedLink.length <= 1800) {
  document.querySelector('#link').value = suppliedLink;
  if (token) send.querySelector('button').focus();
}
if (!token && suppliedCode && /^[0-9]{8}$/.test(suppliedCode)) {
  document.querySelector('#code').value = suppliedCode;
  pair.querySelector('button').focus();
}
