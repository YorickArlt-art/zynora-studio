// The sampler bundle owns project data and recreates its controls on each edit.
// Only decorate the rendered controls. Keep the original text, order and listeners.
const workspace = document.getElementById('sampler-workspace');
const dialog = document.getElementById('studio-dialog');
const instruments = [
  ['kick', /kick|punch|bassdrum/i],
  ['snare', /snare|clap|rim/i],
  ['hat', /hat|ride|cymbal|crash|perc|shaker/i],
  ['bass', /bass|sub|acid|reese/i],
  ['lead', /lead|stab|hoover|synth|chord|piano|keys|pluck/i],
  ['fx', /noise|rise|impact|fx|sweep|vocal/i]
];

function decorate(element, label) {
  const kind = instruments.find(([, match]) => match.test(label))?.[0] || 'sample';
  if (element.dataset.instrument !== kind) element.dataset.instrument = kind;
}

let editor;
const observer = new MutationObserver(mount);
function mount() {
  const root = workspace.querySelector('.ht-studio');
  if (root === editor) return;
  editor = root;
  observer.disconnect();
  observer.observe(workspace, {childList: true});
  if (!root) return;

  const play = root.querySelector('#ht-play');
  const updatePlay = () => {
    play.dataset.transport = /pause|Ⅱ/i.test(play.textContent) ? 'pause' : 'play';
  };
  if (play) {
    updatePlay();
    new MutationObserver(updatePlay).observe(play, {childList:true, characterData:true, subtree:true});
  }
  for (const [selector, label] of [
    ['#ht-pads', 'strong'], ['#ht-grid', '.ht-row-name'], ['#ht-mixer', 'button']
  ]) {
    const parent = root.querySelector(selector);
    if (!parent) continue;
    const mark = node => {
      const title = node.querySelector?.(label);
      if (title) decorate(node, title.title || title.textContent);
    };
    for (const child of parent.children) mark(child);
    new MutationObserver(changes => {
      for (const change of changes) change.addedNodes.forEach(mark);
    }).observe(parent, {childList:true});
  }

  // A long mixer or loop list must not leave the next tool scrolled past its heading.
  const panels = root.querySelectorAll('.ht-main > [data-panel]');
  const reveal = new MutationObserver(changes => {
    if (root.classList.contains('ht-phone-v2') && dialog.open && !workspace.hidden &&
        changes.some(change => !change.target.hidden && change.oldValue !== null)) {
      dialog.scrollTop = 0;
    }
  });
  for (const panel of panels) {
    reveal.observe(panel,{attributes:true, attributeOldValue:true, attributeFilter:['hidden']});
  }
}
mount();
