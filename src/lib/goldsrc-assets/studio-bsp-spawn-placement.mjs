// GoldSrc's standing hull is 32 units wide and 72 units tall. Give new
// starts a small safety margin, while allowing vertically separate floors.
const SPACE_XY=36, SPACE_Z=72, MAX_DROP=1024
const lifts=[.0625,1,2,4,8,12,18]
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
const addZ=(p,z)=>[p[0],p[1],p[2]+z]
const inside=n=>n===-1||(n<=-3&&n>=-5)||(n<=-9&&n>=-14)
export function findNearbyBspSpawn(environment, origin, occupied, yaw=0) {
  if(!environment||!valid(origin))return null
  const {trace,isSolid,pointContents}=environment
  const clearance=p=>inside(pointContents(p))&&!isSolid(p,false)
  const floorFrom=(p,drop)=>{
    const hit=trace(p,addZ(p,-drop),false)
    return !hit?.stuck&&hit?.normal?.[2]>=.7&&valid(hit.point)?hit.point:null
  }
  let anchor=origin
  if(!clearance(anchor)){
    // Some original starts sit a little inside the expanded floor.
    const above=lifts.map(z=>addZ(origin,z)).find(clearance)
    const floor=above&&floorFrom(above,20)
    if(!floor||Math.abs(floor[2]-origin[2])>18||!clearance(floor))return null
    anchor=floor
  }
  const lower=floorFrom(anchor,MAX_DROP)
  if(!lower)return null
  const grounded=anchor[2]-lower[2]<=3
  const angle=(Number.isFinite(yaw)?yaw:0)*Math.PI/180
  const forward=[Math.cos(angle),Math.sin(angle)]
  const directions=[[-forward[1],forward[0]],forward]
  for(const [a,b] of [[1,1],[-1,1]]) directions.push([(directions[0][0]*a+forward[0]*b)*Math.SQRT1_2,(directions[0][1]*a+forward[1]*b)*Math.SQRT1_2])
  for(const radius of [40,56,72,96]) for(const dir of directions) for(const sign of [1,-1]){
    let point=[anchor[0]+radius*dir[0]*sign,anchor[1]+radius*dir[1]*sign,anchor[2]]
    if(grounded){
      const above=lifts.map(z=>addZ(point,z)).find(clearance)
      const floor=above&&floorFrom(above,36)
      if(!floor||Math.abs(floor[2]-lower[2])>18)continue
      point=[point[0],point[1],floor[2]]
    }else if(!clearance(point)||!floorFrom(point,MAX_DROP))continue
    point=point.map(n=>Math.round(n*100)/100)
    if(!clearance(point) || occupied.some(p=>valid(p)&&Math.abs(point[0]-p[0])<SPACE_XY&&Math.abs(point[1]-p[1])<SPACE_XY&&Math.abs(point[2]-p[2])<SPACE_Z))continue
    const path=trace(anchor,point,false)
    if(!path?.stuck&&path?.fraction===1)return point
  }
  return null
}
