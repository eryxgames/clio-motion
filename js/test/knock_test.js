// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Knocked down by a force (js/fall.js): a light push is stood, a harder one costs steps, a hard one a fall; he goes the way he
   was pushed; no bone stretches, no part goes into the ground, no knee bends forward, he comes to rest, and gets up again.
     node js/test/knock_test.js                                                                                             */
'use strict';
const M = require('../core.js'), Fall = require('../fall.js')(M), dt = 1 / 120, st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }; let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), len = (a) => Math.sqrt(dot(a, a)), unit = (a) => a.map((x) => x / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function go(o) {
  const ch = M.CHARACTERS[o.who || 'person'], env = { terrain: o.land || (() => 0) }, S = M.createState(ch, env), r = { stretch: 0, deep: 0, back: 0, jump: 0, nan: false, rest: null, thuds: [], fell: false }; M.setSeed(S, o.seed || 3);
  const inp = { speed: o.v || 0, kit: o.kit || 'hands', armed: !!o.kit }; for (let i = 0; i < 260 + 13 * (o.seed || 0); i++) { M.step(S, ch, inp, st, env, dt); S.events.length = 0; }
  r.said = Fall.knock(S, ch, env, o); let last = S.pose; const x0 = S.px, z0 = S.pz;
  for (let i = 0; i < 1300; i++) {
    const p = M.step(S, ch, inp, st, env, dt); S.events.forEach((e) => { if (e.type === 'thud') r.thuds.push(e); }); S.events.length = 0;
    for (const k of ['head', 'chest', 'root']) { if (!p[k].every(isFinite)) r.nan = true; r.jump = Math.max(r.jump, len(sub(p[k], last[k])) / dt); } last = p; if (!S.fall) { if (i > 200) break; continue; } r.fell = true;
    for (const [a, b, l] of S.fall.B) r.stretch = Math.max(r.stretch, Math.abs(len(sub(S.fall.P[a].p, S.fall.P[b].p)) - l)); for (const q of S.fall.P) r.deep = Math.max(r.deep, env.terrain(q.p[0], q.p[2]) + q.r - q.p[1]);
    if (i > 12) p.legs.forEach((l) => { const t = unit(sub(l.knee, l.hip)), s = unit(sub(l.ankle, l.knee)), c = cross(s, t), side = unit(sub(p.legs[0].hip, p.legs[1].hip)); if (len(c) > 0.35) r.back = Math.max(r.back, -dot(unit(c), side)); });
    if (S.fall.asleep) { r.rest = i * dt; break; }
  }
  r.S = S; r.ch = ch; r.env = env; r.far = [S.px - x0, S.pz - z0]; return r;
}
ok(go({ push: [-30, 0, 0] }).said === 'sways' && !go({ push: [-30, 0, 0] }).fell, 'a nudge of 30 N s: he sways'); { const r = go({ push: [-80, 0, 0] }); ok(r.said === 'steps' && !r.fell, 'a shove of 80 N s: he takes a few steps and stays up'); }
{ const r = go({ push: [-150, 0, 0] }); ok(r.said === 'staggers' && r.fell, '150 N s: he staggers, and falls'); }
const all = []; for (const v of [0, 1.4, 3.2]) for (const J of [180, 240, 320]) for (let a = 0; a < 8; a++) all.push(Object.assign(go({ v, push: [J * Math.cos(a * Math.PI / 4), 0, J * Math.sin(a * Math.PI / 4)], at: ['chest', 'hips', 'chest', 'head'][a % 4], seed: 1 + a }), { v, J, a }));
const top = (k) => Math.max(...all.map((r) => r[k] || 0)); ok(all.every((r) => r.fell && !r.nan), all.length + ' pushes from all sides, standing, walking and running: all go down'); ok(top('stretch') < 0.012, `no bone stretches by more than ${(1000 * top('stretch')).toFixed(1)} mm`); ok(top('deep') < 2e-6, `nothing goes into the ground (${(1e6 * top('deep')).toFixed(1)} thousandths of a millimetre; one is taken for touching)`);
ok(top('back') < 0.92, `no knee is bent the wrong way for good (${top('back').toFixed(2)})`); ok(all.every((r) => r.rest != null), `all come to rest, half of them within ${all.map((r) => r.rest).sort((x, y) => x - y)[all.length >> 1].toFixed(1)} s, the last after ${top('rest').toFixed(1)} s`); ok(top('jump') < 14, `no part of the trunk or head is thrown faster than ${top('jump').toFixed(1)} m/s`);
{ const s = all.filter((r) => r.v === 0), w = s.filter((r) => r.far[0] * Math.cos(r.a * Math.PI / 4) + r.far[1] * Math.sin(r.a * Math.PI / 4) > 0.15); ok(w.length === s.length, `pushed while standing, he ends up the way he was pushed (${w.length} of ${s.length})`); }
{ const first = {}; all.forEach((r) => { const e = r.thuds.find((q) => q.part !== 'foot'); if (e) first[e.part] = (first[e.part] || 0) + 1; }); ok((first.hand || 0) + (first.knee || 0) + (first.hip || 0) > 0.6 * all.length, 'most catch themselves on hands, knees or hips first: ' + JSON.stringify(first)); }
{ const f = (o) => { const r = go({ push: [-220, 0, 0], out: o, seed: 4 }); return Math.max(0, ...r.thuds.filter((q) => q.part === 'head').map((q) => q.hard)); }; ok(f(true) > f(false), `knocked out his head hits harder (${f(true).toFixed(1)} against ${f(false).toFixed(1)} m/s)`); }
{ const r = go({ who: 'soldier', kit: 'rifle', v: 1.4, push: [-240, 0, 0] }), w = r.S.pose.props[0]; ok(w && w.o[1] < 0.12 && w.muzzle[1] < 0.12 && r.thuds.some((e) => e.part === 'gun'), 'a rifle is let go of and lies on the ground'); }
{ const hill = (x) => 0.25 * Math.sin(0.8 * x), r = go({ v: 1.4, push: [-220, 0, 60], land: hill }); ok(r.rest != null && r.deep < 2e-6 && !r.nan, 'on a slope too'); }
{ const r = go({ push: [-260, 0, 0] }), S = r.S; M.stand(S, r.ch, r.env); let nan = false; for (let i = 0; i < 240; i++) { const p = M.step(S, r.ch, { speed: 1.3 }, st, r.env, dt); if (!p.head.every(isFinite)) nan = true; } ok(!nan && S.mode === 'ground' && S.pose.root[1] > 0.8 && S.v > 1, 'and afterwards he can stand and walk again'); }
{ const a = go({ push: [-260, 0, 0] }), b = go({ push: [-260, 0, 0] }); ok(a.S.pose.head.join() === b.S.pose.head.join(), 'the same push gives the same fall'); }
console.log(bad ? 'knock: ' + bad + ' FAILED' : 'knock: all passed'); process.exit(bad ? 1 : 0);
