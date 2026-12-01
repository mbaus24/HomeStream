'use strict';
const query = new URLSearchParams(location.search);
const series = query.get('id') || '';
const season = query.get('season') || '';
const page = query.get('page') || '0';
const title = document.querySelector('#series-title');
const seriesStatus = document.querySelector('#series-status');
const back = document.querySelector('#back-series');
const body = document.querySelector('#series-items');
const pages = document.querySelector('#episode-pages');

function seriesUrl(extra = {}) {
  return '/series?' + new URLSearchParams({id: series, ...extra});
}

function addLink(parent, label, href, detail) {
  const link = document.createElement('a');
  link.textContent = label;
  link.href = href;
  if (detail) {
    const text = document.createElement('small');
    text.textContent = detail;
    link.append(text);
  }
  parent.append(link);
}

async function loadSeries() {
  const response = await fetch('/api/jellyfin/series?' + new URLSearchParams({id: series, season, page}), {cache: 'no-store'});
  if (!response.ok) {
    seriesStatus.textContent = response.status === 401
      ? 'Associe ton compte Jellyfin depuis la médiathèque.'
      : response.status === 404 || response.status === 400
        ? 'Série ou saison introuvable.' : 'Jellyfin est momentanément indisponible.';
    return;
  }
  const data = await response.json();
  title.textContent = data.season ? data.name + ' · ' + data.season : data.name;
  if (season) {
    back.textContent = 'Retour aux saisons';
    back.href = seriesUrl();
  }
  if (!data.items.length) seriesStatus.textContent = season ? 'Aucun épisode.' : 'Aucune saison.';
  for (const item of data.items) {
    if (!season) {
      addLink(body, item.name, seriesUrl({season: item.id}));
      continue;
    }
    const href = '/player?' + new URLSearchParams({id: item.id, series, season, page});
    const label = item.number == null ? item.name : item.number + '. ' + item.name;
    const detail = item.position ? 'Reprendre à ' + Math.floor(item.position / 600000000) + ' min'
      : item.played ? 'Vu' : '';
    addLink(body, label, href, detail);
  }
  if (data.page > 0) addLink(pages, 'Épisodes précédents', seriesUrl({season, page: data.page - 1}));
  if (data.more) addLink(pages, 'Épisodes suivants', seriesUrl({season, page: data.page + 1}));
  pages.hidden = !pages.children.length;
}
loadSeries().catch(() => { seriesStatus.textContent = 'Jellyfin est momentanément indisponible.'; });
