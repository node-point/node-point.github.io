#!/usr/bin/env python3
"""v10 스모크 테스트 — 로컬 서버로 열어 콘솔/페이지 오류, 준비 상태, 스크린샷 2장."""
import functools
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = sys.argv[1] if len(sys.argv) > 1 else 'local'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'smoke'

if URL == 'local':
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8823), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8823/'

errs, perrs, warns = [], [], []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
    page = ctx.new_page()
    page.on('console', lambda m: (errs if m.type == 'error' else warns).append((m.text or '')[:300]))
    page.on('pageerror', lambda e: perrs.append(str(e)[:300]))
    page.goto(URL, wait_until='domcontentloaded', timeout=120000)
    page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=180000)
    page.wait_for_timeout(2500)
    print('info', page.evaluate('window.__gunsan.info()'))
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    for y in (1899, 1930):
        page.evaluate("""(y) => { const g = window.__gunsan; g.state.autoStarted = true;
            g.stopPlay(); g.applyYear(y, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""", y)
        page.wait_for_timeout(4500)
        page.evaluate("""(y) => { window.__gunsan.applyYear(y, {animate:false, instant:true, forceSnap:true}); }""", y)
        page.wait_for_timeout(1200)
        path = os.path.join(ROOT, 'qa', f'v10_{TAG}_{y}.png')
        page.screenshot(path=path)
        print('shot', path, page.evaluate('({p:__gunsan.photo(), s:__gunsan.state.snap})'))
    print('audio', page.evaluate('window.__gunsan.audio()'))
    # ▶ 클릭 → 음악 재생 / ❚❚ 클릭 → 정지
    page.click('#btn-play')
    page.wait_for_timeout(2500)
    print('after play', page.evaluate('window.__gunsan.audio()'), page.evaluate('window.__gunsan.state.playing'))
    page.click('#btn-play')
    page.wait_for_timeout(1200)
    print('after pause', page.evaluate('window.__gunsan.audio()'), page.evaluate('window.__gunsan.state.playing'))
    # 🔊/🔇 토글
    page.click('#btn-sound')
    page.wait_for_timeout(600)
    print('after mute', page.evaluate('window.__gunsan.audio()'))
    page.click('#btn-sound')
    page.wait_for_timeout(600)
    print('after unmute', page.evaluate('window.__gunsan.audio()'))
    b.close()

print('console errors', len(errs), errs[:5])
print('page errors', len(perrs), perrs[:5])
