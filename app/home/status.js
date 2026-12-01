'use strict';

const results = document.querySelector('#service-results');
const refreshButton = document.querySelector('#refresh-services');
const note = document.querySelector('#status');
const labels = {
  ready: 'Répond',
  setup_required: 'Configuration à terminer',
  unreachable: 'Injoignable',
  unexpected_http: 'Réponse inattendue'
};
let refreshing = false;

async function refreshServices() {
  if (refreshing) return;
  refreshing = true;
  refreshButton.setAttribute('aria-busy', 'true');
  note.textContent = 'Vérification depuis le NAS…';
  try {
    const response = await fetch('/api/services/status', {cache: 'no-store'});
    if (!response.ok) throw new Error();
    const report = await response.json();
    const items = report.services.map(service => {
      const item = document.createElement('li');
      const title = document.createElement('span');
      const state = document.createElement('span');
      title.textContent = service.name;
      state.textContent = labels[service.state] || labels.unexpected_http;
      state.dataset.state = service.state;
      item.append(title, state);
      return item;
    });
    results.replaceChildren(...items);
    note.textContent = 'Dernière vérification à ' + new Date(report.checkedAt).toLocaleTimeString('fr-FR');
  } catch {
    note.textContent = 'La vérification a échoué. Utilise Actualiser pour réessayer.';
  } finally {
    refreshing = false;
    refreshButton.removeAttribute('aria-busy');
  }
}
refreshButton.addEventListener('click', refreshServices);
refreshServices();
