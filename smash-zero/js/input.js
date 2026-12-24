// ============================================================
// SMASH ZERO — player controller & input (PC pointer-lock + touch)
// P1-7: 터치 노트북/iPad+키보드 대응 — 실제 입력에 따라 런타임 전환 +
//       PointerLock 실패/거부 시에도 드래그 시점·클릭 발사 폴백
// ============================================================
import * as THREE from 'three';
import { PLAYER } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class InputController {
  constructor(ctx, canvas) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.camera = ctx.camera;
    // 기본값은 coarse 포인터/무호버 터치 기기만 모바일. (터치 노트북은 데스크톱 기본)
    const mq = window.matchMedia ? window.matchMedia.bind(window) : null;
    const coarse = !!(mq && mq('(pointer: coarse)').matches);
    const noHover = !!(mq && mq('(hover: none)').matches);
    this.inputMode = (coarse || (noHover && (navigator.maxTouchPoints || 0) > 0)) ? 'touch' : 'mouse';
    this.isTouch = this.inputMode === 'touch';
    this.keys = new Set();
    // ★ v2: 스테이지별 스폰/경계 (setStage로 교체)
    this.spawnDef = { x: 0, z: 5.4, yaw: 0, pitch: -0.06 };
    this.bounds = { minX: -9.45, maxX: 9.45, minZ: -8.45, maxZ: 8.45 };
    this.yaw = this.spawnDef.yaw;
    this.pitch = this.spawnDef.pitch;
    this.pos = new THREE.Vector3(this.spawnDef.x, 0, this.spawnDef.z);
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.onGround = true;
    this.jumpQueued = false;
    this.moveAmount = 0;
    this.lookAcc = { x: 0, y: 0 };
    this.lastLook = { x: 0, y: 0 };
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilRoll = 0; // v2.2: 무기별 방향성 카메라 롤 리코일
    this.pointerLocked = false;
    this.lockFallback = false;
    this.allowLock = !(new URLSearchParams(location.search).has('nolock'));
    this.enabled = false;
    this.sens = 0.0022;
    this.joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
    this.dragLook = { active: false, id: -1, lx: 0, ly: 0 };
    this._bind();
  }

  // 실제 입력 종류에 따라 모드 전환 (터치 노트북 ↔ 화면 터치)
  setInputMode(mode) {
    if (mode !== 'touch' && mode !== 'mouse') return;
    if (this.inputMode === mode) return;
    this.inputMode = mode;
    this.isTouch = mode === 'touch';
    this.keys.clear();
    this.joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
    this.dragLook.active = false;
    this.lockFallback = false;
    if (this.ctx.weapons) this.ctx.weapons.setTrigger(false);
    if (this.ctx.ui) {
      this.ctx.ui.hideJoystick();
      this.ctx.ui.setTouchUI(this.isTouch);
    }
    if (this.isTouch) this.exitPointerLock();
    console.log('[SMASH] input mode ->', mode);
  }

  _applyLook(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    this.pitch = clamp(this.pitch, -1.48, 1.48);
    this.lookAcc.x += dx; this.lookAcc.y += dy;
  }

  _bind() {
    const canvas = this.canvas;
    const stNow = () => (this.ctx.getState ? this.ctx.getState() : 'menu');

    // ---- 입력 타입 감지 (캡처 단계): 터치 vs 마우스 ----
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        if (this.inputMode !== 'touch') this.setInputMode('touch');
      } else if (e.pointerType === 'mouse' || e.pointerType === undefined) {
        if (this.inputMode !== 'mouse') this.setInputMode('mouse');
      }
    }, true);
    window.addEventListener('touchstart', () => {
      if (this.inputMode !== 'touch') this.setInputMode('touch');
    }, { capture: true, passive: true });

    // ---------- keyboard ----------
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      // 키보드 입력이 들어오면 데스크톱(마우스) 모드로 (iPad+키보드·터치 노트북)
      if (this.inputMode === 'touch' && /^(Key[WASD]|Space|Digit[1-5]|Key[RM])$/.test(e.code)) this.setInputMode('mouse');
      this.keys.add(e.code);
      const st = stNow();
      if (e.code === 'Space') { if (this.enabled) this.jumpQueued = true; }
      else if (/^Digit[1-5]$/.test(e.code)) { if (this.enabled) this.ctx.selectWeapon(parseInt(e.code.slice(5), 10) - 1); }
      else if (e.code === 'KeyR') { if (st === 'playing') this.ctx.resetRoom(); }
      else if (e.code === 'KeyM') { this.ctx.toggleMute(); }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); if (this.ctx.weapons) this.ctx.weapons.setTrigger(false); });

    // ---------- pointer lock ----------
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      if (this.pointerLocked) {
        this.lockFallback = false;
        this.dragLook.active = false;
      }
      if (this.ctx.onPointerLockChange) this.ctx.onPointerLockChange(this.pointerLocked);
    });
    document.addEventListener('pointerlockerror', () => {
      // 락 거부/실패 → 드래그 시점 + 클릭 발사 폴백 유지
      this.lockFallback = true;
      this.pointerLocked = false;
    });

    // ---------- mouse ----------
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || stNow() !== 'playing' || this.inputMode !== 'mouse') return;
      if (this.pointerLocked) this.pressFire(true);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.pressFire(false);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.pointerLocked) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      this._applyLook(dx, dy, this.sens);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // ---------- pointer (mouse click / drag look + touch joystick / drag look) ----------
    canvas.addEventListener('pointerdown', (e) => {
      if (stNow() !== 'playing') return;
      if (e.pointerType === 'mouse' || e.pointerType === undefined) {
        if (this.inputMode !== 'mouse') this.setInputMode('mouse');
        if (e.button !== 0) return;
        if (this.pointerLocked) { this.pressFire(true); return; }
        // PointerLock 시도 + 실패/거부/미지원이어도 이 클릭으로 발사되고 드래그로 시점 회전
        this.requestPointerLock();
        this.dragLook = { active: true, id: e.pointerId, lx: e.clientX, ly: e.clientY };
        this.pressFire(true);
        return;
      }
      // touch / pen — v2.1(E-3): 왼쪽 전체가 조이스틱이면 왼쪽 위에서 시점 회전이 불가하던 문제
      //   → 왼쪽 '아래' 구역만 조이스틱, 왼쪽 위·오른쪽은 시점 회전 드래그
      const joyZone = e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.36;
      const leftZone = joyZone;
      if (leftZone && !this.joy.active) {
        // v2.2: 조이스틱 표시가 무기 독·상단 HUD와 14px 이상 떨어지도록 원점을 안전 영역 안으로 보정
        const jp = (this.ctx.ui && this.ctx.ui.clampJoystick)
          ? this.ctx.ui.clampJoystick(e.clientX, e.clientY)
          : { x: e.clientX, y: e.clientY };
        this.joy = { active: true, id: e.pointerId, ox: jp.x, oy: jp.y, x: 0, y: 0 };
        this.ctx.ui.showJoystick(jp.x, jp.y);
      } else if (!this.dragLook.active) {
        this.dragLook = { active: true, id: e.pointerId, lx: e.clientX, ly: e.clientY };
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.pointerLocked) return; // 락 상태 시점 회전은 mousemove(movementX)로 처리
      if (this.dragLook.active && e.pointerId === this.dragLook.id) {
        const dx = e.clientX - this.dragLook.lx, dy = e.clientY - this.dragLook.ly;
        this.dragLook.lx = e.clientX; this.dragLook.ly = e.clientY;
        const sens = (e.pointerType === 'touch' || e.pointerType === 'pen') ? 0.0044 : 0.003;
        this._applyLook(dx, dy, sens);
      }
      if (this.joy.active && e.pointerId === this.joy.id) {
        let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
        const R = 52, len = Math.hypot(dx, dy);
        if (len > R) { dx = dx / len * R; dy = dy / len * R; }
        this.joy.x = dx / R; this.joy.y = dy / R;
        this.ctx.ui.moveJoystick(dx, dy);
      }
    });
    const endPointer = (e) => {
      if (this.dragLook.active && e.pointerId === this.dragLook.id) {
        if (e.pointerType === 'mouse' || e.pointerType === undefined) this.pressFire(false);
        this.dragLook.active = false;
      }
      if (this.joy.active && e.pointerId === this.joy.id) {
        this.joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
        this.ctx.ui.hideJoystick();
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
  }

  requestPointerLock() {
    if (this.isTouch || !this.allowLock) { this.lockFallback = true; return; }
    if (!this.canvas.requestPointerLock) { this.lockFallback = true; return; }
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.then) p.then(() => { this.lockFallback = false; }).catch(() => { this.lockFallback = true; });
    } catch (e) { this.lockFallback = true; }
  }
  exitPointerLock() {
    try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch (e) { /* noop */ }
  }

  pressFire(down) {
    if (this.ctx.weapons) this.ctx.weapons.setTrigger(down);
  }
  jump() {
    if (this.enabled) this.jumpQueued = true;
  }
  addKick(pitch, yaw = 0, roll = 0) {
    this.recoilPitch += pitch;
    this.recoilYaw += yaw;
    this.recoilRoll += roll;
  }
  addLookDelta(dx, dy) { // for tests / programmatic aim (radians)
    this.yaw += dx; this.pitch = clamp(this.pitch + dy, -1.48, 1.48);
  }
  getVelocity() { return this.vel; }

  setStage(spawn, bounds) {
    this.spawnDef = { x: spawn.x, z: spawn.z, yaw: spawn.yaw ?? 0, pitch: spawn.pitch ?? 0 };
    this.bounds = bounds;
    this.resetToSpawn();
  }

  resetToSpawn() {
    const s = this.spawnDef;
    this.pos.set(s.x, 0, s.z);
    this.vel.set(0, 0, 0); this.vy = 0; this.onGround = true;
    this.yaw = s.yaw; this.pitch = s.pitch;
    this.recoilPitch = 0; this.recoilYaw = 0; this.recoilRoll = 0; this.moveAmount = 0;
    this.jumpQueued = false;
  }
  setEnabled(v) {
    this.enabled = v;
    if (!v) {
      this.keys.clear();
      this.joy.active = false; this.dragLook.active = false;
      this.ctx.ui && this.ctx.ui.hideJoystick();
      if (this.ctx.weapons) this.ctx.weapons.setTrigger(false);
    }
  }

  update(dt) {
    if (!this.enabled) {
      this.lastLook.x = 0; this.lastLook.y = 0;
      return;
    }
    const ctx = this.ctx;

    // ---- movement input ----
    let f = 0, s = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1;
    if (this.joy.active) { s += this.joy.x; f += -this.joy.y; }
    const mag = Math.hypot(f, s);
    if (mag > 1) { f /= mag; s /= mag; }

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const tvx = (-sinY * f + cosY * s) * PLAYER.speed;
    const tvz = (-cosY * f - sinY * s) * PLAYER.speed;
    const acc = Math.min(1, dt * (this.onGround ? 14 : 4.5));
    this.vel.x += (tvx - this.vel.x) * acc;
    this.vel.z += (tvz - this.vel.z) * acc;
    this.moveAmount = Math.min(1, Math.hypot(this.vel.x, this.vel.z) / PLAYER.speed);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // stage bounds
    const b = this.bounds;
    this.pos.x = clamp(this.pos.x, b.minX, b.maxX);
    this.pos.z = clamp(this.pos.z, b.minZ, b.maxZ);

    // circle vs AABB obstacles
    const r = PLAYER.radius;
    const feetY = this.pos.y, headY = this.pos.y + PLAYER.eye;
    const obs = ctx.obstacles || [];
    for (let k = 0; k < obs.length; k++) {
      const ob = obs[k];
      if (ob.top <= feetY + 0.06 || (ob.bottom || 0) >= headY) continue;
      const cx = clamp(this.pos.x, ob.minX, ob.maxX), cz = clamp(this.pos.z, ob.minZ, ob.maxZ);
      const dx = this.pos.x - cx, dz = this.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), push = r - d;
          this.pos.x += dx / d * push; this.pos.z += dz / d * push;
        } else {
          const l = this.pos.x - ob.minX, rr = ob.maxX - this.pos.x, t = this.pos.z - ob.minZ, bb = ob.maxZ - this.pos.z;
          const m = Math.min(l, rr, t, bb);
          if (m === l) this.pos.x = ob.minX - r; else if (m === rr) this.pos.x = ob.maxX + r;
          else if (m === t) this.pos.z = ob.minZ - r; else this.pos.z = ob.maxZ + r;
        }
      }
    }

    // jump & gravity
    if (this.jumpQueued) {
      if (this.onGround) { this.vy = PLAYER.jumpV; this.onGround = false; }
      this.jumpQueued = false;
    }
    if (!this.onGround) {
      this.vy -= PLAYER.gravity * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }
    }

    // recoil spring recovery (v2.2: 롤 추가 — 무기별 뒤틀림이 빠르게 복귀)
    this.recoilPitch += (0 - this.recoilPitch) * Math.min(1, dt * 10);
    this.recoilYaw += (0 - this.recoilYaw) * Math.min(1, dt * 12);
    this.recoilRoll += (0 - this.recoilRoll) * Math.min(1, dt * 9);

    // apply to camera
    this.camera.position.set(this.pos.x, PLAYER.eye + this.pos.y, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch + this.recoilPitch, this.yaw + this.recoilYaw, this.recoilRoll);

    // expose look delta for viewmodel sway
    this.lastLook.x = this.lookAcc.x; this.lastLook.y = this.lookAcc.y;
    this.lookAcc.x = 0; this.lookAcc.y = 0;
  }
}
