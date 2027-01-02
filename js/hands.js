// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* What the hands do: loose at the end of a hanging arm, half closed in a run, fists on guard, and for each thing that is
   held the way it is held. The motion core's hands are points; this gives them fingers, for models that have some.

   var H = ClioHands.create(seed);                      // one for each body: what its hands were doing a moment ago
   var two = ClioHands.step(H, pose, S, life, character);      // after each step of the core: [right, left], each
     { f: 19 numbers (below), at: 0..1, how much it holds, kind: what for, thumb: which way the thumb should lie (a direction, or null) }

   The 19: for the index, middle, ring and little finger the bend of the three joints (knuckle, middle, tip); how far the
   fingers are spread (1: as they lie at ease); the thumb's direction (along the hand, out to its side, across the palm)
   and the bend of its two joints; the bend of the wrist (towards the palm). Angles in radians.

   SHAPES holds one row for each way of holding, in degrees. A hand at ease has the angles measured on forty people
   (Lee and Jung 2014, 10.1080/10803548.2014.11077038); a handful of grips does most of what hands do in a day (Zheng, De
   La Rosa and Dollar 2011), so there are few. A hand that goes to take something opens first, widest about two thirds of
   the way there, and closes on it (Jeannerod 1984, 10.1080/00222895.1984.10735319). See notes/life-and-models.md. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioHands = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var RAD = Math.PI / 180, N = 19;
  //            index         middle        ring          little        spread thumb: along out across  bends    wrist
  var SHAPES = {
    ease:     [27, 26, 10,   32, 27, 10,   24, 32, 8,    29, 34, 12,   0.8,  0.86, 0.40, 0.30,  18, 10,  -8],
    loose:    [48, 50, 22,   53, 54, 24,   54, 58, 26,   52, 56, 26,   0.5,  0.80, 0.26, 0.54,  22, 18,  -10],      // a runner's hand
    fist:     [78, 104, 72,  84, 106, 74,  86, 106, 74,  84, 102, 72,  0.2,  0.70, 0.22, 0.68,  58, 52,  -6],
    flat:     [4, 5, 2,      3, 4, 2,      4, 5, 2,      6, 7, 3,      0.7,  0.82, 0.55, 0.12,  6, 4,    0],
    splay:    [-6, 12, 6,    -4, 11, 6,    -5, 12, 6,    -7, 14, 7,    2.6,  0.58, 0.81, 0.05,  2, 2,    -22],
    open:     [14, 26, 12,   14, 28, 12,   16, 28, 12,   18, 28, 12,   1.6,  0.62, 0.62, 0.48,  6, 8,    -16],      // about to take something
    hook:     [40, 92, 52,   44, 94, 54,   46, 94, 54,   46, 88, 50,   0.3,  0.76, 0.20, 0.62,  28, 34,  2],        // a handle, a strap, a rung
    ledge:    [58, 42, 14,   58, 44, 14,   58, 44, 14,   60, 42, 14,   0.8,  0.80, 0.42, 0.42,  10, 12,  -20],      // the edge of something, by the fingers
    grip:     [56, 72, 42,   62, 76, 44,   66, 78, 44,   66, 74, 42,   0.4,  0.70, 0.20, 0.68,  24, 30,  -14],      // a bar in the fist
    trigger:  [30, 26, 12,   62, 78, 44,   66, 80, 44,   66, 76, 42,   0.5,  0.78, 0.18, 0.60,  16, 18,  -8],
    cradle:   [30, 38, 20,   34, 40, 22,   36, 42, 22,   36, 42, 22,   0.9,  0.62, 0.66, 0.42,  10, 14,  -12],      // something thick lying in the hand
    pump:     [44, 58, 30,   48, 62, 32,   50, 62, 32,   50, 60, 30,   0.6,  0.76, 0.28, 0.60,  28, 34,  -14],      // round a fore-end that is worked
    support:  [50, 60, 30,   54, 64, 32,   56, 64, 32,   56, 62, 30,   0.3,  0.84, 0.44, 0.30,  8, 6,    -14],      // round the other hand on a pistol
    cup:      [46, 74, 40,   52, 76, 40,   58, 80, 42,   54, 72, 36,   0.5,  0.74, 0.20, 0.64,  18, 34,  -10],      // a cup by its ear
    pinch:    [52, 42, 18,   56, 48, 20,   52, 50, 22,   46, 46, 20,   0.6,  0.70, 0.20, 0.68,  20, 14,  -14],      // something small between the fingertips
    ball:     [36, 42, 24,   38, 44, 24,   40, 44, 24,   42, 44, 24,   1.7,  0.60, 0.44, 0.66,  14, 22,  -14],
    book:     [46, 18, 8,    48, 18, 8,    48, 20, 8,    48, 22, 8,    0.5,  0.72, 0.30, 0.62,  16, 10,  -10]
  };
  // where the middle of what is held lies: this far along the hand and this far out of the palm, in lengths of the palm
  var GRASP = { hook: [1.12, 0.30], ledge: [1.30, 0.16], grip: [0.88, 0.32], trigger: [0.88, 0.32], cradle: [0.72, 0.42], pump: [0.78, 0.36], support: [0.80, 0.62], cup: [1.15, 0.50], pinch: [1.36, 0.62], ball: [1.02, 0.60], book: [1.15, 0.34] };
  var ITEM = { 0: 'pinch', 1: 'pinch', 2: 'cup', 3: 'book', 4: 'ball' }, LONG = { rifle: 1, shotgun: 1, launcher: 1, chaingun: 1, sidegun: 1, flamer: 1, pistol: 1 };
  Object.keys(SHAPES).forEach(function (k) { SHAPES[k] = SHAPES[k].map(function (v, i) { return i === 12 || i > 12 && i < 16 ? v : v * RAD; }); });

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function far(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); }
  function blend(a, b, k) { var o = [], i; for (i = 0; i < N; i++) o.push(a[i] + (b[i] - a[i]) * k); return o; }
  function rnd(H) { H.rng = (Math.imul(H.rng, 1664525) + 1013904223) >>> 0; return H.rng / 4294967296; }

  function create(seed) {
    var H = { seed: seed || 0, rng: (Math.imul((seed || 0) >>> 0, 2654435761) ^ 0x2f6e2b1) >>> 0, t: null, two: [], own: [], idle: [], from: null }, i, k;
    for (i = 0; i < 3; i++) rnd(H);
    // a person's own hands: how closed at ease, how closed in a run, how restless, and a little for each finger
    for (k = 0; k < 2; k++) {
      var own = []; for (i = 0; i < 4; i++) own.push(seed ? 2 * rnd(H) - 1 : 0);
      H.own.push(own); H.idle.push({ what: '', t: 0, dur: 0, wait: 2 + 6 * rnd(H) }); H.two.push(null);
    }
    H.close = seed ? 2 * rnd(H) - 1 : 0; H.runs = seed ? 2 * rnd(H) - 1 : 0; H.restless = seed ? rnd(H) : 0.5;
    return H;
  }

  /* What is in each hand, or under it, and how much of the hand it has: [{ kind, hold, thumb }]. thumb: the way the thumb
     lies along what is held; null where the arm decides. */
  function holds(pose, ch) {
    var out = [{ kind: '', hold: 0, thumb: null }, { kind: '', hold: 0, thumb: null }];
    if (!pose.arms) return out;
    var hd = pose.heading || 0, fw = [Math.cos(hd), 0, Math.sin(hd)], side = pose.side || [-fw[2], 0, fw[0]];
    function near(p, r, kind, thumb, only) {
      if (p) [0, 1].forEach(function (k) { if (only != null && k !== only) return; var h = 1 - smooth(r, r + 0.06, far(pose.arms[k].hand, p)), sg = k ? -1 : 1; if (h > out[k].hold) out[k] = { kind: kind, hold: h, thumb: typeof thumb === 'function' ? thumb(sg) : thumb }; });
    }
    // the hand under a long gun may be nearer than the fore-end: a shotgun is worked with it, and a short arm takes hold where it reaches
    function along(w, h) { var a = 0, i; for (i = 0; i < 3; i++) a += (h[i] - w.fore[i]) * w.dir[i]; a = Math.max(-0.55 * far(w.fore, w.grip), Math.min(a, 0)); return [0, 1, 2].map(function (k) { return w.fore[k] + a * w.dir[k]; }); }
    function inward(sg) { return [-sg * side[0], -sg * side[1], -sg * side[2]]; }
    function outward(sg) { return [sg * side[0], sg * side[1], sg * side[2]]; }
    (pose.props || []).forEach(function (w) {
      if (w.kind === 'case') near(w.grip, 0.05, 'hook', fw);
      else if (w.kind === 'trolley') near(w.grip, 0.05, 'hook', inward);
      else if (w.kind === 'sword') near(w.grip, 0.05, 'grip', w.dir, 0);
      else if (w.kind === 'longsword' || w.kind === 'katana') { near(w.grip, 0.05, 'grip', w.dir, 0); near(w.fore, 0.04, 'grip', w.dir, 1); }
      else if (w.kind === 'hammer' || w.kind === 'axe' || w.kind === 'pickaxe' || w.kind === 'shovel') { near(w.grip, 0.05, 'grip', w.dir, 0); if (w.fore) near(w.fore, 0.05, 'grip', w.dir, 1); }
      else if (w.kind === 'shield') near(w.grip, 0.05, 'grip', w.up);
      else if (w.kind === 'pistol' && w.fore) { near(w.grip, 0.04, 'trigger', w.up, 0); near(w.fore, 0.04, 'support', w.up, 1); }
      else if (w.kind === 'chaingun') { near(w.grip, 0.04, 'trigger', w.up, 0); near(w.fore, 0.04, 'grip', [-w.dir[0], -w.dir[1], -w.dir[2]], 1); }      // the bar over its barrels, from above
      else if (LONG[w.kind]) { near(w.grip, 0.04, 'trigger', w.up); near(w.fore && along(w, pose.arms[1].hand), 0.04, w.kind === 'shotgun' ? 'pump' : 'cradle', outward); if (w.load > 0) near(w.magB, 0.05, 'pinch', w.up, 1); }
    });
    // the other hand at a scabbard, just behind its mouth, the thumb up to the guard
    var h = pose.sheath; if (h && h.held > 0) near([0, 1, 2].map(function (k) { return h.o[k] + 0.03 * h.dir[k]; }), 0.05, 'grip', [-h.dir[0], -h.dir[1], -h.dir[2]], 1);
    // the bars of what he rides: round them, the thumb towards the middle
    (pose.grips || []).forEach(function (g, k) { if (g) near(g.p, 0.04, 'grip', g.way, k); });
    var c = pose.carry;
    if (c && c.held !== false && c.size) [0, 1].forEach(function (k) {
      var r = pose.arms[k].hand, q = [r[0] - c.c[0], r[1] - c.c[1], r[2] - c.c[2]], d = function (a) { return Math.abs(q[0] * a[0] + q[1] * a[1] + q[2] * a[2]); };
      if (d(c.side) < c.size.w / 2 + 0.06 && d(c.f) < c.size.d / 2 + 0.08 && d(c.u) < c.size.h / 2 + 0.08 && out[k].hold < 0.9) out[k] = { kind: 'hook', hold: 0.9, thumb: [c.u[0] + 0.6 * c.f[0], c.u[1] + 0.6 * c.f[1], c.u[2] + 0.6 * c.f[2]] };
    });
    if (pose.item) out[pose.item.hand] = { kind: ITEM[pose.item.kind] || 'pinch', hold: 1, thumb: [0, 1, 0] };
    if (pose.climbing) out = [0, 1].map(function (k) { return { kind: ch && ch.onLedge ? 'ledge' : 'hook', hold: 1, thumb: inward(k ? -1 : 1) }; });
    return out;
  }

  /* pose: of this step; S: the core's state (its clock, pace and the action in progress), or null for a pose by itself
     (then the hands are at once where they are going); life: 0..1, how restless hands with nothing to do are */
  function step(H, pose, S, life, ch) {
    var dt = S && H.t != null && S.t > H.t ? Math.min(S.t - H.t, 0.1) : 0, first = !S || H.t == null || S.t < H.t; if (S) H.t = S.t;
    var hold = holds(pose, { onLedge: !!(S && S.mode === 'ledge') }), act = S && S.act, run = S && S.stats ? S.stats.run || 0 : 0, v = S ? S.v || 0 : 0, out = [], k, i;
    var guard = S && S.guard ? clamp(S.guard.x, 0, 1) : 0, air = S ? S.airB || 0 : 0, hit = S && S.flinch ? clamp(2.2 * Math.abs(S.flinch.x), 0, 1) : 0, moving = clamp(v / 1.2, 0, 1); life = life || 0;
    for (k = 0; k < 2; k++) {
      var q = hold[k], own = H.own[k];
      // taking hold and letting go take a moment: the palm comes to a thing as the hand gets there, and leaves it by degrees
      if (act && act.name === 'take' && act.got == null && !(q.hold > 0) && (act.hand === k || act.hand < 0 && !k)) q = { kind: ITEM[act.kind] || 'pinch', hold: smooth(0.45, 1, act.hop ? act.r : act.t / act.tc), thumb: [0, 1, 0] };
      var A = H.at || (H.at = [{ x: 0, v: 0, q: null }, { x: 0, v: 0, q: null }]), at = A[k]; if (first || !at.q) { at.x = q.hold; at.v = 0; } if (q.hold > 0 || !at.q) at.q = { kind: q.kind, hold: q.hold, thumb: q.thumb };
      if (dt > 0) { var nh = Math.max(1, Math.ceil(dt * 120 - 0.01)), hh = dt / nh; while (nh-- > 0) { at.v += (900 * (q.hold - at.x) - 60 * at.v) * hh; at.x += at.v * hh; } at.x = clamp(at.x, 0, 1); } if (at.x < 1e-3 && !(q.hold > 0)) { at.x = 0; at.v = 0; }
      q = { kind: q.hold > 0 ? q.kind : at.x > 0 ? at.q.kind : '', hold: at.x, thumb: q.hold > 0 ? q.thumb : at.q.thumb };
      var free = 1 - q.hold, want = SHAPES.ease, speed = 9, kind = '', I = H.idle[k];
      // at ease: some people's hands are more closed than others'; a runner's half close, one more than another; a walker's lag behind the arm
      want = blend(want, SHAPES.loose, clamp(0.16 * H.close + run * (0.75 + 0.35 * H.runs), -0.3, 1.1));
      want = blend(want, SHAPES.fist, clamp(run * (H.runs - 0.55), 0, 0.4)); if (S && S.manner) want = blend(want, SHAPES.fist, 0.8 * S.manner.fist * (1 - 0.4 * run));
      if (S && !pose.down) { var lag = 0.07 * moving * (1 - 0.5 * run) * Math.sin(2 * Math.PI * (S.phase + 0.5 * k) + 0.9); for (i = 0; i < 12; i++) want[i] += lag; }
      for (i = 0; i < 4; i++) { want[3 * i] += 0.05 * own[i]; want[3 * i + 1] += 0.07 * own[i]; }
      // restless hands: each finger drifts by itself; now and then a hand closes and opens, the thumb rubs the finger, the fingers drum, or the hand is stretched
      if (life > 0 && S) {
        for (i = 0; i < 4; i++) { var w = Math.sin(S.t * (0.61 + 0.13 * i) + 2.1 * i + 3 * k) + Math.sin(S.t * (0.37 + 0.09 * i) + 4.7 * k + i); want[3 * i] += 0.028 * life * w; want[3 * i + 1] += 0.040 * life * w; }
        var busy = free < 0.5 || !!act || guard > 0.1 || !!pose.swimming || !!pose.down || air > 0.1;
        if (dt > 0) {
          I.t += dt; if (busy && I.what && I.what !== 'regrip') { I.what = ''; I.t = 0; }
          if (I.what && I.t > I.dur) { I.what = ''; I.t = 0; I.wait = (3 + 11 * rnd(H)) * (1.4 - 0.8 * H.restless) * (1 + 0.8 * moving + run); }
          else if (!I.what && !busy && I.t > I.wait) {
            var a = rnd(H), b = rnd(H); I.t = 0;
            if (moving > 0.3) { I.what = a < 0.7 ? 'close' : 'stretch'; I.dur = 0.8 + 0.7 * b; } else { I.what = a < 0.35 ? 'close' : a < 0.65 ? 'rub' : a < 0.85 ? 'drum' : 'stretch'; I.dur = I.what === 'rub' ? 1.4 + 1.6 * b : I.what === 'drum' ? 0.9 + 0.5 * b : 0.9 + 0.8 * b; }
          }
        }
        var u = I.what ? I.t / I.dur : 0, env = I.what ? Math.sin(Math.PI * clamp(u, 0, 1)) * life * free * (1 - guard) : 0;
        if (I.what === 'close') want = blend(want, SHAPES.fist, 0.62 * env);
        else if (I.what === 'stretch') { want = blend(want, SHAPES.splay, 0.75 * env); }
        else if (I.what === 'rub') { want = blend(want, SHAPES.pinch, 0.7 * Math.min(1, 2 * env)); var rb = Math.sin(15 * I.t) * env; want[17] += 0.12 * rb; want[1] += 0.10 * rb; want[15] += 0.05 * rb; }
        else if (I.what === 'drum') for (i = 0; i < 4; i++) { var dr = Math.max(0, Math.sin(2 * Math.PI * (2 * u - 0.13 * (3 - i)))) * env; want[3 * i] += 0.34 * dr; want[3 * i + 1] += 0.12 * dr; }
      }
      // in the air and struck: hands fly open; swimming they are flat; on the ground after a fall they lie open
      if (air > 0) { want = blend(want, SHAPES.open, 0.8 * air); speed = 14; }
      if (pose.swimming) { want = blend(want, SHAPES.flat, 0.85); speed = 8; }
      if (hit > 0) { want = blend(want, SHAPES.splay, 0.7 * hit); speed = 22; }
      if (pose.down) want = blend(want, SHAPES.ease, 0.6 * (1 - (pose.rising || 0)));
      if (pose.arms && pose.arms[k].press) { want = blend(want, SHAPES.splay, 0.55 * pose.arms[k].press.on); want = blend(want, SHAPES.flat, 0.5 * pose.arms[k].press.on); want[18] *= 1 - pose.arms[k].press.on; speed = 14; }      // leant on
      if (S && S.stun > 0) { want = blend(want, SHAPES.splay, 0.8 * clamp(S.braceH || 0, 0, 1)); speed = 18; }
      // on guard: fists, not quite closed until one is thrown
      if (guard > 0) {
        var tight = act && act.name === 'punch' ? act.hand === k ? 1 : 0.9 : 0.86; want = blend(want, SHAPES.fist, guard * tight); kind = 'fist'; speed = act && act.name === 'punch' ? 34 : 16;
      }
      // something is held
      if (q.hold > 0) {
        var sh = SHAPES[q.kind], tr = sh; kind = q.kind;
        if (q.kind === 'trigger') (pose.props || []).forEach(function (p) { if (p.flash > 0.05 && p.grip && far(pose.arms[k].hand, p.grip) < 0.1) { tr = sh.slice(); tr[0] += 0.10; tr[1] += 0.42; tr[2] += 0.22; } });
        want = blend(want, tr, q.hold); speed = Math.max(speed, 16);
        // now and then a long hold is shifted: the fingers let go a little and close again
        if (life > 0 && S && dt > 0 && q.hold > 0.9 && (q.kind === 'hook' || q.kind === 'grip' || q.kind === 'cradle' || q.kind === 'pump') && !pose.climbing) {
          if (I.what !== 'regrip' && I.t > I.wait) { I.what = 'regrip'; I.t = 0; I.dur = 0.55 + 0.3 * rnd(H); }
          if (I.what === 'regrip') for (i = 0; i < 12; i++) want[i] *= 1 - 0.30 * life * Math.pow(Math.sin(Math.PI * clamp(I.t / I.dur - 0.09 * Math.floor(i / 3), 0, 1)), 2);
        }
      }
      // going to take something, or putting it down: the hand opens on the way, closes on it, and opens to let it go
      if (act && (act.name === 'take' || act.name === 'place') && (act.hand === k || act.hand < 0 && !k)) {
        var it = SHAPES[ITEM[act.name === 'take' ? act.kind : pose.item ? pose.item.kind : 0]] || SHAPES.pinch, r, wide;
        if (act.name === 'take' && act.got == null) { r = act.hop ? act.r : act.t / act.tc; wide = smooth(0, 0.62, r) * (1 - smooth(0.70, 1, r)); want = blend(blend(want, it, smooth(0.45, 1, r)), SHAPES.open, wide); speed = 22; kind = 'reach'; }
        else if (act.name === 'place' && act.got != null) { want = blend(want, SHAPES.open, 1 - smooth(0.25 * act.back, 0.8 * act.back, act.t - act.got)); speed = 20; kind = 'release'; }
      }
      if (act && act.name === 'throw' && k === 0) { var tq = act.t / act.dur; want = blend(want, SHAPES.ball, smooth(0.08, 0.2, tq) * (1 - smooth(0.55, 0.6, tq))); want = blend(want, SHAPES.splay, smooth(0.57, 0.63, tq) * (1 - smooth(0.72, 0.95, tq))); speed = 26; }
      if (act && (act.name === 'pickup' && act.t < 0.42 * act.dur || act.name === 'putdown' && act.t > 0.60 * act.dur)) { var pq = act.t / act.dur; want = blend(want, SHAPES.open, act.name === 'pickup' ? smooth(0.05, 0.2, pq) * (1 - smooth(0.34, 0.42, pq)) : smooth(0.60, 0.66, pq) * (1 - smooth(0.8, 0.95, pq))); speed = 20; }
      // the fingers take a moment: a spring for each joint, the ring and little finger a touch slower
      var st = H.two[k]; if (first || !st) st = H.two[k] = { x: want.slice(), v: want.map(function () { return 0; }) };
      if (dt > 0) {
        for (i = 0; i < N; i++) { var om = speed * (i > 5 && i < 12 ? 0.9 : 1), n = Math.max(1, Math.ceil(dt * om / 0.5)), h = dt / n, j; for (j = 0; j < n; j++) { st.v[i] += (om * om * (want[i] - st.x[i]) - 2 * om * st.v[i]) * h; st.x[i] += st.v[i] * h; } }
      }
      out.push({ f: st.x.slice(), at: q.hold, kind: kind, thumb: q.thumb });
    }
    return out;
  }
  return { create: create, step: step, holds: holds, SHAPES: SHAPES, GRASP: GRASP };
});
