import assert from 'node:assert/strict';
import test from 'node:test';
import { droppedWorkspaceFiles, pickedWorkspaceFiles, readWorkspaceFiles } from '../src/lib/playground-folder-import.mjs';

const item = (name, text, path = '') => Object.assign(new File([text], name), { webkitRelativePath: path });
const initial = [{ name: 'plugin.sma', source: '// starter' }];
const fileEntry = (name, body) => ({ isFile: true, name, file: resolve => resolve(item(name, body)) });
const folderEntry = (name, batches) => ({
  name, isDirectory: true,
  createReader() { let index = 0; return { readEntries(resolve) { resolve(batches[index++] ?? []); } }; },
});

test('folder chooser keeps relative paths, duplicate basenames, and more than a single reader batch', async () => {
  const count = 220;
  const selected = pickedWorkspaceFiles([
    ...Array.from({ length: count }, (_, n) => item('file.inc', 'stock helper() {}', `scripting/mod${n}/file.inc`)),
    item('compile.exe', 'ignored', 'scripting/compile.exe'),
    item('plugin.amxx', '\0', 'scripting/compiled/plugin.amxx'),
    item('other.txt', new Uint8Array([0xff]), 'scripting/other.txt'),
    item('file.inc', 'conflict', 'scripting/mod0/file.inc'),
  ]);
  const result = await readWorkspaceFiles(selected, initial, [], new Set());
  assert.equal(result.added.length, count);
  assert.equal(result.added[0].name, 'scripting/mod0/file.inc');
  assert.equal(result.added[219].name, 'scripting/mod219/file.inc');
  assert.equal(result.skipped.length, 4);
  assert.match(result.skipped.at(-1), /conflicts/);
});

test('folder drop drains repeated directory batches and retains empty folders', async () => {
  const folder = folderEntry('scripting', [
    [fileEntry('plugin.sma', '#include <amxmodx>')],
    [folderEntry('include', [[fileEntry('plugin.inc', '// include')]]), folderEntry('empty', [])],
  ]);
  const transfer = { files: [], items: [{ kind: 'file', webkitGetAsEntry: () => folder }] };
  const dropped = await droppedWorkspaceFiles(transfer);
  assert.deepEqual(dropped.folders, ['scripting', 'scripting/include', 'scripting/empty']);
  const result = await readWorkspaceFiles(dropped.files, initial, [], new Set());
  assert.deepEqual(result.added.map(file => file.name), ['scripting/plugin.sma', 'scripting/include/plugin.inc']);
  assert.deepEqual(result.skipped, []);
});

test('folder import does not overwrite existing files or mix file and folder paths', async () => {
  const existing = [...initial, { name: 'include/a.inc', source: '' }];
  const { added, skipped } = await readWorkspaceFiles(pickedWorkspaceFiles([
    item('a.inc', 'conflict', 'include/a.inc'),
    item('include', 'conflict'),
    item('b.inc', '', 'Include/b.inc'),
    item('amxmodx.inc', '', 'amxmodx.inc'),
    item('amxmodx.inc', '', 'scripting/include/amxmodx.inc'),
  ]), existing, [], new Set(['amxmodx.inc']));
  assert.deepEqual(added.map(file => file.name), ['scripting/include/amxmodx.inc']);
  assert.equal(skipped.length, 4);
});
