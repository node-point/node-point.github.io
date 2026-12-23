#!/usr/bin/env python3
"""군산 3D 타임맵 v12 — 금강 교량 마스크(v12_bridge_masks.geojson) 준비.

왜 새로 만드나 (v12 강물 틴트)
  v9_bridge_masks 의 금강 교량 마스크(동백대교 2018 · 금강 하굿둑 1990)는
   ① v12 에서 강물에 #1D6E9E 36% 틴트를 얹으면, v7.2 때 잰 'col'(회색빛)이
     새 강물 색과 어긋나 이질적인 띠(막대기)로 보일 수 있고,
   ② 마스크 양 끝이 강 폴리곤 밖(제방·둑 어귀)까지 걸쳐 있어, 틴트가 안 닿는
     끝 구간만 따로 다른 색으로 떴다.
  그래서 ① 마스크를 강 폴리곤(v12_water.geojson river) 안으로 잘라(15m 여유) 물 위에만
  칠하고, ② 각 마스크의 'col' 은 스크립트로 1930년 화면을 실측해 보정한 값
  (scripts/v12_bridge_cols.json — calibrate 결과)을 적용한다.
  목표: 마스크 코어 픽셀이 바로 옆 강물 픽셀과 같은 색 → 검은/이질적 막대기 0건.

기존 v9_bridge_masks.geojson 은 v11 보존본이 읽으므로 그대로 둔다.

사용법: python3 scripts/build_v12_bridge_masks.py
결과: data/v12_bridge_masks.geojson
"""
import json
import os

from shapely.geometry import mapping, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "v9_bridge_masks.geojson")
WATER = os.path.join(ROOT, "data", "v12_water.geojson")
COLS = os.path.join(ROOT, "scripts", "v12_bridge_cols.json")
DST = os.path.join(ROOT, "data", "v12_bridge_masks.geojson")
NAMES = ("동백대교", "금강 하굿둑")


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    w = json.load(open(WATER, encoding="utf-8"))
    river = shape([f for f in w["features"] if f["properties"].get("kind") == "river"][0]["geometry"])
    clip = river.buffer(0.00015)  # 약 15m 여유 — 물 위에만 칠한다
    cols = json.load(open(COLS, encoding="utf-8")) if os.path.exists(COLS) else {}
    n_clip = 0
    for i, f in enumerate(d["features"]):
        p = f["properties"]
        if p.get("name") not in NAMES:
            continue
        g = shape(f["geometry"]).intersection(clip)
        if g.is_empty:
            continue
        if g.geom_type == "Polygon":
            best = g
        elif g.geom_type == "MultiPolygon":
            best = max(g.geoms, key=lambda x: x.area)
        else:
            best = None
        if best is not None:
            f["geometry"] = mapping(best)
            n_clip += 1
        if str(i) in cols:
            p["col"] = cols[str(i)]
    with open(DST, "w", encoding="utf-8") as fp:
        json.dump(d, fp, ensure_ascii=False, separators=(",", ":"))
    print("v12_bridge_masks:", n_clip, "개 교량 마스크 클립 · col 적용", len(cols), "개 →", DST)


if __name__ == "__main__":
    main()
