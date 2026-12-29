// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Work with tools: that the hammer hits the nail and the axe the log, for bodies of all sizes and at 30 steps a second as at 120; that no hand leaves its handle and no tool goes
   through whoever swings it; that a blow is as fast and as frequent as people's; where the earth goes; and what happens when he is called away in the middle of it. */
const M = require('../core.js'), T = require('../tools.js')(M), Fall = require('../fall.js')(M), ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1, weight: 1 }, flat = { terrain: () => 0 }, so = M.CHARACTERS.soldier, pe = M.CHARACTERS.person;
const len = (a) => Math.hypot(a[0], a[1], a[2]), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mad = (a, b, k) => a.map((x, i) => x + b[i] * k), cm = (x) => (100 * x).toFixed(1) + ' cm'; let n = 0, bad = 0; function ok(c, t) { n++; if (!c) { bad++; console.log('FAIL ' + t); } }
const KITS = ['hammer', 'axe', 'pickaxe', 'shovel'], point = (kit, w) => mad(mad(w.o, w.dir, T.TOOLS[kit].at[0]), w.up, T.TOOLS[kit].at[1]);
function put(ch, kit, DT, env, h, o) { env = env || flat; const S = M.createState(ch, env); M.setSeed(S, 3); M.place(S, ch, env, 0, 0, h || 0); for (let i = 0; i < 2.5 / DT; i++) M.step(S, ch, Object.assign({ kit, armed: true }, o), ST, env, DT); S.events.length = 0; return S; }
// how far a rod is from a ball or another rod
const gap = (a, b, p, q) => M.gapOf(a, b, p, q || p).d;
// so long at work: what happened, how far a hand was off, how near the tool came to his head and his trunk
function at(ch, kit, W, secs, DT, env, h) {
  env = env || flat; const S = put(ch, kit, DT, env, h), r = { S, ev: [], off: 0, head: 9, trunk: 9, foot: 0, miss: [], hand: 0 }; let ft = null, ph = null, k = ch.L / 0.92; if (W === 'side') W = T.spot(S, ch, env, true); r.W = W;
  for (let i = 0; i < secs / DT; i++) {
    const p = M.step(S, ch, { kit, armed: true, work: W }, ST, env, DT), w = p.props[0], a = S.act; if (!isFinite(w.o[0] + p.arms[1].hand[1] + p.root[1])) { ok(false, kit + ': not a number'); break; }
    r.off = Math.max(r.off, len(sub(p.arms[0].hand, w.grip))); if (a && a.w >= 1 && w.fore) r.off = Math.max(r.off, len(sub(p.arms[1].hand, w.fore)));
    if (a && a.w >= 1) { const e = [w.magA, w.magB]; r.head = Math.min(r.head, gap(w.o, w.muzzle, p.head) - ch.torso.headR, gap(e[0], e[1], p.head) - ch.torso.headR); const lo = mad(p.root, sub(p.chest, p.root), 0.15), hi = mad(p.root, sub(p.chest, p.root), 0.9); r.trunk = Math.min(r.trunk, gap(w.o, w.muzzle, lo, hi) - 0.10 * k, gap(e[0], e[1], lo, hi) - 0.10 * k); }
    if (a && a.t > 1) { const f = p.legs.map((l) => l.ball.slice()); if (ft) r.foot = Math.max(r.foot, len(sub(f[0], ft[0])) / DT, len(sub(f[1], ft[1])) / DT); ft = f; }
    if (ph) r.hand = Math.max(r.hand, len(sub(p.arms[0].hand, ph)) / DT); ph = p.arms[0].hand.slice();
    S.events.forEach((e) => { if (e.type !== 'work') return; e.t = (i + 1) * DT; r.ev.push(e); if (e.kind === 'hit') { const q = point(kit, w), deep = W && W.deep != null ? W.deep : T.TOOLS[kit].bite, off = sub(q, mad(e.pos, e.dir, deep)); r.miss.push(len(off)); } }); S.events.length = 0;
  }
  return r;
}
// everybody hits what he aims at, with both hands where they belong and nothing through him
const WHO = ['soldier', 'person', 'woman', 'child', 'gunner', 'commando', 'elder'].filter((k) => M.CHARACTERS[k]);
for (const who of WHO) for (const kit of KITS) for (const DT of [1 / 120, 1 / 30]) for (const W of kit === 'hammer' || kit === 'axe' ? [true, 'side'] : [true]) {
  const ch = M.CHARACTERS[who]; if (!M.kitFits(ch, kit)) { ok(false, who + ' has no ' + kit); continue; } const secs = kit === 'shovel' ? 9 : 6, r = at(ch, kit, W, secs, DT), to = who + ', ' + kit + (W === 'side' ? ' from the side' : '') + ', ' + Math.round(1 / DT) + ' a second: ', hits = r.ev.filter((e) => e.kind === 'hit');
  ok(r.off < 0.012, to + 'a hand ' + cm(r.off) + ' off'); ok(r.head > 0, to + 'the tool ' + cm(-r.head) + ' inside his head'); ok(r.trunk > -0.005, to + 'the tool ' + cm(-r.trunk) + ' inside him'); ok(r.foot < 0.01, to + 'his feet move, ' + r.foot.toFixed(2) + ' m/s');
  if (kit === 'shovel') { ok(r.ev.filter((e) => e.kind === 'throw').length >= 2 && r.ev.filter((e) => e.kind === 'dig').length >= 2, to + JSON.stringify(r.ev.map((e) => e.kind))); continue; }
  ok(hits.length >= (kit === 'hammer' ? 8 : 2), to + hits.length + ' blows'); const lim = DT < 0.01 ? 0.065 : 0.19; ok(Math.max(...r.miss) < lim, to + 'past it by ' + cm(Math.max(...r.miss)));
}
// how fast and how often: a hammer twice a second and at 4 to 7 m/s, an axe at 9 to 14 (its head), and slower where it is heavier
{
  const rate = (r) => { const h = r.ev.filter((e) => e.kind === 'hit'); return (h.length - 1) / (h[h.length - 1].t - h[0].t); }, v = (r) => { const h = r.ev.filter((e) => e.kind === 'hit').slice(1); return h.reduce((s, e) => s + e.speed, 0) / h.length; }, D = 1 / 240;
  const ha = at(so, 'hammer', true, 6, D), ax = at(so, 'axe', true, 8, D), pi = at(so, 'pickaxe', true, 8, D), sh = at(so, 'shovel', true, 11, D); ok(Math.abs(rate(ha) - 2) < 0.1, 'hammer: ' + rate(ha).toFixed(2) + ' a second'); ok(v(ha) > 4 && v(ha) < 8, 'hammer: at ' + v(ha).toFixed(1) + ' m/s'); ok(v(ax) > 9 && v(ax) < 15, 'axe: at ' + v(ax).toFixed(1) + ' m/s'); ok(v(pi) > 8 && v(pi) < 14, 'pickaxe: at ' + v(pi).toFixed(1) + ' m/s'); ok(rate(ax) > 0.4 && rate(ax) < 0.7, 'axe: ' + rate(ax).toFixed(2) + ' a second');
  for (const q of [1, 3, 4]) { const W = Object.assign({}, T.spot(ha.S, so, flat), { rate: q }), r = at(so, 'hammer', W, 5, D); ok(Math.abs(rate(r) - q) < 0.06, 'asked for ' + q + ' a second: ' + rate(r).toFixed(2)); if (q === 4) ok(v(r) < v(ha), 'faster blows are smaller: ' + v(r).toFixed(1) + ' m/s'); }
  const big = Object.assign({}, so, { things: { axe: { mass: 4.4 } } }), b = at(big, 'axe', true, 9, D); ok(rate(b) < 0.9 * rate(ax), 'a heavy axe: ' + rate(b).toFixed(2) + ' a second, ours ' + rate(ax).toFixed(2));
  // what is thrown goes where it should
  const th = sh.ev.filter((e) => e.kind === 'throw'), e = th[th.length - 1], t = (e.vel[1] + Math.sqrt(e.vel[1] * e.vel[1] + 2 * 9.81 * e.pos[1])) / 9.81, x = [e.pos[0] + e.vel[0] * t, 0, e.pos[2] + e.vel[2] * t]; ok(len(sub(x, e.to)) < 0.03, 'the earth comes down ' + cm(len(sub(x, e.to))) + ' from where it should'); ok(e.mass > 2 && len(e.vel) < 5, 'thrown at ' + len(e.vel).toFixed(1) + ' m/s');
  // the shovel is in the ground when it digs, and not before he is over it
  const di = sh.ev.filter((e) => e.kind === 'dig'); ok(di.every((e) => Math.abs(e.pos[1]) < 1e-9), 'digs in the ground');
}
// turned about, on a slope, and in armour
for (const kit of KITS) {
  const hill = { terrain: (x) => 0.06 * x }, a = at(so, kit, true, kit === 'shovel' ? 8 : 5, 1 / 60, hill, 2.2); ok(a.off < 0.012 && a.ev.length > 1, kit + ', on a slope: a hand ' + cm(a.off) + ' off'); if (kit !== 'shovel') ok(Math.max(...a.miss) < 0.08, kit + ', on a slope: past it by ' + cm(Math.max(...a.miss)));
  const ch = Object.assign({}, so, { bulk: null, things: null }); M.bulk(ch, { front: 0.20, wide: 0.22, hip: 0.20, arm: 0.06, top: 0.08 }); const b = at(ch, kit, true, kit === 'shovel' ? 8 : 5, 1 / 60); ok(b.off < 0.012 && b.ev.length > 1, kit + ', in armour: a hand ' + cm(b.off) + ' off'); ok(b.trunk > 0.03, kit + ', in armour: the tool ' + cm(b.trunk) + ' before him');
}
// where to stand for it, whichever way it lies; and there it is reached
for (const kit of KITS) for (const h of [0, 1.1, -2.4]) for (const into of kit === 'hammer' ? [null, [Math.cos(h), 0, Math.sin(h)]] : kit === 'axe' ? [null, [Math.sin(h), -0.45, -Math.cos(h)]] : [null]) {
  const y = kit === 'hammer' ? (into ? 1.3 : 0.8) : kit === 'axe' ? 0.7 : 0, W = { at: [3, y, -2] }; if (into) W.into = into; const f = T.from(so, kit, W, h), S = M.createState(so, flat), DT = 1 / 120; M.place(S, so, flat, f.x, f.z, f.heading); let best = 9, hit = 0; if (!into) W.into = kit === 'shovel' ? [0.42 * Math.cos(f.heading), -0.9, 0.42 * Math.sin(f.heading)] : [0, -1, 0];
  ok(!into || Math.abs(Math.atan2(Math.sin(f.heading - h), Math.cos(f.heading - h))) < 1e-6, kit + ': he faces ' + f.heading.toFixed(2)); for (let i = 0; i < 6 / DT; i++) { const p = M.step(S, so, { kit, armed: true, work: i * DT > 1.5 ? W : null }, ST, flat, DT); S.events.forEach((e) => { if (e.type === 'work' && (e.kind === 'hit' || e.kind === 'dig')) { hit++; best = Math.min(best, len(sub(point(kit, p.props[0]), mad(W.at, W.into.map((x) => x / len(W.into)), T.TOOLS[kit].bite)))); } }); S.events.length = 0; }
  ok(hit > 0 && best < 0.10, kit + ' from ' + h + ': ' + hit + ' blows, ' + cm(best) + ' off');
}
// the nail beside it: the next blow goes there, and nothing leaps
{ const S = put(so, 'hammer', 1 / 120), o = T.spot(S, so, flat), hits = []; let pg = null, v = 0; for (let i = 0; i < 5 * 120; i++) { const t = i / 120, W = { at: mad(o.at, [0, 0, 1], t > 2 ? 0.12 : 0) }, p = M.step(S, so, { kit: 'hammer', armed: true, work: W }, ST, flat, 1 / 120), w = p.props[0]; S.events.forEach((e) => { if (e.type === 'work' && e.kind === 'hit') hits.push([t, point('hammer', w)[2] - o.at[2]]); }); S.events.length = 0; if (pg && t > 1) v = Math.max(v, len(sub(w.grip, pg)) * 120); pg = w.grip.slice(); } const late = hits.filter((h) => h[0] > 2.8); ok(late.length > 3 && late.every((h) => Math.abs(h[1] - 0.12) < 0.03), 'the next nail: ' + late.map((h) => cm(h[1]))); ok(v < 4.5, 'the hand at ' + v.toFixed(1) + ' m/s on the way there'); }
// called away: he finishes the blow he is in, or not if he has to go; and then the tool hangs from his hand and swings with it
for (const kit of KITS) for (const T0 of [2, 2.4, 2.9, 3.3]) for (const how of ['stop', 'go', 'other', 'jump']) {
  const DT = 1 / 120, S = put(so, kit, DT); let pp = null, fast = 0, t = 0, was = null; for (let i = 0; i < 6 / DT; i++) { t = i * DT; const on = t < T0, inp = { kit: how === 'other' && !on ? 'rifle' : kit, armed: true, work: on || how === 'jump' ? true : null, speed: how === 'go' && !on ? 1.4 : 0, jump: how === 'jump' && Math.abs(t - T0) < 0.5 * DT }, p = M.step(S, so, inp, ST, flat, DT); S.events.length = 0; const w = p.props[0]; if (pp && w.kind === was) fast = Math.max(fast, len(sub(w.grip, pp)) / DT); pp = w.grip.slice(); was = w.kind; }
  ok(isFinite(fast) && fast < 9, kit + ', ' + how + ' at ' + T0 + ' s: his hand at ' + fast.toFixed(1) + ' m/s'); ok(how === 'jump' || !S.act, kit + ', ' + how + ': still at it'); if (how === 'go') ok(S.v > 1.2, kit + ': does not go'); if (how === 'other') ok(S.kit === 'rifle' && S.armed.x > 0.9, kit + ': has no rifle, but ' + S.kit);
}
// on the shoulder, and in the hand: walking, running and standing
for (const kit of KITS) for (const speed of [0, 1.4, 3]) for (const stance of [undefined, 'shoulder']) { const DT = 1 / 60, S = put(pe, kit, DT); let off = 0, head = 9, up = 0; for (let i = 0; i < 4 / DT; i++) { const p = M.step(S, pe, { kit, speed, stance }, ST, flat, DT), w = p.props[0]; S.events.length = 0; if (i * DT < 1.5) continue; off = Math.max(off, len(sub(w.grip, p.arms[0].hand))); head = Math.min(head, gap(w.o, w.muzzle, p.head) - pe.torso.headR); up = w.muzzle[1] - p.chest[1]; } const to = kit + ', ' + (stance || 'in the hand') + ', ' + speed + ' m/s: '; ok(off < 0.012, to + 'a hand ' + cm(off) + ' off'); ok(head > 0.01, to + 'the handle ' + cm(head) + ' from his head'); if (stance && kit !== 'hammer') ok(up > 0.05, to + 'its end is ' + cm(up) + ' above his chest'); else ok(up < 0, to + 'its end is ' + cm(up) + ' above his chest'); }
// put away: the hammer in its loop, the others on the back; and through a fall, a ladder and the water with it
for (const kit of KITS) { const S = put(so, kit, 1 / 60, null, 0, { armed: false }), p = S.pose, w = p.props[0]; ok(w.stow > 0.99, kit + ': not put away'); const back = (w.o[0] + w.muzzle[0]) / 2 - p.root[0]; ok(kit === 'hammer' ? w.muzzle[2] > 0.12 && w.muzzle[1] < p.chest[1] : back < -0.12, kit + ' hangs at ' + back.toFixed(2)); Fall.knock(S, so, flat, { push: [180, 5, 0], at: 'chest' }); for (let i = 0; i < 240; i++) { M.step(S, so, { kit, armed: true, work: true }, ST, flat, 1 / 60); S.events.length = 0; } ok(isFinite(S.pose.root[1]), kit + ', down: not a number'); }
// what is worked at, as the pages draw it (bench/site.js): the log is whole until the edge is in it, and what flies off flies off at the blow
{ const Sites = require('../../bench/site.js')(M, T); for (const ch of [so, pe, M.CHARACTERS.woman]) for (const [kit, side] of [['axe', false], ['axe', true], ['pickaxe', false]]) { const DT = 1 / 60, S = put(ch, kit, DT), c = { S, ch }; let P, whole = 1, bits = 0, seen = 0, far = -9, near = 9; for (let i = 0; i < 8 / DT; i++) {
  const w = Sites.work(c, flat, { side }), p = M.step(S, ch, { kit, armed: true, work: w || undefined }, ST, flat, DT); S.events.forEach((e) => Sites.heard(c, e)); S.events.length = 0; Sites.step(c, DT, flat); P = c.site; if (!P) continue;
  const above = -dot(sub(point(kit, p.props[0]), P.at), P.into), on = kit === 'axe' && !side ? whole && !P.log : P.bits.length > bits; if (on) { seen++; far = Math.max(far, above); near = Math.min(near, above); } whole = P.log; bits = P.bits.length; }
  ok(seen > 1 && far < 0.01 && near > -0.25, `${ch.id}, ${kit}${side ? ' at a tree' : ''}: ${seen} times it broke with the edge ${cm(near)} to ${cm(far)} over it`); } }
console.log(bad ? 'tools: ' + bad + ' of ' + n + ' FAILED' : 'tools: all ' + n + ' passed'); process.exit(bad ? 1 : 0);
