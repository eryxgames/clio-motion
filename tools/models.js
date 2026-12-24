#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* What js/model.js makes of the library's own figure, for the other languages to be checked against: spec/model.json.
     node tools/models.js
   { nodes: [[name, parent]], order, at: [[x y z]], points: [[x y z node]], bones, measures, scale,
     runs: [{ seed, hz, inputs, manner, style, steps: { step: [every bone's q x y z w and t x y z] } }] } */
'use strict';
const fs = require('fs'), path = require('path'), M = require('../js/core.js'), G = require('../js/glb.js'), Models = require('../js/model.js')(M, G), Figure = require('../js/figure.js')(G); require('../js/ease.js')(M);
const r = (x) => Math.round(x * 1e10) / 1e10, g = G.read(Figure({ fine: 3 })), w = G.worldOf(g), at = w.map((m) => [m[12], m[13], m[14]].map(r)), nodes = g.nodes.map((n) => [n.name, n.parent]);
// some of the surface, each corner with the bone that carries most of it
const points = []; let k = 0; g.json.meshes[0].primitives.forEach((p) => { const v = g.array(p.attributes.POSITION), J = g.array(p.attributes.JOINTS_0); for (let i = 0; i < v.length / 3; i++) if (k++ % 9 === 0) points.push([r(v[3 * i]), r(v[3 * i + 1]), r(v[3 * i + 2]), g.json.skins[0].joints[J[4 * i]]]); });
const pts = { p: [].concat(...points.map((q) => q.slice(0, 3))), j: points.map((q) => q[3]), n: points.length }, m = Models.fit(g.nodes, g.order, at, pts, {});
// how thick a chest is and what a body lies on is for the C library and this one only (0.39): the plain Python version goes by the bones and the width
const plain = (m) => { ['hull', 'deep', 'shoulderTop', 'pocket', 'face'].forEach((k) => { delete m.measures[k]; }); ['bulk', 'broad', 'hull', 'face'].forEach((k) => { delete m.character[k]; }); return m; };
plain(m); const arms = plain(Models.fit(g.nodes, g.order, at, pts, { base: 'soldier' }));      // and the same figure as somebody who bears arms
const base = m, STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, env = { terrain: () => 0 };
const runs = [
  { seed: 0, hz: 60, inputs: [[0, { speed: 1.4 }]], n: 180 }, { seed: 7, hz: 60, inputs: [[0, { speed: 3.6, steer: 0.4 }]], n: 180 }, { seed: 3, hz: 30, inputs: [[0, { speed: 0 }]], n: 240 },
  { seed: 5, hz: 60, inputs: [[0, { speed: 1.1, kit: 'case' }], [90, { speed: 0.8, crouch: 0.7, kit: 'case' }]], n: 200 }, { seed: 11, hz: 60, inputs: [[0, { speed: 0, guard: true }], [60, { speed: 0, guard: true, punch: { kind: 'cross' } }], [61, { speed: 0, guard: true }], [120, { speed: 0 }], [150, { speed: 0, take: { at: [0.55, 0.95, 0.2], item: 'apple', hand: 0 } }], [151, { speed: 0 }], [280, { speed: 0, place: { at: [0.5, 0.9, 0.1] } }], [281, { speed: 0 }]], n: 400 },
  { seed: 6, hz: 60, inputs: [[0, { speed: 0 }]], n: 1500 }, { seed: 9, hz: 60, inputs: [[0, { speed: 0.5, look: [2, 2.2, 3] }], [100, { speed: 0, die: { impulse: [1.5, 0.8, -1] } }], [101, { speed: 0 }]], n: 180 },
  { seed: 4, hz: 60, manner: 'trained man', style: { weight: 1, ease: 1 }, inputs: [[0, { speed: 1.4, kit: 'case' }], [100, { speed: 0, kit: 'hands' }], [160, { speed: 0, take: { at: [2.6, 0.95, 0.2], item: 'teacup', hand: 0 } }], [161, { speed: 0 }], [250, { speed: 2.6 }], [320, { speed: 0, guard: true }]], n: 400 },
  { seed: 2, hz: 60, base: 'soldier', style: { weight: 1 }, inputs: [[0, { speed: 0, armed: true, kit: 'rifle', aim: [9, 2.6, 3] }], [90, { speed: 1.3, armed: true, kit: 'shotgun', aim: [9, 0.6, -2], fire: true }], [260, { speed: 0, armed: true, kit: 'shotgun', reload: true }], [261, { speed: 0, armed: true, kit: 'shotgun' }], [420, { speed: 0, armed: true, kit: 'pistol', aim: [9, 1.5, 0], fire: true }]], n: 560 }
].map((q) => {
  const m = q.base ? arms : base, S = M.createState(m.character, env), steps = {}; let inp = null; if (q.seed) M.setSeed(S, q.seed); if (q.manner) M.manner(S, q.manner);
  for (let i = 0; i < q.n; i++) { q.inputs.forEach((e) => { if (e[0] === i) inp = e[1]; }); const p = M.step(S, m.character, inp, Object.assign({}, STYLE, q.style), env, 1 / q.hz), mv = m.pose(p, S); S.events.length = 0; if (i % (q.n > 1000 ? 150 : 30) === (q.n > 1000 ? 149 : 29)) steps[i] = [].concat(...mv.q.map((a, e) => a.concat(mv.t[e]).map(r))); }
  return { seed: q.seed, base: q.base, hz: q.hz, manner: q.manner, style: q.style, inputs: q.inputs, steps: steps };
});
const out = { nodes: nodes, order: g.order, at: at, points: points, bones: m.bones, measures: m.measures, scale: m.scale, style: STYLE, runs: runs };
fs.writeFileSync(path.join(__dirname, '..', 'spec', 'model.json'), JSON.stringify(out));
console.log('spec/model.json: ' + nodes.length + ' nodes, ' + points.length + ' corners, ' + runs.reduce((a, q) => a + Object.keys(q.steps).length, 0) + ' poses, ' + Math.round(JSON.stringify(out).length / 1024) + ' KB');
