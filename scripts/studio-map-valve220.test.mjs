import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseValve220Map, VALVE220_LIMITS, writeValve220Map} from '../src/lib/goldsrc-assets/studio-map-valve220.mjs'
import {createDemoStudioWad,parseStudioWad} from '../src/lib/goldsrc-assets/studio-wad.mjs'

const encoded=s=>new TextEncoder().encode(s)
const unpack=(bytes,span)=>Buffer.from(bytes.subarray(...span)).toString()
const fixture=readFileSync(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url))
const fixtureText=fixture.toString('ascii')
const docText=(world,additional='')=>`{
"classname" "worldspawn"
"mapversion" "220"
${world}
}
${additional}`
const prop=(entity,property,value)=>({kind:'property',entity,property,value})
const material=(entity,brush,face,material)=>({kind:'material',entity,brush,face,material})

test('authored shell, crate, ramp, light/spawns and masked brush import and export byte-for-byte',()=>{
  const doc=parseValve220Map(fixture)
  assert.equal(doc.format,'valve220')
  assert.equal(doc.byteLength,fixture.length)
  assert.deepEqual(doc.entities.map(e=>e.properties[0].value),['worldspawn','info_player_start','info_player_deathmatch','light','func_wall'])
  assert.deepEqual(doc.entities.map(e=>e.brushes.length),[8,0,0,0,1])
  const face=doc.entities[0].brushes[7].faces[5]
  assert.deepEqual(face.points,[[-96,24,8],[-96,80,8],[-32,24,40]])
  assert.deepEqual(face.uAxis,[0,1,0,12])
  assert.deepEqual(face.vAxis,[-1,0,0,-7])
  assert.equal(face.rotation,90)
  assert.deepEqual(face.scale,[.5,.5])
  assert.equal(unpack(fixture,face.pointSpans[0]),'( -96 24 8 )')
  assert.equal(unpack(fixture,face.materialSpan),'signal_tiles')
  assert.ok(Object.isFrozen(face.points[0]))
  const wad=parseStudioWad(createDemoStudioWad())
  const names=new Set(wad.entries.map(e=>e.name))
  for(const f of doc.entities.flatMap(e=>e.brushes.flatMap(b=>b.faces)))assert.ok(names.has(f.material),f.material)
  assert.deepEqual(writeValve220Map(doc),new Uint8Array(fixture))
  assert.deepEqual(writeValve220Map(doc,[prop(0,2,'Workshop Yard source sample'),material(0,0,0,'signal_tiles')]),new Uint8Array(fixture))
})

test('UTF-8 BOM, CRLF, duplicate keys and annotations retain bytes; only requested spans change',()=>{
  const source=encoded('\uFEFF'+fixtureText
    .replace('"message" "Workshop Yard source sample"','# \u0441\u043e\u0445\u0440\u0430\u043d\u0438\u0442\u044c\n  "message" "\u043f\u0435\u0440\u0432\u044b\u0439"\t; annotate\n  "message" "\u0432\u0442\u043e\u0440\u043e\u0439"\n"wad_windows" "C:\\mod\\assets\\"')
    .replace(') signal_tiles [',') "signal_tiles" [')
    .replaceAll('\n','\r\n')+'// \u0445\u0432\u043e\u0441\u0442')
  const doc=parseValve220Map(source)
  assert.equal(doc.encoding,'utf-8')
  assert.equal(doc.hasUtf8Bom,true)
  const fields=doc.entities[0].properties
  assert.deepEqual(fields.filter(p=>p.key==='message').map(p=>p.value),['\u043f\u0435\u0440\u0432\u044b\u0439','\u0432\u0442\u043e\u0440\u043e\u0439'])
  assert.equal(fields.find(p=>p.key==='wad_windows').value,'C:\\mod\\assets\\')
  assert.equal(unpack(source,fields[2].valueSpan),'\u043f\u0435\u0440\u0432\u044b\u0439')
  assert.deepEqual(writeValve220Map(doc),source)
  // Submit in reverse source order to exercise stable isolated patches.
  const out=writeValve220Map(doc,[material(0,0,0,'{filter_grate'),prop(0,2,'\u0442\u0435\u043f\u0435\u0440\u044c')])
  const expected=Buffer.from(source).toString().replace('"\u043f\u0435\u0440\u0432\u044b\u0439"','"\u0442\u0435\u043f\u0435\u0440\u044c"').replace('"signal_tiles"','"{filter_grate"')
  assert.deepEqual(out,encoded(expected))
  const parsed=parseValve220Map(out)
  assert.deepEqual(parsed.entities[0].properties.filter(p=>p.key==='message').map(p=>p.value),['\u0442\u0435\u043f\u0435\u0440\u044c','\u0432\u0442\u043e\u0440\u043e\u0439'])
  assert.equal(parsed.entities[0].brushes[0].faces[0].material,'{filter_grate')
  assert.deepEqual(parsed.entities[0].brushes[0].faces[0].uAxis,doc.entities[0].brushes[0].faces[0].uAxis)
  assert.deepEqual(writeValve220Map(doc),source,'editing does not mutate parsed original')

  const faceDoc=parseValve220Map(fixture)
  assert.equal(parseValve220Map(writeValve220Map(faceDoc,[material(0,0,0,'{filter_grate')]))
    .entities[0].brushes[0].faces[0].material,'{filter_grate','leading mask brace remains part of the unquoted name')
})

test('legacy bytes round-trip and may be edited only with ASCII or explicit same-codepage bytes',()=>{
  const input=Buffer.concat([Buffer.from(docText('"message" "LEGACY"').replaceAll('\n','\r')),Buffer.from('; legacy tail')])
  const offset=input.indexOf('LEGACY')
  const before=Buffer.concat([input.subarray(0,offset),Buffer.from([0xf2,0xe5,0xf1,0xf2]),input.subarray(offset+6)])
  assert.equal(parseValve220Map(before).encoding,'windows-1252')
  const doc=parseValve220Map(before,{encoding:'windows-1251'})
  assert.equal(doc.entities[0].properties[2].value,'\u0442\u0435\u0441\u0442')
  assert.deepEqual(writeValve220Map(doc),new Uint8Array(before))
  assert.throws(()=>writeValve220Map(doc,[prop(0,2,'\u0451\u0436')]),/explicitly encoded/)
  const after=writeValve220Map(doc,[prop(0,2,Uint8Array.of(0xb8,0xe6))])
  assert.equal(parseValve220Map(after,{encoding:'windows-1251'}).entities[0].properties[2].value,'\u0451\u0436')
  assert.deepEqual(after,new Uint8Array(Buffer.concat([before.subarray(0,offset),Buffer.from([0xb8,0xe6]),before.subarray(offset+4)])))
  before.fill(0)
  const independent=writeValve220Map(doc)
  independent.fill(0)
  assert.equal(writeValve220Map(doc)[0],123,'document owns its source and every returned buffer')
})

test('rejects malformed, other-dialect, unsafe and oversized source with coordinates',()=>{
  const cases=[
    [fixtureText.replace('"mapversion" "220"','"mapversion" "100"'), /mapversion 220/],
    [fixtureText.replace('"mapversion" "220"\n','').replace('\n}\n{','\n"mapversion" "220"\n}\n{'),/mapversion 220/],
    [fixtureText.replace('[ 0 1 0 0 ]','0'),/Expected \[/],
    [fixtureText.replace('-256 -192 -16','NaN -192 -16'),/Invalid numeric/],
    [fixtureText.replace('] 0 1 1','] 0 1e100 1'),/Invalid numeric/],
    [fixtureText.replace('( -256 -192 -16 ) ( -256 192 -16 ) ( -256 -192 0 )',
      '( -256 -192 -16 ) ( -256 -192 -16 ) ( -256 -192 0 )'),/Collinear/],
    [docText('"message" "$include"'),/External MAP includes/],
    [docText('"message" "oops\n"'),/Unterminated quoted/],
    [docText('"message" "\u0000"'),/NUL/],
    [docText('"message" "missing close').slice(0,-2),/Unterminated quoted/],
    [docText('"key" "'+'x'.repeat(VALVE220_LIMITS.tokenBytes+1)+'"'),/too long/],
    [docText('"unknown" "unknown"\n'.repeat(VALVE220_LIMITS.propertiesPerEntity)),/Too many properties/],
    ['versioninfo\n{\n"editorversion" "400"\n}',/Valve 220 entity/],
  ]
  for(const [text,pattern] of cases){
    assert.throws(()=>parseValve220Map(encoded(text)),error=>{
      assert.match(error.message,pattern)
      assert.ok(error.line>=1&&error.column>=1&&error.offset>=0)
      return true
    })
  }
  assert.throws(()=>parseValve220Map(new Uint8Array(VALVE220_LIMITS.bytes+1)),/size limit/)
  assert.throws(()=>parseValve220Map(Uint8Array.of(0xef,0xbb,0xbf,0xff)),/Invalid UTF-8/)
})

test('pinned edits reject foreign indices, duplicate changes and injected source syntax',()=>{
  const doc=parseValve220Map(fixture)
  for(const value of ['line\n"water" "9"','"','\u007f','\ud800','$include',new Uint8Array([0xff])]){
    assert.throws(()=>writeValve220Map(doc,[prop(0,2,value)]))
  }
  for(const name of ['x y','path/to','{','}','abc}','X'.repeat(16),'foo\n','model;'])assert.throws(()=>writeValve220Map(doc,[material(0,0,0,name)]))
  for(const edit of [prop(0,1,'100'),prop(0,0,'light'),prop(1,0,'worldspawn'),prop(0,-1,'bad'),
    prop(8,0,'bad'),material(0,0,20,'ok'),{kind:'raw',offset:0,value:'bad'}])assert.throws(()=>writeValve220Map(doc,[edit]))
  assert.throws(()=>writeValve220Map(doc,[prop(0,2,'one'),prop(0,2,'two')]),/twice/)
  assert.throws(()=>writeValve220Map({...doc}),/parsed Valve 220/)
  assert.deepEqual(writeValve220Map(doc),new Uint8Array(fixture))
})
