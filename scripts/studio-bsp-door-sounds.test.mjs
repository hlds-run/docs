import test from 'node:test'
import assert from 'node:assert/strict'
import {createStudioBspDoors} from '../src/lib/goldsrc-assets/studio-bsp-doors.mjs'
import {doorSoundPaths,doorWaveLoop,isDoorSoundPath} from '../src/lib/goldsrc-assets/studio-bsp-door-sounds.mjs'
import {encodeGoldSrcWav} from '../src/lib/goldsrc-assets/studio-audio.mjs'

test('native door sound selectors use bounded stock paths and no generic fallback',()=>{
  assert.deepEqual(doorSoundPaths({movesnd:'9',stopsnd:'4'}),{
    move:'sound/doors/doormove9.wav',stop:'sound/doors/doorstop4.wav'
  })
  assert.deepEqual(doorSoundPaths({movesnd:' 2 ',stopsnd:'0'}),{move:'sound/doors/doormove2.wav',stop:null})
  assert.deepEqual(doorSoundPaths({movesnd:'11',stopsnd:'evil.wav',noise1:'arbitrary.wav'}),{move:null,stop:null})
  assert(isDoorSoundPath('sound/doors/doormove10.wav'))
  for (const path of ['sound/doors/../doormove2.wav','sound/doors/doorstop9.wav','https://invalid/doormove1.wav'])
    assert(!isDoorSoundPath(path))
})

test('GoldSrc WAVs loop only from a valid RIFF cue, not just because they are a move sound',()=>{
  const base={samples:new Float32Array(400),sampleRate:11025,bitDepth:8}
  const wave=new Uint8Array(encodeGoldSrcWav({...base,loopStartSample:40}))
  assert.deepEqual(doorWaveLoop(wave),{start:40/11025,end:400/11025})
  assert.equal(doorWaveLoop(new Uint8Array(encodeGoldSrcWav(base))),null)
  assert.equal(doorWaveLoop(wave.slice(0,-2)),null)
})

test('door sound event order spans opening, endpoints, a blocked reversal and silent water',()=>{
  const bytes=new Uint8Array(124+3*64), v=new DataView(bytes.buffer)
  v.setInt32(0,30,true);v.setInt32(116,124,true);v.setInt32(120,3*64,true)
  for(const id of [1,2]) [0,0,0,10,40,52].forEach((value,i)=>v.setFloat32(124+id*64+4*i,value,true))
  const doors=createStudioBspDoors(bytes,[
    {classname:'func_door',model:'*1',lip:'0',wait:'.25',speed:'40',movesnd:'9',stopsnd:'4'},
    {classname:'func_door',model:'*2',lip:'0',wait:'.25',speed:'40',movesnd:'9',stopsnd:'4',spawnflags:'2147483648'}
  ])
  const player=[-20,20,20]
  const move={index:1,phase:'move',path:'sound/doors/doormove9.wav'}
  const stop={index:1,phase:'stop',path:'sound/doors/doorstop4.wav'}
  doors.advance(.05,player,false,[1,2])
  assert.deepEqual(doors.takeSoundEvents(),[move])
  for(let i=0;i<4;i++)doors.advance(.05,player,false,[])
  assert.deepEqual(doors.takeSoundEvents(),[stop])
  for(let i=0;i<5;i++)doors.advance(.05,player,false,[])
  doors.advance(.05,player,false,[],id=>id===1)
  assert.deepEqual(doors.takeSoundEvents(),[move],'blocked reversal does not restart a moving cue')
  for(let i=0;i<3;i++)doors.advance(.05,player,false,[])
  assert.deepEqual(doors.takeSoundEvents().slice(0,1),[stop])
})

test('positional cue playback cancels pending starts on mute, and stops a loop before the endpoint',async()=>{
  const {createBspDoorAudio}=await import('../src/lib/goldsrc-assets/bsp-door-audio.ts')
  const original=globalThis.AudioContext
  const voices=[], stopped=[]
  const vector=(keys)=>Object.fromEntries(keys.map(key=>[key,{value:0}]))
  class FakeContext {
    state='running'
    destination={}
    listener=vector(['positionX','positionY','positionZ','forwardX','forwardY','forwardZ','upX','upY','upZ'])
    createPanner(){return {...vector(['positionX','positionY','positionZ']),connect(){},disconnect(){}}}
    createBufferSource(){
      return {loop:false,connect(){},disconnect(){},start(){voices.push(this)},stop(){stopped.push(this)}}
    }
    decodeAudioData(bytes){return Promise.resolve({duration:400/11025,length:400})}
    close(){this.state='closed';return Promise.resolve()}
  }
  globalThis.AudioContext=FakeContext
  const layer=createBspDoorAudio()
  const at=()=>[3,4,5]
  const move={index:1,phase:'move',path:'sound/doors/doormove9.wav'}
  const stop={index:1,phase:'stop',path:'sound/doors/doorstop4.wav'}
  const bytes=new Uint8Array(encodeGoldSrcWav({samples:new Float32Array(400),sampleRate:11025,bitDepth:8,loopStartSample:40}))
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  try {
    let finish
    layer.setReader(async()=>new Promise(resolve=>{finish=resolve}))
    layer.unlock([move.path])
    layer.event(move,at)
    layer.setEnabled(false)
    finish(bytes)
    await flush()
    assert.equal(voices.length,0,'A pending load must not start after mute')
    layer.setEnabled(true)
    layer.setReader(async()=>bytes)
    layer.unlock([move.path,stop.path]); await flush()
    layer.spatial([0,0,0],[0,0,-1])
    layer.event(move,at); await flush()
    assert.equal(voices[0].loop,true)
    assert.equal(voices[0].loopStart,40/11025)
    layer.event(stop,at); await flush()
    assert.equal(stopped[0],voices[0])
    assert.equal(voices[1].loop,false)
    layer.silence()
    assert.equal(stopped[1],voices[1],'visibility loss stops the endpoint voice too')
  }finally{layer.dispose();globalThis.AudioContext=original}
})
