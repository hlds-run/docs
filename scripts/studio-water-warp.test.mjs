import assert from 'node:assert/strict';
import test from 'node:test';
import { LIQUID_TILE, subdivideLiquidFace } from '../src/vendor/cs-viewer/bsp/liquid-warp.mjs';

const area = poly => Math.abs(poly.reduce((sum, a, i) => {
  const b = poly[(i + 1) % poly.length];
  return sum + a[0]*b[1] - a[1]*b[0];
}, 0)) / 2;

test('legacy subdivision tiles large liquid faces without gaps, including negative map coordinates', () => {
  const face = [[-128,-64,-16],[128,-64,-16],[128,64,-16],[-128,64,-16]];
  const tiles = subdivideLiquidFace(face);
  assert.equal(tiles.length,8);
  assert.equal(tiles.reduce((sum,tile)=>sum+area(tile),0),area(face));
  for (const tile of tiles) {
    for (const point of tile) assert.equal(point[2],-16);
    assert.equal(area(tile),LIQUID_TILE * LIQUID_TILE);
  }
  assert.equal(face.length,4,'original BSP geometry is untouched');
});

test('legacy subdivision keeps short edges and safely falls back within its budget', () => {
  const short = [[59,0,0],[71,0,0],[71,20,0],[59,20,0]];
  assert.deepEqual(subdivideLiquidFace(short),[short]);
  const large = [[-512,-512,0],[512,-512,0],[512,512,0],[-512,512,0]];
  assert.deepEqual(subdivideLiquidFace(large,4),[large]);
});

test('a diagonal lake conserves signed shape across the world grid', () => {
  const diagonal = [[-144,-17,0],[103,91,0],[91,117,0],[-112,96,0]];
  const tiles = subdivideLiquidFace(diagonal);
  assert(tiles.length>3);
  assert(Math.abs(tiles.reduce((sum,tile)=>sum+area(tile),0)-area(diagonal))<1e-8);
});
