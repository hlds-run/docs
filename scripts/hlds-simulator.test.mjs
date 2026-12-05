import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Stock AMX Mod X 1.10.0.5490 -d0 artifacts, built from original tiny timing probes.
const timers = Buffer.from('WFhNQQADAQS9AQAAEAYAABBGAAAYAAAAeJztlL9r20AUx5/cELQUNHhIIEO2LiE0W8niQBI3BdUJkVKaSSi2ao5IspEuxZClY8eOIXO7dcjQsX9A/4SMGdK10KVr+z30tbk4lamhYx58+N679+PenUDeosjNT9f1xJVVR8R9JOJhz2uL/IY9E5HXYEg+gAvQQ+4l9Cv0k9mHXkFdsyeVfaNeU7+DBfCD/i/jo84x54LHAMdvLUNbEqosKdqqKHW19GOdFNUySLqDvCfD9Kyv8kjlSkuR9FWJhKjalDIp3hqvULmGoyMdl6fyMh524iyBjrZTleS6lM6R70dBePii87xav9rdDvcPpZ0OYi0y4qzr4Am4cir9TH1PHVGbYwXnrF0DS6z/wvgC4w7jLuNCbTbu+t6Uf+tM/JbRFfZrsN/qnP2WGv+3397Ef1fb7xg8td5WN+rfZjr34xy51/+Q+2D3bQckQFMLkAEFcmrJuFl3pfquIYgZO+XeAesH4IT9jG1I9Z3G32AP+Dw7YMzUnfFM28z/KGWsb80VTc2omR/Sz6z7tLlXWHex7W81Addd3sec05uR7/M97HcU693s3E3wpmamuvxyxjx1NWnNTH8A3VaEwQ==', 'base64');
const repeated = Buffer.from('WFhNQQADAQTOAgAAeAoAAHhKAAAYAAAAeJztVL9rFFEQnvuBHDFFQIsIgtepaCSiQghoAmdi1PMid/EXBM693Etuyd7esbs5F2wsLCzTRlJYWFhYWIqksTaChYJFivwFgq2NzvC+vXt3JssGYueD776dNzPfzJt9t+EQ0e7PXG6EcuSkiC4fIQp5L7xF9JvXBBE1GOvAO8Z7xlaG6IPsMX9k3swSfWLeSRN9Yx5le5c5x/hBev0CD6U0HwOfAp9j5jSagD0tNuM2I8d4wOBy00vMUzRru3agaE5ZXlBTVkAl1VFeec31qaKc5YLlLimHKkGr3QtpO2srtluVTPLUiu0HyqvqTfJVUA0sf5UdzVZH6Wf5qaqQA30O8DoS7tluQHesdslqKuaw4NjKZX/pXrFYrSyUb5Zu6Of7M4WF+TLNOi0uzSvE+S8wTjNepTRvgkNwA3w8YsZT5J6X2SKfwF9S/fZ32Dbs17A/b29fFT4JvRT08gN62fTeegr2TleveC1OLwM+s4/eMuzhrv9ZrF6U/3AfvRXY4/C/3Ng4FL3FQ9JrwH7e1TsxlUQv6iOHuDTihkm/Y7GvMN6k4/MyRt6CkXMUtS8x3rL9CL6v0NsCZ6GThY7oSuw49e60rLOoEddzCjUWM/F5e/UsOWbPjzO9nl9AbzSTvOfiAWKT9Cl9jGS1P/gH2g6012O0zXugaP93MdjDToJ+/6+/V5n0nNtgiyEffbnrLun/Yp70HRafz1jF3l2Gx2gxasiXdZH0e4lmPscoMq4zKvBJ3hpqmKsCHYf0d7aAuhK3ZPgINaM1Z/Tv4Qw16j+TmTNrnNGGP+rfApew1wF7mFfUt2/UTxpbQS2ZWfsAfdeh1cb5bcwjipH4SeS2sCff7THoir8JX9RjHdo+9c98MkFOI2HfyzFz9gdmMYnnJ4gfQ04dzxbOHN3PjqE1g3kL5sGilzfmNHiHovPkDc0m9d5fHhzlyvoDO87kRQ==', 'base64');

test('WASM simulator executes the original and extended task scenarios', { timeout: 180_000 }, async (t) => {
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
});
