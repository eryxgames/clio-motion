// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// Small things taken with one hand from wherever they are, and put down again: a mushroom on the ground, a teacup on a table,
// a book on a shelf, an apple on a branch. What the body does follows from where the thing is.
const M = require('../core.js');
const st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 };
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL ' + msg); } }
function fin(o) { if (typeof o === 'number') return isFinite(o); if (o && typeof o === 'object') { for (const k in o) if (!fin(o[k])) return false; } return true; }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// stand for a quarter of a second, take, and see what happens; o: { place, at (time of place), inp, hz, head (heading), pos }
function go(id, at, item, o) {
  o = o || {};
  const ch = M.CHARACTERS[id], env = { terrain: o.terr || (x => 0) }, S = M.createState(ch, env), hz = o.hz || 120, r = { ev: [], lowHip: 9, lean: 0, heel: 0, top: 0, air: false, bad: false, act: null, handAt: null, slide: 0, feet0: null };
  if (o.pos) M.place(S, ch, env, o.pos[0], o.pos[1], o.pos[2]);
  for (let i = 0; i < Math.round((o.secs || 4.5) * hz); i++) {
    const t = i / hz, inp = Object.assign({ speed: 0 }, o.inp ? o.inp(t, S) : {});
    if (i === Math.round(0.25 * hz)) inp.take = { at: at, item: item, hand: o.hand };
    if (o.place && i === Math.round((o.at || 2.6) * hz)) inp.place = { at: o.place };
    const p = M.step(S, ch, inp, st, env, 1 / hz);
    if (!fin(p)) r.bad = true;
    if (S.act && (S.act.name === 'take' || S.act.name === 'place') && !r.act) r.act = S.act;
    for (const e of S.events) { if (e.type !== 'land') r.ev.push(e.type); if (e.type === 'take') { r.took = e; r.handAt = p.arms[e.hand].hand.slice(); r.tTake = t; } if (e.type === 'place') { r.placed = e; r.handPut = p.arms[e.hand].hand.slice(); } if (e.type === 'drop') r.dropped = e; }
    S.events.length = 0;
    r.lowHip = Math.min(r.lowHip, p.root[1]); r.top = Math.max(r.top, p.root[1]); if (S.local.u) r.lean = Math.max(r.lean, Math.atan2(S.local.u[0], S.local.u[1]));
    if (S.jump && S.jump.stage === 'air') r.air = true;
    if (p.legs[0].heel && !S.jump) r.heel = Math.max(r.heel, p.legs[0].heel[1] - env.terrain(p.legs[0].heel[0]));
    if (!S.jump) { const f = p.legs.map(l => l.ball.slice()); if (r.feet0 && !r.air) r.slide = Math.max(r.slide, dist(f[0], r.feet0[0]), dist(f[1], r.feet0[1])); if (!r.feet0) r.feet0 = f; }
    r.S = S; r.p = p;
  }
  return r;
}
const THINGS = { mushroom: [0.42, 0.04, 0.12], teacup: [0.50, 0.76, -0.10], book: [0.30, 1.84, 0.05], apple: [0.30, 2.25, 0] };
for (const id of ['soldier', 'person', 'woman', 'scientist', 'commando']) {
  const ch = M.CHARACTERS[id], sc = ch.L / 0.92, R = {};
  for (const k in THINGS) {
    const at = [THINGS[k][0] * sc, THINGS[k][1] * sc, THINGS[k][2] * sc], r = R[k] = go(id, at, k), tag = id + ' ' + k + ': ';
    ok(!r.bad && r.took && r.ev.filter(e => e === 'take').length === 1, tag + 'taken, once (' + r.ev.join(' ') + ')');
    ok(r.took && dist(r.handAt, at) < 0.101 && dist(r.took.pos, at) < 1e-9 && r.took.kind === { mushroom: 1, teacup: 2, book: 3, apple: 4 }[k], tag + 'the hand is on it when it is taken (' + (r.took ? dist(r.handAt, at).toFixed(3) : '-') + ' m off)');
    ok(r.S.item && r.p.item && dist(r.p.item.c, r.p.arms[r.S.item.hand].hand) < 1e-9 && !r.S.act, tag + 'and it is in the hand afterwards, the body upright again');
    ok(Math.abs(r.p.root[1] - ch.rootHeight - ch.tall) < 0.03 * ch.L && Math.abs(Math.atan2(r.S.local.u[0], r.S.local.u[1])) < 0.08, tag + 'standing as before');
    if (k !== 'apple') ok(r.slide < 1e-9, tag + 'the feet stay where they are (' + r.slide.toExponential(1) + ' m)');
  }
  // what the body does about it
  ok(R.mushroom.act.c > 1 && R.mushroom.lowHip < 0.55 * ch.rootHeight && !R.mushroom.air, id + ': the ground is a squat (hips down to ' + R.mushroom.lowHip.toFixed(2) + ' m)');
  ok(R.teacup.act.c < 0.4 && R.teacup.act.th > 0.3 && R.teacup.lowHip > 0.85 * ch.rootHeight && R.teacup.lean > 0.3, id + ': a table is a lean (' + R.teacup.lean.toFixed(2) + ' rad, hips at ' + R.teacup.lowHip.toFixed(2) + ' m)');
  ok(R.book.act.rise > 0.2 && !R.book.air && R.book.heel > 0.02 * sc && R.book.top > ch.rootHeight + 0.015 * sc && R.book.act.c === 0, id + ': a shelf is a stretch, up on the toes (heels ' + R.book.heel.toFixed(3) + ' m up)');
  ok(R.apple.air && R.apple.ev.indexOf('jump') >= 0 && R.apple.ev.indexOf('jump') < R.apple.ev.indexOf('take') && R.apple.ev.indexOf('take') < R.apple.ev.indexOf('impact'), id + ': a branch out of reach is a hop, and the hand closes in the air (' + R.apple.ev.join(' ') + ')');
  ok(R.apple.top - ch.rootHeight < R.apple.act.hop + 0.04 && R.apple.act.hop < ch.jumpH * ch.L + 1e-9, id + ': the hop is no higher than it has to be (' + (R.apple.top - ch.rootHeight).toFixed(2) + ' of ' + (ch.jumpH * ch.L).toFixed(2) + ' m)');
  // the lower it is the more the knees do, and the back never more than it can
  let prev = 9, mono = true, maxTh = 0, all = true;
  for (let h = 0; h <= 1.3; h += 0.1) { const r = go(id, [0.40 * sc, h * sc, 0.1 * sc], 'apple', { secs: 2.5 }); if (r.act.c > prev + 1e-9) mono = false; prev = r.act.c; maxTh = Math.max(maxTh, r.act.th); if (!r.took) all = false; }
  ok(mono && all && maxTh <= 1.3 + 1e-9, id + ': from the floor to the chest, each within reach, the knees bending less the higher it is');
}
// out of reach: the hand goes out and comes back empty
{ const r = go('person', [1.5, 0.9, 0], 'teacup'); ok(!r.took && !r.S.item && !r.S.act && r.ev.length === 0 && r.p.item === null, 'too far away: nothing taken, and the body is back as it was');
  const b = go('person', [-0.6, 0.9, 0], 'teacup'); ok(!b.took && b.lowHip > 0.95 * M.CHARACTERS.person.rootHeight, 'behind the back: not taken, and no bending down to it');
  const h = go('person', [0.3, 3.4, 0], 'apple'); ok(!h.took && h.air && h.ev.join(' ') === 'jump impact', 'too high even for a jump: a jump, and an empty hand (' + h.ev.join(' ') + ')'); }
// the hand: the one asked for, else the free one, else the nearer
{ ok(go('person', [0.4, 1.0, 0.25], 'teacup').took.hand === 0 && go('person', [0.4, 1.0, -0.25], 'teacup').took.hand === 1, 'the nearer hand takes it');
  ok(go('person', [0.4, 1.0, 0.25], 'teacup', { hand: 1 }).took.hand === 1, 'or the hand that is asked for');
  const r = go('soldier', [0.4, 1.0, -0.2], 'teacup', { inp: () => ({ armed: true, kit: 'pistols' }) }); ok(r.took, 'with a weapon in the hands it is still taken (hand ' + (r.took && r.took.hand) + ')'); }
// facing another way, standing somewhere else, at 30 pictures a second
{ const r = go('woman', [5 + 0.45 * Math.cos(1.1) , 0.76, 2 + 0.45 * Math.sin(1.1)], 'teacup', { pos: [5, 2, 1.1] }); ok(r.took && dist(r.handAt, r.took.pos) < 0.101, 'anywhere, facing any way');
  for (const k in THINGS) { const q = go('person', [THINGS[k][0], Math.min(THINGS[k][1], 2.23), THINGS[k][2]], k, { hz: 30 }); ok(q.took && !q.bad, k + ' at 30 Hz'); } }
// put down again: on a shelf, on the floor; and where it cannot be reached it stays in the hand
{ const r = go('person', THINGS.teacup, 'teacup', { place: [0.45, 1.30, 0.2], secs: 6 });
  ok(r.placed && dist(r.handPut, [0.45, 1.30, 0.2]) < 0.101 && !r.S.item && r.p.item === null && r.placed.kind === 2 && r.placed.hand === r.took.hand && r.ev.join(' ') === 'take place', 'a cup from the table to a shelf (' + r.ev.join(' ') + ')');
  const f = go('person', THINGS.book, 'book', { place: [0.40, 0.05, 0], secs: 6 }); ok(f.placed && f.lowHip < 0.5 && !f.S.item, 'a book from the shelf to the floor');
  const n = go('person', THINGS.teacup, 'teacup', { place: [2.5, 1.0, 0], secs: 6 }); ok(!n.placed && n.S.item && n.S.item.kind === 2, 'nowhere to put it: it stays in the hand'); }
// with something in the hand: it is walked with, the other arm swings; nothing else is taken, no crate lifted, no guard
{ const ch = M.CHARACTERS.person, env = { terrain: x => 0 }, S = M.createState(ch, env); let p, sw = [9, -9], it = [9, -9], ev = [];
  for (let i = 0; i < 120 * 8; i++) { const t = i / 120, inp = { speed: t > 2.5 ? 1.4 : 0 }; if (i === 30) inp.take = { at: THINGS.teacup, item: 'teacup', hand: 0 };
    if (i === 500) inp.take = { at: [S.px + 0.4, 1, 0], item: 'apple' }; if (i === 600) inp.pickup = {}; if (i > 700) inp.guard = true;
    p = M.step(S, ch, inp, st, env, 1 / 120); S.events.forEach(e => { if (e.type !== 'land') ev.push(e.type); }); S.events.length = 0;
    if (t > 4) { const a = S.local.arms; sw = [Math.min(sw[0], a[1].hand[0] - S.local.root[0]), Math.max(sw[1], a[1].hand[0] - S.local.root[0])]; it = [Math.min(it[0], a[0].hand[0] - S.local.root[0]), Math.max(it[1], a[0].hand[0] - S.local.root[0])]; } }
  ok(S.item && S.item.kind === 2 && ev.join(' ') === 'take' && !S.carry && S.guard.x < 0.01, 'one thing at a time: ' + ev.join(' '));
  ok(sw[1] - sw[0] > 0.15 && it[1] - it[0] < 0.08, 'walking, the empty arm swings ' + (sw[1] - sw[0]).toFixed(2) + ' m and the one that holds keeps it still (' + (it[1] - it[0]).toFixed(2) + ' m)'); }
// knocked down: it is dropped
{ const ch = M.CHARACTERS.person, env = { terrain: x => 0 }, S = M.createState(ch, env); let drop = null, was = null;
  for (let i = 0; i < 400; i++) { const inp = { speed: 0 }; if (i === 30) inp.take = { at: THINGS.teacup, item: 'teacup' }; if (i === 300) { inp.die = {}; was = S.pose.item.c.slice(); }
    M.step(S, ch, inp, st, env, 1 / 120); S.events.forEach(e => { if (e.type === 'drop') drop = e; }); S.events.length = 0; }
  ok(drop && dist(drop.pos, was) < 1e-9 && !S.item && S.mode === 'ragdoll', 'knocked down, it is let go where the hand was'); }
// only those with hands
{ const r = go('hyena', [0.5, 0.2, 0], 'apple'); ok(!r.took && !r.act && !r.bad, 'a hyena takes nothing');
  const m = go('mech', [1.5, 2.5, 0], 'apple'); ok(!m.took && !m.act && !m.bad, 'nor does a mech'); }
console.log(fails ? fails + ' FAILED' : 'takes: all passed');
process.exit(fails ? 1 : 0);
