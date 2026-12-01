import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExport } from './metamod.mjs';

import { sdkReleases } from './sdk.mjs';
import { extractRelease } from './extract.mjs';

const extractMetamod = options => extractRelease(sdkReleases().find(release => release.sdk === 'metamod'), options);

test('extracts exact pinned exports and pointer parameter names', () => {
  const [init, query] = extractMetamod();
  assert.equal(init.signature, 'C_DLLEXPORT void Meta_Init(void);');
  assert.equal(init.location.line, 129);
  assert.deepEqual(query.params.map(item => item.name), ['interfaceVersion', 'plinfo', 'pMetaUtilFuncs']);
  assert.equal(query.signature.split('\n').length, 3);
});
test('reports macro expressions with the original location', () => {
  assert.throws(() => parseExport('C_DLLEXPORT int EXAMPLE(args)(void);', 7, 'meta_api.h'), /meta_api.h:7: unsupported/);
});
