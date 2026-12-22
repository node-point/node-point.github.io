// ============================================================
// SMASH ZERO — HUD, menus, quick slots, touch controls, popups
// ============================================================
import { WEAPONS, GAME } from './config.js';

export class UI {
  constructor(ctx) {
    this.ctx = ctx;
    this.$ = (id) => document.getElementById(id);
    this.el = {
      hud: this.$('hud'), score: this.$('score'), combo: this.$('combo'), comboX: this.$('combo-x'),
      comboFill: this.$('combo-fill'), timer: this.$('timer'), destroyPct: this.$('destroy-pct'), destroyFill: this.$('destroy-fill'),
      crosshair: this.$('crosshair'), hitmarker: this.$('hitmarker'), popups: this.$('popups'), weaponSlots: this.$('weapon-slots'),
      menu: this.$('menu'), loadingBox: this.$('loading-box'), loadFill: this.$('load-fill'), loadLabel: this.$('load-label'),
      modeSelect: this.$('mode-select'), controlsHint: this.$('controls-hint'), pause: this.$('pause'), result: this.$('result'),
      resScore: this.$('res-score'), resPct: this.$('res-pct'), resCombo: this.$('res-combo'), btnRetry: this.$('btn-retry'), btnFree: this.$('btn-free'),
      btnMute: this.$('btn-mute'), btnQuality: this.$('btn-quality'), btnReset: this.$('btn-reset'), btnPause: this.$('btn-pause'),
      btnFire: this.$('btn-fire'), btnJump: this.$('btn-jump'), joystick: this.$('joystick'), joystickKnob: this.$('joystick-knob'),
      modeBadge: this.$('mode-badge'), perf: this.$('perf'),
    };
    this.slots = [];
    this._popupList = [];
    this.isTouch = ctx.input ? ctx.input.isTouch : false;
    this._lastHud = {};
    this._buildSlots();
    this._bind();
    this.setTouchUI(this.isTouch);
  }

  _buildSlots() {
    const box = this.el.weaponSlots;
    box.innerHTML = '';
    WEAPONS.forEach((w, i) => {
      const b = document.createElement('button');
      b.className = 'w-slot';
      b.type = 'button';
      b.innerHTML = `<span class="key">${i + 1}</span><span class="ico">${w.icon}</span><span class="nm">${w.name}</span><div class="cd"><i></i></div>`;
      const onDown = (e) => { e.preventDefault(); e.stopPropagation(); this.ctx.selectWeapon(i); };
      b.addEventListener('pointerdown', onDown);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      box.appendChild(b);
      this.slots.push({ btn: b, cd: b.querySelector('.cd > i') });
    });
  }

  _bind() {
    const ctx = this.ctx;
    this.el.btnMute.addEventListener('click', (e) => { e.stopPropagation(); ctx.toggleMute(); });
    this.el.btnQuality.addEventListener('click', (e) => { e.stopPropagation(); ctx.toggleQuality(); });
    this.el.btnReset.addEventListener('click', (e) => { e.stopPropagation(); ctx.resetRoom(); });
    if (this.el.btnPause) this.el.btnPause.addEventListener('click', (e) => { e.stopPropagation(); if (ctx.pause) ctx.pause(); });
    for (const card of this.el.modeSelect.querySelectorAll('.mode-card')) {
      card.addEventListener('click', () => { ctx.startGame(card.dataset.mode); });
    }
    this.el.btnRetry.addEventListener('click', () => { ctx.startGame('time'); });
    this.el.btnFree.addEventListener('click', () => { ctx.startGame('free'); });
    this.el.pause.addEventListener('click', () => { ctx.resumeFromPause(); });

    // touch fire / jump (the HUD has pointer-events:none, these buttons re-enable it)
    const fire = this.el.btnFire, jump = this.el.btnJump;
    const fireDown = (e) => { e.preventDefault(); e.stopPropagation(); ctx.input.pressFire(true); fire.classList.add('down'); };
    const fireUp = (e) => { e.preventDefault(); e.stopPropagation(); ctx.input.pressFire(false); fire.classList.remove('down'); };
    fire.addEventListener('pointerdown', fireDown);
    fire.addEventListener('pointerup', fireUp);
    fire.addEventListener('pointercancel', fireUp);
    fire.addEventListener('pointerleave', fireUp);
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); ctx.input.jump(); jump.classList.add('down'); });
    const jumpUp = (e) => { e.preventDefault(); e.stopPropagation(); jump.classList.remove('down'); };
    jump.addEventListener('pointerup', jumpUp);
    jump.addEventListener('pointercancel', jumpUp);
    jump.addEventListener('pointerleave', jumpUp);
  }

  setTouchUI(isTouch) {
    this.isTouch = isTouch;
    document.body.classList.toggle('touch', !!isTouch);
    this.el.btnFire.classList.toggle('hidden', !isTouch);
    this.el.btnJump.classList.toggle('hidden', !isTouch);
    if (this.el.btnPause) this.el.btnPause.classList.toggle('hidden', !isTouch);
    this.el.controlsHint.innerHTML = isTouch
      ? '<b>모바일</b> 왼쪽 화면 드래그 = 이동 조이스틱 · 오른쪽 드래그 = 시점 회전 · <b>발사</b>/<b>점프</b> 버튼 · 우상단 ⏸ 일시정지 · 하단 무기 슬롯(1~5) 터치 교체 · 상단 <b>고/중</b> 화질 전환 · <b>↺</b> 리셋'
      : '<span class="k">WASD</span> 이동 · <span class="k">Space</span> 점프 · <span class="k">마우스</span> 조준 · <span class="k">좌클릭</span> 발사 · <span class="k">1~5</span> 무기 · <span class="k">R</span> 리셋 · <span class="k">M</span> 음소거 · <span class="k">Esc</span> 일시정지';
  }

  setLoadProgress(p, label) {
    this.el.loadFill.style.width = `${Math.round(p * 100)}%`;
    if (label) this.el.loadLabel.textContent = `에셋 로딩 중… ${label} (${Math.round(p * 100)}%)`;
  }
  showReady() {
    this.el.loadingBox.classList.add('hidden');
    this.el.modeSelect.classList.remove('hidden');
    this.el.loadLabel.textContent = '준비 완료';
  }

  showMenu(v) { this.el.menu.classList.toggle('hidden', !v); }
  showHUD(v) { this.el.hud.classList.toggle('hidden', !v); }
  showPause(v) { this.el.pause.classList.toggle('hidden', !v); }
  showResult(v) { this.el.result.classList.toggle('hidden', !v); }

  setModeBadge(mode) {
    this.el.modeBadge.textContent = mode === 'time' ? '60초 타임어택' : '자유 파괴 모드';
    this.el.timer.classList.toggle('free', mode !== 'time');
  }
  setQualityLabel(q) { this.el.btnQuality.textContent = q === 'high' ? '고' : '중'; }
  setMuteLabel(m) { this.el.btnMute.textContent = m ? '🔇' : '🔊'; }
  setPerf(text) { this.el.perf.classList.remove('hidden'); this.el.perf.textContent = text; }

  setWeapon(i) {
    this.slots.forEach((s, k) => s.btn.classList.toggle('active', k === i));
  }

  hitMarker(broke, heavy = false) {
    const h = this.el.hitmarker;
    h.classList.remove('on');
    void h.offsetWidth;
    h.classList.add('on');
    h.style.filter = broke ? 'drop-shadow(0 0 6px rgba(255,140,30,.95))' : 'drop-shadow(0 0 4px rgba(0,0,0,.9))';
  }

  setCrosshairTarget(on) {
    this.el.crosshair.classList.toggle('target', !!on);
  }
  setCrosshairMode(weaponId) {
    this.el.crosshair.classList.toggle('hammer', weaponId === 'hammer');
  }

  popupAt(x, y, text, combo = false) {
    const box = this.el.popups;
    const now = performance.now();
    const W = window.innerWidth, H = window.innerHeight;
    // 화면 밖으로 잘리지 않도록 여백 확보
    let px = Math.min(W - 70, Math.max(70, x));
    let py = Math.min(H - 100, Math.max(80, y));
    // 겹침 방지: 최근 팝업과 62px 이내면 위/옆으로 스택 오프셋 (P2)
    this._popupList = this._popupList.filter((p) => now - p.t < 1000 && p.el.isConnected);
    for (let k = 0; k < 4; k++) {
      const clash = this._popupList.some((p) => Math.hypot(p.x - px, p.y - py) < 66);
      if (!clash) break;
      py -= 30; px += (k % 2 === 0 ? 30 : -58);
      px = Math.min(W - 70, Math.max(70, px));
    }
    while (box.childElementCount >= 12) {
      const first = box.firstElementChild;
      this._popupList = this._popupList.filter((p) => p.el !== first);
      box.removeChild(first);
    }
    const d = document.createElement('div');
    d.className = 'popup' + (combo ? ' combo' : '');
    d.textContent = text;
    d.style.left = `${px}px`;
    d.style.top = `${py}px`;
    box.appendChild(d);
    const rec = { el: d, x: px, y: py, t: now };
    this._popupList.push(rec);
    setTimeout(() => {
      d.remove();
      const i = this._popupList.indexOf(rec);
      if (i >= 0) this._popupList.splice(i, 1);
    }, 1000);
  }

  clearPopups() {
    if (this.el.popups) this.el.popups.innerHTML = '';
    this._popupList = [];
  }

  showJoystick(x, y) {
    this.el.joystick.style.left = `${x}px`;
    this.el.joystick.style.top = `${y}px`;
    this.el.joystickKnob.style.transform = 'translate(0px, 0px)';
    this.el.joystick.classList.remove('hidden');
  }
  moveJoystick(dx, dy) {
    this.el.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  hideJoystick() { this.el.joystick.classList.add('hidden'); }

  updateHUD(s) {
    const L = this._lastHud;
    if (L.score !== s.score) { this.el.score.textContent = s.score.toLocaleString('ko-KR'); L.score = s.score; }
    const comboOn = s.combo >= 2;
    if (L.combo !== s.combo) {
      this.el.combo.classList.toggle('on', comboOn);
      this.el.comboX.textContent = `×${s.comboMult}`;
      L.combo = s.combo;
    }
    this.el.comboFill.style.width = `${Math.max(0, Math.min(1, s.comboTimer / GAME.COMBO_WINDOW)) * 100}%`;

    const tTxt = s.mode === 'time' ? this._fmtTime(s.timeLeft) : '∞';
    if (L.timer !== tTxt) { this.el.timer.textContent = tTxt; L.timer = tTxt; }
    this.el.timer.classList.toggle('low', s.mode === 'time' && s.timeLeft <= 10.5);

    const pctTxt = `${Math.round(s.destroyPct)}%`;
    if (L.pct !== pctTxt) { this.el.destroyPct.textContent = pctTxt; L.pct = pctTxt; }
    this.el.destroyFill.style.width = `${Math.min(100, s.destroyPct)}%`;

    if (L.weapon !== s.weaponIndex) { this.setWeapon(s.weaponIndex); this.setCrosshairMode(WEAPONS[s.weaponIndex].id); L.weapon = s.weaponIndex; }
    // cooldown bars
    for (let i = 0; i < this.slots.length; i++) {
      const cd = s.cooldowns[i];
      const total = WEAPONS[i].cooldown;
      const k = total > 0 ? Math.min(1, cd / total) : 0;
      const slot = this.slots[i];
      const cooling = k > 0.01;
      if (slot._cooling !== cooling) { slot.btn.classList.toggle('cooling', cooling); slot._cooling = cooling; }
      if (cooling) slot.cd.style.transform = `scaleX(${k})`;
    }
  }

  _fmtTime(t) {
    t = Math.max(0, t);
    const s = Math.ceil(t);
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  showResultStats(stats) {
    this.el.resScore.textContent = stats.score.toLocaleString('ko-KR');
    this.el.resPct.textContent = `${Math.round(stats.pct)}%`;
    this.el.resCombo.textContent = `×${stats.maxCombo}`;
    this.showResult(true);
  }
}
