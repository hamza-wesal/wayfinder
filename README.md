# Wayfinder: Watch a City Think

### ▶ [Open the live site](https://hamza-wesal.github.io/wayfinder/)

**See how machines find their way**, on the real streets of eight world cities.

![Live 3D city](docs/home.png)

## Live 3D city (home page)

Real streets and buildings in 3D with hundreds of simulated cars, each routed with A*. Watch the yellow car
**think** (the search spreads street by street), **find** its route and **drive** it. Click any street to send it
there, ride along, cause a jam and watch traffic reroute, or switch city. Local time and weather are live
(Open-Meteo, free for non-commercial use; check their terms before charging for the product). Traffic is
simulated, not measured.

![Four search algorithms racing through a city](docs/race.png)

## What you can do

| View | Question it answers |
|---|---|
| **Race** | Which search algorithm finds the route with the least work, and which one trades away route quality for speed? |
| **Reach** | How far can you walk, cycle or drive in N minutes? |
| **Break the city** | Which street can the city not live without? Close it and measure the damage. |
| **City fingerprints** | Which city is a grid and which is spaghetti? |

Two reading levels: **Explorer** (plain language, for children and classrooms) and **Scientist**
(algorithm names, definitions, a seeded benchmark of up to 100 trips with CSV export).

| Reach | Break the city |
|---|---|
| ![Isochrones](docs/reach.png) | ![Road closure](docs/break.png) |

![City fingerprints](docs/fingerprints.png)

## Run it

```sh
./run.sh          # then open http://localhost:8080
```

No install, no build step, no API keys, no tracking. The only outside request is the weather lookup. Needs Python 3 only to serve the files.

## Put it online

`web/` is a complete static site: upload that folder to GitHub Pages, Netlify, Vercel or Cloudflare Pages.

## How it works

- `scripts/fetch_cities.py`: the data pipeline. Downloads OpenStreetMap streets through the Overpass API,
  keeps the largest connected network within 1.4 km, and packs it into a small JSON graph.
- `web/core.js`: binary-heap graph search (BFS, Dijkstra, A*, greedy best-first), sampled edge
  betweenness, and orientation statistics. No dependencies.
- `web/app.js`: canvas rendering and the four views.
- `npm test`: checks on a synthetic grid and on every city (A* must match Dijkstra's optimum).

Refresh the data with `rm web/data/*.json && python3 scripts/fetch_cities.py && python3 scripts/fetch_buildings.py`.
3D rendering uses [three.js](https://threejs.org) (MIT, vendored in `web/vendor/`).

## Honest limits

This teaches and explores; it is **not a navigation app**. Travel speeds are fixed per road type.
There is no live traffic, no signals, no turn restrictions and no elevation. One-way streets are
respected for driving and cycling. "Busiest street" means most used by 250 random shortest trips,
not measured traffic. City statistics describe the sampled circle only, not the whole city.

## Credits

- Street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the ODbL 1.0.
- Orientation order follows G. Boeing, *Urban spatial order: street network orientation, configuration,
  and entropy*, Applied Network Science 4, 67 (2019).
- Built with [Claude Code](https://claude.com/claude-code).

Code: MIT licence.
