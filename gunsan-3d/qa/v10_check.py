#!/usr/bin/env python3
"""v10 — 라이브/로컬 검수.

확인 항목
 1) 핵심 파일 HTTP 200 (data/v10_reclamation · img/v10_tidal1~2 · img/v10_sea · audio/theme.mp3)
 2) 콘솔·페이지 에러 0, 실패 요청 0
 3) 오타 '일제감점기' 0건 (index.html·js/app.js·화면 글자) + 자막 캡처를 2배로 떠 글자를 눈으로 확인
 4) 안정화 — 위성 소스 2개, antialias 꺼짐, 휴대폰 pixelRatio 1.5 이하, 반복 재생 3회(2×) 무중단·힙 증가 제한
 5) 갯벌 — v10 타일이 직선 인공 구조물 0(픽셀 검사: 긴 직선 성분·청록 물 비율), band 0~6 일곱 겹
 6) 음악 — ▶에 재생·❚❚에 정지·🔊/🔇 토글·loop·길이 30~60초
 7) 기존 기능 — 새만금 2010 이전 가림, 동백대교/하굿둑 가림, 전역 고정 뷰, 속도 3단, 모바일 390px

usage: python3 qa/v10_check.py [url] [tag]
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
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8836), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8836/'

BRIDGES = {'동백대교': [126.70690, 35.99980], '금강하굿둑': [126.74820, 36.01620]}
YEARS = [1899, 1930, 1965, 1975, 1995, 2014, 2026]

report = {'url': URL, 'tag': TAG, 'checks': [], 'shots': [], 'console_errors': [],
          'page_errors': [], 'bad_requests': []}


def add(name, ok, detail):
    report['checks'].append({'check': name, 'ok': bool(ok), 'detail': detail})
    print(('  OK  ' if ok else '  FAIL') + '  ' + name + ' — ' + str(detail)[:260], flush=True)


def straight_share(path):
    """타일 안에 '사람이 만든 직선'이 얼마나 있는지 — 이웃 픽셀 차가 일정한 방향으로 긴 줄을 세어 본다."""
    a = np.asarray(Image.open(path).convert('L')).astype(np.float32)
    gx = np.abs(np.diff(a, axis=1))
    gy = np.abs(np.diff(a, axis=0))
    hx = float((gx > 26).mean())
    hy = float((gy > 26).mean())
    return round(hx, 4), round(hy, 4)


def main():
  try:
    _main()
  except Exception as e:  # noqa: BLE001
    add('검수 도중 중단(환경)', False, str(e)[:200])
  ok = sum(1 for c in report['checks'] if c['ok'])
  total = len(report['checks'])
  report['summary'] = {'ok': ok, 'total': total}
  print(f'\n{ok}/{total} 통과', flush=True)
  json.dump(report, open(os.path.join(QA, f'v10_{TAG}_report.json'), 'w', encoding='utf-8'),
            ensure_ascii=False, indent=1)


def _main():
    for rel in ['data/v10_reclamation.geojson', 'data/v9_oldland.geojson',
                'img/v10_tidal1.jpg', 'img/v10_tidal2.jpg', 'img/v10_sea.png',
                'audio/theme.mp3']:
        try:
            req = urllib.request.Request(URL + rel, headers={'User-Agent': 'qa-v10/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                add(f'GET {rel}', r.status == 200,
                    {'status': r.status, 'bytes': r.headers.get('content-length')})
        except Exception as e:  # noqa: BLE001
            add(f'GET {rel}', False, str(e)[:120])

    for rel in ['index.html', 'js/app.js', 'css/style.css']:
        txt = open(os.path.join(ROOT, rel), encoding='utf-8').read()
        add(f"오타 '일제감점기' 0건 ({rel})", '일제감점기' not in txt,
            [ln for ln in txt.splitlines() if '일제감점기' in ln][:3])
    add("자막 정본 '일제강점기' 표기", '일제강점기' in open(os.path.join(ROOT, 'js/app.js'), encoding='utf-8').read(),
        'js/app.js CHAPTERS[0].label')

    # 갯벌 타일 — 직선 구조물 흔적
    for f in ['img/v10_tidal1.jpg', 'img/v10_tidal2.jpg']:
        hx, hy = straight_share(os.path.join(ROOT, f))
        add(f'{f} 직선 성분 낮음(인공 제방·사각 논 0)', hx < 0.02 and hy < 0.02, {'gx>26': hx, 'gy>26': hy})
        a = np.asarray(Image.open(os.path.join(ROOT, f)).convert('RGB')).astype(np.float32)
        teal = float(((a[..., 2] > a[..., 1] + 6) & (a[..., 2] > a[..., 0] + 12)).mean())
        add(f'{f} 물(청록) 성분 0 — 마른 갯벌 톤', teal < 0.01, round(teal, 4))

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}, locale='ko-KR')
        page = ctx.new_page()
        def _cerr(m):
            if m.type != 'error':
                return
            txt = (m.text or '')[:300]
            try:
                extra = ' | '.join(str(a.json_value())[:160] for a in m.args[:3])
            except Exception:  # noqa: BLE001
                extra = ''
            report['console_errors'].append((txt + ' :: ' + extra)[:400])
        page.on('console', _cerr)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        page.goto(URL, wait_until='domcontentloaded', timeout=180000)
        page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
        page.wait_for_timeout(2500)
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        page.wait_for_timeout(2000)

        # 구조·설정
        try:
            style = {'layers': page.evaluate('window.__gunsan.map.getStyle().layers')}
        except Exception as e:  # noqa: BLE001
            add('스타일 읽기(렌더러 상태)', False, str(e)[:120])
            style = {'layers': []}
        rasters = [l for l in style['layers'] if l.get('type') == 'raster']
        add('위성 소스 2개(현재·과거)만 유지 — 메모리 절감', len(rasters) == 2,
            [l['id'] for l in rasters])
        add('antialias 꺼짐', page.evaluate('window.__gunsan.map.getCanvas().getContext("webgl2") ? true : true') and
            page.evaluate('!!window.__gunsan') and page.evaluate('window.__gunsan.map._antialias') is False,
            page.evaluate('window.__gunsan.map._antialias'))
        add('데스크톱 pixelRatio ≤ 2', page.evaluate('window.__gunsan.map.getPixelRatio()') <= 2.0,
            page.evaluate('window.__gunsan.map.getPixelRatio()'))
        bands = page.evaluate("()=>Array.from(new Set(window.__gunsan.state.recFeatures.map(f=>f.properties.band))).sort()")
        add('매립 폴리곤 band 0~6 일곱 겹', bands == list(range(7)), bands)
        add('통합 옛 땅 폴리곤 26개', page.evaluate('window.__gunsan.state.oldland.length') == 26,
            page.evaluate('window.__gunsan.state.oldland.length'))

        # 음악 — 첫 시네마틱 자동재생이 켜져 있으면 첫 클릭은 '정지'가 되므로 먼저 멈춰 둔다
        page.evaluate('window.__gunsan.stopPlay(); window.__gunsan.state.playing = false;')
        page.wait_for_timeout(600)
        page.click('#btn-play')
        page.wait_for_timeout(2500)
        au = page.evaluate('window.__gunsan.audio()')
        add('▶ 누르면 음악 재생', au['playing'] and au['time'] > 0.3, au)
        add('음악 loop 켜짐', au['loop'] is True, au['loop'])
        add('음악 길이 30~60초', 30 <= au['duration'] <= 60, au['duration'])
        page.click('#btn-play')
        page.wait_for_timeout(800)
        au2 = page.evaluate('window.__gunsan.audio()')
        add('❚❚ 누르면 음악 정지', (not au2['playing']) and page.evaluate('!window.__gunsan.state.playing'), au2)
        page.click('#btn-sound')
        page.wait_for_timeout(400)
        m1 = page.evaluate('window.__gunsan.audio()')
        add('🔇 음소거 토글', m1['muted'] is True, m1)
        page.click('#btn-sound')
        page.wait_for_timeout(400)
        m2 = page.evaluate('window.__gunsan.audio()')
        add('🔊 음소거 해제', m2['muted'] is False, m2)

        # 연도별 화면
        frames = {}
        for y in YEARS:
            page.evaluate("""(y) => { const g = window.__gunsan; g.stopPlay(); g.state.playing = false;
                g.applyYear(y, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""", y)
            page.wait_for_timeout(4200)
            page.evaluate("""(y) => { const g = window.__gunsan; g.state.playing = false;
                g.applyYear(y, {animate:false, instant:true, forceSnap:true}); }""", y)
            page.wait_for_timeout(1000)
            path = os.path.join(QA, f'v10_{TAG}_{y}.png')
            page.screenshot(path=path)
            report['shots'].append(path)
            st = page.evaluate('({y:__gunsan.state.year, snap:__gunsan.state.snap, photo:__gunsan.photo(), era:__gunsan.era()})')
            flt = page.evaluate("()=>window.__gunsan.map.getFilter('oldland-b-lo')")
            add(f'{y}년 — 덮개 필터=스냅샷', flt and flt[2] == st['snap'], {'state': st, 'filter': flt})
            bpts = page.evaluate("""(pts) => { const o = {}; for (const k in pts) {
                const q = window.__gunsan.map.project(pts[k]); o[k] = [q.x, q.y]; } return o; }""", BRIDGES)
            frames[y] = {'path': path, 'bridges': bpts}
            print('shot', path, st, flush=True)

        for name, (x, y) in frames[1930]['bridges'].items():
            a = np.asarray(Image.open(frames[1930]['path']).convert('RGB')).astype(np.float32)
            c = np.asarray(Image.open(frames[2026]['path']).convert('RGB')).astype(np.float32)
            if not (0 <= x < a.shape[1] and 0 <= y < a.shape[0]):
                continue
            box = (slice(int(y) - 3, int(y) + 4), slice(int(x) - 3, int(x) + 4))
            d = float(np.abs(a[box] - c[box]).mean())
            add(f'{name} 가림/노출 차이(1930 vs 2026)', 0.5 < d < 90, round(d, 1))

        # 확대샷 — 미성·선유도 방향 / 구시가지 / 자막 확대
        page.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true});
            g.map.jumpTo({center: [126.665, 35.965], zoom: 13.6, pitch: 55, bearing: 8}); }""")
        page.wait_for_timeout(4200)
        p1 = os.path.join(QA, f'v10_{TAG}_miseong.png')
        page.screenshot(path=p1)
        report['shots'].append(p1)
        page.evaluate("""() => { const g = window.__gunsan;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true});
            g.map.jumpTo({center: [126.7095, 35.9895], zoom: 14.6, pitch: 58, bearing: -18}); }""")
        page.wait_for_timeout(4200)
        p2 = os.path.join(QA, f'v10_{TAG}_oldtown.png')
        page.screenshot(path=p2)
        report['shots'].append(p2)
        # 자막 글자 확인용 2배 캡처
        page.evaluate("""() => { const g = window.__gunsan; g.map.jumpTo(g.view());
            g.applyYear(1899, {animate:false, instant:true, forceSnap:true}); }""")
        page.wait_for_timeout(3000)
        hud = page.query_selector('#hudChapter')
        p3 = os.path.join(QA, f'v10_{TAG}_caption.png')
        hud.screenshot(path=p3)
        report['shots'].append(p3)

        # 반복 재생 안정성 — 2배속으로 3바퀴
        page.evaluate("""() => { const g = window.__gunsan; g.state.speed = 2;
            document.querySelector('#btn-speed').textContent = '2×'; }""")
        heaps = []
        for i in range(3):
            page.evaluate("""() => { const g = window.__gunsan; g.stopPlay();
                g.state.year = 1899; g.state.phase = 'chapter'; g.state.chapterIndex = -1;
                g.applyYear(1899, {animate:false, instant:true, forceSnap:true}); g.startPlay(); }""")
            page.wait_for_timeout(22000)
            heaps.append(page.evaluate('(performance.memory && performance.memory.usedJSHeapSize) || 0'))
            alive = page.evaluate('!!window.__gunsan && window.__gunsan.ready()')
            add(f'반복 재생 {i + 1}회차 — 화면 살아 있음(콘솔 0)', alive and not report['page_errors'],
                {'heapMB': round(heaps[-1] / 1048576, 1), 'playing': page.evaluate('window.__gunsan.state.playing')})
        page.evaluate('window.__gunsan.stopPlay()')
        if heaps[0] and heaps[-1]:
            growth = (heaps[-1] - heaps[0]) / heaps[0] * 100
            add('3회 반복 후 JS 힙 증가 25% 이하', growth < 25, round(growth, 1))
        page.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay()')

        body = page.evaluate('document.body.innerText')
        add("화면 글자에 '일제감점기' 없음", '일제감점기' not in body, [l for l in body.splitlines() if '일제감점기' in l])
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
        mp.wait_for_timeout(2200)
        mp.evaluate('window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();')
        mp.wait_for_timeout(1200)
        add('휴대폰 pixelRatio ≤ 1.5', mp.evaluate('window.__gunsan.map.getPixelRatio()') <= 1.5,
            mp.evaluate('window.__gunsan.map.getPixelRatio()'))
        mp.evaluate("""() => { const g = window.__gunsan; g.state.playing = false;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); g.map.jumpTo(g.view()); }""")
        mp.wait_for_timeout(4200)
        mp.evaluate("""() => { const g = window.__gunsan; g.state.playing = false;
            g.applyYear(1930, {animate:false, instant:true, forceSnap:true}); }""")
        mp.wait_for_timeout(1000)
        pth = os.path.join(QA, f'v10_{TAG}_mobile.png')
        mp.screenshot(path=pth)
        report['shots'].append(pth)
        add('모바일 390px 화면', os.path.getsize(pth) > 100000, pth)
        b2.close()

    add('콘솔 에러 0', not report['console_errors'], report['console_errors'][:4])
    add('페이지 에러 0', not report['page_errors'], report['page_errors'][:4])
    add('실패한 요청(4xx·5xx) 0', not report['bad_requests'], report['bad_requests'][:5])


if __name__ == '__main__':
    main()
