import { readFile,writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const [input,output,version] = process.argv.slice(2)
assert.ok(input&&output,'Usage: node cap-map-archive-wasm.mjs raw.wasm bounded.wasm')
const bytes=await readFile(input)
assert.equal(bytes.subarray(0,8).toString('hex'),'0061736d01000000')
const capPages=version==='v2'?16384:8192 // Hard 512 MiB (v1 asset) or 1 GiB (v2 recording) limit.
let p=8
function uleb(){
  let n=0,factor=1
  for(let i=0;i<5;i++){
    assert.ok(p<bytes.length)
    const b=bytes[p++];n+=(b&127)*factor;factor*=128
    if(!(b&128))return n
  }
  throw Error('Invalid wasm section length.')
}
function writeUleb(n){
  const v=[]
  do{const b=n&127;n=Math.floor(n/128);v.push(n?b|128:b)}while(n)
  return v
}
let memSeen=false
const out=[bytes.subarray(0,8)]
while(p<bytes.length){
  const start=p,id=bytes[p++],length=uleb(),end=p+length
  assert.ok(end<=bytes.length)
  if(id===5){
    assert.equal(memSeen,false);memSeen=true
    assert.equal(uleb(),1,'Expected one Go linear memory')
    const flags=uleb(),min=uleb()
    assert.ok(flags===0||flags===1,'Expected nonshared 32-bit Go memory')
    const max=flags===1?Math.min(uleb(),capPages):capPages
    assert.equal(p,end)
    assert.ok(min<=max)
    const body=[1,1,...writeUleb(min),...writeUleb(max)]
    out.push(Buffer.from([id,...writeUleb(body.length),...body]))
  } else out.push(bytes.subarray(start,end))
  p=end
}
assert.equal(memSeen,true)
const rewritten=Buffer.concat(out)
assert.equal(WebAssembly.validate(rewritten),true)
await writeFile(output,rewritten)
