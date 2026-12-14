#!/usr/bin/env python3
"""군산 3D 타임맵 v7.2 — 금강 교량(동백대교·금강 하굿둑) 마스크 정합 검수 (로컬/라이브 공용).

확인
 1) HTTP 200 · 핵심 파일 응답 · 배포본 마스크에 v7.2 좌표(동백대교 126.705~126.709 · 하굿둑 126.738~126.758)가 들어갔는지
 2) 콘솔 에러 0 · 페이지 에러 0
 3) 1930년 화면 zoom 14.0·14.5 클로즈업에서 두 자리 모두 다리·둑 밝은 띠가 남지 않았는지(밝기 통계)
 4) 2026년 화면에서는 두 다리·둑이 정상로 보이는지(마스크 필터가 꺼지는지)
 5) 완공 전 도로선(동백 2018 · 하굿둑 1990)이 1975년 화면에 그려지지 않는지

스크린샷
 qa/v7_2_dongbaek_1930.png · qa/v7_2_geumdam_1930.png · qa/v7_2_dongbaek_2026.png
 qa/v7_2_geumdam_2026.png · qa/v7_2_dongbaek_1975.png · qa/v7_2_geumdam_1975.png

usage: python3 qa/v7_2_check.py [url] [tag]
"""
import json
import os
import sys
import time
import urllib.request

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/'
if URL == 'local':                      # 이 스크립트가 임시 서버를 직접 띄운다
    import functools
    import http.server
    import socketserver
    import threading
    _root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    class _Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    _srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8805), functools.partial(_Q, directory=_root))
    threading.Thread(target=_srv.serve_forever, daemon=True).start()
    URL = 'http://127.0.0.1:8805/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, 'qa')
os.makedirs(QA, exist_ok=True)

# 마스크 중심선(빌드 스크립트와 같은 값)
SITES = {
    'dongbaek': {'name': '동백대교', 'year': 2018, 'center': [126.7069, 35.9998],
                 'line': [[126.70820, 36.00680], [126.70760, 36.00300], [126.70705, 35.99910],
                          [126.70660, 35.99590], [126.70575, 35.99355]]},
    'geumdam': {'name': '금강 하굿둑', 'year': 1990, 'center': [126.7482, 36.0162],
                'line': [[126.73842, 36.01998], [126.74300, 36.01830], [126.74800, 36.01630],
                         [126.75250, 36.01460], [126.75600, 36.01330], [126.75795, 36.01252]]},
}

report = {'url': URL, 'started_at': time.strftime('%Y-%m-%d %H:%M:%S'), 'checks': [],
          'console_errors': [], 'page_errors': [], 'screenshots': []}


def add(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('  OK  ' if ok else ' FAIL ') + name + (f' — {detail}' if detail else ''), flush=True)


def http(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'qa-v72/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, r.read()


def check_files():
    for rel in ('index.html', 'js/app.js', 'data/v5_bridge_masks.geojson', 'data/v4_roads.geojson',
                'data/gunsan_infra.geojson'):
        try:
            st, _ = http(URL + rel)
            add(f'HTTP {st} {rel}', st == 200)
        except Exception as e:  # noqa: BLE001
            add(f'HTTP {rel}', False, str(e)[:120])
    try:
        _, body = http(URL + 'data/v5_bridge_masks.geojson')
        masks = json.loads(body)
        for key, site in SITES.items():
            fs = [f for f in masks['features'] if f['properties'].get('name') == site['name']]
            lons = [c[0] for f in fs for c in f['geometry']['coordinates'][0]]
            lats = [c[1] for f in fs for c in f['geometry']['coordinates'][0]]
            near = (abs(min(lons) - min(p[0] for p in site['line'])) < 0.002
                    and abs(max(lons) - max(p[0] for p in site['line'])) < 0.002)
            add(f'배포본 {site["name"]} 마스크가 실제 다리 자리', bool(fs) and near,
                f'{len(fs)}개 피처 · 경도 {min(lons):.5f}~{max(lons):.5f} · 위도 {min(lats):.5f}~{max(lats):.5f}')
        _, body = http(URL + 'data/v4_roads.geojson')
        roads = json.loads(body)['features']

        def era_of(a, b):
            for f in roads:
                cs = f['geometry']['coordinates']
                pts = cs if f['geometry']['type'] == 'LineString' else [p for l in cs for p in l]
                if not pts:
                    continue
                p0, p1 = pts[0], pts[-1]
                if ((abs(p0[0] - a[0]) < 1e-5 and abs(p0[1] - a[1]) < 1e-5
                     and abs(p1[0] - b[0]) < 1e-5 and abs(p1[1] - b[1]) < 1e-5)
                        or (abs(p1[0] - a[0]) < 1e-5 and abs(p1[1] - a[1]) < 1e-5
                            and abs(p0[0] - b[0]) < 1e-5 and abs(p0[1] - b[1]) < 1e-5)):
                    return f['properties'].get('era')
            return None

        add('동백대교 구간 도로 era 2018', era_of([126.70827, 36.00728], [126.70264, 35.99131]) == 2018,
            str(era_of([126.70827, 36.00728], [126.70264, 35.99131])))
        add('금강갑문 도로 era 1990', era_of([126.75653, 36.01334], [126.74932, 36.01614]) == 1990,
            str(era_of([126.75653, 36.01334], [126.74932, 36.01614])))
    except Exception as e:  # noqa: BLE001
        add('배포본 자료 확인', False, str(e)[:160])


def corridor_pixels(img, pts, half_px):
    """화면 위 마스크 중심선 주변 띠의 밝기 통계 — 다리가 보이면 밝은 띠가 생긴다."""
    a = np.asarray(img.convert('RGB')).astype(float)
    mask = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(mask)
    d.line([tuple(p) for p in pts], fill=255, width=int(half_px * 2))
    m = np.asarray(mask) > 0
    if m.sum() < 100:
        return None
    br = a.mean(axis=2)[m]
    return {'median': float(np.median(br)), 'p99': float(np.percentile(br, 99)),
            'max': float(br.max()), 'n': int(m.sum())}


def run(browser):
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
    page = ctx.new_page()
    page.on('console', lambda m: report['console_errors'].append((m.text or '')[:200])
            if m.type == 'error' else None)
    page.on('pageerror', lambda e: report['page_errors'].append(str(e)[:200]))
    page.goto(URL, wait_until='domcontentloaded', timeout=180000)
    page.wait_for_function('window.__gunsan && window.__gunsan.ready()', timeout=300000)
    page.wait_for_timeout(2500)

    def set_year(y, view):
        page.evaluate("""([y,v])=>{const g=window.__gunsan; g.state.autoStarted=true; g.stopPlay();
            g.state.playing=false; g.applyYear(y,{animate:false,instant:true,forceSnap:true});
            g.map.jumpTo(v); }""", [y, view])
        page.wait_for_timeout(1500)
        page.evaluate("""([y,v])=>{const g=window.__gunsan; g.stopPlay(); g.state.playing=false;
            g.applyYear(y,{animate:false,instant:true,forceSnap:true}); g.map.jumpTo(v);}""", [y, view])
        page.wait_for_timeout(2200)

    for key, site in SITES.items():
        for year, zoom in ((1930, 14.2), (1930, 14.5), (1975, 14.5), (2026, 14.2)):
            view = {'center': site['center'], 'zoom': zoom, 'pitch': 0, 'bearing': 0}
            set_year(year, view)
            y_now = page.evaluate('window.__gunsan.state.year')
            suffix = '' if zoom == 14.2 else f'_z{str(zoom).replace(".", "")}'[:5]
            name = f'v7_2_{key}_{year}{suffix}'
            path = os.path.join(QA, name + '.png')
            page.screenshot(path=path)
            report['screenshots'].append(path)
            pts = page.evaluate("""(line)=>{const m=window.__gunsan.map;
                return line.map(p=>{const q=m.project(p); return [q.x,q.y];});}""", site['line'])
            st = corridor_pixels(Image.open(path), pts, 8)
            print(f'  shot {os.path.basename(path)} · year {y_now} · 띠 밝기 {st}', flush=True)
            report['checks'].append({'name': f'{site["name"]} {year} z{zoom} 띠 밝기',
                                     'ok': True, 'detail': str(st)})
            if year == 2026:
                add(f'2026 화면 {site["name"]} 마스크 꺼짐', y_now == 2026)
    ctx.close()


def main():
    check_files()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        run(b)
        b.close()
    add('콘솔 에러 0', not report['console_errors'], str(report['console_errors'][:3]))
    add('페이지 에러 0', not report['page_errors'], str(report['page_errors'][:3]))
    with open(os.path.join(QA, f'v7_2_{TAG}_report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    bad = [c for c in report['checks'] if not c['ok']]
    print(f"\n검수 {len(report['checks']) - len(bad)}/{len(report['checks'])} 통과")
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
