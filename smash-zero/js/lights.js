// ============================================================
// SMASH ZERO v2 — 파괴 가능한 조명 시스템
// ★ 고정 광원 풀(3구역 PointLight + Spot + Key + Hemi)의 세기만 조절한다.
//   게임 중 광원 add/remove/visible 토글 절대 없음.
// 천장등·가로등·네온 간판 = emissive 메시 + glow 포인트.
// 파괴 시: 스파크 + 유리 파편 낙하 + 0.3~1초 깜빡임 → emissive 0 + 구역 광원 0 페이드
// ============================================================
import * as THREE from 'three';
import { quatFromYaw, CG } from './physics.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const FIXTURE_HP = { tube: 8, panel: 8, spot: 10, street: 14, neon: 10, flood: 10 };
const FIXTURE_POINTS = { tube: 180, panel: 180, spot: 200, street: 260, neon: 300, flood: 200 };
const FIXTURE_LABEL = { tube: '천장 형광등', panel: '천장 LED등', spot: '스포트라이트', street: '가로등', neon: '네온 간판', flood: '투광등' };

const GLOW_VERT = /* glsl */`
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uPxScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * (uPxScale / max(0.05, -mv.z)), 2.0, 420.0);
  }
`;
const GLOW_FRAG = /* glsl */`
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = texture2D(uTex, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

export class LightSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.fixtures = [];
    this.total = 0;
    this.destroyed = 0;
    this.zoneTotal = [0, 0, 0];
    this.zoneRemain = [0, 0, 0];
    this.zoneFlicker = [0, 0, 0];
    this.glowPoints = null;
    this.glowGeo = null;
    this.glowMat = null;
    this.glowArr = null;
    this.body = null;
    this.handles = [];
    this.stageResources = null;
    this._t = 0;
    this._tmp = new THREE.Vector3();
  }

  // ---------- stage build / dispose ----------
  build(stageLights, stageResources, opts = {}) {
    const ctx = this.ctx, R = ctx.RAPIER, world = ctx.world;
    this.dispose();
    this.stageResources = stageResources;
    this.fixtures = [];
    this.total = 0; this.destroyed = 0;
    this.zoneTotal = [0, 0, 0]; this.zoneRemain = [0, 0, 0]; this.zoneFlicker = [0, 0, 0];
    this.body = world.createRigidBody(R.RigidBodyDesc.fixed());
    this.handles = [];

    const matKey = 'lightMat';
    for (let i = 0; i < (stageLights || []).length; i++) {
      const def = stageLights[i];
      const kind = def.kind || 'tube';
      const color = def.color ?? 0xffe8c8;
      let geo, mat, mesh;
      let base = def.base ?? 3.2;
      if (kind === 'neon') {
        const tex = stageResources.texLib.neon(def.text || 'OPEN', def.cssColor || '#ff4fa3');
        geo = new THREE.PlaneGeometry(def.w || 2.2, def.h || 0.7);
        mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, toneMapped: false, side: THREE.DoubleSide });
        mesh = new THREE.Mesh(geo, mat);
        base = 1.0;
      } else {
        if (kind === 'tube') geo = new THREE.BoxGeometry(2.1, 0.035, 0.34);
        else if (kind === 'panel') geo = new THREE.BoxGeometry(1.25, 0.03, 0.62);
        else if (kind === 'spot') geo = new THREE.CylinderGeometry(0.075, 0.105, 0.2, 12);
        else if (kind === 'street') geo = new THREE.BoxGeometry(0.56, 0.14, 0.28);
        else geo = new THREE.BoxGeometry(0.34, 0.22, 0.14); // flood
        mat = new THREE.MeshStandardMaterial({
          color: 0x16181c, emissive: color, emissiveIntensity: base, roughness: 0.42, metalness: 0.15,
        });
        mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = false; mesh.receiveShadow = false;
      }
      mesh.position.set(def.pos[0], def.pos[1], def.pos[2]);
      mesh.rotation.y = def.rotY || 0;
      if (kind === 'spot') mesh.rotation.x = Math.PI; // 전구면이 아래를 향하도록
      mesh.name = 'light_' + i;
      mesh.userData.noMerge = true;
      ctx.scene.add(mesh);

      // collider (fixed, kind 'light')
      let hx, hy, hz;
      if (kind === 'tube') { hx = 1.05; hy = 0.12; hz = 0.24; }
      else if (kind === 'panel') { hx = 0.64; hy = 0.09; hz = 0.34; }
      else if (kind === 'spot') { hx = 0.16; hy = 0.18; hz = 0.16; }
      else if (kind === 'street') { hx = 0.36; hy = 0.2; hz = 0.3; }
      else if (kind === 'neon') { hx = (def.w || 2.2) / 2; hy = (def.h || 0.7) / 2; hz = 0.1; }
      else { hx = 0.26; hy = 0.18; hz = 0.14; }
      const rot = def.rotY || 0;
      const cd = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(def.pos[0], def.pos[1], def.pos[2]);
      if (rot) cd.setRotation(quatFromYaw(rot));
      cd.setCollisionGroups(CG.WORLD); // 벽·바닥과 같은 정적 그룹 (탄·로켓만 충돌, 플레이어는 수동 충돌)
      const col = world.createCollider(cd, this.body);
      ctx.colliderMap.set(col.handle, { kind: 'light', ref: null });
      this.handles.push(col.handle);

      const glowColor = kind === 'neon' ? new THREE.Color(def.cssColor || '#ff4fa3') : new THREE.Color(color);
      const fx = {
        index: i, kind, label: FIXTURE_LABEL[kind], zone: clamp(def.zone ?? 0, 0, 2),
        pos: new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2]),
        mesh, mat, geo, baseEmissive: base,
        emissiveColor: color,
        glowColor, glowSize: def.glowSize ?? (kind === 'street' ? 2.4 : kind === 'neon' ? (def.w || 2.2) * 1.35 : kind === 'tube' ? 2.0 : kind === 'panel' ? 1.5 : kind === 'spot' ? 1.0 : 1.1),
        hp: def.hp ?? FIXTURE_HP[kind], maxHp: def.hp ?? FIXTURE_HP[kind],
        points: def.points ?? FIXTURE_POINTS[kind],
        destroyed: false, off: false, flicker: 0, flickerT: 0,
        em: base, glow: 1, colliderHandle: col.handle,
        radius: Math.max(hx, hy, hz) + 0.15,
        wobble: 0,
      };
      ctx.colliderMap.get(col.handle).ref = fx;
      this.fixtures.push(fx);
      this.total++;
      this.zoneTotal[fx.zone]++;
      this.zoneRemain[fx.zone]++;
    }

    // glow sprite Points (1 draw call, 모든 fixture 광휘)
    const cap = Math.max(8, this.fixtures.length + 4);
    this.glowGeo = new THREE.BufferGeometry();
    this.glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    this.glowGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    this.glowGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(cap), 1));
    this.glowGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(cap), 1));
    this.glowGeo.setDrawRange(0, 0);
    const gtex = stageResources.texLib.glowSprite();
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: gtex }, uPxScale: { value: 600 } },
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    });
    this.glowPoints = new THREE.Points(this.glowGeo, this.glowMat);
    this.glowPoints.frustumCulled = false;
    this.glowPoints.renderOrder = 18;
    this.glowArr = { cap, n: 0 };
    ctx.scene.add(this.glowPoints);
    stageResources.geometries.add(this.glowGeo);
    stageResources.materials.add(this.glowMat);

    this.ctx.lightState = this;
    this.refresh();
    this._updateGlow();
    if (this.ctx.resizeLightGlow) this.ctx.resizeLightGlow();
  }

  dispose() {
    const ctx = this.ctx;
    if (this.glowPoints) { ctx.scene.remove(this.glowPoints); this.glowPoints = null; }
    for (const fx of this.fixtures) {
      ctx.scene.remove(fx.mesh);
      try { fx.geo.dispose(); } catch (e) { /* noop */ }
      try { fx.mat.dispose(); } catch (e) { /* noop */ }
    }
    if (this.body) {
      for (const h of this.handles) ctx.colliderMap.delete(h);
      try { ctx.world.removeRigidBody(this.body); } catch (e) { /* noop */ }
      this.body = null;
    }
    this.handles = [];
    this.fixtures = [];
    this.total = 0; this.destroyed = 0;
    this.zoneTotal = [0, 0, 0]; this.zoneRemain = [0, 0, 0];
  }

  setViewport(bufferH, fovDeg) {
    if (!this.glowMat) return;
    const k = bufferH / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.glowMat.uniforms.uPxScale.value = k;
  }

  // ---------- LightState: 고정 풀의 세기 배율 ----------
  overallFrac() {
    if (!this.total) return 1;
    return clamp((this.total - this.destroyed) / this.total, 0, 1);
  }
  zoneFactor(i) {
    const tot = this.zoneTotal[i];
    if (!tot) return 1;
    const rem = this.zoneRemain[i];
    const fl = this.zoneFlicker[i];
    return clamp((rem + fl * 0.45) / tot, 0, 1);
  }
  keyFactor() {
    const b = this.ctx.envBase, d = b.dim;
    if (b.keyIsSun) return 1;
    const f = this.overallFrac();
    return d.keyMul + (1 - d.keyMul) * f;
  }
  hemiFactor() {
    const b = this.ctx.envBase, d = b.dim;
    const f = this.overallFrac();
    const mul = b.keyIsSun ? (d.hemiMul ?? 0.55) : d.hemiMul;
    return mul + (1 - mul) * f;
  }
  spotFactor() {
    const b = this.ctx.envBase;
    if (!b.spot.intensity) return 1;
    return this.overallFrac();
  }
  envFactor() {
    const b = this.ctx.envBase, d = b.dim;
    const f = this.overallFrac();
    return d.envMul + (1 - d.envMul) * f;
  }
  exposureFactor() {
    const b = this.ctx.envBase, d = b.dim;
    const f = this.overallFrac();
    const mul = d.exposureMul ?? 0.8;
    return mul + (1 - mul) * f;
  }

  refresh() {
    const ctx = this.ctx, b = ctx.envBase;
    if (!b) return;
    if (ctx.keyLight) ctx.keyLight.intensity = b.key.intensity * this.keyFactor();
    if (ctx.hemiLight) ctx.hemiLight.intensity = b.hemi.intensity * this.hemiFactor();
    if (ctx.spotLight) ctx.spotLight.intensity = b.spot.intensity * this.spotFactor();
    // v2.2: 림/백 필 라이트 — 헤미와 같은 조명 배율을 따라간다 (조명을 끄면 함께 어두워짐)
    if (ctx.rimLight && b.rim) ctx.rimLight.intensity = b.rim.intensity * this.hemiFactor();
    if (ctx.pointLights) {
      for (let i = 0; i < 3; i++) {
        const zb = b.zone[i]; if (!zb) continue;
        let f = this.zoneFactor(i);
        // 깜빡이는 조명이 있는 구역은 광원도 잔광처럼 흔들린다
        if (this.zoneFlicker[i] > 0) f *= rnd(0.45, 1.15);
        ctx.pointLights[i].intensity = zb.intensity * f;
      }
    }
    if (ctx.scene) ctx.scene.environmentIntensity = b.envInt * this.envFactor();
    if (ctx.renderer) ctx.renderer.toneMappingExposure = b.exposure * this.exposureFactor();
  }

  // ---------- damage ----------
  hit(fx, dmg, point, dir, strength = 6) {
    if (!fx || fx.destroyed) return false;
    const ctx = this.ctx;
    fx.hp -= dmg;
    if (fx.hp <= 0) {
      this.destroyFixture(fx, point || fx.pos, dir);
      return true;
    }
    // non-lethal hit feedback
    ctx.fx.sparks(point || fx.pos, dir || new THREE.Vector3(0, -1, 0), 8, 5, [2.6, 2.2, 1.2], [1.0, 0.4, 0.1], 0.05);
    ctx.audio.play('clink', point || fx.pos, { gain: 0.55, rate: rnd(0.9, 1.2) });
    fx.wobble = 0.25;
    return false;
  }

  destroyFixture(fx, point, dir) {
    if (!fx || fx.destroyed) return;
    const ctx = this.ctx;
    fx.destroyed = true;
    // v2.2: 조명이 파괴되면 붙어 있던 데칼도 즉시 제거
    if (ctx.fx && ctx.fx.removeDecalsFor) ctx.fx.removeDecalsFor(fx);
    this.destroyed++;
    this.zoneRemain[fx.zone] = Math.max(0, this.zoneRemain[fx.zone] - 1);
    this.zoneFlicker[fx.zone]++;
    fx.flicker = rnd(0.32, 1.0);   // 0.3~1초 깜빡임
    fx.flickerT = 0;
    fx.off = false;
    const p = point ? point.clone() : fx.pos.clone();
    const d = dir ? dir.clone() : new THREE.Vector3(0, -1, 0);

    // VFX: 스파크 + 연기 + 유리 파편 낙하
    const neon = fx.kind === 'neon';
    ctx.fx.sparks(p, d, neon ? 26 : 22, neon ? 8.5 : 7.0, neon ? [3.4, 1.8, 3.0] : [3.4, 2.4, 1.1], [1.3, 0.35, 0.08], 0.06);
    ctx.fx.dust(p, 0.4, 4, [0.14, 0.13, 0.12], 0.22, 0.6, 0.7);
    if (ctx.destructibles && ctx.destructibles.spawnLightShards) {
      ctx.destructibles.spawnLightShards(p, fx, 5);
    }
    ctx.audio.play('glassBreak', p, { gain: 0.75, rate: rnd(0.95, 1.15), ref: 4 });
    ctx.audio.play('clink', p, { gain: 0.8, rate: rnd(0.8, 1.1) });
    ctx.audio.play('spark', p, { gain: 0.6 });

    if (ctx.onLightDestroy) ctx.onLightDestroy(fx);
    this.refresh();
  }

  /** 폭발 범위 내 조명 피해 */
  explodeHit(pos, radius, damage, chain = 1) {
    if (!this.fixtures.length) return;
    for (const fx of this.fixtures) {
      if (fx.destroyed) continue;
      const dist = this._tmp.copy(fx.pos).sub(pos).length();
      if (dist > radius + fx.radius) continue;
      const fall = Math.max(0.15, 1 - Math.max(0, dist - fx.radius * 0.4) / radius);
      const dmg = damage * Math.pow(fall, 1.05);
      if (dmg < 3) continue;
      const dir = fx.pos.clone().sub(pos).normalize();
      this.hit(fx, dmg, fx.pos, dir, 8);
    }
  }

  forceBreak(i) {
    const fx = this.fixtures[i];
    if (!fx) return false;
    if (fx.destroyed) return false;
    this.destroyFixture(fx, fx.pos, new THREE.Vector3(0, -1, 0));
    return true;
  }

  reset() {
    for (const fx of this.fixtures) {
      fx.destroyed = false; fx.off = false; fx.flicker = 0; fx.flickerT = 0;
      fx.hp = fx.maxHp; fx.em = fx.baseEmissive; fx.glow = 1; fx.wobble = 0;
      this._applyFixtureVisual(fx, 1);
    }
    this.destroyed = 0;
    this.zoneRemain = [...this.zoneTotal];
    this.zoneFlicker = [0, 0, 0];
    this.refresh();
    this._updateGlow();
  }

  _applyFixtureVisual(fx, k) {
    if (fx.kind === 'neon') {
      const v = clamp(k, 0, 1.4);
      fx.mat.color.setScalar(fx.off ? 0.05 : v);
    } else {
      fx.mat.emissiveIntensity = fx.off ? 0 : fx.baseEmissive * k;
    }
    fx.em = fx.off ? 0 : k;
  }

  update(dt) {
    this._t += dt;
    if (!this.fixtures.length) return;
    let anyFlicker = false;
    for (const fx of this.fixtures) {
      if (fx.destroyed && !fx.off) {
        anyFlicker = true;
        fx.flickerT += dt;
        if (fx.flickerT >= fx.flicker) {
          fx.off = true;
          fx.glow = 0;
          this._applyFixtureVisual(fx, 0);
          const z = fx.zone;
          this.zoneFlicker[z] = Math.max(0, this.zoneFlicker[z] - 1);
        } else {
          // 랜덤 깜빡임 (점점 잦아드는 잔광)
          const env = 1 - fx.flickerT / fx.flicker;
          const r = Math.random();
          const k = r < 0.42 ? rnd(0.35, 1.15) * (0.4 + 0.6 * env) : rnd(0.0, 0.12);
          const gk = r < 0.55 ? rnd(0.3, 1.0) * (0.4 + 0.6 * env) : 0.05;
          this._applyFixtureVisual(fx, k);
          fx.glow = gk;
        }
      } else if (!fx.destroyed) {
        fx.glow = 1;
      }
    }
    if (anyFlicker || this._wasFlicker) this.refresh();
    this._wasFlicker = anyFlicker;
    this._updateGlow();
  }

  _updateGlow() {
    if (!this.glowGeo || !this.glowArr) return;
    const pos = this.glowGeo.attributes.position.array;
    const col = this.glowGeo.attributes.aColor.array;
    const siz = this.glowGeo.attributes.aSize.array;
    const alp = this.glowGeo.attributes.aAlpha.array;
    let n = 0;
    for (const fx of this.fixtures) {
      if (fx.off || fx.glow <= 0.01) continue;
      pos[n * 3] = fx.pos.x; pos[n * 3 + 1] = fx.pos.y; pos[n * 3 + 2] = fx.pos.z;
      const gc = fx.glowColor;
      col[n * 3] = gc.r * 1.2; col[n * 3 + 1] = gc.g * 1.2; col[n * 3 + 2] = gc.b * 1.2;
      siz[n] = fx.glowSize;
      alp[n] = fx.glow * 0.55;
      n++;
    }
    this.glowGeo.setDrawRange(0, n);
    this.glowGeo.attributes.position.needsUpdate = true;
    this.glowGeo.attributes.aColor.needsUpdate = true;
    this.glowGeo.attributes.aSize.needsUpdate = true;
    this.glowGeo.attributes.aAlpha.needsUpdate = true;
  }

  stats() {
    const ctx = this.ctx;
    return {
      total: this.total, destroyed: this.destroyed, remaining: this.total - this.destroyed,
      fixtures: this.fixtures.map((fx, i) => ({
        i, kind: fx.kind, zone: fx.zone, destroyed: fx.destroyed, off: fx.off, hp: fx.hp,
        pos: [fx.pos.x, fx.pos.y, fx.pos.z], em: fx.mat.emissiveIntensity ?? fx.mat.color.r,
      })),
      zones: [0, 1, 2].map((i) => ({
        total: this.zoneTotal[i], remaining: this.zoneRemain[i], factor: this.zoneFactor(i),
        intensity: ctx.pointLights && ctx.pointLights[i] ? ctx.pointLights[i].intensity : 0,
      })),
      keyIntensity: ctx.keyLight ? ctx.keyLight.intensity : 0,
      hemiIntensity: ctx.hemiLight ? ctx.hemiLight.intensity : 0,
      spotIntensity: ctx.spotLight ? ctx.spotLight.intensity : 0,
      envIntensity: ctx.scene ? ctx.scene.environmentIntensity : 0,
      exposure: ctx.renderer ? ctx.renderer.toneMappingExposure : 0,
    };
  }
}
