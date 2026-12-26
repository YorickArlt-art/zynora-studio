'use strict';
// The overview only needs metadata. Imported audio stays in the project store.
window.ZProjectHome = (() => {
  const home = $('#song-projects');
  const date = new Intl.DateTimeFormat('de-DE', {dateStyle:'short'});
  const time = new Intl.DateTimeFormat('de-DE', {hour:'2-digit', minute:'2-digit'});

  // Give each song a stable cover that survives renaming and reordering.
  function cover(id) {
    let seed = 0;
    for (const char of String(id)) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
    const tone = 'hsl(' + (seed % 360) + ' 84% 76%)';
    const bars = Array.from({length:11}, (_, i) => {
      const height = 3 + ((seed >>> (i * 3)) & 7) * (i > 1 && i < 9 ? 1.8 : 1);
      return 'M' + (2 + 2 * i) + ' ' + (12 - height / 2) + 'v' + height;
    });
    return '<span class="sp-cover" style="--tone:' + tone + '" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.25" stroke-linecap="round">' +
      '<path d="' + bars.join('') + '"/></svg></span>';
  }

  function project(item) {
    const name = esc(item.name || 'Neuer Song');
    const id = esc(item.id);
    const stamp = new Date(item.updated || item.created || NaN);
    const edited = !Number.isFinite(stamp.getTime()) ? '' :
      (stamp.toDateString() === new Date().toDateString() ? time.format(stamp) : date.format(stamp));
    const details = [edited, item.bpm + ' BPM', item.tracks + ' Spuren'].filter(Boolean).join(' · ');
    return `<li class="sp-card">
      <button type="button" class="sp-open" data-project-action="open" data-id="${id}" title="${name} öffnen">
        ${cover(item.id)}
        <span class="sp-copy"><b dir="auto">${name}</b><small>${esc(details)}</small></span>
      </button>
      <button type="button" class="sp-options" data-project-action="options" data-id="${id}" aria-label="Optionen für ${name}">${icon('dots')}</button>
    </li>`;
  }

  function freeSlots(items) {
    if (items.length >= 10) return '';
    // Existing and imported songs without a slot fill the first open places.
    const taken = new Set(items.map(item => Number(item.slot)));
    const places = Array.from({length:10}, (_, i) => i+1)
      .filter(n => !taken.has(n))
      .slice(items.length - 10);
    const slots = places.map(n => {
      return `<li><button type="button" data-project-action="new" data-slot="${n}" aria-label="Neues Projekt auf Platz ${n}">
        <span>${z(n)}</span>Neues Projekt${icon('add')}
      </button></li>`;
    });
    return `<h2 class="sp-subtitle">Freie Plätze</h2><ul class="sp-slots">${slots.join('')}</ul>`;
  }

  function render(items) {
    const temporary = window.ZProjectStore?.mode === 'memory';
    const count = items.length === 1 ? '1 Song' : items.length + ' Songs';
    const summary = !items.length ? 'Starte deinen ersten Song.' : count + (temporary ? ' in dieser Sitzung' : ' gespeichert');
    home.innerHTML = `
      <div class="sp-bar">
        <a href="../#studio" data-project-action="back" aria-label="Zurück zur Studio-Auswahl">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5-7 7 7 7"/></svg>
        </a>
        <img src="icon.png" alt="Zynora" width="32" height="32"><b>Song Studio</b>
        <button type="button" data-project-action="import" aria-label="Projektdatei öffnen" title="Projektdatei öffnen">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
          Importieren
        </button>
      </div>
      <div class="sp-body">
        <div class="sp-intro">
          <h1 id="song-project-title" tabindex="-1">Deine Projekte</h1>
          <p>${summary}</p>
          <button type="button" id="song-project-new" data-project-action="new">${icon('add')}Neues Projekt</button>
        </div>
        ${temporary ? '<p class="sp-warning">Dein Browser kann Projekte gerade nicht speichern. Sichere deine Songs vor dem Schließen oder Neuladen als Datei.</p>' : ''}
        <p id="song-project-status" role="status"></p>
        ${items.length ? '<h2 class="sp-subtitle">Zuletzt bearbeitet</h2><ul class="sp-songs">'+items.map(project).join('')+'</ul>' : ''}
        ${freeSlots(items)}
        ${temporary ? '' : '<p class="sp-note">'+icon('save')+'<span>Deine Songs bleiben in diesem Browser. Sichere wichtige Projekte zusätzlich als Datei.</span></p>'}
      </div>`;
  }

  function status(text) {
    const label = home.querySelector('#song-project-status');
    if (!label) return;
    label.textContent = text;
    if (text) label.scrollIntoView({block:'nearest'});
  }
  return {render, status};
})();
