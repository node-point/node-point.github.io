#!/usr/bin/env python3
"""v7 스크린샷에서 '검은 막대기'(교량 마스크) 픽셀과 그 주변 금강 물빛을 실측한다."""
import sys

import numpy as np
from PIL import Image

path = sys.argv[1]
im = Image.open(path).convert("RGB")
a = np.asarray(im).astype(float)
h, w, _ = a.shape
lum = a.mean(axis=2)

# 화면 위쪽 절반, HUD(왼쪽 아래·상단) 밖에서 아주 어두운 픽셀을 찾는다
mask = np.zeros((h, w), bool)
mask[: int(h * 0.55), int(w * 0.25): int(w * 0.95)] = True
dark = (lum < 55) & mask
ys, xs = np.nonzero(dark)
print("dark px:", len(xs))
if len(xs):
    # 간단 군집화
    pts = list(zip(xs, ys))
    groups = []
    for x, y in pts:
        for g in groups:
            if abs(g["cx"] - x) < 30 and abs(g["cy"] - y) < 30:
                g["pts"].append((x, y))
                g["cx"] = sum(p[0] for p in g["pts"]) / len(g["pts"])
                g["cy"] = sum(p[1] for p in g["pts"]) / len(g["pts"])
                break
        else:
            groups.append({"pts": [(x, y)], "cx": x, "cy": y})
    groups.sort(key=lambda g: -len(g["pts"]))
    for g in groups[:6]:
        gx = [p[0] for p in g["pts"]]
        gy = [p[1] for p in g["pts"]]
        cols = a[gy, gx]
        print(f"  group n={len(g['pts'])} x={min(gx)}-{max(gx)} y={min(gy)}-{max(gy)} "
              f"mean={cols.mean(axis=0).round(0)}")

# 각 그룹 주변 고리(반경 12~26px)의 물빛
def ring(x0, x1, y0, y1, r0=14, r1=30):
    cs = []
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for y in range(max(0, int(cy - r1)), min(h, int(cy + r1))):
        for x in range(max(0, int(cx - r1)), min(w, int(cx + r1))):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if r0 <= d <= r1 and lum[y, x] > 70:
                cs.append(a[y, x])
    if cs:
        c = np.array(cs)
        print(f"   주변 물빛 median=#%02X%02X%02X p25=#%02X%02X%02X p75=#%02X%02X%02X" % (
            *np.median(c, axis=0).astype(int), *np.percentile(c, 25, axis=0).astype(int),
            *np.percentile(c, 75, axis=0).astype(int)))
    return np.median(np.array(cs), axis=0) if cs else None


print("주변 물빛:")
for g in groups[:4]:
    if len(g["pts"]) < 40:
        continue
    gx = [p[0] for p in g["pts"]]
    gy = [p[1] for p in g["pts"]]
    print(f" group x={min(gx)}-{max(gx)} y={min(gy)}-{max(gy)}")
    ring(min(gx), max(gx), min(gy), max(gy))
