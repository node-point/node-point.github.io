#!/usr/bin/env python3
"""v8 보존본 만들기 — 지금 루트(=/gunsan-3d/, v8)의 HTML·JS·CSS 만 떼어 v8/ 에 복사하고,
데이터(.geojson)·이미지·vendor 는 ../ 로 공유해 용량 중복을 막는다.

v9 로 넘어가면서 v8 을 그대로 남겨 두기 위한 스크립트. v9 작업 전의 파일을 원본으로 쓴다
(v9 로 루트를 갱신하기 전에 반드시 먼저 실행한다).

usage: python3 scripts/archive_v8.py [--from <v8 소스 폴더>]
  기본 소스: repo-node-point/gunsan-3d (= 아직 v8 인 루트)
  결과: downloads/gunsan-3d-versions/v8/  ·  repo-node-point/gunsan-3d/v8/
"""
import os
import shutil
import sys

WS = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
TARGETS = [
    os.path.join(WS, 'downloads', 'gunsan-3d-versions', 'v8'),
    os.path.join(WS, 'repo-node-point', 'gunsan-3d', 'v8'),
]
FILES = ['index.html', 'js/app.js', 'css/style.css']


def relocate(text, is_html):
    text = text.replace('href="vendor/', 'href="../vendor/')
    text = text.replace('src="vendor/', 'src="../vendor/')
    text = text.replace("'data/", "'../data/")
    text = text.replace('("data/', '("../data/')
    text = text.replace('("img/', '("../img/')
    text = text.replace("'img/", "'../img/")
    if is_html:
        text = text.replace('<title>군산 3D 타임맵 v9', '<title>군산 3D 타임맵 v8 (보존본) v9')
    else:
        # css 는 보존본에서 한 단계 더 들어가므로 이미지 경로를 한 칸 더 올린다
        # (v8/css/style.css 의 url(../img/...) → url(../../img/...))
        text = text.replace('url(../img/', 'url(../../img/')
    return text


def main():
    args = sys.argv[1:]
    src_root = os.path.join(WS, 'repo-node-point', 'gunsan-3d')
    if '--from' in args:
        src_root = args[args.index('--from') + 1]
    print('source', src_root, flush=True)
    for dst in TARGETS:
        if os.path.isdir(dst):
            shutil.rmtree(dst)
        for rel in FILES:
            out = os.path.join(dst, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            text = open(os.path.join(src_root, rel), encoding='utf-8').read()
            open(out, 'w', encoding='utf-8').write(relocate(text, rel.endswith('.html')))
        print('  ->', dst, flush=True)


if __name__ == '__main__':
    main()
