#!/usr/bin/env python3
"""v8 — v7.2 기준선과 나란히 비교 스크린샷. usage: python3 qa/v8_compare.py 1930 1975 2026"""
import functools, http.server, os, socketserver, sys, threading
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, 'qa')
YEARS = [int(a) for a in sys.argv[1:] if a.isdigit()] or [1930, 1975, 2026]

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8813), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def shoot(b, url, prefix, years):
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
    p = ctx.new_page()
    errs = []
    p.on('pageerror', lambda e: errs.append(str(e)[:200]))
    p.goto(url, wait_until='domcontentloaded', timeout=180000)
    p.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
    p.wait_for_timeout(2500)
    p.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    p.wait_for_timeout(2600)
    p.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
    p.wait_for_timeout(600)
    out = []
    for y in years:
        p.evaluate("""(y) => { const g = window.__gunsan; g.stopPlay();
            g.applyYear(y, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""", y)
        p.wait_for_timeout(4500)
        print(prefix, y, p.evaluate('({year:__gunsan.state.year, snap:__gunsan.state.snap, photo:__gunsan.state.photo, era:__gunsan.era()})'), flush=True)
        f = os.path.join(QA, f'{prefix}_{y}.png')
        p.screenshot(path=f)
        out.append(f)
    ctx.close()
    return out, errs

with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    a, e1 = shoot(b, 'http://127.0.0.1:8813/_v7_2_ref/', 'cmp_v72', YEARS)
    c, e2 = shoot(b, 'http://127.0.0.1:8813/', 'cmp_v8', YEARS)
    b.close()

for y in YEARS:
    A = Image.open(os.path.join(QA, f'cmp_v72_{y}.png')).convert('RGB')
    C = Image.open(os.path.join(QA, f'cmp_v8_{y}.png')).convert('RGB')
    canvas = Image.new('RGB', (A.size[0], A.size[1] * 2))
    canvas.paste(A, (0, 0)); canvas.paste(C, (0, A.size[1]))
    canvas.save(os.path.join(QA, f'cmp_{y}.jpg'), quality=88)
    an = np.asarray(A).astype(float); cn = np.asarray(C).astype(float)
    print(y, 'v7.2 mean', an.reshape(-1,3).mean(0).round(1), 'v8 mean', cn.reshape(-1,3).mean(0).round(1),
          'diff', np.abs(an-cn).mean().round(1))
print('errors', e1, e2)
