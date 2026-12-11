#!/usr/bin/env python3
"""Real building footprints and heights from OpenStreetMap for the 3D view.
Data (c) OpenStreetMap contributors, ODbL 1.0."""
import json, math, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from fetch_cities import CITIES, OUT, SERVERS

def one(c):
    cid, lat, lon = c[0], c[3], c[4]
    f = OUT / f"{cid}.buildings.json"
    if f.exists():
        return
    q = f'[out:json][timeout:50];way["building"](around:850,{lat},{lon});out tags geom;'
    body = urllib.parse.urlencode({"data": q}).encode()
    for i in range(5):
        try:
            req = urllib.request.Request(SERVERS[i % 3], body, {"User-Agent": "wayfinder-edu/1.0"})
            with urllib.request.urlopen(req, timeout=55) as r:
                els = json.load(r)["elements"]
            if els:
                break
        except Exception as e:
            print(cid, "retry", e, flush=True)
            time.sleep(5 + 3 * i)
    else:
        return print(cid, "FAILED")
    kx, ky = 111320 * math.cos(math.radians(lat)), 110540
    out = []
    for w in els:
        g, t = w.get("geometry", []), w.get("tags", {})
        if len(g) < 4:
            continue
        num = lambda k: float(m.group()) if (m := re.match(r"[\d.]+", t.get(k, ""))) else 0
        h = num("height") or num("building:levels") * 3.2 or 9 + w["id"] % 7  # unknown height: assume 2-5 floors
        pts = []
        for p in g[:-1]:
            pts += [round((p["lon"] - lon) * kx), round((p["lat"] - lat) * ky)]
        out.append([round(min(h, 450))] + pts)
    out.sort(key=lambda b: -len(b))
    f.write_text(json.dumps(out[:3500], separators=(",", ":")))
    print(cid, len(out), "buildings", flush=True)

if __name__ == "__main__":
    with ThreadPoolExecutor(2) as ex:
        list(ex.map(one, CITIES))
    print("done")
