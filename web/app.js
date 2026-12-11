import { MODES, ALGOS, buildGraph, search, randomTrips, usableNodes, fingerprint, traffic } from './core.js';

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const fmt = n => Math.round(n).toLocaleString('en-US');
const mins = s => s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`;
const WIDTH = [2.6, 2.2, 1.7, 1.4, .9, .6];
const MIX = [['Highway', '#f472b6'], ['Primary', '#fb923c'], ['Secondary', '#fbbf24'], ['Tertiary', '#a3e635'], ['Local', '#38bdf8'], ['Footpath', '#a78bfa']];

const cache = {};
async function loadCity(id) {
  cache[id] ??= fetch(`data/${id}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(buildGraph)
    .catch(e => { delete cache[id]; throw e; });
  return cache[id];
}

const S = { tab: 'race', level: 'kid', mode: 'walk', city: null, g: null, list: [], a: -1, b: -1, run: 0 };
let maps = [];
const view = { scale: 0, cx: 0, cy: 0 };   // shared by all map panels, so they pan and zoom together

class MapView {
  constructor(overlay, label) {
    this.canvas = el('canvas'); this.tag = el('div', { className: 'tag' });
    this.tag.innerHTML = label || '';
    this.tag.hidden = !label;
    this.box = el('div', { className: 'map' }, this.canvas, this.tag);
    this.overlay = overlay; this.base = el('canvas'); this.key = '';
    $('#stage').append(this.box); this.bind();
  }
  get k() { return Math.min(this.w, this.h) / (2 * S.g.radius) * view.scale; }
  px(i) { return this.w / 2 + (S.g.x[i] - view.cx) * this.k; }
  py(i) { return this.h / 2 - (S.g.y[i] - view.cy) * this.k; }
  line(ctx, e) { ctx.moveTo(this.px(S.g.ea[e]), this.py(S.g.ea[e])); ctx.lineTo(this.px(S.g.eb[e]), this.py(S.g.eb[e])); }
  stroke(ctx, edges, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath();
    for (const e of edges) this.line(ctx, e);
    ctx.stroke();
  }
  dot(ctx, i, color, letter) {
    if (i < 0) return;
    ctx.beginPath(); ctx.arc(this.px(i), this.py(i), 9, 0, 7); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#04130c'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, this.px(i), this.py(i) + .5);
  }
  draw() {
    if (!S.g) return;
    const d = devicePixelRatio || 1; this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    const key = [S.g.id, this.w, this.h, view.scale, view.cx, view.cy].join();
    if (key !== this.key) {   // streets are cached; only the overlay is repainted each frame
      this.key = key;
      for (const c of [this.canvas, this.base]) { c.width = this.w * d; c.height = this.h * d; }
      const b = this.base.getContext('2d'); b.setTransform(d, 0, 0, d, 0, 0);
      for (let c = 5; c >= 0; c--) {
        const list = []; for (let e = 0; e < S.g.m; e++) if (S.g.cls[e] === c) list.push(e);
        this.stroke(b, list, c < 3 ? '#41537a' : '#27344f', WIDTH[c] * Math.max(.7, Math.sqrt(view.scale)));
      }
    }
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0); ctx.setTransform(d, 0, 0, d, 0, 0);
    this.overlay(ctx, this);
  }
  bind() {
    let start = null, moved = false, gap = 0;
    const c = this.canvas, fingers = new Map();
    const zoom = f => { view.scale = Math.max(.6, Math.min(12, view.scale * f)); redraw(); };
    const lift = e => { fingers.delete(e.pointerId); gap = 0; };
    c.onpointercancel = e => { lift(e); start = null; };
    c.onpointerdown = e => {
      fingers.set(e.pointerId, e); c.setPointerCapture(e.pointerId);
      start = fingers.size === 1 ? { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy } : null; moved = false;
    };
    c.onpointermove = e => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
      if (fingers.size === 2) {
        const [p, q] = [...fingers.values()], d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY);
        if (gap) zoom(d / gap);
        gap = d; return;
      }
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 5) moved = true;
      if (moved) { view.cx = start.cx - dx / this.k; view.cy = start.cy + dy / this.k; redraw(); }
    };
    c.onpointerup = e => {
      lift(e);
      if (start && !moved) {
        const r = c.getBoundingClientRect();
        const x = view.cx + (e.clientX - r.left - this.w / 2) / this.k, y = view.cy - (e.clientY - r.top - this.h / 2) / this.k;
        TABS[S.tab].click?.(x, y);
      }
      start = null;
    };
    c.onwheel = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0012)); };
  }
}
let pending = false;
function redraw() { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; maps.forEach(m => m.draw()); }); } }

function nearestNode(x, y) {
  let best = -1, bd = Infinity;
  for (const i of usableNodes(S.g, S.mode)) { const d = (S.g.x[i] - x) ** 2 + (S.g.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
function card(title, ...kids) { const c = el('div', { className: 'card' }, el('h2', { textContent: title }), ...kids); $('#panel').append(c); return c; }
function bars(box, rows) {
  const max = Math.max(...rows.map(r => r.value), 1);
  box.replaceChildren(...rows.map(r => {
    const d = el('div', { className: 'hbar' });
    d.innerHTML = `<span><b>${r.name}</b>${r.text}</span><em style="width:${100 * r.value / max}%;background:${r.color}"></em>`;
    return d;
  }));
}
const say = (kid, sci) => S.level === 'kid' ? kid : sci;
const hint = html => el('p', { className: 'hint', innerHTML: html });

/* ---------- Race ---------- */
const race = {
  results: [], step: 0,
  build() {
    this.results = [];
    maps = ALGOS.map((al, i) => new MapView((ctx, m) => {
      const r = this.results[i];
      if (r) {
        const shown = Math.min(this.step, r.order.length);
        m.stroke(ctx, r.order.slice(0, shown), al.color + 'a0', 1.8);
        if (shown === r.order.length) { m.stroke(ctx, r.path, '#000a', 7); m.stroke(ctx, r.path, '#fff', 3.5); }
      }
      m.dot(ctx, S.a, '#34d399', 'A'); m.dot(ctx, S.b, '#fb7185', 'B');
    }, ' '));
    const go = el('button', { className: 'primary', textContent: '▶ Replay', onclick: () => this.start() });
    const dice = el('button', { textContent: '🎲 New trip', onclick: () => { this.seed++; this.pick(); } });
    card('Who finds the way best?',
      hint(say('Tap the map once for <b>start</b>, again for the <b>finish</b>. Coloured streets show everything each robot had to look at.',
        'Click to set origin, click again for destination. Coloured edges are the expanded search tree; white is the returned path. Edge cost is travel time.')),
      el('div', { className: 'row' }, go, dice));
    this.work = el('div'); card(say('Work done (less is better)', 'Nodes expanded'), this.work);
    this.quality = el('div'); card(say('Trip time (less is better)', 'Path cost and optimality gap'), this.quality);
    this.explain = el('div'); card(say('Meet the robots', 'Algorithms'), this.explain);
    this.explain.append(...ALGOS.map(a => { const p = el('p'); p.innerHTML = `<b style="color:${a.color}">${say(a.name, a.sci)}</b><br><span class="hint">${say(a.kid, { bfs: 'Expands by hop count. Optimal only if all edges cost the same.', dijkstra: 'Expands by cost-so-far g(n). Optimal for non-negative costs.', astar: 'Expands by g(n) + h(n), h = straight-line distance / top speed. Admissible, so optimal.', greedy: 'Expands by h(n) alone. No optimality guarantee.' }[a.id])}</span>`; return p; }));
    if (S.level === 'sci') this.bench();
    this.pick(S.a >= 0);
  },
  seed: 7,
  pick(keep) {
    if (!keep) {
      const t = randomTrips(S.g, S.mode, 1, this.seed, S.g.radius * 1.1)[0] || randomTrips(S.g, S.mode, 1, this.seed, 200)[0];
      if (!t) return;
      S.a = t.s; S.b = t.t;
    }
    this.start();
  },
  click(x, y) {
    const n = nearestNode(x, y);
    if (S.a >= 0 && S.b < 0) { S.b = n; this.start(); }
    else { S.a = n; S.b = -1; this.results = []; S.run++; maps.forEach(m => m.tag.innerHTML = '<b>Now tap the finish</b>'); redraw(); }
  },
  start() {
    if (S.a < 0 || S.b < 0) return;
    this.results = ALGOS.map(a => search(S.g, S.a, S.b, a.id, S.mode));
    const best = this.results[1].time, longest = Math.max(...this.results.map(r => r.order.length));
    const run = ++S.run, t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 5000;
    const frame = now => {
      if (run !== S.run) return;
      this.step = Math.ceil(longest * Math.min(1, (now - t0) / dur));
      ALGOS.forEach((a, i) => {
        const r = this.results[i], done = this.step >= r.order.length;
        maps[i].tag.innerHTML = `<b><i style="background:${a.color}"></i>${say(a.name, a.sci)}</b><div>${!done ? `searching… ${fmt(this.step)}` : r.found ? `${(r.length / 1000).toFixed(2)} km · ${mins(r.time)}` : 'no route found'}</div>`;
      });
      maps.forEach(m => m.draw());
      if (this.step < longest) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    bars(this.work, ALGOS.map((a, i) => ({ name: say(a.name, a.sci), value: this.results[i].explored, text: fmt(this.results[i].explored), color: a.color })));
    bars(this.quality, ALGOS.map((a, i) => {
      const r = this.results[i], gap = 100 * (r.time / best - 1);
      return { name: say(a.name, a.sci), value: r.found ? r.time : 0, color: a.color,
        text: !r.found ? 'no route' : `${mins(r.time)} ${gap < .05 ? '✓ best' : `+${gap.toFixed(0)}%`}` };
    }));
  },
  bench() {
    const out = el('div'), btn = el('button', { textContent: 'Run benchmark (up to 100 trips)' });
    card('Experiment', hint('100 seeded random origin-destination pairs on this network. Reproducible; export as CSV.'), btn, out);
    btn.onclick = () => {
      const rows = [], sum = ALGOS.map(() => ({ n: 0, gap: 0 }));
      const trips = randomTrips(S.g, S.mode, 100, 42);
      if (!trips.length) { out.textContent = 'No valid trips on this network.'; return; }
      trips.forEach((t, k) => {
        const rs = ALGOS.map(a => search(S.g, t.s, t.t, a.id, S.mode));
        rs.forEach((r, i) => { const gap = r.time / rs[1].time - 1; sum[i].n += r.explored; sum[i].gap += gap;
          rows.push([S.g.id, S.mode, k, ALGOS[i].id, r.explored, r.length.toFixed(1), r.time.toFixed(1), (100 * gap).toFixed(2)]); });
      });
      const table = el('table');
      table.innerHTML = '<tr><th>Algorithm</th><th>Mean expanded</th><th>Mean gap</th></tr>' +
        ALGOS.map((a, i) => `<tr><td>${a.sci}</td><td>${fmt(sum[i].n / trips.length)}</td><td>${(100 * sum[i].gap / trips.length).toFixed(1)}%</td></tr>`).join('');
      const csv = 'city,mode,trip,algorithm,expanded,length_m,time_s,gap_pct\n' + rows.map(r => r.join()).join('\n');
      const link = el('a', { textContent: '⬇ Download CSV', download: `wayfinder-${S.g.id}-${S.mode}.csv`, href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })) });
      out.replaceChildren(hint(`${trips.length} trips completed.`), table, link);
    };
  },
};

/* ---------- Reach ---------- */
const BANDS = [['#34d399', .25], ['#a3e635', .5], ['#fbbf24', .75], ['#fb7185', 1]];
const reach = {
  minutes: 10,
  build() {
    if (S.a < 0) S.a = nearestNode(0, 0);
    maps = [new MapView((ctx, m) => {
      this.groups?.forEach((g, i) => m.stroke(ctx, g, BANDS[i][0], 2.4));
      m.dot(ctx, S.a, '#fff', '★');
    })];
    const slider = el('input', { type: 'range', min: 2, max: 30, value: this.minutes, ariaLabel: 'Minutes' });
    this.title = el('div', { className: 'big' });
    slider.oninput = () => { this.minutes = +slider.value; this.update(); };
    card('How far can you get?', this.title, slider,
      hint(say('Tap anywhere to move your home ⭐. Green streets are close, pink streets are far.', 'Isochrone by Dijkstra from the selected node, four equal time bands. Compare travel modes with the switch above the map.')));
    this.stats = el('div'); card('Within reach', this.stats);
    this.curve = el('div'); card('Street length reached over time', this.curve);
    this.update();
  },
  click(x, y) { S.a = nearestNode(x, y); this.update(); },
  update() {
    const limit = this.minutes * 60, r = search(S.g, S.a, -1, 'dijkstra', S.mode, null, limit);
    this.groups = BANDS.map(() => []);
    const series = new Array(this.minutes).fill(0); let km = 0;
    for (const e of r.order) {
      const t = Math.max(r.cost[S.g.ea[e]], r.cost[S.g.eb[e]]);
      const f = Math.min(t, limit) / limit;
      this.groups[BANDS.findIndex(b => f <= b[1])].push(e);
      km += S.g.len[e] / 1000;
      series[Math.min(this.minutes - 1, Math.floor(t / 60))] += S.g.len[e] / 1000;
    }
    this.title.textContent = `${this.minutes} min ${MODES[S.mode].label.toLowerCase()}`;
    this.stats.className = 'stats';
    this.stats.innerHTML = `<div><span class="big">${km.toFixed(1)}</span><small>km of streets</small></div><div><span class="big">${fmt(r.explored)}</span><small>street points</small></div>`;
    let acc = 0; const cum = series.map(v => acc += v), max = acc || 1;
    const pts = cum.map((v, i) => `${30 + 260 * (i + 1) / cum.length},${100 - 90 * v / max}`).join(' ');
    this.curve.innerHTML = `<svg viewBox="0 0 300 118" width="100%" role="img" aria-label="Cumulative street length reached"><path d="M30 10V100H290" stroke="#2c3b5c" fill="none"/><polyline points="30,100 ${pts}" fill="none" stroke="#34d399" stroke-width="2.5"/><text x="2" y="14">${max.toFixed(0)} km</text><text x="30" y="114">0</text><text x="252" y="114">${this.minutes} min</text></svg>`;
    redraw();
  },
};

/* ---------- Break the city ---------- */
const brk = {
  build() {
    this.blocked = new Set(); this.signs = [];
    this.trips = randomTrips(S.g, S.mode, 250, 11, 500);
    this.before = traffic(S.g, S.mode, this.trips);
    this.now = this.before;
    maps = [new MapView((ctx, m) => {
      const max = Math.max(...this.now.load, 1), g = [[], [], [], []];
      this.now.load.forEach((v, e) => { const f = Math.sqrt(v / max); if (v) g[Math.min(3, Math.floor(f * 4))].push(e); });
      ['#1d4ed8', '#7c3aed', '#f97316', '#fde047'].forEach((c, i) => m.stroke(ctx, g[i], c, 1.2 + i * 1.3));
      m.stroke(ctx, this.blocked, '#ef4444', 6);
      ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [x, y] of this.signs) ctx.fillText('🚧', m.w / 2 + (x - view.cx) * m.k, m.h / 2 - (y - view.cy) * m.k);
    })];
    card('Close a road, see what happens',
      hint(say('The <b style="color:#fde047">bright yellow</b> streets are the busiest. Tap one to dig it up 🚧 and watch everyone find another way!',
        'Colour = sampled edge betweenness over 250 seeded trips (shortest-time routing, no congestion feedback). Click near an edge to close an 80 m radius around that point, then all trips are rerouted.')),
      el('div', { className: 'row' },
        el('button', { className: 'primary', textContent: '🚧 Close the busiest spot', onclick: () => this.busiest() }),
        el('button', { textContent: 'Repair all', onclick: () => { this.blocked.clear(); this.signs = []; this.update(); } })));
    this.out = el('div'); card('Damage report', this.out);
    this.show();
  },
  closeAt(x, y) {
    const g = S.g, before = this.blocked.size;
    for (let e = 0; e < g.m; e++) if (Math.hypot((g.x[g.ea[e]] + g.x[g.eb[e]]) / 2 - x, (g.y[g.ea[e]] + g.y[g.eb[e]]) / 2 - y) < 80 && this.now.load[e] > 0) this.blocked.add(e);
    if (this.blocked.size > before) this.signs.push([x, y]);
    this.update();
  },
  click(x, y) { this.closeAt(x, y); },
  busiest() {
    let best = 0; this.now.load.forEach((v, e) => { if (v > this.now.load[best]) best = e; });
    this.closeAt((S.g.x[S.g.ea[best]] + S.g.x[S.g.eb[best]]) / 2, (S.g.y[S.g.ea[best]] + S.g.y[S.g.eb[best]]) / 2);
  },
  update() { this.now = traffic(S.g, S.mode, this.trips, this.blocked); this.show(); redraw(); },
  show() {
    let slower = 0, cut = 0, extra = 0, both = 0, worst = 0;
    this.now.times.forEach((t, i) => {
      if (t === Infinity) { cut++; return; }
      const d = t - this.before.times[i]; both++; extra += d; worst = Math.max(worst, d);
      if (d > 1) slower++;
    });
    this.out.className = 'stats';
    this.out.innerHTML = [[slower, 'trips now slower'], [cut, 'trips cut off'], [mins(both ? extra / both : 0), 'average delay'], [mins(worst), 'worst delay'], [this.blocked.size, 'street pieces closed'], [this.trips.length, 'trips simulated']]
      .map(([v, l]) => `<div><span class="big">${v}</span><small>${l}</small></div>`).join('');
  },
};

/* ---------- Fingerprints ---------- */
function drawRose(c, bins) {
  const s = 380; c.width = c.height = s;
  const ctx = c.getContext('2d'), max = Math.max(...bins), R = s / 2 - 28;
  ctx.strokeStyle = '#22304e';
  for (const f of [.5, 1]) { ctx.beginPath(); ctx.arc(s / 2, s / 2, R * f, 0, 7); ctx.stroke(); }
  bins.forEach((v, i) => {
    const a = (i * 10 - 90) * Math.PI / 180, w = 4.6 * Math.PI / 180;
    ctx.beginPath(); ctx.moveTo(s / 2, s / 2); ctx.arc(s / 2, s / 2, R * Math.sqrt(v / max), a - w, a + w);
    ctx.fillStyle = `hsl(${i % 18 * 20},80%,62%)`; ctx.fill();
  });
  ctx.fillStyle = '#8a9ab8'; ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]].forEach(([t, x, y]) => ctx.fillText(t, s / 2 + x * (R + 16), s / 2 + y * (R + 16)));
}
const dna = {
  async build() {
    const run = ++S.run;
    const grid = el('div', { className: 'roses' }); $('#stage').append(grid);
    card('Every city has a fingerprint',
      hint(say('Each flower shows which way the streets point. A neat <b>+</b> shape means a grid city. A round puff means streets go every which way!',
        'Length-weighted street bearing distribution, 36 bins (radius ∝ √length). Orientation order φ follows Boeing (2019): 1 = perfect four-way grid, 0 = uniform. Values describe only the sampled 1.4 km radius.')));
    const rank = el('div'); card(say('Which city is the neatest?', 'Orientation order φ'), rank);
    const mix = el('div'); card(`Road types in ${S.g.name}`, mix);
    const all = [];
    for (const c of S.list) {
      const g = await loadCity(c.id); if (run !== S.run) return;
      const f = fingerprint(g); all.push({ g, f });
      const canvas = el('canvas');
      grid.append(el('div', { className: 'card rose' + (c.id === S.city ? ' on' : ''), onclick: () => setCity(c.id) }, canvas, el('b', { textContent: g.name }), hint(`order ${f.order.toFixed(2)}`)));
      drawRose(canvas, f.bins);
    }
    const sorted = [...all].sort((a, b) => b.f.order - a.f.order);
    bars(rank, sorted.map(({ g, f }) => ({ name: g.name, value: f.order, text: f.order.toFixed(3), color: g.id === S.city ? '#34d399' : '#38bdf8' })));
    const cur = all.find(a => a.g.id === S.city).f;
    bars(mix, MIX.map(([name, color], i) => ({ name, color, value: cur.mixKm[i], text: `${cur.mixKm[i].toFixed(1)} km` })));
    const cols = [['City', a => a.g.name], ['Street km', a => +a.f.totalKm.toFixed(1)], ['Junctions', a => a.f.junctions], ['Dead ends %', a => +(100 * a.f.dead).toFixed(1)], ['3-way %', a => +(100 * a.f.three).toFixed(1)], ['4+ way %', a => +(100 * a.f.four).toFixed(1)], ['Entropy (nats)', a => +a.f.entropy.toFixed(3)], ['Order φ', a => +a.f.order.toFixed(3)]];
    const table = el('table'); let sortBy = 7;
    const render = () => {
      const rows = [...all].sort((a, b) => sortBy ? cols[sortBy][1](b) - cols[sortBy][1](a) : a.g.name.localeCompare(b.g.name));
      table.replaceChildren(el('tr', {}, ...cols.map((c, i) => el('th', { textContent: c[0], onclick: () => { sortBy = i; render(); } }))),
        ...rows.map(a => el('tr', {}, ...cols.map(c => el('td', { textContent: c[1](a) })))));
    };
    render(); grid.append(el('div', { className: 'card wide' }, el('h2', { textContent: 'The numbers (click a column to sort)' }), table));
  },
};

/* ---------- shell ---------- */
const TABS = { race, reach, break: brk, dna };
const STORY = {
  race: ['Four robots, one trip. Who gets there with the least work?', 'Compare uninformed and informed graph search on a real road network.'],
  reach: ['Where could you go before your ice cream melts?', 'Travel-time isochrones: accessibility by walking, cycling and driving.'],
  break: ['You are the city engineer. Which street can the city not live without?', 'Network resilience: close edges and measure rerouting delay and disconnection.'],
  dna: ['Which city looks like graph paper, and which like spaghetti?', 'Street-network orientation entropy and topology across eight world cities.'],
};

function rebuild() {
  S.run++; maps = [];
  $('#stage').replaceChildren(); $('#panel').replaceChildren();
  $('#stage').className = S.tab === 'race' || S.tab === 'dna' ? '' : 'single';
  for (const [sel, key, val] of [['#tabs', 'tab', S.tab], ['#level', 'level', S.level], ['#modes', 'mode', S.mode], ['#cities', 'city', S.city]])
    document.querySelectorAll(`${sel} button`).forEach(b => { b.classList.toggle('on', b.dataset[key] === val); b.setAttribute('aria-pressed', b.dataset[key] === val); });
  $('#modes').hidden = S.tab === 'dna';
  $('#story').textContent = `${say(...STORY[S.tab])} ${S.g.name}, ${S.g.country}: ${S.g.blurb}`;
  $('#meta').textContent = `Snapshot ${S.g.fetched}, ${fmt(S.g.n)} points, ${fmt(S.g.m)} street pieces.`;
  history.replaceState(null, '', `#${S.tab}/${S.city}/${S.mode}/${S.level}`);
  TABS[S.tab].build(); redraw();
}

let wanted = 0, preferred = 'walk';
async function setCity(id) {
  const req = ++wanted;
  let g;
  try { g = await loadCity(id); } catch { $('#story').textContent = 'Could not load that city. Check your connection and try again.'; return; }
  if (req !== wanted) return;   // a newer city was clicked meanwhile
  S.city = id; S.g = g;
  S.a = S.b = -1; Object.assign(view, { scale: 1.05, cx: 0, cy: 0 });
  S.mode = id === 'venice' ? 'walk' : preferred;
  $('#modes button[data-mode=drive]').disabled = $('#modes button[data-mode=bike]').disabled = id === 'venice';
  rebuild();
}

async function init() {
  S.list = await (await fetch('data/index.json')).json();
  const [tab, city, mode, level] = location.hash.slice(1).split('/');
  if (TABS[tab]) S.tab = tab;
  if (MODES[mode]) S.mode = preferred = mode;
  if (level === 'sci') S.level = level;
  $('#cities').append(...S.list.map(c => { const b = el('button', { textContent: c.name, onclick: () => setCity(c.id) }); b.dataset.city = c.id; return b; }));
  $('#modes').append(...Object.entries(MODES).map(([k, m]) => { const b = el('button', { textContent: m.label, onclick: () => { S.mode = preferred = k; S.a = S.b = -1; rebuild(); } }); b.dataset.mode = k; return b; }));
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; rebuild(); });
  document.querySelectorAll('#level button').forEach(b => b.onclick = () => { S.level = b.dataset.level; rebuild(); });
  addEventListener('resize', redraw);
  addEventListener('hashchange', () => location.reload());
  await setCity(S.list.some(c => c.id === city) ? city : S.list[0].id);
}
init().catch(e => { $('#story').textContent = `Could not load map data (${e.message}). Start the app with ./run.sh rather than opening the file directly.`; });
