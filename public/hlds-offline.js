/* HLDS.run Docs: service worker and install/download controls. */
(() => {
  const worker = typeof window === 'undefined';
  const base = new URL('./', worker ? self.location.href : document.currentScript.src);
  const id = 'hlds-offline:' + base.pathname;
  const metaName = id + ':meta';
  const recentName = id + ':recent';
  const shellName = id + ':shell-1';
  const metadataURL = new URL('offline-assets/selection.json', base);
  const offlineURL = new URL('offline/', base);
  const internal = value => new URL(value, base);
  const scoped = url => url.origin === base.origin && url.pathname.startsWith(base.pathname);
  const named = (pack, version) => id + ':pack:' + pack + ':' + version;
  const disk = () => caches.open(metaName);
  const current = async () => {
    const response = await (await disk()).match(metadataURL);
    return response ? response.json() : {};
  };
  const size = bytes => (bytes / 1048576).toFixed(1) + ' MiB';
  const keyOf = request => {
    const url = new URL(request.url);
    if (request.mode === 'navigate') {
      url.search = '';
      if (!/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('/')) url.pathname += '/';
    } else if (['playground-runtime/', 'pagefind/'].some(dir => url.pathname.startsWith(base.pathname + dir))) {
      // Pagefind uses a timestamp on pagefind-entry.json; runtime assets can
      // also append a cache-buster. Match their canonical packaged URLs offline.
      url.search = '';
    }
    return url.href;
  };

  if (worker) {
    self.addEventListener('install', event => event.waitUntil((async () => {
      const shell = await caches.open(shellName);
      await shell.addAll([offlineURL, internal('hlds-offline.js')]);
      await self.skipWaiting();
    })()));
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
    self.addEventListener('fetch', event => {
      const req = event.request;
      const url = new URL(req.url);
      if (req.method !== 'GET' || !scoped(url) || req.cache === 'reload' || req.cache === 'no-store'
        || req.headers.has('range') || url.pathname.startsWith(base.pathname + 'offline-assets/') || url.pathname.startsWith(base.pathname + 'stock-assets/')) return;
      const key = keyOf(req);
      // Pages and mutable worker scripts use network first while online.
      // Saved snapshots take priority over incidental cached visits offline.
      event.respondWith((async () => {
        try {
          const online = await fetch(req);
          if (online.ok && !online.redirected && online.type === 'basic') {
            const snapshot = online.clone();
            event.waitUntil((async () => {
              const recent = await caches.open(recentName);
              await recent.put(key, snapshot);
              const entries = await recent.keys();
              if (entries.length > 180) await recent.delete(entries[0]);
            })().catch(() => {}));
          }
          return online;
        } catch {
          const selection = await current().catch(() => ({}));
          const packs = Object.values(selection);
          const names = new Set(packs.map(pack => pack.cache));
          if (url.pathname.startsWith(base.pathname + '_astro/')) {
            for (const { coreCache } of packs) if (coreCache) names.add(coreCache);
          }
          for (const cacheName of names) {
            const saved = await caches.match(key, { cacheName });
            if (saved) return saved;
          }
          const recent = await caches.match(key, { cacheName: recentName });
          if (recent) return recent;
          const shell = await caches.match(key, { cacheName: shellName });
          if (shell) return shell;
          if (req.mode === 'navigate') {
            const message = 'This page is not saved for offline use. Open the offline settings to see what is downloaded.';
            return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Not available offline</title><style>body{font:1rem/1.5 system-ui;max-width:38ch;margin:12vh auto;padding:1rem;background:#101624;color:white}a{color:#92c9ff}</style><h1>Not available offline</h1><p>' + message + '</p><p><a href="' + offlineURL.pathname + '">Open offline settings</a> · <a href="' + base.pathname + '">Home</a></p>', { status: 503, headers: { 'Content-Type': 'text/html;charset=utf-8' } });
          }
          return new Response('', { status: 503 });
        }
      })());
    });
    return;
  }

  if (!('serviceWorker' in navigator) || !('caches' in window)) return;
  const registration = navigator.serviceWorker.register(internal('hlds-offline.js'), { scope: base.pathname });
  registration.catch(() => {});
  const install = document.getElementById('hlds-install');
  addEventListener('beforeinstallprompt', event => {
    if (!install) return;
    event.preventDefault();
    install.hidden = false;
    install.onclick = async () => {
      await event.prompt();
      install.hidden = true;
    };
  });
  const panels = document.querySelectorAll('[data-hlds-offline]');
  if (!panels.length) return;
  const panel = panels[0];
  const status = panel.querySelector('[role=status]');
  const choices = panel.querySelector('select');
  const essentials = panel.querySelector('[data-essentials]');
  const additional = panel.querySelector('[data-additional]');
  const saved = panel.querySelector('[data-saved]');
  const clear = panel.querySelector('[data-clear]');
  const progress = panel.querySelector('progress');
  const update = text => { status.textContent = text; };
  let manifest;
  let busy = false;

  async function renderSaved() {
    const list = Object.values(await current());
    saved.textContent = list.length ? list.map(item => item.name + ' (' + size(item.bytes) + ')').join(' · ') : 'None';
    clear.disabled = busy || !list.length;
  }
  function toggle() {
    essentials.disabled = busy || !manifest;
    additional.disabled = busy || !choices.value;
  }
  async function savePack(pack) {
    if (busy || !pack) return;
    busy = true;
    toggle();
    clear.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    progress.max = pack.files.length + (pack.search ? 1 : 0);
    let staging;
    try {
      const previous = await current();
      const cacheName = named(pack.id, manifest.version);
      const coreCache = named('essentials', manifest.version);
      if (pack.id !== 'essentials' && previous.essentials?.cache !== coreCache) {
        update('Download or update essentials before adding an API reference.');
        return;
      }
      if (previous[pack.id]?.cache === cacheName && await caches.has(cacheName)) {
        update(pack.name + ' is already up to date.');
        return;
      }
      staging = cacheName;
      // Best effort: browsers can still evict data, which the UI documents.
      void navigator.storage?.persist?.().catch(() => {});
      await caches.delete(cacheName);
      const cache = await caches.open(cacheName);
      const put = async value => {
        const url = internal(value);
        if (!scoped(url)) throw Error('Invalid offline resource');
        const response = await fetch(url, { cache: 'reload' });
        if (!response.ok || response.redirected) throw Error('Could not save ' + url.pathname + ' (HTTP ' + response.status + ')');
        await cache.put(url, response);
      };
      // Four requests at a time; don't retry in a tight loop on flaky Wi-Fi.
      let error;
      let next = 0;
      const batch = async () => {
        while (!error && next < pack.files.length) {
          const index = next++;
          try { await put(pack.files[index]); progress.value++; }
          catch (cause) { error = cause; }
        }
      };
      update('Downloading ' + pack.name + '…');
      await Promise.all(Array.from({ length: 4 }, batch));
      if (error) throw error;
      if (pack.search) {
        const response = await fetch(internal(pack.search), { cache: 'no-store' });
        if (!response.ok) throw Error('Could not download the search index');
        const data = Object.entries(await response.json());
        update('Saving search index…');
        for (let offset = 0; offset < data.length; offset += 24) {
          await Promise.all(data.slice(offset, offset + 24).map(([path, value]) => {
            const url = internal(path);
            if (!scoped(url) || !url.pathname.startsWith(base.pathname + 'pagefind/')) throw Error('Invalid search asset');
            const types = { js: 'text/javascript', css: 'text/css', json: 'application/json' };
            const headers = { 'Content-Type': types[url.pathname.split('.').pop()] || 'application/octet-stream' };
            return cache.put(url, new Response(Uint8Array.from(atob(value), c => c.charCodeAt(0)), { headers }));
          }));
        }
        progress.value++;
      }
      const entries = { ...previous, [pack.id]: { cache: cacheName, coreCache, name: pack.name, bytes: pack.bytes } };
      await (await disk()).put(metadataURL, new Response(JSON.stringify(entries), {
        headers: { 'Content-Type': 'application/json' },
      }));
      staging = undefined;
      const used = new Set(Object.values(entries).flatMap(entry => [entry.cache, entry.coreCache]));
      for (const name of await caches.keys()) {
        if (name.startsWith(id + ':pack:') && !used.has(name)) await caches.delete(name).catch(() => {});
      }
      update(pack.name + ' is ready offline.');
    } catch (error) {
      // A failure leaves the previously downloaded pack in place.
      if (staging) await caches.delete(staging).catch(() => {});
      update('Download failed: ' + error.message);
    } finally {
      busy = false;
      toggle();
      await renderSaved();
      progress.hidden = true;
    }
  }

  // Two tabs may share the same CacheStorage. Serialize updates when the
  // browser supports Web Locks so neither can clear an active staging pack.
  const write = run => navigator.locks?.request(id + ':write', run) ?? run();
  essentials.onclick = () => write(() => savePack(manifest.packs[0]));
  additional.onclick = () => write(() => savePack(manifest.packs.find(pack => pack.id === choices.value)));
  choices.onchange = toggle;
  clear.onclick = () => write(async () => {
    await (await disk()).delete(metadataURL);
    for (const name of await caches.keys()) if (name.startsWith(id + ':pack:') || name === recentName) await caches.delete(name);
    await renderSaved();
    update('Offline downloads removed.');
  });
  renderSaved().catch(() => {});
  registration.then(async () => {
    const response = await fetch(internal('offline-assets/packs.json'), { cache: 'no-store' });
    if (!response.ok) throw Error('Offline downloads are unavailable in this build.');
    manifest = await response.json();
    essentials.textContent = 'Download essentials · ' + size(manifest.packs[0].bytes);
    for (const pack of manifest.packs.slice(1)) {
      choices.add(new Option(pack.name + ' · ' + size(pack.bytes), pack.id));
    }
    toggle();
  }).catch(() => update('Downloads need an internet connection and an offline-capable Chromium browser.'));
})();
