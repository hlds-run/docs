// Initial armoury_entity metadata from ReGameDLL 5.30.0.814
// dlls/weapons.h ArmouryItemPack and dlls/weapons.cpp CArmoury.
// IDs 0–18 are classic; 19–29 are ReGameDLL additions. Models are not
// bundled by Asset Studio: this is only an index into approved/local assets.
const pickups=[
  ['mp5','MP5 Navy'],['tmp','TMP'],['p90','P90'],['mac10','MAC-10'],
  ['ak47','AK-47'],['sg552','SG 552'],['m4a1','M4A1'],['aug','AUG'],
  ['scout','Scout'],['g3sg1','G3SG1'],['awp','AWP'],['m3','M3'],['xm1014','XM1014'],
  ['m249','M249'],['flashbang','Flashbang'],['hegrenade','HE grenade'],
  ['kevlar','Kevlar'],['assault','Kevlar and helmet'],['smokegrenade','Smoke grenade'],
  ['shield','Tactical shield'],['famas','FAMAS'],['sg550','SG 550'],
  ['galil','Galil'],['ump45','UMP-45'],['glock18','Glock 18'],['usp','USP'],
  ['elite','Dual Elites'],['fiveseven','Five-SeveN'],['p228','P228'],['deagle','Desert Eagle'],
].map(([stem,label],id)=>Object.freeze({id,label,model:'models/w_'+stem+'.mdl'}))
export const BSP_ARMOURY_MODELS=new Set(pickups.map(item=>item.model))

function field(entity,key){
  const rows=entity.fields??[]
  for(let i=rows.length-1;i>=0;i--)
    if(rows[i][0]?.toLowerCase()===key)return rows[i][1]
}
function integer(value){
  if(typeof value!=='string'||!/^[-+]?\d+$/.test(value.trim()))return null
  const n=Number(value)
  return Number.isInteger(n)&&n>=-0x80000000&&n<=0x7fffffff?n:null
}

/** One authored entity, one visual model. Quantity is metadata, not copies.
 * Map disable rules depend on server match settings, not an armoury bit. */
export function bspArmouryPickup(entity){
  if(entity?.classname?.toLowerCase()!=='armoury_entity')return null
  const raw=field(entity,'item')
  const id=raw===undefined?0:integer(raw)
  if(id===null||!pickups[id])return null
  const count=integer(field(entity,'count'))
  return {...pickups[id],count:count>0?count:1}
}

/** ReHLDS DROP_TO_FLOOR: bounded downward sweep from the entity's origin.
 * A stock world MDL has no explicit solid hull. Keep its original model
 * origin and orientation; don't snap animated/rotated mesh extrema down. */
export function previewArmouryFloor(origin,tracePoint){
  if(!tracePoint||!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite))return null
  const [x,y,z]=origin
  try{
    const hit=tracePoint(origin,[x,y,z-256])
    if(!hit||hit.stuck||!Number.isFinite(hit.fraction)||hit.fraction<0||
       hit.fraction>=1||!Number.isFinite(hit.normal?.[2])||hit.normal[2]<.7)return null
    // RecursiveHullCheck backs off by DIST_EPSILON along the plane normal.
    return Math.min(z,z-256*hit.fraction+.03125/hit.normal[2])
  }catch{return null}
}
