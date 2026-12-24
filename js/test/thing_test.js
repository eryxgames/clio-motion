// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// A gun nobody has described: the built-in ones, turned, turned over, and in any measure, are found out to be held as they are.
const M = require('../core.js'), Thing = require('../thing.js'), Props = require('../props.js')(M);
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL  ' + m); } };
// as somebody's program would have written it: along any of the axes, either way, in any measure, somewhere else
const WAYS = { 'as it is': [[1, 0, 0], [0, 1, 0]], 'the other way': [[-1, 0, 0], [0, 1, 0]], 'towards you': [[0, 0, 1], [0, 1, 0]], 'away from you': [[0, 0, -1], [0, 1, 0]] };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function model(kind, way, big, at, fine) {
  const q = Props.mesh(kind), D = M.PROPS[kind], pos = [], idx = [], X = way[0], Y = way[1], Z = cross(X, Y);
  const put = (P, I, f) => { const at0 = pos.length / 3; for (let i = 0; i < P.length; i += 3) { const p = f(P[i], P[i + 1], P[i + 2]); for (let k = 0; k < 3; k++) pos.push(big * (p[0] * X[k] + p[1] * Y[k] + p[2] * Z[k]) + at[k]); } I.forEach((v) => idx.push(at0 + v)); };
  put(q.main.p, q.main.i, (x, y, z) => [x, y, z]);
  if (q.fore) put(q.fore.p, q.fore.i, (x, y, z) => [x, y, z]);
  if (q.mag) { const d = [D.magB[0] - D.magA[0], D.magB[1] - D.magA[1]], l = Math.hypot(...d), c = d[0] / l, s = d[1] / l; put(q.mag.p, q.mag.i, (x, y, z) => [D.magA[0] + c * x - s * y, D.magA[1] + s * x + c * y, z]); }
  return { pos, idx };
}
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
for (const kind of ['rifle', 'pistol', 'shotgun']) for (const w in WAYS) for (const big of [1, 0.02, 40]) {
  const D = M.PROPS[kind], g = model(kind, WAYS[w], big, [3 * big, -big, 0.4 * big]), t = Thing.read(g.pos, g.idx, { len: D.len, like: kind === 'shotgun' ? kind : undefined }), nm = kind + ', ' + w + ', times ' + big;
  // where the ends came to lie: the model's muzzle must be the core's
  const to = (p) => { const m = t.m; return [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]); }, X = WAYS[w][0], Y = WAYS[w][1], Z = cross(X, Y), pt = (x, y, z) => to([0, 1, 2].map((k) => big * (x * X[k] + y * Y[k] + z * Z[k]) + [3, -1, 0.4][k] * big));
  const a = pt(0, 0, 0), b = pt(D.len, 0, 0), up = pt(0, 0.1, 0), si = pt(0, 0, 0.1); ok(b[0] > a[0] + 0.8 * D.len, nm + ': held by the muzzle'); ok(up[1] > a[1] + 0.05, nm + ': upside down'); ok(Math.abs(si[2] - a[2]) > 0.05 && (si[2] - a[2]) > 0, nm + ': a mirror image');
  ok(t.like === kind, nm + ': taken for a ' + t.like);
  if (b[0] > a[0]) { const g0 = pt(...D.grip, 0), g1 = pt(...D.gripLow, 0), mid = [0.5 * (g0[0] + g1[0]), 0.5 * (g0[1] + g1[1])]; ok(near(t.grip, mid, 0.07), nm + ': its grip is ' + t.grip.map((v) => v.toFixed(2)) + ', not ' + mid.map((v) => v.toFixed(2))); if (D.fore) { const f = pt(...D.fore, 0); ok(Math.abs(t.fore[1] - f[1]) < 0.05 && t.fore[0] > t.grip[0] + 0.15 && t.fore[0] < 0.92 * D.len, nm + ': the other hand at ' + t.fore.map((v) => v.toFixed(2)) + ', not ' + f.slice(0, 2).map((v) => v.toFixed(2))); } else ok(t.fore === null, nm + ': a pistol in two hands'); }
  ok(t.mass > 0.4 && t.mass < 11.1, nm + ': weighs ' + t.mass);
}
// what one says oneself counts
{ const g = model('shotgun', WAYS['the other way'], 3, [0, 0, 0]), at = (t, x) => t.m[0] * x + t.m[12], a = Thing.read(g.pos, g.idx, { muzzle: [-1, 0, 0] }), b = Thing.read(g.pos, g.idx, { muzzle: [1, 0, 0] }); ok(at(a, 0) > at(a, 1) && at(b, 0) < at(b, 1) && a.sure === 1, 'told where the muzzle is'); }
{ const g = model('rifle', WAYS['as it is'], 1, [0, 0, 0]), a = Thing.read(g.pos, g.idx, {}), b = Thing.read(g.pos, g.idx, { flip: true, mass: 5, len: 1.2, like: 'shotgun', grip: [0.3, -0.1] }), at = (t, x) => t.m[0] * x + t.m[12]; ok(at(a, 1) > at(a, 0) && at(b, 1) < at(b, 0), 'turned round'); ok(b.mass === 5 && b.len === 1.2 && b.like === 'shotgun' && Math.abs(b.grip[0] - 0.36) < 1e-9, 'said, and not heeded');
  const D = Thing.numbers(a); ok(['len', 'body', 'grip', 'gripLow', 'fore', 'magA', 'magB', 'mass', 'com'].every((k) => D[k] != null), 'the core is told too little');
  const ch = Object.assign({}, M.CHARACTERS.soldier, { things: { rifle: D } }), S = M.createState(ch, { terrain: () => 0 }); for (let i = 0; i < 300; i++) M.step(S, ch, { kit: 'rifle', armed: true, speed: 1 }, { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, weight: 1 }, { terrain: () => 0 }, 1 / 120); ok(isFinite(S.pose.arms[1].hand[0]), 'it breaks in his hands'); }
console.log(bad ? bad + ' of ' + n + ' wrong' : 'a gun of one\'s own: all passed'); process.exit(bad ? 1 : 0);
