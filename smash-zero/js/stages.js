// ============================================================
// SMASH ZERO v2 — 5스테이지 정의 & 절차적 빌더
// 1 산업 창고 (실내) · 2 오피스 사무실 (실내) · 3 갤러리 쇼룸 (실내)
// 4 야외 건설·부두 야드 (야외) · 5 도심 야외 상가 거리 (야외)
// 모든 정적 메쉬는 재질별로 병합(mergeStatics), 신규 외부 에셋 0 (전부 기존 CC0 + 절차적 캔버스)
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { TexLib } from './textures.js';
import { mergeStatics } from './scene.js';

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------
function regMat(res, m) { res.materials.add(m); return m; }
function matStd(res, color, o = {}) { return regMat(res, new THREE.MeshStandardMaterial({ color, ...o })); }
function matPbr(res, texSet, rx, ry, o = {}) {
  const { tint = 0xffffff, normalStrength = 1, roughness = 1, metalness = 1, envMapIntensity = 1, opacity, transparent } = o;
  const L = res.texLib;
  const m = new THREE.MeshStandardMaterial({
    map: L.repeat(texSet.map, rx, ry),
    normalMap: L.repeat(texSet.normal, rx, ry), normalScale: new THREE.Vector2(normalStrength, normalStrength),
    roughnessMap: L.repeat(texSet.arm, rx, ry), metalnessMap: L.repeat(texSet.arm, rx, ry), aoMap: L.repeat(texSet.arm, rx, ry),
    roughness, metalness, color: tint, envMapIntensity,
    ...(transparent ? { transparent: true, opacity } : {}),
  });
  return regMat(res, m);
}
function matTex(res, map, o = {}) {
  const { tint = 0xffffff, roughness = 0.85, metalness = 0.05, envMapIntensity = 0.5, emissive, emissiveMap, emissiveIntensity = 0, transparent, opacity, side } = o;
  const m = new THREE.MeshStandardMaterial({
    map, roughness, metalness, color: tint, envMapIntensity,
    ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
    ...(emissiveMap ? { emissiveMap, emissive: 0xffffff, emissiveIntensity: emissiveIntensity || 1 } : {}),
    ...(transparent ? { transparent: true, opacity } : {}),
    ...(side ? { side } : {}),
  });
  return regMat(res, m);
}

function box(g, mat, w, h, d, x, y, z, o = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  if (o.noMerge) m.userData.noMerge = true;
  g.add(m);
  return m;
}
function cyl(g, mat, rt, rb, h, seg, x, y, z, o = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
  if (o.noMerge) m.userData.noMerge = true;
  g.add(m);
  return m;
}
function plane(g, mat, w, h, x, y, z, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = false; m.receiveShadow = o.receive !== false;
  if (o.noMerge) m.userData.noMerge = true;
  g.add(m);
  return m;
}

/** 건물/벽 콜라이더 + 플레이어 장애물 추가 (mat: 표면 재질 — 피광음·구멍 데칼용) */
function addBlock(res, hx, hy, hz, x, y, z, playerObstacle = false, mat = 'concrete') {
  res.colliders.push({ hx, hy, hz, x, y, z, mat });
  if (playerObstacle) {
    res.obstacles.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, top: y + hy, bottom: y - hy });
  }
}
function addTable(res, x, z, w, d, h, mat = 'wood') {
  res.colliders.push({ hx: w / 2, hy: h / 2, hz: d / 2, x, y: h / 2, z, mat });
  res.obstacles.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: h, bottom: 0 });
  res.tables.push({ x, z, w, d, h });
}
/**
 * v2.1: 정적 소품 — 실제 콜라이더 + 재질별 반응(사운드·구멍 데칼·히트마커·흔들림).
 * hp > 0 이면 파괴 가능(visual 숨김 + 파편 낙하 + 점수/파괴율 반영).
 */
function addProp(res, mat, x, y, z, hx, hy, hz, extra = {}) {
  const def = { mat, x, y, z, hx, hy, hz, ry: extra.ry || 0, ...extra };
  if (extra.obstacle) {
    const ob = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, top: y + hy, bottom: y - hy };
    res.obstacles.push(ob); def._obstacle = ob;
  }
  res.props.push(def);
  return def;
}
/** 시각 그룹/메시를 병합 정적에서 제외해 흔들림·파괴 숨김을 가능케 함 */
function markVisual(obj) {
  obj.traverse((o) => { if (o.isMesh) o.userData.noMerge = true; });
  return obj;
}
/**
 * v2.1: 파괴 가능 소품의 시각 그룹 내부 메싱를 재질별로 하나씩 합쳐 draw call 절감
 * (그룹 자체는 남겨 두어 흔들림·숨김 가능). 결과 메싱는 전역 병합에서 제외(noMerge).
 */
function bakePropVisual(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const rm = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material && o.material.transparent && o.material.opacity < 0.99) return; // 투명 유리병은 별도 유지
    if (!o.geometry || !o.geometry.attributes.position) return;
    const key = o.material.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    let a = byMat.get(key);
    if (!a) { a = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] }; byMat.set(key, a); }
    const cg = o.geometry.clone();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    cg.applyMatrix4(m);
    for (const k of Object.keys(cg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) cg.deleteAttribute(k);
    if (!cg.attributes.uv) cg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cg.attributes.position.count * 2), 2));
    const ng = cg.index ? cg.toNonIndexed() : cg;
    if (ng !== cg) cg.dispose();
    a.geos.push(ng); rm.push(o);
  });
  for (const o of rm) { if (o.parent) o.parent.remove(o); }
  for (const a of byMat.values()) {
    let merged = null;
    try { merged = a.geos.length === 1 ? a.geos[0] : BufferGeometryUtils.mergeGeometries(a.geos, false); } catch (e) { merged = null; }
    if (!merged) { a.geos.forEach((g) => g.dispose()); continue; }
    if (a.geos.length > 1) a.geos.forEach((x) => x.dispose());
    const mm = new THREE.Mesh(merged, a.mat);
    mm.castShadow = a.cast; mm.receiveShadow = a.receive;
    group.add(mm);
  }
  return markVisual(group);
}

// 광원 풀 고정: 실내 3구역 + spot, 야외 구역 3
function baseEnv(over = {}) {
  return {
    bg: 0x05070a, fog: { color: 0x0d1117, density: 0.0085 },
    hemi: { sky: 0xc6d8f2, ground: 0x50473c, intensity: 0.55 },
    key: { color: 0xfff0da, intensity: 1.5, pos: [6.5, 11.5, 7.5], target: [-0.5, 0, -2.2], shadowBounds: 15, shadowFar: 60, isSun: false },
    // v2.2: 키 라이트 반대편 차가운 림/백 필 라이트 (고정 1개)
    rim: { color: 0x9fc4ff, intensity: 0.62, pos: [-7, 7, -8], target: [0, 1.2, 0] },
    zones: [
      { pos: [-5.5, 5.2, -0.9], color: 0xffe3bb, intensity: 30, distance: 24 },
      { pos: [5.5, 5.2, -0.9], color: 0xffe3bb, intensity: 30, distance: 24 },
      { pos: [0, 5.2, 0.2], color: 0xffe3bb, intensity: 30, distance: 24 },
    ],
    spot: { color: 0xffedd6, intensity: 0, pos: [0.2, 5.6, -0.2], target: [0.2, 0, -0.4], angle: 0.72, penumbra: 0.65, distance: 20 },
    envInt: 0.42, exposure: 0.98,
    dim: { keyMul: 0.22, hemiMul: 0.26, envMul: 0.16, exposureMul: 0.86 },
    ...over,
  };
}

function skyMat(top, mid, bot, sunDir, sunColor, stars = 0) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) }, uMid: { value: new THREE.Color(mid) }, uBot: { value: new THREE.Color(bot) },
      uSunDir: { value: new THREE.Vector3(...sunDir).normalize() }, uSunColor: { value: new THREE.Color(sunColor) },
      uStars: { value: stars },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uBot, uSunColor; uniform vec3 uSunDir; uniform float uStars;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 col = mix(uBot, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.22, 0.85, h));
        float sd = max(0.0, dot(d, normalize(uSunDir)));
        col += uSunColor * pow(sd, 32.0) * 0.85 + uSunColor * pow(sd, 4.0) * 0.35;
        if (uStars > 0.0 && d.y > 0.08) {
          vec3 q = floor(d * 220.0);
          float st = hash(q);
          col += vec3(0.85, 0.9, 1.0) * step(0.9975, st) * uStars * smoothstep(0.08, 0.4, d.y);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
function addSky(res, mat, radius = 110) {
  const g = new THREE.SphereGeometry(radius, 24, 16);
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.renderOrder = -10; m.userData.noMerge = true;
  res.group.add(m);
  res.materials.add(mat);
  return m;
}

// ============================================================
// 1. 산업 창고 (실내) — 기존 창고 업그레이드 + 천장 형광등 파괴 + 선반·가스통
// ============================================================
function buildWarehouse(res) {
  const { group: g, assets } = res;
  const T = assets.textures, L = res.texLib;
  const hw = 10, hd = 9, H = 6.2, W = hw * 2, D = hd * 2;

  // floor / ceiling / walls
  const floorMat = matPbr(res, T.floor, W / 2.6, D / 2.6, { tint: 0xaaa69e, normalStrength: 1.1, envMapIntensity: 0.72 });
  box(g, floorMat, W, 0.2, D, 0, -0.1, 0, { cast: false });
  const ceilMat = matPbr(res, T.wall, W / 3.2, D / 3.2, { tint: 0x555c66, envMapIntensity: 0.6 });
  box(g, ceilMat, W, 0.2, D, 0, H + 0.1, 0, { cast: false });
  const wallMatX = matPbr(res, T.wall, D / 3.2, H / 3.2, { tint: 0xaaa49b, normalStrength: 1.25, envMapIntensity: 0.72 });
  const wallMatZ = matPbr(res, T.wall, W / 3.2, H / 3.2, { tint: 0xaaa49b, normalStrength: 1.25, envMapIntensity: 0.72 });
  box(g, wallMatX, 0.3, H, D, -hw - 0.15, H / 2, 0, { cast: false });
  box(g, wallMatX, 0.3, H, D, hw + 0.15, H / 2, 0, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, hd + 0.15, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, -hd - 0.15, { cast: false });

  // physics shell
  addBlock(res, hw + 1, 0.25, hd + 1, 0, -0.25, 0);
  addBlock(res, hw + 1, 0.25, hd + 1, 0, H + 0.25, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, -hw - 0.3, H / 2, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, hw + 0.3, H / 2, 0);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, -hd - 0.3);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, hd + 0.3);

  // steel beams
  const steelMat = matPbr(res, T.metal, 2, 0.6, { tint: 0x4b525c, normalStrength: 0.9, envMapIntensity: 0.85 });
  for (const z of [-6.4, -2.2, 2.0, 6.2]) {
    box(g, steelMat, W, 0.3, 0.16, 0, H - 0.22, z, { cast: false });
    addProp(res, 'metal', 0, H - 0.22, z, W / 2, 0.15, 0.08, { label: '천장 철골 빔' });
  }
  for (const x of [-5.2, 5.2]) {
    box(g, steelMat, 0.16, 0.22, D, x, H - 0.32, 0, { cast: false });
    addProp(res, 'metal', x, H - 0.32, 0, 0.08, 0.11, D / 2, { label: '천장 철골 빔' });
  }

  // roller shutter (back wall) — v2.1: 파괴 가능 소품(visual 분리)
  const shutterMat = matTex(res, L.shutterMap(), { roughness: 0.4, metalness: 0.72, envMapIntensity: 1.05, tint: 0xc4d0dc });
  shutterMat.bumpMap = L.shutterBump(); shutterMat.bumpScale = 0.035;
  const shutterV = new THREE.Group(); g.add(shutterV);
  box(shutterV, shutterMat, 1.9, 3.8, 0.09, 0, 1.9, -hd + 0.06, { cast: false });
  box(shutterV, shutterMat, 2.15, 0.26, 0.24, 0, 3.96, -hd + 0.12, { cast: false });
  bakePropVisual(shutterV);
  addProp(res, 'metal', 0, 1.9, -hd + 0.06, 0.96, 1.9, 0.07, {
    hp: 85, points: 260, visual: shutterV, breakMat: shutterMat,
    debris: { w: 1.9, h: 3.8, d: 0.09, count: 12, flat: true, matType: 'metal' }, label: '롤러 셔터',
  });
  const frameMat = matStd(res, 0x1c1f24, { metalness: 0.8, roughness: 0.42, envMapIntensity: 0.9 });
  for (const s of [-1, 1]) box(g, frameMat, 0.14, 4.0, 0.16, s * 1.0, 2.0, -hd + 0.08, { cast: false });
  box(g, frameMat, 2.3, 0.2, 0.18, 0, 4.12, -hd + 0.08, { cast: false });

  // hazard floor border + wall bands + zone markings (재질 공유로 draw call 절감)
  const hazardMat = matTex(res, L.hazard(), { roughness: 0.82, metalness: 0.05, envMapIntensity: 0.45 });
  hazardMat.map.repeat.set(6, 1);
  hazardMat.polygonOffset = true; hazardMat.polygonOffsetFactor = -1; hazardMat.polygonOffsetUnits = -1;
  const strip = (w, d, x, z) => plane(g, hazardMat, w, d, x, 0.008, z, { rx: -Math.PI / 2 });
  const zx0 = -3.4, zx1 = 3.2, zz0 = -2.2, zz1 = 1.4, hwS = 0.15;
  strip(zx1 - zx0 + hwS, hwS, (zx0 + zx1) / 2, zz1 + hwS / 2);
  strip(zx1 - zx0 + hwS, hwS, (zx0 + zx1) / 2, zz0 - hwS / 2);
  strip(hwS, zz1 - zz0 + hwS * 2, zx0 - hwS / 2, (zz0 + zz1) / 2);
  strip(hwS, zz1 - zz0 + hwS * 2, zx1 + hwS / 2, (zz0 + zz1) / 2);
  strip(2.4, 0.12, 0, -hd + 0.62);
  box(g, hazardMat, 8.6, 0.2, 0.025, -5.6, 0.14, -hd + 0.02, { cast: false });
  box(g, hazardMat, 8.6, 0.2, 0.025, 5.6, 0.14, -hd + 0.02, { cast: false });
  for (const sx of [-1, 1]) box(g, hazardMat, 0.025, 0.2, D - 1.2, sx * (hw - 0.02), 0.14, 0, { cast: false });

  const zoneMats = {};
  const zoneMat = (letter) => {
    if (zoneMats[letter]) return zoneMats[letter];
    const m = matTex(res, L.zone(letter), { roughness: 0.9, metalness: 0, envMapIntensity: 0.2, transparent: true, opacity: 1 });
    m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
    zoneMats[letter] = m;
    return m;
  };
  plane(g, zoneMat('A'), 1.5, 1.5, -hw + 0.01, 2.7, -1.4, { ry: Math.PI / 2 });
  plane(g, zoneMat('B'), 1.5, 1.5, hw - 0.01, 2.7, -1.4, { ry: -Math.PI / 2 });
  plane(g, zoneMat('C'), 1.4, 1.4, -3.3, 2.9, -hd + 0.02);
  plane(g, zoneMat('C'), 1.4, 1.4, 3.3, 2.9, -hd + 0.02);

  // ceiling lamp housings (static) + light fixtures (destructible tubes)
  const lampFrameMat = matStd(res, 0x262a30, { metalness: 0.7, roughness: 0.5, envMapIntensity: 0.8 });
  const rodMat = matStd(res, 0x1e2228, { metalness: 0.8, roughness: 0.45, envMapIntensity: 0.8 });
  const lampPositions = [[-5.5, -4.4], [0, -4.4], [5.5, -4.4], [-5.5, 2.6], [0, 2.6], [5.5, 2.6]];
  const zoneByLamp = { '-5.5,-4.4': 0, '-5.5,2.6': 0, '5.5,-4.4': 1, '5.5,2.6': 1, '0,-4.4': 2, '0,2.6': 2 };
  for (const [x, z] of lampPositions) {
    box(g, lampFrameMat, 2.3, 0.08, 0.5, x, H - 0.52, z, { cast: false });
    for (const sx of [-0.72, 0.72]) {
      cyl(g, rodMat, 0.017, 0.017, 0.5, 8, x + sx, H - 0.23, z, { cast: false });
      box(g, rodMat, 0.16, 0.04, 0.16, x + sx, H + 0.0, z, { cast: false });
    }
    box(g, rodMat, 2.04, 0.045, 0.07, x, H - 0.38, z, { cast: false });
    addProp(res, 'metal', x, H - 0.52, z, 1.15, 0.04, 0.25, { label: '등기구 하우징' });
    res.lights.push({
      kind: 'tube', pos: [x, H - 0.575, z], zone: zoneByLamp[`${x},${z}`] ?? 0,
      color: 0xffe8c8, cssColor: '#ffe8c8', base: 3.4, glowSize: 2.1, hp: 8,
    });
  }

  // props: pallets, plinths, pipes, breaker box
  const woodMat = matPbr(res, T.plywood, 2.2, 2.2, { tint: 0xb08a60, normalStrength: 1.0, envMapIntensity: 0.55, metalness: 0.05 });
  const concreteMat = matPbr(res, T.wall, 1.2, 0.35, { tint: 0x8b8880, envMapIntensity: 0.5 });
  const pipeMat = matStd(res, 0x6c7682, { metalness: 0.85, roughness: 0.38, envMapIntensity: 1.0 });
  const boxMat = matStd(res, 0x4b5560, { metalness: 0.6, roughness: 0.48, envMapIntensity: 0.9 });
  const panelMat = matStd(res, 0x77828d, { metalness: 0.55, roughness: 0.42, envMapIntensity: 0.9 });
  const ledGreen = matStd(res, 0x0a1a0a, { emissive: 0x35e07a, emissiveIntensity: 1.8 });
  const ledRed = matStd(res, 0x0a1a0a, { emissive: 0xff3b2a, emissiveIntensity: 1.6 });

  const buildPallet = (w = 1.25, d = 1.05, h = 0.15) => {
    const parts = [];
    const addB = (bw, bh, bd, x, y, z) => { const gg = new THREE.BoxGeometry(bw, bh, bd); gg.translate(x, y, z); parts.push(gg); };
    const bh = h * 0.22, boardH = h * 0.24;
    for (const sx of [-1, 0, 1]) addB(0.11, bh, d, sx * (w / 2 - 0.07), bh / 2, 0);
    for (let i = 0; i < 6; i++) addB(w, boardH, 0.14, 0, h - boardH / 2, -d / 2 + 0.08 + i * ((d - 0.16) / 5));
    for (let i = 0; i < 3; i++) addB(w * 0.96, boardH * 0.8, 0.12, 0, bh + boardH * 0.4, -d / 2 + 0.12 + i * ((d - 0.24) / 2));
    const geo = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return (x, y, z, ry = 0) => {
      const m = new THREE.Mesh(geo, woodMat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; g.add(m);
      m.userData.noMerge = true;
      addProp(res, 'wood', x, y + 0.075, z, 0.62, 0.075, 0.52, { ry, hp: 20, points: 60, visual: m, breakMat: woodMat, debris: { w: 1.25, h: 0.15, d: 1.05, count: 4, flat: true, matType: 'wood' }, label: '파렛트' });
    };
  };
  const palletAt = buildPallet();
  palletAt(-8.85, 0, -8.15, 0.06);
  palletAt(-8.85, 0.15, -8.1, 0.22);
  palletAt(8.75, 0, -8.12, -0.08);
  palletAt(8.35, 0, 7.75, 0.12);
  palletAt(-8.8, 0, 7.8, -0.05);

  for (const [x, z] of [[-6.4, -5.4], [6.4, -5.4], [-8.3, 1.4], [8.3, 1.4]]) box(g, concreteMat, 1.06, 0.16, 1.06, x, 0.08, z, { cast: false });

  const pipeAlong = (len, r, mat, x, y, z, axis = 'x') => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    if (axis === 'x') m.rotation.z = Math.PI / 2; else if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); m.castShadow = false; g.add(m); return m;
  };
  pipeAlong(W - 0.6, 0.065, pipeMat, 0, 4.55, -hd + 0.2, 'x');
  pipeAlong(W - 0.6, 0.045, matStd(res, 0x7a2c22, { metalness: 0.55, roughness: 0.5 }), 0, 4.8, -hd + 0.24, 'x');
  pipeAlong(4.5, 0.055, pipeMat, 8.2, 2.25, -hd + 0.2, 'y');
  pipeAlong(4.5, 0.05, pipeMat, -8.6, 2.25, -hd + 0.2, 'y');
  pipeAlong(D - 0.8, 0.06, pipeMat, hw - 0.2, 4.95, 0, 'z');
  pipeAlong(D - 0.8, 0.06, pipeMat, -hw + 0.2, 4.95, 0, 'z');
  // v2.1: 벽 상단 파이프·브래킷 — 그동안 콜라이더 없이 관통하던 소품
  addProp(res, 'metal', 0, 4.55, -hd + 0.2, (W - 0.6) / 2, 0.065, 0.065, { label: '벽 상단 파이프' });
  addProp(res, 'metal', 0, 4.8, -hd + 0.24, (W - 0.6) / 2, 0.05, 0.05, { label: '벽 상단 파이프' });
  addProp(res, 'metal', 8.2, 2.25, -hd + 0.2, 0.055, 2.25, 0.055, { label: '수직 파이프' });
  addProp(res, 'metal', -8.6, 2.25, -hd + 0.2, 0.055, 2.25, 0.055, { label: '수직 파이프' });
  addProp(res, 'metal', hw - 0.2, 4.95, 0, 0.06, 0.06, (D - 0.8) / 2, { label: '측벽 파이프' });
  addProp(res, 'metal', -hw + 0.2, 4.95, 0, 0.06, 0.06, (D - 0.8) / 2, { label: '측벽 파이프' });
  for (const x of [-7.5, -3.2, 3.2, 7.5]) {
    box(g, boxMat, 0.06, 0.42, 0.1, x, 4.67, -hd + 0.16, { cast: false });
    addProp(res, 'metal', x, 4.67, -hd + 0.16, 0.03, 0.21, 0.05, { label: '파이프 브래킷' });
  }

  // breaker box back-right + left wall
  const mkEbox = (x, y, z, ry) => {
    const eb = new THREE.Group();
    eb.add(box(eb, boxMat, 0.62, 0.82, 0.16, 0, 0, 0));
    box(eb, panelMat, 0.5, 0.68, 0.03, 0, 0, 0.09);
    box(eb, ledGreen, 0.05, 0.05, 0.02, -0.15, 0.24, 0.11, { cast: false });
    box(eb, ledRed, 0.05, 0.05, 0.02, -0.05, 0.24, 0.11, { cast: false });
    for (let i = 0; i < 4; i++) box(eb, boxMat, 0.08, 0.06, 0.025, 0.12, 0.16 - i * 0.11, 0.11, { cast: false });
    // v2.1: 배전함을 파괴 가능 시각 그룹으로 (병합 제외)
    eb.position.set(x, y, z); eb.rotation.y = ry;
    eb.updateMatrixWorld(true);
    bakePropVisual(eb);
    g.add(eb);
    return eb;
  };
  const eb1 = mkEbox(8.95, 2.15, -hd + 0.12, 0);
  const eb2 = mkEbox(-hw + 0.12, 2.3, 2.0, Math.PI / 2);
  addProp(res, 'metal', 8.95, 2.15, -hd + 0.12, 0.31, 0.41, 0.1, { hp: 32, points: 120, visual: eb1, breakMat: boxMat, debris: { w: 0.62, h: 0.82, d: 0.18, count: 6, matType: 'metal' }, label: '배전함' });
  addProp(res, 'metal', -hw + 0.12, 2.3, 2.0, 0.31, 0.41, 0.1, { ry: Math.PI / 2, hp: 32, points: 120, visual: eb2, breakMat: boxMat, debris: { w: 0.62, h: 0.82, d: 0.18, count: 6, matType: 'metal' }, label: '배전함' });

  // workbenches (2) — tables
  const tableMat = matPbr(res, T.plywood, 2.6, 0.8, { tint: 0xcdb394, normalStrength: 1.0, envMapIntensity: 0.7, metalness: 0.05 });
  const legMat = matPbr(res, T.metal, 0.6, 0.6, { tint: 0x434a52, envMapIntensity: 0.8 });
  const workTables = [{ x: -3.2, z: -4.2, w: 4.6, d: 1.1, h: 0.9 }, { x: 3.2, z: -4.2, w: 4.6, d: 1.1, h: 0.9 }];
  for (const t of workTables) {
    box(g, tableMat, t.w, 0.08, t.d, t.x, t.h - 0.04, t.z);
    box(g, legMat, t.w - 0.1, 0.12, t.d - 0.1, t.x, t.h - 0.14, t.z, { cast: false });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, legMat, 0.09, t.h - 0.08, 0.09, t.x + sx * (t.w / 2 - 0.14), (t.h - 0.08) / 2, t.z + sz * (t.d / 2 - 0.12));
    addTable(res, t.x, t.z, t.w, t.d, t.h, 'wood');
  }

  // NEW: shelving racks along left wall — v2.1: 파괴 가능 소품(파편 낙하)
  const shelfMat = matStd(res, 0x50565e, { metalness: 0.75, roughness: 0.42, envMapIntensity: 0.9 });
  const rackX = -9.45, rackZ0 = -3.0, rackZ1 = 4.4, rackW = 0.95, levels = [0.35, 1.15, 1.95, 2.75];
  const rackV = new THREE.Group(); g.add(rackV);
  for (const z of [rackZ0, rackZ1]) for (const dx of [-rackW / 2, rackW / 2]) box(rackV, shelfMat, 0.07, 3.1, 0.07, rackX + dx, 1.55, z);
  for (const y of levels) box(rackV, shelfMat, rackW, 0.05, rackZ1 - rackZ0, rackX, y, (rackZ0 + rackZ1) / 2);
  bakePropVisual(rackV);
  addProp(res, 'metal', rackX, 1.55, (rackZ0 + rackZ1) / 2, rackW / 2 + 0.08, 1.55, (rackZ1 - rackZ0) / 2, {
    obstacle: true, hp: 165, points: 320, visual: rackV, breakMat: shelfMat,
    debris: { w: rackW, h: 3.1, d: rackZ1 - rackZ0, count: 12, matType: 'metal' }, label: '철제 선반 랙',
  });

  // dust / wear: a few floor stains skipped (keeps draw calls low)

  res.layout = [
    // workbench left (y=0.9): vases + bottles
    { type: 'vase', x: -4.9, y: 0.9, z: -4.25, rotY: 0.5 },
    { type: 'vase', x: -4.15, y: 0.9, z: -4.15, rotY: 1.7 },
    { type: 'vase', x: -3.4, y: 0.9, z: -4.3, rotY: 2.6 },
    { type: 'bottle', variant: 0, x: -2.65, y: 0.9, z: -4.25 },
    { type: 'bottle', variant: 1, x: -2.3, y: 0.9, z: -4.15 },
    { type: 'bottle', variant: 2, x: -1.95, y: 0.9, z: -4.25 },
    { type: 'bottle', variant: 3, x: -1.6, y: 0.9, z: -4.15 },
    // workbench right (y=0.9): TVs + bottles + vase
    { type: 'tv', x: 1.55, y: 0.9, z: -4.25, rotY: 0.1 },
    { type: 'tv', x: 2.65, y: 0.9, z: -4.2, rotY: -0.04 },
    { type: 'bottle', variant: 1, x: 3.28, y: 0.9, z: -4.2 },
    { type: 'bottle', variant: 2, x: 3.58, y: 0.9, z: -4.12 },
    { type: 'tv', x: 4.42, y: 0.9, z: -4.25, rotY: -0.14 },
    { type: 'vase', x: 5.16, y: 0.9, z: -4.2, rotY: 0.9 },
    // brick pedestals + vases
    { type: 'pillar_short', x: -8.3, y: 0, z: 1.4 },
    { type: 'vase', x: -8.3, y: 1.2, z: 1.4, rotY: 0.4 },
    { type: 'pillar_short', x: 8.3, y: 0, z: 1.4 },
    { type: 'vase', x: 8.3, y: 1.2, z: 1.4, rotY: 1.1 },
    // tall brick columns
    { type: 'pillar_tall', x: -6.4, y: 0, z: -5.4 },
    { type: 'pillar_tall', x: 6.4, y: 0, z: -5.4 },
    // crate stack A (left)
    { type: 'crate', size: 1.0, x: -5.4, y: 0, z: -1.6, rotY: 0.05 },
    { type: 'crate', size: 1.0, x: -6.45, y: 0, z: -1.6, rotY: -0.04 },
    { type: 'crate', size: 1.0, x: -5.92, y: 1.0, z: -1.6, rotY: 0.35 },
    // crate stack B (right)
    { type: 'crate', size: 1.0, x: 5.5, y: 0, z: -1.4, rotY: -0.06 },
    { type: 'crate', size: 1.0, x: 5.5, y: 1.0, z: -1.4, rotY: 0.25 },
    { type: 'crate', size: 0.75, x: 5.45, y: 2.0, z: -1.35, rotY: 0.4 },
    { type: 'crate', size: 0.75, x: 6.42, y: 0, z: -1.5, rotY: 0.1 },
    // crates near center-left (vase on top)
    { type: 'crate', size: 1.0, x: -3.5, y: 0, z: 0.2, rotY: 0.08 },
    { type: 'crate', size: 1.0, x: -2.45, y: 0, z: 0.2, rotY: -0.06 },
    { type: 'vase', x: -3.5, y: 1.0, z: 0.2, rotY: 0.8 },
    // crates near drums
    { type: 'crate', size: 0.75, x: 2.95, y: 0, z: 0.6, rotY: 0.2 },
    { type: 'crate', size: 0.75, x: 2.95, y: 0.75, z: 0.6, rotY: -0.3 },
    // red explosive drums: center cluster
    { type: 'drum', x: 0.75, y: 0, z: -0.5, rotY: 0.3 },
    { type: 'drum', x: 1.42, y: 0, z: -0.78, rotY: 1.2 },
    { type: 'drum', x: 1.05, y: 0, z: 0.22, rotY: 2.1 },
    { type: 'drum', x: 2.05, y: 0, z: -0.18, rotY: 0.7 },
    // red explosive drums: left pair
    { type: 'drum', x: -1.55, y: 0, z: -1.5, rotY: 0.5 },
    { type: 'drum', x: -2.35, y: 0, z: -1.85, rotY: 1.5 },
    // metal barrels (non-explosive)
    { type: 'barrel', x: -8.5, y: 0, z: -6.6, rotY: 0.4 },
    { type: 'barrel', x: -7.55, y: 0, z: -7.1, rotY: 1.3 },
    { type: 'barrel', x: 8.4, y: 0, z: 3.5, rotY: 2.2 },
    // NEW: shelf items (left wall rack: shelf top y 1.175 / 1.975 / 2.775, x = -9.45)
    { type: 'crate', size: 0.75, x: -9.45, y: 1.175, z: -2.2, rotY: 0.06 },
    { type: 'crate', size: 0.75, x: -9.45, y: 1.175, z: -1.2, rotY: -0.08 },
    { type: 'vase', x: -9.45, y: 1.975, z: 0.2, rotY: 0.4 },
    { type: 'vase', x: -9.45, y: 1.975, z: 1.2, rotY: 1.2 },
    { type: 'crate', size: 0.75, x: -9.45, y: 0.375, z: 3.2, rotY: 0.1 },
    // NEW: gas cylinders near back-right / right pedestal
    { type: 'gas', x: 7.1, y: 0, z: 3.1, rotY: 0.3 },
    { type: 'gas', x: 7.75, y: 0, z: 2.65, rotY: 1.1 },
  ];

  res.env = baseEnv({
    bg: 0x05070a, fog: { color: 0x0d1117, density: 0.0085 },
  });
  res.spawn = { x: 0, z: 5.4, yaw: 0, pitch: -0.06 };
  res.bounds = { minX: -9.45, maxX: 9.45, minZ: -8.45, maxZ: 8.45 };
  res.menuCam = { cx: 0, cz: -1.5, r: 7.2, height: 2.7, lookY: 1.2 };
  res.H = H; res.hw = hw; res.hd = hd;
}

// ============================================================
// 2. 오피스 사무실 (실내) — 화이트/그레이, 유리 파티션, 모니터, 의자, 천장 LED 그리드
// ============================================================
function buildOffice(res) {
  const { group: g, assets } = res;
  const T = assets.textures, L = res.texLib;
  const hw = 10, hd = 9, H = 3.7, W = hw * 2, D = hd * 2;

  const carpetMat = matTex(res, L.repeat(L.carpet(), W / 2.4, D / 2.4), { roughness: 0.96, metalness: 0.0, envMapIntensity: 0.25 });
  box(g, carpetMat, W, 0.2, D, 0, -0.1, 0, { cast: false });

  // v2.1(U-2): 하이키 저대비 개선 — 벽·천장 알베도를 중회색으로 낙추고 광량을 낮춰 명암 여유 확보
  const ceilMat = matTex(res, L.repeat(L.ceilingTile(), W / 4.8, D / 4.8), { roughness: 0.9, metalness: 0.02, envMapIntensity: 0.35, tint: 0x9aa0a9 });
  box(g, ceilMat, W, 0.2, D, 0, H + 0.1, 0, { cast: false });

  const wallTex = L.repeat(L.plaster('#9aa3b0'), D / 3, H / 3);
  const wallMatX = matTex(res, wallTex, { roughness: 0.92, metalness: 0.0, envMapIntensity: 0.32 });
  const wallMatZ = matTex(res, L.repeat(L.plaster('#9aa3b0'), W / 3, H / 3), { roughness: 0.92, metalness: 0.0, envMapIntensity: 0.32 });
  box(g, wallMatX, 0.3, H, D, -hw - 0.15, H / 2, 0, { cast: false });
  box(g, wallMatX, 0.3, H, D, hw + 0.15, H / 2, 0, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, hd + 0.15, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, -hd - 0.15, { cast: false });

  // baseboard + chair rail trim (gray)
  const trimMat = matStd(res, 0x5a616b, { roughness: 0.55, metalness: 0.2, envMapIntensity: 0.5 });
  for (const s of [-1, 1]) {
    box(g, trimMat, 0.05, 0.14, D - 0.1, s * (hw - 0.03), 0.07, 0, { cast: false });
    box(g, trimMat, W - 0.1, 0.14, 0.05, 0, 0.07, s * (hd - 0.03), { cast: false });
  }
  // back wall horizontal glass band (decorative, emissive sky look) + wall clock
  const bandMat = matStd(res, 0x8fb6d8, { emissive: 0xbfe0ff, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.1 });
  // v2.1: 발광 유리 밴드 — 파괴 가능(유리 파편)
  const bandMesh = box(g, bandMat, 5.2, 0.9, 0.04, 0, 2.6, -hd + 0.03, { cast: false, noMerge: true });
  addProp(res, 'glass', 0, 2.6, -hd + 0.05, 2.6, 0.45, 0.05, { hp: 16, points: 150, visual: bandMesh, breakMat: bandMat, debris: { w: 5.2, h: 0.9, d: 0.04, count: 8, flat: true, matType: 'glass' }, label: '발광 유리 밴드' });
  box(g, frameMatOffice(res), 5.4, 0.08, 0.08, 0, 3.1, -hd + 0.06, { cast: false });
  box(g, frameMatOffice(res), 5.4, 0.08, 0.08, 0, 2.1, -hd + 0.06, { cast: false });
  addProp(res, 'metal', 0, 3.1, -hd + 0.06, 2.7, 0.04, 0.05, { label: '유리 밴드 프레임' });
  addProp(res, 'metal', 0, 2.1, -hd + 0.06, 2.7, 0.04, 0.05, { label: '유리 밴드 프레임' });

  // physics shell + ceiling
  addBlock(res, hw + 1, 0.25, hd + 1, 0, -0.25, 0);
  addBlock(res, hw + 1, 0.25, hd + 1, 0, H + 0.25, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, -hw - 0.3, H / 2, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, hw + 0.3, H / 2, 0);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, -hd - 0.3);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, hd + 0.3);

  // ceiling LED panel fixtures (2×3 grid) + dark housing strip
  const fx = [[-6, -4.5], [0, -4.5], [6, -4.5], [-6, 2.5], [0, 2.5], [6, 2.5]];
  const housMat = matStd(res, 0x9aa2ac, { roughness: 0.5, metalness: 0.6, envMapIntensity: 0.6 });
  for (const [x, z] of fx) {
    box(g, housMat, 1.42, 0.05, 0.78, x, H - 0.03, z, { cast: false });
    const zone = x < -3 ? 0 : x > 3 ? 1 : 2;
    res.lights.push({ kind: 'panel', pos: [x, H - 0.075, z], zone, color: 0xeaf2ff, cssColor: '#eaf2ff', base: 1.7, glowSize: 1.3, hp: 8 });
  }

  // desks (static tables) with white laminate tops + steel legs + modesty panel
  const deskTop = matStd(res, 0xc4c9d1, { roughness: 0.4, metalness: 0.08, envMapIntensity: 0.65 });
  const deskLeg = matStd(res, 0x3c424a, { roughness: 0.42, metalness: 0.75, envMapIntensity: 0.8 });
  const desks = [
    { x: -5.5, z: -3.4, w: 1.9, d: 0.85, h: 0.74 }, { x: -2.0, z: -3.4, w: 1.9, d: 0.85, h: 0.74 },
    { x: 2.5, z: -3.4, w: 1.9, d: 0.85, h: 0.74 }, { x: 6.0, z: -3.4, w: 1.9, d: 0.85, h: 0.74 },
    { x: -5.5, z: 1.2, w: 1.9, d: 0.85, h: 0.74 }, { x: 2.5, z: 1.2, w: 1.9, d: 0.85, h: 0.74 },
  ];
  for (const t of desks) {
    box(g, deskTop, t.w, 0.05, t.d, t.x, t.h - 0.025, t.z);
    for (const sx of [-1, 1]) box(g, deskLeg, 0.06, t.h - 0.05, t.d - 0.12, t.x + sx * (t.w / 2 - 0.12), (t.h - 0.05) / 2, t.z);
    box(g, deskLeg, 0.05, 0.42, t.d - 0.3, t.x, t.h - 0.26, t.z + 0.2, { cast: false });
    addTable(res, t.x, t.z, t.w, t.d, t.h, 'wood');
  }

  // glass partitions (static frames) + destructible panes
  const partFrames = [{ x: -3.9, z: -0.6 }, { x: 4.4, z: -0.8 }];
  for (const p of partFrames) {
    // floor rail + posts (static)
    box(g, trimMat, 1.62, 0.06, 0.08, p.x, 0.03, p.z, { cast: false });
    box(g, trimMat, 0.06, 1.95, 0.08, p.x - 0.78, 0.98, p.z, { cast: false });
    box(g, trimMat, 0.06, 1.95, 0.08, p.x + 0.78, 0.98, p.z, { cast: false });
    box(g, trimMat, 1.62, 0.06, 0.08, p.x, 1.95, p.z, { cast: false });
    // v2.1: 유리 파티션 프레임도 반응 콜라이더
    addProp(res, 'metal', p.x, 0.03, p.z, 0.81, 0.03, 0.04, { label: '파티션 프레임' });
    addProp(res, 'metal', p.x - 0.78, 0.98, p.z, 0.03, 0.975, 0.04, { label: '파티션 프레임' });
    addProp(res, 'metal', p.x + 0.78, 0.98, p.z, 0.03, 0.975, 0.04, { label: '파티션 프레임' });
    addProp(res, 'metal', p.x, 1.95, p.z, 0.81, 0.03, 0.04, { label: '파티션 프레임' });
  }

  // static props: whiteboard on left wall, water cooler, filing cabinets, wall-mounted TV, ceiling vents, plant
  const wbMat = matStd(res, 0xdfe3e8, { roughness: 0.28, metalness: 0.05, envMapIntensity: 0.55 });
  // v2.1: 화이트보드 — 콜라이더 없이 관통하던 소품 → 파괴 가능 소품
  const wbMesh = box(g, wbMat, 0.05, 1.1, 2.6, -hw + 0.05, 1.75, 2.6, { cast: false, noMerge: true });
  addProp(res, 'ceramic', -hw + 0.055, 1.75, 2.6, 0.04, 0.55, 1.3, { hp: 14, points: 110, visual: wbMesh, breakMat: wbMat, debris: { w: 0.05, h: 1.1, d: 2.6, count: 7, matType: 'ceramic' }, label: '화이트보드' });
  box(g, trimMat, 0.07, 1.2, 0.06, -hw + 0.06, 1.75, 1.28, { cast: false });
  box(g, trimMat, 0.07, 1.2, 0.06, -hw + 0.06, 1.75, 3.92, { cast: false });
  addProp(res, 'metal', -hw + 0.06, 1.75, 1.28, 0.04, 0.6, 0.04, { label: '화이트보드 틀' });
  addProp(res, 'metal', -hw + 0.06, 1.75, 3.92, 0.04, 0.6, 0.04, { label: '화이트보드 틀' });
  // water cooler — v2.1: 파괴 가능 소품
  const wcBody = matStd(res, 0xb9c0c8, { roughness: 0.4, metalness: 0.2, envMapIntensity: 0.65 });
  const wcBottle = matStd(res, 0x9fd0ec, { roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.55, envMapIntensity: 1.4 });
  const wcV = new THREE.Group(); g.add(wcV);
  box(wcV, wcBody, 0.45, 1.05, 0.45, 8.8, 0.525, -8.2);
  cyl(wcV, wcBottle, 0.19, 0.19, 0.5, 12, 8.8, 1.32, -8.2);
  bakePropVisual(wcV);
  addProp(res, 'metal', 8.8, 0.65, -8.2, 0.25, 0.65, 0.25, { obstacle: true, hp: 30, points: 140, visual: wcV, breakMat: wcBody, debris: { w: 0.45, h: 1.4, d: 0.45, count: 6, matType: 'metal' }, label: '정수기' });
  // file cabinets along back-left — v2.1: 파괴 가능 소품
  const cabMat = matStd(res, 0xa4abb4, { roughness: 0.45, metalness: 0.5, envMapIntensity: 0.65 });
  for (const cx of [-8.9, -8.2]) {
    const cv = new THREE.Group(); g.add(cv);
    box(cv, cabMat, 0.62, 1.3, 0.5, cx, 0.65, -8.55);
    box(cv, trimMat, 0.5, 0.03, 0.02, cx, 1.0, -8.29, { cast: false });
    box(cv, trimMat, 0.5, 0.03, 0.02, cx, 0.55, -8.29, { cast: false });
    bakePropVisual(cv);
    addProp(res, 'metal', cx, 0.65, -8.55, 0.31, 0.65, 0.25, { obstacle: true, hp: 44, points: 130, visual: cv, breakMat: cabMat, debris: { w: 0.62, h: 1.3, d: 0.5, count: 6, matType: 'metal' }, label: '파일링 캐비닛' });
  }
  // ceiling vents (static)
  for (const [vx, vz] of [[-6, 0], [6, 0], [0, 6.2]]) {
    box(g, housMat, 1.0, 0.03, 0.5, vx, H - 0.02, vz, { cast: false });
    addProp(res, 'metal', vx, H - 0.03, vz, 0.5, 0.025, 0.25, { label: '환풍구' });
  }

  res.layout = [
    // monitors on desks
    { type: 'monitor', x: -5.5, y: 0.74, z: -3.55, rotY: 0.05 },
    { type: 'monitor', x: -2.0, y: 0.74, z: -3.55, rotY: -0.04 },
    { type: 'monitor', x: 2.5, y: 0.74, z: -3.55, rotY: 0.03 },
    { type: 'monitor', x: 6.0, y: 0.74, z: -3.55, rotY: -0.06 },
    { type: 'monitor', x: -5.5, y: 0.74, z: 1.35, rotY: 0.04 },
    { type: 'monitor', x: 2.5, y: 0.74, z: 1.35, rotY: -0.03 },
    // office chairs
    { type: 'chair', x: -5.5, y: 0, z: -2.55, rotY: 0.1 },
    { type: 'chair', x: -2.0, y: 0, z: -2.55, rotY: -0.15 },
    { type: 'chair', x: 2.5, y: 0, z: -2.5, rotY: 0.2 },
    { type: 'chair', x: 6.0, y: 0, z: -2.55, rotY: -0.05 },
    { type: 'chair', x: -5.5, y: 0, z: 2.3, rotY: 3.0 },
    { type: 'chair', x: 2.5, y: 0, z: 2.3, rotY: 3.2 },
    // glass partitions
    { type: 'glass_part', x: -3.9, y: 0.06, z: -0.6, rotY: 0 },
    { type: 'glass_part', x: 4.4, y: 0.06, z: -0.8, rotY: 0 },
    // plants
    { type: 'planter', x: 8.6, y: 0, z: 6.6 },
    { type: 'planter', x: -8.7, y: 0, z: -6.9 },
    // office supply crates
    { type: 'crate', size: 0.75, x: 8.6, y: 0, z: -5.2, rotY: 0.12 },
    { type: 'crate', size: 0.75, x: 8.6, y: 0.75, z: -5.15, rotY: -0.2 },
    // desktop items
    { type: 'vase', x: 0.4, y: 0.74, z: -3.45, rotY: 0.6 },
    { type: 'bottle', variant: 0, x: 8.5, y: 1.3, z: -8.55 },
  ];

  res.env = baseEnv({
    bg: 0x0b0f14, fog: { color: 0x1a2028, density: 0.006 },
    hemi: { sky: 0xcfdcf2, ground: 0x6a6f76, intensity: 0.3 },
    key: { color: 0xffffff, intensity: 0.82, pos: [4, 9, 6], target: [0, 0, -1], shadowBounds: 13, shadowFar: 40, isSun: false },
    zones: [
      { pos: [-6, 2.2, -1.0], color: 0xe8f1ff, intensity: 8.5, distance: 20 },
      { pos: [6, 2.2, -1.0], color: 0xe8f1ff, intensity: 8.5, distance: 20 },
      { pos: [0, 2.2, -1.0], color: 0xe8f1ff, intensity: 9.5, distance: 22 },
    ],
    spot: { color: 0xffffff, intensity: 8, pos: [0, 3.4, 0], target: [0, 0, -0.4], angle: 0.85, penumbra: 0.7, distance: 18 },
    envInt: 0.26, exposure: 0.88,
    dim: { keyMul: 0.2, hemiMul: 0.24, envMul: 0.14, exposureMul: 0.84 },
  });
  res.spawn = { x: 0.2, z: 6.4, yaw: 0, pitch: -0.04 };
  res.bounds = { minX: -9.45, maxX: 9.45, minZ: -8.45, maxZ: 8.45 };
  res.menuCam = { cx: 0, cz: -0.6, r: 6.6, height: 2.2, lookY: 1.1 };
  res.H = H; res.hw = hw; res.hd = hd;
}

function frameMatOffice(res) { return matStd(res, 0x3a4048, { roughness: 0.45, metalness: 0.6, envMapIntensity: 0.7 }); }

// ============================================================
// 3. 갤러리 쇼룸 (실내) — 대리석 바닥·화이트 월, 유리 진열장, 도자기·와인병, 대리석 받침, 스포트라이트
// ============================================================
function buildGallery(res) {
  const { group: g, assets } = res;
  const T = assets.textures, L = res.texLib;
  const hw = 9, hd = 8, H = 6.0, W = hw * 2, D = hd * 2;

  // v2.1(U-2): 벽·바닥·천장이 다 같은 밝기로 납작하던 문제 — 벽을 중회색으로 낙추고 스포트를 강하게 떨궈 대비 확보
  const marbleFloor = matTex(res, L.repeat(L.marble(), W / 4.5, D / 4.5), { roughness: 0.32, metalness: 0.04, envMapIntensity: 0.5, tint: 0x8f8d88 });
  box(g, marbleFloor, W, 0.2, D, 0, -0.1, 0, { cast: false });
  const ceilMat = matTex(res, L.repeat(L.plaster('#7d7a75'), W / 3, D / 3), { roughness: 0.9, metalness: 0.0, envMapIntensity: 0.22 });
  box(g, ceilMat, W, 0.2, D, 0, H + 0.1, 0, { cast: false });

  const wallMatX = matTex(res, L.repeat(L.plaster('#8f8c86'), D / 3.2, H / 3.2), { roughness: 0.9, metalness: 0.0, envMapIntensity: 0.22 });
  const wallMatZ = matTex(res, L.repeat(L.plaster('#8f8c86'), W / 3.2, H / 3.2), { roughness: 0.9, metalness: 0.0, envMapIntensity: 0.22 });
  box(g, wallMatX, 0.3, H, D, -hw - 0.15, H / 2, 0, { cast: false });
  box(g, wallMatX, 0.3, H, D, hw + 0.15, H / 2, 0, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, hd + 0.15, 0, { cast: false });
  box(g, wallMatZ, W, H, 0.3, 0, H / 2, -hd - 0.15, 0, { cast: false });

  // dark baseboard + picture frames (art canvases)
  const darkMat = matStd(res, 0x1d1e21, { roughness: 0.5, metalness: 0.4, envMapIntensity: 0.6 });
  for (const s of [-1, 1]) {
    box(g, darkMat, 0.05, 0.12, D - 0.1, s * (hw - 0.03), 0.06, 0, { cast: false });
    box(g, darkMat, W - 0.1, 0.12, 0.05, 0, 0.06, s * (hd - 0.03), { cast: false });
  }
  const arts = [
    [-hw + 0.06, 3.0, -3.2, Math.PI / 2, 0], [-hw + 0.06, 3.0, 1.4, Math.PI / 2, 1],
    [hw - 0.06, 3.0, -3.2, -Math.PI / 2, 2], [hw - 0.06, 3.0, 1.4, -Math.PI / 2, 3],
    [-3.2, 3.2, -hd + 0.06, 0, 1], [3.2, 3.2, -hd + 0.06, 0, 2],
  ];
  for (const [x, y, z, ry, v] of arts) {
    const am = matTex(res, L.art(v), { roughness: 0.75, metalness: 0.0, envMapIntensity: 0.3 });
    // v2.1(G-3): 갤러리 그림 6점이 전부 불멸이던 문제 → 그림별 시각 그룹(noMerge) + 파괴 가능 소품
    const ag = new THREE.Group(); g.add(ag);
    plane(ag, am, 1.5, 1.85, x, y, z, { ry, noMerge: true });
    // frame border
    const fw = 1.68, fh = 2.03;
    const fm = darkMat;
    if (Math.abs(ry) > 0.1) {
      box(ag, fm, 0.05, 0.07, fw, x, y + fh / 2, z, { cast: false });
      box(ag, fm, 0.05, 0.07, fw, x, y - fh / 2, z, { cast: false });
      box(ag, fm, 0.05, fh, 0.07, x, y, z - fw / 2 + 0.05, { cast: false });
      box(ag, fm, 0.05, fh, 0.07, x, y, z + fw / 2 - 0.05, { cast: false });
    } else {
      box(ag, fm, fw, 0.07, 0.05, x, y + fh / 2, z, { cast: false });
      box(ag, fm, fw, 0.07, 0.05, x, y - fh / 2, z, { cast: false });
      box(ag, fm, 0.07, fh, 0.05, x - fw / 2 + 0.05, y, z, { cast: false });
      box(ag, fm, 0.07, fh, 0.05, x + fw / 2 - 0.05, y, z, { cast: false });
    }
    bakePropVisual(ag);
    const side = Math.abs(ry) > 0.1;
    const px = side ? x + (ry > 0 ? 0.05 : -0.05) : x;
    const pz = side ? z : z + 0.05;
    addProp(res, 'canvas', px, y, pz, 0.84, 1.015, 0.06, { ry, hp: 26, points: 180, visual: ag, breakMat: am, debris: { w: 1.68, h: 2.03, d: 0.06, count: 8, flat: true, matType: 'wood' }, label: '갤러리 그림' });
  }

  // physics shell
  addBlock(res, hw + 1, 0.25, hd + 1, 0, -0.25, 0);
  addBlock(res, hw + 1, 0.25, hd + 1, 0, H + 0.25, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, -hw - 0.3, H / 2, 0);
  addBlock(res, 0.3, H / 2 + 0.3, hd + 1, hw + 0.3, H / 2, 0);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, -hd - 0.3);
  addBlock(res, hw + 1, H / 2 + 0.3, 0.3, 0, H / 2, hd + 0.3);

  // ceiling track rails + spotlight housings; 6 spotlight fixtures
  const railMat = matStd(res, 0x1c1d20, { roughness: 0.4, metalness: 0.7, envMapIntensity: 0.8 });
  for (const z of [-3.5, 2.5]) {
    box(g, railMat, 12.6, 0.09, 0.12, 0, H - 0.25, z, { cast: false });
    addProp(res, 'metal', 0, H - 0.25, z, 6.3, 0.045, 0.06, { label: '트랙 레일' });
    for (const x of [-4.5, 0, 4.5]) {
      cyl(g, railMat, 0.045, 0.045, 0.28, 8, x, H - 0.42, z, { cast: false });
      addProp(res, 'metal', x, H - 0.42, z, 0.045, 0.14, 0.045, { label: '스팟 스템' });
      box(g, railMat, 0.2, 0.13, 0.2, x, H - 0.56, z, { cast: false });
      const zone = x < -2 ? 0 : x > 2 ? 1 : 2;
      res.lights.push({ kind: 'spot', pos: [x, H - 0.66, z], zone, color: 0xffe6bc, cssColor: '#ffd9a0', base: 3.2, glowSize: 1.1, hp: 10 });
    }
  }
  // low marble plinth along back wall — v2.1: 파괴 가능 소품
  const marbleMat = matTex(res, L.repeat(L.marble(), 4, 0.6), { roughness: 0.22, metalness: 0.03, envMapIntensity: 0.7 });
  const counterMesh = box(g, marbleMat, 6.4, 0.95, 0.7, 0, 0.475, -7.1, { noMerge: true });
  addProp(res, 'stone', 0, 0.475, -7.1, 3.2, 0.475, 0.35, { obstacle: true, hp: 190, points: 400, visual: counterMesh, breakMat: marbleMat, debris: { w: 6.4, h: 0.95, d: 0.7, count: 12, matType: 'stone' }, label: '대리석 카운터' });
  // a couple of static side benches (stone) — v2.1: 파괴 가능 소품
  const sideBenchMesh = box(g, marbleMat, 0.7, 0.45, 2.4, -8.35, 0.225, -4.6, { noMerge: true });
  addProp(res, 'stone', -8.35, 0.225, -4.6, 0.35, 0.225, 1.2, { obstacle: true, hp: 80, points: 150, visual: sideBenchMesh, breakMat: marbleMat, debris: { w: 0.7, h: 0.45, d: 2.4, count: 8, matType: 'stone' }, label: '대리석 벤치' });

  res.layout = [
    // marble pedestals + vases
    { type: 'pedestal', x: -6.2, y: 0, z: -3.0 },
    { type: 'vase', x: -6.2, y: 1.1, z: -3.0, rotY: 0.4 },
    { type: 'pedestal', x: 6.2, y: 0, z: -3.0 },
    { type: 'vase', x: 6.2, y: 1.1, z: -3.0, rotY: 1.4 },
    { type: 'pedestal', x: -6.2, y: 0, z: 2.2 },
    { type: 'vase', x: -6.2, y: 1.1, z: 2.2, rotY: 2.2 },
    { type: 'pedestal', x: 6.2, y: 0, z: 2.2 },
    { type: 'vase', x: 6.2, y: 1.1, z: 2.2, rotY: 0.9 },
    // glass vitrines (center)
    { type: 'vitrine', x: -2.5, y: 0, z: 0.0, rotY: 0.0 },
    { type: 'vitrine', x: 2.5, y: 0, z: 0.0, rotY: 0.0 },
    { type: 'vitrine', x: 0.0, y: 0, z: -2.0, rotY: 0.0 },
    // wine bottles + vases on back marble counter (top y=0.95)
    { type: 'bottle', variant: 0, x: -2.4, y: 0.95, z: -7.1 },
    { type: 'bottle', variant: 1, x: -1.9, y: 0.95, z: -7.05 },
    { type: 'bottle', variant: 2, x: -1.45, y: 0.95, z: -7.1 },
    { type: 'bottle', variant: 3, x: -1.0, y: 0.95, z: -7.05 },
    { type: 'vase', x: 1.3, y: 0.95, z: -7.1, rotY: 0.5 },
    { type: 'vase', x: 2.2, y: 0.95, z: -7.05, rotY: 1.8 },
    // gallery benches (wood/leather)
    { type: 'bench', x: -3.6, y: 0, z: 4.2, rotY: 0.1 },
    { type: 'bench', x: 3.6, y: 0, z: 4.2, rotY: -0.1 },
    { type: 'planter', x: -8.2, y: 0, z: 6.8 },
  ];

  res.env = baseEnv({
    bg: 0x0a0908, fog: { color: 0x141210, density: 0.005 },
    hemi: { sky: 0xdcd9d2, ground: 0x45413c, intensity: 0.24 },
    key: { color: 0xfff4e2, intensity: 0.7, pos: [5, 10, 6], target: [0, 0, -1], shadowBounds: 12, shadowFar: 45, isSun: false },
    zones: [
      { pos: [-4.5, 3.6, -0.5], color: 0xfff0dc, intensity: 7.2, distance: 22 },
      { pos: [4.5, 3.6, -0.5], color: 0xfff0dc, intensity: 7.2, distance: 22 },
      { pos: [0, 3.6, -0.5], color: 0xfff0dc, intensity: 7.5, distance: 22 },
    ],
    spot: { color: 0xffedd6, intensity: 17, pos: [0.2, 5.5, 0.2], target: [0.2, 0, -0.3], angle: 0.48, penumbra: 0.72, distance: 18 },
    envInt: 0.22, exposure: 0.86,
    dim: { keyMul: 0.22, hemiMul: 0.24, envMul: 0.16, exposureMul: 0.84 },
  });
  res.spawn = { x: 0, z: 5.6, yaw: 0, pitch: -0.04 };
  res.bounds = { minX: -8.45, maxX: 8.45, minZ: -7.45, maxZ: 7.45 };
  res.menuCam = { cx: 0, cz: -0.3, r: 6.6, height: 2.5, lookY: 1.4 };
  res.H = H; res.hw = hw; res.hd = hd;
}

// ============================================================
// 4. 야외 건설·부두 야드 (야외) — 노을 스카이돔, 컨테이너·벽돌 담장·시멘트 블록 탑·경비부스·드럼통·가로등
// ============================================================
function buildYard(res) {
  const { group: g, assets } = res;
  const T = assets.textures, L = res.texLib;
  const hw = 14, hd = 12, W = hw * 2, D = hd * 2;

  // procedural sunset sky dome (0MB)
  addSky(res, skyMat(0x1b2850, 0x8a4a60, 0xff9a5c, [-0.65, 0.12, -0.55], 0xffb060, 0));

  // asphalt ground with painted yard lanes
  const asphaltMat = matTex(res, L.repeat(L.asphalt(), 9, 8), { roughness: 0.93, metalness: 0.02, envMapIntensity: 0.25 });
  box(g, asphaltMat, W, 0.2, D, 0, -0.1, 0, { cast: false });
  // concrete apron near containers
  const apronMat = matTex(res, L.repeat(L.plaster('#8f8d88'), 6, 2), { roughness: 0.9, metalness: 0.02, envMapIntensity: 0.25 });
  box(g, apronMat, 19, 0.04, 3.4, 0, 0.02, -9.4, { cast: false, receive: true });
  // yellow yard lane markings
  const paintMat = matTex(res, L.repeat(L.lanePaint(), 1, 1), { roughness: 0.8, metalness: 0.02, envMapIntensity: 0.3, tint: 0xe6c542 });
  for (let i = -5; i <= 5; i++) box(g, paintMat, 1.3, 0.02, 0.14, i * 2.2, 0.025, 2.0, { cast: false });
  box(g, paintMat, 24, 0.02, 0.12, 0, 0.025, 4.6, { cast: false });
  box(g, paintMat, 24, 0.02, 0.12, 0, 0.025, -4.4, { cast: false });

  // physics ground + v2.1: 보이지 않는 경계벽(0.65m 밖·높이 4m)을 실제 철망 펜스 위치·높이로 이동
  addBlock(res, hw + 1, 0.25, hd + 1, 0, -0.25, 0);
  addProp(res, 'metal', 0, 1.2, -hd + 0.25, hw, 1.2, 0.05, { label: '철망 펜스' });
  addProp(res, 'metal', 0, 1.2, hd - 0.25, hw, 1.2, 0.05, { label: '철망 펜스' });
  addProp(res, 'metal', -hw + 0.25, 1.2, 0, 0.05, 1.2, hd, { label: '철망 펜스' });
  addProp(res, 'metal', hw - 0.25, 1.2, 0, 0.05, 1.2, hd, { label: '철망 펜스' });

  // chain-link fence visual (posts + top bar + low concrete kerb)
  const fenceMat = matStd(res, 0x9aa0a8, { roughness: 0.5, metalness: 0.7, envMapIntensity: 0.6 });
  const postG = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8);
  for (let x = -hw + 1; x <= hw - 1; x += 2.6) {
    for (const z of [-hd + 0.25, hd - 0.25]) { const m = new THREE.Mesh(postG, fenceMat); m.position.set(x, 1.2, z); m.castShadow = false; g.add(m); }
  }
  for (let z = -hd + 2.6; z <= hd - 2.6; z += 2.6) {
    for (const x of [-hw + 0.25, hw - 0.25]) { const m = new THREE.Mesh(postG, fenceMat); m.position.set(x, 1.2, z); m.castShadow = false; g.add(m); }
  }
  for (const z of [-hd + 0.25, hd - 0.25]) box(g, fenceMat, W - 0.5, 0.06, 0.06, 0, 2.4, z, { cast: false });
  for (const x of [-hw + 0.25, hw - 0.25]) box(g, fenceMat, 0.06, 0.06, D - 0.5, x, 2.4, 0, { cast: false });

  // shipping containers (static): 2 ground + 1 stacked (rust red / blue / teal)
  const corrTex = L.corrugated();
  const containerMat = (color) => matTex(res, L.repeat(corrTex, 3.4, 1.1), { tint: color, roughness: 0.62, metalness: 0.45, envMapIntensity: 0.6 });
  const cRed = containerMat(0x9c3b2c), cBlue = containerMat(0x2e5876), cTeal = containerMat(0x2f6f60);
  const mkContainer = (x, y, z, mat, ry = 0, stacked = false) => {
    const cg = new THREE.Group(); g.add(cg);
    box(cg, mat, 5.8, 2.55, 2.4, x, y + 1.275, z, { ry });
    // corner posts / frame (dark) — thin bars around front face
    const frame = matStd(res, 0x1c2024, { roughness: 0.5, metalness: 0.6, envMapIntensity: 0.5 });
    box(cg, frame, 5.86, 0.1, 0.1, x, y + 2.53, z + 1.18, { cast: false });
    box(cg, frame, 5.86, 0.1, 0.1, x, y + 0.05, z + 1.18, { cast: false });
    for (const sx of [-2.9, 2.9]) box(cg, frame, 0.1, 2.55, 0.1, x + sx, y + 1.275, z + 1.18, { cast: false });
    bakePropVisual(cg);
    addProp(res, 'metal', x, y + 1.275, z, 2.95, 1.28, 1.25, {
      obstacle: true, hp: 150, points: 350, visual: cg, breakMat: mat, stacked,
      debris: { w: 5.8, h: 2.55, d: 2.4, count: 12, matType: 'metal' }, label: '컨테이너',
    });
  };
  mkContainer(-7.4, 0, -10.2, cBlue);
  mkContainer(-7.4, 2.6, -10.2, cRed, 0, true); // 아래 파란 컨테이너가 부서지면 함께 무너짐
  mkContainer(7.4, 0, -10.2, cTeal);

  // site office shack (static) with 2 flood light fixtures
  const shackMat = matTex(res, L.repeat(L.plaster('#c9c4b8'), 2.2, 1), { roughness: 0.8, metalness: 0.05, envMapIntensity: 0.35 });
  box(g, shackMat, 5.2, 2.9, 2.2, 0, 1.45, -10.5);
  const roofMat = matStd(res, 0x3a3f46, { roughness: 0.55, metalness: 0.5, envMapIntensity: 0.5 });
  box(g, roofMat, 5.6, 0.14, 2.6, 0, 2.98, -10.5, { cast: false });
  // door + window (dark panels) + warning sign
  const doorMat = matStd(res, 0x4a5560, { roughness: 0.5, metalness: 0.4, envMapIntensity: 0.5 });
  box(g, doorMat, 0.95, 2.0, 0.06, 1.2, 1.0, -9.38, { cast: false });
  box(g, doorMat, 1.4, 0.9, 0.06, -1.2, 1.75, -9.38, { cast: false });
  addProp(res, 'concrete', 0, 1.5, -10.5, 2.65, 1.5, 1.15, { obstacle: true, label: '현장 사무소 가건물' });
  // 2 flood lights on shack front
  const floodFrame = matStd(res, 0x22262b, { roughness: 0.5, metalness: 0.6, envMapIntensity: 0.5 });
  for (const x of [-1.9, 1.9]) {
    box(g, floodFrame, 0.2, 0.16, 0.28, x, 3.05, -9.3, { cast: false });
    res.lights.push({ kind: 'flood', pos: [x, 3.02, -9.16], zone: 2, color: 0xfff0d8, cssColor: '#fff0d8', base: 4.0, glowSize: 1.3, hp: 10 });
  }

  // 4 street lamps: static pole + arm + housing; emissive head = fixture
  const poleMat = matStd(res, 0x2a2f35, { roughness: 0.45, metalness: 0.75, envMapIntensity: 0.6 });
  const lampDefs = [
    { x: -11.4, z: -5.5, zone: 0, dir: 1 }, { x: -11.4, z: 6.2, zone: 0, dir: 1 },
    { x: 11.4, z: -5.5, zone: 1, dir: -1 }, { x: 11.4, z: 6.2, zone: 1, dir: -1 },
  ];
  for (const d of lampDefs) {
    cyl(g, poleMat, 0.075, 0.11, 5.2, 10, d.x, 2.6, d.z);
    box(g, poleMat, 0.9, 0.08, 0.08, d.x + d.dir * 0.42, 5.18, d.z, { cast: false });
    box(g, poleMat, 0.56, 0.1, 0.3, d.x + d.dir * 0.82, 5.12, d.z, { cast: false });
    res.lights.push({ kind: 'street', pos: [d.x + d.dir * 0.82, 5.03, d.z], zone: d.zone, color: 0xffcf8a, cssColor: '#ffcf8a', base: 3.8, glowSize: 2.6, hp: 14 });
    addProp(res, 'metal', d.x, 2.6, d.z, 0.14, 2.6, 0.14, { obstacle: true, label: '가로등 기둥' });
    addProp(res, 'metal', d.x + d.dir * 0.42, 5.18, d.z, 0.45, 0.04, 0.04, { label: '가로등 암' });
  }

  // glass guard booth at left-front: static frame + roof, 3 destructible glass panes
  const bx = -6.2, bz = 4.3;
  const boothFrame = matStd(res, 0x2e3338, { roughness: 0.45, metalness: 0.7, envMapIntensity: 0.6 });
  for (const [sx, sz] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) {
    box(g, boothFrame, 0.09, 2.3, 0.09, bx + sx, 1.15, bz + sz);
    addProp(res, 'metal', bx + sx, 1.15, bz + sz, 0.045, 1.15, 0.045, { label: '경비부스 프레임' });
  }
  box(g, roofMat, 2.0, 0.12, 2.0, bx, 2.4, bz, { cast: false });
  box(g, roofMat, 2.2, 0.08, 2.2, bx, 2.5, bz, { cast: false });
  addProp(res, 'metal', bx, 2.46, bz, 1.05, 0.1, 1.05, { label: '경비부스 지붕' }); // roof collider → 반응 소품
  // booth desk (static)
  box(g, doorMat, 1.2, 0.08, 0.55, bx, 0.82, bz - 0.3);
  addTable(res, bx, bz - 0.3, 1.2, 0.55, 0.86, 'wood');

  // brick wall segments on right-front (2 large destructible segments)
  res.layout = [
    // guard booth glass panes (front + left + right) - pane 1.6 x 1.8
    { type: 'glass_booth', x: bx, y: 0.25, z: bz + 0.86, rotY: 0 },
    { type: 'glass_booth', x: bx - 0.86, y: 0.25, z: bz, rotY: Math.PI / 2 },
    { type: 'glass_booth', x: bx + 0.86, y: 0.25, z: bz, rotY: Math.PI / 2 },
    // brick wall segments
    { type: 'wall_seg', x: 8.2, y: 0, z: 5.2, rotY: 0 },
    { type: 'wall_seg', x: 10.5, y: 0, z: 5.2, rotY: 0 },
    // cement block tower (center-right): 2x2 base, 2 mid, 1 top
    { type: 'block', x: 4.3, y: 0, z: 0.1, rotY: 0.02 },
    { type: 'block', x: 5.15, y: 0, z: 0.05, rotY: -0.03 },
    { type: 'block', x: 4.28, y: 0, z: 0.95, rotY: 0.04 },
    { type: 'block', x: 5.17, y: 0, z: 0.92, rotY: -0.02 },
    { type: 'block', x: 4.7, y: 0.8, z: 0.5, rotY: 0.18 },
    { type: 'block', x: 4.75, y: 0.8, z: 0.48, rotY: 0.55, size: 0.6 },
    { type: 'block', x: 4.73, y: 1.6, z: 0.5, rotY: 0.28, size: 0.6 },
    // explosive drums cluster near center-left
    { type: 'drum', x: -1.6, y: 0, z: 1.1, rotY: 0.3 },
    { type: 'drum', x: -0.85, y: 0, z: 1.35, rotY: 1.2 },
    { type: 'drum', x: -1.2, y: 0, z: 0.3, rotY: 2.1 },
    { type: 'drum', x: -2.05, y: 0, z: 0.55, rotY: 0.7 },
    // gas cylinders near crates
    { type: 'gas', x: -4.6, y: 0, z: -3.4, rotY: 0.4 },
    { type: 'gas', x: -5.25, y: 0, z: -3.1, rotY: 1.3 },
    // crates & barrels
    { type: 'crate', size: 1.0, x: -4.2, y: 0, z: -1.2, rotY: 0.06 },
    { type: 'crate', size: 1.0, x: -5.25, y: 0, z: -1.25, rotY: -0.05 },
    { type: 'crate', size: 1.0, x: -4.72, y: 1.0, z: -1.2, rotY: 0.32 },
    { type: 'crate', size: 0.75, x: -3.2, y: 0, z: -1.15, rotY: 0.2 },
    { type: 'barrel', x: 2.0, y: 0, z: -6.8, rotY: 0.4 },
    { type: 'barrel', x: 2.8, y: 0, z: -7.2, rotY: 1.2 },
    // pallet stack static? (pallet visual below)
    { type: 'crate', size: 0.75, x: 9.6, y: 0, z: -2.6, rotY: 0.1 },
  ];

  // static pallets (visual only)
  const woodMat = matPbr(res, T.plywood, 2.2, 2.2, { tint: 0xb08a60, normalStrength: 1.0, envMapIntensity: 0.5, metalness: 0.05 });
  const palletGeo = (() => {
    const parts = [];
    const addB = (bw, bh, bd, x, y, z) => { const gg = new THREE.BoxGeometry(bw, bh, bd); gg.translate(x, y, z); parts.push(gg); };
    for (const sx of [-1, 0, 1]) addB(0.11, 0.04, 1.05, sx * 0.55, 0.02, 0);
    for (let i = 0; i < 6; i++) addB(1.25, 0.035, 0.14, 0, 0.135, -0.445 + i * 0.178);
    const geo = BufferGeometryUtils.mergeGeometries(parts, false); parts.forEach((p) => p.dispose()); return geo;
  })();
  for (const [px, pz, pry] of [[-9.4, 0.6, 0.1], [6.8, -4.6, 0.2], [10.6, 1.0, -0.1]]) {
    const m = new THREE.Mesh(palletGeo, woodMat); m.position.set(px, 0, pz); m.rotation.y = pry; m.castShadow = true; m.receiveShadow = true; g.add(m);
    m.userData.noMerge = true;
    addProp(res, 'wood', px, 0.075, pz, 0.62, 0.075, 0.52, { ry: pry, hp: 20, points: 60, visual: m, breakMat: woodMat, debris: { w: 1.25, h: 0.14, d: 1.05, count: 4, flat: true, matType: 'wood' }, label: '파렛트' });
  }
  // red barrier blocks near shack — v2.1: 파괴 가능 소품
  const barrierMat = matStd(res, 0x8f3a2b, { roughness: 0.7, metalness: 0.08, envMapIntensity: 0.35 });
  for (const x of [-10.8, -9.6]) {
    const bm = box(g, barrierMat, 0.42, 0.7, 0.42, x, 0.35, 6.6, { noMerge: true });
    addProp(res, 'plastic', x, 0.35, 6.6, 0.21, 0.35, 0.21, { obstacle: true, hp: 42, points: 80, visual: bm, breakMat: barrierMat, debris: { w: 0.42, h: 0.7, d: 0.42, count: 5, matType: 'wood' }, label: '차단 블록' });
  }

  res.env = baseEnv({
    bg: null, fog: { color: 0x8a5a54, density: 0.0095 },
    hemi: { sky: 0x9aa8d8, ground: 0x4a3a34, intensity: 0.52 },
    key: { color: 0xffb070, intensity: 2.1, pos: [-18, 9, -9], target: [0, 0, 0], shadowBounds: 18, shadowFar: 80, isSun: true },
    rim: { color: 0x8fb4ff, intensity: 0.7, pos: [10, 6, 9], target: [0, 1.5, 0] },
    zones: [
      { pos: [-10.5, 4.8, -0.2], color: 0xffcf8a, intensity: 36, distance: 22 },
      { pos: [10.5, 4.8, -0.2], color: 0xffcf8a, intensity: 36, distance: 22 },
      { pos: [0, 3.4, -7.6], color: 0xfff0d8, intensity: 34, distance: 20 },
    ],
    spot: { color: 0, intensity: 0, pos: [0, 10, 0], target: [0, 0, 0], angle: 0.8, penumbra: 0.6, distance: 20 },
    envInt: 0.36, exposure: 1.02,
    dim: { keyMul: 1, hemiMul: 0.6, envMul: 0.5, exposureMul: 0.95 },
  });
  res.spawn = { x: 0, z: 8.8, yaw: 0, pitch: -0.03 };
  res.bounds = { minX: -13.3, maxX: 13.3, minZ: -11.2, maxZ: 11.2 };
  res.menuCam = { cx: 0, cz: -1.5, r: 12.5, height: 4.6, lookY: 1.6 };
  res.H = 8; res.hw = hw; res.hd = hd;
}

// ============================================================
// 5. 도심 야외 상가 거리 (야외) — 밤하늘·아스팔트 도로·쇼윈도·네온 간판·가로등·버스정류장·카페
// ============================================================
function buildCity(res) {
  const { group: g, assets } = res;
  const T = assets.textures, L = res.texLib;
  const hw = 13, hd = 10, W = hw * 2, D = hd * 2;

  // night sky dome with stars
  addSky(res, skyMat(0x04070f, 0x131c38, 0x2a2a44, [0.4, 0.55, -0.5], 0x8a9ad8, 1));

  // ground: asphalt road (z -3..4.2) + concrete sidewalks
  const roadMat = matTex(res, L.repeat(L.asphalt(), 10, 3), { roughness: 0.9, metalness: 0.03, envMapIntensity: 0.35 });
  box(g, roadMat, W, 0.2, 7.4, 0, -0.1, 0.6, { cast: false });
  const walkMat = matTex(res, L.repeat(L.plaster('#6f7278'), 6, 2), { roughness: 0.88, metalness: 0.02, envMapIntensity: 0.3 });
  box(g, walkMat, W, 0.2, 3.2, 0, -0.1, -5.2, { cast: false });   // shop side sidewalk
  box(g, walkMat, W, 0.2, 5.8, 0, -0.1, 7.1, { cast: false });    // player side sidewalk
  // curbs
  const curbMat = matStd(res, 0x8a8d92, { roughness: 0.85, metalness: 0.02, envMapIntensity: 0.3 });
  box(g, curbMat, W, 0.06, 0.16, 0, 0.03, -3.1, { cast: false });
  box(g, curbMat, W, 0.06, 0.16, 0, 0.03, 4.3, { cast: false });
  // road markings: center dashes + crosswalk
  const paint = matTex(res, L.repeat(L.lanePaint(), 1, 1), { roughness: 0.8, metalness: 0.02, envMapIntensity: 0.3 });
  for (let i = -7; i <= 7; i++) box(g, paint, 1.5, 0.02, 0.16, i * 1.85, 0.022, 0.6, { cast: false });
  for (let i = 0; i < 6; i++) box(g, paint, 0.45, 0.02, 3.6, -0.4 + i * 0.85, 0.022, 0.6, { cast: false });

  // physics: ground + boundaries + building rows
  addBlock(res, hw + 1, 0.25, hd + 1, 0, -0.25, 0);
  // v2.1(G-3/G-4): 상가 파사드·뒤 건물 — 실제 위치에 반응 콜라이더(소리·데칼·히트마커)
  addProp(res, 'concrete', 0, 5, -6.0, hw + 1, 5, 0.5, { label: '상가 파사드' }); // front face z=-5.5
  addProp(res, 'concrete', 0, 4, 10.4, hw + 1, 4, 0.25, { label: '뒤 건물' });   // visual front z=10.15과 일치(기존 0.3m 앞 허공)
  addBlock(res, 0.5, 5, hd + 1, -hw - 0.2, 5, 0);
  addBlock(res, 0.5, 5, hd + 1, hw + 0.2, 5, 0);

  // shop-side buildings: 4 blocks with facade texture (lit windows at night)
  const facadeMats = [1, 2, 3, 4].map((seed) => {
    const f = L.facade(seed);
    return matTex(res, L.repeat(f.map, 2.4, 1.6), {
      roughness: 0.8, metalness: 0.1, envMapIntensity: 0.3,
      emissive: 0xffffff, emissiveMap: L.repeat(f.emissiveMap, 2.4, 1.6), emissiveIntensity: 1.15,
    });
  });
  const buildingDefs = [
    { x: -9.7, w: 6.4, h: 8.2, mat: facadeMats[0] }, { x: -3.2, w: 6.2, h: 10.2, mat: facadeMats[1] },
    { x: 3.0, w: 6.2, h: 7.2, mat: facadeMats[2] }, { x: 9.6, w: 6.6, h: 9.2, mat: facadeMats[3] },
  ];
  const darkBase = matStd(res, 0x23272e, { roughness: 0.7, metalness: 0.2, envMapIntensity: 0.4 });
  for (const b of buildingDefs) {
    // upper facade (floor 2+), y from 4.1 to h; ground floor is a dark shopfront band
    const gh = 4.1;
    box(g, b.mat, b.w, b.h - gh, 0.5, b.x, gh + (b.h - gh) / 2, -5.8, { cast: false });
    box(g, darkBase, b.w, gh, 0.5, b.x, gh / 2, -5.8, { cast: false });
    // roof parapet
    box(g, darkBase, b.w + 0.2, 0.25, 0.7, b.x, b.h + 0.12, -5.8, { cast: false });
  }
  // shopfront fascia boards (sign band) + awnings
  const fasciaMat = matStd(res, 0x15171c, { roughness: 0.5, metalness: 0.3, envMapIntensity: 0.5 });
  const awningA = matStd(res, 0x8a2f3c, { roughness: 0.75, metalness: 0.02, envMapIntensity: 0.3 });
  const awningB = matStd(res, 0x24557a, { roughness: 0.75, metalness: 0.02, envMapIntensity: 0.3 });
  const awningC = matStd(res, 0x2a6a4e, { roughness: 0.75, metalness: 0.02, envMapIntensity: 0.3 });
  for (const [fx, fw, aw] of [[-9.7, 6.0, awningA], [-3.2, 5.8, awningB], [3.0, 5.8, awningC], [9.6, 6.0, awningA]]) {
    // v2.1: 간판 밴드·차양 — 콜라이더 없이 관통하던 소품 → 파괴 가능 소품(visual 분리)
    const fsm = box(g, fasciaMat, fw, 0.9, 0.16, fx, 3.9, -5.45, { cast: false, noMerge: true });
    addProp(res, 'metal', fx, 3.9, -5.45, fw / 2, 0.45, 0.08, { hp: 70, points: 150, visual: fsm, breakMat: fasciaMat, debris: { w: fw, h: 0.9, d: 0.16, count: 7, flat: true, matType: 'metal' }, label: '간판 밴드' });
    const awm = box(g, aw, fw - 0.3, 0.08, 0.9, fx, 3.15, -5.05, { rx: 0.22, cast: false, noMerge: true });
    addProp(res, 'fabric', fx, 3.15, -5.05, (fw - 0.3) / 2, 0.12, 0.45, { hp: 18, points: 90, visual: awm, breakMat: aw, debris: { w: fw - 0.3, h: 0.08, d: 0.9, count: 6, flat: true, matType: 'fabric' }, label: '차양' });
  }
  // window frames (static) for the 4 shop windows — v2.1(G-11): 겹쳤던 창 2개(-3.3/-1.3)를 상가별 중앙 1개씩으로 정렬
  const winFrames = [[-9.7, 2.0], [-3.2, 2.0], [3.0, 2.0], [9.6, 2.0]];
  const wfMat = matStd(res, 0x14161a, { roughness: 0.4, metalness: 0.7, envMapIntensity: 0.6 });
  for (const [wx] of winFrames) {
    box(g, wfMat, 2.8, 0.1, 0.14, wx, 3.36, -5.5, { cast: false });
    box(g, wfMat, 2.8, 0.12, 0.14, wx, 0.4, -5.5, { cast: false });
    for (const sx of [-1.36, 1.36]) box(g, wfMat, 0.1, 3.0, 0.14, wx + sx, 1.88, -5.5, { cast: false });
    // dark shop interior panel behind glass (so breaking glass reveals a dark recess)
    box(g, darkBase, 2.66, 2.86, 0.06, wx, 1.88, -5.62, { cast: false });
    // v2.1: 쇼윈도 프레임 콜라이더
    addProp(res, 'metal', wx, 3.36, -5.5, 1.4, 0.05, 0.07, { label: '쇼윈도 프레임' });
    addProp(res, 'metal', wx, 0.4, -5.5, 1.4, 0.06, 0.07, { label: '쇼윈도 프레임' });
    for (const sx of [-1.36, 1.36]) addProp(res, 'metal', wx + sx, 1.88, -5.5, 0.05, 1.5, 0.07, { label: '쇼윈도 프레임' });
  }
  // behind-player buildings (simpler, darker)
  const backMat = matTex(res, L.repeat(facadeMats[1].map || facadeMats[1].map, 1, 1), { roughness: 0.85, metalness: 0.05, envMapIntensity: 0.2 });
  box(g, backMat, W, 8, 0.5, 0, 4, 10.4, { cast: false });

  // street lamps (4 fixtures): pole static + arm + housing; emissive head fixture
  const poleMat = matStd(res, 0x24282e, { roughness: 0.42, metalness: 0.78, envMapIntensity: 0.6 });
  const lampDefs = [
    { x: -8.4, z: 4.75, zone: 0, dir: -1 }, { x: -1.6, z: -3.55, zone: 1, dir: 1 },
    { x: 4.8, z: 4.75, zone: 2, dir: -1 }, { x: 9.2, z: -3.55, zone: 2, dir: 1 },
  ];
  for (const d of lampDefs) {
    cyl(g, poleMat, 0.07, 0.1, 4.9, 10, d.x, 2.45, d.z);
    box(g, poleMat, 0.85, 0.07, 0.07, d.x, 4.86, d.z + d.dir * 0.4, { cast: false });
    box(g, poleMat, 0.55, 0.09, 0.28, d.x, 4.8, d.z + d.dir * 0.78, { cast: false });
    res.lights.push({ kind: 'street', pos: [d.x, 4.71, d.z + d.dir * 0.78], zone: d.zone, color: 0xffd49a, cssColor: '#ffd49a', base: 3.6, glowSize: 2.5, hp: 14 });
    addProp(res, 'metal', d.x, 2.45, d.z, 0.13, 2.45, 0.13, { obstacle: true, label: '가로등 기둥' });
    addProp(res, 'metal', d.x, 4.86, d.z + d.dir * 0.4, 0.42, 0.035, 0.035, { label: '가로등 암' });
  }
  // neon signs (3 fixtures on fascia): 카페 / 분식 / 편의점
  res.lights.push({ kind: 'neon', pos: [-9.7, 4.55, -5.3], rotY: 0, w: 2.8, h: 0.82, text: '카페', cssColor: '#ff4fa3', zone: 0, glowSize: 3.4, hp: 10 });
  res.lights.push({ kind: 'neon', pos: [-2.2, 4.55, -5.3], rotY: 0, w: 2.6, h: 0.82, text: '분식', cssColor: '#ffb23e', zone: 1, glowSize: 3.2, hp: 10 });
  res.lights.push({ kind: 'neon', pos: [5.1, 4.55, -5.3], rotY: 0, w: 3.4, h: 0.82, text: '24시 편의점', cssColor: '#4fe3ff', zone: 2, glowSize: 3.8, hp: 12 });
  // neon backing boards (static dark)
  for (const [nx, nw] of [[-9.7, 3.0], [-2.2, 2.8], [5.1, 3.6]]) box(g, fasciaMat, nw, 1.0, 0.06, nx, 4.55, -5.44, { cast: false });

  // bus stop shelter (player side, x=3.8 z=6.4): static roof/posts + 2 glass panes + bench
  const bsX = 3.8, bsZ = 6.4;
  const bsMat = matStd(res, 0x2c3138, { roughness: 0.4, metalness: 0.7, envMapIntensity: 0.6 });
  for (const sx of [-1.7, 1.7]) { box(g, bsMat, 0.09, 2.3, 0.09, bsX + sx, 1.15, bsZ - 0.55); }
  box(g, bsMat, 4.0, 0.09, 1.5, bsX, 2.34, bsZ - 0.1, { cast: false });
  // shelter roof collider (top) — v2.1: 반응 소품
  addProp(res, 'metal', bsX, 2.34, bsZ - 0.1, 2.0, 0.05, 0.75, { label: '버스정류장 지붕' });
  for (const sx of [-1.7, 1.7]) addProp(res, 'metal', bsX + sx, 1.15, bsZ - 0.55, 0.06, 1.15, 0.06, { obstacle: true, label: '버스정류장 기둥' });

  // cafe tables (static) + umbrella
  const tableTop = matStd(res, 0xe2dfd8, { roughness: 0.45, metalness: 0.1, envMapIntensity: 0.5 });
  const tableLeg = matStd(res, 0x2a2e34, { roughness: 0.45, metalness: 0.75, envMapIntensity: 0.6 });
  const cafeTables = [{ x: -4.6, z: 6.4 }, { x: 8.2, z: 6.2 }];
  for (const t of cafeTables) {
    cyl(g, tableTop, 0.55, 0.55, 0.05, 16, t.x, 0.76, t.z);
    cyl(g, tableLeg, 0.05, 0.05, 0.74, 10, t.x, 0.38, t.z);
    cyl(g, tableLeg, 0.3, 0.32, 0.04, 14, t.x, 0.02, t.z);
    cyl(g, tableLeg, 0.025, 0.025, 1.7, 8, t.x, 1.65, t.z, { cast: false });
    // umbrella (cone) — v2.1: 파괴 가능 소품
    const umMat = matStd(res, 0xb23a48, { roughness: 0.8, envMapIntensity: 0.3 });
    const um = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.42, 12), umMat);
    um.position.set(t.x, 2.62, t.z); um.castShadow = true; um.userData.noMerge = true; g.add(um);
    addProp(res, 'fabric', t.x, 2.5, t.z, 0.5, 0.22, 0.5, { hp: 14, points: 60, visual: um, breakMat: umMat, debris: { w: 1.1, h: 0.4, d: 1.1, count: 5, flat: true, matType: 'fabric' }, label: '파라솔' });
    addTable(res, t.x, t.z, 1.1, 1.1, 0.78, 'metal');
  }
  // trash bins — v2.1: 파괴 가능 소품
  for (const [bx, bz] of [[-11.5, 5.6], [11.4, 5.4]]) {
    const bm = cyl(g, bsMat, 0.26, 0.22, 0.85, 12, bx, 0.425, bz);
    bm.userData.noMerge = true;
    addProp(res, 'metal', bx, 0.43, bz, 0.26, 0.43, 0.26, { obstacle: true, hp: 38, points: 70, visual: bm, breakMat: bsMat, debris: { w: 0.46, h: 0.85, d: 0.46, count: 5, matType: 'metal' }, label: '쓰레기통' });
  }
  // fire hydrant — v2.1: 파괴 가능 소품
  const hydMat = matStd(res, 0xb83227, { roughness: 0.5, metalness: 0.3, envMapIntensity: 0.5 });
  const hydV = new THREE.Group(); g.add(hydV);
  cyl(hydV, hydMat, 0.11, 0.13, 0.62, 10, 11.2, 0.31, 4.9);
  cyl(hydV, hydMat, 0.14, 0.14, 0.08, 10, 11.2, 0.66, 4.9);
  bakePropVisual(hydV);
  addProp(res, 'metal', 11.2, 0.35, 4.9, 0.14, 0.35, 0.14, { obstacle: true, hp: 42, points: 90, visual: hydV, breakMat: hydMat, debris: { w: 0.26, h: 0.7, d: 0.26, count: 4, matType: 'metal' }, label: '소화전' });

  res.layout = [
    // big shop windows (4) on facade front z=-5.4 — v2.1(G-11): 상가별 중앙 1개씩(겹침 제거)
    { type: 'glass_shop', x: -9.7, y: 0.8, z: -5.38, rotY: 0 },
    { type: 'glass_shop', x: -3.2, y: 0.8, z: -5.38, rotY: 0 },
    { type: 'glass_shop', x: 3.0, y: 0.8, z: -5.38, rotY: 0 },
    { type: 'glass_shop', x: 9.6, y: 0.8, z: -5.38, rotY: 0 },
    // bus stop shelter glass panes (1.6 x 1.6 → glass_pane 1.2x1.6, placed side by side at back of shelter)
    { type: 'glass_pane', x: bsX - 0.75, y: 0.5, z: bsZ - 0.55, rotY: 0 },
    { type: 'glass_pane', x: bsX + 0.75, y: 0.5, z: bsZ - 0.55, rotY: 0 },
    // bus stop bench
    { type: 'bench', x: bsX, y: 0, z: bsZ + 0.1, rotY: 0 },
    // cafe chairs around the two tables
    { type: 'chair', x: -4.6, y: 0, z: 5.55, rotY: 0.15 },
    { type: 'chair', x: -4.6, y: 0, z: 7.25, rotY: Math.PI + 0.1 },
    { type: 'chair', x: 8.2, y: 0, z: 5.4, rotY: 0.2 },
    { type: 'chair', x: 8.2, y: 0, z: 7.05, rotY: Math.PI - 0.15 },
    // planters along sidewalk / near shops
    { type: 'planter', x: -7.4, z: 4.85 },
    { type: 'planter', x: -1.9, z: 4.85 },
    { type: 'planter', x: 6.6, z: -3.6 },
    // benches
    { type: 'bench', x: -9.4, z: 5.0, rotY: 0 },
    { type: 'bench', x: 9.6, z: -3.7, rotY: 0 },
    // crates near shop doorway + bottles on cafe table
    { type: 'crate', size: 0.75, x: -6.6, z: -4.3, rotY: 0.08 },
    { type: 'crate', size: 0.75, x: -6.65, y: 0.75, z: -4.3, rotY: 0.3 },
    { type: 'bottle', variant: 0, x: -4.75, y: 0.78, z: 6.35 },
    { type: 'bottle', variant: 2, x: -4.42, y: 0.78, z: 6.52 },
    // a planter near shop
    { type: 'planter', x: 1.6, z: -4.35 },
  ];

  res.env = baseEnv({
    bg: null, fog: { color: 0x0a1020, density: 0.011 },
    hemi: { sky: 0x3a4a7a, ground: 0x181a22, intensity: 0.5 },
    key: { color: 0x9fb4e8, intensity: 0.62, pos: [-9, 16, -7], target: [0, 0, 0], shadowBounds: 17, shadowFar: 70, isSun: true },
    rim: { color: 0xffb070, intensity: 0.5, pos: [8, 6, 8], target: [0, 1.5, 0] },
    zones: [
      { pos: [-8.4, 4.4, 1.0], color: 0xffd49a, intensity: 32, distance: 20 },
      { pos: [-1.6, 4.4, 0.6], color: 0xffc6a0, intensity: 32, distance: 20 },
      { pos: [6.8, 4.4, 0.8], color: 0xffd49a, intensity: 32, distance: 20 },
    ],
    spot: { color: 0, intensity: 0, pos: [0, 8, 0], target: [0, 0, 0], angle: 0.8, penumbra: 0.6, distance: 20 },
    envInt: 0.22, exposure: 1.05,
    dim: { keyMul: 1, hemiMul: 0.62, envMul: 0.55, exposureMul: 0.92 },
  });
  res.spawn = { x: 0, z: 8.2, yaw: 0, pitch: -0.02 };
  res.bounds = { minX: -12.3, maxX: 12.3, minZ: -5.1, maxZ: 9.3 };
  res.menuCam = { cx: 0, cz: 1.0, r: 9.6, height: 3.4, lookY: 1.9 };
  res.H = 12; res.hw = hw; res.hd = hd;
}

// ============================================================
// 메타데이터 + 빌드 디스패치
// ============================================================
export const STAGE_LIST = [
  { id: 'warehouse', num: 1, name: '산업 창고', short: '창고', icon: '🏭', indoor: true, lights: 6, desc: '천장 형광등 6개 · 선반·상자·가스통·드럼통', hint: '천장 형광등을 쏘아 끄면 창고가 점점 어두워진다' },
  { id: 'office', num: 2, name: '오피스 사무실', short: '오피스', icon: '🏢', indoor: true, lights: 6, desc: '천장 LED 그리드 6개 · 유리 파티션·모니터·의자', hint: '유리 파티션과 모니터·책상을 부수고 사무실 불을 끈다' },
  { id: 'gallery', num: 3, name: '갤러리 쇼룸', short: '갤러리', icon: '🖼️', indoor: true, lights: 6, desc: '스포트라이트 6개 · 대리석 받침·유리 진열장·도자기', hint: '유리 진열장과 대리석 받침을 무너뜨리고 조명을 꺼라' },
  { id: 'yard', num: 4, name: '야외 건설·부두 야드', short: '야드', icon: '🏗️', indoor: false, lights: 6, desc: '노을 야드 · 가로등·투광등 6개 · 컨테이너·블록 탑·드럼통', hint: '가로등을 끄고 시멘트 블록 탑과 연쇄 폭발을 터뜨려라' },
  { id: 'city', num: 5, name: '도심 상가 거리', short: '도심', icon: '🌃', indoor: false, lights: 7, desc: '야간 거리 · 네온 간판·가로등 7개 · 쇼윈도·버스정류장', hint: '네온 간판과 가로등을 끄고 통유리 쇼윈도를 깨부숴라' },
];

const BUILDERS = { warehouse: buildWarehouse, office: buildOffice, gallery: buildGallery, yard: buildYard, city: buildCity };

/** 스테이지 장면(정적 메쉬 + 레이아웃 + 조명 정의 + 물리 콜라이더 + 환경) 생성 */
export function buildStage(ctx, id) {
  const meta = STAGE_LIST.find((s) => s.id === id) || STAGE_LIST[0];
  const texLib = new TexLib();
  const res = {
    meta, id: meta.id, group: new THREE.Group(), texLib, assets: ctx.assets,
    materials: new Set(), geometries: new Set(),
    colliders: [], obstacles: [], tables: [], layout: [], lights: [], props: [],
    env: null, spawn: null, bounds: null, menuCam: null,
  };
  res.group.name = 'stage_' + meta.id;
  ctx.scene.add(res.group);
  BUILDERS[meta.id](res);
  const mergeStats = mergeStatics(res.group);
  res.mergeStats = mergeStats;
  return res;
}

export function disposeStage(ctx, stage) {
  if (!stage) return;
  ctx.scene.remove(stage.group);
  stage.group.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLine) {
      if (o.geometry && !o.userData.sharedGeo) { try { o.geometry.dispose(); } catch (e) { /* noop */ } }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && !m.userData.sharedMat) { try { m.dispose(); } catch (e) { /* noop */ } }
    }
  });
  for (const m of stage.materials) { try { m.dispose(); } catch (e) { /* noop */ } }
  for (const g of stage.geometries) { try { g.dispose(); } catch (e) { /* noop */ } }
  if (stage.texLib) stage.texLib.dispose();
}
