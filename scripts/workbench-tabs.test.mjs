import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { nextTabIndex } from '../src/components/workbench/tabs.mjs';

test('workbench tabs wrap in visual order and support Home and End', () => {
  assert.equal(nextTabIndex('ArrowLeft', 0, 3), 2);
  assert.equal(nextTabIndex('ArrowRight', 2, 3), 0);
  assert.equal(nextTabIndex('Home', 2, 3), 0);
  assert.equal(nextTabIndex('End', 0, 3), 2);
  assert.equal(nextTabIndex('ArrowLeft', 0, 3, true), 1);
  assert.equal(nextTabIndex('ArrowRight', 0, 3, true), 2);
  assert.equal(nextTabIndex('ArrowRight', 0, 1), 0);
});

test('workbench tabs do not consume unrelated keys or empty or invalid lists', () => {
  assert.equal(nextTabIndex('Delete', 1, 3), -1);
  assert.equal(nextTabIndex('Tab', 1, 3), -1);
  assert.equal(nextTabIndex('Home', 0, 0), -1);
  assert.equal(nextTabIndex('End', -1, 2), -1);
  assert.equal(nextTabIndex('End', 2, 2), -1);
});
