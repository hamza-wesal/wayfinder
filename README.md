<div align="center">

# 🏙️ Wayfinder: Watch a City Think

**A live 3D city where you can *see* a computer find its way.**
Real streets and buildings. Hundreds of moving cars. No install.

## [▶ Open the live site](https://hamza-wesal.github.io/wayfinder/)

[![Live site](https://img.shields.io/badge/live-hamza--wesal.github.io-fbbf24?style=for-the-badge)](https://hamza-wesal.github.io/wayfinder/)
![Cities](https://img.shields.io/badge/cities-8-38bdf8?style=for-the-badge)
![Tests](https://img.shields.io/badge/tests-11%20passing-34d399?style=for-the-badge)
![Licence](https://img.shields.io/badge/code-MIT-a78bfa?style=for-the-badge)

[![Wayfinder demo: a 3D city with moving traffic](docs/demo.gif)](https://hamza-wesal.github.io/wayfinder/demo.mp4)

</div>

## ✨ Three seconds to understand it

Follow the **yellow car**:

| 1 · Think 🔵 | 2 · Find 🟡 | 3 · Drive 🚕 |
|:-:|:-:|:-:|
| A wave spreads street by street as the computer searches | The fastest route lights up | The car drives it through live traffic |

**Click any street** to send it there. **Ride along** with it. **Cause a jam** and watch traffic find another way.

## 🧪 The Lab: four ways to experiment

### 🏁 Algorithm race
Four search algorithms, one trip, side by side. Which does the least work? Which takes a worse route to save time?

![Four search algorithms racing in New Delhi](docs/race.png)

<table>
<tr>
<td width="50%"><h3>⏱️ Reach</h3>How far can you walk, cycle or drive in N minutes?<br><br><img src="docs/reach.png" alt="Travel time map of Paris"></td>
<td width="50%"><h3>🚧 Break the city</h3>Close a busy road. How many trips get slower, or become impossible?<br><br><img src="docs/break.png" alt="Road closure in London"></td>
</tr>
</table>

### 🧬 City fingerprints
Which way do a city's streets point? New York is a cross. Tokyo is a puffball.

![Street orientation charts for eight cities](docs/fingerprints.png)

## 🎓 Who it's for

| | |
|---|---|
| 🧒 **Kids and classrooms** | Explorer mode explains everything in plain language |
| 🔬 **Students and researchers** | Scientist mode: definitions, seeded benchmark, CSV export |
| 🏙️ **The curious** | See why your city is easy or hard to get around |

## 🌍 Cities

New York · New Delhi · Paris · Barcelona · Tokyo · London · Jaipur · Venice

## ⚙️ How it works

```mermaid
flowchart LR
  A[OpenStreetMap] -->|Python pipeline| B[Compact street graphs<br>and building shapes]
  B --> C[core.js<br>BFS · Dijkstra · A* · Greedy]
  C --> D[Live 3D city<br>three.js]
  C --> E[The Lab<br>Canvas charts]
  W[Open-Meteo<br>live weather] --> D
```

- No framework, no build step, no server, no API keys, no tracking.
- `npm test` checks on every city that A* matches Dijkstra's optimal route.

## 💻 Run it yourself

```sh
git clone https://github.com/hamza-wesal/wayfinder && cd wayfinder
./run.sh        # open http://localhost:8080
```

Refresh the map data: `rm web/data/*.json && python3 scripts/fetch_cities.py && python3 scripts/fetch_buildings.py`

## 📏 Honest limits

This is for learning and exploring, **not for navigation**. Traffic is simulated, not measured. Speeds are fixed
per road type, with no signals, turn restrictions or elevation. Some building heights are estimated, and Venice's
cars are imaginary. City statistics describe a 1.4 km circle, not the whole city.

## 🙏 Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0
- Live weather: [Open-Meteo](https://open-meteo.com/) (free for non-commercial use)
- 3D: [three.js](https://threejs.org), MIT
- Street orientation measure: G. Boeing, *Urban spatial order*, Applied Network Science 4, 67 (2019)
- Built with [Claude Code](https://claude.com/claude-code)

Code is [MIT licensed](LICENSE).
