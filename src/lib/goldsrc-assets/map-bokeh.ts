/** Aperture shape in image space; the rounded default keeps the classic viewport blur. */
export const mapBokehShapes = [
  ['round', 'Round'], ['triangle', 'Triangle'], ['square', 'Square'],
  ['hexagon', 'Hexagon'], ['star', 'Star'], ['heart', 'Heart'],
] as const
export type MapBokehShape = typeof mapBokehShapes[number][0]
type Point = readonly [number, number]
export const maxBokehTaps = 128

function polygon(sides: number, inner = 1): Point[] {
  const count = sides * (inner < 1 ? 2 : 1)
  return Array.from({length: count}, (_, i) => {
    const angle = Math.PI / 2 + i * 2 * Math.PI / count
    const radius = i % 2 && inner < 1 ? inner : 1
    return [Math.cos(angle) * radius, Math.sin(angle) * radius]
  })
}
function inside(x: number, y: number, outline: Point[]): boolean {
  let hit = false
  for (let i=0, j=outline.length-1; i<outline.length; j=i++) {
    const [ax,ay]=outline[i], [bx,by]=outline[j]
    if ((ay > y) !== (by > y) && x < (bx-ax)*(y-ay)/(by-ay)+ax) hit=!hit
  }
  return hit
}
const heart:Point[] = Array.from({length:96},(_,i) => {
  const t=i*Math.PI/48
  return [Math.pow(Math.sin(t),3), (13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)+2.5)/19.5]
})
const outlines:Record<Exclude<MapBokehShape,'round'>, Point[]> = {
  triangle:polygon(3), square:[[-.7,-.7],[.7,-.7],[.7,.7],[-.7,.7]],
  hexagon:polygon(6), star:polygon(5,.46), heart,
}
export function bokehOffsets(shape:MapBokehShape):Point[] {
  if(shape==='round')return Array.from({length:16},(_,i)=>{
    const angle=i*2.39996323, radius=Math.sqrt((i+1)/16)
    return [Number((Math.cos(angle)*radius).toFixed(6)),Number((Math.sin(angle)*radius).toFixed(6))]
  })
  // Stratified sampling of a bounded aperture. Invert coordinates because
  // gathering from a source pixel is the reflection of its projected blur.
  const offsets:Point[]=[]
  const outline=outlines[shape]
  const half=shape==='hexagon'?6:shape==='star'?9:8
  // Denser samples for smaller apertures; small deterministic sub-cell
  // offsets break up the sampling lattice without animating or adding noise.
  for(let y=-half;y<=half;y++)for(let x=-half;x<=half;x++){
    if(x===0&&y===0)continue
    const a=x/half,b=y/half
    if(!inside(a,b,outline))continue
    const jx=Math.sin(x*17.17+y*43.31)*.27/half
    const jy=Math.sin(x*39.13-y*11.11)*.27/half
    const point=inside(a+jx,b+jy,outline)?[a+jx,b+jy]:[a,b]
    offsets.push([-point[0],-point[1]])
  }
  return offsets
}
