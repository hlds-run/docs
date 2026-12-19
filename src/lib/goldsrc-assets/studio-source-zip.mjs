const maxBytes=64*1024*1024;
const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++) value=(value>>>1)^((value&1)?0xedb88320:0);
  return value>>>0;
});
function checksum(bytes) {
  let crc=-1;
  for(const byte of bytes) crc=(crc>>>8)^table[(crc^byte)&255];
  return (crc^-1)>>>0;
}

export function createStudioSourceZip(files) {
  if(!Array.isArray(files)||files.length<1||files.length>256) throw Error('A source bundle requires one to 256 files.');
  let local=0,central=0;
  const seen=new Set(),records=[];
  for(const file of files) {
    const name=file?.name;
    if(typeof name!=='string'||!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,95}$/.test(name)||seen.has(name.toLowerCase())) throw Error('Invalid or duplicate bundle file name.');
    const data=typeof file.source==='string'?encoder.encode(file.source):file.source;
    if(!(data instanceof Uint8Array)||!data.length) throw Error('Missing source file bytes.');
    const path=encoder.encode(name);
    records.push({offset:local,path,data,crc:checksum(data)});
    seen.add(name.toLowerCase());
    local+=30+path.length+data.length;central+=46+path.length;
    if(local+central>maxBytes) throw Error('Source bundle exceeds 64 MiB.');
  }
  const bytes=new Uint8Array(local+central+22),v=new DataView(bytes.buffer);
  const w=(p,n)=>v.setUint16(p,n,true),d=(p,n)=>v.setUint32(p,n,true);
  let c=local;
  for(const {offset:o,path,data,crc} of records) {
    d(o,0x04034b50);w(o+4,20);w(o+12,0x21);d(o+14,crc);d(o+18,data.length);d(o+22,data.length);w(o+26,path.length);
    bytes.set(path,o+30);bytes.set(data,o+30+path.length);
    d(c,0x02014b50);w(c+4,20);w(c+6,20);w(c+14,0x21);d(c+16,crc);d(c+20,data.length);d(c+24,data.length);w(c+28,path.length);d(c+42,o);
    bytes.set(path,c+46);c+=46+path.length;
  }
  d(c,0x06054b50);w(c+8,records.length);w(c+10,records.length);d(c+12,central);d(c+16,local);
  return bytes;
}
