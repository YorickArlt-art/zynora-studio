// Stereo RMS of tutorial/Sandbeat.wav, split into 72 windows. Each half-height
// is round(1 + 14 * (rms / maxRms) ** .8). No audio fetch until the first tap.
const heights = [
  12, 8, 4,10,13, 6, 3,13,10, 5, 4,15, 7, 3,12,11, 5, 2,
  14, 8, 4, 9,13, 6, 3,14,10, 5, 3,14,10, 9,13,11,11, 7,
  14, 8, 4,10,13, 6, 3,13,10,11, 7,15,10, 9,12,11, 5, 2,
  14, 8, 4, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1
];

const preview = document.querySelector('#record-preview');
const toggle = document.querySelector('#preview-toggle');
const time = document.querySelector('#preview-time');
const wave = document.querySelector('#preview-wave');
const vinyl = document.querySelector('#preview-vinyl');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const audio = new Audio();
const duration = 10;
const bars = document.createElementNS(wave.namespaceURI, 'path');
bars.setAttribute('d', heights.map((h, i) => `M${5 * i + 2.5} ${18 - h}v${2 * h}`).join(''));
bars.setAttribute('stroke-width', '2.8');
bars.setAttribute('stroke-linecap', 'round');
bars.setAttribute('stroke', 'currentColor');
const played = bars.cloneNode();
bars.setAttribute('stroke-opacity', '.32');
played.style.stroke = 'var(--accent)';
wave.replaceChildren(bars, played);
wave.setAttribute('aria-hidden', 'true');

let spin, ramp, frame;
let failed = false;

function motor(on) {
  cancelAnimationFrame(ramp);
  if (reduced.matches || document.hidden) {
    spin?.pause();
    if (spin) spin.playbackRate = 0;
    return;
  }
  if (!on && !spin) return;
  if (!spin) {
    // 33⅓ rpm. Individual rotation leaves the sleeve's positioning intact.
    spin = vinyl.animate({rotate: ['0deg', '360deg']}, {duration: 1800, iterations: Infinity});
    spin.playbackRate = 0;
  }
  if (on) spin.play();
  const start = performance.now();
  const from = spin.playbackRate;
  function accelerate(now) {
    const t = Math.min(1, Math.max(0, (now - start) / (on ? 450 : 650)));
    spin.playbackRate = from + (Number(on) - from) * t * (2 - t);
    if (t < 1) ramp = requestAnimationFrame(accelerate);
    else if (!on) spin.pause();
  }
  ramp = requestAnimationFrame(accelerate);
}

function display() {
  const pos = audio.currentTime;
  const seconds = pos || !audio.paused ? Math.floor(pos) : duration;
  const value = failed ? (document.documentElement.lang === 'de' ? 'Fehler' : 'Error')
    : '0:' + String(seconds).padStart(2, '0');
  if (time.textContent !== value) time.textContent = value;
  played.style.clipPath = `inset(0 ${100 * (1 - pos / duration)}% 0 0)`;
}

function progress() {
  display();
  frame = requestAnimationFrame(progress);
}

function labels() {
  const de = document.documentElement.lang === 'de';
  const label = failed ? (de ? 'Sandbeat erneut versuchen' : 'Retry Sandbeat')
    : audio.paused ? (de ? 'Sandbeat abspielen' : 'Play Sandbeat')
    : (de ? 'Sandbeat pausieren' : 'Pause Sandbeat');
  toggle.title = label;
  toggle.setAttribute('aria-label', label);
  toggle.setAttribute('aria-pressed', String(!audio.paused));
  display();
}

function update(loading = false) {
  const active = !audio.paused && !loading;
  preview.classList.toggle('is-playing', active);
  preview.classList.toggle('is-loading', loading);
  labels();
  cancelAnimationFrame(frame);
  if (active) frame = requestAnimationFrame(progress);
  motor(active);
}

function reset() {
  audio.pause();
  if (audio.currentTime) audio.currentTime = 0;
  failed = false;
  update();
}

toggle.addEventListener('click', async () => {
  if (!audio.paused) return audio.pause();
  if (!audio.src || failed) audio.src = 'tutorial/Sandbeat.wav';
  failed = false;
  try {
    const starting = audio.play();
    update(true);
    await starting;
  } catch (error) {
    if (error.name === 'AbortError') return;
    audio.pause();
    failed = true;
    update();
  }
});

audio.onplaying = () => update();
audio.onwaiting = () => update(!audio.paused);
audio.onpause = () => update();
audio.onended = reset;
audio.onerror = () => {
  audio.pause();
  failed = true;
  update();
};
reduced.addEventListener('change', () => motor(preview.classList.contains('is-playing')));
window.addEventListener('zynora-language-change', labels);
window.addEventListener('hashchange', reset);
window.addEventListener('zynora-studio-open', reset);
window.addEventListener('pagehide', reset);
document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
labels();
