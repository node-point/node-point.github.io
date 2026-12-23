// ============================================================
// SMASH ZERO v2 — procedural canvas textures (0 external files)
// 전부 로컬 캔버스로 생성해 스테이지 전환 시 dispose 된다.
// ============================================================
import * as THREE from 'three';

function mk(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

const noiseRect = (g, W, H, n, alpha, base = 0) => {
  for (let i = 0; i < n; i++) {
    const v = base + Math.random() * 140 | 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
};

export class TexLib {
  constructor() {
    this.cache = new Map();
    this.textures = new Set();
  }

  _store(key, t) { this.textures.add(t); this.cache.set(key, t); return t; }

  /** 자산 텍스처의 반복 클론 (원본 자산은 공유, 클론만 dispose) */
  repeat(src, rx = 1, ry = 1, rot = 0) {
    const t = src.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    if (rot) { t.center.set(0.5, 0.5); t.rotation = rot; }
    t.needsUpdate = true;
    this.textures.add(t);
    return t;
  }

  hazard() {
    if (this.cache.has('hazard')) return this.cache.get('hazard');
    return this._store('hazard', mk(128, 128, (g, W, H) => {
      g.fillStyle = '#d9a514'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#17181a'; g.lineWidth = 22;
      for (let k = -H; k < W + H; k += 44) { g.beginPath(); g.moveTo(k, H); g.lineTo(k + H, 0); g.stroke(); }
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(30,28,24,${0.05 + Math.random() * 0.12})`;
        g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 14, 1 + Math.random() * 3);
      }
    }));
  }

  zone(letter) {
    const key = 'zone' + letter;
    if (this.cache.has(key)) return this.cache.get(key);
    return this._store(key, mk(256, 256, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.strokeStyle = 'rgba(236,228,204,0.86)'; g.fillStyle = 'rgba(236,228,204,0.9)'; g.lineWidth = 9;
      g.beginPath(); g.arc(W / 2, H / 2 - 6, 94, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H / 2 - 6, 106, 0.2, 2.6); g.stroke();
      g.font = '900 132px "Arial Black", "Liberation Sans", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(letter, W / 2, H / 2 + 2);
      g.font = '800 24px "Liberation Sans", sans-serif';
      g.fillText('ZONE', W / 2, H / 2 + 82);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(0,0,0,${0.35 + Math.random() * 0.5})`;
        g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 0.8 + Math.random() * 3.4, 0, Math.PI * 2); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }));
  }

  shutterMap() {
    if (this.cache.has('shutterMap')) return this.cache.get('shutterMap');
    return this._store('shutterMap', mk(256, 512, (g, W, H) => {
      g.fillStyle = '#586572'; g.fillRect(0, 0, W, H);
      const slatH = 24;
      for (let y = 0; y < H; y += slatH) {
        const grd = g.createLinearGradient(0, y, 0, y + slatH);
        grd.addColorStop(0.0, '#8c9bab'); grd.addColorStop(0.16, '#6d7c8c'); grd.addColorStop(0.55, '#4c5866');
        grd.addColorStop(0.82, '#2c3540'); grd.addColorStop(0.94, '#7d8c9a'); grd.addColorStop(1.0, '#9fadb9');
        g.fillStyle = grd; g.fillRect(0, y, W, slatH);
        g.fillStyle = 'rgba(12,16,20,0.65)'; g.fillRect(0, y + slatH - 2, W, 2);
        g.fillStyle = 'rgba(20,26,32,0.5)';
        for (let x = 32; x < W; x += 64) { g.beginPath(); g.arc(x, y + slatH * 0.5, 2.1, 0, Math.PI * 2); g.fill(); }
      }
      for (let i = 0; i < 80; i++) {
        const a = 0.04 + Math.random() * 0.08;
        g.fillStyle = `rgba(${18 + Math.random() * 30},${24 + Math.random() * 30},${30 + Math.random() * 34},${a})`;
        g.fillRect(Math.random() * W, 0, 1 + Math.random() * 8, H);
      }
      g.fillStyle = '#171b20'; g.fillRect(0, H - 12, W, 12);
    }));
  }

  shutterBump() {
    if (this.cache.has('shutterBump')) return this.cache.get('shutterBump');
    return this._store('shutterBump', mk(256, 256, (g, W, H) => {
      g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 12) { g.fillStyle = '#dcdcdc'; g.fillRect(0, y, W, 3); g.fillStyle = '#303030'; g.fillRect(0, y + 8, W, 3); }
    }, { srgb: false }));
  }

  carpet() {
    if (this.cache.has('carpet')) return this.cache.get('carpet');
    return this._store('carpet', mk(256, 256, (g, W, H) => {
      g.fillStyle = '#2c3852'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 5200; i++) {
        const v = Math.random();
        g.fillStyle = v < 0.5 ? `rgba(20,26,40,${0.25 + Math.random() * 0.3})` : `rgba(96,116,150,${0.10 + Math.random() * 0.16})`;
        g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 3, 1 + Math.random() * 2);
      }
      // subtle carpet tile seams
      g.strokeStyle = 'rgba(12,16,26,0.35)'; g.lineWidth = 2;
      g.strokeRect(0, 0, W, H);
    }));
  }

  ceilingTile() {
    if (this.cache.has('ceilingTile')) return this.cache.get('ceilingTile');
    return this._store('ceilingTile', mk(512, 512, (g, W, H) => {
      g.fillStyle = '#d6d9de'; g.fillRect(0, 0, W, H);
      const n = 4, s = W / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const ox = x * s, oy = y * s;
        g.fillStyle = '#e0e3e7'; g.fillRect(ox + 3, oy + 3, s - 6, s - 6);
        for (let k = 0; k < 90; k++) {
          g.fillStyle = `rgba(150,158,168,${0.10 + Math.random() * 0.12})`;
          g.beginPath(); g.arc(ox + 6 + Math.random() * (s - 12), oy + 6 + Math.random() * (s - 12), 1.2, 0, 6.3); g.fill();
        }
        g.strokeStyle = 'rgba(120,128,138,0.85)'; g.lineWidth = 3; g.strokeRect(ox + 1.5, oy + 1.5, s - 3, s - 3);
      }
    }));
  }

  plaster(tint = '#e9ecf0') {
    const key = 'plaster' + tint;
    if (this.cache.has(key)) return this.cache.get(key);
    return this._store(key, mk(256, 256, (g, W, H) => {
      g.fillStyle = tint; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 1600; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? 120 : 255},${Math.random() < 0.5 ? 128 : 255},${Math.random() < 0.5 ? 138 : 255},${0.03 + Math.random() * 0.05})`;
        g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 10, 1 + Math.random() * 4);
      }
    }));
  }

  marble() {
    if (this.cache.has('marble')) return this.cache.get('marble');
    return this._store('marble', mk(512, 512, (g, W, H) => {
      g.fillStyle = '#c4c2bc'; g.fillRect(0, 0, W, H);
      // gray veins
      for (let v = 0; v < 14; v++) {
        let x = Math.random() * W, y = Math.random() * H;
        g.strokeStyle = `rgba(${110 + Math.random() * 50},${112 + Math.random() * 50},${120 + Math.random() * 50},${0.10 + Math.random() * 0.20})`;
        g.lineWidth = 0.6 + Math.random() * 3;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 9; k++) {
          x += (Math.random() - 0.35) * 90; y += (Math.random() - 0.5) * 110;
          g.quadraticCurveTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40, x, y);
        }
        g.stroke();
      }
      // faint tile seams
      g.strokeStyle = 'rgba(150,150,150,0.25)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
      for (let i = 0; i < 1200; i++) {
        g.fillStyle = `rgba(120,120,128,${Math.random() * 0.05})`;
        g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
      }
    }));
  }

  asphalt() {
    if (this.cache.has('asphalt')) return this.cache.get('asphalt');
    return this._store('asphalt', mk(256, 256, (g, W, H) => {
      g.fillStyle = '#2b2e33'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 7000; i++) {
        const v = 30 + Math.random() * 90 | 0;
        g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.14 + Math.random() * 0.3})`;
        g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
      }
      for (let i = 0; i < 8; i++) {
        g.strokeStyle = 'rgba(15,16,18,0.4)'; g.lineWidth = 1 + Math.random() * 1.5;
        let x = Math.random() * W, y = Math.random() * H;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); }
        g.stroke();
      }
    }));
  }

  concreteBlock() {
    if (this.cache.has('concreteBlock')) return this.cache.get('concreteBlock');
    return this._store('concreteBlock', mk(256, 256, (g, W, H) => {
      g.fillStyle = '#9a9a94'; g.fillRect(0, 0, W, H);
      const bw = 128, bh = 64;
      for (let row = 0; row < 4; row++) {
        for (let col = -1; col < 3; col++) {
          const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
          const tone = 138 + Math.random() * 26;
          g.fillStyle = `rgb(${tone},${tone - 2},${tone - 8})`;
          g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
          for (let k = 0; k < 40; k++) {
            const v = 110 + Math.random() * 70 | 0;
            g.fillStyle = `rgba(${v},${v},${v - 4},0.25)`;
            g.fillRect(x + 4 + Math.random() * (bw - 10), y + 4 + Math.random() * (bh - 10), 2, 2);
          }
        }
      }
      g.strokeStyle = 'rgba(70,70,68,0.8)'; g.lineWidth = 3;
      for (let row = 0; row <= 4; row++) { g.beginPath(); g.moveTo(0, row * bh); g.lineTo(W, row * bh); g.stroke(); }
      for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
        const x = col * bw + (row % 2 ? bw / 2 : 0);
        g.beginPath(); g.moveTo(x, row * bh); g.lineTo(x, row * bh + bh); g.stroke();
      }
    }));
  }

  corrugated() {
    if (this.cache.has('corrugated')) return this.cache.get('corrugated');
    return this._store('corrugated', mk(256, 256, (g, W, H) => {
      g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 16) {
        const grd = g.createLinearGradient(x, 0, x + 16, 0);
        grd.addColorStop(0, '#9a9a9a'); grd.addColorStop(0.35, '#f2f2f2'); grd.addColorStop(0.65, '#c6c6c6'); grd.addColorStop(1, '#8c8c8c');
        g.fillStyle = grd; g.fillRect(x, 0, 16, H);
      }
      // rust streaks
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(120,70,40,${0.05 + Math.random() * 0.12})`;
        g.fillRect(Math.random() * W, Math.random() * H * 0.5, 2 + Math.random() * 4, 30 + Math.random() * 150);
      }
    }));
  }

  /** 건물 외벽 + 창문 (야간 도시) — { map, emissiveMap } */
  facade(seed = 1) {
    const key = 'facade' + seed;
    if (this.cache.has(key)) return this.cache.get(key);
    const draw = (g, W, H, litOnly) => {
      if (litOnly) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      else { g.fillStyle = '#141a26'; g.fillRect(0, 0, W, H); }
      const cols = 6, rows = 10, cw = W / cols, ch = H / rows;
      let r = seed * 9301 + 49297;
      const rand = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
      for (let y = 1; y < rows; y++) for (let x = 0; x < cols; x++) {
        const px = x * cw + cw * 0.18, py = y * ch + ch * 0.18, ww = cw * 0.64, wh = ch * 0.58;
        const lit = rand() < 0.38;
        if (litOnly) {
          if (!lit) continue;
          const warm = rand() < 0.75;
          g.fillStyle = warm ? `rgba(255,${190 + rand() * 40 | 0},110,0.95)` : 'rgba(150,205,255,0.9)';
          g.fillRect(px, py, ww, wh);
          if (rand() < 0.5) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px, py + wh * 0.5, ww, 2); }
        } else {
          g.fillStyle = lit ? (rand() < 0.75 ? '#7a6a4a' : '#4e6272') : '#0b1018';
          g.fillRect(px, py, ww, wh);
          g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2; g.strokeRect(px, py, ww, wh);
        }
      }
    };
    const map = mk(256, 512, (g, W, H) => draw(g, W, H, false));
    const em = mk(256, 512, (g, W, H) => draw(g, W, H, true));
    const out = { map, emissiveMap: em };
    this.textures.add(map); this.textures.add(em);
    this.cache.set(key, out);
    return out;
  }

  /** 갤러리 전시 작품 (추상화) */
  art(variant = 0) {
    const key = 'art' + variant;
    if (this.cache.has(key)) return this.cache.get(key);
    return this._store(key, mk(256, 320, (g, W, H) => {
      const palettes = [
        ['#1e2a44', '#e86a33', '#f2c14e', '#f7f3e8'], ['#0f3d3e', '#e2f0cb', '#ffb4a2', '#f7ede2'],
        ['#2b1e3a', '#c8553d', '#f28f3b', '#ffd5c2'], ['#1c2a39', '#4f9da6', '#facf5a', '#f6e9e9'],
      ];
      const p = palettes[variant % palettes.length];
      g.fillStyle = p[0]; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) {
        g.fillStyle = p[1 + (i % 3)] + 'cc';
        if (i % 2) { g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 20 + Math.random() * 70, 0, 6.3); g.fill(); }
        else g.fillRect(Math.random() * W * 0.7, Math.random() * H * 0.7, 30 + Math.random() * 110, 20 + Math.random() * 90);
      }
      g.strokeStyle = p[3]; g.lineWidth = 10; g.strokeRect(6, 6, W - 12, H - 12);
    }, { repeat: false }));
  }

  /** 네온 간판 텍스트 (emissive map) */
  neon(text, color = '#ff4fa3') {
    const key = 'neon' + text + color;
    if (this.cache.has(key)) return this.cache.get(key);
    return this._store(key, mk(512, 160, (g, W, H) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      g.font = '900 96px "Arial Black", "Pretendard", "Malgun Gothic", "Liberation Sans", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = color; g.shadowBlur = 26; g.fillStyle = color;
      g.fillText(text, W / 2, H / 2 + 4);
      g.shadowBlur = 10; g.fillStyle = '#fff';
      g.globalAlpha = 0.85; g.fillText(text, W / 2, H / 2 + 4);
      g.globalAlpha = 1; g.shadowBlur = 0;
      // tube frame
      g.strokeStyle = color; g.lineWidth = 7; g.shadowColor = color; g.shadowBlur = 18;
      g.strokeRect(12, 12, W - 24, H - 24);
    }, { repeat: false }));
  }

  /** 홀로그램/발광 라이트맵 (천장등·간판용) — 순백 발광 */
  glowSprite() {
    if (this.cache.has('glowSprite')) return this.cache.get('glowSprite');
    return this._store('glowSprite', mk(128, 128, (g, W, H) => {
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.62)');
      grd.addColorStop(0.6, 'rgba(255,255,255,0.16)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
    }, { srgb: false, repeat: false }));
  }

  /** 도로 차선 (흰 페인트) */
  lanePaint() {
    if (this.cache.has('lanePaint')) return this.cache.get('lanePaint');
    return this._store('lanePaint', mk(128, 128, (g, W, H) => {
      g.fillStyle = '#d9d9d2'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(60,62,64,${0.1 + Math.random() * 0.35})`;
        g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 5, 1 + Math.random() * 3);
      }
    }));
  }

  skyline() {
    if (this.cache.has('skyline')) return this.cache.get('skyline');
    return this._store('skyline', mk(1024, 256, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      let x = 0;
      while (x < W) {
        const bw = 30 + Math.random() * 70, bh = 50 + Math.random() * 180;
        g.fillStyle = `rgb(${10 + Math.random() * 12 | 0},${14 + Math.random() * 14 | 0},${24 + Math.random() * 20 | 0})`;
        g.fillRect(x, H - bh, bw, bh);
        for (let wy = H - bh + 8; wy < H - 8; wy += 12) for (let wx = x + 5; wx < x + bw - 5; wx += 10) {
          if (Math.random() < 0.42) { g.fillStyle = Math.random() < 0.8 ? '#ffd98a' : '#9fd0ff'; g.fillRect(wx, wy, 4, 6); }
        }
        x += bw + 2;
      }
    }, { repeat: true }));
  }

  dispose() {
    for (const t of this.textures) { try { t.dispose(); } catch (e) { /* noop */ } }
    this.textures.clear();
    this.cache.clear();
  }
}
