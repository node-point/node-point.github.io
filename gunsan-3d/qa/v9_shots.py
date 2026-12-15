#!/usr/bin/env python3
"""v9 — 로컬/라이브 스크린샷 + 색 측정.

usage:
  python3 qa/v9_shots.py local            # 로컬 서버를 직접 띄운다
  python3 qa/v9_shots.py https://node-point.github.io/gunsan-3d/ live

스크린샷: qa/v9_{tag}_{year}.png, 근대역사지구 확대 qa/v9_{tag}_oldtown.png, 모바일 qa/v9_{tag}_mobile.png
측정: 논밭 덮개·갯벌·산 화면 좌표의 평균 RGB 를 남겨 qa/v9_{tag}_report.json 에 기록.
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
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8821), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8821/'
else:
    URL = arg

report = {'url': URL, 'console_errors': [], 'page_errors': [], 'shots': [], 'rgb': {}}


def roi(path, pts, half=16):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    out = {}
    for name, (x, y) in (pts or {}).items():
        x, y = int(round(x)), int(round(y))
        if not (0 <= x < w and 0 <= y < h):
            continue
        box = a[max(0, y - half):min(h, y + half), max(0, x - half):min(w, x + half)]
        if box.size:
            out[name] = [int(round(v)) for v in box.reshape(-1, 3).mean(0)]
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
        page.wait_for_timeout(2500)
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        page.wait_for_timeout(1200)
        page.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        for y in YEARS:
            page.evaluate("""(y) => {
                const g = window.__gunsan; g.state.autoStarted = true;
                g.stopPlay(); g.state.playing = false;
                g.applyYear(y, {animate: false, instant: true, forceSnap: true});
                g.map.jumpTo(g.view());
            }""", y)
            page.wait_for_timeout(5000)
            page.evaluate("""(y) => { const g = window.__gunsan; g.state.playing = false;
                g.applyYear(y, {animate: false, instant: true, forceSnap: true}); }""", y)
            page.wait_for_timeout(1200)
            path = os.path.join(QA, f'v9_{TAG}_{y}.png')
            page.screenshot(path=path)
            report['shots'].append(path)
            print('shot', path, page.evaluate(
                '({y:__gunsan.state.year, snap:__gunsan.state.snap, photo:__gunsan.photo(), era:__gunsan.era()})'),
                flush=True)
        # 근대역사지구 확대 — 옛 시가지 격자와 덮개 경계를 눈으로 본다
        page.evaluate("""() => {
            const g = window.__gunsan; g.applyYear(1930, {animate:false, instant:true, forceSnap:true});
            g.map.jumpTo({center: [126.7095, 35.9895], zoom: 14.6, pitch: 58, bearing: -18});
        }""")
        page.wait_for_timeout(4500)
        page.screenshot(path=os.path.join(QA, f'v9_{TAG}_oldtown.png'))
        report['shots'].append(os.path.join(QA, f'v9_{TAG}_oldtown.png'))
        page.evaluate("""() => { const g = window.__gunsan; g.applyYear(1930, {animate:false, instant:true, forceSnap:true});
            g.map.jumpTo({center: [126.665, 35.965], zoom: 13.6, pitch: 55, bearing: 8}); }""")
        page.wait_for_timeout(4500)
        page.screenshot(path=os.path.join(QA, f'v9_{TAG}_miseong.png'))
        report['shots'].append(os.path.join(QA, f'v9_{TAG}_miseong.png'))
        page.evaluate("""() => { const g = window.__gunsan; g.map.jumpTo(g.view());
            g.applyYear(1975, {animate:false, instant:true, forceSnap:true}); }""")
        page.wait_for_timeout(4000)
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
        mp.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""")
        mp.wait_for_timeout(4500)
        mp.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); }""")
        mp.wait_for_timeout(1200)
        pth = os.path.join(QA, f'v9_{TAG}_mobile.png')
        mp.screenshot(path=pth)
        report['shots'].append(pth)
        print('shot', pth, flush=True)
        b.close()

    print('console errors', report['console_errors'][:6], flush=True)
    print('page errors', report['page_errors'][:6], flush=True)
    json.dump(report, open(os.path.join(QA, f'v9_{TAG}_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
