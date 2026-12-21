// ============================================================
// SMASH ZERO — renderer, environment (HDRI IBL), room, lights, post
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ROOM, QUALITY, TABLES } from './config.js';

export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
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
  scene.fog = new THREE.FogExp2(0x0a0d12, 0.011);
  hdr.dispose();
  pmrem.dispose();
}

// ---------- helpers ----------
function texRepeat(tex, rx, ry) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

function pbrMaterial(texSet, rx, ry, opts = {}) {
  const { tint = 0xffffff, normalStrength = 1, roughness = 1, metalness = 1, envMapIntensity = 1, ao = true } = opts;
  const map = texRepeat(texSet.map, rx, ry);
  const arm = texRepeat(texSet.arm, rx, ry);
  const nor = texRepeat(texSet.normal, rx, ry);
  return new THREE.MeshStandardMaterial({
    map, normalMap: nor, normalScale: new THREE.Vector2(normalStrength, normalStrength),
    roughnessMap: arm, metalnessMap: arm, aoMap: ao ? arm : null,
    roughness, metalness, color: tint, envMapIntensity,
  });
}

export function buildRoom(ctx) {
  const { scene, assets } = ctx;
  const T = assets.textures;
  const room = new THREE.Group();
  room.name = 'room';
  scene.add(room);
  ctx.room = room;

  const W = ROOM.hw * 2, D = ROOM.hd * 2, H = ROOM.h;

  // ---- floor ----
  const floorMat = pbrMaterial(T.floor, W / 2.6, D / 2.6, { tint: 0xa6a29b, normalStrength: 1.1, envMapIntensity: 0.7 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), floorMat);
  floor.position.set(0, -0.1, 0);
  floor.receiveShadow = true;
  room.add(floor);
  ctx.floorMat = floorMat;

  // ---- ceiling ----
  const ceilMat = pbrMaterial(T.wall, W / 3.2, D / 3.2, { tint: 0x363b43, envMapIntensity: 0.4 });
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), ceilMat);
  ceil.position.set(0, H + 0.1, 0);
  room.add(ceil);

  // ---- walls ----
  const wallMatX = pbrMaterial(T.wall, D / 3.2, H / 3.2, { tint: 0x9d978e, normalStrength: 1.25, envMapIntensity: 0.65 });
  const wallMatZ = pbrMaterial(T.wall, W / 3.2, H / 3.2, { tint: 0x9d978e, normalStrength: 1.25, envMapIntensity: 0.65 });
  const wallGeoX = new THREE.BoxGeometry(0.3, H, D);
  const wallGeoZ = new THREE.BoxGeometry(W, H, 0.3);
  const mkWall = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; room.add(m); return m; };
  mkWall(wallGeoX, wallMatX, -ROOM.hw - 0.15, H / 2, 0);
  mkWall(wallGeoX, wallMatX, ROOM.hw + 0.15, H / 2, 0);
  mkWall(wallGeoZ, wallMatZ, 0, H / 2, ROOM.hd + 0.15);
  mkWall(wallGeoZ, wallMatZ, 0, H / 2, -ROOM.hd - 0.15);

  // ---- steel ceiling beams & columns trusses ----
  const steelMat = pbrMaterial(T.metal, 2, 0.6, { tint: 0x3a4048, normalStrength: 0.9, envMapIntensity: 0.8 });
  const beamGeoZ = new THREE.BoxGeometry(W, 0.3, 0.16);
  for (const z of [-6.4, -2.2, 2.0, 6.2]) {
    const b = new THREE.Mesh(beamGeoZ, steelMat);
    b.position.set(0, H - 0.22, z); b.castShadow = false; room.add(b);
  }
  const beamGeoX = new THREE.BoxGeometry(0.16, 0.22, D);
  for (const x of [-5.2, 5.2]) {
    const b = new THREE.Mesh(beamGeoX, steelMat);
    b.position.set(x, H - 0.32, 0); room.add(b);
  }

  // ---- roller shutter door (center of back wall) ----
  const shutterMat = pbrMaterial(T.metal, 1.6, 5.5, { tint: 0x8c959e, normalStrength: 0.8, envMapIntensity: 0.85 });
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.8, 0.09), shutterMat);
  shutter.position.set(0, 1.9, -ROOM.hd + 0.01);
  shutter.receiveShadow = true;
  room.add(shutter);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.8, roughness: 0.45 });
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.0, 0.16), frameMat);
    post.position.set(s * 1.0, 2.0, -ROOM.hd + 0.06); room.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 0.18), frameMat);
  lintel.position.set(0, 3.95, -ROOM.hd + 0.06); room.add(lintel);

  // ---- ceiling lamp fixtures (emissive for bloom) ----
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffe8c8, emissiveIntensity: 3.6, roughness: 0.4 });
  const lampFrameMat = new THREE.MeshStandardMaterial({ color: 0x202328, metalness: 0.7, roughness: 0.5 });
  const lampPositions = [[-5.5, -4.4], [0, -4.4], [5.5, -4.4], [-5.5, 2.6], [0, 2.6], [5.5, 2.6]];
  ctx.lamps = [];
  for (const [x, z] of lampPositions) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.5), lampFrameMat);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 0.34), lampMat);
    tube.position.y = -0.05;
    g.add(frame, tube);
    g.position.set(x, H - 0.52, z);
    room.add(g);
    ctx.lamps.push(g);
  }

  // ---- workbenches ----
  const tableMat = pbrMaterial(T.plywood, 2.6, 0.8, { tint: 0xcdb394, normalStrength: 1.0, envMapIntensity: 0.7, metalness: 0.05 });
  const legMat = pbrMaterial(T.metal, 0.6, 0.6, { tint: 0x3c424a, envMapIntensity: 0.8 });
  ctx.tables = [];
  for (const t of TABLES) {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(t.w, 0.08, t.d), tableMat);
    top.position.y = t.h - 0.04;
    top.castShadow = true; top.receiveShadow = true;
    g.add(top);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(t.w - 0.1, 0.12, t.d - 0.1), legMat);
    apron.position.y = t.h - 0.14; g.add(apron);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, t.h - 0.08, 0.09), legMat);
      leg.position.set(sx * (t.w / 2 - 0.14), (t.h - 0.08) / 2, sz * (t.d / 2 - 0.12));
      leg.castShadow = true;
      g.add(leg);
    }
    g.position.set(t.x, 0, t.z);
    room.add(g);
    ctx.tables.push(g);
  }

  // ---- lights ----
  const q = QUALITY[ctx.quality].lights;
  const key = new THREE.DirectionalLight(0xfff0da, q.dir);
  key.position.set(6.5, 11.5, 7.5);
  key.target.position.set(-0.5, 0, -2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(QUALITY[ctx.quality].shadowSize, QUALITY[ctx.quality].shadowSize);
  key.shadow.camera.left = -13; key.shadow.camera.right = 13;
  key.shadow.camera.top = 13; key.shadow.camera.bottom = -13;
  key.shadow.camera.near = 1; key.shadow.camera.far = 36;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.035;
  key.shadow.radius = 2.5;
  scene.add(key, key.target);
  ctx.keyLight = key;

  ctx.pointLights = [];
  const pPlace = [[-5.5, 5.35, -3.2], [5.5, 5.35, -3.2], [0, 5.35, 2.4]];
  for (const [x, y, z] of pPlace) {
    const p = new THREE.PointLight(0xffe3bb, q.point, 24, 2);
    p.position.set(x, y, z);
    scene.add(p);
    ctx.pointLights.push(p);
  }
  // warm spotlight over the center destruction zone
  const spot = new THREE.SpotLight(0xffedd6, 110, 20, 0.72, 0.65, 1.7);
  spot.position.set(0.2, 5.6, -0.2);
  spot.target.position.set(0.2, 0, -0.4);
  scene.add(spot, spot.target);
  ctx.spotLight = spot;

  // subtle fill from the front (keeps silhouettes readable)
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.22);
  fill.position.set(-4, 5, 9);
  scene.add(fill);
  ctx.fillLight = fill;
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
  const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatioCap) * (ctx.renderScale || 1);
  ctx.renderer.setPixelRatio(pr);
  if (ctx.keyLight) {
    if (ctx.keyLight.shadow.map) { ctx.keyLight.shadow.map.dispose(); ctx.keyLight.shadow.map = null; }
    ctx.keyLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    ctx.keyLight.intensity = q.lights.dir;
  }
  if (ctx.pointLights) for (const p of ctx.pointLights) p.intensity = q.lights.point;
  ctx.scene.environmentIntensity = q.lights.env;
  ctx.renderer.toneMappingExposure = q.lights.exposure;
  if (ctx.bloomPass) {
    ctx.bloomPass.strength = q.bloom.strength;
    ctx.bloomPass.radius = q.bloom.radius;
    ctx.bloomPass.threshold = q.bloom.threshold;
  }
  if (ctx.fx) ctx.fx.setScale(q.fxScale);
  if (ctx.destructibles) ctx.destructibles.maxDebris = q.maxDebris;
  if (ctx.weapons) ctx.weapons.debrisShadows = q.debrisShadows;
  resize(ctx);
}

export function resize(ctx) {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio || 1, ctx.q ? ctx.q.pixelRatioCap : 2) * (ctx.renderScale || 1);
  ctx.renderer.setPixelRatio(pr);
  ctx.renderer.setSize(w, h, false);
  if (ctx.camera) {
    ctx.camera.aspect = w / h;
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
  if (ctx.audio) ctx.audio.setListener(ctx.camera);
}
