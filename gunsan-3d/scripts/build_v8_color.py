#!/usr/bin/env python3
"""v8 — 2026년 위성 기준 색감 통일: 위성 소스(2014~2026 Wayback 7개 + 최신)별 색 보정값 계산

2026년 최신 위성(sat-cur)을 기준으로 삼고, 같은 지역의 과거 Wayback 타일(z=13)을 받아
밝기·대비·채도·색조 통계를 맞춘다. 계산은 MapLibre 의 raster 셰이더와 같은 순서
(색조 회전 → 채도 → 대비 → 밝기 범위)로 재현한다.

결과: data/v8_photo_adjust.json  (+ app.js 에 붙일 JS 블록을 화면에 출력)

usage: python3 scripts/build_v8_color.py
"""
import io
import json
import math
import os
import sys
import time
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v8', 'color')
TILE_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
TILE_WB = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{id}/{z}/{y}/{x}'
UA = {'User-Agent': 'gunsan-timemap-v8/1.0 (local build)'}

WAYBACK = [(2014, 31144), (2015, 11952), (2017, 14765), (2019, 12576),
           (2021, 48376), (2023, 25982), (2025, 48925)]
Z = 13
# 비교 범위 — 바다·새만금을 뺀 시가지·농지·구릉
LON0, LON1 = 126.60, 126.785
LAT0, LAT1 = 35.905, 36.015


def xtile(lon, z):
    return (lon + 180) / 360 * (2 ** z)


def ytile(lat, z):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (2 ** z)


def fetch(src_key, url_tpl, ident=None):
    out = os.path.join(CACHE, src_key)
    os.makedirs(out, exist_ok=True)
    x0, x1 = int(xtile(LON0, Z)), int(xtile(LON1, Z))
    y0, y1 = int(ytile(LAT1, Z)), int(ytile(LAT0, Z))
    got = 0
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(out, f'{Z}_{x}_{y}.jpg')
            if os.path.exists(p) and os.path.getsize(p) > 1500:
                continue
            url = url_tpl.format(z=Z, y=y, x=x, id=ident)
            for _ in range(3):
                try:
                    req = urllib.request.Request(url, headers=UA)
                    d = urllib.request.urlopen(req, timeout=40).read()
                    if len(d) > 600:
                        open(p, 'wb').write(d)
                        got += 1
                        break
                except Exception as e:  # noqa: BLE001
                    print('   retry', src_key, x, y, e, flush=True)
                    time.sleep(2)
            time.sleep(0.12)
    img = Image.new('RGB', ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(out, f'{Z}_{x}_{y}.jpg')
            if os.path.exists(p):
                try:
                    img.paste(Image.open(p).convert('RGB'), ((x - x0) * 256, (y - y0) * 256))
                except Exception:  # noqa: BLE001
                    pass
    print(f'   {src_key}: {got} new tiles', flush=True)
    return img, (Z, x0, y0)


def land_mask(geo, size):
    z, x0, y0 = geo
    masks = []
    for name in ('v5_sea.geojson', 'v5_water.geojson'):
        d = json.load(open(os.path.join(ROOT, 'data', name), encoding='utf-8'))
        im = Image.new('L', size, 0)
        dr = ImageDraw.Draw(im)
        for f in d['features']:
            g = f['geometry']
            polys = [g['coordinates']] if g['type'] == 'Polygon' else (g['coordinates'] if g['type'] == 'MultiPolygon' else [])
            for poly in polys:
                pts = [((xtile(lon, z) - x0) * 256, (ytile(lat, z) - y0) * 256) for lon, lat in poly[0]]
                if len(pts) > 2:
                    dr.polygon(pts, fill=255)
        masks.append(np.array(im) > 0)
    return ~(masks[0] | masks[1])


def hue_weights(deg):
    t = math.radians(deg)
    s, c = math.sin(t), math.cos(t)
    return np.array([(2 * c + 1) / 3, (-math.sqrt(3) * s - c + 1) / 3, (math.sqrt(3) * s - c + 1) / 3], np.float32)


def apply_shader(rgb, p):
    """MapLibre raster 셰이더와 같은 순서로 색을 바꾼다."""
    bmin, bmax, con, sat, hue = p
    w = hue_weights(hue)
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    avg = (r + g + b) / 3.0
    out = np.stack([w[0] * r + w[1] * g + w[2] * b,
                    w[2] * r + w[0] * g + w[1] * b,
                    w[1] * r + w[2] * g + w[0] * b], axis=1)
    f_sat = (1 - 1 / (1.001 - sat)) if sat > 0 else -sat
    out = out + (avg[:, None] - out) * f_sat
    f_con = (1 / (1 - con)) if con > 0 else (1 + con)
    out = (out - 0.5) * f_con + 0.5
    out = bmin + out * (bmax - bmin)
    return np.clip(out, 0, 1)


def stats(rgb):
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    return np.concatenate([
        rgb.mean(0),
        rgb.std(0),
        [(rgb[:, 0] - rgb[:, 1]).mean(), (rgb[:, 1] - rgb[:, 2]).mean(), (rgb[:, 0] - rgb[:, 2]).mean()],
        [lum.std()],
    ])


# 화면을 뿌옇게 만드는 과보정을 막기 위해, 채널별 평균(밝기)보다 색온도(채널 간 차이)에 무게를 둔다.
WEIGHTS = np.array([0.8, 0.8, 0.8,   # 채널 평균
                    0.15, 0.15, 0.15,  # 채널 표준편차(자료 내용 차이가 커서 약하게)
                    2.6, 2.6, 2.0,   # 채널 간 차이(색온도)
                    0.2])


BOUNDS = [(0.0, 0.05), (0.95, 1.0), (-0.06, 0.10), (-0.30, 0.30), (-40.0, 40.0)]


def fit(src_rgb, tgt_stats, guess=(0.02, 0.96, 0.03, 0.10, 0.0)):
    """채널 평균·표준편차·색온도가 2026년 값과 같아지는 보정값을 찾는다.
    값이 크게 튀면 화면이 뭉개지므로(MapLibre paint 는 brightness 0~1) 범위를 좁게 두고,
    보정량 자체에 약한 벌점을 준다."""
    from scipy.optimize import minimize

    def cost(p):
        s = stats(apply_shader(src_rgb, p))
        err = (((s - tgt_stats) * WEIGHTS) ** 2).sum()
        reg = 0.02 * (p[2] ** 2 + p[3] ** 2 + (p[4] / 20.0) ** 2 + (p[1] - p[0] - 0.97) ** 2)
        return float(err + reg)

    best = None
    for start in (guess, (0.0, 1.0, 0.0, 0.0, 0.0), (0.05, 0.92, 0.10, 0.25, 0.0)):
        r = minimize(cost, np.array(start, float), method='L-BFGS-B', bounds=BOUNDS,
                     options={'maxiter': 900})
        if best is None or r.fun < best.fun:
            best = r
    p = best.x
    return [round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]), 3),
            round(float(p[3]), 3), round(float(p[4]), 1)], float(best.fun)


def main():
    os.makedirs(CACHE, exist_ok=True)
    print('1) 위성 소스 타일(z=13) 수집', flush=True)
    cur, geo = fetch('sat-cur', TILE_SAT)
    lm = land_mask(geo, cur.size)
    W, H = cur.size
    rng = np.random.default_rng(3)
    ys = rng.integers(0, H, 260000)
    xs = rng.integers(0, W, 260000)
    keep = lm[ys, xs]
    ys, xs = ys[keep][:120000], xs[keep][:120000]
    cur_rgb = (np.asarray(cur).astype(np.float32)[ys, xs] / 255.0)
    tgt = stats(cur_rgb)
    print(f'   기준(2026) 픽셀 {len(cur_rgb):,}개, mean RGB {(tgt[:3] * 255).round(1)}', flush=True)

    out = {'sat-cur': {'params': [0.0, 1.0, 0.0, 0.0, 0.0], 'cost': 0.0,
                       'mean_rgb': [round(float(v) * 255, 1) for v in cur_rgb.mean(0)]}}
    print('2) 연도별 보정값 계산', flush=True)
    for year, ident in WAYBACK:
        try:
            img, _ = fetch(f'sat-wb{year}', TILE_WB, ident)
            rgb = (np.asarray(img).astype(np.float32)[ys, xs] / 255.0)
        except Exception as e:  # noqa: BLE001
            print('   skip', year, e)
            continue
        params, cost = fit(rgb, tgt)
        got = stats(apply_shader(rgb, params))
        out[f'sat-wb{year}'] = {
            'params': params, 'cost': round(cost, 4),
            'mean_rgb_before': [round(float(v) * 255, 1) for v in rgb.mean(0)],
            'mean_rgb_after': [round(float(v) * 255, 1) for v in got[:3]],
        }
        print(f'   {year}: bmin {params[0]} bmax {params[1]} con {params[2]} sat {params[3]} hue {params[4]}'
              f' | before {(rgb.mean(0) * 255).round(1)} -> after {(got[:3] * 255).round(1)}'
              f' (ref {(cur_rgb.mean(0) * 255).round(1)}) cost {cost:.3f}', flush=True)

    p = os.path.join(ROOT, 'data', 'v8_photo_adjust.json')
    json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('\n3) 저장:', p, flush=True)
    print('\n/* app.js 에 붙일 값 */')
    lines = ['const PHOTO_ADJUST = {']
    for k, v in out.items():
        pr = v['params']
        lines.append(f"  '{k}': {{ sat: {pr[3]}, con: {pr[2]}, bmin: {pr[0]}, bmax: {pr[1]}, hue: {pr[4]} }},")
    lines.append('};')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
