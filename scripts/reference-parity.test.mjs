import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const reference = path => readFileSync(new URL('../src/content/docs/reference/' + path, import.meta.url), 'utf8');

test('enum and macro catalogs preserve upstream notes', () => {
  assert.match(reference('amxx/cstrike_const/CsInternalModel.md'), /## Notes\s+- .*CZ_.*only valid in Condition Zero/);
  for (const path of ['amxx/hlsdk_const/macros-env-render-L546.md', 'reapi/cssdk_const/macros-env-render-L575.md']) {
    assert.match(reference(path), /## Notes\s+- <code>SF_RENDER_MASKFX<\/code>: .*render parameters.*copied to the targets/);
  }
});

test('the version catalog distinguishes the fallback header and the official package', () => {
  const page = reference('amxx/amxmodx_version/index.md');
  assert.match(page, /fallback include checked into the pinned source tree/);
  assert.match(page, /AMXX_VERSION_TAG.*empty string in build 5490/);
  assert.match(page, /AMXX_VERSION_NUM.*as `200`/);
  assert.match(page, /generate_headers\.py#L83-L103/);
  assert.match(page, /get_amxx_verstring/);
});
