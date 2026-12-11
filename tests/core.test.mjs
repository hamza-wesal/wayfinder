import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph, search, randomTrips, fingerprint, traffic } from '../web/core.js';

const dir = new URL('../web/data/', import.meta.url);
const cities = JSON.parse(readFileSync(new URL('index.json', dir))).map(c => buildGraph(JSON.parse(readFileSync(new URL(`${c.id}.json`, dir)))));

// 10x10 grid with 100 m blocks
function grid() {
  const nodes = [], edges = [];
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) {
    nodes.push(i * 100, j * 100);
    if (i < 9) edges.push(j * 10 + i, j * 10 + i + 1, 4, 0);
    if (j < 9) edges.push(j * 10 + i, j * 10 + i + 10, 4, 0);
  }
  return buildGraph({ nodes, edges });
}

test('shortest path on a grid is the Manhattan distance', () => {
  for (const a of ['dijkstra', 'astar']) assert.equal(search(grid(), 0, 99, a).length, 1800);
});

test('a perfect grid has orientation order 1', () => {
  assert.ok(fingerprint(grid()).order > 0.999);
});

test('closed roads are avoided', () => {
  const g = grid(), first = search(g, 0, 9, 'dijkstra');
  const r = search(g, 0, 9, 'dijkstra', 'walk', new Set([first.path[0]]));
  assert.ok(r.found && !r.path.includes(first.path[0]));
});

for (const g of cities) test(`${g.name}: A* is optimal and nothing beats Dijkstra`, () => {
  for (const mode of g.id === 'venice' ? ['walk'] : ['walk', 'drive', 'bike']) {
    const trips = randomTrips(g, mode, 15, 3);
    assert.ok(trips.length >= 10, `${mode}: only ${trips.length} trips`);
    for (const { s, t } of trips) {
      const best = search(g, s, t, 'dijkstra', mode);
      assert.ok(Math.abs(search(g, s, t, 'astar', mode).time - best.time) < 1e-6);
      for (const a of ['bfs', 'greedy']) assert.ok(search(g, s, t, a, mode).time >= best.time - 1e-6);
    }
    assert.equal(traffic(g, mode, trips).ok, trips.length);
  }
});
