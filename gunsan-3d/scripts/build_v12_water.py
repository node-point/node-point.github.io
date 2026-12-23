#!/usr/bin/env python3
"""군산 3D 타임맵 v12 — 수면 폴리곤 준비(v12_water.geojson).

왜 필요한가
  v5_water.geojson 의 '금강'·'금강 하구' 두 river 폴리곤은 넓게 겹친다(겹침 0.00122 deg²).
  v11 까지는 위성 모드에서 수면을 칠하지 않아(opacity 0) 문제가 없었지만, v12 에서는
  겹친 부분이 fill-opacity 36% 틴트를 두 번 받아 혼자만 진한 파란색으로 보였다.
  → river 폴리곤을 하나로 합쳐(unary_union) 겹침을 없앤 v12_water.geojson 을 만든다.
  기존 v5_water.geojson 은 v11 보존본이 함께 읽으므로 그대로 둔다.

사용법: python3 scripts/build_v12_water.py
결과: data/v12_water.geojson  (lake 피처 10개 그대로 + river 통합 1개)
"""
import json
import os

from shapely.geometry import mapping, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "v5_water.geojson")
DST = os.path.join(ROOT, "data", "v12_water.geojson")


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    lakes = [f for f in d["features"] if f["properties"].get("kind") != "river"]
    rivers = [shape(f["geometry"]) for f in d["features"] if f["properties"].get("kind") == "river"]
    merged = unary_union(rivers)
    merged_geo = mapping(merged)
    feats = list(lakes)
    feats.append({
        "type": "Feature",
        "properties": {"kind": "river", "name": "금강·금강 하구", "cls": "river",
                       "note": "v12: 겹치던 금강·금강 하구 폴리곤 통합"},
        "geometry": merged_geo,
    })
    out = {"type": "FeatureCollection", "features": feats}
    with open(DST, "w", encoding="utf-8") as fp:
        json.dump(out, fp, ensure_ascii=False, separators=(",", ":"))
    print("v12_water:", len(feats), "features (river union:", merged_geo["type"], ") →", DST)


if __name__ == "__main__":
    main()
