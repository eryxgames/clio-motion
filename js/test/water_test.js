// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// Water: wading costs speed, a swimmer comes off its feet where the water is deep enough and is held up by the water it
// pushes aside, goes under when it comes in from a height and comes back up, stands again where the bottom rises; and a
// fish, whose tail beats once for a fixed stretch of water.
const M = require('../core.js');
const st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 };
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL ' + msg); } }
function fin(o) { if (typeof o === 'number') return isFinite(o); if (o && typeof o === 'object') { for (const k in o) if (!fin(o[k])) return false; } return true; }
// a pond: a bank at 0.3, a slope from x = 4 down to 2.4 m under the water at x = 12, flat to 22, up again to 30
const pond = x => x < 4 ? 0.3 : x < 12 ? 0.3 - 2.7 * (x - 4) / 8 : x < 22 ? -2.4 : x < 30 ? -2.4 + 2.7 * (x - 22) / 8 : 0.3;
function go(id, terr, script, secs, o) {
  o = o || {};
  const hz = o.hz || 120, ch = M.CHARACTERS[id], env = { terrain: terr }; if (o.water !== null) env.water = o.water || (() => 0);
  const S = M.createState(ch, env), inp = { speed: 0 }, r = { ev: [], E: {}, bad: false, S: S, log: [], low: 9, headLow: 9, modes: [], vmaxSwim: 0 }; let at = 0;
  if (o.at) M.place(S, ch, env, o.at[0], 0, o.at[1] || 0);
  for (let i = 0; i < Math.round(secs * hz); i++) {
    const t = i / hz, once = {};
    while (at < script.length && script[at][0] <= t + 1e-9) { const e = script[at++][1]; Object.assign(e.jump || e.dart || e.bite || e.die ? once : inp, e); }
    const p = M.step(S, ch, Object.assign({}, inp, once), st, env, 1 / hz);
    if (!fin(p)) r.bad = true;
    for (const e of S.events) if (e.type !== 'land') { r.ev.push(e.type); (r.E[e.type] = r.E[e.type] || []).push(Object.assign({ t: t, sx: S.px }, e)); }
    S.events.length = 0;
    if (r.modes[r.modes.length - 1] !== S.mode) r.modes.push(S.mode);
    if (o.each) o.each(t, S, p, r);
    r.p = p;
  }
  return r;
}
// --- wading: the deeper the slower; a jump goes out of the legs; those that do not swim walk on the bottom
{ const flat = d => (x => -d); let prev = 99, mono = true; const rows = [];
  for (const d of [0, 0.1, 0.3, 0.6, 0.9, 1.1]) { const r = go('person', flat(d), [[0, { speed: 5 }]], 6), v = r.S.v; rows.push(d + ':' + v.toFixed(2)); if (v > prev + 1e-6) mono = false; prev = v; ok(r.S.mode === 'ground' && !r.bad, 'on its feet in ' + d + ' m'); }
  ok(mono && prev < 1.0 && prev > 0.4, 'a person flat out, by depth of water: ' + rows.join(' ') + ' m/s');
  const top = d => { let t = 0; go('person', flat(d), [[1, { jump: true }]], 3, { each: (tt, S, p) => { t = Math.max(t, p.root[1]); } }); return t + d - 0.89; };
  ok(Math.abs(top(0) - 0.414) < 0.003 && top(0.8) < 0.22 && top(0.8) > 0.05, 'a jump is ' + top(0).toFixed(2) + ' m on dry ground and ' + top(0.8).toFixed(2) + ' m out of 0.8 m of water');
  const m = go('mech', x => -4, [[0, { speed: 3 }]], 6); ok(m.S.mode === 'ground' && m.S.v < 1.2 && m.S.v > 0.3 && Math.abs(m.p.root[1] - (-4 + M.CHARACTERS.mech.rootHeight)) < 0.5, 'a mech does not float: it walks on the bottom, slowly (' + m.S.v.toFixed(2) + ' m/s)');
  const dry = go('person', x => 0, [[0, { speed: 5 }]], 4, { water: null }), none = go('person', x => 0, [[0, { speed: 5 }]], 4, { water: () => null });
  ok(Math.abs(dry.S.v - 5) < 0.01 && Math.abs(none.S.v - 5) < 0.01 && dry.S.px === none.S.px, 'no water, or none here: nothing changes'); }
// --- across a pond: wade, float, swim, stand, walk out
for (const id of ['person', 'woman', 'soldier', 'gunner']) {
  const ch = M.CHARACTERS[id]; let floatAt = null, standAt = null, vs = [], subs = [], heads = 9, tops = [];
  const r = go(id, pond, [[0, { speed: 5 }]], 48, { each: (t, S, p, rr) => {
    if (S.mode === 'swim' && floatAt === null) floatAt = -pond(S.px);
    if (S.mode === 'ground' && floatAt !== null && standAt === null) standAt = -pond(S.px);
    if (S.mode === 'swim' && S.px > 14 && S.px < 20) { vs.push(S.v); subs.push(S.stats.sub); heads = Math.min(heads, p.head[1]); tops.push(p.chest[1]); } } });
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  ok(!r.bad && r.modes.join(' ') === 'ground swim ground' && r.S.px > 31, id + ': over the pond and out the other side (' + r.modes.join(' ') + ', at ' + r.S.px.toFixed(1) + ' m)');
  ok(floatAt > 1.2 && floatAt < 1.4 && standAt < floatAt - 0.05 && standAt > 0.9, id + ' comes off its feet in ' + floatAt.toFixed(2) + ' m and stands again in ' + standAt.toFixed(2) + ' m');
  ok(Math.abs(mean(vs) - ch.swim.v) < 0.05 && Math.max(...vs) - Math.min(...vs) > 0.05 && Math.max(...vs) - Math.min(...vs) < 0.4, id + ' swims at ' + mean(vs).toFixed(2) + ' m/s, faster and slower with each pull (' + Math.min(...vs).toFixed(2) + ' to ' + Math.max(...vs).toFixed(2) + ')');
  ok(heads > 0.03 && mean(subs) > 0.8 && mean(subs) < 0.99 && Math.max(...tops) < 0.15, id + ' lies along the surface: ' + Math.round(100 * mean(subs)) + ' % under, head ' + heads.toFixed(2) + ' m out');
}
// --- held up by the water: left alone a body lighter than water floats with a little out, a heavier one has to work
{ const deep = x => -5;
  for (const id of ['person', 'soldier']) { const ch = M.CHARACTERS[id]; let head = [], sub = [];
    const r = go(id, deep, [], 12, { each: (t, S, p) => { if (t > 8) { head.push(p.head[1]); sub.push(S.stats.sub); } } });
    const hm = head.reduce((a, b) => a + b, 0) / head.length, sm = sub.reduce((a, b) => a + b, 0) / sub.length;
    ok(r.S.mode === 'swim' && r.S.stats.gait === 'Treading water' && hm > 0.03 && hm < 0.3 && Math.max(...head) - Math.min(...head) < 0.08, id + ' treads water upright with its head out (' + hm.toFixed(2) + ' m, ' + Math.round(100 * sm) + ' % under)');
    ok(sm < ch.swim.density && sm > 0.8, id + ': more of it is out than would float by itself (' + sm.toFixed(3) + ' under, ' + ch.swim.density + ' would)'); } }
// --- in from a height: under by its own speed, and up again; the higher the deeper
{ let prev = 0, mono = true; const rows = [];
  for (const h of [1, 3, 6]) { let low = 9, tUp = null, tIn = null; const bank = x => x < 2 ? h : -6;
    const r = go('person', bank, [[0, { speed: 2.5 }]], 9, { each: (t, S, p) => { if (S.mode === 'swim') { if (tIn === null) tIn = t; low = Math.min(low, p.head[1]); if (tUp === null && t > tIn + 0.3 && p.head[1] > 0) tUp = t - tIn; } } });
    rows.push(h + ' m: ' + (-low).toFixed(2) + ' m under, up in ' + (tUp || 0).toFixed(1) + ' s'); if (-low < prev) mono = false; prev = -low;
    ok(r.ev[0] === 'fall' && r.ev.indexOf('splash') > 0 && r.ev.indexOf('impact') < 0 && r.E.splash[0].v > 0.9 * Math.sqrt(2 * 9.81 * (h - 0.5)) && tUp !== null && tUp < 4 && r.S.mode === 'swim' && !r.bad, 'off a ' + h + ' m bank into deep water: ' + r.ev.join(' ')); }
  ok(mono && prev > 0.6 && prev < 4, 'the head goes ' + rows.join('; ')); }
// --- into shallow water: a landing, softer for the water, with a splash
{ const hard = d => { const r = go('person', x => x < 2 ? 3 : -d, [[0, { speed: 2.5 }]], 5); return r; };
  const a = hard(0), b = hard(0.5), c = hard(1.0);
  ok(a.E.impact[0].hard > b.E.impact[0].hard && b.E.impact[0].hard > c.E.impact[0].hard && !a.E.splash && b.E.splash.length === 1 && c.E.splash[0].depth === 1.0, 'three metres down onto ground, into 0.5 m and into 1 m of water: hardness ' + [a, b, c].map(r => r.E.impact[0].hard.toFixed(2)).join(', ')); }
// --- under the surface when asked, and back
{ let low = 9, under = 0; const r = go('person', x => -5, [[0, { speed: 1.2 }], [3, { dive: 2.0 }], [9, { dive: 0 }]], 15, { each: (t, S, p) => { if (t > 6 && t < 9) { low = Math.min(low, p.head[1]); under = Math.max(under, S.stats.sub); } } });
  ok(low < -1.0 && under === 1 && r.p.head[1] > 0 && r.S.stats.gait === 'Swimming' && !r.bad, 'a dive to 2 m takes the head ' + (-low).toFixed(2) + ' m under; let go, it comes back up'); }
// --- steering in the water; a pose that is whole; coarse steps
{ const r = go('person', x => -5, [[0, { speed: 1.4, heading: 1.5 }]], 8); ok(Math.abs(r.S.h - 1.5) < 0.05 && r.S.pz > 3, 'a swimmer turns to a heading and swims that way');
  const p = r.p; ok(p.legs.length === 2 && p.arms.length === 2 && p.swim === true && p.legs.every(l => !l.planted && fin(l.toe)) && Math.abs(Math.hypot(p.chest[0] - p.root[0], p.chest[1] - p.root[1], p.chest[2] - p.root[2]) - 0.5) < 1e-9, 'its pose is a whole body: two legs off the ground, two arms, a back of its own length');
  const c = go('person', pond, [[0, { speed: 5 }]], 48, { hz: 30 }); ok(!c.bad && c.modes.join(' ') === 'ground swim ground' && c.S.px > 31, 'the pond at 30 steps a second: ' + c.modes.join(' ')); }
// --- a fish
for (const id of ['fish', 'shark']) {
  const ch = M.CHARACTERS[id], F = ch.fish, deep = x => -20, rows = []; let strideOK = true, stOK = true, lenOK = true;
  for (const k of [0.25, 0.5, 0.75, 1]) { const r = go(id, deep, [[0, { speed: k * ch.vmax }]], 8), s = r.S.stats, sp = r.p.spine; let L = 0;
    for (let i = 1; i < sp.length; i++) L += Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1], sp[i][2] - sp[i - 1][2]);
    rows.push((r.S.v / ch.L).toFixed(1) + ' L/s ' + s.beat.toFixed(1) + ' Hz St ' + s.St.toFixed(2));
    if (Math.abs(s.stride / ch.L - F.stride) > 0.06) strideOK = false; if (s.St < 0.15 || s.St > 0.4) stOK = false; if (Math.abs(L - ch.L) > 1e-9) lenOK = false;
    ok(!r.bad && Math.abs(r.S.v - k * ch.vmax) < 0.06 * ch.vmax && sp.length === F.n + 1, id + ' at ' + (k * ch.vmax).toFixed(2) + ' m/s'); }
  ok(strideOK && stOK && lenOK, id + ': a beat of the tail for every ' + F.stride + ' of its length, whatever the speed; its body keeps its length (' + rows.join('; ') + ')');
  // holds its depth, goes where it is sent, turns
  const h = go(id, deep, [[0, { speed: 0.4 * ch.vmax, depth: 6 }], [6, { depth: 12 }], [12, { steer: 1 }], [12.5, { steer: 0 }]], 16, { water: () => 0 });
  ok(Math.abs(h.S.y - (-20 + 12)) < 0.3 && h.S.h > 0.7 && h.S.h < 2.2 && Math.abs(h.S.om) < 0.01 && !h.bad, id + ' goes to the depth it is sent to and turns');
  // a dart
  let vTop = 0; const d = go(id, deep, [[0, { speed: 0.3 * ch.vmax }], [3, { dart: true }]], 6, { each: (t, S) => { vTop = Math.max(vTop, S.v); } });
  ok(d.ev.join(' ') === 'dart' && vTop > 1.5 * ch.vmax && vTop < 1.25 * F.burst * ch.vmax && Math.abs(d.S.v - 0.3 * ch.vmax) < 0.1 * ch.vmax, id + ' darts to ' + (vTop / ch.vmax).toFixed(1) + ' times its top speed and settles again');
  // the surface and the bottom keep it in
  const up = go(id, x => -3, [[0, { speed: 0.5 * ch.vmax, depth: 50 }]], 8), dn = go(id, x => -3, [[0, { speed: 0.5 * ch.vmax, depth: 0 }]], 8);
  ok(up.S.y < 0 && up.S.y > -0.5 * F.deep * ch.L - 0.02 && dn.S.y > -3 && dn.S.y < -3 + 0.5 * F.deep * ch.L + 0.02, id + ' stays between the bottom and the surface');
  // no water given: water everywhere. Too shallow: aground, on its side, flapping
  const nw = go(id, deep, [[0, { speed: ch.vmax }]], 5, { water: null }); ok(Math.abs(nw.S.v - ch.vmax) < 0.1 * ch.vmax && nw.S.stats.gait === 'Swimming', id + ' with no water given swims as in water everywhere');
  const sh = go(id, x => x < 3 * ch.L ? -3 : -0.3 * F.deep * ch.L, [[0, { speed: 0.5 * ch.vmax }]], 10);
  ok(sh.S.stats.gait === 'Stranded' && Math.abs(sh.p.roll) > 1.2 && sh.S.v < 0.1 * ch.vmax && sh.p.swim === false && !sh.bad, id + ' run aground lies on its side (' + sh.S.stats.gait + ', rolled ' + sh.p.roll.toFixed(2) + ')');
  // a bite, and the end
  const b = go(id, x => -3, [[0, { speed: 1 }], [2, { bite: {} }], [4, { die: {} }]], 18, { water: () => 0 });
  ok(b.ev.join(' ') === 'bite die' && b.S.stats.gait === 'Dead' && Math.abs(Math.abs(b.p.roll) - Math.PI) < 0.1 && b.S.y > -0.6 * F.deep * ch.L && b.S.v < 0.05, id + ': a bite; dead, it turns belly up and comes to the surface');
  ok(M.CHARACTERS[id].legs.length === 0 && go(id, deep, [[0, { speed: 1 }], [1, { jump: true }]], 3).ev.length === 0, id + ' has no legs and does not jump');
}
// knocked down in deep water: the body does not fall through it as through air. A lighter one comes up and floats, a heavier one goes down slowly
for (const id of ['person', 'gunner']) {
  const ch = M.CHARACTERS[id], env = { terrain: () => -4, water: () => 0 }, S = M.createState(ch, env), ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 }; let y2 = 0, yEnd = 0, p;
  for (let i = 0; i < 120 * 16; i++) { p = M.step(S, ch, { speed: 1, die: i === 480 ? { impulse: [-1, 0.5] } : null }, ST, env, 1 / 120); S.events.length = 0; if (i === 480 + 240) y2 = p.root[1]; }
  yEnd = p.root[1];
  ok(S.mode === 'ragdoll' && y2 > -1 && (ch.swim.density < 1 ? yEnd > -0.25 : yEnd < y2 - 0.2 && yEnd > -4), id + ' knocked down in deep water is ' + (-y2).toFixed(2) + ' m under after 2 s, and after 12 s ' + (ch.swim.density < 1 ? 'floats at ' : 'has sunk to ') + (-yEnd).toFixed(2) + ' m');
}
console.log(fails ? fails + ' FAILED' : 'water: all passed');
process.exit(fails ? 1 : 0);
