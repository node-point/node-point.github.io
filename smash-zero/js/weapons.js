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

// v2.1: 총기 표면 녹·스크래치·때 (RPG 관·올리브 탄두의 단색 원통 느낌 제거)
function makeGunGrimeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1000; i++) {
    const v = 140 + Math.floor(Math.random() * 115);
    g.fillStyle = `rgba(${v},${v},${v},${0.08 + Math.random() * 0.22})`;
    const x = Math.random() * 128, y = Math.random() * 128;
    if (Math.random() < 0.5) g.fillRect(x, y, 5 + Math.random() * 26, 1);
    else g.fillRect(x, y, 1, 3 + Math.random() * 13);
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(48,40,30,${0.05 + Math.random() * 0.16})`;
    g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 13, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 14; i++) { // 밝은 금속 스크래치
    g.strokeStyle = `rgba(245,245,240,${0.12 + Math.random() * 0.25})`; g.lineWidth = 0.7;
    g.beginPath(); const x = Math.random() * 128, y = Math.random() * 128; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 10); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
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
    this.anim = WEAPONS.map(() => ({ recoil: 0, side: 0, swingT: -1, hitDone: true, pumpT: -1, pumpSound: false }));
    this.queuedShot = 0; // v2.1(E-3): 쿨다운 중 터치 연타 입력 버퍼
    this._shotCount = 0;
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
    // v2.2: 어두운 실내에서도 무기 실루엣이 또렷하게 읽히도록 명암·환경 반사 소폭 상향
    this.matMetal = new THREE.MeshStandardMaterial({ color: 0x5d6773, metalness: 0.9, roughness: 0.32, envMapIntensity: 1.5 });
    this.matSteel = new THREE.MeshStandardMaterial({ color: 0xa4afbb, metalness: 1.0, roughness: 0.25, envMapIntensity: 1.6 });
    this.matDark = new THREE.MeshStandardMaterial({ color: 0x262c34, metalness: 0.72, roughness: 0.46, envMapIntensity: 1.15 });
    this.matPolymer = new THREE.MeshStandardMaterial({ color: 0x3a4048, metalness: 0.08, roughness: 0.66, envMapIntensity: 1.0 });
    this.matPolymerTan = new THREE.MeshStandardMaterial({ color: 0x7a7062, metalness: 0.06, roughness: 0.7, envMapIntensity: 1.0 });
    // v2.1: 단색 원통 느낌 제거 — 녹·스크래치 텍스처를 색과 곱해서 사용
    this.grimeTex = makeGunGrimeTexture();
    this.matOlive = new THREE.MeshStandardMaterial({ color: 0x5d6b42, map: this.grimeTex, metalness: 0.35, roughness: 0.52, envMapIntensity: 1.0 });
    this.matRpgTube = new THREE.MeshStandardMaterial({ color: 0x46513b, map: this.grimeTex, metalness: 0.55, roughness: 0.5, envMapIntensity: 1.0 });
    this.matGrenade = new THREE.MeshStandardMaterial({ color: 0x4b5837, metalness: 0.58, roughness: 0.44, envMapIntensity: 1.05 });
    this.matWood = new THREE.MeshStandardMaterial({
      map: this._tex(T.plywood.map, 2, 2), normalMap: this._tex(T.plywood.normal, 2, 2),
      roughnessMap: this._tex(T.plywood.arm, 2, 2), metalnessMap: this._tex(T.plywood.arm, 2, 2),
      roughness: 1, metalness: 0.4, color: 0x8d5f34, envMapIntensity: 0.8,
    });
    this.matBrass = new THREE.MeshStandardMaterial({ color: 0xd9b04a, metalness: 1, roughness: 0.22, envMapIntensity: 1.5 });
    this.matRed = new THREE.MeshStandardMaterial({ color: 0xc42a1d, metalness: 0.3, roughness: 0.42, envMapIntensity: 1.0 });
    const fab = makeFabricNormal();
    this.matGlove = new THREE.MeshStandardMaterial({ color: 0x484c50, metalness: 0.04, roughness: 0.9, normalMap: fab, normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 0.6 });
    this.matGlovePad = new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.08, roughness: 0.8, envMapIntensity: 0.62 });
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

    // ---------- 1. sledgehammer (Poly Haven scan) — 장갑 양손 추가 (v2.1 G-12) ----------
    {
      const g = new THREE.Group();
      const h = M.hammer.scene.clone(true);
      h.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          if (o.material) { o.material.envMapIntensity = 1.35; }
        }
      });
      // 모델 바운딩 박스: x ±0.104, y -0.747(손잡이 끝) ~ 0.259(머리), z ±0.045 → 손잡이는 Y축
      g.add(h);
      const gh = this._glove(1.02); // 앞손(상단 그립)
      gh.position.set(0.028, -0.37, 0.0); gh.rotation.set(0.18, -0.55, 0.16); g.add(gh);
      const lh = this._glove(1.02); // 뒷손(하단 그립)
      lh.position.set(0.024, -0.58, 0.01); lh.rotation.set(0.22, -0.5, 0.12); g.add(lh);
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

    // ---------- 4. RPG-7 (v2.1 G-6: 실제 비율·디테일, 후단 노즐이 카메라 근평면에 잘리지 않게) ----------
    {
      const g = new THREE.Group();
      const mt = this.matRpgTube, ms = this.matSteel, md = this.matDark, mp = this.matPolymer, mw = this.matWood;
      const TR = 0.027; // 관 반지름 (실제 RPG-7 40mm급에 맞춘 가는 관)
      // 발사관 본체: 앞 -0.69 ~ 뒤 +0.17
      g.add(this._part(new THREE.CylinderGeometry(TR, TR, 0.86, 24), mt, 0, 0, -0.26, Math.PI / 2));
      // 전방 확대 베벨 + 강철 링
      g.add(this._part(new THREE.CylinderGeometry(0.036, TR, 0.1, 24), mt, 0, 0, -0.73, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 24), ms, 0, 0, -0.785, Math.PI / 2));
      // 후단 노즐 플레어 (로컬 z +0.17 → +0.30, 림 0.302) — 잘리지 않고 보임
      g.add(this._part(new THREE.CylinderGeometry(TR, 0.05, 0.13, 24), mt, 0, 0, 0.235, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.052, 0.052, 0.016, 24), md, 0, 0, 0.302, Math.PI / 2));
      const hole = this._part(new THREE.CircleGeometry(0.041, 20), md, 0, 0, 0.311);
      g.add(hole);
      // 목재 열차단 가드 (2단) + 강철 밴드 3개 + 리벳
      g.add(this._part(new THREE.CylinderGeometry(0.034, 0.034, 0.32, 20), mw, 0, 0, -0.18, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.031, 0.031, 0.1, 20), mw, 0, 0, -0.01, Math.PI / 2));
      for (const z of [-0.345, -0.02, 0.15]) g.add(this._part(new THREE.CylinderGeometry(0.036, 0.036, 0.015, 20), ms, 0, 0, z, Math.PI / 2));
      for (let k = 0; k < 6; k++) {
        const a = k * 1.047;
        g.add(this._part(new THREE.SphereGeometry(0.0055, 6, 5), ms, Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.155));
      }
      // 탄두 (PG-7V: 관 지름의 약 2.1배 = 반지름 0.054) — Lathe 프로필
      const whProfile = [
        new THREE.Vector2(0.029, 0.0), new THREE.Vector2(0.036, 0.02), new THREE.Vector2(0.052, 0.045),
        new THREE.Vector2(0.054, 0.11), new THREE.Vector2(0.053, 0.17), new THREE.Vector2(0.042, 0.225),
        new THREE.Vector2(0.024, 0.275), new THREE.Vector2(0.011, 0.315), new THREE.Vector2(0.004, 0.34),
      ];
      const whGeoFwd = new THREE.LatheGeometry(whProfile, 22); // 원점: 결합부(뒤) → +Y 꼭대기
      whGeoFwd.rotateX(-Math.PI / 2); // 뒤(-z)=결합부, 앞(-z 끝)=-0.34 지점으로 뻗게
      whGeoFwd.userData.sharedGeo = true;
      const whGeoRocket = new THREE.LatheGeometry(whProfile, 22);
      whGeoRocket.rotateX(Math.PI / 2); // 로켓 메시는 +Z가 진행 방향
      whGeoRocket.userData.sharedGeo = true;
      this.rpgWarheadGeo = { view: whGeoFwd, rocket: whGeoRocket };
      this.rpgRocketTubeGeo = new THREE.CylinderGeometry(TR, TR, 0.34, 16);
      this.rpgRocketTubeGeo.rotateX(Math.PI / 2);
      this.rpgRocketTubeGeo.userData.sharedGeo = true;
      const warhead = new THREE.Group();
      warhead.add(new THREE.Mesh(whGeoFwd, this.matOlive));
      warhead.add(this._part(new THREE.CylinderGeometry(0.031, 0.031, 0.04, 20), ms, 0, 0, 0.02, Math.PI / 2));
      warhead.add(this._part(new THREE.SphereGeometry(0.012, 10, 8), this.matRed, 0, 0, -0.345));
      const WARHEAD_Z = -0.77;
      warhead.position.z = WARHEAD_Z;
      g.add(warhead);
      // 기계식 조준기 (가늘지 않게 키움)
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.065, 0.022), md, 0, 0.06, -0.62));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.012, 0.026), md, 0, 0.094, -0.62));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.045, 0.014), md, 0, 0.055, -0.05));
      for (const sx of [-0.016, 0.016]) g.add(this._part(new THREE.BoxGeometry(0.012, 0.035, 0.014), md, sx, 0.08, -0.05));
      // PGO-7 스타일 광학 조준경 (왼쪽 브래킷 + 관 + 접안부 + 대물렌즈)
      g.add(this._part(new THREE.BoxGeometry(0.035, 0.014, 0.05), md, -0.04, 0.03, -0.28));
      g.add(this._part(new THREE.BoxGeometry(0.02, 0.04, 0.03), md, -0.045, 0.045, -0.2));
      g.add(this._part(new THREE.BoxGeometry(0.02, 0.04, 0.03), md, -0.045, 0.045, -0.36));
      g.add(this._part(new THREE.CylinderGeometry(0.021, 0.021, 0.24, 18), md, -0.068, 0.068, -0.28, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.027, 0.022, 0.05, 18), md, -0.068, 0.068, -0.145, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.026, 0.03, 0.055, 18), md, -0.068, 0.068, -0.42, Math.PI / 2));
      g.add(this._part(new THREE.CircleGeometry(0.024, 16), this.matLens, -0.068, 0.068, -0.449));
      g.add(this._part(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 12), md, -0.068, 0.098, -0.27));
      // 손잡이(목재) + 방아쇠울·방아쇠 + 앞 손잡이
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.105, 0.046), mw, 0, -0.095, -0.04, -0.2));
      g.add(this._part(new THREE.BoxGeometry(0.014, 0.008, 0.085), md, 0, -0.055, -0.11));
      g.add(this._part(new THREE.BoxGeometry(0.02, 0.04, 0.028), ms, 0, -0.078, -0.1));
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.09, 0.04), mw, 0, -0.082, -0.42, 0.14));
      // 슬링 루프·배기 구멍 디테일
      g.add(this._part(new THREE.TorusGeometry(0.011, 0.0025, 6, 12), ms, 0, -0.04, -0.6, 0, 0, Math.PI / 2));
      for (let k = 0; k < 4; k++) g.add(this._part(new THREE.CircleGeometry(0.006, 8), md, 0.0285, -0.01 + k * 0.028, 0.115, 0, Math.PI / 2, 0));
      // 장갑
      const gh = this._glove(0.84); gh.position.set(0.006, -0.125, 0.045); gh.rotation.set(0.22, Math.PI + 0.16, 0.05); g.add(gh);
      const lh = this._glove(0.82); lh.position.set(-0.004, -0.108, -0.4); lh.rotation.set(0.28, Math.PI, 0.05); g.add(lh);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0, -1.15), { warhead, warheadBaseZ: WARHEAD_Z }));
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
    this.queuedShot = 0;
    // v2.1(G-9): 무기 교체에는 전용 기계음(기존: 모든 무기가 샷건 펌프음을 재사용)
    if (!silent) this.ctx.audio.play('weaponSwitch', null, { gain: 0.34, rate: rnd(0.95, 1.08) });
    this.ctx.ui && this.ctx.ui.setWeapon(i);
  }

  setTrigger(down) {
    if (down && !this.trigger) {
      this.trigger = true;
      const w = this.list[this.current];
      if (!w.auto) {
        // v2.1(E-3): 쿨다운 중 터치 연타가 씹히지 않도록 입력 버퍼 (남은 쿨다운을 덮도록, 최대 1초)
        if (this.cooldowns[this.current] > 0) this.queuedShot = Math.min(1.0, this.cooldowns[this.current] + 0.05);
        else this.fire();
      }
    } else if (!down) {
      this.trigger = false;
    }
  }

  // ---------- helpers ----------
  _ownerForInfo(info) {
    if (!info) return null;
    if (info.kind === 'object' || info.kind === 'prop' || info.kind === 'light' || info.kind === 'debris') {
      return { kind: info.kind, ref: info.ref };
    }
    return null;
  }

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
    // v2.2: 머즐 플래시 버스트 — 55→75ms로 약간 길게, 스케일 여유를 두어 총구 화염이 또렷하게
    this.flashT = 0.075;
    this._flashIdx = i;
    vm.flash.visible = true;
    vm.flash.material.rotation = Math.random() * Math.PI * 2;
    vm.flash.material.opacity = 1;
    const s = scale * rnd(0.95, 1.35);
    vm.flash.scale.set(s, s, s);
    // 공유 머즐 라이트를 현재 무기 머즐 위치로 이동
    vm.muzzle.getWorldPosition(_v5);
    this.camera.worldToLocal(_v5);
    this.muzzleLight.position.copy(_v5);
    this.muzzleLight.intensity = 42 * brightness;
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
        this.firePellets(w); // v2.1(G-7): 명중했을 때만 안에서 hitstop
        a.recoil = 1; a.pumpT = 0; a.pumpSound = false; a.side = Math.random() < 0.5 ? -1 : 1;
        this.ejectCasing();
        this._showFlash(i, 0.62, 1.6);
        ctx.audio.play('shotgunFire', null, { gain: 1.0 });
        const mzS = this._muzzleWorld(i); const fwdS = this._camBasis().fwd;
        ctx.fx.muzzleSmoke(mzS, fwdS);
        if (ctx.fx.muzzleBurst) ctx.fx.muzzleBurst(mzS, fwdS, 1.0);
        ctx.addShake(w.shake);
        // v2.2: 방향성 리코일 — 위쪽 펀치 + 좌우/롤 랜덤 (무기별 세기 상이)
        ctx.addKick(w.kickPitch, rnd(-w.kickYaw, w.kickYaw), a.side * w.kickRoll);
        if (ctx.buzz) ctx.buzz(14);
        break;
      }
      case 'smg': {
        this.cooldowns[i] = w.cooldown;
        this.spreadHeat = Math.min(1, this.spreadHeat + 0.16);
        this.fireBullet(w);
        a.recoil = Math.min(1.6, a.recoil + 0.85);
        a.side = (this._shotCount & 1) ? 1 : -1;
        const evenShot = (this._shotCount & 1) === 0;
        this._shotCount++;
        this.ejectCasing();
        this._showFlash(i, 0.34, 0.9);
        ctx.audio.play('smgShot', null, { gain: 0.66 });
        // v2.1(G-10): SMG 머즐 연기 (기존: 샷건만) — 2발마다 가늘게
        if (evenShot) {
          const mzM = this._muzzleWorld(i); const fwdM = this._camBasis().fwd;
          ctx.fx.muzzleSmoke(mzM, fwdM);
          if (ctx.fx.muzzleBurst) ctx.fx.muzzleBurst(mzM, fwdM, 0.45);
        }
        ctx.addShake(w.shake);
        // v2.2: SMG는 좌우가 교대하는 작은 스페어 리코일
        ctx.addKick(w.kickPitch, a.side * w.kickYaw, a.side * w.kickRoll);
        break;
      }
      case 'rpg': {
        this.cooldowns[i] = w.cooldown;
        this.launchRocket(w);
        a.recoil = 1; a.side = Math.random() < 0.5 ? -1 : 1;
        this._showFlash(i, 1.12, 2.2);
        ctx.audio.play('rpgLaunch', null, { gain: 1.0 });
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-w.kickYaw, w.kickYaw), a.side * w.kickRoll);
        if (ctx.buzz) ctx.buzz(26);
        // v2.1(G-7): 발사 순간이 아니라 로켓이 명중했을 때 hitstop
        this._backblast();
        break;
      }
      case 'grenade': {
        this.cooldowns[i] = w.cooldown;
        this.throwGrenade(w);
        a.recoil = 1; a.side = Math.random() < 0.5 ? -1 : 1;
        ctx.audio.play('whoosh', null, { gain: 0.55, rate: 1.3 });
        ctx.addShake(w.shake * 0.4);
        ctx.addKick(w.kickPitch, rnd(-w.kickYaw, w.kickYaw), a.side * w.kickRoll);
        if (ctx.buzz) ctx.buzz(8);
        break;
      }
    }
  }

  // v2.1(G-3/G-4/G-5): 정적 소품·월드 피격을 소리·데칼·히트마커·재질 이펙트로 반응시킴
  handleHit(hit, dmg, dir, impulse, silentMarker = false, opts = {}) {
    const ctx = this.ctx;
    const info = ctx.colliderMap.get(hit.handle);
    const wid = this.list[this.current].id;
    const nrm = hit.normal ? hit.normal.clone() : dir.clone().negate();
    const holeScale = wid === 'shotgun' ? 0.85 : 1;
    // v2.2: 데칼 종류 분리 — 샷건·SMG만 총알 구멍(bullet), 둔기(오함마)는 압흔·균열(dent)만. 대상 소유자에 부착돼 파괴 시 즉시 제거됨
    const isGun = wid === 'shotgun' || wid === 'smg';
    const decal = (point, normal, mat, scl, owner) => {
      if (opts.decal === false || !ctx.fx) return;
      if (isGun) ctx.fx.addHole(point, normal, mat, scl, owner);
      else ctx.fx.addDent(point, normal, mat, scl, owner);
    };
    if (info) {
      if (info.kind === 'object') {
        const broke = ctx.destructibles.hit(info.ref, dmg, hit.point, dir, impulse);
        if (!broke) decal(hit.point, nrm, info.ref.matType || 'concrete', holeScale, { kind: 'object', ref: info.ref });
        if (!silentMarker) { ctx.ui.hitMarker(broke, false, broke); ctx.audio.play('hitConfirm', null, { gain: 0.28, rate: broke ? 1.15 : 1.0 }); }
        return broke;
      }
      if (info.kind === 'light' && ctx.lights) {
        const broke = ctx.lights.hit(info.ref, dmg, hit.point, dir, impulse);
        if (!broke) decal(hit.point, nrm, info.ref.kind === 'neon' ? 'glass' : 'metal', holeScale * 0.9, { kind: 'light', ref: info.ref });
        if (!silentMarker) { ctx.ui.hitMarker(broke, false); ctx.audio.play('hitConfirm', null, { gain: 0.28, rate: broke ? 1.2 : 1.0 }); }
        return broke;
      }
      if (info.kind === 'prop') {
        const broke = ctx.props ? ctx.props.hit(info.ref, dmg, hit.point, dir, impulse, wid) : false;
        if (!broke) decal(hit.point, nrm, info.ref.mat || 'concrete', holeScale, { kind: 'prop', ref: info.ref });
        if (!silentMarker) { ctx.ui.hitMarker(broke, wid === 'hammer', broke); ctx.audio.play('hitConfirm', null, { gain: 0.28, rate: broke ? 1.15 : 1.0 }); }
        return broke;
      }
      if (info.kind === 'debris') {
        const db = info.ref;
        const m = db.matType || 'concrete';
        const shattered = ctx.destructibles.hitDebris(db, dmg, hit.point, dir, impulse);
        if (!shattered && opts.decal !== false && m !== 'glass' && ctx.fx) {
          if (isGun) ctx.fx.addHole(hit.point, nrm, m, 0.7, { kind: 'debris', ref: db });
          else ctx.fx.addDent(hit.point, nrm, m, 0.8, { kind: 'debris', ref: db });
        }
        if (shattered) { ctx.ui.hitMarker(true, wid === 'hammer', true); ctx.audio.play('hitConfirm', null, { gain: 0.28, rate: 1.2 }); return true; }
        // v2.1(G-10): 파편 재질(나무·벽돌·유리 등)에 맞는 스파크/먼지 (기존: 전부 금속 스파크)
        ctx.fx.impact(hit.point, nrm, m);
        if (!silentMarker) { ctx.ui.hitMarker(false, false); ctx.audio.play('hitConfirm', null, { gain: 0.22, rate: 0.95 }); }
        return false;
      }
    }
    // 정적 월드(백·바닥·천장·가구) — 재질별 피광음 + 총알 구멍 데칼 + 히트마커
    const mat = (info && info.mat) || 'concrete';
    ctx.fx.impact(hit.point, nrm, mat);
    decal(hit.point, nrm, mat, holeScale, null);
    const snd = mat === 'metal' ? 'impactMetal' : mat === 'wood' ? 'impactWood' : mat === 'glass' ? 'impactGlass' : mat === 'ceramic' ? 'impactCeramic' : 'impactConcrete';
    ctx.audio.play(snd, hit.point, { gain: 0.5 });
    if (!silentMarker) { ctx.ui.hitMarker(false, false); ctx.audio.play('hitConfirm', null, { gain: 0.26 }); }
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
    if (hit) {
      this.handleHit(hit, w.damage, dir, w.impulse);
      // v2.1(G-7): SMG도 명중 시 히트스톱 (기존: config값만 있고 미호출)
      if (w.hitstop) ctx.hitstop(w.hitstop);
    }
  }

  firePellets(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const muzzle = this._muzzleWorld(this.current);
    let anyBreak = false, anyHit = false, hits = 0;
    for (let p = 0; p < w.pellets; p++) {
      _v5.copy(b.fwd).addScaledVector(b.right, rnd(-w.spread, w.spread)).addScaledVector(b.up, rnd(-w.spread, w.spread)).normalize();
      const dir = _v5.clone();
      const hit = rayCast(ctx, b.origin, dir, w.range, true);
      const end = hit ? hit.point : b.origin.clone().addScaledVector(dir, w.range);
      if (p % 3 === 0) ctx.fx.spawnTracer(muzzle, end);
      if (hit) {
        anyHit = true; hits++;
        if (this.handleHit(hit, w.damage, dir, w.impulse, p !== 0, { decal: p < 8 })) anyBreak = true;
      }
    }
    // v2.1(G-7): 빗나갔을 때는 히트스톱 없음 — 실제 명중 시에만
    // v2.2: 근거리 다발 명중일수록 22~45ms 범위에서 히트스톱이 강해짐 (근접 일제사격 = 묵직한 정지 프레임)
    if (anyHit) ctx.hitstop(Math.min(0.045, w.hitstop + Math.min(4, hits) * 0.003));
    if (anyBreak) ctx.ui.hitMarker(true, false, true);
    return anyHit;
  }

  // ---------- melee ----------
  meleeHit() {
    const ctx = this.ctx;
    const w = this.list[0];
    const b = this._camBasis();
    const hit = rayCast(ctx, b.origin, b.fwd, w.range, true);
    const hitInfo = hit ? ctx.colliderMap.get(hit.handle) : null;
    const hitNormal = hit && hit.normal ? hit.normal.clone() : b.fwd.clone().negate();
    let target = null, point = null, hitDebris = null, hitLight = null, hitProp = null;
    if (hit) {
      point = hit.point;
      if (hitInfo && hitInfo.kind === 'object') target = hitInfo.ref;
      else if (hitInfo && hitInfo.kind === 'debris') hitDebris = hitInfo.ref;
      else if (hitInfo && hitInfo.kind === 'light' && ctx.lights) hitLight = hitInfo.ref;
      else if (hitInfo && hitInfo.kind === 'prop') hitProp = hitInfo.ref;
    }
    if (!target && !hitLight && !hitProp) {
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
      ctx.ui.hitMarker(broke, true, broke);
      ctx.audio.play('hammerHit', point, { gain: 1.0 });
      ctx.audio.play('hitConfirm', null, { gain: 0.3, rate: broke ? 1.15 : 1.0 });
      // v2.2: 오함마는 총알 구멍이 아니라 둔기 압흔·균열(dent)만 — 대상에 부착돼 파괴 시 함께 사라짐
      if (!broke && ctx.fx.addDent) ctx.fx.addDent(point, hitNormal, target.matType || 'concrete', 1.7, { kind: 'object', ref: target });
      ctx.fx.sparks(point, b.fwd, 18, 7.5, [3.4, 1.9, 0.6], [1.2, 0.3, 0.05], 0.075);
      ctx.addShake(w.shake);
      ctx.addKick(0.02, rnd(-w.kickYaw, w.kickYaw), rnd(-w.kickRoll, w.kickRoll));
      if (ctx.buzz) ctx.buzz(broke ? 24 : 16);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitLight && ctx.lights) {
      const broke = ctx.lights.hit(hitLight, w.damage, point, dirC, w.impulse);
      ctx.ui.hitMarker(broke, true);
      ctx.audio.play('hammerHit', point, { gain: 1.0 });
      ctx.audio.play('hitConfirm', null, { gain: 0.3, rate: broke ? 1.2 : 1.0 });
      if (!broke && ctx.fx.addDent) ctx.fx.addDent(point, hitNormal, hitLight.kind === 'neon' ? 'glass' : 'metal', 1.5, { kind: 'light', ref: hitLight });
      ctx.addShake(w.shake);
      ctx.addKick(0.02, rnd(-w.kickYaw, w.kickYaw), rnd(-w.kickRoll, w.kickRoll));
      if (ctx.buzz) ctx.buzz(broke ? 22 : 14);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitProp && ctx.props) {
      // v2.1: 오함마도 정적 소품을 타격 (소리·균열 데칼·히트마커)
      const broke = ctx.props.hit(hitProp, w.damage, point, dirC, w.impulse, 'hammer');
      ctx.ui.hitMarker(broke, true, broke);
      ctx.audio.play('hammerHit', point, { gain: 0.95 });
      ctx.audio.play('hitConfirm', null, { gain: 0.3, rate: broke ? 1.15 : 1.0 });
      if (!broke && ctx.fx.addDent) ctx.fx.addDent(point, hitNormal, hitProp.mat || 'concrete', 1.7, { kind: 'prop', ref: hitProp });
      ctx.fx.impactByMat(point, hitNormal, hitProp.mat || 'concrete');
      ctx.addShake(w.shake);
      ctx.addKick(0.02, rnd(-w.kickYaw, w.kickYaw), rnd(-w.kickRoll, w.kickRoll));
      if (ctx.buzz) ctx.buzz(broke ? 22 : 14);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitDebris) {
      const dm = hitDebris.matType || 'concrete';
      if (ctx.destructibles.hitDebris(hitDebris, w.damage, point, dirC, 9)) {
        ctx.ui.hitMarker(true, true, true);
        ctx.audio.play('knock', point, { gain: 0.8, rate: 1.4 });
        ctx.audio.play('hitConfirm', null, { gain: 0.3, rate: 1.2 });
        ctx.fx.impact(point, hitNormal, dm);
        ctx.addShake(w.shake * 0.7);
        if (ctx.buzz) ctx.buzz(18);
        ctx.hitstop(0.03);
      } else {
        const m = hitDebris.body.mass();
        hitDebris.body.applyImpulse({ x: dirC.x * m * 9, y: (dirC.y + 0.4) * m * 9, z: dirC.z * m * 9 }, true);
        hitDebris.body.applyTorqueImpulse({ x: rnd(-1, 1) * m, y: rnd(-1, 1) * m, z: rnd(-1, 1) * m }, true);
        ctx.audio.play('thud', point, { gain: 0.8 });
        ctx.ui.hitMarker(false, true);
        ctx.fx.impact(point, hitNormal, dm);
        if (ctx.fx.addDent) ctx.fx.addDent(point, hitNormal, dm, 1.3, { kind: 'debris', ref: hitDebris });
        ctx.addShake(w.shake * 0.7);
        ctx.addKick(0.014, rnd(-w.kickYaw, w.kickYaw), rnd(-w.kickRoll, w.kickRoll));
        ctx.hitstop(0.026);
      }
    } else if (hit) {
      // 정적 월드(백·바닥·가구) 타격도 재질 피광음 + 균열 데칼 + 히트마커
      const mat = (hitInfo && hitInfo.mat) || 'concrete';
      ctx.audio.play('thud', point, { gain: 0.75 });
      ctx.audio.play('hitConfirm', null, { gain: 0.3 });
      ctx.fx.impact(point, hitNormal, mat);
      // v2.2: 정적 월드에도 총알 구멍이 아닌 둔기 압흔·균열(dent) 데칼
      if (ctx.fx.addDent) ctx.fx.addDent(point, hitNormal, mat, 1.9, null);
      ctx.ui.hitMarker(false, true);
      ctx.addShake(w.shake * 0.5);
      ctx.addKick(0.016, rnd(-w.kickYaw, w.kickYaw), rnd(-w.kickRoll, w.kickRoll));
      if (ctx.buzz) ctx.buzz(12);
      ctx.hitstop(0.028);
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
    // v2.1: 시작점 오프셋(우 16cm·하 12cm) 때문에 조준선과 어긍나게 날던 것을 25m 앞 조준점으로 수렴시킴
    const aimPt = b.origin.clone().addScaledVector(b.fwd, 25);
    const dir = aimPt.sub(start).normalize();
    const g = new THREE.Group();
    const md = this.matDark;
    // 로켓: +Z가 진행 방향. 모터관 + 후단 플레어 + 2.1배 탄두(Lathe) + 핀 4장 + 배기 불끈
    g.add(this._part(this.rpgRocketTubeGeo, this.matRpgTube, 0, 0, -0.1));
    g.add(this._part(new THREE.CylinderGeometry(0.027, 0.044, 0.09, 16), this.matRpgTube, 0, 0, -0.3, Math.PI / 2));
    const wh = this._part(this.rpgWarheadGeo.rocket, this.matOlive, 0, 0, 0.06);
    g.add(wh);
    g.add(this._part(new THREE.CylinderGeometry(0.031, 0.031, 0.04, 16), this.matSteel, 0, 0, 0.06, Math.PI / 2));
    g.add(this._part(new THREE.SphereGeometry(0.012, 8, 6), this.matRed, 0, 0, 0.405));
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2 + Math.PI / 4;
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.085, 0.13), md, Math.cos(ang) * 0.03, Math.sin(ang) * 0.03, -0.22, 0, 0, ang));
    }
    const glow = this._part(new THREE.SphereGeometry(0.065, 10, 8), this.matExhaust, 0, 0, -0.36);
    g.add(glow);
    g.position.copy(start);
    g.lookAt(start.clone().add(dir));
    ctx.scene.add(g);
    this.rockets.push({ mesh: g, glow, pos: start.clone(), dir: dir.clone(), speed: w.rocketSpeed, life: 5, trailT: 0, w });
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

  // 발사체 전용 지오메트리 해제 (재질·공유 지오메트리는 유지)
  _disposeTree(obj) {
    if (!obj) return;
    obj.traverse((o) => {
      if (o.isMesh && o.geometry && !(o.geometry.userData && o.geometry.userData.sharedGeo)) {
        try { o.geometry.dispose(); } catch (e) { /* noop */ }
      }
    });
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
    // v2.1(E-3): 쿨다운 중 들어온 비연사 무기 터치 연타는 준비되는 대로 1발 발사
    if (this.queuedShot > 0) {
      this.queuedShot -= dt;
      if (this.cooldowns[i] <= 0) { this.queuedShot = 0; this.fire(); }
    }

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
      else { this.muzzleLight.intensity *= Math.max(0, 1 - dt * 22); }
    }

    // ---- viewmodel animation ----
    this._animViewmodel(dt, i, w, a);

    // ---- rockets ----
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.life -= dt;
      const step = r.speed * dt;
      const hit = rayCast(ctx, r.pos, r.dir, step + 0.06, true);
      let boomPos = null, boomNormal = null;
      if (hit) { boomPos = hit.point; boomNormal = hit.normal; }
      else {
        r.pos.addScaledVector(r.dir, step);
        r.mesh.position.copy(r.pos);
        // v2.1(G-1): 창고 치수(10.2/9.2/6.4m) 하드코딩 제거 — 현재 스테이지의 실제 경계·천장 기준
        const sb = (ctx.stage && ctx.stage.bounds) || { minX: -10.2, maxX: 10.2, minZ: -9.2, maxZ: 9.2 };
        const topY = (ctx.stage && ctx.stage.H ? ctx.stage.H : 6.4) + 0.5;
        if (r.life <= 0 || r.pos.x < sb.minX - 0.9 || r.pos.x > sb.maxX + 0.9 || r.pos.z < sb.minZ - 0.9 || r.pos.z > sb.maxZ + 0.9 || r.pos.y < 0.04 || r.pos.y > topY) boomPos = r.pos.clone();
      }
      if (!boomPos) {
        r.trailT -= dt;
        if (r.trailT <= 0) {
          r.trailT = 0.02;
          const tail = _v5.copy(r.pos).addScaledVector(r.dir, -0.45);
          ctx.fx.dust(tail, 0.2, 1, [0.48, 0.46, 0.44], 0.24, 0.25, 0.6);
          ctx.fx.sparks(tail, r.dir.clone().negate(), 2, 2.5, [3.2, 1.6, 0.5], [1.2, 0.3, 0.05], 0.07);
        }
      } else {
        ctx.scene.remove(r.mesh);
        this._disposeTree(r.mesh);
        this.rockets.splice(k, 1);
        // v2.2: 폭발 hitstop 42ms + 명중한 대상 소유자를 그을음(scorch)에 부착
        ctx.hitstop(r.w.hitstop || 0.042);
        const owner = hit ? this._ownerForInfo(ctx.colliderMap.get(hit.handle)) : null;
        ctx.destructibles.explodeAt(boomPos, { radius: r.w.rocketRadius, damage: r.w.rocketDamage, impulse: r.w.rocketImpulse, chain: 1, normal: boomNormal || undefined, owner });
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
      // v2.1(G-2): 스윙 곡선 재설계 — 판정(hitTime 0.29s = s 0.518)이 정확히 저점에 오도록
      const s = a.swingT;
      if (s >= 0) {
        const wind = 0.24, imp = clamp(w.hitTime / w.swingTime, wind + 0.05, 0.9), hold = imp + 0.05;
        if (s < wind) {
          const k = easeOut(s / wind);
          rx += -1.05 * k; rz += 0.42 * k; oy += 0.14 * k; oz += 0.06 * k; ry += 0.12 * k;
        } else if (s < imp) {
          const t = (s - wind) / (imp - wind);
          const k = Math.pow(clamp(t, 0, 1), 2.2); // 저점(임팩트)에서 각속도 최대
          rx += -1.05 * (1 - k) + 0.95 * k; rz += 0.42 * (1 - k) - 0.52 * k;
          oy += 0.14 * (1 - k) - 0.19 * k; oz += 0.06 * (1 - k) - 0.27 * k; ry += 0.12 * (1 - k) - 0.05 * k;
        } else if (s < hold) {
          rx += 0.95; rz += -0.52; oy += -0.19; oz += -0.27; ry += -0.05;
        } else {
          const k = easeInOut((s - hold) / (1 - hold));
          rx += 0.95 * (1 - k); rz += -0.52 * (1 - k); oy += -0.19 * (1 - k); oz += -0.27 * (1 - k); ry += -0.05 * (1 - k);
        }
      }
    } else if (w.id === 'grenade') {
      // v2.1(G-9): 팝인 제거 — 앞으로 투척되는 동작 → 손이 내려가 사라짐 → 새 수류탄을 들어 올리는 복귀 모션
      const total = w.cooldown, e = total - this.cooldowns[i];
      if (e < 0.15) { const k = easeOut(e / 0.15); oz -= 0.28 * k; oy -= 0.16 * k; rx -= 0.5 * k; }
      else if (e < 0.6) { oy -= 0.95; rx -= 0.25; }
      else if (e < 0.96) { const k = easeOut((e - 0.6) / 0.36); oy -= 0.95 * (1 - k); rx -= 0.5 * (1 - k); oz -= 0.2 * (1 - k); }
      ox += rec * 0.05; rx += rec * 0.4; oz += rec * 0.08; rz += rec * w.vmRoll * a.side;
      oy += Math.sin(performance.now() * 0.002) * 0.004;
      g.visible = true;
    } else if (w.id === 'rpg') {
      oz += rec * 0.14; rx += rec * 0.22; oy += rec * 0.015; rz += rec * w.vmRoll * a.side; ry += rec * 0.04 * a.side;
      // v2.1(G-9): 탄두가 뾱 나타나던 팝인 → 꼬리에서 앞으로 밀려 들어오는 장전 모션
      if (vm.warhead) {
        const c = this.cooldowns[i];
        const baseZ = vm.warheadBaseZ !== undefined ? vm.warheadBaseZ : -0.77;
        if (c < 0.55) {
          vm.warhead.visible = true;
          const k = easeOut(clamp((0.55 - c) / 0.32, 0, 1));
          vm.warhead.position.z = baseZ - (1 - k) * 0.34;
          vm.warhead.position.y = (1 - k) * 0.045;
        } else {
          vm.warhead.visible = false;
          vm.warhead.position.z = baseZ; vm.warhead.position.y = 0;
        }
      }
    } else {
      oz += rec * (w.id === 'shotgun' ? 0.11 : 0.055);
      rx += rec * (w.id === 'shotgun' ? 0.14 : 0.055);
      oy += rec * (w.id === 'shotgun' ? 0.02 : 0.008);
      // v2.2: 무기별 방향성 롤/요 — 좌우 랜덤 사이드로 뒤틀림 복귀
      rz += rec * (w.vmRoll || 0) * a.side; ry += rec * 0.05 * a.side;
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
    this.queuedShot = 0;
    this.spreadHeat = 0;
    for (const an of this.anim) { an.recoil = 0; an.side = 0; an.swingT = -1; an.hitDone = true; an.pumpT = -1; }
    this.vm.forEach((vm, k) => {
      if (vm.flash) vm.flash.visible = false;
      if (vm.warhead) { vm.warhead.visible = true; vm.warhead.position.z = vm.warheadBaseZ !== undefined ? vm.warheadBaseZ : -0.77; vm.warhead.position.y = 0; }
      // 현재 무기만 표시 (v2.1 버그: reset 때 모든 무기 그룹을 visible=true로 둬 draw call 126개·3.6만 삼각형 추가)
      if (vm.group) vm.group.visible = k === this.current;
    });
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
    if (this.rocketLight) this.rocketLight.intensity = 0;
    this.switchT = 1;
    if (this.vm[1].pump) this.vm[1].pump.position.z = this.vm[1].pumpBaseZ;
  }
}
