/* 주문서 — 계좌이체 주문, 구글 시트(Apps Script) 기록 */
(function () {
  'use strict';

  var WEBHOOK = 'https://script.google.com/macros/s/AKfycbxQtxY7hAGAoT3Uzuu7Y9gJjOZd95kKRhHgwGY1XN5EguxswefAakPnADMd6ZgjmnF6/exec';
  var BANK = 'IBK기업은행 584-011519-01-014';
  var HOLDER = '예금주 이병갑 (노드포인트)';
  var CS = '01034489256';

  function onlyDigits(s) { return String(s || '').replace(/[^0-9]/g, ''); }

  function boot() {
    if (!NP.loggedIn()) { location.replace('index.html'); return; }

    var p = NP.getProduct(NP.param('id'));
    if (!p) { location.replace('index.html'); return; }

    /* 첫 진입은 진열장 카드와 같은 최저가 옵션으로 맞춘다. ?opt=N 이 있으면 그 옵션을 따른다. */
    var optParam = parseInt(NP.param('opt'), 10);
    var optIndex = isNaN(optParam)
      ? NP.cheapestIndex(p)
      : Math.max(0, Math.min(p.options.length - 1, optParam));
    var qty = Math.max(1, Math.min(10, parseInt(NP.param('qty'), 10) || 1));
    var opt = p.options[optIndex];
    var total = opt.price * qty;

    document.title = '주문서 · ' + p.name + ' — 노드포인트 초대 전용';
    document.getElementById('crumb').innerHTML =
      '<a href="product.html?id=' + encodeURIComponent(p.id) + '">← ' + NP.esc(p.name) + '</a>';

    /* ── 요약 ── */
    document.getElementById('summary-item').innerHTML =
      '<div class="summary-item">' +
        '<img src="assets/img/' + p.id + '/card.webp" width="72" height="90" alt="">' +
        '<div class="summary-item__text">' +
          '<p class="summary-item__name">' + NP.esc(p.name) + '</p>' +
          '<p class="summary-item__opt">' + NP.esc(opt.name) + ' · ' + qty + '개</p>' +
          '<p><a class="text-btn" href="product.html?id=' + encodeURIComponent(p.id) + '&opt=' + optIndex + '&qty=' + qty + '">옵션·수량 변경</a></p>' +
        '</div>' +
      '</div>';

    document.getElementById('summary-amounts').innerHTML =
      '<div><dt>상품 금액</dt><dd class="price">' + NP.fmt(opt.price) + '원 × ' + qty + '</dd></div>' +
      '<div><dt>배송비</dt><dd>무료 (가격에 포함)</dd></div>' +
      '<div><dt>제주·도서산간</dt><dd>배송하지 않습니다</dd></div>' +
      '<div class="is-total"><dt>합계</dt><dd class="price">' + NP.fmt(total) + '원</dd></div>';

    /* ── 계좌 복사 · 송금 QR ── */
    var qrHost = document.getElementById('qr-canvas');
    var qrWrap = document.getElementById('qr-holder');
    var qrBtn = document.getElementById('show-qr');
    var qrDrawn = false;
    NP.drawQR(qrHost, BANK + ' ' + '예금주 이병갑', 128);
    qrDrawn = true;

    qrBtn.addEventListener('click', function () {
      var on = qrWrap.classList.toggle('is-on');
      qrBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      qrBtn.textContent = on ? '송금 QR 접기' : '송금 QR 보기';
      if (on && !qrDrawn) { NP.drawQR(qrHost, BANK + ' 예금주 이병갑', 128); qrDrawn = true; }
    });

    document.getElementById('copy-account').addEventListener('click', function () {
      var text = 'IBK기업은행 584-011519-01-014';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { NP.toast('계좌번호를 복사했습니다.'); },
          function () { window.prompt('계좌번호를 복사해 주세요.', text); });
      } else {
        window.prompt('계좌번호를 복사해 주세요.', text);
      }
    });

    /* ── 보내는 분 = 받는 분 ── */
    var sameBox = document.getElementById('same-as-sender');
    var senderName = document.getElementById('sender-name');
    var senderPhone = document.getElementById('sender-phone');
    var recvName = document.getElementById('recv-name');
    var recvPhone = document.getElementById('recv-phone');

    function syncSame() {
      var same = sameBox.checked;
      recvName.readOnly = same;
      recvPhone.readOnly = same;
      if (same) {
        recvName.value = senderName.value.trim();
        recvPhone.value = senderPhone.value.trim();
        clearError('recv-name'); clearError('recv-phone');
      }
      [recvName, recvPhone].forEach(function (el) {
        el.style.background = same ? 'transparent' : '';
        el.setAttribute('aria-readonly', same ? 'true' : 'false');
      });
    }
    sameBox.addEventListener('change', syncSame);
    [senderName, senderPhone].forEach(function (el) {
      el.addEventListener('input', function () { if (sameBox.checked) syncSame(); });
    });
    syncSame();

    /* ── 오류 표시 ── */
    function setError(fieldId, msg) {
      var el = document.getElementById('err-' + fieldId);
      var input = document.getElementById(fieldId);
      if (el) { el.textContent = msg; el.classList.add('is-on'); }
      if (input) input.setAttribute('aria-invalid', 'true');
    }
    function clearError(fieldId) {
      var el = document.getElementById('err-' + fieldId);
      var input = document.getElementById(fieldId);
      if (el) { el.textContent = ''; el.classList.remove('is-on'); }
      if (input) input.removeAttribute('aria-invalid');
    }
    ['sender-name', 'sender-phone', 'recv-name', 'recv-phone', 'postcode', 'address1'].forEach(function (id) {
      var el = document.getElementById(id);
      el.addEventListener('input', function () { clearError(id); });
    });

    /* ── 전송 ── */
    var form = document.getElementById('order-form');
    var submitBtn = document.getElementById('submit-btn');
    var errSubmit = document.getElementById('err-submit');
    var sending = false;
    var lastKey = '';
    var lastAt = 0;

    function orderNo() {
      var d = new Date();
      function p2(n) { return ('0' + n).slice(-2); }
      return 'VIP-' + String(d.getFullYear()).slice(2) + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' +
        p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      errSubmit.classList.remove('is-on');
      errSubmit.textContent = '';

      var firstBad = null;
      function bad(id, msg) { setError(id, msg); if (!firstBad) firstBad = id; }

      var sName = senderName.value.trim();
      var sPhone = onlyDigits(senderPhone.value);
      var depositor = document.getElementById('depositor').value.trim();
      var rName = recvName.value.trim();
      var rPhone = onlyDigits(recvPhone.value);
      var postcode = onlyDigits(document.getElementById('postcode').value);
      var addr1 = document.getElementById('address1').value.trim();
      var addr2 = document.getElementById('address2').value.trim();
      var memo = document.getElementById('memo').value.trim();
      var agreeP = document.getElementById('agree-privacy').checked;
      var agreeR = document.getElementById('agree-refund').checked;

      if (!sName) bad('sender-name', '보내는 분 성함을 입력해 주세요.');
      if (sPhone.length < 9 || sPhone.length > 11) bad('sender-phone', '휴대폰 번호를 숫자만 입력해 주세요. (예: 01012345678)');
      if (!rName) bad('recv-name', '받으시는 분 성함을 입력해 주세요.');
      if (rPhone.length < 9 || rPhone.length > 11) bad('recv-phone', '받으실 분 휴대폰 번호를 숫자만 입력해 주세요.');
      if (postcode.length !== 5) bad('postcode', '우편번호 5자리를 입력해 주세요.');
      else if (postcode.indexOf('63') === 0) bad('postcode', '제주 지역은 배송하지 않습니다. 다른 주소로 받으실 수 있는지 문자(010-3448-9256)로 문의해 주세요.');
      if (!addr1) bad('address1', '주소를 입력해 주세요. 우편번호와 함께 적어 주시면 정확합니다.');

      if (!agreeP || !agreeR) {
        document.getElementById('err-consent').textContent =
          (!agreeP ? '개인정보 수집·이용 동의' : '') + (!agreeP && !agreeR ? '와 ' : '') +
          (!agreeR ? '청약철회 안내 확인' : '') + '에 체크해 주세요.';
        document.getElementById('err-consent').classList.add('is-on');
        if (!firstBad) firstBad = 'agree-privacy';
      } else {
        document.getElementById('err-consent').classList.remove('is-on');
      }

      if (firstBad) {
        var focusEl = document.getElementById(firstBad);
        if (focusEl) focusEl.focus();
        return;
      }

      var payload = {
        channel: '캄므VIP폐쇄몰',
        product: p.name,
        option: opt.name,
        qty: String(qty),
        total: String(total),
        name: rName,
        phone: rPhone,
        address: '[' + postcode + '] ' + addr1 + (addr2 ? ' ' + addr2 : ''),
        memo: '보내는 분 ' + sName + ' (' + sPhone + ')' +
              (depositor ? ' / 입금자명 ' + depositor : '') +
              (memo ? ' / 배송메모 ' + memo : '') +
              ' / 선물 ' + (sameBox.checked ? 'N' : 'Y'),
        page: location.href,
        senderName: sName,
        senderPhone: sPhone,
        depositor: depositor,
        receiverName: rName,
        receiverPhone: rPhone,
        postcode: postcode,
        address1: addr1,
        address2: addr2,
        deliveryMemo: memo,
        productCode: opt.code
      };

      var key = JSON.stringify(payload);
      if (key === lastKey && Date.now() - lastAt < 180000) {
        errSubmit.textContent = '같은 내용이 이미 접수되었습니다. 3분 뒤에 다시 시도해 주세요.';
        errSubmit.classList.add('is-on');
        return;
      }

      sending = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '보내는 중…';

      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        sending = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '주문 접수하기';
        if (ok) {
          lastKey = key; lastAt = Date.now();
          showDone(payload);
        } else {
          errSubmit.innerHTML = '전송이 되지 않았습니다. 잠시 뒤 다시 시도하시거나, ' +
            '<a href="' + smsHref(payload) + '" style="text-decoration:underline">문자로 주문 내용 보내기</a>' +
            '를 눌러 문자(010-3448-9256)로 알려주세요.';
          errSubmit.classList.add('is-on');
          errSubmit.focus();
        }
      }

      try {
        fetch(WEBHOOK, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        }).then(function () { finish(true); }, function () { finish(false); });
      } catch (err) {
        finish(false);
      }
      setTimeout(function () { finish(false); }, 12000);
    });

    function smsHref(pl) {
      var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      var delim = isIOS ? '&' : '?';
      var text = '[노드포인트 VIP 주문]\n' +
        '· 상품: ' + p.name + '\n' +
        '· 옵션: ' + opt.name + ' × ' + qty + '\n' +
        '· 금액: ' + NP.fmt(total) + '원\n' +
        '· 보내는 분: ' + pl.senderName + ' (' + pl.senderPhone + ')\n' +
        '· 받는 분: ' + pl.receiverName + ' (' + pl.receiverPhone + ')\n' +
        '· 주소: ' + pl.address + '\n' +
        (pl.deliveryMemo ? '· 배송메모: ' + pl.deliveryMemo + '\n' : '') +
        '· 입금계좌: 기업은행 584-011519-01-014 이병갑';
      return 'sms:' + CS + delim + 'body=' + encodeURIComponent(text);
    }

    function showDone(pl) {
      document.getElementById('order-form').hidden = true;
      document.querySelector('.o-summary').hidden = true;
      var no = orderNo();
      var done = document.getElementById('done');
      done.innerHTML =
        '<h2>주문을 보냈습니다</h2>' +
        '<p class="order-no">주문번호 ' + no + '</p>' +
        '<p>아래 계좌로 <strong>' + NP.fmt(total) + '원</strong>을 입금해 주세요. 평일 오전 9시까지 입금이 확인되면 그날 발주합니다.</p>' +
        '<div class="bank">' +
          '<h3>입금 계좌</h3>' +
          '<p class="bank__num">' + BANK + '</p>' +
          '<p class="bank__holder">' + HOLDER + '</p>' +
          '<div class="bank__actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" id="done-copy">계좌번호 복사</button>' +
            '<a class="btn btn-secondary btn-sm" href="' + smsHref(pl) + '">문자로 주문 내용 보관</a>' +
          '</div>' +
          '<div class="qr-holder is-on" id="done-qr"><div id="done-qr-canvas"></div>' +
            '<p>휴대폰 카메라로 찍으면 계좌번호가 보입니다.</p></div>' +
        '</div>' +
        '<p style="font-size:13px;color:var(--text-muted)">입금자명이 보내는 분과 다르면 문자(010-3448-9256)로 알려주세요. 제주·도서산간은 배송하지 않습니다.</p>' +
        '<div class="done__actions">' +
          '<a class="btn btn-primary" href="index.html">진열장으로</a>' +
        '</div>';
      done.hidden = false;
      NP.drawQR(document.getElementById('done-qr-canvas'), BANK + ' 예금주 이병갑', 128);
      document.getElementById('done-copy').addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(BANK).then(function () { NP.toast('계좌번호를 복사했습니다.'); });
        } else {
          window.prompt('계좌번호를 복사해 주세요.', BANK);
        }
      });
      done.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      NP.toast('주문을 보냈습니다.');
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
