// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - a creature on wings with joints
   A wing is an arm: shoulder, elbow, wrist, and fingers that hold the skin. It does not swing like a board. Going down it is
   stretched, comes forward and turns its edge down; going up it is drawn in at the elbow and the wrist, so that it meets less
   air; the hand is later than the arm, and the fingers bend under the load. How fast it beats follows from weight and span
   (Pennycuick 1996), how far from the speed (animals that fly or swim keep the Strouhal number between 0.2 and 0.4: Taylor,
   Nudds and Thomas 2003), how far the body bobs from the lift that comes and goes; see notes/life-and-models.md, 11.

     var Wings = ClioWings(ClioMotion);
     var W = Wings.rig(side, p0, bones)      a wing of a skeleton: p0 the places of its joints at rest, in the character's space (x
                                             forward, y up, z right); bones { arm: [upper, fore, hand], fingers: [[first, second, tip], ...] }
     W.pose(a) -> { bone: quaternion }       a: { flap, hand, sweep, twist, fold, bend: 0 at rest for all but flap and hand, which are
                                             heights above the level, rad }
     Wings.stroke(ph, o) -> a                one beat: ph 0 at the top, o { amp, slow 0..1, glide 0..1, side: how much more or less }
     Wings.step(S, ch, inp, st, env, dt)     a step of the flight: ch.wing { span, area, mass, big, r: how high the body is, vmax,
                                             pairs: 1 or 2, rear: how far it rears up when it hangs still, rad }

   Two pairs (ch.wing.pairs: 2) beat as those of dragonflies do: the hind pair leads. Hanging still it is half a beat ahead, so
   that one pair holds the body while the other goes up (Alexander 1984; Wang and Russell 2007); under way about a quarter, where
   the hind wings win back most of the swirl the fore wings leave (Usherwood and Lehmann 2008); and both beat together for a few
   beats when it climbs, sets off, is struck or turns hard (Alexander 1984; Rueppell and Hilfert-Rueppell 2020). Going from one to
   the other takes one or two beats. The pose then has wing.R2 and wing.L2 too, and pose.lead says how far ahead they are. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioWings = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, TAU = 2 * PI, G = 9.81;
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }
  function decay(k, dt) { return 1 - Math.exp(-k * dt); }
  function about(axis, angle) { var s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
  function between(a, b) { return Math.acos(clamp(dot(unit(a), unit(b)), -1, 1)); }

  return function (M) {
    // ------------------------------------------------------------ the joints of one wing
    function rig(side, p0, B) {
      var s = side === 'L' ? -1 : 1, S = p0[B.arm[0]], E = p0[B.arm[1]], W = p0[B.arm[2]], tips = B.fingers.map(function (f) { return p0[f[f.length - 1]]; }), roots = B.fingers.map(function (f) { return p0[f[0]]; }), k;
      var far = tips.reduce(function (a, t) { return len(sub(t, S)) > len(sub(a, S)) ? t : a; }, tips[0]), last = tips.reduce(function (a, t) { return len(sub(t, S)) < len(sub(a, S)) ? t : a; }, tips[0]);
      // how high the arm and the hand stand at rest, and the two planes they lie in, both seen from above
      function up(n) { n = unit(n); return n[1] < 0 ? mul(n, -1) : n; }
      function height(a, b) { var d = sub(b, a); return Math.atan2(d[1], d[2] * s); }
      var mid = [0, 0, 0]; tips.forEach(function (t) { mid = add(mid, mul(t, 1 / tips.length)); }); var hA = height(S, W), hH = height(W, mul(add(far, mid), 0.5)), nA = up(cross(sub(W, S), sub(last, S))), nH = up(cross(sub(far, W), sub(last, W)));
      // folding: the forearm back along the upper arm, the fingers back along the forearm. How far each has to go, and which way round
      function way(n, from, to) { return dot(cross(from, to), n) < 0 ? -1 : 1; }
      var elbow = PI - between(sub(E, S), sub(W, E)), eW = way(nA, sub(W, E), sub(S, E)) * Math.max(elbow - 0.55, 0), back = sub(E, W), fold = tips.map(function (t, i) { var d = sub(t, roots[i]); return way(nH, d, back) * Math.max(between(d, back) - 0.12 - 0.035 * (tips.length - 1 - i), 0); }), hand = 0.55 * fold.reduce(function (a, b) { return Math.abs(b) > Math.abs(a) ? b : a; }, 0);
      var bendAx = tips.map(function (t, i) { return unit(cross(sub(t, roots[i]), nH)); }), spanAx = unit(sub(W, S)); bendAx = bendAx.map(function (a, i) { return turn(about(a, 0.1), sub(tips[i], roots[i]))[1] > sub(tips[i], roots[i])[1] ? a : mul(a, -1); });      // (positive: the tip goes up)
      function pose(a) {
        var o = {}, X = [1, 0, 0], q = qmul(about([0, 1, 0], s * -a.sweep), about(X, -s * (a.flap - hA))); q = qmul(q, about(spanAx, s * a.twist)); o[B.arm[0]] = q;
        var f = qmul(q, about(nA, a.fold * eW)); o[B.arm[1]] = f; var h = qmul(f, qmul(about(X, -s * ((a.hand - hH) - (a.flap - hA))), about(nH, a.fold * hand))); o[B.arm[2]] = h;
        B.fingers.forEach(function (b, i) { var g = qmul(h, qmul(about(nH, a.fold * (fold[i] - hand)), about(bendAx[i], 0.45 * a.bend))); o[b[0]] = g; for (k = 1; k < b.length - 1; k++) o[b[k]] = g = qmul(g, about(bendAx[i], a.bend / (b.length - 2))); });
        return o;
      }
      return { side: side, arm: B.arm, fingers: B.fingers, span: Math.abs(far[2]), root: S, pose: pose, rest: { arm: hA, hand: hH } };
    }

    // ------------------------------------------------------------ one beat
    var DOWN = 0.54;      // of a beat is the way down
    function stroke(ph, o) {
      // the phase, slower on the way down; the hand a tenth of a beat behind
      function warp(p) { p = frac(p); return p < DOWN ? 0.5 * p / DOWN : 0.5 + 0.5 * (p - DOWN) / (1 - DOWN); } function c(p) { return Math.cos(TAU * warp(p)); } function lift(p) { p = frac(p); return p < DOWN ? Math.pow(Math.sin(PI * p / DOWN), 2) : 0; } function rise(p) { p = frac(p); return p > DOWN ? Math.pow(Math.sin(PI * (p - DOWN) / (1 - DOWN)), 2) : 0; }
      var A = o.amp, slow = o.slow, g = o.glide || 0, r = rise(ph - 0.03), rh = rise(ph - 0.09), tremble = o.tremble || 0;
      return {
        flap: lerp(0.10 + 0.05 * slow + A * c(ph), 0.10 + tremble, g), hand: lerp(0.02 + 1.12 * A * c(ph - 0.10) - 0.42 * A * rh, 0.03 + 0.6 * tremble, g),
        sweep: lerp(0.02 + (0.12 + 0.22 * slow) * c(ph), 0.05, g), twist: lerp(-(0.24 - 0.10 * slow) * lift(ph) + (0.10 + 0.40 * slow) * r, 0.02, g),
        fold: lerp(0.03 + (0.30 + 0.12 * slow) * r, 0.05 + 0.3 * Math.max(0, tremble), g), bend: lerp(0.30 * A * lift(ph - 0.05) - 0.24 * A * rh, 0.06, g)
      };
    }

    // ------------------------------------------------------------ the flight
    /* The measures of a flier of span b (m) and wing area s, shown as if it were `big` times that size, so that a monster that
       fits on a table still beats its wings like a monster: time runs as the square root of the size. */
    function measures(ch) {
      var w = ch.wing, b = w.span * w.big, s = w.area * w.big * w.big, m = w.mass || Math.pow(b / 1.2, 2.8), f = Math.pow(m, 3 / 8) * Math.sqrt(G) * Math.pow(b, -23 / 24) * Math.pow(s, -1 / 3) * Math.pow(1.225, -3 / 8), v = Math.sqrt(2 * m * G / (1.225 * s * 0.9));
      return { beat: f, cruise: 1.25 * v / w.big, g: G / w.big, mass: m };      // (beats a second as shown; metres a second in the model's own measure)
    }
    function rnd(S) { S.wrng = (S.wrng * 1664525 + 1013904223) >>> 0; return S.wrng / 4294967296; }
    function step(S, ch, inp, st, env, dt) {
      var w = ch.wing, W = S.air, K = ch.wingK || (ch.wingK = measures(ch)), life = st.life || 0, span = w.span;
      if (!W || S.mode !== 'wings') { S.wrng = ((S.seed || 0) * 2654435761 + 12345) >>> 0; W = S.air = { vy: 0, effort: 0.9, glide: 0, amp: 0.7, beats: 0, next: 5 + Math.floor(4 * rnd(S)), rest: 0, k: 1, a: 1, drift: [0, 0], push: [0, 0], roll: [0, 0], nod: 0, bank: 0, y: null, slow: 1, lead: 0.5, join: 0 }; S.mode = 'wings'; S.phase = 0.2; for (var e = 0; e < 3; e++) rnd(S); }
      S.t += dt; var top = w.vmax, vT = clamp(inp.speed || 0, 0, top), cruise = Math.min(K.cruise, 0.75 * top);
      // the course
      var he = inp.heading != null ? Math.atan2(Math.sin(inp.heading - S.h), Math.cos(inp.heading - S.h)) : 0, omT = inp.heading != null ? clamp(1.6 * he, -1, 1) : 0.9 * clamp(inp.steer || 0, -1, 1); S.om += (omT - S.om) * decay(1.8, dt); S.h += S.om * dt; S.h = Math.atan2(Math.sin(S.h), Math.cos(S.h));
      var acc = 1.6 * K.g * (0.6 + 0.4 * W.effort), was = S.v; S.v += clamp(vT - S.v, -acc * dt, acc * dt); S.a += ((S.v - was) / dt - S.a) * decay(6, dt);
      // how hard it has to work: most to hang still, least at its own pace, more again when it hurries or climbs
      var u = S.v / cruise, need = (u < 1 ? 0.34 + 0.66 * Math.pow(1 - u, 1.6) : 0.34 + 0.22 * Math.pow(u - 1, 2)) + clamp(1.2 * W.vy / cruise, -0.3, 0.6) + clamp(0.5 * S.a / K.g, -0.15, 0.5); W.effort += (clamp(need, 0.05, 1.25) - W.effort) * decay(3, dt); W.slow += (clamp(1 - u, 0, 1) - W.slow) * decay(3, dt);
      // some beats, then a glide, as those do who can: only when there is speed to spare
      if (W.rest > 0) { W.rest -= dt; if (W.effort > 0.62) W.rest = 0; } W.glide += ((W.rest > 0 ? 1 : 0) - W.glide) * decay(W.rest > 0 ? 5 : 9, dt);
      var f = K.beat * (0.80 + 0.32 * W.effort) * W.k, p0 = S.phase; S.phase = W.rest > 0 && (p0 < 0.12 || p0 > 0.97) ? p0 : frac(p0 + f * dt);
      if (S.phase < p0) {      // the top: another beat begins
        W.beats++; W.drift[0] = 0.85 * W.drift[0] + 0.55 * (2 * rnd(S) - 1); W.k = 1 + 0.05 * life * W.drift[0]; W.a = 1 + 0.10 * life * (2 * rnd(S) - 1); W.drift[1] = 0.8 * W.drift[1] + 0.6 * (2 * rnd(S) - 1);
        if (life > 0 && W.beats >= W.next && W.effort < 0.55 && vT > 0.4 * cruise) { W.rest = (0.9 + 1.4 * rnd(S)) / Math.sqrt(K.beat); W.beats = 0; W.next = 4 + Math.floor(5 * rnd(S)); } else S.events.push({ type: 'beat', hard: W.amp * f * span, last: DOWN / f, pos: [S.px, S.y || 1, S.pz] });
      }
      // how far the wings go: so that the tips draw their wave at a Strouhal number of about 0.3; more, the slower it flies
      var tip = 0.45 * span, St = 0.3 * S.v / (f * 2 * tip), want = clamp(Math.max(St, lerp(0.52, 0.95, smooth(0.35, 1.0, W.effort))), 0.35, 1.0); W.amp += (want * W.a - W.amp) * decay(3, dt);
      // two pairs: how far the hind one is ahead, in beats
      var two = w.pairs === 2, hind = 0, FORE = two ? 0.6 : 1, HIND = 1 - FORE;
      if (two) {
        var urge = smooth(0.15, 0.45, clamp(1.2 * W.vy / cruise, 0, 1) + clamp(0.5 * S.a / K.g, 0, 1) + Math.max(0, Math.abs(S.om) - 0.45) + Math.abs(W.roll[0])); W.join += (urge - W.join) * decay(1.4 * f, dt);
        var was2 = frac(S.phase + W.lead); W.lead += (lerp(0.28, 0.5, W.slow) * (1 - W.join) - W.lead) * decay(1.1 * f, dt); hind = frac(S.phase + W.lead);
        if (W.lead > 0.08 && W.glide < 0.5 && hind < 0.5 && (W.hind || was2) > 0.5) S.events.push({ type: 'beat', hard: 0.6 * W.amp * f * span, last: DOWN / f, pos: [S.px, S.y || 1, S.pz] }); W.hind = hind || 1e-9;
      }
      // the height: over the ground by as much as it was given, a little restless
      var ground = env.terrain(S.px, S.pz), high = ground + w.r + (inp.height || 0) + (inp.crouch ? -0.25 * inp.crouch * w.r : 0) + 0.028 * span * life * (Math.sin(0.43 * S.t + (S.seed || 0)) + 0.6 * Math.sin(0.27 * S.t + 2 * (S.seed || 0))); if (inp.jump) W.vy += 1.6 * Math.sqrt(K.g * span);
      if (W.y == null) W.y = high; var vyT = clamp(1.4 * (high - W.y), -0.5 * cruise, 0.45 * cruise) - 0.10 * cruise * W.glide; W.vy += (vyT - W.vy) * decay(2.2, dt); W.y = Math.max(W.y + W.vy * dt, ground + 0.75 * w.r);
      // the body hangs from a lift that comes and goes: lowest in the middle of the way down
      var H = 0.85 * K.g / Math.pow(TAU * f, 2) * clamp(W.effort + 0.3, 0, 1.2) * (1 - W.glide), heave = -H * (FORE * Math.cos(TAU * (S.phase - 0.5 * DOWN)) + HIND * Math.cos(TAU * (hind - 0.5 * DOWN)));
      if (inp.hit) { var J = inp.hit.impulse, hc0 = Math.cos(S.h), hs0 = Math.sin(S.h); W.roll[1] += 1.6 * (J[2] * hc0 - J[0] * hs0) / Math.sqrt(w.big); W.push[0] += 0.5 * J[0]; W.push[1] += 0.5 * (J[2] || 0); W.effort = 1.2; W.rest = 0; S.events.push({ type: 'hit', pos: [S.px, S.y, S.pz] }); }
      W.push[0] *= Math.exp(-1.8 * dt); W.push[1] *= Math.exp(-1.8 * dt); W.roll[1] += (-14 * W.roll[0] - 3.4 * W.roll[1]) * dt; W.roll[0] += W.roll[1] * dt;
      // it leans into a turn, rears up when it hangs still, dips its nose to gather speed
      var bT = clamp(Math.atan(S.v * S.om / K.g), -0.75, 0.75) + 0.03 * life * W.drift[1] + clamp(W.roll[0], -0.9, 0.9); W.bank += (bT - W.bank) * decay(3.2, dt); var nT = 0.02 + (w.rear || 0.50) * smooth(0.25, 1, W.slow) + clamp(0.8 * W.vy / Math.max(S.v, 0.5 * cruise), -0.35, 0.35) - clamp(0.22 * S.a / K.g, -0.25, 0.2); W.nod += (nT - W.nod) * decay(2.4, dt);
      var nod = W.nod + 0.05 * (1 - W.glide) * W.amp * (FORE * Math.sin(TAU * (S.phase - 0.12)) - HIND * Math.sin(TAU * (hind - 0.12))), ch1 = Math.cos(S.h), sh1 = Math.sin(S.h); S.px += (S.v * ch1 + W.push[0]) * dt; S.pz += (S.v * sh1 + W.push[1]) * dt; S.x += S.v * dt; S.y = S.lastY = W.y + heave; S.standing = S.v < 0.05;
      var cn = Math.cos(nod), sn = Math.sin(nod), cb = Math.cos(W.bank), sb = Math.sin(W.bank), ax = [cn * ch1, sn, cn * sh1], up0 = [-sn * ch1, cn, -sn * sh1], rt = [-sh1, 0, ch1], up = [up0[0] * cb + rt[0] * sb, up0[1] * cb + rt[1] * sb, up0[2] * cb + rt[2] * sb];
      var tr = 0.03 * life * (Math.sin(2.1 * S.t) + Math.sin(3.4 * S.t + 1)), lean = clamp(W.bank, -0.6, 0.6), look = inp.aim || inp.look, gaze = null; if (look) { var d = sub(look, [S.px, S.y, S.pz]); if (dot(d, ax) > 0) gaze = unit(d); }
      // two pairs that do not beat together would meet: the further apart in time, the further apart they are spread, like an X
      var apart = two ? (w.spread == null ? 0.5 : w.spread) * (0.25 + 0.75 * smooth(0, 0.16, W.lead)) * (1 - 0.5 * W.glide) : 0;
      function one(s) { var in1 = lean * s, a = stroke(S.phase, { amp: W.amp * (1 - 0.18 * in1), slow: W.slow, glide: W.glide, tremble: tr * s }); a.fold += 0.10 * Math.max(0, in1); a.flap += 0.10 * in1; a.sweep -= 0.8 * apart; return a; }
      // the hind pair: a smaller beat about a lower middle, held further back
      var high = two ? smooth(0.1, 0.45, W.nod) : 0;      // reared up, the hind pair beats behind the back and less deep: below hang the arms
      function after(s) { var in1 = lean * s, a = stroke(hind, { amp: (0.82 - 0.17 * high) * W.amp * (1 - 0.18 * in1), slow: W.slow, glide: W.glide, tremble: -tr * s }); a.fold += 0.10 * Math.max(0, in1); a.flap += 0.10 * in1 - 0.12 + 0.62 * high; a.hand -= 0.12; a.sweep += apart; return a; }
      S.local = S.pose = { kind: 'wings', root: [S.px, S.y, S.pz], axis: ax, up: up, heading: S.h, legs: [], gaze: gaze, wing: two ? { R: one(1), L: one(-1), R2: after(1), L2: after(-1) } : { R: one(1), L: one(-1) }, lead: two ? W.lead : 0, nod: nod, flying: true };
      S.stats = { Fr: 0, stride: S.v / f, period: 1 / f, duty: DOWN, run: 0, phases: [0], v: S.v, gait: W.glide > 0.6 ? 'Gliding' : S.v < 0.12 * cruise ? 'Hanging in the air' : 'Flying', steps: 60 * f, air: 1, heading: S.h, turn: S.om, glide: W.glide };
      return S.pose;
    }
    return { rig: rig, stroke: stroke, step: step, measures: measures, DOWN: DOWN };
  };
});
