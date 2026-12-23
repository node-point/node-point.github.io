#!/usr/bin/env python3
"""v13 Landsat 확보 도구 — Microsoft Planetary Computer STAC + SAS 토큰 + COG 창 읽기."""
import os, sys, json, math, urllib.request, time
sys.path.insert(0, os.environ.get('V13_PYLIBS', '/workspace/work_gunsan_v13_qa/_pylibs'))
import numpy as np
import rasterio
from rasterio.windows import Window
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
import pyproj

PC_STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
R_MERC = 6378137.0

def http_json(url, body=None, timeout=90):
    if body is not None:
        req = urllib.request.Request(url, data=json.dumps(body).encode(),
            headers={'Content-Type':'application/json','Accept':'application/json'}, method='POST')
    else:
        req = urllib.request.Request(url, headers={'Accept':'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())

def get_token(collection='landsat-c2-l2'):
    return http_json(f'https://planetarycomputer.microsoft.com/api/sas/v1/token/{collection}')['token']

def search(ids=None, bbox=None, dt=None, collection='landsat-c2-l2', limit=100, query=None):
    body = {'collections':[collection], 'limit':limit}
    if ids: body['ids'] = ids
    if bbox: body['bbox'] = bbox
    if dt: body['datetime'] = dt
    if query: body['query'] = query
    return http_json(PC_STAC + '/search', body)['features']

def sign(href, token):
    return href + ('&' if '?' in href else '?') + token

def merc_x(lon): return lon * math.pi / 180.0 * R_MERC
def merc_y(lat): return R_MERC * math.log(math.tan(math.pi/4 + math.radians(lat)/2))
def inv_merc_x(x): return x / R_MERC * 180.0 / math.pi
def inv_merc_y(y): return (2*math.atan(math.exp(y/R_MERC)) - math.pi/2) * 180.0 / math.pi

def target_grid(lonw, lats, lons, latn, px_m=36.0):
    xw, xe = merc_x(lonw), merc_x(lons)
    yn, ys = merc_y(latn), merc_y(lats)  # yn > ys
    W = int(round((xe - xw) / px_m)); H = int(round((yn - ys) / px_m))
    # exact transform spanning [xw,xe]x[ys,yn]
    transform = from_bounds(xw, ys, xe, yn, W, H)
    return W, H, transform, (lonw, lats, lons, latn)

def utm_bounds_of_bbox(bbox, epsg=32652, n=24):
    lonw, lats, lons, latn = bbox
    tr = pyproj.Transformer.from_crs('EPSG:4326', f'EPSG:{epsg}', always_xy=True)
    xs, ys = [], []
    for i in range(n+1):
        t = i / n
        pts = [(lonw + (lons-lonw)*t, lats), (lonw + (lons-lonw)*t, latn), (lonw, lats + (latn-lats)*t), (lons, lats + (latn-lats)*t)]
        for lo, la in pts:
            x, y = tr.transform(lo, la); xs.append(x); ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)

GDAL_ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.TIF',
                GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='1', VSI_CACHE='TRUE', VSI_CACHE_SIZE='268435456',
                CPL_VSIL_CURL_CACHE_SIZE='268435456', GDAL_BAND_BLOCK_CACHE='HASHSET')

def read_scene_band(item, asset, token, bbox, dst_shape, dst_transform, pad_px=120, resampling=Resampling.bilinear, dtype='uint16'):
    href = sign(item['assets'][asset]['href'], token)
    epsg = item['properties'].get('proj:epsg', 32652)
    uxw, uys, uxe, uyn = utm_bounds_of_bbox(bbox, epsg)
    with rasterio.Env(**GDAL_ENV):
        with rasterio.open('/vsicurl/' + href) as src:
            win = src.window(uxw, uys, uxe, uyn)
            win = Window(max(0, math.floor(win.col_off) - pad_px), max(0, math.floor(win.row_off) - pad_px),
                         min(src.width - max(0, math.floor(win.col_off) - pad_px), math.ceil(win.width) + 2*pad_px),
                         min(src.height - max(0, math.floor(win.row_off) - pad_px), math.ceil(win.height) + 2*pad_px))
            win = win.intersection(Window(0, 0, src.width, src.height))
            arr = src.read(1, window=win)
            wt = src.window_transform(win)
            dest = np.zeros(dst_shape, dtype=dtype)
            reproject(source=arr, destination=dest, src_transform=wt, src_crs=src.crs,
                      dst_transform=dst_transform, dst_crs='EPSG:3857', src_nodata=0,
                      dst_nodata=0, resampling=resampling, num_threads=2)
            return dest, src.width, src.height
