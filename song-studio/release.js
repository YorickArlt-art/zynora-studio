(() => {
  'use strict';
  const release = document.querySelector('#release');
  const deadline = Date.parse(release.querySelector('time').dateTime);
  const fields = ['hours','minutes','seconds'].map(key => document.getElementById('release-' + key));
  const boot = document.querySelector('#boot');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let english = false;
  try { english = localStorage.getItem('zynora-language') === 'en'; } catch {}
  if (english) {
    release.lang = 'en';
    release.querySelectorAll('[data-en]').forEach(label => label.textContent = label.dataset.en);
  }

  // The countdown and project list have the same parent. A real Back
  // preserves both the picker's history and the page that opened it.
  document.addEventListener('click', event => {
    const link = event.target.closest('#release-back, #song-projects [data-project-action="back"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const nav = window.navigation;
    const previous = nav?.entries?.()[nav.currentEntry.index-1]?.url;
    const parent = new URL(link.href);
    // Older mobile browsers omit the Navigation API and referrers omit hashes.
    const from = previous || (!nav && history.length > 1 && document.referrer);
    const prior = from && new URL(from);
    if (prior && prior.origin === parent.origin && prior.pathname === parent.pathname &&
        (!previous || prior.hash === parent.hash)) history.back();
    else location.replace(link.href);
  });

  // Keep the editor, keyboard handlers and stored songs untouched until launch.
  let started = false, timer, request;
  let now = () => Date.now();
  function loadScript(source) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false; // Fetch in parallel, execute classic scripts in document order.
      if (source.type) script.type = source.type;
      script.onload = resolve;
      script.onerror = reject;
      script.src = source.getAttribute('src');
      document.body.append(script);
    });
  }

  async function openStudio() {
    if (started) return;
    started = true;
    clearTimeout(timer);
    request?.abort();
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('pageshow', restored);
    boot.hidden = false;
    release.remove();
    const template = document.getElementById('studio-template');
    const scripts = [...template.content.querySelectorAll('script')];
    scripts.forEach(source => source.remove());
    template.replaceWith(template.content);
    try {
      await Promise.all(scripts.map(loadScript));
      document.dispatchEvent(new Event('zynora-studio-ready'));
    } catch {
      boot.querySelector('span').textContent = 'Song Studio konnte nicht geladen werden.';
      const retry = document.createElement('button');
      retry.textContent = 'Erneut versuchen';
      retry.onclick = () => location.reload();
      boot.append(retry);
    }
  }

  function showCountdown() {
    const wave = release.querySelector('.release-wave');
    for (let i=0; i<96; i++) {
      const bar = document.createElement('i');
      const x = Math.abs(i-47.5);
      const envelope = .11 + .89 * Math.cos(x*.113)**2;
      bar.style.height = (6 + 86 * envelope * (.38 + .62 * Math.sin(x*11)**2)) + '%';
      bar.style.animationDelay = -(i*.085 + Math.sin(i)*.19) + 's';
      wave.append(bar);
    }
    boot.hidden = true;
    release.hidden = false;
  }

  function render() {
    if (started) return;
    clearTimeout(timer);
    const remaining = deadline - now();
    if (remaining <= 0) return openStudio();
    const seconds = Math.ceil(remaining / 1000);
    const values = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60];
    fields.forEach((field, i) => {
      const text = String(values[i]).padStart(2, '0');
      if (field.textContent === text) return;
      field.textContent = text;
      if (!release.hidden && !reduced.matches) {
        field.animate?.([{transform:'translateY(-.13em)',opacity:.78},{transform:'none',opacity:1}],
          {duration:310,easing:'cubic-bezier(.15,.83,.26,1)'});
      }
    });
    if (release.hidden) showCountdown();
    // Always count to the absolute instant, even after a throttled background tab.
    timer = setTimeout(render, Math.max(1, Math.ceil(remaining - (seconds-1)*1000)));
  }

  async function refresh() {
    if (started || document.hidden) return;
    request?.abort();
    const controller = request = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      // Use a fresh same-origin HTTP Date. A monotonic clock ignores phone time changes.
      const response = await fetch('./?clock=' + Date.now(), {
        method:'HEAD', cache:'no-store', credentials:'omit', signal:controller.signal
      });
      const stamp = Date.parse(response.headers.get('Date'));
      if (response.ok && Number.isFinite(stamp) && request === controller) {
        const base = performance.now();
        now = () => stamp + (performance.now() - base);
      }
    } catch { /* Device time is the fallback if the host cannot supply a clock. */ }
    finally {
      clearTimeout(timeout);
      if (request === controller) render();
    }
  }
  function restored(event) { if (event.persisted) refresh(); }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', restored);
  refresh();
})();
