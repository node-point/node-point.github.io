#!/usr/bin/env python3
"""v8 — 표면 타일 색감을 2026년 위성 기준으로 맞춘다.

1899~2009년 화면에 깔리는 표면 타일(논밭 덮개·옛 바다·새만금 갯벌·금강 물)이
2026년 위성 지도와 따로 놀지 않도록, 각 타일이 덮는 자리의 **2026년 위성 픽셀**을 재서
그 색(중앙값)으로 타일의 색을 옮긴다. 결(무늬)은 그대로 두고 색만 옮긴다.

결과: img/v8_field1.png · v8_field2.png · v8_field3.png (논밭)
      img/v8_sea.png (옛 바다) · img/v8_flat.png (새만금 안쪽) · img/v8_river.png (금강)
      data/v8_texture_color.json (측정값 기록)

usage: python3 scripts/build_v8_textures.py
"""
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v8')
Z = 14


def xtile(lon, z):
    return (lon + 180) / 360 * (2 ** z)


def ytile(lat, z):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (2 ** z)


def sat_mosaic():
    """build_v8_forest.py 가 받아 둔 2026 위성 z=14 격자."""
    out = os.path.join(CACHE, 'sat14')
    x0, x1 = int(xtile(126.555, Z)), int(xtile(126.805, Z))
    y0, y1 = int(ytile(36.040, Z)), int(ytile(35.875, Z))
    img = Image.new('RGB', ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(out, f'{Z}_{x}_{y}')
            if os.path.exists(p):
                try:
                    img.paste(Image.open(p).convert('RGB'), ((x - x0) * 256, (y - y0) * 256))
                except Exception:  # noqa: BLE001
                    pass
    return img, (x0, y0)


def mask_of(features, size, geo, kinds=None, prop_filter=None):
    x0, y0 = geo
    im = Image.new('L', size, 0)
    dr = ImageDraw.Draw(im)
    for f in features:
        p = f.get('properties', {})
        if kinds and p.get('kind') not in kinds:
            continue
        if prop_filter and not prop_filter(p):
            continue
        g = f['geometry']
        polys = [g['coordinates']] if g['type'] == 'Polygon' else (g['coordinates'] if g['type'] == 'MultiPolygon' else [])
        for poly in polys:
            pts = [((xtile(lon, Z) - x0) * 256, (ytile(lat, Z) - y0) * 256) for lon, lat in poly[0]]
            if len(pts) > 2:
                dr.polygon(pts, fill=255)
    return np.array(im) > 0


def median_color(a, mask, erode=3):
    from scipy import ndimage as ndi
    m = ndi.binary_erosion(mask, np.ones((erode, erode))) if erode > 1 else mask
    if m.sum() < 500:
        m = mask
    px = a[m]
    lum = px.mean(1)
    lo, hi = np.percentile(lum, 5), np.percentile(lum, 95)
    px = px[(lum >= lo) & (lum <= hi)]
    return np.median(px, 0)


def transfer(tile_path, target, out_path, strength=0.9, keep_contrast=True):
    """타일의 결은 두고 평균 색을 target 으로 옮긴다."""
    im = Image.open(tile_path).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    cur = np.median(a.reshape(-1, 3), 0)
    d = (np.asarray(target, np.float32) - cur) * strength
    out = a + d
    if keep_contrast:
        # 대비는 2026 위성 결에 맞춰 살짝 눌러 준다 (타일이 지나치게 쨍하지 않게)
        m = out.mean(2, keepdims=True)
        out = m + (out - m) * 0.92
    out = np.clip(out, 0, 255).astype('uint8')
    Image.fromarray(out).save(out_path)
    return cur.round(1), np.median(np.asarray(out).reshape(-1, 3), 0).round(1)


def main():
    sat, geo = sat_mosaic()
    a = np.asarray(sat).astype(np.float32)
    size = sat.size
    d_sea = json.load(open(os.path.join(ROOT, 'data', 'v5_sea.geojson'), encoding='utf-8'))
    d_wtr = json.load(open(os.path.join(ROOT, 'data', 'v5_water.geojson'), encoding='utf-8'))
    d_rec = json.load(open(os.path.join(ROOT, 'data', 'gunsan_reclamation.geojson'), encoding='utf-8'))
    d_lu = json.load(open(os.path.join(ROOT, 'data', 'v4_landuse.geojson'), encoding='utf-8'))

    sea = mask_of(d_sea['features'], size, geo)
    water = mask_of(d_wtr['features'], size, geo)
    flat = mask_of(d_rec['features'], size, geo, kinds={'flat'})
    farm = mask_of(d_lu['features'], size, geo, kinds={'farm'})

    report = {}
    report['sea'] = median_color(a, sea).round(1).tolist()
    report['river'] = median_color(a, water).round(1).tolist()
    report['saemangeum_flat'] = median_color(a, flat).round(1).tolist()
    report['farm'] = median_color(a, farm).round(1).tolist()
    print('2026 위성 측정', json.dumps(report, ensure_ascii=False), flush=True)

    # 갯벌: 2026년 실제 갯벌(군산 옥도면 선유도 앞) 표본 톤 #7E8173 을 기준으로, 화면에서 혼자
    # 밝게 뜨지 않도록 한 단계 가라앉힌 값(118,118,105)을 쓴다.
    report['tidal_target'] = [118.0, 118.0, 105.0]
    jobs = [
        ('img/v4_field.png', report['farm'], 'img/v8_field1.png'),
        ('img/v4_field2.png', report['farm'], 'img/v8_field2.png'),
        ('img/v4_field3.png', report['farm'], 'img/v8_field3.png'),
        ('img/v7_sea.png', report['sea'], 'img/v8_sea.png'),
        ('img/v7_flat.png', report['saemangeum_flat'], 'img/v8_flat.png'),
        ('img/v7_tidal.png', report['tidal_target'], 'img/v8_tidal.png'),
    ]
    out_report = {'targets': report, 'tiles': {}}
    for src, target, dst in jobs:
        before, after = transfer(os.path.join(ROOT, src), target, os.path.join(ROOT, dst))
        out_report['tiles'][dst] = {'source': src, 'before': before.tolist(), 'after': after.tolist(),
                                    'target': [round(float(v), 1) for v in target]}
        print(f'  {src} -> {dst}: median {before} -> {after} (target {np.round(target,1)})', flush=True)

    p = os.path.join(ROOT, 'data', 'v8_texture_color.json')
    json.dump(out_report, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('저장:', p)


if __name__ == '__main__':
    main()
