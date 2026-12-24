// ============================================================
// 부수기 본능 3D v2.1 — 정적 소품(Prop) 시스템
// 기존: 병합 정적 메시는 물리 콜라이더가 없어 총알이 관통하거나(19종),
//       addBlock 콜라이더가 있어도 스파크만 튀고 소리·데칼·히트마커가 없었다(46그룹).
// 이제: 스테이지 빌더가 등록한 res.props 각각에 실제 콜라이더를 붙이고,
//       재질별 피격음·총알 구멍 데칼·히트마커·흔들림(visual), 일부는 파괴(파편 낙하)까지 반응한다.
// ============================================================
import * as THREE from 'three';
import { quatFromYaw, CG } from './physics.js';

const _e = new THREE.Euler();

export const PROP_SOUND = {
  metal: 'impactMetal', wood: 'impactWood', canvas: 'impactWood', fabric: 'impactPlastic',
  brick: 'impactConcrete', concrete: 'impactConcrete', cement: 'impactConcrete', stone: 'impactConcrete',
  glass: 'impactGlass', ceramic: 'impactCeramic', plastic: 'impactPlastic',
};
export const PROP_BREAK_SOUND = {
  metal: 'metalBreak', wood: 'woodBreak', canvas: 'woodBreak', fabric: 'woodBreak',
  brick: 'brickBreak', concrete: 'brickBreak', cement: 'brickBreak', stone: 'brickBreak',
  glass: 'glassBreak', ceramic: 'ceramicBreak', plastic: 'woodBreak',
};

export class PropSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.props = [];
    this.body = null;
    this.handles = [];
    this.stage = null;
    this.breakableTotal = 0;
  }

  /** 스테이지의 res.props 목록으로 콜라이더·상태를 (재)구성 */
  build(stage) {
    this.dispose();
    const ctx = this.ctx, R = ctx.RAPIER, world = ctx.world;
    this.stage = stage;
    this.props = [];
    this.breakableTotal = 0;
    if (!stage || !stage.props || !stage.props.length) return;
    const body = world.createRigidBody(R.RigidBodyDesc.fixed());
    this.body = body;
    let propPoints = 0;
    for (const def of stage.props) {
      const hp = def.hp ?? 0;
      const prop = {
        def, mat: def.mat || 'concrete',
        x: def.x, y: def.y, z: def.z, ry: def.ry || 0,
        hx: def.hx, hy: def.hy, hz: def.hz,
        hp, maxHp: hp, points: def.points ?? 0, breakable: hp > 0,
        destroyed: false, stage1: false, stage2: false,
        wobble: 0, wobbleAmp: 0, wobbleDir: null,
        visual: def.visual || null, breakMat: def.breakMat || null,
        debris: def.debris || null,
        label: def.label || '',
        center: new THREE.Vector3(def.x, def.y, def.z),
        obstacle: def._obstacle || null,
        handles: [],
      };
      if (prop.visual) {
        prop.baseRot = prop.visual.rotation.clone();
        prop.baseScale = prop.visual.scale.clone();
      }
      const cd = R.ColliderDesc.cuboid(def.hx, def.hy, def.hz)
        .setTranslation(def.x, def.y, def.z)
        .setFriction(0.82).setRestitution(0.1)
        .setCollisionGroups(CG.WORLD);
      if (prop.ry) cd.setRotation(quatFromYaw(prop.ry));
      const col = world.createCollider(cd, body);
      prop.handles.push(col.handle);
      prop.colliderObjs = [col];
      ctx.colliderMap.set(col.handle, { kind: 'prop', ref: prop });
      if (prop.breakable) { this.breakableTotal++; propPoints += prop.points; }
      this.props.push(prop);
    }
    this.handles = this.props.flatMap((p) => p.handles);
    if (ctx.destructibles) ctx.destructibles.totalPoints += propPoints;
  }

  dispose() {
    const ctx = this.ctx;
    for (const h of this.handles) { if (ctx.colliderMap) ctx.colliderMap.delete(h); }
    this.handles = [];
    if (this.body) { try { ctx.world.removeRigidBody(this.body); } catch (e) { /* noop */ } this.body = null; }
    for (const p of this.props) {
      if (p.visual) p.visual.visible = true;
      if (p.visual && p.baseRot) { p.visual.rotation.copy(p.baseRot); if (p.baseScale) p.visual.scale.copy(p.baseScale); }
    }
    this.props = [];
  }

  /** 스테이지 리셋/재시작: 파괴된 소품 복원 + 콜라이더 재생성 */
  reset() { this.build(this.stage); }

  hit(prop, dmg, point, dir, strength = 6, weaponId = '') {
    if (!prop || prop.destroyed) return false;
    const ctx = this.ctx;
    if (prop.visual) {
      prop.wobble = 0.26;
      prop.wobbleAmp = Math.min(0.1, 0.028 + Math.max(0, strength) * 0.005 + (weaponId === 'hammer' ? 0.04 : 0));
      prop.wobbleDir = dir ? dir.clone() : new THREE.Vector3(0, 0, 1);
    }
    const snd = PROP_SOUND[prop.mat] || 'impactConcrete';
    ctx.audio.play(snd, point, { gain: 0.56, rate: weaponId === 'hammer' ? 0.82 : 1.0 });
    if (!prop.breakable) {
      // 구조물(파괴 불가)은 반응만: 큰 피격은 살짝 흔들림 + 먼지
      if (strength >= 9) ctx.fx.dust(point, 0.3, 3, [0.3, 0.28, 0.25], 0.22, 0.4, 0.6);
      return false;
    }
    prop.hp -= dmg;
    if (prop.hp <= 0) {
      this._break(prop, point, dir, strength);
      return true;
    }
    // 피해 단계(균열) 시각·청각 피드백
    const f = prop.maxHp > 0 ? prop.hp / prop.maxHp : 1;
    if (f < 0.66 && !prop.stage1) {
      prop.stage1 = true;
      ctx.audio.play('crack', point, { gain: 0.5, rate: 1.05 });
      // v2.2: 균열 자국은 둔기 압흔·균열(dent) — 소품에 부착(파괴 시 제거)
      if (ctx.fx.addDent) ctx.fx.addDent(point, dir ? dir.clone().negate() : null, prop.mat, 1.7, { kind: 'prop', ref: prop });
    }
    if (f < 0.33 && !prop.stage2) {
      prop.stage2 = true;
      ctx.audio.play('crack', point, { gain: 0.62, rate: 0.86 });
      if (ctx.fx.addDent) ctx.fx.addDent(point, dir ? dir.clone().negate() : null, prop.mat, 2.3, { kind: 'prop', ref: prop });
    }
    if (prop.visual && prop.baseScale) {
      const k = 1 - (prop.stage1 ? 0.018 : 0) - (prop.stage2 ? 0.035 : 0);
      prop.visual.scale.copy(prop.baseScale).multiplyScalar(k);
    }
    return false;
  }

  _break(prop, point, dir, strength) {
    const ctx = this.ctx;
    prop.destroyed = true;
    // v2.2: 소품이 부서지는 순간 붙어 있던 데칼 전부 즉시 제거 허용
    if (ctx.fx && ctx.fx.removeDecalsFor) ctx.fx.removeDecalsFor(prop);
    for (const h of prop.handles) { ctx.colliderMap.delete(h); this.handles = this.handles.filter((x) => x !== h); }
    // body 의 다른 콜라이더는 유지하고 이 소품 콜라이더만 제거
    for (const col of (prop.colliderObjs || [])) {
      try { ctx.world.removeCollider(col, true); } catch (e) { /* noop */ }
    }
    prop.colliderObjs = [];
    prop.handles = [];
    if (prop.visual) prop.visual.visible = false;
    // 플레이어 장애물 목록에서도 제거(파괴한 소품은 통과 가능)
    if (prop.obstacle && ctx.obstacles) {
      const i = ctx.obstacles.indexOf(prop.obstacle);
      if (i >= 0) ctx.obstacles.splice(i, 1);
    }
    // 위에 쌓인 소품(적재 컨테이너 등)은 지지를 잃고 함께 무너진다
    for (const other of this.props) {
      if (other === prop || other.destroyed || !other.def.stacked) continue;
      if (other.y > prop.y + prop.hy * 0.8 && Math.abs(other.x - prop.x) < Math.max(prop.hx, other.hx) + 0.3 && Math.abs(other.z - prop.z) < Math.max(prop.hz, other.hz) + 0.3) {
        this._break(other, other.center, new THREE.Vector3(0, 0.25, 0), 4);
      }
    }
    if (ctx.destructibles && ctx.destructibles._wakeAll) ctx.destructibles._wakeAll();

    const c = prop.center;
    const sizeR = Math.max(0.3, Math.min(2.4, (prop.hx + prop.hy + prop.hz) / 3));
    ctx.fx.breakBurst(c, prop.mat === 'canvas' || prop.mat === 'fabric' ? 'wood' : prop.mat, sizeR);
    ctx.audio.play(PROP_BREAK_SOUND[prop.mat] || 'woodBreak', c, { gain: 0.92, ref: 5 });

    const d = prop.debris || {};
    const matType = d.matType || (prop.mat === 'canvas' || prop.mat === 'fabric' ? 'wood' : prop.mat === 'stone' ? 'cement' : prop.mat);
    ctx.destructibles.spawnChunks(c, {
      w: d.w ?? prop.hx * 2, h: d.h ?? prop.hy * 2, d: d.d ?? prop.hz * 2,
      nx: d.nx, ny: d.ny, nz: d.nz, count: d.count ?? 7, flat: d.flat ?? ((d.d ?? prop.hz * 2) < 0.2),
      matType, material: prop.breakMat || null, dir: dir || new THREE.Vector3(0, 0.3, 1), strength,
    });

    // 점수·파괴율 반영 (파괴 가능 소품도 분모/분자에 포함)
    if (prop.points > 0 && ctx.destructibles) {
      ctx.destructibles.destroyedPoints += prop.points;
      ctx.destructibles.destroyedCount++;
      if (ctx.onBreak) ctx.onBreak({ pos: c.clone(), centerY: 0, quat: new THREE.Quaternion(), points: prop.points, breakSource: 'weapon', isProp: true });
    }
  }

  update(dt) {
    for (const prop of this.props) {
      if (prop.destroyed || !prop.visual || prop.wobble <= 0) continue;
      prop.wobble -= dt;
      const base = prop.baseRot;
      if (prop.wobble <= 0) { prop.visual.rotation.copy(base); prop.wobble = 0; continue; }
      const k = prop.wobble / 0.26;
      const w = Math.sin(prop.wobble * 62) * prop.wobbleAmp * k;
      _e.set(w * (prop.wobbleDir ? prop.wobbleDir.z : 0), 0, -w * (prop.wobbleDir ? prop.wobbleDir.x : 0));
      prop.visual.rotation.set(base.x + _e.x, base.y, base.z + _e.z);
    }
  }

  /** 디버그/검수용 통계 */
  stats() {
    return {
      total: this.props.length,
      breakable: this.breakableTotal,
      destroyed: this.props.filter((p) => p.destroyed).length,
      remaining: this.props.filter((p) => !p.destroyed).length,
    };
  }
}
