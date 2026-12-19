import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseStudioBsp,createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { buildMapPublicationAudit,normalizeMapWadName,renderMapAuditJson,renderMapResSuggestion } from '../src/lib/goldsrc-assets/studio-map-preflight.mjs';

const map=()=>parseStudioBsp(createStudioBspDemo());
const entity=(index,classname,fields)=>({index,classname,fields});
const lump=(index,name,kind='external')=>({index,name,kind,width:64,height:64});
const wad=(name,entries)=>({name,entries:entries.map((name,index)=>typeof name==='object'?name:{name,index,kind:'miptex'})});
const flatLines=text=>text.trim().split('\n').filter(l=>!l.startsWith('//'));
test('real BSP parser output: original map has two old-style WAD candidates but exports neither without confirmation',()=>{
  const report=buildMapPublicationAudit(map(),{filename:'Survey_Courtyard.bsp'});
  assert.equal(report.manifestFilename,'Survey_Courtyard.res');
  assert.deepEqual(report.resCandidates,['tiles.wad','trim.wad']);
  assert.deepEqual(report.externalTextures.map(e=>e.status),['no-open-match','no-open-match']);
  assert.equal(report.summary.unopenedDeclaredWads,2);
  assert.deepEqual(flatLines(renderMapResSuggestion(report).text),[]);
  assert.deepEqual(flatLines(renderMapResSuggestion(report,['trim.wad']).text),['trim.wad']);
  assert.deepEqual(JSON.parse(renderMapAuditJson(report,['trim.wad'])).selectedResPaths,['trim.wad']);
});
test('WAD dependency metadata marks duplicates, mismatching file case, name-only matches and unlisted archives without claiming precedence',()=>{
  const m=map();
  m.wadFiles=['Tiles.wad','trim.wad','never-opened.wad'];
  m.materials.push(lump(2,'ONLY_UNLISTED'),lump(3,'MISSING'),lump(4,'embedded','embedded'),lump(5,'WAD_DECAL'));
  const report=buildMapPublicationAudit(m,{wadCatalog:[
    wad('tiles.WAD',['tile_GRAY','tile_gray',{name:'WAD_DECAL',index:2,kind:'decal'}]),wad('trim.wad',['trim_green','Tile_Grey']),wad('unused.wad',['only_unlisted','trim_green']),
  ]});
  assert.equal(report.summary.externalTextureSlots,5);
  assert.equal(report.summary.withDeclaredNameMatch,2);
  assert.equal(report.summary.ambiguouslyMatchedSlots,1);
  assert.equal(report.summary.unopenedDeclaredWads,1);
  assert.deepEqual(report.externalTextures.map(e=>e.status),['multiple-declared-matches','one-declared-match','only-unlisted-matches','no-open-match','no-open-match']);
  assert.equal(report.externalTextures[0].declaredMatches[0].matchingEntries,2);
  assert.equal(report.externalTextures[0].declaredMatches[0].exactFileName,false);
  assert.deepEqual(report.wads.map(w=>[w.exactNameCopies,w.matchedTextureSlots]),[[0,1],[1,1],[0,0]]);
  assert.equal(report.externalTextures[1].otherMatches[0].archiveName,'unused.wad');
});
test('only author-confirmed, safe, mod-relative custom WAD basenames can enter the .res text',()=>{
  const bsp=map();
  bsp.wadFiles=['../path/outside.wad','http://outside/hlds.wad','bad~file.wad','cstrike.wad','Halflife.WAD','de_aztec.wad','tempdecal.wad','Nul.wad','Good.Wad','data/my_map.wad','ab..cd.wad','bad\nname.wad'];
  const report=buildMapPublicationAudit(bsp,{filename:'../unsafe.bsp'});
  assert.equal(report.mapFile,null);assert.equal(report.manifestFilename,'map.res');
  assert.equal(report.wads.filter(x=>x.mode==='stock').length,3);assert.equal(report.wads.filter(x=>x.mode==='client-decal').length,1);
  assert.deepEqual(report.resCandidates,['Good.Wad']);
  const x=renderMapResSuggestion(report,[...bsp.wadFiles,'untied.wad','Good.Wad']);
  assert.deepEqual(flatLines(x.text),['Good.Wad']);
  const json=renderMapAuditJson(report,['Good.Wad']);
  for(const path of bsp.wadFiles.filter(n=>!normalizeMapWadName(n)))assert.ok(!json.includes(path),'masked value: '+path);
  assert.ok(report.diagnostics.counts['unsafe-or-nonportable-wad-name']>0);
  assert.deepEqual(renderMapResSuggestion({resCandidates:['../q.wad','halflife.wad','other.bat','weird/okay.wad','a.wad','a.wad'],manifestFilename:'../unsafe.res'},
    ['../q.wad','halflife.wad','other.bat','weird/okay.wad','a.wad','a.wad']).selected,['a.wad']);
});
test('WADs in compiled maps with no external texture slots do not become .res candidates',()=>{
  const bsp=map();bsp.materials=[lump(0,'embedded','embedded')];
  const r=buildMapPublicationAudit(bsp,{filename:'map with spaces.bsp'});
  assert.deepEqual(r.wads.map(x=>x.mode),['embedded-only','embedded-only']);
  assert.deepEqual(r.resCandidates,[]);
  assert.deepEqual(renderMapResSuggestion(r,bsp.wadFiles).selected,[]);
});
test('GoldSrc-specific entity keys report typed precache separately from mod-dependent or common stock paths; no entity path leaks into .res',()=>{
  const m=map();
  m.entities.push(
    entity(8,'ambient_generic',[['message','ambience/water.wav'],['message','!SENTENCE']]),
    entity(9,'ambient_generic',[['message','sound/already_prefixed.wav']]),
    entity(10,'env_message',[['message','ignored.wav'],['messagesound','weapons/Ready.WAV']]),
    entity(11,'func_rotating',[['message','tools/rotation.wav'],['movesound','3']]),
    entity(12,'env_sprite',[['model','sprites/Fountain.spr'],['model','sprites/glow01.spr']]),
    entity(13,'env_laser',[['texture','sprites/beam.spr'],['EndSprite','sprites/tip.spr'],['target','models/ignore.mdl']]),
    entity(14,'func_breakable',[['gibmodel','models/chips.mdl'],['model','*30']]),
    entity(15,'third_party',[['model','Models/Workshop.MDL'],['sound','tunes/intro.mp3'],['message','not_a_sample.wav']]),
    entity(16,'env_message',[['messagesound','weapons/ready.wav']]),
    entity(17,'env_beam',[['texture','sprites/beam.spr']]),
    entity(18,'env_shooter',[['shootmodel','models/gravel.mdl']]),
  );
  const r=buildMapPublicationAudit(m);
  const x=Object.fromEntries(r.entityFileReferences.map(f=>[f.path,f]));
  for(const f of ['sound/ambience/water.wav','sound/weapons/Ready.WAV','sound/weapons/ready.wav','sprites/Fountain.spr','sprites/beam.spr','sprites/tip.spr','models/chips.mdl','models/gravel.mdl'])assert.equal(x[f].mode,'typed-precache');
  for(const f of ['sound/already_prefixed.wav','sound/tools/rotation.wav','Models/Workshop.MDL','sound/tunes/intro.mp3'])assert.equal(x[f].mode,'mod-dependent');
  assert.equal(x['sprites/glow01.spr'].mode,'common-stock');
  assert.equal(x['sprites/beam.spr'].references,2);
  assert.equal(x['sound/weapons/Ready.WAV'].caseVariants,true);
  assert.equal(x['sound/weapons/ready.wav'].caseVariants,true);
  assert.equal(r.summary.engineSentenceReferences,1);assert.equal(r.summary.embeddedBrushReferences,1);
  assert.equal(r.diagnostics.counts['entity-path-case-variants'],2);
  assert.equal(Object.keys(x).length,13);
  assert.deepEqual(flatLines(renderMapResSuggestion(r,[...Object.keys(x),...r.resCandidates]).text),r.resCandidates);
});
test('sky names expose two alternative six-face sets for manual review and are never emitted as confirmed downloads',()=>{
  const m=map();
  m.entities[0].fields.push(['skyname','TrainYard'],['skyname','desert'],['skyname','../fake'],['skyname','TrainYard']);
  const r=buildMapPublicationAudit(m);
  assert.deepEqual(r.skies.map(x=>[x.name,x.mode]),[['TrainYard','compare-target-install'],['desert','stock-fallback']]);
  assert.deepEqual(r.skies[0].tga,['bk','dn','ft','lf','rt','up'].map(s=>'gfx/env/TrainYard'+s+'.tga'));
  assert.ok(r.skies[0].bmp.every(x=>x.endsWith('.bmp')));
  assert.equal(r.diagnostics.counts['unsafe-or-nonportable-sky-name'],1);
  assert.ok(!renderMapAuditJson(r).includes('../fake'));
  assert.ok(!renderMapResSuggestion(r,r.skies[0].tga).text.includes('gfx/'));
});
test('entity inventory does not output traversal, absolutes, URI, reserved device names, injected .res lines or unknown-length values',()=>{
  const m=map(),bad=[
    'models/../bad.mdl','/models/bad.mdl','C:/models/bad.mdl','models\\absolute.mdl','https://invalid.test/m.mdl',
    'models/bad.mdl\nother.wad','models/COM4.mdl','models//bad.mdl','models/bad%0a.wad.mdl','models/bad path.mdl',
    'models/'+'n'.repeat(65)+'.mdl','models/control\u0000.mdl','maps/elsewhere.mdl','models/end.mdl\r','models/too-long.extension',
  ];
  m.entities.push(entity(20,'env_sprite',bad.map(v=>['model',v])));
  const r=buildMapPublicationAudit(m);
  assert.deepEqual(r.entityFileReferences,[]);
  assert.equal(r.diagnostics.examples.length,bad.length);
  const json=renderMapAuditJson(r);
  for(const badValue of bad)assert.ok(!json.includes(badValue),'masked value: '+badValue);
  assert.equal(r.diagnostics.counts['unexpected-asset-directory'],1);
  assert.ok(!renderMapResSuggestion(r,r.resCandidates).text.includes('models/'));
});
test('resource report caps repeated invalid diagnostics and keeps reference totals without unbounded source expansion',()=>{
  const m=map();
  m.entities.push(entity(7,'env_sprite',Array.from({length:150},()=>['model','\\unsafe.mdl'])),
    entity(8,'env_sprite',Array.from({length:150},()=>['model','sprites/okay.spr'])));
  const r=buildMapPublicationAudit(m);
  assert.equal(r.diagnostics.counts['unsafe-or-nonportable-path'],150);
  assert.equal(r.diagnostics.examples.length,100);
  assert.equal(r.entityFileReferences[0].references,150);
  assert.equal(r.entityFileReferences[0].sources.length,12);
});
test('optional ReGameDLL map fixture excludes both vanilla WADs, finds 55 external names and treats TrainYard as a sky candidate', {skip:!process.env.HLDS_STUDIO_BSP_FIXTURE},async()=>{
  const map=parseStudioBsp(await readFile(process.env.HLDS_STUDIO_BSP_FIXTURE)),r=buildMapPublicationAudit(map,{filename:'regamedll_test_map_v8.bsp'});
  assert.equal(r.manifestFilename,'regamedll_test_map_v8.res');
  assert.equal(r.summary.externalTextureSlots,55);
  assert.deepEqual(r.wads.map(w=>[w.name,w.mode]),[['halflife.wad','stock'],['torntextures.wad','stock']]);
  assert.deepEqual(r.skies.map(w=>w.name),['TrainYard']);
  assert.deepEqual(r.resCandidates,[]);
  assert.ok(r.entityFileReferences.some(x=>x.path==='sound/ambience/biggun2.wav'&&x.mode==='typed-precache'));
});

