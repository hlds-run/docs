export type PhotoGrade = { exposure: number; contrast: number; saturation: number; warmth: number; tint: number; vignette: number; grain: number }
export const neutralPhotoGrade: PhotoGrade = Object.freeze({ exposure:0, contrast:1, saturation:1, warmth:0, tint:0, vignette:0, grain:0 })
export const photoPresets: Record<string, PhotoGrade> = {
  Neutral: neutralPhotoGrade,
  Cinematic: { exposure:0, contrast:1.18, saturation:.82, warmth:-.12, tint:.04, vignette:.32, grain:.08 },
  Golden: { exposure:.12, contrast:1.08, saturation:1.12, warmth:.25, tint:0, vignette:.18, grain:0 },
  Noir: { exposure:0, contrast:1.24, saturation:0, warmth:0, tint:0, vignette:.45, grain:.12 },
  Vintage: { exposure:.04, contrast:.84, saturation:.72, warmth:.18, tint:.08, vignette:.30, grain:.15 },
  'Cool Steel': { exposure:-.12, contrast:1.16, saturation:.64, warmth:-.35, tint:-.04, vignette:.23, grain:.03 },
  'Sepia': { exposure:.08, contrast:.94, saturation:0, warmth:.5, tint:.10, vignette:.30, grain:.10 },
  'Soft Matte': { exposure:.18, contrast:.74, saturation:.83, warmth:.08, tint:.05, vignette:.1, grain:.05 },
  'Vivid': { exposure:.06, contrast:1.16, saturation:1.38, warmth:.04, tint:0, vignette:.08, grain:0 },
  'Dark Drama': { exposure:-.48, contrast:1.26, saturation:.86, warmth:-.14, tint:0, vignette:.56, grain:.06 },
  'Bleach': { exposure:.24, contrast:1.36, saturation:.28, warmth:.04, tint:-.02, vignette:.10, grain:.12 },
}
export const photoAspects: Record<string, number> = { Viewport:0, '16:9':16/9, '21:9':21/9, '4:3':4/3, '3:2':3/2, '1:1':1, '4:5':4/5, '9:16':9/16 }
export function photoCrop(width:number, height:number, aspect:number) {
  const w = Math.max(1,Math.floor(width)), h = Math.max(1,Math.floor(height))
  if (!Number.isFinite(aspect) || aspect <= 0) return { x:0,y:0,width:w,height:h }
  const cw = Math.max(1,Math.min(w,Math.round(h * aspect)))
  const ch = Math.max(1,Math.min(h,Math.round(w / aspect)))
  return { x:Math.floor((w-cw)/2),y:Math.floor((h-ch)/2),width:cw,height:ch }
}
export function photoGradeActive(grade:PhotoGrade):boolean {
  return (Object.keys(neutralPhotoGrade) as (keyof PhotoGrade)[]).some(key=>grade[key]!==neutralPhotoGrade[key])
}

/** Blend from the unmodified frame; 0% is exactly neutral. */
export function blendPhotoGrade(grade:PhotoGrade,amount:number):PhotoGrade {
  const t=Number.isFinite(amount)?Math.min(1,Math.max(0,amount)):1
  const result={...neutralPhotoGrade}
  for(const key of Object.keys(result) as (keyof PhotoGrade)[])result[key]=neutralPhotoGrade[key]+(grade[key]-neutralPhotoGrade[key])*t
  return result
}
const gradeLimits:Record<keyof PhotoGrade,[number,number]>={exposure:[-2,2],contrast:[.5,1.5],saturation:[0,2],warmth:[-1,1],tint:[-1,1],vignette:[0,.85],grain:[0,1]}
export type SavedPhotoLook={name:string;grade:PhotoGrade}
/** Recover only bounded known grade fields from optional browser storage. */
export function readPhotoLooks(value:string|null):SavedPhotoLook[] {
  try {
    const rows=JSON.parse(value??'[]')
    if(!Array.isArray(rows))return []
    const result:SavedPhotoLook[]=[]
    for(const row of rows.slice(0,16)){
      if(!row || typeof row.name!=='string' || !row.name.trim() || row.name.length>32 ||
        !row.grade || typeof row.grade!=='object' || result.some(item=>item.name===row.name))continue
      const grade={...neutralPhotoGrade}
      if(!(Object.keys(grade) as (keyof PhotoGrade)[]).every(key=>{
        const v=row.grade[key];if(typeof v!=='number'||!Number.isFinite(v))return false
        const [min,max]=gradeLimits[key];grade[key]=Math.max(min,Math.min(max,v));return true
      }))continue
      result.push({name:row.name,grade})
    }
    return result
  } catch{return []}
}

/** Radial barrel distortion in image space. A normalized inverse lookup keeps
 * the corners in bounds, avoiding blank edges at every aspect ratio. */
export function clampFisheye(value:number):number {
  return Number.isFinite(value) ? Math.min(1,Math.max(0,value)) : 0
}
export function photoLensUv(x:number,y:number,width:number,height:number,strength:number):[number,number] {
  const k=1.5*clampFisheye(strength)
  if(!k)return [x,y]
  const dx=x-.5,dy=y-.5
  const radiusSquared=4*(dx*dx*width*width+dy*dy*height*height)/(width*width+height*height)
  const scale=(1+k*radiusSquared)/(1+k)
  return [.5+dx*scale,.5+dy*scale]
}
