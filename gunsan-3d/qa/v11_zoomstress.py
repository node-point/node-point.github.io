#!/usr/bin/env python3
"""v11 — 휴대폰(390×844) 확대·축소 반복 스트레스 검수.

아이폰 사파리에서 핀치 줌을 반복하면 탭이 꺼지던 문제(v10)를 v11 이 고쳤는지 확인한다.
Playwright 모바일 뷰포트에서 zoomTo 12 → 15 → 11.5 → 14.5 → 12.5 를 N회 반복하며
 · 페이지 크래시 / JS 예외 / 콘솔 error
 · 'Array buffer allocation failed' / WebGL context lost
 · performance.memory 힙 증가
를 잰다. v10(보존본 /v10/)과 v11(/)에 같은 시험을 걸어 비교한다.

usage: python3 qa/v11_zoomstress.py [path(/) ] [iterations(12)] [tag]
  python3 qa/v11_zoomstress.py / 12 v11
  python3 qa/v11_zoomstress.py /v10/ 12 v10
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = sys.argv[1] if len(sys.argv) > 1 else '/'
ITERS = int(sys.argv[2]) if len(sys.argv) > 2 else 12
TAG = sys.argv[3] if len(sys.argv) > 3 else 'stress'
# --stub: 27,548채 건물·그림자 자료를 빈 FeatureCollection 으로 바꿔 끼운다.
#   이 검수 상자는 프로세스당 data 세그먼트가 2GB 로 묶여 있어(RLIMIT_DATA), 27,548채를 그대로
#   올리면 v10 도 v11 도 첫 확대에서 렌더러가 죽는다(둘 다 확인). 그래서 확대·축소 '코드 경로'만
#   따로 재도록 무거운 자료만 비우는 모드를 둔다.
STUB = '--stub' in sys.argv
PORT = 8870 + (abs(hash(TAG)) % 20)


if PATH.startswith('http'):
    URL = PATH                      # 라이브 검수
else:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f'http://127.0.0.1:{PORT}{PATH}'

SEQ = [12, 15, 11.5, 14.5, 12.5]
report = {'url': URL, 'tag': TAG, 'iterations': ITERS, 'steps': [], 'errors': [], 'crashed': False,
          'context_lost': 0, 'array_buffer_errors': 0, 'shot': None}

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader',
                                '--enable-precise-memory-info', '--js-flags=--expose-gc'])
    ctx = b.new_context(
        viewport={'width': 390, 'height': 844}, device_scale_factor=3,
        is_mobile=True, has_touch=True, locale='ko-KR',
        user_agent=('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 '
                    '(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'),
    )
    if STUB:
        EMPTY = json.dumps({'type': 'FeatureCollection', 'features': []}).encode()
        for pat in ['**/data/gunsan_buildings.geojson', '**/data/v4_shadows.geojson', '**/data/v4_roofs.geojson']:
            ctx.route(pat, lambda r: r.fulfill(status=200, body=EMPTY, content_type='application/json'))
        report['stub'] = True
    page = ctx.new_page()

    def on_console(m):
        if m.type == 'error':
            t = (m.text or '')[:300]
            report['errors'].append(t)
            if 'Array buffer allocation failed' in t:
                report['array_buffer_errors'] += 1

    page.on('console', on_console)
    page.on('pageerror', lambda e: report['errors'].append('pageerror: ' + str(e)[:300]))
    page.on('crash', lambda: report.__setitem__('crashed', True))

    page.goto(URL, wait_until='domcontentloaded', timeout=120000)
    page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=180000)
    page.wait_for_timeout(1500)
    page.evaluate("""() => {
        const g = window.__gunsan;
        g.state.autoStarted = true; g.stopPlay();
        window.__lost = 0;
        const c = g.map.getCanvas();
        c.addEventListener('webglcontextlost', () => { window.__lost += 1; }, false);
    }""")
    page.wait_for_timeout(1200)
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    report['device'] = page.evaluate('window.__gunsan.device ? window.__gunsan.device() : null')
    report['info0'] = page.evaluate('window.__gunsan.info()')
    heap = page.evaluate('window.__gunsan.mem ? window.__gunsan.mem() : (performance.memory ? {used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize} : null)')
    report['heap_start'] = heap['used'] if heap else None

    for it in range(ITERS):
        # 재생 중 상태도 섞는다 — 실제로 사람이 재생을 보면서 손가락으로 확대·축소하는 상황
        try:
            if it % 3 == 0:
                page.evaluate('window.__gunsan.startPlay()')
        except Exception as e:  # noqa: BLE001
            report['crashed'] = True
            report['errors'].append('startPlay failed: ' + str(e)[:160])
            break
        try:
            for z in SEQ:
                page.evaluate("(z) => { window.__gunsan.map.zoomTo(z, {duration: 260}); }", z)
                page.wait_for_timeout(430)
        except Exception as e:  # noqa: BLE001
            report['crashed'] = True
            report['crash_iter'] = it + 1
            report['errors'].append('zoom failed: ' + str(e)[:160])
            break
        page.evaluate("(y) => window.__gunsan.applyYear(y, { animate: false })", 1899 + (it * 11) % 127)
        page.wait_for_timeout(200)
        try:
            h = page.evaluate('window.__gunsan.mem ? window.__gunsan.mem() : (performance.memory ? {used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize} : null)')
            lost = page.evaluate('window.__lost')
        except Exception as e:  # noqa: BLE001
            report['crashed'] = True
            report['crash_iter'] = it + 1
            report['errors'].append('eval failed: ' + str(e)[:200])
            break
        report['context_lost'] = lost
        report['steps'].append({
            'iter': it + 1,
            'heap': h['used'] if h else None,
            'year': page.evaluate('window.__gunsan.state.year'),
            'zoom': round(page.evaluate('window.__gunsan.map.getZoom()'), 2),
        })
        print(f"  iter {it+1:2d}  heap={report['steps'][-1]['heap']}  zoom={report['steps'][-1]['zoom']}",
              flush=True)

    report['loop_iters'] = len(report['steps'])

    # 캡처(page.screenshot)는 SwiftShader 에서 ReadPixels 로 GPU 를 멈춰 세워 이 상자에서는
    #  확대·축소 반복 뒤에 종종 렌더러를 죽인다. 스크린샷은 qa/v11_check.py·qa/v11_shot.py 가
    #  따로 뜨므로, 여기서는 마지막 상태만 글로 남긴다.
    try:
        report['final'] = page.evaluate('({y: __gunsan.state.year, z: __gunsan.map.getZoom(), playing: __gunsan.state.playing})')
    except Exception as e:  # noqa: BLE001
        report['final'] = {'error': str(e)[:120]}

    b.close()

heaps = [s['heap'] for s in report['steps'] if s['heap']]
report['heap_end'] = heaps[-1] if heaps else None
report['heap_min'] = min(heaps) if heaps else None
report['heap_max'] = max(heaps) if heaps else None
report['heap_growth_mb'] = round((report['heap_end'] - report['heap_start']) / 1048576, 1) if heaps and report['heap_start'] else None
loop_errors = [e for e in report['errors'] if not e.startswith('final shot failed')]
report['build'] = 'github-pages' if URL.startswith('http') else 'repo-local'
report['ok'] = (not report['crashed'] and report['array_buffer_errors'] == 0
                and report['context_lost'] == 0 and not loop_errors
                and report.get('loop_iters', 0) >= ITERS)

path = os.path.join(ROOT, 'qa', f'v11_{TAG}_stress_report.json')
json.dump(report, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps({k: report[k] for k in ('tag', 'crashed', 'context_lost', 'array_buffer_errors',
                                        'heap_start', 'heap_end', 'heap_growth_mb', 'ok')}, ensure_ascii=False))
print('errors', report['errors'][:6])
print('report', path)
