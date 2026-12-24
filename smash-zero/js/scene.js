// ============================================================
// SMASH ZERO v2 — renderer, environment (HDRI IBL), fixed light pool,
// stage environment application, post-processing
// ★ 조명 파괴 렉 방지: 광원 풀은 부팅 시 고정 생성. 게임 중 add/remove/visible 금지.
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { QUALITY, CAMERA } from './config.js';

// ------------------------------------------------------------
// Camera FOV: 세로(포트레이트)에서도 수평 FOV를 최소한 확보 (P0-1)
// ------------------------------------------------------------
export function computeWorldFov(aspect) {
  const base = THREE.MathUtils.degToRad(CAMERA.baseVFov);
  const minV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAMERA.minHFov) / 2) / Math.max(0.01, aspect));
  const vRad = Math.min(THREE.MathUtils.degToRad(CAMERA.maxVFov), Math.max(base, minV));
  return THREE.MathUtils.radToDeg(vRad);
}

// v2.2: 스마트 DPR 스케일링 — 기기 DPR을 화질 상한(고화질 2.0 · 중화질 1.25)으로 제한
//   (Retina 폰에서도 텍스처·엣지가 선명하되 과도한 픽셀 부담으로 크래시하지 않게)
export function pixelRatioFor(q, renderScale = 1) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cap = q && q.pixelRatioCap ? q.pixelRatioCap : 2;
  return Math.min(dpr, cap) * (renderScale || 1);
}

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(Math.max(1, window.devicePixelRatio || 1), 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

export async function setupEnvironment(ctx) {
  const { renderer, scene, assets } = ctx;
  const hdr = assets.hdri;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(hdr);
  scene.environment = rt.texture;
  scene.environmentIntensity = QUALITY[ctx.quality].lights.env;
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.FogExp2(0x0d1117, 0.0085);
  hdr.dispose();
  pmrem.dispose();
}

// ------------------------------------------------------------
// 고정 광원 풀 (부팅 시 1회 생성, 이후 절대 add/remove/visible 안 함)
// key Directional(그림자) 1 + Hemisphere 1 + 구역 PointLight 3 + SpotLight 1
// (muzzle·vmLight·rocket·flash는 weapons/FX가 부팅 시 각 1개 생성)
// ------------------------------------------------------------
export function initLightPool(ctx) {
  const { scene } = ctx;
  const q = QUALITY[ctx.quality];

  const key = new THREE.DirectionalLight(0xfff0da, q.lights.dir);
  key.position.set(6.5, 11.5, 7.5);
  key.target.position.set(-0.5, 0, -2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(q.shadowSize, q.shadowSize);
  key.shadow.camera.left = -16; key.shadow.camera.right = 16;
  key.shadow.camera.top = 16; key.shadow.camera.bottom = -16;
  key.shadow.camera.near = 1; key.shadow.camera.far = 60;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.035;
  key.shadow.radius = 2.5;
  scene.add(key, key.target);
  ctx.keyLight = key;

  const hemi = new THREE.HemisphereLight(0xc6d8f2, 0x50473c, q.lights.hemi);
  scene.add(hemi);
  ctx.hemiLight = hemi;

  ctx.pointLights = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PointLight(0xffe3bb, q.lights.point, 24, 2);
    p.position.set((i - 1) * 5.5, 5.35, -3.2);
    scene.add(p);
    ctx.pointLights.push(p);
  }

  const spot = new THREE.SpotLight(0xffedd6, 0, 20, 0.72, 0.65, 1.7);
  spot.position.set(0.2, 5.6, -0.2);
  spot.target.position.set(0.2, 0, -0.4);
  scene.add(spot, spot.target);
  ctx.spotLight = spot;

  // v2.2: 고정 림/백 필 라이트 1개(그림자 없음 · 부팅 1회 생성, 게임 중 add/remove 금지)
  //   키 라이트 반대 방향의 차가운 방향광 — 실루엣·엣지 대비를 높여 어두운 모바일 화면에서도 형체가 살아남
  const rimI = q.lights.rim ?? 0.62;
  const rim = new THREE.DirectionalLight(0x9fc4ff, rimI);
  rim.position.set(-7, 7, -8);
  rim.target.position.set(0, 1.2, 0);
  scene.add(rim, rim.target);
  ctx.rimLight = rim;

  ctx.envBase = {
    zone: ctx.pointLights.map((p) => ({ color: p.color.getHex(), intensity: q.lights.point, distance: 24 })),
    spot: { color: 0xffedd6, intensity: 0, pos: [0.2, 5.6, -0.2], target: [0.2, 0, -0.4], angle: 0.72, penumbra: 0.65, distance: 20, decay: 1.7 },
    key: { color: 0xfff0da, intensity: q.lights.dir, pos: [6.5, 11.5, 7.5], target: [-0.5, 0, -2.2] },
    hemi: { sky: 0xc6d8f2, ground: 0x50473c, intensity: q.lights.hemi },
    rim: { color: 0x9fc4ff, intensity: rimI, pos: [-7, 7, -8], target: [0, 1.2, 0] },
    envInt: q.lights.env,
    exposure: q.lights.exposure,
    fogColor: 0x0d1117,
    fogDensity: 0.0085,
    bg: 0x05070a,
    keyIsSun: false,
    dim: { keyMul: 0.16, hemiMul: 0.18, envMul: 0.12 },
  };
}

/** 스테이지 환경(하늘·안개·기본 광량·구역 등)을 고정 풀에 적용 */
export function applyStageEnv(ctx, env) {
  const { scene, renderer } = ctx;
  const qn = ctx.quality;
  const isMed = qn === 'medium';
  const b = ctx.envBase;

  scene.background = env.bg !== null && env.bg !== undefined ? new THREE.Color(env.bg) : null;
  if (env.fog) { scene.fog = new THREE.FogExp2(env.fog.color, env.fog.density); }
  else scene.fog = null;

  // key (그림자 방향광) = 실내 메인등 / 야외 태양
  b.key = {
    color: env.key.color, intensity: env.key.intensity * (isMed ? 1.0 : 1.0),
    pos: env.key.pos, target: env.key.target,
  };
  Object.assign(b, { keyIsSun: !!env.key.isSun });
  ctx.keyLight.color.setHex(env.key.color);
  ctx.keyLight.intensity = b.key.intensity * (ctx.lightState ? ctx.lightState.keyFactor() : 1);
  ctx.keyLight.position.set(...env.key.pos);
  ctx.keyLight.target.position.set(...env.key.target);
  ctx.keyLight.target.updateMatrixWorld();
  const sb = env.key.shadowBounds || 16;
  const sc = ctx.keyLight.shadow.camera;
  sc.left = -sb; sc.right = sb; sc.top = sb; sc.bottom = -sb;
  sc.near = env.key.shadowNear || 1; sc.far = env.key.shadowFar || 60;
  sc.updateProjectionMatrix();

  // hemi
  b.hemi = { sky: env.hemi.sky, ground: env.hemi.ground, intensity: env.hemi.intensity * (isMed ? 1.16 : 1) };
  ctx.hemiLight.color.setHex(env.hemi.sky);
  ctx.hemiLight.groundColor.setHex(env.hemi.ground);
  ctx.hemiLight.intensity = b.hemi.intensity * (ctx.lightState ? ctx.lightState.hemiFactor() : 1);

  // 구역 PointLight 3개
  for (let i = 0; i < 3; i++) {
    const z = env.zones[i] || env.zones[env.zones.length - 1];
    b.zone[i] = {
      color: z.color, intensity: z.intensity * (isMed ? 1.0 : 1), distance: z.distance,
      pos: z.pos,
    };
    const p = ctx.pointLights[i];
    p.color.setHex(z.color);
    p.distance = z.distance;
    p.position.set(...z.pos);
    p.intensity = b.zone[i].intensity * (ctx.lightState ? ctx.lightState.zoneFactor(i) : 1);
  }

  // SpotLight (갤러리/야외 연출용 — 없으면 intensity 0 유지, 존재는 고정)
  const sp = env.spot || { intensity: 0, color: 0xffedd6, pos: [0, 6, 0], target: [0, 0, 0], angle: 0.7, penumbra: 0.6, distance: 22 };
  b.spot = { color: sp.color, intensity: sp.intensity * (isMed ? 1.0 : 1), pos: sp.pos, target: sp.target, angle: sp.angle, penumbra: sp.penumbra, distance: sp.distance };
  ctx.spotLight.color.setHex(sp.color);
  ctx.spotLight.angle = sp.angle; ctx.spotLight.penumbra = sp.penumbra; ctx.spotLight.distance = sp.distance;
  ctx.spotLight.position.set(...sp.pos);
  ctx.spotLight.target.position.set(...sp.target);
  ctx.spotLight.target.updateMatrixWorld();
  ctx.spotLight.intensity = b.spot.intensity * (ctx.lightState ? ctx.lightState.spotFactor() : 1);

  // v2.2: 림/백 필 라이트 (방향성 엣지 대비 — 모바일 중화질보정 1.12배)
  if (ctx.rimLight) {
    const rm = env.rim || { color: 0x9fc4ff, intensity: 0.62, pos: [-7, 7, -8], target: [0, 1.2, 0] };
    b.rim = { color: rm.color, intensity: rm.intensity * (isMed ? 1.12 : 1), pos: rm.pos || [-7, 7, -8], target: rm.target || [0, 1.2, 0] };
    ctx.rimLight.color.setHex(rm.color);
    ctx.rimLight.position.set(...b.rim.pos);
    ctx.rimLight.target.position.set(...b.rim.target);
    ctx.rimLight.target.updateMatrixWorld();
    ctx.rimLight.intensity = b.rim.intensity * (ctx.lightState ? ctx.lightState.hemiFactor() : 1);
  }

  b.envInt = env.envInt * (isMed ? 1.05 : 1);
  b.exposure = env.exposure * (isMed ? 1.02 : 1);
  b.dim = env.dim || { keyMul: 0.16, hemiMul: 0.18, envMul: 0.12 };
  b.fogColor = env.fog ? env.fog.color : null;
  b.fogDensity = env.fog ? env.fog.density : 0;
  b.bg = env.bg;

  scene.environmentIntensity = b.envInt * (ctx.lightState ? ctx.lightState.envFactor() : 1);
  renderer.toneMappingExposure = b.exposure;
}

export function initPost(ctx) {
  const { renderer, scene, camera } = ctx;
  const w = window.innerWidth, h = window.innerHeight;
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.55, 0.85);
  const output = new OutputPass();
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(fxaa);
  ctx.composer = composer;
  ctx.bloomPass = bloom;
  ctx.fxaaPass = fxaa;
  applyQuality(ctx, ctx.quality);
}

export function applyQuality(ctx, name) {
  const q = QUALITY[name] || QUALITY.high;
  ctx.quality = name;
  ctx.q = q;
  const pr = pixelRatioFor(q, ctx.renderScale);
  ctx.renderer.setPixelRatio(pr);
  if (ctx.keyLight) {
    if (ctx.keyLight.shadow.map) { ctx.keyLight.shadow.map.dispose(); ctx.keyLight.shadow.map = null; }
    ctx.keyLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    ctx.keyLight.shadow.needsUpdate = true;
  }
  // ★ 광원 visible 토글 금지 — 세기 배율만 갱신
  if (ctx.lightState) ctx.lightState.refresh();
  if (ctx.bloomPass) {
    ctx.bloomPass.enabled = !!q.bloom;
    if (q.bloom) {
      ctx.bloomPass.strength = q.bloom.strength;
      ctx.bloomPass.radius = q.bloom.radius;
      ctx.bloomPass.threshold = q.bloom.threshold;
    }
  }
  if (ctx.fx) ctx.fx.setScale(q.fxScale);
  if (ctx.destructibles) {
    ctx.destructibles.maxDebris = q.maxDebris;
    ctx.destructibles.maxRubblePieces = q.maxRubblePieces;
    ctx.destructibles.maxFragsPerObject = q.maxFragsPerObject;
    ctx.destructibles.maxDynamic = q.maxDynamicBodies;
    ctx.destructibles.hardDynamic = q.hardDynamicBodies;
    ctx.destructibles.secondaryFrac = q.secondaryFrac;
    ctx.destructibles.debrisShadows = q.debrisShadows;
    ctx.destructibles.smallCastShadow = q.smallCastShadow;
    ctx.destructibles.applyShadowPolicy();
  }
  if (ctx.weapons) ctx.weapons.debrisShadows = q.debrisShadows;
  resize(ctx);
}

export function resize(ctx) {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = pixelRatioFor(ctx.q, ctx.renderScale);
  ctx.renderer.setPixelRatio(pr);
  ctx.renderer.setSize(w, h, false);
  if (ctx.camera) {
    const aspect = w / Math.max(1, h);
    ctx.camera.aspect = aspect;
    ctx.camera.fov = computeWorldFov(aspect);
    ctx.camera.updateProjectionMatrix();
  }
  if (ctx.composer) {
    ctx.composer.setPixelRatio(pr);
    ctx.composer.setSize(w, h);
  }
  if (ctx.fxaaPass) {
    ctx.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
  }
  if (ctx.fx) ctx.fx.setViewport(h * pr, ctx.camera.fov);
  if (ctx.lights) ctx.lights.setViewport(h * pr, ctx.camera.fov);
  if (ctx.audio) ctx.audio.setListener(ctx.camera);
}

// ------------------------------------------------------------
// 같은 재질의 정적 메쉬를 하나로 병합해 draw call을 줄인다
// ------------------------------------------------------------
export function mergeStatics(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const toRemove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noMerge) return;
    if (!o.material || Array.isArray(o.material)) return;
    const geo = o.geometry;
    if (!geo || !geo.attributes.position || !geo.attributes.normal || !geo.attributes.uv) return;
    if (o.material.transparent && o.material.opacity < 0.99) return; // 투명 유리는 병합하지 않음
    const key = o.material.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    let g = groups.get(key);
    if (!g) { g = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geoms: [] }; groups.set(key, g); }
    const cg = geo.clone();
    cg.applyMatrix4(o.matrixWorld);
    const ng = cg.index ? cg.toNonIndexed() : cg;
    if (ng !== cg) cg.dispose();
    // attributes normalize (position/normal/uv only)
    for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
    g.geoms.push(ng);
    toRemove.push(o);
  });
  for (const o of toRemove) { if (o.parent) o.parent.remove(o); }
  let mergedCount = 0;
  for (const g of groups.values()) {
    if (!g.geoms.length) continue;
    let geom = null;
    if (g.geoms.length === 1) geom = g.geoms[0];
    else {
      geom = BufferGeometryUtils.mergeGeometries(g.geoms, false);
      if (geom) g.geoms.forEach((x) => x.dispose());
    }
    if (!geom) continue;
    const m = new THREE.Mesh(geom, g.mat);
    m.castShadow = g.cast; m.receiveShadow = g.receive;
    m.name = 'static_merged';
    m.userData.staticMerged = true;
    root.add(m); mergedCount++;
  }
  return { mergedGroups: mergedCount, sources: toRemove.length };
}
