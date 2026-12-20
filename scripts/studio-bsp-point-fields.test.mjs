import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoldSrcFgd } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
import { changeBspPointFields, readEditableBspEntities, writeEditedBspEntities } from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs';
import { createStudioBspDemo, parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { bspLiteralTargetLinks, pointEditableFields } from '../src/lib/goldsrc-assets/studio-bsp-point-fields.mjs';
const catalog=parseGoldSrcFgd(`
@BaseClass = Named : "Utility" [
  targetname(target_source) : "Name"
  target(target_destination) : "Target"
]
@PointClass base(Named) = light : "Light" [
  _light(color255) : "Light color"
  wait(float) : "Wait"
  mode(choices) : "Mode" = [ 0:"Off" 1:"On" ]
  locked(string) readonly : "Do not edit"
  input trigger(string) : "External IO"
  model(studio) : "Model"
]
@SolidClass base(Named) = func_door : "Door" []
`);
const base=createStudioBspDemo();
const raw=readEditableBspEntities(base)+`
{
"classname" "light"
"origin" "20 40 56"
"targetname" "shared"
"target" "shared"
"_light" "255 255 255 200"
"wait" "1"
"mode" "0"
"locked" "readonly"
"trigger" "untouched"
"literal" "caf\xe9 // { data }"
}
{
"classname" "info_target"
"targetname" "shared"
"target" "orphan"
}
{
"classname" "func_door"
"targetname" "shared"
"model" "*1"
}
`;
const map=parseStudioBsp(writeEditedBspEntities(base,raw));
const light=map.entities.find(entity=>entity.classname==='light'&&new Map(entity.fields).get('targetname')==='shared'),definition=catalog.classes.get('light');
test('only existing typed FGD point properties are editable; arbitrary keys and brushes stay read-only',()=>{
  assert.deepEqual(pointEditableFields(light,definition).map(field=>field.key),['targetname','target','_light','wait','mode']);
  assert.deepEqual(pointEditableFields({...light,fields:[...light.fields,['model','*1']]},definition),[]);
  assert.deepEqual(pointEditableFields(map.entities.at(-1),catalog.classes.get('func_door')),[]);
  for(const updates of [[['literal','x']],[['locked','x']],[['trigger','x']],[['mode','2']],[['target','x\ny']],[['origin','1 2 3']],[['wait','NaN']],[['_light','0 -1 255']]])
    assert.throws(()=>changeBspPointFields(raw,light.index,definition,updates),Error);
  const updated=changeBspPointFields(raw,light.index,definition,[['_light','120 180 250 450'],['wait','3.5'],['mode','1'],['target','orphan']]);
  assert.match(updated.raw,/"literal" "caf\xe9 \/\/ \{ data \}"/);
  assert.match(updated.raw,/"locked" "readonly"/);
  const result=parseStudioBsp(writeEditedBspEntities(base,updated.raw));
  assert.equal(new Map(result.entities[light.index].fields).get('_light'),'120 180 250 450');
  assert.equal(new Map(result.entities[light.index].fields).get('target'),'orphan');
  assert.deepEqual(result.entities.at(-1),map.entities.at(-1));
});
test('literal links retain duplicate destinations and self references, and report unbound targets without editing them',()=>{
  const links=bspLiteralTargetLinks(map.entities,light);
  assert.equal(links.outgoing.total,3);
  assert.deepEqual(links.outgoing.rows.map(row=>row.self),[true,false,false]);
  assert.equal(links.incoming.total,1);
  assert.equal(bspLiteralTargetLinks(map.entities,map.entities.at(-2)).outgoing.total,0);
  assert.equal(bspLiteralTargetLinks(map.entities,light,1).outgoing.total,3);
});
