#!/usr/bin/env python3
"""군산 3D 타임맵 v14 — 연혁 정정(도로·오식도·새만금) + 군산CC 자료 만들기.

대표님 승인(2026-12-23, "[#46770] 시작해") 5개 항목 중 데이터가 바뀌는 부분을 한 번에 만든다.

1) 전군간도로 정정 — data/v4_roads.geojson
   · 옛 전군도로(번영로, 국도26호선): 1908년 10월 개통 → era 1935 → 1908.
     (1975년 4차선 확장·번영로 명명·벚나무 6,374그루)
   · v4_roads 는 OSM 추출 범위(경도 126.784) 안에서만 번영로를 담고 있어, 개정면~대야면 방향
     (126.768 → 126.860) 구간을 OSM API 에서 받은 실제 번영로 도로(primary, ref 26)로 이어 붙인다.
     추측 좌표 생성 없음 — OpenStreetMap 원본 노드 좌표 그대로.
   · 전주~군산 산업화도로(신 전군간도로, 국도21호선 자동차전용도로, 2002-05-28 개통,
     현 이름 새만금북로): data/v4_roads.geojson 의 새만금북로 37개 feature era 2010 → 2002.
     v4_roads 경계(126.7745) 밖으로 이어지는 새만금북로 구간(126.7745 → 126.852)도 OSM 원본으로 잇는다.
   · 출처: 디지털군산문화대전 「전군도로」·「국도21호선」, 위키백과 「새만금북로」, 전북일보 2010-04-01.

2) 오식도 매립 시기 정정 — data/v11_islands.json · data/v11_reclamation.geojson
   · 1989-08-10 군산2국가산단(구 군장) 개발구역 지정 · 군산시 편입
   · 1993-05-30 매립 공사 착공 (사업기간 1990.01~2006.12) · 2007-01-31 최종 준공
   · 앱의 오식도(섬 isl00_오식도 · 매립 폴리곤 gunjang) 전환 연도 1994 → 2007 (최종 준공).
     군산2(비응도·내초도) 폴리곤 gunsan2 도 같은 단지의 최종 준공일 2007-01-31 에 맞춘다(2006 → 2007).
   · 출처: 군산시청 「군산2국가산업단지」, 디지털군산문화대전 「군산2국가산업단지」,
     국가산업단지 관리기본계획(군산2) (’89.8.10 지정 · ’93.5.30 착공).

3) 새만금 방조제·매립 단계 정정 — data/v12_infra.geojson · data/v12_bridge_masks.geojson · data/v11_reclamation.geojson
   · 1991-11-28 착공(기공식) · 1994-07 제1·3호 방조제 끝막이 · 2003-06 제4호 방조제 끝막이
     · 2006-04-21 제2호 방조제 최종 끝막이(바다가 완전히 닫힌 날) · 2010-04-27 방조제 준공
   · v12_infra 의 새만금 방조제 중심선(86점, 29.55km — 비응도→부안 대항리)을 실제 섬 자리
     (야미도 34번·신시도 40번·가력도 83번 꼭짓점)에서 4개 구간으로 나눠 각 구간의 끝막이 연도를 준다.
     (제1호 부안 대항리~가력항 4.7km · 제2호 가력항~신시도 9.9km · 제3호 신시도~야미도 2.7km ·
      제4호 야미도~응도 11.4km — 새만금개발청)
   · v12_bridge_masks 의 「새만금 방조제」 물 마스크 폴리곤도 같은 4구간으로 잘라 각 구간 끝막이 연도로.
   · v11_reclamation 의 새만금 내측(flat) 다짐 연도 2010 → 2006 (최종 끝막이, 바다가 닫힌 날).
   · 출처: 새만금개발청 「방조제」·국립새만금간척박물관 · 디지털군산문화대전 「새만금간척사업」.

4) 군산CC 자료 — data/v14_gunsancc.geojson (새 파일)
   · 골프장 부지(OSM way 95038747 leisure=golf_course 「군산 컨트리클럽」, 4.19㎢ ≈ 4,240,782㎡):
     복원 바닥(1899~1983)에서 2014 Wayback 사진에 찍힌 골프장이 비쳐 보이지 않도록 덮는 데 쓴다.
   · 인공 호수(OSM golf=water_hazard 27개 way + 다중폴리곤 16247873·16248032): 2004년 이전 숨김,
     2005·2006 부분(점진 전환), 2007년(81홀 개장)부터 전체 표시 + 다른 내륙 수면과 같은 딥 틸블루.
   · 2004-06-24 기공 · 2005-11-16 27홀 등록 · 2006-10-23 36홀 등록 · 2007-05-25 총 81홀 개장.
   · 출처: OSM (ODbL) · 디지털군산문화대전 「군산컨트리클럽」 · 대한골프협회 2007-05-30.

입력(OSM API 0.6 map 응답 — 스크립트 인자 또는 기본 경로):
  <osm_dir>/osm_cc.xml  bbox 126.63,35.885,126.685,35.925  (군산CC)
  <osm_dir>/osm_e1.xml  bbox 126.76,35.935,126.80,35.97    (개정면)
  <osm_dir>/osm_e2.xml  bbox 126.80,35.93,126.86,35.97     (대야면)

사용법: python3 scripts/build_v14.py [osm_dir]
결과: data/v4_roads.geojson · data/v11_reclamation.geojson · data/v11_islands.json
      data/v12_infra.geojson · data/v12_bridge_masks.geojson · data/v14_gunsancc.geojson
"""
import json
import math
import os
import sys
import xml.etree.ElementTree as ET

from shapely.geometry import LineString, Polygon, mapping, shape
from shapely.ops import linemerge, polygonize, split, unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
DEFAULT_OSM = "/workspace/work_gunsan_v14_qa/_osm"

KM_PER_DEG = 111.0 * 111.0 * math.cos(math.radians(35.89))  # 1 deg² → ㎢ (군산 위도)


def load_xml(path):
    t = ET.parse(path)
    r = t.getroot()
    nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in r.findall("node")}
    ways = {}
    for w in r.findall("way"):
        ways[w.get("id")] = dict(
            refs=[nd.get("ref") for nd in w.findall("nd")],
            tags={x.get("k"): x.get("v") for x in w.findall("tag")},
        )
    rels = []
    for rel in r.findall("relation"):
        rels.append(dict(
            members=[(m.get("type"), m.get("ref"), m.get("role")) for m in rel.findall("member")],
            tags={x.get("k"): x.get("v") for x in rel.findall("tag")},
        ))
    return nodes, ways, rels


def way_line(w, nodes):
    pts = [nodes[x] for x in w["refs"] if x in nodes]
    return pts if len(pts) >= 2 else None


# ------------------------------------------------------------------ 1. 도로
def build_roads(osm):
    path = os.path.join(DATA, "v4_roads.geojson")
    d = json.load(open(path, encoding="utf-8"))
    feats = d["features"]
    n_byeong, n_saem = 0, 0
    for f in feats:
        p = f["properties"]
        if p.get("name") == "번영로":
            p["era"] = 1908
            n_byeong += 1
        elif p.get("name") == "새만금북로":
            p["era"] = 2002
            n_saem += 1
    print(f"  era 정정: 번영로 {n_byeong}개 → 1908 · 새만금북로 {n_saem}개 → 2002")

    # 기존 도로 bbox 밖(동쪽)으로 이어지는 OSM 구간 추가
    def max_lon(f):
        return max(c[0] for c in f["geometry"]["coordinates"])

    byeong_max = max(max_lon(f) for f in feats if f["properties"].get("name") == "번영로")
    saem_max = max(max_lon(f) for f in feats if f["properties"].get("name") == "새만금북로")
    add = []
    seen = set()
    for fn in ("osm_e1.xml", "osm_e2.xml"):
        nodes, ways, _ = osm[fn]
        for wid, w in ways.items():
            tags = w["tags"]
            name = tags.get("name", "")
            hw = tags.get("highway", "")
            if name not in ("번영로", "새만금북로"):
                continue
            if hw not in ("primary", "trunk"):
                continue  # 램프(trunk_link) 등은 1908·2002 도로 본선이 아니므로 뺀다
            pts = way_line(w, nodes)
            if not pts:
                continue
            ml = max(p[0] for p in pts)
            if (name == "번영로" and ml <= byeong_max + 1e-6) or (name == "새만금북로" and ml <= saem_max + 1e-6):
                continue
            line = LineString(pts).simplify(0.00004, preserve_topology=False)
            coords = [(round(x, 5), round(y, 5)) for x, y in line.coords]
            ded = [coords[0]]
            for c in coords[1:]:
                if c != ded[-1]:
                    ded.append(c)
            if len(ded) < 2:
                continue
            key = (name, round(ded[0][0], 4), round(ded[-1][0], 4), round(ded[0][1], 4), round(ded[-1][1], 4))
            if key in seen:
                continue
            seen.add(key)
            add.append({
                "type": "Feature",
                "properties": {"cls": "major", "era": 1908 if name == "번영로" else 2002, "name": name},
                "geometry": {"type": "LineString", "coordinates": ded},
            })
    feats.extend(add)
    nb = sum(1 for f in add if f["properties"]["name"] == "번영로")
    ns = sum(1 for f in add if f["properties"]["name"] == "새만금북로")
    print(f"  OSM 구간 추가: 번영로 {nb}개 (→{max(max_lon(f) for f in add if f['properties']['name']=='번영로'):.5f}) · "
          f"새만금북로 {ns}개 (→{max(max_lon(f) for f in add if f['properties']['name']=='새만금북로'):.5f})")
    json.dump(d, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return d


# ------------------------------------------------------------------ 2. 오식도
def build_osikdo():
    ip = os.path.join(DATA, "v11_islands.json")
    isl = json.load(open(ip, encoding="utf-8"))
    hit = 0
    for it in isl["islands"]:
        if it["id"] == "isl00_오식도":
            it["year"] = 2007
            # 라벨(‘매립 전 섬’)은 착공 1993-05-30 까지만 — 공사가 시작되면 라벨을 내린다
            it["label_until"] = 1993
            it["note"] = "筽篒島 · 무제봉 71m · 군산2국가산단(구 군장) 착공 1993-05-30 · 준공 2007-01-31"
            hit += 1
    assert hit == 1, hit
    json.dump(isl, open(ip, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("  오식도 섬(island) 전환 연도 1994 → 2007")

    rp = os.path.join(DATA, "v11_reclamation.geojson")
    d = json.load(open(rp, encoding="utf-8"))
    notes = {
        "gunjang": (2007, "1989-08-10 군산2국가산단 개발구역 지정·군산시 편입 · 1993-05-30 착공 · 2007-01-31 준공 (사업기간 1990.01~2006.12) — 오식도"),
        "gunsan2": (2007, "1993-05-30 착공 · 2007-01-31 최종 준공 (사업기간 1990.01~2006.12) — 군산2국가산단 비응도·내초도"),
        "saemangeum": (2006, "1991-11-28 착공 · 1994-07 제1·3호 끝막이 · 2003-06 제4호 끝막이 · 2006-04-21 최종 끝막이(제2호) · 2010-04-27 준공 — 401㎢ 갯벌을 가뒀다(내부 개발은 2050 목표)"),
    }
    cnt = {}
    for f in d["features"]:
        pid = f["properties"].get("id")
        if pid in notes:
            yr, note = notes[pid]
            f["properties"]["year"] = yr
            f["properties"]["note"] = note
            cnt[pid] = cnt.get(pid, 0) + 1
    print("  매립 폴리곤 연도 정정:", cnt)
    json.dump(d, open(rp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return d


# ------------------------------------------------------------------ 3. 새만금
# 새만금 방조제 중심선(86점) — 실제 섬 자리에서 나눈 구간 꼭짓점 번호
DIKE_SPLITS = [
    # (id, name, year, note, start_idx, end_idx)
    ("saemangeum_dike_4", "새만금 방조제 4호", 2003, "2003-06 끝막이 완료 · 야미도~응도 11.4km (제4호)", 0, 34),
    ("saemangeum_dike_3", "새만금 방조제 3호", 1994, "1994-07 끝막이 완료 · 신시도~야미도 2.7km (제3호)", 34, 40),
    ("saemangeum_dike_2", "새만금 방조제 2호", 2006, "2006-04-21 최종 끝막이 완료 · 가력항~신시도 9.9km (제2호) — 바다가 완전히 닫힌 날", 40, 83),
    ("saemangeum_dike_1", "새만금 방조제 1호", 1994, "1994-07 끝막이 완료 · 부안 대항리~가력항 4.7km (제1호)", 83, 85),
]


def build_saemangeum_infra():
    ip = os.path.join(DATA, "v12_infra.geojson")
    d = json.load(open(ip, encoding="utf-8"))
    out = []
    center = None
    for f in d["features"]:
        if f["properties"].get("id") == "saemangeum_dike":
            center = f["geometry"]["coordinates"]
            src = f["properties"].get("src", "")
        else:
            out.append(f)
    assert center and len(center) == 86, len(center)
    for fid, name, year, note, a, b in DIKE_SPLITS:
        coords = center[a:b + 1]
        out.append({
            "type": "Feature",
            "properties": {
                "id": fid, "name": name, "year": year, "kind": "dike",
                "note": note, "len_pts": len(coords), "src": src,
            },
            "geometry": {"type": "LineString", "coordinates": coords},
        })
    d["features"] = out
    json.dump(d, open(ip, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("  새만금 방조제 선 4구간 분리:", [(n, y) for _, n, y, *_ in DIKE_SPLITS])
    return center


def build_saemangeum_mask(center):
    mp = os.path.join(DATA, "v12_bridge_masks.geojson")
    d = json.load(open(mp, encoding="utf-8"))
    mask = None
    others = []
    for f in d["features"]:
        if f["properties"].get("name") == "새만금 방조제":
            mask = f
        else:
            others.append(f)
    assert mask is not None
    poly = shape(mask["geometry"])
    cuts = []
    for idx in (34, 40, 83):
        p = center[idx]
        p0 = center[idx - 1]
        p1 = center[idx + 1]
        dx = (p1[0] - p0[0]) * math.cos(math.radians(p[1]))
        dy = p1[1] - p0[1]
        L = math.hypot(dx, dy) or 1.0
        px, py = -dy / L, dx / L  # 수직 방향
        R = 0.30  # 약 33km (폴리곤을 확실히 가로지르도록)
        cuts.append(LineString([(p[0] - px * R, p[1] - py * R), (p[0] + px * R, p[1] + py * R)]))
    pieces = [poly]
    for cut in cuts:
        nxt = []
        for g in pieces:
            res = split(g, cut)
            nxt.extend(list(res.geoms))
        pieces = nxt
    # 구간 분류 — 조각의 중심과 가장 가까운 중심선 위 위치(꼭짓점 번호) 로
    def nearest_idx(pt):
        best, bi = 1e9, 0
        for i, q in enumerate(center):
            d2 = (q[0] - pt[0]) ** 2 * math.cos(math.radians(35.9)) ** 2 + (q[1] - pt[1]) ** 2
            if d2 < best:
                best, bi = d2, i
        return bi

    sec_year = [(0, 34, 2003), (34, 40, 1994), (40, 83, 2006), (83, 86, 1994)]
    groups = {2003: [], 1994: [], 2006: []}
    for g in pieces:
        c = g.centroid
        bi = nearest_idx((c.x, c.y))
        yr = next(y for a, b, y in sec_year if a <= bi <= b)
        groups[yr].append(g)
    new_feats = []
    for yr in (2003, 1994, 2006):  # 순서: 4호(2003) · 1·3호(1994) · 2호(2006)
        if not groups[yr]:
            continue
        u = unary_union(groups[yr])
        new_feats.append({
            "type": "Feature",
            "properties": {"name": "새만금 방조제", "kind": "dike", "year": yr,
                           "src": "v14: v12 마스크를 방조제 1~4호 끝막이 연도별로 분할"},
            "geometry": mapping(u),
        })
    print("  새만금 방조제 마스크 분할:", [(f["properties"]["year"], round(shape(f["geometry"]).area * KM_PER_DEG, 1)) for f in new_feats])
    d["features"] = others + new_feats
    json.dump(d, open(mp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return d


# ------------------------------------------------------------------ 4. 군산CC
def build_gunsancc(osm):
    nodes, ways, rels = osm["osm_cc.xml"]
    golf = None
    for wid, w in ways.items():
        if w["tags"].get("leisure") == "golf_course":
            pts = [nodes[x] for x in w["refs"] if x in nodes]
            golf = Polygon(pts)
            if not golf.is_valid:
                golf = golf.buffer(0)
            print("  군산CC 부지:", wid, round(golf.area * KM_PER_DEG, 3), "㎢")
    assert golf is not None

    def closed_poly(wid):
        w = ways[wid]
        pts = [nodes[x] for x in w["refs"] if x in nodes]
        if len(pts) < 3 or w["refs"][0] != w["refs"][-1]:
            return None
        p = Polygon(pts)
        return p if p.is_valid and p.area > 0 else p.buffer(0)

    hazards = []
    for wid, w in ways.items():
        if w["tags"].get("natural") == "water" and w["tags"].get("golf") == "water_hazard":
            p = closed_poly(wid)
            if p is not None:
                hazards.append(p)
    for rel in rels:
        t = rel["tags"]
        if t.get("natural") == "water" and t.get("golf") == "water_hazard":
            rings = []
            for tp, ref, role in rel["members"]:
                if tp == "way" and ref in ways:
                    pts = [nodes[x] for x in ways[ref]["refs"] if x in nodes]
                    if len(pts) >= 2:
                        rings.append(LineString(pts))
            merged = linemerge(rings)
            parts = list(polygonize(merged))
            hazards += [p.buffer(0) for p in parts]
    union = unary_union([h.buffer(0) for h in hazards]).intersection(golf.buffer(0.0002))
    # 호수(water_hazard)만 남긴다 — 부지 밖으로 잘린 잔조각은 제외
    comps = [g for g in getattr(union, "geoms", [union]) if g.geom_type == "Polygon" and g.area * KM_PER_DEG > 0.00005]
    lake = unary_union(comps)
    lake_km2 = lake.area * KM_PER_DEG
    print(f"  군산CC 인공 호수: 조각 {len(comps)}개 · 합 {lake_km2:.3f}㎢ (≈ {lake_km2 * 302500 / 10000:.1f}만 평)")

    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "kind": "golf_site", "name": "군산CC (군산 컨트리클럽)",
                    "area_m2": 4240782, "lake_pyeong": 470000,
                    "groundbreaking": "2004-06-24", "holes_27": "2005-11-16",
                    "holes_36": "2006-10-23", "opened": "2007-05-25 (81홀)",
                    "note": "옥서면 옥봉리 · 2003년까지 천일염 폐염전 → 2004-06-24 기공 → 2005-11-16 27홀 → 2006-10-23 36홀 추가 → 2007-05-25 총 81홀 개장",
                    "src": "OSM way 95038747 (leisure=golf_course) · 디지털군산문화대전 · 대한골프협회",
                },
                "geometry": mapping(golf),
            },
            {
                "type": "Feature",
                "properties": {
                    "kind": "gcc_lake", "name": "군산CC 인공 호수", "show_from": 2007,
                    "note": "2004년 이전 숨김 · 2005·2006 부분(점진 전환) · 2007년부터 전체 표시",
                    "src": "OSM golf=water_hazard way 27개 + relation 16247873·16248032 (ODbL)",
                },
                "geometry": mapping(lake),
            },
        ],
    }
    outp = os.path.join(DATA, "v14_gunsancc.geojson")
    json.dump(fc, open(outp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("  →", outp, os.path.getsize(outp), "bytes")


def main():
    osm_dir = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OSM
    osm = {}
    for fn in ("osm_cc.xml", "osm_e1.xml", "osm_e2.xml"):
        osm[fn] = load_xml(os.path.join(osm_dir, fn))
    print("[1] 도로")
    build_roads(osm)
    print("[2] 오식도")
    build_osikdo()
    print("[3] 새만금")
    center = build_saemangeum_infra()
    build_saemangeum_mask(center)
    print("[4] 군산CC")
    build_gunsancc(osm)


if __name__ == "__main__":
    main()
