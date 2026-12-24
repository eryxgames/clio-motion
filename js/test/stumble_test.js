// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* js/stumble.js: tripping over what lies about, stepping over what is seen, slipping where the floor does not hold. And what a
   body's own surface changes: a fallen model lies on its armour and not in the ground, a thick chest stays free of hands. */
const fs = require('fs'), path = require('path'), at = (f) => path.join(__dirname, '..', f);
const M = require(at('core.js')), Fall = require(at('fall.js'))(M), Rise = require(at('rise.js'))(M), Stumble = require(at('stumble.js'))(M), G = require(at('glb.js')), Models = require(at('model.js'))(M, G);
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; };
const ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0, life: 1 }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), DT = 1 / 60;

function go(o) {
  const env = { terrain: () => 0 }; if (o.things) env.things = o.things; if (o.mu != null) env.friction = (x) => x > 3 && x < 6 ? o.mu : 0.7;
  const ch = M.CHARACTERS[o.who || 'person'], S = M.createState(ch, env), r = { trip: 0, slip: 0, die: 0, up: 0, in: 0, fast: 0, over: 9, S, crossed: 0 }; M.setSeed(S, o.seed || 1); if (o.nudge) S.px += o.nudge; Stumble.mind(S, { heed: o.heed || 0, up: o.up, steady: o.steady }); let last = null;
  for (let i = 0; i < 60 * (o.secs || 7); i++) {
    M.step(S, ch, { speed: o.speed, armed: false, dir: o.dir }, ST, env, DT); S.events.forEach((e) => { if (r[e.type] != null && e.type !== 'in') r[e.type]++; }); S.events.length = 0; if (S.mode !== 'ground') { r.up1 = Math.max(r.up1 || -1, S.pose.f[1]); last = null; continue; }
    const q = []; S.pose.legs.forEach((l) => { q.push(l.ankle, l.ball); (o.things || []).forEach((w) => { const c = Math.cos(w.yaw || 0), s = Math.sin(w.yaw || 0); [l.ball, l.toe, l.heel].forEach((p) => { const x = p[0] - w.at[0], z = p[2] - w.at[1], a = Math.abs(x * c + z * s), b = Math.abs(-x * s + z * c); if (a < w.size[0] / 2 && b < w.size[2] / 2) { r.crossed++; r.in = Math.max(r.in, Math.min(w.size[1] - p[1], w.size[0] / 2 - a)); r.over = Math.min(r.over, p[1] - w.size[1]); } }); }); });
    if (last) q.forEach((p, k) => { r.fast = Math.max(r.fast, dist(p, last[k]) / DT); }); last = q.map((p) => p.slice());
  }
  return r;
}
const many = (n, f) => { const a = []; for (let s = 1; s <= n; s++) a.push(f(s)); return a; }, share = (a, f) => a.filter(f).length / a.length, log = (h, x) => ({ at: [x || 4, 0], size: [0.2, h, 1.7], yaw: 0.1 });

{ const a = many(12, (s) => go({ speed: 1.3, things: [log(0.12)], seed: s })); ok(share(a, (r) => r.trip) === 1 && share(a, (r) => r.die) === 0, 'at a walk he trips over a thing 12 cm high that he does not see, and catches himself (12 people)'); ok(Math.max(...a.map((r) => r.in)) < 0.035, 'his foot does not go into it (' + (100 * Math.max(...a.map((r) => r.in))).toFixed(1) + ' cm)'); ok(Math.max(...a.map((r) => r.fast)) < 10, 'and no foot is thrown about (' + Math.max(...a.map((r) => r.fast)).toFixed(1) + ' m/s)'); }
{ const a = many(12, (s) => go({ speed: 3, things: [log(0.2)], seed: s, secs: 12, up: 0.5 })); ok(share(a, (r) => r.die) > 0.9, 'running into one of 20 cm he falls (' + Math.round(100 * share(a, (r) => r.die)) + '%)'); ok(share(a, (r) => r.die === r.up) === 1, 'and gets up again, over it or beside it'); }
{ const a = many(12, (s) => go({ speed: 1.4, things: [log(0.12), log(0.24, 6.2)], seed: s, heed: 1 })); ok(share(a, (r) => r.trip) === 0, 'what he sees he does not trip over'); const o = Math.min(...a.map((r) => r.over)); ok(o > 0.015 && o < 0.2, 'he carries his foot over it, by ' + (100 * o).toFixed(1) + ' cm at least'); ok(Math.max(...a.map((r) => r.fast)) < 10, 'without a jerk (' + Math.max(...a.map((r) => r.fast)).toFixed(1) + ' m/s)'); }
{ const r = go({ speed: 1.6, dir: Math.PI, things: [{ at: [-2, 0], size: [0.44, 0.3, 0.9], yaw: 0 }], secs: 6 }); ok(r.trip === 1 && r.die === 1 && r.up1 > 0.6, 'walking backwards he falls over a crate, with his face to the sky'); }
{ const a = many(12, (s) => go({ speed: 1.5, mu: 0.05, seed: s })), b = many(12, (s) => go({ speed: 1.5, mu: 0.32, seed: s })), c = many(12, (s) => go({ speed: 1.5, mu: 0.05, seed: s, heed: 1, secs: 9 }));
  ok(share(a, (r) => r.die) > 0.8, 'on ice that he does not see he goes down (' + Math.round(100 * share(a, (r) => r.die)) + '%)'); ok(share(b, (r) => r.slip) === 0, 'a floor that holds a third of his weight holds him'); ok(share(c, (r) => r.die) <= 0.1 && Math.max(...c.map((r) => r.fast)) < 9, 'and with care he gets across the ice (' + Math.round(100 * share(c, (r) => r.die)) + '% fall)'); }
{ const f = (n) => go({ speed: 3, things: [log(0.2)], seed: 5, secs: 9, up: 0.5, nudge: n }).S.pose, a = f(0), b = f(2e-14); ok(dist(a.root, b.root) < 1e-9 && dist(a.arms[0].hand, b.arms[0].hand) < 1e-9, 'a difference in the last digit is not made into another fall'); }

// ------------------------------------------------------------ a body's own surface
{
  const m = Models.open(require(at('figure.js'))(G)({}), { base: 'person' }), ch = m.character, env = { terrain: () => 0 }, V = [], T = (q, v) => { const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = c(q, v).map((x) => 2 * x), w = c(q, t); return v.map((x, i) => x + t[i] * q[3] + w[i]); };
  m.glb.nodes.forEach((nd) => { if (nd.mesh == null || nd.skin == null) return; const s = m.skins[nd.skin]; m.glb.json.meshes[nd.mesh].primitives.forEach((pr) => { const g = m.glb, p = g.array(pr.attributes.POSITION), j = g.array(pr.attributes.JOINTS_0), w = g.array(pr.attributes.WEIGHTS_0); for (let i = 0; i < p.length / 3; i += 7) { const c = []; let r = [0, 0, 0]; for (let k = 0; k < 4; k++) if (w[4 * i + k] > 0) { const e = j[4 * i + k], n = s.joints[e], mm = G.mul(m.rest[n], Array.from(s.ibm.slice(16 * e, 16 * e + 16))), x = G.apply(mm, [p[3 * i], p[3 * i + 1], p[3 * i + 2]]); for (let q = 0; q < 3; q++) r[q] += w[4 * i + k] * x[q]; c.push([n, w[4 * i + k]]); } V.push({ r: G.apply(m.toCharacter, r), c }); } }); });
  const lows = many(8, (s) => { const S = m.state(env); M.setSeed(S, s); for (let i = 0; i < 40; i++) M.step(S, ch, { speed: 1.2 }, ST, env, DT); const a = 2 * Math.PI * s / 8; Fall.knock(S, ch, env, { push: [280 * Math.cos(a), 0, 280 * Math.sin(a)] }); for (let i = 0; i < 540 && !S.fall.asleep; i++) M.step(S, ch, { speed: 0 }, ST, env, DT);
    const mv = m.pose(S.pose, S), y = V.map((v) => v.c.reduce((h, c) => h + c[1] * (T(mv.q[c[0]], v.r.map((x, k) => x - m.rest0[c[0]][k]))[1] + mv.t[c[0]][1]), 0)).sort((a, b) => a - b); return y[Math.floor(0.003 * y.length)]; });
  ok(ch.hull.length > 60 && Math.min(...lows) > -0.02 && Math.max(...lows) < 0.03, 'a fallen model lies on its own surface: its lowest corners are ' + (100 * Math.min(...lows)).toFixed(1) + ' to ' + (100 * Math.max(...lows)).toFixed(1) + ' cm from the ground');
}
[['a broad chest', { front: 0.20, wide: 0.24, hip: 0.27, arm: 0.06, top: 0.08 }], ['heavy armour', { front: 0.27, wide: 0.29, hip: 0.37, arm: 0.08, top: 0.12 }]].forEach(([n, b]) => {
  const ch = Object.assign({}, M.CHARACTERS.soldier, { torso: Object.assign({}, M.CHARACTERS.soldier.torso, { shoulderW: 0.27 }), arms: { upper: 0.30, lower: 0.33 } }), env = { terrain: () => 0 }; M.bulk(ch, b); let off = 0, away = 0, inside = 0;
  ['rifle', 'shotgun'].forEach((kit) => [null, [12, 1.3, 0], [6, 1.7, 4]].forEach((aim) => { const S = M.createState(ch, env), inp = { speed: aim ? 0 : 1.4, kit, armed: true }; if (aim) inp.aim = aim; for (let i = 0; i < 150; i++) { M.step(S, ch, inp, ST, env, DT); S.events.length = 0; }
    const p = S.pose, w = p.props[0]; if (aim) { const d = aim.map((x, k) => x - w.o[k]), l = Math.hypot(...d); off = Math.max(off, 57.3 * Math.acos(Math.min(1, (d[0] * w.dir[0] + d[1] * w.dir[1] + d[2] * w.dir[2]) / l))); }
    away = Math.max(away, dist(p.arms[0].hand, w.grip), dist(p.arms[1].hand, w.fore)); p.arms.forEach((a) => { const r = a.hand.map((x, k) => x - p.chest[k]), x = r[0] * p.f[0] + r[1] * p.f[1] + r[2] * p.f[2], z = r[0] * p.side[0] + r[1] * p.side[1] + r[2] * p.side[2]; inside = Math.max(inside, 1 - Math.hypot(x / b.front, z / b.wide)); }); }));
  ok(inside <= 0 && away < 0.02 && off < 1.5, `${n}: both hands on the gun (${(100 * away).toFixed(1)} cm), in front of the chest, and it points where he aims (${off.toFixed(1)} degrees)`);
});
console.log(bad ? bad + ' wrong' : 'stumble: all passed'); process.exit(bad ? 1 : 0);
