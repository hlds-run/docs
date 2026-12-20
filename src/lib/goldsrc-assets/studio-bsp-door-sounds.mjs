// ReGameDLL_CS 781a68ae, dlls/doors.cpp: numeric precache selectors map to
// noise1/noise2; zero and out-of-range values are deliberately silent.
const MOVE = /^sound\/doors\/doormove(10|[1-9])\.wav$/
const STOP = /^sound\/doors\/doorstop[1-8]\.wav$/
export const isDoorSoundPath = path => typeof path === 'string' && (MOVE.test(path) || STOP.test(path))
export function doorSoundPaths(entity) {
  function pick(key, stem, max) {
    const raw = entity[key]?.trim();
    if (!/^(?:[1-9]|10)$/.test(raw ?? '') || Number(raw)>max) return null;
    return 'sound/doors/'+stem+raw+'.wav';
  }
  return { move:pick('movesnd','doormove',10), stop:pick('stopsnd','doorstop',8) };
}

// Native GoldSrc-compatible RIFF cue marker; a sample without a valid cue
// is a one-shot, even if it is the engine's "moving" effect.
export function doorWaveLoop(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 44 || bytes.length > 1024*1024) return null;
  const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32 = n => v.getUint32(n,true);
  const tag = n => String.fromCharCode(...bytes.subarray(n,n+4));
  const end = u32(4)+8;
  if (tag(0)!=='RIFF' || tag(8)!=='WAVE' || end>bytes.length) return null;
  let cue, rate, align, data, length;
  for(let offset=12;offset+8<=end;){
    const start=offset+8, size=u32(offset+4);
    if (start+size>end) return null;
    switch(tag(offset)){
      case 'fmt ': if(size>=16) { rate=u32(start+4); align=v.getUint16(start+12,true); } break;
      case 'cue ': if(size>=28 && u32(start)>0 && cue===undefined && tag(start+12)==='data') cue=u32(start+24); break;
      case 'LIST': if(size>=24 && tag(start)==='adtl' && tag(start+4)==='ltxt' && tag(start+20)==='mark')
        length=u32(start+16); break;
      case 'data': if(data===undefined) data=size; break;
    }
    offset=start+size+(size&1);
  }
  if (!align || !rate || cue===undefined || !data || cue >= data/align) return null;
  const frames=data/align;
  return { start:cue/rate, end:(length && cue+length<=frames ? cue+length : frames)/rate };
}
