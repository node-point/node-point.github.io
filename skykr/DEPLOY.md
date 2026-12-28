# SKYKR v2.0 — 0원 Cloudflare Workers 배포 + OpenSky 전 세계 중계 가이드

> **목표**: 5분 안에 `flight-radar-kr/worker.js`를 Cloudflare Workers(무료 플랜)에 올리고,
> SKYKR 앱 설정에 그 주소를 넣어 **전 세계 OpenSky 실시간(10,000대+)** 모드를 켭니다.
> **비용**: 0원(무료 플랜 기준). 유료 결제 화면은 나오지 않아야 하며, 카드 등록을 요구하면 진행하지 말고 멈춰 주세요.
> **주의**: 이 문서는 로컬에서 작성·검수한 가이드입니다. 이 환경에서는 실제 Cloudflare 배포와 OpenSky 실호출이 차단되어
> **최초 배포 실측은 대표님 계정에서 1회 직접 확인**이 필요합니다("6. 무료 한도"의 CPU 시간 항목 참고).

---

## 0. 준비물

| 항목 | 필수 | 비고 |
|---|---|---|
| Cloudflare 무료 계정 | 필수 | workers.dev 주소를 무료로 받습니다 |
| OpenSky Network 무료 계정 | 선택(강력 권장) | API client를 만들면 익명 대비 하루 크레딧이 10배(4,000)입니다 |
| SKYKR 앱(웹/PWA) | 필수 | 이 `flight-radar-kr/` 폴더 그대로 사용 |

- OpenSky 계정이 없어도 동작합니다(익명 호출). 다만 익명은 **IP당 하루 400크레딧 = 전 세계 조회 100회**뿐이라 금방 429가 납니다.
- API 키·비밀번호는 **worker.js 코드에 적지 말고**, Cloudflare 대시보드의 **Variables and Secrets**(환경변수/비밀값)에만 넣습니다.

---

## 1. Cloudflare Workers 프로젝트 만들기 (약 2분)

1. <https://dash.cloudflare.com> 로그인 → 왼쪽 **Workers & Pages**(또는 Compute → Workers & Pages) → **Create**.
2. **Create Worker** 선택 → 이름을 `skykr-radar` 로 입력 → **Deploy**.
   - (대시보드 문구는 조금씩 바뀔 수 있습니다. "Hello World" 예제 Worker를 만든 뒤 편집하는 흐름은 같습니다.)
3. **Edit code**(편집) 버튼을 눌러 편집기를 엽니다.
4. 편집기의 기존 코드를 **전부 지우고**, 이 폴더의 `worker.js` 파일 내용 전체를 붙여넣습니다.
5. 오른쪽 위 **Deploy** 를 누릅니다.

배포가 끝나면 `https://skykr-radar.<내-계정>.workers.dev` 주소가 생깁니다. 주소를 메모해 두세요.

---

## 2. 허용 Origin 확인 (약 30초)

`worker.js` 맨 위의 `ALLOWED_ORIGINS` 배열을 봅니다.

```js
const ALLOWED_ORIGINS = [
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
  'https://node-point.github.io',
  'https://YOUR_GITHUB_USERNAME.github.io',
];
```

- 앱을 **GitHub Pages**(예: `https://node-point.github.io/skykr/`)에서 열면 `https://node-point.github.io` 는 이미 들어 있습니다.
- 다른 도메인에서 열면 그 **출처(origin, 경로 제외)** 를 한 줄 추가하고 다시 **Deploy** 하세요.
- 로컬 PC에서 테스트할 때는 `http://localhost:8080` 이 이미 들어 있습니다.
- 목록에 없는 Origin에서 요청하면 Worker가 `403 origin_not_allowed` 를 돌려줍니다.

---

## 3. (선택, 권장) OpenSky 무료 계정 OAuth2 연결 (약 2분)

OpenSky는 2026년 3월 18일부터 **OAuth2 client credentials 방식만** 받습니다. 아이디/비밀번호 로그인은 더 이상 동작하지 않습니다.

1. <https://opensky-network.org> 에서 무료 계정을 만듭니다.
2. 로그인 → **Account** 페이지 → **API client** 를 새로 만듭니다.
3. 발급된 `client_id` 와 `client_secret` 을 복사합니다. (이 값은 비밀번호와 같습니다. 누구에게도 보여주지 마세요.)
4. Cloudflare Workers 대시보드 → 해당 Worker → **Settings → Variables and Secrets → Add**.
   - 이름: `OPENSKY_CLIENT_ID` · 값: 발급받은 client_id (타입: Text 또는 Secret)
   - 이름: `OPENSKY_CLIENT_SECRET` · 값: 발급받은 client_secret (**반드시 Secret 타입**)
5. **Deploy**(또는 Save)를 눌러 반영합니다.

동작 방식:

- 두 변수가 **둘 다** 있으면 Worker가 `https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token` 에서 `grant_type=client_credentials` 로 토큰을 받아 `Authorization: Bearer <토큰>` 로 `/states/all` 을 호출합니다.
- 토큰은 약 30분 유효하며, Worker가 메모리에 캐시하고 만료 전에 다시 발급합니다. 만료로 `401`이 오면 새 토큰으로 **한 번만** 재시도합니다.
- 변수가 없으면 **익명 호출**로 동작합니다(하루 400크레딧).
- `client_secret` 은 절대 `worker.js` 나 앱 코드, 메신저에 남기지 마세요.

---

## 4. 배포 확인 (약 30초)

브라우저 주소창에 아래를 차례로 엽니다.

1. `https://skykr-radar.<내-계정>.workers.dev/health`
   - `{"ok":true,"service":"SKYKR radar relay","version":"2.0.0", ...,"global_endpoint":"/api/global ..."}` 가 보이면 정상입니다.
2. `https://skykr-radar.<내-계정>.workers.dev/api/global`
   - `{"ok":true,"source":"opensky-global","ts":..., "count":10000 안팎, "cached":false, "stale":false, "states":[[...], ...]}`
   - 첫 호출은 `cached:false`, **30초 안에 다시 열면** `cached:true`(Edge Cache HIT)가 됩니다. 응답 헤더 `X-Cache` 로도 확인할 수 있습니다.
   - `?ground=1` 을 붙이면 지상(on_ground) 기체도 포함됩니다(기본은 지상 제외).
3. 실패 시 응답:
   - `429` + `{"ok":false,"reason":"rate_limited"}` → OpenSky 크레딧 소진. `Retry-After` 헤더가 힌트를 줍니다.
   - 최근 10분 안에 성공한 캐시가 있으면 `429/5xx` 대신 **200 + `"stale":true`** 로 그 캐시를 돌려줍니다.
   - `502` + `reason:"upstream_error" / "timeout"` → OpenSky 장애·타임아웃.
   - `403 origin_not_allowed` → 2번의 `ALLOWED_ORIGINS` 확인.

기존 지역 엔드포인트(`/api/flights?lat=36.10&lon=127.55&dist=220`)는 v1.2와 똑같이 동작합니다.

---

## 5. SKYKR 앱과 연결 (약 30초)

1. SKYKR 앱을 엽니다(웹 주소 또는 단독 실행 HTML).
2. 오른쪽 위 **⚙ 설정** → **실시간 데이터 Worker URL** 에 `https://skykr-radar.<내-계정>.workers.dev` 입력.
3. **실시간 모드** 에서 **전 세계**(기본값)를 선택합니다. 지역만 볼 때는 **지역 250NM** 을 선택합니다.
4. **저장 및 적용**.
   - 상단 배지가 녹색 `LIVE` 로 바뀌고, 세계 전체 프리셋에서 **10,000대 이상**이 캔버스에 그려집니다.
   - 설정 모달의 **LIVE STATUS** 에서 소스(`OpenSky 전 세계 (opensky-global)`), 캐시 HIT/MISS, 항공기 수, **다음 갱신 카운트다운**을 볼 수 있습니다.
   - 30초마다 자동 갱신하고, 탭이 숨겨지면 멈추며, 돌아오면 즉시 다시 받습니다.
   - OpenSky가 `429`를 주면 **화면에 있던 기체를 그대로 둔 채** 배지가 노란색으로 바뀌고 60초 → 120초 자동 백오프로 재시도합니다(우측 상단 배지에 마우스를 올리면 남은 시간이 보입니다).
5. v1.2 이전 Worker를 그대로 쓰는 경우: `/api/global` 이 404를 주면 앱이 **자동으로 지역 250NM 모드로 전환**하고 그렇게 알려 줍니다. 전 세계 모드를 쓰려면 이 v2.0 `worker.js` 로 다시 Deploy 하세요.

---

## 6. 무료 한도 · 약관 (꼭 읽어 주세요)

### Cloudflare Workers 무료 플랜
- 요청 수: 무료 플랜은 하루 **100,000 요청** 기준으로 알려져 있습니다(정책은 바뀔 수 있으니 대시보드의 최신 안내 확인).
  - 전 세계 모드는 Worker 캐시 덕분에 앱이 30초마다 갱신해도 **Worker 요청은 하루 약 2,880회**로 충분합니다.
- **CPU 시간**: 무료 플랜은 요청당 CPU 시간이 짧습니다(10ms 수준). 전 세계 `/states/all` 응답(수 MB)을 JSON 파싱해 12,000대 튜플로 압축하는 첫 호출(캐시 MISS)은 이 한도를 넘길 수 있습니다.
  - **이 환경에서는 Cloudflare 실배포가 금지되어 있어 무료 플랜에서 통과하는지 실측하지 못했습니다.**
  - 배포 후 `/api/global` 이 계속 `1102`(CPU 시간 초과) 오류를 내면 선택지는 셋입니다:
    1. Workers 유료 플랜(월 $5, 유료 CPU 한도 대폭 상향)으로 올린다.
    2. 앱 설정의 갱신 주기를 **60초 또는 120초**로 두어 캐시 MISS 호출 수를 줄인다.
    3. 지역 250NM 모드(adsb.fi/adsb.lol)를 사용한다 — 응답이 작아 무료 플랜에서도 가볍습니다.
- 자세한 한도는 Cloudflare 공식 문서의 "Workers pricing / limits" 최신판을 확인하세요.

### OpenSky Network API Credits (2026-12 공개 문서 기준)
- `/states/all` 은 응답에 포함되는 영역(bbox) 면적에 따라 크레딧이 듭니다. **전 세계(bbox 없음)는 호출 1회 = 4크레딧**.
- 하루 한도(앱별이 아닌 계정·IP 기준): 익명 **400**, 무료 Standard 계정 **4,000**, 활발한 피더 **8,000** 크레딧.
  - 전 세계 30초 캐시로 하루 종일 켜 두면 이론상 약 2,880회 × 4 = 11,500크레딧 → Standard 계정도 몇 시간 만에 소진될 수 있습니다.
  - **갱신 30초는 잠깐 볼 때, 오래 켜 둘 때는 60/120초**가 안전합니다.
  - 한도가 떨어지면 OpenSky가 `429`와 `X-Rate-Limit-Retry-After-Seconds` 를 돌려주고, 앱은 자동 백오프로 기다립니다.
- 토큰은 30분 만료이며 Worker가 자동으로 갱신합니다.
- **약관**: OpenSky 데이터는 **비상업 개인용** 조건입니다. 광고·구독·판매 등 수익화·상업적 서비스에 쓰려면 OpenSky 약관과 라이선스를 직접 확인하고 별도 허가를 받아야 합니다.
- 안전 안내: 이 앱의 정보는 참고용이며 **운항·관제·안전 판단에 사용할 수 없습니다**.

---

## 7. 로컬에서 먼저 확인하기 (선택)

배포 전에 PC에서 그대로 열어 볼 수 있습니다.

```bash
cd flight-radar-kr
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/index.html
```

- Worker 없이 열면 `DEMO` 배지와 함께 57대 시뮬레이션이 캔버스에 그려집니다(정직 표기).
- 이 저장소의 `work/skykr-v2-qa/mock_global_12k.json` 은 **검수용 모의 데이터**(12,000대, OpenSky-format 튜플)입니다. 앱 코드에는 들어 있지 않으며, 실제 데이터처럼 쓰지 않습니다.
- Cloudflare Worker를 로컬에서 돌려 보려면(선택) Node.js + Wrangler가 필요합니다: `npx wrangler dev worker.js` (이 작업 환경에는 Node가 없어 실행하지 않았습니다).

---

## 8. 문제 해결 빠른 표

| 증상 | 원인 | 해결 |
|---|---|---|
| `403 origin_not_allowed` | 앱을 연 도메인이 `ALLOWED_ORIGINS` 에 없음 | 목록에 origin 추가 후 재배포 |
| 앱이 연결하자마자 `DEMO` 로 돌아감 | Worker URL 오타 · http URL · 네트워크 차단 | `https://` workers.dev 주소 확인, `/health` 열어 보기 |
| `429 rate_limited` | OpenSky 크레딧 소진(익명 400/일, Standard 4,000/일) | OpenSky 계정 OAuth2 연결, 갱신 주기 60/120초로 늘림 |
| `stale: true` 응답 | 429·5xx 중 최근 10분 캐시를 대신 반환 | 잠시 후 자동 회복. 앱은 계속 표시 |
| `502 upstream_error` | OpenSky 장애·타임아웃(15초) | 잠시 후 재시도 |
| `/api/global` 이 404 | 구버전 worker.js 배포 | v2.0 `worker.js`로 다시 Deploy |
| 응답은 오는데 앱이 `지역 250NM` 으로 바뀜 | 구버전 Worker의 404 → 앱이 자동 전환 | v2.0 Worker 재배포 후 모드를 "전 세계"로 저장 |
| Worker가 `1102` 오류 | 무료 플랜 CPU 시간 초과 가능성 | 위 "CPU 시간" 항목 참고 |

---

*개인정보·비밀값 안내: 전화번호·이메일·토큰은 앱과 Worker 코드에 하드코딩되어 있지 않습니다. `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` 은 Cloudflare 대시보드의 Secret에만 저장하세요.*
