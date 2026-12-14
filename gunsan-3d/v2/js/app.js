/* ============================================================
   군산 3D 타임맵 Pro · 1899 — 2026
   - 실제 OSM 건물 27,548채 + Esri 위성영상 + MapLibre GL 3D
   - 페이지를 열면 1899년부터 자동 시네마틱 재생
   - 단일 GeoJSON 소스 + 연도 필터 + 높이 보간 (깜빡임 없음)
   - 사용자가 드래그·줌·클릭하면 즉시 자유 탐색으로 양보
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
    line: '금강 하구에 항구가 열리고, 격자 골목과 붉은 벽돌 창고가 들어섭니다.',
    cam: { center: [126.7101, 35.9880], zoom: 15.05, pitch: 60, bearing: -26 },
    sky: { 'sky-color': '#2a2230', 'horizon-color': '#8a5f46', 'fog-color': '#5e4436',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#ffe6c4', intensity: 0.5, position: [1.15, 132, 44] },
  },
  {
    from: 1946, to: 1969, pace: 210, accent: '#a8b3c1',
    label: '전후 복구', title: '전후 복구와 원도심 재건',
    line: '전쟁의 자국 위로 낮은 벽돌집이 다시 올라갑니다.',
    cam: { center: [126.7102, 35.9870], zoom: 14.85, pitch: 60, bearing: 8 },
    sky: { 'sky-color': '#242c34', 'horizon-color': '#6c7c8c', 'fog-color': '#4e5c6a',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.22 },
    light: { anchor: 'viewport', color: '#e6eef8', intensity: 0.46, position: [1.1, 120, 52] },
  },
  {
    from: 1970, to: 1989, pace: 200, accent: '#f07b3f',
    label: '산업화 · 나운 태동', title: '산업단지와 첫 아파트 시대',
    line: '산업단지의 불빛, 나운동에 처음으로 대단위 아파트가 섭니다.',
    cam: { center: [126.7004, 35.9666], zoom: 13.95, pitch: 58, bearing: -38 },
    sky: { 'sky-color': '#2c211c', 'horizon-color': '#8d5a3c', 'fog-color': '#5f4030',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#ffd9ae', intensity: 0.5, position: [1.2, 126, 48] },
  },
  {
    from: 1990, to: 1999, pace: 300, accent: '#2ec27e',
    label: '택지개발', title: '조촌 · 나운 택지개발',
    line: '택지가 열리고, 도시의 살림이 넓어집니다.',
    cam: { center: [126.7210, 35.9664], zoom: 14.1, pitch: 58, bearing: 16 },
    sky: { 'sky-color': '#1e2c28', 'horizon-color': '#547a68', 'fog-color': '#3f5a4e',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.22 },
    light: { anchor: 'viewport', color: '#e8f6ee', intensity: 0.46, position: [1.05, 118, 54] },
  },
  {
    from: 2000, to: 2014, pace: 270, accent: '#3d9bfd',
    label: '신도심', title: '수송 · 미장 신도심 확장',
    line: '수송·미장으로 도시의 무게중심이 옮겨갑니다.',
    cam: { center: [126.7278, 35.9600], zoom: 14.15, pitch: 58, bearing: 28 },
    sky: { 'sky-color': '#1b2a3d', 'horizon-color': '#4d7099', 'fog-color': '#3b5573',
           'fog-ground-blend': 0.15, 'horizon-fog-blend': 0.32, 'sky-horizon-blend': 0.44,
           'atmosphere-blend': 0.24 },
    light: { anchor: 'viewport', color: '#dcebff', intensity: 0.48, position: [1.1, 122, 50] },
  },
  {
    from: 2015, to: 2026, pace: 380, accent: '#ff5fa2',
    label: '새만금 · 현대', title: '새만금과 현대 군산',
    line: '새만금과 군산항, 서쪽 바다가 새 무대가 됩니다.',
    cam: { center: [126.6605, 35.9525], zoom: 12.7, pitch: 56, bearing: -14 },
    sky: { 'sky-color': '#2a1d2f', 'horizon-color': '#8a5478', 'fog-color': '#5c4260',
           'fog-ground-blend': 0.16, 'horizon-fog-blend': 0.34, 'sky-horizon-blend': 0.46,
           'atmosphere-blend': 0.26 },
    light: { anchor: 'viewport', color: '#f6e9f3', intensity: 0.52, position: [1.18, 130, 46] },
  },
];
CHAPTERS.forEach((c, i) => { c.index = i; c.range = `${c.from} – ${c.to}`; });

const FINALE = {
  index: -1, accent: '#ff9ec7', label: '2026 군산 도심', title: '지금, 2026년의 군산',
  line: '지금 남은 27,548채가 그린 군산의 시간.',
  cam: { center: [126.7215, 35.9655], zoom: 14.35, pitch: 58, bearing: 20 },
  sky: { 'sky-color': '#221a2c', 'horizon-color': '#7b5478', 'fog-color': '#4e3a52',
         'fog-ground-blend': 0.18, 'horizon-fog-blend': 0.36, 'sky-horizon-blend': 0.48,
         'atmosphere-blend': 0.28 },
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.56, position: [1.15, 128, 48] },
};

const ERA_COLOR = ['step', ['get', 'year'], '#ffc978',
  1946, '#c9d5e3', 1970, '#ff9a5c', 1990, '#43d99a', 2000, '#5cb0ff', 2015, '#ff7ab5'];
const ERA_COLOR_SAT = ['step', ['get', 'year'], '#f0c98f',
  1946, '#bcc9d8', 1970, '#eda578', 1990, '#86cfa9', 2000, '#8fbae8', 2015, '#e8a3c4'];

const ZONE_VIEWS = {
  all:      { center: [126.7128, 35.9740], zoom: 12.55, pitch: 54, bearing: -20, label: '군산 전역' },
  oldtown:  { center: [126.7095, 35.9895], zoom: 15.1,  pitch: 58, bearing: -18, label: '원도심·근대역사지구' },
  naun:     { center: [126.6980, 35.9600], zoom: 14.7,  pitch: 58, bearing: -32, label: '나운·은파호수공원' },
  jochon:   { center: [126.7380, 35.9700], zoom: 14.8,  pitch: 58, bearing: 12,  label: '조촌·시청 행정타운' },
  susong:   { center: [126.7245, 35.9620], zoom: 14.9,  pitch: 58, bearing: 24,  label: '수송·미장 신도심' },
  port:     { center: [126.6500, 35.9580], zoom: 12.7,  pitch: 56, bearing: -14, label: '군산항·새만금' },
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
  speed: 1,
  mode: 'sat',
  stats: null,
  byYear: {},
  cum: {},
  buildings: null,
  chapterIndex: 0,
  phase: 'chapter',      // 'chapter' | 'finale'
  free: false,           // 사용자가 카메라를 가져갔는가
  uiHidden: false,
  autoStarted: false,
  pace: 220,
  animId: null,
  playTimer: null,
  driftTimer: null,
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------------- 지도 스타일 ---------------- */
function baseStyle() {
  return {
    version: 8,
    name: 'gunsan-timemap-pro',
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
      // 다크 뷰에서 시 경계 밖이 검은 구멍처럼 보이지 않도록 까는 넓은 지면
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
          'raster-brightness-min': 0.02, 'raster-saturation': 0.10, 'raster-contrast': 0.07,
        },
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

const isNarrow = window.matchMedia('(max-width: 760px)').matches;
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
function syncLandmarks() {
  const show = map.getZoom() >= 13.3;
  for (const el of landmarkEls) el.style.display = show ? '' : 'none';
}
map.on('zoom', syncLandmarks);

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
  map.easeTo({ bearing: b + 7, duration: 7000, easing: linear, essential: true });
  state.driftTimer = setTimeout(drift, 7000);
}

function flyToCam(cam, duration) {
  map.stop();
  map.flyTo({
    center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing,
    duration, curve: 1.38, easing: easeInOutCubic, essential: true,
  });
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
  } else {
    flyToCam(ch.cam, duration);
    if (state.playing) scheduleDrift(duration + 700);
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
    flyToCam(FINALE.cam, 4200);
    if (state.playing) scheduleDrift(5000);
  }
  updateHud(state.year);
}

/* ---------------- HUD ---------------- */
let lastHudChapter = -2;
function updateHud(y) {
  const finale = state.phase === 'finale';
  const ch = finale ? FINALE : chapterAt(y);
  $('#hudChapter').textContent = finale
    ? 'FINALE · 2026 군산 도심'
    : `CHAPTER ${String(ch.index + 1).padStart(2, '0')} · ${ch.label}`;
  $('#hudTitle').textContent = ch.title;
  $('#hudLine').textContent = ch.line;
  $('#hudYear').textContent = String(y);
  $('#hudCount').textContent = fmt(cumulative(y));
  const d = state.byYear[y] || 0;
  $('#hudDelta').textContent = d > 0 ? `+${fmt(d)}` : '';
  document.documentElement.style.setProperty('--era', ch.accent);
  const key = finale ? 99 : ch.index;
  if (key !== lastHudChapter) {
    lastHudChapter = key;
    $('#srStatus').textContent = finale
      ? 'FINALE. 2026 군산 도심. 지금, 2026년의 군산.'
      : `CHAPTER ${ch.index + 1}. ${ch.label}. ${ch.title}`;
  }
}

/* ---------------- 연도 반영 (단일 소스 · 깜빡임 없음) ---------------- */
function setYearFilters(y) {
  cancelAnimationFrame(state.animId);
  if (!map.getLayer('bld-old')) return;
  map.setFilter('bld-old', ['<=', ['get', 'year'], y]);
  map.setFilter('bld-new', ['==', ['get', 'year'], -1]);
  map.setPaintProperty('bld-new', 'fill-extrusion-height', ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]]);
}

function animateRise(prev, y) {
  if (!map.getLayer('bld-new')) { setYearFilters(y); return; }
  const lo = prev + 1;
  cancelAnimationFrame(state.animId);
  map.setFilter('bld-old', ['<=', ['get', 'year'], prev]);
  map.setFilter('bld-new', ['all', ['>=', ['get', 'year'], lo], ['<=', ['get', 'year'], y]]);

  const dur = clamp(state.pace * 0.92, 150, 380);
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    map.setPaintProperty('bld-new', 'fill-extrusion-height',
      ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE * Math.max(0.001, e)]]);
    if (p < 1) {
      state.animId = requestAnimationFrame(tick);
    } else {
      map.setFilter('bld-old', ['<=', ['get', 'year'], y]);
      map.setFilter('bld-new', ['==', ['get', 'year'], -1]);
      map.setPaintProperty('bld-new', 'fill-extrusion-height',
        ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]]);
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

  const animate = opts.animate !== false && y > prev && y - prev <= 3;
  if (animate) animateRise(prev, y);
  else setYearFilters(y);
}

/* ---------------- 재생 ---------------- */
function setPlayBtn() {
  const btn = $('#btn-play');
  btn.classList.toggle('is-playing', state.playing);
  btn.setAttribute('aria-pressed', String(state.playing));
  btn.setAttribute('aria-label', state.playing ? '시네마틱 일시정지' : '시네마틱 재생');
}

let playGen = 0;

function startPlay(opts = {}) {
  playGen += 1;
  const gen = playGen;
  state.playGen = gen;
  if (state.year >= END_YEAR) {
    state.phase = 'chapter';
    applyYear(START_YEAR, { animate: false });
  }
  state.free = false;
  state.playing = true;
  setPlayBtn();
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
      toast('127년 재생 완료 · ↺ 로 다시 보기', 3400);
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
  clearTimeout(state.playTimer);
  clearTimeout(state.driftTimer);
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
  applyYear(START_YEAR, { animate: false });
  startPlay({ duration: 3000 });
}

/* ---------------- 자유 탐색 양보 ---------------- */
function yieldToUser() {
  clearTimeout(state.driftTimer);
  if (state.free) return;
  state.free = true;
  if (state.playing) {
    stopPlay();
    toast('자유 탐색 · ▶ 를 누르면 이어서 재생합니다', 2800);
  } else {
    toast('자유 탐색', 1400);
  }
}

map.on('dragstart', yieldToUser);
map.on('wheel', yieldToUser);
map.on('touchstart', yieldToUser);
map.on('click', yieldToUser);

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
    map.setPaintProperty(id, 'fill-extrusion-color', colorExpr);
    map.setPaintProperty(id, 'fill-extrusion-opacity', opExpr);
  }
  if (sat) fadeRaster(1); else fadeRaster(0);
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

  const html = `
    <div class="pop-era" style="background:${era.accent}">${escapeHtml(era.label)}</div>
    <h3 class="pop-name">${escapeHtml(name)}</h3>
    <p class="pop-zone">${escapeHtml(p.zone_name || '')}</p>
    <dl class="pop-grid">
      <dt>용도</dt><dd>${escapeHtml(useTxt)}</dd>
      <dt>높이</dt><dd>${p.h_src === 'osm' ? '' : '약 '}${p.h} m <span>(${hSrc})</span></dd>
      <dt>층수</dt><dd>${p.lv_src === 'osm' ? '' : '약 '}${p.lv}층 <span>(${lvSrc})</span></dd>
      <dt>연도</dt><dd>${p.year}년 <span>(${ySrc})</span></dd>
      <dt>바닥면적</dt><dd>약 ${fmt(p.area)} ㎡</dd>
    </dl>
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
  if (state.playing) stopPlay();
  else startPlay();
});

$('#btn-restart').addEventListener('click', restartPlay);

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

$('#yearRange').addEventListener('input', (ev) => {
  stopPlay();
  state.free = true;
  state.phase = 'chapter';
  applyYear(Number(ev.target.value), { animate: true });
});

$('#view-sat').addEventListener('click', () => setMode('sat'));
$('#view-dark').addEventListener('click', () => setMode('dark'));

$('#zoneSelect').addEventListener('change', (ev) => {
  const z = ev.target.value;
  const v = ZONE_VIEWS[z];
  if (!v) return;
  stopPlay();
  state.free = true;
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
    return;
  }
  if (e.key === 'Escape') {
    openModal(false);
    $('#legendPop').hidden = true;
    $('#btn-legend').setAttribute('aria-expanded', 'false');
    return;
  }
  if (e.key === 'ArrowRight') { stopPlay(); state.free = true; applyYear(state.year + 1); }
  else if (e.key === 'ArrowLeft') { stopPlay(); state.free = true; applyYear(state.year - 1); }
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

  map.addSource('bld', { type: 'geojson', data: geojson, maxzoom: 14, tolerance: 0.8, buffer: 64 });

  const heightExpr = ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE]];

  map.addLayer({
    id: 'bld-old', type: 'fill-extrusion', source: 'bld',
    filter: ['<=', ['get', 'year'], START_YEAR],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': ERA_COLOR,
      'fill-extrusion-opacity': 0.86,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  // 새로 등장한 건물 — 따뜻한 하이라이트로 솟아오름
  map.addLayer({
    id: 'bld-new', type: 'fill-extrusion', source: 'bld',
    filter: ['==', ['get', 'year'], -1],
    paint: {
      'fill-extrusion-height': heightExpr,
      'fill-extrusion-base': 0,
      'fill-extrusion-color': '#fff2d6',
      'fill-extrusion-opacity': 0.98,
      'fill-extrusion-vertical-gradient': true,
    },
  });

  map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'sel-line', type: 'line', source: 'sel',
    paint: { 'line-color': '#ffffff', 'line-width': 2.2, 'line-opacity': 0.9 },
  });

  const onLeave = () => { map.getCanvas().style.cursor = ''; };
  for (const layer of ['bld-old', 'bld-new']) {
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

  setMode('sat', { silent: true });
  applyYear(START_YEAR, { animate: false });
  buildLegend();
  applyMood(CHAPTERS[0]);
  updateHud(START_YEAR);

  const hideLoading = () => {
    const el = $('#loading');
    if (!el || el.classList.contains('is-done')) return;
    el.classList.add('is-done');
    setTimeout(() => { const e2 = $('#loading'); if (e2) e2.style.display = 'none'; }, 700);
    setTimeout(startCinema, 720);
  };
  map.once('render', () => setTimeout(hideLoading, 200));
  map.on('load', () => setMode(state.mode, { silent: true }));
  setTimeout(hideLoading, 5000);
}

/* ---------------- 첫 시네마틱 ---------------- */
function startCinema() {
  if (state.autoStarted) return;
  // 사용자가 먼저 지도를 잡았으면(자유 탐색·연도 이동·권역 이동) 자동 재생을 시작하지 않는다
  if (state.free) return;
  state.autoStarted = true;
  state.free = false;
  state.phase = 'chapter';
  state.year = START_YEAR;
  applyYear(START_YEAR, { animate: false });
  state.chapterIndex = -1;
  map.jumpTo({ center: [126.7134, 35.9778], zoom: 12.9, pitch: 40, bearing: -12 });
  setTimeout(() => {
    if (!state.autoStarted) return;
    startPlay({ duration: 4600 });
  }, 420);
}

/* ---------------- 검수용 읽기 훅 ---------------- */
window.__gunsan = {
  map, state, applyYear, setMode, enterChapter, startPlay, stopPlay,
  ready: () => !!(state.buildings && map.getLayer('bld-old')),
  buildingCount: () => (state.buildings ? state.buildings.features.length : 0),
  shownCount: () => cumulative(state.year),
  info: () => ({
    playing: state.playing, free: state.free, year: state.year,
    chapter: state.chapterIndex, phase: state.phase, autoStarted: state.autoStarted,
    mode: state.mode, speed: state.speed, playGen: playGen,
  }),
  showFinale: (mode = 'sat', instant = true) => {
    stopPlay();
    state.free = true;
    state.phase = 'finale';
    state.year = END_YEAR;
    setMode(mode, { silent: true });
    flyToFinale(instant);
    applyYear(END_YEAR, { animate: false });
  },
};

boot().catch((err) => {
  console.error(err);
  const hint = $('#loadHint');
  if (hint) hint.textContent = '오류: ' + err.message;
});
