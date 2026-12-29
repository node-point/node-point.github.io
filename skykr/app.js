'use strict';

/* ==========================================================================
   SKYKR — 글로벌 하늘 레이더
   Dark cockpit PWA · 내장 Natural Earth 벡터 지도 기본(외부 타일 요청 0) + 선택적 사용자 타일 + Leaflet/자체 엔진
   데이터: adsb.fi / adsb.lol / OpenSky Network — 비상업 개인용
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. CONFIG — Worker URL만 넣으면 실제 ADS-B LIVE 모드로 전환됩니다.
   -------------------------------------------------------------------------- */
const CONFIG = Object.freeze({
  // 예: 'https://skykr-radar.your-name.workers.dev' (배포 후 설정 모달에서도 입력 가능)
  WORKER_URL: '',
  DEFAULT_CENTER: [36.10, 127.55],
  DEFAULT_DIST_NM: 220,             // Worker 기본값(하위 호환)
  LIVE_DIST_NM: 250,                // LIVE 조회 반경 — 지도 중심 기준 250NM(약 463km)
  LIVE_REFETCH_MIN_MOVE_KM: 80,     // 지도 이동 거리 ≥80km일 때만 자동 재조회
  LIVE_REFETCH_DEBOUNCE_MS: 800,    // 드래그·이동 종료 후 디바운스
  LIVE_REFETCH_MIN_INTERVAL_MS: 3000, // 연속 이동 시 Rate limit 보호(최소 재조회 간격)
  DATA_TIMEOUT_MS: 9000,
  WORKER_CACHE_SECONDS: 15,
  /* v2.0 전 세계 OpenSky 모드 */
  GLOBAL_DATA_TIMEOUT_MS: 16000,     // 전 세계 응답(수 MB) 타임아웃
  GLOBAL_CACHE_SECONDS: 30,           // Worker Edge Cache TTL
  GLOBAL_POLL_SEC: 30,                // 글로벌 모드 기본 갱신 주기(초)
  GLOBAL_BACKOFF_MIN_SEC: 60,         // 429 등 실패 시 자동 백오프(최소)
  GLOBAL_BACKOFF_MAX_SEC: 120,        // 429 등 실패 시 자동 백오프(최대)
  HIT_RADIUS_PX: 16,                  // 항공기 클릭·호버 판정 반경(px)
  STORAGE_KEY: 'skykr-settings-v1',
  VERSION: '2.3.0',
  MIN_ZOOM: 0.5,
  MAX_ZOOM: 10.6,
  /* v2.2: 이 줌 미만(세계·대륙 뷰)에서는 한반도 전용 KOREA FIR · 동심원 · RDR · NM 라벨을 자동 숨김 */
  DETAIL_ZOOM: 5.2,
  AIRPORT_TAG_MIN_ZOOM: 4.0,   // 이 줌 이상에서 공항 배지(코드+이름) 표시
  AIRPORT_DOT_MIN_ZOOM: 3.4,   // 3.4~4.0 미만은 허브 공항 점만 표시(그 미만은 숨김)
});
window.SKYKR_CONFIG = CONFIG;

/* 화면·모달·Worker가 공유하는 고정 안내 문구 (운항·안전 면책 / 프라이버시) */
const SAFETY_DISCLAIMER = '참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다';
const PRIVACY_NOTICE = '위치·개인정보 서버 수집 없음(브라우저 로컬 저장만)';

const DEFAULT_SETTINGS = Object.freeze({
  workerUrl: CONFIG.WORKER_URL || '',
  unit: 'kt',
  refreshSec: 30,
  liveMode: 'global',   // 'global' = 전 세계 OpenSky 전체 | 'region' = 지도 중심 250NM
  sweep: true,
  rings: true,
  airspace: true,
  tileUrl: '',          // 비어 있으면 내장 벡터 지도(기본) · 사용자가 직접 넣은 타일 URL 템플릿만 외부 요청
});

const EMERGENCY_SQUAWKS = ['7500', '7600', '7700'];
const EMERGENCY_COLOR = '#EF4444';
const UNKNOWN_COLOR = '#94A3B8';

const ALT_BANDS = Object.freeze({
  low: { id: 'low', label: '저고도', color: '#34D399', min: 0, max: 10000 },
  mid: { id: 'mid', label: '중고도', color: '#FBBF24', min: 10000, max: 25000 },
  cruise: { id: 'cruise', label: '순항', color: '#38BDF8', min: 25000, max: Infinity },
});

const AIRPORTS = Object.freeze([
  // 대한민국
  { code: 'ICN', name: '인천', en: 'Incheon Intl', lat: 37.4602, lon: 126.4407, region: 'kr', hub: true },
  { code: 'GMP', name: '김포', en: 'Gimpo', lat: 37.5583, lon: 126.7906, region: 'kr' },
  { code: 'CJU', name: '제주', en: 'Jeju', lat: 33.5104, lon: 126.4914, region: 'kr' },
  { code: 'PUS', name: '김해', en: 'Gimhae', lat: 35.1795, lon: 128.9382, region: 'kr' },
  { code: 'KUV', name: '군산', en: 'Gunsan', lat: 35.9038, lon: 126.6159, region: 'kr', home: true },
  { code: 'TAE', name: '대구', en: 'Daegu', lat: 35.8941, lon: 128.6589, region: 'kr' },
  { code: 'KWJ', name: '광주', en: 'Gwangju', lat: 35.1264, lon: 126.8088, region: 'kr' },
  // 글로벌 주요 허브
  { code: 'HND', name: '도쿄 하네다', en: 'Tokyo Haneda', lat: 35.5494, lon: 139.7798, region: 'global', hub: true },
  { code: 'NRT', name: '도쿄 나리타', en: 'Tokyo Narita', lat: 35.7720, lon: 140.3929, region: 'global', hub: true },
  { code: 'KIX', name: '오사카 간사이', en: 'Osaka Kansai', lat: 34.4347, lon: 135.2329, region: 'global' },
  { code: 'PEK', name: '베이징', en: 'Beijing Capital', lat: 40.0799, lon: 116.6031, region: 'global' },
  { code: 'PVG', name: '상하이 푸둥', en: 'Shanghai Pudong', lat: 31.1443, lon: 121.8083, region: 'global', hub: true },
  { code: 'HKG', name: '홍콩', en: 'Hong Kong', lat: 22.3080, lon: 113.9185, region: 'global', hub: true },
  { code: 'TPE', name: '타이베이', en: 'Taipei Taoyuan', lat: 25.0777, lon: 121.2328, region: 'global' },
  { code: 'BKK', name: '방콕 수완나품', en: 'Bangkok Suvarnabhumi', lat: 13.6900, lon: 100.7501, region: 'global', hub: true },
  { code: 'SIN', name: '싱가포르 창이', en: 'Singapore Changi', lat: 1.3644, lon: 103.9915, region: 'global', hub: true },
  { code: 'DXB', name: '두바이', en: 'Dubai Intl', lat: 25.2532, lon: 55.3657, region: 'global', hub: true },
  { code: 'LHR', name: '런던 히스로', en: 'London Heathrow', lat: 51.4700, lon: -0.4543, region: 'global', hub: true },
  { code: 'CDG', name: '파리 샤를드골', en: 'Paris Charles de Gaulle', lat: 49.0097, lon: 2.5479, region: 'global', hub: true },
  { code: 'FRA', name: '프랑크푸르트', en: 'Frankfurt', lat: 50.0379, lon: 8.5622, region: 'global' },
  { code: 'JFK', name: '뉴욕 JFK', en: 'New York JFK', lat: 40.6413, lon: -73.7781, region: 'global', hub: true },
  { code: 'LAX', name: '로스앤젤레스', en: 'Los Angeles', lat: 33.9416, lon: -118.4085, region: 'global', hub: true },
  { code: 'SFO', name: '샌프란시스코', en: 'San Francisco', lat: 37.6213, lon: -122.3790, region: 'global' },
  { code: 'ORD', name: '시카고', en: "Chicago O'Hare", lat: 41.9742, lon: -87.9073, region: 'global' },
  { code: 'SYD', name: '시드니', en: 'Sydney', lat: -33.9399, lon: 151.1753, region: 'global', hub: true },
]);

const AIRPORTS_BY_CODE = Object.fromEntries(AIRPORTS.map((a) => [a.code, a]));
const KUV_ORIGIN = AIRPORTS_BY_CODE.KUV;

const AIRLINES = Object.freeze({
  KAL: { ko: '대한항공', en: 'Korean Air', color: '#6EA8FE' },
  AAR: { ko: '아시아나항공', en: 'Asiana Airlines', color: '#F87171' },
  JNA: { ko: '진에어', en: 'Jin Air', color: '#84CC16' },
  TWB: { ko: '티웨이항공', en: "T'way Air", color: '#F472B6' },
  JJA: { ko: '제주항공', en: 'Jeju Air', color: '#FB923C' },
  ABL: { ko: '에어부산', en: 'Air Busan', color: '#38BDF8' },
  ESR: { ko: '이스타항공', en: 'Eastar Jet', color: '#A78BFA' },
  ASV: { ko: '에어서울', en: 'Air Seoul', color: '#2DD4BF' },
  APZ: { ko: '에어프레미아', en: 'Air Premia', color: '#C084FC' },
  AIH: { ko: '에어인천', en: 'Air Incheon', color: '#34D399' },
  EOK: { ko: '에어로케이', en: 'Aero K', color: '#FACC15' },
  ANA: { ko: '전일본공수', en: 'All Nippon Airways', color: '#3B82F6' },
  JAL: { ko: '일본항공', en: 'Japan Airlines', color: '#F87171' },
  THA: { ko: '타이항공', en: 'Thai Airways', color: '#C084FC' },
  SIA: { ko: '싱가포르항공', en: 'Singapore Airlines', color: '#FBBF24' },
  CPA: { ko: '캐세이퍼시픽', en: 'Cathay Pacific', color: '#2DD4BF' },
  BAW: { ko: '영국항공', en: 'British Airways', color: '#60A5FA' },
  AFR: { ko: '에어프랑스', en: 'Air France', color: '#818CF8' },
  DLH: { ko: '루프트한자', en: 'Lufthansa', color: '#FACC15' },
  DAL: { ko: '델타항공', en: 'Delta Air Lines', color: '#FB7185' },
  AAL: { ko: '아메리칸항공', en: 'American Airlines', color: '#94A3B8' },
  UAL: { ko: '유나이티드항공', en: 'United Airlines', color: '#38BDF8' },
  UAE: { ko: '에미레이트항공', en: 'Emirates', color: '#F97316' },
  /* v2.2: 글로벌 DEMO 확장 항공사 */
  IBE: { ko: '이베리아항공', en: 'Iberia', color: '#F87171' },
  ITY: { ko: 'ITA항공', en: 'ITA Airways', color: '#60A5FA' },
  KLM: { ko: 'KLM', en: 'KLM Royal Dutch Airlines', color: '#38BDF8' },
  THY: { ko: '터키항공', en: 'Turkish Airlines', color: '#EF4444' },
  ACA: { ko: '에어캐나다', en: 'Air Canada', color: '#F87171' },
  AMX: { ko: '아에로멕시코', en: 'Aeromexico', color: '#FBBF24' },
  TAM: { ko: 'LATAM 브라질', en: 'LATAM Brasil', color: '#F472B6' },
  ARG: { ko: '아르헨티나항공', en: 'Aerolineas Argentinas', color: '#60A5FA' },
  LAN: { ko: 'LATAM 칠레', en: 'LATAM Chile', color: '#818CF8' },
  SAA: { ko: '남아프리카항공', en: 'South African Airways', color: '#FBBF24' },
  KQA: { ko: '케냐항공', en: 'Kenya Airways', color: '#EF4444' },
  ETH: { ko: '에티오피아항공', en: 'Ethiopian Airlines', color: '#34D399' },
  MSR: { ko: '이집트항공', en: 'EgyptAir', color: '#38BDF8' },
  RAM: { ko: '로얄에어모로코', en: 'Royal Air Maroc', color: '#F87171' },
  QTR: { ko: '카타르항공', en: 'Qatar Airways', color: '#A78BFA' },
  SVA: { ko: '사우디아항공', en: 'Saudia', color: '#34D399' },
  AIC: { ko: '에어인디아', en: 'Air India', color: '#FB7185' },
  IGO: { ko: '인디고', en: 'IndiGo', color: '#60A5FA' },
  MAS: { ko: '말레이시아항공', en: 'Malaysia Airlines', color: '#38BDF8' },
  GIA: { ko: '가루다인도네시아', en: 'Garuda Indonesia', color: '#2DD4BF' },
  PAL: { ko: '필리핀항공', en: 'Philippine Airlines', color: '#818CF8' },
  EVA: { ko: '에바항공', en: 'EVA Air', color: '#34D399' },
  CES: { ko: '중국동방항공', en: 'China Eastern', color: '#60A5FA' },
  CCA: { ko: '중국국제항공', en: 'Air China', color: '#F87171' },
  CSN: { ko: '중국남방항공', en: 'China Southern', color: '#38BDF8' },
  QFA: { ko: '콴타스', en: 'Qantas', color: '#F87171' },
  ANZ: { ko: '에어뉴질랜드', en: 'Air New Zealand', color: '#2DD4BF' },
});

const AIRCRAFT_TYPES = Object.freeze({
  B739: 'Boeing 737-900',
  B738: 'Boeing 737-800',
  B38M: 'Boeing 737 MAX 8',
  B737: 'Boeing 737-700',
  B772: 'Boeing 777-200ER',
  B789: 'Boeing 787-9',
  A321: 'Airbus A321neo',
  A320: 'Airbus A320',
  A333: 'Airbus A330-300',
  E190: 'Embraer E190',
  AT76: 'ATR 72-600',
  DH8D: 'Bombardier Q400',
  C172: 'Cessna 172',
  A359: 'Airbus A350-900',
  B77W: 'Boeing 777-300ER',
  A20N: 'Airbus A320neo',
  B788: 'Boeing 787-8',
});

const PRESETS = Object.freeze({
  /* 한반도 */
  all: { label: '한반도 전체', center: CONFIG.DEFAULT_CENTER, zoomDesktop: 6.55, zoomMobile: 6.15 },
  seoul: { label: '인천·김포', center: [37.28, 126.55], zoomDesktop: 8.25, zoomMobile: 7.55 },
  jeju: { label: '제주', center: [33.76, 126.52], zoomDesktop: 8.35, zoomMobile: 7.65 },
  busan: { label: '김해', center: [35.22, 128.72], zoomDesktop: 8.35, zoomMobile: 7.65 },
  gunsan: { label: '군산 상공', center: [36.02, 126.48], zoomDesktop: 8.55, zoomMobile: 7.85 },
  /* 글로벌 */
  world: { label: '세계 전체', center: [22, 10], zoomDesktop: 2.35, zoomMobile: 0.72 },
  tokyo: { label: '도쿄(HND/NRT)', center: [35.65, 139.9], zoomDesktop: 7.35, zoomMobile: 6.65 },
  bangkok: { label: '방콕(BKK)', center: [13.69, 100.75], zoomDesktop: 7.35, zoomMobile: 6.65 },
  london: { label: '런던(LHR)', center: [51.1, 0.6], zoomDesktop: 7.35, zoomMobile: 6.65 },
  newyork: { label: '뉴욕(JFK)', center: [40.5, -73.3], zoomDesktop: 7.35, zoomMobile: 6.65 },
});

const MAP_LABELS = Object.freeze([
  { text: '대한민국', lat: 36.42, lon: 127.95, cls: 'map-land-label', base: 1 },
  { text: '제주도', lat: 33.38, lon: 126.54, cls: 'map-land-label small', base: 0.64 },
  { text: '일본', lat: 36.2, lon: 137.3, cls: 'map-land-label', base: 0.96 },
  { text: '중국', lat: 34.2, lon: 119.4, cls: 'map-land-label', base: 1 },
  { text: '황해', lat: 36.0, lon: 124.15, cls: 'map-sea-label', base: 0.76 },
  { text: '동해', lat: 36.95, lon: 131.85, cls: 'map-sea-label', base: 0.8 },
  { text: '남해', lat: 33.95, lon: 128.75, cls: 'map-sea-label', base: 0.68 },
  { text: '제주해협', lat: 33.97, lon: 126.95, cls: 'map-sea-label', base: 0.5 },
]);
/* v2.2: KOREA FIR · 개략 라벨은 라벨 레이아웃 엔진이 후보 위치 AABB 검사 후 별도 배치 (zoom ≥ 5.2) */

/* 도시 라벨 — 타일 없이 내장 벡터 지도만으로도 지리 맥락이 읽히도록 */
const MAP_CITIES = Object.freeze([
  { name: '서울', lat: 37.5665, lon: 126.9780, rank: 1, major: true },
  { name: '부산', lat: 35.1796, lon: 129.0756, rank: 1, major: true },
  { name: '대전', lat: 36.3504, lon: 127.3845, rank: 1, major: true },
  { name: '울산', lat: 35.5384, lon: 129.3114, rank: 1 },
  { name: '전주', lat: 35.8242, lon: 127.1480, rank: 1 },
  { name: '청주', lat: 36.6424, lon: 127.4890, rank: 1 },
  { name: '강릉', lat: 37.7519, lon: 128.8761, rank: 1 },
  { name: '서귀포', lat: 33.2541, lon: 126.5601, rank: 1 },
  { name: '수원', lat: 37.2636, lon: 127.0286, rank: 2 },
  { name: '천안', lat: 36.8151, lon: 127.1139, rank: 2 },
  { name: '포항', lat: 36.0190, lon: 129.3435, rank: 2 },
  { name: '춘천', lat: 37.8813, lon: 127.7300, rank: 2 },
  { name: '원주', lat: 37.3422, lon: 127.9202, rank: 2 },
  { name: '목포', lat: 34.8118, lon: 126.3922, rank: 2 },
  { name: '여수', lat: 34.7604, lon: 127.6622, rank: 2 },
  { name: '속초', lat: 38.2070, lon: 128.5918, rank: 2 },
  { name: '창원', lat: 35.2281, lon: 128.6811, rank: 3 },
  { name: '순천', lat: 34.9506, lon: 127.4872, rank: 3 },
  { name: '세종', lat: 36.4800, lon: 127.2890, rank: 3 },
  { name: '안산', lat: 37.3219, lon: 126.8309, rank: 3 },
  { name: '김천', lat: 36.1398, lon: 128.1136, rank: 3 },
  { name: '안동', lat: 36.5684, lon: 128.7294, rank: 3 },
  { name: '경주', lat: 35.8562, lon: 129.2247, rank: 3 },
  { name: '거제', lat: 34.8806, lon: 128.6211, rank: 3 },
  { name: '통영', lat: 34.8544, lon: 128.4331, rank: 3 },
  { name: '서산', lat: 36.7849, lon: 126.4503, rank: 3 },
  { name: '파주', lat: 37.7599, lon: 126.7802, rank: 3 },
  { name: '의정부', lat: 37.7381, lon: 127.0337, rank: 3 },
]);

/* 세계 라벨 · 세계 주요 도시 — 축소(세계 전체)에서만 내장 벡터 지도에 표시 */
const MAP_WORLD_LABELS = Object.freeze([
  { text: '아시아', lat: 46, lon: 92, cls: 'map-land-label', base: 1.15 },
  { text: '유럽', lat: 54, lon: 20, cls: 'map-land-label', base: 0.95 },
  { text: '아프리카', lat: 6, lon: 20, cls: 'map-land-label', base: 1 },
  { text: '북아메리카', lat: 48, lon: -102, cls: 'map-land-label', base: 1.05 },
  { text: '남아메리카', lat: -14, lon: -60, cls: 'map-land-label', base: 0.95 },
  { text: '오세아니아', lat: -25, lon: 134, cls: 'map-land-label', base: 0.9 },
  { text: '태평양', lat: 10, lon: 170, cls: 'map-sea-label', base: 0.85 },
  { text: '대서양', lat: 25, lon: -40, cls: 'map-sea-label', base: 0.85 },
  { text: '인도양', lat: -20, lon: 78, cls: 'map-sea-label', base: 0.8 },
]);

const MAP_WORLD_CITIES = Object.freeze([
  { name: '서울', lat: 37.5665, lon: 126.9780 },
  { name: '도쿄', lat: 35.6762, lon: 139.6503 },
  { name: '베이징', lat: 39.9042, lon: 116.4074 },
  { name: '상하이', lat: 31.2304, lon: 121.4737 },
  { name: '방콕', lat: 13.7563, lon: 100.5018 },
  { name: '싱가포르', lat: 1.3521, lon: 103.8198 },
  { name: '두바이', lat: 25.2048, lon: 55.2708 },
  { name: '델리', lat: 28.6139, lon: 77.2090 },
  { name: '런던', lat: 51.5074, lon: -0.1278 },
  { name: '파리', lat: 48.8566, lon: 2.3522 },
  { name: '모스크바', lat: 55.7558, lon: 37.6173 },
  { name: '뉴욕', lat: 40.7128, lon: -74.0060 },
  { name: '로스앤젤레스', lat: 34.0522, lon: -118.2437 },
  { name: '시카고', lat: 41.8781, lon: -87.6298 },
  { name: '상파울루', lat: -23.5505, lon: -46.6333 },
  { name: '요하네스버그', lat: -26.2041, lon: 28.0473 },
  { name: '시드니', lat: -33.8688, lon: 151.2093 },
]);

const AIRSPACE_FIR = Object.freeze([
  [39.65, 124.55], [39.82, 128.4], [38.6, 131.1], [36.55, 133.0], [34.15, 132.45],
  [32.1, 128.5], [31.8, 125.4], [33.0, 123.35], [35.5, 122.9], [38.05, 122.55], [39.65, 124.55],
]);

const TMA_CIRCLES = Object.freeze([
  { lat: 37.35, lon: 126.58, rKm: 48 },
  { lat: 33.62, lon: 126.58, rKm: 36 },
  { lat: 35.2, lon: 128.9, rKm: 36 },
  { lat: 35.95, lon: 126.64, rKm: 27 },
]);

/* --------------------------------------------------------------------------
   2. DEMO 데이터 — 실제 한반도 항로 좌표 기반 34대 시뮬레이션
   (DEMO 배지가 항상 표시되며 실제 항공 데이터가 아님을 명시)
   -------------------------------------------------------------------------- */
const DEMO_ROUTES_BASE = Object.freeze({
  ICN_CJU: [[37.4602, 126.4407], [36.82, 126.52], [36.10, 126.60], [35.35, 126.55], [34.52, 126.50], [33.5104, 126.4914]],
  GMP_CJU: [[37.5583, 126.7906], [37.05, 126.84], [36.20, 126.80], [35.25, 126.67], [34.35, 126.55], [33.5104, 126.4914]],
  ICN_PUS: [[37.4602, 126.4407], [37.05, 126.86], [36.55, 127.38], [36.02, 127.92], [35.56, 128.48], [35.1795, 128.9382]],
  GMP_PUS: [[37.5583, 126.7906], [37.18, 127.12], [36.62, 127.58], [36.05, 128.06], [35.55, 128.52], [35.1795, 128.9382]],
  CJU_PUS: [[33.5104, 126.4914], [33.92, 127.02], [34.34, 127.66], [34.80, 128.30], [35.1795, 128.9382]],
  KUV_CJU: [[35.9038, 126.6159], [35.28, 126.60], [34.55, 126.54], [33.5104, 126.4914]],
  CJU_KWJ: [[33.5104, 126.4914], [34.02, 126.66], [34.58, 126.77], [35.1264, 126.8088]],
  CJU_TAE: [[33.5104, 126.4914], [34.14, 127.04], [34.84, 127.72], [35.45, 128.32], [35.8941, 128.6589]],
  GMP_KWJ: [[37.5583, 126.7906], [36.86, 126.81], [36.12, 126.78], [35.56, 126.79], [35.1264, 126.8088]],
  ICN_KWJ: [[37.4602, 126.4407], [36.78, 126.52], [36.08, 126.64], [35.55, 126.74], [35.1264, 126.8088]],
  ICN_NRT: [[37.4602, 126.4407], [37.62, 128.20], [37.32, 129.80], [36.85, 131.80], [36.25, 134.2], [35.82, 138.3], [35.7720, 140.3929]],
  ICN_KIX: [[37.4602, 126.4407], [37.12, 127.7], [36.55, 129.7], [35.85, 131.9], [35.05, 133.9], [34.4347, 135.2329]],
  GMP_KIX: [[37.5583, 126.7906], [37.2, 128.2], [36.62, 130.3], [35.72, 132.5], [34.4347, 135.2329]],
  PUS_KIX: [[35.1795, 128.9382], [34.92, 130.5], [34.62, 132.6], [34.4347, 135.2329]],
  ICN_PVG: [[37.4602, 126.4407], [37.12, 125.4], [36.32, 124.5], [35.22, 123.72], [33.9, 123.05], [32.6, 122.3], [31.1443, 121.8083]],
  GMP_PVG: [[37.5583, 126.7906], [37.16, 125.6], [36.32, 124.7], [35.22, 123.90], [33.8, 123.1], [31.1443, 121.8083]],
  CJU_PVG: [[33.5104, 126.4914], [33.45, 125.5], [33.2, 124.2], [32.35, 123.1], [31.1443, 121.8083]],
  KUV_GMP: [[35.9038, 126.6159], [36.35, 126.58], [36.78, 126.68], [37.18, 126.75], [37.5583, 126.7906]],
  /* ── 글로벌 주요 공역 (도쿄 · 방콕 · 런던 · 뉴욕 · 두바이/싱가포르 장거리) ── */
  HND_CTS: [[35.5494, 139.7798], [36.6, 140.5], [38.2, 140.9], [40.2, 141.0], [41.6, 141.4], [42.7752, 141.6923]],
  NRT_ITM: [[35.7720, 140.3929], [35.4, 139.0], [34.95, 137.4], [34.6, 136.2], [34.7855, 135.4382]],
  HND_FUK: [[35.5494, 139.7798], [34.95, 138.2], [34.25, 136.2], [33.9, 133.5], [33.5859, 130.4506]],
  HND_SDJ: [[35.5494, 139.7798], [36.4, 140.0], [37.6, 140.3], [38.1397, 140.9169]],
  HND_KIX: [[35.5494, 139.7798], [34.9, 138.2], [34.4, 136.4], [34.4347, 135.2329]],
  BKK_CNX: [[13.6900, 100.7501], [15.2, 100.3], [16.8, 99.5], [18.7712, 98.9626]],
  BKK_HKT: [[13.6900, 100.7501], [12.0, 100.3], [10.2, 99.4], [8.1132, 98.3169]],
  BKK_SGN: [[13.6900, 100.7501], [13.0, 102.4], [12.1, 104.5], [10.8188, 106.6520]],
  BKK_SIN: [[13.6900, 100.7501], [11.2, 101.6], [8.4, 103.0], [4.8, 103.8], [1.3644, 103.9915]],
  BKK_HKG: [[13.6900, 100.7501], [16.2, 103.2], [19.2, 107.6], [21.4, 112.2], [22.3080, 113.9185]],
  LHR_CDG: [[51.4700, -0.4543], [50.95, 0.55], [50.3, 1.65], [49.0097, 2.5479]],
  LHR_AMS: [[51.4700, -0.4543], [51.85, 1.1], [52.2, 2.7], [52.3105, 4.7683]],
  LHR_EDI: [[51.4700, -0.4543], [52.5, -1.4], [54.0, -2.7], [55.9500, -3.3725]],
  LHR_FRA: [[51.4700, -0.4543], [51.15, 1.5], [50.6, 4.2], [50.0379, 8.5622]],
  LHR_JFK: [[51.4700, -0.4543], [52.3, -12], [53.0, -30], [51.5, -48], [47.0, -63], [43.0, -71], [40.6413, -73.7781]],
  JFK_BOS: [[40.6413, -73.7781], [41.3, -72.5], [41.9, -71.6], [42.3656, -71.0096]],
  JFK_IAD: [[40.6413, -73.7781], [40.0, -75.0], [39.4, -76.4], [38.9531, -77.4565]],
  JFK_ORD: [[40.6413, -73.7781], [41.2, -77.4], [41.8, -82.4], [41.9742, -87.9073]],
  JFK_LAX: [[40.6413, -73.7781], [39.9, -81.5], [38.7, -92.5], [36.5, -104.5], [33.9416, -118.4085]],
  JFK_YYZ: [[40.6413, -73.7781], [41.5, -75.7], [42.6, -77.9], [43.6777, -79.6248]],
  DXB_LHR: [[25.2532, 55.3657], [29, 45], [35, 30], [43, 10], [49, 2], [51.4700, -0.4543]],
  SIN_SYD: [[1.3644, 103.9915], [-4.5, 112], [-14, 125], [-25, 140], [-33.9399, 151.1753]],
  /* ── v2.3: 한반도 병렬 회랑(동측 레인) — 서측 단일 회랑에 몰린 DEMO 기체를 시각적으로 분산 ── */
  ICN_CJU_E: [[37.4602, 126.4407], [37.32, 127.08], [36.72, 127.42], [36.02, 127.52], [35.22, 127.42], [34.42, 127.02], [33.5104, 126.4914]],
  GMP_CJU_E: [[37.5583, 126.7906], [37.35, 127.35], [36.75, 127.65], [36.05, 127.70], [35.25, 127.55], [34.45, 127.10], [33.5104, 126.4914]],
  CJU_GMP_E: [[33.5104, 126.4914], [34.42, 127.05], [35.22, 127.48], [36.02, 127.58], [36.72, 127.48], [37.32, 127.12], [37.5583, 126.7906]],
  ICN_KWJ_E: [[37.4602, 126.4407], [36.95, 126.92], [36.35, 127.12], [35.75, 127.05], [35.1264, 126.8088]],
  KWJ_CJU_E: [[35.1264, 126.8088], [34.90, 127.25], [34.55, 127.35], [34.10, 127.00], [33.5104, 126.4914]],
  KUV_CJU_E: [[35.9038, 126.6159], [35.35, 126.95], [34.75, 127.05], [34.10, 126.90], [33.5104, 126.4914]],
  KUV_GMP_E: [[35.9038, 126.6159], [36.20, 127.05], [36.70, 127.15], [37.20, 126.98], [37.5583, 126.7906]],
});

const DEMO_ROUTES = {};
(function buildDemoRoutes() {
  for (const key of Object.keys(DEMO_ROUTES_BASE)) {
    DEMO_ROUTES[key] = DEMO_ROUTES_BASE[key].map(([lat, lon]) => [lat, lon]);
    const parts = key.split('_');
    if (parts.length === 2) {
      const rev = `${parts[1]}_${parts[0]}`;
      if (!DEMO_ROUTES[rev]) DEMO_ROUTES[rev] = [...DEMO_ROUTES_BASE[key]].reverse().map(([lat, lon]) => [lat, lon]);
    }
  }
})();

/* [callsign, routeLabel, progress, cruiseAltFt, speedKt, typeCode, reg, squawk]
   한반도 34대(병렬 회랑·간격 최적화 v2.3) + 글로벌 주요 공역 23대 = 총 57대 기본 스펙 */
const DEMO_SPECS = Object.freeze([
  ['KAL1201', 'ICN_CJU_E', 0.395, 35000, 450, 'B739', 'HL7717', '4521'],
  ['AAR231', 'GMP_CJU_E', 0.806, 33000, 440, 'A321', 'HL8060', '4612'],
  ['JJA201', 'GMP_PVG', 0.156, 31000, 430, 'B738', 'HL8332', '4711'],
  ['TWB101', 'ICN_CJU_E', 0.553, 36000, 455, 'B38M', 'HL8512', '4532'],
  ['JNA301', 'GMP_CJU_E', 0.211, 33000, 430, 'B772', 'HL7743', '4623'],
  ['KAL1401', 'ICN_PUS', 0.871, 37000, 460, 'A333', 'HL8025', '4543'],
  ['AAR112', 'GMP_PUS', 0.587, 33000, 445, 'A321', 'HL8037', '4634'],
  ['ABL802', 'GMP_PUS', 0.468, 35000, 440, 'A320', 'HL8336', '4732'],
  ['JJA401', 'KUV_CJU_E', 0.480, 28000, 410, 'B738', 'HL8335', '4741'],
  ['JJA402', 'CJU_KUV', 0.348, 28000, 415, 'B738', 'HL8341', '4742'],
  ['ESR701', 'CJU_PUS', 0.743, 22000, 400, 'B737', 'HL8353', '4751'],
  ['KAL1314', 'CJU_GMP_E', 0.544, 34000, 440, 'B739', 'HL7722', '4554'],
  ['AAR232', 'CJU_GMP_E', 0.376, 33000, 430, 'A321', 'HL8059', '4645'],
  ['JNA302', 'CJU_GMP_E', 0.892, 33000, 425, 'B738', 'HL7560', '4656'],
  ['TWB102', 'CJU_ICN', 0.331, 36000, 450, 'B738', 'HL8329', '4567'],
  ['KAL1324', 'CJU_PUS', 0.412, 32000, 430, 'B739', 'HL7719', '4568'],
  ['ASV901', 'CJU_TAE', 0.599, 23000, 405, 'A321', 'HL8078', '4578'],
  ['KAL1502', 'PUS_ICN', 0.269, 32000, 455, 'A333', 'HL8001', '4589'],
  ['JJA415', 'CJU_TAE', 0.463, 29000, 420, 'B738', 'HL8301', '4791'],
  ['ABL811', 'ICN_KWJ_E', 0.149, 20000, 410, 'A320', 'HL8339', '4793'],
  ['TWB302', 'CJU_TAE', 0.749, 22000, 430, 'B38M', 'HL8521', '4579'],
  ['AAR1122', 'GMP_KWJ', 0.397, 31000, 420, 'A321', 'HL8045', '4666'],
  ['KAL1421', 'ICN_KWJ', 0.259, 35000, 440, 'B739', 'HL7712', '4595'],
  ['JNA501', 'KWJ_CJU', 0.744, 30000, 415, 'B738', 'HL8222', '4688'],
  ['TWB501', 'PUS_KIX', 0.153, 23000, 435, 'B38M', 'HL8517', '4588'],
  ['KAL1701', 'ICN_NRT', 0.064, 38000, 480, 'B789', 'HL8084', '4510'],
  ['AAR502', 'ICN_KIX', 0.370, 37000, 465, 'A333', 'HL8285', '4610'],
  ['JJA801', 'GMP_KIX', 0.430, 36000, 455, 'B38M', 'HL8531', '4710'],
  ['KAL1802', 'NRT_ICN', 0.822, 38000, 485, 'B789', 'HL8085', '4511'],
  ['APZ101', 'ICN_PVG', 0.057, 39000, 480, 'B789', 'HL8519', '4512'],
  ['AAR361', 'GMP_PVG', 0.342, 36000, 455, 'A333', 'HL8286', '4611'],
  ['JJA601', 'CJU_PVG', 0.256, 35000, 450, 'B738', 'HL8342', '4712'],
  ['KAL7700', 'ICN_PUS', 0.377, 24000, 420, 'B772', 'HL7725', '7700'],
  ['EOK701', 'KUV_GMP_E', 0.605, 25000, 380, 'E190', 'HL8305', '4501'],
  /* ── 글로벌 23대 ── */
  ['ANA101', 'HND_CTS', 0.300, 36000, 450, 'A359', 'JA871A', '5201'],
  ['JAL201', 'NRT_ITM', 0.300, 28000, 410, 'B738', 'JA301J', '5202'],
  ['ANA305', 'HND_FUK', 0.280, 34000, 440, 'B789', 'JA836A', '5203'],
  ['JAL112', 'HND_SDJ', 0.550, 29000, 420, 'A20N', 'JA201J', '5204'],
  ['ANA512', 'HND_KIX', 0.450, 32000, 435, 'B738', 'JA812A', '5205'],
  ['THA101', 'BKK_CNX', 0.350, 29000, 430, 'A333', 'HS-TBA', '6101'],
  ['THA202', 'BKK_HKT', 0.300, 27000, 410, 'A320', 'HS-TAA', '6102'],
  ['THA305', 'BKK_SGN', 0.280, 30000, 425, 'A320', 'HS-TBC', '6103'],
  ['SIA601', 'BKK_SIN', 0.150, 26000, 415, 'B738', '9V-MBA', '6104'],
  ['CPA701', 'BKK_HKG', 0.200, 33000, 445, 'A333', 'B-LAA', '6105'],
  ['BAW101', 'LHR_CDG', 0.300, 24000, 400, 'A320', 'G-EUYA', '7101'],
  ['BAW202', 'LHR_AMS', 0.350, 26000, 410, 'A20N', 'G-TTNA', '7102'],
  ['BAW305', 'LHR_EDI', 0.250, 28000, 420, 'A320', 'G-EUYB', '7103'],
  ['AFR601', 'LHR_CDG', 0.650, 22000, 390, 'A320', 'F-GKXA', '7104'],
  ['DLH401', 'LHR_FRA', 0.350, 30000, 430, 'A20N', 'D-AINA', '7105'],
  ['BAW701', 'LHR_JFK', 0.050, 34000, 460, 'B77W', 'G-STBA', '7106'],
  ['DAL601', 'JFK_BOS', 0.350, 26000, 410, 'A20N', 'N301DN', '8101'],
  ['AAL202', 'JFK_IAD', 0.400, 27000, 415, 'B738', 'N901NN', '8102'],
  ['UAL305', 'JFK_ORD', 0.300, 32000, 440, 'B739', 'N37267', '8103'],
  ['DAL412', 'JFK_LAX', 0.085, 33000, 455, 'A359', 'N501DN', '8104'],
  ['AAL512', 'JFK_YYZ', 0.300, 25000, 410, 'A320', 'N601AA', '8105'],
  ['UAE201', 'DXB_LHR', 0.280, 38000, 470, 'B77W', 'A6-EVA', '9101'],
  ['SIA801', 'SIN_SYD', 0.400, 37000, 470, 'A359', '9V-SMA', '9102'],
]);

/* ── v2.2: 글로벌 DEMO 확장 — 대륙별 주요 회랑 63대 추가 (한반도 34 + 글로벌 86 = 총 120대) ──
   전부 DEMO 시뮬레이션(실제 항공 데이터 아님). 대권 항로(great-circle)를 따라 이동합니다. */
const DEMO_EXTRA_AIRPORTS = Object.freeze({
  AMS: [52.3105, 4.7683], FRA: [50.0379, 8.5622], CDG: [49.0097, 2.5479], LHR: [51.4700, -0.4543],
  MAD: [40.4936, -3.5670], FCO: [41.8003, 12.2389], IST: [41.2753, 28.7519], DXB: [25.2532, 55.3657],
  DOH: [25.2731, 51.6081], RUH: [24.9576, 46.6988], JED: [21.6796, 39.1565], CAI: [30.1219, 31.4056],
  CMN: [33.3675, -7.5898], JNB: [-26.1392, 28.2460], CPT: [-33.9715, 18.6021], DUR: [-29.6144, 31.1197],
  NBO: [-1.3192, 36.9278], ADD: [8.9779, 38.7993],
  JFK: [40.6413, -73.7781], EWR: [40.6895, -74.1745], ORD: [41.9742, -87.9073], ATL: [33.6407, -84.4277],
  DFW: [32.8998, -97.0403], LAX: [33.9416, -118.4085], SFO: [37.6213, -122.3790], SEA: [47.4502, -122.3088],
  DEN: [39.8561, -104.6737], MIA: [25.7959, -80.2870], YYZ: [43.6777, -79.6248], MEX: [19.4363, -99.0721],
  GRU: [-23.4356, -46.4731], GIG: [-22.8100, -43.2506], EZE: [-34.8222, -58.5358], SCL: [-33.3930, -70.7858],
  LIM: [-12.0219, -77.1143], DEL: [28.5562, 77.1000], BOM: [19.0896, 72.8656], BLR: [13.1986, 77.7066],
  SIN: [1.3644, 103.9915], KUL: [2.7456, 101.7099], CGK: [-6.1256, 106.6559], DPS: [-8.7482, 115.1672],
  MNL: [14.5086, 121.0198], HKG: [22.3080, 113.9185], TPE: [25.0777, 121.2328], PEK: [40.0799, 116.6031],
  PVG: [31.1443, 121.8083], CAN: [23.3924, 113.2988], HND: [35.5494, 139.7798], NRT: [35.7720, 140.3929],
  KIX: [34.4347, 135.2329], ICN: [37.4602, 126.4407], GMP: [37.5583, 126.7906], BKK: [13.6900, 100.7501],
  SYD: [-33.9399, 151.1753], MEL: [-37.6690, 144.8410], BNE: [-27.3842, 153.1175], PER: [-31.9403, 115.9669],
  AKL: [-37.0082, 174.7850],
});

/* [callsign, routeKey(EX_시작_도착), progress, cruiseAltFt, speedKt, typeCode, reg, squawk] */
const DEMO_EXTENDED_SPECS = Object.freeze([
  /* 유럽 10 */
  ['BAW451', 'EX_LHR_AMS', 0.420, 26000, 410, 'A20N', 'G-TTNB', '7201'],
  ['BAW512', 'EX_LHR_FRA', 0.580, 28000, 420, 'A320', 'G-EUYC', '7202'],
  ['AFR221', 'EX_CDG_FRA', 0.060, 24000, 405, 'A320', 'F-GKXB', '7203'],
  ['AFR332', 'EX_CDG_MAD', 0.500, 33000, 440, 'A321', 'F-GTAE', '7204'],
  ['ITY611', 'EX_LHR_FCO', 0.550, 35000, 450, 'A20N', 'EI-EBA', '7206'],
  ['KLM112', 'EX_AMS_FRA', 0.950, 23000, 400, 'B738', 'PH-BXA', '7207'],
  ['THY501', 'EX_LHR_IST', 0.460, 37000, 460, 'A333', 'TC-JNA', '7209'],
  ['UAE421', 'EX_LHR_DXB', 0.620, 39000, 480, 'B77W', 'A6-EVB', '7210'],
  ['AFR060', 'EX_CDG_JFK', 0.340, 38000, 470, 'B77W', 'F-GSQD', '7211'],
  ['DLH400', 'EX_FRA_JFK', 0.400, 38000, 470, 'A359', 'D-AIXA', '7212'],
  /* 북미 10 */
  ['AAL101', 'EX_JFK_ORD', 0.550, 34000, 445, 'B738', 'N921NN', '8106'],
  ['DAL221', 'EX_ATL_JFK', 0.400, 32000, 440, 'A321', 'N101DN', '8107'],
  ['UAL112', 'EX_ORD_SFO', 0.450, 37000, 465, 'B789', 'N27958', '8108'],
  ['AAL332', 'EX_DFW_LAX', 0.520, 33000, 445, 'A321', 'N902AA', '8109'],
  ['DAL415', 'EX_SEA_LAX', 0.420, 29000, 430, 'B739', 'N815DN', '8110'],
  ['UAL502', 'EX_DEN_ORD', 0.050, 32000, 440, 'B739', 'N37268', '8111'],
  ['AAL520', 'EX_MIA_JFK', 0.480, 30000, 435, 'A321', 'N603AA', '8112'],
  ['ACA101', 'EX_YYZ_ORD', 0.580, 27000, 415, 'A20N', 'C-GJXA', '8113'],
  ['AMX021', 'EX_MEX_LAX', 0.960, 34000, 445, 'B738', 'XA-AMX', '8115'],
  ['UAL912', 'EX_EWR_LAX', 0.450, 38000, 470, 'B772', 'N794UA', '8120'],
  /* 남미 5 */
  ['TAM301', 'EX_GRU_GIG', 0.550, 21000, 390, 'A320', 'PR-MYA', '8201'],
  ['TAM812', 'EX_GRU_EZE', 0.420, 33000, 440, 'A321', 'PT-MXA', '8202'],
  ['ARG611', 'EX_EZE_SCL', 0.500, 29000, 420, 'B738', 'LV-GYA', '8203'],
  ['LAN512', 'EX_SCL_LIM', 0.470, 32000, 435, 'A320', 'CC-BAA', '8204'],
  ['TAM900', 'EX_GRU_MAD', 0.320, 38000, 470, 'B77W', 'PT-MUA', '8206'],
  /* 아프리카 6 */
  ['SAA301', 'EX_JNB_CPT', 0.520, 33000, 445, 'A333', 'ZS-SXA', '8301'],
  ['SAA422', 'EX_JNB_DUR', 0.040, 26000, 415, 'A320', 'ZS-SYA', '8302'],
  ['KQA112', 'EX_NBO_ADD', 0.110, 29000, 420, 'B738', '5Y-KYA', '8303'],
  ['ETH512', 'EX_ADD_DXB', 0.550, 35000, 450, 'B789', 'ET-AOS', '8304'],
  ['MSR612', 'EX_CAI_DXB', 0.440, 36000, 455, 'A333', 'SU-GDA', '8305'],
  ['RAM220', 'EX_CMN_CDG', 0.090, 32000, 440, 'B738', 'CN-RNA', '8306'],
  /* 중동 5 */
  ['QTR101', 'EX_DOH_DXB', 0.580, 23000, 400, 'A320', 'A7-AHA', '9103'],
  ['SVA221', 'EX_RUH_JED', 0.420, 28000, 420, 'A333', 'HZ-AQA', '9104'],
  ['THY801', 'EX_IST_FRA', 0.130, 34000, 450, 'A321', 'TC-JRA', '9105'],
  ['UAE901', 'EX_DXB_IST', 0.480, 36000, 460, 'B77W', 'A6-EVC', '9106'],
  ['QTR202', 'EX_DOH_LHR', 0.520, 39000, 475, 'A359', 'A7-ALA', '9107'],
  /* 남아시아 4 */
  ['AIC101', 'EX_DEL_BOM', 0.520, 32000, 440, 'A20N', 'VT-EXA', '9201'],
  ['IGO212', 'EX_DEL_BLR', 0.500, 31000, 435, 'A20N', 'VT-IVA', '9203'],
  ['AIC512', 'EX_DEL_DXB', 0.560, 37000, 460, 'B789', 'VT-ANA', '9204'],
  ['AIC611', 'EX_DEL_LHR', 0.400, 39000, 475, 'B77W', 'VT-AEA', '9205'],
  /* 동남아시아 6 */
  ['SIA112', 'EX_SIN_KUL', 0.040, 22000, 390, 'A320', '9V-SKA', '6106'],
  ['SIA201', 'EX_SIN_CGK', 0.480, 30000, 430, 'A359', '9V-SCA', '6107'],
  ['MAS221', 'EX_KUL_SIN', 0.450, 23000, 395, 'B738', '9M-MXA', '6108'],
  ['GIA301', 'EX_CGK_DPS', 0.940, 29000, 425, 'A333', 'PK-GIA', '6109'],
  ['THA402', 'EX_BKK_SIN', 0.550, 33000, 440, 'A333', 'HS-TBB', '6110'],
  ['PAL312', 'EX_MNL_HKG', 0.460, 32000, 440, 'A333', 'RP-C8780', '6111'],
  /* 오세아니아 4 */
  ['QFA401', 'EX_SYD_MEL', 0.520, 32000, 440, 'B738', 'VH-VXA', '9301'],
  ['QFA512', 'EX_SYD_BNE', 0.120, 30000, 430, 'A321', 'VH-VXB', '9302'],
  ['QFA621', 'EX_SYD_PER', 0.420, 37000, 465, 'A333', 'VH-QPA', '9304'],
  ['ANZ221', 'EX_AKL_SYD', 0.500, 36000, 455, 'B789', 'ZK-NZA', '9305'],
  /* 동아시아 6 */
  ['KAL1711', 'EX_ICN_HKG', 0.420, 37000, 460, 'B789', 'HL8086', '4513'],
  ['ANA221', 'EX_HND_GMP', 0.100, 30000, 430, 'A321', 'JA101A', '5206'],
  ['JAL231', 'EX_NRT_KIX', 0.550, 23000, 395, 'B738', 'JA302J', '5207'],
  ['CES512', 'EX_PVG_PEK', 0.480, 31000, 435, 'A321', 'B-6321', '9401'],
  ['EVA312', 'EX_TPE_HKG', 0.500, 27000, 415, 'A333', 'B-16311', '9403'],
  ['CSN501', 'EX_CAN_PEK', 0.450, 35000, 450, 'A359', 'B-30A1', '9404'],
  /* 장거리·대양 횡단 7 */
  ['UAL951', 'EX_SFO_HND', 0.550, 39000, 475, 'B77W', 'N213UA', '9501'],
  ['QFA811', 'EX_SYD_LAX', 0.580, 40000, 480, 'A359', 'VH-VZA', '9502'],
  ['KLM601', 'EX_AMS_JFK', 0.480, 38000, 470, 'B789', 'PH-KLA', '9503'],
  ['SIA802', 'EX_SIN_LHR', 0.520, 39000, 475, 'A359', '9V-SMB', '9504'],
  ['UAE202', 'EX_DXB_JFK', 0.550, 38000, 470, 'A359', 'A6-EVD', '9505'],
  ['ETH302', 'EX_ADD_LHR', 0.460, 37000, 460, 'A359', 'ET-AUB', '9506'],
  ['ANZ112', 'EX_AKL_SFO', 0.090, 38000, 465, 'B789', 'ZK-NZB', '9507'],
]);


/* ── v2.3: 글로벌 DEMO 확장 — 대륙별 주요 회랑 240대 추가 (한반도 34 + 글로벌 326 = 총 360대) ──
   전부 DEMO 시뮬레이션(실제 항공 데이터 아님). 대권 항로(great-circle)를 따라 이동합니다. */
const DEMO_BULK_AIRPORTS = Object.freeze({
  /* 유럽 */ BCN: [41.2974, 2.0833], MUC: [48.3537, 11.7750], ZRH: [47.4647, 8.5492], VIE: [48.1103, 16.5697], ARN: [59.6519, 17.9186], OSL: [60.1976, 11.1004], HEL: [60.3172, 24.9633], DUB: [53.4213, -6.2701], LIS: [38.7756, -9.1354], ATH: [37.9364, 23.9445], WAW: [52.1657, 20.9671], PRG: [50.1008, 14.2600], BRU: [50.9014, 4.4844], CPH: [55.6180, 12.6508], BUD: [47.4369, 19.2556], MAN: [53.3537, -2.2750],
  /* 북미 */ IAH: [29.9902, -95.3368], PHX: [33.4343, -112.0116], LAS: [36.0840, -115.1537], BOS: [42.3656, -71.0096], MSP: [44.8820, -93.2218], DTW: [42.2124, -83.3534], CLT: [35.2140, -80.9431], SLC: [40.7884, -111.9778], YVR: [49.1967, -123.1815], YUL: [45.4706, -73.7408], HNL: [21.3245, -157.9251], ANC: [61.1743, -149.9982], SAN: [32.7336, -117.1897],
  /* 남미 */ BOG: [4.7016, -74.1469], LIM: [-12.0219, -77.1143], UIO: [-0.1292, -78.3575], CCS: [10.6013, -66.9906], ASU: [-25.2398, -57.5189], MVD: [-34.8384, -56.0308], REC: [-8.1265, -34.9236], FOR: [-3.7763, -38.5326], BSB: [-15.8711, -47.9172],
  /* 아프리카 */ LOS: [6.5774, 3.3212], ACC: [5.6052, -0.1668], ABJ: [5.2614, -3.9263], DAR: [-6.8781, 39.2026], EBB: [0.0424, 32.4435], KGL: [-1.9686, 30.1395], TUN: [36.8510, 10.2272], ALG: [36.6910, 3.2154], MRU: [-20.4302, 57.6836], LAD: [-8.8583, 13.2312],
  /* 중동 */ AUH: [24.4330, 54.6511], KWI: [29.2266, 47.9689], BAH: [26.2708, 50.6336], MCT: [23.5933, 58.2844], AMM: [31.7226, 35.9932], TLV: [32.0055, 34.8854], BGW: [33.2625, 44.2346], THR: [35.6892, 51.3134], MED: [24.5534, 39.7051], BEY: [33.8209, 35.4884],
  /* 남아시아 */ MAA: [12.9941, 80.1709], CCU: [22.6547, 88.4467], HYD: [17.2403, 78.4294], COK: [10.1520, 76.4019], AMD: [23.0713, 72.6347], KTM: [27.6966, 85.3591], CMB: [7.1808, 79.8841], DAC: [23.8433, 90.3978], KHI: [24.9065, 67.1608], LHE: [31.5216, 74.4036],
  /* 동남아 */ SGN: [10.8188, 106.6520], HAN: [21.2187, 105.8042], PNH: [11.5466, 104.8441], SUB: [-7.3798, 112.7869], PEN: [5.2971, 100.2769], CEB: [10.3075, 123.9792], RGN: [16.9073, 96.1332], BWN: [4.9033, 114.9333],
  /* 동아시아 */ KHH: [22.5771, 120.3499], MFM: [22.1496, 113.5916], SZX: [22.6393, 113.8107], XMN: [24.5440, 118.1277], CTU: [30.5785, 103.9471], CKG: [29.7192, 106.6417], XIY: [34.4471, 108.7516], KMG: [25.1019, 102.9292], WUH: [30.7838, 114.2081], NKG: [31.7420, 118.8620], HGH: [30.2295, 120.4344], TAO: [36.3614, 120.0888], DLC: [38.9657, 121.5386], SHE: [41.6398, 123.4832], TSN: [39.1244, 117.3462], ITM: [34.7855, 135.4382], NGO: [34.8584, 136.8054], FUK: [33.5859, 130.4506], CTS: [42.7752, 141.6923], SDJ: [38.1397, 140.9169], OKA: [26.1958, 127.6459],
  /* 오세아니아 */ ADL: [-34.9450, 138.5306], CNS: [-16.8858, 145.7553], OOL: [-28.1644, 153.5047], CHC: [-43.4894, 172.5322], WLG: [-41.3272, 174.8053], NAN: [-17.7554, 177.4434], PPT: [-17.5537, -149.6063], GUM: [13.4834, 144.7960],
});
const DEMO_ALL_AIRPORTS = Object.freeze({ ...DEMO_EXTRA_AIRPORTS, ...DEMO_BULK_AIRPORTS });
const DEMO_REG_PREFIX = Object.freeze({
  KAL: 'HL', AAR: 'HL', JNA: 'HL', TWB: 'HL', JJA: 'HL', ABL: 'HL', ESR: 'HL', ASV: 'HL', APZ: 'HL',
  ANA: 'JA', JAL: 'JA', THA: 'HS-', SIA: '9V-', CPA: 'B-', BAW: 'G-', AFR: 'F-', DLH: 'D-',
  DAL: 'N', AAL: 'N', UAL: 'N', UAE: 'A6-', IBE: 'EC-', ITY: 'EI-', KLM: 'PH-', THY: 'TC-',
  ACA: 'C-', AMX: 'XA-', TAM: 'PR-', ARG: 'LV-', LAN: 'CC-', SAA: 'ZS-', KQA: '5Y-', ETH: 'ET-',
  MSR: 'SU-', RAM: 'CN-', QTR: 'A7-', SVA: 'HZ-', AIC: 'VT-', IGO: 'VT-', MAS: '9M-', GIA: 'PK-',
  PAL: 'RP-', EVA: 'B-', CES: 'B-', CCA: 'B-', CSN: 'B-', QFA: 'VH-', ANZ: 'ZK-',
});
/* 권역별 회랑 풀 — airlines 순환 배정, pairs 중 무작위(결정론적 PRNG) 선택, n = 생성 대수 (합계 240) */
const DEMO_BULK_POOLS = Object.freeze([
  { id: 'NA', n: 36, airlines: ['DAL', 'AAL', 'UAL', 'ACA', 'AMX'], pairs: [['JFK', 'LAX'], ['ORD', 'LAX'], ['ATL', 'ORD'], ['DFW', 'JFK'], ['DEN', 'SFO'], ['SEA', 'JFK'], ['MIA', 'ORD'], ['IAH', 'LAX'], ['PHX', 'ORD'], ['LAS', 'JFK'], ['BOS', 'ORD'], ['MSP', 'LAX'], ['DTW', 'ATL'], ['CLT', 'JFK'], ['SLC', 'SEA'], ['YVR', 'LAX'], ['YUL', 'ORD'], ['HNL', 'LAX'], ['ANC', 'SEA'], ['SAN', 'ORD'], ['MEX', 'DFW'], ['JFK', 'MIA'], ['LAX', 'SEA'], ['ORD', 'ATL'], ['DFW', 'ORD'], ['DEN', 'LAX'], ['SFO', 'ORD'], ['JFK', 'ATL'], ['YVR', 'ORD'], ['MEX', 'LAX']] },
  { id: 'EU', n: 38, airlines: ['BAW', 'AFR', 'DLH', 'KLM', 'IBE', 'ITY', 'THY'], pairs: [['CDG', 'FRA'], ['LHR', 'AMS'], ['LHR', 'MAD'], ['FRA', 'MAD'], ['CDG', 'FCO'], ['FRA', 'FCO'], ['AMS', 'MAD'], ['LHR', 'FCO'], ['CDG', 'AMS'], ['FRA', 'AMS'], ['MAD', 'FCO'], ['LHR', 'IST'], ['FRA', 'IST'], ['CDG', 'IST'], ['AMS', 'IST'], ['LHR', 'BCN'], ['CDG', 'BCN'], ['FRA', 'BCN'], ['MAD', 'IST'], ['LHR', 'MUC'], ['CDG', 'ZRH'], ['FRA', 'VIE'], ['LHR', 'ARN'], ['AMS', 'OSL'], ['CDG', 'HEL'], ['FRA', 'DUB'], ['LHR', 'LIS'], ['CDG', 'LIS'], ['FRA', 'WAW'], ['CDG', 'PRG'], ['LHR', 'BRU'], ['AMS', 'CPH'], ['FRA', 'BUD'], ['LHR', 'MAN'], ['MAD', 'LIS'], ['FCO', 'ATH'], ['CDG', 'MUC'], ['FRA', 'ZRH']] },
  { id: 'ME', n: 22, airlines: ['UAE', 'QTR', 'SVA', 'THY', 'MSR', 'ETH'], pairs: [['DXB', 'DOH'], ['DXB', 'RUH'], ['DXB', 'JED'], ['DXB', 'AUH'], ['DXB', 'KWI'], ['DXB', 'BAH'], ['DXB', 'MCT'], ['DOH', 'RUH'], ['DOH', 'AUH'], ['DOH', 'JED'], ['DXB', 'IST'], ['DOH', 'IST'], ['DXB', 'AMM'], ['DXB', 'TLV'], ['DXB', 'BGW'], ['DXB', 'THR'], ['DXB', 'MED'], ['DXB', 'CAI'], ['DOH', 'CAI'], ['DXB', 'DEL'], ['DXB', 'BOM'], ['DXB', 'BKK'], ['DOH', 'SIN'], ['DXB', 'HKG'], ['DXB', 'NRT'], ['RUH', 'CAI'], ['AUH', 'LHR'], ['DOH', 'FRA']] },
  { id: 'AF', n: 22, airlines: ['SAA', 'KQA', 'ETH', 'MSR', 'RAM'], pairs: [['JNB', 'DXB'], ['JNB', 'LHR'], ['JNB', 'NBO'], ['JNB', 'LOS'], ['CPT', 'DXB'], ['NBO', 'DXB'], ['ADD', 'NBO'], ['ADD', 'JNB'], ['CAI', 'JED'], ['CAI', 'IST'], ['CAI', 'FRA'], ['CAI', 'LHR'], ['CMN', 'MAD'], ['CMN', 'CAI'], ['LOS', 'ACC'], ['LOS', 'ADD'], ['ABJ', 'ACC'], ['DAR', 'NBO'], ['EBB', 'KGL'], ['TUN', 'CDG'], ['ALG', 'CDG'], ['MRU', 'DXB'], ['LAD', 'JNB'], ['LOS', 'JNB'], ['ACC', 'LHR']] },
  { id: 'SA', n: 20, airlines: ['TAM', 'ARG', 'LAN'], pairs: [['GRU', 'BSB'], ['GRU', 'REC'], ['GRU', 'FOR'], ['GRU', 'SCL'], ['GRU', 'LIM'], ['GRU', 'BOG'], ['GIG', 'EZE'], ['GIG', 'SCL'], ['EZE', 'LIM'], ['SCL', 'BOG'], ['LIM', 'BOG'], ['BOG', 'MEX'], ['BOG', 'MIA'], ['GRU', 'MVD'], ['GRU', 'ASU'], ['EZE', 'GRU'], ['SCL', 'GRU'], ['GIG', 'LIS'], ['GRU', 'LIS'], ['LIM', 'MEX'], ['EZE', 'MAD'], ['GIG', 'MAD']] },
  { id: 'SAS', n: 12, airlines: ['AIC', 'IGO'], pairs: [['DEL', 'MAA'], ['DEL', 'CCU'], ['DEL', 'HYD'], ['BOM', 'HYD'], ['BOM', 'MAA'], ['BLR', 'MAA'], ['DEL', 'COK'], ['DEL', 'AMD'], ['DEL', 'KTM'], ['DEL', 'CMB'], ['DEL', 'DAC'], ['DEL', 'KHI'], ['DEL', 'LHE'], ['BOM', 'BLR'], ['BOM', 'AMD'], ['AMD', 'MAA']] },
  { id: 'SASX', n: 6, airlines: ['AIC'], pairs: [['BOM', 'SIN'], ['DEL', 'SIN'], ['DEL', 'BKK'], ['MAA', 'SIN'], ['BLR', 'SIN'], ['DEL', 'HKG'], ['BOM', 'LHR'], ['MAA', 'KUL']] },
  { id: 'SEA', n: 22, airlines: ['SIA', 'MAS', 'GIA', 'PAL', 'THA', 'CPA', 'EVA'], pairs: [['SIN', 'CGK'], ['SIN', 'SGN'], ['SIN', 'HAN'], ['SIN', 'MNL'], ['SIN', 'HKG'], ['SIN', 'TPE'], ['SIN', 'PVG'], ['SIN', 'HND'], ['KUL', 'CGK'], ['KUL', 'BKK'], ['KUL', 'HKG'], ['CGK', 'SUB'], ['CGK', 'SGN'], ['BKK', 'SGN'], ['BKK', 'HAN'], ['BKK', 'MNL'], ['HKG', 'TPE'], ['HKG', 'PVG'], ['HKG', 'MNL'], ['MNL', 'TPE'], ['MNL', 'SGN'], ['SGN', 'HAN'], ['SIN', 'PEN'], ['SIN', 'CEB'], ['SIN', 'RGN'], ['BKK', 'KUL'], ['CGK', 'KUL'], ['DPS', 'SIN'], ['SIN', 'BWN']] },
  { id: 'EA', n: 28, airlines: ['JAL', 'ANA', 'CPA', 'CES', 'CCA', 'CSN', 'EVA', 'PAL'], pairs: [['PVG', 'PEK'], ['PVG', 'CAN'], ['PEK', 'CAN'], ['PEK', 'CTU'], ['PEK', 'XIY'], ['CTU', 'CKG'], ['HKG', 'TPE'], ['TPE', 'KHH'], ['TPE', 'MNL'], ['HKG', 'SZX'], ['PVG', 'XMN'], ['PVG', 'TAO'], ['PEK', 'DLC'], ['PEK', 'SHE'], ['PEK', 'TSN'], ['PVG', 'HGH'], ['PVG', 'NKG'], ['PVG', 'WUH'], ['PEK', 'KMG'], ['TPE', 'NRT'], ['HND', 'PVG'], ['HND', 'TPE'], ['NRT', 'TPE'], ['KIX', 'TPE'], ['FUK', 'TPE'], ['HND', 'HKG'], ['NRT', 'HKG'], ['ITM', 'FUK'], ['NGO', 'CTS'], ['HND', 'OKA'], ['CTS', 'ITM'], ['FUK', 'OKA']] },
  { id: 'OC', n: 16, airlines: ['QFA', 'ANZ'], pairs: [['SYD', 'ADL'], ['SYD', 'CNS'], ['SYD', 'OOL'], ['MEL', 'BNE'], ['MEL', 'PER'], ['MEL', 'ADL'], ['BNE', 'PER'], ['BNE', 'CNS'], ['PER', 'ADL'], ['AKL', 'CHC'], ['AKL', 'WLG'], ['AKL', 'BNE'], ['AKL', 'MEL'], ['NAN', 'SYD'], ['SYD', 'CHC'], ['AKL', 'NAN'], ['BNE', 'AKL'], ['MEL', 'CNS']] },
  { id: 'LH', n: 18, longHaul: true, airlines: ['KAL', 'SIA', 'UAE', 'QTR', 'BAW', 'DLH', 'AFR', 'DAL', 'UAL', 'AAL', 'QFA', 'ANA', 'JAL', 'CPA', 'THY', 'ETH', 'SAA', 'TAM', 'ACA', 'KLM'], pairs: [['ICN', 'LAX'], ['ICN', 'JFK'], ['ICN', 'LHR'], ['ICN', 'SIN'], ['ICN', 'SYD'], ['ICN', 'DXB'], ['SIN', 'FRA'], ['DXB', 'LOS'], ['LHR', 'HKG'], ['CDG', 'PVG'], ['FRA', 'PVG'], ['LAX', 'HKG'], ['SFO', 'PVG'], ['YVR', 'HKG'], ['NRT', 'SIN'], ['HND', 'SIN'], ['LAX', 'SIN'], ['DFW', 'NRT'], ['JFK', 'CDG'], ['JFK', 'FRA'], ['LIS', 'GRU'], ['DOH', 'JFK'], ['SIN', 'CDG'], ['PER', 'SIN']] },
]);
const DEMO_BULK_SPECS = (() => {
  const out = [];
  const used = new Set(DEMO_SPECS.concat(DEMO_EXTENDED_SPECS).map((s) => s[0]));
  const seq = {};
  let seed = 0x5EED2023;
  const rng = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const NARROW = ['B738', 'A320', 'A321', 'A20N', 'B38M', 'B739', 'B737', 'E190'];
  const WIDE = ['A359', 'B789', 'B77W', 'B772', 'A333', 'B788'];
  const twoLetters = () => String.fromCharCode(65 + Math.floor(rng() * 26)) + String.fromCharCode(65 + Math.floor(rng() * 26));
  const makeReg = (al) => {
    const p = DEMO_REG_PREFIX[al] || 'N';
    if (p === 'N') return 'N' + (100 + Math.floor(rng() * 899)) + twoLetters() + twoLetters();
    if (p === 'HL') return 'HL' + (1000 + Math.floor(rng() * 8999));
    return p + twoLetters() + twoLetters();
  };
  for (const pool of DEMO_BULK_POOLS) {
    for (let i = 0; i < pool.n; i++) {
      const pair = pool.pairs[(i + Math.floor(rng() * pool.pairs.length)) % pool.pairs.length];
      const [fk, tk] = pair;
      const fa = DEMO_ALL_AIRPORTS[fk];
      const ta = DEMO_ALL_AIRPORTS[tk];
      if (!fa || !ta) continue;
      const distKm = haversineKm(fa[0], fa[1], ta[0], ta[1]) || 0;
      const al = pool.airlines[i % pool.airlines.length];
      let num = seq[al] || 300;
      let cs;
      do { num++; cs = `${al}${num}`; } while (used.has(cs));
      used.add(cs);
      seq[al] = num;
      const long = Boolean(pool.longHaul) || distKm > 6500;
      const r = rng();
      let prog;
      if (long) prog = 0.28 + rng() * 0.44;
      else if (r < 0.14) prog = 0.03 + rng() * 0.15;
      else if (r < 0.28) prog = 0.81 + rng() * 0.15;
      else prog = 0.24 + rng() * 0.50;
      const cruiseAlt = long ? (33000 + Math.floor(rng() * 9) * 1000) : (28000 + Math.floor(rng() * 13) * 1000);
      const speedKt = long ? (440 + Math.round(rng() * 55)) : (395 + Math.round(rng() * 80));
      const type = (long || distKm > 4200) ? WIDE[Math.floor(rng() * WIDE.length)] : NARROW[Math.floor(rng() * NARROW.length)];
      const reg = makeReg(al);
      const squawk = String(4100 + Math.floor(rng() * 2300));
      out.push([cs, `EX_${fk}_${tk}`, Number(prog.toFixed(3)), cruiseAlt, speedKt, type, reg, squawk]);
    }
  }
  return out;
})();
const DEMO_TOTAL_COUNT = DEMO_SPECS.length + DEMO_EXTENDED_SPECS.length + DEMO_BULK_SPECS.length;


/* 대권 항로(great-circle) 웨이포인트 — 날짜변경선을 넘는 항로도 경도가 연속되도록 이어 붙입니다 */
function greatCircleWaypoints(from, to, segments = 16) {
  const rad = Math.PI / 180;
  const p1 = from[0] * rad, l1 = from[1] * rad, p2 = to[0] * rad, l2 = to[1] * rad;
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2)));
  if (!Number.isFinite(d) || d < 1e-6) return [[from[0], from[1]], [to[0], to[1]]];
  const pts = [];
  let prevLon = from[1];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
    const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
    const z = A * Math.sin(p1) + B * Math.sin(p2);
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / rad;
    let lon = Math.atan2(y, x) / rad;
    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;
    prevLon = lon;
    pts.push([Number(lat.toFixed(3)), Number(lon.toFixed(3))]);
  }
  return pts;
}

(function buildExtendedDemoRoutes() {
  for (const spec of DEMO_EXTENDED_SPECS.concat(DEMO_BULK_SPECS)) {
    const key = spec[1];
    if (DEMO_ROUTES[key]) continue;
    const [fk, tk] = key.slice(3).split('_');
    const a = DEMO_ALL_AIRPORTS[fk];
    const b = DEMO_ALL_AIRPORTS[tk];
    if (!a || !b) continue;
    DEMO_ROUTES[key] = greatCircleWaypoints(a, b, 16);
  }
})();

/* --------------------------------------------------------------------------
   3. 내장 벡터 지도 데이터
   - MAP_LAND_RINGS: 한반도·동아시아 고해상도 패치 (Natural Earth 1:10m land, bbox 108–150E / 20–52N)
   - WORLD_LAND_RINGS: 전 세계 대륙·주요 섬 (Natural Earth 1:50m land, 0.1° 단순화)
   - REGION_LAND_RINGS: 런던·뉴욕·방콕 프리셋 지역 상세 패치 (Natural Earth 1:10m land)
   - WORLD_BORDER_LINES: 주요 국가 육지 경계선 (Natural Earth 1:50m admin-0 boundary lines)
   타일 또는 Leaflet CDN이 실패해도 항상 뒤에 즉시 표시됩니다.
   -------------------------------------------------------------------------- */
const MAP_LAND_RINGS = [[[110.157,20.067],[110.281,20.033],[110.345,20.058],[110.377,20.026],[110.373,20.0],[110.11,20.0]],[[110.376,20.072],[110.528,20.02],[110.535,20.0],[110.387,20.0]],[[110.593,20.107],[110.64,20.108],[110.678,20.164],[110.711,20.075],[110.788,20.01],[110.852,20.0],[110.608,20.0],[110.571,20.031],[110.566,20.07]],[[110.452,20.589],[110.418,20.655],[110.433,20.667],[110.471,20.647],[110.476,20.596]],[[110.589,20.883],[110.548,20.918],[110.59,20.959],[110.628,20.949],[110.61,20.897]],[[110.526,20.942],[110.441,21.006],[110.363,21.006],[110.267,20.973],[110.246,20.986],[110.265,21.004],[110.246,21.028],[110.287,21.034],[110.273,21.061],[110.31,21.053],[110.335,21.069],[110.287,21.074],[110.39,21.096],[110.418,21.041],[110.526,21.082],[110.548,21.037]],[[110.543,21.105],[110.418,21.185],[110.543,21.204],[110.569,21.191],[110.555,21.157],[110.594,21.203],[110.617,21.199]],[[108.081,21.493],[108.0,21.456],[108.0,21.542],[108.04,21.52],[108.011,21.507],[108.022,21.486]],[[111.981,21.612],[111.809,21.565],[111.842,21.607],[111.835,21.644],[111.928,21.664],[112.007,21.644]],[[112.65,21.64],[112.535,21.596],[112.519,21.607],[112.568,21.661],[112.556,21.678],[112.645,21.713]],[[112.811,21.658],[112.793,21.608],[112.811,21.589],[112.765,21.582],[112.734,21.629],[112.774,21.692],[112.706,21.688],[112.765,21.732],[112.778,21.773],[112.863,21.769],[112.863,21.746],[112.798,21.706]],[[113.226,21.901],[113.232,21.934],[113.258,21.947],[113.286,21.918],[113.258,21.88]],[[113.2,22.038],[113.249,22.038],[113.249,22.005],[113.183,21.96]],[[113.373,22.08],[113.413,22.076],[113.391,22.028],[113.406,22.007],[113.309,22.024]],[[113.539,22.082],[113.485,22.071],[113.465,22.108],[113.527,22.126]],[[113.264,22.105],[113.323,22.158],[113.365,22.158],[113.336,22.1],[113.289,22.069]],[[113.56,22.142],[113.587,22.125],[113.547,22.105],[113.534,22.161],[113.574,22.161]],[[114.107,22.236],[114.155,22.204],[114.145,22.179],[114.111,22.177]],[[114.236,22.278],[114.244,22.201],[114.23,22.234],[114.217,22.234],[114.208,22.19],[114.184,22.241],[114.165,22.228],[114.161,22.24],[114.129,22.249],[114.113,22.278],[114.197,22.292]],[[113.837,22.229],[113.893,22.293],[113.928,22.285],[114.055,22.336],[114.013,22.311],[114.019,22.265],[113.995,22.268],[113.992,22.241],[114.015,22.227],[113.982,22.208],[113.981,22.237],[113.946,22.237],[113.919,22.205],[113.893,22.222],[113.846,22.197]],[[113.603,22.612],[113.477,22.72],[113.477,22.731],[113.56,22.735],[113.573,22.701],[113.636,22.656],[113.642,22.602]],[[113.558,22.758],[113.481,22.849],[113.473,22.825],[113.434,22.849],[113.405,22.908],[113.488,22.893],[113.573,22.83],[113.603,22.763]],[[113.515,22.969],[113.554,22.911],[113.545,22.88],[113.51,22.921]],[[117.137,23.42],[117.049,23.405],[116.943,23.43],[116.982,23.459],[117.01,23.439],[117.049,23.474],[117.09,23.461],[117.126,23.483]],[[116.936,23.536],[116.958,23.545],[116.974,23.559],[117.009,23.555],[116.971,23.515]],[[117.421,23.646],[117.432,23.583],[117.32,23.574],[117.394,23.679],[117.341,23.689],[117.377,23.729],[117.373,23.767],[117.527,23.74],[117.484,23.711],[117.48,23.663]],[[118.331,24.396],[118.28,24.408],[118.282,24.477],[118.317,24.493],[118.381,24.474],[118.394,24.523],[118.423,24.528],[118.45,24.506],[118.467,24.462],[118.449,24.416],[118.373,24.433]],[[118.189,24.494],[118.136,24.429],[118.073,24.453],[118.106,24.494],[118.075,24.484],[118.093,24.556],[118.181,24.535]],[[119.109,25.081],[119.157,25.101],[119.121,25.027],[119.105,25.048]],[[119.273,25.997],[119.209,26.099],[119.258,26.048],[119.37,26.014],[119.405,25.978],[119.381,25.967]],[[117.697,38.935],[117.714,38.966],[117.769,38.944],[117.762,38.929],[117.815,38.93],[117.789,38.905]],[[117.88,38.931],[117.72,38.974],[117.809,38.964],[117.879,38.947]],[[118.478,39.043],[118.526,39.047],[118.56,39.003],[118.629,39.049],[118.615,39.068],[118.649,39.056],[118.594,38.972],[118.514,38.919],[118.48,38.935]],[[117.811,39.027],[117.827,38.984],[117.82,38.977],[117.791,38.989],[117.773,39.048]],[[121.856,20.838],[121.879,20.814],[121.877,20.77],[121.852,20.719],[121.803,20.691],[121.791,20.73]],[[121.492,22.082],[121.567,22.082],[121.56,22.054],[121.588,22.014],[121.513,22.035]],[[119.641,23.564],[119.564,23.517],[119.527,23.54],[119.587,23.549],[119.552,23.562],[119.552,23.59],[119.648,23.603],[119.668,23.549]],[[121.815,24.644],[121.882,24.598],[121.841,24.59],[121.856,24.551],[121.83,24.519],[121.84,24.481],[121.78,24.433],[121.759,24.332],[121.773,24.309],[121.663,24.193],[121.607,24.077],[121.629,24.015],[121.521,23.659],[121.462,23.343],[121.409,23.255],[121.4,23.145],[121.347,23.083],[121.3,22.959],[121.19,22.843],[121.177,22.779],[121.029,22.658],[120.948,22.527],[120.881,22.346],[120.879,22.056],[120.836,21.987],[120.84,21.905],[120.767,21.959],[120.737,21.966],[120.714,21.937],[120.682,22.023],[120.697,22.113],[120.621,22.295],[120.512,22.425],[120.381,22.484],[120.331,22.52],[120.285,22.58],[120.334,22.526],[120.24,22.659],[120.246,22.71],[120.142,22.98],[120.166,23.032],[120.114,23.008],[120.108,23.049],[120.055,23.044],[120.059,23.076],[120.1,23.097],[120.059,23.111],[120.089,23.118],[120.059,23.151],[120.087,23.182],[120.117,23.318],[120.149,23.322],[120.121,23.341],[120.165,23.362],[120.131,23.451],[120.158,23.491],[120.125,23.49],[120.124,23.52],[120.184,23.764],[120.292,23.912],[120.35,24.038],[120.412,24.097],[120.422,24.152],[120.493,24.231],[120.558,24.386],[120.649,24.484],[120.702,24.607],[120.778,24.666],[120.827,24.666],[120.926,24.885],[121.059,25.05],[121.379,25.158],[121.443,25.136],[121.396,25.183],[121.436,25.241],[121.498,25.279],[121.581,25.283],[121.65,25.197],[121.684,25.201],[121.676,25.179],[121.704,25.157],[121.893,25.114],[121.919,25.022],[122.005,25.002],[121.906,24.95],[121.823,24.855]],[[119.492,23.571],[119.442,23.562],[119.474,23.58],[119.501,23.65],[119.517,23.638]],[[119.542,25.165],[119.461,25.203],[119.447,25.236],[119.47,25.252],[119.512,25.213],[119.568,25.205]],[[119.335,25.438],[119.297,25.423],[119.282,25.483],[119.305,25.543],[119.343,25.573]],[[119.758,25.433],[119.757,25.405],[119.704,25.424],[119.712,25.486],[119.668,25.488],[119.778,25.522],[119.726,25.525],[119.727,25.591],[119.703,25.577],[119.693,25.594],[119.73,25.646],[119.782,25.659],[119.78,25.617],[119.875,25.557],[119.847,25.536],[119.819,25.546],[119.799,25.516],[119.847,25.461],[119.795,25.463]],[[119.639,26.089],[119.62,26.064],[119.554,26.096],[119.599,26.128]],[[119.727,26.663],[119.756,26.67],[119.716,26.642],[119.657,26.651],[119.658,26.668]],[[121.16,27.819],[121.098,27.818],[121.096,27.828],[121.188,27.864]],[[121.14,27.966],[121.103,27.946],[121.04,27.958],[121.07,27.983]],[[121.285,28.102],[121.152,28.041],[121.12,28.136],[121.165,28.151],[121.231,28.22],[121.269,28.194],[121.256,28.14]],[[121.786,29.12],[121.79,29.15],[121.844,29.142],[121.867,29.116],[121.842,29.095]],[[121.813,31.321],[121.804,31.375],[121.878,31.354],[121.851,31.294]],[[121.584,31.441],[121.726,31.403],[121.774,31.359],[121.78,31.325]],[[121.851,31.439],[121.572,31.529],[121.314,31.656],[121.181,31.796],[121.264,31.841],[121.386,31.812],[121.663,31.652],[121.919,31.578],[121.98,31.54],[121.987,31.504],[121.978,31.478]],[[119.788,32.134],[119.819,32.204],[119.719,32.25],[119.716,32.273],[119.751,32.293],[119.785,32.292],[119.833,32.252],[119.902,32.073]],[[121.422,39.374],[121.337,39.377],[121.375,39.442],[121.341,39.44],[121.273,39.385],[121.262,39.428],[121.341,39.481],[121.423,39.475],[121.45,39.45],[121.416,39.44],[121.436,39.416]],[[121.838,20.341],[121.859,20.347],[121.893,20.314],[121.869,20.276],[121.851,20.273]],[[121.974,20.379],[121.939,20.349],[121.916,20.376],[121.966,20.461],[122.019,20.486],[122.032,20.464],[121.964,20.407]],[[123.873,24.258],[123.668,24.297],[123.684,24.323],[123.742,24.32],[123.77,24.418],[123.934,24.367],[123.936,24.341]],[[124.212,24.337],[124.122,24.361],[124.143,24.385],[124.078,24.435],[124.129,24.469],[124.157,24.442],[124.212,24.447],[124.321,24.59],[124.332,24.571],[124.274,24.488],[124.242,24.364]],[[121.868,29.147],[121.903,29.167],[121.952,29.152],[121.958,29.102],[121.935,29.063],[121.889,29.072],[121.9,29.094]],[[122.125,29.673],[122.093,29.726],[122.036,29.717],[122.068,29.78],[122.115,29.789],[122.187,29.673],[122.163,29.655],[122.17,29.675]],[[122.232,29.836],[122.271,29.847],[122.312,29.829],[122.315,29.784],[122.272,29.792]],[[122.357,29.862],[122.367,29.896],[122.322,29.948],[122.407,29.953],[122.408,29.9],[122.383,29.865],[122.395,29.833]],[[121.966,29.952],[121.993,29.919],[121.974,29.9],[121.934,29.921]],[[121.836,29.989],[121.837,30.056],[121.865,30.086],[121.91,30.024],[121.89,29.984]],[[122.229,29.979],[122.077,30.018],[122.011,30.0],[122.012,30.032],[121.973,30.06],[121.963,30.142],[122.103,30.144],[122.29,30.067],[122.327,30.024],[122.294,29.934]],[[122.188,30.244],[122.138,30.255],[122.074,30.291],[122.211,30.347],[122.239,30.313],[122.204,30.285],[122.232,30.278]],[[122.285,30.422],[122.28,30.483],[122.337,30.458],[122.369,30.477],[122.375,30.457],[122.411,30.452],[122.423,30.415],[122.348,30.436]],[[122.525,30.702],[122.427,30.704],[122.43,30.743],[122.473,30.717],[122.529,30.721]],[[124.705,37.933],[124.644,37.925],[124.614,37.945],[124.624,37.98],[124.733,37.98],[124.728,37.947],[124.678,37.953]],[[123.165,39.06],[123.144,39.081],[123.181,39.092],[123.196,39.052],[123.161,39.029],[123.145,39.043]],[[122.389,39.152],[122.334,39.146],[122.321,39.166],[122.403,39.214]],[[122.698,39.221],[122.636,39.228],[122.636,39.234],[122.742,39.236],[122.691,39.193]],[[122.968,39.541],[123.04,39.53],[123.03,39.508],[122.98,39.499],[122.964,39.515]],[[124.596,39.538],[124.674,39.571],[124.698,39.563],[124.676,39.539]],[[125.259,24.733],[125.274,24.82],[125.26,24.885],[125.358,24.783],[125.453,24.745],[125.3,24.726]],[[125.164,24.855],[125.203,24.846],[125.217,24.817],[125.151,24.804],[125.141,24.829]],[[126.035,34.534],[126.054,34.549],[126.031,34.556],[126.081,34.581],[126.068,34.625],[126.099,34.605],[126.099,34.559]],[[126.2,34.637],[126.128,34.613],[126.116,34.649],[126.149,34.672]],[[125.977,34.656],[125.916,34.688],[125.98,34.726],[125.999,34.677]],[[126.104,34.722],[126.07,34.77],[126.164,34.755],[126.178,34.713]],[[125.93,34.723],[125.898,34.726],[125.902,34.771],[126.004,34.787],[126.008,34.76],[125.946,34.757]],[[126.123,34.879],[126.153,34.865],[126.096,34.799],[126.064,34.843],[126.113,34.853]],[[126.046,34.862],[125.987,34.869],[126.07,34.929],[126.088,34.883]],[[126.129,34.947],[126.152,34.997],[126.097,35.003],[126.134,35.025],[126.18,34.992]],[[126.159,35.094],[126.236,35.098],[126.219,35.077],[126.255,35.056],[126.261,35.025]],[[126.056,35.061],[126.129,35.143],[126.165,35.144],[126.128,35.121],[126.145,35.082],[126.111,35.051]],[[141.28,51.88],[141.2,51.824],[141.122,51.705],[141.132,51.693],[140.988,51.659],[140.906,51.615],[140.901,51.494],[140.823,51.48],[140.8,51.454],[140.819,51.417],[140.896,51.429],[140.863,51.359],[140.706,51.335],[140.686,51.313],[140.714,51.261],[140.659,51.224],[140.679,51.199],[140.667,51.131],[140.704,51.092],[140.707,51.032],[140.665,51.008],[140.674,50.948],[140.6,50.928],[140.53,50.862],[140.542,50.805],[140.466,50.71],[140.515,50.617],[140.484,50.607],[140.442,50.53],[140.515,50.446],[140.545,50.344],[140.515,50.295],[140.537,50.236],[140.523,50.151],[140.601,50.075],[140.686,50.103],[140.691,50.08],[140.482,49.975],[140.446,49.891],[140.415,49.875],[140.459,49.806],[140.535,49.777],[140.507,49.692],[140.561,49.575],[140.454,49.421],[140.436,49.294],[140.336,49.288],[140.39,49.275],[140.346,49.229],[140.35,49.198],[140.377,49.206],[140.356,49.096],[140.295,49.088],[140.344,49.047],[140.219,49.014],[140.264,49.012],[140.274,49.0],[140.248,48.976],[140.281,48.965],[140.359,49.021],[140.398,48.993],[140.352,48.91],[140.254,48.848],[140.213,48.767],[140.186,48.65],[140.193,48.581],[140.172,48.568],[140.193,48.53],[140.177,48.462],[140.072,48.399],[140.035,48.328],[139.951,48.305],[139.767,48.188],[139.652,48.069],[139.39,47.904],[139.262,47.788],[139.206,47.664],[139.151,47.622],[139.065,47.496],[139.037,47.401],[138.969,47.318],[138.891,47.305],[138.563,47.03],[138.513,46.941],[138.502,46.866],[138.41,46.781],[138.349,46.664],[138.345,46.549],[138.202,46.454],[138.1,46.228],[138.034,46.156],[137.944,46.108],[137.938,46.074],[137.782,45.946],[137.671,45.795],[137.397,45.624],[137.145,45.375],[136.811,45.193],[136.78,45.108],[136.558,44.948],[136.553,44.895],[136.45,44.827],[136.444,44.785],[136.355,44.789],[136.307,44.744],[136.329,44.707],[136.275,44.693],[136.235,44.652],[136.228,44.57],[136.201,44.561],[136.165,44.497],[136.046,44.45],[135.999,44.456],[135.838,44.363],[135.819,44.291],[135.721,44.237],[135.705,44.198],[135.656,44.169],[135.66,44.116],[135.624,44.038],[135.541,44.004],[135.512,43.922],[135.464,43.95],[135.464,43.894],[135.519,43.881],[135.426,43.763],[135.275,43.689],[135.236,43.734],[135.182,43.711],[135.231,43.682],[135.224,43.645],[135.138,43.539],[135.14,43.508],[134.975,43.46],[134.836,43.38],[134.77,43.315],[134.703,43.304],[134.43,43.158],[134.194,43.08],[134.108,42.996],[133.927,42.883],[133.84,42.898],[133.73,42.845],[133.717,42.817],[133.672,42.853],[133.593,42.853],[133.572,42.826],[133.524,42.826],[133.42,42.771],[133.237,42.744],[133.158,42.688],[133.024,42.699],[132.996,42.723],[133.079,42.75],[132.99,42.827],[132.9,42.816],[132.865,42.748],[132.816,42.756],[132.791,42.821],[132.757,42.832],[132.763,42.908],[132.682,42.873],[132.695,42.86],[132.578,42.84],[132.511,42.871],[132.503,42.924],[132.404,42.942],[132.346,42.901],[132.36,42.86],[132.312,42.845],[132.288,42.89],[132.305,43.064],[132.291,43.086],[132.321,43.094],[132.34,43.134],[132.329,43.175],[132.382,43.191],[132.308,43.238],[132.346,43.267],[132.346,43.298],[132.29,43.313],[132.282,43.279],[132.227,43.23],[132.096,43.181],[132.03,43.117],[131.93,43.07],[131.886,43.086],[131.921,43.12],[131.859,43.086],[131.85,43.1],[131.912,43.198],[131.997,43.239],[132.052,43.315],[132.031,43.325],[131.968,43.271],[131.978,43.292],[131.957,43.306],[131.846,43.305],[131.816,43.337],[131.764,43.292],[131.75,43.225],[131.723,43.21],[131.764,43.186],[131.731,43.174],[131.695,43.202],[131.647,43.169],[131.667,43.157],[131.695,43.175],[131.563,43.038],[131.565,42.996],[131.5,43.0],[131.496,42.942],[131.394,42.945],[131.4,42.873],[131.472,42.873],[131.379,42.831],[131.352,42.774],[131.3,42.793],[131.273,42.777],[131.236,42.707],[131.262,42.681],[131.224,42.661],[131.201,42.614],[131.234,42.589],[131.213,42.584],[131.22,42.555],[131.167,42.576],[131.181,42.605],[131.127,42.617],[131.12,42.667],[131.087,42.64],[130.995,42.641],[130.89,42.6],[130.815,42.634],[130.889,42.639],[130.932,42.618],[130.95,42.653],[130.787,42.654],[130.832,42.674],[130.825,42.699],[130.694,42.685],[130.657,42.664],[130.661,42.643],[130.733,42.616],[130.73,42.579],[130.774,42.597],[130.873,42.528],[130.843,42.52],[130.839,42.472],[130.787,42.462],[130.704,42.295],[130.598,42.263],[130.595,42.298],[130.51,42.336],[130.466,42.335],[130.44,42.309],[130.407,42.325],[130.384,42.291],[130.401,42.242],[130.368,42.256],[130.37,42.232],[130.307,42.183],[130.316,42.219],[130.294,42.237],[130.202,42.174],[130.199,42.101],[130.159,42.073],[130.12,42.09],[130.073,42.078],[130.034,41.996],[130.015,42.014],[129.982,41.983],[130.003,41.962],[129.965,41.899],[129.897,41.904],[129.852,41.765],[129.813,41.778],[129.775,41.759],[129.741,41.684],[129.691,41.65],[129.649,41.549],[129.659,41.465],[129.806,41.376],[129.759,41.293],[129.712,41.123],[129.728,40.979],[129.765,40.944],[129.717,40.835],[129.572,40.84],[129.518,40.795],[129.352,40.745],[129.303,40.674],[129.27,40.708],[129.233,40.706],[129.173,40.569],[129.078,40.473],[128.976,40.46],[128.861,40.372],[128.636,40.313],[128.616,40.271],[128.657,40.257],[128.665,40.201],[128.589,40.187],[128.435,40.104],[128.365,40.097],[128.328,40.028],[128.263,40.077],[128.228,40.056],[128.234,40.029],[128.155,40.016],[128.007,40.045],[127.94,39.975],[127.907,39.984],[127.875,39.893],[127.782,39.885],[127.794,39.866],[127.696,39.848],[127.663,39.807],[127.624,39.831],[127.514,39.739],[127.512,39.649],[127.553,39.637],[127.575,39.595],[127.52,39.51],[127.562,39.316],[127.543,39.302],[127.522,39.316],[127.542,39.371],[127.495,39.433],[127.378,39.379],[127.473,39.348],[127.392,39.342],[127.372,39.24],[127.393,39.202],[127.452,39.166],[127.491,39.195],[127.532,39.146],[127.607,39.152],[127.676,39.118],[127.759,39.117],[127.889,38.961],[127.914,38.964],[128.015,38.858],[128.091,38.844],[128.21,38.728],[128.283,38.755],[128.348,38.697],[128.365,38.625],[128.632,38.145],[128.924,37.802],[129.064,37.679],[129.073,37.613],[129.109,37.597],[129.148,37.505],[129.331,37.282],[129.379,37.13],[129.43,37.073],[129.413,37.018],[129.474,36.731],[129.423,36.617],[129.441,36.408],[129.387,36.323],[129.382,36.202],[129.431,36.097],[129.381,36.041],[129.453,35.993],[129.555,36.082],[129.587,36.017],[129.536,35.939],[129.498,35.748],[129.443,35.636],[129.467,35.6],[129.455,35.513],[129.413,35.472],[129.374,35.533],[129.392,35.476],[129.358,35.452],[129.36,35.354],[129.269,35.317],[129.228,35.201],[129.194,35.156],[129.12,35.15],[129.123,35.101],[129.101,35.092],[129.064,35.121],[129.022,35.06],[128.997,35.076],[129.0,35.046],[128.965,35.044],[128.958,35.137],[128.918,35.082],[128.898,35.121],[128.882,35.081],[128.792,35.083],[128.781,35.111],[128.762,35.079],[128.728,35.105],[128.7,35.096],[128.696,35.144],[128.68,35.116],[128.638,35.15],[128.618,35.143],[128.602,35.214],[128.578,35.179],[128.625,35.068],[128.652,35.061],[128.604,35.057],[128.58,35.088],[128.511,35.104],[128.469,35.095],[128.481,35.075],[128.389,35.049],[128.371,35.007],[128.488,35.051],[128.5,35.009],[128.42,34.983],[128.441,34.96],[128.433,34.891],[128.474,34.891],[128.413,34.838],[128.383,34.855],[128.416,34.863],[128.327,34.889],[128.358,34.91],[128.335,34.947],[128.302,34.908],[128.224,34.938],[128.207,34.891],[128.139,34.892],[128.118,34.924],[128.056,34.932],[128.069,35.082],[128.001,35.034],[128.007,34.992],[127.954,34.979],[127.926,35.02],[127.891,34.947],[127.744,34.96],[127.719,34.99],[127.709,34.94],[127.662,34.907],[127.641,34.899],[127.592,34.946],[127.575,34.914],[127.601,34.856],[127.657,34.812],[127.7,34.842],[127.776,34.849],[127.742,34.726],[127.656,34.731],[127.624,34.698],[127.641,34.618],[127.561,34.662],[127.584,34.746],[127.535,34.808],[127.521,34.89],[127.484,34.84],[127.365,34.824],[127.426,34.801],[127.358,34.76],[127.395,34.757],[127.406,34.7],[127.466,34.662],[127.488,34.637],[127.452,34.637],[127.495,34.623],[127.504,34.591],[127.452,34.575],[127.392,34.602],[127.349,34.586],[127.358,34.554],[127.439,34.541],[127.375,34.485],[127.328,34.474],[127.344,34.445],[127.316,34.445],[127.223,34.547],[127.172,34.528],[127.179,34.513],[127.125,34.541],[127.213,34.637],[127.193,34.575],[127.247,34.584],[127.261,34.63],[127.241,34.671],[127.275,34.705],[127.314,34.652],[127.358,34.698],[127.332,34.741],[127.291,34.721],[127.248,34.767],[127.2,34.691],[127.136,34.688],[127.01,34.612],[126.994,34.541],[126.939,34.496],[126.941,34.455],[126.896,34.45],[126.898,34.418],[126.81,34.451],[126.807,34.569],[126.778,34.586],[126.755,34.558],[126.766,34.523],[126.735,34.515],[126.761,34.479],[126.709,34.45],[126.727,34.433],[126.69,34.436],[126.634,34.396],[126.603,34.3],[126.521,34.294],[126.527,34.341],[126.48,34.349],[126.518,34.414],[126.476,34.433],[126.484,34.47],[126.466,34.472],[126.49,34.509],[126.542,34.513],[126.514,34.534],[126.54,34.563],[126.391,34.534],[126.346,34.585],[126.325,34.57],[126.295,34.589],[126.323,34.609],[126.271,34.642],[126.29,34.75],[126.32,34.748],[126.357,34.698],[126.344,34.678],[126.37,34.609],[126.465,34.585],[126.473,34.602],[126.435,34.607],[126.416,34.653],[126.386,34.636],[126.379,34.711],[126.448,34.706],[126.453,34.671],[126.536,34.623],[126.519,34.65],[126.603,34.626],[126.624,34.63],[126.555,34.664],[126.508,34.718],[126.364,34.749],[126.46,34.779],[126.535,34.746],[126.544,34.796],[126.638,34.788],[126.631,34.801],[126.665,34.808],[126.576,34.822],[126.589,34.883],[126.568,34.901],[126.542,34.883],[126.549,34.849],[126.513,34.782],[126.487,34.787],[126.487,34.814],[126.374,34.791],[126.425,34.891],[126.398,34.951],[126.436,34.981],[126.371,34.968],[126.363,34.927],[126.315,34.938],[126.329,34.945],[126.302,34.973],[126.349,34.973],[126.374,35.017],[126.321,35.083],[126.302,35.089],[126.309,35.066],[126.288,35.053],[126.254,35.123],[126.289,35.139],[126.315,35.116],[126.343,35.157],[126.345,35.096],[126.411,35.061],[126.425,35.02],[126.452,35.1],[126.371,35.174],[126.364,35.239],[126.309,35.233],[126.377,35.253],[126.357,35.26],[126.411,35.37],[126.459,35.345],[126.418,35.394],[126.493,35.525],[126.594,35.542],[126.643,35.573],[126.692,35.534],[126.67,35.589],[126.513,35.577],[126.464,35.602],[126.468,35.64],[126.597,35.714],[126.629,35.775],[126.662,35.793],[126.733,35.792],[126.782,35.76],[126.791,35.791],[126.703,35.848],[126.797,35.863],[126.837,35.893],[126.81,35.912],[126.733,35.886],[126.612,35.89],[126.609,35.931],[126.526,35.94],[126.521,35.971],[126.744,35.99],[126.871,36.062],[126.692,36.0],[126.631,36.076],[126.645,36.085],[126.589,36.131],[126.529,36.154],[126.493,36.131],[126.497,36.16],[126.531,36.174],[126.603,36.172],[126.535,36.22],[126.583,36.295],[126.514,36.323],[126.583,36.353],[126.521,36.374],[126.499,36.42],[126.617,36.473],[126.498,36.448],[126.483,36.497],[126.514,36.529],[126.47,36.54],[126.458,36.596],[126.512,36.603],[126.52,36.626],[126.484,36.65],[126.508,36.67],[126.475,36.688],[126.477,36.717],[126.501,36.72],[126.48,36.747],[126.438,36.716],[126.444,36.638],[126.424,36.607],[126.367,36.629],[126.378,36.703],[126.37,36.732],[126.343,36.74],[126.324,36.7],[126.302,36.699],[126.343,36.61],[126.295,36.583],[126.302,36.634],[126.273,36.673],[126.274,36.72],[126.178,36.673],[126.157,36.702],[126.203,36.706],[126.213,36.727],[126.158,36.761],[126.133,36.704],[126.128,36.761],[126.166,36.816],[126.185,36.781],[126.213,36.781],[126.192,36.809],[126.24,36.816],[126.199,36.823],[126.213,36.857],[126.192,36.886],[126.234,36.904],[126.23,36.873],[126.275,36.875],[126.286,36.961],[126.309,36.967],[126.323,36.883],[126.283,36.804],[126.357,36.789],[126.329,36.847],[126.365,36.835],[126.405,36.857],[126.377,36.877],[126.401,36.881],[126.419,36.922],[126.354,36.955],[126.376,36.975],[126.336,36.987],[126.353,37.0],[126.445,37.003],[126.432,36.962],[126.439,36.946],[126.469,36.958],[126.479,36.936],[126.466,36.867],[126.484,36.841],[126.519,36.948],[126.583,36.898],[126.493,36.997],[126.572,36.977],[126.512,37.016],[126.501,37.055],[126.626,36.996],[126.631,36.912],[126.682,36.995],[126.796,36.956],[126.782,36.891],[126.83,36.91],[126.849,36.788],[126.83,36.775],[126.851,36.754],[126.863,36.829],[126.905,36.822],[126.86,36.87],[126.99,36.919],[127.007,36.953],[126.994,36.967],[127.039,36.982],[126.982,36.98],[126.976,36.939],[126.946,36.926],[126.873,36.948],[126.824,37.003],[126.911,37.014],[126.89,37.096],[126.849,37.037],[126.755,37.049],[126.751,37.07],[126.778,37.133],[126.864,37.15],[126.871,37.175],[126.83,37.159],[126.802,37.185],[126.703,37.125],[126.686,37.139],[126.707,37.165],[126.668,37.162],[126.671,37.186],[126.719,37.213],[126.68,37.218],[126.658,37.254],[126.672,37.262],[126.768,37.254],[126.782,37.22],[126.819,37.274],[126.871,37.268],[126.69,37.332],[126.717,37.384],[126.665,37.389],[126.64,37.364],[126.615,37.38],[126.639,37.414],[126.596,37.44],[126.605,37.486],[126.644,37.504],[126.601,37.507],[126.604,37.549],[126.561,37.607],[126.531,37.755],[126.649,37.765],[126.667,37.746],[126.661,37.672],[126.755,37.638],[126.679,37.686],[126.7,37.83],[126.576,37.778],[126.379,37.89],[126.158,37.83],[126.158,37.733],[126.11,37.741],[126.087,37.8],[126.063,37.802],[126.056,37.871],[126.013,37.854],[125.959,37.912],[125.944,37.902],[125.986,37.823],[125.922,37.845],[125.835,37.944],[125.805,37.952],[125.799,37.993],[125.597,38.032],[125.578,38.009],[125.597,37.992],[125.675,37.978],[125.678,37.953],[125.719,37.953],[125.699,37.925],[125.74,37.925],[125.685,37.899],[125.631,37.925],[125.641,37.856],[125.623,37.837],[125.644,37.823],[125.609,37.806],[125.62,37.765],[125.571,37.787],[125.529,37.773],[125.528,37.796],[125.475,37.731],[125.385,37.716],[125.348,37.676],[125.335,37.686],[125.364,37.761],[125.445,37.774],[125.377,37.782],[125.39,37.796],[125.456,37.823],[125.524,37.818],[125.528,37.843],[125.479,37.858],[125.51,37.894],[125.424,37.912],[125.432,37.899],[125.384,37.892],[125.445,37.843],[125.349,37.864],[125.377,37.843],[125.308,37.809],[125.24,37.823],[125.308,37.878],[125.257,37.915],[125.26,37.933],[125.177,37.868],[125.013,37.906],[125.014,37.94],[124.98,37.925],[124.992,37.953],[125.062,37.979],[125.175,37.97],[125.178,37.988],[125.115,38.002],[125.107,38.035],[125.202,38.049],[125.246,38.02],[125.265,38.078],[125.141,38.098],[125.014,38.062],[124.885,38.132],[124.865,38.107],[124.794,38.098],[124.677,38.115],[124.674,38.137],[124.765,38.156],[124.856,38.227],[124.895,38.222],[124.921,38.189],[124.993,38.227],[124.915,38.229],[124.872,38.258],[124.88,38.345],[124.947,38.451],[124.972,38.462],[124.973,38.44],[125.016,38.498],[124.984,38.592],[125.038,38.591],[125.058,38.568],[125.103,38.594],[125.128,38.58],[125.123,38.666],[125.157,38.632],[125.18,38.635],[125.18,38.67],[125.203,38.653],[125.267,38.67],[125.301,38.657],[125.369,38.695],[125.442,38.686],[125.463,38.707],[125.507,38.686],[125.521,38.653],[125.545,38.679],[125.61,38.631],[125.658,38.631],[125.528,38.721],[125.479,38.728],[125.448,38.777],[125.411,38.755],[125.434,38.737],[125.419,38.729],[125.389,38.717],[125.356,38.735],[125.341,38.717],[125.301,38.735],[125.308,38.707],[125.278,38.703],[125.243,38.728],[125.267,38.755],[125.241,38.793],[125.225,38.796],[125.217,38.74],[125.188,38.739],[125.137,38.804],[125.152,38.892],[125.199,38.986],[125.271,39.081],[125.335,39.083],[125.284,39.09],[125.287,39.152],[125.344,39.169],[125.329,39.193],[125.344,39.213],[125.411,39.214],[125.394,39.246],[125.445,39.311],[125.416,39.32],[125.405,39.365],[125.459,39.385],[125.357,39.399],[125.384,39.44],[125.343,39.434],[125.414,39.539],[125.45,39.558],[125.445,39.584],[125.286,39.521],[125.21,39.573],[125.225,39.591],[125.158,39.591],[125.171,39.564],[125.117,39.566],[125.098,39.603],[125.048,39.604],[124.958,39.662],[124.938,39.646],[124.902,39.662],[124.882,39.704],[124.771,39.742],[124.746,39.783],[124.757,39.688],[124.73,39.665],[124.744,39.644],[124.695,39.638],[124.637,39.59],[124.611,39.629],[124.647,39.698],[124.585,39.724],[124.564,39.814],[124.418,39.825],[124.397,39.866],[124.322,39.913],[124.37,39.94],[124.406,40.028],[124.5,40.023],[124.41,40.036],[124.37,40.098],[124.361,40.011],[124.294,39.934],[124.118,39.833],[124.088,39.852],[123.986,39.81],[123.942,39.841],[123.888,39.823],[123.808,39.838],[123.773,39.818],[123.643,39.879],[123.657,39.92],[123.631,39.904],[123.591,39.784],[123.563,39.769],[123.513,39.798],[123.428,39.727],[123.408,39.746],[123.417,39.825],[123.387,39.79],[123.314,39.776],[123.245,39.814],[123.265,39.754],[123.21,39.755],[123.206,39.735],[123.269,39.708],[123.223,39.68],[123.128,39.665],[123.108,39.69],[123.009,39.68],[122.978,39.666],[122.996,39.65],[122.964,39.612],[122.849,39.618],[122.688,39.519],[122.648,39.532],[122.588,39.467],[122.562,39.487],[122.555,39.456],[122.47,39.417],[122.396,39.411],[122.29,39.351],[122.251,39.324],[122.24,39.286],[122.115,39.201],[122.105,39.159],[122.163,39.146],[122.048,39.099],[122.042,39.06],[121.888,39.042],[121.923,39.009],[121.827,39.036],[121.895,38.981],[121.86,38.945],[121.772,39.022],[121.725,39.03],[121.739,39.002],[121.636,38.995],[121.656,38.991],[121.653,38.963],[121.587,38.94],[121.694,38.91],[121.696,38.863],[121.553,38.858],[121.485,38.81],[121.237,38.798],[121.218,38.776],[121.245,38.776],[121.198,38.728],[121.153,38.728],[121.115,38.768],[121.139,38.789],[121.111,38.84],[121.149,38.899],[121.086,38.906],[121.118,38.943],[121.219,38.94],[121.334,38.969],[121.334,39.027],[121.375,39.044],[121.467,39.015],[121.674,39.088],[121.681,39.136],[121.593,39.192],[121.633,39.236],[121.59,39.264],[121.68,39.275],[121.78,39.371],[121.837,39.365],[121.943,39.399],[121.931,39.417],[121.849,39.387],[121.708,39.396],[121.718,39.371],[121.526,39.365],[121.492,39.389],[121.436,39.509],[121.354,39.522],[121.306,39.502],[121.223,39.529],[121.306,39.598],[121.45,39.615],[121.464,39.646],[121.498,39.653],[121.533,39.622],[121.526,39.653],[121.55,39.679],[121.457,39.748],[121.485,39.764],[121.471,39.81],[121.536,39.862],[121.616,39.872],[121.685,39.923],[121.774,39.921],[121.81,39.965],[121.874,39.991],[121.875,40.016],[121.827,40.023],[121.996,40.124],[121.991,40.187],[122.092,40.227],[122.106,40.31],[122.211,40.381],[122.204,40.427],[122.25,40.431],[122.302,40.502],[122.225,40.579],[122.15,40.604],[122.138,40.624],[122.168,40.654],[122.159,40.702],[122.122,40.68],[122.049,40.746],[121.851,40.832],[121.826,40.948],[121.868,40.996],[121.778,40.935],[121.74,40.849],[121.575,40.841],[121.361,40.94],[121.299,40.9],[121.176,40.922],[121.08,40.863],[121.08,40.828],[121.05,40.797],[121.03,40.826],[120.982,40.827],[120.94,40.741],[121.021,40.719],[120.825,40.674],[120.798,40.6],[120.679,40.522],[120.659,40.484],[120.604,40.465],[120.597,40.422],[120.546,40.402],[120.548,40.376],[120.588,40.384],[120.591,40.367],[120.502,40.327],[120.505,40.249],[120.472,40.214],[120.309,40.18],[120.261,40.147],[119.95,40.057],[119.915,40.036],[119.912,39.998],[119.774,39.951],[119.536,39.891],[119.531,39.815],[119.429,39.795],[119.35,39.732],[119.285,39.595],[119.209,39.57],[119.209,39.55],[119.243,39.571],[119.229,39.536],[119.281,39.575],[119.256,39.493],[119.305,39.433],[119.279,39.384],[119.185,39.355],[118.926,39.131],[118.894,39.124],[118.97,39.193],[118.881,39.173],[118.874,39.214],[118.796,39.152],[118.527,39.149],[118.529,39.125],[118.326,39.031],[118.235,39.053],[118.141,39.173],[118.028,39.22],[117.886,39.201],[117.757,39.114],[117.715,39.111],[117.751,39.068],[117.775,38.981],[117.702,38.995],[117.584,38.812],[117.544,38.621],[117.716,38.379],[117.837,38.271],[118.054,38.173],[118.065,38.143],[118.216,38.145],[118.449,38.108],[118.543,38.068],[118.655,38.146],[118.76,38.155],[118.84,38.153],[118.95,38.097],[118.925,38.058],[118.997,37.963],[119.092,37.913],[119.117,37.853],[119.243,37.769],[119.26,37.716],[119.256,37.672],[119.218,37.675],[119.12,37.738],[119.069,37.741],[119.037,37.722],[118.97,37.593],[118.945,37.378],[118.961,37.296],[119.146,37.179],[119.441,37.121],[119.771,37.152],[119.897,37.249],[119.846,37.344],[119.859,37.36],[120.188,37.512],[120.323,37.632],[120.306,37.665],[120.216,37.684],[120.368,37.695],[120.463,37.748],[120.556,37.761],[120.738,37.834],[120.926,37.819],[120.941,37.774],[121.033,37.71],[121.138,37.701],[121.134,37.611],[121.172,37.577],[121.308,37.581],[121.375,37.611],[121.354,37.638],[121.394,37.622],[121.43,37.597],[121.398,37.595],[121.382,37.566],[121.447,37.52],[121.477,37.468],[121.57,37.429],[121.676,37.439],[121.634,37.462],[121.587,37.454],[121.635,37.481],[121.732,37.462],[121.938,37.464],[121.957,37.46],[121.95,37.426],[121.988,37.426],[121.978,37.472],[122.026,37.528],[122.072,37.545],[122.067,37.563],[122.122,37.563],[122.152,37.533],[122.13,37.483],[122.183,37.418],[122.245,37.46],[122.296,37.418],[122.688,37.41],[122.679,37.375],[122.656,37.385],[122.571,37.345],[122.595,37.295],[122.55,37.32],[122.56,37.275],[122.629,37.193],[122.574,37.185],[122.574,37.144],[122.51,37.155],[122.471,37.11],[122.454,37.154],[122.436,37.09],[122.457,37.066],[122.402,37.021],[122.424,37.004],[122.436,37.028],[122.54,37.028],[122.533,36.926],[122.507,36.898],[122.499,36.939],[122.406,36.922],[122.436,36.871],[122.32,36.823],[122.185,36.85],[122.197,36.898],[122.266,36.898],[122.163,36.946],[122.166,37.014],[122.143,36.946],[122.094,36.951],[122.081,36.917],[122.033,36.898],[122.049,36.98],[121.926,36.994],[121.95,36.939],[121.786,36.891],[121.728,36.836],[121.649,36.816],[121.684,36.843],[121.637,36.831],[121.625,36.74],[121.594,36.768],[121.526,36.754],[121.496,36.774],[121.607,36.845],[121.512,36.809],[121.459,36.829],[121.471,36.79],[121.453,36.757],[121.378,36.732],[121.402,36.712],[121.314,36.712],[121.158,36.669],[121.08,36.61],[121.032,36.624],[121.024,36.584],[120.929,36.596],[120.933,36.62],[120.851,36.651],[120.751,36.617],[120.75,36.541],[120.779,36.541],[120.85,36.605],[120.928,36.533],[120.964,36.548],[120.936,36.497],[120.95,36.459],[120.906,36.452],[120.867,36.377],[120.826,36.433],[120.832,36.455],[120.807,36.464],[120.751,36.459],[120.714,36.429],[120.687,36.387],[120.722,36.331],[120.644,36.322],[120.705,36.156],[120.628,36.117],[120.552,36.114],[120.536,36.091],[120.474,36.089],[120.354,36.041],[120.292,36.062],[120.362,36.192],[120.306,36.274],[120.274,36.234],[120.275,36.204],[120.299,36.192],[120.285,36.176],[120.216,36.199],[120.219,36.222],[120.117,36.21],[120.097,36.226],[120.086,36.209],[120.109,36.189],[120.09,36.112],[120.168,36.062],[120.175,35.994],[120.23,36.0],[120.243,35.974],[120.285,36.011],[120.299,35.973],[120.227,35.942],[120.175,35.89],[120.189,35.945],[120.097,35.901],[120.039,35.843],[120.003,35.728],[119.938,35.761],[119.908,35.745],[119.936,35.705],[119.902,35.672],[119.905,35.625],[119.86,35.606],[119.84,35.658],[119.744,35.576],[119.733,35.621],[119.648,35.584],[119.552,35.38],[119.508,35.332],[119.424,35.313],[119.358,35.097],[119.221,35.064],[119.193,35.0],[119.192,34.718],[119.229,34.76],[119.312,34.755],[119.347,34.781],[119.442,34.746],[119.474,34.715],[119.457,34.685],[119.648,34.534],[119.729,34.524],[119.826,34.47],[119.94,34.458],[120.079,34.378],[120.257,34.312],[120.371,34.036],[120.413,33.897],[120.4,33.869],[120.505,33.736],[120.512,33.657],[120.484,33.65],[120.634,33.467],[120.667,33.325],[120.75,33.27],[120.73,33.205],[120.807,33.138],[120.792,33.109],[120.819,33.092],[120.826,33.03],[120.896,33.014],[120.905,32.813],[120.852,32.756],[120.86,32.69],[120.84,32.725],[120.83,32.698],[120.907,32.66],[120.944,32.605],[121.086,32.536],[121.101,32.498],[121.157,32.496],[121.389,32.385],[121.419,32.25],[121.361,32.232],[121.443,32.114],[121.531,32.109],[121.655,32.063],[121.799,31.97],[121.922,31.754],[121.915,31.706],[121.817,31.691],[121.607,31.749],[121.286,31.891],[121.115,31.796],[120.978,31.814],[120.941,31.845],[120.941,31.893],[120.811,32.023],[120.634,32.077],[120.491,32.082],[120.362,32.026],[120.267,31.949],[120.131,31.943],[119.992,32.016],[119.912,32.124],[119.922,32.217],[119.9,32.198],[119.842,32.299],[119.758,32.327],[119.692,32.32],[119.641,32.359],[119.613,32.355],[119.685,32.292],[119.649,32.22],[119.606,32.197],[119.645,32.195],[119.69,32.235],[119.789,32.199],[119.764,32.163],[119.772,32.127],[119.856,32.087],[120.006,31.95],[120.131,31.912],[120.23,31.909],[120.456,31.983],[120.469,32.025],[120.75,31.978],[120.825,31.829],[120.808,31.81],[120.751,31.825],[120.717,31.861],[120.731,31.814],[121.014,31.743],[121.144,31.685],[121.32,31.505],[121.725,31.282],[121.951,30.982],[121.977,30.915],[121.96,30.874],[121.543,30.816],[121.411,30.767],[121.334,30.703],[121.203,30.665],[121.121,30.593],[120.998,30.558],[120.932,30.473],[120.94,30.422],[120.895,30.401],[120.915,30.375],[120.832,30.305],[120.787,30.294],[120.698,30.394],[120.479,30.404],[120.43,30.39],[120.379,30.274],[120.258,30.298],[120.147,30.199],[120.179,30.201],[120.274,30.278],[120.35,30.241],[120.385,30.25],[120.45,30.369],[120.622,30.373],[120.652,30.359],[120.699,30.252],[120.734,30.232],[120.632,30.122],[120.682,30.085],[120.765,30.087],[120.792,30.066],[120.784,30.089],[120.688,30.098],[120.646,30.127],[120.751,30.226],[120.893,30.17],[120.994,30.211],[121.15,30.326],[121.254,30.348],[121.377,30.325],[121.43,30.293],[121.658,30.018],[121.732,29.979],[121.722,29.961],[121.767,29.973],[121.915,29.919],[121.936,29.887],[122.129,29.904],[122.136,29.885],[122.115,29.872],[121.983,29.823],[121.902,29.753],[121.873,29.754],[121.862,29.708],[121.687,29.563],[121.574,29.552],[121.531,29.51],[121.511,29.549],[121.443,29.524],[121.455,29.489],[121.428,29.468],[121.443,29.415],[121.505,29.484],[121.492,29.456],[121.512,29.438],[121.478,29.413],[121.485,29.391],[121.57,29.475],[121.711,29.539],[121.731,29.518],[121.764,29.531],[121.778,29.469],[121.812,29.49],[121.845,29.536],[121.745,29.545],[121.796,29.601],[121.916,29.641],[121.971,29.593],[121.95,29.538],[121.91,29.525],[121.971,29.449],[121.957,29.408],[121.923,29.418],[121.931,29.324],[121.9,29.299],[121.94,29.264],[121.974,29.285],[121.991,29.257],[121.953,29.25],[121.943,29.196],[121.841,29.161],[121.785,29.168],[121.8,29.305],[121.841,29.319],[121.788,29.329],[121.787,29.374],[121.759,29.36],[121.774,29.254],[121.724,29.182],[121.652,29.183],[121.64,29.307],[121.625,29.301],[121.629,29.188],[121.574,29.305],[121.574,29.278],[121.526,29.278],[121.536,29.258],[121.504,29.179],[121.48,29.197],[121.456,29.161],[121.409,29.161],[121.456,29.134],[121.402,29.107],[121.621,29.113],[121.615,29.058],[121.537,29.061],[121.532,29.02],[121.557,29.049],[121.642,29.051],[121.69,29.017],[121.654,28.989],[121.718,28.949],[121.684,28.915],[121.587,28.963],[121.571,28.93],[121.517,28.956],[121.492,28.928],[121.611,28.891],[121.624,28.842],[121.67,28.825],[121.636,28.805],[121.663,28.791],[121.618,28.762],[121.621,28.736],[121.503,28.7],[121.351,28.712],[121.238,28.764],[121.214,28.807],[121.142,28.846],[121.16,28.814],[121.299,28.723],[121.258,28.675],[121.414,28.697],[121.51,28.657],[121.582,28.505],[121.512,28.489],[121.608,28.477],[121.584,28.443],[121.656,28.339],[121.586,28.257],[121.581,28.301],[121.541,28.322],[121.473,28.331],[121.436,28.297],[121.409,28.305],[121.396,28.284],[121.416,28.256],[121.365,28.226],[121.354,28.188],[121.375,28.195],[121.374,28.173],[121.346,28.145],[121.225,28.239],[121.249,28.27],[121.203,28.332],[121.265,28.366],[121.214,28.361],[121.169,28.385],[121.13,28.306],[121.025,28.305],[121.058,28.28],[121.122,28.284],[121.125,28.236],[121.086,28.167],[121.009,28.103],[120.965,27.987],[120.82,27.989],[120.731,28.036],[120.606,28.042],[120.577,28.116],[120.56,28.113],[120.589,28.027],[120.674,28.022],[120.835,27.956],[120.868,27.883],[120.807,27.835],[120.723,27.716],[120.635,27.763],[120.672,27.711],[120.676,27.66],[120.666,27.625],[120.597,27.57],[120.618,27.516],[120.682,27.482],[120.646,27.444],[120.635,27.38],[120.546,27.403],[120.54,27.365],[120.505,27.345],[120.549,27.321],[120.518,27.263],[120.518,27.202],[120.468,27.182],[120.46,27.22],[120.422,27.222],[120.429,27.174],[120.376,27.236],[120.347,27.249],[120.303,27.242],[120.288,27.264],[120.319,27.29],[120.299,27.298],[120.312,27.318],[120.224,27.311],[120.244,27.29],[120.226,27.269],[120.196,27.298],[120.182,27.217],[120.257,27.257],[120.306,27.215],[120.347,27.243],[120.365,27.21],[120.347,27.18],[120.37,27.187],[120.422,27.147],[120.374,27.147],[120.408,27.14],[120.367,27.125],[120.395,27.106],[120.378,27.099],[120.244,27.133],[120.278,27.064],[120.258,27.073],[120.216,27.037],[120.242,27.034],[120.255,26.997],[120.149,26.982],[120.236,26.966],[120.219,26.915],[120.126,26.927],[120.096,26.887],[120.032,26.9],[120.055,26.889],[120.025,26.838],[120.128,26.797],[120.098,26.758],[120.149,26.721],[120.102,26.689],[120.134,26.646],[120.08,26.617],[120.08,26.646],[120.015,26.611],[119.96,26.611],[119.936,26.56],[119.884,26.523],[119.847,26.524],[119.833,26.55],[119.854,26.598],[119.984,26.654],[119.977,26.674],[120.011,26.721],[120.032,26.717],[120.08,26.797],[119.925,26.792],[119.936,26.759],[119.888,26.687],[119.902,26.66],[119.88,26.655],[119.857,26.654],[119.829,26.715],[119.792,26.688],[119.802,26.767],[119.84,26.79],[119.792,26.79],[119.797,26.816],[119.846,26.852],[119.782,26.829],[119.756,26.738],[119.73,26.743],[119.712,26.808],[119.686,26.812],[119.678,26.763],[119.725,26.698],[119.627,26.749],[119.606,26.797],[119.552,26.749],[119.559,26.708],[119.606,26.695],[119.6,26.646],[119.541,26.656],[119.6,26.57],[119.675,26.619],[119.735,26.612],[119.736,26.591],[119.785,26.578],[119.766,26.534],[119.799,26.516],[119.785,26.502],[119.819,26.453],[119.792,26.413],[119.762,26.407],[119.654,26.498],[119.566,26.455],[119.573,26.438],[119.648,26.437],[119.656,26.356],[119.689,26.338],[119.682,26.317],[119.747,26.328],[119.754,26.372],[119.771,26.365],[119.826,26.427],[119.851,26.393],[119.84,26.379],[119.95,26.365],[119.877,26.313],[119.801,26.318],[119.793,26.284],[119.764,26.297],[119.654,26.272],[119.634,26.255],[119.668,26.242],[119.668,26.222],[119.6,26.176],[119.6,26.146],[119.561,26.125],[119.459,25.982],[119.436,25.981],[119.415,26.009],[119.277,26.053],[119.216,26.1],[119.094,26.146],[119.157,26.091],[119.195,26.088],[119.247,25.967],[119.33,25.944],[119.441,25.964],[119.49,25.994],[119.519,26.045],[119.566,26.05],[119.695,26.003],[119.675,25.926],[119.616,25.893],[119.6,25.844],[119.584,25.877],[119.566,25.872],[119.621,25.76],[119.59,25.687],[119.535,25.706],[119.449,25.687],[119.492,25.565],[119.558,25.564],[119.579,25.585],[119.568,25.547],[119.593,25.529],[119.566,25.516],[119.6,25.508],[119.573,25.488],[119.604,25.491],[119.628,25.461],[119.614,25.439],[119.646,25.393],[119.62,25.365],[119.655,25.358],[119.579,25.344],[119.6,25.371],[119.576,25.467],[119.539,25.461],[119.536,25.419],[119.558,25.405],[119.544,25.377],[119.483,25.371],[119.507,25.474],[119.466,25.475],[119.447,25.439],[119.433,25.46],[119.449,25.505],[119.357,25.527],[119.381,25.591],[119.36,25.577],[119.343,25.609],[119.305,25.605],[119.321,25.587],[119.278,25.57],[119.238,25.482],[119.103,25.42],[119.173,25.325],[119.203,25.358],[119.223,25.317],[119.181,25.289],[119.201,25.26],[119.243,25.33],[119.278,25.33],[119.348,25.268],[119.344,25.242],[119.281,25.241],[119.289,25.189],[119.256,25.176],[119.229,25.193],[119.176,25.177],[119.142,25.221],[119.116,25.214],[119.104,25.183],[119.153,25.14],[119.093,25.136],[119.099,25.111],[119.065,25.125],[119.079,25.152],[119.065,25.163],[119.044,25.125],[119.029,25.141],[119.069,25.217],[118.969,25.226],[119.027,25.278],[118.984,25.283],[118.876,25.244],[118.865,25.228],[118.911,25.217],[118.915,25.179],[118.948,25.197],[118.975,25.183],[118.943,25.109],[118.858,25.098],[118.849,25.074],[118.954,25.003],[119.004,25.05],[118.983,24.995],[118.997,24.953],[119.018,24.96],[118.977,24.934],[118.964,24.954],[118.912,24.953],[118.91,24.907],[118.934,24.886],[118.973,24.894],[118.952,24.871],[118.792,24.891],[118.716,24.844],[118.698,24.86],[118.73,24.901],[118.696,24.94],[118.689,24.896],[118.668,24.953],[118.64,24.916],[118.671,24.875],[118.572,24.885],[118.613,24.856],[118.638,24.772],[118.702,24.81],[118.72,24.769],[118.763,24.763],[118.685,24.666],[118.654,24.693],[118.642,24.679],[118.634,24.628],[118.664,24.612],[118.661,24.59],[118.62,24.545],[118.554,24.518],[118.554,24.553],[118.578,24.56],[118.428,24.631],[118.431,24.7],[118.401,24.672],[118.422,24.624],[118.405,24.607],[118.352,24.582],[118.284,24.598],[118.219,24.541],[118.181,24.576],[118.215,24.615],[118.174,24.624],[118.188,24.657],[118.16,24.693],[118.11,24.584],[118.044,24.618],[118.037,24.561],[118.003,24.562],[118.009,24.581],[117.975,24.553],[118.058,24.516],[118.0,24.471],[118.022,24.446],[117.868,24.49],[117.826,24.48],[117.901,24.453],[117.791,24.467],[117.907,24.385],[118.043,24.407],[118.016,24.327],[118.091,24.341],[118.126,24.262],[118.072,24.255],[117.989,24.193],[117.979,24.162],[117.944,24.213],[117.907,24.186],[117.938,24.162],[117.896,24.087],[117.894,24.028],[117.839,24.024],[117.748,23.908],[117.729,23.919],[117.738,23.951],[117.798,24.022],[117.762,24.015],[117.763,24.07],[117.75,24.037],[117.724,24.034],[117.667,24.063],[117.709,24.035],[117.695,23.954],[117.649,23.909],[117.626,23.84],[117.639,23.794],[117.592,23.737],[117.598,23.852],[117.571,23.903],[117.417,23.947],[117.41,23.913],[117.469,23.912],[117.5,23.874],[117.49,23.833],[117.434,23.776],[117.382,23.795],[117.319,23.762],[117.277,23.782],[117.292,23.762],[117.264,23.655],[117.279,23.636],[117.257,23.616],[117.239,23.605],[117.23,23.693],[117.209,23.665],[117.219,23.63],[117.151,23.607],[117.084,23.551],[117.068,23.651],[117.023,23.659],[116.951,23.611],[116.918,23.638],[116.941,23.659],[116.917,23.663],[116.872,23.607],[116.883,23.56],[116.85,23.511],[116.867,23.45],[116.773,23.349],[116.658,23.354],[116.523,23.419],[116.523,23.378],[116.573,23.324],[116.749,23.326],[116.777,23.24],[116.805,23.236],[116.784,23.212],[116.706,23.277],[116.667,23.281],[116.715,23.244],[116.671,23.215],[116.647,23.163],[116.615,23.178],[116.612,23.239],[116.509,23.234],[116.527,23.201],[116.564,23.223],[116.605,23.21],[116.534,23.109],[116.563,23.019],[116.522,22.998],[116.495,22.939],[116.38,22.929],[116.289,22.979],[116.214,22.983],[116.201,22.973],[116.281,22.958],[116.145,22.848],[116.096,22.826],[116.091,22.868],[116.124,22.895],[116.042,22.933],[116.087,22.89],[116.076,22.868],[115.81,22.746],[115.788,22.798],[115.814,22.776],[115.805,22.815],[115.697,22.851],[115.684,22.878],[115.73,22.934],[115.578,22.877],[115.561,22.849],[115.533,22.862],[115.548,22.895],[115.451,22.932],[115.406,22.925],[115.427,22.901],[115.483,22.902],[115.494,22.861],[115.468,22.849],[115.559,22.836],[115.612,22.864],[115.527,22.767],[115.524,22.742],[115.556,22.714],[115.567,22.747],[115.59,22.737],[115.563,22.706],[115.575,22.668],[115.465,22.701],[115.374,22.694],[115.338,22.733],[115.424,22.762],[115.411,22.788],[115.364,22.764],[115.331,22.789],[115.233,22.788],[115.233,22.805],[115.32,22.851],[115.304,22.903],[115.246,22.835],[115.173,22.821],[115.18,22.785],[115.133,22.811],[115.065,22.796],[115.018,22.737],[115.029,22.708],[114.985,22.689],[114.955,22.704],[114.942,22.754],[114.863,22.763],[114.881,22.721],[114.927,22.717],[114.967,22.676],[114.902,22.598],[114.919,22.561],[114.896,22.548],[114.866,22.602],[114.754,22.59],[114.744,22.609],[114.742,22.733],[114.813,22.775],[114.817,22.8],[114.775,22.816],[114.734,22.776],[114.695,22.793],[114.563,22.733],[114.571,22.702],[114.522,22.706],[114.507,22.647],[114.59,22.644],[114.495,22.562],[114.509,22.55],[114.543,22.569],[114.618,22.514],[114.516,22.453],[114.485,22.468],[114.48,22.546],[114.409,22.612],[114.276,22.588],[114.21,22.534],[114.255,22.551],[114.289,22.505],[114.335,22.506],[114.254,22.452],[114.212,22.471],[114.217,22.448],[114.167,22.448],[114.212,22.421],[114.209,22.399],[114.238,22.435],[114.273,22.41],[114.289,22.426],[114.276,22.444],[114.324,22.48],[114.348,22.423],[114.36,22.461],[114.4,22.436],[114.401,22.413],[114.382,22.419],[114.37,22.398],[114.39,22.366],[114.358,22.332],[114.319,22.389],[114.278,22.391],[114.276,22.348],[114.258,22.362],[114.273,22.321],[114.312,22.297],[114.289,22.287],[114.297,22.258],[114.256,22.322],[114.239,22.282],[114.195,22.318],[114.172,22.289],[114.105,22.37],[114.021,22.35],[113.971,22.387],[113.945,22.362],[113.914,22.376],[113.897,22.409],[113.999,22.489],[114.03,22.478],[114.031,22.496],[114.058,22.505],[114.085,22.523],[114.082,22.529],[114.042,22.507],[113.964,22.538],[113.948,22.49],[113.91,22.486],[113.89,22.453],[113.866,22.511],[113.894,22.521],[113.822,22.587],[113.773,22.672],[113.758,22.753],[113.654,22.759],[113.655,22.819],[113.617,22.89],[113.617,22.836],[113.606,22.847],[113.61,22.905],[113.592,22.889],[113.638,23.035],[113.597,22.918],[113.617,23.035],[113.576,22.939],[113.583,23.021],[113.542,22.987],[113.536,23.063],[113.582,23.098],[113.72,23.138],[113.83,23.117],[113.703,23.158],[113.542,23.086],[113.509,23.062],[113.417,23.097],[113.399,23.083],[113.481,23.052],[113.502,23.02],[113.484,22.924],[113.43,22.931],[113.308,22.894],[113.213,22.905],[113.292,22.877],[113.35,22.89],[113.494,22.775],[113.44,22.739],[113.378,22.767],[113.466,22.716],[113.599,22.575],[113.595,22.523],[113.546,22.438],[113.558,22.381],[113.61,22.37],[113.574,22.301],[113.588,22.238],[113.561,22.234],[113.523,22.213],[113.484,22.155],[113.426,22.186],[113.357,22.302],[113.276,22.372],[113.165,22.576],[113.16,22.488],[113.227,22.425],[113.402,22.18],[113.303,22.183],[113.251,22.116],[113.247,22.054],[113.157,22.025],[113.111,22.099],[113.127,22.161],[113.111,22.219],[113.085,22.208],[113.058,22.121],[113.027,22.143],[113.021,22.126],[113.026,21.949],[112.912,21.856],[112.826,21.966],[112.744,21.932],[112.73,21.89],[112.645,21.849],[112.648,21.823],[112.608,21.775],[112.551,21.773],[112.426,21.845],[112.411,21.901],[112.494,21.966],[112.436,21.946],[112.391,21.956],[112.376,21.987],[112.397,22.069],[112.365,22.034],[112.357,21.98],[112.402,21.801],[112.363,21.733],[112.286,21.709],[112.245,21.707],[112.182,21.753],[112.203,21.807],[112.193,21.843],[112.173,21.814],[112.028,21.797],[112.007,21.819],[112.041,21.884],[111.969,21.824],[111.89,21.925],[111.904,21.815],[112.0,21.774],[111.868,21.677],[111.839,21.678],[111.854,21.707],[111.877,21.699],[111.861,21.722],[111.836,21.717],[111.835,21.767],[111.807,21.743],[111.678,21.781],[111.761,21.726],[111.78,21.675],[111.774,21.65],[111.747,21.644],[111.788,21.616],[111.713,21.623],[111.63,21.53],[111.582,21.582],[111.596,21.534],[111.476,21.514],[111.473,21.555],[111.444,21.564],[111.432,21.603],[111.411,21.568],[111.438,21.534],[111.363,21.541],[111.35,21.527],[111.404,21.527],[111.267,21.439],[111.253,21.445],[111.301,21.499],[111.192,21.531],[111.158,21.514],[111.226,21.499],[111.144,21.466],[111.088,21.473],[111.13,21.499],[111.088,21.493],[111.028,21.541],[110.986,21.514],[111.014,21.486],[110.98,21.445],[111.042,21.485],[111.069,21.473],[110.993,21.425],[110.966,21.433],[110.87,21.383],[110.768,21.398],[110.705,21.349],[110.651,21.26],[110.678,21.349],[110.643,21.322],[110.636,21.37],[110.755,21.413],[110.76,21.445],[110.636,21.381],[110.616,21.301],[110.636,21.23],[110.575,21.247],[110.589,21.226],[110.481,21.217],[110.431,21.191],[110.424,21.288],[110.479,21.273],[110.486,21.301],[110.445,21.308],[110.486,21.336],[110.465,21.329],[110.465,21.349],[110.434,21.309],[110.437,21.398],[110.42,21.377],[110.401,21.387],[110.369,21.425],[110.389,21.452],[110.358,21.436],[110.394,21.364],[110.389,21.329],[110.328,21.336],[110.408,21.238],[110.399,21.177],[110.269,21.089],[110.219,21.028],[110.205,21.082],[110.196,21.071],[110.157,20.986],[110.143,20.992],[110.177,20.862],[110.157,20.877],[110.157,20.849],[110.369,20.849],[110.409,20.751],[110.384,20.713],[110.356,20.732],[110.342,20.822],[110.321,20.794],[110.332,20.768],[110.308,20.753],[110.337,20.726],[110.301,20.657],[110.328,20.678],[110.314,20.637],[110.363,20.643],[110.409,20.586],[110.479,20.568],[110.534,20.478],[110.407,20.305],[110.362,20.305],[110.28,20.253],[110.237,20.275],[110.128,20.248],[110.038,20.302],[109.966,20.281],[109.917,20.239],[109.929,20.326],[109.863,20.406],[109.904,20.431],[109.982,20.352],[110.01,20.434],[109.965,20.478],[109.958,20.452],[109.944,20.461],[109.931,20.506],[109.917,20.445],[109.896,20.493],[109.822,20.517],[109.848,20.596],[109.821,20.555],[109.802,20.616],[109.746,20.63],[109.752,20.674],[109.828,20.698],[109.841,20.684],[109.86,20.715],[109.787,20.691],[109.756,20.75],[109.773,20.767],[109.76,20.855],[109.732,20.855],[109.739,20.808],[109.704,20.842],[109.718,20.808],[109.666,20.881],[109.661,20.928],[109.691,20.959],[109.698,21.041],[109.712,21.034],[109.67,21.123],[109.704,21.178],[109.752,21.164],[109.773,21.215],[109.766,21.356],[109.787,21.329],[109.807,21.356],[109.924,21.363],[109.905,21.391],[109.951,21.458],[109.925,21.465],[109.944,21.493],[109.859,21.483],[109.841,21.507],[109.814,21.458],[109.801,21.555],[109.77,21.552],[109.773,21.582],[109.748,21.575],[109.748,21.545],[109.773,21.486],[109.741,21.474],[109.65,21.52],[109.677,21.623],[109.637,21.602],[109.636,21.568],[109.608,21.575],[109.615,21.65],[109.585,21.631],[109.561,21.671],[109.561,21.707],[109.594,21.746],[109.568,21.76],[109.493,21.699],[109.521,21.666],[109.465,21.664],[109.53,21.636],[109.573,21.582],[109.531,21.492],[109.472,21.466],[109.472,21.499],[109.424,21.452],[109.344,21.454],[109.321,21.48],[109.299,21.443],[109.245,21.432],[109.239,21.486],[109.215,21.417],[109.149,21.439],[109.156,21.404],[109.139,21.402],[109.04,21.45],[109.06,21.48],[109.143,21.51],[109.136,21.603],[109.046,21.603],[109.067,21.644],[108.992,21.609],[108.928,21.615],[108.897,21.671],[108.855,21.685],[108.865,21.74],[108.924,21.767],[108.869,21.754],[108.876,21.801],[108.85,21.792],[108.861,21.815],[108.801,21.818],[108.78,21.815],[108.821,21.801],[108.844,21.745],[108.817,21.716],[108.806,21.758],[108.78,21.726],[108.834,21.686],[108.821,21.644],[108.861,21.644],[108.85,21.626],[108.787,21.641],[108.739,21.616],[108.745,21.603],[108.711,21.65],[108.752,21.65],[108.752,21.692],[108.739,21.671],[108.713,21.688],[108.725,21.746],[108.683,21.705],[108.649,21.733],[108.683,21.74],[108.646,21.751],[108.677,21.815],[108.656,21.795],[108.642,21.822],[108.636,21.774],[108.615,21.788],[108.629,21.746],[108.594,21.74],[108.608,21.788],[108.569,21.794],[108.636,21.89],[108.594,21.918],[108.56,21.895],[108.573,21.952],[108.553,21.952],[108.538,21.914],[108.505,21.911],[108.519,21.89],[108.485,21.877],[108.491,21.856],[108.463,21.863],[108.478,21.945],[108.449,21.866],[108.505,21.788],[108.491,21.74],[108.463,21.74],[108.505,21.719],[108.478,21.705],[108.505,21.671],[108.52,21.713],[108.533,21.719],[108.519,21.671],[108.553,21.699],[108.565,21.679],[108.547,21.643],[108.512,21.644],[108.533,21.63],[108.519,21.596],[108.481,21.582],[108.489,21.608],[108.505,21.603],[108.491,21.623],[108.463,21.596],[108.471,21.562],[108.402,21.56],[108.391,21.595],[108.432,21.583],[108.444,21.623],[108.416,21.63],[108.471,21.671],[108.41,21.664],[108.424,21.699],[108.386,21.673],[108.338,21.697],[108.341,21.726],[108.311,21.682],[108.328,21.63],[108.306,21.63],[108.293,21.589],[108.314,21.582],[108.226,21.508],[108.21,21.514],[108.253,21.589],[108.227,21.626],[108.238,21.644],[108.197,21.637],[108.21,21.603],[108.176,21.576],[108.066,21.562],[108.071,21.537],[108.0,21.553],[108.0,52.0],[141.323,52.0],[141.43,51.942],[141.408,51.917]],[[126.159,37.232],[126.122,37.211],[126.089,37.226],[126.105,37.268]],[[124.844,38.555],[124.877,38.536],[124.904,38.494],[124.79,38.517]],[[124.85,39.517],[124.88,39.612],[124.927,39.605],[124.91,39.594],[124.934,39.551],[124.819,39.495]],[[126.795,26.306],[126.704,26.355],[126.707,26.379],[126.752,26.391],[126.801,26.368],[126.807,26.333]],[[126.954,33.465],[126.841,33.31],[126.566,33.233],[126.333,33.238],[126.27,33.198],[126.171,33.269],[126.161,33.301],[126.196,33.367],[126.311,33.464],[126.649,33.553],[126.792,33.564],[126.898,33.519],[126.932,33.465]],[[126.616,34.157],[126.518,34.127],[126.506,34.154],[126.533,34.179]],[[126.649,34.124],[126.636,34.187],[126.654,34.197],[126.679,34.147]],[[126.86,34.162],[126.857,34.194],[126.882,34.213],[126.925,34.185],[126.902,34.152]],[[126.559,34.189],[126.56,34.235],[126.616,34.213],[126.584,34.176]],[[126.85,34.305],[126.758,34.336],[126.838,34.354],[126.893,34.341]],[[126.732,34.289],[126.645,34.337],[126.654,34.395],[126.722,34.381],[126.771,34.292]],[[127.039,34.313],[127.046,34.335],[126.991,34.356],[127.025,34.381],[127.097,34.338],[127.065,34.34]],[[126.931,34.394],[126.946,34.412],[126.941,34.374],[126.903,34.356],[126.883,34.385],[126.868,34.371],[126.863,34.41]],[[126.84,34.432],[126.861,34.393],[126.825,34.395],[126.776,34.355],[126.753,34.387],[126.768,34.411],[126.802,34.436]],[[127.495,34.414],[127.453,34.471],[127.51,34.47],[127.536,34.435]],[[127.117,34.438],[127.111,34.465],[127.14,34.479],[127.221,34.486],[127.245,34.464],[127.21,34.424]],[[126.309,34.418],[126.198,34.356],[126.145,34.355],[126.153,34.388],[126.103,34.403],[126.116,34.436],[126.227,34.528],[126.268,34.522],[126.248,34.575],[126.322,34.534],[126.349,34.547],[126.38,34.498],[126.346,34.409]],[[127.436,34.517],[127.466,34.541],[127.462,34.513],[127.505,34.493],[127.456,34.479]],[[127.732,34.508],[127.708,34.534],[127.748,34.551],[127.794,34.498]],[[127.798,34.58],[127.736,34.625],[127.768,34.666],[127.763,34.713],[127.786,34.718],[127.818,34.616]],[[126.31,34.854],[126.231,34.855],[126.293,34.881],[126.297,34.918],[126.345,34.896],[126.319,34.871],[126.36,34.859],[126.362,34.837],[126.342,34.822]],[[126.354,36.434],[126.364,36.473],[126.328,36.471],[126.315,36.582],[126.36,36.609],[126.379,36.518],[126.405,36.493],[126.384,36.487],[126.405,36.48],[126.432,36.408],[126.364,36.411],[126.378,36.446]],[[126.561,37.251],[126.541,37.283],[126.573,37.288],[126.619,37.242],[126.539,37.198]],[[126.442,37.235],[126.444,37.273],[126.494,37.274],[126.469,37.233]],[[126.583,37.49],[126.443,37.421],[126.365,37.442],[126.356,37.466],[126.494,37.508],[126.515,37.534]],[[126.309,37.742],[126.379,37.679],[126.37,37.658],[126.282,37.699]],[[126.37,37.631],[126.417,37.652],[126.369,37.719],[126.37,37.785],[126.425,37.824],[126.516,37.767],[126.542,37.631],[126.5,37.596],[126.41,37.602]],[[126.22,37.771],[126.261,37.815],[126.343,37.792],[126.318,37.762]],[[128.31,26.705],[128.243,26.633],[128.152,26.612],[128.138,26.554],[128.056,26.55],[127.947,26.451],[127.852,26.441],[127.839,26.425],[127.92,26.31],[127.828,26.316],[127.771,26.216],[127.775,26.185],[127.824,26.187],[127.797,26.14],[127.725,26.09],[127.652,26.084],[127.638,26.215],[127.678,26.231],[127.742,26.321],[127.723,26.43],[127.805,26.448],[127.831,26.488],[127.938,26.532],[127.96,26.564],[127.956,26.595],[127.886,26.62],[127.878,26.695],[127.987,26.693],[127.996,26.639],[128.057,26.645],[128.111,26.674],[128.111,26.703],[128.226,26.801],[128.255,26.886],[128.338,26.797]],[[128.707,27.449],[128.56,27.351],[128.532,27.362],[128.526,27.397],[128.538,27.418],[128.619,27.416]],[[128.929,27.687],[128.895,27.728],[128.879,27.825],[128.895,27.891],[128.947,27.914],[128.989,27.811],[129.03,27.773],[128.976,27.696]],[[129.29,28.093],[129.279,28.077],[129.263,28.099],[129.221,28.099],[129.181,28.19],[129.269,28.175],[129.252,28.144],[129.326,28.123],[129.35,28.086]],[[129.625,28.403],[129.499,28.288],[129.447,28.291],[129.42,28.25],[129.468,28.216],[129.402,28.163],[129.352,28.161],[129.376,28.12],[129.287,28.178],[129.269,28.229],[129.242,28.214],[129.146,28.25],[129.271,28.255],[129.29,28.284],[129.228,28.305],[129.264,28.329],[129.451,28.392],[129.475,28.421],[129.516,28.393],[129.533,28.43],[129.626,28.483],[129.616,28.439],[129.644,28.44],[129.667,28.503],[129.688,28.509],[129.721,28.435]],[[128.788,32.649],[128.772,32.632],[128.795,32.61],[128.773,32.572],[128.736,32.603],[128.653,32.591],[128.6,32.614],[128.624,32.667],[128.639,32.635],[128.653,32.668],[128.642,32.761],[128.661,32.783],[128.7,32.744],[128.808,32.8],[128.811,32.766],[128.85,32.743],[128.842,32.704],[128.901,32.646]],[[128.835,32.788],[128.837,32.834],[128.874,32.799],[128.868,32.838],[128.909,32.801],[128.875,32.763]],[[128.978,32.864],[128.965,32.898],[128.996,32.891],[128.979,32.92],[129.01,32.925],[129.028,32.856]],[[129.091,32.891],[129.097,32.857],[129.068,32.861],[129.065,32.818],[129.046,32.822],[129.048,32.91],[128.979,32.948],[129.02,32.981],[129.054,32.979],[129.049,33.04],[129.084,33.023],[129.108,33.167],[129.124,33.109],[129.098,32.988],[129.17,33.006],[129.183,32.985]],[[129.536,33.008],[129.608,33.064],[129.635,33.062],[129.559,32.997]],[[129.075,33.26],[129.128,33.302],[129.15,33.277],[129.127,33.248]],[[129.493,33.245],[129.413,33.178],[129.343,33.18],[129.35,33.213],[129.385,33.183],[129.407,33.194],[129.378,33.215],[129.417,33.237],[129.406,33.275],[129.437,33.297],[129.443,33.348],[129.495,33.358],[129.508,33.382],[129.523,33.368],[129.539,33.379],[129.525,33.405],[129.556,33.411],[129.562,33.366]],[[129.297,34.219],[129.297,34.17],[129.248,34.1],[129.172,34.107],[129.207,34.329],[129.228,34.321],[129.224,34.293],[129.28,34.323],[129.313,34.28],[129.343,34.293],[129.318,34.258],[129.325,34.229]],[[129.473,34.579],[129.359,34.391],[129.393,34.411],[129.388,34.367],[129.408,34.352],[129.368,34.307],[129.325,34.305],[129.305,34.325],[129.345,34.327],[129.347,34.356],[129.305,34.343],[129.309,34.384],[129.286,34.344],[129.229,34.356],[129.272,34.376],[129.269,34.433],[129.311,34.461],[129.276,34.462],[129.326,34.535],[129.289,34.57],[129.323,34.648],[129.378,34.645],[129.423,34.695],[129.465,34.701],[129.488,34.676],[129.469,34.653],[129.488,34.646],[129.481,34.62],[129.453,34.619]],[[128.235,34.614],[128.233,34.651],[128.297,34.637],[128.282,34.62]],[[128.421,34.789],[128.437,34.78],[128.407,34.763],[128.369,34.797],[128.38,34.81],[128.332,34.826],[128.428,34.827],[128.439,34.794]],[[128.06,34.708],[127.975,34.7],[127.938,34.767],[127.906,34.713],[127.868,34.722],[127.827,34.851],[127.873,34.924],[127.902,34.94],[127.931,34.926],[127.937,34.901],[127.906,34.869],[127.962,34.807],[128.07,34.815]],[[128.686,34.808],[128.657,34.757],[128.694,34.736],[128.584,34.705],[128.618,34.726],[128.605,34.767],[128.573,34.753],[128.56,34.782],[128.592,34.791],[128.605,34.835],[128.529,34.808],[128.488,34.869],[128.574,34.91],[128.646,34.891],[128.611,34.955],[128.694,34.986],[128.682,35.005],[128.703,35.033],[128.725,35.019],[128.734,34.935],[128.714,34.876],[128.748,34.886],[128.743,34.845],[128.721,34.842],[128.742,34.791]],[[127.972,34.846],[128.018,34.917],[128.013,34.869],[128.046,34.894],[128.082,34.836]],[[131.212,25.829],[131.247,25.877],[131.277,25.858],[131.252,25.819]],[[130.03,28.373],[129.995,28.291],[129.914,28.297],[129.976,28.343]],[[129.851,29.887],[129.927,29.826],[129.92,29.82],[129.863,29.825],[129.84,29.85]],[[130.438,30.239],[130.376,30.394],[130.423,30.399],[130.499,30.468],[130.675,30.375],[130.647,30.291],[130.577,30.236],[130.518,30.227]],[[130.212,30.421],[130.142,30.489],[130.202,30.482],[130.262,30.435]],[[131.071,30.769],[131.036,30.557],[130.983,30.519],[130.962,30.373],[130.87,30.344],[130.851,30.47],[130.87,30.464],[130.93,30.541],[130.951,30.595],[130.939,30.672],[131.0,30.746],[131.027,30.819],[131.062,30.841],[131.088,30.783]],[[129.678,31.63],[129.655,31.66],[129.754,31.744],[129.783,31.8],[129.8,31.745],[129.729,31.644]],[[129.929,31.827],[129.876,31.811],[129.854,31.855],[129.824,31.842],[129.823,31.863],[129.845,31.881],[129.91,31.846],[129.913,31.868],[129.933,31.868]],[[130.135,32.118],[130.113,32.208],[130.187,32.196],[130.167,32.114]],[[130.181,32.318],[130.075,32.221],[129.995,32.191],[130.009,32.252],[129.958,32.238],[129.961,32.252],[130.064,32.307],[130.009,32.306],[129.98,32.333],[129.994,32.424],[130.03,32.482],[130.003,32.533],[130.043,32.519],[130.14,32.548],[130.189,32.522],[130.208,32.373]],[[130.343,32.422],[130.242,32.395],[130.214,32.45],[130.363,32.527],[130.383,32.509],[130.457,32.526],[130.469,32.512],[130.435,32.493],[130.393,32.397],[130.362,32.375]],[[131.633,32.395],[131.447,31.877],[131.456,31.822],[131.496,31.796],[131.455,31.621],[131.391,31.549],[131.394,31.491],[131.338,31.373],[131.25,31.388],[131.213,31.455],[131.151,31.471],[131.072,31.45],[131.014,31.363],[131.104,31.329],[131.074,31.282],[131.132,31.28],[131.06,31.225],[131.008,31.221],[130.941,31.121],[130.792,31.078],[130.658,31.003],[130.663,31.07],[130.743,31.121],[130.795,31.344],[130.747,31.435],[130.703,31.459],[130.696,31.546],[130.591,31.586],[130.638,31.623],[130.688,31.619],[130.722,31.597],[130.723,31.563],[130.759,31.564],[130.81,31.651],[130.776,31.71],[130.645,31.715],[130.529,31.513],[130.516,31.453],[130.563,31.334],[130.624,31.276],[130.66,31.271],[130.64,31.186],[130.586,31.155],[130.522,31.169],[130.495,31.227],[130.451,31.249],[130.222,31.246],[130.179,31.328],[130.208,31.337],[130.119,31.409],[130.162,31.422],[130.228,31.381],[130.293,31.445],[130.334,31.562],[130.325,31.642],[130.171,31.79],[130.19,31.835],[130.235,31.82],[130.197,31.858],[130.22,31.93],[130.174,31.999],[130.204,32.048],[130.18,32.093],[130.248,32.134],[130.279,32.101],[130.32,32.118],[130.462,32.3],[130.47,32.347],[130.512,32.338],[130.51,32.378],[130.571,32.452],[130.55,32.492],[130.599,32.505],[130.565,32.546],[130.668,32.649],[130.448,32.621],[130.565,32.693],[130.626,32.704],[130.592,32.749],[130.611,32.785],[130.441,32.924],[130.421,33.088],[130.365,33.14],[130.29,33.15],[130.241,33.188],[130.151,33.112],[130.128,33.121],[130.222,32.975],[130.189,32.915],[130.105,32.876],[130.154,32.842],[130.244,32.875],[130.339,32.857],[130.375,32.78],[130.361,32.688],[130.166,32.593],[130.17,32.619],[130.129,32.641],[130.128,32.684],[130.19,32.714],[130.208,32.752],[130.178,32.793],[130.094,32.795],[129.991,32.747],[129.959,32.765],[129.895,32.663],[129.841,32.639],[129.783,32.574],[129.74,32.568],[129.814,32.663],[129.797,32.692],[129.834,32.694],[129.859,32.725],[129.824,32.722],[129.771,32.814],[129.733,32.806],[129.638,32.927],[129.632,32.979],[129.682,33.094],[129.76,33.048],[129.742,32.991],[129.766,33.018],[129.823,32.98],[129.807,32.915],[129.787,32.948],[129.807,32.886],[129.794,32.875],[129.845,32.838],[129.883,32.876],[130.003,32.845],[129.931,32.929],[129.946,33.016],[129.881,33.063],[129.824,33.043],[129.798,33.077],[129.746,33.066],[129.733,33.102],[129.749,33.098],[129.759,33.139],[129.729,33.122],[129.71,33.163],[129.704,33.112],[129.667,33.101],[129.662,33.127],[129.684,33.131],[129.687,33.142],[129.653,33.19],[129.552,33.226],[129.565,33.272],[129.591,33.283],[129.571,33.321],[129.58,33.371],[129.644,33.362],[129.673,33.399],[129.677,33.362],[129.701,33.353],[129.807,33.348],[129.852,33.28],[129.841,33.316],[129.869,33.397],[129.787,33.455],[129.818,33.484],[129.849,33.442],[129.871,33.443],[129.837,33.513],[129.853,33.553],[129.869,33.539],[129.942,33.532],[129.961,33.513],[129.941,33.48],[130.017,33.446],[130.055,33.495],[130.168,33.534],[130.174,33.547],[130.13,33.54],[130.093,33.573],[130.157,33.607],[130.16,33.63],[130.198,33.634],[130.208,33.665],[130.29,33.574],[130.315,33.597],[130.391,33.605],[130.399,33.669],[130.349,33.641],[130.295,33.664],[130.294,33.689],[130.324,33.665],[130.386,33.677],[130.468,33.744],[130.45,33.802],[130.489,33.855],[130.548,33.881],[130.633,33.882],[130.692,33.937],[130.828,33.94],[130.821,33.92],[130.861,33.926],[130.897,33.889],[131.007,33.966],[131.0,33.874],[130.962,33.816],[131.007,33.813],[131.01,33.746],[131.103,33.624],[131.368,33.575],[131.418,33.582],[131.521,33.676],[131.667,33.667],[131.73,33.58],[131.737,33.485],[131.706,33.41],[131.64,33.417],[131.635,33.374],[131.596,33.349],[131.506,33.363],[131.51,33.273],[131.612,33.253],[131.711,33.27],[131.822,33.244],[131.903,33.266],[131.81,33.128],[131.911,33.125],[131.869,33.094],[131.881,33.075],[131.929,33.068],[131.942,33.093],[131.976,33.06],[131.996,33.092],[132.009,33.051],[131.93,33.047],[131.903,32.983],[131.959,32.945],[132.014,32.934],[132.035,32.951],[132.084,32.933],[131.995,32.904],[131.982,32.889],[132.0,32.871],[131.956,32.828],[131.998,32.83],[131.997,32.811],[131.929,32.778],[131.882,32.783],[131.856,32.686],[131.822,32.703],[131.743,32.588],[131.705,32.582],[131.685,32.522],[131.737,32.492],[131.695,32.468],[131.66,32.477],[131.689,32.422]],[[130.428,32.537],[130.399,32.593],[130.446,32.617],[130.446,32.553]],[[129.721,33.698],[129.647,33.773],[129.687,33.759],[129.657,33.815],[129.678,33.815],[129.689,33.871],[129.767,33.845],[129.763,33.812],[129.797,33.786],[129.776,33.773],[129.8,33.751],[129.735,33.737]],[[130.814,37.523],[130.904,37.546],[130.921,37.536],[130.908,37.482],[130.878,37.456],[130.811,37.487]],[[131.769,43.015],[131.791,43.017],[131.778,43.045],[131.799,43.053],[131.859,43.037],[131.827,43.065],[131.921,43.024],[131.924,43.006],[131.883,42.961],[131.837,42.961],[131.757,42.99],[131.791,42.996]],[[134.571,33.736],[134.404,33.654],[134.353,33.582],[134.312,33.573],[134.314,33.543],[134.245,33.461],[134.177,33.236],[134.142,33.292],[134.106,33.294],[134.026,33.415],[133.969,33.436],[133.925,33.494],[133.739,33.538],[133.608,33.516],[133.466,33.454],[133.44,33.402],[133.365,33.388],[133.323,33.351],[133.312,33.376],[133.292,33.365],[133.255,33.326],[133.271,33.26],[133.215,33.188],[133.225,33.159],[133.19,33.163],[133.165,33.137],[133.098,33.023],[133.053,33.039],[133.002,32.987],[133.002,32.869],[132.955,32.853],[132.955,32.815],[133.028,32.74],[133.002,32.712],[132.915,32.778],[132.881,32.752],[132.858,32.77],[132.792,32.741],[132.711,32.79],[132.628,32.752],[132.623,32.799],[132.709,32.909],[132.618,32.907],[132.559,32.937],[132.572,32.923],[132.524,32.93],[132.517,32.909],[132.538,32.896],[132.504,32.892],[132.472,32.934],[132.501,32.993],[132.471,33.041],[132.42,33.052],[132.382,33.02],[132.408,33.069],[132.452,33.053],[132.483,33.068],[132.463,33.068],[132.449,33.115],[132.49,33.133],[132.441,33.142],[132.438,33.168],[132.459,33.174],[132.395,33.204],[132.46,33.204],[132.486,33.169],[132.548,33.227],[132.524,33.25],[132.541,33.263],[132.485,33.277],[132.526,33.315],[132.379,33.319],[132.416,33.341],[132.421,33.376],[132.402,33.363],[132.391,33.398],[132.421,33.444],[132.381,33.466],[132.308,33.464],[132.131,33.364],[132.102,33.37],[132.11,33.387],[132.011,33.349],[132.094,33.408],[132.167,33.42],[132.155,33.437],[132.171,33.446],[132.265,33.464],[132.412,33.535],[132.501,33.625],[132.602,33.66],[132.677,33.716],[132.712,33.905],[132.755,33.91],[132.77,33.996],[132.919,34.068],[132.926,34.112],[132.898,34.123],[132.929,34.12],[132.942,34.141],[133.032,34.053],[133.077,33.96],[133.127,33.933],[133.323,33.991],[133.511,33.965],[133.641,34.079],[133.641,34.185],[133.558,34.259],[133.701,34.231],[133.937,34.375],[134.081,34.348],[134.144,34.392],[134.166,34.325],[134.217,34.355],[134.271,34.323],[134.258,34.294],[134.344,34.251],[134.397,34.249],[134.44,34.208],[134.561,34.221],[134.607,34.251],[134.594,34.214],[134.61,34.216],[134.647,34.239],[134.608,34.184],[134.642,34.179],[134.605,34.111],[134.6,34.009],[134.637,34.011],[134.703,33.937],[134.703,33.906],[134.646,33.853],[134.717,33.848],[134.69,33.828],[134.751,33.835],[134.579,33.764]],[[132.279,33.941],[132.326,33.896],[132.416,33.938],[132.469,33.938],[132.437,33.904],[132.385,33.894],[132.374,33.842],[132.332,33.848],[132.319,33.883],[132.216,33.855],[132.186,33.921],[132.202,33.945]],[[132.543,34.177],[132.552,34.109],[132.578,34.119],[132.57,34.076],[132.455,34.088],[132.51,34.132],[132.507,34.168]],[[133.059,34.209],[133.068,34.236],[133.137,34.22],[133.115,34.194]],[[132.97,34.253],[133.03,34.295],[133.052,34.222],[132.964,34.192],[132.963,34.218],[132.991,34.232]],[[132.846,34.24],[132.897,34.257],[132.928,34.284],[132.906,34.213],[132.863,34.208]],[[134.897,34.381],[134.958,34.27],[134.8,34.201],[134.729,34.191],[134.702,34.221],[134.724,34.253],[134.688,34.244],[134.667,34.266],[134.657,34.288],[134.683,34.328],[134.721,34.33],[134.799,34.447],[135.003,34.608],[135.03,34.579],[134.903,34.419]],[[134.306,34.445],[134.33,34.462],[134.299,34.465],[134.244,34.418],[134.243,34.464],[134.17,34.465],[134.175,34.52],[134.367,34.554],[134.347,34.431]],[[133.123,36.063],[133.099,36.038],[133.079,36.021],[133.094,36.103],[133.121,36.11]],[[133.045,36.055],[133.01,36.082],[132.99,36.077],[132.995,36.038],[132.949,36.062],[133.039,36.131],[133.088,36.127]],[[133.337,36.166],[133.256,36.165],[133.193,36.206],[133.209,36.297],[133.292,36.342],[133.354,36.295],[133.382,36.258],[133.379,36.208],[133.326,36.192]],[[132.406,42.829],[132.4,42.852],[132.439,42.892],[132.45,42.828],[132.478,42.804]],[[141.312,24.792],[141.365,24.778],[141.29,24.727],[141.293,24.774]],[[139.836,33.04],[139.74,33.133],[139.768,33.15],[139.877,33.088]],[[139.556,34.113],[139.575,34.09],[139.561,34.058],[139.506,34.036],[139.494,34.093]],[[139.265,34.389],[139.301,34.418],[139.268,34.323],[139.254,34.341]],[[139.359,34.702],[139.356,34.797],[139.438,34.772],[139.454,34.679]],[[136.947,37.097],[136.911,37.151],[137.048,37.152],[137.039,37.12]],[[133.27,34.322],[133.315,34.366],[133.258,34.382],[133.277,34.402],[133.247,34.426],[133.23,34.376],[133.182,34.341],[133.209,34.308],[133.186,34.281],[133.161,34.294],[133.076,34.26],[133.072,34.318],[133.114,34.352],[133.113,34.314],[133.133,34.318],[133.168,34.355],[133.093,34.39],[133.059,34.332],[132.912,34.315],[132.853,34.287],[132.836,34.311],[132.762,34.27],[132.771,34.235],[132.656,34.199],[132.604,34.217],[132.566,34.192],[132.504,34.287],[132.504,34.328],[132.531,34.335],[132.518,34.353],[132.406,34.368],[132.346,34.349],[132.223,34.239],[132.244,34.167],[132.202,34.109],[132.213,33.99],[132.136,33.938],[132.162,33.842],[132.056,33.777],[132.044,33.793],[132.078,33.835],[132.109,33.83],[132.099,33.872],[131.972,33.917],[131.852,33.998],[131.812,33.971],[131.827,33.965],[131.78,33.97],[131.823,34.027],[131.741,34.056],[131.633,34.027],[131.593,34.037],[131.579,33.986],[131.483,34.032],[131.441,33.979],[131.421,33.999],[131.393,33.986],[131.39,34.04],[131.333,33.962],[131.258,33.925],[131.216,33.951],[131.178,33.93],[131.166,33.977],[131.103,34.03],[131.036,34.048],[130.916,33.914],[130.879,33.938],[130.917,34.011],[130.913,34.053],[130.878,34.068],[130.862,34.113],[130.923,34.184],[130.872,34.279],[130.893,34.343],[131.034,34.382],[130.934,34.396],[130.959,34.427],[131.134,34.412],[131.141,34.378],[131.173,34.368],[131.192,34.394],[131.171,34.43],[131.253,34.437],[131.281,34.408],[131.23,34.418],[131.209,34.369],[131.414,34.424],[131.413,34.454],[131.462,34.499],[131.455,34.519],[131.536,34.566],[131.557,34.615],[131.596,34.617],[131.597,34.66],[131.656,34.654],[131.858,34.715],[131.874,34.759],[132.054,34.872],[132.063,34.907],[132.236,35.035],[132.317,35.062],[132.408,35.175],[132.532,35.258],[132.639,35.295],[132.674,35.385],[132.631,35.42],[132.635,35.441],[132.749,35.452],[132.725,35.471],[132.838,35.506],[132.97,35.517],[132.973,35.542],[133.033,35.546],[133.091,35.601],[133.156,35.563],[133.309,35.577],[133.326,35.569],[133.255,35.534],[133.265,35.496],[133.4,35.454],[133.441,35.491],[133.58,35.534],[133.731,35.503],[134.238,35.547],[134.294,35.586],[134.537,35.672],[134.798,35.666],[134.927,35.641],[135.084,35.739],[135.227,35.772],[135.292,35.712],[135.306,35.672],[135.259,35.657],[135.188,35.545],[135.207,35.541],[135.248,35.592],[135.271,35.563],[135.239,35.542],[135.335,35.508],[135.319,35.447],[135.353,35.487],[135.402,35.482],[135.402,35.507],[135.35,35.51],[135.338,35.537],[135.416,35.562],[135.463,35.603],[135.452,35.572],[135.483,35.559],[135.479,35.523],[135.512,35.548],[135.511,35.498],[135.53,35.493],[135.577,35.496],[135.649,35.543],[135.67,35.534],[135.622,35.487],[135.724,35.491],[135.748,35.534],[135.721,35.522],[135.692,35.546],[135.738,35.571],[135.794,35.531],[135.834,35.534],[135.804,35.575],[135.855,35.579],[135.812,35.643],[135.919,35.608],[135.981,35.63],[135.956,35.728],[136.02,35.765],[136.047,35.704],[136.027,35.681],[136.069,35.662],[136.099,35.776],[135.993,35.885],[135.963,36.0],[136.0,36.024],[136.12,36.2],[136.124,36.253],[136.197,36.264],[136.382,36.391],[136.69,36.731],[136.761,36.871],[136.768,36.981],[136.72,37.055],[136.721,37.142],[136.67,37.15],[136.733,37.285],[136.722,37.325],[136.784,37.374],[136.881,37.408],[136.935,37.399],[137.114,37.488],[137.255,37.525],[137.296,37.531],[137.351,37.506],[137.351,37.446],[137.254,37.429],[137.237,37.38],[137.265,37.34],[137.23,37.292],[137.109,37.283],[137.071,37.219],[137.014,37.185],[136.946,37.217],[136.951,37.234],[136.893,37.173],[136.893,37.118],[136.869,37.111],[136.861,37.077],[136.934,37.08],[136.98,37.047],[137.047,37.099],[137.054,36.967],[136.988,36.871],[137.006,36.836],[137.157,36.761],[137.299,36.757],[137.384,36.8],[137.414,36.897],[137.448,36.934],[137.897,37.058],[138.098,37.171],[138.164,37.162],[138.245,37.184],[138.551,37.378],[138.66,37.524],[138.747,37.597],[138.809,37.761],[138.858,37.828],[139.068,37.955],[139.216,37.99],[139.425,38.151],[139.493,38.454],[139.599,38.648],[139.774,38.817],[139.892,39.133],[139.917,39.262],[139.995,39.327],[140.049,39.505],[140.059,39.727],[140.028,39.825],[139.921,39.899],[139.844,39.862],[139.76,39.858],[139.709,39.924],[139.719,39.952],[139.698,39.989],[139.701,40.006],[139.822,39.961],[139.867,39.984],[139.978,40.125],[140.011,40.235],[140.024,40.355],[139.946,40.419],[139.929,40.571],[139.857,40.59],[139.86,40.609],[140.046,40.768],[140.122,40.745],[140.271,40.812],[140.322,41.027],[140.37,40.986],[140.37,41.022],[140.408,41.026],[140.327,41.041],[140.3,41.111],[140.248,41.123],[140.32,41.15],[140.342,41.266],[140.462,41.184],[140.549,41.226],[140.633,41.194],[140.641,41.041],[140.673,40.896],[140.703,40.853],[140.799,40.839],[140.852,40.884],[140.871,40.945],[140.841,40.953],[140.889,41.011],[140.949,40.991],[140.981,40.96],[140.975,40.938],[141.126,40.873],[141.185,40.911],[141.226,40.987],[141.246,41.107],[141.278,41.155],[141.206,41.265],[141.161,41.278],[141.147,41.236],[141.058,41.183],[140.978,41.196],[140.863,41.164],[140.815,41.128],[140.766,41.145],[140.803,41.33],[140.837,41.418],[140.901,41.481],[140.907,41.539],[141.003,41.487],[141.108,41.464],[141.195,41.387],[141.276,41.353],[141.382,41.373],[141.461,41.43],[141.391,41.161],[141.386,41.03],[141.437,40.67],[141.492,40.562],[141.533,40.531],[141.576,40.542],[141.691,40.442],[141.83,40.251],[141.842,40.226],[141.813,40.184],[141.877,40.139],[141.847,40.115],[141.842,40.07],[141.95,39.997],[141.961,39.954],[141.942,39.925],[142.005,39.773],[141.96,39.612],[141.966,39.598],[142.036,39.639],[142.031,39.584],[142.07,39.55],[142.015,39.489],[141.953,39.461],[141.996,39.445],[142.036,39.484],[142.058,39.466],[142.032,39.417],[141.939,39.385],[141.964,39.376],[141.905,39.33],[141.981,39.351],[141.984,39.327],[141.915,39.295],[141.933,39.275],[141.899,39.275],[141.899,39.249],[141.947,39.25],[141.93,39.212],[141.879,39.208],[141.926,39.187],[141.916,39.17],[141.844,39.152],[141.913,39.098],[141.817,39.091],[141.872,39.063],[141.823,39.057],[141.847,39.022],[141.728,39.036],[141.748,38.988],[141.713,38.974],[141.73,38.951],[141.68,38.971],[141.694,38.995],[141.638,38.985],[141.674,38.852],[141.637,38.891],[141.589,38.882],[141.587,38.819],[141.522,38.768],[141.567,38.729],[141.566,38.704],[141.463,38.661],[141.535,38.632],[141.467,38.57],[141.515,38.535],[141.529,38.549],[141.548,38.519],[141.543,38.481],[141.515,38.508],[141.495,38.461],[141.508,38.447],[141.47,38.43],[141.488,38.392],[141.518,38.402],[141.549,38.385],[141.501,38.372],[141.525,38.36],[141.543,38.303],[141.525,38.268],[141.463,38.299],[141.467,38.323],[141.426,38.344],[141.428,38.38],[141.304,38.408],[141.202,38.386],[141.17,38.323],[141.132,38.372],[141.079,38.361],[141.049,38.309],[141.079,38.312],[141.081,38.295],[140.967,38.17],[140.92,37.965],[140.933,37.889],[141.022,37.727],[141.008,37.679],[141.028,37.648],[141.042,37.377],[141.008,37.134],[140.96,36.966],[140.804,36.886],[140.742,36.768],[140.694,36.618],[140.624,36.506],[140.617,36.338],[140.564,36.283],[140.578,36.161],[140.646,36.013],[140.842,35.742],[140.879,35.721],[140.861,35.688],[140.828,35.714],[140.721,35.683],[140.716,35.699],[140.661,35.689],[140.483,35.566],[140.423,35.491],[140.386,35.381],[140.413,35.301],[140.378,35.176],[140.349,35.181],[140.321,35.13],[140.294,35.147],[140.237,35.112],[140.135,35.123],[140.101,35.076],[139.991,35.021],[139.962,34.941],[139.926,34.907],[139.843,34.9],[139.811,34.944],[139.757,34.956],[139.753,34.976],[139.87,34.999],[139.836,35.027],[139.85,35.058],[139.819,35.158],[139.825,35.199],[139.866,35.246],[139.849,35.294],[139.781,35.318],[139.824,35.328],[139.845,35.376],[139.893,35.364],[139.9,35.423],[140.006,35.473],[140.102,35.567],[139.984,35.669],[139.921,35.662],[139.94,35.637],[139.897,35.614],[139.85,35.638],[139.837,35.615],[139.807,35.638],[139.789,35.603],[139.765,35.654],[139.799,35.54],[139.788,35.513],[139.714,35.465],[139.642,35.454],[139.687,35.432],[139.687,35.401],[139.636,35.402],[139.657,35.377],[139.648,35.298],[139.745,35.249],[139.728,35.207],[139.666,35.194],[139.685,35.14],[139.616,35.134],[139.602,35.202],[139.624,35.212],[139.544,35.308],[139.415,35.319],[139.184,35.263],[139.146,35.235],[139.158,35.136],[139.121,35.15],[139.077,35.075],[139.076,35.053],[139.106,35.049],[139.087,34.997],[139.143,34.942],[139.141,34.871],[139.099,34.856],[138.999,34.733],[138.994,34.65],[138.941,34.661],[138.835,34.596],[138.747,34.691],[138.744,34.729],[138.774,34.751],[138.748,34.813],[138.754,34.879],[138.79,34.907],[138.762,34.98],[138.786,35.026],[138.908,35.031],[138.803,35.122],[138.696,35.139],[138.554,35.096],[138.498,35.033],[138.507,34.991],[138.507,35.012],[138.532,35.017],[138.514,34.98],[138.367,34.917],[138.328,34.855],[138.341,34.826],[138.216,34.712],[138.194,34.642],[138.233,34.595],[137.968,34.667],[137.792,34.639],[137.684,34.671],[137.547,34.677],[137.016,34.579],[137.073,34.665],[137.111,34.625],[137.282,34.731],[137.303,34.689],[137.309,34.726],[137.341,34.727],[137.312,34.737],[137.322,34.773],[137.28,34.808],[137.194,34.807],[137.171,34.764],[137.171,34.784],[137.018,34.783],[136.958,34.832],[136.979,34.924],[136.916,34.776],[136.963,34.735],[136.971,34.696],[136.856,34.74],[136.843,34.769],[136.864,34.837],[136.828,34.872],[136.823,34.955],[136.886,35.089],[136.849,35.039],[136.83,35.079],[136.839,35.033],[136.813,35.027],[136.799,35.049],[136.798,35.024],[136.726,35.027],[136.659,34.984],[136.639,34.889],[136.535,34.766],[136.52,34.681],[136.546,34.652],[136.551,34.602],[136.633,34.591],[136.752,34.513],[136.852,34.486],[136.883,34.438],[136.916,34.434],[136.917,34.376],[136.875,34.369],[136.91,34.355],[136.883,34.328],[136.896,34.267],[136.835,34.246],[136.794,34.253],[136.773,34.273],[136.842,34.259],[136.846,34.308],[136.807,34.308],[136.807,34.287],[136.773,34.308],[136.703,34.295],[136.723,34.331],[136.707,34.334],[136.65,34.314],[136.667,34.298],[136.608,34.265],[136.523,34.273],[136.515,34.23],[136.472,34.239],[136.337,34.184],[136.299,34.154],[136.308,34.09],[136.283,34.081],[136.253,34.109],[136.219,34.075],[136.28,34.017],[136.273,33.971],[136.232,33.993],[136.205,33.971],[136.229,33.938],[136.105,33.891],[135.981,33.653],[135.937,33.617],[135.96,33.593],[135.885,33.529],[135.809,33.505],[135.783,33.473],[135.789,33.441],[135.76,33.433],[135.766,33.482],[135.638,33.495],[135.445,33.551],[135.387,33.594],[135.375,33.643],[135.328,33.671],[135.343,33.694],[135.402,33.701],[135.392,33.714],[135.312,33.766],[135.233,33.782],[135.119,33.893],[135.059,33.88],[135.057,33.901],[135.079,33.906],[135.07,33.931],[135.101,33.954],[135.076,33.977],[135.162,34.025],[135.153,34.049],[135.094,34.068],[135.129,34.109],[135.123,34.137],[135.19,34.15],[135.12,34.242],[135.061,34.267],[135.105,34.318],[135.209,34.342],[135.373,34.485],[135.373,34.519],[135.414,34.558],[135.413,34.692],[135.381,34.681],[135.341,34.709],[135.287,34.705],[135.287,34.68],[135.254,34.677],[135.255,34.701],[135.22,34.691],[135.242,34.651],[135.186,34.675],[135.184,34.651],[135.046,34.625],[134.96,34.644],[134.744,34.767],[134.519,34.76],[134.491,34.787],[134.423,34.726],[134.368,34.736],[134.354,34.705],[134.209,34.728],[134.279,34.698],[134.155,34.637],[134.189,34.637],[134.148,34.597],[134.084,34.582],[133.994,34.609],[133.937,34.587],[133.943,34.555],[134.001,34.594],[134.046,34.582],[134.012,34.52],[133.983,34.529],[133.936,34.451],[133.822,34.462],[133.826,34.438],[133.794,34.443],[133.769,34.488],[133.7,34.526],[133.47,34.424],[133.522,34.483],[133.43,34.473],[133.341,34.348]],[[138.265,37.798],[138.223,37.802],[138.216,37.83],[138.283,37.848],[138.288,37.906],[138.343,37.967],[138.315,37.997],[138.248,37.979],[138.242,38.071],[138.31,38.168],[138.429,38.256],[138.469,38.313],[138.514,38.323],[138.507,38.241],[138.438,38.064],[138.575,38.074],[138.575,38.035],[138.487,37.892]],[[139.429,42.074],[139.411,42.154],[139.437,42.207],[139.549,42.243],[139.564,42.232],[139.521,42.175],[139.494,42.079],[139.455,42.052]],[[145.898,43.42],[145.865,43.456],[145.941,43.451],[145.947,43.424]],[[145.825,43.374],[145.621,43.303],[145.517,43.175],[145.531,43.169],[145.303,43.173],[145.138,43.128],[145.123,43.088],[145.168,43.079],[145.076,43.034],[145.003,43.045],[145.028,43.009],[145.014,42.989],[144.9,42.979],[144.842,43.007],[144.84,43.04],[144.799,43.047],[144.736,42.979],[144.783,42.935],[144.742,42.924],[144.599,42.949],[144.465,42.937],[144.323,43.003],[144.042,42.927],[143.886,42.844],[143.575,42.603],[143.349,42.319],[143.325,42.23],[143.331,42.107],[143.242,41.928],[143.115,42.028],[142.96,42.105],[142.46,42.271],[142.281,42.367],[142.168,42.46],[142.063,42.471],[141.926,42.559],[141.817,42.6],[141.636,42.616],[141.428,42.564],[141.092,42.392],[140.977,42.3],[140.932,42.329],[140.987,42.34],[140.918,42.373],[140.901,42.421],[140.734,42.564],[140.526,42.581],[140.458,42.564],[140.325,42.433],[140.289,42.35],[140.292,42.26],[140.549,42.106],[140.714,42.133],[140.774,42.102],[140.974,41.914],[141.107,41.872],[141.2,41.799],[141.006,41.712],[140.824,41.771],[140.708,41.746],[140.727,41.811],[140.66,41.827],[140.604,41.736],[140.453,41.681],[140.433,41.645],[140.432,41.531],[140.275,41.482],[140.209,41.401],[140.038,41.443],[139.98,41.582],[140.083,41.801],[140.127,41.814],[140.124,41.866],[140.152,41.914],[140.145,41.983],[140.028,42.106],[139.928,42.139],[139.884,42.195],[139.798,42.236],[139.768,42.311],[139.837,42.424],[139.849,42.514],[139.833,42.589],[139.877,42.663],[140.038,42.686],[140.2,42.814],[140.282,42.757],[140.377,42.894],[140.521,42.996],[140.487,43.083],[140.338,43.211],[140.329,43.251],[140.36,43.325],[140.434,43.328],[140.487,43.372],[140.796,43.196],[141.011,43.229],[141.022,43.175],[141.169,43.141],[141.304,43.197],[141.423,43.318],[141.44,43.408],[141.36,43.524],[141.391,43.579],[141.337,43.713],[141.385,43.791],[141.528,43.841],[141.641,43.938],[141.67,44.067],[141.655,44.277],[141.747,44.424],[141.796,44.642],[141.754,44.885],[141.586,45.164],[141.584,45.251],[141.649,45.341],[141.639,45.421],[141.666,45.45],[141.692,45.402],[141.823,45.423],[141.875,45.448],[141.894,45.501],[141.945,45.52],[142.057,45.402],[142.221,45.3],[142.539,45.018],[142.631,44.884],[142.981,44.586],[143.297,44.395],[143.351,44.381],[143.405,44.317],[143.777,44.189],[143.68,44.182],[143.728,44.113],[143.938,44.096],[143.999,44.134],[144.119,44.129],[144.172,44.106],[144.127,44.08],[144.105,44.032],[144.153,44.02],[144.215,44.111],[144.243,44.119],[144.263,44.108],[144.278,44.037],[144.379,43.956],[144.43,43.943],[144.57,43.925],[144.74,43.915],[144.831,43.942],[145.049,44.122],[145.202,44.206],[145.341,44.346],[145.373,44.292],[145.372,44.249],[145.291,44.154],[145.26,44.069],[145.122,43.917],[145.075,43.754],[145.219,43.59],[145.312,43.367],[145.394,43.305],[145.261,43.339],[145.264,43.317],[145.315,43.303],[145.322,43.276],[145.517,43.229],[145.503,43.278],[145.662,43.38],[145.75,43.394]],[[146.134,43.463],[146.079,43.518],[146.157,43.546],[146.23,43.531],[146.209,43.483]],[[145.277,43.538],[145.332,43.565],[145.202,43.614],[145.36,43.565],[145.284,43.518]],[[146.915,43.803],[146.709,43.744],[146.716,43.73],[146.682,43.711],[146.602,43.736],[146.605,43.809],[146.846,43.878],[146.942,43.847]],[[146.514,44.364],[146.448,44.379],[146.304,44.282],[146.139,44.266],[145.931,44.121],[145.887,44.069],[145.884,44.027],[145.813,44.007],[145.778,43.933],[145.662,43.898],[145.589,43.848],[145.556,43.653],[145.552,43.716],[145.514,43.736],[145.443,43.725],[145.411,43.836],[145.729,44.044],[145.791,44.151],[145.86,44.189],[145.897,44.254],[145.969,44.285],[146.119,44.506],[146.183,44.511],[146.363,44.422],[146.572,44.45]],[[148.556,45.307],[148.438,45.249],[148.216,45.196],[147.913,44.963],[147.809,44.964],[147.768,44.943],[147.701,45.008],[147.654,44.995],[147.621,44.951],[147.645,44.908],[147.555,44.824],[147.289,44.661],[147.226,44.581],[147.153,44.559],[147.113,44.57],[147.055,44.537],[146.958,44.421],[146.862,44.445],[146.873,44.49],[146.95,44.549],[146.937,44.625],[147.001,44.566],[147.038,44.599],[146.999,44.663],[147.031,44.669],[147.091,44.637],[147.129,44.647],[147.197,44.714],[147.204,44.755],[147.122,44.776],[147.097,44.796],[147.109,44.827],[147.152,44.834],[147.217,44.799],[147.25,44.821],[147.241,44.851],[147.264,44.868],[147.467,44.967],[147.511,45.087],[147.62,45.065],[147.757,45.186],[147.895,45.224],[147.868,45.268],[147.861,45.354],[147.94,45.426],[147.958,45.423],[148.005,45.281],[148.07,45.251],[148.312,45.275],[148.629,45.501],[148.764,45.528],[148.851,45.482],[148.856,45.464],[148.797,45.429],[148.844,45.371],[148.817,45.333],[148.758,45.313]],[[141.131,45.17],[141.146,45.19],[141.132,45.21],[141.203,45.249],[141.268,45.226],[141.336,45.158],[141.251,45.099]],[[140.994,45.371],[141.001,45.419],[140.967,45.463],[141.007,45.44],[141.069,45.443],[141.036,45.265]],[[149.923,45.811],[149.604,45.605],[149.577,45.637],[149.55,45.59],[149.437,45.587],[149.482,45.669],[149.553,45.71],[149.598,45.789],[149.667,45.853],[149.811,45.88],[150.0,46.057],[150.0,45.819]],[[141.199,46.282],[141.241,46.26],[141.224,46.213],[141.202,46.219]],[[143.163,51.874],[143.213,51.855],[143.238,51.892],[143.31,51.754],[143.318,51.706],[143.297,51.713],[143.261,51.678],[143.224,51.522],[143.338,51.508],[143.325,51.593],[143.365,51.645],[143.394,51.565],[143.448,51.508],[143.475,51.343],[143.427,51.371],[143.379,51.35],[143.475,51.289],[143.475,51.241],[143.495,51.233],[143.483,51.214],[143.517,51.22],[143.521,51.247],[143.495,51.309],[143.522,51.285],[143.79,50.309],[144.003,50.013],[144.117,49.768],[144.137,49.64],[144.229,49.517],[144.222,49.438],[144.283,49.25],[144.41,49.039],[144.685,48.873],[144.708,48.794],[144.688,48.757],[144.703,48.689],[144.757,48.643],[144.677,48.656],[144.633,48.808],[144.504,48.949],[144.29,49.07],[144.246,49.132],[144.058,49.253],[143.69,49.312],[143.728,49.335],[143.48,49.353],[143.403,49.4],[143.259,49.393],[143.25,49.373],[143.33,49.341],[143.331,49.314],[143.667,49.315],[143.371,49.299],[143.174,49.246],[143.009,49.123],[142.975,49.046],[142.988,48.917],[142.793,48.563],[142.537,48.01],[142.545,47.767],[142.592,47.642],[142.748,47.445],[142.714,47.437],[142.879,47.389],[143.016,47.254],[143.043,47.149],[143.032,47.071],[143.12,46.887],[143.098,46.876],[143.174,46.863],[143.151,46.84],[143.09,46.839],[143.084,46.813],[143.136,46.78],[143.173,46.708],[143.242,46.717],[143.341,46.684],[143.39,46.708],[143.349,46.749],[143.194,46.78],[143.173,46.814],[143.197,46.841],[143.321,46.796],[143.419,46.8],[143.455,46.848],[143.478,46.828],[143.511,46.77],[143.526,46.586],[143.577,46.447],[143.558,46.396],[143.626,46.375],[143.582,46.345],[143.571,46.3],[143.476,46.19],[143.475,46.087],[143.431,46.025],[143.413,46.085],[143.421,46.223],[143.338,46.409],[143.351,46.433],[143.331,46.488],[143.373,46.492],[143.393,46.533],[143.369,46.555],[143.276,46.56],[143.303,46.514],[143.16,46.598],[143.067,46.588],[142.934,46.615],[142.797,46.594],[142.755,46.638],[142.725,46.741],[142.618,46.719],[142.457,46.631],[142.407,46.554],[142.282,46.327],[142.202,46.031],[142.12,45.992],[142.085,45.901],[141.933,46.036],[141.899,46.279],[141.838,46.416],[141.814,46.538],[141.822,46.602],[142.057,47.054],[142.057,47.17],[141.975,47.298],[141.991,47.37],[141.952,47.481],[141.966,47.612],[142.093,47.856],[142.191,47.967],[142.133,48.334],[141.92,48.609],[141.873,48.689],[141.857,48.774],[141.967,48.862],[141.96,48.904],[141.996,48.943],[142.036,49.062],[142.024,49.099],[142.077,49.198],[142.063,49.315],[142.125,49.462],[142.16,49.678],[142.152,49.826],[142.125,49.898],[142.174,50.086],[142.135,50.291],[142.146,50.364],[142.041,50.551],[142.093,50.714],[142.097,50.822],[142.128,50.857],[142.128,50.895],[142.25,51.031],[142.269,51.112],[142.173,51.258],[142.179,51.314],[142.077,51.419],[142.098,51.443],[142.079,51.471],[141.943,51.559],[141.939,51.612],[141.867,51.612],[141.817,51.672],[141.687,51.747],[141.808,51.721],[141.823,51.744],[141.81,51.806],[141.639,51.885],[141.676,51.912],[141.662,52.0],[143.157,52.0],[143.16,51.979],[143.125,51.967],[143.165,51.914]]];

/* --------------------------------------------------------------------------
   전 세계 대륙·주요 섬 벡터 — Natural Earth 1:50m land (Public Domain, nvkelso/natural-earth-vector)
   0.1° Douglas-Peucker 단순화 · 면적 0.01deg² 미만 섬 생략.
   상세 패치 박스 4곳(한반도 108–150E/20–52N, 런던·서유럽, 뉴욕·북미 동부, 방콕·동남아)은 잘라내어 겹침 없음.
   생성기: work/skykr-single-qa/build_world_land.py
   -------------------------------------------------------------------------- */
const WORLD_LAND_RINGS = [[[16.98,58.65],[16.21,58.64],[16.92,58.49],[16.65,58.43],[16.77,58.21],[16.56,57.81],[16.65,57.5],[16.48,57.27],[16.53,57.07],[15.92,56.17],[14.71,56.13],[14.75,56.03],[14.22,55.83],[14.34,55.53],[14.17,55.4],[12.89,55.41],[12.97,55.75],[12.47,56.29],[12.8,56.26],[12.66,56.44],[12.86,56.45],[12.88,56.62],[12.42,56.91],[11.73,57.72],[11.7,57.97],[11.45,58.12],[11.43,58.34],[11.25,58.37],[11.15,58.99],[11.39,59.07],[10.83,59.18],[10.6,59.76],[10.18,59.01],[10.0,58.98],[10.0,60.0],[5.9,60.0],[6.35,60.35],[6.57,60.36],[6.53,60.15],[7.0,60.51],[6.15,60.35],[5.66,60.0],[5.19,60.0],[5.21,60.09],[5.69,60.12],[5.29,60.21],[5.14,60.45],[5.65,60.69],[5.12,60.64],[5.01,61.04],[6.78,61.14],[7.04,60.95],[7.04,61.09],[7.6,61.21],[7.35,61.3],[7.44,61.43],[7.33,61.37],[7.28,61.18],[6.6,61.29],[6.38,61.13],[5.32,61.11],[4.99,61.38],[5.34,61.49],[4.91,61.81],[4.99,61.9],[6.02,61.79],[6.73,61.87],[5.1,62.03],[5.72,62.38],[6.21,62.35],[6.69,62.47],[6.14,62.41],[6.35,62.61],[7.57,62.55],[7.69,62.59],[7.54,62.67],[8.1,62.73],[6.73,62.72],[6.94,62.93],[7.57,63.1],[8.1,63.09],[8.62,62.85],[8.16,63.16],[8.64,63.34],[8.36,63.5],[8.58,63.6],[9.14,63.59],[9.16,63.46],[9.7,63.62],[10.02,63.39],[10.76,63.46],[10.73,63.62],[11.37,63.8],[11.18,63.9],[11.46,64.0],[11.31,64.05],[10.91,63.92],[11.05,63.85],[10.93,63.77],[10.06,63.51],[9.57,63.71],[10.57,64.42],[11.63,64.81],[11.3,64.75],[11.49,64.98],[12.16,65.18],[12.51,65.1],[12.92,65.34],[12.42,65.18],[12.13,65.28],[12.69,65.9],[13.03,65.96],[12.78,66.1],[14.03,66.3],[13.12,66.23],[13.21,66.64],[13.96,66.79],[13.65,66.91],[14.11,67.12],[15.42,67.2],[14.44,67.27],[14.96,67.57],[15.59,67.35],[15.69,67.52],[15.25,67.6],[15.3,67.77],[14.78,67.67],[14.8,67.81],[15.13,67.97],[15.62,67.95],[15.29,68.04],[16.01,68.23],[16.31,67.88],[16.39,68.09],[16.2,68.32],[17.55,68.43],[16.51,68.53],[18.1,69.16],[18.26,69.47],[18.86,69.31],[18.61,69.49],[19.69,69.8],[19.64,69.42],[19.96,69.82],[20.32,69.95],[20.34,69.62],[20.11,69.34],[20.74,69.52],[20.53,69.69],[20.62,69.91],[21.43,70.01],[21.97,69.83],[21.8,70.07],[21.36,70.23],[22.68,70.37],[23.35,69.98],[23.38,70.25],[24.04,70.49],[24.42,70.7],[24.26,70.83],[24.76,71.01],[25.78,70.82],[25.27,70.55],[25.04,70.11],[26.51,70.91],[26.73,70.85],[26.56,70.67],[26.59,70.41],[27.55,70.8],[27.24,70.95],[27.33,71.0],[28.14,71.04],[28.38,70.87],[27.9,70.68],[28.27,70.67],[28.19,70.25],[28.83,70.86],[30.07,70.7],[30.96,70.34],[30.26,70.12],[28.78,70.15],[29.6,69.98],[29.69,69.74],[30.09,69.72],[30.24,69.86],[30.43,69.72],[31.55,69.7],[32.0,69.81],[31.98,69.95],[33.01,69.72],[32.92,69.6],[32.09,69.63],[32.38,69.48],[33.45,69.43],[33.14,69.07],[33.68,69.31],[35.86,69.19],[40.97,67.71],[41.13,67.27],[41.36,67.21],[41.19,66.83],[40.1,66.3],[38.65,66.07],[34.48,66.55],[33.15,66.84],[32.85,67.02],[32.93,67.09],[31.9,67.16],[33.66,66.44],[33.36,66.33],[34.11,66.23],[34.69,65.95],[34.78,65.77],[34.41,65.4],[34.8,64.99],[34.95,64.76],[34.87,64.56],[35.04,64.44],[37.44,63.81],[38.06,64.09],[37.95,64.32],[37.18,64.41],[36.58,64.79],[36.53,64.94],[36.88,65.17],[39.76,64.58],[40.06,64.77],[40.44,64.78],[39.8,65.35],[39.82,65.6],[41.48,66.12],[42.21,66.52],[43.23,66.42],[43.65,66.25],[43.54,66.12],[44.1,66.01],[44.1,66.24],[44.49,66.67],[44.43,66.94],[43.78,67.25],[44.23,68.0],[44.2,68.25],[43.33,68.67],[45.89,68.48],[46.69,67.85],[45.53,67.76],[44.9,67.41],[45.56,67.19],[45.89,66.89],[46.49,66.8],[47.66,66.98],[47.87,67.58],[48.83,67.68],[48.75,67.9],[49.16,67.87],[51.99,68.54],[52.4,68.35],[52.72,68.48],[52.34,68.61],[53.8,69.0],[54.49,68.99],[53.8,68.91],[53.97,68.84],[53.76,68.63],[53.93,68.44],[53.26,68.27],[54.86,68.2],[54.92,68.37],[55.42,68.57],[57.13,68.55],[59.06,69.01],[59.37,68.74],[59.11,68.62],[59.1,68.44],[59.73,68.35],[59.92,68.47],[59.9,68.71],[60.49,68.73],[60.93,68.99],[60.17,69.59],[60.91,69.85],[64.19,69.53],[64.9,69.25],[67.0,68.87],[68.5,68.35],[69.14,68.95],[68.54,68.97],[68.01,69.48],[67.62,69.58],[67.06,69.69],[66.9,69.55],[66.8,69.74],[66.93,70.01],[67.24,70.11],[67.15,70.22],[67.28,70.74],[66.7,70.82],[66.85,71.06],[66.64,71.08],[68.27,71.68],[69.39,72.96],[71.62,72.9],[72.81,72.69],[72.57,72.01],[71.87,71.46],[72.7,70.96],[72.7,70.46],[72.47,70.27],[72.58,68.97],[73.59,68.48],[73.14,68.18],[73.07,67.77],[71.85,67.01],[71.37,66.96],[71.54,66.68],[70.72,66.52],[70.38,66.6],[70.69,66.75],[69.01,66.79],[69.19,66.58],[69.98,66.4],[72.07,66.25],[72.32,66.33],[72.42,66.56],[73.79,67.0],[74.07,67.41],[74.77,67.77],[74.74,68.07],[74.39,68.42],[74.58,68.75],[75.12,68.86],[76.46,68.98],[77.24,68.47],[77.17,67.78],[77.77,67.57],[78.92,67.59],[77.59,67.75],[77.66,68.19],[78.0,68.26],[77.65,68.9],[76.0,69.24],[74.81,69.09],[73.78,69.2],[73.89,69.42],[73.58,69.8],[74.34,70.58],[73.09,71.44],[73.67,71.85],[74.99,72.14],[75.06,72.55],[74.79,72.81],[75.37,72.8],[75.6,72.58],[75.74,72.3],[75.27,71.96],[75.25,71.81],[75.5,71.65],[75.28,71.43],[75.73,71.27],[77.59,71.17],[78.32,70.93],[79.02,70.95],[78.49,71.03],[78.21,71.27],[76.43,71.55],[76.03,71.91],[76.87,72.03],[77.55,71.84],[78.19,71.91],[78.02,72.09],[77.41,72.11],[78.48,72.39],[79.42,72.38],[80.76,72.09],[81.66,71.72],[83.11,71.72],[83.23,71.67],[82.98,71.45],[82.32,71.26],[82.34,70.81],[82.16,70.6],[82.22,70.4],[82.59,70.89],[83.01,70.9],[83.03,70.58],[82.68,70.22],[83.08,70.09],[83.07,70.28],[83.74,70.55],[83.15,71.1],[83.53,71.68],[82.65,71.93],[82.09,72.27],[80.83,72.49],[80.66,72.71],[80.84,72.95],[80.42,73.23],[80.58,73.57],[86.89,73.89],[87.03,73.82],[85.79,73.44],[85.82,73.33],[86.68,73.11],[85.91,73.39],[87.57,73.81],[86.57,74.24],[86.0,74.32],[86.4,74.45],[87.23,74.36],[85.79,74.65],[86.2,74.82],[86.86,74.72],[87.47,75.01],[86.94,75.07],[87.01,75.17],[87.67,75.13],[90.18,75.59],[94.16,75.96],[92.86,75.98],[93.26,76.1],[95.58,76.14],[96.08,76.08],[95.65,75.89],[96.6,75.99],[96.5,75.89],[98.66,76.24],[99.77,76.03],[99.54,75.8],[99.85,75.93],[99.83,76.14],[98.81,76.48],[101.6,76.44],[100.93,76.56],[101.1,76.7],[100.91,76.9],[102.61,77.51],[104.01,77.73],[106.06,77.39],[104.2,77.1],[107.43,76.93],[106.41,76.51],[107.72,76.52],[108.18,76.74],[111.11,76.72],[112.09,76.48],[111.94,76.38],[112.62,76.38],[112.8,76.13],[112.66,76.05],[113.27,76.25],[113.56,75.89],[113.86,75.92],[113.57,75.57],[112.47,75.84],[112.96,75.57],[113.73,75.45],[112.92,75.02],[109.84,74.32],[109.81,74.17],[108.2,73.69],[107.27,73.62],[106.68,73.33],[106.19,73.31],[105.14,72.78],[106.48,73.14],[107.75,73.17],[110.87,73.73],[109.67,73.8],[110.26,74.02],[111.55,74.03],[111.23,73.97],[112.15,73.71],[112.8,73.75],[112.94,73.84],[112.84,73.96],[113.03,73.91],[113.42,73.65],[113.16,73.46],[113.49,73.35],[113.47,73.05],[113.13,72.83],[113.31,72.66],[113.66,72.63],[113.22,72.81],[113.54,73.05],[113.56,73.23],[113.89,73.35],[113.51,73.5],[114.06,73.58],[115.34,73.7],[118.45,73.59],[118.94,73.48],[118.46,73.46],[118.43,73.25],[119.75,72.98],[122.54,72.88],[122.75,72.91],[122.53,73.02],[123.16,72.95],[123.62,73.19],[123.32,73.43],[123.42,73.64],[124.54,73.75],[125.6,73.45],[126.25,73.55],[126.29,73.39],[126.55,73.33],[127.03,73.55],[127.74,73.48],[129.1,73.11],[128.6,72.9],[129.25,72.71],[128.42,72.54],[129.28,72.44],[129.41,72.32],[129.28,72.09],[127.73,72.41],[128.91,71.76],[129.21,71.92],[129.46,71.74],[128.84,71.66],[129.76,71.12],[130.54,70.89],[130.76,70.96],[131.02,70.75],[131.56,70.9],[132.65,71.93],[133.69,71.43],[134.7,71.39],[136.09,71.62],[137.94,71.13],[137.84,71.23],[138.31,71.33],[137.92,71.38],[138.23,71.6],[139.98,71.49],[139.7,71.7],[139.72,71.88],[139.36,71.95],[140.19,72.19],[139.18,72.16],[139.14,72.33],[139.6,72.5],[141.08,72.59],[140.65,72.84],[140.81,72.89],[146.25,72.44],[144.17,72.26],[144.47,72.17],[146.83,72.3],[146.11,71.94],[146.01,71.95],[146.23,72.14],[145.76,72.23],[145.76,71.94],[145.06,71.93],[144.99,71.75],[145.19,71.7],[146.07,71.81],[147.26,72.33],[149.5,72.16],[150.02,71.9],[148.92,71.71],[150.67,71.46],[150.1,71.23],[150.97,71.38],[151.58,71.29],[152.09,71.02],[151.76,70.98],[152.51,70.83],[155.9,71.1],[158.7,70.94],[159.91,70.51],[160.01,70.31],[159.73,69.87],[159.83,69.78],[160.91,69.61],[161.04,69.1],[161.34,68.91],[160.86,68.54],[161.57,68.91],[161.54,69.38],[162.17,69.61],[163.2,69.71],[166.82,69.5],[167.86,69.73],[168.15,69.58],[168.3,69.27],[169.31,69.08],[169.61,68.79],[170.54,68.83],[171.0,69.13],[170.58,69.58],[170.16,69.63],[170.5,69.86],[170.49,70.11],[173.28,69.82],[173.44,69.95],[175.92,69.9],[178.85,69.39],[180.0,68.98],[180.0,65.07],[178.52,64.6],[177.75,64.72],[176.88,65.08],[176.34,65.05],[177.22,64.86],[176.06,64.96],[174.55,64.68],[176.06,64.9],[176.35,64.71],[176.14,64.59],[177.39,64.77],[177.43,64.44],[177.69,64.3],[178.04,64.22],[178.23,64.36],[178.69,63.84],[178.73,63.67],[178.47,63.57],[178.74,63.39],[178.79,63.54],[179.33,63.19],[179.41,63.08],[179.26,63.01],[179.57,62.77],[179.12,62.32],[177.29,62.6],[177.34,62.78],[177.02,62.78],[176.96,62.66],[177.16,62.56],[174.51,61.82],[173.62,61.72],[173.13,61.41],[172.86,61.47],[172.91,61.31],[172.39,61.06],[170.61,60.43],[170.35,59.97],[169.23,60.6],[167.23,60.41],[166.27,59.86],[166.14,59.98],[166.35,60.48],[165.08,60.1],[164.95,59.84],[164.53,60.06],[164.11,59.9],[163.74,60.03],[163.36,59.78],[163.27,59.3],[162.14,58.45],[161.96,58.08],[162.39,57.72],[162.65,57.95],[163.23,57.79],[162.76,57.24],[162.8,56.81],[163.26,56.69],[163.34,56.23],[162.84,56.07],[162.63,56.23],[163.04,56.52],[162.67,56.49],[162.49,56.4],[162.53,56.26],[162.08,56.09],[161.72,55.5],[162.11,54.75],[161.62,54.52],[160.77,54.54],[160.07,54.19],[159.84,53.78],[160.03,53.13],[159.59,53.24],[158.75,52.91],[158.47,53.03],[158.61,52.87],[158.49,52.38],[158.1,51.81],[156.75,50.97],[156.52,51.38],[156.36,52.51],[156.11,52.87],[155.56,55.2],[155.98,56.7],[156.85,57.29],[156.98,57.47],[156.83,57.78],[157.45,57.8],[157.67,58.02],[158.28,58.01],[162.07,60.47],[163.71,60.92],[163.55,61.03],[164.01,61.34],[163.8,61.46],[164.21,62.29],[164.6,62.47],[165.21,62.37],[165.4,62.49],[164.42,62.7],[163.33,62.55],[163.02,61.89],[163.26,61.7],[163.09,61.57],[162.86,61.71],[162.39,61.66],[160.77,60.75],[160.17,60.64],[160.38,61.03],[159.79,60.96],[160.31,61.89],[159.55,61.72],[159.19,61.93],[157.08,61.68],[154.29,59.83],[154.15,59.53],[154.97,59.45],[155.17,59.36],[155.16,59.19],[154.01,59.08],[153.36,59.21],[152.82,58.93],[152.32,59.03],[151.33,58.88],[151.12,59.08],[152.26,59.22],[151.35,59.56],[150.48,59.49],[150.67,59.56],[149.64,59.77],[149.07,59.63],[149.2,59.49],[148.8,59.53],[148.74,59.37],[148.96,59.37],[148.73,59.26],[148.26,59.41],[147.51,59.27],[146.54,59.46],[146.05,59.17],[145.55,59.41],[142.58,59.24],[140.79,58.3],[140.45,57.81],[138.66,56.97],[137.69,56.14],[135.26,54.94],[135.26,54.73],[135.85,54.58],[136.8,54.62],[136.72,53.8],[137.16,53.82],[137.26,54.03],[137.14,54.18],[137.67,54.28],[137.34,54.1],[137.83,53.95],[137.25,53.55],[137.95,53.6],[138.53,53.96],[138.57,53.82],[138.25,53.52],[138.45,53.54],[138.66,53.74],[138.7,54.32],[139.8,54.26],[141.37,53.29],[141.18,53.02],[140.84,53.09],[141.26,52.84],[141.13,52.44],[141.49,52.18],[141.31,52.0],[108.0,52.0],[108.0,21.53],[107.81,21.5],[107.41,21.28],[107.16,20.95],[106.68,21.0],[106.75,20.74],[106.52,20.29],[106.08,20.0],[94.0,20.0],[94.0,19.14],[93.93,18.9],[93.49,19.37],[93.82,19.24],[93.96,19.33],[94.0,19.44],[93.61,19.78],[93.71,19.91],[93.25,20.07],[93.13,19.86],[93.0,20.07],[93.07,20.38],[92.83,20.18],[92.74,20.56],[92.72,20.3],[92.31,20.79],[92.06,21.17],[91.86,22.35],[91.48,22.88],[90.95,22.6],[90.66,23.03],[90.6,23.59],[90.56,23.42],[90.27,23.46],[90.59,23.27],[90.44,22.75],[90.62,22.36],[90.23,21.83],[90.07,21.89],[90.21,22.16],[89.92,22.12],[89.99,22.47],[89.57,21.77],[89.48,22.28],[89.35,21.72],[89.09,21.87],[89.05,22.09],[88.95,21.94],[89.05,21.65],[88.86,21.74],[88.75,21.58],[88.64,22.12],[88.58,21.66],[88.29,21.76],[88.12,21.64],[88.2,22.14],[87.94,22.37],[88.16,22.12],[87.95,21.83],[87.1,21.5],[86.86,21.24],[86.98,20.7],[86.75,20.31],[86.38,20.01],[86.25,20.05],[86.22,19.9],[85.58,19.69],[85.5,19.89],[85.25,19.76],[85.18,19.59],[85.44,19.63],[84.77,19.13],[84.1,18.29],[82.36,17.1],[82.26,16.56],[81.76,16.33],[81.29,16.34],[80.98,15.76],[80.65,15.9],[80.29,15.71],[80.05,15.07],[80.31,13.49],[80.16,13.71],[80.06,13.61],[80.34,13.36],[79.69,11.31],[79.85,11.2],[79.84,10.32],[79.31,10.26],[78.94,9.57],[79.02,9.33],[79.41,9.19],[78.98,9.27],[78.42,9.11],[78.19,8.89],[78.06,8.38],[77.52,8.08],[77.07,8.32],[76.55,8.9],[76.32,9.45],[76.24,9.93],[76.46,9.54],[76.35,9.92],[75.72,11.36],[74.95,12.56],[74.38,14.49],[73.95,15.07],[73.83,15.66],[73.68,15.71],[73.34,16.46],[72.88,18.64],[73.01,19.02],[72.97,19.15],[72.83,18.98],[72.8,19.08],[72.81,19.3],[72.99,19.28],[72.79,19.36],[72.67,19.83],[72.89,20.67],[72.62,21.37],[72.73,21.47],[72.61,21.46],[73.11,21.75],[72.54,21.7],[72.7,21.97],[72.52,21.98],[72.55,22.16],[72.81,22.23],[72.18,22.27],[72.27,22.09],[72.04,21.82],[72.25,21.53],[72.02,21.16],[71.02,20.74],[70.49,20.84],[68.97,22.29],[69.05,22.44],[69.28,22.29],[70.18,22.57],[70.49,23.09],[69.66,22.76],[68.82,23.05],[68.42,23.57],[68.78,23.85],[68.23,23.6],[68.17,23.86],[68.12,23.75],[67.56,23.88],[67.31,24.17],[67.17,24.76],[66.7,24.86],[66.7,25.23],[66.43,25.58],[66.13,25.49],[66.36,25.51],[66.47,25.45],[64.78,25.31],[64.66,25.18],[64.06,25.4],[63.56,25.35],[63.49,25.21],[61.41,25.1],[60.51,25.44],[60.4,25.31],[59.05,25.42],[57.8,25.65],[57.33,25.79],[57.04,26.8],[56.73,27.13],[56.12,27.14],[54.64,26.51],[53.71,26.73],[52.69,27.32],[52.48,27.62],[51.59,27.86],[51.28,28.13],[50.88,29.06],[50.68,29.15],[50.65,29.42],[50.07,30.2],[49.55,30.03],[49.0,30.37],[49.22,30.47],[49.0,30.51],[48.83,30.04],[47.98,30.01],[48.14,29.57],[47.97,29.62],[47.72,29.39],[48.05,29.36],[48.8,27.72],[50.15,26.66],[50.01,26.68],[50.21,26.31],[50.08,25.96],[50.8,24.79],[50.75,25.4],[51.0,25.98],[51.26,26.15],[51.54,25.9],[51.61,25.05],[51.27,24.61],[51.42,24.53],[51.31,24.34],[51.61,24.34],[51.84,24.01],[52.12,23.97],[52.65,24.15],[53.8,24.07],[54.15,24.17],[56.41,26.35],[56.37,25.02],[56.64,24.47],[57.22,23.92],[58.77,23.52],[59.43,22.66],[59.82,22.51],[59.82,22.31],[58.47,20.41],[58.21,20.42],[58.17,20.59],[57.86,20.24],[57.71,19.68],[57.81,19.02],[56.83,18.75],[56.38,17.99],[55.48,17.84],[55.06,17.04],[54.07,17.01],[52.58,16.47],[52.24,16.17],[52.22,15.66],[51.32,15.23],[49.35,14.64],[48.67,14.05],[47.99,14.05],[46.79,13.47],[45.66,13.34],[45.04,12.82],[43.93,12.62],[43.49,12.7],[43.23,13.27],[43.28,13.69],[43.09,14.01],[42.94,14.94],[42.66,15.23],[42.8,15.33],[42.79,16.45],[42.29,17.43],[41.66,18.01],[40.76,19.76],[39.73,20.39],[39.28,20.97],[38.99,21.88],[39.06,22.59],[38.46,23.71],[37.92,24.19],[37.54,24.29],[37.18,24.82],[37.15,25.29],[35.18,28.03],[34.62,28.06],[34.97,29.56],[34.74,29.27],[34.22,27.76],[33.25,28.57],[32.57,29.97],[32.47,29.93],[32.36,29.63],[32.66,28.93],[33.55,27.9],[33.96,26.65],[35.19,24.48],[35.78,23.94],[35.54,23.92],[35.5,23.78],[35.7,22.95],[36.87,22.02],[36.93,21.59],[37.26,21.11],[37.14,20.98],[37.19,20.12],[37.47,18.82],[38.57,18.07],[39.51,15.53],[39.79,15.12],[39.86,15.47],[40.2,15.01],[41.18,14.62],[41.66,13.98],[42.25,13.59],[42.4,13.21],[42.8,12.86],[43.08,12.82],[43.35,12.37],[43.34,12.03],[42.54,11.5],[43.16,11.57],[44.28,10.47],[44.94,10.44],[45.82,10.84],[46.57,10.75],[47.4,11.17],[49.06,11.27],[50.11,11.53],[50.79,11.98],[51.25,11.83],[51.03,10.44],[51.19,10.55],[51.38,10.39],[50.93,10.34],[50.83,9.43],[49.85,7.96],[49.05,6.17],[47.98,4.5],[46.05,2.48],[43.72,0.86],[41.98,-0.97],[41.39,-1.87],[41.0,-1.95],[40.81,-2.39],[40.28,-2.63],[39.49,-4.48],[39.23,-4.67],[38.8,-6.07],[38.87,-6.33],[39.55,-7.02],[39.29,-7.52],[39.44,-8.01],[39.3,-8.44],[39.64,-9.19],[39.73,-10.0],[40.39,-10.35],[40.61,-10.66],[40.4,-11.33],[40.58,-12.64],[40.44,-12.98],[40.57,-12.98],[40.65,-14.54],[40.82,-14.47],[40.84,-14.79],[40.56,-15.47],[39.79,-16.29],[39.84,-16.44],[39.08,-16.97],[37.51,-17.57],[36.94,-17.99],[36.4,-18.77],[35.85,-18.99],[34.95,-19.81],[34.65,-19.7],[34.71,-20.47],[34.98,-20.81],[35.27,-21.65],[35.32,-22.4],[35.46,-22.12],[35.54,-22.3],[35.44,-24.17],[34.99,-24.65],[33.35,-25.26],[32.79,-25.64],[32.59,-26.0],[32.85,-26.27],[32.95,-26.08],[32.89,-26.83],[32.38,-28.5],[31.34,-29.38],[29.97,-31.32],[27.86,-33.05],[26.61,-33.71],[25.81,-33.74],[25.57,-34.04],[25.0,-33.97],[24.6,-34.17],[23.7,-33.99],[22.55,-34.01],[21.79,-34.37],[20.53,-34.46],[20.02,-34.79],[19.3,-34.62],[19.1,-34.35],[18.83,-34.36],[18.75,-34.08],[18.5,-34.11],[18.46,-34.35],[18.35,-34.19],[18.43,-33.72],[17.85,-32.83],[18.33,-32.5],[18.21,-31.74],[17.35,-30.44],[16.74,-29.01],[15.34,-27.39],[14.97,-26.32],[14.84,-25.03],[14.5,-24.2],[14.46,-22.45],[13.45,-20.92],[12.46,-18.93],[11.78,-18.0],[11.75,-15.83],[12.02,-15.51],[12.55,-13.44],[12.98,-12.78],[13.42,-12.52],[13.69,-12.12],[13.85,-11.05],[13.0,-9.05],[13.36,-8.69],[13.38,-8.37],[12.82,-6.95],[12.28,-6.12],[13.07,-5.86],[12.45,-6.0],[12.24,-5.81],[12.18,-5.32],[11.78,-4.57],[9.72,-2.47],[10.06,-2.55],[9.62,-2.37],[9.3,-1.9],[9.48,-1.89],[9.27,-1.83],[9.04,-1.31],[9.32,-1.63],[9.5,-1.56],[9.3,-1.52],[9.35,-1.32],[9.06,-1.3],[8.7,-0.59],[8.95,-0.69],[9.3,-0.35],[9.35,0.34],[9.8,0.04],[10.0,0.19],[9.55,0.3],[9.32,0.55],[9.62,0.58],[9.6,1.05],[9.39,1.14],[9.81,1.93],[9.95,3.08],[9.67,3.54],[9.77,3.62],[9.56,3.8],[9.74,3.85],[9.69,4.06],[9.48,4.07],[9.43,3.92],[9.0,4.09],[8.92,4.55],[8.66,4.67],[8.57,4.53],[8.57,4.75],[8.25,4.92],[8.29,4.56],[7.64,4.53],[7.53,4.66],[7.28,4.55],[7.08,4.72],[7.15,4.51],[6.92,4.39],[6.77,4.72],[6.86,4.37],[6.63,4.34],[6.58,4.48],[6.55,4.34],[6.26,4.31],[6.27,4.43],[6.08,4.29],[5.49,4.84],[5.37,5.34],[5.55,5.47],[5.2,5.53],[5.46,5.61],[5.11,5.64],[4.43,6.35],[3.45,6.43],[3.72,6.6],[3.34,6.4],[1.31,6.15],[0.95,5.81],[0.26,5.76],[-2.0,4.76],[-3.25,5.11],[-3.02,5.13],[-3.2,5.35],[-3.35,5.13],[-4.12,5.31],[-4.61,5.24],[-4.04,5.23],[-5.28,5.21],[-5.37,5.15],[-5.06,5.13],[-5.91,5.01],[-7.54,4.35],[-8.26,4.59],[-9.13,5.05],[-10.28,6.08],[-11.73,7.09],[-12.49,7.39],[-12.48,7.75],[-12.85,7.82],[-13.27,8.43],[-12.89,8.63],[-13.18,8.58],[-13.21,8.84],[-13.06,8.88],[-13.27,8.99],[-13.44,9.42],[-13.69,9.54],[-13.69,9.93],[-14.43,10.25],[-14.59,10.77],[-14.68,10.69],[-14.89,10.97],[-15.01,10.8],[-15.05,11.14],[-15.22,11.03],[-15.39,11.22],[-15.43,11.5],[-15.07,11.6],[-15.41,11.62],[-15.5,11.78],[-15.08,11.97],[-15.94,11.79],[-15.92,11.94],[-16.33,12.05],[-16.24,12.24],[-16.44,12.2],[-16.78,12.47],[-16.44,12.61],[-16.77,12.63],[-16.75,13.43],[-16.41,13.27],[-15.43,13.47],[-16.44,13.35],[-16.77,13.9],[-16.62,14.04],[-16.79,14.0],[-17.17,14.64],[-17.54,14.76],[-17.15,14.92],[-16.57,15.73],[-16.46,16.6],[-16.08,17.55],[-16.08,18.52],[-16.21,19.0],[-16.51,19.36],[-16.31,19.51],[-16.44,19.47],[-16.21,20.23],[-16.88,21.09],[-17.1,20.86],[-16.93,21.9],[-16.36,22.59],[-15.79,23.79],[-15.98,23.67],[-15.9,23.84],[-14.9,24.72],[-14.47,26.16],[-13.58,26.74],[-12.95,27.91],[-11.55,28.31],[-10.2,29.38],[-9.67,30.11],[-9.65,30.45],[-9.88,30.72],[-9.81,31.42],[-9.35,32.09],[-9.25,32.57],[-8.51,33.25],[-6.9,33.97],[-6.35,34.78],[-5.92,35.79],[-5.28,35.9],[-5.25,35.61],[-4.63,35.21],[-3.39,35.21],[-2.97,35.41],[-2.84,35.13],[-1.91,35.09],[-0.92,35.67],[-0.05,35.83],[0.31,36.16],[1.26,36.52],[2.59,36.6],[3.78,36.9],[4.76,36.9],[5.3,36.65],[6.49,37.09],[6.93,36.92],[7.43,37.06],[7.91,36.86],[8.82,37.0],[9.69,37.34],[9.84,37.31],[9.83,37.14],[9.88,37.25],[10.2,37.21],[10.41,36.73],[10.95,37.06],[11.13,36.87],[10.49,36.25],[10.59,35.89],[11.0,35.63],[11.12,35.24],[10.69,34.68],[10.06,34.21],[10.31,33.73],[10.71,33.69],[10.72,33.51],[10.96,33.63],[11.2,33.25],[12.28,32.86],[13.28,32.91],[15.18,32.39],[15.71,31.43],[17.83,30.93],[18.94,30.29],[19.59,30.41],[20.01,30.8],[20.14,31.2],[19.93,31.82],[20.12,32.22],[20.62,32.58],[21.64,32.94],[23.09,32.62],[23.11,32.33],[23.29,32.21],[24.88,31.98],[25.23,31.53],[25.89,31.62],[26.77,31.47],[29.07,30.83],[30.22,31.26],[30.4,31.46],[30.92,31.57],[30.56,31.42],[31.0,31.46],[31.08,31.6],[31.52,31.46],[31.89,31.54],[32.14,31.34],[31.89,31.48],[31.77,31.29],[32.1,31.09],[32.25,31.29],[32.6,31.07],[33.9,31.18],[34.48,31.59],[35.65,34.25],[35.98,34.55],[35.9,35.42],[35.76,35.57],[35.96,36.0],[35.81,36.31],[36.18,36.81],[36.05,36.91],[35.39,36.58],[34.7,36.82],[33.69,36.18],[32.79,36.04],[31.24,36.82],[30.64,36.87],[30.45,36.27],[29.69,36.16],[29.22,36.32],[28.97,36.72],[28.3,36.81],[28.11,36.65],[28.08,36.75],[27.54,36.68],[28.24,37.03],[27.26,36.98],[27.3,37.13],[27.54,37.16],[27.07,37.66],[27.22,37.73],[27.23,37.98],[26.29,38.28],[26.44,38.64],[26.67,38.34],[27.14,38.45],[26.91,38.48],[26.76,38.71],[27.01,38.89],[26.81,38.96],[26.68,39.29],[26.9,39.55],[26.11,39.47],[26.18,39.99],[26.74,40.4],[27.73,40.33],[27.87,40.51],[27.96,40.37],[29.01,40.39],[28.79,40.53],[29.85,40.76],[29.11,40.94],[29.15,41.22],[31.25,41.11],[32.31,41.73],[33.38,42.02],[35.01,42.06],[35.3,41.73],[36.05,41.68],[36.41,41.27],[36.78,41.36],[38.38,40.92],[39.43,41.11],[40.27,40.96],[41.41,41.42],[41.76,41.97],[41.42,42.74],[39.87,43.47],[38.72,44.29],[36.63,45.15],[36.94,45.29],[36.72,45.37],[36.87,45.43],[37.21,45.27],[37.65,45.38],[37.61,45.56],[37.93,46.0],[38.49,46.09],[37.77,46.64],[38.5,46.66],[38.44,46.81],[39.27,47.04],[39.2,47.27],[37.54,47.07],[36.79,46.71],[35.83,46.62],[35.2,46.17],[35.01,46.11],[35.28,46.28],[35.23,46.44],[34.85,46.19],[35.02,45.7],[35.46,45.32],[36.58,45.39],[36.39,45.07],[35.47,45.1],[35.09,44.8],[34.47,44.72],[33.91,44.39],[33.45,44.55],[33.56,45.1],[32.51,45.4],[33.66,45.95],[33.59,46.1],[32.48,46.08],[31.83,46.28],[32.01,46.43],[31.55,46.55],[32.36,46.47],[32.58,46.62],[32.04,46.64],[31.94,46.98],[31.76,47.21],[31.87,46.65],[31.53,46.66],[31.56,46.78],[30.8,46.55],[30.22,45.87],[29.63,45.72],[29.73,45.34],[29.56,44.84],[29.05,44.76],[29.1,44.98],[28.93,44.97],[28.89,44.57],[28.65,44.3],[28.56,43.5],[28.13,43.4],[27.93,43.19],[27.89,42.75],[27.48,42.47],[27.98,42.05],[28.2,41.55],[29.06,41.23],[28.96,41.01],[27.5,40.97],[26.2,40.08],[26.25,40.31],[26.79,40.63],[26.11,40.61],[25.86,40.84],[25.1,40.99],[24.79,40.86],[24.48,40.95],[24.08,40.72],[23.76,40.75],[23.87,40.42],[24.21,40.33],[24.34,40.15],[23.73,40.33],[23.95,39.97],[23.43,40.26],[23.63,39.92],[22.9,40.4],[22.92,40.59],[22.63,40.5],[22.59,40.04],[23.33,39.17],[23.15,39.1],[23.16,39.26],[22.92,39.31],[23.07,39.04],[22.57,38.87],[23.25,38.66],[24.02,38.14],[24.02,37.68],[23.5,38.03],[23.04,37.88],[23.49,37.44],[23.16,37.33],[22.73,37.54],[23.16,36.45],[22.72,36.79],[22.43,36.48],[22.08,37.03],[21.89,36.74],[21.58,37.08],[21.68,37.39],[21.12,37.89],[21.4,38.2],[21.82,38.33],[22.92,37.96],[23.15,38.18],[22.42,38.44],[21.47,38.32],[21.33,38.49],[21.18,38.35],[20.77,38.87],[21.11,38.9],[21.12,39.03],[20.78,39.01],[20.3,39.33],[19.85,40.04],[19.4,40.28],[19.34,40.66],[19.58,41.79],[18.65,42.44],[17.05,43.01],[17.72,42.85],[16.9,43.39],[15.99,43.52],[15.19,44.17],[15.12,44.26],[15.47,44.27],[14.98,44.6],[14.85,45.08],[14.55,45.3],[14.31,45.34],[13.86,44.84],[13.52,45.48],[13.78,45.63],[13.63,45.77],[12.27,45.45],[12.23,45.24],[12.52,44.97],[12.25,44.72],[12.4,44.22],[13.56,43.57],[14.01,42.69],[14.54,42.24],[15.17,41.93],[16.16,41.9],[15.9,41.51],[17.95,40.66],[18.46,40.22],[18.34,39.82],[18.08,39.94],[17.87,40.28],[16.93,40.46],[16.52,39.75],[17.11,39.38],[17.17,39.0],[16.62,38.8],[16.55,38.41],[16.06,37.94],[15.65,38.03],[15.88,38.61],[16.2,38.76],[16.21,38.94],[15.69,39.99],[14.95,40.24],[14.77,40.67],[14.34,40.6],[14.46,40.73],[14.04,40.81],[13.73,41.24],[13.09,41.24],[11.64,42.29],[11.14,42.39],[11.17,42.54],[10.51,42.97],[10.19,43.95],[10.0,44.01],[10.0,54.46],[11.01,54.38],[10.85,54.01],[11.4,53.94],[12.58,54.47],[13.03,54.41],[13.45,54.14],[13.72,54.15],[13.95,53.8],[14.58,53.64],[14.56,53.82],[13.93,53.88],[13.83,54.13],[14.38,53.92],[18.09,54.84],[18.76,54.68],[18.44,54.74],[18.84,54.37],[19.41,54.39],[19.86,54.63],[19.97,54.92],[20.68,55.1],[21.11,55.62],[21.03,55.35],[20.59,54.98],[21.19,54.94],[21.03,56.64],[21.73,57.57],[22.55,57.72],[23.29,57.09],[23.65,56.97],[24.38,57.25],[24.3,57.78],[24.53,58.35],[23.77,58.36],[23.51,58.66],[23.68,58.79],[23.43,58.92],[23.49,59.2],[24.38,59.47],[25.44,59.52],[25.51,59.64],[27.89,59.41],[28.06,59.78],[28.33,59.69],[29.15,60.0],[30.17,59.96],[29.72,60.2],[29.07,60.19],[28.64,60.38],[28.49,60.54],[28.65,60.61],[28.51,60.68],[26.53,60.41],[26.57,60.62],[26.38,60.42],[25.96,60.47],[26.04,60.34],[25.76,60.27],[23.02,59.82],[23.2,60.02],[22.91,60.21],[22.46,60.03],[22.58,60.38],[21.44,60.6],[21.36,60.97],[21.61,61.59],[21.26,61.99],[21.34,62.28],[21.1,62.62],[21.47,63.03],[21.65,63.04],[21.55,63.2],[22.32,63.31],[22.24,63.44],[22.53,63.65],[23.6,64.04],[24.56,64.8],[25.29,64.86],[25.37,65.01],[25.26,65.14],[25.35,65.48],[24.67,65.67],[24.63,65.86],[23.1,65.74],[22.4,65.86],[22.25,65.6],[21.57,65.41],[21.61,65.26],[21.41,65.32],[21.57,65.13],[21.14,64.81],[21.52,64.46],[20.76,63.87],[18.61,63.18],[18.31,63.0],[18.46,62.9],[17.88,62.87],[18.04,62.6],[17.38,62.46],[17.63,62.23],[17.37,61.87],[17.47,61.68],[17.2,61.72],[17.13,61.58],[17.25,60.7],[17.96,60.59],[18.93,59.94],[18.97,59.76],[17.96,59.36],[18.62,59.33]],[[-59.01,-64.19],[-58.8,-64.29],[-58.91,-64.35],[-58.79,-64.52],[-59.46,-64.35],[-59.65,-64.58],[-59.96,-64.43],[-61.06,-64.98],[-61.7,-64.99],[-61.58,-65.19],[-62.15,-65.33],[-61.76,-65.57],[-62.31,-65.84],[-62.01,-66.11],[-60.57,-65.98],[-61.01,-66.11],[-60.9,-66.19],[-61.03,-66.34],[-61.43,-66.14],[-61.76,-66.43],[-62.12,-66.21],[-62.68,-66.24],[-62.63,-66.71],[-63.26,-66.26],[-63.75,-66.28],[-63.65,-66.38],[-64.08,-66.65],[-63.75,-66.87],[-64.69,-66.81],[-64.88,-67.02],[-64.79,-67.12],[-65.03,-67.21],[-64.82,-67.31],[-65.44,-67.33],[-65.52,-67.44],[-65.42,-67.66],[-65.6,-67.88],[-65.47,-68.01],[-65.64,-68.13],[-64.83,-68.13],[-65.45,-68.34],[-65.0,-68.41],[-65.16,-68.62],[-64.08,-68.77],[-64.17,-68.58],[-63.92,-68.5],[-62.93,-68.44],[-63.77,-68.63],[-63.34,-68.81],[-63.46,-69.04],[-62.59,-69.48],[-62.41,-69.83],[-61.96,-70.12],[-62.01,-70.28],[-62.38,-70.36],[-61.5,-70.49],[-61.99,-70.73],[-61.96,-70.9],[-61.31,-70.87],[-60.96,-71.24],[-61.96,-71.66],[-61.21,-71.56],[-61.0,-71.66],[-61.04,-71.82],[-62.26,-72.02],[-60.72,-72.07],[-60.73,-72.43],[-61.28,-72.47],[-61.29,-72.6],[-60.53,-72.67],[-60.38,-73.01],[-60.01,-72.94],[-60.12,-73.28],[-61.08,-73.33],[-62.01,-73.15],[-61.64,-73.5],[-60.79,-73.71],[-61.2,-73.96],[-61.69,-73.92],[-61.84,-74.03],[-61.04,-74.12],[-61.84,-74.29],[-60.7,-74.31],[-61.37,-74.51],[-62.24,-74.44],[-61.86,-74.78],[-62.14,-74.93],[-63.18,-74.68],[-63.2,-74.91],[-63.92,-75.0],[-63.23,-75.15],[-64.28,-75.29],[-63.26,-75.4],[-63.36,-75.45],[-66.37,-76.01],[-69.3,-76.35],[-70.21,-76.67],[-71.8,-76.75],[-75.27,-76.58],[-77.29,-76.7],[-76.25,-77.27],[-75.39,-77.47],[-72.85,-77.59],[-73.25,-77.89],[-74.04,-78.11],[-75.4,-78.16],[-80.6,-77.75],[-81.58,-77.85],[-77.86,-78.35],[-77.43,-78.43],[-77.45,-78.56],[-77.87,-78.75],[-80.29,-78.82],[-82.61,-78.41],[-83.78,-77.98],[-83.23,-78.4],[-83.76,-78.46],[-83.26,-78.77],[-81.66,-79.1],[-80.89,-79.5],[-80.53,-79.51],[-80.49,-79.32],[-80.15,-79.27],[-76.22,-79.39],[-76.03,-79.63],[-76.56,-79.9],[-79.66,-80.0],[-78.18,-80.17],[-76.41,-80.09],[-75.08,-80.86],[-73.03,-80.92],[-70.69,-80.63],[-69.77,-80.96],[-68.59,-80.97],[-65.57,-81.46],[-62.35,-81.58],[-62.17,-81.64],[-64.7,-81.65],[-65.62,-81.73],[-64.14,-81.87],[-66.13,-81.95],[-65.84,-81.99],[-65.91,-82.18],[-65.71,-82.28],[-64.92,-82.37],[-60.53,-82.2],[-62.74,-82.53],[-61.92,-82.98],[-61.22,-82.99],[-61.59,-83.34],[-61.43,-83.4],[-59.52,-83.46],[-55.8,-82.48],[-53.99,-82.2],[-48.36,-81.89],[-46.26,-81.95],[-46.05,-82.16],[-46.52,-82.45],[-45.79,-82.49],[-43.67,-82.27],[-41.43,-81.3],[-38.77,-80.88],[-37.21,-81.06],[-35.33,-80.65],[-31.31,-80.45],[-29.53,-80.18],[-23.57,-79.96],[-23.41,-79.86],[-29.95,-79.6],[-30.21,-79.49],[-30.32,-79.16],[-32.99,-79.23],[-35.52,-78.93],[-36.24,-78.77],[-36.27,-78.62],[-35.51,-78.04],[-34.08,-77.43],[-32.06,-77.16],[-28.93,-76.37],[-24.27,-75.77],[-18.3,-75.43],[-18.75,-75.24],[-17.44,-74.38],[-15.67,-74.41],[-14.57,-73.94],[-16.22,-73.92],[-15.94,-73.76],[-16.52,-73.64],[-16.44,-73.43],[-15.6,-73.1],[-14.32,-73.12],[-14.0,-73.0],[-14.3,-72.73],[-13.21,-72.79],[-11.5,-72.41],[-10.96,-71.9],[-11.01,-71.76],[-12.15,-71.61],[-12.35,-71.39],[-11.93,-71.29],[-10.83,-71.55],[-10.03,-71.13],[-10.33,-71.02],[-10.27,-70.94],[-9.23,-71.17],[-8.65,-71.67],[-7.71,-71.55],[-7.59,-71.22],[-7.87,-70.94],[-7.75,-70.84],[-5.94,-70.71],[-5.59,-70.86],[-6.08,-71.15],[-6.12,-71.33],[-2.01,-71.43],[-1.07,-71.27],[-0.54,-71.71],[0.54,-71.27],[1.91,-71.0],[7.4,-70.49],[7.68,-70.36],[8.52,-70.47],[9.14,-70.18],[11.7,-70.77],[12.93,-70.21],[12.63,-70.07],[13.07,-70.05],[13.82,-70.34],[15.81,-70.32],[16.38,-70.15],[16.71,-70.4],[18.12,-70.54],[18.43,-70.29],[19.01,-70.21],[19.2,-70.29],[19.03,-70.67],[19.41,-70.92],[21.07,-70.84],[21.7,-70.26],[22.37,-70.48],[22.28,-70.7],[22.98,-70.81],[24.02,-70.41],[24.76,-70.89],[26.5,-71.02],[30.0,-70.3],[32.62,-70.0],[32.99,-69.62],[32.57,-69.07],[32.64,-68.87],[33.47,-68.67],[34.19,-68.7],[33.81,-69.1],[34.6,-69.09],[35.36,-69.68],[37.79,-69.73],[38.89,-70.17],[38.86,-70.01],[39.71,-69.43],[39.86,-68.97],[40.22,-68.8],[42.41,-68.35],[42.96,-68.1],[46.4,-67.62],[46.32,-67.4],[46.56,-67.27],[47.35,-67.36],[47.12,-67.57],[47.49,-67.73],[48.21,-67.7],[48.37,-67.99],[48.65,-67.79],[48.63,-67.52],[49.22,-67.23],[48.71,-67.22],[48.47,-67.04],[49.25,-66.94],[50.55,-67.19],[50.52,-66.82],[50.24,-66.6],[50.33,-66.44],[51.88,-66.02],[53.67,-65.86],[55.29,-65.95],[57.19,-66.61],[56.15,-66.63],[56.48,-66.86],[55.8,-67.2],[56.15,-67.26],[57.63,-67.01],[58.74,-67.23],[59.25,-67.48],[60.48,-67.39],[62.69,-67.65],[63.7,-67.51],[68.33,-67.89],[69.56,-67.76],[69.6,-68.04],[69.98,-68.46],[69.53,-68.74],[69.63,-69.23],[68.91,-69.37],[69.19,-69.65],[69.08,-69.87],[68.18,-69.84],[67.27,-70.27],[69.25,-70.43],[68.87,-71.04],[68.04,-71.39],[67.43,-72.0],[66.89,-72.95],[66.5,-73.13],[67.32,-73.3],[67.97,-73.09],[67.97,-72.75],[68.42,-72.52],[69.55,-72.37],[71.28,-71.62],[71.77,-70.8],[72.76,-70.4],[72.82,-70.1],[73.32,-69.85],[73.94,-69.74],[75.64,-69.85],[76.11,-69.49],[77.82,-69.07],[78.49,-68.63],[78.56,-68.39],[79.04,-68.18],[83.3,-67.6],[84.49,-67.11],[85.71,-67.16],[87.98,-66.79],[89.7,-66.82],[92.07,-66.51],[94.09,-66.69],[94.84,-66.5],[95.54,-66.63],[97.1,-66.5],[97.72,-66.61],[98.26,-66.47],[98.86,-66.67],[99.37,-66.65],[100.89,-66.36],[101.38,-65.97],[102.67,-65.87],[109.46,-66.91],[110.62,-66.52],[110.59,-66.31],[110.91,-66.08],[113.1,-65.8],[115.64,-66.77],[115.27,-67.03],[113.99,-67.21],[113.91,-67.37],[114.03,-67.44],[116.71,-67.05],[118.71,-67.17],[120.37,-66.98],[118.92,-67.32],[119.13,-67.37],[123.97,-66.61],[124.82,-66.69],[125.87,-66.36],[126.66,-66.5],[126.87,-66.76],[127.54,-67.05],[128.43,-67.12],[129.24,-67.04],[129.74,-66.47],[130.58,-66.21],[133.44,-66.08],[134.18,-66.28],[134.4,-66.48],[135.35,-66.13],[136.55,-66.44],[137.34,-66.35],[138.27,-66.56],[141.97,-66.81],[142.69,-67.01],[143.73,-66.88],[143.91,-67.09],[144.35,-67.02],[144.62,-67.14],[143.98,-67.86],[145.98,-67.62],[146.83,-67.96],[146.8,-68.27],[147.09,-68.37],[148.46,-68.47],[150.94,-68.36],[151.29,-68.82],[151.56,-68.69],[153.08,-68.86],[153.71,-68.73],[153.91,-68.32],[155.52,-69.02],[157.48,-69.31],[157.93,-69.18],[159.78,-69.52],[160.13,-69.73],[160.21,-69.97],[161.04,-70.32],[161.42,-70.83],[162.19,-71.04],[162.29,-70.97],[162.02,-70.44],[162.67,-70.3],[163.35,-70.62],[164.4,-70.51],[167.57,-70.81],[168.17,-71.18],[170.16,-71.63],[170.44,-71.42],[170.86,-71.87],[170.22,-71.95],[170.03,-72.12],[169.95,-72.4],[170.26,-72.37],[170.21,-72.57],[168.43,-72.38],[169.83,-72.73],[169.55,-73.05],[169.03,-73.2],[168.38,-73.07],[167.16,-73.15],[166.45,-72.94],[166.83,-73.22],[167.71,-73.39],[165.86,-73.59],[166.11,-73.74],[165.35,-73.88],[165.13,-73.38],[164.81,-73.4],[164.75,-73.56],[164.98,-73.93],[164.78,-74.03],[165.41,-74.56],[163.74,-74.56],[163.4,-74.38],[162.6,-74.82],[162.41,-75.24],[160.91,-75.33],[162.19,-75.47],[162.24,-75.62],[162.82,-75.85],[162.44,-76.15],[162.73,-76.23],[162.82,-76.46],[162.67,-76.57],[162.76,-76.75],[162.45,-76.96],[163.09,-77.03],[163.61,-77.39],[163.77,-77.7],[164.49,-77.95],[163.98,-78.22],[164.63,-78.32],[165.42,-78.04],[165.66,-78.31],[167.06,-78.52],[167.05,-78.69],[164.63,-78.6],[162.64,-78.9],[161.67,-78.54],[161.5,-78.68],[161.95,-79.03],[160.87,-79.05],[160.48,-79.2],[160.65,-79.43],[159.98,-79.59],[160.35,-79.69],[159.87,-79.79],[160.56,-80.01],[158.57,-80.42],[160.64,-80.45],[160.52,-80.58],[160.83,-80.73],[160.26,-80.79],[160.72,-80.91],[160.72,-81.2],[160.47,-81.34],[163.68,-82.19],[161.17,-82.41],[161.28,-82.49],[163.01,-82.53],[164.75,-82.35],[167.12,-82.8],[167.6,-83.05],[168.61,-83.07],[167.66,-83.27],[168.11,-83.36],[171.04,-83.45],[171.92,-83.64],[180.0,-84.35],[180.0,-90.0],[-180.0,-90.0],[-180.0,-84.35],[-171.7,-84.54],[-167.49,-84.83],[-156.46,-85.19],[-157.45,-84.91],[-156.49,-84.89],[-156.62,-84.84],[-165.14,-84.41],[-165.24,-84.38],[-163.76,-84.31],[-164.69,-84.15],[-164.01,-84.02],[-164.95,-83.81],[-167.8,-83.79],[-169.17,-83.45],[-174.24,-82.79],[-171.82,-82.85],[-168.42,-83.23],[-165.62,-83.22],[-164.45,-83.47],[-163.11,-83.33],[-162.2,-83.52],[-159.44,-83.54],[-157.43,-83.35],[-157.03,-83.23],[-157.68,-83.13],[-155.46,-82.98],[-153.01,-82.45],[-154.72,-81.94],[-153.96,-81.7],[-157.03,-81.32],[-156.53,-81.16],[-148.02,-80.84],[-150.58,-80.35],[-150.22,-80.15],[-148.32,-80.07],[-148.43,-79.93],[-148.13,-79.91],[-148.18,-79.78],[-151.05,-79.46],[-152.09,-79.24],[-152.14,-79.12],[-154.52,-79.05],[-156.11,-78.74],[-156.47,-78.64],[-154.29,-78.26],[-157.27,-78.2],[-158.29,-77.95],[-158.5,-77.78],[-158.23,-77.5],[-158.21,-77.16],[-158.0,-77.09],[-157.14,-77.24],[-154.81,-77.13],[-153.46,-77.42],[-151.72,-77.43],[-149.72,-77.8],[-148.16,-77.46],[-148.74,-77.34],[-148.78,-77.12],[-147.57,-77.33],[-146.93,-77.26],[-146.07,-77.49],[-145.6,-77.46],[-145.81,-77.27],[-145.52,-77.2],[-145.97,-77.07],[-145.63,-76.95],[-145.75,-76.75],[-146.78,-76.51],[-149.65,-76.37],[-148.32,-76.1],[-145.89,-76.42],[-145.44,-76.41],[-146.38,-76.1],[-145.99,-75.89],[-144.72,-75.83],[-143.57,-75.56],[-142.33,-75.49],[-140.87,-75.75],[-141.22,-75.55],[-139.15,-75.16],[-136.65,-75.16],[-136.23,-74.84],[-135.36,-74.69],[-133.8,-74.85],[-132.05,-74.77],[-129.79,-74.89],[-127.02,-74.7],[-121.54,-74.75],[-119.68,-74.65],[-118.34,-74.38],[-115.22,-74.49],[-114.62,-73.9],[-113.51,-74.09],[-113.75,-74.37],[-113.33,-74.45],[-113.9,-74.64],[-114.11,-74.98],[-111.7,-74.79],[-111.58,-74.75],[-111.79,-74.57],[-111.81,-74.27],[-111.63,-74.18],[-110.31,-74.37],[-110.3,-74.71],[-111.46,-75.13],[-111.36,-75.22],[-106.62,-75.34],[-104.9,-75.12],[-103.12,-75.1],[-101.71,-75.13],[-101.04,-75.42],[-98.75,-75.32],[-98.56,-75.19],[-100.47,-74.87],[-100.01,-74.66],[-100.24,-74.48],[-101.25,-74.49],[-101.72,-74.02],[-102.86,-73.78],[-102.8,-73.65],[-102.41,-73.62],[-100.72,-73.76],[-98.9,-73.61],[-100.44,-73.35],[-102.91,-73.29],[-103.38,-72.82],[-103.11,-72.72],[-102.36,-72.76],[-102.27,-72.83],[-102.41,-72.99],[-98.21,-73.02],[-96.39,-73.3],[-92.83,-73.16],[-90.92,-73.32],[-90.43,-73.24],[-90.3,-72.98],[-88.78,-72.68],[-88.19,-72.79],[-88.56,-73.12],[-88.42,-73.23],[-87.4,-73.19],[-86.79,-73.36],[-85.8,-73.19],[-84.98,-73.5],[-82.18,-73.86],[-81.31,-73.74],[-81.16,-73.63],[-81.18,-73.25],[-80.34,-73.41],[-80.61,-73.08],[-80.44,-72.94],[-79.52,-73.09],[-78.79,-73.51],[-76.85,-73.46],[-76.76,-73.57],[-77.05,-73.84],[-75.29,-73.64],[-74.0,-73.7],[-72.93,-73.45],[-69.28,-73.17],[-67.67,-72.83],[-66.83,-72.09],[-67.46,-71.53],[-67.69,-70.69],[-68.4,-70.02],[-68.47,-69.64],[-68.71,-69.43],[-67.37,-69.41],[-66.97,-69.16],[-67.39,-68.86],[-67.13,-68.77],[-66.79,-68.24],[-67.15,-68.02],[-66.68,-67.56],[-67.54,-67.53],[-67.49,-67.11],[-67.03,-66.95],[-66.9,-67.26],[-66.5,-67.29],[-66.5,-66.69],[-65.77,-66.62],[-65.77,-66.29],[-65.62,-66.14],[-65.17,-66.12],[-65.27,-65.99],[-64.51,-65.96],[-64.65,-65.75],[-63.82,-65.53],[-64.07,-65.28],[-63.76,-65.03],[-63.06,-65.14],[-63.12,-64.94],[-62.53,-64.83],[-62.5,-64.66],[-62.24,-64.75],[-61.63,-64.6],[-60.86,-64.07],[-57.87,-63.32],[-57.17,-63.23],[-56.78,-63.57],[-57.46,-63.51]],[[-92.95,71.26],[-92.98,70.85],[-91.56,70.18],[-92.32,70.24],[-92.51,70.1],[-91.98,70.04],[-92.89,69.67],[-91.91,69.53],[-91.2,69.64],[-91.44,69.53],[-90.45,69.48],[-91.24,69.29],[-90.48,68.88],[-90.57,68.47],[-90.2,68.26],[-89.9,68.49],[-89.67,69.01],[-89.28,69.26],[-88.22,68.92],[-87.81,68.35],[-88.35,68.29],[-88.31,67.95],[-87.36,67.18],[-86.56,67.48],[-86.4,67.8],[-85.95,68.07],[-85.69,68.67],[-84.87,68.77],[-85.11,68.84],[-84.86,69.07],[-85.39,69.23],[-85.51,69.85],[-82.37,69.64],[-82.75,69.49],[-82.31,69.41],[-82.23,69.25],[-81.38,69.19],[-81.96,68.88],[-81.25,68.74],[-81.91,68.46],[-82.55,68.45],[-82.22,68.15],[-82.01,68.19],[-82.06,67.93],[-81.29,67.5],[-81.47,67.07],[-83.41,66.37],[-84.54,66.97],[-84.85,67.03],[-85.11,66.91],[-84.74,66.93],[-84.22,66.68],[-83.87,66.21],[-84.63,66.21],[-85.6,66.57],[-86.71,66.52],[-86.69,66.36],[-85.96,66.12],[-87.45,65.34],[-87.97,65.35],[-89.75,65.94],[-91.43,65.95],[-89.92,65.78],[-88.97,65.35],[-87.03,65.2],[-88.11,64.18],[-88.82,63.99],[-89.2,64.11],[-89.13,63.97],[-90.04,64.14],[-89.86,63.96],[-90.17,63.98],[-90.01,63.8],[-90.15,63.69],[-90.81,63.58],[-93.7,64.15],[-93.56,63.87],[-93.27,63.84],[-93.38,63.95],[-92.16,63.69],[-92.47,63.56],[-91.84,63.7],[-90.71,63.3],[-90.78,62.97],[-91.45,62.8],[-92.36,62.82],[-91.94,62.59],[-92.55,62.55],[-92.77,62.38],[-92.53,62.17],[-93.21,62.36],[-92.91,62.22],[-93.33,61.93],[-93.58,61.94],[-93.31,61.77],[-93.91,61.48],[-94.51,60.6],[-94.76,60.5],[-94.65,60.42],[-94.79,59.27],[-94.96,59.07],[-94.29,58.72],[-94.33,58.3],[-94.12,58.74],[-93.18,58.73],[-92.43,57.32],[-92.8,56.92],[-90.59,57.22],[-88.83,56.81],[-87.48,56.02],[-85.68,55.6],[-85.22,55.35],[-85.37,55.08],[-85.06,55.29],[-83.91,55.31],[-82.39,55.07],[-82.22,54.81],[-82.42,54.24],[-82.14,53.82],[-82.29,53.03],[-81.6,52.43],[-81.83,52.22],[-81.47,52.2],[-80.66,51.76],[-80.44,51.39],[-80.85,51.12],[-80.48,51.31],[-80.1,51.28],[-79.35,50.76],[-79.71,51.12],[-79.69,51.35],[-79.3,51.62],[-78.9,51.2],[-78.73,51.5],[-78.98,51.77],[-78.45,52.26],[-78.74,52.66],[-79.1,53.66],[-79.0,54.0],[-79.71,54.67],[-77.78,55.29],[-76.76,56.0],[-76.53,56.5],[-76.57,57.18],[-76.89,57.76],[-77.55,58.24],[-78.51,58.65],[-78.43,58.9],[-77.76,59.38],[-77.86,59.48],[-77.73,59.68],[-77.35,59.58],[-77.49,59.68],[-77.29,60.02],[-77.59,60.09],[-77.45,60.15],[-77.68,60.43],[-77.5,60.54],[-77.79,60.64],[-77.6,60.83],[-78.18,60.82],[-77.51,61.56],[-78.02,61.83],[-78.13,62.28],[-77.37,62.57],[-75.68,62.25],[-75.79,62.18],[-75.34,62.31],[-74.63,62.12],[-73.71,62.47],[-72.69,62.12],[-72.77,61.84],[-72.23,61.83],[-72.04,61.68],[-72.22,61.59],[-71.64,61.62],[-71.85,61.44],[-71.42,61.16],[-70.28,61.07],[-69.99,60.86],[-69.47,61.01],[-69.4,60.85],[-69.75,60.49],[-69.67,60.08],[-70.65,60.03],[-69.73,59.92],[-69.58,59.68],[-69.68,59.34],[-69.34,59.3],[-69.53,58.87],[-69.78,58.96],[-70.15,58.76],[-69.79,58.69],[-68.7,58.9],[-68.38,58.74],[-68.23,58.48],[-68.36,58.16],[-69.04,57.9],[-68.41,58.05],[-68.02,58.49],[-67.89,58.3],[-68.06,58.14],[-67.76,58.4],[-67.68,57.99],[-67.57,58.21],[-66.72,58.49],[-66.36,58.79],[-66.0,58.43],[-66.04,58.82],[-65.38,59.06],[-65.7,59.21],[-65.41,59.31],[-65.48,59.47],[-65.04,59.39],[-65.41,59.54],[-65.43,59.78],[-65.03,59.77],[-65.17,59.91],[-64.82,60.33],[-64.5,60.27],[-64.42,60.17],[-64.77,60.01],[-64.28,60.06],[-64.23,59.74],[-64.06,59.82],[-63.75,59.51],[-63.95,59.38],[-63.42,59.19],[-63.97,59.05],[-63.25,59.07],[-63.28,58.87],[-63.05,58.88],[-62.87,58.67],[-63.54,58.33],[-62.59,58.47],[-62.81,58.2],[-63.26,58.01],[-62.49,58.15],[-61.96,57.91],[-61.97,57.61],[-62.5,57.49],[-61.92,57.42],[-61.98,57.25],[-61.33,57.01],[-61.37,56.68],[-62.5,56.8],[-61.74,56.53],[-61.94,56.42],[-61.43,56.36],[-61.71,56.23],[-61.36,56.22],[-61.3,56.05],[-61.45,56.0],[-60.34,55.78],[-60.41,55.65],[-60.19,55.48],[-60.62,55.06],[-59.76,55.31],[-59.44,55.18],[-59.84,54.81],[-59.26,55.2],[-59.0,55.15],[-58.78,54.84],[-57.96,54.88],[-57.4,54.59],[-58.44,54.23],[-58.63,54.05],[-59.82,53.83],[-60.14,53.6],[-60.4,53.65],[-60.1,53.49],[-60.33,53.27],[-58.65,53.98],[-57.93,54.1],[-58.31,54.2],[-57.42,54.16],[-57.13,53.79],[-57.52,53.61],[-57.33,53.47],[-56.52,53.77],[-55.97,53.47],[-55.8,53.21],[-55.8,52.64],[-56.32,52.54],[-55.75,52.47],[-56.01,52.39],[-55.67,52.19],[-56.98,51.46],[-58.51,51.3],[-60.08,50.25],[-61.72,50.1],[-62.72,50.3],[-66.5,50.21],[-66.94,49.99],[-67.37,49.35],[-68.28,49.2],[-69.67,48.2],[-71.02,48.46],[-69.78,48.1],[-69.84,48.0],[-82.0,48.0],[-82.0,34.0],[-77.99,34.0],[-78.01,33.91],[-78.84,33.72],[-79.19,33.24],[-79.23,33.4],[-79.28,33.14],[-79.93,32.81],[-79.94,32.67],[-80.63,32.51],[-80.47,32.42],[-80.58,32.29],[-80.8,32.45],[-80.69,32.22],[-81.11,31.88],[-81.46,31.13],[-81.52,30.8],[-81.25,29.79],[-80.52,28.49],[-80.46,27.9],[-80.61,28.52],[-80.69,28.34],[-80.84,28.76],[-80.75,28.38],[-80.05,26.81],[-80.13,25.83],[-80.48,25.23],[-81.11,25.14],[-81.14,25.31],[-80.94,25.26],[-81.36,25.83],[-81.72,25.98],[-81.96,26.49],[-81.83,26.69],[-82.04,26.55],[-82.01,26.96],[-82.29,26.87],[-82.71,27.5],[-82.4,27.84],[-82.64,27.98],[-82.66,27.72],[-82.84,27.85],[-82.65,28.89],[-84.04,30.1],[-85.32,29.68],[-85.68,30.12],[-85.6,30.29],[-85.76,30.17],[-86.45,30.4],[-86.12,30.41],[-86.26,30.49],[-87.2,30.34],[-86.99,30.43],[-87.0,30.57],[-87.28,30.34],[-88.01,30.23],[-87.79,30.29],[-88.01,30.69],[-88.14,30.37],[-88.91,30.42],[-89.59,30.17],[-90.13,30.37],[-90.33,30.28],[-90.41,30.14],[-90.18,30.03],[-89.74,30.17],[-89.82,30.01],[-89.63,29.9],[-89.4,30.05],[-89.35,29.82],[-89.72,29.62],[-89.02,29.2],[-89.16,29.02],[-89.38,28.98],[-89.44,29.19],[-90.16,29.54],[-90.05,29.43],[-90.14,29.14],[-90.5,29.3],[-90.75,29.13],[-91.29,29.29],[-91.15,29.32],[-91.25,29.56],[-91.51,29.56],[-91.89,29.84],[-92.26,29.56],[-93.18,29.78],[-93.83,29.73],[-93.84,29.98],[-93.89,29.69],[-94.76,29.38],[-94.53,29.55],[-94.78,29.55],[-94.74,29.75],[-95.02,29.7],[-94.89,29.37],[-95.85,28.64],[-96.23,28.49],[-96.01,28.63],[-96.64,28.71],[-96.42,28.46],[-96.77,28.42],[-96.84,28.19],[-97.16,28.14],[-97.07,27.99],[-97.43,27.84],[-97.29,27.67],[-97.44,27.33],[-97.77,27.46],[-97.49,27.24],[-97.44,26.49],[-97.14,26.03],[-97.67,24.39],[-97.86,22.62],[-97.76,22.11],[-97.31,21.56],[-97.41,21.27],[-97.38,21.57],[-97.75,22.03],[-97.19,20.72],[-95.78,18.81],[-95.92,18.82],[-95.18,18.7],[-94.46,18.17],[-92.44,18.68],[-91.97,18.72],[-91.91,18.53],[-91.53,18.46],[-91.28,18.62],[-91.44,18.89],[-90.74,19.35],[-90.69,19.73],[-90.49,19.95],[-90.35,21.01],[-89.82,21.27],[-88.47,21.57],[-87.25,21.45],[-87.19,21.55],[-87.37,21.57],[-87.03,21.59],[-86.82,21.42],[-86.82,21.01],[-87.69,19.64],[-87.42,19.58],[-87.66,19.35],[-87.5,19.29],[-87.85,18.27],[-88.06,18.52],[-88.03,18.84],[-88.35,18.36],[-88.09,18.23],[-88.31,16.63],[-88.89,15.89],[-88.6,15.76],[-88.59,15.95],[-88.13,15.7],[-87.7,15.91],[-86.91,15.76],[-86.36,15.78],[-85.99,16.02],[-85.48,15.9],[-84.97,15.99],[-84.26,15.82],[-83.77,15.41],[-83.97,15.52],[-84.1,15.4],[-83.76,15.22],[-83.5,15.22],[-83.65,15.37],[-83.37,15.24],[-83.16,14.99],[-83.41,14.83],[-83.19,14.34],[-83.49,13.74],[-83.51,12.41],[-83.59,12.71],[-83.83,11.86],[-83.65,11.64],[-83.87,11.3],[-83.35,10.32],[-82.37,9.43],[-82.08,8.93],[-81.78,8.96],[-81.89,9.14],[-81.55,8.83],[-81.06,8.81],[-79.58,9.6],[-79.11,9.54],[-77.83,9.07],[-76.79,7.93],[-76.92,8.57],[-76.28,8.99],[-76.03,9.37],[-75.64,9.45],[-75.54,10.21],[-75.71,10.14],[-75.25,10.78],[-74.84,11.11],[-74.33,11.0],[-74.52,10.86],[-74.4,10.77],[-74.14,11.32],[-73.31,11.3],[-71.6,12.43],[-71.26,12.34],[-71.14,12.05],[-71.41,11.76],[-71.96,11.57],[-71.59,10.66],[-72.11,9.82],[-71.62,9.05],[-71.24,9.16],[-71.05,9.71],[-71.49,10.53],[-71.47,10.96],[-70.1,11.52],[-69.8,11.47],[-69.82,11.67],[-70.19,11.62],[-70.29,11.89],[-70.0,12.18],[-69.63,11.48],[-68.83,11.43],[-68.4,11.16],[-68.14,10.49],[-66.25,10.63],[-65.85,10.26],[-65.13,10.07],[-63.73,10.5],[-64.3,10.64],[-61.88,10.74],[-62.91,10.53],[-62.69,10.29],[-62.74,10.06],[-62.55,10.2],[-62.32,9.78],[-62.08,9.98],[-61.74,9.63],[-61.77,9.81],[-61.59,9.89],[-60.79,9.36],[-61.02,9.15],[-61.25,8.6],[-61.62,8.6],[-61.3,8.41],[-60.17,8.62],[-58.81,7.74],[-58.48,7.33],[-58.67,6.39],[-58.41,6.85],[-57.98,6.79],[-57.23,6.18],[-57.18,5.53],[-56.97,5.99],[-55.9,5.7],[-55.83,5.96],[-54.36,5.91],[-54.05,5.81],[-54.16,5.36],[-53.85,5.78],[-52.9,5.43],[-52.29,4.94],[-52.32,4.77],[-52.22,4.86],[-52.06,4.72],[-52.0,4.35],[-51.83,4.64],[-51.65,4.06],[-51.55,4.31],[-51.22,4.09],[-50.71,2.13],[-50.46,1.83],[-49.96,1.66],[-49.9,1.16],[-50.76,0.22],[-51.28,-0.09],[-51.98,-1.37],[-52.66,-1.55],[-51.95,-1.59],[-50.89,-0.94],[-50.69,-1.76],[-50.4,-2.02],[-49.31,-1.73],[-49.64,-2.66],[-49.21,-1.92],[-48.71,-1.49],[-48.46,-1.61],[-48.35,-1.48],[-48.45,-1.15],[-48.12,-0.74],[-47.42,-0.77],[-47.4,-0.63],[-45.46,-1.36],[-45.33,-1.72],[-45.08,-1.47],[-44.78,-1.8],[-44.65,-1.75],[-44.54,-2.05],[-44.76,-2.27],[-44.66,-2.37],[-44.44,-2.17],[-44.38,-2.37],[-44.59,-2.57],[-44.72,-3.2],[-44.44,-2.94],[-44.23,-2.47],[-44.11,-2.49],[-44.19,-2.81],[-43.38,-2.38],[-41.48,-2.92],[-39.96,-2.86],[-38.48,-3.72],[-37.17,-4.91],[-35.48,-5.17],[-35.24,-5.57],[-34.83,-7.02],[-34.83,-7.97],[-35.34,-9.23],[-35.89,-9.69],[-36.4,-10.48],[-37.18,-11.07],[-37.36,-11.4],[-37.36,-11.25],[-37.69,-12.1],[-38.24,-12.84],[-38.5,-12.96],[-38.69,-12.62],[-38.85,-12.79],[-38.76,-12.91],[-39.03,-13.37],[-39.09,-13.59],[-39.05,-14.04],[-38.94,-14.03],[-39.06,-14.65],[-38.88,-15.86],[-39.2,-17.18],[-39.15,-17.7],[-39.65,-18.25],[-39.78,-19.57],[-40.95,-21.24],[-41.0,-22.0],[-41.71,-22.31],[-41.98,-22.58],[-42.04,-22.95],[-42.96,-22.97],[-43.15,-22.73],[-43.22,-22.99],[-43.9,-23.1],[-43.68,-23.01],[-43.87,-22.91],[-44.64,-23.06],[-44.57,-23.27],[-45.33,-23.6],[-45.46,-23.8],[-45.97,-23.8],[-46.87,-24.24],[-47.99,-25.04],[-47.93,-25.17],[-48.2,-25.42],[-48.4,-25.27],[-48.48,-25.44],[-48.73,-25.37],[-48.4,-25.6],[-48.67,-25.84],[-48.62,-26.18],[-48.75,-26.27],[-48.55,-27.2],[-48.8,-28.58],[-49.75,-29.36],[-50.92,-31.26],[-52.04,-32.11],[-52.06,-31.83],[-51.68,-31.77],[-51.27,-31.48],[-51.16,-31.12],[-50.98,-31.09],[-50.69,-30.7],[-50.72,-30.43],[-50.58,-30.44],[-50.56,-30.25],[-51.02,-30.37],[-51.3,-30.03],[-51.16,-30.36],[-51.28,-30.75],[-51.36,-30.67],[-51.51,-31.1],[-51.97,-31.38],[-52.19,-31.89],[-52.13,-32.17],[-52.65,-33.14],[-54.17,-34.67],[-54.9,-34.93],[-55.67,-34.78],[-56.19,-34.91],[-57.17,-34.45],[-57.83,-34.48],[-58.44,-33.72],[-58.36,-33.18],[-58.09,-32.97],[-58.2,-32.47],[-58.17,-32.96],[-58.42,-33.11],[-58.55,-33.66],[-58.39,-34.19],[-58.53,-34.3],[-58.28,-34.68],[-57.17,-35.36],[-57.38,-35.9],[-57.08,-36.3],[-56.72,-36.39],[-56.73,-36.96],[-57.55,-38.09],[-58.18,-38.44],[-61.11,-38.99],[-62.33,-38.8],[-62.3,-39.24],[-62.05,-39.37],[-62.18,-39.38],[-62.13,-39.83],[-62.4,-40.2],[-62.25,-40.67],[-62.4,-40.89],[-63.62,-41.16],[-64.87,-40.74],[-65.07,-40.81],[-65.15,-41.11],[-64.99,-42.1],[-64.42,-42.43],[-64.1,-42.4],[-64.06,-42.27],[-64.23,-42.22],[-63.8,-42.11],[-63.63,-42.28],[-63.62,-42.7],[-64.03,-42.88],[-64.49,-42.51],[-64.97,-42.67],[-65.03,-42.76],[-64.32,-42.97],[-65.25,-43.57],[-65.27,-44.28],[-65.65,-44.66],[-65.64,-45.01],[-66.19,-44.96],[-66.94,-45.26],[-67.6,-46.05],[-67.51,-46.44],[-66.78,-47.01],[-65.85,-47.16],[-65.78,-47.57],[-66.23,-47.83],[-65.81,-47.94],[-67.47,-48.95],[-67.91,-49.98],[-68.26,-50.1],[-68.67,-49.75],[-68.66,-49.94],[-68.98,-50.0],[-68.42,-50.16],[-68.94,-50.38],[-69.36,-51.03],[-69.2,-50.99],[-69.06,-51.55],[-69.47,-51.58],[-68.97,-51.68],[-68.39,-52.31],[-69.24,-52.21],[-69.62,-52.46],[-70.8,-52.77],[-71.0,-53.78],[-71.3,-53.88],[-72.17,-53.63],[-72.41,-53.35],[-71.94,-53.23],[-71.89,-53.52],[-71.79,-53.48],[-71.74,-53.23],[-71.29,-53.03],[-71.23,-52.81],[-72.28,-53.13],[-72.55,-53.46],[-73.05,-53.24],[-72.73,-52.76],[-71.51,-52.61],[-72.71,-52.54],[-73.12,-53.07],[-73.65,-52.84],[-73.24,-52.71],[-73.12,-52.49],[-73.59,-52.69],[-74.01,-52.64],[-74.3,-52.12],[-73.83,-52.23],[-73.68,-52.08],[-73.26,-52.16],[-72.8,-51.95],[-72.57,-52.2],[-72.71,-52.36],[-72.52,-52.26],[-72.54,-51.71],[-73.17,-51.45],[-72.6,-51.8],[-73.52,-52.04],[-73.75,-51.8],[-74.2,-51.68],[-73.93,-51.62],[-73.94,-51.27],[-74.81,-51.06],[-75.09,-50.68],[-74.69,-50.66],[-74.78,-50.47],[-74.64,-50.36],[-74.14,-50.82],[-73.81,-50.94],[-73.65,-50.49],[-73.98,-50.83],[-74.2,-50.61],[-74.19,-50.49],[-73.95,-50.51],[-74.63,-50.19],[-74.33,-49.97],[-73.96,-49.99],[-74.32,-49.78],[-74.29,-49.6],[-73.84,-49.61],[-74.09,-49.43],[-73.93,-49.02],[-74.22,-49.5],[-74.37,-49.4],[-74.34,-48.6],[-74.01,-48.48],[-74.47,-48.46],[-74.58,-48.0],[-73.39,-48.15],[-73.72,-47.66],[-73.94,-47.93],[-74.23,-47.97],[-74.65,-47.7],[-74.53,-47.57],[-74.13,-47.59],[-74.48,-47.43],[-74.16,-47.18],[-74.31,-46.79],[-74.51,-46.89],[-75.01,-46.74],[-74.98,-46.51],[-75.54,-46.7],[-75.43,-46.93],[-75.71,-46.71],[-74.92,-46.16],[-75.07,-45.87],[-74.16,-45.77],[-74.12,-45.5],[-73.96,-45.4],[-73.83,-45.45],[-74.02,-46.06],[-74.39,-46.22],[-73.97,-46.15],[-73.74,-45.81],[-73.95,-46.53],[-73.85,-46.57],[-73.59,-45.9],[-73.73,-45.48],[-73.27,-45.35],[-72.93,-45.45],[-73.44,-45.24],[-73.4,-45.1],[-72.68,-44.59],[-72.66,-44.44],[-73.27,-44.17],[-73.0,-43.63],[-73.08,-43.32],[-72.76,-43.04],[-72.85,-42.67],[-72.63,-42.51],[-72.77,-42.26],[-72.63,-42.2],[-72.41,-42.39],[-72.5,-41.98],[-72.82,-41.91],[-72.36,-41.65],[-72.32,-41.5],[-72.54,-41.69],[-72.95,-41.51],[-73.24,-41.78],[-73.62,-41.77],[-73.97,-41.12],[-73.67,-39.96],[-73.41,-39.79],[-73.23,-39.22],[-73.52,-38.51],[-73.46,-38.04],[-73.66,-37.34],[-73.6,-37.19],[-73.22,-37.17],[-72.62,-35.59],[-72.22,-35.1],[-72.0,-34.17],[-71.66,-33.65],[-71.74,-33.1],[-71.45,-32.66],[-71.71,-30.63],[-71.67,-30.33],[-71.4,-30.14],[-71.32,-29.65],[-71.52,-28.93],[-71.19,-28.38],[-70.65,-26.33],[-70.71,-25.78],[-70.45,-25.25],[-70.57,-24.64],[-70.39,-23.57],[-70.59,-23.26],[-70.33,-22.85],[-70.09,-21.49],[-70.36,-18.4],[-71.34,-17.68],[-71.53,-17.29],[-75.1,-15.41],[-75.93,-14.63],[-76.38,-13.86],[-76.22,-13.37],[-77.15,-12.06],[-77.22,-11.66],[-77.63,-11.29],[-78.76,-8.62],[-79.99,-6.77],[-81.14,-6.06],[-81.16,-5.88],[-80.93,-5.84],[-80.88,-5.64],[-81.34,-4.67],[-81.23,-4.23],[-80.8,-3.73],[-80.03,-3.23],[-79.73,-2.58],[-79.84,-2.07],[-79.93,-2.55],[-80.01,-2.35],[-80.28,-2.71],[-80.96,-2.19],[-80.76,-1.93],[-80.9,-1.08],[-80.55,-0.85],[-80.46,-0.59],[-80.28,-0.62],[-80.48,-0.37],[-80.05,0.16],[-80.09,0.78],[-78.9,1.21],[-78.86,1.46],[-79.03,1.62],[-78.79,1.85],[-78.58,1.77],[-78.59,2.36],[-77.81,2.72],[-77.08,3.91],[-77.26,3.89],[-77.28,4.06],[-77.36,3.94],[-77.41,4.25],[-77.52,4.21],[-77.29,4.72],[-77.53,5.54],[-77.25,5.78],[-77.47,6.18],[-77.37,6.58],[-78.42,8.06],[-78.14,8.39],[-77.76,8.13],[-78.1,8.5],[-78.22,8.4],[-78.4,8.51],[-78.41,8.36],[-78.51,8.63],[-78.96,8.93],[-79.44,9.01],[-79.69,8.85],[-79.75,8.6],[-80.46,8.21],[-80.01,7.5],[-80.85,7.22],[-81.06,7.9],[-81.27,7.63],[-81.5,7.72],[-81.73,8.14],[-82.68,8.32],[-82.88,8.07],[-83.29,8.66],[-83.47,8.71],[-83.29,8.41],[-83.6,8.48],[-83.73,8.61],[-83.61,8.8],[-83.74,9.15],[-84.58,9.57],[-84.71,9.9],[-85.24,10.24],[-84.89,9.82],[-85.08,9.6],[-85.62,9.9],[-85.85,10.29],[-85.66,10.64],[-85.91,10.9],[-85.75,11.09],[-87.67,12.9],[-87.59,13.04],[-87.34,12.95],[-87.49,13.35],[-87.81,13.4],[-88.02,13.17],[-88.69,13.28],[-88.51,13.18],[-90.48,13.9],[-91.38,13.99],[-92.26,14.57],[-93.92,16.05],[-94.37,16.28],[-94.0,16.02],[-94.66,16.2],[-94.62,16.35],[-94.79,16.29],[-94.9,16.42],[-95.02,16.28],[-94.8,16.21],[-96.51,15.65],[-97.75,15.97],[-98.76,16.53],[-99.69,16.72],[-100.85,17.2],[-101.92,17.96],[-103.44,18.33],[-103.91,18.83],[-104.94,19.31],[-105.48,19.98],[-105.67,20.39],[-105.26,20.58],[-105.51,20.81],[-105.24,21.12],[-105.21,21.49],[-105.65,21.99],[-105.79,22.63],[-106.94,23.88],[-107.76,24.47],[-107.53,24.36],[-107.51,24.49],[-107.95,24.61],[-108.28,25.08],[-108.05,25.07],[-108.79,25.54],[-109.03,25.48],[-108.89,25.73],[-109.2,25.59],[-109.38,25.73],[-109.43,26.03],[-109.12,26.25],[-109.28,26.53],[-109.75,26.7],[-109.94,27.08],[-110.48,27.32],[-110.62,27.65],[-110.53,27.86],[-111.12,27.97],[-112.16,29.02],[-112.22,29.27],[-113.06,30.65],[-113.05,31.18],[-114.93,31.9],[-114.55,30.02],[-112.87,28.42],[-112.73,27.83],[-112.33,27.52],[-111.86,26.68],[-111.7,26.58],[-111.8,26.88],[-111.57,26.71],[-111.29,25.79],[-110.69,24.87],[-110.66,24.34],[-110.37,24.1],[-110.26,24.34],[-109.42,23.48],[-109.5,23.16],[-110.01,22.89],[-110.36,23.6],[-112.07,24.84],[-112.07,25.57],[-112.38,26.21],[-113.02,26.58],[-113.16,26.95],[-113.6,26.72],[-114.99,27.74],[-115.04,27.84],[-114.3,27.87],[-114.3,27.78],[-114.07,27.68],[-114.27,27.93],[-114.05,28.43],[-114.94,29.35],[-115.67,29.76],[-116.06,30.8],[-116.66,31.56],[-116.62,31.85],[-117.06,32.34],[-117.47,33.3],[-118.08,33.72],[-118.41,33.74],[-118.51,34.02],[-119.14,34.11],[-119.61,34.42],[-120.64,34.58],[-120.66,35.12],[-121.88,36.33],[-121.81,36.85],[-122.39,37.21],[-122.5,37.54],[-122.45,37.8],[-122.07,37.48],[-122.31,38.01],[-121.53,38.06],[-122.39,38.14],[-122.52,37.83],[-123.0,37.99],[-122.91,38.2],[-123.7,38.91],[-123.83,39.78],[-124.36,40.37],[-124.07,41.46],[-124.54,42.81],[-124.15,43.69],[-123.93,45.58],[-123.99,46.22],[-123.22,46.15],[-124.07,46.28],[-124.04,46.61],[-123.95,46.43],[-123.89,46.66],[-124.11,46.86],[-123.84,46.96],[-124.14,46.95],[-124.38,47.66],[-124.66,47.97],[-124.71,48.38],[-123.98,48.17],[-122.78,48.14],[-122.66,47.88],[-123.05,47.55],[-123.14,47.36],[-122.92,47.41],[-123.06,47.45],[-122.53,47.92],[-122.68,47.61],[-122.58,47.29],[-122.77,47.22],[-122.83,47.34],[-123.03,47.14],[-122.63,47.14],[-122.35,47.37],[-122.4,47.78],[-122.24,48.01],[-122.49,48.13],[-122.41,48.29],[-122.66,48.45],[-122.5,48.51],[-122.55,48.76],[-123.2,49.15],[-123.23,49.26],[-122.95,49.29],[-122.88,49.4],[-123.28,49.34],[-123.19,49.68],[-123.53,49.4],[-123.95,49.53],[-123.99,49.74],[-123.82,49.59],[-123.58,49.68],[-123.87,49.74],[-123.78,50.09],[-123.88,50.17],[-124.14,49.79],[-124.7,49.96],[-125.06,50.42],[-124.86,50.64],[-124.86,50.87],[-125.06,50.51],[-125.48,50.5],[-125.54,50.65],[-125.64,50.47],[-126.09,50.5],[-126.45,50.59],[-125.9,50.7],[-126.51,50.68],[-126.37,50.84],[-126.52,50.87],[-126.52,51.06],[-127.06,50.87],[-127.71,51.15],[-127.42,51.61],[-126.69,51.7],[-127.34,51.71],[-127.67,51.48],[-127.85,51.67],[-127.8,52.19],[-127.44,52.36],[-127.24,52.4],[-126.71,52.06],[-127.19,52.46],[-126.95,52.72],[-127.01,52.84],[-127.07,52.65],[-127.83,52.25],[-128.1,51.79],[-128.36,52.16],[-128.04,52.32],[-127.94,52.55],[-128.27,52.36],[-128.05,52.91],[-128.37,52.83],[-128.52,53.14],[-129.17,53.53],[-128.85,53.7],[-128.91,53.56],[-127.93,53.27],[-128.68,53.55],[-128.76,53.75],[-128.53,53.86],[-128.96,53.84],[-129.56,53.25],[-130.34,53.72],[-130.04,54.13],[-129.63,54.23],[-130.08,54.18],[-130.43,54.42],[-129.56,55.46],[-129.8,55.56],[-130.05,55.06],[-129.99,55.36],[-130.09,55.69],[-130.03,55.89],[-130.15,55.65],[-130.04,55.3],[-130.2,54.95],[-130.54,54.75],[-130.85,54.81],[-131.05,55.16],[-130.75,55.32],[-131.13,55.96],[-131.03,56.09],[-131.78,55.88],[-131.95,55.55],[-132.12,55.57],[-132.21,55.75],[-131.84,56.16],[-131.55,56.21],[-132.18,56.42],[-132.82,57.06],[-133.47,57.17],[-133.65,57.64],[-133.12,57.57],[-133.54,57.83],[-133.19,57.88],[-133.72,57.84],[-134.03,58.07],[-133.88,58.52],[-134.21,58.23],[-134.66,58.38],[-135.13,58.84],[-135.36,59.42],[-135.5,59.2],[-135.09,58.25],[-135.9,58.4],[-136.04,58.82],[-135.83,58.9],[-136.02,58.87],[-136.15,59.05],[-136.23,58.77],[-136.99,59.03],[-137.06,58.87],[-136.61,58.81],[-136.06,58.45],[-136.61,58.24],[-137.54,58.58],[-138.51,59.17],[-139.8,59.55],[-139.51,59.7],[-139.51,59.95],[-139.33,59.88],[-139.29,59.61],[-139.22,59.82],[-138.99,59.84],[-139.43,60.01],[-140.42,59.71],[-141.41,59.9],[-141.29,60.0],[-141.41,60.12],[-141.67,59.97],[-142.95,60.1],[-144.15,60.02],[-144.19,60.15],[-144.9,60.34],[-144.69,60.67],[-145.25,60.38],[-145.9,60.48],[-145.67,60.65],[-146.57,60.73],[-146.39,60.81],[-146.64,60.9],[-146.6,61.05],[-146.28,61.11],[-147.99,60.95],[-147.75,61.22],[-148.34,61.06],[-148.21,61.03],[-148.34,60.85],[-148.56,60.83],[-148.26,60.68],[-148.64,60.49],[-147.96,60.48],[-148.43,59.99],[-149.4,60.11],[-149.6,59.77],[-149.71,59.92],[-150.2,59.57],[-150.61,59.56],[-150.93,59.25],[-151.95,59.27],[-151.05,59.77],[-151.45,59.65],[-151.85,59.78],[-151.4,60.27],[-151.32,60.74],[-150.44,61.02],[-149.08,60.88],[-150.05,61.17],[-149.33,61.5],[-149.63,61.49],[-149.98,61.28],[-150.61,61.3],[-151.59,60.98],[-152.54,60.27],[-153.03,60.3],[-152.66,60.0],[-153.21,59.84],[-153.02,59.79],[-153.09,59.71],[-153.65,59.65],[-154.18,59.16],[-153.42,58.96],[-153.44,58.75],[-154.29,58.3],[-154.25,58.16],[-155.01,58.02],[-156.44,57.36],[-156.4,57.2],[-156.63,57.01],[-158.41,56.44],[-158.55,56.31],[-158.28,56.2],[-158.48,56.08],[-158.59,56.18],[-159.66,55.63],[-159.77,55.84],[-161.18,55.39],[-161.46,55.38],[-161.41,55.54],[-161.2,55.54],[-161.52,55.62],[-162.07,55.14],[-162.39,55.05],[-162.63,55.25],[-162.67,55.0],[-163.12,55.06],[-163.34,54.84],[-163.28,55.12],[-161.7,55.91],[-161.22,56.02],[-160.9,55.99],[-161.01,55.89],[-160.8,55.75],[-160.71,55.87],[-160.29,55.81],[-160.54,56.01],[-160.3,56.31],[-158.92,56.88],[-158.68,56.79],[-158.66,57.04],[-158.32,57.3],[-157.85,57.53],[-157.46,57.51],[-157.7,57.68],[-157.61,58.05],[-157.19,58.19],[-157.49,58.25],[-157.52,58.42],[-156.97,58.74],[-156.81,59.13],[-157.14,58.88],[-158.19,58.61],[-158.5,58.85],[-158.43,59.0],[-158.08,58.98],[-158.42,59.09],[-158.81,58.97],[-158.79,58.44],[-158.95,58.4],[-159.67,58.91],[-159.92,58.82],[-160.36,59.05],[-161.36,58.67],[-162.14,58.64],[-161.72,58.79],[-161.79,59.02],[-161.64,59.11],[-161.98,59.15],[-161.83,59.59],[-162.42,60.28],[-161.95,60.68],[-162.68,60.27],[-162.53,60.2],[-162.57,59.99],[-163.91,59.81],[-165.03,60.5],[-165.35,60.54],[-164.81,60.89],[-164.32,60.77],[-164.37,60.59],[-164.0,60.77],[-163.73,60.59],[-163.42,60.76],[-163.91,60.85],[-163.59,60.9],[-165.11,60.93],[-164.87,61.11],[-165.34,61.2],[-165.27,61.27],[-165.57,61.1],[-165.86,61.34],[-165.85,61.54],[-166.09,61.51],[-166.17,61.65],[-165.81,61.7],[-166.08,61.8],[-165.61,61.87],[-165.71,62.1],[-165.19,62.47],[-164.76,62.5],[-164.84,62.58],[-164.59,62.71],[-164.79,62.62],[-164.8,62.92],[-164.38,63.03],[-164.53,63.13],[-164.41,63.22],[-163.94,63.25],[-163.62,63.13],[-163.74,63.02],[-163.29,63.05],[-162.28,63.53],[-161.51,63.47],[-160.93,63.66],[-160.78,63.82],[-160.99,64.25],[-161.49,64.43],[-160.93,64.58],[-160.89,64.8],[-161.13,64.93],[-161.76,64.82],[-162.71,64.38],[-163.2,64.65],[-163.3,64.61],[-163.05,64.52],[-163.14,64.42],[-163.71,64.59],[-164.98,64.45],[-166.14,64.58],[-166.48,64.73],[-166.42,64.93],[-166.93,65.16],[-166.16,65.29],[-167.4,65.42],[-168.09,65.66],[-166.4,66.14],[-165.63,66.13],[-165.81,66.29],[-164.46,66.59],[-163.73,66.62],[-163.64,66.57],[-163.89,66.58],[-163.78,66.53],[-164.03,66.22],[-163.7,66.08],[-161.93,66.04],[-161.46,66.28],[-161.03,66.19],[-161.12,66.33],[-161.83,66.37],[-162.61,66.89],[-162.36,66.95],[-161.59,66.46],[-160.23,66.42],[-160.36,66.61],[-161.4,66.55],[-161.86,66.7],[-161.62,66.98],[-161.72,67.02],[-163.53,67.1],[-164.13,67.61],[-166.79,68.36],[-166.38,68.43],[-166.21,68.89],[-164.3,68.94],[-163.54,69.17],[-163.16,69.39],[-162.95,69.76],[-161.88,70.33],[-161.76,70.26],[-162.07,70.16],[-160.12,70.59],[-159.96,70.57],[-160.1,70.33],[-159.87,70.28],[-159.81,70.5],[-159.39,70.52],[-160.08,70.63],[-159.68,70.79],[-157.91,70.86],[-156.47,71.41],[-156.57,71.34],[-155.58,71.12],[-156.15,70.93],[-155.97,70.84],[-155.17,71.1],[-154.2,70.8],[-153.23,70.93],[-152.3,70.85],[-152.47,70.65],[-151.77,70.56],[-151.94,70.45],[-149.27,70.5],[-147.71,70.22],[-144.62,69.98],[-143.22,70.12],[-141.41,69.65],[-139.18,69.52],[-137.87,69.09],[-135.26,68.68],[-135.89,68.93],[-135.58,69.03],[-135.91,69.11],[-135.14,69.47],[-134.46,69.48],[-134.41,69.68],[-133.88,69.51],[-134.17,69.25],[-130.67,70.13],[-129.54,70.11],[-130.83,69.65],[-131.94,69.53],[-133.42,68.84],[-132.71,68.81],[-132.53,68.88],[-132.74,68.92],[-132.72,69.08],[-131.79,69.43],[-131.06,69.45],[-130.97,69.21],[-130.12,69.72],[-128.9,69.97],[-129.16,69.8],[-128.85,69.75],[-127.68,70.26],[-128.17,70.42],[-127.99,70.57],[-127.23,70.3],[-126.61,69.73],[-125.73,69.38],[-125.17,69.43],[-125.35,69.66],[-124.77,69.99],[-124.99,70.03],[-124.56,70.15],[-124.41,69.77],[-124.12,69.69],[-124.48,69.43],[-124.34,69.36],[-123.53,69.39],[-123.03,69.81],[-121.74,69.8],[-120.14,69.38],[-117.23,68.91],[-115.44,68.94],[-114.62,68.75],[-113.96,68.4],[-114.1,68.27],[-114.77,68.27],[-115.43,67.9],[-115.13,67.82],[-112.5,67.68],[-110.07,67.99],[-109.63,67.73],[-109.04,67.69],[-108.85,67.42],[-108.61,67.6],[-107.99,67.26],[-107.99,67.1],[-108.5,67.09],[-107.26,66.4],[-107.71,66.74],[-107.75,66.96],[-107.16,66.88],[-107.96,67.82],[-107.76,67.91],[-107.8,68.04],[-106.42,68.2],[-105.75,68.59],[-106.46,68.52],[-106.61,68.36],[-107.62,68.33],[-107.73,68.17],[-108.72,68.3],[-108.31,68.61],[-106.16,68.92],[-105.69,68.83],[-105.38,68.41],[-104.49,68.06],[-103.47,68.12],[-102.32,67.74],[-98.41,67.81],[-98.7,67.97],[-98.63,68.07],[-97.45,67.62],[-97.14,67.8],[-97.55,67.96],[-98.19,67.92],[-98.65,68.36],[-97.79,68.39],[-97.94,68.51],[-97.83,68.53],[-97.34,68.48],[-96.98,68.26],[-96.43,68.31],[-96.72,68.04],[-95.97,68.25],[-96.37,67.51],[-96.14,67.27],[-95.72,67.32],[-95.78,67.18],[-95.42,67.16],[-95.42,67.01],[-96.42,67.05],[-95.79,66.62],[-96.04,66.94],[-95.4,66.95],[-95.26,67.26],[-95.65,67.74],[-95.46,68.02],[-94.74,68.07],[-93.45,68.62],[-93.64,68.63],[-93.85,69.0],[-94.06,68.78],[-94.6,68.8],[-94.08,69.12],[-94.26,69.15],[-94.25,69.31],[-93.62,69.42],[-93.75,69.23],[-93.43,69.38],[-93.65,69.52],[-94.27,69.46],[-94.63,69.65],[-96.05,69.83],[-96.49,70.12],[-96.55,70.33],[-96.23,70.54],[-95.88,70.55],[-95.99,70.62],[-95.89,70.69],[-96.36,70.68],[-96.55,70.81],[-96.52,71.13],[-96.06,71.41],[-95.56,71.34],[-95.41,71.49],[-95.87,71.57],[-94.73,71.98],[-94.31,71.76],[-93.81,71.77]],[[143.76,-14.35],[143.96,-14.46],[144.47,-14.23],[145.29,-14.94],[145.43,-16.41],[145.91,-16.91],[146.13,-17.64],[146.03,-18.27],[146.33,-18.55],[146.38,-18.98],[147.14,-19.39],[147.42,-19.38],[147.74,-19.77],[148.76,-20.29],[148.88,-20.48],[148.68,-20.58],[149.45,-21.58],[149.7,-22.44],[149.97,-22.55],[150.02,-22.17],[150.54,-22.56],[150.62,-22.37],[150.84,-23.46],[151.15,-23.78],[151.83,-24.12],[152.91,-25.43],[152.92,-25.69],[153.16,-25.96],[153.12,-27.19],[153.62,-28.67],[153.03,-30.56],[152.94,-31.43],[152.47,-32.44],[151.81,-32.9],[151.29,-33.58],[151.28,-33.93],[150.87,-34.5],[150.8,-35.01],[150.2,-35.83],[149.93,-37.53],[149.48,-37.77],[147.88,-37.93],[146.86,-38.66],[146.22,-38.73],[146.34,-38.89],[146.47,-38.84],[146.4,-39.15],[146.16,-38.87],[145.94,-38.9],[145.79,-38.67],[145.4,-38.54],[145.54,-38.39],[145.48,-38.24],[145.29,-38.24],[144.96,-38.5],[144.72,-38.34],[144.91,-38.34],[145.12,-38.09],[144.89,-37.9],[144.4,-38.14],[144.67,-38.21],[143.54,-38.82],[142.46,-38.39],[141.42,-38.36],[140.39,-37.9],[139.78,-37.25],[139.86,-36.66],[139.73,-36.37],[138.97,-35.58],[139.29,-35.61],[139.28,-35.38],[138.52,-35.64],[138.18,-35.61],[138.51,-35.02],[138.09,-34.17],[137.69,-35.14],[136.88,-35.24],[137.01,-34.92],[137.39,-34.91],[137.49,-34.16],[137.93,-33.58],[137.85,-33.2],[137.99,-33.09],[137.78,-32.58],[137.79,-32.82],[137.24,-33.63],[136.43,-34.03],[135.89,-34.66],[135.97,-34.98],[135.65,-34.94],[135.12,-34.59],[135.45,-34.58],[135.22,-33.96],[134.72,-33.26],[134.3,-33.17],[134.1,-32.75],[134.23,-32.55],[133.67,-32.21],[132.76,-31.96],[132.21,-32.01],[131.14,-31.5],[128.95,-31.7],[127.32,-32.26],[125.92,-32.3],[124.24,-33.02],[123.51,-33.92],[122.15,-33.99],[121.41,-33.83],[119.85,-33.97],[119.45,-34.37],[118.9,-34.48],[117.86,-35.05],[116.52,-34.99],[115.01,-34.26],[114.99,-33.52],[115.36,-33.64],[115.68,-33.19],[115.7,-31.69],[115.08,-30.56],[114.86,-29.14],[114.17,-28.08],[114.03,-27.35],[113.18,-26.18],[113.32,-26.24],[113.36,-26.08],[113.58,-26.56],[113.84,-26.5],[113.45,-25.6],[113.71,-25.83],[113.72,-26.13],[113.85,-26.01],[113.99,-26.32],[114.22,-26.29],[114.21,-25.85],[113.42,-24.44],[113.49,-23.87],[113.76,-23.42],[113.68,-22.64],[114.02,-21.88],[114.12,-21.83],[114.14,-22.48],[114.71,-21.82],[116.71,-20.65],[117.41,-20.72],[118.75,-20.26],[119.1,-20.0],[119.59,-20.04],[121.0,-19.6],[121.34,-19.32],[121.83,-18.48],[122.35,-18.11],[122.15,-17.55],[122.26,-17.14],[122.97,-16.44],[123.56,-17.52],[123.59,-17.03],[123.83,-17.12],[123.87,-16.92],[123.49,-16.49],[123.61,-16.22],[123.86,-16.38],[124.04,-16.26],[124.77,-16.4],[124.4,-16.3],[124.65,-15.87],[124.5,-15.97],[124.38,-15.76],[124.44,-15.49],[124.56,-15.5],[124.69,-15.27],[125.06,-15.44],[124.84,-15.16],[125.04,-15.0],[125.36,-15.12],[125.18,-14.71],[125.58,-14.48],[125.63,-14.26],[125.66,-14.53],[125.82,-14.47],[125.89,-14.62],[126.02,-14.49],[126.05,-13.98],[126.26,-14.16],[126.4,-14.02],[126.57,-14.16],[126.9,-13.74],[127.46,-14.03],[128.2,-14.75],[128.07,-15.33],[128.25,-15.3],[128.18,-15.04],[128.58,-14.77],[129.06,-14.88],[129.22,-15.16],[129.27,-14.87],[129.63,-15.14],[129.64,-14.85],[129.85,-14.83],[129.38,-14.39],[129.84,-13.57],[130.26,-13.3],[130.17,-12.96],[130.62,-12.65],[130.62,-12.43],[130.87,-12.56],[130.87,-12.37],[131.29,-12.07],[131.44,-12.28],[132.25,-12.19],[132.41,-12.3],[132.71,-12.12],[132.67,-11.65],[131.82,-11.3],[131.96,-11.18],[132.16,-11.31],[132.33,-11.22],[132.68,-11.51],[132.96,-11.41],[133.19,-11.71],[134.42,-12.05],[134.73,-11.98],[135.03,-12.19],[135.92,-11.83],[135.7,-12.21],[136.01,-12.19],[136.08,-12.42],[136.26,-12.43],[136.25,-12.17],[136.44,-11.95],[136.9,-12.24],[136.95,-12.35],[136.54,-12.78],[136.46,-13.23],[136.29,-13.14],[135.93,-13.3],[135.95,-13.93],[135.41,-14.76],[135.45,-14.92],[136.29,-15.57],[136.7,-15.69],[136.78,-15.89],[137.7,-16.23],[138.25,-16.72],[139.01,-16.9],[139.25,-17.33],[140.04,-17.7],[140.83,-17.41],[141.29,-16.46],[141.63,-15.06],[141.47,-13.8],[141.61,-12.94],[141.93,-12.74],[141.69,-12.35],[141.87,-11.98],[141.96,-12.05],[142.17,-10.95],[142.46,-10.71],[142.78,-11.12],[142.87,-11.82],[143.18,-11.95],[143.11,-12.3],[143.4,-12.64]],[[-31.99,83.09],[-32.03,82.98],[-25.12,83.16],[-24.47,82.88],[-21.52,82.6],[-23.12,82.32],[-29.89,82.05],[-29.54,81.94],[-25.15,82.0],[-24.29,81.7],[-23.5,81.77],[-22.94,82.03],[-21.34,82.07],[-21.13,81.93],[-21.15,81.7],[-21.5,81.44],[-23.07,80.93],[-23.12,80.78],[-19.63,81.64],[-17.46,81.4],[-16.12,81.78],[-14.24,81.81],[-11.43,81.48],[-13.13,81.09],[-14.45,80.99],[-14.23,80.87],[-14.5,80.76],[-16.76,80.57],[-15.94,80.43],[-16.49,80.25],[-19.43,80.26],[-20.15,80.01],[-20.07,79.77],[-19.35,79.73],[-19.41,79.35],[-18.99,79.18],[-21.13,78.66],[-20.96,78.56],[-21.73,77.71],[-20.86,77.91],[-19.49,77.72],[-19.3,77.59],[-20.68,77.62],[-20.23,77.37],[-18.44,77.26],[-18.29,77.13],[-18.34,76.92],[-18.61,76.76],[-20.49,76.92],[-21.61,76.69],[-22.33,76.79],[-22.61,76.68],[-21.88,76.57],[-21.49,76.27],[-19.86,76.12],[-19.96,76.0],[-19.51,75.76],[-19.4,75.49],[-19.53,75.18],[-20.48,75.31],[-21.65,75.02],[-22.23,75.12],[-21.7,74.96],[-20.99,75.07],[-20.8,74.81],[-21.04,74.65],[-20.86,74.64],[-20.42,74.98],[-19.98,74.98],[-19.29,74.55],[-19.27,74.34],[-21.13,74.11],[-21.95,74.24],[-21.76,74.48],[-21.98,74.57],[-21.97,74.39],[-22.33,74.29],[-22.2,74.21],[-22.34,74.06],[-22.13,73.99],[-20.37,73.85],[-20.64,73.46],[-22.35,73.27],[-23.23,73.4],[-24.16,73.76],[-24.68,73.6],[-25.52,73.85],[-24.78,73.54],[-26.06,73.25],[-27.27,73.44],[-26.54,73.25],[-27.56,73.14],[-27.35,73.07],[-24.13,73.41],[-22.04,72.92],[-22.07,72.4],[-22.28,72.34],[-22.29,72.12],[-24.07,72.5],[-24.63,73.04],[-26.66,72.72],[-24.81,72.9],[-24.7,72.51],[-25.2,72.39],[-24.57,72.42],[-21.96,71.74],[-22.5,71.5],[-22.48,71.38],[-22.42,71.25],[-22.3,71.43],[-21.75,71.48],[-21.52,70.53],[-22.38,70.46],[-22.44,70.86],[-22.69,70.44],[-23.33,70.45],[-23.97,70.65],[-24.56,71.22],[-25.89,71.57],[-27.09,71.63],[-25.84,71.48],[-25.67,71.27],[-26.72,70.95],[-28.4,70.99],[-27.98,70.84],[-28.15,70.66],[-29.07,70.44],[-26.51,70.4],[-27.63,70.03],[-27.38,69.99],[-27.03,70.2],[-25.53,70.35],[-22.21,70.11],[-23.05,69.79],[-23.87,69.74],[-23.74,69.59],[-24.3,69.59],[-24.3,69.44],[-25.19,69.26],[-25.09,69.17],[-26.48,68.68],[-30.2,68.2],[-30.72,68.25],[-30.61,68.12],[-30.98,68.06],[-32.33,68.44],[-32.18,68.26],[-32.37,68.21],[-32.16,67.99],[-33.11,67.66],[-34.1,66.73],[-34.63,66.43],[-35.19,66.25],[-35.87,66.44],[-35.63,66.14],[-36.38,65.83],[-36.53,66.01],[-36.67,65.79],[-37.06,65.87],[-37.75,65.59],[-38.0,65.71],[-37.28,66.3],[-38.16,66.39],[-37.75,66.26],[-38.14,65.9],[-38.52,66.01],[-38.2,65.71],[-40.17,65.56],[-39.58,65.34],[-40.25,65.05],[-41.09,65.04],[-40.97,64.87],[-40.66,64.92],[-40.18,64.48],[-40.78,64.22],[-41.58,64.3],[-40.62,64.13],[-40.55,63.73],[-41.05,63.51],[-41.39,63.06],[-42.17,63.21],[-41.63,62.97],[-41.91,62.74],[-42.94,62.72],[-42.15,62.57],[-42.32,62.15],[-42.11,61.86],[-42.59,61.72],[-42.32,61.68],[-42.72,60.77],[-43.04,60.52],[-43.92,60.6],[-43.21,60.39],[-43.12,60.06],[-43.32,59.93],[-43.96,60.03],[-43.66,59.86],[-43.91,59.82],[-44.41,59.92],[-44.22,60.27],[-44.61,60.02],[-45.38,60.2],[-45.37,60.37],[-44.97,60.46],[-44.76,60.66],[-45.38,60.44],[-46.05,60.62],[-46.14,60.78],[-45.87,61.22],[-46.87,60.82],[-48.18,60.77],[-47.77,61.0],[-48.39,61.0],[-48.43,61.19],[-48.92,61.28],[-49.05,61.52],[-49.29,61.59],[-49.19,61.69],[-49.38,61.89],[-48.83,62.08],[-49.62,62.0],[-49.55,62.23],[-50.32,62.47],[-50.3,62.72],[-49.79,63.04],[-50.39,62.82],[-51.47,63.64],[-51.55,64.01],[-50.26,64.21],[-50.49,64.21],[-50.44,64.31],[-51.54,64.1],[-51.71,64.21],[-51.23,64.56],[-50.68,64.68],[-50.36,64.68],[-50.01,64.45],[-50.12,64.7],[-50.52,64.77],[-50.96,65.2],[-50.72,64.8],[-51.22,64.63],[-51.14,64.79],[-51.26,64.76],[-51.92,64.22],[-52.26,65.15],[-52.54,65.33],[-51.09,65.78],[-52.55,65.46],[-53.2,65.59],[-53.11,65.98],[-53.39,66.05],[-51.23,66.88],[-53.04,66.2],[-53.61,66.15],[-53.63,66.41],[-53.42,66.65],[-52.39,66.88],[-53.69,66.99],[-53.88,67.14],[-53.8,67.42],[-52.51,67.76],[-50.61,67.53],[-51.17,67.69],[-50.97,67.81],[-52.34,67.84],[-53.74,67.55],[-53.15,68.21],[-51.6,68.05],[-51.17,68.39],[-52.2,68.22],[-53.38,68.3],[-53.04,68.61],[-52.6,68.71],[-51.62,68.53],[-51.13,68.6],[-50.8,68.79],[-51.25,68.74],[-51.08,69.13],[-50.3,69.17],[-51.08,69.21],[-50.8,69.66],[-50.35,69.8],[-50.5,69.94],[-50.32,70.03],[-52.25,70.06],[-54.01,70.42],[-54.53,70.7],[-54.17,70.82],[-52.8,70.75],[-50.68,70.4],[-51.32,70.59],[-51.26,70.85],[-51.77,71.01],[-51.02,71.0],[-53.01,71.18],[-53.12,71.31],[-51.78,71.68],[-53.44,71.58],[-53.14,71.81],[-53.33,71.79],[-53.81,72.29],[-53.65,72.36],[-53.93,72.32],[-53.46,71.89],[-54.02,71.66],[-53.96,71.46],[-54.69,71.37],[-55.59,71.55],[-55.67,71.69],[-55.32,72.11],[-54.84,72.36],[-55.58,72.18],[-55.64,72.3],[-55.3,72.35],[-55.6,72.45],[-54.92,72.57],[-54.74,72.87],[-55.67,73.01],[-55.29,73.33],[-56.1,73.56],[-55.84,73.76],[-56.23,74.13],[-57.23,74.13],[-56.71,74.22],[-56.72,74.43],[-56.26,74.53],[-58.57,75.35],[-58.25,75.51],[-58.52,75.69],[-63.29,76.35],[-65.37,76.13],[-67.08,76.19],[-66.67,75.98],[-66.83,75.97],[-68.32,76.09],[-69.48,76.4],[-68.11,76.65],[-69.89,76.83],[-69.69,76.99],[-70.61,76.82],[-71.15,77.07],[-68.14,77.38],[-66.39,77.28],[-66.45,77.39],[-66.27,77.52],[-66.82,77.69],[-69.35,77.47],[-70.56,77.72],[-70.11,77.84],[-71.27,77.81],[-72.82,78.19],[-72.47,78.48],[-71.65,78.62],[-68.99,78.86],[-68.38,79.04],[-65.83,79.17],[-65.29,79.44],[-64.79,80.0],[-64.18,80.1],[-66.84,80.08],[-67.19,80.28],[-64.52,81.0],[-63.72,81.06],[-63.06,80.89],[-63.24,81.08],[-62.99,81.21],[-61.44,81.13],[-61.1,81.4],[-61.2,81.75],[-60.43,81.92],[-59.28,81.88],[-56.62,81.36],[-59.27,81.98],[-54.55,82.35],[-53.67,82.16],[-53.56,81.65],[-53.04,81.87],[-52.93,82.04],[-53.1,82.12],[-53.02,82.32],[-50.89,81.9],[-49.54,81.92],[-50.71,82.24],[-50.99,82.46],[-50.04,82.47],[-44.73,81.78],[-44.53,81.85],[-44.64,82.1],[-44.24,82.37],[-44.33,82.47],[-45.56,82.75],[-41.37,82.75],[-46.48,82.95],[-43.01,83.26],[-41.3,83.1],[-40.36,83.33],[-38.16,83.0],[-37.93,83.16],[-38.75,83.37],[-32.98,83.6],[-29.95,83.56],[-25.8,83.26]],[[-84.82,71.03],[-84.7,71.63],[-85.34,71.7],[-85.91,71.99],[-85.32,72.23],[-84.28,72.06],[-84.84,72.31],[-84.62,72.38],[-85.39,72.44],[-85.64,72.77],[-85.26,72.95],[-84.26,72.8],[-85.45,73.11],[-84.42,73.46],[-83.78,73.42],[-83.9,73.53],[-83.41,73.63],[-81.61,73.7],[-81.15,73.31],[-80.6,73.12],[-80.59,72.93],[-80.28,72.77],[-81.23,72.31],[-80.61,72.45],[-80.94,72.21],[-80.69,72.1],[-80.92,72.07],[-80.93,71.91],[-80.18,72.21],[-79.88,72.18],[-80.11,72.33],[-79.83,72.45],[-79.0,72.27],[-79.01,72.04],[-78.59,71.88],[-78.86,72.1],[-78.7,72.35],[-77.52,72.18],[-78.29,72.36],[-78.48,72.47],[-78.42,72.57],[-76.89,72.72],[-75.7,72.57],[-75.07,72.32],[-75.92,71.72],[-75.15,72.06],[-74.27,72.04],[-74.32,71.84],[-75.2,71.71],[-74.7,71.68],[-75.0,71.22],[-74.49,71.65],[-73.87,71.77],[-73.71,71.72],[-74.2,71.4],[-73.71,71.59],[-73.18,71.28],[-73.28,71.54],[-72.9,71.68],[-71.64,71.52],[-71.19,71.28],[-72.63,70.83],[-71.74,71.05],[-70.67,71.05],[-70.76,70.79],[-71.89,70.43],[-71.28,70.5],[-71.43,70.13],[-70.98,70.58],[-70.08,70.83],[-68.5,70.61],[-68.36,70.52],[-68.48,70.41],[-70.06,70.04],[-68.78,70.2],[-69.01,69.98],[-68.74,69.94],[-68.23,70.11],[-68.33,70.18],[-68.12,70.31],[-67.86,70.28],[-67.36,70.03],[-67.19,69.76],[-68.02,69.77],[-69.25,69.51],[-67.36,69.47],[-66.68,69.26],[-66.8,69.15],[-67.94,69.25],[-69.04,69.1],[-68.42,69.17],[-67.75,69.04],[-67.88,68.78],[-69.32,68.86],[-68.21,68.7],[-67.94,68.52],[-66.71,68.45],[-67.03,68.33],[-66.83,68.22],[-66.92,68.07],[-66.66,68.03],[-66.63,68.21],[-66.21,68.28],[-66.53,67.85],[-65.94,68.07],[-65.86,67.92],[-65.51,67.97],[-65.4,67.67],[-65.42,67.88],[-64.98,68.04],[-64.84,67.99],[-65.02,67.79],[-64.64,67.84],[-63.85,67.57],[-64.08,67.5],[-64.01,67.35],[-64.7,67.35],[-64.59,67.32],[-63.84,67.26],[-63.59,67.38],[-63.04,67.24],[-63.7,66.82],[-62.38,66.91],[-62.12,67.05],[-61.3,66.65],[-62.12,66.64],[-61.58,66.41],[-61.86,66.31],[-62.55,66.41],[-62.41,66.32],[-62.53,66.23],[-61.99,66.04],[-62.62,66.02],[-62.38,65.83],[-62.66,65.64],[-63.17,65.66],[-63.46,65.85],[-63.42,65.71],[-63.65,65.66],[-63.34,65.62],[-63.36,65.23],[-63.61,64.93],[-64.35,65.17],[-64.27,65.4],[-64.56,65.12],[-65.4,65.76],[-64.45,66.32],[-65.0,66.08],[-65.83,66.0],[-65.66,66.2],[-66.06,66.13],[-66.99,66.63],[-67.31,66.57],[-67.23,66.31],[-67.88,66.47],[-67.18,66.03],[-67.35,65.93],[-68.46,66.25],[-68.75,66.2],[-68.22,66.08],[-68.19,65.87],[-67.87,65.77],[-67.94,65.56],[-67.57,65.64],[-67.12,65.44],[-67.34,65.35],[-66.83,65.07],[-66.7,64.82],[-66.64,65.0],[-66.22,64.85],[-66.21,64.72],[-65.94,64.89],[-65.43,64.73],[-65.27,64.63],[-65.53,64.5],[-65.07,64.44],[-65.58,64.29],[-65.17,64.03],[-64.68,64.03],[-64.8,63.92],[-64.41,63.71],[-64.56,63.68],[-64.51,63.26],[-64.66,63.25],[-65.19,63.76],[-65.07,63.26],[-64.67,62.92],[-65.16,62.93],[-65.11,62.63],[-66.22,63.11],[-66.23,62.99],[-66.41,63.03],[-66.65,63.26],[-66.7,63.07],[-67.89,63.73],[-67.72,63.42],[-68.86,63.75],[-68.14,63.17],[-67.68,63.09],[-67.74,63.01],[-65.98,62.21],[-66.13,62.1],[-66.06,61.91],[-66.26,61.87],[-68.54,62.26],[-69.13,62.42],[-69.6,62.77],[-70.24,62.76],[-71.11,63.0],[-70.95,63.12],[-71.5,63.13],[-71.99,63.42],[-71.38,63.58],[-72.29,63.73],[-72.17,63.89],[-72.5,63.82],[-73.45,64.4],[-73.27,64.58],[-73.91,64.58],[-74.06,64.42],[-74.13,64.61],[-74.68,64.83],[-74.92,64.77],[-74.69,64.5],[-75.72,64.52],[-75.77,64.39],[-76.86,64.24],[-77.79,64.37],[-78.17,64.62],[-78.06,64.98],[-77.36,65.2],[-77.46,65.36],[-77.33,65.45],[-75.83,65.23],[-75.52,65.06],[-75.59,64.91],[-75.45,64.84],[-75.36,65.01],[-75.8,65.3],[-73.55,65.49],[-73.75,65.77],[-74.42,66.17],[-73.03,66.73],[-72.79,67.03],[-72.22,67.25],[-73.28,68.36],[-73.82,68.36],[-73.85,68.7],[-74.12,68.7],[-73.99,68.55],[-74.42,68.58],[-74.91,68.82],[-74.74,68.91],[-74.95,68.96],[-74.72,69.05],[-74.85,69.07],[-76.59,68.7],[-76.56,69.01],[-75.95,69.03],[-75.65,69.21],[-76.52,69.52],[-76.23,69.66],[-77.09,69.64],[-76.86,69.78],[-77.59,69.85],[-77.77,70.24],[-78.28,70.23],[-79.07,70.6],[-79.41,70.4],[-78.81,70.18],[-78.82,70.01],[-79.09,69.93],[-81.65,70.09],[-81.02,69.9],[-80.92,69.73],[-81.56,69.94],[-82.29,69.84],[-83.15,70.01],[-85.78,70.04],[-86.32,70.15],[-86.5,70.35],[-86.4,70.47],[-87.9,70.25],[-88.85,70.52],[-89.46,71.06],[-87.14,71.01],[-89.69,71.42],[-90.03,71.95],[-89.66,72.16],[-89.86,72.25],[-89.82,72.47],[-89.36,72.8],[-89.23,73.11],[-88.71,73.4],[-87.47,73.76],[-85.11,73.81],[-84.95,73.72],[-86.0,73.31],[-86.67,72.76],[-86.32,72.46],[-86.22,71.9],[-85.02,71.35],[-86.59,71.01],[-85.64,71.15]],[[-68.47,82.65],[-64.9,82.9],[-63.5,82.79],[-63.64,82.71],[-63.09,82.57],[-63.25,82.45],[-61.7,82.49],[-61.21,82.34],[-62.18,82.04],[-68.69,81.29],[-64.78,81.49],[-69.55,80.38],[-70.71,80.54],[-70.26,80.23],[-72.06,80.12],[-70.56,80.07],[-71.36,79.91],[-71.11,79.85],[-71.39,79.76],[-72.44,79.69],[-74.39,79.87],[-74.66,79.84],[-73.47,79.76],[-73.2,79.6],[-75.5,79.41],[-76.9,79.51],[-75.6,79.24],[-74.48,79.23],[-74.53,79.05],[-78.58,79.08],[-77.88,78.94],[-76.26,79.01],[-74.43,78.72],[-74.88,78.54],[-76.42,78.51],[-75.19,78.33],[-75.97,77.99],[-78.01,77.95],[-78.08,77.52],[-78.49,77.37],[-80.57,77.31],[-81.66,77.53],[-81.28,77.37],[-82.06,77.3],[-79.5,77.2],[-79.22,76.94],[-78.29,76.98],[-78.0,76.85],[-78.28,76.57],[-80.69,76.18],[-81.0,76.21],[-80.83,76.37],[-80.97,76.47],[-82.53,76.72],[-82.23,76.47],[-83.89,76.45],[-84.22,76.68],[-84.28,76.36],[-85.34,76.31],[-86.45,76.58],[-86.68,76.38],[-87.49,76.59],[-87.5,76.39],[-88.4,76.41],[-88.5,76.77],[-88.55,76.42],[-89.57,76.49],[-89.5,76.83],[-88.56,77.07],[-86.81,77.18],[-87.68,77.44],[-88.09,77.72],[-88.02,77.78],[-86.76,77.86],[-85.59,77.46],[-84.49,77.37],[-83.61,77.44],[-82.6,77.99],[-83.78,77.53],[-84.86,77.5],[-85.29,77.56],[-85.29,77.76],[-85.55,77.93],[-84.22,78.18],[-84.91,78.24],[-84.78,78.53],[-85.59,78.11],[-86.22,78.08],[-85.92,78.34],[-86.91,78.13],[-87.55,78.18],[-87.49,78.42],[-86.81,78.77],[-85.0,78.91],[-83.27,78.77],[-81.75,78.98],[-84.41,79.0],[-84.57,79.07],[-83.58,79.05],[-85.27,79.66],[-86.42,79.85],[-86.61,80.12],[-86.5,80.26],[-83.72,80.23],[-81.69,79.69],[-80.48,79.61],[-80.12,79.67],[-81.01,79.69],[-82.99,80.32],[-76.86,80.86],[-78.72,80.95],[-78.29,81.17],[-76.89,81.43],[-79.2,81.12],[-79.76,80.84],[-81.01,80.65],[-82.88,80.58],[-82.22,80.77],[-85.15,80.52],[-86.62,80.63],[-85.25,80.99],[-83.29,81.15],[-85.78,81.04],[-87.71,80.66],[-89.26,80.91],[-86.48,81.04],[-84.94,81.29],[-89.62,81.03],[-89.98,81.12],[-89.21,81.25],[-89.67,81.33],[-89.43,81.39],[-87.6,81.53],[-90.3,81.4],[-90.61,81.43],[-89.82,81.63],[-91.68,81.64],[-88.06,82.1],[-85.04,81.98],[-86.62,82.22],[-84.9,82.45],[-82.63,82.08],[-82.33,82.09],[-82.75,82.2],[-82.54,82.25],[-79.42,81.85],[-82.45,82.4],[-81.68,82.52],[-82.12,82.63],[-80.81,82.59],[-81.18,82.74],[-81.01,82.78],[-78.75,82.68],[-80.15,82.91],[-79.89,82.94],[-77.48,82.88],[-76.01,82.54],[-75.57,82.61],[-77.12,83.01],[-74.41,83.01],[-72.66,82.72],[-73.44,82.95],[-72.07,83.11],[-70.94,82.9],[-71.42,83.02],[-69.97,83.12],[-66.42,82.93]],[[8.0,43.88],[7.26,43.7],[6.57,43.2],[6.12,43.07],[5.06,43.44],[4.71,43.37],[4.05,43.59],[3.26,43.19],[3.04,42.84],[3.31,42.29],[3.15,42.16],[3.25,41.94],[2.08,41.29],[1.03,41.06],[0.71,40.82],[0.89,40.72],[0.6,40.61],[-0.33,39.52],[-0.2,39.06],[0.2,38.76],[-0.52,38.32],[-0.81,37.77],[-0.72,37.63],[-1.64,37.39],[-2.11,36.78],[-4.37,36.72],[-5.17,36.42],[-5.63,36.03],[-6.04,36.19],[-6.38,36.64],[-6.22,36.91],[-6.4,36.83],[-6.86,37.28],[-7.83,37.01],[-9.0,37.03],[-8.81,37.43],[-8.88,38.45],[-8.67,38.42],[-8.8,38.52],[-9.21,38.45],[-9.25,38.66],[-9.02,38.75],[-8.79,39.08],[-9.14,38.74],[-9.48,38.8],[-9.37,39.34],[-8.84,40.12],[-8.68,40.75],[-8.76,41.7],[-8.89,41.76],[-8.78,41.94],[-8.89,42.11],[-8.69,42.27],[-8.82,42.29],[-8.81,42.64],[-9.03,42.59],[-8.93,42.8],[-9.24,42.98],[-9.18,43.17],[-7.7,43.76],[-7.06,43.55],[-5.85,43.65],[-4.52,43.42],[-3.6,43.52],[-1.99,43.35],[-1.48,43.56],[-1.38,44.0],[8.18,44.0]],[[134.11,-1.72],[134.19,-2.31],[134.46,-2.83],[134.48,-2.58],[134.63,-2.54],[134.7,-2.93],[134.84,-2.91],[134.89,-3.21],[135.09,-3.35],[135.49,-3.35],[136.39,-2.27],[137.07,-2.11],[137.12,-1.84],[137.91,-1.48],[139.79,-2.35],[140.62,-2.45],[140.75,-2.61],[141.19,-2.63],[143.51,-3.43],[144.07,-3.81],[144.48,-3.83],[145.77,-4.82],[145.75,-5.4],[147.42,-5.97],[147.8,-6.32],[147.81,-6.7],[147.12,-6.72],[146.96,-6.93],[147.26,-7.46],[148.13,-8.1],[148.58,-9.05],[149.2,-9.03],[149.26,-9.5],[150.01,-9.69],[149.76,-9.81],[149.87,-10.01],[150.85,-10.24],[150.45,-10.31],[150.65,-10.52],[150.32,-10.65],[149.75,-10.35],[147.77,-10.07],[147.02,-9.39],[146.96,-9.06],[146.63,-8.95],[146.03,-8.08],[144.51,-7.57],[144.14,-7.76],[143.65,-7.46],[143.94,-7.94],[143.52,-8.0],[143.61,-8.2],[142.52,-8.32],[142.35,-8.17],[142.21,-8.2],[142.47,-8.37],[143.11,-8.47],[143.38,-8.76],[143.37,-8.96],[142.65,-9.33],[142.23,-9.17],[141.13,-9.22],[140.0,-8.2],[140.12,-7.92],[139.93,-8.1],[139.39,-8.19],[139.25,-7.98],[138.93,-8.26],[138.86,-8.15],[139.09,-7.59],[138.75,-7.25],[138.86,-7.2],[139.06,-7.23],[139.18,-7.19],[138.6,-6.94],[138.86,-6.86],[138.44,-6.34],[138.37,-5.84],[138.2,-5.81],[138.34,-5.68],[138.09,-5.71],[138.06,-5.47],[137.28,-4.95],[135.98,-4.53],[135.2,-4.45],[134.68,-4.08],[134.89,-3.94],[133.97,-3.82],[133.68,-3.48],[133.84,-3.05],[133.52,-3.41],[133.4,-3.9],[132.97,-4.09],[132.75,-3.7],[132.87,-3.55],[132.75,-3.29],[131.97,-2.79],[132.23,-2.68],[132.72,-2.79],[133.19,-2.44],[133.7,-2.62],[133.92,-2.1],[132.31,-2.24],[132.02,-1.99],[131.93,-1.56],[131.0,-1.42],[131.26,-0.86],[132.51,-0.35],[133.47,-0.73],[134.02,-0.77],[134.25,-1.31]],[[117.69,6.35],[117.5,5.88],[118.0,6.05],[118.12,5.86],[117.97,5.71],[118.35,5.81],[119.26,5.37],[119.13,5.1],[118.26,4.99],[118.19,4.83],[118.55,4.38],[118.01,4.25],[117.7,4.34],[117.5,4.13],[117.78,3.69],[117.06,3.62],[117.35,3.43],[117.35,3.19],[117.61,3.06],[117.57,2.93],[118.07,2.32],[117.79,2.03],[118.98,0.98],[118.53,0.81],[117.91,1.1],[117.96,0.89],[117.52,0.24],[117.56,-0.77],[116.91,-1.22],[116.74,-1.04],[116.75,-1.33],[116.28,-1.78],[116.42,-1.78],[116.31,-2.14],[116.53,-2.21],[116.55,-2.41],[116.32,-2.55],[116.33,-2.9],[116.15,-2.98],[116.26,-3.13],[115.96,-3.6],[114.69,-4.17],[114.53,-3.38],[114.34,-3.44],[114.34,-3.24],[113.71,-3.46],[113.61,-3.2],[113.34,-3.25],[113.03,-2.93],[112.76,-3.32],[112.28,-3.32],[111.86,-3.55],[111.69,-2.89],[110.93,-3.07],[110.9,-2.91],[110.26,-2.97],[109.96,-1.86],[109.98,-1.27],[109.79,-1.01],[109.26,-0.81],[109.37,-0.64],[109.12,-0.39],[109.26,0.03],[108.94,0.36],[108.96,1.13],[109.38,1.92],[109.63,2.03],[109.86,1.76],[111.22,1.4],[111.03,1.56],[111.27,2.14],[111.21,2.38],[111.44,2.38],[111.51,2.74],[112.99,3.16],[113.92,4.24],[114.01,4.58],[115.0,5.02],[115.03,4.9],[115.43,4.97],[115.58,5.19],[115.42,5.41],[115.6,5.6],[115.88,5.61],[116.75,6.98],[116.79,6.61],[117.13,6.97]],[[-113.07,73.0],[-111.27,72.71],[-111.9,72.36],[-111.68,72.3],[-110.21,72.66],[-110.66,73.01],[-110.01,72.98],[-108.75,72.55],[-108.19,71.72],[-107.81,71.63],[-107.31,71.89],[-107.7,72.15],[-108.24,73.15],[-107.94,73.22],[-108.03,73.35],[-106.48,73.2],[-105.42,72.79],[-104.88,71.98],[-104.39,71.58],[-104.51,71.06],[-103.58,70.63],[-103.08,70.51],[-103.05,70.66],[-101.56,70.14],[-101.09,70.14],[-100.91,69.81],[-101.04,69.67],[-101.48,69.85],[-101.65,69.7],[-102.23,69.84],[-102.6,69.72],[-102.62,69.55],[-103.43,69.67],[-103.05,69.47],[-103.12,69.2],[-102.15,69.49],[-101.98,69.43],[-102.05,69.26],[-101.79,69.18],[-101.86,69.02],[-102.9,68.82],[-105.11,68.92],[-105.02,69.08],[-106.14,69.16],[-106.66,69.44],[-107.44,69.0],[-109.47,68.68],[-113.02,68.48],[-113.55,68.77],[-113.69,69.2],[-116.51,69.42],[-117.1,69.8],[-117.2,70.05],[-114.59,70.31],[-111.63,70.31],[-113.76,70.69],[-117.59,70.63],[-118.38,70.97],[-115.3,71.49],[-117.94,71.39],[-118.23,71.47],[-117.74,71.66],[-118.99,71.76],[-118.94,71.99],[-118.21,72.26],[-118.48,72.43],[-118.37,72.53],[-116.57,73.05],[-114.64,73.37],[-114.21,73.3],[-114.05,73.07],[-114.11,72.86],[-114.52,72.59],[-113.5,72.75]],[[50.48,-15.39],[50.21,-15.96],[49.89,-15.46],[49.66,-15.52],[49.84,-16.49],[49.45,-17.24],[49.36,-18.34],[47.18,-24.79],[46.73,-25.15],[46.16,-25.23],[45.51,-25.56],[44.35,-25.23],[44.04,-25.0],[43.69,-24.36],[43.72,-23.53],[43.26,-22.28],[43.5,-21.36],[43.8,-21.18],[44.4,-19.92],[44.45,-19.43],[44.24,-19.08],[43.94,-17.58],[44.42,-16.7],[44.44,-16.24],[46.16,-15.74],[46.4,-15.92],[46.33,-15.71],[46.48,-15.51],[46.94,-15.22],[47.1,-15.43],[47.09,-15.15],[47.35,-14.77],[47.46,-14.71],[47.48,-15.01],[47.77,-14.64],[47.96,-14.67],[47.77,-14.37],[48.0,-13.96],[47.9,-13.73],[48.04,-13.6],[48.26,-13.72],[48.8,-13.27],[48.92,-12.84],[48.79,-12.47],[49.21,-12.08],[49.94,-13.07]],[[98.25,4.41],[98.31,4.09],[99.73,3.18],[100.52,2.19],[100.89,1.95],[100.83,2.24],[101.05,2.26],[101.48,1.69],[102.02,1.44],[102.39,0.84],[103.03,0.58],[103.01,0.42],[102.55,0.22],[103.34,0.51],[103.67,0.29],[103.79,0.05],[103.43,-0.19],[103.44,-0.58],[103.72,-0.89],[104.36,-1.04],[104.52,-1.82],[104.85,-2.09],[104.65,-2.6],[104.97,-2.37],[105.4,-2.38],[106.04,-3.11],[105.84,-3.61],[105.89,-5.01],[105.75,-5.82],[105.35,-5.55],[105.08,-5.75],[104.64,-5.52],[104.6,-5.9],[101.65,-3.24],[100.89,-2.25],[100.29,-0.8],[99.67,0.05],[99.16,0.35],[98.6,1.86],[97.7,2.36],[97.59,2.85],[96.97,3.58],[96.44,3.82],[95.58,4.66],[95.21,5.28],[95.23,5.56],[95.63,5.61],[96.49,5.23],[97.5,5.23]],[[-178.69,68.55],[-178.1,68.42],[-178.06,68.26],[-177.8,68.34],[-178.37,68.57],[-177.53,68.29],[-177.59,68.22],[-175.35,67.68],[-175.23,67.45],[-175.37,67.36],[-174.85,67.35],[-174.94,67.09],[-174.77,66.78],[-174.92,66.62],[-174.5,66.54],[-174.39,66.34],[-174.08,66.47],[-174.07,66.23],[-173.77,66.43],[-174.23,66.63],[-174.01,66.78],[-174.09,66.94],[-174.55,67.09],[-173.16,67.07],[-173.32,66.95],[-173.26,66.84],[-173.19,66.99],[-172.52,66.95],[-173.01,67.06],[-171.8,66.93],[-170.47,66.32],[-170.6,66.25],[-170.3,66.29],[-169.73,66.06],[-170.54,65.87],[-170.67,65.62],[-171.45,65.79],[-171.05,65.55],[-171.17,65.5],[-172.78,65.68],[-172.23,65.46],[-172.31,65.28],[-172.66,65.25],[-172.29,65.21],[-172.21,65.05],[-173.07,64.85],[-172.8,64.79],[-172.9,64.63],[-172.38,64.43],[-172.9,64.53],[-172.92,64.37],[-173.16,64.28],[-173.38,64.35],[-173.33,64.54],[-173.73,64.36],[-174.57,64.72],[-175.44,64.82],[-175.85,65.01],[-175.86,65.23],[-176.09,65.47],[-177.06,65.61],[-178.41,65.5],[-178.5,65.74],[-178.94,66.03],[-178.75,66.01],[-178.53,66.4],[-178.87,66.19],[-179.14,66.38],[-179.33,66.16],[-179.68,66.18],[-179.79,65.9],[-179.35,65.52],[-180.0,65.07],[-180.0,68.98],[-178.87,68.75],[-178.54,68.59],[-178.75,68.66]],[[-42.97,-79.48],[-42.99,-79.8],[-43.76,-80.02],[-43.53,-80.19],[-49.77,-80.78],[-54.16,-80.87],[-54.37,-80.62],[-53.39,-80.11],[-52.3,-80.14],[-50.66,-79.63],[-50.29,-79.43],[-50.73,-79.28],[-50.14,-78.56],[-49.08,-78.05],[-47.69,-77.84],[-45.99,-77.83],[-44.09,-78.17],[-43.78,-78.34],[-43.95,-78.6],[-45.35,-78.79],[-43.72,-78.82]],[[-118.54,74.24],[-117.51,74.23],[-115.39,73.5],[-118.96,72.68],[-119.51,72.3],[-120.18,72.21],[-120.62,71.51],[-121.75,71.44],[-122.84,71.1],[-123.31,71.17],[-124.01,71.68],[-125.85,71.98],[-124.99,72.59],[-124.97,72.84],[-124.56,72.94],[-124.8,73.13],[-123.8,73.77],[-124.19,73.9],[-124.7,74.35],[-121.5,74.55],[-119.56,74.23],[-119.73,74.11],[-119.21,74.2],[-119.03,74.04]],[[-15.12,66.13],[-14.7,66.02],[-14.83,65.76],[-14.39,65.79],[-14.32,65.68],[-14.47,65.58],[-13.62,65.52],[-13.8,65.35],[-13.6,65.04],[-13.85,64.99],[-14.04,64.74],[-14.39,64.75],[-14.63,64.42],[-18.65,63.41],[-20.2,63.56],[-20.49,63.69],[-20.41,63.81],[-20.65,63.74],[-21.11,63.94],[-22.65,63.83],[-22.7,64.08],[-22.19,64.04],[-21.46,64.38],[-22.05,64.31],[-21.95,64.51],[-21.59,64.63],[-22.11,64.53],[-22.47,64.79],[-23.82,64.74],[-24.03,64.86],[-21.89,65.05],[-21.76,65.17],[-22.51,65.2],[-21.84,65.45],[-22.9,65.58],[-23.9,65.41],[-24.48,65.53],[-23.86,65.54],[-24.09,65.78],[-23.29,65.75],[-23.83,65.85],[-23.52,65.88],[-23.78,66.02],[-23.43,66.02],[-23.6,66.11],[-23.45,66.18],[-22.44,65.91],[-22.45,66.07],[-22.95,66.21],[-22.48,66.27],[-23.12,66.34],[-22.89,66.44],[-22.43,66.43],[-21.41,66.03],[-21.52,65.97],[-21.31,65.9],[-21.37,65.74],[-21.66,65.72],[-21.13,65.27],[-20.8,65.64],[-20.45,65.57],[-20.36,66.03],[-20.21,66.1],[-19.49,65.77],[-19.38,66.08],[-18.85,66.18],[-18.14,65.73],[-18.3,66.16],[-17.55,65.96],[-17.15,66.2],[-16.49,66.2],[-16.54,66.45],[-16.25,66.52],[-15.54,66.23],[-14.59,66.37]],[[-89.24,80.51],[-89.2,80.26],[-88.2,80.11],[-88.64,80.39],[-87.67,80.37],[-87.63,80.19],[-87.92,80.1],[-86.98,79.89],[-87.3,79.58],[-86.34,79.63],[-86.01,79.48],[-85.65,79.61],[-85.04,79.28],[-86.96,78.97],[-87.62,78.68],[-87.92,78.75],[-87.82,79.04],[-88.04,79.0],[-88.25,78.67],[-87.98,78.54],[-88.74,78.58],[-88.61,78.39],[-88.82,78.19],[-90.04,78.61],[-89.49,78.17],[-90.46,78.33],[-90.65,78.31],[-90.33,78.18],[-91.41,78.19],[-92.85,78.46],[-91.87,78.54],[-93.27,78.61],[-93.63,78.75],[-93.16,78.78],[-94.17,78.97],[-91.3,79.37],[-92.82,79.45],[-95.1,79.29],[-95.73,79.42],[-94.4,79.74],[-95.86,79.67],[-96.46,79.85],[-96.77,80.14],[-94.65,80.05],[-94.26,80.19],[-95.41,80.14],[-96.39,80.32],[-95.55,80.37],[-96.15,80.55],[-95.93,80.72],[-93.93,80.56],[-95.51,80.84],[-95.27,81.0],[-93.24,81.13],[-94.23,81.29],[-94.06,81.35],[-92.21,81.24],[-90.64,80.59]],[[-93.53,76.45],[-93.0,76.62],[-91.31,76.68],[-90.54,76.5],[-91.42,76.46],[-89.28,76.3],[-89.41,76.19],[-91.41,76.22],[-89.28,75.8],[-89.65,75.57],[-88.92,75.45],[-88.64,75.66],[-88.2,75.51],[-87.54,75.48],[-87.26,75.62],[-85.95,75.4],[-86.07,75.5],[-83.93,75.82],[-82.15,75.83],[-79.66,75.45],[-79.51,75.26],[-80.38,75.03],[-79.4,74.92],[-80.35,74.9],[-80.15,74.8],[-80.28,74.58],[-81.94,74.47],[-82.93,74.57],[-83.1,74.82],[-83.52,74.9],[-83.34,74.76],[-83.53,74.59],[-84.43,74.51],[-85.06,74.61],[-88.42,74.49],[-88.56,74.57],[-88.34,74.78],[-88.53,74.83],[-89.56,74.55],[-90.55,74.61],[-90.97,74.72],[-90.88,74.82],[-91.51,74.65],[-91.96,74.79],[-92.17,75.05],[-92.08,75.12],[-92.39,75.26],[-92.41,75.41],[-92.07,75.66],[-92.19,75.85],[-93.09,76.35],[-95.27,76.26],[-96.04,76.49],[-95.65,76.58],[-96.9,76.75],[-96.4,76.8],[-96.76,76.97],[-95.64,77.06],[-93.81,76.91],[-93.19,76.69]],[[173.8,-41.27],[174.0,-40.99],[174.3,-41.02],[174.04,-41.24],[174.37,-41.1],[174.07,-41.43],[174.24,-41.81],[173.22,-42.98],[172.62,-43.27],[172.73,-43.35],[172.53,-43.46],[173.07,-43.68],[173.09,-43.84],[172.5,-43.84],[172.48,-43.73],[172.3,-43.87],[172.04,-43.7],[172.18,-43.9],[171.24,-44.26],[171.15,-44.91],[171.0,-44.91],[171.11,-45.04],[170.7,-45.68],[170.78,-45.87],[170.34,-45.99],[169.69,-46.55],[169.1,-46.63],[168.38,-46.61],[168.19,-46.36],[167.84,-46.37],[167.54,-46.15],[166.83,-46.23],[166.71,-46.13],[166.92,-45.96],[166.49,-45.96],[166.51,-45.81],[167.0,-45.71],[166.8,-45.65],[166.99,-45.53],[166.73,-45.54],[166.87,-45.31],[167.16,-45.41],[167.23,-45.29],[167.03,-45.12],[167.26,-45.08],[167.17,-45.0],[167.41,-44.83],[167.47,-44.96],[167.48,-44.77],[167.79,-44.6],[167.91,-44.66],[167.86,-44.5],[168.37,-44.08],[169.18,-43.91],[169.17,-43.78],[170.4,-43.18],[170.3,-43.11],[170.74,-43.03],[170.97,-42.72],[171.04,-42.86],[171.49,-41.79],[171.95,-41.54],[172.14,-40.95],[172.47,-40.62],[172.71,-40.5],[172.94,-40.52],[172.7,-40.67],[172.99,-40.85],[173.12,-41.28],[173.95,-40.98]],[[17.67,79.39],[18.4,79.61],[18.82,79.43],[18.68,79.26],[19.89,79.06],[20.61,79.11],[20.77,79.06],[20.5,78.98],[21.39,78.74],[19.68,78.61],[19.15,78.38],[19.0,78.08],[18.44,78.03],[18.23,77.52],[17.62,77.4],[17.15,77.05],[17.25,76.97],[16.98,76.81],[17.06,76.66],[16.7,76.58],[14.37,77.23],[14.0,77.51],[17.03,77.8],[16.91,77.9],[14.09,77.77],[13.68,78.03],[17.17,78.42],[16.45,78.5],[16.78,78.66],[15.42,78.47],[15.25,78.59],[15.38,78.77],[15.02,78.63],[14.69,78.72],[14.47,78.68],[14.43,78.49],[14.64,78.41],[13.15,78.24],[11.37,78.95],[12.4,78.95],[11.98,79.03],[11.89,79.15],[12.08,79.27],[11.98,79.29],[11.21,79.13],[10.74,79.52],[10.68,79.76],[13.69,79.86],[13.92,79.76],[12.56,79.57],[13.33,79.57],[13.96,79.34],[14.04,79.59],[14.83,79.77],[16.34,78.98],[15.82,79.68],[16.09,80.01],[17.58,79.88],[17.96,79.7]],[[61.36,75.31],[60.28,75.01],[60.5,74.9],[59.75,74.75],[59.67,74.61],[59.24,74.69],[59.04,74.49],[58.53,74.5],[58.62,74.23],[57.77,74.01],[57.87,73.85],[57.76,73.77],[57.31,73.84],[57.54,73.66],[56.96,73.37],[55.01,73.45],[54.3,73.35],[53.76,73.77],[54.64,73.96],[55.34,74.42],[56.14,74.5],[55.58,74.63],[56.5,74.96],[55.81,75.12],[56.57,75.1],[56.88,75.24],[56.84,75.35],[57.61,75.34],[58.06,75.66],[58.88,75.85],[60.94,76.07],[61.2,76.28],[64.46,76.38],[67.53,77.01],[68.49,76.93],[68.94,76.71],[68.17,76.28]],[[123.0,0.49],[120.58,0.53],[120.19,0.27],[120.01,-0.2],[120.06,-0.56],[120.67,-1.37],[121.15,-1.34],[121.58,-0.83],[121.97,-0.93],[123.17,-0.57],[123.43,-0.78],[123.38,-1.0],[122.9,-0.9],[122.25,-1.56],[121.65,-1.9],[121.36,-1.88],[122.29,-2.91],[122.4,-3.2],[122.25,-3.62],[122.69,-4.08],[122.85,-4.06],[122.87,-4.39],[122.11,-4.54],[122.04,-4.83],[121.59,-4.76],[121.49,-4.58],[121.62,-4.09],[120.89,-3.52],[121.05,-2.75],[120.65,-2.67],[120.26,-2.95],[120.44,-3.71],[120.28,-5.15],[120.43,-5.59],[119.56,-5.61],[119.36,-5.31],[119.62,-4.03],[119.47,-3.51],[118.99,-3.54],[118.87,-3.4],[118.78,-2.72],[119.09,-2.48],[119.32,-1.93],[119.31,-1.41],[119.51,-0.91],[119.71,-0.68],[119.84,-0.86],[119.72,-0.09],[120.06,0.69],[120.29,0.98],[120.6,0.85],[121.02,1.33],[121.59,1.07],[122.84,0.85],[123.93,0.85],[124.99,1.7],[125.16,1.64],[125.22,1.48],[124.43,0.47],[123.75,0.31]],[[-55.82,51.19],[-55.8,51.03],[-56.73,50.01],[-56.82,49.61],[-56.18,50.11],[-56.16,49.94],[-55.5,49.98],[-56.14,49.62],[-55.87,49.67],[-56.09,49.45],[-55.38,49.49],[-55.34,49.37],[-55.23,49.51],[-55.35,49.08],[-54.5,49.53],[-54.45,49.33],[-53.96,49.44],[-53.62,49.32],[-53.57,49.14],[-54.16,48.79],[-53.85,48.81],[-53.97,48.71],[-53.71,48.66],[-54.11,48.39],[-53.03,48.63],[-53.14,48.4],[-53.87,48.02],[-53.64,48.01],[-53.86,47.79],[-53.67,47.65],[-53.28,48.0],[-52.87,48.11],[-53.17,47.51],[-52.78,47.77],[-52.65,47.55],[-53.07,46.68],[-53.59,46.64],[-53.6,47.15],[-54.01,46.84],[-54.17,46.88],[-53.85,47.44],[-54.19,47.86],[-54.49,47.4],[-54.47,47.55],[-54.86,47.39],[-55.32,46.91],[-55.79,46.87],[-55.92,47.02],[-54.78,47.66],[-55.37,47.66],[-55.58,47.47],[-56.13,47.5],[-55.87,47.59],[-55.86,47.82],[-56.77,47.56],[-58.34,47.73],[-59.26,47.63],[-59.34,47.93],[-58.33,48.52],[-59.17,48.56],[-58.84,48.75],[-58.91,48.65],[-58.72,48.6],[-58.4,49.08],[-57.99,48.99],[-58.1,49.08],[-57.98,49.23],[-58.21,49.39],[-58.02,49.54],[-57.79,49.49],[-57.93,49.7],[-57.43,50.51],[-57.18,50.61],[-57.3,50.7],[-57.04,51.01],[-56.52,51.4],[-55.45,51.56],[-55.58,51.39],[-56.03,51.33]],[[-107.22,75.89],[-106.91,75.68],[-106.69,75.82],[-106.85,75.95],[-106.4,76.06],[-105.63,75.95],[-105.48,75.7],[-106.09,75.09],[-107.15,74.93],[-108.83,75.06],[-112.52,74.42],[-113.51,74.43],[-114.38,74.67],[-111.03,75.23],[-113.71,75.07],[-113.85,75.26],[-113.47,75.42],[-114.02,75.43],[-114.17,75.24],[-114.51,75.28],[-114.36,75.17],[-114.45,75.09],[-115.02,74.98],[-115.41,75.11],[-115.73,74.97],[-117.6,75.27],[-117.26,75.46],[-115.14,75.68],[-117.16,75.64],[-114.99,75.9],[-116.66,75.96],[-116.21,76.19],[-114.78,76.17],[-115.83,76.3],[-115.0,76.5],[-114.19,76.45],[-113.82,76.21],[-112.7,76.2],[-111.87,75.94],[-112.06,75.83],[-111.55,75.82],[-111.05,75.55],[-109.09,75.51],[-108.94,75.7],[-109.87,75.93],[-109.43,76.11],[-110.31,76.4],[-108.83,76.82],[-108.47,76.74],[-108.63,76.59],[-108.12,76.23],[-108.39,76.07],[-107.72,76.0],[-108.02,75.8]],[[174.14,-35.3],[174.32,-35.25],[174.54,-35.58],[174.58,-35.79],[174.39,-35.77],[174.8,-36.31],[174.72,-36.84],[175.54,-37.2],[175.46,-36.48],[175.77,-36.74],[176.11,-37.65],[177.27,-37.99],[178.01,-37.55],[178.54,-37.69],[178.27,-38.55],[177.98,-38.72],[177.91,-39.24],[177.52,-39.07],[177.08,-39.22],[176.94,-39.56],[177.11,-39.67],[176.84,-40.16],[175.98,-41.21],[175.31,-41.61],[175.17,-41.42],[174.88,-41.42],[174.87,-41.22],[174.64,-41.29],[175.16,-40.62],[175.16,-40.11],[173.76,-39.32],[173.84,-39.14],[174.6,-38.79],[174.93,-37.8],[174.59,-37.1],[174.73,-37.22],[174.93,-37.08],[174.48,-36.94],[174.19,-36.49],[174.4,-36.6],[174.39,-36.24],[174.04,-36.12],[173.91,-35.91],[173.92,-36.02],[174.17,-36.33],[174.05,-36.36],[173.41,-35.54],[173.63,-35.32],[173.31,-35.44],[173.12,-35.21],[173.19,-35.02],[172.71,-34.46],[173.04,-34.43],[172.96,-34.54],[173.28,-34.98],[173.45,-34.84]],[[-68.31,-70.91],[-68.24,-71.82],[-69.21,-72.53],[-72.37,-72.67],[-73.06,-72.45],[-72.74,-72.28],[-70.87,-72.37],[-70.21,-72.23],[-71.66,-72.25],[-71.9,-72.12],[-70.82,-71.91],[-72.34,-71.63],[-72.93,-71.92],[-73.78,-71.85],[-73.54,-72.02],[-74.0,-72.17],[-75.38,-71.83],[-75.1,-71.56],[-74.39,-71.64],[-74.43,-71.46],[-74.24,-71.39],[-73.48,-71.58],[-73.38,-71.53],[-73.6,-71.35],[-72.21,-71.34],[-73.06,-71.13],[-72.71,-71.07],[-71.72,-71.15],[-70.38,-70.95],[-69.87,-71.13],[-69.88,-70.88],[-71.19,-70.66],[-70.33,-70.36],[-69.62,-70.4],[-70.33,-70.16],[-71.12,-70.2],[-71.85,-69.97],[-71.74,-69.42],[-72.14,-69.11],[-71.87,-68.94],[-70.31,-68.83],[-70.11,-68.96],[-70.08,-69.31],[-69.71,-69.32]],[[108.78,-6.81],[110.43,-6.95],[110.83,-6.42],[111.18,-6.69],[111.54,-6.65],[112.54,-6.93],[112.79,-7.55],[113.01,-7.66],[114.07,-7.63],[114.41,-7.79],[114.39,-8.41],[114.58,-8.77],[113.25,-8.29],[112.68,-8.41],[111.51,-8.31],[109.28,-7.7],[107.92,-7.72],[106.46,-7.37],[106.52,-7.05],[106.2,-6.93],[105.24,-6.78],[105.37,-6.66],[105.48,-6.78],[106.08,-5.91],[106.83,-6.1],[107.05,-5.9],[107.67,-6.22],[108.3,-6.27]],[[103.2,5.26],[103.45,4.67],[103.44,2.93],[103.97,2.26],[104.29,1.48],[104.18,1.36],[103.98,1.62],[103.99,1.45],[103.69,1.45],[103.48,1.33],[103.36,1.55],[101.3,2.89],[101.3,3.25],[100.72,3.97],[100.34,5.98],[100.34,6.0],[102.41,6.0]],[[-79.82,22.89],[-79.28,22.41],[-78.69,22.37],[-77.64,21.8],[-77.5,21.87],[-77.14,21.64],[-77.37,21.61],[-77.25,21.48],[-77.1,21.59],[-76.87,21.33],[-75.72,21.11],[-75.6,20.99],[-75.72,20.71],[-74.88,20.65],[-74.15,20.17],[-75.12,19.9],[-75.15,20.01],[-75.29,19.89],[-76.16,19.99],[-77.72,19.86],[-77.1,20.41],[-77.23,20.64],[-78.12,20.76],[-78.49,21.05],[-78.73,21.59],[-79.36,21.59],[-80.23,21.87],[-80.49,22.12],[-81.04,22.07],[-81.19,22.27],[-81.28,22.11],[-81.85,22.21],[-82.08,22.39],[-81.71,22.5],[-81.84,22.67],[-82.74,22.69],[-83.38,22.22],[-83.9,22.17],[-84.03,21.94],[-84.5,21.78],[-84.5,21.93],[-84.89,21.86],[-84.33,22.07],[-84.36,22.38],[-84.12,22.62],[-83.26,22.97],[-82.1,23.19]],[[122.15,17.66],[122.52,17.12],[122.14,16.18],[121.6,15.93],[121.4,15.27],[121.91,14.02],[122.21,13.93],[122.2,14.15],[122.63,14.32],[122.93,14.19],[123.1,13.75],[123.3,13.84],[123.32,14.06],[123.86,13.8],[123.55,13.65],[123.79,13.11],[124.14,13.04],[124.06,12.57],[123.88,12.69],[123.95,12.92],[123.31,13.04],[123.16,13.44],[122.6,13.91],[122.47,13.89],[122.67,13.4],[122.6,13.19],[121.78,13.94],[121.34,13.65],[120.84,13.88],[120.64,13.8],[120.62,14.19],[120.94,14.65],[120.58,14.88],[120.59,14.48],[120.44,14.45],[120.08,14.85],[119.77,16.26],[120.16,16.05],[120.39,16.16],[120.36,17.64],[120.6,18.51],[121.1,18.62],[121.95,18.29],[122.27,18.46]],[[-97.0,73.67],[-97.63,73.5],[-97.23,73.42],[-98.43,72.96],[-97.64,73.03],[-97.08,72.76],[-97.13,72.63],[-96.54,72.7],[-96.47,72.43],[-96.8,72.32],[-96.59,72.2],[-96.77,72.05],[-96.61,71.83],[-97.58,71.63],[-98.18,71.66],[-98.32,71.85],[-98.46,71.77],[-98.2,71.44],[-98.54,71.32],[-99.17,71.37],[-100.59,72.15],[-101.72,72.31],[-102.71,72.78],[-102.2,73.08],[-101.27,72.72],[-100.48,72.77],[-100.4,72.98],[-100.09,72.94],[-100.53,73.14],[-100.49,73.23],[-99.83,73.21],[-100.37,73.36],[-100.89,73.28],[-101.52,73.49],[-100.98,73.6],[-100.52,73.45],[-100.95,73.69],[-100.92,73.81],[-99.99,73.8],[-100.23,73.89],[-100.0,73.95],[-99.16,73.73],[-97.33,73.86]],[[55.4,72.55],[55.52,72.22],[55.3,71.94],[56.45,71.11],[57.63,70.73],[57.15,70.59],[56.26,70.71],[56.56,70.59],[56.43,70.56],[53.72,70.81],[53.38,70.87],[53.61,70.91],[53.67,71.09],[54.16,71.13],[53.41,71.34],[53.41,71.53],[51.94,71.47],[51.44,71.78],[51.58,72.07],[52.62,72.3],[52.92,72.67],[52.55,72.77],[53.37,72.92],[53.19,73.1],[53.36,73.22],[54.8,73.39],[56.43,73.2],[56.12,72.81]],[[-82.05,64.64],[-81.68,64.21],[-81.89,64.02],[-80.83,64.09],[-80.26,63.8],[-81.05,63.46],[-82.38,63.71],[-82.47,63.93],[-83.3,64.14],[-84.63,63.31],[-85.39,63.12],[-85.77,63.7],[-87.18,63.6],[-86.93,63.9],[-86.25,64.14],[-86.37,64.57],[-86.07,65.53],[-85.81,65.83],[-85.55,65.92],[-85.24,65.8],[-85.11,65.62],[-85.24,65.51],[-84.92,65.26],[-84.5,65.46]],[[126.37,8.48],[126.46,8.2],[126.58,7.25],[126.19,6.85],[126.19,6.31],[125.82,7.33],[125.69,7.26],[125.38,6.69],[125.59,6.47],[125.67,5.98],[125.35,5.6],[125.23,6.07],[124.93,5.88],[124.08,6.4],[123.99,6.99],[124.21,7.4],[123.67,7.82],[123.49,7.81],[123.39,7.41],[123.1,7.7],[122.84,7.53],[122.62,7.76],[122.14,6.95],[121.9,7.08],[122.24,7.95],[122.91,8.16],[123.43,8.7],[123.85,8.43],[123.8,8.05],[124.2,8.23],[124.4,8.6],[124.73,8.56],[124.87,8.97],[125.14,8.87],[125.21,9.03],[125.5,9.01],[125.47,9.76],[126.19,9.28],[126.32,8.84],[126.14,8.6]],[[140.99,75.96],[141.49,76.14],[145.36,75.53],[144.02,75.04],[142.82,75.27],[142.7,75.45],[142.94,75.71],[142.31,75.69],[142.09,75.66],[142.2,75.39],[143.13,74.97],[142.47,74.82],[141.99,74.99],[140.27,74.85],[139.68,74.96],[139.1,74.66],[138.09,74.8],[136.95,75.33],[137.29,75.35],[137.27,75.75],[137.71,75.76],[137.5,75.91],[137.63,75.99],[138.81,76.2],[140.6,75.64],[140.94,75.7]],[[146.85,-41.17],[146.92,-41.02],[147.45,-41.0],[147.62,-40.84],[148.22,-40.85],[148.34,-42.22],[148.21,-41.97],[148.02,-42.26],[147.98,-43.16],[147.79,-43.22],[147.65,-43.02],[147.8,-42.93],[147.57,-42.85],[147.45,-43.03],[147.3,-42.79],[147.25,-43.22],[147.0,-43.16],[147.08,-43.28],[146.87,-43.61],[146.04,-43.55],[145.99,-43.38],[146.21,-43.32],[145.87,-43.29],[145.49,-42.93],[145.2,-42.23],[145.47,-42.49],[145.52,-42.35],[145.23,-42.2],[144.65,-40.98],[144.72,-40.67]],[[-68.49,-53.26],[-68.16,-53.31],[-67.29,-54.05],[-66.24,-54.53],[-65.18,-54.68],[-65.47,-54.91],[-66.51,-55.03],[-71.9,-54.6],[-71.8,-54.43],[-71.08,-54.44],[-70.8,-54.33],[-70.7,-54.49],[-70.31,-54.53],[-70.86,-54.11],[-70.87,-53.88],[-70.53,-53.63],[-70.38,-53.99],[-70.63,-54.01],[-70.24,-54.35],[-69.74,-54.31],[-69.31,-54.57],[-69.05,-54.43],[-70.09,-54.01],[-70.15,-53.76],[-69.36,-53.42],[-70.33,-53.38],[-70.44,-53.09],[-70.13,-52.94],[-70.38,-52.75],[-69.94,-52.82],[-69.5,-52.49],[-69.17,-52.67],[-68.79,-52.58],[-68.24,-53.08],[-68.43,-53.06]],[[23.01,80.47],[23.32,80.43],[23.11,80.19],[24.3,80.36],[26.86,80.16],[27.2,79.91],[25.64,79.4],[23.95,79.19],[22.7,79.33],[22.87,79.41],[20.13,79.49],[19.67,79.59],[20.78,79.75],[18.73,79.76],[18.26,79.93],[18.86,80.04],[17.92,80.14],[19.34,80.12],[19.54,80.16],[19.18,80.33],[19.75,80.23],[19.81,80.33],[19.61,80.46],[19.73,80.48],[22.29,80.05],[22.45,80.31]],[[-90.35,73.87],[-90.47,73.75],[-91.55,73.24],[-91.43,73.19],[-92.12,72.75],[-94.21,72.76],[-93.53,72.5],[-94.14,72.0],[-95.19,72.03],[-95.25,72.5],[-95.6,72.88],[-95.63,73.7],[-94.69,73.67],[-95.13,73.88],[-94.97,74.04],[-93.41,74.18]],[[-70.95,19.91],[-69.96,19.67],[-69.74,19.3],[-69.23,19.27],[-69.62,19.12],[-68.68,18.9],[-68.36,18.54],[-68.69,18.21],[-69.27,18.44],[-70.48,18.22],[-70.64,18.34],[-71.03,18.27],[-71.44,17.64],[-72.06,18.23],[-73.51,18.25],[-73.88,18.04],[-74.46,18.39],[-74.23,18.66],[-72.79,18.43],[-72.38,18.57],[-72.81,19.07],[-72.7,19.44],[-73.4,19.66],[-73.32,19.85],[-72.88,19.93],[-71.83,19.7],[-71.56,19.9]],[[98.6,80.05],[99.95,79.85],[100.06,79.78],[99.78,79.63],[99.68,79.32],[99.04,79.29],[99.93,78.96],[97.56,78.83],[94.79,79.09],[94.22,79.4],[93.07,79.5],[94.99,80.1],[97.59,80.17],[98.02,80.02],[97.59,79.77]],[[108.03,16.33],[108.82,15.38],[109.3,13.86],[109.44,12.6],[109.34,12.75],[109.22,12.65],[109.26,11.95],[108.99,11.34],[108.0,10.8],[108.0,16.33]],[[81.83,7.43],[81.86,6.9],[81.71,6.51],[81.38,6.24],[80.5,5.95],[80.1,6.15],[79.86,6.83],[79.71,8.18],[79.75,8.29],[79.78,8.02],[80.09,9.58],[80.43,9.48],[79.98,9.81],[80.25,9.8],[81.02,8.93]],[[-116.25,76.9],[-115.98,76.69],[-117.0,76.53],[-117.11,76.32],[-117.35,76.27],[-117.99,76.41],[-117.82,76.8],[-118.3,76.74],[-118.47,76.55],[-118.79,76.51],[-118.62,76.37],[-118.99,76.14],[-119.58,76.33],[-119.74,76.12],[-119.53,76.0],[-119.91,75.86],[-120.41,75.83],[-120.85,76.18],[-121.21,75.98],[-122.4,75.94],[-122.64,76.01],[-122.59,76.16],[-122.9,76.13],[-122.42,76.39],[-121.56,76.45],[-119.09,77.31],[-116.84,77.34],[-116.7,77.38],[-117.04,77.47],[-116.51,77.55],[-115.48,77.32],[-116.33,77.14],[-115.81,76.94]],[[-97.6,75.85],[-97.89,75.76],[-97.41,75.67],[-97.34,75.42],[-97.88,75.42],[-97.67,75.13],[-98.07,75.2],[-97.95,75.06],[-98.12,75.03],[-100.23,75.01],[-100.48,75.19],[-100.15,75.25],[-100.73,75.35],[-99.19,75.7],[-102.8,75.6],[-102.14,75.88],[-101.26,75.76],[-100.97,75.8],[-101.29,75.79],[-101.51,75.92],[-101.43,75.99],[-101.87,76.08],[-101.56,76.24],[-102.14,76.28],[-101.79,76.45],[-100.02,75.94],[-99.69,75.96],[-100.09,76.13],[-99.54,76.15],[-100.41,76.24],[-99.98,76.31],[-100.89,76.48],[-100.39,76.61],[-99.67,76.62],[-99.17,76.45],[-98.89,76.47],[-98.94,76.64],[-98.53,76.67],[-97.73,76.5],[-97.53,76.18]],[[97.11,80.61],[97.03,80.54],[97.42,80.32],[97.18,80.24],[94.57,80.13],[93.87,80.01],[91.52,80.36],[93.26,80.79],[92.59,80.78],[93.07,80.99],[95.16,81.27],[95.8,81.28],[97.87,80.76]],[[-101.7,79.08],[-101.04,78.94],[-101.13,78.8],[-100.01,78.73],[-99.58,78.56],[-99.85,78.44],[-99.75,78.3],[-99.0,78.0],[-99.17,77.86],[-99.96,77.79],[-100.59,77.89],[-101.07,78.19],[-102.61,78.25],[-102.73,78.37],[-104.51,78.29],[-105.0,78.52],[-103.57,78.54],[-103.48,78.59],[-104.02,78.63],[-103.37,78.74],[-104.19,78.78],[-103.88,78.9],[-104.15,78.99],[-104.9,78.81],[-104.75,79.03],[-105.58,79.11],[-105.39,79.32],[-103.71,79.35],[-102.91,79.23],[-102.58,78.93]],[[-64.83,47.06],[-64.91,46.89],[-64.54,46.24],[-63.92,46.17],[-63.83,46.11],[-64.06,46.02],[-63.29,45.75],[-62.7,45.74],[-62.75,45.65],[-61.96,45.87],[-61.78,45.66],[-61.35,45.57],[-61.28,45.44],[-61.46,45.37],[-61.03,45.29],[-63.31,44.64],[-63.6,44.68],[-63.61,44.48],[-64.0,44.64],[-64.1,44.49],[-64.29,44.55],[-64.28,44.33],[-65.0,43.84],[-65.0,45.06],[-64.45,45.34],[-64.14,45.02],[-64.09,45.22],[-63.37,45.36],[-64.87,45.35],[-64.31,45.84],[-64.63,45.95],[-64.78,45.64],[-65.0,45.56],[-65.0,47.07]],[[103.93,79.12],[104.45,78.88],[105.15,78.82],[105.34,78.59],[104.74,78.34],[101.2,78.19],[99.85,77.96],[99.29,78.04],[100.02,78.34],[100.42,78.75],[100.96,78.79],[100.86,78.9],[101.05,79.12],[101.59,79.35],[102.25,79.26],[102.18,79.37],[102.4,79.43],[103.1,79.3],[102.41,78.84]],[[-68.82,48.37],[-66.6,49.13],[-65.52,49.27],[-64.57,49.1],[-64.22,48.87],[-64.51,48.84],[-64.25,48.55],[-65.26,48.02],[-65.93,48.19],[-66.7,48.02],[-66.53,48.0],[-69.28,48.0]],[[-124.83,49.53],[-123.85,49.12],[-123.31,48.41],[-123.92,48.39],[-125.12,48.76],[-124.85,49.03],[-124.81,49.21],[-124.93,49.01],[-125.49,48.93],[-125.83,49.09],[-125.64,49.19],[-125.95,49.25],[-125.94,49.4],[-126.52,49.4],[-126.54,49.59],[-126.13,49.67],[-126.9,49.94],[-127.11,49.88],[-127.25,50.14],[-127.86,50.13],[-127.91,50.45],[-127.49,50.4],[-127.47,50.58],[-128.06,50.5],[-128.35,50.74],[-127.92,50.86],[-125.53,50.34]],[[-63.14,-80.59],[-64.27,-80.75],[-66.77,-80.29],[-61.63,-80.34],[-61.19,-80.26],[-61.6,-80.21],[-61.68,-80.02],[-60.58,-79.74],[-59.87,-79.78],[-59.71,-79.88],[-59.79,-80.1],[-59.32,-80.2],[-59.73,-80.34],[-59.83,-80.73],[-60.58,-80.95],[-62.94,-80.77]],[[-163.26,-78.72],[-162.39,-78.76],[-159.68,-79.4],[-159.0,-79.74],[-160.3,-79.84],[-161.87,-79.7],[-164.23,-79.32],[-164.2,-79.05]],[[-76.09,72.88],[-79.5,72.76],[-79.94,72.86],[-80.18,73.22],[-80.78,73.33],[-80.86,73.67],[-78.06,73.65],[-76.66,73.25]],[[-96.87,-71.85],[-96.38,-71.84],[-96.12,-71.9],[-96.98,-72.22],[-95.69,-72.06],[-95.53,-72.25],[-95.58,-72.41],[-96.08,-72.45],[-96.05,-72.58],[-98.16,-72.56],[-102.31,-72.08],[-100.22,-71.83],[-99.78,-72.04],[-98.62,-71.76],[-98.19,-71.82],[-98.17,-72.12],[-97.58,-71.88],[-97.47,-72.0],[-97.58,-72.1],[-97.35,-72.19]],[[-48.93,-1.48],[-49.17,-1.41],[-49.23,-1.6],[-49.51,-1.51],[-49.81,-1.79],[-50.6,-1.7],[-50.76,-1.24],[-50.58,-1.1],[-50.8,-0.91],[-50.65,-0.27],[-50.25,-0.12],[-48.39,-0.3]],[[152.01,-5.0],[152.08,-5.46],[151.52,-5.55],[151.23,-5.92],[150.43,-6.28],[149.65,-6.29],[148.34,-5.67],[148.43,-5.47],[149.83,-5.52],[150.09,-5.01],[150.18,-5.52],[150.95,-5.42],[151.33,-4.96],[151.67,-4.88],[151.59,-4.2],[152.41,-4.34],[152.35,-4.82]],[[110.45,18.75],[109.68,18.25],[108.7,18.54],[108.67,19.3],[109.31,19.9],[109.86,20.0],[110.46,20.0],[110.59,19.98],[110.6,20.0],[110.87,20.0],[110.94,19.95],[111.01,19.66],[110.56,19.14]],[[-95.75,68.9],[-95.27,68.83],[-96.6,68.46],[-98.9,68.93],[-99.25,68.86],[-99.56,69.03],[-98.5,69.31],[-98.55,69.57],[-98.04,69.46],[-98.3,69.69],[-97.89,69.86],[-96.3,69.34]],[[15.29,37.01],[15.11,36.69],[14.78,36.71],[14.14,37.1],[12.64,37.59],[12.44,37.82],[12.73,38.18],[12.9,38.03],[13.29,38.19],[13.79,37.98],[15.63,38.27],[15.23,37.78],[15.15,37.31]],[[23.12,77.99],[24.9,77.76],[22.8,77.28],[22.43,77.32],[22.69,77.55],[20.93,77.46],[20.87,77.57],[21.65,77.92],[20.23,78.48],[22.04,78.58],[22.3,78.23],[23.45,78.15]],[[143.33,52.7],[143.2,52.0],[141.68,52.0],[141.82,53.34],[142.14,53.5],[142.53,53.45],[142.71,53.9],[142.33,54.28],[142.69,54.42],[142.98,54.14],[142.92,53.79],[143.26,53.22]],[[9.56,39.17],[9.06,39.24],[8.97,38.96],[8.65,38.93],[8.42,39.21],[8.55,39.84],[8.41,39.92],[8.47,40.29],[8.19,40.65],[8.22,40.91],[8.57,40.85],[9.23,41.26],[9.46,41.15],[9.81,40.5],[9.64,40.27]],[[-67.48,-78.36],[-66.73,-78.38],[-69.25,-79.21],[-69.69,-79.44],[-69.73,-79.62],[-71.69,-79.57],[-71.78,-79.44],[-71.45,-79.13]],[[125.21,-9.4],[124.43,-10.15],[123.86,-10.34],[123.6,-10.27],[123.71,-9.61],[124.89,-8.97],[125.18,-8.65],[126.97,-8.32],[127.3,-8.42]],[[-94.7,74.64],[-96.6,75.06],[-95.67,75.53],[-94.65,75.62],[-93.59,75.23],[-93.46,74.86],[-93.63,74.66]],[[-94.93,78.08],[-96.99,77.81],[-97.66,78.09],[-96.94,78.15],[-98.05,78.33],[-98.32,78.48],[-98.06,78.56],[-98.34,78.75],[-97.38,78.78],[-94.92,78.39],[-95.33,78.23]],[[-75.4,67.37],[-76.86,67.24],[-77.08,67.32],[-77.31,67.71],[-76.69,68.25],[-75.87,68.34],[-75.1,68.2],[-75.09,67.63]],[[-53.75,69.26],[-54.18,69.4],[-53.66,69.47],[-53.83,69.54],[-54.92,69.71],[-54.79,69.95],[-54.32,69.94],[-54.83,70.13],[-54.37,70.32],[-53.3,70.21],[-52.05,69.81],[-51.9,69.6]],[[-110.19,77.78],[-110.12,77.62],[-110.68,77.45],[-112.18,77.34],[-113.16,77.53],[-113.28,77.81],[-111.21,78.09],[-109.62,78.07],[-110.81,77.8]],[[150.82,75.16],[150.58,74.92],[149.05,74.77],[146.15,75.2],[146.54,75.58],[146.8,75.37],[148.43,75.41],[148.47,75.27]],[[128.69,1.57],[128.7,1.11],[128.26,0.73],[128.9,0.22],[127.92,0.44],[127.98,-0.25],[128.43,-0.89],[128.05,-0.71],[127.69,-0.24],[127.61,0.85],[127.43,1.14],[127.63,1.84],[128.04,2.2],[127.89,1.83],[128.01,1.33],[127.63,0.94],[127.88,0.83],[128.16,1.32]],[[166.94,-22.09],[166.97,-22.32],[166.47,-22.26],[165.24,-21.53],[164.37,-20.74],[164.04,-20.17],[164.44,-20.28]],[[-125.86,-73.78],[-124.54,-73.74],[-124.04,-73.88],[-124.15,-73.94],[-123.8,-74.08],[-123.84,-74.23],[-125.09,-74.18],[-126.58,-73.67],[-127.21,-73.72],[-127.43,-73.45],[-127.27,-73.3],[-126.07,-73.31],[-125.28,-73.69]],[[48.81,80.35],[48.68,80.3],[48.98,80.16],[48.39,80.1],[46.64,80.3],[47.9,80.53],[49.09,80.52],[49.24,80.82],[50.12,80.92],[51.7,80.69]],[[-122.94,-74.3],[-122.62,-73.97],[-123.35,-73.84],[-123.01,-73.67],[-120.56,-73.76],[-120.27,-73.99],[-120.99,-74.16],[-121.0,-74.33]],[[130.81,-3.86],[129.84,-3.33],[129.51,-3.33],[129.47,-3.45],[128.86,-3.23],[128.52,-3.45],[128.13,-3.16],[127.92,-3.51],[127.88,-3.22],[128.2,-2.87],[129.17,-2.93],[129.48,-2.79],[130.38,-2.99],[130.77,-3.42]],[[140.66,73.45],[139.69,73.43],[140.38,73.48],[141.08,73.87],[141.93,73.91],[143.34,73.57],[143.49,73.25]],[[-106.61,73.7],[-105.32,73.77],[-104.65,73.61],[-104.55,73.47],[-104.79,73.17],[-105.34,72.91],[-106.92,73.48]],[[-152.22,57.58],[-152.41,57.45],[-152.94,57.5],[-152.68,57.35],[-153.27,57.23],[-153.73,57.05],[-153.64,56.96],[-153.97,56.77],[-154.07,56.82],[-153.79,56.99],[-154.24,57.14],[-154.38,57.1],[-154.18,57.01],[-154.34,56.92],[-154.71,57.37],[-154.12,57.65],[-153.69,57.31],[-153.84,57.64],[-153.69,57.66],[-153.91,57.79],[-153.81,57.88],[-153.49,57.73],[-153.22,57.8],[-153.16,57.97],[-152.85,57.9],[-152.89,57.77],[-152.43,57.83],[-152.48,57.7]],[[119.91,-8.86],[119.81,-8.62],[119.87,-8.42],[120.61,-8.24],[121.44,-8.58],[121.97,-8.46],[122.32,-8.63],[122.85,-8.3],[122.79,-8.13],[122.98,-8.15],[122.82,-8.6],[121.65,-8.9]],[[-177.82,71.07],[-179.51,70.92],[-180.0,70.99],[-180.0,71.54],[-178.44,71.54],[-177.5,71.22]],[[-60.7,45.77],[-60.46,45.97],[-60.73,45.96],[-60.3,46.31],[-59.87,46.16],[-59.83,45.97],[-60.67,45.59],[-61.28,45.57],[-61.45,45.72],[-61.41,46.17],[-60.87,46.8],[-60.41,47.0],[-60.33,46.74],[-60.49,46.27],[-61.11,45.94],[-60.87,45.98],[-61.09,45.75]],[[118.99,-8.34],[119.1,-8.71],[118.43,-8.86],[118.38,-8.67],[117.06,-9.1],[116.77,-8.96],[116.84,-8.53],[117.16,-8.37],[117.57,-8.43],[117.81,-8.71],[118.21,-8.65],[117.77,-8.28],[117.87,-8.1],[118.12,-8.12],[118.29,-8.36]],[[12.09,55.19],[12.05,54.82],[11.86,54.77],[11.65,55.19],[11.29,55.2],[10.98,55.72],[11.63,55.96],[11.82,55.7],[11.87,55.97],[12.53,56.08],[12.57,55.68],[12.22,55.47],[12.41,55.29]],[[125.74,11.05],[125.23,11.15],[125.03,11.34],[125.0,11.76],[124.45,12.15],[124.29,12.57],[125.24,12.53],[125.54,12.19],[125.46,11.95]],[[122.86,10.09],[122.82,10.5],[122.98,10.89],[123.51,10.92],[123.16,9.86],[123.32,9.32],[123.23,9.12],[122.99,9.06],[122.41,9.69],[122.43,9.9]],[[106.67,-3.07],[106.0,-2.82],[105.79,-2.18],[105.13,-2.04],[105.41,-1.61],[105.59,-1.53],[105.7,-1.73],[105.72,-1.53],[105.98,-1.54],[106.37,-2.46],[106.82,-2.57]],[[-132.17,55.48],[-132.51,55.59],[-132.63,55.47],[-131.98,55.21],[-132.02,54.73],[-133.12,55.33],[-132.96,55.4],[-133.03,55.59],[-133.68,55.79],[-133.32,55.84],[-133.29,56.02],[-133.76,56.0],[-133.53,56.15],[-133.57,56.34],[-133.2,56.32],[-133.1,56.09],[-132.6,55.9]],[[119.22,10.48],[119.31,10.97],[119.55,11.31],[119.69,10.5],[119.19,10.06],[118.78,9.92],[118.43,9.26],[117.22,8.37],[117.35,8.71]],[[-83.7,62.16],[-83.91,62.45],[-83.38,62.9],[-81.96,62.93],[-82.11,62.65],[-83.02,62.21]],[[-74.06,-41.82],[-73.53,-41.9],[-73.47,-42.47],[-73.79,-42.59],[-73.47,-42.99],[-73.75,-43.16],[-73.77,-43.35],[-74.11,-43.36],[-74.39,-43.23]],[[-26.22,70.45],[-26.6,70.55],[-28.04,70.51],[-27.62,70.91],[-26.62,70.88],[-25.82,71.04],[-25.43,70.92],[-25.35,70.69]],[[-76.85,17.97],[-77.2,17.71],[-77.77,17.88],[-78.34,18.29],[-77.87,18.52],[-76.96,18.4],[-76.35,18.15],[-76.3,17.88]],[[33.01,34.57],[32.45,34.73],[32.3,35.08],[32.88,35.18],[32.94,35.39],[33.61,35.35],[34.56,35.66],[33.94,35.29],[34.05,34.99],[33.7,34.97]],[[-155.83,20.28],[-155.2,19.99],[-154.8,19.52],[-155.68,18.97],[-155.88,19.07],[-156.05,19.75],[-155.82,20.01]],[[9.19,41.38],[8.81,41.59],[8.89,41.7],[8.62,41.93],[8.57,42.36],[8.81,42.61],[9.31,42.71],[9.42,43.02],[9.56,42.16]],[[177.85,-18.25],[177.38,-18.12],[177.25,-17.91],[177.62,-17.46],[178.19,-17.31],[178.59,-17.65],[178.67,-18.08]],[[122.77,10.82],[121.95,10.44],[122.1,11.64],[121.89,11.79],[121.96,11.9],[122.61,11.56],[122.84,11.6],[122.89,11.44],[123.16,11.54]],[[-111.17,78.39],[-111.52,78.27],[-113.29,78.33],[-110.62,78.76],[-109.5,78.58],[-109.34,78.41]],[[48.44,68.8],[48.32,69.27],[49.23,69.51],[50.27,69.19],[50.22,69.05],[50.09,69.13],[49.63,68.86]],[[70.32,-49.06],[70.56,-49.2],[70.39,-49.43],[69.76,-49.43],[70.31,-49.58],[70.12,-49.7],[69.15,-49.53],[68.99,-49.7],[68.78,-49.65],[68.88,-49.16],[68.77,-49.07],[69.0,-48.66],[69.14,-48.86],[69.05,-49.08],[69.31,-49.11],[69.59,-48.97],[69.64,-49.12],[69.41,-49.18]],[[54.07,80.81],[54.05,80.87],[54.72,81.12],[57.69,80.79],[55.88,80.63]],[[-169.55,63.37],[-168.72,63.31],[-169.68,62.96],[-170.53,63.38],[-171.52,63.33],[-171.82,63.48],[-171.65,63.73],[-171.03,63.59],[-170.17,63.64]],[[25.73,35.35],[25.79,35.12],[26.32,35.32],[26.17,35.02],[24.8,34.93],[24.71,35.09],[23.56,35.3],[23.74,35.66],[23.85,35.54],[24.17,35.6],[24.18,35.46]],[[166.73,-77.85],[166.22,-77.52],[166.63,-77.38],[166.41,-77.25],[166.72,-77.16],[167.46,-77.39],[169.35,-77.52],[168.52,-77.68],[167.39,-77.65]],[[138.77,-7.39],[138.99,-7.7],[138.79,-8.06],[138.3,-8.41],[137.69,-8.41],[137.83,-7.93],[138.19,-7.5]],[[121.52,12.58],[121.39,12.3],[121.16,12.24],[120.35,13.47],[121.2,13.43],[121.52,13.13]],[[-75.9,-73.33],[-76.1,-73.15],[-75.28,-73.05],[-75.73,-72.88],[-75.38,-72.82],[-74.34,-72.92],[-74.22,-73.0],[-74.67,-73.28],[-74.37,-73.46],[-74.57,-73.61]],[[-132.19,53.68],[-132.11,53.86],[-132.13,54.03],[-131.67,54.14],[-131.96,53.31],[-132.35,53.19],[-132.75,53.31],[-132.43,53.34],[-132.9,53.56],[-133.06,54.14],[-132.26,54.08],[-132.18,53.85],[-132.56,53.69]],[[-64.13,49.94],[-63.09,49.77],[-61.7,49.14],[-63.04,49.22],[-64.44,49.83]],[[-134.95,58.02],[-134.97,57.82],[-135.34,57.77],[-134.98,57.72],[-134.93,57.48],[-135.56,57.67],[-135.69,57.42],[-135.91,57.45],[-136.57,57.97],[-136.32,58.22],[-136.14,58.1],[-135.79,58.27],[-135.59,58.15],[-135.61,57.99],[-135.35,58.12]],[[-58.26,-51.42],[-57.98,-51.38],[-57.81,-51.52],[-57.96,-51.58],[-57.79,-51.64],[-58.68,-51.94],[-58.65,-52.1],[-59.2,-52.02],[-59.07,-52.17],[-59.4,-52.31],[-59.65,-52.13],[-59.57,-51.93],[-59.06,-51.69],[-58.92,-51.27],[-58.43,-51.32],[-58.51,-51.48],[-58.27,-51.57]],[[-44.75,82.4],[-44.86,82.08],[-46.75,82.35],[-47.35,82.6],[-46.4,82.69]],[[10.61,57.74],[10.44,57.56],[10.52,57.24],[10.3,57.0],[10.28,56.62],[10.93,56.44],[10.75,56.24],[10.32,56.21],[10.18,55.87],[10.0,55.85],[10.0,57.59]],[[59.65,80.43],[59.29,80.57],[59.72,80.84],[62.23,80.79],[62.08,80.62]],[[-74.76,-50.01],[-74.88,-49.73],[-74.72,-49.42],[-74.96,-49.53],[-75.07,-49.85],[-75.57,-49.7],[-75.34,-49.63],[-75.47,-49.36],[-75.09,-49.27],[-75.18,-49.08],[-74.79,-48.71],[-74.53,-48.81],[-74.46,-49.69],[-74.57,-49.99]],[[-68.9,-67.74],[-69.13,-67.45],[-68.34,-66.8],[-67.71,-66.63],[-67.97,-67.03],[-67.69,-67.15],[-68.24,-67.37],[-67.97,-67.45],[-68.09,-67.54]],[[120.8,-10.11],[120.44,-10.29],[119.6,-9.77],[119.09,-9.71],[118.96,-9.52],[119.94,-9.3]],[[59.5,69.87],[58.95,69.89],[58.47,70.27],[59.05,70.46],[60.48,69.89],[60.44,69.73],[59.64,69.72]],[[-93.84,77.45],[-95.99,77.48],[-96.28,77.63],[-95.48,77.79],[-93.13,77.66]],[[-66.14,17.95],[-67.14,17.97],[-67.26,18.36],[-67.06,18.52],[-65.88,18.44],[-65.63,18.38]],[[-68.05,-55.64],[-68.87,-55.45],[-68.89,-55.24],[-69.3,-55.17],[-69.24,-55.48],[-69.99,-55.13],[-69.88,-54.88],[-68.46,-54.96],[-68.61,-55.16],[-68.28,-55.26]],[[16.52,68.63],[15.98,68.4],[14.26,68.19],[15.41,68.62],[15.56,68.87],[15.48,69.04],[15.97,69.3],[16.11,69.22],[15.81,69.02],[15.93,68.73],[15.76,68.56],[16.33,68.88]],[[-103.04,75.92],[-103.77,75.89],[-103.99,75.93],[-103.8,76.04],[-104.41,76.11],[-102.73,76.31],[-102.01,75.94],[-102.58,75.78],[-103.24,75.82]],[[-165.59,59.91],[-166.15,59.76],[-167.44,60.21],[-166.18,60.4],[-165.73,60.31]],[[-75.13,-70.75],[-74.95,-70.59],[-74.59,-70.79],[-74.4,-70.58],[-73.55,-70.72],[-74.81,-71.01],[-76.27,-71.13],[-76.51,-70.99]],[[155.2,-6.31],[154.76,-5.93],[154.73,-5.44],[155.09,-5.62],[155.96,-6.69],[155.72,-6.86],[155.34,-6.72]],[[64.31,81.18],[64.8,81.2],[65.31,81.1],[65.44,80.93],[63.37,80.7],[62.52,80.82],[64.1,81.0]],[[-62.02,46.42],[-62.53,46.2],[-62.48,46.0],[-62.8,45.97],[-63.02,46.07],[-62.89,46.12],[-63.06,46.22],[-62.98,46.32],[-63.21,46.16],[-63.57,46.21],[-64.4,46.69],[-63.99,47.06],[-64.09,46.78],[-63.91,46.51]],[[126.69,-3.82],[126.41,-3.71],[126.06,-3.42],[126.03,-3.17],[126.86,-3.09],[127.23,-3.39],[127.23,-3.63]],[[152.19,-3.51],[150.75,-2.74],[150.83,-2.57],[152.03,-3.25],[153.02,-4.11],[153.13,-4.35],[152.89,-4.83],[152.6,-3.99]],[[55.72,81.19],[55.47,81.31],[57.72,81.56],[58.56,81.42],[57.86,81.37],[58.02,81.25]],[[-66.01,-79.62],[-65.58,-79.77],[-65.5,-79.95],[-66.32,-80.08],[-67.77,-79.59]],[[46.38,80.46],[44.9,80.61],[47.44,80.85],[48.45,80.81],[48.68,80.63],[47.78,80.76]],[[125.27,10.31],[125.14,10.19],[124.99,10.37],[125.03,10.03],[124.78,10.17],[124.79,10.78],[124.66,10.96],[124.45,10.92],[124.33,11.54],[124.64,11.31],[124.93,11.37]],[[-134.68,56.22],[-134.98,56.52],[-134.88,56.68],[-135.33,56.82],[-135.21,57.04],[-135.45,57.25],[-135.81,57.01],[-135.82,57.28],[-135.45,57.53],[-135.07,57.42],[-134.63,56.76]],[[-164.59,54.4],[-164.9,54.54],[-164.48,54.91],[-163.81,55.05],[-163.55,55.04],[-163.38,54.82],[-163.08,54.67],[-164.07,54.62]],[[-134.31,58.03],[-133.91,57.35],[-134.55,57.06],[-134.49,57.48],[-134.92,58.35],[-134.68,58.16],[-134.24,58.14],[-133.83,57.62]],[[-73.75,-45.27],[-74.1,-45.33],[-74.62,-44.65],[-73.9,-44.13],[-73.7,-44.27],[-74.0,-44.54]],[[180.0,71.54],[180.0,70.99],[178.79,70.82],[178.63,71.05]],[[179.93,-16.74],[179.42,-16.81],[179.2,-16.71],[178.71,-16.98],[178.5,-16.79],[178.58,-16.62],[180.0,-16.15],[179.57,-16.75],[179.93,-16.52]],[[-59.92,-51.97],[-60.25,-51.99],[-60.51,-52.19],[-60.96,-52.06],[-60.24,-51.77],[-60.58,-51.71],[-60.25,-51.64],[-60.57,-51.36],[-60.14,-51.48],[-59.32,-51.38]],[[-80.27,61.82],[-80.23,62.15],[-79.93,62.39],[-79.55,62.41],[-79.29,62.25],[-79.67,61.64]],[[-36.33,-54.25],[-35.8,-54.76],[-36.09,-54.87],[-36.89,-54.34],[-38.02,-54.01],[-36.7,-54.11]],[[-72.87,-54.13],[-72.96,-54.07],[-72.76,-53.86],[-73.04,-53.83],[-73.21,-53.99],[-73.31,-53.73],[-73.85,-53.55],[-73.45,-53.41],[-73.1,-53.51],[-73.05,-53.39],[-72.88,-53.58],[-72.46,-53.6],[-72.21,-53.81]],[[115.06,-8.57],[114.57,-8.35],[114.48,-8.12],[114.94,-8.19],[115.19,-8.07],[115.55,-8.21],[115.7,-8.41],[115.19,-8.84]],[[71.02,73.5],[71.63,73.17],[69.92,73.08],[70.15,73.44]],[[92.59,80.0],[93.8,79.9],[92.44,79.68],[91.07,79.98]],[[130.95,-11.93],[130.51,-11.62],[130.37,-11.21],[130.75,-11.38],[131.27,-11.19],[131.52,-11.42]],[[-131.76,55.17],[-131.85,55.42],[-131.62,55.83],[-131.24,55.95],[-130.97,55.67],[-131.01,55.38],[-131.19,55.21],[-131.47,55.37]],[[136.76,-36.03],[136.54,-35.89],[137.33,-35.59],[138.12,-35.85],[137.45,-36.07]],[[58.48,80.46],[59.26,80.34],[58.4,80.32],[57.8,80.1],[57.33,80.16],[57.01,80.47]],[[124.04,11.27],[124.0,10.4],[123.33,9.42],[123.39,9.97]],[[169.37,69.88],[169.43,69.83],[169.25,69.6],[168.92,69.57],[167.79,69.84],[168.2,70.01]],[[18.15,56.92],[18.29,57.08],[18.11,57.27],[18.14,57.56],[18.96,57.9],[19.08,57.84],[18.81,57.71],[18.91,57.4]],[[-90.17,77.59],[-89.69,77.34],[-90.09,77.21],[-90.99,77.33],[-91.19,77.48],[-91.02,77.64]],[[111.5,74.35],[111.88,74.36],[112.08,74.55],[113.39,74.4],[112.78,74.1]],[[-131.46,52.7],[-131.59,52.58],[-131.12,52.22],[-131.42,52.24],[-132.17,52.78],[-132.26,52.93],[-132.14,53.0],[-132.55,53.14],[-131.75,53.2],[-131.63,52.92],[-131.97,52.88]],[[-21.17,-74.13],[-22.04,-74.11],[-21.13,-73.94],[-20.58,-73.62],[-20.65,-74.1],[-20.42,-74.44],[-20.85,-74.44]],[[-61.65,10.72],[-60.92,10.84],[-61.01,10.13],[-61.91,10.07],[-61.5,10.27],[-61.48,10.6]],[[24.28,38.22],[24.59,38.12],[24.54,37.98],[24.21,38.12],[24.04,38.39],[22.87,38.87],[23.31,39.03],[24.21,38.5]],[[17.95,69.2],[16.81,69.07],[17.0,69.36],[17.36,69.38],[17.23,69.48],[17.5,69.6],[18.0,69.5],[18.08,69.4]],[[22.37,58.22],[22.0,57.93],[22.19,58.15],[21.85,58.3],[21.98,58.39],[21.86,58.5],[22.55,58.63],[23.32,58.45]],[[-71.95,-54.3],[-72.21,-54.05],[-72.0,-53.88],[-71.71,-53.92],[-71.02,-54.11],[-71.0,-54.25],[-71.14,-54.37]],[[-18.64,75.39],[-18.0,75.41],[-17.89,75.2],[-17.39,75.04],[-18.67,75.0],[-18.88,75.2]],[[-117.75,76.11],[-117.5,76.08],[-118.33,75.58],[-119.39,75.62]],[[-30.42,-80.01],[-32.0,-79.73],[-31.68,-79.63],[-30.99,-79.82],[-30.78,-79.65],[-29.61,-79.91]],[[-57.41,-64.3],[-57.29,-64.37],[-57.7,-64.29],[-57.91,-64.41],[-58.3,-64.31],[-58.02,-64.24],[-58.15,-64.1],[-58.44,-64.11],[-58.27,-63.92],[-57.83,-63.8],[-57.85,-64.05],[-57.48,-63.96],[-57.22,-64.22]],[[-75.76,-69.92],[-75.18,-69.74],[-74.44,-69.95],[-74.85,-70.18],[-75.76,-70.09]],[[10.29,55.61],[10.65,55.61],[10.82,55.32],[10.62,55.05],[10.0,55.16],[10.0,55.55]],[[-63.74,-64.83],[-64.27,-64.7],[-63.49,-64.26],[-63.23,-64.32],[-63.28,-64.57],[-62.84,-64.57]],[[159.85,-9.79],[159.63,-9.31],[160.35,-9.42],[160.8,-9.88]],[[-105.46,77.7],[-104.46,77.22],[-105.22,77.18],[-106.07,77.73]],[[-79.5,55.87],[-79.76,55.81],[-79.54,56.13],[-80.01,55.91],[-79.46,56.54],[-79.46,56.21],[-79.27,56.6],[-78.91,56.32],[-79.23,55.88],[-79.22,56.18]],[[107.61,-3.21],[107.56,-2.92],[107.67,-2.57],[107.84,-2.53],[108.29,-2.83],[108.06,-3.23]],[[134.44,-6.33],[134.15,-6.06],[134.34,-5.83],[134.21,-5.71],[134.57,-5.43],[134.75,-5.71],[134.68,-6.33]],[[97.41,0.95],[97.08,1.43],[97.36,1.54],[97.93,0.97],[97.82,0.56]],[[-160.94,-81.46],[-160.47,-81.59],[-163.95,-81.39],[-162.46,-81.31]],[[164.57,59.22],[164.66,58.97],[163.45,58.52],[163.76,59.02]],[[2.8,39.39],[2.7,39.54],[2.5,39.48],[2.37,39.61],[3.2,39.96],[3.15,39.79],[3.46,39.7],[3.15,39.33]],[[-90.76,-72.68],[-90.9,-72.82],[-90.78,-72.99],[-91.51,-73.2],[-91.36,-72.91],[-91.67,-72.62],[-90.95,-72.56]],[[57.21,81.02],[58.05,81.12],[58.62,81.04],[58.93,80.83],[58.29,80.76]],[[-100.0,79.88],[-100.12,80.03],[-99.02,80.11],[-98.77,79.85],[-98.95,79.72]],[[-166.31,53.7],[-167.52,53.28],[-167.81,53.32],[-166.74,53.71],[-167.07,53.78],[-167.04,53.94],[-166.23,53.93],[-166.55,53.73]],[[112.87,-6.9],[113.97,-6.87],[114.08,-6.99],[113.47,-7.22],[112.76,-7.14]],[[116.08,-8.74],[116.06,-8.44],[116.3,-8.24],[116.72,-8.34],[116.59,-8.89],[115.87,-8.74]],[[-91.48,-0.92],[-91.12,-0.56],[-91.43,-0.02],[-91.59,-0.01],[-91.49,0.11],[-91.31,0.09],[-90.8,-0.75],[-91.13,-1.02]],[[122.98,-5.19],[123.19,-5.33],[122.65,-5.66],[122.85,-4.62],[123.07,-4.39],[123.2,-4.82],[123.06,-4.75]],[[18.78,69.58],[18.06,69.6],[18.67,69.78],[19.13,70.24],[19.34,70.01],[19.61,70.02]],[[-78.44,24.63],[-78.24,24.65],[-78.16,25.2],[-77.74,24.71],[-77.74,24.5],[-78.04,24.29]],[[-103.92,75.39],[-103.64,75.16],[-104.31,75.03],[-104.89,75.15],[-104.47,75.41]],[[-133.33,56.83],[-133.16,56.5],[-133.6,56.46],[-133.68,56.8],[-133.98,57.01],[-133.07,56.97],[-132.96,56.68]],[[-73.49,68.0],[-73.41,67.79],[-74.37,67.79],[-74.75,67.98],[-74.38,68.09]],[[99.27,-1.63],[99.27,-1.74],[98.87,-1.66],[98.63,-1.26],[98.68,-0.97],[98.87,-0.92]],[[-81.14,53.21],[-80.71,52.79],[-82.01,53.01],[-81.85,53.19]],[[-128.9,52.67],[-129.18,52.96],[-129.03,53.28],[-128.55,52.94],[-128.51,52.52],[-128.68,52.29],[-128.75,52.76]],[[124.17,10.14],[124.58,10.03],[124.58,9.75],[124.36,9.63],[123.94,9.62],[123.82,9.82]],[[-104.36,76.33],[-104.6,76.58],[-104.07,76.67],[-103.03,76.43]],[[-68.07,-55.22],[-68.3,-54.98],[-67.25,-54.98],[-67.08,-55.15],[-67.34,-55.29]],[[-74.83,-47.85],[-74.59,-48.62],[-74.92,-48.63],[-75.23,-48.05]],[[-33.93,-79.32],[-36.6,-79.28],[-35.53,-79.09]],[[56.02,80.34],[57.12,80.32],[56.99,80.07],[55.72,80.1],[56.01,80.2]],[[53.32,12.53],[53.53,12.72],[54.51,12.55],[54.13,12.36],[53.6,12.34]],[[125.8,-7.98],[125.98,-7.66],[126.61,-7.57],[126.81,-7.72],[126.47,-7.95]],[[92.79,12.23],[92.86,13.36],[93.06,13.55],[92.89,12.94],[92.99,12.54],[92.7,11.51],[92.53,11.87]],[[131.56,-7.14],[131.7,-7.14],[131.62,-7.63],[131.33,-8.0],[131.11,-8.0],[131.26,-7.47]],[[-162.8,-82.86],[-161.64,-83.03],[-163.05,-83.1],[-163.74,-82.86]],[[-152.27,58.25],[-152.93,57.99],[-153.38,58.09],[-152.77,58.28],[-152.84,58.42],[-152.67,58.45],[-151.97,58.31],[-152.07,58.18]],[[158.46,-7.54],[159.43,-8.03],[159.84,-8.33],[159.88,-8.56],[159.64,-8.37],[158.78,-7.91]],[[77.78,72.31],[76.87,72.32],[77.58,72.63],[78.35,72.5]],[[-51.64,-1.34],[-51.94,-1.45],[-51.55,-0.65],[-51.25,-0.54],[-51.16,-0.67]],[[123.47,12.22],[123.16,11.93],[123.24,12.58],[123.91,12.17],[124.05,11.75]],[[-67.07,-79.27],[-67.43,-79.5],[-68.55,-79.44],[-68.03,-79.23]],[[161.37,-9.61],[160.87,-9.16],[160.6,-8.33],[160.75,-8.31],[161.0,-8.61],[160.94,-8.8]],[[167.2,-15.49],[166.76,-15.63],[166.57,-14.64],[166.81,-15.16],[167.03,-14.92]],[[-133.97,56.11],[-134.19,56.08],[-134.08,56.46],[-134.38,56.72],[-134.27,56.92],[-133.78,56.73]],[[124.42,-2.01],[124.33,-1.86],[124.42,-1.66],[124.66,-1.64],[125.15,-1.69],[125.31,-1.88]],[[137.46,54.87],[137.23,54.79],[137.58,55.2],[138.21,55.03],[137.72,54.66]],[[-3.01,-70.85],[-3.57,-70.7],[-2.09,-70.82],[-2.61,-71.14],[-2.83,-71.11]],[[122.37,-4.77],[122.7,-4.62],[122.76,-4.93],[122.56,-5.39],[122.31,-5.38]],[[161.54,-10.57],[161.3,-10.2],[162.11,-10.45],[162.37,-10.82]],[[136.95,-14.18],[136.89,-14.29],[136.34,-14.21],[136.42,-13.86],[136.66,-13.68],[136.91,-13.83],[136.75,-14.07]],[[141.01,74.0],[140.51,73.92],[140.18,74.0],[140.1,74.18],[141.04,74.24]],[[-78.6,69.37],[-78.23,69.3],[-78.85,68.92],[-79.41,68.92]],[[-56.38,-63.44],[-56.51,-63.33],[-55.59,-63.13],[-55.08,-63.32]],[[-18.66,79.72],[-19.14,79.85],[-17.47,80.03],[-17.4,79.94]],[[-75.16,-48.62],[-75.62,-48.76],[-75.56,-48.07],[-75.39,-48.02]],[[-72.84,-44.46],[-72.76,-44.55],[-72.99,-44.78],[-73.35,-44.83],[-73.45,-44.64],[-73.26,-44.35]],[[155.68,50.4],[156.1,50.77],[156.04,50.45],[155.79,50.2],[155.29,50.06],[155.2,50.26]],[[14.37,68.71],[15.04,69.0],[15.4,68.78],[15.22,68.62]],[[130.68,-0.08],[130.9,-0.42],[130.24,-0.21],[130.81,-0.0],[131.28,-0.15],[131.34,-0.29],[131.1,-0.33]],[[-114.28,78.0],[-113.62,77.81],[-114.29,77.72],[-115.03,77.97]],[[156.48,-6.61],[157.03,-6.89],[157.52,-7.37],[157.1,-7.32]],[[-78.26,63.24],[-78.54,63.42],[-77.88,63.47],[-77.53,63.27],[-77.94,63.11]],[[78.88,72.75],[78.63,72.85],[79.16,73.09],[79.54,72.92],[79.54,72.77]],[[22.06,58.94],[22.65,59.09],[23.01,58.83],[22.54,58.69]],[[16.16,-70.07],[15.56,-69.86],[15.91,-69.73],[16.57,-69.72]],[[21.99,70.66],[23.44,70.82],[23.07,70.59],[22.56,70.52]],[[-86.57,68.29],[-86.38,67.93],[-86.71,67.75],[-86.89,67.84],[-86.96,68.1]],[[-98.06,74.1],[-97.66,74.07],[-98.82,73.82],[-99.35,73.93]],[[-132.7,56.2],[-132.38,56.5],[-132.07,56.24],[-132.13,55.94]],[[134.17,-6.18],[134.54,-6.44],[134.2,-6.91],[134.06,-6.77]],[[166.86,-78.2],[167.5,-77.99],[167.64,-78.14],[166.28,-78.31],[166.05,-78.21],[166.11,-78.09]],[[-16.32,28.56],[-16.12,28.58],[-16.66,28.01],[-16.91,28.34]],[[26.69,-70.11],[26.86,-70.38],[26.01,-70.37],[25.98,-70.2]],[[167.52,-47.26],[167.8,-46.91],[167.78,-46.7],[167.96,-46.69],[168.26,-47.03]],[[-75.11,-51.79],[-74.82,-51.63],[-74.53,-51.99],[-74.69,-52.28]],[[-127.23,-74.58],[-127.52,-74.64],[-128.1,-74.47],[-128.13,-74.33],[-127.23,-74.43]],[[-101.0,77.74],[-102.08,77.69],[-102.48,77.84],[-101.64,77.89]],[[135.92,-1.18],[135.75,-0.82],[135.38,-0.65],[135.89,-0.73],[136.38,-1.09]],[[-61.15,-62.59],[-60.8,-62.48],[-59.85,-62.61],[-60.22,-62.75]],[[167.45,-16.55],[167.35,-16.15],[167.15,-16.08],[167.2,-15.89],[167.78,-16.34],[167.76,-16.52]],[[-19.06,76.69],[-18.73,76.64],[-18.58,76.04],[-19.09,76.43]],[[136.17,75.61],[135.95,75.41],[135.45,75.39],[135.61,75.77]],[[-62.61,-64.12],[-62.45,-64.01],[-62.06,-64.14],[-62.19,-64.37],[-62.78,-64.48],[-62.5,-64.25]],[[11.12,78.46],[10.56,78.9],[10.96,78.85],[11.26,78.54],[12.12,78.23]],[[-82.99,21.94],[-82.71,21.89],[-82.56,21.57],[-82.96,21.44],[-83.18,21.59],[-82.97,21.59]],[[52.74,71.18],[52.24,71.33],[52.78,71.4],[53.19,71.22],[53.12,70.98]],[[-89.77,76.78],[-89.73,76.51],[-90.16,76.52],[-90.52,76.79]],[[-77.51,26.85],[-77.94,26.9],[-77.53,26.9],[-77.07,26.53],[-77.25,25.9],[-77.4,26.02],[-77.22,26.36]],[[55.8,-21.34],[55.36,-21.27],[55.31,-20.9],[55.66,-20.91]],[[146.55,-2.21],[146.53,-2.13],[146.86,-1.95],[147.44,-2.01],[147.21,-2.18]],[[147.77,-39.87],[147.93,-39.73],[148.3,-39.99],[148.31,-40.17],[148.11,-40.26]],[[-61.78,-69.44],[-62.09,-69.73],[-62.57,-69.18]],[[101.26,-65.53],[100.98,-65.68],[100.27,-65.6],[100.88,-65.38]],[[-80.45,69.65],[-80.79,69.69],[-80.21,69.8],[-79.36,69.71],[-80.05,69.63],[-80.05,69.51]],[[161.62,69.59],[161.35,69.37],[161.51,68.93],[161.14,69.11],[161.11,69.47]],[[-168.69,53.23],[-168.38,53.28],[-168.29,53.5],[-167.8,53.48],[-169.07,52.86]],[[-75.29,-51.63],[-75.15,-51.28],[-74.57,-51.25],[-74.59,-51.39]],[[153.14,-24.81],[153.26,-24.73],[153.35,-25.06],[153.05,-25.78],[153.04,-25.19],[153.24,-24.92]],[[124.51,-8.14],[125.12,-8.2],[125.1,-8.35],[124.38,-8.42]],[[-158.11,21.32],[-158.27,21.59],[-157.96,21.7],[-157.64,21.31]],[[-146.96,60.29],[-147.54,59.87],[-147.87,59.83],[-147.18,60.36]],[[127.91,-1.44],[128.15,-1.66],[127.46,-1.7],[127.59,-1.35]],[[-149.79,-76.89],[-149.23,-77.12],[-150.79,-76.98]],[[-77.77,23.75],[-78.0,24.22],[-77.7,24.29],[-77.52,23.87]],[[123.27,-1.44],[123.17,-1.62],[123.15,-1.3],[122.89,-1.59],[122.83,-1.28],[123.21,-1.17],[123.24,-1.39],[123.43,-1.24],[123.55,-1.34],[123.45,-1.5]],[[166.28,55.31],[166.65,54.69],[165.99,55.19],[165.75,55.29]],[[11.26,54.95],[11.74,54.81],[11.77,54.68],[11.46,54.63],[11.04,54.77]],[[-174.17,52.42],[-174.02,52.33],[-174.34,52.08],[-175.3,52.02],[-174.26,52.27],[-174.41,52.3]],[[136.23,-1.89],[135.47,-1.59],[136.89,-1.8]],[[90.07,81.21],[91.57,81.14],[91.22,81.06],[89.98,81.11]],[[-1.31,60.0],[-1.33,60.0],[-1.29,60.15],[-1.66,60.26],[-1.37,60.33],[-1.55,60.52],[-1.3,60.61],[-1.29,60.47],[-1.05,60.44]],[[116.3,-3.87],[116.09,-4.05],[116.02,-3.61],[116.27,-3.25]],[[95.38,76.29],[96.61,76.26],[96.3,76.12],[95.31,76.21]],[[13.42,54.7],[13.73,54.32],[13.36,54.25],[13.18,54.51]],[[-84.12,65.77],[-84.47,66.09],[-83.23,65.72]],[[-58.34,-62.12],[-59.0,-62.21],[-58.4,-61.94],[-57.64,-62.0]],[[-73.14,-53.35],[-74.27,-53.08],[-74.71,-52.75]],[[26.11,39.08],[26.27,39.2],[26.07,39.1],[25.84,39.2],[26.35,39.38],[26.6,39.05]],[[-133.01,54.85],[-133.43,55.3],[-133.1,55.21],[-132.84,54.88],[-132.62,54.89],[-132.71,54.68]],[[130.34,-11.34],[130.61,-11.82],[130.08,-11.83]],[[-118.96,-73.81],[-118.88,-73.88],[-119.91,-74.08],[-119.66,-73.99],[-119.8,-73.81]],[[-76.75,69.4],[-76.67,69.35],[-77.0,69.14],[-77.32,69.19],[-77.34,69.4]],[[8.68,3.74],[8.91,3.76],[8.7,3.22],[8.44,3.29]],[[129.89,-1.99],[129.74,-1.87],[130.35,-1.69],[130.42,-1.97]],[[-113.71,76.71],[-114.84,76.79],[-113.89,76.89],[-113.52,76.83]],[[-3.44,-70.54],[-3.5,-70.49],[-2.95,-70.28],[-2.71,-70.32],[-2.74,-70.51]],[[-156.69,20.9],[-156.66,21.02],[-155.99,20.76],[-156.31,20.6]],[[55.76,26.81],[55.76,26.95],[56.28,26.95],[55.95,26.7],[55.31,26.59]],[[128.3,2.03],[128.22,2.3],[128.6,2.6],[128.55,2.1]],[[-130.98,-74.41],[-130.97,-74.52],[-131.18,-74.6],[-132.16,-74.43]],[[-15.4,28.15],[-15.39,27.87],[-15.56,27.75],[-15.81,27.89],[-15.68,28.15]],[[-78.99,26.69],[-78.71,26.6],[-78.6,26.8],[-77.92,26.69],[-78.67,26.51]],[[17.12,57.32],[16.43,56.24],[16.41,56.57]],[[172.49,52.94],[173.1,53.0],[173.44,52.85],[172.94,52.75]],[[-75.58,-48.86],[-75.12,-48.77],[-75.26,-49.07],[-75.58,-49.23]],[[-72.78,-69.65],[-72.96,-69.53],[-72.46,-69.45],[-71.99,-69.7]],[[124.42,13.87],[124.33,13.57],[124.18,13.53],[124.04,13.66],[124.19,14.06]],[[53.19,80.41],[53.85,80.27],[52.21,80.26]],[[-172.33,-13.47],[-172.22,-13.8],[-172.54,-13.79],[-172.78,-13.52]],[[127.46,-0.81],[127.33,-0.34],[127.68,-0.47],[127.6,-0.61],[127.88,-0.81]],[[28.09,36.07],[27.75,35.91],[27.72,36.17],[28.17,36.43]],[[-56.21,72.72],[-55.02,72.79],[-55.52,72.57]],[[39.19,-5.93],[39.31,-5.72],[39.56,-6.43],[39.18,-6.17]],[[96.21,76.99],[95.27,77.02],[95.42,77.06],[96.53,77.21]],[[-96.37,75.65],[-95.96,75.55],[-96.72,75.38],[-96.97,75.41]],[[-19.13,77.94],[-19.31,78.34],[-18.94,78.42],[-19.0,77.97]],[[90.87,22.48],[90.83,22.16],[90.6,22.05],[90.67,22.44],[90.5,22.84]],[[-13.93,28.25],[-14.33,28.06],[-14.49,28.1],[-14.23,28.22],[-13.89,28.74]],[[-50.68,69.85],[-51.2,69.53],[-51.35,69.85]],[[123.23,-8.53],[123.39,-8.28],[123.92,-8.27],[123.41,-8.59]],[[-70.44,62.73],[-70.27,62.58],[-70.77,62.6],[-71.13,62.88]],[[-19.03,81.83],[-19.61,82.08],[-19.31,82.12],[-18.66,81.85]],[[-74.31,-45.17],[-74.24,-45.65],[-74.68,-45.74]],[[-71.2,-54.89],[-71.44,-54.89],[-70.99,-54.87],[-70.8,-54.97],[-70.42,-54.91],[-70.28,-55.07],[-70.4,-55.17]],[[22.92,70.42],[23.55,70.62],[23.63,70.5],[23.27,70.3]],[[76.47,79.64],[77.59,79.5],[76.65,79.49],[76.07,79.63]],[[95.9,2.89],[96.46,2.36],[95.81,2.66],[95.77,2.85]],[[-49.88,0.3],[-49.7,0.22],[-49.92,-0.02],[-50.34,0.04]],[[-73.24,21.15],[-73.01,21.3],[-73.16,20.98],[-73.66,20.94],[-73.59,21.13]],[[51.43,79.92],[50.09,79.98],[50.94,80.09]],[[-84.94,66.01],[-84.6,65.63],[-84.78,65.57],[-85.17,65.94]],[[103.0,0.86],[103.01,0.71],[102.49,0.86],[102.51,1.09]],[[-64.67,61.59],[-64.86,61.35],[-65.43,61.65]],[[59.33,79.92],[58.92,79.98],[59.54,80.12],[59.91,79.99]],[[63.53,81.6],[62.11,81.68],[62.79,81.72],[63.77,81.66]],[[157.22,-8.26],[157.49,-7.97],[157.89,-8.57],[157.5,-8.26]],[[1.16,-70.38],[0.95,-70.09],[1.31,-70.02],[1.46,-70.14]],[[-65.85,-65.84],[-66.18,-65.87],[-65.97,-65.57],[-65.64,-65.55]],[[57.96,81.7],[57.91,81.72],[58.13,81.83],[59.36,81.76]],[[-74.84,-50.2],[-75.45,-50.34],[-75.33,-50.01]],[[123.42,-10.65],[122.83,-10.9],[122.85,-10.76],[123.37,-10.47]],[[-159.46,21.88],[-159.79,22.04],[-159.58,22.22],[-159.3,22.15]],[[150.44,-9.62],[150.44,-9.36],[150.79,-9.42],[150.81,-9.65]],[[79.1,80.81],[78.98,80.85],[79.81,80.98],[80.43,80.93]],[[-74.82,68.49],[-74.84,68.37],[-75.4,68.53],[-75.07,68.68]],[[-64.7,47.72],[-64.91,47.37],[-65.0,47.31],[-65.0,47.85]],[[-158.08,-82.11],[-158.99,-81.78],[-158.35,-81.9],[-157.83,-82.03]],[[-129.75,53.24],[-129.85,53.17],[-130.52,53.54],[-129.94,53.44]],[[144.14,-39.95],[143.9,-40.12],[143.86,-39.74],[144.0,-39.58]],[[33.1,80.23],[33.63,80.22],[32.53,80.12],[31.48,80.11]],[[150.44,-2.66],[150.24,-2.68],[149.96,-2.47],[150.23,-2.38],[150.45,-2.51]],[[-176.33,-44.05],[-176.57,-44.11],[-176.56,-43.85],[-176.85,-43.82],[-176.57,-43.72],[-176.18,-43.74],[-176.5,-43.86]],[[82.02,75.51],[82.22,75.35],[81.98,75.25],[81.58,75.33]],[[107.48,78.06],[106.42,78.14],[107.51,78.19],[107.7,78.13]],[[121.99,6.41],[121.81,6.61],[122.06,6.74],[122.32,6.6]],[[108.4,3.88],[108.18,3.65],[108.24,3.81],[108.0,4.04],[108.2,4.2]],[[-67.92,60.34],[-68.37,60.25],[-68.09,60.59],[-67.85,60.49]],[[-7.01,62.09],[-7.17,62.29],[-6.63,62.23],[-6.66,62.09],[-6.84,62.12],[-6.73,61.95]],[[28.85,78.97],[29.7,78.9],[27.89,78.85]],[[-177.95,51.92],[-177.64,51.83],[-177.93,51.62],[-178.19,51.88]],[[-94.5,75.99],[-94.3,75.79],[-94.75,75.77],[-94.84,75.95]],[[139.59,-16.4],[139.7,-16.51],[139.16,-16.74],[139.29,-16.47]],[[136.12,73.89],[135.39,74.25],[135.63,74.22],[136.26,73.98]],[[-77.06,63.45],[-77.36,63.59],[-77.13,63.68],[-76.65,63.5]],[[-78.85,76.11],[-79.05,75.87],[-79.7,75.88]],[[74.96,73.06],[74.64,72.86],[74.1,73.02]],[[-112.28,28.77],[-112.51,28.85],[-112.42,29.2],[-112.29,29.24]],[[104.25,1.1],[104.59,1.22],[104.65,0.96],[104.58,0.83]],[[57.66,-19.99],[57.78,-20.33],[57.38,-20.5]],[[167.3,-20.73],[167.4,-21.16],[167.07,-21.0],[167.19,-20.8],[167.06,-20.72]],[[19.8,60.08],[19.67,60.23],[19.85,60.22],[19.89,60.41],[20.26,60.26]],[[-116.51,-74.1],[-117.4,-74.12],[-116.15,-73.91]],[[101.71,2.08],[101.72,1.79],[101.47,1.76],[101.45,2.07]],[[-149.38,-17.52],[-149.15,-17.81],[-149.58,-17.73],[-149.64,-17.56]],[[-100.57,69.03],[-100.18,68.9],[-100.37,68.73],[-100.6,68.77]],[[131.07,-0.97],[130.97,-1.34],[130.67,-0.98]],[[-76.16,25.12],[-76.78,25.43],[-76.71,25.56],[-76.13,25.14],[-76.17,24.65]],[[26.16,38.3],[26.0,38.16],[25.85,38.57],[26.11,38.54]],[[-148.66,-76.72],[-148.32,-76.77],[-148.98,-76.85],[-149.47,-76.76]],[[4.37,-70.5],[4.07,-70.29],[4.5,-70.25],[4.62,-70.37]],[[-101.85,68.59],[-102.31,68.68],[-102.01,68.83],[-101.76,68.77]],[[85.65,-66.98],[85.31,-66.78],[85.81,-66.77],[85.94,-66.89]],[[169.71,-73.63],[169.48,-73.54],[169.74,-73.32],[169.96,-73.51]],[[149.15,76.66],[148.4,76.65],[148.72,76.75],[149.41,76.78]],[[-95.76,69.56],[-95.89,69.35],[-95.99,69.47],[-95.8,69.63],[-95.38,69.51],[-95.5,69.35]],[[-112.08,24.53],[-112.3,24.79],[-112.16,25.29]],[[-176.96,51.6],[-176.7,51.99],[-176.44,51.82]],[[137.82,71.59],[137.96,71.51],[137.71,71.42],[137.13,71.56]],[[150.78,-9.71],[151.08,-10.02],[151.3,-9.96],[151.23,-10.19],[150.96,-10.09]],[[-46.38,60.66],[-46.79,60.78],[-46.21,60.94]],[[20.35,38.22],[20.56,38.47],[20.78,38.09]],[[-53.54,71.04],[-53.96,71.13],[-53.58,71.3],[-53.44,71.19]],[[54.28,80.42],[53.81,80.48],[53.88,80.61],[54.41,80.54]],[[60.83,80.93],[60.06,80.98],[61.57,81.05]],[[126.02,-1.79],[126.33,-1.82],[125.43,-1.94],[125.52,-1.8]],[[-145.54,-75.69],[-146.15,-75.57],[-145.76,-75.51],[-145.24,-75.71]],[[-153.93,-80.03],[-155.75,-79.83],[-155.67,-79.77]],[[93.66,7.14],[93.82,7.24],[93.93,6.97],[93.83,6.75]],[[-133.35,55.56],[-133.28,55.5],[-133.65,55.27],[-133.74,55.5]],[[2.7,-70.62],[2.58,-70.53],[3.07,-70.38],[3.26,-70.45]],[[69.84,66.49],[69.47,66.72],[70.08,66.7]],[[86.61,74.99],[87.12,74.94],[86.93,74.83],[86.33,74.94]],[[119.9,12.31],[120.34,12.08],[120.31,12.01],[120.01,12.01]],[[72.06,-70.5],[72.08,-70.61],[71.66,-70.5],[71.71,-70.28]],[[-95.27,-72.65],[-94.57,-72.47],[-94.43,-72.61]],[[121.04,6.1],[121.41,5.96],[121.29,5.87],[120.93,5.9]],[[43.49,-11.86],[43.45,-11.91],[43.23,-11.75],[43.3,-11.37]],[[-96.71,72.95],[-97.09,73.0],[-97.01,73.16],[-96.65,73.1]],[[-78.2,69.74],[-77.97,69.64],[-78.85,69.48]],[[104.45,-0.19],[104.54,0.02],[105.01,-0.28]],[[25.06,40.0],[25.45,40.03],[25.36,39.81],[25.13,39.83]],[[169.29,-18.99],[168.99,-18.87],[169.02,-18.64],[169.26,-18.76]],[[-55.39,-61.07],[-54.67,-61.12],[-55.3,-61.25]],[[-60.93,14.76],[-60.84,14.44],[-61.06,14.47],[-61.01,14.6],[-61.22,14.8]],[[-17.9,77.86],[-17.64,77.78],[-17.95,77.64],[-18.22,77.67]],[[121.87,13.57],[122.11,13.46],[122.0,13.2],[121.83,13.33]],[[-9.1,70.85],[-8.34,71.14],[-7.98,71.12]],[[-25.18,37.84],[-25.19,37.76],[-25.73,37.76],[-25.85,37.89]],[[102.47,1.51],[102.5,1.33],[102.08,1.5],[102.04,1.63]],[[-131.51,55.26],[-131.23,54.9],[-131.41,54.89],[-131.59,55.03]],[[-160.8,55.15],[-160.84,55.34],[-160.55,55.38],[-160.48,55.2]],[[-147.08,-76.99],[-147.12,-76.87],[-146.16,-76.95]],[[126.92,4.29],[126.71,4.02],[126.72,4.42],[126.81,4.54]],[[112.39,76.64],[112.66,76.51],[112.53,76.45],[112.0,76.6]],[[-67.54,-67.79],[-67.74,-67.66],[-67.42,-67.59],[-67.15,-67.65]],[[-80.15,-3.01],[-80.27,-3.0],[-80.22,-2.75],[-79.91,-2.73]],[[125.7,10.07],[125.67,9.89],[125.49,10.12],[125.65,10.44]],[[168.32,-17.54],[168.58,-17.7],[168.4,-17.81],[168.16,-17.71]],[[-50.44,-0.01],[-50.62,0.05],[-50.37,0.59]],[[-60.94,-70.53],[-60.45,-70.54],[-60.49,-70.65],[-60.74,-70.71]],[[-13.48,29.01],[-13.86,28.87],[-13.79,29.06],[-13.45,29.15]],[[-23.44,15.01],[-23.5,14.92],[-23.79,15.08],[-23.7,15.27]],[[58.64,20.34],[58.88,20.68],[58.95,20.52],[58.66,20.2]],[[166.25,-50.54],[166.24,-50.85],[165.89,-50.81]],[[-6.18,-70.59],[-6.44,-70.45],[-5.95,-70.43],[-5.89,-70.55]],[[-64.03,11.0],[-63.89,11.17],[-63.82,11.0],[-63.99,10.88],[-64.4,10.98]],[[-75.33,-50.77],[-75.44,-50.74],[-75.43,-50.48],[-75.16,-50.5]],[[-75.32,23.67],[-74.85,22.87],[-75.22,23.17],[-75.13,23.27]],[[-56.26,-63.17],[-56.61,-63.05],[-56.49,-62.98],[-56.05,-63.05]],[[-132.76,56.51],[-132.95,56.57],[-132.84,56.79],[-132.6,56.64]],[[152.72,-9.17],[152.52,-9.01],[152.81,-8.97],[153.0,-9.11]],[[150.0,45.85],[150.0,46.03],[150.55,46.21]],[[156.67,-7.94],[156.5,-7.64],[156.56,-7.57],[156.81,-7.72]],[[-90.53,-0.58],[-90.27,-0.48],[-90.19,-0.66],[-90.33,-0.77]],[[104.47,-0.33],[104.59,-0.47],[104.36,-0.66],[104.3,-0.39]],[[39.67,-4.93],[39.87,-4.91],[39.75,-5.44]],[[168.14,-21.45],[168.12,-21.62],[167.88,-21.58],[167.82,-21.39]],[[103.14,-65.19],[103.4,-65.45],[102.79,-65.24]],[[48.35,29.78],[48.22,29.6],[48.08,29.8],[48.18,29.98]],[[-146.56,60.48],[-146.1,60.41],[-146.6,60.27]],[[109.51,-1.28],[109.43,-1.24],[109.48,-0.99],[109.75,-1.15]],[[-64.82,62.56],[-64.42,62.49],[-64.66,62.38],[-64.96,62.46]],[[1.41,38.86],[1.22,38.9],[1.35,39.08],[1.62,39.04]],[[-177.06,51.9],[-177.18,51.7],[-177.67,51.7]],[[-50.93,-0.33],[-51.04,-0.23],[-50.84,-0.05],[-50.65,-0.11]],[[160.08,-11.49],[160.58,-11.8],[160.44,-11.81],[159.98,-11.54]],[[-125.2,50.04],[-125.36,50.31],[-125.26,50.42],[-125.09,50.27]],[[179.28,51.37],[178.65,51.64],[178.91,51.62],[179.42,51.4]],[[13.2,68.09],[13.54,68.25],[14.12,68.25]],[[-16.32,-72.7],[-16.52,-72.53],[-16.36,-72.46],[-16.1,-72.68]],[[3.87,39.96],[3.85,40.06],[4.23,40.03],[4.32,39.9]],[[14.47,44.97],[14.48,44.62],[14.3,44.94],[14.36,45.17]],[[-32.38,-79.53],[-31.93,-79.57],[-32.34,-79.67],[-32.58,-79.66]],[[103.07,1.01],[103.17,0.87],[102.7,1.05],[102.79,1.17]],[[-97.4,26.82],[-97.39,27.2],[-97.18,26.11]],[[124.24,-8.2],[124.3,-8.23],[124.07,-8.55],[123.93,-8.45]],[[73.84,-53.11],[73.47,-53.18],[73.25,-52.98]],[[-132.78,56.25],[-133.04,56.34],[-132.9,56.45],[-132.63,56.41]],[[-45.96,-60.57],[-45.5,-60.55],[-45.17,-60.73]],[[-113.2,29.3],[-113.16,29.03],[-113.59,29.57]],[[100.47,-3.33],[100.2,-2.79],[100.25,-2.78],[100.45,-3.0]],[[-61.56,16.05],[-61.71,15.98],[-61.79,16.3],[-61.58,16.23]],[[154.82,49.65],[154.9,49.63],[154.81,49.31],[154.61,49.29]],[[-55.86,-63.41],[-55.72,-63.49],[-55.96,-63.58],[-56.24,-63.47]],[[122.09,12.35],[122.01,12.11],[121.92,12.33],[122.15,12.65]],[[23.83,70.53],[23.66,70.68],[23.78,70.75],[24.08,70.65]],[[75.57,73.54],[76.05,73.55],[75.83,73.46],[75.34,73.43]],[[26.59,78.81],[27.01,78.7],[26.73,78.65],[26.46,78.72]],[[-71.43,-70.27],[-71.34,-70.32],[-71.68,-70.44],[-71.8,-70.29]],[[-61.17,16.26],[-61.52,16.23],[-61.51,16.48]],[[14.81,44.98],[14.69,44.96],[14.44,45.1],[14.57,45.22]],[[-60.78,-63.9],[-60.97,-63.85],[-60.71,-63.67],[-60.56,-63.7]],[[147.87,-5.75],[147.79,-5.49],[148.05,-5.61],[148.06,-5.76]],[[137.06,54.93],[136.71,54.96],[137.0,55.09],[137.18,55.1]],[[-153.3,57.0],[-153.37,57.05],[-153.29,57.19],[-152.91,57.14]],[[144.65,13.43],[144.88,13.61],[144.94,13.57],[144.74,13.26]],[[-49.71,-0.14],[-49.83,-0.09],[-49.5,0.08],[-49.37,0.0]],[[98.52,-0.38],[98.4,-0.58],[98.32,-0.0]],[[-101.23,76.58],[-101.61,76.6],[-100.27,76.73]],[[14.68,55.1],[14.77,55.3],[15.13,55.14]],[[-64.64,-54.9],[-64.76,-54.83],[-63.82,-54.73]],[[-17.19,32.87],[-16.69,32.76],[-17.02,32.66]],[[-71.43,77.39],[-72.49,77.39],[-72.09,77.47]],[[-61.48,15.53],[-61.46,15.63],[-61.28,15.53],[-61.38,15.23]],[[6.52,0.07],[6.47,0.23],[6.69,0.4],[6.66,0.12]],[[128.02,-3.6],[128.33,-3.52],[128.19,-3.74],[127.93,-3.68]],[[-107.89,67.44],[-107.95,67.32],[-108.15,67.43],[-108.13,67.63]],[[-126.65,49.75],[-126.64,49.61],[-126.95,49.74],[-126.83,49.87]],[[138.59,-8.37],[138.56,-8.31],[138.8,-8.17],[138.9,-8.39]],[[-25.34,17.09],[-25.03,17.18],[-24.98,17.09],[-25.17,16.95]],[[120.17,5.33],[120.25,5.26],[119.96,5.08],[119.83,5.13]],[[163.74,-74.71],[164.21,-74.61],[163.98,-74.83]],[[120.44,-6.18],[120.48,-5.78],[120.55,-5.97],[120.49,-6.46]],[[92.37,10.55],[92.35,10.75],[92.51,10.9],[92.5,10.55]],[[122.04,-5.44],[121.98,-5.46],[121.81,-5.26],[121.91,-5.07]],[[164.69,-67.56],[164.68,-67.26],[164.82,-67.33],[164.92,-67.45]],[[106.27,78.21],[106.02,78.22],[106.46,78.34],[106.68,78.26]],[[150.11,-9.36],[150.21,-9.21],[150.36,-9.35],[150.33,-9.52]],[[26.82,37.81],[27.06,37.71],[26.84,37.64],[26.58,37.72]],[[148.33,-40.31],[148.47,-40.43],[148.35,-40.5],[148.06,-40.36]],[[96.93,-66.06],[97.02,-66.16],[96.31,-66.19]],[[25.32,71.05],[26.15,71.04],[25.76,70.95]],[[122.99,-4.15],[123.02,-3.98],[123.25,-4.04],[123.14,-4.23]],[[44.53,-12.22],[44.5,-12.36],[44.22,-12.17],[44.41,-12.09]],[[99.99,-2.77],[100.01,-2.51],[100.2,-2.68],[100.13,-2.82]],[[-57.24,-64.57],[-57.45,-64.49],[-56.89,-64.33]],[[-10.34,51.8],[-10.0,52.06],[-10.0,51.83]],[[153.31,-11.36],[153.76,-11.59],[153.38,-11.56]],[[20.73,70.07],[20.41,70.12],[20.49,70.2],[20.79,70.22]],[[68.67,-72.1],[68.84,-72.17],[68.67,-72.28],[68.41,-72.3]],[[-172.86,60.51],[-172.23,60.3],[-173.07,60.49],[-172.92,60.61]],[[168.48,-16.79],[168.46,-16.84],[168.18,-16.8],[168.2,-16.59]],[[178.33,-18.93],[178.49,-18.97],[178.16,-19.12],[177.96,-19.12]],[[-79.69,56.33],[-80.09,56.21],[-80.01,56.32],[-79.61,56.46]],[[16.68,43.12],[16.38,43.21],[16.52,43.23],[17.19,43.13]],[[-12.72,-72.19],[-12.96,-72.06],[-12.79,-72.01],[-12.53,-72.14]],[[102.43,0.99],[102.38,0.96],[102.26,1.4],[102.44,1.23]],[[-157.32,1.97],[-157.18,1.74],[-157.58,1.9],[-157.37,1.95],[-157.49,2.03]],[[-149.38,-77.28],[-148.93,-77.39],[-149.44,-77.37],[-149.66,-77.3]],[[177.33,51.84],[177.25,51.9],[177.56,52.11],[177.65,52.06]],[[-50.25,0.59],[-50.06,0.64],[-50.04,0.52],[-50.26,0.36]],[[112.96,-25.78],[112.95,-25.53],[112.98,-25.52],[113.18,-26.05]],[[169.22,-19.48],[169.25,-19.34],[169.49,-19.54],[169.44,-19.65]],[[129.59,-7.92],[129.61,-7.8],[129.81,-7.82],[129.78,-8.05]],[[10.88,33.69],[10.72,33.74],[10.75,33.89],[11.02,33.82]],[[121.82,14.96],[121.84,15.04],[122.05,14.97],[121.93,14.74]],[[157.04,-8.12],[156.96,-7.94],[157.1,-7.86],[157.19,-8.08]],[[-73.97,-73.38],[-74.15,-73.32],[-73.54,-73.12]],[[-78.71,56.21],[-78.91,56.13],[-78.8,56.38],[-78.67,56.44]],[[19.85,39.67],[20.1,39.38],[19.65,39.73],[19.93,39.77]],[[-24.09,16.62],[-24.03,16.57],[-24.32,16.49],[-24.39,16.66]],[[10.83,64.84],[10.74,64.87],[11.13,64.98],[11.18,64.84]],[[39.96,15.89],[40.18,15.64],[40.41,15.63],[39.98,15.61]],[[10.62,54.85],[10.95,55.16],[10.92,55.06],[10.77,54.8]],[[-101.24,69.57],[-101.0,69.46],[-101.27,69.39],[-101.36,69.54]],[[151.82,46.79],[151.72,46.85],[152.29,47.14]],[[-61.06,13.92],[-60.91,14.09],[-60.9,13.82],[-61.06,13.78]],[[24.96,37.69],[24.7,37.96],[24.79,37.99],[24.96,37.9]],[[123.13,-8.25],[123.34,-8.27],[123.3,-8.4],[123.03,-8.4]],[[158.01,-8.76],[157.88,-8.67],[158.0,-8.51],[158.13,-8.56]],[[168.18,-16.35],[167.93,-16.23],[168.16,-16.08]],[[-161.13,58.67],[-160.72,58.8],[-160.92,58.58]],[[99.82,-2.28],[99.85,-2.37],[99.61,-2.26],[99.57,-2.03]],[[-89.42,-0.91],[-89.6,-0.91],[-89.42,-0.72],[-89.27,-0.7]],[[-157.25,21.23],[-156.71,21.16],[-156.86,21.06]],[[-91.65,-0.28],[-91.46,-0.26],[-91.4,-0.42],[-91.53,-0.48]],[[-65.13,61.94],[-64.85,61.78],[-64.93,61.73],[-65.17,61.8]],[[161.55,-9.63],[161.55,-9.77],[161.41,-9.68],[161.41,-9.37]],[[132.85,-5.99],[133.14,-5.32],[133.12,-5.58]],[[103.82,1.45],[104.0,1.37],[103.82,1.27],[103.65,1.33]],[[-60.79,-71.04],[-60.95,-70.97],[-60.61,-70.92],[-60.54,-71.04]],[[-17.86,28.49],[-17.93,28.84],[-17.74,28.79]],[[-69.0,12.14],[-69.16,12.38],[-68.83,12.16],[-68.8,12.05]],[[41.8,16.78],[41.86,17.0],[41.95,16.75],[42.17,16.71],[42.1,16.64]],[[-100.32,70.49],[-100.68,70.65],[-100.54,70.67],[-100.28,70.59]],[[-28.45,38.41],[-28.55,38.52],[-28.4,38.55],[-28.15,38.45]],[[-27.3,38.66],[-27.39,38.77],[-27.13,38.79],[-27.08,38.64]],[[-130.7,53.95],[-130.45,54.09],[-130.24,53.96]],[[122.68,10.5],[122.54,10.42],[122.54,10.61],[122.73,10.71]],[[45.18,-12.98],[45.12,-12.98],[45.04,-12.7],[45.22,-12.75]],[[119.96,11.67],[119.86,11.95],[119.92,11.98],[120.07,11.86]],[[-90.78,-0.16],[-90.55,-0.28],[-90.62,-0.36],[-90.81,-0.33]],[[14.9,44.61],[15.24,44.35],[15.04,44.39],[14.74,44.7]],[[24.65,40.58],[24.52,40.69],[24.72,40.79],[24.77,40.62]],[[-22.75,16.22],[-22.68,16.11],[-22.88,15.99],[-22.92,16.15]],[[-52.12,70.87],[-52.15,70.9],[-51.97,70.98],[-51.68,70.86]],[[-50.51,2.03],[-50.42,2.16],[-50.29,1.98],[-50.4,1.89]],[[48.38,-66.81],[48.29,-66.75],[48.64,-66.7],[48.79,-66.77]],[[-86.98,20.49],[-86.76,20.58],[-86.81,20.47],[-86.99,20.27]],[[166.02,-10.66],[166.16,-10.69],[165.9,-10.85],[165.86,-10.7]],[[84.68,74.51],[84.87,74.52],[84.71,74.4],[84.39,74.45]],[[-37.05,65.72],[-36.95,65.66],[-37.19,65.53],[-37.22,65.7]],[[132.68,-5.91],[132.63,-5.61],[132.7,-5.61],[132.8,-5.79]],[[-173.99,52.12],[-173.02,52.08],[-173.46,52.04]],[[-120.95,75.79],[-121.24,75.75],[-121.04,75.9],[-120.89,75.93]],[[-73.62,-44.75],[-73.66,-44.83],[-73.82,-44.65],[-73.69,-44.55]],[[126.0,9.93],[126.07,10.06],[126.17,9.8],[126.05,9.76]],[[117.06,7.26],[117.26,7.35],[117.24,7.18],[117.08,7.12]],[[-12.61,7.47],[-12.95,7.57],[-12.62,7.64]],[[18.8,74.49],[19.27,74.46],[19.1,74.35]],[[25.53,37.2],[25.59,37.15],[25.46,36.93],[25.36,37.07]],[[-159.92,55.27],[-159.84,55.18],[-160.23,54.92]],[[-48.54,-27.57],[-48.41,-27.4],[-48.41,-27.57],[-48.55,-27.81]],[[-115.23,28.37],[-115.18,28.04],[-115.35,28.1]],[[-67.27,-55.76],[-67.56,-55.72],[-67.55,-55.68],[-67.37,-55.59]],[[-171.45,-14.05],[-171.73,-14.05],[-172.05,-13.86]],[[-74.25,62.62],[-74.63,62.71],[-74.56,62.73],[-74.02,62.66]],[[-87.32,70.1],[-86.52,70.02],[-86.73,69.98]],[[151.14,-8.57],[151.12,-8.8],[151.0,-8.52],[151.12,-8.42]],[[-66.82,-66.31],[-66.87,-66.29],[-66.78,-66.11],[-66.59,-66.18]],[[12.96,68.02],[13.12,68.05],[13.07,67.93],[12.82,67.82]],[[127.82,-8.19],[127.79,-8.12],[128.1,-8.13],[128.02,-8.26]],[[-67.52,-66.9],[-67.59,-66.88],[-67.43,-66.74],[-67.26,-66.84]],[[50.57,25.81],[50.47,26.23],[50.59,26.24]],[[-59.65,13.3],[-59.59,13.32],[-59.43,13.15],[-59.61,13.1]],[[149.55,-1.47],[149.58,-1.35],[149.73,-1.43],[149.76,-1.59]],[[-139.07,-9.85],[-139.17,-9.77],[-139.02,-9.7],[-138.83,-9.74]],[[12.46,66.19],[12.62,66.18],[12.58,66.07],[12.33,66.04]],[[103.55,-0.23],[103.76,-0.32],[103.61,-0.38],[103.46,-0.36]],[[91.04,22.11],[91.08,22.52],[91.18,22.28]],[[127.1,-0.41],[127.19,-0.26],[127.29,-0.28],[127.19,-0.52]],[[35.82,65.18],[35.84,65.0],[35.56,65.09]],[[-24.52,14.93],[-24.39,15.04],[-24.3,14.93],[-24.39,14.82]],[[-63.46,-64.8],[-63.18,-64.74],[-63.32,-64.86],[-63.56,-64.91]],[[-105.13,-72.99],[-104.54,-73.17],[-104.66,-73.21]],[[92.33,-65.81],[92.25,-65.74],[92.5,-65.7],[92.6,-65.81]],[[151.24,-23.53],[151.26,-23.76],[151.03,-23.53]],[[-165.89,54.21],[-165.69,54.1],[-166.06,54.05]],[[19.6,70.27],[20.09,70.1],[19.9,70.07]],[[117.63,4.12],[117.71,4.26],[117.92,4.05]],[[96.85,76.2],[96.74,76.21],[96.84,76.34],[97.05,76.3]],[[-147.36,-76.62],[-146.79,-76.63],[-146.91,-76.71]],[[160.25,-9.01],[160.41,-9.14],[160.28,-9.17],[160.11,-9.08]],[[156.33,50.64],[156.17,50.73],[156.46,50.86]],[[147.13,-5.19],[147.21,-5.25],[147.18,-5.43],[147.03,-5.34]],[[93.49,18.87],[93.74,18.87],[93.69,18.68]],[[132.48,-11.04],[132.58,-10.97],[132.63,-11.17],[132.59,-11.3]],[[162.3,-66.4],[162.31,-66.25],[162.61,-66.48]],[[-128.45,52.39],[-128.36,52.78],[-128.25,52.78]],[[-180.0,-16.79],[-179.86,-16.69],[-179.82,-16.77],[-180.0,-16.96]],[[-17.92,27.85],[-17.89,27.81],[-17.98,27.65],[-18.14,27.73]],[[93.71,19.56],[93.95,19.41],[93.82,19.3]],[[125.51,3.46],[125.47,3.73],[125.54,3.67],[125.64,3.48]],[[162.72,-75.6],[162.97,-75.57],[162.79,-75.7],[162.59,-75.67]],[[37.68,-46.82],[37.89,-46.9],[37.81,-46.96],[37.61,-46.95]],[[-64.44,60.3],[-64.84,60.5],[-64.65,60.51]],[[-79.15,68.34],[-78.83,68.27],[-79.06,68.18]],[[27.14,35.41],[27.07,35.6],[27.22,35.82]],[[-95.27,74.52],[-95.85,74.58],[-95.66,74.64]],[[179.63,52.03],[179.78,51.97],[179.65,51.88],[179.5,51.93]],[[22.13,60.36],[22.42,60.3],[22.36,60.17]],[[67.22,69.58],[67.34,69.53],[67.26,69.44],[67.05,69.47]],[[124.44,11.7],[124.62,11.55],[124.61,11.49],[124.43,11.53]],[[26.09,37.63],[26.35,37.67],[26.2,37.57],[25.98,37.53]],[[20.99,37.71],[20.82,37.66],[20.62,37.86]],[[-139.14,69.65],[-138.88,69.59],[-139.13,69.54],[-139.26,69.58]],[[-17.32,28.12],[-17.26,28.2],[-17.1,28.11],[-17.23,28.01]],[[147.31,-43.5],[147.15,-43.5],[147.1,-43.41],[147.23,-43.33]],[[157.21,-8.57],[157.38,-8.42],[157.41,-8.48],[157.33,-8.65]],[[-165.6,54.13],[-165.65,54.25],[-165.55,54.28],[-165.41,54.2]],[[123.54,9.13],[123.49,9.22],[123.65,9.28],[123.71,9.13]],[[-147.35,-76.15],[-147.42,-76.07],[-146.69,-76.25]],[[107.37,77.35],[107.68,77.27],[107.41,77.24],[107.3,77.24]],[[55.24,80.33],[55.48,80.27],[55.2,80.23],[55.05,80.23]],[[83.41,74.04],[82.82,74.09],[83.62,74.09]],[[-77.71,21.92],[-77.92,22.09],[-77.63,22.05]],[[89.14,77.23],[89.68,77.28],[89.51,77.19]],[[-44.57,-2.78],[-44.48,-2.72],[-44.5,-2.94],[-44.6,-3.04]],[[117.49,-8.18],[117.67,-8.15],[117.67,-8.19],[117.53,-8.37]],[[-107.94,66.86],[-108.09,67.01],[-107.97,67.0],[-107.81,67.0]],[[-122.75,48.24],[-122.63,48.38],[-122.54,48.29],[-122.7,48.23],[-122.37,47.94]],[[27.21,36.9],[27.35,36.87],[27.15,36.78],[26.95,36.73]],[[119.56,-8.55],[119.39,-8.74],[119.43,-8.45]],[[98.75,-66.37],[98.95,-66.42],[98.75,-66.48],[98.6,-66.38]],[[168.12,-15.68],[168.16,-15.46],[168.27,-15.89]],[[122.44,12.43],[122.42,12.46],[122.6,12.49],[122.6,12.29]],[[-81.69,7.42],[-81.6,7.33],[-81.86,7.48],[-81.75,7.62]],[[18.74,80.3],[18.16,80.29],[18.29,80.36]],[[-45.26,-23.94],[-45.45,-23.9],[-45.3,-23.73]],[[168.0,-15.28],[167.84,-15.48],[167.67,-15.45]],[[16.65,43.0],[17.19,42.92],[16.85,42.9]],[[-124.31,49.67],[-124.14,49.51],[-124.65,49.76]],[[-80.35,25.3],[-80.26,25.35],[-80.38,25.14],[-80.58,24.95]],[[-1.17,60.6],[-1.09,60.72],[-0.99,60.69],[-1.03,60.53]],[[-61.66,57.52],[-61.64,57.42],[-62.01,57.55]],[[-118.4,29.11],[-118.37,29.19],[-118.25,29.04],[-118.29,28.9]],[[-151.51,-77.27],[-150.36,-77.35],[-150.47,-77.37]],[[123.37,12.7],[122.96,13.11],[123.04,13.11]],[[72.45,-7.22],[72.5,-7.29],[72.49,-7.38],[72.43,-7.44],[72.35,-7.26]],[[53.8,24.14],[53.63,24.17],[53.83,24.26],[53.93,24.14]],[[-175.08,-21.13],[-175.08,-21.16],[-175.16,-21.26],[-175.32,-21.1]],[[69.22,-49.07],[69.17,-48.88],[69.37,-48.89]],[[119.64,73.12],[120.26,73.09],[120.01,73.04]],[[-59.06,-62.24],[-58.84,-62.3],[-59.06,-62.35],[-59.17,-62.3]],[[-73.28,18.95],[-72.8,18.78],[-72.82,18.71]],[[-149.3,-76.92],[-148.44,-76.98],[-148.6,-77.01]],[[-61.72,12.19],[-61.61,12.22],[-61.63,12.05],[-61.76,12.05]],[[29.84,69.91],[30.06,69.84],[29.77,69.77]],[[-53.98,49.66],[-54.29,49.6],[-54.28,49.71]],[[163.16,-66.82],[163.09,-66.7],[163.24,-66.71],[163.28,-66.88]],[[76.25,73.56],[76.76,73.45],[76.08,73.52]],[[69.8,-71.89],[69.92,-71.92],[69.79,-72.05],[69.69,-71.97]],[[-118.39,33.42],[-118.3,33.31],[-118.45,33.32],[-118.55,33.48]],[[-147.89,60.3],[-147.69,60.49],[-147.66,60.35]],[[-54.62,49.62],[-54.54,49.62],[-54.79,49.5],[-54.86,49.58]],[[8.29,63.69],[8.81,63.77],[8.79,63.7]],[[-59.4,-62.37],[-59.35,-62.41],[-59.53,-62.45],[-59.66,-62.35]],[[-10.36,52.21],[-10.0,52.23],[-10.0,52.14]],[[24.54,38.79],[24.49,38.98],[24.56,38.94],[24.67,38.81]],[[-75.73,24.69],[-75.3,24.15],[-75.5,24.14],[-75.41,24.27]],[[-27.96,38.64],[-27.78,38.56],[-28.09,38.62],[-28.31,38.74]],[[-90.18,69.36],[-90.3,69.26],[-90.49,69.37]],[[-150.87,-76.74],[-150.08,-76.74],[-150.23,-76.78]],[[100.34,5.41],[100.26,5.27],[100.19,5.28],[100.25,5.47]],[[-61.86,17.01],[-61.89,17.1],[-61.82,17.17],[-61.69,17.05]],[[123.71,12.61],[123.78,12.37],[123.74,12.4],[123.59,12.63]],[[-10.09,53.41],[-10.12,53.55],[-10.0,53.57],[-10.0,53.4]],[[150.67,59.16],[150.73,59.1],[150.59,59.02],[150.47,59.03]],[[21.3,60.48],[21.21,60.6],[21.27,60.64],[21.44,60.48]],[[-2.95,-71.21],[-3.4,-71.12],[-3.19,-71.09]],[[-127.92,51.59],[-127.94,51.46],[-128.15,51.63]],[[-78.96,8.44],[-78.88,8.46],[-78.84,8.35],[-78.92,8.23]],[[-79.52,51.95],[-79.64,52.01],[-79.27,52.09]],[[-111.71,24.35],[-112.01,24.53],[-111.86,24.54]],[[-56.26,46.86],[-56.35,46.8],[-56.38,47.09]],[[-90.49,69.22],[-90.77,69.29],[-90.66,69.37]],[[50.95,81.11],[50.37,81.12],[50.59,81.17]],[[102.2,-5.29],[102.41,-5.4],[102.29,-5.48]],[[154.7,-5.38],[154.63,-5.44],[154.63,-5.01]],[[-104.44,68.45],[-105.05,68.56],[-104.91,68.58]],[[-76.04,23.6],[-76.01,23.67],[-75.66,23.45]],[[50.0,44.94],[50.02,45.04],[50.11,45.08],[50.1,44.88]],[[-44.32,-23.21],[-44.36,-23.17],[-44.24,-23.07],[-44.13,-23.14]],[[127.21,-0.62],[127.26,-0.62],[127.29,-0.8],[127.16,-0.76]],[[168.19,-15.2],[168.17,-15.39],[168.13,-15.32],[168.1,-15.02]],[[166.49,-20.71],[166.58,-20.41],[166.67,-20.45]],[[22.91,36.22],[22.95,36.38],[23.1,36.25]],[[-157.05,20.91],[-156.81,20.83],[-156.91,20.74]],[[-60.62,-63.02],[-60.74,-62.95],[-60.64,-62.9],[-60.5,-62.97]],[[-73.85,22.73],[-73.84,22.54],[-74.28,22.18],[-73.94,22.48]],[[-129.17,53.11],[-129.31,53.12],[-129.24,53.33]],[[100.07,79.7],[100.3,79.67],[99.92,79.6]],[[175.51,-36.18],[175.55,-36.33],[175.35,-36.22]],[[-103.12,78.13],[-103.27,78.17],[-102.79,78.22]],[[146.34,-18.4],[146.3,-18.48],[146.1,-18.25]],[[-100.02,68.95],[-100.25,69.05],[-100.15,69.13]],[[-78.18,22.32],[-78.27,22.42],[-78.15,22.43],[-78.06,22.31]],[[-6.68,61.41],[-6.93,61.63],[-6.74,61.57]],[[136.94,-15.71],[137.01,-15.59],[137.06,-15.66],[137.09,-15.78]],[[104.14,1.17],[104.07,0.99],[103.94,1.05]],[[-97.13,27.78],[-97.06,27.82],[-97.38,27.24]],[[12.47,55.02],[12.55,54.97],[12.12,54.91]],[[-77.71,63.95],[-77.97,63.99],[-77.56,64.02]],[[153.44,-27.41],[153.52,-27.42],[153.45,-27.71]],[[10.53,55.78],[10.55,55.99],[10.66,55.88]],[[48.19,-13.26],[48.31,-13.2],[48.34,-13.4]],[[31.56,46.26],[31.51,46.37],[31.64,46.27],[32.15,46.15]],[[126.07,-2.37],[126.04,-2.47],[125.92,-1.97]],[[136.38,-11.58],[136.18,-11.68],[136.27,-11.58],[136.48,-11.47]],[[-67.61,-55.89],[-67.85,-55.84],[-67.76,-55.82],[-67.51,-55.84]],[[-48.5,-26.22],[-48.6,-26.41],[-48.67,-26.29]],[[100.17,-66.13],[100.29,-66.11],[100.26,-66.22],[100.08,-66.19]],[[-68.29,12.17],[-68.37,12.3],[-68.22,12.23],[-68.25,12.03]],[[-62.32,-62.87],[-62.66,-63.07],[-62.53,-62.92]],[[153.38,-27.05],[153.47,-27.04],[153.42,-27.33]],[[-61.33,-69.86],[-61.11,-69.96],[-61.31,-69.98]],[[121.88,-0.5],[121.66,-0.53],[121.75,-0.41]],[[-152.52,58.48],[-152.64,58.54],[-152.4,58.62]],[[-172.47,52.39],[-172.31,52.33],[-172.54,52.26]],[[173.62,52.39],[173.4,52.4],[173.78,52.5]],[[21.15,63.2],[21.08,63.28],[21.42,63.25]],[[115.3,-6.99],[115.22,-6.91],[115.55,-6.94]],[[-60.95,-51.95],[-61.15,-51.84],[-61.02,-51.79]],[[-54.05,-61.14],[-54.02,-61.14],[-54.07,-61.3],[-54.19,-61.25]],[[120.01,10.57],[119.79,10.46],[119.76,10.55]],[[-69.22,58.97],[-69.35,58.96],[-69.3,59.14]],[[36.88,25.38],[36.5,25.65],[36.53,25.69]],[[25.15,37.11],[25.28,37.14],[25.28,37.07],[25.13,37.0]],[[19.13,57.98],[19.33,57.96],[19.14,57.86]],[[-62.81,67.03],[-62.87,67.06],[-62.4,67.18]],[[-119.98,33.97],[-120.11,33.9],[-120.25,34.01]],[[-74.27,22.71],[-74.31,22.84],[-74.18,22.76],[-74.06,22.72]],[[-61.27,13.29],[-61.14,13.36],[-61.17,13.16]],[[12.55,66.0],[12.78,65.99],[12.51,65.9]],[[158.18,6.8],[158.13,6.94],[158.29,6.95]],[[-128.97,52.46],[-129.26,52.8],[-129.19,52.79]],[[11.09,57.33],[11.17,57.32],[11.01,57.23],[10.93,57.31]],[[-119.81,33.97],[-119.92,34.07],[-119.68,34.03],[-119.57,34.05]],[[14.35,35.98],[14.57,35.85],[14.44,35.82]],[[25.16,37.55],[25.0,37.68],[25.23,37.63]],[[-170.12,57.24],[-170.26,57.14],[-170.39,57.2]],[[-129.41,53.02],[-129.51,53.18],[-129.45,53.17],[-129.31,52.99]],[[-64.77,17.79],[-64.58,17.75],[-64.89,17.7]],[[-130.93,54.48],[-130.96,54.5],[-130.91,54.63],[-130.81,54.54]],[[16.63,43.27],[16.42,43.32],[16.89,43.31]],[[129.54,-0.14],[129.55,-0.19],[129.37,-0.07],[129.31,0.05]],[[103.24,0.7],[103.28,0.54],[103.14,0.55]],[[107.6,21.22],[107.4,21.09],[107.45,21.24]],[[14.68,44.77],[14.67,44.82],[14.75,44.84],[14.86,44.71]],[[121.7,-10.56],[122.0,-10.45],[121.98,-10.53]],[[-123.14,48.51],[-123.16,48.61],[-123.11,48.61],[-122.99,48.47]],[[180.0,-16.96],[179.93,-17.0],[179.9,-16.96],[180.0,-16.79]],[[7.89,63.35],[7.8,63.41],[8.14,63.43]],[[125.78,7.13],[125.77,6.91],[125.68,7.07]],[[-60.98,56.02],[-61.2,56.06],[-61.09,56.14]],[[-60.12,43.95],[-59.73,44.0],[-59.79,43.94]],[[-91.83,29.49],[-92.01,29.61],[-91.88,29.64]],[[-153.47,57.91],[-153.52,57.96],[-153.35,57.93],[-153.27,57.82]],[[66.41,70.62],[66.44,70.77],[66.46,70.7],[66.56,70.54]],[[-94.0,-72.82],[-93.76,-72.91],[-93.97,-72.92]],[[91.41,22.48],[91.46,22.62],[91.55,22.43]],[[123.48,-1.68],[123.53,-1.5],[123.62,-1.63]],[[-15.96,11.6],[-15.92,11.59],[-15.9,11.47],[-16.02,11.48]],[[39.6,-7.94],[39.91,-7.65],[39.9,-7.73]],[[166.73,-45.73],[166.53,-45.7],[166.69,-45.62]],[[167.44,-14.17],[167.6,-14.18],[167.54,-14.31]],[[-6.67,61.77],[-6.88,61.9],[-6.66,61.86]],[[25.92,40.24],[25.98,40.18],[25.67,40.14]],[[-16.02,11.89],[-15.99,11.88],[-16.04,11.76],[-16.15,11.88]],[[5.0,60.2],[4.96,60.45],[5.05,60.39]],[[-169.72,52.79],[-169.99,52.83],[-169.82,52.88]],[[55.38,-4.61],[55.46,-4.56],[55.54,-4.79]],[[-70.07,12.55],[-70.04,12.61],[-69.97,12.57],[-69.9,12.42]],[[130.81,-0.77],[130.91,-0.78],[130.4,-0.92]],[[23.33,58.65],[23.36,58.58],[23.06,58.61]],[[97.59,76.6],[97.34,76.63],[97.38,76.71]],[[167.44,54.86],[168.08,54.51],[167.68,54.7]],[[-6.56,62.22],[-6.55,62.36],[-6.41,62.26]],[[-147.91,60.09],[-148.27,60.05],[-148.23,60.11]],[[-140.24,-8.8],[-140.06,-8.8],[-140.07,-8.91]],[[-22.99,16.81],[-22.9,16.84],[-22.92,16.61]],[[105.81,2.9],[105.72,2.86],[105.69,3.06]],[[-61.07,8.95],[-60.92,9.07],[-60.85,9.0]],[[117.08,8.07],[117.03,7.81],[116.97,7.89]],[[143.58,-8.39],[143.59,-8.48],[143.37,-8.42]],[[-57.1,-63.84],[-57.68,-63.81],[-57.44,-63.79]],[[-64.62,47.75],[-64.68,47.75],[-64.66,47.86],[-64.53,47.81]],[[-83.12,66.28],[-82.93,66.26],[-83.06,66.2],[-83.22,66.34]],[[-93.08,61.94],[-92.99,61.89],[-93.08,61.84],[-93.2,61.92]],[[7.3,4.42],[7.14,4.4],[7.23,4.53]],[[-176.14,52.0],[-176.18,52.06],[-176.08,52.1],[-176.02,52.0]],[[86.23,-66.73],[86.65,-66.72],[86.54,-66.77]],[[131.18,-8.13],[130.78,-8.35],[130.83,-8.27]],[[173.81,-40.79],[173.96,-40.71],[173.91,-40.86]],[[21.82,60.38],[21.83,60.47],[21.91,60.44],[21.98,60.36]],[[-159.55,55.23],[-159.53,55.06],[-159.65,55.07]],[[-97.75,74.51],[-97.29,74.58],[-97.36,74.53]],[[136.12,-13.78],[136.22,-13.66],[136.28,-13.79]],[[145.88,-4.67],[146.0,-4.54],[146.05,-4.64]],[[-109.22,-27.1],[-109.43,-27.17],[-109.39,-27.07]],[[-73.13,22.46],[-72.75,22.33],[-72.78,22.29]],[[-132.36,-74.41],[-132.86,-74.46],[-132.83,-74.42]],[[139.49,-16.99],[139.57,-17.09],[139.42,-17.13]],[[4.92,61.2],[4.96,61.08],[4.8,61.08]],[[134.81,-1.04],[134.89,-0.94],[135.0,-1.03]],[[11.08,54.53],[11.28,54.42],[11.13,54.42]],[[-73.79,-43.88],[-74.14,-43.87],[-74.14,-43.82]],[[134.53,7.36],[134.65,7.71],[134.63,7.5]],[[1.41,38.67],[1.4,38.71],[1.44,38.77],[1.57,38.66]],[[-131.12,52.1],[-131.1,52.15],[-131.01,52.1],[-131.08,51.98]],[[121.52,19.36],[121.53,19.27],[121.47,19.27],[121.37,19.36]],[[-78.01,22.17],[-78.0,22.3],[-77.97,22.24],[-77.84,22.15]],[[103.39,0.87],[103.5,0.72],[103.43,0.65]],[[53.19,24.29],[53.45,24.37],[53.38,24.28]],[[128.45,-3.51],[128.56,-3.59],[128.39,-3.64]],[[-23.25,15.26],[-23.14,15.32],[-23.12,15.17]],[[49.59,80.14],[49.56,80.16],[50.32,80.17]],[[-38.67,-12.88],[-38.61,-12.92],[-38.78,-13.12]],[[121.89,18.99],[121.99,18.96],[121.86,18.82]],[[-0.77,60.81],[-0.83,60.68],[-0.94,60.75]],[[11.8,65.68],[12.0,65.68],[11.9,65.6]],[[152.64,-3.04],[152.65,-3.22],[152.54,-3.1]],[[-10.09,54.16],[-10.06,54.26],[-10.0,54.26],[-10.0,54.13]],[[-80.04,59.87],[-79.9,59.85],[-80.17,59.76]],[[24.33,36.66],[24.36,36.74],[24.53,36.68]],[[-68.2,69.58],[-68.22,69.62],[-67.75,69.63]],[[53.09,39.09],[53.1,38.76],[53.05,38.9]],[[120.21,13.82],[120.27,13.68],[120.1,13.78]],[[-65.3,10.97],[-65.21,10.91],[-65.27,10.88],[-65.41,10.94]],[[-54.23,47.44],[-54.33,47.41],[-54.13,47.65]],[[82.33,74.13],[82.71,74.09],[82.61,74.06]],[[-60.17,-51.27],[-60.08,-51.34],[-60.25,-51.4]],[[58.72,81.31],[58.61,81.34],[59.37,81.33]],[[119.83,11.38],[119.73,11.43],[119.86,11.53]],[[-144.35,60.0],[-144.24,60.02],[-144.61,59.81]],[[91.86,21.71],[91.93,21.72],[91.95,21.51]],[[-61.4,47.64],[-61.91,47.28],[-61.77,47.26],[-62.01,47.23]],[[117.68,3.41],[117.65,3.25],[117.56,3.33]],[[-7.07,62.07],[-7.42,62.14],[-7.24,62.15]],[[85.12,-66.52],[85.33,-66.61],[85.22,-66.64]],[[-25.07,16.87],[-24.94,16.92],[-24.89,16.82]],[[124.34,73.93],[124.65,73.89],[124.54,73.85]],[[-28.61,38.55],[-28.84,38.6],[-28.7,38.64]],[[-123.52,48.75],[-123.58,48.93],[-123.47,48.87]],[[-123.69,49.1],[-123.37,48.89],[-123.54,48.95]],[[125.23,10.12],[125.29,9.93],[125.16,10.06]],[[159.18,-9.13],[159.04,-9.07],[159.13,-8.99]],[[111.31,2.44],[111.33,2.77],[111.38,2.71]],[[169.83,-20.14],[169.9,-20.19],[169.86,-20.24],[169.74,-20.2]],[[147.3,-43.16],[147.35,-43.08],[147.43,-43.24]],[[154.06,-11.42],[154.02,-11.35],[154.24,-11.34]],[[105.12,-6.61],[105.26,-6.52],[105.25,-6.64]],[[136.6,-11.38],[136.53,-11.44],[136.78,-11.01]],[[-31.26,39.5],[-31.14,39.48],[-31.18,39.36]],[[26.33,36.51],[26.27,36.6],[26.46,36.59]],[[158.95,-54.58],[158.85,-54.75],[158.9,-54.51]],[[106.74,-2.93],[106.91,-2.93],[106.87,-3.03]],[[-94.86,29.25],[-95.09,29.14],[-94.83,29.34]],[[-10.06,53.96],[-10.27,53.98],[-10.0,54.0],[-10.0,53.92]],[[155.47,50.91],[155.64,50.91],[155.64,50.82]],[[167.39,-13.79],[167.48,-13.71],[167.55,-13.81]],[[-108.97,67.98],[-108.89,67.9],[-109.1,67.92]],[[122.94,7.36],[122.8,7.32],[122.82,7.43]],[[-26.3,-58.38],[-26.26,-58.49],[-26.42,-58.44]],[[-160.33,55.34],[-160.34,55.26],[-160.52,55.33]],[[25.69,40.43],[25.45,40.48],[25.57,40.52]],[[-122.9,48.71],[-122.77,48.65],[-122.89,48.59]],[[143.25,-8.49],[143.21,-8.42],[143.61,-8.68]],[[51.74,-46.33],[51.83,-46.44],[51.7,-46.43]],[[108.84,-1.66],[108.8,-1.57],[108.96,-1.56]],[[105.6,-10.46],[105.71,-10.43],[105.7,-10.56]],[[-78.8,-33.65],[-78.99,-33.66],[-78.89,-33.58]],[[26.0,36.94],[26.06,36.9],[25.86,36.79]],[[-74.43,24.07],[-74.55,23.97],[-74.53,24.11]],[[116.39,-3.64],[116.33,-3.54],[116.42,-3.46]],[[-162.82,54.49],[-162.55,54.4],[-162.64,54.38]],[[-80.44,27.85],[-80.17,27.2],[-80.26,27.38]],[[-16.19,11.04],[-16.24,11.11],[-16.09,11.2]],[[142.2,-10.59],[142.27,-10.7],[142.19,-10.76]],[[-96.76,28.2],[-96.4,28.38],[-96.41,28.34]],[[-86.26,16.43],[-86.63,16.3],[-86.56,16.36]],[[-62.66,17.22],[-62.84,17.37],[-62.79,17.4]],[[-81.13,19.35],[-81.11,19.31],[-81.4,19.28]],[[20.55,38.58],[20.69,38.84],[20.72,38.8]],[[24.4,37.65],[24.29,37.53],[24.32,37.68]],[[-65.48,18.17],[-65.29,18.13],[-65.5,18.1]],[[124.52,-15.42],[124.52,-15.27],[124.61,-15.36]],[[-78.7,22.53],[-78.28,22.46],[-78.39,22.45]],[[123.5,-10.19],[123.33,-10.34],[123.33,-10.26]],[[-134.59,58.24],[-134.66,58.29],[-134.31,58.23]],[[-62.04,-39.17],[-62.09,-39.09],[-61.91,-39.14]],[[-74.75,-43.54],[-74.66,-43.6],[-74.67,-43.61],[-74.81,-43.63]],[[-154.32,56.57],[-154.11,56.6],[-154.12,56.54]],[[115.35,-20.75],[115.43,-20.67],[115.39,-20.87]],[[154.13,48.9],[154.23,48.89],[154.08,48.79]],[[-74.12,-51.91],[-74.48,-51.73],[-74.36,-51.75]],[[160.45,70.93],[160.72,70.82],[160.65,70.81]],[[152.89,76.12],[152.56,76.14],[152.64,76.17]],[[130.47,-0.49],[130.68,-0.47],[130.63,-0.53]],[[-110.97,18.72],[-111.06,18.78],[-110.99,18.86]],[[-160.23,21.8],[-160.05,22.0],[-160.08,21.91]],[[179.31,-17.94],[179.34,-18.11],[179.25,-18.03]],[[-126.12,49.37],[-126.06,49.26],[-126.19,49.28]],[[-61.84,17.6],[-61.85,17.71],[-61.75,17.66]],[[-75.26,-47.76],[-74.93,-47.72],[-74.92,-47.76]],[[-125.03,50.13],[-124.99,50.22],[-124.91,50.08]],[[-78.4,60.81],[-78.24,60.82],[-78.67,60.72]],[[166.86,-11.58],[166.93,-11.67],[166.81,-11.68]],[[-111.14,26.0],[-111.22,25.84],[-111.18,26.04]],[[-169.79,-19.04],[-169.9,-19.14],[-169.95,-19.07]],[[-154.68,56.44],[-154.77,56.42],[-154.46,56.6]],[[41.09,-2.04],[41.14,-2.07],[40.96,-2.17]],[[-118.59,33.01],[-118.56,33.03],[-118.35,32.83]],[[12.52,55.61],[12.62,55.68],[12.67,55.6]],[[-16.39,19.85],[-16.34,19.87],[-16.44,19.61]],[[107.06,20.82],[107.03,20.75],[106.91,20.82]],[[-106.54,21.68],[-106.53,21.53],[-106.61,21.56]],[[93.38,8.02],[93.44,7.88],[93.37,7.88]],[[-151.41,-16.77],[-151.36,-16.86],[-151.49,-16.86]],[[-60.89,-68.76],[-61.01,-68.71],[-60.66,-68.77]],[[120.64,-7.12],[120.63,-7.02],[120.75,-7.06]],[[125.2,-14.47],[125.13,-14.64],[125.09,-14.59]],[[-61.8,-63.97],[-62.04,-64.08],[-62.02,-64.03]],[[131.88,-7.17],[131.75,-7.12],[131.92,-7.1]],[[-162.43,54.93],[-162.26,54.98],[-162.23,54.93]],[[-72.62,20.01],[-72.64,19.99],[-72.96,20.06]],[[-170.8,52.55],[-170.83,52.6],[-170.68,52.7]],[[-66.55,-55.27],[-66.64,-55.23],[-66.52,-55.17]],[[43.79,-12.31],[43.86,-12.37],[43.66,-12.34]],[[-71.83,21.79],[-71.85,21.84],[-71.64,21.79]],[[145.43,-38.31],[145.49,-38.35],[145.34,-38.42]],[[8.48,39.07],[8.42,38.97],[8.36,39.04]],[[-79.72,57.52],[-79.81,57.44],[-79.82,57.54]],[[-79.58,56.64],[-79.58,56.78],[-79.51,56.77]],[[-91.54,18.76],[-91.82,18.68],[-91.59,18.78]],[[7.33,1.6],[7.41,1.7],[7.45,1.63]],[[93.73,7.36],[93.64,7.26],[93.6,7.32]],[[122.18,14.05],[122.17,14.01],[121.96,14.16]],[[19.58,60.14],[19.52,60.18],[19.63,60.25]],[[10.42,42.71],[10.11,42.79],[10.13,42.81]],[[15.14,43.91],[14.87,44.17],[14.95,44.12]],[[155.86,-7.04],[155.84,-7.1],[155.68,-7.09]],[[25.4,37.42],[25.31,37.41],[25.35,37.51]],[[133.57,-4.25],[133.62,-4.3],[133.33,-4.17]],[[124.71,9.24],[124.81,9.14],[124.78,9.08]],[[123.15,-8.48],[122.89,-8.59],[123.03,-8.49]],[[-79.63,22.81],[-79.58,22.81],[-79.35,22.64]],[[52.66,45.52],[52.68,45.41],[52.6,45.43]],[[142.3,-10.14],[142.34,-10.19],[142.22,-10.24]],[[-169.47,56.59],[-169.77,56.61],[-169.76,56.64]],[[112.65,-5.73],[112.73,-5.75],[112.7,-5.85]],[[-170.69,-14.26],[-170.57,-14.27],[-170.82,-14.31]],[[167.09,-15.69],[167.12,-15.62],[167.23,-15.65]],[[21.83,60.14],[21.7,60.11],[21.7,60.17]],[[93.48,8.02],[93.49,8.22],[93.53,8.21]],[[-77.56,25.03],[-77.27,25.04],[-77.35,25.01]],[[-174.07,-18.64],[-173.97,-18.57],[-173.92,-18.61]],[[127.47,-7.58],[127.36,-7.65],[127.38,-7.57]],[[49.82,-17.09],[50.02,-16.7],[49.94,-16.9]],[[159.59,-8.38],[159.69,-8.51],[159.64,-8.52]],[[128.53,-7.13],[128.63,-7.07],[128.67,-7.11]],[[-148.1,60.92],[-147.94,60.88],[-147.93,60.83]],[[-39.01,-13.42],[-38.91,-13.4],[-38.9,-13.47]],[[-25.16,36.94],[-25.2,37.0],[-25.08,37.02]],[[-96.9,28.12],[-96.86,28.13],[-97.04,27.9]],[[93.01,19.92],[93.02,19.83],[92.91,20.09]],[[-90.38,-1.29],[-90.42,-1.34],[-90.52,-1.3]],[[97.33,2.05],[97.11,2.22],[97.23,2.16]],[[-110.7,25.05],[-110.69,25.09],[-110.57,25.0]],[[169.04,-52.53],[169.02,-52.5],[169.23,-52.55]],[[42.55,66.8],[42.71,66.7],[42.68,66.69]],[[-155.72,55.8],[-155.74,55.83],[-155.57,55.92]],[[24.58,65.04],[25.0,65.04],[24.89,65.03]],[[-60.56,11.32],[-60.53,11.33],[-60.81,11.17]],[[-10.12,51.6],[-10.0,51.66],[-10.0,51.62]],[[10.22,54.94],[10.2,54.96],[10.5,54.86]],[[148.02,-42.64],[148.14,-42.62],[148.17,-42.65]],[[115.56,-8.67],[115.61,-8.77],[115.58,-8.8]],[[-147.95,-76.6],[-148.0,-76.58],[-147.58,-76.66]],[[-55.63,50.74],[-55.47,50.8],[-55.47,50.78]],[[157.46,-8.73],[157.45,-8.71],[157.58,-8.7]],[[95.22,5.89],[95.24,5.91],[95.36,5.88]],[[-77.93,33.94],[-77.93,34.0],[-77.9,34.0]],[[10.02,54.67],[10.0,54.64],[10.0,54.69]],[[10.02,55.76],[10.0,55.75],[10.0,55.78]]];

/* 프리셋 지역 상세 해안선 패치 — Natural Earth 1:10m land (Public Domain) 0.01° 단순화
   런던·서유럽(-10~10E, 44~60N) / 뉴욕·북미 동부(-82~-65E, 34~48N) / 방콕·동남아(94~108E, 6~20N).
   한반도·동아시아 패치는 위 MAP_LAND_RINGS(기존 v1.1 데이터)를 그대로 사용합니다. */
const REGION_LAND_RINGS = [[[9.963,44.045],[9.888,44.093],[9.826,44.107],[9.824,44.085],[9.848,44.072],[9.833,44.052],[9.846,44.046],[9.832,44.042],[9.82,44.063],[9.683,44.137],[9.621,44.148],[9.484,44.244],[9.437,44.239],[9.375,44.272],[9.368,44.294],[9.231,44.354],[9.211,44.305],[9.147,44.329],[9.13,44.363],[9.102,44.374],[8.762,44.432],[8.466,44.304],[8.445,44.284],[8.435,44.24],[8.412,44.227],[8.408,44.194],[8.27,44.139],[8.233,44.104],[8.216,44.045],[8.164,44.0],[-1.351,44.0],[-1.254,44.442],[-1.257,44.556],[-1.187,44.665],[-1.1,44.655],[-1.045,44.669],[-1.065,44.717],[-1.172,44.778],[-1.234,44.707],[-1.26,44.627],[-1.199,45.121],[-1.158,45.279],[-1.14,45.49],[-1.085,45.569],[-1.059,45.57],[-1.062,45.532],[-1.04,45.507],[-0.915,45.45],[-0.766,45.326],[-0.716,45.135],[-0.682,45.076],[-0.569,44.998],[-0.557,44.919],[-0.535,44.895],[-0.548,44.95],[-0.539,44.977],[-0.596,45.025],[-0.494,44.998],[-0.519,45.029],[-0.602,45.053],[-0.656,45.099],[-0.72,45.361],[-0.795,45.477],[-1.084,45.66],[-1.149,45.679],[-1.194,45.71],[-1.247,45.71],[-1.23,45.792],[-1.164,45.807],[-1.057,45.74],[-0.987,45.717],[-1.125,45.808],[-1.152,45.868],[-1.073,45.904],[-1.07,45.926],[-1.09,45.951],[-1.069,45.964],[-1.111,46.018],[-1.073,46.007],[-1.049,46.039],[-1.084,46.057],[-1.097,46.102],[-1.129,46.116],[-1.117,46.128],[-1.211,46.175],[-1.185,46.197],[-1.18,46.229],[-1.111,46.259],[-1.111,46.303],[-1.132,46.324],[-1.177,46.326],[-1.214,46.311],[-1.213,46.279],[-1.24,46.284],[-1.277,46.32],[-1.37,46.354],[-1.449,46.343],[-1.481,46.408],[-1.626,46.431],[-1.617,46.444],[-1.633,46.454],[-1.761,46.492],[-1.789,46.533],[-1.782,46.495],[-1.795,46.495],[-1.823,46.594],[-1.91,46.692],[-1.956,46.704],[-2.05,46.792],[-2.119,46.82],[-2.129,46.893],[-2.096,46.916],[-2.102,46.931],[-2.049,46.957],[-1.991,47.035],[-2.03,47.092],[-2.241,47.142],[-2.165,47.168],[-2.161,47.271],[-2.015,47.3],[-1.917,47.284],[-1.898,47.273],[-1.919,47.266],[-1.804,47.219],[-1.727,47.211],[-1.788,47.226],[-1.906,47.294],[-2.01,47.32],[-2.148,47.313],[-2.278,47.246],[-2.316,47.252],[-2.371,47.286],[-2.448,47.267],[-2.542,47.3],[-2.476,47.291],[-2.436,47.307],[-2.481,47.348],[-2.502,47.321],[-2.515,47.365],[-2.556,47.383],[-2.477,47.416],[-2.439,47.41],[-2.439,47.396],[-2.392,47.424],[-2.448,47.431],[-2.439,47.445],[-2.489,47.459],[-2.481,47.478],[-2.495,47.491],[-2.364,47.506],[-2.517,47.528],[-2.632,47.52],[-2.599,47.529],[-2.577,47.554],[-2.638,47.54],[-2.618,47.527],[-2.666,47.534],[-2.681,47.504],[-2.817,47.499],[-2.909,47.558],[-2.865,47.567],[-2.851,47.547],[-2.816,47.547],[-2.81,47.568],[-2.741,47.551],[-2.689,47.604],[-2.684,47.623],[-2.707,47.643],[-2.696,47.623],[-2.714,47.616],[-2.7,47.609],[-2.709,47.602],[-2.775,47.629],[-2.734,47.622],[-2.746,47.634],[-2.789,47.643],[-2.775,47.637],[-2.919,47.596],[-2.913,47.609],[-2.94,47.602],[-2.933,47.637],[-2.975,47.664],[-2.964,47.603],[-2.933,47.574],[-2.94,47.561],[-2.994,47.596],[-2.989,47.582],[-3.003,47.579],[-3.012,47.607],[-3.016,47.581],[-3.074,47.576],[-3.123,47.599],[-3.123,47.519],[-3.085,47.478],[-3.132,47.478],[-3.145,47.516],[-3.132,47.557],[-3.141,47.598],[-3.201,47.64],[-3.186,47.681],[-3.111,47.704],[-3.118,47.732],[-3.139,47.725],[-3.139,47.753],[-3.193,47.746],[-3.159,47.711],[-3.207,47.697],[-3.193,47.684],[-3.224,47.656],[-3.262,47.684],[-3.358,47.697],[-3.283,47.691],[-3.358,47.711],[-3.283,47.787],[-3.383,47.737],[-3.364,47.718],[-3.446,47.705],[-3.528,47.78],[-3.625,47.78],[-3.706,47.797],[-3.723,47.813],[-3.775,47.794],[-3.852,47.801],[-3.886,47.855],[-3.962,47.9],[-3.988,47.903],[-3.979,47.883],[-4.009,47.851],[-4.029,47.855],[-4.002,47.869],[-4.037,47.855],[-4.107,47.88],[-4.132,47.924],[-4.143,47.912],[-4.111,47.869],[-4.153,47.855],[-4.186,47.874],[-4.18,47.842],[-4.153,47.842],[-4.185,47.813],[-4.372,47.807],[-4.372,47.834],[-4.348,47.838],[-4.347,47.863],[-4.372,47.916],[-4.435,47.976],[-4.533,48.026],[-4.572,48.006],[-4.602,48.026],[-4.728,48.041],[-4.701,48.075],[-4.285,48.115],[-4.276,48.144],[-4.302,48.196],[-4.366,48.215],[-4.379,48.232],[-4.485,48.243],[-4.532,48.183],[-4.557,48.177],[-4.544,48.205],[-4.564,48.232],[-4.547,48.253],[-4.626,48.267],[-4.626,48.287],[-4.575,48.29],[-4.547,48.347],[-4.53,48.342],[-4.543,48.305],[-4.516,48.296],[-4.427,48.3],[-4.389,48.287],[-4.263,48.3],[-4.29,48.294],[-4.269,48.288],[-4.187,48.308],[-4.325,48.322],[-4.269,48.363],[-4.454,48.335],[-4.397,48.388],[-4.29,48.432],[-4.599,48.35],[-4.691,48.363],[-4.704,48.342],[-4.768,48.345],[-4.783,48.376],[-4.765,48.378],[-4.766,48.39],[-4.785,48.436],[-4.749,48.479],[-4.775,48.491],[-4.722,48.568],[-4.701,48.561],[-4.708,48.568],[-4.692,48.576],[-4.642,48.582],[-4.577,48.568],[-4.608,48.603],[-4.53,48.602],[-4.557,48.609],[-4.564,48.63],[-4.407,48.643],[-4.427,48.658],[-4.343,48.679],[-4.299,48.664],[-4.307,48.642],[-4.242,48.658],[-4.194,48.65],[-4.213,48.661],[-4.174,48.691],[-4.079,48.697],[-4.064,48.685],[-4.057,48.712],[-3.974,48.733],[-3.955,48.658],[-3.892,48.678],[-3.906,48.664],[-3.852,48.63],[-3.858,48.685],[-3.837,48.671],[-3.837,48.707],[-3.817,48.712],[-3.81,48.733],[-3.585,48.683],[-3.571,48.688],[-3.58,48.733],[-3.528,48.739],[-3.582,48.791],[-3.543,48.808],[-3.515,48.842],[-3.398,48.807],[-3.26,48.848],[-3.23,48.872],[-3.207,48.855],[-3.228,48.808],[-3.221,48.794],[-3.145,48.862],[-3.091,48.871],[-3.091,48.836],[-3.077,48.828],[-3.125,48.76],[-3.066,48.824],[-3.008,48.821],[-3.042,48.788],[-2.933,48.767],[-2.947,48.733],[-2.827,48.658],[-2.813,48.599],[-2.714,48.561],[-2.734,48.534],[-2.682,48.509],[-2.676,48.54],[-2.62,48.544],[-2.569,48.589],[-2.46,48.636],[-2.487,48.65],[-2.386,48.65],[-2.316,48.699],[-2.282,48.671],[-2.33,48.63],[-2.313,48.62],[-2.251,48.65],[-2.214,48.582],[-2.193,48.616],[-2.174,48.583],[-2.159,48.589],[-2.172,48.602],[-2.161,48.613],[-2.124,48.609],[-2.145,48.636],[-2.052,48.65],[-2.001,48.589],[-2.008,48.575],[-1.976,48.536],[-1.98,48.514],[-1.939,48.534],[-1.967,48.547],[-1.98,48.589],[-1.953,48.575],[-2.0,48.601],[-2.029,48.643],[-1.986,48.688],[-1.946,48.699],[-1.844,48.712],[-1.836,48.691],[-1.861,48.664],[-1.861,48.641],[-1.796,48.616],[-1.644,48.623],[-1.58,48.643],[-1.357,48.643],[-1.395,48.668],[-1.443,48.663],[-1.456,48.683],[-1.503,48.696],[-1.516,48.725],[-1.554,48.747],[-1.567,48.822],[-1.603,48.849],[-1.579,48.863],[-1.564,48.922],[-1.543,48.935],[-1.563,48.958],[-1.546,49.03],[-1.508,49.034],[-1.55,49.04],[-1.579,49.013],[-1.594,49.029],[-1.589,49.082],[-1.608,49.103],[-1.569,49.144],[-1.589,49.144],[-1.61,49.216],[-1.548,49.225],[-1.617,49.238],[-1.625,49.219],[-1.672,49.28],[-1.658,49.288],[-1.699,49.314],[-1.707,49.329],[-1.686,49.335],[-1.699,49.356],[-1.715,49.339],[-1.776,49.37],[-1.768,49.384],[-1.816,49.384],[-1.819,49.452],[-1.885,49.531],[-1.844,49.572],[-1.84,49.62],[-1.869,49.662],[-1.946,49.678],[-1.935,49.724],[-1.839,49.715],[-1.816,49.692],[-1.617,49.664],[-1.607,49.65],[-1.511,49.663],[-1.456,49.702],[-1.409,49.712],[-1.263,49.696],[-1.228,49.624],[-1.264,49.589],[-1.301,49.582],[-1.306,49.558],[-1.262,49.493],[-1.176,49.415],[-1.182,49.356],[-1.152,49.363],[-1.123,49.345],[-1.103,49.349],[-1.106,49.379],[-1.072,49.397],[-0.94,49.392],[-0.822,49.363],[-0.411,49.343],[-0.219,49.28],[0.013,49.335],[0.162,49.415],[0.457,49.467],[0.493,49.494],[0.422,49.464],[0.257,49.464],[0.104,49.494],[0.077,49.535],[0.131,49.604],[0.171,49.692],[0.236,49.729],[0.597,49.857],[0.675,49.876],[0.761,49.875],[1.221,49.979],[1.456,50.124],[1.487,50.185],[1.521,50.215],[1.673,50.193],[1.645,50.212],[1.665,50.22],[1.625,50.224],[1.542,50.278],[1.552,50.349],[1.572,50.376],[1.61,50.371],[1.555,50.405],[1.573,50.445],[1.579,50.533],[1.61,50.548],[1.578,50.589],[1.563,50.699],[1.606,50.79],[1.581,50.869],[1.653,50.889],[1.73,50.944],[1.973,51.007],[2.466,51.069],[3.125,51.33],[3.526,51.416],[3.756,51.35],[3.834,51.343],[3.956,51.372],[3.984,51.41],[4.122,51.359],[4.2,51.376],[4.303,51.296],[4.297,51.268],[4.316,51.277],[4.331,51.296],[4.289,51.309],[4.283,51.35],[4.235,51.419],[4.201,51.405],[4.111,51.407],[4.015,51.449],[3.957,51.456],[3.902,51.405],[3.827,51.391],[3.69,51.454],[3.61,51.445],[3.535,51.459],[3.447,51.546],[3.56,51.595],[3.851,51.611],[3.906,51.569],[3.872,51.549],[4.016,51.531],[4.057,51.508],[4.105,51.446],[4.283,51.448],[4.297,51.471],[4.268,51.508],[4.091,51.535],[3.988,51.59],[4.068,51.611],[4.157,51.608],[4.207,51.59],[4.19,51.617],[4.136,51.62],[4.113,51.639],[4.113,51.671],[4.177,51.686],[4.072,51.717],[4.034,51.784],[3.981,51.81],[3.872,51.788],[3.862,51.816],[3.963,51.847],[4.048,51.834],[4.078,51.844],[4.032,51.882],[4.043,51.909],[4.016,51.988],[4.142,52.006],[4.285,52.113],[4.508,52.336],[4.597,52.507],[4.639,52.701],[4.669,52.797],[4.712,52.863],[4.734,52.959],[4.817,52.968],[4.809,52.93],[4.874,52.904],[5.078,52.954],[5.313,53.083],[5.379,53.097],[5.447,53.221],[5.592,53.303],[5.981,53.406],[6.274,53.413],[6.312,53.399],[6.494,53.439],[6.73,53.461],[6.85,53.445],[6.901,53.352],[7.02,53.306],[7.085,53.31],[7.073,53.296],[7.081,53.267],[7.195,53.245],[7.234,53.274],[7.23,53.297],[7.255,53.32],[7.367,53.303],[7.303,53.333],[7.038,53.349],[7.024,53.376],[7.023,53.451],[7.051,53.513],[7.12,53.516],[7.142,53.537],[7.131,53.557],[7.089,53.574],[7.101,53.598],[7.226,53.666],[7.305,53.685],[7.459,53.695],[7.504,53.679],[7.951,53.722],[8.031,53.708],[8.025,53.673],[8.053,53.636],[8.128,53.591],[8.119,53.572],[8.168,53.553],[8.155,53.526],[8.059,53.502],[8.086,53.456],[8.152,53.45],[8.205,53.411],[8.259,53.412],[8.315,53.475],[8.32,53.509],[8.292,53.529],[8.231,53.525],[8.249,53.59],[8.271,53.613],[8.329,53.618],[8.388,53.577],[8.552,53.544],[8.49,53.486],[8.485,53.401],[8.504,53.358],[8.498,53.475],[8.557,53.518],[8.566,53.547],[8.508,53.625],[8.486,53.7],[8.573,53.858],[8.652,53.892],[8.782,53.842],[8.861,53.831],[9.016,53.841],[9.115,53.865],[9.275,53.865],[9.403,53.742],[9.485,53.69],[9.498,53.66],[9.567,53.6],[9.697,53.557],[9.832,53.544],[9.782,53.57],[9.692,53.576],[9.584,53.612],[9.551,53.635],[9.532,53.711],[9.436,53.749],[9.395,53.831],[9.258,53.886],[9.03,53.907],[8.985,53.897],[8.916,53.937],[8.833,54.036],[8.891,54.048],[8.997,54.03],[9.018,54.098],[8.974,54.128],[8.977,54.146],[8.953,54.15],[8.861,54.125],[8.813,54.18],[8.847,54.234],[8.84,54.256],[8.922,54.274],[8.963,54.318],[8.881,54.29],[8.888,54.304],[8.739,54.294],[8.678,54.269],[8.603,54.312],[8.6,54.338],[8.614,54.348],[8.696,54.359],[8.651,54.378],[8.635,54.365],[8.629,54.388],[8.648,54.406],[8.886,54.418],[9.005,54.466],[9.012,54.506],[8.879,54.607],[8.826,54.598],[8.819,54.606],[8.853,54.619],[8.805,54.688],[8.689,54.735],[8.694,54.76],[8.643,54.844],[8.675,54.948],[8.641,55.023],[8.645,55.056],[8.682,55.133],[8.564,55.143],[8.557,55.096],[8.499,55.066],[8.47,55.079],[8.459,55.103],[8.47,55.178],[8.489,55.197],[8.594,55.181],[8.552,55.161],[8.555,55.149],[8.689,55.142],[8.648,55.28],[8.66,55.327],[8.618,55.438],[8.442,55.464],[8.31,55.563],[8.332,55.572],[8.313,55.583],[8.268,55.581],[8.239,55.558],[8.272,55.53],[8.244,55.517],[8.317,55.489],[8.326,55.472],[8.313,55.469],[8.194,55.526],[8.095,55.549],[8.182,55.729],[8.128,55.988],[8.151,55.977],[8.193,55.874],[8.182,55.828],[8.194,55.812],[8.348,55.869],[8.393,55.909],[8.32,55.986],[8.308,56.053],[8.282,56.076],[8.15,56.111],[8.135,55.994],[8.108,56.024],[8.103,56.097],[8.134,56.205],[8.122,56.552],[8.179,56.672],[8.214,56.712],[8.232,56.688],[8.202,56.64],[8.233,56.634],[8.254,56.606],[8.306,56.598],[8.292,56.593],[8.298,56.558],[8.315,56.557],[8.312,56.579],[8.392,56.585],[8.515,56.545],[8.566,56.579],[8.601,56.501],[8.666,56.476],[8.733,56.485],[8.763,56.563],[8.709,56.589],[8.682,56.627],[8.741,56.635],[8.805,56.695],[8.917,56.709],[8.841,56.722],[8.877,56.764],[8.956,56.803],[9.015,56.798],[9.063,56.813],[9.106,56.8],[9.12,56.765],[9.176,56.709],[9.093,56.675],[9.098,56.658],[9.059,56.634],[9.049,56.607],[9.061,56.566],[9.093,56.578],[9.107,56.611],[9.155,56.613],[9.121,56.62],[9.155,56.661],[9.149,56.639],[9.276,56.633],[9.282,56.611],[9.25,56.579],[9.326,56.53],[9.347,56.552],[9.373,56.553],[9.373,56.565],[9.294,56.561],[9.326,56.669],[9.306,56.695],[9.271,56.702],[9.199,56.677],[9.169,56.689],[9.226,56.716],[9.243,56.747],[9.197,56.77],[9.175,56.806],[9.211,56.863],[9.163,56.894],[9.2,56.939],[9.289,56.997],[9.437,57.024],[9.587,56.997],[9.573,56.979],[9.608,56.97],[9.689,57.039],[9.761,57.059],[9.916,57.059],[9.796,57.106],[9.712,57.061],[9.675,57.079],[9.581,57.049],[9.494,57.049],[9.245,57.002],[9.115,57.059],[9.113,57.039],[9.043,57.018],[8.997,57.028],[8.902,56.986],[8.85,57.003],[8.812,56.97],[8.68,56.953],[8.621,56.894],[8.608,56.85],[8.57,56.818],[8.491,56.794],[8.491,56.731],[8.476,56.716],[8.526,56.716],[8.527,56.695],[8.453,56.702],[8.408,56.689],[8.501,56.675],[8.586,56.689],[8.586,56.654],[8.608,56.631],[8.547,56.602],[8.56,56.593],[8.511,56.607],[8.445,56.664],[8.352,56.693],[8.302,56.764],[8.244,56.777],[8.261,56.705],[8.246,56.704],[8.238,56.725],[8.236,56.771],[8.27,56.843],[8.45,57.004],[8.618,57.123],[8.784,57.105],[8.915,57.127],[8.98,57.161],[9.322,57.147],[9.498,57.197],[9.573,57.243],[9.826,57.49],[9.967,57.591],[10.0,57.595],[10.0,57.092],[9.927,57.059],[10.0,57.083],[10.0,56.679],[9.946,56.658],[9.806,56.647],[9.851,56.636],[10.0,56.661],[10.0,55.879],[9.945,55.854],[9.867,55.852],[10.0,55.823],[10.0,55.703],[9.792,55.674],[9.687,55.709],[9.56,55.715],[9.553,55.701],[9.574,55.695],[9.659,55.69],[9.738,55.63],[9.854,55.627],[9.712,55.56],[9.707,55.537],[9.607,55.517],[9.56,55.524],[9.552,55.505],[9.498,55.489],[9.602,55.496],[9.66,55.478],[9.649,55.441],[9.587,55.427],[9.608,55.393],[9.601,55.366],[9.645,55.343],[9.635,55.318],[9.71,55.249],[9.684,55.198],[9.57,55.193],[9.486,55.156],[9.512,55.133],[9.457,55.126],[9.521,55.116],[9.56,55.085],[9.517,55.057],[9.434,55.038],[9.455,55.023],[9.58,55.051],[9.663,55.01],[9.718,55.001],[9.739,54.981],[9.763,54.9],[9.711,54.899],[9.703,54.886],[9.744,54.866],[9.75,54.846],[9.731,54.832],[9.697,54.859],[9.623,54.865],[9.635,54.879],[9.61,54.903],[9.644,54.913],[9.639,54.925],[9.587,54.928],[9.546,54.879],[9.456,54.844],[9.436,54.81],[9.511,54.828],[9.58,54.866],[9.583,54.83],[9.735,54.807],[9.802,54.783],[9.824,54.757],[9.895,54.769],[9.891,54.79],[9.948,54.78],[10.0,54.713],[10.0,54.696],[9.97,54.701],[9.929,54.674],[10.0,54.676],[10.0,54.526],[9.925,54.493],[9.84,54.482],[9.883,54.462],[10.0,54.478],[10.0,44.058]],[[-3.231,56.356],[-2.885,56.458],[-2.815,56.44],[-2.801,56.409],[-2.838,56.366],[-2.813,56.366],[-2.803,56.345],[-2.769,56.332],[-2.655,56.322],[-2.577,56.278],[-2.648,56.229],[-2.784,56.192],[-2.964,56.206],[-3.128,56.123],[-3.164,56.064],[-3.343,56.027],[-3.671,56.051],[-3.817,56.112],[-3.837,56.106],[-3.761,56.072],[-3.721,56.031],[-3.687,56.031],[-3.656,56.01],[-3.577,56.017],[-3.405,55.99],[-3.331,55.994],[-3.303,55.978],[-3.122,55.969],[-3.078,55.947],[-2.94,55.969],[-2.858,56.01],[-2.871,56.031],[-2.823,56.06],[-2.635,56.058],[-2.569,56.024],[-2.584,56.003],[-2.529,55.997],[-2.508,56.01],[-2.308,55.935],[-2.138,55.915],[-2.129,55.89],[-2.08,55.869],[-2.01,55.791],[-1.816,55.633],[-1.781,55.646],[-1.748,55.619],[-1.768,55.613],[-1.699,55.613],[-1.631,55.585],[-1.635,55.564],[-1.617,55.55],[-1.631,55.537],[-1.603,55.524],[-1.611,55.508],[-1.585,55.484],[-1.589,55.377],[-1.556,55.311],[-1.568,55.28],[-1.508,55.195],[-1.518,55.157],[-1.413,55.0],[-1.363,54.965],[-1.356,54.904],[-1.275,54.748],[-1.172,54.701],[-1.192,54.689],[-1.165,54.653],[-1.204,54.626],[-1.153,54.613],[-1.138,54.647],[-1.104,54.625],[-0.788,54.561],[-0.563,54.477],[-0.523,54.447],[-0.52,54.42],[-0.448,54.373],[-0.415,54.297],[-0.391,54.284],[-0.398,54.269],[-0.37,54.248],[-0.277,54.218],[-0.26,54.177],[-0.234,54.16],[-0.076,54.112],[-0.164,54.083],[-0.219,54.023],[-0.151,53.899],[0.133,53.643],[0.149,53.61],[0.131,53.573],[0.11,53.563],[0.136,53.611],[0.12,53.618],[0.035,53.646],[-0.045,53.626],[-0.092,53.631],[-0.26,53.735],[-0.544,53.709],[-0.637,53.732],[-0.726,53.701],[-0.692,53.687],[-0.677,53.703],[-0.62,53.712],[-0.53,53.678],[-0.486,53.694],[-0.279,53.707],[-0.189,53.62],[-0.096,53.577],[-0.047,53.57],[0.096,53.488],[0.152,53.476],[0.176,53.438],[0.219,53.42],[0.212,53.413],[0.256,53.375],[0.342,53.226],[0.357,53.146],[0.33,53.086],[0.161,53.009],[0.082,52.939],[0.022,52.913],[0.01,52.886],[0.106,52.889],[0.171,52.862],[0.247,52.796],[0.326,52.803],[0.385,52.768],[0.379,52.791],[0.439,52.841],[0.472,52.916],[0.52,52.955],[0.685,52.986],[0.968,52.947],[1.014,52.96],[0.966,52.974],[1.275,52.929],[1.396,52.891],[1.644,52.776],[1.697,52.731],[1.747,52.625],[1.748,52.533],[1.771,52.486],[1.684,52.325],[1.631,52.27],[1.631,52.2],[1.582,52.081],[1.487,52.049],[1.472,52.056],[1.425,52.002],[1.332,51.94],[1.264,51.994],[1.158,52.029],[1.214,51.991],[1.271,51.982],[1.274,51.961],[1.206,51.953],[1.165,51.967],[1.069,51.953],[1.282,51.947],[1.278,51.928],[1.2,51.878],[1.264,51.864],[1.287,51.882],[1.276,51.845],[1.168,51.79],[1.065,51.775],[1.037,51.782],[0.98,51.844],[0.962,51.814],[0.887,51.782],[0.874,51.747],[0.699,51.72],[0.761,51.693],[0.93,51.744],[0.946,51.734],[0.938,51.706],[0.952,51.678],[0.935,51.636],[0.911,51.624],[0.952,51.617],[0.924,51.588],[0.771,51.528],[0.651,51.536],[0.569,51.508],[0.553,51.518],[0.456,51.506],[0.428,51.467],[0.385,51.453],[0.535,51.492],[0.695,51.477],[0.723,51.447],[0.641,51.444],[0.555,51.412],[0.586,51.391],[0.713,51.384],[0.7,51.41],[0.726,51.419],[0.764,51.364],[0.977,51.349],[1.101,51.373],[1.424,51.392],[1.448,51.383],[1.436,51.344],[1.378,51.326],[1.413,51.222],[1.405,51.184],[1.357,51.131],[1.172,51.077],[1.087,51.073],[1.028,51.042],[0.966,50.983],[0.98,50.918],[0.945,50.909],[0.802,50.939],[0.762,50.931],[0.624,50.859],[0.365,50.819],[0.271,50.747],[0.122,50.761],[-0.173,50.829],[-0.27,50.831],[-0.398,50.802],[-0.569,50.802],[-0.733,50.767],[-0.758,50.777],[-0.773,50.766],[-0.771,50.737],[-0.79,50.73],[-0.904,50.772],[-0.906,50.788],[-0.864,50.808],[-0.905,50.829],[-0.929,50.823],[-0.919,50.836],[-0.939,50.843],[-1.021,50.844],[-1.056,50.783],[-1.083,50.781],[-1.103,50.795],[-1.069,50.844],[-1.165,50.844],[-1.124,50.819],[-1.125,50.789],[-1.151,50.781],[-1.466,50.918],[-1.323,50.826],[-1.317,50.8],[-1.419,50.788],[-1.405,50.775],[-1.488,50.758],[-1.525,50.761],[-1.561,50.719],[-1.693,50.74],[-1.772,50.72],[-1.857,50.727],[-1.94,50.691],[-1.949,50.713],[-2.022,50.72],[-2.039,50.74],[-2.083,50.699],[-2.036,50.713],[-2.003,50.681],[-1.953,50.677],[-1.953,50.652],[-1.932,50.644],[-1.967,50.617],[-1.965,50.602],[-2.065,50.596],[-2.157,50.621],[-2.398,50.646],[-2.436,50.638],[-2.46,50.607],[-2.466,50.585],[-2.429,50.558],[-2.453,50.528],[-2.46,50.565],[-2.484,50.59],[-2.693,50.693],[-2.865,50.734],[-3.26,50.675],[-3.296,50.638],[-3.368,50.617],[-3.421,50.629],[-3.464,50.679],[-3.433,50.61],[-3.482,50.569],[-3.506,50.521],[-3.487,50.459],[-3.532,50.455],[-3.556,50.432],[-3.549,50.416],[-3.487,50.405],[-3.527,50.35],[-3.571,50.356],[-3.578,50.334],[-3.632,50.312],[-3.653,50.251],[-3.646,50.226],[-3.661,50.221],[-3.789,50.212],[-3.961,50.322],[-4.033,50.295],[-4.054,50.3],[-4.07,50.309],[-4.064,50.322],[-4.108,50.337],[-4.119,50.352],[-4.105,50.371],[-4.171,50.383],[-4.191,50.418],[-4.16,50.459],[-4.201,50.459],[-4.235,50.438],[-4.216,50.416],[-4.229,50.397],[-4.29,50.397],[-4.273,50.382],[-4.194,50.377],[-4.229,50.371],[-4.18,50.356],[-4.198,50.342],[-4.194,50.322],[-4.252,50.356],[-4.338,50.371],[-4.495,50.328],[-4.673,50.315],[-4.694,50.343],[-4.763,50.322],[-4.755,50.302],[-4.78,50.284],[-4.777,50.261],[-4.8,50.23],[-4.85,50.235],[-4.947,50.199],[-5.002,50.144],[-5.02,50.192],[-5.053,50.196],[-5.065,50.158],[-5.043,50.144],[-5.126,50.096],[-5.071,50.09],[-5.057,50.061],[-5.098,50.014],[-5.146,50.011],[-5.191,49.959],[-5.245,49.993],[-5.253,50.028],[-5.304,50.08],[-5.475,50.13],[-5.541,50.113],[-5.535,50.082],[-5.563,50.06],[-5.667,50.043],[-5.705,50.052],[-5.716,50.083],[-5.694,50.096],[-5.709,50.133],[-5.685,50.162],[-5.511,50.219],[-5.438,50.194],[-5.388,50.24],[-5.315,50.254],[-5.15,50.35],[-5.154,50.399],[-5.05,50.429],[-5.016,50.538],[-4.947,50.562],[-4.934,50.52],[-4.845,50.514],[-4.922,50.555],[-4.921,50.589],[-4.792,50.595],[-4.749,50.644],[-4.752,50.67],[-4.657,50.711],[-4.638,50.741],[-4.577,50.775],[-4.55,50.81],[-4.555,50.898],[-4.523,50.973],[-4.526,51.015],[-4.338,50.997],[-4.208,51.076],[-4.256,51.152],[-4.215,51.152],[-4.21,51.173],[-4.229,51.192],[-3.769,51.248],[-3.434,51.21],[-3.385,51.186],[-3.029,51.22],[-3.036,51.199],[-3.022,51.192],[-3.0,51.233],[-3.022,51.323],[-2.992,51.322],[-2.96,51.374],[-2.975,51.384],[-2.921,51.394],[-2.799,51.483],[-2.716,51.5],[-2.58,51.619],[-2.556,51.659],[-2.465,51.726],[-2.381,51.762],[-2.398,51.782],[-2.42,51.753],[-2.482,51.743],[-2.713,51.587],[-2.859,51.546],[-2.943,51.543],[-2.975,51.563],[-3.173,51.453],[-3.16,51.432],[-3.185,51.398],[-3.289,51.384],[-3.557,51.405],[-3.663,51.476],[-3.695,51.472],[-3.738,51.491],[-3.77,51.563],[-3.855,51.624],[-3.99,51.607],[-4.0,51.591],[-3.975,51.563],[-4.027,51.554],[-4.046,51.568],[-4.07,51.556],[-4.122,51.566],[-4.201,51.539],[-4.29,51.556],[-4.297,51.569],[-4.278,51.578],[-4.29,51.617],[-4.235,51.645],[-4.221,51.624],[-4.091,51.64],[-4.071,51.676],[-4.107,51.664],[-4.201,51.686],[-4.315,51.677],[-4.379,51.727],[-4.31,51.734],[-4.363,51.743],[-4.365,51.789],[-4.399,51.762],[-4.446,51.773],[-4.427,51.747],[-4.461,51.736],[-4.645,51.732],[-4.678,51.717],[-4.712,51.65],[-4.735,51.659],[-4.759,51.645],[-4.864,51.644],[-4.941,51.597],[-5.046,51.627],[-5.037,51.637],[-5.051,51.657],[-5.12,51.678],[-5.037,51.678],[-5.043,51.693],[-4.988,51.686],[-4.845,51.714],[-4.879,51.762],[-4.824,51.796],[-4.934,51.775],[-4.905,51.771],[-4.896,51.728],[-4.988,51.707],[-5.149,51.718],[-5.167,51.714],[-5.157,51.698],[-5.183,51.689],[-5.181,51.706],[-5.25,51.734],[-5.11,51.779],[-5.113,51.829],[-5.14,51.864],[-5.222,51.878],[-5.311,51.864],[-5.297,51.87],[-5.289,51.917],[-5.12,51.959],[-5.088,51.976],[-5.07,52.026],[-4.962,52.008],[-4.914,52.015],[-4.921,52.029],[-4.841,52.015],[-4.838,52.049],[-4.778,52.065],[-4.72,52.113],[-4.673,52.097],[-4.676,52.127],[-4.638,52.138],[-4.502,52.138],[-4.386,52.203],[-4.316,52.216],[-4.197,52.279],[-4.11,52.365],[-4.057,52.488],[-4.057,52.529],[-4.016,52.522],[-3.947,52.549],[-4.053,52.542],[-4.125,52.604],[-4.106,52.654],[-4.057,52.701],[-3.988,52.734],[-4.049,52.722],[-4.149,52.812],[-4.117,52.831],[-4.13,52.889],[-4.064,52.919],[-4.078,52.927],[-4.1,52.914],[-4.119,52.927],[-4.144,52.915],[-4.229,52.919],[-4.337,52.892],[-4.407,52.893],[-4.482,52.851],[-4.501,52.827],[-4.489,52.803],[-4.516,52.789],[-4.595,52.817],[-4.763,52.789],[-4.735,52.83],[-4.596,52.928],[-4.524,52.944],[-4.358,53.028],[-4.341,53.113],[-4.321,53.102],[-4.178,53.218],[-4.122,53.233],[-4.067,53.229],[-3.831,53.289],[-3.878,53.338],[-3.769,53.319],[-3.716,53.287],[-3.602,53.289],[-3.33,53.352],[-3.088,53.235],[-3.085,53.275],[-3.186,53.393],[-3.058,53.435],[-3.012,53.417],[-2.953,53.324],[-2.881,53.288],[-2.776,53.3],[-2.748,53.31],[-2.743,53.339],[-2.7,53.352],[-2.764,53.345],[-2.8,53.321],[-2.925,53.35],[-2.981,53.393],[-3.102,53.558],[-3.022,53.653],[-2.899,53.735],[-2.985,53.736],[-3.049,53.77],[-3.045,53.878],[-3.057,53.906],[-3.018,53.932],[-2.926,53.953],[-2.889,53.946],[-2.858,53.968],[-2.869,53.979],[-2.83,54.016],[-2.895,54.002],[-2.918,54.034],[-2.827,54.089],[-2.796,54.125],[-2.854,54.194],[-2.81,54.212],[-2.796,54.249],[-2.939,54.155],[-2.998,54.16],[-3.015,54.212],[-3.049,54.222],[-3.061,54.162],[-3.145,54.1],[-3.145,54.064],[-3.19,54.098],[-3.241,54.112],[-3.233,54.159],[-3.248,54.174],[-3.215,54.18],[-3.207,54.263],[-3.231,54.247],[-3.232,54.203],[-3.307,54.192],[-3.407,54.278],[-3.413,54.343],[-3.634,54.513],[-3.59,54.565],[-3.564,54.643],[-3.509,54.722],[-3.44,54.761],[-3.44,54.797],[-3.388,54.883],[-3.345,54.903],[-3.306,54.886],[-3.255,54.9],[-3.317,54.92],[-3.277,54.943],[-3.214,54.954],[-3.123,54.933],[-3.022,54.954],[-3.091,54.954],[-3.022,54.976],[-3.135,54.968],[-3.501,54.992],[-3.526,54.977],[-3.571,54.995],[-3.584,54.968],[-3.569,54.916],[-3.582,54.884],[-3.718,54.881],[-3.739,54.86],[-3.81,54.866],[-3.812,54.855],[-3.831,54.866],[-3.81,54.873],[-3.817,54.886],[-3.858,54.845],[-3.824,54.825],[-3.964,54.772],[-4.012,54.768],[-4.056,54.783],[-4.048,54.813],[-4.064,54.832],[-4.09,54.81],[-4.084,54.777],[-4.123,54.773],[-4.174,54.792],[-4.209,54.826],[-4.201,54.866],[-4.271,54.839],[-4.357,54.866],[-4.403,54.907],[-4.427,54.869],[-4.417,54.846],[-4.344,54.795],[-4.358,54.771],[-4.344,54.756],[-4.357,54.742],[-4.348,54.702],[-4.382,54.68],[-4.497,54.701],[-4.597,54.775],[-4.781,54.833],[-4.8,54.861],[-4.859,54.866],[-4.926,54.837],[-4.955,54.805],[-4.896,54.705],[-4.867,54.69],[-4.872,54.649],[-4.859,54.633],[-4.954,54.66],[-4.955,54.729],[-4.988,54.735],[-5.003,54.771],[-5.157,54.879],[-5.181,54.954],[-5.171,55.009],[-5.125,55.017],[-5.115,55.032],[-5.069,54.986],[-5.061,54.931],[-5.031,54.911],[-4.996,54.92],[-4.988,54.935],[-5.05,55.027],[-5.008,55.141],[-4.867,55.222],[-4.833,55.331],[-4.773,55.369],[-4.749,55.414],[-4.651,55.448],[-4.618,55.496],[-4.651,55.537],[-4.687,55.544],[-4.666,55.562],[-4.693,55.605],[-4.818,55.637],[-4.811,55.654],[-4.921,55.709],[-4.861,55.757],[-4.883,55.821],[-4.886,55.92],[-4.849,55.948],[-4.799,55.958],[-4.673,55.934],[-4.482,55.928],[-4.673,55.962],[-4.783,56.018],[-4.824,56.079],[-4.844,56.073],[-4.838,56.051],[-4.779,55.992],[-4.852,55.988],[-4.865,56.067],[-4.755,56.188],[-4.756,56.207],[-4.852,56.113],[-4.881,56.12],[-4.894,56.174],[-4.921,56.168],[-4.886,56.08],[-4.904,56.054],[-4.893,55.99],[-4.955,55.997],[-4.914,55.962],[-4.983,55.871],[-5.042,55.885],[-5.071,55.959],[-5.124,56.01],[-5.14,56.003],[-5.086,55.932],[-5.087,55.901],[-5.172,55.936],[-5.181,55.969],[-5.242,55.893],[-5.201,55.831],[-5.297,55.853],[-5.338,55.904],[-5.324,55.959],[-5.338,55.997],[-5.204,56.119],[-5.105,56.152],[-5.043,56.216],[-4.94,56.251],[-4.921,56.278],[-4.975,56.248],[-5.065,56.229],[-5.109,56.175],[-5.228,56.129],[-5.311,56.058],[-5.346,56.051],[-5.369,56.009],[-5.434,56.01],[-5.444,56.028],[-5.455,55.956],[-5.431,55.948],[-5.4,55.893],[-5.407,55.88],[-5.393,55.874],[-5.407,55.866],[-5.352,55.832],[-5.318,55.783],[-5.433,55.721],[-5.469,55.654],[-5.49,55.645],[-5.484,55.61],[-5.455,55.592],[-5.489,55.569],[-5.482,55.55],[-5.51,55.517],[-5.511,55.484],[-5.585,55.427],[-5.544,55.407],[-5.515,55.374],[-5.525,55.359],[-5.616,55.307],[-5.755,55.297],[-5.783,55.314],[-5.791,55.399],[-5.716,55.448],[-5.722,55.514],[-5.708,55.543],[-5.722,55.565],[-5.673,55.641],[-5.681,55.674],[-5.627,55.701],[-5.581,55.758],[-5.505,55.789],[-5.455,55.846],[-5.599,55.764],[-5.66,55.797],[-5.674,55.846],[-5.571,55.935],[-5.672,55.887],[-5.696,55.916],[-5.571,56.038],[-5.626,56.024],[-5.675,55.978],[-5.691,55.938],[-5.708,55.943],[-5.696,55.982],[-5.577,56.097],[-5.532,56.086],[-5.559,56.131],[-5.51,56.188],[-5.606,56.14],[-5.551,56.216],[-5.559,56.23],[-5.493,56.26],[-5.513,56.271],[-5.592,56.25],[-5.573,56.328],[-5.544,56.353],[-5.448,56.36],[-5.538,56.36],[-5.457,56.441],[-5.323,56.455],[-5.209,56.447],[-5.119,56.508],[-5.065,56.565],[-5.201,56.462],[-5.35,56.473],[-5.378,56.459],[-5.411,56.504],[-5.455,56.47],[-5.469,56.476],[-5.428,56.538],[-5.357,56.52],[-5.242,56.565],[-5.372,56.53],[-5.414,56.545],[-5.361,56.606],[-5.298,56.646],[-5.318,56.661],[-5.219,56.689],[-5.153,56.681],[-4.996,56.716],[-5.161,56.696],[-5.238,56.717],[-5.12,56.818],[-5.233,56.761],[-5.268,56.713],[-5.31,56.706],[-5.388,56.655],[-5.434,56.643],[-5.6,56.529],[-5.674,56.497],[-5.77,56.538],[-5.749,56.572],[-5.794,56.543],[-5.854,56.55],[-6.003,56.619],[-6.008,56.642],[-5.934,56.655],[-5.839,56.627],[-5.832,56.634],[-5.866,56.661],[-5.76,56.701],[-5.647,56.681],[-5.544,56.695],[-5.637,56.689],[-5.75,56.715],[-5.897,56.675],[-6.099,56.697],[-6.162,56.678],[-6.233,56.707],[-6.234,56.729],[-6.181,56.755],[-6.027,56.764],[-5.965,56.785],[-5.852,56.747],[-5.886,56.785],[-5.757,56.785],[-5.832,56.805],[-5.851,56.829],[-5.734,56.845],[-5.66,56.873],[-5.744,56.854],[-5.784,56.86],[-5.736,56.894],[-5.921,56.894],[-5.852,56.9],[-5.88,56.922],[-5.832,56.997],[-5.755,57.027],[-5.659,56.979],[-5.523,56.997],[-5.629,56.992],[-5.686,57.01],[-5.68,57.036],[-5.742,57.038],[-5.791,57.059],[-5.716,57.12],[-5.646,57.129],[-5.558,57.1],[-5.4,57.106],[-5.42,57.121],[-5.541,57.106],[-5.585,57.134],[-5.681,57.158],[-5.626,57.216],[-5.644,57.233],[-5.578,57.267],[-5.544,57.271],[-5.446,57.223],[-5.407,57.23],[-5.502,57.278],[-5.441,57.319],[-5.465,57.325],[-5.578,57.278],[-5.721,57.284],[-5.729,57.298],[-5.702,57.332],[-5.654,57.354],[-5.613,57.342],[-5.501,57.371],[-5.457,57.394],[-5.448,57.422],[-5.563,57.363],[-5.64,57.374],[-5.607,57.389],[-5.62,57.417],[-5.707,57.36],[-5.808,57.355],[-5.825,57.394],[-5.811,57.401],[-5.825,57.429],[-5.811,57.442],[-5.859,57.453],[-5.873,57.494],[-5.847,57.559],[-5.832,57.559],[-5.839,57.579],[-5.804,57.581],[-5.64,57.511],[-5.654,57.532],[-5.513,57.541],[-5.588,57.561],[-5.66,57.545],[-5.694,57.566],[-5.681,57.579],[-5.714,57.583],[-5.763,57.634],[-5.806,57.643],[-5.805,57.667],[-5.785,57.68],[-5.791,57.696],[-5.734,57.708],[-5.692,57.691],[-5.674,57.71],[-5.721,57.733],[-5.804,57.744],[-5.807,57.844],[-5.751,57.873],[-5.674,57.861],[-5.66,57.792],[-5.606,57.77],[-5.626,57.792],[-5.585,57.785],[-5.585,57.831],[-5.65,57.878],[-5.64,57.888],[-5.654,57.895],[-5.613,57.929],[-5.551,57.915],[-5.556,57.888],[-5.487,57.856],[-5.455,57.854],[-5.437,57.898],[-5.415,57.908],[-5.222,57.847],[-5.393,57.918],[-5.393,57.936],[-5.372,57.931],[-5.366,57.943],[-5.297,57.908],[-5.256,57.915],[-5.199,57.898],[-5.071,57.833],[-5.097,57.871],[-5.222,57.921],[-5.194,57.936],[-5.204,57.96],[-5.293,57.981],[-5.359,58.011],[-5.367,58.029],[-5.428,58.031],[-5.414,58.052],[-5.447,58.084],[-5.428,58.098],[-5.39,58.092],[-5.366,58.066],[-5.301,58.07],[-5.277,58.086],[-5.291,58.121],[-5.277,58.127],[-5.297,58.135],[-5.242,58.148],[-5.331,58.182],[-5.324,58.203],[-5.393,58.245],[-5.392,58.261],[-5.294,58.241],[-5.216,58.261],[-5.173,58.251],[-5.129,58.271],[-5.068,58.251],[-5.002,58.251],[-4.934,58.223],[-4.982,58.251],[-4.927,58.265],[-5.05,58.26],[-5.136,58.306],[-5.173,58.354],[-5.153,58.354],[-5.163,58.374],[-5.143,58.415],[-5.016,58.388],[-5.057,58.422],[-5.098,58.415],[-5.085,58.429],[-5.106,58.437],[-5.05,58.454],[-4.996,58.437],[-5.106,58.487],[-5.106,58.506],[-5.028,58.544],[-5.005,58.618],[-4.988,58.628],[-4.836,58.605],[-4.804,58.559],[-4.818,58.525],[-4.792,58.542],[-4.777,58.607],[-4.66,58.556],[-4.667,58.532],[-4.714,58.506],[-4.761,58.448],[-4.612,58.525],[-4.585,58.574],[-4.517,58.576],[-4.427,58.546],[-4.427,58.525],[-4.495,58.45],[-4.344,58.539],[-4.307,58.546],[-4.235,58.525],[-4.249,58.532],[-4.221,58.552],[-4.081,58.562],[-4.029,58.595],[-4.004,58.571],[-3.896,58.566],[-3.81,58.573],[-3.598,58.627],[-3.543,58.621],[-3.556,58.614],[-3.532,58.602],[-3.447,58.614],[-3.364,58.601],[-3.351,58.621],[-3.413,58.656],[-3.375,58.677],[-3.341,58.648],[-3.204,58.661],[-3.152,58.641],[-3.019,58.64],[-3.049,58.587],[-3.129,58.513],[-3.119,58.484],[-3.064,58.483],[-3.053,58.466],[-3.13,58.369],[-3.221,58.306],[-3.385,58.265],[-3.515,58.168],[-3.809,58.052],[-3.852,58.004],[-3.991,57.96],[-4.002,57.936],[-4.084,57.964],[-4.078,57.943],[-4.016,57.932],[-3.988,57.908],[-4.009,57.868],[-4.07,57.874],[-4.105,57.854],[-4.218,57.874],[-4.299,57.863],[-4.392,57.908],[-4.308,57.851],[-4.208,57.859],[-4.15,57.83],[-4.133,57.83],[-4.139,57.847],[-4.04,57.818],[-3.984,57.842],[-3.951,57.838],[-3.934,57.826],[-3.947,57.813],[-3.915,57.808],[-3.798,57.867],[-3.779,57.856],[-3.79,57.831],[-3.988,57.696],[-4.024,57.698],[-4.016,57.723],[-4.043,57.737],[-4.169,57.689],[-4.295,57.68],[-4.309,57.655],[-4.403,57.61],[-4.428,57.578],[-4.202,57.675],[-4.097,57.658],[-4.009,57.689],[-4.025,57.655],[-4.119,57.593],[-4.105,57.579],[-4.171,57.571],[-4.185,57.548],[-4.263,57.552],[-4.208,57.538],[-4.249,57.497],[-4.195,57.492],[-4.035,57.557],[-4.084,57.586],[-3.837,57.593],[-3.685,57.654],[-3.625,57.662],[-3.646,57.641],[-3.591,57.641],[-3.612,57.668],[-3.536,57.662],[-3.505,57.679],[-3.492,57.713],[-3.409,57.723],[-3.285,57.72],[-3.21,57.694],[-3.035,57.669],[-2.916,57.703],[-2.758,57.703],[-2.731,57.689],[-2.659,57.697],[-2.542,57.682],[-2.526,57.669],[-2.498,57.682],[-2.433,57.668],[-2.361,57.682],[-2.329,57.674],[-2.296,57.696],[-2.21,57.676],[-2.108,57.705],[-1.998,57.703],[-1.974,57.676],[-1.932,57.682],[-1.829,57.613],[-1.8,57.526],[-1.761,57.497],[-1.781,57.48],[-1.759,57.474],[-1.83,57.426],[-1.85,57.394],[-1.98,57.319],[-2.069,57.175],[-2.071,57.136],[-2.049,57.119],[-2.187,56.985],[-2.2,56.949],[-2.186,56.915],[-2.22,56.873],[-2.32,56.802],[-2.426,56.751],[-2.452,56.691],[-2.487,56.654],[-2.481,56.627],[-2.515,56.591],[-2.7,56.504],[-2.728,56.47],[-3.061,56.452],[-3.238,56.368],[-3.323,56.366]],[[-6.131,53.443],[-6.113,53.413],[-6.127,53.399],[-6.051,53.385],[-6.062,53.367],[-6.132,53.392],[-6.218,53.347],[-6.155,53.299],[-6.097,53.286],[-6.105,53.229],[-6.071,53.184],[-6.078,53.166],[-6.03,53.111],[-6.052,53.009],[-5.994,52.957],[-6.038,52.92],[-6.064,52.865],[-6.13,52.816],[-6.154,52.768],[-6.148,52.746],[-6.215,52.666],[-6.209,52.546],[-6.356,52.409],[-6.366,52.344],[-6.39,52.359],[-6.469,52.36],[-6.463,52.378],[-6.496,52.364],[-6.456,52.336],[-6.455,52.312],[-6.424,52.308],[-6.409,52.289],[-6.373,52.323],[-6.39,52.296],[-6.318,52.241],[-6.37,52.18],[-6.399,52.185],[-6.382,52.212],[-6.426,52.194],[-6.469,52.194],[-6.449,52.2],[-6.473,52.207],[-6.58,52.178],[-6.716,52.217],[-6.806,52.213],[-6.764,52.261],[-6.793,52.24],[-6.832,52.241],[-6.839,52.213],[-6.819,52.22],[-6.832,52.194],[-6.819,52.186],[-6.932,52.125],[-6.949,52.131],[-6.904,52.172],[-6.921,52.213],[-6.97,52.247],[-6.997,52.289],[-6.969,52.22],[-6.98,52.186],[-6.955,52.179],[-7.017,52.138],[-7.106,52.131],[-7.072,52.166],[-7.106,52.173],[-7.12,52.166],[-7.106,52.152],[-7.15,52.156],[-7.187,52.133],[-7.435,52.126],[-7.565,52.084],[-7.583,52.104],[-7.6,52.101],[-7.631,52.079],[-7.627,52.063],[-7.602,52.072],[-7.545,52.055],[-7.583,52.029],[-7.59,51.991],[-7.709,51.974],[-7.723,51.945],[-7.829,51.953],[-7.85,51.98],[-7.87,51.93],[-7.922,51.912],[-7.881,51.892],[-7.891,51.882],[-8.008,51.856],[-8.023,51.844],[-8.004,51.83],[-8.021,51.824],[-8.246,51.803],[-8.223,51.824],[-8.23,51.837],[-8.175,51.857],[-8.203,51.864],[-8.187,51.893],[-8.21,51.885],[-8.293,51.903],[-8.409,51.892],[-8.429,51.885],[-8.329,51.861],[-8.347,51.83],[-8.298,51.83],[-8.305,51.816],[-8.292,51.81],[-8.319,51.803],[-8.285,51.803],[-8.305,51.782],[-8.297,51.766],[-8.346,51.725],[-8.436,51.693],[-8.484,51.714],[-8.464,51.695],[-8.484,51.678],[-8.491,51.699],[-8.512,51.706],[-8.558,51.706],[-8.498,51.693],[-8.539,51.648],[-8.532,51.611],[-8.573,51.645],[-8.758,51.645],[-8.69,51.631],[-8.703,51.617],[-8.683,51.611],[-8.7,51.597],[-8.696,51.577],[-8.854,51.596],[-8.888,51.556],[-8.933,51.535],[-8.991,51.563],[-9.073,51.549],[-9.121,51.563],[-9.108,51.549],[-9.116,51.538],[-9.193,51.525],[-9.19,51.508],[-9.224,51.487],[-9.265,51.487],[-9.272,51.508],[-9.335,51.477],[-9.381,51.474],[-9.347,51.501],[-9.373,51.491],[-9.368,51.508],[-9.32,51.535],[-9.402,51.501],[-9.414,51.511],[-9.402,51.546],[-9.443,51.56],[-9.457,51.556],[-9.448,51.544],[-9.547,51.525],[-9.556,51.508],[-9.611,51.494],[-9.656,51.52],[-9.717,51.48],[-9.704,51.474],[-9.82,51.446],[-9.813,51.474],[-9.834,51.487],[-9.546,51.611],[-9.592,51.614],[-9.785,51.552],[-9.848,51.549],[-9.595,51.656],[-9.459,51.684],[-9.443,51.72],[-9.525,51.727],[-9.525,51.747],[-9.56,51.762],[-9.546,51.72],[-9.627,51.685],[-9.874,51.656],[-10.0,51.61],[-10.0,51.68],[-9.957,51.706],[-9.998,51.714],[-9.981,51.732],[-9.889,51.762],[-9.902,51.741],[-9.868,51.749],[-9.854,51.775],[-9.786,51.769],[-9.813,51.788],[-9.738,51.837],[-9.581,51.87],[-9.653,51.872],[-9.875,51.803],[-9.868,51.824],[-9.882,51.824],[-10.0,51.779],[-10.0,52.053],[-9.971,52.09],[-9.954,52.064],[-9.926,52.063],[-9.908,52.131],[-9.772,52.125],[-9.793,52.138],[-9.758,52.152],[-9.957,52.145],[-9.944,52.125],[-9.955,52.109],[-9.97,52.132],[-10.0,52.138],[-10.0,52.25],[-9.872,52.233],[-9.826,52.258],[-9.81,52.242],[-9.738,52.248],[-9.869,52.273],[-9.881,52.296],[-9.849,52.285],[-9.834,52.289],[-9.862,52.303],[-9.826,52.31],[-9.834,52.375],[-9.95,52.412],[-9.749,52.457],[-9.704,52.484],[-9.635,52.474],[-9.651,52.494],[-9.683,52.495],[-9.683,52.522],[-9.672,52.553],[-9.618,52.577],[-9.47,52.562],[-9.438,52.577],[-9.272,52.577],[-9.052,52.632],[-9.006,52.621],[-8.96,52.652],[-8.751,52.673],[-8.961,52.694],[-8.952,52.734],[-8.97,52.748],[-8.943,52.775],[-9.024,52.747],[-9.058,52.697],[-9.147,52.624],[-9.255,52.611],[-9.286,52.591],[-9.333,52.598],[-9.279,52.626],[-9.279,52.639],[-9.434,52.612],[-9.525,52.637],[-9.544,52.667],[-9.581,52.666],[-9.553,52.639],[-9.694,52.606],[-9.707,52.58],[-9.936,52.557],[-9.824,52.595],[-9.622,52.714],[-9.628,52.727],[-9.499,52.753],[-9.484,52.783],[-9.491,52.803],[-9.45,52.83],[-9.427,52.878],[-9.354,52.933],[-9.478,52.94],[-9.388,53.009],[-9.395,53.015],[-9.272,53.147],[-9.251,53.152],[-9.159,53.111],[-9.097,53.127],[-9.073,53.118],[-9.07,53.134],[-9.128,53.159],[-9.07,53.166],[-9.004,53.146],[-9.046,53.174],[-8.987,53.177],[-8.936,53.146],[-8.957,53.18],[-8.895,53.221],[-9.046,53.221],[-8.963,53.235],[-8.991,53.248],[-8.943,53.262],[-9.022,53.275],[-9.512,53.228],[-9.566,53.262],[-9.547,53.279],[-9.555,53.291],[-9.571,53.29],[-9.585,53.25],[-9.612,53.236],[-9.628,53.248],[-9.609,53.276],[-9.617,53.321],[-9.577,53.324],[-9.561,53.341],[-9.601,53.365],[-9.553,53.385],[-9.622,53.378],[-9.607,53.349],[-9.635,53.33],[-9.652,53.341],[-9.638,53.378],[-9.653,53.393],[-9.743,53.314],[-9.79,53.302],[-9.843,53.323],[-9.902,53.324],[-9.887,53.359],[-9.786,53.393],[-9.82,53.399],[-9.799,53.42],[-9.86,53.394],[-9.881,53.406],[-9.848,53.434],[-9.911,53.426],[-9.922,53.389],[-10.0,53.379],[-10.0,53.545],[-9.971,53.563],[-10.0,53.574],[-10.0,53.604],[-9.931,53.6],[-9.854,53.618],[-9.823,53.606],[-9.697,53.598],[-9.784,53.606],[-9.908,53.646],[-9.923,53.691],[-9.9,53.744],[-9.908,53.762],[-9.789,53.787],[-9.752,53.776],[-9.566,53.796],[-9.622,53.817],[-9.56,53.865],[-9.587,53.872],[-9.566,53.899],[-9.758,53.899],[-9.911,53.859],[-9.944,53.879],[-9.908,53.92],[-9.916,53.954],[-9.868,53.961],[-9.823,53.947],[-9.796,53.913],[-9.786,53.947],[-9.813,53.966],[-9.832,53.956],[-9.85,53.998],[-9.899,54.025],[-9.898,54.055],[-9.862,54.071],[-9.876,54.081],[-9.834,54.112],[-9.881,54.112],[-9.917,54.07],[-9.946,54.066],[-9.991,54.105],[-9.908,54.118],[-9.951,54.141],[-9.957,54.153],[-9.93,54.146],[-9.977,54.18],[-9.936,54.187],[-10.0,54.216],[-10.0,54.304],[-9.972,54.277],[-9.881,54.263],[-9.927,54.227],[-9.977,54.242],[-9.984,54.223],[-9.91,54.204],[-9.868,54.228],[-9.882,54.24],[-9.875,54.256],[-9.844,54.277],[-9.765,54.256],[-9.799,54.284],[-9.758,54.284],[-9.829,54.297],[-9.844,54.329],[-9.786,54.338],[-9.707,54.318],[-9.494,54.318],[-9.385,54.297],[-9.322,54.317],[-9.268,54.304],[-9.248,54.277],[-9.218,54.284],[-9.218,54.249],[-9.196,54.242],[-9.21,54.218],[-9.149,54.181],[-9.141,54.146],[-9.135,54.208],[-9.09,54.227],[-9.051,54.289],[-8.939,54.29],[-8.857,54.263],[-8.676,54.271],[-8.573,54.2],[-8.511,54.208],[-8.572,54.247],[-8.621,54.256],[-8.594,54.284],[-8.47,54.277],[-8.573,54.314],[-8.567,54.324],[-8.532,54.31],[-8.512,54.317],[-8.519,54.327],[-8.661,54.338],[-8.664,54.359],[-8.474,54.43],[-8.467,54.475],[-8.443,54.447],[-8.21,54.502],[-8.271,54.524],[-8.216,54.55],[-8.219,54.57],[-8.173,54.594],[-8.175,54.619],[-8.138,54.606],[-8.121,54.647],[-8.292,54.606],[-8.28,54.63],[-8.302,54.64],[-8.457,54.565],[-8.385,54.606],[-8.388,54.62],[-8.422,54.619],[-8.419,54.641],[-8.432,54.641],[-8.462,54.603],[-8.494,54.633],[-8.564,54.609],[-8.673,54.619],[-8.691,54.641],[-8.792,54.66],[-8.778,54.68],[-8.798,54.692],[-8.637,54.768],[-8.457,54.756],[-8.545,54.784],[-8.53,54.788],[-8.485,54.789],[-8.445,54.763],[-8.408,54.763],[-8.461,54.794],[-8.558,54.818],[-8.491,54.852],[-8.326,54.832],[-8.381,54.856],[-8.367,54.881],[-8.313,54.879],[-8.337,54.904],[-8.374,54.907],[-8.381,54.886],[-8.409,54.887],[-8.451,54.922],[-8.463,54.941],[-8.45,54.946],[-8.418,54.935],[-8.367,54.948],[-8.419,54.968],[-8.457,55.003],[-8.415,55.003],[-8.403,55.031],[-8.374,55.036],[-8.347,55.064],[-8.335,55.035],[-8.32,55.034],[-8.305,55.058],[-8.32,55.105],[-8.278,55.161],[-8.207,55.147],[-8.141,55.161],[-8.156,55.124],[-7.977,55.222],[-7.95,55.21],[-8.004,55.174],[-7.909,55.188],[-7.899,55.156],[-7.86,55.168],[-7.895,55.14],[-7.856,55.139],[-7.835,55.165],[-7.866,55.215],[-7.799,55.256],[-7.816,55.195],[-7.718,55.167],[-7.696,55.133],[-7.703,55.099],[-7.668,55.147],[-7.695,55.207],[-7.724,55.215],[-7.709,55.174],[-7.723,55.176],[-7.792,55.206],[-7.788,55.219],[-7.761,55.256],[-7.644,55.273],[-7.611,55.241],[-7.614,55.196],[-7.573,55.181],[-7.526,55.116],[-7.541,55.092],[-7.641,55.051],[-7.562,55.045],[-7.573,55.023],[-7.681,54.954],[-7.661,54.958],[-7.456,55.056],[-7.454,55.086],[-7.478,55.096],[-7.463,55.143],[-7.55,55.215],[-7.516,55.254],[-7.524,55.29],[-7.479,55.284],[-7.463,55.29],[-7.469,55.304],[-7.406,55.287],[-7.348,55.314],[-7.312,55.29],[-7.34,55.29],[-7.321,55.282],[-7.257,55.284],[-7.351,55.335],[-7.353,55.359],[-7.4,55.38],[-7.384,55.386],[-7.209,55.345],[-7.129,55.286],[-6.954,55.254],[-6.94,55.239],[-6.943,55.219],[-7.173,55.144],[-7.257,55.051],[-7.054,55.049],[-7.017,55.071],[-7.01,55.102],[-6.975,55.135],[-6.963,55.195],[-6.884,55.174],[-6.755,55.178],[-6.571,55.211],[-6.498,55.247],[-6.416,55.232],[-6.353,55.243],[-6.24,55.208],[-6.121,55.218],[-6.047,55.179],[-6.041,55.112],[-6.062,55.074],[-5.976,55.053],[-5.986,54.982],[-5.93,54.971],[-5.886,54.941],[-5.821,54.875],[-5.801,54.821],[-5.716,54.784],[-5.798,54.845],[-5.782,54.862],[-5.752,54.857],[-5.702,54.825],[-5.69,54.793],[-5.693,54.765],[-5.729,54.729],[-5.845,54.701],[-5.891,54.672],[-5.927,54.633],[-5.907,54.606],[-5.839,54.65],[-5.748,54.68],[-5.695,54.669],[-5.575,54.68],[-5.537,54.657],[-5.514,54.598],[-5.479,54.569],[-5.469,54.516],[-5.431,54.485],[-5.464,54.425],[-5.461,54.392],[-5.489,54.37],[-5.475,54.359],[-5.516,54.338],[-5.577,54.403],[-5.544,54.458],[-5.558,54.512],[-5.645,54.568],[-5.702,54.578],[-5.697,54.551],[-5.716,54.537],[-5.626,54.516],[-5.67,54.506],[-5.64,54.496],[-5.645,54.472],[-5.626,54.461],[-5.626,54.441],[-5.661,54.38],[-5.709,54.352],[-5.58,54.384],[-5.551,54.365],[-5.541,54.327],[-5.579,54.276],[-5.633,54.256],[-5.656,54.23],[-5.679,54.246],[-5.737,54.249],[-5.862,54.231],[-5.869,54.161],[-5.894,54.105],[-6.041,54.036],[-6.095,54.036],[-6.113,54.05],[-6.085,54.057],[-6.264,54.105],[-6.107,54.014],[-6.144,53.978],[-6.36,54.016],[-6.348,54.004],[-6.373,53.964],[-6.373,53.899],[-6.317,53.871],[-6.243,53.865],[-6.255,53.822],[-6.223,53.796],[-6.248,53.756],[-6.23,53.657],[-6.17,53.606],[-6.092,53.577],[-6.077,53.555],[-6.082,53.526],[-6.133,53.461],[-6.158,53.473],[-6.195,53.461]],[[9.845,58.989],[9.782,59.051],[9.766,59.052],[9.758,59.032],[9.688,59.091],[9.683,59.046],[9.669,59.051],[9.628,59.108],[9.64,59.118],[9.631,59.131],[9.601,59.116],[9.539,59.121],[9.621,59.075],[9.654,59.037],[9.727,59.015],[9.724,58.984],[9.703,58.998],[9.656,58.984],[9.69,58.957],[9.594,58.943],[9.608,58.929],[9.576,58.921],[9.47,58.929],[9.524,58.9],[9.511,58.895],[9.456,58.898],[9.45,58.882],[9.374,58.895],[9.36,58.882],[9.404,58.881],[9.34,58.863],[9.299,58.882],[9.271,58.833],[9.313,58.826],[9.38,58.844],[9.45,58.833],[9.367,58.792],[9.409,58.8],[9.306,58.739],[9.071,58.741],[9.063,58.724],[9.169,58.716],[9.101,58.738],[9.215,58.722],[9.216,58.703],[9.059,58.683],[9.156,58.689],[9.201,58.672],[9.034,58.595],[8.991,58.6],[8.971,58.587],[8.913,58.607],[8.949,58.58],[8.944,58.526],[8.928,58.513],[8.754,58.428],[8.707,58.379],[8.642,58.364],[8.607,58.333],[8.579,58.347],[8.513,58.293],[8.518,58.271],[8.501,58.257],[8.409,58.272],[8.406,58.244],[8.354,58.245],[8.244,58.203],[8.272,58.196],[8.202,58.123],[8.173,58.146],[8.123,58.102],[8.053,58.113],[8.025,58.141],[8.08,58.162],[8.03,58.225],[8.004,58.223],[8.022,58.203],[8.022,58.164],[7.934,58.109],[7.956,58.093],[7.916,58.082],[7.696,58.059],[7.664,58.067],[7.661,58.045],[7.627,58.052],[7.629,58.031],[7.615,58.022],[7.579,58.045],[7.579,58.018],[7.391,58.018],[7.268,58.036],[7.25,58.059],[7.175,58.031],[7.156,58.05],[7.083,58.037],[7.076,58.007],[7.007,57.993],[6.999,58.031],[7.088,58.071],[7.116,58.059],[7.147,58.1],[6.935,58.045],[6.996,58.1],[6.98,58.105],[6.901,58.052],[6.908,58.1],[6.866,58.08],[6.804,58.1],[6.95,58.121],[6.989,58.141],[6.874,58.135],[6.778,58.182],[6.808,58.121],[6.731,58.12],[6.716,58.135],[6.727,58.145],[6.722,58.189],[6.688,58.121],[6.783,58.065],[6.619,58.068],[6.531,58.121],[6.568,58.132],[6.597,58.176],[6.675,58.182],[6.654,58.189],[6.675,58.207],[6.846,58.271],[6.803,58.27],[6.681,58.223],[6.634,58.275],[6.656,58.303],[6.695,58.292],[6.709,58.313],[6.687,58.327],[6.62,58.319],[6.626,58.245],[6.562,58.243],[6.348,58.286],[6.01,58.385],[5.978,58.414],[5.955,58.477],[5.797,58.489],[5.778,58.521],[5.704,58.521],[5.646,58.549],[5.652,58.563],[5.572,58.628],[5.478,58.755],[5.527,58.784],[5.54,58.815],[5.531,58.869],[5.573,58.894],[5.537,58.956],[5.617,58.907],[5.626,58.926],[5.551,58.971],[5.592,58.977],[5.579,58.989],[5.523,58.991],[5.551,59.039],[5.716,58.977],[5.701,58.919],[5.716,58.867],[5.736,58.929],[5.818,58.936],[5.822,58.963],[5.854,58.965],[5.92,58.945],[5.97,58.904],[6.093,58.847],[6.229,58.84],[6.119,58.854],[6.058,58.902],[6.105,58.95],[6.195,58.984],[6.626,59.053],[6.352,59.033],[6.16,58.998],[6.034,58.905],[5.975,58.963],[5.984,58.984],[6.051,58.998],[6.009,59.026],[5.934,59.018],[5.875,59.066],[5.873,59.087],[5.891,59.104],[6.126,59.148],[6.009,59.149],[6.064,59.207],[6.171,59.261],[6.252,59.277],[6.324,59.315],[6.462,59.32],[6.314,59.323],[6.154,59.268],[6.112,59.275],[6.085,59.307],[6.236,59.32],[6.199,59.352],[6.198,59.335],[6.172,59.321],[6.147,59.34],[6.123,59.32],[6.092,59.32],[6.058,59.354],[6.037,59.327],[5.995,59.334],[6.042,59.384],[6.174,59.444],[6.189,59.43],[6.243,59.511],[6.544,59.56],[6.505,59.571],[6.336,59.554],[6.236,59.526],[6.279,59.572],[6.289,59.629],[6.312,59.656],[6.286,59.649],[6.237,59.55],[6.153,59.459],[6.027,59.402],[5.983,59.43],[5.989,59.416],[5.969,59.402],[5.995,59.381],[5.924,59.356],[5.886,59.402],[5.886,59.447],[6.153,59.477],[6.104,59.493],[6.025,59.474],[5.902,59.479],[5.807,59.539],[5.777,59.526],[5.803,59.495],[5.798,59.463],[5.748,59.446],[5.708,59.471],[5.714,59.447],[5.696,59.429],[5.646,59.409],[5.784,59.429],[5.853,59.385],[5.86,59.351],[5.705,59.34],[5.678,59.31],[5.612,59.293],[5.619,59.317],[5.646,59.334],[5.587,59.416],[5.561,59.409],[5.585,59.395],[5.568,59.316],[5.505,59.278],[5.475,59.279],[5.436,59.308],[5.424,59.33],[5.441,59.37],[5.433,59.405],[5.404,59.379],[5.399,59.297],[5.373,59.307],[5.348,59.416],[5.333,59.412],[5.331,59.354],[5.297,59.345],[5.231,59.424],[5.202,59.43],[5.182,59.511],[5.243,59.526],[5.202,59.546],[5.238,59.56],[5.304,59.628],[5.344,59.648],[5.386,59.649],[5.413,59.595],[5.427,59.636],[5.4,59.67],[5.489,59.738],[5.482,59.724],[5.506,59.693],[5.48,59.621],[5.488,59.575],[5.451,59.546],[5.417,59.543],[5.417,59.505],[5.516,59.539],[5.54,59.598],[5.524,59.618],[5.564,59.677],[5.722,59.663],[5.731,59.648],[5.716,59.608],[5.754,59.61],[5.767,59.646],[5.789,59.656],[5.879,59.656],[5.879,59.677],[5.789,59.66],[5.746,59.676],[5.814,59.729],[5.886,59.738],[5.903,59.765],[5.986,59.736],[6.038,59.745],[6.215,59.827],[6.312,59.854],[6.244,59.844],[6.002,59.759],[5.934,59.779],[5.961,59.817],[5.969,59.861],[5.934,59.841],[5.914,59.791],[5.832,59.772],[5.715,59.832],[5.722,59.861],[5.681,59.841],[5.646,59.854],[5.743,59.882],[5.74,59.91],[5.772,59.931],[5.972,59.96],[5.983,59.981],[5.95,60.0],[10.0,60.0],[10.0,58.967],[9.812,58.963]],[[-7.125,57.831],[-7.097,57.838],[-7.079,57.813],[-6.985,57.865],[-6.914,57.868],[-6.963,57.895],[-6.882,57.914],[-6.832,57.902],[-6.866,57.921],[-6.839,57.936],[-7.01,57.955],[-7.113,57.99],[-7.052,58.011],[-7.058,58.025],[-6.935,58.052],[-7.058,58.039],[-7.024,58.052],[-7.052,58.059],[-7.024,58.08],[-7.076,58.062],[-7.126,58.124],[-7.093,58.168],[-7.113,58.182],[-7.017,58.189],[-7.058,58.213],[-7.031,58.245],[-6.907,58.217],[-6.937,58.211],[-6.86,58.107],[-6.86,58.135],[-6.888,58.168],[-6.869,58.189],[-6.798,58.202],[-6.737,58.168],[-6.709,58.189],[-6.743,58.203],[-6.757,58.23],[-6.784,58.23],[-6.812,58.265],[-6.791,58.271],[-6.819,58.285],[-6.716,58.34],[-6.557,58.369],[-6.267,58.512],[-6.223,58.499],[-6.17,58.43],[-6.215,58.368],[-6.167,58.347],[-6.318,58.268],[-6.318,58.245],[-6.366,58.237],[-6.348,58.221],[-6.271,58.216],[-6.151,58.258],[-6.167,58.23],[-6.16,58.217],[-6.234,58.184],[-6.4,58.21],[-6.366,58.162],[-6.373,58.141],[-6.49,58.1],[-6.524,58.107],[-6.619,58.086],[-6.581,58.079],[-6.407,58.107],[-6.384,58.092],[-6.366,58.059],[-6.4,58.045],[-6.352,58.039],[-6.401,58.007],[-6.551,58.01],[-6.455,57.977],[-6.49,57.943],[-6.551,57.943],[-6.537,57.921],[-6.56,57.915],[-6.63,57.957],[-6.619,57.915],[-6.661,57.929],[-6.709,58.004],[-6.666,58.045],[-6.592,58.059],[-6.688,58.059],[-6.693,58.041],[-6.764,58.004],[-6.674,57.929],[-6.696,57.921],[-6.668,57.908],[-6.661,57.88],[-6.778,57.902],[-6.806,57.88],[-6.764,57.868],[-6.742,57.831],[-6.791,57.826],[-6.784,57.813],[-6.853,57.833],[-6.839,57.813],[-6.888,57.785],[-6.873,57.778],[-6.973,57.733]],[[-6.784,57.456],[-6.722,57.456],[-6.747,57.488],[-6.716,57.514],[-6.607,57.444],[-6.613,57.463],[-6.599,57.469],[-6.631,57.502],[-6.564,57.504],[-6.599,57.538],[-6.655,57.552],[-6.631,57.577],[-6.64,57.607],[-6.572,57.583],[-6.555,57.552],[-6.465,57.513],[-6.421,57.518],[-6.443,57.488],[-6.4,57.521],[-6.311,57.463],[-6.325,57.497],[-6.39,57.552],[-6.36,57.593],[-6.4,57.6],[-6.416,57.646],[-6.311,57.703],[-6.154,57.59],[-6.133,57.476],[-6.147,57.425],[-6.188,57.394],[-6.127,57.408],[-6.118,57.398],[-6.14,57.374],[-6.135,57.357],[-6.099,57.332],[-6.154,57.306],[-6.045,57.308],[-6.078,57.278],[-6.008,57.287],[-5.923,57.267],[-5.901,57.243],[-5.768,57.277],[-5.647,57.265],[-5.663,57.213],[-5.691,57.19],[-5.782,57.166],[-5.8,57.124],[-5.935,57.041],[-6.007,57.028],[-6.03,57.045],[-6.027,57.062],[-5.987,57.118],[-5.942,57.155],[-5.845,57.188],[-5.986,57.175],[-6.044,57.23],[-6.024,57.196],[-6.089,57.127],[-6.113,57.188],[-6.164,57.201],[-6.174,57.196],[-6.16,57.188],[-6.177,57.181],[-6.318,57.161],[-6.277,57.202],[-6.346,57.188],[-6.38,57.223],[-6.346,57.243],[-6.408,57.243],[-6.482,57.312],[-6.416,57.335],[-6.311,57.298],[-6.324,57.311],[-6.406,57.352],[-6.463,57.347],[-6.449,57.36],[-6.476,57.367],[-6.463,57.374],[-6.479,57.382],[-6.476,57.401],[-6.524,57.381],[-6.531,57.415],[-6.572,57.388],[-6.564,57.347],[-6.581,57.339],[-6.672,57.356],[-6.715,57.377],[-6.732,57.417],[-6.773,57.434]],[[-5.722,56.412],[-5.742,56.414],[-5.739,56.401],[-5.784,56.366],[-5.712,56.38],[-5.696,56.375],[-5.703,56.365],[-5.809,56.319],[-5.88,56.326],[-5.854,56.344],[-5.873,56.358],[-6.066,56.289],[-6.102,56.298],[-6.24,56.284],[-6.267,56.263],[-6.328,56.277],[-6.366,56.322],[-6.31,56.347],[-6.247,56.312],[-6.229,56.326],[-6.25,56.332],[-6.085,56.353],[-6.021,56.382],[-6.154,56.359],[-6.203,56.38],[-6.157,56.407],[-6.127,56.448],[-6.01,56.47],[-6.003,56.489],[-6.017,56.504],[-6.127,56.474],[-6.174,56.517],[-6.338,56.552],[-6.29,56.572],[-6.325,56.606],[-6.256,56.62],[-6.23,56.609],[-6.22,56.632],[-6.151,56.652],[-6.058,56.64],[-6.064,56.62],[-6.009,56.599],[-5.963,56.526],[-5.794,56.517],[-5.757,56.49],[-5.71,56.485],[-5.681,56.452],[-5.648,56.448],[-5.654,56.428],[-5.688,56.435],[-5.658,56.4],[-5.67,56.394],[-5.717,56.397]],[[-4.098,53.25],[-4.218,53.204],[-4.222,53.182],[-4.28,53.155],[-4.354,53.13],[-4.413,53.132],[-4.412,53.156],[-4.385,53.182],[-4.448,53.159],[-4.495,53.18],[-4.5,53.211],[-4.571,53.275],[-4.559,53.363],[-4.571,53.393],[-4.425,53.427],[-4.325,53.42],[-4.277,53.401],[-4.267,53.369],[-4.235,53.358],[-4.203,53.298],[-4.122,53.317],[-4.043,53.303]],[[-6.024,55.682],[-6.132,55.632],[-6.215,55.627],[-6.227,55.602],[-6.287,55.578],[-6.311,55.583],[-6.319,55.628],[-6.243,55.66],[-6.277,55.704],[-6.325,55.715],[-6.321,55.733],[-6.25,55.777],[-6.3,55.786],[-6.349,55.773],[-6.387,55.722],[-6.463,55.674],[-6.504,55.681],[-6.49,55.715],[-6.504,55.723],[-6.449,55.777],[-6.482,55.79],[-6.461,55.803],[-6.445,55.849],[-6.331,55.89],[-6.318,55.887],[-6.338,55.846],[-6.311,55.818],[-6.318,55.845],[-6.297,55.867],[-6.14,55.941],[-6.12,55.929],[-6.099,55.801],[-6.05,55.766],[-6.058,55.743],[-6.03,55.729]],[[-4.726,54.079],[-4.79,54.064],[-4.728,54.143],[-4.71,54.221],[-4.612,54.265],[-4.531,54.366],[-4.495,54.386],[-4.351,54.414],[-4.376,54.348],[-4.358,54.318],[-4.325,54.31],[-4.312,54.287],[-4.399,54.222],[-4.391,54.195],[-4.55,54.101],[-4.591,54.091],[-4.612,54.057],[-4.621,54.07]],[[-2.785,58.911],[-2.824,58.882],[-2.915,58.899],[-2.981,58.96],[-3.024,58.94],[-3.085,58.943],[-3.07,58.929],[-3.118,58.916],[-3.203,58.916],[-3.239,58.951],[-3.207,59.005],[-3.228,59.039],[-3.246,59.031],[-3.241,59.011],[-3.276,59.011],[-3.257,58.978],[-3.289,58.95],[-3.353,58.983],[-3.367,59.016],[-3.344,59.053],[-3.35,59.098],[-3.324,59.127],[-3.279,59.144],[-3.183,59.147],[-3.122,59.124],[-3.085,59.128],[-3.049,59.108],[-3.07,59.101],[-2.994,59.073],[-3.008,59.067],[-2.994,59.06],[-3.063,59.049],[-3.091,59.019],[-3.132,59.005],[-3.06,58.991],[-3.012,59.017],[-2.974,58.999],[-2.933,59.011],[-2.895,58.991],[-2.878,58.998],[-2.885,58.977],[-2.865,58.975],[-2.781,58.99],[-2.782,58.974],[-2.838,58.95],[-2.795,58.926],[-2.775,58.929],[-2.796,58.957],[-2.728,58.971],[-2.708,58.959],[-2.715,58.925]],[[-5.217,55.438],[-5.346,55.483],[-5.359,55.53],[-5.346,55.55],[-5.398,55.614],[-5.379,55.668],[-5.324,55.705],[-5.291,55.709],[-5.297,55.723],[-5.198,55.704],[-5.16,55.676],[-5.126,55.606],[-5.137,55.592],[-5.094,55.567],[-5.092,55.544],[-5.125,55.537],[-5.12,55.524],[-5.071,55.509],[-5.093,55.5],[-5.078,55.455],[-5.092,55.446]],[[9.984,55.14],[9.98,55.213],[9.911,55.229],[9.884,55.253],[9.895,55.28],[9.885,55.349],[9.802,55.362],[9.778,55.38],[9.84,55.4],[9.785,55.414],[9.82,55.414],[9.737,55.438],[9.703,55.468],[9.786,55.437],[9.812,55.441],[9.676,55.496],[9.684,55.506],[9.755,55.544],[9.827,55.548],[9.84,55.524],[9.888,55.509],[10.0,55.542],[10.0,55.126]],[[8.658,56.678],[8.562,56.743],[8.515,56.738],[8.553,56.768],[8.545,56.791],[8.644,56.808],[8.669,56.826],[8.621,56.832],[8.655,56.867],[8.652,56.894],[8.814,56.91],[8.867,56.963],[8.89,56.955],[8.929,56.977],[8.908,56.949],[8.923,56.922],[8.9,56.875],[8.888,56.867],[8.867,56.894],[8.84,56.88],[8.855,56.82],[8.881,56.805],[8.853,56.798],[8.867,56.791],[8.826,56.744],[8.771,56.716],[8.766,56.699]],[[-5.688,56.124],[-5.886,55.887],[-5.945,55.859],[-5.962,55.805],[-6.027,55.796],[-6.062,55.809],[-6.087,55.883],[-6.075,55.916],[-5.997,55.952],[-5.886,55.976],[-5.981,55.97],[-5.996,55.986],[-5.955,56.035],[-5.716,56.153],[-5.694,56.147]],[[-1.062,50.693],[-1.162,50.646],[-1.168,50.603],[-1.279,50.583],[-1.486,50.669],[-1.569,50.658],[-1.506,50.708],[-1.419,50.734],[-1.425,50.72],[-1.401,50.722],[-1.296,50.773],[-1.109,50.733]],[[-7.113,57.609],[-7.171,57.641],[-7.216,57.641],[-7.197,57.631],[-7.202,57.613],[-7.164,57.61],[-7.154,57.587],[-7.106,57.593],[-7.15,57.562],[-7.236,57.552],[-7.257,57.572],[-7.312,57.552],[-7.24,57.545],[-7.181,57.554],[-7.134,57.538],[-7.158,57.511],[-7.236,57.504],[-7.315,57.515],[-7.346,57.545],[-7.318,57.552],[-7.442,57.579],[-7.471,57.567],[-7.545,57.593],[-7.477,57.662],[-7.387,57.662],[-7.414,57.648],[-7.397,57.635],[-7.312,57.689],[-7.333,57.662],[-7.257,57.648],[-7.277,57.662],[-7.182,57.689],[-7.165,57.67],[-7.189,57.655],[-7.093,57.652],[-7.065,57.634]],[[-7.195,57.306],[-7.257,57.237],[-7.353,57.243],[-7.271,57.216],[-7.258,57.18],[-7.271,57.148],[-7.308,57.156],[-7.346,57.148],[-7.277,57.148],[-7.216,57.114],[-7.239,57.101],[-7.322,57.11],[-7.353,57.1],[-7.391,57.129],[-7.417,57.182],[-7.414,57.216],[-7.455,57.237],[-7.39,57.312],[-7.428,57.388],[-7.353,57.408],[-7.264,57.374],[-7.298,57.367],[-7.223,57.34],[-7.25,57.332],[-7.371,57.388],[-7.394,57.381],[-7.37,57.355]],[[9.901,54.901],[9.992,54.873],[9.944,54.904],[9.888,54.914],[9.815,54.901],[9.781,54.917],[9.758,54.982],[9.848,54.948],[9.833,54.965],[9.842,54.97],[9.787,55.0],[9.799,55.017],[9.674,55.021],[9.697,55.051],[9.646,55.045],[9.628,55.058],[9.717,55.082],[9.793,55.081],[9.853,55.04],[9.961,55.015],[10.0,54.986],[10.0,54.872],[9.968,54.86],[9.874,54.886]],[[5.358,59.772],[5.407,59.779],[5.378,59.793],[5.352,59.778],[5.325,59.783],[5.256,59.875],[5.25,59.909],[5.288,59.938],[5.298,59.951],[5.275,59.96],[5.304,59.978],[5.421,59.938],[5.489,59.861],[5.498,59.803],[5.482,59.788],[5.422,59.759]],[[3.96,51.624],[3.902,51.642],[3.886,51.668],[3.809,51.7],[3.765,51.678],[3.7,51.681],[3.687,51.693],[3.689,51.725],[3.814,51.748],[3.94,51.741],[4.037,51.686],[4.097,51.67],[4.099,51.654],[4.073,51.637]],[[5.297,59.169],[5.209,59.143],[5.166,59.196],[5.165,59.273],[5.179,59.292],[5.228,59.286],[5.174,59.334],[5.209,59.375],[5.188,59.384],[5.186,59.415],[5.209,59.416],[5.286,59.32],[5.279,59.293],[5.314,59.274],[5.317,59.229]],[[5.27,59.683],[5.31,59.703],[5.289,59.75],[5.27,59.752],[5.273,59.735],[5.261,59.734],[5.226,59.755],[5.194,59.745],[5.194,59.714],[5.154,59.67],[5.16,59.655],[5.209,59.683],[5.188,59.656],[5.202,59.615],[5.153,59.592],[5.115,59.636],[5.117,59.686],[5.188,59.759],[5.125,59.762],[5.118,59.779],[5.076,59.766],[5.071,59.783],[5.099,59.827],[5.146,59.827],[5.105,59.868],[5.154,59.875],[5.168,59.85],[5.22,59.827],[5.227,59.807],[5.26,59.803],[5.318,59.752],[5.345,59.71]],[[-3.299,58.779],[-3.379,58.854],[-3.379,58.874],[-3.43,58.875],[-3.416,58.908],[-3.337,58.929],[-3.246,58.896],[-3.193,58.854],[-3.207,58.84],[-3.173,58.82],[-3.248,58.792],[-3.132,58.806],[-3.156,58.787]],[[4.796,53.0],[4.727,53.003],[4.708,53.028],[4.714,53.055],[4.854,53.188],[4.886,53.187],[4.91,53.135],[4.893,53.111],[4.913,53.105],[4.906,53.092]],[[-1.209,45.814],[-1.227,45.82],[-1.26,45.882],[-1.378,45.976],[-1.372,45.995],[-1.405,46.053],[-1.234,45.992],[-1.224,45.935],[-1.176,45.899]],[[5.528,59.902],[5.489,59.916],[5.477,59.963],[5.454,59.951],[5.41,59.958],[5.362,59.995],[5.652,60.0],[5.605,59.962],[5.64,59.916],[5.572,59.923]],[[-5.116,55.784],[-5.14,55.842],[-5.181,55.863],[-5.2,55.911],[-5.167,55.921],[-5.081,55.88],[-5.022,55.806],[-5.011,55.774],[-5.03,55.749],[-5.009,55.729],[-5.029,55.723]],[[-2.008,49.212],[-2.025,49.171],[-2.138,49.206],[-2.169,49.178],[-2.2,49.192],[-2.234,49.185],[-2.241,49.26],[-2.083,49.26],[-2.021,49.235]],[[-6.304,56.944],[-6.36,56.947],[-6.376,56.971],[-6.455,57.004],[-6.364,57.056],[-6.273,57.04],[-6.251,57.027],[-6.27,57.01],[-6.243,57.01],[-6.257,56.974]],[[8.461,54.869],[8.344,54.879],[8.302,54.863],[8.284,54.742],[8.289,54.891],[8.374,55.035],[8.416,55.065],[8.463,55.051],[8.395,55.044],[8.43,55.03],[8.362,54.987],[8.355,54.913],[8.437,54.887],[8.654,54.894],[8.629,54.882],[8.504,54.886]],[[5.482,53.413],[5.208,53.353],[5.168,53.368],[5.179,53.385],[5.25,53.406],[5.585,53.454],[5.562,53.434],[5.475,53.427]],[[-6.806,56.497],[-6.888,56.462],[-6.882,56.444],[-6.902,56.444],[-6.965,56.46],[-6.99,56.504],[-6.767,56.549],[-6.742,56.548],[-6.729,56.53],[-6.804,56.514]],[[-1.245,59.956],[-1.275,59.882],[-1.261,59.866],[-1.275,59.854],[-1.295,59.875],[-1.311,59.866],[-1.301,59.889],[-1.376,59.909],[-1.356,59.945],[-1.323,59.951],[-1.35,59.971],[-1.323,59.978],[-1.326,60.0],[-1.195,60.0],[-1.201,59.986],[-1.247,59.998]],[[0.795,51.371],[0.734,51.412],[0.747,51.44],[0.767,51.448],[0.901,51.418],[0.942,51.383],[0.911,51.364]],[[-7.374,56.983],[-7.461,56.943],[-7.557,56.953],[-7.517,56.981],[-7.524,57.01],[-7.457,57.032],[-7.449,57.059],[-7.414,57.045],[-7.435,57.024],[-7.394,57.01]],[[-7.37,57.489],[-7.202,57.463],[-7.264,57.449],[-7.205,57.419],[-7.318,57.408],[-7.408,57.446]],[[-6.49,56.64],[-6.616,56.575],[-6.669,56.578],[-6.678,56.558],[-6.702,56.586],[-6.648,56.603],[-6.559,56.665],[-6.453,56.688]],[[-2.467,59.268],[-2.515,59.23],[-2.516,59.252],[-2.577,59.224],[-2.569,59.245],[-2.604,59.245],[-2.693,59.192],[-2.688,59.218],[-2.596,59.265],[-2.591,59.279],[-2.612,59.293],[-2.522,59.307],[-2.577,59.271],[-2.563,59.265],[-2.405,59.316],[-2.392,59.285]],[[-3.241,47.321],[-3.262,47.383],[-3.25,47.395],[-3.063,47.321],[-3.067,47.302],[-3.094,47.297]],[[8.552,54.685],[8.453,54.694],[8.395,54.715],[8.437,54.748],[8.553,54.754],[8.594,54.722]],[[-2.98,59.355],[-2.946,59.35],[-2.964,59.34],[-2.96,59.327],[-2.988,59.32],[-2.895,59.303],[-2.83,59.252],[-2.885,59.23],[-2.871,59.258],[-2.947,59.291],[-2.975,59.293],[-2.96,59.271],[-3.008,59.271],[-3.077,59.334],[-3.024,59.33]],[[-6.017,57.463],[-6.037,57.49],[-5.996,57.49],[-6.01,57.511],[-5.983,57.497],[-6.018,57.418],[-6.017,57.388],[-5.989,57.347],[-6.055,57.326],[-6.072,57.332],[-6.075,57.355],[-6.069,57.436],[-6.062,57.453]],[[5.636,53.449],[5.659,53.472],[5.914,53.474],[5.955,53.461],[5.679,53.43]],[[-1.556,46.246],[-1.48,46.259],[-1.474,46.238],[-1.508,46.246],[-1.491,46.224],[-1.411,46.238],[-1.425,46.224],[-1.308,46.207],[-1.254,46.162],[-1.336,46.167],[-1.433,46.211],[-1.489,46.203]],[[-2.502,49.507],[-2.552,49.427],[-2.673,49.433],[-2.65,49.464],[-2.518,49.516]],[[-2.914,58.785],[-2.926,58.779],[-2.911,58.749],[-2.94,58.731],[-2.988,58.757],[-2.974,58.772],[-3.016,58.813],[-2.967,58.82],[-3.036,58.826],[-2.953,58.84],[-2.884,58.832],[-2.919,58.806]],[[-9.923,53.954],[-9.936,53.892],[-9.958,53.881],[-10.0,53.903],[-10.0,54.022],[-9.957,54.016],[-9.936,53.989],[-9.957,53.989],[-9.964,53.961]],[[-3.049,59.197],[-3.036,59.183],[-2.952,59.178],[-2.977,59.163],[-2.975,59.134],[-3.005,59.128],[-3.066,59.134],[-3.115,59.158],[-3.12,59.177],[-3.102,59.19]],[[5.932,59.269],[6.016,59.292],[6.1,59.277],[6.056,59.241],[5.958,59.228],[5.93,59.243]],[[-2.143,46.91],[-2.22,46.974],[-2.247,46.964],[-2.296,47.033],[-2.2,47.024],[-2.2,46.985],[-2.145,46.957]],[[8.412,55.439],[8.463,55.427],[8.45,55.393],[8.476,55.345],[8.452,55.34],[8.425,55.356],[8.364,55.449],[8.408,55.468]],[[8.888,54.468],[8.824,54.471],[8.813,54.502],[8.88,54.529],[8.963,54.524]],[[-2.614,59.107],[-2.652,59.101],[-2.649,59.086],[-2.686,59.089],[-2.622,59.116],[-2.624,59.134],[-2.666,59.155],[-2.626,59.162],[-2.612,59.161],[-2.618,59.148],[-2.59,59.149],[-2.569,59.142],[-2.593,59.139],[-2.584,59.121],[-2.535,59.128],[-2.548,59.109],[-2.515,59.094],[-2.597,59.073]],[[5.575,59.124],[5.739,59.124],[5.776,59.113],[5.775,59.081],[5.751,59.072]],[[-6.149,56.125],[-6.133,56.113],[-6.166,56.081],[-6.174,56.044],[-6.27,56.038],[-6.206,56.103]],[[-2.792,59.237],[-2.761,59.252],[-2.769,59.238],[-2.728,59.224],[-2.761,59.193],[-2.759,59.164],[-2.734,59.148],[-2.781,59.141],[-2.802,59.168],[-2.83,59.176],[-2.83,59.197],[-2.786,59.197]],[[6.133,53.454],[6.123,53.482],[6.185,53.505],[6.339,53.509]],[[5.036,53.292],[4.91,53.212],[4.879,53.221],[4.987,53.29],[5.054,53.314],[5.105,53.31]],[[-4.623,53.276],[-4.677,53.285],[-4.694,53.31],[-4.626,53.321],[-4.558,53.253],[-4.582,53.242]],[[5.84,59.14],[5.782,59.142],[5.771,59.173],[5.808,59.17],[5.802,59.183],[5.823,59.199],[5.877,59.185],[5.877,59.167]],[[8.292,54.667],[8.36,54.715],[8.332,54.694],[8.401,54.633],[8.354,54.619],[8.33,54.631]],[[8.596,54.514],[8.62,54.538],[8.699,54.559],[8.693,54.523],[8.67,54.502],[8.619,54.493]],[[5.451,59.163],[5.377,59.207],[5.394,59.24],[5.439,59.23],[5.466,59.205]],[[6.757,53.563],[6.677,53.576],[6.66,53.599],[6.785,53.62],[6.798,53.604],[6.722,53.591]],[[-9.777,53.147],[-9.671,53.131],[-9.672,53.109],[-9.642,53.094],[-9.811,53.138]],[[6.589,58.201],[6.559,58.228],[6.552,58.211],[6.535,58.215],[6.52,58.242],[6.613,58.236],[6.632,58.22],[6.622,58.196]],[[7.514,53.746],[7.511,53.728],[7.482,53.727],[7.47,53.745],[7.487,53.761],[7.607,53.763],[7.627,53.751]],[[-9.71,53.275],[-9.671,53.281],[-9.638,53.251],[-9.692,53.226],[-9.719,53.26]],[[-8.566,54.982],[-8.536,55.017],[-8.497,55.001],[-8.484,54.976],[-8.549,54.968]],[[7.174,53.701],[7.133,53.708],[7.233,53.729],[7.346,53.728]],[[-2.357,46.734],[-2.298,46.72],[-2.269,46.697],[-2.371,46.704],[-2.383,46.723]],[[-6.861,58.253],[-6.81,58.232],[-6.791,58.21],[-6.873,58.21],[-6.86,58.223],[-6.886,58.248]],[[5.141,59.966],[5.098,59.992],[5.207,60.0],[5.217,59.987]],[[-5.959,57.284],[-6.008,57.304],[-6.014,57.317],[-5.956,57.322],[-5.929,57.307],[-5.925,57.292]],[[-5.637,56.189],[-5.667,56.222],[-5.645,56.256],[-5.613,56.263]],[[7.719,53.76],[7.661,53.762],[7.686,53.781],[7.813,53.783]],[[5.581,59.814],[5.555,59.863],[5.589,59.873],[5.616,59.853]],[[-1.021,50.788],[-0.96,50.829],[-0.948,50.818],[-0.96,50.802],[-0.939,50.781]],[[-5.106,48.451],[-5.092,48.451],[-5.133,48.465],[-5.069,48.485],[-5.037,48.473],[-5.088,48.447]],[[-9.916,51.629],[-9.882,51.641],[-9.799,51.637],[-9.892,51.611]],[[-5.622,56.276],[-5.647,56.299],[-5.633,56.319],[-5.585,56.326],[-5.605,56.297],[-5.599,56.284]],[[-6.195,55.263],[-6.211,55.295],[-6.284,55.297],[-6.236,55.311],[-6.174,55.304]],[[-7.079,57.895],[-7.016,57.922],[-6.997,57.915],[-7.009,57.89],[-7.045,57.902],[-7.079,57.88]],[[-5.688,56.202],[-5.674,56.179],[-5.749,56.161],[-5.738,56.177]],[[-6.23,56.503],[-6.16,56.47],[-6.264,56.483]],[[-5.585,56.387],[-5.558,56.414],[-5.503,56.421],[-5.536,56.392]],[[-1.589,59.552],[-1.608,59.547],[-1.597,59.532],[-1.645,59.514],[-1.644,59.546]],[[-5.976,57.572],[-5.955,57.572],[-5.968,57.518],[-5.99,57.533]],[[6.874,53.673],[7.047,53.694],[7.085,53.687]],[[-6.49,57.059],[-6.606,57.052],[-6.537,57.073]],[[6.867,53.648],[6.895,53.651],[6.922,53.642],[6.894,53.623],[6.866,53.634]],[[-8.621,57.833],[-8.569,57.824],[-8.552,57.819],[-8.591,57.805]],[[-10.0,53.817],[-9.954,53.812],[-9.95,53.804],[-10.0,53.792]],[[-9.639,53.297],[-9.701,53.286],[-9.712,53.298],[-9.69,53.307]],[[-7.161,57.737],[-7.152,57.726],[-7.17,57.715],[-7.223,57.71]],[[4.858,59.303],[4.893,59.318],[4.91,59.305],[4.889,59.293]],[[-9.522,51.42],[-9.52,51.438],[-9.477,51.448],[-9.485,51.431]],[[8.663,54.054],[8.662,54.073],[8.682,54.08],[8.686,54.042]],[[6.443,53.55],[6.455,53.558],[6.51,53.544],[6.496,53.536]],[[8.196,53.728],[8.12,53.721],[8.152,53.739]],[[-69.827,47.94],[-69.906,47.834],[-69.932,47.773],[-70.034,47.697],[-70.144,47.656],[-70.137,47.642],[-70.2,47.596],[-70.21,47.528],[-70.237,47.496],[-70.459,47.43],[-70.487,47.445],[-70.507,47.38],[-70.715,47.118],[-70.792,47.072],[-70.957,47.021],[-71.191,46.858],[-71.245,46.789],[-71.354,46.739],[-71.463,46.734],[-71.72,46.67],[-71.881,46.691],[-72.014,46.608],[-72.228,46.553],[-72.258,46.471],[-72.462,46.402],[-72.603,46.301],[-72.844,46.265],[-72.994,46.211],[-72.986,46.195],[-73.022,46.11],[-73.159,46.075],[-73.262,45.902],[-73.356,45.842],[-73.42,45.765],[-73.495,45.728],[-73.677,45.708],[-73.755,45.676],[-73.863,45.593],[-73.91,45.535],[-73.979,45.498],[-74.105,45.485],[-74.147,45.494],[-74.199,45.531],[-74.307,45.526],[-74.379,45.562],[-74.33,45.51],[-74.038,45.438],[-74.016,45.45],[-74.002,45.396],[-73.962,45.354],[-74.013,45.328],[-74.153,45.32],[-74.211,45.265],[-74.454,45.175],[-74.494,45.146],[-74.526,45.091],[-74.653,45.043],[-74.713,44.999],[-74.474,45.067],[-74.407,45.115],[-74.4,45.145],[-74.329,45.178],[-74.219,45.198],[-74.146,45.234],[-74.004,45.245],[-73.889,45.337],[-73.776,45.381],[-73.735,45.419],[-73.687,45.431],[-73.569,45.428],[-73.557,45.414],[-73.519,45.426],[-73.503,45.463],[-73.522,45.54],[-73.461,45.608],[-73.449,45.704],[-73.413,45.752],[-73.259,45.854],[-73.217,45.899],[-73.207,45.971],[-73.156,46.05],[-73.041,46.074],[-72.933,46.144],[-72.876,46.137],[-72.731,46.177],[-72.669,46.215],[-72.671,46.247],[-72.556,46.306],[-72.496,46.361],[-72.274,46.421],[-72.242,46.444],[-72.19,46.526],[-72.102,46.56],[-72.007,46.571],[-71.867,46.667],[-71.714,46.632],[-71.302,46.745],[-71.205,46.787],[-71.158,46.841],[-70.974,46.862],[-70.92,46.898],[-70.857,46.895],[-70.815,46.916],[-70.774,46.916],[-70.727,46.956],[-70.535,47.011],[-70.388,47.116],[-70.195,47.315],[-70.076,47.369],[-70.05,47.4],[-70.031,47.47],[-70.0,47.499],[-69.901,47.546],[-69.562,47.828],[-69.548,47.89],[-69.445,47.992],[-69.418,48.0],[-66.845,48.0],[-66.75,47.986],[-66.702,48.0],[-66.253,48.0],[-66.238,47.985],[-66.202,47.99],[-65.971,47.924],[-65.818,47.907],[-65.772,47.883],[-65.741,47.849],[-65.69,47.725],[-65.629,47.671],[-65.669,47.656],[-65.636,47.622],[-65.591,47.669],[-65.477,47.684],[-65.364,47.762],[-65.209,47.82],[-65.0,47.846],[-65.0,47.831],[-65.073,47.78],[-65.0,47.79],[-65.0,47.284],[-65.043,47.275],[-65.123,47.203],[-65.368,47.095],[-65.284,47.081],[-65.203,47.095],[-65.206,47.047],[-65.032,47.095],[-65.0,47.067],[-65.0,45.557],[-65.315,45.459],[-65.519,45.365],[-65.545,45.33],[-65.697,45.285],[-65.752,45.244],[-65.793,45.265],[-65.909,45.21],[-65.996,45.23],[-66.04,45.285],[-66.136,45.313],[-66.002,45.399],[-66.01,45.464],[-66.058,45.423],[-66.095,45.354],[-66.122,45.361],[-66.197,45.334],[-66.154,45.29],[-66.071,45.274],[-66.06,45.258],[-66.116,45.237],[-66.202,45.159],[-66.249,45.205],[-66.31,45.205],[-66.328,45.19],[-66.249,45.185],[-66.259,45.162],[-66.343,45.144],[-66.358,45.117],[-66.454,45.077],[-66.46,45.115],[-66.491,45.156],[-66.693,45.075],[-66.725,45.094],[-66.746,45.065],[-66.79,45.059],[-66.781,45.097],[-66.8,45.108],[-66.803,45.093],[-66.889,45.061],[-66.911,45.114],[-66.848,45.128],[-66.916,45.155],[-66.943,45.19],[-66.986,45.159],[-67.021,45.168],[-67.046,45.117],[-67.04,45.076],[-67.086,45.098],[-67.131,45.154],[-67.141,45.205],[-67.163,45.199],[-67.168,45.223],[-67.19,45.233],[-67.176,45.179],[-67.204,45.178],[-67.204,45.157],[-67.172,45.155],[-67.1,45.069],[-67.105,45.038],[-67.04,44.973],[-67.063,44.931],[-67.083,44.925],[-67.117,44.948],[-67.122,44.895],[-67.196,44.919],[-67.203,44.905],[-67.163,44.867],[-67.149,44.816],[-67.142,44.863],[-67.1,44.85],[-67.108,44.883],[-67.088,44.888],[-67.066,44.822],[-67.044,44.834],[-67.059,44.897],[-66.991,44.856],[-66.977,44.816],[-67.033,44.767],[-67.074,44.767],[-67.113,44.716],[-67.204,44.657],[-67.196,44.644],[-67.262,44.658],[-67.259,44.63],[-67.281,44.631],[-67.327,44.657],[-67.314,44.701],[-67.332,44.709],[-67.361,44.699],[-67.347,44.693],[-67.361,44.686],[-67.396,44.699],[-67.371,44.658],[-67.382,44.637],[-67.367,44.627],[-67.409,44.596],[-67.435,44.659],[-67.457,44.665],[-67.437,44.609],[-67.454,44.605],[-67.506,44.609],[-67.506,44.634],[-67.533,44.624],[-67.539,44.646],[-67.554,44.644],[-67.594,44.616],[-67.566,44.61],[-67.569,44.539],[-67.628,44.528],[-67.644,44.564],[-67.659,44.567],[-67.714,44.501],[-67.749,44.522],[-67.745,44.596],[-67.786,44.528],[-67.801,44.541],[-67.779,44.586],[-67.791,44.6],[-67.807,44.575],[-67.828,44.584],[-67.846,44.551],[-67.875,44.542],[-67.848,44.497],[-67.864,44.479],[-67.889,44.487],[-67.902,44.397],[-67.921,44.411],[-67.923,44.438],[-67.902,44.487],[-67.928,44.468],[-67.937,44.409],[-67.963,44.427],[-67.968,44.501],[-67.989,44.466],[-68.029,44.469],[-67.985,44.446],[-67.972,44.404],[-67.985,44.384],[-68.015,44.394],[-68.061,44.328],[-68.076,44.349],[-68.067,44.377],[-68.088,44.369],[-68.098,44.386],[-68.112,44.48],[-68.149,44.501],[-68.158,44.461],[-68.182,44.459],[-68.202,44.525],[-68.222,44.466],[-68.254,44.494],[-68.258,44.521],[-68.308,44.529],[-68.314,44.51],[-68.27,44.486],[-68.286,44.466],[-68.273,44.452],[-68.355,44.466],[-68.383,44.411],[-68.409,44.405],[-68.427,44.417],[-68.432,44.487],[-68.478,44.493],[-68.45,44.419],[-68.465,44.39],[-68.478,44.387],[-68.485,44.432],[-68.526,44.406],[-68.574,44.411],[-68.543,44.366],[-68.556,44.306],[-68.521,44.28],[-68.532,44.267],[-68.546,44.274],[-68.513,44.246],[-68.541,44.237],[-68.633,44.296],[-68.684,44.294],[-68.732,44.328],[-68.821,44.315],[-68.804,44.369],[-68.763,44.363],[-68.766,44.397],[-68.742,44.414],[-68.699,44.41],[-68.718,44.446],[-68.796,44.393],[-68.816,44.402],[-68.743,44.537],[-68.746,44.555],[-68.802,44.56],[-68.828,44.479],[-68.807,44.473],[-68.845,44.454],[-68.863,44.475],[-68.987,44.421],[-68.937,44.332],[-68.999,44.295],[-69.088,44.137],[-69.087,44.087],[-69.054,44.089],[-69.065,44.068],[-69.119,44.041],[-69.142,43.999],[-69.17,44.007],[-69.176,43.991],[-69.191,43.993],[-69.204,43.97],[-69.191,43.952],[-69.263,43.93],[-69.219,44.008],[-69.239,44.007],[-69.311,43.942],[-69.303,43.981],[-69.369,43.973],[-69.347,44.008],[-69.369,44.016],[-69.347,44.051],[-69.364,44.061],[-69.402,44.027],[-69.395,44.002],[-69.441,43.981],[-69.479,43.88],[-69.513,43.835],[-69.54,43.898],[-69.548,43.835],[-69.569,43.868],[-69.554,43.921],[-69.567,43.942],[-69.529,44.004],[-69.534,44.021],[-69.586,43.948],[-69.595,43.883],[-69.576,43.839],[-69.592,43.808],[-69.595,43.849],[-69.624,43.838],[-69.67,43.874],[-69.649,43.898],[-69.649,43.924],[-69.623,43.917],[-69.657,43.955],[-69.615,44.026],[-69.63,44.027],[-69.759,43.886],[-69.732,43.87],[-69.746,43.814],[-69.722,43.844],[-69.705,43.842],[-69.731,43.776],[-69.758,43.76],[-69.807,43.983],[-69.775,44.06],[-69.883,43.977],[-69.872,43.958],[-69.826,43.97],[-69.78,43.763],[-69.828,43.698],[-69.858,43.754],[-69.841,43.818],[-69.869,43.87],[-69.904,43.857],[-69.875,43.832],[-69.883,43.801],[-69.906,43.787],[-69.91,43.801],[-69.985,43.726],[-69.926,43.829],[-69.931,43.849],[-69.993,43.752],[-70.027,43.74],[-69.951,43.849],[-70.02,43.829],[-69.986,43.863],[-70.183,43.757],[-70.209,43.715],[-70.239,43.7],[-70.232,43.664],[-70.287,43.65],[-70.211,43.635],[-70.198,43.61],[-70.205,43.561],[-70.26,43.547],[-70.253,43.561],[-70.272,43.557],[-70.308,43.527],[-70.311,43.548],[-70.344,43.539],[-70.367,43.505],[-70.368,43.467],[-70.363,43.445],[-70.322,43.453],[-70.376,43.397],[-70.454,43.351],[-70.52,43.34],[-70.571,43.298],[-70.583,43.251],[-70.569,43.229],[-70.597,43.195],[-70.583,43.189],[-70.612,43.173],[-70.66,43.094],[-70.672,43.086],[-70.715,43.122],[-70.733,43.12],[-70.755,43.059],[-70.71,43.065],[-70.708,43.045],[-70.803,42.914],[-70.809,42.826],[-70.864,42.826],[-70.806,42.801],[-70.775,42.716],[-70.783,42.709],[-70.824,42.75],[-70.82,42.719],[-70.742,42.682],[-70.775,42.675],[-70.757,42.657],[-70.701,42.653],[-70.682,42.632],[-70.68,42.668],[-70.632,42.695],[-70.63,42.672],[-70.598,42.665],[-70.597,42.634],[-70.647,42.605],[-70.675,42.612],[-70.709,42.582],[-70.878,42.538],[-70.892,42.503],[-70.854,42.524],[-70.838,42.499],[-70.922,42.466],[-70.918,42.443],[-70.892,42.428],[-70.916,42.422],[-70.944,42.447],[-70.963,42.438],[-70.974,42.416],[-70.953,42.359],[-70.997,42.381],[-71.006,42.371],[-70.987,42.359],[-71.037,42.372],[-71.049,42.359],[-71.015,42.339],[-71.047,42.322],[-71.027,42.3],[-70.993,42.311],[-70.999,42.284],[-70.963,42.28],[-70.955,42.243],[-70.867,42.265],[-70.899,42.318],[-70.831,42.27],[-70.742,42.236],[-70.716,42.212],[-70.713,42.172],[-70.631,42.093],[-70.628,42.059],[-70.591,42.017],[-70.607,42.005],[-70.638,42.011],[-70.617,42.017],[-70.648,42.065],[-70.665,42.011],[-70.715,42.003],[-70.655,41.957],[-70.566,41.955],[-70.545,41.941],[-70.524,41.868],[-70.533,41.816],[-70.504,41.79],[-70.401,41.745],[-70.275,41.736],[-70.335,41.719],[-70.275,41.715],[-70.07,41.773],[-70.021,41.791],[-70.0,41.816],[-70.002,41.882],[-70.021,41.907],[-69.987,41.921],[-70.038,41.942],[-70.069,41.893],[-70.08,41.995],[-70.1,42.037],[-70.166,42.064],[-70.19,42.049],[-70.171,42.028],[-70.189,42.018],[-70.247,42.061],[-70.229,42.081],[-70.192,42.086],[-70.081,42.058],[-70.014,41.999],[-69.925,41.838],[-69.972,41.839],[-69.98,41.797],[-69.957,41.808],[-69.934,41.793],[-69.939,41.674],[-70.185,41.661],[-70.24,41.643],[-70.273,41.611],[-70.261,41.646],[-70.392,41.619],[-70.418,41.64],[-70.48,41.574],[-70.596,41.553],[-70.659,41.521],[-70.686,41.531],[-70.652,41.578],[-70.658,41.684],[-70.624,41.729],[-70.64,41.741],[-70.658,41.722],[-70.71,41.748],[-70.723,41.714],[-70.713,41.688],[-70.739,41.69],[-70.774,41.646],[-70.798,41.659],[-70.805,41.643],[-70.85,41.63],[-70.845,41.592],[-70.905,41.64],[-70.932,41.58],[-70.925,41.551],[-70.948,41.536],[-71.04,41.507],[-71.07,41.517],[-71.044,41.537],[-71.062,41.564],[-71.062,41.544],[-71.111,41.544],[-71.097,41.523],[-71.186,41.469],[-71.202,41.503],[-71.207,41.646],[-71.111,41.797],[-71.176,41.727],[-71.227,41.726],[-71.26,41.651],[-71.309,41.671],[-71.283,41.749],[-71.299,41.756],[-71.309,41.722],[-71.337,41.734],[-71.391,41.819],[-71.391,41.742],[-71.364,41.712],[-71.384,41.674],[-71.419,41.695],[-71.447,41.677],[-71.423,41.668],[-71.41,41.633],[-71.443,41.575],[-71.425,41.539],[-71.426,41.469],[-71.455,41.406],[-71.498,41.366],[-71.599,41.368],[-71.871,41.303],[-71.878,41.312],[-71.857,41.323],[-71.885,41.345],[-71.973,41.344],[-72.036,41.318],[-72.083,41.352],[-72.111,41.311],[-72.194,41.324],[-72.2,41.297],[-72.227,41.311],[-72.288,41.283],[-72.347,41.307],[-72.348,41.348],[-72.392,41.366],[-72.354,41.321],[-72.365,41.297],[-72.351,41.29],[-72.37,41.277],[-72.453,41.288],[-72.508,41.256],[-72.605,41.284],[-72.687,41.256],[-72.779,41.27],[-72.892,41.245],[-72.91,41.305],[-73.014,41.207],[-73.054,41.212],[-73.094,41.191],[-73.108,41.149],[-73.184,41.174],[-73.209,41.157],[-73.221,41.167],[-73.244,41.128],[-73.272,41.118],[-73.286,41.134],[-73.302,41.117],[-73.38,41.1],[-73.485,41.054],[-73.523,41.021],[-73.604,41.023],[-73.65,40.997],[-73.677,40.955],[-73.72,40.947],[-73.788,40.872],[-73.812,40.871],[-73.82,40.839],[-73.798,40.813],[-73.894,40.804],[-73.927,40.805],[-73.932,40.826],[-73.875,41.013],[-73.875,41.153],[-73.896,41.203],[-73.957,41.258],[-73.947,41.311],[-73.966,41.3],[-73.985,41.27],[-73.97,41.219],[-73.918,41.164],[-73.906,41.016],[-73.918,40.931],[-74.032,40.714],[-74.096,40.655],[-74.142,40.646],[-74.106,40.705],[-74.112,40.718],[-74.15,40.664],[-74.21,40.634],[-74.222,40.572],[-74.26,40.552],[-74.264,40.513],[-74.283,40.497],[-74.256,40.46],[-74.206,40.443],[-74.12,40.445],[-73.993,40.402],[-74.018,40.481],[-73.979,40.449],[-73.98,40.28],[-74.093,39.776],[-74.081,39.923],[-74.051,40.035],[-74.061,40.062],[-74.08,40.051],[-74.064,40.031],[-74.122,39.997],[-74.126,39.982],[-74.106,39.986],[-74.102,39.971],[-74.133,39.934],[-74.11,39.922],[-74.137,39.891],[-74.127,39.848],[-74.187,39.772],[-74.19,39.744],[-74.163,39.735],[-74.168,39.699],[-74.211,39.651],[-74.244,39.643],[-74.256,39.612],[-74.328,39.576],[-74.29,39.523],[-74.297,39.509],[-74.359,39.55],[-74.407,39.557],[-74.384,39.471],[-74.396,39.447],[-74.448,39.447],[-74.469,39.399],[-74.434,39.395],[-74.413,39.357],[-74.53,39.311],[-74.482,39.365],[-74.51,39.379],[-74.555,39.329],[-74.551,39.311],[-74.642,39.307],[-74.66,39.289],[-74.605,39.275],[-74.551,39.283],[-74.643,39.214],[-74.701,39.124],[-74.723,39.132],[-74.742,39.118],[-74.716,39.115],[-74.708,39.098],[-74.746,39.055],[-74.788,39.039],[-74.783,39.015],[-74.803,38.988],[-74.875,38.945],[-74.955,38.926],[-74.969,38.946],[-74.953,39.008],[-74.894,39.108],[-74.887,39.147],[-74.906,39.18],[-74.939,39.193],[-75.022,39.189],[-75.04,39.215],[-75.146,39.187],[-75.167,39.208],[-75.167,39.234],[-75.234,39.273],[-75.242,39.293],[-75.304,39.303],[-75.331,39.344],[-75.367,39.343],[-75.532,39.478],[-75.541,39.509],[-75.524,39.495],[-75.51,39.56],[-75.558,39.613],[-75.51,39.653],[-75.501,39.688],[-75.465,39.715],[-75.462,39.748],[-75.406,39.803],[-75.311,39.843],[-75.144,39.875],[-75.099,39.906],[-75.116,39.953],[-75.079,39.954],[-75.024,40.016],[-75.12,39.974],[-75.148,39.903],[-75.392,39.84],[-75.477,39.772],[-75.488,39.732],[-75.546,39.67],[-75.592,39.649],[-75.603,39.608],[-75.566,39.577],[-75.555,39.541],[-75.588,39.463],[-75.489,39.347],[-75.434,39.315],[-75.398,39.249],[-75.406,39.152],[-75.394,39.056],[-75.315,38.984],[-75.31,38.928],[-75.195,38.815],[-75.13,38.783],[-75.1,38.788],[-75.092,38.808],[-75.084,38.796],[-75.065,38.633],[-75.086,38.693],[-75.139,38.688],[-75.12,38.659],[-75.153,38.659],[-75.099,38.638],[-75.19,38.607],[-75.208,38.57],[-75.126,38.59],[-75.096,38.566],[-75.06,38.613],[-75.045,38.425],[-75.079,38.337],[-75.063,38.457],[-75.085,38.461],[-75.09,38.432],[-75.118,38.437],[-75.104,38.395],[-75.165,38.417],[-75.18,38.408],[-75.132,38.394],[-75.126,38.372],[-75.14,38.364],[-75.101,38.362],[-75.104,38.316],[-75.164,38.234],[-75.197,38.233],[-75.187,38.262],[-75.233,38.239],[-75.29,38.111],[-75.334,38.112],[-75.356,38.09],[-75.378,38.012],[-75.421,37.988],[-75.434,37.962],[-75.419,37.943],[-75.435,37.934],[-75.42,37.92],[-75.448,37.894],[-75.417,37.886],[-75.425,37.875],[-75.492,37.831],[-75.771,37.49],[-75.819,37.454],[-75.822,37.419],[-75.796,37.406],[-75.82,37.392],[-75.855,37.397],[-75.887,37.357],[-75.923,37.244],[-75.936,37.135],[-75.949,37.125],[-76.001,37.194],[-75.996,37.24],[-76.017,37.258],[-76.015,37.282],[-75.983,37.316],[-76.011,37.316],[-75.99,37.385],[-75.956,37.416],[-75.976,37.418],[-75.966,37.453],[-75.926,37.478],[-75.934,37.495],[-75.955,37.487],[-75.952,37.516],[-75.894,37.563],[-75.935,37.576],[-75.911,37.595],[-75.922,37.611],[-75.871,37.63],[-75.886,37.645],[-75.876,37.661],[-75.819,37.673],[-75.824,37.697],[-75.789,37.727],[-75.812,37.741],[-75.777,37.766],[-75.798,37.796],[-75.787,37.809],[-75.753,37.796],[-75.695,37.802],[-75.708,37.822],[-75.702,37.843],[-75.661,37.843],[-75.671,37.893],[-75.743,37.912],[-75.633,37.96],[-75.763,37.978],[-75.858,37.931],[-75.875,37.951],[-75.845,37.994],[-75.886,37.988],[-75.853,38.032],[-75.812,38.046],[-75.743,38.111],[-75.795,38.09],[-75.853,38.09],[-75.825,38.131],[-75.776,38.145],[-75.794,38.159],[-75.893,38.156],[-75.914,38.152],[-75.923,38.128],[-75.941,38.135],[-75.928,38.194],[-75.819,38.234],[-75.879,38.243],[-75.907,38.271],[-75.843,38.404],[-75.863,38.402],[-75.873,38.372],[-75.931,38.317],[-75.963,38.248],[-75.968,38.282],[-75.996,38.313],[-75.955,38.351],[-75.965,38.373],[-75.99,38.362],[-76.037,38.309],[-76.017,38.268],[-76.038,38.232],[-76.21,38.392],[-76.221,38.384],[-76.207,38.339],[-76.216,38.317],[-76.221,38.344],[-76.319,38.474],[-76.32,38.495],[-76.286,38.5],[-76.264,38.466],[-76.242,38.521],[-76.182,38.543],[-76.172,38.566],[-76.199,38.584],[-76.23,38.56],[-76.286,38.563],[-76.256,38.597],[-76.277,38.625],[-76.216,38.618],[-76.161,38.631],[-76.182,38.618],[-76.054,38.568],[-76.012,38.566],[-75.97,38.607],[-75.963,38.659],[-76.0,38.603],[-76.024,38.593],[-76.105,38.625],[-76.092,38.659],[-76.154,38.653],[-76.106,38.686],[-76.166,38.681],[-76.168,38.728],[-76.199,38.675],[-76.236,38.715],[-76.228,38.736],[-76.202,38.732],[-76.234,38.757],[-76.274,38.715],[-76.292,38.721],[-76.288,38.776],[-76.31,38.761],[-76.326,38.678],[-76.341,38.673],[-76.34,38.728],[-76.305,38.823],[-76.253,38.855],[-76.26,38.839],[-76.173,38.757],[-76.131,38.773],[-76.109,38.801],[-76.113,38.817],[-76.177,38.786],[-76.194,38.814],[-76.188,38.847],[-76.106,38.878],[-76.154,38.895],[-76.148,38.925],[-76.161,38.926],[-76.198,38.878],[-76.197,38.936],[-76.247,38.951],[-76.274,38.928],[-76.329,38.916],[-76.328,38.865],[-76.375,38.842],[-76.356,38.949],[-76.315,39.029],[-76.295,39.028],[-76.285,38.989],[-76.198,38.979],[-76.151,39.009],[-76.147,39.029],[-76.168,39.057],[-76.133,39.063],[-76.141,39.07],[-76.065,39.146],[-76.131,39.118],[-76.154,39.124],[-76.141,39.139],[-76.175,39.124],[-76.212,39.052],[-76.204,39.015],[-76.243,39.033],[-76.236,39.098],[-76.273,39.168],[-76.181,39.288],[-76.175,39.316],[-76.133,39.33],[-76.105,39.372],[-75.839,39.371],[-76.034,39.393],[-75.935,39.475],[-75.839,39.461],[-75.894,39.509],[-75.851,39.538],[-75.832,39.584],[-76.001,39.453],[-76.0,39.486],[-75.935,39.604],[-76.008,39.549],[-76.083,39.558],[-76.12,39.495],[-76.065,39.471],[-76.068,39.458],[-76.21,39.365],[-76.23,39.398],[-76.216,39.468],[-76.232,39.475],[-76.253,39.454],[-76.267,39.379],[-76.247,39.344],[-76.284,39.311],[-76.312,39.403],[-76.401,39.393],[-76.337,39.369],[-76.333,39.351],[-76.374,39.33],[-76.369,39.313],[-76.431,39.318],[-76.39,39.272],[-76.401,39.256],[-76.442,39.297],[-76.483,39.311],[-76.448,39.257],[-76.397,39.238],[-76.449,39.195],[-76.445,39.218],[-76.497,39.209],[-76.492,39.227],[-76.571,39.274],[-76.623,39.26],[-76.57,39.245],[-76.564,39.216],[-76.537,39.211],[-76.518,39.177],[-76.433,39.131],[-76.42,39.09],[-76.433,39.067],[-76.456,39.091],[-76.519,39.086],[-76.516,39.076],[-76.394,39.025],[-76.456,38.989],[-76.512,39.022],[-76.552,39.077],[-76.569,39.066],[-76.571,39.039],[-76.486,38.987],[-76.452,38.944],[-76.465,38.933],[-76.46,38.912],[-76.525,38.951],[-76.569,38.953],[-76.493,38.899],[-76.496,38.88],[-76.537,38.892],[-76.524,38.87],[-76.539,38.857],[-76.532,38.839],[-76.493,38.844],[-76.494,38.826],[-76.552,38.776],[-76.522,38.725],[-76.53,38.676],[-76.509,38.628],[-76.512,38.528],[-76.382,38.385],[-76.393,38.354],[-76.419,38.322],[-76.454,38.324],[-76.471,38.336],[-76.483,38.392],[-76.543,38.41],[-76.636,38.474],[-76.681,38.679],[-76.674,38.486],[-76.657,38.45],[-76.62,38.423],[-76.511,38.368],[-76.494,38.33],[-76.451,38.293],[-76.406,38.308],[-76.373,38.299],[-76.396,38.267],[-76.393,38.246],[-76.321,38.139],[-76.34,38.121],[-76.324,38.044],[-76.415,38.108],[-76.434,38.132],[-76.434,38.19],[-76.456,38.207],[-76.449,38.176],[-76.469,38.139],[-76.504,38.166],[-76.517,38.132],[-76.563,38.199],[-76.617,38.223],[-76.697,38.238],[-76.755,38.228],[-76.804,38.254],[-76.828,38.363],[-76.881,38.399],[-76.846,38.331],[-76.839,38.257],[-76.922,38.292],[-76.924,38.315],[-76.973,38.344],[-77.032,38.481],[-77.06,38.429],[-77.095,38.409],[-77.105,38.411],[-77.1,38.461],[-77.134,38.453],[-77.113,38.433],[-77.134,38.399],[-77.204,38.364],[-77.255,38.394],[-77.267,38.494],[-77.228,38.557],[-77.186,38.557],[-77.168,38.577],[-77.206,38.566],[-77.184,38.605],[-77.126,38.618],[-77.089,38.689],[-77.012,38.697],[-77.035,38.708],[-77.011,38.744],[-77.028,38.765],[-77.016,38.854],[-77.068,38.902],[-77.033,38.854],[-77.038,38.796],[-77.053,38.784],[-77.048,38.716],[-77.117,38.706],[-77.131,38.677],[-77.168,38.689],[-77.135,38.636],[-77.187,38.621],[-77.209,38.631],[-77.202,38.665],[-77.23,38.657],[-77.272,38.584],[-77.258,38.57],[-77.285,38.556],[-77.327,38.451],[-77.314,38.406],[-77.359,38.429],[-77.291,38.354],[-77.343,38.349],[-77.249,38.33],[-77.086,38.368],[-77.041,38.396],[-77.015,38.372],[-77.014,38.331],[-77.053,38.317],[-76.965,38.267],[-76.954,38.21],[-76.882,38.177],[-76.756,38.161],[-76.739,38.137],[-76.681,38.159],[-76.615,38.15],[-76.607,38.113],[-76.534,38.075],[-76.521,38.053],[-76.531,38.025],[-76.463,38.015],[-76.454,38.006],[-76.469,38.001],[-76.248,37.903],[-76.236,37.86],[-76.25,37.823],[-76.315,37.858],[-76.325,37.849],[-76.294,37.781],[-76.305,37.748],[-76.325,37.744],[-76.284,37.699],[-76.325,37.699],[-76.32,37.685],[-76.339,37.669],[-76.305,37.638],[-76.321,37.624],[-76.405,37.645],[-76.439,37.663],[-76.469,37.709],[-76.49,37.658],[-76.505,37.657],[-76.536,37.716],[-76.622,37.814],[-76.658,37.819],[-76.662,37.843],[-76.701,37.837],[-76.77,37.914],[-76.832,37.943],[-76.85,37.982],[-76.88,37.991],[-76.935,38.094],[-77.017,38.117],[-77.063,38.166],[-77.126,38.176],[-77.134,38.166],[-77.109,38.149],[-77.055,38.15],[-77.032,38.104],[-76.961,38.09],[-76.926,38.059],[-76.923,37.981],[-76.88,37.97],[-76.866,37.942],[-76.795,37.892],[-76.716,37.788],[-76.675,37.789],[-76.669,37.756],[-76.613,37.74],[-76.552,37.627],[-76.522,37.615],[-76.428,37.624],[-76.404,37.594],[-76.284,37.57],[-76.393,37.533],[-76.301,37.494],[-76.29,37.519],[-76.27,37.517],[-76.277,37.46],[-76.245,37.45],[-76.258,37.336],[-76.281,37.321],[-76.322,37.386],[-76.366,37.385],[-76.415,37.443],[-76.428,37.418],[-76.401,37.391],[-76.433,37.397],[-76.448,37.38],[-76.401,37.34],[-76.435,37.323],[-76.394,37.323],[-76.372,37.288],[-76.379,37.272],[-76.496,37.249],[-76.642,37.409],[-76.681,37.427],[-76.73,37.494],[-76.781,37.535],[-76.798,37.504],[-76.691,37.411],[-76.606,37.296],[-76.468,37.214],[-76.386,37.232],[-76.373,37.176],[-76.298,37.145],[-76.292,37.13],[-76.339,37.102],[-76.27,37.098],[-76.275,37.048],[-76.296,37.014],[-76.429,36.976],[-76.453,37.03],[-76.524,37.058],[-76.546,37.089],[-76.563,37.086],[-76.611,37.119],[-76.611,37.173],[-76.634,37.221],[-76.655,37.234],[-76.73,37.22],[-76.744,37.197],[-76.767,37.23],[-76.856,37.262],[-76.86,37.323],[-76.878,37.269],[-76.931,37.245],[-77.004,37.323],[-77.055,37.287],[-77.091,37.328],[-77.144,37.316],[-77.22,37.329],[-77.251,37.35],[-77.278,37.329],[-77.274,37.316],[-77.175,37.288],[-77.089,37.288],[-77.067,37.267],[-77.017,37.295],[-76.995,37.288],[-76.973,37.24],[-76.894,37.206],[-76.802,37.206],[-76.763,37.164],[-76.718,37.15],[-76.689,37.189],[-76.67,37.185],[-76.655,37.105],[-76.673,37.067],[-76.66,37.043],[-76.572,37.028],[-76.586,37.008],[-76.495,36.954],[-76.476,36.908],[-76.524,36.863],[-76.435,36.898],[-76.381,36.901],[-76.292,36.85],[-76.318,36.884],[-76.301,36.912],[-76.328,36.929],[-76.33,36.95],[-76.31,36.96],[-76.269,36.961],[-76.078,36.912],[-76.035,36.935],[-76.005,36.932],[-75.863,36.591],[-75.786,36.282],[-75.714,36.13],[-75.564,35.895],[-75.524,35.794],[-75.558,35.809],[-75.607,35.924],[-75.675,36.0],[-75.694,35.994],[-75.719,36.01],[-75.716,36.027],[-75.675,36.021],[-75.68,36.037],[-75.724,36.059],[-75.774,36.234],[-75.818,36.297],[-75.825,36.394],[-75.881,36.543],[-75.88,36.596],[-75.928,36.706],[-75.947,36.718],[-75.963,36.709],[-75.968,36.552],[-75.95,36.543],[-75.949,36.562],[-75.914,36.576],[-75.901,36.496],[-75.973,36.5],[-75.978,36.528],[-76.045,36.59],[-76.031,36.548],[-76.037,36.501],[-76.012,36.461],[-75.968,36.433],[-75.986,36.425],[-75.974,36.401],[-75.928,36.364],[-75.949,36.398],[-75.919,36.429],[-75.922,36.357],[-75.88,36.301],[-75.786,36.082],[-75.821,36.083],[-75.863,36.127],[-75.868,36.183],[-75.908,36.22],[-75.914,36.247],[-75.943,36.26],[-75.935,36.288],[-75.962,36.307],[-75.996,36.315],[-75.967,36.284],[-75.95,36.212],[-75.963,36.206],[-75.908,36.165],[-76.02,36.191],[-76.133,36.282],[-76.202,36.301],[-76.186,36.313],[-76.199,36.323],[-76.219,36.288],[-76.155,36.259],[-76.063,36.162],[-76.133,36.144],[-76.127,36.131],[-76.168,36.131],[-76.292,36.213],[-76.279,36.181],[-76.195,36.11],[-76.22,36.1],[-76.349,36.142],[-76.463,36.206],[-76.435,36.165],[-76.312,36.096],[-76.412,36.083],[-76.468,36.031],[-76.577,36.012],[-76.627,36.062],[-76.644,36.038],[-76.687,36.056],[-76.73,36.182],[-76.68,36.288],[-76.73,36.323],[-76.702,36.285],[-76.752,36.214],[-76.757,36.127],[-76.704,36.009],[-76.689,36.007],[-76.73,35.945],[-76.558,35.938],[-76.42,35.981],[-76.387,35.973],[-76.38,35.932],[-76.353,35.945],[-76.264,35.925],[-76.307,35.958],[-76.195,35.994],[-76.1,36.0],[-76.048,35.984],[-76.031,35.953],[-76.053,35.963],[-76.072,35.919],[-76.024,35.932],[-76.046,35.889],[-76.086,35.87],[-76.051,35.819],[-76.056,35.793],[-76.124,35.795],[-76.058,35.768],[-76.042,35.738],[-76.058,35.726],[-76.037,35.699],[-76.054,35.684],[-76.141,35.699],[-76.124,35.674],[-76.045,35.672],[-76.037,35.651],[-75.995,35.73],[-75.99,35.887],[-75.935,35.925],[-75.901,35.89],[-75.861,35.881],[-75.908,35.938],[-75.825,35.932],[-75.867,35.945],[-75.853,35.98],[-75.791,35.933],[-75.722,35.829],[-75.743,35.768],[-75.721,35.705],[-75.773,35.697],[-75.74,35.633],[-75.782,35.599],[-75.784,35.576],[-75.839,35.569],[-75.823,35.593],[-75.866,35.596],[-75.886,35.637],[-75.897,35.579],[-75.978,35.525],[-75.973,35.497],[-76.011,35.479],[-76.003,35.465],[-76.028,35.419],[-76.056,35.441],[-76.076,35.405],[-76.065,35.384],[-76.118,35.373],[-76.15,35.347],[-76.236,35.353],[-76.253,35.374],[-76.28,35.351],[-76.355,35.413],[-76.352,35.364],[-76.374,35.343],[-76.421,35.377],[-76.38,35.377],[-76.394,35.441],[-76.418,35.465],[-76.442,35.404],[-76.466,35.411],[-76.483,35.398],[-76.463,35.377],[-76.498,35.391],[-76.524,35.418],[-76.504,35.431],[-76.56,35.456],[-76.545,35.472],[-76.575,35.497],[-76.545,35.513],[-76.495,35.507],[-76.463,35.541],[-76.585,35.55],[-76.647,35.521],[-76.606,35.493],[-76.62,35.466],[-76.593,35.444],[-76.606,35.425],[-76.579,35.404],[-76.6,35.395],[-76.65,35.415],[-76.647,35.438],[-76.758,35.419],[-76.822,35.453],[-76.994,35.497],[-77.052,35.534],[-77.026,35.492],[-76.994,35.482],[-76.976,35.438],[-76.945,35.452],[-76.904,35.444],[-76.694,35.354],[-76.497,35.312],[-76.473,35.277],[-76.493,35.23],[-76.565,35.239],[-76.53,35.218],[-76.53,35.2],[-76.588,35.209],[-76.675,35.171],[-76.587,35.15],[-76.572,35.157],[-76.586,35.164],[-76.572,35.178],[-76.555,35.15],[-76.561,35.124],[-76.726,35.001],[-76.764,34.989],[-76.874,35.009],[-76.946,35.069],[-76.996,35.088],[-77.043,35.144],[-77.079,35.157],[-76.94,34.98],[-76.806,34.945],[-76.757,34.91],[-76.632,34.987],[-76.54,34.932],[-76.569,34.993],[-76.518,34.997],[-76.49,34.973],[-76.483,35.027],[-76.454,35.073],[-76.435,35.051],[-76.442,35.017],[-76.419,34.987],[-76.464,34.968],[-76.456,34.938],[-76.325,34.976],[-76.353,35.027],[-76.322,35.02],[-76.27,34.965],[-76.305,34.938],[-76.34,34.94],[-76.336,34.899],[-76.355,34.877],[-76.394,34.863],[-76.408,34.883],[-76.421,34.84],[-76.504,34.767],[-76.504,34.74],[-76.566,34.739],[-76.588,34.767],[-76.572,34.781],[-76.616,34.816],[-76.633,34.709],[-76.658,34.722],[-76.671,34.791],[-76.685,34.801],[-76.735,34.786],[-76.771,34.753],[-76.73,34.767],[-76.702,34.726],[-76.896,34.739],[-77.093,34.677],[-77.103,34.694],[-77.086,34.705],[-77.113,34.76],[-77.132,34.762],[-77.12,34.726],[-77.137,34.682],[-77.175,34.691],[-77.167,34.667],[-77.254,34.594],[-77.337,34.561],[-77.401,34.589],[-77.333,34.65],[-77.395,34.712],[-77.378,34.719],[-77.382,34.732],[-77.436,34.753],[-77.422,34.685],[-77.397,34.684],[-77.382,34.632],[-77.45,34.609],[-77.427,34.579],[-77.383,34.562],[-77.379,34.527],[-77.536,34.469],[-77.73,34.316],[-77.833,34.207],[-77.874,34.122],[-77.897,34.0],[-77.922,34.0],[-77.922,34.109],[-77.956,34.191],[-77.942,34.068],[-77.95,34.0],[-82.0,34.0],[-82.0,48.0],[-69.794,48.0],[-69.826,47.97]],[[-65.017,43.727],[-65.034,43.712],[-65.053,43.721],[-65.06,43.703],[-65.077,43.711],[-65.073,43.745],[-65.087,43.758],[-65.129,43.675],[-65.151,43.689],[-65.142,43.751],[-65.178,43.71],[-65.238,43.806],[-65.238,43.784],[-65.255,43.776],[-65.225,43.719],[-65.25,43.673],[-65.327,43.696],[-65.314,43.744],[-65.323,43.765],[-65.351,43.737],[-65.368,43.744],[-65.334,43.67],[-65.341,43.617],[-65.358,43.604],[-65.341,43.545],[-65.371,43.579],[-65.402,43.565],[-65.457,43.6],[-65.402,43.504],[-65.416,43.5],[-65.429,43.545],[-65.45,43.56],[-65.455,43.535],[-65.484,43.524],[-65.475,43.471],[-65.547,43.532],[-65.546,43.556],[-65.566,43.574],[-65.669,43.497],[-65.73,43.513],[-65.74,43.577],[-65.752,43.587],[-65.754,43.552],[-65.778,43.568],[-65.779,43.689],[-65.807,43.655],[-65.792,43.634],[-65.8,43.606],[-65.815,43.632],[-65.82,43.709],[-65.862,43.806],[-65.862,43.771],[-65.877,43.77],[-65.909,43.819],[-65.937,43.826],[-65.93,43.806],[-65.971,43.78],[-65.997,43.854],[-66.004,43.81],[-65.963,43.737],[-65.98,43.706],[-65.991,43.703],[-65.992,43.731],[-66.006,43.7],[-66.024,43.698],[-66.042,43.746],[-66.06,43.716],[-66.079,43.772],[-66.122,43.744],[-66.134,43.81],[-66.111,43.848],[-66.128,43.85],[-66.15,43.826],[-66.149,43.852],[-66.17,43.86],[-66.15,43.932],[-66.163,43.976],[-66.15,44.01],[-66.183,44.084],[-66.21,44.086],[-66.191,44.165],[-66.142,44.231],[-66.095,44.374],[-65.966,44.489],[-65.867,44.543],[-65.84,44.573],[-65.849,44.587],[-65.943,44.583],[-66.197,44.391],[-66.192,44.417],[-65.999,44.58],[-65.786,44.696],[-65.756,44.657],[-65.757,44.611],[-65.692,44.621],[-65.537,44.737],[-65.429,44.778],[-65.742,44.668],[-65.759,44.683],[-65.723,44.727],[-65.398,44.895],[-65.232,44.955],[-65.181,44.993],[-65.0,45.071],[-65.0,43.775],[-65.039,43.832]],[[-71.885,41.045],[-72.407,40.862],[-72.461,40.853],[-72.447,40.879],[-72.497,40.884],[-72.491,40.847],[-72.502,40.839],[-72.724,40.77],[-72.738,40.774],[-72.651,40.797],[-72.727,40.808],[-72.765,40.783],[-72.828,40.79],[-72.818,40.768],[-72.853,40.749],[-72.879,40.746],[-72.889,40.766],[-72.947,40.742],[-73.012,40.75],[-73.033,40.731],[-73.099,40.72],[-73.129,40.73],[-73.158,40.7],[-73.233,40.715],[-73.275,40.687],[-73.372,40.662],[-73.561,40.638],[-73.653,40.601],[-73.668,40.626],[-73.711,40.61],[-73.71,40.595],[-73.575,40.593],[-73.582,40.584],[-73.768,40.59],[-73.939,40.542],[-73.939,40.555],[-73.769,40.619],[-73.83,40.649],[-73.869,40.64],[-73.893,40.614],[-73.878,40.582],[-73.988,40.569],[-74.004,40.571],[-74.012,40.579],[-73.998,40.59],[-74.04,40.62],[-74.015,40.678],[-73.969,40.709],[-73.957,40.743],[-73.909,40.789],[-73.861,40.776],[-73.823,40.797],[-73.779,40.792],[-73.758,40.771],[-73.756,40.833],[-73.74,40.834],[-73.715,40.805],[-73.697,40.822],[-73.733,40.844],[-73.72,40.866],[-73.674,40.857],[-73.653,40.824],[-73.653,40.868],[-73.633,40.9],[-73.52,40.918],[-73.515,40.9],[-73.549,40.891],[-73.511,40.877],[-73.508,40.894],[-73.493,40.892],[-73.48,40.877],[-73.468,40.894],[-73.494,40.927],[-73.486,40.946],[-73.431,40.933],[-73.441,40.915],[-73.42,40.9],[-73.358,40.9],[-73.361,40.925],[-73.4,40.925],[-73.402,40.954],[-73.374,40.936],[-73.235,40.908],[-73.179,40.919],[-73.148,40.946],[-73.153,40.962],[-73.113,40.973],[-73.091,40.948],[-73.076,40.972],[-72.781,40.965],[-72.628,40.984],[-72.472,41.056],[-72.445,41.086],[-72.413,41.09],[-72.343,41.141],[-72.276,41.163],[-72.247,41.156],[-72.247,41.135],[-72.289,41.113],[-72.304,41.132],[-72.412,41.065],[-72.415,41.054],[-72.385,41.044],[-72.391,41.031],[-72.437,41.026],[-72.438,40.984],[-72.455,41.004],[-72.521,40.985],[-72.58,40.933],[-72.616,40.928],[-72.625,40.908],[-72.481,40.898],[-72.367,40.995],[-72.327,40.999],[-72.322,41.036],[-72.307,41.036],[-72.298,41.006],[-72.27,41.002],[-72.234,41.044],[-72.187,41.009],[-72.18,41.047],[-72.155,41.055],[-72.109,41.001],[-71.993,41.05],[-71.959,41.046],[-71.958,41.07],[-71.919,41.059],[-71.931,41.079],[-71.857,41.072]],[[-73.502,45.609],[-73.541,45.548],[-73.541,45.483],[-73.598,45.443],[-73.795,45.467],[-73.925,45.43],[-73.974,45.445],[-73.875,45.493],[-73.85,45.521],[-73.767,45.527],[-73.694,45.555],[-73.61,45.647],[-73.517,45.704],[-73.471,45.713]],[[-68.307,44.308],[-68.32,44.285],[-68.296,44.25],[-68.341,44.224],[-68.348,44.24],[-68.368,44.233],[-68.414,44.259],[-68.424,44.274],[-68.405,44.285],[-68.435,44.3],[-68.41,44.36],[-68.367,44.386],[-68.376,44.404],[-68.355,44.423],[-68.274,44.439],[-68.185,44.357],[-68.177,44.328],[-68.241,44.295],[-68.283,44.292]],[[-70.696,41.352],[-70.776,41.304],[-70.846,41.347],[-70.782,41.354],[-70.715,41.42],[-70.605,41.474],[-70.593,41.472],[-70.604,41.448],[-70.57,41.474],[-70.556,41.469],[-70.546,41.444],[-70.576,41.428],[-70.517,41.414],[-70.507,41.363]],[[-70.891,46.932],[-71.031,46.863],[-71.114,46.859],[-71.125,46.877],[-70.885,47.027],[-70.816,47.024],[-70.815,46.999]],[[-66.735,44.759],[-66.761,44.755],[-66.69,44.62],[-66.709,44.614],[-66.743,44.653],[-66.783,44.661],[-66.839,44.65],[-66.876,44.606],[-66.906,44.606],[-66.885,44.689],[-66.826,44.788],[-66.769,44.796],[-66.757,44.778],[-66.743,44.782]],[[-73.759,45.653],[-73.676,45.69],[-73.565,45.699],[-73.636,45.649],[-73.718,45.562],[-73.78,45.547],[-73.865,45.554],[-73.849,45.584]],[[-69.967,41.249],[-70.138,41.247],[-70.278,41.308],[-70.082,41.293],[-70.031,41.318],[-70.014,41.345],[-70.076,41.311],[-70.044,41.351],[-70.037,41.373],[-70.054,41.393],[-70.04,41.394],[-69.958,41.276]],[[-75.525,35.244],[-75.736,35.188],[-75.69,35.231],[-75.675,35.226],[-75.516,35.291],[-75.485,35.457],[-75.489,35.521],[-75.469,35.565],[-75.517,35.781],[-75.487,35.744],[-75.452,35.583],[-75.491,35.336]],[[-74.084,40.65],[-74.054,40.603],[-74.102,40.555],[-74.192,40.511],[-74.251,40.501],[-74.242,40.539],[-74.201,40.57],[-74.182,40.637],[-74.126,40.633]],[[-71.221,41.661],[-71.234,41.489],[-71.265,41.496],[-71.303,41.466],[-71.355,41.458],[-71.351,41.478],[-71.309,41.495],[-71.326,41.52],[-71.268,41.633]],[[-73.921,45.334],[-73.993,45.272],[-74.048,45.258],[-74.139,45.251],[-74.165,45.27],[-74.163,45.288],[-74.121,45.309],[-74.044,45.306]],[[-75.19,38.09],[-75.326,37.892],[-75.379,37.856],[-75.393,37.865],[-75.389,37.878],[-75.358,37.874],[-75.35,37.889],[-75.374,37.898],[-75.368,37.909],[-75.33,37.922],[-75.2,38.104],[-75.179,38.168],[-75.092,38.303]],[[-68.656,44.199],[-68.623,44.171],[-68.682,44.153],[-68.72,44.172],[-68.711,44.19],[-68.725,44.219],[-68.69,44.219],[-68.695,44.25],[-68.679,44.27],[-68.623,44.25],[-68.609,44.213]],[[-76.202,34.945],[-76.396,34.788],[-76.531,34.589],[-76.539,34.608],[-76.525,34.638],[-76.408,34.794],[-76.305,34.883]],[[-75.905,37.234],[-75.874,37.29],[-75.852,37.271],[-75.877,37.241],[-75.877,37.206],[-75.811,37.2],[-75.887,37.123],[-75.929,37.112],[-75.893,37.141]],[[-68.807,44.038],[-68.869,44.048],[-68.868,44.079],[-68.91,44.096],[-68.902,44.114],[-68.773,44.082],[-68.775,44.062]],[[-75.688,35.938],[-75.613,35.863],[-75.625,35.83],[-75.659,35.836],[-75.678,35.887],[-75.73,35.939]],[[-74.017,40.699],[-73.928,40.878],[-73.918,40.875],[-73.939,40.828],[-73.933,40.797],[-73.976,40.714]],[[-72.992,40.688],[-73.246,40.624],[-73.305,40.63],[-73.04,40.682],[-72.757,40.769]],[[-68.937,44.106],[-68.928,44.142],[-68.857,44.181],[-68.811,44.169],[-68.811,44.149],[-68.852,44.125],[-68.901,44.134]],[[-73.358,40.64],[-73.248,40.648],[-73.574,40.575],[-73.566,40.59]],[[-66.919,44.837],[-66.982,44.872],[-66.958,44.878],[-66.934,44.941],[-66.905,44.956],[-66.893,44.906],[-66.931,44.87]],[[-76.021,37.961],[-76.026,37.914],[-76.027,37.951],[-76.044,37.949],[-76.051,37.994],[-76.003,38.001],[-76.039,38.021],[-76.017,38.039],[-75.987,38.019],[-75.981,37.993],[-75.996,37.945]],[[-68.503,44.149],[-68.507,44.16],[-68.46,44.185],[-68.417,44.182],[-68.391,44.163],[-68.404,44.134],[-68.432,44.129],[-68.454,44.151]],[[-72.283,41.069],[-72.276,41.032],[-72.371,41.055],[-72.34,41.104]],[[-74.359,39.402],[-74.426,39.394],[-74.448,39.42],[-74.431,39.425],[-74.4,39.399],[-74.359,39.447],[-74.368,39.465],[-74.302,39.465]],[[-65.598,43.445],[-65.629,43.422],[-65.627,43.445],[-65.656,43.463],[-65.608,43.483],[-65.617,43.508],[-65.605,43.514],[-65.56,43.511]],[[-77.054,34.675],[-76.734,34.718],[-76.681,34.705],[-76.828,34.703],[-77.1,34.65]],[[-66.313,44.251],[-66.328,44.258],[-66.286,44.325],[-66.232,44.387],[-66.203,44.392]],[[-66.974,45.018],[-66.939,45.025],[-66.986,44.926],[-67.017,44.979]],[[-70.679,41.51],[-70.791,41.449],[-70.84,41.451],[-70.711,41.519]],[[-68.654,44.052],[-68.626,44.091],[-68.607,44.089],[-68.608,44.024],[-68.656,44.01]],[[-71.393,41.463],[-71.399,41.503],[-71.378,41.578],[-71.359,41.566],[-71.357,41.537],[-71.371,41.482]],[[-73.901,45.369],[-73.951,45.371],[-73.981,45.413],[-73.858,45.389]],[[-70.436,47.377],[-70.411,47.414],[-70.324,47.427],[-70.393,47.373]],[[-71.614,41.155],[-71.579,41.226],[-71.554,41.215],[-71.566,41.194],[-71.549,41.152]],[[-77.353,34.528],[-77.515,34.454],[-77.634,34.362],[-77.579,34.425],[-77.45,34.496]],[[-71.357,41.632],[-71.344,41.671],[-71.303,41.626],[-71.315,41.581],[-71.337,41.582],[-71.331,41.611]],[[-69.669,43.943],[-69.715,43.859],[-69.73,43.891],[-69.678,43.968]],[[-74.098,39.756],[-74.256,39.522],[-74.24,39.575]],[[-72.022,41.277],[-71.994,41.283],[-71.921,41.291],[-71.999,41.252],[-72.039,41.249]],[[-68.53,44.331],[-68.512,44.379],[-68.496,44.376],[-68.475,44.324],[-68.484,44.314]],[[-70.465,41.36],[-70.501,41.394],[-70.456,41.43],[-70.447,41.367]],[[-76.024,38.178],[-76.033,38.149],[-76.084,38.161],[-76.079,38.183],[-76.049,38.2]],[[-68.917,44.345],[-68.884,44.392],[-68.859,44.358],[-68.904,44.319]],[[-75.77,35.198],[-75.908,35.136],[-76.017,35.075],[-75.99,35.123],[-75.94,35.127]],[[-67.582,44.514],[-67.566,44.461],[-67.585,44.444],[-67.616,44.505]],[[-76.037,35.061],[-76.126,35.012],[-76.147,34.992],[-76.078,35.072]],[[-68.901,44.311],[-68.885,44.3],[-68.934,44.236],[-68.924,44.281],[-68.943,44.29]],[[-72.078,41.1],[-72.101,41.054],[-72.108,41.091],[-72.142,41.097],[-72.131,41.12]],[[-70.021,41.551],[-69.965,41.651],[-69.959,41.633],[-70.002,41.554]],[[-69.652,43.79],[-69.689,43.828],[-69.673,43.853],[-69.647,43.837]],[[-66.99,44.898],[-67.045,44.927],[-67.038,44.955],[-66.986,44.91]],[[-76.006,38.076],[-76.057,38.093],[-76.035,38.093],[-76.045,38.111],[-76.019,38.13]],[[-75.671,37.477],[-75.634,37.558],[-75.6,37.575]],[[-75.67,37.463],[-75.656,37.462],[-75.66,37.443],[-75.719,37.368]],[[-76.13,38.244],[-76.137,38.233],[-76.178,38.249],[-76.197,38.29],[-76.178,38.293],[-76.165,38.251]],[[-77.823,34.172],[-77.86,34.1],[-77.874,34.088],[-77.844,34.167]],[[-76.538,34.642],[-76.655,34.691],[-76.565,34.671]],[[-73.947,45.498],[-73.896,45.524],[-73.886,45.523],[-73.899,45.501],[-73.932,45.489]],[[-68.423,44.374],[-68.417,44.356],[-68.441,44.326],[-68.452,44.353]],[[-70.849,41.434],[-70.949,41.414],[-70.859,41.448]],[[-67.271,44.613],[-67.302,44.596],[-67.322,44.603],[-67.303,44.625]],[[-68.249,44.26],[-68.238,44.237],[-68.279,44.242],[-68.279,44.258]],[[-75.947,37.085],[-75.974,37.085],[-75.981,37.103],[-75.947,37.105]],[[-68.341,44.122],[-68.331,44.111],[-68.37,44.099],[-68.376,44.113]],[[-75.341,37.956],[-75.385,37.908],[-75.411,37.904]],[[106.032,19.999],[105.956,19.925],[105.957,19.876],[105.936,19.848],[105.929,19.794],[105.915,19.807],[105.867,19.773],[105.929,19.78],[105.895,19.721],[105.867,19.721],[105.826,19.642],[105.819,19.588],[105.818,19.61],[105.804,19.613],[105.791,19.603],[105.792,19.588],[105.805,19.609],[105.819,19.574],[105.813,19.423],[105.799,19.431],[105.771,19.403],[105.81,19.321],[105.813,19.307],[105.792,19.321],[105.809,19.28],[105.781,19.265],[105.772,19.236],[105.743,19.232],[105.737,19.108],[105.696,19.081],[105.668,19.09],[105.614,18.999],[105.635,18.91],[105.717,18.855],[105.703,18.834],[105.675,18.855],[105.689,18.827],[105.72,18.824],[105.752,18.786],[105.751,18.663],[105.77,18.672],[105.764,18.759],[105.783,18.747],[105.826,18.594],[105.879,18.511],[105.915,18.473],[105.949,18.471],[105.977,18.402],[106.11,18.276],[106.112,18.263],[106.093,18.259],[106.166,18.266],[106.271,18.204],[106.346,18.133],[106.354,18.115],[106.324,18.118],[106.306,18.1],[106.34,18.1],[106.347,18.059],[106.36,18.1],[106.395,18.1],[106.422,18.128],[106.435,18.124],[106.428,18.073],[106.525,17.95],[106.455,17.882],[106.436,17.882],[106.451,17.866],[106.443,17.847],[106.47,17.748],[106.498,17.711],[106.449,17.716],[106.436,17.739],[106.375,17.765],[106.285,17.772],[106.429,17.731],[106.383,17.719],[106.38,17.699],[106.409,17.683],[106.395,17.703],[106.417,17.713],[106.504,17.683],[106.635,17.47],[106.764,17.336],[107.112,17.088],[107.127,17.06],[107.121,17.019],[107.204,16.919],[107.142,16.868],[107.19,16.875],[107.189,16.892],[107.216,16.908],[107.605,16.596],[107.635,16.587],[107.596,16.591],[107.474,16.653],[107.443,16.648],[107.635,16.559],[107.608,16.545],[107.663,16.552],[107.649,16.521],[107.663,16.497],[107.697,16.52],[107.841,16.38],[107.794,16.379],[107.824,16.305],[107.896,16.278],[107.938,16.312],[107.93,16.353],[107.945,16.357],[108.0,16.322],[108.0,10.703],[107.898,10.72],[107.824,10.692],[107.768,10.65],[107.581,10.57],[107.511,10.502],[107.43,10.468],[107.334,10.454],[107.272,10.378],[107.19,10.405],[107.218,10.426],[107.217,10.434],[107.176,10.477],[107.142,10.481],[107.136,10.467],[107.103,10.49],[107.06,10.481],[107.06,10.508],[107.032,10.474],[107.026,10.501],[106.991,10.481],[107.033,10.526],[107.032,10.607],[107.011,10.638],[107.026,10.631],[107.024,10.656],[106.984,10.699],[106.98,10.685],[107.011,10.655],[107.002,10.617],[107.025,10.604],[107.011,10.563],[107.027,10.544],[107.019,10.534],[106.998,10.549],[106.991,10.625],[106.984,10.567],[107.011,10.522],[106.964,10.467],[106.964,10.501],[106.938,10.549],[106.943,10.601],[106.882,10.652],[106.829,10.63],[106.786,10.68],[106.748,10.674],[106.737,10.658],[106.772,10.604],[106.752,10.576],[106.733,10.522],[106.689,10.504],[106.656,10.522],[106.669,10.495],[106.594,10.439],[106.58,10.488],[106.582,10.453],[106.597,10.433],[106.615,10.437],[106.656,10.474],[106.67,10.433],[106.69,10.433],[106.714,10.468],[106.741,10.468],[106.788,10.393],[106.791,10.285],[106.598,10.289],[106.422,10.317],[106.48,10.281],[106.721,10.2],[106.798,10.157],[106.791,10.11],[106.737,10.054],[106.704,10.049],[106.697,10.084],[106.669,10.032],[106.684,10.012],[106.664,10.006],[106.649,9.974],[106.591,9.981],[106.469,10.059],[106.36,10.221],[106.292,10.262],[106.349,10.215],[106.368,10.156],[106.462,10.036],[106.696,9.897],[106.669,9.843],[106.676,9.867],[106.663,9.884],[106.638,9.826],[106.587,9.823],[106.504,9.905],[106.395,9.974],[106.145,10.229],[106.113,10.234],[106.158,10.195],[106.193,10.12],[106.476,9.862],[106.538,9.751],[106.575,9.739],[106.576,9.649],[106.544,9.585],[106.485,9.547],[106.385,9.548],[106.25,9.631],[106.065,9.804],[105.933,9.955],[105.819,10.008],[106.073,9.748],[106.093,9.693],[106.197,9.541],[106.211,9.47],[106.169,9.418],[106.195,9.399],[106.193,9.369],[105.539,9.129],[105.408,9.001],[105.315,8.812],[105.259,8.76],[105.184,8.741],[105.101,8.634],[104.856,8.566],[104.752,8.591],[104.72,8.614],[104.759,8.616],[104.835,8.66],[104.82,8.691],[104.912,8.685],[104.963,8.719],[104.907,8.7],[104.853,8.713],[104.853,8.729],[104.929,8.747],[104.922,8.809],[104.817,8.771],[104.775,8.818],[104.812,8.937],[104.811,9.133],[104.857,9.738],[104.893,9.851],[104.97,9.854],[105.055,9.933],[105.087,9.936],[105.113,9.857],[105.1,9.974],[105.043,10.055],[104.984,10.103],[104.901,10.097],[104.869,10.116],[104.805,10.207],[104.772,10.227],[104.707,10.222],[104.651,10.144],[104.613,10.144],[104.589,10.261],[104.552,10.296],[104.537,10.282],[104.499,10.371],[104.525,10.39],[104.525,10.419],[104.486,10.383],[104.454,10.38],[104.456,10.407],[104.432,10.446],[104.408,10.446],[104.363,10.488],[104.298,10.481],[104.286,10.54],[104.25,10.57],[104.223,10.57],[104.207,10.55],[104.089,10.555],[103.946,10.588],[103.894,10.658],[103.873,10.66],[103.866,10.699],[103.863,10.604],[103.821,10.544],[103.767,10.535],[103.702,10.563],[103.747,10.509],[103.624,10.501],[103.606,10.556],[103.57,10.555],[103.544,10.596],[103.502,10.617],[103.567,10.727],[103.689,10.741],[103.672,10.758],[103.678,10.801],[103.722,10.845],[103.722,10.895],[103.66,11.03],[103.675,11.064],[103.604,11.091],[103.562,11.152],[103.503,11.166],[103.496,11.139],[103.469,11.152],[103.474,11.134],[103.448,11.09],[103.468,11.099],[103.47,11.089],[103.431,11.006],[103.415,10.946],[103.421,10.909],[103.402,10.884],[103.352,10.872],[103.344,10.895],[103.277,10.933],[103.219,10.892],[103.223,10.878],[103.181,10.864],[103.127,10.881],[103.14,10.899],[103.096,10.934],[103.113,10.971],[103.098,11.08],[103.118,11.149],[103.089,11.218],[103.058,11.221],[103.079,11.245],[103.079,11.274],[103.134,11.316],[103.153,11.303],[103.152,11.318],[103.14,11.358],[103.113,11.344],[103.1,11.356],[103.064,11.447],[103.085,11.433],[103.13,11.46],[103.174,11.426],[103.133,11.494],[103.14,11.509],[103.113,11.468],[103.064,11.504],[103.058,11.591],[103.037,11.605],[103.03,11.543],[102.975,11.529],[102.955,11.557],[102.975,11.57],[103.003,11.55],[102.982,11.584],[102.994,11.636],[103.043,11.625],[103.014,11.639],[103.017,11.66],[102.995,11.653],[102.989,11.673],[102.969,11.638],[102.986,11.703],[103.022,11.721],[103.067,11.708],[103.085,11.728],[103.056,11.716],[103.023,11.735],[102.982,11.714],[102.956,11.767],[102.893,11.83],[102.969,11.714],[102.955,11.57],[102.906,11.666],[102.893,11.77],[102.777,11.903],[102.767,12.012],[102.632,12.152],[102.654,12.159],[102.605,12.204],[102.606,12.221],[102.562,12.202],[102.557,12.184],[102.582,12.049],[102.554,12.057],[102.532,12.114],[102.474,12.149],[102.35,12.196],[102.324,12.18],[102.29,12.194],[102.263,12.29],[102.315,12.291],[102.36,12.347],[102.337,12.376],[102.324,12.365],[102.345,12.345],[102.292,12.318],[102.286,12.386],[102.304,12.427],[102.27,12.393],[102.27,12.44],[102.242,12.426],[102.222,12.44],[102.201,12.434],[102.214,12.42],[102.209,12.399],[102.236,12.414],[102.243,12.403],[102.243,12.372],[102.273,12.326],[102.265,12.306],[102.124,12.411],[102.087,12.465],[102.072,12.489],[102.078,12.509],[102.086,12.498],[102.099,12.496],[102.085,12.504],[102.112,12.537],[102.093,12.523],[102.078,12.53],[102.099,12.543],[102.048,12.542],[102.064,12.571],[102.009,12.565],[102.043,12.524],[102.064,12.523],[102.057,12.468],[102.009,12.534],[101.961,12.537],[101.95,12.606],[101.934,12.584],[101.948,12.53],[101.9,12.57],[101.893,12.584],[101.913,12.578],[101.909,12.594],[101.878,12.606],[101.83,12.673],[101.766,12.706],[101.686,12.702],[101.66,12.66],[101.581,12.653],[101.571,12.632],[101.465,12.632],[101.418,12.596],[101.323,12.642],[101.088,12.681],[100.989,12.649],[100.974,12.598],[100.926,12.619],[100.941,12.636],[100.918,12.663],[100.858,12.653],[100.871,12.674],[100.851,12.674],[100.865,12.701],[100.837,12.708],[100.868,12.771],[100.892,12.763],[100.92,12.811],[100.865,12.92],[100.892,12.948],[100.9,12.982],[100.934,13.003],[100.906,13.074],[100.878,13.098],[100.945,13.201],[100.912,13.294],[100.932,13.338],[100.981,13.359],[100.985,13.418],[100.971,13.437],[100.996,13.496],[100.963,13.471],[100.889,13.468],[100.68,13.509],[100.592,13.555],[100.598,13.612],[100.584,13.534],[100.556,13.511],[100.337,13.482],[100.275,13.517],[100.237,13.477],[100.053,13.413],[100.022,13.367],[100.001,13.372],[100.016,13.366],[100.006,13.333],[99.963,13.31],[99.961,13.292],[99.999,13.218],[100.074,13.153],[100.104,13.057],[100.053,12.966],[100.024,12.847],[99.988,12.79],[99.96,12.668],[99.981,12.455],[100.012,12.369],[99.983,12.27],[100.009,12.241],[100.02,12.193],[99.955,12.072],[99.831,11.925],[99.823,11.879],[99.837,11.843],[99.81,11.825],[99.817,11.741],[99.78,11.737],[99.752,11.71],[99.642,11.523],[99.626,11.44],[99.569,11.334],[99.566,11.276],[99.586,11.195],[99.569,11.179],[99.562,11.199],[99.529,11.187],[99.496,11.133],[99.515,11.039],[99.494,10.967],[99.512,10.866],[99.494,10.878],[99.443,10.87],[99.435,10.802],[99.375,10.712],[99.374,10.681],[99.313,10.647],[99.288,10.563],[99.24,10.522],[99.268,10.508],[99.24,10.457],[99.289,10.412],[99.285,10.364],[99.234,10.344],[99.2,10.378],[99.152,10.357],[99.169,10.288],[99.225,10.232],[99.255,10.234],[99.242,10.215],[99.201,10.211],[99.152,10.103],[99.179,10.025],[99.158,9.991],[99.172,9.85],[99.148,9.819],[99.148,9.767],[99.223,9.543],[99.324,9.392],[99.291,9.39],[99.236,9.336],[99.234,9.278],[99.255,9.232],[99.351,9.219],[99.378,9.193],[99.475,9.201],[99.536,9.282],[99.61,9.278],[99.689,9.316],[99.782,9.308],[99.803,9.323],[99.854,9.295],[99.86,9.258],[99.878,9.226],[99.886,9.233],[99.886,9.158],[99.919,9.086],[99.933,9.001],[99.919,8.98],[99.926,8.863],[99.967,8.606],[100.041,8.546],[100.098,8.426],[100.144,8.389],[100.186,8.397],[100.165,8.501],[100.131,8.515],[100.151,8.523],[100.181,8.501],[100.22,8.449],[100.271,8.317],[100.44,7.477],[100.501,7.334],[100.575,7.209],[100.574,7.195],[100.548,7.197],[100.472,7.259],[100.426,7.268],[100.439,7.294],[100.422,7.37],[100.408,7.379],[100.406,7.528],[100.39,7.566],[100.359,7.579],[100.326,7.574],[100.29,7.518],[100.273,7.531],[100.276,7.577],[100.323,7.616],[100.321,7.708],[100.289,7.788],[100.211,7.781],[100.145,7.719],[100.179,7.531],[100.225,7.479],[100.279,7.362],[100.303,7.343],[100.37,7.333],[100.385,7.266],[100.427,7.245],[100.392,7.223],[100.424,7.171],[100.495,7.137],[100.556,7.145],[100.589,7.18],[100.585,7.224],[100.765,6.983],[100.827,6.952],[100.85,6.962],[100.998,6.857],[101.191,6.862],[101.244,6.902],[101.351,6.876],[101.328,6.918],[101.263,6.945],[101.292,6.955],[101.557,6.842],[101.772,6.501],[101.808,6.465],[101.909,6.402],[102.02,6.296],[102.152,6.203],[102.187,6.203],[102.183,6.223],[102.167,6.218],[102.2,6.233],[102.338,6.177],[102.38,6.133],[102.448,6.0],[100.351,6.0],[100.248,6.221],[100.2,6.259],[100.153,6.334],[100.12,6.463],[100.09,6.485],[100.104,6.533],[100.081,6.537],[100.063,6.507],[100.001,6.567],[99.991,6.598],[99.964,6.594],[99.974,6.623],[99.961,6.661],[99.937,6.665],[99.868,6.763],[99.852,6.776],[99.825,6.77],[99.797,6.822],[99.686,6.877],[99.69,6.935],[99.714,6.942],[99.681,6.974],[99.679,7.027],[99.748,7.126],[99.741,7.137],[99.693,7.116],[99.678,7.123],[99.672,7.171],[99.614,7.137],[99.558,7.197],[99.545,7.266],[99.585,7.307],[99.604,7.376],[99.55,7.302],[99.525,7.311],[99.525,7.37],[99.508,7.385],[99.491,7.351],[99.488,7.286],[99.471,7.28],[99.378,7.321],[99.337,7.384],[99.347,7.423],[99.33,7.503],[99.296,7.507],[99.309,7.528],[99.293,7.621],[99.25,7.628],[99.256,7.657],[99.153,7.731],[99.131,7.767],[99.112,7.706],[99.091,7.692],[99.056,7.699],[99.033,7.723],[99.014,7.815],[99.062,7.859],[99.07,7.925],[99.028,7.904],[99.0,7.943],[98.968,7.956],[98.96,8.007],[98.918,8.051],[98.844,8.003],[98.8,8.052],[98.77,8.024],[98.747,8.068],[98.744,8.215],[98.727,8.254],[98.707,8.226],[98.703,8.299],[98.696,8.308],[98.624,8.281],[98.626,8.346],[98.655,8.38],[98.604,8.397],[98.599,8.375],[98.526,8.336],[98.494,8.343],[98.487,8.325],[98.466,8.336],[98.466,8.323],[98.428,8.317],[98.422,8.306],[98.453,8.294],[98.463,8.216],[98.425,8.148],[98.406,8.164],[98.391,8.137],[98.357,8.185],[98.287,8.22],[98.199,8.534],[98.21,8.581],[98.247,8.515],[98.253,8.535],[98.22,8.569],[98.24,8.651],[98.22,8.726],[98.251,8.76],[98.262,8.851],[98.325,8.975],[98.364,8.974],[98.358,8.996],[98.391,9.035],[98.333,9.026],[98.33,9.052],[98.382,9.072],[98.328,9.164],[98.322,9.209],[98.34,9.2],[98.371,9.226],[98.352,9.251],[98.457,9.549],[98.487,9.528],[98.531,9.566],[98.463,9.604],[98.514,9.655],[98.494,9.686],[98.513,9.695],[98.494,9.714],[98.544,9.706],[98.566,9.743],[98.521,9.755],[98.508,9.74],[98.508,9.775],[98.555,9.798],[98.583,9.843],[98.549,9.809],[98.513,9.837],[98.549,9.884],[98.576,9.878],[98.59,9.905],[98.572,9.915],[98.592,9.943],[98.631,9.953],[98.6,9.974],[98.604,9.994],[98.662,10.085],[98.746,10.329],[98.747,10.351],[98.719,10.313],[98.696,10.224],[98.543,9.987],[98.521,10.029],[98.514,10.147],[98.49,10.198],[98.528,10.364],[98.494,10.452],[98.495,10.557],[98.463,10.63],[98.459,10.715],[98.464,10.729],[98.498,10.732],[98.528,10.693],[98.538,10.719],[98.521,10.741],[98.544,10.745],[98.563,10.727],[98.6,10.805],[98.597,10.837],[98.631,10.851],[98.586,10.861],[98.582,10.882],[98.648,10.919],[98.673,10.905],[98.712,10.924],[98.72,10.981],[98.693,11.008],[98.722,11.045],[98.707,11.098],[98.676,11.101],[98.658,11.132],[98.724,11.156],[98.759,11.269],[98.722,11.35],[98.727,11.385],[98.698,11.388],[98.715,11.443],[98.775,11.454],[98.754,11.522],[98.729,11.518],[98.718,11.532],[98.736,11.642],[98.752,11.682],[98.817,11.677],[98.823,11.708],[98.892,11.694],[98.877,11.723],[98.805,11.737],[98.783,11.755],[98.826,11.826],[98.809,11.851],[98.816,11.834],[98.768,11.762],[98.744,11.763],[98.712,11.737],[98.703,11.697],[98.674,11.685],[98.61,11.731],[98.606,11.769],[98.632,11.793],[98.604,11.804],[98.624,11.83],[98.651,11.83],[98.681,11.877],[98.707,11.879],[98.694,11.893],[98.549,11.879],[98.578,11.907],[98.664,11.92],[98.691,11.954],[98.72,11.964],[98.721,11.998],[98.703,12.048],[98.713,12.064],[98.665,12.06],[98.634,12.09],[98.63,12.132],[98.71,12.204],[98.703,12.238],[98.663,12.237],[98.597,12.194],[98.563,12.208],[98.539,12.242],[98.568,12.291],[98.677,12.315],[98.707,12.348],[98.605,12.429],[98.616,12.486],[98.701,12.499],[98.71,12.512],[98.64,12.532],[98.623,12.558],[98.651,12.622],[98.673,12.625],[98.668,12.675],[98.693,12.725],[98.648,12.723],[98.645,12.742],[98.679,12.756],[98.618,12.766],[98.651,12.797],[98.634,12.879],[98.59,12.92],[98.614,12.954],[98.584,13.027],[98.578,13.187],[98.5,13.249],[98.49,13.298],[98.48,13.284],[98.46,13.356],[98.473,13.413],[98.453,13.379],[98.445,13.424],[98.419,13.455],[98.426,13.49],[98.336,13.599],[98.288,13.695],[98.302,13.701],[98.245,13.714],[98.254,13.852],[98.234,13.917],[98.234,14.003],[98.192,14.065],[98.179,14.02],[98.199,13.993],[98.198,13.965],[98.18,13.925],[98.199,13.869],[98.179,13.732],[98.196,13.668],[98.168,13.584],[98.187,13.544],[98.171,13.538],[98.151,13.558],[98.144,13.537],[98.13,13.582],[98.151,13.606],[98.137,13.627],[98.158,13.642],[98.151,13.674],[98.169,13.681],[98.103,13.701],[98.117,13.729],[98.092,13.74],[98.083,13.77],[98.089,13.795],[98.11,13.79],[98.111,13.902],[98.082,13.924],[98.062,14.01],[98.108,14.11],[98.096,14.168],[98.11,14.168],[98.042,14.243],[97.993,14.331],[97.98,14.397],[98.0,14.469],[97.966,14.448],[97.914,14.587],[97.925,14.613],[97.886,14.656],[97.886,14.684],[97.904,14.709],[97.943,14.72],[97.992,14.664],[98.028,14.648],[97.982,14.715],[98.0,14.722],[97.965,14.747],[97.973,14.764],[97.95,14.799],[97.931,14.752],[97.897,14.798],[97.902,14.738],[97.875,14.717],[97.85,14.724],[97.795,14.88],[97.813,14.983],[97.774,15.017],[97.808,15.031],[97.795,15.058],[97.823,15.209],[97.769,15.223],[97.726,15.34],[97.761,15.394],[97.795,15.408],[97.761,15.491],[97.774,15.531],[97.743,15.604],[97.744,15.665],[97.726,15.701],[97.734,15.726],[97.713,15.757],[97.727,15.843],[97.706,15.86],[97.712,15.888],[97.691,15.912],[97.576,16.017],[97.569,16.062],[97.62,16.125],[97.651,16.271],[97.623,16.394],[97.637,16.477],[97.674,16.533],[97.74,16.559],[97.713,16.58],[97.63,16.532],[97.423,16.523],[97.37,16.484],[97.33,16.68],[97.311,16.652],[97.286,16.659],[97.255,16.698],[97.23,16.769],[97.24,16.875],[97.219,16.826],[97.205,16.86],[97.219,16.901],[97.192,16.901],[97.183,16.922],[97.198,17.013],[97.157,17.087],[97.174,17.112],[97.234,17.095],[97.261,17.107],[97.203,17.132],[97.158,17.129],[97.131,17.079],[97.1,17.134],[97.11,17.189],[97.089,17.194],[97.069,17.251],[97.007,17.278],[97.013,17.299],[96.896,17.385],[96.883,17.457],[96.856,17.388],[96.842,17.409],[96.822,17.395],[96.911,17.317],[96.911,17.285],[96.849,17.213],[96.856,17.169],[96.91,17.067],[96.911,17.025],[96.879,16.935],[96.835,16.936],[96.856,16.901],[96.808,16.909],[96.844,16.874],[96.847,16.845],[96.811,16.765],[96.789,16.756],[96.801,16.737],[96.716,16.658],[96.679,16.575],[96.616,16.518],[96.436,16.478],[96.357,16.518],[96.266,16.597],[96.226,16.761],[96.287,16.813],[96.258,16.816],[96.207,16.777],[96.171,16.772],[96.241,16.65],[96.235,16.576],[96.336,16.439],[96.321,16.415],[96.285,16.366],[96.119,16.322],[96.077,16.361],[96.007,16.387],[96.067,16.336],[96.068,16.31],[95.98,16.223],[95.942,16.219],[95.951,16.258],[95.908,16.212],[95.883,16.209],[95.89,16.244],[95.798,16.145],[95.756,16.145],[95.725,16.223],[95.732,16.127],[95.697,16.066],[95.687,15.988],[95.665,15.949],[95.523,15.804],[95.416,15.723],[95.311,15.723],[95.288,15.74],[95.283,15.838],[95.313,15.867],[95.314,15.901],[95.339,15.922],[95.364,15.985],[95.368,16.039],[95.345,16.105],[95.362,16.148],[95.327,16.107],[95.349,16.042],[95.342,15.984],[95.297,15.903],[95.252,15.868],[95.239,15.894],[95.276,15.971],[95.273,16.004],[95.224,15.919],[95.213,15.787],[95.174,15.778],[95.126,15.818],[95.115,15.894],[95.138,16.007],[95.129,16.039],[95.108,15.984],[95.098,16.025],[95.138,16.1],[95.226,16.12],[95.184,16.141],[95.149,16.132],[95.136,16.148],[95.071,16.075],[95.073,15.971],[95.055,15.846],[95.034,15.806],[94.998,15.795],[94.976,15.764],[94.847,15.791],[94.896,15.847],[94.883,15.867],[94.853,15.84],[94.835,15.949],[94.863,15.992],[94.921,16.019],[94.924,16.039],[94.889,16.017],[94.863,16.128],[94.9,16.184],[94.959,16.201],[94.992,16.251],[94.967,16.22],[94.893,16.206],[94.855,16.16],[94.848,16.097],[94.869,16.041],[94.846,16.0],[94.787,15.962],[94.721,15.857],[94.659,15.854],[94.636,15.908],[94.622,15.892],[94.601,15.921],[94.703,15.982],[94.732,16.017],[94.742,16.067],[94.794,16.162],[94.766,16.139],[94.705,16.021],[94.615,15.944],[94.567,15.935],[94.562,15.962],[94.642,16.045],[94.679,16.121],[94.684,16.209],[94.665,16.258],[94.705,16.353],[94.732,16.361],[94.706,16.473],[94.732,16.525],[94.697,16.508],[94.677,16.532],[94.684,16.364],[94.628,16.26],[94.584,16.237],[94.636,16.326],[94.63,16.344],[94.584,16.275],[94.521,16.295],[94.507,16.19],[94.428,16.074],[94.361,16.049],[94.34,15.996],[94.287,15.998],[94.251,15.968],[94.24,15.976],[94.21,16.029],[94.215,16.158],[94.238,16.273],[94.235,16.348],[94.259,16.387],[94.273,16.466],[94.268,16.527],[94.273,16.538],[94.331,16.529],[94.341,16.548],[94.346,16.592],[94.328,16.606],[94.362,16.635],[94.364,16.701],[94.403,16.788],[94.382,16.901],[94.423,16.901],[94.465,16.95],[94.444,16.95],[94.458,17.06],[94.489,17.124],[94.486,17.141],[94.458,17.154],[94.454,17.18],[94.465,17.189],[94.511,17.169],[94.538,17.187],[94.509,17.23],[94.512,17.275],[94.545,17.296],[94.546,17.32],[94.594,17.292],[94.577,17.358],[94.57,17.505],[94.554,17.544],[94.56,17.582],[94.615,17.546],[94.591,17.593],[94.595,17.615],[94.563,17.662],[94.544,17.748],[94.502,17.787],[94.483,17.902],[94.447,17.973],[94.451,18.002],[94.492,18.026],[94.495,18.049],[94.458,18.156],[94.423,18.242],[94.328,18.259],[94.331,18.303],[94.389,18.286],[94.417,18.314],[94.39,18.363],[94.351,18.375],[94.331,18.426],[94.259,18.509],[94.245,18.539],[94.262,18.545],[94.249,18.639],[94.149,18.731],[94.212,18.726],[94.279,18.739],[94.252,18.752],[94.212,18.742],[94.153,18.821],[94.149,18.868],[94.135,18.82],[94.12,18.817],[94.038,18.859],[94.037,18.918],[94.053,18.937],[94.041,18.998],[94.066,19.043],[94.06,19.064],[94.094,19.087],[94.047,19.081],[94.029,19.095],[94.033,19.169],[94.053,19.221],[94.046,19.305],[94.07,19.351],[94.067,19.389],[94.025,19.287],[94.033,19.205],[94.0,19.166],[94.0,20.0],[106.098,20.0],[106.084,19.965]],[[104.051,10.069],[104.051,10.008],[104.011,10.03],[103.957,10.234],[103.937,10.266],[103.857,10.321],[103.846,10.371],[103.934,10.366],[103.993,10.45],[104.085,10.354],[104.085,10.248],[104.033,10.096]],[[98.395,7.85],[98.398,7.815],[98.344,7.833],[98.323,7.771],[98.292,7.777],[98.268,7.89],[98.285,7.904],[98.254,7.928],[98.274,7.954],[98.266,7.974],[98.281,8.003],[98.281,8.192],[98.33,8.17],[98.344,8.109],[98.36,8.119],[98.406,8.083],[98.423,8.099],[98.439,8.083],[98.397,7.955],[98.44,7.887]],[[94.484,15.971],[94.478,15.942],[94.403,15.839],[94.417,15.872],[94.382,15.97],[94.39,16.001],[94.485,16.059],[94.519,16.12],[94.643,16.246],[94.662,16.222],[94.667,16.172],[94.63,16.075],[94.57,16.005]],[[98.302,12.338],[98.336,12.451],[98.316,12.496],[98.333,12.519],[98.303,12.599],[98.316,12.687],[98.406,12.639],[98.398,12.587],[98.425,12.53],[98.451,12.604],[98.466,12.584],[98.47,12.518],[98.456,12.458],[98.391,12.362],[98.35,12.326]],[[98.549,11.622],[98.528,11.58],[98.535,11.529],[98.459,11.584],[98.432,11.567],[98.432,11.605],[98.416,11.604],[98.419,11.632],[98.379,11.691],[98.406,11.708],[98.38,11.751],[98.413,11.773],[98.371,11.789],[98.453,11.789],[98.445,11.804],[98.544,11.799],[98.556,11.759]],[[97.569,16.299],[97.571,16.223],[97.547,16.2],[97.517,16.21],[97.511,16.254],[97.459,16.301],[97.485,16.364],[97.452,16.449],[97.47,16.49],[97.504,16.508],[97.606,16.484],[97.589,16.34]],[[99.916,6.332],[99.866,6.291],[99.845,6.325],[99.825,6.324],[99.729,6.261],[99.719,6.353],[99.659,6.363],[99.645,6.436],[99.771,6.42],[99.814,6.454],[99.839,6.455],[99.833,6.471],[99.851,6.466],[99.866,6.43],[99.913,6.39],[99.901,6.364]],[[98.302,11.714],[98.275,11.481],[98.268,11.488],[98.261,11.468],[98.234,11.502],[98.227,11.474],[98.202,11.466],[98.22,11.454],[98.165,11.454],[98.165,11.474],[98.199,11.488],[98.188,11.535],[98.213,11.553],[98.203,11.589],[98.24,11.625],[98.234,11.666],[98.278,11.8],[98.318,11.75],[98.32,11.722]],[[100.061,9.464],[100.019,9.426],[99.947,9.418],[99.926,9.566],[99.959,9.581],[100.044,9.564],[100.076,9.585],[100.091,9.561]],[[106.82,10.467],[106.86,10.432],[106.859,10.413],[106.84,10.405],[106.792,10.437],[106.759,10.488],[106.752,10.567],[106.779,10.576],[106.786,10.601],[106.752,10.666],[106.784,10.663],[106.848,10.614],[106.854,10.584],[106.84,10.559],[106.872,10.515],[106.84,10.495],[106.864,10.487],[106.874,10.46],[106.832,10.472]],[[102.379,12.003],[102.376,11.971],[102.311,11.981],[102.318,11.961],[102.29,11.975],[102.294,12.057],[102.25,12.153],[102.311,12.146],[102.343,12.124],[102.443,11.984],[102.441,11.967],[102.428,11.961]],[[98.573,11.932],[98.478,11.891],[98.463,11.921],[98.473,11.978],[98.44,12.015],[98.439,12.112],[98.52,12.007],[98.659,11.949],[98.658,11.934]],[[98.296,10.735],[98.268,10.697],[98.237,10.697],[98.234,10.741],[98.256,10.746],[98.234,10.768],[98.24,10.831],[98.179,10.899],[98.172,10.885],[98.165,10.919],[98.147,10.925],[98.09,10.878],[98.077,10.888],[98.131,10.946],[98.141,10.977],[98.206,10.96],[98.232,10.87],[98.268,10.837],[98.276,10.784],[98.296,10.782],[98.283,10.757]],[[98.288,10.008],[98.269,10.003],[98.244,9.96],[98.179,9.933],[98.133,9.846],[98.117,9.882],[98.127,9.96],[98.172,10.008],[98.254,10.063],[98.296,10.056],[98.274,10.048]],[[99.6,6.583],[99.624,6.623],[99.624,6.657],[99.642,6.671],[99.657,6.724],[99.681,6.673],[99.7,6.533],[99.676,6.525],[99.659,6.492],[99.634,6.552]],[[98.336,13.074],[98.301,13.02],[98.314,12.926],[98.302,12.913],[98.24,13.139],[98.247,13.215],[98.269,13.199],[98.296,13.085],[98.319,13.091]],[[98.0,12.269],[97.982,12.306],[97.946,12.31],[97.971,12.345],[97.966,12.358],[97.938,12.338],[97.94,12.366],[98.018,12.403],[98.005,12.367],[98.042,12.358],[98.046,12.389],[98.076,12.427],[98.091,12.422],[98.096,12.365],[98.065,12.365],[98.048,12.331],[98.011,12.31]],[[102.606,11.685],[102.598,11.563],[102.53,11.605],[102.544,11.626],[102.53,11.68],[102.555,11.76],[102.571,11.733],[102.564,11.708],[102.59,11.71]],[[99.988,9.72],[99.99,9.743],[99.971,9.765],[99.988,9.802],[100.035,9.796],[100.067,9.776],[100.09,9.665]],[[106.244,9.535],[106.249,9.56],[106.234,9.581],[106.197,9.61],[106.227,9.565],[106.207,9.563],[106.137,9.654],[106.093,9.761],[106.223,9.608],[106.292,9.586],[106.284,9.544]],[[94.748,15.799],[94.725,15.819],[94.823,15.946],[94.842,15.877],[94.804,15.797]],[[98.577,7.92],[98.563,7.986],[98.582,8.015],[98.551,8.043],[98.528,8.123],[98.602,8.063],[98.61,8.035],[98.612,7.926],[98.604,7.904]],[[98.117,12.165],[98.077,12.162],[98.034,12.221],[98.073,12.29],[98.119,12.276],[98.12,12.23],[98.096,12.187],[98.132,12.199],[98.137,12.139]],[[106.888,10.371],[106.874,10.426],[106.895,10.481],[106.888,10.467],[106.879,10.49],[106.928,10.521],[106.948,10.507],[106.922,10.426],[106.936,10.439],[106.977,10.405]],[[98.309,9.049],[98.254,9.037],[98.24,9.063],[98.248,9.15],[98.273,9.16],[98.317,9.117],[98.323,9.076]],[[103.043,11.273],[103.023,11.255],[102.998,11.26],[102.989,11.426],[102.995,11.413],[103.016,11.423],[103.037,11.392]],[[99.077,7.48],[99.028,7.572],[99.028,7.644],[99.076,7.609],[99.086,7.537],[99.117,7.479],[99.1,7.467]],[[98.09,11.632],[98.012,11.705],[98.028,11.717],[98.022,11.756],[98.007,11.762],[98.0,11.842],[98.014,11.865],[98.014,11.817],[98.052,11.776],[98.058,11.729],[98.082,11.735],[98.055,11.701]],[[103.277,10.673],[103.261,10.709],[103.202,10.748],[103.208,10.776],[103.245,10.778],[103.318,10.721]],[[106.611,8.699],[106.603,8.656],[106.583,8.651],[106.56,8.682],[106.571,8.706],[106.631,8.755],[106.666,8.763],[106.663,8.74],[106.639,8.737],[106.656,8.699]],[[106.854,10.563],[106.871,10.608],[106.854,10.631],[106.888,10.634],[106.929,10.598],[106.922,10.543],[106.895,10.576],[106.903,10.522]],[[98.253,8.898],[98.252,8.997],[98.261,9.013],[98.311,8.978],[98.271,8.877]],[[99.837,6.294],[99.826,6.191],[99.806,6.172],[99.767,6.224],[99.8,6.273]],[[107.19,10.433],[107.122,10.366],[107.087,10.323],[107.079,10.391],[107.15,10.417],[107.172,10.465],[107.211,10.426]],[[98.487,11.008],[98.51,11.028],[98.514,11.07],[98.532,11.084],[98.542,10.954],[98.528,10.974],[98.508,10.946],[98.486,10.956]],[[106.709,10.244],[106.56,10.275],[106.512,10.296],[106.588,10.277],[106.703,10.276],[106.747,10.263],[106.759,10.244],[106.724,10.227]],[[98.179,10.185],[98.196,10.193],[98.241,10.168],[98.201,10.118],[98.186,10.042]],[[99.117,7.596],[99.07,7.623],[99.045,7.663],[99.067,7.675],[99.124,7.657]],[[98.498,10.794],[98.528,10.82],[98.5,10.823],[98.494,10.891],[98.542,10.86],[98.553,10.833],[98.527,10.787]],[[98.237,12.506],[98.234,12.554],[98.257,12.574],[98.29,12.526],[98.283,12.504],[98.261,12.495]],[[98.247,11.215],[98.22,11.269],[98.281,11.276],[98.275,11.248],[98.298,11.249],[98.295,11.231]],[[98.5,12.513],[98.517,12.479],[98.514,12.424],[98.496,12.406],[98.474,12.425]],[[97.884,10.845],[97.896,10.913],[97.952,10.919],[97.928,10.872]],[[98.592,8.147],[98.632,8.19],[98.621,8.09],[98.57,8.119],[98.597,8.13]],[[97.944,10.444],[97.918,10.433],[97.932,10.412],[97.894,10.406],[97.896,10.488],[97.911,10.495],[97.903,10.479],[97.925,10.474]],[[106.422,9.939],[106.486,9.903],[106.544,9.838],[106.521,9.838]],[[99.409,7.229],[99.383,7.194],[99.386,7.276],[99.454,7.239]],[[103.743,10.481],[103.764,10.495],[103.76,10.514],[103.784,10.515],[103.805,10.463],[103.764,10.457]],[[99.176,6.55],[99.206,6.575],[99.26,6.566],[99.217,6.537],[99.174,6.539],[99.158,6.554]],[[103.02,11.427],[103.023,11.46],[102.996,11.514],[103.009,11.529],[103.051,11.468]],[[99.287,6.515],[99.274,6.566],[99.28,6.573],[99.325,6.551],[99.316,6.514]],[[97.991,10.538],[97.941,10.56],[97.975,10.574],[98.002,10.565],[98.027,10.591],[98.031,10.564]],[[98.996,7.835],[98.986,7.784],[98.938,7.838],[98.945,7.853]],[[98.457,9.787],[98.434,9.815],[98.452,9.87],[98.474,9.858]],[[98.438,12.341],[98.463,12.389],[98.479,12.39],[98.49,12.354],[98.453,12.332]],[[99.819,10.075],[99.826,10.124],[99.843,10.125],[99.858,10.086],[99.833,10.056]],[[103.292,10.583],[103.289,10.613],[103.32,10.617],[103.313,10.579],[103.339,10.58],[103.323,10.545]],[[98.491,13.226],[98.525,13.222],[98.527,13.192],[98.507,13.168],[98.492,13.178]],[[102.491,11.787],[102.474,11.807],[102.447,11.807],[102.476,11.835],[102.513,11.826]],[[106.182,20.0],[106.107,19.965],[106.101,19.98],[106.106,20.0]],[[98.314,9.258],[98.295,9.192],[98.27,9.168],[98.266,9.197]],[[97.668,11.838],[97.643,11.868],[97.664,11.906],[97.678,11.888]],[[97.895,9.439],[97.87,9.441],[97.87,9.425],[97.85,9.442],[97.853,9.461],[97.895,9.467]],[[97.862,12.56],[97.85,12.537],[97.823,12.587],[97.846,12.598]],[[98.234,10.529],[98.222,10.498],[98.193,10.482],[98.19,10.516]],[[98.057,9.797],[98.018,9.795],[98.015,9.826],[98.046,9.828]],[[98.148,11.374],[98.101,11.412],[98.144,11.424]],[[98.252,11.975],[98.268,11.934],[98.246,11.925],[98.227,11.954]],[[98.274,11.853],[98.254,11.858],[98.265,11.909],[98.289,11.882]],[[98.412,9.775],[98.417,9.733],[98.398,9.706],[98.385,9.728]],[[100.781,12.669],[100.768,12.71],[100.804,12.717],[100.793,12.675]],[[97.789,14.135],[97.779,14.155],[97.792,14.182],[97.822,14.19]],[[97.875,9.406],[97.872,9.38],[97.835,9.412],[97.857,9.429]],[[97.48,11.809],[97.525,11.81],[97.531,11.79],[97.494,11.785]],[[99.558,7.119],[99.594,7.108],[99.617,7.084],[99.574,7.091]],[[97.914,13.828],[97.932,13.859],[97.925,13.784],[97.918,13.784]],[[97.837,12.772],[97.835,12.793],[97.853,12.807],[97.868,12.775]],[[97.725,12.106],[97.714,12.138],[97.744,12.147],[97.745,12.13]],[[95.026,15.714],[95.053,15.751],[95.066,15.736],[95.042,15.713]],[[98.529,11.325],[98.55,11.303],[98.549,11.262],[98.527,11.314]],[[97.96,10.126],[97.962,10.148],[97.977,10.175],[97.986,10.145]],[[97.651,15.592],[97.672,15.55],[97.664,15.504]],[[103.448,9.305],[103.495,9.305],[103.457,9.278]],[[104.64,9.822],[104.655,9.796],[104.61,9.799]],[[98.386,12.169],[98.405,12.17],[98.398,12.137],[98.381,12.144]]];

/* 주요 국가 육지 경계선 — Natural Earth 1:50m admin-0 boundary lines (Public Domain) 0.1° 단순화 */
const WORLD_BORDER_LINES = [[[47.98,8.0],[48.94,9.45],[48.94,11.26]],[[47.98,8.0],[44.94,4.91],[43.58,4.85],[42.86,4.32],[42.02,4.14],[41.88,3.98]],[[34.25,31.21],[34.48,31.58]],[[35.55,32.4],[35.07,32.46],[34.95,31.84],[35.2,31.75],[34.87,31.4],[35.45,31.48]],[[35.11,33.08],[35.6,33.24]],[[35.79,32.73],[35.84,33.42]],[[34.0,35.07],[33.48,35.0],[33.38,35.16],[32.71,35.17]],[[77.8,35.5],[78.04,35.48],[78.33,34.61],[78.97,34.3],[78.73,34.01],[78.92,33.39]],[[77.05,35.11],[76.59,34.74],[75.71,34.5],[75.32,34.58]],[[91.63,27.76],[92.55,27.88],[93.36,28.65],[93.9,28.74],[94.62,29.31],[95.39,29.04],[95.77,29.34],[96.13,29.38],[96.36,29.25],[96.2,28.96],[96.44,29.05],[96.58,28.76],[96.28,28.41],[96.6,28.46],[97.32,28.22]],[[128.37,38.62],[128.04,38.31],[127.09,38.28],[126.63,37.78]],[[-8.68,27.66],[-8.82,27.66],[-8.79,27.12],[-9.41,27.09],[-9.82,26.85],[-10.76,27.02],[-11.39,26.88],[-11.34,26.63],[-11.72,26.1],[-12.06,25.99],[-12.43,24.83],[-12.99,24.47],[-13.31,23.98],[-13.89,23.69],[-14.22,22.31],[-14.75,21.5],[-17.0,21.42]],[[35.92,4.62],[35.76,4.81],[35.75,5.34],[35.33,5.36],[35.27,5.49]],[[-124.76,48.49],[-123.39,48.25],[-123.14,48.4],[-123.24,48.64],[-123.01,48.79],[-123.31,48.99]],[[91.63,27.76],[91.64,27.92],[91.27,28.08],[91.02,27.97],[90.33,28.12]],[[23.61,51.52],[24.36,51.87],[25.79,51.92],[27.14,51.75],[27.7,51.48],[28.18,51.61],[28.73,51.43],[29.1,51.63],[29.35,51.38],[30.16,51.48],[30.54,51.27],[30.53,51.6],[30.76,51.9],[31.08,52.08],[31.76,52.1]],[[35.84,33.42],[35.6,33.24]],[[35.84,33.42],[36.03,33.59],[35.99,33.75],[36.37,33.84],[36.28,33.93],[36.58,34.22],[36.33,34.5],[36.38,34.66],[35.98,34.63]],[[34.68,-12.01],[34.68,-12.12]],[[80.21,42.19],[80.2,42.73],[80.54,42.87],[80.39,43.04],[80.79,43.16],[80.36,44.1],[80.48,44.71],[79.87,44.88],[81.69,45.35],[81.94,45.16],[82.52,45.13],[82.61,45.42],[82.32,45.59],[83.03,47.19],[84.67,46.97],[84.79,46.83],[85.48,47.06],[85.66,47.25],[85.53,47.92],[85.75,48.39],[86.55,48.53],[86.81,49.05],[87.32,49.09]],[[23.48,53.94],[24.32,53.89],[25.46,54.29],[25.75,54.16],[25.55,54.33],[25.86,54.92],[26.78,55.27],[26.46,55.34],[26.59,55.67]],[[-53.37,-33.74],[-53.53,-33.66],[-53.53,-33.17],[-53.16,-32.68],[-53.6,-32.4],[-53.76,-32.06],[-54.59,-31.49],[-55.17,-31.28],[-55.56,-30.88],[-55.81,-31.03]],[[116.68,49.82],[115.82,48.58],[115.79,48.25],[115.53,48.13],[115.62,47.87],[115.9,47.69],[116.76,47.87],[117.35,47.65],[117.77,47.99],[118.5,47.98],[119.71,47.15],[119.87,46.67],[119.33,46.61],[118.84,46.76],[117.74,46.52],[117.44,46.59],[117.33,46.36],[116.56,46.29],[116.2,45.74],[115.68,45.46],[114.56,45.39],[113.59,44.75],[111.9,45.06],[111.4,44.37],[111.93,43.71],[111.01,43.34],[110.4,42.77],[109.34,42.44],[106.77,42.29],[104.98,41.6],[104.5,41.66],[104.5,41.88],[103.71,41.75],[102.16,42.16],[101.5,42.54],[96.39,42.72],[95.86,43.28],[95.53,43.95],[95.33,44.04],[95.35,44.28],[94.71,44.35],[93.52,44.94],[90.88,45.2],[90.66,45.53],[91.0,46.04],[90.91,46.27],[91.03,46.57],[90.33,47.66],[89.48,48.03],[89.05,48.0],[87.98,48.56],[88.06,48.71],[87.74,48.88],[87.81,49.16]],[[13.81,48.77],[12.68,49.41],[12.39,49.74],[12.51,49.9],[12.09,50.3],[12.28,50.18],[12.55,50.39],[14.37,50.9],[14.32,51.04],[14.81,50.86]],[[27.35,57.53],[26.46,57.54],[25.28,58.05],[24.32,57.87]],[[27.35,57.53],[27.83,57.29],[27.64,56.85],[27.85,56.85],[28.1,56.55],[28.15,56.14]],[[21.05,56.07],[22.08,56.41],[24.12,56.26],[24.84,56.41],[25.07,56.2],[25.66,56.1],[26.59,55.67]],[[20.62,69.04],[20.12,69.02],[20.35,68.85],[19.97,68.54],[20.24,68.48],[19.97,68.36],[18.3,68.56],[18.16,68.53],[18.18,68.2],[17.92,67.96],[17.32,68.1],[16.78,67.9],[16.57,67.62],[16.13,67.43],[16.4,67.05],[15.42,66.49],[15.48,66.31],[14.54,66.13],[14.63,65.79],[14.48,65.3],[13.65,64.58],[14.08,64.46],[14.14,64.17],[13.96,64.01],[12.79,64.0],[12.18,63.6],[12.0,63.29],[12.22,63.0],[12.11,62.59],[12.3,62.29],[12.16,61.72],[12.88,61.35],[12.71,61.06],[12.29,61.0],[12.59,60.45],[12.49,60.11],[11.68,59.59],[11.8,59.29],[11.64,58.93],[11.24,59.1],[10.91,58.95]],[[20.62,69.04],[21.07,69.04],[21.07,69.21],[21.59,69.27],[22.41,68.72],[23.32,68.65],[23.85,68.81],[24.94,68.59],[25.75,68.99],[25.77,69.28],[26.07,69.69],[26.53,69.92],[27.75,70.06],[29.14,69.67],[29.33,69.47],[28.85,69.18],[28.97,69.02]],[[104.43,10.41],[104.85,10.53],[105.05,10.91],[105.76,10.99],[106.16,10.79],[106.16,11.04],[105.86,11.29],[105.85,11.64],[106.01,11.76],[106.4,11.69],[106.41,11.95],[107.51,12.36],[107.61,13.44],[107.33,14.13],[107.52,14.71]],[[-69.51,-17.5],[-69.31,-17.94],[-69.09,-18.05],[-68.97,-18.97],[-68.46,-19.43],[-68.7,-19.72],[-68.56,-19.97],[-68.76,-20.09],[-68.76,-20.42],[-68.48,-20.63],[-68.56,-20.9],[-68.2,-21.3],[-67.88,-22.82],[-67.19,-22.82]],[[-69.51,-17.51],[-69.85,-17.7],[-69.93,-18.21],[-70.42,-18.35]],[[6.34,49.45],[6.49,49.8],[6.12,50.12]],[[2.52,51.1],[2.76,50.75],[3.11,50.78],[3.69,50.31],[4.17,50.25],[4.15,49.97],[4.55,49.96],[4.82,50.15],[4.87,49.79],[5.51,49.51],[5.79,49.54]],[[6.12,50.12],[5.98,50.17],[5.74,49.92],[5.88,49.64],[5.79,49.54]],[[46.43,41.89],[45.64,42.21],[45.71,42.5],[44.87,42.76],[44.77,42.62],[44.51,42.75],[43.83,42.57],[43.78,42.75],[42.76,43.17],[41.58,43.22],[40.65,43.53],[40.15,43.57],[39.98,43.42]],[[20.96,40.85],[20.71,40.93],[20.49,41.27],[20.57,41.87]],[[20.57,41.87],[20.49,42.22],[20.06,42.55]],[[41.51,41.52],[42.47,41.44],[42.75,41.58],[43.44,41.11]],[[101.14,21.57],[101.25,21.2],[101.8,21.21],[101.52,22.25],[101.74,22.5],[102.13,22.38]],[[73.63,39.45],[73.91,39.58],[73.84,39.8],[73.99,40.04],[74.83,40.33],[74.84,40.48],[75.56,40.63],[75.68,40.31],[76.32,40.35],[76.91,41.02],[78.12,41.08],[78.44,41.42],[80.22,42.03],[80.21,42.19]],[[43.44,41.11],[45.0,41.29]],[[80.21,42.19],[79.92,42.41],[79.43,42.48],[79.13,42.78],[76.99,42.97],[75.37,42.84],[74.21,43.24],[73.56,43.0],[73.49,42.41],[71.76,42.82],[71.26,42.73],[70.95,42.25]],[[-56.48,1.94],[-57.32,1.96],[-58.03,1.52],[-58.34,1.59],[-58.51,1.28],[-58.82,1.2],[-59.23,1.38],[-59.67,1.75],[-59.99,2.69],[-59.85,3.59],[-59.55,3.93],[-59.7,4.38],[-60.15,4.53],[-59.99,5.08],[-60.14,5.24],[-60.74,5.2]],[[8.39,55.1],[8.59,54.92],[9.74,54.83]],[[9.52,30.23],[9.9,30.39],[10.22,30.78],[10.11,31.46],[10.27,31.68],[11.51,32.41],[11.5,33.18]],[[45.0,41.29],[45.19,41.15],[45.07,41.08],[45.59,40.85],[45.38,40.67],[45.45,40.53],[45.96,40.23],[45.89,40.02],[45.58,39.98],[46.48,39.56],[46.37,39.4],[46.58,39.22],[46.4,39.19],[46.49,38.91]],[[44.77,39.7],[45.03,39.77],[45.17,39.57],[45.78,39.55],[46.11,38.88]],[[20.24,46.11],[21.12,46.28],[22.0,47.51],[22.88,47.95]],[[70.96,40.24],[71.69,40.15],[73.14,40.81],[72.19,41.03],[71.66,41.54],[71.39,41.12],[70.2,41.51],[71.23,42.16],[70.95,42.25]],[[18.83,49.51],[19.15,49.4],[19.44,49.6],[19.77,49.37],[19.76,49.2],[20.06,49.18],[20.36,49.39],[21.64,49.41],[22.54,49.07]],[[-7.22,55.09],[-7.55,54.77],[-7.91,54.7],[-7.75,54.59],[-8.12,54.41],[-7.61,54.14],[-7.32,54.13],[-7.01,54.41],[-6.65,54.06],[-6.22,54.09]],[[18.83,49.51],[18.56,49.88],[17.63,50.12],[17.7,50.31],[16.88,50.43],[16.99,50.24],[16.64,50.1],[16.21,50.42],[16.42,50.57],[16.28,50.66],[16.01,50.61],[14.99,51.01],[14.81,50.86]],[[70.96,40.24],[70.52,39.95],[69.97,40.2],[69.53,40.1],[69.48,39.92],[69.28,39.92],[69.3,39.52],[70.5,39.59],[70.8,39.39],[71.47,39.6],[71.78,39.28],[72.04,39.35],[72.23,39.21],[72.56,39.38],[73.63,39.45]],[[20.0,39.71],[20.25,39.68],[20.38,39.8],[20.31,39.98],[20.66,40.12],[21.03,40.62],[20.96,40.85]],[[33.2,-14.01],[32.99,-14.02],[32.67,-13.59],[32.97,-13.22],[33.02,-12.63],[33.51,-12.35],[33.25,-12.11],[33.23,-11.42],[33.38,-11.16],[33.26,-10.89],[33.66,-10.55],[33.31,-10.04],[33.35,-9.86],[32.92,-9.41]],[[22.13,48.41],[22.54,49.07]],[[-11.51,6.91],[-10.65,7.76],[-10.28,8.49]],[[24.15,8.67],[24.29,8.29],[24.85,8.14],[25.2,7.81],[25.28,7.43],[26.36,6.64],[26.51,6.07],[27.14,5.72],[27.33,5.19]],[[42.92,11.0],[43.25,11.5]],[[42.92,11.0],[41.8,10.98],[41.79,11.69],[42.38,12.47]],[[29.4,-4.45],[29.32,-4.9],[29.61,-5.72],[29.54,-6.31],[30.21,-7.04],[30.75,-8.19]],[[42.38,12.47],[42.7,12.38],[43.12,12.71]],[[13.81,48.77],[14.05,48.6],[14.69,48.6],[15.07,49.0],[16.06,48.75],[16.54,48.8],[16.95,48.6]],[[42.36,37.11],[42.77,37.37],[44.11,37.3],[44.28,36.98],[44.77,37.14]],[[16.09,46.86],[16.45,47.01],[16.44,47.4],[16.68,47.54],[16.42,47.67],[17.07,47.71],[17.15,48.01]],[[7.02,45.93],[7.79,45.92],[8.42,46.45],[8.46,46.25],[9.02,45.85],[9.26,46.48],[10.13,46.24],[10.09,46.6],[10.43,46.55],[10.45,46.86]],[[10.45,46.86],[9.58,47.06]],[[44.77,37.14],[44.59,37.71],[44.21,37.91],[44.45,38.33],[44.3,38.39],[44.02,39.38],[44.39,39.42],[44.59,39.77],[44.82,39.65]],[[23.48,53.94],[23.37,54.2],[22.77,54.36]],[[30.75,-8.19],[31.03,-8.6],[31.35,-8.61],[31.94,-9.05],[32.92,-9.41]],[[7.2,53.28],[7.03,52.65],[6.71,52.62],[6.75,52.46],[7.04,52.38],[6.72,52.08],[6.8,51.97],[5.95,51.8],[6.2,51.45],[6.13,51.15],[5.86,51.03],[6.05,50.9],[5.99,50.75]],[[9.58,47.06],[9.53,47.27]],[[-8.49,7.56],[-8.23,7.56],[-8.01,8.08],[-8.26,8.25],[-8.24,8.46],[-7.68,8.41],[-7.72,8.64],[-7.95,8.79],[-7.78,9.08],[-7.9,9.42],[-8.14,9.5],[-8.16,9.97],[-7.99,10.16]],[[7.49,43.77],[7.64,44.16],[6.9,44.34],[6.99,44.83],[6.63,45.07],[7.15,45.38],[6.79,45.74],[7.02,45.93]],[[28.97,69.02],[28.41,68.9],[28.77,68.84],[28.48,68.54],[28.56,68.35],[29.99,67.67],[29.07,66.89],[30.09,65.79],[29.72,65.62],[29.82,65.57],[29.61,65.25],[29.83,65.15],[29.6,64.97],[30.11,64.73],[29.99,64.52],[30.53,64.08],[29.99,63.74],[31.18,63.21],[31.53,62.89],[31.19,62.48],[27.73,60.46]],[[30.87,69.78],[30.86,69.54],[30.18,69.64],[30.09,69.43],[29.39,69.3],[28.97,69.02]],[[55.19,22.7],[55.47,23.94],[55.99,24.06],[55.76,24.24],[55.8,24.87],[56.0,24.95],[56.06,24.74],[56.39,24.98]],[[48.57,41.84],[47.79,41.2],[47.32,41.28],[46.75,41.81],[46.43,41.89]],[[-54.62,2.33],[-54.98,2.6],[-55.73,2.41],[-55.96,2.52],[-56.14,2.26],[-55.93,1.89],[-56.48,1.94]],[[46.43,41.89],[46.18,41.66],[46.67,41.29],[46.53,41.09],[45.28,41.45],[45.0,41.29]],[[-11.39,12.4],[-11.39,12.94],[-11.63,13.37],[-11.83,13.32],[-12.05,13.63],[-12.02,14.21],[-12.28,14.81]],[[-54.62,2.33],[-54.13,2.12],[-53.77,2.35],[-52.9,2.21],[-51.65,4.06]],[[2.71,6.37],[2.77,9.05],[3.04,9.08],[3.83,10.61],[3.49,11.4],[3.6,11.7]],[[13.07,-4.63],[12.8,-4.43],[12.02,-5.0]],[[16.52,46.5],[15.64,46.2],[15.65,45.86],[15.28,45.73],[15.34,45.47],[14.79,45.48],[14.57,45.66],[14.37,45.48],[13.58,45.52]],[[18.91,45.93],[18.36,45.75],[17.81,45.79],[16.52,46.5]],[[20.24,46.11],[19.61,46.17],[18.91,45.93]],[[16.52,46.5],[16.28,46.86],[16.09,46.86]],[[51.27,24.61],[50.97,24.57],[50.8,24.79]],[[25.26,-17.79],[26.17,-19.54],[27.18,-20.1],[27.28,-20.48],[27.68,-20.5],[27.67,-21.06],[28.01,-21.55],[29.03,-21.8],[29.04,-22.02],[29.36,-22.19]],[[77.8,35.5],[76.77,35.66]],[[28.01,41.97],[27.01,42.06],[26.32,41.72]],[[102.93,11.71],[102.76,12.43],[102.5,12.67],[102.34,13.56],[102.55,13.59],[103.2,14.33],[104.78,14.43],[105.07,14.23],[105.18,14.35]],[[88.89,27.32],[88.74,27.18],[88.86,26.96],[89.61,26.72],[90.35,26.89],[90.74,26.77],[92.05,26.87],[92.08,27.29],[91.59,27.56],[91.63,27.76]],[[104.07,1.28],[103.82,1.46],[103.6,1.21]],[[100.12,6.44],[100.26,6.68],[101.05,6.24],[100.98,5.77],[101.11,5.64],[101.56,5.91],[101.87,5.83],[102.1,6.24]],[[5.99,50.75],[6.34,50.45],[6.12,50.12]],[[-71.78,19.72],[-71.65,19.16],[-71.81,18.99],[-71.74,18.73],[-72.0,18.6],[-71.76,18.34],[-71.77,18.04]],[[14.06,13.08],[13.61,13.7]],[[46.53,29.1],[47.15,30.0],[47.64,30.1],[47.98,29.98]],[[88.11,27.87],[88.58,28.09],[88.8,28.01],[88.75,27.52],[88.89,27.32]],[[-90.1,13.74],[-89.55,14.24],[-89.57,14.39],[-89.36,14.42]],[[124.04,-9.34],[124.28,-9.43],[124.44,-9.19]],[[124.92,-8.94],[125.15,-9.04],[124.96,-9.21],[125.07,-9.51]],[[115.14,4.9],[115.29,4.35],[115.11,4.39],[115.03,4.9]],[[109.63,2.03],[109.65,1.61],[110.51,0.86],[111.1,1.05],[111.81,1.01],[112.48,1.56],[112.94,1.57],[113.62,1.24],[113.9,1.43],[114.51,1.45],[114.83,1.98],[114.79,2.25],[115.18,2.52],[115.12,2.89],[115.45,3.03],[115.57,3.94],[115.84,4.33],[117.88,4.19]],[[10.45,46.86],[10.99,46.78],[11.24,46.98],[12.17,47.08],[12.39,46.7],[13.7,46.52]],[[13.7,46.52],[13.38,46.26],[13.63,46.18],[13.48,46.01],[13.87,45.61],[13.72,45.59]],[[29.01,-2.72],[29.1,-2.6],[29.39,-2.81],[29.7,-2.79],[29.87,-2.72],[29.93,-2.34],[30.55,-2.4]],[[92.57,21.98],[92.63,21.31],[92.33,21.44],[92.18,21.29],[92.32,20.79]],[[1.43,42.6],[0.7,42.85],[0.63,42.69],[-0.59,42.8],[-1.46,43.05],[-1.41,43.24],[-1.79,43.41]],[[1.43,42.6],[1.71,42.5]],[[1.71,42.5],[2.03,42.35],[3.21,42.43]],[[1.43,42.6],[1.45,42.44],[1.71,42.5]],[[74.89,37.23],[75.12,37.39],[74.89,37.6],[74.81,38.46],[74.28,38.66],[73.8,38.61],[73.63,39.45]],[[74.89,37.23],[74.37,37.16],[74.54,37.02]],[[20.96,40.85],[21.58,40.87],[21.99,41.13],[22.6,41.14],[22.92,41.34]],[[21.56,42.25],[20.78,42.07],[20.72,41.87],[20.57,41.87]],[[22.34,42.31],[21.56,42.25]],[[22.34,42.31],[22.52,42.44],[22.47,42.84],[22.98,43.19],[22.55,43.45],[22.37,43.78],[22.71,44.24]],[[22.92,41.34],[23.0,41.74],[22.34,42.31]],[[18.44,42.56],[18.52,42.43]],[[18.44,42.56],[17.67,42.9]],[[78.92,33.39],[79.12,33.23]],[[20.34,42.83],[20.8,43.26],[21.39,42.75],[21.75,42.67],[21.56,42.25]],[[20.34,42.83],[20.05,42.76],[20.06,42.55]],[[19.19,43.53],[20.34,42.83]],[[-89.36,14.42],[-88.48,13.85],[-88.15,13.99],[-87.8,13.89],[-87.81,13.4]],[[-87.34,12.98],[-87.01,13.01],[-86.73,13.28],[-86.76,13.75],[-86.33,13.77],[-86.04,14.05],[-85.73,13.86],[-85.18,14.34],[-84.99,14.75],[-84.45,14.64],[-83.16,14.99]],[[-75.28,-0.11],[-76.27,0.44],[-76.49,0.24],[-77.4,0.39],[-77.7,0.84],[-78.18,0.97],[-78.86,1.46]],[[-57.6,3.37],[-58.05,4.17],[-57.88,4.88],[-57.33,5.02],[-57.19,5.55]],[[-54.08,3.33],[-53.99,3.59],[-54.35,4.05],[-54.48,4.84],[-54.16,5.36]],[[-58.41,-33.94],[-58.38,-33.14],[-58.13,-32.98],[-58.2,-32.47]],[[-57.61,-30.19],[-57.87,-30.59],[-57.81,-30.86],[-58.19,-31.92],[-58.2,-32.47]],[[-54.62,-25.58],[-54.15,-25.52],[-53.89,-25.67],[-53.67,-26.29],[-53.84,-27.12],[-54.83,-27.55],[-55.73,-28.2],[-55.69,-28.38],[-55.89,-28.37],[-57.61,-30.19]],[[20.62,69.04],[22.85,68.37],[23.64,67.95],[23.5,67.88],[23.45,67.46],[23.73,67.42],[23.64,67.13],[23.99,66.81],[23.67,66.38],[24.16,65.81],[24.12,65.51]],[[4.23,51.39],[3.9,51.21],[3.43,51.25],[3.35,51.38]],[[5.99,50.75],[5.64,50.84],[5.8,51.15],[5.21,51.28],[5.03,51.47],[4.23,51.39]],[[6.34,49.45],[6.74,49.16],[8.13,48.97],[7.62,48.16],[7.62,47.59]],[[9.52,47.52],[8.57,47.78],[8.45,47.6],[7.62,47.59]],[[9.53,47.27],[9.63,47.47],[9.52,47.52]],[[9.58,47.06],[9.53,47.27]],[[7.02,45.93],[6.77,46.17],[6.76,46.42],[5.97,46.21],[6.46,46.95],[7.0,47.32],[6.97,47.45],[7.62,47.59]],[[-7.41,37.18],[-7.44,37.73],[-6.96,38.19],[-7.34,38.46],[-7.0,39.06],[-7.54,39.66],[-6.98,39.8],[-6.9,40.02],[-7.03,40.17],[-6.81,40.34],[-6.93,41.01],[-6.21,41.53],[-6.54,41.67],[-6.62,41.94],[-8.15,41.81],[-8.27,42.14],[-8.78,41.94]],[[13.81,48.77],[13.72,48.54],[13.49,48.58],[13.37,48.36],[12.76,48.11],[13.05,47.66],[13.01,47.48],[12.21,47.72],[11.04,47.39],[10.44,47.55],[10.18,47.28],[9.97,47.51],[9.52,47.52]],[[16.09,46.86],[15.96,46.68],[14.89,46.61],[14.55,46.4],[13.7,46.52]],[[18.44,42.56],[18.55,42.64],[18.46,43.0],[18.85,43.35],[19.03,43.29],[18.95,43.53],[19.19,43.53]],[[19.19,43.53],[19.5,43.64],[19.25,43.97],[19.58,44.01],[19.12,44.36],[19.35,44.88],[16.92,45.28],[16.29,45.01],[15.79,45.18],[15.74,44.77],[16.1,44.52],[16.3,44.12],[17.27,43.45],[17.59,42.94]],[[19.01,44.87],[19.06,45.14],[19.4,45.21],[19.0,45.4],[18.91,45.93]],[[16.95,48.6],[17.14,48.84],[17.76,48.89],[18.16,49.26],[18.83,49.51]],[[17.15,48.01],[16.87,48.39],[16.95,48.6]],[[17.15,48.01],[17.76,47.77],[18.72,47.79],[18.79,48.0],[19.63,48.22],[19.95,48.15],[20.49,48.53],[22.13,48.41]],[[14.81,50.86],[15.02,51.25],[14.6,51.83],[14.75,52.08],[14.55,52.36],[14.62,52.53],[14.13,52.88],[14.41,53.22],[14.21,53.95]],[[22.88,47.95],[22.13,48.41]],[[28.59,43.74],[27.09,44.17],[26.22,44.01],[25.5,43.67],[22.92,43.83],[23.03,44.08],[22.71,44.24]],[[20.24,46.11],[20.77,45.75],[20.79,45.47],[21.49,45.15],[21.35,45.01],[21.53,44.9],[21.36,44.83]],[[22.92,41.34],[24.49,41.56],[25.25,41.24],[25.92,41.31],[26.14,41.39],[26.11,41.73],[26.41,41.7],[26.62,41.4],[26.33,41.24],[26.33,40.95],[26.04,40.73]],[[20.06,42.55],[19.79,42.48],[19.65,42.63],[19.28,42.17],[19.34,41.87]],[[26.62,48.26],[26.98,48.16],[28.07,46.98],[28.24,46.64],[28.07,45.6],[28.21,45.45]],[[22.88,47.95],[23.2,48.08],[24.58,47.93],[24.98,47.72],[26.16,47.99],[26.31,48.2],[26.62,48.26]],[[22.54,49.07],[22.85,49.06],[22.71,49.17],[22.71,49.61],[24.09,50.53],[23.98,50.79],[24.1,50.87],[23.61,51.52]],[[20.9,55.29],[22.57,55.06],[22.82,54.87],[22.68,54.56],[22.77,54.36]],[[31.76,52.1],[31.58,52.31],[31.56,52.76],[31.26,53.02],[31.42,53.2],[32.14,53.09],[32.71,53.42],[32.45,53.69],[31.75,53.81],[31.83,54.03],[31.4,54.2],[31.07,54.49],[31.15,54.63],[30.8,54.78],[30.98,55.05],[30.81,55.31],[30.91,55.57],[30.23,55.85],[29.48,55.68],[29.38,55.94],[28.15,56.14]],[[31.76,52.1],[32.12,52.05],[32.44,52.31],[33.74,52.34],[34.4,51.78],[34.12,51.68],[34.21,51.26],[35.06,51.2],[35.31,51.04],[35.41,50.54],[35.59,50.37],[36.12,50.41],[36.62,50.21],[37.42,50.41],[38.05,49.92],[38.26,50.05],[40.08,49.58],[40.11,49.25],[39.69,49.01],[40.0,48.82],[39.79,48.81],[39.64,48.59],[39.84,48.54],[39.96,48.27],[39.78,47.89],[38.9,47.86],[38.37,47.61],[38.21,47.09]],[[43.44,41.11],[43.72,40.72],[43.57,40.48],[43.67,40.13],[44.29,40.04],[44.78,39.68]],[[87.82,49.16],[88.12,49.26],[88.19,49.45],[89.11,49.5],[89.65,49.72],[89.64,49.9],[90.05,50.09],[92.19,50.7],[92.35,50.86],[92.63,50.69],[92.94,50.78],[93.1,50.6],[94.25,50.56],[94.35,50.22],[94.61,50.02],[96.07,50.0],[97.36,49.74],[98.0,50.01],[98.25,50.3],[98.28,50.53],[98.03,50.64],[97.84,51.05],[98.04,51.45],[98.89,52.12],[99.92,51.76],[102.11,51.35],[102.29,50.59],[103.3,50.2],[104.08,50.15],[105.38,50.47],[106.71,50.31],[107.23,49.99],[107.92,49.95],[107.97,49.65],[108.61,49.32],[110.71,49.14],[112.81,49.52],[114.3,50.27],[114.74,50.23],[115.43,49.9],[116.22,50.01],[116.68,49.82]],[[116.68,49.82],[117.87,49.51],[119.26,50.07],[119.35,50.28],[119.16,50.41],[120.07,51.6],[120.75,52.1],[120.66,52.57],[120.04,52.72],[120.7,53.17],[122.34,53.49],[123.61,53.55],[124.81,53.13],[125.65,53.04],[126.05,52.74],[126.92,51.1],[127.31,50.71],[127.34,50.35],[127.59,50.21],[127.55,49.8],[128.0,49.57],[128.7,49.6],[129.07,49.37],[129.5,49.39],[130.2,48.89],[130.55,48.86],[130.55,48.6],[130.8,48.34],[130.73,48.02],[130.96,47.71],[132.48,47.71],[133.14,48.11],[134.29,48.37],[134.67,48.25],[134.57,48.02],[134.75,47.72],[134.17,47.3],[133.86,46.25],[133.44,45.6],[133.19,45.49],[133.11,45.13],[132.94,45.03],[131.85,45.33],[131.45,44.98],[130.98,44.84],[131.26,44.07],[131.26,43.38],[131.07,42.9],[130.42,42.73],[130.53,42.54]],[[130.53,42.54],[130.24,42.89],[129.9,43.0],[129.7,42.45],[129.31,42.41],[128.92,42.04],[128.05,41.99],[128.29,41.61],[128.15,41.39],[127.18,41.53],[126.95,41.77],[126.72,41.72],[125.99,40.9],[124.89,40.46],[124.36,40.0]],[[130.53,42.54],[130.69,42.3]],[[70.96,40.24],[70.65,40.2],[70.37,40.38],[70.75,40.72],[70.4,41.04],[69.71,40.66],[69.36,40.77],[69.21,40.57],[69.27,40.2],[68.63,40.17],[68.97,40.09],[68.46,39.54],[67.72,39.62],[67.43,39.47],[67.36,39.22],[68.13,38.93],[68.09,38.47],[68.35,38.21],[67.81,37.49],[67.76,37.17]],[[35.89,35.92],[36.15,35.83],[36.38,36.17],[36.64,36.23],[36.54,36.46],[36.66,36.8],[37.44,36.64],[38.19,36.9],[39.36,36.68],[40.71,37.1],[41.52,37.09],[42.2,37.3],[42.36,37.11]],[[35.45,31.48],[34.97,29.56]],[[35.55,32.4],[35.45,31.48]],[[35.61,32.68],[35.55,32.4]],[[88.11,27.87],[87.14,27.84],[86.61,28.1],[86.41,27.93],[86.14,28.11],[85.99,27.91],[85.68,28.28],[85.12,28.32],[85.16,28.59],[84.8,28.56],[84.23,28.91],[84.1,29.22],[83.58,29.18],[83.16,29.61],[82.22,30.06],[82.04,30.33],[81.42,30.34],[81.18,30.04],[81.01,30.16]],[[97.32,28.22],[97.34,27.94],[96.88,27.59],[97.1,27.12],[96.73,27.33],[96.19,27.26],[95.13,26.6],[95.13,26.04],[94.58,25.32],[94.71,25.05],[94.13,23.88],[93.33,24.06],[93.39,23.34],[93.08,22.72],[93.15,22.23],[92.96,22.0],[92.69,22.13],[92.57,21.98]],[[100.12,20.32],[99.46,20.36],[99.49,20.15],[99.07,20.1],[98.92,19.77],[98.02,19.75],[97.82,19.46],[97.75,18.59],[97.37,18.52],[97.63,18.29],[97.71,17.8],[98.44,16.98],[98.66,16.33],[98.89,16.35],[98.59,16.05],[98.56,15.37],[98.19,15.2],[98.2,14.98],[99.14,13.72],[99.12,13.03],[99.61,11.78],[98.76,10.66],[98.7,10.19]],[[103.09,18.14],[103.29,18.41],[103.95,18.32],[104.74,17.46],[104.82,16.47],[105.64,15.66],[105.5,14.59],[105.18,14.35]],[[100.12,20.32],[100.32,20.39],[100.52,20.18],[100.4,19.76],[100.51,19.55],[101.21,19.55],[101.29,18.98],[101.05,18.44],[101.14,18.14],[100.96,17.54],[101.17,17.5],[102.1,18.21],[102.66,17.82],[103.09,18.14]],[[101.14,21.57],[100.7,21.25],[100.54,20.99],[100.62,20.86],[100.25,20.73],[100.12,20.32]],[[97.32,28.22],[97.6,28.52],[98.06,28.19],[98.3,27.55],[98.65,27.57],[98.74,26.79],[98.56,26.07],[98.66,25.86],[97.82,25.25],[97.58,24.77],[97.53,24.49],[97.71,24.23],[97.56,23.91],[98.84,24.12],[98.68,23.91],[98.86,23.19],[99.51,22.96],[99.19,22.13],[99.92,22.03],[100.15,21.48],[100.6,21.47],[101.08,21.76],[101.14,21.57]],[[102.13,22.38],[102.66,21.68],[102.82,21.81],[102.95,21.68],[102.85,21.27],[103.1,20.89],[103.64,20.7],[104.1,20.95],[104.58,20.65],[104.37,20.44],[104.93,20.02],[104.59,19.62],[104.03,19.68],[103.89,19.3],[105.15,18.65],[105.11,18.41],[106.5,16.95],[106.66,16.49],[106.85,16.52],[107.4,16.04],[107.17,15.8],[107.65,15.26],[107.48,14.98],[107.52,14.71]],[[27.4,5.11],[27.07,5.2],[26.82,5.06],[25.53,5.31],[25.07,4.97],[24.32,4.99],[23.42,4.66],[22.86,4.72],[22.42,4.13],[20.56,4.46],[20.23,4.83],[19.5,5.13],[19.07,4.89],[18.59,4.35],[18.61,3.48]],[[30.55,-2.4],[30.43,-2.87],[30.78,-2.98],[30.79,-3.27],[29.95,-4.31],[29.4,-4.45]],[[29.01,-2.72],[29.22,-3.05],[29.21,-3.83],[29.4,-4.45]],[[29.58,-1.39],[29.2,-1.72],[29.13,-2.2],[28.88,-2.4],[29.01,-2.72]],[[35.27,5.49],[34.71,6.66],[33.9,7.51],[33.0,7.9],[33.28,8.44],[34.07,8.55],[34.08,9.46]],[[22.86,10.92],[22.49,11.0],[21.77,10.64],[21.68,10.29],[20.34,9.13],[18.96,8.94],[18.89,8.84],[19.11,8.66],[18.56,8.05],[17.65,7.98],[16.78,7.55],[16.55,7.87],[15.96,7.51],[15.48,7.52]],[[13.29,2.16],[11.56,2.3],[11.35,2.3],[11.33,2.17]],[[11.13,-3.92],[11.5,-3.52],[11.88,-3.67],[11.93,-3.32],[11.54,-2.84],[11.61,-2.34],[12.45,-2.33],[12.43,-1.93],[12.59,-1.83],[12.99,-2.31],[13.46,-2.4],[13.73,-2.14],[13.99,-2.49],[14.38,-1.89],[14.47,-0.57],[13.86,-0.2],[13.95,0.35],[14.32,0.62],[14.43,0.9],[14.18,1.37],[13.22,1.25],[13.29,2.16]],[[15.48,7.52],[15.55,7.79],[15.12,8.56],[13.98,9.69],[14.24,9.98],[15.65,10.01],[15.13,10.65],[15.08,11.85],[14.85,12.5],[14.46,13.02],[14.06,13.08]],[[14.06,13.08],[14.2,12.38],[14.62,12.15],[14.58,11.53],[13.98,11.21],[13.7,10.87],[13.27,10.04],[13.2,9.56],[12.93,9.43],[12.78,8.82],[12.4,8.6],[12.23,8.28],[11.77,7.27],[11.86,7.12],[11.24,6.45],[10.61,7.06],[10.48,6.89],[10.14,7.0],[9.78,6.76],[9.0,5.92],[8.56,4.76]],[[3.6,11.7],[3.65,12.53],[4.04,12.93],[4.15,13.46],[4.66,13.73],[5.49,13.87],[6.3,13.66],[7.01,13.0],[7.83,13.34],[8.75,12.91],[9.62,12.81],[10.05,13.21],[10.48,13.33],[11.41,13.35],[12.46,13.09],[12.87,13.45],[13.61,13.7]],[[1.19,6.09],[0.74,6.45],[0.53,6.85],[0.69,8.35],[0.37,8.76],[0.53,9.4],[0.23,9.46],[0.38,10.29],[-0.09,10.67],[-0.07,11.12]],[[-2.7,9.48],[-2.75,9.05],[-2.51,8.21],[-2.79,7.93],[-3.24,6.65],[-2.76,5.36],[-2.82,5.15],[-3.11,5.09]],[[-5.52,10.43],[-5.49,11.04],[-5.25,11.38],[-5.29,11.83],[-4.43,12.34],[-4.48,12.67],[-4.23,12.79],[-4.33,13.12],[-4.15,13.31],[-3.95,13.4],[-3.53,13.18],[-3.3,13.28],[-3.25,13.66],[-2.95,13.65],[-2.59,14.23],[-2.11,14.17],[-1.97,14.46],[-0.76,15.05],[0.22,14.91]],[[-2.7,9.48],[-2.82,9.43],[-3.22,9.9],[-3.79,9.92],[-4.33,9.65],[-4.63,9.71],[-4.97,9.93],[-5.1,10.24],[-5.52,10.43]],[[-8.49,7.56],[-8.3,6.98],[-8.6,6.51],[-7.89,6.23],[-7.8,5.98],[-7.45,5.84],[-7.54,4.35]],[[-8.49,7.56],[-8.66,7.69],[-8.89,7.26],[-9.12,7.22],[-9.46,7.42],[-9.37,7.7],[-9.52,8.35],[-9.78,8.54],[-10.28,8.49]],[[-5.52,10.43],[-6.2,10.23],[-6.26,10.72],[-6.42,10.56],[-6.65,10.66],[-6.69,10.35],[-6.95,10.34],[-7.02,10.14],[-7.5,10.44],[-7.99,10.16]],[[-15.04,10.94],[-14.68,11.51],[-13.73,11.74],[-13.74,12.01],[-13.95,12.18],[-13.71,12.31],[-13.73,12.67]],[[-11.39,12.4],[-11.5,12.2],[-11.31,12.02],[-10.93,12.21],[-10.71,11.9],[-10.27,12.21],[-9.75,12.03],[-9.36,12.26],[-9.4,12.46],[-9.04,12.4],[-8.82,11.67],[-8.4,11.37],[-8.67,11.01],[-8.34,10.99],[-8.27,10.49],[-7.99,10.16]],[[107.52,14.71],[106.94,14.33],[106.5,14.58],[106.23,14.48],[105.98,14.34],[106.07,13.92],[105.35,14.11],[105.18,14.35]],[[114.06,4.6],[114.65,4.04],[114.84,4.39],[114.75,4.72],[115.03,4.9]],[[-88.23,15.73],[-89.14,15.07],[-89.17,14.61],[-89.36,14.42]],[[-77.37,8.66],[-77.48,8.5],[-77.2,7.97],[-77.54,7.57],[-77.76,7.7],[-77.9,7.23]],[[-60.74,5.2],[-61.39,5.94],[-61.13,6.21],[-61.15,6.69],[-60.35,7.0],[-60.35,7.15],[-60.63,7.21],[-60.72,7.54],[-59.85,8.25],[-60.02,8.55]],[[-60.74,5.2],[-60.6,4.95],[-61.0,4.54],[-62.71,4.02],[-62.86,3.59],[-63.34,3.94],[-64.02,3.93],[-64.19,4.13],[-64.79,4.28],[-64.22,3.59],[-64.05,2.5],[-63.39,2.41],[-63.43,2.16],[-64.01,1.93],[-64.21,1.53],[-65.1,1.11],[-65.47,0.69],[-65.68,0.98],[-66.35,0.77],[-66.88,1.22]],[[52.49,41.78],[53.06,42.15],[54.12,42.34],[54.85,41.97],[55.43,41.3],[55.98,41.32]],[[55.98,41.32],[57.02,41.26],[57.12,41.35],[56.96,41.86],[57.29,42.12],[57.81,42.19],[58.03,42.49],[58.47,42.3],[58.15,42.63],[58.59,42.78],[59.35,42.32],[59.99,42.21],[59.94,41.97],[60.2,41.8],[60.08,41.76],[60.09,41.4],[60.45,41.22],[61.5,41.28],[61.9,41.09],[62.48,39.98],[63.76,39.16],[65.61,38.24],[66.57,38.01],[66.52,37.35]],[[49.23,46.34],[48.54,46.61],[48.56,46.76],[48.96,46.77],[48.17,47.71],[47.29,47.74],[47.06,48.23],[46.66,48.41],[46.7,48.81],[47.03,49.15],[46.8,49.37],[46.89,49.7],[47.5,50.4],[48.33,49.86],[48.76,49.93],[48.63,50.61],[50.31,51.32],[50.79,51.73],[51.34,51.48],[52.22,51.71],[52.57,51.48],[53.34,51.48],[54.14,51.04],[54.56,50.54],[54.64,51.01],[55.69,50.58],[56.49,51.02],[57.01,51.07],[57.44,50.89],[57.84,51.09],[58.36,51.06],[58.88,50.69],[59.45,50.62],[59.52,50.49],[60.06,50.85],[60.42,50.68],[60.94,50.7],[61.39,50.86],[61.55,51.32],[60.46,51.65],[60.03,51.93],[60.99,52.34],[60.77,52.68],[61.05,52.97],[62.08,53.01],[61.2,53.29],[61.23,53.45],[61.53,53.52],[60.98,53.62],[61.23,54.02],[61.93,53.95],[64.46,54.38],[65.09,54.34],[65.48,54.62],[68.16,54.98],[68.21,55.16],[68.98,55.39],[70.18,55.16],[70.74,55.31],[71.19,54.6],[71.09,54.21],[72.0,54.21],[72.19,54.33],[72.45,53.94],[72.62,54.13],[73.23,53.96],[73.71,54.04],[73.31,53.71],[73.41,53.45],[73.86,53.62],[74.35,53.49],[75.44,54.09],[76.84,54.44],[76.65,54.15],[76.42,54.15],[76.48,54.02],[77.86,53.27],[79.99,50.77],[80.42,50.95],[80.45,51.18],[80.74,51.29],[81.13,51.19],[81.07,50.97],[81.39,50.96],[81.47,50.74],[82.49,50.73],[83.36,50.99],[83.95,50.77],[84.32,50.24],[84.99,50.06],[85.23,49.62],[86.18,49.5],[86.68,49.78],[86.63,49.56],[87.32,49.09]],[[34.2,31.32],[34.9,29.48]],[[33.98,4.22],[34.38,4.62]],[[41.88,3.98],[41.14,3.96],[40.77,4.27],[39.84,3.85],[39.54,3.47],[39.23,3.48],[38.09,3.65],[36.91,4.41],[36.08,4.45],[35.92,4.62]],[[23.38,-17.64],[20.75,-18.02],[18.96,-17.8],[18.4,-17.4],[14.02,-17.41],[13.1,-16.97],[12.55,-17.21],[11.74,-17.25]],[[25.26,-17.79],[26.0,-17.97],[27.02,-17.96],[27.93,-16.9],[28.76,-16.53],[28.91,-15.99],[29.49,-15.7],[30.4,-15.64]],[[23.38,-17.64],[24.73,-17.52],[25.26,-17.79]],[[31.29,-22.4],[32.43,-21.3],[32.49,-20.66],[32.99,-19.98],[32.78,-19.39],[32.85,-19.1],[32.7,-18.94],[32.99,-18.36],[32.95,-16.71],[31.94,-16.43],[31.24,-16.02],[30.44,-16.0],[30.4,-15.64]],[[12.28,-6.0],[13.18,-5.86],[16.43,-5.9],[16.7,-6.16],[16.98,-7.26],[17.58,-8.1],[19.34,-7.97],[19.53,-7.14],[19.88,-6.99],[20.59,-6.92],[20.61,-7.28],[21.78,-7.31],[21.91,-8.69],[21.81,-9.47],[22.27,-10.26],[22.23,-11.12],[23.83,-11.01],[23.97,-10.87]],[[-16.56,13.59],[-15.51,13.59],[-15.11,13.81],[-13.83,13.41],[-14.25,13.24],[-15.15,13.56],[-15.29,13.4],[-15.81,13.33],[-15.83,13.16],[-16.76,13.06]],[[0.22,14.91],[0.16,14.5],[0.43,13.97],[1.2,13.36],[0.99,13.36],[0.99,13.04],[1.56,12.64],[2.1,12.7],[2.23,12.47],[2.07,12.31],[2.39,11.9]],[[18.61,3.48],[18.47,3.62],[18.16,3.5],[17.49,3.69],[16.61,3.51],[16.18,2.27]],[[16.18,2.26],[16.06,1.68],[15.74,1.92],[14.9,2.01],[14.58,2.2],[13.29,2.16]],[[15.48,7.52],[14.74,6.28],[14.43,6.04],[14.62,5.87],[14.56,5.28],[14.73,4.6],[15.06,4.28],[15.13,3.83],[16.06,2.91],[16.18,2.26]],[[33.98,4.22],[33.49,3.76],[33.0,3.88],[32.14,3.52],[31.8,3.8],[31.55,3.68],[31.15,3.79],[30.84,3.49]],[[13.07,-4.63],[12.45,-5.07],[12.5,-5.7],[12.21,-5.76]],[[31.95,-25.96],[31.99,-24.46],[31.55,-23.48],[31.29,-22.4]],[[33.2,-14.01],[30.23,-14.99],[30.4,-15.64]],[[34.96,-11.58],[34.62,-11.62],[34.36,-12.16],[34.56,-13.36],[35.25,-13.9],[35.89,-14.89],[35.76,-16.06],[35.36,-16.16],[35.17,-16.56],[35.27,-17.12],[35.06,-17.08],[35.08,-16.83],[34.42,-16.25],[34.25,-15.89],[34.54,-15.3],[34.51,-14.6],[34.33,-14.41],[33.64,-14.57],[33.2,-14.01]],[[29.58,-1.39],[29.72,0.1],[29.94,0.82],[31.25,2.04],[31.18,2.27],[30.73,2.46],[30.84,3.49]],[[36.52,14.26],[36.43,15.13],[36.91,16.3],[37.01,17.06],[37.41,17.06],[37.55,17.32],[38.25,17.58],[38.61,18.01]],[[42.38,12.47],[40.82,14.11],[40.14,14.46],[39.2,14.48],[39.02,14.63],[38.43,14.43],[37.88,14.85],[37.57,14.15],[37.26,14.45],[37.02,14.27],[36.52,14.26]],[[27.35,57.53],[27.78,57.87],[27.5,58.22],[27.43,58.79],[28.15,59.37],[28.01,59.48]],[[74.31,32.81],[74.66,32.76],[74.69,32.49],[75.3,32.32]],[[-84.35,10.98],[-84.91,10.95],[-85.58,11.19],[-85.74,11.06]],[[-82.88,8.07],[-83.03,8.34],[-82.73,8.92],[-82.94,9.06],[-82.94,9.45],[-82.56,9.58]],[[-66.88,1.22],[-67.21,2.39],[-67.62,2.79],[-67.86,2.79],[-67.31,3.42],[-67.66,3.86],[-67.86,4.51],[-67.82,5.27],[-67.48,6.18],[-67.86,6.29],[-69.43,6.12],[-70.13,6.95],[-70.74,7.09],[-72.01,7.03],[-72.47,7.52],[-72.39,8.29],[-72.8,9.11],[-73.06,9.26],[-73.37,9.19],[-73.01,9.79],[-72.69,10.84],[-71.96,11.67],[-71.32,11.86]],[[-68.44,-52.36],[-69.96,-52.01],[-71.97,-51.96],[-72.41,-51.54],[-72.34,-50.68],[-73.15,-50.74],[-73.5,-50.13],[-73.48,-49.77]],[[-68.63,-52.65],[-68.65,-54.92],[-67.35,-54.93],[-66.48,-55.11]],[[22.77,54.36],[19.6,54.46]],[[48.44,28.54],[47.67,28.53],[47.43,28.99],[46.53,29.1]],[[44.77,37.14],[45.36,36.02],[46.27,35.77],[46.0,35.61],[46.13,35.13],[45.5,34.58],[45.54,34.22],[45.4,33.97],[46.02,33.42],[46.11,32.96],[47.37,32.42],[47.83,31.79],[47.68,31.0],[48.01,30.99],[48.01,30.47],[48.55,29.96]],[[61.26,35.62],[61.12,36.64],[60.34,36.64],[59.3,37.51],[58.26,37.67],[57.35,37.97],[57.19,38.22],[56.44,38.25],[56.27,38.08],[55.38,38.05],[54.9,37.78],[54.7,37.47],[53.91,37.34]],[[140.97,-2.6],[140.97,-6.35],[140.86,-6.74],[140.98,-6.91],[140.98,-9.12]],[[9.52,30.23],[9.31,30.12],[9.81,29.18],[9.92,27.79],[9.75,27.33],[9.88,26.63],[9.49,26.33],[9.45,26.07],[10.0,25.33],[10.26,24.59],[11.51,24.31],[11.97,23.52]],[[-13.73,12.67],[-15.2,12.68],[-15.57,12.49],[-16.71,12.35]],[[-11.39,12.4],[-12.4,12.34],[-13.06,12.49],[-13.08,12.63],[-13.73,12.67]],[[0.9,10.99],[-0.07,11.12]],[[-139.06,60.0],[-139.19,60.08],[-139.08,60.34],[-139.97,60.18],[-141.0,60.3],[-141.0,69.65]],[[-130.62,54.71],[-130.02,55.28],[-130.06,56.07],[-131.82,56.59],[-131.87,56.79],[-132.1,56.86],[-132.03,57.03],[-132.34,57.08],[-132.23,57.2],[-133.4,58.41],[-134.94,59.29],[-135.05,59.58],[-135.48,59.79],[-136.32,59.6],[-136.25,59.53],[-136.47,59.46],[-136.58,59.15],[-137.44,58.9],[-137.59,59.23],[-139.06,60.0]],[[-123.31,48.99],[-122.69,48.99]],[[-88.89,15.89],[-89.24,15.89],[-89.16,17.81]],[[-75.28,-0.11],[-75.63,-0.12],[-75.26,-0.59],[-75.25,-0.95],[-75.41,-0.92],[-75.57,-1.53],[-76.68,-2.56],[-77.86,-2.98],[-78.16,-3.47],[-78.35,-3.4],[-78.69,-4.56],[-79.03,-4.97],[-79.33,-4.93],[-79.64,-4.45],[-80.14,-4.3],[-80.48,-4.43],[-80.35,-4.21],[-80.49,-4.01],[-80.18,-3.88],[-80.32,-3.39]],[[-69.97,-4.24],[-70.34,-3.81],[-70.74,-3.78],[-70.1,-2.66],[-70.97,-2.21],[-71.4,-2.33],[-71.75,-2.15],[-72.22,-2.4],[-72.94,-2.39],[-73.15,-2.28],[-73.2,-1.83],[-73.5,-1.69],[-73.66,-1.25],[-74.25,-0.97],[-74.8,-0.2],[-75.28,-0.11]],[[-66.88,1.22],[-67.08,1.19],[-67.12,1.7],[-67.4,2.12],[-67.94,1.75],[-68.19,1.99],[-68.18,1.72],[-69.85,1.71],[-69.85,1.06],[-69.31,1.05],[-69.15,0.66],[-70.05,0.58],[-70.07,-0.14],[-69.63,-0.51],[-69.4,-1.19],[-69.97,-4.24]],[[-69.58,-10.95],[-68.69,-12.5],[-68.98,-12.88],[-69.07,-13.68],[-68.87,-14.17],[-69.36,-14.8],[-69.17,-15.24],[-69.42,-15.64],[-69.22,-16.15],[-68.84,-16.34],[-69.62,-17.2],[-69.51,-17.5]],[[-69.58,-10.95],[-68.62,-11.11],[-66.58,-9.9],[-65.4,-9.71],[-65.39,-11.25],[-64.99,-11.98],[-64.42,-12.44],[-63.07,-12.67],[-62.77,-13.0],[-62.12,-13.16],[-61.79,-13.53],[-61.08,-13.49],[-60.51,-13.79],[-60.27,-15.09],[-60.58,-15.1],[-60.24,-15.48],[-60.18,-16.27],[-58.35,-16.28],[-58.48,-16.7],[-58.4,-17.23],[-57.83,-17.51],[-57.5,-18.21],[-57.72,-19.04],[-58.13,-19.74],[-57.86,-19.98],[-58.16,-20.16]],[[-69.97,-4.24],[-70.05,-4.33],[-70.4,-4.15],[-70.8,-4.17],[-70.97,-4.35],[-71.84,-4.5],[-72.89,-5.12],[-73.24,-6.1],[-73.14,-6.47],[-73.76,-6.91],[-73.72,-7.31],[-73.96,-7.38],[-74.0,-7.56],[-72.97,-8.99],[-73.21,-9.41],[-72.38,-9.51],[-72.14,-10.01],[-71.24,-9.97],[-70.54,-9.44],[-70.64,-11.01],[-69.58,-10.95]],[[-62.65,-22.23],[-62.28,-21.07],[-62.28,-20.56],[-61.76,-19.65],[-60.01,-19.3],[-59.09,-19.29],[-58.18,-19.82],[-58.16,-20.16]],[[-17.05,20.81],[-16.96,21.33],[-13.02,21.33],[-13.15,22.82],[-12.62,23.27],[-12.02,23.47],[-12.02,26.0],[-8.68,26.0],[-8.68,27.29]],[[-8.68,27.29],[-4.82,25.0]],[[-8.68,27.66],[-8.66,28.72],[-7.16,29.61],[-6.64,29.57],[-6.48,29.82],[-5.45,29.96],[-4.97,30.47],[-3.67,30.96],[-3.83,31.2],[-3.83,31.66],[-3.02,31.83],[-2.86,32.07],[-1.28,32.09]],[[-8.68,27.29],[-8.68,27.66]],[[-12.28,14.81],[-13.21,15.62],[-13.41,16.06],[-13.87,16.15],[-14.53,16.66],[-16.24,16.53],[-16.54,15.84]],[[-4.82,25.0],[-6.59,24.99],[-5.63,16.57],[-5.36,16.28],[-5.51,15.5],[-9.18,15.5],[-9.35,15.68],[-9.45,15.46],[-10.7,15.42],[-10.95,15.15],[-11.5,15.64],[-11.76,15.43],[-11.94,14.89],[-12.1,14.75],[-12.28,14.81]],[[4.23,19.14],[3.26,19.01],[3.11,19.15],[3.26,19.41],[3.13,19.85],[1.75,20.33],[1.17,20.82],[1.15,21.1],[-4.82,25.0]],[[4.23,19.14],[5.84,19.48],[7.48,20.87],[11.97,23.52]],[[9.52,30.23],[9.04,32.07],[8.33,32.54],[8.11,33.06],[7.73,33.27],[7.5,33.83],[7.51,34.08],[8.25,34.73],[8.39,35.2],[8.25,35.8],[8.35,36.37],[8.21,36.52],[8.58,36.94]],[[23.98,19.5],[15.98,23.45],[14.98,23.0]],[[24.98,22.0],[24.98,20.0],[23.98,20.0],[23.98,19.5]],[[25.15,31.65],[24.85,31.33],[24.96,30.68],[24.7,30.2],[24.98,29.18],[24.98,22.0]],[[22.86,10.92],[22.92,11.34],[22.59,11.58],[22.35,12.66],[21.83,12.79],[22.23,13.33],[22.11,13.8],[22.54,14.16],[22.38,14.55],[22.93,15.16],[22.93,15.53],[23.11,15.7],[23.97,15.72],[23.98,19.5]],[[24.98,22.0],[31.21,21.99],[31.4,22.2],[31.43,22.0],[36.87,22.0]],[[41.88,3.98],[40.96,2.81],[40.98,-0.87],[41.53,-1.7]],[[42.92,11.0],[42.66,10.6],[42.84,10.2],[43.48,9.38],[43.98,9.01],[46.98,8.0],[47.98,8.0]],[[30.75,-8.19],[28.9,-8.49],[28.87,-8.79],[28.4,-9.22],[28.6,-9.68],[28.65,-10.55],[28.38,-11.57],[29.06,-12.35],[29.49,-12.42],[29.51,-12.23],[29.8,-12.16],[29.78,-13.44],[29.55,-13.25],[29.01,-13.37],[28.41,-12.52],[27.57,-12.23],[27.16,-11.58],[26.82,-11.97],[26.03,-11.89],[25.35,-11.62],[25.29,-11.21],[24.38,-11.42],[24.37,-11.13],[23.97,-10.87]],[[23.38,-17.64],[22.15,-16.6],[22.04,-16.26],[21.98,-13.0],[23.96,-12.99],[23.97,-10.87]],[[33.9,-1.0],[33.94,0.17],[34.48,1.04],[34.8,1.24],[34.98,1.77],[34.91,2.48],[34.45,3.16],[34.44,3.65],[34.17,3.81],[33.98,4.22]],[[33.9,-1.0],[37.64,-3.05],[37.62,-3.51],[39.22,-4.69]],[[11.33,2.17],[9.98,2.17],[9.8,2.3]],[[11.33,2.17],[11.34,1.0],[9.59,1.03]],[[25.26,-17.79],[24.24,-18.02],[23.6,-18.46],[23.22,-18.0],[20.97,-18.32],[20.98,-21.96],[19.98,-22.0],[19.98,-24.75]],[[19.98,-24.78],[19.98,-28.45],[19.54,-28.57],[19.16,-28.94],[18.1,-28.87],[17.45,-28.7],[17.36,-28.27],[17.06,-28.03],[16.45,-28.62]],[[19.98,-24.75],[19.98,-24.78]],[[0.9,10.99],[0.76,10.39],[1.33,10.0],[1.39,9.36],[1.6,9.05],[1.53,6.99],[1.78,6.29],[1.62,6.22]],[[42.8,16.37],[43.17,16.69],[43.19,17.36],[43.42,17.52],[43.92,17.32],[45.15,17.43],[46.73,17.27],[47.14,16.95],[47.44,17.11],[48.17,18.16],[49.04,18.58],[51.98,19.0]],[[51.98,19.0],[53.09,16.65]],[[55.19,22.7],[55.64,22.0],[54.98,20.0],[51.98,19.0]],[[55.19,22.7],[52.56,22.93],[51.59,24.08],[51.57,24.29]],[[42.36,37.11],[41.79,36.6],[41.3,36.38],[41.35,35.64],[41.19,34.77],[40.99,34.43],[38.77,33.37]],[[35.79,32.73],[36.37,32.39],[36.82,32.32],[38.77,33.37]],[[35.61,32.68],[35.79,32.73]],[[39.15,32.12],[39.29,32.24],[39.04,32.31],[38.77,33.37]],[[34.95,29.35],[36.07,29.2],[36.76,29.87],[37.47,30.0],[37.65,30.33],[37.98,30.5],[36.96,31.49],[39.15,32.12]],[[46.53,29.1],[44.69,29.2],[42.07,31.08],[40.37,31.94],[39.15,32.12]],[[61.59,25.2],[61.84,26.23],[62.44,26.56],[63.16,26.65],[63.3,27.15],[62.76,27.25],[62.76,28.24],[61.89,28.55],[60.84,29.86]],[[60.84,29.86],[61.81,30.91],[61.66,31.38],[60.82,31.5],[60.83,32.25],[60.56,33.06],[60.92,33.51],[60.51,33.64],[60.49,34.09],[60.64,34.31],[60.89,34.32],[60.73,34.52],[61.08,34.86],[61.26,35.62]],[[73.73,36.89],[74.04,36.83],[74.54,37.02]],[[60.84,29.86],[62.48,29.41],[63.57,29.5],[64.1,29.39],[66.18,29.84],[66.31,29.97],[66.35,30.8],[66.83,31.26],[67.45,31.23],[67.74,31.34],[67.58,31.51],[68.16,31.8],[68.6,31.8],[68.87,31.63],[69.28,31.94],[69.24,32.43],[69.5,33.02],[70.26,33.29],[69.89,34.01],[71.05,34.05],[70.97,34.53],[71.62,35.18],[71.23,36.12],[72.25,36.73],[73.73,36.89]],[[70.95,42.25],[69.15,41.43],[68.58,40.88],[68.57,40.62],[68.42,40.62],[68.05,40.81],[68.11,41.03],[67.94,41.2],[66.71,41.18],[66.5,41.99],[66.01,42.0],[66.1,42.99],[65.8,42.88],[65.5,43.31],[64.91,43.71],[64.44,43.55],[63.21,43.63],[61.99,43.49],[61.01,44.39],[58.56,45.56],[55.98,44.99],[55.98,41.32]],[[13.61,13.7],[13.45,14.38],[14.37,15.75],[15.47,16.91],[15.74,19.9],[15.96,20.35],[15.18,21.52],[14.98,23.0]],[[11.97,23.52],[13.48,23.18],[14.22,22.62],[14.98,23.0]],[[0.22,14.91],[0.95,14.98],[1.3,15.27],[3.5,15.36],[3.84,15.7],[4.23,17.0],[4.23,19.14]],[[-0.07,11.12],[-0.3,11.17],[-0.63,10.93],[-2.83,11.0],[-2.91,10.59],[-2.7,9.48]],[[-13.29,9.05],[-13.03,9.1],[-12.43,9.9],[-11.27,10.0],[-10.69,9.31],[-10.75,9.1],[-10.5,8.69],[-10.71,8.34],[-10.28,8.49]],[[5.79,49.54],[6.34,49.45]],[[56.08,26.06],[56.14,25.69],[56.3,25.65]],[[30.51,-1.07],[29.93,-1.47],[29.83,-1.34],[29.58,-1.39]],[[30.51,-1.07],[30.81,-1.56],[30.88,-2.14],[30.83,-2.34],[30.55,-2.4]],[[33.9,-1.0],[30.51,-1.07]],[[34.59,-11.97],[34.62,-12.07]],[[87.32,49.09],[87.82,49.16]],[[70.57,41.02],[70.65,40.94]],[[-117.13,32.53],[-114.72,32.72],[-114.84,32.51],[-111.04,31.32],[-108.21,31.33],[-108.21,31.78],[-106.45,31.77],[-104.92,30.58],[-104.4,29.57],[-103.26,29.0],[-102.89,29.22],[-102.73,29.64],[-102.34,29.86],[-101.38,29.74],[-100.75,29.18],[-100.3,28.33],[-99.51,27.55],[-99.46,27.06],[-99.11,26.45],[-97.38,25.87],[-97.15,25.96]],[[-92.24,14.55],[-92.07,15.07],[-92.2,15.28],[-91.74,16.07],[-90.45,16.07],[-90.42,16.39],[-91.41,17.26],[-90.99,17.25],[-90.99,17.82],[-89.16,17.81],[-89.13,17.97],[-88.81,17.97],[-88.46,18.48],[-88.04,18.42],[-88.04,18.2],[-87.83,18.18]],[[-54.62,-25.58],[-54.24,-24.05],[-54.63,-23.81],[-55.19,-24.02],[-55.42,-23.95],[-55.62,-22.67],[-55.85,-22.31],[-56.25,-22.26],[-56.45,-22.08],[-56.94,-22.27],[-57.96,-22.11],[-57.83,-21.0],[-58.16,-20.16]],[[-62.65,-22.23],[-61.8,-23.18],[-61.03,-23.76],[-59.89,-24.09],[-57.64,-25.33],[-57.57,-25.53],[-58.11,-26.18],[-58.19,-26.63],[-58.62,-27.13],[-58.6,-27.31],[-56.44,-27.55],[-56.16,-27.32],[-55.71,-27.41],[-55.43,-27.01],[-54.83,-26.65],[-54.62,-25.58]],[[-62.65,-22.23],[-62.84,-22.0],[-63.92,-22.03],[-64.33,-22.83],[-64.61,-22.23],[-65.77,-22.1],[-66.22,-21.8],[-66.37,-22.11],[-66.71,-22.22],[-67.19,-22.82]],[[26.62,48.26],[27.55,48.48],[29.13,47.96],[29.13,47.49],[29.54,47.27],[29.57,46.96],[29.88,46.83],[29.92,46.54],[30.13,46.42],[28.96,46.46],[28.95,46.05],[28.49,45.67],[28.5,45.52],[28.21,45.45]],[[67.76,37.17],[68.07,36.95],[68.91,37.33],[69.3,37.12],[69.49,37.55],[70.19,37.58],[70.21,37.92],[70.88,38.46],[71.26,38.31],[71.28,37.92],[71.58,37.91],[71.43,37.13],[71.67,36.7],[72.66,37.03],[73.38,37.46],[73.72,37.42],[73.65,37.24],[74.35,37.42],[74.89,37.23]],[[66.52,37.35],[67.76,37.17]],[[61.26,35.62],[61.98,35.44],[62.31,35.17],[62.69,35.26],[63.06,35.45],[63.13,35.85],[64.01,36.01],[64.51,36.34],[64.82,37.13],[65.55,37.25],[65.77,37.57],[66.52,37.35]],[[92.57,21.98],[92.25,23.68],[91.93,23.69],[91.62,22.98],[91.44,23.2],[91.32,23.1],[91.16,23.66],[91.37,24.09],[91.88,24.2],[92.1,24.41],[92.23,24.88],[92.47,24.94],[92.05,25.17],[90.44,25.16],[89.83,25.29],[89.82,25.94],[89.67,26.21],[89.55,26.01],[89.37,26.01],[89.02,26.41],[88.83,26.25],[88.42,26.57],[88.44,26.37],[88.08,25.89],[88.95,25.26],[88.46,25.19],[88.02,24.63],[88.72,24.27],[88.57,23.67],[88.72,23.25],[88.93,23.19],[89.05,22.09]],[[2.39,11.9],[2.37,12.22],[2.81,12.38],[3.6,11.7]],[[18.61,3.48],[18.07,2.01],[17.75,-0.55],[16.88,-1.23],[16.22,-2.18],[16.22,-3.03],[15.99,-3.77],[14.71,-4.88],[14.41,-4.83],[14.36,-4.3],[13.72,-4.45],[13.66,-4.72],[13.41,-4.84],[13.07,-4.63]],[[28.98,-30.0],[29.39,-29.27],[28.63,-28.58],[27.74,-28.94],[27.06,-29.63],[27.39,-30.32],[27.75,-30.6],[28.06,-30.63],[28.39,-30.15]],[[29.36,-22.19],[31.29,-22.4]],[[19.98,-24.78],[20.43,-25.15],[20.79,-25.92],[20.63,-26.44],[20.69,-26.82],[21.69,-26.84],[22.6,-26.13],[23.06,-25.31],[23.39,-25.29],[23.89,-25.6],[24.75,-25.82],[25.44,-25.71],[25.91,-24.75],[26.4,-24.61],[26.84,-24.24],[27.09,-23.58],[27.76,-23.2],[28.21,-22.69],[29.36,-22.19]],[[34.96,-11.58],[35.56,-11.6],[35.91,-11.45],[36.31,-11.71],[36.98,-11.57],[37.37,-11.71],[37.72,-11.58],[37.92,-11.29],[38.49,-11.41],[39.32,-11.12],[40.46,-10.46]],[[-84.35,10.98],[-83.92,10.74],[-83.64,10.92]],[[28.15,56.14],[27.58,55.8],[27.05,55.83],[26.59,55.67]],[[28.21,45.45],[28.76,45.23],[29.4,45.42],[29.71,45.26]],[[21.36,44.83],[22.09,44.54],[22.64,44.65],[22.73,44.57],[22.49,44.44],[22.71,44.24]],[[32.11,-26.84],[32.89,-26.85]],[[-122.69,48.99],[-95.16,48.99],[-95.16,49.37],[-94.85,49.3],[-94.62,48.74],[-93.71,48.53],[-93.0,48.61],[-92.41,48.28],[-92.01,48.3],[-91.52,48.06],[-90.92,48.21],[-89.46,48.0],[-88.38,48.3],[-84.88,46.9],[-84.56,46.46],[-84.15,46.54],[-83.98,46.08],[-83.62,46.12],[-83.47,45.99],[-83.59,45.82],[-82.55,45.35],[-82.14,43.57],[-82.55,42.62],[-83.15,42.14],[-83.03,41.83],[-82.69,41.68],[-79.04,42.8],[-78.92,42.91],[-79.17,43.47],[-78.85,43.58],[-76.82,43.63],[-76.15,44.3],[-75.0,44.97],[-71.52,45.01],[-71.33,45.29],[-70.87,45.27],[-70.3,45.91],[-70.01,46.71],[-69.24,47.46],[-68.94,47.21],[-68.24,47.35],[-67.81,47.08],[-67.8,45.73],[-67.43,45.6],[-67.37,45.17],[-67.12,45.17]],[[34.96,-11.58],[34.61,-11.08],[34.52,-10.03],[34.09,-9.54],[33.89,-9.67]],[[107.97,21.51],[107.76,21.66],[107.35,21.61],[106.66,21.98],[106.55,22.5],[106.78,22.78],[105.84,22.92],[105.28,23.35],[104.86,23.14],[104.69,22.82],[104.37,22.7],[104.14,22.8],[103.94,22.54],[103.62,22.78],[103.49,22.59],[103.33,22.77],[102.98,22.45],[102.47,22.75],[102.13,22.38]],[[7.44,43.75],[7.38,43.73]],[[113.55,22.22],[113.48,22.2]],[[114.02,22.51],[114.27,22.54]],[[70.61,39.79],[70.48,39.88],[70.7,39.85]],[[71.22,39.91],[71.01,39.9],[70.98,40.13],[71.23,40.05]],[[145.94,43.1],[145.78,43.48],[145.24,43.78],[145.62,44.29],[145.58,44.79]],[[-1.28,32.09],[-1.07,32.47],[-1.45,32.78],[-1.68,33.32],[-1.8,34.75],[-2.22,35.1]],[[29.0,9.61],[29.47,9.77],[29.61,10.07],[30.0,10.28],[30.76,9.73],[31.22,9.8],[32.42,11.09],[32.34,11.72],[32.07,12.01],[32.74,12.01],[32.72,12.22],[33.2,12.22],[33.13,10.76],[33.91,10.18],[33.87,9.51],[34.08,9.46]],[[24.15,8.67],[24.53,8.89],[25.1,10.31],[25.86,10.41],[25.92,10.17],[26.66,9.48],[27.88,9.6]],[[27.88,9.6],[28.05,9.33],[28.84,9.33],[29.0,9.61]],[[-56.48,1.94],[-56.7,2.04],[-57.2,2.85],[-57.3,3.38],[-57.6,3.37]],[[-54.62,2.33],[-54.2,2.82],[-54.08,3.33]],[[33.89,-9.67],[32.92,-9.41]],[[33.59,46.1],[33.66,46.22],[34.22,46.1],[35.0,45.73]],[[77.05,35.11],[76.77,35.66]],[[77.05,35.11],[77.8,35.5]],[[79.12,33.23],[79.38,33.15],[79.5,32.73],[79.22,32.5]],[[79.22,32.5],[78.92,32.36],[78.7,32.6],[78.41,32.56],[78.49,32.23]],[[78.49,32.23],[78.72,31.88]],[[78.72,31.88],[78.84,31.3]],[[78.84,31.3],[79.11,31.4],[79.37,31.08]],[[79.37,31.08],[79.91,30.9]],[[79.91,30.9],[80.19,30.76],[80.19,30.57]],[[80.19,30.57],[81.01,30.16]],[[90.33,28.12],[90.22,28.28],[89.8,28.24]],[[89.8,28.24],[89.12,27.62]],[[89.12,27.62],[89.02,27.51]],[[89.02,27.51],[88.89,27.32]],[[75.3,32.32],[75.25,32.14],[74.56,31.82],[74.63,31.03],[73.9,30.44],[73.81,30.09],[73.38,29.93],[72.9,29.03],[72.34,28.75],[71.87,27.96],[70.8,27.71],[70.4,28.03],[69.54,27.12],[69.51,26.74],[70.15,26.51],[70.1,25.91],[70.26,25.71],[70.65,25.67],[71.04,24.4],[70.72,24.24],[70.49,24.41],[69.81,24.17],[68.78,24.31],[68.72,23.96],[68.17,23.86]],[[36.69,45.62],[36.51,45.2],[36.61,44.95]],[[-55.81,-31.03],[-56.0,-31.08],[-56.0,-30.85]],[[-56.0,-30.85],[-56.83,-30.11],[-57.21,-30.28],[-57.61,-30.19]],[[-73.48,-49.77],[-73.58,-49.58],[-73.46,-49.31],[-73.14,-49.3]],[[-73.14,-49.3],[-72.29,-48.23],[-72.52,-47.88],[-72.35,-47.49],[-71.9,-47.2],[-71.94,-46.83],[-71.7,-46.65],[-71.88,-46.16],[-71.63,-45.95],[-71.75,-45.58],[-71.35,-45.33],[-71.6,-44.98],[-72.04,-44.9],[-72.06,-44.77],[-71.26,-44.76],[-71.16,-44.56],[-71.21,-44.44],[-71.82,-44.38],[-71.68,-43.93],[-71.9,-43.35],[-71.75,-43.24],[-72.1,-43.07],[-72.14,-42.58],[-72.11,-42.25],[-71.75,-42.05],[-71.94,-40.79],[-71.7,-40.34],[-71.82,-40.18],[-71.66,-40.02],[-71.72,-39.64],[-71.54,-39.6],[-71.4,-38.94],[-70.95,-38.74],[-70.85,-38.54],[-71.17,-37.76],[-71.19,-36.84],[-71.06,-36.52],[-70.4,-36.06],[-70.56,-35.25],[-70.05,-34.3],[-69.85,-34.22],[-69.82,-33.28],[-70.08,-33.2],[-70.02,-32.88],[-70.36,-32.08],[-70.25,-31.96],[-70.59,-31.57],[-70.52,-31.15],[-70.31,-31.02],[-70.15,-30.36],[-69.84,-30.18],[-70.03,-29.32],[-69.83,-29.1],[-69.66,-28.41],[-69.17,-27.92],[-68.85,-27.15],[-68.32,-26.97],[-68.59,-26.47],[-68.41,-26.15],[-68.59,-25.42],[-68.38,-25.09],[-68.56,-24.75],[-68.25,-24.39],[-67.36,-24.03],[-67.01,-23.0],[-67.19,-22.82]],[[75.32,34.58],[74.3,34.77],[73.96,34.65],[73.81,34.42],[73.97,34.24],[73.92,34.04],[74.25,33.99],[73.98,33.72],[74.15,33.51],[73.99,33.22],[74.3,32.99],[74.31,32.81]],[[23.61,51.52],[23.65,52.04],[23.18,52.29],[23.92,52.77],[23.48,53.94]],[[34.08,9.46],[34.34,10.66],[34.57,10.88],[34.77,10.75],[34.93,10.86],[35.11,11.82],[35.67,12.62],[36.13,12.76],[36.52,14.26]],[[2.39,11.9],[1.98,11.42],[1.43,11.45],[0.9,10.99]],[[31.95,-25.96],[31.42,-25.75],[31.21,-25.84],[30.8,-26.41],[30.79,-26.76],[31.06,-27.11],[31.47,-27.3],[31.96,-27.31],[31.99,-26.82],[32.11,-26.84]],[[32.11,-26.84],[31.95,-25.96]],[[76.77,35.66],[76.55,35.89],[76.15,35.83],[75.91,36.05],[75.97,36.38]],[[27.33,5.19],[28.19,4.35],[28.73,4.5],[29.22,4.39],[29.47,4.61],[29.68,4.59],[30.84,3.49]],[[22.86,10.92],[23.65,9.82],[23.47,9.11],[23.54,8.82],[24.15,8.67]],[[46.11,38.88],[46.49,38.91]],[[44.78,39.68],[45.48,39.01],[46.11,38.88]],[[46.49,38.91],[48.0,39.68],[48.32,39.4],[48.1,39.24],[48.29,39.02],[48.0,38.85],[48.59,38.41],[48.87,38.44]],[[81.01,30.16],[80.4,29.73],[80.07,28.83],[81.85,27.87],[82.68,27.67],[82.73,27.52],[83.29,27.37],[84.09,27.49],[84.61,27.3],[84.69,27.04],[85.24,26.75],[85.57,26.84],[85.79,26.6],[88.0,26.38],[88.16,26.72],[87.98,27.13],[88.11,27.87]],[[75.97,36.38],[75.84,36.65],[75.42,36.74],[75.35,36.91],[74.54,37.02]]];

/* --------------------------------------------------------------------------
   4. Utilities
   -------------------------------------------------------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const KST_MINUTE_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const KST_SECOND_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

function toFinite(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function firstFinite(...values) {
  for (const v of values) {
    const n = toFinite(v);
    if (n !== null) return n;
  }
  return null;
}

function cleanStr(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    const low = s.toLowerCase();
    if (low === 'null' || low === 'undefined' || low === 'nan') return null;
    return s;
  }
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
}

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
const escapeAttr = escapeHtml;

function formatNumber(value, digits = 0) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatKstTime(ts, withSeconds = false) {
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return '--:--';
  try { return (withSeconds ? KST_SECOND_FMT : KST_MINUTE_FMT).format(d); } catch (e) { return '--:--'; }
}

function isMobileView() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 860px)').matches;
}
function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const vals = [lat1, lon1, lat2, lon2].map(toFinite);
  if (vals.some((v) => v === null)) return null;
  const [a1, o1, a2, o2] = vals;
  const R = 6371.0088;
  const p1 = a1 * Math.PI / 180;
  const p2 = a2 * Math.PI / 180;
  const dp = (a2 - a1) * Math.PI / 180;
  const dl = (o2 - o1) * Math.PI / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingDeg(lat1, lon1, lat2, lon2) {
  const vals = [lat1, lon1, lat2, lon2].map(toFinite);
  if (vals.some((v) => v === null)) return null;
  const [a1, o1, a2, o2] = vals;
  const p1 = a1 * Math.PI / 180;
  const p2 = a2 * Math.PI / 180;
  const dl = (o2 - o1) * Math.PI / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return 0;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

/* 경도 정규화(-180~180)와 최단 경도차(−180~180) — 전 세계 이동·날짜변경선 랩 대응 */
function normalizeLon(lon) {
  const n = toFinite(lon);
  if (n === null) return 0;
  return ((n + 180) % 360 + 360) % 360 - 180;
}
function wrapLonDelta(fromLon, toLon) {
  const a = toFinite(fromLon);
  const b = toFinite(toLon);
  if (a === null || b === null) return 0;
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}
function destinationPoint(lat, lon, bearing, distanceKm) {
  const vals = [lat, lon, bearing, distanceKm].map(toFinite);
  if (vals.some((v) => v === null)) return { lat: null, lon: null };
  const [a1, o1, br, d] = vals;
  const R = 6371.0088;
  const ad = d / R;
  const p1 = a1 * Math.PI / 180;
  const l1 = o1 * Math.PI / 180;
  const b = br * Math.PI / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(ad) + Math.cos(p1) * Math.sin(ad) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(ad) * Math.cos(p1), Math.cos(ad) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 * 180 / Math.PI, lon: ((l2 * 180 / Math.PI + 540) % 360) - 180 };
}

function lonToWorldX(lon, zoom) { return (lon + 180) / 360 * 256 * Math.pow(2, zoom); }
function latToWorldY(lat, zoom) {
  const s = Math.sin(clamp(lat, -85.0511, 85.0511) * Math.PI / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * Math.pow(2, zoom);
}
function worldXToLon(x, zoom) { return x / (256 * Math.pow(2, zoom)) * 360 - 180; }
function worldYToLat(y, zoom) {
  const n = Math.PI - 2 * Math.PI * y / (256 * Math.pow(2, zoom));
  return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}
function camProject(lat, lon, cam) {
  /* 전 세계 뷰에서는 중심 경도 기준 가장 가까운 세계 사본에 투영 */
  const worldW = 256 * Math.pow(2, cam.zoom);
  const x = cam.W / 2 + (wrapLonDelta(cam.centerLon, lon) / 360) * worldW;
  return { x, y: latToWorldY(lat, cam.zoom) - cam.cy + cam.H / 2 };
}
function getCamState() {
  const c = MapEngine.getCenter();
  const z = MapEngine.getZoom();
  const W = window.innerWidth;
  const H = window.innerHeight;
  return { zoom: z, centerLat: c.lat, centerLon: c.lon, W, H, cx: lonToWorldX(c.lon, z), cy: latToWorldY(c.lat, z) };
}

/* 월드 메르카토르 정규화 좌표(0~1) — 캔버스가 12,000대를 매 프레임 싼 값으로 투영하기 위해
   위도·경도가 바뀔 때만 한 번 계산해 둡니다. */
function mercYNorm(lat) {
  const s = Math.sin(clamp(lat, -85.0511, 85.0511) * Math.PI / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}
function setAircraftMerc(ac) {
  ac._mx = (ac.lon + 180) / 360;
  ac._my = mercYNorm(ac.lat);
}

/* --------------------------------------------------------------------------
   5. Demo route & altitude math
   -------------------------------------------------------------------------- */
function prepareRoute(waypoints) {
  const pts = waypoints.map(([lat, lon]) => ({ lat, lon }));
  const segs = [];
  let totalKm = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = haversineKm(pts[i].lat, pts[i].lon, pts[i + 1].lat, pts[i + 1].lon) || 0;
    segs.push(d);
    totalKm += d;
  }
  return { pts, segs, totalKm: totalKm || 1 };
}

const DEMO_ROUTE_PREP = {};
for (const key of Object.keys(DEMO_ROUTES)) DEMO_ROUTE_PREP[key] = prepareRoute(DEMO_ROUTES[key]);

function positionOnRoute(route, p) {
  const progress = clamp(p, 0, 1);
  const dist = progress * route.totalKm;
  let remain = dist;
  for (let i = 0; i < route.segs.length; i++) {
    const seg = route.segs[i];
    if (remain <= seg || i === route.segs.length - 1) {
      const t = seg > 0.0001 ? clamp(remain / seg, 0, 1) : 0;
      const a = route.pts[i];
      const b = route.pts[i + 1];
      return { lat: lerp(a.lat, b.lat, t), lon: lerp(a.lon, b.lon, t) };
    }
    remain -= seg;
  }
  const last = route.pts[route.pts.length - 1];
  return { lat: last.lat, lon: last.lon };
}

function headingOnRoute(route, p) {
  const cur = positionOnRoute(route, p);
  const look = 0.6 / route.totalKm;
  if (p >= 0.9995) {
    const prev = positionOnRoute(route, Math.max(0, p - Math.max(0.002, look)));
    return bearingDeg(prev.lat, prev.lon, cur.lat, cur.lon) ?? 0;
  }
  const ahead = positionOnRoute(route, Math.min(1, p + Math.max(0.002, look)));
  return bearingDeg(cur.lat, cur.lon, ahead.lat, ahead.lon) ?? 0;
}

function demoAlt(progress, cruiseAlt) {
  const floor = 1800;
  const climbEnd = 0.22;
  const descentStart = 0.76;
  const cruise = Number.isFinite(cruiseAlt) ? cruiseAlt : 35000;
  if (progress < climbEnd) {
    const t = clamp(progress / climbEnd, 0, 1);
    return floor + (cruise - floor) * (t * t * (3 - 2 * t));
  }
  if (progress > descentStart) {
    const t = clamp((progress - descentStart) / (1 - descentStart), 0, 1);
    return cruise - (cruise - floor) * (t * t * (3 - 2 * t));
  }
  return cruise;
}

function demoVerticalFpm(progress, route, speedKt, cruiseAlt) {
  if (!route || progress >= 0.9995) return 0;
  const p2 = Math.min(1, progress + 0.001);
  const dAlt = demoAlt(p2, cruiseAlt) - demoAlt(progress, cruiseAlt);
  const km = (p2 - progress) * route.totalKm;
  const speedKmh = Math.max(80, (speedKt || 400) * 1.852);
  const deltaMin = km / speedKmh * 60;
  if (!Number.isFinite(deltaMin) || deltaMin <= 0) return 0;
  const fpm = dAlt / deltaMin;
  if (!Number.isFinite(fpm)) return 0;
  if (Math.abs(fpm) < 18) return 0;
  return clamp(fpm, -3400, 3400);
}

/* --------------------------------------------------------------------------
   6. Aircraft helpers / colors / normalization
   -------------------------------------------------------------------------- */
function altitudeBandId(ac) {
  if (!ac) return null;
  if (ac.onGround) return 'low';
  if (ac.altFt === null || ac.altFt === undefined || !Number.isFinite(ac.altFt)) return null;
  if (ac.altFt < 10000) return 'low';
  if (ac.altFt < 25000) return 'mid';
  return 'cruise';
}

function altitudeBandColor(altFt) {
  const n = toFinite(altFt);
  if (n === null) return UNKNOWN_COLOR;
  if (n < 10000) return ALT_BANDS.low.color;
  if (n < 25000) return ALT_BANDS.mid.color;
  return ALT_BANDS.cruise.color;
}

function getAircraftColor(ac) {
  if (!ac) return UNKNOWN_COLOR;
  if (ac.emergency) return EMERGENCY_COLOR;
  if (ac.onGround) return ALT_BANDS.low.color;
  if (ac.altFt === null || ac.altFt === undefined || !Number.isFinite(ac.altFt)) return UNKNOWN_COLOR;
  return altitudeBandColor(ac.altFt);
}

function matchesQuickFilter(ac) {
  if (!ac) return false;
  if (state.emergencyOnly && !ac.emergency) return false;
  if (state.airlineFilter && (ac.airlineCode || extractAirlineCode(ac.callsign)) !== state.airlineFilter) return false;
  if (state.countryFilter && (ac.country || '') !== state.countryFilter) return false;
  return true;
}

function matchesFilter(ac) {
  if (!ac) return false;
  if (!matchesQuickFilter(ac)) return false;
  if (state.filter === 'all') return true;
  const band = altitudeBandId(ac);
  return band === state.filter;
}

function resetAllFilters() {
  state.filter = 'all';
  state.emergencyOnly = false;
  state.airlineFilter = null;
  state.countryFilter = null;
}

function clearFiltersForAircraft(ac) {
  if (!ac || matchesFilter(ac)) return false;
  resetAllFilters();
  updateCounts();
  updateQuickFilterUi();
  return true;
}

function extractAirlineCode(callsign) {
  if (!callsign || callsign === '미확인') return null;
  const m = /^([A-Z]{3})/.exec(String(callsign).toUpperCase());
  return m ? m[1] : null;
}

function getAirlineInfo(callsign) {
  const code = extractAirlineCode(callsign);
  if (code && AIRLINES[code]) return { code, known: true, ...AIRLINES[code] };
  if (code) return { code, known: false, ko: '미확인 항공사', en: `Unknown operator (${code})`, color: '#94A3B8' };
  return { code: null, known: false, ko: '미확인', en: '항공사 정보 없음', color: '#94A3B8' };
}

function getAircraftKind(ac) {
  const t = (ac && ac.type ? String(ac.type) : '').toUpperCase();
  if (/^(B74|B77|B78|A33|A34|A35|A38|A388|B763|B764|B772|B773|B77W|B788|B789|B78X|A332|A333|A359|A35K)/.test(t)) return 'heavy';
  if (/^(AT[4-7]|DH8|DHC|B190|BE20|C208|PC12|TBM|SW4|SF34|SAAB)/.test(t)) return 'prop';
  if (/^(C1[5-9]|C2[0-9]|PA[23]|SR2|DA4|DA2|BE3|BE4|M20|P28|ULAC|GYRO)/.test(t)) return 'light';
  return 'jet';
}

function getAircraftTypeLabel(ac) {
  if (!ac) return '미확인';
  const type = cleanStr(ac.type);
  const name = cleanStr(ac.typeName);
  if (name && type && name.toLowerCase() !== type.toLowerCase()) return `${name} · ${type}`;
  if (name) return name;
  if (type) return type;
  return '미확인';
}

function getSquawkNormalized(ac) {
  const raw = cleanStr(ac && ac.squawk);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits || digits.length > 4) return null;
  return digits.padStart(4, '0');
}

function getAltLabel(ac) {
  if (!ac) return '미확인';
  if (ac.onGround) return '지상';
  const alt = toFinite(ac.altFt);
  if (alt === null) return '미확인';
  if (alt >= 10000) return `${(alt / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (alt >= 1000) return `${(alt / 1000).toFixed(1)}k`;
  return `${Math.round(alt)}`;
}

const CARDINALS = [
  { en: 'N', ko: '북향', center: 0 }, { en: 'NE', ko: '북동향', center: 45 },
  { en: 'E', ko: '동향', center: 90 }, { en: 'SE', ko: '남동향', center: 135 },
  { en: 'S', ko: '남향', center: 180 }, { en: 'SW', ko: '서남향', center: 225 },
  { en: 'W', ko: '서향', center: 270 }, { en: 'NW', ko: '북서향', center: 315 },
];
function headingSubLabel(deg) {
  const n = toFinite(deg);
  if (n === null) return '방위 미확인';
  const c = CARDINALS[Math.round((((n % 360) + 360) % 360) / 45) % 8];
  return `${c.en} · ${c.ko}`;
}

function formatSpeedParts(speedKt, unit) {
  const kt = toFinite(speedKt);
  const unitLabel = unit === 'kmh' ? 'km/h' : 'kt';
  if (kt === null) return { main: '—', unit: unitLabel, sub: '미확인', unknown: true };
  const kmh = kt * 1.852;
  if (unit === 'kmh') return { main: formatNumber(kmh), unit: 'km/h', sub: `${formatNumber(kt)} kt`, unknown: false };
  return { main: formatNumber(kt), unit: 'kt', sub: `${formatNumber(kmh)} km/h`, unknown: false };
}

function getFlightStatus(ac) {
  if (!ac) return { label: '정보 없음', cls: 'is-cruise' };
  if (ac.emergency) return { label: '비상', cls: 'is-emergency' };
  if (ac.onGround) return { label: '지상', cls: 'is-ground' };
  const v = toFinite(ac.verticalFpm);
  if (v !== null) {
    if (v > 250) return { label: '상승 중', cls: 'is-climb' };
    if (v < -250) return { label: '강하 중', cls: 'is-descend' };
  }
  const band = altitudeBandId(ac);
  if (band === 'cruise') return { label: '순항', cls: 'is-cruise' };
  if (band === 'mid') return { label: '중고도', cls: 'is-descend' };
  if (band === 'low') return { label: '저고도', cls: 'is-ground' };
  return { label: '정보 없음', cls: 'is-cruise' };
}

function normalizeServerAircraft(raw, idx, sourceFallback) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = toFinite(raw.lat ?? raw.latitude);
  const lon = toFinite(raw.lon ?? raw.longitude);
  if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

  const altBaroRaw = raw.alt_baro ?? raw.altBaro;
  const onGround = raw.on_ground === true || raw.onGround === true || raw.grounded === true ||
    (typeof altBaroRaw === 'string' && altBaroRaw.trim().toLowerCase() === 'ground') ||
    (typeof raw.alt_ft === 'string' && raw.alt_ft.trim().toLowerCase() === 'ground');

  let altFt = null;
  if (onGround) {
    altFt = 0;
  } else {
    altFt = firstFinite(raw.alt_ft, raw.altFt, raw.altitude_ft, altBaroRaw, raw.alt_geom, raw.altGeom);
    if (altFt === null) {
      const meters = firstFinite(raw.baro_altitude, raw.geo_altitude, raw.altitude_m);
      if (meters !== null) altFt = meters * 3.28084;
    }
  }

  let speedKt = firstFinite(raw.speed_kt, raw.speedKt, raw.gs, raw.tas, raw.ias);
  if (speedKt === null) {
    const ms = firstFinite(raw.velocity, raw.speed_ms);
    if (ms !== null) speedKt = ms * 1.943844;
  }

  let heading = firstFinite(raw.heading, raw.track, raw.true_track, raw.mag_heading);
  if (heading !== null) heading = ((heading % 360) + 360) % 360;

  let verticalFpm = firstFinite(raw.vertical_fpm, raw.verticalFpm, raw.baro_rate, raw.geom_rate);
  if (verticalFpm === null) {
    const vms = firstFinite(raw.vertical_rate, raw.vertical_rate_ms);
    if (vms !== null) verticalFpm = vms * 196.8504;
  }

  const rawCallsign = cleanStr(raw.callsign ?? raw.flight ?? raw.callsign_clean);
  const callsign = rawCallsign ? rawCallsign.replace(/\s+/g, '').toUpperCase() : '미확인';
  const hexRaw = cleanStr(raw.hex ?? raw.icao24);
  const hex = hexRaw ? hexRaw.toLowerCase() : null;

  const sqRaw = cleanStr(raw.squawk ?? raw.squawk_code);
  let squawk = null;
  if (sqRaw) {
    const digits = sqRaw.replace(/\D/g, '');
    if (digits && digits.length <= 4) squawk = digits.padStart(4, '0');
  }

  let emergency = raw.emergency === true || raw.emergency === 1 || EMERGENCY_SQUAWKS.includes(squawk || '');
  if (!emergency && typeof raw.emergency === 'string') {
    const e = raw.emergency.trim().toLowerCase();
    if (e && !['none', 'false', '0', 'no'].includes(e)) emergency = true;
  }

  const typeCode = cleanStr(raw.type ?? raw.icao_type ?? raw.icaoType ?? raw.t ?? raw.aircraft_type);
  let typeName = cleanStr(raw.desc ?? raw.description ?? raw.type_desc ?? raw.typeName ?? raw.aircraft_desc);
  if (!typeName && typeCode) typeName = AIRCRAFT_TYPES[typeCode] || null;
  const reg = cleanStr(raw.reg ?? raw.r ?? raw.registration ?? raw.tail_number);

  const baseId = cleanStr(raw.id) || hex;
  const id = baseId || `${callsign === '미확인' ? 'UNK' : callsign}-${idx}-${lat.toFixed(2)}-${lon.toFixed(2)}`;

  return {
    id,
    hex,
    callsign,
    airlineCode: extractAirlineCode(callsign),
    type: typeCode,
    typeName,
    reg,
    lat,
    lon,
    altFt,
    speedKt,
    heading,
    verticalFpm,
    squawk,
    emergency: Boolean(emergency),
    onGround: Boolean(onGround),
    source: cleanStr(raw.source) || sourceFallback || 'live',
    isDemo: false,
    history: [],
  };
}

function createDemoAircraft() {
  const list = [];
  DEMO_SPECS.concat(DEMO_EXTENDED_SPECS, DEMO_BULK_SPECS).forEach((spec, idx) => {
    const [callsign, routeKey, progress0, cruiseAlt, speedKt, typeCode, reg, squawk] = spec;
    const route = DEMO_ROUTE_PREP[routeKey];
    if (!route) return;
    const progress = ((Number(progress0) % 1) + 1) % 1;
    const pos = positionOnRoute(route, progress);
    const heading = headingOnRoute(route, progress);
    const altFt = demoAlt(progress, cruiseAlt);
    const verticalFpm = demoVerticalFpm(progress, route, speedKt, cruiseAlt);
    const emergency = EMERGENCY_SQUAWKS.includes(String(squawk));
    const _demoAc = {
      id: `demo-${callsign}`,
      hex: null,
      callsign,
      airlineCode: extractAirlineCode(callsign),
      type: typeCode,
      typeName: AIRCRAFT_TYPES[typeCode] || null,
      reg,
      lat: pos.lat,
      lon: normalizeLon(pos.lon),
      altFt,
      speedKt,
      heading,
      verticalFpm,
      squawk,
      emergency,
      onGround: false,
      source: 'demo',
      isDemo: true,
      // demo simulation internals
      routeKey,
      progress,
      cruiseAlt,
      demoIndex: idx,
      history: [],
    };
    setAircraftMerc(_demoAc);
    list.push(_demoAc);
  });
  return list;
}

/* --------------------------------------------------------------------------
   7. Application state & settings
   -------------------------------------------------------------------------- */
function loadSettings() {
  const out = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        if (typeof s.workerUrl === 'string') out.workerUrl = s.workerUrl.trim().replace(/\/+$/, '');
        if (s.unit === 'kmh' || s.unit === 'kt') out.unit = s.unit;
        const r = Number(s.refreshSec);
        if ([10, 15, 30, 60, 120].includes(r)) out.refreshSec = r;
        if (s.liveMode === 'global' || s.liveMode === 'region') out.liveMode = s.liveMode;
        if (typeof s.sweep === 'boolean') out.sweep = s.sweep;
        if (typeof s.rings === 'boolean') out.rings = s.rings;
        if (typeof s.airspace === 'boolean') out.airspace = s.airspace;
        if (typeof s.tileUrl === 'string') out.tileUrl = s.tileUrl.trim();
      }
    }
  } catch (e) { /* localStorage may be unavailable */ }
  return out;
}

let settings = loadSettings();

const state = {
  mode: 'demo', // demo | live | sync
  source: 'demo',
  aircraft: [],
  markers: new Map(),
  filter: 'all',
  emergencyOnly: false,
  airlineFilter: null,
  countryFilter: null,
  quickOpen: false,
  airportBoardCode: null,
  selectedId: null,
  tracking: false,
  cardOpen: false,
  cardCollapsed: false,
  pickupOpen: false,
  pickupAirport: null,
  pickupBuffer: 45,
  pickupDrive: 30,
  searchResults: [],
  searchIndex: -1,
  activePreset: 'all',
  lastUpdated: Date.now(),
  lastFrame: performance.now(),
  lastCardUpdate: 0,
  lastLabelUpdate: 0,
  lastTrailUpdate: 0,
  lastProfileUpdate: 0,
  lastDeclutter: 0,
  lastTrackMove: 0,
  lastHudSecond: 0,
  lastHudText: '',
  pollTimer: null,
  fetchAbort: null,
  fetching: false,
  connectSeq: 0,
  liveReqSeq: 0,
  liveCenter: null,
  liveViewTimer: null,
  lastLiveFetchAt: 0,
  toastTimer: null,
  mapReady: false,
  booted: false,
  tileFallback: false,
  tileMode: 'vector',
  tileProvider: 'builtin',
  tileFallbackReason: '',
  lastLabelOverlaySync: 0,
  uiBoxesCache: null,
  lastFocusBeforeModal: null,
  pickupOptionsKey: '',
  lastTrailPoints: [],
  pickupUpdateAt: 0,
  /* ---- v2.0: 전 세계 실시간·캔버스 ---- */
  hoverId: null,
  liveMeta: { source: '', cached: null, stale: false, count: 0, ts: 0, mode: 'global' },
  nextPollAt: 0,
  backoffUntil: 0,
  backoffReason: '',
  backoffStep: 0,
  lastStatusUpdate: 0,
  perf: {
    snapshotApplyMs: 0,
    snapshotAt: 0,
    firstFrameAfterSnapshotMs: null,
    lastDrawMs: 0,
    lastDrawVisible: 0,
    lastDrawMode: 'idle',
    lastDrawZoom: 0,
    lastDrawLabels: 0,
    lastDrawMatched: 0,
    maxDrawMs: 0,
    corridorsDrawn: 0,
    halosDrawn: 0,
    contrailsDrawn: 0,
  },
};

const els = {};

function cacheDom() {
  const ids = [
    'modeBadge', 'modeLabel', 'lastUpdated', 'searchInput', 'searchClear', 'searchResults',
    'countNum', 'countLabel', 'sweepToggle', 'settingsBtn', 'brandHome', 'zoomInBtn', 'zoomOutBtn',
    'recenterBtn', 'flightCard', 'sheetHandle', 'cardCallsign', 'cardStatus', 'cardAirline',
    'cardAirlineDot', 'cardType', 'cardReg', 'cardHex', 'cardScroll', 'closeCard', 'gAltMain',
    'gAltUnit', 'gAltSub', 'gSpdMain', 'gSpdUnit', 'gSpdSub', 'gHdgMain', 'gHdgUnit', 'gHdgSub',
    'gVsMain', 'gVsBadge', 'gVsSub', 'cardSquawk', 'squawkState', 'compassNeedle', 'compassVal',
    'profileSvg', 'profileMin', 'profileMax', 'trackBtn', 'trackBtnLabel', 'pickupBtn', 'pickupPanel',
    'pickupAirport', 'pickupDrive', 'pickupDist', 'pickupEta', 'pickupTime', 'pickupNote',
    'pickupBufferGroup', 'settingsModal', 'settingsDialog', 'closeSettings', 'workerUrlInput',
    'clearWorker', 'workerError', 'unitGroup', 'refreshSelect', 'resetSettings', 'saveSettings',
    'modalLiveState', 'toast', 'radarSweep', 'backupMap', 'map', 'mapFx', 'fallbackOverlay',
    'fallbackAirports', 'fallbackMarkers', 'mapCredit', 'ringsToggle', 'airspaceToggle', 'modalBody',
    'aircraftCanvas', 'liveModeGroup', 'liveStatusBox', 'liveStatState', 'liveStatSource', 'liveStatCache',
    'liveStatCount', 'liveStatCountdown', 'liveStatUpdated', 'mapLabelOverlay',
    'emergencyFilterBtn', 'emergencyCount', 'quickFilterBtn', 'quickFilterBadge', 'quickFilterPopover',
    'closeQuickFilter', 'airlineFilterSelect', 'countryFilterSelect', 'airlineQuickPicks', 'countryQuickPicks',
    'quickFilterSummary', 'clearQuickFilters', 'airportBoard', 'closeAirportBoard', 'airportBoardCode',
    'airportBoardName', 'airportTotal', 'airportLow', 'airportOver', 'airportBoardList',
    'tileUrlInput', 'clearTileUrl', 'tileError',
  ];
  ids.forEach((id) => { els[id] = document.getElementById(id); });
  els.presetBtns = $$('.preset-btn');
  els.filterBtns = $$('.filter-chip[data-filter]');
  els.unitBtns = els.unitGroup ? $$('button', els.unitGroup) : [];
  els.bufferBtns = els.pickupBufferGroup ? $$('button', els.pickupBufferGroup) : [];
  els.liveModeBtns = els.liveModeGroup ? $$('button', els.liveModeGroup) : [];
}

function safeStorageSet(payload) {
  try { localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(payload)); } catch (e) { /* ignore */ }
}
function saveSettingsQuiet() {
  safeStorageSet({
    workerUrl: settings.workerUrl,
    unit: settings.unit,
    refreshSec: settings.refreshSec,
    liveMode: settings.liveMode,
    sweep: settings.sweep,
    rings: settings.rings,
    airspace: settings.airspace,
    tileUrl: settings.tileUrl || '',
  });
}

/* --------------------------------------------------------------------------
   8. MapEngine — Leaflet + 자체 벡터 폴백 통합 레이어
   -------------------------------------------------------------------------- */
const MapEngine = {
  mode: 'none',
  map: null,
  layers: null,
  _moveCbs: [],
  _dragCbs: [],
  _clickCbs: [],
  _fb: null,
  _sweepEl: null,
  _fallbackOverlayScheduled: false,

  init() {
    this._sweepEl = document.getElementById('radarSweep');
    if (window.L && typeof window.L.map === 'function') {
      this._initLeaflet();
    } else {
      this._initFallback();
    }
    this.onMove(() => {
      scheduleBackupSync();
      this.updateRadarFx();
      scheduleOverlayUpdate();
    });
    this.updateRadarFx();
    scheduleBackupSync();
  },

  _initLeaflet() {
    this.mode = 'leaflet';
    document.body.classList.add('has-leaflet', 'mode-leaflet');
    document.body.classList.remove('mode-fallback');
    const map = L.map('map', {
      zoomControl: false,
      attributionControl: false,
      minZoom: CONFIG.MIN_ZOOM,
      maxZoom: CONFIG.MAX_ZOOM,
      zoomSnap: 0.05,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 125,
      /* 전 세계 지도 이동 — 한반도 bounds 제한을 해제하고 날짜변경선 통과 시 세계 사본으로 점프 */
      worldCopyJump: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      preferCanvas: false,
    });
    map.setView(CONFIG.DEFAULT_CENTER, getPresetZoom('all'), { animate: false });
    this.map = map;

    this.layers = {
      tiles: null,
      airspace: L.layerGroup().addTo(map),
      rings: L.layerGroup().addTo(map),
      airports: L.layerGroup().addTo(map),
      trail: L.layerGroup().addTo(map),
    };

    /* CartoDB Dark Matter가 현재도 무료 타일을 제공하는지 1장으로 먼저 검사합니다.
       (2026-12 기준 Carto가 API KEY REQUIRED 안내 타일을 반환하므로, 그 경우 타일 레이어를
        아예 붙이지 않고 내장 벡터 지도를 기본 베이스로 사용합니다.) */
    this._setupBaseTiles(map);

    this._buildLeafletStaticLayers();
    this.setRingsVisible(settings.rings);
    this.setAirspaceVisible(settings.airspace);

    const overlayPane = map.getPane('overlayPane');
    if (overlayPane && this._sweepEl) {
      overlayPane.appendChild(this._sweepEl);
      this._sweepEl.classList.add('leaflet-sweep');
    }

    map.on('move zoom viewreset resize moveend zoomend', () => this._emitMove());
    map.on('moveend zoomend viewreset resize', () => this._applyLayerZoomVisibility());
    map.on('dragstart', () => this._emitDrag());
    map.on('zoomstart', () => document.body.classList.add('zooming'));
    map.on('zoomend', () => {
      document.body.classList.remove('zooming');
      this.updateRadarFx();
      scheduleOverlayUpdate();
    });
    map.on('click', (e) => {
      const oe = e.originalEvent;
      /* v2.0: 캔버스 기체 히트 테스트 — 16px 이내의 가장 가까운 기체를 선택합니다. */
      if (oe && Number.isFinite(oe.clientX) && Number.isFinite(oe.clientY)) {
        const hit = AircraftCanvas.hitTest(oe.clientX, oe.clientY, CONFIG.HIT_RADIUS_PX);
        if (hit) {
          selectAircraft(hit.id, { focus: false, source: 'map' });
          return;
        }
      }
      this._emitClick(e.latlng);
    });
  },

  /* v2.2: 내장 Natural Earth 벡터 지도를 즉시 기본 베이스로 사용합니다.
     외부 타일은 기본으로 요청하지 않습니다(0 requests, 0 HTTP 401).
     사용자가 설정에서 직접 넣은 타일 URL 템플릿이 있을 때만 외부 타일을 시도합니다. */
  _setupBaseTiles(map) {
    state.tileMode = 'vector';
    state.tileProvider = 'builtin';
    state.tileFallback = true;
    state.tileFallbackReason = 'builtin_default';
    document.body.classList.add('tile-fallback');
    updateMapCredit('vector');
    if (settings.tileUrl) this.applyCustomTiles(settings.tileUrl);
  },

  /* 사용자가 명시적으로 입력한 타일 URL 템플릿({z}/{x}/{y})만 적용 */
  applyCustomTiles(url) {
    if (this.mode !== 'leaflet' || !this.map || !this.layers || !window.L) return false;
    const prev = this.layers.tiles;
    if (prev) {
      try { this.map.removeLayer(prev); } catch (e) { /* ignore */ }
      this.layers.tiles = null;
    }
    const tmpl = String(url || '').trim();
    if (!tmpl) {
      state.tileMode = 'vector';
      state.tileProvider = 'builtin';
      state.tileFallback = true;
      state.tileFallbackReason = 'custom_cleared';
      document.body.classList.add('tile-fallback');
      updateMapCredit('vector');
      return true;
    }
    let tiles;
    try {
      tiles = L.tileLayer(tmpl, { maxZoom: 19, minZoom: 0, opacity: 1, className: 'cockpit-tile-layer', keepBuffer: 2 });
    } catch (e) {
      return false;
    }
    let tileErrorCount = 0;
    tiles.on('tileerror', () => {
      tileErrorCount++;
      if (tileErrorCount >= 6 && this.layers && this.layers.tiles === tiles) {
        try { this.map.removeLayer(tiles); } catch (e) { /* ignore */ }
        this.layers.tiles = null;
        state.tileMode = 'vector';
        state.tileProvider = 'builtin';
        state.tileFallback = true;
        state.tileFallbackReason = 'tile_errors';
        document.body.classList.add('tile-fallback');
        updateMapCredit('vector');
        showToast('외부 타일 연결 실패 — 내장 벡터 지도로 표시합니다', 'amber');
      }
    });
    tiles.addTo(this.map);
    this.layers.tiles = tiles;
    state.tileMode = 'tiles_custom';
    state.tileProvider = 'custom';
    state.tileFallback = false;
    document.body.classList.remove('tile-fallback');
    updateMapCredit('tiles_custom');
    return true;
  },

  _tagIcon(html, cls) {
    return L.divIcon({ className: cls || 'ring-tag-wrap', html, iconSize: [0, 0], iconAnchor: [0, 0] });
  },

  /* v2.2: Leaflet 레이어에는 도형(공역 폴리곤·TMA·항로 점선·동심원 원)만 둡니다.
     모든 텍스트 라벨(공항 배지·동심원/RDR/FIR·지명·도시·눈금)은 #mapLabelOverlay SVG 하나에서
     AABB 충돌 검사를 거쳐 배치합니다. (Leaflet 모드와 자체 엔진 모드가 동일한 레이아웃을 공유) */
  _buildLeafletStaticLayers() {
    const air = this.layers.airspace;
    air.clearLayers();

    L.polygon(AIRSPACE_FIR, {
      color: '#38BDF8', weight: 1, opacity: 0.2, dashArray: '2 8',
      fillColor: '#0EA5E9', fillOpacity: 0.022, interactive: false,
    }).addTo(air);

    TMA_CIRCLES.forEach((t) => {
      L.circle([t.lat, t.lon], {
        radius: t.rKm * 1000, color: '#60A5FA', weight: 1, opacity: 0.15,
        dashArray: '2 7', fillColor: '#38BDF8', fillOpacity: 0.022, interactive: false,
      }).addTo(air);
    });

    ['ICN_CJU', 'GMP_CJU', 'ICN_PUS', 'KUV_CJU', 'CJU_PUS', 'ICN_NRT', 'ICN_KIX', 'GMP_KIX', 'PUS_KIX', 'ICN_PVG', 'GMP_PVG'].forEach((key) => {
      const pts = DEMO_ROUTES[key];
      if (!pts) return;
      L.polyline(pts, { color: '#7DD3FC', weight: 0.9, opacity: 0.1, dashArray: '2 9', interactive: false }).addTo(air);
    });

    const rings = this.layers.rings;
    rings.clearLayers();
    [50, 100, 150].forEach((nm) => {
      const rM = nm * 1852;
      L.circle([KUV_ORIGIN.lat, KUV_ORIGIN.lon], {
        radius: rM, color: '#38BDF8', weight: 1, opacity: 0.27, dashArray: '2 8',
        fill: false, interactive: false, className: 'range-ring',
      }).addTo(rings);
    });

    this._applyLayerZoomVisibility();
  },

  /* v2.2: 줌 5.2 미만(세계·대륙 뷰)에서는 한반도 전용 FIR·TMA·항로·동심원 레이어를 자동으로 숨깁니다.
     공항 배지·지명·도시 라벨은 라벨 오버레이가 같은 기준(CONFIG.DETAIL_ZOOM)으로 자동 숨김/복원합니다. */
  _applyLayerZoomVisibility() {
    const detail = this.getZoom() >= CONFIG.DETAIL_ZOOM;
    if (this.mode === 'leaflet' && this.layers && this.map) {
      const showRings = Boolean(settings.rings) && detail;
      const showAir = Boolean(settings.airspace) && detail;
      const rings = this.layers.rings;
      const air = this.layers.airspace;
      if (showRings) { if (!this.map.hasLayer(rings)) rings.addTo(this.map); }
      else if (this.map.hasLayer(rings)) this.map.removeLayer(rings);
      if (showAir) { if (!this.map.hasLayer(air)) air.addTo(this.map); }
      else if (this.map.hasLayer(air)) this.map.removeLayer(air);
    }
    this.updateRadarFx();
    scheduleLabelOverlaySync();
  },

  _initFallback() {
    this.mode = 'fallback';
    state.tileMode = 'vector';
    state.tileFallback = true;
    document.body.classList.add('mode-fallback', 'tile-fallback');
    document.body.classList.remove('has-leaflet', 'mode-leaflet', 'zooming');
    updateMapCredit('vector');
    const mapEl = document.getElementById('map');
    mapEl.classList.add('fallback-mode');
    mapEl.innerHTML = '';
    this._fb = {
      centerLat: CONFIG.DEFAULT_CENTER[0],
      centerLon: CONFIG.DEFAULT_CENTER[1],
      zoom: getPresetZoom('all'),
      pointers: new Map(),
      drag: null,
      pinch: null,
      animId: null,
    };
    this._bindFallbackControls();
    this.renderFallbackOverlay();
    scheduleLabelOverlaySync();
  },

  _bindFallbackControls() {
    const mapEl = document.getElementById('map');
    if (!mapEl || !this._fb) return;
    const fb = this._fb;
    const getPoint = (e) => {
      const rect = mapEl.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const pointerList = () => Array.from(fb.pointers.values());

    mapEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.airport-tag')) return;
      if (fb.animId) { cancelAnimationFrame(fb.animId); fb.animId = null; }
      try { mapEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const pt = getPoint(e);
      fb.pointers.set(e.pointerId, { x: pt.x, y: pt.y });
      if (fb.pointers.size === 1) {
        fb.drag = { id: e.pointerId, startX: pt.x, startY: pt.y, lastX: pt.x, lastY: pt.y, moved: false, t0: performance.now() };
        fb.dragging = false;
      } else if (fb.pointers.size === 2) {
        const pts = pointerList();
        fb.pinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          zoom: fb.zoom,
        };
        fb.drag = null;
      }
    });

    mapEl.addEventListener('pointermove', (e) => {
      if (!fb.pointers.has(e.pointerId)) return;
      const pt = getPoint(e);
      fb.pointers.set(e.pointerId, { x: pt.x, y: pt.y });
      if (fb.pointers.size === 2 && fb.pinch) {
        const pts = pointerList();
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        const nextZoom = clamp(fb.pinch.zoom + Math.log2(dist / fb.pinch.dist), CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
        this._fbZoomAround(nextZoom, mx, my);
        this._emitDrag();
        return;
      }
      const drag = fb.drag;
      if (!drag || drag.id !== e.pointerId) return;
      const dx = pt.x - drag.lastX;
      const dy = pt.y - drag.lastY;
      drag.lastX = pt.x;
      drag.lastY = pt.y;
      if (!drag.moved && Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 4) {
        drag.moved = true;
        fb.dragging = true;
        mapEl.classList.add('dragging');
        this._emitDrag();
      }
      if (drag.moved) {
        const z = fb.zoom;
        const cx = lonToWorldX(fb.centerLon, z) - dx;
        const cy = latToWorldY(fb.centerLat, z) - dy;
        /* 전 세계 이동: 경도는 −180~180로 감아 날짜변경선을 계속 넘을 수 있게 함 */
        fb.centerLon = normalizeLon(worldXToLon(cx, z));
        fb.centerLat = clamp(worldYToLat(cy, z), -83, 83);
        this._emitMove();
      }
    });

    const endPointer = (e) => {
      if (!fb.pointers.has(e.pointerId)) return;
      const pt = getPoint(e);
      const drag = fb.drag;
      fb.pointers.delete(e.pointerId);
      if (fb.pointers.size < 2) fb.pinch = null;
      if (drag && drag.id === e.pointerId) {
        const wasClick = !drag.moved && (performance.now() - drag.t0) < 500;
        fb.drag = null;
        fb.dragging = false;
        mapEl.classList.remove('dragging');
        if (wasClick) {
          const hit = Number.isFinite(e.clientX) ? AircraftCanvas.hitTest(e.clientX, e.clientY, CONFIG.HIT_RADIUS_PX) : null;
          if (hit) {
            selectAircraft(hit.id, { focus: false, source: 'map' });
          } else {
            const ll = this.unproject(pt.x, pt.y);
            if (ll) this._emitClick(ll);
          }
        }
      }
      if (fb.pointers.size === 1) {
        const remaining = pointerList()[0];
        const p = Array.from(fb.pointers.entries())[0];
        fb.drag = { id: p[0], startX: remaining.x, startY: remaining.y, lastX: remaining.x, lastY: remaining.y, moved: true, t0: performance.now() };
      }
    };
    mapEl.addEventListener('pointerup', endPointer);
    mapEl.addEventListener('pointercancel', endPointer);

    mapEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (fb.animId) { cancelAnimationFrame(fb.animId); fb.animId = null; }
      const pt = getPoint(e);
      const delta = -e.deltaY * 0.0017;
      const nextZoom = clamp(fb.zoom + delta, CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
      this._fbZoomAround(nextZoom, pt.x, pt.y);
      this._emitDrag();
    }, { passive: false });

    mapEl.addEventListener('dblclick', (e) => {
      const pt = getPoint(e);
      const nextZoom = clamp(fb.zoom + 0.8, CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
      this.setView(this.unproject(pt.x, pt.y), nextZoom, true);
    });
  },

  _fbZoomAround(nextZoom, px, py) {
    const fb = this._fb;
    if (!fb) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const beforeZoom = fb.zoom;
    const wx = lonToWorldX(fb.centerLon, beforeZoom) + (px - W / 2);
    const wy = latToWorldY(fb.centerLat, beforeZoom) + (py - H / 2);
    const anchorLon = worldXToLon(wx, beforeZoom);
    const anchorLat = worldYToLat(wy, beforeZoom);
    fb.zoom = clamp(nextZoom, CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
    const nx = lonToWorldX(anchorLon, fb.zoom);
    const ny = latToWorldY(anchorLat, fb.zoom);
    const cx = nx + W / 2 - px;
    const cy = ny + H / 2 - py;
    fb.centerLon = normalizeLon(worldXToLon(cx, fb.zoom));
    fb.centerLat = clamp(worldYToLat(cy, fb.zoom), -83, 83);
    this._emitMove();
  },

  onMove(cb) { if (typeof cb === 'function') this._moveCbs.push(cb); },
  onDrag(cb) { if (typeof cb === 'function') this._dragCbs.push(cb); },
  onClick(cb) { if (typeof cb === 'function') this._clickCbs.push(cb); },
  _emitMove() { for (const cb of this._moveCbs) { try { cb(); } catch (e) { console.warn(e); } } },
  _emitDrag() { for (const cb of this._dragCbs) { try { cb(); } catch (e) { console.warn(e); } } },
  _emitClick(latlng) { for (const cb of this._clickCbs) { try { cb(latlng); } catch (e) { console.warn(e); } } },

  getZoom() {
    if (this.mode === 'leaflet' && this.map) return this.map.getZoom();
    if (this.mode === 'fallback' && this._fb) return this._fb.zoom;
    return getPresetZoom('all');
  },
  getCenter() {
    if (this.mode === 'leaflet' && this.map) {
      const c = this.map.getCenter();
      return { lat: c.lat, lon: normalizeLon(c.lng) };
    }
    if (this.mode === 'fallback' && this._fb) return { lat: this._fb.centerLat, lon: normalizeLon(this._fb.centerLon) };
    return { lat: CONFIG.DEFAULT_CENTER[0], lon: CONFIG.DEFAULT_CENTER[1] };
  },
  project(lat, lon) {
    if (this.mode === 'leaflet' && this.map) {
      const p = this.map.latLngToContainerPoint([lat, lon]);
      return { x: p.x, y: p.y };
    }
    if (this.mode === 'fallback' && this._fb) {
      const fb = this._fb;
      const z = fb.zoom;
      const worldW = 256 * Math.pow(2, z);
      const cy = latToWorldY(fb.centerLat, z);
      /* 중심 기준 가장 가까운 세계 사본으로 투영 (날짜변경선 랩 대응) */
      return {
        x: window.innerWidth / 2 + (wrapLonDelta(fb.centerLon, lon) / 360) * worldW,
        y: latToWorldY(lat, z) - cy + window.innerHeight / 2,
      };
    }
    return { x: 0, y: 0 };
  },
  unproject(x, y) {
    if (this.mode === 'leaflet' && this.map) {
      const ll = this.map.containerPointToLatLng([x, y]);
      return { lat: ll.lat, lon: normalizeLon(ll.lng) };
    }
    if (this.mode === 'fallback' && this._fb) {
      const fb = this._fb;
      const z = fb.zoom;
      const worldW = 256 * Math.pow(2, z);
      const cy = latToWorldY(fb.centerLat, z) + (y - window.innerHeight / 2);
      const dLon = (x - window.innerWidth / 2) / worldW * 360;
      return { lat: worldYToLat(cy, z), lon: normalizeLon(fb.centerLon + dLon) };
    }
    return null;
  },
  setView(center, zoom, animate = true) {
    const lat = Array.isArray(center) ? center[0] : center && center.lat;
    const lon = Array.isArray(center) ? center[1] : center && center.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const normLon = normalizeLon(lon);
    const z = clamp(Number.isFinite(zoom) ? zoom : this.getZoom(), CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
    const reduced = prefersReducedMotion();
    if (this.mode === 'leaflet' && this.map) {
      if (animate && !reduced) {
        this.map.flyTo([lat, normLon], z, { duration: 0.82, easeLinearity: 0.25 });
      } else {
        this.map.setView([lat, normLon], z, { animate: false });
      }
      return;
    }
    if (this.mode === 'fallback' && this._fb) {
      const fb = this._fb;
      if (fb.animId) { cancelAnimationFrame(fb.animId); fb.animId = null; }
      const target = { lat: clamp(lat, -83, 83), lon: normLon, zoom: z };
      if (!animate || reduced) {
        fb.centerLat = target.lat; fb.centerLon = target.lon; fb.zoom = target.zoom;
        this._emitMove();
        return;
      }
      const from = { lat: fb.centerLat, lon: normalizeLon(fb.centerLon), zoom: fb.zoom };
      const dLon = wrapLonDelta(from.lon, target.lon);
      const t0 = performance.now();
      const dur = 640;
      const step = (now) => {
        const t = clamp((now - t0) / dur, 0, 1);
        const e = easeInOutCubic(t);
        fb.centerLat = lerp(from.lat, target.lat, e);
        fb.centerLon = normalizeLon(from.lon + dLon * e);
        fb.zoom = lerp(from.zoom, target.zoom, e);
        this._emitMove();
        if (t < 1) {
          fb.animId = requestAnimationFrame(step);
        } else {
          fb.animId = null;
          fb.centerLat = target.lat; fb.centerLon = target.lon; fb.zoom = target.zoom;
          this._emitMove();
        }
      };
      fb.animId = requestAnimationFrame(step);
    }
  },
  flyTo(center, zoom, animate = true) { this.setView(center, zoom, animate); },
  zoomBy(delta) {
    const next = clamp(this.getZoom() + delta, CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
    this.setView(this.getCenter(), next, true);
  },
  resize() {
    if (this.mode === 'leaflet' && this.map) this.map.invalidateSize({ animate: false });
    this.updateRadarFx();
    scheduleBackupSync();
    scheduleOverlayUpdate();
    this._emitMove();
  },

  updateRadarFx() {
    const sweep = this._sweepEl || document.getElementById('radarSweep');
    if (!sweep || this.mode === 'none') return;
    const c = KUV_ORIGIN;
    const p = this.project(c.lat, c.lon);
    const p2 = this.project(c.lat + 1, c.lon);
    let pxPerKm = Math.hypot(p2.x - p.x, p2.y - p.y) / 111.32;
    if (!Number.isFinite(pxPerKm) || pxPerKm <= 0) pxPerKm = 0.8;
    const radius = clamp(150 * 1.852 * pxPerKm, 55, 860);
    const size = radius * 2;
    sweep.style.width = `${size.toFixed(1)}px`;
    sweep.style.height = `${size.toFixed(1)}px`;
    const detail = this.getZoom() >= CONFIG.DETAIL_ZOOM;
    sweep.classList.toggle('off', !settings.sweep || !detail);
    if (this.mode === 'leaflet' && this.map && window.L) {
      const lp = this.map.latLngToLayerPoint([c.lat, c.lon]);
      L.DomUtil.setPosition(sweep, L.point(lp.x - radius, lp.y - radius));
    } else if (this.mode === 'fallback') {
      sweep.style.transform = `translate3d(${(p.x - radius).toFixed(1)}px, ${(p.y - radius).toFixed(1)}px, 0)`;
    }
  },

  /* ---- static layer toggles ---- */
  setRingsVisible(on) {
    settings.rings = Boolean(on);
    this._applyLayerZoomVisibility();
    if (this.mode === 'fallback') this.renderFallbackOverlay();
  },
  setAirspaceVisible(on) {
    settings.airspace = Boolean(on);
    this._applyLayerZoomVisibility();
    if (this.mode === 'fallback') this.renderFallbackOverlay();
  },

  /* ---- fallback overlay drawing ----
     v2.2: 텍스트 라벨은 모두 #mapLabelOverlay(SVG)가 담당 — 여기서는 도형(동심원·FIR·TMA·항로 점선)만 그립니다.
     줌 5.2 미만(세계·대륙 뷰)에서는 한반도 전용 레이어를 자동 숨김. */
  renderFallbackOverlay() {
    if (this.mode !== 'fallback') return;
    const ringsSvg = document.getElementById('fallbackRingsSvg');
    const airSvg = document.getElementById('fallbackAirspaceSvg');
    const W = window.innerWidth;
    const H = window.innerHeight;
    const zoom = this.getZoom();
    const detailZoom = zoom >= CONFIG.DETAIL_ZOOM;
    if (ringsSvg) {
      ringsSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      ringsSvg.innerHTML = (settings.rings && detailZoom) ? buildFallbackRingsSVG() : '';
    }
    if (airSvg) {
      airSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      airSvg.innerHTML = (settings.airspace && detailZoom) ? buildFallbackAirspaceSVG() : '';
    }
  },

  /* ---- aircraft markers ---- */
  _aircraftIcon(ac, selected) {
    return L.divIcon({
      className: 'aircraft-marker-wrap',
      html: buildMarkerHTML(ac, selected),
      iconSize: [120, 58],
      iconAnchor: [60, 24],
    });
  },
  addAircraftMarker(ac, selected) {
    if (this.mode === 'leaflet') {
      const marker = L.marker([ac.lat, ac.lon], {
        icon: this._aircraftIcon(ac, selected),
        keyboard: true,
        title: ac.callsign,
        riseOnHover: true,
        zIndexOffset: selected ? 1200 : (ac.emergency ? 700 : 0),
      });
      marker.on('click', (ev) => {
        if (ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent);
        selectAircraft(ac.id, { focus: false, source: 'map' });
      });
      marker.addTo(this.map);
      const root = marker.getElement();
      if (root) {
        root.dataset.acId = ac.id;
        root.dataset.callsign = ac.callsign;
        root.classList.toggle('is-hidden', !matchesFilter(ac));
      }
      this.moveAircraftMarker(marker, ac);
      return marker;
    }
    if (this.mode === 'fallback') {
      const container = document.getElementById('fallbackMarkers');
      if (!container) return null;
      const root = document.createElement('div');
      root.className = 'aircraft-marker-wrap fallback-marker';
      root.innerHTML = buildMarkerHTML(ac, selected);
      root.dataset.acId = ac.id;
      root.dataset.callsign = ac.callsign;
      root.title = ac.callsign;
      root.setAttribute('role', 'button');
      root.setAttribute('tabindex', '0');
      root.setAttribute('aria-label', `${ac.callsign} 항공기 선택`);
      root.style.zIndex = String(selected ? 1200 : (ac.emergency ? 700 : 10));
      root.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectAircraft(ac.id, { focus: false, source: 'map' });
      });
      root.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectAircraft(ac.id, { focus: false, source: 'map' });
        }
      });
      container.appendChild(root);
      this._positionFallbackAircraft(root, ac);
      this.moveAircraftMarker(root, ac);
      this.setMarkerVisible(root, matchesFilter(ac));
      return root;
    }
    return null;
  },
  removeAircraftMarker(handle) {
    if (!handle) return;
    if (this.mode === 'leaflet' && this.map) {
      this.map.removeLayer(handle);
    } else if (handle.parentNode) {
      handle.parentNode.removeChild(handle);
    }
  },
  getMarkerRoot(handle) {
    if (!handle) return null;
    if (this.mode === 'leaflet') return typeof handle.getElement === 'function' ? handle.getElement() : null;
    return handle.nodeType === 1 ? handle : null;
  },
  setMarkerVisible(handle, visible) {
    const root = this.getMarkerRoot(handle);
    if (root) root.classList.toggle('is-hidden', !visible);
  },
  _positionFallbackAircraft(root, ac) {
    const p = this.project(ac.lat, ac.lon);
    root.style.transform = `translate3d(${(p.x - 60).toFixed(1)}px, ${(p.y - 24).toFixed(1)}px, 0)`;
  },
  _applyPose(root, ac) {
    if (!root) return;
    const svg = root.querySelector ? root.querySelector('.ac-icon svg') : null;
    if (!svg) return;
    const heading = Number.isFinite(ac.heading) ? ac.heading : 0;
    svg.style.transform = `rotate(${heading.toFixed(1)}deg)`;
  },
  moveAircraftMarker(handle, ac) {
    if (!handle || !ac) return;
    if (this.mode === 'leaflet') {
      handle.setLatLng([ac.lat, ac.lon]);
      this._applyPose(handle.getElement(), ac);
    } else {
      this._positionFallbackAircraft(handle, ac);
      this._applyPose(handle, ac);
    }
  },
  refreshAircraftMarker(handle, ac, selected) {
    if (!handle || !ac) return;
    if (this.mode === 'leaflet') {
      handle.setIcon(this._aircraftIcon(ac, selected));
      handle.setLatLng([ac.lat, ac.lon]);
      handle.setZIndexOffset(selected ? 1200 : (ac.emergency ? 700 : 0));
      const root = handle.getElement();
      if (root) {
        root.dataset.acId = ac.id;
        root.dataset.callsign = ac.callsign;
        root.title = ac.callsign;
        root.classList.toggle('is-hidden', !matchesFilter(ac));
      }
      this.moveAircraftMarker(handle, ac);
    } else if (handle.nodeType === 1) {
      handle.innerHTML = buildMarkerHTML(ac, selected);
      handle.dataset.acId = ac.id;
      handle.dataset.callsign = ac.callsign;
      handle.title = ac.callsign;
      handle.style.zIndex = String(selected ? 1200 : (ac.emergency ? 700 : 10));
      this._positionFallbackAircraft(handle, ac);
      this._applyPose(handle, ac);
      handle.classList.toggle('is-hidden', !matchesFilter(ac));
    }
  },

  /* ---- selected trail ---- */
  clearTrail() {
    if (this.layers && this.layers.trail) this.layers.trail.clearLayers();
    const svg = document.getElementById('fallbackTrailSvg');
    if (svg) svg.innerHTML = '';
  },
  drawTrail(ac, points) {
    if (this.mode === 'leaflet' && this.layers && this.layers.trail) {
      const group = this.layers.trail;
      group.clearLayers();
      if (!ac || !Array.isArray(points) || points.length < 2) return;
      const clean = [];
      for (const p of points) {
        if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
        const last = clean[clean.length - 1];
        if (last && Math.abs(last.lat - p.lat) < 1e-5 && Math.abs(last.lon - p.lon) < 1e-5) {
          last.altFt = p.altFt;
          continue;
        }
        clean.push({ lat: p.lat, lon: p.lon, altFt: p.altFt });
      }
      if (clean.length < 2) return;
      const mainColor = getAircraftColor(ac);
      group.addLayer(L.polyline(clean.map((p) => [p.lat, p.lon]), {
        color: mainColor, weight: 12, opacity: 0.24, interactive: false,
        lineCap: 'round', lineJoin: 'round', className: 'trail-underlay',
      }));
      group.addLayer(L.polyline(clean.map((p) => [p.lat, p.lon]), {
        color: '#03101F', weight: 5.6, opacity: 0.58, interactive: false,
        lineCap: 'round', lineJoin: 'round', className: 'trail-casing',
      }));
      for (let i = 1; i < clean.length; i++) {
        const a = clean[i - 1];
        const b = clean[i];
        const segColor = ac.emergency ? EMERGENCY_COLOR : altitudeBandColor(b.altFt);
        group.addLayer(L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {
          color: segColor, weight: 3.2, opacity: 0.95, interactive: false,
          lineCap: 'round', lineJoin: 'round', className: 'trail-line',
        }));
      }
      const first = clean[0];
      group.addLayer(L.circleMarker([first.lat, first.lon], {
        radius: 3, color: '#07101F', weight: 1.2, fillColor: mainColor, fillOpacity: 0.95, interactive: false,
      }));
      if (Number.isFinite(ac.heading) && Number.isFinite(ac.speedKt) && ac.speedKt > 30 && !ac.onGround) {
        const dest = destinationPoint(ac.lat, ac.lon, ac.heading, ac.speedKt * 1.852 * (3 / 60));
        if (dest.lat !== null && dest.lon !== null) {
          group.addLayer(L.polyline([[ac.lat, ac.lon], [dest.lat, dest.lon]], {
            color: mainColor, weight: 1.1, opacity: 0.34, dashArray: '2 5', interactive: false,
          }));
        }
      }
      return;
    }
    if (this.mode === 'fallback') {
      const svg = document.getElementById('fallbackTrailSvg');
      if (!svg) return;
      if (!ac || !Array.isArray(points) || points.length < 2) { svg.innerHTML = ''; return; }
      const W = window.innerWidth;
      const H = window.innerHeight;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const clean = [];
      for (const p of points) {
        if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
        const pp = this.project(p.lat, p.lon);
        if (!Number.isFinite(pp.x) || !Number.isFinite(pp.y)) continue;
        clean.push({ x: pp.x, y: pp.y, altFt: p.altFt });
      }
      if (clean.length < 2) { svg.innerHTML = ''; return; }
      const mainColor = getAircraftColor(ac);
      const allPoints = clean.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      let html = `<polyline class="fallback-trail-glow" points="${allPoints}" stroke="${mainColor}" stroke-width="12" stroke-opacity=".24"/>`;
      html += `<polyline class="fallback-trail-casing" points="${allPoints}" fill="none" stroke="#03101F" stroke-width="5.6" stroke-opacity=".58" stroke-linecap="round" stroke-linejoin="round"/>`;
      for (let i = 1; i < clean.length; i++) {
        const a = clean[i - 1], b = clean[i];
        const segColor = ac.emergency ? EMERGENCY_COLOR : altitudeBandColor(b.altFt);
        html += `<line class="fallback-trail-line" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${segColor}" stroke-width="3.2" stroke-opacity=".95"/>`;
      }
      html += `<circle cx="${clean[0].x.toFixed(1)}" cy="${clean[0].y.toFixed(1)}" r="3" fill="${mainColor}" stroke="#07101F" stroke-width="1.2"/>`;
      if (Number.isFinite(ac.heading) && Number.isFinite(ac.speedKt) && ac.speedKt > 30 && !ac.onGround) {
        const dest = destinationPoint(ac.lat, ac.lon, ac.heading, ac.speedKt * 1.852 * (3 / 60));
        if (dest.lat !== null && dest.lon !== null) {
          const dp = this.project(dest.lat, dest.lon);
          html += `<line x1="${clean[clean.length - 1].x.toFixed(1)}" y1="${clean[clean.length - 1].y.toFixed(1)}" x2="${dp.x.toFixed(1)}" y2="${dp.y.toFixed(1)}" stroke="${mainColor}" stroke-width="1.1" stroke-opacity=".34" stroke-dasharray="2 5"/>`;
        }
      }
      svg.innerHTML = html;
    }
  },
};

/* --------------------------------------------------------------------------
   8b. AircraftCanvas — HTML5 <canvas> 고속 항공기 렌더러 (v2.0, 12,000대+)
   - DOM/SVG 마커 대신 매 프레임 한 장의 캔버스에 일괄 드로잉합니다.
   - zoom < 3.5 (월드 뷰): 고도별 색상 점으로 항로 밀도를 한눈에 보여주고,
     zoom >= 3.5: 기수(track)에 맞춰 회전하는 실루엣 + 겹칩 방지 콜사인 라벨.
   - 마우스·터치 좌표에서 가장 가까운 기체를 즉시 찾아 기존 상세 카드를 엽니다.
   -------------------------------------------------------------------------- */
const CANVAS_BAND_COLORS = Object.freeze([
  ALT_BANDS.low.color, ALT_BANDS.mid.color, ALT_BANDS.cruise.color, UNKNOWN_COLOR, EMERGENCY_COLOR,
]);
const CANVAS_SILHOUETTE_PATHS = Object.freeze({
  jet: 'M16 1.7c1.2 0 2 4 2.2 8.4l.3 3.6 10.9 6.5v2l-10.8-4.1-.5 7.4 4.5 3.3-.3 1.4-6.3-1.7-6.3 1.7-.3-1.4 4.5-3.3-.5-7.4L2.6 22.2v-2l10.9-6.5.3-3.6C14 5.7 14.8 1.7 16 1.7Z',
  prop: 'M16 3.2c1.3 0 2.1 2.2 2.2 5.2h8.7l1.1 3.1h-9.5l-.4 8.1 4.1 3 .2 1.5-6.4-1.6-6.4 1.6.2-1.5 4.1-3-.4-8.1H3.9L5 8.4h8.8c.1-3 .9-5.2 2.2-5.2Z',
  light: 'M16 5c1.1 0 1.8 2 1.9 4.5h9.2l.4 2.4h-9.5l-.3 6.5 3.4 2.6-.2 1.5-4.9-1.3-4.9 1.3-.2-1.5 3.4-2.6-.3-6.5H4.5l.4-2.4h9.2C14.2 7 14.9 5 16 5Z',
});

/* v2.3: 대륙 간 대권 국제 항로(코리도어) — zoom < 4.5 세계 뷰에서만 그리는 초박형 시안 점선 아크 */
const GREAT_CIRCLE_CORRIDORS = Object.freeze([
  ['ICN', 'LAX'], ['ICN', 'LHR'], ['ICN', 'JFK'], ['LHR', 'JFK'], ['CDG', 'JFK'], ['FRA', 'JFK'],
  ['DXB', 'SIN'], ['DXB', 'LHR'], ['DXB', 'JFK'], ['SYD', 'NRT'], ['SYD', 'LAX'], ['SYD', 'SIN'],
  ['SIN', 'LHR'], ['GRU', 'MAD'], ['JNB', 'DXB'], ['JNB', 'LHR'], ['HKG', 'LAX'], ['NRT', 'LAX'],
]);
const CORRIDOR_ROUTES = GREAT_CIRCLE_CORRIDORS.map(([fk, tk]) => {
  const a = DEMO_ALL_AIRPORTS[fk];
  const b = DEMO_ALL_AIRPORTS[tk];
  if (!a || !b) return null;
  return greatCircleWaypoints(a, b, 28);
}).filter(Boolean);

const AircraftCanvas = {
  canvas: null,
  ctx: null,
  labelCanvas: null,
  labelCtx: null,
  dpr: 1,
  W: 0,
  H: 0,
  _hx: null,
  _hy: null,
  _hi: null,
  _hc: null,
  _hitCount: 0,
  _paths: null,
  _hoverId: null,
  _hoverRaf: 0,
  _pendingPt: null,
  lastDrawMs: 0,
  _mode: 'idle',
  _labelRects: [],
  _reservedStatic: [],
  _staticLabels: [],
  _reservedAirports: [],
  _reservedAt: 0,
  _glowSprite: null,
  _corridorsDrawn: 0,
  _halosDrawn: 0,
  _contrailsDrawn: 0,

  init() {
    this.canvas = document.getElementById('aircraftCanvas');
    this.labelCanvas = document.getElementById('aircraftLabelCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (this.labelCanvas) this.labelCtx = this.labelCanvas.getContext('2d', { alpha: true, desynchronized: true });
    this._buildPaths();
    this._buildGlowSprite();
    this.resize();
    window.addEventListener('mousemove', (e) => this._onPointerMove(e), { passive: true });
  },

  /* v2.3: 공항 앰비언트 글로우 스프라이트(방사형 그라데이션 1장) — 매 프레임 drawImage 로 초저비용 */
  _buildGlowSprite() {
    try {
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 128;
      const g = cv.getContext('2d');
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255, 231, 184, 0.62)');
      grd.addColorStop(0.26, 'rgba(255, 200, 128, 0.28)');
      grd.addColorStop(0.58, 'rgba(120, 178, 255, 0.10)');
      grd.addColorStop(1, 'rgba(56, 120, 255, 0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      this._glowSprite = cv;
    } catch (e) { this._glowSprite = null; }
  },

  /* v2.3: 주요 공항 주변 야간 앰비언트 글로우 — 어두운 콕핏에 깊이감을 주는 배경 레이어 */
  _drawAirportGlow(ctx, cam, zoom, W, H) {
    const sp = this._glowSprite;
    if (!sp) { this._halosDrawn = 0; return; }
    const worldW = 256 * Math.pow(2, zoom);
    const yOff = H / 2 - cam.cy;
    const cxFrac = (cam.centerLon + 180) / 360;
    const baseR = clamp(9 + zoom * 3.6, 12, 46);
    let drawn = 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < AIRPORTS.length; i++) {
      const a = AIRPORTS[i];
      let dx = (a.lon + 180) / 360 - cxFrac;
      dx -= Math.round(dx);
      const x = W / 2 + dx * worldW;
      if (x < -baseR * 1.4 || x > W + baseR * 1.4) continue;
      const y = latToWorldY(a.lat, zoom) + yOff;
      if (y < -baseR * 1.4 || y > H + baseR * 1.4) continue;
      const rr = baseR * (a.hub ? 1.22 : (a.home ? 1.1 : 0.9));
      ctx.globalAlpha = zoom < 3 ? 0.86 : 0.62;
      ctx.drawImage(sp, x - rr, y - rr, rr * 2, rr * 2);
      drawn++;
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    this._halosDrawn = drawn;
  },

  /* v2.3: 대륙 간 대권 항로 아크 — 초박형 반투명 시안 점선(천천히 흐르는 dash), zoom < 4.5 에서만 */
  _drawCorridors(ctx, cam, zoom, W, H, now) {
    if (!CORRIDOR_ROUTES.length) return;
    const worldW = 256 * Math.pow(2, zoom);
    const yOff = H / 2 - cam.cy;
    const cLon = cam.centerLon;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([4, 7]);
    ctx.lineDashOffset = -((now / 150) % 11);
    const pass = (width, alpha) => {
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.beginPath();
      for (let c = 0; c < CORRIDOR_ROUTES.length; c++) {
        const pts = CORRIDOR_ROUTES[c];
        let minX = Infinity, maxX = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const x = W / 2 + ((pts[i][1] - cLon) / 360) * worldW;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
        const kMin = Math.ceil((-30 - maxX) / worldW);
        const kMax = Math.floor((W + 30 - minX) / worldW);
        for (let k = kMin; k <= kMax; k++) {
          const shift = k * worldW;
          for (let i = 0; i < pts.length; i++) {
            const x = W / 2 + ((pts[i][1] - cLon) / 360) * worldW + shift;
            const y = latToWorldY(pts[i][0], zoom) + yOff;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
        }
      }
      ctx.stroke();
    };
    pass(2.8, 0.05);
    pass(0.85, 0.22);
    ctx.setLineDash([]);
    ctx.restore();
    this._corridorsDrawn = CORRIDOR_ROUTES.length;
  },

  /* v2.3: 이동 실루엣 뒤로 짧고 선명한 콘트레일 꼬리 — 고도 색상별 2패스(먼지게+진하게) 배치 스트로크 */
  _drawContrails(ctx, list, hx, hy, hi, hc, hitCount, zoom, selectedId, hoverId) {
    if (!hitCount || hitCount > 1600) { this._contrailsDrawn = 0; return; }
    const baseLen = zoom < 5.2 ? 11 : (zoom < 7.0 ? 15 : 20);
    const dpr = this.dpr;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let drawn = 0;
    for (let ci = 0; ci < 5; ci++) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        let count = 0;
        for (let k = 0; k < hitCount; k++) {
          if (hc[k] !== ci) continue;
          const ac = list[hi[k]];
          if (ac.id === selectedId || ac.id === hoverId) continue;
          const kind = getAircraftKind(ac);
          const spd = Number.isFinite(ac.speedKt) ? ac.speedKt : 440;
          const L = baseLen * clamp(spd / 450, 0.55, 1.35) * (kind === 'heavy' ? 1.12 : (kind === 'light' ? 0.8 : 1));
          const h = (Number.isFinite(ac.heading) ? ac.heading : 0) * Math.PI / 180;
          const bx = Math.sin(h), by = -Math.cos(h);
          const x = hx[k], y = hy[k];
          if (pass === 0) {
            ctx.moveTo(x - bx * L, y - by * L);
            ctx.lineTo(x - bx * L * 0.42, y - by * L * 0.42);
          } else {
            ctx.moveTo(x - bx * L * 0.42, y - by * L * 0.42);
            ctx.lineTo(x - bx * 2.6, y - by * 2.6);
          }
          count++;
        }
        if (count) {
          ctx.strokeStyle = CANVAS_BAND_COLORS[ci];
          ctx.globalAlpha = pass === 0 ? 0.26 : 0.68;
          ctx.lineWidth = pass === 0 ? 1.6 : 1.15;
          ctx.stroke();
          if (pass === 1) drawn += count;
        }
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._contrailsDrawn = drawn;
  },

  _buildPaths() {
    if (typeof Path2D !== 'function') { this._paths = null; return; }
    try {
      this._paths = {
        jet: new Path2D(CANVAS_SILHOUETTE_PATHS.jet),
        prop: new Path2D(CANVAS_SILHOUETTE_PATHS.prop),
        light: new Path2D(CANVAS_SILHOUETTE_PATHS.light),
      };
    } catch (e) { this._paths = null; }
  },

  resize() {
    if (!this.canvas) return;
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    this.W = W; this.H = H; this.dpr = dpr;
    const bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    for (const cv of [this.canvas, this.labelCanvas]) {
      if (!cv) continue;
      if (cv.width !== bw) cv.width = bw;
      if (cv.height !== bh) cv.height = bh;
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
    }
  },

  _onPointerMove(e) {
    const map = document.getElementById('map');
    const overMap = map && (e.target === map || map.contains(e.target));
    this._pendingPt = overMap ? { x: e.clientX, y: e.clientY } : null;
    if (this._hoverRaf) return;
    this._hoverRaf = requestAnimationFrame(() => {
      this._hoverRaf = 0;
      const pt = this._pendingPt;
      if (!pt) { this._setHover(null); return; }
      const hit = this.hitTest(pt.x, pt.y, CONFIG.HIT_RADIUS_PX);
      this._setHover(hit ? hit.id : null);
    });
  },

  _setHover(id) {
    if (this._hoverId === id) return;
    this._hoverId = id;
    state.hoverId = id;
    const map = document.getElementById('map');
    if (map) map.classList.toggle('ac-hover', Boolean(id));
  },

  hitTest(clientX, clientY, radius = CONFIG.HIT_RADIUS_PX) {
    const count = this._hitCount;
    if (!count || !this._hx) return null;
    const list = state.aircraft;
    let best = -1, bestD = radius * radius;
    const hx = this._hx, hy = this._hy, hi = this._hi;
    for (let i = 0; i < count; i++) {
      const dx = hx[i] - clientX, dy = hy[i] - clientY;
      const d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = hi[i]; }
    }
    return best >= 0 ? (list[best] || null) : null;
  },

  _fillSilhouette(ctx, kind, x, y, heading, sizePx) {
    const paths = this._paths;
    if (!paths) return;
    const path = kind === 'prop' ? paths.prop : (kind === 'light' ? paths.light : paths.jet);
    const s = sizePx / 32;
    const h = (Number.isFinite(heading) ? heading : 0) * Math.PI / 180;
    const cos = Math.cos(h) * s, sin = Math.sin(h) * s;
    const dpr = this.dpr;
    const e = x - (cos * 16 - sin * 16);
    const f = y - (sin * 16 + cos * 16);
    ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * e, dpr * f);
    ctx.fill(path);
  },

  _labelRect(ctx, cx, cy, text, selected) {
    const fontSize = selected ? 12 : 10;
    ctx.font = `${selected ? 700 : 600} ${fontSize}px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const padX = selected ? 7 : 5;
    const w = ctx.measureText(text).width + padX * 2;
    const h = selected ? 18 : 15;
    return { cx, cy, x: cx - w / 2, y: cy - h / 2, w, h, padX, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 };
  },

  _drawLabelPill(ctx, cx, cy, text, color, selected, hover) {
    const r = this._labelRect(ctx, cx, cy, text, selected);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(r.x, r.y, r.w, r.h, 4);
    else ctx.rect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = selected ? 'rgba(5, 12, 25, 0.94)' : 'rgba(5, 10, 21, 0.72)';
    ctx.fill();
    if (selected || hover) {
      ctx.lineWidth = selected ? 1.4 : 1;
      ctx.strokeStyle = selected ? color : 'rgba(226, 232, 240, 0.55)';
      ctx.stroke();
    }
    ctx.fillStyle = selected ? '#FFFFFF' : '#E2E8F0';
    ctx.fillText(text, r.x + r.padX, cy + 0.5);
    this._labelRects.push({ text, selected: Boolean(selected), hover: Boolean(hover), x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 });
    return r;
  },

  _drawHighlight(ctx, pos, zoom, selected, now, labelCtx = ctx) {
    const ac = pos.ac;
    const color = CANVAS_BAND_COLORS[pos.ci];
    const dpr = this.dpr;
    const lctx = labelCtx || ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (selected) {
      const pulse = (Math.sin(now / 260) + 1) / 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 15 + pulse * 5, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.85 - pulse * 0.35;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 25, 0, Math.PI * 2);
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = color;
      this._fillSilhouette(ctx, getAircraftKind(ac), pos.x, pos.y, ac.heading, 26);
      ctx.shadowBlur = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.globalAlpha = 1;
      this._drawLabelPill(lctx, pos.x, pos.y + 30, `${ac.callsign} · ${getAltLabel(ac)}`, color, true, false);
    } else {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = color;
      this._fillSilhouette(ctx, getAircraftKind(ac), pos.x, pos.y, ac.heading, 22);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.globalAlpha = 1;
      /* v2.2: 호버 라벨도 정적 라벨(공항 배지·지명·동심원·눈금)과 겹치면 콜사인 배지 생략 */
      const hovRect = this._labelRect(lctx, pos.x, pos.y + 26, ac.callsign, false);
      let hovBlocked = false;
      const statics = this._reservedStatic || [];
      for (let i = 0; i < statics.length; i++) {
        const r = statics[i];
        if (hovRect.x1 < r.x2 && hovRect.x2 > r.x1 && hovRect.y1 < r.y2 && hovRect.y2 > r.y1) { hovBlocked = true; break; }
      }
      if (!hovBlocked) this._drawLabelPill(lctx, pos.x, pos.y + 26, ac.callsign, color, false, true);
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    lctx.globalAlpha = 1;
  },

  /* v2.2: 정적 라벨(공항 배지·지명·도시·동심원/RDR/FIR·위경도 눈금)의 화면 AABB를
     콜사인 라벨(z=7) 충돌 예약에 함께 사용합니다. 정적 라벨 배치는 syncLabelOverlay가 담당. */
  _collectReservedRects(ctx, selPos, hovPos) {
    const reserved = (this._reservedStatic || []).slice();
    if (selPos) {
      const r = this._labelRect(ctx, selPos.x, selPos.y + 30, `${selPos.ac.callsign} · ${getAltLabel(selPos.ac)}`, true);
      reserved.push({ x1: r.x1 - 2, y1: r.y1 - 2, x2: r.x2 + 2, y2: r.y2 + 2, kind: 'selected' });
    }
    if (hovPos) {
      const r = this._labelRect(ctx, hovPos.x, hovPos.y + 26, hovPos.ac.callsign, false);
      reserved.push({ x1: r.x1 - 2, y1: r.y1 - 2, x2: r.x2 + 2, y2: r.y2 + 2, kind: 'hover' });
    }
    return reserved;
  },

  /* 선택 기체의 실제 수신 궤적을 캔버스에 고도별 그라데이션·발광선으로 그림 */
  _drawTrailOnCanvas(ctx, cam, zoom, dpr) {
    const pts = state.lastTrailPoints;
    if (!Array.isArray(pts) || pts.length < 2) return;
    const W = this.W, H = this.H;
    const worldW = 256 * Math.pow(2, zoom);
    let x = W / 2 + (wrapLonDelta(cam.centerLon, pts[0].lon) / 360) * worldW;
    let prevLon = pts[0].lon;
    const screen = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      if (i > 0) {
        x += (wrapLonDelta(prevLon, p.lon) / 360) * worldW;
        prevLon = p.lon;
      }
      const y = latToWorldY(p.lat, zoom) - cam.cy + H / 2;
      screen.push({ x, y, altFt: p.altFt });
    }
    if (screen.length < 2) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(screen[0].x, screen[0].y);
    for (let i = 1; i < screen.length; i++) ctx.lineTo(screen[i].x, screen[i].y);
    const lastAlt = screen[screen.length - 1].altFt;
    const glowColor = altitudeBandColor(lastAlt);
    ctx.strokeStyle = glowColor;
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 12;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = 'rgba(2, 7, 15, 0.85)';
    ctx.lineWidth = 5.4;
    ctx.stroke();
    for (let i = 1; i < screen.length; i++) {
      const a = screen[i - 1], b = screen[i];
      const t = i / (screen.length - 1);
      ctx.globalAlpha = 0.32 + t * 0.68;
      ctx.strokeStyle = altitudeBandColor(b.altFt);
      ctx.lineWidth = 2.1 + t * 1.1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.68;
    for (let i = 0; i < screen.length; i++) {
      const s = screen[i];
      ctx.fillStyle = altitudeBandColor(s.altFt);
      ctx.beginPath();
      ctx.arc(s.x, s.y, i === screen.length - 1 ? 2.4 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  _drawEmergencyRings(ctx, list, hx, hy, hi, hc, hitCount, now, zoom = 6) {
    if (!hitCount) return;
    const pulse = (now % 1500) / 1500;
    const ringBase = zoom < 3 ? 4.5 : 9;
    const ringAmp = zoom < 3 ? 5.5 : 12;
    const ringR = ringBase + pulse * ringAmp;
    const alpha = 0.82 * (1 - pulse);
    ctx.save();
    ctx.strokeStyle = EMERGENCY_COLOR;
    ctx.shadowColor = EMERGENCY_COLOR;
    ctx.shadowBlur = 9;
    ctx.lineWidth = 1.6;
    for (let k = 0; k < hitCount; k++) {
      if (hc[k] !== 4) continue;
      const ac = list[hi[k]];
      if (ac.id === this._hoverId) continue;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(hx[k], hy[k], ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  },

  _drawLabels(ctx, list, hx, hy, hi, hc, hitCount, zoom, reserved = []) {
    const W = this.W, H = this.H;
    const mobile = isMobileView();
    const maxLabels = mobile ? 7 : 28;
    const cands = [];
    for (let k = 0; k < hitCount; k++) {
      const ac = list[hi[k]];
      if (ac.id === state.selectedId || ac.id === this._hoverId) continue;
      if (!ac.callsign || ac.callsign === '미확인') continue;
      const x = hx[k], y = hy[k];
      if (x < 32 || x > W - 32 || y < 78 || y > H - 54) continue;
      cands.push({ k, pri: ac.emergency ? 0 : 1, cs: ac.callsign });
    }
    if (!cands.length) return 0;
    cands.sort((a, b) => (a.pri - b.pri) || (a.cs < b.cs ? -1 : (a.cs > b.cs ? 1 : 0)));
    const maxCands = Math.min(cands.length, mobile ? 48 : 140);
    /* v2.1: 공항 배지 + 선택/호버 배지도 AABB 충돌 예약에 포함 */
    const placed = reserved.slice();
    let shown = 0;
    const fontSize = zoom >= 7 ? 11 : 10;
    ctx.font = `600 ${fontSize}px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const labelDrop = zoom >= 7 ? 20 : 15;
    const labelDropAlt = zoom >= 7 ? -21 : -18;
    for (let c = 0; c < maxCands && shown < maxLabels; c++) {
      const k = cands[c].k;
      const x = hx[k], y = hy[k];
      const text = list[hi[k]].callsign;
      const w = ctx.measureText(text).width + 10;
      let placedHere = false;
      for (const d of [labelDrop, labelDropAlt]) {
        const labelY = y + d;
        const rect = { x1: x - w / 2, x2: x + w / 2, y1: labelY - 7.5, y2: labelY + 7.5 };
        if (rect.x1 < 4 || rect.x2 > W - 4 || rect.y1 < 74 || rect.y2 > H - 46) continue;
        let collide = false;
        for (let p = 0; p < placed.length; p++) {
          const r = placed[p];
          if (!(rect.x2 < r.x1 || rect.x1 > r.x2 || rect.y2 < r.y1 || rect.y1 > r.y2)) { collide = true; break; }
        }
        if (collide) continue;
        placed.push(rect);
        this._drawLabelPill(ctx, x, labelY, text, CANVAS_BAND_COLORS[hc[k]], false, false);
        placedHere = true;
        break;
      }
      if (placedHere) shown++;
    }
    return shown;
  },

  draw(now) {
    const ctx = this.ctx;
    if (!ctx || !state.booted) return;
    const t0 = performance.now();
    const W = this.W, H = this.H, dpr = this.dpr;
    const cam = getCamState();
    const zoom = cam.zoom;
    const worldW = 256 * Math.pow(2, zoom);
    const cxFrac = (cam.centerLon + 180) / 360;
    const yOff = H / 2 - cam.cy;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const lctx = this.labelCtx || ctx;
    if (this.labelCtx) {
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.clearRect(0, 0, W, H);
    }
    this._labelRects = [];

    /* v2.3: 공항 앰비언트 글로우 + 대륙 간 대권 항로 아크(zoom<4.5) — 항공기·궤적 아래 배경 레이어 */
    this._drawAirportGlow(ctx, cam, zoom, W, H);
    this._corridorsDrawn = 0;
    if (zoom < 4.5) this._drawCorridors(ctx, cam, zoom, W, H, now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    const list = state.aircraft;
    const n = list.length;
    if (this._hx === null || this._hx.length < n) {
      const cap = Math.max(64, Math.ceil(n * 1.3));
      this._hx = new Float32Array(cap);
      this._hy = new Float32Array(cap);
      this._hi = new Int32Array(cap);
      this._hc = new Uint8Array(cap);
    }
    const hx = this._hx, hy = this._hy, hi = this._hi, hc = this._hc;
    const filter = state.filter;
    const filtIdx = filter === 'low' ? 0 : filter === 'mid' ? 1 : filter === 'cruise' ? 2 : -1;
    const margin = 26;
    let hitCount = 0;
    let matched = 0;
    for (let i = 0; i < n; i++) {
      const ac = list[i];
      if (!matchesQuickFilter(ac)) continue;
      let bi; /* 고도 밴드: 0 저고도, 1 중고도, 2 순항, -1 미확인 */
      if (ac.onGround) bi = 0;
      else {
        const alt = ac.altFt;
        if (alt === null || alt === undefined || !Number.isFinite(alt)) bi = -1;
        else if (alt < 10000) bi = 0;
        else if (alt < 25000) bi = 1;
        else bi = 2;
      }
      if (filtIdx >= 0 && bi !== filtIdx) continue;
      matched++;
      const ci = ac.emergency ? 4 : (bi < 0 ? 3 : bi);
      let dx = ac._mx - cxFrac;
      dx -= Math.round(dx);
      const x = W / 2 + dx * worldW;
      if (x < -margin || x > W + margin) continue;
      const y = ac._my * worldW + yOff;
      if (y < -margin || y > H + margin) continue;
      hx[hitCount] = x; hy[hitCount] = y; hi[hitCount] = i; hc[hitCount] = ci;
      hitCount++;
    }
    this._hitCount = hitCount;
    state.perf.lastDrawMatched = matched;

    const selectedId = state.selectedId;
    const hoverId = this._hoverId;
    /* v2.1: 3.0 이상은 회전 실루엣, 그 미만은 고해상도 원형 점(안티앨리어싱 헤일로+코어) */
    const dotMode = zoom < 3.0;
    let labelsShown = 0;

    /* 선택 기체의 지나온 궤적을 항공기 아래·지도 위 캔버스 레이어에 먼저 그림 */
    if (selectedId) this._drawTrailOnCanvas(ctx, cam, zoom, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (dotMode) {
      /* 고해상도 DPR 캔버스에서 둥근 안티앨리어싱 원형 점 — 한 점당 1회 arc+fill로 12,000대 60fps 유지 */
      this._contrailsDrawn = 0;
      const lowCount = n <= 600; /* v2.2: DEMO(360대)는 점을 살짝 크게 해 대륙별 회랑이 또렷하게 보이도록 */
      const coreR = lowCount ? (zoom < 1.5 ? 1.8 : 2.2) : (zoom < 1.5 ? 1.35 : 1.6);
      /* v2.3: DEMO 점들에 은은한 발광 헤일로(점당 halo arc 1회 추가) — 세계 뷰를 살아 있는 레이더처럼 */
      if (lowCount) {
        for (let ci = 0; ci < 5; ci++) {
          ctx.fillStyle = CANVAS_BAND_COLORS[ci];
          ctx.globalAlpha = ci === 4 ? 0.30 : 0.17;
          const hr = (ci === 4 ? coreR + 0.7 : coreR) * 2.5;
          for (let k = 0; k < hitCount; k++) {
            if (hc[k] !== ci) continue;
            const ac = list[hi[k]];
            if (ac.id === selectedId || ac.id === hoverId) continue;
            ctx.beginPath();
            ctx.arc(hx[k], hy[k], hr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      for (let ci = 0; ci < 5; ci++) {
        ctx.fillStyle = CANVAS_BAND_COLORS[ci];
        ctx.globalAlpha = ci === 4 ? 1 : 0.92;
        const r = ci === 4 ? coreR + 0.7 : coreR;
        for (let k = 0; k < hitCount; k++) {
          if (hc[k] !== ci) continue;
          const ac = list[hi[k]];
          if (ac.id === selectedId || ac.id === hoverId) continue;
          ctx.beginPath();
          ctx.arc(hx[k], hy[k], r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else {
      /* v2.3: 이동 실루엣 뒤로 짧고 선명한 고도 색상 콘트레일 꼬리 (고도별 배치 스트로크 2패스) */
      this._drawContrails(ctx, list, hx, hy, hi, hc, hitCount, zoom, selectedId, hoverId);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      const sizeBase = zoom < 5.2 ? 12.5 : (zoom < 7.0 ? 16 : 19);
      for (let k = 0; k < hitCount; k++) {
        const ac = list[hi[k]];
        if (ac.id === selectedId || ac.id === hoverId) continue;
        const kind = getAircraftKind(ac);
        const sizePx = sizeBase * (kind === 'heavy' ? 1.16 : kind === 'prop' ? 0.95 : kind === 'light' ? 0.85 : 1);
        ctx.fillStyle = CANVAS_BAND_COLORS[hc[k]];
        this._fillSilhouette(ctx, kind, hx[k], hy[k], ac.heading, sizePx);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* 선택·호버 기체는 항상 맨 위에 강조 표시 */
    let selPos = null, hovPos = null;
    if (selectedId || hoverId) {
      for (let k = 0; k < hitCount; k++) {
        const ac = list[hi[k]];
        if (selectedId && ac.id === selectedId) selPos = { ac, x: hx[k], y: hy[k], ci: hc[k] };
        else if (hoverId && ac.id === hoverId) hovPos = { ac, x: hx[k], y: hy[k], ci: hc[k] };
      }
    }
    if (hovPos) this._drawHighlight(ctx, hovPos, zoom, false, now, lctx);
    if (selPos) this._drawHighlight(ctx, selPos, zoom, true, now, lctx);

    if (!dotMode && zoom >= 3.0) {
      const reserved = this._collectReservedRects(lctx, selPos, hovPos);
      labelsShown = this._drawLabels(lctx, list, hx, hy, hi, hc, hitCount, zoom, reserved);
      if (this.labelCtx) lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* 비상 스쿼크 펄스 링은 모든 항공기 위 최상단에 표시 */
    this._drawEmergencyRings(ctx, list, hx, hy, hi, hc, hitCount, now, zoom);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dt = performance.now() - t0;
    this.lastDrawMs = dt;
    this._mode = dotMode ? 'dots' : 'silhouette';
    const perf = state.perf;
    perf.lastDrawMs = dt;
    if (dt > perf.maxDrawMs) perf.maxDrawMs = dt;
    perf.lastDrawVisible = hitCount;
    perf.lastDrawMode = this._mode;
    perf.lastDrawZoom = zoom;
    perf.lastDrawLabels = labelsShown;
    perf.corridorsDrawn = this._corridorsDrawn;
    perf.halosDrawn = this._halosDrawn;
    perf.contrailsDrawn = this._contrailsDrawn;
    if (perf.snapshotAt && perf.firstFrameAfterSnapshotMs === null) {
      perf.firstFrameAfterSnapshotMs = performance.now() - perf.snapshotAt;
    }
  },
};

/* --------------------------------------------------------------------------
   9. Static helpers for map labels / SVG builders
   -------------------------------------------------------------------------- */
function airportTagHtml(apt) {
  const regionCls = apt.region === 'global' ? 'global-apt' : 'kr-apt';
  return `<div class="airport-tag apt-${apt.code} ${regionCls} ${apt.home ? 'home' : ''}"><span class="airport-pip"></span><b>${escapeHtml(apt.code)}</b><em>${escapeHtml(apt.name)}</em></div>`;
}

function getPresetZoom(name) {
  const preset = PRESETS[name] || PRESETS.all;
  return isMobileView() ? preset.zoomMobile : preset.zoomDesktop;
}

function updateMapCredit(mode) {
  const el = document.getElementById('mapCredit');
  if (!el) return;
  /* v2.3: 데이터 출처·비상업 안내는 하단 면책 바(safety-bar) 한 곳에만 — 여기는 지도 저작자만 표기 */
  if (mode === 'tiles_custom') {
    el.innerHTML = '지도 © 사용자 지정 타일';
  } else {
    el.innerHTML = '내장 벡터 지도 © Natural Earth';
  }
}

/* v2.2: 동심원은 도형만 — NM/RDR 텍스트 라벨은 #mapLabelOverlay 레이아웃 엔진이 배치합니다. */
function buildFallbackRingsSVG() {
  let out = '';
  const cosLat = Math.cos(KUV_ORIGIN.lat * Math.PI / 180) || 1;
  [50, 100, 150].forEach((nm) => {
    const rKm = nm * 1.852;
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const lat = KUV_ORIGIN.lat + (rKm / 111.32) * Math.sin(a);
      const lon = KUV_ORIGIN.lon + (rKm / (111.32 * cosLat)) * Math.cos(a);
      const p = MapEngine.project(lat, lon);
      pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    out += `<polyline points="${pts.join(' ')}" fill="none" stroke="rgba(56,189,248,.28)" stroke-width="1" stroke-dasharray="2 8"/>`;
  });
  return out;
}

function buildFallbackAirspaceSVG() {
  let out = '';
  const firPts = AIRSPACE_FIR.map(([lat, lon]) => {
    const p = MapEngine.project(lat, lon);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
  out += `<polygon points="${firPts}" fill="rgba(14,165,233,.022)" stroke="rgba(56,189,248,.22)" stroke-width="1" stroke-dasharray="2 8"/>`;

  TMA_CIRCLES.forEach((t) => {
    const cosLat = Math.cos(t.lat * Math.PI / 180) || 1;
    const pts = [];
    for (let i = 0; i <= 56; i++) {
      const a = (i / 56) * Math.PI * 2;
      const lat = t.lat + (t.rKm / 111.32) * Math.sin(a);
      const lon = t.lon + (t.rKm / (111.32 * cosLat)) * Math.cos(a);
      const p = MapEngine.project(lat, lon);
      pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    out += `<polygon points="${pts.join(' ')}" fill="rgba(56,189,248,.02)" stroke="rgba(96,165,250,.16)" stroke-width="1" stroke-dasharray="2 7"/>`;
  });

  ['ICN_CJU', 'GMP_CJU', 'ICN_PUS', 'KUV_CJU', 'CJU_PUS', 'ICN_NRT', 'ICN_KIX', 'GMP_KIX', 'PUS_KIX', 'ICN_PVG', 'GMP_PVG'].forEach((key) => {
    const pts = DEMO_ROUTES[key];
    if (!pts) return;
    const str = pts.map(([lat, lon]) => {
      const p = MapEngine.project(lat, lon);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');
    out += `<polyline points="${str}" fill="none" stroke="rgba(125,211,252,.11)" stroke-width=".9" stroke-dasharray="2 9"/>`;
  });

  return out;
}

/* --------------------------------------------------------------------------
   10. Backup vector map renderer
   -------------------------------------------------------------------------- */
function buildRingMeta(rings) {
  return rings.map((ring) => {
    let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
    for (const pt of ring) {
      if (!pt || pt.length < 2) continue;
      if (pt[0] < minLon) minLon = pt[0];
      if (pt[0] > maxLon) maxLon = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[1] > maxLat) maxLat = pt[1];
    }
    return { minLon, maxLon, minLat, maxLat };
  });
}
const MAP_LAND_META = buildRingMeta(MAP_LAND_RINGS);
const WORLD_LAND_META = buildRingMeta(WORLD_LAND_RINGS);
const REGION_LAND_META = buildRingMeta(REGION_LAND_RINGS);
const WORLD_BORDER_META = buildRingMeta(WORLD_BORDER_LINES);

let _backupSyncScheduled = false;
function scheduleBackupSync() {
  if (_backupSyncScheduled) return;
  _backupSyncScheduled = true;
  requestAnimationFrame(() => {
    _backupSyncScheduled = false;
    syncBackupMap();
  });
}

function formatLatLabel(lat, step) {
  const v = Math.abs(lat);
  return `${step < 1 ? v.toFixed(1) : v.toFixed(0)}°${lat >= 0 ? 'N' : 'S'}`;
}
function formatLonLabel(lon, step) {
  const n = normalizeLon(lon);
  const v = Math.abs(n);
  return `${step < 1 ? v.toFixed(1) : v.toFixed(0)}°${n >= 0 ? 'E' : 'W'}`;
}
/* 축소 단계별 위경도 그리드 간격 — 세계 전체에서도 선이 촘촘하지 않도록 */
function graticuleStep(zoom) {
  if (zoom < 2.9) return 30;
  if (zoom < 3.7) return 15;
  if (zoom < 4.5) return 10;
  if (zoom < 5.2) return 5;
  if (zoom < 7.0) return 1;
  if (zoom < 8.6) return 0.5;
  return 0.25;
}

function syncBackupMap() {
  const svg = document.getElementById('backupMap');
  if (!svg) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const grid = document.getElementById('mapGrid');
  const land = document.getElementById('mapLand');
  const glow = document.getElementById('mapCoastGlow');
  const borders = document.getElementById('mapBorders');
  const labels = document.getElementById('mapLabels');
  if (!grid || !land || !glow || !labels) return;

  const cam = getCamState();
  const zoom = cam.zoom;
  const worldW = 256 * Math.pow(2, zoom);
  const halfLonSpan = (W / 2) / worldW * 360;
  const centerLon = normalizeLon(cam.centerLon);
  const tl = { lat: worldYToLat(cam.cy - H / 2, zoom), lon: centerLon - halfLonSpan };
  const br = { lat: worldYToLat(cam.cy + H / 2, zoom), lon: centerLon + halfLonSpan };
  const minLat = Math.min(tl.lat, br.lat) - 0.8;
  const maxLat = Math.max(tl.lat, br.lat) + 0.8;
  const minLon = tl.lon - 0.8;
  const maxLon = br.lon + 0.8;

  /* Graticule — 격자선만 여기(z=1)에 그리고, 읽기 쉬운 경도·위도 눈금 텍스트는
     v2.2부터 z=6 라벨 오버레이가 하단 컨트롤 바 위로 띄워 배치합니다. */
  const step = graticuleStep(zoom);
  const gridLines = [];
  const startLat = Math.ceil(minLat / step) * step;
  for (let lat = startLat; lat <= maxLat + 1e-6; lat += step) {
    if (lat < -78 || lat > 80) continue;
    const y = latToWorldY(lat, zoom) - cam.cy + H / 2;
    if (y < -20 || y > H + 20) continue;
    gridLines.push(`<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}"/>`);
  }
  const startLon = Math.ceil((centerLon - halfLonSpan) / step) * step;
  for (let lon = startLon; lon <= centerLon + halfLonSpan + 1e-6; lon += step) {
    const x = W / 2 + (wrapLonDelta(centerLon, lon) / 360) * worldW;
    if (x < 24 || x > W - 16) continue;
    gridLines.push(`<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${H}"/>`);
  }
  grid.innerHTML = gridLines.join('');

  /* Land polygons
     ① 전 세계 대륙·주요 섬: Natural Earth 1:50m land 0.1° 단순화 (한반도 상세 패치 영역은 잘라낸 데이터)
     ② 한반도·동아시아 고해상도 패치: Natural Earth 1:10m — ① 위에 덧그려 확대 시 해안선 디테일 유지
     두 데이터는 108–150E / 20–52N 경계에서 정확히 맞물리므로, 그 절단선(사각 테두리)은
     해안선 스트로크·글로우에서 빼고 채움만 그립니다. */
  const DETAIL_BOXES = [
    { minLon: 108, maxLon: 150, minLat: 20, maxLat: 52 },   /* 한반도·동아시아 (MAP_LAND_RINGS) */
    { minLon: -10, maxLon: 10, minLat: 44, maxLat: 60 },    /* 런던·서유럽 */
    { minLon: -82, maxLon: -65, minLat: 34, maxLat: 48 },   /* 뉴욕·북미 동부 */
    { minLon: 94, maxLon: 108, minLat: 6, maxLat: 20 },     /* 방콕·동남아 */
  ];
  const epsEq = (a, b) => Math.abs(a - b) < 1e-6;
  const isDetailCutEdge = (a, b) => {
    for (let bi = 0; bi < DETAIL_BOXES.length; bi++) {
      const bx = DETAIL_BOXES[bi];
      const onMinLat = epsEq(a[1], bx.minLat) && epsEq(b[1], bx.minLat) && a[0] >= bx.minLon - 1e-6 && a[0] <= bx.maxLon + 1e-6 && b[0] >= bx.minLon - 1e-6 && b[0] <= bx.maxLon + 1e-6;
      const onMaxLat = epsEq(a[1], bx.maxLat) && epsEq(b[1], bx.maxLat) && a[0] >= bx.minLon - 1e-6 && a[0] <= bx.maxLon + 1e-6 && b[0] >= bx.minLon - 1e-6 && b[0] <= bx.maxLon + 1e-6;
      const onMinLon = epsEq(a[0], bx.minLon) && epsEq(b[0], bx.minLon) && a[1] >= bx.minLat - 1e-6 && a[1] <= bx.maxLat + 1e-6 && b[1] >= bx.minLat - 1e-6 && b[1] <= bx.maxLat + 1e-6;
      const onMaxLon = epsEq(a[0], bx.maxLon) && epsEq(b[0], bx.maxLon) && a[1] >= bx.minLat - 1e-6 && a[1] <= bx.maxLat + 1e-6 && b[1] >= bx.minLat - 1e-6 && b[1] <= bx.maxLat + 1e-6;
      if (onMinLat || onMaxLat || onMinLon || onMaxLon) return true;
    }
    return false;
  };
  const landPaths = [];
  const glowPaths = [];
  const appendLandRings = (rings, metas, opts) => {
    const minSpanPx = opts.minSpanPx || 0;
    const minGlowSpanPx = opts.minGlowSpanPx || 0;
    const coast = opts.coast !== false;
    for (let i = 0; i < rings.length; i++) {
      const meta = metas[i];
      if (meta.maxLat < minLat || meta.minLat > maxLat) continue;
      /* 경도 사본(k = -360 / 0 / +360) 중 화면 범위와 겹치는 것을 그린다.
         (포인트별 wrap 투영은 180° 이상 넓은 링—유라시아·남극—이 날짜변경선 반대편에서 가로로 찢어짐) */
      for (const k of [-360, 0, 360]) {
        if (!(meta.maxLon + k >= minLon && meta.minLon + k <= maxLon)) continue;
        let spanPx = Infinity;
        if (minSpanPx > 0 || minGlowSpanPx > 0) {
          /* 화면에서 1px 남짓인 초소형 섬은 생략(전 세계 축소 뷰 렌더링 비용 절감) */
          const wPx = (meta.maxLon - meta.minLon) / 360 * worldW;
          const hPx = Math.abs(latToWorldY(meta.minLat, zoom) - latToWorldY(meta.maxLat, zoom));
          spanPx = Math.max(wPx, hPx);
          if (spanPx < minSpanPx) continue;
        }
        const ring = rings[i];
        const n = ring.length;
        const px = new Array(n);
        const py = new Array(n);
        const lonShift = k - centerLon;
        let dFill = '';
        for (let j = 0; j < n; j++) {
          const pt = ring[j];
          const x = W / 2 + ((pt[0] + lonShift) / 360) * worldW;
          const y = latToWorldY(pt[1], zoom) - cam.cy + H / 2;
          px[j] = x; py[j] = y;
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          dFill += `${dFill ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        if (!dFill) continue;
        dFill += 'Z';
        let hasCut = false;
        if (coast) {
          let dCoast = '';
          let pen = false;
          for (let j = 0; j < n; j++) {
            const j2 = (j + 1) % n;
            if (isDetailCutEdge(ring[j], ring[j2])) { hasCut = true; pen = false; continue; }
            if (!Number.isFinite(px[j]) || !Number.isFinite(py[j]) || !Number.isFinite(px[j2]) || !Number.isFinite(py[j2])) { pen = false; continue; }
            if (!pen) { dCoast += `M${px[j].toFixed(1)} ${py[j].toFixed(1)}`; pen = true; }
            dCoast += `L${px[j2].toFixed(1)} ${py[j2].toFixed(1)}`;
          }
          if (hasCut) {
            /* 절단 경계에 닿은 링: 채움은 전체 링, 해안선 스트로크·글로우는 절단선을 뺀 구간만 */
            landPaths.push(`<path class="land-shape land-fill-only" d="${dFill}"/>`);
            if (dCoast) {
              landPaths.push(`<path class="land-coast" d="${dCoast}"/>`);
              if (spanPx >= minGlowSpanPx) glowPaths.push(`<path class="land-glow" d="${dCoast}"/>`);
            }
          } else {
            landPaths.push(`<path class="land-shape" d="${dFill}"/>`);
            if (spanPx >= minGlowSpanPx) glowPaths.push(`<path class="land-glow" d="${dFill}"/>`);
          }
        } else {
          landPaths.push(`<path class="land-shape land-fill-only" d="${dFill}"/>`);
        }
      }
    }
  };
  appendLandRings(WORLD_LAND_RINGS, WORLD_LAND_META, { minSpanPx: 1.4, minGlowSpanPx: 7 });
  /* 상세 패치(1:10m) — 축소 뷰에서는 화면에서 충분히 큰 섬·해안만 스트로크/글로우(초소형 섬까지 그리면 뭉개짐),
     프리셋 이상(zoom≥5.2)에서는 기존 1:10m 상세 해안선을 그대로 모두 그립니다. */
  const detailOpts = zoom >= 5.2 ? { minSpanPx: 0, minGlowSpanPx: 0 } : { minSpanPx: 2.2, minGlowSpanPx: 9 };
  appendLandRings(REGION_LAND_RINGS, REGION_LAND_META, detailOpts);
  appendLandRings(MAP_LAND_RINGS, MAP_LAND_META, detailOpts);
  land.innerHTML = landPaths.join('');
  glow.innerHTML = glowPaths.join('');

  /* 주요 국가 육지 경계선 — 전 세계·대륙 스케일에서만 얇고 은은하게, 확대하면 생략 */
  if (borders) {
    const borderPaths = [];
    if (zoom < 5.6) {
      for (let i = 0; i < WORLD_BORDER_LINES.length; i++) {
        const meta = WORLD_BORDER_META[i];
        if (meta.maxLat < minLat || meta.minLat > maxLat) continue;
        for (const k of [-360, 0, 360]) {
          if (!(meta.maxLon + k >= minLon && meta.minLon + k <= maxLon)) continue;
          const line = WORLD_BORDER_LINES[i];
          const lonShift = k - centerLon;
          let d = '';
          for (let j = 0; j < line.length; j++) {
            const pt = line[j];
            const x = W / 2 + ((pt[0] + lonShift) / 360) * worldW;
            const y = latToWorldY(pt[1], zoom) - cam.cy + H / 2;
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
            d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
          }
          if (d) borderPaths.push(`<path class="border-line" d="${d}"/>`);
        }
      }
    }
    borders.innerHTML = borderPaths.join('');
  }

  /* v2.2: 지명·도시·공항 배지·동심원/RDR/FIR·위경도 눈금 텍스트는 모두
     단일 SVG 오버레이(#mapLabelOverlay, z=6)에서 AABB 충돌 검사를 거쳐 배치합니다. */
  labels.innerHTML = '';
  syncLabelOverlay(cam);
}

/* --------------------------------------------------------------------------
   10b. v2.2 정적 지도 라벨 레이아웃 엔진 (단일 SVG 오버레이 · AABB 충돌 0)
   - 공항 배지 · 동심원 NM / RDR · KUV · KOREA FIR · 지명 · 도시 · 위경도 눈금을
     모두 #mapLabelOverlay(z=6) 한 곳에서 화면 좌표 AABB 충돌 검사를 거쳐 배치합니다.
   - Leaflet 모드와 자체 벡터 엔진(fallback) 모드가 완전히 동일한 라벨 레이아웃을 공유합니다.
   - 배치 결과(AircraftCanvas._reservedStatic)는 콜사인 라벨(z=7) 배치가 예약 영역으로
     사용하므로 콜사인 ↔ 공항 배지 / 지명 / 동심원 라벨 충돌이 0이 됩니다.
   -------------------------------------------------------------------------- */
const LABEL_FONTS = {
  sans: '"Pretendard", "Noto Sans CJK KR", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
  mono: '"Noto Sans Mono CJK KR", "JetBrains Mono", "SFMono-Regular", "Cascadia Code", "Roboto Mono", ui-monospace, monospace',
};
const _labelMeasureCtx = { ctx: null };
function measureLabelWidth(text, size, weight, family, letterSpacingEm = 0) {
  if (!_labelMeasureCtx.ctx) {
    _labelMeasureCtx.ctx = document.createElement('canvas').getContext('2d');
  }
  const mctx = _labelMeasureCtx.ctx;
  mctx.font = `${weight} ${size}px ${family}`;
  const str = String(text);
  let w = mctx.measureText(str).width;
  if (letterSpacingEm && str.length > 1) w += letterSpacingEm * size * (str.length - 1);
  return w;
}

const LABEL_SIDE_ORDER = ['right', 'left', 'top', 'bottom', 'top-right', 'top-left', 'bottom-right', 'bottom-left'];
const AIRPORT_TAG_ORDER = ['ICN', 'GMP', 'CJU', 'PUS', 'KUV', 'TAE', 'KWJ', 'HND', 'NRT', 'KIX', 'PEK', 'PVG', 'HKG', 'TPE', 'BKK', 'SIN', 'DXB', 'LHR', 'CDG', 'FRA', 'JFK', 'LAX', 'SFO', 'ORD', 'SYD'];
/* 공항별 선호 방향(첫 후보). 충돌하면 LABEL_SIDE_ORDER의 나머지 방향을 차례로 시도합니다. */
const AIRPORT_PREF_SIDES = {
  ICN: ['left', 'top-left', 'bottom-left', 'top', 'bottom'],
  GMP: ['top', 'left', 'top-left', 'right', 'bottom'],
  CJU: ['bottom', 'left', 'right', 'bottom-left', 'bottom-right', 'top'],
  PUS: ['bottom-right', 'bottom', 'right', 'top-right', 'left'],
  KUV: ['left', 'bottom-left', 'bottom', 'top-left', 'top'],
  TAE: ['right', 'top-right', 'bottom-right', 'top', 'left'],
  KWJ: ['left', 'bottom-left', 'bottom', 'top-left', 'top'],
  HND: ['right', 'top-right', 'bottom-right', 'top', 'left'],
  NRT: ['right', 'top-right', 'bottom-right', 'top', 'left'],
  KIX: ['bottom', 'left', 'right', 'bottom-left', 'bottom-right'],
  PEK: ['left', 'top-left', 'top', 'right', 'bottom'],
  PVG: ['right', 'top-right', 'bottom-right', 'top', 'left'],
  HKG: ['left', 'bottom-left', 'bottom', 'right', 'top'],
  TPE: ['right', 'top-right', 'bottom-right', 'top', 'left'],
  BKK: ['right', 'bottom-right', 'top-right', 'left', 'top'],
  SIN: ['right', 'bottom-right', 'top-right', 'left', 'top'],
  DXB: ['left', 'top-left', 'bottom-left', 'right', 'bottom'],
  LHR: ['left', 'top-left', 'bottom-left', 'top', 'right'],
  CDG: ['right', 'bottom-right', 'top-right', 'left', 'top'],
  FRA: ['right', 'bottom-right', 'top-right', 'left', 'top'],
  JFK: ['right', 'top-right', 'bottom-right', 'left', 'top'],
  LAX: ['left', 'bottom-left', 'top-left', 'right', 'bottom'],
  SFO: ['left', 'top-left', 'bottom-left', 'right', 'bottom'],
  ORD: ['left', 'bottom-left', 'top-left', 'right', 'top'],
  SYD: ['right', 'top-right', 'bottom-right', 'left', 'top'],
};
/* 동심원 라벨 후보 각도(도): 북쪽(90°)에서 시작해 좌우로 번갈아 10° 간격 — 어느 각도에서든 빈 자리를 찾도록 36개 */
const RING_LABEL_ANGLES = (() => {
  const out = [];
  for (let i = 0; i < 36; i++) {
    const step = Math.ceil(i / 2) * 10;
    out.push(((90 + (i % 2 ? step : -step)) % 360 + 360) % 360);
  }
  return out;
})();
const FIR_LABEL_ANCHORS = [[39.02, 130.25], [38.25, 131.15], [37.35, 131.75], [36.35, 132.25], [38.65, 128.85], [37.1, 130.95]];

function labelBox(x1, y1, x2, y2) { return { x1, y1, x2, y2 }; }
function labelBoxesOverlap(a, b, pad = 0) {
  return a.x1 < b.x2 + pad && a.x2 > b.x1 - pad && a.y1 < b.y2 + pad && a.y2 > b.y1 - pad;
}
function labelBoxInside(box, bounds) {
  return box.x1 >= bounds.x1 && box.x2 <= bounds.x2 && box.y1 >= bounds.y1 && box.y2 <= bounds.y2;
}
function labelBoxPad(box, pad) { return { x1: box.x1 - pad, y1: box.y1 - pad, x2: box.x2 + pad, y2: box.y2 + pad }; }

/* 텍스트 앵커 기준 AABB (baseline 기준 ascent/descent 근사) */
function textLabelBox(x, baseline, anchor, width, fontSize) {
  const x1 = anchor === 'middle' ? x - width / 2 : (anchor === 'end' ? x - width : x);
  return { x1, y1: baseline - fontSize * 0.84, x2: x1 + width, y2: baseline + fontSize * 0.26 };
}

/* 공항 배지 위치 후보: 공항 좌표점에서 gap px 띄운 side 방향의 박스를 반환 */
function sideAnchoredBox(side, px, py, w, h, gap = 8) {
  const corner = gap * 0.55;
  switch (side) {
    case 'left': return labelBox(px - gap - w, py - h / 2, px - gap, py + h / 2);
    case 'top': return labelBox(px - w / 2, py - gap - h, px + w / 2, py - gap);
    case 'bottom': return labelBox(px - w / 2, py + gap, px + w / 2, py + gap + h);
    case 'top-right': return labelBox(px + corner, py - corner - h, px + corner + w, py - corner);
    case 'top-left': return labelBox(px - corner - w, py - corner - h, px - corner, py - corner);
    case 'bottom-right': return labelBox(px + corner, py + corner, px + corner + w, py + corner + h);
    case 'bottom-left': return labelBox(px - corner - w, py + corner, px - corner, py + corner + h);
    case 'right':
    default: return labelBox(px + gap, py - h / 2, px + gap + w, py + h / 2);
  }
}

/* 화면 UI 패널(허드·프리셋·하단 독·카드·모달 등)이 차지하는 영역 — 라벨이 그 뒤로 들어가지 않게 예약 */
function getUiReservedBoxes(force = false) {
  const now = performance.now();
  if (!force && state.uiBoxesCache && now - state.uiBoxesCache.at < 600) return state.uiBoxesCache.boxes;
  const boxes = [];
  const sels = ['.hud', '.presets', '.map-controls', '.bottom-dock', '.map-credit', '.safety-bar', '#flightCard', '#airportBoard', '#quickFilterPopover'];
  for (const sel of sels) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    boxes.push({ x1: r.left - 4, y1: r.top - 4, x2: r.right + 4, y2: r.bottom + 4, ui: sel });
  }
  state.uiBoxesCache = { at: now, boxes };
  return boxes;
}

let _labelOverlayScheduled = false;
function scheduleLabelOverlaySync() {
  if (_labelOverlayScheduled) return;
  _labelOverlayScheduled = true;
  requestAnimationFrame(() => {
    _labelOverlayScheduled = false;
    if (!state.booted && !state.mapReady) return;
    syncLabelOverlay();
  });
}

function syncLabelOverlay(camIn = null) {
  const overlay = document.getElementById('mapLabelOverlay');
  if (!overlay) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cam = camIn || getCamState();
  const zoom = cam.zoom;
  const worldW = 256 * Math.pow(2, zoom);
  const worldMode = zoom < 4.6;
  const detail = zoom >= CONFIG.DETAIL_ZOOM;
  const showAirports = Boolean(settings.airspace);
  const showRings = Boolean(settings.rings) && detail;
  const showAir = Boolean(settings.airspace) && detail;
  const bounds = { x1: 6, x2: W - 6, y1: 82, y2: H - 34 };

  const placed = [];        /* 패딩 포함 충돌 판정 박스 */
  const outRects = [];      /* 원본 지오메트리 박스 {kind,text,x1,y1,x2,y2} — 콜사인 예약 + QA */
  const html = [];

  const collides = (box, pad = 0) => {
    for (let i = 0; i < placed.length; i++) {
      if (labelBoxesOverlap(box, placed[i], pad)) return true;
    }
    return false;
  };
  const reserve = (box, pad = 2) => { placed.push(labelBoxPad(box, pad)); };
  const record = (kind, text, box) => { outRects.push({ kind, text, x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2 }); };

  /* 0) UI 패널 예약 */
  for (const ui of getUiReservedBoxes()) placed.push({ x1: ui.x1, y1: ui.y1, x2: ui.x2, y2: ui.y2 });

  /* 1) 선택 기체 라벨(z=7 콜사인 캔버스)이 차지할 영역을 먼저 예약 — 정적 라벨이 겹치지 않게 */
  const selAc = getSelectedAircraft();
  if (selAc && Number.isFinite(selAc.lat) && Number.isFinite(selAc.lon)) {
    const sp = camProject(selAc.lat, selAc.lon, cam);
    if (sp.x > -90 && sp.x < W + 90 && sp.y > -90 && sp.y < H + 90) {
      const selText = `${selAc.callsign} · ${getAltLabel(selAc)}`;
      const selW = measureLabelWidth(selText, 12, 700, LABEL_FONTS.mono) + 14;
      reserve(labelBox(sp.x - selW / 2, sp.y + 30 - 9, sp.x + selW / 2, sp.y + 30 + 9), 2);
    }
  }

  /* 1b) v2.3: 항공기 화면 좌표 — 눈금·공항 배지·도시 라벨이 항공기 실루엣과 겹치지 않도록 선계산 */
  const acPts = [];
  {
    const cxFrac = (cam.centerLon + 180) / 360;
    const yOff = H / 2 - cam.cy;
    for (const ac of state.aircraft) {
      if (!matchesQuickFilter(ac)) continue;
      let dx = ac._mx - cxFrac;
      dx -= Math.round(dx);
      const x = W / 2 + dx * worldW;
      if (x < -16 || x > W + 16) continue;
      const y = ac._my * worldW + yOff;
      if (y < -16 || y > H + 16) continue;
      acPts.push(x, y);
    }
  }
  const countAircraftIn = (box, margin = 5) => {
    let n = 0;
    const x1 = box.x1 - margin, x2 = box.x2 + margin, y1 = box.y1 - margin, y2 = box.y2 + margin;
    for (let i = 0; i < acPts.length; i += 2) {
      if (acPts[i] >= x1 && acPts[i] <= x2 && acPts[i + 1] >= y1 && acPts[i + 1] <= y2) n++;
    }
    return n;
  };

  /* 2) 위경도 눈금 — 경도 눈금은 하단 컨트롤 바(독) 위로 띄워 배치 */
  const step = graticuleStep(zoom);
  const worldMapH = 256 * Math.pow(2, zoom);
  const halfLonSpan = (W / 2) / worldW * 360;
  const centerLon = normalizeLon(cam.centerLon);
  const tlLat = worldYToLat(cam.cy - H / 2, zoom);
  const brLat = worldYToLat(cam.cy + H / 2, zoom);
  const minLat = Math.min(tlLat, brLat) - 0.8;
  const maxLat = Math.max(tlLat, brLat) + 0.8;
  const dockEl = document.querySelector('.bottom-dock');
  const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
  const lonLabelY = Math.max(132, (dockRect && dockRect.height > 2 ? dockRect.top : H - 60) - 10);
  const gridFs = 9.5;
  const gridWeight = 500;
  const gridLs = 0.04;
  const startLat = Math.ceil(minLat / step) * step;
  for (let lat = startLat; lat <= maxLat + 1e-6; lat += step) {
    if (lat < -78 || lat > 80) continue;
    const y = latToWorldY(lat, zoom) - cam.cy + H / 2;
    if (y < bounds.y1 + 14 || y > bounds.y2 - 4) continue;
    const text = formatLatLabel(lat, step);
    const tw = measureLabelWidth(text, gridFs, gridWeight, LABEL_FONTS.mono, gridLs);
    const baseline = y - 4;
    const box = textLabelBox(14, baseline, 'start', tw, gridFs);
    if (!labelBoxInside(box, bounds) || collides(box, 2)) continue;
    if (countAircraftIn(box, 8) > 0) continue; /* v2.3: 항공기 실루엣이 위도 눈금을 덮지 않도록 회피 */
    reserve(box, 2);
    record('grid', text, box);
    html.push(`<text class="grid-label" data-kind="grid" data-label="${escapeAttr(text)}" x="14" y="${baseline.toFixed(1)}">${escapeHtml(text)}</text>`);
  }
  if (zoom < 7.6) {
    const startLon = Math.ceil((centerLon - halfLonSpan) / step) * step;
    for (let lon = startLon; lon <= centerLon + halfLonSpan + 1e-6; lon += step) {
      const x = W / 2 + (wrapLonDelta(centerLon, lon) / 360) * worldW;
      if (x < 30 || x > W - 30) continue;
      const text = formatLonLabel(lon, step);
      const tw = measureLabelWidth(text, gridFs, gridWeight, LABEL_FONTS.mono, gridLs);
      const box = textLabelBox(x, lonLabelY, 'middle', tw, gridFs);
      if (!labelBoxInside(box, bounds) || collides(box, 2)) continue;
      if (countAircraftIn(box, 6) > 0) continue; /* v2.3: 항공기 실루엣이 경도 눈금을 덮지 않도록 회피 */
      reserve(box, 2);
      record('grid', text, box);
      html.push(`<text class="grid-label" data-kind="grid" data-label="${escapeAttr(text)}" x="${x.toFixed(1)}" y="${lonLabelY.toFixed(1)}" text-anchor="middle">${escapeHtml(text)}</text>`);
    }
  }

  /* 3) 공항 배지 (공역·공항 토글 켜진 상태)
        zoom ≥ 4.0: 코드+이름 배지 / 3.4~4.0: 허브 공항 점만 / 그 미만: 숨김 */
  if (showAirports) {
    const tagZoom = zoom >= CONFIG.AIRPORT_TAG_MIN_ZOOM;
    const dotZoom = zoom >= CONFIG.AIRPORT_DOT_MIN_ZOOM && !tagZoom;
    if (tagZoom || dotZoom) {
      const ordered = [];
      for (const code of AIRPORT_TAG_ORDER) if (AIRPORTS_BY_CODE[code]) ordered.push(AIRPORTS_BY_CODE[code]);
      for (const apt of AIRPORTS) if (!AIRPORT_TAG_ORDER.includes(apt.code)) ordered.push(apt);
      for (const apt of ordered) {
        const p = camProject(apt.lat, apt.lon, cam);
        if (p.x < -70 || p.x > W + 70 || p.y < 60 || p.y > H + 20) continue;
        if (dotZoom) {
          if (!apt.hub) continue;
          const cls = `apt-dot ${apt.region === 'global' ? 'global-apt' : 'kr-apt'} ${apt.home ? 'home' : ''}`;
          html.push(`<circle class="${cls}" data-kind="aptdot" data-label="${escapeAttr(apt.code)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2"/>`);
          continue;
        }
        const codeW = measureLabelWidth(apt.code, 8.5, 700, LABEL_FONTS.mono, 0.04);
        const nameW = measureLabelWidth(apt.name, 8, 500, LABEL_FONTS.sans, 0);
        const w = Math.ceil(24 + codeW + nameW);
        const h = 16;
        const prefs = (AIRPORT_PREF_SIDES[apt.code] || LABEL_SIDE_ORDER).slice();
        for (const side of LABEL_SIDE_ORDER) if (!prefs.includes(side)) prefs.push(side);
        let chosen = null;
        /* v2.3: 간격 8→16→26px 로 후보를 넓혀 항공기·다른 배지와 겹치지 않는 자리를 먼저 찾음 */
        for (const gap of [8, 16, 26]) {
          for (const side of prefs) {
            const box = sideAnchoredBox(side, p.x, p.y, w, h, gap);
            if (!labelBoxInside(box, bounds)) continue;
            if (collides(box, 3)) continue;
            if (countAircraftIn(box, 9) > 0) continue; /* v2.3: 항공기 실루엣 위에 공항 배지가 깔리지 않도록 */
            chosen = box;
            break;
          }
          if (chosen) break;
        }
        if (!chosen) {
          /* 배지가 들어갈 자리가 없으면 점만 표시 */
          html.push(`<circle class="apt-dot ${apt.region === 'global' ? 'global-apt' : 'kr-apt'} ${apt.home ? 'home' : ''}" data-kind="aptdot" data-label="${escapeAttr(apt.code)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2"/>`);
          reserve(labelBox(p.x - 3, p.y - 3, p.x + 3, p.y + 3), 1);
          continue;
        }
        const tx = chosen.x1;
        const ty = chosen.y1;
        const regionCls = apt.region === 'global' ? 'global-apt' : 'kr-apt';
        const cls = `airport-tag apt-${apt.code} ${regionCls} ${apt.home ? 'home' : ''}`;
        const labelText = `${apt.code} ${apt.name}`;
        html.push(`<g class="${cls}" data-code="${escapeAttr(apt.code)}" data-kind="airport" data-label="${escapeAttr(labelText)}" data-testid="airport-tag-${escapeAttr(apt.code)}" role="button" tabindex="0" aria-label="${escapeAttr(labelText)} 공항 주변 교통 보기">`
          + `<rect class="airport-tag-bg" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${w}" height="${h}" rx="${h / 2}"/>`
          + `<circle class="airport-pip" cx="${(tx + 10).toFixed(1)}" cy="${(ty + h / 2).toFixed(1)}" r="2.5"/>`
          + `<text class="apt-code" x="${(tx + 17).toFixed(1)}" y="${(ty + h / 2 + 3.0).toFixed(1)}">${escapeHtml(apt.code)}</text>`
          + `<text class="apt-name" x="${(tx + 17 + codeW + 4).toFixed(1)}" y="${(ty + h / 2 + 2.85).toFixed(1)}">${escapeHtml(apt.name)}</text>`
          + `</g>`);
        reserve(chosen, 2);
        record('airport', labelText, chosen);
      }
    }
  }

  /* 4) 한반도 상세(zoom ≥ 5.2): RDR · KUV / 50·100·150 NM 동심원 라벨 / KOREA FIR · 개략 */
  const kuvPt = camProject(KUV_ORIGIN.lat, KUV_ORIGIN.lon, cam);

  if (showRings && kuvPt.x > -200 && kuvPt.x < W + 200 && kuvPt.y > -200 && kuvPt.y < H + 200) {
    /* RDR · KUV */
    const rdrText = 'RDR · KUV';
    const rdrTw = measureLabelWidth(rdrText, 8, 600, LABEL_FONTS.mono, 0.03);
    const rdrW = Math.ceil(22.5 + rdrTw);
    const rdrH = 14;
    let rdrBox = null;
    for (const gap of [7, 18, 30]) {
      for (const side of ['right', 'top-right', 'bottom-right', 'top', 'bottom', 'left', 'top-left', 'bottom-left']) {
        const box = sideAnchoredBox(side, kuvPt.x, kuvPt.y, rdrW, rdrH, gap);
        if (!labelBoxInside(box, bounds) || collides(box, 3)) continue;
        if (countAircraftIn(box, 6) > 0) continue; /* v2.3: 항공기 실루엣 위에 RDR·KUV 태그가 깔리지 않도록 */
        rdrBox = box;
        break;
      }
      if (rdrBox) break;
    }
    if (rdrBox) {
      const rx0 = rdrBox.x1, ry0 = rdrBox.y1;
      html.push(`<g class="radar-origin-tag" data-kind="origin" data-label="RDR · KUV">`
        + `<rect class="radar-origin-bg" x="${rx0.toFixed(1)}" y="${ry0.toFixed(1)}" width="${rdrW}" height="${rdrH}" rx="${rdrH / 2}"/>`
        + `<circle class="radar-origin-dot" cx="${(rx0 + 10).toFixed(1)}" cy="${(ry0 + rdrH / 2).toFixed(1)}" r="2.5"/>`
        + `<text class="radar-origin-text" x="${(rx0 + 16.5).toFixed(1)}" y="${(ry0 + rdrH / 2 + 2.9).toFixed(1)}">RDR · KUV</text>`
        + `</g>`);
      reserve(rdrBox, 2);
      record('origin', rdrText, rdrBox);
    }
    /* 50 / 100 / 150 NM — 동심원 위 후보 각도(36개) × 반경 방향 오프셋 중 충돌 0 · 항공기 아이콘과
       겹치지 않는 자리를 선택. 화면상 반지름이 40px 미만(축소 뷰)이면 중심부 혼잡을 피해 라벨을 생략합니다. */
    const cosLatKuv = Math.cos(KUV_ORIGIN.lat * Math.PI / 180) || 1;
    [150, 100, 50].forEach((nm) => {
      const rKm = nm * 1.852;
      const text = `${nm} NM · ${Math.round(rKm)} km`;
      const tw = measureLabelWidth(text, 8, 500, LABEL_FONTS.mono, 0.04);
      const w = Math.ceil(tw + 12);
      const h = 14;
      const northP = camProject(KUV_ORIGIN.lat + rKm / 111.32, KUV_ORIGIN.lon, cam);
      const pxRadius = Math.abs(northP.y - kuvPt.y);
      if (pxRadius < 40) return;
      const candidates = [];
      for (let ai = 0; ai < RING_LABEL_ANGLES.length; ai++) {
        const a = RING_LABEL_ANGLES[ai] * Math.PI / 180;
        const lat = KUV_ORIGIN.lat + (rKm / 111.32) * Math.sin(a);
        const lon = KUV_ORIGIN.lon + (rKm / (111.32 * cosLatKuv)) * Math.cos(a);
        const p = camProject(lat, lon, cam);
        const vx = p.x - kuvPt.x, vy = p.y - kuvPt.y;
        const vn = Math.hypot(vx, vy) || 1;
        for (const shift of [0, 13, -13]) {
          const cx = p.x + (vx / vn) * shift;
          const cy = p.y + (vy / vn) * shift;
          const box = labelBox(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
          if (!labelBoxInside(box, bounds) || collides(box, 2)) continue;
          const acHits = countAircraftIn(box, 6);
          candidates.push({ box, acHits, order: ai * 3 + (shift === 0 ? 0 : (shift > 0 ? 1 : 2)) });
          break;
        }
        if (candidates.length && candidates[candidates.length - 1].acHits === 0 && candidates[candidates.length - 1].order === ai * 3) break;
      }
      if (!candidates.length) return;
      candidates.sort((a, b) => (a.acHits - b.acHits) || (a.order - b.order));
      const pick = candidates[0];
      const bx0 = pick.box.x1, by0 = pick.box.y1;
      html.push(`<g class="ring-label-tag" data-kind="ring" data-label="${escapeAttr(text)}">`
        + `<rect class="ring-label-bg" x="${bx0.toFixed(1)}" y="${by0.toFixed(1)}" width="${w}" height="${h}" rx="${h / 2}"/>`
        + `<text class="ring-label-text" x="${(bx0 + w / 2).toFixed(1)}" y="${(by0 + h / 2 + 2.85).toFixed(1)}" text-anchor="middle">${escapeHtml(text)}</text>`
        + `</g>`);
      reserve(pick.box, 2);
      record('ring', text, pick.box);
    });
  }

  if (showAir) {
    const firText = 'KOREA FIR · 개략';
    const firFs = 8;
    const firW = measureLabelWidth(firText, firFs, 500, LABEL_FONTS.mono, 0.16) + 4;
    let placedFir = false;
    for (const [lat, lon] of FIR_LABEL_ANCHORS) {
      const p = camProject(lat, lon, cam);
      const box = textLabelBox(p.x, p.y, 'middle', firW, firFs);
      if (!labelBoxInside(box, bounds) || collides(box, 3)) continue;
      if (countAircraftIn(box, 4) > 0) continue;
      reserve(box, 2);
      record('fir', firText, box);
      html.push(`<text class="map-fir-label" data-kind="fir" data-label="${escapeAttr(firText)}" x="${p.x.toFixed(1)}" y="${(p.y + firFs * 0.3).toFixed(1)}" text-anchor="middle" style="font-size:${firFs}px">${escapeHtml(firText)}</text>`);
      placedFir = true;
      break;
    }
    if (!placedFir) { /* 자리가 없으면 생략 (라벨 충돌 0 우선) */ }
  }

  /* 5) 지명(대륙·국가·바다) → 도시 라벨 */
  const geoItems = worldMode ? MAP_WORLD_LABELS : MAP_LABELS;
  const labelFont = worldMode ? clamp(9.5 + (zoom - 1.5) * 1.9, 9.5, 15) : clamp(8.5 + (zoom - 5.0) * 1.65, 8, 18);
  for (const item of geoItems) {
    const p = camProject(item.lat, item.lon, cam);
    if (p.x < -40 || p.x > W + 40 || p.y < 60 || p.y > H - 20) continue;
    const size = labelFont * item.base;
    const isLand = item.cls.indexOf('land') >= 0;
    const isSmall = item.cls.indexOf('small') >= 0;
    const ls = isLand ? (isSmall ? 0.12 : 0.2) : 0.22;
    const weight = isLand ? 700 : 500;
    const tw = measureLabelWidth(item.text, size, weight, LABEL_FONTS.sans, ls);
    const box = textLabelBox(p.x, p.y, 'middle', tw, size);
    if (!labelBoxInside(box, bounds) || collides(box, 3)) continue;
    reserve(box, 3);
    record(isLand ? 'land' : 'sea', item.text, box);
    html.push(`<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" class="${item.cls}" data-kind="${isLand ? 'land' : 'sea'}" data-label="${escapeAttr(item.text)}" style="font-size:${size.toFixed(1)}px">${escapeHtml(item.text)}</text>`);
  }

  const citySize = worldMode ? clamp(8.2 + (zoom - 0.8) * 1.5, 8.2, 11) : clamp(7.8 + (zoom - 6.0) * 1.55, 7.8, 12.5);
  const cityList = worldMode ? MAP_WORLD_CITIES : MAP_CITIES;
  for (const city of cityList) {
    if (!worldMode) {
      if (city.rank === 1 && zoom < 6.0) continue;
      if (city.rank === 2 && zoom < 6.85) continue;
      if (city.rank === 3 && zoom < 7.6) continue;
    }
    const p = camProject(city.lat, city.lon, cam);
    if (p.x < 8 || p.x > W - 8 || p.y < bounds.y1 + 4 || p.y > bounds.y2 - 4) continue;
    const fs = worldMode ? citySize : (city.major ? citySize + 0.8 : (city.rank === 1 ? citySize : citySize - 0.5));
    const weight = city.major ? 700 : 500;
    const dotR = worldMode ? 1.8 : (city.major ? 2.1 : 1.5);
    const tw = measureLabelWidth(city.name, fs, weight, LABEL_FONTS.sans, 0.01) + 1;
    const candidates = [
      { anchor: 'start', x: p.x + 5, baseline: p.y + fs * 0.32 },
      { anchor: 'end', x: p.x - 5, baseline: p.y + fs * 0.32 },
      { anchor: 'middle', x: p.x, baseline: p.y - 4 },
      { anchor: 'middle', x: p.x, baseline: p.y + 4 + fs * 0.84 },
      { anchor: 'start', x: p.x + 4, baseline: p.y - 3 },
      { anchor: 'start', x: p.x + 4, baseline: p.y + 3 + fs * 0.84 },
      { anchor: 'end', x: p.x - 4, baseline: p.y - 3 },
      { anchor: 'end', x: p.x - 4, baseline: p.y + 3 + fs * 0.84 },
      /* v2.3: 항공기·배지를 피해 조금 더 멀리 붙는 후보 (12px 바깥 · 상하 14px) */
      { anchor: 'start', x: p.x + 12, baseline: p.y + fs * 0.32 },
      { anchor: 'end', x: p.x - 12, baseline: p.y + fs * 0.32 },
      { anchor: 'middle', x: p.x, baseline: p.y - 14 },
      { anchor: 'middle', x: p.x, baseline: p.y + 14 + fs * 0.84 },
    ];
    let placedCity = null;
    for (const cand of candidates) {
      const box = textLabelBox(cand.x, cand.baseline, cand.anchor, tw, fs);
      if (!labelBoxInside(box, bounds) || collides(box, 2)) continue;
      if (!worldMode && countAircraftIn(box, 5) > 0) continue; /* v2.3: 상세 뷰에서 항공기 위 도시 라벨 회피 */
      placedCity = { ...cand, box };
      break;
    }
    html.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${dotR}" class="map-city-dot" data-kind="citydot" data-label="${escapeAttr(city.name)}"/>`);
    if (!placedCity) continue;
    reserve(placedCity.box, 2);
    record('city', city.name, placedCity.box);
    html.push(`<text x="${placedCity.x.toFixed(1)}" y="${placedCity.baseline.toFixed(1)}" text-anchor="${placedCity.anchor}" class="map-city-label ${city.major ? 'major' : ''}" data-kind="city" data-label="${escapeAttr(city.name)}" style="font-size:${fs.toFixed(1)}px">${escapeHtml(city.name)}</text>`);
  }

  overlay.setAttribute('viewBox', `0 0 ${W} ${H}`);
  overlay.innerHTML = html.join('');
  AircraftCanvas._reservedStatic = outRects.map((r) => ({ x1: r.x1 - 3, y1: r.y1 - 3, x2: r.x2 + 3, y2: r.y2 + 3, kind: r.kind, text: r.text }));
  AircraftCanvas._staticLabels = outRects;
  AircraftCanvas._reservedAirports = outRects.filter((r) => r.kind === 'airport');
  state.lastLabelOverlaySync = performance.now();
}

/* --------------------------------------------------------------------------
   11. Fallback overlay scheduling
   -------------------------------------------------------------------------- */
let _overlayScheduled = false;
function scheduleOverlayUpdate() {
  if (_overlayScheduled) return;
  _overlayScheduled = true;
  requestAnimationFrame(() => {
    _overlayScheduled = false;
    if (MapEngine.mode === 'fallback') {
      MapEngine.renderFallbackOverlay();
      const sel = getSelectedAircraft();
      if (sel) MapEngine.drawTrail(sel, buildTrailPoints(sel));
    }
    declutterLabels();
  });
}

/* --------------------------------------------------------------------------
   12. Marker HTML / SVG aircraft silhouettes
   -------------------------------------------------------------------------- */
function buildMarkerHTML(ac, selected) {
  const color = getAircraftColor(ac);
  const kind = getAircraftKind(ac);
  const heading = Number.isFinite(ac.heading) ? ac.heading : 0;
  const classes = ['ac-marker'];
  if (selected) classes.push('is-selected');
  if (ac.emergency) classes.push('is-emergency');
  const altLabel = getAltLabel(ac);
  let svg;
  if (kind === 'prop') {
    svg = `<svg viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="4.2" r="3.4" fill="none" stroke="${color}" stroke-opacity=".5" stroke-width="1"/>
      <path d="M16 3.2c1.3 0 2.1 2.2 2.2 5.2h8.7l1.1 3.1h-9.5l-.4 8.1 4.1 3 .2 1.5-6.4-1.6-6.4 1.6.2-1.5 4.1-3-.4-8.1H3.9L5 8.4h8.8c.1-3 .9-5.2 2.2-5.2Z" fill="${color}" stroke="rgba(2,7,17,.85)" stroke-width="1.1" stroke-linejoin="round"/>
    </svg>`;
  } else if (kind === 'light') {
    svg = `<svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 5c1.1 0 1.8 2 1.9 4.5h9.2l.4 2.4h-9.5l-.3 6.5 3.4 2.6-.2 1.5-4.9-1.3-4.9 1.3-.2-1.5 3.4-2.6-.3-6.5H4.5l.4-2.4h9.2C14.2 7 14.9 5 16 5Z" fill="${color}" stroke="rgba(2,7,17,.85)" stroke-width="1.1" stroke-linejoin="round"/>
    </svg>`;
  } else {
    svg = `<svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 1.7c1.2 0 2 4 2.2 8.4l.3 3.6 10.9 6.5v2l-10.8-4.1-.5 7.4 4.5 3.3-.3 1.4-6.3-1.7-6.3 1.7-.3-1.4 4.5-3.3-.5-7.4L2.6 22.2v-2l10.9-6.5.3-3.6C14 5.7 14.8 1.7 16 1.7Z" fill="${color}" stroke="rgba(2,7,17,.88)" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M16 4.2v9.2" stroke="rgba(255,255,255,.3)" stroke-width=".8" stroke-linecap="round"/>
    </svg>`;
  }
  return `<div class="${classes.join(' ')}" style="--ac-color:${color};--heading:${heading.toFixed(1)}deg" data-id="${escapeAttr(ac.id)}" data-callsign="${escapeAttr(ac.callsign)}">
    <span class="ac-ring ring-1"></span><span class="ac-ring ring-2"></span>
    <span class="ac-hit" aria-hidden="true"></span>
    <div class="ac-icon is-${kind}" aria-hidden="true">${svg}</div>
    <span class="ac-label"><b>${escapeHtml(ac.callsign)}</b><span>${escapeHtml(altLabel)}</span></span>
  </div>`;
}

/* --------------------------------------------------------------------------
   13. Selection, card, tracking, pickup
   -------------------------------------------------------------------------- */
function getSelectedAircraft() {
  if (!state.selectedId) return null;
  return state.aircraft.find((a) => a.id === state.selectedId) || null;
}

function getDesiredScreenPoint() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mobile = isMobileView();
  let x = W / 2;
  let y = H / 2;
  if (state.cardOpen) {
    if (mobile) {
      const sheetH = Math.min(H * 0.52, 430);
      y = Math.max(185, (146 + (H - sheetH - 20)) / 2);
    } else {
      const leftCovered = 392;
      x = W > 960 ? (leftCovered + (W - 16)) / 2 : W * 0.62;
    }
  }
  return { x, y };
}

function getOffsetCenterForAircraft(ac, z) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const p = { x: lonToWorldX(ac.lon, z), y: latToWorldY(ac.lat, z) };
  const d = getDesiredScreenPoint();
  return {
    lat: worldYToLat(p.y + H / 2 - d.y, z),
    lon: worldXToLon(p.x + W / 2 - d.x, z),
  };
}

function focusOnAircraft(ac, zoom, animate = true) {
  if (!ac) return;
  const z = clamp(zoom === null || zoom === undefined ? MapEngine.getZoom() : zoom, CONFIG.MIN_ZOOM, CONFIG.MAX_ZOOM);
  const c = getOffsetCenterForAircraft(ac, z);
  MapEngine.setView([c.lat, c.lon], z, animate);
}

function trackSelectedCamera(animate = false) {
  const ac = getSelectedAircraft();
  if (!ac) return;
  const z = MapEngine.getZoom();
  /* Leaflet의 setView는 픽셀 원점을 정수로 반올림해 초당 1px 미만의 미세 이동이
     뚝뚝 끊깁니다. 추적 중에는 panBy로 소수점 픽셀까지 부드럽게 따라갑니다. */
  if (MapEngine.mode === 'leaflet' && MapEngine.map && !animate) {
    const p = MapEngine.project(ac.lat, ac.lon);
    const d = getDesiredScreenPoint();
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (Math.hypot(dx, dy) > 150) {
      const c = getOffsetCenterForAircraft(ac, z);
      MapEngine.map.setView([c.lat, c.lon], z, { animate: false });
    } else if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08) {
      MapEngine.map.panBy([dx, dy], { animate: false });
    }
    return;
  }
  const c = getOffsetCenterForAircraft(ac, z);
  MapEngine.setView([c.lat, c.lon], z, animate);
}

function ensureSelectedVisible() {
  const ac = getSelectedAircraft();
  if (!ac) return;
  const p = MapEngine.project(ac.lat, ac.lon);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mobile = isMobileView();
  let ok;
  if (mobile) {
    const sheetTop = H - Math.min(H * 0.52, 400) - 46;
    ok = p.x > 34 && p.x < W - 34 && p.y > 150 && p.y < sheetTop;
  } else {
    ok = p.x > 408 && p.x < W - 28 && p.y > 84 && p.y < H - 78;
  }
  if (!ok) focusOnAircraft(ac, MapEngine.getZoom(), true);
}

function selectAircraft(id, opts = {}) {
  const { focus = false, source = 'ui' } = opts;
  const ac = state.aircraft.find((a) => a.id === id);
  if (!ac) return;
  clearFiltersForAircraft(ac);
  const prevId = state.selectedId;
  if (prevId === id) {
    if (!state.cardOpen) openCardFrame();
    if (focus) {
      setPresetActive(null);
      focusOnAircraft(ac, Math.min(CONFIG.MAX_ZOOM, Math.max(MapEngine.getZoom(), isMobileView() ? 7.2 : 7.35)), true);
    }
    return;
  }
  if (!ac.isDemo && (!Array.isArray(ac.trail) || !ac.trail.length)) {
    ac.trail = [{ lat: ac.lat, lon: ac.lon, altFt: ac.altFt, t: Date.now() }];
  }
  state.selectedId = id;
  state.cardOpen = true;
  state.cardCollapsed = false;
  state.tracking = false;
  state.pickupOpen = false;
  state.pickupAirport = null;
  state.pickupOptionsKey = '';
  state.lastProfileUpdate = 0;
  document.body.classList.add('card-open');
  document.body.classList.remove('card-collapsed');
  if (els.flightCard) {
    els.flightCard.classList.remove('collapsed');
    els.flightCard.setAttribute('aria-hidden', 'false');
  }
  const handle = state.markers.get(id);
  if (handle) MapEngine.refreshAircraftMarker(handle, ac, true);
  applyMarkerFilterVisibility(id);
  if (els.pickupPanel) {
    els.pickupPanel.classList.remove('open');
    els.pickupPanel.setAttribute('aria-hidden', 'true');
  }
  if (els.pickupBtn) els.pickupBtn.setAttribute('aria-expanded', 'false');
  updateTrackUi();
  renderCard(true);
  updateTrailForSelection(true);
  if (focus) {
    setPresetActive(null);
    const z = Math.min(CONFIG.MAX_ZOOM, Math.max(MapEngine.getZoom(), isMobileView() ? 7.2 : 7.35));
    focusOnAircraft(ac, z, true);
  } else {
    requestAnimationFrame(ensureSelectedVisible);
  }
  declutterLabels();
  /* v2.2: 선택 배지(z=7) 영역을 피해 정적 라벨을 다시 배치 */
  state.uiBoxesCache = null;
  scheduleLabelOverlaySync();
  if (source === 'search') hideSearchResults();
}

function openCardFrame() {
  state.cardOpen = true;
  state.cardCollapsed = false;
  document.body.classList.add('card-open');
  if (els.flightCard) {
    els.flightCard.classList.remove('collapsed');
    els.flightCard.setAttribute('aria-hidden', 'false');
  }
  renderCard(true);
}

function deselectAircraft() {
  const prevId = state.selectedId;
  state.selectedId = null;
  state.tracking = false;
  state.cardOpen = false;
  state.cardCollapsed = false;
  state.pickupOpen = false;
  state.pickupAirport = null;
  state.pickupOptionsKey = '';
  state.lastTrailPoints = [];
  document.body.classList.remove('card-open', 'card-collapsed');
  if (els.flightCard) {
    els.flightCard.setAttribute('aria-hidden', 'true');
    els.flightCard.classList.remove('collapsed');
  }
  if (els.pickupPanel) {
    els.pickupPanel.classList.remove('open');
    els.pickupPanel.setAttribute('aria-hidden', 'true');
  }
  if (els.pickupBtn) els.pickupBtn.setAttribute('aria-expanded', 'false');
  updateTrackUi();
  if (prevId) {
    const oldAc = state.aircraft.find((a) => a.id === prevId);
    const oldHandle = state.markers.get(prevId);
    if (oldAc && oldHandle) MapEngine.refreshAircraftMarker(oldHandle, oldAc, false);
  }
  MapEngine.clearTrail();
  declutterLabels();
  state.uiBoxesCache = null;
  scheduleLabelOverlaySync();
}

function updateTrackUi() {
  if (!els.trackBtn) return;
  els.trackBtn.classList.toggle('active', state.tracking);
  els.trackBtn.setAttribute('aria-pressed', String(state.tracking));
  if (els.trackBtnLabel) els.trackBtnLabel.textContent = state.tracking ? '추적 중' : '추적 고정';
}

function toggleTracking(force) {
  if (!getSelectedAircraft()) return;
  const next = typeof force === 'boolean' ? force : !state.tracking;
  state.tracking = next;
  updateTrackUi();
  if (state.tracking) {
    setPresetActive(null);
    if (MapEngine.mode === 'leaflet' && MapEngine.map && typeof MapEngine.map.stop === 'function') {
      MapEngine.map.stop();
    }
    state.lastTrackMove = performance.now();
    trackSelectedCamera(false);
  }
}

function onUserDrag() {
  if (state.tracking) {
    state.tracking = false;
    updateTrackUi();
    showToast('지도를 직접 이동해 추적을 해제했습니다', 'amber');
  }
  setPresetActive(null);
}

/* ---- card rendering ---- */
function setTextIfChanged(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function renderCard(force = false) {
  const ac = getSelectedAircraft();
  if (!ac) return;
  const airline = getAirlineInfo(ac.callsign);
  setTextIfChanged(els.cardCallsign, ac.callsign || '미확인');
  let airlineText;
  if (airline.known) airlineText = `${airline.ko} · ${airline.en}`;
  else if (ac.country) airlineText = `${ac.country}${airline.code ? ` · ${airline.code}` : ''}`;
  else airlineText = airline.code ? `항공사 미확인 · ${airline.code}` : '항공사 미확인';
  setTextIfChanged(els.cardAirline, airlineText);
  if (els.cardAirlineDot) els.cardAirlineDot.style.setProperty('--airline', airline.color || '#94A3B8');
  setTextIfChanged(els.cardType, getAircraftTypeLabel(ac));
  setTextIfChanged(els.cardReg, ac.reg ? `등록 ${ac.reg}` : '등록 미확인');
  setTextIfChanged(els.cardHex, ac.isDemo ? 'DEMO' : (ac.hex ? `HEX ${ac.hex.toUpperCase()}` : 'HEX 미확인'));
  const status = getFlightStatus(ac);
  if (els.cardStatus) {
    els.cardStatus.textContent = status.label;
    els.cardStatus.className = `status-pill ${status.cls}`;
  }
  updateCardLive(true);
  if (force && els.cardScroll) els.cardScroll.scrollTop = 0;
}

function setGaugeMain(el, text, isText = false, isUnknown = false) {
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-text', Boolean(isText));
  el.classList.toggle('is-unknown', Boolean(isUnknown));
}

function updateCardLive(force = false) {
  const ac = getSelectedAircraft();
  if (!ac) return;
  const now = performance.now();

  /* altitude */
  if (ac.onGround) {
    setGaugeMain(els.gAltMain, '지상', true, false);
    setTextIfChanged(els.gAltUnit, '');
    setTextIfChanged(els.gAltSub, '0 ft · 0 m · 지상');
  } else if (ac.altFt !== null && ac.altFt !== undefined && Number.isFinite(ac.altFt)) {
    setGaugeMain(els.gAltMain, formatNumber(ac.altFt), false, false);
    setTextIfChanged(els.gAltUnit, 'ft');
    setTextIfChanged(els.gAltSub, `${formatNumber(ac.altFt * 0.3048)} m`);
  } else {
    setGaugeMain(els.gAltMain, '—', false, true);
    setTextIfChanged(els.gAltUnit, 'ft');
    setTextIfChanged(els.gAltSub, '미확인');
  }

  /* speed (unit-aware, always both units shown) */
  const speed = formatSpeedParts(ac.speedKt, settings.unit);
  setGaugeMain(els.gSpdMain, speed.main, false, speed.unknown);
  setTextIfChanged(els.gSpdUnit, speed.unit);
  setTextIfChanged(els.gSpdSub, speed.sub);

  /* heading */
  const hdg = toFinite(ac.heading);
  if (hdg !== null) {
    const normalized = ((hdg % 360) + 360) % 360;
    setGaugeMain(els.gHdgMain, `${Math.round(normalized) % 360}°`, false, false);
    setTextIfChanged(els.gHdgUnit, '');
    setTextIfChanged(els.gHdgSub, headingSubLabel(normalized));
    if (els.compassNeedle) els.compassNeedle.setAttribute('transform', `rotate(${normalized.toFixed(1)} 50 50)`);
    setTextIfChanged(els.compassVal, `${Math.round(normalized) % 360}°`);
  } else {
    setGaugeMain(els.gHdgMain, '—', false, true);
    setTextIfChanged(els.gHdgUnit, '');
    setTextIfChanged(els.gHdgSub, '방위 미확인');
    if (els.compassNeedle) els.compassNeedle.setAttribute('transform', 'rotate(0 50 50)');
    setTextIfChanged(els.compassVal, '—');
  }

  /* vertical speed + trend badge */
  const vs = toFinite(ac.verticalFpm);
  if (ac.onGround) {
    setGaugeMain(els.gVsMain, '0', false, false);
    setTextIfChanged(els.gVsSub, 'ft/min · 지상');
    if (els.gVsBadge) { els.gVsBadge.textContent = '지상'; els.gVsBadge.className = 'vs-badge ground'; }
  } else if (vs !== null) {
    const abs = Math.abs(vs);
    const sign = vs > 0 ? '+' : (vs < 0 ? '−' : '');
    setGaugeMain(els.gVsMain, `${sign}${formatNumber(abs)}`, false, false);
    const ms = vs * 0.00508;
    const msSign = ms > 0 ? '+' : (ms < 0 ? '−' : '');
    setTextIfChanged(els.gVsSub, `ft/min · ${msSign}${Math.abs(ms).toFixed(1)} m/s`);
    let label = '수평', cls = 'level';
    if (vs > 150) { label = '상승'; cls = 'climb'; }
    else if (vs < -150) { label = '강하'; cls = 'descend'; }
    if (els.gVsBadge) { els.gVsBadge.textContent = label; els.gVsBadge.className = `vs-badge ${cls}`; }
  } else {
    setGaugeMain(els.gVsMain, '—', false, true);
    setTextIfChanged(els.gVsSub, '미확인');
    if (els.gVsBadge) { els.gVsBadge.textContent = '미확인'; els.gVsBadge.className = 'vs-badge unknown'; }
  }

  /* squawk */
  const sq = getSquawkNormalized(ac);
  setTextIfChanged(els.cardSquawk, sq || '미확인');
  let sqText = '정보 없음', sqCls = 'unknown';
  if (sq === '7500') { sqText = '하이재킹'; sqCls = 'emergency'; }
  else if (sq === '7600') { sqText = '통신 두절'; sqCls = 'emergency'; }
  else if (sq === '7700') { sqText = '비상'; sqCls = 'emergency'; }
  else if (sq) { sqText = '정상'; sqCls = 'normal'; }
  if (els.squawkState) {
    els.squawkState.textContent = sqText;
    els.squawkState.className = `squawk-state ${sqCls}`;
  }

  /* status pill */
  const status = getFlightStatus(ac);
  if (els.cardStatus) {
    setTextIfChanged(els.cardStatus, status.label);
    const cls = `status-pill ${status.cls}`;
    if (els.cardStatus.className !== cls) els.cardStatus.className = cls;
  }

  /* altitude profile (throttled unless forced) */
  if (force || now - state.lastProfileUpdate > 900) {
    state.lastProfileUpdate = now;
    updateProfile(ac);
  }

  /* pickup calculator */
  if (state.pickupOpen) updatePickupCalc();
}

function buildProfileSvg(points, color, opts = {}) {
  const list = Array.isArray(points) ? points : [];
  const valid = list
    .filter((p) => p && Number.isFinite(p.altFt))
    .map((p) => Number(p.altFt));
  if (valid.length < 2) {
    const collecting = Boolean(opts.collecting);
    const message = collecting ? '궤적 수집 중 · 갱신 2회부터 표시' : '프로파일 정보 없음';
    return {
      svg: `${collecting ? '<circle cx="13" cy="35" r="2.4" fill="#38BDF8" fill-opacity=".55"/><circle cx="13" cy="35" r="5.6" fill="none" stroke="#38BDF8" stroke-opacity=".26" stroke-width="1"/>' : ''}<text x="90" y="38" text-anchor="middle" fill="${collecting ? '#8EA6C4' : '#6F819B'}" font-size="7.8" font-family="Noto Sans CJK KR, sans-serif">${message}</text>`,
      min: null,
      max: null,
    };
  }
  const sample = valid.length > 24
    ? Array.from({ length: 24 }, (_, i) => valid[Math.round(i * (valid.length - 1) / 23)])
    : valid;
  const min = Math.min(...sample);
  const max = Math.max(...sample);
  const span = Math.max(500, max - min);
  const top = 8, bottom = 58, left = 4, right = 174;
  const coords = sample.map((alt, i) => {
    const x = left + (i / (sample.length - 1)) * (right - left);
    const y = bottom - ((alt - min) / span) * (bottom - top);
    return { x, y: clamp(y, top, bottom) };
  });
  const line = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  const first = coords[0];
  const area = `${line} L${last.x.toFixed(1)} 64 L${first.x.toFixed(1)} 64 Z`;
  const gradId = 'profileFillGrad';
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(String(color)) ? color : '#38BDF8';
  const svg = `<defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${safeColor}" stop-opacity=".32"/>
        <stop offset="100%" stop-color="${safeColor}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <line x1="4" y1="34" x2="176" y2="34" stroke="rgba(148,163,184,.11)" stroke-width=".8" stroke-dasharray="2 4"/>
    <path d="${area}" fill="url(#${gradId})"/>
    <path d="${line}" fill="none" stroke="${safeColor}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.7" fill="${safeColor}" stroke="#07101F" stroke-width="1"/>
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="5.2" fill="none" stroke="${safeColor}" stroke-opacity=".28" stroke-width="1"/>`;
  return { svg, min, max };
}

function updateProfile(ac) {
  if (!els.profileSvg) return;
  const pts = buildTrailPoints(ac);
  const color = getAircraftColor(ac);
  const collecting = !ac.isDemo && pts.length < 2;
  const built = buildProfileSvg(pts, color, { collecting });
  els.profileSvg.innerHTML = built.svg;
  setTextIfChanged(els.profileMin, built.min === null ? '—' : `${formatNumber(built.min)} ft`);
  setTextIfChanged(els.profileMax, built.max === null ? '—' : `${formatNumber(built.max)} ft`);
}

/* ---- pickup calculator ---- */
function sortAirportsByDistance(ac) {
  if (!ac) return [];
  return AIRPORTS.map((apt) => ({
    apt,
    distKm: haversineKm(ac.lat, ac.lon, apt.lat, apt.lon),
  })).filter((d) => d.distKm !== null && Number.isFinite(d.distKm)).sort((a, b) => a.distKm - b.distKm);
}

function buildPickupOptions(ac) {
  if (!els.pickupAirport) return;
  const dists = sortAirportsByDistance(ac);
  if (!dists.length) {
    els.pickupAirport.innerHTML = '<option value="">공항 정보 없음</option>';
    state.pickupAirport = null;
    return;
  }
  let current = state.pickupAirport;
  if (!current || !dists.some((d) => d.apt.code === current)) current = dists[0].apt.code;
  state.pickupAirport = current;
  state.pickupOptionsKey = `${ac.id}:${dists.map((d) => `${d.apt.code}-${Math.round(d.distKm / 20)}`).join(',')}`;
  els.pickupAirport.innerHTML = dists.map((d) => {
    const km = Math.round(d.distKm).toLocaleString('en-US');
    return `<option value="${escapeAttr(d.apt.code)}" ${d.apt.code === current ? 'selected' : ''}>${escapeHtml(d.apt.code)} ${escapeHtml(d.apt.name)} · ${km} km</option>`;
  }).join('');
}

function updatePickupCalc() {
  const ac = getSelectedAircraft();
  if (!ac || !state.pickupOpen) return;
  const dists = sortAirportsByDistance(ac);
  if (!dists.length) {
    setTextIfChanged(els.pickupDist, '—');
    setTextIfChanged(els.pickupEta, '—');
    setGaugeMain(els.pickupTime, '계산 불가', true, true);
    setTextIfChanged(els.pickupNote, '항공기 위치 정보를 확인할 수 없습니다');
    if (els.pickupNote) els.pickupNote.classList.add('warn');
    return;
  }
  const key = `${ac.id}:${dists.map((d) => `${d.apt.code}-${Math.round(d.distKm / 20)}`).join(',')}`;
  if (key !== state.pickupOptionsKey && document.activeElement !== els.pickupAirport) {
    buildPickupOptions(ac);
  }
  let chosen = dists.find((d) => d.apt.code === state.pickupAirport);
  if (!chosen) {
    chosen = dists[0];
    state.pickupAirport = chosen.apt.code;
    if (els.pickupAirport) els.pickupAirport.value = state.pickupAirport;
  }
  const distKm = chosen.distKm;
  setTextIfChanged(els.pickupDist, `${Math.round(distKm).toLocaleString('en-US')} km`);

  const speedKt = toFinite(ac.speedKt);
  let etaMin = null;
  if (ac.onGround) {
    etaMin = 0;
  } else if (speedKt !== null && speedKt > 25) {
    etaMin = distKm / (speedKt * 1.852) * 60;
  }

  if (etaMin === null || !Number.isFinite(etaMin)) {
    setTextIfChanged(els.pickupEta, '계산 불가');
    setGaugeMain(els.pickupTime, '계산 불가', true, true);
    setTextIfChanged(els.pickupNote, '속도 정보가 부족해 권장 출발 시각을 계산할 수 없습니다');
    if (els.pickupNote) els.pickupNote.classList.add('warn');
    return;
  }

  const now = Date.now();
  const buffer = state.pickupBuffer;
  const drive = state.pickupDrive;
  const arrival = now + etaMin * 60000;
  const pickupAt = arrival + buffer * 60000;
  const depart = now + (etaMin + buffer - drive) * 60000;

  setTextIfChanged(els.pickupEta, ac.onGround ? '지상' : (etaMin < 1 ? '<1분' : `약 ${Math.round(etaMin)}분`));
  setGaugeMain(els.pickupTime, formatKstTime(depart, false), false, false);

  const diffMin = Math.round((depart - now) / 60000);
  const pickupText = formatKstTime(pickupAt, false);
  let note;
  let warn = false;
  if (depart <= now) {
    note = `권장 시각이 지났습니다 · 지금 출발 (픽업 ${pickupText})`;
    warn = true;
  } else {
    note = `약 ${diffMin}분 후 출발 · 예상 픽업 ${pickupText}`;
  }
  if (els.pickupNote) {
    els.pickupNote.textContent = note;
    els.pickupNote.classList.toggle('warn', warn);
  }
}

function openPickup(open) {
  state.pickupOpen = Boolean(open);
  if (els.pickupPanel) {
    els.pickupPanel.classList.toggle('open', state.pickupOpen);
    els.pickupPanel.setAttribute('aria-hidden', String(!state.pickupOpen));
  }
  if (els.pickupBtn) els.pickupBtn.setAttribute('aria-expanded', String(state.pickupOpen));
  if (state.pickupOpen) {
    const ac = getSelectedAircraft();
    state.pickupAirport = null;
    state.pickupOptionsKey = '';
    if (ac) buildPickupOptions(ac);
    updatePickupCalc();
    if (els.pickupPanel) {
      // ensure the whole calculator panel is visible inside the card scroll area
      requestAnimationFrame(() => {
        if (!els.cardScroll) return;
        try {
          els.cardScroll.scrollTo({ top: els.cardScroll.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        } catch (e) {
          els.cardScroll.scrollTop = els.cardScroll.scrollHeight;
        }
      });
    }
  }
}

/* --------------------------------------------------------------------------
   14. Trails
   -------------------------------------------------------------------------- */
function buildTrailPoints(ac) {
  const pts = [];
  if (!ac) return pts;
  if (ac.isDemo) {
    const route = DEMO_ROUTE_PREP[ac.routeKey];
    if (!route) return pts;
    const span = 0.15;
    const p0 = Math.max(0, ac.progress - span);
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const p = p0 + (ac.progress - p0) * (i / steps);
      const pos = positionOnRoute(route, p);
      const alt = demoAlt(p, ac.cruiseAlt);
      if (Number.isFinite(pos.lat) && Number.isFinite(pos.lon)) pts.push({ lat: pos.lat, lon: pos.lon, altFt: alt });
    }
    if (pts.length) {
      const last = pts[pts.length - 1];
      last.lat = ac.lat; last.lon = ac.lon; last.altFt = ac.altFt;
    }
    return pts;
  }
  /* v2.1: LIVE는 실제로 폴링 때마다 누적한 최근 좌표·고도(trail, 최대 40점)만 사용합니다.
     수신 포인트가 1개일 때 속도·기수로 과거 궤적을 지어내지 않습니다. */
  const trailRaw = Array.isArray(ac.trail) ? ac.trail : (Array.isArray(ac.history) ? ac.history : []);
  const hist = trailRaw.filter((h) => h && Number.isFinite(h.lat) && Number.isFinite(h.lon));
  if (hist.length >= 1) {
    hist.slice(-40).forEach((h) => pts.push({ lat: h.lat, lon: h.lon, altFt: Number.isFinite(h.altFt) ? h.altFt : ac.altFt }));
    const last = pts[pts.length - 1];
    if (last && Number.isFinite(ac.lat) && Number.isFinite(ac.lon) && (Math.abs(last.lat - ac.lat) > 1e-6 || Math.abs(last.lon - ac.lon) > 1e-6)) {
      pts.push({ lat: ac.lat, lon: ac.lon, altFt: ac.altFt });
    } else if (last) {
      last.altFt = ac.altFt;
    }
    return pts.slice(-40);
  }
  return pts;
}

function updateTrailForSelection(force = false) {
  const ac = getSelectedAircraft();
  if (!ac) { MapEngine.clearTrail(); state.lastTrailPoints = []; return; }
  const pts = buildTrailPoints(ac);
  state.lastTrailPoints = pts;
  MapEngine.drawTrail(ac, pts);
}

/* --------------------------------------------------------------------------
   15. Marker rebuild / labels / filter
   -------------------------------------------------------------------------- */
/* v2.0: 항공기 마커는 DOM/SVG 대신 AircraftCanvas 가 매 프레임 직접 그립니다.
   아래 함수들은 기존 호출부(선택·필터·스냅샷 적용 등)와의 호환을 위해 남겨 둔
   가벼운 래퍼입니다. state.markers 는 항상 비어 있어 12,000대에서도 DOM 노드가
   생기지 않습니다. */
function clearAllMarkers() {
  state.markers.clear();
}

function rebuildMarkers() {
  /* 캔버스는 state.aircraft 를 매 프레임 다시 읽으므로 별도 재생성이 필요 없습니다. */
  state.markers.clear();
}

function applyMarkerFilterVisibility(id) {
  /* 캔버스 드로잉 루프가 state.filter 를 직접 적용합니다. */
}

function applyFilter() {
  /* 캔버스 드로잉 루프가 state.filter 를 직접 적용합니다. */
}

function updateMarkerLabels() {
  /* v2.0: 라벨은 AircraftCanvas._drawLabels 가 겹침 방지와 함께 직접 그립니다. */
}

function declutterLabels() {
  /* v2.0: 콜사인 라벨 겹침 정리는 캔버스 드로잉 루프 안에서 처리합니다. */
}

function applyFilterChange() {
  const sel = getSelectedAircraft();
  if (sel && !matchesFilter(sel)) deselectAircraft();
  applyFilter();
  updateCounts();
  declutterLabels();
  if (document.activeElement === els.searchInput && els.searchInput.value.trim()) renderSearchResults();
}

function setFilter(filter) {
  if (!['all', 'low', 'mid', 'cruise'].includes(filter)) return;
  state.filter = filter;
  applyFilterChange();
}

function setEmergencyOnly(next) {
  state.emergencyOnly = Boolean(next);
  applyFilterChange();
}

function setAirlineFilter(code) {
  const value = code ? String(code).trim().toUpperCase() : null;
  state.airlineFilter = value || null;
  applyFilterChange();
}

function setCountryFilter(country) {
  const value = country ? String(country).trim() : '';
  state.countryFilter = value || null;
  applyFilterChange();
}

function clearQuickFilters() {
  state.emergencyOnly = false;
  state.airlineFilter = null;
  state.countryFilter = null;
  applyFilterChange();
}

function airlineFilterLabel(code) {
  if (!code) return '';
  const info = AIRLINES[code];
  return info ? `${info.ko} ${code}` : code;
}

function buildQuickFilterOptions() {
  const airlineCounts = new Map();
  const countryCounts = new Map();
  for (const ac of state.aircraft) {
    const code = ac.airlineCode || extractAirlineCode(ac.callsign);
    if (code) airlineCounts.set(code, (airlineCounts.get(code) || 0) + 1);
    const country = (ac.country || '').trim();
    if (country) countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
  }
  const airlines = Array.from(airlineCounts.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1));
  const countries = Array.from(countryCounts.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1));

  if (state.airlineFilter && !airlineCounts.has(state.airlineFilter)) state.airlineFilter = null;
  if (state.countryFilter && !countryCounts.has(state.countryFilter)) state.countryFilter = null;

  if (els.airlineFilterSelect) {
    els.airlineFilterSelect.innerHTML = '<option value="">전체 항공사</option>' + airlines.map(([code, count]) =>
      `<option value="${escapeAttr(code)}">${escapeHtml(airlineFilterLabel(code))} · ${formatNumber(count)}대</option>`).join('');
    els.airlineFilterSelect.value = state.airlineFilter || '';
  }
  if (els.countryFilterSelect) {
    els.countryFilterSelect.innerHTML = '<option value="">전체 국가</option>' + (countries.length
      ? countries.map(([country, count]) => `<option value="${escapeAttr(country)}">${escapeHtml(country)} · ${formatNumber(count)}대</option>`).join('')
      : '<option value="" disabled>수신된 국가 정보가 없습니다</option>');
    els.countryFilterSelect.value = state.countryFilter || '';
  }

  const renderPicks = (container, entries, kind, labelFn) => {
    if (!container) return;
    container.innerHTML = entries.slice(0, 6).map(([value, count]) =>
      `<button type="button" class="quick-pick" data-kind="${kind}" data-value="${escapeAttr(value)}" title="${escapeAttr(labelFn(value))} · ${formatNumber(count)}대">${escapeHtml(labelFn(value))} <em>${formatNumber(count)}</em></button>`).join('');
  };
  renderPicks(els.airlineQuickPicks, airlines, 'airline', airlineFilterLabel);
  renderPicks(els.countryQuickPicks, countries, 'country', (v) => v);
  updateQuickFilterUi();
}

function updateQuickFilterUi(counts = null) {
  let emergencyBase = 0;
  if (counts && Number.isFinite(counts.emergencyBase)) emergencyBase = counts.emergencyBase;
  else for (const ac of state.aircraft) if (ac.emergency) emergencyBase++;
  if (els.emergencyCount) setTextIfChanged(els.emergencyCount, formatNumber(emergencyBase));
  if (els.emergencyFilterBtn) {
    els.emergencyFilterBtn.classList.toggle('active', state.emergencyOnly);
    els.emergencyFilterBtn.setAttribute('aria-pressed', String(state.emergencyOnly));
  }
  const quickCount = (state.airlineFilter ? 1 : 0) + (state.countryFilter ? 1 : 0);
  if (els.quickFilterBadge) {
    els.quickFilterBadge.hidden = quickCount === 0;
    els.quickFilterBadge.textContent = String(quickCount);
  }
  if (els.quickFilterBtn) {
    els.quickFilterBtn.classList.toggle('active', quickCount > 0 || state.quickOpen);
    els.quickFilterBtn.setAttribute('aria-expanded', String(state.quickOpen));
  }
  if (els.airlineFilterSelect) els.airlineFilterSelect.value = state.airlineFilter || '';
  if (els.countryFilterSelect) els.countryFilterSelect.value = state.countryFilter || '';
  const picks = $$('.quick-pick', els.quickFilterPopover || document);
  picks.forEach((btn) => {
    const active = btn.dataset.kind === 'airline'
      ? btn.dataset.value === state.airlineFilter
      : btn.dataset.value === state.countryFilter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  if (els.quickFilterSummary) {
    const parts = [];
    if (state.emergencyOnly) parts.push('비상 스쿼크만');
    if (state.airlineFilter) parts.push(`항공사 ${airlineFilterLabel(state.airlineFilter)}`);
    if (state.countryFilter) parts.push(`국가 ${state.countryFilter}`);
    els.quickFilterSummary.textContent = parts.length ? parts.join(' · ') : '필터 없음';
  }
}

function openQuickFilter(open) {
  state.quickOpen = Boolean(open);
  if (els.quickFilterPopover) {
    els.quickFilterPopover.classList.toggle('open', state.quickOpen);
    els.quickFilterPopover.setAttribute('aria-hidden', String(!state.quickOpen));
  }
  if (state.quickOpen) buildQuickFilterOptions();
  updateQuickFilterUi();
}

function updateCounts() {
  const counts = { all: 0, low: 0, mid: 0, cruise: 0, total: state.aircraft.length, emergencyBase: 0 };
  for (const ac of state.aircraft) {
    if (ac.emergency) counts.emergencyBase++;
    if (!matchesQuickFilter(ac)) continue;
    counts.all++;
    const band = altitudeBandId(ac);
    if (band) counts[band]++;
  }
  for (const btn of els.filterBtns) {
    const f = btn.dataset.filter;
    const c = btn.querySelector('.filter-count');
    if (c) c.textContent = String(counts[f] || 0);
    btn.classList.toggle('active', state.filter === f);
    btn.setAttribute('aria-pressed', String(state.filter === f));
  }
  const visible = state.filter === 'all' ? counts.all : (counts[state.filter] || 0);
  setTextIfChanged(els.countNum, formatNumber(visible));
  const pill = els.countNum ? els.countNum.closest('.count-pill') : null;
  if (pill) pill.title = `현재 필터 ${visible}대 · 전체 ${counts.total}대`;
  updateQuickFilterUi(counts);
  return counts;
}

/* --------------------------------------------------------------------------
   15b. v2.1 Airport traffic board — 반경 120km 위치 기반 추정
   -------------------------------------------------------------------------- */
function computeAirportTraffic(apt, radiusKm = 120) {
  const rows = [];
  let low = 0, over = 0;
  if (!apt) return { rows: [], near: [], total: 0, low: 0, over: 0 };
  for (const ac of state.aircraft) {
    if (!Number.isFinite(ac.lat) || !Number.isFinite(ac.lon)) continue;
    const dist = haversineKm(apt.lat, apt.lon, ac.lat, ac.lon);
    if (dist === null || !Number.isFinite(dist) || dist > radiusKm) continue;
    const isLow = Boolean(ac.onGround) || altitudeBandId(ac) === 'low';
    const alt = toFinite(ac.altFt);
    const isOver = !isLow && alt !== null && alt >= 10000;
    if (isLow) low++;
    if (isOver) over++;
    rows.push({ ac, dist, isLow, isOver });
  }
  rows.sort((a, b) => {
    if (a.isLow !== b.isLow) return a.isLow ? -1 : 1;
    return a.dist - b.dist;
  });
  return { rows, near: rows.slice(0, 8), total: rows.length, low, over };
}

function renderAirportBoard() {
  const apt = AIRPORTS_BY_CODE[state.airportBoardCode];
  if (!apt || !els.airportBoard) return;
  const traffic = computeAirportTraffic(apt, 120);
  setTextIfChanged(els.airportBoardCode, apt.code);
  setTextIfChanged(els.airportBoardName, `${apt.name} · ${apt.en || apt.code}`);
  setTextIfChanged(els.airportTotal, formatNumber(traffic.total));
  setTextIfChanged(els.airportLow, formatNumber(traffic.low));
  setTextIfChanged(els.airportOver, formatNumber(traffic.over));
  if (!els.airportBoardList) return;
  if (!traffic.near.length) {
    els.airportBoardList.innerHTML = `<div class="airport-empty">반경 120km 내에 현재 수신된 항공기가 없습니다.<br>실제 수신 범위·ADS-B 커버리지에 따라 표시되지 않을 수 있습니다.</div>`;
    return;
  }
  els.airportBoardList.innerHTML = traffic.near.map(({ ac, dist, isLow }) => {
    const airline = getAirlineInfo(ac.callsign);
    const status = getFlightStatus(ac);
    const color = getAircraftColor(ac);
    const altText = ac.onGround ? '지상' : (Number.isFinite(ac.altFt) ? `${getAltLabel(ac)} ft` : '고도 미확인');
    const sub = [airline.known ? airline.ko : (airline.code || '항공사 미확인'), ac.type || ac.reg || ac.country || status.label].filter(Boolean).join(' · ');
    return `<button type="button" class="airport-row" data-id="${escapeAttr(ac.id)}" data-testid="airport-row-${escapeAttr(ac.id)}">
      <i class="airport-row-dot" style="--dot:${color}"></i>
      <span class="airport-row-main"><b>${escapeHtml(ac.callsign)}</b><span>${escapeHtml(sub)}</span></span>
      <span class="airport-row-side"><b>${escapeHtml(altText)}</b><span class="${isLow ? 'low-tag' : ''}">${dist < 10 ? dist.toFixed(1) : Math.round(dist)} km${isLow ? ' · 접근권' : ''}</span></span>
    </button>`;
  }).join('');
}

function openAirportBoard(code) {
  const apt = AIRPORTS_BY_CODE[code];
  if (!apt) return;
  if (state.cardOpen) deselectAircraft();
  if (state.quickOpen) openQuickFilter(false);
  state.airportBoardCode = apt.code;
  if (els.airportBoard) {
    els.airportBoard.classList.add('open');
    els.airportBoard.setAttribute('aria-hidden', 'false');
  }
  renderAirportBoard();
}

function closeAirportBoard() {
  state.airportBoardCode = null;
  if (els.airportBoard) {
    els.airportBoard.classList.remove('open');
    els.airportBoard.setAttribute('aria-hidden', 'true');
  }
}

/* --------------------------------------------------------------------------
   16. Search
   -------------------------------------------------------------------------- */
function searchableText(ac) {
  const airline = getAirlineInfo(ac.callsign);
  return [
    ac.callsign, ac.type, ac.typeName, ac.reg, ac.hex, ac.squawk, ac.country,
    airline.code, airline.ko, airline.en,
    `${getAltLabel(ac)}`,
  ].filter(Boolean).join(' ').toLowerCase();
}

/* 12,000대 검색을 위해 항공기당 검색 문자열을 한 번만 만들어 캐시합니다. */
function getSearchHay(ac) {
  if (ac._hay === undefined) ac._hay = searchableText(ac);
  return ac._hay;
}

function renderSearchResults() {
  if (!els.searchResults || !els.searchInput) return;
  const q = els.searchInput.value.trim().toLowerCase();
  if (!q) { hideSearchResults(); return; }
  const tokens = q.split(/\s+/).filter(Boolean);
  const tokCount = tokens.length;
  const hits = [];
  for (let i = 0; i < state.aircraft.length; i++) {
    const ac = state.aircraft[i];
    const hay = getSearchHay(ac);
    let ok = true;
    for (let t = 0; t < tokCount; t++) {
      if (hay.indexOf(tokens[t]) < 0) { ok = false; break; }
    }
    if (ok) hits.push(ac);
  }
  hits.sort((a, b) => {
    const ac = (a.callsign || '').toLowerCase();
    const bc = (b.callsign || '').toLowerCase();
    const ax = ac === q ? 0 : (ac.startsWith(q) ? 1 : 2);
    const bx = bc === q ? 0 : (bc.startsWith(q) ? 1 : 2);
    if (ax !== bx) return ax - bx;
    return ac < bc ? -1 : (ac > bc ? 1 : 0);
  });
  const matches = hits.slice(0, 8);

  state.searchResults = matches;
  state.searchIndex = -1;

  if (!matches.length) {
    els.searchResults.innerHTML = `<div class="search-empty">검색 결과가 없습니다.<br>다른 콜사인 · 기종 · 항공사명으로 검색해 보세요.</div>`;
  } else {
    let html = `<div class="search-hint">MATCHES · ${matches.length}</div>`;
    matches.forEach((ac, idx) => {
      const airline = getAirlineInfo(ac.callsign);
      const airlineText = airline.known ? airline.ko : (airline.code || '항공사 미확인');
      const color = getAircraftColor(ac);
      const status = getFlightStatus(ac);
      const alt = ac.onGround ? '지상' : (ac.altFt !== null && Number.isFinite(ac.altFt) ? `${formatNumber(ac.altFt)} ft` : '고도 미확인');
      html += `<button type="button" class="search-result" role="option" data-id="${escapeAttr(ac.id)}" data-index="${idx}" data-testid="search-result-${idx}">
        <span class="search-result-dot" style="--dot:${color}"></span>
        <span class="search-result-main">
          <span class="search-result-top"><b>${escapeHtml(ac.callsign)}</b><span>${escapeHtml(airlineText)}</span></span>
          <span class="search-result-sub">${escapeHtml(getAircraftTypeLabel(ac))}${ac.reg ? ` · ${escapeHtml(ac.reg)}` : ''}</span>
        </span>
        <span class="search-result-alt"><b>${escapeHtml(alt)}</b><span>${escapeHtml(status.label)}</span></span>
      </button>`;
    });
    els.searchResults.innerHTML = html;
  }
  els.searchResults.hidden = false;
  els.searchInput.setAttribute('aria-expanded', 'true');
  if (els.searchClear) els.searchClear.hidden = !els.searchInput.value;
}

function hideSearchResults() {
  if (!els.searchResults) return;
  els.searchResults.hidden = true;
  els.searchResults.innerHTML = '';
  state.searchResults = [];
  state.searchIndex = -1;
  if (els.searchInput) els.searchInput.setAttribute('aria-expanded', 'false');
}

function setSearchIndex(next) {
  const count = state.searchResults.length;
  if (!count) return;
  state.searchIndex = (next + count) % count;
  const buttons = $$('.search-result', els.searchResults);
  buttons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === state.searchIndex));
  const active = buttons[state.searchIndex];
  if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
}

function chooseSearchResult(id) {
  const ac = state.aircraft.find((a) => a.id === id);
  if (!ac) return;
  clearFiltersForAircraft(ac);
  if (els.searchInput) {
    els.searchInput.value = ac.callsign === '미확인' ? '' : ac.callsign;
    if (els.searchClear) els.searchClear.hidden = !els.searchInput.value;
  }
  hideSearchResults();
  if (els.searchInput && document.activeElement === els.searchInput) els.searchInput.blur();
  selectAircraft(id, { focus: true, source: 'search' });
}

function handleSearchKeydown(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    setSearchIndex(state.searchIndex + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    setSearchIndex(state.searchIndex - 1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (state.searchResults.length) {
      const id = state.searchResults[state.searchIndex >= 0 ? state.searchIndex : 0].id;
      chooseSearchResult(id);
    }
  } else if (e.key === 'Escape') {
    e.preventDefault();
    hideSearchResults();
    if (els.searchInput) els.searchInput.blur();
  }
}

/* --------------------------------------------------------------------------
   17. Mode UI / data loading / live interpolation / demo loop
   -------------------------------------------------------------------------- */
function updateTimeHud() {
  if (state.mode === 'demo') state.lastUpdated = Date.now();
  const text = `${formatKstTime(state.lastUpdated, true)} KST`;
  if (text !== state.lastHudText) {
    state.lastHudText = text;
    setTextIfChanged(els.lastUpdated, text);
  }
}

function updateModeUi() {
  const badge = els.modeBadge;
  if (!badge) return;
  badge.classList.remove('demo', 'live', 'sync');
  const backoff = state.mode === 'live' && state.backoffUntil > Date.now();
  let cls = 'demo', label = 'DEMO', modalText = 'DEMO MODE', modalCls = '';
  if (state.mode === 'live') {
    cls = 'live'; label = 'LIVE';
    if (backoff) {
      modalText = state.backoffReason === 'rate_limited' ? 'LIVE · 요청 제한 대기' : 'LIVE · 재시도 대기';
      modalCls = '';
    } else if (settings.liveMode === 'global') {
      modalText = 'LIVE · 전 세계 OpenSky'; modalCls = 'live';
    } else {
      modalText = 'LIVE · 지역 250NM'; modalCls = 'live';
    }
  } else if (state.mode === 'sync') {
    cls = 'sync'; label = '연결 중'; modalText = 'CONNECTING';
  }
  badge.classList.add(cls);
  badge.classList.toggle('retry', Boolean(backoff));
  if (cls === 'live') {
    if (backoff) {
      const left = Math.max(0, Math.ceil((state.backoffUntil - Date.now()) / 1000));
      badge.title = `${settings.liveMode === 'global' ? '전 세계 OpenSky' : '지역 250NM'} 실시간 · 요청 제한/오류(${state.backoffReason || 'retry'}) — ${left}초 후 자동 재시도`;
    } else if (settings.liveMode === 'global') {
      badge.title = `LIVE · 전 세계 OpenSky 실시간 (${formatNumber(state.aircraft.length)}대) · ${effectiveRefreshSec()}초 갱신 · 429 시 자동 백오프`;
    } else {
      badge.title = 'LIVE · 지도 중심 반경 250NM(약 463km) 실시간 조회 · 80km 이상 이동 시 자동 재조회';
    }
  } else {
    badge.title = cls === 'sync' ? '실시간 데이터 연결 중' : 'DEMO 시뮬레이션 (실제 항공 데이터 아님)';
  }
  setTextIfChanged(els.modeLabel, label);
  document.body.classList.toggle('is-demo', cls === 'demo');
  document.body.classList.toggle('is-live', cls === 'live');
  if (els.modalLiveState) {
    els.modalLiveState.textContent = modalText;
    els.modalLiveState.classList.toggle('live', Boolean(modalCls));
    els.modalLiveState.classList.toggle('warn', Boolean(backoff));
  }
  updateTimeHud();
}

/* 실효 갱신 주기 — 전 세계 모드는 최소 30초, 지역 모드는 설정값(기본 15초) */
function effectiveRefreshSec() {
  const sec = Number(settings.refreshSec) || CONFIG.GLOBAL_POLL_SEC;
  if (settings.liveMode === 'global') return Math.max(CONFIG.GLOBAL_POLL_SEC, sec);
  return sec;
}

/* 설정 모달의 LIVE STATUS 박스 — 현재 소스/캐시/항공기 수/남은 갱신 카운트다운 */
function updateLiveStatusUi() {
  if (!els.liveStatusBox) return;
  const lm = state.liveMeta || {};
  const live = state.mode === 'live';
  const now = Date.now();
  const backoff = live && state.backoffUntil > now;
  let srcText = '—';
  if (live) {
    srcText = settings.liveMode === 'global'
      ? 'OpenSky 전 세계 (opensky-global)'
      : (lm.source ? `지역 250NM · ${lm.source}` : '지역 250NM');
  }
  setTextIfChanged(els.liveStatSource, srcText);
  let cacheText = '—';
  if (live) {
    if (lm.stale) cacheText = '최근 캐시 (오래됨)';
    else if (lm.cached === true) cacheText = `캐시 HIT (${settings.liveMode === 'global' ? CONFIG.GLOBAL_CACHE_SECONDS : CONFIG.WORKER_CACHE_SECONDS}초)`;
    else if (lm.cached === false) cacheText = '새로 받음 (MISS)';
  }
  setTextIfChanged(els.liveStatCache, cacheText);
  setTextIfChanged(els.liveStatCount, `${formatNumber(state.aircraft.length)}대`);
  let cd = '—';
  if (backoff) cd = `${Math.max(0, Math.ceil((state.backoffUntil - now) / 1000))}초 후 재시도`;
  else if (live && state.nextPollAt) cd = `${Math.max(0, Math.ceil((state.nextPollAt - now) / 1000))}초 후`;
  else if (live) cd = `${effectiveRefreshSec()}초 주기`;
  setTextIfChanged(els.liveStatCountdown, cd);
  let stText = 'DEMO';
  if (state.mode === 'sync') stText = '연결 중…';
  else if (backoff) stText = state.backoffReason === 'rate_limited' ? '요청 제한 대기 (429)' : `재시도 대기 (${state.backoffReason || '오류'})`;
  else if (live) stText = '정상';
  if (els.liveStatState) {
    setTextIfChanged(els.liveStatState, stText);
    els.liveStatState.classList.toggle('live', live && !backoff);
    els.liveStatState.classList.toggle('warn', Boolean(backoff));
  }
  if (els.liveStatUpdated) {
    setTextIfChanged(els.liveStatUpdated, live ? `${formatKstTime(state.lastUpdated, true)} KST` : 'DEMO 시뮬레이션');
  }
}

function stopPolling() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  state.nextPollAt = 0;
}

function scheduleNextPoll(delayMs) {
  stopPolling();
  if (!settings.workerUrl || state.mode !== 'live') return;
  const ms = Math.max(1000, delayMs);
  state.nextPollAt = Date.now() + ms;
  state.pollTimer = setTimeout(() => {
    state.pollTimer = null;
    if (document.hidden) { state.nextPollAt = 0; return; }
    refreshLive();
  }, ms);
}

function startPolling(delayMs = null) {
  const ms = delayMs === null ? effectiveRefreshSec() * 1000 : delayMs;
  scheduleNextPoll(ms);
}

/* 현재 요청이 있으면 취소하고 새 요청으로 교체 — 연속 드래그 중복 요청 방지(AbortController) */
async function fetchFlights(baseUrl, center = null, distNm = CONFIG.LIVE_DIST_NM) {
  if (state.fetchAbort) { try { state.fetchAbort.abort(); } catch (e) { /* ignore */ } }
  const controller = new AbortController();
  state.fetchAbort = controller;
  const timer = setTimeout(() => { try { controller.abort(); } catch (e) { /* ignore */ } }, CONFIG.DATA_TIMEOUT_MS);
  const cLat = clamp(center && Number.isFinite(center.lat) ? center.lat : CONFIG.DEFAULT_CENTER[0], -85, 85);
  const cLon = normalizeLon(center && Number.isFinite(center.lon) ? center.lon : CONFIG.DEFAULT_CENTER[1]);
  const dist = clamp(Math.round(Number.isFinite(distNm) ? distNm : CONFIG.LIVE_DIST_NM), 5, 250);
  try {
    const url = `${String(baseUrl).replace(/\/+$/, '')}/api/flights?lat=${cLat.toFixed(4)}&lon=${cLon.toFixed(4)}&dist=${dist}`;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      let body = null;
      try { body = await res.json(); } catch (e) { /* ignore */ }
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.reason = body && body.reason ? body.reason : null;
      err.retryAfter = Number(res.headers.get('Retry-After')) || null;
      throw err;
    }
    const data = await res.json();
    if (!data || data.ok === false || !Array.isArray(data.aircraft)) throw new Error('응답 형식이 올바르지 않습니다');
    return { data, center: { lat: cLat, lon: cLon }, dist };
  } finally {
    clearTimeout(timer);
    if (state.fetchAbort === controller) state.fetchAbort = null;
  }
}

/* v2.0 전 세계 OpenSky 중계 호출 — /api/global (구버전 Worker면 /?mode=global 재시도) */
async function fetchGlobalLive(baseUrl) {
  if (state.fetchAbort) { try { state.fetchAbort.abort(); } catch (e) { /* ignore */ } }
  const controller = new AbortController();
  state.fetchAbort = controller;
  const timer = setTimeout(() => { try { controller.abort(); } catch (e) { /* ignore */ } }, CONFIG.GLOBAL_DATA_TIMEOUT_MS);
  const base = String(baseUrl).replace(/\/+$/, '');
  const opts = { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal };
  try {
    let res = await fetch(`${base}/api/global`, opts);
    if (res.status === 404) res = await fetch(`${base}/?mode=global`, opts);
    if (!res.ok) {
      let body = null;
      try { body = await res.json(); } catch (e) { /* ignore */ }
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.reason = body && body.reason ? body.reason : null;
      err.retryAfter = Number(res.headers.get('Retry-After')) || null;
      throw err;
    }
    const data = await res.json();
    if (!data || data.ok === false || (!Array.isArray(data.states) && !Array.isArray(data.aircraft))) {
      const err = new Error('응답 형식이 올바르지 않습니다');
      err.reason = data && data.reason ? data.reason : 'bad_payload';
      throw err;
    }
    return { data, cacheHeader: res.headers.get('X-Cache') || '' };
  } finally {
    clearTimeout(timer);
    if (state.fetchAbort === controller) state.fetchAbort = null;
  }
}

/* worker.js 전 세계 압축 튜플 파싱
   [icao, callsign, lat, lon, alt_ft, gs_kt, track, vr_fpm, squawk, on_ground(0|1), country] */
function normalizeGlobalTuple(row, idx, source) {
  if (!Array.isArray(row) || row.length < 4) return null;
  const lat = Number(row[2]);
  const lon = Number(row[3]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const icao = typeof row[0] === 'string' ? row[0].trim().toLowerCase() : '';
  const csRaw = typeof row[1] === 'string' ? row[1].replace(/\s+/g, '').toUpperCase() : '';
  const callsign = csRaw || '미확인';
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const altFt = num(row[4]);
  const speedKt = num(row[5]);
  let heading = num(row[6]);
  if (heading !== null) heading = ((heading % 360) + 360) % 360;
  const verticalFpm = num(row[7]);
  const sqRaw = typeof row[8] === 'string' ? row[8] : '';
  const digits = sqRaw.replace(/\D/g, '');
  const squawk = digits && digits.length <= 4 ? digits.padStart(4, '0') : null;
  const onGround = row[9] === 1 || row[9] === true;
  const country = (typeof row[10] === 'string' && row[10].trim()) ? row[10].trim() : null;
  const emergency = Boolean(squawk && EMERGENCY_SQUAWKS.includes(squawk));
  const id = icao || `g-${idx}-${lat.toFixed(2)}-${lon.toFixed(2)}`;
  const ac = {
    id,
    hex: icao || null,
    callsign,
    airlineCode: extractAirlineCode(callsign),
    type: null,
    typeName: null,
    reg: null,
    country,
    lat,
    lon,
    altFt,
    speedKt,
    heading,
    verticalFpm,
    squawk,
    emergency,
    onGround,
    source,
    isDemo: false,
    history: null,
  };
  ac._mx = (lon + 180) / 360;
  ac._my = mercYNorm(lat);
  return ac;
}

/* 스냅샷 적용 — worker.js 의 초경량 튜플 배열(states)과 기존 ac 객체 배열(aircraft) 둘 다 지원 */
function applyLiveSnapshot(data, viewCenter = null, meta = {}) {
  const t0 = performance.now();
  const source = cleanStr(data.source) || 'live';
  const tupleList = Array.isArray(data.states) ? data.states : null;
  const rawList = Array.isArray(data.aircraft) ? data.aircraft : null;
  if (!tupleList && !rawList) throw new Error('states/aircraft 배열이 없습니다');
  const list = [];
  const seen = new Set();
  let dropped = 0;
  if (tupleList) {
    for (let idx = 0; idx < tupleList.length; idx++) {
      const ac = normalizeGlobalTuple(tupleList[idx], idx, source);
      if (!ac) { dropped++; continue; }
      let id = ac.id;
      let n = 1;
      while (seen.has(id)) id = `${ac.id}-${++n}`;
      seen.add(id);
      ac.id = id;
      list.push(ac);
    }
  }
  if (rawList) {
    for (let idx = 0; idx < rawList.length; idx++) {
      const ac = normalizeServerAircraft(rawList[idx], idx, source);
      if (!ac) { dropped++; continue; }
      let id = ac.id;
      let n = 1;
      while (seen.has(id)) id = `${ac.id}-${++n}`;
      seen.add(id);
      ac.id = id;
      setAircraftMerc(ac);
      list.push(ac);
    }
  }
  if (!list.length) throw new Error('유효한 좌표의 항공기가 없습니다');

  const now = performance.now();
  const prevById = new Map();
  for (let i = 0; i < state.aircraft.length; i++) prevById.set(state.aircraft[i].id, state.aircraft[i]);
  const prevSelected = state.selectedId;
  const interpDur = tupleList
    ? Math.min(Math.max(effectiveRefreshSec() * 1000 * 0.6, 3000), 14000)
    : Math.min(Math.max(settings.refreshSec * 1000 * 0.85, 3000), 12000);

  for (let li = 0; li < list.length; li++) {
    const ac = list[li];
    const old = prevById.get(ac.id);
    if (old) {
      /* v2.1: LIVE 모든 기체의 실제 수신 궤적을 폴링마다 누적(최대 40점) — 선택 시 지나온 항적 표시 */
      const prevTrail = Array.isArray(old.trail) ? old.trail : (Array.isArray(old.history) ? old.history : []);
      const nextTrail = prevTrail.slice(-39);
      nextTrail.push({ lat: ac.lat, lon: ac.lon, altFt: ac.altFt, t: Date.now() });
      ac.trail = nextTrail;
      ac._from = { lat: old.lat, lon: old.lon, altFt: old.altFt, speedKt: old.speedKt, heading: old.heading, verticalFpm: old.verticalFpm };
      ac._target = { lat: ac.lat, lon: ac.lon, altFt: ac.altFt, speedKt: ac.speedKt, heading: ac.heading, verticalFpm: ac.verticalFpm };
      ac._interpStart = now;
      ac._interpDur = interpDur;
      ac.lat = old.lat;
      ac.lon = old.lon;
      ac.altFt = old.altFt;
      ac.speedKt = old.speedKt;
      ac.verticalFpm = old.verticalFpm;
      ac._mx = old._mx !== undefined ? old._mx : ((old.lon + 180) / 360);
      ac._my = old._my !== undefined ? old._my : mercYNorm(old.lat);
      if (old.heading !== null) ac.heading = old.heading;
    } else {
      ac.trail = [{ lat: ac.lat, lon: ac.lon, altFt: ac.altFt, t: Date.now() }];
      ac._from = { lat: ac.lat, lon: ac.lon, altFt: ac.altFt, speedKt: ac.speedKt, heading: ac.heading, verticalFpm: ac.verticalFpm };
      ac._target = { ...ac._from };
      ac._interpStart = now;
      ac._interpDur = 0;
    }
  }

  const tsNum = Number(data.ts);
  let fetchedMs = NaN;
  if (Number.isFinite(tsNum) && tsNum > 0) fetchedMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
  if (!Number.isFinite(fetchedMs)) fetchedMs = Date.parse(data.fetched_at || '');
  state.lastUpdated = Number.isFinite(fetchedMs) ? fetchedMs : Date.now();
  if (viewCenter && Number.isFinite(viewCenter.lat) && Number.isFinite(viewCenter.lon)) {
    state.liveCenter = { lat: viewCenter.lat, lon: normalizeLon(viewCenter.lon) };
  }
  state.mode = 'live';
  state.source = source;
  state.fetching = false;
  state.liveMeta = {
    source,
    cached: data.cached === true || /HIT/i.test(String(meta.cacheHeader || '')),
    stale: data.stale === true,
    count: list.length,
    ts: Date.now(),
    mode: (meta.globalMode || tupleList) ? 'global' : 'region',
  };
  document.body.classList.remove('is-demo');
  document.body.classList.add('is-live');
  state.aircraft = list;

  const stillSelected = prevSelected && list.some((a) => a.id === prevSelected);
  state.selectedId = stillSelected ? prevSelected : null;
  if (prevSelected && !stillSelected) {
    state.tracking = false;
    state.cardOpen = false;
    state.pickupOpen = false;
    document.body.classList.remove('card-open');
    if (els.flightCard) els.flightCard.setAttribute('aria-hidden', 'true');
    updateTrackUi();
    MapEngine.clearTrail();
  }
  if (state.selectedId && !matchesFilter(getSelectedAircraft())) {
    state.filter = 'all';
  }
  rebuildMarkers();
  buildQuickFilterOptions();
  if (state.selectedId) {
    renderCard(true);
    updateTrailForSelection(true);
  }
  updateCounts();
  if (state.airportBoardCode) renderAirportBoard();
  updateModeUi();
  updateLiveStatusUi();
  updateTimeHud();
  scheduleLabelOverlaySync();
  state.perf.snapshotApplyMs = performance.now() - t0;
  state.perf.snapshotAt = performance.now();
  state.perf.firstFrameAfterSnapshotMs = null;
  state.perf.maxDrawMs = 0;
  if (dropped > 0) console.warn(`[SKYKR] 좌표가 없거나 잘못된 항공기 ${dropped}대를 건너뛰었습니다.`);
}

function updateLiveInterpolation(now) {
  const list = state.aircraft;
  for (let i = 0; i < list.length; i++) {
    const ac = list[i];
    if (ac.isDemo || !ac._from || !ac._target) continue;
    if (!ac._interpDur || ac._interpDur <= 0) continue;
    const t = clamp((now - ac._interpStart) / ac._interpDur, 0, 1);
    const e = easeOutCubic(t);
    const from = ac._from, to = ac._target;
    const dLon = wrapLonDelta(from.lon, to.lon);
    ac.lat = lerp(from.lat, to.lat, e);
    ac.lon = normalizeLon(from.lon + dLon * e);
    ac.altFt = (from.altFt === null || to.altFt === null) ? to.altFt : lerp(from.altFt, to.altFt, e);
    ac.speedKt = (from.speedKt === null || to.speedKt === null) ? to.speedKt : lerp(from.speedKt, to.speedKt, e);
    ac.verticalFpm = (from.verticalFpm === null || to.verticalFpm === null) ? to.verticalFpm : lerp(from.verticalFpm, to.verticalFpm, e);
    if (from.heading !== null && to.heading !== null) {
      let diff = ((to.heading - from.heading + 540) % 360) - 180;
      ac.heading = (from.heading + diff * e + 360) % 360;
    } else {
      ac.heading = to.heading;
    }
    ac._mx = (ac.lon + 180) / 360;
    ac._my = mercYNorm(ac.lat);
    if (t >= 1) ac._interpDur = 0;
  }
}

function updateDemo(dtSec) {
  for (const ac of state.aircraft) {
    if (!ac.isDemo) continue;
    const route = DEMO_ROUTE_PREP[ac.routeKey];
    if (!route) continue;
    const speedKmh = Math.max(100, ac.speedKt * 1.852);
    let p = ac.progress + (speedKmh * dtSec / 3600) / route.totalKm;
    if (p >= 1) p -= 1;
    if (p < 0) p = 0;
    ac.progress = p;
    const pos = positionOnRoute(route, p);
    ac.lat = pos.lat;
    ac.lon = normalizeLon(pos.lon);
    ac.heading = headingOnRoute(route, p);
    ac.altFt = demoAlt(p, ac.cruiseAlt);
    ac.verticalFpm = demoVerticalFpm(p, route, ac.speedKt, ac.cruiseAlt);
    ac.onGround = false;
    ac._mx = (ac.lon + 180) / 360;
    ac._my = mercYNorm(ac.lat);
  }
}

function startDemo() {
  stopPolling();
  if (state.fetchAbort) { try { state.fetchAbort.abort(); } catch (e) { /* ignore */ } state.fetchAbort = null; }
  if (state.selectedId) deselectAircraft();
  state.fetching = false;
  state.mode = 'demo';
  state.source = 'demo';
  state.aircraft = createDemoAircraft();
  state.selectedId = null;
  state.tracking = false;
  state.pickupOpen = false;
  state.pickupAirport = null;
  state.liveCenter = null;
  state.liveMeta = { source: 'demo', cached: null, stale: false, count: state.aircraft.length, ts: Date.now(), mode: settings.liveMode };
  state.backoffUntil = 0;
  state.backoffReason = '';
  state.backoffStep = 0;
  state.hoverId = null;
  AircraftCanvas._setHover(null);
  if (state.liveViewTimer) { clearTimeout(state.liveViewTimer); state.liveViewTimer = null; }
  state.lastUpdated = Date.now();
  document.body.classList.remove('is-live');
  document.body.classList.add('is-demo');
  rebuildMarkers();
  buildQuickFilterOptions();
  updateCounts();
  if (state.airportBoardCode) renderAirportBoard();
  updateModeUi();
  updateLiveStatusUi();
  updateTimeHud();
  scheduleLabelOverlaySync();
}

async function connectToSource(opts = {}) {
  const { announce = true } = opts;
  const seq = ++state.connectSeq;
  stopPolling();
  if (state.fetchAbort) { try { state.fetchAbort.abort(); } catch (e) { /* ignore */ } state.fetchAbort = null; }
  const baseUrl = settings.workerUrl;
  if (!baseUrl) {
    startDemo();
    return;
  }
  state.mode = 'sync';
  state.fetching = false;
  state.backoffUntil = 0;
  state.backoffReason = '';
  state.backoffStep = 0;
  if (state.liveViewTimer) { clearTimeout(state.liveViewTimer); state.liveViewTimer = null; }
  updateModeUi();
  updateLiveStatusUi();
  try {
    state.lastLiveFetchAt = Date.now();
    if (settings.liveMode === 'global') {
      let g = null;
      try {
        g = await fetchGlobalLive(baseUrl);
      } catch (err) {
        if (err && err.status === 404) {
          /* 구버전 Worker(전 세계 엔드포인트 없음) → 지역 250NM 모드로 자동 전환 */
          const rc = MapEngine.getCenter();
          const r = await fetchFlights(baseUrl, rc, CONFIG.LIVE_DIST_NM);
          if (seq !== state.connectSeq) return;
          settings = { ...settings, liveMode: 'region' };
          saveSettingsQuiet();
          syncSettingsForm();
          applyLiveSnapshot(r.data, r.center);
          startPolling();
          /* 자동 전환은 시작 시(announce:false)에도 반드시 사용자에게 알립니다 */
          showToast('Worker에 전 세계 엔드포인트가 없어 지역 250NM 모드로 연결했습니다', 'amber');
          return;
        }
        throw err;
      }
      if (seq !== state.connectSeq) return;
      applyLiveSnapshot(g.data, null, { globalMode: true, cacheHeader: g.cacheHeader });
    } else {
      const viewCenter = MapEngine.getCenter();
      const res = await fetchFlights(baseUrl, viewCenter, CONFIG.LIVE_DIST_NM);
      if (seq !== state.connectSeq) return;
      applyLiveSnapshot(res.data, res.center);
    }
    startPolling();
    if (announce) {
      showToast(settings.liveMode === 'global'
        ? `실시간 전 세계 연결됨 · ${formatNumber(state.aircraft.length)}대`
        : `실시간 데이터 연결됨 · ${state.source}`, '');
    }
  } catch (err) {
    if (seq !== state.connectSeq) return;
    if (err && err.name === 'AbortError') return;
    console.warn('[SKYKR] 실시간 데이터 연결 실패:', err && err.message ? err.message : err);
    startDemo();
    if (announce) showToast('실시간 연결 실패 — DEMO 시뮬레이션으로 전환했습니다', 'amber');
  }
}

/* LIVE 갱신 — 전 세계 모드는 OpenSky 전체(30초 주기), 지역 모드는 지도 중심 250NM.
   429/5xx/네트워크 오류 시 표시 중인 데이터를 유지하고 60~120초 자동 백오프로 재시도합니다. */
async function refreshLive(opts = {}) {
  const { force = false, center = null } = opts;
  if (document.hidden || !settings.workerUrl) return;
  if (state.mode !== 'live') return;
  if (state.fetching && !force) return;
  const seq = state.connectSeq;
  const reqId = ++state.liveReqSeq;
  state.fetching = true;
  state.lastLiveFetchAt = Date.now();
  const globalMode = settings.liveMode === 'global';
  try {
    if (globalMode) {
      const g = await fetchGlobalLive(settings.workerUrl);
      if (seq !== state.connectSeq || reqId !== state.liveReqSeq) return;
      applyLiveSnapshot(g.data, null, { globalMode: true, cacheHeader: g.cacheHeader });
    } else {
      const viewCenter = center || MapEngine.getCenter();
      const res = await fetchFlights(settings.workerUrl, viewCenter, CONFIG.LIVE_DIST_NM);
      if (seq !== state.connectSeq || reqId !== state.liveReqSeq) return;
      applyLiveSnapshot(res.data, res.center);
    }
    state.backoffUntil = 0;
    state.backoffReason = '';
    state.backoffStep = 0;
    scheduleNextPoll(effectiveRefreshSec() * 1000);
    updateModeUi();
    updateLiveStatusUi();
  } catch (err) {
    if (err && err.name === 'AbortError') return; /* 더 새로운 요청으로 교체됨 — 폴백하지 않음 */
    if (seq !== state.connectSeq || reqId !== state.liveReqSeq) return;
    console.warn('[SKYKR] 실시간 데이터 갱신 실패:', err && err.message ? err.message : err);
    const status = err && typeof err.status === 'number' ? err.status : 0;
    const rateLimited = status === 429 || (err && err.reason === 'rate_limited');
    if (state.aircraft.length && state.mode === 'live') {
      state.backoffStep = Math.min(state.backoffStep + 1, 6);
      let waitSec;
      if (rateLimited) waitSec = state.backoffStep <= 1 ? CONFIG.GLOBAL_BACKOFF_MIN_SEC : CONFIG.GLOBAL_BACKOFF_MAX_SEC;
      else waitSec = [30, 60, 120][Math.min(state.backoffStep - 1, 2)];
      if (err && err.retryAfter > 0) waitSec = clamp(Math.round(err.retryAfter), 15, 300);
      state.backoffUntil = Date.now() + waitSec * 1000;
      state.backoffReason = rateLimited ? 'rate_limited' : (status ? `http_${status}` : 'network');
      updateModeUi();
      updateLiveStatusUi();
      showToast(rateLimited
        ? `OpenSky 요청 제한(429) — ${waitSec}초 후 자동 재시도합니다 (표시 중 ${formatNumber(state.aircraft.length)}대 유지)`
        : `실시간 갱신 실패 — ${waitSec}초 후 재시도합니다 (표시 중 데이터 유지)`, 'amber');
      scheduleNextPoll(waitSec * 1000);
    } else {
      stopPolling();
      startDemo();
      showToast('실시간 데이터 갱신 실패 — DEMO 시뮬레이션으로 전환했습니다', 'amber');
    }
  } finally {
    if (reqId === state.liveReqSeq) state.fetching = false;
  }
}

/* LIVE 지역 모드: 지도 이동 후 800ms 디바운스, 이동 거리 ≥80km일 때만 현재 중심 기준으로 자동 재조회.
   전 세계 모드는 지도 위치와 무관하게 전체를 받으므로 재조회하지 않습니다. */
function scheduleLiveViewCheck() {
  if (state.mode !== 'live' || document.hidden || !settings.workerUrl || settings.liveMode !== 'region') return;
  if (state.liveViewTimer) clearTimeout(state.liveViewTimer);
  state.liveViewTimer = setTimeout(runLiveViewCheck, CONFIG.LIVE_REFETCH_DEBOUNCE_MS);
}

function runLiveViewCheck() {
  state.liveViewTimer = null;
  if (state.mode !== 'live' || document.hidden || !settings.workerUrl || settings.liveMode !== 'region') return;
  const c = MapEngine.getCenter();
  const base = state.liveCenter || { lat: CONFIG.DEFAULT_CENTER[0], lon: CONFIG.DEFAULT_CENTER[1] };
  const movedKm = haversineKm(base.lat, base.lon, c.lat, normalizeLon(c.lon));
  if (movedKm === null || movedKm < CONFIG.LIVE_REFETCH_MIN_MOVE_KM) return;
  const wait = CONFIG.LIVE_REFETCH_MIN_INTERVAL_MS - (Date.now() - state.lastLiveFetchAt);
  if (wait > 0) {
    state.liveViewTimer = setTimeout(runLiveViewCheck, wait);
    return;
  }
  refreshLive({ force: true, center: c });
}

/* --------------------------------------------------------------------------
   18. Settings modal / URL validation / resets
   -------------------------------------------------------------------------- */
function validateWorkerUrl(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return { url: '', error: null };
  let u;
  try { u = new URL(input); } catch (e) {
    return { url: null, error: '올바른 URL 형식이 아닙니다. 예: https://skykr-radar.xxxxx.workers.dev' };
  }
  if (!['https:', 'http:'].includes(u.protocol)) {
    return { url: null, error: 'http 또는 https 주소만 사용할 수 있습니다.' };
  }
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol === 'http:' && !localHost) {
    return { url: null, error: '배포 환경에서는 https:// 주소를 입력하세요. (로컬 테스트는 localhost만 허용)' };
  }
  if (u.username || u.password) {
    return { url: null, error: '주소에 아이디나 비밀번호를 포함할 수 없습니다.' };
  }
  if (u.search || u.hash) {
    return { url: null, error: '쿼리(?)나 해시(#)를 제외한 Worker 기본 주소만 입력하세요.' };
  }
  const path = u.pathname.replace(/\/+$/, '');
  return { url: `${u.origin}${path}`, error: null };
}

/* v2.2: 사용자가 직접 입력한 타일 URL 템플릿 검증 — {z}/{x}/{y} 필수, https(로컬은 http 허용) */
function validateTileUrl(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return { url: '', error: null };
  if (!/\{z\}/.test(input) || !/\{x\}/.test(input) || !/\{y\}/.test(input)) {
    return { url: null, error: '타일 URL 템플릿에는 {z}, {x}, {y} 가 모두 포함되어야 합니다. 예: https://타일서버/{z}/{x}/{y}.png' };
  }
  let u;
  try { u = new URL(input.replace(/\{z\}/g, '0').replace(/\{x\}/g, '0').replace(/\{y\}/g, '0').replace(/\{s\}/g, 'a').replace(/\{r\}/g, '')); } catch (e) {
    return { url: null, error: '올바른 타일 URL 형식이 아닙니다.' };
  }
  if (!['https:', 'http:'].includes(u.protocol)) return { url: null, error: 'https 타일 URL만 사용할 수 있습니다.' };
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol === 'http:' && !localHost) return { url: null, error: '외부 타일은 https:// 주소만 허용합니다. (로컬 테스트는 localhost만 허용)' };
  if (u.username || u.password) return { url: null, error: '주소에 아이디나 비밀번호를 포함할 수 없습니다.' };
  return { url: input, error: null };
}

function setTileError(message) {
  if (!els.tileError || !els.tileUrlInput) return;
  if (message) {
    els.tileError.textContent = message;
    els.tileError.hidden = false;
    els.tileUrlInput.classList.add('invalid');
    els.tileUrlInput.setAttribute('aria-invalid', 'true');
  } else {
    els.tileError.hidden = true;
    els.tileError.textContent = '';
    els.tileUrlInput.classList.remove('invalid');
    els.tileUrlInput.removeAttribute('aria-invalid');
  }
}

function setWorkerError(message) {
  if (!els.workerError || !els.workerUrlInput) return;
  if (message) {
    els.workerError.textContent = message;
    els.workerError.hidden = false;
    els.workerUrlInput.classList.add('invalid');
    els.workerUrlInput.setAttribute('aria-invalid', 'true');
  } else {
    els.workerError.hidden = true;
    els.workerError.textContent = '';
    els.workerUrlInput.classList.remove('invalid');
    els.workerUrlInput.removeAttribute('aria-invalid');
  }
}

function syncSettingsForm() {
  if (els.workerUrlInput) els.workerUrlInput.value = settings.workerUrl || '';
  if (els.unitBtns) {
    els.unitBtns.forEach((btn) => {
      const active = btn.dataset.unit === settings.unit;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (els.liveModeBtns) {
    els.liveModeBtns.forEach((btn) => {
      const active = btn.dataset.livemode === settings.liveMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (els.refreshSelect) els.refreshSelect.value = String(settings.refreshSec);
  if (els.tileUrlInput) els.tileUrlInput.value = settings.tileUrl || '';
  setWorkerError('');
  setTileError('');
  updateLiveStatusUi();
}

function applySettingsToUi() {
  if (els.sweepToggle) {
    els.sweepToggle.classList.toggle('active', settings.sweep);
    els.sweepToggle.setAttribute('aria-pressed', String(settings.sweep));
  }
  if (els.ringsToggle) {
    els.ringsToggle.classList.toggle('active', settings.rings);
    els.ringsToggle.setAttribute('aria-pressed', String(settings.rings));
  }
  if (els.airspaceToggle) {
    els.airspaceToggle.classList.toggle('active', settings.airspace);
    els.airspaceToggle.setAttribute('aria-pressed', String(settings.airspace));
  }
  if (state.mapReady) {
    MapEngine.setRingsVisible(settings.rings);
    MapEngine.setAirspaceVisible(settings.airspace);
    MapEngine.updateRadarFx();
  }
  syncSettingsForm();
  if (state.cardOpen) renderCard(true);
}

function openSettingsModal() {
  if (!els.settingsModal) return;
  state.lastFocusBeforeModal = document.activeElement;
  syncSettingsForm();
  updateModeUi();
  updateLiveStatusUi();
  els.settingsModal.classList.add('open');
  els.settingsModal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  const focusIntoModal = () => {
    if (!els.settingsModal || !els.settingsModal.classList.contains('open')) return;
    if (els.settingsDialog && els.settingsDialog.contains(document.activeElement)) return;
    const target = els.closeSettings || els.workerUrlInput;
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  };
  /* 열림 클래스를 반영한 뒤 즉시 포커스(visibility 전환을 기다리지 않음) + 다음 프레임에서 재확인 */
  void els.settingsModal.offsetWidth;
  focusIntoModal();
  requestAnimationFrame(focusIntoModal);
  setTimeout(focusIntoModal, 60);
  setTimeout(focusIntoModal, 260);
}

function closeSettingsModal() {
  if (!els.settingsModal) return;
  els.settingsModal.classList.remove('open');
  els.settingsModal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (state.lastFocusBeforeModal && typeof state.lastFocusBeforeModal.focus === 'function') {
    try { state.lastFocusBeforeModal.focus(); } catch (e) { /* ignore */ }
  }
  state.lastFocusBeforeModal = null;
}

function saveSettingsFromModal() {
  const rawUrl = els.workerUrlInput ? els.workerUrlInput.value.trim() : '';
  const validated = validateWorkerUrl(rawUrl);
  if (validated.error) {
    setWorkerError(validated.error);
    return;
  }
  const rawTile = els.tileUrlInput ? els.tileUrlInput.value.trim() : '';
  const tileValidated = validateTileUrl(rawTile);
  if (tileValidated.error) {
    setTileError(tileValidated.error);
    return;
  }
  const unitBtn = els.unitBtns.find((b) => b.classList.contains('active'));
  const nextUnit = unitBtn && unitBtn.dataset.unit === 'kmh' ? 'kmh' : 'kt';
  const modeBtn = els.liveModeBtns ? els.liveModeBtns.find((b) => b.classList.contains('active')) : null;
  const nextLiveMode = modeBtn && modeBtn.dataset.livemode === 'region' ? 'region' : 'global';
  const nextRefresh = Number(els.refreshSelect ? els.refreshSelect.value : 30);
  const refreshSec = [10, 15, 30, 60, 120].includes(nextRefresh) ? nextRefresh : 30;

  const prevUrl = settings.workerUrl;
  const prevRefresh = settings.refreshSec;
  const prevUnit = settings.unit;
  const prevLiveMode = settings.liveMode;
  const prevTileUrl = settings.tileUrl || '';
  settings = { ...settings, workerUrl: validated.url, unit: nextUnit, refreshSec, liveMode: nextLiveMode, tileUrl: tileValidated.url };
  saveSettingsQuiet();
  if (state.mapReady && prevTileUrl !== settings.tileUrl) {
    /* 사용자가 명시적으로 입력/삭제했을 때만 외부 타일 레이어를 바꿉니다 (기본은 외부 요청 0) */
    MapEngine.applyCustomTiles(settings.tileUrl);
  }
  applySettingsToUi();
  closeSettingsModal();

  const urlChanged = prevUrl !== settings.workerUrl;
  const refreshChanged = prevRefresh !== settings.refreshSec;
  const unitChanged = prevUnit !== settings.unit;
  const modeChanged = prevLiveMode !== settings.liveMode;

  if (settings.workerUrl) {
    if (urlChanged || state.mode !== 'live' || modeChanged) {
      connectToSource({ announce: true });
    } else if (refreshChanged) {
      startPolling();
      updateLiveStatusUi();
      showToast('설정이 저장되었습니다', '');
    } else {
      showToast('설정이 저장되었습니다', '');
    }
  } else {
    if (state.mode !== 'demo') startDemo();
    showToast('설정이 저장되었습니다', '');
  }
  if (unitChanged && state.cardOpen) updateCardLive(true);
}

function resetAllSettings() {
  settings = { ...DEFAULT_SETTINGS };
  try { localStorage.removeItem(CONFIG.STORAGE_KEY); } catch (e) { /* ignore */ }
  if (state.mapReady && MapEngine.mode === 'leaflet') MapEngine.applyCustomTiles('');
  syncSettingsForm();
  applySettingsToUi();
  if (state.mode !== 'demo') startDemo();
  updateModeUi();
  updateLiveStatusUi();
  if (state.cardOpen) renderCard(true);
  showToast('설정을 초기화했습니다', '');
}

function trapModalFocus(e) {
  if (e.key !== 'Tab' || !els.settingsModal || !els.settingsModal.classList.contains('open')) return;
  const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', els.settingsDialog)
    .filter((el) => !el.disabled && el.offsetWidth > 0 && el.offsetHeight > 0);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault(); last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault(); first.focus();
  }
}

/* --------------------------------------------------------------------------
   19. Presets / zoom / toggles / toast
   -------------------------------------------------------------------------- */
function updatePresetScrollHint() {
  const bar = document.querySelector('.presets');
  if (!bar) return;
  const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
  const canLeft = bar.scrollLeft > 2;
  const canRight = bar.scrollLeft < max - 2;
  bar.classList.toggle('can-scroll-left', canLeft);
  bar.classList.toggle('can-scroll-right', canRight);
  /* v2.3: 프리셋 스트립 좌/우 끝 페이드 오버레이 — 가로 스크롤 가능 신호(오른쪽 ›, 왼쪽 ‹) */
  const rect = bar.getBoundingClientRect();
  const fades = [
    [document.getElementById('presetsFadeLeft'), canLeft && rect.width > 0, 'left', 44],
    [document.getElementById('presetsFadeRight'), canRight && rect.width > 0, 'right', 58],
  ];
  for (const [el, show, side, maxW] of fades) {
    if (!el) continue;
    el.classList.toggle('show', Boolean(show));
    const width = Math.min(maxW, rect.width * 0.36);
    el.style.top = `${rect.top}px`;
    el.style.height = `${rect.height}px`;
    el.style.width = `${width}px`;
    el.style.left = `${side === 'left' ? rect.left : rect.right - width}px`;
  }
}

function centerActivePreset(behavior = 'auto') {
  const bar = document.querySelector('.presets');
  if (!bar) return;
  const active = els.presetBtns.find((btn) => btn.classList.contains('active'));
  if (!active) { updatePresetScrollHint(); return; }
  const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
  const target = clamp(active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2, 0, max);
  try {
    bar.scrollTo({ left: target, behavior: prefersReducedMotion() ? 'auto' : behavior });
  } catch (e) {
    bar.scrollLeft = target;
  }
  updatePresetScrollHint();
}

function setPresetActive(name) {
  state.activePreset = name;
  for (const btn of els.presetBtns) {
    const active = btn.dataset.preset === name;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  }
  if (name) requestAnimationFrame(() => centerActivePreset('smooth'));
}

function goPreset(name) {
  const preset = PRESETS[name];
  if (!preset) return;
  if (state.tracking) toggleTracking(false);
  MapEngine.setView(preset.center, getPresetZoom(name), true);
  setPresetActive(name);
  if (state.airportBoardCode) renderAirportBoard();
}

function toggleLayerSetting(key) {
  if (!(key in settings)) return;
  settings[key] = !settings[key];
  saveSettingsQuiet();
  applySettingsToUi();
}

function showToast(message, tone = '') {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.className = `toast show${tone ? ` ${tone}` : ''}`;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.className = `toast${tone ? ` ${tone}` : ''}`;
  }, 3200);
}

/* --------------------------------------------------------------------------
   20. Resize / visibility / shortcuts
   -------------------------------------------------------------------------- */
let _resizeScheduled = false;
function handleResize() {
  if (_resizeScheduled) return;
  _resizeScheduled = true;
  requestAnimationFrame(() => {
    _resizeScheduled = false;
    AircraftCanvas.resize();
    if (state.mapReady) MapEngine.resize();
    syncBackupMap();
    scheduleOverlayUpdate();
    MapEngine.updateRadarFx();
    updatePresetScrollHint();
    centerActivePreset('auto');
  });
}

function onVisibilityChange() {
  state.lastFrame = performance.now();
  if (document.hidden) {
    stopPolling();
    /* 숨김 상태에서는 지도 이동 자동 재조회 예약도 중지 (Rate limit 보호) */
    if (state.liveViewTimer) { clearTimeout(state.liveViewTimer); state.liveViewTimer = null; }
  } else {
    if (state.mode === 'live') {
      /* 탭 복귀 시 즉시 재개 — 중복 타이머를 막기 위해 유지 중인 타이머를 지우고 한 번만 요청 */
      stopPolling();
      refreshLive();
    } else if (state.mode === 'sync') {
      // an in-flight connect may still resolve; nothing to restart
    }
  }
}

function handleGlobalKeydown(e) {
  const modalOpen = els.settingsModal && els.settingsModal.classList.contains('open');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (modalOpen) closeSettingsModal();
    if (els.searchInput) {
      els.searchInput.focus();
      els.searchInput.select();
      if (els.searchInput.value.trim()) renderSearchResults();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (modalOpen) { e.preventDefault(); closeSettingsModal(); return; }
    if (state.quickOpen) { e.preventDefault(); openQuickFilter(false); return; }
    if (state.airportBoardCode) { e.preventDefault(); closeAirportBoard(); return; }
    if (els.searchResults && !els.searchResults.hidden) {
      e.preventDefault(); hideSearchResults(); if (els.searchInput) els.searchInput.blur(); return;
    }
    if (state.cardOpen) {
      e.preventDefault(); deselectAircraft(); return;
    }
  }
  if (modalOpen) trapModalFocus(e);
}

/* --------------------------------------------------------------------------
   21. Event binding
   -------------------------------------------------------------------------- */
function bindUiEvents() {
  if (els.brandHome) els.brandHome.addEventListener('click', () => goPreset('world'));

  if (els.sweepToggle) {
    els.sweepToggle.addEventListener('click', () => toggleLayerSetting('sweep'));
  }
  if (els.settingsBtn) els.settingsBtn.addEventListener('click', openSettingsModal);
  if (els.ringsToggle) els.ringsToggle.addEventListener('click', () => toggleLayerSetting('rings'));
  if (els.airspaceToggle) els.airspaceToggle.addEventListener('click', () => toggleLayerSetting('airspace'));

  els.presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => goPreset(btn.dataset.preset));
  });

  if (els.zoomInBtn) els.zoomInBtn.addEventListener('click', () => { MapEngine.zoomBy(0.8); setPresetActive(null); });
  if (els.zoomOutBtn) els.zoomOutBtn.addEventListener('click', () => { MapEngine.zoomBy(-0.8); setPresetActive(null); });
  if (els.recenterBtn) els.recenterBtn.addEventListener('click', () => goPreset('world'));

  els.filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.filter));
  });

  /* v2.1 빠른 필터: 비상 스쿼크 · 항공사 · 국가 */
  if (els.emergencyFilterBtn) {
    els.emergencyFilterBtn.addEventListener('click', () => {
      setEmergencyOnly(!state.emergencyOnly);
      if (state.emergencyOnly && state.aircraft.length && !state.aircraft.some((ac) => ac.emergency)) {
        showToast('현재 수신 항공기 중 비상 스쿼크가 없습니다', 'amber');
      }
    });
  }
  if (els.quickFilterBtn) {
    els.quickFilterBtn.addEventListener('click', () => openQuickFilter(!state.quickOpen));
  }
  if (els.closeQuickFilter) els.closeQuickFilter.addEventListener('click', () => openQuickFilter(false));
  if (els.airlineFilterSelect) {
    els.airlineFilterSelect.addEventListener('change', () => setAirlineFilter(els.airlineFilterSelect.value || null));
  }
  if (els.countryFilterSelect) {
    els.countryFilterSelect.addEventListener('change', () => setCountryFilter(els.countryFilterSelect.value || null));
  }
  if (els.quickFilterPopover) {
    els.quickFilterPopover.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('.quick-pick') : null;
      if (!btn) return;
      if (btn.dataset.kind === 'airline') {
        setAirlineFilter(btn.dataset.value === state.airlineFilter ? null : btn.dataset.value);
      } else if (btn.dataset.kind === 'country') {
        setCountryFilter(btn.dataset.value === state.countryFilter ? null : btn.dataset.value);
      }
    });
  }
  if (els.clearQuickFilters) els.clearQuickFilters.addEventListener('click', clearQuickFilters);
  document.addEventListener('pointerdown', (e) => {
    if (!state.quickOpen) return;
    const t = e.target;
    if (t && t.closest && (t.closest('#quickFilterPopover') || t.closest('#quickFilterBtn'))) return;
    openQuickFilter(false);
  });

  /* v2.1 공항 교통 보드 */
  if (els.closeAirportBoard) els.closeAirportBoard.addEventListener('click', closeAirportBoard);
  if (els.airportBoardList) {
    els.airportBoardList.addEventListener('click', (e) => {
      const row = e.target.closest ? e.target.closest('.airport-row') : null;
      if (!row || !row.dataset.id) return;
      const id = row.dataset.id;
      closeAirportBoard();
      selectAircraft(id, { focus: true, source: 'airportBoard' });
    });
  }
  const presetBar = document.querySelector('.presets');
  if (presetBar) {
    presetBar.addEventListener('scroll', updatePresetScrollHint, { passive: true });
  }

  if (els.searchInput) {
    els.searchInput.addEventListener('input', renderSearchResults);
    els.searchInput.addEventListener('focus', () => { if (els.searchInput.value.trim()) renderSearchResults(); });
    els.searchInput.addEventListener('keydown', handleSearchKeydown);
  }
  if (els.searchClear) {
    els.searchClear.addEventListener('click', () => {
      if (!els.searchInput) return;
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      hideSearchResults();
      els.searchInput.focus();
    });
  }
  if (els.searchResults) {
    els.searchResults.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('.search-result') : null;
      if (btn && btn.dataset.id) chooseSearchResult(btn.dataset.id);
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!els.searchResults || els.searchResults.hidden) return;
    if (!e.target.closest || !e.target.closest('.search-wrap')) hideSearchResults();
  });

  if (els.closeCard) els.closeCard.addEventListener('click', deselectAircraft);
  if (els.sheetHandle) els.sheetHandle.addEventListener('click', () => {
    if (!state.cardOpen) return;
    state.cardCollapsed = !state.cardCollapsed;
    if (els.flightCard) els.flightCard.classList.toggle('collapsed', state.cardCollapsed);
    els.sheetHandle.setAttribute('aria-expanded', String(!state.cardCollapsed));
  });
  if (els.trackBtn) els.trackBtn.addEventListener('click', () => toggleTracking());
  if (els.pickupBtn) els.pickupBtn.addEventListener('click', () => openPickup(!state.pickupOpen));
  if (els.pickupAirport) els.pickupAirport.addEventListener('change', () => {
    state.pickupAirport = els.pickupAirport.value || null;
    updatePickupCalc();
  });
  if (els.pickupDrive) els.pickupDrive.addEventListener('change', () => {
    const v = Number(els.pickupDrive.value);
    state.pickupDrive = [20, 30, 45, 60].includes(v) ? v : 30;
    updatePickupCalc();
  });
  if (els.pickupBufferGroup) {
    els.pickupBufferGroup.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button[data-min]') : null;
      if (!btn) return;
      const val = Number(btn.dataset.min);
      if (![30, 45, 60].includes(val)) return;
      state.pickupBuffer = val;
      els.bufferBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      updatePickupCalc();
    });
  }

  /* modal */
  if (els.closeSettings) els.closeSettings.addEventListener('click', closeSettingsModal);
  if (els.settingsModal) {
    els.settingsModal.addEventListener('pointerdown', (e) => {
      if (e.target === els.settingsModal) closeSettingsModal();
    });
  }
  if (els.workerUrlInput) {
    els.workerUrlInput.addEventListener('input', () => setWorkerError(''));
  }
  if (els.tileUrlInput) {
    els.tileUrlInput.addEventListener('input', () => setTileError(''));
  }
  if (els.clearTileUrl) {
    els.clearTileUrl.addEventListener('click', () => {
      if (!els.tileUrlInput) return;
      els.tileUrlInput.value = '';
      setTileError('');
      els.tileUrlInput.focus();
    });
  }
  /* v2.2: 공항 배지·지명·동심원 라벨 오버레이(SVG)의 공항 배지 클릭 → 공항 교통 보드 */
  if (els.mapLabelOverlay) {
    els.mapLabelOverlay.addEventListener('click', (e) => {
      const tag = e.target && e.target.closest ? e.target.closest('.airport-tag') : null;
      if (!tag || !tag.dataset || !tag.dataset.code) return;
      e.stopPropagation();
      openAirportBoard(tag.dataset.code);
    });
    els.mapLabelOverlay.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const tag = e.target && e.target.closest ? e.target.closest('.airport-tag') : null;
      if (!tag || !tag.dataset || !tag.dataset.code) return;
      e.preventDefault();
      openAirportBoard(tag.dataset.code);
    });
  }
  if (els.clearWorker) {
    els.clearWorker.addEventListener('click', () => {
      if (!els.workerUrlInput) return;
      els.workerUrlInput.value = '';
      setWorkerError('');
      els.workerUrlInput.focus();
    });
  }
  if (els.unitGroup) {
    els.unitGroup.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button[data-unit]') : null;
      if (!btn) return;
      els.unitBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  }
  if (els.liveModeGroup) {
    els.liveModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button[data-livemode]') : null;
      if (!btn) return;
      els.liveModeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  }
  if (els.saveSettings) els.saveSettings.addEventListener('click', saveSettingsFromModal);
  if (els.resetSettings) els.resetSettings.addEventListener('click', resetAllSettings);

  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('orientationchange', handleResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('keydown', handleGlobalKeydown);

  window.addEventListener('pagehide', () => { stopPolling(); });
}

/* --------------------------------------------------------------------------
   22. Frame loop + boot
   -------------------------------------------------------------------------- */
function frame(now) {
  requestAnimationFrame(frame);
  if (!state.booted) return;
  if (document.hidden) { state.lastFrame = now; return; }
  let dt = (now - state.lastFrame) / 1000;
  state.lastFrame = now;
  if (!Number.isFinite(dt) || dt < 0) dt = 0;
  dt = clamp(dt, 0, 0.12);

  if (state.mode === 'demo') updateDemo(dt);
  else if (state.mode === 'live') updateLiveInterpolation(now);

  /* v2.0: 모든 항공기(최대 12,000대+)를 한 장의 <canvas>에 매 프레임 일괄 드로잉 */
  AircraftCanvas.draw(now);

  if (state.tracking && state.selectedId && now - state.lastTrackMove > 90) {
    state.lastTrackMove = now;
    trackSelectedCamera(false);
  }

  if (now - state.lastHudSecond > 450) {
    state.lastHudSecond = now;
    updateTimeHud();
  }
  if (now - state.lastStatusUpdate > 900) {
    state.lastStatusUpdate = now;
    if (state.backoffUntil > 0) updateModeUi();
    updateLiveStatusUi();
    if (state.airportBoardCode) renderAirportBoard();
  }
  if (state.cardOpen && now - state.lastCardUpdate > 220) {
    state.lastCardUpdate = now;
    updateCardLive(false);
  }
  if (state.selectedId && now - state.lastTrailUpdate > 900) {
    state.lastTrailUpdate = now;
    updateTrailForSelection(false);
  }
  /* v2.2: 선택 기체 배지 위치가 움직여도 정적 라벨이 겹치지 않도록 주기적으로 재배치(저비용 HTML 재생성) */
  if (state.selectedId && now - state.lastLabelOverlaySync > 650) {
    syncLabelOverlay();
  }
  /* v2.3: DEMO 상세 뷰에서 기체가 이동해도 공항 배지·지명·눈금이 실루엣 아래로 들어가지 않도록 주기 재배치 */
  if (state.mode === 'demo' && !state.selectedId && now - state.lastLabelOverlaySync > 2800) {
    if (MapEngine.getZoom() >= CONFIG.AIRPORT_TAG_MIN_ZOOM) syncLabelOverlay();
    else state.lastLabelOverlaySync = now;
  }
}

function applyUrlPreset() {
  try {
    const params = new URLSearchParams(window.location.search);
    const preset = params.get('preset');
    if (preset && PRESETS[preset]) {
      MapEngine.setView(PRESETS[preset].center, getPresetZoom(preset), false);
      setPresetActive(preset);
    }
  } catch (e) { /* ignore */ }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(window.location.protocol)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline/PWA registration is optional */ });
  }, { once: true });
}

function exposeDebugHooks() {
  window.SKYKR_DEBUG = {
    getState: () => state,
    getSettings: () => ({ ...settings }),
    getPerf: () => ({ ...state.perf }),
    selectAircraft: (id, opts) => selectAircraft(id, opts),
    setFilter,
    setEmergencyOnly,
    setAirlineFilter,
    setCountryFilter,
    clearQuickFilters,
    openQuickFilter,
    openAirportBoard,
    closeAirportBoard,
    computeAirportTraffic,
    getLabelRects: () => AircraftCanvas._labelRects.slice(),
    getReservedAirports: () => AircraftCanvas._reservedAirports.slice(),
    getStaticLabelRects: () => (AircraftCanvas._staticLabels || []).slice(),
    getReservedStatic: () => (AircraftCanvas._reservedStatic || []).slice(),
    getUiBoxes: () => getUiReservedBoxes(true),
    syncLabelOverlay: () => syncLabelOverlay(),
    goPreset,
    applyLiveSnapshot,
    normalizeServerAircraft,
    normalizeGlobalTuple,
    refreshLive: (opts) => refreshLive(opts),
    connectToSource: (opts) => connectToSource(opts),
    hitTest: (x, y, r) => AircraftCanvas.hitTest(x, y, r),
    MapEngine,
    AircraftCanvas,
  };
}

function init() {
  cacheDom();
  bindUiEvents();
  applySettingsToUi();
  AircraftCanvas.init();
  MapEngine.init();
  state.mapReady = true;
  MapEngine.onDrag(onUserDrag);
  MapEngine.onMove(() => scheduleLiveViewCheck());
  MapEngine.onClick(() => { if (state.cardOpen) deselectAircraft(); });
  applySettingsToUi();
  applyUrlPreset();
  scheduleBackupSync();
  updateCounts();
  updateModeUi();
  updateTimeHud();
  updatePresetScrollHint();
  if (settings.workerUrl) connectToSource({ announce: false });
  else startDemo();
  state.booted = true;
  state.lastFrame = performance.now();
  requestAnimationFrame(frame);
  requestAnimationFrame(() => centerActivePreset('auto'));
  registerServiceWorker();
  exposeDebugHooks();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
