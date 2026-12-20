import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
import { parseBsp } from '../src/vendor/cs-viewer/bsp/parser.ts';
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts';
import { fillExternalMapTextures } from '../src/vendor/cs-viewer/local-assets/map-textures.ts';
import { createStudioWaterDemoMap } from '../src/lib/goldsrc-assets/studio-bsp-water-demo.mjs';

const liquids = scene => scene.root.children.filter(mesh => mesh.material?.uniforms?.liquid?.value);
test('turbulent world texture animates independently of other map surfaces',()=>{
  const scene=buildMapScene(parseBsp(createStudioWaterDemoMap()));
  try {
    assert.equal(scene.hasLiquids,true);
    const wet=liquids(scene);
    assert.ok(wet.length);
    assert.ok(wet.every(mesh=>mesh.material.uniforms.waveScale.value===0 && !mesh.geometry.hasAttribute('waveCoords')));
    assert.ok(wet.every(mesh=>mesh.material.depthWrite && !mesh.material.transparent));
    scene.setLiquidTime(1.75);
    assert.ok(wet.every(mesh=>mesh.material.uniforms.liquidTime.value===1.75));
    const dry=scene.root.children.find(mesh=>mesh.material?.uniforms?.liquid?.value===false);
    assert.equal(dry.material.uniforms.liquidTime.value,0);
    scene.setLiquidsVisible(false);
    assert.ok(wet.every(mesh=>!mesh.visible));
    assert.equal(dry.visible,true);
  } finally { scene.dispose(); }
});
test('stock Aztec water brushes preserve 100/255 opacity, sorting and dry depth', {skip:!process.env.STUDIO_AZTEC_BSP},async()=>{
  const scene=buildMapScene(parseBsp(await readFile(process.env.STUDIO_AZTEC_BSP)));
  try {
    const wet=liquids(scene).filter(mesh=>mesh.material.transparent);
    assert.equal(wet.length,5);
    for(const mesh of wet) {
      assert.equal(mesh.material.uniforms.opacity.value,100/255);
      assert.equal(mesh.material.uniforms.waveScale.value,0);
      assert.equal(mesh.material.depthWrite,false);
      assert.equal(mesh.material.side,THREE.FrontSide);
    }
  } finally { scene.dispose(); }
});

test('authored world waves are opt-in and retain local BSP coordinates through sorting',()=>{
  const bsp=parseBsp(createStudioWaterDemoMap());
  bsp.entities.find(entity=>entity.classname==='worldspawn').WaveHeight='4';
  const scene=buildMapScene(bsp);
  try {
    assert.ok(liquids(scene).length);
    for(const mesh of liquids(scene)){
      assert.equal(mesh.material.uniforms.waveScale.value,0.5);
      assert.equal(mesh.material.defines.LIQUID_GEOMETRY_WAVES,1);
      const attr=mesh.geometry.getAttribute('waveCoords');
      assert.equal(attr.count,mesh.geometry.getAttribute('position').count);
      assert.ok(attr.array.some(value=>value!==0));
    }
  } finally { scene.dispose(); }
});
test('stock Oilrig only displaces its three explicitly authored turbulent brush surfaces', {skip:!process.env.STUDIO_OILRIG_BSP||!process.env.STUDIO_OILRIG_WAD},async()=>{
  const bsp=parseBsp(await readFile(process.env.STUDIO_OILRIG_BSP));
  const wad=await readFile(process.env.STUDIO_OILRIG_WAD);
  await fillExternalMapTextures(bsp,'as_oilrig',{ async read(path){ return path==='maps/as_oilrig.wad' || path==='as_oilrig.wad' || path==='wads/as_oilrig.wad' ? wad : null; } });
  const scene=buildMapScene(bsp);
  try {
    const waves=liquids(scene).filter(mesh=>mesh.material.uniforms.waveScale.value);
    assert.equal(waves.length,3);
    for(const mesh of waves){
      assert.equal(mesh.name,'!water2b');
      assert.equal(mesh.material.uniforms.waveScale.value,0.4);
      assert.ok(mesh.geometry.getAttribute('waveCoords').count>0);
    }
  } finally { scene.dispose(); }
});
