import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
import { parseBsp } from '../src/vendor/cs-viewer/bsp/parser.ts';
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts';
import { createStudioWaterDemoMap } from '../src/lib/goldsrc-assets/studio-bsp-water-demo.mjs';

const liquids = scene => scene.root.children.filter(mesh => mesh.material?.uniforms?.liquid?.value);
test('turbulent world texture animates independently of other map surfaces',()=>{
  const scene=buildMapScene(parseBsp(createStudioWaterDemoMap()));
  try {
    assert.equal(scene.hasLiquids,true);
    const wet=liquids(scene);
    assert.ok(wet.length);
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
      assert.equal(mesh.material.depthWrite,false);
      assert.equal(mesh.material.side,THREE.FrontSide);
    }
  } finally { scene.dispose(); }
});
