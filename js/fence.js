// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Two who fight with swords: with sword and shield, a longsword, a katana, or one against the other. This is game code, not part of the motion core: it says who wants what and when, by the core's inputs
   (heading, move, aim, swing with its target, near, parry, hit), and reads its events. The core does the rest: how far the step is, what the blade
   meets on its way, how the shield gets there.
   They wait at a distance from which nobody is reached without a step (measured on kendo: the weapon's length and 1.45 m, notes/life-and-models.md), circle,
   step in, strike once to three times, and step out again. The other one sees the blow begin, and a moment later, as people need it, wards it off, goes back,
   or is too late. Whoever has warded one off likes to answer at once. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GaitFence = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // what is struck, one blow after another: which, and where at
  var PLANS = [[['slash', 'left']], [['backhand', 'arm']], [['chop', 'head']], [['thrust', 'right']], [['slash', 'head'], ['backhand', 'leg']], [['slash', 'left'], ['backhand', 'arm']], [['slash', 'head'], ['backhand', 'head'], ['chop', 'arm']],
    [['chop', 'left'], ['thrust', 'right']], [['backhand', 'head'], ['slash', 'left leg']], [['backhand', 'leg'], ['chop', 'head']]];
  // with both hands on the hilt the blade also comes up from below; and between blows it is held now here, now there
  var TWO = PLANS.concat([[['rise', 'arm']], [['rise', 'left'], ['chop', 'head']], [['chop', 'head']], [['chop', 'arm'], ['thrust', 'right']], [['slash', 'left'], ['rise', 'arm']]]), GUARDS = { longsword: ['middle', 'middle', 'high', 'high', 'high', 'beside', 'low'], katana: ['middle', 'middle', 'middle', 'middle', 'high', 'beside', 'low'] };
  var ANSWER = [[['backhand', 'arm']], [['slash', 'head']], [['thrust', 'right']], [['chop', 'head'], ['backhand', 'leg']]];
  function spot(P, where) {
    var c = P.chest, r = P.root, l;
    if (where === 'head') return P.head.slice(); if (where === 'left' || where === 'right') { l = P.arms[where === 'left' ? 1 : 0].shoulder; return [l[0], l[1] - 0.06, l[2]]; }
    function on(a, b, t) { return [0, 1, 2].map(function (i) { return a[i] + t * (b[i] - a[i]); }); }
    if (where === 'leg' || where === 'left leg') { l = P.legs[where === 'leg' ? 0 : 1]; return on(l.hip, l.knee, 0.55); } if (where === 'arm') return on(P.arms[0].elbow, P.arms[0].hand, 0.4);
    return [0.5 * (c[0] + r[0]), 0.5 * (c[1] + r[1]) + 0.05, 0.5 * (c[2] + r[2])];
  }
  /* o: { M (the motion core), chars: [a, b], env, style, seed, at: [x, z], health, temper: [a, b], kits: [a, b] ('sword', 'longsword' or 'katana'), reach: the weapon's length, down(fighter, push): what lays him down,
     instead of a ragdoll, up: he gets up by himself then }. temper 0..1: how eager each one is */
  function create(o) {
    var M = o.M, L = (o.chars[0].L || 0.92) / 0.92, kits = o.kits || ['sword', 'sword'], long = o.reach || Math.max(M.thing(o.chars[0], M.KITS[kits[0]].blade).len, M.thing(o.chars[1], M.KITS[kits[1]].blade).len), wait = (long + 1.45) * L, r = rng((o.seed || 1) * 7919 + 13), F = { M: M, env: o.env, style: o.style, t: 0, rand: r, log: [], fighters: [], flip: false, health: o.health || 100, wait: wait, L: L, down: o.down || null, up: !!o.up }, i;
    for (i = 0; i < 2; i++) {
      var ch = o.chars[i], S = o.states ? o.states[i] : M.createState(ch, o.env), k = i ? 1 : -1; if (!o.states) M.setSeed(S, (o.seed || 1) * 2 + i);
      M.place(S, ch, o.env, (o.at ? o.at[0] : 0) + k * wait / 2, o.at ? o.at[1] : 0, i ? Math.PI : 0);
      F.fighters.push({ id: i, ch: ch, S: S, inp: { speed: 0, armed: true, kit: kits[i] }, kit: kits[i], two: !!M.BLADES[M.KITS[kits[i]].blade].two, near: 1.62 + M.reachOf(ch, kits[i]) - M.reachOf(ch, 'sword'), stance: 'middle', hp: F.health, state: 'wait', cool: 0.6 + i * 0.9 + r() * 0.8, plan: null, now: null, timer: 0, circle: r() < 0.5 ? 1 : -1, circleT: 1 + 2 * r(), seen: null, does: '', late: 0, hold: 0, ward: null,
        backT: 0, stun: 0, downT: 0, go: 0, temper: o.temper ? o.temper[i] : 0.5, hitNext: null, dieNext: null, events: [], stats: { blows: 0, landed: 0, warded: 0, missed: 0, knockdowns: 0 } });
    }
    return F;
  }
  function flat(a, b) { return Math.sqrt((a.px - b.px) * (a.px - b.px) + (a.pz - b.pz) * (a.pz - b.pz)); }
  // what he wants in this step: his inputs
  function think(F, me, dt) {
    var M = F.M, op = F.fighters[1 - me.id], S = me.S, O = op.S, r = F.rand, inp = me.inp, L = F.L, d = flat(S, O) || 1e-6, ux = (O.px - S.px) / d, uz = (O.pz - S.pz) / d, P = O.pose, a = S.act && S.act.name === 'swing' ? S.act : null, oa = O.act && O.act.name === 'swing' ? O.act : null, want = F.wait, tang = 0.30 * me.circle;
    inp.speed = 0; inp.armed = true; inp.kit = me.kit; inp.stance = me.stance; inp.swing = null; inp.track = null; inp.parry = null; inp.near = null; inp.move = null; inp.aim = null; inp.block = false; inp.hit = me.hitNext; inp.die = me.dieNext; me.hitNext = me.dieNext = null;
    if (S.mode !== 'ground') {
      me.downT += dt; me.plan = me.now = me.ward = null; me.state = 'wait'; inp.hit = null;
      if (!F.up && me.downT > 2.8 && (!S.rag || S.rag.asleep || me.downT > 4.5)) { M.stand(S, me.ch, F.env); me.downT = 0; me.events.push({ type: 'getup' }); }
      return inp;
    }
    if (me.hp <= 0) { me.hp = Math.round(0.6 * F.health); me.cool = 1.6; me.stun = 0.5; me.downT = 0; }
    inp.heading = Math.atan2(uz, ux); if (!P) return inp; inp.aim = [P.chest[0], P.chest[1] - 0.05, P.chest[2]];
    me.cool -= dt; me.stun -= dt; me.backT -= dt; me.circleT -= dt; me.timer += dt; if (me.circleT <= 0) { me.circle = -me.circle; me.circleT = 1.2 + 2.4 * r(); if (me.two) { var gs = GUARDS[me.kit] || GUARDS.longsword; me.stance = gs[(r() * gs.length) | 0]; } }
    var opDown = O.mode !== 'ground', free = !a || a.open;

    // he sees the other one's blow begin; and after the time people need for it he does something about it, or he does not
    if (oa && oa !== me.seen && d < 2.25 * L) {
      me.seen = oa; me.late = 0.15 + 0.17 * r(); me.hold = 0; var roll = me.stun > 0 ? 1 : r(), p1 = (me.two ? 0.80 : 0.66) - 0.18 * me.temper; me.does = roll < p1 ? 'ward' : roll < p1 + 0.18 ? 'back' : '';
      if (me.does === 'back') me.backT = 0.55; if (me.state === 'in' && !a) { me.state = 'wait'; me.plan = null; me.cool = Math.max(me.cool, 0.3 + 0.5 * r()); }
    }
    if (oa && oa === me.seen && me.does === 'ward' && oa.t > me.late) { var c = M.coming(O); if (c) { me.ward = { at: c.at.slice(), dir: c.dir.slice(), blade: c.blade.slice() }; me.hold = 0.16; } }
    me.hold -= dt; if (me.ward && me.hold > 0 && free) inp.parry = me.ward; else if (me.hold <= 0) me.ward = null;

    if (opDown) { me.state = 'wait'; me.plan = null; want = 1.15 * F.wait; tang = 0; me.cool = Math.max(me.cool, 1.0); }
    else if (me.state === 'wait' && me.cool <= 0 && me.stun <= 0 && !inp.parry && !(oa && !oa.open)) { me.state = 'in'; var pl = me.two ? TWO : PLANS; me.plan = pl[(r() * pl.length) | 0].slice(); me.timer = 0; }
    if (me.state === 'in') {
      want = me.near * L; tang *= 0.25; var first = !a, ready = Math.sqrt(S.mv[0] * S.mv[0] + S.mv[1] * S.mv[1]) < 0.55;
      if (me.plan.length && free && S.draw.q > 0.98 && me.stun <= 0 && d < (me.near + 0.18) * L && d > 1.0 * L && (!first || ready)) {
        me.now = me.plan.shift(); inp.swing = { kind: me.now[0], target: spot(P, me.now[1]) }; me.stats.blows++; me.met = false;
      } else if (!me.plan.length && free && !inp.swing || me.timer > 3.2 || me.stun > 0) { me.state = 'out'; me.timer = 0; }
    }
    if (me.state === 'out') { if (d > 0.95 * F.wait || me.timer > 1.4) { me.state = 'wait'; me.cool = (0.2 + 1.1 * r()) * (1.35 - 0.7 * me.temper); } }
    if (a && !a.open || inp.swing) { inp.near = M.shapes(op.ch, P, op.id); if (me.now) inp.track = spot(P, me.now[1]); }
    if (me.backT > 0) want = Math.max(want, 1.12 * F.wait);
    // in and out: quicker the further there is to go; a blow under way is not walked about with, except away from too near
    var v = clamp((d - want) * 3.2, me.backT > 0 || me.state === 'out' ? -1.15 : -0.45, me.state === 'in' ? 1.7 : 0.9) * L; if (Math.abs(d - want) < 0.05 && me.state !== 'in') v = 0; if (a && !a.open || inp.swing) { v = d < 1.05 * L ? -0.8 : 0; tang = 0; } if (d < 0.8 * L) v = -1.2; if (inp.parry) tang *= 0.3;
    me.go += clamp(v - me.go, -(v < 0 ? 4.0 : 5.0) * dt, 5.0 * dt); inp.move = [ux * me.go - uz * tang, uz * me.go + ux * tang]; return inp;
  }
  // what came of his step
  function heard(F, me, events) {
    var op = F.fighters[1 - me.id], r = F.rand;
    events.forEach(function (e) {
      if (e.type === 'met') {
        me.met = true; var h = [e.dir[0], 0, e.dir[2]], l = Math.hypot(h[0], h[2]) || 1, ax = op.S.px - me.S.px, az = op.S.pz - me.S.pz, al = Math.hypot(ax, az) || 1, on = e.what === 'shield' || e.what === 'sword' ? e.what : '';
        h = [0.65 * h[0] / l + 0.35 * ax / al, 0, 0.65 * h[2] / l + 0.35 * az / al];      // (across, and away from him)
        if (on) {
          me.stats.warded++; op.hitNext = { impulse: [0.085 * e.push * h[0], 0.085 * e.push * e.dir[1], 0.085 * e.push * h[2]], on: on }; op.hold = Math.min(op.hold, 0.10);
          if (me.plan && me.plan.length && r() < 0.35) me.plan = []; F.log.push({ t: F.t, type: 'ward', by: op.id, kind: e.kind, on: on, at: e.at });
          if (op.does === 'ward' && op.stun <= 0 && op.S.mode === 'ground' && r() < 0.45 + 0.3 * op.temper) { op.state = 'in'; op.plan = ANSWER[(r() * ANSWER.length) | 0].slice(); op.timer = 0; op.cool = 0; op.hold = 0.06; }
        } else {
          me.stats.landed++; var hurt = e.push * (e.what === 'head' ? 2.6 : e.what === 'trunk' ? 1.8 : 1.1); op.hp -= hurt; op.stun = 0.35; op.hitNext = { impulse: [0.10 * e.push * h[0], 0, 0.10 * e.push * h[2]], on: 'body' }; op.cool = Math.max(op.cool, 0.5 + 0.5 * r());
          F.log.push({ t: F.t, type: 'hit', by: me.id, kind: e.kind, where: e.what, at: e.at, hp: Math.max(0, Math.round(op.hp)) });
          if (op.hp <= 0) { me.stats.knockdowns++; me.plan = []; op.hitNext = null; F.log.push({ t: F.t, type: 'down', by: me.id, at: e.at }); if (F.down) F.down(op, h, e); else op.dieNext = { impulse: [2.2 * h[0], 0.6, 2.2 * h[2]] }; op.downT = 0; }
        }
      } else if (e.type === 'strike' && !me.met) { me.stats.missed++; F.log.push({ t: F.t, type: 'miss', by: me.id, kind: e.kind, at: e.point }); }
      me.events.push(e);
    });
  }
  function step(F, dt) {
    var M = F.M, a = F.flip ? 1 : 0, k; F.flip = !F.flip; F.t += dt;
    for (k = 0; k < 2; k++) { var me = F.fighters[(a + k) % 2]; think(F, me, dt); M.step(me.S, me.ch, me.inp, F.style, F.env, dt); heard(F, me, me.S.events); me.S.events.length = 0; }
  }
  return { create: create, step: step, think: think, heard: heard, spot: spot, PLANS: PLANS };
});
