// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The sound of a body that moves. Nothing sounds by itself: every sound is set off by something the motion does, a foot that
   lands or lifts, a breath that goes with the stride, a blow. What it sounds like comes from where it happens:

     nature   what the body is made of: person, beast, insect, soft, servo (a light machine), hydraulic (a heavy one)
     floor    what it treads on: concrete, wood, gravel, dirt, grass, snow, sand, metal, water, mud
     space    where that is: dry, room, hall, street, forest, cave, open
     mass     kg; size, pitch and weight of the sounds follow from it
     shoe     of a person: bare, soft (a rubber sole), hard (leather and a heel), boot, armour
     kit      what a person carries, as the core names it: a rifle's sling clicks, a case on wheels rolls

   No two feet sound alike. Every leg has a voice of its own: a little higher or lower, stronger or weaker, its heel and toe,
   or its claws, a little closer together or further apart; and of each voice there are several takes, never the same one twice
   in a row.

   The step comes first. Every sound is measured when it is made, and the others are set so many decibels below the step, so
   that none of them can cover it. Steps on a floor come from Ballistic Foley Lab (vendor/ballistic, B); shell, hide, wet skin,
   breath, cloth, servos and hydraulics are made here.

   ClioFoley(B).make(where) -> foley
     where               { nature, floor, space, mass, legs, seed, shoe, kit, body, breath, air, room: how much of each, 0 to 1 (0.5 as meant),
                          slow: true in slow motion, where all sounds lower and longer }
     foley.hear(mark)    -> [{ t, key, i, gain, send, cut, x, rate, part }]  what sounds because of a mark
                         mark { t: s, type: 'land', 'lift', an event of the core, or of what goes on wheels: 'roll' ten times a second (speed, turn: how fast
                         its wheels turn in m/s, pull, load, slip, on, size, motor: 'electric', 'engine' or 'hover') and 'wheel' (kind: land, stop, bump, scrape, over; hard: m/s), or 'arm' (kind: an event of js/tentacles.js; what, hard, size: an arm's length), leg, who, down: m/s, drop: m, stands, speed, x: -1 to 1, far: m, lead, floor }
     foley.sound(key, i) -> { ch: Float32Array, hit: s, how }      made when first asked for
     foley.first()       -> [[key, i]]                             the sounds it will need first, for making them ahead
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
    servo:     { name: 'Light machine', foot: 'metal', dull: 5200, heavy: 5, touch: [['floor', 0], ['click', -14]], swing: ['servo', -22], settle: ['hull', -23] },
    hydraulic: { name: 'Heavy machine', foot: 'metal', dull: 3400, heavy: 16, touch: [['floor', 0], ['clank', -11]], swing: ['ram', -21], lift: ['release', -24], settle: ['hull', -17] }
  };
  /* What a person has on his feet: Ballistic's foot, what else is heard when it lands (on hard ground only: 'hard'), when it
     lifts and while it swings. 'heel' is the size of the heel against a leather shoe's: lower the larger. */
  var SHOES = {
    bare:   { name: 'Bare feet', foot: 'bare', hard: [['slap', -1]], swing: ['cloth', -33] },
    soft:   { name: 'Soft soles', foot: 'shoe', hard: [['sole', -1]], lift: ['scuff', -25], swing: ['cloth', -32] },
    hard:   { name: 'Hard heels', foot: 'shoe', hard: [['heel', -1]], heel: 1, swing: ['cloth', -33] },
    boot:   { name: 'Boots', foot: 'boot', hard: [['heel', -2]], heel: 1.35, swing: ['leather', -29] },
    armour: { name: 'Armour', foot: 'boot', hard: [['heel', -3]], heel: 1.6, touch: [['plate', -11]], swing: ['plates', -23] }
  };
  // the parts of a body that meet the ground when it goes down: [sound, dB for a tenth of the weight at 3 m/s]
  var PARTS = { hip: ['flop', 3], back: ['flop', 2], shoulder: ['flop', 1], head: ['bone', 0], elbow: ['bone', -5], knee: ['bone', -1], hand: ['slap', -4], foot: ['floor', -5], gun: ['clatter', -3] };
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

    var hardFloor = /^(concrete|wood|metal)$/;

    /* The sounds. Each: (r: random numbers, w: the place, T: seconds it lasts, for those that go with a movement) -> samples;
       .hit is where the moment falls in it. sz: the body's size against one of 40 kg, small bodies higher. */
    var MAKE = {
      floor: function (r, w, T, i, how) {
        var f = w.floor === 'wood' && i % 7 ? 'plank' : w.floor, p = { kind: 'footsteps', ftFoot: w.foot || (w.nature === 'person' ? SHOES[w.shoe] : NATURES[w.nature]).foot, ftSurface: f, ftMass: Math.max(0.5, w.mass * (w.legs > 2 ? 2 / w.legs : 1) / Math.pow(w.pitch, 3)), ftSteps: 1, ftGait: w.fast ? 'run' : 'walk', ftGear: 0, ftDist: 1, env: 'none', ground: 0 }, x = B.renderRaw(B.merge(B.DEFAULTS, p), w.seed * 1000 + i), e = x.events.filter(function (q) { return q.k === 'impact'; })[0], o = new Float32Array(x.L.length), k;
        for (k = 0; k < o.length; k++) o[k] = 0.5 * (x.L[k] + x.R[k]) * x.peakPa; if (NATURES[w.nature].dull) o = filter(filter(o, 'low', NATURES[w.nature].dull), 'low', 1.3 * NATURES[w.nature].dull); o = level2(o); o.hit = e ? e.t : 0; how.engine = 'ballistic'; how.params = p; how.seed = w.seed * 1000 + i; return o;
      },
      // a gun as the one who holds it hears it: what leaves the muzzle, and no bullet passing by
      shot: function (r, w, T, i, how) {
        var G = GUNS[w.what] || GUNS.rifle, p = { D: 0, miss: 1.4, v0: G[0], cal: G[1], mass: G[2], lenRatio: G[3], target: 'none', env: 'none', ground: 0.3, trimWake: -24 }, x = B.renderRaw(B.merge(B.DEFAULTS, p), w.seed * 1000 + i), e = x.events.filter(function (q) { return q.k !== 'end'; })[0], a = Math.max(0, Math.round(((e ? e.t : 0) - 0.004) * SR)), n = Math.min(x.L.length - a, Math.round(G[4] * SR)), o = new Float32Array(n), k;
        for (k = 0; k < n; k++) o[k] = 0.5 * (x.L[a + k] + x.R[a + k]) * x.peakPa * Math.min(1, (n - k) / (0.5 * n)); o = level2(o); o.hit = e ? Math.min(e.t, 0.004) : 0; how.engine = 'ballistic'; how.params = p; how.seed = w.seed * 1000 + i; return o;
      },
      // the heel's edge on a hard floor, and the ball of the foot after it
      heel: function (r, w) { var o = new Float32Array(0.3 * SR), f = w.floor === 'wood' ? ['wood', 2.1] : w.floor === 'metal' ? ['steel', 1.1] : ['concrete', 0.8], t = w.floor === 'metal' ? 0.05 : 1, q = { maxModes: 5, noGrains: true, t60Scale: t }, h = w.heel || 1, sc = f[1] * (0.92 + 0.16 * r()) / h * w.pitch, roll = (w.fast ? 0.035 : 0.078) * w.roll; into(o, filter(hit(f[0], sc, r, q), 'low', 2900 / h), 0, 1); into(o, filter(hit(f[0], 0.85 * sc, r, q), 'low', 1700 / h), roll + 0.02 * r(), 0.30 + 0.22 * r()); o.hit = 0; return o; },
      // a bare sole on a hard floor: flat and soft, the air pressed out from under it, and then the toes
      slap: function (r, w) { var o = new Float32Array(0.25 * SR); function pat(at, g, f) { var n = Math.round(0.03 * SR), i, x = shaped(filter(filter(noise(n, r), 'low', f), 'low', 1.6 * f), function (u, t) { return Math.min(1, t / 0.0012) * Math.exp(-t / 0.0055); }); into(o, x, at, g); for (i = 0, x = new Float32Array(n * 2); i < x.length; i++) x[i] = Math.sin(TAU * (118 + 40 * Math.exp(-i / SR / 0.008)) * w.pitch * i / SR) * Math.exp(-i / SR / 0.014) * Math.min(1, i / 50); into(o, x, at, 0.38 * g); } pat(0, 1, 2700 * w.pitch * (0.9 + 0.2 * r())); pat((w.fast ? 0.03 : 0.075) * w.roll + 0.02 * r(), 0.3 + 0.2 * r(), 3000 * w.pitch); o.hit = 0; return o; },
      // rubber: the shock is taken up, what is left is a dull push; and the edge that sticks a little when the foot leaves
      sole: function (r, w) { var o = new Float32Array(0.25 * SR), f = 150 * w.pitch * (0.92 + 0.16 * r()), n = Math.round(0.07 * SR), i, x = new Float32Array(n); for (i = 0; i < n; i++) x[i] = Math.sin(TAU * f * i / SR) * Math.exp(-i / SR / 0.013) * Math.min(1, i / 130); into(o, x, 0, 1); into(o, shaped(filter(filter(noise(n, r), 'low', 620), 'high', 120), function (u, t) { return Math.min(1, t / 0.004) * Math.exp(-t / 0.011); }), 0, 1.5); into(o, shaped(filter(filter(noise(n, r), 'low', 900), 'high', 200), function (u, t) { return Math.min(1, t / 0.006) * Math.exp(-t / 0.012); }), (w.fast ? 0.035 : 0.085) * w.roll + 0.02 * r(), 0.5 + 0.2 * r()); o.hit = 0; return o; },
      scuff: function (r) { var n = Math.round((0.03 + 0.03 * r()) * SR), o = shaped(filter(filter(noise(n, r), 'band', 1500 + 600 * r(), 0.9), 'low', 3800), function (u) { return Math.pow(Math.sin(PI * Math.pow(u, 0.5)), 2); }); o.hit = 0; return o; },
      // plates of armour: two that touch when the foot comes down, and small ones that shift while the limb swings
      plate: function (r, w) { var o = new Float32Array(0.16 * SR), t = 0, k; for (k = 0; k < 3; k++) { into(o, hit('steel', (1.5 + 0.9 * r()) * w.pitch, r, { maxModes: 5, t60Scale: 0.028, noGrains: true }), t, k ? 0.25 + 0.4 * r() : 1); t += 0.012 + 0.03 * r(); } o = filter(filter(o, 'low', 4200), 'high', 260); o.hit = 0; return o; },
      plates: function (r, w, T) { var o = new Float32Array((T + 0.1) * SR), n = 3 + Math.floor(3 * r()), k; for (k = 0; k < n; k++) { var u = r() < 0.55 ? 0.05 + 0.22 * r() : 0.68 + 0.27 * r(); into(o, hit('steel', (2.0 + 1.6 * r()) * w.pitch, r, { maxModes: 4, t60Scale: 0.02, noGrains: true }), T * u, 0.2 + 0.8 * r() * r()); } o = filter(filter(o, 'low', 4600), 'high', 350); into(o, shaped(filter(filter(noise(Math.round(T * SR), r), 'high', 400), 'low', 2200), bell), 0, 0.12 * peak(o)); o.hit = 0; return o; },
      // a boot's leather gives and holds, gives and holds
      leather: function (r, w, T) { var n = Math.round(T * SR), x = new Float32Array(n), t = 0.08 * T, o = new Float32Array(n), e = (0.35 + 0.2 * r()) * T; while (t < e) { x[Math.round(t * SR)] = 0.4 + 0.6 * r(); t += (0.009 + 0.006 * r()) * (1 + 1.2 * t / T); } into(o, filter(x, 'band', 640 * w.pitch, 5), 0, 1); into(o, filter(x, 'band', 1480 * w.pitch, 6), 0, 0.6); var c = MAKE.cloth(r, w, T); into(o, c, 0, 0.5 * peak(o) / (peak(c) || 1)); o.hit = 0; return o; },
      // a limb through the air: heard only when it is fast
      air: function (r, w, T) { var n = Math.round(T * SR), o = shaped(filter(filter(filter(noise(n, r), 'band', 430 * w.pitch, 0.7), 'low', 1700), 'high', 120), function (u) { return Math.pow(bell(u), 1.6); }); o.hit = 0; return o; },
      // a wing on its way down: the air it pushes away, low and broad, strongest where the wing is fastest; the skin on it shivers
      // feathers: a brighter rush than skin, uneven, for many edges cut the air; and the dry slide of one over another as a wing opens or closes
      quills: function (r, w, T) { var n = Math.round(1.1 * T * SR), a = filter(filter(noise(n, r), 'band', 2100, 0.5), 'low', 5200), b = filter(noise(n, r), 'low', 34), o = new Float32Array(n), m = 0, i; for (i = 0; i < n; i++) m = Math.max(m, Math.abs(b[i])); for (i = 0; i < n; i++) o[i] = a[i] * Math.pow(Math.sin(PI * Math.pow(i / n, 0.9)), 1.4) * (0.55 + 0.75 * Math.abs(b[i]) / (m || 1)); o.hit = 0; return o; },
      riffle: function (r, w, T) { var o = new Float32Array(Math.round((T + 0.1) * SR)), k, N = Math.round(26 * T / 0.4); for (k = 0; k < N; k++) { var n = Math.round((0.012 + 0.02 * r()) * SR), x = filter(filter(noise(n, r), 'high', 900), 'low', 3800 + 2000 * r()); into(o, shaped(x, function (u) { return Math.pow(1 - u, 1.5) * Math.min(1, u * 12); }), T * Math.pow(k / N, 0.8) + 0.01 * r(), 0.4 + 0.6 * r()); } o.hit = 0; return o; },
      wing: function (r, w, T) { var n = Math.round(1.25 * T * SR), a = filter(filter(noise(n, r), 'low', 300 * w.low), 'high', 45), b = filter(filter(noise(n, r), 'band', 720 * w.low, 0.6), 'low', 1800), o = new Float32Array(n), f = (13 + 5 * r()) * w.low, p = r() * TAU, i; for (i = 0; i < n; i++) { var u = i / n, v = Math.pow(Math.sin(PI * Math.pow(u, 1.15)), 1.7), t = i / SR; o[i] = v * (a[i] * 1.5 + b[i] * 0.42 * v * (0.72 + 0.28 * Math.sin(TAU * f * (1 - 0.3 * u) * t + p))); } o.hit = 0; return o; },
      // and at the bottom, where it turns: the skin goes slack and is pulled tight again
      skin: function (r, w) { var o = new Float32Array(0.22 * SR), k, t = 0; for (k = 0; k < 3; k++) { var n = Math.round(0.045 * SR); into(o, shaped(filter(filter(noise(n, r), 'band', (380 + 260 * r()) * w.low, 1.1), 'low', 1500), function (u, s) { return Math.min(1, s / 0.002) * Math.exp(-s / 0.009); }), t, k ? 0.5 * r() : 1); t += 0.016 + 0.03 * r(); } o.hit = 0; return o; },
      // what hangs on a sling, and small wheels
      sling: function (r) { var o = new Float32Array(0.14 * SR), t = 0, k, n = 1 + Math.floor(2.4 * r()); for (k = 0; k < n; k++) { into(o, hit('steel', 3.1 + 1.4 * r(), r, { maxModes: 3, t60Scale: 0.022, noGrains: true }), t, 0.4 + 0.6 * r()); t += 0.02 + 0.05 * r(); } o = filter(o, 'low', 5200); o.hit = 0; return o; },
      wheels: function (r, w, T) { var n = Math.round(T * SR), a = filter(filter(noise(n, r), 'low', 520), 'high', 90), b = filter(noise(n, r), 'low', 14), m = 0, i; for (i = 0; i < n; i++) m = Math.max(m, Math.abs(b[i])); for (i = 0; i < n; i++) a[i] *= 0.65 + 0.35 * b[i] / m; into(a, filter(hit('wood', 2.6, r, { maxModes: 3, noGrains: true }), 'low', 1500), (0.3 + 0.4 * r()) * T, 0.5 * peak(a) / 0.6); shaped(a, function (u) { return Math.min(1, u / 0.2, (1 - u) / 0.2); }); a.hit = 0; return a; },
      // what rolls is a run of short pieces, each begun when the one before is a third through, so that they can follow its speed: the tyre on its floor, the motor (T: which of three, an octave apart), and a tyre that slides
      tread: function (r, w) {
        var n = Math.round(0.36 * SR), loose = /gravel|dirt/.test(w.floor), deep = /snow|grass|sand|mud/.test(w.floor), o = filter(filter(noise(n, r), 'low', deep ? 380 : 620), 'high', 70), m = 0, i, k, b = filter(noise(n, r), 'low', 26); for (i = 0; i < n; i++) m = Math.max(m, Math.abs(b[i])); for (i = 0; i < n; i++) o[i] *= 0.7 + 0.3 * b[i] / (m || 1);
        into(o, filter(filter(noise(n, r), 'band', deep ? 900 : 1300, 0.6), 'low', 3600), 0, w.floor === 'metal' ? 0.30 : 0.16); if (loose) for (k = 0; k < 26; k++) { var g = Math.round((0.002 + 0.005 * r()) * SR); into(o, shaped(filter(noise(g, r), 'band', 1500 + 2600 * r(), 0.9), function (u) { return (1 - u) * (1 - u); }), 0.34 * r(), 0.5 + 1.1 * r() * r()); }
        shaped(o, bell); o.hit = 0; return o;
      },
      motor: function (r, w, T) { var n = Math.round(0.36 * SR), o = new Float32Array(n), f = 110 * Math.pow(2, T) * (0.995 + 0.01 * r()), p = r() * TAU, i; for (i = 0; i < n; i++) { var t = i / SR, v = TAU * f * t; o[i] = 0.55 * Math.sin(v + p) + 0.30 * Math.sin(2 * v + 2.3 * p) + 0.20 * Math.sin(3.01 * v + 4.1 * p) + 0.10 * Math.sin(6.03 * v + 5 * p); } into(o, filter(noise(n, r), 'band', 5 * f, 1.2), 0, 0.10); o = shaped(filter(o, 'low', 2600), bell); o.hit = 0; return o; },
      // an engine with two cylinders: a push for each time one of them fires, uneven as they stand in a V, through a pipe; T: an octave, the lowest fires 30 times a second
      engine: function (r, w, T) {
        var n = Math.round(0.36 * SR), o = new Float32Array(n), f = 30 * Math.pow(2, T) * (0.995 + 0.01 * r()), t = -r() / f, k = 0, i, m; while (t < 0.36) { m = Math.round(Math.min(0.05, 1.4 / f) * SR); var b = new Float32Array(m), hard = (k % 2 ? 0.82 : 1) * (0.88 + 0.24 * r()), p = 0.9 + 0.2 * r(); for (i = 0; i < m; i++) { var s = i / SR; b[i] = hard * Math.exp(-s / 0.009) * Math.min(1, i / 30) * (Math.sin(TAU * 92 * p * s) + 0.55 * Math.sin(TAU * 187 * p * s + 1) + 0.30 * Math.sin(TAU * 410 * p * s + 2) + 0.35 * (2 * r() - 1) * Math.exp(-s / 0.003)); } into(o, b, t, 1); t += (k % 2 ? 0.44 : 0.56) * 2 / f; k++; }
        into(o, filter(filter(noise(n, r), 'band', 1500, 0.7), 'low', 3200), 0, 0.04); o = shaped(filter(filter(o, 'high', 55), 'low', 2600), bell); o.hit = 0; return o;
      },
      // two rotors in their rings: the blades' beat, and a great deal of air. T: an octave
      rotor: function (r, w, T) { var n = Math.round(0.36 * SR), o = filter(filter(noise(n, r), 'low', 900), 'high', 110), hi = filter(filter(noise(n, r), 'band', 2100, 0.6), 'low', 4200), f = 68 * Math.pow(2, T) * (0.99 + 0.02 * r()), p = r() * TAU, i; for (i = 0; i < n; i++) { var t = i / SR, beat = 0.5 + 0.5 * Math.sin(TAU * f * t + p); o[i] = o[i] * (0.55 + 0.75 * beat * beat) + 0.35 * hi[i] * (0.7 + 0.3 * beat) + 0.10 * Math.sin(2 * TAU * f * t + p) + 0.07 * Math.sin(3.02 * TAU * f * t + 2 * p); } shaped(o, bell); o.hit = 0; return o; },
      squeal: function (r, w) { var n = Math.round(0.36 * SR), f = (820 + 160 * r()) * clamp(w.low, 0.7, 1.2), o = filter(filter(noise(n, r), 'band', f, 9), 'band', f * 1.03, 5), i, q = peak(o) || 1; for (i = 0; i < n; i++) o[i] /= q; into(o, filter(filter(noise(n, r), 'band', 2.1 * f, 6), 'low', 5000), 0, 0.5); into(o, filter(filter(noise(n, r), 'low', 2400), 'high', 200), 0, 0.10); shaped(o, bell); o.hit = 0; return o; },
      // a machine's body comes down on its joints: a short low give, and what is bolted to it answers
      hull: function (r, w) { var o = new Float32Array(0.4 * SR), n = Math.round(0.22 * SR), i, x = new Float32Array(n), f = 74 * w.low; for (i = 0; i < n; i++) x[i] = Math.sin(TAU * f * (1 + 0.25 * Math.exp(-i / SR / 0.04)) * i / SR) * Math.exp(-i / SR / 0.06) * Math.min(1, i / 600); into(o, x, 0, 0.7); into(o, filter(hit('steel', 0.42 * w.high * (0.9 + 0.2 * r()), r, { maxModes: 5, t60Scale: 0.05, noGrains: true }), 'low', 900), 0.01 + 0.02 * r(), 0.7); o.hit = 0; return o; },
      // a body on the ground: weight without an edge; bone and joint: harder and shorter; and a thing that is let go of
      flop: function (r, w) { var o = new Float32Array(0.35 * SR), n = Math.round(0.2 * SR), i, x = new Float32Array(n); for (i = 0; i < n; i++) x[i] = Math.sin(TAU * (52 * i / SR + 1.4 * (1 - Math.exp(-i / SR / 0.02)))) * Math.exp(-i / SR / 0.05) * Math.min(1, i / 150); into(o, x, 0, 1); into(o, shaped(filter(filter(noise(n, r), 'low', 520), 'high', 90), function (u, t) { return Math.min(1, t / 0.004) * Math.exp(-t / 0.028); }), 0, 2.6); into(o, MAKE.cloth(r, w, 0.16), 0.01, 0.5); if (w.shoe === 'armour' && w.nature === 'person') into(o, MAKE.plate(r, w), 0.004, 0.5); if (w.nature === 'servo' || w.nature === 'hydraulic') into(o, MAKE.clank(r, w), 0, 0.8); o.hit = 0; return o; },
      bone: function (r, w) { var o = new Float32Array(0.2 * SR), n = Math.round(0.05 * SR), i, x = new Float32Array(n), f = 165 * (0.9 + 0.2 * r()); for (i = 0; i < n; i++) x[i] = Math.sin(TAU * f * i / SR) * Math.exp(-i / SR / 0.009) * Math.min(1, i / 40); into(o, x, 0, 1); into(o, shaped(filter(noise(n, r), 'low', 1500), function (u, t) { return Math.exp(-t / 0.005); }), 0, 0.8); if (w.shoe === 'armour' && w.nature === 'person') into(o, MAKE.plate(r, w), 0, 1.1); o.hit = 0; return o; },
      clatter: function (r, w) { var o = new Float32Array(0.5 * SR), t = 0, k; for (k = 0; k < 4; k++) { into(o, hit('steel', (1.0 + 0.5 * r()), r, { maxModes: 7, t60Scale: 0.09, noGrains: true }), t, k ? (0.5 + 0.3 * r()) * Math.pow(0.6, k) : 1); t += (0.05 + 0.05 * r()) * Math.pow(0.75, k); } o = filter(o, 'low', hardFloor.test(w.floor) ? 5200 : 2000); o.hit = 0; return o; },
      // claw tips on the ground, two or three just after one another, each a hollow tube
      taps: function (r, w) { var o = new Float32Array(0.16 * SR), n = 2 + (r() < 0.6), t = 0, k; for (k = 0; k < n; k++) { into(o, hit(CHITIN, w.high * (0.85 + 0.3 * r()), r), t, k ? 0.35 + 0.35 * r() : 1); t += (0.004 + 0.011 * r()) * w.roll; } o.hit = 0; return o; },
      claws: function (r, w) { var o = new Float32Array(0.14 * SR), t = 0, k; for (k = 0; k < 3; k++) { into(o, hit(HORN, w.high * (0.8 + 0.4 * r()), r, { maxModes: 4 }), t, 0.5 + 0.5 * r()); t += (0.006 + 0.012 * r()) * w.roll; } o.hit = 0; return o; },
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
      // a blade against something: a shield (a board that booms, and its rim), another blade (it rings), a post
      board: function (r, w) { var o = new Float32Array(0.45 * SR), n = Math.round(0.02 * SR), i; into(o, hit('wood', 0.72 * (0.9 + 0.2 * r()), r, { maxModes: 6, noGrains: true }), 0, 1); into(o, hit('steel', 1.5 * (0.9 + 0.2 * r()), r, { maxModes: 5, t60Scale: 0.06, noGrains: true }), 0, 0.35); for (i = 0; i < 0.12 * SR; i++) o[i] += 0.5 * Math.sin(TAU * (92 + 40 * Math.exp(-i / SR / 0.02)) * i / SR) * Math.exp(-i / SR / 0.035) * Math.min(1, i / 40); into(o, shaped(filter(noise(n, r), 'low', 3800), function (u) { return (1 - u) * (1 - u); }), 0, 0.5); o.hit = 0; return o; },
      clang: function (r) { var o = new Float32Array(1.1 * SR), p = 1.9 * (0.88 + 0.24 * r()); into(o, hit('steel', p, r, { maxModes: 9, t60Scale: 0.30, noGrains: true }), 0, 1); into(o, hit('steel', p * (1.21 + 0.1 * r()), r, { maxModes: 7, t60Scale: 0.22, noGrains: true }), 0.0015, 0.7); into(o, shaped(filter(noise(Math.round(0.006 * SR), r), 'high', 2500), function (u) { return 1 - u; }), 0, 0.4); o.hit = 0; return o; },
      stake: function (r) { var o = new Float32Array(0.3 * SR); into(o, hit('wood', 1.25 * (0.9 + 0.2 * r()), r, { maxModes: 5, noGrains: true }), 0, 1); into(o, shaped(filter(noise(Math.round(0.03 * SR), r), 'band', 900, 0.8), function (u) { return (1 - u) * (1 - u); }), 0, 0.8); o.hit = 0; return o; },
      // a blade out of its scabbard, or back into it: steel along the lip, higher the less of it is left inside; and what rings on when its point is free
      // tools: a hammer on a nail in wood, an axe into it, a pick and a shovel into the ground, and what falls off the shovel
      nail: function (r) { var o = new Float32Array(0.35 * SR), p = 2.5 * (0.93 + 0.14 * r()); into(o, hit('steel', p, r, { maxModes: 5, t60Scale: 0.055, noGrains: true }), 0, 0.62); into(o, hit('wood', 0.95 * (0.92 + 0.16 * r()), r, { maxModes: 5, noGrains: true }), 0.0006, 0.8); into(o, shaped(filter(noise(Math.round(0.02 * SR), r), 'low', 900), function (u) { return Math.pow(1 - u, 2); }), 0, 0.35); o.hit = 0; return o; },
      chop: function (r) { var o = new Float32Array(0.5 * SR), k, t = 0.004; into(o, hit('wood', 0.62 * (0.9 + 0.2 * r()), r, { maxModes: 7, noGrains: true }), 0, 1); into(o, hit('steel', 1.15, r, { maxModes: 4, t60Scale: 0.03, noGrains: true }), 0, 0.16); into(o, shaped(filter(noise(Math.round(0.05 * SR), r), 'low', 420), function (u) { return Math.pow(1 - u, 2); }), 0, 0.8); for (k = 0; k < 5; k++) { into(o, hit('wood', 2.0 + 2.2 * r(), r, { maxModes: 3, noGrains: true }), t, 0.20 * r() + 0.05); t += 0.004 + 0.016 * r(); } o.hit = 0; return o; },
      pick: function (r) { var o = new Float32Array(0.45 * SR), n = Math.round(0.05 * SR), i, x = new Float32Array(n), k, t = 0.012; for (i = 0; i < n; i++) x[i] = Math.sin(TAU * (70 + 40 * Math.exp(-i / SR / 0.012)) * i / SR) * Math.pow(1 - i / n, 2); into(o, x, 0, 0.8); into(o, hit('steel', 1.6 * (0.9 + 0.2 * r()), r, { maxModes: 6, t60Scale: 0.07, noGrains: true }), 0, 0.28); into(o, shaped(filter(filter(noise(Math.round(0.07 * SR), r), 'low', 2600), 'high', 250), function (u) { return Math.pow(1 - u, 2); }), 0, 0.55); for (k = 0; k < 9; k++) { into(o, shaped(filter(noise(Math.round(0.008 * SR), r), 'band', 900 + 1800 * r(), 1.2), function (u) { return Math.pow(1 - u, 2); }), t, 0.30 * r()); t += 0.008 + 0.03 * r(); } o.hit = 0; return o; },
      dig: function (r) { var T = 0.34, n = Math.round(T * SR), a = filter(filter(noise(n, r), 'band', 1300, 0.7), 'low', 4200), b = filter(noise(n, r), 'low', 38), o = new Float32Array(n), m = 0, k, i; for (i = 0; i < n; i++) m = Math.max(m, Math.abs(b[i])); for (i = 0; i < n; i++) { var u = i / n; o[i] = a[i] * (0.4 + 0.6 * Math.abs(b[i]) / m) * Math.min(1, u * 9) * Math.pow(1 - u, 1.1); } for (k = 0; k < 22; k++) into(o, shaped(filter(noise(Math.round(0.006 * SR), r), 'band', 1100 + 2600 * r(), 1.5), function (u) { return Math.pow(1 - u, 2); }), 0.25 * r(), 0.55 * r()); into(o, hit('steel', 1.1, r, { maxModes: 4, t60Scale: 0.03, noGrains: true }), 0.012, 0.10); o.hit = 0; return o; },
      earth: function (r) { var o = new Float32Array(0.5 * SR), k, t = 0; for (k = 0; k < 14; k++) { var n = Math.round((0.012 + 0.03 * r()) * SR); into(o, shaped(filter(filter(noise(n, r), 'low', 380 + 900 * r()), 'high', 60), function (u) { return Math.pow(1 - u, 2) * Math.min(1, u * 14); }), t, (k < 3 ? 1 : 0.55) * (0.4 + 0.6 * r())); t += (k < 3 ? 0.012 : 0.026) * (0.4 + 1.2 * r()); } o.hit = 0; return o; },
      slide: function (r, w, T) { var n = Math.round(T * SR), a = filter(filter(noise(n, r), 'band', 2600, 1.1), 'high', 900), b = filter(noise(n, r), 'band', 5200, 2.2), c = filter(noise(n, r), 'band', 420, 1.0), o = new Float32Array(n), i, u, e, g = 0, k = 0; for (i = 0; i < n; i++) { u = i / n; if (i % 90 === 0) k = 0.75 + 0.5 * r(); g += (k - g) * 0.02; e = Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.06) * (0.35 + 0.65 * u); o[i] = e * g * ((1 - 0.5 * u) * a[i] + (0.25 + 0.9 * u) * b[i] + 0.35 * (1 - u) * c[i]); } o = shaped(o, function () { return 1; }); o.hit = 0; return o; },
      ring: function (r) { var o = new Float32Array(1.2 * SR); into(o, hit('steel', 2.7 * (0.92 + 0.16 * r()), r, { maxModes: 6, t60Scale: 0.34, noGrains: true }), 0, 1); o = filter(o, 'high', 1500); o.hit = 0; return o; },
      // a blade through the air: loudest a little before it lands, when it is fastest
      swish: function (r) { var n = Math.round(0.34 * SR), a = filter(filter(noise(n, r), 'band', 1500, 0.9), 'high', 500), b = filter(noise(n, r), 'band', 3400, 1.2), o = new Float32Array(n), i, e; for (i = 0; i < n; i++) { e = Math.sin(Math.PI * Math.pow(i / n, 0.9)); o[i] = e * e * e * (a[i] + 0.5 * e * b[i]); } o = shaped(o, function () { return 1; }); o.hit = 0.24; return o; },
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
    var DEEDS = { impact: ['blow', 5], hit: ['blow', 5], strike: ['swish', -5], fall: ['flop', 6], drop: ['blow', 3], punch: ['whoosh', -9], throw: ['whoosh', -10], knock: ['blow', 5], jump: ['swing', -12], grab: ['pat', -12], take: ['pat', -12], grip: ['pat', -14], fetched: ['clatter', -13], slip: ['whoosh', -13], place: ['knock', -8], putdown: ['knock', -8], splash: ['splash', 2] };
    // guns: m/s, mm, kg, how many times as long as it is thick, seconds that are heard; and how loud against a step (far less than in life, or no step could be heard)
    var GUNS = { rifle: [900, 5.7, 0.004, 4, 0.5], pistol: [300, 11.4, 0.0149, 1.5, 0.4], shotgun: [400, 18.5, 0.032, 1.2, 0.7], chaingun: [840, 7.8, 0.0095, 4, 0.35], launcher: [120, 60, 1.6, 4, 0.9] };
    var SHOTS = { rifle: ['rifle', 8], pistols: ['pistol', 7], pistol: ['pistol', 7], shotgun: ['shotgun', 11], chaingun: ['chaingun', 6], chainguns: ['chaingun', 6], rpg: ['launcher', 12] };
    var MANY = 6, TIMES = [0.1, 0.14, 0.2, 0.28, 0.4, 0.56, 0.8, 1.1, 1.6, 2.2, 3.1];

    function make(o) {
      var w = { nature: NATURES[o.nature] ? o.nature : 'person', floor: o.floor in FLOORS ? o.floor : 'concrete', space: o.space in SPACES ? o.space : 'room', mass: o.mass || 72, legs: o.legs || 2, seed: (o.seed || 1) >>> 0, foot: o.foot, shoe: o.shoe in SHOES ? o.shoe : 'hard', kit: o.kit || 'hands', slow: !!o.slow, air: o.air == null ? 0.5 : o.air, body: o.body == null ? 0.5 : o.body, breath: o.breath == null ? 0.5 : o.breath, room: o.room == null ? 0.5 : o.room };
      var N = NATURES[w.nature], man = w.nature === 'person' ? SHOES[w.shoe] : null, swing = man ? man.swing : N.swing, lift = man ? man.lift : N.lift, foot = w.foot || (man || N).foot, pool = {}, level = {}, rnd = B.rng(w.seed * 7 + 3), last = {}, mem = {}, F = { where: w };
      w.high = clamp(Math.pow(40 / w.mass, 0.2), 0.5, 1.8); w.low = clamp(Math.pow(40 / w.mass, 0.12), 0.6, 1.5);
      w.pitch = 1; w.roll = 1; w.heel = man && man.heel || 1;
      // a voice for each leg, up to six of them: higher or lower, stronger or weaker, quicker or slower from heel to toe
      var VOICES = Math.min(w.legs, 6), takes = w.legs > 2 ? 4 : MANY, vr = B.rng(w.seed * 131 + 7), voice = [], vi; for (vi = 0; vi < VOICES; vi++) { var wide = w.legs > 2 ? 1 : 0.5; voice.push({ pitch: 1 + wide * 0.11 * ((vi * 2 % VOICES) / Math.max(VOICES - 1, 1) * 2 - 1) + wide * 0.03 * (vr() - 0.5), dB: wide * 2.6 * (vr() - 0.5), roll: 0.72 + 0.56 * vr(), late: 0.005 * vr() }); }
      function many(key) { return key.indexOf('~') > 0 ? takes : MANY; }
      function want(a) { return a <= 0 ? 0 : db((a - 0.5) * 24); }      // 0: off, 0.5: as meant, 1: 12 dB more
      function place(key) { var u = key.split('~'), p = u[0].split('/'), q = {}, k; for (k in w) q[k] = w[k]; if (u[1]) { var V = voice[+u[1]]; q.pitch = V.pitch; q.roll = V.roll; q.high = w.high * V.pitch; q.low = w.low * V.pitch; } if (p[1] && p[1] in FLOORS) q.floor = p[1]; q.what = p[1]; if (p[2] === 'fast') q.fast = true; return q; }
      // a sound of the pool, as strong as every other of its key on average: 1 is the strength of a step
      F.sound = function (key, i) {
        i = i % many(key); var s = pool[key] || (pool[key] = []); if (s[i]) return s[i]; var p = key.split('~')[0].split('/'), how = { sound: p[0] }, T = +p[1] || 0, n = 0; for (var c = 0; c < key.length; c++) n = (n * 31 + key.charCodeAt(c)) % 65521;
        var b = MAKE[p[0]](B.rng(w.seed * 1000 + 17 * n + i), place(key), T, i, how); s[i] = { ch: b, hit: b.hit || 0, how: how }; return s[i];
      };
      F.level = function (key) { if (level[key] == null) { var a = 0, i; for (i = 0; i < 3; i++) a += Math.pow(strength(F.sound(key, 2 * i).ch), 2) / 3; level[key] = 1 / (Math.sqrt(a) || 1); } return level[key]; };
      function event(m, key, dB, part, more) { var i; do i = Math.floor(rnd() * many(key)); while (i === last[key]); last[key] = i; var e = { t: m.t, key: key, i: i, gain: db(dB + (rnd() - 0.5) * 2.4) * (more || 1), send: m.wet || 1, cut: m.cut || 0, x: m.x || 0, rate: (w.slow ? 0.55 : 1) * (1 + (rnd() - 0.5) * 0.05), part: part, leg: m.leg, who: m.who }; return e; }
      function near(T) { var b = TIMES[0], i; for (i = 0; i < TIMES.length; i++) if (Math.abs(Math.log(TIMES[i] / T)) < Math.abs(Math.log(b / T))) b = TIMES[i]; return b; }

      // the sounds of the first steps, for making them ahead of time
      F.first = function () {
        var out = [], keys = [], v, i; (man ? [['floor', 0]].concat(hardFloor.test(w.floor) ? man.hard : [], man.touch || []) : N.touch).forEach(function (q) { for (v = 0; v < VOICES; v++) keys.push(keyOf(q[0], w.floor, false, v)); });
        if (lift) keys.push(lift[0]); if (swing) [0.2, 0.28, 0.4].forEach(function (t) { keys.push(swing[0] + '/' + t); }); if (N.settle) keys.push(N.settle[0]); for (i = 0; i < MANY; i++) keys.forEach(function (k) { if (i < many(k)) out.push([k, i]); }); return out;
      };
      function keyOf(name, fl, fast, v) { return name + (/^(floor|squelch|heel|slap|sole)$/.test(name) ? '/' + fl + (fast ? '/fast' : '') : '') + '~' + v; }
      F.hear = function (m) {
        var out = [], id = (m.panel || 0) + ':' + (m.who || 0), k = id + ':' + m.leg, me = mem[id] || (mem[id] = { down: 0, y: null, stride: 0.9, breath: 0 }), lead = m.lead == null ? 1 : m.lead, far = m.far || 5, g = lead * clamp(5 / far, 0.35, 1.6), fl = m.floor in FLOORS ? m.floor : w.floor;
        if (g < 0.004) return out;
        // further off there is less of the sound itself and more of the place, and the air has taken the edge off it; what is on the far side of the body is a little covered by it
        me.far = me.far ? me.far + 0.12 * (far - me.far) : far; var behind = clamp((far - me.far) / (0.12 * me.far), -1, 1); g *= db(-1.2 * behind); m.wet = clamp(Math.pow(far / 5, 0.55), 0.7, 2); m.cut = Math.round(19000 * Math.exp(-Math.max(0, far - 3) / 13) * (1 - 0.28 * behind)); if (m.cut > 17000) m.cut = 0;
        var v = m.leg == null ? 0 : m.leg % VOICES, V = voice[v], pace = m.speed || 0;
        if (m.type === 'land') {
          // how hard: the speed the foot comes down with against its usual one, the height it came down by, how many share the weight, the pace
          me.down = me.down ? me.down + 0.15 * ((m.down || 0) - me.down) : m.down || 0; var y = m.at ? m.at[1] : 0, drop = me.y == null ? 0 : me.y - y; me.y = y;
          var hard = Math.pow(clamp((m.down || 1e-3) / (me.down || 1), 0.6, 1.5), 0.5) * (drop > 0.05 ? 1 + 1.6 * Math.min(drop, 0.5) : drop < -0.05 ? 0.8 : 1) * (man ? clamp(Math.pow((pace || 1.3) / 1.4, 0.5), 0.6, 1.7) : 1) * db(V.dB);
          // not every foot alike: fore, hind, then those between
          var n = w.legs > 2 ? w.legs : 0, acc = !n || foot === 'metal' ? 1 : m.nr === 1 ? 1 : m.nr === m.nrs ? 0.75 : 0.5; if (n && foot === 'metal') acc = m.leg % 2 ? 1 : 0.8;
          (man ? [['floor', -2]].concat(hardFloor.test(fl) ? man.hard : [], man.touch || []) : N.touch).forEach(function (q, e) { var ev = event(m, keyOf(q[0], fl, !!man && pace > 2.4, v), q[1] + (q[0] === 'floor' ? FLOORS[fl] : 0), 'steps', g * hard * acc); if (e) ev.t += V.late; out.push(ev); });
          var b = lead > 0.5 ? want(w.body) : 0;
          // the weight arrives a moment after the foot
          if (b && N.settle) { var h = event(m, N.settle[0], N.settle[1], 'body', g * b * acc * hard); h.t += 0.05 + 0.03 * rnd(); h.x *= 0.5; out.push(h); }
          if (b && me.any != null && m.t > me.any) {
            var half = clamp(m.t - me.any, 0.15, 1.2);
            // half a step on, the arm of the other side passes the body: the sleeve brushes it. A long gun is held; its sling clicks instead, not at every step
            if (man && /rifle|shotgun|launcher|flamer|chaingun/.test(w.kit)) { if (rnd() < 0.55) { var c = event(m, 'sling', -25, 'body', g * b * clamp(pace / 1.4, 0.4, 2)); c.t += 0.02 + 0.05 * rnd(); out.push(c); } }
            else if (man && !/trolley/.test(w.kit)) { var a = event(m, (swing ? swing[0] : 'cloth') + '/0.2', (swing ? swing[1] : -33) - 3, 'body', g * b * clamp(pace / 1.4, 0.3, 2)); a.t += 0.42 * half; a.x *= -1; out.push(a); }
            if (man && w.kit === 'trolley' && pace > 0.1) { var Tw = near(1.5 * half), r = event(m, 'wheels/' + Tw, -13, 'body', g * b * clamp(pace / 1.4, 0.3, 1.5)); r.rate = (w.slow ? 0.6 : 1) * clamp(Tw / (1.5 * half), 0.8, 1.25); out.push(r); }
          }
          me.any = m.t;
          // the breath goes with the stride: one to so many strides, as near as that comes to the breath of a body of this mass. A person's is heard once he runs
          var puff = N.breath || (man && pace > 2.2 ? -31 + 5 * Math.min(pace - 2.2, 2) : 0);
          if (puff && lead > 0.5 && want(w.breath) && (m.leg === (m.first || 0))) {
            if (me.t != null && m.t > me.t) me.stride = clamp(m.t - me.t, 0.15, 3); me.t = m.t; var per = (man ? 1.35 : 1.7) * Math.pow(w.mass / 75, 0.2), so = Math.max(1, Math.round(per / me.stride)); if (me.breath % so === 0) { var T = near(so * me.stride * 0.92), e = event(m, 'breath/' + T, puff, 'breath', g * want(w.breath)); e.rate = clamp(T / (so * me.stride * 0.92), 0.8, 1.25); e.x *= 0.5; out.push(e); } me.breath++;
          }
          if (me[k] != null) me['T' + k] = clamp(m.t - me[k], 0.06, 2);
        } else if (m.type === 'lift') {
          me[k] = m.t; var T2 = me['T' + k] || 0.3, b2 = lead > 0.5 ? want(w.body) : 0, Tn = near(T2);
          if (b2 && swing) { var s = event(m, swing[0] + '/' + Tn, swing[1], 'body', g * b2); s.rate = (w.slow ? 0.8 : 1) * clamp(Tn / T2, 0.75, 1.35) * (V.pitch > 1 ? 1 : 0.97) * (swing[0] === 'servo' ? 1 + 0.6 * (V.pitch - 1) : 1); out.push(s); }
          if (b2 && lift) out.push(event(m, lift[0], lift[1], 'body', g * b2));
          // the air: what a limb stirs up grows with the sixth power of its speed, so that a walk is silent and a run is not
          var wind = -47 + 60 * Math.log(Math.max(pace, 0.1) / 1.4) / Math.LN10; if (lead > 0.5 && want(w.air) && wind > -40) { var w2 = event(m, 'air/' + Tn, Math.min(wind, -16), 'air', g * want(w.air)); w2.rate = clamp(Tn / T2, 0.75, 1.35) * (w.slow ? 0.6 : 1); out.push(w2); }
        } else if (m.type === 'beat') {
          // a wingbeat is this body's step: the way down, the turn, and the breath that goes with it
          var Tb = m.last || 0.4, Tq = near(Tb), force = clamp(Math.pow((m.hard || 1) / (me.hard || m.hard || 1), 1.2), 0.5, 1.8); me.hard = me.hard ? me.hard + 0.1 * ((m.hard || 1) - me.hard) : m.hard || 1; var wb = event(m, 'wing/' + Tq, 0, 'steps', g * force); wb.rate = (w.slow ? 0.6 : 1) * clamp(Tq / Tb, 0.75, 1.35); wb.x *= 0.6; out.push(wb);
          var bb = lead > 0.5 ? want(w.body) : 0; if (m.cover === 'feathers') { var ql = event(m, 'quills/' + Tq, -7, 'steps', g * force); ql.rate = (w.slow ? 0.7 : 1) * clamp(Tq / Tb, 0.75, 1.35); ql.t += 0.05 * Tb; ql.x *= 0.8; out.push(ql); }
          if (bb && m.cover === 'feathers') { var rf = event(m, 'riffle/0.2', -17, 'body', g * bb * force); rf.t += 1.0 * Tb; out.push(rf); }
          else if (bb) { var sk = event(m, 'skin', -11, 'body', g * bb * force); sk.t += 1.04 * Tb; out.push(sk); }
          if (N.breath && lead > 0.5 && want(w.breath)) { var To = near(1.7 * Tb), be = event(m, 'breath/' + To, N.breath + 2, 'breath', g * want(w.breath)); be.rate = clamp(To / (1.7 * Tb), 0.8, 1.25); be.t += 0.25 * Tb; be.x *= 0.5; out.push(be); }
        } else if (m.type === 'roll') {
          // ten times a second, for what goes on wheels: louder and higher the faster; the motor by how fast it turns and how hard it pulls
          var sz = Math.pow((m.size || 0.3) / 0.3, 0.25), lg = function (x) { return 20 * Math.log(x) / Math.LN10; }, bm = lead > 0.5 ? want(w.body) : 0, by = Math.abs(m.speed || 0), motor = m.motor || (foot === 'metal' && !man ? 'electric' : ''), machine = lead > 0.5 ? m.motor ? Math.max(0.35, want(w.body)) : bm : 0;
          if (by > 0.06 && m.on > 0) { var tr = event(m, 'tread/' + fl, clamp(-15 + 1.15 * lg(by / 3), -46, 1) + lg(clamp(0.5 + 0.5 * (m.load || 1), 0.3, 1.8)) + 0.5 * FLOORS[fl] + lg(clamp(m.on, 0.2, 1)), 'steps', g); tr.rate *= clamp((0.72 + 0.28 * Math.sqrt(by / 3)) / sz, 0.5, 1.5); out.push(tr); }
          // an engine: through its gears, each from two fifths of the way up to the top; standing it ticks over
          if (motor === 'engine' && machine) { var gear = [0, 6, 11, 17, 24, 32, 60], gn = 1; while (gn < 6 && by > gear[gn]) gn++; var up3 = by < 0.3 ? 0 : clamp(by / gear[gn], 0.28, 1), fe = by < 0.3 ? 20 : 26 + 62 * up3, oe = fe > 42 ? 1 : 0, en = event(m, 'engine/' + oe, (by < 0.3 ? -17 : -14 + 5 * (up3 - 0.5)) + clamp(8 * (m.pull || 0) / 9.81, 0, 6), 'body', g * machine); en.rate = (w.slow ? 0.55 : 1) * clamp(fe / (30 * Math.pow(2, oe)), 0.55, 1.6); out.push(en); }
          if (motor === 'hover' && machine) { var work = m.work || 1, ro = event(m, 'rotor/0', -14 + 9 * (work - 1) + 2.5 * clamp(by / 15, 0, 1.5), 'body', g * machine); ro.rate = (w.slow ? 0.55 : 1) * clamp(0.80 + 0.42 * (work - 1) + 0.16 * clamp(by / 15, 0, 1.5), 0.55, 1.6); out.push(ro); if (by > 5) { var wh = event(m, 'tread/grass', clamp(-30 + 0.9 * lg(by / 5), -30, -13), 'steps', g); wh.rate *= 1.25; out.push(wh); } }
          if (motor === 'electric' && machine && Math.abs(m.turn || 0) > 0.03) { var hz = (80 + 92 * Math.abs(m.turn) / sz) * (w.nature === 'hydraulic' ? 0.55 : 1), oct = clamp(Math.round(Math.log(hz / 110) / Math.LN2), 0, 3), mo = event(m, 'motor/' + oct, -25 + clamp(1.1 * (m.pull || 0), 0, 7) + 0.25 * lg(clamp(Math.abs(m.turn) / 3, 0.1, 4)), 'body', g * machine); mo.rate = (w.slow ? 0.55 : 1) * clamp(hz / (110 * Math.pow(2, oct)), 0.5, 1.6); out.push(mo); }
          if (m.slip > 0.15 && by > 0.4) { var sq = hardFloor.test(fl) ? event(m, 'squeal', -15 + lg(clamp(m.slip, 0.2, 1)) + 0.4 * lg(clamp(by / 4, 0.2, 2)), 'deeds', g) : event(m, 'tread/' + fl, -7 + lg(clamp(m.slip, 0.2, 1)), 'deeds', g); out.push(sq); }
        } else if (m.type === 'arm') {
          // arms without bones (js/tentacles.js): wet where they take hold, a small kiss where they let go, air where they are thrown, earth where they come up
          var big = Math.pow((m.size || 1.5) / 1.5, -0.22), h0 = m.hard || 1, la = function (x) { return 20 * Math.log(x) / Math.LN10; }, A = { grip: [[m.what === 'rod' ? 'slap~0' : 'squelch/' + fl + '~0', m.what === 'rod' ? -7 : -10, 0.07]], letgo: [['suck', -15, 0.12]], shoot: h0 > 5 ? [['swish', -19 + clamp(la(h0 / 10), -6, 7), 0.07]] : [], tap: [['pat', -25, 0.15]],
            catch: [['slap~0', -2, 0], ['squelch/' + fl + '~0', -5, 0]], miss: [['slap~0', -9, 0]], emerge: [['earth', -3, 0.06], ['suck', -13, 0.1]], sink: m.what ? [['earth', 1, 0], ['suck', -4, 0], ['flop', -6, 0]] : [['earth', -11, 0.15]], land: [['flop', -3 + clamp(la(h0 / 2.5), -8, 4), 0.12], ['squelch/' + fl + '~0', -6, 0.1]], leap: [['hide/0.28', -9, 0.1], ['suck', -9, 0.1]], toss: [['whoosh', -5, 0]],
            thud: [[m.what === 'ball' ? 'pat' : m.what === 'person' ? 'flop' : 'knock', -4 + clamp(la(h0 / 3), -10, 4), 0.05]] }[m.kind] || []; me.arm = me.arm || {};
          A.forEach(function (q) { var was = me.arm[q[0]]; if (was != null && m.t - was < q[2] && m.t >= was) return; me.arm[q[0]] = m.t; var e = event(m, q[0], q[1], m.kind === 'grip' || m.kind === 'letgo' || m.kind === 'tap' ? 'steps' : 'deeds', g); e.rate *= big; out.push(e); });
        } else if (m.type === 'wheel') {
          // it comes down, a spring at its end, something in its way, its belly on the ground, over
          var lh = 20 * Math.log(clamp((m.hard || 1) / 2, 0.15, 1.6)) / Math.LN10; ({ land: [[keyOf('floor', fl, false, 0), -1 + FLOORS[fl]], ['hull', -5]], stop: [['hull', -11]], bump: [['clank', -3], ['hull', -4]], scrape: [['clatter', -10]], over: [['flop', 0], ['clatter', -6]] }[m.kind] || []).forEach(function (q) { if (q[1] + lh > -32) out.push(event(m, q[0], q[1] + lh, 'deeds', g)); });
        } else if (m.type === 'thud') {
          // one part of a body that goes down: as loud as it is heavy and fast
          var P = PARTS[m.part] || PARTS.hip, q0 = P[0], key3 = q0 === 'floor' ? keyOf('floor', fl, false, 0) : q0 === 'slap' ? 'slap~0' : q0, dB3 = P[1] + (q0 === 'floor' ? FLOORS[fl] : 0.6 * FLOORS[fl]) + 20 * Math.log(clamp((m.hard || 1) / 3, 0.08, 1.6)) / Math.LN10 + (m.part === 'gun' || m.part === 'foot' ? 0 : 10 * Math.log(clamp((m.share || 0.1) / 0.1, 0.15, 2)) / Math.LN10);
          if (dB3 > -30) { out.push(event(m, key3, dB3, 'deeds', g)); if (P[0] === 'flop' && !hardFloor.test(fl)) out.push(event(m, keyOf('floor', fl, false, 0), dB3 - 4, 'deeds', g)); }
        } else if (m.type === 'unfold' || m.type === 'fold') {
          var opens = m.type === 'unfold', wz = event(m, m.cover === 'feathers' ? opens ? 'riffle/0.4' : 'riffle/0.56' : 'skin', (opens ? -6 : -12) - (m.cover === 'feathers' ? 0 : 1), 'deeds', g); out.push(wz); if (opens) { var ws = event(m, 'wing/0.28', -10, 'deeds', g); ws.t += 0.05; out.push(ws); }
        } else if (m.type === 'trip') {
          // the toe against it, and the sole that scrapes on
          out.push(event(m, 'knock', 1 + 20 * Math.log(clamp((m.hard || 2) / 3, 0.3, 1.6)) / Math.LN10, 'deeds', g)); var sc = event(m, keyOf('floor', fl, false, 0), -4 + FLOORS[fl], 'deeds', g); sc.t += 0.03; out.push(sc);
        } else if (m.type === 'alight') {
          // both feet, one just after the other
          [0, 1].forEach(function (q, e) { var la = event(m, keyOf('floor', fl, false, e % VOICES), 1 + FLOORS[fl], 'steps', g); la.t += 0.045 * e; out.push(la); });
        } else if (m.type === 'set' || m.type === 'rise' || m.type === 'up') {
          // getting up: hands, knees and feet are put down, not dropped; the clothes shift with each of them, and it costs breath
          var S1 = { hand: ['pat', -9], knee: ['bone', -14], foot: ['floor', -8] }[m.part], bw = lead > 0.5 ? want(w.body) : 0, b9 = lead > 0.5 ? want(w.breath) : 0; me.sets = m.type === 'rise' ? 0 : (me.sets || 0) + 1;
          if (S1) { var k9 = S1[0] === 'floor' ? keyOf('floor', fl, false, 0) : S1[0]; out.push(event(m, k9, S1[1] + (m.part === 'foot' ? FLOORS[fl] : 0.5 * FLOORS[fl]) + 20 * Math.log(clamp((m.hard || 0.4) / 0.4, 0.4, 2)) / Math.LN10, 'steps', g)); if (m.part !== 'hand' && !hardFloor.test(fl)) out.push(event(m, keyOf('floor', fl, false, 0), -14 + FLOORS[fl], 'steps', g)); }
          if (bw && m.type !== 'up' && swing) { var ru = event(m, swing[0] + '/0.56', swing[1] + 11, 'body', g * bw); ru.t += 0.04; ru.x *= 0.7; out.push(ru); }
          if (b9 && man && (m.type === 'rise' || m.type === 'up' || me.sets === 3)) { var ef = event(m, 'breath/' + (m.type === 'rise' ? '1.1' : '0.8'), m.type === 'up' ? -24 : -26, 'breath', g * b9); ef.t += m.type === 'rise' ? 0.10 : 0.02; ef.x *= 0.5; out.push(ef); }
        } else if (m.type === 'fire') {
          var b1 = lead > 0.5 ? want(w.body) : 0, gn = SHOTS[w.kit]; if (gn) { out.push(event(m, 'shot/' + gn[0], gn[1], 'deeds', g)); }
        } else if (m.type === 'pump') {      // the fore-end against its stop behind, and home again
          var b2 = lead > 0.5 ? want(w.body) : 0; out.push(event(m, 'clank', m.way ? -9 : -11, 'body', g * b2));
        } else if (m.type === 'reload' || m.type === 'loaded') {
          out.push(event(m, m.type === 'reload' ? 'sling' : 'clank', m.type === 'reload' ? -9 : w.kit === 'shotgun' ? -14 : -8, 'deeds', g));
        } else if (m.type === 'scabbard') {      // way 0: it begins to slide out, 1: its point is free, 2: its point goes in, 3: home
          var sl = w.kit === 'longsword' ? 0.56 : 0.4; if (m.way === 0) out.push(event(m, 'slide/' + near(sl), -9, 'deeds', g)); else if (m.way === 1) out.push(event(m, 'ring', w.kit === 'katana' ? -13 : -10, 'deeds', g)); else if (m.way === 2) out.push(event(m, 'slide/' + near(0.8), -17, 'deeds', g)); else { out.push(event(m, 'clank', -12, 'deeds', g)); }
        } else if (m.type === 'work') {      // the way down, the blow, and what is thrown as it comes down
          var lw = 20 * Math.log(clamp((m.speed || 5) / (m.tool === 'hammer' ? 5.5 : 11), 0.35, 1.6)) / Math.LN10, wn = { hammer: ['nail', 1], axe: ['chop', 5], pickaxe: ['pick', 4] }[m.tool];
          if (m.kind === 'hit' && wn) out.push(event(m, wn[0], wn[1] + lw, 'deeds', g)); else if (m.kind === 'swing' && m.tool !== 'hammer') { var wv = event(m, 'swish', -13, 'deeds', g); wv.t += 0.10; out.push(wv); }
          else if (m.kind === 'dig') out.push(event(m, 'dig', -1, 'deeds', g)); else if (m.kind === 'lift') out.push(event(m, swing ? swing[0] + '/0.56' : 'whoosh', swing ? swing[1] + 8 : -16, 'body', g * want(w.body))); else if (m.kind === 'throw') { out.push(event(m, 'whoosh', -15, 'deeds', g)); var et = event(m, 'earth', -2, 'deeds', g); et.t += m.falls || 0.55; out.push(et); }
        } else if (m.type === 'met') {
          var lm = 20 * Math.log(clamp((m.push || 10) / 11, 0.5, 1.8)) / Math.LN10, hs = m.what === 'shield' ? ['board', 6] : m.what === 'sword' ? ['clang', 3] : m.what === 'post' ? ['stake', 5] : ['blow', 5]; out.push(event(m, hs[0], hs[1] + lm, 'deeds', g)); if (hs[0] === 'blow' && man && w.shoe === 'armour') out.push(event(m, 'clank', 0 + lm, 'deeds', g));
        } else if (m.type === 'hit' && m.on) {      // (what the blade met has been heard)
        } else if (DEEDS[m.type]) { var d = m.type === 'strike' && m.hit ? ['blow', 3] : DEEDS[m.type], key2 = d[0] === 'swing' ? swing ? swing[0] + '/0.4' : 'whoosh' : d[0]; if (key2 === 'splash') key2 = 'splash/water'; out.push(event(m, key2, d[1], 'deeds', g)); }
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
      function lay(e, L, R, n, X, Y) {      // one event into a loop of n samples, and into what the space hears of it
        var s = F.sound(e.key, e.i), g = e.gain * F.level(e.key), p = clamp(0.6 * e.x, -0.7, 0.7), gl = g * Math.cos((p + 1) * PI / 4) * Math.SQRT2, gr = g * Math.sin((p + 1) * PI / 4) * Math.SQRT2, at = Math.round((e.t - s.hit / e.rate) * SR), m = Math.floor((s.ch.length - 1) / e.rate), i, y = 0, lp = e.cut ? 1 - Math.exp(-TAU * e.cut / SR) : 1, sd = e.send || 1;
        for (i = 0; i < m; i++) { var x = i * e.rate, a = Math.floor(x), v = s.ch[a] + (s.ch[a + 1] - s.ch[a]) * (x - a), k = (((at + i) % n) + n) % n; y += (v - y) * lp; L[k] += y * gl; R[k] += y * gr; X[k] += y * gl * sd; Y[k] += y * gr * sd; }
      }
      F.mix = function (events, seconds, o) {
        o = o || {}; var n = Math.round(seconds * SR), parts = {}, L = new Float32Array(n), R = new Float32Array(n), i, k; function part(name) { return parts[name] || (parts[name] = { L: new Float32Array(n), R: new Float32Array(n), n: 0 }); }
        var X0 = new Float32Array(n), Y0 = new Float32Array(n); events.forEach(function (e) { var p = part(e.part); p.n++; lay(e, p.L, p.R, n, X0, Y0); });
        for (k in parts) for (i = 0; i < n; i++) { L[i] += parts[k].L[i]; R[i] += parts[k].R[i]; }
        var E = F.echo(); if (E) { var P = part('space'), turns = Math.ceil(E.L.length / n) + 1, X = new Float32Array(n * turns), Y = new Float32Array(n * turns); for (i = 0; i < X.length; i++) { X[i] = X0[i % n]; Y[i] = Y0[i % n]; } var c = B.fftConvolve(X, Y, E.L, E.R), z = n * (turns - 1); for (i = 0; i < n; i++) { P.L[i] = c.L[z + i]; P.R[i] = c.R[z + i]; L[i] += P.L[i]; R[i] += P.R[i]; } }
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
    return { make: make, weigh: weigh, NATURES: NATURES, SHOES: SHOES, FLOORS: FLOORS, SPACES: SPACES, strength: strength, lufs: lufs, SR: SR };
  };
});
