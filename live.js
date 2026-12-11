// Live 3D city: real OpenStreetMap streets and buildings, simulated cars routed with A*.
import * as THREE from './vendor/three.module.min.js';
import { MODES, buildGraph, search, usableNodes, edgeCost } from './core.js';

const $ = s => document.querySelector(s);
const WARP = 8, MAX = 1200;
const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 5, 20000);
scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0, 2200, 6000);
const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x131a2c, 1.4), sun = new THREE.DirectionalLight(0xffffff, 1.3);
sun.position.set(600, 900, 300); scene.add(hemi, sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(1700, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
ground.position.y = -1.5; scene.add(ground);

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffffffcc'); g.addColorStop(1, '#fff0');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const glow = glowTexture();

// cars: a glowing point each, coloured by how fast it is moving
const carPos = new Float32Array(MAX * 3), carCol = new Float32Array(MAX * 3), tailPos = new Float32Array(MAX * 6), tailCol = new Float32Array(MAX * 6);
const dyn = a => new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage);
const carGeo = new THREE.BufferGeometry().setAttribute('position', dyn(carPos)).setAttribute('color', dyn(carCol));
const tailGeo = new THREE.BufferGeometry().setAttribute('position', dyn(tailPos)).setAttribute('color', dyn(tailCol));
const carMat = new THREE.PointsMaterial({ size: 34, map: glow, vertexColors: true, transparent: true, depthWrite: false });
const dots = new THREE.Points(carGeo, carMat), tails = new THREE.LineSegments(tailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .8 }));
dots.frustumCulled = tails.frustumCulled = false; scene.add(dots, tails);

// the hero car
const hero = new THREE.Group();
const body = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 22), new THREE.MeshBasicMaterial({ color: 0xffc31f }));
const cab = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 10), new THREE.MeshBasicMaterial({ color: 0xfff2c4 }));
cab.position.set(0, 6, -2);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc31f, transparent: true, depthTest: false, opacity: .75 }));
halo.scale.set(70, 70, 1);
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 8), new THREE.MeshBasicMaterial({ color: 0xffc31f, transparent: true, opacity: .5 }));
beam.position.y = 90;
hero.add(body, cab, halo, beam);
const flag = new THREE.Group();
const pole = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 190, 8), new THREE.MeshBasicMaterial({ color: 0xff4d7d }));
pole.position.y = 95;
const ball = new THREE.Mesh(new THREE.SphereGeometry(17, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff4d7d })); ball.position.y = 195;
const ring = new THREE.Mesh(new THREE.RingGeometry(22, 28, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4d7d, transparent: true, side: THREE.DoubleSide }));
ring.position.y = 4;
flag.add(pole, ball, ring); scene.add(hero, flag);

let g, nodes, edgesOk, cars = [], load, blocked = new Set(), city = null, cityGroup, waveLines, routeMesh, H = null, finished = 0, rise = 0, night = true, wanted = 0;
const barriers = new THREE.Group(); scene.add(barriers);
const P = (n, y = 0) => new THREE.Vector3(g.x[n], y, -g.y[n]);
const other = (e, u) => g.ea[e] === u ? g.eb[e] : g.ea[e];
const rand = a => a[(Math.random() * a.length) | 0];

function segments(edges, y, color, opacity) {
  const p = [];
  for (const [e, u] of edges) { const v = other(e, u); p.push(g.x[u], y, -g.y[u], g.x[v], y, -g.y[v]); }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}
// flat strips give roads and routes real width (GPU lines are one pixel)
function ribbon(edges, width, y, color) {
  const p = [];
  for (const e of edges) {
    const a = g.ea[e], b = g.eb[e], ax = g.x[a], az = -g.y[a], bx = g.x[b], bz = -g.y[b], L = Math.hypot(bx - ax, bz - az) || 1;
    const w = (typeof width === 'function' ? width(e) : width) / 2, dx = (bx - ax) / L * w, dz = (bz - az) / L * w;
    const q = [[ax - dx - dz, az - dz + dx], [ax - dx + dz, az - dz - dx], [bx + dx - dz, bz + dz + dx], [bx + dx + dz, bz + dz - dx]];
    for (const i of [0, 2, 1, 1, 2, 3]) p.push(q[i][0], y, q[i][1]);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
}

function buildings(list) {
  const pos = [], col = [], lines = [], c = new THREE.Color();
  for (const [h, ...f] of list) {
    const pts = []; for (let i = 0; i < f.length; i += 2) pts.push(new THREE.Vector2(f[i], -f[i + 1]));
    if (pts.length < 3) continue;
    const t = Math.min(1, h / 110);
    const wall = c.setHSL(.61 - t * .08, .5, .22 + t * .25).clone(), roof = c.setHSL(.58 - t * .08, .55, .34 + t * .3).clone();
    const push = (p, y, k) => { pos.push(p.x, y, p.y); col.push(k.r, k.g, k.b); };
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      push(a, 0, wall); push(b, 0, wall); push(b, h, wall); push(a, 0, wall); push(b, h, wall); push(a, h, wall);
      lines.push(a.x, h, a.y, b.x, h, b.y);
    });
    for (const tri of THREE.ShapeUtils.triangulateShape(pts, [])) for (const i of tri) push(pts[i], h, roof);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: .86 })),
    new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: 0x6fc4ff, transparent: true, opacity: .28 })));
  return group;
}

function theme() {
  const bg = night ? 0x050914 : 0x9fc4e8;
  scene.background.set(bg); scene.fog.color.set(bg);
  ground.material.color.set(night ? 0x0a1122 : 0xc9d6c4);
  hemi.intensity = night ? 1.25 : 2.4; sun.intensity = night ? 1.2 : 2;
  carMat.blending = night ? THREE.AdditiveBlending : THREE.NormalBlending; carMat.needsUpdate = true;
  $('#night').textContent = night ? '☀️ Day' : '🌙 Night';
}

/* ---------- traffic ---------- */
function route(from) {
  for (let i = 0; i < 4; i++) {
    const to = rand(nodes);
    const r = search(g, from, to, 'astar', 'drive', blocked);
    if (r.found && r.path.length > 5) return r.path;
  }
  return null;
}
function spawn(car) {
  const from = rand(nodes), path = route(from);
  if (!path) return null;
  return Object.assign(car || {}, { path, i: 0, u: from, d: Math.random() * g.len[path[0]], v: 1 });
}
function advance(car, dt) {
  const e = car.path[car.i];
  const free = MODES.drive.speed[g.cls[e]] / 3.6;
  const crowd = load[e] / Math.max(1, g.len[e] / 14);     // cars per 14 m of street
  car.v = Math.max(.12, 1 / (1 + Math.max(0, crowd - .5) * 1.6));
  car.d += free * car.v * dt * WARP;
  while (car.d >= g.len[car.path[car.i]]) {
    car.d -= g.len[car.path[car.i]];
    car.u = other(car.path[car.i], car.u);
    if (++car.i >= car.path.length) return false;
  }
  return true;
}
function where(car, back = 0) {
  const e = car.path[car.i], v = other(e, car.u), f = Math.max(0, car.d - back) / (g.len[e] || 1);
  return [g.x[car.u] + (g.x[v] - g.x[car.u]) * f, -(g.y[car.u] + (g.y[v] - g.y[car.u]) * f)];
}
const FAST = new THREE.Color(0x35f0c0), SLOW = new THREE.Color(0xff3d57), MID = new THREE.Color(0xffa62b), tmp = new THREE.Color();
function traffic(dt) {
  const target = +$('#density').value;
  for (let k = 0; k < 12 && cars.length < target; k++) { const c = spawn(); if (c) cars.push(c); }
  if (cars.length > target) cars.length = target;
  load.fill(0); for (const c of cars) load[c.path[c.i]]++;
  let speed = 0, jam = 0, budget = 10;
  cars.forEach((c, n) => {
    if (!advance(c, dt)) {   // arrived: start a new trip (or wait at the kerb until a routing slot is free)
      c.i = c.path.length - 1; c.u = other(c.path[c.i], c.u); c.d = g.len[c.path[c.i]];
      if (budget-- > 0 && spawn(c)) finished++;
    }
    const [x, z] = where(c), [tx, tz] = where(c, 28);
    speed += MODES.drive.speed[g.cls[c.path[c.i]]] * c.v; if (c.v < .4) jam++;
    c.v > .65 ? tmp.copy(MID).lerp(FAST, (c.v - .65) / .35) : tmp.copy(SLOW).lerp(MID, Math.max(0, c.v - .3) / .35);
    carPos.set([x, 5, z], n * 3); carCol.set([tmp.r, tmp.g, tmp.b], n * 3);
    tailPos.set([x, 5, z, tx, 5, tz], n * 6); tailCol.set([tmp.r, tmp.g, tmp.b, tmp.r * .2, tmp.g * .2, tmp.b * .2], n * 6);
  });
  carGeo.setDrawRange(0, cars.length); tailGeo.setDrawRange(0, cars.length * 2);
  for (const a of [carGeo, tailGeo]) a.attributes.position.needsUpdate = a.attributes.color.needsUpdate = true;
  return { speed: cars.length ? speed / cars.length : 0, jam };
}

/* ---------- hero car: think, find, drive ---------- */
function drop(o) { if (o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } }
function mission(from, to) {
  let r;
  for (let i = 0; i < 40; i++) {
    const t = to ?? rand(nodes);
    if (to === undefined && Math.hypot(g.x[t] - g.x[from], g.y[t] - g.y[from]) < 700) continue;
    r = search(g, from, t, 'astar', 'drive', blocked);
    if (r.found && r.path.length > 3) { to = t; break; }
    if (to !== undefined) { toast('No road leads there. Try another street.'); return; }
  }
  if (!r?.found) { from = rand(nodes); if (!H) setTimeout(() => mission(from), 100); return; }
  drop(waveLines); drop(routeMesh); routeMesh = null;
  // draw each explored street starting from the end that was reached first
  waveLines = segments(r.order.map(e => [e, r.cost[g.ea[e]] <= r.cost[g.eb[e]] ? g.ea[e] : g.eb[e]]), 7, 0x59d8ff, .95);
  waveLines.geometry.setDrawRange(0, 0); scene.add(waveLines);
  H = { phase: 'think', t: 0, from, to, r, car: { path: r.path, i: 0, u: from, d: 0, v: 1 } };
  hero.position.copy(P(from, 8)); flag.position.copy(P(to));
  $('#s-found').textContent = $('#s-drive').textContent = '';
}
function heroStep(dt) {
  if (!H) return;
  H.t += dt;
  document.querySelectorAll('#steps li').forEach(li => li.classList.toggle('on', li.dataset.s === H.phase));
  if (H.phase === 'think') {
    const f = Math.min(1, H.t / 2.6);
    waveLines.geometry.setDrawRange(0, 2 * Math.ceil(f * H.r.order.length));
    $('#s-think').textContent = `${Math.round(f * H.r.explored).toLocaleString('en-US')} corners`;
    if (f === 1) {
      H.phase = 'found'; H.t = 0;
      routeMesh = ribbon(H.r.path, 9, 8, 0xffc31f); scene.add(routeMesh);
      $('#s-found').textContent = `${(H.r.length / 1000).toFixed(1)} km`;
    }
  } else if (H.phase === 'found') {
    waveLines.material.opacity = Math.max(.12, .95 - H.t);
    if (H.t > 1.1) H.phase = 'drive';
  } else {
    // the hero moves along the same road model as everyone else
    let e = H.car.path[H.car.i];
    H.car.d += MODES.drive.speed[g.cls[e]] / 3.6 * dt * WARP * .9;
    while (H.car.i < H.car.path.length && H.car.d >= g.len[e = H.car.path[H.car.i]]) { H.car.d -= g.len[e]; H.car.u = other(e, H.car.u); H.car.i++; }
    if (H.car.i >= H.car.path.length) { mission(H.to); return; }
    const [x, z] = where(H.car), v = other(H.car.path[H.car.i], H.car.u);
    hero.position.set(x, 11, z); hero.lookAt(g.x[v], 11, -g.y[v]);
    const done = H.car.path.slice(0, H.car.i).reduce((s, k) => s + g.len[k], 0) + H.car.d;
    $('#s-drive').textContent = `${Math.max(0, (H.r.length - done) / 1000).toFixed(1)} km left`;
  }
}

/* ---------- camera ---------- */
const cam = { theta: .6, phi: .82, dist: 2150, at: new THREE.Vector3(), follow: false, idle: 9 };
function placeCamera(dt) {
  cam.idle += dt;
  let { theta, phi, dist } = cam, goal = new THREE.Vector3();
  if (cam.follow) { goal.copy(hero.position); dist = 520; phi = .55; }
  if (cam.idle > 3) cam.theta += dt * (cam.follow ? .12 : .055);
  cam.at.lerp(goal, Math.min(1, dt * 4));
  cam.d = cam.d ? cam.d + (dist * (innerWidth < innerHeight ? 1.6 : 1) - cam.d) * Math.min(1, dt * 2.5) : 3800;
  camera.position.set(cam.at.x + cam.d * Math.sin(phi) * Math.sin(theta), cam.d * Math.cos(phi), cam.at.z + cam.d * Math.sin(phi) * Math.cos(theta));
  camera.lookAt(cam.at);
}
const el = $('#gl'), fingers = new Map(); let moved = 0, gap = 0;
el.onpointerdown = e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); moved = fingers.size > 1 ? 99 : 0; el.setPointerCapture(e.pointerId); };
el.onpointermove = e => {
  const last = fingers.get(e.pointerId); if (!last) return;
  const dx = e.clientX - last[0], dy = e.clientY - last[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) cam.dist = Math.max(300, Math.min(3500, cam.dist * gap / d)); gap = d; return; }
  moved += Math.abs(dx) + Math.abs(dy);
  if (moved > 6) { cam.idle = 0; cam.theta -= dx * .005; cam.phi = Math.max(.15, Math.min(1.35, cam.phi - dy * .004)); }
};
el.onpointercancel = e => { fingers.delete(e.pointerId); gap = 0; };
el.onpointerup = e => {
  fingers.delete(e.pointerId); gap = 0;
  if (moved > 6 || !g || !H) return;
  const ray = new THREE.Raycaster(), hit = new THREE.Vector3();
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return;
  let best = nodes[0], bd = Infinity;
  for (const n of nodes) { const d = (g.x[n] - hit.x) ** 2 + (g.y[n] + hit.z) ** 2; if (d < bd) { bd = d; best = n; } }
  const here = H.phase === 'drive' ? H.car.u : H.from;
  if (best !== here) mission(here, best);
};
el.onwheel = e => { e.preventDefault(); cam.dist = Math.max(300, Math.min(3500, cam.dist * Math.exp(e.deltaY * .001))); };

/* ---------- UI ---------- */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); }
$('#follow').onclick = e => { cam.follow = !cam.follow; e.target.classList.toggle('on', cam.follow); };
$('#night').onclick = () => { night = !night; theme(); };
$('#block').onclick = e => {
  if (blocked.size) { blocked.clear(); barriers.clear(); e.target.textContent = '🚧 Cause a jam'; e.target.classList.remove('on'); toast('Roads reopened'); }
  else {
    // close the streets around the busiest one right now
    let worst = edgesOk[0]; for (const k of edgesOk) if (load[k] * (5 - g.cls[k]) > load[worst] * (5 - g.cls[worst])) worst = k;
    const mx = (g.x[g.ea[worst]] + g.x[g.eb[worst]]) / 2, my = (g.y[g.ea[worst]] + g.y[g.eb[worst]]) / 2;
    for (const k of edgesOk) if (Math.hypot((g.x[g.ea[k]] + g.x[g.eb[k]]) / 2 - mx, (g.y[g.ea[k]] + g.y[g.eb[k]]) / 2 - my) < 130) blocked.add(k);
    barriers.add(ribbon([...blocked], 16, 9, 0xff2d4a));
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff2d4a, transparent: true, depthTest: false })); mark.position.set(mx, 30, -my); mark.scale.set(220, 220, 1); barriers.add(mark);
    e.target.textContent = '✅ Reopen roads'; e.target.classList.add('on'); toast('Busiest junction closed. Cars are finding new ways round.');
  }
  let n = 0;
  for (const c of cars) if (c.path.slice(c.i + 1).some(k => blocked.has(k)) && n++ < 150) {
    const path = route(c.u); if (path) Object.assign(c, { path, i: 0, d: 0 }); else spawn(c);
  }
  if (H) mission(H.phase === 'drive' ? H.car.u : H.from, H.to);
};

async function weather(req) {
  $('#weather').textContent = 'Fetching live weather…';
  try {
    const d = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,wind_speed_10m,is_day&timezone=auto`)).json();
    if (req !== wanted) return;
    const time = new Date().toLocaleTimeString('en-GB', { timeZone: d.timezone, hour: '2-digit', minute: '2-digit' });
    $('#weather').textContent = `Right now: ${time} · ${Math.round(d.current.temperature_2m)}°C · wind ${Math.round(d.current.wind_speed_10m)} km/h ${d.current.is_day ? '☀️' : '🌙'}`;
  } catch { if (req === wanted) $('#weather').textContent = 'Live weather unavailable'; }
}

const history = [];
async function load_(id) {
  const req = ++wanted;
  const get = async f => { const r = await fetch(`data/${f}.json`); if (!r.ok) throw new Error(f); return r.json(); };
  const [raw, blds] = await Promise.all([get(id), get(`${id}.buildings`).catch(() => [])]);
  if (req !== wanted) return;
  city = id; g = buildGraph(raw);
  // Venice has almost no car roads, so its boats-and-feet network is shown with every street open
  if (id === 'venice') g.cls.forEach((c, i) => { if (c === 5) { g.cls[i] = 4; g.one[i] = 0; } });
  edgesOk = [...Array(g.m).keys()].filter(e => edgeCost(g, e, g.ea[e], 'drive') < Infinity);
  nodes = usableNodes(g, 'drive'); load = new Uint16Array(g.m); cars = []; blocked.clear(); barriers.clear(); finished = 0; history.length = 0; H = null;
  $('#block').textContent = '🚧 Cause a jam'; $('#block').classList.remove('on');
  if (cityGroup) { scene.remove(cityGroup); cityGroup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  cityGroup = new THREE.Group();
  const width = e => [18, 15, 12, 10, 6, 2.5][g.cls[e]], all = [...Array(g.m).keys()];
  cityGroup.add(ribbon(all.filter(e => g.cls[e] > 2), width, 0, 0x24375c), ribbon(all.filter(e => g.cls[e] <= 2), width, .6, 0x3d5c94));
  const town = buildings(blds); town.name = 'town'; cityGroup.add(town); scene.add(cityGroup); rise = 0; cam.d = 3600;
  $('#place').textContent = `${g.name}, ${g.country}`;
  document.querySelectorAll('#cities button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
  mission(rand(nodes));
  weather(req);
  if (id === 'venice') toast('Real Venice has no cars. These are imaginary ones!');
}

let last = performance.now(), tick = 0;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const w = innerWidth, h = innerHeight;
  if (el.width !== Math.floor(w * renderer.getPixelRatio()) || el.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (g) {
    rise = Math.min(1, rise + dt / 1.8);
    const town = cityGroup.getObjectByName('town'); town.scale.y = Math.max(.001, 1 - (1 - rise) ** 3);
    const s = traffic(dt);
    heroStep(dt);
    ring.scale.setScalar(1 + (now / 700 % 1) * 2); ring.material.opacity = 1 - (now / 700 % 1);
    if ((tick += dt) > .5) {
      tick = 0;
      $('#n-cars').textContent = cars.length; $('#n-speed').textContent = Math.round(s.speed); $('#n-trips').textContent = finished; $('#n-jam').textContent = s.jam;
      history.push(s.speed); if (history.length > 120) history.shift();
      const x = $('#chart').getContext('2d'); x.clearRect(0, 0, 520, 130);
      const max = Math.max(...history, 10) * 1.15;
      x.beginPath(); history.forEach((v, i) => x.lineTo(i * 520 / Math.max(1, history.length - 1), 128 - v / max * 120));
      x.strokeStyle = '#35f0c0'; x.lineWidth = 4; x.stroke();
      x.lineTo(520, 130); x.lineTo(0, 130); x.fillStyle = '#35f0c026'; x.fill();
    }
  }
  placeCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

const list = await (await fetch('data/index.json')).json();
$('#cities').append(...list.map(c => { const b = document.createElement('button'); b.textContent = c.name; b.dataset.id = c.id; b.onclick = () => load_(c.id); return b; }));
theme();
requestAnimationFrame(frame);
const first = location.hash.slice(1);
await load_(list.some(c => c.id === first) ? first : 'newyork');
