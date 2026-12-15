#!/usr/bin/env python3
"""v9 — 옛 땅(아직 시가지가 되기 전 땅)을 통합 외곽 폴리곤으로 합친다.

v8 은 `v4_landuse.geojson` 의 urban 필지 2,258개를 **하나하나 덮어** 모자이크 조각보처럼 보였다.
v9 는 시대(5년 스냅샷)마다 "그 해에 아직 개발되지 않은 땅"을 **shapely 로 하나로 합치고**
 - 작은 구멍 메우기(면적 2만㎡ 미만)
 - 25m 팽창 후 25m 축소(buffer +d / -d)로 각진 모서리 스무딩
 - 정점 단순화
해서 `data/v9_oldland.geojson` (스냅샷 26개, 각 1개 폴리곤)으로 저장한다.

  · 1899~1945(개항기): 오늘의 시가지 중 옛 시가지 핵심(core=1)은 빼고 덮는다.
  · 1946~2009: 그 해 개발연도(dev)가 지난 땅은 걷어낸다 — 도시가 자라는 것이 보인다.
  · 2010~2025(실제 위성): 그 해 이후에 생긴 땅만 덮는다(위성사진에 아직 없는 건물 가리기).

usage: python3 scripts/build_v9_oldland.py
"""
import json
import os

from shapely.geometry import mapping, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
START, END = 1899, 2026
SNAPS = [START] + list(range(1905, 2030, 5))
SNAPS = [s for s in SNAPS if s <= END - 1]          # 1899, 1905, …, 2025
D_SMOOTH = 0.00025      # 약 25m
MIN_HOLE = 2.0e-5       # 약 2만㎡
TOL = 0.00012           # 약 12m


def fill_small_holes(poly, min_area):
    from shapely.geometry import Polygon
    if poly.geom_type != 'Polygon':
        return poly
    keep = [r for r in poly.interiors if Polygon(r).area >= min_area]
    return Polygon(poly.exterior, keep)


def round_coords(geom, nd):
    def r(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [r(x) for x in c]
    out = dict(geom)
    out['coordinates'] = r(geom['coordinates'])
    return out


def main():
    lu = json.load(open(os.path.join(DATA, 'v4_landuse.geojson'), encoding='utf-8'))
    urban = []
    for f in lu['features']:
        p = f['properties']
        if p.get('kind') != 'urban':
            continue
        urban.append((int(p.get('dev', END)), int(p.get('core', 0)), shape(f['geometry'])))
    print(f'urban parcels: {len(urban)}', flush=True)
    devs = sorted(set(d for d, _, _ in urban))
    print(f'dev years {devs[0]}~{devs[-1]}', flush=True)

    feats = []
    for snap in SNAPS:
        sel = [g for d, core, g in urban if d > snap and not (snap <= 1945 and core == 1)]
        if not sel:
            print(f'  {snap}: none', flush=True)
            continue
        u = unary_union(sel)
        # 구멍 메우기 → 스무딩 → 단순화
        if u.geom_type == 'MultiPolygon':
            parts = [fill_small_holes(pp, MIN_HOLE) for pp in u.geoms]
            u = unary_union(parts)
        else:
            u = fill_small_holes(u, MIN_HOLE)
        u = u.buffer(D_SMOOTH, resolution=6).buffer(-D_SMOOTH, resolution=6)
        u = u.buffer(0)
        u = u.simplify(TOL, preserve_topology=True)
        if u.is_empty:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'snap': snap},
            'geometry': round_coords(mapping(u), 5),
        })
        npts = sum(len(r.exterior.coords) + sum(len(i.coords) for i in r.interiors)
                   for r in (u.geoms if u.geom_type == 'MultiPolygon' else [u]))
        print(f'  {snap}: {u.geom_type} parts={len(u.geoms) if u.geom_type == "MultiPolygon" else 1} pts={npts} '
              f'area={u.area * 1e2:.1f}', flush=True)

    out = {'type': 'FeatureCollection', 'features': feats}
    p = os.path.join(DATA, 'v9_oldland.geojson')
    json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # 좌표 자릿수 줄이기 (약 1cm → 5자리)
    print('size', os.path.getsize(p) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
