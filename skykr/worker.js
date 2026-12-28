/**
 * SKYKR Radar Relay — Cloudflare Worker (무료 티어)
 * ---------------------------------------------------------------------------
 * 역할
 *  - (v1.2 지역 모드) 브라우저의 CORS 제약을 우회해 adsb.fi → adsb.lol → OpenSky Network
 *    순서로 지도 중심 반경 250NM 스냅샷을 중계합니다. (GET /api/flights?lat=..&lon=..&dist=..)
 *  - (v2.0 전 세계 모드) OpenSky Network /states/all 전체 응답을 초경량 튜플 배열로 압축해
 *    중계합니다. (GET /api/global, /global, 또는 /?mode=global) 30초 Edge Cache + 429/5xx 시
 *    최근 캐시(stale) 반환. OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET 이 있으면 OAuth2로 인증합니다.
 *  - 모든 응답을 SKYKR 공통 형식으로 정규화합니다.
 *  - 지역 응답 15초 · 전 세계 응답 30초 캐시 (메모리 + Cloudflare Cache API).
 *  - 지역 모드는 API 키가 필요 없고, 전 세계 모드는 OpenSky 무료 계정(선택)을 연결할 수 있습니다.
 *
 * 데이터 이용
 *  - adsb.fi / adsb.lol / OpenSky Network — 비상업 개인용
 *  - 상업적 이용 전에는 각 데이터 제공자의 최신 약관을 직접 확인하세요.
 *
 * 배포 전 필수 설정
 *  - ALLOWED_ORIGINS 에 실제 GitHub Pages origin(예: https://아이디.github.io)을 넣으세요.
 */

const ALLOWED_ORIGINS = [
  // 로컬 개발/검수
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
  // GitHub Pages (본인 계정 아이디로 교체하거나 추가하세요)
  'https://node-point.github.io',
  'https://YOUR_GITHUB_USERNAME.github.io',
];

const CACHE_TTL_SECONDS = 15;
const UPSTREAM_TIMEOUT_MS = 6500;
/* ---- v2.0 전 세계(OpenSky /states/all) 설정 ---- */
const GLOBAL_CACHE_TTL_SECONDS = 30;          // 성공 응답 Edge Cache 30초
const GLOBAL_STALE_TTL_SECONDS = 600;          // 429/5xx 대비 최근 캐시 보관 10분
const GLOBAL_UPSTREAM_TIMEOUT_MS = 15000;      // 전 세계 응답(수 MB)은 더 오래 기다림
const OPENSKY_GLOBAL_URL = 'https://opensky-network.org/api/states/all';
const OPENSKY_TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
const GLOBAL_DATA_SOURCES = 'OpenSky Network states/all (전 세계)';
const MIN_DIST_NM = 5;
const MAX_DIST_NM = 250;
const MAX_AIRCRAFT = 500;
const USAGE_POLICY = 'non-commercial personal use only';
const DATA_SOURCES = 'adsb.fi / adsb.lol / OpenSky Network';
const SAFETY_NOTICE = '참고용 정보이며 운항·관제·안전 판단에 사용할 수 없습니다';

/* 동일 Worker isolate 안에서의 짧은 메모리 캐시 (Cache API 보조) */
const memoryCache = new Map();
let memoryCacheSweepAt = 0;

/* OpenSky OAuth2 토큰 캐시 (isolate 메모리) — 토큰 수명 30분 */
let openSkyToken = { value: '', expiresAt: 0 };
function CREDITS(n) { return Number.isFinite(n) ? n : null; }

/* ---------------------------------------------------------------------------
 * CORS
 * ------------------------------------------------------------------------- */
function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGINS.includes(origin);
}

function corsHeadersFor(request, preflight = false) {
  const origin = request.headers.get('Origin');
  const headers = new Headers();
  headers.set('Vary', 'Origin');
  if (!origin) {
    headers.set('Access-Control-Allow-Origin', '*');
  } else if (ALLOWED_ORIGINS.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  if (preflight) {
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, Cache-Control');
    headers.set('Access-Control-Max-Age', '86400');
  } else {
    headers.set('Access-Control-Expose-Headers', 'X-Data-Source, X-Cache, X-Cache-TTL, X-Usage-Policy, X-Upstream-Status, X-RateLimit-Remaining');
  }
  return headers;
}

function baseHeaders(request, cacheControl = 'no-store') {
  const headers = corsHeadersFor(request, false);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', cacheControl);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Data-Source', DATA_SOURCES);
  headers.set('X-Usage-Policy', USAGE_POLICY);
  return headers;
}

function jsonResponse(request, payload, status = 200, extraHeaders = {}, cacheControl = 'no-store') {
  const headers = baseHeaders(request, cacheControl);
  for (const [k, v] of Object.entries(extraHeaders || {})) headers.set(k, v);
  return new Response(JSON.stringify(payload), { status, headers });
}

function handleOptions(request) {
  const origin = request.headers.get('Origin');
  if (origin && !isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({
      ok: false,
      error: 'origin_not_allowed',
      message: '이 Origin은 ALLOWED_ORIGINS에 없습니다. worker.js 상단의 ALLOWED_ORIGINS를 확인하세요.',
    }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Vary': 'Origin',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  const headers = corsHeadersFor(request, true);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'no-store');
  return new Response(null, { status: 204, headers });
}

/* ---------------------------------------------------------------------------
 * 정규화 유틸 — null / "ground" / NaN을 안전하게 다룹니다.
 * ------------------------------------------------------------------------- */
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

function cleanCallsign(v) {
  const s = cleanStr(v);
  if (!s) return null;
  return s.replace(/\s+/g, '').toUpperCase().slice(0, 16) || null;
}

function cleanSquawk(v) {
  const s = cleanStr(v);
  if (!s) return null;
  const digits = s.replace(/\D/g, '');
  if (!digits || digits.length > 4) return null;
  return digits.padStart(4, '0');
}

function isEmergency(raw, squawk) {
  if (raw && raw.emergency === true) return true;
  if (squawk && ['7500', '7600', '7700'].includes(squawk)) return true;
  if (raw && typeof raw.emergency === 'string') {
    const e = raw.emergency.trim().toLowerCase();
    if (e && !['none', 'false', '0', 'no'].includes(e)) return true;
  }
  return false;
}

function dedupeAircraft(list) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const ac = list[i];
    let id = ac.id || `anon-${i}`;
    let n = 1;
    while (seen.has(id)) id = `${ac.id || 'anon'}-${++n}`;
    seen.add(id);
    ac.id = id;
    out.push(ac);
    if (out.length >= MAX_AIRCRAFT) break;
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * adsb.fi / adsb.lol 정규화
 * ------------------------------------------------------------------------- */
function normalizeAdsbAircraft(raw, source) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = firstFinite(raw.lat, raw.latitude);
  const lon = firstFinite(raw.lon, raw.longitude);
  if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

  const altBaroRaw = raw.alt_baro;
  const onGround = raw.on_ground === true || raw.onGround === true ||
    (typeof altBaroRaw === 'string' && altBaroRaw.trim().toLowerCase() === 'ground');

  let altFt = null;
  if (onGround) {
    altFt = 0;
  } else {
    altFt = firstFinite(raw.alt_ft, raw.alt_baro, raw.alt_geom, raw.altBaro);
    if (altFt === null) altFt = firstFinite(altBaroRaw);
  }

  const speedKt = firstFinite(raw.speed_kt, raw.gs, raw.tas, raw.ias);
  let heading = firstFinite(raw.heading, raw.track, raw.true_heading, raw.mag_heading);
  if (heading !== null) heading = ((heading % 360) + 360) % 360;
  const verticalFpm = firstFinite(raw.vertical_fpm, raw.baro_rate, raw.geom_rate);

  const hex = (cleanStr(raw.hex || raw.icao24) || '').toLowerCase() || null;
  const callsign = cleanCallsign(raw.callsign || raw.flight);
  const squawk = cleanSquawk(raw.squawk || raw.squawk_code);
  const type = cleanStr(raw.t ?? raw.type ?? raw.icao_type ?? raw.icaoType);
  const desc = cleanStr(raw.desc ?? raw.description ?? raw.type_desc);
  const reg = cleanStr(raw.r ?? raw.reg ?? raw.registration);
  const category = cleanStr(raw.category ?? raw.emitter_category);
  const emergency = isEmergency(raw, squawk);
  const id = hex || callsign || `anon-${lat.toFixed(3)}-${lon.toFixed(3)}`;

  return {
    id,
    hex,
    callsign: callsign || null,
    lat,
    lon,
    alt_ft: altFt,
    speed_kt: speedKt,
    heading,
    vertical_fpm: verticalFpm,
    squawk: squawk || null,
    emergency,
    type: type || null,
    desc: desc || null,
    reg: reg || null,
    category: category || null,
    on_ground: Boolean(onGround),
    source,
  };
}

function normalizeAdsbPayload(data, source) {
  if (!data || typeof data !== 'object') return [];
  const rows = Array.isArray(data.ac) ? data.ac : (Array.isArray(data.aircraft) ? data.aircraft : []);
  const list = [];
  for (const raw of rows) {
    const ac = normalizeAdsbAircraft(raw, source);
    if (ac) list.push(ac);
  }
  return dedupeAircraft(list);
}

/* ---------------------------------------------------------------------------
 * OpenSky 정규화 (예비 소스, type/reg 미제공)
 * states/all 행: [icao24, callsign, origin_country, time_position, last_contact, lon, lat,
 *                 baro_altitude(m), on_ground, velocity(m/s), true_track, vertical_rate(m/s),
 *                 sensors, geo_altitude(m), squawk, spi, position_source, category]
 * ------------------------------------------------------------------------- */
function normalizeOpenSkyPayload(data) {
  if (!data || !Array.isArray(data.states)) return [];
  const list = [];
  for (const s of data.states) {
    if (!Array.isArray(s)) continue;
    const lat = toFinite(s[6]);
    const lon = toFinite(s[5]);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;

    const hex = (cleanStr(s[0]) || '').toLowerCase() || null;
    const callsign = cleanCallsign(s[1]);
    const onGround = s[8] === true;
    const altM = firstFinite(s[13], s[7]);
    const altFt = onGround ? 0 : (altM !== null ? altM * 3.28084 : null);
    const velMs = toFinite(s[9]);
    const speedKt = velMs !== null ? velMs * 1.943844 : null;
    const heading = toFinite(s[10]) !== null ? ((toFinite(s[10]) % 360) + 360) % 360 : null;
    const vRateMs = toFinite(s[11]);
    const verticalFpm = vRateMs !== null ? vRateMs * 196.8504 : null;
    const squawk = cleanSquawk(s[14]);
    const emergency = isEmergency({ emergency: null }, squawk);
    const id = hex || callsign || `anon-${lat.toFixed(3)}-${lon.toFixed(3)}`;

    list.push({
      id,
      hex,
      callsign: callsign || null,
      lat,
      lon,
      alt_ft: altFt,
      speed_kt: speedKt,
      heading,
      vertical_fpm: verticalFpm,
      squawk: squawk || null,
      emergency,
      type: null,
      desc: null,
      reg: null,
      category: cleanStr(s[17]) || null,
      on_ground: onGround,
      source: 'opensky',
    });
  }
  return dedupeAircraft(list);
}

/* ---------------------------------------------------------------------------
 * v2.0 전 세계 OpenSky — OAuth2(선택) + 튜플 압축 + 30초 캐시
 * states/all 행: [icao24, callsign, origin_country, time_position, last_contact, lon, lat,
 *                 baro_altitude(m), on_ground, velocity(m/s), true_track, vertical_rate(m/s),
 *                 sensors, geo_altitude(m), squawk, spi, position_source, category]
 * 압축 튜플: [icao, callsign, lat, lon, alt_ft, gs_kt, track, vr_fpm, squawk, on_ground(0|1), country]
 * ------------------------------------------------------------------------- */
async function getOpenSkyAccessToken(env, forceRefresh = false) {
  const id = env && typeof env.OPENSKY_CLIENT_ID === 'string' ? env.OPENSKY_CLIENT_ID.trim() : '';
  const secret = env && typeof env.OPENSKY_CLIENT_SECRET === 'string' ? env.OPENSKY_CLIENT_SECRET.trim() : '';
  if (!id || !secret) return null; /* 자격증명이 없으면 익명 호출 */
  const now = Date.now();
  if (!forceRefresh && openSkyToken.value && openSkyToken.expiresAt > now + 30000) return openSkyToken.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: id,
      client_secret: secret,
    });
    const res = await fetch(OPENSKY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data.access_token !== 'string' || !data.access_token) return null;
    const ttlSec = Number(data.expires_in) > 0 ? Number(data.expires_in) : 1800;
    openSkyToken = { value: data.access_token, expiresAt: now + ttlSec * 1000 };
    return openSkyToken.value;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOpenSkyGlobal(env) {
  let token = await getOpenSkyAccessToken(env, false);
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GLOBAL_UPSTREAM_TIMEOUT_MS);
    try {
      const headers = {
        'Accept': 'application/json',
        'User-Agent': 'SKYKR-Radar/2.0 (non-commercial personal use; Cloudflare Worker relay)',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(OPENSKY_GLOBAL_URL, { method: 'GET', headers, signal: controller.signal });
      if (res.status === 401 && token && attempt === 0) {
        /* 토큰 만료 — 새 토큰을 받아 한 번만 재시도 */
        openSkyToken = { value: '', expiresAt: 0 };
        token = await getOpenSkyAccessToken(env, true);
        clearTimeout(timer);
        continue;
      }
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        const retryAfter = Number(res.headers.get('X-Rate-Limit-Retry-After-Seconds') || res.headers.get('Retry-After'));
        err.retryAfter = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
        err.remaining = CREDITS(Number(res.headers.get('X-Rate-Limit-Remaining')));
        throw err;
      }
      const data = await res.json();
      const remaining = CREDITS(Number(res.headers.get('X-Rate-Limit-Remaining')));
      return { data, remaining };
    } catch (err) {
      if (attempt === 0 && err && err.status === 401 && token) continue;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  const err = new Error('opensky_auth_failed');
  err.status = 401;
  throw err;
}

function compressOpenSkyStates(data, includeGround) {
  const out = [];
  const rows = data && Array.isArray(data.states) ? data.states : [];
  for (let i = 0; i < rows.length; i++) {
    const s = rows[i];
    if (!Array.isArray(s) || s.length < 7) continue;
    /* lat = s[6], lon = s[5] — null·NaN·범위 밖은 조용히 제외 */
    const lat = toFinite(s[6]);
    const lon = toFinite(s[5]);
    if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    const onGround = s[8] === true;
    if (onGround && !includeGround) continue;
    const hex = (cleanStr(s[0]) || '').toLowerCase();
    if (!hex) continue;
    const callsign = cleanCallsign(s[1]) || '';
    const altM = firstFinite(s[13], s[7]);
    const altFt = onGround ? 0 : (altM !== null ? Math.round(altM * 3.28084) : null);
    const velMs = toFinite(s[9]);
    const gsKt = velMs !== null ? Math.round(velMs * 1.943844) : null;
    const trackRaw = toFinite(s[10]);
    const track = trackRaw !== null ? Math.round(((trackRaw % 360) + 360) % 360 * 10) / 10 : null;
    const vrMs = toFinite(s[11]);
    const vrFpm = vrMs !== null ? Math.round(vrMs * 196.8504) : null;
    const squawk = cleanSquawk(s[14]) || '';
    const country = cleanStr(s[2]) || '';
    out.push([hex, callsign, Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, altFt, gsKt, track, vrFpm, squawk, onGround ? 1 : 0, country]);
  }
  return out;
}

function globalCacheKeys(includeGround) {
  const suffix = includeGround ? 'ground=1' : 'ground=0';
  const base = 'https://skykr-radar-cache.internal/api/global';
  return {
    fresh: `${base}?${suffix}`,
    stale: `${base}?stale=1&${suffix}`,
    memFresh: `global:${suffix}:fresh`,
    memStale: `global:${suffix}:stale`,
  };
}

async function handleGlobal(request, url, ctx, env) {
  const groundParam = url.searchParams.get('ground');
  const includeGround = groundParam === '1' || groundParam === 'true';
  const keys = globalCacheKeys(includeGround);
  const ttl = GLOBAL_CACHE_TTL_SECONDS;
  const okHeaders = (extra = {}) => ({
    'X-Cache-TTL': String(ttl),
    'X-Data-Source': 'opensky-global',
    ...extra,
  });

  /* 1) isolate 메모리 캐시(30초) */
  const memFresh = memoryGet(keys.memFresh);
  if (memFresh) {
    return jsonResponse(request, { ...memFresh, cached: true, stale: false }, 200,
      okHeaders({ 'X-Cache': 'HIT (memory)' }), `public, s-maxage=${ttl}`);
  }

  /* 2) Cloudflare Edge Cache(30초) */
  const cacheApi = getDefaultCache();
  if (cacheApi) {
    try {
      const cached = await cacheApi.match(new Request(keys.fresh, { method: 'GET' }));
      if (cached) {
        const payload = await cached.json();
        memorySet(keys.memFresh, payload, ttl);
        return jsonResponse(request, { ...payload, cached: true, stale: false }, 200,
          okHeaders({ 'X-Cache': 'HIT' }), `public, s-maxage=${ttl}`);
      }
    } catch (e) { /* 캐시 오류는 중계를 막지 않는다 */ }
  }

  /* 3) OpenSky 원본 호출 → 초경량 튜플로 압축 */
  try {
    const upstream = await fetchOpenSkyGlobal(env);
    const data = upstream.data || {};
    const states = compressOpenSkyStates(data, includeGround);
    const upstreamTime = Number(data.time);
    const ts = Number.isFinite(upstreamTime) && upstreamTime > 0 ? upstreamTime * 1000 : Date.now();
    const payload = {
      ok: true,
      source: 'opensky-global',
      ts,
      fetched_at: new Date().toISOString(),
      count: states.length,
      total: Array.isArray(data.states) ? data.states.length : 0,
      cached: false,
      stale: false,
      ground: includeGround,
      rate_remaining: upstream.remaining === undefined ? null : upstream.remaining,
      usage: USAGE_POLICY,
      notice: SAFETY_NOTICE,
      states,
    };
    memorySet(keys.memFresh, payload, ttl);
    memorySet(keys.memStale, payload, GLOBAL_STALE_TTL_SECONDS);
    if (cacheApi) {
      try {
        const puts = [
          cacheApi.put(new Request(keys.fresh, { method: 'GET' }), new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${ttl}` },
          })).catch(() => {}),
          cacheApi.put(new Request(keys.stale, { method: 'GET' }), new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${GLOBAL_STALE_TTL_SECONDS}` },
          })).catch(() => {}),
        ];
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(Promise.all(puts));
        else await Promise.all(puts);
      } catch (e) { /* ignore cache write failures */ }
    }
    const extra = { 'X-Cache': 'MISS' };
    if (upstream.remaining !== null && upstream.remaining !== undefined) extra['X-RateLimit-Remaining'] = String(upstream.remaining);
    return jsonResponse(request, payload, 200, okHeaders(extra), `public, s-maxage=${ttl}`);
  } catch (err) {
    /* 4) 실패(429/5xx/타임아웃) — 최근 캐시를 stale:true로 반환, 없으면 명확한 JSON 오류 */
    const status = err && typeof err.status === 'number' ? err.status : 0;
    const reason = status === 429 ? 'rate_limited'
      : (err && err.name === 'AbortError' ? 'timeout'
      : (status >= 500 ? 'upstream_error' : (status === 401 ? 'auth_failed' : 'upstream_error')));
    let stalePayload = memoryGet(keys.memStale);
    if (!stalePayload && cacheApi) {
      try {
        const hit = await cacheApi.match(new Request(keys.stale, { method: 'GET' }));
        if (hit) stalePayload = await hit.json();
      } catch (e) { /* ignore */ }
    }
    if (stalePayload) {
      return jsonResponse(request, { ...stalePayload, cached: true, stale: true, reason, upstream_status: status || null }, 200,
        okHeaders({ 'X-Cache': 'STALE', 'X-Upstream-Status': String(status || reason) }), `public, s-maxage=${ttl}`);
    }
    const httpStatus = status === 429 ? 429 : 502;
    const retryAfter = err && err.retryAfter ? String(err.retryAfter) : (reason === 'rate_limited' ? '60' : '30');
    return jsonResponse(request, {
      ok: false,
      source: 'opensky-global',
      ts: Date.now(),
      count: 0,
      cached: false,
      stale: false,
      states: [],
      error: reason,
      reason,
      upstream_status: status || null,
      message: reason === 'rate_limited'
        ? 'OpenSky 요청 한도(429)에 걸렸습니다. 잠시 후 다시 시도하세요.'
        : (reason === 'auth_failed' ? 'OpenSky 인증에 실패했습니다. OPENSKY_CLIENT_ID/SECRET을 확인하세요.' : 'OpenSky 전 세계 데이터를 받지 못했습니다. 잠시 후 다시 시도하세요.'),
    }, httpStatus, okHeaders({ 'X-Cache': 'MISS', 'Retry-After': retryAfter }), 'no-store');
  }
}

/* ---------------------------------------------------------------------------
 * Upstream requests — adsb.fi 1차, adsb.lol 2차, OpenSky 예비
 * ------------------------------------------------------------------------- */
function buildOpenSkyBbox(lat, lon, distNm) {
  const latDelta = distNm / 60;
  const cosLat = Math.max(0.18, Math.cos(lat * Math.PI / 180));
  const lonDelta = Math.min(180, distNm / (60 * cosLat));
  const clampLat = (v) => Math.min(90, Math.max(-90, v));
  const clampLon = (v) => Math.min(180, Math.max(-180, v));
  return {
    lamin: clampLat(lat - latDelta),
    lamax: clampLat(lat + latDelta),
    lomin: clampLon(lon - lonDelta),
    lomax: clampLon(lon + lonDelta),
  };
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'SKYKR-Radar/1.0 (non-commercial personal use; Cloudflare Worker relay)',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUpstreamFlights(lat, lon, distNm) {
  const attempts = [];
  const latKey = lat.toFixed(3);
  const lonKey = lon.toFixed(3);

  const sources = [
    {
      name: 'adsb.fi',
      url: `https://opendata.adsb.fi/api/v3/lat/${latKey}/lon/${lonKey}/dist/${distNm}`,
      normalize: (data) => normalizeAdsbPayload(data, 'adsb.fi'),
    },
    {
      name: 'adsb.lol',
      url: `https://api.adsb.lol/v2/point/${latKey}/${lonKey}/${distNm}`,
      normalize: (data) => normalizeAdsbPayload(data, 'adsb.lol'),
    },
    {
      name: 'opensky',
      url: (() => {
        const b = buildOpenSkyBbox(lat, lon, distNm);
        return `https://opensky-network.org/api/states/all?lamin=${b.lamin.toFixed(4)}&lomin=${b.lomin.toFixed(4)}&lamax=${b.lamax.toFixed(4)}&lomax=${b.lomax.toFixed(4)}`;
      })(),
      normalize: normalizeOpenSkyPayload,
    },
  ];

  for (const src of sources) {
    try {
      const data = await fetchJson(src.url);
      const aircraft = src.normalize(data);
      if (aircraft.length > 0) {
        return { source: src.name, aircraft, attempts };
      }
      attempts.push({ source: src.name, ok: true, count: 0 });
    } catch (err) {
      attempts.push({
        source: src.name,
        ok: false,
        error: err && err.name === 'AbortError' ? 'timeout' : (err && err.message ? err.message : 'unknown error'),
      });
    }
  }
  const err = new Error('all_upstream_sources_failed');
  err.attempts = attempts;
  throw err;
}

/* ---------------------------------------------------------------------------
 * Cache helpers
 * ------------------------------------------------------------------------- */
function cacheKeyFor(lat, lon, distNm) {
  const u = new URL('https://skykr-radar-cache.internal/api/flights');
  u.searchParams.set('lat', lat.toFixed(2));
  u.searchParams.set('lon', lon.toFixed(2));
  u.searchParams.set('dist', String(distNm));
  return u.toString();
}

function memoryGet(key) {
  const now = Date.now();
  if (now > memoryCacheSweepAt) {
    memoryCacheSweepAt = now + 30000;
    for (const [k, v] of memoryCache) {
      if (v.expires <= now) memoryCache.delete(k);
    }
  }
  const hit = memoryCache.get(key);
  if (hit && hit.expires > now) return hit.payload;
  if (hit) memoryCache.delete(key);
  return null;
}

function memorySet(key, payload, ttlSeconds = CACHE_TTL_SECONDS) {
  if (memoryCache.size > 180) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { expires: Date.now() + ttlSeconds * 1000, payload });
}

function getDefaultCache() {
  try {
    if (typeof caches !== 'undefined' && caches && caches.default) return caches.default;
  } catch (e) { /* ignore */ }
  return null;
}

/* ---------------------------------------------------------------------------
 * Route handlers
 * ------------------------------------------------------------------------- */
async function handleFlights(request, url, ctx) {
  const latRaw = url.searchParams.get('lat');
  const lonRaw = url.searchParams.get('lon');
  const distRaw = url.searchParams.get('dist');

  const lat = latRaw === null || latRaw === '' ? 36.10 : Number(latRaw);
  const lon = lonRaw === null || lonRaw === '' ? 127.55 : Number(lonRaw);
  const distNum = distRaw === null || distRaw === '' ? 220 : Number(distRaw);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return jsonResponse(request, { ok: false, error: 'invalid_lat', message: 'lat must be within [-90, 90]' }, 400);
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return jsonResponse(request, { ok: false, error: 'invalid_lon', message: 'lon must be within [-180, 180]' }, 400);
  }
  if (!Number.isFinite(distNum) || distNum < MIN_DIST_NM || distNum > MAX_DIST_NM) {
    return jsonResponse(request, {
      ok: false,
      error: 'invalid_dist',
      message: `dist must be within [${MIN_DIST_NM}, ${MAX_DIST_NM}] nautical miles`,
    }, 400);
  }
  const dist = Math.round(distNum);

  const key = cacheKeyFor(lat, lon, dist);
  const memHit = memoryGet(key);
  if (memHit) {
    return jsonResponse(request, memHit, 200, {
      'X-Cache': 'HIT (memory)',
      'X-Cache-TTL': String(CACHE_TTL_SECONDS),
      'X-Data-Source': memHit.source || DATA_SOURCES,
    }, `public, max-age=${CACHE_TTL_SECONDS}`);
  }

  const cacheApi = getDefaultCache();
  const cacheKey = new Request(key, { method: 'GET' });
  if (cacheApi) {
    try {
      const cached = await cacheApi.match(cacheKey);
      if (cached) {
        const payload = await cached.json();
        memorySet(key, payload);
        return jsonResponse(request, payload, 200, {
          'X-Cache': 'HIT',
          'X-Cache-TTL': String(CACHE_TTL_SECONDS),
          'X-Data-Source': payload.source || DATA_SOURCES,
        }, `public, max-age=${CACHE_TTL_SECONDS}`);
      }
    } catch (e) { /* cache errors must not break the relay */ }
  }

  let upstream;
  try {
    upstream = await fetchUpstreamFlights(lat, lon, dist);
  } catch (err) {
    return jsonResponse(request, {
      ok: false,
      error: 'all_upstream_sources_failed',
      message: 'adsb.fi, adsb.lol, OpenSky 모두에서 데이터를 받지 못했습니다. 잠시 후 다시 시도하세요.',
      attempts: Array.isArray(err.attempts) ? err.attempts : [],
    }, 502);
  }

  const payload = {
    ok: true,
    source: upstream.source,
    sources_tried: upstream.attempts.map((a) => a.source).concat([upstream.source]),
    fetched_at: new Date().toISOString(),
    cache_ttl: CACHE_TTL_SECONDS,
    center: { lat, lon },
    dist_nm: dist,
    count: upstream.aircraft.length,
    usage: USAGE_POLICY,
    notice: SAFETY_NOTICE,
    aircraft: upstream.aircraft,
  };

  memorySet(key, payload);

  if (cacheApi) {
    try {
      const cacheResp = new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
        },
      });
      const putPromise = cacheApi.put(cacheKey, cacheResp).catch(() => {});
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
      else await putPromise;
    } catch (e) { /* ignore cache write failures */ }
  }

  return jsonResponse(request, payload, 200, {
    'X-Cache': 'MISS',
    'X-Cache-TTL': String(CACHE_TTL_SECONDS),
    'X-Data-Source': upstream.source,
  }, `public, max-age=${CACHE_TTL_SECONDS}`);
}

function handleHealth(request) {
  return jsonResponse(request, {
    ok: true,
    service: 'SKYKR radar relay',
    version: '2.0.0',
    cache_ttl_seconds: CACHE_TTL_SECONDS,
    global_cache_ttl_seconds: GLOBAL_CACHE_TTL_SECONDS,
    sources: ['adsb.fi', 'adsb.lol', 'OpenSky Network (fallback)', 'OpenSky Network states/all (global)'],
    endpoint: '/api/flights?lat=36.10&lon=127.55&dist=220',
    global_endpoint: '/api/global (또는 /global, /?mode=global, ?ground=1 옵션)',
    limits: { min_dist_nm: MIN_DIST_NM, max_dist_nm: MAX_DIST_NM, max_aircraft: MAX_AIRCRAFT },
    usage: USAGE_POLICY,
    notice: SAFETY_NOTICE,
    allowed_origins_configured: ALLOWED_ORIGINS.length,
  }, 200, {}, 'no-store');
}

export default {
  async fetch(request, env, ctx) {
    const method = request.method ? request.method.toUpperCase() : 'GET';
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (method === 'OPTIONS') return handleOptions(request);
    if (method !== 'GET' && method !== 'HEAD') {
      return jsonResponse(request, { ok: false, error: 'method_not_allowed', message: 'GET 또는 OPTIONS만 지원합니다.' }, 405, { 'Allow': 'GET, OPTIONS' });
    }

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse(request, {
        ok: false,
        error: 'origin_not_allowed',
        message: '허용되지 않은 Origin입니다. worker.js 상단의 ALLOWED_ORIGINS를 확인하세요.',
      }, 403);
    }

    const wantsGlobal = url.pathname === '/api/global' || url.pathname === '/global' ||
      ((url.pathname === '/' || url.pathname === '/api/flights' || url.pathname === '/flights') && url.searchParams.get('mode') === 'global');
    if (wantsGlobal) {
      return handleGlobal(request, url, ctx, env);
    }
    if (url.pathname === '/' || url.pathname === '/health') {
      return handleHealth(request);
    }
    if (url.pathname === '/api/flights' || url.pathname === '/flights') {
      return handleFlights(request, url, ctx);
    }
    return jsonResponse(request, { ok: false, error: 'not_found', message: '사용 가능한 경로: /health, /api/flights, /api/global' }, 404);
  },
};
