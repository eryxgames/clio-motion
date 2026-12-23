// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Getting up again (js/rise.js): from any fall he gets on his feet, by sitting up or by hands and knees; no bone stretches,
   nothing goes through the ground, what he leans on does not slide, his weight is over what carries it, nothing jumps when he
   is handed back to the core; he turns the way he is asked to, walks on, and takes back what he dropped.
     node js/test/rise_test.js                                                                                              */
'use strict';
const M = require('../core.js'), Fall = require('../fall.js')(M), Rise = require('../rise.js')(M), dt = 1 / 120, st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }; let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(...a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mid = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
// how far a point lies outside the flat hull of some others
function outside(p, pts) {
  if (!pts.length) return 9; let best = 9, inn = false; const n = pts.length; for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const a = pts[i], b = pts[j], d = [b[0] - a[0], b[2] - a[2]], l = d[0] * d[0] + d[1] * d[1], t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[2] - a[2]) * d[1]) / l)) : 0; best = Math.min(best, Math.hypot(p[0] - a[0] - t * d[0], p[2] - a[2] - t * d[1])); }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) { const s = (a, b) => (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]), x = s(pts[i], pts[j]), y = s(pts[j], pts[k]), z = s(pts[k], pts[i]); if (x >= 0 && y >= 0 && z >= 0 || x <= 0 && y <= 0 && z <= 0) inn = true; } return inn ? 0 : best;
}
function go(o) {
  const ch = M.CHARACTERS[o.who || 'person'], env = { terrain: o.land || (() => 0) }, S = M.createState(ch, env), r = { stretch: 0, deep: 0, slide: 0, trunk: 0, limb: 0, jump: 0, out: [], nan: false, up: false, sets: {} }; M.setSeed(S, o.seed || 3);
  const inp = { speed: o.v || 0, kit: o.kit || 'hands', armed: !!o.kit }; for (let i = 0; i < 300; i++) { M.step(S, ch, inp, st, env, dt); S.events.length = 0; } const g = ch.L / 0.92;
  Fall.knock(S, ch, env, { push: o.push, at: o.at, out: o.out, up: o.up == null ? 0.5 : o.up, rise: o.rise }); let last = null, was = '', t = 0, at = {}; r.S = S; r.ch = ch; r.env = env; if (o.then != null) inp.speed = o.then;
  for (let i = 0; i < (o.long || 2400); i++) {
    const p = M.step(S, ch, inp, st, env, dt), m = S.mode; t += dt; if (o.each) o.each(S, ch, env, t);
    S.events.forEach((e) => { if (e.type === 'rise') { r.way = e.way; r.from = t; } if (e.type === 'up') { r.up = true; r.took = t - r.from; r.h = S.h; } if (e.type === 'set') r.sets[e.part] = (r.sets[e.part] || 0) + 1; if (e.type === 'fetched') (r.back = r.back || []).push(e.kind); }); S.events.length = 0;
    if (!p.head.every(isFinite)) r.nan = true;
    if (last && (m === 'rise' || was === 'rise')) {
      for (const k of ['root', 'chest', 'head']) r.trunk = Math.max(r.trunk, len(sub(p[k], last[k])) / dt / g); if (m !== was && was === 'rise') r.jump = Math.max(r.jump, len(sub(p.head, last.head)), len(sub(p.root, last.root)), ...p.legs.map((l, q) => len(sub(l.ankle, last.legs[q].ankle))), ...p.arms.map((l, q) => len(sub(l.hand, last.arms[q].hand))));
      p.legs.forEach((l, q) => { r.stretch = Math.max(r.stretch, Math.abs(len(sub(l.knee, l.hip)) - ch.legs[q].upper), Math.abs(len(sub(l.ankle, l.knee)) - ch.legs[q].lower)); for (const k of ['knee', 'ankle']) { r.limb = Math.max(r.limb, len(sub(l[k], last.legs[q][k])) / dt / g); r.deep = Math.max(r.deep, env.terrain(l[k][0], l[k][2]) + 0.04 * g - l[k][1]); } });
      p.arms.forEach((l, q) => { for (const k of ['elbow', 'hand']) { r.limb = Math.max(r.limb, len(sub(l[k], last.arms[q][k])) / dt / g); r.deep = Math.max(r.deep, env.terrain(l[k][0], l[k][2]) + 0.02 * g - l[k][1]); } });
    }
    if (m === 'rise') {
      const F = S.fall, R = F.up; if (!R) continue; R.pins.forEach((n, j) => { if (R.t < n[1] + 0.02 || R.t > Math.min(n[2], R.go) - 0.02) { delete at[j]; return; } const q = F.P[n[0]].p; if (!at[j]) at[j] = q.slice(); r.slide = Math.max(r.slide, len(sub(q, at[j]))); });
      if (R.t > (R.way === 'sit' ? 1.6 : 1.4) && R.t < R.go) { const c = [0, 0, 0]; let w = 0; F.P.forEach((q) => { w += q.m; c[0] += q.m * q.p[0]; c[2] += q.m * q.p[2]; }); c[0] /= w; c[2] /= w; const s = []; F.P.forEach((q, k) => { if (q.p[1] - env.terrain(q.p[0], q.p[2]) < q.r + 0.045 * g) s.push(q.p); if (k > 11 && k < 14 && q.p[1] - env.terrain(q.p[0], q.p[2]) < 0.13 * g) s.push(sub(q.p, [0.05 * (F.P[k + 2].p[0] - q.p[0]), 0, 0.05 * (F.P[k + 2].p[2] - q.p[2])])); }); r.out.push(outside(c, s) / g); }
    }
    last = p; was = m; if (r.up && !o.stay && !S.lost && t > r.from + r.took + 0.5) break;
  }
  r.v = S.v; r.lost = S.lost; return r;
}
const all = []; for (const v of [0, 1.4, 3.2]) for (const J of [180, 240, 320]) for (let a = 0; a < 8; a++) all.push(Object.assign(go({ v, then: 0, push: [J * Math.cos(a * Math.PI / 4), 0, J * Math.sin(a * Math.PI / 4)], at: ['chest', 'hips', 'chest', 'head'][a % 4], seed: 1 + a }), { v, J, a }));
const top = (k) => Math.max(...all.map((r) => r[k] || 0)), sit = all.filter((r) => r.way === 'sit'), kn = all.filter((r) => r.way === 'knees');
ok(all.every((r) => r.up && !r.nan && r.S.mode === 'ground' && r.S.pose.root[1] > 0.85 * r.ch.L), `${all.length} falls: he gets up from every one, ${sit.length} times by sitting up, ${kn.length} times by hands and knees`);
ok(mid(all.map((r) => r.took)) > 2.6 && top('took') < 4.6, `it takes him ${Math.min(...all.map((r) => r.took)).toFixed(1)} to ${top('took').toFixed(1)} s, half of them within ${mid(all.map((r) => r.took)).toFixed(1)} s (measured on people: 3.7 s from lying to walking away)`);
ok(top('stretch') < 0.010, `no bone stretches by more than ${(1000 * top('stretch')).toFixed(1)} mm`); ok(top('deep') < 0.012, `no joint goes more than ${(1000 * top('deep')).toFixed(1)} mm further down than it may`);
ok(top('slide') < 0.03, `a hand, knee or foot he leans on slides by no more than ${(1000 * top('slide')).toFixed(0)} mm`); ok(top('trunk') < 3.6 && top('limb') < 9, `the trunk moves at up to ${top('trunk').toFixed(1)} m/s, a limb at up to ${top('limb').toFixed(1)} m/s`);
ok(top('jump') < 0.02, `nothing jumps by more than ${(1000 * top('jump')).toFixed(0)} mm when he stands again`); { const o = [].concat(...all.map((r) => r.out)).sort((x, y) => x - y); ok(o[Math.floor(0.95 * o.length)] < 0.12, `his weight is over what he stands on, or on its way there: 19 times in 20 less than ${(100 * o[Math.floor(0.95 * o.length)]).toFixed(0)} cm outside it, half of the time ${(100 * mid(o)).toFixed(0)} cm`); }
ok(all.every((r) => r.sets.hand >= 1 && r.sets.foot >= 1) && kn.every((r) => r.sets.knee === 2), 'every support he takes is told: hands, knees, feet');
{ const r = go({ push: [-240, 0, 0], then: 1.4, stay: true, long: 1500 }); ok(r.up && r.v > 1.2, `told to walk, he walks on (${r.v.toFixed(1)} m/s)`); }
for (const [n, p] of [['the back', -240], ['the front', 240]]) { const e = []; for (const to of [0, Math.PI]) { const r = go({ push: [p, 0, 0], rise: { to } }); e.push(Math.abs(wrap(r.h - to))); } ok((n === 'the back' ? Math.max(...e) : e[0]) < 0.8, `from ${n} he comes up facing forward or back, as he is asked (${e.map((x) => (57.3 * x).toFixed(0)).join('° and ')}° off)`); }
{ const a = go({ push: [-240, 0, 0], rise: { pace: 1 } }), b = go({ push: [-240, 0, 0], rise: { pace: 0.5 } }); ok(b.took / a.took > 1.9 && b.took / a.took < 2.1, `hurt, he takes twice as long (${b.took.toFixed(1)} s)`); }
{ let hit = false; const r = go({ push: [-240, 0, 0], long: 3000, each: (S, ch, env, t) => { if (!hit && S.mode === 'rise' && S.fall.up.t > 1.5) { hit = true; Fall.knock(S, ch, env, { push: [0, 0, 200], up: 0.5 }); } } }); ok(hit && r.up && !r.nan && r.S.mode === 'ground', 'pushed over while getting up, he falls and gets up again'); }
{ const hill = (x, z) => 0.25 * Math.sin(0.8 * x) + 0.1 * Math.sin(1.1 * (z || 0)), steps = (x) => 0.16 * Math.floor(x / 0.30), rs = [], ss = []; for (let a = 0; a < 8; a++) { const push = [230 * Math.cos(a * Math.PI / 4), 0, 230 * Math.sin(a * Math.PI / 4)]; rs.push(go({ push, land: hill, seed: a + 1 })); ss.push(go({ push, land: steps, seed: a + 1 })); }
  ok(rs.every((r) => r.up && !r.nan && r.stretch < 0.02 && r.deep < 0.03), `on hills too (bones ${(1000 * Math.max(...rs.map((r) => r.stretch))).toFixed(0)} mm, ground ${(1000 * Math.max(...rs.map((r) => r.deep))).toFixed(0)} mm)`); ok(ss.every((r) => r.up && !r.nan), `and on stairs (bones ${(1000 * Math.max(...ss.map((r) => r.stretch))).toFixed(0)} mm)`); }
{ const r = go({ who: 'soldier', kit: 'rifle', push: [-240, 0, 0], long: 3000 }), p = r.S.pose.props; ok(r.up && r.back && r.back.join() === 'rifle' && !r.lost && p.length === 1 && len(sub(p[0].grip, r.S.pose.arms[0].hand)) < 0.12, 'he goes back for the rifle he dropped and has it in his hands again'); }
{ const r = go({ who: 'soldier', kit: 'sword', push: [230, 0, 60], long: 4000 }); ok(r.up && r.back && r.back.join() === 'sword,shield' && !r.lost, 'and for the sword, and then for the shield'); }
{ const r = go({ who: 'soldier', kit: 'rifle', push: [-240, 0, 0], rise: { fetch: false }, stay: true, long: 1500 }); ok(r.up && r.lost && r.lost.length === 1 && r.S.pose.props.length === 1 && r.S.pose.props[0].o[1] < 0.15, 'told not to, he leaves it where it lies'); }
{ const f = () => go({ push: [-240, 0, 30] }).S.pose.head.join(); ok(f() === f(), 'the same fall gives the same way up'); }
{ const who = Object.keys(M.CHARACTERS).filter((k) => M.CHARACTERS[k].human), rs = who.map((k) => go({ who: k, push: [-240, 0, 60], long: 4000 })); ok(rs.every((r) => r.up && !r.nan && r.stretch < 0.012), `${who.length} kinds of people do it`); }
console.log(bad ? 'rise: ' + bad + ' FAILED' : 'rise: all passed'); process.exit(bad ? 1 : 0);
