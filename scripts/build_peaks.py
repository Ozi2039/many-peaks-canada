#!/usr/bin/env python3
"""Build the summit dataset used by the Many Peaks Canada web app.

Inputs
  /tmp/peak-atlas/raw/*.json            OpenStreetMap nodes from fetch_peaks.py
  /tmp/peak-atlas/openpeaks-na.geojson  Open Peaks (CC0) North America extract
  /tmp/ne_10m_admin_0_countries.geojson Natural Earth country polygons
  /tmp/ne_10m_admin_1_states_provinces.geojson  Natural Earth admin-1 polygons

Output
  public/data/peaks.json  every Canadian summit at or above 1,000 m, sorted by
                          elevation, stored as compact columns for a fast download
"""
from __future__ import annotations

import glob
import json
import math
import os
import re
import unicodedata
from collections import Counter, defaultdict

RAW_DIR = "/tmp/peak-atlas/raw"
OP_PATH = "/tmp/peak-atlas/openpeaks-na.geojson"
COUNTRY_PATH = "/tmp/ne_10m_admin_0_countries.geojson"
ADMIN1_PATH = "/tmp/ne_10m_admin_1_states_provinces.geojson"
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "data", "peaks.json")

MIN_ELE = 1000.0
MAX_ELE = 6300.0  # Mount Logan is 5,959 m; anything higher is a data error
TARGET_COUNTRY = "Canada"

# Some OSM summits in the Rockies carry only the French range name instead of
# their own name. Replace those generic labels with numbered placeholder names.
GENERIC_RANGE_NAMES = {"montagnes rocheuses", "rocky mountains"}

# Summits that are missing or mislabeled in OpenStreetMap. Each one is a
# well-known high point verified against Wikipedia / Wikidata.
CURATED = [
    {
        "id": "curated-pico-duarte",
        "name": "Pico Duarte",
        "lat": 19.02306,
        "lon": -70.99806,
        "ele": 3098,
        "country": "Dominican Republic",
        "range": "Cordillera Central",
        "prominence": 3098,
        "volcano": False,
        "wikidata": None,
        "wikipedia": "en:Pico Duarte",
    },
]

COUNTRY_RENAME = {
    "United States of America": "United States",
    "The Bahamas": "Bahamas",
}


# --------------------------------------------------------------------------- #
# Geometry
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
    """Even-odd test over all rings (handles holes and multipolygons)."""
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


def make_poly_index(features, extra_props=()):
    items = []
    for f in features:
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
                for p in ring:
                    xs.append(p[0])
                    ys.append(p[1])
        props = f["properties"]
        item = {
            "bbox": (min(xs), min(ys), max(xs), max(ys)),
            "geom": geom,
            "p": {k: props.get(k) for k in extra_props},
        }
        items.append(item)
    return items


def bbox_has(b, x, y):
    return b[0] <= x <= b[2] and b[1] <= y <= b[3]


# --------------------------------------------------------------------------- #
# Parsing helpers
# --------------------------------------------------------------------------- #
def norm_name(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    s = s.lower()
    s = re.sub(r"\b(mount|mt|mountains?|cerro|volcan|volcano|pico|peak)\b", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"\s+", " ", s)


def parse_number(raw):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    s = s.replace("\u00a0", " ").replace("\u202f", " ")
    s = re.sub(r"(?<=\d)[ \u2009](?=\d{3}\b)", "", s)  # "2 350" -> "2350"
    # take the first number, ignoring confidence prefixes like "~" or "c."
    m = re.search(r"\d[\d.,]*", s)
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
        val = float(num)
    except ValueError:
        return None
    return val, s.lower()


def parse_elevation(tags):
    """Return (metres, raw_string) or (None, None)."""
    raw = tags.get("ele")
    parsed = parse_number(raw)
    if parsed is None:
        return None, None
    val, lower = parsed
    is_feet = bool(re.search(r"(\bft\b|feet|foot|')", lower))
    if not is_feet and val > 7000 and "ele:ft" in tags:
        is_feet = True
    if not is_feet and val > 8000:  # North America's highest summit is 6,190 m
        is_feet = True
    if is_feet:
        val *= 0.3048
    return val, str(raw).strip()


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


def clean_text(s):
    if not s:
        return None
    s = re.sub(r"\s+", " ", str(s)).strip()
    return s or None


def write_atlas(peaks):
    """Write the atlas as column arrays with shared lookup tables."""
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
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(packed, f, ensure_ascii=False, separators=(",", ":"))


def number_unnamed_peaks(peaks):
    """Give placeholder names to generic-range summits and other unnamed summits.

    Summits tagged only with a range name are numbered first (1..N), then the
    remaining unnamed summits continue from N + 1, highest summit first.
    """
    key = lambda p: (-p["ele"], p["lat"], p["lon"], p["id"])
    generic = [p for p in peaks if (p.get("name") or "").strip().casefold() in GENERIC_RANGE_NAMES]
    generic.sort(key=key)
    for i, p in enumerate(generic, 1):
        p["name"] = f"Unnamed peak {i}"
    remaining = [p for p in peaks if p["name"] == "Unnamed summit"]
    remaining.sort(key=key)
    for i, p in enumerate(remaining, len(generic) + 1):
        p["name"] = f"Unnamed peak {i}"
    return len(generic), len(remaining)


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# --------------------------------------------------------------------------- #
# Reference polygons
# --------------------------------------------------------------------------- #
def load_reference():
    countries_raw = json.load(open(COUNTRY_PATH))["features"]
    na_features = []
    for f in countries_raw:
        p = f["properties"]
        if (p.get("CONTINENT") or p.get("CONTINENT_E")) != "North America":
            continue
        admin = p.get("ADMIN") or p.get("NAME")
        if not admin:
            continue
        na_features.append(
            {
                "type": "Feature",
                "geometry": f["geometry"],
                "properties": {
                    "admin": COUNTRY_RENAME.get(admin, admin),
                    "code": p.get("ISO_A2") if p.get("ISO_A2") not in (None, "-99") else None,
                    "name_en": p.get("NAME_EN") or admin,
                },
            }
        )
    countries = make_poly_index(na_features, ("admin", "code", "name_en"))

    admin1_raw = json.load(open(ADMIN1_PATH))["features"]
    admin1_features = []
    for f in admin1_raw:
        p = f["properties"]
        admin = COUNTRY_RENAME.get(p.get("admin") or "", p.get("admin") or "")
        if not any(c["p"]["admin"] == admin for c in countries):
            continue
        admin1_features.append(
            {
                "type": "Feature",
                "geometry": f["geometry"],
                "properties": {
                    "name": p.get("name_en") or p.get("name") or p.get("name_local"),
                    "admin": admin,
                },
            }
        )
    admin1 = make_poly_index(admin1_features, ("name", "admin"))
    admin1_by_country = defaultdict(list)
    for item in admin1:
        admin1_by_country[item["p"]["admin"]].append(item)
    return countries, admin1_by_country


def find_country(countries, lon, lat):
    for c in countries:
        if bbox_has(c["bbox"], lon, lat) and geom_contains(c["geom"], lon, lat):
            return c["p"]
    return None


def find_region(admin1_by_country, admin, lon, lat):
    for a in admin1_by_country.get(admin, []):
        if bbox_has(a["bbox"], lon, lat) and geom_contains(a["geom"], lon, lat):
            return clean_text(a["p"]["name"])
    return None


# --------------------------------------------------------------------------- #
# Open Peaks helpers
# --------------------------------------------------------------------------- #
def cell_key(lat, lon, size=10):
    return (math.floor(lat * size), math.floor(lon * size))


def nearby_cells(lat, lon, size=10, radius=1):
    cy, cx = cell_key(lat, lon, size)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            yield (cy + dy, cx + dx)


def load_openpeaks(countries):
    raw = json.load(open(OP_PATH))["features"]
    out = []
    for i, f in enumerate(raw):
        p = f.get("properties") or {}
        meters = p.get("meters")
        if meters is None:
            continue
        if meters < MIN_ELE - 0.5 or meters > MAX_ELE:
            continue
        geom = f.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        lon, lat = geom["coordinates"][:2]
        c = find_country(countries, lon, lat)
        if not c:
            # Fall back to the supplied country name only when it is clearly North American.
            fallback = None
            for name in p.get("countries") or []:
                nm = COUNTRY_RENAME.get(name, name)
                if nm in NA_NAME_SET:
                    fallback = nm
            if fallback is None:
                continue
            code = NA_NAME_TO_CODE.get(fallback, "")
            c = {"admin": fallback, "code": code}
        regions = [r for r in (p.get("regions") or []) if r]
        states = p.get("states") or []
        out.append(
            {
                "opIndex": i,
                "name": clean_text(p.get("name")) or "Unnamed summit",
                "lat": round(float(lat), 5),
                "lon": round(float(lon), 5),
                "meters": float(meters),
                "country": c["admin"],
                "countryCode": c.get("code") or "",
                "region": clean_text(states[0]) if states else None,
                "range": clean_text(regions[-1]) if regions else None,
                "regions": regions,
            }
        )
    return out


# Filled in main() from country polygons.
NA_NAME_SET = set()
NA_NAME_TO_CODE = {}


# --------------------------------------------------------------------------- #
# Build
# --------------------------------------------------------------------------- #
def main():
    countries, admin1_by_country = load_reference()
    NA_NAME_SET.update(c["p"]["admin"] for c in countries)
    for c in countries:
        if c["p"]["code"]:
            NA_NAME_TO_CODE[c["p"]["admin"]] = c["p"]["code"]

    op_all = load_openpeaks(countries)
    print(f"Open Peaks records >= {MIN_ELE:.0f} m in North America: {len(op_all)}")

    # ---- Load and dedupe raw OSM nodes -------------------------------------
    raw_nodes = {}
    for path in sorted(glob.glob(os.path.join(RAW_DIR, "*.json"))):
        try:
            data = json.load(open(path))
        except Exception as ex:  # noqa: BLE001
            print("WARN unreadable", path, ex)
            continue
        for el in data.get("elements", []):
            if el.get("type") != "node":
                continue
            raw_nodes[el["id"]] = el
    print(f"OSM nodes with ele in raw tiles: {len(raw_nodes)}")

    candidates = []
    bad_ele = 0
    no_country = 0
    for nid, el in raw_nodes.items():
        tags = el.get("tags") or {}
        if not tags.get("ele"):
            continue
        ele_raw, ele_str = parse_elevation(tags)
        if ele_raw is None or ele_raw < MIN_ELE or ele_raw > MAX_ELE:
            bad_ele += 1
            continue
        lat, lon = el.get("lat"), el.get("lon")
        if lat is None or lon is None:
            continue
        country = find_country(countries, lon, lat)
        if country is None:
            no_country += 1
            continue
        name = clean_text(tags.get("name"))
        natural = tags.get("natural")
        candidates.append(
            {
                "osmId": nid,
                "name": name,
                "lat": round(float(lat), 5),
                "lon": round(float(lon), 5),
                "ele": round(ele_raw, 1),
                "rawEle": ele_raw,
                "eleStr": ele_str,
                "country": country["admin"],
                "countryCode": country.get("code") or "",
                "region": find_region(admin1_by_country, country["admin"], lon, lat),
                "range": clean_text(tags.get("range") or tags.get("mountain_range")),
                "prominence": parse_prominence(tags, ele_raw),
                "volcano": natural == "volcano",
                "wikidata": clean_text(tags.get("wikidata")),
                "wikipedia": clean_text(tags.get("wikipedia")),
                "tags": tags,
            }
        )
    print(f"Candidates >= {MIN_ELE:.0f} m: {len(candidates)} (below/out-of-range ele: {bad_ele}, outside NA: {no_country})")

    # ---- Deduplicate OSM candidates ----------------------------------------
    def richness(c):
        return (
            (3 if c["wikidata"] else 0)
            + (2 if c["prominence"] else 0)
            + (2 if c["name"] else 0)
            + (1 if c["range"] else 0)
            + (1 if c["wikipedia"] else 0)
            + len(c["tags"]) * 0.01
        )

    candidates.sort(key=lambda c: (-richness(c), -c["rawEle"]))
    grid = defaultdict(list)
    kept = []
    merged = 0

    def same_summit(a, b):
        d = haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
        if d <= 0.18 and abs(a["rawEle"] - b["rawEle"]) <= 18:
            return True
        if a["name"] and b["name"] and d <= 3.0 and abs(a["rawEle"] - b["rawEle"]) <= 150:
            return norm_name(a["name"]) == norm_name(b["name"])
        return False

    for c in candidates:
        key = cell_key(c["lat"], c["lon"], size=20)  # ~5.5 km cells
        match = None
        for nk in nearby_cells(c["lat"], c["lon"], size=20, radius=2):
            for k in grid.get(nk, []):
                if same_summit(c, k["rec"]):
                    match = k["rec"]
                    break
            if match:
                break
        if match:
            merged += 1
            # Fold useful tags from the duplicate into the kept record.
            if not match["range"] and c["range"]:
                match["range"] = c["range"]
            if not match["prominence"] and c["prominence"]:
                match["prominence"] = c["prominence"]
            if not match["wikidata"] and c["wikidata"]:
                match["wikidata"] = c["wikidata"]
            if not match["wikipedia"] and c["wikipedia"]:
                match["wikipedia"] = c["wikipedia"]
            if not match["region"] and c["region"]:
                match["region"] = c["region"]
            match["volcano"] = match["volcano"] or c["volcano"]
            continue
        rec = {"rec": c, "aliases": [c["name"]] if c["name"] else []}
        grid[key].append(rec)
        kept.append(rec)
    print(f"OSM duplicates merged: {merged}; unique OSM summits: {len(kept)}")

    # ---- Enrich with Open Peaks ranges -------------------------------------
    op_grid = defaultdict(list)
    for op in op_all:
        op_grid[cell_key(op["lat"], op["lon"], size=10)].append(op)

    enriched_ranges = 0
    enriched_regions = 0
    for item in kept:
        c = item["rec"]
        best = None
        best_score = 1e9
        for nk in nearby_cells(c["lat"], c["lon"], size=10, radius=1):
            for op in op_grid.get(nk, []):
                d = haversine_km(c["lat"], c["lon"], op["lat"], op["lon"])
                if d > 15:
                    continue
                de = abs(op["meters"] - c["rawEle"])
                name_match = bool(c["name"]) and norm_name(c["name"]) == norm_name(op["name"])
                if not ((d <= 6 and de <= 40) or (name_match and d <= 15 and de <= 250)):
                    continue
                score = d + de / 10
                if score < best_score:
                    best_score = score
                    best = op
        if not best:
            continue
        if not c["range"] and best["range"]:
            c["range"] = best["range"]
            enriched_ranges += 1
        if not c["region"] and best["region"]:
            c["region"] = best["region"]
            enriched_regions += 1
    print(f"Open Peaks enrichment: +{enriched_ranges} ranges, +{enriched_regions} regions")

    # ---- Add Open Peaks summits not present in OSM -------------------------
    osm_grid = defaultdict(list)
    for item in kept:
        c = item["rec"]
        osm_grid[cell_key(c["lat"], c["lon"], size=20)].append(c)  # ~5.5 km cells

    def near_osm(op, km=3.0):
        for nk in nearby_cells(op["lat"], op["lon"], size=20, radius=1):
            for c in osm_grid.get(nk, []):
                if haversine_km(op["lat"], op["lon"], c["lat"], c["lon"]) <= km:
                    return True
        return False

    added_op = []
    added_grid = defaultdict(list)
    op_added_keys = set()
    for op in sorted(op_all, key=lambda o: -o["meters"]):
        if near_osm(op):
            continue
        if op["opIndex"] in op_added_keys:
            continue
        # Deduplicate within Open Peaks itself.
        dup = False
        for nk in nearby_cells(op["lat"], op["lon"], size=20, radius=1):
            for other in added_grid.get(nk, []):
                d = haversine_km(op["lat"], op["lon"], other["lat"], other["lon"])
                if d > 3:
                    continue
                if (d <= 0.2 and abs(op["meters"] - other["_raw"]) <= 20) or (
                    norm_name(op["name"]) == norm_name(other["name"]) and d <= 3 and abs(op["meters"] - other["_raw"]) <= 150
                ):
                    dup = True
                    break
            if dup:
                break
        if dup:
            continue
        op_added_keys.add(op["opIndex"])
        record = {
            "id": f"op-{op['opIndex']}",
            "name": op["name"],
            "lat": op["lat"],
            "lon": op["lon"],
            "ele": round(op["meters"]),
            "country": op["country"],
            "countryCode": op["countryCode"],
            "region": op["region"],
            "range": op["range"],
            "prominence": None,
            "volcano": False,
            "source": "openpeaks",
            "osmId": None,
            "wikidata": None,
            "wikipedia": None,
            "_raw": op["meters"],
        }
        added_op.append(record)
        added_grid[cell_key(op["lat"], op["lon"], size=20)].append(record)
    print(f"Open Peaks summits added (not within 3 km of OSM): {len(added_op)}")

    # ---- Merge and finalise ------------------------------------------------
    peaks = []
    for item in kept:
        c = item["rec"]
        name = c["name"] or "Unnamed summit"
        peaks.append(
            {
                "id": f"osm-{c['osmId']}",
                "name": name,
                "lat": c["lat"],
                "lon": c["lon"],
                "ele": int(round(c["rawEle"])),
                "country": c["country"],
                "countryCode": c["countryCode"],
                "region": c["region"],
                "range": c["range"],
                "prominence": c["prominence"],
                "volcano": c["volcano"],
                "source": "osm",
                "osmId": c["osmId"],
                "wikidata": c["wikidata"],
                "wikipedia": c["wikipedia"],
            }
        )
    for op in added_op:
        op = dict(op)
        op.pop("_raw", None)
        peaks.append(op)

    # Summits verified against Wikipedia / Wikidata when OSM is missing them.
    for cur in CURATED:
        country = find_country(countries, cur["lon"], cur["lat"])
        if country is None:
            print("WARN curated summit outside North America:", cur["name"])
            continue
        peaks.append(
            {
                **cur,
                "country": country["admin"],
                "countryCode": country.get("code") or "",
                "region": find_region(admin1_by_country, country["admin"], cur["lon"], cur["lat"]),
                "source": "curated",
                "osmId": None,
            }
        )

    # Final filter after rounding and dedupe safety. Only Canadian summits are kept.
    peaks = [p for p in peaks if p["ele"] >= MIN_ELE and p["ele"] <= MAX_ELE and p["country"] == TARGET_COUNTRY]
    renamed_generic, renamed_unnamed = number_unnamed_peaks(peaks)
    peaks.sort(key=lambda p: (-p["ele"], p["name"].lower(), p["lat"], p["lon"]))
    ids = Counter(p["id"] for p in peaks)
    assert all(v == 1 for v in ids.values()), "duplicate ids"

    write_atlas(peaks)

    # ---- Report ------------------------------------------------------------
    by_country = Counter(p["country"] for p in peaks)
    by_band = Counter(("1000" if p["ele"] < 2000 else "2000" if p["ele"] < 3000 else "3000" if p["ele"] < 4000 else "4000" if p["ele"] < 5000 else "5000+") for p in peaks)
    numbered = sum(1 for p in peaks if re.fullmatch(r"Unnamed peak \d+", p["name"]))
    volcanoes = sum(1 for p in peaks if p["volcano"])
    ranges = sum(1 for p in peaks if p["range"])
    print(f"\nTOTAL peaks: {len(peaks)} | bytes={os.path.getsize(OUT_PATH):,}")
    print("countries:", dict(by_country.most_common()))
    print("bands:", dict(by_band), "| numbered unnamed peaks:", numbered, f"({renamed_generic} range labels + {renamed_unnamed} unnamed)", "| volcanoes:", volcanoes, "| with range:", ranges)
    print("\nTop 20:")
    for i, p in enumerate(peaks[:20], 1):
        print(f" {i:2d}. {p['name']} — {p['ele']} m — {p['region']}, {p['country']} [{p['source']}] range={p['range']}")

    # Spot checks for notable summits.
    must = ["Denali", "Logan", "Orizaba", "Saint Elias", "Foraker", "Popocatépetl", "Iztaccíhuatl", "Pico Duarte", "Gunnbjørn", "Rushmore", "Elbert", "Rainier", "Whitney", "Shasta", "Mauna Kea", "Citlaltépetl", "Tajumulco", "Chirripó", "Barú", "Blue Mountain", "Mount Washington", "Mansfield", "Katahdin", "Mount Marcy", "Mount Mitchell", "Spruce Knob", "Clingmans Dome", "Mount Rogers", "Celo Knob", "Mount Craig", "Kuwohi", "Mount Craig", "Torngat", "Mont Jacques-Cartier", "Gros Morne"]
    print("\nSpot checks:")
    for m in must:
        hits = [p for p in peaks if m.lower() in p["name"].lower()][:2]
        if hits:
            print("  ", m, "→", "; ".join(f"{h['name']} {h['ele']}m ({h['region']}, {h['country']})" for h in hits))
        else:
            print("  ", m, "→ NOT FOUND")


if __name__ == "__main__":
    main()
