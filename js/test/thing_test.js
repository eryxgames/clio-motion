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
// its muzzles: where the barrels are hollow at the front, one or many, whichever way the model lies; or where one says they are
function tube(P, I, x0, x1, y, z, r, inner, deep, N) {
  const ring = (x, q) => { const at = P.length / 3; for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; P.push(x, y + q * Math.cos(a), z + q * Math.sin(a)); } return at; }, skin = (a, b) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; I.push(a + i, b + i, b + j, a + i, b + j, a + j); } };
  const a = ring(x0, r), b = ring(x1, r); skin(a, b); if (!inner) { for (let i = 1; i < N - 1; i++) I.push(b, b + i, b + i + 1); return; }
  const c = ring(x1, inner), d = ring(x1 - deep, inner); skin(b, c); skin(c, d); for (let i = 1; i < N - 1; i++) I.push(d, d + i, d + i + 1);
}
function box(P, I, a, b) { const at = P.length / 3; for (let i = 0; i < 8; i++) P.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]); [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].forEach((q) => I.push(at + q[0], at + q[1], at + q[2], at + q[0], at + q[2], at + q[3])); }
function gun(mouths, hollow) { const P = [], I = []; box(P, I, [0, -0.12, -0.03], [0.28, 0.03, 0.03]); box(P, I, [0.28, -0.05, -0.04], [0.62, 0.06, 0.04]); box(P, I, [0.32, -0.20, -0.018], [0.38, -0.05, 0.018]); mouths.forEach((m) => tube(P, I, 0.6, 1, m[0], m[1], 0.02, hollow ? 0.012 : 0, 0.05, 20)); return [P, I]; }
const FOUR = [[0.03, -0.024], [0.03, 0.024], [-0.018, -0.024], [-0.018, 0.024]];
for (const w of Object.keys(WAYS)) for (const [nm, mouths, hollow] of [['one barrel', [[0.01, 0]], true], ['two, one over the other', [[0.03, 0], [-0.015, 0]], true], ['four', FOUR, true]]) {
  const [P, I] = gun(mouths, hollow), X = WAYS[w][0], Y = WAYS[w][1], Z = cross(X, Y), Q = []; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) Q.push(2 * (P[i] * X[k] + P[i + 1] * Y[k] + P[i + 2] * Z[k]) + 0.3 * k);
  const t = Thing.read(Q, I, { len: 1 }), at = (y, z) => { const p = [0, 1, 2].map((k) => 2 * (X[k] + y * Y[k] + z * Z[k]) + 0.3 * k), m = t.m; return [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]); };
  ok(t.found.length === mouths.length && t.bores.length === mouths.length, nm + ', ' + w + ': ' + t.found.length + ' found'); mouths.forEach((m) => { const p = at(m[0], m[1]), d = Math.min(...t.bores.map((b) => Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]))); ok(d < 0.006, nm + ', ' + w + ': a muzzle is ' + (100 * d).toFixed(1) + ' cm from where it is'); });
}
{ const [P, I] = gun([[0.01, 0]], false), t = Thing.read(P, I, { len: 1 }); ok(t.found.length === 1 && t.bores.length === 1, 'a barrel with no hollow still has a muzzle'); ok(Math.abs(t.bores[0][1] - (0.01 * t.m[5] + t.m[13])) < 0.02, 'and it is at its barrel');
  const own = [[1, 0.02, 0.05], [0.9, 0.02, -0.05]], b = Thing.read(P, I, { len: 1, bores: own, salvo: 2 }); ok(b.bores.length === 2 && near(b.bores[1], [0.9, 0.02, -0.05], 0.003) && b.salvo === 2, 'one\'s own muzzles count'); const again = Thing.read(P, I, { len: 2, bores: own }); ok(near(again.bores[1], [1.8, 0.04, -0.1], 0.006), 'and grow with the gun'); }
{ // fired: one after another, or all of them; and where the flashes belong on a body that aims
  const [P, I] = gun(FOUR, true), st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, weight: 1 }, env = { terrain: () => 0 }, shots = (o) => {
    const D = Thing.numbers(Thing.read(P, I, Object.assign({ len: 1 }, o))), ch = Object.assign({}, M.CHARACTERS.soldier, { things: { rifle: D } }), S = M.createState(ch, env), out = []; let p;
    for (let i = 0; i < 360; i++) { p = M.step(S, ch, { kit: 'rifle', armed: true, aim: [9, 1.2, 3], fire: i > 150 && i % 30 === 0 }, st, env, 1 / 60); S.events.forEach((e) => { if (e.type === 'fire') out.push({ bore: e.bore, at: M.muzzles(ch, p.props[0]), all: M.muzzles(ch, p.props[0], true), w: p.props[0] }); }); S.events.length = 0; } return out; };
  const a = shots(), b = shots({ salvo: 4 }); ok(a.length >= 5 && a.slice(0, 5).map((s) => s.bore).join() === '0,1,2,3,0', 'fired in turn: ' + a.map((s) => s.bore)); ok(a.every((s) => s.at.length === 1 && s.all.length === 4), 'one flash a shot, of four muzzles'); ok(b.length && b.every((s) => s.at.length === 4), 'all at once: four flashes');
  a.forEach((s) => { const p = s.at[0], v = p.map((x, k) => x - s.w.o[k]); ok(Math.abs(v[0] * s.w.dir[0] + v[1] * s.w.dir[1] + v[2] * s.w.dir[2] - 1) < 0.02, 'a flash is not at the end of its barrel'); }); const gap = Math.hypot(...a[0].at[0].map((x, k) => x - a[0].all[1][k])); ok(gap > 0.04 && gap < 0.075, 'the barrels are ' + (100 * gap).toFixed(1) + ' cm apart');
}
// ---- how it is held can be said: the hand, its tilt, the other hand, the shoulder, the eye (what the stage's marks set)
{ const q = Props.mesh('rifle').main, pos = Array.from(q.p), idx = Array.from(q.i), a = Thing.read(pos, idx, { like: 'rifle', len: 1 }), b = Thing.read(pos, idx, { like: 'rifle', len: 1, grip: [a.grip[0] + 0.03, a.grip[1] - 0.01] }), c = Thing.read(pos, idx, { like: 'rifle', len: 1, gripLow: [0.1, -0.2], fore: [0.45, -0.04], butt: -0.02, eye: 0.09 }), d = Thing.read(pos, idx, { like: 'rifle', len: 0.5, fore: [0.45, -0.04], eye: 0.09 });
  ok(Math.abs(b.gripLow[0] - a.gripLow[0] - 0.03) + Math.abs(b.gripLow[1] - a.gripLow[1] + 0.01) < 1e-9, 'the lower end of the grip does not go along with the hand'); ok(c.gripLow[0] === 0.1 && c.fore[0] === 0.45 && c.butt === -0.02 && c.eye === 0.09 && c.near <= 0.45 && c.near >= a.grip[0] + 0.15 - 1e-9, 'what was said is not taken'); ok(Math.abs(d.fore[0] - 0.225) + Math.abs(d.eye - 0.045) < 1e-9, 'it does not go with the length');
  const ch = Object.assign({}, M.CHARACTERS.soldier, { things: { rifle: { fore: [0.42, -0.035], grip: [0.26, -0.07] } } }), S = M.createState(ch, { terrain: () => 0 }); let p; for (let i = 0; i < 200; i++) p = M.step(S, ch, { kit: 'rifle', armed: true, aim: [9, 1.3, 0] }, { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, { terrain: () => 0 }, 1 / 60);
  const w = p.props[0], al = (h) => h.reduce((s, x, e) => s + (x - w.o[e]) * w.dir[e], 0); ok(Math.abs(al(p.arms[0].hand) - 0.26) < 0.005 && al(p.arms[1].hand) < 0.425, 'his hands are at ' + al(p.arms[0].hand).toFixed(3) + ' and ' + al(p.arms[1].hand).toFixed(3)); }
console.log(bad ? bad + ' of ' + n + ' wrong' : 'a gun of one\'s own: all passed'); process.exit(bad ? 1 : 0);
