#!/usr/bin/env python3
"""v11 — 매립 전 옛 섬(오식도·내초도·비응도 등) 복원용 자료 만들기.

v8 산·숲 레이어의 분석 범위는 동쪽 시가지(126.555~126.805)만 덮어, 서쪽 매립지 안에
지금도 산으로 남아 있는 옛 섬(오식도 무제봉, 내초도 58m 산, 비응도 구릉 등)이 빠져 있었다.
그 결과 매립 전 연도 화면에서 그 자리는 '바다'로만 덮여, 바다 한가운데 섬이 사라졌다.

이 스크립트는
 1) 서쪽 매립지까지 넓힌 범위(126.42~126.805 · 35.870~36.060)의 2026 위성 + Terrain RGB(DEM)를 받아
    v8 과 같은 기준(고도 20m↑ · 300m 창 기복 18m↑ · 어두운 수관)으로 '구릉'을 뽑고,
 2) 그중 매립·간척 폴리곤(v10_reclamation, mode=cover) 안에 들어가는 구릉만 '옛 섬'으로 골라
    섬 몸체(구릉 + 주변 저지 ~200m, 불규칙 스무딩)를 만든 뒤,
 3) data/v11_forest.geojson  = v8 산림 + 옛 섬 구릉(property: island 이름)
    data/v11_reclamation.geojson = v10 매립 폴리곤에서 옛 섬 몸체를 도려낸 것(주변만 바다·갯벌)
    data/v11_islands.json    = 앱이 라벨·표시 연도에 쓰는 섬 목록
 을 만든다.

usage:
  python3 scripts/build_v11_islands.py --analyze   # 후보 구릉만 출력
  python3 scripts/build_v11_islands.py             # 자료 생성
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
from shapely.geometry import Point, Polygon, mapping, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v11')
TILE_SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
TILE_DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
UA = {'User-Agent': 'gunsan-timemap-v11/1.0 (local build)'}

# 분석 범위 — 서쪽 비응도·오식도·내초도·군장산단까지 (v8 은 126.555 부터였다)
LON0, LON1 = 126.420, 126.805
LAT0, LAT1 = 35.870, 36.060
Z = 14

# 옛 섬 지명 (문헌·지도 좌표). 가장 가까운 구릉에만 이름을 붙인다 — 멀면 이름 없이 모양만.
#   year: 그 섬이 육지와 이어진(매립이 끝난) 해. 앱은 이 해 전까지 섬으로 보여 준다.
ISLAND_NAMES = [
    ('오식도', 126.5591, 35.9581, 1994, '筽篒島 · 무제봉 71m · 1989~1991 군장국가산단 매립'),
    ('내초도', 126.5941, 35.9512, 1985, '內草島 · 58m 산 · 군산 외항·임해공단 매립(1985~1991)'),
    ('비응도', 126.5265, 35.9472, 1994, '飛鷹島 · 1994년 방파제로 연륙'),
]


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
    tot = (x1 - x0 + 1) * (y1 - y0 + 1)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(outdir, f'{z}_{x}_{y}')
            if os.path.exists(p) and os.path.getsize(p) > 200:
                continue
            for _ in range(3):
                try:
                    req = urllib.request.Request(srv.format(z=z, y=y, x=x), headers=UA)
                    data = urllib.request.urlopen(req, timeout=40).read()
                    if len(data) > 200:
                        open(p, 'wb').write(data)
                        n += 1
                        break
                except Exception as e:  # noqa: BLE001
                    print('  retry', x, y, e, flush=True)
                    time.sleep(2)
            time.sleep(0.08)
    print(f'  {os.path.basename(outdir)}: {n} new / {tot} tiles', flush=True)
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
                try:
                    a = np.asarray(Image.open(io.BytesIO(open(p, 'rb').read())).convert('RGB')).astype(np.float32)
                except Exception:  # noqa: BLE001
                    continue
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


def load_vec(name):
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

    print('1) 2026 위성·고도 격자 (서쪽 매립지 포함)', flush=True)
    z, x0, x1, y0, y1 = fetch_grid(TILE_SAT, os.path.join(CACHE, 'sat14'))
    fetch_grid(TILE_DEM, os.path.join(CACHE, 'dem14'))
    sat = mosaic(os.path.join(CACHE, 'sat14'), z, x0, x1, y0, y1, 'sat')
    dem = mosaic(os.path.join(CACHE, 'dem14'), z, x0, x1, y0, y1, 'dem')
    W, H = sat.size
    sat.save(os.path.join(CACHE, 'sat14_mosaic.jpg'), quality=88)
    a = np.asarray(sat).astype(np.float32)
    V = a.mean(2)

    print('2) 구릉 판정 (v8 과 같은 기준)', flush=True)
    Es = ndi.gaussian_filter(dem, 1.5)
    relief = ndi.maximum_filter(Es, 25) - ndi.minimum_filter(Es, 25)
    hill = (Es > 20) & (relief > 18)

    sea = rasterize(load_vec('v5_sea.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    water = rasterize(load_vec('v5_water.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    water = ndi.binary_dilation(sea | water, np.ones((5, 5)))

    bld = rasterize(load_vec('gunsan_buildings.geojson')['features'], W, H, z=z, x0=x0, y0=y0)
    bld = ndi.binary_dilation(bld, np.ones((7, 7)))
    farm = rasterize(load_vec('v4_landuse.geojson')['features'], W, H, kinds={'farm', 'wet'}, z=z, x0=x0, y0=y0)
    urban = rasterize(load_vec('v4_landuse.geojson')['features'], W, H, kinds={'urban'}, z=z, x0=x0, y0=y0)
    urban_low = urban & (Es < 25)
    canopy = V < 110          # v11 — 공장 지붕이 섞인 서쪽은 v8(102)보다 조금 넉넉히
    m = hill & canopy & ~water & ~bld & ~farm & ~urban_low
    m = ndi.binary_closing(m, np.ones((15, 15)))
    m = ndi.binary_fill_holes(m)
    m = ndi.binary_opening(m, np.ones((5, 5)))
    lab, n = ndi.label(m)
    sizes = ndi.sum(m, lab, range(1, n + 1))
    keep = [i for i, s in enumerate(sizes, 1) if s > 220]
    m = np.isin(lab, keep)
    print(f'   components kept: {len(keep)} / {n}', flush=True)
    return m, (z, x0, y0, W, H), Es, sat


def vectorize(mask, geo, Es):
    from scipy import ndimage as ndi
    from skimage import measure

    z, x0, y0, W, H = geo
    soft = ndi.gaussian_filter(mask.astype(np.float32), 1.2)
    pad = 3
    soft = np.pad(soft, pad, mode='constant', constant_values=0)
    Hp, Wp = soft.shape
    polies = []
    for c in measure.find_contours(soft, 0.5):
        if len(c) < 24:
            continue
        rows, cols = c[:, 0], c[:, 1]
        # 격자 가장자리에 붙은 선(잘린 조각)은 버린다
        if (rows.min() <= pad) or (cols.min() <= pad) or (rows.max() >= Hp - 1 - pad) or (cols.max() >= Wp - 1 - pad):
            continue
        pts = [ll_of(col - pad, row - pad, z, x0, y0) for row, col in c]
        pts = [(round(x, 5), round(y, 5)) for x, y in pts]
        try:
            p = Polygon(pts)
            if not p.is_valid:
                p = p.buffer(0)
            if p.is_empty:
                continue
            if p.geom_type == 'MultiPolygon':
                for g in p.geoms:
                    if g.area > 1e-6:
                        polies.append(g)
            elif p.area > 1e-6:
                polies.append(p.simplify(0.00012, preserve_topology=True))
        except Exception:  # noqa: BLE001
            continue
    return polies


def max_elev(poly, Es, geo):
    z, x0, y0, W, H = geo
    b = poly.bounds
    px0, py0 = px_of(b[0], b[3], z, x0, y0)
    px1, py1 = px_of(b[2], b[1], z, x0, y0)
    xi0, yi0 = max(0, int(px0)), max(0, int(py0))
    xi1, yi1 = min(W, int(px1) + 1), min(H, int(py1) + 1)
    if xi1 <= xi0 or yi1 <= yi0:
        return 0.0
    return float(Es[yi0:yi1, xi0:xi1].max())


def smooth_island(poly, grow=0.0021):
    """섬 몸체 — 구릉을 중심으로 주변 저지까지 넓히고, 해안선처럼 매끄럽고 불규칙하게 다듬는다.

    낮은 산을 그대로 확장하면 격자에서 딴 등고선이 그대로 드러나 톱니 같은 종이 오리기 모양이 된다.
    그래서 ① 등고선을 한 번 매끈하게(둥근 buffer 로 채우고 다시 줄임) ② 60m 간격으로 다시 나눠
    ③ 낮은 주파수의 잡음만 3겹으로 흔들고 ④ Chaikin 스무딩을 네 번 돌려 꼭짓점을 모두 없앤다.
    """
    import math as _m
    g = poly.buffer(0)
    if g.geom_type == 'MultiPolygon':
        g = max(g.geoms, key=lambda x: x.area)
    # ① 등고선의 잔톱니를 없애고 섬 크기까지 넓힌다
    g = g.buffer(0.0006, resolution=24, join_style=1)
    g = g.buffer(grow, resolution=24, join_style=1).buffer(-0.0007, resolution=24, join_style=1)
    if g.is_empty:
        return poly
    if g.geom_type == 'MultiPolygon':
        g = max(g.geoms, key=lambda x: x.area)
    # ② 60m 간격으로 다시 나눈다
    try:
        ring = list(g.exterior.segmentize(0.00055).coords)[:-1]
    except Exception:  # noqa: BLE001
        return g
    n = len(ring)
    if n < 12:
        return g
    # ③ 낮은 주파수 잡음으로 해안선을 흔든다(손으로 그린 타원이 되지 않게)
    rng = np.random.default_rng(7711)
    ph = [rng.uniform(0, 2 * _m.pi) for _ in range(3)]
    amp = 0.00085
    out = []
    for i, (x, y) in enumerate(ring):
        t = i / n
        noise = (0.55 * _m.sin(2 * _m.pi * 2 * t + ph[0])
                 + 0.30 * _m.sin(2 * _m.pi * 4 * t + ph[1])
                 + 0.15 * _m.sin(2 * _m.pi * 7 * t + ph[2]))
        px, py = ring[(i - 1) % n]
        nx_, ny_ = ring[(i + 1) % n]
        dx, dy = nx_ - px, ny_ - py
        L = _m.hypot(dx, dy) or 1.0
        d = amp * noise
        out.append((x + dy / L * d, y - dx / L * d))
    # ④ Chaikin — 꼭짓점을 네 번 깎아 곡선으로
    pts = out
    for _ in range(4):
        o = []
        for i in range(len(pts)):
            p0, q = pts[i], pts[(i + 1) % len(pts)]
            o.append((0.75 * p0[0] + 0.25 * q[0], 0.75 * p0[1] + 0.25 * q[1]))
            o.append((0.25 * p0[0] + 0.75 * q[0], 0.25 * p0[1] + 0.75 * q[1]))
        pts = o
        if len(pts) > 900:          # 점이 너무 많아지면 한 번 추려 낸다
            pts = pts[::2]
    try:
        g3 = Polygon(pts)
        if not g3.is_valid:
            g3 = g3.buffer(0)
        if g3.geom_type == 'MultiPolygon':
            g3 = max(g3.geoms, key=lambda x: x.area)
        return g3.simplify(0.00005, preserve_topology=True)
    except Exception:  # noqa: BLE001
        return g


def rnd(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 5), round(c[1], 5)]
    return [rnd(x) for x in c]


def nearest_name(poly):
    c = poly.centroid
    best = None
    for name, lon, lat, year, note in ISLAND_NAMES:
        d = math.hypot((c.x - lon) * math.cos(math.radians(36)), (c.y - lat))
        if d < 0.012 and (best is None or d < best[0]):
            best = (d, name, year, note)
    return best[1:] if best else ('', None, '')


def main():
    analyze = '--analyze' in sys.argv
    mask, geo, Es, sat = build_mask()
    polies = vectorize(mask, geo, Es)
    print(f'3) 구릉 폴리곤 {len(polies)}개', flush=True)

    rec = load_vec('v10_reclamation.geojson')
    # 코어(band 0)만 봐도 섬 판정에는 충분하다 — 바깥 겹은 페더라 넓게 퍼져 있다
    rec_core = {}
    for f in rec['features']:
        p = f['properties']
        if p['band'] != 0 or p['mode'] != 'cover':
            continue
        rec_core[p['id']] = shape(f['geometry'])

    rows = []
    for poly in polies:
        if poly.area < 1.1e-6:      # 약 0.011 km² 미만은 점 잡음
            continue
        # 매립·간척 덮개에 조금이라도 걸치는 구릉 = 그 시절 바다·갯벌 위에 솟아 있던 섬
        hits = []
        for rid, g in rec_core.items():
            if not g.intersects(poly):
                continue
            inter = g.intersection(poly)
            ratio = inter.area / poly.area
            if ratio > 0.12 or g.contains(poly.centroid):
                hits.append((rid, ratio))
        if not hits:
            continue
        elev = max_elev(poly, Es, geo)
        name, year, note = nearest_name(poly)
        area_km2 = poly.area * 111.32 * 111.32 * math.cos(math.radians(36))
        best_ratio = max(v for _, v in hits)
        # 이름이 있는 옛 섬은 그대로 살리고, 이름 없는 구릉은 매립지가 거의 다 덮은 것(≥55%)만 섬으로 본다.
        # (도시 안 산이 매립 폴리곤 가장자리에 스친 경우를 섬으로 만들지 않기 위해서)
        if not name:
            if best_ratio < 0.55 or area_km2 < 0.025:
                continue
        c = poly.centroid
        rows.append((poly, hits, elev, name, year, note, c.y, c.x))

    rows.sort(key=lambda r: -r[0].area)
    print('   매립지 안 옛 섬 후보:', flush=True)
    for poly, hits, elev, name, year, note, lat, lon in rows:
        print(f'     {name or "(이름없음)":8s} area={poly.area*111.32*111.32*math.cos(math.radians(36)):7.3f}km2 '
              f'maxElev={elev:5.1f}m  center=({lon:.4f},{lat:.4f})  rec={[(r, round(v,2)) for r, v in hits]}', flush=True)
    if analyze:
        ov = np.asarray(sat).copy()
        z, x0, y0, W, H = geo
        im = Image.fromarray(ov)
        dr = ImageDraw.Draw(im)
        for poly, hits, elev, name, year, note, lat, lon in rows:
            ring = [px_of(x, y, z, x0, y0) for x, y in poly.exterior.coords]
            dr.line(ring, fill=(255, 60, 60), width=3)
        im.save(os.path.join(CACHE, 'v11_candidates.jpg'), quality=88)
        print('   ->', os.path.join(CACHE, 'v11_candidates.jpg'), flush=True)
        return

    # ── 섬 목록 만들기 ──────────────────────────────────────────────
    islands = []
    forest_extra = []
    bodies = []                       # 모든 섬 몸체 — 매립 폴리곤에서 도려낸다
    used_names = set()
    for poly, hits, elev, name, year, note, lat, lon in rows:
        if name and name in used_names:
            name, year, note = '', None, ''
        if name:
            used_names.add(name)
        body = smooth_island(poly)
        rid = hits[0][0] if hits else ''
        iid = f'isl{len(islands):02d}' + (f'_{name}' if name else '')
        c = body.centroid
        if name:
            label_at = (c.x, c.y)
        else:
            label_at = None
        # 매립 완료 해 — 이름이 있는 섬은 문헌값, 이름 없는 구릉은 그것을 덮는 매립 공사 중 가장 이른 해
        if name and year:
            done_year = year
        else:
            yrs = [r['properties']['year'] for r in rec['features']
                   if r['properties']['band'] == 0 and r['properties']['id'] in [h[0] for h in hits]]
            done_year = min(yrs) if yrs else 2010
        islands.append({
            'id': iid, 'rec_id': rid, 'name': name, 'note': note, 'year': done_year,
            'elev': round(elev, 1),
            'label': [round(label_at[0], 5), round(label_at[1], 5)] if label_at else None,
            'label_zone': 'west' if c.x < 126.62 else 'east',
            'hill': rnd(mapping(poly)['coordinates']),
            'body': rnd(mapping(body)['coordinates']),
        })
        bodies.append(body)
        forest_extra.append({
            'type': 'Feature',
            'properties': {'kind': 'forest', 'island': name, 'island_id': iid},
            'geometry': {'type': 'Polygon', 'coordinates': rnd(mapping(poly.buffer(0.0003, resolution=8))['coordinates'])},
        })

    # ── v11_forest = v8 산림 + 옛 섬 구릉 ───────────────────────────
    f8 = load_vec('v8_forest.geojson')
    out_forest = {'type': 'FeatureCollection',
                  'features': f8['features'] + forest_extra}
    path = os.path.join(ROOT, 'data', 'v11_forest.geojson')
    json.dump(out_forest, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('v11_forest', len(out_forest['features']), 'features',
          os.path.getsize(path) // 1024, 'KB', flush=True)

    # ── v11_reclamation = v10 − 섬 몸체 ────────────────────────────
    feats = []
    for f in rec['features']:
        p = dict(f['properties'])
        g = shape(f['geometry'])
        cut = [b for b in bodies if b.intersects(g)]
        if cut:
            try:
                g2 = g.difference(unary_union(cut))
            except Exception:  # noqa: BLE001
                g2 = g
            if g2.is_empty:
                g2 = g
            if g2.geom_type not in ('Polygon', 'MultiPolygon'):
                g2 = g
            gj = mapping(g2)
            gj['coordinates'] = rnd(gj['coordinates'])
            feats.append({'type': 'Feature', 'properties': p, 'geometry': gj})
        else:
            feats.append(f)
    path = os.path.join(ROOT, 'data', 'v11_reclamation.geojson')
    json.dump({'type': 'FeatureCollection', 'features': feats},
              open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('v11_reclamation', len(feats), 'features',
          os.path.getsize(path) // 1024, 'KB', flush=True)

    json.dump({'islands': islands},
              open(os.path.join(ROOT, 'data', 'v11_islands.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))
    print('v11_islands', len(islands), 'islands', flush=True)
    for it in islands:
        print('  ', it['name'], it['rec_id'], it['elev'], 'm', it['label'], flush=True)


if __name__ == '__main__':
    main()
