/* ============================================================
   군산 3D 타임맵 v3 · 1899 — 2026
   - 실제 OSM 건물 27,548채 + Esri 위성영상 + MapLibre GL 3D
   - 땅·바다·간척 레이어: 매립 완료 연도에 맞춰 바다가 걷히고 땅이 드러남
   - 시대별 지도 톤(세피아 → 빈티지 → 선명 → 현대) 동적 보간
   - 완공 연도에 맞춰 빛나는 선으로 뻗는 인프라(철도·하굿둑·방조제·대교)
   - 신축 건물 금빛 하이라이트 + 지면에서 솟아오르는 압출
   - 챕터별 드론 비행 카메라
   - 연도 칩 · ◀▶ 1년 이동 · 재생/고정 배지 (누르면 즉시 고정)
   ============================================================ */
'use strict';

const START_YEAR = 1899;
const END_YEAR = 2026;
const HEIGHT_SCALE = 1.6; // 입체감을 위한 높이 과장 (데이터 안내에 명시)
const SATELLITE_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const linear = (t) => t;

/* ---------------- 시대 챕터 (카메라 · 조명 · 자막) ---------------- */
const CHAPTERS = [
  {
    from: 1899, to: 1945, pace: 165, accent: '#f3b25a',
    label: '개항 · 일제강점기', title: '개항과 근대 항구도시',
    line: '금강 하구 갯벌 위에 항구가 열리고, 격자 골목과 붉은 벽돌 창고가 들어섭니다.',
    cam: { center: [126.7105, 35.9882], zoom: 15.05, pitch: 61, bearing: -28 },
    sky: { 'sky-color': '#2a2230', 'horizon-color': '#8a5f46', 'fog-color': '#5e4436',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#ffe6c4', intensity: 0.5, position: [1.15, 132, 44] },
  },
  {
    from: 1946, to: 1969, pace: 175, accent: '#a8b3c1',
    label: '전후 복구 · 간척', title: '전후 복구와 서부 갯벌 간척',
    line: '전쟁의 자국 위로 벽돌집이 다시 올라가고, 서쪽 갯벌이 농지로 바뀝니다.',
    cam: { center: [126.6905, 35.9770], zoom: 14.55, pitch: 60, bearing: 10 },
    sky: { 'sky-color': '#242c34', 'horizon-color': '#6c7c8c', 'fog-color': '#4e5c6a',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.22 },
    light: { anchor: 'viewport', color: '#e6eef8', intensity: 0.46, position: [1.1, 120, 52] },
  },
  {
    from: 1970, to: 1989, pace: 200, accent: '#f07b3f',
    label: '산업화 · 외항', title: '외항과 산업단지의 시대',
    line: '바다를 막아 외항을 쌓고, 소룡동에 공장이 들어섭니다. 나운동에 첫 아파트가 섭니다.',
    cam: { center: [126.6500, 35.9640], zoom: 13.55, pitch: 58, bearing: -40 },
    sky: { 'sky-color': '#2c211c', 'horizon-color': '#8d5a3c', 'fog-color': '#5f4030',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#ffd9ae', intensity: 0.5, position: [1.2, 126, 48] },
  },
  {
    from: 1990, to: 1999, pace: 290, accent: '#2ec27e',
    label: '택지개발 · 하굿둑', title: '금강 하굿둑과 택지개발',
    line: '금강 하구가 민물호수로 바뀌고, 수송·나운에 새 택지가 열립니다.',
    cam: { center: [126.7230, 35.9680], zoom: 14.05, pitch: 58, bearing: 18 },
    sky: { 'sky-color': '#1e2c28', 'horizon-color': '#547a68', 'fog-color': '#3f5a4e',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.22 },
    light: { anchor: 'viewport', color: '#e8f6ee', intensity: 0.46, position: [1.05, 118, 54] },
  },
  {
    from: 2000, to: 2014, pace: 300, accent: '#3d9bfd',
    label: '새만금 방조제', title: '새만금, 바다를 가두다',
    line: '33.9km 방조제가 닫히며 401㎢ 갯벌이 땅이 됩니다. 세계에서 가장 긴 방조제입니다.',
    cam: { center: [126.5150, 35.9060], zoom: 12.20, pitch: 59, bearing: -38 },
    sky: { 'sky-color': '#1b2a3d', 'horizon-color': '#4d7099', 'fog-color': '#3b5573',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.24 },
    light: { anchor: 'viewport', color: '#dcebff', intensity: 0.48, position: [1.1, 122, 50] },
  },
  {
    from: 2015, to: 2026, pace: 380, accent: '#ff5fa2',
    label: '신도심 · 현대', title: '신도심과 현대 군산',
    line: '수송·미장으로 도시의 무게중심이 옮겨가고, 새만금이 새 무대가 됩니다.',
    cam: { center: [126.6900, 35.9650], zoom: 12.95, pitch: 57, bearing: 16 },
    sky: { 'sky-color': '#2a1d2f', 'horizon-color': '#8a5478', 'fog-color': '#5c4260',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#f6e9f3', intensity: 0.52, position: [1.18, 130, 46] },
  },
];
CHAPTERS.forEach((c, i) => { c.index = i; c.range = `${c.from} – ${c.to}`; });

const FINALE = {
  index: -1, accent: '#ff9ec7', label: '2026 군산 전역', title: '지금, 2026년의 군산',
  line: '갯벌이 땅이 되고, 27,548채가 그린 군산의 시간.',
  cam: { center: [126.7080, 35.9720], zoom: 12.55, pitch: 56, bearing: 22 },
  sky: { 'sky-color': '#221a2c', 'horizon-color': '#7b5478', 'fog-color': '#4e3a52',
         'fog-ground-blend': 0.18, 'horizon-fog-blend': 0.36, 'sky-horizon-blend': 0.48,
         'atmosphere-blend': 0.28 },
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.56, position: [1.15, 128, 48] },
};

/* 시대별 위성 톤 — 1899~1945 세피아/저채도 → 1946~1989 빈티지 → 1990~2009 선명 → 2010~ 현대 */
const TONES = [
  { to: 1945, sat: 0.04, con: 0.20, bmin: 0.02, bmax: 0.62, hue: 26, tint: 0.36 },
  { to: 1989, sat: 0.16, con: 0.10, bmin: 0.01, bmax: 0.82, hue: 9, tint: 0.17 },
  { to: 2009, sat: 0.26, con: 0.05, bmin: 0.00, bmax: 0.94, hue: 2, tint: 0.05 },
  { to: 2026, sat: 0.30, con: 0.03, bmin: 0.00, bmax: 1.00, hue: 0, tint: 0.0 },
];
function toneAt(y) {
  for (const t of TONES) if (y <= t.to) return t;
  return TONES[TONES.length - 1];
}

const ERA_COLOR = ['step', ['get', 'eyear'], '#b9c9da',
  1946, '#c9d5e3', 1970, '#ff9a5c', 1990, '#43d99a', 2000, '#5cb0ff', 2015, '#ff7ab5'];
const ERA_COLOR_SAT = ['step', ['get', 'eyear'], '#aebfd2',
  1946, '#bcc9d8', 1970, '#eda578', 1990, '#86cfa9', 2000, '#8fbae8', 2015, '#e8a3c4'];

/* 매립 레이어 스타일 */
const REC_STYLE = {
  sea:   { color: '#08202f', opacity: 0.94, edge: '#4d9ad0', tex: '#06182a' },
  tidal: { color: '#3b3423', opacity: 0.86, edge: '#b09a62', tex: '#2b2517' },
  lake:  { color: '#12544a', opacity: 0.44, edge: '#3fae97', tex: '#12544a' },
};

/* 물·갯벌 결 — 위성영상에서 뜯어낸 실제 바다·갯벌 조각 타일 */
function imgSrc(name) {
  const emb = window.__EMBEDDED_IMG__;
  return (emb && emb[name]) || name;
}
function loadTex(name, key) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try { if (!map.hasImage(key)) map.addImage(key, img, { pixelRatio: 1 }); }
      catch (e) { console.warn('texture add failed', key, e); }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = imgSrc(name);
  });
}

/* 캔버스 대체 타일 (이미지 로드 실패 시) */
function makeTexture(base, kind) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  const amp = kind === 'tidal' ? 26 : 13;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amp;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const y = Math.random() * S;
    g.strokeStyle = kind === 'tidal'
      ? `rgba(196,176,120,${0.05 + Math.random() * 0.08})`
      : `rgba(126,196,232,${0.05 + Math.random() * 0.09})`;
    g.lineWidth = 0.8 + Math.random() * 1.6;
    g.beginPath();
    g.moveTo(-12, y);
    g.bezierCurveTo(S * 0.3, y - 5 + Math.random() * 10, S * 0.7, y + 5 - Math.random() * 10, S + 12, y);
    g.stroke();
  }
  return g.getImageData(0, 0, S, S);
}

const INFRA_COLOR = ['match', ['get', 'kind'],
  'rail', '#ffcf6b', 'bridge', '#8fd7ff', 'dike', '#9ff3d4',
  'road', '#a7c8ff', 'pier', '#ffd9a0', '#cfe6ff'];

const ZONE_VIEWS = {
  all:      { center: [126.7128, 35.9740], zoom: 12.55, pitch: 54, bearing: -20, label: '군산 전역' },
  oldtown:  { center: [126.7095, 35.9895], zoom: 15.1,  pitch: 58, bearing: -18, label: '원도심·근대역사지구' },
  naun:     { center: [126.6980, 35.9600], zoom: 14.7,  pitch: 58, bearing: -32, label: '나운·은파호수공원' },
  jochon:   { center: [126.7380, 35.9700], zoom: 14.8,  pitch: 58, bearing: 12,  label: '조촌·시청 행정타운' },
  susong:   { center: [126.7245, 35.9620], zoom: 14.9,  pitch: 58, bearing: 24,  label: '수송·미장 신도심' },
  port:     { center: [126.6500, 35.9580], zoom: 12.7,  pitch: 56, bearing: -14, label: '군산항·새만금' },
  reclaim:  { center: [126.5700, 35.9300], zoom: 12.2,  pitch: 58, bearing: -26, label: '매립·간척 지대' },
};

const LANDMARKS = [
  { name: '근대역사지구', lnglat: [126.71196, 35.99084] },
  { name: '군산시청', lnglat: [126.73687, 35.96768] },
  { name: '은파호수공원', lnglat: [126.69673, 35.95024] },
  { name: '군산항·새만금', lnglat: [126.6425, 35.9535] },
];

/* ---------------- 상태 ---------------- */
const state = {
  year: START_YEAR,
  shownYear: START_YEAR,
  playing: false,
  locked: true,          // 고정(자유 탐색) 상태 — 재생 중이 아니면 true
  speed: 1,
  mode: 'sat',
  stats: null,
  byYear: {},
  cum: {},
  buildings: null,
  recFeatures: [],
  recAlpha: {},          // id -> 현재 알파
  infraFeatures: [],
  infraProg: {},         // id -> 0..1 (선이 뻗은 정도)
  chapterIndex: 0,
  phase: 'chapter',
  free: false,
  uiHidden: false,
  autoStarted: false,
  pace: 220,
  animId: null,
  playTimer: null,
  driftTimer: null,
  toneAnim: null,
  recAnim: null,
  infraAnim: null,
  lastInteract: 0,
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------------- 지도 스타일 ---------------- */
function baseStyle() {
  return {
    version: 8,
    name: 'gunsan-timemap-v3',
    sources: {
      sat: {
        type: 'raster',
        tiles: [SATELLITE_TILES],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Esri World Imagery',
      },
      ctx: { type: 'geojson', data: '../data/gunsan_context.geojson' },
      bnd: { type: 'geojson', data: '../data/gunsan_boundary.geojson' },
      ground: {
        type: 'geojson',
        data: { type: 'Feature', properties: {},
          geometry: { type: 'Polygon', coordinates: [[[126.30, 35.72], [127.10, 35.72], [127.10, 36.22], [126.30, 36.22], [126.30, 35.72]]] } },
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#04070b' } },
      {
        id: 'sat', type: 'raster', source: 'sat', minzoom: 0, maxzoom: 20,
        paint: {
          'raster-opacity': 1, 'raster-fade-duration': 220,
          'raster-brightness-min': 0.02, 'raster-saturation': 0.12, 'raster-contrast': 0.07,
          'raster-hue-rotate': 0, 'raster-brightness-max': 0.9,
        },
      },
      // 시대 색조(세피아) — 위성 위에 얇게 깔리는 색
      {
        id: 'tone-tint', type: 'fill', source: 'ground',
        paint: { 'fill-color': '#c08a4a', 'fill-opacity': 0.28 },
      },
      {
        id: 'ground', type: 'fill', source: 'ground',
        paint: { 'fill-color': '#0b141c', 'fill-opacity': 1 },
      },
      {
        id: 'boundary-fill', type: 'fill', source: 'bnd',
        paint: { 'fill-color': '#0d1924', 'fill-opacity': 1 },
      },
      {
        id: 'water', type: 'fill', source: 'ctx',
        filter: ['==', ['get', 'layer'], 'water'],
        paint: { 'fill-color': '#103b5e', 'fill-opacity': 0.96 },
      },
      {
        id: 'park', type: 'fill', source: 'ctx',
        filter: ['==', ['get', 'layer'], 'park'],
        paint: { 'fill-color': '#143a27', 'fill-opacity': 0.85 },
      },
      {
        id: 'road-minor', type: 'line', source: 'ctx',
        filter: ['all', ['==', ['get', 'layer'], 'road'], ['==', ['get', 'cls'], 'minor']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#38506a', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.45, 16, 2.6] },
      },
      {
        id: 'road-major', type: 'line', source: 'ctx',
        filter: ['all', ['==', ['get', 'layer'], 'road'], ['==', ['get', 'cls'], 'major']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#9db2c6', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.9, 16, 4.4] },
      },
      {
        id: 'rail', type: 'line', source: 'ctx',
        filter: ['==', ['get', 'layer'], 'rail'],
        paint: { 'line-color': '#647a90', 'line-width': 1, 'line-dasharray': [4, 3] },
      },
      {
        id: 'boundary-glow', type: 'line', source: 'bnd',
        paint: { 'line-color': 'rgba(86,178,255,.30)', 'line-width': 7, 'line-blur': 8, 'line-opacity': 0.9 },
      },
      {
        id: 'boundary-line', type: 'line', source: 'bnd',
        paint: { 'line-color': 'rgba(140,214,255,.62)', 'line-width': 1.4, 'line-dasharray': [3, 2.4] },
      },
    ],
    sky: CHAPTERS[0].sky,
    light: CHAPTERS[0].light,
    transition: { duration: 300, delay: 0 },
  };
}

const map = new maplibregl.Map({
  container: 'map',
  style: baseStyle(),
  center: [126.7134, 35.9778],
  zoom: 12.9,
  pitch: 40,
  bearing: -12,
  maxPitch: 78,
  minZoom: 9.2,
  maxZoom: 19,
  attributionControl: false,
  antialias: true,
  maxTileCacheSize: 50,
  refreshExpiredTiles: false,
});

map.addControl(new maplibregl.AttributionControl({
  compact: true,
  customAttribution:
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Esri World Imagery',
}), 'bottom-right');

/* 거점 라벨 (가까이 볼 때만) */
const landmarkEls = [];
for (const lm of LANDMARKS) {
  const el = document.createElement('div');
  el.className = 'landmark';
  el.textContent = lm.name;
  el.style.display = 'none';
  new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(lm.lnglat).addTo(map);
  landmarkEls.push(el);
}
/* 인프라 이름표 — 완공 연도가 지나면 나타난다 */
const infraEls = [];
function buildInfraLabels() {
  for (const f of state.infraFeatures) {
    const c = f.geometry.coordinates;
    const mid = c[Math.floor(c.length / 2)];
    const el = document.createElement('div');
    el.className = 'infra-label';
    el.innerHTML = `<b>${escapeHtml(f.properties.name)}</b><i>${f.properties.year}</i>`;
    el.style.display = 'none';
    new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(mid).addTo(map);
    infraEls.push({ el, year: f.properties.year });
  }
}
function syncLabels() {
  const z = map.getZoom();
  for (const el of landmarkEls) el.style.display = z >= 13.3 ? '' : 'none';
  for (const it of infraEls) {
    it.el.style.display = (z >= 11.2 && state.year >= it.year) ? '' : 'none';
  }
}

/* ---------------- 데이터 로드 ---------------- */
async function loadJSONWithProgress(url, onProgress) {
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`${url} ${resp.status}`);
  const total = Number(resp.headers.get('content-length') || 0);
  if (!resp.body || !total) {
    const txt = await resp.text();
    onProgress?.(1);
    return JSON.parse(txt);
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(received / total);
  }
  const buf = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  return JSON.parse(new TextDecoder('utf-8').decode(buf));
}

function cumulative(y) { return state.cum[y] || 0; }

function chapterAt(y) {
  for (const c of CHAPTERS) if (y >= c.from && y <= c.to) return c;
  return CHAPTERS[CHAPTERS.length - 1];
}

/* ---------------- 카메라 · 분위기 ---------------- */
function applyMood(ch) {
  try { if (typeof map.setSky === 'function') map.setSky(ch.sky); } catch (e) { /* 구버전 무시 */ }
  try { if (typeof map.setLight === 'function') map.setLight(ch.light); } catch (e) { /* 버전차 무시 */ }
  document.documentElement.style.setProperty('--era', ch.accent);
}

function scheduleDrift(after) {
  clearTimeout(state.driftTimer);
  state.driftTimer = setTimeout(drift, after);
}

function drift() {
  state.driftTimer = null;
  if (!state.playing || state.free || state.phase === 'finale') return;
  const b = map.getBearing();
  map.easeTo({ bearing: b + 6, duration: 7000, easing: linear, essential: true });
  state.driftTimer = setTimeout(drift, 7000);
}

function flyToCam(cam, duration) {
  map.stop();
  map.flyTo({
    center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing,
    duration, curve: 1.38, easing: easeInOutCubic, essential: true,
  });
}

/* 드론 비행 — 접근 뒤 살짝 돌며 자리 잡는다 */
function droneTo(cam, duration) {
  if (!state.playing) { flyToCam(cam, duration); return; }
  map.stop();
  map.flyTo({
    center: cam.center, zoom: cam.zoom + 0.12, pitch: Math.max(20, cam.pitch - 6),
    bearing: cam.bearing - 16, duration, curve: 1.42, easing: easeInOutCubic, essential: true,
  });
  clearTimeout(state._droneTimer);
  state._droneTimer = setTimeout(() => {
    if (!state.playing || state.free) return;
    map.easeTo({
      zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing + 4,
      duration: Math.max(1600, duration * 0.7), easing: easeInOutCubic, essential: true,
    });
    scheduleDrift(duration + 800);
  }, duration * 0.85);
}

function enterChapter(i, opts = {}) {
  const ch = CHAPTERS[i];
  if (!ch) return;
  state.chapterIndex = i;
  state.phase = 'chapter';
  applyMood(ch);
  clearTimeout(state.driftTimer);
  const duration = opts.duration ?? 2600;
  if (opts.instant || duration === 0) {
    map.jumpTo({ center: ch.cam.center, zoom: ch.cam.zoom, pitch: ch.cam.pitch, bearing: ch.cam.bearing });
  } else if (state.playing && !opts.plain) {
    droneTo(ch.cam, duration);
  } else {
    flyToCam(ch.cam, duration);
  }
  updateHud(state.year);
}

function flyToFinale(instant = false) {
  state.phase = 'finale';
  clearTimeout(state.driftTimer);
  applyMood(FINALE);
  if (instant) {
    map.jumpTo({ center: FINALE.cam.center, zoom: FINALE.cam.zoom, pitch: FINALE.cam.pitch, bearing: FINALE.cam.bearing });
  } else {
    droneTo(FINALE.cam, 4200);
  }
  updateHud(state.year);
}

/* ---------------- HUD ---------------- */
let lastHudChapter = -2;
function updateHud(y) {
  const finale = state.phase === 'finale';
  const ch = finale ? FINALE : chapterAt(y);
  $('#hudChapter').textContent = finale
    ? 'FINALE · 2026 군산 전역'
    : `CHAPTER ${String(ch.index + 1).padStart(2, '0')} · ${ch.label}`;
  $('#hudTitle').textContent = ch.title;
  $('#hudLine').textContent = ch.line;
  $('#hudYear').textContent = String(y);
  $('#hudCount').textContent = fmt(cumulative(y));
  const d = state.byYear[y] || 0;
  $('#hudDelta').textContent = d > 0 ? `+${fmt(d)}` : '';
  document.documentElement.style.setProperty('--era', ch.accent);

  // 이 해에 바뀐 땅 — 매립 완료/시작 안내
  const hits = state.recFeatures.filter((f) => f.properties.year === y);
  const recEl = $('#hudRec');
  if (hits.length) {
    const first = hits[0].properties;
    recEl.hidden = false;
    recEl.textContent = `${first.mode === 'reveal' ? '물이 바뀜' : '바다가 땅으로'} · ${first.name}`;
  } else {
    recEl.hidden = true;
  }

  const key = finale ? 99 : ch.index;
  if (key !== lastHudChapter) {
    lastHudChapter = key;
    $('#srStatus').textContent = finale
      ? 'FINALE. 2026 군산 전역. 지금, 2026년의 군산.'
      : `CHAPTER ${ch.index + 1}. ${ch.label}. ${ch.title}`;
  }
}

/* ---------------- 위성 톤 (시대별 보간) ---------------- */
function setTone(y, opts = {}) {
  if (!map.getLayer('sat')) return;
  const target = toneAt(y);
  cancelAnimationFrame(state.toneAnim);
  const cur = state.tone || { sat: 0.12, con: 0.07, bmin: 0.02, bmax: 0.9, hue: 0, tint: 0.28 };
  if (opts.instant) { applyTone(target); return; }
  const t0 = performance.now();
  const dur = 620;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = easeInOutCubic(p);
    applyTone(lerpTone(cur, target, e));
    if (p < 1) state.toneAnim = requestAnimationFrame(tick);
    else state.tone = target;
  };
  state.toneAnim = requestAnimationFrame(tick);
}
function lerpTone(a, b, t) {
  const o = {};
  for (const k of ['sat', 'con', 'bmin', 'bmax', 'hue', 'tint']) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}
function applyTone(t) {
  state.tone = t;
  if (!map.getLayer('sat')) return;
  map.setPaintProperty('sat', 'raster-saturation', clamp(t.sat, 0, 0.5));
  map.setPaintProperty('sat', 'raster-contrast', t.con);
  map.setPaintProperty('sat', 'raster-brightness-min', t.bmin);
  map.setPaintProperty('sat', 'raster-brightness-max', t.bmax);
  map.setPaintProperty('sat', 'raster-hue-rotate', t.hue);
  if (map.getLayer('tone-tint')) {
    const dim = state.mode === 'dark' ? 0.35 : 1;
    map.setPaintProperty('tone-tint', 'fill-opacity', t.tint * dim);
  }
}

/* ---------------- 매립 레이어 알파 ---------------- */
function targetAlpha(f, y) {
  const p = f.properties;
  if (p.mode === 'reveal') return y >= p.year ? 1 : 0;
  return y < p.year ? 1 : 0;
}

function applyRec(y, opts = {}) {
  const src = map.getSource('rec');
  if (!src) return;
  const from = {};
  const to = {};
  for (const f of state.recFeatures) {
    const id = f.properties.id;
    from[id] = state.recAlpha[id] ?? targetAlpha(f, state.year);
    to[id] = targetAlpha(f, y);
  }
  cancelAnimationFrame(state.recAnim);
  if (opts.instant) {
    for (const id in to) { state.recAlpha[id] = to[id]; setRecState(id, to[id]); }
    return;
  }
  const t0 = performance.now();
  const dur = 1200;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = easeInOutCubic(p);
    for (const id in to) {
      const a = from[id] + (to[id] - from[id]) * e;
      state.recAlpha[id] = a;
      setRecState(id, a);
    }
    if (p < 1) state.recAnim = requestAnimationFrame(tick);
  };
  state.recAnim = requestAnimationFrame(tick);
}
function setRecState(id, a) {
  try { map.setFeatureState({ source: 'rec', id }, { a }); } catch (e) { /* 소스 준비 전 무시 */ }
}

/* 물결 — 재생 중일 때만 아주 느리게 흔들린다 */
let shimmerTimer = null;
function startShimmer() {
  if (shimmerTimer) return;
  let t = 0;
  shimmerTimer = setInterval(() => {
    if (!map.getLayer('rec-edge')) return;
    t += 0.22;
    const o = 0.42 + Math.sin(t) * 0.16;
    try { map.setPaintProperty('rec-edge', 'line-opacity', ['*', ['coalesce', ['feature-state', 'a'], 1], o]); } catch (e) { /* 무시 */ }
  }, 180);
}
function stopShimmer() {
  if (shimmerTimer) { clearInterval(shimmerTimer); shimmerTimer = null; }
}

/* ---------------- 인프라 라인 (완공 연도에 뻗어 나옴) ---------------- */
function sliceLine(coords, frac) {
  if (frac >= 1) return coords;
  if (frac <= 0) return [];
  const n = coords.length - 1;
  const pos = frac * n;
  const i = Math.floor(pos);
  const t = pos - i;
  const out = coords.slice(0, i + 1);
  if (i < n) {
    const a = coords[i], b = coords[i + 1];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}
function renderInfra() {
  const src = map.getSource('infra');
  if (!src) return;
  const feats = [];
  for (const f of state.infraFeatures) {
    const p = f.properties;
    const prog = state.infraProg[p.id] ?? (state.year >= p.year ? 1 : 0);
    if (prog <= 0.001) continue;
    const coords = sliceLine(f.geometry.coordinates, prog);
    if (coords.length < 2) continue;
    feats.push({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: coords } });
  }
  src.setData({ type: 'FeatureCollection', features: feats });
}
function applyInfra(y, opts = {}) {
  if (!map.getSource('infra')) return;
  const from = {};
  const to = {};
  for (const f of state.infraFeatures) {
    const p = f.properties;
    from[p.id] = state.infraProg[p.id] ?? (state.year >= p.year ? 1 : 0);
    to[p.id] = y >= p.year ? 1 : 0;
  }
  cancelAnimationFrame(state.infraAnim);
  if (opts.instant) {
    for (const id in to) state.infraProg[id] = to[id];
    renderInfra();
    return;
  }
  const growing = Object.keys(to).some((id) => from[id] < to[id] - 0.01);
  const dur = growing ? 1500 : 500;
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = easeInOutCubic(p);
    for (const id in to) state.infraProg[id] = from[id] + (to[id] - from[id]) * e;
    renderInfra();
    if (p < 1) state.infraAnim = requestAnimationFrame(tick);
    else if (growing) pulseInfra();
  };
  state.infraAnim = requestAnimationFrame(tick);
}
function pulseInfra() {
  if (!map.getLayer('infra-glow')) return;
  const t0 = performance.now();
  const dur = 1400;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const o = 0.42 + (1 - p) * 0.5;
    try { map.setPaintProperty('infra-glow', 'line-opacity', o); } catch (e) { return; }
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------------- 연도 반영 ---------------- */
function goldExpr(y) {  // (호환용)
  const lo = y - 2;
  return ['case',
    ['all', ['>=', ['get', 'eyear'], lo], ['<=', ['get', 'eyear'], y]], '#ffe6a3',
    state.mode === 'sat' ? ERA_COLOR_SAT : ERA_COLOR,
  ];
}

function freshFilter(lo, hi) {
  return ['all', ['>=', ['get', 'eyear'], lo], ['<=', ['get', 'eyear'], hi]];
}

function setYearFilters(y) {
  cancelAnimationFrame(state.animId);
  if (!map.getLayer('bld-old')) return;
  map.setFilter('bld-old', ['<', ['get', 'eyear'], y - 2]);
  if (map.getLayer('bld-fresh')) map.setFilter('bld-fresh', freshFilter(y - 2, y));
  map.setFilter('bld-new', ['==', ['get', 'eyear'], -1]);
  map.setPaintProperty('bld-new', 'fill-extrusion-height', ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]]);
  map.setPaintProperty('bld-old', 'fill-extrusion-color', state.mode === 'sat' ? ERA_COLOR_SAT : ERA_COLOR);
}

function animateRise(prev, y) {
  if (!map.getLayer('bld-new')) { setYearFilters(y); return; }
  const lo = prev + 1;
  cancelAnimationFrame(state.animId);
  map.setFilter('bld-old', ['<', ['get', 'eyear'], prev - 2]);
  if (map.getLayer('bld-fresh')) map.setFilter('bld-fresh', freshFilter(prev - 2, prev));
  map.setFilter('bld-new', ['all', ['>=', ['get', 'eyear'], lo], ['<=', ['get', 'eyear'], y]]);

  const dur = clamp(state.pace * 0.92, 170, 420);
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    map.setPaintProperty('bld-new', 'fill-extrusion-height',
      ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE * Math.max(0.001, e)]]);
    if (p < 1) {
      state.animId = requestAnimationFrame(tick);
    } else {
      map.setFilter('bld-old', ['<', ['get', 'eyear'], y - 2]);
      if (map.getLayer('bld-fresh')) map.setFilter('bld-fresh', freshFilter(y - 2, y));
      map.setFilter('bld-new', ['==', ['get', 'eyear'], -1]);
      map.setPaintProperty('bld-new', 'fill-extrusion-height',
        ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]]);
      map.setPaintProperty('bld-old', 'fill-extrusion-color', state.mode === 'sat' ? ERA_COLOR_SAT : ERA_COLOR);
    }
  };
  state.animId = requestAnimationFrame(tick);
}

function applyYear(year, opts = {}) {
  const y = clamp(Math.round(year), START_YEAR, END_YEAR);
  const prev = state.year;
  state.year = y;
  state.shownYear = y;

  const slider = $('#yearRange');
  if (slider && slider.value !== String(y)) slider.value = String(y);
  updateHud(y);
  syncChips(y);

  const animate = opts.animate !== false && y > prev && y - prev <= 3;
  if (animate) animateRise(prev, y);
  else setYearFilters(y);

  setTone(y, { instant: opts.instant });
  applyRec(y, { instant: opts.instant });
  applyInfra(y, { instant: opts.instant });
  syncLabels();
}

/* ---------------- 연도 칩 · 배지 ---------------- */
const CHIP_YEARS = [1899, 1930, 1979, 1995, 2010, 2026];
function syncChips(y) {
  for (const b of $$('.chip')) {
    const cy = Number(b.dataset.year);
    const on = cy === y;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  }
}
function setBadge() {
  const el = $('#stateBadge');
  if (!el) return;
  el.classList.toggle('is-playing', state.playing);
  el.querySelector('span').textContent = state.playing ? '재생 중' : '고정';
}

/* ---------------- 재생 ---------------- */
function setPlayBtn() {
  const btn = $('#btn-play');
  btn.classList.toggle('is-playing', state.playing);
  btn.setAttribute('aria-pressed', String(state.playing));
  btn.setAttribute('aria-label', state.playing ? '시네마틱 일시정지' : '시네마틱 재생');
  setBadge();
}

let playGen = 0;

function startPlay(opts = {}) {
  playGen += 1;
  const gen = playGen;
  state.playGen = gen;
  if (state.year >= END_YEAR) {
    state.phase = 'chapter';
    applyYear(START_YEAR, { animate: false, instant: true });
  }
  state.free = false;
  state.playing = true;
  state.locked = false;
  setPlayBtn();
  startShimmer();
  if (state.phase !== 'finale') enterChapter(chapterAt(state.year).index, { duration: opts.duration ?? 2600 });
  clearTimeout(state.playTimer);
  state.playTimer = setTimeout(() => stepPlay(gen), 460);
}

function stepPlay(gen) {
  if (!state.playing || gen !== playGen) return;
  if (state.year >= END_YEAR) { finishPlay(); return; }

  const next = state.year + 1;
  const ch = chapterAt(next);
  state.pace = ch.pace;

  if (next === END_YEAR) {
    applyYear(next, { animate: true });
    flyToFinale(false);
    state.playTimer = setTimeout(() => {
      if (!state.playing || gen !== playGen) return;
      stopPlay();
      toast('127년 재생 완료 · ↺ 또는 칩으로 다시 보기', 3400);
    }, 3800);
    return;
  }

  if (!state.free && ch.index !== state.chapterIndex) enterChapter(ch.index);
  applyYear(next, { animate: true });
  state.playTimer = setTimeout(() => stepPlay(gen), ch.pace / state.speed);
}

function stopPlay() {
  playGen += 1;
  state.playing = false;
  state.locked = true;
  clearTimeout(state.playTimer);
  clearTimeout(state.driftTimer);
  clearTimeout(state._droneTimer);
  stopShimmer();
  setPlayBtn();
}

function finishPlay() {
  stopPlay();
  if (state.phase !== 'finale') flyToFinale(false);
}

function restartPlay() {
  stopPlay();
  state.free = false;
  state.phase = 'chapter';
  state.year = START_YEAR;
  state.chapterIndex = -1;
  applyYear(START_YEAR, { animate: false, instant: true });
  state.chapterIndex = chapterAt(START_YEAR).index;
  applyMood(CHAPTERS[0]);
  startPlay({ duration: 3000 });
}

/* ---------------- 1년 이동 · 고정 ---------------- */
function freeze(reason, opts = {}) {
  const now = performance.now();
  const wasPlaying = state.playing;
  if (state.free && !wasPlaying) {
    if (reason && now - state.lastInteract > 2600) {
      state.lastInteract = now;
      toast('고정 모드 · 확대·회전·건물 클릭 자유', 1800);
    }
    return;
  }
  state.lastInteract = now;
  state.free = true;
  if (wasPlaying) {
    stopPlay();
    toast(reason ? `${reason} · ${state.year}년에 고정` : '고정 모드', 2200);
  } else {
    stopPlay();
    if (reason) toast(`고정 · ${state.year}년`, 1400);
  }
}

function stepYear(delta) {
  freeze('연도 이동');
  state.phase = 'chapter';
  applyYear(state.year + delta, { animate: delta > 0 });
}

/* ---------------- 자유 탐색 양보 ---------------- */
function isUserEvent(e) {
  return !!(e && (e.originalEvent || e.type === 'wheel'));
}
map.on('dragstart', (e) => { if (isUserEvent(e)) freeze('지도 조작'); });
map.on('wheel', () => freeze('지도 조작'));
map.on('touchstart', (e) => { if (!e.originalEvent) return; });
map.on('zoomstart', (e) => { if (isUserEvent(e)) freeze('확대·축소'); });
map.on('rotatestart', (e) => { if (isUserEvent(e)) freeze('회전'); });
map.on('pitchstart', (e) => { if (isUserEvent(e)) freeze('기울기 변경'); });
map.on('click', () => { if (state.playing) freeze('건물 탐색'); });
map.on('zoom', syncLabels);

/* ---------------- 보기 전환 (위성 ↔ 다크) ---------------- */
let rasterFade = null;
function fadeRaster(to) {
  if (!map.getLayer('sat')) return;
  cancelAnimationFrame(rasterFade);
  if (to > 0) map.setLayoutProperty('sat', 'visibility', 'visible');
  const cur = map.getPaintProperty('sat', 'raster-opacity');
  const from = clamp(typeof cur === 'number' ? cur : (to > 0 ? 0 : 1), 0, 1);
  if (Math.abs(to - from) < 0.005) {
    map.setPaintProperty('sat', 'raster-opacity', to);
    if (to === 0) map.setLayoutProperty('sat', 'visibility', 'none');
    return;
  }
  const t0 = performance.now();
  const dur = 340;
  const tick = (t) => {
    const p = clamp((t - t0) / dur, 0, 1);
    map.setPaintProperty('sat', 'raster-opacity', clamp(from + (to - from) * p, 0, 1));
    if (p < 1) rasterFade = requestAnimationFrame(tick);
    else {
      map.setPaintProperty('sat', 'raster-opacity', to);
      if (to === 0) map.setLayoutProperty('sat', 'visibility', 'none');
    }
  };
  rasterFade = requestAnimationFrame(tick);
}

function setMode(mode, opts = {}) {
  if (!map.getLayer('sat') || !map.getLayer('bld-old')) { state.mode = mode; return; }
  state.mode = mode;
  const sat = mode === 'sat';
  const vectors = ['ground', 'boundary-fill', 'water', 'park', 'road-minor', 'road-major', 'rail', 'boundary-glow'];
  for (const id of vectors) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', sat ? 'none' : 'visible');
  if (map.getLayer('boundary-line')) {
    map.setPaintProperty('boundary-line', 'line-color',
      sat ? 'rgba(190,230,255,.26)' : 'rgba(120,205,255,.5)');
  }
  const colorExpr = sat ? ERA_COLOR_SAT : ERA_COLOR;
  const opExpr = sat
    ? ['interpolate', ['linear'], ['zoom'], 11, 0.34, 13, 0.62, 14.5, 0.9, 16, 0.94]
    : ['interpolate', ['linear'], ['zoom'], 11, 0.62, 13, 0.82, 15, 0.97];
  for (const id of ['bld-old', 'bld-new']) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'fill-extrusion-color', id === 'bld-new' ? '#ffe6a3' : colorExpr);
    map.setPaintProperty(id, 'fill-extrusion-opacity', opExpr);
  }
  if (map.getLayer('bld-fresh')) {
    map.setPaintProperty('bld-fresh', 'fill-extrusion-opacity', sat ? 0.98 : 0.9);
  }
  // 매립 레이어는 다크 뷰에서 더 불투명하게
  if (map.getLayer('rec-tidal')) {
    map.setPaintProperty('rec-tidal', 'fill-opacity',
      ['*', ['coalesce', ['feature-state', 'a'], 1], sat ? 0.88 : 0.95]);
    map.setPaintProperty('rec-sea', 'fill-opacity',
      ['*', ['coalesce', ['feature-state', 'a'], 1], sat ? 0.90 : 0.96]);
  }
  if (sat) fadeRaster(1); else fadeRaster(0);
  applyTone(state.tone || toneAt(state.year));
  $('#view-sat').classList.toggle('is-on', sat);
  $('#view-dark').classList.toggle('is-on', !sat);
  $('#view-sat').setAttribute('aria-pressed', String(sat));
  $('#view-dark').setAttribute('aria-pressed', String(!sat));
  if (!opts.silent) closePopups();
}

function closePopups() {
  $$('.maplibregl-popup').forEach((el) => el.remove());
}

/* ---------------- 팝업 ---------------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function showBuildingPopup(e) {
  const f = e.features && e.features[0];
  if (!f) return;
  const p = f.properties;
  const lvSrc = p.lv_src === 'osm' ? 'OSM 태그' : '추정';
  const hSrc = p.h_src === 'osm' ? 'OSM 태그' : '추정';
  const ySrc = p.year_src === 'osm_start_date' ? 'OSM 준공태그' : '권역 시기 기반 추정';
  const era = chapterAt(p.year);
  const name = p.name && String(p.name).trim() ? p.name : '이름 미등록 건물';
  const useTxt = p.use || '일반 건축물';
  const eyear = p.eyear ?? p.year;
  const isNew = eyear <= state.year && eyear >= state.year - 2;
  const landNote = (p.land_year && p.land_year > p.year)
    ? `<dt>땅</dt><dd>${p.land_year}년 매립 <span>(그 전에는 바다·갯벌)</span></dd>` : '';

  const html = `
    <div class="pop-era" style="background:${era.accent}">${escapeHtml(era.label)}</div>
    <h3 class="pop-name">${escapeHtml(name)}</h3>
    <p class="pop-zone">${escapeHtml(p.zone_name || '')}</p>
    <dl class="pop-grid">
      <dt>용도</dt><dd>${escapeHtml(useTxt)}</dd>
      <dt>높이</dt><dd>${p.h_src === 'osm' ? '' : '약 '}${p.h} m <span>(${hSrc})</span></dd>
      <dt>층수</dt><dd>${p.lv_src === 'osm' ? '' : '약 '}${p.lv}층 <span>(${lvSrc})</span></dd>
      <dt>연도</dt><dd>${p.year}년 <span>(${ySrc})</span></dd>
      ${landNote}
      <dt>바닥면적</dt><dd>약 ${fmt(p.area)} ㎡</dd>
    </dl>
    ${isNew ? `<span class="pop-badge pop-badge--new">지금 보는 ${state.year}년 기준 신축(2년 이내) 건물입니다.</span>` : ''}
    ${p.year_src !== 'osm_start_date'
      ? '<span class="pop-badge">준공연도는 공개데이터에 없어 권역 개발시기로 추정한 값입니다. 높이는 화면에서 1.6배 과장했습니다.</span>'
      : '<span class="pop-badge">높이는 화면에서 1.6배 과장했습니다.</span>'}
  `;
  new maplibregl.Popup({ closeButton: true, maxWidth: '268px', offset: 12 })
    .setLngLat(e.lngLat).setHTML(html).addTo(map);
}

/* ---------------- 범례 ---------------- */
function buildLegend() {
  const ul = $('.legend-list');
  ul.innerHTML = '';
  for (const c of CHAPTERS) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="sw" style="background:${c.accent}"></span>
      <span>${c.label}<b class="rg">${c.range}</b></span>`;
    ul.appendChild(li);
  }
  const extra = document.createElement('li');
  extra.className = 'legend-sea';
  extra.innerHTML = '<span class="sw sw--sea"></span><span>옛 바다·갯벌<em>매립 전 화면을 덮는 물</em></span>';
  ul.appendChild(extra);
}

/* ---------------- 토스트 ---------------- */
let toastTimer = null;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.hidden = false;
  el.textContent = msg;
  requestAnimationFrame(() => el.classList.add('is-on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-on');
    setTimeout(() => { el.hidden = true; }, 320);
  }, ms);
}

/* ---------------- UI 이벤트 ---------------- */
$('#btn-play').addEventListener('click', () => {
  if (state.playing) { stopPlay(); toast('일시정지 · 고정 모드', 1600); }
  else startPlay();
});

$('#btn-restart').addEventListener('click', restartPlay);
$('#btn-prev').addEventListener('click', () => stepYear(-1));
$('#btn-next').addEventListener('click', () => stepYear(1));

$('#btn-speed').addEventListener('click', () => {
  const cycle = [1, 2, 4];
  state.speed = cycle[(cycle.indexOf(state.speed) + 1) % cycle.length];
  $('#btn-speed').textContent = `${state.speed}×`;
  $('#btn-speed').setAttribute('aria-label', `재생 속도 ${state.speed}배`);
  if (state.playing) {
    const gen = playGen;
    clearTimeout(state.playTimer);
    state.playTimer = setTimeout(() => stepPlay(gen), 60);
  }
});

$('#chips').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.chip');
  if (!btn) return;
  const y = Number(btn.dataset.year);
  freeze('연도 칩');
  state.phase = 'chapter';
  if (y >= END_YEAR) {
    applyYear(END_YEAR, { instant: false });
    flyToFinale(false);
  } else {
    applyYear(y, { instant: false });
    enterChapter(chapterAt(y).index, { duration: 2200, plain: true });
  }
  toast(`${y}년 · 고정`, 1500);
});

$('#yearRange').addEventListener('input', (ev) => {
  freeze('연도 이동');
  state.phase = 'chapter';
  applyYear(Number(ev.target.value), { animate: true });
});

$('#view-sat').addEventListener('click', () => setMode('sat'));
$('#view-dark').addEventListener('click', () => setMode('dark'));

$('#zoneSelect').addEventListener('change', (ev) => {
  const z = ev.target.value;
  const v = ZONE_VIEWS[z];
  if (!v) return;
  freeze('권역 이동');
  state.phase = 'chapter';
  clearTimeout(state.driftTimer);
  map.stop();
  map.flyTo({
    center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing,
    duration: 2000, curve: 1.35, easing: easeInOutCubic, essential: true,
  });
  toast(`${v.label}으로 이동`, 1600);
});

$('#btn-legend').addEventListener('click', () => {
  const pop = $('#legendPop');
  const open = pop.hasAttribute('hidden');
  pop.toggleAttribute('hidden', !open);
  $('#btn-legend').setAttribute('aria-expanded', String(open));
});
$('#legend-close').addEventListener('click', () => {
  $('#legendPop').hidden = true;
  $('#btn-legend').setAttribute('aria-expanded', 'false');
});

function setUiHidden(hidden) {
  state.uiHidden = hidden;
  document.body.classList.toggle('ui-hidden', hidden);
  $('#btn-hide').setAttribute('aria-pressed', String(hidden));
  $('#btn-show').hidden = !hidden;
  if (hidden) {
    $('#legendPop').hidden = true;
    $('#btn-legend').setAttribute('aria-expanded', 'false');
  }
}
$('#btn-hide').addEventListener('click', () => setUiHidden(true));
$('#btn-show').addEventListener('click', () => setUiHidden(false));

function openModal(open) {
  $('#infoModal').hidden = !open;
  if (open) stopPlay();
}
$('#btn-info').addEventListener('click', () => openModal(true));
$('#infoModal').addEventListener('click', (e) => {
  if (e.target.dataset.close) openModal(false);
});

document.addEventListener('click', (e) => {
  const pop = $('#legendPop');
  if (pop.hasAttribute('hidden')) return;
  if (e.target.closest('#legendPop') || e.target.closest('#btn-legend')) return;
  pop.hidden = true;
  $('#btn-legend').setAttribute('aria-expanded', 'false');
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'select' || tag === 'input' || tag === 'textarea') {
    if (e.key === 'Escape') e.target.blur();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  }
  if (e.key === 'Escape') {
    openModal(false);
    $('#legendPop').hidden = true;
    $('#btn-legend').setAttribute('aria-expanded', 'false');
    return;
  }
  if (e.key === 'ArrowRight') { e.preventDefault(); stepYear(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepYear(-1); }
  else if (e.key === ' ') {
    e.preventDefault();
    if (state.playing) stopPlay(); else startPlay();
  } else if (e.key === 'r' || e.key === 'R') {
    restartPlay();
  } else if (e.key === 's' || e.key === 'S') {
    setMode('sat');
  } else if (e.key === 'd' || e.key === 'D') {
    setMode('dark');
  } else if (e.key === 'h' || e.key === 'H') {
    setUiHidden(!state.uiHidden);
  }
});

/* ---------------- 부트 ---------------- */
async function boot() {
  try {
    state.stats = await (await fetch('../data/stats.json', { cache: 'no-store' })).json();
    state.byYear = state.stats.by_year || {};
    let acc = 0;
    for (let y = START_YEAR; y <= END_YEAR; y++) {
      acc += state.byYear[y] || 0;
      state.cum[y] = acc;
    }
    $('#mCount').textContent = fmt(state.stats.total);
    $('#mLv').textContent = fmt(state.stats.levels_from_osm);
    $('#mYear').textContent = fmt((state.stats.year_src || {}).osm_start_date || 0);
  } catch (e) {
    console.warn('stats load failed', e);
    state.stats = { total: 0 };
  }

  // 매립·인프라 레이어 (실패해도 지도는 뜨게)
  let rec = { features: [] };
  let infra = { features: [] };
  try { rec = await (await fetch('../data/gunsan_reclamation.geojson', { cache: 'no-store' })).json(); } catch (e) { console.warn('reclamation load failed', e); }
  try { infra = await (await fetch('../data/gunsan_infra.geojson', { cache: 'no-store' })).json(); } catch (e) { console.warn('infra load failed', e); }
  state.recFeatures = rec.features || [];
  state.infraFeatures = infra.features || [];
  for (const f of state.recFeatures) state.recAlpha[f.properties.id] = 1;
  for (const f of state.infraFeatures) state.infraProg[f.properties.id] = 0;

  let geojson;
  try {
    geojson = await loadJSONWithProgress('../data/gunsan_buildings.geojson', (p) => {
      const pct = Math.round(p * 100);
      $('#loadPct').textContent = `${pct}%`;
      $('#loadBar').style.width = `${pct}%`;
      if (pct > 92) $('#loadHint').textContent = '3D 지도를 세우는 중…';
    });
  } catch (e) {
    $('#loadPct').textContent = '데이터 로드 실패';
    $('#loadHint').textContent = 'data/ 폴더의 GeoJSON을 확인해 주세요.';
    console.error(e);
    return;
  }
  state.buildings = geojson;

  /* 땅·바다·간척 레이어 — 실제 바다·갯벌 사진 타일을 입힌다 */
  await loadTex('../img/sea_tile.png', 'tex-sea');
  await loadTex('../img/mud_tile.png', 'tex-tidal');
  if (!map.hasImage('tex-sea')) map.addImage('tex-sea', makeTexture(REC_STYLE.sea.tex, 'sea'), { pixelRatio: 2 });
  if (!map.hasImage('tex-tidal')) map.addImage('tex-tidal', makeTexture(REC_STYLE.tidal.tex, 'tidal'), { pixelRatio: 2 });
  map.addSource('rec', { type: 'geojson', data: rec, promoteId: 'id' });
  map.addLayer({
    id: 'rec-tidal', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'tidal'],
    paint: {
      'fill-pattern': 'tex-tidal',
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], REC_STYLE.tidal.opacity],
    },
  });
  map.addLayer({
    id: 'rec-sea', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'sea'],
    paint: {
      'fill-pattern': 'tex-sea',
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], REC_STYLE.sea.opacity],
    },
  });
  map.addLayer({
    id: 'rec-lake', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'lake'],
    paint: {
      'fill-color': REC_STYLE.lake.color,
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], REC_STYLE.lake.opacity],
    },
  });
  map.addLayer({
    id: 'rec-edge', type: 'line', source: 'rec',
    paint: {
      'line-color': ['match', ['get', 'kind'], 'sea', REC_STYLE.sea.edge,
        'tidal', REC_STYLE.tidal.edge, 'lake', REC_STYLE.lake.edge, '#4d9ad0'],
      'line-width': 2.2,
      'line-blur': 3.2,
      'line-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], 0.34],
    },
  });

  /* 인프라 라인 */
  map.addSource('infra', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'infra-glow', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 12],
      'line-blur': 8, 'line-opacity': 0.42,
    },
  });
  map.addLayer({
    id: 'infra-line', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.1, 15, 3.4],
      'line-opacity': 0.95,
    },
  });

  map.addSource('bld', { type: 'geojson', data: geojson, maxzoom: 14, tolerance: 0.8, buffer: 64 });

  const heightExpr = ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]];

  map.addLayer({
    id: 'bld-old', type: 'fill-extrusion', source: 'bld',
    filter: ['<=', ['get', 'eyear'], START_YEAR],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': ERA_COLOR,
      'fill-extrusion-opacity': 0.86,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  // 최근 2년 신축 — 금빛 하이라이트
  map.addLayer({
    id: 'bld-fresh', type: 'fill-extrusion', source: 'bld',
    filter: freshFilter(START_YEAR - 2, START_YEAR),
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': '#ffc93c',
      'fill-extrusion-opacity': 0.98,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  // 새로 등장한 건물 — 금빛으로 솟아오름
  map.addLayer({
    id: 'bld-new', type: 'fill-extrusion', source: 'bld',
    filter: ['==', ['get', 'eyear'], -1],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': '#ffe6a3',
      'fill-extrusion-opacity': 0.97,
      'fill-extrusion-vertical-gradient': true,
    },
  });

  map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'sel-line', type: 'line', source: 'sel',
    paint: { 'line-color': '#ffffff', 'line-width': 2.2, 'line-opacity': 0.9 },
  });

  const onLeave = () => { map.getCanvas().style.cursor = ''; };
  for (const layer of ['bld-old', 'bld-fresh', 'bld-new']) {
    map.on('mousemove', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, onLeave);
    map.on('click', layer, (e) => {
      if (state.playing) freeze('건물 탐색');
      showBuildingPopup(e);
      const f = e.features && e.features[0];
      if (f && f.geometry) {
        const sel = map.getSource('sel');
        if (sel) sel.setData({ type: 'Feature', properties: {}, geometry: f.geometry });
      }
    });
  }

  setMode('sat', { silent: true });
  applyYear(START_YEAR, { animate: false, instant: true });
  buildLegend();
  buildInfraLabels();
  applyMood(CHAPTERS[0]);
  updateHud(START_YEAR);
  setBadge();

  const hideLoading = () => {
    const el = $('#loading');
    if (!el || el.classList.contains('is-done')) return;
    el.classList.add('is-done');
    setTimeout(() => { const e2 = $('#loading'); if (e2) e2.style.display = 'none'; }, 700);
    setTimeout(startCinema, 720);
  };
  map.once('render', () => setTimeout(hideLoading, 200));
  map.on('load', () => setMode(state.mode, { silent: true }));
  setTimeout(hideLoading, 6000);
}

/* ---------------- 첫 시네마틱 ---------------- */
function startCinema() {
  if (state.autoStarted) return;
  if (state.free && state.year !== START_YEAR) return;
  state.autoStarted = true;
  state.free = false;
  state.phase = 'chapter';
  state.year = START_YEAR;
  applyYear(START_YEAR, { animate: false, instant: true });
  state.chapterIndex = -1;
  map.jumpTo({ center: [126.7134, 35.9778], zoom: 12.9, pitch: 40, bearing: -12 });
  setTimeout(() => {
    if (!state.autoStarted) return;
    startPlay({ duration: 4600 });
  }, 420);
}

/* ---------------- 검수용 읽기 훅 ---------------- */
window.__gunsan = {
  map, state, applyYear, setMode, enterChapter, startPlay, stopPlay, stepYear, freeze,
  ready: () => !!(state.buildings && map.getLayer('bld-old')),
  buildingCount: () => (state.buildings ? state.buildings.features.length : 0),
  shownCount: () => cumulative(state.year),
  recCount: () => state.recFeatures.length,
  infraCount: () => state.infraFeatures.length,
  recVisible: () => {
    const out = {};
    for (const f of state.recFeatures) {
      const a = state.recAlpha[f.properties.id] ?? 0;
      if (a > 0.02) out[f.properties.id] = { name: f.properties.name, year: f.properties.year, a: Number(a.toFixed(3)) };
    }
    return out;
  },
  infraVisible: () => state.infraFeatures.filter((f) => (state.infraProg[f.properties.id] || 0) > 0.5)
    .map((f) => f.properties.name),
  tone: () => (state.tone ? { ...state.tone } : null),
  info: () => ({
    playing: state.playing, locked: state.locked, free: state.free, year: state.year,
    chapter: state.chapterIndex, phase: state.phase, autoStarted: state.autoStarted,
    mode: state.mode, speed: state.speed, playGen, recVisible: Object.keys(window.__gunsan.recVisible()).length,
  }),
  showFinale: (mode = 'sat', instant = true) => {
    stopPlay();
    state.free = true;
    state.phase = 'finale';
    state.year = END_YEAR;
    setMode(mode, { silent: true });
    flyToFinale(instant);
    applyYear(END_YEAR, { animate: false, instant: true });
  },
};

boot().catch((err) => {
  console.error(err);
  const hint = $('#loadHint');
  if (hint) hint.textContent = '오류: ' + err.message;
});
