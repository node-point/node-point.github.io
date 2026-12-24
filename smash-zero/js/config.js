// ============================================================
// 부수기 본능 3D (SMASH ZERO v2.2) — configuration (quality, weapons, objects)
// 5 stages (3 indoor + 2 outdoor) · light destruction · 2nd micro fracture
// ============================================================

export const PLAYER = {
  eye: 1.68,
  radius: 0.34,
  speed: 4.5,
  jumpV: 5.3,
  gravity: 15.5,
};

export const GAME = {
  TIME_ATTACK: 60,
  COMBO_WINDOW: 3.4,
  MAX_COMBO_STEPS: 24,
  // 폭발 연쇄로 동시에 여러 개가 부서질 때 콤보가 무한정 치솟지 않도록 제한
  EXPLOSION_COMBO_WINDOW: 0.45,
};

// 폭발 밸런스 (P1-3): 2차 이후 연쇄 폭발은 데미지·반경·충격이 감쇠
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
    bloom: { strength: 0.34, radius: 0.5, threshold: 0.92 },
    maxDebris: 170,
    maxRubblePieces: 240,
    maxFragsPerObject: 30,
    maxDynamicBodies: 220,      // 동적 바디 상한 (objects + debris)
    hardDynamicBodies: 260,     // 하드 상한 — 초과 시 오래된/잠든 조각부터 정적 잔해로
    secondaryFrac: 0.25,        // 가장 큰 1차 조각 상위 25%만 2차 미세 파쇄
    fxScale: 1.0,
    aniso: 8,
    debrisShadows: true,
    smallCastShadow: true,
    lights: { dir: 1.5, point: 30, exposure: 0.98, env: 0.42, hemi: 0.55, rim: 0.62 },
  },
  medium: {
    pixelRatioCap: 1.25,
    shadowSize: 768,
    bloom: null,                 // 모바일(medium)은 Bloom off
    maxDebris: 72,
    maxRubblePieces: 150,
    maxFragsPerObject: 18,
    maxDynamicBodies: 120,      // 모바일 동시 활성 물리 바디 ≤ 120 (하드 130)
    hardDynamicBodies: 130,
    secondaryFrac: 0.20,
    fxScale: 0.6,
    aniso: 4,
    debrisShadows: false,
    smallCastShadow: false,
    lights: { dir: 1.5, point: 30, exposure: 1.0, env: 0.44, hemi: 0.64, rim: 0.72 },
  },
};

// ------------------------------------------------------------
// Weapons (1~5). Viewmodel offsets are in camera space.
// ------------------------------------------------------------
export const WEAPONS = [
  {
    id: 'hammer', name: '오함마', icon: '🔨', auto: false,
    // v2.1: 판정 시점을 실제 스윙 임팩트 프레임(저점 s=0.518)에 맞춤 (기존 0.21s는 시각보다 115ms 빨랐음)
    cooldown: 0.62, swingTime: 0.56, hitTime: 0.29,
    melee: true, range: 1.8, cone: 0.78, damage: 46, impulse: 10.5,
    shake: 0.62, recoil: 0.05, hitstop: 0.045, kickYaw: 0.006, kickRoll: 0.026, vmRoll: 0,
    vm: { pos: [0.56, -0.5, -0.95], rot: [-0.14, 0.5, 0.55], scale: 0.72 },
  },
  {
    id: 'shotgun', name: '샷건', icon: '🔫', auto: false,
    cooldown: 0.86, pellets: 12, spread: 0.062, damage: 9.5, impulse: 1.15, range: 45,
    shake: 0.5, recoil: 0.17, kickPitch: 0.06, kickYaw: 0.018, kickRoll: 0.045, vmRoll: 0.09, hitstop: 0.032, pumpTime: 0.5,
    vm: { pos: [0.2, -0.2, -0.46], rot: [0.015, 0.075, 0.015], scale: 1.0 },
  },
  {
    id: 'smg', name: 'SMG', icon: '🔫', auto: true,
    cooldown: 0.074, spread: 0.014, spreadBloom: 0.022, damage: 5.6, impulse: 0.5, range: 55,
    shake: 0.22, recoil: 0.055, kickPitch: 0.024, kickYaw: 0.009, kickRoll: 0.008, vmRoll: 0.05, hitstop: 0.008,
    vm: { pos: [0.185, -0.19, -0.37], rot: [0.012, 0.06, 0.0], scale: 1.0 },
  },
  {
    id: 'rpg', name: 'RPG', icon: '🚀', auto: false,
    cooldown: 1.75, rocketSpeed: 33, rocketRadius: 3.6, rocketDamage: 250, rocketImpulse: 14,
    shake: 0.7, recoil: 0.3, kickPitch: 0.085, kickYaw: 0.02, kickRoll: 0.055, vmRoll: 0.11, hitstop: 0.042,
    // v2.1: 후단 노즐이 카메라 근평면(0.05m)에 잘리지 않도록 뷰모델을 앞으로 분사·확대
    vm: { pos: [0.33, -0.25, -0.68], rot: [0.0, 0.10, 0.04], scale: 1.32 },
  },
  {
    id: 'grenade', name: '수류탄', icon: '💣', auto: false,
    cooldown: 1.0, fuse: 2.5, throwSpeed: 15.5, throwUp: 3.6, radius: 3.0, damage: 180, impulse: 12,
    shake: 0.4, recoil: 0.12, kickPitch: 0.02, kickYaw: 0.01, kickRoll: 0.02, vmRoll: 0.16, hitstop: 0.03,
    vm: { pos: [0.24, -0.2, -0.42], rot: [0.1, 0.25, 0.12], scale: 1.0 },
  },
];

// ------------------------------------------------------------
// Destructible object types
// ------------------------------------------------------------
export const OBJECT_TYPES = {
  vase:         { label: '도자기', hp: 10, points: 120, matType: 'ceramic', fragKey: 'vase', radius: 0.14, height: 0.41, halfW: 0.11, obstacle: false },
  bottle:       { label: '유리병', hp: 4, points: 60, matType: 'glass', fragKey: 'bottle', radius: 0.07, height: 0.33, halfW: 0.05, obstacle: false },
  tv:           { label: 'TV', hp: 22, points: 200, matType: 'metal', fragKey: 'tv', radius: 0.38, height: 0.46, halfW: 0.3, obstacle: false },
  monitor:      { label: '모니터', hp: 18, points: 180, matType: 'metal', fragKey: 'tv', radius: 0.38, height: 0.46, halfW: 0.3, obstacle: false },
  crate:        { label: '나무 상자', hp: 26, points: 150, matType: 'wood', fragKey: 'crate', radius: 0.72, height: 1.0, halfW: 0.5, obstacle: true },
  drum:         { label: '폭발 드럼통', hp: 20, points: 250, matType: 'metal', fragKey: 'drum', radius: 0.36, height: 0.88, halfW: 0.29, obstacle: true,
                  explosive: true, explode: { radius: 2.8, damage: 130, impulse: 11, delay: 0.17 } },
  barrel:       { label: '철제 드럼통', hp: 34, points: 150, matType: 'metal', fragKey: 'barrel', radius: 0.38, height: 0.93, halfW: 0.32, obstacle: true },
  gas:          { label: '가스통', hp: 14, points: 220, matType: 'metal', fragKey: 'gas', radius: 0.26, height: 0.8, halfW: 0.2, obstacle: false,
                  explosive: true, explode: { radius: 2.5, damage: 115, impulse: 10, delay: 0.14 } },
  pillar_tall:  { label: '벽돌 기둥', hp: 80, points: 300, matType: 'brick', fragKey: 'pillar_tall', radius: 0.62, height: 6.2, halfW: 0.45, obstacle: true },
  pillar_short: { label: '벽돌 좌대', hp: 65, points: 200, matType: 'brick', fragKey: 'pillar_short', radius: 0.62, height: 1.2, halfW: 0.45, obstacle: true },
  pedestal:     { label: '대리석 받침', hp: 55, points: 220, matType: 'cement', fragKey: 'pedestal', radius: 0.5, height: 1.1, halfW: 0.42, obstacle: true },
  block:        { label: '시멘트 블록', hp: 34, points: 120, matType: 'brick', fragKey: 'block', radius: 0.55, height: 0.8, halfW: 0.4, obstacle: true },
  wall_seg:     { label: '벽돌 담장', hp: 45, points: 260, matType: 'brick', fragKey: 'wall_seg', radius: 1.15, height: 1.8, halfW: 1.12, obstacle: true },
  chair:        { label: '의자', hp: 12, points: 80, matType: 'wood', fragKey: 'chair', radius: 0.32, height: 0.85, halfW: 0.25, obstacle: true },
  bench:        { label: '벤치', hp: 20, points: 140, matType: 'wood', fragKey: 'bench', radius: 0.72, height: 0.46, halfW: 0.52, obstacle: true },
  planter:      { label: '화분', hp: 16, points: 110, matType: 'ceramic', fragKey: 'planter', radius: 0.3, height: 0.55, halfW: 0.26, obstacle: false },
  glass_pane:   { label: '유리창', hp: 8, points: 110, matType: 'glass', fragKey: 'glass_pane_m', radius: 0.7, height: 1.6, halfW: 0.6, obstacle: false },
  glass_part:   { label: '유리 파티션', hp: 10, points: 130, matType: 'glass', fragKey: 'glass_part', radius: 0.9, height: 1.9, halfW: 0.8, obstacle: true },
  glass_shop:   { label: '쇼윈도', hp: 12, points: 180, matType: 'glass', fragKey: 'glass_shop', radius: 1.5, height: 2.2, halfW: 1.35, obstacle: true },
  glass_booth:  { label: '경비부스 유리', hp: 10, points: 140, matType: 'glass', fragKey: 'glass_part', radius: 0.9, height: 1.9, halfW: 0.8, obstacle: false },
  vitrine:      { label: '유리 진열장', hp: 14, points: 200, matType: 'glass', fragKey: 'vitrine', radius: 0.5, height: 1.5, halfW: 0.42, obstacle: true },
};

export const TABLES = [];

export const LAYOUT = [];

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
