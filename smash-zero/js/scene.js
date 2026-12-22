// ============================================================
// SMASH ZERO — renderer, environment (HDRI IBL), room, lights, post
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ROOM, QUALITY, TABLES, CAMERA } from './config.js';

// ------------------------------------------------------------
// Camera FOV: 세로(포트레이트)에서도 수평 FOV를 최소한 확보 (P0-1)
// vFOV = 2 * atan(tan(targetHFOV/2) / aspect), 상한 maxVFov
// ------------------------------------------------------------
export function computeWorldFov(aspect) {
  const base = THREE.MathUtils.degToRad(CAMERA.baseVFov);
  const minV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAMERA.minHFov) / 2) / Math.max(0.01, aspect));
  const vRad = Math.min(THREE.MathUtils.degToRad(CAMERA.maxVFov), Math.max(base, minV));
  return THREE.MathUtils.radToDeg(vRad);
}

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

export async function setupEnvironment(ctx) {
  const { renderer, scene, assets } = ctx;
  const hdr = assets.hdri;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(hdr);
  scene.environment = rt.texture;
  scene.environmentIntensity = QUALITY[ctx.quality].lights.env;
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.FogExp2(0x0d1117, 0.0085);
  hdr.dispose();
  pmrem.dispose();
}

// ---------- helpers ----------
function texRepeat(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

function pbrMaterial(texSet, rx, ry, opts = {}) {
  const { tint = 0xffffff, normalStrength = 1, roughness = 1, metalness = 1, envMapIntensity = 1, ao = true } = opts;
  const map = texRepeat(texSet.map, rx, ry);
  const arm = texRepeat(texSet.arm, rx, ry);
  const nor = texRepeat(texSet.normal, rx, ry);
  return new THREE.MeshStandardMaterial({
    map, normalMap: nor, normalScale: new THREE.Vector2(normalStrength, normalStrength),
    roughnessMap: arm, metalnessMap: arm, aoMap: ao ? arm : null,
    roughness, metalness, color: tint, envMapIntensity,
  });
}

function makeCanvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// 금속 롤업 셔터용 프로시저럴 슬랫 텍스처 (P1-5): 주황 나무 블라인드 느낌 제거
function makeShutterTextures() {
  const map = makeCanvasTexture(256, 512, (g, W, H) => {
    g.fillStyle = '#586572'; g.fillRect(0, 0, W, H);
    const slatH = 24;
    for (let y = 0; y < H; y += slatH) {
      const grd = g.createLinearGradient(0, y, 0, y + slatH);
      grd.addColorStop(0.0, '#8c9bab');
      grd.addColorStop(0.16, '#6d7c8c');
      grd.addColorStop(0.55, '#4c5866');
      grd.addColorStop(0.82, '#2c3540');
      grd.addColorStop(0.94, '#7d8c9a');
      grd.addColorStop(1.0, '#9fadb9');
      g.fillStyle = grd; g.fillRect(0, y, W, slatH);
      // slat seam shadow + rivets
      g.fillStyle = 'rgba(12,16,20,0.65)'; g.fillRect(0, y + slatH - 2, W, 2);
      g.fillStyle = 'rgba(20,26,32,0.5)';
      for (let x = 32; x < W; x += 64) { g.beginPath(); g.arc(x, y + slatH * 0.5, 2.1, 0, Math.PI * 2); g.fill(); }
    }
    // grime / vertical wear streaks
    for (let i = 0; i < 80; i++) {
      const a = 0.04 + Math.random() * 0.08;
      g.fillStyle = `rgba(${18 + Math.random() * 30},${24 + Math.random() * 30},${30 + Math.random() * 34},${a})`;
      g.fillRect(Math.random() * W, 0, 1 + Math.random() * 8, H);
    }
    // bottom rubber seal
    g.fillStyle = '#171b20'; g.fillRect(0, H - 12, W, 12);
  });
  const bump = makeCanvasTexture(256, 256, (g, W, H) => {
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 12) {
      g.fillStyle = '#dcdcdc'; g.fillRect(0, y, W, 3);
      g.fillStyle = '#303030'; g.fillRect(0, y + 8, W, 3);
    }
  }, false);
  return { map, bump };
}

// 노란/검정 해저드 스트라이프 (바닥 경고선·벽 하단)
function makeHazardTexture() {
  const t = makeCanvasTexture(128, 128, (g, W, H) => {
    g.fillStyle = '#d9a514'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#17181a'; g.lineWidth = 22;
    for (let k = -H; k < W + H; k += 44) {
      g.beginPath(); g.moveTo(k, H); g.lineTo(k + H, 0); g.stroke();
    }
    // scuffs
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(30,28,24,${0.05 + Math.random() * 0.12})`;
      g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 14, 1 + Math.random() * 3);
    }
  });
  return t;
}

// 벽면 구역 마킹 (A/B/C) — 스텐실 페인트 느낌
function makeZoneTexture(letter) {
  return makeCanvasTexture(256, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(236,228,204,0.86)';
    g.fillStyle = 'rgba(236,228,204,0.9)';
    g.lineWidth = 9;
    g.beginPath(); g.arc(W / 2, H / 2 - 6, 94, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3;
    g.beginPath(); g.arc(W / 2, H / 2 - 6, 106, 0.2, 2.6); g.stroke();
    g.font = '900 132px "Arial Black", "Liberation Sans", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(letter, W / 2, H / 2 + 2);
    g.font = '800 24px "Liberation Sans", sans-serif';
    g.fillText('ZONE', W / 2, H / 2 + 82);
    // worn paint chipping
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(0,0,0,${0.35 + Math.random() * 0.5})`;
      g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 0.8 + Math.random() * 3.4, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  });
}

function makeWarningSignTexture(text = 'CAUTION') {
  return makeCanvasTexture(256, 128, (g, W, H) => {
    g.fillStyle = '#d9a514'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#17181a'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
    g.fillStyle = '#17181a'; g.font = '900 42px "Arial Black", "Liberation Sans", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 2);
  });
}

// 같은 재질의 정적 소품 메쉬를 하나로 병합해 draw call을 줄인다 (P1-9)
function mergeRoomStatics(room) {
  room.updateMatrixWorld(true);
  const groups = new Map();
  const toRemove = [];
  room.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    const geo = o.geometry;
    if (!geo || !geo.attributes.position || !geo.attributes.normal || !geo.attributes.uv) return;
    const key = o.material.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    let g = groups.get(key);
    if (!g) { g = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geoms: [] }; groups.set(key, g); }
    const cg = geo.clone();
    cg.applyMatrix4(o.matrixWorld);
    const ng = cg.index ? cg.toNonIndexed() : cg;
    if (ng !== cg) cg.dispose();
    g.geoms.push(ng);
    toRemove.push(o);
  });
  for (const o of toRemove) { if (o.parent) o.parent.remove(o); }
  let mergedCount = 0;
  for (const g of groups.values()) {
    if (!g.geoms.length) continue;
    let geom = null;
    if (g.geoms.length === 1) geom = g.geoms[0];
    else {
      geom = BufferGeometryUtils.mergeGeometries(g.geoms, false);
      if (geom) g.geoms.forEach((x) => x.dispose());
    }
    if (!geom) continue;
    const m = new THREE.Mesh(geom, g.mat);
    m.castShadow = g.cast; m.receiveShadow = g.receive;
    m.name = 'static_merged';
    room.add(m); mergedCount++;
  }
  return { mergedGroups: mergedCount, sources: toRemove.length };
}

export function buildRoom(ctx) {
  const { scene, assets } = ctx;
  const T = assets.textures;
  const room = new THREE.Group();
  room.name = 'room';
  scene.add(room);
  ctx.room = room;

  const W = ROOM.hw * 2, D = ROOM.hd * 2, H = ROOM.h;

  // ---- floor ----
  const floorMat = pbrMaterial(T.floor, W / 2.6, D / 2.6, { tint: 0xaaa69e, normalStrength: 1.1, envMapIntensity: 0.72 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), floorMat);
  floor.position.set(0, -0.1, 0);
  floor.receiveShadow = true;
  room.add(floor);
  ctx.floorMat = floorMat;

  // ---- ceiling (밝기 개선) ----
  const ceilMat = pbrMaterial(T.wall, W / 3.2, D / 3.2, { tint: 0x555c66, envMapIntensity: 0.6 });
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), ceilMat);
  ceil.position.set(0, H + 0.1, 0);
  room.add(ceil);

  // ---- walls ----
  const wallMatX = pbrMaterial(T.wall, D / 3.2, H / 3.2, { tint: 0xaaa49b, normalStrength: 1.25, envMapIntensity: 0.72 });
  const wallMatZ = pbrMaterial(T.wall, W / 3.2, H / 3.2, { tint: 0xaaa49b, normalStrength: 1.25, envMapIntensity: 0.72 });
  const wallGeoX = new THREE.BoxGeometry(0.3, H, D);
  const wallGeoZ = new THREE.BoxGeometry(W, H, 0.3);
  const mkWall = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; room.add(m); return m; };
  mkWall(wallGeoX, wallMatX, -ROOM.hw - 0.15, H / 2, 0);
  mkWall(wallGeoX, wallMatX, ROOM.hw + 0.15, H / 2, 0);
  mkWall(wallGeoZ, wallMatZ, 0, H / 2, ROOM.hd + 0.15);
  mkWall(wallGeoZ, wallMatZ, 0, H / 2, -ROOM.hd - 0.15);

  // ---- steel ceiling beams & columns trusses ----
  const steelMat = pbrMaterial(T.metal, 2, 0.6, { tint: 0x4b525c, normalStrength: 0.9, envMapIntensity: 0.85 });
  const beamGeoZ = new THREE.BoxGeometry(W, 0.3, 0.16);
  for (const z of [-6.4, -2.2, 2.0, 6.2]) {
    const b = new THREE.Mesh(beamGeoZ, steelMat);
    b.position.set(0, H - 0.22, z); b.castShadow = false; room.add(b);
  }
  const beamGeoX = new THREE.BoxGeometry(0.16, 0.22, D);
  for (const x of [-5.2, 5.2]) {
    const b = new THREE.Mesh(beamGeoX, steelMat);
    b.position.set(x, H - 0.32, 0); room.add(b);
  }

  // ---- roller shutter door (center of back wall) — 차가운 금속 롤업 셔터 ----
  const shutTex = makeShutterTextures();
  shutTex.map.repeat.set(1, 1);
  shutTex.bump.repeat.set(2, 2);
  const shutterMat = new THREE.MeshStandardMaterial({
    map: shutTex.map, bumpMap: shutTex.bump, bumpScale: 0.035,
    color: 0xc4d0dc, metalness: 0.72, roughness: 0.4, envMapIntensity: 1.05,
  });
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.8, 0.09), shutterMat);
  shutter.position.set(0, 1.9, -ROOM.hd + 0.06);
  shutter.receiveShadow = true;
  room.add(shutter);
  const shutterHousing = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.26, 0.24), shutterMat);
  shutterHousing.position.set(0, 3.96, -ROOM.hd + 0.12);
  room.add(shutterHousing);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.8, roughness: 0.42 });
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.0, 0.16), frameMat);
    post.position.set(s * 1.0, 2.0, -ROOM.hd + 0.08); room.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 0.18), frameMat);
  lintel.position.set(0, 4.12, -ROOM.hd + 0.08); room.add(lintel);

  // ---- ceiling lamp fixtures (emissive for bloom) + 행잉 로드/트러스 (P1-5) ----
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffe8c8, emissiveIntensity: 3.4, roughness: 0.4 });
  const lampFrameMat = new THREE.MeshStandardMaterial({ color: 0x262a30, metalness: 0.7, roughness: 0.5 });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.8, roughness: 0.45 });
  const lampPositions = [[-5.5, -4.4], [0, -4.4], [5.5, -4.4], [-5.5, 2.6], [0, 2.6], [5.5, 2.6]];
  ctx.lamps = [];
  const rodGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.5, 8);
  const plateGeo = new THREE.BoxGeometry(0.16, 0.04, 0.16);
  const trussGeo = new THREE.BoxGeometry(2.04, 0.045, 0.07);
  for (const [x, z] of lampPositions) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.5), lampFrameMat);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 0.34), lampMat);
    tube.position.y = -0.05;
    g.add(frame, tube);
    // two hanging rods + ceiling plates + crossbar truss so the lamp never floats
    for (const sx of [-0.72, 0.72]) {
      const rod = new THREE.Mesh(rodGeo, rodMat);
      rod.position.set(sx, 0.29, 0); g.add(rod);
      const plate = new THREE.Mesh(plateGeo, rodMat);
      plate.position.set(sx, 0.52, 0); g.add(plate);
    }
    const truss = new THREE.Mesh(trussGeo, rodMat);
    truss.position.set(0, 0.14, 0); g.add(truss);
    // small cable loop
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 6), rodMat);
    wire.position.set(0.0, 0.33, 0.05); wire.rotation.z = 0.22; g.add(wire);
    g.position.set(x, H - 0.52, z);
    room.add(g);
    ctx.lamps.push(g);
  }

  // ---- floor hazard border + wall hazard strips + zone markings (P1-5) ----
  const hazardTex = makeHazardTexture();
  const hazardMat = (rx, ry) => {
    const m = new THREE.MeshStandardMaterial({
      map: texRepeat(hazardTex, rx, ry), roughness: 0.82, metalness: 0.05, envMapIntensity: 0.45,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    return m;
  };
  // central destruction zone: x [-3.4, 3.2], z [-2.2, 1.4]
  const zx0 = -3.4, zx1 = 3.2, zz0 = -2.2, zz1 = 1.4, hw = 0.15;
  const strip = (w, d, x, z, rx, ry, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hazardMat(rx, ry));
    m.rotation.x = -Math.PI / 2; m.rotation.z = rotY;
    m.position.set(x, 0.006, z);
    m.receiveShadow = true;
    room.add(m);
  };
  strip(zx1 - zx0 + hw, hw, (zx0 + zx1) / 2, zz1 + hw / 2, 12, 0.5);
  strip(zx1 - zx0 + hw, hw, (zx0 + zx1) / 2, zz0 - hw / 2, 12, 0.5);
  strip(hw, zz1 - zz0 + hw * 2, zx0 - hw / 2, (zz0 + zz1) / 2, 0.5, 6.5);
  strip(hw, zz1 - zz0 + hw * 2, zx1 + hw / 2, (zz0 + zz1) / 2, 0.5, 6.5);
  // safety lane in front of the roller shutter
  strip(2.4, 0.12, 0, -ROOM.hd + 0.62, 6, 0.5);
  // wall base hazard bands
  const bandBackL = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.2, 0.025), hazardMat(10, 1));
  bandBackL.position.set(-5.6, 0.14, -ROOM.hd + 0.02); room.add(bandBackL);
  const bandBackR = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.2, 0.025), hazardMat(10, 1));
  bandBackR.position.set(5.6, 0.14, -ROOM.hd + 0.02); room.add(bandBackR);
  for (const sx of [-1, 1]) {
    const bandSide = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.2, D - 1.2), hazardMat(20, 1));
    bandSide.position.set(sx * (ROOM.hw - 0.02), 0.14, 0); room.add(bandSide);
  }
  // zone markings on walls (A/B/C)
  const zoneMat = (letter) => new THREE.MeshStandardMaterial({
    map: makeZoneTexture(letter), transparent: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.2,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false,
  });
  const zonePlane = (letter, w, h, x, y, z, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), zoneMat(letter));
    m.position.set(x, y, z); m.rotation.y = rotY; room.add(m); return m;
  };
  zonePlane('A', 1.5, 1.5, -ROOM.hw + 0.01, 2.7, -1.4, Math.PI / 2);
  zonePlane('B', 1.5, 1.5, ROOM.hw - 0.01, 2.7, -1.4, -Math.PI / 2);
  zonePlane('C', 1.4, 1.4, -3.3, 2.9, -ROOM.hd + 0.02, 0);
  zonePlane('C', 1.4, 1.4, 3.3, 2.9, -ROOM.hd + 0.02, 0);
  // small caution signs
  const signMat = new THREE.MeshStandardMaterial({ map: makeWarningSignTexture('CAUTION'), roughness: 0.75, metalness: 0.1, envMapIntensity: 0.4 });
  const sign = (x, y, z, rotY, w = 0.8) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), signMat);
    m.position.set(x, y, z); m.rotation.y = rotY; room.add(m); return m;
  };
  sign(-1.55, 2.15, -ROOM.hd + 0.02, 0, 0.7);
  sign(1.55, 2.15, -ROOM.hd + 0.02, 0, 0.7);
  sign(-ROOM.hw + 0.015, 2.2, 4.4, Math.PI / 2, 0.85);
  sign(ROOM.hw - 0.015, 2.2, 4.4, -Math.PI / 2, 0.85);

  // ---- low-cost static warehouse props (P1-5) ----
  const propMat = {
    wood: pbrMaterial(T.plywood, 2.2, 2.2, { tint: 0xb08a60, normalStrength: 1.0, envMapIntensity: 0.55, metalness: 0.05 }),
    concrete: pbrMaterial(T.wall, 1.2, 0.35, { tint: 0x8b8880, envMapIntensity: 0.5 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x6c7682, metalness: 0.85, roughness: 0.38, envMapIntensity: 1.0 }),
    pipeRed: new THREE.MeshStandardMaterial({ color: 0x7a2c22, metalness: 0.55, roughness: 0.5, envMapIntensity: 0.8 }),
    box: new THREE.MeshStandardMaterial({ color: 0x4b5560, metalness: 0.6, roughness: 0.48, envMapIntensity: 0.9 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x77828d, metalness: 0.55, roughness: 0.42, envMapIntensity: 0.9 }),
    ledGreen: new THREE.MeshStandardMaterial({ color: 0x0a1a0a, emissive: 0x35e07a, emissiveIntensity: 1.8 }),
    ledRed: new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xff3b2a, emissiveIntensity: 1.6 }),
  };

  // wooden pallets (merged geometry)
  const buildPallet = (w = 1.25, d = 1.05, h = 0.15) => {
    const parts = [];
    const addBox = (bw, bh, bd, x, y, z) => { const g = new THREE.BoxGeometry(bw, bh, bd); g.translate(x, y, z); parts.push(g); };
    const bh = h * 0.22, boardH = h * 0.24;
    for (const sx of [-1, 0, 1]) addBox(0.11, bh, d, sx * (w / 2 - 0.07), bh / 2, 0); // runners
    for (let i = 0; i < 6; i++) addBox(w, boardH, 0.14, 0, h - boardH / 2, -d / 2 + 0.08 + i * ((d - 0.16) / 5)); // top boards
    for (let i = 0; i < 3; i++) addBox(w * 0.96, boardH * 0.8, 0.12, 0, bh + boardH * 0.4, -d / 2 + 0.12 + i * ((d - 0.24) / 2)); // mid boards
    const geo = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    const m = new THREE.Mesh(geo, propMat.wood);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const palletSpots = [
    [-8.85, 0, -8.15, 0.06, 0],
    [-8.85, 0.15, -8.1, 0.22, 1],
    [8.75, 0, -8.12, -0.08, 0],
    [8.35, 0, 7.75, 0.12, 0],
    [8.25, 0.15, 7.82, -0.18, 1],
    [-8.8, 0, 7.8, -0.05, 0],
  ];
  for (const [x, y, z, ry] of palletSpots) {
    const p = buildPallet(x === 8.75 ? 1.2 : 1.25, 1.05);
    p.position.set(x, y, z); p.rotation.y = ry; room.add(p);
  }
  // column plinths
  for (const [x, z] of [[-6.4, -5.4], [6.4, -5.4], [-8.3, 1.4], [8.3, 1.4]]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 1.06), propMat.concrete);
    base.position.set(x, 0.08, z); base.receiveShadow = true; room.add(base);
  }
  // wall pipes
  const pipeAlong = (len, r, mat, x, y, z, axis = 'x') => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    else if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); room.add(m); return m;
  };
  pipeAlong(W - 0.6, 0.065, propMat.pipe, 0, 4.55, -ROOM.hd + 0.2, 'x');
  pipeAlong(W - 0.6, 0.045, propMat.pipeRed, 0, 4.8, -ROOM.hd + 0.24, 'x');
  pipeAlong(4.5, 0.055, propMat.pipe, 8.2, 2.25, -ROOM.hd + 0.2, 'y');
  pipeAlong(4.5, 0.05, propMat.pipe, -8.6, 2.25, -ROOM.hd + 0.2, 'y');
  pipeAlong(D - 0.8, 0.06, propMat.pipe, ROOM.hw - 0.2, 4.95, 0, 'z');
  pipeAlong(D - 0.8, 0.06, propMat.pipe, -ROOM.hw + 0.2, 4.95, 0, 'z');
  // pipe brackets
  for (const x of [-7.5, -3.2, 3.2, 7.5]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.1), propMat.box);
    br.position.set(x, 4.67, -ROOM.hd + 0.16); room.add(br);
  }
  // electrical breaker box (back wall right) + cable conduit + second box left wall
  const ebox = new THREE.Group();
  const ebody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.82, 0.16), propMat.box);
  ebox.add(ebody);
  const epanel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.68, 0.03), propMat.panel); epanel.position.z = 0.09; ebox.add(epanel);
  const led1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), propMat.ledGreen); led1.position.set(-0.15, 0.24, 0.11); ebox.add(led1);
  const led2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), propMat.ledRed); led2.position.set(-0.05, 0.24, 0.11); ebox.add(led2);
  for (let i = 0; i < 4; i++) { const sw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.025), propMat.box); sw.position.set(0.12, 0.16 - i * 0.11, 0.11); ebox.add(sw); }
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8), propMat.pipe); conduit.position.set(0.2, 0.62, 0); ebox.add(conduit);
  ebox.position.set(8.95, 2.15, -ROOM.hd + 0.12);
  room.add(ebox);
  const ebox2 = ebox.clone(true); ebox2.rotation.y = Math.PI / 2; ebox2.position.set(-ROOM.hw + 0.12, 2.3, 2.0); room.add(ebox2);

  // ---- workbenches ----
  const tableMat = pbrMaterial(T.plywood, 2.6, 0.8, { tint: 0xcdb394, normalStrength: 1.0, envMapIntensity: 0.7, metalness: 0.05 });
  const legMat = pbrMaterial(T.metal, 0.6, 0.6, { tint: 0x434a52, envMapIntensity: 0.8 });
  ctx.tables = [];
  for (const t of TABLES) {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(t.w, 0.08, t.d), tableMat);
    top.position.y = t.h - 0.04;
    top.castShadow = true; top.receiveShadow = true;
    g.add(top);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(t.w - 0.1, 0.12, t.d - 0.1), legMat);
    apron.position.y = t.h - 0.14; g.add(apron);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, t.h - 0.08, 0.09), legMat);
      leg.position.set(sx * (t.w / 2 - 0.14), (t.h - 0.08) / 2, sz * (t.d / 2 - 0.12));
      leg.castShadow = true;
      g.add(leg);
    }
    g.position.set(t.x, 0, t.z);
    room.add(g);
    ctx.tables.push(g);
  }

  // ---- lights (P1-5: 반대편 벽·천장 밝기 균형 + P1-9 라이트 정리) ----
  // 정적 메쉬 병합 (draw call 최적화)
  ctx.roomMergeStats = mergeRoomStatics(room);
  const q = QUALITY[ctx.quality].lights;
  const key = new THREE.DirectionalLight(0xfff0da, q.dir);
  key.position.set(6.5, 11.5, 7.5);
  key.target.position.set(-0.5, 0, -2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(QUALITY[ctx.quality].shadowSize, QUALITY[ctx.quality].shadowSize);
  key.shadow.camera.left = -13; key.shadow.camera.right = 13;
  key.shadow.camera.top = 13; key.shadow.camera.bottom = -13;
  key.shadow.camera.near = 1; key.shadow.camera.far = 36;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.035;
  key.shadow.radius = 2.5;
  scene.add(key, key.target);
  ctx.keyLight = key;

  // hemisphere ambient (keeps ceiling + far walls from dying to black)
  const hemi = new THREE.HemisphereLight(0xc6d8f2, 0x50473c, q.hemi);
  scene.add(hemi);
  ctx.hemiLight = hemi;

  ctx.pointLights = [];
  const pPlace = [[-5.5, 5.35, -3.2], [5.5, 5.35, -3.2], [0, 5.35, 2.4]];
  for (const [x, y, z] of pPlace) {
    const p = new THREE.PointLight(0xffe3bb, q.point, 24, 2);
    p.position.set(x, y, z);
    scene.add(p);
    ctx.pointLights.push(p);
  }
  // warm spotlight over the center destruction zone
  const spot = new THREE.SpotLight(0xffedd6, 100, 20, 0.72, 0.65, 1.7);
  spot.position.set(0.2, 5.6, -0.2);
  spot.target.position.set(0.2, 0, -0.4);
  scene.add(spot, spot.target);
  ctx.spotLight = spot;

  // subtle fill from the front (keeps silhouettes readable)
  const fill = new THREE.DirectionalLight(0xc6d6f0, 0.34);
  fill.position.set(-4, 5, 9);
  scene.add(fill);
  ctx.fillLight = fill;

  // rim / back fill — 반대편 벽과 어두운 면을 비추는 보조 방향광
  const rim = new THREE.DirectionalLight(0xd6e2ff, q.rim);
  rim.position.set(-6.5, 7.2, -9.2);
  rim.target.position.set(0.5, 1.4, 5.5);
  scene.add(rim, rim.target);
  ctx.rimLight = rim;
  const rim2 = new THREE.DirectionalLight(0xffe8cf, q.rim * 0.7);
  rim2.position.set(6.5, 7.0, -9.0);
  rim2.target.position.set(-1.5, 1.2, 4.0);
  scene.add(rim2, rim2.target);
  ctx.rimLight2 = rim2;
}

export function initPost(ctx) {
  const { renderer, scene, camera } = ctx;
  const w = window.innerWidth, h = window.innerHeight;
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.55, 0.85);
  const output = new OutputPass();
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(fxaa);
  ctx.composer = composer;
  ctx.bloomPass = bloom;
  ctx.fxaaPass = fxaa;
  applyQuality(ctx, ctx.quality);
}

export function applyQuality(ctx, name) {
  const q = QUALITY[name] || QUALITY.high;
  ctx.quality = name;
  ctx.q = q;
  const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatioCap) * (ctx.renderScale || 1);
  ctx.renderer.setPixelRatio(pr);
  if (ctx.keyLight) {
    if (ctx.keyLight.shadow.map) { ctx.keyLight.shadow.map.dispose(); ctx.keyLight.shadow.map = null; }
    ctx.keyLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    ctx.keyLight.intensity = q.lights.dir;
  }
  if (ctx.pointLights) {
    for (let i = 0; i < ctx.pointLights.length; i++) {
      ctx.pointLights[i].intensity = q.lights.point;
      ctx.pointLights[i].visible = i < (q.lights.pointCount ?? ctx.pointLights.length);
    }
  }
  if (ctx.hemiLight) ctx.hemiLight.intensity = q.lights.hemi;
  if (ctx.rimLight) ctx.rimLight.intensity = q.lights.rim;
  if (ctx.rimLight2) ctx.rimLight2.intensity = q.lights.rim * 0.7;
  ctx.scene.environmentIntensity = q.lights.env;
  ctx.renderer.toneMappingExposure = q.lights.exposure;
  if (ctx.bloomPass) {
    // medium(모바일) 프리셋은 Bloom off
    ctx.bloomPass.enabled = !!q.bloom;
    if (q.bloom) {
      ctx.bloomPass.strength = q.bloom.strength;
      ctx.bloomPass.radius = q.bloom.radius;
      ctx.bloomPass.threshold = q.bloom.threshold;
    }
  }
  if (ctx.fx) ctx.fx.setScale(q.fxScale);
  if (ctx.destructibles) {
    ctx.destructibles.maxDebris = q.maxDebris;
    ctx.destructibles.maxRubble = q.maxRubble;
    ctx.destructibles.maxFragsPerObject = q.maxFragsPerObject;
  }
  if (ctx.weapons) ctx.weapons.debrisShadows = q.debrisShadows;
  resize(ctx);
}

export function resize(ctx) {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio || 1, ctx.q ? ctx.q.pixelRatioCap : 2) * (ctx.renderScale || 1);
  ctx.renderer.setPixelRatio(pr);
  ctx.renderer.setSize(w, h, false);
  if (ctx.camera) {
    const aspect = w / Math.max(1, h);
    ctx.camera.aspect = aspect;
    ctx.camera.fov = computeWorldFov(aspect);
    ctx.camera.updateProjectionMatrix();
  }
  if (ctx.composer) {
    ctx.composer.setPixelRatio(pr);
    ctx.composer.setSize(w, h);
  }
  if (ctx.fxaaPass) {
    ctx.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
  }
  if (ctx.fx) ctx.fx.setViewport(h * pr, ctx.camera.fov);
  if (ctx.audio) ctx.audio.setListener(ctx.camera);
}
