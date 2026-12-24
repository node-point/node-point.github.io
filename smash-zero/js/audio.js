// ============================================================
// SMASH ZERO — Web Audio: synthesized SFX + HRTF 3D spatialization
// ============================================================
import * as THREE from 'three';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const TAU = Math.PI * 2;
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

// v2.2: 기존 합성 버퍼 위에 겹치는 저역 펀치(서브 노이즈) — 폭발·샷건·오함마·RPG의 묵직한 "쿵"
// [시작 주파수 Hz, 끝 주파수 Hz, 지속 s, 게인]
const THUMP_LAYER = {
  explosion: [64, 26, 0.42, 0.55],
  rpgLaunch: [58, 24, 0.34, 0.5],
  shotgunFire: [78, 34, 0.2, 0.45],
  hammerHit: [64, 30, 0.19, 0.42],
  thud: [52, 26, 0.17, 0.32],
  drumHit: [60, 32, 0.14, 0.28],
  woodBreak: [66, 34, 0.16, 0.3],
  brickBreak: [56, 28, 0.18, 0.34],
  metalBreak: [58, 30, 0.17, 0.3],
  glassBreak: [110, 55, 0.1, 0.2],
  ceramicBreak: [100, 50, 0.1, 0.22],
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.82;
    this.buffers = {};
    this._noiseState = 0;
  }

  // v2.1(S-2): Web Audio 미지원 웹뷰(일부 iOS 인앱)에서는 무음으로 진행하고 메뉴에 안내를 띄운다
  get supported() { return !!(window.AudioContext || window.webkitAudioContext); }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 24; comp.ratio.value = 7; comp.attack.value = 0.002; comp.release.value = 0.24;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this._buildBuffers();
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  setListener(camera) {
    if (!this.ctx || !camera) return;
    const l = this.ctx.listener;
    camera.getWorldPosition(_v1);
    camera.getWorldQuaternion(_q);
    _v2.set(0, 0, -1).applyQuaternion(_q);
    _v3.set(0, 1, 0).applyQuaternion(_q);
    if (l.positionX) {
      l.positionX.value = _v1.x; l.positionY.value = _v1.y; l.positionZ.value = _v1.z;
      l.forwardX.value = _v2.x; l.forwardY.value = _v2.y; l.forwardZ.value = _v2.z;
      l.upX.value = _v3.x; l.upY.value = _v3.y; l.upZ.value = _v3.z;
    } else if (l.setPosition) {
      l.setPosition(_v1.x, _v1.y, _v1.z);
      l.setOrientation(_v2.x, _v2.y, _v2.z, _v3.x, _v3.y, _v3.z);
    }
  }

  // ---- playback ----
  play(name, pos = null, opts = {}) {
    if (!this.ctx || this.muted) return;
    const buf = this.buffers[name];
    if (!buf) return;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * rnd(1.04, 0.96);
    const g = c.createGain();
    g.gain.value = opts.gain ?? 1;
    src.connect(g);
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = opts.ref ?? 4.5;
      p.maxDistance = opts.max ?? 90;
      p.rolloffFactor = opts.rolloff ?? 1.15;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
      else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p);
      out = p;
    }
    out.connect(this.master);
    src.start();
    // v2.2: 저역 썸프 레이어 (제한된 웹뷰에서도 try/catch로 안전하게 통과)
    const th = THUMP_LAYER[name];
    if (th) this._thump(th[0], th[1], th[3] * Math.min(1.25, opts.gain ?? 1), th[2]);
  }

  // v2.2: 사인파 저역 펀치 — 주파수가 빠르게 떨어지며 짧게 울린다
  _thump(f0, f1, gain, dur) {
    if (!this.ctx || !this.master || this.muted) return;
    try {
      const c = this.ctx, t = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(Math.max(20, f0), t);
      o.frequency.exponentialRampToValueAtTime(Math.max(16, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.03);
    } catch (e) { /* Web Audio 제한 환경에서도 무해하게 무시 */ }
  }

  // ---- buffer synthesis ----
  _buf(seconds, fill, peakTarget = 0.9) {
    const sr = this.ctx.sampleRate;
    const len = Math.max(8, Math.floor(sr * seconds));
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    fill(d, sr, len, seconds);
    let peak = 0;
    for (let i = 0; i < len; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    if (peak > 1e-5) { const k = peakTarget / peak; for (let i = 0; i < len; i++) d[i] *= k; }
    return buf;
  }

  _partials(d, sr, len, list) {
    for (const p of list) {
      let ph = 0;
      for (let i = Math.floor(p.t0 * sr); i < len; i++) {
        const t = i / sr - p.t0;
        const env = Math.exp(-t / p.tau) * Math.min(1, t * 400);
        ph += TAU * p.f * (1 + 0.002 * Math.sin(t * 30)) / sr;
        d[i] += Math.sin(ph) * env * p.amp;
      }
    }
  }

  _buildBuffers() {
    const B = this.buffers;

    // ---- explosion (big low boom + rumble + crackle) ----
    B.explosion = this._buf(2.3, (d, sr, len) => {
      let lp = 0, lp2 = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = Math.random() * 2 - 1;
        const fc = 80 + 2200 * Math.exp(-t * 5.2);
        const a = 1 - Math.exp(-TAU * fc / sr);
        lp += a * (n - lp);
        lp2 += (1 - Math.exp(-TAU * (60 + 400 * Math.exp(-t * 2)) / sr)) * (n - lp2);
        const f = 34 + 62 * Math.exp(-t * 1.6);
        ph += TAU * f / sr;
        const sub = Math.sin(ph) * Math.exp(-t * 2.8);
        let s = lp * Math.exp(-t * 1.9) * 1.5 + lp2 * Math.exp(-t * 1.2) * 2.2 + sub * 1.15;
        s += n * Math.exp(-t * 55) * 1.3;
        if (Math.random() < 0.006) s += (Math.random() * 2 - 1) * 0.7 * Math.exp(-t * 1.5);
        d[i] = s * Math.min(1, t / 0.0015);
      }
    });

    // ---- SMG shot ----
    B.smgShot = this._buf(0.17, (d, sr, len) => {
      let hp = 0, prev = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = Math.random() * 2 - 1;
        hp = 0.72 * (hp + n - prev); prev = n;
        const f = 68 + 170 * Math.exp(-t * 30);
        ph += TAU * f / sr;
        const s = hp * Math.exp(-t * 42) * 1.2 + Math.sin(ph) * Math.exp(-t * 30) * 0.95 + n * Math.exp(-t * 95) * 0.8;
        d[i] = s * Math.min(1, t / 0.0008);
      }
    }, 0.85);

    // ---- Shotgun blast ----
    B.shotgunFire = this._buf(0.85, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = Math.random() * 2 - 1;
        const fc = 140 + 2600 * Math.exp(-t * 6.5);
        lp += (1 - Math.exp(-TAU * fc / sr)) * (n - lp);
        const f = 42 + 115 * Math.exp(-t * 11);
        ph += TAU * f / sr;
        let s = lp * Math.exp(-t * 6.2) * 1.5 + Math.sin(ph) * Math.exp(-t * 11) * 1.15 + n * Math.exp(-t * 70) * 1.2;
        if (t > 0.028) { const tt = t - 0.028; s += (Math.random() * 2 - 1) * Math.exp(-tt * 10) * 0.7; }
        d[i] = s * Math.min(1, t / 0.0012);
      }
    });

    // ---- RPG launch ----
    B.rpgLaunch = this._buf(0.95, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = Math.random() * 2 - 1;
        const fc = 220 + 2800 * Math.exp(-t * 4.2);
        lp += (1 - Math.exp(-TAU * fc / sr)) * (n - lp);
        const f = 40 + 95 * Math.exp(-t * 5.5);
        ph += TAU * f / sr;
        const env = t < 0.04 ? t / 0.04 : Math.exp(-(t - 0.04) * 3.8);
        const s = lp * env * 1.5 + Math.sin(ph) * Math.exp(-t * 7) * 1.1 + n * Math.exp(-t * 60) * 1.1;
        d[i] = s;
      }
    });

    // ---- swing whoosh ----
    B.whoosh = this._buf(0.34, (d, sr, len, dur) => {
      let lo = 0, bp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, k = t / dur;
        const n = Math.random() * 2 - 1;
        const fc = 220 + 1500 * Math.sin(Math.PI * k);
        const f = 2 * Math.sin(Math.PI * Math.min(0.45, fc / sr));
        const hi = n - lo - 0.35 * bp;
        bp += f * hi; lo += f * bp;
        const env = Math.pow(Math.sin(Math.PI * k), 1.6);
        d[i] = bp * env;
      }
    }, 0.65);

    // ---- hammer impact ----
    B.hammerHit = this._buf(0.42, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 1200 / sr)) * (n - lp);
        const f = 46 + 90 * Math.exp(-t * 16);
        ph += TAU * f / sr;
        const s = lp * Math.exp(-t * 34) * 1.2 + Math.sin(ph) * Math.exp(-t * 13) * 1.25 + n * Math.exp(-t * 110) * 1.1
          + Math.sin(TAU * 610 * t) * Math.exp(-t * 28) * 0.22;
        d[i] = s * Math.min(1, t / 0.001);
      }
    });

    // ---- glass break ----
    B.glassBreak = this._buf(0.8, (d, sr, len) => {
      const partials = [];
      for (let k = 0; k < 16; k++) partials.push({ f: rnd(6200, 1700), t0: rnd(0.16, 0), tau: rnd(0.2, 0.035), amp: rnd(1, 0.25) });
      this._partials(d, sr, len, partials);
      let hp = 0, prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        hp = 0.8 * (hp + n - prev); prev = n;
        d[i] += hp * Math.exp(-t * 24) * 1.1 + n * Math.exp(-t * 6) * 0.12;
      }
    }, 0.82);

    // ---- ceramic break ----
    B.ceramicBreak = this._buf(0.65, (d, sr, len) => {
      const partials = [];
      for (let k = 0; k < 11; k++) partials.push({ f: rnd(2900, 520), t0: rnd(0.1, 0), tau: rnd(0.16, 0.03), amp: rnd(1, 0.3) });
      this._partials(d, sr, len, partials);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 2600 / sr)) * (n - lp);
        d[i] += lp * Math.exp(-t * 26) * 1.15 + Math.sin(TAU * 85 * t) * Math.exp(-t * 20) * 0.4;
      }
    }, 0.82);

    // ---- wood break ----
    B.woodBreak = this._buf(0.52, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 850 / sr)) * (n - lp);
        const f = 52 + 70 * Math.exp(-t * 18);
        ph += TAU * f / sr;
        let s = lp * Math.exp(-t * 20) * 1.2 + Math.sin(ph) * Math.exp(-t * 16) * 0.95;
        for (const ti of [0, 0.05, 0.115, 0.19]) if (t > ti) s += (Math.random() * 2 - 1) * Math.exp(-(t - ti) * 95) * 0.7;
        d[i] = s * Math.min(1, t / 0.0008);
      }
    }, 0.85);

    // ---- brick break ----
    B.brickBreak = this._buf(0.75, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 680 / sr)) * (n - lp);
        const f = 36 + 58 * Math.exp(-t * 12);
        ph += TAU * f / sr;
        let s = lp * Math.exp(-t * 12) * 1.25 + Math.sin(ph) * Math.exp(-t * 9) * 0.95;
        d[i] = s * Math.min(1, t / 0.001);
      }
      for (let k = 0; k < 8; k++) {
        const t0 = rnd(0.42, 0.02), tau = rnd(70, 30);
        let l2 = 0;
        for (let i = Math.floor(t0 * sr); i < len; i++) {
          const tt = i / sr - t0; const n = Math.random() * 2 - 1;
          l2 += (1 - Math.exp(-TAU * 1500 / sr)) * (n - l2);
          d[i] += l2 * Math.exp(-tt * tau) * 0.55;
        }
      }
    }, 0.86);

    // ---- metal break ----
    B.metalBreak = this._buf(0.95, (d, sr, len) => {
      const partials = [270, 455, 720, 1160, 1690, 2480].map((f, i) => ({ f: f * rnd(1.05, 0.95), t0: rnd(0.03, 0), tau: rnd(0.55, 0.2) - i * 0.03, amp: 0.75 - i * 0.08 }));
      this._partials(d, sr, len, partials);
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 1800 / sr)) * (n - lp);
        const f = 40 + 60 * Math.exp(-t * 16);
        ph += TAU * f / sr;
        d[i] += lp * Math.exp(-t * 28) * 1.1 + Math.sin(ph) * Math.exp(-t * 14) * 0.7;
      }
    }, 0.84);

    // ---- metal drum clang ----
    B.drumHit = this._buf(0.6, (d, sr, len) => {
      const partials = [108, 163, 218, 349, 512].map((f, i) => ({ f: f * rnd(1.03, 0.97), t0: 0, tau: 0.42 - i * 0.06, amp: 0.8 - i * 0.12 }));
      this._partials(d, sr, len, partials);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 2200 / sr)) * (n - lp);
        d[i] += lp * Math.exp(-t * 38) * 1.1 + Math.sin(TAU * 72 * t) * Math.exp(-t * 20) * 0.8;
      }
    }, 0.85);

    // ---- shotgun pump ----
    B.pump = this._buf(0.42, (d, sr, len) => {
      for (const [t0, amp] of [[0.0, 1.0], [0.2, 0.9]]) {
        let hp = 0, prev = 0;
        for (let i = Math.floor(t0 * sr); i < len; i++) {
          const tt = i / sr - t0; const n = Math.random() * 2 - 1;
          hp = 0.8 * (hp + n - prev); prev = n;
          d[i] += hp * Math.exp(-tt * 120) * amp + Math.sin(TAU * 260 * tt) * Math.exp(-tt * 55) * 0.5 * amp;
        }
      }
    }, 0.7);

    // ---- grenade tick ----
    B.tick = this._buf(0.06, (d, sr, len) => {
      for (let i = 0; i < len; i++) { const t = i / sr; d[i] = Math.sin(TAU * 2500 * t) * Math.exp(-t * 110) + Math.sin(TAU * 3800 * t) * Math.exp(-t * 140) * 0.5; }
    }, 0.6);

    // ---- grenade bounce ----
    B.bounce = this._buf(0.2, (d, sr, len) => {
      this._partials(d, sr, len, [{ f: 1080, t0: 0, tau: 0.05, amp: 1 }, { f: 2310, t0: 0, tau: 0.035, amp: 0.6 }, { f: 3620, t0: 0, tau: 0.025, amp: 0.35 }]);
    }, 0.55);

    // ---- shell casing ping ----
    B.casing = this._buf(0.17, (d, sr, len) => {
      this._partials(d, sr, len, [{ f: 3600, t0: 0, tau: 0.04, amp: 1 }, { f: 5400, t0: 0, tau: 0.03, amp: 0.7 }, { f: 7100, t0: 0, tau: 0.02, amp: 0.4 }]);
    }, 0.4);

    // ---- generic thud (hammer hitting wall etc.) ----
    B.thud = this._buf(0.3, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 480 / sr)) * (n - lp);
        const f = 38 + 55 * Math.exp(-t * 18);
        ph += TAU * f / sr;
        d[i] = lp * Math.exp(-t * 30) * 1.1 + Math.sin(ph) * Math.exp(-t * 16) * 1.0;
      }
    }, 0.7);

    // ---- non-lethal dull knock (wood / brick hit, P2) ----
    B.knock = this._buf(0.22, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 700 / sr)) * (n - lp);
        const f = 70 + 90 * Math.exp(-t * 30);
        ph += TAU * f / sr;
        d[i] = lp * Math.exp(-t * 46) * 1.1 + Math.sin(ph) * Math.exp(-t * 28) * 0.95;
      }
    }, 0.62);

    // ---- non-lethal clink (ceramic / glass tap, P2) ----
    B.clink = this._buf(0.28, (d, sr, len) => {
      const partials = [1620, 2450, 3380, 4720].map((f, i) => ({ f: f * rnd(1.04, 0.96), t0: 0, tau: 0.085 - i * 0.016, amp: 0.85 - i * 0.16 }));
      this._partials(d, sr, len, partials);
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        d[i] += n * Math.exp(-t * 180) * 0.55;
      }
    }, 0.55);

    // ---- v2.1: 월드(정적 표면/소품) 피격음 ----
    // 콘크리트/벽: 짧은 '톡' (건식 타격)
    B.impactConcrete = this._buf(0.16, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 1400 / sr)) * (n - lp);
        const f = 120 + 190 * Math.exp(-t * 60);
        ph += TAU * f / sr;
        d[i] = lp * Math.exp(-t * 58) * 1.3 + Math.sin(ph) * Math.exp(-t * 42) * 0.8;
      }
    }, 0.6);
    // 금속: 짧은 금속성 팅 + 고주파
    B.impactMetal = this._buf(0.28, (d, sr, len) => {
      this._partials(d, sr, len, [
        { f: 1180, t0: 0, tau: 0.075, amp: 0.9 }, { f: 1870, t0: 0, tau: 0.055, amp: 0.6 },
        { f: 2950, t0: 0, tau: 0.035, amp: 0.45 }, { f: 430, t0: 0, tau: 0.06, amp: 0.5 },
      ]);
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        d[i] += n * Math.exp(-t * 170) * 0.85 + Math.sin(TAU * 190 * t) * Math.exp(-t * 60) * 0.4;
      }
    }, 0.62);
    // 목재: 둔탁한 중저음 + 짧은 갈라짐
    B.impactWood = this._buf(0.2, (d, sr, len) => {
      let lp = 0, ph = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 820 / sr)) * (n - lp);
        const f = 85 + 110 * Math.exp(-t * 45);
        ph += TAU * f / sr;
        d[i] = lp * Math.exp(-t * 44) * 1.2 + Math.sin(ph) * Math.exp(-t * 34) * 1.0;
      }
    }, 0.58);
    // 유리: 짧은 고음 틴 + 균열
    B.impactGlass = this._buf(0.3, (d, sr, len) => {
      this._partials(d, sr, len, [
        { f: 3100, t0: 0, tau: 0.06, amp: 0.9 }, { f: 4700, t0: 0.008, tau: 0.045, amp: 0.6 },
        { f: 6300, t0: 0.02, tau: 0.03, amp: 0.4 },
      ]);
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        d[i] += n * Math.exp(-t * 220) * 0.75;
      }
    }, 0.55);
    // 도자기/타일: 맑은 클링
    B.impactCeramic = this._buf(0.24, (d, sr, len) => {
      this._partials(d, sr, len, [
        { f: 1520, t0: 0, tau: 0.07, amp: 0.85 }, { f: 2380, t0: 0, tau: 0.05, amp: 0.6 }, { f: 3420, t0: 0, tau: 0.035, amp: 0.4 },
      ]);
      for (let i = 0; i < len; i++) { const t = i / sr; const n = Math.random() * 2 - 1; d[i] += n * Math.exp(-t * 230) * 0.6; }
    }, 0.58);
    // 플라스틱/천막: 가벼운 톡
    B.impactPlastic = this._buf(0.14, (d, sr, len) => {
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        lp += (1 - Math.exp(-TAU * 1900 / sr)) * (n - lp);
        d[i] = lp * Math.exp(-t * 75) * 1.3 + Math.sin(TAU * 310 * t) * Math.exp(-t * 55) * 0.6;
      }
    }, 0.5);

    // ---- v2.1: 명중 확인음 (히트마커용 짧은 틱) ----
    B.hitConfirm = this._buf(0.07, (d, sr, len) => {
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        d[i] = (Math.sin(TAU * 1650 * t) * 0.8 + Math.sin(TAU * 2450 * t) * 0.4) * Math.exp(-t * 120);
      }
    }, 0.42);

    // ---- v2.1: 무기 교체 클릭 (펌프와 구분되는 짧은 기계음) ----
    B.weaponSwitch = this._buf(0.16, (d, sr, len) => {
      for (const [t0, f, amp] of [[0, 380, 1.0], [0.045, 620, 0.8], [0.085, 290, 0.6]]) {
        for (let i = Math.floor(t0 * sr); i < len; i++) {
          const tt = i / sr - t0; const n = Math.random() * 2 - 1;
          d[i] += (Math.sin(TAU * f * tt) * Math.exp(-tt * 90) + n * Math.exp(-tt * 260) * 0.7) * amp;
        }
      }
    }, 0.55);

    // ---- v2.1: 균열/파손 단계 사운드 ----
    B.crack = this._buf(0.19, (d, sr, len) => {
      let hp = 0, prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        hp = 0.8 * (hp + n - prev); prev = n;
        const gate = (Math.sin(t * 420 * TAU) > 0.1 ? 1 : 0.12);
        d[i] = hp * gate * Math.exp(-t * 34) + Math.sin(TAU * 240 * t) * Math.exp(-t * 44) * 0.5;
      }
    }, 0.55);

    // ---- electric spark / lamp short (v2 조명 파괴) ----
    B.spark = this._buf(0.42, (d, sr, len) => {
      let hp = 0, prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr; const n = Math.random() * 2 - 1;
        hp = 0.78 * (hp + n - prev); prev = n;
        const crackle = (Math.sin(t * 190 * TAU) > 0.2 ? 1 : 0.15) * Math.exp(-t * 13);
        d[i] = hp * crackle * 0.55 + Math.sin(t * TAU * 120) * Math.exp(-t * 32) * 0.25;
      }
    }, 0.5);
  }
}
