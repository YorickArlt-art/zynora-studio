/* Standard MIDI File, format 1. The conductor track describes the complete
   arrangement. Reassign each sample in the destination DAW at its original
   pitch on MIDI note 60 (C5 in FL Studio). No audio or effects are embedded. */
(() => {
  'use strict';
  const ppq = 960, step = ppq/4;
  const encoder = new TextEncoder();
  function variable(n) {
    const bytes = [n & 127];
    while ((n >>>= 7)) bytes.unshift(128 | (n & 127));
    return bytes;
  }
  function chunk(name, data) {
    const size = data.length;
    return [encoder.encode(name),new Uint8Array([size>>>24,size>>>16,size>>>8,size]),new Uint8Array(data)];
  }
  function track(name) {
    const data = [];
    let last = 0;
    function event(tick,...payload) {
      data.push(...variable(tick-last),...payload);
      last = tick;
    }
    function text(tick,type,value) {
      const bytes = encoder.encode(value);
      event(tick,0xff,type,...variable(bytes.length),...bytes);
    }
    text(0,3,name);
    return {event,text,finish(tick) {
      event(tick,0xff,0x2f,0);
      return chunk('MTrk',data);
    }};
  }

  function exportSong(song) {
    const files = chunk('MThd',[0,1,0,song.tracks.length+1,ppq>>>8,ppq & 255]);
    const conductor = track(song.name);
    const tempo = Math.round(60000000/song.bpm);
    conductor.event(0,0xff,0x51,3,tempo>>>16,tempo>>>8,tempo);
    conductor.event(0,0xff,0x58,4,4,2,24,8);
    let duration = 0;
    for (const section of song.sections) {
      conductor.text(duration,6,section.name);
      duration += section.bars*16*step;
    }
    files.push(...conductor.finish(duration));

    const solo = song.tracks.some(t=>t.solo);
    const swing = Math.round(step*song.swing/100);
    for (const [i,t] of song.tracks.entries()) {
      // Skip channel 10, which many importers reserve for General MIDI drums.
      const channel = i<9 ? i : i+1, lane = track(t.name);
      if (t.sampleName) lane.text(0,4,t.sampleName);
      lane.event(0,0xb0 | channel,7,Math.round(t.volume*127));
      lane.event(0,0xb0 | channel,10,Math.round((t.pan+1)*63.5));
      if (!t.mute && (!solo || t.solo) && t.volume>0) {
        let bar = 0;
        for (const section of song.sections) {
          for (let b=0;b<section.bars;b++,bar++) {
            for (let k=0;k<16;k++) {
              const velocity = section.patterns[i][k];
              if (!velocity) continue;
              const pitch = 60+section.pitches[i][k];
              const tick = (bar*16+k)*step;
              lane.event(tick+(k%2?swing:0),0x90 | channel,pitch,velocity===2?127:88);
              // A trigger occupies one swung step. Release repeated notes before
              // the next note-on, including at a section or bar boundary.
              lane.event(tick+step+(k%2?0:swing),0x80 | channel,pitch,0);
            }
          }
        }
      }
      files.push(...lane.finish(duration));
    }
    return new Blob(files,{type:'audio/midi'});
  }
  window.ZMidi = {export:exportSong};
})();
