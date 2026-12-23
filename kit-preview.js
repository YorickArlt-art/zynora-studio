import {unlock, releaseRoute} from './preview-audio.js?v=1';

// Isolated pads 01, 02, 03, 05, 08, 10, 11 and 13 from the Druckwelle preset.
const sounds = [
  ["Hardtekk Kick", [6, 9, 9, 9, 13, 12, 11, 11, 11, 12, 6, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Tekk Tail 02", [7, 13, 13, 7, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Voxy Hit Bass", [9, 13, 12, 10, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Factory Snare", [11, 13, 10, 5, 2, 2, 2, 2, 2, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Open Hat", [13, 13, 12, 10, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Rave Lead 01", [12, 13, 13, 8, 2, 2, 2, 2, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["TX Clavi", [11, 13, 13, 12, 12, 11, 11, 11, 9, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
  ["Rave Lead 02", [5, 10, 13, 13, 12, 11, 11, 7, 2, 3, 3, 4, 3, 3, 3, 3, 2, 2, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]],
];
const pads = document.querySelector('.kit-pads');
const error = document.querySelector('.kit-demo [role=status]');
const active = new Set();
let bank, decoded, generation = 0;
function loadBank() {
  return bank ??= fetch('assets/audio/hardtekk-kit.wav?v=1755dc980d').then(response => {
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
