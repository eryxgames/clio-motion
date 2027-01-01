// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Life for a file's own clips (js/alive.js), on every clip of every recipe in examples/: with life none of them is in step
   with another, without it all are and the clip is as it is in the file; what stands on the ground stays where the clip has
   it; nobody runs away from the others; and only a clip that ends where it began is done besides. And creatures that the
   library walks itself: each has a way of its own. */
const fs = require('fs'), path = require('path'), G = require('../glb.js'), M = require('../core.js'), R = require('../recipe.js')(G, require('../form.js')), Alive = require('../alive.js')(G), Models = require('../model.js')(M, G), dir = path.join(__dirname, '..', '..', 'examples', 'recipes');
let bad = 0; function ok(c, t) { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + t); }
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI, clip = (g, c, L) => { const T = c.seconds, u = c.loop ? L.u + L.off : Math.min(L.u, T); return G.sample(g, c.i, c.loop ? u - T * Math.floor(u / T) : u); };
const made = (r) => { r.texture = false; r.faces = 2500; return R.make(r).bytes; }, read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f)));

for (const f of fs.readdirSync(dir)) {
  const g = G.read(made(read(f))), A = Alive(g), joints = g.json.skins[0].joints, turn = (P, j) => P[j] && P[j].r || g.nodes[j].r; let least = 99, same = 0, off = 0, apart = 0, exact = 0, name = '', did = 0, rate = [9, 0];
  A.clips.forEach((c, k) => { for (const life of [1, 0]) {
    const C = [7, 38, 69, 100, 131].map((s, e) => A.start(s, life, !e)), way = C.map(() => 0); let sum = 0, n = 0, top = 0;
    for (let i = 0; i < 2400; i++) {
      C.forEach((L, e) => { const v = A.step(L, k, life, 1 / 60); way[e] += v / 60; if (c.speed) { rate = [Math.min(rate[0], v / c.speed), Math.max(rate[1], v / c.speed)]; } if (L.doing) did++; }); if (life) apart = Math.max(apart, Math.max(...way) - Math.min(...way)); if (i % 60) continue;
      const P = C.map((L) => A.pose(L)), W = P.map((p) => G.worldOf(g, p)), F = C.map((L) => clip(g, c, L));
      if (!life) P.forEach((p, e) => joints.forEach((j) => { exact = Math.max(exact, angle(turn(p, j), turn(F[0], j))); }));
      C.forEach((L, e) => { if (L.doing && !c.speed) return; const V = G.worldOf(g, F[e]); for (const j in A.facts.ground) off = Math.max(off, Math.hypot(V[j][12] - W[e][j][12], V[j][13] - W[e][j][13], V[j][14] - W[e][j][14])); });
      for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) { let d = 0; for (const j of joints) d = Math.max(d, angle(turn(P[a], j), turn(P[b], j))); sum += d; n++; } }
    if (life) { if (sum / n < least) { least = sum / n; name = c.name; } } else same = Math.max(same, sum / n); } });
  ok(least > 3 && same < 1e-3 && exact < 1e-3, `${f.replace('.json', '')}: ${A.clips.length} clips, two of five differ by ${least.toFixed(0)} degrees somewhere at least (${name}); without life they are one`);
  ok(off < 1e-6 && apart < 0.4 && rate[0] > 0.7 && rate[1] < 1.3 || !A.clips.some((c) => c.speed) && off < 1e-6, `  what stands on the ground stays there${A.clips.some((c) => c.speed) ? `; they are never more than ${(100 * apart).toFixed(0)} cm out of their places` : ''}`);
  if (A.facts.besides.some((b) => b.length)) ok(did > 0, '  and now and then something else of theirs'); }

// ---- what may be done besides
{ const g = G.read(made({ skeleton: 'person', parts: [{ name: 'body', like: 'skeleton' }], clips: { Stand: { seconds: 2, moves: { Spine: { lean: { wave: 3 } } } }, Stroll: { seconds: 1, steps: { stride: 1.2 } }, Nod: { seconds: 1, loop: false, moves: { Head: { lean: [[0, 0], [0.5, 20], [1, 0]] } } }, Kneel: { seconds: 1, loop: false, moves: { Hips: { move: [[0, [0, 0, 0]], [0.5, [0, -0.3, 0]], [1, [0, 0, 0]]] } } }, 'Fall asleep': { seconds: 1, loop: false, moves: { Head: { lean: [[0, 0], [1, 40]] } } } } })), A = Alive(g), n = (k) => A.facts.besides[k].map((b) => A.clips[b].name).join(', ');
  ok(n(0) === 'Nod, Kneel' && n(1) === 'Nod' && n(2) === '', `standing: ${n(0)}; walking: ${n(1)}; "Fall asleep" does not come back and is never done besides`);
  const L = A.start(3, 1, true), F = A.start(4, 1); A.step(L, 2, 1, 0.1); A.step(F, 2, 1, 0.001); ok(L.u > 0.09, 'who leads begins a clip at once'); ok(JSON.stringify(A.pose(L)) === JSON.stringify(A.pose(L)), 'asked twice, the same pose');
  const X = [1, 2].map(() => { const Q = A.start(9, 1); for (let i = 0; i < 500; i++) A.step(Q, 0, 1, 1 / 60); return JSON.stringify(A.pose(Q)); }); ok(X[0] === X[1], 'the same number does the same'); }

// ---- creatures that walk by themselves: standing, five were one five times
for (const f of ['moss-hound.json', 'post-heron.json', 'kettle-crab.json', 'milking-stool.json']) { const r = read(f); r.clips = {}; const m = Models.open(made(r), {}), env = { terrain: () => 0 }, D = [0, 0], foot = [0, 0]; [1, 0].forEach((life, q) => { const ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life, weight: 1, ease: 1 }, C = [7, 38, 69].map((s) => { const S = M.createState(m.character, env); M.setSeed(S, s); return S; }); let n = 0, was = null;
    for (let i = 0; i < 600; i++) { const P = C.map((S) => { const p = M.step(S, m.character, { speed: 0 }, ST, env, 1 / 60); S.lifeNow = life; return m.pose(p, S); }); if (i < 120 || i % 20) continue; let d = 0; for (const j of m.skins[0].joints) for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) d = Math.max(d, angle(P[a].q[j], P[b].q[j])); D[q] += d; n++; const at = m.legs.map((l) => P[0].t[l.bones[l.bones.length - 1]]); if (was) at.forEach((p, e) => { foot[q] = Math.max(foot[q], Math.hypot(p[0] - was[e][0], p[2] - was[e][2])); }); was = was || at; } D[q] /= n; });
  ok(D[0] > 4 && D[1] < 1e-3 && foot[0] < 0.03 * m.character.L, `${f.replace('.json', '')}, standing: three of them differ by ${D[0].toFixed(0)} degrees somewhere, and keep their feet (${(1000 * foot[0]).toFixed(1)} mm)`); }
console.log(bad ? `alive: ${bad} FAILED` : 'alive: all passed'); process.exit(bad ? 1 : 0);
