// Run with node tests/studio-midi.cjs. Parse the saved bytes independently.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const studio={window:{},Blob,TextEncoder};
vm.runInNewContext(fs.readFileSync(require.resolve('../song-studio/midi.js'),'utf8'),studio);

async function read(song) {
  const blob=studio.window.ZMidi.export(song);
  assert.equal(blob.type,'audio/midi');
  const buf=Buffer.from(await blob.arrayBuffer());
  let head=0;
  function chunk(name) {
    assert.equal(buf.toString('ascii',head,head+4),name);
    const size=buf.readUInt32BE(head+4);
    head+=8;
    const data=buf.subarray(head,head+size);
    assert.equal(data.length,size);
    head+=size;
    return data;
  }
  const header=chunk('MThd');
  assert.equal(header.readUInt16BE(0),1);
  assert.equal(header.readUInt16BE(2),song.tracks.length+1);
  assert.equal(header.readUInt16BE(4),960);
  const tracks=[];
  while(head<buf.length) {
    const data=chunk('MTrk'),events=[];
    let i=0,time=0;
    function length(){
      let n=0,v;
      do {v=data.readUInt8(i++);n=n*128+(v&127)} while(v>=128);
      return n;
    }
    while(i<data.length) {
      time+=length();
      const status=data[i++];
      if(status===0xff) {
        const type=data[i++],size=length();
        events.push([time,type,data.subarray(i,i+size)]);
        i+=size;
      }else{
        assert.ok([8,9,11].includes(status>>4));
        events.push([time,status,data[i++],data[i++]]);
      }
    }
    assert.equal(i,data.length);
    tracks.push(events);
  }
  assert.equal(head,buf.length);
  assert.equal(tracks.length,song.tracks.length+1);
  return tracks;
}
(async()=>{
  const tracks=Array.from({length:12},(_,i)=>({name:'Spur '+i,volume:.8,pan:0,mute:false,solo:false}));
  const rows=()=>tracks.map(()=>Array(16).fill(0));
  const section=(name,bars)=>({name,bars,patterns:rows(),pitches:rows()});
  const first=section('Einstieg',2),second=section('Übergang',8);
  const song={tracks,sections:[first,second],name:'Test',loop:1,bpm:175,swing:25};
  tracks[0].sampleName='Ä'.repeat(100);
  tracks[1].mute=true;
  first.patterns[0][15]=2;
  first.pitches[0][15]=-12;
  first.patterns[1][2]=1;
  second.patterns[11][0]=1;
  const [conductor,one,two,...rest]=await read(song);
  const notes=e=>e.filter(([,status])=>[8,9].includes(status>>4));
  for (const events of [conductor,one,two,...rest])
    assert.deepEqual(events.at(-1),[38400,47,Buffer.alloc(0)]);
  assert.equal(conductor.find(e=>e[1]===81)[2].readUIntBE(0,3),Math.round(60000000/175));
  assert.deepEqual(conductor.filter(e=>e[1]===6).map(([time,,s])=>[time,s.toString()]),[[0,'Einstieg'],[7680,'Übergang']]);
  assert.equal(one[1][2].toString(),tracks[0].sampleName);
  assert.deepEqual(notes(one),[[3660,144,48,127],[3840,128,48,0],[7500,144,48,127],[7680,128,48,0]]);
  assert.deepEqual(notes(two),[]);
  assert.equal(notes(rest.at(-1)).length,16);
  assert.deepEqual(notes(rest.at(-1))[0],[7680,156,60,88]);
  tracks[11].solo=true;
  const solo=await read(song);
  assert.equal(notes(solo[1]).length,0);
  assert.equal(notes(solo[12]).length,16);
  console.log('MIDI conductor, channel map, markers, repeated sections, velocity, pitch, swing, mute and solo passed.');
})().catch(err=>{console.error(err);process.exitCode=1});
