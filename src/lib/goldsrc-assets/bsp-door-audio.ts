import { doorWaveLoop, isDoorSoundPath } from './studio-bsp-door-sounds.mjs'

type Vec3 = readonly number[]
type Wave = { buffer: AudioBuffer; loop: { start:number; end:number } | null }
type ReadDoorSound = (path:string, signal:AbortSignal)=>Promise<Uint8Array|null>
type DoorEvent = { index:number; phase:'move'|'stop'; path:string|null }
type Playing = { source:AudioBufferSourceNode; panner:PannerNode }
const MAX_VOICES=16, AUDIBLE_RADIUS=900

/** Map-only sounds, initialized on a gesture; original assets are never synthesized. */
export function createBspDoorAudio() {
  let context:AudioContext|null = null, abort=new AbortController(), enabled=true, disposed=false
  let reader:ReadDoorSound|undefined
  let listener:Vec3=[0,0,0], generation=0
  const waves=new Map<string,Promise<Wave|null>>()
  const playing=new Map<number,Playing>()
  const latest=new Map<number,number>()
  let sequence=0

  function stop(index:number) {
    const voice=playing.get(index)
    if (!voice) return
    playing.delete(index)
    try { voice.source.stop() } catch { /* Already ended. */ }
    voice.source.disconnect()
    voice.panner.disconnect()
  }
  function silence():void {
    generation++
    latest.clear()
    for(const index of playing.keys()) stop(index)
  }
  function setReader(next:ReadDoorSound|undefined, reset=false):void {
    if(!reset && next===reader)return
    silence()
    abort.abort()
    abort=new AbortController()
    waves.clear()
    reader=next
  }
  function wave(path:string):Promise<Wave|null> {
    if (!context || !reader || !isDoorSoundPath(path) || disposed) return Promise.resolve(null)
    const existing=waves.get(path)
    if(existing)return existing
    const active=context, sign=abort.signal
    const load=reader
    const result=(async()=>{
      try {
        const bytes=await load(path,sign)
        if(sign.aborted||!bytes||bytes.byteLength<44||bytes.byteLength>1024*1024)return null
        const loop=doorWaveLoop(bytes)
        const buffer=await active.decodeAudioData(Uint8Array.from(bytes).buffer)
        return sign.aborted||buffer.duration>30||!buffer.length ? null : {buffer,loop}
      } catch { return null }
    })()
    waves.set(path,result)
    return result
  }
  function unlock(paths: Iterable<string|null>):void {
    if(!enabled || disposed || !reader || typeof globalThis.AudioContext!=='function')return
    const selected=[...new Set(paths)].filter((path):path is string=>isDoorSoundPath(path))
    if(!selected.length)return
    try {
      context??=new AudioContext()
      const epoch=generation
      const prepare=()=>{
        if(enabled&&!disposed&&epoch===generation)for(const path of selected)void wave(path)
      }
      if(context.state==='running')prepare()
      else void context.resume().then(prepare).catch(()=>{})
    } catch { /* Playback is optional, never blocks the map controls. */ }
  }
  function place(panner:PannerNode,p:Vec3):void {
    panner.positionX.value=p[0]; panner.positionY.value=p[1]; panner.positionZ.value=p[2]
  }
  function spatial(position:Vec3, forward:Vec3):void {
    listener=position
    if(!context)return
    const l=context.listener
    l.positionX.value=position[0];l.positionY.value=position[1];l.positionZ.value=position[2]
    l.forwardX.value=forward[0];l.forwardY.value=forward[1];l.forwardZ.value=forward[2]
    l.upX.value=0;l.upY.value=1;l.upZ.value=0
  }
  function near(position:Vec3):boolean {
    return Math.hypot(...position.map((x,i)=>x-listener[i]))<=AUDIBLE_RADIUS
  }
  function event({index,phase,path}:DoorEvent, at:()=>Vec3|null):void {
    stop(index)
    const marker=++sequence, epoch=generation
    latest.set(index,marker)
    const where=at()
    if(!context || context.state!=='running' || !enabled || !where || !near(where) || !path || disposed)return
    void wave(path).then(sample=>{
      const active=context, position=at()
      if(!sample || !active || active.state!=='running' || !enabled || generation!==epoch ||
        latest.get(index)!==marker || !position || !near(position) || disposed)return
      try {
        if(playing.size>=MAX_VOICES)return
        const source=active.createBufferSource(), panner=active.createPanner()
        source.buffer=sample.buffer
        if(phase==='move' && sample.loop) {
          source.loop=true
          source.loopStart=sample.loop.start
          source.loopEnd=Math.min(sample.loop.end,sample.buffer.duration)
        }
        panner.panningModel='equalpower'
        panner.distanceModel='linear'
        panner.refDistance=64
        panner.maxDistance=AUDIBLE_RADIUS
        panner.rolloffFactor=1
        place(panner,position)
        source.connect(panner)
        panner.connect(active.destination)
        const voice={source,panner}
        playing.set(index,voice)
        source.onended=()=>{
          if(playing.get(index)===voice){playing.delete(index);source.disconnect();panner.disconnect()}
        }
        source.start()
      } catch { stop(index) }
    })
  }
  return {
    setReader, resetMap:()=>setReader(reader,true), unlock, silence, spatial, event,
    update(position:(index:number)=>Vec3|null) {
      for(const [index,voice] of playing){
        const p=position(index)
        if(p&&near(p))place(voice.panner,p)
        else stop(index)
      }
    },
    setEnabled(value:boolean) {
      enabled=value
      if(!value)silence()
    },
    dispose() {
      disposed=true
      setReader(undefined,true)
      if(context)void context.close().catch(()=>{})
      context=null
    },
  }
}
