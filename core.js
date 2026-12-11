// Wayfinder core: graph model, route search, city statistics. No DOM, so Node can test it.
export const MODES = {
  // km/h per road class: 0 highway, 1 primary, 2 secondary, 3 tertiary, 4 local, 5 footpath
  walk: { label: 'Walk', speed: [0, 4.8, 4.8, 4.8, 4.8, 4.8], oneway: false },
  bike: { label: 'Cycle', speed: [0, 15, 15, 15, 15, 8], oneway: true },
  drive: { label: 'Drive', speed: [60, 40, 35, 30, 20, 0], oneway: true },
};

export const ALGOS = [
  { id: 'bfs', name: 'Flood fill', sci: 'Breadth-first search', color: '#a78bfa',
    kid: 'Spreads out like spilled water, one street piece at a time. It never thinks about distance.' },
  { id: 'dijkstra', name: 'Careful explorer', sci: 'Dijkstra (1959)', color: '#38bdf8',
    kid: 'Always checks the closest unvisited corner next. Slow, but always finds the quickest way on this map.' },
  { id: 'astar', name: 'Smart explorer', sci: 'A* (1968)', color: '#34d399',
    kid: 'Like the careful one, but also leans toward the goal. Faster, and still always finds the quickest way.' },
  { id: 'greedy', name: 'Eager rabbit', sci: 'Greedy best-first', color: '#fbbf24',
    kid: 'Runs straight at the goal. Very fast, but often takes a silly way round.' },
];

export function buildGraph(raw) {
  const n = raw.nodes.length / 2, m = raw.edges.length / 4;
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = raw.nodes[2 * i]; y[i] = raw.nodes[2 * i + 1]; }
  const ea = new Int32Array(m), eb = new Int32Array(m), cls = new Uint8Array(m),
    one = new Uint8Array(m), len = new Float64Array(m);
  const adj = Array.from({ length: n }, () => []);
  for (let e = 0; e < m; e++) {
    const a = raw.edges[4 * e], b = raw.edges[4 * e + 1];
    ea[e] = a; eb[e] = b; cls[e] = raw.edges[4 * e + 2]; one[e] = raw.edges[4 * e + 3];
    len[e] = Math.hypot(x[a] - x[b], y[a] - y[b]);
    adj[a].push(e); adj[b].push(e);
  }
  return { ...raw, n, m, x, y, ea, eb, cls, one, len, adj };
}

// Travel time in seconds along edge e starting at node u; Infinity if not allowed.
export function edgeCost(g, e, u, mode, blocked) {
  const M = MODES[mode], v = M.speed[g.cls[e]];
  if (!v || (blocked && blocked.has(e))) return Infinity;
  if (M.oneway && g.one[e] && g.ea[e] !== u) return Infinity;
  return g.len[e] / (v / 3.6);
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const { k, v } = this; let i = k.length;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const { k, v } = this, top = v[0], key = k.pop(), val = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return top;
  }
}

// One search routine; the algorithms differ only in how the frontier is prioritised.
// target = -1 explores everything within `limit` seconds.
export function search(g, source, target, algo = 'dijkstra', mode = 'walk', blocked = null, limit = Infinity) {
  const cost = new Float64Array(g.n).fill(Infinity), via = new Int32Array(g.n).fill(-1),
    done = new Uint8Array(g.n), order = [];
  const top = Math.max(...MODES[mode].speed) / 3.6;
  const h = u => target < 0 ? 0 : Math.hypot(g.x[u] - g.x[target], g.y[u] - g.y[target]) / top;
  const heap = new Heap(); let tick = 0, explored = 0, found = false;
  cost[source] = 0; heap.push(0, source);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1; explored++;
    if (via[u] >= 0) order.push(via[u]);
    if (u === target) { found = true; break; }
    for (const e of g.adj[u]) {
      const w = edgeCost(g, e, u, mode, blocked);
      if (w === Infinity) continue;
      const v = g.ea[e] === u ? g.eb[e] : g.ea[e];
      const c = cost[u] + w;
      if (done[v] || c > limit) continue;
      const first = cost[v] === Infinity;
      if ((algo === 'bfs' || algo === 'greedy') ? first : c < cost[v]) {
        cost[v] = c; via[v] = e;
        heap.push(algo === 'bfs' ? ++tick : algo === 'greedy' ? h(v) : algo === 'astar' ? c + h(v) : c, v);
      }
    }
  }
  const path = []; let length = 0;
  if (found) for (let u = target; u !== source;) {
    const e = via[u]; path.push(e); length += g.len[e];
    u = g.ea[e] === u ? g.eb[e] : g.ea[e];
  }
  path.reverse();
  return { found, explored, order, path, length, time: found ? cost[target] : Infinity, cost, via };
}

export function seeded(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function usableNodes(g, mode) {
  const out = [];
  for (let u = 0; u < g.n; u++) if (g.adj[u].some(e => MODES[mode].speed[g.cls[e]])) out.push(u);
  return out;
}

// Random trips that are actually possible and at least minDist metres apart.
export function randomTrips(g, mode, count, seed = 1, minDist = 600) {
  const r = seeded(seed), nodes = usableNodes(g, mode), trips = [];
  for (let tries = 0; trips.length < count && tries < count * 8; tries++) {
    const s = nodes[(r() * nodes.length) | 0], t = nodes[(r() * nodes.length) | 0];
    if (Math.hypot(g.x[s] - g.x[t], g.y[s] - g.y[t]) < minDist) continue;
    const res = search(g, s, t, 'astar', mode);
    if (res.found) trips.push({ s, t, res });
  }
  return trips;
}

// Street orientation statistics after G. Boeing, "Urban spatial order" (2019).
export function fingerprint(g) {
  const bins = new Array(36).fill(0), mix = [0, 0, 0, 0, 0, 0]; let total = 0;
  for (let e = 0; e < g.m; e++) {
    const dx = g.x[g.eb[e]] - g.x[g.ea[e]], dy = g.y[g.eb[e]] - g.y[g.ea[e]];
    const deg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
    for (const d of [deg, (deg + 180) % 360]) bins[Math.floor(((d + 5) % 360) / 10)] += g.len[e];
    mix[g.cls[e]] += g.len[e]; total += g.len[e];
  }
  const sum = bins.reduce((a, b) => a + b, 0);
  const H = -bins.reduce((a, b) => b ? a + (b / sum) * Math.log(b / sum) : a, 0);
  const Hmax = Math.log(36), Hgrid = Math.log(4);
  const order = Math.max(0, Math.min(1, 1 - ((H - Hgrid) / (Hmax - Hgrid)) ** 2));
  let dead = 0, three = 0, four = 0;
  for (const a of g.adj) { if (a.length === 1) dead++; else if (a.length === 3) three++; else if (a.length > 3) four++; }
  const j = dead + three + four || 1;
  return { bins, entropy: H, order, totalKm: total / 1000, mixKm: mix.map(v => v / 1000),
    dead: dead / j, three: three / j, four: four / j, junctions: three + four };
}

// How many sampled trips use each street: a sampled estimate of edge betweenness.
export function traffic(g, mode, trips, blocked = null) {
  const load = new Float64Array(g.m); let time = 0, ok = 0; const times = [];
  for (const { s, t } of trips) {
    const r = search(g, s, t, 'astar', mode, blocked);
    times.push(r.time);
    if (!r.found) continue;
    ok++; time += r.time;
    for (const e of r.path) load[e]++;
  }
  return { load, meanTime: ok ? time / ok : 0, ok, times };
}
