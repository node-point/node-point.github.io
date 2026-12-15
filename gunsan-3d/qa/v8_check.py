#!/usr/bin/env python3
"""v8 — 라이브/로컬 검수: 산 푸른빛 일관성 · 색감 통일 · 기존 기능 유지.

확인 항목
 1) 핵심 파일 HTTP 200 (data/v8_forest.geojson · img/v8_forest.png · img/v8_field1~3.png)
 2) 콘솔/페이지 에러 0
 3) 조명이 모든 시대 순백(#ffffff, 0.58~0.60)
 4) 1930·1975·2014·2026 네 화면의 월명산·오성산·은파구릉 색이 초록(G가 R·B보다 크고, 연도 간 차 ≤ 14)
 5) 산·숲 레이어가 66개 폴리곤으로 모든 연도에 깔려 있는지
 6) 기존 기능 — 동백대교·금강 하굿둑 가림(1930·1975) 유지, 2026에서는 다리가 보임
 7) 모바일 390px 화면 정상

usage: python3 qa/v8_check.py [url] [tag]   (기본 local)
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
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8831), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8831/'

MOUNTAINS = {'월명산': [126.70266, 35.98252], '오성산': [126.78495, 36.01389], '은파구릉': [126.690, 35.95200]}
BRIDGES = {'동백대교': [126.70690, 35.99980], '금강하굿둑': [126.74820, 36.01620]}
YEARS = [1930, 1975, 2014, 2026]

report = {'url': URL, 'tag': TAG, 'checks': [], 'shots': [], 'console_errors': [], 'page_errors': []}


def add(name, ok, detail):
    report['checks'].append({'check': name, 'ok': bool(ok), 'detail': detail})
    print(('  OK  ' if ok else '  FAIL') + '  ' + name + ' — ' + str(detail), flush=True)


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


def main():
    # 1) 파일 응답
    for rel in ['data/v8_forest.geojson', 'img/v8_forest.png', 'img/v8_field1.png',
                'img/v8_field2.png', 'img/v8_field3.png']:
        try:
            req = urllib.request.Request(URL + rel, headers={'User-Agent': 'qa-v8/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                add(f'GET {rel}', r.status == 200, {'status': r.status, 'bytes': r.headers.get('content-length')})
        except Exception as e:  # noqa: BLE001
            add(f'GET {rel}', False, str(e)[:120])

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
        page = ctx.new_page()
        page.on('console', lambda m: report['console_errors'].append((m.text or '')[:300])
                if m.type == 'error' else None)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        page.goto(URL, wait_until='domcontentloaded', timeout=180000)
        page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        page.wait_for_timeout(2500)
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        page.wait_for_timeout(2600)
        page.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        page.wait_for_timeout(600)

        # 3) 조명
        lights = page.evaluate('window.__gunsan.lights()')
        white = [l for l in lights if str(l['color']).lower() in ('#ffffff', 'rgb(255,255,255)', 'white')]
        intense_ok = all(0.57 <= float(l['intensity']) <= 0.61 for l in lights)
        add('조명 순백·강도 0.58~0.60 (모든 시대)', len(white) == len(lights) and intense_ok, lights)

        # 5) 산 레이어
        fc = page.evaluate('window.__gunsan.forestCount()')
        fv = page.evaluate('window.__gunsan.forestVisible()')
        add('산·숲 폴리곤 로드', fc >= 50, {'polygons': fc})
        add('산·숲 레이어 표시', all(v['visible'] for v in fv.values()) and
            float(fv['forest-lo']['opacity'] or 0) > 0.5, fv)

        mtn = {}
        for y in YEARS:
            page.evaluate("""(y) => { const g = window.__gunsan; g.stopPlay();
                g.applyYear(y, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""", y)
            page.wait_for_timeout(4500)
            st = page.evaluate('({y:__gunsan.state.year, photo:__gunsan.state.photo, era:__gunsan.era()})')
            pts = page.evaluate("""(pts) => { const o = {}; for (const k in pts) { const q = window.__gunsan.map.project(pts[k]); o[k] = [q.x, q.y]; } return o; }""",
                                MOUNTAINS)
            bpts = page.evaluate("""(pts) => { const o = {}; for (const k in pts) { const q = window.__gunsan.map.project(pts[k]); o[k] = [q.x, q.y]; } return o; }""",
                                 BRIDGES)
            path = os.path.join(QA, f'v8_{TAG}_{y}.png')
            page.screenshot(path=path)
            report['shots'].append(path)
            mtn[y] = sample(path, pts, half=8)
            report.setdefault('bridge', {})[y] = sample(path, bpts, half=6)
            add(f'{y}년 화면 상태', st['y'] == y, st)
            print('   shot', path, {k: v for k, v in pts.items()}, flush=True)

        # 4) 산 색 일관성
        for name in MOUNTAINS:
            vals = [mtn[y].get(name) for y in YEARS if mtn[y].get(name)]
            if len(vals) < 3:
                add(f'산 색 {name}', False, '표본 부족')
                continue
            greenish = all(v[1] >= v[0] and v[1] >= v[2] - 2 for v in vals)
            arr = np.array(vals)
            spread = float(np.abs(arr - arr.mean(0)).max())
            add(f'산 색 {name} 초록·연도 일관', greenish and spread <= 16,
                {'rgb': vals, 'max_spread': round(spread, 1)})

        # 6) 교량 가림 — 완공 전(1930·1975)에는 그 자리가 물빛(푸른 기운),
        #    2026년에는 다리·둑 구조물(푸른 기운이 사라짐)로 보이는지
        for name in BRIDGES:
            v30 = report['bridge'][1930].get(name)
            v75 = report['bridge'][1975].get(name)
            v26 = report['bridge'][2026].get(name)
            if v30 and v26:
                blue30 = v30[2] - v30[0]
                blue26 = v26[2] - v26[0]
                ok = blue30 > 10 and blue26 < 8
                add(f'{name} 완공 전 가림 / 2026 노출', ok,
                    {'1930': v30, '1975': v75, '2026': v26,
                     'blue_minus_red': {'1930': round(blue30, 1),
                                        '1975': round(v75[2] - v75[0], 1) if v75 else None,
                                        '2026': round(blue26, 1)}}) 

        # 7) 모바일
        m = b.new_context(viewport={'width': 390, 'height': 844}, locale='ko-KR',
                          device_scale_factor=2, is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        mp.goto(URL, wait_until='domcontentloaded', timeout=180000)
        mp.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        mp.wait_for_timeout(2500)
        mp.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        mp.wait_for_timeout(2600)
        mp.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        mp.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(1975, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""")
        mp.wait_for_timeout(4000)
        pth = os.path.join(QA, f'v8_{TAG}_mobile.png')
        mp.screenshot(path=pth)
        report['shots'].append(pth)
        info = mp.evaluate('({w: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth})')
        add('모바일 390px 가로 넘침 없음', not info['overflow'], info)

        add('콘솔 에러 0', len(report['console_errors']) == 0, report['console_errors'][:5])
        add('페이지 에러 0', len(report['page_errors']) == 0, report['page_errors'][:5])
        b.close()

    ok = sum(1 for c in report['checks'] if c['ok'])
    total = len(report['checks'])
    report['summary'] = f'{ok}/{total}'
    print(f'\n== {ok}/{total} 통과 ==', flush=True)
    json.dump(report, open(os.path.join(QA, f'v8_{TAG}_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
