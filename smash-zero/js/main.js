// ============================================================
// SMASH ZERO v2.2 — main orchestration: 5 stages, light destruction, loop
// v2.2: 모바일 터치 레이아웃(0px 겹침) · DPR/조명/릴리프 퀄리티 · 히트스톱/리코일/롤/히트마커/비네트/진동 타격감
// ============================================================
import * as THREE from 'three';
import { PLAYER, WEAPONS, GAME, QUALITY } from './config.js';
import { loadAssets } from './assets.js';
import { initRenderer, setupEnvironment, initLightPool, applyStageEnv, initPost, applyQuality, resize } from './scene.js';
import { initRapier, createPhysicsWorld, buildStagePhysics, rayCast } from './physics.js';
import { FX } from './effects.js';
import { AudioEngine } from './audio.js';
import { DestructibleSystem } from './destructibles.js';
import { WeaponSystem } from './weapons.js';
import { InputController } from './input.js';
import { UI } from './ui.js';
import { STAGE_LIST, buildStage, disposeStage } from './stages.js';
import { LightSystem } from './lights.js';
import { PropSystem } from './props.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const perfOn = params.has('perf');

const mqCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const mqNoHover = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
const isCoarse = mqCoarse || (mqNoHover && (navigator.maxTouchPoints || 0) > 0);

const ctx = {
  canvas,
  state: 'loading',
  version: '2.2',
  quality: isCoarse ? 'medium' : 'high',
  q: null,
  addShake: () => {},
  addKick: () => {},
  hitstop: () => {},
  buzz: () => {},
  canFire: () => ctx.state === 'playing',
  onBreak: null,
  obstacles: [],
  stageObstacles: [],
  stageProgress: {},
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
camera.position.set(0, 2.6, 4.5);
camera.lookAt(0, 1.2, -2);

ctx.fx = new FX(ctx);
ctx.audio = new AudioEngine();
ctx.input = new InputController(ctx, canvas);
ctx.ui = new UI(ctx);
ctx.props = new PropSystem(ctx);
ctx.ready = false;
ctx.getState = () => gameState;
ctx.resizeLightGlow = () => resize(ctx);

let hadPointerLock = false;
ctx.onPointerLockChange = (locked) => {
  if (locked) {
    hadPointerLock = true;
    if (gameState === 'paused') resumeGameInternal();
  } else if (hadPointerLock && gameState === 'playing' && ctx.input.inputMode === 'mouse') {
    hadPointerLock = false;
    pauseGame();
  }
};
ctx.setInputMode = (mode) => {
  if (!ctx.input) return;
  ctx.input.setInputMode(mode);
  if (mode === 'touch') ctx.input.exitPointerLock();
};

// ---------- game state ----------
let gameState = 'loading';           // loading | menu | playing | paused | ended
let currentStage = null;
let currentStageId = null;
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
ctx.addKick = (p, y = 0, r = 0) => ctx.input.addKick(p, y, r);
// v2.2: 히트스톱 기록(검수용) — 실제 정지 프레임 길이는 frame()에서 dt*0.12 감속으로 적용
ctx.__hitstopLog = [];
ctx.hitstop = (sec) => {
  const s = Math.min(0.06, Math.max(0, sec || 0));
  hitStopT = Math.max(hitStopT, s);
  ctx.__hitstopLog.push({ sec: s, t: Math.round(performance.now()) });
  if (ctx.__hitstopLog.length > 60) ctx.__hitstopLog.shift();
};
// v2.2: 진동 피드백 (안드로이드 지원 기기만 · iOS와 데스크톱은 무해한 no-op)
ctx.__buzzLog = [];
ctx.buzz = (ms) => {
  if (!ctx.input || !ctx.input.isTouch) return;
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    ctx.__buzzLog.push(ms);
    if (ctx.__buzzLog.length > 60) ctx.__buzzLog.shift();
    if (typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch (e) { /* 제한된 웹뷰에서도 게임 진행에 영향 없음 */ }
};
ctx.pause = () => pauseGame();
ctx.resumeFromPause = () => resumeFromPause();
ctx.resetRoom = () => resetRoom();
ctx.previewStage = (id) => previewStage(id);
ctx.startGame = (mode) => startGame(mode);
ctx.switchStage = (id) => switchStage(id);
ctx.goMenu = () => goMenu();
ctx.getLiveStats = () => ({ destroyPct: game.destroyPct, lightsDestroyed: ctx.lights ? ctx.lights.destroyed : 0, lightsTotal: ctx.lights ? ctx.lights.total : 0 });

function comboMultFor(combo) {
  return Math.min(6, 1 + Math.floor(Math.max(0, combo) / 2) * 0.5);
}
function fmtMult(m) { return Number.isInteger(m) ? `${m}` : m.toFixed(1); }

function addScoreEvent(worldPos, basePoints, src = 'weapon') {
  const nowT = performance.now() / 1000;
  let comboGain = 1;
  let multCap = Infinity;
  if (src === 'explosion') {
    if (nowT - lastExplosionBreakT < GAME.EXPLOSION_COMBO_WINDOW) { comboGain = 0; multCap = 1.5; }
    lastExplosionBreakT = nowT;
  }
  game.combo += comboGain;
  if (game.combo > game.maxCombo) game.maxCombo = game.combo;
  if (comboGain > 0) game.comboTimer = GAME.COMBO_WINDOW;
  const mult = Math.min(multCap, comboMultFor(game.combo));
  const gained = Math.round(basePoints * mult);
  game.score += gained;
  const v = _tmpB.copy(worldPos).project(camera);
  if (v.z < 1) {
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    ctx.ui.popupAt(x, y, `+${gained}${game.combo >= 2 && comboGain > 0 ? `  ×${fmtMult(mult)}` : ''}`, game.combo >= 2 && comboGain > 0);
  }
}

ctx.onBreak = (o) => {
  const c = ctx.destructibles.centerWorld(o, _tmpA);
  addScoreEvent(c, o.points, o.breakSource || 'weapon');
  // v2.2: 킬/파쇄 히트마커 (금색+붉은 글로우 큰 X · 70ms 쓰로틀)
  if (ctx.ui && ctx.ui.killMarker) ctx.ui.killMarker();
  if (ctx.destructibles) {
    const d = ctx.destructibles;
    game.destroyPct = d.totalPoints > 0 ? (d.destroyedPoints / d.totalPoints) * 100 : 0;
  }
  const pg = ctx.stageProgress[currentStageId];
  if (pg) pg.destroyPct = game.destroyPct;
};

// 조명 파괴 점수 (+콤보, 팝업)
ctx.onLightDestroy = (fx) => {
  addScoreEvent(fx.pos, fx.points, 'light');
  if (fx.kind === 'neon') ctx.hitstop(0.03);
  ctx.addShake(fx.kind === 'street' ? 0.32 : 0.2);
  const pg = ctx.stageProgress[currentStageId];
  if (pg && ctx.lights) { pg.lightsDestroyed = ctx.lights.destroyed; pg.lightsTotal = ctx.lights.total; }
  // 팝업 강조: +점수 대신 💡 표시가 더 눈에 띄도록 별도 팝업
  if (ctx.lights) {
    const v = _tmpC.copy(fx.pos).project(camera);
    if (v.z < 1) {
      const x = (v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
      ctx.ui.popupAt(x, Math.max(70, y - 34), `💡 ${fx.label} 파괴!`, false, 'light');
    }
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

// ---------- stage loading / switching ----------
function loadStage(id, opts = {}) {
  const meta = STAGE_LIST.find((s) => s.id === id) || STAGE_LIST[0];
  if (ctx.lights) ctx.lights.dispose();
  if (currentStage) { disposeStage(ctx, currentStage); currentStage = null; }
  const stage = buildStage(ctx, meta.id);
  currentStage = stage;
  currentStageId = meta.id;
  ctx.stage = stage;

  // physics static colliders
  buildStagePhysics(ctx, stage.colliders);

  // environment + fixed light pool intensities
  applyStageEnv(ctx, stage.env);

  // destructible objects + stage obstacles
  ctx.stageObstacles = stage.obstacles;
  ctx.destructibles.clearAll();
  ctx.destructibles.spawnAll(stage.layout);
  // v2.1: 정적 소품 콜라이더·반응(소리·데칼·히트마커·파괴) — 반드시 spawnAll 뒤(파괴율 분모 합산)
  ctx.props.build(stage);

  // lights (fixtures + zone mapping)
  ctx.lights.build(stage.lights, stage);

  // player spawn/bounds + UI
  ctx.input.setStage(stage.spawn, stage.bounds);
  ctx.ui.setStageInfo(stage.meta);

  // progress record
  if (!ctx.stageProgress[meta.id]) ctx.stageProgress[meta.id] = { destroyPct: 0, lightsDestroyed: 0, lightsTotal: ctx.lights.total };
  ctx.stageProgress[meta.id].lightsTotal = ctx.lights.total;
  ctx.stageProgress[meta.id].lightsDestroyed = 0;

  ctx.fx.reset();
  ctx.weapons.reset();
  resize(ctx);
  ctx.ui.updateStageCards();
  return stage;
}

function previewStage(id) {
  if (gameState !== 'menu') return;
  if (id === currentStageId) return;
  loadStage(id);
  gameState = 'menu'; ctx.state = 'menu';
  ctx.ui.showMenu(true);
  ctx.ui.showHUD(false);
  ctx.ui.selectStage(id);
}

function startGame(mode, stageId) {
  if (!ctx.ready) return; // 파편 템플릿 준비 전 시작 방지 (v2.1 S-2: 메뉴 먼저 표시)
  if (stageId && stageId !== currentStageId) loadStage(stageId);
  ctx.audio.init();
  ctx.audio.resume();
  game.mode = mode;
  game.score = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 1;
  game.timeLeft = mode === 'time' ? GAME.TIME_ATTACK : 0;
  game.destroyPct = 0;
  ctx.fx.reset();
  ctx.destructibles.reset();
  if (ctx.props) ctx.props.reset();
  if (ctx.lights) ctx.lights.reset();
  ctx.weapons.reset();
  ctx.input.setStage(currentStage.spawn, currentStage.bounds);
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

function switchStage(id) {
  if (!id || id === currentStageId) { if (gameState === 'paused') resumeFromPause(); return; }
  const mode = game.mode || 'free';
  loadStage(id);
  startGame(mode);
}

function resetRoom() {
  if (gameState !== 'playing') return;
  game.score = 0; game.combo = 0; game.comboTimer = 0; game.maxCombo = 1;
  if (game.mode === 'time') game.timeLeft = GAME.TIME_ATTACK;
  game.destroyPct = 0;
  ctx.fx.reset();
  ctx.destructibles.reset();
  if (ctx.props) ctx.props.reset();
  if (ctx.lights) ctx.lights.reset();
  ctx.weapons.reset();
  ctx.input.setStage(currentStage.spawn, currentStage.bounds);
  shakeTrauma = 0; hitStopT = 0;
  ctx.ui.showResult(false);
  ctx.ui.clearPopups();
  ctx.audio.play('pump', null, { gain: 0.45, rate: 1.2 });
}

function pauseGame() {
  if (gameState !== 'playing') return;
  setState('paused');
  ctx.input.setEnabled(false);
  ctx.ui.showPause(true);
  ctx.input.exitPointerLock();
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
    setTimeout(() => { if (gameState === 'paused' && !ctx.input.pointerLocked) resumeGameInternal(); }, 450);
  } else {
    resumeGameInternal();
  }
}

function goMenu() {
  ctx.input.setEnabled(false);
  ctx.input.exitPointerLock();
  ctx.fx.reset();
  if (ctx.destructibles) ctx.destructibles.reset();
  if (ctx.props) ctx.props.reset();
  if (ctx.lights) ctx.lights.reset();
  if (ctx.weapons) ctx.weapons.reset();
  if (currentStage) ctx.input.setStage(currentStage.spawn, currentStage.bounds);
  game.destroyPct = 0;
  if (ctx.stageProgress[currentStageId]) ctx.stageProgress[currentStageId].lightsDestroyed = 0;
  setState('menu');
  ctx.ui.showPause(false);
  ctx.ui.showResult(false);
  ctx.ui.showHUD(false);
  ctx.ui.showMenu(true);
  ctx.ui.selectStage(currentStageId);
  ctx.ui.updateStageCards();
}

function endRound() {
  if (gameState !== 'playing') return;
  setState('ended');
  ctx.input.setEnabled(false);
  ctx.input.exitPointerLock();
  ctx.ui.showPause(false);
  ctx.ui.showResultStats({
    score: game.score, pct: game.destroyPct, maxCombo: game.maxCombo,
    lightsDestroyed: ctx.lights ? ctx.lights.destroyed : 0, lightsTotal: ctx.lights ? ctx.lights.total : 0,
  });
}

function setState(s) { gameState = s; ctx.state = s; }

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
    else if (info && info.kind === 'light') on = true;
    else if (info && info.kind === 'prop') on = true;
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
    if (!on && ctx.lights) {
      for (const fx of ctx.lights.fixtures) {
        if (fx.destroyed) continue;
        _tmpC.copy(fx.pos).sub(_aimOrigin);
        const dist = _tmpC.length();
        if (dist < w.range + fx.radius && _tmpC.normalize().dot(_aimFwd) > cosC) { on = true; break; }
      }
    }
  }
  ctx.ui.setCrosshairTarget(on);
}

// ---------- menu camera ----------
function menuCamera(ms) {
  const mc = currentStage ? currentStage.menuCam : { cx: 0, cz: -1.5, r: 7.2, height: 2.7, lookY: 1.2 };
  const s = ms * 0.001;
  const px = mc.cx + Math.sin(s * 0.14) * mc.r * 0.3 + Math.sin(s * 0.09) * mc.r * 0.16;
  const pz = mc.cz + Math.cos(s * 0.11) * mc.r * 0.38 + mc.r * 0.52;
  camera.position.set(px, mc.height + Math.sin(s * 0.3) * 0.08, pz);
  camera.lookAt(mc.cx, mc.lookY, mc.cz);
  camera.rotation.order = 'YXZ';
}

// one logic tick (no rendering) — shared by the rAF loop and the test stepper
function simulate(gdt, realDt = gdt) {
  ctx.input.update(gdt);
  camera.updateMatrixWorld(true);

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
  if (ctx.props) ctx.props.update(gdt);
  if (ctx.lights) ctx.lights.update(gdt);
  ctx.fx.update(gdt);

  if (game.comboTimer > 0) {
    game.comboTimer -= realDt;
    if (game.comboTimer <= 0) { game.comboTimer = 0; game.combo = 0; }
  }
  const d = ctx.destructibles;
  game.destroyPct = d.totalPoints > 0 ? (d.destroyedPoints / d.totalPoints) * 100 : 0;
  const pg = ctx.stageProgress[currentStageId];
  if (pg) pg.destroyPct = Math.max(pg.destroyPct || 0, game.destroyPct);

  if (game.mode === 'time') {
    game.timeLeft -= realDt;
    if (game.timeLeft <= 0) { game.timeLeft = 0; endRound(); }
  }

  aimTimer -= gdt;
  if (aimTimer <= 0) { aimTimer = 0.06; updateAim(); }

  ctx.ui.updateHUD({
    score: game.score, combo: game.combo, comboMult: fmtMult(comboMultFor(game.combo)), comboTimer: game.comboTimer,
    timeLeft: game.timeLeft, mode: game.mode, destroyPct: game.destroyPct,
    weaponIndex: ctx.weapons.current, cooldowns: ctx.weapons.cooldowns,
    lightsLeft: ctx.lights ? ctx.lights.total - ctx.lights.destroyed : 0,
    lightsTotal: ctx.lights ? ctx.lights.total : 0,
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
    if (ctx.lights) ctx.lights.update(dt);
    ctx.fx.update(dt);
  }

  // v2.1(E-2): 일시정지 중에는 셰이크를 누적/적용하지 않음 (재개 시 카메라가 튀던 문제)
  if (gameState === 'playing') {
    if (shakeTrauma > 0) {
      shakeTrauma = Math.max(0, shakeTrauma - dt * 1.7);
      const s = shakeTrauma * shakeTrauma;
      camera.position.x += (Math.random() * 2 - 1) * 0.055 * s;
      camera.position.y += (Math.random() * 2 - 1) * 0.055 * s;
      camera.rotation.z += (Math.random() * 2 - 1) * 0.04 * s;
      camera.rotation.x += (Math.random() * 2 - 1) * 0.02 * s;
    }
  } else if (gameState === 'paused') {
    shakeTrauma = 0; // 일시정지 진입 시 남은 트라우마 초기화
  }

  ctx.audio.setListener(camera);
  ctx.composer.render();
}

// ---------- boot ----------
async function boot() {
  try {
    document.body.dataset.version = '2.2';
    ctx.ui.showHUD(false);
    ctx.ui.showMenu(true);
    ctx.ui.setLoadProgress(0.02, '환경 준비');

    const assets = await loadAssets((p, label) => {
      ctx.ui.setLoadProgress(0.03 + p * 0.55, label);
    });
    ctx.assets = assets;

    await setupEnvironment(ctx);
    initLightPool(ctx);
    initPost(ctx);
    resize(ctx);

    ctx.ui.setLoadProgress(0.62, 'Rapier 물리 엔진');
    await initRapier();
    createPhysicsWorld(ctx);

    ctx.ui.setLoadProgress(0.68, '파편 절단 템플릿');
    ctx.destructibles = new DestructibleSystem(ctx);

    ctx.ui.setLoadProgress(0.94, '조명 시스템');
    ctx.lights = new LightSystem(ctx);

    ctx.ui.setLoadProgress(0.97, '무기 조립');
    ctx.weapons = new WeaponSystem(ctx);
    ctx.ui.setQualityLabel(ctx.quality);
    ctx.ui.setMuteLabel(ctx.audio.muted);
    // v2.1(S-2): 스토어/리뷰가 2초 만에 잡아도 로딩 바가 아니라 메뉴(스테이지 선택)가 보이도록
    //   에셋·스테이지 준비가 끝나면 바로 메뉴를 띄우고, 무거운 파편 템플릿은 메뉴 뒤에서 마저 만든다.
    ctx.ui.setLoadProgress(0.99, '스테이지 준비');
    loadStage('warehouse');

    window.addEventListener('resize', () => resize(ctx));
    document.addEventListener('gesturestart', (e) => e.preventDefault());

    if (!ctx.audio.supported) ctx.ui.setAudioNotice(true);
    setState('menu');
    ctx.ui.showMenu(true);
    ctx.ui.showHUD(false);
    ctx.ui.showReady(true); // 스테이지 카드는 즉시 표시, 로딩 박스는 템플릿 준비 중 표시
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });

    await ctx.destructibles.buildTemplates((p, key) => {
      ctx.ui.setLoadProgress(0.7 + p * 0.29, `파편 절단 템플릿 ${key}`);
    });
    ctx.ready = true;
    ctx.ui.setLoadProgress(1, '완료');
    ctx.ui.hideLoadingBox();
  } catch (err) {
    console.error('[SMASH] boot failed', err);
    const lb = document.getElementById('load-label');
    if (lb) lb.textContent = '초기화 실패: ' + (err && err.message ? err.message : err);
    window.__SMASH_ERROR = String(err && err.stack || err);
  }
}

// ---------- test / debug API ----------
window.__SMASH = {
  ctx, game, version: '2.2',
  get state() { return gameState; },
  ready: () => !!ctx.ready,
  stages: () => STAGE_LIST.map((s) => ({ id: s.id, num: s.num, name: s.name, short: s.short, icon: s.icon, indoor: s.indoor })),
  stage: () => currentStageId,
  start: (mode = 'free', stageId = null) => startGame(mode, stageId),
  switchStage: (id) => switchStage(id),
  loadStage: (id) => loadStage(id),
  goMenu: () => goMenu(),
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
  lights: () => ctx.lights.stats(),
  lightStats: () => ctx.lights.stats(),
  propStats: () => ctx.props ? ctx.props.stats() : null,
  decalStats: () => ctx.fx ? ({ holes: ctx.fx.decalCount, dents: ctx.fx.dentCount, scorch: ctx.fx.scorchCount, ...ctx.fx.decalStats() }) : null,
  decalList: () => ctx.fx ? ctx.fx.decalList() : [],
  hitstopRemaining: () => hitStopT,
  hitstopLog: () => ctx.__hitstopLog.slice(),
  buzzLog: () => ctx.__buzzLog.slice(),
  recoil: () => ({ pitch: ctx.input.recoilPitch, yaw: ctx.input.recoilYaw, roll: ctx.input.recoilRoll }),
  propsNear: (x, y, z, maxD = 3) => ctx.props ? ctx.props.props.filter((p) => !p.destroyed && Math.hypot(p.x - x, p.y - y, p.z - z) <= maxD).map((p) => ({ mat: p.mat, x: p.x, y: p.y, z: p.z, hp: p.hp, maxHp: p.maxHp, breakable: p.breakable, label: p.label })) : [],
  breakLight: (i, dmg = 9999) => {
    const fx = ctx.lights.fixtures[i];
    if (!fx) return false;
    return ctx.lights.hit(fx, dmg, fx.pos.clone(), new THREE.Vector3(0, -1, 0), 8);
  },
  breakAllLights: () => { let n = 0; for (let i = 0; i < ctx.lights.fixtures.length; i++) if (ctx.lights.forceBreak(i)) n++; return n; },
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
  getStats: () => {
    const ds = ctx.destructibles ? ctx.destructibles.stats() : null;
    return {
      state: gameState, mode: game.mode, stage: currentStageId, score: game.score, combo: game.combo, maxCombo: game.maxCombo,
      timeLeft: game.timeLeft, destroyPct: game.destroyPct,
      destroyed: ds ? ds.destroyed : 0, total: ds ? ds.total : 0,
      debris: ds ? ds.debris : 0, rubble: ds ? ds.rubble : 0, rubbleBatches: ds ? ds.rubbleBatches : 0,
      debrisL2: ds ? ds.debrisL2 : 0, secondaryEvents: ds ? ds.secondaryEvents : 0,
      dynamicBodies: ds ? ds.dynamicBodies : 0, awakeBodies: ds ? ds.awakeBodies : 0,
      maxDynamic: ds ? ds.maxDynamic : 0, hardDynamic: ds ? ds.hardDynamic : 0, maxDebris: ds ? ds.maxDebris : 0,
      lightsDestroyed: ctx.lights ? ctx.lights.destroyed : 0, lightsTotal: ctx.lights ? ctx.lights.total : 0,
      rocketCount: ctx.weapons ? ctx.weapons.rockets.length : 0,
      grenadeCount: ctx.weapons ? ctx.weapons.grenades.length : 0,
      weapon: ctx.weapons ? ctx.weapons.current : 0,
      yaw: ctx.input.yaw, pitch: ctx.input.pitch, pos: ctx.input.pos.toArray(),
      inputMode: ctx.input.inputMode, pointerLocked: ctx.input.pointerLocked, lockFallback: !!ctx.input.lockFallback,
      quality: ctx.quality, fps,
      fov: camera.fov, aspect: camera.aspect,
      hfov: 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 180 / Math.PI,
    };
  },
  templates: () => ctx.destructibles.stats().templates,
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
