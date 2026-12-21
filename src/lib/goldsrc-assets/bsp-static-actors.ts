import * as THREE from 'three'
import { parseStudioModel, sampleStudioPose, STUDIO_FLAGS, studioTextureRgba } from '../model-viewer/studio-model.mjs'
import { normalizeAssetPath } from '../../vendor/cs-viewer/local-assets/source.ts'
import { BSP_ARMOURY_MODELS, bspArmouryPickup, previewArmouryFloor } from './studio-bsp-armoury.mjs'

const baseActorModels = new Set(['models/scientist.mdl','models/hostage.mdl','models/chick.mdl','models/orange.mdl'])
export const BSP_ACTOR_MODELS = new Set([...baseActorModels,...BSP_ARMOURY_MODELS])
const modelPath=(path:string)=>normalizeAssetPath(path)===path && /^models\/(?:[a-z0-9_. -]+\/)*[a-z0-9_. -]+\.mdl$/.test(path)
const classes = new Set(['hostage_entity','monster_scientist','cycler_sprite','cycler','armoury_entity'])
const maxActors = 64
const maxPickups = 256
const maxVertices = 250_000
const maxAnimatedVertices = 48_000
const animationInterval = 1000 / 30
const ACT_IDLE = 1, STUDIO_LOOPING = 1
type Vec3 = [number,number,number]
type Entity = { index:number; classname:string; origin: readonly number[] | null; fields: readonly (readonly string[])[] }
export type BspStaticActor = { index:number; classname:string; origin:Vec3; angles:Vec3; model:string; skin:number; body:number; sequence:number|null; rate?:number }
export type BspActorAssetReader = (path:string,signal:AbortSignal)=>Promise<Uint8Array|null>
type Trace = { fraction:number; normal: readonly number[] | null; stuck?:boolean }
export type BspActorEnvironment = {
  tracePoint?: (start:Vec3,end:Vec3)=>Trace | null
  tracePickupPoint?: (start:Vec3,end:Vec3)=>Trace | null
  hostageRestHeight?: (origin:Vec3)=>number | null
  sampleLight?: (point:THREE.Vector3,color:THREE.Color)=>THREE.Color | null
}

export function previewHostageFloor(actor:BspStaticActor, tracePoint:BspActorEnvironment['tracePoint']):number | null {
  if (!tracePoint || !['hostage_entity','monster_scientist'].includes(actor.classname)) return null
  const [x,y,z]=actor.origin
  const end:Vec3=[x,y,z-96]
  for(const height of [z+4,z]){
    const start:Vec3=[x,y,height]
    let hit:Trace | null
    try { hit=tracePoint(start,end) } catch { return null }
    if(!hit || hit.stuck || !hit.normal || !Number.isFinite(hit.fraction) || hit.fraction<0 ||
      hit.fraction>=1 || !Number.isFinite(hit.normal[2]) || hit.normal[2]<.7)continue
    return height+(end[2]-height)*hit.fraction
  }
  return null
}


const property = (entity: Entity, name:string) => entity.fields.find(([key])=>key.toLowerCase()===name)?.[1]
const integer = (value:string|undefined, fallback=0) => {
  const numeric = Number(value)
  return /^[+-]?\d+$/.test(value ?? '') && Number.isSafeInteger(numeric) && Math.abs(numeric)<=0x7fffffff ? numeric : fallback
}
export function collectBspStaticActors(entities:readonly Entity[],hasLocal:(path:string)=>boolean=()=>false): BspStaticActor[] {
  const result:BspStaticActor[]=[], pickups:BspStaticActor[]=[]
  for(const entity of entities) {
    const classname=entity.classname.toLowerCase(), origin=entity.origin
    if(!classes.has(classname)||!origin||origin.length!==3||!origin.every(Number.isFinite))continue
    const pickup=bspArmouryPickup(entity)
    if(classname==='armoury_entity'&&!pickup)continue
    const group=pickup?pickups:result
    if(group.length>=(pickup?maxPickups:maxActors))continue
    const raw=pickup?.model ?? (property(entity,'model') || (classname==='hostage_entity'||classname==='monster_scientist' ? 'models/scientist.mdl' : ''))
    const model=normalizeAssetPath(raw)
    if(!model || !modelPath(model) || (!pickup&&!baseActorModels.has(model)&&!hasLocal(model)))continue
    const rawAngles=property(entity,'angles')?.trim().split(/\s+/).map(Number)
    const rawYaw=property(entity,'angle')
    const yaw=rawYaw!==undefined && rawYaw.trim()!=='' && Number.isFinite(Number(rawYaw)) ? Number(rawYaw) : 0
    const angles:Vec3=rawAngles?.length===3 && rawAngles.every(Number.isFinite) ? rawAngles as Vec3
      : yaw===-1?[-90,0,0]:yaw===-2?[90,0,0]:[0,yaw,0]
    const sequence=integer(property(entity,'sequence'),-1)
    const rawRate=property(entity,'framerate')?.trim()
    const parsedRate=rawRate ? Number(rawRate) : NaN
    const rate=Number.isFinite(parsedRate) && parsedRate>=0 && parsedRate<=4 ? parsedRate : 1
    group.push({index:entity.index,classname,origin:[origin[0],origin[1],origin[2]],angles,model,
      skin:integer(property(entity,'skin')),body:Math.max(0,integer(property(entity,'body'))),sequence:pickup?0:sequence>=0?sequence:null,rate:pickup?0:rate})
    if(result.length>=maxActors&&pickups.length>=maxPickups)break
  }
  // Keep the existing NPC/decorative budget separate from dense pickup maps.
  return [...result,...pickups]
}

type Model = ReturnType<typeof parseStudioModel>
type GeometryEntry = { geometry:THREE.BufferGeometry; material:THREE.MeshBasicMaterial; colorMap:THREE.DataTexture; source:Model['bodyParts'][number]['models'][number]['meshes'][number] }
type Animation = { model:Model; controllers:number[]; sequence:number; fps:number; end:number; loop:boolean; epoch:number; frame:number }
type Blueprint = { entries:GeometryEntry[]; vertices:number; boundsRadius?:number; animation?:Animation }
function deform(entry:GeometryEntry, pose:Float32Array): void {
  const {source,geometry}=entry
  const attr=geometry.getAttribute('position') as THREE.BufferAttribute
  const positions=attr.array
  for(let i=0;i<attr.count;i++) {
    const j=i*3, o=source.vertexBones[i]*16
    const x=source.positions[j], y=source.positions[j+1], z=source.positions[j+2]
    if(!Number.isInteger(o) || o<0 || o+15>=pose.length) {
      positions[j]=x;positions[j+1]=z;positions[j+2]=-y
      continue
    }
    positions[j]=pose[o]*x + pose[o+4]*y + pose[o+8]*z + pose[o+12]
    positions[j+1]=pose[o+2]*x + pose[o+6]*y + pose[o+10]*z + pose[o+14]
    positions[j+2]=-(pose[o+1]*x + pose[o+5]*y + pose[o+9]*z + pose[o+13])
  }
  attr.needsUpdate=true
}
function angleTransform([p,y,r]:Vec3):THREE.Quaternion {
  const basis = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2)
  const radians=THREE.MathUtils.degToRad
  const local=new THREE.Quaternion().setFromEuler(new THREE.Euler(radians(r),radians(p),radians(y),'ZYX'))
  return basis.clone().multiply(local).multiply(basis.invert())
}

function appearance(texture:Model['textures'][number]):{material:THREE.MeshBasicMaterial; colorMap:THREE.DataTexture} {
  const colorMap=new THREE.DataTexture(studioTextureRgba(texture),texture.width,texture.height,THREE.RGBAFormat)
  colorMap.colorSpace=THREE.SRGBColorSpace
  colorMap.minFilter=THREE.LinearMipmapLinearFilter
  colorMap.magFilter=THREE.LinearFilter
  colorMap.generateMipmaps=true
  colorMap.wrapS=colorMap.wrapT=THREE.RepeatWrapping
  colorMap.needsUpdate=true
  const additive=Boolean(texture.flags & STUDIO_FLAGS.ADDITIVE)
  const material=new THREE.MeshBasicMaterial({
    map:colorMap,side:THREE.DoubleSide,toneMapped:false,
    alphaTest:texture.flags & STUDIO_FLAGS.MASKED ? .5 : 0,
    transparent:additive,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending,
  })
  return {material,colorMap}
}

// Studio cyclers routinely have no ACT_IDLE mapping even when a sequence is
// explicitly named idle. Use only a flagged loop on that authored idle clip.
function loopingIdle(sequence: Model['sequences'][number], classname: string): boolean {
  return Boolean(sequence.flags & STUDIO_LOOPING) && (sequence.activity === ACT_IDLE ||
    (classname === 'cycler_sprite' || classname === 'cycler') && /^idle$/i.test(sequence.name))
}

function poseIndex(model:Model, actor:BspStaticActor): number {
  if(actor.sequence!==null && model.sequences[actor.sequence]?.available)return actor.sequence
  const loop=model.sequences.findIndex((s:Model['sequences'][number])=>s.available && loopingIdle(s,actor.classname))
  if(loop>=0)return loop
  const idle=model.sequences.findIndex((sequence:Model['sequences'][number])=>sequence.available && sequence.activity===ACT_IDLE)
  if(idle>=0)return idle
  return model.sequences.findIndex((sequence:Model['sequences'][number])=>sequence.available)
}

// Both stock hostage models have a -60..60 head yaw channel whose
// authored rest byte is zero (the end of the range, not zero degrees).
function hostageGazeControllers(model:Model,actor:BspStaticActor):number[] {
  if(actor.classname!=='hostage_entity' ||
    (actor.model!=='models/hostage.mdl' && actor.model!=='models/scientist.mdl'))return []
  const head=model.boneControllers.find((c:Model['boneControllers'][number])=>c.index===0 &&
    c.type===8 && /\bhead$/i.test(model.bones[c.bone]?.name??''))
  return head && Number.isFinite(head.start) && Number.isFinite(head.end) &&
    Math.min(head.start,head.end)<0 && Math.max(head.start,head.end)>0
    ? [-head.start/(head.end-head.start)] : []
}

function authoredAnimation(model:Model,actor:BspStaticActor,sequence:number,controllers:number[]):Animation | undefined {
  const clip=model.sequences[sequence]
  const rate=actor.rate??1
  if (!clip?.available || clip.frames<2 || !(clip.fps>0 && clip.fps<=120) || !(rate>0 && rate<=4)) return
  const loop=Boolean(clip.flags&STUDIO_LOOPING)
  // Do not play an arbitrary unmarked fallback like a death/movement clip.
  // Explicit map sequence numbers remain authoritative, including one-shots.
  if(actor.sequence===null && !loopingIdle(clip,actor.classname))return
  return {model,controllers,sequence,fps:clip.fps*rate,end:clip.frames-1,loop,epoch:-1,frame:0}
}
export function buildBspActorBlueprint(model:Model,actor:BspStaticActor,vertexBudget=maxVertices,animate=true):Blueprint {
  const skin=model.skinFamilies[actor.skin]??model.skinFamilies[0]??[]
  const seq=poseIndex(model,actor)
  const controllers=hostageGazeControllers(model,actor)
  const animation=animate ? authoredAnimation(model,actor,seq,controllers) : undefined
  const pose=sampleStudioPose(model,{sequence:Math.max(seq,0),frame:0,controllers})
  const entries:GeometryEntry[]=[]
  const textures=new Map<number,ReturnType<typeof appearance>>()
  let vertices=0, boundsRadius=1
  try {
    for(const part of model.bodyParts) {
      const component=part.models[Math.floor(actor.body/Math.max(1,part.base))%part.models.length]
      if(!component)continue
      for(const src of component.meshes) {
        const textureIndex=skin[src.skinRef]??0
        const texture=model.textures[textureIndex]
        if(!texture || !src.triangles)continue
        const count=src.triangles*3
        if(vertices+count>vertexBudget)throw Error('Static entity preview geometry exceeds its budget.')
        const position=new Float32Array(count*3), uv=new Float32Array(count*2)
        for(let i=0;i<count;i++) {
          // Qc/SMD convention: MDL skin coordinates increase downwards.
          uv.set([src.uvs[i*2]/texture.width,src.uvs[i*2+1]/texture.height],i*2)
        }
        let material=textures.get(textureIndex)
        if(!material){material=appearance(texture);textures.set(textureIndex,material)}
        const geometry=new THREE.BufferGeometry()
        const attribute=new THREE.BufferAttribute(position,3)
        if(animation)attribute.setUsage(THREE.DynamicDrawUsage)
        geometry.setAttribute('position',attribute)
        geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2))
        const entry={geometry,...material,source:src}
        deform(entry,pose)
        geometry.computeBoundingSphere()
        const sphere=geometry.boundingSphere!
        const radius=sphere.center.length()+sphere.radius
        boundsRadius=Math.max(boundsRadius,radius)
        if(animation){
          // Keep the original pose's bounds for initial floor placement. A
          // conservative animation sphere covers authored clip movement.
          const clip=model.sequences[seq]
          const bound=Math.hypot(...clip.min.map((n:number,i:number)=>Math.max(Math.abs(n),Math.abs(clip.max[i]))))
          sphere.radius=Math.max(radius*1.25,Number.isFinite(bound)?bound:0)
          sphere.center.set(0,0,0)
          boundsRadius=Math.max(boundsRadius,sphere.radius)
        }
        entries.push(entry)
        vertices+=count
      }
    }
  } catch(error) {
    disposeBlueprint({entries,vertices})
    throw error
  }
  return {entries,vertices,boundsRadius,animation}
}

function disposeBlueprint(bp:Blueprint):void {
  const disposed=new Set<THREE.Material>()
  for(const entry of bp.entries){
    entry.geometry.dispose()
    if(!disposed.has(entry.material)){
      disposed.add(entry.material)
      entry.material.dispose()
      entry.colorMap.dispose()
    }
  }
}
function instantiate(bp:Blueprint,actor:BspStaticActor,environment:BspActorEnvironment={}):THREE.Group {
  const materials=new Map<THREE.MeshBasicMaterial,THREE.MeshBasicMaterial>()
  const group=new THREE.Group()
  group.name='BSP static actor #'+actor.index+' '+actor.classname
  group.userData.bspEntityIndex=actor.index
  group.position.set(actor.origin[0],actor.origin[2],-actor.origin[1])
  group.quaternion.copy(angleTransform(actor.angles))
  const pickupFloor=actor.classname==='armoury_entity'?previewArmouryFloor(actor.origin,environment.tracePickupPoint??environment.tracePoint):null
  if(pickupFloor!==null){
    group.position.y=pickupFloor
    group.userData.bspActorFloor=pickupFloor
  }
  for(const part of bp.entries){
    let material=materials.get(part.material)
    if(environment.sampleLight && !material){
      material=part.material.clone()
      materials.set(part.material,material)
    }
    group.add(new THREE.Mesh(part.geometry,material??part.material))
  }
  group.userData.instanceMaterials=[...materials.values()]
  if(environment.tracePoint || environment.hostageRestHeight || environment.sampleLight){
    group.updateMatrixWorld(true)
    const bounds=new THREE.Box3().setFromObject(group,true)
    if(!bounds.isEmpty()){
      let foot=bounds.min.y
      const authoritativeFloor=['hostage_entity','monster_scientist'].includes(actor.classname)
        ? environment.hostageRestHeight?.(actor.origin) : null
      const floor=authoritativeFloor??previewHostageFloor(actor,environment.tracePoint)
      if(floor!==null){
        const lift=floor+.125-foot
        if(lift>=(authoritativeFloor==null?-112:-288) && lift<=40){
          group.position.y+=lift
          foot+=lift
          group.userData.bspActorFloor=floor
        }
      }
      try {
        const light=environment.sampleLight?.(new THREE.Vector3(group.position.x,foot,group.position.z),new THREE.Color())
        if(light && [light.r,light.g,light.b].every(Number.isFinite)){
          for(const material of materials.values())material.color.copy(light)
        }
      } catch { /* Missing/unusable lighting does not remove a static model. */ }
    }
  }
  return group
}

export function createBspStaticActorLayer(onChange:(actorIds:readonly number[])=>void) {
  const group=new THREE.Group()
  group.name='Static GoldSrc entity previews'
  let controller:AbortController|null=null
  let cache=new Map<string,Blueprint>()
  const solid=new THREE.MeshBasicMaterial({color:0xb0a697,side:THREE.DoubleSide,toneMapped:false})
  const wire=new THREE.MeshBasicMaterial({color:0x9fe0c8,wireframe:true,toneMapped:false})
  let mode:'textured'|'solid'|'wireframe'='textured'
  let animationsEnabled = true, elapsed = 0, tick = 0, lastVisible=0
  let tracePoint:BspActorEnvironment['tracePoint']
  const active=new Set<Blueprint>()
  const frustum=new THREE.Frustum(), clipMatrix=new THREE.Matrix4(), clipSphere=new THREE.Sphere()
  function suspendAnimation():void { lastVisible=0 }
  function setAnimationEnabled(enabled:boolean):void {
    animationsEnabled=enabled
    lastVisible=0
  }
  function advance(now:number,camera:THREE.Camera):boolean {
    if(!animationsEnabled || !group.visible || !group.children.length){lastVisible=0;return false}
    if(!Number.isFinite(now))return false
    if(now-tick<animationInterval && lastVisible)return true
    tick=now
    camera.updateMatrixWorld(true)
    frustum.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    active.clear()
    const quakeCamera:Vec3=[camera.position.x,-camera.position.z,camera.position.y]
    for(const instance of group.children){
      const bp=instance.userData.bspActorBlueprint as Blueprint
      const animation=bp.animation
      if(!animation || (!animation.loop && animation.frame>=animation.end) || active.has(bp)) continue
      clipSphere.center.copy(instance.position)
      clipSphere.radius=bp.boundsRadius??1
      if(clipSphere.center.distanceToSquared(camera.position)>1350**2 || !frustum.intersectsSphere(clipSphere))continue
      if(tracePoint){
        const {x,y,z}=instance.position, h=Math.min(60,clipSphere.radius)
        const visible=[h*.7,h*.4].some(height=>{
          try {
            const hit=tracePoint?.(quakeCamera,[x,-z,y+height])
            return !hit || hit.stuck || hit.fraction>=.997
          } catch { return true }
        })
        if(!visible)continue
      }
      active.add(bp)
    }
    if(!active.size){lastVisible=0;return false}
    if(lastVisible) elapsed+=Math.max(0,Math.min(80,now-lastVisible))
    lastVisible=now
    let animated=false
    for(const bp of active){
      const motion=bp.animation!
      if(motion.epoch<0) motion.epoch=elapsed
      const raw=(elapsed-motion.epoch)*motion.fps/1000
      const frame=motion.loop?raw%motion.end:Math.min(raw,motion.end)
      if(frame!==motion.frame){
        const pose=sampleStudioPose(motion.model,{sequence:motion.sequence,frame,controllers:motion.controllers})
        for(const entry of bp.entries)deform(entry,pose)
        motion.frame=frame
      }
      if(motion.loop || frame<motion.end)animated=true
    }
    if(!animated)lastVisible=0
    return animated
  }
  function setMode(next:typeof mode):void {
    mode=next
    for(const actor of group.children) for(const object of actor.children) {
      const mesh=object as THREE.Mesh
      mesh.material=next==='solid'?solid:next==='wireframe'?wire:mesh.userData.textured
    }
  }
  function clear():void {
    controller?.abort()
    for(const actor of group.children)
      for(const material of actor.userData.instanceMaterials ?? [])material.dispose()
    group.clear()
    for(const entry of cache.values())disposeBlueprint(entry)
    cache=new Map()
    active.clear(); tracePoint=undefined; elapsed=0; tick=0; lastVisible=0
    onChange([])
  }
  async function setRows(rows:readonly BspStaticActor[],read?:BspActorAssetReader,environment?:BspActorEnvironment):Promise<void> {
    clear()
    if(!read||!rows.length)return
    tracePoint=environment?.tracePoint
    const abort=new AbortController()
    controller=abort
    const signal=abort.signal
    const modelCache=new Map<string,Model|null>()
    const actorIds:number[]=[]
    let vertices=0, animatedVertices=0
    const preview=rows.slice(0,maxActors+maxPickups)
    for(const row of preview) {
      if(signal.aborted)return
      if(!modelPath(row.model))continue
      let model=modelCache.get(row.model)
      if(model===undefined) {
        try {
          const bytes=await read(row.model,signal)
          if(signal.aborted)return
          if(bytes) {
            const companionsByName=new Map<string,Uint8Array>()
            const companion=row.model.slice(0,-4)+'t.mdl'
            // Do not fetch a companion if the same model contains an inline texture table.
            if(companion && bytes.byteLength>=184 && new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getInt32(180,true)===0) {
              const data=await read(companion,signal)
              if(signal.aborted)return
              if(data)companionsByName.set(companion.split('/').at(-1)!,data)
            }
            model=parseStudioModel(bytes,{name:row.model,companions:companionsByName})
            const groups=new Set<number>()
            for(const actor of preview) {
              if(actor.model!==row.model)continue
              const selected=actor.sequence===null
                ? model.sequences.find((clip:Model['sequences'][number])=>loopingIdle(clip,actor.classname))
                : model.sequences[actor.sequence]
              if(selected && !selected.available && selected.group>0 && selected.group<=99) groups.add(selected.group)
            }
            // Stock idle clips are all embedded. A custom map may explicitly
            // use split studio groups; ask only for selected companion files.
            let animationBytes=0
            for(const group of [...groups].slice(0,8)) {
              const related=row.model.slice(0,-4)+String(group).padStart(2,'0')+'.mdl'
              try {
                const data=await read(related,signal)
                if(signal.aborted)return
                if(data && data.byteLength>=76 && animationBytes+data.byteLength<=16*1024*1024) {
                  const name=related.split('/').at(-1)!
                  companionsByName.set(name,data)
                  try {
                    model=parseStudioModel(bytes,{name:row.model,companions:companionsByName})
                    animationBytes+=data.byteLength
                  } catch { companionsByName.delete(name) }
                }
              } catch { /* Leave the model on its usable embedded poses. */ }
            }
          }
        } catch { /* Missing/unsupported model files leave the entity marker in place. */ }
        if(signal.aborted)return
        modelCache.set(row.model,model??null)
      }
      if(!model?.textures.length)continue
      const skin=row.skin>=0 && row.skin<model.skinFamilies.length ? row.skin:0
      const bodySelectors=model.bodyParts.map((part:Model['bodyParts'][number])=>Math.floor(row.body/Math.max(1,part.base))%Math.max(1,part.models.length))
      const key=[row.model,row.classname,bodySelectors.join(','),skin,poseIndex(model,row),row.sequence===null?'idle':'map',row.rate??1].join(':')
      try {
        let bp=cache.get(key)
        if(!bp){
          bp=buildBspActorBlueprint(model,{...row,skin},maxVertices-vertices)
          if(bp.animation && animatedVertices+bp.vertices>maxAnimatedVertices)bp.animation=undefined
          if(bp.animation)animatedVertices+=bp.vertices
          cache.set(key,bp)
          vertices+=bp.vertices
        }
        if(!bp.entries.length)continue
        const instance=instantiate(bp,row,environment)
        instance.userData.bspActorBlueprint=bp
        for(const mesh of instance.children as THREE.Mesh[])mesh.userData.textured=mesh.material
        group.add(instance)
        actorIds.push(row.index)
      } catch { /* Geometry outside the additional scene budget remains a marker. */ }
    }
    if(!signal.aborted){setMode(mode);onChange(actorIds)}
  }
  function boundsFor(entityIndex:number):THREE.Box3 | null {
    const actor=group.children.find(child=>child.userData.bspEntityIndex===entityIndex)
    if(!actor)return null
    actor.updateWorldMatrix(true,true)
    const bounds=new THREE.Box3().setFromObject(actor,true)
    return bounds.isEmpty()?null:bounds
  }
  return {group,clear,setRows,setMode,boundsFor,advance,setAnimationEnabled,suspendAnimation,dispose(){clear();solid.dispose();wire.dispose()}}
}
