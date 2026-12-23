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
      return {
        x: pos.x + v.x * radius * 0.4, y: pos.y + Math.max(0, v.y) * radius * 0.35, z: pos.z + v.z * radius * 0.4,
        vx: v.x * radius * 1.3, vy: v.y * rise + 0.35, vz: v.z * radius * 1.3,
        life: rand(0.6, 1.25) * life, max: life * 1.25, t: 0,
        s0: radius * rand(0.7, 1.1), s1: radius * rand(1.8, 2.6),
        c0: color, c1: [color[0] * 0.8, color[1] * 0.8, color[2] * 0.8], a0: alpha, a1: 0,
        drag: 1.6, grav: 0.25,
      };
    });
  }

  explosion(pos, radius) {
    const R = radius / 4.5;
    const v = this._tmp;
    // fireball core — 불꽃이 또렷하게 보이도록 크기·수명을 다듬음
    this._burst(14, true, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.8 + 0.15;
      const sp = rand(1.5, 6.5) * R;
      return {
        x: pos.x + v.x * 0.25, y: Math.max(0.25, pos.y + 0.25 + v.y * 0.2), z: pos.z + v.z * 0.25,
        vx: v.x * sp, vy: v.y * sp * 0.85 + 1.2, vz: v.z * sp,
        life: rand(0.28, 0.58), max: 0.58, t: 0,
        s0: rand(0.28, 0.52) * R, s1: rand(0.7, 1.05) * R,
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
    this._burst(8, false, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.75 + 0.12;
      const sp = rand(0.7, 2.6) * R;
      return {
        x: pos.x + v.x * 0.4, y: Math.max(0.3, pos.y + 0.3 + v.y * 0.5), z: pos.z + v.z * 0.4,
        vx: v.x * sp, vy: v.y * sp * 0.6 + 0.7, vz: v.z * sp,
        life: rand(0.75, 1.55), max: 1.55, t: 0,
        s0: rand(0.35, 0.55) * R, s1: rand(0.95, 1.45) * R,
        c0: [0.028, 0.026, 0.025], c1: [0.09, 0.085, 0.082], a0: 0.32, a1: 0,
        drag: 1.8, grav: 0.75,
      };
    });
    // sparks / embers
    this._burst(40, true, () => {
      randDir(v); v.y = Math.abs(v.y) * 0.9 + 0.08;
      const sp = rand(5, 19) * Math.sqrt(R);
      return {
        x: pos.x + v.x * 0.2, y: Math.max(0.15, pos.y + 0.25), z: pos.z + v.z * 0.2,
        vx: v.x * sp, vy: v.y * sp + 1.5, vz: v.z * sp,
        life: rand(0.4, 1.15), max: 1.15, t: 0,
        s0: rand(0.05, 0.11) * Math.sqrt(R), s1: 0.015,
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
    const geo = new THREE.RingGeometry(0.965, 1.0, 64);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, Math.max(0.06, pos.y + 0.06), pos.z);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.rings.push({ mesh, t: 0, dur: 0.32, r0: 0.35, r1: maxR, op: 0.26 });
  }

  // 공유 flash 광원 재사용: 여러 폭발이 겹치면 가장 센 값만 유지
  addFlashLight(pos, color, intensity, distance, dur) {
    const l = this.flashLight;
    l.position.copy(pos);
    l.color.setHex(color);
    l.distance = Math.max(l.distance, distance);
    if (intensity >= this.flashI0 * Math.max(0, 1 - this.flashT / this.flashDur) || this.flashT >= this.flashDur) {
      this.flashI0 = intensity; this.flashT = 0; this.flashDur = dur;
    }
    l.intensity = Math.max(l.intensity, intensity);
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

  impact(point, normal, metal = false) {
    const n = normal || new THREE.Vector3(0, 1, 0);
    this.sparks(point, n, metal ? 12 : 6, metal ? 7 : 4.5);
    this.dust(point, 0.22, 3, [0.28, 0.26, 0.24], 0.2, 0.4, 0.5);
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

    // shared flash light decay
    if (this.flashT < this.flashDur) {
      this.flashT += dt;
      const k = Math.max(0, 1 - this.flashT / this.flashDur);
      this.flashLight.intensity = this.flashI0 * k * k;
    } else if (this.flashLight.intensity !== 0) this.flashLight.intensity = 0;
    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { this.scene.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - k, 3);
      const s = r.r0 + (r.r1 - r.r0) * e;
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = (r.op ?? 0.8) * (1 - k) * (1 - k);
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
    if (this.flashLight) { this.flashLight.intensity = 0; this.flashI0 = 0; this.flashT = this.flashDur; }
    for (const r of this.rings) { this.scene.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); }
    this.rings.length = 0;
    for (const tr of this.tracers) { tr.life = 0; tr.mesh.visible = false; }
    this.sysAdd.geo.setDrawRange(0, 0);
    this.sysAlpha.geo.setDrawRange(0, 0);
  }
}
