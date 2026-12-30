'use strict';

// Change this key when publishing a new set of app files.
const SHELL_VERSION = '2a6374281bb8e8';
const SCOPE = self.registration.scope;
const SHELL_PREFIX = 'akronikl-shell:' + encodeURIComponent(SCOPE) + ':';
const SHELL = SHELL_PREFIX + SHELL_VERSION;
const AUDIO = 'akronikl-audio-v1';
const files = [
  './', 'index.html', 'app.js', 'playlist-store.js', 'm4b.js', 'app.css', 'studio.css',
  'sound.js', 'headphones.js', 'sleeve.js', 'scenes.js', 'light.js', 'cinema.js', 'cinema.css', 'manifest.webmanifest',
  'dusk.webp', 'fjord.webp', 'cosmos.webp', 'walnut.webp',
  'icon-192.png', 'icon-512.png', 'cover.svg', 'library.json', 'apple-touch-icon.png'
];
const assets = new Map(files.map(file => {
  const url = new URL(file, SCOPE);
  // Use one release URL for the HTML, scripts and styles during installation.
  // The public URLs and stored playlist keys stay unchanged.
  url.searchParams.set('build', SHELL_VERSION);
  return [url.pathname, url.href];
}));
const media = new URL('media/', SCOPE).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const requests = Array.from(assets.values(), url => new Request(url, { cache: 'reload' }));
    await cache.addAll(requests);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const obsolete = (await caches.keys()).filter(key => key.startsWith(SHELL_PREFIX) && key !== SHELL);
    await Promise.all(obsolete.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// A missing cache or a storage failure must still allow regular online playback.
async function cached(name, url) {
  try {
    return await (await caches.open(name)).match(url, { ignoreVary: true });
  } catch {
    return undefined;
  }
}

// Browsers use single byte ranges to probe and seek in downloaded media.
async function play(request) {
  const saved = await cached(AUDIO, request.url);
  if (!saved || saved.status !== 200) return fetch(request);
  const range = request.headers.get('Range');
  const validator = request.headers.get('If-Range');
  const headers = new Headers(saved.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'audio/mpeg');
  if (headers.has('Content-Encoding')) {
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
  }
  const match = range && /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!match || (validator && validator !== headers.get('ETag') && validator !== headers.get('Last-Modified'))) {
    return new Response(saved.body, { headers });
  }
  const content = await saved.blob();
  const size = content.size;
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (first >= size || first > last) {
    headers.set('Content-Range', 'bytes */' + size);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', 'bytes ' + first + '-' + last + '/' + size);
  headers.set('Content-Length', String(last - first + 1));
  return new Response(content.slice(first, last + 1), { status: 206, headers });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  if (request.url.startsWith(media)) {
    // Only the app's explicit download action may populate the audio cache.
    event.respondWith(play(request));
    return;
  }
  const asset = assets.get(new URL(request.url).pathname);
  if (asset) event.respondWith(cached(SHELL, asset).then(hit => hit || fetch(request)));
});
