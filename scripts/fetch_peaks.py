#!/usr/bin/env python3
"""Download OpenStreetMap summit nodes (natural=peak|volcano with ele) for North America.

Uses the regional Overpass servers at ovp.dresel.systems (Geofabrik extracts).
Results are cached per tile in /tmp/peak-atlas/raw and merged into one JSON file.
"""
import concurrent.futures
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

OUT_DIR = "/tmp/peak-atlas/raw"
os.makedirs(OUT_DIR, exist_ok=True)
UA = "SummitAtlas/1.0 (one-off open data build; https://openstreetmap.org)"

TILES = []  # (region, south, west, north, east, label)


def add(region, s, w, n, e, label=""):
    TILES.append((region, s, w, n, e, label))


# Mexico + Guatemala border strip
for s, n in [(14, 18), (18, 22), (22, 26), (26, 30), (30, 33)]:
    for w, e in [(-117, -111), (-111, -105), (-105, -99), (-99, -93), (-93, -87)]:
        add("na", s, w, n, e, "mexico")

# Western United States
for s, n in [(31, 35), (35, 39), (39, 43), (43, 46.5), (46.5, 49)]:
    for w, e in [(-125, -120), (-120, -115), (-115, -110), (-110, -105), (-105, -102)]:
        add("na", s, w, n, e, "us-west")

# Alaska
for s, n in [(54, 58), (58, 62), (62, 66), (66, 70)]:
    for w, e in [(-170, -164), (-164, -158), (-158, -152), (-152, -146), (-146, -140), (-140, -134), (-134, -128)]:
        add("na", s, w, n, e, "alaska")

# Hawaii
add("na", 18.5, -160.5, 22.5, -154.5, "hawaii")

# Western Canada
for s, n in [(48, 51), (51, 54), (54, 57), (57, 60), (60, 64), (64, 68)]:
    for w, e in [(-142, -134), (-134, -126), (-126, -118), (-118, -110)]:
        add("na", s, w, n, e, "canada-west")
for s, n in [(68, 72), (72, 76), (76, 80), (80, 84)]:
    add("na", s, -142, n, -118, "canada-north")
# Arctic islands (Baffin, Devon, Axel Heiberg, Ellesmere, Greenland north)
for s, n in [(68, 72), (72, 76), (76, 80), (80, 84)]:
    for w, e in [(-102, -88), (-88, -74), (-74, -60)]:
        add("na", s, w, n, e, "arctic")
# Greenland
for s, n in [(60, 65), (65, 70), (70, 75), (75, 80), (80, 84)]:
    for w, e in [(-58, -45), (-45, -32), (-32, -19)]:
        add("na", s, w, n, e, "greenland")
for s, n in [(70, 75), (75, 80), (80, 84)]:
    add("na", s, -74, n, -58, "greenland-west")

# Central America + Caribbean (separate regional server)
for s, n, spans in [
    (8, 11, [(-88, -83), (-83, -78)]),
    (11, 14, [(-88, -83), (-83, -78)]),
    (14, 18, [(-93, -88), (-88, -83), (-83, -78)]),
    (18, 22, [(-77, -71)]),
]:
    for w, e in spans:
        add("ca", s, w, n, e, "central-america")


# Eastern United States (Appalachians, Northeast, Ozarks, Southeast)
for s, n in [(24, 28), (28, 32), (32, 36), (36, 40), (40, 44), (44, 49)]:
    for w, e in [(-103, -97), (-97, -91), (-91, -85), (-85, -79), (-79, -73), (-73, -66)]:
        add("na", s, w, n, e, "us-east")

# Central and eastern Canada (Saskatchewan to Newfoundland and Labrador)
for s, n in [(44, 48), (48, 52), (52, 56), (56, 60), (60, 64), (64, 68)]:
    for w, e in [(-110, -102), (-102, -94), (-94, -86), (-86, -78), (-78, -70), (-70, -62), (-62, -54)]:
        add("na", s, w, n, e, "canada-east")
for s, n in [(68, 72), (72, 76), (76, 80), (80, 84)]:
    add("na", s, -118, n, -102, "arctic")

# South Alaska, the Alaska Peninsula and the Aleutian Islands
for w, e in [(-180, -170), (-170, -158)]:
    add("na", 51, w, 54, e, "alaska-south")
add("na", 51, 172, 54, 180, "alaska-west")

# Guadalupe Island (Mexico, Pacific)
add("na", 28.5, -119.5, 30.5, -117.5, "mexico-pacific")

# Caribbean islands
for s, n in [(17, 20), (20, 23)]:
    for w, e in [(-85, -79), (-79, -73), (-73, -67), (-67, -61)]:
        add("ca", s, w, n, e, "caribbean")
for s, n in [(11, 14), (14, 17)]:
    add("ca", s, -63, n, -59, "lesser-antilles")


def fetch(tile):
    region, s, w, n, e, label = tile
    name = f"{region}_{label}_{s}_{w}_{n}_{e}.json"
    path = os.path.join(OUT_DIR, name)
    if os.path.exists(path) and os.path.getsize(path) > 100:
        try:
            with open(path) as f:
                data = json.load(f)
            if "elements" in data:
                return name, len(data["elements"]), True, ""
        except Exception:
            pass
    query = (
        '[out:json][timeout:120];'
        f'node["natural"~"^(peak|volcano)$"]["ele"]({s},{w},{n},{e});'
        "out body;"
    )
    url = f"https://ovp.dresel.systems/api-{region}/interpreter?" + urllib.parse.urlencode({"data": query})
    last_err = ""
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=150) as resp:
                raw = resp.read()
            data = json.loads(raw)
            if "elements" not in data:
                raise ValueError("no elements key: " + raw[:120].decode("utf-8", "replace"))
            with open(path, "wb") as f:
                f.write(raw)
            return name, len(data["elements"]), False, ""
        except urllib.error.HTTPError as ex:
            last_err = f"HTTP {ex.code}"
            time.sleep(4 * (attempt + 1))
        except Exception as ex:  # noqa: BLE001
            last_err = str(ex)
            time.sleep(3 * (attempt + 1))
    return name, 0, False, last_err


def main():
    print(f"{len(TILES)} tiles to fetch", flush=True)
    workers = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    total = 0
    errors = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(fetch, t): t for t in TILES}
        done = 0
        for fut in concurrent.futures.as_completed(futures):
            name, count, cached, err = fut.result()
            done += 1
            total += count
            if err:
                errors.append((name, err))
                print(f"[{done}/{len(TILES)}] ERROR {name}: {err}", flush=True)
            elif not cached and count:
                print(f"[{done}/{len(TILES)}] {name}: {count}", flush=True)
    print(f"DONE raw={total} errors={len(errors)}", flush=True)
    if errors:
        for name, err in errors:
            print("FAILED", name, err, flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
