import test from 'node:test'
import assert from 'node:assert/strict'
import {mapBokehShapes,bokehOffsets,maxBokehTaps} from '../src/lib/goldsrc-assets/map-bokeh.ts'

test('all apertures have stable, bounded, distinct sampling grids',()=>{
  const keys=new Set()
  for(const [shape] of mapBokehShapes){
    const taps=bokehOffsets(shape)
    assert.ok(taps.length>0&&taps.length<=maxBokehTaps,shape)
    assert.deepEqual(taps,bokehOffsets(shape))
    assert.ok(taps.every(([x,y])=>Math.abs(x)<=1&&Math.abs(y)<=1))
    keys.add(JSON.stringify(taps))
  }
  assert.equal(keys.size,mapBokehShapes.length)
  assert.equal(bokehOffsets('round').length,16,'preserve default rendering budget')
})
