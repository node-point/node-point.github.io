// ============================================================
// SMASH ZERO — Rapier3D physics world & helpers
// ============================================================
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ROOM, TABLES } from './config.js';

export async function initRapier() {
  await RAPIER.init();
  return RAPIER;
}

export function quatFromYaw(yaw) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

// Rapier collision groups: (membership << 16) | filter mask
// World = floor/walls/tables, Object = intact destructibles, Debris = fracture fragments, Projectile = grenades.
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

  // ---- room shell (static body, several colliders) ----
  const shell = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const add = (hx, hy, hz, x, y, z) => {
    const d = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.85).setRestitution(0.15).setCollisionGroups(CG.WORLD);
    const c = world.createCollider(d, shell);
    ctx.colliderMap.set(c.handle, { kind: 'world', ref: null });
    return c;
  };
  const W = ROOM.hw, D = ROOM.hd, H = ROOM.h;
  add(W + 1, 0.25, D + 1, 0, -0.25, 0);          // floor (top at y=0)
  add(W + 1, 0.25, D + 1, 0, H + 0.25, 0);       // ceiling
  add(0.3, H / 2 + 0.3, D + 1, -W - 0.3, H / 2, 0); // left wall
  add(0.3, H / 2 + 0.3, D + 1, W + 0.3, H / 2, 0);  // right wall
  add(W + 1, H / 2 + 0.3, 0.3, 0, H / 2, -D - 0.3); // back wall
  add(W + 1, H / 2 + 0.3, 0.3, 0, H / 2, D + 0.3);  // front wall

  // ---- workbench tops ----
  for (const t of TABLES) {
    add(t.w / 2, t.h / 2, t.d / 2, t.x, t.h / 2, t.z);
  }
  ctx.roomBody = shell;
  return world;
}

// Ray cast against the physics world. Returns { collider, handle, toi, point } or null.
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
