#!/usr/bin/env python3
"""v9 — 매립·간척 구역 경계를 '찰흙 덩어리'가 아닌 자연스러운 갯벌 가장자리로 다듬는다.

v8 의 갯벌 폴리곤(미성평야 등 황무지)은 손으로 그린 매끈한 타원이라, 실제 항공사진 위에서
매끈한 찰흙 덩어리처럼 보였다. v9 는
  · 경계를 80m 간격으로 촘촘히 나눈 뒤 여러 주기의 사인파 잡음으로 **해안선처럼 불규칙하게 흔들고**
  · band 0(코어) · 1(중간) · 2(바깥) 세 겹으로 부풀려 **다중 페더**가 되게 한다(가장자리가 각지지 않는다).
을 적용해 `data/v9_reclamation.geojson` 을 만든다. 속성(id·name·kind·year·mode·band)은 그대로 두어
앱의 시대 로직(applyRec)이 손대지 않고 쓸 수 있게 한다.

usage: python3 scripts/build_v9_reclamation.py
"""
import json
import math
import os

import numpy as np
from shapely.geometry import Polygon, mapping, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

SEG = 0.0007          # 약 70m 간격으로 경계 재표본
AMP = 0.00055         # 잡음 진폭(약 55m)
BANDS = [              # (band, buffer 거리 deg) — 바깥에서 안으로 갈수록 짙어진다
    (3, 0.0026),      # 가장 바깥 약 260m — 아주 옅게
    (2, 0.0014),      # 약 140m
    (1, 0.0006),      # 약 60m
    (0, 0.0),         # 코어
]
CORE_SHRINK = 0.0002  # 코어는 20m 안쪽으로
rng = np.random.default_rng(915)


def wobble(poly, phase):
    """외곽선을 여러 주기 사인파로 흔들어 자연 해안선처럼."""
    ext = list(poly.exterior.coords)
    ring = poly.exterior.segmentize(SEG)
    pts = list(ring.coords)[:-1]
    n = len(pts)
    if n < 8:
        return poly
    out = []
    for i, (x, y) in enumerate(pts):
        t = i / n
        noise = (0.55 * math.sin(2 * math.pi * 3 * t + phase[0])
                 + 0.3 * math.sin(2 * math.pi * 7 * t + phase[1])
                 + 0.15 * math.sin(2 * math.pi * 13 * t + phase[2]))
        px, py = pts[(i - 1) % n]
        nx_, ny_ = pts[(i + 1) % n]
        dx, dy = nx_ - px, ny_ - py
        L = math.hypot(dx, dy) or 1.0
        # 바깥 법선
        ox, oy = dy / L, -dx / L
        d = AMP * noise
        out.append((x + ox * d, y + oy * d))
    try:
        g = Polygon(out)
        if not g.is_valid:
            g = g.buffer(0)
        return g
    except Exception:  # noqa: BLE001
        return poly


def main():
    src = json.load(open(os.path.join(DATA, 'gunsan_reclamation.geojson'), encoding='utf-8'))
    feats = []
    for k, f in enumerate(src['features']):
        p = dict(f['properties'])
        g = shape(f['geometry'])
        poly = g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda x: x.area)
        if poly.area > 2.0e-3:            # 아주 큰 것(새만금)은 잡음 진폭을 줄인다
            amp_save = AMP
        ph = [float(rng.uniform(0, 2 * math.pi)) for _ in range(3)]
        g2 = wobble(poly, ph)
        for band, d in BANDS:
            if band == 0:
                gg = g2.buffer(-CORE_SHRINK, resolution=8)
            elif d == 0:
                gg = g2
            else:
                gg = g2.buffer(d, resolution=8)
            if gg.is_empty:
                continue
            gg = gg.buffer(0)
            if gg.geom_type not in ('Polygon', 'MultiPolygon'):
                continue
            props = dict(p)
            props['band'] = band
            # 좌표 6자리(약 0.1m)로 줄이기
            gj = mapping(gg)
            def rnd(c):
                if isinstance(c[0], (int, float)):
                    return [round(c[0], 5), round(c[1], 5)]
                return [rnd(x) for x in c]
            gj['coordinates'] = rnd(gj['coordinates'])
            feats.append({'type': 'Feature', 'properties': props, 'geometry': gj})
        print(f"  {p.get('id')} {p.get('name')} {p.get('kind')} band=3 "
              f"area={g2.area * 1e2:.2f}", flush=True)

    # 바깥 페더(band 2)가 먼저, 코어(band 0)가 나중에 그려지도록 정렬
    feats.sort(key=lambda f: -f['properties']['band'])
    out = {'type': 'FeatureCollection', 'features': feats}
    path = os.path.join(DATA, 'v9_reclamation.geojson')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('features', len(feats), 'size', os.path.getsize(path) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
