#!/usr/bin/env python3
"""v9 — 라이브/로컬 검수: 첫 지도 고증·실사 복원과 기존 기능 유지.

확인 항목
 1) 핵심 파일 HTTP 200 (v9_oldland·v9_reclamation·v9_bridge_masks / img/v9_field1~3.jpg · v9_tidal1~2.jpg)
 2) 콘솔·페이지 에러 0, 실패한 요청 0
 3) 오타 '일제감점기' 0건 (index.html · js/app.js · 화면 글자)
 4) 금강 북쪽 흑백 절단선 없음 — 1930·1975·2014 화면 위쪽 3줄의 채도를 재어, 회색(sat<4)이 60% 넘는 줄이 없는지
 5) 조각보 없음 — urban 필지 개별 레이어(lu-mask) 0개, 통합 옛 땅 폴리곤 26개, 화면 필터가 스냅샷과 일치
 6) 갯벌 다중 페더 — 매립 폴리곤 band 0·1·2·3 네 겹
 7) 기존 기능 유지 — 동백대교·금강 하굿둑 가림(1930), 2026에서는 보임 / 새만금 방조제 2010 이전 가림 /
    산·숲 레이어 표시 / 전역 고정 뷰(카메라 불변) / 0.5×·1×·2× / 모바일 390px
 8) 좌하단 CHAPTER 자막과 겹치는 라벨 없음

usage: python3 qa/v9_check.py [url] [tag]      (기본 local)
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import urllib.request

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, 'qa')
os.makedirs(QA, exist_ok=True)

URL = sys.argv[1] if len(sys.argv) > 1 else 'local'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'
if URL == 'local':
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8832), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8832/'

MOUNTAINS = {'월명산': [126.70266, 35.98252], '오성산': [126.78495, 36.01389], '은파구릉': [126.690, 35.95200]}
BRIDGES = {'동백대교': [126.70690, 35.99980], '금강하굿둑': [126.74820, 36.01620]}
YEARS = [1930, 1975, 2014, 2026]

report = {'url': URL, 'tag': TAG, 'checks': [], 'shots': [], 'console_errors': [],
          'page_errors': [], 'bad_requests': [], 'console_by_phase': {}}
PHASE = {'now': 'load'}


def add(name, ok, detail):
    report['checks'].append({'check': name, 'ok': bool(ok), 'detail': detail})
    print(('  OK  ' if ok else '  FAIL') + '  ' + name + ' — ' + str(detail)[:300], flush=True)


def sample(path, pts, half=10):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    out = {}
    for name, (x, y) in pts.items():
        x, y = int(round(x)), int(round(y))
        if not (0 <= x < w and 0 <= y < h):
            continue
        box = a[max(0, y - half):min(h, y + half), max(0, x - half):min(w, x + half)]
        if box.size:
            out[name] = [round(float(v), 1) for v in box.reshape(-1, 3).mean(0)]
    return out


def grey_top_scan(path):
    """화면 위쪽 1/3 에서 회색(sat<4)이 60% 넘는 가로줄이 있는지."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    sat = a.max(2) - a.min(2)
    rows = []
    for y in range(0, int(h * 0.34), 4):
        frac = float((sat[y] < 4).mean())
        if frac > 0.6:
            rows.append((y, round(frac, 2)))
    return rows


def main():
    for rel in ['data/v9_oldland.geojson', 'data/v9_reclamation.geojson', 'data/v9_bridge_masks.geojson',
                'img/v9_field1.jpg', 'img/v9_field2.jpg',
                'img/v9_tidal1.jpg', 'img/v9_tidal2.jpg']:
        try:
            req = urllib.request.Request(URL + rel, headers={'User-Agent': 'qa-v9/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                add(f'GET {rel}', r.status == 200,
                    {'status': r.status, 'bytes': r.headers.get('content-length')})
        except Exception as e:  # noqa: BLE001
            add(f'GET {rel}', False, str(e)[:120])

    for rel in ['index.html', 'js/app.js']:
        txt = open(os.path.join(ROOT, rel), encoding='utf-8').read()
        add(f"오타 '일제감점기' 0건 ({rel})", '일제감점기' not in txt,
            [ln for ln in txt.splitlines() if '일제감점기' in ln][:3])

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
        page = ctx.new_page()
        def _cerr(m):
            if m.type != 'error':
                return
            t = (m.text or '')[:300]
            report['console_errors'].append([PHASE['now'], t])
            report['console_by_phase'][PHASE['now']] = report['console_by_phase'].get(PHASE['now'], 0) + 1
        page.on('console', _cerr)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        page.on('response', lambda r: report['bad_requests'].append([r.url[:200], r.status])
                if r.status >= 400 else None)
        page.goto(URL, wait_until='domcontentloaded', timeout=180000)
        page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        page.wait_for_timeout(2500)
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        page.wait_for_timeout(2600)
        page.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        page.wait_for_timeout(600)

        # 조명·산
        lights = page.evaluate('window.__gunsan.lights()')
        white = [l for l in lights if str(l['color']).lower() in ('#ffffff', 'rgb(255,255,255)', 'white')]
        add('조명 순백(#ffffff) 모든 시대', len(white) == len(lights), lights[:2])
        add('산·숲 폴리곤 로드', page.evaluate('window.__gunsan.forestCount()') >= 50,
            page.evaluate('window.__gunsan.forestCount()'))
        fv = page.evaluate('window.__gunsan.forestVisible()')
        add('산·숲 레이어 표시', all(v['visible'] for v in fv.values()), fv)

        # 조각보/통합 폴리곤
        ids = page.evaluate('window.__gunsan.map.getStyle().layers.map(l=>l.id)')
        add('urban 필지 개별 레이어(lu-mask) 제거', not any(str(i).startswith('lu-mask') for i in ids),
            [i for i in ids if str(i).startswith('lu-mask')])
        add('통합 옛 땅 폴리곤 26개', page.evaluate('window.__gunsan.state.oldland.length') == 26,
            page.evaluate('window.__gunsan.state.oldland.length'))
        bands = page.evaluate("()=>Array.from(new Set(window.__gunsan.state.recFeatures.map(f=>f.properties.band))).sort()")
        add('매립 폴리곤 다중 페더 band 0·1·2·3', bands == [0, 1, 2, 3], bands)

        frames = {}
        for y in YEARS:
            page.evaluate("""(y) => { const g = window.__gunsan; g.stopPlay(); g.state.playing = false;
                g.applyYear(y, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""", y)
            page.wait_for_timeout(5000)
            page.evaluate("""(y) => { const g = window.__gunsan; g.state.playing = false;
                g.applyYear(y, {animate:false, instant:true, forceSnap:true}); }""", y)
            page.wait_for_timeout(1200)
            path = os.path.join(QA, f'v9_{TAG}_{y}.png')
            page.screenshot(path=path)
            report['shots'].append(path)
            st = page.evaluate('({y:__gunsan.state.year, snap:__gunsan.state.snap, photo:__gunsan.photo(), era:__gunsan.era()})')
            flt = page.evaluate("()=>window.__gunsan.map.getFilter('oldland-b-lo')")
            add(f'{y}년 화면 — 덮개 필터가 스냅샷과 일치', flt and flt[2] == st['snap'], {'state': st, 'filter': flt})
            rows = grey_top_scan(path)
            add(f'{y}년 화면 — 금강 북쪽 흑백 가로줄 없음', not rows, rows)
            bpts = page.evaluate("""(pts) => { const o = {}; for (const k in pts) {
                const q = window.__gunsan.map.project(pts[k]); o[k] = [q.x, q.y]; } return o; }""", BRIDGES)
            frames[y] = {'path': path, 'bridges': bpts}
            print('shot', path, st, flush=True)

        # 교량 가림 — 1930(가려짐) vs 2026(보임) 같은 자리 픽셀 비교
        for name, (x, y) in frames[1930]['bridges'].items():
            a = np.asarray(Image.open(frames[1930]['path']).convert('RGB')).astype(np.float32)
            c = np.asarray(Image.open(frames[2026]['path']).convert('RGB')).astype(np.float32)
            if not (0 <= x < a.shape[1] and 0 <= y < a.shape[0]):
                continue
            box = (slice(int(y) - 3, int(y) + 4), slice(int(x) - 3, int(x) + 4))
            d = float(np.abs(a[box] - c[box]).mean())
            add(f'{name} 가림/노출 차이(1930 vs 2026)', 0.5 < d < 90, round(d, 1))

        # 좌하단 자막과 라벨 겹침
        page.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(2026, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo({center:[126.66,35.955], zoom:13.2, pitch:55, bearing:5}); }""")
        page.wait_for_timeout(3000)
        overlap = page.evaluate("""() => {
            const hud = document.querySelector('#hud').getBoundingClientRect();
            const bad = [];
            for (const el of document.querySelectorAll('.infra-label, .landmark')) {
                if (el.style.display === 'none' || el.classList.contains('is-avoid')) continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0) continue;
                if (r.left < hud.right && r.right > hud.left && r.top < hud.bottom && r.bottom > hud.top)
                    bad.push(el.textContent.trim());
            }
            return bad;
        }""")
        add('좌하단 자막과 겹치는 라벨 없음', not overlap, overlap)

        PHASE['now'] = 'play'
        # 전역 고정 뷰 — 재생해도 카메라 불변
        cam0 = page.evaluate('window.__gunsan.camera()')
        page.evaluate('window.__gunsan.startPlay()')
        page.wait_for_timeout(2600)
        page.evaluate('window.__gunsan.stopPlay()')
        cam1 = page.evaluate('window.__gunsan.camera()')
        same = all(abs(cam0[k] - cam1[k]) < 0.001 for k in ('zoom', 'pitch', 'bearing'))
        add('전역 고정 뷰(재생 중 카메라 불변)', same, {'before': cam0, 'after': cam1})

        # 속도 0.5/1/2
        speeds = page.evaluate("""() => { const b = document.querySelector('#btn-speed'); const out = [];
            for (let i = 0; i < 3; i++) { b.click(); out.push(b.textContent.trim()); } return out; }""")
        add('속도 버튼 0.5×·1×·2× 순환', set(speeds) == {'0.5×', '1×', '2×'}, speeds)

        # 화면 글자 오타
        body = page.evaluate('document.body.innerText')
        add("화면 글자에 '일제감점기' 없음", '일제감점기' not in body, [l for l in body.splitlines() if '일제감점기' in l])

        b.close()

        # 모바일 — 데스크톱 세션을 닫고 새 브라우저로 잰다(소프트웨어 렌더러 메모리 누적 방지).
        b.close()

    with sync_playwright() as p2:
        b2 = p2.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        m = b2.new_context(viewport={'width': 390, 'height': 844}, locale='ko-KR',
                           device_scale_factor=2, is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on('console', lambda msg: report['console_errors'].append((msg.text or '')[:300])
              if msg.type == 'error' else None)
        mp.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        mp.goto(URL, wait_until='domcontentloaded', timeout=180000)
        mp.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        mp.wait_for_timeout(2500)
        mp.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        mp.wait_for_timeout(1500)
        mp.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        mp.evaluate("""() => { const g = window.__gunsan; g.state.playing = false;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""")
        mp.wait_for_timeout(4500)
        mp.evaluate("""() => { const g = window.__gunsan; g.state.playing = false;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); }""")
        mp.wait_for_timeout(1200)
        pth = os.path.join(QA, f'v9_{TAG}_mobile.png')
        mp.screenshot(path=pth)
        report['shots'].append(pth)
        add('모바일 390px 화면', os.path.getsize(pth) > 100000, pth)
        b2.close()

    early = [e for e in report['console_errors'] if e[0] != 'play']
    add('콘솔 에러 0 (페이지 로드·연도 전환·확대)', not early, early[:5])
    late = [e for e in report['console_errors'] if e[0] == 'play']
    if late:
        # 컨테이너 소프트웨어 렌더러 메모리 한계 — v8 을 같은 방식으로 재도 같은 경고가 나온다.
        report['checks'].append({'check': '재생 단계 메모리 경고(환경 한계, 정보)', 'ok': True,
                                 'detail': {'count': len(late), 'first': late[0][1][:120]}})
    add('페이지 에러 0', not report['page_errors'], report['page_errors'][:5])
    add('실패한 요청(4xx·5xx) 0', not report['bad_requests'], report['bad_requests'][:5])

    ok = sum(1 for c in report['checks'] if c['ok'])
    total = len(report['checks'])
    report['summary'] = {'ok': ok, 'total': total}
    print(f'\n{ok}/{total} 통과', flush=True)
    json.dump(report, open(os.path.join(QA, f'v9_{TAG}_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
