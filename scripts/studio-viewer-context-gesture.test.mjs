import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerContextGesture } from '../src/lib/goldsrc-assets/viewer-context-gesture.mjs';

const mouse = (changes = {}) => ({ pointerId: 1, button: 2, clientX: 100, clientY: 100, isPrimary: true, ...changes });
test('right-click opens on release while native contextmenu is suppressed immediately', () => {
  const calls = [];
  let suppressed = false;
  const gesture = createViewerContextGesture(e => calls.push(e));
  gesture.down(mouse());
  gesture.native({ preventDefault() { suppressed = true; } });
  assert(suppressed);
  assert.equal(calls.length, 0);
  gesture.move(mouse({ clientX: 103, clientY: 102 }));
  const release = mouse({ clientX: 103, clientY: 102 });
  gesture.up(release);
  assert.deepEqual(calls, [release]);
});
test('right drag, canceled gesture, lost readiness, and left press do not open the menu', () => {
  const calls = [];
  let ready = true;
  const gesture = createViewerContextGesture(e => calls.push(e), () => ready);
  gesture.down(mouse());
  gesture.move(mouse({ clientX: 112 }));
  gesture.up(mouse());
  gesture.down(mouse());
  gesture.cancel(mouse());
  gesture.up(mouse());
  gesture.down(mouse({ button: 0 }));
  gesture.up(mouse({ button: 0 }));
  gesture.down(mouse());
  ready = false;
  gesture.up(mouse());
  assert.equal(calls.length, 0);
});
test('only unmodified ContextMenu and Shift+F10 keyboard actions open', () => {
  const calls = [];
  const gesture = createViewerContextGesture(e => calls.push(e.key));
  for (const event of [{ key: 'ContextMenu' }, { key: 'F10', shiftKey: true }, { key: 'F10' },
    { key: 'F10', shiftKey: true, repeat: true }, { key: 'ContextMenu', ctrlKey: true }, { key: 'Enter' }]) gesture.key(event);
  assert.deepEqual(calls, ['ContextMenu', 'F10']);
});
