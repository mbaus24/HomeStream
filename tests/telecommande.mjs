// Banc d'essai « télécommande » HomeStream.
// Ouvre les interfaces dans un Chromium headless au format 1920 × 1080 et
// simule les touches de la télécommande Hisense (flèches, OK, Retour, couleurs, Info).
//
// Lancement :
//   LD_LIBRARY_PATH=/var/tmp/chromedeps/lib/usr/lib/x86_64-linux-gnu \
//   /var/tmp/node-v20.18.1-linux-x64/bin/node ~/homestream/tests/telecommande.mjs
//
// Prérequis : applications homestream (8772), invidious (8773), privch (8774)
// et Jellyfin (8096) démarrées. Chromium headless et ses bibliothèques sont
// installés sous /var/tmp (voir tests/README.md).

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire('/var/tmp/pptr/package.json');
const puppeteer = require('puppeteer-core');

const CHROME = '/var/tmp/pptr/browsers/chrome-headless-shell/linux-158.0.8127.88/chrome-headless-shell-linux64/chrome-headless-shell';
const LIBS = '/var/tmp/chromedeps/lib/usr/lib/x86_64-linux-gnu';
const SHOTS = '/var/tmp/hs-tests';
const HOME = 'http://192.168.1.10:8772/';
const YT = 'http://192.168.1.10:8773';
const TWITCH = 'http://192.168.1.10:8774';
const JELLYFIN = 'http://192.168.1.10:8096/web/index.html';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'OK  ' : 'ÉCHEC'} ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function active(page) {
  return page.evaluate(() => {
    const element = document.activeElement || document.body;
    return {
      tag: element.tagName,
      id: element.id,
      cls: String(element.className || ''),
      text: (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
      href: element.getAttribute?.('href') || '',
      control: element.dataset?.control || ''
    };
  });
}

// Touches couleur / Info : le projecteur envoie des keyCode 403 à 457.
async function remoteKey(page, key, code) {
  await page.evaluate(({ key, code }) => {
    const target = document.activeElement || document.body;
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key, keyCode: code, which: code, bubbles: true, cancelable: true
    }));
  }, { key, code });
  await sleep(150);
}

async function press(page, key) {
  await page.keyboard.press(key);
  await sleep(120);
}

async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function open(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return { page, errors };
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio'
  ],
  env: { ...process.env, LD_LIBRARY_PATH: LIBS },
  defaultViewport: { width: 1920, height: 1080 },
  timeout: 30000
});
mkdirSync(SHOTS, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Accueil HomeStream
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, HOME);
  await page.waitForFunction(() => document.activeElement?.id === 'jellyfin');
  check('Accueil : focus initial sur Jellyfin', (await active(page)).id === 'jellyfin');

  await press(page, 'ArrowRight');
  check('Accueil : droite → Free TV', (await active(page)).cls.includes('tile-free-tv'), (await active(page)).text);

  await press(page, 'ArrowLeft');
  await press(page, 'ArrowDown');
  const down = await active(page);
  check('Accueil : bas → Immich (même colonne)', down.cls.includes('tile-immich'), down.text);

  await press(page, 'ArrowDown');
  const footer = await active(page);
  check('Accueil : bas depuis Immich → pied de page', /Services|Partager|Diagnostic/.test(footer.text), footer.text);
  await press(page, 'ArrowUp');
  check('Accueil : haut → retour sur Immich', (await active(page)).cls.includes('tile-immich'));

  await remoteKey(page, 'ColorF2Yellow', 405);
  check('Accueil : jaune → YouTube', (await active(page)).cls.includes('tile-invidious'), (await active(page)).href);

  await remoteKey(page, 'ColorF1Green', 404);
  check('Accueil : vert → Free TV', (await active(page)).cls.includes('tile-free-tv'));

  await remoteKey(page, 'ColorF3Blue', 406);
  check('Accueil : bleu → Diagnostic', (await active(page)).id === 'diagnostic-link');

  await remoteKey(page, 'Info', 457);
  check('Accueil : Info ouvre l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === true));
  await shot(page, 'accueil-aide');
  await press(page, 'Escape');
  check('Accueil : Retour ferme l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === false));

  await remoteKey(page, 'ColorF0Red', 403);
  check('Accueil : rouge → Médiathèque (Jellyfin)', (await active(page)).cls.includes('tile-jellyfin'));
  await shot(page, 'accueil');
  check('Accueil : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('Accueil : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 2. YouTube — page salon (Pour toi / Abonnements)
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, YT + '/salon.html?v=abonnements-lan');
  await page.waitForSelector('#videos .video', { timeout: 20000 });
  const cards = await page.$$eval('#videos .video', nodes => nodes.length);
  check('YouTube salon : cartes chargées', cards >= 5, `${cards} cartes`);

  const first = await active(page);
  check('YouTube salon : focus initial sur une vidéo', first.cls.includes('video'), first.href);
  check('YouTube salon : lien épinglé en 1080p', (await page.$eval('#videos .video', a => a.getAttribute('href'))).includes('quality_dash=1080'));

  await press(page, 'ArrowRight');
  const right = await active(page);
  check('YouTube salon : droite change de vidéo', right.cls.includes('video') && right.href !== first.href, right.href);

  await press(page, 'ArrowDown');
  const below = await active(page);
  check('YouTube salon : bas change de rangée', below.cls.includes('video') && below.href !== right.href, below.href);

  await remoteKey(page, 'ColorF2Yellow', 405);
  check('YouTube salon : jaune → recherche', (await active(page)).id === 'query');

  await remoteKey(page, 'ColorF3Blue', 406);
  check('YouTube salon : bleu ouvre l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === true));
  await shot(page, 'youtube-aide');
  await press(page, 'Escape');
  check('YouTube salon : Retour ferme l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === false));

  await shot(page, 'youtube-salon');
  check('YouTube salon : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('YouTube salon : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 3. YouTube — liste Invidious (recherche)
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, YT + '/search?q=linux');
  await page.waitForSelector('#contents a[href^="/watch?"]', { timeout: 20000 });
  await sleep(400);
  const first = await active(page);
  check('YouTube liste : focus initial sur la première vidéo', first.href.startsWith('/watch?'), first.href);
  check('YouTube liste : lien épinglé en 1080p', first.href.includes('quality_dash=1080'), first.href);

  await press(page, 'ArrowDown');
  const down = await active(page);
  check('YouTube liste : bas change de vidéo', down.href.startsWith('/watch?') && down.href !== first.href, down.href);

  await remoteKey(page, 'ColorF2Yellow', 405);
  check('YouTube liste : jaune → champ de recherche', (await active(page)).id === 'searchbox');

  await remoteKey(page, 'ColorF3Blue', 406);
  check('YouTube liste : bleu ouvre l’aide', await page.evaluate(() => !!document.querySelector('dialog.homestream-help')?.open));
  await press(page, 'Escape');
  check('YouTube liste : Retour ferme l’aide', await page.evaluate(() => document.querySelector('dialog.homestream-help')?.open === false));

  await shot(page, 'youtube-liste');
  check('YouTube liste : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('YouTube liste : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 4. YouTube — lecteur (mode salon)
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, YT + '/watch?v=dQw4w9WgXcQ&quality_dash=1080');
  await page.waitForSelector('.salon-toolbar', { timeout: 20000 });
  const buttons = await page.$$eval('#player-container button[data-control]', nodes => nodes.map(node => node.dataset.control));
  check('YouTube lecteur : barre épurée', buttons.join(',') === 'back,fullscreen,rewind,play,forward', buttons.join(','));
  check('YouTube lecteur : compte masqué', await page.evaluate(() => [...document.querySelectorAll('.navbar,.user-field')].every(node => !node.getClientRects().length)));
  check('YouTube lecteur : mode salon actif', await page.evaluate(() => document.body.classList.contains('homestream-cinema')));
  check('YouTube lecteur : temps affichés', await page.$$eval('.salon-time', nodes => nodes.every(node => /^\d+:\d\d/.test(node.textContent))));

  await page.evaluate(() => {
    const video = document.querySelector('#player-container video');
    const player = window.videojs?.getPlayer('player');
    let position = 100;
    const seekable = {length: 1, start: () => 0, end: () => 600};
    if (player) {
      player.currentTime = (...args) => args.length ? (position = args[0]) : position;
      player.duration = () => 600;
      player.seekable = () => seekable;
      player.trigger('timeupdate');
    } else {
      Object.defineProperties(video, {
        duration: {get: () => 600},
        seekable: {get: () => seekable},
        currentTime: {get: () => position, set: value => { position = value; }},
      });
      video.dispatchEvent(new Event('timeupdate'));
    }
    window.testPosition = () => position;
  });
  await press(page, 'ArrowDown');
  check('YouTube lecteur : bas → barre interactive', await page.evaluate(() => document.activeElement.matches('.salon-seek')));
  await press(page, 'ArrowRight');
  check('YouTube lecteur : barre → avance de 30 s', await page.evaluate(() => window.testPosition() === 130));
  await press(page, 'ArrowDown');
  check('YouTube lecteur : barre → bouton Lecture', (await active(page)).control === 'play');
  await press(page, 'ArrowRight');
  check('YouTube lecteur : droite → +10 s', (await active(page)).control === 'forward');
  await press(page, 'ArrowRight');
  check('YouTube lecteur : droite → Plein écran', (await active(page)).control === 'fullscreen');
  await press(page, 'ArrowLeft');
  check('YouTube lecteur : gauche → +10 s', (await active(page)).control === 'forward');
  await press(page, 'ArrowLeft');
  check('YouTube lecteur : gauche → Lecture', (await active(page)).control === 'play');
  await press(page, 'ArrowLeft');
  check('YouTube lecteur : gauche → −10 s', (await active(page)).control === 'rewind');
  await press(page, 'ArrowLeft');
  check('YouTube lecteur : gauche boucle vers Retour', (await active(page)).control === 'back');
  await press(page, 'ArrowRight');
  check('YouTube lecteur : droite boucle vers −10 s', (await active(page)).control === 'rewind');
  await shot(page, 'youtube-lecteur');

  await remoteKey(page, 'Info', 457);
  check('YouTube lecteur : Info ouvre l’aide', await page.evaluate(() => !!document.querySelector('dialog.homestream-help')?.open));
  await shot(page, 'youtube-lecteur-aide');
  await press(page, 'Escape');
  check('YouTube lecteur : Retour ferme l’aide', await page.evaluate(() => document.querySelector('dialog.homestream-help')?.open === false));

  check('YouTube lecteur : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('YouTube lecteur : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 5. Twitch — galerie des favoris
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, TWITCH + '/salon.html?v=favoris');
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('favorites', JSON.stringify(['kamet0', 'ponce', 'zerator', 'antoinedaniel']));
    localStorage.setItem('homestream.favorite.kamet0', '1');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#channels .channel', { timeout: 20000 });
  const count = await page.$$eval('#channels .channel', nodes => nodes.length);
  check('Twitch galerie : favoris affichés', count >= 4, `${count} chaînes`);

  const start = await active(page);
  check('Twitch galerie : focus sur une chaîne', start.cls.includes('channel'), start.href);

  await press(page, 'ArrowRight');
  const right = await active(page);
  check('Twitch galerie : droite change de chaîne', right.cls.includes('channel') && right.href !== start.href, right.href);

  await remoteKey(page, 'ColorF2Yellow', 405);
  check('Twitch galerie : jaune → recherche', (await active(page)).id === 'channel-query');

  await remoteKey(page, 'ColorF3Blue', 406);
  check('Twitch galerie : bleu ouvre l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === true));
  await press(page, 'Escape');
  check('Twitch galerie : Retour ferme l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === false));

  await shot(page, 'twitch-galerie');
  check('Twitch galerie : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('Twitch galerie : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 6. Twitch — lecteur
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, TWITCH + '/salon.html?chaine=kamet0');
  await page.waitForSelector('#watch:not([hidden])', { timeout: 15000 });
  check('Twitch lecteur : lecteur affiché', await page.evaluate(() => !document.querySelector('#watch').hidden));
  check('Twitch lecteur : focus initial sur Favoris', (await active(page)).id === 'back');

  await press(page, 'ArrowRight');
  check('Twitch lecteur : droite → Plein écran', (await active(page)).id === 'player-full');
  await press(page, 'Enter');
  check('Twitch lecteur : vidéo seule', await page.evaluate(() => document.querySelector('#watch').classList.contains('video-only')));
  await remoteKey(page, 'GoBack', 461);
  check('Twitch lecteur : Retour rétablit le chat', await page.evaluate(() => !document.querySelector('#watch').classList.contains('video-only')));
  await press(page, 'ArrowLeft');
  check('Twitch lecteur : gauche → Favoris', (await active(page)).id === 'back');
  await shot(page, 'twitch-lecteur');

  await remoteKey(page, 'ColorF3Blue', 406);
  check('Twitch lecteur : bleu ouvre l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === true));
  await press(page, 'Escape');
  check('Twitch lecteur : Retour ferme l’aide', await page.evaluate(() => document.querySelector('#remote-help')?.open === false));

  await press(page, 'Enter');
  await sleep(500);
  check('Twitch lecteur : OK sur Favoris revient à la galerie', page.url().includes('v=favoris'), page.url());

  check('Twitch lecteur : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('Twitch lecteur : scénario complet', false, error.message);
}

// ---------------------------------------------------------------------------
// 7. Jellyfin Web (accès principal) — ouverture et clavier
// ---------------------------------------------------------------------------
try {
  const { page, errors } = await open(browser, JELLYFIN);
  await page.waitForSelector('body', { timeout: 15000 });
  await sleep(2500);
  const info = await page.evaluate(() => ({
    title: document.title,
    controls: [...document.querySelectorAll('button, a[href], input')]
      .filter(element => element.getClientRects().length).length
  }));
  check('Jellyfin : page web chargée', info.controls > 0, `${info.controls} contrôles, titre « ${info.title} »`);
  await shot(page, 'jellyfin');
  check('Jellyfin : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await page.close();
} catch (error) {
  check('Jellyfin : scénario complet', false, error.message);
}

await browser.close();

const failed = results.filter(result => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} contrôles réussis.`);
console.log(`Captures : ${SHOTS}`);
if (failed.length) {
  console.log('Échecs :');
  for (const failure of failed) console.log(` - ${failure.name}${failure.detail ? ' : ' + failure.detail : ''}`);
  process.exitCode = 1;
}
