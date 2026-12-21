// ============================================================
// SMASH ZERO — destructible objects, real-time Voronoi fracture
// (three-pinata), Rapier debris, explosions & chain reactions
// ============================================================
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { DestructibleMesh, FractureOptions } from '@dgreenheck/three-pinata';
import { OBJECT_TYPES, LAYOUT, TABLES, PLAYER } from './config.js';
import { quatFromYaw, CG } from './physics.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _eW = new THREE.Euler();
const _qW = new THREE.Quaternion();
const rnd = (a, b) => a + Math.random() * (b - a);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const BREAK_SOUND = { ceramic: 'ceramicBreak', glass: 'glassBreak', wood: 'woodBreak', brick: 'brickBreak', metal: 'metalBreak' };
const BOTTLE_NODES = ['wine_bottles_01_bordeaux', 'wine_bottles_01_alsace', 'wine_bottles_01_burgundy', 'wine_bottles_01_champagne'];

// ---------- geometry helpers ----------
function sanitizeForFracture(geom) {
  let g = geom.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  g = BufferGeometryUtils.mergeVertices(g, 1e-4);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function scaleBoxUV(geom, perMeter) {
  const pos = geom.attributes.position, nor = geom.attributes.normal, uv = geom.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (nx >= ny && nx >= nz) { u = pos.getZ(i) * perMeter; v = pos.getY(i) * perMeter; }
    else if (ny >= nx && ny >= nz) { u = pos.getX(i) * perMeter; v = pos.getZ(i) * perMeter; }
    else { u = pos.getX(i) * perMeter; v = pos.getY(i) * perMeter; }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function boxGeom(w, h, d, perMeter) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  scaleBoxUV(g, perMeter);
  return g;
}

export class DestructibleSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.assets = ctx.assets;
    this.templates = new Map();
    this.objs = [];
    this.debris = [];
    this.pending = [];
    this.time = 0;
    this.maxDebris = ctx.q ? ctx.q.maxDebris : 150;
    this.debrisShadows = ctx.q ? ctx.q.debrisShadows : true;
    this.totalPoints = 0;
    this.destroyedPoints = 0;
    this.destroyedCount = 0;
    this._nextId = 1;
    this._prepMaterials();
  }

  _tex(tex, rx = 1, ry = 1) {
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  }

  _prepMaterials() {
    const T = this.assets.textures;
    const { map, normal, arm } = T.plywood;
    this.crateMat = new THREE.MeshStandardMaterial({
      map: this._tex(map), normalMap: this._tex(normal), roughnessMap: this._tex(arm), metalnessMap: this._tex(arm),
      roughness: 1, metalness: 1, color: 0xe0c39c, envMapIntensity: 0.8,
    });
    this.crateFrameMat = new THREE.MeshStandardMaterial({
      map: this._tex(map), normalMap: this._tex(normal), roughnessMap: this._tex(arm), metalnessMap: this._tex(arm),
      roughness: 1, metalness: 1, color: 0x8f6e4c, envMapIntensity: 0.7,
    });
    const B = T.brick;
    this.brickMat = new THREE.MeshStandardMaterial({
      map: this._tex(B.map), normalMap: this._tex(B.normal), roughnessMap: this._tex(B.arm), metalnessMap: this._tex(B.arm),
      roughness: 1, metalness: 1, color: 0xd9c9bd, envMapIntensity: 0.75,
    });
    // inner fracture faces
    this.innerCeramic = new THREE.MeshStandardMaterial({ color: 0xa65a38, roughness: 0.92, metalness: 0.0 });
    this.innerGlass = new THREE.MeshStandardMaterial({ color: 0x4d7a66, roughness: 0.12, metalness: 0.25, envMapIntensity: 1.6 });
    this.innerWood = new THREE.MeshStandardMaterial({ color: 0xa47c4e, roughness: 0.9, metalness: 0.0 });
    this.innerBrick = new THREE.MeshStandardMaterial({ color: 0x8f4f3b, roughness: 0.95, metalness: 0.0 });
    this.innerMetal = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.48, metalness: 0.85 });

    // shared procedural geometries
    this.geoms = {
      crate1: boxGeom(1.0, 1.0, 1.0, 1.15),
      crate075: boxGeom(0.75, 0.75, 0.75, 1.35),
      pillar_tall: boxGeom(0.9, 6.2, 0.9, 0.78),
      pillar_short: boxGeom(0.9, 1.2, 0.9, 0.9),
    };

    // upgrade gltf materials slightly
    const boost = (root, env = 1.1) => {
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { if (m && 'envMapIntensity' in m) m.envMapIntensity = env; }
        }
      });
    };
    boost(this.assets.models.vase.scene, 1.15);
    boost(this.assets.models.tv.scene, 1.1);
    boost(this.assets.models.drum.scene, 1.25);
    boost(this.assets.models.barrel.scene, 1.15);
    boost(this.assets.models.bottles.scene, 1.3);
  }

  _firstMesh(root) { let r = null; root.traverse((o) => { if (!r && o.isMesh) r = o; }); return r; }

  _bottleNode(variant) {
    const sc = this.assets.models.bottles.scene;
    return sc.getObjectByName(BOTTLE_NODES[variant]) || sc.children[variant] || sc.children[0];
  }

  // ---------- fracture templates (three-pinata) ----------
  _makeTemplate(key, geometry, outerMat, innerMat, fragCount) {
    const g = sanitizeForFracture(geometry);
    const frags = [];
    try {
      const dm = new DestructibleMesh(g, outerMat, innerMat);
      const opts = new FractureOptions({
        fractureMethod: 'voronoi', fragmentCount: fragCount,
        voronoiOptions: { mode: '3D' },
      });
      const out = dm.fracture(opts);
      for (const f of out) {
        const fg = f.geometry;
        if (!fg.attributes.position || fg.attributes.position.count < 4) continue;
        fg.computeBoundingBox(); fg.computeBoundingSphere();
        const pa = fg.attributes.position;
        const n = pa.count;
        const stride = Math.max(1, Math.floor(n / 120));
        const pts = [];
        for (let i = 0; i < n; i += stride) pts.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        if (pts.length < 12) for (let i = 0; i < n; i++) pts.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        const size = new THREE.Vector3(); fg.boundingBox.getSize(size);
        frags.push({
          geom: fg,
          mats: f.material,
          center: f.position.clone(),
          hull: new Float32Array(pts),
          radius: Math.max(0.02, fg.boundingSphere.radius),
          box: { hx: Math.max(0.012, size.x / 2), hy: Math.max(0.012, size.y / 2), hz: Math.max(0.012, size.z / 2) },
        });
      }
    } catch (e) {
      console.warn('[SMASH] fracture fallback for', key, e && e.message);
    }
    if (frags.length === 0) this._fallbackFragments(g, outerMat, innerMat, frags);
    this.templates.set(key, { key, frags, count: frags.length });
    return frags.length;
  }

  _fallbackFragments(g, outerMat, innerMat, frags) {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const s = new THREE.Vector3(); bb.getSize(s); const c = new THREE.Vector3(); bb.getCenter(c);
    const nx = 2, ny = 2, nz = 2;
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) {
      const hx = s.x / nx / 2, hy = s.y / ny / 2, hz = s.z / nz / 2;
      const fg = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
      fg.computeBoundingBox(); fg.computeBoundingSphere();
      const pa = fg.attributes.position; const pts = [];
      for (let i = 0; i < pa.count; i++) pts.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      frags.push({
        geom: fg, mats: [outerMat, innerMat],
        center: new THREE.Vector3(bb.min.x + hx + ix * hx * 2, bb.min.y + hy + iy * hy * 2, bb.min.z + hz + iz * hz * 2),
        hull: new Float32Array(pts), radius: Math.hypot(hx, hy, hz) * 0.6,
        box: { hx, hy, hz },
      });
    }
  }

  async buildTemplates(onProgress) {
    const M = this.assets.models;
    const jobs = [];

    // scanned / authored models
    const vaseMesh = this._firstMesh(M.vase.scene);
    jobs.push(['vase', vaseMesh.geometry, vaseMesh.material, this.innerCeramic, 14]);

    // bottles (4 variants) — fracture the glass body mesh
    for (let v = 0; v < 4; v++) {
      const node = this._bottleNode(v);
      let glass = null;
      node.traverse((o) => { if (!glass && o.isMesh && o.material && /glass/i.test(o.material.name)) glass = o; });
      if (!glass) glass = this._firstMesh(node);
      jobs.push(['bottle' + v, glass.geometry, glass.material, this.innerGlass, 12]);
    }

    const tvMesh = this._firstMesh(M.tv.scene);
    jobs.push(['tv', tvMesh.geometry, tvMesh.material, this.innerMetal, 24]);

    const drumMesh = this._firstMesh(M.drum.scene);
    jobs.push(['drum', drumMesh.geometry, drumMesh.material, this.innerMetal, 22]);

    const barrelMesh = this._firstMesh(M.barrel.scene);
    jobs.push(['barrel', barrelMesh.geometry, barrelMesh.material, this.innerMetal, 20]);

    // large solids are split into small chunks (≈30) so rubble stays low and does not prop up
    // intact objects stacked above — they fall through/to the floor as they should
    jobs.push(['crate1', this.geoms.crate1, this.crateMat, this.innerWood, 30]);
    jobs.push(['crate075', this.geoms.crate075, this.crateMat, this.innerWood, 22]);
    jobs.push(['pillar_tall', this.geoms.pillar_tall, this.brickMat, this.innerBrick, 38]);
    jobs.push(['pillar_short', this.geoms.pillar_short, this.brickMat, this.innerBrick, 22]);

    let done = 0;
    for (const [key, geom, outer, inner, count] of jobs) {
      this._makeTemplate(key, geom, outer, inner, count);
      done++;
      if (onProgress) onProgress(done / jobs.length, key);
      await new Promise((r) => setTimeout(r, 0)); // let the loader UI paint
    }
  }

  // ---------- spawn objects ----------
  _cloneModelGltf(root) {
    const c = root.clone(true);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return c;
  }

  _buildCrateVisual(size) {
    const g = new THREE.Group();
    const geom = size < 0.9 ? this.geoms.crate075 : this.geoms.crate1;
    const box = new THREE.Mesh(geom, this.crateMat);
    box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    // edge frame slats (merged into 1 mesh)
    const t = Math.min(0.07, size * 0.075), e = size + t * 0.2, off = size / 2 - t * 0.35;
    const parts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const b = new THREE.BoxGeometry(t, size + t * 0.4, t); b.translate(sx * off, size / 2, sz * off); parts.push(b);
    }
    for (const sy of [t * 0.5, size - t * 0.5]) {
      for (const sz of [-1, 1]) { const b = new THREE.BoxGeometry(size + t * 0.6, t, t); b.translate(0, sy, sz * off); parts.push(b); }
      for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(t, t, size + t * 0.6); b.translate(sx * off, sy, 0); parts.push(b); }
    }
    const frameGeom = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    scaleBoxUV(frameGeom, 1.3);
    const frame = new THREE.Mesh(frameGeom, this.crateFrameMat);
    frame.castShadow = true;
    g.add(frame);
    return g;
  }

  _spawnObject(def, index) {
    const ctx = this.ctx;
    const typeDef = OBJECT_TYPES[def.type];
    const size = def.size ?? 1.0;
    const rotY = def.rotY ?? 0;
    const quat = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rotY);
    const root = new THREE.Group();
    root.position.set(def.x, def.y, def.z);
    root.rotation.y = rotY;
    this.scene.add(root);

    let visual;
    switch (def.type) {
      case 'vase': visual = this._cloneModelGltf(this.assets.models.vase.scene); break;
      case 'bottle': {
        const node = this._bottleNode(def.variant ?? 0);
        visual = node.clone(true);
        visual.position.set(0, 0, 0);
        visual.rotation.set(0, (def.rotY ?? 0) + rnd(0, 6.28), 0);
        const drop = [];
        visual.traverse((o) => {
          if (o.isMesh) {
            if (o.material && /seal_cork/i.test(o.material.name)) { drop.push(o); return; } // hidden inner cork (saves tris)
            o.castShadow = true; o.receiveShadow = true;
          }
        });
        for (const d of drop) d.parent && d.parent.remove(d);
        break;
      }
      case 'tv': visual = this._cloneModelGltf(this.assets.models.tv.scene); break;
      case 'drum': visual = this._cloneModelGltf(this.assets.models.drum.scene); break;
      case 'barrel': visual = this._cloneModelGltf(this.assets.models.barrel.scene); break;
      case 'crate': visual = this._buildCrateVisual(size); break;
      case 'pillar_tall': {
        visual = new THREE.Mesh(this.geoms.pillar_tall, this.brickMat);
        visual.castShadow = true; visual.receiveShadow = true;
        break;
      }
      case 'pillar_short': {
        visual = new THREE.Mesh(this.geoms.pillar_short, this.brickMat);
        visual.castShadow = true; visual.receiveShadow = true;
        break;
      }
      default: visual = this._cloneModelGltf(this.assets.models.vase.scene);
    }
    root.add(visual);

    // dynamic physics body + collider — every destructible is under gravity
    // (rests exactly on its support: floor / table top / crate top, and falls when that support breaks)
    const R = ctx.RAPIER, world = ctx.world;
    const density = { ceramic: 420, glass: 320, wood: 240, brick: 520, metal: 380 }[typeDef.matType] || 300;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(def.x, def.y, def.z)
        .setRotation(quatFromYaw(rotY))
        .setLinearDamping(0.12)
        .setAngularDamping(0.85)
    );
    let cd;
    let centerY = typeDef.height / 2;
    let height = typeDef.height;
    let halfW = typeDef.halfW;
    let boundR = typeDef.radius;
    switch (def.type) {
      case 'vase': cd = R.ColliderDesc.cylinder(0.205, 0.115).setTranslation(0, 0.205, 0); break;
      case 'bottle': cd = R.ColliderDesc.cylinder(0.165, 0.05).setTranslation(0, 0.165, 0); break;
      case 'tv': cd = R.ColliderDesc.cuboid(0.3, 0.228, 0.235).setTranslation(0, 0.228, 0); break;
      case 'drum': cd = R.ColliderDesc.cylinder(0.44, 0.29).setTranslation(0, 0.44, 0); break;
      case 'barrel': cd = R.ColliderDesc.cylinder(0.465, 0.32).setTranslation(0, 0.465, 0); break;
      case 'crate': cd = R.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setTranslation(0, size / 2, 0); halfW = size / 2; height = size; centerY = size / 2; boundR = size * 0.72; break;
      case 'pillar_tall': cd = R.ColliderDesc.cuboid(0.45, 3.1, 0.45).setTranslation(0, 3.1, 0); break;
      case 'pillar_short': cd = R.ColliderDesc.cuboid(0.45, 0.6, 0.45).setTranslation(0, 0.6, 0); break;
      default: cd = R.ColliderDesc.cylinder(0.2, 0.12).setTranslation(0, 0.2, 0);
    }
    cd.setDensity(density).setFriction(0.78).setRestitution(0.08).setCollisionGroups(CG.OBJECT);
    const collider = world.createCollider(cd, body);
    const info = { kind: 'object', ref: null };
    ctx.colliderMap.set(collider.handle, info);

    const obj = {
      id: this._nextId++,
      def, type: def.type, typeDef,
      fragKey: this._fragKeyFor(def),
      root, body, collider, handle: collider.handle,
      pos: new THREE.Vector3(def.x, def.y, def.z),
      quat,
      rotY,
      height, halfW, centerY, boundR,
      hp: typeDef.hp, maxHp: typeDef.hp,
      points: typeDef.points, matType: typeDef.matType,
      explosive: !!typeDef.explosive,
      destroyed: false,
      wobble: 0,
      wobbleDir: new THREE.Vector3(),
      prevVy: 0,
      density,
    };
    // face the visual at the physics rotation (root quaternion mirrors the body every frame)
    root.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    info.ref = obj;
    this.objs.push(obj);
    this.totalPoints += obj.points;
    return obj;
  }

  _fragKeyFor(def) {
    if (def.type === 'bottle') return 'bottle' + (def.variant ?? 0);
    if (def.type === 'crate') return (def.size && def.size < 0.9) ? 'crate075' : 'crate1';
    return def.type;
  }

  spawnAll() {
    const ctx = this.ctx;
    this.objs = [];
    this.debris = [];
    this.pending = [];
    this.totalPoints = 0;
    this.destroyedPoints = 0;
    this.destroyedCount = 0;
    this.time = 0;

    // obstacles for player collision: tables + solid objects
    ctx.obstacles = [];
    for (const t of TABLES) {
      ctx.obstacles.push({ minX: t.x - t.w / 2, maxX: t.x + t.w / 2, minZ: t.z - t.d / 2, maxZ: t.z + t.d / 2, top: t.h, bottom: 0 });
    }
    for (const def of LAYOUT) {
      const o = this._spawnObject(def);
      if (o.typeDef.obstacle) this._addObstacle(o);
    }
  }

  _addObstacle(o) {
    const ctx = this.ctx;
    const hw = o.halfW;
    const ob = { minX: o.pos.x - hw, maxX: o.pos.x + hw, minZ: o.pos.z - hw, maxZ: o.pos.z + hw, top: o.pos.y + o.height, bottom: o.pos.y, ref: o };
    o.obstacle = ob;
    ctx.obstacles.push(ob);
  }

  _removeObstacle(o) {
    if (!o.obstacle) return;
    const arr = this.ctx.obstacles;
    const i = arr.indexOf(o.obstacle);
    if (i >= 0) arr.splice(i, 1);
    o.obstacle = null;
  }

  // ---------- queries ----------
  centerWorld(o, out = new THREE.Vector3()) {
    out.set(0, o.centerY, 0).applyQuaternion(o.quat).add(o.pos);
    return out;
  }

  // closest point on the object's vertical axis segment (good for tall columns)
  closestPoint(o, p, out = new THREE.Vector3()) {
    const y0 = o.pos.y + Math.min(0.25, o.height * 0.3);
    const y1 = o.pos.y + Math.max(y0, o.height - Math.min(0.25, o.height * 0.3));
    const cy = Math.min(y1, Math.max(y0, p.y));
    return out.set(o.pos.x, cy, o.pos.z);
  }

  // ---------- physics sync ----------
  _syncFromBody(o) {
    if (!o || !o.body) return;
    const t = o.body.translation(), r = o.body.rotation();
    o.pos.set(t.x, t.y, t.z);
    o.quat.set(r.x, r.y, r.z, r.w);
  }

  _wakeAll() {
    for (const o of this.objs) {
      if (o.destroyed || !o.body) continue;
      o.body.wakeUp();
    }
  }

  // ---------- damage & destruction ----------
  hit(o, dmg, point, dir, strength = 6, source = 'weapon') {
    if (!o || o.destroyed) return false;
    const ctx = this.ctx;
    this._syncFromBody(o);
    o.hp -= dmg;
    if (o.hp <= 0) {
      if (o.explosive) {
        const c = this.centerWorld(o, new THREE.Vector3());
        const ex = o.typeDef.explode;
        this.shatter(o, point, dir, strength * 1.15, true);
        this.scheduleExplosion(c, ex, ex.delay);
      } else {
        this.shatter(o, point, dir, strength, false);
      }
      return true;
    }
    // non-lethal feedback — wake the body and nudge it with the hit impulse
    o.wobble = 0.22;
    o.wobbleDir.copy(dir);
    if (o.body) {
      o.body.wakeUp();
      if (strength > 0) {
        const m = o.body.mass();
        const push = Math.min(2.4, strength * 0.1) * m;
        o.body.applyImpulse({ x: dir.x * push, y: Math.max(0, dir.y) * push * 0.15, z: dir.z * push }, true);
        o.body.applyTorqueImpulse({ x: dir.z * push * 0.05, y: rnd(-0.15, 0.15) * push * 0.04, z: -dir.x * push * 0.05 }, true);
      }
    }
    if (o.matType === 'metal') {
      ctx.audio.play('drumHit', point, { gain: 0.7 });
    } else {
      ctx.audio.play(BREAK_SOUND[o.matType], point, { gain: 0.42, rate: 1.18 });
    }
    ctx.fx.sparks(point, dir, 6, 4.2, [2.4, 1.5, 0.6]);
    ctx.fx.dust(point, 0.2, 3, [0.6, 0.58, 0.55], 0.28, 0.4, 0.5);
    return false;
  }

  shatter(o, point, dir, strength = 6, explosive = false) {
    if (o.destroyed) return;
    const ctx = this.ctx;
    this._syncFromBody(o);
    o.destroyed = true;
    const tpl = this.templates.get(o.fragKey);
    const center = this.centerWorld(o, new THREE.Vector3());

    // remove intact visual + body
    ctx.scene.remove(o.root);
    if (o.body) { ctx.world.removeRigidBody(o.body); o.body = null; }
    if (o.handle !== null && o.handle !== undefined) { ctx.colliderMap.delete(o.handle); o.handle = null; }
    this._removeObstacle(o);
    // wake every sleeping dynamic object so anything left unsupported (above / around) drops right away
    this._wakeAll();

    if (tpl) {
      const R = ctx.RAPIER, world = ctx.world;
      const quat = o.quat;
      for (const fr of tpl.frags) {
        const wp = _v1.copy(fr.center).applyQuaternion(quat).add(o.pos).clone();
        const mesh = new THREE.Mesh(fr.geom, fr.mats);
        mesh.position.copy(wp);
        mesh.quaternion.copy(quat);
        mesh.castShadow = this.debrisShadows;
        mesh.receiveShadow = false;
        ctx.scene.add(mesh);

        const bd = R.RigidBodyDesc.dynamic()
          .setTranslation(wp.x, wp.y, wp.z)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          .setLinearDamping(0.06).setAngularDamping(0.4);
        const body = world.createRigidBody(bd);
        let cd = R.ColliderDesc.convexHull(fr.hull);
        if (!cd) cd = R.ColliderDesc.cuboid(fr.box.hx, fr.box.hy, fr.box.hz);
        cd.setDensity(o.density).setFriction(0.5).setRestitution(0.14).setCollisionGroups(CG.DEBRIS);
        const col = world.createCollider(cd, body);

        // burst radially outward from the broken object's centre (mostly sideways, little lift)
        const out = _v2.copy(wp).sub(center);
        out.y *= 0.35;
        if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0, rnd(-1, 1));
        out.normalize();
        const massScale = Math.sqrt(Math.min(1.15, 0.17 / Math.max(0.06, fr.radius)));
        const sp = (1.8 + Math.random() * 1.8 + strength * 0.32) * massScale * (explosive ? 1.45 : 1);
        body.setLinvel({
          x: out.x * sp + dir.x * strength * 0.35 * massScale + rnd(-0.4, 0.4),
          y: Math.abs(out.y) * sp * 0.6 + 0.5 + Math.random() * 1.0 + Math.max(0, dir.y) * strength * 0.15,
          z: out.z * sp + dir.z * strength * 0.35 * massScale + rnd(-0.4, 0.4),
        }, true);
        body.setAngvel({ x: rnd(-9, 9), y: rnd(-9, 9), z: rnd(-9, 9) }, true);

        const db = { mesh, body, collider: col, handle: col.handle, born: this.time };
        ctx.colliderMap.set(col.handle, { kind: 'debris', ref: db });
        this.debris.push(db);
      }
    }
    // debris cap
    while (this.debris.length > this.maxDebris) this.removeDebrisAt(0);

    // vfx + audio + scoring
    ctx.fx.breakBurst(center, o.matType, Math.max(0.28, o.boundR));
    ctx.audio.play(BREAK_SOUND[o.matType], center, { gain: 0.95, ref: 4.5 });
    this.destroyedPoints += o.points;
    this.destroyedCount++;
    if (ctx.onBreak) ctx.onBreak(o);
  }

  scheduleExplosion(pos, ex, delay = 0.16) {
    this.pending.push({ t: this.time + delay, pos: pos.clone(), opts: { radius: ex.radius, damage: ex.damage, impulse: ex.impulse } });
  }

  explodeAt(pos, opts = {}) {
    const ctx = this.ctx;
    const radius = opts.radius ?? 4.6, damage = opts.damage ?? 320, impulse = opts.impulse ?? 15;
    ctx.fx.explosion(pos, radius);
    ctx.audio.play('explosion', pos, { gain: 1.0, ref: 7, rolloff: 0.85 });
    ctx.audio.play('thud', null, { gain: 0.55, rate: 0.75 });
    const cam = ctx.camera.getWorldPosition(_v1);
    const dp = cam.distanceTo(pos);
    ctx.addShake(Math.min(1, Math.max(0.1, 1 - dp / (radius * 3.4)) * 1.05));

    // intact destructibles
    for (const o of this.objs) {
      if (o.destroyed) continue;
      const cp = this.closestPoint(o, pos, _v2);
      const dist = cp.distanceTo(pos);
      if (dist > radius + o.boundR * 0.7) continue;
      const fall = Math.max(0, 1 - Math.max(0, dist - o.boundR * 0.45) / radius);
      if (fall <= 0.02) continue;
      const dmg = damage * Math.pow(fall, 1.05);
      if (dmg < 2) continue;
      _v3.copy(cp).sub(pos);
      if (_v3.lengthSq() < 1e-4) _v3.set(0, 1, 0);
      _v3.y += 0.35; _v3.normalize();
      this.hit(o, dmg, pos, _v3, impulse * (0.35 + fall * 0.9), 'explosion');
    }
    // wake everything else in the room as the shockwave passes (stacks shift and settle)
    this._wakeAll();
    // debris impulse
    const rOut = radius * 1.3;
    for (const db of this.debris) {
      const p = db.body.translation();
      const dx = p.x - pos.x, dy = p.y - pos.y, dz = p.z - pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > rOut * rOut) continue;
      const d = Math.sqrt(d2) || 0.001;
      const fall = Math.max(0, 1 - d / rOut);
      const m = db.body.mass();
      const k = impulse * fall * 0.8 * m / d;
      db.body.applyImpulse({ x: dx * k, y: (dy + 0.7) * k, z: dz * k }, true);
      db.body.applyTorqueImpulse({ x: rnd(-1, 1) * m * 0.2, y: rnd(-1, 1) * m * 0.2, z: rnd(-1, 1) * m * 0.2 }, true);
    }
  }

  removeDebrisAt(index) {
    const db = this.debris[index];
    if (!db) return;
    this.ctx.scene.remove(db.mesh);
    if (db.handle !== null && db.handle !== undefined) this.ctx.colliderMap.delete(db.handle);
    try { this.ctx.world.removeRigidBody(db.body); } catch (e) { /* already removed */ }
    this.debris.splice(index, 1);
  }

  update(dt) {
    this.time += dt;
    // delayed explosions (drum chain)
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.time >= this.pending[i].t) {
        const e = this.pending[i];
        this.pending.splice(i, 1);
        this.explodeAt(e.pos, e.opts);
      }
    }
    // dynamic objects: sync visuals from Rapier, wobble overlay, hard fall-impact damage
    for (const o of this.objs) {
      if (o.destroyed || !o.body) continue;
      const t = o.body.translation(), r = o.body.rotation();
      o.pos.set(t.x, t.y, t.z);
      o.quat.set(r.x, r.y, r.z, r.w);

      // fall damage only on a genuinely hard drop (impact speed > 6.2 m/s: falling 2 m+)
      const vy = o.body.linvel().y;
      if (o.prevVy < -6.2 && vy > o.prevVy * 0.4) {
        const dmg = (-o.prevVy - 5.0) * 6.5;
        if (dmg > 2) {
          _v1.set(t.x, t.y + o.centerY, t.z);
          this.hit(o, dmg, _v1, _v2.set(0, 1, 0), 0, 'impact');
          if (o.destroyed) { o.prevVy = 0; continue; }
        }
      }
      o.prevVy = vy;

      o.root.position.set(t.x, t.y, t.z);
      o.root.quaternion.set(r.x, r.y, r.z, r.w);
      if (o.wobble > 0) {
        o.wobble -= dt;
        const k = Math.max(0, o.wobble / 0.22);
        const w = Math.sin(o.wobble * 58) * 0.05 * k;
        _eW.set(w * o.wobbleDir.z, 0, -w * o.wobbleDir.x);
        _qW.setFromEuler(_eW);
        o.root.quaternion.multiply(_qW);
        if (o.wobble <= 0) o.wobble = 0;
      }
      if (o.obstacle) {
        const hw = o.halfW;
        o.obstacle.minX = t.x - hw; o.obstacle.maxX = t.x + hw;
        o.obstacle.minZ = t.z - hw; o.obstacle.maxZ = t.z + hw;
        o.obstacle.bottom = t.y; o.obstacle.top = t.y + o.height;
      }
    }
    // debris sync
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const db = this.debris[i];
      const p = db.body.translation();
      if (p.y < -3 || Math.abs(p.x) > 16 || Math.abs(p.z) > 16) { this.removeDebrisAt(i); continue; }
      const r = db.body.rotation();
      db.mesh.position.set(p.x, p.y, p.z);
      db.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  reset() {
    const ctx = this.ctx;
    this.pending = [];
    for (const db of this.debris) {
      ctx.scene.remove(db.mesh);
      if (db.handle !== null && db.handle !== undefined) ctx.colliderMap.delete(db.handle);
      try { ctx.world.removeRigidBody(db.body); } catch (e) { /* noop */ }
    }
    this.debris = [];
    for (const o of this.objs) {
      ctx.scene.remove(o.root);
      if (o.body) { try { ctx.world.removeRigidBody(o.body); } catch (e) { /* noop */ } o.body = null; }
      if (o.handle !== null && o.handle !== undefined) ctx.colliderMap.delete(o.handle);
    }
    this.spawnAll();
  }
}
