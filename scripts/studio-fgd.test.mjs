import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  fetchPinnedReGameDllFgd, GOLD_SRC_FGD_LIMITS, goldSrcFgdMarkerSprite, parseGoldSrcFgd,
  REGAMEDLL_FGD_URL,
} from '../src/lib/goldsrc-assets/studio-fgd.mjs';
const definitions = `
@include "https://example.invalid/ignore.fgd"
@BaseClass = Door
[
 spawnflags(flags) = [1 : "Add light" : 0]
 label(string) : "Human " + "label" : "my default" : "Optional description"
]
@PointClass iconsprite("sprites/CS/lens.spr") studio("models/lens.mdl") sprite() base(Door) = Light : "A light"
[
 spawnflags(flags) = [2 : "Start on" : 1]
 style(choices) : "Style" : 1 = [0 : "None" 1 : "Normal"]
]
@BaseClass = Light [ key(string) : "base-only field" ]
@PointClass base(Light, Door) = light_environment : "Sun" []
`;
test('types, defaults, flags, choices, descriptions and inheritance (including colliding names)', () => {
  const { classes, warnings } = parseGoldSrcFgd(definitions);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /includes were ignored/);
  const c = classes.get('light');
  assert.equal(c.kind, 'point');
  assert.deepEqual(c.preview, { iconsprite:'sprites/CS/lens.spr', studio:'models/lens.mdl', sprite:null });
  assert.equal(c.keys.get('label').displayName,'Human label');
  assert.equal(c.keys.get('label').description,'Optional description');
  assert.equal(c.keys.get('label').defaultValue,'my default');
  assert.deepEqual(c.keys.get('spawnflags').options.map(item=>[item.value,item.defaultEnabled]), [['1',false],['2',true]]);
  assert.equal(c.keys.get('style').options[1].label,'Normal');
  assert.equal(classes.get('light_environment').keys.get('key').displayName,'base-only field');
});
test('accepts only local sprite path hints', () => {
  const definition = parseGoldSrcFgd(definitions).classes.get('light');
  assert.equal(goldSrcFgdMarkerSprite({fields:[['model','sprites\\new.spr']]}, definition),'sprites/new.spr');
  assert.equal(goldSrcFgdMarkerSprite({fields:[]}, definition),'sprites/CS/lens.spr');
  for (const bad of ['https://x/a.spr','sprites/../x.spr','//srv/path.spr','sprites/x.spr?x=3']) {
    assert.equal(goldSrcFgdMarkerSprite({fields:[['model',bad]]}, definition),null);
  }
  assert.equal(goldSrcFgdMarkerSprite({}, {...definition,kind:'solid'}),null);
});
test('caps input and handles cycles instead of recursing indefinitely', () => {
  assert.throws(()=>parseGoldSrcFgd('a'.repeat(GOLD_SRC_FGD_LIMITS.chars + 1)), /too large/);
  assert.throws(()=>parseGoldSrcFgd('@PointClass = A : "broken'), /Unclosed/);
  const c = parseGoldSrcFgd('@BaseClass base(B) = A [] @BaseClass base(A) = B [] @PointClass base(A,C) = ent []');
  assert.equal(c.classes.size, 3);
  assert.match(c.warnings.join(' '), /cyclic.*Unknown/s);
});
test('loads only pinned upstream text, without credentials or referrer, and bounds response bytes', async () => {
  const parsed = await fetchPinnedReGameDllFgd(undefined, async (url, opts) => {
    assert.equal(url, REGAMEDLL_FGD_URL);
    assert.deepEqual([opts.mode, opts.credentials,opts.redirect,opts.referrerPolicy], ['cors','omit','error','no-referrer']);
    return new Response(definitions);
  });
  assert.equal(parsed.classes.get('light').kind, 'point');
  await assert.rejects(() => fetchPinnedReGameDllFgd(undefined, async () => new Response(
    'x'.repeat(GOLD_SRC_FGD_LIMITS.chars + 1),
  )), /too large/);
});
const fixture = process.env.REGAMEDLL_FGD_LOCAL;
test('pinned real ReGameDLL catalog (read only; fixture is never copied)', {skip: !fixture}, async () => {
  const {classes,warnings} = parseGoldSrcFgd(await readFile(fixture,'utf8'));
  assert.equal(classes.size,155);
  assert.deepEqual(warnings,[]);
  assert.equal(classes.get('target_cdaudio').description,'CD Audio Target');
  assert.deepEqual(classes.get('light').keys.get('_light').type,'color255');
  assert.equal(classes.get('info_player_start').preview.iconsprite,'sprites/CS/info_player_start.spr');
  assert.equal(classes.get('env_sprite').preview.sprite,null);
  assert(classes.get('func_door').keys.get('spawnflags').options.some(item=>item.value==='2048'));
});
