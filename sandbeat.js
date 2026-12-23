import {unlock, releaseRoute} from './preview-audio.js?v=1';

// The sampler plays 02 (8 bars), 06 (8 bars), 07 (16 bars) at 175 BPM.
const heights = [15, 16, 14, 16, 15, 15, 15, 16, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 16, 15, 11, 9, 7, 9, 8, 9, 10, 11, 13, 12, 10, 13, 14, 15, 15, 15, 15, 14, 15, 15, 14, 13, 11, 13, 15, 16, 15, 16, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 16, 15, 15, 15, 15, 15, 13, 12, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 3, 2];
const cues = [...document.querySelectorAll('.cue-points button')];
const cueSeconds = [0, 8, 16].map(bar => bar * 4 * 60 / 175);
let selected;
const preview = document.querySelector('#record-preview');
const toggle = document.querySelector('#preview-toggle');
const time = document.querySelector('#preview-time');
const wave = document.querySelector('#preview-wave');
const vinyl = document.querySelector('#preview-vinyl');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const duration = 44.5;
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
let decoded, source;
let request = 0, offset = 0, startedAt = 0, loading = false;
function position() {
  return source ? Math.min(duration, offset + source.context.currentTime - startedAt) : offset;
}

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
  const pos = position();
  const seconds = Math.floor(pos || Boolean(source) ? pos : duration);
  const index = !source ? -1 : pos >= cueSeconds[2] ? 2 : pos >= cueSeconds[1] ? 1 : 0;
  if (index !== selected) {
    selected = index;
    cues.forEach((cue, i) => cue.setAttribute('aria-pressed', String(i === index)));
  }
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
  const label = failed ? (de ? 'Druckwelle erneut versuchen' : 'Retry Druckwelle')
    : !source ? (de ? 'Druckwelle abspielen' : 'Play Druckwelle')
    : (de ? 'Druckwelle pausieren' : 'Pause Druckwelle');
  toggle.title = label;
  toggle.setAttribute('aria-label', label);
  toggle.setAttribute('aria-pressed', String(Boolean(source)));
  display();
}

function update() {
  const active = Boolean(source) && !loading;
  preview.classList.toggle('is-playing', active);
  preview.classList.toggle('is-loading', loading);
  labels();
  cancelAnimationFrame(frame);
  if (active) frame = requestAnimationFrame(progress);
  motor(active);
}

function stop(keepPosition = false) {
  request++;
  offset = keepPosition ? position() : 0;
  if (source) {
    source.onended = null;
    source.stop();
    source = null;
  }
  releaseRoute();
  loading = false;
  failed = false;
  update();
}

async function play(from = offset) {
  const token = ++request;
  if (source) {
    source.onended = null;
    source.stop();
    source = null;
  }
  offset = from;
  failed = false;
  loading = true;
  update();
  try {
    const context = await unlock();
    if (token !== request) return;
    // Decode once so every jump works even without HTTP byte-range support.
    decoded ??= fetch('assets/audio/druckwelle.mp3?v=c71f0fa277').then(response => {
      if (!response.ok) throw new Error('Preview unavailable');
      return response.arrayBuffer();
    }).then(data => context.decodeAudioData(data));
    const buffer = await decoded;
    if (token !== request) return;
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = reset;
    startedAt = context.currentTime;
    source.start(startedAt, from);
    loading = false;
    update();
  } catch {
    decoded = null;
    if (token !== request) return;
    stop();
    failed = true;
    update();
  }
}

function reset() { stop(); }
toggle.addEventListener('click', () => source || loading ? stop(true) : play());
cues.forEach((cue, index) => {
  cue.addEventListener('click', () => {
    if (source && selected === index) stop(true);
    else play(cueSeconds[index]);
  });
});

reduced.addEventListener('change', () => motor(preview.classList.contains('is-playing')));
window.addEventListener('zynora-language-change', labels);
window.addEventListener('hashchange', reset);
window.addEventListener('zynora-studio-open', reset);
window.addEventListener('pagehide', reset);
document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
labels();
