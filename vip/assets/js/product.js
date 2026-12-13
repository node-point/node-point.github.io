/* 상세 페이지 — data.js 하나에서 그림. html: product.html?id=<id> */
(function () {
  'use strict';

  function boot() {
    if (!window.NP) return;
    if (!NP.loggedIn()) { location.replace('index.html'); return; }

    var id = NP.param('id');
    var p = NP.getProduct(id);
    var host = document.getElementById('product');
    var crumb = document.getElementById('crumb');

    if (!p) {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = '<div style="padding:40px 0">' +
        '<h1 class="p-title">상품을 찾을 수 없습니다</h1>' +
        '<p class="p-short">주소가 바뀌었을 수 있습니다. 진열장에서 다시 골라 주세요.</p>' +
        '<p style="margin-top:20px"><a class="btn btn-secondary" href="index.html">진열장으로</a></p></div>';
      crumb.innerHTML = '<a href="index.html">← 진열장</a>';
      return;
    }

    var hall = NP.hall(p.hall) || { title: '진열장', id: 'gift' };
    document.title = p.name + ' — 노드포인트 초대 전용';

    /* 첫 진입은 진열장 카드와 같은 최저가 옵션으로 연다. ?opt=N 이 있으면 그 옵션을 따른다. */
    var optParam = parseInt(NP.param('opt'), 10);
    var startOpt = isNaN(optParam)
      ? NP.cheapestIndex(p)
      : Math.max(0, Math.min(p.options.length - 1, optParam));
    var qty = Math.max(1, Math.min(10, parseInt(NP.param('qty'), 10) || 1));

    /* 100g당 가격 — 표시 중량이 있는 옵션만. 중량이 ‘내외’인 상품은 ‘약’을 붙인다. */
    function per100(p, i) {
      var g = p.grams && p.grams[i];
      if (!g) return '';
      var v = Math.round(p.options[i].price / g * 100 / 10) * 10;
      return (p.gramsApprox ? '100g당 약 ' : '100g당 ') + NP.fmt(v) + '원';
    }

    /* ── 갤러리 ── */
    var thumbs = p.photos.map(function (alt, i) {
      return '<button type="button" class="p-thumb" data-i="' + i + '" aria-pressed="' + (i === 0) + '" ' +
        'aria-label="' + NP.esc(alt) + ((i === 0) ? ' (대표 사진)' : '') + '">' +
        '<img src="assets/img/' + p.id + '/g' + (i + 1) + '.webp" width="800" height="1000" loading="lazy" alt=""></button>';
    }).join('');

    var galHTML =
      '<div class="p-main"><img id="main-img" src="assets/img/' + p.id + '/main.webp" width="1000" height="1250" ' +
        'alt="' + NP.esc(p.photos[0]) + '" fetchpriority="high"></div>' +
      '<div class="p-thumbs" role="group" aria-label="상품 사진">' + thumbs + '</div>';

    /* ── 구매 패널 ── */
    var opts = p.options.map(function (o, i) {
      return '<label class="opt">' +
        '<input type="radio" name="option" value="' + i + '"' + (i === startOpt ? ' checked' : '') + '>' +
        '<span class="opt__label">' + NP.esc(o.name) + '</span>' +
        '<span class="opt__price price">' + NP.fmt(o.price) + '원</span>' +
        '</label>';
    }).join('');

    var buyHTML = '' +
      '<h1 class="p-title">' + NP.esc(p.name) + '</h1>' +
      '<p class="p-short">' + NP.esc(p.short) + '</p>' +
      '<p class="p-price price" id="unit-price">' + NP.fmt(p.options[startOpt].price) + '원</p>' +
      '<p class="p-price-note" id="unit-100">' + per100(p, startOpt) + '</p>' +
      '<p class="p-price-note">배송비 포함 · 제주·도서산간은 배송하지 않습니다</p>' +
      '<fieldset class="opt-group">' +
        '<legend>옵션 (' + p.options.length + '가지)</legend>' +
        '<div class="opt-list" id="opt-list">' + opts + '</div>' +
      '</fieldset>' +
      '<div class="qty-row">' +
        '<span class="field__label" style="margin:0">수량</span>' +
        '<div class="qty">' +
          '<button type="button" id="qty-minus" aria-label="수량 줄이기">−</button>' +
          '<output id="qty-view" aria-live="polite">' + qty + '</output>' +
          '<button type="button" id="qty-plus" aria-label="수량 늘리기">+</button>' +
        '</div>' +
      '</div>' +
      '<dl class="total-row">' +
        '<dt>합계</dt>' +
        '<dd class="price" id="total" aria-live="polite">0원</dd>' +
      '</dl>' +
      '<a class="btn btn-primary btn-block buy-cta" id="cta" href="order.html">주문서 작성</a>' +
      '<p class="buy-note">평일 오전 9시까지 입금 확인 시 당일 발주합니다. 토·일·공휴일은 발주하지 않습니다.</p>';

    /* ── 상세 ── */
    var specRows = p.spec.map(function (row) {
      return '<div class="spec__row"><dt>' + NP.esc(row[0]) + '</dt><dd>' + NP.esc(row[1]) + '</dd></div>';
    }).join('');
    specRows += '<div class="spec__row"><dt>발주</dt><dd>평일 오전 9시까지 입금 확인 시 당일 발주 (토·일·공휴일 휴무)</dd></div>';
    specRows += '<div class="spec__row"><dt>제주·도서산간</dt><dd>배송하지 않습니다</dd></div>';

    var descHTML = p.desc.map(function (t) { return '<p>' + NP.esc(t) + '</p>'; }).join('');
    var notesHTML = p.notes && p.notes.length
      ? '<section aria-labelledby="notes-h"><h2 id="notes-h">알아두실 점</h2><ul class="notes">' +
        p.notes.map(function (t) { return '<li>' + NP.esc(t) + '</li>'; }).join('') + '</ul></section>'
      : '';

    var detailHTML =
      '<section aria-labelledby="spec-h"><h2 id="spec-h">구성과 배송</h2><dl class="spec">' + specRows + '</dl></section>' +
      '<section aria-labelledby="desc-h"><h2 id="desc-h">상품 소개</h2><div class="desc">' + descHTML + '</div></section>' +
      notesHTML +
      '<section aria-labelledby="trust-h"><h2 id="trust-h">교환·환불과 문의</h2>' +
        '<div class="trust" style="margin-top:12px">' +
          '<div class="trust__box"><h3>교환·환불</h3><p>받으신 날부터 7일 이내 청약철회할 수 있습니다. 신선식품은 수령 후 단순변심 반품이 제한되며, 수령 당일 상품 사진과 함께 문자(010-3448-9256)로 알려주시면 확인 후 교환·환불해 드립니다.</p><p>표시와 다른 상품·오배송은 받은 날부터 3개월, 안 날부터 30일 이내 교환·환불(배송비 저희 부담). 반품비는 단순변심이면 고객 부담이며, 환불은 반환받은 날부터 3영업일 이내에 드립니다.</p></div>' +
          '<div class="trust__box"><h3>문의</h3><p>문자 전용 010-3448-9256 · lbg5421@gmail.com<br>평일 09:00~18:00 (토·일·공휴일 휴무)</p><p><a class="inline-link" href="terms.html">이용약관</a> · <a class="inline-link" href="privacy.html">개인정보처리방침</a></p></div>' +
        '</div>' +
      '</section>' +
      '<section aria-labelledby="review-h">' +
        '<div class="review-head"><h2 id="review-h">구매후기</h2>' +
          '<a class="text-btn" href="review.html?id=' + encodeURIComponent(p.id) + '">후기 쓰기·전체 보기</a></div>' +
        '<p class="review-sum" id="review-sum"></p>' +
        '<div class="review-list" id="review-list" aria-busy="true"></div>' +
      '</section>';

    host.innerHTML =
      '<div class="p-gallery">' + galHTML + '</div>' +
      '<div class="p-buy">' + buyHTML + '</div>' +
      '<div class="p-detail">' + detailHTML + '</div>';
    host.setAttribute('aria-busy', 'false');

    crumb.innerHTML = '<a href="index.html#' + hall.id + '">← ' + NP.esc(hall.title) + '</a>';

    /* ── 동작 ── */
    var state = { opt: startOpt, qty: qty };
    var totalEl = document.getElementById('total');
    var unitEl = document.getElementById('unit-price');
    var unit100El = document.getElementById('unit-100');
    var qtyView = document.getElementById('qty-view');
    var mainImg = document.getElementById('main-img');
    var cta = document.getElementById('cta');
    var barTotal = document.getElementById('bar-total');
    var barCta = document.getElementById('bar-cta');

    function total() { return p.options[state.opt].price * state.qty; }

    function sync() {
      var t = total();
      totalEl.textContent = NP.fmt(t) + '원';
      barTotal.textContent = NP.fmt(t) + '원';
      unitEl.textContent = NP.fmt(p.options[state.opt].price) + '원';
      if (unit100El) unit100El.textContent = per100(p, state.opt);
      qtyView.textContent = state.qty;
      var href = 'order.html?id=' + encodeURIComponent(p.id) + '&opt=' + state.opt + '&qty=' + state.qty;
      cta.setAttribute('href', href);
      barCta.setAttribute('href', href);
    }

    document.getElementById('opt-list').addEventListener('change', function (e) {
      if (e.target && e.target.name === 'option') {
        state.opt = parseInt(e.target.value, 10) || 0;
        sync();
      }
    });

    document.getElementById('qty-minus').addEventListener('click', function () {
      if (state.qty > 1) { state.qty--; sync(); }
    });
    document.getElementById('qty-plus').addEventListener('click', function () {
      if (state.qty < 10) { state.qty++; sync(); }
      else NP.toast('한 번에 10개까지 주문하실 수 있습니다.');
    });

    document.querySelector('.p-thumbs').addEventListener('click', function (e) {
      var btn = e.target.closest('.p-thumb');
      if (!btn) return;
      var i = parseInt(btn.getAttribute('data-i'), 10) || 0;
      mainImg.src = 'assets/img/' + p.id + '/g' + (i + 1) + '.webp';
      mainImg.alt = p.photos[i] || p.name;
      Array.prototype.forEach.call(document.querySelectorAll('.p-thumb'), function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
    });

    var bar = document.getElementById('buy-bar');
    bar.hidden = false;
    document.body.classList.add('has-buy-bar');
    sync();

    /* ── 구매후기 ── */
    function renderReviews(items) {
      var list = document.getElementById('review-list');
      var sum = document.getElementById('review-sum');
      if (!list) return;
      list.setAttribute('aria-busy', 'false');
      if (!items.length) {
        list.innerHTML = '<p class="review-empty">아직 등록된 후기가 없습니다. 받으신 뒤 첫 후기를 남겨 주세요.</p>';
        if (sum) sum.textContent = '후기 0건';
        return;
      }
      var avg = items.reduce(function (n, r) { return n + (Number(r.rating) || 0); }, 0) / items.length;
      if (sum) sum.textContent = '평균 ' + avg.toFixed(1) + '점 · 후기 ' + items.length + '건';
      list.innerHTML = items.slice(0, 5).map(function (r) {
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

    var rlist = document.getElementById('review-list');
    if (rlist) {
      if (!NP.reviews.enabled) {
        rlist.setAttribute('aria-busy', 'false');
        rlist.innerHTML = '<p class="review-empty">후기를 받으신 분부터 차례로 이 자리에 올립니다. ' +
          '후기 운영정책과 작성 방법은 <a class="inline-link" href="review.html?id=' + encodeURIComponent(p.id) + '">구매후기</a>에서 보실 수 있습니다.</p>';
      } else {
        NP.reviews.load(p.id).then(renderReviews, function () {
          rlist.setAttribute('aria-busy', 'false');
          rlist.innerHTML = '<p class="review-empty">후기 목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>';
        });
      }
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
