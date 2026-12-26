import assert from 'node:assert/strict'
import test from 'node:test'
import { photoCrop, neutralPhotoGrade, photoGradeActive, photoPresets, blendPhotoGrade, readPhotoLooks } from '../src/lib/goldsrc-assets/map-photo-settings.ts'
test('composition crops preserve the centered frame',()=>{
  assert.deepEqual(photoCrop(1600,900,0),{x:0,y:0,width:1600,height:900})
  assert.deepEqual(photoCrop(1600,900,1),{x:350,y:0,width:900,height:900})
  assert.deepEqual(photoCrop(900,1600,16/9),{x:0,y:547,width:900,height:506})
  assert.deepEqual(photoCrop(900,1600,9/16),{x:0,y:0,width:900,height:1600})
})
test('neutral grade bypasses postprocessing; all creative looks are active',()=>{
  assert.equal(photoGradeActive(neutralPhotoGrade),false)
  for(const [name,grade] of Object.entries(photoPresets))assert.equal(photoGradeActive(grade),name!=='Neutral')
})

test('intensity blending and persisted looks are bounded and validated',()=>{
  assert.deepEqual(blendPhotoGrade(photoPresets.Noir,0),neutralPhotoGrade)
  assert.deepEqual(blendPhotoGrade(photoPresets.Noir,1),photoPresets.Noir)
  assert.equal(blendPhotoGrade(photoPresets.Noir,.5).saturation,.5)
  assert.deepEqual(readPhotoLooks('invalid'),[])
  const grade={...neutralPhotoGrade,exposure:999}
  assert.deepEqual(readPhotoLooks(JSON.stringify([{name:'Local',grade},{name:'Local',grade},{name:'broken',grade:{}}])),[{name:'Local',grade:{...neutralPhotoGrade,exposure:2}}])
})
