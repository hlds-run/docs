// Counter-Strike team mapping follows ReGameDLL 5.30.0.814
// dlls/player.cpp SelectSpawnSpot. The same generic class names are used
// by other GoldSrc games; don't infer teams from that pair alone.
const CS_OBJECTIVES=new Set([
  'info_map_parameters','func_buyzone','func_bomb_target','info_bomb_target',
  'hostage_entity','func_hostage_rescue','info_hostage_rescue','info_vip_start','func_vip_safetyzone','func_escapezone'
])
const CS_EQUIPMENT=/^(?:weapon_(?:ak47|m4a1|awp|knife|usp|glock18|deagle|famas|galil|p228|elite|fiveseven|sg550|sg552|g3sg1|scout|mp5navy|tmp|mac10|ump45|p90|m249|xm1014|m3)|item_(?:kevlar|assaultsuit|thighpack))$/
const lower=value=>typeof value==='string'?value.trim().toLowerCase():''
const entityFields=entity=>Array.isArray(entity?.fields)?entity.fields:Object.entries(entity??{})
const entityField=(entity,key)=>entityFields(entity).find(([name])=>lower(name)===key)?.[1]

export const BSP_SPAWN_STYLES=Object.freeze({
  ct:Object.freeze({label:'Counter-Terrorists (CT)', short:'CT', color:'#76baff', light:'#0a5da4'}),
  t:Object.freeze({label:'Terrorists (T)', short:'T', color:'#ffad62', light:'#9b4500'}),
  neutral:Object.freeze({label:'Player starts without team', short:'Other', color:'#80e0cf', light:'#26746e'})
})

/** Recognize standard naming or an independent CS-specific authored cue. */
export function isCounterStrikeBsp(name, entities=[]){
  const basename=lower(name).split(/[\\/]/).at(-1)?.replace(/\.bsp$/,'')??''
  if(/^(?:de|cs|as)_[a-z0-9][a-z0-9_.-]*$/.test(basename))return true
  return entities.some(entity=>{
    const type=lower(entity?.classname)
    if(CS_OBJECTIVES.has(type)||type==='info_player_terrorist'||type==='info_player_counterterrorist')return true
    if(type==='game_player_equip'&&entityFields(entity).some(([key])=>CS_EQUIPMENT.test(lower(key))))return true
    if(type==='worldspawn'){
      const path=lower(entityField(entity,'wad')).replace(/\\/g,'/')
      return /(?:^|;|\/)cstrike(?:_downloads)?\//.test(path)
    }
    return false
  })
}

export function bspSpawnTeam(classname, cs=false){
  const type=lower(classname)
  if(type==='info_player_counterterrorist'||(cs&&type==='info_player_start'))return 'ct'
  if(type==='info_player_terrorist'||(cs&&type==='info_player_deathmatch'))return 't'
  return 'neutral'
}

/** Squares for CT, diamonds for T, independent of color. */
export function bspSpawnSymbol(side, size){
  if(side==='ct')return [[-size,-size],[size,-size],[size,size],[-size,size]]
  if(side==='t')return [[0,-size*1.35],[size*1.35,0],[0,size*1.35],[-size*1.35,0]]
  return []
}

export function bspSpawnTeamLines(origin, orientation, size=6){
  const path=bspSpawnSymbol(orientation,size)
  const out=[]
  for(let i=0;i<path.length;i++){
    const [a,b]=path[i],[x,y]=path[(i+1)%path.length]
    out.push(origin[0]+a,origin[1]+b,origin[2],origin[0]+x,origin[1]+y,origin[2])
  }
  return out
}
