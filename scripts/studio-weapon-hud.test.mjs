import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseStudioSprite } from '../src/lib/goldsrc-assets/studio-sprite.mjs';
import { parseWeaponHud, writeWeaponHud, weaponHudCrop, weaponHudFileName, validateWeaponHud } from '../src/lib/goldsrc-assets/studio-weapon-hud.mjs';

const fixture = '\uFEFF// test\r\n4\r\nweapon 320 test_sheet 0 0 17 20 // chosen icon\r\n"weapon" "640" "test_sheet" 10 5 35 45\r\nweapon_s 640 highlighted 10 5 35 45\r\ncustom_role 1280 +special 0 0 1 1\r\n';
test('parses seven columns, comments, resolution variants and custom roles', () => {
  const values = parseWeaponHud(fixture);
  assert.equal(values.length, 4);
  assert.deepEqual(values[0], { role:'weapon', resolution:320, sprite:'test_sheet', x:0, y:0, width:17, height:20 });
  assert.equal(values[1].resolution, 640);
  assert.equal(values[3].sprite, '+special');
  const output = writeWeaponHud(values);
  assert.match(output, /^4\r\nweapon\t320\t/);
  assert.deepEqual(parseWeaponHud(output), values);
});
test('rejects invalid counts, injection, paths, duplicates and fractional rectangles', () => {
  for (const input of [
    '1\n', '2\nweapon 640 sheet 0 0 1 1', '257\n', '1\nweapon 640 ../../escape 0 0 1 1',
    '1\nweapon 640 test.spr 0 0 1 1', '1\nweapon 640 test 0 0 0 1', '1\nweapon 640 test 0 0 0.5 1',
    '2\nweapon 640 test 0 0 1 1\nWEAPON 640 test 0 0 1 1', '1\nweapon 640 test 0 0 32768 1',
    '1\nweapon 0 test 0 0 1 1', 'x'.repeat(65537),
  ]) assert.throws(() => parseWeaponHud(input), Error);
  const rows = parseWeaponHud(fixture);
  rows[0].sprite = 'x\nweapon 640 evil';
  assert.ok(validateWeaponHud(rows)[0]);
  assert.throws(() => writeWeaponHud(rows), Error);
});
test('validates filename and exact frame rectangle', () => {
  const [row] = parseWeaponHud(fixture);
  assert.equal(weaponHudFileName('weapon_custom'), 'weapon_custom.txt');
  assert.equal(weaponHudFileName('weapon_custom.txt'), 'weapon_custom.txt');
  for (const value of ['hud.txt', '../weapon_custom.txt', 'weapon_custom.spr', 'weapon_custom.txt.exe']) assert.equal(weaponHudFileName(value), null);
  assert.ok(weaponHudCrop(row, { width:17,height:20 }));
  assert.ok(!weaponHudCrop(row, { width:17,height:19 }));
  assert.ok(!weaponHudCrop({...row, x:-1}, { width:17,height:20 }));
});
test('optional original local weapon list and named sheet crop boundaries', { skip: !process.env.STUDIO_STOCK_HUD_LIST }, async () => {
  const file = process.env.STUDIO_STOCK_HUD_LIST;
  const rows = parseWeaponHud(await readFile(file, 'utf8'));
  assert.ok(rows.some(row => row.role === 'weapon' && row.resolution === 640));
  assert.deepEqual(parseWeaponHud(writeWeaponHud(rows)), rows);
  const verified = new Set();
  const overflow = [];
  for (const row of rows) {
    const bytes = await readFile(new URL('./' + row.sprite + '.spr', 'file://' + file));
    const sprite = parseStudioSprite(bytes);
    if (!weaponHudCrop(row, sprite.slots[0].frames[0])) overflow.push([row.resolution, row.role, row.sprite]);
    verified.add(row.sprite);
  }
  assert.ok(verified.size > 0);
  assert.deepEqual(overflow, [[320, 'weapon', '320hud2'], [320, 'weapon_s', '320hud2']]);
});
