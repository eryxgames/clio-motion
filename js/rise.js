// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - getting up again
   Somebody lies as he fell (js/fall.js), any way round. He looks up, gathers himself, and gets on his feet: from the back by
   sitting up on one arm and coming forward over his feet, from the front by hands and knees and one foot set forward, from
   the side whichever is nearer. Nothing is recorded: the places his hands, knees and feet take on the ground are worked out
   from how he lies and how long his limbs are, the trunk goes from one support to the next, and what goes through the ground,
   through himself or would stretch a bone is put right in every moment. The last part goes over into the core's own standing,
   so he can walk on without a stop.

     var Fall = ClioFall(ClioMotion), Rise = ClioRise(ClioMotion);
     Rise.up(S, ch, env, { to: 1.57 })      // once he is down (S.mode is 'fall'); from then on S.mode is 'rise', then 'ground'
         to     the heading he would like to have in the end; otherwise whatever is nearest
         way    'sit' or 'knees'; otherwise by how he lies
         pace   1 as a grown person does, about three seconds; less when hurt or old                    (1)
         fetch  what he dropped is picked up again, if it lies near enough                              (true)
     or in one go: Fall.knock(S, ch, env, { push: [...], up: 1.5 }) - and he gets up when he has lain still for 1.5 s
     S.events: { type: 'rise', way }, { type: 'set', part: 'hand' | 'knee' | 'foot', hard, pos } for each support he takes, { type: 'up' }
     S.lost: what still lies on the ground, as props; { type: 'fetched', kind } when he has it back                                       */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioRise = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var Y = [0, 1, 0], HIP = 0, BELLY = 2, SHO = 3, HEAD = 5, ELB = 6, HAND = 8, KNEE = 10, ANK = 12, TOE = 14, N0 = 16;
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a, d) { var l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : d || [1, 0, 0]; }
  function off(a, n) { return mad(a, n, -dot(a, n)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }      // (starts and stops without a jerk)
  function soft(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function wrap(a) { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; }
  function turned(v, k, a) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), w = cross(k, v); return [v[0] * c + w[0] * s + k[0] * d, v[1] * c + w[1] * s + k[1] * d, v[2] * c + w[2] * s + k[2] * d]; }
  // a body's three ways - forward, up, to the right - as one turn, and back
  function qOf(u, s) {
    u = unit(u, Y); s = unit(off(s, u), [0, 0, 1]); var f = cross(u, s), t = f[0] + u[1] + s[2], r;
    if (t > 0) { r = Math.sqrt(1 + t) * 2; return [(u[2] - s[1]) / r, (s[0] - f[2]) / r, (f[1] - u[0]) / r, r / 4]; }
    if (f[0] > u[1] && f[0] > s[2]) { r = Math.sqrt(1 + f[0] - u[1] - s[2]) * 2; return [r / 4, (u[0] + f[1]) / r, (s[0] + f[2]) / r, (u[2] - s[1]) / r]; }
    if (u[1] > s[2]) { r = Math.sqrt(1 + u[1] - f[0] - s[2]) * 2; return [(u[0] + f[1]) / r, r / 4, (s[1] + u[2]) / r, (s[0] - f[2]) / r]; }
    r = Math.sqrt(1 + s[2] - f[0] - u[1]) * 2; return [(s[0] + f[2]) / r, (s[1] + u[2]) / r, r / 4, (f[1] - u[0]) / r];
  }
  function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
  function slerp(a, b, t) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1, k0, k1, o, l; d = Math.abs(d);
    if (d > 0.9995) { k0 = 1 - t; k1 = t; } else { o = Math.acos(d); k0 = Math.sin((1 - t) * o) / Math.sin(o); k1 = Math.sin(t * o) / Math.sin(o); }
    k1 *= s; o = [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1, a[3] * k0 + b[3] * k1]; l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]); return o.map(function (x) { return x / l; });
  }
  // from one direction to another over the sphere; from one to its opposite by way of 'by'
  function arc(a, b, t, by, wide) {
    var c = clamp(dot(a, b), -1, 1), round = Math.max(1 - soft(-0.97, -0.60, c), (wide || 0) * (1 - soft(-0.4, 0.3, c))), way = null, o, s; if (c > 0.9995) return unit(mix(a, b, t));
    if (c > -0.999) { o = Math.acos(c); s = Math.sin(o); way = unit(add(mul(a, Math.sin((1 - t) * o) / s), mul(b, Math.sin(t * o) / s))); if (round <= 0) return way; }
    var m = unit(add(off(by || Y, a), mul(off([0.31, 0.2, 0.93], a), 0.05))), u = t < 0.5 ? arc(a, m, 2 * t, Y) : arc(m, b, 2 * t - 1, Y); return way ? unit(mix(way, u, round), u) : u;
  }
  function copy(o) { if (Array.isArray(o)) return o.map(copy); if (o && typeof o === 'object') { var r = {}, k; for (k in o) r[k] = copy(o[k]); return r; } return o; }

  return function (M) {
    var I = M.fall && M.fall.inner; if (!I) throw new Error('js/rise.js needs js/fall.js before it');

    // ------------------------------------------------------------ a body's measures, and a key: how he is at one moment
    function sizes(F) {
      var B = F.B, L = {}; function s(l, w) { return Math.sqrt(Math.max(l * l - w * w, 1e-6)); }
      L.hw = B[0][2] / 2; L.sw = B[3][2] / 2; L.b = s((B[1][2] + B[2][2]) / 2, L.hw); L.c = s((B[4][2] + B[5][2]) / 2, L.sw); L.head = s((B[6][2] + B[7][2]) / 2, L.sw); L.leg = [];
      for (var k = 0; k < 2; k++) { var o = 8 + 5 * k; L.leg.push({ U: B[o][2], W: B[o + 1][2], foot: B[o + 2][2], A: B[o + 3][2], B: B[o + 4][2] }); } L.T = L.b + L.c; return L;
    }
    // where the six points of the trunk are, from the middle of the hips and the two turns
    function trunk(L, k) {
      var hu = turn(k.qh, Y), hs = turn(k.qh, [0, 0, 1]), cu = turn(k.qc, Y), cs = turn(k.qc, [0, 0, 1]), be = mad(k.mid, hu, L.b), sm = mad(be, cu, L.c);
      return [mad(k.mid, hs, L.hw), mad(k.mid, hs, -L.hw), be, mad(sm, cs, L.sw), mad(sm, cs, -L.sw), mad(sm, k.hd, L.head)];
    }
    function key(L, o) {
      var k = { mid: o.mid, qh: qOf(o.hu, o.hs), qc: qOf(o.cu || o.hu, o.cs || o.hs), hd: unit(o.hd), el: [], ha: [], kn: [], an: [], to: [] }, p = trunk(L, k), i, j;
      for (i = 0; i < 2; i++) {
        if (o.hand[i].fix) { k.el.push(o.hand[i].el); k.ha.push(o.hand[i].fix); } else { j = M.ik2(p[SHO + i], o.hand[i].at, L.leg[i].A, L.leg[i].B, o.hand[i].pole); k.el.push(j.mid); k.ha.push(j.end); }
        if (o.foot[i].knee) { k.kn.push(o.foot[i].knee); k.an.push(o.foot[i].at); } else { j = M.ik2(p[HIP + i], o.foot[i].at, L.leg[i].U, L.leg[i].W, o.foot[i].pole); k.kn.push(j.mid); k.an.push(j.end); }
        k.to.push(mad(k.an[i], unit(o.foot[i].dir), L.leg[i].foot));
      }
      return ways(k, p, o);
    }
    function keyNow(L, P) {
      var fr = I.frames({ P: P }), mid = mix(P[0].p, P[1].p, 0.5), sm = mix(P[3].p, P[4].p, 0.5), k = { mid: mid, qh: qOf(fr.hu, fr.hs), qc: qOf(fr.cu, fr.cs), hd: unit(sub(P[HEAD].p, sm)), el: [], ha: [], kn: [], an: [], to: [] }, i;
      for (i = 0; i < 2; i++) { k.el.push(P[ELB + i].p.slice()); k.ha.push(P[HAND + i].p.slice()); k.kn.push(P[KNEE + i].p.slice()); k.an.push(P[ANK + i].p.slice()); k.to.push(P[TOE + i].p.slice()); } return ways(k, P.map(function (q) { return q.p; }));
    }
    // seen from its root, where each limb's end is and which way it bends; a straight one bends as people's do
    function ways(k, p, o) {
      var hf = turn(k.qh, [1, 0, 0]), cf = turn(k.qc, [1, 0, 0]), cu = turn(k.qc, Y); function bend(a, b, c, d) { var l = unit(sub(c, a)), o = off(sub(b, a), l), s = len(o); return unit(add(mul(o, 1), mul(unit(off(d, l), Y), 0.10 * (1 - soft(0.02, 0.12, s))))); }
      k.d = [0, 1].map(function (i) { return [unit(sub(k.ha[i], p[SHO + i])), bend(p[SHO + i], k.el[i], k.ha[i], sub(mul(cf, -0.5), mul(cu, 0.3))), unit(sub(k.an[i], p[HIP + i])), bend(p[HIP + i], k.kn[i], k.an[i], o && o.foot[i].pole || hf), len(sub(k.ha[i], p[SHO + i])), len(sub(k.an[i], p[HIP + i]))]; }); return k;
    }

    // ------------------------------------------------------------ the plan
    /* Each part of him has a row of moves: [from when, till when, to which key, how high over the ground on the way]. Moves of
       one part may lie over each other, and those of different parts do not begin together: the head goes first, the chest
       before the hips. */
    function plan(S, ch, env, F, o) {
      var P = F.P, g = F.g, L = sizes(F), fr = I.frames(F), M0 = mix(P[0].p, P[1].p, 0.5), S0 = mix(P[3].p, P[4].p, 0.5), long = sub(S0, M0), gy = function (p) { return env.terrain(p[0], p[2]); };
      long[1] = 0; if (len(long) < 0.12 * g) { long = [fr.cu[0], 0, fr.cu[2]]; if (len(long) < 0.2) long = mul([fr.cf[0], 0, fr.cf[2]], fr.cu[1] > 0 ? 1 : -1); } var a = unit(long);
      // how he lies: 0 on his front, half a turn on his back, plus with his chest to the right as seen along him
      var ra = [-a[2], 0, a[0]], down = mul(add(fr.cf, fr.hf), 0.5), roll = Math.atan2(dot(down, ra), -down[1]), hTo = o.to != null ? o.to : null, hA = Math.atan2(a[2], a[0]), way = o.way;
      var costSit = Math.max(0, 1.9 - Math.abs(roll)) * 1.4 + (hTo == null ? 0 : 0.70 * Math.abs(wrap(hTo - hA - Math.PI))), costKnees = Math.max(0, Math.abs(roll) - 1.1) * 0.75 + (hTo == null ? 0 : 0.70 * Math.abs(wrap(hTo - hA)));
      if (!way) way = Math.abs(roll) > 1.25 && costSit <= costKnees ? 'sit' : 'knees';
      function on(p, h) { p = p.slice(); p[1] = env.terrain(p[0], p[2]) + h; return p; }
      var R = { way: way, t: 0, L: L, K: {}, tr: {}, pins: [], ev: [], bend: {}, lay: P.map(function (q) { return q.p.slice(); }), pace: 1.12 / (clamp(o.pace || 1, 0.2, 2.5) * (S.habit && S.seed ? 1 + 0.10 * (S.habit.pace || S.habit.arm || 0) : 1)), o: o, seen: 0 }, K = R.K, k; K.now = keyNow(L, P);
      ['mid', 'qh', 'qc', 'hd', 'el0', 'el1', 'ha0', 'ha1', 'kn0', 'kn1', 'an0', 'an1', 'to0', 'to1'].forEach(function (n) { R.tr[n] = []; });
      function move(parts, from, till, to, lift) { parts.split(' ').forEach(function (n) { R.tr[n].push([from, till, to, lift || 0]); }); }
      function pin(i, from, till) { R.pins.push([i, from, till]); }
      function set(t, part, i, hard, share) { R.ev.push({ t: t, part: part, i: i, hard: hard, share: share }); }
      var arm = 0.5 * (L.leg[0].A + L.leg[0].B + L.leg[1].A + L.leg[1].B), kr = 0.058 * g, hr = 0.032 * g, ar = Math.max(0.08 * g, ch.legs[0].foot.ah), ex = ar - 0.08 * g, tr = 0.03 * g, U = L.leg[0].U, W = L.leg[0].W, fl = L.leg[0].foot, T = L.T;
      function flat(fw) { return unit(add(mul(fw, Math.sqrt(1 - 0.0625)), mul(Y, -(ar - tr) / fl))); }
      // a foot with its toes on the ground and its ankle so high; back: the way the rest of it points
      function tip(h, back) { var y = clamp((h - tr) / fl, 0, 0.98); return add(mul(back, Math.sqrt(1 - y * y)), mul(Y, -y)); }
      var fw, rt, f, e, sf, h0;

      if (way === 'knees') {
        fw = a; rt = ra; var shift = 0.105 * g * roll, M1 = on(mad(M0, rt, shift), 0.115 * g), t1 = 0.30 + 0.20, big = Math.abs(roll), tA = 0.22, tB = tA + 0.34 + 0.24 * big;
        // the foot that goes forward: the one of the hip that is freer, otherwise as he is used to
        f = big > 0.35 ? (roll > 0 ? 1 : 0) : S.seed ? S.seed & 1 : 0; e = 1 - f; sf = f ? -1 : 1;
        var Sm = mad(M1, fw, T), wide = 0.13 * g, hand = [0, 1].map(function (i) { var s = i ? -1 : 1; return on(add(mad(Sm, fw, -0.09 * g), mul(rt, s * (L.sw + wide))), hr); });
        if (big > 1.3) {      // over his side first: the free arm and the free knee go across and pull the rest after them
          var sd = roll > 0 ? 1 : -1, top = sd > 0 ? 1 : 0, bot = 1 - top, r1 = sd * Math.max(0.95, big * 0.42), ms = on(mad(M0, rt, 0.105 * g * (roll - r1)), 0.135 * g), rolled = function (v, r) { return turned(v, fw, r); };
          // chest to the right (sd > 0): rt turned about the long axis so that the front looks that way
          var hsS = turned(rt, fw, -r1), csS = turned(rt, fw, -r1 * 0.8), smS = mad(ms, fw, T), handS = [], footS = [];
          handS[top] = { at: on(add(mad(smS, fw, 0.02 * g), mul(rt, sd * 0.36 * g)), hr), pole: add(Y, mul(fw, -0.4)) }; handS[bot] = { at: on(add(mad(smS, fw, 0.10 * g), mul(rt, sd * 0.30 * g)), hr), pole: add(mul(fw, 0.3), mul(Y, -0.2)) };
          footS[top] = { at: on(add(mad(ms, fw, -0.40 * g), mul(rt, sd * 0.10 * g)), 0.09 * g + ex), pole: add(mul(rt, sd), mul(fw, 0.8)), dir: unit(add(mul(fw, -0.6), mul(rt, sd * 0.7))) }; footS[bot] = { at: on(add(mad(ms, fw, -0.80 * g), mul(rt, -sd * 0.02 * g)), 0.07 * g + ex), pole: mul(rt, sd), dir: unit(add(mul(fw, -0.6), mul(rt, sd * 0.7))) };
          K.side = key(L, { mid: ms, hu: fw, hs: hsS, cu: fw, cs: csS, hd: unit(add(fw, mul(Y, 0.18))), hand: handS, foot: footS });
          move('hd', 0, tA + 0.30, 'side'); move('ha' + top + ' el' + top, 0.02, 0.62, 'side', 0.10 * g); move('ha' + bot + ' el' + bot, 0.10, 0.70, 'side', 0.02); move('qc', 0.08, 0.80, 'side'); move('kn' + top + ' an' + top + ' to' + top, 0.06, 0.78, 'side', 0.06 * g); move('kn' + bot + ' an' + bot + ' to' + bot, 0.10, 0.85, 'side'); move('qh mid', 0.16, 0.86, 'side'); tB = 1.12; tA = 0.62; set(0.62, 'hand', HAND + top, 0.5, 0.05);
        } else { K.look = key(L, { mid: M0, hu: fr.hu, hs: fr.hs, cu: fr.cu, cs: fr.cs, hd: unit(add(add(mul(fr.cu, 0.8), mul(Y, 0.5)), mul(fr.cf, -0.1))), hand: [{ fix: K.now.ha[0], el: K.now.el[0] }, { fix: K.now.ha[1], el: K.now.el[1] }], foot: [{ knee: K.now.kn[0], at: K.now.an[0], dir: Y }, { knee: K.now.kn[1], at: K.now.an[1], dir: Y }] }); move('hd', 0, 0.34, 'look'); }
        var legs = [0, 1].map(function (i) { var s = i ? -1 : 1; return { at: on(add(mad(M1, fw, -(U + W) * 0.96), mul(rt, s * 0.12 * g)), 0.09 * g + ex), pole: add(mul(rt, s), mul(Y, -0.3)), dir: tip(0.09 * g + ex, mul(fw, -1)) }; });
        K.flat = key(L, { mid: M1, hu: add(fw, mul(Y, 0.02)), hs: rt, cu: add(fw, mul(Y, 0.10)), cs: rt, hd: unit(add(fw, mul(Y, 0.55))), hand: hand.map(function (p, i) { return { at: p, pole: add(add(mul(Y, 0.8), mul(fw, -0.7)), mul(rt, (i ? -1 : 1) * 0.45)) }; }), foot: legs });
        // hands and knees
        var hm = mix(hand[0], hand[1], 0.5), sy = Math.sqrt(Math.pow(0.975 * arm, 2) - wide * wide) + hm[1], ky = gy(mad(hm, fw, -T)) + kr, hy = ky + 0.985 * U, up = clamp((sy - hy) / T, -0.35, 0.5), d4 = unit(add(mul(fw, Math.sqrt(1 - up * up)), mul(Y, up))), S2 = mad(hm, fw, -0.03 * g); S2[1] = sy; var M2 = mad(S2, d4, -T);
        function kneel(M, i, back) { var s = i ? -1 : 1, n = on(add(mad(M, fw, back), mul(rt, s * (L.hw + 0.02 * g))), kr), dk = unit(add(mul(Y, -0.90), mul(fw, -0.43))), h = tr - fl * dk[1], an = on(mad(n, fw, -Math.sqrt(Math.max(W * W - (h - kr) * (h - kr), 0.01))), h); return { knee: n, at: an, dir: dk }; }
        var kneeE = kneel(M2, e, -0.02 * g), kneeF = kneel(M2, f, -0.05 * g), two = []; two[e] = kneeE; two[f] = kneeF;
        K.four = key(L, { mid: M2, hu: add(d4, mul(Y, -0.04)), hs: rt, cu: add(d4, mul(Y, 0.06)), cs: rt, hd: unit(add(fw, mul(Y, 0.75))), hand: hand.map(function (p, i) { return { at: p, pole: add(mul(fw, -1), mul(rt, (i ? -1 : 1) * 0.5)) }; }), foot: two });
        // one foot forward, the other knee stays; the back comes up, a hand goes to the knee
        var ankF = on(add(mad(kneeE.knee, fw, 0.47 * g), mul(rt, sf * (2 * L.hw + 0.05 * g))), ar), M3 = mad(kneeE.knee, fw, 0.035 * g); M3 = add(M3, mul(rt, sf * (L.hw + 0.02 * g))); M3[1] = kneeE.knee[1] + 0.98 * U;
        var d5 = unit(add(mul(fw, 0.50), mul(Y, 0.86))), S3 = mad(M3, d5, T), kF = M.ik2(mad(M3, rt, sf * L.hw), ankF, U, W, add(fw, Y)), h3 = [], f3 = [];
        h3[f] = { at: add(add(kF.mid, mul(Y, 0.075 * g)), mul(fw, -0.04 * g)), pole: add(mul(rt, sf), mul(fw, -0.5)) }; h3[e] = { at: add(add(mad(S3, Y, -0.50 * g), mul(fw, 0.16 * g)), mul(rt, -sf * (L.sw + 0.05 * g))), pole: add(mul(fw, -1), mul(rt, -sf * 0.3)) };
        f3[e] = kneeE; f3[f] = { at: ankF, pole: add(fw, mul(Y, 0.6)), dir: flat(fw) };
        K.half = key(L, { mid: M3, hu: add(d5, mul(Y, 0.35)), hs: rt, cu: d5, cs: turned(rt, Y, sf * 0.10), hd: unit(add(Y, mul(fw, 0.12))), hand: h3, foot: f3 });
        // over the front foot
        var M4 = mad(ankF, fw, -0.17 * g); M4 = add(M4, mul(rt, -sf * (L.hw * 0.9))); M4[1] = gy(ankF) + 0.66 * g; var d6 = unit(add(mul(fw, 0.62), mul(Y, 0.80))), h4 = [], f4 = [], kF4 = M.ik2(mad(M4, rt, sf * L.hw), ankF, U, W, add(fw, Y)), toeE = mad(kneeE.at, unit(kneeE.dir), fl), dirE = unit(add(mul(Y, -0.97), mul(fw, -0.25))), back = mad(toeE, dirE, -fl);
        h4[f] = { at: add(add(kF4.mid, mul(Y, 0.075 * g)), mul(fw, -0.05 * g)), pole: add(mul(rt, sf), mul(fw, -0.6)) }; h4[e] = { at: add(add(mad(mad(M4, d6, T), Y, -0.50 * g), mul(fw, 0.14 * g)), mul(rt, -sf * (L.sw + 0.05 * g))), pole: add(mul(fw, -1), mul(rt, -sf * 0.3)) };
        f4[e] = { at: back, pole: add(fw, mul(Y, -0.2)), dir: dirE }; f4[f] = f3[f];
        K.over = key(L, { mid: M4, hu: add(d6, mul(Y, 0.3)), hs: rt, cu: d6, cs: rt, hd: unit(add(Y, mul(fw, 0.18))), hand: h4, foot: f4 });
        // when
        var t2 = tB + 0.62, t3 = t2 + 0.74, t4 = t3 + 0.42, t5 = t4 + 0.62;
        move('ha0 el0', tA - 0.10, tB - 0.06, 'flat', 0.05 * g); move('ha1 el1', tA - 0.02, tB + 0.02, 'flat', 0.05 * g); move('qc hd', tA - 0.06, tB + 0.10, 'flat'); move('qh mid', tA, tB + 0.14, 'flat'); move('kn0 an0 to0 kn1 an1 to1', tA, tB + 0.16, 'flat');
        move('qc', tB - 0.04, t2 - 0.06, 'four'); move('hd', tB, t2, 'four'); move('mid qh', tB + 0.04, t2, 'four'); move('el0 el1 ha0 ha1', tB, t2, 'four'); move('kn' + e + ' an' + e + ' to' + e, tB - 0.02, t2 - 0.12, 'four', 0.012); move('kn' + f + ' an' + f + ' to' + f, tB + 0.10, t2 + 0.02, 'four', 0.012);
        move('kn' + f + ' an' + f + ' to' + f, t2 + 0.02, t3 - 0.12, 'half', 0.075 * g); move('ha' + f + ' el' + f, t2 - 0.02, t3 + 0.02, 'half', 0.05 * g); move('ha' + e + ' el' + e, t2 + 0.22, t3 + 0.10, 'half'); move('mid', t2 - 0.04, t3 - 0.04, 'half'); move('qh', t2, t3, 'half'); move('qc', t2 + 0.10, t3 + 0.04, 'half'); move('hd', t2, t3, 'half'); move('kn' + e + ' an' + e + ' to' + e, t2, t3, 'half');
        move('mid qh qc hd ha0 ha1 el0 el1', t3 - 0.08, t4 + 0.10, 'over'); move('kn' + f + ' an' + f + ' to' + f, t3 - 0.06, t4, 'over'); move('kn' + e + ' an' + e + ' to' + e, t3 + 0.06, t4 + 0.06, 'over');
        move('mid', t4 - 0.10, t5, 'end'); move('qh qc', t4 - 0.04, t5 + 0.06, 'end'); move('hd', t4 - 0.10, t5, 'end'); move('ha' + f + ' el' + f, t4 + 0.06, t5 + 0.12, 'end'); move('ha' + e + ' el' + e, t4 - 0.06, t5 + 0.06, 'end'); move('kn' + f + ' an' + f + ' to' + f, t4 - 0.10, t5, 'end'); move('an' + e + ' to' + e, t4 + 0.02, t5 + 0.02, 'end', 0.045 * g); move('kn' + e, t4 + 0.02, t5 + 0.02, 'end');
        pin(HAND, tB - 0.06, t2 - 0.02 + (f === 0 ? 0 : 0.24)); pin(HAND + 1, tB + 0.02, t2 - 0.02 + (f === 1 ? 0 : 0.24)); pin(KNEE + e, t2 - 0.12, t3 + 0.04); pin(KNEE + f, t2, t2 + 0.04); pin(ANK + f, t3 - 0.12, 99); pin(ANK + e, t2 - 0.12, t3 - 0.04); pin(TOE + e, t2, t4 + 0.02);
        set(tB - 0.06, 'hand', HAND, 0.45, 0.06); set(tB + 0.02, 'hand', HAND + 1, 0.4, 0.06); set(t2 - 0.12, 'knee', KNEE + e, 0.35, 0.12); set(t2, 'knee', KNEE + f, 0.3, 0.12); set(t3 - 0.12, 'foot', ANK + f, 0.6, 0.15); set(t5, 'foot', ANK + e, 0.5, 0.12);
        R.end = t5 + 0.14; R.go = t5 - 0.12; R.stand = { f: f, at: ankF }; R.fw = fw;
      } else {
        fw = mul(a, -1); rt = [-fw[2], 0, fw[0]]; var lean = dot(fr.cf, rt), dS = Math.abs(lean) > 0.15 ? (lean > 0 ? 0 : 1) : S.seed ? (S.seed >> 1) & 1 : 0; dS = Math.abs(lean) > 0.15 ? (lean > 0 ? 0 : 1) : dS;      // the arm he pushes with: on the side he lies on
        f = 1 - dS; e = dS; sf = f ? -1 : 1; var sD = -sf, Mb = on(M0, 0.115 * g), late = 0.16 * Math.max(0, 2.4 - Math.abs(roll));
        function sit(el, tw, m) { var hu = add(mul(fw, -Math.cos(el - 0.12)), mul(Y, Math.sin(el - 0.12))), cu = add(mul(fw, -Math.cos(el + 0.10)), mul(Y, Math.sin(el + 0.10))); return { mid: m || Mb, hu: hu, hs: turned(rt, Y, -sD * tw * 0.25), cu: cu, cs: unit(off(turned(rt, unit(cu), -sD * tw), unit(cu))) }; }
        var prop = on(add(mad(Mb, fw, -0.20 * g), mul(rt, sD * (L.sw + 0.13 * g))), hr), fa = [], s1 = sit(0.66, 0.42), k1 = [], q1;
        fa[f] = on(add(mad(Mb, fw, 0.44 * g), mul(rt, sf * 0.10 * g)), ar); fa[e] = on(add(mad(Mb, fw, 0.335 * g), mul(rt, -sf * 0.10 * g)), ar);
        function hands(s, el) { var u = unit(s.cu), sm = mad(mad(s.mid, unit(s.hu), L.b), u, L.c), h = [], so = add(sm, mul(s.cs, sf * L.sw)); h[dS] = { at: prop, pole: add(mul(fw, -1), mul(rt, sD * 0.5)) }; h[f] = { at: add(add(so, mul(fw, 0.40 * g)), mul(Y, el)), pole: add(mul(Y, -1), mul(rt, sf * 0.6)) }; return h; }
        var feet = [0, 1].map(function (i) { return { at: fa[i], pole: add(Y, mul(fw, 0.6)), dir: flat(fw) }; });
        s1.hand = hands(s1, 0.02 * g); s1.foot = feet; s1.hd = unit(add(add(unit(s1.cu), mul(fw, 0.55)), mul(Y, 0.35))); K.prop = key(L, s1);
        var s2 = sit(1.18, 0.30); s2.hand = hands(s2, -0.04 * g); s2.foot = feet; s2.hd = unit(add(add(unit(s2.cu), mul(fw, 0.35)), mul(Y, 0.3))); K.sat = key(L, s2);
        // off the ground and over the feet
        var M6 = mad(mix(fa[0], fa[1], 0.5), fw, -0.19 * g); M6[1] = gy(M6) + 0.36 * g; var d7 = unit(add(mul(fw, 0.72), mul(Y, 0.70))), s3 = { mid: M6, hu: unit(add(mul(fw, 0.45), mul(Y, 0.9))), hs: turned(rt, Y, -sD * 0.05), cu: d7, cs: turned(rt, Y, -sD * 0.10), hd: unit(add(Y, mul(fw, 0.35))) }, sm3 = mad(mad(M6, s3.hu, L.b), d7, L.c), toeS = mad(fa[e], flat(fw), fl), dirS = unit(tip(0.13 * g + ex, fw)), heel = mad(toeS, dirS, -fl);
        s3.hand = []; s3.hand[f] = { at: add(add(sm3, mul(fw, 0.34 * g)), add(mul(Y, -0.26 * g), mul(rt, sf * 0.16 * g))), pole: add(mul(Y, -1), mul(rt, sf * 0.7)) }; s3.hand[dS] = { at: add(add(sm3, mul(fw, 0.02 * g)), add(mul(Y, -0.46 * g), mul(rt, sD * 0.30 * g))), pole: add(mul(fw, -1), mul(rt, sD * 0.5)) };
        s3.foot = []; s3.foot[f] = feet[f]; s3.foot[e] = { at: heel, pole: add(fw, mul(Y, 0.3)), dir: dirS }; K.squat = key(L, s3);
        var q0 = 0.14, u1 = 0.74 + late, u2 = u1 + 0.46, u3 = u2 + 0.50, u4 = u3 + 0.74;
        move('hd', 0, 0.42 + late, 'prop'); move('ha' + dS + ' el' + dS, 0.04, 0.46 + late, 'prop', 0.05 * g); move('ha' + f + ' el' + f, 0.10, 0.62 + late, 'prop', 0.08 * g); move('qc', 0.12, u1, 'prop'); move('qh mid', 0.22, u1 + 0.06, 'prop'); move('kn' + e + ' an' + e + ' to' + e, 0.06, 0.62 + late, 'prop', 0.03 * g); move('kn' + f + ' an' + f + ' to' + f, 0.22, 0.80 + late, 'prop', 0.04 * g);
        move('qc hd', u1 - 0.10, u2 + 0.02, 'sat'); move('qh mid', u1 - 0.06, u2 + 0.04, 'sat'); move('ha0 el0 ha1 el1 kn0 an0 to0 kn1 an1 to1', u1 - 0.08, u2, 'sat');
        move('qc hd', u2 - 0.12, u3 - 0.04, 'squat'); move('qh mid', u2 - 0.04, u3, 'squat'); move('ha' + f + ' el' + f, u2 - 0.14, u3 - 0.06, 'squat'); move('ha' + dS + ' el' + dS, u2 - 0.02, u3 + 0.06, 'squat', 0.02 * g); move('kn0 an0 to0 kn1 an1 to1', u2 - 0.02, u3, 'squat');
        move('mid', u3 - 0.14, u4, 'end'); move('qh qc', u3 - 0.02, u4 + 0.08, 'end'); move('hd', u3 - 0.10, u4, 'end'); move('ha0 el0', u3 - 0.02, u4 + 0.14, 'end'); move('ha1 el1', u3 + 0.02, u4 + 0.18, 'end'); move('kn' + f + ' an' + f + ' to' + f, u3 - 0.12, u4, 'end'); move('an' + e + ' to' + e, u4 - 0.34, u4 + 0.06, 'end', 0.035 * g); move('kn' + e, u3, u4 + 0.06, 'end');
        pin(HAND + dS, 0.46 + late, u2 + 0.02); pin(ANK + e, 0.62 + late, u2 - 0.10); pin(ANK + f, 0.80 + late, 99); pin(TOE + e, 0.7 + late, u4 - 0.34);
        set(0.46 + late, 'hand', HAND + dS, 0.45, 0.06); set(0.62 + late, 'foot', ANK + e, 0.35, 0.06); set(0.80 + late, 'foot', ANK + f, 0.35, 0.06); set(u4 + 0.06, 'foot', ANK + e, 0.45, 0.12);
        R.end = u4 + 0.20; R.go = u4 - 0.10; R.stand = { f: f, at: fa[f] }; R.fw = fw;
      }
      R.h = Math.atan2(fw[2], fw[0]); return R;
    }

    // ------------------------------------------------------------ his own standing, which the end of it goes over into
    function double(S, ch, env, R, inp, st) {
      var w = self(S); w.act = null; w.carry = null; w.item = null; w.crouch = 0; w.jump = null; if (R.bare) { w.armed.x = 0; w.armed.v = 0; }
      var at = R.stand.at, h = R.h; M.place(w, ch, env, at[0], at[2], h); var one = calm(inp, R), i; for (i = 0; i < 24; i++) M.step(w, ch, one, st, env, 1 / 60);
      var d = sub(at, w.pose.legs[R.stand.f].ankle); M.place(w, ch, env, w.px + d[0], w.pz + d[2], h); for (i = 0; i < 24; i++) M.step(w, ch, one, st, env, 1 / 60); w.events.length = 0; w.t = S.t; return w;
    }
    // another of him, to go on by itself; and back into the first
    function self(S) { var skip = { fall: 1, pose: 1, local: 1, events: 1, asked: 1, stats: 1, breath: 1, lost: 1, fetch: 1, shove: 1, wear: 1, wings: 1, air: 1, soar: 1, eased: 1, raw: 1 }, w = {}, k; for (k in S) if (S.hasOwnProperty(k) && !skip[k]) w[k] = copy(S[k]); w.events = []; w.pose = w.local = w.stats = w.fall = w.shove = w.lost = w.fetch = null; w.inner = true; return w; }      // (inner: his standing self, whose pose is not the one that is eased)
    function take(S, w) { var ev = S.events, br = S.breath, t = S.t, k; for (k in w) if (w.hasOwnProperty(k) && k !== 'inner') S[k] = w[k]; S.events = ev; S.breath = br; S.t = t; }
    function calm(inp, R) { var o = { speed: 0, kit: inp.kit }; if (inp.armed != null) o.armed = inp.armed; if (inp.look) o.look = inp.look; if (R.bare) o.armed = false; return o; }

    // ------------------------------------------------------------ begin
    function up(S, ch, env, o) {
      env = I.over(env);
      var F = S.fall; o = o || {}; if (S.mode !== 'fall' || !F || !F.met && F.t < 1.2) return null; var was = S.asked || {};
      var R = F.up = plan(S, ch, env, F, o); R.bare = F.rods.length > 0; R.st = was.st || { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 }; R.two = double(S, ch, env, R, was.inp || {}, R.st); F.asleep = false; F.push = null;
      S.mode = 'rise'; S.events.push({ type: 'rise', way: R.way, pos: S.pose.root.slice() }); return R.way;
    }

    // ------------------------------------------------------------ one step of it
    var PARTS = [['el', ELB], ['ha', HAND], ['kn', KNEE], ['an', ANK], ['to', TOE]];
    function step(S, ch, inp, st, env, dt) {
      var F = S.fall, R = F.up, P = F.P, L = R.L, two = R.two, i, j, k, b0; S.t += dt; R.t += dt / R.pace; R.v = 1 / R.pace; var t = R.t, going = t > R.go;
      if (R.bare) { inp = Object.assign({}, inp); inp.armed = false; if (inp.kit && M.KITS[inp.kit] && M.KITS[inp.kit].civil) inp.kit = 'hands'; }
      M.step(two, ch, going ? inp : calm(inp, R), st, env, dt); if (going) two.events.forEach(function (e) { S.events.push(e); }); two.events.length = 0;
      var q = two.pose, e = I.points(q).map(function (p) { return { p: p }; }); R.K.end = keyNow(L, e);
      // every part on its way
      function at(n, get, turns) { var v = get(R.K.now), a = 0; R.tr[n].forEach(function (m) { var w = smooth(m[0], m[1], t); if (w <= 0) return; var to = get(R.K[m[2]]); v = turns ? slerp(v, to, w) : mix(v, to, w); if (m[3]) a += m[3] * 16 * w * w * (1 - w) * (1 - w); }); if (a) v[1] += a; return v; }
      var now = { mid: at('mid', function (k) { return k.mid; }), qh: at('qh', function (k) { return k.qh; }, 1), qc: at('qc', function (k) { return k.qc; }, 1), hd: unit(at('hd', function (k) { return k.hd; })) }, X = trunk(L, now);
      /* A hand or a foot goes from place to place in a line. Where that line would take it through its own shoulder or hip,
         it goes round. */
      function end(k, n, root, dir, long, far) {
        var a = X[root + k], v = R.K.now[n][k].slice(), from = R.K.now, lift = 0, by = turn(now.qc, [0, 0, k ? -1 : 1]); R.tr[n + k].forEach(function (m) {
          var w = smooth(m[0], m[1], t), to = R.K[m[2]], r0, r1, near, l; if (w <= 0) { from = to; return; }
          r0 = mul(from.d[k][dir], from.d[k][long]); r1 = mul(to.d[k][dir], to.d[k][long]); l = sub(r1, r0); near = len(mad(r0, l, clamp(-dot(r0, l) / Math.max(dot(l, l), 1e-6), 0, 1))); near = (1 - soft(0.22, 0.45, near / far)) * (1 - soft(0.75, 0.95, near / Math.max(Math.min(len(r0), len(r1)), 1e-6)));
          var line = mix(v, to[n][k], w); if (near > 0) { var o = sub(v, a), bow = mad(a, arc(unit(o), to.d[k][dir], w, by, 1 - soft(0.20, 0.45, (a[1] - env.terrain(a[0], a[2])) / F.g)), lerp(len(o), to.d[k][long], w)); line = mix(line, mix(bow, to[n][k], soft(0.55, 1, w)), near); }
          v = line; if (m[3]) lift += m[3] * 16 * w * w * (1 - w) * (1 - w); from = to;
        }); v[1] += lift; return v;
      }
      PARTS.forEach(function (r) { for (k = 0; k < 2; k++) (function (k) { X[r[1] + k] = at(r[0] + k, function (z) { return z[r[0]][k]; }); })(k); });
      for (k = 0; k < 2; k++) { X[HAND + k] = end(k, 'ha', SHO, 0, 4, L.leg[k].A + L.leg[k].B); b0 = X[ANK + k]; X[ANK + k] = end(k, 'an', HIP, 2, 5, L.leg[k].U + L.leg[k].W); X[TOE + k] = add(X[TOE + k], sub(X[ANK + k], b0)); }
      var held = []; R.pins.forEach(function (p) { held[p[0]] = Math.max(held[p[0]] || 0, Math.min(soft(p[1] - 0.10, p[1], t), 1 - soft(p[2], p[2] + 0.10, t))); });
      // where a limb bends to between two keys
      function round(n, k, j) { var v = R.K.now.d[k][j], by = turn(now.qc, [0, 0, k ? -1 : 1]); R.tr[n + k].forEach(function (m) { var w = smooth(m[0], m[1], t); if (w > 0) v = arc(v, R.K[m[2]].d[k][j], w, by); }); return v; }
      for (k = 0; k < 2; k++) [[SHO, ELB, HAND, 'ha', 'el', L.leg[k].A, L.leg[k].B, 0], [HIP, KNEE, ANK, 'an', 'kn', L.leg[k].U, L.leg[k].W, 2]].forEach(function (m) {
        var a = X[m[0] + k], b = X[m[1] + k], c = X[m[2] + k];
        // the bend follows with a little delay, so that no knee and no elbow ever snaps over
        var wb = 1 - soft(0.45, 0.85, Math.min(len(sub(b, a)) / m[5], len(sub(c, b)) / m[6])), l = unit(sub(c, a), mul(Y, -1)), o = off(sub(b, a), l), want = add(mul(o, (1 - wb) / 0.12), mul(off(round(m[4], k, m[7] + 1), l), wb)), id = m[4] + k, was = R.bend[id] || R.K.now.d[k][m[7] + 1], nw = clamp(len(want), 0, 1);
        was = unit(off(was, l), unit(want)); var old = was, by = nw * (1 - Math.exp(-dt / R.pace / 0.07)); want = unit(want, was); R.bend[id] = was = unit(mix(was, want, by), was);
        // near the ground it comes round over the top, not through the ground
        var j0 = M.ik2(a, c, m[5], m[6], was).mid, floor = env.terrain(j0[0], j0[2]) + (P[m[1] + k].r0 || P[m[1] + k].r); if (j0[1] < floor) {
          var cen = mad(a, l, dot(sub(j0, a), l)), rad = len(sub(j0, cen)), e1 = off(Y, l), le = len(e1); if (rad > 0.01 && le > 0.05) { e1 = mul(e1, 1 / le); var e2 = cross(l, e1), side = function (v) { return Math.atan2(dot(v, e2), dot(v, e1)); }, fi, most = Math.max(1.45, Math.acos(clamp((floor - cen[1]) / (rad * le), -1, 1))); fi = side(old); var go = side(want); if (Math.abs(go) > 2.0) go = Math.abs(go) * (fi < 0 ? -1 : 1); fi = lerp(clamp(fi, -most, most), clamp(go, -most, most), by); R.bend[id] = was = add(mul(e1, Math.cos(fi)), mul(e2, Math.sin(fi))); j0 = mad(cen, was, rad); } }
        X[m[1] + k] = held[m[1] + k] ? mix(j0, b, held[m[1] + k]) : j0;
      });
      var rest = 1 - soft(0, 0.24, t); if (rest > 0) for (i = 0; i < N0; i++) if (i < HAND || i === KNEE || i === KNEE + 1) X[i] = mix(X[i], R.lay[i], rest);      // (he begins exactly as he lies)
      // what he stands on stays; the rest gives way where a bone would stretch or a part go into the ground or into him
      var w = []; for (i = 0; i < N0; i++) w[i] = lerp(i < 6 ? 0.25 : i < HAND ? 1 : i < KNEE ? 0.6 : i < ANK ? 1 : 0.6, 0.004, held[i] || 0);
      var full = smooth(R.go - 0.05, R.end, t);
      for (j = 0; j < 10; j++) {
        for (i = 0; i < F.B.length; i++) apart(X, w, F.B[i][0], F.B[i][1], F.B[i][2], false); for (i = 0; i < F.far.length; i++) apart(X, w, F.far[i][0], F.far[i][1], F.far[i][2] * (1 - full), true);
        for (i = 0; i < N0; i++) { var y = env.terrain(X[i][0], X[i][2]) + (i === TOE || i === TOE + 1 ? 0.6 : 1) * (P[i].r0 || P[i].r) * (1 - 0.4 * full); if (X[i][1] < y) X[i][1] = y; }
        if (F.hull && full < 1) I.outOf(F, X, I.frames({ P: X.map(function (p) { return { p: p }; }) }), env, null, 12, 0.6 * (1 - full), null);      // (what he wears stays out of the ground on the way up, too)
      }
      // no hand and no foot goes faster than people's do, and no knee and no elbow swings round faster than a limb can
      [HAND, HAND + 1, ANK, ANK + 1].forEach(function (i) { if (held[i] > 0.5) return; var d = sub(X[i], P[i].p), l = len(d), may = 7 * F.g * dt; if (l > may) { var c = mad(P[i].p, d, may / l); if (i >= ANK) X[i + 2] = add(X[i + 2], sub(c, X[i])); X[i] = c; } });
      for (k = 0; k < 2; k++) [[SHO, ELB, HAND, L.leg[k].A, L.leg[k].B], [HIP, KNEE, ANK, L.leg[k].U, L.leg[k].W]].forEach(function (m) {
        var a = X[m[0] + k], c = X[m[2] + k], l = unit(sub(c, a)), n = off(sub(X[m[1] + k], a), l), o = off(sub(P[m[1] + k].p, P[m[0] + k].p), l), rad = len(n), e1 = off(Y, l), le = len(e1); if (rad < 0.004 || len(o) < 0.004) return; e1 = unit(e1, [1, 0, 0]); var e2 = cross(l, e1), fn = Math.atan2(dot(n, e2), dot(n, e1)), fo = Math.atan2(dot(o, e2), dot(o, e1)), may = 4.0 * F.g * dt / rad, by = wrap(fn - fo), cen = X[m[1] + k][1] - n[1];
        var floor = env.terrain(X[m[1] + k][0], X[m[1] + k][2]) + (P[m[1] + k].r0 || P[m[1] + k].r) - 0.015 * F.g, low = cen - rad * le < floor, most = low ? Math.max(1.3, Math.acos(clamp((floor - cen) / (rad * le + 1e-9), -1, 1))) : 9; if (low && Math.abs(fn - fo) > Math.PI) by = fn - fo;      // (not round by way of the ground)
        if (Math.abs(by) <= may) return; fo += by > 0 ? may : -may; if (low) fo = clamp(fo, -most, most); X[m[1] + k] = M.ik2(a, c, m[3], m[4], add(mul(e1, Math.cos(fo)), mul(e2, Math.sin(fo)))).mid;
      });
      for (i = 0; i < N0; i++) { P[i].v = mul(sub(X[i], P[i].p), 1 / dt); P[i].p = I.grain3(X[i]); P[i].n = 0; }
      R.pins.forEach(function (p) { if (t >= p[1] && t <= p[2]) P[p[0]].n = 1; });
      while (R.seen < R.ev.length) { var next = null; R.ev.forEach(function (v) { if (!v.done && v.t <= t) next = v; }); if (!next) break; next.done = true; R.seen++; S.events.push({ type: 'set', part: next.part, hard: next.hard / Math.sqrt(R.pace), share: next.share, pos: P[next.i].p.slice() }); }
      var p = I.pose(S, ch, F, env); p.rising = full; p.feet = null; press(p, R, env, t); if (full > 0) p = over(p, q, full, L);
      S.pose = S.local = p; S.px = p.root[0]; S.pz = p.root[2]; S.y = S.lastY = p.root[1]; S.flash = [0, 0];
      S.stats = { Fr: 0, stride: 0, period: 1, duty: 1, run: 0, phases: ch.gait.walk.phases, v: 0, gait: 'Getting up', steps: 0, air: 0, idlePeriod: M.idlePeriod(ch) };
      if (t >= R.end) finish(S, ch, F, R);
    }
    function apart(X, w, a, b, L, only) { var A = X[a], B = X[b], x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-9 || only && l >= L) return; var k = (l - L) / (l * (w[a] + w[b])); X[a] = [A[0] + x * k * w[a], A[1] + y * k * w[a], A[2] + z * k * w[a]]; X[b] = [B[0] - x * k * w[b], B[1] - y * k * w[b], B[2] - z * k * w[b]]; }
    // a hand that bears weight lies flat on the ground
    function press(p, R, env, t) {
      R.pins.forEach(function (n) { if (n[0] !== HAND && n[0] !== HAND + 1) return; var k = n[0] - HAND, on = Math.min(soft(n[1] - 0.22, n[1] - 0.02, t), 1 - soft(n[2] - 0.02, n[2] + 0.20, t)); if (on <= 0) return; var s = k ? -1 : 1, rt = [-R.fw[2], 0, R.fw[0]]; p.arms[k].press = { on: on, way: unit(R.way === 'knees' ? add(R.fw, mul(rt, s * 0.25)) : add(mul(R.fw, -0.45), mul(rt, s))), up: Y }; });
    }
    // from this pose into the core's own
    function over(a, b, w, L) {
      var o = M.blendPose(Object.assign({}, a, { props: null }), b, w), uW = unit(b.u || Y), hs = unit(sub(b.legs[0].hip, b.legs[1].hip)), hu = unit(off(unit(add(mul(Y, 0.65), mul(uW, 0.35))), hs)), cu = unit(sub(mul(uW, 1.25), mul(hu, 0.25)));
      o.hu = unit(mix(a.hu, hu, w)); o.cu = unit(mix(a.cu, cu, w)); o.u = unit(o.u); ['gaze', 'hside', 'f', 'side'].forEach(function (k) { if (o[k]) o[k] = unit(o[k]); }); if (b.look) o.look = unit(mix(a.gaze, b.look, w)); o.down = true; o.rising = w; o.props = a.props; o.legs.forEach(function (l, i) { l.across = a.legs[i].across; l.planted = b.legs[i].planted; }); o.arms.forEach(function (r, i) { if (a.arms[i].press) r.press = a.arms[i].press; }); return bones(o, L);
    }
    // between two poses a bone is a little short: the knees and elbows are put where they belong
    function bones(o, L) {
      o.legs.forEach(function (l, i) { l.knee = M.ik2(l.hip, l.ankle, L.leg[i].U, L.leg[i].W, sub(l.knee, mix(l.hip, l.ankle, 0.5))).mid; }); o.arms.forEach(function (r, i) { r.elbow = M.ik2(r.shoulder, r.hand, L.leg[i].A, L.leg[i].B, sub(r.elbow, mix(r.shoulder, r.hand, 0.5))).mid; }); return o;
    }
    function finish(S, ch, F, R) {
      var ev = S.events, lost = F.rods.map(function (r, i) { var o = I.propNow(r); o.hand = i % 2; return o; }); take(S, R.two); S.fall = null; S.mode = 'ground'; if (lost.length) { S.lost = lost; S.fetch = R.o.fetch === false ? null : { t: 0, inp: null, st: R.st }; hide(S); } ev.push({ type: 'up' });
    }

    // ------------------------------------------------------------ what he dropped
    /* Until he has it back his hands are empty; it lies there and is drawn there. If it is near enough he goes and takes it, one
       thing after another, each with the hand it belongs in; what he is told to do meanwhile waits. */
    function without(S, ch, inp, env, dt) {
      var o = Object.assign({}, inp), f = S.fetch, w = null; o.armed = false; o.shoot = false; o.fire = false; if (M.KITS[inp.kit] && M.KITS[inp.kit].civil || !inp.kit) o.kit = 'hands'; if (f) { f.inp = inp; if (f.has) o.speed = 0; } if (!f || f.has) return o;
      S.lost.forEach(function (q) { if (!q.got && !w) w = q; }); if (!w) return o;
      var g = w.grip || w.o, dx = g[0] - S.px, dz = g[2] - S.pz, d = Math.sqrt(dx * dx + dz * dz), want = 0.40 * ch.L / 0.92, he = Math.atan2(dz, dx), off = Math.abs(wrap(he - S.h)); f.t += dt; if (f.t > 14 || !f.on && d > 3.2 * ch.L) { S.fetch = null; return o; } f.on = true;
      ['dir', 'aim', 'guard', 'steer', 'jump', 'punch', 'look'].forEach(function (k) { delete o[k]; }); o.speed = 0; o.heading = d > 0.12 ? he : S.h;
      if (S.act && (S.act.name === 'take' || f.next)) return o; f.next = false;
      if (d > want + 0.10) o.speed = Math.min(1.1, 0.35 + 1.1 * (d - want)); else if (off < 0.35 && S.standing) { o.speed = 0; o.take = { at: g.slice(), item: 'apple', hand: w.hand }; }
      return o;
    }
    // what he has in one hand already while he reaches for the other thing goes along with that hand
    function along(S, q) { return q.got ? shifted(q, sub(S.pose.arms[q.hand].hand, q.got)) : q; }
    function shifted(q, d) { var o = {}, k; for (k in q) o[k] = Array.isArray(q[k]) && k !== 'dir' && k !== 'up' && k !== 'got' ? add(q[k], d) : q[k]; return o; }
    function hide(S) {      // what lies on the ground is not in his hands too
      var p = S.pose; if (!p || !p.props) return; var n = {}; S.lost.forEach(function (w) { n[w.kind] = (n[w.kind] || 0) + 1; }); p.props = p.props.filter(function (w) { if (n[w.kind]) { n[w.kind]--; return false; } return true; }).concat(S.lost.map(function (q) { return along(S, q); }));
    }
    function after(S, ch, inp, env, dt) {
      var f = S.fetch, i, w = null; S.lost.forEach(function (q) { if (!q.got && !w) w = q; });
      if (f && !f.has && w) for (i = 0; i < S.events.length; i++) if (S.events[i].type === 'take') { w.got = S.pose.arms[w.hand].hand.slice(); S.events[i] = { type: 'fetched', kind: w.kind, pos: w.got.slice() }; S.item = null; if (S.pose.item) S.pose.item = null; f.next = true; if (S.lost.every(function (q) { return q.got; })) f.has = 1e-4; break; }
      if (S.lost.some(function (q) { return q.got; })) { S.item = null; if (S.pose.item) S.pose.item = null; }
      if (!f || !f.has) { hide(S); return; }
      // it comes up with the hand: he goes over, thing and all, into himself holding it, who has been standing there all along
      if (!f.two) { f.two = self(S); f.two.act = f.two.item = f.two.lost = f.two.fetch = null; f.two.actCrouch = f.two.actBack = f.two.actRise = 0; f.two.armed.x = 1; f.two.armed.v = 0; f.L = { leg: ch.legs.map(function (l) { return { U: l.upper, W: l.lower, A: ch.arms.upper, B: ch.arms.lower }; }) }; }
      f.has += dt; var B = f.two, t = soft(0.12, 1.0, f.has), left = S.lost.slice(), a = S.pose; M.step(B, ch, Object.assign({}, f.inp, { speed: 0 }), f.st, env, dt); B.events.length = 0;
      var o = bones(M.blendPose(Object.assign({}, a, { props: null }), B.pose, t), f.L); ['gaze', 'look', 'hside', 'u', 'f', 'side'].forEach(function (k) { if (o[k]) o[k] = unit(o[k]); }); S.pose = o;
      o.props = B.pose.props.map(function (b) { var i, q = null; for (i = 0; i < left.length; i++) if (left[i].kind === b.kind) { q = left.splice(i, 1)[0]; break; } if (!q) return b; var r = M.blendPose(along(S, q), shifted(b, sub(o.arms[q.hand].hand, B.pose.arms[q.hand].hand)), soft(0.25, 1, t)); delete r.got; r.dir = unit(r.dir); r.up = unit(r.up); return r; });
      if (f.has >= 1.0) { take(S, B); S.lost = null; S.fetch = null; }
    }

    var out = { up: up, step: step, without: without, after: after, PARTS: PARTS }; M.fall.rise = out; return out;
  };
});
