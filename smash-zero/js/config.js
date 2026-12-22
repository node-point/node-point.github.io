// ============================================================
// SMASH ZERO — configuration (room, quality, weapons, objects)
// ============================================================

export const ROOM = { hw: 10, hd: 9, h: 6.2 };

export const PLAYER = {
  spawn: { x: 0, z: 5.4, yaw: 0, pitch: -0.06 },
  eye: 1.68,
  radius: 0.34,
  speed: 4.5,
  jumpV: 5.3,
  gravity: 15.5,
  bounds: { minX: -9.45, maxX: 9.45, minZ: -8.45, maxZ: 8.45 },
};

export const GAME = {
  TIME_ATTACK: 60,
  COMBO_WINDOW: 3.4,
  MAX_COMBO_STEPS: 24,
  // 폭발 연쇄로 동시에 여러 개가 부서질 때 콤보가 무한정 치솟지 않도록 제한
  EXPLOSION_COMBO_WINDOW: 0.45,
};

// 폭발 밸런스 (P1-3): 2차 이후 연쇄 폭발은 데미지·반경·충격이 감쇠
// 반드시 
export const EXPLOSION = {
  chainDamageDecay: 0.55,   // 2차 이상 폭발 데미지 배율 (0.55^(chain-1))
  chainRadiusDecay: 0.88,   // 2차 이상 폭발 반경 배율
  chainImpulseDecay: 0.78,
  maxChainDepth: 5,
};

// 카메라 FOV: 세로 화면에서도 수평 FOV 최소값을 보장 (P0-1)
export const CAMERA = {
  baseVFov: 72,
  minHFov: 70,
  maxVFov: 110,
};

export const QUALITY = {
  high: {
    pixelRatioCap: 2,
    shadowSize: 2048,
    bloom: { strength: 0.42, radius: 0.5, threshold: 0.86 },
    maxDebris: 210,
    maxRubble: 72,
    maxFragsPerObject: 30,
    fxScale: 1.0,
    aniso: 8,
    debrisShadows: true,
    lights: { dir: 1.5, point: 30, exposure: 0.98, env: 0.42, hemi: 0.55, rim: 0.55, pointCount: 3 },
  },
  medium: {
    pixelRatioCap: 1.25,
    shadowSize: 768,
    bloom: null,                 // 모바일(medium)은 Bloom off
    maxDebris: 110,
    maxRubble: 36,
    maxFragsPerObject: 18,
    fxScale: 0.6,
    aniso: 4,
    debrisShadows: false,
    lights: { dir: 1.5, point: 30, exposure: 1.0, env: 0.44, hemi: 0.64, rim: 0.62, pointCount: 2 },
  },
};

// ------------------------------------------------------------
// Weapons (1~5). Viewmodel offsets are in camera space.
// ------------------------------------------------------------
export const WEAPONS = [
  {
    id: 'hammer', name: '오함마', icon: '🔨', auto: false,
    cooldown: 0.62, swingTime: 0.56, hitTime: 0.21,
    melee: true, range: 1.8, cone: 0.78, damage: 46, impulse: 10.5,
    shake: 0.62, recoil: 0.05, hitstop: 0.045,
    vm: { pos: [0.56, -0.5, -0.95], rot: [-0.14, 0.5, 0.55], scale: 0.72 },
  },
  {
    id: 'shotgun', name: '샷건', icon: '🔫', auto: false,
    cooldown: 0.86, pellets: 12, spread: 0.062, damage: 9.5, impulse: 1.15, range: 45,
    shake: 0.5, recoil: 0.17, kickPitch: 0.055, hitstop: 0.025, pumpTime: 0.5,
    vm: { pos: [0.2, -0.2, -0.46], rot: [0.015, 0.075, 0.015], scale: 1.0 },
  },
  {
    id: 'smg', name: 'SMG', icon: '🔫', auto: true,
    cooldown: 0.074, spread: 0.014, spreadBloom: 0.006, damage: 5.6, impulse: 0.5, range: 55,
    shake: 0.14, recoil: 0.055, kickPitch: 0.013, hitstop: 0.008,
    vm: { pos: [0.185, -0.19, -0.37], rot: [0.012, 0.06, 0.0], scale: 1.0 },
  },
  {
    id: 'rpg', name: 'RPG', icon: '🚀', auto: false,
    cooldown: 1.75, rocketSpeed: 33, rocketRadius: 3.6, rocketDamage: 250, rocketImpulse: 14,
    shake: 0.7, recoil: 0.3, kickPitch: 0.08, hitstop: 0.02,
    vm: { pos: [0.33, -0.25, -0.38], rot: [0.0, 0.12, 0.045], scale: 1.0 },
  },
  {
    id: 'grenade', name: '수류탄', icon: '💣', auto: false,
    cooldown: 1.0, fuse: 2.5, throwSpeed: 15.5, throwUp: 3.6, radius: 3.0, damage: 180, impulse: 12,
    shake: 0.4, recoil: 0.12, kickPitch: 0.02, hitstop: 0.012,
    vm: { pos: [0.24, -0.2, -0.42], rot: [0.1, 0.25, 0.12], scale: 1.0 },
  },
];

// ------------------------------------------------------------
// Destructible object types
// ------------------------------------------------------------
export const OBJECT_TYPES = {
  vase:       { label: '도자기', hp: 10, points: 120, matType: 'ceramic', fragKey: 'vase', radius: 0.14, height: 0.41, halfW: 0.11, obstacle: false },
  bottle:     { label: '유리병', hp: 4, points: 60, matType: 'glass', fragKey: 'bottle', radius: 0.07, height: 0.33, halfW: 0.05, obstacle: false },
  tv:         { label: 'TV', hp: 22, points: 200, matType: 'metal', fragKey: 'tv', radius: 0.38, height: 0.46, halfW: 0.3, obstacle: false },
  crate:      { label: '나무 상자', hp: 26, points: 150, matType: 'wood', fragKey: 'crate', radius: 0.72, height: 1.0, halfW: 0.5, obstacle: true },
  drum:       { label: '폭발 드럼통', hp: 20, points: 250, matType: 'metal', fragKey: 'drum', radius: 0.36, height: 0.88, halfW: 0.29, obstacle: true,
                explosive: true, explode: { radius: 2.8, damage: 130, impulse: 11, delay: 0.17 } },
  barrel:     { label: '철제 드럼통', hp: 34, points: 150, matType: 'metal', fragKey: 'barrel', radius: 0.38, height: 0.93, halfW: 0.32, obstacle: true },
  pillar_tall:{ label: '벽돌 기둥', hp: 80, points: 300, matType: 'brick', fragKey: 'pillar_tall', radius: 0.62, height: 6.2, halfW: 0.45, obstacle: true },
  pillar_short:{ label: '벽돌 좌대', hp: 65, points: 200, matType: 'brick', fragKey: 'pillar_short', radius: 0.62, height: 1.2, halfW: 0.45, obstacle: true },
};

export const TABLES = [
  { x: -3.2, z: -4.2, w: 4.6, d: 1.1, h: 0.9 },
  { x: 3.2, z: -4.2, w: 4.6, d: 1.1, h: 0.9 },
];

// Spawn layout: { type, x, y (base), z, rotY?, variant?, size? }
export const LAYOUT = [
  // --- workbench left (top y=0.9): vases + bottles
  { type: 'vase', x: -4.9, y: 0.9, z: -4.25, rotY: 0.5 },
  { type: 'vase', x: -4.15, y: 0.9, z: -4.15, rotY: 1.7 },
  { type: 'vase', x: -3.4, y: 0.9, z: -4.3, rotY: 2.6 },
  { type: 'bottle', variant: 0, x: -2.65, y: 0.9, z: -4.25 },
  { type: 'bottle', variant: 1, x: -2.3, y: 0.9, z: -4.15 },
  { type: 'bottle', variant: 2, x: -1.95, y: 0.9, z: -4.25 },
  { type: 'bottle', variant: 3, x: -1.6, y: 0.9, z: -4.15 },
  { type: 'bottle', variant: 0, x: -1.25, y: 0.9, z: -4.25 },

  // --- workbench right (top y=0.9): TVs + bottles + vase
  { type: 'tv', x: 1.55, y: 0.9, z: -4.25, rotY: 0.1 },
  { type: 'tv', x: 2.65, y: 0.9, z: -4.2, rotY: -0.04 },
  { type: 'bottle', variant: 1, x: 3.28, y: 0.9, z: -4.2 },
  { type: 'bottle', variant: 2, x: 3.58, y: 0.9, z: -4.12 },
  { type: 'tv', x: 4.42, y: 0.9, z: -4.25, rotY: -0.14 },
  { type: 'vase', x: 5.16, y: 0.9, z: -4.2, rotY: 0.9 },

  // --- brick pedestals + vases
  { type: 'pillar_short', x: -8.3, y: 0, z: 1.4 },
  { type: 'vase', x: -8.3, y: 1.2, z: 1.4, rotY: 0.4 },
  { type: 'pillar_short', x: 8.3, y: 0, z: 1.4 },
  { type: 'vase', x: 8.3, y: 1.2, z: 1.4, rotY: 1.1 },

  // --- tall brick columns
  { type: 'pillar_tall', x: -6.4, y: 0, z: -5.4 },
  { type: 'pillar_tall', x: 6.4, y: 0, z: -5.4 },

  // --- crate stack A (left)
  { type: 'crate', size: 1.0, x: -5.4, y: 0, z: -1.6, rotY: 0.05 },
  { type: 'crate', size: 1.0, x: -6.45, y: 0, z: -1.6, rotY: -0.04 },
  { type: 'crate', size: 1.0, x: -5.92, y: 1.0, z: -1.6, rotY: 0.35 },

  // --- crate stack B (right)
  { type: 'crate', size: 1.0, x: 5.5, y: 0, z: -1.4, rotY: -0.06 },
  { type: 'crate', size: 1.0, x: 5.5, y: 1.0, z: -1.4, rotY: 0.25 },
  { type: 'crate', size: 0.75, x: 5.45, y: 2.0, z: -1.35, rotY: 0.4 },
  { type: 'crate', size: 0.75, x: 6.42, y: 0, z: -1.5, rotY: 0.1 },

  // --- crates near center-left (vase on top)
  { type: 'crate', size: 1.0, x: -3.5, y: 0, z: 0.2, rotY: 0.08 },
  { type: 'crate', size: 1.0, x: -2.45, y: 0, z: 0.2, rotY: -0.06 },
  { type: 'vase', x: -3.5, y: 1.0, z: 0.2, rotY: 0.8 },

  // --- crates near drums
  { type: 'crate', size: 0.75, x: 2.95, y: 0, z: 0.6, rotY: 0.2 },
  { type: 'crate', size: 0.75, x: 2.95, y: 0.75, z: 0.6, rotY: -0.3 },

  // --- red explosive drums: center cluster
  { type: 'drum', x: 0.75, y: 0, z: -0.5, rotY: 0.3 },
  { type: 'drum', x: 1.42, y: 0, z: -0.78, rotY: 1.2 },
  { type: 'drum', x: 1.05, y: 0, z: 0.22, rotY: 2.1 },
  { type: 'drum', x: 2.05, y: 0, z: -0.18, rotY: 0.7 },

  // --- red explosive drums: left pair
  { type: 'drum', x: -1.55, y: 0, z: -1.5, rotY: 0.5 },
  { type: 'drum', x: -2.35, y: 0, z: -1.85, rotY: 1.5 },

  // --- metal barrels (non-explosive)
  { type: 'barrel', x: -8.5, y: 0, z: -6.6, rotY: 0.4 },
  { type: 'barrel', x: -7.55, y: 0, z: -7.1, rotY: 1.3 },
  { type: 'barrel', x: 8.4, y: 0, z: 3.5, rotY: 2.2 },
];

export const ASSETS = {
  hdri: './assets/hdri/empty_warehouse_01_1k.hdr',
  textures: {
    floor: 'concrete_floor_worn_001',
    wall: 'concrete_wall_001',
    brick: 'brick_wall_001',
    plywood: 'plywood',
    metal: 'rusty_metal',
  },
  models: {
    hammer: './assets/models/sledgehammer_01/sledgehammer_01_1k.gltf',
    vase: './assets/models/ceramic_vase_01/ceramic_vase_01_1k.gltf',
    tv: './assets/models/Television_01/Television_01_1k.gltf',
    drum: './assets/models/Barrel_01/Barrel_01_1k.gltf',
    barrel: './assets/models/barrel_03/barrel_03_1k.gltf',
    bottles: './assets/models/wine_bottles_01/wine_bottles_01_1k.gltf',
  },
};

export function texUrl(name, kind) { // kind: diff | arm | nor_gl
  const suffix = (name === 'brick_wall_001' && kind === 'diff') ? 'diffuse' : kind;
  return `./assets/textures/${name}/${name}_${suffix}_1k.jpg`;
}
