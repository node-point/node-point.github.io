// ============================================================
// SMASH ZERO — weapons (sledgehammer + 4 procedural guns),
// viewmodel animation, hitscan, rockets, grenades, casings
// ============================================================
import * as THREE from 'three';
import { WEAPONS } from './config.js';
import { rayCast, CG } from './physics.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t) => Math.pow(clamp(t, 0, 1), 3);
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

function makeFlashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 60);
  grad.addColorStop(0, 'rgba(255,252,235,1)');
  grad.addColorStop(0.22, 'rgba(255,205,110,0.9)');
  grad.addColorStop(0.55, 'rgba(255,110,30,0.4)');
  grad.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fill();
  for (let k = 0; k < 5; k++) {
    g.save(); g.rotate(k * Math.PI * 2 / 5 + 0.3);
    const lg = g.createLinearGradient(0, 0, 0, -62);
    lg.addColorStop(0, 'rgba(255,235,170,0.95)');
    lg.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(-9, 0); g.lineTo(0, -62); g.lineTo(9, 0); g.closePath(); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class WeaponSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.list = WEAPONS;
    this.current = 0;
    this.cooldowns = WEAPONS.map(() => 0);
    this.trigger = false;
    this.switchT = 1;
    this.spreadHeat = 0;
    this.debrisShadows = ctx.q ? ctx.q.debrisShadows : true;
    this.anim = WEAPONS.map(() => ({ recoil: 0, swingT: -1, hitDone: true, pumpT: -1, pumpSound: false }));
    this.sway = { x: 0, y: 0, tx: 0, ty: 0 };
    this.bobPhase = 0;
    this.flashT = 0;
    this.rockets = [];
    this.grenades = [];
    this.casings = [];
    this.root = new THREE.Group();
    this.root.name = 'viewmodel';
    this.camera.add(this.root);
    this.flashTex = makeFlashTexture();
    this._buildMaterials();
    this._buildViewmodels();
    this._buildCasingPool();
    this.select(0, true);
  }

  _tex(tex, rx = 1, ry = 1) {
    const t = tex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return t;
  }

  _buildMaterials() {
    const T = this.ctx.assets.textures;
    this.matMetal = new THREE.MeshStandardMaterial({ color: 0x2c3038, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.3 });
    this.matSteel = new THREE.MeshStandardMaterial({ color: 0x6a7078, metalness: 1.0, roughness: 0.34, envMapIntensity: 1.3 });
    this.matDark = new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.72, roughness: 0.48, envMapIntensity: 1.0 });
    this.matPolymer = new THREE.MeshStandardMaterial({ color: 0x1a1c20, metalness: 0.08, roughness: 0.66, envMapIntensity: 0.9 });
    this.matOlive = new THREE.MeshStandardMaterial({ color: 0x4b5735, metalness: 0.35, roughness: 0.55, envMapIntensity: 0.9 });
    this.matRpgTube = new THREE.MeshStandardMaterial({ color: 0x3c4238, metalness: 0.6, roughness: 0.5, envMapIntensity: 1.0 });
    this.matGrenade = new THREE.MeshStandardMaterial({ color: 0x33412a, metalness: 0.45, roughness: 0.55, flatShading: true });
    this.matWood = new THREE.MeshStandardMaterial({
      map: this._tex(T.plywood.map, 2, 2), normalMap: this._tex(T.plywood.normal, 2, 2),
      roughnessMap: this._tex(T.plywood.arm, 2, 2), metalnessMap: this._tex(T.plywood.arm, 2, 2),
      roughness: 1, metalness: 0.6, color: 0x9a6a3c, envMapIntensity: 0.8,
    });
    this.matBrass = new THREE.MeshStandardMaterial({ color: 0xd2a83e, metalness: 1, roughness: 0.22, envMapIntensity: 1.5 });
    this.matRed = new THREE.MeshStandardMaterial({ color: 0xb5241a, metalness: 0.3, roughness: 0.42 });
    this.matGlowRed = new THREE.MeshBasicMaterial({ color: 0xff3a22, toneMapped: false });
    this.matExhaust = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false, transparent: true, opacity: 0.95 });
  }

  _part(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  }

  _finishWeapon(group, muzzlePos, extra = {}) {
    const muzzle = new THREE.Object3D();
    muzzle.position.copy(muzzlePos);
    group.add(muzzle);
    // muzzle flash sprite + light (attached to the viewmodel, in camera space)
    const spriteMat = new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffd9a8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const flash = new THREE.Sprite(spriteMat);
    flash.position.copy(muzzlePos);
    flash.scale.setScalar(0.001);
    flash.visible = false;
    group.add(flash);
    const light = new THREE.PointLight(0xffb060, 0, 9, 2);
    light.position.copy(muzzlePos);
    group.add(light);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    return { group, muzzle, flash, light, ...extra };
  }

  _buildViewmodels() {
    const M = this.ctx.assets.models;
    this.vm = [];

    // ---------- 1. sledgehammer (Poly Haven scan) ----------
    {
      const g = new THREE.Group();
      const h = M.hammer.scene.clone(true);
      h.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          if (o.material) { o.material.envMapIntensity = 1.25; }
        }
      });
      g.add(h);
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.2, 0)));
    }

    // ---------- 2. shotgun ----------
    {
      const g = new THREE.Group();
      const mm = this.matMetal, md = this.matDark, mp = this.matPolymer, mw = this.matWood;
      g.add(this._part(new THREE.BoxGeometry(0.052, 0.074, 0.25), mm, 0, 0, 0));
      g.add(this._part(new THREE.BoxGeometry(0.058, 0.02, 0.2), md, 0, 0.042, -0.01)); // top rib
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.028, 0.085), md, 0.028, 0.008, -0.02)); // ejection port
      g.add(this._part(new THREE.CylinderGeometry(0.0155, 0.0155, 0.54, 20), mm, 0, 0.024, -0.38, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.0195, 0.0195, 0.03, 20), md, 0, 0.024, -0.652, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 16), mm, 0, -0.016, -0.36, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.017, 0.017, 0.022, 16), md, 0, -0.016, -0.592, Math.PI / 2));
      // pump forend
      const pump = new THREE.Group();
      pump.add(this._part(new THREE.BoxGeometry(0.05, 0.046, 0.17), mp, 0, 0, 0));
      for (let i = 0; i < 5; i++) pump.add(this._part(new THREE.BoxGeometry(0.055, 0.007, 0.012), md, 0, -0.006, -0.056 + i * 0.028));
      pump.position.set(0, -0.024, -0.33);
      g.add(pump);
      // stock + grip (wood)
      g.add(this._part(new THREE.BoxGeometry(0.042, 0.072, 0.3), mw, 0, -0.045, 0.235, 0.18));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.115, 0.03), md, 0, -0.095, 0.388, 0.18));
      g.add(this._part(new THREE.BoxGeometry(0.036, 0.1, 0.05), mw, 0, -0.082, 0.09, -0.35));
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.006, 0.07), md, 0, -0.052, 0.02));
      g.add(this._part(new THREE.BoxGeometry(0.007, 0.03, 0.008), md, 0, -0.04, 0.005, 0.3));
      g.add(this._part(new THREE.SphereGeometry(0.005, 8, 6), this.matBrass, 0, 0.044, -0.63));
      // spare shells on the left side
      g.add(this._part(new THREE.CylinderGeometry(0.0115, 0.0115, 0.06, 10), this.matRed, -0.037, -0.006, 0.0, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.0115, 0.0115, 0.06, 10), this.matRed, -0.037, -0.006, 0.068, Math.PI / 2));
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.024, -0.675), { pump, pumpBaseZ: -0.33 }));
    }

    // ---------- 3. SMG ----------
    {
      const g = new THREE.Group();
      const mm = this.matMetal, md = this.matDark, mp = this.matPolymer;
      g.add(this._part(new THREE.BoxGeometry(0.048, 0.062, 0.3), mm, 0, 0, -0.02));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.018, 0.25), md, 0, 0.04, -0.035));
      g.add(this._part(new THREE.BoxGeometry(0.046, 0.052, 0.17), mp, 0, -0.004, -0.24));
      g.add(this._part(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 16), mm, 0, 0.008, -0.37, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 16), md, 0, 0.008, -0.44, Math.PI / 2));
      for (let i = 0; i < 3; i++) g.add(this._part(new THREE.BoxGeometry(0.036, 0.004, 0.008), mm, 0, 0.008, -0.424 - i * 0.014));
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.2, 0.046), md, 0, -0.135, -0.075, 0.14));
      g.add(this._part(new THREE.BoxGeometry(0.032, 0.095, 0.046), mp, 0, -0.085, 0.065, -0.28));
      g.add(this._part(new THREE.BoxGeometry(0.01, 0.006, 0.06), md, 0, -0.062, 0.012));
      g.add(this._part(new THREE.BoxGeometry(0.007, 0.028, 0.009), mm, 0, -0.048, 0.005, 0.3));
      // skeleton stock
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.012, 0.2), mm, 0, 0.022, 0.225));
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.012, 0.2), mm, 0, -0.03, 0.225));
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.092, 0.018), mp, 0, -0.005, 0.335));
      // red-dot sight
      g.add(this._part(new THREE.BoxGeometry(0.03, 0.014, 0.06), md, 0, 0.056, -0.03));
      g.add(this._part(new THREE.TorusGeometry(0.017, 0.0035, 8, 20), md, 0, 0.08, -0.03));
      g.add(this._part(new THREE.SphereGeometry(0.0032, 8, 6), this.matGlowRed, 0, 0.08, -0.03));
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.008, -0.475)));
    }

    // ---------- 4. RPG ----------
    {
      const g = new THREE.Group();
      const mt = this.matRpgTube, md = this.matDark, mp = this.matPolymer;
      g.add(this._part(new THREE.CylinderGeometry(0.042, 0.042, 1.02, 24), mt, 0, 0, -0.25, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.042, 0.064, 0.1, 24), mt, 0, 0, -0.8, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.066, 0.042, 0.12, 24), mt, 0, 0, 0.3, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.051, 0.051, 0.34, 24), this.matWood, 0, 0, -0.14, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.054, 0.054, 0.02, 24), md, 0, 0, -0.305, Math.PI / 2));
      g.add(this._part(new THREE.CylinderGeometry(0.054, 0.054, 0.02, 24), md, 0, 0, 0.025, Math.PI / 2));
      const warhead = new THREE.Group();
      warhead.add(this._part(new THREE.CylinderGeometry(0.043, 0.052, 0.13, 20), this.matOlive, 0, 0, -0.97, Math.PI / 2));
      warhead.add(this._part(new THREE.CylinderGeometry(0.043, 0.006, 0.16, 20), this.matOlive, 0, 0, -1.11, Math.PI / 2));
      warhead.add(this._part(new THREE.SphereGeometry(0.012, 10, 8), this.matRed, 0, 0, -1.19));
      g.add(warhead);
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.05, 0.02), md, 0, 0.068, -0.68));
      g.add(this._part(new THREE.BoxGeometry(0.05, 0.04, 0.012), md, 0, 0.066, 0.05));
      g.add(this._part(new THREE.BoxGeometry(0.034, 0.105, 0.05), mp, 0, -0.1, -0.02, -0.18));
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.008, 0.075), md, 0, -0.06, -0.085));
      g.add(this._part(new THREE.BoxGeometry(0.02, 0.04, 0.025), this.matMetal, 0, -0.082, -0.075));
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0, -1.22), { warhead }));
    }

    // ---------- 5. grenade (hand-held) ----------
    {
      const g = new THREE.Group();
      const body = this._part(new THREE.IcosahedronGeometry(0.046, 1), this.matGrenade, 0, 0, 0);
      body.scale.set(1, 1.22, 1);
      g.add(body);
      g.add(this._part(new THREE.CylinderGeometry(0.016, 0.019, 0.03, 12), this.matDark, 0, 0.066, 0));
      g.add(this._part(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 10), this.matMetal, 0, 0.092, 0));
      g.add(this._part(new THREE.BoxGeometry(0.012, 0.07, 0.02), this.matMetal, 0.03, 0.05, 0, 0, 0, -0.25));
      g.add(this._part(new THREE.TorusGeometry(0.016, 0.0028, 8, 18), this.matBrass, -0.032, 0.062, 0, 0, 0.4, 0));
      this.vm.push(this._finishWeapon(g, new THREE.Vector3(0, 0.05, 0)));
    }

    // add to root and configure base transforms
    for (let i = 0; i < this.vm.length; i++) {
      const vm = this.vm[i];
      const base = WEAPONS[i].vm;
      vm.basePos = new THREE.Vector3(...base.pos);
      vm.baseRot = new THREE.Euler(...base.rot);
      vm.group.scale.setScalar(base.scale);
      vm.group.visible = i === 0;
      this.root.add(vm.group);
    }
    // small fill light for the viewmodel so guns stay readable in dark corners
    this.vmLight = new THREE.PointLight(0xdfe8ff, 0.55, 1.8, 2);
    this.vmLight.position.set(0.25, 0.15, 0.1);
    this.camera.add(this.vmLight);
  }

  _buildCasingPool() {
    this.casingGeo = new THREE.CylinderGeometry(0.0065, 0.0065, 0.025, 8);
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(this.casingGeo, this.matBrass);
      mesh.visible = false; mesh.frustumCulled = false;
      this.ctx.scene.add(mesh);
      this.casings.push({ mesh, active: false, vel: new THREE.Vector3(), rot: new THREE.Vector3(), life: 0, bounced: false });
    }
  }

  // ---------- weapon selection ----------
  select(i, silent = false) {
    i = clamp(i | 0, 0, this.list.length - 1);
    if (i === this.current && !silent) return;
    this.current = i;
    this.switchT = silent ? 1 : 0;
    for (let k = 0; k < this.vm.length; k++) this.vm[k].group.visible = (k === i);
    const w = this.list[i];
    if (!silent) this.ctx.audio.play('pump', null, { gain: 0.25, rate: 1.6 }); // click-clack
    this.ctx.ui && this.ctx.ui.setWeapon(i);
  }

  setTrigger(down) {
    if (down && !this.trigger) {
      this.trigger = true;
      const w = this.list[this.current];
      if (!w.auto) this.fire(); // semi-auto / melee: fire on press
    } else if (!down) {
      this.trigger = false;
    }
  }

  // ---------- helpers ----------
  _camBasis() {
    const cam = this.camera;
    const origin = cam.getWorldPosition(_v1).clone();
    const fwd = cam.getWorldDirection(_v2).clone();
    const right = _v3.crossVectors(fwd, UP).normalize().clone();
    const up = _v4.crossVectors(right, fwd).normalize().clone();
    return { origin, fwd, right, up };
  }

  _muzzleWorld(i) {
    this.camera.updateMatrixWorld(true);
    return this.vm[i].muzzle.getWorldPosition(new THREE.Vector3());
  }

  _showFlash(i, scale, brightness) {
    const vm = this.vm[i];
    this.flashT = 0.055;
    vm.flash.visible = true;
    vm.flash.material.rotation = Math.random() * Math.PI * 2;
    vm.flash.material.opacity = 1;
    const s = scale * rnd(0.85, 1.25);
    vm.flash.scale.set(s, s, s);
    vm.light.intensity = 42 * brightness;
    this._flashIdx = i;
  }

  // ---------- firing ----------
  fire() {
    if (!this.ctx.canFire || !this.ctx.canFire()) return;
    const i = this.current;
    if (this.cooldowns[i] > 0) return;
    const w = this.list[i];
    const ctx = this.ctx;
    const a = this.anim[i];
    switch (w.id) {
      case 'hammer': {
        this.cooldowns[i] = w.cooldown;
        a.swingT = 0; a.hitDone = false;
        ctx.audio.play('whoosh', null, { gain: 0.72, rate: rnd(0.9, 1.1) });
        break;
      }
      case 'shotgun': {
        this.cooldowns[i] = w.cooldown;
        this.firePellets(w);
        a.recoil = 1; a.pumpT = 0; a.pumpSound = false;
        this.ejectCasing();
        this._showFlash(i, 0.5, 1.3);
        ctx.audio.play('shotgunFire', null, { gain: 0.95 });
        ctx.fx.muzzleSmoke(this._muzzleWorld(i), this._camBasis().fwd);
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.012, 0.012));
        ctx.hitstop(w.hitstop);
        break;
      }
      case 'smg': {
        this.cooldowns[i] = w.cooldown;
        this.spreadHeat = Math.min(1, this.spreadHeat + 0.16);
        this.fireBullet(w);
        a.recoil = Math.min(1.6, a.recoil + 0.85);
        this.ejectCasing();
        this._showFlash(i, 0.3, 0.8);
        ctx.audio.play('smgShot', null, { gain: 0.66 });
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.008, 0.008));
        break;
      }
      case 'rpg': {
        this.cooldowns[i] = w.cooldown;
        this.launchRocket(w);
        a.recoil = 1;
        this._showFlash(i, 1.0, 2.0);
        ctx.audio.play('rpgLaunch', null, { gain: 1.0 });
        ctx.addShake(w.shake);
        ctx.addKick(w.kickPitch, rnd(-0.02, 0.02));
        ctx.hitstop(w.hitstop);
        this._backblast();
        break;
      }
      case 'grenade': {
        this.cooldowns[i] = w.cooldown;
        this.throwGrenade(w);
        a.recoil = 1;
        ctx.audio.play('whoosh', null, { gain: 0.55, rate: 1.3 });
        ctx.addShake(w.shake * 0.4);
        break;
      }
    }
  }

  handleHit(hit, dmg, dir, impulse, silentMarker = false) {
    const ctx = this.ctx;
    const info = ctx.colliderMap.get(hit.handle);
    if (info) {
      if (info.kind === 'object') {
        const broke = ctx.destructibles.hit(info.ref, dmg, hit.point, dir, impulse);
        if (!silentMarker) ctx.ui.hitMarker(broke);
        return broke;
      }
      if (info.kind === 'debris') {
        const db = info.ref;
        const m = db.body.mass();
        db.body.applyImpulse({ x: dir.x * m * impulse * 0.55, y: (dir.y + 0.25) * m * impulse * 0.55, z: dir.z * m * impulse * 0.55 }, true);
        ctx.fx.impact(hit.point, hit.normal ? hit.normal.clone().negate() : dir.clone().negate(), true);
        return false;
      }
    }
    ctx.fx.impact(hit.point, hit.normal || dir.clone().negate(), false);
    return false;
  }

  fireBullet(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const spread = w.spread + this.spreadHeat * (w.spreadBloom || 0);
    _v5.copy(b.fwd).addScaledVector(b.right, rnd(-spread, spread)).addScaledVector(b.up, rnd(-spread, spread)).normalize();
    const dir = _v5.clone();
    const hit = rayCast(ctx, b.origin, dir, w.range, true);
    const muzzle = this._muzzleWorld(this.current);
    const end = hit ? hit.point : b.origin.clone().addScaledVector(dir, w.range);
    ctx.fx.spawnTracer(muzzle, end);
    if (hit) this.handleHit(hit, w.damage, dir, w.impulse);
  }

  firePellets(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const muzzle = this._muzzleWorld(this.current);
    let anyBreak = false;
    for (let p = 0; p < w.pellets; p++) {
      _v5.copy(b.fwd).addScaledVector(b.right, rnd(-w.spread, w.spread)).addScaledVector(b.up, rnd(-w.spread, w.spread)).normalize();
      const dir = _v5.clone();
      const hit = rayCast(ctx, b.origin, dir, w.range, true);
      const end = hit ? hit.point : b.origin.clone().addScaledVector(dir, w.range);
      if (p % 3 === 0) ctx.fx.spawnTracer(muzzle, end);
      if (hit) { if (this.handleHit(hit, w.damage, dir, w.impulse, p !== 0)) anyBreak = true; }
    }
    if (anyBreak) ctx.ui.hitMarker(true);
  }

  // ---------- melee ----------
  meleeHit() {
    const ctx = this.ctx;
    const w = this.list[0];
    const b = this._camBasis();
    const hit = rayCast(ctx, b.origin, b.fwd, w.range, true);
    let target = null, point = null, hitDebris = null;
    if (hit) {
      point = hit.point;
      const info = ctx.colliderMap.get(hit.handle);
      if (info && info.kind === 'object') target = info.ref;
      else if (info && info.kind === 'debris') hitDebris = info.ref;
    }
    if (!target) {
      let best = null, bestScore = 1e9;
      const cosCone = Math.cos(w.cone);
      for (const o of ctx.destructibles.objs) {
        if (o.destroyed) continue;
        const cp = ctx.destructibles.closestPoint(o, b.origin, new THREE.Vector3());
        _v5.copy(cp).sub(b.origin);
        const dist = _v5.length();
        if (dist > w.range + o.boundR) continue;
        _v5.normalize();
        const dot = _v5.dot(b.fwd);
        if (dot < cosCone) continue;
        const score = dist - dot * 2.2;
        if (score < bestScore) { bestScore = score; best = o; point = cp.clone(); }
      }
      target = best;
    }
    const dir = _v6.copy(b.fwd); dir.y += 0.14; dir.normalize();
    const dirC = dir.clone();
    if (target) {
      const broke = ctx.destructibles.hit(target, w.damage, point, dirC, w.impulse);
      ctx.ui.hitMarker(broke, true);
      ctx.audio.play('hammerHit', point, { gain: 1.0 });
      ctx.fx.sparks(point, b.fwd, 12, 6.5);
      ctx.addShake(w.shake);
      ctx.hitstop(broke ? w.hitstop : 0.028);
    } else if (hitDebris) {
      const m = hitDebris.body.mass();
      hitDebris.body.applyImpulse({ x: dirC.x * m * 9, y: (dirC.y + 0.4) * m * 9, z: dirC.z * m * 9 }, true);
      hitDebris.body.applyTorqueImpulse({ x: rnd(-1, 1) * m, y: rnd(-1, 1) * m, z: rnd(-1, 1) * m }, true);
      ctx.audio.play('thud', point, { gain: 0.8 });
      ctx.fx.sparks(point, b.fwd, 8, 5);
      ctx.addShake(w.shake * 0.7);
    } else if (hit) {
      ctx.audio.play('thud', point, { gain: 0.75 });
      ctx.fx.impact(point, hit.normal, false);
      ctx.addShake(w.shake * 0.5);
    }
  }

  // ---------- RPG rocket ----------
  launchRocket(w) {
    const ctx = this.ctx;
    const b = this._camBasis();
    const start = b.origin.clone().addScaledVector(b.fwd, 0.85).addScaledVector(b.right, 0.16).addScaledVector(b.up, -0.12);
    const g = new THREE.Group();
    const mm = this.matOlive, md = this.matDark;
    g.add(this._part(new THREE.CylinderGeometry(0.038, 0.038, 0.46, 16), mm, 0, 0, 0, Math.PI / 2));
    g.add(this._part(new THREE.CylinderGeometry(0.004, 0.038, 0.2, 16), this.matRed, 0, 0, 0.33, Math.PI / 2));
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2 + Math.PI / 4;
      g.add(this._part(new THREE.BoxGeometry(0.008, 0.085, 0.13), md, Math.cos(ang) * 0.042, Math.sin(ang) * 0.042, -0.16, 0, 0, ang));
    }
    const glow = this._part(new THREE.SphereGeometry(0.06, 10, 8), this.matExhaust, 0, 0, -0.29);
    g.add(glow);
    const light = new THREE.PointLight(0xff9a48, 26, 11, 2);
    light.position.set(0, 0, -0.35);
    g.add(light);
    g.position.copy(start);
    g.lookAt(start.clone().add(b.fwd));
    ctx.scene.add(g);
    this.rockets.push({ mesh: g, glow, light, pos: start.clone(), dir: b.fwd.clone(), speed: w.rocketSpeed, life: 5, trailT: 0, w });
  }

  _backblast() {
    const ctx = this.ctx;
    const b = this._camBasis();
    const p = b.origin.clone().addScaledVector(b.fwd, 0.4).addScaledVector(b.up, -0.15);
    ctx.fx.dust(p, 0.5, 6, [0.6, 0.58, 0.55], 0.35, 1.5, 0.6);
    ctx.fx.sparks(p, b.fwd.clone().negate(), 10, 6);
  }

  // ---------- grenade ----------
  throwGrenade(w) {
    const ctx = this.ctx, R = ctx.RAPIER;
    const b = this._camBasis();
    const start = b.origin.clone().addScaledVector(b.fwd, 0.42).addScaledVector(b.right, 0.1).addScaledVector(b.up, -0.1);
    const iv = ctx.input ? ctx.input.getVelocity() : _v6.set(0, 0, 0);
    const vel = b.fwd.clone().multiplyScalar(w.throwSpeed).addScaledVector(b.up, w.throwUp).addScaledVector(iv, 0.4);
    const body = ctx.world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: rnd(-7, 7), y: rnd(-7, 7), z: rnd(-7, 7) })
      .setLinearDamping(0.06).setAngularDamping(0.25).setCcdEnabled(true));
    const col = ctx.world.createCollider(R.ColliderDesc.ball(0.058).setRestitution(0.42).setFriction(0.8).setDensity(950).setCollisionGroups(CG.PROJECTILE), body);
    ctx.colliderMap.set(col.handle, { kind: 'projectile', ref: null });

    const g = new THREE.Group();
    const bodyMesh = this._part(new THREE.IcosahedronGeometry(0.048, 1), this.matGrenade);
    bodyMesh.scale.set(1, 1.22, 1);
    g.add(bodyMesh);
    g.add(this._part(new THREE.CylinderGeometry(0.016, 0.019, 0.03, 12), this.matDark, 0, 0.066, 0));
    g.add(this._part(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 10), this.matMetal, 0, 0.092, 0));
    g.add(this._part(new THREE.BoxGeometry(0.012, 0.07, 0.02), this.matMetal, 0.03, 0.05, 0, 0, 0, -0.25));
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false });
    const led = this._part(new THREE.SphereGeometry(0.012, 8, 6), ledMat, 0, 0.1, 0);
    g.add(led);
    g.position.copy(start);
    ctx.scene.add(g);
    this.grenades.push({ mesh: g, led, body, collider: col, handle: col.handle, fuse: w.fuse, tickT: 0, prevSpeed: vel.length(), w, age: 0 });
  }

  // ---------- casings ----------
  ejectCasing() {
    const c = this.casings.find((k) => !k.active);
    if (!c) return;
    const b = this._camBasis();
    c.active = true; c.life = 2.4; c.bounced = false;
    c.mesh.visible = true;
    c.mesh.position.copy(b.origin).addScaledVector(b.right, 0.15).addScaledVector(b.up, -0.07).addScaledVector(b.fwd, 0.34);
    const iv = this.ctx.input ? this.ctx.input.getVelocity() : _v6.set(0, 0, 0);
    c.vel.copy(b.right).multiplyScalar(rnd(1.5, 2.3)).addScaledVector(b.up, rnd(0.9, 1.7)).addScaledVector(b.fwd, rnd(-0.3, 0.2)).addScaledVector(iv, 0.5);
    c.rot.set(rnd(-18, 18), rnd(-18, 18), rnd(-18, 18));
    c.mesh.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
  }

  // ---------- update ----------
  update(dt) {
    const ctx = this.ctx;
    const i = this.current;
    const w = this.list[i];
    const a = this.anim[i];

    for (let k = 0; k < this.cooldowns.length; k++) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.spreadHeat = Math.max(0, this.spreadHeat - dt * 2.2);
    this.switchT = Math.min(1, this.switchT + dt / 0.22);

    // auto trigger (SMG)
    if (this.trigger && w.auto && this.cooldowns[i] <= 0) this.fire();

    // hammer swing timeline
    if (a.swingT >= 0) {
      a.swingT += dt / w.swingTime;
      const hitFrac = w.hitTime / w.swingTime;
      if (!a.hitDone && a.swingT >= hitFrac) { a.hitDone = true; this.meleeHit(); }
      if (a.swingT >= 1) a.swingT = -1;
    }
    // shotgun pump
    if (a.pumpT >= 0) {
      a.pumpT += dt;
      if (!a.pumpSound && a.pumpT > 0.2) { a.pumpSound = true; ctx.audio.play('pump', null, { gain: 0.8 }); }
      if (a.pumpT > w.pumpTime) a.pumpT = -1;
    }
    for (const an of this.anim) an.recoil += (0 - an.recoil) * Math.min(1, dt * 10);

    // muzzle flash decay
    if (this.flashT > 0) {
      this.flashT -= dt;
      const vm = this.vm[this._flashIdx ?? i];
      if (this.flashT <= 0) { vm.flash.visible = false; vm.light.intensity = 0; }
      else { vm.light.intensity *= Math.max(0, 1 - dt * 22); }
    }

    // ---- viewmodel animation ----
    this._animViewmodel(dt, i, w, a);

    // ---- rockets ----
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      r.life -= dt;
      const step = r.speed * dt;
      const hit = rayCast(ctx, r.pos, r.dir, step + 0.06, true);
      let boomPos = null;
      if (hit) boomPos = hit.point;
      else {
        r.pos.addScaledVector(r.dir, step);
        r.mesh.position.copy(r.pos);
        if (r.life <= 0 || Math.abs(r.pos.x) > 10.2 || Math.abs(r.pos.z) > 9.2 || r.pos.y < 0.06 || r.pos.y > 6.4) boomPos = r.pos.clone();
      }
      if (!boomPos) {
        r.trailT -= dt;
        if (r.trailT <= 0) {
          r.trailT = 0.02;
          const tail = _v5.copy(r.pos).addScaledVector(r.dir, -0.35);
          ctx.fx.dust(tail, 0.2, 1, [0.72, 0.7, 0.68], 0.36, 0.25, 0.75);
          ctx.fx.sparks(tail, r.dir.clone().negate(), 2, 2.5, [3.2, 1.6, 0.5], [1.2, 0.3, 0.05], 0.07);
        }
      } else {
        ctx.scene.remove(r.mesh);
        this.rockets.splice(k, 1);
        ctx.destructibles.explodeAt(boomPos, { radius: r.w.rocketRadius, damage: r.w.rocketDamage, impulse: r.w.rocketImpulse });
      }
    }

    // ---- grenades ----
    for (let k = this.grenades.length - 1; k >= 0; k--) {
      const g = this.grenades[k];
      g.age += dt; g.fuse -= dt; g.tickT -= dt;
      const p = g.body.translation(), r = g.body.rotation();
      g.mesh.position.set(p.x, p.y, p.z);
      g.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const v = g.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (g.prevSpeed - sp > 1.5 && sp < g.prevSpeed * 0.7) {
        ctx.audio.play('bounce', g.mesh.position, { gain: 0.6 });
      }
      g.prevSpeed = sp;
      if (g.tickT <= 0) {
        g.tickT = g.fuse < 1.0 ? 0.22 : 0.5;
        ctx.audio.play('tick', g.mesh.position, { gain: 0.9 });
      }
      g.led.visible = g.fuse < 1.2 ? (Math.sin(g.age * 42) > 0) : (Math.sin(g.age * 14) > 0);
      if (g.fuse <= 0) {
        const pos = new THREE.Vector3(p.x, p.y, p.z);
        ctx.scene.remove(g.mesh);
        ctx.colliderMap.delete(g.handle);
        try { ctx.world.removeRigidBody(g.body); } catch (e) { /* noop */ }
        this.grenades.splice(k, 1);
        ctx.destructibles.explodeAt(pos, { radius: g.w.radius, damage: g.w.damage, impulse: g.w.impulse });
      }
    }

    // ---- casings ----
    for (const c of this.casings) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) { c.active = false; c.mesh.visible = false; continue; }
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rot.x * dt; c.mesh.rotation.y += c.rot.y * dt; c.mesh.rotation.z += c.rot.z * dt;
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        if (!c.bounced) { c.bounced = true; ctx.audio.play('casing', c.mesh.position, { gain: 0.3 }); }
        c.vel.y = -c.vel.y * 0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; c.rot.multiplyScalar(0.5);
      }
      if (c.mesh.position.y > 0.86 && c.mesh.position.y < 0.98 && Math.abs(c.mesh.position.z + 4.2) < 0.6 && Math.abs(Math.abs(c.mesh.position.x) - 3.2) < 2.3) {
        c.mesh.position.y = 0.98; c.vel.y = Math.abs(c.vel.y) * 0.3; c.vel.x *= 0.5; c.vel.z *= 0.5; c.rot.multiplyScalar(0.4);
      }
    }
    if (ctx.audio) ctx.audio.setListener(this.camera);
  }

  _animViewmodel(dt, i, w, a) {
    const ctx = this.ctx;
    const vm = this.vm[i];
    const g = vm.group;
    const p = vm.basePos, r = vm.baseRot;

    // sway target from look delta
    const lk = ctx.input ? ctx.input.lastLook : null;
    if (lk) {
      this.sway.tx = clamp(-lk.x * 0.0022, -0.04, 0.04);
      this.sway.ty = clamp(lk.y * 0.0022, -0.035, 0.035);
    }
    const sk = Math.min(1, dt * 9);
    this.sway.x += (this.sway.tx - this.sway.x) * sk;
    this.sway.y += (this.sway.ty - this.sway.y) * sk;
    this.sway.tx *= Math.max(0, 1 - dt * 10); this.sway.ty *= Math.max(0, 1 - dt * 10);

    let ox = this.sway.x, oy = this.sway.y, oz = 0, rx = this.sway.y * 1.2, ry = this.sway.x * 1.5, rz = 0;

    // raise after switching
    const dip = (1 - easeOut(this.switchT));
    oy -= dip * 0.4; rx -= dip * 0.5;

    // bob
    const mv = ctx.input ? ctx.input.moveAmount : 0;
    const onG = ctx.input ? ctx.input.onGround : true;
    const amp = mv * (onG ? 1 : 0.25);
    this.bobPhase += dt * 9.0 * (0.35 + amp);
    ox += Math.cos(this.bobPhase * 0.5) * 0.0065 * amp;
    oy += -Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.009 * amp;

    const rec = a.recoil;
    if (w.id === 'hammer') {
      const s = a.swingT;
      if (s >= 0) {
        const wind = 0.26, hitP = w.hitTime / w.swingTime, recP = 0.58;
        if (s < wind) {
          const k = easeOut(s / wind);
          rx += -1.05 * k; rz += 0.42 * k; oy += 0.14 * k; oz += 0.06 * k;
        } else if (s < recP) {
          const k = easeIn((s - wind) / (recP - wind));
          rx += -1.05 * (1 - k) + 0.9 * k; rz += 0.42 * (1 - k) - 0.5 * k;
          oy += 0.14 * (1 - k) - 0.18 * k; oz += 0.06 * (1 - k) - 0.26 * k;
        } else {
          const k = easeInOut((s - recP) / (1 - recP));
          rx += 0.9 * (1 - k); rz += -0.5 * (1 - k); oy += -0.18 * (1 - k); oz += -0.26 * (1 - k);
        }
      }
    } else if (w.id === 'grenade') {
      // wind-up nudge
      ox += rec * 0.05; rx += rec * 0.4; oz += rec * 0.08;
      oy += Math.sin(performance.now() * 0.002) * 0.004;
      const cool = this.cooldowns[i];
      g.visible = cool < w.cooldown - 0.28;
    } else if (w.id === 'rpg') {
      oz += rec * 0.26; rx += rec * 0.24; oy += rec * 0.015;
      if (vm.warhead) vm.warhead.visible = this.cooldowns[i] < 0.3;
    } else {
      oz += rec * (w.id === 'shotgun' ? 0.11 : 0.055);
      rx += rec * (w.id === 'shotgun' ? 0.14 : 0.055);
      oy += rec * 0.008;
      if (w.id === 'shotgun' && vm.pump) {
        if (a.pumpT >= 0) {
          const k = a.pumpT / w.pumpTime;
          const back = Math.sin(clamp(k * 1.35, 0, 1) * Math.PI);
          vm.pump.position.z = vm.pumpBaseZ + back * 0.09;
          rx += back * 0.06;
        } else vm.pump.position.z = vm.pumpBaseZ;
      }
    }

    g.position.set(p.x + ox, p.y + oy, p.z + oz);
    g.rotation.set(r.x + rx, r.y + ry, r.z + rz);
  }

  reset() {
    const ctx = this.ctx;
    for (const r of this.rockets) ctx.scene.remove(r.mesh);
    this.rockets = [];
    for (const g of this.grenades) {
      ctx.scene.remove(g.mesh);
      ctx.colliderMap.delete(g.handle);
      try { ctx.world.removeRigidBody(g.body); } catch (e) { /* noop */ }
    }
    this.grenades = [];
    for (const c of this.casings) { c.active = false; c.mesh.visible = false; }
    for (let k = 0; k < this.cooldowns.length; k++) this.cooldowns[k] = 0;
    this.trigger = false;
    this.spreadHeat = 0;
    for (const an of this.anim) { an.recoil = 0; an.swingT = -1; an.hitDone = true; an.pumpT = -1; }
    this.switchT = 1;
    if (this.vm[1].pump) this.vm[1].pump.position.z = this.vm[1].pumpBaseZ;
  }
}
