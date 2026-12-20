import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseValve220Map,writeValve220Map,VALVE220_LIMITS} from '../src/lib/goldsrc-assets/studio-map-valve220.mjs'
import {createAxialBrush,moveBrush,resizeAxialBrush,intersectBrush} from '../src/lib/goldsrc-assets/map-workshop-geometry.mjs'

const fixture=readFileSync(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url))
const world=0, crate=6, ramp=7
const move=(brush,geometry)=>({kind:'brush-points',entity:world,brush,points:geometry.faces.map(f=>f.points)})
const add=(entity,brush)=>({kind:'append-brush',entity,brush})
const bytesToString=(bytes,[a,b])=>Buffer.from(bytes.subarray(a,b)).toString()
const property=(entity,property,value)=>({kind:'property',entity,property,value})

// Replace all numeric coordinates in both documents with sentinels. An
// identical buffer then proves texture/properties/whitespace and bytes outside
// the coordinate tokens did not change.
function withoutPoints(bytes,brush) {
  const ranges=brush.faces.flatMap(f=>f.pointNumberSpans.flat())
  const chunks=[]
  let last=0
  for(const [a,b] of ranges) {
    chunks.push(Buffer.from(bytes.subarray(last,a)),Buffer.from('@'))
    last=b
  }
  return Buffer.concat([...chunks,Buffer.from(bytes.subarray(last))])
}

test('translation patches only altered coordinate tokens; climb ramp metadata and comments remain untouched',()=>{
  const text=fixture.toString()
    .replace('// Ramp with authored rotated / offset UVs','// \u0420\u0430\u043c\u043f\u0430 with authored rotated / offset UVs')
    .replaceAll('( -96 24 8 )','( -9.60e+1\t+24 8 )').replaceAll('\n','\r\n')
  const bytes=new TextEncoder().encode('\uFEFF'+text)
  const doc=parseValve220Map(bytes),original=doc.entities[0].brushes[ramp]
  const translated=moveBrush(original,[32,0,0])
  const result=writeValve220Map(doc,[move(ramp,translated)])
  const reopened=parseValve220Map(result), next=reopened.entities[0].brushes[ramp]
  assert.deepEqual(intersectBrush(next).bounds,{min:[-64,24,0],max:[0,80,40]})
  assert.deepEqual(withoutPoints(bytes,original),withoutPoints(result,next))
  assert.equal(bytesToString(result,next.faces[5].pointSpans[0]),'( -64\t+24 8 )','unchanged spelling and tab were preserved')
  assert.deepEqual(writeValve220Map(reopened),result)
  assert.deepEqual(writeValve220Map(doc,[move(ramp,original)]),bytes)
})

test('resize, entity-text and material edits compose without neighboring changes',()=>{
  const doc=parseValve220Map(fixture), original=doc.entities[0].brushes[crate]
  const resized=resizeAxialBrush(original,[32,-56,0],[112,0,56])
  const inEdits=[
    property(3,2,'220 220 220 300'),
    {kind:'material',entity:0,brush:crate,face:2,material:'{filter_grate'},move(crate,resized),
  ]
  const output=writeValve220Map(doc,inEdits)
  const reopened=parseValve220Map(output),next=reopened.entities[0].brushes[crate]
  assert.deepEqual(intersectBrush(next).bounds,{min:[32,-56,0],max:[112,0,56]})
  assert.equal(next.faces[2].material,'{filter_grate')
  assert.equal(reopened.entities[3].properties[2].value,'220 220 220 300')
  const masked=withoutPoints(output,next).toString().replace('{filter_grate [ 1 0 0 0 ]','signal_tiles [ 1 0 0 0 ]')
    .replace('220 220 220 300','255 232 197 300')
  assert.equal(masked,withoutPoints(fixture,original).toString())
})

test('append canonical brushes in order at native line ending without moving original bytes',()=>{
  const input=new TextEncoder().encode(fixture.toString().replace('\n}\n{\n"classname" "info_player_start"', '\n\t}\n{\n"classname" "info_player_start"').replaceAll('\n','\r\n'))
  const doc=parseValve220Map(input)
  const a=createAxialBrush([120,120,0],[145,160,40],'signal_tiles')
  const b=createAxialBrush([-120,100,0],[-100,130,44],'signal_tiles')
  b.faces[0].material='{filter_grate'
  const output=writeValve220Map(doc,[add(0,a),add(0,b)])
  const reopened=parseValve220Map(output)
  const first=reopened.entities[0].brushes[8],last=reopened.entities[0].brushes[9]
  assert.equal(first.span[0],doc.entities[0].span[1]-2,'insert before the original closing brace indentation')
  assert.equal(last.faces[0].material,'{filter_grate')
  assert.deepEqual(intersectBrush(first).bounds,{min:[120,120,0],max:[145,160,40]})
  const appended=Buffer.from(output.subarray(first.span[0],last.span[1]+2))
  assert.equal(appended.toString().replaceAll('\r\n','').includes('\n'),false)
  assert.deepEqual(Buffer.concat([Buffer.from(output.subarray(0,first.span[0])),Buffer.from(output.subarray(last.span[1]+2))]),Buffer.from(input))
  const shifted=moveBrush(first,[8,0,0])
  const second=writeValve220Map(reopened,[move(8,shifted)])
  assert.deepEqual(intersectBrush(parseValve220Map(second).entities[0].brushes[8]).bounds,{min:[128,120,0],max:[153,160,40]})

  const inline=parseValve220Map(new TextEncoder().encode('{"classname" "worldspawn" "mapversion" "220" }'))
  assert.equal(parseValve220Map(writeValve220Map(inline,[add(0,a)])).entities[0].brushes.length,1)
})

test('reject invalid, unbounded and duplicate geometry edits before exporting any change',()=>{
  const doc=parseValve220Map(fixture),original=doc.entities[0].brushes[crate]
  const duplicated=original.faces.map(f=>f.points)
  duplicated[0]=duplicated[1]
  assert.throws(()=>writeValve220Map(doc,[move(crate,original),move(crate,original)]),/twice/)
  assert.throws(()=>writeValve220Map(doc,[{...move(crate,original),points:duplicated}]),/plane/i)
  assert.throws(()=>writeValve220Map(doc,[{...move(crate,original),points:duplicated.slice(1)}]),/Face count/)
  assert.throws(()=>writeValve220Map(doc,[add(1,original)]),/point entity/)
  assert.throws(()=>writeValve220Map(doc,[add(0,{faces:new Array(6)})]),/plane/i)
  assert.throws(()=>writeValve220Map(doc,[add(0,{faces:original.faces.map(f=>({...f,scale:[1,Infinity]}))})]),/texture projection/)
  assert.throws(()=>writeValve220Map(doc,[add(0,{faces:original.faces.map(f=>({...f,material:'Name\n"new_key"'}))})]),/texture name/)
  assert.throws(()=>writeValve220Map(doc,Array.from({length:VALVE220_LIMITS.geometryEdits+1},()=>add(0,original))),/Too many MAP geometry edits/)
  assert.deepEqual(writeValve220Map(doc),new Uint8Array(fixture))
})
