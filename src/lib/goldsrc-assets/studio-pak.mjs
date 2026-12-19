const maxBytes = 512 * 1024 * 1024;
const maxEntries = 32768;
function assert(ok, message) { if (!ok) throw new RangeError(message); }

export async function readStudioPak(file) {
  assert(file && typeof file.slice === 'function' && Number.isSafeInteger(file.size), 'A PAK file is required.');
  assert(file.size >= 12 && file.size <= maxBytes, 'PAK must be between 12 bytes and 512 MiB.');
  const header = new DataView(await file.slice(0,12).arrayBuffer());
  assert(header.getUint32(0,false) === 0x5041434b, 'This file is not a PACK archive.');
  const start = header.getUint32(4,true), size = header.getUint32(8,true);
  assert(start >= 12 && size % 64 === 0 && size / 64 <= maxEntries && start + size <= file.size, 'Invalid PAK directory.');
  const directory = new Uint8Array(await file.slice(start,start+size).arrayBuffer());
  const view = new DataView(directory.buffer);
  const decoder = new TextDecoder('windows-1252');
  const entries = [];
  for (let at=0; at<size; at+=64) {
    const raw = directory.subarray(at,at+56);
    const zero = raw.indexOf(0);
    const path = decoder.decode(zero < 0 ? raw : raw.subarray(0,zero)).replaceAll('\\','/');
    const offset = view.getUint32(at+56,true), length = view.getUint32(at+60,true);
    assert(path && !/[\x00-\x1f\x7f:]/.test(path) && path.split('/').every(bit => bit && bit!=='.' && bit!=='..'), 'PAK contains an unsafe entry path.');
    assert(offset >= 12 && offset + length <= file.size && !(length && offset < start+size && offset+length > start), 'PAK entry points outside its data.');
    entries.push(Object.freeze({path,length,offset,name:path.split('/').at(-1)}));
  }
  return {
    entries,
    readEntry(index) {
      assert(Number.isSafeInteger(index) && index >= 0 && index < entries.length, 'Invalid PAK entry.');
      const {offset,length} = entries[index];
      return file.slice(offset,offset+length);
    },
  };
}

export function modelCompanionsInPak(entries, index) {
  const match = /^(.*)\.mdl$/i.exec(entries[index]?.path ?? '');
  if (!match) return [];
  const target = match[1].toLowerCase();
  return entries.flatMap(({path},i)=>{
    if (i===index) return [];
    const lower = path.toLowerCase();
    if (!lower.startsWith(target)) return [];
    return /^(t|[0-9]{2})\.mdl$/.test(lower.slice(target.length)) ? [i] : [];
  });
}
