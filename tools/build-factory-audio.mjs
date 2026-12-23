// Bundle the exact Song Studio sample files for one on-demand request on mobile.
// Run: node tools/build-factory-audio.mjs. Slot order is part of the project format.
// All MP3 credits (CC0) are keyed by ID in song-studio/sound-credits.csv.
// Slot 0 is the supplied Van Wiese recording, not CC0. See sounds/LICENSE.txt.
import {readFileSync,writeFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const root=new URL('../',import.meta.url);
const file=path=>new URL(path,root);
const slots=[
 'base-kick',      // Hardtekk Kick (previously Iron Kick)
 '80f029e56cb0cf', // Warehouse Kick ← Distort Kick
 'fa1c7eeb8afcef', // Tekk Punch ← Kick Tek
 '249a7415281d23', // Sub Kick ← Octal Sub Kick 01
 'bca873444c1a07', // Dry Snare ← Distort Snare
 'f81ed624b81703', // Rave Clap ← 909 Clap
 '94a16611a19f78', // Closed Hat ← Techno Closed Hat
 '6c8cd2340caf54', // Open Hat ← Techno Open Hat
 '033ead8bc3bff6', // Ride ← 909 Ride
 'eaf908ae257d3c', // Metal Perc ← Techno Metal
 'a58bea3fd45ca9', // Acid Pulse ← Acid Mod
 'ebed764a445987', // Sub Bass ← Deep Sub
 'fd8b7eed2f03d4', // Rave Stab ← DX10 Pluck
 'd690ab643facdf', // Hoover ← 80s Supersaw
 'c9134651ebbd7c', // Noise Rise ← Jet Sweep
 '3db0e8f8edc4d3', // Impact ← Impact 1
 'a07c1b5a1fcbdd', // Tekk Crunch ← Rawstyle Kick
 '8e2beaa2f05028', // Rubber Kick ← Gate Kick 1 A
 '00cbd023a37dd3', // Short Punch ← Punch Kick
 '2ccab3dc777b7c', // Deep Tail ← SDB Sub Kick A
 '4525380378a658', // FM Screech ← SDB FM Perc
 '5492efb3b2154a', // Rave Siren ← G-Funk Vibrato
 '8daff715a26a7e', // Noise Down ← Techno Noise
 '956c6612a256aa'  // Metal Shot ← Steel
];
assert.equal(new Set(slots).size,24);
const credits=readFileSync(file('song-studio/sound-credits.csv'),'utf8').trim().split(/\r?\n/);
const sounds=readFileSync(file('song-studio/sounds.js'),'utf8');
const parts=[];
for(const id of slots){
 let clip;
 if(id==='base-kick'){
  // Preserve every PCM sample, adding just the mono 44.1 kHz PCM16 WAV header.
  const pcm=Buffer.from(sounds.match(/"kick"\s*:\s*"([^"]+)"/)[1],'base64');
  const wav=Buffer.alloc(44);
  wav.write('RIFF',0);wav.writeUInt32LE(pcm.length+36,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(pcm.length,40);
  clip=Buffer.concat([wav,pcm]);
 }else{
  const row=credits.find(entry=>entry.endsWith(';'+id));
  assert.ok(row?.includes(';Internet;')&&row.includes(';CC0-1.0;'),id+' missing CC0 credit');
  clip=readFileSync(file('song-studio/audio/'+id+'.mp3'));
 }
 const length=Buffer.alloc(4);
 length.writeUInt32LE(clip.length);
 parts.push(length,clip);
}
const packed=Buffer.concat(parts);
const path=file('assets/audio/sampler-factory-v1.bin');
if(process.argv.includes('--check'))assert.deepEqual(packed,readFileSync(path));
else writeFileSync(path,packed);
console.log(slots.length+' original clips, '+packed.length+' bytes');
