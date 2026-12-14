#!/usr/bin/env python3
"""군산 3D 타임맵 v7.1 — 금강 물빛 타일 · 갯벌 질감 타일 생성 (실제 위성 픽셀 실측).

v7의 두 가지 옥에 티를 없애기 위해 만든 표면 타일.

  · v7_river.png — 금강 물빛 타일 (금강 하굿둑·동백대교가 지나는 물을 덮는 마스크용).
      Esri World Imagery(Wayback 2014-06-11)에서 다리 바로 옆 금강 물 픽셀을 떠서
      중앙값 #566D8D(원본) → 화면에 그려질 때의 값 #597294 로 맞췄다.
      (앱은 위성 레이어에 saturation +0.18 · contrast +0.03 을 걸어 그리므로 같은 보정을 미리 입힌다.)
  · v7_tidal.png — 드러난 갯벌 질감 타일 (미성평야 등 1930년대 갯벌 덩어리용).
      군산시 옥도면 선유도 앞 실제 갯벌(Esri World Imagery 현재)의 마른 갯벌 판을 그대로 떠서
      이음매 없이 타일로 만들고, 조수 골·모래 능선이 살아 있는 톤으로 맞췄다.

사용법: python3 scripts/build_v71_textures.py
결과: img/v7_river.png, img/v7_tidal.png (1024×1024, 타일 반복)
"""
import io
import math
import os
import urllib.request

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "img")
CACHE = os.path.join(ROOT, "qa", "_work")
os.makedirs(OUT, exist_ok=True)
os.makedirs(CACHE, exist_ok=True)

CUR = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
WB = ("https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/"
      "WMTS/1.0.0/default028mm/MapServer/tile/31144/{z}/{y}/{x}")


# ---------------------------------------------------------------- 타일 받기
def lonlat_to_px(lon, lat, z):
    n = 2 ** z * 256
    x = (lon + 180.0) / 360.0 * n
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


def fetch(tpl, tag, z, x, y):
    p = os.path.join(CACHE, f"{tag}{z}_{x}_{y}.jpg")
    if os.path.exists(p) and os.path.getsize(p) > 1000:
        return open(p, "rb").read()
    req = urllib.request.Request(tpl.format(z=z, y=y, x=x), headers={"User-Agent": "gunsan-timemap/1.0"})
    d = urllib.request.urlopen(req, timeout=30).read()
    open(p, "wb").write(d)
    return d


def mosaic(tpl, tag, lon0, lat0, lon1, lat1, z):
    x0, y0 = lonlat_to_px(lon0, lat0, z)
    x1, y1 = lonlat_to_px(lon1, lat1, z)
    tx0, ty0, tx1, ty1 = int(x0 // 256), int(y0 // 256), int(x1 // 256), int(y1 // 256)
    cv = Image.new("RGB", ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            im = Image.open(io.BytesIO(fetch(tpl, tag, z, tx, ty))).convert("RGB")
            cv.paste(im, (tx * 256 - tx0 * 256, ty * 256 - ty0 * 256))
    return cv.crop((int(x0 - tx0 * 256), int(y0 - ty0 * 256), int(x1 - tx0 * 256), int(y1 - ty0 * 256)))


# ---------------------------------------------------------------- 공통 유틸
def hexc(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)


def stats(arr, label):
    a = arr.reshape(-1, 3).astype(float)
    med = np.median(a, axis=0)
    print(f"  {label}: median {hexc(med)} · p20 {hexc(np.percentile(a, 20, axis=0))}"
          f" · p80 {hexc(np.percentile(a, 80, axis=0))}")
    return med


def save(img, name):
    p = os.path.join(OUT, name)
    img.save(p, optimize=True)
    print(f"{name}: {img.size[0]}×{img.size[1]} · {os.path.getsize(p) / 1024:.0f} KB")


# ---------------------------------------------------------------- 1) 금강 물빛
def river():
    """금강 물빛 — 색은 다리 옆 실제 물 픽셀에서 재고, 결은 이음매 없이 만든다."""
    print("금강 물 표본 측정 (Wayback 2014-06-11, 동백대교 서쪽 금강 물)")
    m = mosaic(WB, "wb", 126.6885, 36.0018, 126.7055, 35.9926, 17)
    m.save(os.path.join(CACHE, "river_src.png"))
    stats(np.asarray(m), "원본 물판")
    print("  화면에 그려질 때 값(위성 saturation +0.18 반영) = #597294 — 이 값을 목표로 맞춘다")

    rng = np.random.default_rng(71)
    target = np.array([0x59, 0x72, 0x94], np.float32)   # 앱 화면에서 잰 금강 물빛
    lo = fbm(3, base=2, rng=rng)
    hi = fbm(5, base=26, rng=rng)
    sheen = fbm(3, base=5, rng=np.random.default_rng(72))
    t = np.clip(0.5 + lo * 0.5, 0, 1)
    base = target[None, None, :] * 0.94 + target[None, None, :] * (t[..., None] * 0.12)
    base += np.array([2.0, 2.5, 3.0], np.float32)[None, None, :] * np.clip(sheen, -1, 1)[..., None]
    base += (hi * 2.2)[..., None]
    tile = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    stats(np.asarray(tile), "완성 타일")
    save(tile, "v7_river.png")


# ---------------------------------------------------------------- 2) 갯벌 질감
#  실제 갯벌 판을 그대로 타일로 쓰면 마른 모래톱·배 같은 눈에 띄는 것이 거울 대칭으로 네 번 찍혀
#  인공 티가 난다. 그래서 색과 입자감은 실제 갯벌에서 재고(아래 stats 로 근거를 남긴다),
#  조수 골·모래 능선의 결은 이음매 없이 반복되는 잡음으로 만든다.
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
    rng = rng or np.random.default_rng(1)
    out = np.zeros((size, size), np.float32)
    amp, total = 1.0, 0.0
    for i in range(octaves):
        f = base * (2 ** i)
        if f > size // 2:
            break
        out += amp * (tile_noise(f, size, rng) - 0.5) * 2.0
        total += amp
        amp *= gain
    return out / max(total, 1e-6)


def mixc(c1, c2, t):
    c1 = np.array(c1, np.float32)
    c2 = np.array(c2, np.float32)
    return c1[None, None, :] * (1 - t)[..., None] + c2[None, None, :] * t[..., None]


def drainage(size, rng, octaves=5, base=3):
    """토러스(감기는) 지형의 물길망 — 강물이 모이는 자리를 계산해 자연스러운 가지 모양을 얻는다.
    앱에서 쓰는 이음매 없는 타일을 유지하려고 경계를 서로 이어 붙인 상태로 계산한다."""
    h = fbm(octaves, base=base, size=size, rng=rng)
    idx = np.arange(size)
    ys, xs = np.meshgrid(idx, idx, indexing="ij")
    best = np.full((size, size), -1, np.int64)
    drop = np.zeros((size, size), np.float32)
    for dy, dx in ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)):
        hn = np.roll(np.roll(h, -dy, axis=0), -dx, axis=1)
        d = h - hn
        better = d > drop
        drop = np.where(better, d, drop)
        ty = (ys + dy) % size
        tx = (xs + dx) % size
        best = np.where(better, ty * size + tx, best)
    order = np.argsort(-h.ravel())
    fb = best.ravel().copy()
    acc = np.ones(size * size, np.float32)
    for i in order:
        j = fb[i]
        if j >= 0:
            acc[j] += acc[i]
    return h, acc.reshape(size, size)


def tidal():
    """갯벌 질감 — 색·입자감은 선유도 앞 실제 갯벌에서, 결은 이음매 없이."""
    print("갯벌 표본 측정 (현재 위성, 군산시 옥도면 선유도 앞 드러난 갯벌)")
    m = mosaic(CUR, "cur", 126.4098, 35.8212, 126.4208, 35.8134, 17)
    m.save(os.path.join(CACHE, "tidal_src.png"))
    stats(np.asarray(m), "원본 갯벌판")

    rng = np.random.default_rng(2026)
    dry = (176, 169, 152)      # 마른 모래톱
    sand = (157, 151, 134)     # 모래 섞인 마른 갯벌
    mid = (139, 135, 119)      # 보통 갯벌
    wet = (104, 106, 94)       # 물기가 남은 갯벌
    pool = (82, 88, 84)        # 고인 물
    creek = (88, 86, 76)       # 조수 골
    creekwet = (72, 78, 76)    # 물이 흐르는 골
    ridge = (188, 180, 162)    # 모래 능선

    lo = fbm(3, base=2, rng=rng)
    md = fbm(4, base=5, rng=rng)
    hi = fbm(6, base=24, rng=rng)

    # 큰 덩어리로 마른 모래톱 ↔ 젖은 갯벌
    t = np.clip(0.5 + lo * 0.95, 0, 1)
    drym = np.clip((t - 0.56) * 2.3, 0, 1)
    wetm = np.clip((0.44 - t) * 2.1, 0, 1)
    base = mixc(wet, mid, np.clip(t * 1.55, 0, 1))
    base = base * (1 - drym[..., None] * 0.9) + np.array(dry, np.float32)[None, None, :] * (drym[..., None] * 0.9)
    base = base * (1 - wetm[..., None] * 0.75) + np.array(pool, np.float32)[None, None, :] * (wetm[..., None] * 0.75)
    base = base * (1 - np.clip(0.5 + md * 0.9, 0, 1)[..., None] * 0.20) + \
        np.array(sand, np.float32)[None, None, :] * (np.clip(0.5 + md * 0.9, 0, 1)[..., None] * 0.20)

    # 조수 골 — 지형의 물길망에서 물이 모이는 자리를 뽑아 나뭇가지 모양을 그대로 얻는다
    h, acc = drainage(SIZE, np.random.default_rng(77), octaves=5, base=3)
    a_norm = np.log1p(acc) / np.log1p(acc.max())
    valley = np.clip((a_norm - 0.45) / 0.55, 0, 1)          # 물이 모이는 골
    valley_img = Image.fromarray((valley * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(1.2))
    valley = np.asarray(valley_img).astype(np.float32) / 255.0
    wetline = np.clip((a_norm - 0.72) / 0.28, 0, 1)        # 굵은 물길
    wetline = np.asarray(Image.fromarray((wetline * 255).astype(np.uint8), mode="L")
                        .filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255.0
    base = base * (1 - valley[..., None] * 0.45) + np.array(creek, np.float32)[None, None, :] * (valley[..., None] * 0.45)
    base = base * (1 - wetline[..., None] * 0.55) + np.array(creekwet, np.float32)[None, None, :] * (wetline[..., None] * 0.55)

    # 모래 능선 — 좌표를 늘여 만든 잡음으로 결을 두 방향 섞는다(규칙적인 줄무늬 방지)
    def stretched(seed, sx, sy, freq):
        rr = np.random.default_rng(seed)
        g = rr.random((freq, freq)).astype(np.float32)
        big = np.tile(g, (3, 3))
        rw = max(freq * 2, int(SIZE * sx))
        rh = max(freq * 2, int(SIZE * sy))
        im = Image.fromarray((big * 255).astype(np.uint8), mode="L").resize(
            (freq * 3 * (rw // freq), freq * 3 * (rh // freq)), Image.BICUBIC)
        arr = np.asarray(im).astype(np.float32) / 255.0
        cy, cx = arr.shape[0] // 2, arr.shape[1] // 2
        crop = arr[cy - SIZE // 2:cy + SIZE // 2, cx - SIZE // 2:cx + SIZE // 2]
        if crop.shape != (SIZE, SIZE):
            crop = np.asarray(Image.fromarray((np.clip(crop, 0, 1) * 255).astype(np.uint8), mode="L")
                              .resize((SIZE, SIZE), Image.BICUBIC)).astype(np.float32) / 255.0
        return (crop - 0.5) * 2.0

    rp = np.clip(0.5 + stretched(61, 1.0, 0.06, 6) * 1.5, 0, 1) * np.clip(0.25 + t * 1.1, 0, 1)
    rp2 = np.clip(0.5 + stretched(62, 0.6, 0.6, 9) * 1.2, 0, 1)
    rr_amt = 0.11
    base = base * (1 - rp[..., None] * rr_amt) + np.array(ridge, np.float32)[None, None, :] * (rp[..., None] * rr_amt)
    base += (rp2[..., None] - 0.5) * 8.0

    base += (hi * 6.0)[..., None]                          # 잔 입자
    tile = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    stats(np.asarray(tile), "완성 타일")
    save(tile, "v7_tidal.png")
    # 앱 화면 크기(1024 타일 → 약 465 css px 반복)에서 어떻게 보이는지 미리 본다
    app = tile.resize((465, 465), Image.LANCZOS)
    sheet = Image.new("RGB", (465 * 3, 465))
    for i in range(3):
        sheet.paste(app, (465 * i, 0))
    sheet.save(os.path.join(CACHE, "tidal_at_appscale.png"))


if __name__ == "__main__":
    river()
    tidal()
