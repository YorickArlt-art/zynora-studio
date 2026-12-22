/* Local, one-way rhythm extraction. No audio decoding and no storage access. */
(() => {
  'use strict';
  // Match each factory sound to the same lane used in the Song Studio library.
  const lanes = [0,0,0,0,1,1,2,2,2,1,3,3,4,4,5,5,0,0,0,0,4,5,5,1];
  const keywords = [
    /kick|punch|bassdrum|bass drum/i,
    /snare|clap|rimshot|perc|tom\b/i,
    /hat|ride|cymbal|shaker|crash/i,
    /bass|acid|sub/i,
    /melod|lead|hoover|stab|synth|chord/i,
    /impact|sweep|siren|noise|rise|screech|fx/i,
  ];
  function lane(part, index) {
    const factory = /^factory-(\d{1,2})$/.exec(part.sound);
    if (factory && lanes[+factory[1]] != null) return lanes[+factory[1]];
    if(part.sound==='provided-3')return 1;
    if(/^provided-[4-8]$/.test(part.sound))return 0;
    const named = keywords.findIndex(re => re.test(String(part.name || '').slice(0,100)));
    return named >= 0 ? named : lanes[index];
  }
  const inRange = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
  const label = str => typeof str === 'string'
    ? str.replace(/[<>&"'\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g,' ').trim().slice(0,60) : '';
  const invalid = () => { throw Error('Ungültige Pattern-Daten. Erstelle im Sampler ein neues Backup.'); };
  function open(text) {
    if (typeof text !== 'string' || text.length > 135 * 1024 * 1024) throw Error('Bitte eine JSON-Datei bis 135 MB auswählen.');
    let root;
    try { root = JSON.parse(text); }
    catch { throw Error('Diese Datei ist kein lesbares JSON-Backup.'); }
    const p = root?.project;
    if (root?.format !== 'zynora-hardtekk-sampler' || p?.version !== 2)
      throw Error('Wähle ein ZYNORA-Sampler-Backup (.json, Version 2).');
    if (!Array.isArray(p.parts) || p.parts.length !== 16 || !Array.isArray(p.patterns) ||
        p.patterns.length !== 20 || !inRange(p.activePattern,0,19) ||
        !Number.isFinite(p.bpm) || p.bpm < 50 || p.bpm > 260) invalid();
    const tracks = p.parts.map((part,index) => {
      if (!part || typeof part.sound !== 'string' || !unit(part.volume)) invalid();
      return lane(part,index);
    });
    const solo = p.parts.some(part => part.solo);
    const list = [], available = new Map(), name = label(p.name) || 'Sampler';
    for (const [index,pat] of p.patterns.entries()) {
      if (!pat || !inRange(pat.length,16,2048) || pat.length % 16 || !Array.isArray(pat.rows) ||
          pat.rows.length !== 16 || pat.rows.some(row => !Array.isArray(row) ||
          row.length < pat.length || row.length > 2048)) invalid();
      const bars = pat.length / 16;
      const item = {pattern:index+1, name:label(pat.name) || 'Pattern ' + (index+1),
        bars, active:index===p.activePattern, audible:[]};
      list.push(item);
      for (let bar=1; bar<=bars; bar++) {
        const patterns = Array.from({length:6}, () => Array(16).fill(0));
        let audible = false;
        for (const [i,part] of p.parts.entries()) {
          if (part.mute || !part.volume || (solo && !part.solo)) continue;
          const row = patterns[tracks[i]];
          for (let step=0; step<16; step++) {
            const cell = pat.rows[i][(bar-1)*16 + step];
            if (cell === null) continue;
            if (!cell || !unit(cell.v) || (cell.prob !== undefined && !unit(cell.prob))) invalid();
            if (!cell.v || cell.prob === 0) continue;
            row[step] = Math.max(row[step], cell.v >= .9 ? 2 : 1);
            audible = true;
          }
        }
        if (audible) {
          item.audible.push(bar);
          available.set(index + '-' + bar, {
            name, bpm:p.bpm, patterns, pattern:index+1, bar, bars, patternName:item.name
          });
        }
      }
    }
    const first = list.find(x => x.active && x.audible.length) || list.find(x => x.audible.length);
    if (!first) throw Error('Keine hörbaren Steps gefunden. Prüfe Mute und Solo im Sampler.');
    const read = ({pattern=first.pattern,bar}={}) => {
      if (!inRange(pattern,1,20)) invalid();
      const item = list[pattern-1];
      if (bar == null) bar = item.audible[0] || 1;
      if (!inRange(bar,1,item.bars)) invalid();
      const clip = available.get((pattern-1) + '-' + bar);
      if (!clip) throw Error('Dieser Takt ist leer. Wähle einen Takt mit hörbaren Steps.');
      return {...clip,patterns:clip.patterns.map(row=>row.slice())};
    };
    return {list, initial:read(), read};
  }
  const parse = (text,options) => open(text).read(options);
  window.ZImport = Object.freeze({parse,open});
})();
