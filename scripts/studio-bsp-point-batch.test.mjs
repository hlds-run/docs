import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoldSrcFgd } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
import { changeBspPointClassField,readEditableBspEntities,writeEditedBspEntities } from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs';
import { createStudioBspDemo,parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { pointBatchFields } from '../src/lib/goldsrc-assets/studio-bsp-point-fields.mjs';
import { bspIndexedResourceStatus,bspPointResourceRefs } from '../src/lib/goldsrc-assets/studio-bsp-resource-refs.mjs';

const definition=parseGoldSrcFgd(`
@PointClass = example_point : "Example" [
 gain(float) : "Gain"
 locked(string) readonly : "Do not edit"
 model(studio) : "Preview mesh"
 noise(sound) : "Effect"
 other(string) : "Only one point"
]`).classes.get('example_point');
const original=createStudioBspDemo();
const base=readEditableBspEntities(original);
const point=(gain,extra='')=>'\n{\n"classname" "example_point"\n"gain" "'+gain+'"\n"locked" "keep"\n'+extra+'}\n';
const raw=base+point(1,'"other" "literal"\n')+point(2)+point(3,'"model" "models/example.mdl"\n');
const map=parseStudioBsp(writeEditedBspEntities(original,raw));
const selected=map.entities.at(-3).index;

test('exact-class edits preserve other classes, property bytes and map lumps',()=>{
  const batch=pointBatchFields(map.entities,'example_point',definition);
  assert.equal(batch.count,3);
  assert.deepEqual(batch.fields.map(field=>[field.key,field.mixed]),[['gain',true]]);
  const edited=changeBspPointClassField(raw,selected,definition,'gain','3.5',3);
  assert.equal(edited.selection,selected);
  assert.equal(edited.raw,raw.replace(/"gain" "[123]"/g,'"gain" "3.5"'));
  const published=writeEditedBspEntities(original,edited.raw);
  for(let i=1;i<15;i++){
    const source=new DataView(original.buffer,original.byteOffset,original.byteLength);
    const start=source.getInt32(4+i*8,true),length=source.getInt32(8+i*8,true);
    assert.deepEqual(published.slice(start,start+length),original.slice(start,start+length));
  }
  assert.equal(changeBspPointClassField(edited.raw,selected,definition,'gain','3.5',3).raw,edited.raw);
});
test('shared field, stale count, brush, worldspawn, malformed value and class cap are checked atomically',()=>{
  for (const [index,key,value,count] of [[0,'gain','5',3],[selected,'other','changed',3],[selected,'locked','changed',3],
    [selected,'model','models/other.mdl',3],[selected,'classname','other',3],[selected,'gain','NaN',3],[selected,'gain','5',2],
    [selected,'gain','5',4],[selected,'gain','5',33]])
    assert.throws(()=>changeBspPointClassField(raw,index,definition,key,value,count),Error);
  const extended=raw+point(4,'"model" "*1"\n');
  const more=parseStudioBsp(writeEditedBspEntities(original,extended));
  assert.deepEqual(pointBatchFields(more.entities,'example_point',definition),{count:4,fields:[]});
  assert.throws(()=>changeBspPointClassField(extended,selected,definition,'gain','5',4),/every matching/);
  const tooLarge=parseStudioBsp(writeEditedBspEntities(original,raw+point(3).repeat(30)));
  assert.deepEqual(pointBatchFields(tooLarge.entities,'example_point',definition),{count:33,fields:[]});
});
test('case-distinct class stays outside the exact class transaction',()=>{
  const text=raw+point(99).replace('example_point','EXAMPLE_POINT');
  const edited=changeBspPointClassField(text,selected,definition,'gain','3.5',3);
  assert.match(edited.raw,/"classname" "EXAMPLE_POINT"\n"gain" "99"/);
});
test('literal resources use safe exact paths and never infer links, URLs, navigation or runtime sounds',()=>{
  const entry={fields:[['model','Models\\Local.MDL'],['noise','ambience/wind.wav'],['noise','https://bad/x.wav'],
    ['noise','../secret.wav'],['target','models/x.mdl'],['sprite','sprites/ambiguous.spr'],['sample','4'],['unknown','models/x.mdl']]};
  const normalize=path=>path.includes(':')||path.split('/').includes('..')?null:path.toLowerCase();
  const looked=[];
  const data=bspPointResourceRefs(entry,definition,normalize,path=>{
    looked.push(path);
    return bspIndexedResourceStatus(path,{
      packageStatus:path=>({'models/local.mdl':'present','sprites/ambiguous.spr':'ambiguous'}[path]??'absent'),
      stockFiles:{'sound/ambience/wind.wav':{}},
    });
  });
  assert.deepEqual(data.rows.map(row=>row.status),['present','stock','invalid','invalid','ambiguous']);
  assert.deepEqual(looked,['models/local.mdl','sound/ambience/wind.wav','sprites/ambiguous.spr']);
  assert.equal(bspIndexedResourceStatus('models/x.mdl'),'unscanned');
  assert.equal(bspIndexedResourceStatus('models/x.mdl',{packageStatus:()=> 'absent'}),'absent');
  assert.equal(bspIndexedResourceStatus('models/x.mdl',{stockExpected:true}),'unavailable');
  assert.equal(bspIndexedResourceStatus('models/x.mdl',{stockFiles:{}}),'absent');
});
