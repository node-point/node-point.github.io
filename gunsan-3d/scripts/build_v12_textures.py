#!/usr/bin/env python3
"""군산 3D 타임맵 v12 — V-03. 매립 전 옛 섬 몸통 전용 '저채도 숲·녹지' 텍스처.

무엇을 바꿨나
  v11 은 매립 전 옛 섬(오식도·비응도·내초도 등)의 몸통을 2026년 논밭 항공사진(v9_field) 패턴으로
  채워, 1930년 화면 섬 안쪽에 현대 농지 격자·건물군·검은 사각 블록이 그대로 보였다(V-03).
  v12 는 같은 산림 픽셀에서 뽑은 초목 타일(img/v8_forest.png)을 저채도·저대비로 눌러
  섬 몸통 전용 타일(img/v12_island_forest.png)을 만든다. 현대 논밭 격자가 사라지고
  섬 전체가 옅은 녹지·숲 결로 이어진다. (산 구릉 위에는 v8/v11 forest 레이어가 따로 덮인다.)

사용법: python3 scripts/build_v12_textures.py
결과: img/v12_island_forest.png (512×512)
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "img", "v8_forest.png")
DST = os.path.join(ROOT, "img", "v12_island_forest.png")


def main():
    a = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
    # 1) 휘도 기준 저채도 변환 — 기존 산림 타일의 세밀한 결은 살리되 색기는 45% 남긴다
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    desat = np.stack([lum, lum, lum], -1)
    base = a * 0.45 + desat * 0.55
    # 2) 대비 완화 (현대 항공사진의 또렷한 격자·그림자 흔적을 눌러 옛 섬 녹지처럼)
    mean = base.mean(axis=(0, 1), keepdims=True)
    base = mean + (base - mean) * 0.78
    # 3) 저채도 녹지 색조(올리브-그린)로 색 균형 — 밝기는 0.86배
    tint = np.array([0.90, 0.99, 0.86], np.float32)
    out = np.clip(base * tint * 0.86, 0, 255).astype(np.uint8)
    Image.fromarray(out, "RGB").save(DST, optimize=True)
    m = out.reshape(-1, 3).mean(0)
    print("저장", DST, out.shape, "평균 RGB", [round(float(x), 1) for x in m])


if __name__ == "__main__":
    main()
