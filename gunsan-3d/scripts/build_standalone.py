#!/usr/bin/env python3
"""군산 3D 타임맵 v11 — 단독실행 HTML 빌드.

index.html + css + vendor + js + data(GeoJSON·stats) + img(표면 타일)를 파일 하나에 모두 넣고,
window.fetch 오버라이드와 data URI 이미지로 Python/서버 없이 더블클릭만으로 열리게 만든다.
(과거·현재 위성 타일만 인터넷 필요)

사용법:
    python3 scripts/build_standalone.py
결과:
    downloads/군산_3D_타임맵_단독실행.html
"""
import base64
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.dirname(ROOT)), "downloads", "군산_3D_타임맵_단독실행.html")

DATA_FILES = [
    "data/stats.json",
    "data/gunsan_boundary.geojson",
    "data/gunsan_context.geojson",
    "data/gunsan_infra.geojson",
    "data/gunsan_buildings.geojson",
    "data/v4_landuse.geojson",
    "data/v4_roads.geojson",
    "data/v4_roofs.geojson",
    "data/v4_shadows.geojson",
    "data/v5_sea.geojson",
    "data/v5_water.geojson",
    "data/v9_bridge_masks.geojson",
    "data/v11_forest.geojson",
    "data/v9_oldland.geojson",
    "data/v11_reclamation.geojson",
    "data/v11_islands.json",
]

IMG_FILES = [
    # v10 — 앱이 실제로 쓰는 표면 타일만 넣는다(안 쓰는 옛 타일은 빼서 단독실행 파일을 가볍게 유지)
    "img/v7_sea.png",
    "img/v7_flat.png",
    "img/v7_mud.png",
    "img/v7_river.png",
    "img/v10_tidal1.jpg",
    "img/v10_tidal2.jpg",
    "img/v10_sea.png",
    "img/v8_forest.png",
    "img/v9_field1.jpg",
    "img/v9_field2.jpg",
    "img/v4_sea.png",
    "img/v4_paper.png",
    "img/v4_grain.png",
]

AUDIO_FILES = [
    "audio/theme.mp3",
]


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def js_safe(text):
    """<script> 안에서 안전하도록 닫는 태그를 이스케이프."""
    return text.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def main():
    html = read("index.html")
    vendor_css = read("vendor/maplibre-gl.css")
    vendor_js = read("vendor/maplibre-gl.js")
    app_js = read("js/app.js")

    # 0) 표면 타일 이미지 → data URI
    imgs = {}
    img_bytes = 0
    for rel in IMG_FILES:
        with open(os.path.join(ROOT, rel), "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        mime = "image/jpeg" if rel.endswith(".jpg") else "image/png"
        imgs[rel] = f"data:{mime};base64," + b64
        img_bytes += os.path.getsize(os.path.join(ROOT, rel))
    img_payload = js_safe(json.dumps(imgs))

    # 0b) 배경 음악 → data URI (단독실행 HTML 에서도 ▶ 를 누르면 소리가 난다)
    audio = {}
    audio_bytes = 0
    for rel in AUDIO_FILES:
        with open(os.path.join(ROOT, rel), "rb") as f:
            audio[rel] = "data:audio/mpeg;base64," + base64.b64encode(f.read()).decode("ascii")
        audio_bytes += os.path.getsize(os.path.join(ROOT, rel))
    audio_payload = js_safe(json.dumps(audio))

    # 1) CSS 인라인 (배경 이미지 url → data URI)
    app_css = read("css/style.css")
    for rel, uri in imgs.items():
        app_css = app_css.replace(f"url(../{rel})", f"url({uri})")
    html = html.replace(
        '<link rel="stylesheet" href="vendor/maplibre-gl.css">\n<link rel="stylesheet" href="css/style.css">',
        "<style>\n/* vendor/maplibre-gl.css */\n" + vendor_css + "\n/* css/style.css */\n" + app_css + "\n</style>",
    )
    if '<link rel="stylesheet" href="vendor/maplibre-gl.css">' in html:
        raise SystemExit("CSS <link> 치환 실패 — index.html 구조 확인")

    # 2) 데이터 임베드
    embedded = {}
    data_bytes = 0
    for rel in DATA_FILES:
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
            embedded[rel] = json.load(f)
        data_bytes += os.path.getsize(os.path.join(ROOT, rel))
    payload = js_safe(json.dumps(embedded, ensure_ascii=False, separators=(",", ":")))

    data_script = (
        "<script>\n"
        "/* 데이터 내장: " + ", ".join(DATA_FILES) + " */\n"
        "window.__EMBEDDED_DATA__ = " + payload + ";\n"
        "/* 표면 타일 내장: " + ", ".join(IMG_FILES) + " */\n"
        "window.__EMBEDDED_IMG__ = " + img_payload + ";\n"
        "/* 배경 음악 내장: " + ", ".join(AUDIO_FILES) + " */\n"
        "window.__EMBEDDED_AUDIO__ = " + audio_payload + ";\n"
        "(function () {\n"
        "  var origFetch = window.fetch ? window.fetch.bind(window) : null;\n"
        "  window.fetch = async function (input, init) {\n"
        "    var url = typeof input === 'string' ? input : (input && input.url) || '';\n"
        "    var key = url.replace(/^\\.\\//, '');\n"
        "    var db = window.__EMBEDDED_DATA__;\n"
        "    if (db && Object.prototype.hasOwnProperty.call(db, key)) {\n"
        "      return new Response(JSON.stringify(db[key]), {\n"
        "        status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }\n"
        "      });\n"
        "    }\n"
        "    if (origFetch) return origFetch(input, init);\n"
        "    throw new Error('Fetch not available for ' + url);\n"
        "  };\n"
        "})();\n"
        "</script>"
    )

    # 3) 스크립트 인라인 (데이터 → maplibre → app)
    scripts = (
        data_script + "\n"
        "<script>\n/* vendor/maplibre-gl.js */\n" + js_safe(vendor_js) + "\n</script>\n"
        "<script>\n/* js/app.js */\n" + js_safe(app_js) + "\n</script>"
    )
    html = html.replace(
        '<script src="vendor/maplibre-gl.js"></script>\n<script src="js/app.js"></script>',
        scripts,
    )
    if '<script src="vendor/maplibre-gl.js"></script>' in html:
        raise SystemExit("JS <script src> 치환 실패 — index.html 구조 확인")

    html = html.replace(
        '<meta name="description"',
        '<!-- 단독실행 빌드: 서버·Python 없이 더블클릭으로 열림 (위성 타일만 인터넷 필요) -->\n<meta name="description"',
        1,
    )

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"built {OUT}")
    print(f"  size: {os.path.getsize(OUT) / 1024 / 1024:.1f} MB "
          f"(data {data_bytes / 1024 / 1024:.1f} MB + img {img_bytes / 1024 / 1024:.1f} MB "
          f"+ audio {audio_bytes / 1024 / 1024:.1f} MB embedded)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
