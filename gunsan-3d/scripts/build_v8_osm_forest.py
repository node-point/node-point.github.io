#!/usr/bin/env python3
"""v8 — OSM 숲 폴리곤 추출 (natural=wood/scrub/heath · landuse=forest)

data/osm_raw_xml.tar.gz 안의 원본 OSM XML(군산 일대 타일 37개)에서 닫힌 way 를 골라
경계 링([[lon,lat], ...]) 목록으로 저장한다. build_v8_forest.py 가 낮은 곳의 숲·방풍림
보강에 쓴다. (OSM 한국은 산림 landuse 등록이 성겨서 산은 DEM 으로 잡고, 이 자료는 보조)

usage: python3 scripts/build_v8_osm_forest.py
"""
import json
import os
import tarfile
import tempfile
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
CACHE = os.path.join(WS, '_tmp_v8')
KINDS = {'natural': {'wood', 'scrub', 'heath'}, 'landuse': {'forest'}}


def main():
    os.makedirs(CACHE, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='osm8_')
    with tarfile.open(os.path.join(ROOT, 'data', 'osm_raw_xml.tar.gz')) as tf:
        tf.extractall(tmp)
    raw = os.path.join(tmp, 'raw')
    nodes, rings = {}, []
    for fn in sorted(os.listdir(raw)):
        if not fn.endswith('.xml'):
            continue
        try:
            root = ET.parse(os.path.join(raw, fn)).getroot()
        except Exception:  # noqa: BLE001
            continue
        for el in root:
            if el.tag == 'node':
                try:
                    nodes[el.get('id')] = (float(el.get('lon')), float(el.get('lat')))
                except (TypeError, ValueError):
                    pass
            elif el.tag == 'way':
                tags = {t.get('k'): t.get('v') for t in el.findall('tag')}
                if not any(tags.get(k) in v for k, v in KINDS.items()):
                    continue
                refs = [nd.get('ref') for nd in el.findall('nd')]
                try:
                    ring = [nodes[r] for r in refs]
                except KeyError:
                    continue
                if len(ring) < 4:
                    continue
                if ring[0] != ring[-1]:
                    ring.append(ring[0])
                rings.append([[round(x, 6), round(y, 6)] for x, y in ring])
    out = os.path.join(CACHE, 'osm_forest.json')
    json.dump(rings, open(out, 'w', encoding='utf-8'), separators=(',', ':'))
    print(f'{len(rings)} OSM forest rings -> {out}')


if __name__ == '__main__':
    main()
