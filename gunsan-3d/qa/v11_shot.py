#!/usr/bin/env python3
"""v11 — 지정한 연도·위치의 화면 캡처 (로컬/라이브 공용).

usage: python3 qa/v11_shot.py [local|url] [tag] [year] [zone] [shotname]
  zone: all | osikdo | naecho | bieung | okseo | sanup | saemangeum
"""
import functools
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = sys.argv[1] if len(sys.argv) > 1 else 'local'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'shot'
YEAR = int(sys.argv[3]) if len(sys.argv) > 3 else 1930
ZONE = sys.argv[4] if len(sys.argv) > 4 else 'all'
NAME = sys.argv[5] if len(sys.argv) > 5 else f'{ZONE}_{YEAR}'

if URL == 'local':
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8842), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8842/'

VIEWS = {
    'all': None,
    'osikdo': {'center': [126.556, 35.964], 'zoom': 13.35, 'pitch': 52, 'bearing': -18},
    'naecho': {'center': [126.592, 35.953], 'zoom': 13.35, 'pitch': 52, 'bearing': 14},
    'bieung': {'center': [126.5316, 35.9499], 'zoom': 13.35, 'pitch': 52, 'bearing': -10},
    'okseo': {'center': [126.625, 35.936], 'zoom': 13.0, 'pitch': 52, 'bearing': -8},
    'west': {'center': [126.565, 35.945], 'zoom': 12.1, 'pitch': 50, 'bearing': -14},
    'sanup': {'center': [126.6350, 35.9600], 'zoom': 13.6, 'pitch': 57, 'bearing': -22},
}

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
    page = ctx.new_page()
    errs = set()
    page.on('console', lambda m: errs.add((m.text or '')[:200]) if m.type == 'error' else None)
    page.goto(URL, wait_until='domcontentloaded', timeout=120000)
    page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=180000)
    page.wait_for_timeout(2000)
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    # 첫 시네마틱(startCinema → startPlay)이 늦게 걸리는 경우가 있어 한 번 더 멈춘다
    page.wait_for_timeout(1600)
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    v = VIEWS.get(ZONE)
    page.evaluate("""(a) => { const g = window.__gunsan;
        g.stopPlay(); g.state.autoStarted = true;
        g.applyYear(a.y, {animate:false, instant:true, forceSnap:true});
        if (a.v) g.map.jumpTo(a.v); else g.map.jumpTo(g.view());
    }""", {'y': YEAR, 'v': v})
    page.wait_for_timeout(5200)
    page.evaluate("""(a) => { const g = window.__gunsan;
        g.applyYear(a.y, {animate:false, instant:true, forceSnap:true});
        if (a.v) g.map.jumpTo(a.v); }""", {'y': YEAR, 'v': v})
    page.wait_for_timeout(2600)
    out = os.path.join(ROOT, 'qa', f'{TAG}_{NAME}.png')
    page.screenshot(path=out)
    print('shot', out, page.evaluate('({p:__gunsan.photo(), s:__gunsan.state.snap, y:__gunsan.state.year, f:__gunsan.forestCount()})'))
    if errs:
        print('console errors:', list(errs)[:5])
    b.close()
