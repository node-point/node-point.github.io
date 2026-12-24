// ============================================================
// SMASH ZERO v2 — destructible objects, Voronoi fracture (three-pinata),
// 2차 미세 파쇄(가장 큰 1차 조각 상위 20~30%만 3~4조각), 재질별 파편감,
// 정착 조각 → 정적 잔해 병합(1 draw call/재질), 동적 바디 상한(모바일 ≤120/하드 130)
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { DestructibleMesh, FractureOptions } from '@dgreenheck/three-pinata';
import { OBJECT_TYPES, EXPLOSION } from './config.js';
import { quatFromYaw, CG, rayCast } from './physics.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _q1 = new THREE.Quaternion();
const _eW = new THREE.Euler();
const _qW = new THREE.Quaternion();
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const BREAK_SOUND = { ceramic: 'ceramicBreak', glass: 'glassBreak', wood: 'woodBreak', brick: 'brickBreak', metal: 'metalBreak', cement: 'brickBreak' };

// 재질별 파편 물성 (v2 파편감 강화)
const MAT_PROPS = {
  glass:   { density: 260, restitution: 0.24, friction: 0.42, spread: 1.35, spin: 13, lift: 1.18 },
  ceramic: { density: 420, restitution: 0.16, friction: 0.62, spread: 1.08, spin: 10, lift: 1.05 },
  wood:    { density: 240, restitution: 0.10, friction: 0.66, spread: 0.96, spin: 7,  lift: 1.0 },
  brick:   { density: 520, restitution: 0.05, friction: 0.78, spread: 0.82, spin: 5,  lift: 0.86 },
  cement:  { density: 600, restitution: 0.04, friction: 0.82, spread: 0.78, spin: 4,  lift: 0.82 },
  metal:   { density: 380, restitution: 0.12, friction: 0.6,  spread: 0.92, spin: 8,  lift: 0.95 },
};

// 유리 판/진열장: 컬러 그리드 조각 템플릿 (물체 원점 = 바닥 중앙, y 0..h)
const GLASS_TEMPLATES = {
  glass_pane:  { w: 1.2, h: 1.6, d: 0.04, nx: 4, ny: 3, nz: 1 },
  glass_part:  { w: 1.5, h: 1.9, d: 0.04, nx: 4, ny: 4, nz: 1 },
  glass_shop:  { w: 2.6, h: 2.2, d: 0.05, nx: 6, ny: 3, nz: 1 },
  glass_booth: { w: 1.6, h: 1.8, d: 0.04, nx: 4, ny: 4, nz: 1 },
  vitrine:     { w: 0.8, h: 1.5, d: 0.8,  nx: 2, ny: 2, nz: 2 },
};
const GLASS_KEYS = ['glass_pane', 'glass_part', 'glass_shop', 'glass_booth', 'vitrine'];

// ---------- procedural cross-section textures (P1-1) ----------
function makeSectionTexture(kind, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const S = size;
  const px = g.createImageData(S, S);
  const data = px.data;
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const fbm = (x, y) => { let v = 0, a = 0.5, fx = x, fy = y; for (let o = 0; o < 4; o++) { v += a * hash(Math.floor(fx), Math.floor(fy)); fx *= 2.03; fy *= 2.03; a *= 0.5; } return v; };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      let r, gr, b;
      if (kind === 'brick') {
        const bh = 32, bw = 64, row = Math.floor(y / bh);
        const ox = (row % 2) * (bw / 2);
        const bx = (x + ox) % bw, by = y % bh;
        const joint = bx < 4 || by < 4;
        const n = fbm(x * 0.045, y * 0.045);
        const n2 = hash(x * 0.9, y * 0.9);
        if (joint) {
          const m = 0.19 + n * 0.13 + (n2 - 0.5) * 0.06;
          r = m * 58; gr = m * 54; b = m * 50;
        } else {
          const tone = 0.55 + 0.45 * n;
          const brick = 0.5 + 0.5 * hash(row * 7.1 + Math.floor((x + ox) / bw) * 3.7, row);
          r = (0.19 + brick * 0.15) * tone * 255; gr = (0.075 + brick * 0.05) * tone * 255; b = (0.055 + brick * 0.03) * tone * 255;
          r *= 0.75 + n2 * 0.35; gr *= 0.75 + n2 * 0.35; b *= 0.75 + n2 * 0.35;
        }
      } else if (kind === 'wood') {
        const warp = fbm(x * 0.016, y * 0.011) * 40;
        const streak = fbm((x + warp) * 0.085, y * 0.022);
        const fine = fbm(x * 0.21, y * 0.06);
        const crack = fbm(x * 0.06, y * 0.02);
        const dark = crack > 0.74 ? 0.5 : 1;
        const t = (0.26 + streak * 0.55 + fine * 0.28) * dark;
        r = t * 86; gr = t * 56; b = t * 31;
      } else if (kind === 'ceramic') {
        const n = fbm(x * 0.05, y * 0.05);
        const speck = hash(x * 1.7, y * 1.7);
        const crack = Math.abs(fbm(x * 0.03 + 4.1, y * 0.03 + 1.7) - 0.5) < 0.022 ? 1.55 : 1;
        const t = (0.42 + n * 0.42) * crack * (0.88 + speck * 0.24);
        r = t * 78; gr = t * 64; b = t * 58;
      } else { // metal
        const n = fbm(x * 0.015, y * 0.11);
        const streak = hash(x * 0.25, Math.floor(y / 3));
        const t = 0.32 + n * 0.28 + (streak - 0.5) * 0.1;
        r = t * 88; gr = t * 96; b = t * 108;
      }
      data[i] = clamp(r, 0, 255); data[i + 1] = clamp(gr, 0, 255); data[i + 2] = clamp(b, 0, 255); data[i + 3] = 255;
    }
  }
  g.putImageData(px, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(2, 2);
  t.anisotropy = 4;
  return t;
}

function makeSurfaceTexture(kind, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const S = size;
  if (kind === 'block') {
    g.fillStyle = '#9a9a94'; g.fillRect(0, 0, S, S);
    const bw = S / 2, bh = S / 4;
    for (let row = 0; row < 4; row++) for (let col = -1; col < 3; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
      const tone = 138 + Math.random() * 26;
      g.fillStyle = `rgb(${tone},${tone - 2},${tone - 8})`;
      g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
    }
    g.strokeStyle = 'rgba(70,70,68,0.8)'; g.lineWidth = 3;
    for (let row = 0; row <= 4; row++) { g.beginPath(); g.moveTo(0, row * bh); g.lineTo(S, row * bh); g.stroke(); }
  } else if (kind === 'marble') {
    g.fillStyle = '#e8e6e1'; g.fillRect(0, 0, S, S);
    for (let v = 0; v < 12; v++) {
      let x = Math.random() * S, y = Math.random() * S;
      g.strokeStyle = `rgba(110,112,120,${0.12 + Math.random() * 0.22})`;
      g.lineWidth = 0.6 + Math.random() * 2.4;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += (Math.random() - 0.35) * 50; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- vertex-clustering geometry simplification (P1-9) ----------
function simplifyGeometry(geom, cell = 0.011) {
  try {
    const src = geom.index ? geom.toNonIndexed() : geom;
    const pos = src.attributes.position, nor = src.attributes.normal, uv = src.attributes.uv;
    if (!pos || pos.count < 120) return geom;
    const cells = new Map();
    const remap = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const key = Math.round(x / cell) + ',' + Math.round(y / cell) + ',' + Math.round(z / cell);
      let c = cells.get(key);
      if (!c) { c = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0, n: 0, idx: cells.size }; cells.set(key, c); }
      c.x += x; c.y += y; c.z += z;
      if (nor) { c.nx += nor.getX(i); c.ny += nor.getY(i); c.nz += nor.getZ(i); }
      if (uv) { c.u += uv.getX(i); c.v += uv.getY(i); }
      c.n += 1;
      remap[i] = c.idx;
    }
    const vCount = cells.size;
    const outPos = new Float32Array(vCount * 3), outNor = new Float32Array(vCount * 3), outUv = new Float32Array(vCount * 2);
    for (const c of cells.values()) {
      const k = c.idx;
      outPos[k * 3] = c.x / c.n; outPos[k * 3 + 1] = c.y / c.n; outPos[k * 3 + 2] = c.z / c.n;
      let nx = c.nx / c.n, ny = c.ny / c.n, nz = c.nz / c.n;
      const l = Math.hypot(nx, ny, nz) || 1;
      outNor[k * 3] = nx / l; outNor[k * 3 + 1] = ny / l; outNor[k * 3 + 2] = nz / l;
      outUv[k * 2] = c.u / c.n; outUv[k * 2 + 1] = c.v / c.n;
    }
    const indices = [];
    for (let i = 0; i < pos.count; i += 3) {
      const a = remap[i], b = remap[i + 1], c2 = remap[i + 2];
      if (a === b || b === c2 || a === c2) continue;
      indices.push(a, b, c2);
    }
    if (indices.length < 60) return geom;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
    out.setIndex(indices);
    out.computeBoundingBox(); out.computeBoundingSphere();
    return out;
  } catch (e) { return geom; }
}
const BOTTLE_NODES = ['wine_bottles_01_bordeaux', 'wine_bottles_01_alsace', 'wine_bottles_01_burgundy', 'wine_bottles_01_champagne'];

// ---------- geometry helpers ----------
function sanitizeForFracture(geom) {
  let g = geom.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  g = BufferGeometryUtils.mergeVertices(g, 1e-4);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function scaleBoxUV(geom, perMeter) {
  const pos = geom.attributes.position, nor = geom.attributes.normal, uv = geom.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (nx >= ny && nx >= nz) { u = pos.getZ(i) * perMeter; v = pos.getY(i) * perMeter; }
    else if (ny >= nx && ny >= nz) { u = pos.getX(i) * perMeter; v = pos.getZ(i) * perMeter; }
    else { u = pos.getX(i) * perMeter; v = pos.getY(i) * perMeter; }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function boxGeom(w, h, d, perMeter) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  scaleBoxUV(g, perMeter);
  return g;
}

function boxHull(hx, hy, hz) {
  const pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push(sx * hx, sy * hy, sz * hz);
  return new Float32Array(pts);
}

export class DestructibleSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.assets = ctx.assets;
    this.templates = new Map();
    this.objs = [];
    this.debris = [];
    this.rubble = [];          // [legacy] 정적 잔해 레코드
    this.rubbleBatches = new Map(); // material.uuid -> { mat, list:[{geom, matrix}], mesh, dirty, geom }
    this.pending = [];
    this.time = 0;
    this.maxDebris = ctx.q ? ctx.q.maxDebris : 170;
    this.maxRubblePieces = ctx.q ? ctx.q.maxRubblePieces : 240;
    this.maxFragsPerObject = ctx.q ? ctx.q.maxFragsPerObject : 30;
    this.maxDynamic = ctx.q ? ctx.q.maxDynamicBodies : 220;
    this.hardDynamic = ctx.q ? ctx.q.hardDynamicBodies : 260;
    this.secondaryFrac = ctx.q ? ctx.q.secondaryFrac : 0.25;
    this.debrisShadows = ctx.q ? ctx.q.debrisShadows : true;
    this.smallCastShadow = ctx.q ? ctx.q.smallCastShadow : true;
    this.simplifyStats = {};
    this.totalPoints = 0;
    this.destroyedPoints = 0;
    this.destroyedCount = 0;
    this.secondaryEvents = 0;
    this.layout = [];
    this._nextId = 1;
    this._rubbleDirty = false;
    this._rubbleFlushT = 0;
    this._prepMaterials();
  }

  _tex(tex, rx = 1, ry = 1) {
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  }

  _prepMaterials() {
    const T = this.assets.textures;
    const { map, normal, arm } = T.plywood;
    this.crateMat = new THREE.MeshStandardMaterial({
      map: this._tex(map), normalMap: this._tex(normal), roughnessMap: this._tex(arm), metalnessMap: this._tex(arm),
      roughness: 1, metalness: 1, color: 0xe0c39c, envMapIntensity: 0.8,
    });
    this.crateFrameMat = new THREE.MeshStandardMaterial({
      map: this._tex(map), normalMap: this._tex(normal), roughnessMap: this._tex(arm), metalnessMap: this._tex(arm),
      roughness: 1, metalness: 1, color: 0x8f6e4c, envMapIntensity: 0.7,
    });
    const B = T.brick;
    this.brickMat = new THREE.MeshStandardMaterial({
      map: this._tex(B.map), normalMap: this._tex(B.normal), roughnessMap: this._tex(B.arm), metalnessMap: this._tex(B.arm),
      roughness: 1, metalness: 1, color: 0xd9c9bd, envMapIntensity: 0.75,
    });
    // inner fracture faces (P1-1)
    const secTex = { brick: makeSectionTexture('brick'), wood: makeSectionTexture('wood'), ceramic: makeSectionTexture('ceramic'), metal: makeSectionTexture('metal') };
    this.sectionTextures = secTex;
    this.innerCeramic = new THREE.MeshStandardMaterial({ map: secTex.ceramic, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.45, side: THREE.DoubleSide });
    this.innerGlass = new THREE.MeshStandardMaterial({ color: 0x6fa9b8, roughness: 0.06, metalness: 0.3, envMapIntensity: 2.0, side: THREE.DoubleSide });
    this.innerWood = new THREE.MeshStandardMaterial({ map: secTex.wood, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.4, side: THREE.DoubleSide });
    this.innerBrick = new THREE.MeshStandardMaterial({ map: secTex.brick, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.35, bumpMap: secTex.brick, bumpScale: 0.02, side: THREE.DoubleSide });
    this.innerMetal = new THREE.MeshStandardMaterial({ map: secTex.metal, roughness: 0.5, metalness: 0.85, envMapIntensity: 1.0, side: THREE.DoubleSide });
    for (const m of [this.crateMat, this.crateFrameMat, this.brickMat]) { m.side = THREE.DoubleSide; }

    // ---- v2 신규 재질 ----
    // 유리: 투명 외피 + 파편은 조금 더 보이게
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfe6f2, transparent: true, opacity: 0.26, roughness: 0.04, metalness: 0.12,
      envMapIntensity: 1.9, side: THREE.DoubleSide, depthWrite: false,
    });
    this.glassShardMat = new THREE.MeshStandardMaterial({
      color: 0xcdeef8, transparent: true, opacity: 0.62, roughness: 0.05, metalness: 0.25,
      envMapIntensity: 2.2, side: THREE.DoubleSide,
    });
    const glassFrameMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.42, metalness: 0.72, envMapIntensity: 0.8 });
    this.glassFrameMat = glassFrameMat;
    // 시멘트 블록
    this.blockTex = makeSurfaceTexture('block');
    this.blockMat = new THREE.MeshStandardMaterial({ map: this._tex(this.blockTex, 1, 1), roughness: 0.96, metalness: 0.02, color: 0xd2d0c8, envMapIntensity: 0.4, side: THREE.DoubleSide });
    // 대리석 받침
    this.marbleTex = makeSurfaceTexture('marble');
    this.marbleMat = new THREE.MeshStandardMaterial({ map: this._tex(this.marbleTex, 1, 1.4), roughness: 0.22, metalness: 0.03, color: 0xffffff, envMapIntensity: 0.75, side: THREE.DoubleSide });
    // 가스통
    this.gasMat = new THREE.MeshStandardMaterial({ color: 0xc2452e, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.9 });
    this.gasSteelMat = new THREE.MeshStandardMaterial({ color: 0x7f8791, roughness: 0.35, metalness: 0.85, envMapIntensity: 1.0 });
    // 의자 / 벤치 / 화분
    this.chairMat = new THREE.MeshStandardMaterial({ color: 0x353b44, roughness: 0.86, metalness: 0.06, envMapIntensity: 0.5, side: THREE.DoubleSide });
    this.chairLegMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ac, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.0 });
    this.benchWoodMat = new THREE.MeshStandardMaterial({
      map: this._tex(map, 2, 0.5), normalMap: this._tex(normal, 2, 0.5),
      roughness: 0.72, metalness: 0.05, color: 0xa5764a, envMapIntensity: 0.5, side: THREE.DoubleSide,
    });
    this.planterMat = new THREE.MeshStandardMaterial({ color: 0xb0603f, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.4, side: THREE.DoubleSide });
    this.plantMat = new THREE.MeshStandardMaterial({ color: 0x2f6a3a, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.35 });

    // shared procedural geometries
    this.geoms = {
      crate1: boxGeom(1.0, 1.0, 1.0, 1.15),
      crate075: boxGeom(0.75, 0.75, 0.75, 1.35),
      pillar_tall: boxGeom(0.9, 6.2, 0.9, 0.78),
      pillar_short: boxGeom(0.9, 1.2, 0.9, 0.9),
      pedestal: boxGeom(0.75, 1.1, 0.75, 1.1),
      block08: boxGeom(0.8, 0.8, 0.8, 1.6),
      block06: boxGeom(0.6, 0.6, 0.6, 2.0),
      wall_seg: boxGeom(2.2, 1.8, 0.3, 0.85),
    };
    // 유리 판 지오메트리 (타입별 1회 생성, 공유)
    this.glassGeoms = {};
    for (const [k, td] of Object.entries(GLASS_TEMPLATES)) {
      const g = new THREE.BoxGeometry(td.w, td.h, td.d);
      g.translate(0, td.h / 2, 0);
      this.glassGeoms[k] = g;
    }
    // 조명 파편용 미니 유리 조각 지오메트리
    this.lightShardGeoms = [
      new THREE.BoxGeometry(0.09, 0.12, 0.015),
      new THREE.BoxGeometry(0.06, 0.09, 0.02),
      new THREE.BoxGeometry(0.11, 0.05, 0.012),
    ];

    // upgrade gltf materials slightly
    const boost = (root, env = 1.1) => {
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { if (m && 'envMapIntensity' in m) m.envMapIntensity = env; }
        }
      });
    };
    boost(this.assets.models.vase.scene, 1.15);
    boost(this.assets.models.tv.scene, 1.1);
    boost(this.assets.models.drum.scene, 1.25);
    boost(this.assets.models.barrel.scene, 1.15);
    boost(this.assets.models.bottles.scene, 1.3);

    // 원본 고폴리곤 메시(판깨기 템플릿용) 보관 후 렌더용 클론 지오메트리 경량화 (P1-9)
    this._origGeoms = { vase: null, bottle: [] };
    this._origMats = { vase: null, bottle: [] };
    try {
      const tris = (g) => Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
      const vaseMesh = this._firstMesh(this.assets.models.vase.scene);
      if (vaseMesh) {
        this._origGeoms.vase = vaseMesh.geometry; this._origMats.vase = vaseMesh.material;
        const before = tris(vaseMesh.geometry);
        const simple = simplifyGeometry(vaseMesh.geometry, 0.02);
        vaseMesh.geometry = simple;
        this.simplifyStats.vase = { before, after: tris(simple) };
      }
      for (let v = 0; v < 4; v++) {
        const node = this._bottleNode(v);
        let glass = null;
        node.traverse((o) => { if (!glass && o.isMesh && o.material && /glass/i.test(o.material.name)) glass = o; });
        if (!glass) glass = this._firstMesh(node);
        if (glass) {
          this._origGeoms.bottle[v] = glass.geometry; this._origMats.bottle[v] = glass.material;
          const before = tris(glass.geometry);
          const simple = simplifyGeometry(glass.geometry, 0.012);
          glass.geometry = simple;
          this.simplifyStats['bottle' + v] = { before, after: tris(simple) };
        }
      }
      // TV·드럼·철통도 렌더용 지오메트리 경량화 (파편 템플릿은 경량화 전 원본 유지)
      for (const mk of ['tv', 'drum', 'barrel']) {
        const mesh = this._firstMesh(this.assets.models[mk].scene);
        if (!mesh) continue;
        this._origGeoms[mk] = mesh.geometry;
        const before = tris(mesh.geometry);
        const simple = simplifyGeometry(mesh.geometry, 0.012);
        mesh.geometry = simple;
        this.simplifyStats[mk] = { before, after: tris(simple) };
      }
    } catch (e) { console.warn('[SMASH] simplify skipped', e && e.message); }
  }

  _firstMesh(root) { let r = null; root.traverse((o) => { if (!r && o.isMesh) r = o; }); return r; }

  _bottleNode(variant) {
    const sc = this.assets.models.bottles.scene;
    return sc.getObjectByName(BOTTLE_NODES[variant]) || sc.children[variant] || sc.children[0];
  }

  // ---------- fracture templates (three-pinata) ----------
  _fractureGeom(g, outerMat, innerMat, fragCount, frags) {
    if (outerMat && outerMat.isMaterial) outerMat.side = THREE.DoubleSide;
    if (innerMat && innerMat.isMaterial) innerMat.side = THREE.DoubleSide;
    try {
      const dm = new DestructibleMesh(g, outerMat, innerMat);
      const opts = new FractureOptions({
        fractureMethod: 'voronoi', fragmentCount: fragCount,
        voronoiOptions: { mode: '3D' },
      });
      const out = dm.fracture(opts);
      for (const f of out) {
        const fg = f.geometry;
        if (!fg.attributes.position || fg.attributes.position.count < 4) continue;
        fg.computeBoundingBox(); fg.computeBoundingSphere();
        const pa = fg.attributes.position;
        const n = pa.count;
        const stride = Math.max(1, Math.floor(n / 120));
        const pts = [];
        for (let i = 0; i < n; i += stride) pts.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        if (pts.length < 12) for (let i = 0; i < n; i++) pts.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        const size = new THREE.Vector3(); fg.boundingBox.getSize(size);
        frags.push({
          geom: fg,
          mats: f.material,
          center: f.position.clone(),
          hull: new Float32Array(pts),
          radius: Math.max(0.02, fg.boundingSphere.radius),
          box: { hx: Math.max(0.012, size.x / 2), hy: Math.max(0.012, size.y / 2), hz: Math.max(0.012, size.z / 2) },
          maxDim: Math.max(size.x, size.y, size.z),
        });
      }
    } catch (e) {
      console.warn('[SMASH] fracture fallback', e && e.message);
    }
    return frags;
  }

  // ---------- 2차 미세 파쇄용 sub 조각 (3~4개) ----------
  // 큰 1차 조각의 바운딩박스를 가장 긴 두 축으로 2×2 분할 → 4조각 (3차 파쇄 없음)
  _makeSubFrags(fr) {
    try {
      const g = fr.geom;
      g.computeBoundingBox();
      const bb = g.boundingBox;
      const size = new THREE.Vector3(); bb.getSize(size);
      const center0 = new THREE.Vector3(); bb.getCenter(center0);
      const axes = [0, 1, 2].sort((a, b) => [size.x, size.y, size.z][b] - [size.x, size.y, size.z][a]);
      const a1 = axes[0], a2 = axes[1];
      const sz = [size.x, size.y, size.z];
      const splitA = rnd(0.42, 0.58) * sz[a1];
      const splitB = rnd(0.42, 0.58) * sz[a2];
      const sub = [];
      // make sure pieces aren't vanishingly thin
      const minThick = 0.018;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const d = [size.x, size.y, size.z].slice();
        const c = center0.clone();
        // along a1
        const l1 = i === 0 ? splitA : sz[a1] - splitA;
        const o1 = i === 0 ? -sz[a1] / 2 + l1 / 2 : sz[a1] / 2 - l1 / 2;
        d[a1] = Math.max(minThick, l1 * 0.92);
        c.setComponent(a1, center0.getComponent(a1) + o1);
        // along a2
        const l2 = j === 0 ? splitB : sz[a2] - splitB;
        const o2 = j === 0 ? -sz[a2] / 2 + l2 / 2 : sz[a2] / 2 - l2 / 2;
        d[a2] = Math.max(minThick, l2 * 0.92);
        c.setComponent(a2, center0.getComponent(a2) + o2);
        const geo = new THREE.BoxGeometry(d[0], d[1], d[2]);
        geo.computeBoundingBox(); geo.computeBoundingSphere();
        const hx = d[0] / 2, hy = d[1] / 2, hz = d[2] / 2;
        sub.push({
          geom: geo, mats: fr.mats,
          center: c.clone(),
          hull: boxHull(hx, hy, hz),
          radius: Math.max(0.015, Math.hypot(hx, hy, hz)),
          box: { hx, hy, hz },
          maxDim: Math.max(d[0], d[1], d[2]),
          level: 2,
        });
      }
      return sub;
    } catch (e) { return null; }
  }

  _assignSubFrags(frags) {
    if (!frags.length) return;
    const order = frags.map((f, i) => i).sort((a, b) => frags[b].radius - frags[a].radius);
    // 가장 큰 1차 조각 상위 20~30%만 2차 미세 파쇄 (최소 1개)
    let k = Math.max(1, Math.round(frags.length * this.secondaryFrac));
    k = Math.min(k, Math.max(1, Math.floor(frags.length * 0.3)));
    for (let j = 0; j < k; j++) {
      const f = frags[order[j]];
      if (f.radius < 0.07) continue;
      f.sub = this._makeSubFrags(f);
    }
  }

  _makeTemplate(key, geometry, outerMat, innerMat, fragCount) {
    const g = sanitizeForFracture(geometry);
    const frags = [];
    try { this._fractureGeom(g, outerMat, innerMat, fragCount, frags); }
    catch (e) { console.warn('[SMASH] fracture failed for', key, e && e.message); }
    if (frags.length === 0) this._fallbackFragments(g, outerMat, innerMat, frags);
    this._assignSubFrags(frags);
    this.templates.set(key, { key, frags, count: frags.length, subCount: frags.reduce((a, f) => a + (f.sub ? 1 : 0), 0) });
    return frags.length;
  }

  _makeLayeredTemplate(key, w, h, d, perMeter, outerMat, innerMat, layers, perLayer) {
    const frags = [];
    try {
      for (let l = 0; l < layers; l++) {
        const sh = h / layers;
        const geo = boxGeom(w, sh, d, perMeter);
        geo.translate(0, l * sh, 0);
        const g = sanitizeForFracture(geo);
        const sub = [];
        this._fractureGeom(g, outerMat, innerMat, perLayer, sub);
        if (sub.length === 0) {
          const fb = [];
          this._fallbackFragments(g, outerMat, innerMat, fb);
          sub.push(...fb);
        }
        frags.push(...sub);
        geo.dispose();
      }
    } catch (e) { console.warn('[SMASH] layered fracture failed for', key, e && e.message); }
    if (frags.length === 0) {
      const g = sanitizeForFracture(boxGeom(w, h, d, perMeter));
      this._fallbackFragments(g, outerMat, innerMat, frags);
    }
    this._assignSubFrags(frags);
    this.templates.set(key, { key, frags, count: frags.length, subCount: frags.reduce((a, f) => a + (f.sub ? 1 : 0), 0) });
    return frags.length;
  }

  // 유리 판: 컬러 그리드 불규칙 절단 조각 (원점 = 바닥 중앙)
  _makeGridTemplate(key, td, mat) {
    const { w, h, d, nx, ny, nz } = td;
    const cuts = (n, len) => {
      const arr = [-len / 2];
      for (let i = 1; i < n; i++) arr.push(-len / 2 + len * (i / n + rnd(-0.16, 0.16) / n));
      arr.push(len / 2);
      arr.sort((a, b) => a - b);
      return arr;
    };
    const xs = cuts(nx, w), ys = cuts(ny, h), zs = cuts(nz, d);
    const frags = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const dx = xs[i + 1] - xs[i], dy = ys[j + 1] - ys[j], dz = zs[k + 1] - zs[k];
      const geo = new THREE.BoxGeometry(dx * 0.985, dy * 0.985, dz * 0.985);
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const cx = (xs[i] + xs[i + 1]) / 2, cy = h / 2 + (ys[j] + ys[j + 1]) / 2, cz = (zs[k] + zs[k + 1]) / 2;
      const hx = dx / 2, hy = dy / 2, hz = dz / 2;
      frags.push({
        geom: geo, mats: mat,
        center: new THREE.Vector3(cx, cy, cz),
        hull: boxHull(hx * 0.96, hy * 0.96, hz * 0.96),
        radius: Math.max(0.02, Math.hypot(hx, hy, hz)),
        box: { hx, hy, hz },
        maxDim: Math.max(dx, dy, dz),
      });
    }
    this._assignSubFrags(frags);
    this.templates.set(key, { key, frags, count: frags.length, subCount: frags.reduce((a, f) => a + (f.sub ? 1 : 0), 0) });
    return frags.length;
  }

  _fallbackFragments(g, outerMat, innerMat, frags) {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const s = new THREE.Vector3(); bb.getSize(s); const c = new THREE.Vector3(); bb.getCenter(c);
    const nx = 2, ny = 2, nz = 2;
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) {
      const hx = s.x / nx / 2, hy = s.y / ny / 2, hz = s.z / nz / 2;
      const fg = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
      fg.computeBoundingBox(); fg.computeBoundingSphere();
      frags.push({
        geom: fg, mats: [outerMat, innerMat],
        center: new THREE.Vector3(bb.min.x + hx + ix * hx * 2, bb.min.y + hy + iy * hy * 2, bb.min.z + hz + iz * hz * 2),
        hull: boxHull(hx, hy, hz), radius: Math.hypot(hx, hy, hz) * 0.6,
        box: { hx, hy, hz },
        maxDim: Math.max(hx, hy, hz) * 2,
      });
    }
  }

  async buildTemplates(onProgress) {
    const M = this.assets.models;
    const jobs = [];

    const vaseMesh = this._firstMesh(M.vase.scene);
    const vaseGeom = this._origGeoms.vase || vaseMesh.geometry;
    const vaseMat = this._origMats.vase || vaseMesh.material;
    jobs.push(['vase', vaseGeom, vaseMat, this.innerCeramic, 14]);

    for (let v = 0; v < 4; v++) {
      const node = this._bottleNode(v);
      let glass = null;
      node.traverse((o) => { if (!glass && o.isMesh && o.material && /glass/i.test(o.material.name)) glass = o; });
      if (!glass) glass = this._firstMesh(node);
      const bg = this._origGeoms.bottle[v] || glass.geometry;
      const bm = this._origMats.bottle[v] || glass.material;
      jobs.push(['bottle' + v, bg, bm, this.innerGlass, 12]);
    }

    const tvMesh = this._firstMesh(M.tv.scene);
    jobs.push(['tv', this._origGeoms.tv || tvMesh.geometry, tvMesh.material, this.innerMetal, 24]);

    const drumMesh = this._firstMesh(M.drum.scene);
    jobs.push(['drum', this._origGeoms.drum || drumMesh.geometry, drumMesh.material, this.innerMetal, 22]);

    const barrelMesh = this._firstMesh(M.barrel.scene);
    jobs.push(['barrel', this._origGeoms.barrel || barrelMesh.geometry, barrelMesh.material, this.innerMetal, 20]);

    // gas cylinder (절차적 실린더)
    const gasGeom = new THREE.CylinderGeometry(0.19, 0.2, 0.72, 14, 1);
    gasGeom.translate(0, 0.41, 0);
    jobs.push(['gas', gasGeom, this.gasMat, this.innerMetal, 14]);

    const boxJobs = [
      ['crate1', 1.0, 1.0, 1.0, 1.15, this.crateMat, this.innerWood, 3, 8],
      ['crate075', 0.75, 0.75, 0.75, 1.35, this.crateMat, this.innerWood, 2, 6],
      ['pillar_short', 0.9, 1.2, 0.9, 0.9, this.brickMat, this.innerBrick, 3, 6],
      ['pillar_tall', 0.9, 6.2, 0.9, 0.78, this.brickMat, this.innerBrick, 10, 5],
      ['pedestal', 0.75, 1.1, 0.75, 1.1, this.marbleMat, this.innerCeramic, 3, 5],
      ['block', 0.8, 0.8, 0.8, 1.6, this.blockMat, this.innerBrick, 2, 5],
      ['block06', 0.6, 0.6, 0.6, 2.0, this.blockMat, this.innerBrick, 1, 6],
      ['wall_seg', 2.2, 1.8, 0.3, 0.85, this.brickMat, this.innerBrick, 3, 6],
      ['chair', 0.46, 0.85, 0.46, 1.8, this.chairMat, this.innerWood, 2, 5],
      ['bench', 1.1, 0.46, 0.5, 1.4, this.benchWoodMat, this.innerWood, 1, 8],
      ['planter', 0.5, 0.5, 0.5, 2.0, this.planterMat, this.innerCeramic, 1, 8],
      ['vitrine', 0.8, 1.5, 0.8, 1.3, this.glassShardMat, this.innerGlass, 2, 4],
    ];
    // babylon-like thin glass panes via grid shards
    const glassJobs = Object.entries(GLASS_TEMPLATES).filter(([k]) => !k.startsWith('vitrine'));

    const totalJobs = jobs.length + boxJobs.length + glassJobs.length;
    let done = 0;
    // v2.1: 메뉴를 먼저 띄운 뒤 백그라운드에서 짤아 만드므로, 3개마다 한 번씩만 프레임 양보(과도한 yield 방지)
    for (const [key, geom, outer, inner, count] of jobs) {
      this._makeTemplate(key, geom, outer, inner, count);
      done++;
      if (onProgress) onProgress(done / totalJobs, key);
      if (done % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    for (const [key, w, h, d, pm, outer, inner, layers, perLayer] of boxJobs) {
      // vitrine: 유리 진열장은 그리드 분할(2×2×2)이 더 유리 파편답게 보임
      if (key === 'vitrine') continue;
      this._makeLayeredTemplate(key, w, h, d, pm, outer, inner, layers, perLayer);
      done++;
      if (onProgress) onProgress(done / totalJobs, key);
      if (done % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    for (const [key, td] of glassJobs) {
      this._makeGridTemplate(key, td, this.glassShardMat);
      done++;
      if (onProgress) onProgress(done / totalJobs, key);
      if (done % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    await new Promise((r) => setTimeout(r, 0));
    // vitrine (grid 2×2×2)
    this._makeGridTemplate('vitrine', GLASS_TEMPLATES.vitrine, this.glassShardMat);
    done++;
    if (onProgress) onProgress(done / totalJobs, 'vitrine');
  }

  // ---------- spawn objects ----------
  _cloneModelGltf(root) {
    const c = root.clone(true);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return c;
  }

  _buildCrateVisual(size) {
    const g = new THREE.Group();
    const geom = size < 0.9 ? this.geoms.crate075 : this.geoms.crate1;
    const box = new THREE.Mesh(geom, this.crateMat);
    box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    const t = Math.min(0.07, size * 0.075), off = size / 2 - t * 0.35;
    const parts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const b = new THREE.BoxGeometry(t, size + t * 0.4, t); b.translate(sx * off, size / 2, sz * off); parts.push(b);
    }
    for (const sy of [t * 0.5, size - t * 0.5]) {
      for (const sz of [-1, 1]) { const b = new THREE.BoxGeometry(size + t * 0.6, t, t); b.translate(0, sy, sz * off); parts.push(b); }
      for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(t, t, size + t * 0.6); b.translate(sx * off, sy, 0); parts.push(b); }
    }
    const frameGeom = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    scaleBoxUV(frameGeom, 1.3);
    const frame = new THREE.Mesh(frameGeom, this.crateFrameMat);
    frame.castShadow = false;
    frame.userData.noShadow = true;
    g.add(frame);
    return g;
  }

  _buildChairVisual() {
    const g = new THREE.Group();
    const parts = [];
    const add = (geo, x, y, z, rx = 0) => { geo.translate(x, y, z); parts.push(geo); };
    add(new THREE.BoxGeometry(0.44, 0.06, 0.44), 0, 0.46, 0);                 // seat
    add(new THREE.BoxGeometry(0.44, 0.42, 0.06), 0, 0.70, -0.19);              // back
    const seat = BufferGeometryUtils.mergeGeometries(parts, false); parts.forEach((p) => p.dispose());
    g.add(new THREE.Mesh(seat, this.chairMat));
    // steel base (5-star simplified cross + post)
    const lp = [new THREE.CylinderGeometry(0.03, 0.035, 0.42, 8).translate(0, 0.24, 0)];
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; lp.push(new THREE.BoxGeometry(0.04, 0.03, 0.34).translate(Math.sin(a) * 0.17, 0.04, Math.cos(a) * 0.17)); }
    const base = BufferGeometryUtils.mergeGeometries(lp, false); lp.forEach((p) => p.dispose());
    g.add(new THREE.Mesh(base, this.chairLegMat));
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  _buildBenchVisual() {
    const g = new THREE.Group();
    const slats = [];
    for (let i = 0; i < 4; i++) slats.push(new THREE.BoxGeometry(1.1, 0.05, 0.1).translate(0, 0.42, -0.18 + i * 0.12));
    slats.push(new THREE.BoxGeometry(1.1, 0.3, 0.05).translate(0, 0.66, -0.22));
    const sg = BufferGeometryUtils.mergeGeometries(slats, false); slats.forEach((p) => p.dispose());
    g.add(new THREE.Mesh(sg, this.benchWoodMat));
    const legs = [];
    for (const sx of [-0.45, 0.45]) {
      legs.push(new THREE.BoxGeometry(0.05, 0.42, 0.05).translate(sx, 0.21, 0.16));
      legs.push(new THREE.BoxGeometry(0.05, 0.42, 0.05).translate(sx, 0.21, -0.16));
      legs.push(new THREE.BoxGeometry(0.05, 0.03, 0.44).translate(sx, 0.44, 0));
    }
    const lg = BufferGeometryUtils.mergeGeometries(legs, false); legs.forEach((p) => p.dispose());
    g.add(new THREE.Mesh(lg, this.chairLegMat));
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  _buildPlanterVisual() {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.19, 0.44, 12), this.planterMat);
    pot.position.y = 0.22; pot.castShadow = true; pot.receiveShadow = true; g.add(pot);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), this.plantMat);
    bush.position.y = 0.58; bush.scale.set(1, 0.92, 1); bush.castShadow = true; g.add(bush);
    return g;
  }

  _buildGasVisual() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.62, 14), this.gasMat);
    body.position.y = 0.33; g.add(body);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.gasMat);
    shoulder.position.y = 0.64; g.add(shoulder);
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), this.gasSteelMat);
    valve.position.y = 0.86; g.add(valve);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), this.gasSteelMat);
    collar.position.y = 0.8; g.add(collar);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  _buildGlassVisual(def, typeDef) {
    const g = new THREE.Group();
    const key = this._fragKeyFor(def);
    const td = GLASS_TEMPLATES[key];
    if (key === 'vitrine') {
      // 마블 베이스 + 유리 진열장
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.86), this.marbleMat);
      base.position.y = 0.13; base.castShadow = true; base.receiveShadow = true; g.add(base);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(td.w, td.h, td.d), this.glassMat);
      glass.position.y = 0.26 + td.h / 2 - 0.02; g.add(glass);
      // edge frame
      const fr = new THREE.Mesh(new THREE.BoxGeometry(td.w + 0.04, 0.05, td.d + 0.04), this.glassFrameMat);
      fr.position.y = 0.26 + td.h; g.add(fr);
      return g;
    }
    const glass = new THREE.Mesh(new THREE.BoxGeometry(td.w, td.h, td.d), this.glassMat);
    glass.position.y = td.h / 2; g.add(glass);
    // top/bottom rail
    const rails = [];
    rails.push(new THREE.BoxGeometry(td.w + 0.06, 0.06, td.d + 0.05).translate(0, td.h, 0));
    rails.push(new THREE.BoxGeometry(td.w + 0.06, 0.06, td.d + 0.05).translate(0, 0.03, 0));
    const rg = BufferGeometryUtils.mergeGeometries(rails, false); rails.forEach((p) => p.dispose());
    const railMesh = new THREE.Mesh(rg, this.glassFrameMat);
    g.add(railMesh);
    return g;
  }

  _spawnObject(def, index) {
    const ctx = this.ctx;
    const typeDef = OBJECT_TYPES[def.type];
    if (!typeDef) return null;
    const size = def.size ?? 1.0;
    const rotY = def.rotY ?? 0;
    const sx = def.x ?? 0, sy = def.y ?? 0, sz = def.z ?? 0;
    const quat = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rotY);
    const root = new THREE.Group();
    root.position.set(sx, sy, sz);
    root.rotation.y = rotY;
    this.scene.add(root);

    let visual;
    let colliderDesc = null;
    let height = typeDef.height, halfW = typeDef.halfW, centerY = typeDef.height / 2, boundR = typeDef.radius;
    const gk = this._fragKeyFor(def);
    const td = GLASS_TEMPLATES[gk];

    switch (def.type) {
      case 'vase': visual = this._cloneModelGltf(this.assets.models.vase.scene); break;
      case 'bottle': {
        const node = this._bottleNode(def.variant ?? 0);
        visual = node.clone(true);
        visual.position.set(0, 0, 0);
        visual.rotation.set(0, (def.rotY ?? 0) + rnd(0, 6.28), 0);
        const drop = [];
        visual.traverse((o) => {
          if (o.isMesh) {
            if (o.material && /seal_cork/i.test(o.material.name)) { drop.push(o); return; }
            if (o.material && !/glass/i.test(o.material.name)) { drop.push(o); return; } // 라벨/포일 제거 → 1 draw call
            o.castShadow = true; o.receiveShadow = true;
          }
        });
        for (const d of drop) d.parent && d.parent.remove(d);
        break;
      }
      case 'tv': case 'monitor': visual = this._cloneModelGltf(this.assets.models.tv.scene); break;
      case 'drum': visual = this._cloneModelGltf(this.assets.models.drum.scene); break;
      case 'barrel': visual = this._cloneModelGltf(this.assets.models.barrel.scene); break;
      case 'crate': visual = this._buildCrateVisual(size); break;
      case 'gas': visual = this._buildGasVisual(); break;
      case 'chair': visual = this._buildChairVisual(); break;
      case 'bench': visual = this._buildBenchVisual(); break;
      case 'planter': visual = this._buildPlanterVisual(); break;
      case 'pillar_tall': { visual = new THREE.Mesh(this.geoms.pillar_tall, this.brickMat); visual.castShadow = true; visual.receiveShadow = true; break; }
      case 'pillar_short': { visual = new THREE.Mesh(this.geoms.pillar_short, this.brickMat); visual.castShadow = true; visual.receiveShadow = true; break; }
      case 'pedestal': { visual = new THREE.Mesh(this.geoms.pedestal, this.marbleMat); visual.castShadow = true; visual.receiveShadow = true; break; }
      case 'block': { visual = new THREE.Mesh(size < 0.7 ? this.geoms.block06 : this.geoms.block08, this.blockMat); visual.castShadow = true; visual.receiveShadow = true; break; }
      case 'wall_seg': { visual = new THREE.Mesh(this.geoms.wall_seg, this.brickMat); visual.castShadow = true; visual.receiveShadow = true; break; }
      case 'glass_pane': case 'glass_part': case 'glass_shop': case 'glass_booth': case 'vitrine': {
        visual = this._buildGlassVisual(def, typeDef);
        break;
      }
      default: visual = this._cloneModelGltf(this.assets.models.vase.scene);
    }
    root.add(visual);

    const R = ctx.RAPIER, world = ctx.world;
    const mp = MAT_PROPS[typeDef.matType] || MAT_PROPS.wood;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(sx, sy, sz)
        .setRotation(quatFromYaw(rotY))
        .setLinearDamping(0.12)
        .setAngularDamping(0.85)
    );
    switch (def.type) {
      case 'vase': colliderDesc = R.ColliderDesc.cylinder(0.205, 0.115).setTranslation(0, 0.205, 0); break;
      case 'bottle': colliderDesc = R.ColliderDesc.cylinder(0.165, 0.05).setTranslation(0, 0.165, 0); break;
      case 'tv': case 'monitor': colliderDesc = R.ColliderDesc.cuboid(0.3, 0.228, 0.235).setTranslation(0, 0.228, 0); break;
      case 'drum': colliderDesc = R.ColliderDesc.cylinder(0.44, 0.29).setTranslation(0, 0.44, 0); break;
      case 'barrel': colliderDesc = R.ColliderDesc.cylinder(0.465, 0.32).setTranslation(0, 0.465, 0); break;
      case 'gas': colliderDesc = R.ColliderDesc.cylinder(0.44, 0.2).setTranslation(0, 0.44, 0); height = 0.9; centerY = 0.45; halfW = 0.2; boundR = 0.34; break;
      case 'crate': colliderDesc = R.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setTranslation(0, size / 2, 0); halfW = size / 2; height = size; centerY = size / 2; boundR = size * 0.72; break;
      case 'chair': colliderDesc = R.ColliderDesc.cuboid(0.24, 0.425, 0.24).setTranslation(0, 0.425, 0); height = 0.85; centerY = 0.42; halfW = 0.24; boundR = 0.4; break;
      case 'bench': colliderDesc = R.ColliderDesc.cuboid(0.55, 0.23, 0.25).setTranslation(0, 0.23, 0); height = 0.46; centerY = 0.23; halfW = 0.55; boundR = 0.68; break;
      case 'planter': colliderDesc = R.ColliderDesc.cylinder(0.25, 0.24).setTranslation(0, 0.25, 0); height = 0.55; centerY = 0.3; halfW = 0.25; boundR = 0.34; break;
      case 'pillar_tall': colliderDesc = R.ColliderDesc.cuboid(0.45, 3.1, 0.45).setTranslation(0, 3.1, 0); break;
      case 'pillar_short': colliderDesc = R.ColliderDesc.cuboid(0.45, 0.6, 0.45).setTranslation(0, 0.6, 0); break;
      case 'pedestal': colliderDesc = R.ColliderDesc.cuboid(0.375, 0.55, 0.375).setTranslation(0, 0.55, 0); height = 1.1; centerY = 0.55; halfW = 0.375; boundR = 0.62; break;
      case 'block': {
        const s = size < 0.7 ? 0.6 : 0.8;
        colliderDesc = R.ColliderDesc.cuboid(s / 2, s / 2, s / 2).setTranslation(0, s / 2, 0);
        height = s; centerY = s / 2; halfW = s / 2; boundR = s * 0.62; break;
      }
      case 'wall_seg': colliderDesc = R.ColliderDesc.cuboid(1.1, 0.9, 0.15).setTranslation(0, 0.9, 0); height = 1.8; centerY = 0.9; halfW = 1.1; boundR = 1.2; break;
      case 'glass_pane': case 'glass_part': case 'glass_booth': {
        colliderDesc = R.ColliderDesc.cuboid(td.w / 2, td.h / 2, Math.max(0.04, td.d)).setTranslation(0, td.h / 2, 0);
        height = td.h; centerY = td.h / 2; halfW = td.w / 2; boundR = Math.hypot(td.w / 2, td.h / 2) * 0.8; break;
      }
      case 'glass_shop': {
        colliderDesc = R.ColliderDesc.cuboid(td.w / 2, td.h / 2, 0.06).setTranslation(0, td.h / 2, 0);
        height = td.h; centerY = td.h / 2; halfW = td.w / 2; boundR = Math.hypot(td.w / 2, td.h / 2) * 0.72; break;
      }
      case 'vitrine': {
        colliderDesc = R.ColliderDesc.cuboid(0.44, 0.78, 0.44).setTranslation(0, 0.78, 0);
        height = 1.5; centerY = 0.78; halfW = 0.44; boundR = 0.75; break;
      }
      default: colliderDesc = R.ColliderDesc.cylinder(0.2, 0.12).setTranslation(0, 0.2, 0);
    }
    colliderDesc.setDensity(mp.density).setFriction(mp.friction).setRestitution(mp.restitution).setCollisionGroups(CG.OBJECT);
    const collider = world.createCollider(colliderDesc, body);
    const info = { kind: 'object', ref: null };
    ctx.colliderMap.set(collider.handle, info);

    const obj = {
      id: this._nextId++,
      def, type: def.type, typeDef,
      fragKey: gk,
      root, body, collider, handle: collider.handle,
      pos: new THREE.Vector3(sx, sy, sz),
      quat: quat.clone(),
      rotY,
      height, halfW, centerY, boundR,
      hp: typeDef.hp, maxHp: typeDef.hp,
      points: typeDef.points, matType: typeDef.matType,
      explosive: !!typeDef.explosive,
      destroyed: false,
      wobble: 0,
      wobbleDir: new THREE.Vector3(),
      prevVy: 0,
      density: mp.density,
      small: ['vase', 'bottle', 'tv', 'monitor', 'gas', 'chair', 'planter', 'glass_pane', 'glass_part', 'glass_shop', 'glass_booth'].includes(def.type),
    };
    root.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    info.ref = obj;
    this.objs.push(obj);
    this.totalPoints += obj.points;
    this._applyObjShadows(obj);
    return obj;
  }

  _applyObjShadows(o) {
    const cast = this.smallCastShadow ? true : !o.small;
    o.root.traverse((m) => { if (m.isMesh) m.castShadow = m.userData.noShadow ? false : cast; });
  }

  applyShadowPolicy() {
    for (const o of this.objs) if (!o.destroyed) this._applyObjShadows(o);
    for (const batch of this.rubbleBatches.values()) if (batch.mesh) batch.mesh.castShadow = this.debrisShadows;
  }

  _fragKeyFor(def) {
    if (def.type === 'bottle') return 'bottle' + (def.variant ?? 0);
    if (def.type === 'crate') return (def.size && def.size < 0.9) ? 'crate075' : 'crate1';
    if (def.type === 'block') return (def.size && def.size < 0.7) ? 'block06' : 'block';
    if (def.type === 'glass_pane') return 'glass_pane';
    if (def.type === 'glass_part') return 'glass_part';
    if (def.type === 'glass_shop') return 'glass_shop';
    if (def.type === 'glass_booth') return 'glass_booth';
    if (def.type === 'vitrine') return 'vitrine';
    if (def.type === 'monitor') return 'tv';
    return def.type;
  }

  spawnAll(layout) {
    const ctx = this.ctx;
    if (layout) this.layout = layout;
    this.objs = [];
    this.debris = [];
    this.pending = [];
    this.totalPoints = 0;
    this.destroyedPoints = 0;
    this.destroyedCount = 0;
    this.secondaryEvents = 0;
    this.time = 0;
    this._rubbleDirty = false;
    // keep stage static obstacles (set by main before spawnAll)
    if (!ctx.stageObstacles) ctx.stageObstacles = [];
    ctx.obstacles = [...ctx.stageObstacles];
    for (const def of this.layout) {
      const o = this._spawnObject(def);
      if (o && o.typeDef.obstacle) this._addObstacle(o);
    }
    this.applyShadowPolicy();
  }

  _addObstacle(o) {
    const ctx = this.ctx;
    const hw = o.halfW;
    const ob = { minX: o.pos.x - hw, maxX: o.pos.x + hw, minZ: o.pos.z - hw, maxZ: o.pos.z + hw, top: o.pos.y + o.height, bottom: o.pos.y, ref: o };
    o.obstacle = ob;
    ctx.obstacles.push(ob);
  }

  _removeObstacle(o) {
    if (!o.obstacle) return;
    const arr = this.ctx.obstacles;
    const i = arr.indexOf(o.obstacle);
    if (i >= 0) arr.splice(i, 1);
    o.obstacle = null;
  }

  // ---------- queries ----------
  centerWorld(o, out = new THREE.Vector3()) {
    out.set(0, o.centerY, 0).applyQuaternion(o.quat).add(o.pos);
    return out;
  }

  closestPoint(o, p, out = new THREE.Vector3()) {
    const y0 = o.pos.y + Math.min(0.25, o.height * 0.3);
    const y1 = o.pos.y + Math.max(y0, o.height - Math.min(0.25, o.height * 0.3));
    const cy = Math.min(y1, Math.max(y0, p.y));
    return out.set(o.pos.x, cy, o.pos.z);
  }

  // ---------- physics sync ----------
  _syncFromBody(o) {
    if (!o || !o.body) return;
    const t = o.body.translation(), r = o.body.rotation();
    o.pos.set(t.x, t.y, t.z);
    o.quat.set(r.x, r.y, r.z, r.w);
  }

  _wakeAll() {
    for (const o of this.objs) {
      if (o.destroyed || !o.body) continue;
      o.body.wakeUp();
    }
  }

  // ---------- dynamic body accounting & caps ----------
  countDynamicBodies() {
    let n = 0;
    for (const o of this.objs) if (!o.destroyed && o.body) n++;
    n += this.debris.length;
    return n;
  }
  countAwakeBodies() {
    let n = 0;
    for (const o of this.objs) if (!o.destroyed && o.body && !o.body.isSleeping()) n++;
    for (const d of this.debris) if (d.body && !d.body.isSleeping()) n++;
    return n;
  }

  _enforceDynamicCap() {
    // 동적 바디가 하드 상한을 넘으면 잠든/오래된 조각부터 정적 잔해(병합)로 전환
    let guard = 0;
    while (this.debris.length > 0 && this.countDynamicBodies() > this.hardDynamic && guard++ < 200) {
      let pick = 0, best = Infinity;
      for (let i = 0; i < this.debris.length; i++) {
        const d = this.debris[i];
        let s = d.born * 0.05;
        if (d.body && d.body.isSleeping()) s -= 1000;
        if (d.level === 2) s -= 50;       // 2차 미세 조각을 먼저 정적으로
        if (s < best) { best = s; pick = i; }
      }
      this.freezeToRubble(pick);
    }
  }

  // ---------- damage & destruction ----------
  hit(o, dmg, point, dir, strength = 6, source = 'weapon', chain = 1) {
    if (!o || o.destroyed) return false;
    const ctx = this.ctx;
    this._syncFromBody(o);
    o.hp -= dmg;
    if (o.hp <= 0) {
      if (o.explosive) {
        const c = this.centerWorld(o, new THREE.Vector3());
        const ex = o.typeDef.explode;
        this.shatter(o, point, dir, strength * 1.15, true, source, chain);
        const nextChain = source === 'explosion' ? chain + 1 : 1;
        if (nextChain <= EXPLOSION.maxChainDepth) this.scheduleExplosion(c, ex, ex.delay, nextChain);
      } else {
        this.shatter(o, point, dir, strength, false, source, chain);
      }
      return true;
    }
    // v2.1(G-5): 피해 단계 시각·청각 피드백 — HP가 66%/33%를 넘으면 균열 데칼 + 균열음
    const f = o.maxHp > 0 ? o.hp / o.maxHp : 1;
    if (f < 0.66 && !o.dmgStage1) {
      o.dmgStage1 = true;
      ctx.audio.play('crack', point, { gain: 0.5, rate: 1.05 });
      // v2.2: 파괴 단계 자국은 총알 구멍이 아닌 둔기 압흔·균열(dent) — 오브젝트에 부착
      if (ctx.fx.addDent) ctx.fx.addDent(point, dir ? dir.clone().negate() : null, o.matType, 1.8, { kind: 'object', ref: o });
    }
    if (f < 0.33 && !o.dmgStage2) {
      o.dmgStage2 = true;
      ctx.audio.play('crack', point, { gain: 0.62, rate: 0.86 });
      if (ctx.fx.addDent) ctx.fx.addDent(point, dir ? dir.clone().negate() : null, o.matType, 2.4, { kind: 'object', ref: o });
    }
    o.wobble = 0.22 + (o.dmgStage2 ? 0.1 : 0);
    o.wobbleDir.copy(dir);
    if (o.body) {
      o.body.wakeUp();
      if (strength > 0) {
        const m = o.body.mass();
        const push = Math.min(2.4, strength * 0.1) * m;
        o.body.applyImpulse({ x: dir.x * push, y: Math.max(0, dir.y) * push * 0.15, z: dir.z * push }, true);
        o.body.applyTorqueImpulse({ x: dir.z * push * 0.05, y: rnd(-0.15, 0.15) * push * 0.04, z: -dir.x * push * 0.05 }, true);
      }
    }
    if (o.matType === 'metal') {
      ctx.audio.play('drumHit', point, { gain: 0.62, rate: 1.1 });
    } else if (o.matType === 'wood' || o.matType === 'brick' || o.matType === 'cement') {
      ctx.audio.play('knock', point, { gain: 0.55 });
    } else {
      ctx.audio.play('clink', point, { gain: 0.5 });
    }
    ctx.fx.sparks(point, dir, 6, 4.2, [2.4, 1.5, 0.6]);
    ctx.fx.dust(point, 0.2, 3, [0.24, 0.22, 0.2], 0.2, 0.4, 0.45);
    return false;
  }

  _spawnDebris(mesh, body, col, fr, level = 1, sub = null, matType = null) {
    const db = {
      mesh, body, collider: col, handle: col.handle,
      born: this.time, radius: fr.radius, matType: matType || fr.matType || 'concrete',
      level, sub: sub || null, subDelay: rnd(0.16, 0.38),
      age: 0, restT: 0, asleep: false,
    };
    this.ctx.colliderMap.set(col.handle, { kind: 'debris', ref: db });
    this.debris.push(db);
    return db;
  }

  shatter(o, point, dir, strength = 6, explosive = false, source = 'weapon', chain = 1) {
    if (o.destroyed) return;
    const ctx = this.ctx;
    this._syncFromBody(o);
    o.destroyed = true;
    o.breakSource = source; o.breakChain = chain;
    // v2.2: 대상이 부서지는 순간 그 오브젝트에 붙어 있던 모든 데칼(총알 구멍·압흔) 즉시 제거 — 공중에 떠다니는 데칼 방지
    if (ctx.fx && ctx.fx.removeDecalsFor) ctx.fx.removeDecalsFor(o);
    const tpl = this.templates.get(o.fragKey);
    const center = this.centerWorld(o, new THREE.Vector3());
    const mp = MAT_PROPS[o.matType] || MAT_PROPS.wood;

    ctx.scene.remove(o.root);
    if (o.body) { ctx.world.removeRigidBody(o.body); o.body = null; }
    if (o.handle !== null && o.handle !== undefined) { ctx.colliderMap.delete(o.handle); o.handle = null; }
    this._removeObstacle(o);
    this._wakeAll();

    if (tpl) {
      const R = ctx.RAPIER, world = ctx.world;
      const quat = o.quat;
      const sorted = tpl.frags.map((fr) => ({ fr, r: fr.radius })).sort((a, b) => b.r - a.r);
      const reserve = sorted.length > 4 ? Math.min(4, Math.floor(sorted.length * 0.25)) : 0;
      const budget = Math.min(this.maxFragsPerObject || 30, sorted.length - reserve);
      const physList = sorted.slice(0, Math.max(1, budget)).map((x) => x.fr);
      const rubbleList = sorted.slice(Math.max(1, budget)).map((x) => x.fr);

      for (const fr of physList) {
        // 동적 바디 하드 상한 도달 시 나머지는 정적 잔해로
        if (this.countDynamicBodies() >= this.hardDynamic) {
          _m1.compose(o.pos, quat, _v3.set(1, 1, 1));
          this._addFragToRubble(fr, _m1);
          continue;
        }
        const wp = _v1.copy(fr.center).applyQuaternion(quat).add(o.pos).clone();
        const mesh = new THREE.Mesh(fr.geom, fr.mats);
        mesh.position.copy(wp);
        mesh.quaternion.copy(quat);
        mesh.castShadow = this.debrisShadows;
        mesh.receiveShadow = false;
        ctx.scene.add(mesh);

        const bd = R.RigidBodyDesc.dynamic()
          .setTranslation(wp.x, wp.y, wp.z)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          .setLinearDamping(0.08).setAngularDamping(0.5);
        const body = world.createRigidBody(bd);
        let cd = R.ColliderDesc.convexHull(fr.hull);
        if (!cd) cd = R.ColliderDesc.cuboid(fr.box.hx, fr.box.hy, fr.box.hz);
        cd.setDensity(o.density).setFriction(mp.friction).setRestitution(mp.restitution).setCollisionGroups(CG.DEBRIS);
        const col = world.createCollider(cd, body);

        const out = _v2.copy(wp).sub(center);
        out.y *= 0.35;
        if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0, rnd(-1, 1));
        out.normalize();
        const massScale = Math.sqrt(Math.min(1.15, 0.17 / Math.max(0.06, fr.radius)));
        const sp = (1.8 + Math.random() * 1.8 + strength * 0.32) * massScale * mp.spread * (explosive ? 1.45 : 1);
        body.setLinvel({
          x: out.x * sp + dir.x * strength * 0.35 * massScale + rnd(-0.4, 0.4),
          y: (Math.abs(out.y) * sp * 0.6 + 0.5 + Math.random() * 1.0 + Math.max(0, dir.y) * strength * 0.15) * mp.lift,
          z: out.z * sp + dir.z * strength * 0.35 * massScale + rnd(-0.4, 0.4),
        }, true);
        body.setAngvel({ x: rnd(-mp.spin, mp.spin), y: rnd(-mp.spin, mp.spin), z: rnd(-mp.spin, mp.spin) }, true);

        this._spawnDebris(mesh, body, col, fr, 1, fr.sub || null, o.matType);
      }
      if (rubbleList.length) {
        for (const fr of rubbleList) {
          const span = Math.max(0.35, o.boundR * 1.05);
          const ang = rnd(0, Math.PI * 2), dist = rnd(0.1, span);
          const px = clamp(o.pos.x + Math.cos(ang) * dist, -15, 15);
          const pz = clamp(o.pos.z + Math.sin(ang) * dist, -13, 13);
          const rest = Math.min(fr.box.hx, fr.box.hy, fr.box.hz);
          _eW.set(rnd(-0.3, 0.3), rnd(0, Math.PI * 2), rnd(-0.3, 0.3));
          _qW.setFromEuler(_eW);
          _m1.compose(_v3.set(px, Math.max(0.012, rest * rnd(0.45, 0.95)), pz), _qW, new THREE.Vector3(1, 1, 1));
          this._addFragToRubble(fr, _m1);
        }
      }
    }
    this._enforceDebrisCap();

    ctx.fx.breakBurst(center, o.matType, Math.max(0.28, o.boundR));
    ctx.audio.play(BREAK_SOUND[o.matType] || 'woodBreak', center, { gain: 0.95, ref: 4.5 });
    this.destroyedPoints += o.points;
    this.destroyedCount++;
    if (ctx.onBreak) ctx.onBreak(o);
  }

  /** 조명 파괴 시 떨어지는 유리 파편 (소형 dynamic debris) */
  spawnLightShards(pos, fx, count = 5) {
    const ctx = this.ctx;
    if (!ctx.RAPIER) return;
    const R = ctx.RAPIER, world = ctx.world;
    const n = Math.min(count, Math.max(0, this.hardDynamic - this.countDynamicBodies()));
    for (let i = 0; i < n; i++) {
      const geo = this.lightShardGeoms[i % this.lightShardGeoms.length];
      const mesh = new THREE.Mesh(geo, this.glassShardMat);
      mesh.position.copy(pos);
      mesh.rotation.set(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3));
      mesh.castShadow = this.debrisShadows;
      ctx.scene.add(mesh);
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x + rnd(-0.2, 0.2), pos.y - 0.05, pos.z + rnd(-0.2, 0.2))
        .setLinearDamping(0.1).setAngularDamping(0.4));
      let cd = R.ColliderDesc.cuboid(0.04, 0.05, 0.012);
      cd.setDensity(260).setFriction(0.45).setRestitution(0.22).setCollisionGroups(CG.DEBRIS);
      const col = world.createCollider(cd, body);
      body.setLinvel({ x: rnd(-1.6, 1.6), y: rnd(-0.2, 1.2), z: rnd(-1.6, 1.6) }, true);
      body.setAngvel({ x: rnd(-10, 10), y: rnd(-10, 10), z: rnd(-10, 10) }, true);
      const fr = { radius: 0.06, box: { hx: 0.04, hy: 0.05, hz: 0.012 } };
      this._spawnDebris(mesh, body, col, fr, 2, null, 'glass');
    }
    this._enforceDynamicCap();
  }

  /**
   * v2.1: 정적 소품(액자·차양·컨테이너·셔터 등) 파괴 시 파편 생성.
   * 기존 파편 파이프라인(debris → 정착 → 정적 잔해 병합)을 그대로 재사용한다.
   */
  spawnChunks(center, opts = {}) {
    const ctx = this.ctx;
    if (!ctx.RAPIER || !ctx.world) return 0;
    const R = ctx.RAPIER, world = ctx.world;
    const w = Math.max(0.12, opts.w ?? 1), h = Math.max(0.12, opts.h ?? 1), d = Math.max(0.05, opts.d ?? 0.2);
    const flat = !!opts.flat;
    const target = Math.max(3, Math.min(14, Math.floor(opts.count ?? 7)));
    let nx, ny, nz;
    if (opts.nx && opts.ny) { nx = opts.nx; ny = opts.ny; nz = opts.nz || 1; }
    else if (flat) {
      nx = Math.max(2, Math.min(5, Math.round(Math.sqrt(target * (w / Math.max(0.2, h)) * 1.2))));
      ny = Math.max(1, Math.min(4, Math.round(target / nx)));
      nz = 1;
    } else {
      nx = 2; ny = Math.max(1, Math.round(Math.cbrt(target / 2))); nz = Math.max(1, Math.round(target / (nx * ny)));
    }
    const matByType = {
      metal: this.innerMetal, brick: this.innerBrick, concrete: this.innerBrick, cement: this.innerBrick, stone: this.innerCeramic,
      ceramic: this.innerCeramic, wood: this.innerWood, canvas: this.innerWood, fabric: this.innerWood, plastic: this.innerWood, glass: this.innerGlass,
    };
    const outer = opts.material || null;
    const mat = outer || matByType[opts.matType] || this.innerWood;
    const mp = MAT_PROPS[opts.matType] || MAT_PROPS.wood;
    const dir = opts.dir || new THREE.Vector3(0, 0.3, 1);
    const strength = opts.strength ?? 6;
    const cw = w / nx, ch = h / ny, cd = d / nz;
    let made = 0;
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) {
      if (made >= target) break;
      if (this.countDynamicBodies() >= this.hardDynamic) break;
      const px = center.x - w / 2 + cw * (ix + 0.5) + rnd(-0.04, 0.04) * cw;
      const py = center.y - h / 2 + ch * (iy + 0.5) + rnd(-0.04, 0.04) * ch;
      const pz = center.z - d / 2 + cd * (iz + 0.5) + rnd(-0.04, 0.04) * cd;
      const geo = new THREE.BoxGeometry(cw * rnd(0.86, 1.0), ch * rnd(0.86, 1.0), cd * rnd(0.86, 1.0));
      geo.clearGroups();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, Math.max(0.05, py), pz);
      mesh.rotation.set(rnd(-0.15, 0.15), rnd(-0.25, 0.25), rnd(-0.15, 0.15));
      mesh.castShadow = this.debrisShadows; mesh.receiveShadow = false;
      ctx.scene.add(mesh);
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(mesh.position.x, mesh.position.y, mesh.position.z)
        .setLinearDamping(0.08).setAngularDamping(0.45));
      const colDesc = R.ColliderDesc.cuboid(cw * 0.44, ch * 0.44, Math.max(0.02, cd * 0.44))
        .setDensity(mp.density).setFriction(mp.friction).setRestitution(mp.restitution).setCollisionGroups(CG.DEBRIS);
      const col = world.createCollider(colDesc, body);
      const out = new THREE.Vector3(px - center.x, py - center.y, pz - center.z);
      if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0.2, rnd(-1, 1));
      out.normalize();
      const sp = 1.2 + strength * 0.28 * mp.spread;
      body.setLinvel({
        x: out.x * sp + dir.x * strength * 0.32 + rnd(-0.5, 0.5),
        y: (Math.abs(out.y) * sp * 0.7 + 0.7 + Math.random() * 1.1 + Math.max(0, dir.y) * strength * 0.18) * mp.lift,
        z: out.z * sp + dir.z * strength * 0.32 + rnd(-0.5, 0.5),
      }, true);
      body.setAngvel({ x: rnd(-mp.spin, mp.spin), y: rnd(-mp.spin, mp.spin), z: rnd(-mp.spin, mp.spin) }, true);
      const fr = { radius: Math.max(cw, ch, cd) * 0.5, box: { hx: cw / 2, hy: ch / 2, hz: cd / 2 } };
      this._spawnDebris(mesh, body, col, fr, 1, null, opts.matType);
      made++;
    }
    this._enforceDebrisCap();
    return made;
  }

  /** 무기/폭발이 기존 파편(2차 미세 파쇄 가능 조각)을 맞혔을 때 */
  hitDebris(db, dmg, point, dir, impulse = 6) {
    if (!db || !db.body) return false;
    if (db.sub && !db.destroyed) {
      this.shatterDebris(db);
      return true;
    }
    const m = db.body.mass();
    db.body.wakeUp();
    db.body.applyImpulse({ x: dir.x * m * impulse * 0.55, y: (dir.y + 0.25) * m * impulse * 0.55, z: dir.z * m * impulse * 0.55 }, true);
    return false;
  }

  // ---------- 2차 미세 파쇄 ----------
  shatterDebris(db) {
    if (!db || db.destroyed || !db.sub || !db.sub.length) return;
    const ctx = this.ctx;
    const idx = this.debris.indexOf(db);
    if (idx < 0) return;
    if (this.countDynamicBodies() > this.maxDynamic * 0.8) {
      // 전역 상한의 80% 도달 → 2차 중단, 정적 잔해로 전환
      this.freezeToRubble(idx);
      return;
    }
    db.destroyed = true; db.dead = true;
    if (ctx.fx && ctx.fx.removeDecalsFor) ctx.fx.removeDecalsFor(db);
    const R = ctx.RAPIER, world = ctx.world;
    const p = db.body.translation(), q = db.body.rotation();
    const basePos = new THREE.Vector3(p.x, p.y, p.z);
    const baseQuat = new THREE.Quaternion(q.x, q.y, q.z, q.w);
    const vel = db.body.linvel();
    // 원본 제거
    ctx.scene.remove(db.mesh);
    ctx.colliderMap.delete(db.handle);
    try { world.removeRigidBody(db.body); } catch (e) { /* noop */ }
    this.debris.splice(idx, 1);
    this.secondaryEvents++;

    const sub = db.sub.slice(0, 4);
    const budget = this.hardDynamic - this.countDynamicBodies();
    for (let i = 0; i < sub.length; i++) {
      const fr = sub[i];
      const wp = _v1.copy(fr.center).applyQuaternion(baseQuat).add(basePos).clone();
      if (i >= budget) {
        _m1.compose(wp, baseQuat, _v3.set(1, 1, 1));
        this._addFragToRubble(fr, _m1);
        continue;
      }
      const mesh = new THREE.Mesh(fr.geom, fr.mats);
      mesh.position.copy(wp);
      mesh.quaternion.copy(baseQuat);
      mesh.castShadow = this.debrisShadows;
      ctx.scene.add(mesh);
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(wp.x, wp.y, wp.z)
        .setRotation({ x: baseQuat.x, y: baseQuat.y, z: baseQuat.z, w: baseQuat.w })
        .setLinearDamping(0.1).setAngularDamping(0.6));
      let cd = R.ColliderDesc.convexHull(fr.hull);
      if (!cd) cd = R.ColliderDesc.cuboid(fr.box.hx, fr.box.hy, fr.box.hz);
      cd.setDensity(300).setFriction(0.6).setRestitution(0.14).setCollisionGroups(CG.DEBRIS);
      const col = world.createCollider(cd, body);
      body.setLinvel({
        x: vel.x * 0.55 + (wp.x - basePos.x) * 6 + rnd(-0.9, 0.9),
        y: Math.max(0.4, vel.y * 0.4) + rnd(0.2, 1.3),
        z: vel.z * 0.55 + (wp.z - basePos.z) * 6 + rnd(-0.9, 0.9),
      }, true);
      body.setAngvel({ x: rnd(-12, 12), y: rnd(-12, 12), z: rnd(-12, 12) }, true);
      const frInfo = { radius: fr.radius, box: fr.box };
      this._spawnDebris(mesh, body, col, frInfo, 2, null);
    }
    // 작은 먼지/재 파티클
    ctx.fx.dust(basePos, Math.max(0.18, db.radius * 0.8), 3, [0.35, 0.33, 0.3], 0.2, 0.4, 0.5);
    if (Math.random() < 0.5) ctx.audio.play('knock', basePos, { gain: 0.28, rate: rnd(1.5, 2.1) });
    this._enforceDynamicCap();
  }

  // ---------- batched static rubble (정착 조각 → 재질별 1 draw call 병합) ----------
  _splitFragByMaterial(fr) {
    const mats = Array.isArray(fr.mats) ? fr.mats : [fr.mats];
    const g = fr.geom;
    const out = [];
    try {
      const ng = g.index ? g.toNonIndexed() : g;
      const pos = ng.attributes.position, nor = ng.attributes.normal, uv = ng.attributes.uv;
      const groups = ng.groups && ng.groups.length ? ng.groups : [{ start: 0, count: pos.count, materialIndex: 0 }];
      for (const grp of groups) {
        const mi = Math.min(mats.length - 1, grp.materialIndex || 0);
        const mat = mats[mi];
        const start = grp.start, cnt = grp.count;
        const sub = new THREE.BufferGeometry();
        const pArr = pos.array.subarray(start * 3, (start + cnt) * 3);
        const nArr = nor ? nor.array.subarray(start * 3, (start + cnt) * 3) : null;
        const uArr = uv ? uv.array.subarray(start * 2, (start + cnt) * 2) : new Float32Array((cnt) * 2);
        sub.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pArr), 3));
        if (nArr) sub.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nArr), 3));
        else { sub.computeVertexNormals(); }
        sub.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uArr), 2));
        out.push({ mat, geom: sub });
      }
      if (ng !== g) ng.dispose();
    } catch (e) {
      out.push({ mat: mats[0], geom: g.clone() });
    }
    return out;
  }

  _addFragToRubble(fr, matrix) {
    const parts = this._splitFragByMaterial(fr);
    for (const part of parts) {
      let b = this.rubbleBatches.get(part.mat.uuid);
      if (!b) { b = { mat: part.mat, list: [], mesh: null, geom: null }; this.rubbleBatches.set(part.mat.uuid, b); }
      b.list.push({ geom: part.geom, matrix: matrix.clone() });
    }
    // 전역 잔해 조각 수 상한: 오래된 것부터 제거
    let total = 0;
    for (const b of this.rubbleBatches.values()) total += b.list.length;
    while (total > this.maxRubblePieces) {
      let picked = null;
      for (const b of this.rubbleBatches.values()) {
        if (!b.list.length) continue;
        if (!picked || b.list[0].birth < picked.list[0].birth) picked = b;
      }
      if (!picked) break;
      picked.list.shift();
      total--;
    }
    // tag birth on last added for ordering
    for (const part of parts) {
      const b = this.rubbleBatches.get(part.mat.uuid);
      if (b && b.list.length) b.list[b.list.length - 1].birth = this.time;
    }
    this._rubbleDirty = true;
  }

  _flushRubble() {
    if (!this._rubbleDirty) return;
    this._rubbleDirty = false;
    const ctx = this.ctx;
    for (const b of this.rubbleBatches.values()) {
      const geoms = [];
      for (const it of b.list) {
        const g = it.geom.clone();
        g.applyMatrix4(it.matrix);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (g.index) { const ng = g.toNonIndexed(); g.dispose(); geoms.push(ng); } else geoms.push(g);
      }
      let merged = null;
      if (geoms.length === 1) merged = geoms[0];
      else if (geoms.length > 1) {
        merged = BufferGeometryUtils.mergeGeometries(geoms, false);
        geoms.forEach((g) => g.dispose());
      }
      if (b.geom) { try { b.geom.dispose(); } catch (e) { /* noop */ } b.geom = null; }
      if (!merged) {
        if (b.mesh) { ctx.scene.remove(b.mesh); b.mesh = null; }
        continue;
      }
      merged.computeBoundingSphere();
      b.geom = merged;
      if (!b.mesh) {
        b.mesh = new THREE.Mesh(merged, b.mat);
        b.mesh.castShadow = this.debrisShadows;
        b.mesh.receiveShadow = false;
        b.mesh.name = 'rubble_batch';
        b.mesh.frustumCulled = true;
        ctx.scene.add(b.mesh);
      } else {
        b.mesh.geometry = merged;
      }
    }
  }

  clearRubble() {
    const ctx = this.ctx;
    for (const b of this.rubbleBatches.values()) {
      if (b.mesh) ctx.scene.remove(b.mesh);
      if (b.geom) { try { b.geom.dispose(); } catch (e) { /* noop */ } }
      for (const it of b.list) { try { it.geom.dispose(); } catch (e) { /* noop */ } }
    }
    this.rubbleBatches.clear();
    this._rubbleDirty = false;
  }

  freezeToRubble(index) {
    const db = this.debris[index];
    if (!db) return;
    const ctx = this.ctx;
    db.dead = true;
    if (ctx.fx && ctx.fx.removeDecalsFor) ctx.fx.removeDecalsFor(db);
    ctx.scene.remove(db.mesh);
    if (db.handle !== null && db.handle !== undefined) ctx.colliderMap.delete(db.handle);
    try { ctx.world.removeRigidBody(db.body); } catch (e) { /* noop */ }
    // 현재 변환을 정적 잔해 배치로
    const fr = { geom: db.mesh.geometry, mats: db.mesh.material, radius: db.radius };
    _m1.compose(db.mesh.position, db.mesh.quaternion, _v3.set(1, 1, 1));
    this._addFragToRubble(fr, _m1);
    this.debris.splice(index, 1);
  }

  _enforceDebrisCap() {
    if (this.debris.length <= this.maxDebris) return;
    while (this.debris.length > this.maxDebris) {
      let pick = 0, best = Infinity;
      for (let i = 0; i < this.debris.length; i++) {
        const d = this.debris[i];
        const age = this.time - d.born;
        let s = (d.radius || 0.1) * 80;
        if (d.body.isSleeping()) s -= 40; else s += 60;
        if (d.level === 2) s -= 20;
        if (age < 0.9) s += 45;
        s -= age * 0.25;
        if (s < best) { best = s; pick = i; }
      }
      this.freezeToRubble(pick);
    }
  }

  scheduleExplosion(pos, ex, delay = 0.16, chain = 1) {
    this.pending.push({ t: this.time + delay, pos: pos.clone(), opts: { radius: ex.radius, damage: ex.damage, impulse: ex.impulse, chain } });
  }

  explodeAt(pos, opts = {}) {
    const ctx = this.ctx;
    const chain = Math.max(1, opts.chain | 0 || 1);
    const dMult = Math.pow(EXPLOSION.chainDamageDecay, chain - 1);
    const rMult = Math.pow(EXPLOSION.chainRadiusDecay, chain - 1);
    const iMult = Math.pow(EXPLOSION.chainImpulseDecay, chain - 1);
    const radius = (opts.radius ?? 3.5) * rMult;
    const damage = (opts.damage ?? 250) * dMult;
    const impulse = (opts.impulse ?? 14) * iMult;
    ctx.fx.explosion(pos, radius);
    // v2.1(G-5): 폭발 그을음(스코치 마크) — 맞은 면이 있으면 그 면에, 공중 폭발이면 가장 가까운 표면에
    // v2.2: 그을음도 명중한 대상(소유자)에 부착 — 대상이 부서지면 함께 제거됨
    try {
      if (ctx.fx && ctx.fx.addScorch) {
        if (opts.normal) {
          ctx.fx.addScorch(pos, opts.normal, Math.min(3.6, Math.max(1.1, radius * 0.95)), opts.owner || null);
        } else {
          const dirs = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
          let bestHit = null, bestD = 2.4;
          const org = { x: pos.x, y: Math.max(0.06, pos.y), z: pos.z };
          for (const dd of dirs) {
            const h = rayCast(ctx, org, { x: dd[0], y: dd[1], z: dd[2] }, 2.4, true);
            if (h && h.toi > 0.02 && h.toi < bestD) { bestD = h.toi; bestHit = h; }
          }
          if (bestHit) {
            const bi = ctx.colliderMap ? ctx.colliderMap.get(bestHit.handle) : null;
            const bOwner = bi && (bi.kind === 'object' || bi.kind === 'prop' || bi.kind === 'debris') ? { kind: bi.kind, ref: bi.ref } : null;
            ctx.fx.addScorch(bestHit.point, bestHit.normal || new THREE.Vector3(0, 1, 0), Math.min(3.8, Math.max(1.2, radius * 1.0)), bOwner);
          }
        }
      }
    } catch (e) { /* 데칼 실패는 게임 진행에 영향 없음 */ }
    ctx.audio.play('explosion', pos, { gain: chain > 1 ? 0.8 : 1.0, ref: 7, rolloff: 0.85 });
    ctx.audio.play('thud', null, { gain: 0.5, rate: 0.75 });
    const cam = ctx.camera.getWorldPosition(_v1);
    const dp = cam.distanceTo(pos);
    ctx.addShake(Math.min(1, Math.max(0.1, 1 - dp / (radius * 3.4)) * 1.05));
    // v2.2: 폭발 타격감 — 히트스톱(연쇄 22~45ms) + 화면 가장자리 충격 비네트 + 진동 + 킬 히트마커
    if (ctx.hitstop) ctx.hitstop(Math.min(0.045, 0.03 + 0.005 * (chain - 1)));
    if (ctx.ui) {
      if (ctx.ui.killMarker) ctx.ui.killMarker();
      if (ctx.ui.impactFlash) {
        const prox = Math.min(1, Math.max(0, 1 - dp / (radius * 4.5)));
        if (prox > 0.02) ctx.ui.impactFlash(prox > 0.38 || chain > 1);
      }
    }
    if (ctx.buzz) {
      const prox = Math.min(1, Math.max(0, 1 - dp / (radius * 4.5)));
      ctx.buzz(Math.round(16 + 26 * prox));
    }

    // 조명 피해
    if (ctx.lights && ctx.lights.explodeHit) ctx.lights.explodeHit(pos, radius, damage, chain);

    // intact destructibles
    for (const o of this.objs) {
      if (o.destroyed) continue;
      const cp = this.closestPoint(o, pos, _v2);
      const dist = cp.distanceTo(pos);
      if (dist > radius + o.boundR * 0.7) continue;
      const fall = Math.max(0, 1 - Math.max(0, dist - o.boundR * 0.45) / radius);
      if (fall <= 0.02) continue;
      const dmg = damage * Math.pow(fall, 1.05);
      if (dmg < 2) continue;
      _v3.copy(cp).sub(pos);
      if (_v3.lengthSq() < 1e-4) _v3.set(0, 1, 0);
      _v3.y += 0.35; _v3.normalize();
      this.hit(o, dmg, pos, _v3, impulse * (0.35 + fall * 0.9), 'explosion', chain);
    }
    // v2.1: 폭발이 정적 소품(컨테이너·액자·차양·배전함·파렛트 등)도 타격
    if (ctx.props && ctx.props.props) {
      for (const prop of ctx.props.props) {
        if (prop.destroyed) continue;
        const c = Math.cos(prop.ry || 0), s = Math.sin(prop.ry || 0);
        const dxw = pos.x - prop.x, dzw = pos.z - prop.z;
        const lx = dxw * c + dzw * s, lz = -dxw * s + dzw * c;
        const ly = pos.y - prop.y;
        const qx = Math.max(-prop.hx, Math.min(prop.hx, lx));
        const qy = Math.max(-prop.hy, Math.min(prop.hy, ly));
        const qz = Math.max(-prop.hz, Math.min(prop.hz, lz));
        const dist = Math.hypot(lx - qx, ly - qy, lz - qz);
        if (dist > radius + 0.35) continue;
        const fall = Math.max(0, 1 - dist / radius);
        if (fall <= 0.02) continue;
        const pdmg = damage * Math.pow(fall, 1.05);
        if (pdmg < 2) continue;
        const wx = prop.x + qx * c - qz * s, wy = prop.y + qy, wz = prop.z + qx * s + qz * c;
        const pt = new THREE.Vector3(wx, wy, wz);
        const dv = _v3.copy(pt).sub(pos);
        if (dv.lengthSq() < 1e-4) dv.set(0, 1, 0);
        dv.normalize();
        ctx.props.hit(prop, pdmg, pt, dv.clone(), impulse * (0.35 + fall * 0.9), 'explosion');
      }
    }
    this._wakeAll();
    // debris impulse + 2차 파쇄 (가까운 sub 조각 최대 5개)
    const rOut = radius * 1.3;
    let subBurst = 0;
    for (const db of this.debris) {
      if (!db.body) continue;
      const p = db.body.translation();
      const dx = p.x - pos.x, dy = p.y - pos.y, dz = p.z - pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > rOut * rOut) continue;
      const d = Math.sqrt(d2) || 0.001;
      if (db.sub && subBurst < 5 && d < radius) { this.shatterDebris(db); subBurst++; continue; }
      const fall = Math.max(0, 1 - d / rOut);
      const m = db.body.mass();
      const k = impulse * fall * 0.8 * m / d;
      db.body.wakeUp();
      db.body.applyImpulse({ x: dx * k, y: (dy + 0.7) * k, z: dz * k }, true);
      db.body.applyTorqueImpulse({ x: rnd(-1, 1) * m * 0.2, y: rnd(-1, 1) * m * 0.2, z: rnd(-1, 1) * m * 0.2 }, true);
    }
    this._enforceDynamicCap();
  }

  removeDebrisAt(index) {
    const db = this.debris[index];
    if (!db) return;
    db.dead = true;
    if (this.ctx.fx && this.ctx.fx.removeDecalsFor) this.ctx.fx.removeDecalsFor(db);
    this.ctx.scene.remove(db.mesh);
    if (db.handle !== null && db.handle !== undefined) this.ctx.colliderMap.delete(db.handle);
    try { this.ctx.world.removeRigidBody(db.body); } catch (e) { /* already removed */ }
    this.debris.splice(index, 1);
  }

  update(dt) {
    this.time += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.time >= this.pending[i].t) {
        const e = this.pending[i];
        this.pending.splice(i, 1);
        this.explodeAt(e.pos, e.opts);
      }
    }
    // dynamic objects
    for (const o of this.objs) {
      if (o.destroyed || !o.body) continue;
      const t = o.body.translation(), r = o.body.rotation();
      o.pos.set(t.x, t.y, t.z);
      o.quat.set(r.x, r.y, r.z, r.w);

      const vy = o.body.linvel().y;
      if (o.prevVy < -6.2 && vy > o.prevVy * 0.4) {
        const dmg = (-o.prevVy - 5.0) * 6.5;
        if (dmg > 2) {
          _v1.set(t.x, t.y + o.centerY, t.z);
          this.hit(o, dmg, _v1, _v2.set(0, 1, 0), 0, 'impact');
          if (o.destroyed) { o.prevVy = 0; continue; }
        }
      }
      o.prevVy = vy;

      o.root.position.set(t.x, t.y, t.z);
      o.root.quaternion.set(r.x, r.y, r.z, r.w);
      if (o.wobble > 0) {
        o.wobble -= dt;
        const k = Math.max(0, o.wobble / 0.22);
        const w = Math.sin(o.wobble * 58) * 0.05 * k;
        _eW.set(w * o.wobbleDir.z, 0, -w * o.wobbleDir.x);
        _qW.setFromEuler(_eW);
        o.root.quaternion.multiply(_qW);
        if (o.wobble <= 0) o.wobble = 0;
      }
      if (o.obstacle) {
        const hw = o.halfW;
        o.obstacle.minX = t.x - hw; o.obstacle.maxX = t.x + hw;
        o.obstacle.minZ = t.z - hw; o.obstacle.maxZ = t.z + hw;
        o.obstacle.bottom = t.y; o.obstacle.top = t.y + o.height;
      }
    }
    // debris: sync + 2차 미세 파쇄 트리거 + 정착 → sleep → 정적 잔해
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const db = this.debris[i];
      if (!db.body) continue;
      const p = db.body.translation();
      if (p.y < -4 || Math.abs(p.x) > 20 || Math.abs(p.z) > 20) { this.removeDebrisAt(i); continue; }
      const r = db.body.rotation();
      db.mesh.position.set(p.x, p.y, p.z);
      db.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      db.age += dt;
      const v = db.body.linvel(), av = db.body.angvel();
      const sp2 = v.x * v.x + v.y * v.y + v.z * v.z;
      const an2 = av.x * av.x + av.y * av.y + av.z * av.z;

      // 2차 미세 파쇄: 큰 1차 조각이 바닥 근처/느려지면 3~4조각으로 분쇄
      if (db.sub && db.age > db.subDelay && (p.y < 0.55 || sp2 < 1.0)) {
        this.shatterDebris(db);
        continue;
      }
      // 정착 판정 → sleep → 정적 잔해 병합
      if (sp2 < 0.035 && an2 < 0.12) {
        db.restT += dt;
        if (db.restT > 0.55 && !db.asleep) { db.asleep = true; try { db.body.sleep(); } catch (e) { /* noop */ } }
        if (db.restT > 1.05) { this.freezeToRubble(i); continue; }
      } else {
        db.restT = 0; db.asleep = false;
      }
    }
    // 정적 잔해 병합 플러시 (0.22초 스로틀)
    this._rubbleFlushT += dt;
    if (this._rubbleDirty && this._rubbleFlushT > 0.22) {
      this._rubbleFlushT = 0;
      this._flushRubble();
    }
  }

  /** 공유 지오메트리 목록 (오브젝트 제거 시 dispose하면 안 되는 것들) */
  _collectSharedGeoms() {
    const set = new Set();
    for (const g of Object.values(this.geoms)) set.add(g);
    for (const g of Object.values(this.glassGeoms)) set.add(g);
    for (const g of this.lightShardGeoms) set.add(g);
    for (const t of this.templates.values()) {
      for (const fr of t.frags) {
        set.add(fr.geom);
        if (fr.sub) for (const s of fr.sub) set.add(s.geom);
      }
    }
    for (const k of Object.keys(this.assets.models)) {
      this.assets.models[k].scene.traverse((o) => { if (o.isMesh) set.add(o.geometry); });
    }
    this._sharedGeoms = set;
  }

  /** 현재 스테이지의 파괴 오브젝트·파편·잔해를 전부 제거 (스테이지 전환용, 재스폰 없음) */
  clearAll() {
    const ctx = this.ctx;
    if (!this._sharedGeoms) this._collectSharedGeoms();
    this.pending = [];
    for (const db of this.debris) {
      ctx.scene.remove(db.mesh);
      if (db.handle !== null && db.handle !== undefined) ctx.colliderMap.delete(db.handle);
      try { ctx.world.removeRigidBody(db.body); } catch (e) { /* noop */ }
    }
    this.debris = [];
    this.clearRubble();
    for (const rb of this.rubble) { if (rb && rb.mesh) ctx.scene.remove(rb.mesh); }
    this.rubble = [];
    for (const o of this.objs) {
      ctx.scene.remove(o.root);
      // 오브젝트 전용 지오메트리(상자 테두리·의자·벤치·가스통·유리 틀 등)는 dispose — 공유 지오메트리는 유지
      o.root.traverse((m) => {
        if (m.isMesh && m.geometry && !this._sharedGeoms.has(m.geometry)) {
          try { m.geometry.dispose(); } catch (e) { /* noop */ }
        }
      });
      if (o.body) { try { ctx.world.removeRigidBody(o.body); } catch (e) { /* noop */ } o.body = null; }
      if (o.handle !== null && o.handle !== undefined) ctx.colliderMap.delete(o.handle);
    }
    this.objs = [];
    this.totalPoints = 0;
    this.destroyedPoints = 0;
    this.destroyedCount = 0;
    this.secondaryEvents = 0;
    this._nextId = 1;
  }

  reset() {
    this.clearAll();
    this.spawnAll();
  }

  stats() {
    let rubblePieces = 0;
    for (const b of this.rubbleBatches.values()) rubblePieces += b.list.length;
    return {
      destroyed: this.destroyedCount, total: this.objs.length,
      debris: this.debris.length, rubble: rubblePieces,
      rubbleBatches: this.rubbleBatches.size,
      dynamicBodies: this.countDynamicBodies(), awakeBodies: this.countAwakeBodies(),
      maxDynamic: this.maxDynamic, hardDynamic: this.hardDynamic, maxDebris: this.maxDebris,
      secondaryEvents: this.secondaryEvents,
      debrisL2: this.debris.reduce((a, d) => a + (d.level === 2 ? 1 : 0), 0),
      templates: [...this.templates.values()].map((t) => ({ key: t.key, count: t.count, sub: t.subCount })),
    };
  }
}
