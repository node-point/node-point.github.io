// ============================================================
// SMASH ZERO — weapons (sledgehammer + 4 procedural guns),
// viewmodel animation, hitscan, rockets, grenades, casings
// P0-1: aspect/FOV 적응형 뷰모델 배치 | P1-6: 뷰모델 전면 개선
// P1-9: 공유 머즐 라이트 1개 | P2: RPG 벽 밀착 발사 보정
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { WEAPONS, CAMERA } from './config.js';
import { rayCast, CG } from './physics.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t) => Math.pow(clamp(t, 0, 1), 3);
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const REF_ASPECT = 1.778;
const REF_FOV = 72;

function makeFlashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 60);
  grad.addColorStop(0, 'rgba(255,252,235,1)');
  grad.addColorStop(0.22, 'rgba(255,205,110,0.9)');
  grad.addColorStop(0.55, 'rgba(255,110,30,0.4)');
  grad.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fill();
  for (let k = 0; k < 5; k++) {
    g.save(); g.rotate(k * Math.PI * 2 / 5 + 0.3);
    const lg = g.createLinearGradient(0, 0, 0, -62);
    lg.addColorStop(0, 'rgba(255,235,170,0.95)');
    lg.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(-9, 0); g.lineTo(0, -62); g.lineTo(9, 0); g.closePath(); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 장갑 패브릭 미세 요철용 프로시저럴 노멀 맵
function makeFabricNormal() {
  const s = 64;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = (y * s + x) * 4;
    const weave = ((x >> 1) + (y >> 1)) % 2 ? 0.62 : 0.38;
    const n = 0.5 + (Math.random() - 0.5) * 0.12;
    const v = Math.round(clamp((weave * 0.5 + n * 0.5) * 255, 0, 255));
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
  return t;
}

export class WeaponSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.list = WEAPONS;
    this.current = 0;
    this.cooldowns = WEAPONS.map(() => 0);
    this.trigger = false;
    this.switchT = 1;
    this.spreadHeat = 0;
    this.debrisShadows = ctx.q ? ctx.q.debrisShadows : true;
    this.anim = WEAPONS.map(() => ({ recoil: 0, swingT: -1, hitDone: true, pumpT: -1, pumpSound: false }));
    this.sway = { x: 0, y: 0, tx: 0, ty: 0 };
    this.bobPhase = 0;
    this.flashT = 0;
    this._flashIdx = 0;
    this.rockets = [];
    this.grenades = [];
    this.casings = [];
    this.root = new THREE.Group();
    this.root.name = 'viewmodel';
    this.camera.add(this.root);
    this.flashTex = makeFlashTexture();
    this._buildMaterials();
    this._buildViewmodels();
    this._buildCasingPool();
    // P1-9: 무기별로 붙어 있던 머즐 PointLight 5개 → 공유 PointLight 1개
    this.muzzleLight = new THREE.PointLight(0xffb060, 0, 9, 2);
    this.muzzleLight.position.set(0.2, -0.1, -0.6);
    this.camera.add(this.muzzleLight);
    // ★ 공유 로켓 조명 1개 (부팅 1회 생성, 로켓 비행 중에만 intensity > 0) — 게임 중 광원 add/remove 금지
    this.rocketLight = new THREE.PointLight(0xff9a48, 0, 11, 2);
    this.rocketLight.position.set(0, 2, 0);
    this.ctx.scene.add(this.rocketLight);
    this.select(0, true);
  }

  _tex(tex, rx = 1, ry = 1) {
    const t = tex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return t;
  }

  _buildMaterials() {
    const T = this.ctx.assets.textures;
    // P1-6: 검은 덩어리 탈피 — 금속/폴리머 명도 대비 강화
    this.matMetal = new THREE.MeshStandardMaterial({ color: 0x525b66, metalness: 0.9, roughness: 0.34, envMapIntensity: 1.35 });
    this.matSteel = new THREE.MeshStandardMaterial({ color: 0x9aa5b1, metalness: 1.0, roughness: 0.27, envMapIntensity: 1.45 });
    this.matDark = new THREE.MeshStandardMaterial({ color: 0x1c2026, metalness: 0.72, roughness: 0.48, envMapIntensity: 1.0 });
    this.matPolymer = new THREE.MeshStandardMaterial({ color: 0x2e3239, metalness: 0.08, roughness: 0.68, envMapIntensity: 0.9 });
    this.matPolymerTan = new THREE.MeshStandardMaterial({ color: 0x6d6457, metalness: 0.06, roughness: 0.72, envMapIntensity: 0.9 });
    this.matOlive = new THREE.MeshStandardMaterial({ color: 0x5d6b42, metalness: 0.35, roughness: 0.52, envMapIntensity: 1.0 });
    this.matRpgTube = new THREE.MeshStandardMaterial({ color: 0x55604e, metalness: 0.55, roughness: 0.48, envMapIntensity: 1.05 });
    this.matGrenade = new THREE.MeshStandardMaterial({ color: 0x4b5837, metalness: 0.58, roughness: 0.44, envMapIntensity: 1.05 });
    this.matWood = new THREE.MeshStandardMaterial({
      map: this._tex(T.plywood.map, 2, 2), normalMap: this._tex(T.plywood.normal, 2, 2),
      roughnessMap: this._tex(T.plywood.arm, 2, 2), metalnessMap: this._tex(T.plywood.arm, 2, 2),
      roughness: 1, metalness: 0.4, color: 0x8d5f34, envMapIntensity: 0.8,
    });
    this.matBrass = new THREE.MeshStandardMaterial({ color: 0xd9b04a, metalness: 1, roughness: 0.22, envMapIntensity: 1.5 });
    this.matRed = new THREE.MeshStandardMaterial({ color: 0xc42a1d, metalness: 0.3, roughness: 0.42, envMapIntensity: 1.0 });
    const fab = makeFabricNormal();
    this.matGlove = new THREE.MeshStandardMaterial({ color: 0x3a3d3f, metalness: 0.04, roughness: 0.92, normalMap: fab, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 0.45 });
    this.matGlovePad = new THREE.MeshStandardMaterial({ color: 0x202326, metalness: 0.08, roughness: 0.82, envMapIntensity: 0.5 });
    this.matLens = new THREE.MeshStandardMaterial({ color: 0x1b3a4a, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.36, envMapIntensity: 1.8 });
    this.matGlowRed = new THREE.MeshBasicMaterial({ color: 0xff3a22, toneMapped: false });
    this.matExhaust = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false, transparent: true, opacity: 0.95 });
    this.matSkin = new THREE.MeshStandardMaterial({ color: 0x8a6a55, metalness: 0.0, roughness: 0.8 });
  }

  _part(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  }

  // 간단한 장갑 손/팔뚝 실루엣 (뷰모델 손맛용)
  _glove(scale = 1, cuff = true) {
    const g = new THREE.Group();
    const M = this.matGlove, P = this.matGlovePad;
    // palm + knuckle pad
    g.add(this._part(new THREE.BoxGeometry(0.072, 0.086, 0.088), M, 0, 0, 0));
    g.add(this._part(new THREE.BoxGeometry(0.068, 0.034, 0.05), P, 0, 0.016, -0.03));
    // fingers curled forward (4)
    for (let i = 0; i < 4; i++) {
      const fx = -0.027 + i * 0.018;
      g.add(this._part(new THREE.CapsuleGeometry(0.0115, 0.046, 4, 8), M, fx, 0.006, -0.058, Math.PI / 2 - 0.5, 0, 0));
    }
    // thumb
    g.add(this._part(new THREE.CapsuleGeometry(0.0125, 0.04, 4, 8), M, 0.04, 0.022, -0.02, 0.4, 0, -0.85));
    if (cuff) {
      g.add(this._part(new THREE.CylinderGeometry(0.034, 0.042, 0.062, 12), P, 0, -0.018, 0.06, Math.PI / 2, 0, 0));
      g.add(this._part(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 12), M, 0, -0.062, 0.21, Math.PI / 2 - 0.42, 0, 0));
    }
    g.scale.setScalar(scale);
    return g;
  }

  _finishWeapon(group, muzzlePos, extra = {}) {
    // ★ 뷰모델 draw call 절감: 같은 재질의 정적 파츠를 하나로 병합 (애니메이션 파츠 pump/warhead/led는 유지)
    const skip = new Set();
    for (const k of Object.keys(group.userData)) {
      const v = group.userData[k];
      if (v && v.isObject3D) skip.add(v);
    }
    if (extra.pump) skip.add(extra.pump);
    if (extra.warhead) skip.add(extra.warhead);
    try { this._mergeLevel(group, skip); } catch (e) { /* 병합 실패 시 원본 유지 */ }
    const muzzle = new THREE.Object3D();
    muzzle.position.copy(muzzlePos);
    group.add(muzzle);
    const spriteMat = new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffd9a8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const flash = new THREE.Sprite(spriteMat);
    flash.position.copy(muzzlePos);
    flash.scale.setScalar(0.001);
    flash.visible = false;
    group.add(flash);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    return { group, muzzle, flash, ...extra };
  }

  // 수류탄 3D 모델 (P1-6): 매끈한 세분화 바디 + 마디 홈 + 퓨즈 칼라 + 안전핀/링 정확 결합
  _buildGrenadeGroup(withHand = false) {
    const g = new THREE.Group();
    const dark = this.matDark, steel = this.matSteel, bodyMat = this.matGrenade, brass = this.matBrass;
    // smooth segmented body
    const body = this._part(new THREE.SphereGeometry(0.05, 24, 18), bodyMat, 0, 0, 0);
    body.scale.set(0.9, 1.16, 0.9);
    g.add(body);
    // horizontal grooves (segments)
    const ry = 0.05 * 1.16;
    for (const y of [-0.026, 0, 0.026]) {
      const rr = 0.05 * 0.9 * Math.sqrt(Math.max(0.05, 1 - (y * y) / (ry * ry))) + 0.0008;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0023, 6, 24), dark);
      ring.rotation.x = Math.PI / 2; ring.position.y = y;
      g.add(ring);
    }
    // bottom cap
    g.add(this._part(new THREE.CylinderGeometry(0.013, 0.017, 0.011, 14), dark, 0, -0.059, 0));
    // fuse collar + neck + head
    g.add(this._part(new THREE.CylinderGeometry(0.0195, 0.0225, 0.026, 16), steel, 0, 0.066, 0));
    g.add(this._part(new THREE.CylinderGeometry(0.0125, 0.015, 0.016, 12), dark, 0, 0.086, 0));
    g.add(this._part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.011, 12), steel, 0, 0.098, 0));
    // safety lever (spoon) hugging the right side, anchored at the fuze head
    const leverTop = this._part(new THREE.BoxGeometry(0.014, 0.011, 0.032), steel, 0.019, 0.096, 0);
    g.add(leverTop);
    const leverMid = this._part(new THREE.BoxGeometry(0.012, 0.07, 0.022), steel, 0.033, 0.061, 0.004, 0, 0, 0.22);
    g.add(leverMid);
    const leverLow = this._part(new THREE.BoxGeometry(0.013, 0.052, 0.024), steel, 0.043, 0.012, 0.004, 0, 0, 0.1);
    g.add(leverLow);
    const leverTip = this._part(new THREE.BoxGeometry(0.02, 0.014, 0.026), steel, 0.045, -0.015, 0.004, 0, 0, -0.25);
    g.add(leverTip);
    // safety pin passing through collar and lever top hole (X axis), ring attached at the left end
    const pin = this._part(new THREE.CylinderGeometry(0.0024, 0.0024, 0.076, 8), brass, 0.004, 0.077, 0.0, 0, 0, Math.PI / 2);
    g.add(pin);
    const ring = this._part(new THREE.TorusGeometry(0.017, 0.0027, 8, 22), brass, -0.044, 0.061, 0.008, 0.25, 0.15, 0.35);
    g.add(ring);
    // small ring loop linking pin end
    const loop = this._part(new THREE.TorusGeometry(0.005, 0.002, 6, 12), brass, -0.034, 0.075, 0.003, 0.2, 0.3, 0);
    g.add(loop);
    // LED indicator on fuze (used by thrown grenade)
    const led = this._part(new THREE.SphereGeometry(0.009, 10, 8), this.matGlowRed, 0, 0.108, 0);
    g.add(led);
    if (withHand) {
      const hand = this._glove(0.92);
      hand.position.set(0.012, -0.045, 0.055);
      hand.rotation.set(-0.35, 0.25, 0.15);
      g.add(hand);
      // wrap fingertips around the front-left of the body
      const thumb = this._part(new THREE.CapsuleGeometry(0.011, 0.035, 4, 8), this.matGlove, -0.036, 0.008, -0.012, 0.25, 0, 0.6);
      g.add(thumb);
    }
    g.userData.led = led;
    return g;
  }

  // 같은 재질의 직계 메시들을 하나로 병합 (그룹은 재귀)
  _mergeLevel(node, skip) {
    const byMat = new Map();
    for (const c of [...node.children]) {
      if (!c.isMesh || skip.has(c)) continue;
      if (!c.geometry || !c.material || Array.isArray(c.material)) continue;
      let a = byMat.get(c.material.uuid);
      if (!a) { a = { mat: c.material, meshes: [] }; byMat.set(c.material.uuid, a); }
      a.meshes.push(c);
    }
    for (const { mat, meshes } of byMat.values()) {
      if (meshes.length < 2) continue;
      const geos = [];
      for (const m of meshes) {
        m.updateMatrix();
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrix);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        const ng = g.index ? g.toNonIndexed() : g;
        if (ng !== g) g.dispose();
        geos.push(ng);
      }
      let merged = null;
      try { merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false); } catch (e) { merged = null; }
      if (!merged) { geos.forEach((g) => g.dispose()); continue; }
      geos.forEach((g) => { if (g !== merged) g.dispose(); });
      const mm = new THREE.Mesh(merged, mat);
      mm.castShadow = false; mm.receiveShadow = false; mm.frustumCulled = false;
      for (const m of meshes) node.remove(m);
      node.add(mm);
    }
    for (const c of [...node.children]) if (c.isGroup && !skip.has(c)) this._mergeLevel(c, skip);
  }

  _buildViewmodels() {
    const M = this.ctx.assets.models;
    this.vm = [];

    // ---------- 1. sledgehammer (Poly Haven scan) — 더 크고 듬직하게 ----------
    {
      const g = new THREE.Group();
      const h = M.hammer.scene.clone(true);
      h.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          if (o.material) { o.material.envMapIntensity = 1.35; }
        }
      });
      g.add(h);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.2, 0)));
    }

    // ---------- 2. shotgun ----------
    {
      const g = new THREE.Group();
      const mm = this.matMetal, ms = this.matSteel, md = this.matDark, mp = this.matPolymer, mw = this.matWood;
      // receiver + polymer lower
      g.add(this._part(new THREE.BoxGeometry(0.06, 0.078, 0.27), mm, 0, 0, 0));
      g.add(this._part(new THREE.BoxGeometry(0.062, 0.022, 0.2), mp, 0, -0.044, -0.02));
      // top picatinny rail
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.012, 0.235), md, 0, 0.05, -0.025));
      for (let i = 0; i < 10; i++) g.add(this._part(new THREE.BoxGeometry(0.034, 0.008, 0.012), md, 0, 0.059, -0.13 + i * 0.023));
      // barrel (bright steel) + heat shield
      g.add(this._part(new THREE.CylinderGeometry(0.0165, 0.0165, 0.56, 22), ms, 0, 0.028, -0.39, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.0225, 0.0225, 0.22, 18), mm, 0, 0.028, -0.43, Math.PI / 2));
      for (let i = 0; i < 5; i++) g.add(this._part(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 18), md, 0, 0.028, -0.36 - i * 0.036, Math.PI / 2));
      // magazine tube + cap + clamp
      g.add(this._part(new THREE.CylinderGeometry(0.0148, 0.0148, 0.46, 18), ms, 0, -0.016, -0.37, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.018, 0.018, 0.028, 18), md, 0, -0.016, -0.612, Math.PI / 2));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.064, 0.022), md, 0, 0.006, -0.545));
      // front bead sight
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.008, 0.024), md, 0, 0.05, -0.652));
      g.add(this._part(new THREE.SphereGeometry(0.0055, 8, 6), this.matBrass, 0, 0.058, -0.655));
      // rear ghost ring sight
      g.add(this._part(new THREE.BoxGeometry(0.036, 0.008, 0.02), md, 0, 0.058, 0.06));
      g.add(this._part(new THREE.TorusGeometry(0.011, 0.0032, 8, 18), md, 0, 0.079, 0.06));
      // ejection port + bolt
      g.add(this._part(new THREE.BoxGeometry(0.014, 0.032, 0.095), md, 0.031, 0.012, -0.01));
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.02, 0.07), ms, 0.033, 0.012, 0.0));
      // pump forend (ribbed polymer) with side rails
      const pump = new THREE.Group();
      pump.add(this._part(new THREE.BoxGeometry(0.06, 0.052, 0.19), mp, 0, 0, 0));
      for (let i = 0; i < 6; i++) pump.add(this._part(new THREE.BoxGeometry(0.066, 0.008, 0.013), md, 0, -0.006, -0.062 + i * 0.026));
      for (const sx of [-1, 1]) pump.add(this._part(new THREE.BoxGeometry(0.008, 0.024, 0.14), md, sx * 0.034, 0.006, 0));
      pump.add(this._part(new THREE.CylinderGeometry(0.023, 0.023, 0.04, 14), mm, 0, 0, -0.105, Math.PI / 2));
      // left glove on the pump
      const pumpHand = this._glove(0.86);
      pumpHand.position.set(-0.006, -0.064, 0.03);
      pumpHand.rotation.set(0.35, Math.PI, 0.1);
      pump.add(pumpHand);
      pump.position.set(0, -0.026, -0.34);
      g.add(pump);
      // wood stock + cheek pad + recoil pad
      g.add(this._part(new THREE.BoxGeometry(0.048, 0.08, 0.3), mw, 0, -0.05, 0.24, 0.18));
      g.add(this._part(new THREE.BoxGeometry(0.04, 0.022, 0.16), md, 0, 0.002, 0.26, 0.06));
      g.add(this._part(new THREE.BoxGeometry(0.056, 0.122, 0.03), md, 0, -0.1, 0.398, 0.18));
      // pistol grip + trigger guard
      g.add(this._part(new THREE.BoxGeometry(0.04, 0.108, 0.056), mw, 0, -0.085, 0.088, -0.38));
      g.add(this._part(new THREE.BoxGeometry(0.013, 0.007, 0.078), md, 0, -0.054, 0.012));
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.03, 0.01), ms, 0, -0.042, 0.0, 0.3));
      // right glove on grip
      const gripHand = this._glove(0.86);
      gripHand.position.set(0.008, -0.108, 0.128);
      gripHand.rotation.set(0.2, Math.PI + 0.25, 0.05);
      g.add(gripHand);
      // spare shells on the left side
      for (let i = 0; i < 3; i++) {
        const z = -0.04 + i * 0.062;
        g.add(this._part(new THREE.CylinderGeometry(0.0115, 0.0115, 0.05, 10), this.matRed, -0.04, -0.008, z, Math.PI / 2));
        g.add(this._part(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 10), this.matBrass, -0.04, -0.008, z + 0.03, Math.PI / 2));
      }
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.028, -0.675), { pump, pumpBaseZ: -0.34 }));
    }

    // ---------- 3. SMG ----------
    {
      const g = new THREE.Group();
      const mm = this.matMetal, ms = this.matSteel, md = this.matDark, mp = this.matPolymer, mt = this.matPolymerTan;
      // receiver upper + polymer lower
      g.add(this._part(new THREE.BoxGeometry(0.052, 0.06, 0.3), mm, 0, 0.012, -0.03));
      g.add(this._part(new THREE.BoxGeometry(0.048, 0.046, 0.2), mp, 0, -0.03, -0.03));
      // handguard with vent slots
      g.add(this._part(new THREE.BoxGeometry(0.052, 0.058, 0.18), mt, 0, 0.006, -0.24));
      for (let i = 0; i < 4; i++) {
        g.add(this._part(new THREE.BoxGeometry(0.056, 0.012, 0.02), md, 0, 0.008, -0.29 + i * 0.034));
      }
      // top picatinny rail
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.01, 0.28), md, 0, 0.047, -0.07));
      for (let i = 0; i < 12; i++) g.add(this._part(new THREE.BoxGeometry(0.034, 0.007, 0.011), md, 0, 0.055, -0.19 + i * 0.022));
      // red dot sight
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.018, 0.05), md, 0, 0.066, -0.02));
      g.add(this._part(new THREE.TorusGeometry(0.019, 0.004, 8, 20), md, 0, 0.095, -0.02));
      g.add(this._part(new THREE.CircleGeometry(0.017, 20), this.matLens, 0, 0.095, -0.017));
      g.add(this._part(new THREE.SphereGeometry(0.0032, 8, 6), this.matGlowRed, 0, 0.095, -0.014));
      // front sight post
      g.add(this._part(new THREE.BoxGeometry(0.006, 0.028, 0.008), md, 0, 0.052, -0.445));
      g.add(this._part(new THREE.BoxGeometry(0.024, 0.006, 0.012), md, 0, 0.066, -0.445));
      // barrel + compensator
      g.add(this._part(new THREE.CylinderGeometry(0.0115, 0.0115, 0.12, 16), ms, 0, 0.012, -0.38, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.0175, 0.0175, 0.07, 16), md, 0, 0.012, -0.455, Math.PI / 2));
      for (let i = 0; i < 3; i++) g.add(this._part(new THREE.CylinderGeometry(0.0195, 0.0195, 0.008, 16), ms, 0, 0.012, -0.43 - i * 0.02, Math.PI / 2));
      // charging handle
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.012, 0.02), ms, 0.035, 0.032, 0.02));
      // magazine (curved) + base plate
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.21, 0.05), mp, 0, -0.145, -0.075, 0.16));
      g.add(this._part(new THREE.BoxGeometry(0.034, 0.016, 0.054), ms, 0.006, -0.25, -0.098, 0.16));
      // grip + trigger
      g.add(this._part(new THREE.BoxGeometry(0.034, 0.1, 0.05), mp, 0, -0.092, 0.075, -0.3));
      g.add(this._part(new THREE.BoxGeometry(0.011, 0.006, 0.06), md, 0, -0.06, 0.018));
      g.add(this._part(new THREE.BoxGeometry(0.007, 0.026, 0.009), ms, 0, -0.048, 0.008, 0.3));
      // skeleton stock + butt pad
      g.add(this._part(new THREE.CylinderGeometry(0.0075, 0.0075, 0.21, 8), ms, 0, 0.024, 0.23, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.0075, 0.0075, 0.21, 8), ms, 0, -0.03, 0.23, Math.PI / 2));
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.096, 0.02), mp, 0, -0.004, 0.342));
      // gloves
      const gh = this._glove(0.84); gh.position.set(0.006, -0.104, 0.115); gh.rotation.set(0.2, Math.PI + 0.2, 0.05); g.add(gh);
      const lh = this._glove(0.8); lh.position.set(-0.004, -0.05, -0.2); lh.rotation.set(0.3, Math.PI, 0.05); g.add(lh);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.012, -0.5)));
    }

    // ---------- 4. RPG ----------
    {
      const g = new THREE.Group();
      const mt = this.matRpgTube, ms = this.matSteel, md = this.matDark, mp = this.matPolymer;
      // tube + flares
      g.add(this._part(new THREE.CylinderGeometry(0.043, 0.043, 1.02, 24), mt, 0, 0, -0.25, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.043, 0.066, 0.1, 24), mt, 0, 0, -0.8, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.068, 0.043, 0.12, 24), mt, 0, 0, 0.3, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.069, 0.069, 0.016, 24), md, 0, 0, 0.365, Math.PI / 2));
      // wood heat guard + steel bands
      g.add(this._part(new THREE.CylinderGeometry(0.052, 0.052, 0.34, 24), this.matWood, 0, 0, -0.14, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.054, 0.054, 0.018, 24), ms, 0, 0, -0.32, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.054, 0.054, 0.018, 24), ms, 0, 0, 0.035, Math.PI / 2));
      // warhead
      const warhead = new THREE.Group();
      warhead.add(this._part(new THREE.CylinderGeometry(0.044, 0.054, 0.13, 22), this.matOlive, 0, 0, -0.97, Math.PI / 2));
      warhead.add(this._part(new THREE.CylinderGeometry(0.044, 0.006, 0.16, 22), this.matOlive, 0, 0, -1.11, Math.PI / 2));
      warhead.add(this._part(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 22), ms, 0, 0, -0.9, Math.PI / 2));
      warhead.add(this._part(new THREE.SphereGeometry(0.012, 10, 8), this.matRed, 0, 0, -1.19));
      g.add(warhead);
      // iron sights + optic rail
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.05, 0.02), md, 0, 0.07, -0.68));
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.008, 0.02), md, 0, 0.095, -0.68));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.04, 0.012), md, 0, 0.068, 0.05));
      g.add(this._part(new THREE.BoxGeometry(0.018, 0.012, 0.16), md, -0.055, 0.045, -0.12));
      g.add(this._part(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 16), md, -0.075, 0.062, -0.12, Math.PI / 2));
      g.add(this._part(new THREE.CircleGeometry(0.014, 16), this.matLens, -0.075, 0.062, -0.042));
      // grips + trigger
      g.add(this._part(new THREE.BoxGeometry(0.036, 0.11, 0.052), mp, 0, -0.105, -0.02, -0.18));
      g.add(this._part(new THREE.BoxGeometry(0.014, 0.008, 0.075), md, 0, -0.062, -0.085));
      g.add(this._part(new THREE.BoxGeometry(0.022, 0.042, 0.03), ms, 0, -0.082, -0.075));
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.094, 0.044), mp, 0, -0.1, -0.42, 0.12));
      // gloves
      const gh = this._glove(0.86); gh.position.set(0.008, -0.128, 0.06); gh.rotation.set(0.22, Math.PI + 0.18, 0.05); g.add(gh);
      const lh = this._glove(0.82); lh.position.set(-0.004, -0.112, -0.35); lh.rotation.set(0.3, Math.PI, 0.05); g.add(lh);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0, -1.22), { warhead }));
    }

    // ---------- 5. grenade (hand-held) ----------
    {
      const g = this._buildGrenadeGroup(true);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.06, 0)));
    }

    // base transforms + aspect/FOV-aware layout (P0-1)
    for (let i = 0; i < this.vm.length; i++) {
      const vm = this.vm[i];
      const base = WEAPONS[i].vm;
      vm.basePos = new THREE.Vector3(...base.pos);
      vm.baseRot = new THREE.Euler(...base.rot);
      vm.baseScale = base.scale;
      vm.group.visible = i === 0;
      this.root.add(vm.group);
    }
    // viewmodel readable in dark corners (tiny fill light on camera)
    this.vmLight = new THREE.PointLight(0xdfe8ff, 0.45, 1.8, 2);
    this.vmLight.position.set(0.25, 0.15, 0.1);
    this.camera.add(this.vmLight);
    this._applyVmBase(this.current);
  }

  // 기준(PC 16:9, vFOV 72°)에서의 화면 앵커를 유지하며 현재 aspect/FOV에 맞춘 위치·스케일 계산
  _layout(i) {
    const vm = this.vm[i];
    const w = this.list[i];
    const cam = this.camera;
    const aspect = cam.aspect || REF_ASPECT;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const refTan = Math.tan(THREE.MathUtils.degToRad(REF_FOV) / 2);
    const bp = w.vm.pos, zAbs = Math.abs(bp[2]);
    const ax = bp[0] / (zAbs * refTan * REF_ASPECT);
    const ay = bp[1] / (zAbs * refTan);
    const narrow = aspect < 0.85;
    // 세로에서는 우하단 앵커를 안쪽으로 모아 HUD와 겹치지 않게
    const axk = narrow ? 0.78 : 1.0;
    const ayk = narrow ? 0.62 : 1.0;
    const x = ax * axk * zAbs * tanV * aspect;
    const y = ay * ayk * zAbs * tanV;
    const kWidth = (tanV * aspect) / (refTan * REF_ASPECT);
    let k = kWidth * (narrow ? 1.5 : 1.0);
    k = clamp(k, 0.4, 1.12);
    return { x, y, z: bp[2], scale: w.vm.scale * k };
  }

  _applyVmBase(i) {
    const vm = this.vm[i];
    if (!vm) return;
    const L = this._layout(i);
    vm.group.position.set(L.x, L.y, L.z);
    vm.group.rotation.copy(vm.baseRot);
    vm.group.scale.setScalar(L.scale);
  }

  _buildCasingPool() {
    this.casingGeo = new THREE.CylinderGeometry(0.0065, 0.0065, 0.025, 8);
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(this.casingGeo, this.matBrass);
      mesh.visible = false; mesh.frustumCulled = false;
      this.ctx.scene.add(mesh);
      this.casings.push({ mesh, active: false, vel: new THREE.Vector3(), rot: new THREE.Vector3(), life: 0, bounced: false });
    }
  }

  // ---------- weapon selection ----------
  select(i, silent = false) {
    i = clamp(i | 0, 0, this.list.length - 1);
    if (i === this.current && !silent) return;
    this.current = i;
    this.switchT = silent ? 1 : 0;
    for (let k = 0; k < this.vm.length; k++) {
      const v = this.vm[k];
      v.group.visible = (k === i);
      v.flash.visible = false;
    }
    this.muzzleLight.intensity = 0;
    this._applyVmBase(i);
    const w = this.list[i];
    if (!silent) this.ctx.audio.play('pump', null, { gain: 0.25, rate: 1.6 });
    this.ctx.ui && this.ctx.ui.setWeapon(i);
  }

  setTrigger(down) {
    if (down && !this.trigger) {
      this.trigger = true;
      const w = this.list[this.current];
      if (!w.auto) this.fire();
    } else if (!down) {
      this.trigger = false;
    }
  }

  // ---------- helpers ----------
  _camBasis() {
    const cam = this.camera;
    const origin = cam.getWorldPosition(_v1).clone();
    const fwd = cam.getWorldDirection(_v2).clone();
    const right = _v3.crossVectors(fwd, UP).normalize().clone();
    const up = _v4.crossVectors(right, fwd).normalize().clone();
    return { origin, fwd, right, up };
  }

  _muzzleWorld(i) {
    this.camera.updateMatrixWorld(true);
    return this.vm[i].muzzle.getWorldPosition(new THREE.Vector3());
  }

  _showFlash(i, scale, brightness) {
    const vm = this.vm[i];
    this.flashT = 0.055;
    this._flashIdx = i;
    vm.flash.visible = true;
    vm.flash.material.rotation = Math.random() * Math.PI * 2;
    vm.flash.material.opacity = 1;
    const s = scale * rnd(0.85, 1.25);
    vm.flash.scale.set(s, s, s);
    // 공유 머즐 라이트를 현재 무기 머즐 위치로 이동
    vm.muzzle.getWorldPosition(_v5);
    this.camera.worldToLocal(_v5);
    this.muzzleLight.position.copy(_v5);
    this.muzzleLight.intensity = 34 * brightness;
  }

  // ---------- firing ----------
  fire() {
    if (!this.ctx.canFire || !this.ctx.canFire()) return;
    const i = this.current;
    if (this.cooldowns[i] > 0) return;
    const w = this.list[i];
    const ctx = this.ctx;
    const a = this.anim[i];
    switch (w.id) {
      case 'hammer': {
        this.cooldowns[i] = w.cooldown;
        a.swingT = 0; a.hitDone = false;
        ctx.audio.play('whoosh', null, { gain: 0.72, rate: rnd(0.9, 1.1) });
        break;
      }
      case 'shotgun': {
        this.cooldowns[i] = w.cooldown;
        this.firePellets(w);
        a.recoil = 1; a.pumpT = 0; a.pumpSound = false;
        this.ejectCasing();
        this._showFlash(i, 0.5, 1.3);
        ctx.audio.play('shotgunFire', null, { gain: 0.95 });
        ctx.fx.muzzleSmoke(this._muzzleWorld(i), this._camBasis().fwd);
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.012, 0.012));
        ctx.hitstop(w.hitstop);
        break;
      }
      case 'smg': {
        this.cooldowns[i] = w.cooldown;
        this.spreadHeat = Math.min(1, this.spreadHeat + 0.16);
        this.fireBullet(w);
        a.recoil = Math.min(1.6, a.recoil + 0.85);
        this.ejectCasing();
        this._showFlash(i, 0.3, 0.8);
        ctx.audio.play('smgShot', null, { gain: 0.66 });
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.008, 0.008));
        break;
      }
      case 'rpg': {
        this.cooldowns[i] = w.cooldown;
        this.launchRocket(w);
        a.recoil = 1;
        this._showFlash(i, 1.0, 2.0);
        ctx.audio.play('rpgLaunch', null, { gain: 1.0 });
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.02, 0.02));
        ctx.hitstop(w.hitstop);
        this._backblast();
        break;
      }
      case 'grenade': {
        this.cooldowns[i] = w.cooldown;
        this.throwGrenade(w);
        a.recoil = 1;
        ctx.audio.play('whoosh', null, { gain: 0.55, rate: 1.3 });
        ctx.addShake(w.shake * 0.4);
        break;
      }
    }
  }

  handleHit(hit, dmg, dir, impulse, silentMarker = false) {
    const ctx = this.ctx;
    const info = ctx.colliderMap.get(hit.handle);
    if (info) {
      if (info.kind === 'object') {
        const broke = ctx.destructibles.hit(info.ref, dmg, hit.point, dir, impulse);
        if (!silentMarker) ctx.ui.hitMarker(broke);
        return broke;
      }
      if (info.kind === 'light' && ctx.lights) {
        const broke = ctx.lights.hit(info.ref, dmg, hit.point, dir, impulse);
        if (!silentMarker) ctx.ui.hitMarker(broke);
        return broke;
      }
      if (info.kind === 'debris') {
        const db = info.ref;
        const shattered = ctx.destructibles.hitDebris(db, dmg, hit.point, dir, impulse);
        if (shattered) { ctx.ui.hitMarker(true); return true; }
        ctx.fx.impact(hit.point, hit.normal ? hit.normal.clone().negate() : dir.clone().negate(), true);
        return false;
      }
    }
    ctx.fx.impact(hit.point, hit.normal || dir.clone().negate(), false);
    return false;
  }

  fireBullet(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const spread = w.spread + this.spreadHeat * (w.spreadBloom || 0);
    _v5.copy(b.fwd).addScaledVector(b.right, rnd(-spread, spread)).addScaledVector(b.up, rnd(-spread, spread)).normalize();
    const dir = _v5.clone();
    const hit = rayCast(ctx, b.origin, dir, w.range, true);
    const muzzle = this._muzzleWorld(this.current);
    const end = hit ? hit.point : b.origin.clone().addScaledVector(dir, w.range);
    ctx.fx.spawnTracer(muzzle, end);
    if (hit) this.handleHit(hit, w.damage, dir, w.impulse);
  }

  firePellets(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const muzzle = this._muzzleWorld(this.current);
    let anyBreak = false;
    for (let p = 0; p < w.pellets; p++) {
      _v5.copy(b.fwd).addScaledVector(b.right, rnd(-w.spread, w.spread)).addScaledVector(b.up, rnd(-w.spread, w.spread)).normalize();
      const dir = _v5.clone();
      const hit = rayCast(ctx, b.origin, dir, w.range, true);
      const end = hit ? hit.point : b.origin.clone().addScaledVector(dir, w.range);
      if (p % 3 === 0) ctx.fx.spawnTracer(muzzle, end);
      if (hit) { if (this.handleHit(hit, w.damage, dir, w.impulse, p !== 0)) anyBreak = true; }
    }
    if (anyBreak) ctx.ui.hitMarker(true);
  }

  // ---------- melee ----------
  meleeHit() {
    const ctx = this.ctx;
    const w = this.list[0];
    const b = this._camBasis();
    const hit = rayCast(ctx, b.origin, b.fwd, w.range, true);
    let target = null, point = null, hitDebris = null, hitLight = null;
    if (hit) {
      point = hit.point;
      const info = ctx.colliderMap.get(hit.handle);
      if (info && info.kind === 'object') target = info.ref;
      else if (info && info.kind === 'debris') hitDebris = info.ref;
      else if (info && info.kind === 'light' && ctx.lights) hitLight = info.ref;
    }
    if (!target && !hitLight) {
      let best = null, bestScore = 1e9;
      const cosCone = Math.cos(w.cone);
      for (const o of ctx.destructibles.objs) {
        if (o.destroyed) continue;
        const cp = ctx.destructibles.closestPoint(o, b.origin, new THREE.Vector3());
        _v5.copy(cp).sub(b.origin);
        const dist = _v5.length();
        if (dist > w.range + o.boundR) continue;
        _v5.normalize();
        const dot = _v5.dot(b.fwd);
        if (dot < cosCone) continue;
        const score = dist - dot * 2.2;
        if (score < bestScore) { bestScore = score; best = o; point = cp.clone(); }
      }
      if (!best && ctx.lights) {
        for (const fx of ctx.lights.fixtures) {
          if (fx.destroyed) continue;
          _v5.copy(fx.pos).sub(b.origin);
          const dist = _v5.length();
          if (dist > w.range + fx.radius) continue;
          _v5.normalize();
          const dot = _v5.dot(b.fwd);
          if (dot < cosCone) continue;
          const score = dist - dot * 2.2;
          if (score < bestScore) { bestScore = score; hitLight = fx; point = fx.pos.clone(); }
        }
      }
      target = best;
    }
    const dir = _v6.copy(b.fwd); dir.y += 0.14; dir.normalize();
    const dirC = dir.clone();
    if (target) {
      const broke = ctx.destructibles.hit(target, w.damage, point, dirC, w.impulse);
      ctx.ui.hitMarker(broke, true);
      ctx.audio.play('hammerHit', point, { gain: 1.0 });
      ctx.fx.sparks(point, b.fwd, 12, 6.5);
      ctx.addShake(w.shake);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitLight && ctx.lights) {
      const broke = ctx.lights.hit(hitLight, w.damage, point, dirC, w.impulse);
      ctx.ui.hitMarker(broke, true);
      ctx.audio.play('hammerHit', point, { gain: 1.0 });
      ctx.addShake(w.shake);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitDebris) {
      if (ctx.destructibles.hitDebris(hitDebris, w.damage, point, dirC, 9)) {
        ctx.ui.hitMarker(true, true);
        ctx.audio.play('knock', point, { gain: 0.8, rate: 1.4 });
        ctx.fx.sparks(point, b.fwd, 8, 5);
        ctx.addShake(w.shake * 0.7);
      } else {
        const m = hitDebris.body.mass();
        hitDebris.body.applyImpulse({ x: dirC.x * m * 9, y: (dirC.y + 0.4) * m * 9, z: dirC.z * m * 9 }, true);
        hitDebris.body.applyTorqueImpulse({ x: rnd(-1, 1) * m, y: rnd(-1, 1) * m, z: rnd(-1, 1) * m }, true);
        ctx.audio.play('thud', point, { gain: 0.8 });
        ctx.fx.sparks(point, b.fwd, 8, 5);
        ctx.addShake(w.shake * 0.7);
      }
    } else if (hit) {
      ctx.audio.play('thud', point, { gain: 0.75 });
      ctx.fx.impact(point, hit.normal, false);
      ctx.addShake(w.shake * 0.5);
    }
  }

  // ---------- RPG rocket ----------
  launchRocket(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    // P2: 벽 밀착 발사 시 벽 안에서 폭발하지 않도록 시작점을 벽 앞으로 당김 (min(0.85, rayToi - 0.1))
    const probe = rayCast(ctx, b.origin, b.fwd, 0.85 + 0.1, false);
    const toi = probe ? probe.toi : 0.85;
    const forward = Math.max(0.08, Math.min(0.85, toi - 0.1));
    const lateral = forward / 0.85;
    const start = b.origin.clone()
      .addScaledVector(b.fwd, forward)
      .addScaledVector(b.right, 0.16 * lateral)
      .addScaledVector(b.up, -0.12 * lateral);
    const g = new THREE.Group();
    const mm = this.matOlive, md = this.matDark;
    g.add(this._part(new THREE.CylinderGeometry(0.038, 0.038, 0.46, 16), mm, 0, 0, 0, Math.PI / 2));
    g.add(this._part(new THREE.CylinderGeometry(0.004, 0.038, 0.2, 16), this.matRed, 0, 0, 0.33, Math.PI / 2));
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2 + Math.PI / 4;
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.085, 0.13), md, Math.cos(ang) * 0.042, Math.sin(ang) * 0.042, -0.16, 0, 0, ang));
    }
    const glow = this._part(new THREE.SphereGeometry(0.06, 10, 8), this.matExhaust, 0, 0, -0.29);
    g.add(glow);
    g.position.copy(start);
    g.lookAt(start.clone().add(b.fwd));
    ctx.scene.add(g);
    this.rockets.push({ mesh: g, glow, pos: start.clone(), dir: b.fwd.clone(), speed: w.rocketSpeed, life: 5, trailT: 0, w });
  }

  _backblast() {
    const ctx = this.ctx;
    const b = this._camBasis();
    const p = b.origin.clone().addScaledVector(b.fwd, 0.4).addScaledVector(b.up, -0.15);
    ctx.fx.dust(p, 0.5, 6, [0.16, 0.15, 0.14], 0.2, 1.5, 0.45);
    ctx.fx.sparks(p, b.fwd.clone().negate(), 10, 6);
  }

  // ---------- grenade ----------
  throwGrenade(w) {
    const ctx = this.ctx, R = ctx.RAPIER;
    const b = this._camBasis();
    const start = b.origin.clone().addScaledVector(b.fwd, 0.42).addScaledVector(b.right, 0.1).addScaledVector(b.up, -0.1);
    const iv = ctx.input ? ctx.input.getVelocity() : _v6.set(0, 0, 0);
    const vel = b.fwd.clone().multiplyScalar(w.throwSpeed).addScaledVector(b.up, w.throwUp).addScaledVector(iv, 0.4);
    const body = ctx.world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: rnd(-7, 7), y: rnd(-7, 7), z: rnd(-7, 7) })
      .setLinearDamping(0.06).setAngularDamping(0.25).setCcdEnabled(true));
    const col = ctx.world.createCollider(R.ColliderDesc.ball(0.058).setRestitution(0.42).setFriction(0.8).setDensity(950).setCollisionGroups(CG.PROJECTILE), body);
    ctx.colliderMap.set(col.handle, { kind: 'projectile', ref: null });

    const g = this._buildGrenadeGroup(false);
    g.scale.setScalar(1.05);
    const led = g.userData.led;
    g.position.copy(start);
    ctx.scene.add(g);
    this.grenades.push({ mesh: g, led, body, collider: col, handle: col.handle, fuse: w.fuse, tickT: 0, prevSpeed: vel.length(), w, age: 0 });
  }

  // ---------- casings ----------
  ejectCasing() {
    const c = this.casings.find((k) => !k.active);
    if (!c) return;
    const b = this._camBasis();
    c.active = true; c.life = 2.4; c.bounced = false;
    c.mesh.visible = true;
    c.mesh.position.copy(b.origin).addScaledVector(b.right, 0.15).addScaledVector(b.up, -0.07).addScaledVector(b.fwd, 0.34);
    const iv = this.ctx.input ? this.ctx.input.getVelocity() : _v6.set(0, 0, 0);
    c.vel.copy(b.right).multiplyScalar(rnd(1.5, 2.3)).addScaledVector(b.up, rnd(0.9, 1.7)).addScaledVector(b.fwd, rnd(-0.3, 0.2)).addScaledVector(iv, 0.5);
    c.rot.set(rnd(-18, 18), rnd(-18, 18), rnd(-18, 18));
    c.mesh.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
  }

  // 발사체 전용 지오메트리 해제 (재질은 공유이므로 유지)
  _disposeTree(obj) {
    if (!obj) return;
    obj.traverse((o) => { if (o.isMesh && o.geometry) { try { o.geometry.dispose(); } catch (e) { /* noop */ } } });
  }

  // ---------- update ----------
  update(dt) {
    const ctx = this.ctx;
    const i = this.current;
    const w = this.list[i];
    const a = this.anim[i];

    for (let k = 0; k < this.cooldowns.length; k++) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.spreadHeat = Math.max(0, this.spreadHeat - dt * 2.2);
    this.switchT = Math.min(1, this.switchT + dt / 0.22);

    if (this.trigger && w.auto && this.cooldowns[i] <= 0) this.fire();

    // hammer swing timeline
    if (a.swingT >= 0) {
      a.swingT += dt / w.swingTime;
      const hitFrac = w.hitTime / w.swingTime;
      if (!a.hitDone && a.swingT >= hitFrac) { a.hitDone = true; this.meleeHit(); }
      if (a.swingT >= 1) a.swingT = -1;
    }
    // shotgun pump
    if (a.pumpT >= 0) {
      a.pumpT += dt;
      if (!a.pumpSound && a.pumpT > 0.2) { a.pumpSound = true; ctx.audio.play('pump', null, { gain: 0.8 }); }
      if (a.pumpT > w.pumpTime) a.pumpT = -1;
    }
    for (const an of this.anim) an.recoil += (0 - an.recoil) * Math.min(1, dt * 10);

    // muzzle flash decay
    if (this.flashT > 0) {
      this.flashT -= dt;
      const vm = this.vm[this._flashIdx ?? i];
      if (this.flashT <= 0) { vm.flash.visible = false; this.muzzleLight.intensity = 0; }
      else { vm.light = null; this.muzzleLight.intensity *= Math.max(0, 1 - dt * 22); }
    }

    // ---- viewmodel animation ----
    this._animViewmodel(dt, i, w, a);

    // ---- rockets ----
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.life -= dt;
      const step = r.speed * dt;
      const hit = rayCast(ctx, r.pos, r.dir, step + 0.06, true);
      let boomPos = null;
      if (hit) boomPos = hit.point;
      else {
        r.pos.addScaledVector(r.dir, step);
        r.mesh.position.copy(r.pos);
        if (r.life <= 0 || Math.abs(r.pos.x) > 10.2 || Math.abs(r.pos.z) > 9.2 || r.pos.y < 0.06 || r.pos.y > 6.4) boomPos = r.pos.clone();
      }
      if (!boomPos) {
        r.trailT -= dt;
        if (r.trailT <= 0) {
          r.trailT = 0.02;
          const tail = _v5.copy(r.pos).addScaledVector(r.dir, -0.35);
          ctx.fx.dust(tail, 0.18, 1, [0.48, 0.46, 0.44], 0.24, 0.25, 0.6);
          ctx.fx.sparks(tail, r.dir.clone().negate(), 2, 2.5, [3.2, 1.6, 0.5], [1.2, 0.3, 0.05], 0.07);
        }
      } else {
        ctx.scene.remove(r.mesh);
        this._disposeTree(r.mesh);
        this.rockets.splice(k, 1);
        ctx.destructibles.explodeAt(boomPos, { radius: r.w.rocketRadius, damage: r.w.rocketDamage, impulse: r.w.rocketImpulse, chain: 1 });
      }
    }
    // 공유 로켓 조명: 가장 최근 로켓 위치로 이동, 로켓 없으면 0
    if (this.rocketLight) {
      if (this.rockets.length) {
        const rr = this.rockets[this.rockets.length - 1];
        this.rocketLight.position.copy(rr.pos).addScaledVector(rr.dir, -0.35);
        this.rocketLight.intensity = 22;
      } else if (this.rocketLight.intensity !== 0) this.rocketLight.intensity = 0;
    }

    // ---- grenades ----
    for (let k = this.grenades.length - 1; k >= 0; k--) {
      const g = this.grenades[k];
      g.age += dt; g.fuse -= dt; g.tickT -= dt;
      const p = g.body.translation(), r = g.body.rotation();
      g.mesh.position.set(p.x, p.y, p.z);
      g.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const v = g.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (g.prevSpeed - sp > 1.5 && sp < g.prevSpeed * 0.7) {
        ctx.audio.play('bounce', g.mesh.position, { gain: 0.6 });
      }
      g.prevSpeed = sp;
      if (g.tickT <= 0) {
        g.tickT = g.fuse < 1.0 ? 0.22 : 0.5;
        ctx.audio.play('tick', g.mesh.position, { gain: 0.9 });
      }
      g.led.visible = g.fuse < 1.2 ? (Math.sin(g.age * 42) > 0) : (Math.sin(g.age * 14) > 0);
      if (g.fuse <= 0) {
        const pos = new THREE.Vector3(p.x, p.y, p.z);
        ctx.scene.remove(g.mesh);
        this._disposeTree(g.mesh);
        ctx.colliderMap.delete(g.handle);
        try { ctx.world.removeRigidBody(g.body); } catch (e) { /* noop */ }
        this.grenades.splice(k, 1);
        ctx.destructibles.explodeAt(pos, { radius: g.w.radius, damage: g.w.damage, impulse: g.w.impulse, chain: 1 });
      }
    }

    // ---- casings ----
    for (const c of this.casings) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) { c.active = false; c.mesh.visible = false; continue; }
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rot.x * dt; c.mesh.rotation.y += c.rot.y * dt; c.mesh.rotation.z += c.rot.z * dt;
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        if (!c.bounced) { c.bounced = true; ctx.audio.play('casing', c.mesh.position, { gain: 0.3 }); }
        c.vel.y = -c.vel.y * 0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; c.rot.multiplyScalar(0.5);
      }
      // 스테이지 가구(테이블·선반 등) 위에 떨어지면 튕겨 오르기 (하드코딩 대신 동적 장애물 조회)
      if (c.vel.y < 0) {
        const obs = ctx.obstacles || [];
        for (let oi = 0; oi < obs.length; oi++) {
          const ob = obs[oi];
          const pos = c.mesh.position;
          if (pos.x > ob.minX && pos.x < ob.maxX && pos.z > ob.minZ && pos.z < ob.maxZ && pos.y < ob.top + 0.02 && pos.y > ob.top - 0.12) {
            c.mesh.position.y = ob.top + 0.03; c.vel.y = Math.abs(c.vel.y) * 0.3; c.vel.x *= 0.5; c.vel.z *= 0.5; c.rot.multiplyScalar(0.4);
            break;
          }
        }
      }
    }
    if (ctx.audio) ctx.audio.setListener(this.camera);
  }

  _animViewmodel(dt, i, w, a) {
    const ctx = this.ctx;
    const vm = this.vm[i];
    const g = vm.group;
    const r = vm.baseRot;
    const L = this._layout(i);
    const p = L;

    // sway target from look delta
    const lk = ctx.input ? ctx.input.lastLook : null;
    if (lk) {
      this.sway.tx = clamp(-lk.x * 0.0022, -0.04, 0.04);
      this.sway.ty = clamp(lk.y * 0.0022, -0.035, 0.035);
    }
    const sk = Math.min(1, dt * 9);
    this.sway.x += (this.sway.tx - this.sway.x) * sk;
    this.sway.y += (this.sway.ty - this.sway.y) * sk;
    this.sway.tx *= Math.max(0, 1 - dt * 10); this.sway.ty *= Math.max(0, 1 - dt * 10);

    let ox = this.sway.x, oy = this.sway.y, oz = 0, rx = this.sway.y * 1.2, ry = this.sway.x * 1.5, rz = 0;

    // raise after switching
    const dip = (1 - easeOut(this.switchT));
    const dipK = Math.min(1, (this.camera.aspect || 1.2) / 1.2);
    oy -= dip * 0.4 * Math.max(0.45, dipK); rx -= dip * 0.5;

    // bob
    const mv = ctx.input ? ctx.input.moveAmount : 0;
    const onG = ctx.input ? ctx.input.onGround : true;
    const amp = mv * (onG ? 1 : 0.25);
    this.bobPhase += dt * 9.0 * (0.35 + amp);
    ox += Math.cos(this.bobPhase * 0.5) * 0.0065 * amp;
    oy += -Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.009 * amp;

    const rec = a.recoil;
    if (w.id === 'hammer') {
      const s = a.swingT;
      if (s >= 0) {
        const wind = 0.26, hitP = w.hitTime / w.swingTime, recP = 0.58;
        if (s < wind) {
          const k = easeOut(s / wind);
          rx += -1.05 * k; rz += 0.42 * k; oy += 0.14 * k; oz += 0.06 * k;
        } else if (s < recP) {
          const k = easeIn((s - wind) / (recP - wind));
          rx += -1.05 * (1 - k) + 0.9 * k; rz += 0.42 * (1 - k) - 0.5 * k;
          oy += 0.14 * (1 - k) - 0.18 * k; oz += 0.06 * (1 - k) - 0.26 * k;
        } else {
          const k = easeInOut((s - recP) / (1 - recP));
          rx += 0.9 * (1 - k); rz += -0.5 * (1 - k); oy += -0.18 * (1 - k); oz += -0.26 * (1 - k);
        }
      }
    } else if (w.id === 'grenade') {
      ox += rec * 0.05; rx += rec * 0.4; oz += rec * 0.08;
      oy += Math.sin(performance.now() * 0.002) * 0.004;
      const cool = this.cooldowns[i];
      g.visible = cool < w.cooldown - 0.28;
    } else if (w.id === 'rpg') {
      oz += rec * 0.26; rx += rec * 0.24; oy += rec * 0.015;
      if (vm.warhead) vm.warhead.visible = this.cooldowns[i] < 0.3;
    } else {
      oz += rec * (w.id === 'shotgun' ? 0.11 : 0.055);
      rx += rec * (w.id === 'shotgun' ? 0.14 : 0.055);
      oy += rec * 0.008;
      if (w.id === 'shotgun' && vm.pump) {
        if (a.pumpT >= 0) {
          const k = a.pumpT / w.pumpTime;
          const back = Math.sin(clamp(k * 1.35, 0, 1) * Math.PI);
          vm.pump.position.z = vm.pumpBaseZ + back * 0.09;
          rx += back * 0.06;
        } else vm.pump.position.z = vm.pumpBaseZ;
      }
    }

    g.scale.setScalar(L.scale);
    g.position.set(p.x + ox, p.y + oy, p.z + oz);
    g.rotation.set(r.x + rx, r.y + ry, r.z + rz);
  }

  reset() {
    const ctx = this.ctx;
    for (const r of this.rockets) { ctx.scene.remove(r.mesh); this._disposeTree(r.mesh); }
    this.rockets = [];
    for (const g of this.grenades) {
      ctx.scene.remove(g.mesh);
      this._disposeTree(g.mesh);
      ctx.colliderMap.delete(g.handle);
      try { ctx.world.removeRigidBody(g.body); } catch (e) { /* noop */ }
    }
    this.grenades = [];
    for (const c of this.casings) { c.active = false; c.mesh.visible = false; }
    for (let k = 0; k < this.cooldowns.length; k++) this.cooldowns[k] = 0;
    this.trigger = false;
    this.spreadHeat = 0;
    for (const an of this.anim) { an.recoil = 0; an.swingT = -1; an.hitDone = true; an.pumpT = -1; }
    for (const vm of this.vm) { if (vm.flash) vm.flash.visible = false; }
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
    if (this.rocketLight) this.rocketLight.intensity = 0;
    this.switchT = 1;
    if (this.vm[1].pump) this.vm[1].pump.position.z = this.vm[1].pumpBaseZ;
  }
}
