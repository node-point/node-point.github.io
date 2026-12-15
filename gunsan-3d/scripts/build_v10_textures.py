#!/usr/bin/env python3
"""v10 — 자연 갯벌 표면 타일(새만금 흔적 0%).

왜 새로 만드나
  v9 의 갯벌 타일(img/v9_tidal1~2.jpg)은 2026년 위성에서 '새만금 하구(126.560,35.760)'와
  '선유도 앞(126.480,35.790)' 창을 그대로 떠 왔다. 그 창에는 새만금 도류제·직선 인공 제방·
  경지정리된 사각 논이 찍혀 있어, 1930년 화면 갯벌 한가운데에 21세기 구조물이 그대로 보였다.

  v10 은 사람이 만든 구조물이 **한 줄도 없는** 자연 갯벌만으로 타일을 새로 짠다.
    · 원본: 함평만 조간대(전남 함평 앞바다)의 순수 자연 갯벌 — 갯골이 나무뿌리처럼 갈라지는
      구역만 골라 잘랐다. 인공 제방·도류제·양식장·경지정리 사각 논·마을이 없다.
    · 톤: 군산 갯벌의 회갈색으로 색을 맞춘다(주변 바다·땅과 이어지는 빛).
    · 결: 멀리서 본 갯벌은 거의 고른 뻘빛이다. 원본의 강한 무늬는 눌러(고주파 감쇠) 격자
      반복이 눈에 띄지 않게 하고, 큰 얼룩은 주기 노이즈로 따로 얹어 타일마다 같은 무늬가
      되풀이되지 않게 한다.
    · 이음매: 가장자리를 반대편과 서로 스며들게 해(seamless) 이어 붙일 때 선이 없다.

출력
  img/v10_tidal1.jpg  1024  (갯골 결 — 갯벌 코어)
  img/v10_tidal2.jpg  1024  (넓은 결 — 코어 위에 다른 축척으로 겹쳐 반복감을 흐린다)
  data/v10_texture_color.json  측정값·원본 좌표

usage: python3 scripts/build_v10_textures.py
"""
import json
import math
import os
import urllib.request

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v10', 'cache')
IMG = os.path.join(ROOT, 'img')
DATA = os.path.join(ROOT, 'data')
ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
UA = {'User-Agent': 'gunsan-timemap-v10/1.0 (local build)'}
S = 1024
TARGET = (109, 111, 101)      # 군산 드러난 갯벌의 회갈색

# 자연 갯벌 원본 — 함평만 조간대. z15 = 약 3.86 m/px
SRC = {'name': '함평만 조간대(전남 함평 앞바다) 순수 자연 갯벌',
       'lon': 126.345, 'lat': 35.020, 'z': 15, 'origin_tile': (27878, 12971),
       'box': (420, 1000, 830, 1410)}


def tilexy(lon, lat, z):
    n = 2 ** z
    return (int((lon + 180) / 360 * n),
            int((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n))


def fetch(z, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f'{z}_{x}_{y}.jpg')
    if os.path.exists(p) and os.path.getsize(p) > 1200:
        return p
    for _ in range(3):
        try:
            req = urllib.request.Request(ESRI.format(z=z, y=y, x=x), headers=UA)
            data = urllib.request.urlopen(req, timeout=40).read()
            if len(data) > 900:
                open(p, 'wb').write(data)
                return p
        except Exception as e:  # noqa: BLE001
            print('  retry', x, y, e, flush=True)
    return None


def block_at(lon, lat, z, nx=12, ny=12):
    cx, cy = tilexy(lon, lat, z)
    x0, y0 = cx - nx // 2, cy - ny // 2
    img = Image.new('RGB', (nx * 256, ny * 256))
    for i in range(nx):
        for j in range(ny):
            p = fetch(z, x0 + i, y0 + j)
            if p:
                img.paste(Image.open(p).convert('RGB'), (i * 256, j * 256))
    return img, (x0, y0)


def pnoise(n, cells, rng, smooth=1.0):
    g = rng.random((cells, cells)).astype(np.float64)
    g = np.pad(g, 2, mode='wrap')
    up = ndi.zoom(g, (n + 4 * cells) / cells, order=3)
    c = 2 * cells
    up = up[c:c + n, c:c + n]
    if smooth:
        up = ndi.gaussian_filter(up, smooth * n / 256, mode='wrap')
    lo, hi = float(up.min()), float(up.max())
    return ((up - lo) / max(1e-6, hi - lo)).astype(np.float32)


def seamless(a, band=110):
    a = a.astype(np.float32).copy()
    t = np.linspace(0.0, 1.0, band)[None, :, None]
    left, right = a[:, :band].copy(), a[:, -band:].copy()
    a[:, :band] = left * (1 - t) + right * t
    t2 = np.linspace(0.0, 1.0, band)[:, None, None]
    top, bot = a[:band].copy(), a[-band:].copy()
    a[:band] = top * (1 - t2) + bot * t2
    return a


def colour_match(a, target):
    m = a.reshape(-1, 3).mean(0)
    return np.clip((a - m) + np.array(target, dtype=np.float32), 0, 255)


def build(crop, out_name, keep_mid, sigma, mottle, seed, rotate=False, keep_hi=0.16):
    """자연 갯벌 사진 → 반복감 없는 주기 타일.

    갯벌을 화면 축척(줌 12.75 = 18.4m/px)에서 보면 거의 고른 뻘빛이다. 그래서 사진의
    큰 얼룩만 아주 옅게 남기고(진폭 ±2단계) 나머지는 주기 노이즈로 새로 얹는다.
    이렇게 하면 (1) 사람이 만든 직선 구조물이 남지 않고 (2) 타일이 되풀이되어도 같은 무늬가
    눈에 띄지 않으며 (3) 이어 붙이는 자리에 이음매가 생기지 않는다.
    """
    a = np.asarray(crop.convert('RGB')).astype(np.float32)
    if rotate:
        a = a[::-1, ::-1]
    a = np.asarray(Image.fromarray(a.astype(np.uint8)).resize((S, S), Image.LANCZOS)).astype(np.float32)
    a = colour_match(a, TARGET)
    lo = ndi.gaussian_filter(a, (sigma, sigma, 0))       # 큰 얼룩만
    lo = lo - lo.reshape(-1, 3).mean(0)
    lo = lo * 0.0                                        # (v10.1) 사진 잔결은 쓰지 않는다

    rng = np.random.default_rng(seed)
    out = np.zeros((S, S, 3), dtype=np.float32) + np.array(TARGET, dtype=np.float32)
    out += lo * keep_mid
    # 실제 갯골·모래톱의 잔 결 — 180° 돌린 같은 결을 반씩 섞어
    #   윗변과 아랫변, 왼변과 오른변이 저절로 같은 값이 되게 한다(이음매 0).
    hi = a - ndi.gaussian_filter(a, (10, 10, 0))
    hi = hi * 0.0   # 대칭 잔결은 확대 화면에서 거울선으로 보였다 — 주기 노이즈만 쓴다
    out += hi * keep_hi
    # 주기 노이즈 — 타일 크기에서 정확히 한 주기가 돌아 이음매가 없다
    m = ((pnoise(S, 3, rng, 1.2) - 0.5) * mottle + (pnoise(S, 7, rng, 1.0) - 0.5) * mottle * 0.7
         + (pnoise(S, 18, rng, 0.8) - 0.5) * mottle * 0.5 + (pnoise(S, 42, rng, 0.6) - 0.5) * mottle * 0.3)
    out += m[..., None] * np.array([1.0, 0.97, 0.93], dtype=np.float32)
    # 모래알 결
    out += rng.normal(0, 2.0, (S, S, 3)).astype(np.float32)
    out = ndi.gaussian_filter(out, (0.45, 0.45, 0))
    out = colour_match(np.clip(out, 0, 255), TARGET)

    path = os.path.join(IMG, os.path.basename(out_name))
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(
        path, quality=90, optimize=True, subsampling=1)
    st = {
        'file': 'img/' + os.path.basename(path),
        'source': SRC['name'],
        'source_window': {'lon': SRC['lon'], 'lat': SRC['lat'], 'z': SRC['z'], 'box': SRC['box']},
        'size': S,
        'source_px': crop.size[0],
        'ground_km': round(crop.size[0] * 3.86 / 1000, 2),
        'mean': [round(float(v), 1) for v in out.reshape(-1, 3).mean(0)],
        'std': [round(float(v), 1) for v in out.reshape(-1, 3).std(0)],
        'photo_lowpass_weight': keep_mid,
        'photo_grain_weight': keep_hi,
        'edge_gap': round(float(np.abs(out[0] - out[-1]).mean() + np.abs(out[:, 0] - out[:, -1]).mean()), 2),
    }
    print(' ', st, os.path.getsize(path) // 1024, 'KB', flush=True)
    return st


def main():
    os.makedirs(IMG, exist_ok=True)
    base, origin = block_at(SRC['lon'], SRC['lat'], SRC['z'])
    ox = (SRC['origin_tile'][0] - origin[0]) * 256
    oy = (SRC['origin_tile'][1] - origin[1]) * 256
    x1, y1, x2, y2 = SRC['box']
    crop = base.crop((x1 - ox, y1 - oy, x2 - ox, y2 - oy))
    print('crop', crop.size, flush=True)
    rep = {'note': '자연 갯벌(함평만 조간대)만으로 만든 타일 — 직선 인공 제방·도류제·사각 논 0%',
           'target': list(TARGET), 'tiles': []}
    rep['tiles'].append(build(crop, 'v10_tidal1.jpg', keep_mid=0.16, sigma=22.0, mottle=19, seed=1001, keep_hi=0.0))
    rep['tiles'].append(build(crop, 'v10_tidal2.jpg', keep_mid=0.10, sigma=30.0, mottle=25, seed=2002, keep_hi=0.0,
                              rotate=True))
    json.dump(rep, open(os.path.join(DATA, 'v10_texture_color.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    for i, f in enumerate(['v10_tidal1.jpg', 'v10_tidal2.jpg']):
        t = Image.open(os.path.join(IMG, f))
        sheet = Image.new('RGB', (t.size[0] * 2, t.size[1] * 2))
        for a in range(2):
            for b in range(2):
                sheet.paste(t, (b * t.size[0], a * t.size[1]))
        sheet.resize((820, 820), Image.LANCZOS).save(os.path.join(CACHE, f'tiled{i + 1}.png'))
    print('done', flush=True)


if __name__ == '__main__':
    main()
