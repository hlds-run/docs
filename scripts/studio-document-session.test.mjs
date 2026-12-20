import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioDocumentSession } from '../src/lib/goldsrc-assets/studio-document-session.ts';

const missing = () => null;
const file = () => new File(['a'], 'same.map', { lastModified: 1 });
function editor(initial, status, activations) {
  let current = initial;
  return {
    getOpenDocumentStatus: candidate => candidate === current ? status : null,
    activateOpenLocalFile(candidate) {
      if (candidate !== current) return false;
      activations.push(candidate);
      return true;
    },
    replace: candidate => { current = candidate; },
  };
}

test('document status follows exact file identity and the correct map mode', () => {
  const source = file(), compiled = file(), calls = [];
  const session = createStudioDocumentSession({
    models: missing, audio: missing,
    workshop: () => editor(source, 'edited', calls),
    inspect: () => editor(compiled, 'open', calls),
  });
  assert.equal(session.describe({ id: 2, category: 'maps', file: file() }), null);
  const draft = session.describe({ id: 3, category: 'maps', file: source });
  assert.equal(draft.id, 3);
  assert.equal(draft.status, 'edited');
  assert.deepEqual(draft.location, { section: 'maps', mode: 'workshop' });
  assert.deepEqual(session.describe({ id: 4, category: 'maps', file: compiled }).location, { section: 'maps', mode: 'inspect' });
  assert.deepEqual(calls, [], 'Showing status does not activate or reopen a document.');
  assert.equal(draft.activate(), true);
  assert.deepEqual(calls, [source]);
});

test('a replaced or unsupported document never activates via a saved descriptor', () => {
  const original = file(), calls = [];
  const model = editor(original, 'edited', calls);
  const session = createStudioDocumentSession({ models: () => model, audio: missing, inspect: missing, workshop: missing });
  const retained = session.describe({ id: 1, category: 'models', file: original });
  assert.deepEqual(retained.location, { section: 'models' });
  assert.equal(session.describe({ id: 1, category: 'sprites', file: original }), null);
  model.replace(file());
  assert.equal(retained.activate(), false);
  assert.equal(session.describe({ id: 1, category: 'models', file: original }), null);
  assert.deepEqual(calls, []);
});
