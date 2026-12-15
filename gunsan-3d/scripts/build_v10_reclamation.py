#!/usr/bin/env python3
"""v10 — 매립·간척 구역 경계를 계단 없이 자연 해안선처럼.

v9 은 band 0·1·2·3 네 겹으로 경계를 부풀렸는데, 화면에서 보면 네 겹의 딱지가
'계단 4겹'으로 그대로 보였다(특히 좌측 검은 바다 경계). v10 은
  · 외곽선을 35m 간격으로 다시 나누고 **여러 파장의 잡음으로 흔들어** 해안선처럼 불규칙하게 만들고,
  · Chaikin 스무딩으로 각진 꼭짓점을 없애고(직선 마디 제거),
  · band 를 7겹으로 늘려 바깥으로 갈수록 아주 조금씩 옅어지게 한다(겹 사이 차이를 0.10 이하로).
속성(id·name·kind·year·mode·band)은 그대로 두어 앱의 시대 로직(applyRec)이 그대로 쓴다.

usage: python3 scripts/build_v10_reclamation.py
"""
import json
import math
import os

import numpy as np
from shapely.geometry import Polygon, mapping, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

SEG = 0.00055                    # 약 60m 간격 재표본
BANDS = [                        # (band, buffer 거리 deg) — 바깥 → 안
    (6, 0.0062),                 # 약 620m
    (5, 0.0042),                 # 약 420m
    (4, 0.0028),                 # 약 280m
    (3, 0.0018),                 # 약 180m
    (2, 0.0011),                 # 약 110m
    (1, 0.0005),                 # 약 50m
    (0, 0.0),                    # 코어
]
CORE_SHRINK = 0.00008
rng = np.random.default_rng(1015)


def wobble(poly, amp_mul=1.0):
    """외곽선을 여러 파장의 잡음으로 흔든다 — 직선 마디가 남지 않게. 진폭은 지역 크기에 비례."""
    ring = poly.exterior.segmentize(SEG)
    pts = list(ring.coords)[:-1]
    n = len(pts)
    if n < 12:
        return poly
    area_scale = min(1.0, math.sqrt(poly.area) / 0.05)      # 큰 폴리곤일수록 진폭 크게
    amp = 0.00045 * (0.55 + 0.75 * area_scale) * amp_mul
    ph = [rng.uniform(0, 2 * math.pi) for _ in range(4)]
    out = []
    for i, (x, y) in enumerate(pts):
        t = i / n
        noise = (0.34 * math.sin(2 * math.pi * 2 * t + ph[0])
                 + 0.26 * math.sin(2 * math.pi * 5 * t + ph[1])
                 + 0.22 * math.sin(2 * math.pi * 11 * t + ph[2])
                 + 0.18 * math.sin(2 * math.pi * 23 * t + ph[3]))
        px, py = pts[(i - 1) % n]
        nx_, ny_ = pts[(i + 1) % n]
        dx, dy = nx_ - px, ny_ - py
        L = math.hypot(dx, dy) or 1.0
        ox, oy = dy / L, -dx / L
        d = amp * noise
        out.append((x + ox * d, y + oy * d))
    try:
        g = Polygon(out)
        if not g.is_valid:
            g = g.buffer(0)
        return g
    except Exception:  # noqa: BLE001
        return poly


def chaikin(poly, it=2):
    """모서리를 깎아 곡선으로 — 각진 마디(계단처럼 보이는 꼭짓점)를 없앤다."""
    g = poly
    for _ in range(it):
        if g.geom_type != 'Polygon':
            break
        pts = list(g.exterior.coords)[:-1]
        out = []
        n = len(pts)
        for i in range(n):
            p, q = pts[i], pts[(i + 1) % n]
            out.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
            out.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
        try:
            gg = Polygon(out)
            g = gg if gg.is_valid else gg.buffer(0)
        except Exception:  # noqa: BLE001
            break
    return g


def rnd(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 5), round(c[1], 5)]
    return [rnd(x) for x in c]


def main():
    src = json.load(open(os.path.join(DATA, 'gunsan_reclamation.geojson'), encoding='utf-8'))
    feats = []
    for f in src['features']:
        p = dict(f['properties'])
        g = shape(f['geometry'])
        poly = g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda x: x.area)
        g2 = chaikin(wobble(poly), 1)
        for band, d in BANDS:
            gg = g2.buffer(-CORE_SHRINK, resolution=16) if band == 0 else g2.buffer(d, resolution=16)
            if gg.is_empty:
                continue
            gg = gg.buffer(0)
            # v10.1 — 겹마다 다른 잡음으로 조금씩 흔든다. 겹선이 평행한 등고선처럼 보이지 않고,
            #   실제 조간대의 물때 경계처럼 들쭉날쭉해진다.
            if band > 0:
                try:
                    gg = chaikin(wobble(gg, 1.5), 1)
                except Exception:  # noqa: BLE001
                    pass
            gg = gg.buffer(0).simplify(0.00006, preserve_topology=True)
            if gg.geom_type not in ('Polygon', 'MultiPolygon'):
                continue
            props = dict(p)
            props['band'] = band
            gj = mapping(gg)
            gj['coordinates'] = rnd(gj['coordinates'])
            feats.append({'type': 'Feature', 'properties': props, 'geometry': gj})
    feats.sort(key=lambda f: -f['properties']['band'])     # 바깥 → 안 순서로 그린다
    out = {'type': 'FeatureCollection', 'features': feats}
    path = os.path.join(DATA, 'v10_reclamation.geojson')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('features', len(feats), 'size', os.path.getsize(path) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
