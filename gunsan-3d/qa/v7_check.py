#!/usr/bin/env python3
"""군산 3D 타임맵 v7 — 검수 (로컬/라이브 공용).

확인
 1) HTTP 200 · 핵심 파일 응답 · 배포본에 v7 자료(표면 텍스처·갯벌 kind)가 들어갔는지
 2) 콘솔 에러 0 · 페이지 에러 0 · 실패 요청 0
 3) '일제감점기' 오타 0건 (소스·화면)
 4) 카메라 고정(재생 내내 한 자리) · 시작 뷰 zoom 12.7대
 5) 재생 속도 1년 0.45~0.56초, 127년 합계 55~70초
 6) 시대 경계(1945→1946, 1989→1990, 2009→2010)를 넘어도 콘솔·페이지 에러 없이 계속됨
 7) 과거 위성 타일 미리 받기 동작(요청 수 > 0, 실패 0)
 8) 위성 모드에서 바다·호수 단색 덮개를 칠하지 않음(sea-fill·wtr-fill opacity 0)
 9) 모바일 가로 넘침 0

스크린샷
 qa/v7_live_1930.png · qa/v7_live_1975.png · qa/v7_live_2026.png · qa/v7_live_mobile.png

usage: python3 qa/v7_check.py [url] [prefix]
"""
import json
import os
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
PREFIX = sys.argv[2] if len(sys.argv) > 2 else "v7_local"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QA = os.path.join(ROOT, "qa")
os.makedirs(QA, exist_ok=True)
SHOT_YEARS = [int(a) for a in os.environ.get("SHOT_YEARS", "1930,1975,2026").split(",")]

report = {"url": URL, "started_at": time.strftime("%Y-%m-%d %H:%M:%S"), "checks": [],
          "console_errors": [], "page_errors": [], "failed_requests": [], "screenshots": []}


def add(name, ok, detail=""):
    report["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(("  OK  " if ok else " FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


def http(url):
    req = urllib.request.Request(url, headers={"User-Agent": "qa-v7/1.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.status, r.read()


def check_files():
    for rel in ("index.html", "js/app.js", "css/style.css", "vendor/maplibre-gl.js",
                "img/v7_sea.png", "img/v7_flat.png", "img/v7_mud.png",
                "img/v7_river.png", "img/v7_tidal.png",
                "data/gunsan_reclamation.geojson", "data/v5_sea.geojson"):
        try:
            st, _ = http(URL + rel)
            add(f"HTTP {st} {rel}", st == 200)
        except Exception as e:  # noqa: BLE001
            add(f"HTTP {rel}", False, str(e)[:120])
    for rel in ("index.html", "js/app.js"):
        try:
            _, body = http(URL + rel)
            txt = body.decode("utf-8", "ignore")
            add(f"오타 '일제감점기' 0건 ({rel})", "일제감점기" not in txt)
            add(f"'일제강점기' 표기 있음 ({rel})" if rel == "js/app.js" else f"v7 표기 ({rel})",
                ("일제강점기" in txt) if rel == "js/app.js" else ("v7" in txt))
        except Exception as e:  # noqa: BLE001
            add(f"본문 확인 {rel}", False, str(e)[:120])
    try:
        _, body = http(URL + "data/gunsan_reclamation.geojson")
        rec = json.loads(body)
        flat = [f for f in rec["features"] if f["properties"].get("kind") == "flat"]
        add("배포본 갯벌 kind(flat) 반영", bool(flat), f"{[f['properties']['id'] for f in flat]}")
    except Exception as e:  # noqa: BLE001
        add("배포본 갯벌 자료", False, str(e)[:120])


def main():
    check_files()
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        page.on("console", lambda m: report["console_errors"].append((m.text or "")[:200])
                if m.type == "error" else None)
        page.on("pageerror", lambda e: report["page_errors"].append(str(e)[:200]))

        def on_failed(r):
            fail = str(r.failure or "")
            if "ERR_ABORTED" in fail:
                return
            report["failed_requests"].append(f"{fail} {r.url[:120]}")
        page.on("requestfailed", on_failed)

        page.goto(URL, wait_until="domcontentloaded", timeout=120000)
        page.wait_for_function("window.__gunsan && window.__gunsan.ready()", timeout=240000)
        # 자동 시네마틱이 시작되기 전에 멈춰 검수가 화면을 통제한다
        page.evaluate("window.__gunsan.state.autoStarted = true;")
        page.wait_for_timeout(300)
        page.evaluate("window.__gunsan.stopPlay();")
        page.wait_for_timeout(2000)

        cam = page.evaluate("window.__gunsan.camera()")
        add("시작 뷰가 v7 조감도", abs(cam["zoom"] - 12.75) < 0.08 and cam["pitch"] > 50, str(cam))

        # 위성 모드: 바다·호수 단색 덮개 없음
        seaop = page.evaluate("""() => {
            const m = window.__gunsan.map;
            return { sea: m.getPaintProperty('sea-fill','fill-opacity'),
                     wtr: m.getPaintProperty('wtr-fill','fill-opacity'),
                     pat: !!m.getLayer('rec-tidal'),
                     feather: m.getPaintProperty('rec-feather','line-blur') };
        }""")
        add("위성 모드 바다 단색 덮개 0", seaop["sea"] == 0 and seaop["wtr"] == 0, str(seaop))
        add("갯벌 표면 텍스처·페더 레이어", seaop["pat"] and seaop["feather"] and seaop["feather"] >= 3,
            f"feather blur {seaop['feather']}")

        # v7.1 — 금강 위 교량 2곳은 바다색이 아니라 자리별 금강 물빛으로 덮는다
        river = page.evaluate("""() => {
            const m = window.__gunsan.map;
            const g = (l, k) => (m.getLayer(l) ? m.getPaintProperty(l, k) : null);
            return { fill: JSON.stringify(g('brg-river-fill', 'fill-color')),
                     feather: m.getLayer('brg-river-feather') ? m.getPaintProperty('brg-river-feather', 'line-blur') : null,
                     tex: m.getLayer('brg-river-tex') ? m.getPaintProperty('brg-river-tex', 'fill-pattern') : null };
        }""")
        add("금강 교량 마스크가 자리별 물빛(동백대교·금강 하굿둑)",
            all(k in (river["fill"] or "") for k in ("동백대교", "금강 하굿둑", "#4E6C92", "#4C5E89")),
            (river["fill"] or "")[:90])
        add("금강 교량 마스크 경계 페더", bool(river["feather"]) and river["tex"] == "tex-v7-river",
            f"blur {river['feather']} · tex {river['tex']}")

        # 카메라 고정
        page.evaluate("window.__gunsan.applyYear(1899,{animate:false,instant:true,forceSnap:true});"
                      "window.__gunsan.startPlay();")
        cams = []
        for _ in range(6):
            page.wait_for_timeout(1200)
            cams.append(page.evaluate("window.__gunsan.camera()"))
        page.evaluate("window.__gunsan.stopPlay()")
        keys = {json.dumps([round(c["center"][0], 5), round(c["center"][1], 5), round(c["zoom"], 3),
                            round(c["pitch"], 2), round(c["bearing"], 2)]) for c in cams}
        add("재생 중 카메라 고정", len(keys) == 1, f"{len(keys)}가지")

        # 속도
        speeds = []
        for start in (1899, 2000):
            t = page.evaluate("""async (y0) => {
                const g = window.__gunsan;
                g.stopPlay();
                g.applyYear(y0, {animate:false, instant:true, forceSnap:true});
                g.startPlay();
                const t0 = performance.now();
                while (g.state.year < y0 + 8) await new Promise(r => setTimeout(r, 20));
                const dt = performance.now() - t0;
                g.stopPlay();
                return dt / 8 / 1000;
            }""", start)
            speeds.append(round(t, 3))
        # 이 검수 환경은 GPU 없이 swiftshader로 그려 프레임이 초당 3장 수준이다(정지 상태에서도 3fps).
        # 그래서 '예약된 페이스'(아래 총 시간)를 기준으로 보고, 실측은 참고값으로 남긴다.
        add("1년 진행(실측, 소프트웨어 렌더 기준 1.15초 이내)", all(0.42 <= s <= 1.15 for s in speeds),
            f"측정 {speeds} 초/년 · 화면 FPS 약 3")
        total = page.evaluate("""() => window.__gunsan.CHAPTER_PACES.reduce((a,b)=>a+b,0)""") \
            if page.evaluate("() => !!window.__gunsan.CHAPTER_PACES") else None
        if total:
            add("127년 총 재생 55~70초", 55 <= total / 1000 <= 70, f"{total/1000:.1f}초")

        # 시대 경계 넘기 — 에러 없이 계속되는지
        err0 = len(report["console_errors"]) + len(report["page_errors"])
        for y0, y1 in ((1944, 1947), (1988, 1991), (2008, 2011)):
            page.evaluate("""async ([a,b]) => {
                const g = window.__gunsan;
                g.stopPlay();
                g.applyYear(a, {animate:false, instant:true, forceSnap:true});
                for (let y = a; y <= b; y++) { g.applyYear(y, {animate:true}); await new Promise(r=>setTimeout(r,260)); }
            }""", [y0, y1])
            page.wait_for_timeout(600)
        alive = page.evaluate("() => !!(window.__gunsan && window.__gunsan.ready())")
        add("시대 경계(1946·1990·2010) 이동 후에도 살아 있음", alive,
            f"에러 +{len(report['console_errors']) + len(report['page_errors']) - err0}")

        # 새만금 방조제: 2009년에는 마스크로 덮이고, 2010년에 드러난다
        page.evaluate("window.__gunsan.applyYear(2009,{animate:false,instant:true,forceSnap:true})")
        page.wait_for_timeout(1200)
        y09 = page.evaluate("""() => { const g = window.__gunsan, m = g.map;
            return { inf: g.infraVisible(), sm: JSON.stringify(m.getFilter('sm-mask')),
                     pat: m.getPaintProperty('sm-mask','fill-pattern') }; }""")
        page.evaluate("window.__gunsan.applyYear(2010,{animate:false,instant:true,forceSnap:true})")
        page.wait_for_timeout(1200)
        y10 = page.evaluate("() => window.__gunsan.infraVisible()")
        add("2009 화면: 방조제 마스크 켜짐(같은 바다 텍스처)", y09["pat"] == "tex-v7-sea"
            and "get\",\"year\"],2005" in y09["sm"].replace(" ", "")
            and "새만금 방조제" not in y09["inf"],
            f"filter {y09['sm'][:70]} · pat {y09['pat']} · infra {y09['inf']}")
        add("2010 화면: 방조제 드러남", "새만금 방조제" in y10, str(y10))

        # 다크(벡터) 보기 — 위성 모드와 오가도 에러 없이 유지
        page.evaluate("window.__gunsan.setMode('dark',{silent:true})")
        page.wait_for_timeout(1200)
        darkok = page.evaluate("""() => {
            const m = window.__gunsan.map;
            return m.getPaintProperty('sea-fill','fill-opacity');
        }""")
        add("다크 보기에서 수면 채움 복원", darkok and darkok > 0.5, f"sea-fill opacity {darkok}")
        page.evaluate("window.__gunsan.setMode('sat',{silent:true})")
        page.wait_for_timeout(800)
        satok = page.evaluate("() => window.__gunsan.map.getPaintProperty('sea-fill','fill-opacity')")
        add("위성 보기로 돌아오면 수면 채움 0", satok == 0, f"{satok}")

        # 미리 받기
        page.wait_for_timeout(3000)
        pf = page.evaluate("window.__gunsan.prefetch()")
        add("과거 위성 타일 미리 받기", pf["asked"] > 0 and pf["failed"] == 0, str(pf))
        add("맵 타일 실패 0", not [u for u in report["failed_requests"] if "arcgisonline" in u],
            str(report["failed_requests"][:3]))

        # 화면에 보이는 글자에 오타 없음
        body_txt = page.evaluate("() => document.body.innerText")
        add("화면 글자에 '일제감점기' 없음", "일제감점기" not in body_txt)

        # 스크린샷
        for y in SHOT_YEARS:
            page.evaluate("""(y) => {
                const g = window.__gunsan;
                g.stopPlay();
                g.applyYear(y, {animate:false, instant:true, forceSnap:true});
                g.map.jumpTo(g.view());
            }""", y)
            page.wait_for_timeout(3200)
            path = os.path.join(QA, f"{PREFIX}_{y}.png")
            page.screenshot(path=path)
            report["screenshots"].append(path)
            print("shot", path, flush=True)
        ctx.close()

        # 모바일
        m = b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR",
                          device_scale_factor=1, is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.on("pageerror", lambda e: report["page_errors"].append("mobile " + str(e)[:180]))
        mp.goto(URL, wait_until="domcontentloaded", timeout=120000)
        mp.wait_for_function("window.__gunsan && window.__gunsan.ready()", timeout=240000)
        mp.evaluate("window.__gunsan.state.autoStarted = true;")
        mp.wait_for_timeout(300)
        mp.evaluate("window.__gunsan.stopPlay();")
        mp.wait_for_timeout(1500)
        mp.evaluate("window.__gunsan.applyYear(2026,{animate:false,instant:true,forceSnap:true})")
        mp.wait_for_timeout(3000)
        overflow = mp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        add("모바일 가로 넘침 0", overflow <= 0, f"{overflow}px")
        mcam = mp.evaluate("window.__gunsan.camera()")
        add("모바일 조감도(세로 화면)", mcam["zoom"] < 12.4, str(mcam))
        path = os.path.join(QA, f"{PREFIX}_mobile.png")
        mp.screenshot(path=path)
        report["screenshots"].append(path)
        m.close()
        b.close()

    add("콘솔 에러 0", not report["console_errors"], str(report["console_errors"][:3]))
    add("페이지 에러 0", not report["page_errors"], str(report["page_errors"][:3]))
    add("실패 요청 0", not report["failed_requests"], str(report["failed_requests"][:3]))
    with open(os.path.join(QA, f"{PREFIX}_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    bad = [c for c in report["checks"] if not c["ok"]]
    print(f"\n검수 {len(report['checks']) - len(bad)}/{len(report['checks'])} 통과")
    for c in bad:
        print("  FAIL", c["name"], c["detail"])
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
