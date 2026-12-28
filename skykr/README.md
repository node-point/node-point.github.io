# SKYKR — 글로벌 하늘 레이더 ✈️

> **Flightradar24 + Flighty** 감성의 다크 콕핏 항공기 레이더 PWA — **한반도에서 전 세계로**.
> GitHub Pages + Cloudflare Workers **무료 티어**만으로 0원에 배포할 수 있고, 외부 지도 타일·CDN이 모두 막혀도 **내장 벡터 지도 + 위경도 그리드**로 절대 빈 화면이 나오지 않습니다.

- **기본 모드**: `DEMO` — 한반도 34대 + 글로벌 주요 공역(도쿄·방콕·런던·뉴욕·두바이/싱가포르 장거리) 23대 = **총 57대 시뮬레이션**. 화면에 항상 `DEMO` 배지가 표시되며 실제 항공 데이터가 아님을 명시합니다.
- **v2.0 전 세계 실시간 모드 (`LIVE · 전 세계 OpenSky`)**: Cloudflare Worker 주소를 설정에 입력하면 OpenSky `/states/all` 전체를 초경량 튜플로 압축해 30초 캐시로 중계받아 **전 세계 10,000대 이상을 한 화면에** 표시합니다. 항공기는 HTML5 `<canvas>` 레이어에 일괄 렌더링합니다. 429/5xx 시 표시 중 데이터를 유지하고 60→120초 자동 백오프로 재시도합니다.
- **v2.1 화면·라벨·필터·궤적·공항 보드 보강 (2026-12-28)**: 월드 뷰 고해상도 원형 점(줌 3.0+ 회전 실루엣), 지명 라벨 상단 오버레이 + 어두운 헤일로, 공항·선택 배지를 포함한 콜사인 AABB 충돌 검사, 데스크톱 선택 카드 프리셋 바 아래 분리, 모바일 2줄 필터 독·프리셋 정렬, 비상/항공사(콜사인 프리픽스)/국가 빠른 필터, LIVE 실제 폴링 궤적(최대 40점)·정직한 수집 중 프로파일, 공항 클릭 → 반경 120km 주변 교통 추정 보드.
- **v2.0 지역 실시간 모드 (`LIVE · 지역 250NM`)**: 기존 방식 그대로 `adsb.fi → adsb.lol → OpenSky Network` 순서로 **현재 지도 중심 반경 250NM(약 463km)**을 15초 캐시로 조회하고, 지도를 80km 이상 이동하면 자동으로 다시 조회합니다. 설정 모달에서 전 세계 ↔ 지역 250NM 을 즉시 전환할 수 있습니다.
- **v2.0 배포 가이드**: `DEPLOY.md` — Cloudflare Workers 무료 배포 + OpenSky 무료 계정 OAuth2(선택) 연결 + 무료 한도·약관을 5분 단계로 정리.
- **글로벌 프리셋 & 지도 이동 자동 재조회** — `세계 전체` / `도쿄(HND·NRT)` / `방콕(BKK)` / `런던(LHR)` / `뉴욕(JFK)` 원탭 프리셋과 전 세계 지도 이동(날짜변경선 랩)을 지원. LIVE 모드에서 지도를 80km 이상 이동하거나 프리셋으로 다른 나라로 이동하면 800ms 디바운스 후 현재 중심 좌표 기준 250NM(약 463km)으로 자동 재조회합니다(연속 이동 시 이전 요청 AbortController 취소·최소 3초 간격·탭 숨김 시 중지).
- **비상업 무료 공개 시 약관 주의** — adsb.fi / adsb.lol / OpenSky Network 와 지도 타일은 **비상업 개인용** 기준으로 제공됩니다. 전 세계 대상으로 무료 공개하거나 광고·수익화·상업적 서비스에 쓸 경우 각 제공자의 최신 약관(비상업 조건·요금제·출처 표기)을 직접 확인해야 합니다.

> ⚠️ **운항·안전 안내** — **참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다**
> 이 앱은 개인용 취미/참고용 레이더입니다. 실제 항공편 운항·탑승·화물·안전 판단의 근거로 사용하지 마세요.

---

## 1. 주요 기능

### 다크 콕핏 UI
- 배경 `#070B14`, 글래스 패널 `rgba(12,18,32,.84)` + `backdrop-filter: blur(14px)` + 미세 테두리
- 상단 슬림 HUD: `SKYKR / 글로벌 하늘 레이더` 로고, `LIVE`/`DEMO` 상태 배지 + 마지막 갱신 시각(KST), 콜사인·기종·항공사 검색, 표시 항공기 수 카운터, 레이더 스윕 토글, 설정
- **원탭 카메라 프리셋 (10종)**: 한반도 `한반도 전체` / `인천·김포` / `제주` / `김해` / `군산 상공` + 글로벌 `세계 전체` / `도쿄(HND/NRT)` / `방콕(BKK)` / `런던(LHR)` / `뉴욕(JFK)` (Leaflet `flyTo` 부드러운 이동, 모바일에서는 프리셋 바 내부 가로 스크롤)
- **고도별 컬러 코딩**
  - 지상–10,000 ft: 에메랄드 `#34D399`
  - 10,000–25,000 ft: 앰버 `#FBBF24`
  - 25,000 ft↑ 순항: 시안 `#38BDF8`
  - 비상 스쿼크(`7500`/`7600`/`7700`) 또는 `emergency`: 빨강 `#EF4444` + 펄스 링
- **항공기 렌더링 (v2.0 `<canvas>` 고속 엔진)**: DOM/SVG 마커를 없애고 `AircraftCanvas`가 한 장의 캔버스에 매 프레임 일괄 드로잉합니다(`devicePixelRatio` 대응). 줌 < 3.5(월드 뷰)에서는 고도별 색상 점으로 항로 밀도를, 줌 ≥ 3.5에서는 기수(track)에 맞춰 회전하는 여객기/소형기/프로펠러 실루엣(Path2D)과 겹침 방지 제한 콜사인 라벨(선택·호버·비상·화면 내 상위)을 그립니다. 16px 반경 히트 테스트로 클릭·호버 즉시 선택, `requestAnimationFrame` 보간 이동(경도 날짜변경선 랩 포함), 선택 기체 펄스 링 + 고도별 색상 궤적, 12,000대 검색은 항공기당 캐시된 검색 문자열로 필터링합니다.
- **공항 마커** 국내 `ICN / GMP / CJU / PUS / KUV / TAE / KWJ` + 글로벌 허브 `HND / NRT / KIX / PEK / PVG / HKG / TPE / BKK / SIN / DXB / LHR / CDG / FRA / JFK / LAX / SFO / ORD / SYD` (축소 시 허브는 작은 점으로만 표시), **레이더 동심원** 50·100·150 NM, **공역** 참고 폴리곤·TMA·항로 점선
- **전 세계 지도 이동**: 한반도 bounds 제한 해제(Leaflet `worldCopyJump`, 자체 벡터 엔진은 경도 사본 −360/0/+360 투영) — 해외 어디로든 드래그·확대 가능. 내장 벡터 지도는 전 세계 대륙(Natural Earth 1:50m) + 한반도·런던·뉴욕·방콕 상세 해안선(1:10m) + 주요 국가 경계선을 표시하고, 위경도 그리드(축소 단계별 30°/15°/10°/5°/1°…)와 세계 대륙·도시 라벨·공항 좌표가 함께 그려집니다
- **픽업 계산기 공항 자동 추천**: 선택한 기체 위치에서 가장 가까운 공항(국내+글로벌 25개) 순으로 정렬해 자동 선택
- **레이더 스윕**: KUV(군산) 기준 회전 빔. HUD 스윕 버튼으로 켜고 끄기
- **고도 필터**: `전체` / `저고도` / `중고도` / `순항` + 실시간 카운트
- **오버레이 토글**: `동심원`, `공역·공항`
- **하단 운항·안전 면책 바** 상시 표시

### 항공기 계기판 카드 (모바일 하단 시트 / 데스크톱 좌측 플로팅)
- 콜사인, 항공사 추정(접두어 `KAL/AAR/JNA/TWB/JJA/ABL/ESR/ASV/APZ/AIH/EOK` 매핑), 기종·등록번호(`미확인` 안전 표기)
- 대형 계기: **고도(ft + m)**, **속도(kt + km/h 병기, 주 단위 설정 가능)**, **기수(° + 방위)**, **수직속도(fpm + m/s + 상승/강하/수평 배지)**, **스쿼크**
- **나침반 게이지 SVG**, **고도 프로파일 스파크라인 SVG**
- **`추적 고정`**: 카메라가 선택 기체를 부드럽게 따라감. 사용자가 지도를 직접 드래그하면 자동 해제
- **`픽업 계산기`**: 현재 위치 → 근처 공항 직선거리 + 현재 속도 기반 남은 비행시간 추정, 입국·수하물 30/45/60분, 공항까지 이동 20/30/45/60분 선택 → **권장 출발 시각** 계산. 모든 결과에 `추정치` 배지와 면책 문구 표시
- 모바일 390px: `env(safe-area-inset-bottom)` 적용, 가로 넘침 0, 터치 영역 ≥44px, 하단 시트 접기/펼치기

### 실전 데이터 & 정직한 폴백
- `CONFIG.WORKER_URL`이 비어 있거나 호출 실패 시 자동으로 **DEMO 시뮬레이션**으로 전환하고 상단에 `DEMO` 배지 표시
- **LIVE · 전 세계 OpenSky 모드 (v2.0)**: Worker `/api/global` → OpenSky `/states/all` 전체를 초경량 튜플로 압축해 **30초 캐시**로 받아 전 세계 10,000대+를 표시. 기본 30초 갱신 · 탭 숨김 시 중지·복귀 시 즉시 재개 · `429/5xx` 시 **표시 중 데이터를 유지하고 60→120초 자동 백오프**(배지 노란색 `retry` + 토스트 + 설정 모달 LIVE STATUS) · 최근 캐시가 있으면 Worker가 `stale:true`로 대신 응답
- **LIVE · 지역 250NM 모드 (기존 유지)**: 현재 지도 중심 기준 `250NM(약 463km)` 조회 · 80km 이상 이동 시 800ms 디바운스 후 재조회 · 연속 드래그 시 `AbortController`로 이전 요청 취소 · 최소 3초 간격 · `visibilitychange` 숨김 시 예약 중지 · 프리셋 이동도 동일하게 동작. 설정 모달의 **실시간 모드(전 세계 / 지역 250NM)** 토글로 즉시 전환
- **설정 모달 LIVE STATUS**: 현재 소스 · 캐시 HIT/MISS · 항공기 수 · 다음 갱신 카운트다운 · 마지막 갱신 시각을 표시
- Worker: 전 세계 `/api/global`(30초 캐시 + 10분 stale 사본 + 선택적 OAuth2 Bearer) / 지역 `/api/flights`(`adsb.fi` 1차 → `adsb.lol` 2차 → `OpenSky Network` 예비, **15초 캐시**) — 메모리 + Cloudflare Cache API, CORS 허용, 비상업 약관 헤더
- **지도 타일 3단 폴백**
  1. `CartoDB Dark Matter` (요청 전 1장을 미리 검사해 실제 지도 타일인지 확인)
  2. `Stadia Alidade Smooth Dark` (Carto가 API 키 안내 타일을 반환할 때 시도)
  3. **내장 벡터 세계 지도** (Natural Earth 1:50m 전 세계 대륙·섬 + 1:10m 한반도·서유럽·북미 동부·동남아 상세 해안선 + 1:50m 주요 국가 경계선을 앱에 직접 내장)
- Leaflet CDN마저 차단되면 Leaflet 없이 **자체 벡터 지도 엔진**(팬/줌/프리셋/마커 클릭/카드/필터/스윕)으로 완전 동작

### PWA · 프라이버시
- `manifest.json` + `sw.js` 서비스워커 + `icon.svg` / `icon-192.png` / `icon-512.png`
- 앱 셸·Leaflet CDN·지도 타일 런타임 캐시 → 오프라인에서도 내장 벡터 지도 + DEMO 모드로 열림
- **위치·개인정보 서버 수집 없음(브라우저 로컬 저장만)** — 설정은 브라우저 `localStorage`의 `skykr-settings-v1`에만 저장
- Worker URL·단위(`kt`/`km/h`)·갱신 주기(10/15/30/60/120초, 전 세계 모드는 최소 30초 적용)·실시간 모드(전 세계/지역 250NM)·스윕·동심원·공역 토글 저장, **설정 초기화** 버튼 제공
- 모든 이벤트·원격 텍스트는 HTML 이스케이프 처리, URL은 `https://`만 허용(로컬 테스트는 `localhost`/`127.0.0.1` 예외)
- 민감정보(전화번호·API 키·토큰) 하드코딩 0건

### 이상값·결측치 방어
| 입력 | 표시/처리 |
| --- | --- |
| `lat`/`lon`이 `null`, `"NaN"`, 범위 밖 | 해당 기체를 안전하게 제외 |
| `alt_baro: "ground"` / `on_ground: true` | 고도 계기 `지상`, 속도 `0 ft · 0 m`, 수직속도 배지 `지상` |
| `baro_rate`/`vertical_fpm` 누락 | 수직속도 `—`, 배지 `미확인` |
| 콜사인/기종/등록번호 누락 | `미확인` (항공사도 `항공사 미확인`) |
| 속도 누락 | 속도 `— · 미확인`, 픽업 계산 `계산 불가` (NaN/Invalid Date 없음) |
| 기수 누락 | `— · 방위 미확인`, 나침반 0° 안전 표시 |
| 프로파일 포인트 부족 | `프로파일 정보 없음` 플랫 라인 |

---

## 2. 파일 구성

```
flight-radar-kr/
├── index.html        # HUD, 프리셋, 카드, 설정 모달, 내장 SVG 지도, 항공기 캔버스, 안전 바
├── style.css         # 다크 콕핏 테마 · 반응형(1280 / 390) · Leaflet/폴백/캔버스 레이어 스타일
├── app.js            # 데이터·지도 엔진(Leaflet + 자체 벡터 폴백) · AircraftCanvas(12,000대+) · 시뮬레이션 · 계기판 · PWA 등록
├── worker.js         # Cloudflare Worker 무료 중계 서버 (ES Module · 지역 250NM + v2.0 전 세계 OpenSky)
├── DEPLOY.md         # v2.0 무료 배포 5분 가이드 (Cloudflare Workers + OpenSky OAuth2)
├── manifest.json     # PWA 매니페스트
├── sw.js             # 서비스워커 (앱 셸 + CDN/타일 캐시, v2.1.0)
├── icon.svg          # 벡터 앱 아이콘
├── icon-192.png      # PWA 192px 아이콘
├── icon-512.png      # PWA 512px 아이콘
└── README.md         # 이 문서
```

검수 산출물(작업 공간): `work/skykr-v21-qa/` (v2.1 검증) · `work/skykr-v2-qa/` (v2.0 전 세계 12,000대 캔버스 검증) · `work/flight-radar-qa/` (v1.2 검증)
- `desktop_1280_radar.png` — 데스크톱 한반도 전체 레이더
- `desktop_1280_world.png` — 데스크톱 세계 전체 뷰 + 글로벌 프리셋
- `desktop_1280_selected.png` — 항공기 선택 · 궤적 · 계기판 카드 · 픽업 계산기
- `mobile_390_radar.png` — 모바일 레이더 + 프리셋 + HUD
- `mobile_390_card.png` — 모바일 항공기 선택 하단 시트
- `fallback_1280.png` — Leaflet CDN까지 차단한 자체 벡터 엔진 폴백 화면
- `qa.py`, `qa_report.json` — 전수 검수 스크립트/결과

---

## 3. 로컬에서 바로 실행

```bash
# 저장소 루트에서
python3 -m http.server 8080 --directory flight-radar-kr
# 브라우저에서 http://localhost:8080/index.html
```

- 기본은 `DEMO` 모드로 즉시 동작합니다.
- LIVE를 붙이려면 아래 Cloudflare Worker를 배포한 뒤, 앱 오른쪽 위 **설정 → 실시간 데이터 Worker URL**에 주소를 입력하세요.
- 또는 `app.js` 맨 위 `CONFIG.WORKER_URL`에 기본 주소를 직접 넣어도 됩니다.

---

## 4. 무료 배포 5단계 (GitHub Pages + Cloudflare Workers)

> **이 작업 공간에서는 외부 배포·깃허브 push·Cloudflare 가입을 하지 않았습니다.** 아래는 사용자가 직접 실행할 배포 절차입니다.
> v2.0 전 세계 모드의 OpenSky 무료 계정 OAuth2 연결·무료 한도(OpenSky 크레딧, Cloudflare CPU 시간)는 별도 문서 **`DEPLOY.md`** 를 함께 보세요.

### 1단계 — Cloudflare Worker 만들기
1. [Cloudflare 대시보드](https://dash.cloudflare.com/) 로그인 → **Workers & Pages → Create → Create Worker**
2. 이름 예: `skykr-radar` → **Deploy** → **Edit code**
3. `flight-radar-kr/worker.js` 전체를 붙여넣기
4. 맨 위 `ALLOWED_ORIGINS`에 실제 배포 origin을 추가/수정:
   ```js
   const ALLOWED_ORIGINS = [
     'http://localhost:8080',
     'http://127.0.0.1:8080',
     'https://<본인-깃허브-아이디>.github.io',
   ];
   ```
   - `https://` 포함, **경로 없이 origin만** 입력합니다.
   - 커스텀 도메인을 쓴다면 그 origin도 추가하세요.
5. **Deploy** → `https://skykr-radar.<서브도메인>.workers.dev` 주소를 메모합니다.

### 2단계 — Worker 연결 확인
브라우저에서 다음을 엽니다.
```
https://skykr-radar.<서브도메인>.workers.dev/health
https://skykr-radar.<서브도메인>.workers.dev/api/flights?lat=36.1&lon=127.55&dist=220
```
- `/health`에 `"ok": true`, `"version": "2.0.0"`, `"cache_ttl_seconds": 15`, `"global_cache_ttl_seconds": 30`이 보이면 정상입니다.
- `/api/flights`에 `aircraft` 배열이 오면 지역 모드 정상입니다. ADS-B 수신 상황에 따라 개수가 적거나 0일 수 있습니다.
- v2.0: `/api/global` 이 `{"ok":true,"source":"opensky-global","count":10000 안팎,"states":[...]}` 를 돌려주면 전 세계 모드 정상입니다(첫 호출 `cached:false`, 30초 내 재호출 `cached:true`).
- 응답 헤더 `X-Usage-Policy: non-commercial personal use only`가 포함됩니다.

### 3단계 — GitHub Pages에 앱 올리기
1. GitHub에 새 저장소를 만들고 `flight-radar-kr/` 폴더 안 파일들을 업로드합니다. (저장소 루트에 두거나 `docs/`에 두어도 됩니다.)
2. 저장소 **Settings → Pages → Build and deployment → Deploy from a branch**
3. Branch `main`, 폴더 `/ (root)` 또는 `/docs` 선택 → **Save**
4. 몇 분 뒤 `https://<아이디>.github.io/<저장소>/` 주소가 HTTPS로 열립니다.
   - PWA 서비스워커는 HTTPS(또는 localhost)에서만 동작합니다. GitHub Pages는 HTTPS를 제공합니다.

### 4단계 — (선택) 지도 타일 활성화
- 앱의 지도 타일은 **CartoDB Dark Matter → Stadia Alidade Smooth Dark → 내장 벡터 지도** 순서로 자동 선택됩니다.
- **2026-12-28 검수 시점** CartoDB 공개 타일은 API 키 없이 호출하면 `"API KEY REQUIRED"` 안내 타일을 반환해, 앱이 이를 감지하고 Stadia로 넘어갑니다.
- Stadia Maps는 [공식 문서](https://docs.stadiamaps.com/authentication/) 기준 `localhost` 개발은 인증 없이 가능하지만, **프로덕션 웹 사이트는 무료 계정의 도메인 기반 인증**이 필요합니다.
  - [Stadia Maps](https://stadiamaps.com/) 무료 가입(카드 불필요) → **Manage Properties → Authentication Configuration → GitHub Pages 도메인 추가**
  - 이 설정을 하지 않으면 앱은 자동으로 **내장 벡터 세계 지도**로 동작합니다. (기능은 동일하며, 도시명·공항·공역·항로 오버레이는 내장 레이어가 그립니다.)
- 지도 타일을 쓰는 경우, 저작자 표시(OpenStreetMap / Stadia Maps / OpenMapTiles / CARTO)는 하단 지도 크레딧에 자동 표시됩니다.

### 5단계 — LIVE 연결 · PWA 설치
1. 배포된 `https://<아이디>.github.io/...` 사이트를 엽니다.
2. 우측 상단 **⚙ 설정 → 실시간 데이터 Worker URL**에 1단계 Worker 주소(`https://...workers.dev`)를 입력 → **저장 및 적용**
3. 상단 배지가 `DEMO` → **`LIVE`(에메랄드)** 로 바뀌고 실제 항공기가 보이면 성공입니다.
4. 브라우저 메뉴의 **앱 설치 / 홈 화면에 추가**로 PWA 설치가 가능합니다. 오프라인에서도 앱 셸과 내장 벡터 지도가 열립니다.

> 연결 실패 시: 자동으로 DEMO로 돌아가고 토스트가 뜹니다. Worker 주소·`ALLOWED_ORIGINS`·브라우저 콘솔의 CORS 메시지를 확인하세요.

---

## 5. Worker API 계약

### `GET /api/flights?lat=36.10&lon=127.55&dist=220`
| 파라미터 | 기본값 | 제한 |
| --- | --- | --- |
| `lat` | `36.10` | `-90` ~ `90` |
| `lon` | `127.55` | `-180` ~ `180` |
| `dist` | `220` | `5` ~ `250` (해리 NM) |

> 앱의 LIVE 모드는 현재 **지도 중심 좌표(`lat`/`lon`)와 `dist=250`**으로 요청합니다. 지도를 80km 이상 이동하면 800ms 디바운스 후 새 중심으로 자동 재조회합니다. Worker는 임의의 전 세계 좌표를 그대로 받아 해당 반경의 ADS-B를 중계합니다.

**소스 순서**: `adsb.fi` v3 `lat/{lat}/lon/{lon}/dist/{dist}` → `adsb.lol` v2 `point/{lat}/{lon}/{dist}` → `OpenSky Network` `states/all?lamin=…`  
**캐시**: 15초 (`CACHE_TTL_SECONDS = 15`) — Worker 메모리 + Cloudflare Cache API. 응답 헤더 `X-Cache: MISS | HIT | HIT (memory)`, `X-Cache-TTL: 15`

**성공 응답 예시**
```json
{
  "ok": true,
  "source": "adsb.lol",
  "sources_tried": ["adsb.fi", "adsb.lol"],
  "fetched_at": "2026-12-28T06:30:00.000Z",
  "cache_ttl": 15,
  "center": { "lat": 36.1, "lon": 127.55 },
  "dist_nm": 220,
  "count": 34,
  "usage": "non-commercial personal use only",
  "notice": "참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다",
  "aircraft": [
    {
      "id": "71c752", "hex": "71c752", "callsign": "KAL1201",
      "lat": 36.1, "lon": 126.6,
      "alt_ft": 35000, "speed_kt": 450.2, "heading": 177.8, "vertical_fpm": 0,
      "squawk": "4521", "emergency": false,
      "type": "B739", "desc": null, "reg": "HL7717",
      "category": null, "on_ground": false, "source": "adsb.lol"
    }
  ]
}
```
- 값이 없으면 **`null`**로 반환합니다. 클라이언트가 `미확인`/`지상`으로 안전 표시합니다.
- `alt_baro: "ground"`는 `alt_ft: 0, on_ground: true`로 정규화됩니다.
- `lat`/`lon`이 `null`·`NaN`·범위 밖인 행은 Worker와 클라이언트 모두에서 제외합니다.
- OpenSky 예비 소스는 기종·등록번호를 제공하지 않으므로 `type/desc/reg`가 `null`입니다.

**오류 응답**
- `400` `invalid_lat` / `invalid_lon` / `invalid_dist`
- `403` `origin_not_allowed` (Origin이 `ALLOWED_ORIGINS`에 없음)
- `405` `method_not_allowed`
- `502` `all_upstream_sources_failed` + `attempts[]`
- `404` `not_found`

**CORS / 프리플라이트**
- `OPTIONS /api/flights`: 허용 Origin이면 `204` + `Access-Control-Allow-Origin: <origin>`, `Access-Control-Allow-Methods: GET, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Accept, Cache-Control`, `Access-Control-Max-Age: 86400`, `Vary: Origin`
- 허용되지 않은 Origin은 `403`, `Access-Control-Allow-Origin` 헤더 없음
- Origin 헤더가 없는 서버 간/curl 요청은 `*` 허용
- `ALLOWED_ORIGINS` 상수는 `worker.js` 상단에 있습니다.

**운영 헤더**: `X-Data-Source`, `X-Usage-Policy: non-commercial personal use only`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`

### `GET /api/global` (v2.0 전 세계 OpenSky)
경로 별칭: `/global`, `/api/flights?mode=global`, `/?mode=global`. 쿼리 `?ground=1` 이면 지상(`on_ground`) 기체도 포함합니다(기본 제외).

- 업스트림: `https://opensky-network.org/api/states/all` (전체)
- 인증(선택): Worker 환경변수 `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` 이 있으면 OAuth2 client credentials 토큰을 발급·캐시(30분)해 `Authorization: Bearer` 로 호출합니다. 없으면 익명 호출합니다.
- 캐시: **30초** (`GLOBAL_CACHE_TTL_SECONDS = 30`, `Cache-Control: public, s-maxage=30`) — isolate 메모리 + Cloudflare Edge Cache. 성공 응답은 10분 보관용 stale 사본을 하나 더 저장합니다.
- 429/5xx/타임아웃: 최근 캐시가 있으면 **200 + `stale:true`** 로 반환(`X-Cache: STALE`), 없으면 `429`(`reason:"rate_limited"`) 또는 `502`(`reason:"upstream_error"|"timeout"|"auth_failed"`) + `Retry-After`.

**성공 응답**
```json
{
  "ok": true, "source": "opensky-global", "ts": 1798448000000,
  "fetched_at": "2026-12-28T08:00:00.000Z",
  "count": 12345, "total": 12450, "cached": false, "stale": false, "ground": false,
  "rate_remaining": 3996,
  "usage": "non-commercial personal use only",
  "notice": "참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다",
  "states": [
    ["71c752", "KAL1201", 36.1, 126.6, 35000, 450, 177.8, 0, "4521", 0, "Republic of Korea"]
  ]
}
```
튜플 순서: `[icao, callsign, lat, lon, alt_ft, gs_kt, track, vr_fpm, squawk, on_ground(0|1), country]`. `lat`/`lon` null·NaN·범위 밖 행은 제외합니다. 앱은 `states` 튜플 배열과 기존 `aircraft` 객체 배열을 모두 파싱합니다.

### `GET /health`
서비스 상태·버전(`2.0.0`)·캐시 TTL·전역 엔드포인트·허용 범위·면책 문구를 JSON으로 반환합니다.

---

## 6. 데이터 출처·약관·한계

- **항공 데이터**: `adsb.fi / adsb.lol / OpenSky Network — 비상업 개인용`
  - 공개 ADS-B 수신망 기반이므로 수신 커버리지·지연·누락이 있습니다. 지상·저고도·군용기·일부 지역은 비어 보일 수 있습니다.
  - **상업적으로 사용하기 전**에는 각 제공자의 최신 약관을 직접 확인하고 필요한 허가/요금제를 확인하세요. 이 저장소는 그 어떤 상업적 이용 허가도 주장하지 않습니다.
- **지도 데이터**
  - 내장 벡터 지도: Natural Earth 1:50m land(전 세계 대륙·주요 섬, 0.1° 단순화) + 1:10m land(한반도·동아시아 기존 패치, 런던·서유럽 / 뉴욕·북미 동부 / 방콕·동남아 상세 패치) + 1:50m admin-0 boundary lines(국가 육지 경계선) — 모두 퍼블릭 도메인, `work/skykr-single-qa/build_world_land.py`로 생성
  - 지도 타일 사용 시: OpenStreetMap © OpenMapTiles © Stadia Maps / © CARTO (해당 타일이 실제로 연결된 경우에만 지도 크레딧에 표시)
  - 공역(FIR/TMA)과 항로 점선은 **참고용 개략 도식**이며 공식 항공정보( AIP / NOTAM)가 아닙니다.
- **DEMO 시뮬레이션**: 실제 항공편이 아니며 운항 정보·정시성·실제 위치와 무관합니다. `DEMO` 배지로 항상 구분됩니다. 한반도 34대 + 글로벌 23대(총 57대)는 주요 공항 좌표를 따라 움직이는 개략 항로이며 실제 항로·운항편과 다릅니다.
- **글로벌 공개·약관**: 이 앱은 비상업 개인용으로 동작합니다. 전 세계 사용자를 대상으로 무료로 공개하더라도 adsb.fi / adsb.lol / OpenSky Network의 비상업 조건과 지도 타일 제공자(Stadia Maps·CARTO·OpenStreetMap)의 약관·출처 표기·트래픽 제한을 직접 확인하고, 광고·유료화 등 상업적 이용 전에는 별도 계약·허가가 필요할 수 있습니다.
- **픽업 계산기**: 직선거리와 현재 속도만 쓰는 단순 추정치입니다. 실제 항로·착륙 대기·활주로·입국장 혼잡·수하물 지연·도로 교통을 반영하지 않습니다. 지도에 보이는 "근처 공항"은 목적지가 아니라 현재 위치에서 가장 가까운 공항일 수 있으므로, 도착 공항을 직접 선택해 확인하세요.
- **실시간 연결**: Worker 무료 티어 한도·업스트림 API 정책은 Cloudflare/데이터 제공자 사정에 따라 달라질 수 있습니다. 이 문서는 2026-12-28 기준의 동작을 설명합니다.
- **안전**: **참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다.**

---

## 7. 검수(QA) 요약

### v2.1 화면·라벨·필터·궤적·공항 보드 전면 보강 (2026-12-28)

검수 스크립트: `work/skykr-v21-qa/qa_v21.py` · 결과 `work/skykr-v21-qa/qa_v21_result.json`

- **45 / 45 통과 · 0 실패** — 데스크톱 1280×720 · 모바일 390×844 · 단독 실행 HTML(file://) 57대 DEMO
- **12,000대 월드 뷰**: 고해상도 DPR `arc` 원형 점, **60.3fps · 평균 드로우 1.55ms · p95 1.7ms** (최대 2.5ms), 대륙·도시 라벨은 전용 오버레이 + 어두운 헤일로로 항공기 점 위에서도 선명
- **라벨 겹침 0건**: 런던/유럽 12,000대 확대에서 콜사인↔콜사인 0 · 콜사인↔공항 배지 0 (라벨 28개 / 공항 배지 25개), 단독 DEMO `ASV901` 선택 시에도 0건
- **선택 카드 분리**: 카드 top 138px / 프리셋 바 bottom 132px → 교차 0px². LIVE 첫 수신 시 `궤적 수집 중 · 갱신 2회부터 표시`, 2차 폴링 후 실제 2점 궤적·프로파일 표시
- **공항 보드**: `LHR` 클릭 → 반경 120km 56대 · 저고도 7대 · 상공 통과 49대 · TOP 8, `실시간 위치 기반 주변 추정치 (실제 스케줄·지연 미연결)` 명시. 행 클릭 → 기체 선택 + 지도 포커스
- **빠른 필터**: `KAL` 127대, `KAL`+`Japan` 75대, `low` 교차, 비상 스쿼크 11대 모두 HUD 카운트 = 캔버스 매칭 수 일치
- **모바일 390×844**: 하단 필터 2줄(고도 4 + 비상/항공사·국가 + 동심원/공역·공항) 모두 화면 안, 초기·`세계 전체` 활성 프리셋 완전 표시, 가로 넘침 0
- **단독 HTML**: 852,202바이트 · SHA256 `e88a886a…` (v2.1.0 재번들, 콘솔 에러 0 · pageerror 0)
- **스크린샷**: `v21_world_12k.png` · `v21_europe_12k.png` · `v21_selected_card.png` · `v21_airport_board.png` · `v21_mobile_12k.png` · `v21_single_demo_korea.png`

### v2.0 전 세계 12,000대 캔버스 + OpenSky 글로벌 중계 (2026-12-28)

검수 스크립트: `work/skykr-v2-qa/qa_v2.py` · 결과 `work/skykr-v2-qa/qa_v2_result.json` · 모의 데이터 `work/skykr-v2-qa/mock_global_12k.json`(QA 전용, 앱 코드에 미포함)

- **결과: 88 / 88 통과 · 0 실패** (데스크톱 1280×720 · 모바일 390×844 · 단독 실행 HTML file:// · Worker 단위테스트 20종)
- **12,000대 초기 렌더**: 설정 저장 클릭 → 첫 캔버스 프레임까지 **170ms**, 스냅샷 적용(정규화+보간 준비) **13.9ms**, 스냅샷 후 첫 프레임 지연 **28.5ms** (로컬 모의 Worker 980KB 응답)
- **프레임 드로우 시간 (12,000대 전부 화면)**: 월드 뷰(dots, 12,000 visible) avg **1.53ms** · p95 2.5ms · max 2.6ms, **60.2fps** / 런던 뷰(silhouette 424대 + 라벨 28개) avg **0.92ms**, **60.1fps** / 뉴욕 300대 · 한반도 558대 · 모바일 월드 11,814대(DPR 2, 캔버스 780×1688) draw 2.0ms
- **세계 전체 클릭**: 월드 뷰 12,000대 중 호버 → 커서 pointer → 클릭 → 카드(`AIC1082 · India · AIC · 33,733ft · 523kt · 120° · 스쿼크 5562`)·나침반·고도 프로파일·픽업 계산기(`DXB 2,126km · 약 132분`) 정상
- **런던/뉴욕/한반도 줌 인**: 회전 실루엣 + 콜사인 라벨 + 내장 벡터 해안선(`#mapLand`/`#mapCoastGlow`) 정상, 각 화면 안 기체 424 / 300 / 558대
- **검색 12,000대**: `KAL` 수 ms~10ms대, 국가 `Japan` 1.6ms, ICAO24 0.9ms (결과 8건 정렬)
- **LIVE 429 자동 백오프**: 429 주입 → 표시 중 12,000대 유지 · 배지 `retry` · `60초 후 자동 재시도` 토스트 · 60초 후 재시도 예약 · 모달 `요청 제한 대기 (429) · 59초 후 재시도` → `stale:true` 응답은 LIVE 유지 + 최근 캐시 표기 → 정상 응답 시 백오프 해제·30초 재예약
- **탭 숨김/복귀**: 숨김 시 폴링 중지(요청 0) → 복귀 시 즉시 1회 재요청 + 30초 재예약
- **모바일 390×844**: 초기·월드·카드·설정 모달 모두 가로 넘침 0, LIVE STATUS `12,000대 · opensky-global`, 모드 버튼 터치 44px↑
- **단독 실행 HTML(file://)**: DEMO 57대 캔버스 실루엣·라벨·클릭 카드·픽업 정상, 콘솔 오류 0 / 오프라인(모든 http 차단) 시 Leaflet 없이 자체 벡터 엔진 + 캔버스 57대 정상
- **Worker 단위 20종**: `/api/global` 익명 압축(7행→3대, 지상 108 제외, null/NaN 제거, geo 고도 우선 36000ft·450kt·스쿼크·국가) · `?ground=1` 포함 · 메모리 캐시 HIT · OAuth2 토큰 발급+Bearer · 401 시 새 토큰 재시도 · cold 429(`Retry-After:77`) · cold 500→502 · 429 stale 캐시(30초 후 200 `stale:true`, `X-Cache: STALE`) · Origin 403 · OPTIONS 204 · 경로 별칭 · 기존 `/api/flights` 유지 · 404
- **실제 OpenSky API 실측 시도**: 이 작업 환경에서는 **직접 연결 타임아웃(12초)**, 포워드 프록시 경유 시 **403**("Requests to opensky-network.org are not sent from this shell") — 실데이터 호출은 대표님 Cloudflare 배포 후 `DEPLOY.md` 4단계로 확인 필요
- **스크린샷**: `work/skykr-v2-qa/global_12k_world.png` · `global_12k_europe.png` · `global_12k_selected.png` · `global_12k_mobile.png` (+ `single_v20_desktop.png`, `single_v20_offline_fallback.png`)
- **개인정보·비밀값 스캔**: 전화번호·이메일·JWT·하드코딩 시크릿 0건

### v1.2 검수 요약 (참고)

검수 스크립트: `work/flight-radar-qa/qa.py` (로컬 `python3 -m http.server` + Playwright Chromium)

- **데스크톱 1280×720**: 다크 레이더·57대 데모(글로벌 23대 실제 이동 확인)·프리셋 10종(한반도 5 + 세계 전체/도쿄/방콕/런던/뉴욕, 각 프리셋 화면 안 기체 수 확인)·세계 전체 뷰 스크린샷·한반도 bounds 해제(호주 시드니 이동·드래그)·날짜변경선 랩 패닝·줌/재센터(세계 전체)·스윕/동심원/공역 토글·고도 필터 4종·검색·실제 마커 클릭·선택 궤적/카드/픽업 계산기(25개 공항 자동 추천·공항·입국수하물·이동시간 변경)·글로벌 기체(ANA101) 최근접 공항 자동 추천·추적 고정 및 사용자 드래그 해제·설정 모달(포커스/문구/250NM 안내/잘못된 URL/비우기/단위/초기화)
- **모바일 390×844**: HUD·프리셋 10종 내부 가로 스크롤 칩 바(페이지 넘침 0)·터치 영역 ≥44px·세계 전체 프리셋 이동·하단 시트 열기/접기/펼치기·픽업 계산기 자동 스크롤로 전체 표시·모달·가로 넘침 0
- **LIVE 모의 응답**: 지도 중심 250NM 연결·80km 미만 이동 미조회·프리셋 도쿄 이동 후 800ms 디바운스 자동 재조회(250NM)·연속 이동 시 중간 좌표 요청 0회·최종 1회만·탭 숨김 중 재조회/폴링 중지·복귀 시 즉시 재개·`null`/`"ground"`/`NaN` 좌표 방어·결측 시 `지상`/`미확인`/`계산 불가`·비상 스쿼크 빨강 펄스·연결 실패 시 DEMO 자동 폴백
- **Worker 단위 검증**: OPTIONS 204 + Origin 에코, 비허용 Origin 403, adsb.fi→adsb.lol 폴백 정규화, OpenSky 예비 정규화, 15초 메모리 캐시 HIT, 글로벌 좌표·250NM 파라미터 허용, 전체 실패 502
- **가시성**: `visibilitychange`로 백그라운드 시 폴링 정지(10초간 요청 0), 복귀 시 즉시 재개·10초 주기 재개
- **PWA/오프라인**: 서비스워커(v1.1.0 → v1.2.0) 활성·캐시 생성, 오프라인 reload 시 내장 벡터 지도로 57대 표시
- **지도 폴백**: 타일 도메인 차단 시 내장 벡터 지도 자동 전환 + 전 세계 대륙·섬 해안선(1:50m)·국가 경계선·세계 전체 뷰 위경도 그리드·대륙/도시 라벨·컴팩트 허브, Leaflet CDN까지 차단해도 자체 벡터 엔진으로 마커 클릭·프리셋·줌·세계 전체 뷰·날짜변경선 랩 드래그·도쿄 프리셋 동작
- **v1.2 세계 지도 검증(단독 HTML·file://)**: `세계 전체` 프리셋에서 북미·남미·유럽·아프리카·아시아·호주 해안선 표시, `런던(LHR)`·`뉴욕(JFK)`·`방콕(BKK)` 프리셋 1:10m 상세 해안선, 한반도 프리셋 기존 1:10m 디테일 유지, 모바일 390px 가로 넘침 0 — 스크린샷 `work/skykr-single-qa/{world,london,newyork}_v12_desktop.png`, `world_v12_mobile.png`
- **보안 스캔**: 전화번호/API 키/토큰 하드코딩 0건
- **콘솔 에러 0건(정상 흐름)**, 가로 넘침(`scrollWidth > innerWidth`) 0건

**최종 실행 결과(2026-12-28 16:21)**: **159 / 159 통과 · 0 실패**
- `work/flight-radar-qa/qa_report.json` — 검사 항목 159개 전체 결과·세부 수치
- `work/flight-radar-qa/qa.py` — 재실행용 스크립트
  ```bash
  LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu:/workspace/.libs/root_local/usr/lib/x86_64-linux-gnu \
  PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
  python3 work/flight-radar-qa/qa.py
  ```
- 스크린샷 5장(모두 지정 해상도 검증 완료)
  - `desktop_1280_radar.png` (1280×720) — 한반도 전체
  - `desktop_1280_world.png` (1280×720) — 세계 전체 뷰 + 글로벌 프리셋
  - `desktop_1280_selected.png` (1280×720) — 항공기 선택·궤적·카드·픽업 계산기
  - `mobile_390_radar.png` (390×844)
  - `mobile_390_card.png` (390×844)
  - 보너스: `fallback_1280.png` — Leaflet CDN까지 차단한 자체 벡터 엔진 화면
  - 이전(한국 버전) 검수 스크립트 백업: `qa_v1_prev.py`

> 참고: 연결 실패(502)나 리소스 차단(오프라인/폴백) 검사에서는 브라우저가 의도적으로 발생시킨 네트워크 리소스 오류만 콘솔에 남으며, **정상 흐름의 콘솔 에러는 0건**입니다.

---

## 8. 라이선스·크레딧

- 코드: 사용자 개인 프로젝트 (2026-12-28 작성)
- 지도 엔진: [Leaflet 1.9.4](https://leafletjs.com/) (BSD-2-Clause)
- 내장 지도 데이터: Natural Earth (Public Domain)
- 지도 타일(연결 시): © OpenStreetMap contributors, © OpenMapTiles, © Stadia Maps, © CARTO
- 항공 데이터: adsb.fi / adsb.lol / OpenSky Network — 비상업 개인용

> **면책**: 참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다.
