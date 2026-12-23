import {unlock, releaseRoute} from './preview-audio.js?v=1';

// Factory slots 0, 1, 2, 3, 4, 6, 10 and 12. One second each, with short fade-outs.
const sounds = [
  ["Hardtekk Kick", [13, 11, 9, 10, 11, 11, 10, 10, 10, 10, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Warehouse Kick", [12, 13, 12, 10, 9, 9, 9, 8, 8, 8, 7, 7, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Tekk Punch", [12, 13, 12, 11, 11, 9, 8, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Sub Kick", [13, 11, 10, 9, 9, 8, 7, 6, 6, 5, 5, 4, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Dry Snare", [13, 9, 6, 4, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Closed Hat", [13, 7, 4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Acid Pulse", [13, 13, 12, 13, 12, 12, 13, 12, 13, 13, 13, 13, 12, 13, 13, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 11]],
  ["Rave Stab", [13, 12, 12, 11, 13, 12, 10, 11, 12, 12, 10, 10, 10, 12, 9, 10, 9, 10, 11, 9, 9, 9, 9, 10, 8, 8, 9, 9, 8, 8, 7, 9, 7]],
];
const pads = document.querySelector('.kit-pads');
const error = document.querySelector('.kit-demo [role=status]');
const active = new Set();
let bank, decoded, generation = 0;
function loadBank() {
  return bank ??= fetch('assets/audio/hardtekk-kit.wav?v=external-1').then(response => {
    if (!response.ok) throw new Error('Sample bank unavailable');
    return response.arrayBuffer();
  }).catch(reason => {
    bank = null;
    throw reason;
  });
}

async function hit(index, button) {
  const request = generation;
  try {
    const context = await unlock();
    decoded ??= loadBank().then(bytes => context.decodeAudioData(bytes.slice(0)));
    const buffer = await decoded;
    if (request !== generation || pads.closest('[data-view]').hidden) return;
    error.hidden = true;
    const source = context.createBufferSource();
    const level = context.createGain();
    level.gain.value = .55;
    source.buffer = buffer;
    source.connect(level).connect(context.destination);
    source.onended = () => {
      active.delete(source);
      if (!active.size && request === generation) releaseRoute();
    };
    if (active.size >= 8) active.values().next().value.stop();
    active.add(source);
    source.start(0, index, 1);
    button.classList.add('hit');
    clearTimeout(button.flash);
    button.flash = setTimeout(() => button.classList.remove('hit'), 145);
  } catch {
    decoded = null;
    bank = null;
    if (request === generation) error.hidden = false;
  }
}
sounds.forEach(([name, heights], index) => {
  const button = document.createElement('button');
  button.type = 'button';
  const d = heights.map((h, i) => `M${3 * i + 2} ${14 - h}v${2 * h}`).join('');
  button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 100 28" preserveAspectRatio="none">
    <path d="${d}" stroke="currentColor" stroke-width="1.7"/></svg><span>${name}</span>`;
  button.addEventListener('click', () => hit(index, button));
  pads.append(button);
});
function stop() {
  generation++;
  releaseRoute();
  for (const source of active) source.stop();
  active.clear();
}
function preload() {
  if (location.hash === '#open') loadBank().catch(() => {});
}
window.addEventListener('hashchange', () => { stop(); preload(); });
window.addEventListener('zynora-studio-open', stop);
window.addEventListener('pagehide', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
preload();
