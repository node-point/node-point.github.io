#!/usr/bin/env python3
"""v11 — 로컬/라이브 검수.

확인 항목
 1) 새 파일 HTTP 200 (data/v11_forest · v11_reclamation · v11_islands, img/v10_tidal1~2 · v10_sea, audio/theme.mp3)
 2) 콘솔·페이지 에러 0, 실패 요청 0
 3) 오타 '일제감점기' 0건 (index.html·js/app.js·css/style.css + 화면 글자)
 4) 휴대폰 경량화 설정 — pixelRatio 1.25 · maxZoom 15.2 · tileCache 6 · fade 0 · 옥탑 레이어 없음 · 그림자 메모리 0
 5) 레이어 순서 — 바다·갯벌(rec) → 섬(isl) → 산·숲(forest) → 건물
 6) 옛 섬 — 11곳, 1930년에 섬 땅·산이 뜨고 라벨 3개 보임 / 2026년에는 사라짐, 매립 폴리곤에 구멍
 7) 화면 픽셀 — 1930년 오식도 자리가 초록(섬)이고 1995년에는 아님
 8) v10 기능 — 음악 재생·정지, 새만금 2010 이전 가림, 동백대교/하굿둑 가림, 속도 3단, 전역 고정

usage: python3 qa/v11_check.py [local|url] [tag]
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

URL = sys.argv[1] if len(sys.argv) > 1 else 'local'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'
if URL == 'local':
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8841), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8841/'
    LOCAL = True
else:
    LOCAL = False

VIEW_ALL = None
VIEW_OSIK = {'center': [126.556, 35.964], 'zoom': 13.35, 'pitch': 52, 'bearing': -18}
VIEW_NAE = {'center': [126.592, 35.953], 'zoom': 13.35, 'pitch': 52, 'bearing': 14}
VIEW_BIE = {'center': [126.5316, 35.9499], 'zoom': 13.35, 'pitch': 52, 'bearing': -10}

report = {'url': URL, 'tag': TAG, 'checks': [], 'shots': [], 'console_errors': [], 'page_errors': [],
          'bad_requests': []}


def add(name, ok, detail):
    report['checks'].append({'check': name, 'ok': bool(ok), 'detail': detail})
    print(('  OK  ' if ok else '  FAIL') + '  ' + name + ' — ' + str(detail)[:300], flush=True)


FILES = ['data/v11_forest.geojson', 'data/v11_reclamation.geojson', 'data/v11_islands.json',
         'img/v10_tidal1.jpg', 'img/v10_tidal2.jpg', 'img/v10_sea.png', 'audio/theme.mp3',
         'js/app.js', 'css/style.css', 'vendor/maplibre-gl.js']


def http_ok(path):
    import urllib.request
    try:
        with urllib.request.urlopen(URL + path, timeout=40) as r:
            return r.status, len(r.read())
    except Exception as e:  # noqa: BLE001
        return 0, str(e)[:80]


def stop_cinema(page):
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
    page.wait_for_timeout(1300)
    page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')


def set_view(page, year, view):
    page.evaluate("""(a) => {
        const g = window.__gunsan; g.stopPlay();
        g.applyYear(a.y, { animate: false, instant: true, forceSnap: true });
        if (a.v) g.map.jumpTo(a.v); else g.map.jumpTo(g.view());
    }""", {'y': year, 'v': view})
    page.wait_for_timeout(4200)
    page.evaluate("""(a) => {
        const g = window.__gunsan;
        g.applyYear(a.y, { animate: false, instant: true, forceSnap: true });
        if (a.v) g.map.jumpTo(a.v);
    }""", {'y': year, 'v': view})
    page.wait_for_timeout(2000)


def shot(page, name):
    path = os.path.join(QA, f'v11_{TAG}_{name}.png')
    page.screenshot(path=path)
    report['shots'].append(path)
    return path


def pixel(path, fx, fy):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    return np.asarray(im.crop((int(w * fx), int(h * fy), int(w * fx) + 12, int(h * fy) + 12))).reshape(-1, 3).mean(0)


def green_share(path, box):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    a = np.asarray(im.crop((int(w * box[0]), int(h * box[1]), int(w * box[2]), int(h * box[3])))).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    veg = (g > r + 6) & (g > b + 4) & (g > 45)
    return round(float(veg.mean()), 3)


def main():
    # 1) 파일
    for f in FILES:
        code, size = http_ok(f)
        add(f'HTTP {f}', code == 200, f'{code} · {size}')

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, locale='ko-KR')
        page = ctx.new_page()
        page.on('console', lambda m: report['console_errors'].append((m.text or '')[:300])
                if m.type == 'error' else None)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        page.on('response', lambda r: report['bad_requests'].append((r.status, r.url[-70:]))
                if r.status >= 400 else None)
        page.goto(URL, wait_until='domcontentloaded', timeout=180000)
        page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=240000)
        stop_cinema(page)

        # 2) 에러
        add('콘솔·페이지 에러 0', not report['console_errors'] and not report['page_errors'],
            {'console': report['console_errors'][:4], 'page': report['page_errors'][:4]})
        add('실패 요청 0', not report['bad_requests'], report['bad_requests'][:4])

        # 3) 오타
        body = page.evaluate('document.body.innerText')
        bad = body.count('일제감점기')
        add('화면 글자 일제감점기 0건', bad == 0, f'{bad}건')
        if LOCAL:
            src_bad = 0
            for f in ['index.html', 'js/app.js', 'css/style.css']:
                src_bad += open(os.path.join(ROOT, f), encoding='utf-8').read().count('일제감점기')
            add('소스 일제감점기 0건', src_bad == 0, f'{src_bad}건')
        add('일제강점기 표기 있음', '일제강점기' in body, '본문 확인')

        # 5) 레이어 순서 (데스크톱)
        order = page.evaluate('window.__gunsan.layerOrder()')

        def idx(x):
            return order.index(x) if x in order else -1
        add('섬·산 레이어가 바다·갯벌 위', idx('isl-land') > idx('rec-tidal') and idx('forest-lo') > idx('rec-tidal'),
            {'rec-tidal': idx('rec-tidal'), 'isl-land': idx('isl-land'), 'forest-lo': idx('forest-lo')})
        add('섬·산 레이어가 건물 아래', idx('isl-land') < idx('bld-old') and idx('forest-lo') < idx('bld-old'),
            {'isl-land': idx('isl-land'), 'bld-old': idx('bld-old')})

        # 6) 옛 섬
        isl = page.evaluate('window.__gunsan.islandList()')
        named = {i['name']: i for i in isl if i['name']}
        add('옛 섬 11곳 생성', len(isl) == 11, len(isl))
        add('오식도·내초도·비응도 있음',
            all(k in named for k in ('오식도', '내초도', '비응도')), list(named))
        add('섬 매립 연도', {k: named[k]['year'] for k in named} == {'오식도': 1994, '내초도': 1985, '비응도': 1994},
            {k: named[k]['year'] for k in named})

        set_view(page, 1930, VIEW_ALL)
        a1930 = page.evaluate('window.__gunsan.islandList()')
        lab1930 = page.evaluate("Array.from(document.querySelectorAll('.island-label')).map(e=>e.style.display)")
        add('1930년 섬 알파 1', all(abs(i['a'] - 1) < 0.01 for i in a1930), [i['a'] for i in a1930])
        add('1930년 라벨 3개 표시', lab1930.count('') == 3, lab1930)
        shot(page, '1930_all')

        set_view(page, 1930, VIEW_OSIK)
        p1930 = shot(page, '1930_osikdo')
        set_view(page, 1995, VIEW_OSIK)
        p1995 = shot(page, '1995_osikdo')
        set_view(page, 2026, VIEW_OSIK)
        p2026 = shot(page, '2026_osikdo')
        set_view(page, 1930, VIEW_NAE)
        shot(page, '1930_naecho')
        set_view(page, 2026, VIEW_NAE)
        shot(page, '2026_naecho')
        set_view(page, 1930, VIEW_BIE)
        shot(page, '1930_bieung')
        set_view(page, 2026, VIEW_BIE)
        shot(page, '2026_bieung')

        g30 = green_share(p1930, (0.42, 0.36, 0.62, 0.55))
        gsea = green_share(p1930, (0.05, 0.08, 0.22, 0.25))
        add('1930년 오식도 자리가 초록 섬', (g30 - gsea) > 0.2, {'섬': g30, '주변바다': gsea})
        p95 = pixel(p1930, 0.52, 0.45)
        q95 = pixel(p1995, 0.52, 0.45)
        add('1930년 섬 픽셀과 1995년 픽셀이 다름', abs(float(p95.mean()) - float(q95.mean())) > 6,
            {'1930': [int(v) for v in p95], '1995': [int(v) for v in q95]})

        set_view(page, 2026, VIEW_ALL)
        a2026 = page.evaluate('window.__gunsan.islandList()')
        lab2026 = page.evaluate("Array.from(document.querySelectorAll('.island-label')).map(e=>e.style.display)")
        add('2026년 섬 알파 0', all(i['a'] < 0.01 for i in a2026), [i['a'] for i in a2026])
        add('2026년 라벨 숨김', lab2026.count('') == 0, lab2026)
        shot(page, '2026_all')

        # 7) 매립 폴리곤 구멍 (로컬에서 파일 비교)
        if LOCAL:
            import shapely.geometry as sg
            v10 = json.load(open(os.path.join(ROOT, 'data/v10_reclamation.geojson'), encoding='utf-8'))
            v11 = json.load(open(os.path.join(ROOT, 'data/v11_reclamation.geojson'), encoding='utf-8'))
            def area(fc, rid):
                s = 0
                for f in fc['features']:
                    pr = f['properties']
                    if pr['id'] == rid and pr['band'] == 0:
                        s += sg.shape(f['geometry']).area
                return s
            a10, a11 = area(v10, 'gunjang'), area(v11, 'gunjang')
            add('군장(오식도) 매립 폴리곤에 섬 구멍', a11 < a10 * 0.95, {'v10': round(a10, 6), 'v11': round(a11, 6)})
            a10b, a11b = area(v10, 'oehang'), area(v11, 'oehang')
            add('외항(내초도) 매립 폴리곤에 섬 구멍', a11b < a10b * 0.99, {'v10': round(a10b, 6), 'v11': round(a11b, 6)})
            isl_json = json.load(open(os.path.join(ROOT, 'data/v11_islands.json'), encoding='utf-8'))
            add('섬 몸체 폴리곤 저장', all('body' in i and i['body'] for i in isl_json['islands']),
                len(isl_json['islands']))

        # 8) v10 기능
        set_view(page, 1930, VIEW_ALL)
        brg = page.evaluate("""() => {
            const m = window.__gunsan.map;
            return {
              sm: m.getFilter('sm-mask'), brg: m.getFilter('brg-mask'),
              river: m.getFilter('brg-river-fill'),
            };
        }""")
        add('새만금 방조제 가림 필터 유지', brg['sm'] is not None and brg['brg'] is not None, brg['sm'])
        add('금강 교량 물빛 가림 유지', brg['river'] is not None, brg['river'])
        set_view(page, 2026, VIEW_ALL)
        sm26 = page.evaluate("() => window.__gunsan.map.getFilter('sm-mask')")
        add('2026년 방조제 필터 연도 적용', sm26 is not None, sm26)

        speeds = []
        for _ in range(3):
            page.click('#btn-speed')
            page.wait_for_timeout(250)
            speeds.append(page.inner_text('#btn-speed'))
        add('속도 3단 순환', set(speeds) == {'1×', '0.5×', '2×'}, speeds)

        # 음악
        page.click('#btn-play')
        page.wait_for_timeout(2200)
        a_play = page.evaluate('window.__gunsan.audio()')
        page.click('#btn-play')
        page.wait_for_timeout(900)
        a_pause = page.evaluate('window.__gunsan.audio()')
        add('음악 재생/정지', a_play['playing'] and not a_pause['playing'],
            {'play': a_play['playing'], 'pause': a_pause['playing'], 'dur': a_play.get('duration')})
        add('음악 길이 30~60초', 30 <= (a_play.get('duration') or 0) <= 60.5, a_play.get('duration'))

        # 4) 휴대폰 경량화 — 모바일 뷰포트에서 확인 (데스크톱 페이지는 닫아 메모리를 비운다)
        page.close()
        mctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True, locale='ko-KR')
        mp = mctx.new_page()
        m_err = []
        mp.on('console', lambda m: m_err.append((m.text or '')[:200]) if m.type == 'error' else None)
        mp.on('pageerror', lambda e: m_err.append('PE:' + str(e)[:200]))
        mp.goto(URL, wait_until='domcontentloaded', timeout=180000)
        mp.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=240000)
        stop_cinema(mp)
        dev = mp.evaluate('window.__gunsan.device()')
        add('휴대폰 pixelRatio 1.25', abs(dev['dpr'] - 1.25) < 1e-6, dev['dpr'])
        add('휴대폰 maxZoom 15.2', abs(dev['maxZoom'] - 15.2) < 1e-6, dev['maxZoom'])
        add('휴대폰 tileCache 6', dev['tileCache'] == 6, dev['tileCache'])
        add('휴대폰 fade 0', dev['fade'] == 0, dev['fade'])
        order_m = mp.evaluate('window.__gunsan.layerOrder()')
        add('휴대폰 옥탑 레이어 없음', 'roof' not in order_m, [l for l in order_m if 'roof' in l])
        add('휴대폰 콘솔 에러 0', not m_err, m_err[:4])
        shot(mp, 'mobile_1930')
        mp.close()

        b.close()

    ok = sum(1 for c in report['checks'] if c['ok'])
    report['score'] = f'{ok}/{len(report["checks"])}'
    json.dump(report, open(os.path.join(QA, f'v11_{TAG}_report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    print(f'\n{ok}/{len(report["checks"])} 통과')
    print('shots:', len(report['shots']))


if __name__ == '__main__':
    main()
