#!/usr/bin/env python3
"""v8 — 로컬/라이브 스크린샷 + 산 색감 측정.

usage:
  python3 qa/v8_shots.py local 1899 1930 1975 2014 2026      # 로컬 서버를 직접 띄운다
  python3 qa/v8_shots.py https://node-point.github.io/gunsan-3d/ live

스크린샷: qa/v8_{tag}_{year}.png, 모바일 qa/v8_{tag}_mobile.png
측정: 산(월명산·오성산·은파 구릉) 화면 좌표의 평균 RGB — 연도별로 같은 자리를 잰다.
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, 'qa')
os.makedirs(QA, exist_ok=True)

arg = sys.argv[1] if len(sys.argv) > 1 else 'local'
TAG = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].isdigit() else 'local'
YEARS = [int(a) for a in sys.argv[2:] if a.isdigit()] or [1899, 1930, 1975, 2014, 2026]

if arg == 'local':
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8811), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8811/'
else:
    URL = arg

report = {'url': URL, 'console_errors': [], 'page_errors': [], 'shots': [], 'mountain_rgb': {}}

# 기준점 — 월명산 정상, 오성산 정상, 은파호 서쪽 구릉
MOUNTAINS = {'월명산': [126.70266, 35.98252], '오성산': [126.78495, 36.01389], '은파구릉': [126.690, 35.95200]}


def roi_from_screen(path, pts, half=22):
    """화면 좌표(px)로 받은 산 기준점 주변을 재 평균 RGB 를 잰다."""
    from PIL import Image as _I
    import numpy as _np
    a = _np.asarray(_I.open(path).convert('RGB')).astype(_np.float32)
    h, w, _ = a.shape
    out = {}
    for name, (x, y) in (pts or {}).items():
        x, y = int(round(x)), int(round(y))
        if not (0 <= x < w and 0 <= y < h):
            continue
        box = a[max(0, y - half):min(h, y + half), max(0, x - half):min(w, x + half)]
        if box.size:
            out[name] = [round(float(v), 1) for v in box.reshape(-1, 3).mean(0)]
    return out


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
        page = ctx.new_page()
        page.on('console', lambda m: report['console_errors'].append((m.text or '')[:300])
                if m.type == 'error' else None)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        page.goto(URL, wait_until='domcontentloaded', timeout=180000)
        page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        page.wait_for_timeout(3000)
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        page.wait_for_timeout(2600)
        page.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        page.wait_for_timeout(600)
        print(page.evaluate('window.__gunsan.info()'), flush=True)
        print('forest', page.evaluate('window.__gunsan.forestCount()'),
              page.evaluate('window.__gunsan.forestVisible()'), flush=True)
        print('camera', page.evaluate('window.__gunsan.camera()'), flush=True)
        for y in YEARS:
            page.evaluate("""(y) => {
                const g = window.__gunsan;
                g.stopPlay();
                g.applyYear(y, {animate:false, instant:true, forceSnap:true});
                g.map.jumpTo(g.view());
            }""", y)
            page.wait_for_timeout(4000)
            print('  state', page.evaluate('({y:__gunsan.state.year, snap:__gunsan.state.snap, photo:__gunsan.state.photo, era:__gunsan.era()})'), flush=True)
            screen = page.evaluate("""(pts) => { const out = {}; for (const k in pts) { const p = window.__gunsan.map.project(pts[k]); out[k] = [p.x, p.y]; } return out; }""", MOUNTAINS)
            path = os.path.join(QA, f'v8_{TAG}_{y}.png')
            page.screenshot(path=path)
            report['shots'].append(path)
            report['mountain_rgb'][os.path.basename(path)] = roi_from_screen(path, screen)
            print('shot', path, screen, flush=True)
        # 모바일
        m = b.new_context(viewport={'width': 390, 'height': 844}, locale='ko-KR',
                          device_scale_factor=2, is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on('console', lambda msg: report['console_errors'].append((msg.text or '')[:300])
              if msg.type == 'error' else None)
        mp.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        mp.goto(URL, wait_until='domcontentloaded', timeout=180000)
        mp.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        mp.wait_for_timeout(2500)
        mp.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        mp.evaluate("""() => {
            const g = window.__gunsan;
            g.applyYear(1975, {animate:false, instant:true, forceSnap:true});
            g.map.jumpTo(g.view());
        }""")
        mp.wait_for_timeout(3500)
        pth = os.path.join(QA, f'v8_{TAG}_mobile.png')
        mp.screenshot(path=pth)
        report['shots'].append(pth)
        print('shot', pth, flush=True)
        b.close()

    print(json.dumps(report['mountain_rgb'], ensure_ascii=False, indent=1), flush=True)
    print('console errors', report['console_errors'][:6], flush=True)
    print('page errors', report['page_errors'][:6], flush=True)
    json.dump(report, open(os.path.join(QA, f'v8_{TAG}_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
