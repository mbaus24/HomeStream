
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
