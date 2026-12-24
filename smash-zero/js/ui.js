// ============================================================
// SMASH ZERO v2 — HUD, stage select menu, pause/stage switch, results
// ============================================================
import { WEAPONS, GAME } from './config.js';
import { STAGE_LIST } from './stages.js';
import { weaponIconSvg } from './icons.js';

export class UI {
  constructor(ctx) {
    this.ctx = ctx;
    this.$ = (id) => document.getElementById(id);
    this.el = {
      hud: this.$('hud'), score: this.$('score'), combo: this.$('combo'), comboX: this.$('combo-x'),
      comboFill: this.$('combo-fill'), timer: this.$('timer'), destroyPct: this.$('destroy-pct'), destroyFill: this.$('destroy-fill'),
      lightsLeft: this.$('lights-left'),
      crosshair: this.$('crosshair'), hitmarker: this.$('hitmarker'), popups: this.$('popups'), weaponSlots: this.$('weapon-slots'),
      menu: this.$('menu'), loadingBox: this.$('loading-box'), loadFill: this.$('load-fill'), loadLabel: this.$('load-label'),
      stageSelect: this.$('stage-select'), stageCards: this.$('stage-cards'), stageHint: this.$('stage-hint'),
      btnStartFree: this.$('btn-start-free'), btnStartTime: this.$('btn-start-time'),
      controlsHint: this.$('controls-hint'), pause: this.$('pause'), result: this.$('result'),
      resScore: this.$('res-score'), resPct: this.$('res-pct'), resCombo: this.$('res-combo'), resLights: this.$('res-lights'),
      btnRetry: this.$('btn-retry'), btnFree: this.$('btn-free'), btnResultMenu: this.$('btn-result-menu'),
      btnMute: this.$('btn-mute'), btnQuality: this.$('btn-quality'), btnReset: this.$('btn-reset'), btnPause: this.$('btn-pause'),
      btnFire: this.$('btn-fire'), btnJump: this.$('btn-jump'), joystick: this.$('joystick'), joystickKnob: this.$('joystick-knob'),
      stageChip: this.$('stage-chip'), stageChipIcon: this.$('stage-chip-icon'), stageChipName: this.$('stage-chip-name'),
      stageChipBadge: this.$('stage-chip-badge'), modeBadge: this.$('mode-badge'),
      pauseLights: this.$('pause-lights'), pausePct: this.$('pause-pct'),
      btnResume: this.$('btn-resume'), btnPauseReset: this.$('btn-pause-reset'), btnPauseMenu: this.$('btn-pause-menu'),
      pauseStageList: this.$('pause-stage-list'),
      perf: this.$('perf'),
      impactVignette: this.$('impact-vignette'),
    };
    this.slots = [];
    this._popupList = [];
    this.isTouch = ctx.input ? ctx.input.isTouch : false;
    this._lastHud = {};
    this.selectedStage = STAGE_LIST[0].id;
    this._buildSlots();
    this._buildMenuWeapons();
    this._buildStageCards();
    this._buildSwitchRow();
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
      b.setAttribute('aria-label', `${w.name} 무기`);
      // v2.1: 이모지 대신 무기별 전용 커스텀 SVG 아이콘 (오함마·샷건·SMG·RPG·수류탄 5종 구분)
      b.innerHTML = `<span class="key">${i + 1}</span><span class="ico">${weaponIconSvg(w.id)}</span><span class="nm">${w.name}</span><div class="cd"><i></i></div>`;
      const onDown = (e) => { e.preventDefault(); e.stopPropagation(); this.ctx.selectWeapon(i); };
      b.addEventListener('pointerdown', onDown);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      box.appendChild(b);
      this.slots.push({ btn: b, cd: b.querySelector('.cd > i') });
    });
  }

  _buildMenuWeapons() {
    // v2.1: 메뉴에서도 무기 5종 전용 아이콘을 보여 준다
    const box = this.$('menu-weapons');
    if (!box) return;
    box.innerHTML = WEAPONS.map((w) => `<span class="mw"><i>${weaponIconSvg(w.id)}</i>${w.name}</span>`).join('');
  }

  _buildStageCards() {
    const box = this.el.stageCards;
    box.innerHTML = '';
    for (const s of STAGE_LIST) {
      const b = document.createElement('button');
      b.className = 'stage-card' + (s.id === this.selectedStage ? ' selected' : '');
      b.type = 'button';
      b.dataset.stage = s.id;
      b.setAttribute('role', 'option');
      b.innerHTML = `
        <div class="sc-top"><span class="sc-icon">${s.icon}</span><span class="sc-badge ${s.indoor ? '' : 'outdoor'}">${s.indoor ? '실내' : '야외'}</span></div>
        <div class="sc-name">${s.name}</div>
        <div class="sc-desc">${s.desc}</div>
        <div class="sc-progress"><i data-p="${s.id}"></i></div>
        <div class="sc-stats"><span class="sc-pct" data-pct="${s.id}">파괴 0%</span><span class="sc-lights" data-lights="${s.id}">💡 –</span></div>`;
      b.addEventListener('click', () => {
        this.selectStage(s.id);
        if (this.ctx.previewStage) this.ctx.previewStage(s.id);
      });
      box.appendChild(b);
    }
    this.el.stageCards.querySelectorAll('.stage-card').forEach((c) => c.addEventListener('contextmenu', (e) => e.preventDefault()));
    this.updateStageCards();
  }

  _buildSwitchRow() {
    const box = this.el.pauseStageList;
    box.innerHTML = '';
    for (const s of STAGE_LIST) {
      const b = document.createElement('button');
      b.className = 'switch-btn';
      b.type = 'button';
      b.dataset.stage = s.id;
      // v2.1: '야외 건설·부두 야드'가 '야외 / 야외'로 중복되던 버튼 라벨을 짧은 스테이지 이름으로 교체
      b.innerHTML = `<span class="sw-ico">${s.icon}</span><span class="sw-nm">${s.short || s.name.split(' ')[0]}</span><span class="sw-lb">${s.indoor ? '실내' : '야외'}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.ctx.switchStage) this.ctx.switchStage(s.id);
      });
      box.appendChild(b);
    }
  }

  _bind() {
    const ctx = this.ctx;
    this.el.btnMute.addEventListener('click', (e) => { e.stopPropagation(); ctx.toggleMute(); });
    this.el.btnQuality.addEventListener('click', (e) => { e.stopPropagation(); ctx.toggleQuality(); });
    this.el.btnReset.addEventListener('click', (e) => { e.stopPropagation(); ctx.resetRoom(); });
    if (this.el.btnPause) this.el.btnPause.addEventListener('click', (e) => { e.stopPropagation(); if (ctx.pause) ctx.pause(); });
    this.el.stageChip.addEventListener('click', (e) => { e.stopPropagation(); if (ctx.pause) ctx.pause(); });
    this.el.btnStartFree.addEventListener('click', (e) => { e.stopPropagation(); ctx.startGame('free'); });
    this.el.btnStartTime.addEventListener('click', (e) => { e.stopPropagation(); ctx.startGame('time'); });
    this.el.btnRetry.addEventListener('click', () => { ctx.startGame('time'); });
    this.el.btnFree.addEventListener('click', () => { ctx.startGame('free'); });
    if (this.el.btnResultMenu) this.el.btnResultMenu.addEventListener('click', () => { ctx.goMenu(); });

    // pause overlay: card buttons stop propagation, background click resumes
    this.el.pause.addEventListener('click', (e) => { e.stopPropagation(); ctx.resumeFromPause(); });
    const card = this.el.pause.querySelector('.pause-card');
    if (card) card.addEventListener('click', (e) => e.stopPropagation());
    this.el.btnResume.addEventListener('click', (e) => { e.stopPropagation(); ctx.resumeFromPause(); });
    this.el.btnPauseReset.addEventListener('click', (e) => { e.stopPropagation(); ctx.resetRoom(); ctx.resumeFromPause(); });
    this.el.btnPauseMenu.addEventListener('click', (e) => { e.stopPropagation(); ctx.goMenu(); });

    // touch fire / jump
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
      ? '<b>모바일</b> 왼쪽 아래 드래그 = 이동 · 그 밖의 화면 드래그 = 시점 · <b>발사</b>/<b>점프</b> · 하단 무기 슬롯 · 상단 <b>스테이지 칩</b> 또는 일시정지 버튼 = 일시정지·스테이지 전환 · <b>고화질/중화질</b> · 리셋은 일시정지 메뉴에'
      : '<span class="k">WASD</span> 이동 · <span class="k">Space</span> 점프 · <span class="k">마우스</span> 조준 · <span class="k">좌클릭</span> 발사 · <span class="k">1~5</span> 무기 · <span class="k">R</span> 리셋 · <span class="k">M</span> 음소거 · <span class="k">Esc</span> 일시정지 · <b>스테이지 전환</b>은 일시정지 메뉴에서';
    const ph = this.$('pause-hint');
    if (ph) ph.textContent = isTouch
      ? '왼쪽 아래 드래그 = 이동 · 그 밖의 화면 드래그 = 시점 · 발사/점프 버튼 · 하단 무기 슬롯'
      : 'WASD 이동 · Space 점프 · 1~5 무기 · R 리셋 · M 음소거 · Esc 일시정지';
  }

  selectStage(id) {
    this.selectedStage = id;
    this.el.stageCards.querySelectorAll('.stage-card').forEach((c) => c.classList.toggle('selected', c.dataset.stage === id));
    const meta = STAGE_LIST.find((s) => s.id === id);
    if (meta) this.el.stageHint.textContent = `${meta.icon} ${meta.name} — ${meta.hint}`;
  }

  updateStageCards(progress) {
    const pg = progress || (this.ctx.stageProgress || {});
    for (const s of STAGE_LIST) {
      const p = pg[s.id] || { destroyPct: 0, lightsDestroyed: 0, lightsTotal: s.lights };
      const lt = p.lightsTotal ?? s.lights;
      const pctEl = this.el.stageCards.querySelector(`[data-pct="${s.id}"]`);
      const ltEl = this.el.stageCards.querySelector(`[data-lights="${s.id}"]`);
      const barEl = this.el.stageCards.querySelector(`[data-p="${s.id}"]`);
      if (pctEl) pctEl.textContent = `파괴 ${Math.round(p.destroyPct || 0)}%`;
      if (barEl) barEl.style.width = `${Math.min(100, Math.round(p.destroyPct || 0))}%`;
      if (ltEl) ltEl.textContent = `💡 ${p.lightsDestroyed || 0}/${lt}`;
    }
  }

  setLoadProgress(p, label) {
    this.el.loadFill.style.width = `${Math.round(p * 100)}%`;
    if (label) this.el.loadLabel.textContent = `에셋 로딩 중… ${label} (${Math.round(p * 100)}%)`;
  }
  showReady(keepLoading = false) {
    // v2.1(S-2): 에셋이 준비되면 바로 메뉴를 띄우고, 파편 템플릿은 뒤에서 마저 준비한다.
    if (!keepLoading) this.el.loadingBox.classList.add('hidden');
    this.el.stageSelect.classList.remove('hidden');
    this.el.loadLabel.textContent = keepLoading ? '파편 템플릿 준비 중…' : '준비 완료';
    this.selectStage(this.selectedStage);
    this.updateStageCards();
  }
  hideLoadingBox() { this.el.loadingBox.classList.add('hidden'); this.el.loadLabel.textContent = '준비 완료'; }

  showMenu(v) { this.el.menu.classList.toggle('hidden', !v); if (v) this.updateStageCards(); }
  showHUD(v) { this.el.hud.classList.toggle('hidden', !v); }
  showPause(v) {
    this.el.pause.classList.toggle('hidden', !v);
    if (v) {
      this.updatePauseInfo();
    }
  }
  showResult(v) { this.el.result.classList.toggle('hidden', !v); }

  setStageInfo(meta) {
    this.el.stageChipIcon.textContent = meta.icon;
    this.el.stageChipName.textContent = meta.name;
    this.el.stageChipBadge.textContent = meta.indoor ? '실내' : '야외';
    this.el.stageChipBadge.classList.toggle('outdoor', !meta.indoor);
    document.title = `부수기 본능 3D — ${meta.name} · 1인칭 3D 파괴 게임`;
    this.el.pauseStageList.querySelectorAll('.switch-btn').forEach((b) => b.classList.toggle('current', b.dataset.stage === meta.id));
  }

  setModeBadge(mode) {
    this.el.modeBadge.textContent = mode === 'time' ? '60초 타임어택' : '자유 파괴';
    this.el.timer.classList.toggle('free', mode !== 'time');
  }
  setAudioNotice(v) {
    const el = this.$('audio-notice');
    if (el) el.classList.toggle('hidden', !v);
  }
  setQualityLabel(q) {
    // v2.1(U-5): '고/중' 한 글자의 의미 불명확 → 명시 라벨
    this.el.btnQuality.textContent = q === 'high' ? '고화질' : '중화질';
    this.el.btnQuality.classList.add('q-txt');
    this.el.btnQuality.title = q === 'high' ? '화질: 고화질 (누르면 중화질로)' : '화질: 중화질 (누르면 고화질로)';
  }
  setMuteLabel(m) { this.el.btnMute.textContent = m ? '🔇' : '🔊'; }
  setPerf(text) { this.el.perf.classList.remove('hidden'); this.el.perf.textContent = text; }

  updatePauseInfo() {
    const ctx = this.ctx;
    const st = ctx.getLiveStats ? ctx.getLiveStats() : null;
    if (st) {
      this.el.pauseLights.textContent = `${st.lightsTotal - st.lightsDestroyed} / ${st.lightsTotal}`;
      this.el.pausePct.textContent = `${Math.round(st.destroyPct || 0)}%`;
    }
  }

  setWeapon(i) {
    this.slots.forEach((s, k) => s.btn.classList.toggle('active', k === i));
  }

  hitMarker(broke, heavy = false, kill = false) {
    // v2.1: heavy(오함마·파괴) 인자 반영 — 일반/파괴/강타 3단계로 크기·색 구분
    // v2.2: kill(킬/파쇄/폭발) — 더 큰 금색+붉은 글로우 X
    const h = this.el.hitmarker;
    h.classList.remove('on', 'broke', 'heavy', 'kill');
    void h.offsetWidth;
    h.classList.add('on');
    if (kill) { h.classList.add('kill'); return; }
    if (broke) h.classList.add('broke');
    if (heavy) h.classList.add('heavy');
  }

  // v2.2: 킬/파쇄/폭발 히트마커 (짧은 시간 내 중복 호출은 쓰로톨 — 연쇄 폭발에도 깔끔하게 한 번)
  killMarker() {
    const now = performance.now();
    if (now - (this._lastKill || 0) < 70) return;
    this._lastKill = now;
    this.hitMarker(true, false, true);
  }

  // v2.2: 폭발 충격 — 화면 가장자리 따뜻한 비네트 플래시
  impactFlash(strong = false) {
    const v = this.el.impactVignette;
    if (!v) return;
    v.classList.remove('flash', 'strong');
    void v.offsetWidth;
    if (strong) v.classList.add('strong');
    v.classList.add('flash');
  }

  // v2.2: 조이스틱 원점 보정 — 무기 독(활성 슬롯이 3px 떠오른 것 포함)·상단 HUD·화면 가장자리에서 14px 이상 띄운다
  clampJoystick(x, y) {
    const R = 58, M = 14;
    const w = window.innerWidth, h = window.innerHeight;
    const dock = this.el.weaponSlots ? this.el.weaponSlots.getBoundingClientRect() : null;
    let dockTop = dock && dock.height > 0 ? dock.top : h;
    if (dock && dock.height > 0) {
      // 활성 슬롯은 translateY(-3px)로 더 높이 올라가므로 가장 위에 있는 슬롯 기준으로 여유 계산
      this.el.weaponSlots.querySelectorAll('.w-slot').forEach((s) => {
        const r = s.getBoundingClientRect();
        if (r.height > 0 && r.top < dockTop) dockTop = r.top;
      });
    }
    const chip = this.el.stageChip ? this.el.stageChip.getBoundingClientRect() : null;
    const top = this.$('hud-top') ? this.$('hud-top').getBoundingClientRect() : null;
    const topEdge = Math.max(chip ? chip.bottom : 0, top ? top.bottom : 0);
    const minY = topEdge + M + R;
    const maxY = Math.max(minY, dockTop - M - R);
    const minX = R + 8;
    const maxX = Math.max(minX, Math.min(w * 0.45, w - R - 8));
    return {
      x: Math.min(Math.max(x, minX), maxX),
      y: Math.min(Math.max(y, minY), maxY),
    };
  }

  setCrosshairTarget(on) { this.el.crosshair.classList.toggle('target', !!on); }
  setCrosshairMode(weaponId) { this.el.crosshair.classList.toggle('hammer', weaponId === 'hammer'); }

  popupAt(x, y, text, combo = false, cls = '') {
    const box = this.el.popups;
    const now = performance.now();
    const W = window.innerWidth, H = window.innerHeight;
    let px = Math.min(W - 70, Math.max(70, x));
    let py = Math.min(H - 100, Math.max(80, y));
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
    d.className = 'popup' + (combo ? ' combo' : '') + (cls ? ' ' + cls : '');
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
  moveJoystick(dx, dy) { this.el.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`; }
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

    // 조명 남은 수 카운터
    if (L.lightsLeft !== s.lightsLeft || L.lightsTotal !== s.lightsTotal) {
      const decreased = L.lightsLeft !== undefined && s.lightsLeft < L.lightsLeft;
      this.el.lightsLeft.textContent = `${s.lightsLeft}/${s.lightsTotal}`;
      this.el.lightsLeft.classList.toggle('zero', s.lightsLeft === 0);
      if (decreased) {
        this.el.lightsLeft.classList.remove('flash');
        void this.el.lightsLeft.offsetWidth;
        this.el.lightsLeft.classList.add('flash');
      }
      L.lightsLeft = s.lightsLeft; L.lightsTotal = s.lightsTotal;
    }

    if (L.weapon !== s.weaponIndex) { this.setWeapon(s.weaponIndex); this.setCrosshairMode(WEAPONS[s.weaponIndex].id); L.weapon = s.weaponIndex; }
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
    if (this.el.resLights) this.el.resLights.textContent = `${stats.lightsDestroyed}/${stats.lightsTotal}`;
    this.showResult(true);
  }
}
