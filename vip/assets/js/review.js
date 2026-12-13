/* 구매후기 — 목록·작성. 저장은 구글 Apps Script(구매후기 탭)로 보낸다.
 * NP.reviews.enabled 가 false 인 동안에는 서버에 아무것도 보내지 않고,
 * 작성 내용을 문자(010-3448-9256)로 넘기는 길만 안내한다.
 * (웹앱에 doGet/doPost action=review 를 추가해 재배포하면 enabled 를 true 로 바꾼다)
 */
(function () {
  'use strict';

  function boot() {
    if (!window.NP) return;
    if (!NP.loggedIn()) { location.replace('index.html'); return; }

    var p = NP.getProduct(NP.param('id'));
    var title = document.getElementById('review-title');
    var sub = document.getElementById('review-sub');
    var crumb = document.getElementById('crumb');
    var listEl = document.getElementById('review-list');
    var sumEl = document.getElementById('review-sum');
    var form = document.getElementById('review-form');

    if (p) {
      document.title = p.name + ' 구매후기 — 노드포인트 초대 전용';
      title.textContent = '구매후기';
      sub.textContent = p.name + '을(를) 받으신 분의 후기입니다.';
      crumb.innerHTML = '<a href="product.html?id=' + encodeURIComponent(p.id) + '">← ' + NP.esc(p.name) + '</a> · ' +
        '<a href="index.html">진열장</a>';
    } else {
      var pick = document.createElement('div');
      pick.className = 'field';
      pick.innerHTML = '<label class="field__label" for="review-product">상품 고르기</label>' +
        '<select class="input" id="review-product"><option value="">상품을 고르세요</option>' +
        window.NP_CATALOG.products.map(function (x) {
          return '<option value="' + x.id + '">' + NP.esc(x.name) + '</option>';
        }).join('') + '</select>';
      form.parentNode.insertBefore(pick, form);
      pick.addEventListener('change', function (e) {
        if (e.target.value) location.href = 'review.html?id=' + encodeURIComponent(e.target.value);
      });
    }

    /* ── 목록 ─────────────────────────────────────────────── */
    function renderNone() {
      listEl.setAttribute('aria-busy', 'false');
      listEl.innerHTML = '<p class="review-empty">아직 등록된 후기가 없습니다. 받으신 뒤 첫 후기를 남겨 주세요.<br>' +
        '후기는 문자(<a class="inline-link" href="sms:01034489256">010-3448-9256</a>)로 보내셔도 됩니다. 확인·승인 후 게시해 드립니다.</p>';
      sumEl.textContent = '';
    }

    function renderReviews(items) {
      listEl.setAttribute('aria-busy', 'false');
      if (!items || !items.length) {
        listEl.innerHTML = '<p class="review-empty">아직 등록된 후기가 없습니다. 받으신 뒤 첫 후기를 남겨 주세요.</p>';
        sumEl.textContent = '후기 0건';
        return;
      }
      var avg = items.reduce(function (n, r) { return n + (Number(r.rating) || 0); }, 0) / items.length;
      sumEl.textContent = '평균 ' + avg.toFixed(1) + '점 · 후기 ' + items.length + '건';
      listEl.innerHTML = items.map(function (r) {
        return '<article class="review-item">' +
            '<div class="review-item__head">' +
              '<span class="stars-view" aria-label="별점 ' + Number(r.rating) + '점">' + NP.reviews.stars(r.rating) + '</span>' +
              '<span class="review-item__who">' + NP.esc(NP.reviews.maskName(r.name)) + '</span>' +
              '<time class="review-item__date">' + NP.esc(String(r.date || '').slice(0, 10)) + '</time>' +
            '</div>' +
            '<p class="review-item__text">' + NP.esc(r.text || '') + '</p>' +
            (r.paid ? '<p class="review-item__paid">할인 혜택을 받고 작성한 후기입니다.</p>' : '') +
          '</article>';
      }).join('');
    }

    if (!p) {
      listEl.setAttribute('aria-busy', 'false');
      listEl.innerHTML = '<p class="review-empty">상품을 고르시면 그 상품의 후기가 표시됩니다.</p>';
    } else if (!NP.reviews.enabled) {
      renderNone();
    } else {
      NP.reviews.load(p.id).then(renderReviews, renderNone);
    }

    /* ── 작성 ─────────────────────────────────────────────── */
    var submitBtn = document.getElementById('review-submit');
    var errSubmit = document.getElementById('err-review-submit');

    function setError(id, msg) {
      var el = document.getElementById('err-' + id);
      var input = document.getElementById(id);
      if (el) { el.textContent = msg; el.classList.add('is-on'); }
      if (input) input.setAttribute('aria-invalid', 'true');
    }
    function clearError(id) {
      var el = document.getElementById('err-' + id);
      var input = document.getElementById(id);
      if (el) { el.textContent = ''; el.classList.remove('is-on'); }
      if (input) input.removeAttribute('aria-invalid');
    }
    ['review-text', 'review-name', 'review-order', 'review-phone'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', function () { clearError(id); });
    });
    form.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'rating') clearError('rating');
      if (e.target && e.target.id === 'agree-review') {
        var ce = document.getElementById('err-review-consent');
        ce.textContent = '';
        ce.classList.remove('is-on');
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      errSubmit.classList.remove('is-on');
      errSubmit.textContent = '';

      var ratingEl = form.querySelector('input[name="rating"]:checked');
      var text = document.getElementById('review-text').value.trim();
      var name = document.getElementById('review-name').value.trim();
      var orderNo = document.getElementById('review-order').value.trim();
      var phone4 = document.getElementById('review-phone').value.replace(/[^0-9]/g, '');
      var agree = document.getElementById('agree-review').checked;
      var firstBad = null;
      function bad(id, msg) { setError(id, msg); if (!firstBad) firstBad = id; }

      if (!p) { errSubmit.textContent = '상품을 먼저 골라 주세요.'; errSubmit.classList.add('is-on'); return; }
      if (!ratingEl) bad('rating', '별점을 선택해 주세요.');
      if (text.length < 10) bad('review-text', '후기를 10자 이상 적어 주세요.');
      if (!name) bad('review-name', '성함을 적어 주세요.');
      if (!orderNo) bad('review-order', '주문번호를 적어 주세요. 주문 완료 화면에 있습니다.');
      if (phone4.length !== 4) bad('review-phone', '휴대폰 뒤 4자리를 적어 주세요.');
      if (!agree) {
        document.getElementById('err-review-consent').textContent = '개인정보 수집·이용에 동의해 주세요.';
        document.getElementById('err-review-consent').classList.add('is-on');
        if (!firstBad) firstBad = 'agree-review';
      } else {
        document.getElementById('err-review-consent').classList.remove('is-on');
      }
      if (firstBad) {
        var f = document.getElementById(firstBad);
        if (f) f.focus();
        return;
      }

      var payload = {
        action: 'review',
        productCode: p.id,
        product: p.name,
        orderNo: orderNo,
        name: name,
        phone4: phone4,
        rating: Number(ratingEl.value),
        text: text,
        paid: false
      };

      if (!NP.reviews.enabled) {
        /* 서버가 연결되기 전: 저장하지 않고 문자로 넘긴다(가짜 저장 없음) */
        var body = '[노드포인트 후기]\n· 상품: ' + p.name + '\n· 주문번호: ' + orderNo + '\n· 성함: ' + name +
          '\n· 별점: ' + payload.rating + '점\n· 후기: ' + text;
        errSubmit.innerHTML = '지금은 후기를 바로 저장할 수 없습니다. 아래 <strong>문자로 후기 보내기</strong>를 누르시면 ' +
          '확인·승인 후 게시해 드립니다. 보내실 곳: 010-3448-9256<br>' +
          '<a class="text-btn" href="sms:01034489256' + (/(iPad|iPhone|iPod)/.test(navigator.userAgent) ? '&' : '?') +
          'body=' + encodeURIComponent(body) + '">문자로 후기 보내기</a>';
        errSubmit.classList.add('is-on');
        errSubmit.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = '보내는 중…';
      function done(ok) {
        submitBtn.disabled = false;
        submitBtn.textContent = '후기 남기기';
        if (ok) {
          NP.toast('후기를 보냈습니다. 확인·승인 후 게시됩니다.');
          form.reset();
          if (p) NP.reviews.load(p.id).then(renderReviews, function () {});
        } else {
          errSubmit.textContent = '전송이 되지 않았습니다. 잠시 뒤 다시 시도하시거나 문자(010-3448-9256)로 보내 주세요.';
          errSubmit.classList.add('is-on');
        }
      }
      try {
        fetch(NP.reviews.url, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        }).then(function () { done(true); }, function () { done(false); });
      } catch (err) { done(false); }
      setTimeout(function () { if (submitBtn.disabled) done(false); }, 12000);
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
