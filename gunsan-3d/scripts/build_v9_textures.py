#!/usr/bin/env python3
"""v9 — 옛 논밭·갯벌 표면 항공사진 타일을 2026년 실제 위성에서 다시 뜬다.

왜 다시 만드나
  지도는 줌 12.75 에서 **화면 1024px 이 약 18.8km** 를 덮는다. v8 타일은 1024px 이 1.6km 짜리라
  화면에서 12배로 늘어나 뭉개졌다 — 논밭이 '색 판', 갯벌이 매끈한 '찰흙 덩어리'로 보인 이유다.

  v9 는 위성 z=14 원본(약 7.8m/px)에서 **1024px ≈ 7.9km** 창을 떠 2048 로 키워 타일을 만든다.
  pixelRatio 를 2.3~3.6 으로 잡아 화면 축척과 거의 1:1 이 되므로, 논두렁·밭고랑·농로와
  갯골(갯벌 물길)·모래톱이 실제 항공사진 비율 그대로 보인다.
  논밭 타일 3종을 서로 다른 축척(pixelRatio)으로 겹쳐 깔아 같은 무늬의 반복을 흐린다.

출력
  img/v9_field1.png ~ v9_field3.png   논밭 항공사진 2048 (김제·만경·옥구·새만금 평야)
  img/v9_tidal1.png ~ v9_tidal2.png   드러난 갯벌 2048 (새만금 하구·선유도 앞 갯골)
  data/v9_texture_color.json          측정값 + 고른 창 기록

usage: python3 scripts/build_v9_textures.py [field|tidal|all]
"""
import json
import math
import os
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v9', 'tex')
IMG = os.path.join(ROOT, 'img')
ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
UA = {'User-Agent': 'gunsan-timemap-v9/1.0 (local build)'}
Z = 14
WIN = 1024                 # 창 = 약 7.9km
OUT = 768                  # 저장 타일 (화면에서 427 CSS px 로 그려진다 — 768이면 충분하고 GPU 메모리도 가볍다)


def tilexy(lon, lat, z=Z):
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


def block(lon0, lat0, w=2048, h=2048):
    """lon0·lat0 을 좌상단으로 하는 타일 블록(최소 w×h)을 받아 모자이크로."""
    x0, y0 = tilexy(lon0, lat0)
    nx, ny = math.ceil(w / 256), math.ceil(h / 256)
    img = Image.new('RGB', (nx * 256, ny * 256))
    got = 0
    for i in range(nx):
        for j in range(ny):
            p = fetch(Z, x0 + i, y0 + j)
            if p:
                img.paste(Image.open(p).convert('RGB'), (i * 256, j * 256))
                got += 1
    print(f'  block {lon0},{lat0}: {got}/{nx * ny} tiles', flush=True)
    return img


def seamless(a, band=150):
    a = a.astype(np.float32).copy()
    t = np.linspace(0.0, 1.0, band)[None, :, None]
    left, right = a[:, :band].copy(), a[:, -band:].copy()
    a[:, :band] = left * (1 - t) + right * t
    t2 = np.linspace(0.0, 1.0, band)[:, None, None]
    top, bot = a[:band].copy(), a[-band:].copy()
    a[:band] = top * (1 - t2) + bot * t2
    return a


def colour_match(a, target, keep):
    mean = a.reshape(-1, 3).mean(0)
    return np.clip((a - mean) * keep + np.array(target, dtype=np.float32), 0, 255)


def stats(a):
    V = a.mean(2)
    sat = a.max(2) - a.min(2)
    return {'lum': round(float(V.mean()), 1), 'sat': round(float(sat.mean()), 1),
            'bright': round(float((V > 168).mean()), 3), 'dark': round(float(((V < 72) & (sat > 14)).mean()), 3)}


def pick_window(img, kind, size=WIN):
    """창 안에 구름·큰 마을·호수가 없는 곳을 골라 낸다(구름은 반복되면 바로 티가 난다)."""
    from scipy import ndimage as ndi
    best = None
    W, H = img.size
    for dy in range(0, max(1, H - size + 1), 128):
        for dx in range(0, max(1, W - size + 1), 128):
            a = np.asarray(img.crop((dx, dy, dx + size, dy + size))).astype(np.float32)
            V = a.mean(2)
            sat = a.max(2) - a.min(2)
            bl = ndi.gaussian_filter(V, 4)
            edge = float((np.abs(V - bl) > 24).mean())
            cloud = float(((V > 188) & (sat < 14)).mean())
            bright = float((V > 165).mean())
            water = float(((V < 70) & (sat > 14)).mean())
            if kind == 'field':
                if bright > 0.09 or water > 0.12:
                    continue
                score = abs(edge - 0.085) + cloud * 30 + bright * 3 + max(0.0, water - 0.05) * 4
            else:
                if bright > 0.06:
                    continue
                score = abs(water - 0.12) + abs(edge - 0.09) + cloud * 30
            if best is None or score < best[0]:
                best = (score, dx, dy, {'edge': round(edge, 3), 'cloud': round(cloud, 4),
                                        'bright': round(bright, 3), 'water': round(water, 3),
                                        'lum': round(float(V.mean()), 1)}, a)
    if best is None:
        return None
    return best[1], best[2], best[3], best[4]


def build(kind, label, lon0, lat0, dx, dy, target, keep, out_name, size=WIN):
    img = block(lon0, lat0)
    if dx == 'auto':
        got = pick_window(img, kind, size)
        if got is None:
            raise SystemExit(f'{label}: 조건에 맞는 창이 없다')
        dx, dy, s, arr = got
        print(f'  auto window ({dx},{dy}) {s}', flush=True)
    else:
        arr = np.asarray(img.crop((dx, dy, dx + size, dy + size)).convert('RGB')).astype(np.float32)
        s = stats(arr)
    a = np.asarray(Image.fromarray(arr.astype(np.uint8)).resize((OUT, OUT), Image.LANCZOS)).astype(np.float32)
    a = seamless(a, band=170 if kind == 'field' else 44)
    a = colour_match(a, target, keep)
    a = np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(0.45 if kind == 'field' else 1.1)))
    out = os.path.join(IMG, os.path.basename(out_name).replace('.png', '.jpg'))
    # 항공사진은 PNG 로 저장하면 6MB 씩 부푼다 — 단독실행 HTML 무게 때문에 JPEG(품질 88)로 쓴다
    Image.fromarray(a).save(out, quality=88, optimize=True, subsampling=1)
    Image.fromarray(a).resize((640, 640), Image.LANCZOS).save(
        os.path.join(CACHE, 'prev_' + os.path.basename(out_name).replace('.png', '.jpg')), quality=89)
    print(f'  {kind} {label} ({dx},{dy}) {s} -> {out} {os.path.getsize(out) // 1024}KB', flush=True)
    return {'file': 'img/' + os.path.basename(out), 'source': label, 'block': [lon0, lat0],
            'window_px': [dx, dy, size],
            'ground_km': round(size * 7.7 / 1000, 1), 'size': OUT, 'stats': s,
            'mean': [round(float(v), 1) for v in a.reshape(-1, 3).mean(0)]}


def main():
    os.makedirs(IMG, exist_ok=True)
    only = sys.argv[1] if len(sys.argv) > 1 else 'all'
    rep_path = os.path.join(ROOT, 'data', 'v9_texture_color.json')
    report = {'field': [], 'tidal': []}
    if os.path.exists(rep_path):
        try:
            report = json.load(open(rep_path, encoding='utf-8'))
        except Exception:  # noqa: BLE001
            pass
    report.setdefault('field', [])
    report.setdefault('tidal', [])

    if only in ('all', 'field'):
        t = [92, 104, 83]         # 2014년 위성 속 군산 들녘 실제 색(중앙값 90,104,85)에 맞춤
        spots = [
            ('김제평야', 126.760, 35.900, 'auto', 0, 'img/v9_field1.png'),
            ('새만금 평야', 126.620, 35.900, 'auto', 0, 'img/v9_field2.png'),
            ('만경평야', 126.700, 35.850, 'auto', 0, 'img/v9_field3.png'),
        ]
        report['field'] = [build('field', *sp[:5], t, 0.92, sp[5]) for sp in spots]

    if only in ('all', 'tidal'):
        t = [109, 111, 101]       # 드러난 갯벌의 회녹색 회갈색(주변 바다·땅과 이어지는 톤)
        spots = [
            ('새만금 하구 갯골', 126.560, 35.760, 0, 0, 'img/v9_tidal1.png', 1024),
            ('선유도 앞 갯벌', 126.480, 35.790, 512, 640, 'img/v9_tidal2.png', 1024),
        ]
        report['tidal'] = [build('tidal', *sp[:5], t, 0.82, sp[5], sp[6]) for sp in spots]

    json.dump(report, open(rep_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('done', flush=True)


if __name__ == '__main__':
    main()
