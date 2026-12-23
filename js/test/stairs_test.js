#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* People on stairs: each foot whole on a tread, one tread a step (two when running up), nothing through the steps, no
   stamping; going down makes a body faster than it meant to go, and it carries that on where the stairs end.
     node js/test/stairs_test.js */
const M = require('../core.js'), G = 9.81, RISE = 0.17, DEEP = 0.29, N = 14, dt = 1 / 120;
let bad = 0; function ok(c, m) { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); }
const flight = sg => x => x < 3 ? 0 : sg * RISE * Math.min(Math.floor((x - 3) / DEEP) + 1, N);
function run(who, sg, v, seed, opt) {
  const ch = M.CHARACTERS[who], h = flight(sg), env = { terrain: h }, st = Object.assign({ bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, opt);
  const S = M.createState(ch, env); M.setSeed(S, seed); M.place(S, ch, env, 0.05 * seed, 0, 0);
  const r = { over: 0, lands: 0, one: 0, two: 0, other: 0, falls: 0, under: 0, g: 0, top: 0, v: 0, n: 0, after: 0, stretch: 0 }, last = [null, null], P = [];
  const end = 3 + (N - 1) * DEEP;
  for (let i = 0; i < 120 * 20 && S.x < end + 4; i++) {
    const p = M.step(S, ch, { speed: v, kit: who === 'soldier' ? 'rifle' : 'hands' }, st, env, dt), on = S.x > 3 + DEEP && S.x < end - DEEP;
    if (on) { r.v += S.v; r.n++; r.top = Math.max(r.top, S.v); }
    if (S.x > end) r.after = Math.max(r.after, S.v);
    for (const e of S.events) {
      if (e.type === 'fall') r.falls++;
      if (e.type !== 'land') continue;
      const F = ch.legs[e.leg].foot, k = Math.floor((e.x - 3) / DEEP), a = 3 + k * DEEP, heel = e.x - F.fb - F.hb, toe = e.x + F.toe;
      if (k >= 1 && k < N - 1) {      // on the way down the toes may be a little over the edge, on the way up the heel hangs over it
        r.lands++; if (sg < 0 ? heel < a - 0.01 || toe > a + DEEP + 0.7 * F.toe + 0.005 : toe > a + DEEP + 0.01 || e.x < a + 0.05) r.over++;
        const o = last[1 - e.leg]; if (o != null && o >= 1) { const d = k - o; if (d === 1) r.one++; else if (d === 2) r.two++; else r.other++; }
      }
      last[e.leg] = k;
    }
    S.events.length = 0;
    if (on) p.legs.forEach((l, j) => {
      for (const q of [l.ball, l.toe]) r.under = Math.max(r.under, h(q[0]) - q[1]);
      const A = ch.legs[j], d = Math.hypot(l.ankle[0] - l.hip[0], l.ankle[1] - l.hip[1], l.ankle[2] - l.hip[2]) / (A.upper + A.lower); r.stretch = Math.max(r.stretch, d);
    });
    P.push(p.legs.map(l => l.knee.slice(0, 2))); const m = P.length;
    if (on && m > 3) for (const j of [0, 1]) { const a = P[m - 1][j], b = P[m - 2][j], c = P[m - 3][j]; r.g = Math.max(r.g, Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]) / dt / dt / G); }
  }
  r.v /= r.n; return r;
}
function sum(who, sg, v, opt) {
  const t = { over: 0, lands: 0, one: 0, two: 0, other: 0, falls: 0, under: 0, g: 0, v: 0, after: 0, top: 0, stretch: 0 };
  for (let s = 1; s <= 6; s++) { const r = run(who, sg, v, s, opt); for (const k of ['over', 'lands', 'one', 'two', 'other', 'falls']) t[k] += r[k]; for (const k of ['under', 'g', 'top', 'stretch']) t[k] = Math.max(t[k], r[k]); t.v += r.v / 6; t.after += r.after / 6; }
  return t;
}
const say = t => t.lands + ' steps, ' + t.one + ' of one tread, ' + t.two + ' of two; ' + t.over + ' over an edge; knee at most ' + t.g.toFixed(0) + ' g; ' + t.v.toFixed(2) + ' m/s; ' + (100 * t.under).toFixed(1) + ' cm into a step; leg ' + t.stretch.toFixed(3);
for (const who of ['person', 'woman', 'soldier']) for (const [sg, v] of [[-1, 1.2], [1, 1.2]]) {
  const t = sum(who, sg, v); ok(t.falls === 0 && t.over <= 0.06 * t.lands && t.one >= 0.95 * (t.one + t.two + t.other) && t.g < 80 && t.under < 0.03 && t.stretch < 1.0005, who + (sg < 0 ? ' walks down: ' : ' walks up: ') + say(t));
}
{ const t = sum('person', -1, 2.4); ok(t.falls === 0 && t.g < 80 && t.one > 0.85 * (t.one + t.two + t.other), 'jogs down: ' + say(t)); }
{ const t = sum('person', 1, 3); ok(t.falls === 0 && t.g < 130 && t.under < 0.05 && t.two > 0.8 * (t.one + t.two + t.other), 'runs up two at a time: ' + say(t)); }
{ const t = sum('person', -1, 4); ok(t.falls === 0 && t.g < 110 && t.under < 0.03, 'runs down without falling: ' + say(t)); }
{ const d = sum('person', -1, 1.2), f = (function () { const ch = M.CHARACTERS.person, env = { terrain: () => 0 }, S = M.createState(ch, env); for (let i = 0; i < 1200; i++) M.step(S, ch, { speed: 1.2 }, { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 }, env, dt); return S.v; })();
  ok(d.after > f + 0.04 && d.after < f + 0.4, 'comes off the stairs faster than it walks: ' + d.after.toFixed(2) + ' against ' + f.toFixed(2) + ' m/s'); }
{ const t = sum('person', -1, 1.2, { stairs: 0 }); ok(t.over > 0.1 * t.lands, 'with stairs: 0 the treads are ground like any other: ' + say(t)); }
console.log(bad ? 'stairs: ' + bad + ' FAILED' : 'stairs: all passed'); process.exit(bad ? 1 : 0);
