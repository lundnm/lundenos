// Only for a browser that still holds the old glasses check page: that page asks
// for this file. It fetches the current page past the browser's own copy, then
// opens it, so the new version shows at once. LundenOS itself never loads this.
(async () => {
  let n = 0;
  try { n = Number(sessionStorage.getItem('lundenos:bridge')) || 0; sessionStorage.setItem('lundenos:bridge', String(n + 1)); } catch { /* one try */ }
  if (n > 1) return;
  try { await fetch('./', { cache: 'reload' }); } catch { /* reload asks again */ }
  location.reload();
})();
