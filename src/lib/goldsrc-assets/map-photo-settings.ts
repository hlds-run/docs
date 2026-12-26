export type PhotoGrade = { exposure: number; contrast: number; saturation: number; warmth: number; tint: number; vignette: number; grain: number }
export const neutralPhotoGrade: PhotoGrade = Object.freeze({ exposure:0, contrast:1, saturation:1, warmth:0, tint:0, vignette:0, grain:0 })
export const photoPresets: Record<string, PhotoGrade> = {
  Neutral: neutralPhotoGrade,
  Cinematic: { exposure:0, contrast:1.18, saturation:.82, warmth:-.12, tint:.04, vignette:.32, grain:.08 },
  Golden: { exposure:.12, contrast:1.08, saturation:1.12, warmth:.25, tint:0, vignette:.18, grain:0 },
  Noir: { exposure:0, contrast:1.24, saturation:0, warmth:0, tint:0, vignette:.45, grain:.12 },
  Vintage: { exposure:.04, contrast:.84, saturation:.72, warmth:.18, tint:.08, vignette:.30, grain:.15 },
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
