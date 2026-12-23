#!/usr/bin/env python3
"""v13 — 1984~2013 공공 위성(Landsat Collection 2 Level-2, 30m) 진천연색 합성 + EPSG:3857 정사 매칭.
USGS/NASA Landsat via Microsoft Planetary Computer STAC (무인증 SAS 토큰).

재현: python3 scripts/build_v13_landsat.py 1984 1990 1995 2000 2005 2010 2013
  → 작업 폴더 landsat_out/ 의 PNG·WebP·meta.json 을 만든다. 고른 장면의 q90 WebP 를
    img/v13_sat_<연도>.webp 로 복사하고 data/v13_landsat.json(연도·촬영일·구름률·좌표)을 남기는 것은
    같은 폴더 산출물을 복사하는 별도 단계다.
  (rasterio · pyproj · numpy · Pillow 필요. 좌표 격자: lon 126.16~127.00, lat 35.70~36.20, 2400×1765,
   EPSG:3857, px 38.96 m — scripts/landsat_lib.py 의 target_grid 와 data/v13_landsat.json 의 grid 참고)
"""
import os, sys, json, math, time, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import landsat_lib as L
import numpy as np
from PIL import Image

OUT = os.environ.get('V13_LANDSAT_OUT', '/workspace/work_gunsan_v13_qa/_src/landsat_out')
os.makedirs(OUT, exist_ok=True)
BBOX = (126.16, 35.70, 127.00, 36.20)   # lonw, lats, lons, latn — 모든 zone 뷰와 Landsat path116 footprint 안
TARGET_W = 2400
# 36m grid -> compute H proportionally
W0, H0, tr0, _ = L.target_grid(*BBOX, px_m=36.0)
px = (L.merc_x(BBOX[2]) - L.merc_x(BBOX[0])) / TARGET_W
W, H, TR, BB = L.target_grid(*BBOX, px_m=px)
print('target grid', W, H, 'px_m', round(px,2), flush=True)

SCENES = sys.argv[1:] or ['1990']
# args can be ids or short labels
ALL = {
 '1984': 'LT05_L2SP_116035_19840730_02_T1',
 '1990': 'LT05_L2SP_116035_19900309_02_T1',
 '1990b': 'LT05_L2SP_116035_19900731_02_T1',
 '1995': 'LT05_L2SP_116035_19950219_02_T1',
 '1995b': 'LT05_L2SP_116035_19951017_02_T2',
 '2000': 'LT05_L2SP_116035_20000507_02_T1',
 '2005': 'LT05_L2SP_116035_20051012_02_T1',
 '2010': 'LT05_L2SP_116035_20100924_02_T1',
 '2010b': 'LT05_L2SP_116035_20100417_02_T1',
 '2013': 'LC08_L2SP_116035_20130916_02_T1',
}
ids = [ALL.get(a, a) for a in SCENES]
items = {f['id']: f for f in L.search(ids=ids)}
tok = L.get_token()

def stretch_rgb(r, g, b, valid):
    """SR(0..1) -> 보기 좋은 진천연색. 어둡게 받친 대기 헤이즈 제거 + 채널별 백분위 스트레치."""
    out = []
    for ch in (r, g, b):
        v = ch[valid]
        lo, hi = np.percentile(v, 1.5), np.percentile(v, 99.0)
        c = np.clip((ch - lo) / max(1e-6, hi - lo), 0, 1)
        out.append(c)
    rgb = np.stack(out, -1)
    # mild gamma + saturation
    rgb = np.power(rgb, 0.92)
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    sat = 1.22
    rgb = np.clip(lum[..., None] + (rgb - lum[..., None]) * sat, 0, 1)
    return rgb

meta = []
for sid in ids:
    it = items[sid]
    p = it['properties']
    t0 = time.time()
    print('reading', sid, p.get('datetime'), flush=True)
    bands = {}
    for role in ('red','green','blue'):
        arr, sw, sh = L.read_scene_band(it, role, tok, BBOX, (H, W), TR, resampling=L.resampling.bilinear if hasattr(L,'resampling') else L.Resampling.bilinear, dtype='uint16')
        bands[role] = arr
        print('  ', role, 'done', round(time.time()-t0,1), 's', flush=True)
    qa, _, _ = L.read_scene_band(it, 'qa_pixel', tok, BBOX, (H, W), TR, resampling=L.Resampling.nearest, dtype='uint16')
    valid = (qa & 1) == 0
    # SR conversion (Collection 2 L2)
    sr = {k: np.clip(v.astype(np.float32) * 0.0000275 - 0.2, 0.0, 1.2) for k, v in bands.items()}
    # nodata/fill pixels -> 0
    for k in sr: sr[k][~valid] = 0
    rgb = stretch_rgb(sr['red'], sr['green'], sr['blue'], valid)
    # cloud mask info
    cloudbits = ((qa>>1)&1)|((qa>>2)&1)|((qa>>3)&1)|((qa>>4)&1)
    cloud = (cloudbits > 0) & valid
    snow = ((qa>>5)&1) > 0
    water = ((qa>>7)&1) > 0
    n = int(valid.sum())
    # fill any invalid pixel (black corner) with 0 -> transparent? keep black -> better fill with nearest? Report.
    img = (np.clip(rgb,0,1)*255 + 0.5).astype(np.uint8)
    im = Image.fromarray(img, 'RGB')
    png = os.path.join(OUT, f'{sid}.png'); webp = os.path.join(OUT, f'{sid}.webp')
    im.save(png, optimize=False)
    for q in (82, 86, 90):
        im.save(webp.replace('.webp', f'_q{q}.webp'), 'WEBP', quality=q, method=4)
    m = {
      'id': sid, 'year': int(p['datetime'][:4]), 'date': p['datetime'][:10],
      'datetime': p['datetime'], 'platform': p.get('platform'), 'instruments': p.get('instruments'),
      'scene_cloud_pct': round(p.get('eo:cloud_cover', 0), 2),
      'local_cloud_pct': round(100*float(cloud.sum())/max(1,n), 2),
      'local_snow_pct': round(100*float(snow.sum())/max(1,n), 2),
      'local_water_pct': round(100*float((water&valid).sum())/max(1,n), 1),
      'valid_pct': round(100*n/qa.size, 2),
      'gsd_m': p.get('gsd'), 'proj_epsg': p.get('proj:epsg'), 'wrs_path': p.get('landsat:wrs_path'), 'wrs_row': p.get('landsat:wrs_row'),
      'tier': p.get('landsat:collection_category'),
      'sun_elevation': round(p.get('view:sun_elevation', 0), 1),
      'grid': {'w': W, 'h': H, 'px_m_3857': round(px,3), 'bbox_lonlat': list(BBOX),
               'corners_ll': [[BBOX[0], BBOX[3]], [BBOX[2], BBOX[3]], [BBOX[2], BBOX[1]], [BBOX[0], BBOX[1]]]},
      'files': {os.path.basename(f): os.path.getsize(f) for f in [webp.replace('.webp', f'_q{q}.webp') for q in (82,86,90)]},
      'source': 'USGS/NASA Landsat Collection 2 Level-2 via Microsoft Planetary Computer STAC',
      'stac_href': L.PC_STAC + '/collections/landsat-c2-l2/items/' + sid,
    }
    meta.append(m)
    print('DONE', sid, json.dumps(m['files']), 'local cloud', m['local_cloud_pct'], 'water', m['local_water_pct'], round(time.time()-t0,1),'s', flush=True)
    json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'), indent=1, ensure_ascii=False)

# contact sheet previews
try:
    files = [os.path.join(OUT, f'{sid}.png') for sid in ids]
    tw, th = 640, int(640 * H / W)
    cols = min(3, len(files)); rows = (len(files)+cols-1)//cols
    sheet = Image.new('RGB', (cols*tw, rows*(th+22)), (10,10,10))
    from PIL import ImageDraw
    dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        im = Image.open(f).resize((tw, th), Image.LANCZOS)
        x = (i%cols)*tw; y = (i//cols)*(th+22)
        sheet.paste(im, (x, y)); dr.text((x+4, y+th+4), os.path.basename(f)[:-4], fill=(255,255,255))
    sheet.save(os.path.join(OUT, 'sheet.png'))
except Exception as e:
    print('sheet err', e)
