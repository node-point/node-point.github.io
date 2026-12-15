#!/usr/bin/env python3
"""v8 — 2026년 위성 기준 '산·숲' 레이어 만들기 (v8_forest)

1) 2026년 위성(sat-cur, Esri World Imagery) z=14 타일과 Terrain RGB(DEM) z=14 타일을 받아
   군산 전역 격자를 만든다.
2) 산·숲 판정
   - Terrain RGB 고도가 20m 이상이고 300m 창 안의 기복(relief)이 18m 이상인 땅 = 구릉·산
   - OSM 에서 받은 natural=wood/scrub/heath · landuse=forest 폴리곤 = 낮은 곳의 숲·방풍림
   - 바다·호수·금강(v5_sea·v5_water)은 뺀다
3) 폴리곤으로 벡터화(등고선 → shapely 단순화)해 data/v8_forest.geojson 으로 저장.
4) 같은 2026년 위성의 z=17 산림 표본에서 '푸른 초목 질감' 이음매 없는 타일 img/v8_forest.png 를 만든다.
   (2026 모자이크는 겨울·건기 촬영분이 섞여 있어 활엽수 능선이 적갈색으로 찍힌다.
    질감은 실제 산림 픽셀에서 그대로 가져오고, 색만 여름 숲의 푸른 초록으로 되돌린다.)

usage: python3 scripts/build_v8_forest.py [--no-fetch]
"""
import io
import json
import math
import os
import sys
import time
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v8')
TILE_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
TILE_DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
UA = {'User-Agent': 'gunsan-timemap-v8/1.0 (local build)'}

# 분석 범위 — 군산시청 기준 화면(줌 12.75)에서 보이는 범위 + 여유
LON0, LON1 = 126.555, 126.805
LAT0, LAT1 = 35.875, 36.040
Z = 14


def xtile(lon, z):
    return (lon + 180) / 360 * (2 ** z)


def ytile(lat, z):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (2 ** z)


def fetch_grid(srv, outdir, z=Z):
    os.makedirs(outdir, exist_ok=True)
    x0, x1 = int(xtile(LON0, z)), int(xtile(LON1, z))
    y0, y1 = int(ytile(LAT1, z)), int(ytile(LAT0, z))
    n = 0
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(outdir, f'{z}_{x}_{y}')
            if os.path.exists(p) and os.path.getsize(p) > 1200:
                continue
            for _ in range(3):
                try:
                    req = urllib.request.Request(srv.format(z=z, y=y, x=x), headers=UA)
                    data = urllib.request.urlopen(req, timeout=40).read()
                    if len(data) > 600:
                        open(p, 'wb').write(data)
                        n += 1
                        break
                except Exception as e:  # noqa: BLE001
                    print('  retry', x, y, e, flush=True)
                    time.sleep(2)
            time.sleep(0.1)
    print(f'  {os.path.basename(outdir)}: {n} tiles downloaded', flush=True)
    return z, x0, x1, y0, y1


def mosaic(outdir, z, x0, x1, y0, y1, kind):
    W, H = (x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256
    if kind == 'sat':
        img = Image.new('RGB', (W, H))
    else:
        dem = np.zeros((H, W), np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(outdir, f'{z}_{x}_{y}')
            if not os.path.exists(p):
                continue
            if kind == 'sat':
                try:
                    img.paste(Image.open(p).convert('RGB'), ((x - x0) * 256, (y - y0) * 256))
                except Exception:  # noqa: BLE001
                    pass
            else:
                a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
                e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
                dem[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = e
    return img if kind == 'sat' else dem


def px_of(lon, lat, z, x0, y0):
    return (xtile(lon, z) - x0) * 256, (ytile(lat, z) - y0) * 256


def ll_of(px_x, px_y, z, x0, y0):
    n = 2 ** z
    lon = (x0 + px_x / 256) / n * 360 - 180
    y = (y0 + px_y / 256) / n
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))
    return lon, lat


def load_vec_geojson(name):
    return json.load(open(os.path.join(ROOT, 'data', name), encoding='utf-8'))


def rasterize(features, W, H, kinds=None, z=Z, x0=0, y0=0):
    im = Image.new('L', (W, H), 0)
    dr = ImageDraw.Draw(im)
    for f in features:
        p = f.get('properties', {})
        if kinds and p.get('kind') not in kinds:
            continue
        g = f['geometry']
        polys = [g['coordinates']] if g['type'] == 'Polygon' else (g['coordinates'] if g['type'] == 'MultiPolygon' else [])
        for poly in polys:
            ring = [px_of(lon, lat, z, x0, y0) for lon, lat in poly[0]]
            if len(ring) > 2:
                dr.polygon(ring, fill=255)
    return np.array(im) > 0


def build_mask():
    from scipy import ndimage as ndi

    print('1) 2026 위성·고도 격자', flush=True)
    z, x0, x1, y0, y1 = fetch_grid(TILE_SAT, os.path.join(CACHE, 'sat14'))
    fetch_grid(TILE_DEM, os.path.join(CACHE, 'dem14'))
    sat = mosaic(os.path.join(CACHE, 'sat14'), z, x0, x1, y0, y1, 'sat')
    dem = mosaic(os.path.join(CACHE, 'dem14'), z, x0, x1, y0, y1, 'dem')
    W, H = sat.size
    sat.save(os.path.join(CACHE, 'sat14_mosaic.jpg'), quality=88)
    a = np.asarray(sat).astype(np.float32)
    V = a.mean(2)

    print('2) 산·숲 판정', flush=True)
    Es = ndi.gaussian_filter(dem, 1.5)
    relief = ndi.maximum_filter(Es, 25) - ndi.minimum_filter(Es, 25)
    hill = (Es > 20) & (relief > 18)

    sea = rasterize(load_vec_geojson('v5_sea.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    water = rasterize(load_vec_geojson('v5_water.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    water = ndi.binary_dilation(sea | water, np.ones((5, 5)))

    # OSM 숲(낮은 곳의 숲·방풍림) — _tmp_v8/osm_forest.json (build_v8_osm_forest.py 가 받아 둔 것)
    osm = np.zeros((H, W), bool)
    op = os.path.join(CACHE, 'osm_forest.json')
    if os.path.exists(op):
        d = json.load(open(op, encoding='utf-8'))
        im = Image.new('L', (W, H), 0)
        dr = ImageDraw.Draw(im)
        for ring in d:
            pts = [px_of(lon, lat, z, x0, y0) for lon, lat in ring]
            if len(pts) > 2:
                dr.polygon(pts, fill=255)
        osm = np.array(im) > 0

    # v8 — 도심·농지가 초록으로 덮이지 않도록, 시가지(건물 자리)와 논밭 구역은 뺀다.
    #      산 위에 선 건물·도로는 건물 아래 레이어라 산색이 비치지 않게만 하면 된다.
    bld = rasterize(load_vec_geojson('gunsan_buildings.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    bld = ndi.binary_dilation(bld, np.ones((7, 7)))
    farm = rasterize(load_vec_geojson('v4_landuse.geojson')['features'], W, H, kinds={'farm', 'wet'}, z=z, x0=x0, y0=y0)
    # 시가지 구역이라도 고도 25m 위(월명산·은파 구릉 같은 시가지 안의 산)는 살린다
    urban = rasterize(load_vec_geojson('v4_landuse.geojson')['features'], W, H, kinds={'urban'}, z=z, x0=x0, y0=y0)
    urban_low = urban & (Es < 25)
    canopy = V < 102          # 숲은 어둡다 — 밝은 지붕·포장·밭은 여기서 걸러진다
    m = (hill & canopy & ~water & ~bld & ~farm & ~urban_low) | (osm & ~water & ~bld & ~urban_low)
    m = ndi.binary_closing(m, np.ones((15, 15)))
    m = ndi.binary_fill_holes(m)
    m = ndi.binary_opening(m, np.ones((5, 5)))
    lab, n = ndi.label(m)
    sizes = ndi.sum(m, lab, range(1, n + 1))
    m = np.isin(lab, [i for i, s in enumerate(sizes, 1) if s > 600])
    print(f'   components kept: {int((sizes > 600).sum())} / {n}, area {m.mean() * 100:.1f}% of bbox', flush=True)

    ov = a.copy()
    ov[m] = ov[m] * 0.3 + np.array([70, 170, 110]) * 0.7
    Image.fromarray(ov.astype('uint8')).save(os.path.join(CACHE, 'v8_mask_overlay.jpg'), quality=86)
    return m, (z, x0, y0, W, H)


def vectorize(mask, geo):
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    from skimage import measure

    z, x0, y0, W, H = geo
    # 경계가 격자 계단처럼 보이지 않게 살짝 부드럽게
    from scipy import ndimage as ndi
    pad = 3
    soft = ndi.gaussian_filter(mask.astype(np.float32), 1.2)
    soft = np.pad(soft, pad, mode='constant', constant_values=0)
    contours = measure.find_contours(soft, 0.5)
    polys = []
    Hp, Wp = soft.shape
    for c in contours:
        if len(c) < 12:
            continue
        # 격자 가장자리에 붙은 선(잘린 조각)은 버린다 — 닫으면 배경 전체가 폴리곤이 된다
        rows, cols = c[:, 0], c[:, 1]
        if (rows.min() <= pad) or (cols.min() <= pad) or (rows.max() >= Hp - 1 - pad) or (cols.max() >= Wp - 1 - pad):
            continue
        ring = [ll_of(col - pad, row - pad, z, x0, y0) for row, col in c]
        try:
            p = Polygon(ring)
            if not p.is_valid:
                p = p.buffer(0)
            if p.is_empty:
                continue
            polys.append(p)
        except Exception:  # noqa: BLE001
            pass
    merged = unary_union(polys)
    merged = merged.buffer(0)
    geoms = list(merged.geoms) if merged.geom_type == 'MultiPolygon' else [merged]
    feats = []
    for g in geoms:
        if g.is_empty or g.geom_type != 'Polygon':
            continue
        s = g.simplify(0.00006, preserve_topology=True)
        if s.is_empty:
            continue
        # 작은 조각 버리기 (약 0.003 km²)
        if s.area < 2.4e-7:
            continue
        feats.append({'type': 'Feature', 'properties': {'kind': 'forest'},
                      'geometry': {'type': 'Polygon',
                                   'coordinates': [[[round(x, 6), round(y, 6)] for x, y in s.exterior.coords]]}})
    return feats


def sample_patches():
    """2026 위성 z=17 에서 '순수 산림' 창을 골라 낸다 (길·건물이 섞이지 않은 곳)."""
    z = 17
    out = []
    spots = [
        # (lon0, lon1, lat0, lat1, 설명)
        (126.6950, 126.7130, 35.9750, 35.9900, '월명산 북사면'),
        (126.7750, 126.7950, 36.0050, 36.0220, '오성산 능선'),
        (126.6830, 126.7000, 35.9440, 35.9580, '은파호 서쪽 구릉'),
        (126.7420, 126.7600, 35.9280, 35.9440, '청암산 남사면'),
    ]
    for (lo0, lo1, la0, la1, label) in spots:
        d = os.path.join(CACHE, f'f17_{label.replace(" ", "_")}')
        zz, xx0, xx1, yy0, yy1 = fetch_grid(TILE_SAT, d, z=z) if False else (None,) * 5
        # fetch_grid 는 범위가 고정이라 직접 받는다
        x0, x1 = int(xtile(lo0, z)), int(xtile(lo1, z))
        y0, y1 = int(ytile(la1, z)), int(ytile(la0, z))
        os.makedirs(d, exist_ok=True)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                p = os.path.join(d, f'{z}_{x}_{y}')
                if os.path.exists(p) and os.path.getsize(p) > 1200:
                    continue
                try:
                    req = urllib.request.Request(TILE_SAT.format(z=z, y=y, x=x), headers=UA)
                    data = urllib.request.urlopen(req, timeout=40).read()
                    if len(data) > 600:
                        open(p, 'wb').write(data)
                except Exception as e:  # noqa: BLE001
                    print('  retry', x, y, e, flush=True)
                    time.sleep(2)
                time.sleep(0.1)
        img = mosaic(d, z, x0, x1, y0, y1, 'sat')
        out.append((label, img))
    return out


def _crop_score(crop):
    """순수 임관 판정 — 길·건물·물·밭처럼 결이 다른 구조가 섞인 조각은 버린다."""
    from scipy import ndimage as ndi
    a = crop.astype(np.float32)
    V = a.mean(2)
    sat = a.max(2) - a.min(2)
    bl = ndi.gaussian_filter(V, 6)
    structure = (np.abs(V - bl) > 20).mean()
    ok = (40 < V.mean() < 96 and 8 < V.std() < 26 and (V > 118).mean() < 0.01
          and (V < 22).mean() < 0.02 and (sat > 52).mean() < 0.01 and structure < 0.05)
    return ok, float(V.std())


def canopy_tile(patches, size=512):
    """2026 위성 산림 픽셀에서 결만 떼어 여름 숲의 푸른 초록으로 되돌린, 이음매 없는 512 타일."""
    from scipy import ndimage as ndi
    rng = np.random.default_rng(7)
    crops = []
    for label, img in patches:
        a = np.asarray(img).astype(np.float32)
        W, H = img.size
        for _ in range(90):
            w = h = 128
            if W <= w or H <= h:
                break
            x = int(rng.integers(0, W - w))
            y = int(rng.integers(0, H - h))
            c = a[y:y + h, x:x + w]
            ok, detail = _crop_score(c)
            if ok:
                crops.append((label, c, detail))
    if len(crops) < 4:
        raise SystemExit('not enough clean canopy crops: %d' % len(crops))
    print(f'   clean canopy crops: {len(crops)}', flush=True)

    def recolor(crop):
        V = crop.mean(2)
        lo, hi = np.percentile(V, 4), np.percentile(V, 96)
        t = np.clip((V - lo) / max(1e-3, hi - lo), 0, 1)
        # 여름 숲의 푸른 초록 — 그늘은 청록으로, 볕은 연두로
        shadow = np.array([50.0, 68.0, 60.0])
        mid = np.array([78.0, 104.0, 80.0])
        sun = np.array([126.0, 150.0, 114.0])
        out = np.where((t < 0.5)[..., None],
                       shadow + (mid - shadow) * (t[..., None] * 2),
                       mid + (sun - mid) * ((t[..., None] - 0.5) * 2))
        # 원본의 미세한 명암 결(고주파)을 더해 사진 질감을 살린다
        blur = np.asarray(Image.fromarray(V.astype('uint8')).filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32)
        out = out + (V - blur)[..., None] * 1.1
        return np.clip(out, 0, 255)

    # 512 바탕 — 고른 조각들을 부드러운 알파로 겹친다. 모든 층을 np.roll 로만 옮기므로
    # 결과는 그대로 주기(periodic) 타일이 된다 (거울 반사 없이 이음매가 없다).
    base = 512
    rngk = np.random.default_rng(11)

    def crop_base(c):
        r = recolor(c)
        im = Image.fromarray(r.astype('uint8')).resize((base, base), Image.LANCZOS)
        t = np.asarray(im).astype(np.float32)
        return np.roll(np.roll(t, int(rngk.integers(0, base)), axis=0), int(rngk.integers(0, base)), axis=1)

    canv = crop_base(crops[int(rngk.integers(0, len(crops)))][1])
    wsum = np.ones((base, base, 1), np.float32)
    for _ in range(10):
        _, c, detail = crops[int(rngk.integers(0, len(crops)))]
        t = crop_base(c)
        noise = ndi.gaussian_filter(rngk.random((base, base)).astype(np.float32), 22)
        noise = (noise - noise.min()) / max(1e-6, noise.max() - noise.min())
        m = (noise ** 1.6 * float(rngk.uniform(0.7, 1.0)))[..., None].astype(np.float32)
        canv = (canv * wsum + t * m) / (wsum + m)
        wsum = wsum + m
    tile_arr = np.clip(canv, 0, 255)
    return Image.fromarray(tile_arr.astype('uint8')), sorted({c[0] for c in crops})


def main():
    os.makedirs(CACHE, exist_ok=True)
    mask, geo = build_mask()
    print('3) 폴리곤 벡터화', flush=True)
    feats = vectorize(mask, geo)
    fc = {'type': 'FeatureCollection', 'features': feats}
    out = os.path.join(ROOT, 'data', 'v8_forest.geojson')
    json.dump(fc, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    sz = os.path.getsize(out)
    print(f'   {len(feats)} polygons -> {out} ({sz/1024:.0f} KB)', flush=True)

    print('4) 2026 산림 표본 → 푸른 초목 타일', flush=True)
    patches = sample_patches()
    tile, labs = canopy_tile(patches)
    p = os.path.join(ROOT, 'img', 'v8_forest.png')
    tile.save(p)
    arr = np.asarray(tile).astype(np.float32)
    print(f'   {p} ({os.path.getsize(p)/1024:.0f} KB) mean RGB {arr.reshape(-1,3).mean(0).round(1)} '
          f'from {labs}', flush=True)


if __name__ == '__main__':
    main()
