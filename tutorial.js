import {lessons as samplerLessons, studioLessons} from './tutorial-translations.js?v=studio20';

const film = document.querySelector('#lesson-film');
const list = document.querySelector('#lessons');
const start = document.querySelector('#lesson-play');
const prev = document.querySelector('#lesson-prev');
const next = document.querySelector('#lesson-next');
const error = document.querySelector('#lesson-error');
const guide = document.querySelector('#lesson-guide');
const steps = document.querySelector('#guide-steps');
const guideError = document.querySelector('#guide-error');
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
const courses = {
  sampler: {
    lessons: samplerLessons, title: 'Mein erster Hardtekk-Beat', label: 'SAMPLER TUTORIAL',
    info: '11 Kapitel · 11:48 Min. · Deutsch · Ohne Sprecherstimme',
    route: '#tutorial/', file: 'tutorial/ZYNORA-', version: '4', download: 'Mein-erster-Hardtekk-Beat-'
  },
  studio: {
    lessons: studioLessons, title: 'Dein erster Song', label: 'SONG STUDIO · HANDBUCH',
    info: '20 Kapitel · 20:45 Min. · Deutsch · Ohne Sprecherstimme',
    route: '#tutorial/studio/', file: 'tutorial/studio/ZYNORA-Studio-', version: '2', download: 'Zynora-Song-Studio-'
  }
};
let course;
const file = (n, ext) => `${course.file}${two(n)}.${ext}?v=${course.version}`;
const downloadName = n => `${course.download}${two(n)}.mp4`;
let current = 0;

function switchCourse(key) {
  film.pause();
  course = courses[key];
  current = 0;
  document.querySelectorAll('.course-picker a').forEach(link => {
    if (link.dataset.course === key) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  document.querySelectorAll('.course [data-for]').forEach(el => el.hidden = el.dataset.for !== key);
  document.querySelector('#course-title').textContent = course.title;
  document.querySelector('#course-label').textContent = course.label;
  document.querySelector('#course-meta').textContent = course.info;
  list.replaceChildren();
  course.lessons.forEach(([title, , duration], i) => {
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

// Read the same timed instructions as the video, omitting the cover and outro.
// The subtitle file stays unloaded until someone expands the guide or enables CC.
function showSteps(track) {
  if (!guide.open || !film.contains(track) || steps.childElementCount) return;
  if (track.readyState === HTMLTrackElement.ERROR) {
    guideError.hidden = false;
    return;
  }
  if (track.track.mode === 'disabled') track.track.mode = 'hidden';
  if (track.readyState !== HTMLTrackElement.LOADED) return;
  for (const cue of Array.from(track.track.cues).slice(1, -1)) {
    const button = document.createElement('button');
    const time = document.createElement('time');
    const seconds = Math.round(cue.startTime);
    button.type = 'button';
    time.textContent = Math.floor(seconds / 60) + ':' + two(seconds % 60);
    const instruction = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = cue.id;
    instruction.append(title, cue.text.replace(/\s+/g, ' '));
    button.append(time, instruction);
    button.onclick = () => select(current, true, cue.startTime);
    steps.append(button);
  }
}
guide.ontoggle = () => {
  if (guide.open) showSteps(film.querySelector('track'));
};

function select(n, play = false, seekTo) {
  const {lessons, route} = course;
  if (play) history.replaceState(null, '', route + n);
  if (current !== n) {
    current = n;
    film.pause();
    film.controls = false;
    start.hidden = false;
    error.hidden = true;
    if (course === courses.sampler) document.querySelector('#lesson-track').textContent = tracks[n - 1];
    film.poster = file(n, 'jpg');
    film.src = file(n, 'mp4');
    const track = document.createElement('track');
    Object.assign(track, {kind:'subtitles', srclang:'de', label:'Deutsch', src:file(n, 'vtt')});
    guide.open = false;
    steps.replaceChildren();
    guideError.hidden = true;
    document.querySelector('#guide-number').textContent = two(n) + ' / ' + lessons.length;
    track.onload = track.onerror = () => showSteps(track);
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
    if (seekTo !== undefined) film.currentTime = seekTo;
    const playingCourse = course;
    film.play().catch(e => {
      if (e.name === 'NotSupportedError' && course === playingCourse && current === n) error.hidden = false;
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
film.onerror = () => { if (film.error) error.hidden = false; };
film.onplaying = () => { error.hidden = true; };
window.addEventListener('zynora-studio-open', () => film.pause());

export function showTutorial(visible) {
  if (!visible) {
    film.pause();
    return;
  }
  // Existing #tutorial/2 links and bookmarks still lead directly to the sampler.
  const [, path, chapter] = location.hash.split('/');
  const key = path === 'studio' ? 'studio' : 'sampler';
  if (course !== courses[key]) switchCourse(key);
  const n = Number(path === key ? chapter : path);
  select(Number.isInteger(n) && n > 0 && n <= course.lessons.length ? n : 1);
}
