import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

// Stock AMX Mod X 1.10.0.5490 -d0 artifacts, built from original tiny timing probes.
const timers = Buffer.from('WFhNQQADAQS9AQAAEAYAABBGAAAYAAAAeJztlL9r20AUx5/cELQUNHhIIEO2LiE0W8niQBI3BdUJkVKaSSi2ao5IspEuxZClY8eOIXO7dcjQsX9A/4SMGdK10KVr+z30tbk4lamhYx58+N679+PenUDeosjNT9f1xJVVR8R9JOJhz2uL/IY9E5HXYEg+gAvQQ+4l9Cv0k9mHXkFdsyeVfaNeU7+DBfCD/i/jo84x54LHAMdvLUNbEqosKdqqKHW19GOdFNUySLqDvCfD9Kyv8kjlSkuR9FWJhKjalDIp3hqvULmGoyMdl6fyMh524iyBjrZTleS6lM6R70dBePii87xav9rdDvcPpZ0OYi0y4qzr4Am4cir9TH1PHVGbYwXnrF0DS6z/wvgC4w7jLuNCbTbu+t6Uf+tM/JbRFfZrsN/qnP2WGv+3397Ef1fb7xg8td5WN+rfZjr34xy51/+Q+2D3bQckQFMLkAEFcmrJuFl3pfquIYgZO+XeAesH4IT9jG1I9Z3G32AP+Dw7YMzUnfFM28z/KGWsb80VTc2omR/Sz6z7tLlXWHex7W81Addd3sec05uR7/M97HcU693s3E3wpmamuvxyxjx1NWnNTH8A3VaEwQ==', 'base64');
const repeated = Buffer.from('WFhNQQADAQTOAgAAeAoAAHhKAAAYAAAAeJztVL9rFFEQnvuBHDFFQIsIgtepaCSiQghoAmdi1PMid/EXBM693Etuyd7esbs5F2wsLCzTRlJYWFhYWIqksTaChYJFivwFgq2NzvC+vXt3JssGYueD776dNzPfzJt9t+EQ0e7PXG6EcuSkiC4fIQp5L7xF9JvXBBE1GOvAO8Z7xlaG6IPsMX9k3swSfWLeSRN9Yx5le5c5x/hBev0CD6U0HwOfAp9j5jSagD0tNuM2I8d4wOBy00vMUzRru3agaE5ZXlBTVkAl1VFeec31qaKc5YLlLimHKkGr3QtpO2srtluVTPLUiu0HyqvqTfJVUA0sf5UdzVZH6Wf5qaqQA30O8DoS7tluQHesdslqKuaw4NjKZX/pXrFYrSyUb5Zu6Of7M4WF+TLNOi0uzSvE+S8wTjNepTRvgkNwA3w8YsZT5J6X2SKfwF9S/fZ32Dbs17A/b29fFT4JvRT08gN62fTeegr2TleveC1OLwM+s4/eMuzhrv9ZrF6U/3AfvRXY4/C/3Ng4FL3FQ9JrwH7e1TsxlUQv6iOHuDTihkm/Y7GvMN6k4/MyRt6CkXMUtS8x3rL9CL6v0NsCZ6GThY7oSuw49e60rLOoEddzCjUWM/F5e/UsOWbPjzO9nl9AbzSTvOfiAWKT9Cl9jGS1P/gH2g6012O0zXugaP93MdjDToJ+/6+/V5n0nNtgiyEffbnrLun/Yp70HRafz1jF3l2Gx2gxasiXdZH0e4lmPscoMq4zKvBJ3hpqmKsCHYf0d7aAuhK3ZPgINaM1Z/Tv4Qw16j+TmTNrnNGGP+rfApew1wF7mFfUt2/UTxpbQS2ZWfsAfdeh1cb5bcwjipH4SeS2sCff7THoir8JX9RjHdo+9c98MkFOI2HfyzFz9gdmMYnnJ4gfQ04dzxbOHN3PjqE1g3kL5sGilzfmNHiHovPkDc0m9d5fHhzlyvoDO87kRQ==', 'base64');

const changed = Buffer.from('WFhNQQADAQRPAgAA3AcAANxHAAAYAAAAeJztUzFrU1EY/V5S8A1FOoh0cKggiGClDooGaguxaYUYQ/MUBSE+k2vySPoS3rutBRd/gD/AikNHcRanDh1ctBUcHTI4CDpk0MFZz807j8T4IlE7+sHh3O/e757zve8mnUMiH77a9pTYsmiJ3J4Q6WCvsyzyHXFBRO4AD4lt4BnQRe1z8KuUyEvwF/Au+CZ4D2wD7ySKDrlL/ka2oAE7OWxF+VGTA8cBG5gF0iKLF8ELkq27fk0VlQpCyXlBqM1SSqrS8qu9peNVGtJurtc8v+z5npZA1bxQq6AcbUqodFm7YUMqPaloHapgw5QEnq/lqtsuuGsKvJltesrXoRSu5/PlkrN6pbAcrW8sZZ1rq5JrtlwtsslvOQOcBJ5aET8ma3KVfCRm4AHvngameT9NfsE6Yb7D/DXzbeZv9/OXDB+jnkW9Gfn5/ucRem+Y7/bPFw5Cr9vv75/09phPp2K9/flx9J5sbfXm8ikd5ZOsT7F+CjgPfKTPCvUnWJdmnfkd3wLmpP/Gwx7xNyd5eMzPAUV6PPoLL8xx/hQ9fudl0WuHHu//wOtEevza4hi1/+PXyAJ1wAV8oCbRu8XrGcDheQg0uFcEAqAF3AUU9c5K9CbxvFeAPHAZKPHM3Funx2A49K7QR+gbR47nAXvR7EMRwUBtiXsV9mi8qiPqk2agEmpD1se9N8hG/z7XmYG9WWCNupq91KnRTtDOcJYt1tepEd8b7q9KLT00t4z031APeGxQo0ld87+cY4/xtw33ZbTuJcx9VG04Yu4mfgDL8bpq', 'base64');

const clientMessages = Buffer.from('WFhNQQADAQQxAgAAnAcAAJxHAAAYAAAAeJztVD1vE0EUfPZF5BRRuKCgoEhHEyMoQCgFRDogQTIGxQFBZc5mFZ+47Fm358QoTQoKCgqEKCjMD+AfgERBRUVHS0GRgg5RU8AsN4vWxtgUlKw0mn375n2e7NGiyKevYViTUGoVkduByAhvo3WR7zjnRWQD6BGPgCfAR2ifgkPghZTnJfk1+R35A7BgY2gfWhvxX2w8+BsYZdcWcb8orV62FyldqFz66WA70e1EJ4XkajsxeGyXj2JUvmutPNGFdNMEETSMKtpFbO7LtbjfjHcUeBj9FBhp3mw02q2tzavN9fJ+63K0dX1TrqRZXNjehuzxFHASeF4p+Rm5T75LPuYY2GfsCnCc8SP6F+iv0B/S/57+gLaQj1Jfpb4GJMAR4KyNo+5wTv5GteQq7cqc/EvMv+Lmrc7OXwvG+w9m5D8HPGTejWB2XreHN8G4/WrCfvzLPrhg+QTzBcy3DNwBTnvf9K1X29/NvJ2scRefZ/Tuav0/v58ISKXcqQI0YH90y8ANIKdv2nsGdBhnzxkpv6fbtf2PagCXgBZ9Nm7AfP4xzGP9u959lXU0+3xAfY+alMj43vF6i4F7QJd3wxlWqVG0B7RtjTrnNbx3WLOg3nj9urpuL65Pt4/uH3Zbp8/pDe8pdX/Tn/byDzin66/u9bHn9aBlfAY90b/L4fT+d1D0T5u9Tu55WjeH5R2gT437fi3qM/YYTezI1fVPk+9DapamzOb2Pi3Xv/juPwACcKc9', 'base64');

const lifecycleFixture = Buffer.from('WFhNQQADAQQCAgAAIAYAACBGAAAYAAAAeJztkT9rFEEYxt+9C7KQFFeksLBYKxEkKP4hBNFAYjSwnkdyilbrejseQzZzy+5cjNik8GOkSJEiiIUfwsJCwc5WrCxE9Auoz9w+K+uqV1g78OPZ9++872xwTOT9V9/viC99T+RuWySAL1gT+Y6zKCL3wR45AEfgFXKfQQX6AvKS7MN+B/XBBynPZ+o36qxX6jx0BnqS9mlngwvAB8sA4yyH0KvSG6eFkkGqlbFRoovByBg1sCqpfNnYalOofEflkqXjoTaRMkn1qY22kquhLqzKo9IpZXaU5dpYGDaycbH1s9/EezPOuvG2gu6uTPyFdG+HYbTZ31jvXi+/71xb6d/akLV0FFvsscs9F8Ap915eqYfUPWpGna8UPGHtGXCc9c8Zn2HcY9xnXKifvF/tjw37Le03r8MrTk+wX4v9AnAPnK3N/oU1bfd/wBz9c6xts7bTqG3T1wcXwWL5Lyc7XaI9y13Og8teWe9yE97ZaU3fO2z922wu5+mU3s3cw1pu/T2n3fP//H42gQI52Kl9ByAEGjykfwAeU1P6XF6PNSPwgH53zkn5v6q3v8Geq7x3gXVjYBpzbYMYZGCJcxiqZU6PtW6WonZvdR7Rl3LmEftWeRljMfeqdl+q7RfzXar7h6w17Gf5BkntLt14S8X4n/ZS7PW3uGU/N/8Wc34ApSSSEQ==', 'base64');

const queryFixture = Buffer.from('WFhNQQADAQS/AgAAmAoAAJhKAAAYAAAAeJztVD1v01AUvYlbKaIMDAwMIMFUgQgCtSAUIagUvopCSNuAQKpk3OQ1PHBty35uE9EfwMDQgSFDRwZGxNSNPwASEgwMDB0Qgg34A3BdnydeQ3BddeVJJ8fvfhyf+16S/j6izR+l0gEq0WqB6OkoUZ9j/RtEv3idJ6K7jCfAC8ZLxoUi0SvmPve8Zn7OeM8oMb5Qun6Ci4WUx8BHwCfAFeYR5mnsZ5I9Y55RYjxgWERTivkSVf3YUw3X6YkwopYrhafstoxavueJlhJtHQtiJb1IhMsipMCNO9KzpScVhaIjIyVCOw1SJJStnOgRyciOud7+o5R220EoPUUdrtvKJx+yvbUPUhtevEQ3naDuLAnmbnXLQET127WaPdecna5fS5/vXKk2b83SVdd3FM/ZxfmcYozjLBN+Bg7A98EHNTMeo/ck4xD6CfyhsH3/bmC/jv3bN7WLCR+GXgF6Rxn3GKfh7ThjP3pHUFtEbXLfZxnfkf9Y2F5nGXXDdEaMvGR8tVK9KT1rcW9636C3Br35DL3dzvwZmut79KhnnoTOpJXPo3mnunZ0QLsAr2vQ3sjQHkd9Hr1N6CWFWXrFjDNsQqtmDa8dPKfk/0jXj8HLBKNhpeeS5LrQWt3B17Ecvj5Zw2tNX+dQZ/rZNPyU4GMjw4++0//r79VguAyH0WMIRkjpf9QMIzZiPcQb2PuMBeSTdYbS340+6+uMGuMyYw65EJregI8q9HROZXiLBnofoleit8JoIeYBAjGF53ZG7yL2+l1JTxneIsOH3EFHv3clR7+LeDLrMp4rqHehrX1oTxI5F/E8M5cNj2XM6sPPCt4f5vC12zPK8r2MWAReMN5Lxlzmd6NizCqGzNWB56U96LTgI8YMOt7Jcd5mLf3jHhXO3IcPAb8Bcr2M3glA+4+NnI/7KeMOHMOLPovfB773bw==', 'base64');

test('WASM simulator executes timers, client prints, lifecycle and player identity queries', { timeout: 180_000 }, async (t) => {
  const env = { ...process.env, GOENV: 'off', GOTOOLCHAIN: 'local', GOWORK: 'off' };
  const exec = { env, encoding: 'utf8', stdio: 'pipe', timeout: 2500 };
  let goRoot;
  try {
    assert.match(execFileSync('go', ['version'], exec), /^go version go(?:1\.(?:2[4-9]|[3-9]\d)|[2-9]\d*\.)/);
    goRoot = execFileSync('go', ['env', 'GOROOT'], exec).trim();
  } catch (error) {
    if (process.env.GITHUB_ACTIONS === 'true') throw error;
    return t.skip('Go 1.24+ unavailable');
  }

  const directory = mkdtempSync(join(tmpdir(), 'hlds-scheduler-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = join(directory, 'sim.wasm');
  execFileSync('go', ['build', '-trimpath', '-o', target, 'examples/hlds-simulator/runtime.go'], {
    env: { ...env, GOOS: 'js', GOARCH: 'wasm', CGO_ENABLED: '0' },
    timeout: 165_000,
  });
  await import(pathToFileURL(join(goRoot, 'lib', 'wasm', 'wasm_exec.js')).href);
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readFileSync(target), go.importObject);
  void go.run(instance);
  const run = (binary, steps) => {
    const { trace, error } = JSON.parse(globalThis.hldsSimRun(binary, JSON.stringify(steps)));
    assert.ok(trace, error);
    return trace;
  };

  const legacy = run(timers, [1000]);
  assert.equal(legacy.queue, undefined);
  assert.deepEqual(legacy.events.filter(e => e.kind === 'task:run').map(e => [e.timeMs, e.value]),
    [[500, 'TimerFirst'], [500, 'TimerSecond'], [1000, 'TimerLater']]);
  assert.deepEqual(run(timers, [499, 1, 500]), legacy);

  assert.deepEqual(run(repeated, []).queue.map(q => q.id), [105, 101, 102, 104]);
  assert.deepEqual(run(repeated, [599]).queue.map(q => [q.dueMs, q.callback, q.repeat]),
    [[600, 'Heartbeat', 'infinite'], [600, 'StopHeartbeat', 'once'], [750, 'Finite', 'finite']]);
  const direct = run(repeated, [1200]);
  assert.deepEqual(run(repeated, [99, 1, 100, 50, 149, 1, 100, 99, 1, 150, 450]), direct);
  assert.deepEqual(direct.events.filter(e => e.kind === 'task:cancel').map(e => e.taskId), [103, 103, 105, 101]);
  assert.deepEqual(direct.events.filter(e => e.kind === 'console').map(e => `${e.timeMs}:${e.value}`),
    ['0:duplicate:both-removed', '100:self:removed', '200:heartbeat', '250:finite', '400:heartbeat',
      '500:finite', '600:heartbeat', '600:stop:own-id-active', '750:finite']);
  assert.deepEqual(direct.queue, []);

  const updates = run(changed, [100]);
  assert.deepEqual(updates.queue.map(q => [q.callback, q.dueMs]),
    [['Tick', 200], ['FirstPeer', 400], ['SecondPeer', 400]]);
  assert.deepEqual(run(changed, [200]).queue.map(q => [q.callback, q.dueMs, q.remaining]),
    [['Tick', 250, 2], ['FirstPeer', 400, undefined], ['SecondPeer', 400, undefined]]);
  assert.deepEqual(run(changed, [299]).queue.map(q => [q.callback, q.dueMs, q.remaining]),
    [['Tick', 300, 1], ['FirstPeer', 400, undefined], ['SecondPeer', 400, undefined]]);

  const changedDirect = run(changed, [500]);
  assert.deepEqual(run(changed, [99, 1, 100, 49, 1, 50, 99, 1, 100]), changedDirect);
  assert.deepEqual(changedDirect.queue, []);
  assert.deepEqual(changedDirect.events.filter(e => e.kind === 'task:change')
    .map(e => [e.timeMs, e.value, e.taskId, e.intervalMs, e.dueMs]), [
    [100, 'FirstPeer', 202, 300, 400], [100, 'SecondPeer', 202, 300, 400],
    [200, 'Tick', 201, 50, 250], [250, 'Tick', 201, 50, 300], [300, 'Tick', 201, 50, undefined],
  ]);
  assert.deepEqual(changedDirect.events.filter(e => e.kind === 'console').map(e => `${e.timeMs}:${e.value}`),
    ['0:unknown:no-match', '100:peers:both-changed', '200:tick:interval-50ms',
      '250:tick:interval-50ms', '300:tick:interval-50ms', '400:peer:first', '400:peer:second']);

  // Keep the real stock artifact's container and all opcodes. Only replace
  // the single Float literal used by Tick's change_task call.
  const replaceTickInterval = (seconds) => {
    const offset = changed.readUInt32LE(20);
    const image = inflateSync(changed.subarray(offset, offset + changed.readUInt32LE(8)));
    const from = Buffer.alloc(4);
    from.writeFloatLE(0.05);
    const at = image.indexOf(from, image.readUInt32LE(12));
    assert.ok(at >= image.readUInt32LE(12) && at < image.readUInt32LE(16) && at % 4 === 0);
    assert.equal(image.indexOf(from, at + 4), -1);
    image.writeFloatLE(seconds, at);
    const compressed = deflateSync(image);
    const header = Buffer.from(changed.subarray(0, offset));
    header.writeUInt32LE(compressed.length, 8);
    return Buffer.concat([header, compressed]);
  };
  for (const bad of [0, -0.01, 0.0004, Infinity, NaN, 61]) {
    const { trace, error } = JSON.parse(globalThis.hldsSimRun(replaceTickInterval(bad), '[200]'));
    assert.equal(trace, undefined);
    assert.match(error, /change_task: expected finite interval from 1 ms to 60 seconds/);
  }
  assert.equal(run(replaceTickInterval(0.001), [200]).queue[0].dueMs, 201);

  const clientOutput = trace => trace.events.filter(e => e.kind === 'client:print')
    .map(e => [e.timeMs, e.clientId, e.destination, e.value]);
  assert.deepEqual(clientOutput(run(clientMessages, [249])),
    [[0, 1, 'chat', 'hello'], [0, 2, 'chat', 'hello'], [0, 1, 'console', 'slot one']]);
  const printing = run(clientMessages, [250]);
  assert.deepEqual(run(clientMessages, [249, 1]), printing);
  assert.deepEqual(clientOutput(printing), [
    [0, 1, 'chat', 'hello'], [0, 2, 'chat', 'hello'], [0, 1, 'console', 'slot one'],
    [250, 2, 'center', 'Next\rline'],
  ]);
  assert.deepEqual(printing.events.filter(e => e.kind === 'console').map(e => e.value),
    ['server:only', 'broadcast:return-is-bytes', 'client-console:return-includes-newlines',
      'slot-three:empty', 'center:return-is-bytes']);

  const modifyBroadcast = (change) => {
    const offset = clientMessages.readUInt32LE(20);
    const image = inflateSync(clientMessages.subarray(offset, offset + clientMessages.readUInt32LE(8)));
    const from = Buffer.alloc(40);
    [39, 0x1cc, 39, 3, 39, 0, 39, 12, 123, 2].forEach((value, i) => from.writeInt32LE(value, i * 4));
    const at = image.indexOf(from, image.readUInt32LE(12));
    assert.ok(at >= image.readUInt32LE(12) && at < image.readUInt32LE(16) && at % 4 === 0);
    change(image, at);
    const compressed = deflateSync(image);
    const header = Buffer.from(clientMessages.subarray(0, offset));
    header.writeUInt32LE(compressed.length, 8);
    return Buffer.concat([header, compressed]);
  };
  for (const [change, expected] of [
    [(image, at) => image.writeInt32LE(33, at + 20), /client_print: invalid player id 33/],
    [(image, at) => image.writeInt32LE(1, at + 12), /client_print: use print_console, print_chat or print_center/],
    [(image, at) => image.writeInt32LE(37, image.readUInt32LE(16) + image.readUInt32LE(at + 4)),
      /client_print: expected valid UTF-8 literal text without format directives/],
  ]) {
    const { trace, error } = JSON.parse(globalThis.hldsSimRun(modifyBroadcast(change), '[]'));
    assert.equal(trace, undefined);
    assert.match(error, expected);
  }

  const replay = (actions, binary = lifecycleFixture) => {
    const { trace, error } = JSON.parse(globalThis.hldsSimRunLifecycle(binary, JSON.stringify(actions)));
    assert.ok(trace, error);
    return trace;
  };
  const display = t => t.events.filter(e => ['console', 'client:print'].includes(e.kind))
    .map(e => [e.timeMs, e.clientId, e.destination, e.value]);
  assert.deepEqual(replay([]).server, { status: 'stopped', map: '', mapTimeMs: 0, clients: [] });
  const commands = [
    { kind: 'start', map: 'de_first' },
    { kind: 'join', slot: 2 },
    { kind: 'join', slot: 1 },
    { kind: 'advance', ms: 199 },
    { kind: 'pause' },
    { kind: 'advance', ms: 500 },
  ];
  const paused = replay(commands);
  assert.equal(paused.timeMs, 199);
  assert.deepEqual(paused.server, { status: 'paused', map: 'de_first', mapTimeMs: 199, clients: [1, 2] });
  assert.deepEqual(paused.queue.map(q => q.dueMs), [200]);
  assert.deepEqual(display(paused), [
    [0, undefined, undefined, 'map:init'], [0, 2, 'chat', 'welcome'], [0, 1, 'chat', 'welcome'],
  ]);

  const resumedCommands = [
    ...commands,
    { kind: 'resume' }, { kind: 'advance', ms: 1 }, { kind: 'leave', slot: 2 }, { kind: 'map', map: 'de_next' },
  ];
  const newMap = replay(resumedCommands);
  assert.equal(newMap.timeMs, 200);
  assert.deepEqual(newMap.server, { status: 'running', map: 'de_next', mapTimeMs: 0, clients: [] });
  assert.deepEqual(newMap.queue.map(q => q.dueMs), [400]);
  assert.deepEqual(display(newMap).slice(3), [
    [200, 1, 'center', 'map:tick'], [200, 2, 'center', 'map:tick'],
    [200, undefined, undefined, 'player:leaving'], [200, undefined, undefined, 'player:leaving'],
    [200, undefined, undefined, 'map:end'], [200, undefined, undefined, 'map:init'],
  ]);
  assert.deepEqual(newMap.events.filter(e => e.kind === 'plugin:forward').map(e => [e.value, e.clientId]),
    [['plugin_init', undefined], ['client_putinserver', 2], ['client_putinserver', 1],
      ['client_disconnected', 2], ['client_disconnected', 1], ['plugin_end', undefined], ['plugin_init', undefined]]);

  const stopped = replay([...resumedCommands, { kind: 'join', slot: 3 }, { kind: 'stop' }]);
  assert.deepEqual(stopped.server, { status: 'stopped', map: '', mapTimeMs: 0, clients: [] });
  assert.deepEqual(stopped.queue, []);
  assert.equal(stopped.events.at(-1).kind, 'server:stop');
  assert.equal(stopped.events.at(-2).value, 'map:end');
  assert.deepEqual(display(stopped).slice(-3), [
    [200, 3, 'chat', 'welcome'], [200, undefined, undefined, 'player:leaving'], [200, undefined, undefined, 'map:end'],
  ]);

  // A map change before the old timer is due must discard it, not just
  // shift its eventual output. A new task has a new absolute deadline.
  const earlyMap = replay([...commands.slice(0, 1), { kind: 'advance', ms: 100 }, { kind: 'map', map: 'de_next' },
    { kind: 'join', slot: 32 }, { kind: 'advance', ms: 100 }]);
  assert.equal(earlyMap.timeMs, 200);
  assert.equal(earlyMap.server.mapTimeMs, 100);
  assert.deepEqual(earlyMap.queue.map(q => q.dueMs), [300]);
  assert.equal(earlyMap.events.filter(e => e.kind === 'task:run').length, 0);
  assert.deepEqual(replay([{ kind: 'start', map: 'no_forwards' }], timers).queue.map(q => q.dueMs), [500, 500, 1000]);
  assert.equal(replay([{ kind: 'start', map: 'no_forwards' }, { kind: 'join', slot: 1 }, { kind: 'stop' }], timers)
    .events.filter(e => e.kind === 'plugin:forward').length, 1);
  for (const [invalid, detail] of [
    [[{ kind: 'map', map: 'de_next' }], /map change requires a running server/],
    [[{ kind: 'start', map: '../invalid' }], /simple map name/],
    [[...commands.slice(0, 2), { kind: 'join', slot: 2 }], /already occupied/],
    [[...commands.slice(0, 1), { kind: 'leave', slot: 2 }], /already empty/],
    [[...commands.slice(0, 1), { kind: 'join', slot: 33 }], /slot from 1 to 32/],
    [[...commands.slice(0, 1), { kind: 'advance', ms: -1 }], /invalid virtual clock advance/],
    [[{ kind: 'resume', unknown: true }], /invalid lifecycle action array/],
  ]) {
    const { trace, error } = JSON.parse(globalThis.hldsSimRunLifecycle(lifecycleFixture, JSON.stringify(invalid)));
    assert.equal(trace, undefined);
    assert.match(error, detail);
  }

  const query = actions => replay(actions, queryFixture);
  const started = [{ kind: 'start', map: 'de_first' }];
  const firstJoin = [...started, { kind: 'join', slot: 1 }];
  assert.deepEqual(query(firstJoin).players, [{ slot: 1, userId: 1000 }]);
  const left = [...firstJoin, { kind: 'leave', slot: 1 }];
  const disconnected = query(left);
  assert.deepEqual(disconnected.players, []);
  assert.deepEqual(disconnected.events.filter(e => e.kind === 'console').map(e => e.value), [
    'join:connected', 'join:first-userid', 'leave:slot-still-connected-in-forward',
    'leave:first-userid-still-visible',
  ]);
  assert.equal(disconnected.events.find(e => e.kind === 'player:leave').userId, 1000);

  const rejoined = [...left, { kind: 'join', slot: 1 }];
  const waited = query([...rejoined, { kind: 'advance', ms: 200 }]);
  assert.deepEqual(waited.players, [{ slot: 1, userId: 1001 }]);
  assert.deepEqual(query([...rejoined, { kind: 'advance', ms: 199 }, { kind: 'advance', ms: 1 }]), waited);
  assert.deepEqual(waited.events.filter(e => e.kind === 'player:join').map(e => [e.clientId, e.userId]), [
    [1, 1000], [1, 1001],
  ]);
  assert.deepEqual(waited.events.filter(e => e.kind === 'console').map(e => e.value).slice(4), [
    'join:connected', 'join:new-userid', 'count:one-in-game', 'count:one-including-connecting',
    'slot-two:empty', 'slot-33:out-of-range',
  ]);
  const acrossMap = query([...rejoined, { kind: 'map', map: 'de_next' }, { kind: 'join', slot: 1 }]);
  assert.deepEqual(acrossMap.players, [{ slot: 1, userId: 1002 }]);
  assert.equal(run(timers, [1000]).players, undefined);
});
