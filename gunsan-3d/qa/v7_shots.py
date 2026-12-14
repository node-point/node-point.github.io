#!/usr/bin/env python3
"""군산 3D 타임맵 v7 — 자체 시각 검수용 스크린샷 (로컬/라이브 공용).

usage:
  python3 qa/v7_shots.py http://127.0.0.1:8765/ 1930 1975 2026
  python3 qa/v7_shots.py https://node-point.github.io/gunsan-3d/ live1930 ...
"""
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, "qa")
os.makedirs(QA, exist_ok=True)

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
YEARS = [int(a) for a in sys.argv[2:] if a.isdigit()] or [1899, 1930, 1975, 2010, 2026]
PREFIX = os.environ.get("PREFIX", "v7_try")
CAM = os.environ.get("CAM", "")

report = {"url": URL, "console_errors": [], "page_errors": [], "shots": []}


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page.on("console", lambda m: report["console_errors"].append((m.text or "")[:300])
                if m.type == "error" else None)
        page.on("pageerror", lambda e: report["page_errors"].append(str(e)[:300]))
        page.goto(URL, wait_until="domcontentloaded", timeout=120000)
        page.wait_for_function("window.__gunsan && window.__gunsan.ready()", timeout=240000)
        page.wait_for_timeout(2500)
        page.evaluate("window.__gunsan.state.autoStarted = true; window.__gunsan.stopPlay();")
        page.wait_for_timeout(1200)
        if CAM:
            page.evaluate("""(c) => { window.__v7cam = JSON.parse(c); }""", CAM)
        print(page.evaluate("window.__gunsan.info()"), flush=True)
        print(page.evaluate("window.__gunsan.camera()"), flush=True)
        for y in YEARS:
            page.evaluate("""(y) => {
                const g = window.__gunsan;
                g.stopPlay();
                g.applyYear(y, {animate:false, instant:true, forceSnap:true});
                g.map.jumpTo(window.__v7cam || g.view());
            }""", y)
            page.wait_for_timeout(3500)
            path = os.path.join(QA, f"{PREFIX}_{y}.png")
            page.screenshot(path=path)
            report["shots"].append(path)
            print("shot", path, flush=True)
        b.close()
    print("console errors:", report["console_errors"][:5])
    print("page errors:", report["page_errors"][:5])


if __name__ == "__main__":
    main()
