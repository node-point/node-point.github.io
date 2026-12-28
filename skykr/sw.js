/* SKYKR Service Worker — app shell + 선택적 타일/CDN 런타임 캐시 */
const VERSION = 'skykr-v2.1.0';
const APP_CACHE = `${VERSION}-app`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const TILE_CACHE = `${VERSION}-tiles`;

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './worker.js',
];

const TILE_HOSTS = ['basemaps.cartocdn.com', 'a.basemaps.cartocdn.com', 'b.basemaps.cartocdn.com', 'c.basemaps.cartocdn.com', 'd.basemaps.cartocdn.com', 'tiles.stadiamaps.com'];
const CDN_HOSTS = ['unpkg.com', 'cdn.jsdelivr.net'];
const MAX_TILES = 240;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await Promise.all(APP_SHELL.map(async (url) => {
      try {
        const req = new Request(url, { cache: 'reload' });
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res.clone());
      } catch (e) { /* 개별 파일 실패가 전체 설치를 막지 않도록 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if (key.startsWith('skykr-') && ![APP_CACHE, RUNTIME_CACHE, TILE_CACHE].includes(key)) {
        return caches.delete(key);
      }
      return Promise.resolve();
    }));
    await self.clients.claim();
  })());
});

async function putInCache(cacheName, request, response) {
  if (!response) return;
  if (!(response.ok || response.type === 'opaque')) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch (e) { /* quota / opaque 제한 무시 */ }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    await putInCache(cacheName, request, res);
    return res;
  } catch (e) {
    return Response.error();
  }
}

async function tileStrategy(request) {
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res && (res.ok || res.type === 'opaque')) {
      await putInCache(TILE_CACHE, request, res);
      // 캐시 크기 제한 (오래된 타일 정리)
      try {
        const keys = await cache.keys();
        if (keys.length > MAX_TILES) {
          const removeCount = keys.length - MAX_TILES;
          for (let i = 0; i < removeCount; i++) await cache.delete(keys[i]);
        }
      } catch (e) { /* ignore */ }
    }
    return res;
  } catch (e) {
    return Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request).then(async (res) => {
    if (res && (res.ok || res.type === 'opaque')) {
      try { await cache.put(request, res.clone()); } catch (e) { /* ignore */ }
    }
    return res;
  }).catch(() => null);
  if (hit) return hit;
  const res = await network;
  return res || Response.error();
}

async function networkFirstShell(request, fallbackKey) {
  const cache = await caches.open(APP_CACHE);
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      try { await cache.put(fallbackKey || request, res.clone()); } catch (e) { /* ignore */ }
    }
    return res;
  } catch (e) {
    const hit = await cache.match(fallbackKey || request, { ignoreSearch: true });
    if (hit) return hit;
    const index = await cache.match('./index.html');
    if (index) return index;
    return new Response('오프라인 상태이며 캐시된 앱 셸이 없습니다.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (!/^https?:$/.test(url.protocol)) return;

  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    if (url.pathname.includes('/api/')) return; // API 응답은 캐시하지 않음
    if (request.mode === 'navigate') {
      event.respondWith(networkFirstShell(request, './index.html'));
      return;
    }
    if (APP_SHELL.some((item) => url.pathname.endsWith(item.replace('./', '/')) || url.pathname.endsWith(item.replace('./', '')))) {
      event.respondWith(networkFirstShell(request, request));
      return;
    }
    // 기타 동일 출처 정적 파일
    event.respondWith(networkFirstShell(request, request));
    return;
  }

  const host = url.hostname;
  if (TILE_HOSTS.includes(host)) {
    event.respondWith(tileStrategy(request));
    return;
  }
  if (CDN_HOSTS.includes(host)) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
    return;
  }
  // 그 밖의 외부 요청은 네트워크로만 처리
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
