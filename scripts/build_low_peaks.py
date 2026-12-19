#!/usr/bin/env python3
"""Build the lower-summit tier (below 1,000 m) for Many Peaks Canada.

Reads the existing high-summit atlas plus cached source extracts:
  public/data/peaks.json              existing summits at or above 1,000 m
  /tmp/ca-peaks-all.json              OpenStreetMap peaks in Canada (Overpass)
  /tmp/openpeaks-index.geojson        Open Peaks index (CC0)
  /tmp/ne_admin1.geojson              Natural Earth admin-1 boundaries
  /tmp/ne_geo.geojson                 Natural Earth mountain range polygons

Writes public/data/peaks-low.json in the same compact column format.
"""
from __future__ import annotations

import json
import math
import os
import re
import unicodedata
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
HIGH_PATH = os.path.join(ROOT, "public", "data", "peaks.json")
OUT_PATH = os.path.join(ROOT, "public", "data", "peaks-low.json")
OSM_PATH = "/tmp/ca-peaks-all.json"
OP_PATH = "/tmp/openpeaks-index.geojson"
ADMIN1_PATH = "/tmp/ne_admin1.geojson"
GEO_PATH = "/tmp/ne_geo.geojson"

NE_RANGE_NAMES = {
    "ROCKY MOUNTAINS": "Rocky Mountains",
    "COAST MOUNTAINS": "Coast Mountains",
    "COLUMBIA MTS.": "Columbia Mountains",
    "CASCADE RANGE": "Cascade Range",
    "APPALACHIAN MTS.": "Appalachian Mountains",
    "MACKENZIE MTS.": "Mackenzie Mountains",
    "SELWYN MTS.": "Selwyn Mountains",
    "OGILVIE MTS.": "Ogilvie Mountains",
    "CASSIAR MTS.": "Cassiar Mountains",
    "CARIBOU MTS.": "Caribou Mountains",
    "TORNGAT MTS.": "Torngat Mountains",
    "BROOKS RANGE": "Brooks Range",
    "FRASER PLATEAU": "Fraser Plateau",
    "YUKON PLATEAU": "Yukon Plateau",
}


def clean_text(value):
    if not value:
        return None
    s = re.sub(r"\s+", " ", str(value)).strip()
    return s or None


def parse_number(raw):
    if raw is None:
        return None
    s = str(raw).strip().replace("\u00a0", " ").replace("\u202f", " ")
    if not s:
        return None
    s = re.sub(r"(?<=\d)[ \u2009](?=\d{3}\b)", "", s)
    m = re.search(r"-?\d[\d.,]*", s)
    if not m:
        return None
    num = m.group(0).rstrip(".,")
    if "," in num and "." in num:
        if num.rfind(",") > num.rfind("."):
            num = num.replace(".", "").replace(",", ".")
        else:
            num = num.replace(",", "")
    elif "," in num:
        if re.fullmatch(r"\d{1,3}(,\d{3})+", num):
            num = num.replace(",", "")
        else:
            num = num.replace(",", ".")
    try:
        return float(num), s.lower()
    except ValueError:
        return None


def parse_elevation(tags):
    parsed = parse_number(tags.get("ele"))
    if parsed is None:
        return None
    val, lower = parsed
    is_feet = bool(re.search(r"(\bft\b|feet|foot|')", lower))
    if not is_feet and val > 8000:
        is_feet = True
    if is_feet:
        val *= 0.3048
    return val


def parse_prominence(tags, ele):
    raw = tags.get("prominence")
    if not raw:
        return None
    parsed = parse_number(raw)
    if parsed is None:
        return None
    val, lower = parsed
    if re.search(r"(\bft\b|feet|foot|')", lower):
        val *= 0.3048
    elif val > 8000:
        val *= 0.3048
    if val < 8 or val > ele + 5 or val > 7000:
        return None
    return int(round(val))


def norm_name(value):
    s = unicodedata.normalize("NFKD", value or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"\s+", " ", s)


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1, math.sqrt(a)))


def ring_contains(ring, x, y):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-18) + xi):
            inside = not inside
        j = i
    return inside


def geom_contains(geom, x, y):
    if geom["type"] == "Polygon":
        polys = [geom["coordinates"]]
    elif geom["type"] == "MultiPolygon":
        polys = geom["coordinates"]
    else:
        return False
    for poly in polys:
        if not poly:
            continue
        outer = poly[0]
        if x < min(p[0] for p in outer) or x > max(p[0] for p in outer):
            continue
        if y < min(p[1] for p in outer) or y > max(p[1] for p in outer):
            continue
        inside = False
        for ring in poly:
            if ring_contains(ring, x, y):
                inside = not inside
        if inside:
            return True
    return False


def load_admin1():
    data = json.load(open(ADMIN1_PATH, encoding="utf-8"))
    out = []
    for f in data["features"]:
        p = f["properties"]
        if p.get("adm0_a3") != "CAN" and p.get("admin") != "Canada":
            continue
        geom = f.get("geometry")
        if not geom:
            continue
        if geom["type"] == "Polygon":
            polys = [geom["coordinates"]]
        elif geom["type"] == "MultiPolygon":
            polys = geom["coordinates"]
        else:
            continue
        xs, ys = [], []
        for poly in polys:
            for ring in poly:
                for pt in ring:
                    xs.append(pt[0])
                    ys.append(pt[1])
        label = clean_text(p.get("name_en") or p.get("name"))
        # Match the spelling used by the existing high-summit atlas.
        if label == "Quebec":
            label = "Quebec"
        out.append({"label": label, "geom": geom, "bbox": (min(xs), min(ys), max(xs), max(ys))})
    return out


def region_for(lon, lat, regions):
    for item in regions:
        b = item["bbox"]
        if b[0] <= lon <= b[2] and b[1] <= lat <= b[3] and geom_contains(item["geom"], lon, lat):
            return item["label"]
    return None


def ne_label(raw):
    if raw in NE_RANGE_NAMES:
        return NE_RANGE_NAMES[raw]
    words = raw.replace("MTS.", "Mountains").replace("MTS", "Mountains").replace("MT.", "Mount").replace("RA.", "Range")
    titled = words.title()
    return titled.replace("Mts.", "Mountains").replace("Mts", "Mountains")


def load_ranges():
    data = json.load(open(GEO_PATH, encoding="utf-8"))
    out = []
    for feature in data["features"]:
        props = feature["properties"]
        if props.get("FEATURECLA") != "Range/mtn":
            continue
        geom = feature.get("geometry")
        raw = props.get("NAME")
        if not geom or not raw:
            continue
        if geom["type"] == "Polygon":
            polys = [geom["coordinates"]]
        elif geom["type"] == "MultiPolygon":
            polys = geom["coordinates"]
        else:
            continue
        for poly in polys:
            if not poly:
                continue
            outer = poly[0]
            xs = [pt[0] for pt in outer]
            ys = [pt[1] for pt in outer]
            bbox = (min(xs), min(ys), max(xs), max(ys))
            if bbox[2] < -142 or bbox[0] > -50 or bbox[3] < 40 or bbox[1] > 84:
                continue
            out.append((ne_label(raw), geom, bbox, (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])))
    return out


def range_for(lon, lat, ranges):
    best = None
    for label, geom, bbox, area in ranges:
        if not (bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]):
            continue
        if geom_contains(geom, lon, lat):
            if best is None or area < best[0]:
                best = (area, label)
    return best[1] if best else None


def write_atlas(peaks):
    countries = sorted({p["country"] for p in peaks})
    country_index = {c: i for i, c in enumerate(countries)}
    codes = {}
    for p in peaks:
        codes.setdefault(p["country"], p.get("countryCode") or "")
    regions = sorted({p["region"] for p in peaks if p.get("region")})
    region_index = {r: i for i, r in enumerate(regions)}
    ranges = sorted({p["range"] for p in peaks if p.get("range")})
    range_index = {r: i for i, r in enumerate(ranges)}
    sources = ["osm", "openpeaks", "curated"]
    source_index = {s: i for i, s in enumerate(sources)}
    cols = {
        "id": [p["id"] for p in peaks],
        "name": [p["name"] for p in peaks],
        "lat": [p["lat"] for p in peaks],
        "lon": [p["lon"] for p in peaks],
        "ele": [p["ele"] for p in peaks],
        "country": [country_index[p["country"]] for p in peaks],
        "region": [region_index[p["region"]] if p.get("region") else -1 for p in peaks],
        "range": [range_index[p["range"]] if p.get("range") else -1 for p in peaks],
        "prominence": [p.get("prominence") or 0 for p in peaks],
        "volcano": [1 if p.get("volcano") else 0 for p in peaks],
        "source": [source_index[p["source"]] for p in peaks],
        "osmId": [p.get("osmId") or 0 for p in peaks],
        "wikidata": [p.get("wikidata") or "" for p in peaks],
        "wikipedia": [p.get("wikipedia") or "" for p in peaks],
    }
    packed = {
        "v": 1,
        "countries": countries,
        "codes": [codes[c] for c in countries],
        "regions": regions,
        "ranges": ranges,
        "sources": sources,
        "cols": cols,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(packed, f, ensure_ascii=False, separators=(",", ":"))


def main():
    high = json.load(open(HIGH_PATH, encoding="utf-8"))
    high_cols = high["cols"]
    known = []
    for i in range(len(high_cols["id"])):
        known.append(
            {
                "lat": high_cols["lat"][i],
                "lon": high_cols["lon"][i],
                "ele": high_cols["ele"][i],
                "name": high_cols["name"][i],
                "id": high_cols["id"][i],
            }
        )
    max_unnamed = 0
    for name in high_cols["name"]:
        m = re.fullmatch(r"Unnamed peak (\d+)", name)
        if m:
            max_unnamed = max(max_unnamed, int(m.group(1)))

    admin1 = load_admin1()
    ranges = load_ranges()
    valid_regions = {item["label"] for item in admin1}
    region_anchors = []
    for i in range(len(high_cols["id"])):
        r = high_cols["region"][i]
        if r >= 0:
            region_anchors.append((high_cols["lat"][i], high_cols["lon"][i], high["regions"][r]))

    def nearest_region(lat, lon):
        best = None
        for alat, alon, label in region_anchors:
            d = (alat - lat) ** 2 + ((alon - lon) * math.cos(math.radians(lat))) ** 2
            if best is None or d < best[0]:
                best = (d, label)
        return best[1] if best else None

    osm_raw = json.load(open(OSM_PATH, encoding="utf-8")).get("elements", [])
    lows = []
    osm_ids = set()
    for element in osm_raw:
        if element.get("type") != "node":
            continue
        tags = element.get("tags") or {}
        ele = parse_elevation(tags)
        if ele is None or ele < 0 or ele >= 1000 or ele > 8000:
            continue
        lat, lon = round(float(element["lat"]), 5), round(float(element["lon"]), 5)
        name = clean_text(tags.get("name") or tags.get("name:en") or tags.get("name:fr"))
        region = region_for(lon, lat, admin1)
        if region not in valid_regions:
            region = nearest_region(lat, lon)
        record = {
            "id": f"osm-{element['id']}",
            "name": name or "Unnamed summit",
            "lat": lat,
            "lon": lon,
            "ele": round(ele),
            "country": "Canada",
            "countryCode": "CA",
            "region": region or "Canada",
            "range": range_for(lon, lat, ranges),
            "prominence": parse_prominence(tags, ele),
            "volcano": tags.get("natural") == "volcano",
            "source": "osm",
            "osmId": int(element["id"]),
            "wikidata": clean_text(tags.get("wikidata")),
            "wikipedia": clean_text(tags.get("wikipedia") or tags.get("wikipedia:en")),
        }
        lows.append(record)
        osm_ids.add(record["id"])
        known.append({"lat": lat, "lon": lon, "ele": record["ele"], "name": record["name"], "id": record["id"]})

    # Add Open Peaks summits that are not already within 3 km of a known summit.
    grid = defaultdict(list)
    for k in known:
        grid[(int(k["lat"] * 20), int(k["lon"] * 20))].append(k)

    op_raw = json.load(open(OP_PATH, encoding="utf-8")).get("features", [])
    added_op = 0
    for index, feature in enumerate(op_raw):
        props = feature.get("properties") or {}
        geom = feature.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        meters = props.get("meters")
        if meters is None or meters < 0 or meters >= 1000 or meters > 8000:
            continue
        if "Canada" not in (props.get("countries") or []):
            continue
        lon, lat = round(float(geom["coordinates"][0]), 5), round(float(geom["coordinates"][1]), 5)
        gy, gx = int(lat * 20), int(lon * 20)
        duplicate = False
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for other in grid.get((gy + dy, gx + dx), ()):
                    if haversine_km(lat, lon, other["lat"], other["lon"]) <= 3.0:
                        duplicate = True
                        break
                if duplicate:
                    break
            if duplicate:
                break
        if duplicate:
            continue
        region = region_for(lon, lat, admin1)
        if region not in valid_regions:
            # Open Peaks covers North America; skip points that fall outside Canada.
            continue
        ranges_list = [clean_text(r) for r in (props.get("regions") or []) if clean_text(r)]
        states = [clean_text(s) for s in (props.get("states") or []) if clean_text(s)]
        record = {
            "id": f"op-{index}",
            "name": clean_text(props.get("name")) or "Unnamed summit",
            "lat": lat,
            "lon": lon,
            "ele": round(float(meters)),
            "country": "Canada",
            "countryCode": "CA",
            "region": region or (states[0] if states else "Canada"),
            "range": (ranges_list[-1] if ranges_list else None) or range_for(lon, lat, ranges),
            "prominence": None,
            "volcano": False,
            "source": "openpeaks",
            "osmId": None,
            "wikidata": None,
            "wikipedia": None,
        }
        lows.append(record)
        grid[(gy, gx)].append({"lat": lat, "lon": lon, "ele": record["ele"], "name": record["name"], "id": record["id"]})
        added_op += 1

    # Number unnamed lower summits after the existing high-summit placeholders.
    unnamed = sorted(
        [p for p in lows if p["name"] == "Unnamed summit"],
        key=lambda p: (-p["ele"], p["lat"], p["lon"], p["id"]),
    )
    for offset, p in enumerate(unnamed, 1):
        p["name"] = f"Unnamed peak {max_unnamed + offset}"

    lows.sort(key=lambda p: (-p["ele"], p["name"].lower(), p["lat"], p["lon"]))
    ids = [p["id"] for p in lows]
    assert len(ids) == len(set(ids)), "duplicate ids"
    write_atlas(lows)

    named = sum(1 for p in lows if not p["name"].startswith("Unnamed peak "))
    by_source = defaultdict(int)
    for p in lows:
        by_source[p["source"]] += 1
    print(f"LOW peaks: {len(lows)} | named={named} | sources={dict(by_source)} | added Open Peaks={added_op}")
    print(f"bytes={os.path.getsize(OUT_PATH):,}")
    for band in ((0, 100), (100, 250), (250, 500), (500, 750), (750, 1000)):
        count = sum(1 for p in lows if band[0] <= p["ele"] < band[1])
        print(f"  {band[0]:>3}-{band[1]:<4} m: {count}")


if __name__ == "__main__":
    main()
