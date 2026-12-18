import {lessons} from './tutorial-translations.js?v=4';

const film = document.querySelector('#lesson-film');
const list = document.querySelector('#lessons');
const start = document.querySelector('#lesson-play');
const prev = document.querySelector('#lesson-prev');
const next = document.querySelector('#lesson-next');
const error = document.querySelector('#lesson-error');
const two = n => String(n).padStart(2, '0');
const tracks = [
  "Chill Wave",
  "Groove Grove",
  "Pyro Flow",
  "Mining by Moonlight",
  "Disco Lounge",
  "Funkorama",
  "Ice Flow",
  "Suave Standpipe",
  "Airport Lounge",
  "Slow Burn",
  "Sunshine (version 2)"
];
const file = (n, ext) => `tutorial/ZYNORA-${two(n)}.${ext}?v=4`;
const downloadName = n => `Mein-erster-Hardtekk-Beat-${two(n)}.mp4`;
let current = 0;

function buildList() {
  lessons.forEach(([title, , duration], i) => {
    const n = i + 1;
    const row = document.createElement('li');
    row.innerHTML = `
      <button type="button"><small>${two(n)}</small><span>${title}</span><time>${duration}</time></button>
      <a href="${file(n, 'mp4')}" download="${downloadName(n)}" aria-label="MP4 · ${two(n)}" title="MP4 · ${two(n)}">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>
        </svg>
      </a>`;
    row.querySelector('button').onclick = () => select(n, true);
    list.append(row);
  });
}

function select(n, play = false) {
  if (play) history.replaceState(null, '', '#tutorial/' + n);
  if (current !== n) {
    current = n;
    film.pause();
    film.controls = false;
    start.hidden = false;
    error.hidden = true;
    document.querySelector('#lesson-track').textContent = tracks[n - 1];
    film.poster = file(n, 'jpg');
    film.src = file(n, 'mp4');
    const track = document.createElement('track');
    Object.assign(track, {kind:'subtitles', srclang:'de', label:'Deutsch', src:file(n, 'vtt')});
    film.replaceChildren(track);
    const download = document.querySelector('#lesson-file');
    download.href = file(n, 'mp4');
    download.download = downloadName(n);
    document.querySelector('#lesson-title').textContent = lessons[n - 1][0];
    document.querySelector('#lesson-number').textContent = two(n) + ' / ' + lessons.length + '   ·   ' + lessons[n - 1][2];
    prev.disabled = n === 1;
    next.disabled = n === lessons.length;
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    list.children[n - 1].querySelector('button').setAttribute('aria-current','step');
  }
  if (play) {
    start.hidden = true;
    film.controls = true;
    film.play().catch(e => {
      if (e.name === 'NotSupportedError' && current === n) error.hidden = false;
    });
    const rect = film.getBoundingClientRect();
    if (rect.top < document.querySelector('.header').getBoundingClientRect().bottom || rect.bottom > innerHeight) {
      film.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
  }
}

start.onclick = () => select(current, true);
prev.onclick = () => select(current - 1, true);
next.onclick = () => select(current + 1, true);
film.onerror = () => { error.hidden = false; };
film.onplaying = () => { error.hidden = true; };
window.addEventListener('zynora-studio-open', () => film.pause());

export function showTutorial(visible) {
  if (!visible) {
    film.pause();
    return;
  }
  if (!list.children.length) buildList();
  const n = Number(location.hash.split('/')[1]);
  select(Number.isInteger(n) && n > 0 && n <= lessons.length ? n : 1);
}
