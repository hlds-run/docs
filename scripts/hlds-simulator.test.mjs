import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

// Tiny timing probes compiled with stock AMX Mod X 1.10.0.5490 -d0.
const timers = Buffer.from('WFhNQQADAQQzAgAAdAcAAHRHAAAYAAAAeJztkjFv00AUx19JBB5BYixSBqSCBG2REEJdCmpJi2RClKQVDCgY+2isJLY5nyEIBkY+Ah+CgRExw84HYGBkRYIV+F/9N7gGB1Vi5KSf3rt37/733rPNMZGPnx3nuDhiFkQWGyIGMbMl8h3rsojcAiPyCrwGp5H7BvYp7DvYLux7WAd8kHx9ov0KmuAb90eR2wQngANOgefgLFg9InIJ9iTYBi9BH8zAHYDyroxh12UQTpVuhzo1uet6Runc7Ss/jgJJJtleGA3DKDSSKv1Q6WGiw8huzNB46VhueEnHmyrY2cYkVJFJpbPjusP+oHe9s5X7u9c2Bjd70t0Xu5qZUay52VSpr8PEhHHEyL5Y7u70XHq7Sqc2pT2JPWP7n3EOy2DJzqZBC57w7BxnucS9tUHj4P5uZX/x137d2kXqLVCvdUi90T/We/Fz/6xW7zZYLc3m7ZzZVHO/HCL3TPPvuf/X72sTKGBoNZiCEES0Kc+t70v+XQfA49mYsS7vx+Ae9ey6IPl3Kr7BNnD5dp9n9l7GN+0a8U1LwnfWwAqx5xMQ8Ox8RcNq7rFmw/yMdS0zHlMroO9Ta4U19NhDwrdsv4/ZazGPaWluKc8eVd5tMecBa/Co1+LbirGA8WL2qqRZxFrMtfY+4zPmBozHrKfQ1uxZSr1kpflY3aEc/OaG+YM/9NlmrOi5yJU5d/r0fdYXsb66fJd9lv9LqZn7WmkW1Zrq8tM59dTdKf6Bak0/AAabtls=', 'base64');
const repeated = Buffer.from('WFhNQQADAQQ1AwAAzAsAAMxLAAAYAAAAeJztVUFrE1EQniZVAhXx0IvSw4IHEdpGEUEiWiVtTTGmIWkLYiFskpfu0s3usruJET306FHES6WCN3+B4MEf4CFCDx7Ek94ETx4867zs95pNbLYt1JsPvn5v3sx8b3betO1OEH39mUqdoRS9HyOaP0nU5bPuXaLfvK4RkcF4CuwyPjOeJIm+MBeZvzGvjxP9YN5JEP2SMXxOrJdiOs0s1znweXAafJ2Z0ykHuyhtxgOZz9hgdBg+Q2P9LeZJxnPGDuMVw2C8YfC1t94yz9GiaZuBoJzQvaAq9IAKoi28Usv2qSysRla3a8KicuC4/RDXam2YdkVmki+CSqD7m+SJptMW4V7+qIiO6Qc+B3gsWHE90w7onu4W9KZg7mQtU9jsL6zm85XySmmpcCfcry1kV5ZLVOxdcrsVGI4HY174Nc90A9OxcdITC7erpTx2a8LzZcii5XCx1AnbRbOMC9hLnkwO2lOwTdjfEyF/7HZv9PyMx4ifZmhDerkRegK2llR6+ZtxekmwNUKvAbu459+K1VP5OyP0NmAHsF9ubx+L3utj0jNgf9jTOzt3GD1VRwpxY4g7ReEb8/PSVamfiM9LRPJWIjkT0LzCsNi+D98LpTce8jh0ktCRujL2Eg3O5EXcEVfzGO6YSsbn7VezzInWLOdR1axmd/0INT87hu+L1inr2EUd7/6B9jQ0P8VoR+dA0Oi3GK5BO3Fwvf/X36tEYZ9dsM7gP9m9Wbcp/F3UKJxh6fMZmzgrMjyGw6giX67LFL6L6nmOkWfMM8rwybwW7pDLwL0BapH3ZBhpQPotRh2+mSGNWdRqQsOArwqfiTrT0JD7GrTSB/RCw95GroZcdVZDvAWfjzMD53XUYkXsqIYFVGHX0GMfcfL8EfbBPu+whN7O4jvKkXrk/6rsiFoJ2mrlIt/t4a4qDfYimrNI/TlRfVczoIMLOGuDPfRZvZsfuf+wsWXcJd/QPULd6h1cfL9J/TdQtWeQ61B/jtSsSX8TPlVjHdo+DfY8c4gcNR8H1d2I6bM/1IsM9g8RP4OcOvZqvtTveDuitYB+SyyDpZ5Go+c9Os9Ks0n999PAKleuP0BEDw8=', 'base64');

const changed = Buffer.from('WFhNQQADAQSyAgAATAkAAExJAAAYAAAAeJztlL9rFEEUx98lEU6wiGCRIkgqRTCXBFQkEKNcjAms8chdAlbnZnfMLXfZW3fnYkAFCztbC2OdMoV/gqXG2FqnU7DRPqDf2f1uXNc7OX+UDnz4zpt5830zb4+zjoscfCkWh6UozwoiwZCIhTVrUeQrxmURuQO2yCvwGuwidw/6ZEDkPfQl9AA6Av0ELYLPkoxD6rFCoiehKCOnGZ8xMZgCRTADNFgEo/BbhZ4CDfAcRMAFj8CgyNWn0FkpN2x/XVWUCiOZ98JIm6lUldP23Xha85ymBK3OuufXPd/TEild13bUFCc+mswjFW6qsB6Enq/lph0s2RsKulVuecrXkSytWFa9WlteXLqRzFevl2u3lqUSG1/r6EY7ZDCnIif0Au21fa7EZsl0ZdnibBU3NinzrbathX02owTOSvzGWIcHExXGI4zfMD4cSPTdvnXF6Ch4wPzzYEx+PD/Xw2+P8ej3/dl/4bcweHS/v/J7y1gf+e3P9OP3Yns77ssHnjvB/ALzh8ElsFNI9neYN8S8AeaZ3/ZtMJn5Rvka6Zu71fDoddHE/GYf/6AW+jhzjjV+VavAWg9Z68JQ/7Ue/0bubh+5/8fPowwawAY+WJfku6XzMVDjfgSaXKuAELTBGlD0m5Lkm6T9XgAWmANV7plzHdYQ1tckYJ1pMEHMfgu43BvPeZQy99bM7/BeJa636eVy7tBr4hd9UHyrTb1HX5VRl3sO81pkjbGT6Vnq7eZ8s2/xu/Q/ZK2AavOdY5lczT2Tu5m5S4nvqzE3vY8wJx3z3A/ZF+NXoWfqm44q1xz2Mn1Tt/xefc3nRsxP+9CkGv/7nE9n1sxvYCPTC4d1JNOnrLc5u8az6W9kPHMufz+XXjrXt+k+em58zX/eJO+Yvi1/L+N1t0vfe+VGPfpuxjfX7+Pw', 'base64');

const clientMessages = Buffer.from('WFhNQQADAQSdAgAAEAkAABBJAAAYAAAAeJztVD1vE0EQHX8hEyhcIEFB4SISDXagIEIugMgGEmGcyE4ipXKO8yo+cb473UfiiIYfQEnJD6CgiOj5AfSIGok2BUj0Ydb3Rl4bf1BQstLTzuy8fTv79uzSZaJvP4vFEhXpMEPUzxGVeK20RXTB4z4RbTIOgfeMM8Y75n7kucj4ROn4jPkr5u+MPOMc+S+d874LvY/nK4yAcZ1xI0u0yvM1xjrjLWODoXt6xuC2Hh3w/JA6ff+krrxYhRS4yZHjdR3PiSlS4bEKu0HoeDHZrsMMJJGKu7EVvaTnVtCyBornYX1EiKi112x2O7vtrdbTNN5/XN/dbtPOSHkjift+iKShIjt0gtjxPayMxNJwr91EtK/CSFOeuL4VEw1x9yrjlg5y6ax9eYXabfio1++gnhM+5qvgZ8AvMRzGJcY9xhvwNpfon6GeRZ5Zor8C/XPwvizRj/OT/ecW6K8zGpm0/iG/WFd8KBcm85tT+Y+85K8fjOrQy0KvzDjQPhtvsloYn216s8wTTdS8ZmF+73LW//HnqDNcSj1VDI/BP5nRG+0wQtRmrfuMF9inx11K31O81v9ZTUaD0UFN70ugp0cfuhoBI2LUGGtAH/31UKtMaWjNI/QYg5+gryrWfWj1ENvQWkMP2+BHuIvWP0Zcxj4FfakPDF8c7I0R29hnL/DWQt5DPuvs0NDxwY8Qu0Z/A8QRYMETWavinvPOqBn6WvfUeBuFNRccglfy/hbuYCMWH2rgiG8Jcn1GxfCsAr1Tw9/I6FfOFd+kT/nm5nlcWeLb3/TnGfoJjb8D6Vv6ODF68GjyDt5U/6IhfPMdFOqz7l6h8fctXLmHnvU3EIAj79cB30eP9SmP5FxztLA+BGdlxt3E91la/+LdfwPxv9Vy', 'base64');

const lifecycleFixture = Buffer.from('WFhNQQADAQRnAgAAgAcAAIBHAAAYAAAAeJztkk1rE0EYxyeJYMAiPXgQ9LAHoQqaWqRSg2il0SrENKRpQRDSdXeaDN3OLvvSNvSSg4hHP4B48oN4FFHw4Afw4BcQBD0I+p/sPzKNMYhnB348L/O8zbM7OC7Ex8/l8qwoi5cFIXolIQbwDVaF+IGzJITYAgfkFXgNniL2De334DH4BB7C/xWyDIrQzTlJeYbyHOQxyAXa14wNaqAMmmBQyGudLwqhIE+BQ2BmfAIi8Axg3OUXkDdFMwsSKbxASZ12fJV4odbSS6U/8kVZqnQi4z0ZiyjIukp3pPZHqtIqFfltJ4qVNkbaSd1k51f+0HvfjRruroQ8WBn6E9HYqNc76+3WvcZqrm/eXmmvtURzWPlWlvbCmEZNJl6solSFmp5hsVzdaNWpbco4MSF3gtBNh3s3pwLmwPdiLs0OD3l3kTufo23k9dJRe2nMdmi/e1u/YeRZ1iuwngMegMtW72XmQIgLYIb+GeYWmTs7lluirw0WwTf6ToOrtE+w9xXzRuYv8n8xPbZK09/9/B9nMzEfptQej/1ixdr7nNbn//n9rAMJYrBn6Q6oAwW26fdAnzKgz8Q1mROCR/SbsyDy7zXa/V3WrLFvhXkZ0IzpgZREIAFVME967O3z7tJYDVOzy7lTxmecq0J/yFo+dY+15jnDGuOTCbsx790FLudzqGvWc5jXp280g6Su2M9hfsD8/tjug7/c/TbfYPL2WSu29lPhm+yZq6ytrT2Z0+SuAuvt9tmnL+AcIeuO4v70nqo1s8tdjvp3matZL+W7fKuXEkf/Tcn7Se+S1reYdG9/gx3G/ASdNcS/', 'base64');

const queryFixture = Buffer.from('WFhNQQADAQQwAwAAEAwAABBMAAAYAAAAeJztVUtrE1EUPs2kJWAXQVwIuoirIphWKUoJopXURyXW2Be6itNkTK5OZoaZO22DLlz4BwSXXRR0LS79ASJdVBD/gC5c6FJ0Kei5me/iTWwepS4d+HruedzvfufcyTQ7TvTpWyaTpQztjhBtjRJlOZYtEf3iZ4aIbjMeAzuM94yfXPtB5dh+ZFtjfGdkGGMcU89h2GOwedgC7HW2abZ34NvKZ7iMDGOTETCeMI6miJ6yPcJ4znjGeMm4y3jNsIhm37K9SEU/9mTZtVtOGFHVFY4nKzURVX3Pc6rSqelYEEvhRU647oQUuHFdeBXhCUmRIyvSjh6QiCox5yt/dibVlSAUnqQ617Xz6o+otf0gOdaLm3TDDhbspsN2s9g+MKKFlVKpsrS8OL9wNVmvXi4u31ykcvv0S7Fs+CGcOSeqhiKQwvcQaZMly5XFElarfJgqueL6tqTNZIw0yZjAWtnzVqc/0+Wn4b/bLV1Q9jjjIfKnGDl1R4zT4D7JGNd7UTuCWnX/ZxmvkJ+1OutSRt1ePJaRF4wvVsKnDlB1jw7I9xV8ZfC96cO3355fgDOd/jc9/wDfVh8+U2PHnaI23cU9Aq3lVFKXG+3NPYH6Yfi2wdcYwJfqM8NlcI1be9d2z0l9n3T9IXBNM7JWMheV0+/65wG6Tgyha8vau9bUdQ51pp5tQ88OOHJjg+/0//P3U2a4DJvRYjiMkJJv1C1GbMRaiJfh+4w15NVzhpLfjZ71NQb/26M5xhJyITg91DQYEggYEaPAmAIa0FdDLt/FoTjrlLy/EvUxdE0i7oOrhnUVXFPQ0KvPCGvP4HawFuDJwfqo81BTNep0TnNKzFuiNgffg0blNxEL0LNraLfh55DvdX/zmH2EWainCB49P6Wh1zsQUedzH3sF9hYG9O6gn15778HXZ0n0GsPXOsQAHn3uxhD7XcRVr+tYF1CvZ6x1aE0CORfxYXrOGxrz6NWHng2cHw6ha78z6qd7HbEIds04l4y+zHejYPTq7NFXHZqbB+CpQkeMHnS8PsS8zVrqcY8SM/ehw4HeALlWn73TgNYfGzkf96O/Sfo3XDdm8RsHNyaU', 'base64');

// Older player input remains supported; this is not a displayed example.
const legacyTimers = Buffer.from('WFhNQQADAQS9AQAAEAYAABBGAAAYAAAAeJztlL9r20AUx5/cELQUNHhIIEO2LiE0W8niQBI3BdUJkVKaSSi2ao5IspEuxZClY8eOIXO7dcjQsX9A/4SMGdK10KVr+z30tbk4lamhYx58+N679+PenUDeosjNT9f1xJVVR8R9JOJhz2uL/IY9E5HXYEg+gAvQQ+4l9Cv0k9mHXkFdsyeVfaNeU7+DBfCD/i/jo84x54LHAMdvLUNbEqosKdqqKHW19GOdFNUySLqDvCfD9Kyv8kjlSkuR9FWJhKjalDIp3hqvULmGoyMdl6fyMh524iyBjrZTleS6lM6R70dBePii87xav9rdDvcPpZ0OYi0y4qzr4Am4cir9TH1PHVGbYwXnrF0DS6z/wvgC4w7jLuNCbTbu+t6Uf+tM/JbRFfZrsN/qnP2WGv+3397Ef1fb7xg8td5WN+rfZjr34xy51/+Q+2D3bQckQFMLkAEFcmrJuFl3pfquIYgZO+XeAesH4IT9jG1I9Z3G32AP+Dw7YMzUnfFM28z/KGWsb80VTc2omR/Sz6z7tLlXWHex7W81Addd3sec05uR7/M97HcU693s3E3wpmamuvxyxjx1NWnNTH8A3VaEwQ==', 'base64');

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

  const initial = run(timers, [1000]);
  assert.equal(initial.queue, undefined);
  assert.deepEqual(initial.plugin, {
    name: 'Deterministic Task Probe', version: '1.0', author: 'HLDS.run',
    url: 'https://hlds-run.github.io/docs/',
    description: 'Replay timers with equal deadlines in a fixed order.',
  });
  assert.equal(initial.events[0].kind, 'plugin:register');
  const legacy = run(legacyTimers, [1000]);
  assert.deepEqual(legacy.plugin, { name: initial.plugin.name, version: initial.plugin.version, author: initial.plugin.author });
  assert.deepEqual(legacy.events, initial.events);
  assert.deepEqual(initial.events.filter(e => e.kind === 'task:run').map(e => [e.timeMs, e.value]),
    [[500, 'TimerFirst'], [500, 'TimerSecond'], [1000, 'TimerLater']]);
  assert.deepEqual(run(timers, [499, 1, 500]), initial);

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
    const code = image.readUInt32LE(12), data = image.readUInt32LE(16);
    const natives = image.readUInt32LE(36), libraries = image.readUInt32LE(40);
    const nativeName = at => {
      const offset = image.readUInt32LE(at + 4);
      return image.subarray(offset, image.indexOf(0, offset)).toString();
    };
    const indexes = Array.from({ length: (libraries - natives) / 8 }, (_, i) => i);
    const print = indexes.find(i => nativeName(natives + i * 8) === 'client_print');
    assert.notEqual(print, undefined);
    const signature = [39, null, 39, 3, 39, 0, 39, 12, 123, print];
    const matches = [];
    for (let at = code; at + 40 <= data; at += 4) {
      if (!signature.every((value, i) => value === null || image.readInt32LE(at + i * 4) === value))
        continue;
      const string = data + image.readUInt32LE(at + 4);
      if (string + 24 <= image.length &&
        ['h', 'e', 'l', 'l', 'o', '\0'].every((value, i) => image.readInt32LE(string + i * 4) === value.charCodeAt(0)))
        matches.push(at);
    }
    assert.equal(matches.length, 1);
    const [at] = matches;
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
