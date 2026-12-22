// ============================================================
// SMASH ZERO — main game orchestration & loop
// ============================================================
import * as THREE from 'three';
import { PLAYER, WEAPONS, GAME, QUALITY, OBJECT_TYPES } from './config.js';
import { loadAssets } from './assets.js';
import { initRenderer, setupEnvironment, buildRoom, initPost, applyQuality, resize } from './scene.js';
import { initRapier, createPhysicsWorld, rayCast } from './physics.js';
import { FX } from './effects.js';
import { AudioEngine } from './audio.js';
import { DestructibleSystem } from './destructibles.js';
import { WeaponSystem } from './weapons.js';
import { InputController } from './input.js';
import { UI } from './ui.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const perfOn = params.has('perf');

// P1-7: maxTouchPoints>0 만으로 모바일 모드로 잠그지 않는다.
// (pointer: coarse) / (hover: none) 기반 기본값 + 실제 첫 입력(터치 vs 마우스)에 따라 런타임 전환.
const mqCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const mqNoHover = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
const isCoarse = mqCoarse || (mqNoHover && (navigator.maxTouchPoints || 0) > 0);

const ctx = {
  canvas,
  state: 'loading',
  quality: isCoarse ? 'medium' : 'high',
  q: null,
  addShake: () => {},
  addKick: () => {},
  hitstop: () => {},
  canFire: () => ctx.state === 'playing',
  onBreak: null,
};

ctx.q = QUALITY[ctx.quality];

// ---------- renderer / camera / scene ----------
const renderer = initRenderer(canvas);
ctx.renderer = renderer;
const scene = new THREE.Scene();
ctx.scene = scene;
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 140);
scene.add(camera);
ctx.camera = camera;
camera.position.set(0, 1.9, 6.9);
camera.lookAt(0, 1.15, -3.6);

// modules that need only scene/camera
ctx.fx = new FX(ctx);
ctx.audio = new AudioEngine();
ctx.input = new InputController(ctx, canvas);
ctx.ui = new UI(ctx);
ctx.getState = () => gameState;
let hadPointerLock = false;
ctx.onPointerLockChange = (locked) => {
  if (locked) {
    hadPointerLock = true;
    if (gameState === 'paused') resumeGameInternal();
  } else if (hadPointerLock && gameState === 'playing' && ctx.input.inputMode === 'mouse') {
    // 포인터락을 실제로 얻은 상태에서만 Escape 이탈을 일시정지로 처리 (락 실패 폴백은 계속 플레이)
    hadPointerLock = false;
    pauseGame();
  }
};
ctx.setInputMode = (mode) => {
  if (!ctx.input) return;
  ctx.input.setInputMode(mode);
  if (mode === 'touch') ctx.input.exitPointerLock();
};
ctx.pause = () => pauseGame();

// ---------- game state ----------
let gameState = 'loading';           // loading | menu | playing | paused | ended
const game = {
  mode: 'free',
  score: 0,
  combo: 0,
  comboTimer: 0,
  maxCombo: 1,
  timeLeft: 0,
  destroyPct: 0,
};
let shakeTrauma = 0;
let hitStopT = 0;
let aimTimer = 0;
let lastExplosionBreakT = -10;
let fps = 60, fpsAcc = 0, fpsFrames = 0;

const _tmpA = new THREE.Vector3(), _tmpB = new THREE.Vector3(), _tmpC = new THREE.Vector3();
const _aimOrigin = new THREE.Vector3(), _aimFwd = new THREE.Vector3();

ctx.addShake = (v) => { shakeTrauma = Math.min(1, shakeTrauma + v * 0.95); };
ctx.addKick = (p, y = 0) => ctx.input.addKick(p, y);
ctx.hitstop = (sec) => { hitStopT = Math.max(hitStopT, sec); };

function comboMultFor(combo) {
  return Math.min(6, 1 + Math.floor(Math.max(0, combo) / 2) * 0.5);
}
function fmtMult(m) { return Number.isInteger(m) ? `${m}` : m.toFixed(1); }

ctx.onBreak = (o) => {
  const nowT = performance.now() / 1000;
  const src = o.breakSource || 'weapon';
  let comboGain = 1;
  let multCap = Infinity;
  // 폭발 유래 동시 연쇄 파괴 콤보 폭증 제한 (P1-3): 같은 폭발 연쇄 안에서는 콤보 +1을 첫 파괴에만 적용
  if (src === 'explosion') {
    if (nowT - lastExplosionBreakT < GAME.EXPLOSION_COMBO_WINDOW) {
      comboGain = 0;
      multCap = 1.5;
    }
    lastExplosionBreakT = nowT;
  }
  game.combo += comboGain;
  if (game.combo > game.maxCombo) game.maxCombo = game.combo;
  if (comboGain > 0) game.comboTimer = GAME.COMBO_WINDOW;
  const mult = Math.min(multCap, comboMultFor(game.combo));
  const gained = Math.round(o.points * mult);
  game.score += gained;
  if (ctx.destructibles) {
    const d = ctx.destructibles;
    game.destroyPct = d.totalPoints > 0 ? (d.destroyedPoints / d.totalPoints) * 100 : 0;
  }
  // floating popup projected to screen
  const c = ctx.destructibles.centerWorld(o, _tmpA);
  const v = _tmpB.copy(c).project(camera);
  if (v.z < 1) {
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    ctx.ui.popupAt(x, y, `+${gained}${game.combo >= 2 && comboGain > 0 ? `  ×${fmtMult(mult)}` : ''}`, game.combo >= 2 && comboGain > 0);
  }
};

ctx.selectWeapon = (i) => {
  if (gameState !== 'playing') return;
  ctx.weapons.select(i);
};
ctx.toggleMute = () => {
  ctx.audio.init();
  ctx.audio.setMuted(!ctx.audio.muted);
  ctx.ui.setMuteLabel(ctx.audio.muted);
};
ctx.toggleQuality = () => {
  const next = ctx.quality === 'high' ? 'medium' : 'high';
  applyQuality(ctx, next);
  ctx.ui.setQualityLabel(next);
};
ctx.resetRoom = () => resetRoom();
ctx.startGame = (mode) => startGame(mode);
ctx.resumeFromPause = () => resumeFromPause();

function startGame(mode) {
  ctx.audio.init();
  ctx.audio.resume();
  game.mode = mode;
  game.score = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 1;
  game.timeLeft = mode === 'time' ? GAME.TIME_ATTACK : 0;
  game.destroyPct = 0;
  // fresh room
  ctx.fx.reset();
  ctx.destructibles.reset();
  ctx.weapons.reset();
  ctx.input.resetToSpawn();
  shakeTrauma = 0; hitStopT = 0;
  ctx.ui.setModeBadge(mode);
  ctx.ui.showMenu(false);
  ctx.ui.showResult(false);
  ctx.ui.showPause(false);
  ctx.ui.showHUD(true);
  ctx.ui.clearPopups();
  setState('playing');
  ctx.input.setEnabled(true);
  if (!ctx.input.isTouch) ctx.input.requestPointerLock();
  ctx.audio.play('pump', null, { gain: 0.4, rate: 1.4 });
}

function resetRoom() {
  if (gameState === 'loading' || gameState === 'menu') return;
  if (gameState === 'paused') return;
  game.score = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 1;
  if (game.mode === 'time') game.timeLeft = GAME.TIME_ATTACK;
  game.destroyPct = 0;
  ctx.fx.reset();
  ctx.destructibles.reset();
  ctx.weapons.reset();
  ctx.input.resetToSpawn();
  shakeTrauma = 0; hitStopT = 0;
  ctx.ui.showResult(false);
  ctx.ui.clearPopups();
  if (gameState === 'ended') {
    setState('playing');
    ctx.input.setEnabled(true);
    if (!ctx.input.isTouch) ctx.input.requestPointerLock();
  }
  ctx.audio.play('pump', null, { gain: 0.45, rate: 1.2 });
}

function pauseGame() {
  if (gameState !== 'playing') return;
  setState('paused');
  ctx.input.setEnabled(false);
  ctx.ui.showPause(true);
}

function resumeGameInternal() {
  if (gameState !== 'paused') return;
  setState('playing');
  ctx.input.setEnabled(true);
  ctx.ui.showPause(false);
}

function resumeFromPause() {
  if (gameState !== 'paused') return;
  ctx.audio.resume();
  if (!ctx.input.isTouch) {
    ctx.input.requestPointerLock();
    // if pointer lock is unavailable (embedded / headless), resume with drag-look fallback
    setTimeout(() => { if (gameState === 'paused' && !ctx.input.pointerLocked) resumeGameInternal(); }, 450);
  } else {
    resumeGameInternal();
  }
}

function endRound() {
  if (gameState !== 'playing') return;
  setState('ended');
  ctx.input.setEnabled(false);
  ctx.input.exitPointerLock();
  ctx.ui.showPause(false);
  ctx.ui.showResultStats({ score: game.score, pct: game.destroyPct, maxCombo: game.maxCombo });
}

function setState(s) {
  gameState = s;
  ctx.state = s;
}

// ---------- aim / crosshair ----------
function updateAim() {
  const w = WEAPONS[ctx.weapons.current];
  camera.getWorldPosition(_aimOrigin);
  camera.getWorldDirection(_aimFwd);
  const range = w.melee ? w.range : 36;
  const hit = rayCast(ctx, _aimOrigin, _aimFwd, range, false);
  let on = false;
  if (hit) {
    const info = ctx.colliderMap.get(hit.handle);
    if (info && info.kind === 'object') on = true;
    else if (info && info.kind === 'debris' && w.melee) on = true;
  }
  if (!on && w.melee) {
    const cosC = Math.cos(w.cone);
    for (const o of ctx.destructibles.objs) {
      if (o.destroyed) continue;
      const cp = ctx.destructibles.closestPoint(o, _aimOrigin, _tmpC);
      _tmpC.sub(_aimOrigin);
      const dist = _tmpC.length();
      if (dist < w.range + o.boundR && _tmpC.normalize().dot(_aimFwd) > cosC) { on = true; break; }
    }
  }
  ctx.ui.setCrosshairTarget(on);
}

// ---------- menu camera ----------
function menuCamera(ms) {
  const s = ms * 0.001;
  camera.position.set(Math.sin(s * 0.22) * 1.5, 1.9 + Math.sin(s * 0.3) * 0.06, 6.9 + Math.cos(s * 0.15) * 0.35);
  camera.lookAt(Math.sin(s * 0.18) * 0.6, 1.15, -3.6);
  camera.rotation.order = 'YXZ';
}


// one logic tick (no rendering) — shared by the rAF loop and the test stepper
function simulate(gdt, realDt = gdt) {
  ctx.input.update(gdt);
  camera.updateMatrixWorld(true);

  // fixed-timestep physics
  physAcc += gdt;
  let steps = 0;
  while (physAcc >= 1 / 60 && steps < 3) {
    ctx.world.timestep = 1 / 60;
    ctx.world.step();
    physAcc -= 1 / 60;
    steps++;
  }
  if (physAcc > 0.2) physAcc = 0;

  ctx.weapons.update(gdt);
  ctx.destructibles.update(gdt);
  ctx.fx.update(gdt);

  // combo window
  if (game.comboTimer > 0) {
    game.comboTimer -= realDt;
    if (game.comboTimer <= 0) { game.comboTimer = 0; game.combo = 0; }
  }
  // destruction %
  const d = ctx.destructibles;
  game.destroyPct = d.totalPoints > 0 ? (d.destroyedPoints / d.totalPoints) * 100 : 0;

  // time attack countdown
  if (game.mode === 'time') {
    game.timeLeft -= realDt;
    if (game.timeLeft <= 0) { game.timeLeft = 0; endRound(); }
  }

  // crosshair aim check (throttled)
  aimTimer -= gdt;
  if (aimTimer <= 0) { aimTimer = 0.06; updateAim(); }

  // HUD
  ctx.ui.updateHUD({
    score: game.score, combo: game.combo, comboMult: fmtMult(comboMultFor(game.combo)), comboTimer: game.comboTimer,
    timeLeft: game.timeLeft, mode: game.mode, destroyPct: game.destroyPct,
    weaponIndex: ctx.weapons.current, cooldowns: ctx.weapons.cooldowns,
  });
}

// ---------- main loop ----------
let last = performance.now();
let physAcc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (ctx.frozen) { last = now; return; }
  const realDt = Math.max(0.0001, (now - last) / 1000);
  let dt = Math.min(0.05, realDt);
  last = now;

  fpsAcc += realDt; fpsFrames++;
  if (fpsAcc >= 0.5) {
    fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0;
    if (perfOn) ctx.ui.setPerf(`${fps} fps · debris ${ctx.destructibles ? ctx.destructibles.debris.length : 0} · draw ${renderer.info.render.calls}`);
  }

  let gdt = dt;
  if (hitStopT > 0) { hitStopT -= dt; gdt = dt * 0.12; }

  if (gameState === 'playing') {
    simulate(gdt, dt);
  } else if (gameState === 'loading' || gameState === 'menu') {
    menuCamera(now);
  }

  // camera shake
  if (gameState === 'playing' || gameState === 'paused') {
    if (shakeTrauma > 0) {
      shakeTrauma = Math.max(0, shakeTrauma - dt * 1.7);
      const s = shakeTrauma * shakeTrauma;
      camera.position.x += (Math.random() * 2 - 1) * 0.055 * s;
      camera.position.y += (Math.random() * 2 - 1) * 0.055 * s;
      camera.rotation.z += (Math.random() * 2 - 1) * 0.04 * s;
      camera.rotation.x += (Math.random() * 2 - 1) * 0.02 * s;
    }
  }

  ctx.audio.setListener(camera);
  ctx.composer.render();
}

// ---------- boot ----------
async function boot() {
  try {
    ctx.ui.showHUD(false);
    ctx.ui.showMenu(true);
    ctx.ui.setLoadProgress(0.02, '환경 준비');

    // 1) assets
    const assets = await loadAssets((p, label) => {
      ctx.ui.setLoadProgress(0.03 + p * 0.62, label);
    });
    ctx.assets = assets;

    await setupEnvironment(ctx);
    buildRoom(ctx);
    initPost(ctx);
    resize(ctx);

    // 2) physics (Rapier WASM)
    ctx.ui.setLoadProgress(0.68, 'Rapier 물리 엔진');
    await initRapier();
    createPhysicsWorld(ctx);

    // 3) destructibles + fracture templates (three-pinata)
    ctx.destructibles = new DestructibleSystem(ctx);
    await ctx.destructibles.buildTemplates((p, key) => {
      ctx.ui.setLoadProgress(0.72 + p * 0.24, `파편 절단 템플릿 ${key}`);
    });
    ctx.destructibles.spawnAll();

    // 4) weapons viewmodels
    ctx.ui.setLoadProgress(0.98, '무기 조립');
    ctx.weapons = new WeaponSystem(ctx);
    ctx.ui.setQualityLabel(ctx.quality);
    ctx.ui.setMuteLabel(ctx.audio.muted);

    window.addEventListener('resize', () => resize(ctx));
    document.addEventListener('gesturestart', (e) => e.preventDefault());

    ctx.ui.setLoadProgress(1, '완료');
    ctx.ui.showReady();
    setState('menu');
    ctx.ui.showMenu(true);
    ctx.ui.showHUD(false);

    requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  } catch (err) {
    console.error('[SMASH] boot failed', err);
    const lb = document.getElementById('load-label');
    if (lb) lb.textContent = '초기화 실패: ' + (err && err.message ? err.message : err);
    window.__SMASH_ERROR = String(err && err.stack || err);
  }
}

// ---------- test / debug API ----------
window.__SMASH = {
  ctx, game,
  get state() { return gameState; },
  start: (mode = 'free') => startGame(mode),
  reset: () => resetRoom(),
  selectWeapon: (i) => ctx.weapons.select(i),
  fire: () => ctx.weapons.fire(),
  setTrigger: (v) => ctx.weapons.setTrigger(v),
  aim: (yaw, pitch) => { ctx.input.yaw = yaw; ctx.input.pitch = pitch; },
  look: (dyaw, dpitch) => ctx.input.addLookDelta(dyaw, dpitch),
  teleport: (x, z, yaw = ctx.input.yaw, pitch = ctx.input.pitch) => { ctx.input.pos.set(x, 0, z); ctx.input.yaw = yaw; ctx.input.pitch = pitch; ctx.input.vel.set(0, 0, 0); },
  lookAt: (x, y, z) => {
    const px = ctx.input.pos.x, py = PLAYER.eye + ctx.input.pos.y, pz = ctx.input.pos.z;
    const dx = x - px, dy = y - py, dz = z - pz;
    ctx.input.yaw = Math.atan2(-dx, -dz);
    ctx.input.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  },
  objects: () => ctx.destructibles.objs.map((o, i) => ({ i, type: o.type, destroyed: o.destroyed, x: o.pos.x, y: o.pos.y, z: o.pos.z, hp: o.hp, sleeping: o.body ? o.body.isSleeping() : null, vy: o.body ? o.body.linvel().y : 0, upY: 1 - 2 * (o.quat.x * o.quat.x + o.quat.z * o.quat.z) })),
  explodeAt: (x, y, z, opts) => ctx.destructibles.explodeAt(new THREE.Vector3(x, y, z), opts || {}),
  breakByIndex: (index, dmg = 9999) => {
    const o = ctx.destructibles.objs[index];
    if (!o || o.destroyed) return false;
    const c = ctx.destructibles.centerWorld(o, new THREE.Vector3());
    return ctx.destructibles.hit(o, dmg, c.clone().add(new THREE.Vector3(0, 0.2, 0.4)), new THREE.Vector3(0, 0.25, 1).normalize(), 9);
  },
  endRound: () => { game.timeLeft = 0.0001; },
  setQuality: (q) => { applyQuality(ctx, q); ctx.ui.setQualityLabel(q); },
  setRenderScale: (s) => { ctx.renderScale = s; resize(ctx); },
  toggleMute: () => ctx.toggleMute(),
  pause: () => pauseGame(),
  resume: () => resumeGameInternal(),
  renderStats: () => {
    const r = renderer; const prev = r.info.autoReset;
    r.info.autoReset = false; r.info.reset();
    ctx.composer.render();
    const out = { calls: r.info.render.calls, tris: r.info.render.triangles, points: r.info.render.points,
      geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs ? r.info.programs.length : null };
    r.info.autoReset = prev;
    return out;
  },
  getStats: () => ({
    state: gameState, mode: game.mode, score: game.score, combo: game.combo, maxCombo: game.maxCombo,
    timeLeft: game.timeLeft, destroyPct: game.destroyPct,
    destroyed: ctx.destructibles ? ctx.destructibles.destroyedCount : 0,
    total: ctx.destructibles ? ctx.destructibles.objs.length : 0,
    debris: ctx.destructibles ? ctx.destructibles.debris.length : 0,
    rubble: ctx.destructibles ? ctx.destructibles.rubble.length : 0,
    maxDebris: ctx.destructibles ? ctx.destructibles.maxDebris : 0,
    rocketCount: ctx.weapons ? ctx.weapons.rockets.length : 0,
    grenadeCount: ctx.weapons ? ctx.weapons.grenades.length : 0,
    weapon: ctx.weapons ? ctx.weapons.current : 0,
    yaw: ctx.input.yaw, pitch: ctx.input.pitch, pos: ctx.input.pos.toArray(),
    inputMode: ctx.input.inputMode, pointerLocked: ctx.input.pointerLocked, lockFallback: !!ctx.input.lockFallback,
    quality: ctx.quality, fps,
    fov: camera.fov, aspect: camera.aspect,
    hfov: 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 180 / Math.PI,
  }),
  setInputMode: (mode) => ctx.setInputMode(mode),
  render: () => ctx.composer.render(),
  step: (seconds) => {
    const n = Math.max(1, Math.round(seconds * 60));
    for (let k = 0; k < n && gameState === 'playing'; k++) simulate(1 / 60, 1 / 60);
    camera.updateMatrixWorld(true);
    return gameState;
  },
  freeze: () => { ctx.frozen = true; },
  unfreeze: () => { ctx.frozen = false; last = performance.now(); },
  renderOnce: () => { ctx.composer.render(); const gl = renderer.getContext(); if (gl.finish) gl.finish(); },
  get camera() { return camera; },
};

boot();
