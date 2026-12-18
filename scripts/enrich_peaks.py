#!/usr/bin/env python3
"""Fill missing mountain range and prominence values in public/data/peaks.json.

Sources
  Wikidata (CC0)          mountain range and published prominence, converted to metres
  Natural Earth (public domain)  mountain range polygons for peaks without a Wikidata range
  Kirmse 2023 prominence (Copernicus GLO-30 DEM)  computed prominence for remaining peaks

Only empty fields are filled. Existing sourced values are kept.
"""
from __future__ import annotations

import json
import math
import os
import re
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT_PATH = os.path.join(ROOT, "public", "data", "peaks.json")
CACHE_DIR = "/tmp/peak-atlas/enrich"

WIKIDATA_QUERIES = {
    "wikidata_mountains.json": """SELECT ?item ?itemLabel ?lat ?lon ?ele ?eleUnit ?prom ?promUnit ?rangeLabel WHERE {
  ?item wdt:P17 wd:Q16; wdt:P625 ?coord; wdt:P31/wdt:P279* wd:Q8502.
  BIND(geof:latitude(?coord) AS ?lat) BIND(geof:longitude(?coord) AS ?lon)
  OPTIONAL { ?item p:P2044 ?eleSt. ?eleSt psv:P2044 ?eleVal. ?eleVal wikibase:quantityAmount ?ele; wikibase:quantityUnit ?eleUnit. }
  OPTIONAL { ?item p:P2660 ?promSt. ?promSt psv:P2660 ?promVal. ?promVal wikibase:quantityAmount ?prom; wikibase:quantityUnit ?promUnit. }
  OPTIONAL { ?item wdt:P4552 ?range. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr". }
}""",
    "wikidata_all.json": """SELECT ?item ?itemLabel ?lat ?lon ?prom ?promUnit ?rangeLabel WHERE {
  ?item wdt:P17 wd:Q16; wdt:P625 ?coord.
  { ?item wdt:P2660 ?promSt. } UNION { ?item wdt:P4552 ?range. }
  BIND(geof:latitude(?coord) AS ?lat) BIND(geof:longitude(?coord) AS ?lon)
  OPTIONAL { ?item p:P2660 ?promSt. ?promSt psv:P2660 ?promVal. ?promVal wikibase:quantityAmount ?prom; wikibase:quantityUnit ?promUnit. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr". }
}""",
}
NE_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_regions_polys.geojson"
KIRMSE_ID = "1HnMIZemDu3MgyCu7Fdy-VJOsiXTN5sYW"
KIRMSE_URL = f"https://drive.usercontent.google.com/download?id={KIRMSE_ID}&export=download&confirm=t"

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


def fetch(url, path, headers=None):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    req = urllib.request.Request(url, headers=headers or {})
    print("Downloading", url)
    with urllib.request.urlopen(req, timeout=180) as response, open(path, "wb") as out:
        while True:
            block = response.read(1 << 20)
            if not block:
                break
            out.write(block)


def download_wikidata():
    headers = {"User-Agent": "ManyPeaksCanada/1.0 (data enrichment)"}
    for name, query in WIKIDATA_QUERIES.items():
        path = os.path.join(CACHE_DIR, name)
        if os.path.exists(path) and os.path.getsize(path) > 0:
            continue
        url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(query)
        print("Querying Wikidata:", name)
        fetch(url, path, headers)
    return [os.path.join(CACHE_DIR, n) for n in ("wikidata_mountains.json", "wikidata_all.json")]


def download_ne():
    path = os.path.join(CACHE_DIR, "ne_geography_regions_polys.geojson")
    fetch(NE_URL, path, {"User-Agent": "ManyPeaksCanada/1.0"})
    return path


def kirmse_text_path():
    path = os.path.join(CACHE_DIR, "all-peaks-sorted-p100.txt")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    zip_path = os.path.join(CACHE_DIR, "all-peaks-p100-2023.zip")
    fetch(KIRMSE_URL, zip_path)
    print("Extracting Kirmse prominence data")
    with zipfile.ZipFile(zip_path) as zf:
        target = [n for n in zf.namelist() if n.endswith(".txt")][0]
        with zf.open(target) as src, open(path, "wb") as dst:
            while True:
                block = src.read(1 << 20)
                if not block:
                    break
                dst.write(block)
    return path


def norm_name(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1, math.sqrt(a)))


def unit_metres(value, unit_uri):
    unit = (unit_uri or "").rsplit("/", 1)[-1]
    if unit == "Q3710":  # foot
        return value * 0.3048
    if unit in ("Q11573", "Q828224", ""):  # metre or unspecified
        return value
    return None


def load_wikidata(paths):
    items = {}

    def blank(qid):
        return {
            "qid": qid,
            "name": None,
            "lat": None,
            "lon": None,
            "ele": [],
            "prom": [],
            "ranges": Counter(),
        }

    for path in paths:
        rows = json.load(open(path, encoding="utf-8"))["results"]["bindings"]
        for row in rows:
            qid = row["item"]["value"].rsplit("/", 1)[-1]
            item = items.setdefault(qid, blank(qid))
            if "itemLabel" in row:
                item["name"] = row["itemLabel"]["value"]
            if "lat" in row:
                item["lat"] = float(row["lat"]["value"])
                item["lon"] = float(row["lon"]["value"])
            if "ele" in row:
                value = unit_metres(float(row["ele"]["value"]), row.get("eleUnit", {}).get("value"))
                if value is not None and value > 0:
                    item["ele"].append(value)
            if "prom" in row:
                value = unit_metres(float(row["prom"]["value"]), row.get("promUnit", {}).get("value"))
                if value is not None and value > 0:
                    item["prom"].append(value)
            if "rangeLabel" in row:
                label = row["rangeLabel"]["value"].strip()
                if label:
                    item["ranges"][label] += 1
    return items


def pick_range(counter):
    if not counter:
        return None
    return min(counter.items(), key=lambda kv: (-kv[1], len(kv[0]), kv[0]))[0]


def pick_prom(values, ele):
    valid = sorted(v for v in values if 8 <= v <= ele + 5)
    if not valid:
        return None
    return int(round(valid[len(valid) // 2]))


def match_wikidata(cols, items):
    """Return {peak index: (range, prominence)} matched by QID or exact name near the summit."""
    grid = defaultdict(list)
    for item in items.values():
        if item["lat"] is not None and item["name"]:
            grid[(int(item["lat"] * 10), int(item["lon"] * 10))].append(item)

    direct = {}
    via_name = {}
    for i in range(len(cols["id"])):
        qid = cols["wikidata"][i]
        if qid and qid in items:
            direct[i] = items[qid]
            continue
        if cols["range"][i] != -1 and cols["prominence"][i]:
            continue
        lat, lon = cols["lat"][i], cols["lon"][i]
        name = cols["name"][i]
        if not name or name.startswith("Unnamed peak "):
            continue
        target = norm_name(name)
        if not target:
            continue
        best = None
        best_score = 1e9
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for item in grid.get((int(lat * 10) + dy, int(lon * 10) + dx), ()):
                    if norm_name(item["name"]) != target:
                        continue
                    dist = haversine_km(lat, lon, item["lat"], item["lon"])
                    if dist > 8.0:
                        continue
                    if item["ele"]:
                        ele_diff = abs(cols["ele"][i] - min(item["ele"]))
                        if ele_diff > max(120, cols["ele"][i] * 0.05):
                            continue
                        score = dist + ele_diff / 30
                    else:
                        score = dist
                    if score < best_score:
                        best_score = score
                        best = item
        if best is not None:
            via_name[i] = best
    return direct, via_name


# --------------------------------------------------------------------------- #
# Natural Earth mountain range polygons
# --------------------------------------------------------------------------- #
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


def ne_label(raw):
    if raw in NE_RANGE_NAMES:
        return NE_RANGE_NAMES[raw]
    words = raw.replace("MTS.", "Mountains").replace("MTS", "Mountains").replace("MT.", "Mount").replace("RA.", "Range")
    titled = words.title()
    return titled.replace("Mts.", "Mountains").replace("Mts", "Mountains")


def load_ne_polygons(path):
    data = json.load(open(path, encoding="utf-8"))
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
            xs = [p[0] for p in outer]
            ys = [p[1] for p in outer]
            bbox = (min(xs), min(ys), max(xs), max(ys))
            if bbox[2] < -142 or bbox[0] > -50 or bbox[3] < 40 or bbox[1] > 84:
                continue
            out.append((ne_label(raw), geom, bbox, (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])))
    return out


def ne_range_for(lon, lat, polygons):
    best = None
    for label, geom, bbox, area in polygons:
        if not (bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]):
            continue
        if geom_contains(geom, lon, lat):
            if best is None or area < best[0]:
                best = (area, label)
    return best[1] if best else None


# --------------------------------------------------------------------------- #
# Kirmse prominence (computed from Copernicus GLO-30)
# --------------------------------------------------------------------------- #
def kirmse_matches(cols):
    grid = defaultdict(list)
    for i in range(len(cols["id"])):
        grid[(int(cols["lat"][i] * 10), int(cols["lon"][i] * 10))].append(i)
    cands = defaultdict(list)
    with open(kirmse_text_path(), encoding="latin1") as f:
        for line in f:
            parts = line.strip().split(",")
            if len(parts) < 6:
                continue
            try:
                lat = float(parts[0])
                lon = float(parts[1])
                ele = float(parts[2])
                prom = float(parts[5])
            except ValueError:
                continue
            if lat < 40 or lat > 84 or lon < -142 or lon > -50:
                continue
            gy, gx = int(lat * 10), int(lon * 10)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    for i in grid.get((gy + dy, gx + dx), ()):
                        de = abs(ele - cols["ele"][i])
                        if de > max(90, cols["ele"][i] * 0.04):
                            continue
                        dist = haversine_km(lat, lon, cols["lat"][i], cols["lon"][i])
                        if dist > 3.2:
                            continue
                        cands[i].append((dist, de, prom))

    matches = {}
    for i, candidates in cands.items():
        ele = cols["ele"][i]
        best = None
        for dist, de, prom in candidates:
            if dist > 2.2 or de > max(65, ele * 0.022):
                continue
            score = dist * dist + (de / 32.0) ** 2
            if best is None or score < best[0]:
                best = (score, prom)
        if best is not None:
            value = int(round(best[1]))
            if 8 <= value <= ele + 5:
                matches[i] = value
    return matches


def main():
    packed = json.load(open(OUT_PATH, encoding="utf-8"))
    cols = packed["cols"]
    n = len(cols["id"])
    wd_paths = download_wikidata()
    items = load_wikidata(wd_paths)
    direct, via_name = match_wikidata(cols, items)

    ne_polys = load_ne_polygons(download_ne())

    # Temporary range labels, resolved to the packed lookup table at the end.
    ranges = list(packed["ranges"])
    range_index = {r: i for i, r in enumerate(ranges)}

    def set_range(i, label):
        if not label:
            return False
        if label not in range_index:
            range_index[label] = len(ranges)
            ranges.append(label)
        cols["range"][i] = range_index[label]
        return True

    stats = Counter()
    wd_matched = 0
    for i in range(n):
        item = direct.get(i) or via_name.get(i)
        if item:
            wd_matched += 1
            if cols["range"][i] == -1:
                label = pick_range(item["ranges"])
                if set_range(i, label):
                    stats["range_wikidata"] += 1
            if not cols["prominence"][i]:
                value = pick_prom(item["prom"], cols["ele"][i])
                if value:
                    cols["prominence"][i] = value
                    stats["prom_wikidata"] += 1

    for i in range(n):
        if cols["range"][i] != -1:
            continue
        label = ne_range_for(cols["lon"][i], cols["lat"][i], ne_polys)
        if set_range(i, label):
            stats["range_natural_earth"] += 1

    kirmse = kirmse_matches(cols)
    for i, value in kirmse.items():
        if not cols["prominence"][i]:
            cols["prominence"][i] = value
            stats["prom_kirmse"] += 1

    # Sort lookup lists for stable output and remap columns.
    old_ranges = cols["range"]
    sorted_ranges = sorted(ranges)
    new_index = {r: i for i, r in enumerate(sorted_ranges)}
    cols["range"] = [new_index[ranges[idx]] if idx >= 0 else -1 for idx in old_ranges]
    packed["ranges"] = sorted_ranges

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(packed, f, ensure_ascii=False, separators=(",", ":"))

    missing_range = sum(1 for x in cols["range"] if x == -1)
    missing_prom = sum(1 for x in cols["prominence"] if not x)
    print(f"Wikidata matches: {wd_matched} peaks")
    print("Filled:", dict(stats))
    print(f"Remaining missing ranges: {missing_range}; remaining missing prominence: {missing_prom}")
    print(f"Ranges lookup: {len(sorted_ranges)} names")


if __name__ == "__main__":
    main()
