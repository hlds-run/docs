import assert from 'node:assert/strict'
import test from 'node:test'
import { photoCrop, neutralPhotoGrade, photoGradeActive, photoPresets, blendPhotoGrade, readPhotoLooks, photoLensUv, clampFisheye } from '../src/lib/goldsrc-assets/map-photo-settings.ts'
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

test('fisheye inverse lookup is bounded, symmetric and pixel-aspect aware',()=>{
  assert.equal(clampFisheye(NaN),0)
  assert.equal(clampFisheye(-1),0)
  assert.equal(clampFisheye(2),1)
  for(const [w,h] of [[1600,900],[390,844],[900,900]]){
    assert.deepEqual(photoLensUv(.2,.8,w,h,0),[.2,.8])
    assert.deepEqual(photoLensUv(.5,.5,w,h,1),[.5,.5])
    assert.deepEqual(photoLensUv(0,0,w,h,1),[0,0])
    assert.deepEqual(photoLensUv(1,1,w,h,1),[1,1])
    for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){
      const [x,y]=photoLensUv(i/10,j/10,w,h,1)
      assert.ok(x>=0&&x<=1&&y>=0&&y<=1)
      const [sx,sy]=photoLensUv(1-i/10,1-j/10,w,h,1)
      assert.ok(Math.abs(x+sx-1)<1e-12&&Math.abs(y+sy-1)<1e-12)
    }
    const a=photoLensUv(.75,.5,w,h,.5)[0]
    const b=photoLensUv(.75,.5,w,h,1)[0]
    assert.ok(.5<b&&b<a&&a<.75)
    const radius=Math.min(w,h)/4
    const horizontal=(photoLensUv(.5+radius/w,.5,w,h,1)[0]-.5)*w
    const vertical=(photoLensUv(.5,.5+radius/h,w,h,1)[1]-.5)*h
    assert.ok(Math.abs(horizontal-vertical)<1e-9)
  }
})
