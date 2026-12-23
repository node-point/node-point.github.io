/* ============================================================
   군산 3D 타임맵 v14 · 1899 — 2026
   - v14 (2026-12-23): 대표님 승인 5개 항목 — 연혁 정정 · 육지 저수지 색 통일 · 군산CC 연도 분리.
     · 군산CC(옥서면 옥봉리, 4,240,782㎡ · 인공 호수 47만 평): ~2003년 천일염 폐염전 → 2004-06-24 기공 →
       2005-11-16 27홀 → 2006-10-23 36홀 추가 → 2007-05-25 총 81홀 개장.
       복원 바닥(1899~1983)에서 2014 Wayback 사진에 비치던 골프장을 부지 덮개(논밭 타일)로 가리고,
       인공 호수(OSM water_hazard 0.983㎢)는 2004년까지 숨김 · 2005년 33% · 2006년 66% · 2007년부터 100%
       (다른 내륙 호수와 같은 딥 틸블루 #0E5F78 82%). 실제 위성사진(Landsat/Esri) 원본은 그대로 둔다.
     · 육지 안 저수지·호수(은파호수·옥구저수지·옥녀저수지·월명호수·성덕저수지 등): #1994A6 45% →
       전 연도 동일한 딥 틸블루 #0E5F78 82% (Landsat 구간도 82%).
     · 옛 전군도로(번영로, 국도26호선): era 1935 → 1908 (1908년 10월 개통 · 1975년 4차선 확장·벚꽃길).
       OSM 실제 번영로로 개정면~대야면 방향(126.768→126.860)까지 이어 붙임.
       전주~군산 산업화도로(신 전군간도로, 국도21호선 자동차전용도로, 현 새만금북로): era 2010 → 2002
       (2002-05-28 개통 · 45.5km) — OSM 실제 구간으로 126.7745→126.852 연결.
     · 오식도(군산2국가산단): 1989-08-10 지정·편입 · 1993-05-30 착공 · 2007-01-31 준공 →
       섬·매립 폴리곤 전환 연도 1994 → 2007.
     · 새만금 방조제: 1991-11-28 착공 · 1994-07 제1·3호 끝막이 · 2003-06 제4호 끝막이 ·
       2006-04-21 제2호 최종 끝막이(바다가 닫힌 날) · 2010-04-27 준공 · 2022-05-12 수변도시 물막이.
       방조제 선·마스크를 4구간(1~4호)으로 나눠 각 끝막이 연도에 나타나게 하고, 새만금 내측 다짐 연도 2010 → 2006.
     · v13 보존: v13/ · downloads/gunsan-3d-versions/v13/.
   - v13 (2026-12-23): 1984~2013 실제 공공 위성사진(Landsat) 보강 + 1930 자막·글꼴 확인.
     · 1984~2013: USGS/NASA Landsat Collection 2 Level-2 (30m) — Microsoft Planetary Computer STAC
       에서 군산을 담은 cloud-free 에 가까운 path116/row035 장면을 받아 EPSG:3857 격자
       (2400×1765, 38.96 m/px)로 정사 매칭한 WebP 7장(img/v13_sat_*.webp, 총 8.99MB).
       연도표: 1984-07-30 L5 · 1990-03-09 L5 · 1995-02-19 L5 · 2000-05-07 L5 · 2005-10-12 L5 ·
       2010-09-24 L5 · 2013-09-16 L8. 1984~2013 사이 해는 그 해 이하 가장 최근 장면을 쓴다.
       MapLibre image source 레이어 2장(ls-a/ls-b)을 크로스페이드로 갈아 끼워 메모리를 아낀다.
       이 구간은 v12 복원 덮개(논밭·옛 바다·옛 섬·교량 마스크·2026 산림 패턴)를 걷고, 포인트 틴트만
       v12보다 조금 옅게(바다 38%·강 34%·호수 40%·산 30%) 얹고 밝기 상한을 낮춰(bmax 0.72) 위성사진 자체 색이 잘 보이게 했다.
       1899~1983 은 v12 복원/지도 베이스를 유지한다(위성사진이라고 표기하지 않음).
     · HUD 바닥 줄에 실제 표시 중인 연도·위성 출처(‘실제 위성 · Landsat 5 (1990-03-09)’,
       ‘실제 위성 · Esri Wayback (2015-06-24)’, ‘최신 위성 · Esri World Imagery (2026)’)를 그대로 표기.
     · 자막 오타 재검색: 소스 전체 0건(정본 ‘일제강점기’). v12 검수 캡처의 자형은
       컨테이너 폰트 폴백이 ‘강’을 ‘감’처럼 그린 것으로, v13 검수는 한글 폰트(fontconfig)를 물려 확인했다.
   - v12 (2026-12-23): 대표님 승인 — A 자연스러운 반투명 포인트 틴트 + B 검수 결함 9건.
     · A 포인트 틴트(실사 질감 유지): 산·숲에 딥 에메랄드 #2D8A56 37% 틴트(forest-tint-*),
       바다(서해·외항, 2026 포함 전 시대)에 딥 마린 블루 #0B4F7C 40% 틴트 + 해안선 밝은 림 #7DD3FC,
       금강 하구에 리버 시안블루 #1D6E9E 36%, 호수·저수지에 아쿠아 틸 #1994A6 45% + 물가 선 #99F6E4.
       옛 바다(rec-sea)도 같은 #0B4F7C 틴트(rec-sea-tint). 다크(벡터) 보기에도 같은 물빛.
       V-03 동시 해결: 매립 전 옛 섬 몸통(isl-land)을 2026 논밭 사진(v9_field) 대신 저채도 숲·녹지
       타일(img/v12_island_forest.png)로 바꿔 섬 안쪽 현대 격자·건물군 흔적을 없앴다.
     · B 결함 9건: V-02 새만금 방조제 선을 OSM relation 13076572 중심선(86점, 33.9km)으로 재측정,
       UI-01 모바일 390 티치 타깃 전부 44×44px(투명 히트박스·축소 비주얼), UI-02 보조 텍스트 대비 ≥4.5:1,
       UI-03 모바일에서도 다크(벡터) 버튼 노출, UI-04 모바일 축약 출처 배지(ⓘ) 노출,
       UX-01 연도 고정 중 지역 선택 시 자동 재생 안 함, UX-02 IS_MOBILE 분기를 innerWidth<820 기준으로
       (1280×800·1366×768 노트북이 데스크톱 분기), UX-03 라벨 화면 가장자리 8px 안쪽 클립 방지,
       UX-04 속도 순환 1× → 2× → 0.5×.
   - v11 (2026-12-15): 대표님 승인 2가지 — 옛 섬 복원 · 핀치 줌 안정화.
     · 옛 섬: 오식도(무제봉)·내초도·비응도 등 지금 산으로 남은 매립 전 섬이 1899~1980년대 화면에서
       바다에 잠져 보이지 않았다. v11 은 서쪽 매립지의 구릉을 다시 뽑아(data/v11_forest),
       매립 폴리곤에서 섬 몸체를 도려내고(data/v11_reclamation) 섬 땅을 바다·갯벌 '위'에 깔았다.
       매립 완료 연도에 섬과 바다 덮개가 함께 걷히며, 육지로 바뀌는 것이 보인다. 지명 라벨도 그때까지.
     · 핀치 줌 안정화: 휴대폰 pixelRatio 1.25 · maxZoom 15.2 · tileCache 6 · fade 0,
       논밭 덮개 한 장으로 줄임, 옥탑·건물 그림자 생략, zoom 이벤트 대신 zoomend 에서만 라벨 갱신.
       확대·축소 12회 이상 반복에서도 콘솔 에러·페이지 크래시 0건(검수 qa/v11_check.py).
   - v10 (2026-12-15): 위성 소스 2개(setTiles 교체)·antialias off·자연 갯벌 타일·7겹 매립 경계·음악.
     · 메모리/GPU: 위성 8소스를 늘 메모리에 쌓던 구조를 버리고 **2소스**(현재·과거)만 두었다.
       과거 위성은 연도가 바뀔 때 source.setTiles() 로 갈아 끼워, 쓰지 않는 세대의 타일 캐시가
       남지 않게 했다(iOS 사파리 GPU 메모리 초과 = 재생 중 꺼짐의 주된 원인).
       antialias 끔 · 휴대폰은 pixelRatio 1.5 · maxTileCacheSize 축소 · 미리받기 부하 축소.
     · 갯벌: v9 타일에는 새만금 도류제·직선 제방·사각 논이 찍혀 1930년 화면에 21세기 구조물이
       보였다. v10 은 함평만 순수 자연 갯벌만으로 타일을 새로 만들었다(img/v10_tidal1~2).
     · 매립 경계: band 7겹 + 60m 재표본 + 다중 파장 잡음 + Chaikin 스무딩(data/v10_reclamation)
       으로 '계단 4겹'을 없앴다.
     · 음악: 플레이(▶)와 함께 시네마틱 인스트루멘탈(audio/theme.mp3)이 흐르고 ❚❚ 에서 멈춘다.
       🔊/🔇 토글로 언제든 끌 수 있고, 단독실행 HTML 에도 base64 로 들어간다.
   - v9 (2026-12-15): 옛 첫 지도(1899~1945)를 실제 하늘에서 찍은 항공사진처럼 복원하고 고증을 맞췄다.
     · 금강 북쪽 흑백 잘림: Wayback 2014 의 z=14 타일이 서천 구간에서 흑백(전정색) 사진으로
       돌아오고 그 경계가 직선으로 보였다. 2014~2025 위성 소스의 maxzoom 을 13 으로 잡아
       z=13(같은 지역 컬러 촬영본)만 쓰게 해, 전 화면이 끊김 없는 풀컬러 항공사진으로 통일됐다.
     · 조각보 논밭: urban 필지 2,258개를 하나하나 덮던 방식을 버리고, 시대별로 '아직 시가지가
       되지 않은 땅'을 shapely 로 통합한 폴리곤(data/v9_oldland.geojson, 스냅샷 26개)으로 바꿨다.
       구멍 메우기·25m 스무딩을 거쳐 경계는 넓은 페더로 번지고, 그 위를 2026년 실제 논밭
       항공사진(img/v9_field*.jpg) 세 장으로 서로 다른 축척으로 겹쳐 깐다.
     · 뭉개진 갯벌 덩어리: 갯벌 타일을 2026년 실제 갯벌(z=14, 갯골이 살아 있는 축척)에서 다시 떠
       2048px 로 키우고, 매립 폴리곤은 해안선처럼 불규칙하게 흔든 뒤 코어·중간·바깥 3겹으로
       부풀린 다중 페더로 바꿨다(data/v9_reclamation.geojson).
     · 자막 겹침: 좌하단 CHAPTER 자막과 겹치는 인프라 라벨은 화면에서 숨긴다.
     아래는 v8 의 기록이다.
   - v8 (2026-12-15): 연도가 바뀌어도 색감이 튀지 않게 2026년 위성을 기준으로 통일했다.
     · 산·숲 레이어(v8_forest): 2026년 위성의 실제 산림 픽셀로 만든 푸른 초목 타일을
       1899~2026 모든 연도에 깔아, 시대와 상관없이 산이 같은 초록으로 보인다.
     · 위성 소스별 색 보정(PHOTO_ADJUST): 2014~2025 Wayback 7개 + 최신 위성의
       밝기·대비·채도·색조를 2026년 기준으로 각각 맞췄다(scripts/build_v8_color.py).
     · 조명은 모든 시대 순백(#ffffff, 0.58~0.60) — 옛 시대에 노란빛·주황빛이 돌지 않는다.
     · 논밭 덮개·물 타일도 2026년 위성에서 잰 색으로 맞췄다(scripts/build_v8_textures.py).
   아래는 v7.1 까지의 기록이다.
   ------------------------------------------------------------
   군산 3D 타임맵 v7.1 · 1899 — 2026
   - v7.1: 금강을 가로지르는 다리 2곳(동백대교·금강 하굿둑)의 덮개를 바다색에서 '금강 물빛'으로 바꿨다.
     실제 위성사진에서 잰 물빛 타일(#597294)과 넓은 페더로 덮어, 강물 위 검은 막대기처럼 보이던 자국을 지웠다.
     드러난 갯벌(미성평야 등)도 실제 갯벌 표본 톤의 밝은 회갈색 모래 타일로 바꿨다.
   - v7: '덮개'를 걷어냈다.
     · 실제 위성사진 위에 단색(#0c4067 바다 · #5b5344 갯벌)을 칠하던 방식을 없앴다.
       지금 있는 바다·호수는 위성사진 물빛을 그대로 보여주고, 옛 바다·갯벌은
       실측 물빛으로 만든 이음매 없는 표면 텍스처(scripts/build_v7_textures.py)로 덮는다.
     · 경계의 촌스러운 하늘색 테두리 선을 없애고, 같은 색이 번지는 넓은 페더(blur)로 바꿨다.
     · 카메라를 도시에 더 가까이(zoom 12.4대) 당겨 3D 건물이 솟는 모습이 보이게 했다.
     · 1899→2026 127년을 약 60초에 (1년 ≈ 0.5초), 속도 0.5×·1×·2×.
     · 과거 위성 타일을 미리 받아 시대 전환 깜빡임을 줄였다.
   - v6: 재생 내내 카메라는 군산 전역 조감도 한 자리에 고정 (시대별 카메라 이동·드론 비행 제거)
         새만금 방조제·북로는 2010년 이전 화면에서 바다로 완전히 덮인다
   - v5: 옛 연도도 최근 위성사진과 같은 자연색 (세피아·흑백 필터 제거)
         완공 전 교량·방조제가 지나는 수면을 물로 덮어 '없는 다리'를 지운다
   - 실제 OSM 건물 27,548채 + Esri 위성영상(현재·과거 Wayback) + MapLibre GL 3D
   - 5년 주기 시대별 바닥 지도: 개항기 → 산업화기 → 도시도 → 실제 위성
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

/* v7 — 군산 전역 고정 뷰.
   v6의 zoom 11.95는 너무 멀어 3D 건물이 점처럼 보였다. 원도심~나운·수송 신시가지~외항·금강 하구가
   화면을 꽉 채우면서 건물이 솟아오르는 것이 보이는 거리로 당겼다.
   세로 화면(휴대폰)에서는 같은 범위가 들어오도록 조금 더 넓게 잡는다. */
const OVERVIEW_LANDSCAPE = { center: [126.6985, 35.9705], zoom: 12.75, pitch: 55, bearing: 14 };
const OVERVIEW_PORTRAIT = { center: [126.6985, 35.9705], zoom: 12.10, pitch: 52, bearing: 12 };
const isPortrait = () => window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
const overviewView = () => (isPortrait() ? OVERVIEW_PORTRAIT : OVERVIEW_LANDSCAPE);
const OVERVIEW = overviewView();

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

/* v13 — 1984~2013 실제 공공 위성사진 (USGS/NASA Landsat Collection 2 Level-2, 30m).
   Microsoft Planetary Computer STAC(무인증 SAS 토큰)에서 군산 path116/row035 구름 적은 장면을
   받아 EPSG:3857 격자로 정사 매칭한 WebP (자료 설명 data/v13_landsat.json, scripts/build_v13_landsat.py).
   좌표: 좌상단 [126.16,36.20] → 우상단 [127.00,36.20] → 우하단 [127.00,35.70] → 좌하단 [126.16,35.70]. */
const LANDSAT_CORNERS = [[126.16, 36.20], [127.00, 36.20], [127.00, 35.70], [126.16, 35.70]];
const LANDSAT = [
  { year: 1984, date: '1984-07-30', sat: 'Landsat 5', file: 'img/v13_sat_1984.webp', cloud: 1.08, scene: 'LT05_L2SP_116035_19840730_02_T1' },
  { year: 1990, date: '1990-03-09', sat: 'Landsat 5', file: 'img/v13_sat_1990.webp', cloud: 0.83, scene: 'LT05_L2SP_116035_19900309_02_T1' },
  { year: 1995, date: '1995-02-19', sat: 'Landsat 5', file: 'img/v13_sat_1995.webp', cloud: 0.26, scene: 'LT05_L2SP_116035_19950219_02_T1' },
  { year: 2000, date: '2000-05-07', sat: 'Landsat 5', file: 'img/v13_sat_2000.webp', cloud: 0.13, scene: 'LT05_L2SP_116035_20000507_02_T1' },
  { year: 2005, date: '2005-10-12', sat: 'Landsat 5', file: 'img/v13_sat_2005.webp', cloud: 0.03, scene: 'LT05_L2SP_116035_20051012_02_T1' },
  { year: 2010, date: '2010-09-24', sat: 'Landsat 5', file: 'img/v13_sat_2010.webp', cloud: 0.43, scene: 'LT05_L2SP_116035_20100924_02_T1' },
  { year: 2013, date: '2013-09-16', sat: 'Landsat 8', file: 'img/v13_sat_2013.webp', cloud: 0.07, scene: 'LC08_L2SP_116035_20130916_02_T1' },
];
const LANDSAT_FIRST = 1984;
const LANDSAT_LAST = 2013;

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ---------------- 시대 챕터 (카메라 · 자막) ---------------- */
const CHAPTERS = [
  {
    from: 1899, to: 1945, pace: 470, accent: '#c9a24a',
    label: '개항 · 일제강점기', title: '개항과 근대 항구도시',
    line: '금강 하구 갯벌 위에 항구가 열리고, 격자 골목과 붉은 벽돌 창고가 들어섭니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.60, position: [1.05, 222, 30] },
  },
  {
    from: 1946, to: 1969, pace: 500, accent: '#b08a5e',
    label: '전후 복구 · 간척', title: '전후 복구와 서부 갯벌 간척',
    line: '전쟁의 자국 위로 벽돌집이 다시 올라가고, 서쪽 갯벌이 농지로 바뀝니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.58, position: [1.15, 214, 36] },
  },
  {
    from: 1970, to: 1989, pace: 510, accent: '#c2793c',
    label: '산업화 · 외항', title: '외항과 산업단지의 시대',
    line: '바다를 막아 외항을 쌓고, 소룡동에 공장이 들어섭니다. 나운동에 첫 아파트가 섭니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.60, position: [1.12, 220, 33] },
  },
  {
    from: 1990, to: 1999, pace: 520, accent: '#5f9a86',
    label: '택지개발 · 하굿둑', title: '금강 하굿둑과 택지개발',
    line: '금강 하구가 민물호수로 바뀌고, 1991년 새만금 방조제가 첫 삽을 뜹니다. 수송·나운에 새 택지가 열립니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.58, position: [1.15, 216, 34] },
  },
  {
    from: 2000, to: 2014, pace: 545, accent: '#6b93b8',
    label: '새만금 방조제', title: '새만금, 바다를 가두다',
    line: '2006년 최종 끝막이로 33.9km 방조제가 바다를 닫고, 2010년 준공과 함께 401㎢ 갯벌이 땅이 됩니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.59, position: [1.15, 210, 32] },
  },
  {
    from: 2015, to: 2026, pace: 560, accent: '#8fb0c9',
    label: '신도심 · 현대', title: '신도심과 현대 군산',
    line: '수송·미장으로 도시의 무게중심이 옮겨가고, 새만금이 새 무대가 됩니다.',
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.60, position: [1.05, 220, 30] },
  },
];
CHAPTERS.forEach((c, i) => { c.index = i; c.range = `${c.from} – ${c.to}`; });

const FINALE = {
  index: -1, accent: '#9dbbd4', label: '2026 군산 전역', title: '지금, 2026년의 군산',
  line: '갯벌이 땅이 되고, 27,548채가 그린 군산의 시간.',
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.58, position: [1.15, 214, 33] },
};

/* ---------------- 시대 바닥 지도 (5년 주기 스냅샷) ---------------- */
/* 바닥 지도가 완전히 바뀌는 네 시대. 1899~1945 는 한지·고지도, 1946~1989 는 빛바랜 항공사진,
   1990~2009 는 선명한 도시도, 2010~2026 은 실제 위성 + 3D */
/* v5 — 네 시대 모두 최근 위성사진과 같은 자연색. 색 보정은 공통값 하나로 통일하고,
   바랜 필름·한지 질감은 없앴다. 시대 차이는 '바닥에 깔리는 내용'(논밭 덮개·옛 도로·물)으로만 낸다. */
const PHOTO_PAINT = { sat: 0.18, con: 0.03, bmin: 0.0, bmax: 1.0, hue: 0 };
/* v13 — Landsat 진천연색 합성본은 이미 백분위 스트레치·채도 보정(1.22)을 마쳤다.
   앱의 다른 시대 화면과 톤을 맞추기 위해 밝기 상한을 낮추고(bmax 0.72) 대비·채도를 살짝 올린다. */
const LS_ADJUST = { sat: 0.14, con: 0.10, bmin: 0.0, bmax: 0.72, hue: 0 };

/* v8 — 위성 소스별 색 보정값.
   2026년 최신 위성(sat-cur)을 기준으로 삼아, 같은 지역의 2014~2025 Wayback 타일을 받아
   밝기·대비·채도·색조 통계를 맞췄다(scripts/build_v8_color.py, 원자료 data/v8_photo_adjust.json).
   연도가 바뀌어도 평균 색이 2026년과 같아지므로, 시대 전환 때 화면이 노랗거나 파랗게 튀지 않는다. */
const PHOTO_ADJUST = {
  'sat-cur': { sat: 0.15, con: 0.03, bmin: 0.0, bmax: 1.0, hue: 0.0 },
  'sat-wb2014': { sat: -0.025, con: -0.03, bmin: 0.021, bmax: 0.95, hue: 0.0 },
  'sat-wb2015': { sat: -0.025, con: -0.03, bmin: 0.021, bmax: 0.95, hue: 0.0 },
  'sat-wb2017': { sat: -0.025, con: -0.03, bmin: 0.021, bmax: 0.95, hue: 0.0 },
  'sat-wb2019': { sat: 0.102, con: -0.002, bmin: 0.046, bmax: 0.983, hue: 0.0 },
  'sat-wb2021': { sat: 0.112, con: -0.016, bmin: 0.031, bmax: 0.953, hue: 0.0 },
  'sat-wb2023': { sat: 0.117, con: -0.017, bmin: 0.035, bmax: 0.958, hue: 0.0 },
  'sat-wb2025': { sat: 0.103, con: -0.014, bmin: 0.021, bmax: 0.95, hue: 0.0 },
  'ls1984': LS_ADJUST, 'ls1990': LS_ADJUST, 'ls1995': LS_ADJUST, 'ls2000': LS_ADJUST,
  'ls2005': LS_ADJUST, 'ls2010': LS_ADJUST, 'ls2013': LS_ADJUST,
};

const ERAS = [
  {
    id: 'hani', from: 1899, to: 1945, name: '개항기 · 자연색 복원',
    note: '색은 최근 위성사진과 같게 두고, 시가지가 되기 전 땅만 실제 논밭 항공사진으로 덮었습니다.',
    accent: '#c9a24a',
    grade: 'none',
    paper: 0, grain: 0.02, vig: 0.05,
    photo: PHOTO_PAINT,
    tint: { color: '#ffffff', opacity: 0 },
    road: { grid: '#6b6154', minor: '#6f6557', major: '#7d7264', width: 0.85, opacity: 0.34 },
    water: 0.97,
  },
  {
    id: 'print', from: 1946, to: 1989, name: '산업화기 · 자연색',
    note: '1983년까지는 복원 바닥, 1984년부터는 Landsat 5 실제 위성사진 위에 그 시절 도로망을 얹습니다.',
    accent: '#c2793c',
    grade: 'none',
    paper: 0, grain: 0.02, vig: 0.05,
    photo: PHOTO_PAINT,
    tint: { color: '#ffffff', opacity: 0 },
    road: { grid: '#7a7062', minor: '#776d60', major: '#8a7f6f', width: 1, opacity: 0.32 },
    water: 0.97,
  },
  {
    id: 'digital', from: 1990, to: 2009, name: '도시도 · 자연색',
    note: '1990~2009년은 Landsat 5 실제 위성사진(1990·1995·2000·2005년 장면) 위에 그 시절 도로망을 얹습니다.',
    accent: '#5f9a86',
    grade: 'none',
    paper: 0, grain: 0.015, vig: 0.04,
    photo: PHOTO_PAINT,
    tint: { color: '#ffffff', opacity: 0 },
    road: { grid: '#c8bfae', minor: '#b8b0a1', major: '#d6ccb9', width: 1.15, opacity: 0.34 },
    water: 0.96,
  },
  {
    id: 'photo', from: 2010, to: 2026, name: '실제 위성 + 3D',
    note: '2010~2013년은 Landsat 실제 위성, 2014~2025년은 Esri Wayback, 2026년은 Esri 최신 위성사진입니다.',
    accent: '#8fb0c9',
    grade: 'none',
    paper: 0, grain: 0.015, vig: 0.04,
    photo: PHOTO_PAINT,
    tint: { color: '#ffffff', opacity: 0 },
    road: { grid: '#ffffff', minor: '#ffffff', major: '#ffffff', width: 1, opacity: 0 },
    water: 0.1,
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

/* 매립 레이어 표면 — v7: 단색 대신 실측 물빛으로 만든 이음매 없는 텍스처.
   색은 Esri World Imagery(군산 앞바다·새만금) 표본의 중앙값을 기준으로 만들었다.
     sea  : 바다(#0a2631 계열)
     flat : 새만금 안쪽 — 물이 남은 얕은 갯벌과 마른 모래톱이 섞인 muddy teal
     tidal: 드러난 갯벌 — 회갈색 모래 + 조수 골
     lake : 금강호 같은 담수호(밝은 모드에서만) */
const SURF = {
  /* v10 — 옛 바다: v7 의 깊은 남색 타일은 주변 해수(탁한 청록)와 톤이 너무 달라
     경계에 검은 덩어리로 떠 보였다. 같은 결에 색만 주변 물빛(#46524e)으로 맞춘 타일을 쓴다. */
  sea:   { pat: 'tex-v10-sea', edge: '#394742', patOp: 0.97 },
  flat:  { pat: 'tex-v7-flat', edge: '#31423b', patOp: 0.97 },
  /* v9 — 드러난 갯벌: 2026년 실제 갯벌(z=14)의 갯골·모래톱을 그대로 뜬 2048 타일.
     v8 의 작은 타일(pixelRatio 3.4)은 화면에서 12배로 늘어나 매끈한 찰흙 덩어리처럼 보였다. */
  tidal: { pat: 'tex-v10-tidal', edge: '#7a7566', patOp: 0.94 },
  lake:  { pat: 'tex-v7-sea',  edge: '#123b3b', patOp: 0.95 },
};
const REC_KINDS = ['tidal', 'flat', 'sea', 'lake'];
/* v10 — 매립·간척 폴리곤은 band 0(코어) … 6(가장 바깥) 일곱 겹이다.
   겹 사이 투명도 차이를 0.10 이하로 두어, 바깥으로 나갈수록 물·땅에 천천히 섞여 든다
   (v9 의 네 겹은 겹마다 차가 커서 경계가 '계단 4겹'으로 보였다). */
const REC_BAND_OP = ['match', ['get', 'band'],
  6, 0.04, 5, 0.07, 4, 0.11, 3, 0.16, 2, 0.24, 1, 0.50, 1];

/* v7.1 — 금강을 가로지르는 다리 2곳(동백대교·금강 하굿둑)은 바다색이 아니라 금강 물빛으로 덮는다.
   이 두 곳의 마스크가 깊은 바다색(#0a2631)이라 옅은 청회색 강물 위에 검은 막대기처럼 튀던 것을,
   마스크가 놓인 자리의 강물 픽셀을 직접 재서 맞춘 물빛으로 바꾸고 경계를 넓게 번지게 했다.
   (마스크를 켠 화면과 끈 화면의 같은 픽셀을 비교해 차이 2~3단계 이내로 맞춘 값) */
const RIVER = {
  pat: 'tex-v7-river',
  color: '#597294',
  // 마스크마다 주변 금강 물빛이 조금 다르므로 그 자리 물빛을 따로 쓴다.
  // v7.2 — 마스크가 실제 다리·둑 자리로 옮겨간 뒤 그 자리 화면 픽셀을 다시 재서 맞췄다.
  //   v7.2 — 피처마다 'col'(그 자리 물빛)을 넣어 두었으므로 그것을 그대로 쓴다.
  byName: ['to-color', ['coalesce', ['get', 'col'], '#597294']],
  // 위성 모드에서 물빛을 그대로 두고 6%만 남겨, 아래 위성사진의 물결·음영이 비쳐 보이게 한다
  fillOp: 0.93,
};
/* v7.2 — 마스크를 band 2(바깥)·1(중간)·0(코어) 세 겹으로 깔아 경계가 곧은 선으로 보이지 않게 한다. */
const RIVER_OP = ['match', ['get', 'band'], 2, 0.13, 1, 0.34, RIVER.fillOp];
const RIVER_BRIDGES = ['동백대교', '금강 하굿둑'];
const isRiverBridge = ['in', ['get', 'name'], ['literal', RIVER_BRIDGES]];

/* v12 — 산·숲 레이어 스타일.
   2026년 위성 산림 표본 타일 위에 딥 에메랄드 그린(#2D8A56) 반투명 틴트를 37%로 얹는다
   (forest-tint-lo/hi — 아래 forest 패턴 레이어 바로 위). 실사 타일의 잎 결은 그대로 비친다. */
const FOREST = { op: 0.8, opDark: 0.42, edge: '#4a6850', edgeOp: 0.3, edgeOpDark: 0.24,
  tint: '#2D8A56', tintOp: 0.37, tintOpDark: 0.22 };

/* v12 — 현재 수면(바다·금강·호수) 레이어 스타일.
   위성 모드에서는 위성사진 물빛을 그대로 두지 않고, 물 종류별 포인트 컬러 반투명 틴트를 얹는다
   (실사 질감 유지): 바다 #0B4F7C 40% + 해안선 림 #7DD3FC · 강 #1D6E9E 36%.
   v14 — 육지 안 저수지·호수(은파호수·옥구저수지·옥녀저수지·월명호수·성덕저수지 등)는
   40~45% 반투명(#1994A6)이라 바닥 색에 따라 들쭉날쭉했다. 전 연도 동일한 진한 딥 틸블루
   #0E5F78 · 불투명도 82% 로 일괄 통일한다(복원 바닥·Landsat·Wayback·2026 모두 같은 값).
   다크(벡터) 모드에서는 같은 색으로 95% 채운다. */
const WATER = {
  sea: '#0B4F7C', river: '#1D6E9E', lake: '#0E5F78',
  seaTint: 0.40, riverTint: 0.36, lakeTint: 0.82,
  darkOp: 0.95, texOpacity: 0,
  rimSea: '#7DD3FC', rimLake: '#99F6E4',
  rimSeaOp: 0.55, rimRiverOp: 0.30, rimLakeOp: 0.55,
  glowSea: 'rgba(125,211,252,.28)', glowLake: 'rgba(153,246,228,.22)',
  glowOp: 0.12, glowOpDark: 0.25,
  edgeW: 1.2,
};

/* v14 — 군산CC(옥서면 옥봉리) 연도 분리.
   ~2003년 천일염 폐염전 → 2004-06-24 기공식 → 2005-11-16 27홀 등록 → 2006-10-23 36홀 추가 →
   2007-05-25 총 81홀 개장(인공 호수 47만 평 완성).
   · 복원 바닥(1899~1983)에서는 2014 Wayback 사진에 찍힌 골프장이 옛 지도에 비치지 않도록
     부지(OSM way 95038747, 4.19㎢)를 논밭 타일로 덮는다(1984~2013 Landsat·2014~ 위성에서는 안 덮음).
   · 인공 호수(OSM golf=water_hazard, 0.983㎢)는 2004년까지 숨김 · 2005년 33% · 2006년 66% · 2007년부터 100%. */
const GSCC = { coverUntil: 2004, partial: { 2004: 0, 2005: 0.33, 2006: 0.66 } };
function gunsanCCFactor(y) {
  if (y >= 2007) return 1;
  if (y <= 2003) return 0;
  return GSCC.partial[y] ?? 0;
}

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
  'rail', '#98835f', 'bridge', '#cfc4ad', 'dike', '#a9bfb6',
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
  /* v11 — 옛 섬. 매립 전 화면에서 오식도·비응도·내초도가 바다 위의 섬으로 보이는 자리.
     전역 조감도는 원도심을 꽉 차게 담느라 서쪽 섬이 화면 밖으로 밀리므로, 섬을 보고 싶을 때 쓸 자리를 따로 둔다. */
  islands:  { center: [126.5600, 35.9560], zoom: 12.85, pitch: 54, bearing: -12, label: '매립 전 옛 섬' },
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
  sea: null,
  water: null,
  bridgeMasks: null,
  forest: [],
  oldland: [],
  islands: [],          // v11 — 매립 전 옛 섬(몸체 폴리곤 + 매립 완료 연도)
  islAlpha: {},         // 섬 id -> 0..1 (바다·갯벌 덮개와 같이 걷힌다)
  infraFeatures: [],
  infraProg: {},
  chapterIndex: 0,
  phase: 'chapter',
  uiHidden: false,
  autoStarted: false,
  pace: 900,
  animId: null,
  playTimer: null,
  recAnim: null,
  infraAnim: null,
  wbId: null,
  lsOn: false,          // v13 — Landsat 실제 위성 레이어 표시 중
  lsLayer: null,        // 지금 보이는 ls-a / ls-b
  lsYear: null,         // 지금 올려진 Landsat 장면 연도
  lsFade: null,         // 크로스페이드 rAF 핸들
  ccSite: null,         // v14 — 군산CC 부지(복원 바닥 덮개용)
  ccLake: null,         // v14 — 군산CC 인공 호수(2007년부터 표시)
  lastInteract: 0,
};

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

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

/* v10 — 위성 소스는 두 개만 둔다.
   v9 은 8개(Wayback 7 + 최신 1)를 스타일 소스로 만들어 늘 살아 있게 했고, 그 8개가 각자 타일
   캐시를 들고 있어 아이폰 사파리에서 재생 도중 GPU 메모리를 넘겨 탭이 꺼졌다.
   이제 'sat'(최신)과 'sat-wb'(과거, 한 자리)만 두고, 과거 연도가 바뀌면 setTiles() 로 주소만
   갈아 끼운다 — 갈아 끼울 때 그 소스의 타일 캐시가 통째로 비워지므로 옛 세대 타일이 남지 않는다.
   (과거 위성은 z=13 원본만 쓴다. 2014년 소스의 z=14 는 서천 구간이 흑백으로 끊겨 직선 절단선이
    보였고, 조감도용이라 z=13 확대만으로 화면에 충분하다.) */
function photoSources() {
  return {
    sat: { type: 'raster', tiles: [SAT_CUR], tileSize: 256, maxzoom: 19, attribution: 'Esri World Imagery' },
    'sat-wb': { type: 'raster', tiles: [wbTiles(WAYBACK[0].id)], tileSize: 256, maxzoom: 13, attribution: 'Esri Wayback' },
  };
}

function baseStyle() {
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070a0e' } },
  ];
  for (const id of ['sat', 'sat-wb']) {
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
    paint: { 'fill-color': WATER.lake, 'fill-opacity': 0.96 },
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
      bnd: { type: 'geojson', data: dataRef('data/gunsan_boundary.geojson') },
      ctx: { type: 'geojson', data: dataRef('data/gunsan_context.geojson') },
    }),
    layers,
    light: CHAPTERS[0].light,
    transition: { duration: 260, delay: 0 },
  };
}

/* v10 — 기기 판별. 아이폰·안드로이드의 좁은 화면은 GPU 메모리가 특히 짧다. */
const IS_TOUCH = (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
/* v12 — UX-02: 예전에는 min(innerWidth, innerHeight)<820 이라 1280×800·1366×768 노트북이
   세로 높이 때문에 모바일 분기(pixelRatio 1.25·maxZoom 15.2·tileCache 6·fade 0·옥탑/그림자 없음)를
   탔다. 이제는 가로 폭 innerWidth<820 또는 터치 포인터(pointer:coarse) 일 때만 휴대폰 분기다. */
const SMALL_SCREEN = window.innerWidth < 820;
const IS_MOBILE = IS_TOUCH || SMALL_SCREEN;
/* v11 — 아이폰 사파리 '핀치 줌 반복 → 탭 꺼짐' 대응.
   v10 은 휴대폰 pixelRatio 1.5 · maxZoom 19 · tileCache 12 · fade 200ms 였다.
   손가락으로 확대·축소를 반복하면 그때마다 19줌 위성 타일과 27,548채 압출 지오메트리가
   새로 만들어져 iOS Safari 의 GPU 메모리 한도를 넘고 페이지가 통째로 죽었다.
   v11 은 휴대폰에서 ① pixelRatio 1.25 ② maxZoom 15.2 ③ tileCache 6 ④ 타일 페이드 0
   으로 올릴 수 있는 해상도·타일 수를 못 박아, 확대·축소를 몇 번을 반복해도 새로 쌓이는 것이
   없게 했다. 데스크톱 값은 v10 그대로다. */
const DPR = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.25 : 2);
const MAXZOOM = IS_MOBILE ? 15.2 : 19;        // 핀치로 올릴 수 있는 최대 확대
const TILE_CACHE = IS_MOBILE ? 6 : 32;        // 동시에 들고 있는 타일 장수
const TILE_FADE = IS_MOBILE ? 0 : 200;        // 타일 교체 페이드(0 = 이전 타일을 겹쳐 그리지 않음)

const map = new maplibregl.Map({
  container: 'map',
  style: baseStyle(),
  center: OVERVIEW.center,
  zoom: OVERVIEW.zoom,
  pitch: OVERVIEW.pitch,
  bearing: OVERVIEW.bearing,
  maxPitch: 78,
  minZoom: 9.2,
  maxZoom: MAXZOOM,
  attributionControl: false,
  /* v10 — 안정화. antialias 는 모든 기기에서 끈다(MSAA 버퍼 하나가 GPU 메모리를 크게 먹는다. 3D
     지도에서 계단은 raster-fade·건물 색면에서는 거의 눈에 띄지 않는다).
     pixelRatio 상한 1.25(휴대폰)·2(데스크톱)로 3배 화면의 과다 해상도를 막는다. */
  antialias: false,
  pixelRatio: DPR,
  maxTileCacheSize: TILE_CACHE,
  refreshExpiredTiles: false,
  fadeDuration: TILE_FADE,
  /* 휴대폰은 타일을 조금 늦게 걷어 메모리를 아끼고, 재생 중 화면 밖 타일을 미리 받지 않는다 */
  maxParallelImageRequests: IS_MOBILE ? 8 : 16,
  /* 지구본을 옆으로 돌려 같은 화면을 여러 번 그리지 않는다 — 저줌에서 그리기·메모리 모두 줄어든다 */
  renderWorldCopies: false,
});

map.addControl(new maplibregl.AttributionControl({
  compact: true,
  customAttribution:
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Esri World Imagery · Esri Wayback · USGS/NASA Landsat',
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
const islandLabelEls = [];   // v11 — 매립 전 옛 섬 지명(오식도·내초도·비응도)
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
/* v11 — 옛 섬 지명.
   오식도·내초도·비응도는 매립으로 땅과 이어지기 전까지 바다·갯벌 위의 섬이었다.
   그 해가 지나면 라벨도 사라져, '섬 → 육지'로 바뀌는 흐름이 글자로도 드러난다. */
function buildIslandLabels() {
  for (const it of state.islands) {
    if (!it.label) continue;
    const el = document.createElement('div');
    el.className = 'island-label';
    el.innerHTML = `<b>${escapeHtml(it.name)}</b><i>매립 전 섬</i>`;
    el.style.display = 'none';
    new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(it.label).addTo(map);
    /* v14 — 라벨은 label_until(오식도 1993 = 착공) 까지만, 섬 몸통·매립 마스크는 year(오식도 2007 = 준공) 까지 */
    islandLabelEls.push({ el, year: it.label_until ?? it.year });
  }
}
function syncLabels() {
  const z = map.getZoom();
  /* v11 — 확대·축소 중 매 프레임 이 블록을 다시 돌면, 페인트 속성을 다시 세팅할 때마다 27,548채
     건물 레이어가 다시 그려진다(아이폰에서 핀치 줌을 반복할 때 꺼지던 부하의 한 갈래였다).
     값이 실제로 바뀐 때만 적용하고, 좌표 계산은 한 프레임에 한 번만 한다. */
  const deep = z >= 13;
  if (deep !== syncLabels._deep) {
    syncLabels._deep = deep;
    // 옥탑·바닥 그림자는 확대했을 때만 보이는 크기 — 조감도(zoom<13)에서는 투명하게 둔다.
    // (레이어 visibility 를 껐다 켜면 타일을 다시 깔면서 렌더러가 죽는 사례가 있어 투명도로 처리한다)
    if (map.getLayer('shadow')) map.setPaintProperty('shadow', 'fill-opacity', (deep && !IS_MOBILE) ? 0.26 : 0);
    if (map.getLayer('roof')) map.setPaintProperty('roof', 'fill-extrusion-opacity', deep ? 0.98 : 0);
  }
  const showLandmark = z >= 13.3;
  if (showLandmark !== syncLabels._lm) {
    syncLabels._lm = showLandmark;
    for (const el of landmarkEls) el.style.display = showLandmark ? '' : 'none';
  }
  const showInfra = z >= 11.2;
  for (const it of infraEls) {
    const want = (showInfra && state.year >= it.year) ? '' : 'none';
    if (it.el.style.display !== want) it.el.style.display = want;
  }
  // v11 — 옛 섬 지명: 매립이 끝나기 전 연도에만 보인다(군산 전역 조감도부터)
  const showIsland = z >= 10.9;
  for (const it of islandLabelEls) {
    const want = (showIsland && state.year < it.year) ? '' : 'none';
    if (it.el.style.display !== want) it.el.style.display = want;
  }
  // v9 — 라벨이 좌하단 CHAPTER 자막이나 하단 타임라인 위에 걸치면 겹쳐 읽기 어렵다.
  // 화면 좌표로 재어 겹치는 라벨은 `.is-avoid` 로 술깁는다(지도·카메라는 그대로).
  if (!syncLabels._raf) {
    syncLabels._raf = requestAnimationFrame(() => { syncLabels._raf = 0; avoidHudLabels(); });
  }
}
const _hiddenEls = [];
function avoidHudLabels() {
  const boxes = ['#hud', '#dock'].map((s) => { const e = $(s); return e && !e.hidden ? e.getBoundingClientRect() : null; })
    .filter(Boolean);
  const hit = (a, b) => a.left < b.right + 8 && a.right > b.left - 8 && a.top < b.bottom + 8 && a.bottom > b.top - 8;
  const all = [...landmarkEls, ...infraEls.map((it) => it.el), ...islandLabelEls.map((it) => it.el)];
  /* v12 — UX-03: 모바일 2026 화면에서 '금강 하굿둑 1990' 라벨이 오른쪽 화면 경계에서 글자가 잘렸다.
     자막·타임라인과 겹치는 라벨뿐 아니라, 화면 좌우·상하 8px 밖으로 걸치는 라벨도 숨긴다. */
  const vw = window.innerWidth, vh = window.innerHeight, M = 8;
  for (const el of all) {
    if (el.style.display === 'none') { el.classList.remove('is-avoid'); continue; }
    const r = el.getBoundingClientRect();
    const offEdge = r.left < M || r.right > vw - M || r.top < M || r.bottom > vh - M;
    const bad = offEdge || boxes.some((b) => hit(r, b));
    el.classList.toggle('is-avoid', bad);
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

/* v7 — 안개(fog)를 걷었다.
   시대별 안개는 화면 전체를 뿌옇게 덮어 위성사진의 결을 죽였고, 재생 중 시대가 바뀔 때
   setFog 를 다시 호출하는 과정에서 렌더러가 죽는 사례도 확인됐다(스위프트셰이더). 조명만 시대에 맞춰 바꾼다. */
function applyMood(ch) {
  try { if (typeof map.setLight === 'function') map.setLight(ch.light); } catch (e) { /* 버전차 무시 */ }
  document.documentElement.style.setProperty('--era', ch.accent);
}

/* v6 — 카메라는 움직이지 않는다.
   예전의 시대별 드론 비행·줌인·줌아웃·회전(drift)은 모두 걷어냈고, 챕터는 자막·조명만 바다. */
function enterChapter(i) {
  const ch = CHAPTERS[i];
  if (!ch) return;
  state.chapterIndex = i;
  state.phase = 'chapter';
  applyMood(ch);
  updateHud(state.year);
}
function flyToFinale() {
  state.phase = 'finale';
  applyMood(FINALE);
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
    const photo = photoLabel(state.year);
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

/* 바닥 지도 이름 — v13: 실제 표시 중인 연도·위성 출처를 그대로 밝힌다.
   · 1899~1983: 복원 바닥 (실제 위성이라고 부르지 않는다)
   · 1984~2013: USGS/NASA Landsat 5·8 실제 위성 (그 해 이하 가장 최근 장면)
   · 2014~2025: Esri World Imagery Wayback · 2026: Esri World Imagery 최신 */
function landsatFor(y) {
  if (y < LANDSAT_FIRST || y > LANDSAT_LAST) return null;
  let best = LANDSAT[0];
  for (const l of LANDSAT) if (l.year <= y) best = l;
  return best;
}
function waybackFor(y) {
  let best = WAYBACK[0];
  for (const w of WAYBACK) if (w.year <= y) best = w;
  return best;
}
function photoFor(y) {
  if (y >= END_YEAR) return 'sat-cur';
  if (y >= 2014) return `sat-wb${waybackFor(y).year}`;
  const l = landsatFor(y);
  if (l) return `ls${l.year}`;
  return 'base';
}
const isLandsatPhoto = (t) => typeof t === 'string' && t.startsWith('ls');
function photoLabel(y) {
  const target = photoFor(y);
  if (target === 'base') return '복원 바닥';
  if (target === 'sat-cur') return '최신 위성 · Esri World Imagery (2026)';
  if (isLandsatPhoto(target)) {
    const l = LANDSAT.find((x) => `ls${x.year}` === target);
    return l ? `실제 위성 · ${l.sat} (${l.date})` : '';
  }
  const w = WAYBACK.find((x) => `sat-wb${x.year}` === target);
  return w ? `실제 위성 · Esri Wayback (${w.date})` : '';
}

/* ---------------- 5년 스냅샷 적용 ---------------- */
const PHOTO_LAYERS = ['sat', 'sat-wb'];
const activeSatLayer = () => (state.photo === 'sat-cur' ? 'sat' : 'sat-wb');

/* v13 — Landsat 이미지 레이어 2장을 번갈아 쓰며 크로스페이드한다.
   한 번에 2장(디코딩 약 2×17MB)만 들고 있어, 7개 연도를 모두 소스로 올리지 않는다. */
const LS_LAYERS = ['ls-a', 'ls-b'];
const LS_FADE_MS = 620;

function ensureLandsatLayers(entry) {
  if (map.getSource('ls-a')) return true;
  if (!map.getLayer('ground')) return false;
  try {
    /* 첫 장면을 곧바로 url 로 넣는다 — 1984 를 먼저 받았다가 바꿔 끼우면 중단된 요청(AbortError)이 남는다. */
    const url = (entry || LANDSAT[0]).file;
    map.addSource('ls-a', { type: 'image', url, coordinates: LANDSAT_CORNERS });
    map.addSource('ls-b', { type: 'image', url, coordinates: LANDSAT_CORNERS });
    for (const id of LS_LAYERS) {
      map.addLayer({
        id, type: 'raster', source: id, minzoom: 0, maxzoom: 20,
        layout: { visibility: 'none' },
        paint: {
          'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'linear',
          'raster-saturation': LS_ADJUST.sat, 'raster-contrast': LS_ADJUST.con,
          'raster-brightness-min': LS_ADJUST.bmin, 'raster-brightness-max': LS_ADJUST.bmax,
          'raster-hue-rotate': LS_ADJUST.hue,
        },
      }, 'ground');
    }
  } catch (e) {
    console.warn('landsat layer failed', e);
    return false;
  }
  return true;
}

function fadeLandsat(nextLayer, toOpacity, ms) {
  const ids = LS_LAYERS.filter((id) => map.getLayer(id));
  if (!ids.length) return;
  if (state.lsFade) { cancelAnimationFrame(state.lsFade); state.lsFade = null; }
  const from = {};
  for (const id of ids) from[id] = Number(map.getPaintProperty(id, 'raster-opacity') || 0);
  const t0 = performance.now();
  const step = (t) => {
    // rAF 타임스탬프는 performance.now() 보다 살짝 이를 수 있어 0~1 로 꼭 물린다
    const p = Math.max(0, Math.min(1, (t - t0) / Math.max(1, ms)));
    const e = easeInOutCubic(p);
    for (const id of ids) {
      const target = id === nextLayer ? toOpacity : 0;
      const v = from[id] + (target - from[id]) * e;
      try { map.setPaintProperty(id, 'raster-opacity', Math.max(0, Math.min(1, v))); } catch (err) { /* 무시 */ }
    }
    if (p < 1) {
      state.lsFade = requestAnimationFrame(step);
    } else {
      state.lsFade = null;
      for (const id of ids) {
        try {
          map.setPaintProperty(id, 'raster-opacity', id === nextLayer ? toOpacity : 0);
          if (id !== nextLayer) map.setLayoutProperty(id, 'visibility', 'none');
        } catch (err) { /* 무시 */ }
      }
    }
  };
  state.lsFade = requestAnimationFrame(step);
}

function showLandsat(entry, opts = {}) {
  const fresh = !map.getSource('ls-a');
  if (fresh) {
    if (!ensureLandsatLayers(entry)) return;
    // 두 레이어가 이미 entry.file 로 만들어졌으므로 그대로 페이드 인만 한다.
    state.lsLayer = LS_LAYERS[0];
    state.lsYear = entry.year;
    state.lsOn = true;
    if (state.mode !== 'sat' || !map.getLayer('ls-a')) return;
    map.setLayoutProperty('ls-a', 'visibility', 'visible');
    try { map.setPaintProperty('ls-a', 'raster-opacity', 0); } catch (e) { /* 무시 */ }
    fadeLandsat('ls-a', 1, opts.instant ? 120 : LS_FADE_MS);
    return;
  }
  if (state.lsOn && state.lsYear === entry.year && state.lsLayer) return;
  const cur = state.lsLayer || LS_LAYERS[0];
  const next = cur === 'ls-a' ? 'ls-b' : 'ls-a';
  const url = entry.file;
  const swap = () => {
    try {
      const src = map.getSource(next);
      if (src && typeof src.updateImage === 'function') src.updateImage({ url, coordinates: LANDSAT_CORNERS });
    } catch (e) { console.warn('ls updateImage', e); }
    state.lsLayer = next;
    state.lsYear = entry.year;
    state.lsOn = true;
    if (state.mode !== 'sat' || !map.getLayer(next)) return;
    map.setLayoutProperty(next, 'visibility', 'visible');
    try { map.setPaintProperty(next, 'raster-opacity', 0); } catch (e) { /* 무시 */ }
    fadeLandsat(next, 1, opts.instant ? 120 : LS_FADE_MS);
  };
  try {
    const img = new Image();
    img.onload = swap;
    img.onerror = swap;
    img.src = url;
  } catch (e) { swap(); }
}

function hideLandsat(opts = {}) {
  if (!state.lsLayer && !state.lsOn) return;
  state.lsOn = false;
  fadeLandsat(null, 0, opts.instant ? 100 : LS_FADE_MS);
  state.lsLayer = null;
  state.lsYear = null;
}

function setPhoto(y, opts = {}) {
  const target = photoFor(y);
  if (target === state.photo) return;
  state.photo = target;
  document.body.dataset.photo = target;

  if (isLandsatPhoto(target)) {
    const entry = LANDSAT.find((x) => `ls${x.year}` === target);
    for (const id of PHOTO_LAYERS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    }
    if (entry) showLandsat(entry, opts);
  } else {
    hideLandsat(opts);
    // 'base'(1899~1983 복원 바닥)는 v12 처럼 Wayback 2014 타일 위에 복원 덮개를 얹는다.
    const keep = target === 'sat-cur' ? 'sat' : 'sat-wb';
    if (map.getLayer(keep)) {
      for (const id of PHOTO_LAYERS) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', id === keep ? 'visible' : 'none');
      }
    }
    /* v10 — 과거 위성은 소스 하나를 돌려쓴다. setTiles() 는 그 소스의 타일 캐시를 비우므로,
       재생으로 2014 → 2025 를 지나도 예전 세대 타일이 메모리에 쌓이지 않는다. */
    if (target !== 'sat-cur') {
      const w = target === 'base' ? WAYBACK[0] : WAYBACK.find((x) => `sat-wb${x.year}` === target);
      const src = map.getSource('sat-wb');
      if (w && src && typeof src.setTiles === 'function' && state.wbId !== w.id) {
        state.wbId = w.id;
        try { src.setTiles([wbTiles(w.id)]); } catch (e) { /* 무시 */ }
      }
    }
  }
  applyPhotoAdjust(target);
  applyPhotoOverlayPolicy();
  setTimeout(prefetchAhead, 900);
}

/* ---------------- 과거 위성 타일 미리 받기 ---------------- */
/* 2014년 이후로 재생이 넘어가면 Wayback 위성 타일이 그때 처음 요청되어 잠깐 회색이 비친다.
   지금 화면에 들어올 타일을 미리 받아 브라우저 캐시에 올려 두면 시대가 바뀔 때 깜빡임이 거의 없다. */
const prefetchStats = { asked: 0, done: 0, failed: 0, sources: [] };
function tileUrlFor(srcId, z, x, y) {
  if (srcId === 'sat-cur') {
    return SAT_CUR.replace('{z}', z).replace('{y}', y).replace('{x}', x);
  }
  const w = WAYBACK.find((it) => `sat-wb${it.year}` === srcId);
  return w ? wbTiles(w.id).replace('{z}', z).replace('{y}', y).replace('{x}', x) : null;
}
/* 화면 중심 주변 타일만 골라 낸다.
   예전에는 map.getBounds() 전체를 돌았는데, 기울인(pitch) 화면에서는 경계가 지평선 너머까지
   넓어져 타일 수가 수천 개로 늘고 그 배열을 만드는 도중 페이지가 죽었다(폰에서 흰 화면).
   중심 타일 + 앞뒤 한 칸(3×3)로 못 박아 두면 어떤 화면에서도 안전하다. */
function viewTiles(z) {
  const c = map.getCenter();
  const n = 2 ** z;
  const cx = Math.floor(((c.lng + 180) / 360) * n);
  const r = (c.lat * Math.PI) / 180;
  const cy = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  const out = [];
  const span = z <= 12 ? 1 : 2; // 3×3 (z12) · 5×5 (z13)
  for (let dx = -span; dx <= span; dx++) {
    for (let dy = -span; dy <= span; dy++) out.push([z, cx + dx, cy + dy]);
  }
  return out;
}
function prefetchSource(srcId) {
  if (!srcId) return;
  let tiles;
  try {
    // v10 — 휴대폰은 3×3(z12) 만 미리 받는다. 예전에는 z12·z13 두 벌(34장)을 3장씩 내려받아
    //   재생 시작 때마다 디코딩 메모리가 튀었다.
    tiles = IS_MOBILE ? [...viewTiles(12)] : [...viewTiles(12), ...viewTiles(13)];
  } catch (e) {
    return; // 지도 준비 전이면 조용히 건너뛴다
  }
  let i = 0,
    active = 0;
  prefetchStats.sources.push(srcId);
  const pump = () => {
    while (active < 2 && i < tiles.length) {
      const [z, x, y] = tiles[i++];
      const url = tileUrlFor(srcId, z, x, y);
      if (!url) continue;
      active += 1;
      prefetchStats.asked += 1;
      const img = new Image();
      img.onload = () => { active -= 1; prefetchStats.done += 1; pump(); };
      img.onerror = () => { active -= 1; prefetchStats.failed += 1; pump(); };
      img.src = url;
    }
  };
  pump();
}
let prefetched = new Set();
function prefetchAhead() {
  try {
    if (!map.getCenter()) return;
  } catch (e) { return; }
  // 다음 시대에 쓸 위성 타일(또는 Landsat 이미지 파일)만 미리 받는다
  const next = photoFor(Math.min(END_YEAR, state.year + 5));
  if (next && next !== state.photo && !prefetched.has(next) && prefetched.size < 12) {
    prefetched.add(next);
    if (isLandsatPhoto(next)) {
      const l = LANDSAT.find((x) => `ls${x.year}` === next);
      if (l) { const img = new Image(); img.src = l.file; }
      return;
    }
    prefetchSource(next);
  }
}

function applyPhotoAdjust(key) {
  if (isLandsatPhoto(key)) {
    for (const id of LS_LAYERS) {
      if (!map.getLayer(id)) continue;
      try {
        map.setPaintProperty(id, 'raster-saturation', LS_ADJUST.sat);
        map.setPaintProperty(id, 'raster-contrast', LS_ADJUST.con);
        map.setPaintProperty(id, 'raster-brightness-min', LS_ADJUST.bmin);
        map.setPaintProperty(id, 'raster-brightness-max', LS_ADJUST.bmax);
        map.setPaintProperty(id, 'raster-hue-rotate', LS_ADJUST.hue);
      } catch (e) { /* 무시 */ }
    }
    return;
  }
  const id = key === 'sat-cur' ? 'sat' : 'sat-wb';
  if (!map.getLayer(id)) return;
  const lookup = key === 'base' ? 'sat-wb2014' : key;
  const p = PHOTO_ADJUST[lookup] || PHOTO_PAINT;
  try {
    map.setPaintProperty(id, 'raster-saturation', p.sat);
    map.setPaintProperty(id, 'raster-contrast', p.con);
    map.setPaintProperty(id, 'raster-brightness-min', p.bmin);
    map.setPaintProperty(id, 'raster-brightness-max', p.bmax);
    map.setPaintProperty(id, 'raster-hue-rotate', p.hue);
  } catch (e) { /* 무시 */ }
}

function applyPhotoPaint(era) {
  // v8 — 연도(소스)마다 다른 보정값을 쓴다. 없으면 시대 공통값.
  applyPhotoAdjust(state.photo || 'sat-cur');
}

function applyFilm(era) {
  document.body.dataset.era = era.id;
  document.documentElement.style.setProperty('--film-paper', String(era.paper));
  document.documentElement.style.setProperty('--film-grain', String(era.grain));
  document.documentElement.style.setProperty('--film-vig', String(era.vig));
}

/* 논밭 덮개 — 그 해에 아직 시가지가 아니던 땅을 실제 논밭 사진으로 덮는다 */
/* v9 — 옛 땅 덮개.
   v8 은 urban 필지 2,258개를 하나하나 덮어 모자이크 조각보처럼 보였다. v9 는 시대별로
   '그 해에 아직 시가지가 되지 않은 땅'을 shapely 로 합친 폴리곤(data/v9_oldland.geojson,
   스냅샷 26개)을 쓰고, 그 위에 실제 논밭 항공사진을 세 가지 축척으로 겹쳐 깐다.
   덮는 규칙(작은 구멍 메우기·25m 스무딩·1899~1945 옛 시가지 핵심 제외)은 빌드 때 미리 계산해
   피처마다 snap 하나만 남겼으므로, 화면에서는 snap 필터만 바꾸면 된다. */
function applyOldLand(snap) {
  const f = ['==', ['get', 'snap'], snap];
  if (map.getLayer('core-veil')) {
    map.setPaintProperty('core-veil', 'fill-opacity', eraAt(snap).id === 'hani' ? 0.16 : 0);
  }
  for (const id of ['oldland-a', 'oldland-b'].reduce(
    (a, b) => a.concat([`${b}-lo`, `${b}-hi`]), ['oldland-feather', 'oldland-feather-soft'])) {
    if (!map.getLayer(id)) continue;
    map.setFilter(id, f);
  }
}

/* v12 — 수면과 옛 바다·갯벌.
   위성 모드에서도 물을 그대로 두지 않고, 물 종류별 포인트 컬러 반투명 틴트를 얹는다(실사 질감 유지):
   · 바다(서해·외항): 딥 마린 블루 #0B4F7C 40% + 해안선 림 #7DD3FC
   · 강(금강 하구): 리버 시안블루 #1D6E9E 36%
   · 호수·저수지: 아쿠아 틸 #1994A6 45% + 물가 선 #99F6E4
   옛 바다(rec-sea)도 같은 #0B4F7C 틴트(rec-sea-tint)로 이어져, 1899~2026 전 시대 바다 색이 통일된다.
   다크(벡터) 모드에서는 같은 색으로 95% 채운다. */
function applyWater(era, snap) {
  const dark = state.mode !== 'sat';
  const setP = (id, prop, v) => {
    if (!map.getLayer(id)) return;
    try { map.setPaintProperty(id, prop, v); } catch (e) { /* 무시 */ }
  };
  const st = ['coalesce', ['feature-state', 'a'], 1];

  // 지금 있는 바다·금강·호수 — 위성: 반투명 틴트 / 다크: 수면색 채움
  setP('sea-fill', 'fill-opacity', dark ? WATER.darkOp : WATER.seaTint);
  setP('sea-tex', 'fill-opacity', dark ? WATER.darkOp * WATER.texOpacity : 0);
  setP('wtr-fill', 'fill-opacity', dark ? WATER.darkOp :
    ['match', ['get', 'kind'], 'river', WATER.riverTint, WATER.lakeTint]);
  setP('wtr-tex', 'fill-opacity', dark ? WATER.darkOp * WATER.texOpacity : 0);
  const glowOp = dark ? WATER.glowOpDark : WATER.glowOp;
  setP('sea-glow', 'line-opacity', glowOp);
  setP('sea-edge', 'line-opacity', dark ? 0.85 : WATER.rimSeaOp);
  setP('wtr-glow', 'line-opacity', glowOp * 0.8);
  setP('wtr-edge', 'line-opacity', dark ? 0.7 :
    ['match', ['get', 'kind'], 'river', WATER.rimRiverOp, WATER.rimLakeOp]);

  // 옛 바다·갯벌 — 지금은 땅이 된 자리 위에 표면 텍스처로 덮는다
  for (const k of REC_KINDS) {
    const surf = SURF[k].patOp;
    setP(`rec-${k}`, 'fill-opacity',
      ['*', st, ['*', REC_BAND_OP, k === 'lake' && !dark ? 0 : surf]]);
  }
  // v12 — 옛 바다(rec-sea) 위에도 같은 딥 마린 블루 틴트를 얹어 현재 바다와 색을 잇는다
  setP('rec-sea-tint', 'fill-opacity', ['*', st, ['*', REC_BAND_OP, WATER.seaTint]]);
  setP('rec-tidal-veil', 'fill-opacity', ['*', st, dark ? 0.72 : 0]);
  setP('rec-feather', 'line-opacity', 0);
  setP('rec-shore', 'line-opacity', ['*', st, dark ? 0.2 : 0.06]);
  state.edgeBase = dark ? 0.45 : 0.62;

  // 완공 전 교량·방조제가 지나는 수면 → 같은 바다 텍스처로 덮어 지운다
  if (map.getLayer('brg-mask')) {
    try {
      map.setFilter('brg-mask', ['all', ['>', ['get', 'year'], snap],
        ['!=', ['get', 'name'], '새만금 방조제'], ['!', isRiverBridge]]);
      map.setFilter('sm-mask', ['all', ['==', ['get', 'name'], '새만금 방조제'], ['>', ['get', 'year'], snap]]);
      map.setFilter('brg-river-fill', ['all', ['>', ['get', 'year'], snap], isRiverBridge]);
      map.setFilter('brg-river-tex', ['all', ['>', ['get', 'year'], snap], isRiverBridge]);
      map.setFilter('brg-river-feather', ['all', ['>', ['get', 'year'], snap], isRiverBridge]);
    } catch (e) { /* 무시 */ }
    setP('brg-mask', 'fill-opacity', 1);
    setP('sm-mask', 'fill-opacity', 1);
    // v7.1 — 금강 교량 마스크는 위성 모드에서만 쓴다(다크 모드에는 위성사진이 없어 지울 것이 없다)
    setP('brg-river-fill', 'fill-opacity', dark ? 0 : RIVER_OP);
    setP('brg-river-tex', 'fill-opacity', dark ? 0 : 0.06);
    setP('brg-river-feather', 'line-opacity', 0);
  }
}

/* v13 — 1984~2013 Landsat 실제 위성사진이 바닥일 때(v12 복원 덮개가 실제 사진을 가리지 않도록):
   논밭 덮개·옛 바다·옛 섬·교량 마스크·2026 산림 패턴 레이어를 걷고, 포인트 틴트(산·바다·금강·호수)는
   v12(40·36·45·37%)보다 조금 옅게(바다 38%·강 34%·호수 40%·산 30%) 해 위성사진 자체의 색과 질감이 잘 보이게 한다.
   다크(벡터) 보기나 1899~1983 복원 바닥에서는 v12 값을 그대로 되돌린다. */
const REAL_OVERLAY_LAYERS = [
  'oldland-a-lo', 'oldland-a-hi', 'oldland-b-lo', 'oldland-b-hi', 'oldland-feather', 'oldland-feather-soft',
  'isl-land', 'isl-shore',
  'rec-tidal', 'rec-flat', 'rec-sea', 'rec-lake', 'rec-sea-tint', 'rec-tidal-b', 'rec-tidal-veil',
  'rec-feather', 'rec-shore', 'rec-soft',
  'brg-mask', 'sm-mask', 'brg-river-fill', 'brg-river-tex', 'brg-river-feather',
  'forest-lo', 'forest-hi',
];
/* v14 — Landsat 구간에서 호수도 다른 연도와 같은 82%(딥 틸블루)로 통일. 바다·강·산은 v13 값 유지. */
const LS_TINT = {
  sea: 0.38, river: 0.34, lake: 0.82, forest: 0.30,
  rimSea: 0.48, rimRiver: 0.26, rimLake: 0.48, glow: 0.09,
};
function applyPhotoOverlayPolicy() {
  const real = state.mode === 'sat' && isLandsatPhoto(state.photo);
  const setP = (id, prop, v) => {
    if (!map.getLayer(id)) return;
    try { map.setPaintProperty(id, prop, v); } catch (e) { /* 무시 */ }
  };
  const setV = (id, v) => {
    if (!map.getLayer(id)) return;
    try { map.setLayoutProperty(id, 'visibility', v); } catch (e) { /* 무시 */ }
  };
  for (const id of REAL_OVERLAY_LAYERS) setV(id, real ? 'none' : 'visible');
  if (real) {
    setP('core-veil', 'fill-opacity', 0);
    setP('forest-tint-lo', 'fill-opacity', LS_TINT.forest);
    setP('forest-tint-hi', 'fill-opacity', LS_TINT.forest);
    setP('forest-feather', 'line-opacity', FOREST.edgeOp * 0.6);
    setP('sea-fill', 'fill-opacity', LS_TINT.sea);
    setP('sea-tex', 'fill-opacity', 0);
    setP('sea-edge', 'line-opacity', LS_TINT.rimSea);
    setP('sea-glow', 'line-opacity', LS_TINT.glow);
    setP('wtr-fill', 'fill-opacity', ['match', ['get', 'kind'], 'river', LS_TINT.river, LS_TINT.lake]);
    setP('wtr-tex', 'fill-opacity', 0);
    setP('wtr-edge', 'line-opacity', ['match', ['get', 'kind'], 'river', LS_TINT.rimRiver, LS_TINT.rimLake]);
    setP('wtr-glow', 'line-opacity', LS_TINT.glow * 0.8);
    applyRoads(state.snap, eraAt(state.snap));
  } else {
    const sat = state.mode === 'sat';
    for (const id of ['forest-lo', 'forest-hi']) setP(id, 'fill-opacity', sat ? FOREST.op : FOREST.opDark);
    for (const id of ['forest-tint-lo', 'forest-tint-hi']) setP(id, 'fill-opacity', sat ? FOREST.tintOp : FOREST.tintOpDark);
    setP('forest-feather', 'line-opacity', sat ? FOREST.edgeOp : FOREST.edgeOpDark);
    if (sat) {
      applyOldLand(state.snap);
      applyWater(eraAt(state.snap), state.snap);
      applyRoads(state.snap, eraAt(state.snap));
    }
  }
  applyGunsanCC();
}

/* v14 — 군산CC 연도 분리(호수 농도·부지 덮개) — 해가 바뀔 때마다(state.year) 다시 건다.
   · 인공 호수: 2004년까지 0 · 2005년 33% · 2006년 66% · 2007년부터 100% × (딥 틸블루 82% — Landsat·복원·2026 동일)
   · 부지 덮개: 복원 바닥(상태.photo 가 Landsat 이 아니고 위성 모드이며 2004년 미만)에서만 보인다. */
function applyGunsanCC() {
  const dark = state.mode !== 'sat';
  const real = !dark && isLandsatPhoto(state.photo);
  const f = gunsanCCFactor(state.year);
  const setP = (id, prop, v) => {
    if (!map.getLayer(id)) return;
    try { map.setPaintProperty(id, prop, v); } catch (e) { /* 무시 */ }
  };
  const setV = (id, v) => {
    if (!map.getLayer(id)) return;
    try { map.setLayoutProperty(id, 'visibility', v); } catch (e) { /* 무시 */ }
  };
  const fillOp = dark ? WATER.darkOp * f : (real ? LS_TINT.lake * f : WATER.lakeTint * f);
  const rimOp = dark ? 0.7 * f : (real ? LS_TINT.rimLake * f : WATER.rimLakeOp * f);
  const glowOp = (dark ? WATER.glowOpDark : (real ? LS_TINT.glow : WATER.glowOp)) * 0.8 * f;
  setP('gcc-wtr-fill', 'fill-opacity', fillOp);
  setP('gcc-wtr-edge', 'line-opacity', rimOp);
  setP('gcc-wtr-glow', 'line-opacity', glowOp);
  const ccCover = !real && state.mode === 'sat' && state.year < GSCC.coverUntil;
  for (const id of ['gcc-land-lo', 'gcc-land-hi', 'gcc-land-feather']) setV(id, ccCover ? 'visible' : 'none');
}

/* 매립 레이어 */
function targetRecAlpha(f, y) {
  const p = f.properties;
  if (p.mode === 'reveal') return y >= p.year ? 1 : 0;
  return y < p.year ? 1 : 0;
}
/* v11 — 옛 섬은 '매립이 끝나기 전'까지 바다·갯벌 위에 떠 있다.
   바다 덮개(rec)와 같은 속도로 걷혀, 섬이 서서히 땅에 붙는 것처럼 보인다. */
function targetIslAlpha(it, y) {
  return y < it.year ? 1 : 0;
}
function setIslState(id, a) {
  try { map.setFeatureState({ source: 'isl', id }, { a }); } catch (e) { /* 무시 */ }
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
  const islFrom = {};
  const islTo = {};
  for (const it of state.islands) {
    islFrom[it.id] = state.islAlpha[it.id] ?? targetIslAlpha(it, state.year);
    islTo[it.id] = targetIslAlpha(it, y);
  }
  clearTimeout(state.recAnim);
  if (opts.instant) {
    for (const id in to) { state.recAlpha[id] = to[id]; setRecState(id, to[id]); }
    for (const id in islTo) { state.islAlpha[id] = islTo[id]; setIslState(id, islTo[id]); }
    return;
  }
  // 한 해가 흐르는 시간(pace) 안에 끝나야 재생 중간에 반만 덮인 물이 남지 않는다.
  // 매 프레임 대신 8단계로 나눠 그린다(저사양 기기에서 재생이 밀리지 않게).
  const dur = clamp(state.pace * 0.85, 220, 800);
  const steps = 8;
  let i = 0;
  const tick = () => {
    i += 1;
    const p = Math.min(1, i / steps);
    const e = easeInOutCubic(p);
    for (const id in to) {
      const a = from[id] + (to[id] - from[id]) * e;
      state.recAlpha[id] = a;
      setRecState(id, a);
    }
    for (const id in islTo) {
      const a = islFrom[id] + (islTo[id] - islFrom[id]) * e;
      state.islAlpha[id] = a;
      setIslState(id, a);
    }
    if (p < 1) state.recAnim = setTimeout(tick, dur / steps);
  };
  state.recAnim = setTimeout(tick, dur / steps);
}
function setRecState(id, a) {
  try { map.setFeatureState({ source: 'rec', id }, { a }); } catch (e) { /* 무시 */ }
}

/* 물결 — v7에서는 경계를 흔들지 않는다. 재생 중이라는 신호만 남기고 조용히 둔다. */
let shimmerTimer = null;
function startShimmer() {
  state.shimmerOn = true;
}
function stopShimmer() {
  state.shimmerOn = false;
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
  clearTimeout(state.infraAnim);
  if (opts.instant) {
    for (const id in to) state.infraProg[id] = to[id];
    renderInfra();
    return;
  }
  const growing = Object.keys(to).some((id) => from[id] < to[id] - 0.01);
  // 한 해 안에 자라야 한다 — 다음 해가 시작되면 이전 애니메이션은 취소되기 때문
  const dur = growing ? clamp(state.pace * 0.85, 240, 760) : 220;
  const steps = growing ? 6 : 1;
  let i = 0;
  const tick = () => {
    i += 1;
    const p = Math.min(1, i / steps);
    const e = easeInOutCubic(p);
    for (const id in to) state.infraProg[id] = from[id] + (to[id] - from[id]) * e;
    renderInfra();
    if (p < 1) state.infraAnim = setTimeout(tick, dur / steps);
    else if (growing) pulseInfra();
  };
  state.infraAnim = setTimeout(tick, dur / steps);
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
  /* v14 — 도로 연대는 5년 스냅샷(snap)이 아니라 실제 연도(state.year)로 자른다.
     era 1908(전군도로·번영로)·2002(전주~군산 산업화도로)처럼 개통연도가 중요한 길이
     1908·2002 해에 바로 보이도록( snap 1905·2000 에 묶이지 않게 ). */
  const eraFilter = ['<=', ['get', 'era'], state.year];
  map.setFilter('road-grid', ['all', ['==', ['get', 'cls'], 'grid'], eraFilter]);
  map.setFilter('road-minor', ['all', ['==', ['get', 'cls'], 'minor'], eraFilter]);
  map.setFilter('road-major', ['all', ['==', ['get', 'cls'], 'major'], eraFilter]);
  map.setPaintProperty('road-grid', 'line-color', era.road.grid);
  map.setPaintProperty('road-minor', 'line-color', era.road.minor);
  map.setPaintProperty('road-major', 'line-color', era.road.major);
  /* v13 — Landsat 실제 위성 위에서는 옛 도로 선을 옅게(55%) 얹어 사진을 가리지 않는다. */
  const rk = (state.mode === 'sat' && isLandsatPhoto(state.photo)) ? 0.55 : 1;
  map.setPaintProperty('road-grid', 'line-opacity', era.road.opacity * rk * 0.95);
  map.setPaintProperty('road-minor', 'line-opacity', era.road.opacity * rk * 0.7);
  map.setPaintProperty('road-major', 'line-opacity', era.road.opacity * rk);
}

function applySnapshot(snap, opts = {}) {
  state.snap = snap;
  const era = eraAt(snap);
  const eraChanged = era.id !== state.eraId;
  state.eraId = era.id;

  setPhoto(state.year, opts);
  applyPhotoPaint(era);
  applyFilm(era);
  applyRoads(snap, era);
  applyOldLand(snap);
  applyRec(snap, { instant: opts.instant });
  applyWater(era, snap);
  applyPhotoOverlayPolicy();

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
  clearTimeout(state.animId);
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
  clearTimeout(state.animId);
  map.setFilter('bld-old', ['<', ['get', 'eyear'], prev - 2]);
  if (map.getLayer('bld-fresh')) map.setFilter('bld-fresh', freshFilter(prev - 2, prev));
  map.setFilter('bld-new', ['all', ['>=', ['get', 'eyear'], lo], ['<=', ['get', 'eyear'], y]]);
  if (map.getLayer('shadow')) map.setFilter('shadow', ['<', ['get', 'eyear'], prev - 2]);
  if (map.getLayer('roof')) map.setFilter('roof', ['<', ['get', 'eyear'], prev - 2]);

  /* 건물이 솟는 애니메이션.
     예전에는 매 프레임(초당 60번) 페인트 속성을 바꿔 27,548채를 다시 그렸다 — 한 해에 20번 넘는 전체 재렌더.
     저사양 기기에서 재생이 밀리는 원인이어서 6단계로 줄였다(눈으로는 같은 부드러움). */
  const dur = clamp(state.pace * 0.75, 150, 380);
  const steps = 6;
  let i = 0;
  const tick = () => {
    i += 1;
    const p = Math.min(1, i / steps);
    const e = 1 - Math.pow(1 - p, 3);
    map.setPaintProperty('bld-new', 'fill-extrusion-height',
      ['max', 0.8, ['*', ['get', 'h'], HEIGHT_SCALE * Math.max(0.001, e)]]);
    if (p < 1) {
      state.animId = setTimeout(tick, dur / steps);
    } else {
      setYearFilters(y);
    }
  };
  state.animId = setTimeout(tick, dur / steps);
}

function applyYear(year, opts = {}) {
  const y = clamp(Math.round(year), START_YEAR, END_YEAR);
  const prev = state.year;
  state.year = y;

  const snap = snapYear(y);
  if (snap !== state.snap || opts.forceSnap) applySnapshot(snap, opts);
  else setPhoto(y, opts);   // v13 — 5년 스냅샷 안에서도 해가 바뀌면 위성 장면(1984/1990/…/2013/2014)이 바뀐다

  const slider = $('#yearRange');
  if (slider && slider.value !== String(y)) slider.value = String(y);
  updateHud(y);
  syncChips(y);
  applyGunsanCC();   // v14 — 군산CC 호수 부분 표시(2005·2006)·부지 덮개 연도 전환
  if (state.mode === 'sat') applyRoads(snap, eraAt(snap));   // v14 — 해마다 도로 연대 반영(1908 번영로·2002 산업화도로)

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
  el.querySelector('span').textContent = state.playing ? '재생 중' : '고정';
}

/* ---------------- 전역 고정 뷰 ---------------- */
/* v6 — 카메라는 재생 내내 군산 전역 조감도 한 자리에 머문다.
   상단 버튼·L 키는 언제든 그 전역 뷰로 되돌리는 역할만 한다. */
function goOverview(opts = {}) {
  map.stop();
  map.easeTo({
    center: overviewView().center, zoom: overviewView().zoom,
    pitch: overviewView().pitch, bearing: overviewView().bearing,
    duration: opts.instant ? 0 : 1200, easing: easeInOutCubic, essential: true,
  });
  syncZoneSelect('all');
  if (opts.silent) return;
  toast('군산 전역 · 이 자리에서 시대만 바뀝니다', 2200);
}
/** 지역 선택 칸을 지금 보고 있는 지역과 맞춘다 */
function syncZoneSelect(zone) {
  const sel = $('#zoneSelect');
  if (sel && sel.value !== zone) sel.value = zone;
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
  playMusic();
  startShimmer();
  if (state.phase !== 'finale') enterChapter(chapterAt(state.year).index);
  clearTimeout(state.playTimer);
  state.nextAt = null;
  state.playTimer = setTimeout(() => stepPlay(gen), 700);
}
/* 다음 해를 '지금부터 ms 뒤'가 아니라 '예정 시각'에 맞춘다.
   해마다 건물이 솟고 타일이 바뀌며 생기는 지연이 누적되지 않아, 실제로도 1년에 0.8~1.0초가 된다. */
function scheduleNext(gen, ms) {
  state.nextAt = (state.nextAt || performance.now()) + ms;
  const wait = Math.max(30, state.nextAt - performance.now());
  state.playTimer = setTimeout(() => stepPlay(gen), wait);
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
    }, 4200);
    return;
  }
  if (ch.index !== state.chapterIndex) enterChapter(ch.index);
  applyYear(next, { animate: true });
  scheduleNext(gen, ch.pace / state.speed);
}
function stopPlay() {
  playGen += 1;
  state.playing = false;
  state.nextAt = null;
  clearTimeout(state.playTimer);
  stopShimmer();
  pauseMusic();
  setPlayBtn();
}
function finishPlay() {
  stopPlay();
  if (state.phase !== 'finale') flyToFinale();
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
  goOverview({ silent: true });
  startPlay();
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

/* 지도 조작 — 재생은 멈추지 않는다 (카메라를 옮겨도 연도는 계속 흐른다) */
/* v11 — 확대·축소 '도중'(zoom 이벤트, 초당 60번)에는 라벨을 다시 계산하지 않고,
   손을 뗀 순간(zoomend)에 한 번만 맞춘다. 핀치 줌을 반복할 때 화면 밖 라벨 수십 개의
   좌표를 매 프레임 다시 재는 일이 없어진다. */
map.on('zoomend', syncLabels);
map.on('moveend', syncLabels);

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
  extra.innerHTML = '<span class="sw sw--sea"></span><span>바다·금강·호수<em>딥 마린 · 리버 · 딥 틸블루(호수 82%)</em></span>';
  ul.appendChild(extra);
  const extra2 = document.createElement('li');
  extra2.className = 'legend-tidal';
  extra2.innerHTML = '<span class="sw sw--tidal"></span><span>옛 갯벌<em>아직 땅이 되기 전 갯벌</em></span>';
  ul.appendChild(extra2);
  const extra3 = document.createElement('li');
  extra3.innerHTML = '<span class="sw" style="background:#4f6b3f"></span><span>옛 논밭<em>시가지가 되기 전 땅</em></span>';
  ul.appendChild(extra3);
  const extra4 = document.createElement('li');
  extra4.innerHTML = '<span class="sw" style="background:#3f8a62"></span><span>산·숲<em>2026년 위성 산림 + 에메랄드 틴트</em></span>';
  ul.appendChild(extra4);
  // v11 — 매립 전 옛 섬
  const extra5 = document.createElement('li');
  extra5.className = 'legend-island';
  extra5.innerHTML = '<span class="sw" style="background:#5d7558"></span><span>매립 전 옛 섬<em>오식도·내초도·비응도</em></span>';
  ul.appendChild(extra5);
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

/* ---------------- 배경 음악 (v10) ---------------- */
/* 플레이(▶)를 누르면 시네마틱 인스트루멘탈(audio/theme.mp3)이 흐르고, ❚❚ 를 누르면 같이 멈춘다.
   - iOS 사파리는 '소리 있는 자동재생'을 막는다. 그래서 첫 소리는 반드시 사용자의 손끝(▶·🔊)에서 난다.
     페이지를 열자마자 저절로 소리가 나는 일은 없다(첫 시네마틱도 같은 규칙).
   - 🔊/🔇 로 언제든 끄고 켤 수 있고, 그 선택은 기억해 둔다. */
const AUDIO = { el: null, muted: false, playing: false, blocked: false, failed: false };
const AUDIO_KEY = 'gunsan.v10.muted';
function audioSrc() {
  const emb = window.__EMBEDDED_AUDIO__;
  return (emb && emb['audio/theme.mp3']) || 'audio/theme.mp3';
}
function initAudio() {
  if (AUDIO.el) return AUDIO.el;
  try { AUDIO.muted = localStorage.getItem(AUDIO_KEY) === '1'; } catch (e) { AUDIO.muted = false; }
  const a = new Audio();
  a.src = audioSrc();
  a.loop = true;
  a.preload = 'auto';
  a.volume = 0.55;
  a.muted = AUDIO.muted;
  a.addEventListener('error', () => { AUDIO.failed = true; syncSoundBtn(); });
  a.addEventListener('play', () => { AUDIO.playing = true; syncSoundBtn(); });
  a.addEventListener('pause', () => { AUDIO.playing = false; syncSoundBtn(); });
  AUDIO.el = a;
  syncSoundBtn();
  return a;
}
function syncSoundBtn() {
  const b = $('#btn-sound');
  if (!b) return;
  b.classList.toggle('is-muted', AUDIO.muted);
  b.classList.toggle('is-sounding', AUDIO.playing && !AUDIO.muted);
  b.setAttribute('aria-pressed', String(!AUDIO.muted));
  b.setAttribute('aria-label', AUDIO.muted ? '배경 음악 켜기' : '배경 음악 끄기');
}
function playMusic() {
  const a = initAudio();
  a.muted = AUDIO.muted;
  if (AUDIO.muted) { syncSoundBtn(); return; }
  const p = a.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => { AUDIO.blocked = true; syncSoundBtn(); });
  }
}
function pauseMusic() {
  if (AUDIO.el && !AUDIO.el.paused) AUDIO.el.pause();
}
function toggleMute() {
  initAudio();
  AUDIO.muted = !AUDIO.muted;
  try { localStorage.setItem(AUDIO_KEY, AUDIO.muted ? '1' : '0'); } catch (e) { /* 무시 */ }
  if (AUDIO.el) AUDIO.el.muted = AUDIO.muted;
  if (!AUDIO.muted && state.playing) playMusic();
  syncSoundBtn();
  toast(AUDIO.muted ? '배경 음악 꺼짐' : '배경 음악 켜짐', 1400);
}

/* ---------------- UI 이벤트 ---------------- */
$('#btn-play').addEventListener('click', () => {
  if (state.playing) { stopPlay(); toast('일시정지 · 연도 고정', 1600); }
  else startPlay();
});
$('#btn-sound').addEventListener('click', toggleMute);
/* 스마트폰 사파리: 자동재생이 막혔다면 사용자가 화면을 처음 만진 순간 소리를 낸다. */
document.addEventListener('pointerdown', function once() {
  document.removeEventListener('pointerdown', once);
  if (state.playing && AUDIO.blocked && !AUDIO.muted) playMusic();
}, { passive: true });
$('#btn-restart').addEventListener('click', restartPlay);
$('#btn-prev').addEventListener('click', () => stepYear(-1));
$('#btn-next').addEventListener('click', () => stepYear(1));
$('#btn-lock').addEventListener('click', () => goOverview());

$('#btn-speed').addEventListener('click', () => {
  // v12 — UX-04: 1× → 2× → 0.5× 순환(빨라졌다 느려지는 직관적 순서)
  const cycle = [1, 2, 0.5];
  state.speed = cycle[(cycle.indexOf(state.speed) + 1) % cycle.length];
  $('#btn-speed').textContent = `${state.speed}×`;
  $('#btn-speed').setAttribute('aria-label', `재생 속도 ${state.speed}배`);
  if (state.playing) {
    const gen = playGen;
    clearTimeout(state.playTimer);
    state.nextAt = null;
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
    flyToFinale();
  } else {
    applyYear(y);
    enterChapter(chapterAt(y).index);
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
  map.stop();
  map.easeTo({
    center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing,
    duration: 1900, easing: easeInOutCubic, essential: true,
  });
  /* v12 — UX-01: 연도 고정(playing=false) 상태에서 지역만 바꿨는데 자동으로 재생이 시작되어
     연도가 흘릴 때가 있었다. 고정 상태면 그 연도를 그대로 묻어두고 이동만 한다. */
  if (state.playing) {
    toast(`${v.label} · 이 자리에서 시대가 이어집니다`, 2600);
  } else {
    state.free = true;
    toast(`${v.label} · ${state.year}년 고정 유지`, 2400);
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
/* v12 — UI-04: 모바일 축약 출처 배지(ⓘ © OSM · Esri) → 출처·한계 안내 모달 */
const attrMiniBtn = $('#attrMini');
if (attrMiniBtn) attrMiniBtn.addEventListener('click', () => openModal(true));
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
    goOverview();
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
  /* v13 — 1984~2013 Landsat 실제 위성 레이어(ls-a/ls-b)는 위성 보기에서만 보인다. */
  const lsEntry = isLandsatPhoto(state.photo) ? LANDSAT.find((x) => `ls${x.year}` === state.photo) : null;
  const lsOn = sat && !!lsEntry && ensureLandsatLayers(lsEntry);
  if (state.lsFade) { cancelAnimationFrame(state.lsFade); state.lsFade = null; }
  if (lsOn) {
    for (const id of PHOTO_LAYERS) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); }
    const shown = state.lsLayer || LS_LAYERS[0];
    for (const id of LS_LAYERS) {
      if (!map.getLayer(id)) continue;
      map.setLayoutProperty(id, 'visibility', id === shown ? 'visible' : 'none');
      map.setPaintProperty(id, 'raster-opacity', id === shown ? 1 : 0);
    }
    state.lsLayer = shown;
    state.lsOn = true;
  } else {
    for (const id of LS_LAYERS) {
      if (!map.getLayer(id)) continue;
      map.setLayoutProperty(id, 'visibility', 'none');
      map.setPaintProperty(id, 'raster-opacity', 0);
    }
    const act = activeSatLayer();
    for (const id of PHOTO_LAYERS) {
      if (!map.getLayer(id)) continue;
      map.setLayoutProperty(id, 'visibility', (sat && id === act) ? 'visible' : 'none');
      if (sat) map.setPaintProperty(id, 'raster-opacity', 1);
    }
  }
  const vec = (id, vis) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); };
  vec('ground', sat ? 'none' : 'visible');
  vec('water', sat ? 'none' : 'visible');
  vec('park', sat ? 'none' : 'visible');
  vec('boundary-line', sat ? 'none' : 'visible');
  vec('tone', sat ? 'visible' : 'none');
  vec('core-veil', sat ? 'visible' : 'none');
  for (const id of ['oldland-a-lo', 'oldland-a-hi', 'oldland-b-lo', 'oldland-b-hi',
    'oldland-feather', 'oldland-feather-soft']) {
    vec(id, sat ? 'visible' : 'none');
  }
  // v14 — 군산CC 부지 덮개(복원 바닥 전용) — 세부 표시 여부는 바로 뒤 applyPhotoOverlayPolicy 가 정한다
  for (const id of ['gcc-land-lo', 'gcc-land-hi', 'gcc-land-feather']) vec(id, sat ? 'visible' : 'none');
  // v8 — 산·숲은 두 보기 모두에서 보이되, 다크(벡터) 보기에서는 눈에 튀지 않게 낮춘다
  for (const id of ['forest-lo', 'forest-hi']) {
    if (map.getLayer(id)) map.setPaintProperty(id, 'fill-opacity', sat ? FOREST.op : FOREST.opDark);
  }
  // v12 — 포인트 틴트(딥 에메랄드 #2D8A56 37%)도 다크 보기에서는 낮춘다
  for (const id of ['forest-tint-lo', 'forest-tint-hi']) {
    if (map.getLayer(id)) map.setPaintProperty(id, 'fill-opacity', sat ? FOREST.tintOp : FOREST.tintOpDark);
  }
  if (map.getLayer('forest-feather')) {
    map.setPaintProperty('forest-feather', 'line-opacity', sat ? FOREST.edgeOp : FOREST.edgeOpDark);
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

  // v7 — 위성 모드에서는 바다·호수를 칠하지 않는다(위성사진 물빛 그대로). 모드를 바꾸면 다시 계산한다.
  applyWater(era, state.snap);
  applyPhotoOverlayPolicy();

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
  /* v9 — 옛 땅 덮개.
     실제 논밭 항공사진 세 장(img/v9_field1~3.jpg, 2026년 위성 z=14 에서 7.9km 창을 떠 2048로 키운 것)을
     서로 다른 pixelRatio(축척)로 겹쳐 깐다. 2048px 타일이 7.9km 를 덮으므로 화면 1:1 축척은
     줌 12.75에서 pixelRatio ≈ 4.8 — 그 근처로 잡아야 논두렁·밭고랑이 실제 사진 비율로 보인다.
     세 장을 다른 축척으로 포개면 같은 무늬의 반복이 눈에 띄지 않고, 합성 불투명도는 0.97 이 넘어
     아래 2014년 위성사진의 현대 도로·아파트 잔상이 비치지 않는다. */
  const FIELD_TEX = [
    // pr 은 '화면 축척 1:1' 값. 줌 12.75(약 18.4m/px)에서 7.9km 창이 429 CSS px 가 되게 한다.
    // 768px 타일이 7.9km 를 덮으므로 화면 1:1 축척은 줌 12.75에서 pixelRatio ≈ 1.8, 확대(줌 14.6)에서 ≈ 0.5.
    // 두 장을 서로 다른 축척으로 겹쳐(합성 불투명도 0.97) 반복무늬를 흐리고 현대 도로·건물 잔상을 가린다.
    { file: 'img/v9_field2.jpg', id: 'tex-v9-field-b', prLo: 1.80, prHi: 0.52, op: 0.92 },
    { file: 'img/v9_field1.jpg', id: 'tex-v9-field-a', prLo: 1.20, prHi: 0.34, op: 0.66 },
  ];
  /* v11 — 휴대폰은 논밭 덮개를 한 장만 쓴다.
     두 장을 겹치면 같은 영역을 두 번 채우는 패턴 버퍼(fill-pattern)가 두 벌이 되고,
     확대·축소 때마나 그 두 벌이 다시 그려져 iOS 사파리의 GPU 메모리를 압박했다.
     한 장으로 줄여도 화면은 거의 달라지지 않는다(대신 op 를 조금 올렸다). */
  const FIELD_USE = IS_MOBILE ? FIELD_TEX.slice(0, 1) : FIELD_TEX;
  const fields = await Promise.all(FIELD_USE.map((f) => loadImg(f.file)));
  const hasField = fields.every(Boolean);
  fields.forEach((img, i) => {
    if (!img) return;
    map.addImage(`${FIELD_USE[i].id}-lo`, img, { pixelRatio: FIELD_USE[i].prLo });
    map.addImage(`${FIELD_USE[i].id}-hi`, img, { pixelRatio: FIELD_USE[i].prHi });
  });
  map.addSource('v9old', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: state.oldland },
    tolerance: 0.4,
  });
  if (hasField) {
    /* 무늬는 타일 좌표계에 고정돼 줌과 무관하게 같은 화면 크기로 반복된다. 그래서 축척이 다른
       두 벌(조감도용 lo / 확대용 hi)을 만들어 줌 13.2 를 경계로 갈아 끼운다 — 확대했을 때
       논밭이 실제 크기로 보이고, 논바닥의 밝은 면이 흰 얼룩처럼 커지지 않는다. */
    FIELD_USE.forEach((f, i) => {
      const base = ['oldland-a', 'oldland-b'][i];
      map.addLayer({
        id: `${base}-lo`, type: 'fill', source: 'v9old',
        filter: ['==', ['get', 'snap'], START_YEAR], minzoom: 0, maxzoom: 13.2,
        paint: { 'fill-pattern': `${f.id}-lo`, 'fill-opacity': Math.min(0.97, f.op + (IS_MOBILE ? 0.05 : 0)) },
      });
      map.addLayer({
        id: `${base}-hi`, type: 'fill', source: 'v9old',
        filter: ['==', ['get', 'snap'], START_YEAR], minzoom: 13.2,
        paint: { 'fill-pattern': `${f.id}-hi`, 'fill-opacity': Math.min(0.97, f.op + (IS_MOBILE ? 0.05 : 0)) },
      });
    });
    /* 경계 페더 — 덮개 가장자리에서 같은 논밭빚이 넓게 번져, 도시와 들녘이 칼로 오른 선으로
       나뉘지 않는다(바깥으로 번지는 넓은 선 + 안쪽의 얇은 선 두 겹). */
    map.addLayer({
      id: 'oldland-feather-soft', type: 'line', source: 'v9old',
      filter: ['==', ['get', 'snap'], START_YEAR],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#6b6a54',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 10, 12, 18, 15, 30, 18, 46],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 9, 6, 12, 11, 15, 18, 18, 26],
        'line-opacity': 0.55,
      },
    });
    map.addLayer({
      id: 'oldland-feather', type: 'line', source: 'v9old',
      filter: ['==', ['get', 'snap'], START_YEAR],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#6f6e55',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3, 12, 6, 15, 10, 18, 16],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 9, 2, 12, 4, 15, 6, 18, 9],
        'line-opacity': 0.35,
      },
    });
  }

  /* v14 — 군산CC 부지 덮개(복원 바닥 1899~1983 전용 · 1984~2013 Landsat·2014~ 위성에서는 숨김).
     복원 바닥은 2014 Wayback 사진 위에 덮개를 얹는데, 군산CC(옛 천일염 폐염전) 자리는 v9_oldland 논밭
     덮개가 미치지 않아 2014년 사진의 골프장·인공 호수가 1899~1983 화면에 그대로 비쳤다.
     부지(OSM way 95038747, 4.19㎢)를 같은 논밭 타일로 덮어 골프장·호수가 없는 상태로 표시한다. */
  if (state.ccSite) {
    map.addSource('gccsite', { type: 'geojson', data: state.ccSite, tolerance: 0.4 });
    if (hasField) {
      const gtex = FIELD_USE[0];
      const gop = Math.min(0.97, gtex.op + (IS_MOBILE ? 0.05 : 0));
      map.addLayer({
        id: 'gcc-land-lo', type: 'fill', source: 'gccsite', maxzoom: 13.2,
        paint: { 'fill-pattern': `${gtex.id}-lo`, 'fill-opacity': gop },
      });
      map.addLayer({
        id: 'gcc-land-hi', type: 'fill', source: 'gccsite', minzoom: 13.2,
        paint: { 'fill-pattern': `${gtex.id}-hi`, 'fill-opacity': gop },
      });
      map.addLayer({
        id: 'gcc-land-feather', type: 'line', source: 'gccsite',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#6f6e55',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3, 12, 6, 15, 10, 18, 16],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 9, 2, 12, 4, 15, 6, 18, 9],
          'line-opacity': 0.35,
        },
      });
    }
  }

  /* v8 유지 — 1899~1945 화면에서 당시 시가지 핵심부를 살짝 눌러, 오늘의 콘크리트 시가지가
     옛 사진 속 도시 덩어리처럼 보이게 한다(덮개에서 뺀 core 구역에만 건다). */
  if (state.landuse.length) {
    map.addSource('lu', { type: 'geojson', data: { type: 'FeatureCollection', features: state.landuse } });
    map.addLayer({
      id: 'core-veil', type: 'fill', source: 'lu',
      filter: ['all', ['==', ['get', 'kind'], 'urban'], ['==', ['get', 'core'], 1]],
      paint: { 'fill-color': '#3b3a36', 'fill-opacity': 0 },
    });
  }

  /* v8 — 산·숲 레이어 / v11 — 매립 전 옛 섬 구릉까지 포함.
     2026년 최신 위성의 실제 산림 픽셀에서 결을 떼어 만든 푸른 초목 타일(img/v8_forest.png)을
     1899~2026 모든 연도에 깐다. 그래서 산은 시대가 바뀌어도 같은 초록으로 만다.
     범위는 2026년 위성에서 잰 지형·기복과 OSM 숲을 합쳤고(v8), v11 은 서쪽 매립지 안에 지금도
     산으로 남은 옛 섬 구릉(무제봉·비응도·내초도 등)을 더했다(data/v11_forest.geojson).
     건물·도로·라벨 아래, 논밭 덮개 위에 두어 도심 시설을 가리지 않는다. */
  const forestTex = await loadImg('img/v8_forest.png');
  if (forestTex && state.forest.length) {
    // 패턴 이미지는 한 번만 아틀라스에 올린다(두 번 올리면 저사양·단독실행에서 렌더러가 죽는 사례가 있었다)
    map.addImage('tex-v8-forest', forestTex, { pixelRatio: 2.0 });
    map.addSource('v8f', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: state.forest },
      tolerance: 0.5,
    });
    map.addLayer({
      id: 'forest-lo', type: 'fill', source: 'v8f', minzoom: 8, maxzoom: 13.2,
      paint: { 'fill-pattern': 'tex-v8-forest', 'fill-opacity': FOREST.op },
    });
    map.addLayer({
      id: 'forest-hi', type: 'fill', source: 'v8f', minzoom: 13.2,
      paint: { 'fill-pattern': 'tex-v8-forest', 'fill-opacity': FOREST.op },
    });
    /* v12 — 딥 에메랄드 그린(#2D8A56) 반투명 틴트 37%. 아래 실사 산림 타일 결이 그대로 비친다. */
    map.addLayer({
      id: 'forest-tint-lo', type: 'fill', source: 'v8f', minzoom: 8, maxzoom: 13.2,
      paint: { 'fill-color': FOREST.tint, 'fill-opacity': FOREST.tintOp },
    });
    map.addLayer({
      id: 'forest-tint-hi', type: 'fill', source: 'v8f', minzoom: 13.2,
      paint: { 'fill-color': FOREST.tint, 'fill-opacity': FOREST.tintOp },
    });
    map.addLayer({
      id: 'forest-feather', type: 'line', source: 'v8f',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': FOREST.edge,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 13, 6, 16, 12],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 3, 13, 5, 16, 8],
        'line-opacity': FOREST.edgeOp,
      },
    });
  }

  /* v11 — 매립 전 옛 섬(오식도·내초도·비응도 등).
     바다·갯벌 덮개(rec-*)는 매립 폴리곤 자리를 통째로 물빛으로 칠한다. 그래서 그 안에 지금도
     산으로 남은 섬은 1899~1980년대 화면에서 바다에 잠겨 보이지 않았다.
     섬 몸체(data/v11_islands.json body)를 덮개 폴리곤에서 도려낸 뒤(v11_reclamation),
     그 자리에 '옛 논밭 + 산'을 다시 깔아, 바다 위에 떠 있는 푸른 섬으로 만든다.
     산 구릉은 바로 위 forest 레이어가 초록으로 덮는다(섬의 낮은 방죽은 눈밭 톤).
     투명도는 매립 완료 연도를 지날 때 바다 덮개와 같은 속도로 1 → 0 으로 내려간다. */
  if (state.islands.length) {
    const islFeats = state.islands
      .filter((it) => it.body)
      .map((it) => ({
        type: 'Feature',
        properties: { id: it.id, name: it.name || '', year: it.year },
        geometry: { type: 'Polygon', coordinates: it.body },
      }));
    map.addSource('isl', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: islFeats },
      promoteId: 'id', tolerance: 0.25,
    });
    const st = ['coalesce', ['feature-state', 'a'], 1];
    /* v12 — V-03: 섬 몸통을 2026 논밭 항공사진(v9_field)에서 저채도 숲·녹지 타일로 교체.
       섬 안쪽의 현대 농지 격자·건물군·검은 사각 블록이 사라지고 옅은 녹지 결이 이어진다. */
    const islTex = await loadImg('img/v12_island_forest.png');
    if (islTex) map.addImage('tex-v12-island', islTex, { pixelRatio: 2.0 });
    const landPaint = islTex ? { 'fill-pattern': 'tex-v12-island' } : { 'fill-color': '#5d6a4d' };
    map.addLayer({
      id: 'isl-land', type: 'fill', source: 'isl',
      paint: Object.assign({}, landPaint, { 'fill-opacity': ['*', st, 0.9] }),
    });
    map.addLayer({
      id: 'isl-shore', type: 'line', source: 'isl',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#8d9b7e',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 13, 3.2, 16, 7],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 2.6, 16, 5],
        'line-opacity': ['*', st, 0.45],
      },
    });
  }

  /* v7 — 표면 텍스처: 실측 물빛(Esri 위성 표본 중앙값)으로 만든 이음매 없는 타일.
     단색 페인트를 없애고 이 텍스처로 덮어 위성사진과 같은 결을 낸다. */
  const seaTex = await loadImg('img/v7_sea.png');
  const seaTex10 = await loadImg('img/v10_sea.png');
  const flatTex = await loadImg('img/v7_flat.png');
  const mudTex = await loadImg('img/v7_mud.png');
  const riverTex = await loadImg('img/v7_river.png');
  const tidalTex = await loadImg('img/v10_tidal1.jpg');
  const tidalTex2 = await loadImg('img/v10_tidal2.jpg');
  const legacySea = await loadImg('img/v4_sea.png');
  if (seaTex) map.addImage('tex-v7-sea', seaTex, { pixelRatio: 2.2 });
  else map.addImage('tex-v7-sea', makeTexture('#0d2b37', 'sea'), { pixelRatio: 2 });
  if (seaTex10) map.addImage('tex-v10-sea', seaTex10, { pixelRatio: 2.2 });
  else map.addImage('tex-v10-sea', makeTexture('#46524e', 'sea'), { pixelRatio: 2 });
  if (flatTex) map.addImage('tex-v7-flat', flatTex, { pixelRatio: 2.2 });
  else map.addImage('tex-v7-flat', makeTexture('#2c3b35', 'tidal'), { pixelRatio: 2 });
  if (mudTex) map.addImage('tex-v7-mud', mudTex, { pixelRatio: 2.2 });
  else map.addImage('tex-v7-mud', makeTexture('#6f6555', 'tidal'), { pixelRatio: 2 });
  if (riverTex) map.addImage('tex-v7-river', riverTex, { pixelRatio: 2.2 });
  else map.addImage('tex-v7-river', makeTexture(RIVER.color, 'sea'), { pixelRatio: 2 });
  /* v10 — 갯벌 타일(함평만 순수 자연 갯벌). 1024px 이 1.58km 를 덮으므로, 화면에서 너무 작게
     반복되어 보이지 않도록 pixelRatio 를 낮게(크게 그린다) 잡고, 두 번째 타일을 다른 비율로
     엹게 겉쳐 반복감을 흐린다. */
  if (tidalTex) map.addImage('tex-v10-tidal', tidalTex, { pixelRatio: 2.4 });
  else map.addImage('tex-v10-tidal', makeTexture('#8c8878', 'tidal'), { pixelRatio: 2 });
  if (tidalTex2) map.addImage('tex-v10-tidal-b', tidalTex2, { pixelRatio: 3.4 });
  // 다크(벡터) 모드의 수면 채우기에 쓰는 예전 타일
  if (legacySea) map.addImage('tex-sea', legacySea, { pixelRatio: 1 });
  else map.addImage('tex-sea', makeTexture('#0d2b37', 'sea'), { pixelRatio: 2 });

  map.addSource('rec', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: state.recFeatures },
    promoteId: 'id',
  });
  for (const id of Object.keys(state.recAlpha)) setRecState(id, 1);
  const recSt = ['coalesce', ['feature-state', 'a'], 1];
  for (const k of REC_KINDS) {
    map.addLayer({
      id: `rec-${k}`, type: 'fill', source: 'rec',
      filter: ['==', ['get', 'kind'], k],
      paint: {
        'fill-pattern': SURF[k].pat,
        'fill-opacity': ['*', recSt, ['*', REC_BAND_OP, SURF[k].patOp]],
      },
    });
  }
  /* v12 — 옛 바다(rec-sea) 위에도 딥 마린 블루 #0B4F7C 40% 틴트를 같은 band 농도로 얹는다.
     현재 바다(sea-fill)와 같은 색으로 이어져, 1899년부터 2026년까지 바다 색이 통일된다. */
  map.addLayer({
    id: 'rec-sea-tint', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'sea'],
    paint: { 'fill-color': WATER.sea, 'fill-opacity': ['*', recSt, ['*', REC_BAND_OP, WATER.seaTint]] },
  });
  /* v9 — 갯벌은 두 번째 축척의 실제 갯벌 타일을 옅게 결쳐 같은 갯골이 격자처럼 반복되는 느김을 흐린다. */
  map.addLayer({
    id: 'rec-tidal-b', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'tidal'],
    paint: { 'fill-pattern': 'tex-v10-tidal-b', 'fill-opacity': ['*', recSt, ['*', REC_BAND_OP, 0.35]] },
  });
  /* v7.1 — 갯벌 타일이 밝은 모래색이라 다크(벡터) 보기에서는 혼자 밝게 뜬다.
     다크 모드에서만 갯벌 자리에 어두운 막을 덮어 주변 수면과 같은 톤으로 가라앉힌다. */
  map.addLayer({
    id: 'rec-tidal-veil', type: 'fill', source: 'rec',
    filter: ['==', ['get', 'kind'], 'tidal'],
    paint: { 'fill-color': '#16282b', 'fill-opacity': 0 },
  });
  /* 경계 — v9 에서는 band 0·1·2 로 부풀린 겹이 이미 페더 역할을 하므로 경계선은 쓰지 않는다. */
  map.addLayer({
    id: 'rec-feather', type: 'line', source: 'rec',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['match', ['get', 'kind'], 'tidal', '#6f6b5b', '#3d4a45'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 5, 12, 10, 15, 17, 18, 26],
      'line-blur': 4,
      'line-opacity': 0,
    },
  });
  map.addLayer({
    id: 'rec-shore', type: 'line', source: 'rec',
    paint: {
      'line-color': ['match', ['get', 'kind'],
        'tidal', 'rgba(206,194,168,.9)', 'flat', 'rgba(176,192,182,.9)',
        'lake', 'rgba(150,214,236,.9)', 'rgba(150,214,236,.85)'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 1.1, 17, 1.9],
      'line-blur': 1.4,
      'line-opacity': ['*', recSt, 0.14],
    },
  });
  /* v10 — 일곱 겹 band 의 남은 계단을 한 번 더 누르는 넓은 번짐선.
     표면과 같은 색을 크게 번지게 칠해, 물과 땅 사이에 테두리 없이 스며들게 한다. */
  map.addLayer({
    id: 'rec-soft', type: 'line', source: 'rec',
    filter: ['==', ['get', 'band'], 3],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['match', ['get', 'kind'],
        'tidal', '#6f6b5b', 'flat', '#3c4a42', 'lake', '#1a3a3e', '#12313d'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 10, 12, 20, 15, 34, 18, 52],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 9, 7, 12, 14, 15, 22, 18, 32],
      'line-opacity': ['*', recSt, 0.42],
    },
  });

  /* v5 — 현재 바다·금강·호수 수면과 해안선 (v12: 물 종류별 포인트 컬러 틴트 + 얇은 림) */
  map.addSource('sea', { type: 'geojson', data: state.sea || EMPTY_FC, tolerance: 0.4 });
  map.addSource('wtr', { type: 'geojson', data: state.water || EMPTY_FC, tolerance: 0.4 });
  map.addLayer({
    id: 'sea-fill', type: 'fill', source: 'sea',
    paint: { 'fill-color': WATER.sea, 'fill-opacity': WATER.seaTint },
  });
  map.addLayer({
    id: 'sea-tex', type: 'fill', source: 'sea',
    paint: { 'fill-pattern': 'tex-sea', 'fill-opacity': WATER.texOpacity },
  });
  map.addLayer({
    id: 'sea-glow', type: 'line', source: 'sea',
    paint: {
      'line-color': WATER.glowSea,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 14, 4.2, 17, 8],
      'line-blur': 3.5, 'line-opacity': WATER.glowOp,
    },
  });
  map.addLayer({
    id: 'sea-edge', type: 'line', source: 'sea',
    paint: {
      'line-color': WATER.rimSea,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 14, 1.1, 17, 1.9],
      'line-blur': 0.5,
      'line-opacity': WATER.rimSeaOp,
    },
  });
  map.addLayer({
    id: 'wtr-fill', type: 'fill', source: 'wtr',
    paint: {
      'fill-color': ['match', ['get', 'kind'], 'river', WATER.river, WATER.lake],
      'fill-opacity': ['match', ['get', 'kind'], 'river', WATER.riverTint, WATER.lakeTint],
    },
  });
  map.addLayer({
    id: 'wtr-tex', type: 'fill', source: 'wtr',
    paint: { 'fill-pattern': 'tex-sea', 'fill-opacity': WATER.texOpacity },
  });
  map.addLayer({
    id: 'wtr-glow', type: 'line', source: 'wtr',
    paint: {
      'line-color': WATER.glowLake,
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3.2, 17, 5.5],
      'line-blur': 3, 'line-opacity': WATER.glowOp * 0.8,
    },
  });
  map.addLayer({
    id: 'wtr-edge', type: 'line', source: 'wtr',
    paint: {
      'line-color': ['match', ['get', 'kind'], 'river', WATER.rimSea, WATER.rimLake],
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 14, 0.9, 17, 1.6],
      'line-blur': 0.4,
      'line-opacity': ['match', ['get', 'kind'], 'river', WATER.rimRiverOp, WATER.rimLakeOp],
    },
  });

  /* v14 — 군산CC 인공 호수(OSM golf=water_hazard, 0.983㎢) — 2004년까지 숨김 · 2005·2006 부분 · 2007년부터 표시.
     다른 내륙 호수(wtr-fill)와 같은 딥 틸블루 #0E5F78 82% · 물가 선 #99F6E4. */
  if (state.ccLake) {
    map.addSource('gccwtr', { type: 'geojson', data: state.ccLake, tolerance: 0.3 });
    map.addLayer({
      id: 'gcc-wtr-fill', type: 'fill', source: 'gccwtr',
      paint: { 'fill-color': WATER.lake, 'fill-opacity': 0 },
    });
    map.addLayer({
      id: 'gcc-wtr-glow', type: 'line', source: 'gccwtr',
      paint: {
        'line-color': WATER.glowLake,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3.2, 17, 5.5],
        'line-blur': 3, 'line-opacity': 0,
      },
    });
    map.addLayer({
      id: 'gcc-wtr-edge', type: 'line', source: 'gccwtr',
      paint: {
        'line-color': WATER.rimLake,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 14, 0.9, 17, 1.6],
        'line-blur': 0.4, 'line-opacity': 0,
      },
    });
  }

  /* v7 — 완공 연도 이전에는 교량·방조제가 지나는 수면을 덮는다 (없는 다리 지우기).
     단색이 아니라 옛 바다와 똑같은 텍스처로 덮으므로 주변 바다에 띠나 자국이 남지 않는다. */
  map.addSource('brg', { type: 'geojson', data: state.bridgeMasks || EMPTY_FC });
  map.addLayer({
    id: 'brg-mask', type: 'fill', source: 'brg',
    filter: ['all', ['>', ['get', 'year'], START_YEAR],
      ['!=', ['get', 'name'], '새만금 방조제'], ['!', isRiverBridge]],
    paint: { 'fill-pattern': SURF.sea.pat, 'fill-opacity': 1 },
  });
  /* v7.1 — 금강 위 교량 2곳은 바다 텍스처 대신 그 자리 금강 물빛으로 덮고,
     경계는 같은 물빛이 번지는 페더(line-blur)로 부드럽게 잇는다. */
  /* v7.2 — 마스크를 band 2(바깥)·1(중간)·0(코어) 세 겹으로 깔아 경계가 곧은 선으로 보이지 않게 한다.
     피처 순서가 band 2 → 0 이므로 코어가 맨 위에 그려진다. */
  map.addLayer({
    id: 'brg-river-fill', type: 'fill', source: 'brg',
    filter: ['all', ['>', ['get', 'year'], START_YEAR], isRiverBridge],
    paint: { 'fill-color': RIVER.byName, 'fill-opacity': RIVER_OP },
  });
  map.addLayer({
    id: 'brg-river-tex', type: 'fill', source: 'brg',
    filter: ['all', ['>', ['get', 'year'], START_YEAR], isRiverBridge, ['==', ['get', 'band'], 0]],
    paint: { 'fill-pattern': RIVER.pat, 'fill-opacity': 0.06 },
  });
  map.addLayer({
    id: 'brg-river-feather', type: 'line', source: 'brg',
    filter: ['all', ['>', ['get', 'year'], START_YEAR], isRiverBridge, ['==', ['get', 'band'], 0]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': RIVER.byName,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 13, 2.4, 16, 5],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 13, 2.2, 16, 4],
      'line-opacity': 0.45,
    },
  });
  /* 새만금 방조제·북로 33.9km 전 구간 — 해안선 스트로크·위성사진에 찍힌 방조제까지
     2010년 이전 화면에서는 실오라기 하나 남기지 않는다. 주변 바다와 같은 텍스처로 덮는다. */
  map.addLayer({
    id: 'sm-mask', type: 'fill', source: 'brg',
    filter: ['all', ['==', ['get', 'name'], '새만금 방조제'], ['>', ['get', 'year'], START_YEAR]],
    paint: { 'fill-pattern': SURF.sea.pat, 'fill-opacity': 1 },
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
    data: IS_MOBILE ? EMPTY_FC : state.shadows,
    tolerance: 1.2, buffer: 16, maxzoom: 15,
  });
  map.addLayer({
    id: 'shadow', type: 'fill', source: 'shadow',
    filter: ['<', ['get', 'eyear'], START_YEAR],
    /* v11 — 휴대폰에서는 건물 바닥 그림자를 그리지 않는다(투명). 레이어는 '물·옛 길보다 위'
       기준점(map.moveLayer 의 기준)으로 쓰이므로 남겨 두고 색만 없앤다. 확대·축소를 반복할 때
       다시 그리는 면이 27,548채만큼 줄어 GPU 메모리 여유가 생긴다. */
    paint: { 'fill-color': '#0a0f16', 'fill-opacity': IS_MOBILE ? 0 : 0.3 },
  });

  /* 건물
     v11 — 지오쉬슨 소스의 maxzoom·간략화는 v10 그대로 둔다.
     (휴대폰에서 maxzoom 11.5 · 간략화 1.6 으로 낮춰 메모리를 줄여 보았으나, 소스 타일이 11.5 에서
      멈춰 15줌 확대에서 27,548채 윤곽이 뭉개졌고 메모리 절감도 없었다 — 검수 스크린샷에서 확인해
      되돌렸다. 휴대폰 경량화는 pixelRatio·maxZoom·tileCache·fade·레이어 수 쪽에서 한다.) */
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

  /* 옥탑 — 고층·아파트의 2단 압출. v11 — 휴대폰은 옥탑 레이어를 만들지 않는다(27,548채 두 번째 압출 생략). */
  if (!IS_MOBILE) {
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
  }

  /* 인프라 */
  map.addSource('infra', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'infra-glow', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'kind'], 'rail', 2.2, 4], 15, ['match', ['get', 'kind'], 'rail', 4.5, 11]],
      'line-blur': 7,
      /* v10 — 철도는 1930년 화면에서 노란 막대기처럼 떴다. 빛 번짐을 확 줄인다. */
      'line-opacity': ['match', ['get', 'kind'], 'rail', 0.10, 0.26],
    },
  });
  map.addLayer({
    id: 'infra-line', type: 'line', source: 'infra',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': INFRA_COLOR,
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'kind'], 'rail', 0.8, 1.1], 15, ['match', ['get', 'kind'], 'rail', 1.6, 3]],
      'line-opacity': ['match', ['get', 'kind'], 'rail', 0.5, 0.9],
    },
  });

  map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'sel-line', type: 'line', source: 'sel',
    paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.85 },
  });

  /* v7 — 물·갯벌이 도로·옛 길 위를 덮도록 레이어 순서를 올린다 (물 위로 옛 길이 지나가 보이지 않게).
     옛 갯벌·바다(rec-*)와 그 경계 페더도 함께 올려, 1930년 화면에 지금 도로가 물을 가로지르던 선을 없앤다. */
  for (const id of ['brg-mask', 'brg-river-fill', 'brg-river-tex', 'brg-river-feather',
    'wtr-tex', 'wtr-fill', 'wtr-glow', 'wtr-edge',
    'gcc-wtr-fill', 'gcc-wtr-glow', 'gcc-wtr-edge',
    'sea-tex', 'sea-fill', 'sea-glow', 'sea-edge', 'sm-mask',
    'rec-lake', 'rec-sea', 'rec-sea-tint', 'rec-flat', 'rec-tidal', 'rec-tidal-b', 'rec-tidal-veil', 'rec-feather', 'rec-shore', 'rec-soft',
    /* v11 — 옛 섬(isl-*)과 산·숲(forest-*)을 바다·갯벌 위로 올린다. v10 까지는 forest 가 rec 아래에
       있어 매립 전 화면에서 오식도·내초도·비응도의 산이 바다 덮개에 묻렸다.
       그리는 순서: 바다·갯벌 → 섬 땅 → 섬 산 → 건물. */
    'isl-land', 'isl-shore', 'forest-lo', 'forest-hi', 'forest-tint-lo', 'forest-tint-hi', 'forest-feather']) {
    if (map.getLayer(id) && map.getLayer('shadow')) map.moveLayer(id, 'shadow');
  }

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
    state.stats = await getJSON('data/stats.json');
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
  let sea = { features: [] };
  let wtr = { features: [] };
  let brg = { features: [] };
  let forest = { features: [] };
  let oldland = { features: [] };
  let isl = { islands: [] };
  try { forest = await getJSON('data/v11_forest.geojson'); } catch (e) { console.warn('forest', e); }
  try { isl = await getJSON('data/v11_islands.json'); } catch (e) { console.warn('islands', e); }
  try { sea = await getJSON('data/v5_sea.geojson'); } catch (e) { console.warn('sea', e); }
  /* v12 — 겹치던 금강·금강 하구 river 폴리곤을 합친 v12_water(틴트 이중 적용 방지),
     금강 교량 마스크 색 재보정본 v12_bridge_masks, 새만금 방조제 재측정본 v12_infra.
     기존 v5_water·v9_bridge_masks·gunsan_infra 는 v11 보존본이 읽어 그대로 둔다. */
  try { wtr = await getJSON('data/v12_water.geojson'); } catch (e) { console.warn('water', e); }
  try { brg = await getJSON('data/v12_bridge_masks.geojson'); } catch (e) { console.warn('bridge masks', e); }
  try { rec = await getJSON('data/v11_reclamation.geojson'); } catch (e) { console.warn('rec', e); }
  try { infra = await getJSON('data/v12_infra.geojson'); } catch (e) { console.warn('infra', e); }
  try { landuse = await getJSON('data/v4_landuse.geojson'); } catch (e) { console.warn('landuse', e); }
  try { oldland = await getJSON('data/v9_oldland.geojson'); } catch (e) { console.warn('oldland', e); }
  try { roads = await getJSON('data/v4_roads.geojson'); } catch (e) { console.warn('roads', e); }
  /* v14 — 군산CC 부지·인공 호수(OSM way 95038747 · golf=water_hazard, scripts/build_v14.py). */
  let gcc = { features: [] };
  try { gcc = await getJSON('data/v14_gunsancc.geojson'); } catch (e) { console.warn('gunsancc', e); }
  /* v11 — 휴대폰은 옥탑·건물 그림자 자료를 아예 받지 않는다(레이어도 만들지 않는다).
     photoRatio 가 낮아 그림자·옥탑이 보이지도 않는데, 27,548채 그림자 폴리곤이 메모리를 차지했다. */
  if (!IS_MOBILE) {
    try { roofs = await getJSON('data/v4_roofs.geojson'); } catch (e) { console.warn('roofs', e); }
    try { shadows = await getJSON('data/v4_shadows.geojson'); } catch (e) { console.warn('shadows', e); }
  }

  state.sea = { type: 'FeatureCollection', features: sea.features || [] };
  state.water = { type: 'FeatureCollection', features: wtr.features || [] };
  state.bridgeMasks = { type: 'FeatureCollection', features: brg.features || [] };
  state.forest = forest.features || [];
  state.recFeatures = rec.features || [];
  state.infraFeatures = infra.features || [];
  state.landuse = landuse.features || [];
  state.oldland = oldland.features || [];
  state.islands = isl.islands || [];
  state.roads = roads.features || [];
  state.roofs = roofs;
  state.shadows = shadows;
  const _gccF = (gcc && gcc.features) || [];
  const _gccSite = _gccF.find((f) => f.properties && f.properties.kind === 'golf_site');
  const _gccLake = _gccF.find((f) => f.properties && f.properties.kind === 'gcc_lake');
  state.ccSite = _gccSite ? { type: 'FeatureCollection', features: [_gccSite] } : null;
  state.ccLake = _gccLake ? { type: 'FeatureCollection', features: [_gccLake] } : null;
  for (const f of state.recFeatures) state.recAlpha[f.properties.id] = 1;
  for (const f of state.infraFeatures) state.infraProg[f.properties.id] = 0;

  let geojson;
  try {
    geojson = await loadJSONWithProgress('data/gunsan_buildings.geojson', (p) => {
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
  state.buildingCount = geojson.features.length;

  await mapReady;
  try {
    await addLayers();
    state.layersReady = true;
  } catch (e) {
    console.error('layer build failed', e);
    state.layersReady = true;   // 건물 레이어가 없어도 나머지 화면은 살린다
  }

  /* v11 — 지도에 넘긴 건물 자료는 잠시 뒤 참조를 놓아 준다.
     MapLibre 는 소스를 만들 때 자료를 워커로 복제해 가므로, 원본(14MB JSON → 27,548개 객체)을
     계속 들고 있으면 같은 자료가 메모리에 두 벌 남는다. 통계·개수는 따로 세어 둔다. */
  setTimeout(() => { state.buildings = null; }, 5000);

  setMode('sat', { silent: true });
  applyYear(START_YEAR, { animate: false, instant: true, forceSnap: true });
  buildLegend();
  buildInfraLabels();
  buildIslandLabels();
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
  setTimeout(hideLoading, 7000);
  // v7 — 첫 화면 타일과 곧 쓰일 과거 위성 타일을 미리 받아 둔다
  setTimeout(() => { prefetchAhead(); }, 2400);
  // v10 — 배경 음악은 소리 없이 미리 받아 둔다(▶ 를 누른 순간 바로 나게)
  setTimeout(() => { try { initAudio(); } catch (e) { /* 무시 */ } }, 1500);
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
  map.jumpTo({ center: overviewView().center, zoom: overviewView().zoom,
    pitch: overviewView().pitch, bearing: overviewView().bearing });
  syncZoneSelect('all');
  setTimeout(() => {
    if (!state.autoStarted) return;
    startPlay();
  }, 600);
}

/* ---------------- 검수용 읽기 훅 ---------------- */
/* 1899→2026 재생에 걸리는 시간(1× 기준) — 검수에서 쓴다 */
const CHAPTER_PACES = (() => {
  let ms = 0;
  for (let y = START_YEAR + 1; y <= END_YEAR; y++) ms += chapterAt(y).pace;
  return [ms];
})();

window.__gunsan = {
  CHAPTER_PACES,
  map, state, applyYear, setMode, enterChapter, startPlay, stopPlay, stepYear, goOverview, setCamLock: goOverview,
  snapYear, era: () => eraAt(state.snap).id,
  ready: () => !!(state.layersReady && map.getLayer('bld-old')),
  buildingCount: () => state.buildingCount || 0,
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
  view: () => ({ ...overviewView() }),
  photo: () => state.photo,
  photoFor, photoLabel: (y) => photoLabel(Number.isFinite(y) ? y : state.year),
  landsat: () => LANDSAT.map((l) => ({ ...l })),
  landsatCorners: () => LANDSAT_CORNERS,
  /* v13 — 지금 어떤 위성 레이어가 어떤 파일로 얼마의 불투명도로 떠 있는지 검수용 */
  lsInfo: () => {
    const layers = {};
    for (const id of ['ls-a', 'ls-b']) {
      const s = map.getSource(id);
      layers[id] = s ? {
        url: s.url || (typeof s.serialize === 'function' ? (s.serialize().url || '') : ''),
        coords: s.coordinates || null,
        visibility: map.getLayer(id) ? map.getLayoutProperty(id, 'visibility') : null,
        opacity: map.getLayer(id) ? map.getPaintProperty(id, 'raster-opacity') : null,
      } : null;
    }
    return {
      mode: state.mode, year: state.year, target: photoFor(state.year), label: photoLabel(state.year),
      on: state.lsOn, active: state.lsLayer, lsYear: state.lsYear,
      hud: ($('#hudBase') ? $('#hudBase').innerText : ''), layers,
    };
  },
  hudBase: () => ($('#hudBase') ? $('#hudBase').innerText : ''),
  maskFraction: () => {
    let n = 0;
    for (const f of state.landuse) {
      if (f.properties.kind !== 'urban') continue;
      if (f.properties.dev > state.snap + 2) n++;
    }
    return n;
  },
  landuseCount: () => state.landuse.length,
  // v8 — 시대별 조명이 순백으로 통일됐는지 검수에서 확인한다
  lights: () => CHAPTERS.map((c) => ({ label: c.label, color: c.light.color, intensity: c.light.intensity }))
    .concat([{ label: 'FINALE', color: FINALE.light.color, intensity: FINALE.light.intensity }]),
  forestCount: () => state.forest.length,
  forestVisible: () => {
    const out = {};
    for (const id of ['forest-lo', 'forest-hi', 'forest-tint-lo', 'forest-tint-hi', 'forest-feather']) {
      if (!map.getLayer(id)) continue;
      out[id] = {
        visible: map.getLayoutProperty(id, 'visibility') !== 'none',
        opacity: map.getPaintProperty(id, id === 'forest-feather' ? 'line-opacity' : 'fill-opacity'),
      };
    }
    return out;
  },
  /* v12 — 포인트 틴트 감수·검수용: 레이어별 색·투명도 실값 */
  tints: () => {
    const g = (id) => (map.getLayer(id) ? {
      color: map.getPaintProperty(id, id.includes('edge') || id.includes('glow') ? 'line-color' : 'fill-color'),
      opacity: map.getPaintProperty(id, id.includes('edge') || id.includes('glow') ? 'line-opacity' : 'fill-opacity'),
    } : null);
    return {
      sea: g('sea-fill'), seaEdge: g('sea-edge'), seaGlow: g('sea-glow'),
      river: g('wtr-fill'), wtrEdge: g('wtr-edge'), wtrGlow: g('wtr-glow'),
      recSea: g('rec-sea-tint'),
      forestTintLo: g('forest-tint-lo'), forestTintHi: g('forest-tint-hi'),
      islLandPattern: map.getLayer('isl-land') ? map.getPaintProperty('isl-land', 'fill-pattern') : null,
    };
  },
  /* v11 — 옛 섬 감수·검수용 */
  /* v14 — 군산CC 연도 분리·호수 색 검수용 */
  gunsanCC: () => {
    const f = gunsanCCFactor(state.year);
    const vis = (id) => (map.getLayer(id) ? map.getLayoutProperty(id, 'visibility') !== 'none' : null);
    return {
      year: state.year, factor: f, siteLoaded: !!state.ccSite, lakeLoaded: !!state.ccLake,
      coverVisible: vis('gcc-land-lo') || vis('gcc-land-hi'),
      fillOpacity: map.getLayer('gcc-wtr-fill') ? map.getPaintProperty('gcc-wtr-fill', 'fill-opacity') : null,
      edgeOpacity: map.getLayer('gcc-wtr-edge') ? map.getPaintProperty('gcc-wtr-edge', 'line-opacity') : null,
      water: { lake: WATER.lake, lakeTint: WATER.lakeTint, lsLake: LS_TINT.lake,
               seaTint: WATER.seaTint, riverTint: WATER.riverTint },
      wtrFill: { color: map.getLayer('wtr-fill') ? map.getPaintProperty('wtr-fill', 'fill-color') : null,
                 opacity: map.getLayer('wtr-fill') ? map.getPaintProperty('wtr-fill', 'fill-opacity') : null },
    };
  },
  islandCount: () => state.islands.length,
  islandList: () => state.islands.map((it) => ({
    id: it.id, name: it.name, year: it.year, elev: it.elev, label: it.label,
    a: Number((state.islAlpha[it.id] ?? 0).toFixed(3)),
  })),
  islandVisible: () => {
    const out = {};
    for (const id of ['isl-land', 'isl-shore']) {
      if (!map.getLayer(id)) continue;
      out[id] = { visible: map.getLayoutProperty(id, 'visibility') !== 'none' };
    }
    out.labels = islandLabelEls.map((it) => ({ year: it.year, shown: it.el.style.display !== 'none' }));
    return out;
  },
  layerOrder: () => map.getStyle().layers.map((l) => l.id),
  device: () => ({
    isMobile: IS_MOBILE, dpr: DPR, maxZoom: map.getMaxZoom(),
    tileCache: map.getMaxTileCacheSize ? map.getMaxTileCacheSize() : TILE_CACHE,
    fade: TILE_FADE, pixelRatio: map.getPixelRatio(),
  }),
  mem: () => (performance.memory ? {
    used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize,
  } : null),
  prefetch: () => ({ ...prefetchStats, sources: [...prefetched] }),
  audio: () => ({
    ready: !!AUDIO.el && !AUDIO.failed,
    failed: AUDIO.failed, blocked: AUDIO.blocked, muted: AUDIO.muted,
    playing: !!(AUDIO.el && !AUDIO.el.paused),
    loop: !!(AUDIO.el && AUDIO.el.loop),
    volume: AUDIO.el ? AUDIO.el.volume : 0,
    time: AUDIO.el ? Number(AUDIO.el.currentTime.toFixed(2)) : 0,
    duration: AUDIO.el && isFinite(AUDIO.el.duration) ? Number(AUDIO.el.duration.toFixed(2)) : 0,
    src: AUDIO.el ? String(AUDIO.el.currentSrc || AUDIO.el.src).slice(0, 64) : '',
  }),
  toggleMute,
  info: () => ({
    playing: state.playing, free: state.free, year: state.year,
    snap: state.snap, era: eraAt(state.snap).id, photo: state.photo,
    chapter: state.chapterIndex, phase: state.phase, autoStarted: state.autoStarted,
    mode: state.mode, speed: state.speed, playGen,
    recVisible: Object.keys(window.__gunsan.recVisible()).length,
    mask: window.__gunsan.maskFraction(),
  }),
  showFinale: (mode = 'sat') => {
    stopPlay();
    state.free = true;
    state.phase = 'finale';
    state.year = END_YEAR;
    setMode(mode, { silent: true });
    flyToFinale();
    applyYear(END_YEAR, { animate: false, instant: true, forceSnap: true });
  },
};

boot().catch((err) => {
  console.error(err);
  const hint = $('#loadHint');
  if (hint) hint.textContent = '오류: ' + err.message;
});
