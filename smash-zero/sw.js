// ============================================================
// 부수기 본능 3D — PWA Service Worker (v2.2)
//  · 앱 셸 프리캐시(누락 파일이 있어도 install 전체를 실패시키지 않는 안전 캐시)
//  · HTML/JS/CSS/매니페스트: 네트워크 우선 → 실패 시 캐시 폴백 (다음 배포 캐시 고착 방지)
//  · 이미지/아이콘/오디오/모델/HDRI 등 정적 에셋: 캐시 우선 + 최초 1회 런타임 캐시
// ============================================================

const CACHE = 'smash-zero-pwa-v22-1';
const CACHE_PREFIX = 'smash-zero-pwa-';
const SCOPE_URL = new URL('./', self.location.href);
const abs = (p) => new URL(p, SCOPE_URL).href;

// 핵심 앱 셸 (index.html · 스타일 · 매니페스트 · 아이콘 · JS 모듈 · 필수 벤더 코어)
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/og-image.png',
  './js/main.js',
  './js/config.js',
  './js/assets.js',
  './js/audio.js',
  './js/destructibles.js',
  './js/effects.js',
  './js/icons.js',
  './js/input.js',
  './js/lights.js',
  './js/physics.js',
  './js/props.js',
  './js/scene.js',
  './js/stages.js',
  './js/textures.js',
  './js/ui.js',
  './js/weapons.js',
  './vendor/three/build/three.module.js',
  './vendor/three/build/three.core.js',
  './vendor/three/examples/jsm/loaders/GLTFLoader.js',
  './vendor/three/examples/jsm/loaders/HDRLoader.js',
  './vendor/three/examples/jsm/postprocessing/EffectComposer.js',
  './vendor/three/examples/jsm/postprocessing/MaskPass.js',
  './vendor/three/examples/jsm/postprocessing/OutputPass.js',
  './vendor/three/examples/jsm/postprocessing/Pass.js',
  './vendor/three/examples/jsm/postprocessing/RenderPass.js',
  './vendor/three/examples/jsm/postprocessing/ShaderPass.js',
  './vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js',
  './vendor/three/examples/jsm/shaders/CopyShader.js',
  './vendor/three/examples/jsm/shaders/FXAAShader.js',
  './vendor/three/examples/jsm/shaders/LuminosityHighPassShader.js',
  './vendor/three/examples/jsm/shaders/OutputShader.js',
  './vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  './vendor/three/examples/jsm/utils/SkeletonUtils.js',
  './vendor/rapier/rapier.mjs',
  './vendor/pinata/three-pinata.es.js',
];

// ---------- install: 안전 프리캐시 ----------
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (rel) => {
      const url = abs(rel);
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res && res.ok) await cache.put(url, res);
      } catch (err) {
        // 파일 하나가 누락·일시 오류여도 install 자체는 성공시켜 게임 실행을 막지 않는다
      }
    }));
    await self.skipWaiting();
  })());
});

// ---------- activate: 구 캐시 정리 + 즉시 제어 ----------
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

// ---------- fetch 전략 ----------
function isCodeRequest(req, url) {
  const dest = req.destination;
  if (req.mode === 'navigate' || dest === 'document') return true;
  if (dest === 'script' || dest === 'style' || dest === 'worker' || dest === 'manifest') return true;
  return /\.(?:html|js|mjs|css|webmanifest)(?:$|\?)/i.test(url.pathname);
}

async function networkFirst(req, isNavigation) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    if (isNavigation) {
      const fb = (await cache.match(abs('./index.html'))) || (await cache.match(abs('./')));
      if (fb) return fb;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    // 오프라인에서 아직 캐시되지 않은 에셋은 그대로 실패 응답
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE_URL.pathname)) return;
  // Range 요청(오디오 스트리밍 등)은 브라우저 기본 처리에 맡긴다
  if (req.headers.has('range')) return;

  if (isCodeRequest(req, url)) {
    const isNav = req.mode === 'navigate' || req.destination === 'document';
    event.respondWith(networkFirst(req, isNav));
  } else {
    event.respondWith(cacheFirst(req));
  }
});
