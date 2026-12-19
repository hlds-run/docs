import * as THREE from 'three'
import { parseStudioModel, sampleStudioPose, STUDIO_FLAGS, studioTextureRgba } from '../model-viewer/studio-model.mjs'
import { applyBone } from '../model-viewer/render-math.mjs'
import { normalizeAssetPath } from '../../vendor/cs-viewer/local-assets/source.ts'

export const BSP_ACTOR_MODELS = new Set(['models/scientist.mdl','models/hostage.mdl','models/chick.mdl'])
const modelPath=(path:string)=>normalizeAssetPath(path)===path && /^models\/(?:[a-z0-9_. -]+\/)*[a-z0-9_. -]+\.mdl$/.test(path)
const classes = new Set(['hostage_entity','monster_scientist','cycler_sprite','cycler'])
const maxActors = 64
const maxVertices = 250_000
type Vec3 = [number,number,number]
type Entity = { index:number; classname:string; origin: readonly number[] | null; fields: readonly (readonly string[])[] }
export type BspStaticActor = { index:number; classname:string; origin:Vec3; angles:Vec3; model:string; skin:number; body:number; sequence:number|null }
export type BspActorAssetReader = (path:string,signal:AbortSignal)=>Promise<Uint8Array|null>
type Trace = { fraction:number; normal: readonly number[] | null; stuck?:boolean }
export type BspActorEnvironment = {
  tracePoint?: (start:Vec3,end:Vec3)=>Trace | null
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
  const result:BspStaticActor[]=[]
  for(const entity of entities) {
    const classname=entity.classname.toLowerCase(), origin=entity.origin
    if(!classes.has(classname)||!origin||origin.length!==3||!origin.every(Number.isFinite))continue
    const raw=property(entity,'model') || (classname==='hostage_entity'||classname==='monster_scientist' ? 'models/scientist.mdl' : '')
    const model=normalizeAssetPath(raw)
    if(!model || !modelPath(model) || (!BSP_ACTOR_MODELS.has(model)&&!hasLocal(model)))continue
    const rawAngles=property(entity,'angles')?.trim().split(/\s+/).map(Number)
    const rawYaw=property(entity,'angle')
    const yaw=rawYaw!==undefined && rawYaw.trim()!=='' && Number.isFinite(Number(rawYaw)) ? Number(rawYaw) : 0
    const angles:Vec3=rawAngles?.length===3 && rawAngles.every(Number.isFinite) ? rawAngles as Vec3
      : yaw===-1?[-90,0,0]:yaw===-2?[90,0,0]:[0,yaw,0]
    const sequence=integer(property(entity,'sequence'),-1)
    result.push({index:entity.index,classname,origin:[origin[0],origin[1],origin[2]],angles,model,
      skin:integer(property(entity,'skin')),body:Math.max(0,integer(property(entity,'body'))),sequence:sequence>=0?sequence:null})
    if(result.length>=maxActors)break
  }
  return result
}

type Model = ReturnType<typeof parseStudioModel>
type GeometryEntry = { geometry:THREE.BufferGeometry; material:THREE.MeshBasicMaterial; colorMap:THREE.DataTexture }
type Blueprint = { entries:GeometryEntry[]; vertices:number }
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

function poseIndex(model:Model, actor:BspStaticActor): number {
  if(actor.sequence!==null && model.sequences[actor.sequence]?.available)return actor.sequence
  const idle=model.sequences.findIndex((sequence:Model['sequences'][number])=>sequence.available && sequence.activity===1)
  if(idle>=0)return idle
  return model.sequences.findIndex((sequence:Model['sequences'][number])=>sequence.available)
}

export function buildBspActorBlueprint(model:Model,actor:BspStaticActor,vertexBudget=maxVertices):Blueprint {
  const skin=model.skinFamilies[actor.skin]??model.skinFamilies[0]??[]
  const seq=poseIndex(model,actor)
  const pose=sampleStudioPose(model,{sequence:Math.max(seq,0),frame:0})
  const entries:GeometryEntry[]=[]
  const textures=new Map<number,ReturnType<typeof appearance>>()
  let vertices=0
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
          const offset=i*3
          const v=applyBone(pose,src.vertexBones[i],src.positions[offset],src.positions[offset+1],src.positions[offset+2])
          position.set([v[0],v[2],-v[1]],offset)
          // Qc/SMD convention: MDL skin coordinates increase downwards.
          uv.set([src.uvs[i*2]/texture.width,src.uvs[i*2+1]/texture.height],i*2)
        }
        let material=textures.get(textureIndex)
        if(!material){material=appearance(texture);textures.set(textureIndex,material)}
        const geometry=new THREE.BufferGeometry()
        geometry.setAttribute('position',new THREE.BufferAttribute(position,3))
        geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2))
        geometry.computeBoundingSphere()
        entries.push({geometry,...material})
        vertices+=count
      }
    }
  } catch(error) {
    disposeBlueprint({entries,vertices})
    throw error
  }
  return {entries,vertices}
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
  for(const part of bp.entries){
    let material=materials.get(part.material)
    if(environment.sampleLight && !material){
      material=part.material.clone()
      materials.set(part.material,material)
    }
    group.add(new THREE.Mesh(part.geometry,material??part.material))
  }
  group.userData.instanceMaterials=[...materials.values()]
  if(environment.tracePoint || environment.sampleLight){
    group.updateMatrixWorld(true)
    const bounds=new THREE.Box3().setFromObject(group,true)
    if(!bounds.isEmpty()){
      let foot=bounds.min.y
      const floor=previewHostageFloor(actor,environment.tracePoint)
      if(floor!==null){
        const lift=floor+.125-foot
        if(lift>=-112 && lift<=40){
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
    onChange([])
  }
  async function setRows(rows:readonly BspStaticActor[],read?:BspActorAssetReader,environment?:BspActorEnvironment):Promise<void> {
    clear()
    if(!read||!rows.length)return
    const abort=new AbortController()
    controller=abort
    const signal=abort.signal
    const modelCache=new Map<string,Model|null>()
    const actorIds:number[]=[]
    let vertices=0
    for(const row of rows.slice(0,maxActors)) {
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
          }
        } catch { /* Missing/unsupported model files leave the entity marker in place. */ }
        if(signal.aborted)return
        modelCache.set(row.model,model??null)
      }
      if(!model?.textures.length)continue
      const skin=row.skin>=0 && row.skin<model.skinFamilies.length ? row.skin:0
      const bodySelectors=model.bodyParts.map((part:Model['bodyParts'][number])=>Math.floor(row.body/Math.max(1,part.base))%Math.max(1,part.models.length))
      const key=[row.model,bodySelectors.join(','),skin,poseIndex(model,row)].join(':')
      try {
        let bp=cache.get(key)
        if(!bp){
          bp=buildBspActorBlueprint(model,{...row,skin},maxVertices-vertices)
          cache.set(key,bp)
          vertices+=bp.vertices
        }
        if(!bp.entries.length)continue
        const instance=instantiate(bp,row,environment)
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
  return {group,clear,setRows,setMode,boundsFor,dispose(){clear();solid.dispose();wire.dispose()}}
}
