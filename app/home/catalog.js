'use strict';
const connection = document.querySelector('#connection');
const pair = document.querySelector('#pair');
const search = document.querySelector('#search');
const disconnect = document.querySelector('#disconnect');
const results = document.querySelector('#results');
let pairing = false;

async function request(path, post = false) {
  const response = await fetch('/api/jellyfin/' + path, post ? {
    method: 'POST', headers: {'X-HomeStream-Action': 'catalog'}
  } : {cache: 'no-store'});
  if (!response.ok && response.status !== 401) throw new Error();
  return response.json();
}

function addSection(title, items) {
  const header = document.createElement('h2');
  header.textContent = title;
  results.append(header);
  if (!items.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Aucun titre.';
    results.append(empty);
    return;
  }
  const row = document.createElement('div');
  row.className = 'cards';
  for (const item of items) {
    const link = document.createElement('a');
    const target = ['Movie', 'Episode'].includes(item.type)
      ? '/player?id=' : '/series?id=';
    link.href = target + encodeURIComponent(item.id);
    link.textContent = item.series ? item.series + ' · ' + item.name : item.name;
    if (item.position || item.year) {
      const detail = document.createElement('small');
      detail.textContent = item.position ? 'Reprendre à ' + Math.floor(item.position / 600000000) + ' min' : item.year;
      link.append(detail);
    }
    row.append(link);
  }
  results.append(row);
}

async function load(query = '') {
  const data = await request('catalog' + (query ? '?q=' + encodeURIComponent(query) : ''));
  const connected = !data.state;
  pair.hidden = connected;
  disconnect.hidden = !connected;
  search.hidden = !connected;
  results.replaceChildren();
  if (!connected) {
    connection.textContent = 'Associe ton compte pour afficher ta médiathèque et tes vidéos en cours.';
    return;
  }
  connection.textContent = '';
  if (query) addSection('Résultats', data.results);
  else {
    addSection('Reprendre', data.resume);
    addSection('Films ajoutés récemment', data.movies);
    addSection('Séries ajoutées récemment', data.series);
  }
}

function failed() {
  connection.textContent = 'Jellyfin est momentanément indisponible.';
}

pair.addEventListener('click', async () => {
  if (pairing) return;
  pairing = true;
  try {
    let data = await request('start', true);
    if (data.state === 'ready') { await load(); return; }
    connection.textContent = 'Dans une session Jellyfin déjà connectée, ouvre Quick Connect et saisis ' + data.code + '.';
    for (let attempt = 0; attempt < 90; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      data = await request('poll', true);
      if (data.state === 'ready') { await load(); return; }
      if (data.state === 'expired') break;
    }
    connection.textContent = 'Code expiré. Choisis Associer pour réessayer.';
  } catch { failed(); }
  finally { pairing = false; }
});
search.addEventListener('submit', event => {
  event.preventDefault();
  load(document.querySelector('#query').value.trim()).catch(failed);
});
disconnect.addEventListener('click', async () => {
  try { await request('logout', true); await load(); pair.focus(); }
  catch { failed(); }
});
load().catch(failed);
