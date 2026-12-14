/* ============================================================
   군산 3D 타임맵 v4 · 1899 — 2026
   - 실제 OSM 건물 27,548채 + Esri 위성영상(현재·과거 Wayback) + MapLibre GL 3D
   - 5년 주기 시대별 바닥 지도: 한지·고지도 톤 → 산업화 지형도 → 디지털 도시도 → 실제 위성
     · 지금 시가지가 되기 전 땅은 실제 논밭 항공사진 타일로 덮어 그 시절 모습을 만든다
     · 2014년 이후는 Esri World Imagery Wayback 의 실제 과거 위성사진을 그대로 쓴다
   - 건물: 자재·용도별 색, 옥탑 2단 압출, 바닥 그림자, 남서 햇빛 · 대기 원근
   - 🔒 화면 고정: 재생이 계속 돌아도 카메라는 그 자리
   - 매립 레이어 · 시대 인프라 · 1년 단위 건물 성장
   ============================================================ */
'use strict';

const START_YEAR = 1899;
const END_YEAR = 2026;
const HEIGHT_SCALE = 1.6; // 입체감을 위한 높이 과장 (데이터 안내에 명시)

/* 현재 위성 (Esri World Imagery) */
const SAT_CUR =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

/* Esri World Imagery Wayback — 실제 과거 위성사진 (무료 공개 타일) */
const WAYBACK = [
  { year: 2014, id: 31144, date: '2014-06-11' },
  { year: 2015, id: 11952, date: '2015-06-24' },
  { year: 2017, id: 14765, date: '2017-06-14' },
  { year: 2019, id: 12576, date: '2019-06-05' },
  { year: 2021, id: 48376, date: '2021-06-09' },
  { year: 2023, id: 25982, date: '2023-06-13' },
  { year: 2025, id: 48925, date: '2025-06-26' },
];
const wbTiles = (id) =>
  `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${id}/{z}/{y}/{x}`;

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const linear = (t) => t;

/* ---------------- 시대 챕터 (카메라 · 자막) ---------------- */
const CHAPTERS = [
  {
    from: 1899, to: 1945, pace: 165, accent: '#c9a24a',
    label: '개항 · 일제강점기', title: '개항과 근대 항구도시',
    line: '금강 하구 갯벌 위에 항구가 열리고, 격자 골목과 붉은 벽돌 창고가 들어섭니다.',
    cam: { center: [126.7105, 35.9882], zoom: 15.0, pitch: 60, bearing: -28 },
    light: { anchor: 'viewport', color: '#ffe0b8', intensity: 0.66, position: [1.05, 222, 30] },
  },
  {
    from: 1946, to: 1969, pace: 175, accent: '#b08a5e',
    label: '전후 복구 · 간척', title: '전후 복구와 서부 갯벌 간척',
    line: '전쟁의 자국 위로 벽돌집이 다시 올라가고, 서쪽 갯벌이 농지로 바뀝니다.',
    cam: { center: [126.6945, 35.9780], zoom: 14.5, pitch: 58, bearing: 8 },
    light: { anchor: 'viewport', color: '#ffe3bd', intensity: 0.58, position: [1.15, 214, 36] },
  },
  {
    from: 1970, to: 1989, pace: 200, accent: '#c2793c',
    label: '산업화 · 외항', title: '외항과 산업단지의 시대',
    line: '바다를 막아 외항을 쌓고, 소룡동에 공장이 들어섭니다. 나운동에 첫 아파트가 섭니다.',
    cam: { center: [126.6520, 35.9645], zoom: 13.5, pitch: 57, bearing: -40 },
    light: { anchor: 'viewport', color: '#ffdcaa', intensity: 0.6, position: [1.12, 220, 33] },
  },
  {
    from: 1990, to: 1999, pace: 290, accent: '#5f9a86',
    label: '택지개발 · 하굿둑', title: '금강 하굿둑과 택지개발',
    line: '금강 하구가 민물호수로 바뀌고, 수송·나운에 새 택지가 열립니다.',
    cam: { center: [126.7230, 35.9680], zoom: 14.05, pitch: 57, bearing: 18 },
    light: { anchor: 'viewport', color: '#ffe6c8', intensity: 0.58, position: [1.15, 216, 34] },
  },
  {
    from: 2000, to: 2014, pace: 300, accent: '#6b93b8',
    label: '새만금 방조제', title: '새만금, 바다를 가두다',
    line: '33.9km 방조제가 닫히며 401㎢ 갯벌이 땅이 됩니다. 세계에서 가장 긴 방조제입니다.',
    cam: { center: [126.5150, 35.9060], zoom: 12.2, pitch: 58, bearing: -38 },
    light: { anchor: 'viewport', color: '#e8f0ff', intensity: 0.56, position: [1.15, 210, 32] },
  },
  {
    from: 2015, to: 2026, pace: 380, accent: '#8fb0c9',
    label: '신도심 · 현대', title: '신도심과 현대 군산',
    line: '수송·미장으로 도시의 무게중심이 옮겨가고, 새만금이 새 무대가 됩니다.',
    cam: { center: [126.6900, 35.9650], zoom: 12.95, pitch: 56, bearing: 16 },
    light: { anchor: 'viewport', color: '#fff2df', intensity: 0.62, position: [1.05, 220, 30] },
  },
];
CHAPTERS.forEach((c, i) => { c.index = i; c.range = `${c.from} – ${c.to}`; });

const FINALE = {
  index: -1, accent: '#9dbbd4', label: '2026 군산 전역', title: '지금, 2026년의 군산',
  line: '갯벌이 땅이 되고, 27,548채가 그린 군산의 시간.',
  cam: { center: [126.7080, 35.9720], zoom: 12.55, pitch: 55, bearing: 22 },
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.58, position: [1.15, 214, 33] },
};

/* ---------------- 시대 바닥 지도 (5년 주기 스냅샷) ---------------- */
/* 바닥 지도가 완전히 바뀌는 네 시대. 1899~1945 는 한지·고지도, 1946~1989 는 빛바랜 항공사진,
   1990~2009 는 선명한 도시도, 2010~2026 은 실제 위성 + 3D */
const ERAS = [
  {
    id: 'hani', from: 1899, to: 1945, name: '한지 · 고지도 톤',
    note: '지금 위성사진을 흑백·세피아로 바랜 사진처럼 만들고, 시가지가 되기 전 땅은 실제 논밭 항공사진으로 덮었습니다.',
    accent: '#c9a24a',
    grade: 'grayscale(0.55) sepia(0.5) contrast(1.2) brightness(0.94)',
    paper: 0.18, grain: 0.14, vig: 0.26,
    photo: { sat: 0.04, con: 0.16, bmin: 0.04, bmax: 0.9, hue: 18 },
    tint: { color: '#4a3722', opacity: 0.1 },
    road: { grid: '#3b2f1e', minor: '#4a3c28', major: '#5a4931', width: 0.85, opacity: 0.62 },
    water: 0.9,
  },
  {
    id: 'print', from: 1946, to: 1989, name: '산업화 컬러 지형도',
    note: '빛바랜 컬러 항공사진 위에 그 시절 도로망과 산단·신시가지 매립 이전 모습을 겹쳤습니다.',
    accent: '#c2793c',
    grade: 'sepia(0.18) saturate(0.86) contrast(1.08) brightness(0.97)',
    paper: 0.13, grain: 0.14, vig: 0.2,
    photo: { sat: 0.2, con: 0.07, bmin: 0.01, bmax: 0.94, hue: 8 },
    tint: { color: '#c99a63', opacity: 0.1 },
    road: { grid: '#a08a66', minor: '#9a8a6c', major: '#b39a72', width: 1, opacity: 0.62 },
    water: 0.75,
  },
  {
    id: 'digital', from: 1990, to: 2009, name: '디지털 도시도',
    note: '2014년 위성사진에 1990~2000년대 도로망을 또렷하게 얹은 현대 도시도입니다.',
    accent: '#5f9a86',
    grade: 'saturate(0.98) contrast(1.04)',
    paper: 0.04, grain: 0.07, vig: 0.1,
    photo: { sat: 0.3, con: 0.05, bmin: 0.0, bmax: 0.96, hue: 2 },
    tint: { color: '#9fb8c4', opacity: 0.03 },
    road: { grid: '#e6dfd0', minor: '#cfc7b6', major: '#f2ead9', width: 1.15, opacity: 0.5 },
    water: 0.55,
  },
  {
    id: 'photo', from: 2010, to: 2026, name: '실제 위성 + 3D',
    note: '2014년부터는 Esri Wayback 의 실제 그해 위성사진을, 2026년은 최신 위성사진을 씁니다.',
    accent: '#8fb0c9',
    grade: 'none',
    paper: 0, grain: 0.035, vig: 0.07,
    photo: { sat: 0.32, con: 0.03, bmin: 0.0, bmax: 1.0, hue: 0 },
    tint: { color: '#ffffff', opacity: 0 },
    road: { grid: '#ffffff', minor: '#ffffff', major: '#ffffff', width: 1, opacity: 0 },
    water: 0,
  },
];

function eraAt(y) {
  for (const e of ERAS) if (y >= e.from && y <= e.to) return e;
  return ERAS[ERAS.length - 1];
}

/* 5년 주기 스냅샷 연도: 1899, 1905, 1910, … 2025, 2026 */
function snapYear(y) {
  if (y >= END_YEAR) return END_YEAR;
  if (y < 1905) return START_YEAR;
  return 1905 + Math.floor((y - 1905) / 5) * 5;
}

/* 매립 레이어 스타일 */
const REC_STYLE = {
  sea: { color: '#1d3648', opacity: 0.94, edge: '#4d9ad0', tex: '#06182a' },
  tidal: { color: '#544a37', opacity: 0.9, edge: '#b09a62', tex: '#2b2517' },
  lake: { color: '#1d5a50', opacity: 0.36, edge: '#3fae97', tex: '#12544a' },
};

/* 건물 자재·용도별 색 — 실제 건축 재료 톤 (쨍한 원색 금지) */
const CAT_COLOR = ['match', ['get', 'cat'],
  'brick', ['case', ['<', ['get', 'rv'], 0.34], '#7d4335',
    ['<', ['get', 'rv'], 0.68], '#8a4c39', '#6d3a2e'],
  'house', ['case', ['<', ['get', 'rv'], 0.28], '#d6cfc2',
    ['<', ['get', 'rv'], 0.55], '#cfc9be',
    ['<', ['get', 'rv'], 0.8], '#b8b0a4', '#c3bcae'],
  'apartment', ['interpolate', ['linear'], ['get', 'h'],
    12, '#d8d4cc', 35, '#d2d5d6', 60, '#c4ccd3', 95, '#b6c2cf'],
  'commercial', ['case', ['<', ['get', 'rv'], 0.4], '#c2baad',
    ['<', ['get', 'rv'], 0.75], '#b0a89b', '#9aa0a6'],
  'factory', ['case', ['<', ['get', 'rv'], 0.5], '#5b6975', '#67737d'],
  'warehouse', '#6e7f91',
  'public', ['case', ['<', ['get', 'rv'], 0.5], '#cfc9be', '#bdb6a8'],
  'greenhouse', '#c3cfc7',
  'light', '#8e9184',
  '#c9c3b7'];

const ROOF_COLOR = ['match', ['get', 'cat'],
  'apartment', '#5a6068', 'factory', '#4f5b66', 'warehouse', '#5b6a77',
  'commercial', '#7b7469', 'public', '#6f6a61', '#6b665d'];

const INFRA_COLOR = ['match', ['get', 'kind'],
  'rail', '#c9a86b', 'bridge', '#cfc4ad', 'dike', '#a9bfb6',
  'road', '#c0b8a4', 'pier', '#cbb28c', '#d8cfbc'];

/* 권역 (드롭다운) — 지역을 고르면 화면 고정이 자동으로 켜진다 */
const ZONE_VIEWS = {
  all:      { center: [126.7128, 35.9740], zoom: 12.55, pitch: 54, bearing: -20, label: '군산 전역' },
  oldtown:  { center: [126.7095, 35.9895], zoom: 15.0,  pitch: 58, bearing: -18, label: '근대역사지구' },
  naun:     { center: [126.6980, 35.9600], zoom: 14.7,  pitch: 58, bearing: -32, label: '나운·은파' },
  jochon:   { center: [126.7380, 35.9700], zoom: 14.8,  pitch: 58, bearing: 12,  label: '조촌·시청' },
  susong:   { center: [126.7245, 35.9620], zoom: 14.9,  pitch: 58, bearing: 24,  label: '수송·나운 신시가지' },
  sanup:    { center: [126.6350, 35.9600], zoom: 13.6,  pitch: 57, bearing: -22, label: '군산국가산단' },
  port:     { center: [126.6500, 35.9580], zoom: 12.7,  pitch: 56, bearing: -14, label: '군산항·새만금' },
  saemangeum:{ center: [126.5200, 35.9080], zoom: 12.1, pitch: 58, bearing: -36, label: '새만금 방조제' },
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
  snap: START_YEAR,
  playing: false,
  free: false,
  camLock: false,       // 🔒 화면 고정
  speed: 1,
  mode: 'sat',
  eraId: null,
  photo: null,
  stats: null,
  byYear: {},
  cum: {},
  buildings: null,
  landuse: [],
  luAlpha: {},          // index -> 0..1 (논밭으로 덮인 정도)
  recFeatures: [],
  recAlpha: {},
  infraFeatures: [],
  infraProg: {},
  chapterIndex: 0,
  phase: 'chapter',
  uiHidden: false,
  autoStarted: false,
  pace: 220,
  animId: null,
  playTimer: null,
  driftTimer: null,
  recAnim: null,
  infraAnim: null,
  lastInteract: 0,
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------------- 이미지 헬퍼 ---------------- */
function imgSrc(name) {
  const emb = window.__EMBEDDED_IMG__;
  return (emb && emb[name]) || name;
}
function loadImg(name) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = imgSrc(name);
  });
}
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
  return g.getImageData(0, 0, S, S);
}

/* ---------------- 지도 스타일 ---------------- */
/* 단독실행 HTML 에서는 데이터를 내장 객체로 넘긴다 (MapLibre 는 window.fetch 를 거치지 않는다) */
function dataRef(path) {
  const db = window.__EMBEDDED_DATA__;
  return (db && db[path]) || path;
}

function photoSources() {
  const out = {
    'sat-cur': { type: 'raster', tiles: [SAT_CUR], tileSize: 256, maxzoom: 19, attribution: 'Esri World Imagery' },
  };
  for (const w of WAYBACK) {
    out[`sat-wb${w.year}`] = {
      type: 'raster', tiles: [wbTiles(w.id)], tileSize: 256, maxzoom: 19,
      attribution: `Esri Wayback ${w.date}`,
    };
  }
  return out;
}

function baseStyle() {
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070a0e' } },
  ];
  for (const id of Object.keys(photoSources())) {
    layers.push({
      id, type: 'raster', source: id, minzoom: 0, maxzoom: 20,
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': 1, 'raster-fade-duration': 240,
        'raster-brightness-min': 0.02, 'raster-saturation': 0.2,
        'raster-contrast': 0.06, 'raster-hue-rotate': 0, 'raster-brightness-max': 0.94,
      },
    });
  }
  layers.push({
    id: 'ground', type: 'fill', source: 'ground',
    paint: { 'fill-color': '#0a1017', 'fill-opacity': 1 },
  });
  layers.push({
    id: 'tone', type: 'fill', source: 'ground',
    paint: { 'fill-color': '#c49a5e', 'fill-opacity': 0.2 },
  });
  // 다크(벡터) 보기 전용 — 위성 보기에서는 숨긴다
  layers.push({
    id: 'water', type: 'fill', source: 'ctx',
    filter: ['==', ['get', 'layer'], 'water'],
    layout: { visibility: 'none' },
    paint: { 'fill-color': '#0d2b3f', 'fill-opacity': 0.96 },
  });
  layers.push({
    id: 'park', type: 'fill', source: 'ctx',
    filter: ['==', ['get', 'layer'], 'park'],
    layout: { visibility: 'none' },
    paint: { 'fill-color': '#12291f', 'fill-opacity': 0.9 },
  });
  return {
    version: 8,
    name: 'gunsan-timemap-v4',
    sources: Object.assign(photoSources(), {
      ground: {
        type: 'geojson',
        data: { type: 'Feature', properties: {},
          geometry: { type: 'Polygon', coordinates: [[[126.30, 35.72], [127.10, 35.72], [127.10, 36.22], [126.30, 36.22], [126.30, 35.72]]] } },
      },
      bnd: { type: 'geojson', data: dataRef('../data/gunsan_boundary.geojson') },
      ctx: { type: 'geojson', data: dataRef('../data/gunsan_context.geojson') },
    }),
    layers,
    light: CHAPTERS[0].light,
    transition: { duration: 260, delay: 0 },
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
  maxTileCacheSize: 40,
  refreshExpiredTiles: false,
  fadeDuration: 200,
});

map.addControl(new maplibregl.AttributionControl({
  compact: true,
  customAttribution:
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Esri World Imagery · Esri Wayback',
}), 'bottom-right');

/* 거점 라벨 */
const landmarkEls = [];
for (const lm of LANDMARKS) {
  const el = document.createElement('div');
  el.className = 'landmark';
  el.textContent = lm.name;
  el.style.display = 'none';
  new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(lm.lnglat).addTo(map);
  landmarkEls.push(el);
}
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
async function getJSON(url) {
  return (await fetch(url, { cache: 'no-store' })).json();
}

function cumulative(y) { return state.cum[y] || 0; }
function chapterAt(y) {
  for (const c of CHAPTERS) if (y >= c.from && y <= c.to) return c;
  return CHAPTERS[CHAPTERS.length - 1];
}

/* ---------------- 분위기 ---------------- */
const FOG = {
  hani:    { 'range': [0.7, 9.5], 'color': '#b9a888', 'horizon-blend': 0.22, 'high-color': '#7d7f74', 'space-color': '#20242a', 'star-intensity': 0 },
  print:   { 'range': [0.7, 10.5], 'color': '#adb4ab', 'horizon-blend': 0.18, 'high-color': '#8f9aa0', 'space-color': '#232a31', 'star-intensity': 0 },
  digital: { 'range': [0.7, 11.5], 'color': '#b6c6cf', 'horizon-blend': 0.14, 'high-color': '#9fb4c4', 'space-color': '#27313b', 'star-intensity': 0 },
  photo:   { 'range': [0.75, 12], 'color': '#c6d8e4', 'horizon-blend': 0.12, 'high-color': '#a9c2d6', 'space-color': '#2b3542', 'star-intensity': 0 },
};

function applyMood(ch) {
  try { if (typeof map.setLight === 'function') map.setLight(ch.light); } catch (e) { /* 버전차 무시 */ }
  try {
    const era = eraAt(state.snap).id;
    if (typeof map.setFog === 'function') map.setFog(FOG[era] || FOG.photo);
  } catch (e) { /* 버전차 무시 */ }
  document.documentElement.style.setProperty('--era', ch.accent);
}

function scheduleDrift(after) {
  clearTimeout(state.driftTimer);
  if (state.camLock) return;
  state.driftTimer = setTimeout(drift, after);
}
function drift() {
  state.driftTimer = null;
  if (!state.playing || state.camLock || state.phase === 'finale') return;
  const b = map.getBearing();
  map.easeTo({ bearing: b + 5, duration: 7000, easing: linear, essential: true });
  state.driftTimer = setTimeout(drift, 7000);
}
function flyToCam(cam, duration) {
  if (state.camLock) return;
  map.stop();
  map.flyTo({
    center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing,
    duration, curve: 1.38, easing: easeInOutCubic, essential: true,
  });
}
function droneTo(cam, duration) {
  if (state.camLock) return;
  if (!state.playing) { flyToCam(cam, duration); return; }
  map.stop();
  map.flyTo({
    center: cam.center, zoom: cam.zoom + 0.1, pitch: Math.max(20, cam.pitch - 6),
    bearing: cam.bearing - 14, duration, curve: 1.42, easing: easeInOutCubic, essential: true,
  });
  clearTimeout(state._droneTimer);
  state._droneTimer = setTimeout(() => {
    if (!state.playing || state.camLock) return;
    map.easeTo({
      zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing + 3,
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
    if (!state.camLock) map.jumpTo({ center: ch.cam.center, zoom: ch.cam.zoom, pitch: ch.cam.pitch, bearing: ch.cam.bearing });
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
  if (!state.camLock) {
    if (instant) {
      map.jumpTo({ center: FINALE.cam.center, zoom: FINALE.cam.zoom, pitch: FINALE.cam.pitch, bearing: FINALE.cam.bearing });
    } else {
      droneTo(FINALE.cam, 4200);
    }
  }
  updateHud(state.year);
}

/* ---------------- HUD ---------------- */
let lastHudChapter = -2;
function updateHud(y) {
  const finale = state.phase === 'finale';
  const ch = finale ? FINALE : chapterAt(y);
  const era = eraAt(state.snap);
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

  const base = $('#hudBase');
  if (base) {
    const until = Math.min(END_YEAR, state.snap + 4);
    const span = state.snap >= END_YEAR ? '2026' : `${state.snap}–${until}`;
    const photo = photoLabel(state.snap);
    base.innerHTML = `<b>${era.name}</b><span>${span} 스냅샷</span><span>${photo}</span>`;
    if (base.dataset.snap !== String(state.snap)) {
      base.dataset.snap = String(state.snap);
      base.classList.remove('is-snap');
      void base.offsetWidth;
      base.classList.add('is-snap');
    }
  }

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

function photoLabel(snap) {
  const target = photoFor(snap);
  if (target === 'sat-cur') return '최신 위성 2026';
  const w = WAYBACK.find((x) => `sat-wb${x.year}` === target);
  return w ? `실제 위성 ${w.date}` : '';
}
function photoFor(snap) {
  if (snap >= END_YEAR) return 'sat-cur';
  let best = WAYBACK[0];
  for (const w of WAYBACK) if (w.year <= snap + 1) best = w;
  return `sat-wb${best.year}`;
}

/* ---------------- 5년 스냅샷 적용 ---------------- */
const PHOTO_LAYERS = ['sat-cur', ...WAYBACK.map((w) => `sat-wb${w.year}`)];

function setPhoto(snap) {
  const target = photoFor(snap);
  if (!map.getLayer(target)) return;
  if (target === state.photo) return;
  state.photo = target;
  for (const id of PHOTO_LAYERS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', id === target ? 'visible' : 'none');
  }
}

function applyPhotoPaint(era) {
  for (const id of PHOTO_LAYERS) {
    if (!map.getLayer(id)) continue;
    try {
      map.setPaintProperty(id, 'raster-saturation', era.photo.sat);
      map.setPaintProperty(id, 'raster-contrast', era.photo.con);
      map.setPaintProperty(id, 'raster-brightness-min', era.photo.bmin);
      map.setPaintProperty(id, 'raster-brightness-max', era.photo.bmax);
      map.setPaintProperty(id, 'raster-hue-rotate', era.photo.hue);
    } catch (e) { /* 무시 */ }
  }
}

function applyFilm(era) {
  document.body.dataset.era = era.id;
  document.documentElement.style.setProperty('--film-paper', String(era.paper));
  document.documentElement.style.setProperty('--film-grain', String(era.grain));
  document.documentElement.style.setProperty('--film-vig', String(era.vig));
}

/* 논밭 덮개 — 그 해에 아직 시가지가 아니던 땅을 실제 논밭 사진으로 덮는다 */
function luAlphaAt(dev, snap) {
  if (dev <= START_YEAR) return 0;
  return clamp((dev - snap) / 8, 0, 1);
}
function applyLanduse(snap) {
  const peak = 0.84;
  const era = eraAt(snap).id;
  // 한지·고지도 시대: 근대 시가지 핵심(당시 읍성·항구)만 사진으로 남기고 나머지는 논밭으로 덮는다
  // 이후 시대: 그 땅이 시가지가 된 해(dev)를 지나면 서서히 걷힌다
  const expr = era === 'hani'
    ? ['case', ['==', ['get', 'core'], 1], 0, peak]
    : ['case',
      ['<=', ['get', 'dev'], snap], 0,
      ['>=', ['get', 'dev'], snap + 8], peak,
      ['*', peak, ['/', ['-', ['get', 'dev'], snap], 8]],
    ];
  // 한지 시대는 건물이 선 자리까지 촘촘히 덮고, 이후 시대는 OSM 토지이용 구역 단위로 덮는다
  const subFilter = era === 'hani' ? null : ['!=', ['get', 'sub'], 'built'];
  for (let v = 0; v < 3; v++) {
    for (const id of [`lu-mask-${v}-lo`, `lu-mask-${v}-hi`]) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, 'fill-opacity', expr);
      map.setFilter(id, subFilter
        ? ['all', ['==', ['get', 'kind'], 'urban'], ['==', ['get', 'pv'], v], subFilter]
        : ['all', ['==', ['get', 'kind'], 'urban'], ['==', ['get', 'pv'], v]]);
    }
  }
  if (map.getLayer('lu-shade')) {
    map.setPaintProperty('lu-shade', 'fill-opacity', ['*', expr, era === 'hani' ? 0 : 0.16]);
    map.setPaintProperty('lu-shade', 'fill-color', ['match', ['%', ['get', 'dev'], 15],
      0, '#3f4a34', 5, '#48523b', 10, '#37432e', 15, '#414d37', '#3f4a34']);
  }
  if (map.getLayer('core-veil')) {
    map.setPaintProperty('core-veil', 'fill-opacity', era === 'hani' ? 0.3 : 0);
  }
}

/* 매립 레이어 */
function targetRecAlpha(f, y) {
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
    from[id] = state.recAlpha[id] ?? targetRecAlpha(f, state.year);
    to[id] = targetRecAlpha(f, y);
  }
  cancelAnimationFrame(state.recAnim);
  if (opts.instant) {
    for (const id in to) { state.recAlpha[id] = to[id]; setRecState(id, to[id]); }
    return;
  }
  const t0 = performance.now();
  const dur = 900;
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
  try { map.setFeatureState({ source: 'rec', id }, { a }); } catch (e) { /* 무시 */ }
}

/* 물결 — 재생 중일 때만 */
let shimmerTimer = null;
function startShimmer() {
  if (shimmerTimer) return;
  let t = 0;
  shimmerTimer = setInterval(() => {
    if (!map.getLayer('rec-edge')) return;
    t += 0.22;
    const o = 0.36 + Math.sin(t) * 0.14;
    try { map.setPaintProperty('rec-edge', 'line-opacity', ['*', ['coalesce', ['feature-state', 'a'], 1], o]); } catch (e) { /* 무시 */ }
  }, 180);
}
function stopShimmer() {
  if (shimmerTimer) { clearInterval(shimmerTimer); shimmerTimer = null; }
}

/* 인프라 라인 */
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
  const dur = growing ? 1400 : 400;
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
    const o = 0.36 + (1 - p) * 0.4;
    try { map.setPaintProperty('infra-glow', 'line-opacity', o); } catch (e) { return; }
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* 도로는 그 해에 이미 있던 것만 */
function applyRoads(snap, era) {
  if (!map.getLayer('road-minor')) return;
  const show = era.road.opacity > 0;
  for (const id of ['road-grid', 'road-minor', 'road-major', 'rail-old']) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  }
  if (!show) return;
  const eraFilter = ['<=', ['get', 'era'], snap];
  map.setFilter('road-grid', ['all', ['==', ['get', 'cls'], 'grid'], eraFilter]);
  map.setFilter('road-minor', ['all', ['==', ['get', 'cls'], 'minor'], eraFilter]);
  map.setFilter('road-major', ['all', ['==', ['get', 'cls'], 'major'], eraFilter]);
  map.setPaintProperty('road-grid', 'line-color', era.road.grid);
  map.setPaintProperty('road-minor', 'line-color', era.road.minor);
  map.setPaintProperty('road-major', 'line-color', era.road.major);
  map.setPaintProperty('road-grid', 'line-opacity', era.road.opacity * 0.95);
  map.setPaintProperty('road-minor', 'line-opacity', era.road.opacity * 0.7);
  map.setPaintProperty('road-major', 'line-opacity', era.road.opacity);
}

function applySnapshot(snap, opts = {}) {
  state.snap = snap;
  const era = eraAt(snap);
  const eraChanged = era.id !== state.eraId;
  state.eraId = era.id;

  setPhoto(snap);
  applyPhotoPaint(era);
  applyFilm(era);
  applyRoads(snap, era);
  applyLanduse(snap);
  applyRec(snap, { instant: opts.instant });

  if (map.getLayer('tone')) {
    map.setPaintProperty('tone', 'fill-color', era.tint.color);
    map.setPaintProperty('tone', 'fill-opacity', era.tint.opacity);
  }
  if (eraChanged) applyMood(state.phase === 'finale' ? FINALE : chapterAt(state.year));
}

/* ---------------- 연도 반영 ---------------- */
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
  if (map.getLayer('shadow')) map.setFilter('shadow', ['<', ['get', 'eyear'], y - 2]);
  if (map.getLayer('roof')) map.setFilter('roof', ['<', ['get', 'eyear'], y - 2]);
}
function animateRise(prev, y) {
  if (!map.getLayer('bld-new')) { setYearFilters(y); return; }
  const lo = prev + 1;
  cancelAnimationFrame(state.animId);
  map.setFilter('bld-old', ['<', ['get', 'eyear'], prev - 2]);
  if (map.getLayer('bld-fresh')) map.setFilter('bld-fresh', freshFilter(prev - 2, prev));
  map.setFilter('bld-new', ['all', ['>=', ['get', 'eyear'], lo], ['<=', ['get', 'eyear'], y]]);
  if (map.getLayer('shadow')) map.setFilter('shadow', ['<', ['get', 'eyear'], prev - 2]);
  if (map.getLayer('roof')) map.setFilter('roof', ['<', ['get', 'eyear'], prev - 2]);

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
      setYearFilters(y);
    }
  };
  state.animId = requestAnimationFrame(tick);
}

function applyYear(year, opts = {}) {
  const y = clamp(Math.round(year), START_YEAR, END_YEAR);
  const prev = state.year;
  state.year = y;

  const snap = snapYear(y);
  if (snap !== state.snap || opts.forceSnap) applySnapshot(snap, opts);

  const slider = $('#yearRange');
  if (slider && slider.value !== String(y)) slider.value = String(y);
  updateHud(y);
  syncChips(y);

  const animate = opts.animate !== false && y > prev && y - prev <= 3;
  if (animate) animateRise(prev, y);
  else setYearFilters(y);

  applyInfra(y, { instant: opts.instant });
  syncLabels();
}

/* ---------------- 칩 · 배지 ---------------- */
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
  const lock = state.camLock ? ' · 🔒' : '';
  el.querySelector('span').textContent = (state.playing ? '재생 중' : '고정') + lock;
}

/* ---------------- 화면 고정 ---------------- */
function setCamLock(on, opts = {}) {
  state.camLock = !!on;
  const btn = $('#btn-lock');
  if (btn) {
    btn.setAttribute('aria-pressed', String(state.camLock));
    btn.classList.toggle('is-on', state.camLock);
    btn.setAttribute('aria-label', state.camLock ? '화면 고정 켜짐 — 카메라는 이 자리' : '화면 고정 꺼짐 — 시대별 카메라 이동');
    btn.title = state.camLock ? '화면 고정 켜짐' : '화면 고정 꺼짐';
    btn.querySelector('.ico-lock').style.display = state.camLock ? '' : 'none';
    btn.querySelector('.ico-unlock').style.display = state.camLock ? 'none' : '';
  }
  if (state.camLock) {
    clearTimeout(state.driftTimer);
    clearTimeout(state._droneTimer);
  }
  setBadge();
  if (opts.silent) return;
  toast(state.camLock
    ? '🔒 화면 고정 · 재생해도 카메라는 이 자리에 있습니다'
    : '🔓 화면 고정 해제 · 시대별 카메라 이동을 다시 따라갑니다', 2400);
}
function lockFromUser() {
  if (!state.camLock) setCamLock(true, { silent: true });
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
  setPlayBtn();
  startShimmer();
  if (state.phase !== 'finale' && !state.camLock) enterChapter(chapterAt(state.year).index, { duration: opts.duration ?? 2400 });
  clearTimeout(state.playTimer);
  state.playTimer = setTimeout(() => stepPlay(gen), 420);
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
    }, 3600);
    return;
  }
  if (!state.camLock && ch.index !== state.chapterIndex) enterChapter(ch.index);
  applyYear(next, { animate: true });
  state.playTimer = setTimeout(() => stepPlay(gen), ch.pace / state.speed);
}
function stopPlay() {
  playGen += 1;
  state.playing = false;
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
  startPlay({ duration: 2800 });
}

/* ---------------- 연도 이동 · 고정 ---------------- */
function freeze(reason) {
  const wasPlaying = state.playing;
  stopPlay();
  state.free = true;
  if (wasPlaying) toast(reason ? `${reason} · ${state.year}년에 고정` : '고정', 1800);
}

function stepYear(delta) {
  freeze('연도 이동');
  state.phase = 'chapter';
  applyYear(state.year + delta, { animate: delta > 0 });
}

/* 지도 조작 — 재생은 멈추지 않고 카메라만 고정된다 */
let interacting = false;
map.on('dragstart', (e) => {
  if (state.playing) lockFromUser();
});
map.on('wheel', () => { if (state.playing) lockFromUser(); });
map.on('zoomstart', (e) => { if (state.playing && e.originalEvent) lockFromUser(); });
map.on('rotatestart', (e) => { if (state.playing && e.originalEvent) lockFromUser(); });
map.on('pitchstart', (e) => { if (state.playing && e.originalEvent) lockFromUser(); });
map.on('zoom', syncLabels);

/* ---------------- 팝업 ---------------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function catLabel(cat) {
  return {
    brick: '근대 벽돌·목조', house: '주택·상가', apartment: '공동주택·고층',
    commercial: '상업·업무', factory: '공장', warehouse: '창고·슬레이트',
    public: '공공·교육', greenhouse: '비닐하우스', light: '부속 구조물',
  }[cat] || '건축물';
}
function showBuildingPopup(e) {
  const f = e.features && e.features[0];
  if (!f) return;
  const p = f.properties;
  const lvSrc = p.lv_src === 'osm' ? 'OSM 태그' : '추정';
  const hSrc = p.h_src === 'osm' ? 'OSM 태그' : '추정';
  const ySrc = p.year_src === 'osm_start_date' ? 'OSM 준공태그' : '권역 시기 기반 추정';
  const era = eraAt(snapYear(p.year));
  const name = p.name && String(p.name).trim() ? p.name : '이름 미등록 건물';
  const eyear = p.eyear ?? p.year;
  const isNew = eyear <= state.year && eyear >= state.year - 2;
  const landNote = (p.land_year && p.land_year > p.year)
    ? `<dt>땅</dt><dd>${p.land_year}년 매립 <span>(그 전에는 바다·갯벌)</span></dd>` : '';

  const html = `
    <div class="pop-era" style="background:${era.accent}">${escapeHtml(era.name)}</div>
    <h3 class="pop-name">${escapeHtml(name)}</h3>
    <p class="pop-zone">${escapeHtml(p.zone_name || '')}</p>
    <dl class="pop-grid">
      <dt>용도</dt><dd>${escapeHtml(p.use || '일반 건축물')}</dd>
      <dt>자재</dt><dd>${catLabel(p.cat)}</dd>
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
  const extra2 = document.createElement('li');
  extra2.innerHTML = '<span class="sw" style="background:#4f6b3f"></span><span>옛 논밭<em>시가지가 되기 전 땅</em></span>';
  ul.appendChild(extra2);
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
  if (state.playing) { stopPlay(); toast('일시정지 · 연도 고정', 1600); }
  else startPlay();
});
$('#btn-restart').addEventListener('click', restartPlay);
$('#btn-prev').addEventListener('click', () => stepYear(-1));
$('#btn-next').addEventListener('click', () => stepYear(1));
$('#btn-lock').addEventListener('click', () => setCamLock(!state.camLock));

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
    applyYear(END_YEAR);
    flyToFinale(false);
  } else {
    applyYear(y);
    enterChapter(chapterAt(y).index, { duration: 2000, plain: true });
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
  state.phase = 'chapter';
  clearTimeout(state.driftTimer);
  clearTimeout(state._droneTimer);
  map.stop();
  map.easeTo({
    center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing,
    duration: 1900, easing: easeInOutCubic, essential: true,
  });
  // 지역을 고르면 그 지역 변화만 계속 보도록 화면 고정을 자동으로 켠다
  setCamLock(true, { silent: true });
  toast(`${v.label} · 🔒 화면 고정 자동 켜짐`, 2600);
  if (!state.playing) {
    const gen = ++playGen;
    state.playing = true;
    state.free = false;
    setPlayBtn();
    startShimmer();
    clearTimeout(state.playTimer);
    state.playTimer = setTimeout(() => stepPlay(gen), 2100);
  }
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
  } else if (e.key === 'l' || e.key === 'L') {
    setCamLock(!state.camLock);
  } else if (e.key === 'h' || e.key === 'H') {
    setUiHidden(!state.uiHidden);
  }
});

/* ---------------- 보기 전환 (위성 ↔ 다크) ---------------- */
const DARK_BLD = ['interpolate', ['linear'], ['get', 'h'],
  0, '#4c6076', 12, '#7fa6c8', 40, '#b7d4ee', 100, '#e6f4ff'];
const DARK_ROOF = '#2b3a49';

function setMode(mode, opts = {}) {
  state.mode = mode;
  const sat = mode === 'sat';
  for (const id of PHOTO_LAYERS) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, 'visibility', (sat && id === state.photo) ? 'visible' : 'none');
    if (sat) map.setPaintProperty(id, 'raster-opacity', 1);
  }
  const vec = (id, vis) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); };
  vec('ground', sat ? 'none' : 'visible');
  vec('water', sat ? 'none' : 'visible');
  vec('park', sat ? 'none' : 'visible');
  vec('boundary-line', sat ? 'none' : 'visible');
  vec('tone', sat ? 'visible' : 'none');
  for (const id of ['lu-shade', 'core-veil']) vec(id, sat ? 'visible' : 'none');
  for (let v = 0; v < 3; v++) {
    vec(`lu-mask-${v}-lo`, sat ? 'visible' : 'none');
    vec(`lu-mask-${v}-hi`, sat ? 'visible' : 'none');
  }
  if (map.getLayer('bg')) map.setPaintProperty('bg', 'background-color', sat ? '#070a0e' : '#05080d');

  // 건물 색 — 위성은 자재 톤, 다크는 높이별 청회색
  if (map.getLayer('bld-old')) {
    map.setPaintProperty('bld-old', 'fill-extrusion-color', sat ? ['to-color', ['get', 'rc']] : DARK_BLD);
    map.setPaintProperty('bld-old', 'fill-extrusion-opacity', sat ? 0.94 : 0.96);
  }
  if (map.getLayer('roof')) map.setPaintProperty('roof', 'fill-extrusion-color', sat ? ROOF_COLOR : DARK_ROOF);
  if (map.getLayer('shadow')) map.setPaintProperty('shadow', 'fill-opacity', sat ? 0.26 : 0.38);

  // 도로 — 다크에서는 시대와 무관하게 결만 보여준다
  const era = eraAt(state.snap);
  if (sat) {
    applyRoads(state.snap, era);
  } else {
    for (const id of ['road-grid', 'road-minor', 'road-major', 'rail-old']) vec(id, 'visible');
    if (map.getLayer('road-minor')) {
      map.setFilter('road-grid', ['==', ['get', 'cls'], 'grid']);
      map.setFilter('road-minor', ['==', ['get', 'cls'], 'minor']);
      map.setFilter('road-major', ['==', ['get', 'cls'], 'major']);
      map.setPaintProperty('road-minor', 'line-color', '#24384b');
      map.setPaintProperty('road-major', 'line-color', '#3f617f');
      map.setPaintProperty('road-grid', 'line-color', '#2b4257');
      map.setPaintProperty('road-minor', 'line-opacity', 0.9);
      map.setPaintProperty('road-major', 'line-opacity', 0.95);
      map.setPaintProperty('road-grid', 'line-opacity', 0.7);
    }
  }

  $('#view-sat').classList.toggle('is-on', sat);
  $('#view-dark').classList.toggle('is-on', !sat);
  $('#view-sat').setAttribute('aria-pressed', String(sat));
  $('#view-dark').setAttribute('aria-pressed', String(!sat));
  document.body.classList.toggle('mode-dark', !sat);
  if (!opts.silent) closePopups();
}
function closePopups() {
  $$('.maplibregl-popup').forEach((el) => el.remove());
}

/* ---------------- 레이어 구성 ---------------- */
async function addLayers() {
  /* 논밭 덮개 — 실제 논밭 항공사진 타일 (무늬 3종 × 줌 2단 = 반복을 흐린다) */
  const fields = await Promise.all([
    loadImg('../img/v4_field.png'), loadImg('../img/v4_field2.png'), loadImg('../img/v4_field3.png'),
  ]);
  const hasField = fields.every(Boolean);
  if (hasField) {
    for (let v = 0; v < 3; v++) {
      map.addImage(`tex-field-${v}-lo`, fields[v], { pixelRatio: 0.6 });
      map.addImage(`tex-field-${v}-hi`, fields[v], { pixelRatio: 2 });
    }
  }
  const luData = { type: 'FeatureCollection', features: state.landuse };
  map.addSource('lu', { type: 'geojson', data: luData });
  const LU_FILTER = ['==', ['get', 'kind'], 'urban'];
  for (let v = 0; v < 3; v++) {
    if (!hasField) break;
    map.addLayer({
      id: `lu-mask-${v}-lo`, type: 'fill', source: 'lu',
      filter: ['all', LU_FILTER, ['==', ['get', 'pv'], v]],
      minzoom: 8, maxzoom: 13.2,
      paint: { 'fill-pattern': `tex-field-${v}-lo`, 'fill-opacity': ['literal', 0.86] },
    });
    map.addLayer({
      id: `lu-mask-${v}-hi`, type: 'fill', source: 'lu',
      filter: ['all', LU_FILTER, ['==', ['get', 'pv'], v]],
      minzoom: 13.2,
      paint: { 'fill-pattern': `tex-field-${v}-hi`, 'fill-opacity': ['literal', 0.86] },
    });
  }
  if (hasField) {
    map.addLayer({
      id: 'lu-shade', type: 'fill', source: 'lu', filter: LU_FILTER,
      paint: { 'fill-color': '#3f4a34', 'fill-opacity': ['literal', 0] },
    });
    // 1899~1945: 당시 시가지 핵심부를 어둡게 눌러 옛 사진 속 도시 덩어리처럼 보이게
    map.addLayer({
      id: 'core-veil', type: 'fill', source: 'lu',
      filter: ['all', LU_FILTER, ['==', ['get', 'core'], 1]],
      paint: { 'fill-color': '#2a231b', 'fill-opacity': ['literal', 0] },
    });
  }

  /* 매립 레이어 — 실제 바다·갯벌 사진 타일 */
  const sea = await loadImg('../img/v4_sea.png');
  const mud = await loadImg('../img/v4_mud.png');
  if (sea) map.addImage('tex-sea', sea, { pixelRatio: 1 });
  else map.addImage('tex-sea', makeTexture(REC_STYLE.sea.tex, 'sea'), { pixelRatio: 2 });
  if (mud) map.addImage('tex-tidal', mud, { pixelRatio: 1 });
  else map.addImage('tex-tidal', makeTexture(REC_STYLE.tidal.tex, 'tidal'), { pixelRatio: 2 });

  map.addSource('rec', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: state.recFeatures },
    promoteId: 'id',
  });
  for (const id of Object.keys(state.recAlpha)) setRecState(id, 1);
  map.addLayer({
    id: 'rec-tidal', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'tidal'],
    paint: {
      'fill-color': REC_STYLE.tidal.color,
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], 0.9],
    },
  });
  map.addLayer({
    id: 'rec-tidal-tex', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'tidal'],
    paint: {
      'fill-pattern': 'tex-tidal',
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], 0.28],
    },
  });
  map.addLayer({
    id: 'rec-sea', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'sea'],
    paint: {
      'fill-color': REC_STYLE.sea.color,
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], 0.94],
    },
  });
  map.addLayer({
    id: 'rec-sea-tex', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'sea'],
    paint: {
      'fill-pattern': 'tex-sea',
      'fill-opacity': ['*', ['coalesce', ['feature-state', 'a'], 1], 0.3],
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
      'line-width': 1.8, 'line-blur': 3, 'line-opacity':
        ['*', ['coalesce', ['feature-state', 'a'], 1], 0.3],
    },
  });

  /* 도로 — 그 해에 이미 있던 길만 */
  map.addSource('road', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: state.roads },
    tolerance: 0.6, buffer: 32,
  });
  map.addLayer({
    id: 'road-minor', type: 'line', source: 'road',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#9a8a6c',
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 16, 2.4],
      'line-opacity': 0.5,
    },
  });
  map.addLayer({
    id: 'road-major', type: 'line', source: 'road',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#b39a72',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.1, 16, 4.6],
      'line-opacity': 0.6,
    },
  });
  map.addLayer({
    id: 'road-grid', type: 'line', source: 'road',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#6d5a3f',
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 17, 2.2],
      'line-opacity': 0.42,
    },
  });
  map.addLayer({
    id: 'rail-old', type: 'line', source: 'road',
    filter: ['==', ['get', 'cls'], 'rail'],
    paint: { 'line-color': '#7a6a52', 'line-width': 1, 'line-dasharray': [4, 3], 'line-opacity': 0.6 },
  });

  /* 경계 */
  map.addLayer({
    id: 'boundary-line', type: 'line', source: 'bnd',
    paint: { 'line-color': 'rgba(150,205,255,.22)', 'line-width': 1.2, 'line-dasharray': [3, 2.6] },
  });

  /* 그림자 */
  map.addSource('shadow', {
    type: 'geojson',
    data: state.shadows,
    tolerance: 1.2, buffer: 16, maxzoom: 15,
  });
  map.addLayer({
    id: 'shadow', type: 'fill', source: 'shadow',
    filter: ['<', ['get', 'eyear'], START_YEAR],
    paint: { 'fill-color': '#0a0f16', 'fill-opacity': 0.3 },
  });

  /* 건물 */
  map.addSource('bld', {
    type: 'geojson', data: state.buildings, maxzoom: 14, tolerance: 0.8, buffer: 64,
  });
  const heightExpr = ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]];
  map.addLayer({
    id: 'bld-old', type: 'fill-extrusion', source: 'bld',
    filter: ['<=', ['get', 'eyear'], START_YEAR],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': ['to-color', ['get', 'rc']],
      'fill-extrusion-opacity': 0.94,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  map.addLayer({
    id: 'bld-fresh', type: 'fill-extrusion', source: 'bld',
    filter: freshFilter(START_YEAR - 2, START_YEAR),
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': '#c0a173',
      'fill-extrusion-opacity': 0.96,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  map.addLayer({
    id: 'bld-new', type: 'fill-extrusion', source: 'bld',
    filter: ['==', ['get', 'eyear'], -1],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': '#d0aa78',
      'fill-extrusion-opacity': 0.96,
      'fill-extrusion-vertical-gradient': true,
    },
  });

  /* 옥탑 — 고층·아파트의 2단 압출 */
  map.addSource('roof', { type: 'geojson', data: state.roofs, tolerance: 0.6, maxzoom: 15 });
  map.addLayer({
    id: 'roof', type: 'fill-extrusion', source: 'roof',
    filter: ['<=', ['get', 'eyear'], START_YEAR],
    paint: {
      'fill-extrusion-height': ['max', 1, ['*', ['get', 'ht'], HEIGHT_SCALE]],
      'fill-extrusion-base': ['max', 0.8, ['*', ['get', 'hb'], HEIGHT_SCALE]],
      'fill-extrusion-color': ROOF_COLOR,
      'fill-extrusion-opacity': 0.98,
      'fill-extrusion-vertical-gradient': true,
    },
  });

  /* 인프라 */
  map.addSource('infra', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'infra-glow', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 11],
      'line-blur': 8, 'line-opacity': 0.3,
    },
  });
  map.addLayer({
    id: 'infra-line', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.1, 15, 3],
      'line-opacity': 0.9,
    },
  });

  map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'sel-line', type: 'line', source: 'sel',
    paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.85 },
  });

  const onLeave = () => { map.getCanvas().style.cursor = ''; };
  for (const layer of ['bld-old', 'bld-fresh', 'bld-new']) {
    map.on('mousemove', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, onLeave);
    map.on('click', layer, (e) => {
      showBuildingPopup(e);
      const f = e.features && e.features[0];
      if (f && f.geometry) {
        const sel = map.getSource('sel');
        if (sel) sel.setData({ type: 'Feature', properties: {}, geometry: f.geometry });
      }
    });
  }
}

/* ---------------- 부트 ---------------- */
const mapReady = new Promise((res) => {
  if (map.isStyleLoaded()) return res();
  map.once('load', res);
  setTimeout(res, 9000);
});

async function boot() {
  try {
    state.stats = await getJSON('../data/stats.json');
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

  let rec = { features: [] };
  let infra = { features: [] };
  let landuse = { features: [] };
  let roads = { features: [] };
  let roofs = { features: [] };
  let shadows = { features: [] };
  try { rec = await getJSON('../data/gunsan_reclamation.geojson'); } catch (e) { console.warn('rec', e); }
  try { infra = await getJSON('../data/gunsan_infra.geojson'); } catch (e) { console.warn('infra', e); }
  try { landuse = await getJSON('../data/v4_landuse.geojson'); } catch (e) { console.warn('landuse', e); }
  try { roads = await getJSON('../data/v4_roads.geojson'); } catch (e) { console.warn('roads', e); }
  try { roofs = await getJSON('../data/v4_roofs.geojson'); } catch (e) { console.warn('roofs', e); }
  try { shadows = await getJSON('../data/v4_shadows.geojson'); } catch (e) { console.warn('shadows', e); }

  state.recFeatures = rec.features || [];
  state.infraFeatures = infra.features || [];
  state.landuse = landuse.features || [];
  state.roads = roads.features || [];
  state.roofs = roofs;
  state.shadows = shadows;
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
    $('#loadHint').textContent = '../data/ 폴더의 GeoJSON을 확인해 주세요.';
    console.error(e);
    return;
  }
  state.buildings = geojson;

  await mapReady;
  try {
    await addLayers();
  } catch (e) {
    console.error('layer build failed', e);
  }

  setMode('sat', { silent: true });
  applyYear(START_YEAR, { animate: false, instant: true, forceSnap: true });
  buildLegend();
  buildInfraLabels();
  applyMood(CHAPTERS[0]);
  updateHud(START_YEAR);
  setCamLock(false, { silent: true });
  setBadge();

  const hideLoading = () => {
    const el = $('#loading');
    if (!el || el.classList.contains('is-done')) return;
    el.classList.add('is-done');
    setTimeout(() => { const e2 = $('#loading'); if (e2) e2.style.display = 'none'; }, 700);
    setTimeout(startCinema, 720);
  };
  map.once('render', () => setTimeout(hideLoading, 200));
  setTimeout(hideLoading, 7000);
}

/* ---------------- 첫 시네마틱 ---------------- */
function startCinema() {
  if (state.autoStarted) return;
  if (state.free && state.year !== START_YEAR) return;
  state.autoStarted = true;
  state.free = false;
  state.phase = 'chapter';
  state.year = START_YEAR;
  applyYear(START_YEAR, { animate: false, instant: true, forceSnap: true });
  state.chapterIndex = -1;
  if (!state.camLock) map.jumpTo({ center: [126.7130, 35.9860], zoom: 13.6, pitch: 45, bearing: -18 });
  setTimeout(() => {
    if (!state.autoStarted) return;
    startPlay({ duration: 4400 });
  }, 420);
}

/* ---------------- 검수용 읽기 훅 ---------------- */
window.__gunsan = {
  map, state, applyYear, setMode, enterChapter, startPlay, stopPlay, stepYear, setCamLock,
  snapYear, era: () => eraAt(state.snap).id,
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
  camera: () => ({ center: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }),
  photo: () => state.photo,
  maskFraction: () => {
    let n = 0;
    for (const f of state.landuse) {
      if (f.properties.kind !== 'urban') continue;
      if (f.properties.dev > state.snap + 2) n++;
    }
    return n;
  },
  landuseCount: () => state.landuse.length,
  info: () => ({
    playing: state.playing, free: state.free, camLock: state.camLock, year: state.year,
    snap: state.snap, era: eraAt(state.snap).id, photo: state.photo,
    chapter: state.chapterIndex, phase: state.phase, autoStarted: state.autoStarted,
    mode: state.mode, speed: state.speed, playGen,
    recVisible: Object.keys(window.__gunsan.recVisible()).length,
    mask: window.__gunsan.maskFraction(),
  }),
  showFinale: (mode = 'sat', instant = true) => {
    stopPlay();
    state.free = true;
    state.phase = 'finale';
    state.year = END_YEAR;
    setMode(mode, { silent: true });
    flyToFinale(instant);
    applyYear(END_YEAR, { animate: false, instant: true, forceSnap: true });
  },
};

boot().catch((err) => {
  console.error(err);
  const hint = $('#loadHint');
  if (hint) hint.textContent = '오류: ' + err.message;
});
