"""Read the Geofabrik extract for Israel and Palestine and write the raw OSM detail
the outline base map is built from. The raw files go OUTSIDE the repo
(C:/dev/data/osm/); only the compact result of build-osm-detail.mjs is committed.

Data: OpenStreetMap, ODbL 1.0, credit "OpenStreetMap contributors" (docs/sources.md).
Source file: https://download.geofabrik.de/asia/israel-and-palestine/israel-and-palestine-261128.osm.pbf

Needs: pip install osmium
Run:   python tools/basemap/extract-osm-detail.py [israel-and-palestine.osm.pbf] [outDir]

Writes places.json (city, town and village nodes) and roads.json (motorway, trunk,
primary and secondary ways, full resolution). Anything tagged military is skipped here and
again in the build.
"""
import json
import sys

import osmium

PBF = sys.argv[1] if len(sys.argv) > 1 else "C:/dev/data/osm/israel-and-palestine-261128.osm.pbf"
OUT = sys.argv[2] if len(sys.argv) > 2 else "C:/dev/data/osm"

# The coverage region (src/config/region.js) plus 0.4 degrees.
SOUTH, NORTH, WEST, EAST = 29.3 - 0.4, 33.5 + 0.4, 33.0 - 0.4, 36.8 + 0.4
PLACES = {"city", "town", "village"}
ROADS = {"motorway", "trunk", "primary", "secondary"}


def inside(lon, lat):
    return WEST <= lon <= EAST and SOUTH <= lat <= NORTH


def military(tags):
    return "military" in tags or tags.get("landuse") == "military"


class Handler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.places = []
        self.roads = []

    def node(self, n):
        place = n.tags.get("place")
        if place not in PLACES or "name" not in n.tags or military(n.tags):
            return
        if not n.location.valid() or not inside(n.location.lon, n.location.lat):
            return
        self.places.append(
            {
                "place": place,
                "name": n.tags.get("name"),
                "name_en": n.tags.get("name:en"),
                "name_he": n.tags.get("name:he"),
                "int_name": n.tags.get("int_name"),
                "population": n.tags.get("population"),
                "lat": round(n.location.lat, 5),
                "lon": round(n.location.lon, 5),
            }
        )

    def way(self, w):
        highway = w.tags.get("highway")
        if highway not in ROADS or military(w.tags):
            return
        points = []
        for node in w.nodes:
            if node.location.valid():
                points.append([round(node.location.lon, 5), round(node.location.lat, 5)])
        if len(points) >= 2 and any(inside(lon, lat) for lon, lat in points):
            self.roads.append({"highway": highway, "ref": w.tags.get("ref"), "points": points})


handler = Handler()
handler.apply_file(PBF, locations=True, idx="flex_mem")
with open(f"{OUT}/places.json", "w", encoding="utf-8") as f:
    json.dump(handler.places, f, ensure_ascii=False)
with open(f"{OUT}/roads.json", "w", encoding="utf-8") as f:
    json.dump(handler.roads, f)
counts = {}
for p in handler.places:
    counts[p["place"]] = counts.get(p["place"], 0) + 1
print("places", counts)
road_counts = {}
for r in handler.roads:
    road_counts[r["highway"]] = road_counts.get(r["highway"], 0) + 1
print("roads", road_counts, "points", sum(len(r["points"]) for r in handler.roads))
