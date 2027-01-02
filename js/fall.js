// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - knocked down by a force
   A person is pushed: so many newton-seconds, that way, there. A light push he sways with, a harder one costs him a few
   steps, and past what steps can save he goes down. Going down is worked out, not played: sixteen masses with a person's
   shares of the weight, joints that bend only as far as joints do, muscles that pull with a person's strength, the ground
   and its friction. The muscles do what people do: for a tenth of a second nothing, then they try to save him - a step
   that way, arms out towards the ground, hips and knees bent, chin on the chest going backwards - and once he is down
   they let go. Knocked out, they let go at once.

     var Fall = ClioFall(ClioMotion);                    // from then on ClioMotion.step knows the way down
     Fall.knock(S, ch, env, { push: [260, 0, 0] })       // N s, in the world; 'sways', 'steps', 'staggers' or 'falls'
         push   how hard and which way: for a person of 75 kg some 60 a shove in a crowd, 120 a real one, 250 a tackle, 500 a car
         at     where: [x, y, z] in the world, or 'head', 'chest', 'hips', 'knees'                     (chest)
         out    knocked out: nothing is done to save him                                              (false)
         mass   kg                                                                                      (75)
         steady how well he stands: 1 as people do, 2 twice as well, 0 not at all                          (1)
         up     he gets up again after lying still for so many seconds (needs js/rise.js; rise: { to, way, pace })   (no)
     Fall.tug(S, 'foot', [400, 300, 0], 0)               // whoever is down is pulled by that foot (or by 'hips', 'arm', 'chest'), till it is called with null
     ClioMotion.step(...) as ever; S.mode is 'fall' till ClioMotion.stand(S, ch, env)
     S.events: { type: 'knock', hard (m/s), pos } for the push, 'die' when he goes, and { type: 'thud', part, hard (m/s), share (of the weight), pos } for each part that meets the ground

   The older way down (inp.die) stays as it is, for side views, for every other body and in the C and Python versions. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioFall = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G = 9.81, Y = [0, 1, 0];
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a, d) { var l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : d || [1, 0, 0]; }
  function off(a, n) { return mad(a, n, -dot(a, n)); }                       // what of a is square to n
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  /* Places and speeds are kept to a fifth of a thousandth of a millimetre. Bodies that knock against the ground make much of
     little: two machines that differ in the last digit would soon see two falls. This way they see the same one. */
  var LEAST = 1e-6;      // (what only just touches does not touch)
  function grain(x) { return Math.floor(x * 8388608 + 0.5) / 8388608; }
  function grain3(v) { return [grain(v[0]), grain(v[1]), grain(v[2])]; }
  function turned(v, k, a) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), w = cross(k, v); return [v[0] * c + w[0] * s + k[0] * d, v[1] * c + w[1] * s + k[1] * d, v[2] * c + w[2] * s + k[2] * d]; }

  // the masses: right before left, as a pose has its limbs
  var HIP = 0, BELLY = 2, SHO = 3, HEAD = 5, ELB = 6, HAND = 8, KNEE = 10, ANK = 12, TOE = 14, N0 = 16;
  var SHARE = [0.10, 0.10, 0.16, 0.12, 0.12, 0.08, 0.025, 0.025, 0.018, 0.018, 0.074, 0.074, 0.037, 0.037, 0.0115, 0.0115];      // of the weight (the usual tables: trunk 50 %, head 8, arm 5, leg 16)
  var ROUND = [0.105, 0.105, 0.105, 0.088, 0.088, 0.10, 0.045, 0.045, 0.032, 0.032, 0.058, 0.058, 0.07, 0.07, 0.03, 0.03];         // m, for legs of 0.92 m
  var GRIP = [0.5, 0.5, 0.5, 0.5, 0.5, 0.45, 0.5, 0.5, 0.65, 0.65, 0.55, 0.55, 0.8, 0.8, 0.8, 0.8];
  var PART = ['hip', 'hip', 'back', 'shoulder', 'shoulder', 'head', 'elbow', 'elbow', 'hand', 'hand', 'knee', 'knee', 'foot', 'foot', 'foot', 'foot'];
  var PELVIS = [0, 1, 2], CHEST = [2, 3, 4];
  var BETWEEN = [[0, 10], [1, 11], [10, 12], [11, 13], [2, 3], [2, 4], [0, 2], [1, 2], [3, 6], [4, 7], [6, 8], [7, 9]];      // the middles of the bones, for things narrower than a bone is long
  /* What a body lies on: its surface, as points that stand out (ch.hull: [part, x, y, z, r]; js/model.js measures it on a
     model, and js/bake.js on the library's own bodies). Each goes with a part of him and is carried by the masses of that part.
     The parts: 0 hips, 1 chest, 2 head: x forward, y up, z right of the middle of the hips, of the shoulders, of the head.
     3 4 upper arms, 5 6 forearms, 7 8 hands: x along, from the shoulder, the elbow, the wrist, right before left. 9 10 thighs,
     11 12 shins: x along, y to the front, z to the right. 13 14 feet, from the ankle: x to the toes, y up, z right. r: a ball there */
  var PARTS = [[0, 1, 2], [3, 4, 2], [5], [3, 6], [4, 7], [6, 8], [7, 9], [8], [9], [0, 10], [1, 11], [10, 12], [11, 13], [12, 14], [13, 15]];
  // what a joint can pull with (N m, for 75 kg)
  var PULL = { hip: 170, knee: 140, ankle: 80, spine: 190, shoulder: 62, elbow: 45, neck: 26 };

  return function (M) {
    // ------------------------------------------------------------ held by something, and dragged or lifted by it
    /* Fall.tug(S, 'foot' | 'hips' | 'arm' | 'chest', [fx, fy, fz], side)     newtons, for the next step: it takes hold of whoever is down already. null lets go.
       Fall.held(S, part, side) -> { p, v }                                   where that part is, and how fast */
    var HOLDS = { foot: [[ANK, 1], [TOE, 1], [KNEE, 1], [HIP, 0.4]], hips: [[0, 1], [1, 1], [2, 1]], arm: [[HAND, 1], [ELB, 1], [SHO, 0.4]], chest: [[2, 1], [3, 1], [4, 1]] };
    function masses(part, side) { var k = side ? 1 : 0; return HOLDS[part].map(function (q) { return [part === 'foot' || part === 'arm' ? q[0] + k : q[0], q[1]]; }); }
    function tug(S, part, f, side) { var F = S.fall; if (S.mode !== 'fall' || !F) return false; if (!f) { F.tug = null; return true; } var L = masses(part, side), m = L.reduce(function (a, q) { return a + F.P[q[0]].m * q[1]; }, 0); F.tug = { on: L.map(function (q) { return [q[0], q[1] / m]; }), f: f.slice() }; F.asleep = false; F.still = 0; F.lying = 0; F.t = Math.min(F.t, 6); return true; }
    function held(S, part, side) { var F = S.fall, i = { foot: ANK, hips: 2, arm: HAND, chest: 2 }[part] + ((part === 'foot' || part === 'arm') && side ? 1 : 0); if (S.mode === 'fall' && F) return { p: F.P[i].p.slice(), v: F.P[i].v.slice() }; var p = S.pose, k = side ? 1 : 0; return { p: (part === 'foot' ? p.legs[k].ankle : part === 'arm' ? p.arms[k].hand : part === 'hips' ? p.root : p.chest).slice(), v: [S.v * Math.cos(S.h), 0, S.v * Math.sin(S.h)] }; }

    // ------------------------------------------------------------ the push, and what it does
    function massOf(ch, b) { return b && b.mass || ch.mass || 75; }
    function placeOf(S, ch, at) {
      if (Array.isArray(at)) return at; var p = S.pose, m;
      if (at === 'head') return p.head; if (at === 'hips') return p.root; if (at === 'knees') { m = mix(p.legs[0].knee, p.legs[1].knee, 0.5); return m; } return p.chest;
    }
    function knock(S, ch, env, b) {
      if (!ch.human || !S.pose || !S.pose.arms || S.mode === 'fall' || S.mode === 'ragdoll') return null; if (S.mode === 'rise') { down(S, ch, env, b); return 'falls'; }      // (halfway up he stands on nothing much)
      var m = massOf(ch, b), J = b.push, sc = Math.sqrt(ch.L / 0.92), dv = len(J) / m * sc, at = placeOf(S, ch, b.at || 'chest'), high = clamp((at[1] - env.terrain(at[0], at[2])) / (1.05 * ch.L), 0, 1.8);
      // high up a push tips him over sooner; low down it takes the feet from under him; going that way already, there is less to stop him with
      var hc = Math.cos(S.h), hs = Math.sin(S.h), way = len(J) > 0 ? (J[0] * hc + J[2] * hs) / len(J) : 0, how = dv / sc * (high < 0.6 ? 1.5 - 0.6 * high : 0.72 + 0.28 * high) * (1 + 0.16 * Math.max(0, way * S.v)) * (S.v > 0.3 ? 1.1 : 1), can = 1.45 * (b.steady == null ? 1 : b.steady), over = how / Math.max(can, 1e-6);
      if (b.out) over = Math.max(over, 1); S.events.push({ type: 'knock', hard: dv, pos: at.slice() });
      if (over < 1 && S.mode === 'ground') { S.shove = { hit: { impulse: [J[0] / m * 1.4, 0, J[2] / m * 1.4] } }; return over < 0.35 ? 'sways' : 'steps'; }
      var late = b.out || S.mode !== 'ground' ? 0 : 0.20 * clamp(2 - over, 0, 1);
      if (late > 0.02) { S.shove = { hit: { impulse: [J[0] / m * 1.1, 0, J[2] / m * 1.1] }, wait: late, blow: Object.assign({}, b, { push: mul(J, 0.92), at: b.at }) }; return 'staggers'; }
      down(S, ch, env, b); return 'falls';
    }

    // ------------------------------------------------------------ from the pose to the masses
    function points(p) {
      var o = [], k; for (k = 0; k < 2; k++) o[HIP + k] = p.legs[k].hip.slice(); o[BELLY] = mix(p.root, p.chest, 0.45);
      for (k = 0; k < 2; k++) { o[SHO + k] = p.arms[k].shoulder.slice(); o[ELB + k] = p.arms[k].elbow.slice(); o[HAND + k] = p.arms[k].hand.slice(); o[KNEE + k] = p.legs[k].knee.slice(); o[ANK + k] = p.legs[k].ankle.slice(); o[TOE + k] = mix(p.legs[k].ball, p.legs[k].toe, 0.6); }
      o[HEAD] = p.head.slice(); return o;
    }
    function down(S, ch, env, b) {
      if (S.raw) { S.pose = S.raw; S.raw = null; }      // (from where the rules have him, not from where he is drawn)
      var p0 = S.pose, dt = 1 / 240, m = massOf(ch, b), g = ch.L / 0.92, i, k;
      // one short step more shows how fast each part is going
      var a = points(p0), props = (p0.props || []).map(function (w) { return { o: w.o.slice(), m: w.muzzle.slice() }; }), ev = S.events.length, was = S.asked || {}, one = { speed: S.v, kit: S.kit, armed: ch.id === 'soldier' }; ['steer', 'heading', 'dir', 'crouch', 'aim', 'look', 'guard', 'armed', 'kit'].forEach(function (k) { if (was.inp && was.inp[k] != null) one[k] = was.inp[k]; }); S.shove = null;
      M.step(S, ch, one, Object.assign({}, was.st || { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 }, { ease: 0 }), env, dt); S.events.length = ev;
      var p = S.pose, c = points(p), F = { P: [], B: [], t: 0, still: 0, asleep: false, m: m, g: g, out: !!b.out, frame: { ox: 0, px: 0, pz: 0, c: 1, s: 0, h: 0 }, tone: 1, met: 0, h0: S.h, rods: [], worn: [], rest: {}, hurt: b.at || 'chest', seed: 0, slick: 1, then: b.up != null && b.up !== false ? Object.assign({ after: b.up === true ? 0.6 : +b.up }, b.rise || {}) : null };
      for (i = 0; i < N0; i++) { var v = mul(sub(c[i], a[i]), 1 / dt), l = len(v); if (l > 9) v = mul(v, 9 / l); F.P.push({ p: grain3(c[i]), q: c[i].slice(), v: grain3(v), m: SHARE[i] * m, w: 1 / (SHARE[i] * m), r: ROUND[i] * g, mu: GRIP[i], part: PART[i], on: 0, off: 9, hard: 0 }); }
      function bone(x, y) { F.B.push([x, y, len(sub(c[x], c[y]))]); }
      bone(0, 1); bone(0, 2); bone(1, 2); bone(3, 4); bone(2, 3); bone(2, 4); bone(3, 5); bone(4, 5);
      for (k = 0; k < 2; k++) { F.B.push([HIP + k, KNEE + k, ch.legs[k].upper]); F.B.push([KNEE + k, ANK + k, ch.legs[k].lower]); bone(ANK + k, TOE + k); bone(SHO + k, ELB + k); bone(ELB + k, HAND + k); }
      // the parts that must not go through each other: which, and how near they may come
      F.far = [[10, 11, 0.13], [12, 13, 0.13], [10, 13, 0.11], [11, 12, 0.11], [14, 15, 0.09], [6, 2, 0.17], [7, 2, 0.17], [8, 2, 0.17], [9, 2, 0.17], [8, 0, 0.13], [9, 1, 0.13], [8, 1, 0.13], [9, 0, 0.13], [8, 5, 0.15], [9, 5, 0.15], [8, 9, 0.08], [6, 0, 0.13], [7, 1, 0.13], [8, 10, 0.09], [9, 11, 0.09], [8, 11, 0.09], [9, 10, 0.09], [10, 2, 0.24], [11, 2, 0.24], [10, 3, 0.26], [11, 4, 0.26], [10, 5, 0.22], [11, 5, 0.22]].map(function (q, i) { var arm = ch.bulk && (i > 4 && i < 9 || i > 8 && i < 13) ? Math.max(0, ch.bulk.front - 0.11) : 0; return [q[0], q[1], Math.min(q[2] * g + arm, 0.98 * len(sub(c[q[0]], c[q[1]])))]; });
      F.hz = len(sub(p.chest, mix(p.arms[0].shoulder, p.arms[1].shoulder, 0.5))); F.rootUp = dot(sub(p.root, mix(c[0], c[1], 0.5)), p.u || Y); F.foot = [0, 1].map(function (k) { var q = p.legs[k]; return q.heel ? { hb: ch.legs[k].foot.hb, ah: ch.legs[k].foot.ah, fb: ch.legs[k].foot.fb, toe: ch.legs[k].foot.toe } : null; });
      // the push itself: near where it lands most, but a body that stiffens takes half of it as a whole, down to the hips: the feet stand
      var at = placeOf(S, ch, b.at || 'chest'), near = F.P.map(function (q, i) { return i >= ELB && i < KNEE ? 0 : q.m * Math.exp(-dot(sub(q.p, at), sub(q.p, at)) / (2 * 0.22 * 0.22 * g * g)); }), sum = near.reduce(function (x, y) { return x + y; }, 0) || 1;
      F.hull = skinOf(F, ch); if (F.hull) F.P.forEach(function (q) { q.r0 = q.r; q.r *= 0.5; });      // (his own surface is known: the balls are only there for what it leaves out)
      F.push = { J: mul(b.push, Math.sqrt(g)), t: 0, over: 0.06, near: near.map(function (x, i) { return 0.5 * (i < KNEE ? SHARE[i] / 0.786 : 0) + 0.5 * x / sum; }) }; F.way = b.way ? b.way.slice() : unit([b.push[0], 0, b.push[2]], [-Math.cos(S.h), 0, -Math.sin(S.h)]);
      var fr = frames(F); F.start = holdOf(F, fr); F.stepLeg = dot(fr.hs, F.way) > 0 ? 0 : 1; if (p.legs[F.stepLeg].planted && !p.legs[1 - F.stepLeg].planted) F.stepLeg = 1 - F.stepLeg; if (b.foot >= 0) F.stepLeg = 1 - b.foot;      // (a foot that is caught does not step)
      // what he held falls on its own; what he wears stays on him
      (p.props || []).forEach(function (w, k) {
        if (w.stow > 0.5) { F.worn.push({ w: w, l: inside(fr, w, p.chest) }); return; }
        var was = props[k] || { o: w.o, m: w.muzzle }, vo = mul(sub(w.o, was.o), 1 / dt), vm = mul(sub(w.muzzle, was.m), 1 / dt), lim = function (v) { var l = len(v); return l > 3 ? mul(v, 3 / l) : v; };
        F.rods.push({ kind: w.kind, own: M.thing(ch, w.kind), L: len(sub(w.muzzle, w.o)) || 0.3, up: w.up ? w.up.slice() : Y, a: { p: grain3(w.o), q: w.o.slice(), v: grain3(lim(vo)), r: 0.035 * g, m: 1.6, w: 1 / 1.6, mu: 0.4, part: 'gun', on: 0, off: 9 }, b: { p: grain3(w.muzzle), q: w.muzzle.slice(), v: grain3(lim(vm)), r: 0.03 * g, m: 1.4, w: 1 / 1.4, mu: 0.4, part: 'gun', on: 0, off: 9 }, tw: k });
      });
      S.mode = 'fall'; S.fall = F; S.jump = null; S.lad = null; S.v = 0; S.om = 0; S.kv = [0, 0]; S.act = null; S.carry = null; S.item = null; S.shove = null;
      S.events.push({ type: 'die' });
    }

    // ------------------------------------------------------------ how the parts lie now
    function frames(F) {
      var P = F.P, hs = unit(sub(P[0].p, P[1].p), [0, 0, 1]), hu = unit(off(sub(P[2].p, mix(P[0].p, P[1].p, 0.5)), hs), Y), cs = unit(sub(P[3].p, P[4].p), hs), cu = unit(off(sub(mix(P[3].p, P[4].p, 0.5), P[2].p), cs), hu);
      return { hs: hs, hu: hu, hf: cross(hu, hs), cs: cs, cu: cu, cf: cross(cu, cs) };
    }
    // what is worn, seen from the chest
    function inside(fr, w, chest) { var o = {}, k; for (k in w) if (Array.isArray(w[k]) && w[k].length === 3 && typeof w[k][0] === 'number') { var way = k === 'dir' || k === 'up', v = way ? w[k] : sub(w[k], chest); o[k] = [way, dot(v, fr.cf), dot(v, fr.cu), dot(v, fr.cs)]; } return o; }
    function holdOf(F, fr) {      // the way each bone points, seen from what it hangs on
      var P = F.P, o = { leg: [], arm: [] }, k; function on(v, f, u, s) { return [dot(v, f), dot(v, u), dot(v, s)]; }
      for (k = 0; k < 2; k++) {
        var t = unit(sub(P[KNEE + k].p, P[HIP + k].p)), s = unit(sub(P[ANK + k].p, P[KNEE + k].p)), a = unit(sub(P[ELB + k].p, P[SHO + k].p)), b = unit(sub(P[HAND + k].p, P[ELB + k].p));
        o.leg.push([on(t, fr.hf, fr.hu, fr.hs), Math.acos(clamp(dot(t, s), -1, 1))]); o.arm.push([on(a, fr.cf, fr.cu, fr.cs), Math.acos(clamp(dot(a, b), -1, 1))]);
      }
      o.back = on(fr.cu, fr.hf, fr.hu, fr.hs); return o;
    }

    // ------------------------------------------------------------ two parts turned against each other: nothing is gained or lost
    function about(P, ids) { var c = [0, 0, 0], m = 0, i, q; for (i = 0; i < ids.length; i++) { q = P[ids[i]]; m += q.m; c[0] += q.p[0] * q.m; c[1] += q.p[1] * q.m; c[2] += q.p[2] * q.m; } return mul(c, 1 / m); }
    function heavy(P, ids, c, n) { var I = 0, i; for (i = 0; i < ids.length; i++) { var r = off(sub(P[ids[i]].p, c), n); I += P[ids[i]].m * dot(r, r); } return I + 1e-5; }
    function spin(P, ids, c) {      // how fast it turns
      var L = [0, 0, 0], v = [0, 0, 0], m = 0, I = 0, i, q; for (i = 0; i < ids.length; i++) { q = P[ids[i]]; m += q.m; v = mad(v, q.v, q.m); } v = mul(v, 1 / m);
      for (i = 0; i < ids.length; i++) { q = P[ids[i]]; var r = sub(q.p, c); L = add(L, mul(cross(r, sub(q.v, v)), q.m)); I += q.m * dot(r, r); } return mul(L, (ids.length > 2 ? 1.5 : 1) / (I + 1e-6));
    }
    function kick(P, ids, c, w) { for (var i = 0; i < ids.length; i++) { var q = P[ids[i]]; q.v = add(q.v, cross(w, sub(q.p, c))); } }
    // a muscle: turn part B, which points along d, towards the way 'to', holding on to part A. A muscle that is being
    // stretched holds; one that has to shorten fast pulls with less (Hill)
    function pull(F, A, B, d, to, rate, most, h) {
      var P = F.P, ca = about(P, A), cb = about(P, B), ax = cross(d, to), s = len(ax), an = Math.atan2(s, dot(d, to)), want = s > 1e-6 ? mul(ax, an * rate / s) : [0, 0, 0], have = sub(spin(P, B, cb), spin(P, A, ca)), dw = sub(want, have);
      if (B.length < 3) dw = off(dw, d); var l = len(dw); if (l < 1e-6) return; var n = mul(dw, 1 / l), ia = heavy(P, A, ca, n), ib = heavy(P, B, cb, n), fast = dot(have, n), J = Math.min(l * 0.35 / (1 / ia + 1 / ib), most * h * (fast > 0 ? 1 / (1 + 0.6 * fast) : 1.25));
      kick(P, B, cb, mul(n, J / ib)); kick(P, A, ca, mul(n, -J / ia));
    }
    // a joint at its end: B does not turn further from where it may point, and comes back at no more than a walking pace, so
    // that a joint stops a limb and never throws it
    function limit(F, A, B, d, to) {
      var P = F.P, ax = cross(d, to), s = len(ax); if (s < 1e-5) return; var an = Math.atan2(s, dot(d, to)), n = mul(ax, 1 / s), ca = about(P, A), cb = about(P, B), dw = Math.min(14 * an, 4) - dot(sub(spin(P, B, cb), spin(P, A, ca)), n); if (dw <= 0) return;
      var ia = heavy(P, A, ca, n), ib = heavy(P, B, cb, n), J = 0.8 * dw / (1 / ia + 1 / ib); kick(P, B, cb, mul(n, J / ib)); kick(P, A, ca, mul(n, -J / ia));
    }

    // ------------------------------------------------------------ what the muscles are at
    function muscles(F, fr, h, low) {
      var P = F.P, U = F.m * F.g / 75, t = F.t, k, late = 0.10, save = F.out ? 0 : smooth(late, late + 0.12, t), T = F.tone * U, st = F.start; if (F.out) T *= 1 - smooth(0.02, 0.10, t); var lame = 0.05 * U;
      var dir = F.way, df = dot(dir, fr.hf), ds = dot(dir, fr.hs), laid = F.met > 0 ? smooth(0.05, 0.55, t - F.met) : 0; save *= 1 - laid;
      function out(v, f, u, s) { return [v[0] * f[0] + v[1] * u[0] + v[2] * s[0], v[0] * f[1] + v[1] * u[1] + v[2] * s[1], v[0] * f[2] + v[1] * u[2] + v[2] * s[2]]; }
      // the back: bent forward going backwards, held going forwards; at rest it lies as it likes
      var bend = lerp(0, clamp(-0.55 * df, -0.22, 0.6), save), side = 0.12 * ds * save, was = out(st.back, fr.hf, fr.hu, fr.hs), want = unit(add(add(mul(fr.hu, 1), mul(fr.hf, Math.tan(bend))), mul(fr.hs, Math.tan(side))));
      pull(F, PELVIS, CHEST, fr.cu, unit(mix(was, want, Math.max(save, laid))), 9, PULL.spine * (T * (1 - 0.85 * laid) + lame), h);
      // the head: chin in going backwards, face up going forwards
      var nk = [SHO, SHO + 1, HEAD], hd = unit(sub(P[HEAD].p, mix(P[SHO].p, P[SHO + 1].p, 0.5))), chin = -0.75 * df * save + (df > 0 ? -0.35 * save : 0) + 0.12 * laid; pull(F, CHEST, nk, hd, unit(add(fr.cu, mul(fr.cf, Math.tan(clamp(chin, -0.5, 0.8))))), 11, PULL.neck * (T + 0.6 * lame), h);
      for (k = 0; k < 2; k++) {
        var sg = k ? -1 : 1, th = unit(sub(P[KNEE + k].p, P[HIP + k].p)), sh = unit(sub(P[ANK + k].p, P[KNEE + k].p)), hold = out(st.leg[k][0], fr.hf, fr.hu, fr.hs), bent = st.leg[k][1], thW, knee;
        var going = k === F.stepLeg && low > 0.55 && t < 0.7 ? 1 : 0, leg = [HIP + k, KNEE + k], shin = [KNEE + k, ANK + k];
        if (going) { thW = unit(add(add(mul(Y, -0.70), mul(dir, 0.80)), mul(fr.hs, 0.10 * sg))); knee = t < late + 0.16 ? 1.25 : 0.30 + 0.35 * Math.max(0, -df); }      // the step that might have saved him: the foot up, over, and down
        else { thW = unit(add(add(mul(fr.hu, -1), mul(fr.hf, 0.45 + 1.15 * Math.max(0, -df))), mul(fr.hs, 0.18 * sg))); knee = 0.9 + 0.9 * Math.max(0, -df) + 0.15 * Math.max(0, df); }
        var give = going ? 1 : lerp(1, 0.30, save);      // the leg he stands on gives way
        var soft = unit(add(add(mul(fr.hu, -1), mul(fr.hf, 0.22 + (k ? 0.18 : 0))), mul(fr.hs, 0.26 * sg)));
        thW = unit(mix(mix(hold, thW, save), soft, laid)); knee = lerp(lerp(bent, knee, save), k ? 0.62 : 0.28, laid);
        pull(F, PELVIS, leg, th, thW, going ? 12 : 8, PULL.hip * (T * (going ? 0.55 : give) * (1 - 0.9 * laid) + lame), h);
        // the knee bends about the hips' cross axis: the shin goes back from the thigh
        var ka = unit(off(fr.hs, th), fr.hs); pull(F, leg, shin, sh, turned(th, ka, -knee), 9, PULL.knee * (T * give * (1 - 0.9 * laid) + 0.8 * lame), h);
        var ft = unit(sub(P[TOE + k].p, P[ANK + k].p)), ff = cross(mul(sh, -1), ka); pull(F, shin, [ANK + k, TOE + k], ft, unit(add(ff, mul(sh, lerp(0.25, 0.75, laid)))), 9, PULL.ankle * (0.7 * T * give * (1 - 0.8 * laid) + 0.5 * lame), h);
        // the arms: out towards the ground on the side he falls to, or up in front of him
        var up = unit(sub(P[ELB + k].p, P[SHO + k].p)), lo = unit(sub(P[HAND + k].p, P[ELB + k].p)), ho = out(st.arm[k][0], fr.cf, fr.cu, fr.cs), near = clamp(0.5 + 0.9 * ds * sg, 0, 1), arm = [SHO + k, ELB + k], fore = [ELB + k, HAND + k];
        var reach = unit(add(add(mul(dir, 0.85), mul(Y, -0.55)), mul(fr.cs, sg * (0.30 + 0.35 * Math.max(0, -df))))), guard = unit(add(add(mul(fr.cf, 0.8), mul(fr.cu, -0.35)), mul(fr.cs, 0.15 * sg)));
        var aw = Math.abs(ds) > 0.35 ? unit(mix(guard, reach, near)) : reach, el = Math.abs(ds) > 0.35 ? lerp(1.0, 0.35, near) : 0.42, slack = unit(add(add(mul(fr.cu, -0.75), mul(fr.cs, 0.62 * sg)), mul(fr.cf, 0.10)));
        aw = unit(mix(mix(ho, aw, save), slack, laid)); el = lerp(lerp(st.arm[k][1], el, save), k ? 0.75 : 0.5, laid);
        pull(F, CHEST, arm, up, aw, 13, PULL.shoulder * (T * (1 - 0.9 * laid) + 0.7 * lame), h);
        var fold = unit(off(save > 0.3 && laid < 0.5 ? mix(Y, mul(fr.cs, -1), 0.5) : fr.cf, up), fr.cf), ea = unit(cross(fold, up)); pull(F, arm, fore, lo, turned(up, ea, -el), 12, PULL.elbow * (T * (1 - 0.88 * laid) + 0.6 * lame), h);
      }
    }

    // ------------------------------------------------------------ how far joints go
    function joints(F, fr) {
      var P = F.P, k;
      // the back
      var f = dot(fr.cu, fr.hf), u = dot(fr.cu, fr.hu), s = dot(fr.cu, fr.hs), a = Math.atan2(f, u), b = Math.asin(clamp(s, -1, 1)), a1 = clamp(a, -0.40, 1.15), b1 = clamp(b, -0.5, 0.5);
      if (a !== a1 || b !== b1) limit(F, PELVIS, CHEST, fr.cu, unit(add(add(mul(fr.hf, Math.sin(a1) * Math.cos(b1)), mul(fr.hu, Math.cos(a1) * Math.cos(b1))), mul(fr.hs, Math.sin(b1)))));
      // and its turn: the shoulders against the hips
      var flat = unit(off(fr.hs, fr.cu), fr.cs), tw = Math.atan2(dot(cross(flat, fr.cs), fr.cu), dot(flat, fr.cs)); if (Math.abs(tw) > 0.6) limit(F, PELVIS, CHEST, fr.cs, turned(flat, fr.cu, clamp(tw, -0.6, 0.6)));
      // the neck
      var mid = mix(P[SHO].p, P[SHO + 1].p, 0.5), hd = unit(sub(P[HEAD].p, mid)), hf = dot(hd, fr.cf), hu = dot(hd, fr.cu), ha = Math.atan2(hf, hu), h1 = clamp(ha, -0.75, 0.95); if (ha !== h1) limit(F, CHEST, [SHO, SHO + 1, HEAD], hd, unit(add(mul(fr.cf, Math.sin(h1)), mul(fr.cu, Math.cos(h1)))));
      for (k = 0; k < 2; k++) {
        var sg = k ? -1 : 1, th = unit(sub(P[KNEE + k].p, P[HIP + k].p)), sh = unit(sub(P[ANK + k].p, P[KNEE + k].p)), leg = [HIP + k, KNEE + k], shin = [KNEE + k, ANK + k];
        // the hip: back a little, forward a lot, out more than in
        var x = dot(th, fr.hf), y = -dot(th, fr.hu), z = dot(th, fr.hs) * sg, fl = Math.atan2(x, y), ab = Math.asin(clamp(z, -1, 1)), f1 = clamp(fl, -0.42, 2.1), z1 = clamp(ab, -0.30, 0.85);
        if (fl !== f1 || ab !== z1) { if (fl < -2.4) f1 = 2.1; limit(F, PELVIS, leg, th, unit(add(add(mul(fr.hf, Math.sin(f1) * Math.cos(z1)), mul(fr.hu, -Math.cos(f1) * Math.cos(z1))), mul(fr.hs, Math.sin(z1) * sg)))); }
        hinge(F, leg, shin, th, sh, unit(off(fr.hs, th), fr.hs), 0.75, 2.45);
        // the ankle: the foot stays in line with the shin
        var ka = kneeAxis(th, sh, fr.hs), ff = cross(mul(sh, -1), ka), ft = unit(sub(P[TOE + k].p, P[ANK + k].p)), q = Math.atan2(dot(ft, sh), dot(ft, ff)), r = Math.asin(clamp(dot(ft, ka), -1, 1)), q1 = clamp(q, -0.25, 1.05), r1 = clamp(r, -0.3, 0.3);
        if (q !== q1 || r !== r1) limit(F, shin, [ANK + k, TOE + k], ft, unit(add(add(mul(ff, Math.cos(q1) * Math.cos(r1)), mul(sh, Math.sin(q1) * Math.cos(r1))), mul(ka, Math.sin(r1)))));
        // the shoulder goes almost anywhere but through the chest
        var up = unit(sub(P[ELB + k].p, P[SHO + k].p)), lo = unit(sub(P[HAND + k].p, P[ELB + k].p)), arm = [SHO + k, ELB + k], fore = [ELB + k, HAND + k], ux = dot(up, fr.cf), uz = dot(up, fr.cs) * sg, uy = dot(up, fr.cu);
        var back = Math.max(-0.80, -0.95 + 0.4 * Math.max(0, uy)), into = ux > 0 ? -0.62 : -0.12; if (ux < back || uz < into) { var n = [Math.max(ux, back), uy, Math.max(uz, into)], rest = Math.sqrt(Math.max(1 - n[0] * n[0] - n[2] * n[2], 0.01)); n[1] = uy < 0 ? -rest : rest; limit(F, CHEST, arm, up, unit(add(add(mul(fr.cf, n[0]), mul(fr.cu, n[1])), mul(fr.cs, n[2] * sg)))); }
        var bow = unit(off(Math.abs(uy) > 0.8 || ux < 0.3 ? mul(fr.cs, -1) : mul(unit(add(mul(fr.cs, -1), mul(fr.cu, -sg * 0))), 1), up), mul(fr.cs, -1)); hinge(F, arm, fore, up, lo, bow, 1.75, 2.45);
      }
    }
    function kneeAxis(th, sh, side) { var a = cross(sh, th), l = len(a), b = unit(off(side, th), side); return l > 0.12 ? unit(mix(b, mul(a, 1 / l), clamp((l - 0.12) / 0.3, 0, 1)), b) : b; }
    // a hinge: bends one way, about an axis that can itself be turned by 'free', and no further than 'most'
    function hinge(F, A, B, a, b, ax, free, most) {
      var n = cross(b, a), l = len(n), d = dot(a, b), an = Math.atan2(l, d); if (l < 0.03 && d > 0) return;
      var m = l > 1e-6 ? mul(n, 1 / l) : ax, c = clamp(dot(m, ax), -1, 1), t = Math.acos(c); if (t <= free && an <= most) return;
      if (c < 0 && an < 1.2 && t > 2.0) { limit(F, A, B, b, a); return; }      // bent the wrong way: straight again
      var s = Math.atan2(dot(cross(ax, m), a), dot(ax, m)); m = turned(ax, a, clamp(s, -free, free)); limit(F, A, B, b, turned(a, m, -Math.min(an, most)));
    }

    // ------------------------------------------------------------ one short moment
    // the points of the surface, each with the masses that carry it and how much of it each does
    function skinOf(F, ch) {
      if (!ch.hull || !ch.hull.length) return null; var B = F.B, s = function (l, w) { return Math.sqrt(Math.max(l * l - w * w, 1e-6)); }, hw = B[0][2] / 2, sw = B[3][2] / 2, lb = s((B[1][2] + B[2][2]) / 2, hw), lc = s((B[4][2] + B[5][2]) / 2, sw);
      return ch.hull.map(function (h) {
        var part = h[0], w; if (part < 2) { var up = clamp((part ? -h[2] / lc : h[2] / lb), 0, 1), rt = clamp(0.5 + h[3] / (2 * (part ? sw : hw)), 0, 1); w = [(1 - up) * rt, (1 - up) * (1 - rt), up]; }
        else if (PARTS[part].length < 2) w = [1]; else { var k = part & 1 ? 0 : 1, o = 8 + 5 * k, L = part < 5 ? B[o + 3][2] : part < 7 ? B[o + 4][2] : part < 11 ? B[o][2] : part < 13 ? B[o + 1][2] : B[o + 2][2], t = clamp(h[1] / L, 0, 1); w = [1 - t, t]; }
        w = w.map(function (x) { return x < LEAST ? 0 : x; }); return { part: part, x: h[1], y: h[2], z: h[3], r: h[4], m: PARTS[part], w: w, s: w.reduce(function (a, b) { return a + b * b; }, 0) };
      });
    }
    // where a part is and how it is turned: from the places X of the masses
    function partFrames(X, fr, foot) {
      var o = [], sm = mix(X[SHO], X[SHO + 1], 0.5), hd = unit(sub(X[HEAD], sm)), hu = unit(mix(fr.cu, hd, 0.8)), gz = unit(off(fr.cf, hu), fr.cf), k;
      o[0] = [mix(X[HIP], X[HIP + 1], 0.5), fr.hf, fr.hu, fr.hs]; o[1] = [sm, fr.cf, fr.cu, fr.cs]; o[2] = [X[HEAD], gz, hu, unit(cross(gz, hu))];
      for (k = 0; k < 2; k++) {
        var up = unit(sub(X[ELB + k], X[SHO + k])), lo = unit(sub(X[HAND + k], X[ELB + k])), th = unit(sub(X[KNEE + k], X[HIP + k])), sh = unit(sub(X[ANK + k], X[KNEE + k])), ka = kneeAxis(th, sh, fr.hs), f = footFrame(X[ANK + k], X[TOE + k], sh, ka, foot && foot[k]);
        o[3 + k] = [X[SHO + k], up, Y, Y]; o[5 + k] = [X[ELB + k], lo, Y, Y]; o[7 + k] = [X[HAND + k], lo, Y, Y]; o[9 + k] = [X[HIP + k], th, unit(cross(ka, th)), ka]; o[11 + k] = [X[KNEE + k], sh, unit(cross(ka, sh)), ka]; o[13 + k] = [X[ANK + k], f[0], f[1], ka];
      }
      return o;
    }
    // the foot: which way its toes point and which way is up from its sole, from the ankle and a point near the toes
    function footFrame(a, t, sh, ax, Q) { var d = unit(sub(t, a)), nn = unit(cross(ax, d)), drop = Q ? Math.asin(clamp(Q.ah * 0.75 / len(sub(t, a)), 0, 0.9)) : 0; if (dot(nn, sh) > 0) nn = mul(nn, -1); d = unit(add(mul(d, Math.cos(drop)), mul(nn, Math.sin(drop)))); return [d, unit(off(nn, d))]; }
    /* Every point of it out of the ground and out of the things that lie about. X: the places of the masses, set anew; fr: how
       they are turned; most: the last part that is looked at; keep: how much of it is asked for, 0 to 1 */
    function outOf(F, X, fr, env, boxes, most, keep, hit) {
      var H = F.hull, T = partFrames(X, fr, F.foot), i, j, k, last = -1, A; for (i = 0; i < H.length; i++) {
        var h = H[i]; if (h.part > most || h.part > 6 && h.part < 9 && most < 14) continue; if (h.part !== last) { last = h.part; A = T[last]; }
        var o = A[0], p = [o[0] + A[1][0] * h.x + A[2][0] * h.y + A[3][0] * h.z, o[1] + A[1][1] * h.x + A[2][1] * h.y + A[3][1] * h.z, o[2] + A[1][2] * h.x + A[2][2] * h.y + A[3][2] * h.z], y = env.terrain(p[0], p[2]), d = (y + h.r - p[1]) * keep;
        if (d > LEAST) { var n = slope(env, p); move(h, n, d * n[1]); }
        if (boxes) for (j = 0; j < boxes.length; j++) { var b = inBox(p, h.r + 0.004, boxes[j]); if (b) move(h, [b[0], b[1], b[2]], b[3]); }
      }
      function move(h, n, d) {
        for (k = 0; k < h.m.length; k++) { var q = h.m[k], a = d * h.w[k] / h.s; if (a <= 0) continue; X[q] = mad(X[q], n, a); if (hit) hit(q, n, a); }
        // the part goes with its masses at once, so that its next point sees where it is now
        var c = 0; for (k = 0; k < h.m.length; k++) c += h.w[k]; A[0] = mad(A[0], n, d * c * 0.9);
      }
    }
    function slope(env, p) { var e = 0.02, nx = (env.terrain(p[0] - e, p[2]) - env.terrain(p[0] + e, p[2])) / (2 * e), nz = (env.terrain(p[0], p[2] - e) - env.terrain(p[0], p[2] + e)) / (2 * e); if (nx * nx + nz * nz > 9) nx = nz = 0; return unit([nx, 1, nz]); }      // (the face of a step is not a slope)
    // what lies about, and what floor there is (env.things, env.friction: js/stumble.js): the boxes near enough to matter
    function near(env, F) {
      if (!env.things) return null; var c = F.P[2].p, o = []; env.things.forEach(function (w) { var a = w.at[0] - c[0], b = w.at[1] - c[2], far = 2.2 * F.g + (w.size[0] + w.size[2]) / 2; if (a * a + b * b > far * far) return; var y = env.terrain(w.at[0], w.at[1]); o.push({ x: w.at[0], z: w.at[1], c: Math.cos(w.yaw || 0), s: Math.sin(w.yaw || 0), hx: w.size[0] / 2, hz: w.size[2] / 2, top: y + w.size[1], low: y - 0.5 }); }); return o.length ? o : null;
    }
    // how far a ball of radius r at p is inside a box, and which way out is
    function inBox(p, r, w) {
      var dx = p[0] - w.x, dz = p[2] - w.z, x = dx * w.c + dz * w.s, z = -dx * w.s + dz * w.c, y = p[1], ax = Math.abs(x) - w.hx, az = Math.abs(z) - w.hz, ay = y - w.top; if (ax >= r || az >= r || ay >= r || y < w.low) return null; var n, k;
      if (ax <= 0 && az <= 0 && ay <= 0) { if (ay >= ax && ay >= az) { n = [0, 1, 0]; k = r - ay; } else if (ax >= az) { n = [x < 0 ? -1 : 1, 0, 0]; k = r - ax; } else { n = [0, 0, z < 0 ? -1 : 1]; k = r - az; } }
      else { var ex = Math.max(ax, 0), ez = Math.max(az, 0), ey = Math.max(ay, 0), l = Math.sqrt(ex * ex + ey * ey + ez * ez); if (l >= r) return null; n = [ex / l * (x < 0 ? -1 : 1), ey / l, ez / l * (z < 0 ? -1 : 1)]; k = r - l; }
      return k > LEAST ? [n[0] * w.c - n[2] * w.s, n[1], n[0] * w.s + n[2] * w.c, k] : null;
    }
    function rub(q, n, k, mu) { var s = off(sub(q.p, q.q), n), l = len(s); if (l > 1e-9) q.p = mad(q.p, s, -Math.min(1, mu * k / l)); }      // friction: no more than its share of what bears it
    function things(P, all, T) {
      var i, j, k; for (j = 0; j < T.things.length; j++) { var w = T.things[j], b; for (i = 0; i < all.length; i++) { b = inBox(all[i].p, all[i].r, w); if (b) { all[i].p = mad(all[i].p, b, b[3]); if (b[1] > 0.3) all[i].n += b[3]; else all[i].side = true; rub(all[i], b, b[3], all[i].mu); } }
        for (i = 0; i < BETWEEN.length; i++) { k = BETWEEN[i]; var A = P[k[0]], B = P[k[1]], m = mix(A.p, B.p, 0.5), rr = (A.r + B.r) / 2; b = inBox(m, rr, w); if (b) { A.p = mad(A.p, b, b[3]); B.p = mad(B.p, b, b[3]); if (b[1] > 0.3) { A.n += b[3]; B.n += b[3]; } } } }
    }
    function moment(F, env, h, T) {
      var P = F.P, all = T.all, i, j, q, c, slow = 0.12 + (F.met ? 2.2 * smooth(0.4, 1.6, F.t - F.met) : 0), fr = frames(F), low = clamp((mix(P[0].p, P[1].p, 0.5)[1] - T.g0) / (0.92 * F.g), 0, 1.2);
      if (F.push && F.push.t < F.push.over) { var sh = Math.min(h, F.push.over - F.push.t) / F.push.over; for (i = 0; i < N0; i++) P[i].v = mad(P[i].v, F.push.J, F.push.near[i] * sh * P[i].w); F.push.t += h; }
      // which way he is going: where his weight is heading, seen from his feet
      if (!F.met && F.push && F.push.t >= F.push.over) { var cx = 0, cz = 0; for (i = 0; i < N0; i++) { q = P[i]; cx += q.m * (q.p[0] + q.v[0] / 3.2); cz += q.m * (q.p[2] + q.v[2] / 3.2); } cx = cx / (1.0465 * F.m) - (P[ANK].p[0] + P[ANK + 1].p[0]) / 2; cz = cz / (1.0465 * F.m) - (P[ANK].p[2] + P[ANK + 1].p[2]) / 2; var fl = Math.sqrt(cx * cx + cz * cz); if (fl > 0.06 * F.g) F.way = unit(mix(F.way, [cx / fl, 0, cz / fl], 1 - Math.exp(-h / 0.05)), F.way); }
      if (F.tug) F.tug.on.forEach(function (q) { P[q[0]].v = mad(P[q[0]].v, F.tug.f, q[1] * h); });
      muscles(F, fr, h, low); joints(F, fr); joints(F, fr);
      for (i = 0; i < all.length; i++) { q = all[i]; q.v = mul(q.v, 1 - slow * h); q.v[1] -= G * h; var l = len(q.v), top = 14 * Math.sqrt(F.g); if (l > top) q.v = mul(q.v, top / l); q.q = q.p; q.p = mad(q.p, q.v, h); q.n = 0; q.side = false; }
      for (j = 0; j < 3; j++) {
        for (i = 0; i < F.B.length; i++) { c = F.B[i]; apart(P[c[0]], P[c[1]], c[2]); }
        for (i = 0; i < F.far.length; i++) { c = F.far[i]; var A = P[c[0]], B = P[c[1]], d = sub(A.p, B.p); if (dot(d, d) < c[2] * c[2]) apart(A, B, c[2]); }
        F.rods.forEach(function (r) { apart(r.a, r.b, r.L); });
        for (i = 0; i < all.length; i++) ground(all[i], env, T); if (T.things) things(P, all, T);
        if (F.hull) {
          var X = P.map(function (q) { return q.p; }); outOf(F, X, fr, env, T.things, 14, 1, function (i, n, k) { P[i].p = X[i]; if (n[1] > 0.3) P[i].n += k; rub(P[i], n, k, env.friction ? P[i].mu * Math.min(env.friction(P[i].p[0], P[i].p[2]) / 0.7, 1.5) : P[i].mu); X[i] = P[i].p; });
        }
      }
      for (i = 0; i < all.length; i++) {
        q = all[i]; var vy = q.v[1], v = mul(sub(q.p, q.q), 1 / h); if (q.n > 0) { if (v[1] > 0) v[1] = Math.min(v[1], 0.05); if (q.off > 0.10 && -vy > 0.35) T.ev.push({ type: 'thud', part: q.part, hard: -vy, share: q.m / F.m, pos: q.p.slice() }); q.off = 0; q.on += h; } else { q.off += h; q.on = 0; } q.v = grain3(v); q.p = grain3(q.p);
      }
      F.way = grain3(F.way);
      // down for good once the hips, the back or a shoulder lies on the ground
      if (!F.met) for (i = 0; i < 5; i++) if (P[i].n > 0) F.met = F.t; F.t += h;
    }
    function apart(a, b, L) { var x = b.p[0] - a.p[0], y = b.p[1] - a.p[1], z = b.p[2] - a.p[2], l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-9) return; var k = (l - L) / (l * (a.w + b.w)); a.p = [a.p[0] + x * k * a.w, a.p[1] + y * k * a.w, a.p[2] + z * k * a.w]; b.p = [b.p[0] - x * k * b.w, b.p[1] - y * k * b.w, b.p[2] - z * k * b.w]; }
    function ground(q, env, T) {
      var y = env.terrain(q.p[0], q.p[2]), d = y + q.r - q.p[1]; if (d <= LEAST) return; var n = slope(env, q.p), k = d * n[1]; q.p = mad(q.p, n, k); q.n += k;
      rub(q, n, k, env.friction ? q.mu * Math.min(env.friction(q.p[0], q.p[2]) / 0.7, 1.5) : q.mu);
    }

    // ------------------------------------------------------------ the step the core hands over
    function step(S, ch, inp, st, env, dt) {
      if (S.mode === 'rise') return M.fall.rise.step(S, ch, inp, st, over(env), dt);
      var F = S.fall, P = F.P, n, i, T; S.t += dt; S.flash = [0, 0];
      if (!F.asleep) {
        n = Math.max(1, Math.ceil(dt * 960)); T = { all: P.concat.apply(P, F.rods.map(function (r) { return [r.a, r.b]; })), ev: S.events, g0: env.terrain(P[2].p[0], P[2].p[2]), things: near(env, F) };
        for (i = 0; i < n; i++) moment(F, env, dt / n, T);
        // he tries for as long as there is something to try; lying down, he lets go
        F.tone = F.met ? Math.max(0.10, F.tone * Math.exp(-dt / 0.22)) : 1;
        var fast = 0; P.forEach(function (q) { fast = Math.max(fast, len(q.v)); }); F.prop = !F.met && F.t > 0.8 && fast < 0.5 ? (F.prop || 0) + dt : 0; if (F.prop > 0.25) F.met = F.t;      // (on hands and knees he does not stay: he sinks down)
        F.still = F.met && fast < 0.10 ? F.still + dt : 0; if (F.still > 0.7 || F.t > 9) F.asleep = true;
        F.rods.forEach(function (r) { var d = unit(sub(r.b.p, r.a.p)), f = off(Y, d), l = len(f); if (r.a.n + r.b.n > 0 && l > 0.05) { f = mul(f, 1 / l); var s = r.kind === 'shield' ? f : cross(d, f), want = dot(r.up, s) < 0 ? mul(s, -1) : s; r.up = unit(mix(r.up, want, 1 - Math.exp(-dt / 0.09))); } r.up = grain3(unit(off(r.up, d), Y)); });
      }
      F.lying = F.asleep || F.met && F.t - F.met > 0.8 && F.still > 0 ? (F.lying || 0) + dt : 0;
      S.pose = S.local = pose(S, ch, F, env); var r = S.pose.root; S.px = r[0]; S.pz = r[2]; S.x += 0; S.y = S.lastY = r[1];
      S.stats = { Fr: 0, stride: 0, period: 1, duty: 1, run: 0, phases: ch.gait.walk.phases, v: 0, gait: 'Down', steps: 0, air: 0, idlePeriod: M.idlePeriod(ch), asleep: F.asleep };
      if (F.then && F.lying > F.then.after && M.fall.rise) M.fall.rise.up(S, ch, env, F.then);
    }

    // the ground with the things on it: what hands and knees find when he gets up
    function over(env) {
      if (!env.things) return env; if (env.over && env.over.of === env.things) return env.over; var o = Object.assign({}, env); delete o.over; delete o.friction; o.things = null; o.of = env.things;
      o.terrain = function (x, z) { var y = env.terrain(x, z); z = z || 0; env.things.forEach(function (w) { var a = x - w.at[0], b = z - w.at[1], c = Math.cos(w.yaw || 0), s = Math.sin(w.yaw || 0); var ex = Math.max(Math.abs(a * c + b * s) - w.size[0] / 2, 0), ez = Math.max(Math.abs(-a * s + b * c) - w.size[2] / 2, 0), d = Math.sqrt(ex * ex + ez * ez); if (d < 0.14) y = Math.max(y, lerp(env.terrain(w.at[0], w.at[1]) + w.size[1], y, smooth(0, 0.14, d))); }); return y; };      // (with no sharp edge: a hand feels its way)
      env.over = o; return o;
    }

    // ------------------------------------------------------------ and back to a pose
    function pose(S, ch, F, env) {
      var P = F.P, fr = frames(F), mid = mix(P[0].p, P[1].p, 0.5), sm = mix(P[3].p, P[4].p, 0.5), breath = F.out ? 0.5 : 1;
      var root0 = mad(mid, fr.hu, F.rootUp), chest = mad(sm, fr.cu, F.hz), hd = unit(sub(P[HEAD].p, sm)), hu = unit(mix(fr.cu, hd, 0.8)), gz = unit(off(fr.cf, hu), fr.cf), hside = unit(cross(gz, hu));
      var o = { kind: ch.kind, down: true, heading: S.h, pitch: 0, crouch: 0, pack: 0, lean: 0, root: root0, chest: chest, u: unit(sub(chest, root0)), cu: fr.cu, hu: fr.hu, hside: hside, f: fr.cf, side: fr.cs, head: P[HEAD].p.slice(), gaze: gz, legs: [], arms: [], props: [] };
      for (var k = 0; k < 2; k++) {
        var a = P[ANK + k].p, kn = P[KNEE + k].p, hp = P[HIP + k].p, t = P[TOE + k].p, th = unit(sub(kn, hp)), sh = unit(sub(a, kn)), Q = F.foot[k], leg = { hip: hp.slice(), knee: kn.slice(), ankle: a.slice(), heel: null, toe: null, ball: t.slice(), planted: P[ANK + k].n > 0, target: null, side: k ? -1 : 1 };
        if (Q) { var ax = kneeAxis(th, sh, fr.hs), ff = footFrame(a, t, sh, ax, Q), d = ff[0], nn = ff[1]; leg.heel = mad(mad(a, d, -Q.hb), nn, -Q.ah); leg.ball = mad(mad(a, d, Q.fb), nn, -Q.ah); leg.toe = mad(leg.ball, d, Q.toe); leg.across = ax; }
        o.legs.push(leg); o.arms.push({ shoulder: P[SHO + k].p.slice(), elbow: P[ELB + k].p.slice(), hand: P[HAND + k].p.slice(), side: k ? -1 : 1 });
      }
      F.worn.forEach(function (w) { o.props.push(ride(carried(w, fr, chest), env)); }); F.rods.forEach(function (r) { o.props.push(propNow(r)); }); return o;
    }
    // what is worn keeps its place on the body
    function carried(w, fr, chest) { var o = {}, k; for (k in w.w) { var q = w.l[k]; if (!q) o[k] = w.w[k]; else { var v = add(add(mul(fr.cf, q[1]), mul(fr.cu, q[2])), mul(fr.cs, q[3])); o[k] = q[0] ? v : add(chest, v); } } return o; }
    // slung on the back or in its sheath it gives way to the ground: it slides up along itself, and is lifted for the rest
    function ride(w, env) {
      var d = w.dir, need = Math.max(env.terrain(w.muzzle[0], w.muzzle[2]) + 0.03 - w.muzzle[1], 0), s = d[1] < 0 ? Math.min(need / Math.max(-d[1], 0.35), 0.5) : 0, by = [-d[0] * s, Math.max(need, -d[1] * s), -d[2] * s], a = add(w.o, by), k;
      by[1] += Math.max(env.terrain(a[0], a[2]) + 0.03 - a[1], 0); a = add(w.magB, by); by[1] += Math.max(env.terrain(a[0], a[2]) + 0.03 - a[1], 0); if (need > 0 || by[1] > 0) for (k in w) if (Array.isArray(w[k]) && w[k].length === 3 && k !== 'dir' && k !== 'up') w[k] = add(w[k], by); return w;
    }
    function propNow(r) {
      var D = r.own || M.PROPS[r.kind], o = r.a.p, d = unit(sub(r.b.p, o)), n = r.up; function pt(a) { return a ? add(add(o, mul(d, a[0])), mul(n, a[1])) : null; }
      return { kind: r.kind, o: o.slice(), muzzle: pt([D.len, 0]), body: pt([D.body, 0]), grip: pt(D.grip), gripLow: pt(D.gripLow), fore: pt(D.fore), magA: pt(D.magA), magB: pt(D.magB), dir: d, up: n.slice(), flash: 0, stow: 0 };
    }

    // ------------------------------------------------------------ the core asks here
    M.fall = {
      knock: knock, down: down,
      // before a step of the core: a push that is on its way
      before: function (S, ch, inp, env, dt) {
        var w = S.shove; if (!w) return inp; if (w.wait == null) { S.shove = null; var o = Object.assign({}, inp); o.hit = w.hit; return o; }
        if (w.hit) { var a = Object.assign({}, inp); a.hit = w.hit; w.hit = null; return a; } w.wait -= dt; if (w.wait <= 0) { S.shove = null; down(S, ch, env, w.blow); } return inp;
      },
      step: step,
      // for js/rise.js, which gets him up again
      inner: { frames: frames, points: points, pose: pose, propNow: propNow, over: over, grain3: grain3, outOf: outOf, partFrames: partFrames }
    };
    return { knock: knock, tug: tug, held: held, SHARE: SHARE, PART: PART };
  };
});
