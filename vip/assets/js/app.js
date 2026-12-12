/* 캄므 VIP 폐쇄몰 — 공통 (게이트 · 테마 · 목록 · 히어로 · 초대 QR) */
(function () {
  'use strict';

  var MASTER = 'CAMME-VIP-2026';
  /* 사람별 초대 코드 — 한 사람에게 하나씩 나눠 주면 누가 들어왔는지 구분됩니다.
     codes.md 참고. 코드를 늘리려면 아래 목록과 codes.md를 함께 고칩니다. */
  var CODES = [MASTER];
  for (var i = 1; i <= 20; i++) CODES.push('VIP-' + ('000' + i).slice(-4));

  var STORE_KEY = 'npvip.access';
  var STORE_DAYS = 30;
  var THEME_KEY = 'npvip.theme';

  function norm(s) {
    return String(s || '').toUpperCase().replace(/\s+/g, '').replace(/_/g, '-');
  }

  function readAccess() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var v = JSON.parse(raw);
      if (!v || !v.code || !v.ts) return null;
      if (Date.now() - v.ts > STORE_DAYS * 864e5) { localStorage.removeItem(STORE_KEY); return null; }
      return v;
    } catch (e) { return null; }
  }

  function saveAccess(code) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ code: code, ts: Date.now() })); } catch (e) {}
  }

  function fmt(n) {
    return new Intl.NumberFormat('ko-KR').format(n);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function param(name) {
    return new URLSearchParams(location.search).get(name);
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2400);
  }

  /* 테마 ---------------------------------------------------------------- */
  function applyTheme(name) {
    var body = document.body;
    body.classList.toggle('theme-charcoal', name !== 'white');
    body.classList.toggle('theme-white', name === 'white');
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      var isWhite = name === 'white';
      btn.textContent = isWhite ? '어둡게 보기' : '밝게 보기';
      btn.setAttribute('aria-pressed', isWhite ? 'true' : 'false');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', name === 'white' ? '#ffffff' : '#11141a');
    try { localStorage.setItem(THEME_KEY, name); } catch (e) {}
  }

  function initTheme() {
    var saved = 'charcoal';
    try { saved = localStorage.getItem(THEME_KEY) || 'charcoal'; } catch (e) {}
    applyTheme(saved);
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.addEventListener('click', function () {
        applyTheme(document.body.classList.contains('theme-white') ? 'charcoal' : 'white');
      });
    }
  }

  /* 게이트 -------------------------------------------------------------- */
  function initGate() {
    var gate = document.getElementById('gate');
    if (!gate) return;

    var access = readAccess();
    var linkCode = norm(param('code'));

    function open(shouldFocus) {
      gate.hidden = true;
      document.body.classList.remove('gate-open');
      if (shouldFocus) document.getElementById('main').focus({ preventScroll: true });
    }

    if (access) { open(false); }
    else if (linkCode && CODES.indexOf(linkCode) !== -1) {
      saveAccess(linkCode);
      open(false);
    } else {
      gate.hidden = false;
      document.body.classList.add('gate-open');
      if (linkCode) {
        var err = document.getElementById('gate-error');
        err.textContent = '초대 링크가 만료되었거나 코드가 다릅니다. 새 링크를 받으시거나 아래에 코드를 입력해 주세요.';
        err.classList.add('is-on');
      }
    }

    var form = document.getElementById('gate-form');
    var input = document.getElementById('gate-code');
    var error = document.getElementById('gate-error');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = norm(input.value);
      error.classList.remove('is-on');
      input.removeAttribute('aria-invalid');
      if (!code) {
        error.textContent = '입장 코드를 입력해 주세요.';
        error.classList.add('is-on');
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      if (CODES.indexOf(code) === -1) {
        error.textContent = '코드가 맞지 않습니다. 받으신 문자를 다시 확인해 주세요.';
        error.classList.add('is-on');
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      saveAccess(code);
      open(true);
      toast('초대 코드로 입장했습니다.');
    });
  }

  /* 목록 ---------------------------------------------------------------- */
  function cardHTML(p) {
    var prices = p.options.map(function (o) { return o.price; });
    var min = Math.min.apply(null, prices);
    var alt = p.photos && p.photos[0] ? p.photos[0] : p.name;
    return '' +
      '<article class="card">' +
        '<a class="card__link" href="product.html?id=' + encodeURIComponent(p.id) + '">' +
          '<div class="card__media">' +
            '<img src="assets/img/' + p.id + '/card.webp" width="800" height="1000" loading="lazy" alt="' + esc(alt) + '">' +
          '</div>' +
          '<div class="card__body">' +
            '<h3 class="card__name">' + esc(p.name) + '</h3>' +
            '<p class="card__short">' + esc(p.short) + '</p>' +
            '<p class="card__price price">' + fmt(min) + '원' +
              (p.options.length > 1 ? '<span>부터</span>' : '') + '</p>' +
          '</div>' +
        '</a>' +
      '</article>';
  }

  function renderHalls() {
    var host = document.getElementById('halls');
    if (!host || !window.NP_CATALOG) return;
    var cat = window.NP_CATALOG;
    var html = '';
    cat.halls.forEach(function (hall) {
      var items = cat.products.filter(function (p) { return p.hall === hall.id; });
      html += '' +
        '<section class="hall" id="' + hall.id + '" aria-labelledby="' + hall.id + '-title">' +
          '<div class="wrap">' +
            '<div class="hall__head">' +
              '<h2 class="hall__title" id="' + hall.id + '-title">' +
                '<span class="em" aria-hidden="true">' + hall.emoji + '</span>' + esc(hall.title) +
              '</h2>' +
              '<p class="hall__lead">' + esc(hall.lead) + '</p>' +
            '</div>' +
            '<div class="grid grid--' + hall.cols + '">' + items.map(cardHTML).join('') + '</div>' +
          '</div>' +
        '</section>';
    });
    host.innerHTML = html;
  }

  /* 히어로 영상 ---------------------------------------------------------- */
  function setupHero() {
    var v = document.getElementById('hero-video');
    var poster = document.getElementById('hero-poster');
    if (!v || !poster) return;

    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var conn = navigator.connection || {};
    var slow = conn.saveData === true || /(^|-)2g|(^|-)3g/.test(conn.effectiveType || '');
    if (reduce || slow) return; /* 포스터만 */

    var wide = window.matchMedia('(min-width: 900px)');
    function pick() { return wide.matches ? 'assets/video/hero-pc.mp4' : 'assets/video/hero-mobile.mp4'; }
    function posterFor() { return wide.matches ? 'assets/video/hero-poster-pc.webp' : 'assets/video/hero-poster-mobile.webp'; }

    v.poster = posterFor();
    v.addEventListener('loadeddata', function () {
      v.classList.add('is-on');
      poster.classList.add('is-off');
      postWidth();
    });
    v.addEventListener('error', function () {
      v.classList.remove('is-on');
      poster.classList.remove('is-off');
    });
    v.src = pick();
    var playing = v.play();
    if (playing && playing.catch) playing.catch(function () { /* iOS 저전력 모드 → 포스터 유지 */ });

    function postWidth() {
      if (!wide.matches) { poster.setAttribute('width', '720'); poster.setAttribute('height', '900'); }
      else { poster.setAttribute('width', '1280'); poster.setAttribute('height', '720'); }
    }
    poster.src = posterFor();
    postWidth();
    if (wide.addEventListener) {
      var t = null;
      wide.addEventListener('change', function () {
        clearTimeout(t);
        t = setTimeout(function () {
          var ps = posterFor();
          if (poster.getAttribute('src') !== ps) poster.src = ps;
          postWidth();
          if (v.classList.contains('is-on')) {
            var next = pick();
            if (v.getAttribute('src') !== next) {
              v.src = next;
              var p2 = v.play();
              if (p2 && p2.catch) p2.catch(function () {});
            }
          }
        }, 200);
      });
    }
  }

  /* 초대 링크 QR -------------------------------------------------------- */
  function inviteURL() {
    if (location.protocol === 'file:') return '';
    return location.origin + location.pathname + '?code=' + encodeURIComponent(MASTER);
  }

  function drawQR(host, text, size) {
    if (typeof qrcode !== 'function') return false;
    if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']; /* 한글(계좌 예금주) 깨짐 방지 */
    }
    var qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    /* 표시 크기의 3배로 그려 화면(레티나)에서도 인쇄해도 깨지지 않게 한다 */
    var scale = Math.max(3, Math.floor((size * 3) / total));
    var px = total * scale;
    var canvas = document.createElement('canvas');
    canvas.width = px; canvas.height = px;
    canvas.setAttribute('aria-label', 'QR 코드');
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#11141a';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
    host.innerHTML = '';
    host.appendChild(canvas);
    return true;
  }

  function initInvite() {
    var url = inviteURL();
    var urlEl = document.getElementById('invite-url');
    var qrHost = document.getElementById('invite-qr');
    var copyBtn = document.getElementById('invite-copy');
    if (!urlEl) return;

    if (!url) {
      urlEl.textContent = '배포(업로드) 후 이 자리에 초대 링크가 표시되고 QR이 만들어집니다.';
      if (copyBtn) copyBtn.disabled = true;
      return;
    }
    urlEl.textContent = url;
    if (qrHost) drawQR(qrHost, url, 140);
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var ok = function () { toast('초대 링크를 복사했습니다.'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(ok, function () { window.prompt('아래 링크를 복사해 주세요.', url); });
        } else {
          window.prompt('아래 링크를 복사해 주세요.', url);
        }
      });
    }
  }

  /* 내보내기 ------------------------------------------------------------ */
  window.NP = {
    getProduct: function (id) {
      var cat = window.NP_CATALOG;
      if (!cat) return null;
      for (var i = 0; i < cat.products.length; i++) if (cat.products[i].id === id) return cat.products[i];
      return null;
    },
    hall: function (id) {
      var cat = window.NP_CATALOG;
      for (var i = 0; i < cat.halls.length; i++) if (cat.halls[i].id === id) return cat.halls[i];
      return null;
    },
    loggedIn: function () { return !!readAccess(); },
    /* 진열장 카드에 보이는 최저가와 같은 옵션의 번호 — 상세·주문서 첫 진입 기본값 */
    cheapestIndex: function (p) {
      var prices = p.options.map(function (o) { return o.price; });
      var i = prices.indexOf(Math.min.apply(null, prices));
      return i < 0 ? 0 : i;
    },
    fmt: fmt,
    esc: esc,
    param: param,
    toast: toast,
    drawQR: drawQR,
    common: function () { return (window.NP_CATALOG || {}).common || {}; }
  };

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initGate();
    renderHalls();
    setupHero();
    initInvite();
  });
})();
