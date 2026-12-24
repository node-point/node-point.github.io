// ============================================================
// SMASH ZERO — VFX: particles, explosions, shockwaves, flashes, tracers
// ============================================================
import * as THREE from 'three';

function makeSpriteTexture(inner = 0.0) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, inner, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

const VERT = /* glsl */`
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uPxScale;
  uniform float uNearFade;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // 카메라 근접 시 소프트 페이드 (연기·먼지가 화면을 덮지 않도록)
    float fade = mix(1.0, smoothstep(0.45, 2.4, -mv.z), uNearFade);
    vAlpha = aAlpha * fade;
    gl_Position = projectionMatrix * mv;
    float s = aSize * (uPxScale / max(0.05, -mv.z));
    gl_PointSize = clamp(s, 1.0, 260.0);
  }
`;
const FRAG = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uTex, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

// v2.1: 총알 구멍 데칼 텍스처 — 검은 구멍 코어 + 밝은 파여나간 테두리 + 미세 먼지 (인스턴스 색으로 재질별 틴트)
function makeHoleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  // outer dust smudge
  const dust = g.createRadialGradient(32, 32, 6, 32, 32, 30);
  dust.addColorStop(0, 'rgba(0,0,0,0.34)');
  dust.addColorStop(0.55, 'rgba(0,0,0,0.14)');
  dust.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = dust; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  // ragged chipped rim (bright, will be tinted per material)
  g.fillStyle = 'rgba(255,255,255,0.86)';
  const spikes = 13;
  g.beginPath();
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? 18 + Math.random() * 7 : 10 + Math.random() * 3;
    const x = 32 + Math.cos(a) * rr, y = 32 + Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill();
  // dark core hole
  const core = g.createRadialGradient(32, 32, 0, 32, 32, 11);
  core.addColorStop(0, 'rgba(0,0,0,1)'); core.addColorStop(0.72, 'rgba(0,0,0,0.97)'); core.addColorStop(1, 'rgba(0,0,0,0.4)');
  g.fillStyle = core; g.beginPath(); g.arc(32, 32, 11, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// v2.1: 폭발 그을음(스코치) 텍스처 — 불규칙한 검은 그을음
function makeScorchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  for (let k = 0; k < 26; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 34;
    const r = 12 + Math.random() * 24;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // darker center soot
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 40);
  core.addColorStop(0, 'rgba(0,0,0,0.85)'); core.addColorStop(0.55, 'rgba(0,0,0,0.55)'); core.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = core; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// v2.2: 둔기(오함마) 타격 자국 텍스처 — 동그란 총알 구멍이 아니라 '눌린 압흔 + 방사형 균열'
//   흰색(알파 마스크)으로 그려 인스턴스 색(재질별 틴트)으로 곱해 사용한다.
function makeDentTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  // 1) 중심 압흔(둔기 자국) — 부드러운 번짐, 찌그러진 타원 (구멍 아님)
  const scuff = g.createRadialGradient(0, 0, 2, 0, 0, 34);
  scuff.addColorStop(0, 'rgba(255,255,255,0.82)');
  scuff.addColorStop(0.42, 'rgba(255,255,255,0.44)');
  scuff.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = scuff;
  g.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 24 + Math.sin(a * 3 + 1.2) * 5 + Math.sin(a * 5) * 2.5;
    const x = Math.cos(a) * r * 1.08, y = Math.sin(a) * r * 0.92;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill();
  // 2) 방사형 균열 — 중심에서 바깥으로 갈라지는 날카로운 선
  const cracks = 11;
  g.lineCap = 'round';
  for (let k = 0; k < cracks; k++) {
    let ang = (k / cracks) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    let r = 4;
    const maxR = 34 + Math.random() * 26;
    g.strokeStyle = `rgba(255,255,255,${0.7 + Math.random() * 0.3})`;
    g.lineWidth = 2.1 + Math.random() * 1.8;
    g.beginPath(); g.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
    while (r < maxR) {
      r += 6 + Math.random() * 7;
      ang += (Math.random() - 0.5) * 0.55;
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      g.lineTo(x, y);
      if (Math.random() < 0.28) {
        const ba = ang + (Math.random() < 0.5 ? 0.7 : -0.7);
        g.lineTo(x + Math.cos(ba) * (5 + Math.random() * 8), y + Math.sin(ba) * (5 + Math.random() * 8));
        g.moveTo(x, y);
      }
    }
    g.stroke();
  }
  // 3) 미세 파편 점들
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * 34;
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.4})`;
    g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 0.8 + Math.random() * 1.4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// v2.1: 박일 파인 테두리 색 — 콘크리트/목재는 어둡게 잡아 '검은 총알 구멍'으로 읽히게, 금속·유리는 밝은 부시릭
const HOLE_TINT = { concrete: 0x8f887e, brick: 0x9a745f, cement: 0x8a847a, stone: 0x948c80, metal: 0xffe0a8, wood: 0xa07444, canvas: 0x9a7648, fabric: 0x8a8a8a, plastic: 0x8f8f8f, glass: 0xd0f0ff, ceramic: 0xbdb6aa };
// v2.2: 둔기(오함마) 압흔/균열 자국 틴트 — 재질별로 밝은 파손 자국
const DENT_TINT = { concrete: 0xd8d2c6, brick: 0xd6b39c, cement: 0xd2ccc0, stone: 0xdad2c4, metal: 0xc9d0d8, wood: 0xc79a68, canvas: 0xc2a077, fabric: 0xb8b8b8, plastic: 0xc4c4c4, glass: 0xd8f0ff, ceramic: 0xd8d0c2 };
const _Z_AXIS = new THREE.Vector3(0, 0, 1);
const _tmpN = new THREE.Vector3();
// v2.2: 데칼 부착 계산용 임시 행렬/벡터
const _vDecalP = new THREE.Vector3(), _vDecalS = new THREE.Vector3();
const _qDecal = new THREE.Quaternion(), _qDecalSpin = new THREE.Quaternion();
const _mDecalLocal = new THREE.Matrix4(), _mDecalOwner = new THREE.Matrix4(), _mDecalWorld = new THREE.Matrix4();
const _zeroDecal = new THREE.Matrix4().makeScale(0, 0, 0);
const DECAL_KINDS = ['bullet', 'dent', 'scorch'];

function rand(a, b) { return a + Math.random() * (b - a); }
function randDir(out) {
  const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  out.set(s * Math.cos(th), u, s * Math.sin(th));
  return out;
}

export class FX {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.scale = 1;
    this.tex = makeSpriteTexture();
    this.pAdd = [];
    this.pAlpha = [];
    this.sysAdd = this._makeSystem(1400, THREE.AdditiveBlending);
    this.sysAlpha = this._makeSystem(900, THREE.NormalBlending);
    // ★ 공유 폭발 flash 광원 1개 — 부팅 시 고정 생성, 게임 중 add/remove 금지 (intensity만 제어)
    this.flashLight = new THREE.PointLight(0xff8b3a, 0, 30, 2);
    this.flashLight.position.set(0, 2, 0);
    this.scene.add(this.flashLight);
    this.flashI0 = 0; this.flashT = 0; this.flashDur = 0.26;
    this.rings = [];
    this._tmp = new THREE.Vector3();
    this._colA = [0, 0, 0];
    this._colB = [0, 0, 0];

    // tracer pool
    this.tracerGeo = new THREE.BoxGeometry(0.018, 0.018, 1);
    this.tracerGeo.translate(0, 0, 0.5);
    this.tracers = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this.tracerGeo, new THREE.MeshBasicMaterial({
        color: 0xffd88a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      m.visible = false; m.frustumCulled = false;
      this.scene.add(m);
      this.tracers.push({ mesh: m, life: 0, max: 0.06 });
    }
    this.tracerIdx = 0;

    // v2.2: 부착형 데칼 풀 (InstancedMesh 3종 = bullet / dent / scorch)
    //   각 데칼은 소유자(오브젝트·소품·조명·파편)에게 부착돼 이동을 따라가고, 소유자가 파괴·제거되면 즉시 사라진다.
    this._dummy = new THREE.Object3D(); this._tint = new THREE.Color();
    this._dummy.scale.setScalar(0); this._dummy.updateMatrix();
    this.holeCap = 128; this.dentCap = 64; this.scorchCap = 32;
    this.holeTex = makeHoleTexture();
    this.dentTex = makeDentTexture();
    this.scorchTex = makeScorchTexture();
    this.decalPools = {
      bullet: this._makeDecalPool('bullet', this.holeCap, this.holeTex),
      dent: this._makeDecalPool('dent', this.dentCap, this.dentTex),
      scorch: this._makeDecalPool('scorch', this.scorchCap, this.scorchTex),
    };
    this._decalDirty = true;

    // v2.1(E-1): 충격파 링 풀 — 폭발마다 지오메트리 생성/해제하던 것을 고정 풀로 교체
    this.ringPool = [];
    const ringGeo = new THREE.RingGeometry(0.965, 1.0, 48);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.ringPool.push({ mesh, mat, active: false, t: 0, dur: 0.32, r0: 0.35, r1: 2, op: 0.26 });
    }
  }

  _makeSystem(cap, blending) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(cap), 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(cap), 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.tex }, uPxScale: { value: 600 }, uNearFade: { value: blending === THREE.AdditiveBlending ? 0.0 : 1.0 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = blending === THREE.AdditiveBlending ? 20 : 19;
    this.scene.add(points);
    return { cap, points, geo, mat, arr: blending === THREE.AdditiveBlending ? this.pAdd : this.pAlpha };
  }

  setScale(s) { this.scale = s; }

  setViewport(bufferH, fovDeg) {
    const k = bufferH / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.sysAdd.mat.uniforms.uPxScale.value = k;
    this.sysAlpha.mat.uniforms.uPxScale.value = k;
  }

  // ---- low level emit ----
  _push(additive, p) {
    const sys = additive ? this.sysAdd : this.sysAlpha;
    const arr = sys.arr;
    if (arr.length >= sys.cap) arr.shift();
    arr.push(p);
  }

  _burst(count, additive, fn) {
    const n = Math.max(1, Math.round(count * (0.55 + 0.45 * this.scale)));
    for (let i = 0; i < n; i++) this._push(additive, fn(i, n));
  }

  // ---- high level effects ----
  sparks(pos, dir, count = 8, speed = 6, colorA = [3.2, 1.8, 0.6], colorB = [1.4, 0.35, 0.05], size = 0.07) {
    const v = this._tmp;
    this._burst(count, true, () => {
      randDir(v);
      if (dir) { v.x = v.x * 0.65 + dir.x * 0.9; v.y = v.y * 0.65 + dir.y * 0.9 + 0.15; v.z = v.z * 0.65 + dir.z * 0.9; v.normalize(); }
      const sp = rand(0.3, 1) * speed;
      return {
        x: pos.x, y: pos.y, z: pos.z,
        vx: v.x * sp, vy: v.y * sp + 0.6, vz: v.z * sp,
        life: rand(0.25, 0.8), max: 0.8, t: 0,
        s0: size * rand(0.7, 1.3), s1: size * 0.2,
        c0: colorA, c1: colorB, a0: 1, a1: 0,
        drag: 0.7, grav: -13,
      };
    });
  }

  dust(pos, radius = 0.3, count = 6, color = [0.55, 0.52, 0.48], alpha = 0.34, rise = 0.6, life = 0.9) {
    const v = this._tmp;
    this._burst(count, false, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.7 + 0.1;
      // v2.1(E-1): life가 max를 넘어 알파가 중간부터 깨지던 문제 수정 — 시작 t가 0~0.25
      const lf = life * rand(0.72, 1.0);
      return {
        x: pos.x + v.x * radius * 0.4, y: pos.y + Math.max(0, v.y) * radius * 0.35, z: pos.z + v.z * radius * 0.4,
        vx: v.x * radius * 1.3, vy: v.y * rise + 0.35, vz: v.z * radius * 1.3,
        life: lf, max: life, t: 0,
        s0: radius * rand(0.7, 1.1), s1: radius * rand(1.8, 2.6),
        c0: color, c1: [color[0] * 0.8, color[1] * 0.8, color[2] * 0.8], a0: alpha, a1: 0,
        drag: 1.6, grav: 0.25,
      };
    });
  }

  explosion(pos, radius) {
    const R = radius / 4.5;
    const v = this._tmp;
    // fireball core — 불꽃이 또렷하게 보이도록 크기·수명을 다듬음 (v2.2: 16개·불꽃 규모 소폭 상향)
    this._burst(16, true, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.8 + 0.15;
      const sp = rand(1.5, 6.5) * R;
      return {
        x: pos.x + v.x * 0.25, y: Math.max(0.25, pos.y + 0.25 + v.y * 0.2), z: pos.z + v.z * 0.25,
        vx: v.x * sp, vy: v.y * sp * 0.85 + 1.2, vz: v.z * sp,
        life: rand(0.28, 0.58), max: 0.58, t: 0,
        s0: rand(0.3, 0.56) * R, s1: rand(0.78, 1.15) * R,
        c0: [1.9, 0.78, 0.2], c1: [0.5, 0.08, 0.012], a0: 0.95, a1: 0,
        drag: 3.2, grav: 0.9,
      };
    });
    // white-hot flash puff (small so bloom does not white-out the screen)
    this._burst(3, true, () => {
      randDir(v); v.y = Math.abs(v.y);
      return {
        x: pos.x, y: Math.max(0.3, pos.y + 0.3), z: pos.z,
        vx: v.x * 1.2, vy: v.y * 1.5 + 0.8, vz: v.z * 1.2,
        life: 0.14, max: 0.14, t: 0,
        s0: 0.3 * R, s1: 0.62 * R,
        c0: [2.1, 1.4, 0.75], c1: [1.0, 0.32, 0.06], a0: 1, a1: 0,
        drag: 2.2, grav: 0.5,
      };
    });
    // rolling smoke — 개수·크기·알파를 크게 줄이고 어두운 그을음 톤으로 (뿌연 베이지 원 제거)
    this._burst(10, false, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.75 + 0.12;
      const sp = rand(0.7, 2.6) * R;
      return {
        x: pos.x + v.x * 0.4, y: Math.max(0.3, pos.y + 0.3 + v.y * 0.5), z: pos.z + v.z * 0.4,
        vx: v.x * sp, vy: v.y * sp * 0.6 + 0.7, vz: v.z * sp,
        life: rand(0.75, 1.55), max: 1.55, t: 0,
        s0: rand(0.4, 0.62) * R, s1: rand(1.05, 1.6) * R,
        c0: [0.028, 0.026, 0.025], c1: [0.09, 0.085, 0.082], a0: 0.4, a1: 0,
        drag: 1.8, grav: 0.75,
      };
    });
    // sparks / embers
    this._burst(50, true, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.9 + 0.08;
      const sp = rand(5, 19) * Math.sqrt(R);
      return {
        x: pos.x + v.x * 0.2, y: Math.max(0.15, pos.y + 0.25), z: pos.z + v.z * 0.2,
        vx: v.x * sp, vy: v.y * sp + 1.5, vz: v.z * sp,
        life: rand(0.4, 1.15), max: 1.15, t: 0,
        s0: rand(0.065, 0.135) * Math.sqrt(R), s1: 0.018,
        c0: [3.4, 1.7, 0.5], c1: [1.1, 0.22, 0.03], a0: 1, a1: 0,
        drag: 0.55, grav: -12.5,
      };
    });
    // ground dust ring — 낮은 알파의 어두운 먼지
    const dustN = Math.round(10 * (0.5 + 0.5 * this.scale));
    for (let i = 0; i < dustN; i++) {
      const a = (i / dustN) * Math.PI * 2 + rand(-0.2, 0.2);
      const sp = rand(2.0, 4.0) * R;
      this._push(false, {
        x: pos.x + Math.cos(a) * 0.4, y: 0.12, z: pos.z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * sp, vy: rand(0.3, 0.7), vz: Math.sin(a) * sp,
        life: rand(0.5, 1.0), max: 1.0, t: 0,
        s0: 0.3 * R, s1: 0.8 * R,
        c0: [0.16, 0.15, 0.145], c1: [0.09, 0.085, 0.08], a0: 0.17, a1: 0,
        drag: 2.4, grav: 0.15,
      });
    }
    // shockwave rings — 얇은 고리, 짧은 수명
    this.shockwave(pos, radius * 1.35, 0xffb066);
    this.addFlashLight(new THREE.Vector3(pos.x, Math.max(0.6, pos.y + 0.7), pos.z), 0xff8b3a, 85 * R, radius * 3.9, 0.26);
  }

  shockwave(pos, maxR, color = 0xffc27a) {
    // v2.1(E-1): 고정 링 풀에서 빈 링을 재사용 (생성/해제 없음)
    let ring = this.ringPool.find((r) => !r.active);
    if (!ring) { ring = this.ringPool.reduce((a, b) => (a.t > b.t ? a : b), this.ringPool[0]); }
    ring.active = true; ring.t = 0; ring.r0 = 0.35; ring.r1 = maxR; ring.op = 0.26;
    ring.mat.color.setHex(color); ring.mat.opacity = 0.26;
    ring.mesh.position.set(pos.x, Math.max(0.06, pos.y + 0.06), pos.z);
    ring.mesh.scale.setScalar(0.35);
    ring.mesh.visible = true;
  }

  // 공유 flash 광원 재사용: 여러 폭발이 겹치면 가장 센 값만 유지
  addFlashLight(pos, color, intensity, distance, dur) {
    const l = this.flashLight;
    const active = this.flashT < this.flashDur;
    l.position.copy(pos);
    l.color.setHex(color);
    // v2.1(E-1): 초기값 30과 Math.max로 거리가 늘 항상 30이던 무의미 코드 수정
    l.distance = active ? Math.max(l.distance, distance) : distance;
    if (intensity >= this.flashI0 * Math.max(0, 1 - this.flashT / this.flashDur) || !active) {
      this.flashI0 = intensity; this.flashT = 0; this.flashDur = dur;
      l.distance = distance;
    }
    l.intensity = Math.max(l.intensity, intensity);
  }

  // v2.1: 재질별 피격 이펙트 (기존: 파편·벽 모두 금속 스파크 하드코딩)
  impactByMat(point, normal, mat = 'concrete') {
    const n = normal || new THREE.Vector3(0, 1, 0);
    if (mat === 'metal') {
      this.sparks(point, n, 12, 7, [3.2, 2.3, 0.9], [1.4, 0.5, 0.08], 0.06);
      this.dust(point, 0.2, 2, [0.2, 0.2, 0.22], 0.16, 0.4, 0.4);
    } else if (mat === 'wood' || mat === 'canvas' || mat === 'fabric' || mat === 'plastic') {
      this.sparks(point, n, 6, 4.2, [1.5, 1.0, 0.5], [0.45, 0.26, 0.1], 0.055);
      this.dust(point, 0.24, 5, mat === 'fabric' ? [0.16, 0.14, 0.12] : [0.19, 0.13, 0.075], 0.22, 0.4, 0.55);
    } else if (mat === 'glass') {
      this.sparks(point, n, 12, 5.2, [1.8, 2.6, 3.2], [0.5, 0.9, 1.2], 0.045);
      this.dust(point, 0.2, 2, [0.16, 0.2, 0.24], 0.16, 0.4, 0.45);
    } else if (mat === 'ceramic') {
      this.sparks(point, n, 8, 4.6, [2.6, 1.7, 1.1], [0.9, 0.4, 0.15], 0.05);
      this.dust(point, 0.22, 3, [0.22, 0.19, 0.16], 0.18, 0.4, 0.5);
    } else { // concrete / brick / cement / stone
      this.sparks(point, n, 6, 4.4, [2.2, 1.5, 0.9], [0.8, 0.45, 0.2], 0.05);
      this.dust(point, 0.3, 5, [0.3, 0.28, 0.25], 0.26, 0.4, 0.65);
    }
  }

  _makeDecalPool(kind, cap, tex) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: kind === 'scorch' ? -3 : -4, polygonOffsetUnits: kind === 'scorch' ? -3 : -4,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, cap);
    mesh.frustumCulled = false;
    mesh.renderOrder = kind === 'scorch' ? 16 : 17;
    for (let i = 0; i < cap; i++) {
      mesh.setMatrixAt(i, _zeroDecal);
      mesh.setColorAt(i, this._tint.setHex(0xffffff));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    return { kind, cap, mesh, mat, slots: new Array(cap).fill(null), next: 0, count: 0 };
  }

  // ---- v2.2: 부착형 데칼 내부 유틸 ----
  _ownerAlive(okind, ref) {
    if (!ref || okind === 'world') return true;
    if (okind === 'object') return !ref.destroyed && !!ref.root;
    if (okind === 'prop') return !ref.destroyed;
    if (okind === 'light') return !ref.destroyed;
    if (okind === 'debris') return !ref.destroyed && !ref.dead && !!ref.body;
    return true;
  }

  // 소유자의 현재 월드 행렬을 out에 쓴다. 이동하는 소유자(object·debris)만 true, 정적 소유자는 false.
  _ownerMatrix(okind, ref, out) {
    if (okind === 'object' && ref.root) { ref.root.updateWorldMatrix(true, false); out.copy(ref.root.matrixWorld); return true; }
    if (okind === 'debris' && ref.mesh) { ref.mesh.updateWorldMatrix(true, false); out.copy(ref.mesh.matrixWorld); return true; }
    return false;
  }

  _clearDecalSlot(pool, i) {
    if (!pool.slots[i]) return;
    pool.slots[i] = null;
    pool.count = Math.max(0, pool.count - 1);
    pool.mesh.setMatrixAt(i, _zeroDecal);
    this._decalDirty = true;
  }

  // kind: bullet | dent | scorch / owner: { kind:'object'|'prop'|'light'|'debris', ref } 또는 null(정적 월드)
  _addDecal(kind, point, normal, size, tintHex, owner, offset = 0.014) {
    const pool = this.decalPools[kind];
    if (!pool || !point) return false;
    const okind = owner && owner.kind ? owner.kind : 'world';
    const ref = owner ? owner.ref : null;
    if (!this._ownerAlive(okind, ref)) return false;
    const n = normal ? _tmpN.copy(normal).normalize() : _tmpN.set(0, 1, 0);
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    _vDecalP.copy(point).addScaledVector(n, offset);
    _qDecal.setFromUnitVectors(_Z_AXIS, n);
    _qDecalSpin.setFromAxisAngle(_Z_AXIS, Math.random() * Math.PI * 2);
    _qDecal.multiply(_qDecalSpin);
    _vDecalS.set(size, size, 1);
    _mDecalWorld.compose(_vDecalP, _qDecal, _vDecalS);
    let local = null, world = null;
    if (okind !== 'world' && this._ownerMatrix(okind, ref, _mDecalOwner)) {
      _mDecalOwner.invert();
      local = _mDecalWorld.clone().premultiply(_mDecalOwner); // 소유자 로컬 공간
    } else {
      world = _mDecalWorld.clone(); // 정적(월드·소품·조명) — 월드 행렬 고정
    }
    // 링 버퍼 슬롯 채우기
    const idx = pool.next; pool.next = (pool.next + 1) % pool.cap;
    const prev = pool.slots[idx];
    if (!prev) pool.count++;
    pool.slots[idx] = { okind, ref, local, world };
    pool.mesh.setMatrixAt(idx, _mDecalWorld);
    pool.mesh.setColorAt(idx, this._tint.setHex(tintHex));
    pool.mesh.instanceMatrix.needsUpdate = true;
    if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
    return true;
  }

  /** 주어진 소유자에게 붙은 데칼을 즉시 모두 제거 (소유자 파괴·제거 시 호출) */
  removeDecalsFor(ref) {
    if (!ref) return 0;
    let n = 0;
    for (const kind of DECAL_KINDS) {
      const pool = this.decalPools[kind];
      for (let i = 0; i < pool.cap; i++) {
        const e = pool.slots[i];
        if (e && e.ref === ref) { this._clearDecalSlot(pool, i); n++; }
      }
    }
    return n;
  }

  _updateDecals() {
    let anyMoving = false;
    for (const kind of DECAL_KINDS) {
      const pool = this.decalPools[kind];
      let changed = this._decalDirty;
      for (let i = 0; i < pool.cap; i++) {
        const e = pool.slots[i];
        if (!e) continue;
        if (!this._ownerAlive(e.okind, e.ref)) { // 소유자가 사라지면 즉시 제거
          pool.slots[i] = null;
          pool.count = Math.max(0, pool.count - 1);
          pool.mesh.setMatrixAt(i, _zeroDecal);
          changed = true;
          continue;
        }
        if (e.local && this._ownerMatrix(e.okind, e.ref, _mDecalOwner)) {
          _mDecalWorld.multiplyMatrices(_mDecalOwner, e.local);
          pool.mesh.setMatrixAt(i, _mDecalWorld);
          changed = true; anyMoving = true;
        }
      }
      if (changed) pool.mesh.instanceMatrix.needsUpdate = true;
    }
    this._decalDirty = false;
    return anyMoving;
  }

  get decalCount() { return this.decalPools ? this.decalPools.bullet.count : 0; }
  get dentCount() { return this.decalPools ? this.decalPools.dent.count : 0; }
  get scorchCount() { return this.decalPools ? this.decalPools.scorch.count : 0; }

  decalStats() {
    const out = { bullet: 0, dent: 0, scorch: 0, attached: 0, world: 0, total: 0 };
    if (!this.decalPools) return out;
    for (const kind of DECAL_KINDS) {
      const pool = this.decalPools[kind];
      out[kind] = pool.count; out.total += pool.count;
      for (const e of pool.slots) if (e) { if (e.okind === 'world') out.world++; else out.attached++; }
    }
    return out;
  }

  decalList() {
    const list = [];
    if (!this.decalPools) return list;
    for (const kind of DECAL_KINDS) {
      const pool = this.decalPools[kind];
      for (let i = 0; i < pool.cap; i++) {
        const e = pool.slots[i];
        if (e) list.push({ kind, ownerKind: e.okind, alive: this._ownerAlive(e.okind, e.ref), ref: e.ref ? (e.ref.label || e.ref.type || e.ref.kind || 'ref') : null, x: e.local ? e.local.elements[12] : (e.world ? e.world.elements[12] : 0) });
      }
    }
    return list;
  }

  /** v2.2: 총알 구멍 데칼 — 샷건·SMG 전용 (작은 검은 펑크 + 파인 테두리) */
  addHole(point, normal, mat = 'concrete', scaleMul = 1, owner = null) {
    const base = mat === 'glass' ? 0.24 : mat === 'metal' ? 0.13 : mat === 'wood' || mat === 'canvas' ? 0.16 : 0.17;
    return this._addDecal('bullet', point, normal, base * scaleMul, HOLE_TINT[mat] ?? 0xd9d5cd, owner, 0.014);
  }

  /** v2.2: 둔기(오함마) 타격 자국 — 총알 구멍 없이 압흔 + 방사형 균열 */
  addDent(point, normal, mat = 'concrete', scaleMul = 1, owner = null) {
    const base = mat === 'glass' ? 0.36 : mat === 'metal' ? 0.32 : mat === 'wood' || mat === 'canvas' ? 0.36 : 0.34;
    return this._addDecal('dent', point, normal, base * scaleMul, DENT_TINT[mat] ?? 0xd6d0c4, owner, 0.012);
  }

  /** v2.1: 폭발 그을음(스코치 마크) 데칼 추가 */
  addScorch(point, normal, size = 1.6, owner = null) {
    return this._addDecal('scorch', point, normal, size, 0xffffff, owner, 0.02);
  }

  muzzleSmoke(pos, dir) {
    const v = this._tmp;
    this._burst(2, false, () => {
      randDir(v); v.multiplyScalar(0.3).add(dir);
      return {
        x: pos.x, y: pos.y, z: pos.z,
        vx: v.x * 1.2 + dir.x * 1.4, vy: 0.3 + v.y, vz: v.z * 1.2 + dir.z * 1.4,
        life: rand(0.35, 0.7), max: 0.7, t: 0,
        s0: 0.07, s1: 0.3, c0: [0.3, 0.29, 0.27], c1: [0.22, 0.22, 0.22], a0: 0.22, a1: 0,
        drag: 3.2, grav: 0.6,
      };
    });
  }

  // v2.2: 머즐 플래시 버스트 — 총구에서 짧고 밝게 튀는 불꽃 파편 (발사 손맛 강화)
  muzzleBurst(pos, dir, scale = 1) {
    const v = this._tmp;
    this._burst(Math.round(8 * scale) + 3, true, () => {
      v.copy(dir).multiplyScalar(1.6);
      v.x += rand(-0.55, 0.55); v.y += rand(-0.55, 0.55); v.z += rand(-0.55, 0.55);
      v.normalize();
      const sp = rand(3.5, 12) * scale;
      return {
        x: pos.x, y: pos.y, z: pos.z,
        vx: v.x * sp, vy: v.y * sp, vz: v.z * sp,
        life: rand(0.05, 0.15), max: 0.15, t: 0,
        s0: 0.085 * scale * rand(0.7, 1.4), s1: 0.01,
        c0: [3.6, 2.2, 0.8], c1: [1.2, 0.3, 0.05], a0: 1, a1: 0,
        drag: 3.4, grav: -2,
      };
    });
  }

  impact(point, normal, mat = false) {
    // 호환: 세 번째 인자가 true/false/문자열 모두 처리
    if (mat === true) mat = 'metal';
    if (!mat) {
      const n = normal || new THREE.Vector3(0, 1, 0);
      this.sparks(point, n, 6, 4.5);
      this.dust(point, 0.22, 3, [0.28, 0.26, 0.24], 0.2, 0.4, 0.5);
      return;
    }
    this.impactByMat(point, normal, mat);
  }

  breakBurst(pos, matType, radius = 0.4) {
    const r = Math.max(0.3, radius);
    if (matType === 'glass') {
      this.sparks(pos, null, 18, 5.5 * r + 2, [1.8, 2.6, 3.2], [0.5, 0.9, 1.2], 0.045);
      this.dust(pos, r * 0.9, 3, [0.14, 0.18, 0.22], 0.18, 0.5, 0.5);
    } else if (matType === 'ceramic') {
      this.sparks(pos, null, 14, 4.5 * r + 2, [2.6, 1.7, 1.1], [0.9, 0.4, 0.15], 0.05);
      this.dust(pos, r * 1.0, 5, [0.1, 0.085, 0.075], 0.2, 0.6, 0.65);
    } else if (matType === 'wood') {
      this.sparks(pos, null, 10, 4.2 * r + 1.5, [2.0, 1.4, 0.7], [0.8, 0.45, 0.18], 0.055);
      this.dust(pos, r * 1.1, 6, [0.09, 0.065, 0.04], 0.22, 0.5, 0.75);
    } else if (matType === 'brick') {
      this.sparks(pos, null, 8, 3.5 * r + 1.5, [2.0, 0.9, 0.5], [0.7, 0.3, 0.15], 0.05);
      this.dust(pos, r * 1.3, 8, [0.075, 0.06, 0.055], 0.24, 0.5, 0.95);
    } else { // metal
      this.sparks(pos, null, 22, 7.5 * r + 2, [3.4, 2.3, 0.8], [1.4, 0.4, 0.05], 0.05);
      this.dust(pos, r * 0.9, 3, [0.05, 0.05, 0.055], 0.22, 0.5, 0.6);
    }
  }

  spawnTracer(from, to) {
    const tr = this.tracers[this.tracerIdx++ % this.tracers.length];
    tr.mesh.position.copy(from);
    tr.mesh.lookAt(to);
    const len = from.distanceTo(to);
    tr.mesh.scale.set(1, 1, Math.max(0.1, len));
    tr.life = tr.max; tr.mesh.visible = true;
  }

  update(dt) {
    // particles additive
    this._updateParticles(this.pAdd, this.sysAdd, dt);
    this._updateParticles(this.pAlpha, this.sysAlpha, dt);
    // v2.2: 부착형 데칼 — 대상 이동 추적 + 소유자 소멸 시 즉시 제거
    this._updateDecals();

    // shared flash light decay
    if (this.flashT < this.flashDur) {
      this.flashT += dt;
      const k = Math.max(0, 1 - this.flashT / this.flashDur);
      this.flashLight.intensity = this.flashI0 * k * k;
    } else if (this.flashLight.intensity !== 0) this.flashLight.intensity = 0;
    // rings (v2.1: 고정 풀)
    for (const r of this.ringPool) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const e = 1 - Math.pow(1 - k, 3);
      const s = r.r0 + (r.r1 - r.r0) * e;
      r.mesh.scale.setScalar(s);
      r.mat.opacity = (r.op ?? 0.8) * (1 - k) * (1 - k);
    }
    // tracers
    for (const tr of this.tracers) {
      if (tr.life > 0) {
        tr.life -= dt;
        tr.mesh.material.opacity = Math.max(0, tr.life / tr.max) * 0.9;
        if (tr.life <= 0) tr.mesh.visible = false;
      }
    }
  }

  _updateParticles(arr, sys, dt) {
    let n = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); continue; }
      p.t = 1 - p.life / p.max;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02 && p.grav < 0) { p.y = 0.02; p.vy = -p.vy * 0.3; p.vx *= 0.6; p.vz *= 0.6; }
    }
    const pos = sys.geo.attributes.position.array;
    const col = sys.geo.attributes.aColor.array;
    const siz = sys.geo.attributes.aSize.array;
    const alp = sys.geo.attributes.aAlpha.array;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      const t = Math.min(1, Math.max(0, p.t));
      pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
      col[n * 3] = p.c0[0] + (p.c1[0] - p.c0[0]) * t;
      col[n * 3 + 1] = p.c0[1] + (p.c1[1] - p.c0[1]) * t;
      col[n * 3 + 2] = p.c0[2] + (p.c1[2] - p.c0[2]) * t;
      siz[n] = p.s0 + (p.s1 - p.s0) * t;
      alp[n] = p.a0 + (p.a1 - p.a0) * t * (p.a0 < 0.9 ? Math.min(1, t * 3.5) : 1);
      n++;
    }
    sys.geo.setDrawRange(0, n);
    sys.geo.attributes.position.needsUpdate = true;
    sys.geo.attributes.aColor.needsUpdate = true;
    sys.geo.attributes.aSize.needsUpdate = true;
    sys.geo.attributes.aAlpha.needsUpdate = true;
  }

  reset() {
    this.pAdd.length = 0; this.pAlpha.length = 0;
    if (this.flashLight) { this.flashLight.intensity = 0; this.flashI0 = 0; this.flashT = this.flashDur; this.flashLight.distance = 30; }
    for (const r of this.ringPool) { r.active = false; r.mesh.visible = false; }
    for (const tr of this.tracers) { tr.life = 0; tr.mesh.visible = false; }
    this.sysAdd.geo.setDrawRange(0, 0);
    this.sysAlpha.geo.setDrawRange(0, 0);
    // v2.2: 데칼 초기화 — 3풀(bullet/dent/scorch) 전부 제거, 스테이지 리셋·전환 시 100% 소거
    for (const kind of DECAL_KINDS) {
      const pool = this.decalPools[kind];
      pool.slots.fill(null); pool.next = 0; pool.count = 0;
      for (let i = 0; i < pool.cap; i++) pool.mesh.setMatrixAt(i, _zeroDecal);
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
    this._decalDirty = true;
  }
}
