// Home-page release announcement. The editor remains behind its own launch check.
const section = document.querySelector('#studio-news');
const bulletin = document.querySelector('#studio-bulletin');
const launch = section.querySelector('time');
const deadline = Date.parse(launch.dateTime);
const copy = {
  headline: ['Song Studio ab 26.12., 00:00 Uhr', 'Song Studio · 26 Dec at 00:00 CET'],
  live: ['Song Studio ist da', 'Song Studio is here'],
  opens: ['Release · 26. Dezember 2026 · 00:00 MEZ', 'Launch · 26 December 2026 · 00:00 CET'],
  available: ['Jetzt direkt im Browser', 'Now available in your browser'],
  intro: ['Starte mit einem leeren Projekt oder einem Takt aus dem Sampler. Arrangiere bis zu zwölf Spuren vom Intro bis zur letzten Kick.', 'Start fresh or bring in a bar from the sampler. Arrange up to twelve tracks from the intro to the last kick.'],
  create: ['Nimm eigene Samples auf, setze Drums im Rack und zeichne Basslinien in der Piano Roll.', 'Record your own samples, program drums in the rack and draw bass lines in the piano roll.'],
  mix: ['Mische mit Drive, Filter und Delay. Exportiere den Song als WAV oder die Noten als MIDI.', 'Shape your mix with drive, filter and delay. Save the song as a WAV or the notes as MIDI.'],
  build: ['Aufbau', 'Build-up'],
  action: ['Zum Countdown', 'View countdown'],
  open: ['Song Studio öffnen', 'Open Song Studio'],
  tutorial: ['Video-Tutorial', 'Video tutorial']
};

function render() {
  const language = document.documentElement.lang === 'de' ? 0 : 1;
  for (const element of document.querySelectorAll('[data-news]')) {
    let key = element.dataset.news;
    if (launch.hidden && key === 'headline') key = 'live';
    if (launch.hidden && key === 'action') key = 'open';
    element.textContent = copy[key][language];
  }
}

bulletin.addEventListener('click', () => {
  section.focus({preventScroll:true});
  section.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
});
window.addEventListener('zynora-language-change', render);

let timer;
function schedule(now) {
  clearTimeout(timer);
  launch.hidden = now >= deadline;
  section.querySelector('[data-news="available"]').hidden = !launch.hidden;
  render();
  if (!launch.hidden) {
    const delay = Math.min(deadline - now, 86400000);
    timer = setTimeout(() => schedule(now + delay), delay);
  }
}

// Match the countdown's server time near launch, even if a phone clock is off.
// Once release day has passed, don't add a request to the home page.
async function sync() {
  if (document.hidden || Date.now() > deadline + 86400000) return;
  try {
    const response = await fetch('song-studio/index.html?clock=' + Date.now(), {method:'HEAD', cache:'no-store', credentials:'omit'});
    const stamp = Date.parse(response.headers.get('Date'));
    if (response.ok && Number.isFinite(stamp)) schedule(stamp);
  } catch { /* The local timer stays active offline. */ }
}
schedule(Date.now());
sync();
document.addEventListener('visibilitychange', sync);

// Lightweight illustration of the six starter tracks. No editor or audio download.
const timeline = section.querySelector('.sn-timeline');
const lanes = [
  ['Kick',   '#c6a9ff', '1111', 'M4 3L7 6 9 2 12 7 14 6 18 11 22 12 18 13 14 18 12 17 9 22 7 18 4 21Z'],
  ['Snare',  '#ff9276', '0110', 'M4 12H8L10 3 12 8 14 5 17 10 20 9 22 12 20 15 17 14 14 19 12 16 10 21 8 12Z'],
  ['Hi-Hat', '#ffcc75', '0111', 'M3 5L9 12 3 19ZM15 5L21 12 15 19Z'],
  ['Bass',   '#70e3c9', '1011', 'M2 14h12v4H2ZM17 7h6v4h-6Z'],
  ['Lead',   '#83c0ff', '0011', 'M2 14h7v4H2ZM10 8h6v4h-6ZM17 4h6v4h-6Z'],
  ['FX',     '#ff8cb4', '0101', 'M2 12L22 4V20Z']
];
for (const [label, colour, clips, shape] of lanes) {
  const row = document.createElement('div');
  row.className = 'sn-lane';
  row.style.setProperty('--lane', colour);
  const pattern = [0,24,48,72].map(x => `<path transform="translate(${x})" d="${shape}"/>`).join('');
  const wave = `<svg viewBox="0 0 96 24" preserveAspectRatio="none">${pattern}</svg>`;
  row.innerHTML = `<span>${label}</span>` + [...clips].map(clip => `<i>${clip === '1' ? wave : ''}</i>`).join('');
  timeline.append(row);
}
