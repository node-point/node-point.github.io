#!/usr/bin/env python3
"""군산 3D 타임맵 v7 — 바다·갯벌 표면 텍스처 생성.

v6까지는 매립 이전 바다·갯벌을 단색(#0c4067·#5b5344)으로 칠해 '그림판 덮개'처럼 보였다.
v7은 실제 위성사진에서 잰 물빛·갯벌색을 기준으로, 이음매 없이 반복되는 표면 텍스처를 만들어
그 텍스처로 덮는다. 색 기준값은 Esri World Imagery(군산 앞바다·새만금) 표본의 중앙값이다.

  · v7_sea.png   — 바다: 실측 중앙값 #0A2631 근처의 짙은 청록, 저주파 얼룩 + 잔물결
  · v7_flat.png  — 새만금 안쪽 갯벌: 물이 빠진 갯벌과 얕은 물이 섞인 muddy teal
  · v7_mud.png   — 드러난 갯벌: 회갈색 모래 + 조수 골(물길)

사용법: python3 scripts/build_v7_textures.py
결과: img/v7_sea.png, img/v7_flat.png, img/v7_mud.png (1024×1024, 타일 반복)
"""
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "img")
SIZE = 1024


def tile_noise(freq, size=SIZE, rng=None):
    """이음매 없이 반복되는 부드러운 잡음 (0~1)."""
    rng = rng or np.random.default_rng(0)
    g = rng.random((freq, freq)).astype(np.float32)
    big = np.tile(g, (3, 3))
    im = Image.fromarray((big * 255).astype(np.uint8), mode="L").resize(
        (freq * 3 * (size // freq), freq * 3 * (size // freq)), Image.BICUBIC)
    arr = np.asarray(im).astype(np.float32) / 255.0
    h = arr.shape[0]
    off = (h - size) // 2
    return arr[off:off + size, off:off + size]


def fbm(octaves, base=3, size=SIZE, rng=None, gain=0.5):
    """여러 주파수를 겹친 프랙탈 잡음 (−1~1)."""
    rng = rng or np.random.default_rng(1)
    out = np.zeros((size, size), np.float32)
    amp = 1.0
    total = 0.0
    for i in range(octaves):
        f = base * (2 ** i)
        if f > size // 2:
            break
        out += amp * (tile_noise(f, size, rng) - 0.5) * 2.0
        total += amp
        amp *= gain
    return out / max(total, 1e-6)


def mix(c1, c2, t):
    c1 = np.array(c1, np.float32)
    c2 = np.array(c2, np.float32)
    return c1[None, None, :] * (1 - t)[..., None] + c2[None, None, :] * t[..., None]


def save(arr, name):
    os.makedirs(OUT, exist_ok=True)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    p = os.path.join(OUT, name)
    im.save(p, optimize=True)
    print(f"{name}: {im.size[0]}×{im.size[1]} · {os.path.getsize(p) / 1024:.0f} KB")


def sea():
    rng = np.random.default_rng(11)
    deep = (9, 33, 43)          # 실측 짙은 바다 #0A2631
    mid = (13, 44, 53)
    shallow = (30, 78, 80)      # 얕은 여울

    lo = fbm(3, base=2, rng=rng)          # 큰 얼룩
    hi = fbm(5, base=24, rng=rng)         # 잔물결
    sheen = fbm(4, base=8, rng=rng)

    t = np.clip(0.42 + lo * 0.55, 0, 1)
    base = mix(deep, mid, t)
    sh = np.clip((sheen - 0.12) * 1.5, 0, 1) * np.clip(lo * 0.6 + 0.45, 0, 1)
    base = base * (1 - sh[..., None] * 0.55) + np.array(shallow, np.float32)[None, None, :] * (sh[..., None] * 0.55)
    base += (hi * 4.6)[..., None]
    return base


def flat():
    """새만금 안쪽 — 물이 남은 얕은 갯벌과 마른 모래톱이 섞인다."""
    rng = np.random.default_rng(23)
    water = (20, 47, 49)
    wetmud = (62, 66, 57)
    sand = (112, 104, 85)

    lo = fbm(3, base=2, rng=rng)
    mid = fbm(4, base=6, rng=rng)
    hi = fbm(5, base=16, rng=rng)

    a = np.clip(0.5 + lo * 1.05, 0, 1)              # 물↔갯벌 비율 (큰 덩어리로 갈린다)
    base = mix(water, wetmud, a)
    b = np.clip(0.5 + mid * 0.8, 0, 1) * np.clip(a * 1.25, 0, 1)   # 마른 모래톱
    base = base * (1 - b[..., None] * 0.62) + np.array(sand, np.float32)[None, None, :] * (b[..., None] * 0.62)
    rp = ridges(rng=np.random.default_rng(61), waves=22, warp=3.4)
    base = base * (1 - rp[..., None] * 0.035) + np.array((148, 148, 126), np.float32)[None, None, :] * (rp[..., None] * 0.035)
    base += (hi * 10.0)[..., None]
    return base


def ridges(size=SIZE, waves=64, rng=None, warp=1.6):
    """갯벌의 조수 리플(모래 능선) — 물결 모양의 가는 능선을 겹친다 (0~1)."""
    rng = rng or np.random.default_rng(5)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    phase = (yy / size) * waves * 2 * np.pi
    # 위상을 부드럽게 흔들어 곧은 줄이 아니라 물결처럼 보이게
    w1 = fbm(3, base=2, rng=rng) * warp
    w2 = fbm(3, base=4, rng=rng) * (warp * 0.5)
    phase = phase + w1 * 2 * np.pi + w2 * 2 * np.pi
    r = 0.5 + 0.5 * np.sin(phase)
    return r ** 1.6


def mud():
    """드러난 갯벌 — 회갈색 모래 + 조수 리플 + 조수 골(물길)."""
    rng = np.random.default_rng(37)
    dark = (72, 66, 55)
    mid = (98, 91, 77)
    sand = (128, 118, 99)

    lo = fbm(3, base=2, rng=rng)
    mid_n = fbm(4, base=6, rng=rng)
    hi = fbm(6, base=26, rng=rng)
    t = np.clip(0.5 + lo * 0.5, 0, 1)
    base = mix(dark, mid, t)
    s_ = np.clip(0.45 + mid_n * 0.55, 0, 1)
    base = base * (1 - s_[..., None] * 0.38) + np.array(sand, np.float32)[None, None, :] * (s_[..., None] * 0.38)
    # 조수 리플 — 능선과 골이 번갈아 (질감의 핵심)
    rp = ridges(rng=np.random.default_rng(51))
    base = base * (1 - rp[..., None] * 0.045) + np.array((140, 130, 110), np.float32)[None, None, :] * (rp[..., None] * 0.045)
    # 잔 입자
    base += (hi * 11.0)[..., None]

    S = SIZE
    big = Image.new("L", (S * 3, S * 3), 0)
    d = ImageDraw.Draw(big)
    for _ in range(90):
        x = rng.integers(0, S * 3)
        y = rng.integers(0, S * 3)
        ang = rng.random() * 6.283
        pts = [(x, y)]
        for _step in range(rng.integers(6, 24)):
            ang += (rng.random() - 0.5) * 0.9
            x += np.cos(ang) * rng.integers(8, 26)
            y += np.sin(ang) * rng.integers(8, 26)
            pts.append((x, y))
        d.line(pts, fill=int(rng.integers(90, 170)), width=int(rng.integers(1, 4)))
    ch = np.asarray(big).astype(np.float32)[S:2 * S, S:2 * S] / 255.0
    from PIL import ImageFilter
    ch_img = Image.fromarray((ch * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(1.4))
    ch = np.asarray(ch_img).astype(np.float32) / 255.0
    base = base * (1 - ch[..., None] * 0.34) + np.array((66, 60, 50), np.float32)[None, None, :] * (ch[..., None] * 0.34)
    return base


if __name__ == "__main__":
    save(sea(), "v7_sea.png")
    save(flat(), "v7_flat.png")
    save(mud(), "v7_mud.png")
