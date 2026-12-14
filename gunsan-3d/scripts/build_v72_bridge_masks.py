#!/usr/bin/env python3
"""군산 3D 타임맵 v7.2 — 금강을 가로지르는 다리 2곳(동백대교·금강 하굿둑) 수면 마스크를
실제 위성사진의 교량·둑 위치에 맞춰 다시 만든다.

왜 다시 만들었나
  v7.1 까지의 마스크는 OSM 옛 선형(동백대교 way 1491265923 주변)과 손으로 찍은 값을 써서
  실제 다리보다 서쪽으로 200~1,000m 어긋나 있었다. 그래서 다리를 덮지 못하고
  물 위 빈자리만 칠하고 있었다(대표님 지적 2026-12-14 "마스크 좌표를 실제 위성사진 다리 위치로").

좌표를 어떻게 얻었나
  Esri World Imagery 타일(z=16·17)로 위경도 모자이크를 만들고, 앱 지도(2026년 화면)에
  후보 중심선을 직접 얹어 캡처하며 실제 교량·둑과 대조해 중심선을 확정했다.
  · 동백대교: 상판 중심 (126.7081,36.0060) → (126.7058,35.9936)
  · 금강 하굿둑: 둑 중심 (126.7384,36.0200) → (126.7580,36.0125)

색은 어떻게 맞췄나
  1930년 화면(위성 Wayback 2014)에서 마스크 바깥 금강 물 픽셀을 재었다.
  금강 하굿둑은 서천 쪽(밝은 청회색 #5F769B)에서 군산 쪽(#4A5F8B)으로 물빛이 이어지므로
  중심선을 8토막 내어 토막마다 그 자리 물빛을 준다('col' 속성, app.js 가 to-color 로 읽는다).
  동백대교는 양안 물빛이 거의 같아 한 색(#4F6B92)이다.

가장자리가 눈에 띄지 않게
  마스크를 한 겹으로 칠하면 물 위에 곧은 경계선이 보인다. 그래서 같은 중심선을 폭만 키운
  테두리 2겹(band 1·2, 평균 물빛)을 함께 깔아 바깥으로 갈수록 옅어지게 했다.
  양안 어귀에서는 폭을 줄여(끝 정점 45%) 물이 아닌 땅 위로 번지지 않게 했다.

사용법: python3 scripts/build_v72_bridge_masks.py
결과: data/v5_bridge_masks.geojson 의 '동백대교'·'금강 하굿둑' 피처 교체(다른 피처는 그대로)
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "data", "v5_bridge_masks.geojson")
M_LAT = 111320.0  # 위도 1도 = m


def hexc(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)


def lerp(a, b, t):
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


def densify(line, n):
    """폴리라인을 길이 기준 n+1개 점으로 다시 나눈다."""
    segs = []
    total = 0.0
    for a, b in zip(line[:-1], line[1:]):
        L = math.hypot((b[0] - a[0]) * math.cos(math.radians(a[1])), b[1] - a[1])
        segs.append(L)
        total += L
    out = [line[0]]
    for k in range(1, n):
        target = total * k / n
        acc = 0.0
        for i, L in enumerate(segs):
            if acc + L >= target - 1e-12:
                f = (target - acc) / L if L else 0
                a, b = line[i], line[i + 1]
                out.append([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f])
                break
            acc += L
    out.append(line[-1])
    return out


def buffer_line(line, widths, coslat):
    """중심선을 좌우로 widths[i] 만큼 부풀린 폴리곤(위경도)."""
    def to_m(p, o):
        return ((p[0] - o[0]) * M_LAT * coslat, (p[1] - o[1]) * M_LAT)

    o = line[0]
    pts = [to_m(p, o) for p in line]
    n = len(pts)
    assert len(widths) == n, (len(widths), n)
    left, right = [], []
    for i, p in enumerate(pts):
        if i == 0:
            dx, dy = pts[1][0] - p[0], pts[1][1] - p[1]
        elif i == n - 1:
            dx, dy = p[0] - pts[-2][0], p[1] - pts[-2][1]
        else:
            ax, ay = pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]
            bx, by = pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]
            la, lb = math.hypot(ax, ay), math.hypot(bx, by)
            dx, dy = ax / la + bx / lb, ay / la + by / lb
        L = math.hypot(dx, dy)
        nx, ny = -dy / L, dx / L
        w = widths[i]
        left.append((p[0] + nx * w, p[1] + ny * w))
        right.append((p[0] - nx * w, p[1] - ny * w))

    def back(q):
        return [round(q[0] / (M_LAT * coslat) + o[0], 7), round(q[1] / M_LAT + o[1], 7)]

    ring = [back(q) for q in left] + [back(q) for q in reversed(right)]
    ring.append(ring[0])
    return ring


SITES = {
    "동백대교": {
        "year": 2018, "kind": "bridge", "half_w": 46, "segments": 1,
        "halo": [(46, 26, 1), (46, 62, 2)],
        "colors": [[[79, 107, 146], [79, 107, 146]]],
        "center": [
            [126.70820, 36.00680],   # 북안(장항) 어귀 — 어귀 위 램프까지
            [126.70760, 36.00300],
            [126.70705, 35.99910],
            [126.70660, 35.99590],
            [126.70575, 35.99355],   # 남안(군산 내항) 어귀
        ],
    },
    "금강 하굿둑": {
        "year": 1990, "kind": "dike", "half_w": 80, "segments": 8,
        # (기준 반폭, 더할 폭, band)
        "halo": [(80, 22, 1), (80, 60, 2)],
        # 서천 쪽 물빛 → 군산 쪽 물빛 (1930 화면 실측)
        "colors": [[[99, 121, 154], [75, 96, 137]]],
        "center": [
            [126.73842, 36.01998],   # 북서안(서천) 어귀
            [126.74300, 36.01830],
            [126.74800, 36.01630],
            [126.75250, 36.01460],
            [126.75600, 36.01330],
            [126.75795, 36.01252],   # 남동안(군산 성산) 어귀
        ],
    },
}


def main():
    d = json.load(open(PATH, encoding="utf-8"))
    feats = [f for f in d["features"] if f["properties"].get("name") not in SITES]
    dropped = len(d["features"]) - len(feats)
    for name, spec in SITES.items():
        coslat = math.cos(math.radians(spec["center"][0][1]))
        c0, c1 = spec["colors"][0]
        avg = hexc([(c0[i] + c1[i]) / 2 for i in range(3)])

        # 1) 코어 — 토막별 물빛. 양안 어귀에서는 폭을 45%까지 줄인다(땅으로 번지지 않게).
        ST = spec["segments"] * 3          # 토막마다 4개 정점이 생기도록 촘촘히
        pts = densify(spec["center"], ST)
        def w_at(i, n, half):
            t = i / (n - 1)
            ramp = min(1.0, min(t, 1 - t) / 0.10)
            return half * (0.45 + 0.55 * ramp)

        for k in range(spec["segments"]):
            i0, i1 = k * 3, k * 3 + 3
            sub = pts[i0:i1 + 1]
            ws = [w_at(i, len(pts), spec["half_w"]) for i in range(i0, i1 + 1)]
            t = (k + 0.5) / spec["segments"]
            ring = buffer_line(sub, ws, coslat)
            feats.append({
                "type": "Feature",
                "properties": {"name": name, "kind": spec["kind"], "year": spec["year"],
                               "band": 0, "col": hexc(lerp(c0, c1, t))},
                "geometry": {"type": "Polygon", "coordinates": [ring]},
            })

        # 2) 테두리 — 바깥부터 넣어야 코어가 위에 그려진다
        for half, extra, band in sorted(spec["halo"], key=lambda h: -h[2]):
            ring = buffer_line(spec["center"], [half + extra] * len(spec["center"]), coslat)
            feats.append({
                "type": "Feature",
                "properties": {"name": name, "kind": spec["kind"], "year": spec["year"],
                               "band": band, "col": avg},
                "geometry": {"type": "Polygon", "coordinates": [ring]},
            })
            print(f"{name} band{band}: 반폭 {half + extra}m")
        print(f"{name} 코어: 반폭 {spec['half_w']}m · {spec['segments']}토막 · "
              f"{hexc(c0)} → {hexc(c1)}")

    d["features"] = feats
    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    print(f"교체 {len(SITES)}곳 · 기존 이름 중복 제거 {dropped}개 · 전체 피처 {len(feats)}개")
    print("저장", PATH)


main()
