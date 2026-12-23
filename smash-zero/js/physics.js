// ============================================================
// SMASH ZERO v2 — Rapier3D physics world & helpers
// 스테이지별 정적 콜라이더(바닥·벽·가구)는 stageBody 하나로 교체 가능
// ============================================================
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

export async function initRapier() {
  await RAPIER.init();
  return RAPIER;
}

export function quatFromYaw(yaw) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

// Rapier collision groups: (membership << 16) | filter mask
// World = floor/walls/furniture, Object = intact destructibles, Debris = fracture fragments, Projectile = grenades.
// Fragments never collide with intact objects: rubble must not prop up a box whose support was smashed away.
export const CG = {
  WORLD:      (0x0001 << 16) | 0xffff,
  OBJECT:     (0x0002 << 16) | 0x000b, // world + objects + projectiles
  DEBRIS:     (0x0004 << 16) | 0x000d, // world + debris + projectiles
  PROJECTILE: (0x0008 << 16) | 0x0007, // world + objects + debris
};

export function createPhysicsWorld(ctx) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  ctx.world = world;
  ctx.RAPIER = RAPIER;
  ctx.colliderMap = new Map(); // collider handle -> { kind, ref }
  ctx.stageBody = null;
  ctx.stageHandles = [];
  return world;
}

/** 스테이지 정적 콜라이더로 교체 (이전 스테이지 콜라이더 제거) */
export function buildStagePhysics(ctx, colliders) {
  const R = ctx.RAPIER, world = ctx.world;
  if (ctx.stageBody) {
    for (const h of ctx.stageHandles) ctx.colliderMap.delete(h);
    ctx.stageHandles = [];
    try { world.removeRigidBody(ctx.stageBody); } catch (e) { /* noop */ }
    ctx.stageBody = null;
  }
  const body = world.createRigidBody(R.RigidBodyDesc.fixed());
  for (const c of colliders) {
    const d = R.ColliderDesc.cuboid(c.hx, c.hy, c.hz)
      .setTranslation(c.x, c.y, c.z)
      .setFriction(c.friction ?? 0.85)
      .setRestitution(c.restitution ?? 0.12)
      .setCollisionGroups(CG.WORLD);
    const col = world.createCollider(d, body);
    // v2.1: 표면 재질(총알 구멍 데칼·피격음 선택용)을 콜라이더에 기록
    ctx.colliderMap.set(col.handle, { kind: 'world', ref: null, mat: c.mat || 'concrete' });
    ctx.stageHandles.push(col.handle);
  }
  ctx.stageBody = body;
  ctx.roomBody = body;
  return body;
}

// Ray cast against the physics world. Returns { collider, handle, toi, point, normal } or null.
export function rayCast(ctx, origin, dir, maxToi = 100, withNormal = false) {
  const R = ctx.RAPIER;
  const ray = new R.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
  const hit = withNormal
    ? ctx.world.castRayAndGetNormal(ray, maxToi, true)
    : ctx.world.castRay(ray, maxToi, true);
  if (!hit) return null;
  const toi = hit.timeOfImpact;
  const point = new THREE.Vector3(origin.x + dir.x * toi, origin.y + dir.y * toi, origin.z + dir.z * toi);
  return {
    collider: hit.collider,
    handle: hit.collider.handle,
    toi,
    point,
    normal: withNormal && hit.normal ? new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z) : null,
  };
}
