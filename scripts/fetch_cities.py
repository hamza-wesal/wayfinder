#!/usr/bin/env python3
"""Download real street networks from OpenStreetMap (Overpass API) and pack them
into compact JSON graphs for the web app. Standard library only.
Data (c) OpenStreetMap contributors, ODbL 1.0."""
import json, math, sys, time, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "data"
RADIUS = 1400  # metres
CITIES = [  # id, name, country, lat, lon, blurb
    ("newyork", "New York", "USA", 40.7549, -73.9840, "The textbook grid: Midtown Manhattan."),
    ("delhi", "New Delhi", "India", 28.6315, 77.2167, "Rings and spokes around Connaught Place."),
    ("paris", "Paris", "France", 48.8738, 2.2950, "Twelve avenues meet at the Arc de Triomphe."),
    ("barcelona", "Barcelona", "Spain", 41.3917, 2.1649, "Cerda's Eixample, with its cut-corner blocks."),
    ("tokyo", "Tokyo", "Japan", 35.6595, 139.7005, "Dense, winding streets around Shibuya."),
    ("london", "London", "UK", 51.5136, -0.0984, "A medieval street plan still in daily use."),
    ("jaipur", "Jaipur", "India", 26.9239, 75.8267, "A planned grid from 1727."),
    ("venice", "Venice", "Italy", 45.4375, 12.3358, "A walking city cut by canals."),
]
CLASSES = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 3,
           "residential": 4, "unclassified": 4, "living_street": 4,
           "pedestrian": 5, "footway": 5, "steps": 5, "path": 5}
SERVERS = ["https://overpass-api.de/api/interpreter",
           "https://overpass.private.coffee/api/interpreter",
           "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]

def query(lat, lon, walk):
    kinds = [k for k in CLASSES if walk or k not in ("footway", "steps", "path")]
    pat = "|".join(kinds + [k + "_link" for k in ("motorway", "trunk", "primary", "secondary", "tertiary")])
    q = f'[out:json][timeout:60];way["highway"~"^({pat})$"]["area"!="yes"](around:{RADIUS},{lat},{lon});out body;>;out skel qt;'
    body = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(6):
        url = SERVERS[attempt % len(SERVERS)]
        try:
            req = urllib.request.Request(url, body, {"User-Agent": "wayfinder-edu/1.0"})
            with urllib.request.urlopen(req, timeout=75) as r:
                data = json.load(r)
            if data.get("elements"):
                return data["elements"]
        except Exception as e:
            print(f"  retry ({url.split('/')[2]}): {e}", flush=True)
            time.sleep(4)
    raise RuntimeError("all servers failed")

def build(elements, lat0, lon0):
    pos = {e["id"]: (e["lon"], e["lat"]) for e in elements if e["type"] == "node"}
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110540
    edges, adj = [], {}
    for w in (e for e in elements if e["type"] == "way"):
        t = w.get("tags", {})
        cls = CLASSES.get(t.get("highway", "").replace("_link", ""), 4)
        one = t.get("oneway")
        d = 1 if one in ("yes", "1", "true") or t.get("junction") == "roundabout" else (-1 if one == "-1" else 0)
        for a, b in zip(w["nodes"], w["nodes"][1:]):
            if a in pos and b in pos and a != b:
                if d == -1:
                    edges.append((b, a, cls, 1))
                else:
                    edges.append((a, b, cls, d))
                adj.setdefault(a, []).append(b)
                adj.setdefault(b, []).append(a)
    seen, best = set(), []
    for s in adj:  # keep the largest connected component
        if s in seen:
            continue
        comp, stack = [], [s]
        seen.add(s)
        while stack:
            u = stack.pop()
            comp.append(u)
            for v in adj[u]:
                if v not in seen:
                    seen.add(v)
                    stack.append(v)
        if len(comp) > len(best):
            best = comp
    idx = {n: i for i, n in enumerate(best)}
    nodes = []
    for n in best:
        lon, lat = pos[n]
        nodes += [round((lon - lon0) * kx), round((lat - lat0) * ky)]
    flat = []
    for a, b, c, d in edges:
        if a in idx and b in idx:
            flat += [idx[a], idx[b], c, d]
    return nodes, flat

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:]
    for cid, name, country, lat, lon, blurb in CITIES:
        f = OUT / f"{cid}.json"
        if (only and cid not in only) or (not only and f.exists()):
            continue
        print(name, "...", flush=True)
        try:
            nodes, edges = build(query(lat, lon, cid == "venice"), lat, lon)
        except Exception as e:
            print("  FAILED", e)
            continue
        f.write_text(json.dumps({"id": cid, "name": name, "country": country, "lat": lat, "lon": lon,
                                 "radius": RADIUS, "blurb": blurb, "fetched": str(date.today()),
                                 "nodes": nodes, "edges": edges}, separators=(",", ":")))
        print(f"  {len(nodes)//2} nodes, {len(edges)//4} segments, {f.stat().st_size//1024} KB", flush=True)
        time.sleep(2)
    have = [c[0] for c in CITIES if (OUT / f"{c[0]}.json").exists()]
    (OUT / "index.json").write_text(json.dumps([{"id": c[0], "name": c[1]} for c in CITIES if c[0] in have]))
    print("have:", have)

if __name__ == "__main__":
    main()
