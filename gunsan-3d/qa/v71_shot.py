#!/usr/bin/env python3
"""v7.1 검수용 빠른 스크린샷 — 금강 교량 2곳·미성평야 갯벌을 클로즈업으로 찍는다.

usage: python3 qa/v71_shot.py [url] [prefix]
"""
import os
import sys

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
PREFIX = sys.argv[2] if len(sys.argv) > 2 else "v71"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, "qa")

SHOTS = [
    # (이름, 연도, center, zoom, pitch, bearing)
    ("wide_1930", 1930, None, None, None, None),
    ("wide_1975", 1975, None, None, None, None),
    ("dongbaek_1975", 1975, [126.7050, 36.0010], 15.4, 40, 14),
    ("hagut_1930", 1930, [126.7560, 36.0130], 15.2, 40, 14),
    ("miseong_1930", 1930, [126.6730, 35.9590], 13.6, 45, 14),
    ("miseong_1975", 1975, [126.6730, 35.9590], 13.6, 45, 14),
    ("wide_2026", 2026, None, None, None, None),
]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)[:200]))
    page.goto(URL, wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("window.__gunsan && window.__gunsan.ready()", timeout=240000)
    page.evaluate("window.__gunsan.state.autoStarted = true;")
    page.wait_for_timeout(300)
    page.evaluate("window.__gunsan.stopPlay();")
    page.wait_for_timeout(1500)

    for name, year, center, zoom, pitch, bearing in SHOTS:
        page.evaluate("""(o) => {
            const g = window.__gunsan;
            g.stopPlay();
            g.applyYear(o.year, {animate:false, instant:true, forceSnap:true});
            if (o.center) g.map.jumpTo({center:o.center, zoom:o.zoom, pitch:o.pitch, bearing:o.bearing});
            else g.map.jumpTo(g.view());
        }""", {"year": year, "center": center, "zoom": zoom, "pitch": pitch, "bearing": bearing})
        page.wait_for_timeout(3000)
        path = os.path.join(QA, f"{PREFIX}_{name}.png")
        page.screenshot(path=path)
        print("shot", path, flush=True)
    ctx.close()
    b.close()
print("console/page errors:", len(errs))
for e in errs[:8]:
    print(" ", e)
