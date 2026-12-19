import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCamera } from '../src/lib/model-viewer/render-math.mjs';
import { hitboxValueFromDrag, projectHitboxHandles } from '../src/lib/model-viewer/studio-hitbox-drag.mjs';

const bounds = { bone:0, min:[-3,-4,-5], max:[3,4,5] };
const pose = [0,1,0,0,-1,0,0,0,0,0,1,0,3,-2,1,1];
const width = 900, height = 600;
const getCamera = projection => makeCamera({ aim:[2,-2,1], yaw:0.6, pitch:0.35, distance:45,
  radius:12, aspect:width/height, projection, orthoHalfHeight:15 });
const project = (box, camera) => projectHitboxHandles(box, pose, camera, width, height, 7);
for (const mode of ['perspective','orthographic']) {
  test(mode + ' drag inverts actual projected displacement in transformed bone space', () => {
    const cam=getCamera(mode), handles=project(bounds,cam);
    assert.ok(handles.length >= 4);
    for (const handle of handles) {
      const expected=handle.value+(handle.side==='max'?.34:-.34);
      const changed={ ...bounds, [handle.side]: [...bounds[handle.side]] };
      changed[handle.side][handle.axis]=expected;
      const moved=project(changed,cam).find(x=>x.key===handle.key);
      assert.ok(moved);
      const recovered=hitboxValueFromDrag(handle,moved.x-handle.x,moved.y-handle.y);
      assert.ok(Math.abs(recovered-expected)<1e-8, handle.key);
      assert.equal(handle.index,7);
    }
  });
}
test('drag cannot cross the opposing bound or exceed coordinate guard', () => {
  const handles=project(bounds,getCamera('orthographic'));
  for (const h of handles) {
    const sign=h.side==='min' ? 1 : -1;
    const opposite=bounds[sign===1?'max':'min'][h.axis];
    assert.equal(hitboxValueFromDrag(h,h.ux*sign*10000,h.uy*sign*10000),opposite);
    const outer=hitboxValueFromDrag(h,-h.ux*sign*1e16,-h.uy*sign*1e16);
    assert.ok(Number.isFinite(outer) && Math.abs(outer)<=1e6);
  }
});
test('orthographic face-on axis omits handles instead of exploding drag sensitivity', () => {
  const cam=makeCamera({aim:[0,0,0],yaw:0,pitch:0,distance:20,radius:12,
    aspect:width/height,projection:'orthographic',orthoHalfHeight:15});
  const handles=projectHitboxHandles(bounds,null,cam,width,height,7);
  assert.equal(handles.some(h=>h.axis===0),false);
  assert.ok(handles.some(h=>h.axis===1));
});
