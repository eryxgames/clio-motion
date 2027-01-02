// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* What goes on wheels: cars, rovers, drones on the ground, motorcycles; and what hovers where wheels would be. Every wheel finds the ground under it, stands on a spring of its
   own and turns as far as it has really come; the body hangs on the springs, so it noses down as it brakes, leans out of a
   curve, climbs a step one wheel after the other, jumps, and lands. This gives the look of driving. It is no model of a tyre:
   a driving game has its engine's vehicle for that, and can take from here what that does not give.

   var W = ClioWheels(G);                             // G: js/glb.js, only to read models; W.step needs nothing
   var V = W.vehicle({ wheels: [{ at: [x, y, z], r, w, steer, drive }, ...], lo: [...], hi: [...], mass, up, down, vmax })
        at       the middle of the wheel as it stands at rest: x to its left, y up, z forwards, metres, the ground at y = 0
        r, w     its radius and its breadth;  steer: 1 turns with the steering, -0.5 half as much the other way, 0 not
        lo, hi   the box of the body;  up, down: how far a wheel may go up and hang down from there
        Two wheels in a line (V.single) are a motorcycle: it keeps itself up by steering into the way it falls, so to go right it first
        steers left; it lies in a curve as far as its speed asks, at most bank radians; slow, its rider holds it; brakes never throw it over.
        hover: metres, and no wheels: it rides on air, turns by leaning, jumps, and with inp.height (metres) flies.
        rider: { seat, bars, pegs, fork: { at, way } }: where somebody sits on it, see js/rider.js; bars, pegs: the left one
   var S = W.create(V, env, { x, z, h });             // env.terrain(x, z): the height of the ground; env.friction(x, z), if there is one
   W.step(S, V, { speed, steer }, { life }, env, dt);
        speed    metres a second it is to go; less than nothing: backwards;  steer: -1 to its left ... 1 to its right, or heading: where to
        brake    true: as hard as it can;  crouch: 0 ... 1, how low it lies;  jump: true;  push: [x, y, z] in newton seconds, pushAt: where
        aim      [x, y, z]: what its turret looks at
   S.pos, S.R (its left, up and forwards as columns), S.px, S.pz, S.h, S.v, S.om; S.wheels: [{ t (how far the spring is in), spin, turn, on, slip, load, at }]
   W.apart([{ S, V }, ...], dt);                      // several of them, after their step: none goes through another
   S.bar, S.want: how far the bars are turned, and the curve it wants (1/m)
   S.events     { type: 'air' | 'land' (speed) | 'stop' (a spring at its end) | 'skid' | 'scrape' | 'over' | 'bump', wheel, pos, t }

   var m = W.open(bytes or glb);                      // a model with bones for its wheels: any named ...Wheel..., one each
        null, if it has none or does not stand on them (one alone, or more than two in a line), and nothing that hovers. What else it finds: a fork, the seat and the grips, the arms a wheel hangs on, springs and their rods, a turret, antennas, brushes
   m.vehicle, m.world(S)                              // the data above, and where every node is now (4 x 4, column by column)
   var clips = W.record(m, { clips: ['idle', 'drive', 'rough', 'left', 'right', 'jump'], fps: 24 });   // driven and written down, each closing in itself
   W.bake(m, clips, { keep: true })                   // the file with these clips in it, for an engine that has no ground to ask   */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioWheels = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, G0 = 9.81;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function wrap(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function ease(rate, dt) { return 1 - Math.exp(-rate * dt); }
  // R: left, up, forwards as its rows, each in the world
  function out(R, v) { return [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]]; }
  function into(R, v) { return [dot(R[0], v), dot(R[1], v), dot(R[2], v)]; }
  function facing(h) { var c = Math.cos(h), s = Math.sin(h); return [[s, 0, -c], [0, 1, 0], [c, 0, s]]; }
  function turned(R, w, dt) {      // by the turn w (radians a second, in the world), and square again
    var a = len(w) * dt, k, c, s; if (a < 1e-12) return R; k = unit(w); c = Math.cos(a); s = Math.sin(a); var Q = R.map(function (v) { var d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; });
    Q[1] = unit(Q[1]); Q[0] = unit(mad(Q[0], Q[1], -dot(Q[0], Q[1]))); Q[2] = cross(Q[0], Q[1]); return Q;
  }

  // ------------------------------------------------------------------ the data of a body on wheels
  function vehicle(o) {
    if (o.hover) return floater(o); var w = o.wheels.map(function (q) { return { at: q.at.slice(), r: q.r, w: q.w || 0.6 * q.r, steer: q.steer || 0, drive: q.drive == null ? 1 : q.drive, side: q.at[0] > 0.02 * q.r ? 1 : q.at[0] < -0.02 * q.r ? -1 : 0 }; }), n = w.length, zs = w.map(function (q) { return q.at[2]; }), front = Math.max.apply(null, zs), rear = Math.min.apply(null, zs), base = Math.max(front - rear, 0.5 * w[0].r), track = Math.max.apply(null, w.map(function (q) { return 2 * Math.abs(q.at[0]); })) || w[0].w, r = w.reduce(function (s, q) { return s + q.r; }, 0) / n;
    var lo = o.lo || [-track / 2, r, rear], hi = o.hi || [track / 2, 2.4 * r, front], size = sub(hi, lo), mass = o.mass || Math.max(1, 150 * size[0] * size[1] * size[2] + n * 90 * r * r * w[0].w * PI);
    var com = o.com || [0, lo[1] + 0.36 * size[1], clamp((lo[2] + hi[2]) / 2, rear + 0.35 * base, front - 0.35 * base)], up = o.up || 0.30 * r, down = o.down || 0.28 * r;
    // what each wheel bears at rest, as a beam on springs would share it out
    var m = zs.reduce(function (s, z) { return s + z; }, 0) / n, v = zs.reduce(function (s, z) { return s + (z - m) * (z - m); }, 0); w.forEach(function (q) { q.bears = mass * G0 * (1 / n + (v > 1e-9 ? (com[2] - m) * (q.at[2] - m) / v : 0)); q.bears = Math.max(q.bears, 0.05 * mass * G0 / n); });
    var steers = w.some(function (q) { return q.steer; }), pivot = 0, k = 0; w.forEach(function (q) { if (!q.steer) { pivot += q.at[2]; k++; } }); pivot = k ? pivot / k : m;      // (the line that all wheels turn about goes through those that do not steer)
    // two wheels in a line: it falls over unless it is steered, so it is (balance, below)
    var single = n === 2 && Math.abs(w[0].at[0]) < 0.3 * r && Math.abs(w[1].at[0]) < 0.3 * r && front - rear > r; if (single) { if (!o.com) com[1] = Math.max(com[1], 2 * r); w.forEach(function (q) { q.round = 0.5 * q.w; if (q.at[2] > m) { q.steer = q.steer || 1; if (o.drive !== 'front') q.drive = 0; } }); steers = true; pivot = rear; track = Math.max(0.35 * base, size[0]); }
    return { kind: 'vehicle', single: single, bank: o.bank || 0.76, rider: o.rider || null, id: o.id || 'vehicle', mass: mass, wheels: w, lo: lo, hi: hi, com: com, up: up, down: down, base: base, track: track, r: r, pivot: pivot, skid: !steers, lock: o.lock || 0.60, vmax: o.vmax || 2.6 * Math.sqrt(G0 * base), power: o.power || 0.55, grip: o.grip || 0.95, soft: o.soft || 1,
      size: size, L: Math.max(0.55 * base, 0.5 * (hi[1])), turret: o.turret || null, whips: o.whips || [], rootHeight: com[1], legs: [], human: false, mount: { type: 'none' } };
  }

  /* What floats: no wheels, a cushion under it. hover: how high its body's lowest place is over the ground when it stands. */
  function floater(o) {
    var lo = o.lo || [-0.35, o.hover, -1], hi = o.hi || [0.35, o.hover + 0.8, 1], size = sub(hi, lo), mass = o.mass || 260 * Math.max(0.1, size[0] * size[1] * size[2]), com = o.com || [0, lo[1] + 0.42 * size[1], (lo[2] + hi[2]) / 2], base = 0.72 * size[2];
    return { kind: 'vehicle', hover: o.hover, bank: o.bank || 0.90, rider: o.rider || null, id: o.id || 'vehicle', mass: mass, wheels: [], lo: lo, hi: hi, com: com, up: o.hover, down: o.hover, base: base, track: size[0], r: Math.max(0.16 * base, 0.5 * o.hover), pivot: com[2], skid: false, lock: o.lock || 0.5, vmax: o.vmax || 6 * Math.sqrt(G0 * base), power: o.power || 0.65, grip: 1, soft: o.soft || 1, high: o.high || 30,
      size: size, L: Math.max(0.55 * base, 0.5 * hi[1]), turret: o.turret || null, whips: o.whips || [], rootHeight: com[1], legs: [], human: false, mount: { type: 'none' } };
  }

  function rnd(S) { S.rng = (Math.imul(S.rng ^ S.rng >>> 15, 2246822519) + 0x9e3779b9) >>> 0; return S.rng / 4294967296; }
  function setSeed(S, n) { S.seed = n >>> 0; S.rng = (Math.imul(S.seed, 2654435761) ^ 0x5bd1e995) >>> 0; rnd(S); rnd(S); S.at0 = 50 * rnd(S); S.look.next = S.t + 2 * rnd(S); return S; }
  function create(V, env, o) {
    o = o || {}; var S = { t: 0, v: 0, px: 0, pz: 0, h: 0, om: 0, x: 0, bar: 0, foot: 0, want: 0, lean: null, fl: null, mode: 'ground', vel: [0, 0, 0], w: [0, 0, 0], wheels: [], events: [], steer: 0, low: 0, hop: null, off: 0, was: true, over: 0, tur: { yaw: 0, pitch: 0, vy: 0, vp: 0 }, look: { yaw: 0, pitch: 0, next: 0 }, whips: V.whips.map(function () { return [0, 0, 0, 0]; }), acc: [0, 0, 0], rng: 1, seed: 0, at0: 0, legs: [], local: null };
    setSeed(S, 0); place(S, V, env, o.x || 0, o.z || 0, o.h || 0); return S;
  }
  /* Put down somewhere: as the ground lies under its wheels, and let settle. */
  function place(S, V, env, x, z, h) {
    var R = facing(h || 0), f0 = R[2], l0 = R[0], t = env.terrain, k, o, y = 0, left = [], pads = V.hover ? [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(function (e) { return { at: [0.4 * e[0] * V.size[0], 0, V.com[2] + 0.4 * e[1] * V.size[2]], r: 0 }; }) : V.wheels; for (k = 0; k < 4; k++) {      // the plane that lies best under all its wheels
      o = [x - R[1][0] * V.com[1], 0, z - R[1][2] * V.com[1]]; var n = pads.length, m = [0, 0, 0], a = 0, b = 0, c = 0, d = 0, e = 0, P = pads.map(function (q) { var p = out(R, [q.at[0], q.at[1] - q.r, q.at[2]]), v = [dot(p, f0), dot(p, l0), t(o[0] + p[0], o[2] + p[2])]; m = mad(m, v, 1 / n); return v; });
      P.forEach(function (v) { var i = v[0] - m[0], j = v[1] - m[1], g = v[2] - m[2]; a += i * i; b += i * j; c += j * j; d += i * g; e += j * g; }); var D = a * c - b * b, A = D > 1e-9 * a * c && a > 1e-12 ? (d * c - e * b) / D : a > 1e-12 ? d / a : 0, B = D > 1e-9 * a * c && c > 1e-12 ? (e * a - d * b) / D : a <= 1e-12 && c > 1e-12 ? e / c : 0;
      var f = unit([f0[0], A, f0[2]]), u = unit(cross(f, [l0[0], B, l0[2]])); R = [cross(u, f), u, f]; y = m[2] - A * m[0] - B * m[1]; left = P.map(function (v) { return clamp((v[2] - y - A * v[0] - B * v[1]) * u[1], -0.9 * V.down, 0.9 * V.up); });
    }
    S.pos = add([x - R[1][0] * V.com[1], y, z - R[1][2] * V.com[1]], out(R, V.com));
    S.R = R; S.vel = [0, 0, 0]; S.w = [0, 0, 0]; S.wheels = V.wheels.map(function (_, i) { return { t: left[i], v: 0, spin: 0, rate: 0, turn: 0, on: true, slip: 0, load: 0, at: null, stop: 0, hold: null, n: [0, 1, 0] }; }); S.was = true; S.off = 0; S.hop = null; S.over = 0; S.bar = S.want = S.steer = 0; S.lean = null; S.fl = null; told(S, V); return S;
  }
  // what others want to know of it: where it is, which way it heads, how fast
  function told(S, V) {
    var R = S.R, f = R[2], p = mad(S.pos, f, -V.com[2]), h = Math.hypot(f[0], f[2]) > 0.2 ? Math.atan2(f[2], f[0]) : S.h; S.h += wrap(h - S.h); S.px = p[0]; S.pz = p[2]; S.v = Math.hypot(S.vel[0], S.vel[2]); S.om = -S.w[1]; S.y = S.pos[1] - out(R, V.com)[1];
    S.pose = { root: S.pos.slice(), legs: [], arms: null, head: add(S.pos, out(R, [0, V.hi[1] - V.com[1], 0])), up: R[1].slice(), axis: f.slice(), props: [] };
  }

  /* Where a wheel meets the ground. Its rim is looked along, from well before it to well behind: the place where the ground stands
     furthest into it counts, so that it goes over the edge of a step round and not with a jump. c: its middle, f: the way it rolls, u: up in its plane */
  var ARC = []; (function () { for (var i = -8; i <= 8; i++) ARC.push([Math.sin(i * 9.5 * PI / 180), Math.cos(i * 9.5 * PI / 180)]); })();
  function meet(env, c, f, u, r, o, round) {
    if (round) {      // a tyre that leans: its edge is a ring as thick as the tyre is broad, and it stands on that, whatever way it leans
      var b2 = -1e9, a2 = ARC[8], i2, q2, y2, rr = r - round; for (i2 = 0; i2 < ARC.length; i2++) { q2 = ARC[i2]; y2 = (env.terrain(c[0] + rr * (q2[0] * f[0] - q2[1] * u[0]), c[2] + rr * (q2[0] * f[2] - q2[1] * u[2])) - c[1] - rr * (q2[0] * f[1] - q2[1] * u[1]) + round) * q2[1]; if (y2 > b2 + 1e-9 || Math.abs(y2 - b2) <= 1e-9 && Math.abs(q2[0]) < Math.abs(a2[0])) { b2 = y2; a2 = q2; } }
      o.deep = b2; o.n = unit([-a2[0] * f[0], a2[1] - a2[0] * f[1], -a2[0] * f[2]]); o.p = mad(mad(mad(c, f, rr * a2[0]), u, -rr * a2[1]), o.n, -round); return o;
    }
    var best = -1e9, k = 8, i, a, y; for (i = 0; i < ARC.length; i++) { a = ARC[i]; y = (env.terrain(c[0] + r * (a[0] * f[0] - a[1] * u[0]), c[2] + r * (a[0] * f[2] - a[1] * u[2])) - (c[1] + r * (a[0] * f[1] - a[1] * u[1]))) * a[1]; if (y > best + 1e-9 || Math.abs(y - best) <= 1e-9 && Math.abs(i - 8) < Math.abs(k - 8)) { best = y; k = i; } }
    a = ARC[k]; o.deep = best; o.n = [-(a[0] * f[0] - a[1] * u[0]), -(a[0] * f[1] - a[1] * u[1]), -(a[0] * f[2] - a[1] * u[2])]; o.p = mad(c, o.n, -r); return o;
  }

  function step(S, V, inp, st, env, dt) {
    inp = inp || {}; var life = st && st.life != null ? st.life : 1, N = Math.max(1, Math.ceil(dt * 480 - 1e-6)), d = dt / N, i, v0 = S.vel.slice(); S.t += dt; if (S.rest == null) S.rest = 0;
    // ---- what the driver wants
    var R = S.R, fast = dot(S.vel, R[2]), vT = clamp(inp.speed || 0, -0.45 * V.vmax, V.vmax), g = G0 * V.grip * (env.friction ? clamp(env.friction(S.px, S.pz) / 0.7, 0.05, 1.3) : 1), most = V.skid ? 1e9 : Math.tan(V.lock) / Math.max(V.base, 0.3 * V.r), bend;
    if (inp.heading != null) { var e = wrap(inp.heading - S.h); bend = clamp(1.6 * e / Math.max(V.base, 0.4), -most, most); if (V.skid) bend = clamp(3 * e, -2.4, 2.4); } else bend = clamp(inp.steer || 0, -1, 1) * (V.skid ? 2.0 : most);
    if (V.single) { if (inp.heading != null) bend = clamp(1.5 * wrap(inp.heading - S.h) / Math.max(Math.abs(fast), 1.5), -most, most); if (vT > 3.2) { var up4 = Math.atan2(env.terrain(S.pos[0] + R[2][0] * (0.9 * V.base + 0.3 * fast), S.pos[2] + R[2][2] * (0.9 * V.base + 0.3 * fast)) - env.terrain(S.pos[0], S.pos[2]), 0.9 * V.base + 0.3 * Math.max(fast, 0)); vT = lerp(vT, 3.2, smooth(0.36, 0.55, Math.abs(up4))); } var mb = Math.min(V.bank, Math.atan(0.9 * g / G0)); bend = clamp(bend, -G0 * Math.tan(mb) / Math.max(fast * fast, 1e-6), G0 * Math.tan(mb) / Math.max(fast * fast, 1e-6)); S.want = (S.want || 0) + (bend - (S.want || 0)) * ease(9, dt); if (!S.ridden) S.foot = Math.abs(fast) < 0.5 ? -1 : 0; S.sway = life * (0.010 * Math.sin(1.7 * (S.t + S.at0)) + 0.008 * Math.sin(2.9 * (S.t + S.at0) + 1)) * smooth(0.3, 2, Math.abs(fast)) * (1 - 0.6 * smooth(4, 12, Math.abs(fast))); }
    else if (V.skid) { S.steer += (clamp(bend, -0.5 * g / Math.max(Math.abs(fast), 0.3), 0.5 * g / Math.max(Math.abs(fast), 0.3)) - S.steer) * ease(6, dt); }      // (on the spot: a turn in radians a second)
    else { bend = clamp(bend, -0.55 * g / Math.max(fast * fast, 1e-6), 0.55 * g / Math.max(fast * fast, 1e-6)); var by = clamp(bend - S.steer, -3.2 * most * dt, 3.2 * most * dt); S.steer += by; }
    // in a curve that is too tight for its speed it slows down
    if (!V.skid && !V.hover && Math.abs(inp.steer || 0) > 0.02 && inp.heading == null) { var tight = Math.abs(clamp(inp.steer, -1, 1)) * most, fits = Math.sqrt((V.single ? 0.9 * G0 * Math.tan(Math.min(V.bank, Math.atan(0.9 * g / G0))) : 0.5 * g) / Math.max(tight, 1e-6)) * (1 + 1.2 * (1 - Math.abs(clamp(inp.steer, -1, 1)))); if (Math.abs(vT) > fits) vT = (vT < 0 ? -1 : 1) * fits; }
    S.low += (clamp(inp.crouch || 0, 0, 1) - S.low) * ease(5, dt);
    // (a motorcycle that has come to a stop before an edge: a little hop gets it over)
    S.stuck = V.single && Math.abs(inp.speed || 0) > 0.5 && !inp.brake && S.v < 0.25 ? (S.stuck || 0) + dt : 0; if (S.stuck > 0.6 && !S.hop && S.off < 0.02) { S.stuck = 0; S.hop = { t: 0, v: Math.sqrt(2 * G0 * 0.8 * V.r) }; }
    if (inp.jump && !S.hop && S.off < 0.02) S.hop = { t: 0, v: Math.sqrt(2 * G0 * (inp.jump === true ? (V.hover ? 2.6 * V.hover : Math.max(1.1 * V.r, 0.12)) : inp.jump)) }; if (S.hop) { S.hop.t += dt; if (S.hop.t > 0.60) S.hop = null; }
    if (inp.push) { var at = inp.pushAt || add(S.pos, out(R, [0, 0.6 * (V.hi[1] - V.com[1]), 0])); S.vel = mad(S.vel, inp.push, 1 / V.mass); S.w = add(S.w, spun(V, R, cross(sub(at, S.pos), inp.push))); }
    if (V.hover) return floats(S, V, inp, life, env, dt, vT);
    for (i = 0; i < N; i++) sub1(S, V, inp, env, d, vT, g);
    for (i = 0; i < 3; i++) S.acc[i] = (S.vel[i] - v0[i]) / dt; S.brush = (S.brush || 0) + 14 * smooth(0.02, 0.2, S.v / V.vmax) * dt; told(S, V); riders(S, V, inp, life, dt, env); return S.pose;
  }
  function inertia(V) { var s = V.size, r = V.r, x = Math.max(s[0], V.track), y = s[1] + 0.5 * r, z = Math.max(s[2], V.base + r), m = V.mass / 12; return [m * (y * y + z * z), m * (x * x + z * z), m * (x * x + y * y)]; }
  function spun(V, R, L) { var I = V.I || (V.I = inertia(V)), a = into(R, L); return out(R, [a[0] / I[0], a[1] / I[1], a[2] / I[2]]); }

  var HIT = {}, TYRE = 0.35;
  function sub1(S, V, inp, env, dt, vT, g) {
    var R = S.R, u = R[1], f = R[2], F = [0, -V.mass * G0, 0], T = [0, 0, 0], n = V.wheels.length, i, on = 0, drives = 0, bears = 0, fast = dot(S.vel, f), still = Math.abs(vT) < 0.02 && !inp.brake || inp.brake === 'park', back = [-R[0][0], -R[0][1], -R[0][2]];      // back: to its right
    for (i = 0; i < n; i++) if (S.wheels[i].on) { on++; if (V.wheels[i].drive) { drives++; bears += S.wheels[i].load; } }
    // how hard it pulls away or brakes, all wheels together: what the hill takes is added
    var want = (vT - fast) / 0.22, slow = vT * fast >= 0 && Math.abs(vT) < Math.abs(fast) || vT * fast < 0, a = clamp(want, slow || fast > vT && fast > 0 ? -0.62 * g : -V.power * G0, slow && fast < 0 ? 0.62 * g : V.power * G0); if (inp.brake === true) a = clamp(-fast / 0.05, -0.95 * g, 0.95 * g); var pull = V.mass * (a + G0 * f[1]);
    if (V.single) {
      var xf = V.wheels[0].at[2], xr = V.wheels[1].at[2]; if (xf < xr) { xf = xr; xr = V.wheels[0].at[2]; } var wf = S.wheels[V.wheels[0].at[2] > V.wheels[1].at[2] ? 0 : 1], wr = S.wheels[V.wheels[0].at[2] > V.wheels[1].at[2] ? 1 : 0]; S.rear = S.rear == null ? wr.load : S.rear + (wr.load - S.rear) * ease(8, dt); pull = clamp(pull, -lerp(0.46, 0.64, smooth(0, 0.25, S.rear / (V.mass * G0 * 0.5))) * V.mass * G0 * (xf - V.com[2]) / V.com[1], (wf.on ? 0.80 : 0.4) * V.mass * G0 * (V.com[2] - xr) / V.com[1]);      // (no further than it stays on both wheels)
      S.pull = pull = (S.pull || 0) + clamp(pull - (S.pull || 0), -2.8 * V.mass * G0 * dt, 2.8 * V.mass * G0 * dt); balance(S, V, T, fast, on, still, dt, Math.atan2(env.terrain(S.pos[0] + f[0] * (xf - V.com[2]), S.pos[2] + f[2] * (xf - V.com[2])) - env.terrain(S.pos[0] + f[0] * (xr - V.com[2]), S.pos[2] + f[2] * (xr - V.com[2])), V.base));
    }
    var hop = S.hop, soft = hop && hop.t < 0.20 ? 0.75 * V.up * smooth(0, 0.18, hop.t) : 0, kick = hop && hop.t >= 0.20 && hop.t < 0.30 ? V.mass * (hop.v / 0.10 + G0) / n : 0;
    for (i = 0; i < n; i++) {
      var q = V.wheels[i], w = S.wheels[i], rc = out(R, sub(q.at, V.com)), P = add(S.pos, rc), c = mad(P, u, w.t), rv = add(S.vel, cross(S.w, rc)), mw = Math.max(0.035 * V.mass, 1e-3) , k = q.bears / V.down * V.soft, damp = 2 * Math.sqrt(k * q.bears / G0);
      // the way it points: wheels nearer to the middle of the curve turn further
      var tg = 0; if (q.steer) { var z = (q.at[2] - V.pivot) * (V.single ? Math.max(0.5, Math.sqrt(1 - R[0][1] * R[0][1])) : 1), b = Math.atan(z * S.steer / (1 + S.steer * (q.at[0]))); tg = V.pivotAll ? b : Math.abs(q.steer * z) > 1e-3 ? b * Math.abs(q.steer) * (q.steer * z < 0 ? -1 : 1) : 0; } w.turn = tg; if (V.single && q.steer) S.bar = tg; var ct = Math.cos(tg), sn = Math.sin(tg), fw = [f[0] * ct + back[0] * sn, f[1] * ct + back[1] * sn, f[2] * ct + back[2] * sn], ax = [back[0] * ct - f[0] * sn, back[1] * ct - f[1] * sn, back[2] * ct - f[2] * sn];
      var hit = meet(env, c, fw, u, q.r, HIT, q.round), deep = hit.deep, load = 0, sink = 0.035 * q.r, flex = deep + sink, xs = flex / sink, kt = q.bears * (1 + TYRE * xs * xs) / (1 + TYRE) / sink;      // (at rest the tyre is pressed in by that much, and harder the further; it is drawn whole)
      if (flex > 0) { var vn = dot(add(rv, [u[0] * w.v, u[1] * w.v, u[2] * w.v]), hit.n); load = Math.max(0, kt * flex - (V.single ? 0.8 : 0.35) * 2 * Math.sqrt(kt * mw) * vn); load = Math.min(load, 14 * q.bears) * smooth(0.05, 0.4, u[1]); }
      w.on = load > 0; w.load = load; w.n = hit.n.slice(); w.at = hit.p.slice();
      // the spring: what it bears at rest, more as it goes in; its ends are hard
      var sag = w.t - 0.62 * V.up * S.low - soft, fs = Math.max(0, q.bears + k * sag) + clamp((w.v > 0 ? 0.34 : 0.46) * damp * w.v, -1.6 * q.bears, 2.2 * q.bears) + kick * (w.on || w.t > -0.6 * V.down ? 1 : 0), past = w.t - V.up; if (past > 0) { fs += 14 * k * past + 0.5 * damp * Math.max(w.v, 0); if (!w.stop && w.v > 0.35 * Math.sqrt(G0 * q.r)) S.events.push({ type: 'stop', wheel: i, pos: c.slice(), speed: w.v, t: S.t }); w.stop = 1; } else w.stop = 0;
      if (w.t < -V.down) fs += 14 * k * (w.t + V.down) + 0.5 * damp * Math.min(w.v, 0);
      F = mad(F, u, fs); T = add(T, cross(rc, [u[0] * fs, u[1] * fs, u[2] * fs]));
      // the wheel itself, along the spring: its speed is told against the body's
      var alongN = load * dot(hit.n, u), aw = (alongN - fs) / mw - G0 * u[1]; w.v += (aw - dot(w.a || [0, 0, 0], u)) * dt; if (Math.abs(w.v) > 30) w.v = w.v < 0 ? -30 : 30; w.t += w.v * dt; if (w.t > 1.35 * V.up) { w.t = 1.35 * V.up; w.v = Math.min(w.v, 0); } if (w.t < -1.1 * V.down) { w.t = -1.1 * V.down; w.v = Math.max(w.v, 0); }
      // what of the push is not along the spring goes into the body where the wheel is
      var side = mad(hit.n.map(function (x) { return x * load; }), u, -alongN), rw = add(rc, [u[0] * w.t, u[1] * w.t, u[2] * w.t]); F = add(F, side); T = add(T, cross(V.single ? sub(hit.p, S.pos) : rw, side)); if (V.single && load > 0) T = add(T, cross(sub(sub(hit.p, S.pos), rw), [u[0] * alongN, u[1] * alongN, u[2] * alongN]));      // (a wheel that leans stands on its edge: that tips it)
      // ---- along the ground: it may roll, not slide, as long as the floor holds it
      if (w.on) {
        var rp = sub(hit.p, S.pos), vp = add(S.vel, cross(S.w, rp)), way = unit(cross(ax, hit.n)); if (dot(way, fw) < 0) way = [-way[0], -way[1], -way[2]]; var lat = unit(mad(ax, hit.n, -dot(ax, hit.n))), vl = dot(vp, way), vs = dot(vp, lat), m = load / G0, hold = g / G0 * load, fx, fy;
        var turnBy = V.skid ? S.steer : 0; if (still && Math.abs(vl) < 0.25 && Math.abs(vs) < 0.25 && Math.abs(turnBy) < 0.03) {      // it stands: every wheel keeps its place
          if (!w.hold) w.hold = hit.p.slice(); var off = sub(hit.p, w.hold), ka = m * 400, ca = m * 30; fx = -ka * dot(off, way) - ca * vl; fy = -ka * dot(off, lat) - ca * vs; var big = Math.hypot(fx, fy); if (big > hold) { fx *= hold / big; fy *= hold / big; w.hold = hit.p.slice(); } w.slip = 0;
        } else {
          w.hold = null; var give = V.skid ? 0.35 + 0.65 * smooth(0.5, 0, Math.abs(turnBy)) : 1; fy = clamp(-m * vs / 0.035, -hold * give, hold * give); var left = Math.sqrt(Math.max(0, hold * hold - fy * fy));
          fx = q.drive || slow ? (slow && !drives ? pull / Math.max(on, 1) : slow ? pull * load / Math.max(sumLoad(S), 1e-6) : bears > 0 ? pull * load / bears : 0) : 0;
          if (V.skid) { var yaw = -dot(S.w, u); fx += clamp((turnBy - yaw) * V.mass * 4 * V.track, -2 * hold, 2 * hold) * (q.at[0] > 0 ? 1 : -1) * 0.5; }
          w.slip = Math.max(Math.abs(fx) - left, 0) / Math.max(hold, 1e-6); if (Math.abs(fx) > left) { var ex = fx - (fx < 0 ? -left : left); fx = fx < 0 ? -left : left; w.rate += ex * q.r / (0.6 * mw * q.r * q.r + 1e-6) * dt; w.rate = clamp(w.rate, (vl - 5) / q.r, (vl + 5) / q.r); if (slow && w.rate * vl < 0) w.rate = 0; w.slid = 0.12; }
        }
        w.slid = Math.max(0, (w.slid || 0) - dt); if (!w.slid) w.rate += (vl / q.r - w.rate) * ease(90, dt); w.side = vs;
        var fg = [way[0] * fx + lat[0] * fy, way[1] * fx + lat[1] * fy, way[2] * fx + lat[2] * fy]; F = add(F, fg); T = add(T, cross(rp, fg));
      } else { w.hold = null; w.slip = 0; w.rate += clamp((q.drive ? vT / q.r : w.rate * 0.995) - w.rate, -30 * dt, 30 * dt); }
      w.spin += w.rate * dt;
    }
    // ---- the body itself on the ground: its corners, and what stands on it
    var K = V.corners || (V.corners = corners(V)), kh = V.mass * 1500, touch = 0; for (i = 0; i < K.length; i++) { var r = out(R, sub(K[i], V.com)), p = add(S.pos, r), dp = env.terrain(p[0], p[2]) - p[1]; if (dp <= 0) continue; var v = add(S.vel, cross(S.w, r)), fn = clamp(kh * dp - V.mass * 42 * v[1], 0, V.mass * 90), vh = Math.hypot(v[0], v[2]), fr = Math.min(0.5 * fn, V.mass * 12 * vh) / Math.max(vh, 1e-6); touch++; var h = [-v[0] * fr, fn, -v[2] * fr]; F = add(F, h); T = add(T, cross(r, h)); if (vh > 0.3 && S.t - (S.scraped || -9) > 0.25) { S.scraped = S.t; S.events.push({ type: 'scrape', pos: p, speed: vh, t: S.t }); } }
    // on its back or its side it turns itself over again
    if (u[1] < 0.42) { if (!S.over) S.events.push({ type: 'over', pos: S.pos.slice(), t: S.t }); S.over += dt; if (S.over > 0.9 && len(S.vel) < 1.5 * Math.sqrt(G0 * V.r)) { var sc = 1 / Math.sqrt(V.r / 0.3), I2 = V.I || (V.I = inertia(V)), way2 = u[1] < 0.42 && Math.abs(R[0][1]) > 0.02 ? (R[0][1] > 0 ? 1 : -1) : (S.seed % 2 ? 1 : -1), rate = dot(S.w, f); T = mad(T, f, I2[2] * sc * clamp(26 * (-way2 * 3.4 * sc - rate), -95, 95)); F[1] += V.mass * G0 * 0.55; } } else if (S.over) S.over = Math.max(0, S.over - 2 * dt) < 1e-3 ? 0 : S.over - 2 * dt;
    // ---- on
    var acc = [F[0] / V.mass, F[1] / V.mass, F[2] / V.mass], I = V.I || (V.I = inertia(V)), wb = into(R, S.w), Tb = into(R, T), Iw = [I[0] * wb[0], I[1] * wb[1], I[2] * wb[2]], gy = cross(wb, Iw), al = out(R, [(Tb[0] - gy[0]) / I[0], (Tb[1] - gy[1]) / I[1], (Tb[2] - gy[2]) / I[2]]);
    for (i = 0; i < n; i++) { var ri = out(R, sub(V.wheels[i].at, V.com)); S.wheels[i].a = add(acc, add(cross(al, ri), cross(S.w, cross(S.w, ri)))); }      // (the body's own, where the wheel hangs)
    S.vel = mad(S.vel, acc, dt); S.w = mad(S.w, al, dt); var wm = len(S.w); if (wm > 25) S.w = S.w.map(function (x) { return x * 25 / wm; }); if (!on && !touch) S.w = mad(S.w, S.w, -0.25 * dt); S.pos = mad(S.pos, S.vel, dt); S.R = turned(R, S.w, dt);
    if (!on && !touch) { S.off += dt; if (S.was && S.off > 0.07) { S.was = false; S.events.push({ type: 'air', pos: S.pos.slice(), speed: S.vel[1], t: S.t }); } S.fell = Math.min(S.fell || 0, S.vel[1]); } else { if (!S.was && on) { S.was = true; S.events.push({ type: 'land', pos: S.pos.slice(), speed: -(S.fell || 0), t: S.t }); } if (on) { S.off = 0; S.fell = 0; } }
    var sl = 0; for (i = 0; i < n; i++) if (S.wheels[i].on) sl = Math.max(sl, S.wheels[i].slip, Math.abs(S.wheels[i].side || 0) > 1.2 ? 0.5 : 0); if (sl > 0.15) { if (!S.skid || S.t - S.skid > 0.4) S.events.push({ type: 'skid', pos: S.pos.slice(), much: sl, speed: S.v, t: S.t }); S.skid = S.t; }
  }
  /* Two wheels in a line. It leans as far as the curve asks, by steering: to lean to the right it first goes a little to the left, out from under itself, and it
     comes up again by turning in further. Nothing else holds it up at speed. Slower than a runner that does not do, and whoever sits on it keeps it up. */
  function balance(S, V, T, fast, on, still, dt, lies) {
    var f = S.R[2], sn = S.R[0][1], phi = Math.asin(clamp(sn, -1, 1)), rate = dot(S.w, f), vv = Math.max(fast * fast, 0.04), hc = V.com[1], I = V.I || (V.I = inertia(V)), ha = hc + I[2] / (V.mass * hc), by = on ? smooth(1.8, 4.5, Math.abs(fast)) : 0, goal = on ? still || Math.abs(fast) < 0.5 ? (S.foot || 0) * 0.060 : Math.atan(vv * (S.want || 0) / G0) + (S.sway || 0) : 0;
    var L = S.lean || (S.lean = { x: phi, v: 0 }), am = clamp(30 * (goal - L.x) - 11 * L.v, -9, 9); L.v = clamp(L.v + am * dt, -1.5, 1.5); L.x += L.v * dt;
    var al = clamp(42 * (L.x - phi) + 11 * (L.v - rate) + 0.7 * am, -14, 14), bend = (G0 * sn - al * ha) / (vv * Math.max(0.3, Math.cos(phi))), most = Math.tan(V.lock) / V.base, to = clamp(lerp(still ? 0.25 * most * (S.foot || 0) : S.want || 0, bend, by), -most, most), k;
    S.steer += clamp(to - S.steer, -9 * most * dt, 9 * most * dt) * (by > 0.5 ? 1 : 0.5); S.bar = Math.atan(V.base * S.steer);
    // as far as steering does not do it: the body on it, or in the air the turn that it has
    var tq = on ? (1 - by) * (V.mass * hc * ha * al - V.mass * G0 * hc * sn + V.mass * vv * S.steer * hc * Math.cos(phi) * (Math.abs(fast) > 0.2 ? 1 : 0)) : 0.8 * I[2] * al; for (k = 0; k < 3; k++) T[k] += tq * f[k];
    if (on) { var et = Math.asin(clamp(f[1], -1, 1)) - lies, more = Math.abs(et) - 0.30; if (more > 0) { more = clamp(90 * more * (et < 0 ? -1 : 1) - 12 * dot(S.w, S.R[0]), -60, 60); for (k = 0; k < 3; k++) T[k] += I[0] * more * S.R[0][k]; } }      // (nobody lets it go over its front wheel or its back one)
    if (!on) { var go = Math.hypot(S.vel[0], S.vel[2]), dip = clamp(Math.atan2(S.vel[1], Math.max(go, 1)) * 0.55, -0.45, 0.35), pr = dot(S.w, S.R[0]), en = Math.asin(clamp(f[1], -1, 1)) - dip, ap = clamp(9 * en - (4 + 6 * smooth(0.3, 0.8, Math.abs(en))) * pr, -8 - 30 * smooth(0.3, 0.8, Math.abs(en)), 8 + 30 * smooth(0.3, 0.8, Math.abs(en))); for (k = 0; k < 3; k++) T[k] += I[0] * ap * S.R[0][k]; }      // (its nose goes down with the way it falls)
  }
  function lerp(a, b, k) { return a + (b - a) * k; }

  /* What floats: a cushion that carries it, softly, as high over the ground as it was built, and looks a little ahead. It has nothing to hold on to sideways but the
     lean: it goes round a curve because it lies in it, and slides on a little outwards. inp.height (metres over the ground) makes it fly. */
  function floats(S, V, inp, life, env, dt, vT) {
    var N = Math.max(1, Math.ceil(dt * 120 - 1e-6)), d = dt / N, F = S.fl, t = env.terrain, h0 = V.hover, v0 = S.vel.slice(), lift0 = V.com[1], i, k, w0 = S.h;
    if (!F) F = S.fl = { bank: 0, bv: 0, nose: Math.asin(clamp(S.R[2][1], -1, 1)), nv: 0, om: 0, g: null, gv: 0, slope: 0, side: 0, high: 0, vy: 0, work: 1 };
    var flies = (inp.height || 0) > h0 + 0.3; if (flies !== !!F.flies) { F.flies = flies; F.sinks = !flies; S.events.push({ type: flies ? 'lift' : 'sink', pos: S.pos.slice(), t: S.t }); }
    for (i = 0; i < N; i++) {
      var c = Math.cos(S.h), s = Math.sin(S.h), vf = S.vel[0] * c + S.vel[2] * s, vr = -S.vel[0] * s + S.vel[2] * c, l = 0.42 * V.size[2], b = 0.45 * V.size[0], x = S.pos[0], z = S.pos[2], ahead = 0.30 * vf;
      function at(a, e) { return t(x + a * c - e * s, z + a * s + e * c); }
      // the ground under it and where it will be, the highest counts most, so that it is up before the step is there
      var gf = at(l, 0), gb = at(-l, 0), gm = at(0, 0), far = at(l + ahead, 0), mean = (gf + gb + gm) / 3, top = Math.max(gf, gb, gm, far, at(l + 0.5 * ahead, 0)), G1 = Math.max(mean, top - 0.25 * h0), sl = Math.atan2(gf - gb, 2 * l), si = Math.atan2(at(0, -b) - at(0, b), 2 * b);
      if (F.g == null) F.g = G1; var gw = flies ? 1.6 : 11; F.gv += (gw * gw * (G1 - F.g) - 2 * gw * F.gv) * d; F.g += F.gv * d; F.slope += (sl - F.slope) * ease(flies ? 1 : 8, d); F.side += (si - F.side) * ease(flies ? 1 : 8, d);
      // up and down
      var hop = S.hop, low = 0.55 * h0 * S.low, want = F.g + lift0 - low + (flies ? 0 : 0.7 * l * Math.abs(Math.sin(F.nose - F.slope)) + 0.35 * b * Math.abs(Math.sin(F.bank - F.side))), y = S.pos[1], vy = S.vel[1], ay, gap = y - lift0 - gm; if (hop && hop.t < 0.18) want -= 0.55 * h0 * smooth(0, 0.16, hop.t);
      if (flies) { var vt = clamp(1.5 * (F.g + Math.min(inp.height, V.high) - h0 + lift0 - y), -4.5, 4.5); ay = clamp(3.2 * (vt - vy), -0.9 * G0, 1.3 * G0); }
      else if (F.sinks && gap > 1.4 * h0) ay = clamp(4 * (-clamp(1.7 * (gap - 0.8 * h0), 0.6, 4.5) - vy), -0.9 * G0, 1.8 * G0);      // (from up there it comes down slowly)
      else { F.sinks = false; ay = 46 * (want - y) + 9.2 * (F.gv - vy); ay = clamp(ay, -G0, 2.6 * G0); var thin = smooth(1.5, 2.6, gap / h0 + 1 - 0); ay = lerp(ay, -0.92 * G0, thin); }      // (a cushion pushes, it does not pull; and high up there is none)
      if (hop && hop.t >= 0.18 && hop.t < 0.28) ay = hop.v / 0.10;
      if (!flies) ay += life * 0.25 * Math.sin(2.1 * (S.t + S.at0)) * (1 - smooth(1, 6, Math.abs(vf))); else ay += life * 0.3 * Math.sin(1.1 * (S.t + S.at0));
      // round, and how far it lies in the curve
      var most = Math.tan(V.lock) / V.base, v2 = Math.max(vf * vf, 1e-4), cap = G0 * Math.tan(V.bank) / v2, kap = inp.heading != null ? clamp(1.5 * wrap(inp.heading - S.h) / Math.max(Math.abs(vf), 1.2), -most, most) : clamp(inp.steer || 0, -1, 1) * most; var yr = clamp(vf * clamp(kap, -cap, cap), -2.2, 2.2); if (Math.abs(vf) < 2) yr = lerp(inp.heading != null ? clamp(1.5 * wrap(inp.heading - S.h), -1.3, 1.3) : 1.3 * clamp(inp.steer || 0, -1, 1), yr, smooth(0.3, 2, Math.abs(vf)));
      var idle = 0.10 * clamp(yr, -1, 1) * (1 - smooth(1, 4, Math.abs(vf))), lie = Math.atan(vf * yr / G0) + idle + life * 0.012 * Math.sin(1.3 * (S.t + S.at0) + 2) + (flies ? 0 : F.side * 0.8);
      F.bv += (30 * (lie - F.bank) - 8.8 * F.bv) * d; F.bv = clamp(F.bv, -2.2, 2.2); F.bank += F.bv * d; S.want = clamp(kap, -cap, cap); F.om += (yr - F.om) * ease(lerp(6, 4, smooth(4, 15, Math.abs(vf))), d);
      var af = inp.brake === true ? clamp(-vf / 0.25, -0.85 * G0, 0.85 * G0) : clamp((vT - vf) / 0.45, vT < vf ? -0.55 * G0 : -V.power * G0, V.power * G0), dive = F.slope * (flies ? 0 : 0.9) - 0.20 * clamp(af / G0, -1, 1) - 0.10 * Math.abs(F.bank) + (Math.abs(vf) > 0.5 || flies ? 0.5 * Math.atan2(vy - (flies ? 0 : F.gv), Math.max(Math.abs(vf), 3)) : 0); F.acc = af;
      F.nv += (26 * (dive - F.nose) - 8 * F.nv) * d; F.nose += F.nv * d;
      F.idle = (F.idle || 0) + (idle - (F.idle || 0)) * ease(4, d); var ar = G0 * Math.tan(clamp(F.bank - F.idle - (flies ? 0 : F.side * 0.8), -1.1, 1.1)) * (1 + 0.3 * ay / G0) - vr / (flies ? 1.3 : 0.75); S.vel = [S.vel[0] + (c * af - s * ar) * d, vy + ay * d, S.vel[2] + (s * af + c * ar) * d]; S.h += F.om * d; S.pos = mad(S.pos, S.vel, d);
      // never through the ground
      var least = Math.max(gm, gf - l * Math.sin(F.nose), gb + l * Math.sin(F.nose)) + lift0 - 0.8 * h0; if (S.pos[1] < least) { if (S.vel[1] < -0.6) S.events.push({ type: 'scrape', pos: [x, gm, z], speed: -S.vel[1], t: S.t }); S.pos[1] = least; S.vel[1] = Math.max(S.vel[1], 0); }
      F.high = gap; F.vy = S.vel[1];
    }
    if (F.high > 1.2 * h0 && !flies) { S.off += dt; if (S.was && S.off > 0.06) { S.was = false; S.events.push({ type: 'air', pos: S.pos.slice(), speed: S.vel[1], t: S.t }); } S.fell = Math.min(S.fell || 0, S.vel[1]); } else { if (!S.was) S.events.push({ type: 'land', pos: S.pos.slice(), speed: -(S.fell || 0), t: S.t }); S.was = true; S.off = 0; S.fell = 0; }
    var h1 = facing(S.h), cn = Math.cos(F.nose), nn = Math.sin(F.nose), f3 = [h1[2][0] * cn, nn, h1[2][2] * cn], u3 = [-h1[2][0] * nn, cn, -h1[2][2] * nn], cb = Math.cos(F.bank), sb = Math.sin(F.bank), rt = [-h1[0][0], -h1[0][1], -h1[0][2]], R1 = [[0, 0, 0], [0, 0, 0], f3]; for (k = 0; k < 3; k++) { R1[1][k] = u3[k] * cb + rt[k] * sb; R1[0][k] = -(rt[k] * cb - u3[k] * sb); }
    var om = (S.h - w0) / dt; S.w = [f3[0] * F.bv + h1[0][0] * -F.nv, f3[1] * F.bv - om, f3[2] * F.bv + h1[0][2] * -F.nv]; S.R = R1; S.bar += (clamp(0.9 * F.om / Math.max(1, 0.35 * Math.abs(S.v)) , -0.45, 0.45) - S.bar) * ease(9, dt); F.work = 1 + 0.5 * clamp(F.acc / G0, 0, 1) + (flies ? 0.35 : 0);
    for (k = 0; k < 3; k++) S.acc[k] = (S.vel[k] - v0[k]) / dt; S.brush = (S.brush || 0) + 17 * F.work * dt; told(S, V); S.om = om; riders(S, V, inp, life, dt, env); return S.pose;
  }
  function sumLoad(S) { var s = 0, i; for (i = 0; i < S.wheels.length; i++) s += S.wheels[i].load; return s; }
  function corners(V) { var l = V.lo, h = V.hi, o = []; [l[0], h[0]].forEach(function (x) { [l[1], h[1]].forEach(function (y) { [l[2], (l[2] + h[2]) / 2, h[2]].forEach(function (z) { o.push([x, y, z]); }); }); }); V.wheels.forEach(function (q) { o.push([q.at[0] + 0.5 * q.w * (q.side || 1), q.at[1], q.at[2]], [q.at[0], q.at[1] + q.r, q.at[2]]); if (!q.side) o.push([q.at[0] - 0.5 * q.w, q.at[1], q.at[2]]); }); if (V.turret && V.turret.top) o.push(V.turret.top.slice()); return o; }

  // what rides on it: a turret that looks where it wants while the body shakes, antennas that whip
  function riders(S, V, inp, life, dt, env) {
    var R = S.R, T = S.tur, q = S.look, ty, tp, t = V.turret; if (t) {
      if (S.t > q.next) { q.next = S.t + 1.2 + 3.2 * rnd(S); q.yaw = rnd(S) < 0.35 ? 0 : (2 * rnd(S) - 1) * 1.15; q.pitch = (2 * rnd(S) - 1) * 0.14; }
      var way, eye = add(S.pos, out(R, sub(t.at, V.com))); if (inp.aim) way = unit(sub(inp.aim, eye)); else { var h = S.h + life * q.yaw * (1 - 0.5 * smooth(0.3, 0.8, S.v / V.vmax)) + clamp(0.5 * S.om, -0.5, 0.5), y = life * q.pitch; way = [Math.cos(h) * Math.cos(y), Math.sin(y), Math.sin(h) * Math.cos(y)]; }      // (in the world: so it stays level, and into a curve it looks ahead)
      var b = into(R, way); ty = Math.atan2(b[0], b[2]); tp = clamp(Math.atan2(b[1], Math.hypot(b[0], b[2])), -0.5, 0.9); var dy = wrap(ty - T.yaw), a = clamp(220 * dy - 26 * T.vy, -90, 90); T.vy = clamp(T.vy + a * dt, -5, 5); T.yaw = wrap(T.yaw + T.vy * dt); a = clamp(420 * (tp - T.pitch) - 38 * T.vp, -160, 160); T.vp = clamp(T.vp + a * dt, -6, 6); T.pitch += T.vp * dt;
    }
    V.whips.forEach(function (w, i) {
      var s = S.whips[i], r = out(R, sub(w.at, V.com)), ac = S.acc, al = S.wl ? [(S.w[0] - S.wl[0]) / dt, (S.w[1] - S.wl[1]) / dt, (S.w[2] - S.wl[2]) / dt] : [0, 0, 0]; ac = add(ac, cross(al, r)); var b = into(R, ac), o = 2 * PI * 2.1 / Math.sqrt(Math.max(w.len, 0.05) / 0.5), wind = 0.010 * S.v * Math.abs(S.v) * dot(R[2], S.v > 0.05 ? unit(S.vel) : [0, 0, 0]);
      for (var k = 0; k < 2; k++) { var push = (k ? b[2] : b[0]) / w.len, aa = -o * o * (s[k] + (k ? wind : 0) + life * 0.006 * Math.sin((3.1 + k) * (S.t + S.at0) + 5 * i)) - 2 * 0.085 * o * s[k + 2] - 0.8 * clamp(push, -120, 120); s[k + 2] = clamp(s[k + 2] + aa * dt, -25, 25); s[k] = clamp(s[k] + s[k + 2] * dt, -1.1, 1.1); }
    }); S.wl = S.w.slice();
  }

  /* Several of them: each is taken as a line with rounded ends, as long and as broad as it stands on the ground. Where two of
     them would be in one place they push each other off, each by its weight, and where they touch decides how they turn. */
  function apart(list, dt) {
    function line(q) { var V = q.V, r = 0.5 * Math.max(V.track + (V.wheels[0] ? V.wheels[0].w : 0), V.size[0]), l = Math.max(0, 0.5 * Math.max(V.base + 2 * V.r, V.size[2]) - r), c = [q.S.pos[0], q.S.pos[2]], f = [Math.cos(q.S.h), Math.sin(q.S.h)]; return { r: r, l: l, c: c, f: f }; }
    function near(p, L) { var s = clamp((p[0] - L.c[0]) * L.f[0] + (p[1] - L.c[1]) * L.f[1], -L.l, L.l); return [L.c[0] + s * L.f[0], L.c[1] + s * L.f[1]]; }
    var A = list.map(line), i, j; for (i = 0; i < list.length; i++) for (j = i + 1; j < list.length; j++) {
      var a = A[i], b = A[j], far = Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]); if (far > a.l + a.r + b.l + b.r || Math.abs(list[i].S.pos[1] - list[j].S.pos[1]) > 0.5 * (list[i].V.hi[1] + list[j].V.hi[1])) continue;
      // the nearest points of two short lines: from one to the other and back, from both ends and the middle
      var best = null; [-1, 0, 1].forEach(function (e) { var p = [a.c[0] + e * a.l * a.f[0], a.c[1] + e * a.l * a.f[1]], q, k; for (k = 0; k < 4; k++) { q = near(p, b); p = near(q, a); } var d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d - 1e-6) best = { d: d, p: p, q: q }; });
      var deep = a.r + b.r - best.d; if (deep <= 0) continue; var n = best.d > 1e-6 ? [(best.p[0] - best.q[0]) / best.d, (best.p[1] - best.q[1]) / best.d] : far > 1e-6 ? [(a.c[0] - b.c[0]) / far, (a.c[1] - b.c[1]) / far] : [1, 0], at = [best.q[0] + n[0] * (b.r - 0.5 * deep), best.q[1] + n[1] * (b.r - 0.5 * deep)];
      var Si = list[i].S, Sj = list[j].S, Vi = list[i].V, Vj = list[j].V, ri = [at[0] - Si.pos[0], 0, at[1] - Si.pos[2]], rj = [at[0] - Sj.pos[0], 0, at[1] - Sj.pos[2]], vi = add(Si.vel, cross(Si.w, ri)), vj = add(Sj.vel, cross(Sj.w, rj)), vn = (vi[0] - vj[0]) * n[0] + (vi[2] - vj[2]) * n[1], m = 1 / (1 / Vi.mass + 1 / Vj.mass), J = m * Math.max(0, Math.min(0.35 * deep / dt, 1.5 * Math.sqrt(G0 * Vi.r)) - vn - (vn < 0 ? 0.1 * vn : 0)), v = [J * n[0], 0, J * n[1]], w = [-v[0], 0, -v[2]];
      Si.vel = mad(Si.vel, v, 1 / Vi.mass); Sj.vel = mad(Sj.vel, w, 1 / Vj.mass); Si.w = mad(Si.w, spun(Vi, Si.R, cross(ri, v)), 0.6); Sj.w = mad(Sj.w, spun(Vj, Sj.R, cross(rj, w)), 0.6); Si.wheels.concat(Sj.wheels).forEach(function (q) { q.hold = null; });
      if (vn < -0.4 * Math.sqrt(G0 * Vi.r) * 0.5 && (Si.bumped == null || Si.t - Si.bumped > 0.3)) { Si.bumped = Si.t; Si.events.push({ type: 'bump', pos: [at[0], Si.pos[1], at[1]], speed: -vn, t: Si.t }); }
    }
  }

  // ------------------------------------------------------------------ models
  function mul4(a, b) { var o = new Array(16), c, r; for (c = 0; c < 4; c++) for (r = 0; r < 4; r++) o[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]; return o; }
  function move4(v) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1]; }
  // a turn by a about the axis k through p
  function turn4(k, a, p) { var c = Math.cos(a), s = Math.sin(a), t = 1 - c, x = k[0], y = k[1], z = k[2], m = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]; for (var i = 0; i < 3; i++) m[12 + i] = p[i] - (m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2]); return m; }
  function to4(a, b, p) { var d = clamp(dot(a, b), -1, 1), x = cross(a, b), l = len(x); return l < 1e-7 ? turn4([1, 0, 0], d < 0 ? PI : 0, p) : turn4([x[0] / l, x[1] / l, x[2] / l], Math.atan2(l, d), p); }
  function at4(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; }

  return function (G) {
    function bare(s) { return String(s || '').replace(/^.*[:|]/, ''); }
    function sideOf(s) { return /(^|[a-z_. -])(L|left)(?=[\d_. -]|$)|^left/i.test(s) && /(^|[^a-z])l(?=[\d_. -]|$)|left|[a-z]L(?=[\d_. -]|$)/i.test(s) && !/[a-z]R(?=\d|_|$)|right/i.test(s) ? 1 : /[a-z]R(?=[\d_. -]|$)|right|(^|[_. -])r(?=[\d_. -]|$)/i.test(s) ? -1 : 0; }
    // what of a name says where it belongs: its side and number, without what it is called
    function place2(s) { return s.replace(/wheel|hub|knuckle|link|arm|shock|spring|damper|coil|rod|piston|top|upper|lower|susp(ension)?|strut|axle|tyre|tire/gi, '').replace(/[_. -]/g, '').toLowerCase(); }

    function open(src) {
      var g = src && src.nodes ? src : G.read(src), n = g.nodes, rest = G.worldOf(g), names = n.map(function (q) { return bare(q.name); }), wh = [], ex = g.json.asset && g.json.asset.extras && g.json.asset.extras.clio || {}, own = ex.vehicle || {}; n.forEach(function (q, i) { if (/wheel/i.test(names[i]) && !/wheelbarrow|well|arch|steering|_end$/i.test(names[i])) wh.push(i); });
      // (a wheel's own parts may be called wheel, too: only the first of a line counts)
      function above(i, l) { for (var a = n[i].parent; a >= 0; a = n[a].parent) if (l.indexOf(a) >= 0) return a; return -1; } wh = wh.filter(function (i) { return above(i, wh) < 0; }); var floats = !wh.length && (own.hover > 0 ? own.hover : names.some(function (s) { return /^(hover|repulsor|cushion)/i.test(s); }) ? 0.35 : 0); if (!wh.length && !floats) return null;
      function pos(i) { return [rest[i][12], rest[i][13], rest[i][14]]; }
      // whose skin is what: every corner by the bone that holds it most, and by the node itself where there is no skin
      var skin = {}, all = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; function put(i, x, y, z) { (skin[i] = skin[i] || []).push(x, y, z); [x, y, z].forEach(function (v, k) { if (v < all[0][k]) all[0][k] = v; if (v > all[1][k]) all[1][k] = v; }); }
      n.forEach(function (q, i) { if (q.mesh == null) return; (g.json.meshes[q.mesh].primitives || []).forEach(function (p) { if (p.attributes.POSITION == null) return; var P = g.array(p.attributes.POSITION), k, c = P.length / 3, every = Math.max(1, Math.floor(c / 60000)); if (q.skin != null && p.attributes.JOINTS_0 != null) { var J = g.array(p.attributes.JOINTS_0), W = g.array(p.attributes.WEIGHTS_0), js = g.json.skins[q.skin].joints, ib = g.json.skins[q.skin].inverseBindMatrices != null ? g.array(g.json.skins[q.skin].inverseBindMatrices) : null, M = js.map(function (j, e) { return ib ? mul4(rest[j], Array.prototype.slice.call(ib, 16 * e, 16 * e + 16)) : rest[j]; }); for (k = 0; k < c; k += every) { var b = 0; for (var e = 1; e < 4; e++) if (W[4 * k + e] > W[4 * k + b]) b = e; var v = at4(M[J[4 * k + b]], [P[3 * k], P[3 * k + 1], P[3 * k + 2]]); put(js[J[4 * k + b]], v[0], v[1], v[2]); } } else for (k = 0; k < c; k += every) { var u = at4(rest[i], [P[3 * k], P[3 * k + 1], P[3 * k + 2]]); put(i, u[0], u[1], u[2]); } }); });
      function under(i) { var o = []; n.forEach(function (q, e) { for (var a = e; a >= 0; a = n[a].parent) if (a === i) { if (skin[e]) o = o.concat(skin[e]); break; } }); return o; }
      if (!(all[1][1] > all[0][1])) return null; var ground = floats ? own.hover > 0 ? Math.min(0, all[0][1]) : all[0][1] - floats : all[0][1], wheels = wh.map(function (i) {
        var p = pos(i), v = under(i), r = 0, a = 1e9, b = -1e9, k; if (v.length > 20) { var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3], v[k]); hi[k % 3] = Math.max(hi[k % 3], v[k]); } var mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]; r = 0.5 * Math.max(hi[1] - lo[1], hi[2] - lo[2]); a = lo[0]; b = hi[0]; p = mid; } else { r = Math.max(p[1] - ground, 1e-3); a = p[0] - 0.3 * r; b = p[0] + 0.3 * r; }
        return { i: i, at: p, r: r, w: b - a, name: names[i], key: place2(names[i]), side: p[0] > 0.1 * r ? 1 : p[0] < -0.1 * r ? -1 : 0 };
      }); wheels.sort(function (x, y) { return y.at[2] - x.at[2] || y.at[0] - x.at[0]; });
      // the body: what the wheels hang on in the end
      var ofWheel = {}, hull = -1, chain = {}, fork = null, body0 = names.indexOf('Body'); function line(i) { var l = []; for (var a = n[i].parent; a >= 0; a = n[a].parent) l.push(a); return l; } wheels.forEach(function (w) { var l = line(w.i); hull = null; chain[w.i] = l; }); hull = floats ? body0 >= 0 ? body0 : g.json.skins && g.json.skins[0] ? g.json.skins[0].joints[0] : 0 : chain[wheels[0].i].filter(function (a) { return wheels.every(function (w) { return chain[w.i].indexOf(a) >= 0; }); })[0]; if (hull == null) hull = -1;
      // it has to stand: on three wheels at least, and not all in a line; or on two in a line, which is steered so that it does not fall
      function far(k) { var v = wheels.map(function (w) { return w.at[k]; }); return Math.max.apply(null, v) - Math.min.apply(null, v); } var inLine = wheels.length === 2 && far(2) > wheels[0].r && far(0) < 0.3 * wheels[0].r; if (!floats && !inLine && (wheels.length < 3 || far(2) < 0.5 * wheels[0].r || far(0) < 0.5 * wheels[0].r)) return null;
      wheels.forEach(function (w) { var l = chain[w.i], k = l.indexOf(hull); w.line = (k < 0 ? l : l.slice(0, k)).reverse(); ofWheel[w.i] = true; });
      // its springs: a part on the body whose name belongs to this wheel, and the rod that comes to meet it from the arm
      function mine(w, re, on) { return n.map(function (_, i) { return i; }).filter(function (i) { return re.test(names[i]) && !/_end$/.test(names[i]) && place2(names[i]) === w.key && on(i); })[0]; }
      function top(i) { return i === hull || n[i].parent === hull; }
      wheels.forEach(function (w) { var onBody = function (i) { return n[i].parent === hull; }, onArm = function (i) { return w.line.indexOf(n[i].parent) >= 0; }; w.shock = mine(w, /shock|spring|damper|coil|strut/i, onBody); w.rod = mine(w, /rod|piston/i, onArm); w.top = mine(w, /^(top|upper)/i, onBody); if (inLine && w === wheels[0] && w.line.length) { var f0 = w.line[0], ph = pos(f0), sl = w.line.length > 1 ? pos(w.line[w.line.length - 1]) : w.at, ax = len(sub(ph, sl)) > 0.2 * w.r ? unit(sub(ph, sl)) : len(sub(ph, w.at)) > 0.2 * w.r ? unit(sub(ph, w.at)) : [0, 1, 0]; if (ax[1] < 0.3) ax = [0, 1, 0]; fork = { i: f0, at: ph, way: ax, slide: w.line.slice(1) }; w.fork = true; return; } if (w.line.length >= 2) { w.link = w.line[0]; w.hub = w.line[w.line.length - 1]; } else if (w.line.length === 1) { if (len(sub(pos(w.line[0]), w.at)) > 0.5 * w.r) w.link = w.line[0]; else w.hub = w.line[0]; } });
      // the box of the body: all skin that is not on a wheel or on what it hangs on
      var hangs = {}; n.forEach(function (_, i) { for (var a = i; a >= 0; a = n[a].parent) if (ofWheel[a] || wheels.some(function (w) { return w.line.indexOf(a) >= 0 || w.shock === a || w.top === a; })) { hangs[i] = true; break; } });
      var tur = null, whips = [], brush = []; n.forEach(function (q, i) { if (hangs[i]) return; if (tur == null && /^(turret|gimbal|neck_?1?|mast|head|tower)/i.test(names[i]) && !/_end$/i.test(names[i])) tur = i; if (/brush|rotor|fan$|propeller/i.test(names[i]) && !/_end$/i.test(names[i])) brush.push(i); });
      function below(i, a) { for (var b = i; b >= 0; b = n[b].parent) if (b === a) return true; return false; }
      var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; Object.keys(skin).forEach(function (i) { if (hangs[i] || tur != null && below(+i, tur) || /antenna|aerial|whip|brush/i.test(names[i])) return; var v = skin[i]; for (var k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3], v[k]); hi[k % 3] = Math.max(hi[k % 3], v[k]); } });
      if (!fork) n.forEach(function (q, i) { if (!fork && /^(bars|handle_?bars?|steering|fork)/i.test(names[i]) && !/_end$/i.test(names[i])) { var e = (q.children || []).map(pos)[0]; fork = { i: i, at: pos(i), way: e && e[1] > pos(i)[1] + 0.02 ? unit(sub(e, pos(i))) : [0, 0.87, -0.5], slide: [] }; } });
      if (!(hi[0] > lo[0])) { lo = [-1, 1, -1].map(function (s, k) { return k === 1 ? wheels[0].r : s * 0.5; }); hi = [0.5, 2.5 * wheels[0].r, 0.5]; }
      // antennas: lines of bones, or one of them
      n.forEach(function (q, i) { if (!/antenna|aerial|whip/i.test(names[i]) || /_end$/i.test(names[i]) || q.parent >= 0 && /antenna|aerial|whip/i.test(names[q.parent])) return; var l = [i], a = i, e; for (;;) { var k = n.map(function (_, j) { return j; }).filter(function (j) { return n[j].parent === a; })[0]; if (k == null) break; a = k; if (!/_end$/i.test(names[k])) l.push(k); } e = pos(a); var v = under(i), len2 = len(sub(e, pos(i))); for (var j = 0; j < v.length; j += 3) len2 = Math.max(len2, len(sub([v[j], v[j + 1], v[j + 2]], pos(i)))); whips.push({ bones: l, at: pos(i), len: Math.max(len2, 0.05) }); });
      var head = null; if (tur != null) { n.forEach(function (q, i) { if (head == null && i !== tur && below(i, tur) && /^(head|camera|cam|gun|eye|sight|pitch)/i.test(names[i]) && !/_end$/i.test(names[i])) head = i; }); var vt = under(tur), th = pos(tur)[1]; for (var k2 = 1; k2 < vt.length; k2 += 3) th = Math.max(th, vt[k2]); }
      var zs = wheels.map(function (w) { return w.at[2]; }), zf = Math.max.apply(null, zs), zr = Math.min.apply(null, zs), says = own.steer || 'front', r = floats || wheels[0].r, arms = wheels.some(function (w) { return w.link != null; }), many = zf - zr > 0.5 * r;
      // where somebody sits on it: as the file says, or on top of its back half, with his hands at what stands highest and widest in front
      var spots = null; if (inLine || floats) { var wb = floats ? 0.7 * (hi[2] - lo[2]) : zf - zr, mz = floats ? (hi[2] + lo[2]) / 2 : (zf + zr) / 2, top = ground, gripAt = null; Object.keys(skin).forEach(function (i) { var v = skin[i], k, turns = fork && below(+i, fork.i); for (k = 0; k < v.length; k += 3) { if (!hangs[i] && !turns && Math.abs(v[k]) < 0.12 * wb && Math.abs(v[k + 2] - mz + 0.14 * wb) < 0.08 * wb) top = Math.max(top, v[k + 1]); if (turns && v[k + 1] > fork.at[1] - 0.05 * wb && v[k] > 0.1 * wb && (!gripAt || v[k] > gripAt[0])) gripAt = [v[k], v[k + 1], v[k + 2]]; } }); var st = top > ground + 0.2 * wb ? top - ground : 0.56 * wb; spots = { seat: [0, st, mz - 0.14 * wb], bars: gripAt ? [0.86 * gripAt[0], gripAt[1] - ground, gripAt[2]] : [0.23 * wb, st + 0.15 * wb, mz + 0.22 * wb], pegs: [0.15 * wb, st - 0.33 * wb, mz - 0.08 * wb] }; if (own.rider) ['seat', 'bars', 'pegs'].forEach(function (k) { if (own.rider[k]) spots[k] = own.rider[k]; }); spots.fork = fork ? { at: [fork.at[0], fork.at[1] - ground, fork.at[2]], way: fork.way } : null; }
      var V = vehicle({ id: 'vehicle', hover: floats || 0, bank: own.bank, rider: spots, high: own.high, com: inLine ? own.com || [0, Math.max(0.78 * spots.seat[1], 2 * r), (zf + zr) / 2 - 0.02 * (zf - zr)] : undefined, wheels: wheels.map(function (w) { var f = (w.at[2] - (zf + zr) / 2) / Math.max(zf - zr, 1e-6) * 2; return { at: [w.at[0], w.at[1] - ground, w.at[2]], r: w.r, w: w.w, drive: own.drive === 'front' ? +(f > 0.3) : own.drive === 'rear' ? +(f < -0.3) : 1, steer: !many || says === 'none' ? 0 : says === 'all' ? f : f > 0.35 ? 1 : 0 }; }), lo: [lo[0], lo[1] - ground, lo[2]], hi: [hi[0], hi[1] - ground, hi[2]], mass: own.mass, vmax: own.speed, up: own.up || (inLine ? 0.38 : arms ? 0.36 : 0.16) * r, down: own.down || (inLine ? 0.22 : arms ? 0.34 : 0.15) * r, lock: own.lock ? own.lock * PI / 180 : 0,
        grip: own.grip, soft: own.soft, turret: tur == null ? null : { at: [pos(tur)[0], pos(tur)[1] - ground, pos(tur)[2]], top: [pos(tur)[0], th - ground, pos(tur)[2]] }, whips: whips.map(function (w) { return { at: [w.at[0], w.at[1] - ground, w.at[2]], len: w.len }; }) });
      if (says === 'all') V.pivotAll = true;
      var lies = {}; brush.forEach(function (j) { var v = under(j), y = 1e9, k; for (k = 1; k < v.length; k += 3) y = Math.min(y, v[k]); lies[j] = y - ground < 0.25 * r; });

      /* Where every node is: each is carried as it was at rest by the nearest above it that moves by itself. All of that in the body's own space. */
      function world(S, scale) {
        var s = scale || 1, D = {}, i, W = new Array(n.length), A = S.R, o = sub(S.pos, out(A, [V.com[0], V.com[1] + ground, V.com[2]])), B = [A[0][0] * s, A[0][1] * s, A[0][2] * s, 0, A[1][0] * s, A[1][1] * s, A[1][2] * s, 0, A[2][0] * s, A[2][1] * s, A[2][2] * s, 0, o[0] * s, o[1] * s, o[2] * s, 1];
        wheels.forEach(function (w, e) {
          var q = S.wheels[e], t = q.t, d = [0, t, 0], L = null, H; if (w.fork) { var Fk = turn4(fork.way, -q.turn, fork.at), Sl = mul4(Fk, move4([fork.way[0] * t / fork.way[1], t, fork.way[2] * t / fork.way[1]])); D[fork.i] = Fk; fork.slide.forEach(function (j) { D[j] = Sl; }); D[w.i] = mul4(fork.slide.length ? Sl : mul4(Fk, move4([0, t, 0])), turn4([1, 0, 0], q.spin, w.at)); return; } var hub = w.hub != null ? pos(w.hub) : w.at; if (w.link != null) { var p = pos(w.link), a = sub(hub, p), fl = Math.hypot(a[0], a[2]), l = Math.hypot(fl, a[1]), y = clamp(a[1] + t, -0.98 * l, 0.98 * l), k = fl > 1e-6 ? [-a[2] / fl, 0, a[0] / fl] : [0, 0, 1], ang = Math.atan2(y, Math.sqrt(l * l - y * y)) - Math.atan2(a[1], fl); L = turn4(k, ang, p); var h2 = at4(L, hub); d = sub(h2, hub); D[w.link] = L; w.line.forEach(function (j) { if (j !== w.link && j !== w.hub) D[j] = L; }); }
          H = mul4(move4(d), turn4([0, 1, 0], -q.turn, hub)); if (w.hub != null) D[w.hub] = H; D[w.i] = mul4(H, turn4([1, 0, 0], q.spin, w.at));
          if (w.top != null) { var pt = pos(w.top), e0 = sub(add(hub, [0, 2 * (pt[1] - (w.link != null ? pos(w.link)[1] : pt[1] - 0.1 * w.r)) * 0.5, 0]), pt), e1 = add(e0, d); D[w.top] = to4(unit(e0), unit(e1), pt); }
          if (w.shock != null) { var a0 = pos(w.shock), low = w.rod != null ? pos(w.rod) : hub, b1 = at4(w.rod != null && L ? L : H, low), d0 = unit(sub(low, a0)), d1 = unit(sub(b1, a0)); D[w.shock] = to4(d0, d1, a0); if (w.rod != null) D[w.rod] = mul4(move4(sub(b1, low)), to4(d0, d1, low)); }
        });
        if (fork && !D[fork.i]) D[fork.i] = turn4(fork.way, -(S.bar || 0), fork.at);
        if (tur != null) { var pt2 = pos(tur), Y = turn4([0, 1, 0], S.tur.yaw, pt2), ph = head != null ? pos(head) : pt2, X = turn4([1, 0, 0], -S.tur.pitch, ph); if (head != null) { D[tur] = Y; D[head] = mul4(Y, X); } else D[tur] = mul4(Y, X); }
        whips.forEach(function (w, e) { var s2 = S.whips[e], m = w.bones.length, M = null; w.bones.forEach(function (j) { var q = turn4([1, 0, 0], s2[1] / m, pos(j)), x = turn4([0, 0, 1], -s2[0] / m, pos(j)); M = M ? mul4(M, mul4(q, x)) : mul4(q, x); D[j] = M; }); var b0 = w.bones[0], up = n[b0].parent; while (up >= 0 && !D[up]) up = n[up].parent; if (up >= 0) { var Du = D[up]; w.bones.forEach(function (j) { D[j] = mul4(Du, D[j]); }); } });
        brush.forEach(function (j) { var p3 = pos(j), sd = p3[0] > 0.01 ? 1 : p3[0] < -0.01 ? -1 : 1; D[j] = turn4([0, 1, 0], -sd * (S.brush || 0), p3); if (lies[j]) { var up3 = 0, sum3 = 0; wheels.forEach(function (w, e) { var k3 = 1 / (Math.pow(w.at[0] - p3[0], 2) + Math.pow(w.at[2] - p3[2], 2) + 1e-4); up3 += k3 * S.wheels[e].t; sum3 += k3; }); D[j][13] += clamp(up3 / sum3, -0.5 * V.r, 0.5 * V.r); } });      // (the front of each sweeps inwards; what lies on the ground goes up as the body sinks)
        for (i = 0; i < n.length; i++) { var a3 = i; while (a3 >= 0 && !D[a3]) a3 = n[a3].parent; W[i] = mul4(B, a3 >= 0 ? mul4(D[a3], rest[i]) : rest[i]); } return W;
      }
      return { glb: g, nodes: n, vehicle: V, wheels: wheels, hull: hull, turret: tur, head: head, whips: whips, brush: brush, fork: fork, sound: own.sound || null, world: world, rest: rest, ground: ground, height: all[1][1] - ground, lo: all[0], hi: all[1] };
    }

    // ------------------------------------------------------------------ clips
    /* Driven on a ground of its own until every round is like the one before, and that round written down. In place, heading the way
       the file does: it is the engine that carries it on, by the speed that the clip names. */
    var CLIPS = ['idle', 'drive', 'rough', 'left', 'right', 'jump'];
    function record(m, o) {
      o = o || {}; var V = m.vehicle, fps = o.fps || 24, r = V.r, turn = 2 * PI * r, P = 4 * turn, out2 = [], flat = { terrain: function () { return 0; } };
      // rough ground that comes again after four turns of a wheel
      var rough = { terrain: function (x, z) { var a = 2 * PI * x / P, b = 1.9 * z / V.track; return r * (0.10 * Math.sin(3 * a + b) + 0.075 * Math.sin(5 * a - 2.1 * b + 1) + 0.05 * Math.sin(8 * a + 3.3 * b + 2)); } };
      function still(S) { var a = PI / 2 - S.h, c = Math.cos(a), s = Math.sin(a); function q(v) { return [c * v[0] - s * v[2], v[1], s * v[0] + c * v[2]]; } var n = q([S.pos[0] - S.px, S.pos[1], S.pos[2] - S.pz]); return { pos: n, R: S.R.map(q), wheels: S.wheels.map(function (w) { return { t: w.t, turn: w.turn, spin: w.spin }; }), tur: { yaw: S.tur.yaw, pitch: S.tur.pitch }, whips: S.whips.map(function (w) { return w.slice(); }), brush: S.brush || 0 }; }
      // what its turret looks at: about, and back again by the end of the round
      function eyes(S, t, T, much) { var a = 2 * PI * t / T, h = S.h + much * (0.75 * Math.sin(a) + 0.35 * Math.sin(2 * a + 0.6)), y = 0.08 * much * Math.sin(2 * a); return [S.pos[0] + 50 * Math.cos(h), S.pos[1] + 50 * y, S.pos[2] + 50 * Math.sin(h)]; }
      // the wheels have to stand as they did at the start: what is missing to a whole turn is shared out over the round
      function whole(fr, last, k) { ['spin'].concat(fr[0].brush != null ? ['brush'] : []).forEach(function (w) { (w === 'spin' ? fr[0].wheels : [0]).forEach(function (_, e) { function at(f) { return w === 'spin' ? f.wheels[e] : f; } var a = at(fr[0])[w], d = at(last)[w] - a, n = Math.round(d / (2 * PI)) * 2 * PI, x; fr.forEach(function (f, i) { x = at(f)[w] - a; at(f)[w] = a + x + (n - d) * i / k; }); }); }); return fr; }
      function round(name, env, T, go, life) {      // one round of T seconds, after enough of them
        var n = Math.max(8, Math.round(T * fps)), dt = T / n, S = create(V, env, { h: 0 }), i, fr = [], warm = Math.ceil(Math.max(6, 2 * T) / T) * n; for (i = 0; i < warm + n; i++) { if (i >= warm) fr.push(still(S)); var q = go(S); q.aim = eyes(S, S.t, T, life); step(S, V, q, { life: 0 }, env, dt); } var C = { name: name, loop: true, duration: T, speed: 0, frames: whole(fr, still(S), n), at: { v: S.v, om: S.om } }; return C;
      }
      (o.clips || CLIPS).forEach(function (name) {
        var v = o.speed || Math.min(0.35 * V.vmax, V.hover ? 1e9 : 0.75 * r * fps), C, T; if (name === 'idle') C = round(name, flat, 6, function () { return { speed: 0 }; }, 1);
        else if (name === 'drive') { C = round(name, flat, 2 * turn / v, function () { return { speed: v, heading: 0 }; }, 0.12); C.speed = v; }
        else if (name === 'rough') {      // how long a round takes there is found by driving one
          var w = Math.min(v, 2.2 * Math.sqrt(G0 * r)), S = create(V, rough, { h: 0 }), at = [], k = 0; T = P / w; for (k = 0; k < 2 && T; k++) { S = create(V, rough, { h: 0 }); at = []; var dt = T / Math.max(8, Math.round(T * fps)); while (at.length < 6 && S.t < 60 * T) { var x = S.px; step(S, V, { speed: w, heading: 0 }, { life: 0 }, rough, dt); if (Math.floor(S.px / P) > Math.floor(x / P)) at.push(S.t - dt * (S.px - P * Math.floor(S.px / P)) / Math.max(S.px - x, 1e-9)); } if (at.length === 6) T = (at[5] - at[2]) / 3; }
          C = round(name, rough, T, function () { return { speed: w, heading: 0 }; }, 0.12); C.speed = P / T;
        } else if (name === 'left' || name === 'right') {      // as many turns of the wheels as come out nearly whole for the inner and the outer ones
          var side = name === 'left' ? -0.6 : 0.6, S1 = create(V, flat, {}), a0, best = 9, n2, rate; if (V.hover) { C = round(name, flat, 3, function () { return { speed: 0.6 * v, steer: side * 0.4 }; }, 0.12); C.speed = C.at.v; C.turn = -C.at.om; out2.push(C); return; } for (k = 0; k < 400; k++) step(S1, V, { speed: 0.6 * v, steer: side }, { life: 0 }, flat, 1 / 60); rate = S1.wheels.map(function (q) { return Math.abs(q.rate) / (2 * PI); }); a0 = Math.max.apply(null, rate); for (k = 2; k <= 10; k++) { var off = 0.012 * k; rate.forEach(function (q) { var t = q * k / a0; off = Math.max(off, 0.012 * k + Math.abs(t - Math.round(t)) / Math.max(t, 0.5)); }); if (off < best) { best = off; n2 = k; } }
          C = round(name, flat, n2 / a0, function () { return { speed: 0.6 * v, steer: side }; }, 0.12); C.speed = S1.v; C.turn = -S1.om;
        } else if (name === 'jump') {
          var S3 = create(V, flat, {}), d3 = 1 / fps, f3 = [], rest3; for (k = 0; k < 2 * fps; k++) step(S3, V, { aim: [S3.pos[0] + 50, S3.pos[1], 0] }, { life: 0 }, flat, d3); for (k = 0; k < 4 * fps; k++) { f3.push(still(S3)); step(S3, V, { jump: k === 0, aim: [S3.pos[0] + 50, 0.5, 0] }, { life: 0 }, flat, d3); var m3 = Math.abs(S3.vel[1]) + Math.abs(S3.w[0]) + Math.abs(S3.w[2]); rest3 = m3 < 0.02 && S3.off === 0 ? (rest3 || 0) + 1 : 0; if (k > fps && rest3 > 4) break; } f3.push(still(S3)); C = { name: name, loop: false, duration: (f3.length - 1) * d3, speed: 0, frames: f3 };
        } else return; out2.push(C);
      }); return out2;
    }
    function bake(m, clips, o) {
      o = o || {}; var g = m.glb, n = m.nodes, json = JSON.parse(JSON.stringify(g.json, function (k, v) { return k === 'cache' ? undefined : v; })), parts = [g.bin], size = g.bin.length, rest = m.rest; json.animations = o.keep && json.animations || [];
      if (o.keep) json.animations = json.animations.filter(function (a) { return !clips.some(function (c) { return c.name === a.name; }); });
      function local(W, i) { var p = n[i].parent; return G.split(p < 0 ? W[i] : G.mul(G.inv(W[p]), W[i])); }
      function put(arr, type, lo, hi) { while (size % 4) { parts.push(new Uint8Array(1)); size++; } var u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: u.length }); parts.push(u); size += u.length; var a = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: arr.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type: type }; if (lo) { a.min = lo; a.max = hi; } json.accessors.push(a); return json.accessors.length - 1; }
      var base = n.map(function (_, i) { return local(rest, i); }), set = {};
      clips.forEach(function (c) {
        var fr = c.loop ? c.frames.concat([c.frames[0]]) : c.frames, k = fr.length, an = { name: c.name, channels: [], samplers: [] }, tm = new Float32Array(k), ti, L; for (var i = 0; i < k; i++) tm[i] = c.duration * i / (k - 1); ti = put(tm, 'SCALAR', [0], [tm[k - 1]]); L = fr.map(function (S) { var W = m.world(S, 1); return n.map(function (_, i) { return local(W, i); }); });
        n.forEach(function (q, i) {
          if (q.skin != null) return;      // (what is skinned follows its bones alone)
          var r = new Float32Array(4 * k), t = new Float32Array(3 * k), dr = 0, dt = 0, e, a; for (e = 0; e < k; e++) { var l = L[e][i], b = base[i], s = 1; if (e && l.r[0] * r[4 * e - 4] + l.r[1] * r[4 * e - 3] + l.r[2] * r[4 * e - 2] + l.r[3] * r[4 * e - 1] < 0) s = -1; for (a = 0; a < 4; a++) r[4 * e + a] = s * l.r[a]; for (a = 0; a < 3; a++) { t[3 * e + a] = l.t[a]; dt = Math.max(dt, Math.abs(l.t[a] - b.t[a])); } dr = Math.max(dr, 1 - Math.abs(l.r[0] * b.r[0] + l.r[1] * b.r[1] + l.r[2] * b.r[2] + l.r[3] * b.r[3])); }
          if (dr < 1e-9 && dt < 1e-5 * (1 + m.height)) return; set[i] = true; if (dr >= 1e-9) { an.samplers.push({ input: ti, output: put(r, 'VEC4'), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: i, path: 'rotation' } }); } if (dt >= 1e-5 * (1 + m.height)) { an.samplers.push({ input: ti, output: put(t, 'VEC3'), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: i, path: 'translation' } }); }
        });
        an.extras = { loop: !!c.loop, speed: c.speed || 0, frames: c.frames.length }; if (c.turn) an.extras.turn = c.turn; if (c.name === 'rough') an.extras.uneven = true; if (c.name === 'jump') an.extras.jumps = true; if (an.channels.length) json.animations.push(an);
      });
      Object.keys(set).forEach(function (i) { var q = json.nodes[i], l = base[i]; delete q.matrix; q.translation = l.t; q.rotation = l.r; q.scale = l.s; });
      var bin = new Uint8Array(size), at = 0; parts.forEach(function (p) { bin.set(p, at); at += p.length; }); json.buffers = json.buffers && json.buffers.length ? json.buffers : [{}]; json.buffers[0] = { byteLength: size }; if (!json.animations.length) delete json.animations; return G.write(json, bin);
    }
    return { vehicle: vehicle, create: create, place: place, step: step, setSeed: setSeed, apart: apart, open: open, meet: meet, record: record, bake: bake };
  };
});
