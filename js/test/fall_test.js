// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// Edges, drops and faces: walking or running off an edge is a fall on the arc the speed gives; a landing is as hard as
// the fall was long; a face too high to step onto stops the body, in the air or on the ground; a jump is as high at
// 30 steps a second as at 240.
const M = require('../core.js');
const st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 };
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL ' + msg); } }
function fin(o) { if (typeof o === 'number') return isFinite(o); if (o && typeof o === 'object') { for (const k in o) if (!fin(o[k])) return false; } return true; }
const steps = list => (x => { let y = 0; for (const s of list) if (x > s[0]) y += s[1]; return y; });
// script: [[time, input]]; an input with jump is given for one step only
function go(id, terr, script, secs, hz) {
  hz = hz || 120;
  const ch = M.CHARACTERS[id], env = { terrain: terr }, S = M.createState(ch, env), inp = { speed: 0 };
  const r = { ev: [], E: {}, bad: false, under: 0, arc: 0, acc: 0, lowHip: 9, brace: 0, hands: 9, through: 0, top: -9, S: S }; let a0 = null, py = null, pv = null, at = 0;
  for (let i = 0; i < Math.round(secs * hz); i++) {
    const t = i / hz, once = {};
    while (at < script.length && script[at][0] <= t + 1e-9) { const e = script[at++][1]; Object.assign(e.jump ? once : inp, e); }
    const p = M.step(S, ch, Object.assign({}, inp, once), st, env, 1 / hz);
    if (!fin(p)) r.bad = true;
    for (const e of S.events) if (e.type !== 'land') { r.ev.push(e.type); (r.E[e.type] = r.E[e.type] || []).push(Object.assign({ t: t, sx: S.x }, e)); }
    S.events.length = 0;
    const air = S.jump && S.jump.stage === 'air', gy = terr(S.x);
    if (air) { if (!a0) a0 = { t: t, y: S.jump.y, vy: S.jump.vy }; else { const d = t - a0.t; r.arc = Math.max(r.arc, Math.abs(S.jump.y - (a0.y + a0.vy * d - 0.5 * M.G * d * d))); } } else a0 = null;
    p.legs.forEach(l => { r.under = Math.max(r.under, terr(l.ball[0]) - l.ball[1]); if (!air && !l.planted) return; });
    if (!air) { r.lowHip = Math.min(r.lowHip, p.root[1] - gy); p.legs.forEach(l => { if (l.planted) r.through = Math.max(r.through, l.ball[1] - terr(l.ball[0])); }); }
    if (py != null) { const v = (p.root[1] - py) * hz; if (pv != null) r.acc = Math.max(r.acc, Math.abs(v - pv) * hz / M.G); pv = v; } py = p.root[1];
    r.brace = Math.max(r.brace, S.brace.x); r.top = Math.max(r.top, p.root[1]);
    if (S.brace.x > 0.3 && p.arms) r.hands = Math.min(r.hands, Math.min(p.arms[0].hand[1], p.arms[1].hand[1]) - gy);
    r.p = p;
  }
  return r;
}
const L = 0.92;
// walking off a drop: a fall, straight down on the arc, a landing that says how hard
{ const r = go('soldier', steps([[3, -1.5]]), [[0, { speed: 1.4 }]], 6), f = r.E.fall && r.E.fall[0], im = r.E.impact && r.E.impact[0];
  ok(!r.bad && r.ev.join(' ') === 'fall impact', 'off a 1.5 m drop: ' + r.ev.join(' '));
  ok(f && f.sx > 2.95 && f.sx < 3.05, 'the fall begins as the body passes the edge (at ' + (f && f.sx.toFixed(3)) + ' m)');
  ok(im && Math.abs(im.drop - 1.5) < 0.09 && Math.abs(im.v - Math.sqrt(2 * M.G * im.drop)) < 0.05 && im.hard > 0.3 && im.hard < 0.7, 'it lands at the speed of that fall (' + im.v.toFixed(2) + ' m/s, hardness ' + im.hard.toFixed(2) + ')');
  ok(r.arc < 1e-12, 'the hips keep to the arc in the air (' + r.arc.toExponential(1) + ' m off)');
  ok(Math.abs((im.sx - f.sx) - 1.4 * (im.t - f.t)) < 0.02, 'and carry their speed across (' + (im.sx - f.sx).toFixed(2) + ' m in ' + (im.t - f.t).toFixed(2) + ' s)');
  ok(r.under < 1e-9 && r.through < 0.07, 'no foot goes into the ground, or stands on air (' + r.through.toFixed(3) + ' m at most, settling)');
  ok(r.S.x > 5 && r.S.v > 1.3 && !r.S.jump && Math.abs(r.p.root[1] - (-1.5 + 0.89)) < 0.05, 'and it walks on at the bottom'); }
// a step down is stepped, not fallen
{ const r = go('soldier', steps([[3, -0.3]]), [[0, { speed: 1.4 }]], 5); ok(r.ev.length === 0 && r.acc < 6 && r.S.x > 6, 'a 0.3 m step down is walked (' + r.acc.toFixed(1) + ' g at most at the hips)');
  const u = go('soldier', steps([[3, 0.3]]), [[0, { speed: 1.4 }]], 5); ok(u.ev.length === 0 && u.S.x > 6, 'and a 0.3 m step up'); }
// the longer the fall the harder the landing; a hard one is taken deep, hands out, and stops the body for a moment
{ let prev = -1, mono = true; const rows = [];
  for (const h of [0.6, 1.0, 1.5, 2.2, 3.0, 4.0]) { const r = go('soldier', steps([[3, -h]]), [[0, { speed: 2.5 }]], 5), im = r.E.impact[0]; rows.push(h + ':' + im.hard.toFixed(2)); if (im.hard < prev - 1e-9) mono = false; prev = im.hard;
    if (h === 0.6) ok(im.hard === 0 && r.brace < 0.01 && r.lowHip > 0.6, 'a short drop is nothing (hips no lower than ' + r.lowHip.toFixed(2) + ' m)');
    if (h === 3.0) { const pr = go('person', steps([[3, -h]]), [[0, { speed: 2.5 }]], 5); ok(im.hard > 0.95 && r.brace > 0.8 && r.lowHip < 0.58 && pr.hands < 0.45 && pr.lowHip < 0.58, 'three metres is taken deep (hips ' + r.lowHip.toFixed(2) + ' m), free hands down to ' + pr.hands.toFixed(2) + ' m');
      const still = go('soldier', steps([[3, -h]]), [[0, { speed: 2.5 }]], im.t + 0.45); ok(still.S.v < 0.8 && r.S.v > 2.4, 'it stops the body (' + still.S.v.toFixed(2) + ' m/s soon after), which then goes on'); }
    ok(r.under < 1e-9 && !r.bad, h + ' m: clean'); }
  ok(mono, 'hardness by height ' + rows.join(' ')); }
// running off: the same fall, further out
{ const r = go('soldier', steps([[6, -2]]), [[0, { speed: 5 }]], 5), f = r.E.fall[0], im = r.E.impact[0];
  ok(im.sx - f.sx > 2.9 && im.sx - f.sx < 3.4 && r.arc < 1e-12, 'run off a 2 m drop at 5 m/s: down ' + (im.sx - f.sx).toFixed(2) + ' m out'); }
// a jump: as high as the body's own, at any step length; part of it when asked
{ const tops = [30, 60, 120, 240].map(hz => go('soldier', x => 0, [[0.5, { jump: true }]], 3, hz).top - 0.89);
  ok(tops.every(t => Math.abs(t - 0.45 * L) < 0.002), 'a jump is ' + tops.map(t => t.toFixed(4)).join(' ') + ' m high at 30, 60, 120 and 240 steps a second');
  const half = go('soldier', x => 0, [[0.5, { jump: 0.5 }]], 3).top - 0.89, low = go('soldier', x => 0, [[0.5, { jump: 0.01 }]], 3).top - 0.89;
  ok(Math.abs(half - 0.5 * 0.45 * L) < 0.002 && Math.abs(low - 0.3 * 0.45 * L) < 0.002, 'half a jump is half as high (' + half.toFixed(3) + ' m), and the least is three tenths');
  const r = go('soldier', x => 0, [[0, { speed: 5 }], [1.6, { jump: true }]], 4), j = r.E.jump[0], im = r.E.impact[0];
  ok(r.arc < 1e-12 && Math.abs((im.sx - j.sx) - 5 * (im.t - j.t)) < 0.05 && im.sx - j.sx > 2.6, 'a running jump covers ' + (im.sx - j.sx).toFixed(2) + ' m');
  ok(r.acc < 20 && im.hard === 0, 'and comes down without a jolt (' + r.acc.toFixed(1) + ' g at most)'); }
// over a gap, and into one
{ const gap = steps([[6, -4], [8.2, 4]]);
  const o = go('soldier', gap, [[0, { speed: 5.5 }], [1.44, { jump: true }]], 4); ok(o.ev.join(' ') === 'jump impact' && o.S.x > 12 && o.E.jump[0].sx < 6 && o.E.impact[0].sx > 8.2, 'a 2.2 m gap is jumped (off at ' + o.E.jump[0].sx.toFixed(2) + ', down at ' + o.E.impact[0].sx.toFixed(2) + ')');
  const i = go('soldier', gap, [[0, { speed: 2 }]], 6); ok(i.ev[0] === 'fall' && i.E.impact[0].drop > 3.9 && i.S.x < 8.2 && i.under < 1e-9 && i.E.bump.length === 1, 'walked into, it is fallen into; the far wall is not walked through (' + i.ev.join(' ') + ')'); }
// up onto a step in a jump; into a face that is too high
{ const u = go('soldier', steps([[5, 0.4]]), [[0, { speed: 4 }], [1.2, { jump: true }]], 4); ok(u.ev.join(' ') === 'jump impact' && u.S.x > 9 && Math.abs(u.p.root[1] - 1.29) < 0.15 && u.under < 1e-9, 'a jump up onto a 0.4 m step (' + u.ev.join(' ') + ')');
  const f = go('soldier', steps([[5, 1.6]]), [[0, { speed: 4 }], [0.85, { jump: true }]], 4), b = f.E.bump && f.E.bump[0];
  ok(b && Math.abs(b.x - 5) < 0.001 && b.y === 1.6 && f.S.x < 5 && f.S.x > 4.6 && f.under < 1e-9 && f.through < 0.07 && f.ev.join(' ') === 'jump bump impact', 'a 1.6 m face stops it in the air, and it comes down at its foot (' + f.ev.join(' ') + ')');
  ok(f.ev.filter(e => e === 'fall').length === 0 && !f.S.jump && f.S.v === 0, 'and stays there, not walking through');
  const w = go('soldier', steps([[5, 1.6]]), [[0, { speed: 1.4 }]], 6), wb = w.E.bump && w.E.bump[0]; ok(wb && w.E.bump.length === 1 && Math.abs(wb.x - 5) < 0.001 && w.S.x < 5 && w.ev.join(' ') === 'bump', 'walked into, it stops the body too, with one bump (' + w.ev.join(' ') + ')');
  // the bump says where the edge is: a game can catch it
  const ch = M.CHARACTERS.soldier, terr = steps([[5, 1.9]]), env = { terrain: terr }, S = M.createState(ch, env); let grabbed = false, topped = false;
  for (let i = 0; i < 120 * 7; i++) { const t = i / 120, inp = { speed: t < 3 || topped ? 3 : 0 }; if (i === 150) inp.jump = true; if (grabbed && !topped && S.mode === 'ledge') inp.climb = true;
    M.step(S, ch, inp, st, env, 1 / 120);
    for (const e of S.events) { if (e.type === 'bump' && !grabbed && e.over < 1.75) grabbed = M.grabLedge(S, ch, env, [e.x, e.y, e.z]); if (e.type === 'top') topped = true; } S.events.length = 0; }
  ok(grabbed && topped && S.mode === 'ground' && S.x > 5.5 && Math.abs(S.pose.root[1] - (1.9 + 0.89)) < 0.15, 'jumped at, a 1.9 m edge is caught from the bump and climbed (' + S.mode + ' at ' + S.x.toFixed(2) + ')'); }
// stairs are climbed at any pace, a stride a step or two: the body ends up on top of them, not inside
{ const flight = steps([3, 4, 5, 6, 7, 8, 9, 10].map(x => [x, 0.25]));
  for (const v of [1.2, 2.5, 4.7, 6.5]) { const r = go('soldier', flight, [[0, { speed: v }]], 16 / v + 2); ok(r.ev.length === 0 && r.S.x > 12 && Math.abs(r.S.gRef.x - 2) < 0.02 && r.under < 1e-9 && r.lowHip > 0.5, 'eight stairs at ' + v + ' m/s: on top at the end (' + r.ev.join(' ') + ', ' + (r.S.gRef.x - 2).toFixed(2) + ' m off)'); }
  const q = go('quad', steps([3, 4, 5, 6, 7, 8].map(x => [x, 0.2])), [[0, { speed: 3 }]], 6); ok(q.ev.length === 0 && Math.abs(q.S.gRef.x - 1.2) < 0.02 && q.under < 1e-9, 'a quadruped up six stairs');
  const d = go('soldier', steps([3, 4, 5, 6, 7, 8].map(x => [x, -0.25])), [[0, { speed: 4.7 }]], 5), w = go('soldier', steps([3, 4, 5, 6, 7, 8].map(x => [x, -0.25])), [[0, { speed: 1.2 }]], 9);
  ok(Math.abs(d.S.gRef.x + 1.5) < 0.02 && (d.E.impact || []).every(e => e.hard === 0 && e.drop < 0.8) && d.under < 1e-9, 'and down them at a run: two at a time, in short drops that are nothing (' + d.ev.join(' ') + ')');
  ok(w.ev.length === 0 && Math.abs(w.S.gRef.x + 1.5) < 0.02 && w.acc < 10, 'or at a walk, a step at a time (' + (w.ev.join(' ') || 'no fall') + ', ' + w.acc.toFixed(1) + ' g at most)'); }
// four legs, and heavy ones
{ const q = go('quad', steps([[3, -1.2]]), [[0, { speed: 2 }]], 5); ok(q.ev.join(' ') === 'fall impact' && q.under < 1e-9 && q.lowHip > 0.25 && q.S.x > 5 && !q.bad, 'a quadruped goes off a 1.2 m drop when its hind feet do (' + q.E.fall[0].sx.toFixed(2) + ' m)');
  const h = go('horse', steps([[6, -1.0]]), [[0, { speed: 6 }]], 4); ok(h.ev.join(' ') === 'fall impact' && h.E.impact[0].hard === 0 && h.under < 1e-9, 'a horse takes a metre in its stride');
  const m = go('mech', steps([[8, -3]]), [[0, { speed: 3 }]], 7); ok(m.ev.join(' ') === 'fall impact' && m.E.impact[0].hard > 0.3 && m.under < 1e-9 && m.S.x > 12, 'a mech off three metres lands hard and walks on');
  const s = go('spider', steps([[3, -1.5]]), [[0, { speed: 1 }]], 6); ok(!s.bad, 'those that do not jump are as they were: ' + (s.ev.join(' ') || 'no fall')); }
// rough ground is not an edge: nothing falls or bumps on the waves the recorded runs use
{ const waves = (x) => 0.18 * Math.sin(0.55 * x + 0.3) + 0.1 * Math.sin(0.21 * x + 0.37) + 0.05 * Math.sin(1.3 * x + 0.6);
  for (const id of ['soldier', 'quad', 'horse', 'mech', 'raptor']) { const r = go(id, waves, [[0, { speed: M.CHARACTERS[id].vmax * 0.8 }], [3, { jump: true }]], 8); ok(r.ev.filter(e => e === 'fall' || e === 'bump').length === 0 && !r.bad, id + ' over rough ground: ' + r.ev.join(' ')); } }
console.log(fails ? fails + ' FAILED' : 'falls: all passed');
process.exit(fails ? 1 : 0);
