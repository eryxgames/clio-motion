// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The sound of a body that moves. Nothing sounds by itself: every sound is set off by something the motion does, a foot that
   lands or lifts, a breath that goes with the stride, a blow. What it sounds like comes from where it happens:

     nature   what the body is made of: person, beast, insect, soft, servo (a light machine), hydraulic (a heavy one)
     floor    what it treads on: concrete, wood, gravel, dirt, grass, snow, sand, metal, water, mud
     space    where that is: dry, room, hall, street, forest, cave, open
     mass     kg; size, pitch and weight of the sounds follow from it

   The step comes first. Every sound is measured when it is made, and the others are set so many decibels below the step, so
   that none of them can cover it. Steps on a floor come from Ballistic Foley Lab (vendor/ballistic, B); shell, hide, wet skin,
   breath, cloth, servos and hydraulics are made here.

   ClioFoley(B).make(where) -> foley
     where               { nature, floor, space, mass, legs, seed, body, breath, room: how much of each, 0 to 1 (0.5 as meant),
                          slow: true in slow motion, where all sounds lower and longer }
     foley.hear(mark)    -> [{ t, key, i, gain, x, rate, part }]  what sounds because of a mark
                         mark { t: s, type: 'land', 'lift' or an event of the core, leg, who, down: m/s, drop: m, stands, speed, x: -1 to 1, far: m, lead, floor }
     foley.sound(key, i) -> { ch: Float32Array, hit: s, how }      made when first asked for
     foley.echo()        -> { L, R } or null                       the space as an impulse response, wet level included
     foley.score(marks, seconds)  -> [event]                       a loop's marks, heard twice, the second time kept
     foley.mix(events, seconds, { lufs, peak }) -> { L, R, parts, lufs, gain }   the loop as sound, its end running into its beginning  */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioFoley = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SR = 48000, PI = Math.PI, TAU = 2 * PI;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function db(x) { return Math.pow(10, x / 20); }

  /* How loud each part is, in decibels against the step (0). `touch`: together, when a foot lands. */
  var NATURES = {
    person:    { name: 'Person', foot: 'shoe', heavy: 1, touch: [['floor', -2], ['heel', -1]], swing: ['cloth', -33] },
    beast:     { name: 'Beast', foot: 'bare', heavy: 8, touch: [['floor', 0], ['claws', -13]], swing: ['hide', -27], breath: -22 },
    insect:    { name: 'Insect', foot: 'bare', heavy: 8, touch: [['taps', 0], ['floor', -6]], swing: ['shell', -21], lift: ['scratch', -23] },
    soft:      { name: 'Soft', foot: 'bare', heavy: 8, touch: [['squelch', 0], ['floor', -5]], swing: null, lift: ['suck', -10], breath: -26 },
    servo:     { name: 'Light machine', foot: 'metal', dull: 5200, heavy: 5, touch: [['floor', 0], ['click', -14]], swing: ['servo', -22] },
    hydraulic: { name: 'Heavy machine', foot: 'metal', dull: 3400, heavy: 16, touch: [['floor', 0], ['clank', -11]], swing: ['ram', -21], lift: ['release', -24] }
  };
  var FLOORS = { concrete: 0, wood: 0, gravel: -1, dirt: -3, grass: -5, snow: -4, sand: -5, metal: 0, water: -1, mud: -2 };      // how much softer a step is on each
  /* A space: how long it rings low, middle and high (s), how loud against what it answers (dB), how long until it does (ms),
     early answers, and the quiet sound of the place itself: level against the step, colour from and to (Hz). */
  var SPACES = {
    dry:    null,
    room:   { t: [0.45, 0.38, 0.22], wet: -13, wait: 6, early: 7, tone: [-50, 40, 300] },
    hall:   { t: [1.5, 1.3, 0.7], wet: -14, wait: 18, early: 9, tone: [-48, 40, 350] },
    street: { t: [0.9, 0.8, 0.45], wet: -17, wait: 28, early: 6, tone: [-42, 45, 420] },
    forest: { t: [0.5, 0.42, 0.16], wet: -19, wait: 22, early: 12, tone: [-43, 220, 1500] },
    cave:   { t: [2.6, 2.2, 0.9], wet: -11, wait: 24, early: 9, tone: [-48, 35, 220] },
    open:   { t: [0.25, 0.2, 0.08], wet: -24, wait: 40, early: 3, tone: [-44, 160, 900] }
  };

  // ---- small tools
  function noise(n, r) { var b = new Float32Array(n), i; for (i = 0; i < n; i++) b[i] = 2 * r() - 1; return b; }
  // two-pole filters: 'low', 'high', 'band'; twice round for a loop
  function filter(b, kind, f, q, round) {
    var w = TAU * clamp(f, 10, 20000) / SR, s = Math.sin(w), c = Math.cos(w), al = s / (2 * (q || 0.707)), b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al, x1 = 0, x2 = 0, y1 = 0, y2 = 0, n = b.length, o = new Float32Array(n), t, i;
    if (kind === 'low') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else if (kind === 'high') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; } else { b0 = al; b1 = 0; b2 = -al; }
    for (t = round ? 0 : 1; t < 2; t++) for (i = 0; i < n; i++) { var x = b[i], y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y; }
    return o;
  }
  function into(o, b, at, g) { var s = Math.round(at * SR), i; for (i = 0; i < b.length && s + i < o.length; i++) if (s + i >= 0) o[s + i] += b[i] * g; return o; }
  function shaped(b, f) { var n = b.length, i; for (i = 0; i < n; i++) b[i] *= f(i / n, i / SR); return b; }
  function bell(u) { return u <= 0 || u >= 1 ? 0 : Math.pow(Math.sin(PI * u), 2); }      // how fast a foot moves through its step
  // the ear's weighting of BS.1770, and how strong a sound is: its loudest 30 ms, as a small speaker gives them, without the lowest tones
  var K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621];
  function heard(b, round) { [K1, K2].forEach(function (k) { var o = new Float32Array(b.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0, t, i; for (t = round ? 0 : 1; t < 2; t++) for (i = 0; i < b.length; i++) { var x = b[i], y = k[0] * x + k[1] * x1 + k[2] * x2 - k[3] * y1 - k[4] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y; } b = o; }); return b; }
  function strength(b) { var w = Math.round(0.03 * SR), k = heard(filter(b, 'high', 120)), s = 0, m = 0, i; for (i = 0; i < k.length + w; i++) { if (i < k.length) s += k[i] * k[i]; if (i >= w && i - w < k.length) s -= k[i - w] * k[i - w]; if (s > m) m = s; } return Math.sqrt(m / w); }
  function lufs(L, R) {      // of a loop
    var a = heard(L, true), b = heard(R, true), n = a.length, w = Math.min(Math.round(0.4 * SR), n), h = Math.round(0.1 * SR), z = [], i, k; for (i = 0; i < n; i += h) { var s = 0; for (k = 0; k < w; k++) { var j = (i + k) % n; s += a[j] * a[j] + b[j] * b[j]; } z.push(s / w); }
    function mean(q) { return q.length ? q.reduce(function (x, y) { return x + y; }, 0) / q.length : 0; } function L1(x) { return -0.691 + 10 * Math.log(x + 1e-12) / Math.LN10; }
    z = z.filter(function (x) { return L1(x) > -70; }); var g = L1(mean(z)) - 10; return L1(mean(z.filter(function (x) { return L1(x) > g; })));
  }

  // holds the peaks of a loop under `top`: turned down from 2 ms before each until 2 ms after, and let go within 25 ms
  function hold(L, R, top) {
    var n = L.length, a = 96, k = Math.exp(-1 / (0.008 * SR)), g = new Float32Array(n).fill(1), any = 1, i, j; for (i = 0; i < n; i++) { var x = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (x > top) { var h = top / x; any = Math.min(any, h); for (j = -a; j <= a; j++) { var q = (i + j + n) % n; if (h < g[q]) g[q] = h; } } } if (any === 1) return 0;
    var e = 1, o = new Float32Array(n), t; for (t = 0; t < 2; t++) for (i = 0; i < n; i++) { e = g[i] < e ? g[i] : 1 - (1 - e) * k; if (g[i] < e) e = g[i]; o[i] = e; }
    var s = 0; for (i = -a; i < a; i++) s += o[(i + n) % n]; for (i = 0; i < n; i++) { var v = s / (2 * a); L[i] *= v; R[i] *= v; s += o[(i + a) % n] - o[(i - a + n) % n]; } return -20 * Math.log(any) / Math.LN10;
  }

  return function (B) {
    var CHITIN = { f0: 1150, ratios: [1, 1.47, 2.26, 3.31, 4.72, 6.2], t60: 0.03, slope: 0.35, contact: 0.00016, eff: 0.8, noise: { dur: 0.0025, hp: 1800, lp: 11000, gain: 0.45 }, grains: null };      // a thin hollow tube, much damped
    var HORN = { f0: 620, ratios: [1, 1.7, 2.8, 4.1], t60: 0.022, slope: 0.4, contact: 0.0003, eff: 0.7, noise: { dur: 0.005, hp: 700, lp: 3200, gain: 0.4 }, grains: null };
    if (B && !B.GROUNDS.plank) B.GROUNDS.plank = { hit: 'wood', sc: 0.6, thud: 1 };      // a board that does not creak at every step
    function hit(spec, sc, r, o) { return B._modal(spec, 0.02, sc, r, o || {}); }

    /* The sounds. Each: (r: random numbers, w: the place, T: seconds it lasts, for those that go with a movement) -> samples;
       .hit is where the moment falls in it. sz: the body's size against one of 40 kg, small bodies higher. */
    var MAKE = {
      floor: function (r, w, T, i, how) {
        var f = w.floor === 'wood' && i % 7 ? 'plank' : w.floor, p = { kind: 'footsteps', ftFoot: w.foot || NATURES[w.nature].foot, ftSurface: f, ftMass: Math.max(0.5, w.mass * (w.legs > 2 ? 2 / w.legs : 1)), ftSteps: 1, ftGait: w.fast ? 'run' : 'walk', ftGear: 0, ftDist: 1, env: 'none', ground: 0 }, x = B.renderRaw(B.merge(B.DEFAULTS, p), w.seed * 1000 + i), e = x.events.filter(function (q) { return q.k === 'impact'; })[0], o = new Float32Array(x.L.length), k;
        for (k = 0; k < o.length; k++) o[k] = 0.5 * (x.L[k] + x.R[k]) * x.peakPa; if (NATURES[w.nature].dull) o = filter(filter(o, 'low', NATURES[w.nature].dull), 'low', 1.3 * NATURES[w.nature].dull); o = level2(o); o.hit = e ? e.t : 0; how.engine = 'ballistic'; how.params = p; how.seed = w.seed * 1000 + i; return o;
      },
      // the heel's edge on a hard floor, and the ball of the foot after it
      heel: function (r, w) { var o = new Float32Array(0.3 * SR), f = w.floor === 'wood' ? ['wood', 2.1] : w.floor === 'metal' ? ['steel', 1.1] : ['concrete', 0.8], t = w.floor === 'metal' ? 0.05 : 1, q = { maxModes: 5, noGrains: true, t60Scale: t }, sc = f[1] * (0.92 + 0.16 * r()); into(o, filter(hit(f[0], sc, r, q), 'low', 2900), 0, 1); into(o, filter(hit(f[0], 0.85 * sc, r, q), 'low', 1700), (w.fast ? 0.035 : 0.085) + 0.02 * r(), 0.35 + 0.15 * r()); o.hit = 0; return o; },
      // claw tips on the ground, two or three just after one another, each a hollow tube
      taps: function (r, w) { var o = new Float32Array(0.16 * SR), n = 2 + (r() < 0.6), t = 0, k; for (k = 0; k < n; k++) { into(o, hit(CHITIN, w.high * (0.85 + 0.3 * r()), r), t, k ? 0.35 + 0.35 * r() : 1); t += 0.004 + 0.011 * r(); } o.hit = 0; return o; },
      claws: function (r, w) { var o = new Float32Array(0.14 * SR), t = 0, k; for (k = 0; k < 3; k++) { into(o, hit(HORN, w.high * (0.8 + 0.4 * r()), r, { maxModes: 4 }), t, 0.5 + 0.5 * r()); t += 0.006 + 0.012 * r(); } o.hit = 0; return o; },
      // a claw that lets go of the ground: small slips, quick at first
      scratch: function (r, w) { var T = 0.05 + 0.04 * r(), o = new Float32Array((T + 0.05) * SR), n = 9 + Math.floor(7 * r()), k; for (k = 0; k < n; k++) { var u = Math.pow(r(), 1.5); into(o, hit(CHITIN, w.high * (1.6 + 1.2 * r()), r, { maxModes: 2, t60Scale: 0.35 }), T * u, (1 - 0.8 * u) * (0.3 + 0.7 * r())); } o.hit = 0; return o; },
      // plates of the shell sliding on one another while the leg swings: a slip each time the joints have turned far enough
      shell: function (r, w, T) {
        var o = new Float32Array((T + 0.05) * SR), n = 5 + Math.floor(4 * r()), k; for (k = 0; k < n; k++) { var u = (k + 0.2 + 0.6 * r()) / n; u = u + Math.sin(TAU * (u - 0.5)) / TAU * -0.6; u = clamp(u, 0.03, 0.95); into(o, hit(CHITIN, w.high * (1.3 + 1.1 * r()), r, { maxModes: 3, t60Scale: 0.5 }), T * u, (0.25 + 0.75 * bell(u)) * Math.exp(0.7 * (r() + r() - 1))); }
        into(o, shaped(filter(filter(noise(Math.round(T * SR), r), 'band', 3200 * w.high, 0.8), 'low', 7000), bell), 0, 0.02 * peak(o) / 0.1); o.hit = 0; return o;
      },
      // hide over muscle: a low, soft rub
      hide: function (r, w, T) { var n = Math.round(T * SR), a = filter(filter(noise(n, r), 'band', 420 * w.low, 0.7), 'low', 1300), p = r() * TAU, f = 7 + 6 * r(); a = shaped(a, function (u, t) { return bell(u) * (0.75 + 0.25 * Math.sin(TAU * f * t + p)); }); a.hit = 0; return a; },
      cloth: function (r, w, T) { var n = Math.round(T * SR), a = filter(filter(noise(n, r), 'high', 500), 'low', 2600); a = shaped(a, function (u) { return bell(u) * (0.6 + 0.4 * bell(clamp(2 * u - 0.6, 0, 1))); }); a.hit = 0; return a; },
      // wet: the skin slaps down, and air caught under it rises as bubbles (a bubble of radius a rings at about 3.26 / a Hz and rises in pitch)
      squelch: function (r, w) { var o = new Float32Array(0.4 * SR), n = Math.round(0.03 * SR), k; into(o, shaped(filter(noise(n, r), 'low', 620 * w.low), function (u) { return Math.sin(PI * Math.pow(u, 0.6)); }), 0, 1.6); for (k = 0; k < 9; k++) { var u = Math.pow(r(), 1.6); bubble(o, 0.008 + 0.09 * u, (0.0018 + 0.0045 * r() * r()) / w.low, 0.5 * (1 - 0.75 * u) * (0.4 + 0.6 * r()), r); } o.hit = 0; return o; },
      suck: function (r, w) { var o = new Float32Array(0.35 * SR), a = (0.008 + 0.004 * r()) / w.low, n = Math.round(0.07 * SR), ph = 0, k, i; for (i = 0; i < n; i++) { var u = i / n; ph += (3.26 / a) * (0.6 + 1.5 * u * u) / SR; o[i] += Math.sin(TAU * ph) * Math.pow(Math.sin(PI * Math.pow(u, 1.6)), 1.5) * 0.7; } for (k = 0; k < 5; k++) bubble(o, 0.05 + 0.1 * r(), (0.002 + 0.003 * r()) / w.low, 0.3, r); o.hit = 0; return o; },
      // breath: noise through a throat, in and out; the throat's length goes with the body, and with it what it lets through
      breath: function (r, w, T) {
        var o = new Float32Array(Math.round(T * SR)), f = 343 / (4 * 0.17 * Math.cbrt(w.mass / 75)), a = 0.36 * T, b = 0.46 * T;
        function puff(at, len, open, g) { var n = Math.round(len * SR), x = noise(n, r), y = new Float32Array(n), k; [[1, 1], [3, 0.5], [5, 0.22]].forEach(function (q) { into(y, filter(x, 'band', f * q[0] * open, 2.2), 0, q[1]); }); into(y, filter(filter(x, 'high', 400), 'low', 1800 * open), 0, 0.08); y = filter(filter(y, 'low', f * 4.6 * open), 'low', f * 5.5 * open); into(o, shaped(y, function (u) { return Math.pow(Math.sin(PI * Math.pow(u, 0.8)), 1.6); }), at, g);
          if (w.nature === 'beast' && open < 1) { var t = at + 0.12 * len, th = new Float32Array(o.length); while (t < at + 0.8 * len) { th[Math.round(t * SR)] = 0.5 + 0.5 * r(); t += (1 + 0.35 * (r() - 0.5)) / (30 / Math.cbrt(w.mass / 75)); } k = new Float32Array(o.length); [[1, 1], [2.6, 0.5]].forEach(function (q) { into(k, filter(th, 'band', f * q[0] * 0.8, 5), 0, q[1]); }); into(o, k, 0, 3.5 * g); } }
        puff(0, a, 1.18, 0.7); puff(a + 0.04 * T, b, 0.86, 1); o.hit = 0; return o;
      },
      // a small gear motor: its pitch is the speed of the leg
      servo: function (r, w, T) { var n = Math.round(T * SR), o = new Float32Array(n), f = 330 * w.high * (0.94 + 0.12 * r()), ph = 0, i; for (i = 0; i < n; i++) { var v = bell(i / n); ph += f * (0.35 + 0.65 * v) / SR; o[i] = Math.pow(v, 0.7) * (0.6 * Math.sin(TAU * ph) + 0.28 * Math.sin(TAU * 2 * ph + 1) + 0.16 * Math.sin(TAU * 3.02 * ph) + 0.05 * Math.sin(TAU * 7.1 * ph)); } into(o, shaped(filter(noise(n, r), 'band', 2100, 0.8), bell), 0, 0.12); o = filter(o, 'low', 2800); o.hit = 0; return o; },
      click: function (r, w) { var o = new Float32Array(0.12 * SR); into(o, hit('steel', 2.4 * w.high * (0.9 + 0.2 * r()), r, { maxModes: 4, t60Scale: 0.03, noGrains: true }), 0, 1); o.hit = 0; return o; },
      // oil under pressure pushes a leg: the pump under load, and the rush through the valve
      ram: function (r, w, T) { var n = Math.round(T * SR), o = new Float32Array(n), f = 112 * w.low * (0.97 + 0.06 * r()), i, k; for (i = 0; i < n; i++) { var t = i / SR, v = 0; for (k = 1; k < 7; k++) v += Math.sin(TAU * f * k * t + k * k) / Math.sqrt(k); o[i] = 0.25 * v * Math.pow(bell(i / n), 0.6); } o = filter(o, 'low', 700); into(o, shaped(filter(filter(noise(n, r), 'band', 1150, 0.7), 'low', 3000), function (u) { return bell(Math.pow(u, 0.7)); }), 0, 0.55); o.hit = 0; return o; },
      release: function (r) { var n = Math.round(0.16 * SR), o = shaped(filter(filter(noise(n, r), 'high', 700), 'low', 4200), function (u, t) { return Math.min(1, t / 0.006) * Math.exp(-t / 0.045); }); o.hit = 0; return o; },
      clank: function (r, w) { var o = new Float32Array(0.35 * SR); into(o, hit('steel', 0.62 * w.high * (0.9 + 0.2 * r()), r, { maxModes: 6, t60Scale: 0.09, noGrains: true }), 0, 1); o = filter(o, 'low', 3400); o.hit = 0; return o; },
      // a blow on the body, and a hand on a thing
      blow: function (r, w) { var o = new Float32Array(0.3 * SR), n = Math.round(0.09 * SR), i; for (i = 0; i < n; i++) o[i] = Math.sin(TAU * (62 + 50 * Math.exp(-i / SR / 0.02)) * i / SR) * Math.exp(-i / SR / 0.03) * Math.min(1, i / 60); into(o, shaped(filter(noise(Math.round(0.025 * SR), r), 'low', 1700), function (u) { return (1 - u) * (1 - u); }), 0, 0.9); if (NATURES[w.nature].foot === 'metal') into(o, MAKE.clank(r, w), 0, 0.8); if (w.nature === 'insect') into(o, hit(CHITIN, 0.7 * w.high, r), 0, 1.5); o.hit = 0; return o; },
      whoosh: function (r) { var n = Math.round(0.2 * SR), o = shaped(filter(filter(noise(n, r), 'band', 750, 0.8), 'low', 2200), bell); o.hit = 0.1; return o; },
      pat: function (r) { var n = Math.round(0.05 * SR), o = shaped(filter(noise(n, r), 'low', 900), function (u) { return Math.pow(1 - u, 2) * Math.min(1, u * 20); }), i; for (i = 0; i < n; i++) o[i] += 0.4 * Math.sin(TAU * 170 * i / SR) * Math.exp(-i / SR / 0.012); o.hit = 0; return o; },
      knock: function (r) { var o = new Float32Array(0.2 * SR); into(o, hit('wood', 2.2 * (0.9 + 0.2 * r()), r, { maxModes: 4, noGrains: true }), 0, 1); o.hit = 0; return o; },
      splash: function (r, w, T, i, how) { var q = {}, k; for (k in w) q[k] = w[k]; q.floor = 'water'; return MAKE.floor(r, q, T, i, how); }
    };
    // a thud is kept within 5 dB of the rest: what only a large speaker plays should not decide how loud a step is
    function level2(b) { var lo = filter(b, 'low', 130), hi = new Float32Array(b.length), i, a, c; for (i = 0; i < b.length; i++) hi[i] = b[i] - lo[i]; function top(x) { var w = 960, s = 0, m = 0, i; for (i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= w) s -= x[i - w] * x[i - w]; if (s > m) m = s; } return Math.sqrt(m); } a = top(lo); c = 1.8 * top(filter(b, 'high', 160)); c = a > c ? c / a : 1; for (i = 0; i < b.length; i++) hi[i] += c * lo[i]; return hi; }
    function peak(b) { var m = 0, i; for (i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i])); return m; }
    function bubble(o, at, a, g, r) { var f = 3.26 / a, d = 0.13 / a + 0.0072 * Math.pow(a, -1.5), n = Math.min(Math.round(5 / d * SR), o.length), s = Math.round(at * SR), ph = 0, up = 0.1 * r() * d, i; for (i = 0; i < n && s + i < o.length; i++) { var t = i / SR; ph += f * (1 + up * t) / SR; o[s + i] += g * Math.min(1, i / 40) * Math.sin(TAU * ph) * Math.exp(-d * t); } }
    // what the core's other events sound like: [sound, dB against a step]
    var DEEDS = { impact: ['blow', 5], hit: ['blow', 5], strike: ['blow', 3], fall: ['blow', 6], drop: ['blow', 3], punch: ['whoosh', -9], throw: ['whoosh', -10], jump: ['swing', -12], grab: ['pat', -12], take: ['pat', -12], grip: ['pat', -14], place: ['knock', -8], putdown: ['knock', -8], splash: ['splash', 2] };
    var MANY = 6, TIMES = [0.1, 0.14, 0.2, 0.28, 0.4, 0.56, 0.8, 1.1, 1.6, 2.2, 3.1];

    function make(o) {
      var w = { nature: NATURES[o.nature] ? o.nature : 'person', floor: o.floor in FLOORS ? o.floor : 'concrete', space: o.space in SPACES ? o.space : 'room', mass: o.mass || 72, legs: o.legs || 2, seed: (o.seed || 1) >>> 0, foot: o.foot, slow: !!o.slow, body: o.body == null ? 0.5 : o.body, breath: o.breath == null ? 0.5 : o.breath, room: o.room == null ? 0.5 : o.room };
      var N = NATURES[w.nature], pool = {}, level = {}, rnd = B.rng(w.seed * 7 + 3), last = {}, mem = {}, F = { where: w };
      w.high = clamp(Math.pow(40 / w.mass, 0.2), 0.5, 1.8); w.low = clamp(Math.pow(40 / w.mass, 0.12), 0.6, 1.5);
      function want(a) { return a <= 0 ? 0 : db((a - 0.5) * 24); }      // 0: off, 0.5: as meant, 1: 12 dB more
      function place(key) { var p = key.split('/'), q = {}, k; for (k in w) q[k] = w[k]; if (p[1] && p[1] in FLOORS) q.floor = p[1]; if (p[2] === 'fast') q.fast = true; return q; }
      // a sound of the pool, as strong as every other of its key on average: 1 is the strength of a step
      F.sound = function (key, i) {
        i = i % MANY; var s = pool[key] || (pool[key] = []); if (s[i]) return s[i]; var p = key.split('/'), how = { sound: p[0] }, T = +p[1] || 0, n = 0; for (var c = 0; c < key.length; c++) n = (n * 31 + key.charCodeAt(c)) % 65521;
        var b = MAKE[p[0]](B.rng(w.seed * 1000 + 17 * n + i), place(key), T, i, how); s[i] = { ch: b, hit: b.hit || 0, how: how }; return s[i];
      };
      F.level = function (key) { if (level[key] == null) { var a = 0, i; for (i = 0; i < 3; i++) a += Math.pow(strength(F.sound(key, 2 * i).ch), 2) / 3; level[key] = 1 / (Math.sqrt(a) || 1); } return level[key]; };
      function event(m, key, dB, part, more) { var i; do i = Math.floor(rnd() * MANY); while (i === last[key]); last[key] = i; var e = { t: m.t, key: key, i: i, gain: db(dB + (rnd() - 0.5) * 2.4) * (more || 1), x: m.x || 0, rate: (w.slow ? 0.55 : 1) * (1 + (rnd() - 0.5) * 0.05), part: part, leg: m.leg, who: m.who }; return e; }
      function near(T) { var b = TIMES[0], i; for (i = 0; i < TIMES.length; i++) if (Math.abs(Math.log(TIMES[i] / T)) < Math.abs(Math.log(b / T))) b = TIMES[i]; return b; }

      F.hear = function (m) {
        var out = [], id = (m.panel || 0) + ':' + (m.who || 0), k = id + ':' + m.leg, me = mem[id] || (mem[id] = { down: 0, y: null, stride: 0.9, breath: 0 }), lead = m.lead == null ? 1 : m.lead, g = lead * clamp(5 / (m.far || 5), 0.35, 1.6), fl = m.floor in FLOORS ? m.floor : w.floor;
        if (g < 0.004) return out;
        if (m.type === 'land') {
          // how hard: the speed the foot comes down with against its usual one, the height it came down by, how many share the weight, the pace
          me.down = me.down ? me.down + 0.15 * ((m.down || 0) - me.down) : m.down || 0; var y = m.at ? m.at[1] : 0, drop = me.y == null ? 0 : me.y - y; me.y = y;
          var hard = Math.pow(clamp((m.down || 1e-3) / (me.down || 1), 0.6, 1.5), 0.5) * (drop > 0.05 ? 1 + 1.6 * Math.min(drop, 0.5) : drop < -0.05 ? 0.8 : 1) * (N.foot === 'shoe' ? clamp(Math.pow((m.speed || 1.3) / 1.4, 0.5), 0.6, 1.7) : 1);
          // not every foot alike: fore, hind, then those between
          var n = w.legs > 2 ? w.legs : 0, acc = !n || N.foot === 'metal' ? 1 : m.nr === 1 ? 1 : m.nr === m.nrs ? 0.75 : 0.5; if (n && N.foot === 'metal') acc = m.leg % 2 ? 1 : 0.8;
          N.touch.forEach(function (q) { if (q[0] === 'heel' && !/^(concrete|wood|metal)$/.test(fl)) return; var key = q[0] === 'floor' || q[0] === 'squelch' || q[0] === 'heel' ? q[0] + '/' + fl + (N.foot === 'shoe' && m.speed > 2.4 ? '/fast' : '') : q[0]; out.push(event(m, key, q[1] + (q[0] === 'floor' ? FLOORS[fl] : 0), 'steps', g * hard * acc)); });
          // the breath goes with the stride: one to so many strides, as near as that comes to the breath of a body of this mass
          if (N.breath && lead > 0.5 && want(w.breath) && (m.leg === (m.first || 0))) {
            if (me.t != null && m.t > me.t) me.stride = clamp(m.t - me.t, 0.15, 3); me.t = m.t; var per = 1.7 * Math.pow(w.mass / 75, 0.2), many = Math.max(1, Math.round(per / me.stride)); if (me.breath % many === 0) { var T = near(many * me.stride * 0.92), e = event(m, 'breath/' + T, N.breath, 'breath', g * want(w.breath)); e.rate = clamp(T / (many * me.stride * 0.92), 0.8, 1.25); e.x *= 0.5; out.push(e); } me.breath++;
          }
          if (me[k] != null) me['T' + k] = clamp(m.t - me[k], 0.06, 2);
        } else if (m.type === 'lift') {
          me[k] = m.t; var T2 = me['T' + k] || 0.3, b = lead > 0.5 ? want(w.body) : 0, Tn = near(T2);
          if (b && N.swing) { var s = event(m, N.swing[0] + '/' + Tn, N.swing[1], 'body', g * b); s.rate = (w.slow ? 0.8 : 1) * clamp(Tn / T2, 0.75, 1.35); if (N.swing[0] === 'servo') s.rate *= 1 + 0.05 * ((m.leg || 0) % 3 - 1); out.push(s); }
          if (b && N.lift) out.push(event(m, N.lift[0], N.lift[1], 'body', g * b));
        } else if (DEEDS[m.type]) { var d = DEEDS[m.type], key2 = d[0] === 'swing' ? N.swing ? N.swing[0] + '/0.4' : 'whoosh' : d[0]; if (key2 === 'splash') key2 = 'splash/water'; out.push(event(m, key2, d[1], 'deeds', g)); }
        return out;
      };

      // the space: a few early answers, then a tail that loses its high tones first
      var ir; F.echo = function () {
        if (ir !== undefined) return ir; var s = SPACES[w.space], a = want(w.room); if (!s || !a) return ir = null; var r = B.rng(w.seed + 99), n = Math.round((s.t[0] * 1.1 + s.wait / 1000) * SR), at = Math.round(s.wait / 1000 * SR), sides = [0, 1].map(function () {
          var o = new Float32Array(n); [[40, 400], [400, 2200], [2200, 9000]].forEach(function (q, k) { var x = filter(filter(noise(n, r), 'high', q[0]), 'low', q[1]), t = s.t[k], i; for (i = at; i < n; i++) o[i] += x[i] * Math.pow(10, -3 * (i - at) / SR / t) * Math.min(1, (i - at) / (0.012 * SR)); });
          var e = 0, i; for (i = 0; i < n; i++) e += o[i] * o[i]; e = 1 / Math.sqrt(e || 1); for (i = 0; i < n; i++) o[i] *= e; for (i = 0; i < s.early; i++) { var p = Math.round(at * (0.35 + 1.6 * r())); if (p < n) for (var j = 0; j < 40 && p + j < n; j++) o[p + j] += 0.05 * (r() < 0.5 ? -1 : 1) * Math.exp(-j / 9) * (1 - i / s.early * 0.6); } return o;
        }), g = db(s.wet) * a; sides.forEach(function (o) { for (var i = 0; i < n; i++) o[i] *= g; }); return ir = { L: sides[0], R: sides[1] };
      };
      // the place itself, so many samples of it, going round
      F.tone = function (n) { var s = SPACES[w.space], a = want(w.room); if (!s || !a) return null; var r = B.rng(w.seed + 5), o = [0, 1].map(function () { var x = filter(filter(noise(n, r), 'high', s.tone[1], 0.6, true), 'low', s.tone[2], 0.6, true), m = Math.max(1, Math.round(n / SR / 3)), p = r() * TAU, e = 0, i; for (i = 0; i < n; i++) { x[i] *= 1 + 0.25 * Math.sin(TAU * m * i / n + p); e += x[i] * x[i]; } e = db(s.tone[0]) * a / Math.sqrt(e / n || 1); for (i = 0; i < n; i++) x[i] *= e; return x; }); return { L: o[0], R: o[1] }; };

      F.score = function (marks, seconds) { var out = []; [0, 1].forEach(function (turn) { marks.forEach(function (m) { var q = {}, k; for (k in m) q[k] = m[k]; q.t = m.t + turn * seconds; F.hear(q).forEach(function (e) { if (turn) { e.t -= seconds; out.push(e); } }); }); }); return out; };
      function lay(e, L, R, n) {      // one event into a loop of n samples
        var s = F.sound(e.key, e.i), g = e.gain * F.level(e.key), p = clamp(0.6 * e.x, -0.7, 0.7), gl = g * Math.cos((p + 1) * PI / 4) * Math.SQRT2, gr = g * Math.sin((p + 1) * PI / 4) * Math.SQRT2, at = Math.round((e.t - s.hit / e.rate) * SR), m = Math.floor((s.ch.length - 1) / e.rate), i;
        for (i = 0; i < m; i++) { var x = i * e.rate, a = Math.floor(x), v = s.ch[a] + (s.ch[a + 1] - s.ch[a]) * (x - a), k = (((at + i) % n) + n) % n; L[k] += v * gl; R[k] += v * gr; }
      }
      F.mix = function (events, seconds, o) {
        o = o || {}; var n = Math.round(seconds * SR), parts = {}, L = new Float32Array(n), R = new Float32Array(n), i, k; function part(name) { return parts[name] || (parts[name] = { L: new Float32Array(n), R: new Float32Array(n), n: 0 }); }
        events.forEach(function (e) { var p = part(e.part); p.n++; lay(e, p.L, p.R, n); });
        for (k in parts) for (i = 0; i < n; i++) { L[i] += parts[k].L[i]; R[i] += parts[k].R[i]; }
        var E = F.echo(); if (E) { var P = part('space'), turns = Math.ceil(E.L.length / n) + 1, X = new Float32Array(n * turns), Y = new Float32Array(n * turns); for (i = 0; i < X.length; i++) { X[i] = L[i % n]; Y[i] = R[i % n]; } var c = B.fftConvolve(X, Y, E.L, E.R), z = n * (turns - 1); for (i = 0; i < n; i++) { P.L[i] = c.L[z + i]; P.R[i] = c.R[z + i]; L[i] += P.L[i]; R[i] += P.R[i]; } }
        var T = F.tone(n); if (T) { parts.place = { L: T.L, R: T.R, n: 1 }; for (i = 0; i < n; i++) { L[i] += T.L[i]; R[i] += T.R[i]; } }
        L = filter(L, 'high', 30, 0.7, true); R = filter(R, 'high', 30, 0.7, true);
        // turned up or down as a whole, not squeezed: what is quiet stays quiet. Only the tips of the hardest blows are held down, by 5 dB at the most, for a few thousandths of a second
        var now = lufs(L, R), top = db(o.peak == null ? -3 : o.peak), pk = Math.max(peak(L), peak(R)) || 1, g = Math.min(db((o.lufs == null ? -21 : o.lufs) - now), db(5) * top / pk); for (i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
        var held = hold(L, R, top); return { L: L, R: R, parts: parts, lufs: lufs(L, R), gain: g, held: held };
      };
      return F;
    }
    // how heavy a body of this leg length is likely to be, kg
    function weigh(nature, leg, legs) { return Math.round(75 * Math.pow(leg / 0.9, 3) * (legs > 2 ? NATURES[nature].heavy : 1)) || 1; }
    return { make: make, weigh: weigh, NATURES: NATURES, FLOORS: FLOORS, SPACES: SPACES, strength: strength, lufs: lufs, SR: SR };
  };
});
