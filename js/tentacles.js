// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - a body of tentacles
   Creatures that are nothing but arms round something soft. Nobody tells the body where to go: it goes only where its arms take
   it. An arm is shot out, holds on to what it meets - the ground, a wall, a beam, a thing, somebody - and then shortens and pulls,
   or lengthens and pushes. What all of them together can give is worked out at every step (so much each, along its own length and
   no other way), and where that is too little the body hangs, swings, falls or is thrown, and its speed stays with it.

     var T = ClioTentacles(ClioGlb), m = T.open(ClioGlb.read(bytes));      // null if it has no arms (bones called Tentacle1_1, Tentacle1_2 ...)
     var S = T.create(m.character, env, { x, z, h });  T.setSeed(S, 7);
     every frame:  T.step(S, m.character, { speed, steer, ... }, style, env, dt);  m.world(S)      // a matrix for each bone

     env.terrain(x, z)     the height of the ground
     env.holds(p, far)     what else there is to hold on to near p: [{ a, b, r }, ...], rods from a to b (may be left out)
     env.items             things it may take: [{ p, v, r, m, wide (what the other arms keep off, if it is not r) }]; they are moved here. With `pulled: function (at, force, h)` something
                           else moves it (somebody who falls: js/fall.js), and p is where it is held. Where there are several of these creatures,
                           `env.keeps` names the one whose step moves what nobody holds
     inp   speed m/s, steer (to the right, rad/s), to: [x, y, z] a place to go to, hunt: the item it wants (its number, or true: the nearest),
           let: lets go of what it has, toss: throws it, leap: true, heading: where to, in place of steer, push: [N s] a blow, calm: 0..1, high: how high it carries itself (1), show: whether one that is buried
           puts its arms out though there is nothing to catch, swallow: it pulls what it has down under the ground
     V.style   'crawl'   creeps on its belly, every arm for itself, no beat in it and no front: it goes sideways as well as ahead
               'haul'    shoots arms far ahead and flings itself after them; swings where there is something above it, leaps where not
               'stilt'   stands high on bundles of arms, which are set down in turn
               'tumble'  rolls over its own arms like a wheel without a rim, always falling forwards
               'ooze'    flows: a tongue of it goes ahead, holds, and the rest is drawn in after it, in slow beats
               'lurk'    stays where it grew, sways, and strikes at what comes near
               'buried'  its body is not seen at all: arms come up through the ground round its prey, feel for it, and drag it down
     S.events  { type: 'shoot' | 'grip' | 'letgo' | 'miss' | 'catch' | 'toss' | 'land' | 'leap' | 'emerge' | 'sink' | 'tap', arm, pos, hard, what }
     S.pose    { at, arms: [{ p: [[x, y, z] ...], r: [...], how }] }

     V.limits  where its arms may go, if the file says so (asset.extras.limits) or `character` is told: how far the base of each may turn from the way it grew, and the parts
               of the body they keep out of. `T.open(bytes, { limits: false })` leaves them as free as without

   Arms keep their volume: what gets longer gets thinner. All sizes in metres, kilograms and seconds. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioTentacles = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G0 = 9.81, PI = Math.PI, Y = [0, 1, 0], H = 1 / 120;
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function dist(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); }
  function unit(a, or) { var l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : or || [0, 1, 0]; }
  function off(a, n) { return mad(a, n, -dot(a, n)); }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function ease(k, h) { return 1 - Math.exp(-k * h); }
  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function rnd(S) { S.seed = (S.seed * 16807) % 2147483647; return S.seed / 2147483647; }
  function ball(S) { for (;;) { var v = [2 * rnd(S) - 1, 2 * rnd(S) - 1, 2 * rnd(S) - 1], l = len(v); if (l > 0.05 && l < 1) return mul(v, 1 / l); } }
  // rows of R: the body's left, up, forward in the world; a place in the body (x left, y up, z forward) goes out with body()
  function body(R, v) { return [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]]; }
  function home(R, v) { return [dot(R[0], v), dot(R[1], v), dot(R[2], v)]; }
  function turnRows(R, w) { var a = len(w); if (a < 1e-9) return R; var k = mul(w, 1 / a), c = Math.cos(a), s = Math.sin(a), T = R.map(function (v) { var d = dot(k, v) * (1 - c), q = cross(k, v); return [v[0] * c + q[0] * s + k[0] * d, v[1] * c + q[1] * s + k[1] * d, v[2] * c + q[2] * s + k[2] * d]; }); T[1] = unit(off(T[1], T[2])); T[0] = cross(T[1], T[2]); return T; }
  function facing(h) { return [[Math.sin(h), 0, -Math.cos(h)], [0, 1, 0], [Math.cos(h), 0, Math.sin(h)]]; }

  /* What makes one go unlike another. All lengths are in arms (V.L), or, where it says so, in bodies (V.r).
       h: how high the body is carried, in bodies above the ground, or `tall`: in arms; grip: at least, and at the most of all arms, that hold at once;
       near, far: how far off an arm takes hold; own: how much it goes where it grows, against where the body wants to go;
       age: how long it holds, from - to (s); sends: how many go out at once; rest: how long between two goes of one arm (s);
       dart: how fast an arm flies, in its own lengths a second; way: 'bend' (a bend runs along it to its tip, as with an octopus),
       'dart' (straight, as with a squid), 'whip' (from behind, over the top); acc: how hard it may speed up (g); lift: what share of its weight its arms carry of themselves;
       firm: how stiff the body is; drag: what rubs it on the ground; nerve: how unsteady all this is; loose: what arms do that hold nothing: 'feel', 'trail', 'sway', 'up' */
  var STYLES = {
    crawl:  { h: 0.72, grip: [4, 0.62], near: 0.35, far: 0.95, own: 0.75, age: [0.5, 2.0], sends: 1.4, rest: [0.15, 0.9], dart: 3.2, way: 'bend', acc: 0.45, lift: 0.8, firm: 0.5, drag: 0.35, nerve: 0.45, loose: 'feel', vmax: 1.6, upright: 1 },
    haul:   { h: 1.6, grip: [2, 0.40], near: 0.7, far: 2.1, own: 0.15, age: [0.25, 0.9], sends: 3.2, rest: [0.05, 0.30], dart: 7.5, way: 'dart', acc: 2.2, lift: 0.62, firm: 0.35, drag: 0.25, nerve: 0.7, loose: 'trail', vmax: 9, upright: 0, bounds: 1 },
    stilt:  { tall: 0.62, grip: [3, 0.9], near: 0.5, far: 1.25, own: 0.5, age: [0.4, 9], sends: 1, rest: [0.02, 0.10], dart: 3.4, way: 'bend', acc: 0.55, lift: 1, firm: 0.8, drag: 0.5, nerve: 0.25, loose: 'sway', vmax: 3.2, upright: 1, bundle: 3 },
    tumble: { h: 1.9, grip: [3, 0.55], near: 0.35, far: 1.15, own: 1, age: [0.1, 0.9], sends: 3, rest: [0.02, 0.06], dart: 7, way: 'dart', acc: 0.9, lift: 1, firm: 0.9, drag: 0.5, nerve: 0.2, loose: 'star', vmax: 4.5, upright: 0, rolls: 1 },
    ooze:   { h: 0.50, grip: [5, 0.55], near: 0.3, far: 1.05, own: 0.30, age: [0.9, 2.6], sends: 2, rest: [0.2, 1.1], dart: 1.7, way: 'bend', acc: 0.30, lift: 0.45, firm: 0.06, drag: 0.30, nerve: 0.35, loose: 'feel', vmax: 0.7, upright: 1, beats: 2.6 },
    lurk:   { h: 1.0, grip: [0, 0], near: 0.3, far: 1.0, own: 1, age: [1, 3], sends: 0, rest: [0.3, 1], dart: 8, way: 'dart', acc: 0, lift: 0, firm: 0.7, drag: 1, nerve: 0.4, loose: 'up', vmax: 0, upright: 1, fixed: 1 },
    buried: { h: -1.5, grip: [0, 0], near: 0.2, far: 1.1, own: 1, age: [1, 3], sends: 0, rest: [0.4, 1.4], dart: 6.5, way: 'whip', acc: 0, lift: 0, firm: 1, drag: 1, nerve: 0.5, loose: 'up', vmax: 1.5, upright: 1, under: 1 }
  };

  // ------------------------------------------------------------------ what it is made of
  /* V: { style, mass, r (the body's radius), L (an arm's length at rest), arms: [{ at, dir, len, r: [root, tip], nose (its under side) }], lumps: [{ at, r }], stretch: how many times as long an arm can get, strong: what one arm can pull, in weights of the whole } */
  function character(o) {
    o = o || {}; var n = o.arms && !Array.isArray(o.arms) ? o.arms : 12, r = o.r || 0.32, L = o.L || 1.5, arms = Array.isArray(o.arms) ? o.arms : spread(n, o.spread || 'ball').map(function (d) { return { at: mul(d, 0.8 * r), dir: d, len: L, r: [o.thick || 0.06, o.tip || 0.012] }; }), V = { style: STYLES[o.style] ? o.style : 'crawl', r: r, arms: arms, mass: o.mass || Math.round(1000 * (4.19 * r * r * r + arms.reduce(function (a, q) { return a + PI * q.len * (q.r[0] * q.r[0] + q.r[0] * q.r[1] + q.r[1] * q.r[1]) / 3; }, 0))), lumps: o.lumps || [] };
    V.L = arms.length ? arms.reduce(function (a, q) { return a + q.len; }, 0) / arms.length : L; if (!V.lumps.length) [[0, 0, 0.5], [0, 0, -0.5], [0.45, 0, 0], [-0.45, 0, 0], [0, 0.42, 0], [0, -0.38, 0]].forEach(function (q) { V.lumps.push({ at: mul(q, r), r: 0.62 * r }); });
    V.kind = 'tentacles'; V.id = o.id || 'tentacles'; V.human = false; V.legs = []; V.mount = { type: 'none' }; V.stretch = o.stretch || 2.3; V.strong = o.strong || clamp(3.2 / Math.sqrt(Math.max(arms.length, 1)), 0.5, 1.6); V.n = o.n || 12; V.vmax = o.speed || STYLES[V.style].vmax; V.firm = o.firm; V.nerve = o.nerve; V.bundle = o.bundle; V.limits = o.limits ? limits(o.limits, V) : null; return V;
  }
  // n ways out of a ball, evenly (a spiral), or in a ring, a crown, or all below
  function spread(n, how) {
    var D = [], i, g = PI * (3 - Math.sqrt(5)); for (i = 0; i < n; i++) {
      var a = g * i, y = 1 - 2 * (i + 0.5) / n; if (how === 'ring') { a = 2 * PI * (i + 0.5) / n; y = i % 2 ? -0.30 : -0.05; } else if (how === 'under') y = lerp(0.15, -0.95, (i + 0.5) / n); else if (how === 'crown') y = lerp(0.95, 0.25, (i + 0.5) / n); else if (how === 'skirt') y = lerp(0.45, -0.75, (i + 0.5) / n);
      var q = Math.sqrt(Math.max(0, 1 - y * y)); D.push([q * Math.sin(a), y, q * Math.cos(a)]); } return D;
  }

  function create(V, env, o) {
    o = o || {}; var Q = STYLES[V.style], x = o.x || 0, z = o.z || 0, h = o.h || 0, g = env.terrain(x, z), y = Q.under ? g - 1.2 * V.r : g + (Q.tall ? Q.tall * V.L : Math.max(Q.h, 0.8) * V.r), S = { mode: 'tentacles', h: h, om: 0, v: 0, px: x, py: y, pz: z, pos: [x, y, z], vel: [0, 0, 0], R: facing(h), w: [0, 0, 0], t: 0, seed: 7, left: 0, events: [], need: [0, 0, 0], beat: 0, leap: null, lumps: null, arms: null, want: [0, 0, 0], held: null, hunger: 0, calm: 0, turnAt: 0, wander: [0, 0, 0] };
    S.lumps = V.lumps.map(function (l) { var p = add(S.pos, body(S.R, l.at)); return { p: p, v: [0, 0, 0], on: false }; });
    S.arms = V.arms.map(function (a, i) { var q = add(S.pos, body(S.R, a.at)), d = body(S.R, a.dir), n = V.n, s = { m: 'free', t: 0, rest: 0, age: 1, L: 0.55 * a.len, u: 0, A: null, N: Y, P: [], Q: [], i: i, ph: 2.399 * i, want: null, tip: null, item: -1, way: Q.way, root: null, group: 0, hide: !!Q.under, swell: -1, lay: 0 }, k; for (k = 0; k <= n; k++) { var p = mad(q, d, 0.55 * a.len * k / n); if (!Q.under) p[1] = Math.max(p[1], env.terrain(p[0], p[2]) + 0.02); s.P.push(p); s.Q.push(p.slice()); } return s; });
    var b = V.bundle || Q.bundle; if (b) bundle(S, V, b); setSeed(S, o.seed || 7); S.arms.forEach(function (a) { a.root = rootOf(S, V, a); }); if (!Q.fixed && !Q.under) stand(S, V, Q, env); S.way = [Math.cos(h), 0, Math.sin(h)]; for (var e9 = 0; e9 < 30; e9++) S.arms.forEach(function (a) { rope(S, V, Q, a, env, H); });      // (every arm comes to lie as it would)
    pose(S, V, env); return S;
  }
  function setSeed(S, k) { S.seed = 1 + (Math.abs(Math.round(k * 7919)) % 2147483000); S.arms.forEach(function (a, i) { a.ph = 6.283 * rnd(S); a.rest = 0.5 * rnd(S) * (1 + 0.1 * i); a.age = 0.5 + rnd(S); }); }
  // from the beginning some of it holds on
  function stand(S, V, Q, env) {
    function put(a, p) { a.m = 'grip'; a.ld = null; a.t = 0.2; a.lay = 1; a.age = 0.3 + 1.2 * rnd(S); a.A = p; a.N = normal(env, p[0], p[2]); a.L = Math.max(0.3 * V.arms[a.i].len, dist(a.root, p) * 1.1); for (var k = 0; k <= V.n; k++) { a.P[k] = mix(a.root, p, k / V.n); a.Q[k] = a.P[k].slice(); } }
    if (S.legs && Q.bundle) { S.way = [Math.cos(S.h), 0, Math.sin(S.h)]; S.legs.forEach(function (l, i) { var p = spot(S, V, l, env, 0); l.on = true; l.A = p; l.N = normal(env, p[0], p[2]); l.arms.forEach(function (k, j) { put(S.arms[k], beside(V, p, i, j, env)); }); }); return; }
    S.arms.forEach(function (a) { var d = body(S.R, V.arms[a.i].dir), g = env.terrain(a.root[0], a.root[2]), y = a.root[1] - g, l, x, z; if (d[1] > -0.15) return; l = Math.min(y / -d[1], 0.9 * V.arms[a.i].len); x = a.root[0] + d[0] * l; z = a.root[2] + d[2] * l; if (Q.rolls) { x = S.pos[0] + d[0] * y * 1.2; z = S.pos[2] + d[2] * y * 1.2; } put(a, [x, env.terrain(x, z), z]); });
  }
  function beside(V, p, i, j, env) { var e = 2.1 * j + i, q = [p[0] + 0.05 * V.L * Math.cos(e), 0, p[2] + 0.05 * V.L * Math.sin(e)]; q[1] = env.terrain(q[0], q[2]); return q; }
  // where a leg would like to stand, seen from where the body will be: nearer in while it is still getting up
  function spot(S, V, l, env, T) {
    var tall = S.pos[1] - env.terrain(S.pos[0], S.pos[2]), R = 0.50 * V.L * clamp(tall / (0.62 * V.L), 0.35, 1), a = Math.atan2(S.R[2][2], S.R[2][0]) - l.a, lead = T ? T * 0.5 + 0.22 : 0, x = S.pos[0] + R * Math.cos(a) + S.want[0] * lead + 0.25 * S.vel[0] * T, z = S.pos[2] + R * Math.sin(a) + S.want[2] * lead + 0.25 * S.vel[2] * T; return [x, env.terrain(x, z), z];
  }
  // arms that go together, b to a leg: those that grow next to each other
  function bundle(S, V, b) {
    var n = V.arms.length, legs = clamp(Math.floor((n - 2) / b), 3, 6), up = []; if (legs === 5) legs = 4;      // (five fall more often than four: where two next to each other have to go, three on one side are left)
    V.arms.forEach(function (a, i) { up.push({ i: i, a: Math.atan2(a.dir[0], a.dir[2]), y: a.dir[1] }); }); up.sort(function (p, q) { return p.y - q.y; }); S.legs = []; for (var k = 0; k < legs; k++) S.legs.push({ A: null, N: Y, on: false, t: 0, a: 2 * PI * (k + 0.5) / legs, arms: [] });
    up.slice(0, Math.min(n, legs * b)).sort(function (p, q) { return p.a - q.a; }).forEach(function (q, j) { var k = Math.min(legs - 1, Math.floor(j / b)); S.arms[q.i].group = k + 1; S.legs[k].arms.push(q.i); }); S.legs.forEach(function (l) { var s = 0, c = 0; l.arms.forEach(function (i) { s += V.arms[i].dir[0]; c += V.arms[i].dir[2]; }); l.a = Math.atan2(s, c); }); S.turn = 0;
  }

  // ------------------------------------------------------------------ what there is round it
  function normal(env, x, z) { var e = 0.06, a = env.terrain(x + e, z) - env.terrain(x - e, z), b = env.terrain(x, z + e) - env.terrain(x, z - e); return unit([-a, 2 * e, -b]); }
  function onRod(c, p) { var d = sub(c.b, c.a), l = dot(d, d), t = l > 1e-9 ? clamp(dot(sub(p, c.a), d) / l, 0, 1) : 0, q = mad(c.a, d, t), n = unit(sub(p, q)); return { p: mad(q, n, c.r), n: n, t: t, axis: unit(d), c: c }; }
  // out of the ground and of what stands about: p is moved, and says whether it touched
  function outOf(p, r, env, rods) {
    var g = env.terrain(p[0], p[2]) + r, on = null; if (p[1] < g) { on = normal(env, p[0], p[2]); p[1] = g; } if (rods) for (var i = 0; i < rods.length; i++) { var c = rods[i], d = sub(c.b, c.a), l = dot(d, d), t = l > 1e-9 ? clamp(dot(sub(p, c.a), d) / l, 0, 1) : 0, q = mad(c.a, d, t), e = sub(p, q), m = len(e); if (m < c.r + r && m > 1e-6) { on = mul(e, 1 / m); p[0] = q[0] + on[0] * (c.r + r); p[1] = q[1] + on[1] * (c.r + r); p[2] = q[2] + on[2] * (c.r + r); } } return on;
  }

  // a place for arm a to take hold of: looked for along `way` from its root; the best of a handful, or null
  function seek(S, V, Q, a, way, env, lo, hi, pull) {
    var q = a.root, A = V.arms[a.i], best = null, bs = -1e9, k, many = 9, reach = A.len, rods = S.rods;
    function judge(p, n, kind, rod) {
      var d = sub(p, q), l = len(d); if (l < lo * reach || l > hi * reach || V.limits && aside(S, V, a, p) > 1.6) return; var u = mul(d, 1 / l), s = 1.3 * dot(u, way) + 0.35 * (1 - Math.abs(l / reach - 0.5 * (lo + hi))); if (pull) s += 0.9 * dot(u, pull);
      // not where others hold, not through the body, and rather on what faces it
      S.arms.forEach(function (b) { if (b !== a && (b.m === 'grip' || b.m === 'shoot') && b.A) { var e = dist(b.A, p) / (0.30 * reach); if (e < 1) s -= 0.55 * (1 - e); } }); s -= 0.5 * Math.max(0, dot(u, n)); if (dot(u, body(S.R, A.dir)) < -0.35) s -= 0.5; s += 0.30 * (Q.nerve || 0) * (rnd(S) - 0.5); if (rod) s += 0.35;
      if (s > bs) { bs = s; best = { p: p, n: n, kind: kind, rod: rod || null }; }
    }
    for (k = 0; k < many; k++) {
      var f = k ? 0.55 : 0, w = unit(mad(way, ball(S), f)), l = reach * lerp(lo, hi, k ? 0.25 + 0.7 * rnd(S) : 0.7), e = Math.hypot(w[0], w[2]), x = q[0] + w[0] * l, z = q[2] + w[2] * l; if (e < 0.12) { x += 0.2 * reach * (rnd(S) - 0.5); z += 0.2 * reach * (rnd(S) - 0.5); }
      var g = env.terrain(x, z); judge([x, g, z], normal(env, x, z), 'ground'); if (rods) rods.forEach(function (c) { var o = onRod(c, mad(q, w, l)); judge(o.p, o.n, 'rod', o); });
    }
    return bs > -0.6 ? best : null;
  }

  // ------------------------------------------------------------------ an arm is told something
  function say(S, type, a, pos, hard, what) { S.events.push({ type: type, arm: a ? a.i : -1, pos: (pos || (a && a.P[a.P.length - 1]) || S.pos).slice(), hard: hard || 1, what: what || '' }); }
  function shoot(S, V, Q, a, to, n, o) {
    o = o || {}; var A = V.arms[a.i], tip = a.P[V.n], l = Math.max(dist(a.root, to), 0.3 * A.len); a.m = 'shoot'; a.t = 0; a.was = a.bow = null; a.A = to.slice(); a.N = n || Y; a.from = tip.slice(); a.L0 = a.L; a.T = clamp((0.35 * dist(tip, to) + 0.65 * l) / ((o.dart || Q.dart) * A.len), o.strike ? 0.07 : Math.max(0.10, dist(tip, to) / (24 * Math.sqrt(A.len / 1.5))), 0.9); a.way = o.way || Q.way; a.item = o.item == null ? -1 : o.item; a.rod = o.rod || null; a.side = rnd(S) < 0.5 ? -1 : 1; a.lob = (a.way === 'dart' ? 0.05 : a.way === 'whip' ? 0.45 : 0.22) * l * (0.6 + 0.8 * rnd(S)); say(S, 'shoot', a, a.root, l / a.T, o.item == null ? '' : 'prey');
  }
  function letGo(S, V, Q, a, snap) { if (a.m === 'grip' || a.m === 'hold') say(S, 'letgo', a, a.A, Math.abs(a.u) / (V.mass * G0) + 0.2, a.m === 'hold' ? 'prey' : ''); a.m = 'free'; a.t = 0; a.u = 0; a.A = null; a.item = -1; a.rod = null; a.snap = snap == null ? 1 : snap; a.rest = lerp(Q.rest[0], Q.rest[1], rnd(S)); a.lay = 0; }

  // ------------------------------------------------------------------ one step
  function step(S, V, inp, st, env, dt) { inp = inp || {}; if (!(dt > 0)) { pose(S, V, env); return S.pose; } S.left += Math.min(dt, 0.1); var n = 0; if (inp.push && !STYLES[V.style].fixed && !STYLES[V.style].under) S.lumps.forEach(function (l) { l.v = mad(l.v, inp.push, 1 / V.mass); }); while (S.left > H * 0.5 && n < 14) { sub1(S, V, inp, env, H); S.left -= H; n++; } pose(S, V, env); return S.pose; }

  function sub1(S, V, inp, env, h) {
    var Q = STYLES[V.style], nerve = V.nerve == null ? Q.nerve : V.nerve, M = V.mass, i, k, n = V.n, a; S.t += h; S.calm += (clamp(inp.calm || 0, 0, 1) - S.calm) * ease(4, h); S.rods = env.holds ? env.holds(S.pos, V.L * Math.min(V.stretch, Q.far + 0.4)) : null; if (S.rods && !S.rods.length) S.rods = null;
    // ---- where it wants to go
    var sp = clamp(inp.speed || 0, 0, V.vmax * 1.2); if (inp.to) { var td = [inp.to[0] - S.pos[0], 0, inp.to[2] - S.pos[2]], tl = len(td), tw = Math.atan2(td[2], td[0]); S.h += clamp(wrap(tw - S.h), -3 * h, 3 * h); sp = Math.min(inp.speed == null ? V.vmax : sp, 1.5 * Math.max(0, tl - (inp.near || 0.5 * V.L))); } else if (inp.heading != null) S.h += clamp(wrap(inp.heading - S.h), -2.5 * h, 2.5 * h); else S.h += (inp.steer || 0) * h; S.om = inp.steer || 0;
    // it never goes quite evenly: a slow wandering of its will, and, the more nerve, spells in which it holds still and bursts after them
    S.turnAt -= h; if (S.turnAt < 0) { S.turnAt = lerp(0.35, 1.6, rnd(S) * rnd(S)); S.mood = rnd(S); S.wander = mul(ball(S), nerve); } var burst = Q.fixed || Q.under ? 1 : lerp(1, S.mood < 0.22 ? 0.25 : S.mood > 0.75 ? 1.45 : 1, nerve * (1 - S.calm)); S.burst = (S.burst == null ? 1 : S.burst) + (burst - (S.burst == null ? 1 : S.burst)) * ease(7, h);
    var way = [Math.cos(S.h), 0, Math.sin(S.h)]; if (Q.beats) { S.beat += h / Q.beats * (0.6 + 0.6 * clamp(sp / V.vmax, 0, 1)); var bt = S.beat % 1; S.flow = smooth(0, 0.18, bt) * (1 - smooth(0.42, 0.62, bt)); } else S.flow = 1;
    var go = sp * S.burst * (Q.beats ? 0.25 + 1.9 * S.flow : 1), side = [-way[2], 0, way[0]], want = mad(mul(way, go), side, 0.22 * sp * S.wander[0]); if (S.rods) want = past(S, V, want); S.want = mix(S.want, want, ease(6, h)); S.way = way;
    arms(S, V, Q, inp, env, h, sp); if (Q.fixed || Q.under) still(S, V, Q, inp, env, h, sp); else forces(S, V, Q, inp, env, h, sp);
    for (i = 0; i < S.arms.length; i++) { rope(S, V, Q, S.arms[i], env, h); if (V.limits) confine(S, V, S.arms[i], env); turnOver(S, V, S.arms[i], env, h); } things(S, V, Q, inp, env, h);
    S.px = S.pos[0]; S.py = S.pos[1]; S.pz = S.pos[2]; S.v = Math.hypot(S.vel[0], S.vel[2]); S.y = S.pos[1];
  }
  // round what stands in its way, on the side on which it is already
  function past(S, V, want) {
    var v = len(want); if (v < 0.05) return want; var u = mul(want, 1 / v), sd = [-u[2], 0, u[0]], far = 0.5 * V.L + 0.35 * v, by = 0; S.rods.forEach(function (c) { var n = unit(sub(c.b, c.a)); if (n[1] < 0.5) return; var t = clamp((S.pos[1] - c.a[1]) / (c.b[1] - c.a[1]), 0, 1), q = sub(mix(c.a, c.b, t), S.pos), al = dot(q, u), ac = dot(q, sd), need = c.r + 1.25 * V.r; if (al < -0.1 || al > far || Math.abs(ac) > need) return; by += (ac > 0 ? -1 : 1) * (1 - Math.abs(ac) / need) * (1 - Math.max(0, al) / far); }); by = clamp(1.6 * by, -1.2, 1.2); return mul(unit(mad(u, sd, by)), v);
  }
  function rootOf(S, V, a) { var A = V.arms[a.i]; if (a.out) return a.out; var p = add(S.pos, body(S.R, A.at)), L = S.lumps, i, w = 0, d = [0, 0, 0]; if (!L) return p;      // with the lump of the body it grows from
    for (i = 0; i < L.length; i++) { var g = V.lumps[i], e = dist(g.at, A.at) / V.r, q = 1 / (0.04 + e * e * e), want = add(S.pos, body(S.R, g.at)); w += q; d[0] += q * (L[i].p[0] - want[0]); d[1] += q * (L[i].p[1] - want[1]); d[2] += q * (L[i].p[2] - want[2]); } return mad(p, d, 1 / w); }

  // ------------------------------------------------------------------ which arm does what
  function arms(S, V, Q, inp, env, h, sp) {
    var i, a, A, n = V.n, held = 0, flying = 0, free = [], all = S.arms.length, L = V.L, up = S.pos[1] - env.terrain(S.pos[0], S.pos[2]), spd = len(S.vel), moving = clamp(sp / (0.25 * V.vmax + 1e-6), 0, 1), nerve = V.nerve == null ? Q.nerve : V.nerve;
    for (i = 0; i < all; i++) { a = S.arms[i]; a.t += h; a.root = rootOf(S, V, a); if (a.m === 'grip') held++; else if (a.m === 'shoot' && a.item < 0) flying++; }
    for (i = 0; i < all; i++) {
      a = S.arms[i]; A = V.arms[i]; if (a.m === 'shoot') {
        if (a.item >= 0 && env.items && env.items[a.item]) { var it = env.items[a.item], lead = Math.max(0, a.T - a.t), to = mad(it.p, it.v || [0, 0, 0], 0.7 * lead); a.A = mix(a.A, mad(to, unit(sub(a.root, to)), 0.6 * it.r), ease(16, h)); }
        if (a.t >= a.T) land(S, V, Q, a, env); continue;
      }
      if (a.m === 'grip') {
        if (a.rod && a.rod.c.v) a.A = mad(a.A, a.rod.c.v, h); var d = sub(a.A, a.root), l = len(d), u = mul(d, 1 / (l || 1)), ahead = dot(u, S.way), drop = false, most = Math.min(V.stretch, Q.far * 1.25) * A.len, plenty = held > Q.grip[0]; if (a.group && Q.bundle) { if (!S.legs[a.group - 1].on) drop = true; else if (l > V.stretch * A.len) drop = true; }
        else if (S.leap && S.leap.air) drop = a.t > 0.02; else { if (l > most) drop = true; else if (a.t > a.age && plenty) drop = moving > 0.1 || a.t > 3 * a.age; else if (plenty && moving > 0.2 && a.t > 0.12 && ahead < -0.25 && a.u > -0.05 * V.mass * G0 && l > 0.8 * A.len) drop = true; else if (plenty && l < 0.16 * A.len && a.u >= 0 && a.t > 0.15) drop = true;
          // one that swings lets go when it has swung through and goes upwards
          if (Q.bounds && a.rod && a.t > 0.18 && ahead < -0.15 && S.vel[1] > 0.15 * spd) drop = true; if (Q.rolls && a.t > 0.06) { var b = Math.atan2(-dot(d, S.way), -d[1]); if (b > (held > 4 && dot(S.vel, S.way) > 1.05 * len(S.want) ? 0.45 : 0.75) || dot(d, S.way) < -0.55 * A.len) drop = true; } }
        if (V.limits && aside(S, V, a, a.A) > 1.9) drop = true; if (drop) { letGo(S, V, Q, a); held--; } continue;
      }
      if (a.m === 'hold') { if (V.limits && aside(S, V, a, a.A) > 1.9) letGo(S, V, Q, a); continue; } if (a.m === 'free') { a.rest -= h; if (a.rest <= 0 && !a.hide && (!a.group || !Q.bundle)) free.push(a); }
    }
    if (Q.rolls) {      // a wheel without a rim: each spoke is set down where the rim would touch
      var hi = Math.max(0.5 * V.r, up), sd = [-S.way[2], 0, S.way[0]]; free.forEach(function (b) { var d = body(S.R, V.arms[b.i].dir), an = Math.atan2(dot(d, S.way), -d[1]), s = dot(d, sd); if (an < 0.05 || an > 1.05 + Math.min(0.7, 0.10 * S.v / hi) || Math.abs(s) > 0.72) return; var go = mad(mad(S.pos, S.way, hi * an + 0.10 * dot(S.vel, S.way)), sd, s * 1.3 * hi), to = [go[0], env.terrain(go[0], go[2]), go[2]]; if (dist(to, b.root) > 1.3 * V.arms[b.i].len) return; b.age = 9; shoot(S, V, Q, b, to, normal(env, to[0], to[2])); b.T = Math.min(b.T, 0.10 - 0.004 * Math.min(S.v, 8)); }); }
    S.held1 = held; if (Q.under) { buried(S, V, Q, inp, env, h); hunt(S, V, Q, inp, env, h); return; } hunt(S, V, Q, inp, env, h); if (Q.fixed) return; if (Q.bundle) { stilts(S, V, Q, env, h, sp); }
    // ---- a leap: drawn together, all at once, and away
    leaps(S, V, Q, inp, env, h, sp, up, held); if (S.leap && S.leap.air && S.leap.t < 0.16 || Q.rolls) return;
    // ---- sending out: as many as it lacks, or as it likes to have under way
    var most = Math.round(Q.grip[1] * all), lack = Math.max(0, Math.round(lerp(Math.max(Q.grip[0], 0.6 * most), most, moving)) - held - flying), chance = S.leap && S.leap.air ? 60 : lack * (3 + 5 * moving) * (1 + nerve * (S.burst - 1)) * (held < Q.grip[0] ? 3 : 1); S.send = Math.min((S.send || 0) + chance * h, Q.sends); free = free.filter(function (q) { return q.m === 'free'; });
    while (S.send >= 1 && flying < Math.max(1, Math.ceil(Q.sends * (1 + all / 14))) && free.length) {
      S.send -= 1; var need = unit(S.need, [0, 0, 0]), g = S.way, w; // the one that grows that way best, or, with no front to it, any
      var low = mad(mul(g, 0.9 * moving), Y, S.rods ? 0.25 : -0.55), bi = -1, bs = -9; for (i = 0; i < free.length; i++) { var dr = body(S.R, V.arms[free[i].i].dir), s; s = (1 - Q.own) * dot(dr, unit(low)) + 0.5 * dot(dr, need) - 0.25 * Math.max(0, dr[1]) * (S.rods ? 0 : 1) + (0.4 + nerve) * (rnd(S) - 0.5); if (s > bs) { bs = s; bi = i; } } if (bi < 0 || bs < -2) break;
      a = free.splice(bi, 1)[0]; A = V.arms[a.i]; dr = body(S.R, A.dir); w = unit(add(add(mul(dr, Q.own), mul(g, (1 - Q.own) * (0.25 + moving) + 0.35 * moving)), mad([0, 0, 0], Y, S.rods && Q.bounds ? clamp(0.25 + 1.1 * (1.25 * V.L * (inp.high || 1) - up) / V.L, -0.6, 0.9) : S.rods ? 0.1 : -0.35)));
      if (S.leap && S.leap.air) w = unit(mad(mul(S.vel, 1 / Math.max(spd, 1)), Y, -0.8)); var far = Q.far * (Q.bounds ? 0.55 + 0.45 * moving : 1), hit = seek(S, V, Q, a, w, env, Q.near, Math.min(far, V.stretch * 0.95), need); if (!hit) { a.rest = 0.05; continue; } a.age = lerp(Q.age[0], Q.age[1], rnd(S)) * (1.3 - 0.5 * moving); shoot(S, V, Q, a, hit.p, hit.n, { rod: hit.rod }); flying++;
    }
  }
  // it arrives: it holds, or it has missed
  function land(S, V, Q, a, env) {
    var A = V.arms[a.i], n = V.n; if (a.item >= 0) {
      var it = env.items && env.items[a.item]; if (it && !it.gone && !(it.by && it.by !== S) && dist(a.P[n], it.p) < 1.35 * it.r + 0.14 * A.len + 0.03) { a.m = 'hold'; a.t = 0; a.lay = 0; a.ax = null; a.u = 0; a.turn = 6.283 * rnd(S); it.by = S; S.held = a.item; S.took = S.took == null ? S.t : S.took; say(S, 'catch', a, it.p, 1, it.kind || 'item'); return; }
      say(S, 'miss', a, a.P[n], 1); a.item = -1; var g = env.terrain(a.A[0], a.A[2]); a.missed = S.t; if (a.P[n][1] - g > 0.25 * A.len || Q.fixed || Q.under) { letGo(S, V, Q, a); return; } a.A = [a.P[n][0], g, a.P[n][2]]; a.N = normal(env, a.A[0], a.A[2]); a.age = 0.35;
    }
    a.m = 'grip'; a.t = 0; a.u = 0; a.lay = 0; a.ld = null; if (a.rod && a.rod.c) { var o = onRod(a.rod.c, a.A); a.A = o.p; a.N = o.n; a.rod = o; } say(S, 'grip', a, a.A, len(sub(a.P[n], a.Q[n])) / H, a.rod ? 'rod' : 'ground');
  }

  // ---- legs made of several arms, set down in turn: one is lifted when it has been left behind, never two that stand next to each other
  function stilts(S, V, Q, env, h, sp) {
    var legs = S.legs, n = legs.length, i, l, y = S.pos[1] - env.terrain(S.pos[0], S.pos[2]), T = clamp((0.42 - 0.07 * sp) * (n < 5 ? 0.8 : n < 6 ? 0.72 : 1), 0.14, 0.42), worst = -1, ws = 0.24 * V.L, up = legs.filter(function (q) { return !q.on; }).length;
    for (i = 0; i < n; i++) { l = legs[i]; l.t += h; var p = spot(S, V, l, env, T); if (!l.on) { if (l.t > (l.wait || 0) && !l.sent) { l.sent = true; l.A = p; l.N = normal(env, p[0], p[2]); l.arms.forEach(function (k, j) { var b = S.arms[k]; if (b.m !== 'free') return; shoot(S, V, Q, b, beside(V, p, i, j, env), l.N); b.T = T * (0.85 + 0.12 * j); b.lob = 0.16 * V.L; }); } if (l.sent && l.arms.some(function (k) { return S.arms[k].m === 'grip'; }) && l.t > T * 0.9) { l.on = true; l.t = 0; } else if (l.sent && l.t > 2 * T + 0.3) { l.sent = false; l.t = 0; l.wait = 0; } continue; }
      var e2 = Math.hypot(p[0] - l.A[0], p[2] - l.A[2]), nb = !legs[(i + 1) % n].on || !legs[(i + n - 1) % n].on, far = dist(l.A, S.pos) > 1.12 * V.L ? 1 : 0; if ((!nb || far) && e2 * (1 + 0.15 * Math.sin(7 * i + S.turn)) + 0.5 * far > ws && l.t > 0.12) { ws = e2 + 0.5 * far; worst = i; } }
    if (worst >= 0 && up < (n < 6 || sp < 0.3 * V.vmax || len(S.need) > 0.4 && y > 0.5 * V.L * Q.tall ? 1 : 2)) { l = legs[worst]; l.on = false; l.sent = false; l.t = 0; l.wait = 0.02 + 0.05 * rnd(S) * (1 - S.calm); S.turn += 1; l.arms.forEach(function (k) { if (S.arms[k].m === 'grip') letGo(S, V, Q, S.arms[k], 0.4); }); }
  }

  // ---- thrown by its own arms
  function leaps(S, V, Q, inp, env, h, sp, up, held) {
    var l = S.leap, hop = inp.leap || Q.bounds && !S.rods && sp > 0.25 * V.vmax; if (!l) { S.rested = (S.rested || 0) + h; if (hop && held >= 2 && S.rested > (inp.leap ? 0.1 : 0.10)) { l = S.leap = { t: 0, air: false, from: S.pos[1] }; var nn = 0, most = Math.ceil(0.5 * S.arms.length); S.arms.forEach(function (a) { var d = body(S.R, V.arms[a.i].dir), e = Math.hypot(d[0], d[2]) || 1, f, x, z; if (a.m === 'hold' || nn >= most || a.m === 'grip' && dist(a.A, S.pos) < 0.75 * V.L) return; f = 0.30 * V.L * (0.7 + 0.6 * rnd(S)) / e; x = S.pos[0] + d[0] * f + 0.24 * S.vel[0]; z = S.pos[2] + d[2] * f + 0.24 * S.vel[2]; if (a.m === 'grip') letGo(S, V, Q, a); shoot(S, V, Q, a, [x, env.terrain(x, z), z], normal(env, x, z)); a.T = 0.07 + 0.05 * rnd(S); nn++; }); } if (!l) return; } l.t += h;
    if (!l.air) { var v0 = clamp(sp || 2.5, 1.5, V.vmax), vy = inp.leap ? 3.6 : clamp(1.5 + 0.20 * v0, 1.6, 3.2); l.go = mad(mul(S.way, v0 * 1.05), Y, vy); l.low = l.t < lerp(0.24, 0.11, clamp(S.v / 5, 0, 1)); if (!l.low && (S.vel[1] > 0.85 * vy || l.t > 0.62)) { l.air = true; l.t = 0; say(S, 'leap', null, S.pos, len(S.vel)); } }
    else if (l.t > 0.12 && (S.vel[1] < 0 && up < 1.25 * V.r + 0.1 || S.lumps.some(function (q) { return q.on; }) || S.held1 > 2 && S.vel[1] < 0.5)) { say(S, 'land', null, S.pos, Math.abs(S.vel[1])); S.leap = null; S.rested = 0; }
  }

  // ------------------------------------------------------------------ what its arms can give, and what comes of it
  function forces(S, V, Q, inp, env, h, sp) {
    var M = V.mass, g = env.terrain(S.pos[0], S.pos[2]), i, k, e, L = S.lumps, n = L.length, high = inp.high == null ? 1 : inp.high, hw = (Q.tall ? Q.tall * V.L : Q.h * V.r) * high, y = S.pos[1] - g, firm = V.firm == null ? Q.firm : V.firm;
    var ahead = [S.pos[0] + 0.35 * S.vel[0], S.pos[2] + 0.35 * S.vel[2]]; y = S.pos[1] - Math.max(g, env.terrain(ahead[0], ahead[1]) - 0.2 * V.r); if (S.rods && Q.bounds) hw = 1.0 * V.L * high;
    // ---- what it would like: to go as fast as it wants, to be as high as it wants
    var dv = sub(S.want, S.vel), acc = Q.acc * G0, F = [clamp(4.5 * dv[0], -acc, acc), 0, clamp(4.5 * dv[2], -acc, acc)], lo = S.leap; S.more = S.more || [0, 0, 0]; if (!lo && !Q.bounds) { S.more = mad(S.more, [dv[0], 0, dv[2]], 3 * h); var ml = len(S.more), mm = 0.5 * acc + 0.25 * G0 * (S.lain || 0); if (ml > mm) S.more = mul(S.more, mm / ml); F[0] += S.more[0]; F[2] += S.more[2]; } F[1] = G0 * Q.lift + clamp(26 * (hw - y) - 7.5 * S.vel[1], -0.8 * G0, 1.6 * G0); var rub = Q.drag * G0 * (1 - (S.borne || 0)) * (S.lain || 0), wl = len(S.want); if (wl > 0.02 && !Q.rolls) F = mad(F, S.want, rub / wl); if (Q.rolls) F[1] = G0 + clamp(30 * (hw - y) - 6 * S.vel[1], -0.9 * G0, 1.5 * G0);
    if (S.rods && Q.bounds) F[1] = G0 * Q.lift + clamp(9 * (hw - y) - 2 * S.vel[1], -0.3 * G0, 1.3 * G0);
    if (lo) { if (lo.air) F = [0, 0, 0]; else if (lo.low) F[1] = G0 + clamp(30 * (0.62 * hw - y) - 7 * S.vel[1], -0.9 * G0, G0); else { var dg = sub(lo.go, S.vel); F = [clamp(9 * dg[0], -3.2 * G0, 3.2 * G0), G0 + clamp(13 * dg[1], -G0, 3.4 * G0), clamp(9 * dg[2], -3.2 * G0, 3.2 * G0)]; } }
    // ---- and to lie as it likes: upright, or rolling
    var tq = [0, 0, 0], I = 0.45 * M * V.r * V.r + 0.02 * M * V.L * V.L; if (Q.rolls) { var ax = cross(Y, S.way), wv = clamp(dot(S.vel, S.way), -V.vmax, V.vmax) / Math.max(hw, 0.3), ww = mul(ax, lerp(wv, sp / Math.max(hw, 0.3), 0.75)); tq = mul(sub(ww, S.w), 6 * I); } else if (Q.upright) { var ce = cross(S.R[1], Y), yaw = Q.tall ? wrap(S.h - Math.atan2(S.R[2][2], S.R[2][0])) : 0; tq = sub(mad(mul(ce, 60 * I), Y, -22 * I * yaw), mul(S.w, 11 * I)); } else { var roam = mul(S.wander, 1.6); tq = mul(sub(roam, S.w), 2.5 * I); }
    // what hangs on it pulls at it
    var load = S.load || [0, 0, 0]; F = mad(mul(F, M), load, -0.85); S.load = [0, 0, 0];
    // ---- shared out: every arm along itself; pulling as hard as it is strong, pushing as far as it is short and thick
    var U = [], rs = 1 / V.r; for (i = 0; i < S.arms.length; i++) { var a = S.arms[i]; if (a.m !== 'grip') continue; var d = sub(a.A, a.root), l = len(d), u = mul(d, 1 / (l || 1)), x = l / V.arms[i].len, on = smooth(0, 0.05, a.t), top = V.strong * M * G0 * on, push = -V.strong * M * G0 * 0.75 * on * (1 - 0.55 * smooth(0.8, 1.7, x)) * (Q.tall ? 1.3 : lo && !lo.air ? 1.9 : Q.rolls ? 1.3 : 1) * (a.N && -dot(u, a.N) < 0.15 ? 0.25 : 1); if (a.group && Q.bundle) top *= 0.35; var r = sub(a.root, S.pos); U.push({ a: a, d: u, c: mul(cross(r, u), rs), lo: push, hi: top, u: a.u, x: x, l: l }); }
    var B = [F[0], F[1], F[2], 0.55 * tq[0] * rs, 0.55 * tq[1] * rs, 0.55 * tq[2] * rs], res = B.slice(), lam = 0.05; U.forEach(function (q) { for (k = 0; k < 3; k++) { res[k] -= q.u * q.d[k]; res[3 + k] -= q.u * q.c[k] * 0.55; } });
    for (e = 0; e < 14; e++) for (i = 0; i < U.length; i++) { var q = U[i], c0 = q.c[0] * 0.55, c1 = q.c[1] * 0.55, c2 = q.c[2] * 0.55, gr = q.d[0] * res[0] + q.d[1] * res[1] + q.d[2] * res[2] + c0 * res[3] + c1 * res[4] + c2 * res[5] - lam * q.u, nu = clamp(q.u + gr / (1 + c0 * c0 + c1 * c1 + c2 * c2 + lam), q.lo, q.hi), du = nu - q.u; if (!du) continue; q.u = nu; res[0] -= du * q.d[0]; res[1] -= du * q.d[1]; res[2] -= du * q.d[2]; res[3] -= du * c0; res[4] -= du * c1; res[5] -= du * c2; }
    S.need = mix(S.need, mul([res[0], res[1], res[2]], 1 / (M * G0)), ease(10, h));
    // ---- muscles take a moment; what they give goes to the lump the arm grows from, and with it round
    var Fx = [[0, 0, 0]], f = L.map(function () { return [0, 0, 0]; }), T = [0, 0, 0], sum = [0, 0, 0]; U.forEach(function (q) { var a = q.a; a.u += (q.u - a.u) * ease(lo && !lo.air ? 40 : 22, h); var Fv = mul(q.d, a.u); sum = add(sum, Fv); var w = 0, W = L.map(function (b, j) { var d = dist(b.p, a.root) / V.r, s = 1 / (0.05 + d * d * d); w += s; return s; }); for (k = 0; k < n; k++) f[k] = mad(f[k], Fv, W[k] / w); });
    S.borne = (S.borne || 0) + (clamp(sum[1] / (M * G0), 0, 0.9) - (S.borne || 0)) * ease(20, h); S.lain = L.filter(function (b) { return b.on; }).length / n;
    // ---- the lumps fly, hold together, and lie on the ground
    var m = M / n, hit = 0, old = S.pos.slice(); for (k = 0; k < n; k++) { var b = L[k]; b.v = mad(b.v, [f[k][0] / m, f[k][1] / m - G0, f[k][2] / m], h); b.v = mul(b.v, 1 - 0.10 * h); b.p = mad(b.p, b.v, h); }
    // an arm that is as long as it gets holds like a rope
    U.forEach(function (q) { var a = q.a, top = V.stretch * V.arms[a.i].len * 0.97, hang = Q.bounds && a.rod ? Math.max(a.hang || 0, 0) : 0, lim = hang ? Math.min(hang, top) : top, r = rootOf(S, V, a), d = sub(a.A, r), l = len(d); if (Q.bounds && a.rod) { var reel = clamp(0.35 + 1.5 * (hw - y) / V.L, -1.6, 1.1); a.hang = a.hang ? reel > 0 ? Math.min(a.hang, l + 0.02) : a.hang : l + 0.01; a.hang = clamp(a.hang - reel * h * V.L, 0.35 * V.L, top); } if (l <= lim) return; var u = mul(d, 1 / l), over = l - lim; for (k = 0; k < n; k++) { L[k].p = mad(L[k].p, u, Math.min(over, 0.05)); var vn = dot(L[k].v, u); if (vn < 0) L[k].v = mad(L[k].v, u, -vn * 0.9); } });
    // (it keeps its back up: as long as some of it is held, or lies on the ground, it can turn itself over)
    if (Q.upright && (U.length > 1 || S.lain > 0)) { var up1 = cross(S.R[1], Y), w1 = mul(sub(mul(S.R[1][1] < 0 && len(up1) < 0.2 ? S.R[2] : up1, 55), mul([S.w[0], 0.3 * S.w[1], S.w[2]], 10)), h); for (k = 0; k < n; k++) L[k].v = add(L[k].v, cross(w1, sub(L[k].p, S.pos))); }
    shape(S, V, firm, h); for (k = 0; k < n; k++) { b = L[k]; var r0 = V.lumps[k].r * (0.75 + 0.25 * firm), was = b.p.slice(), N = outOf(b.p, r0, env, S.rods); b.on = !!N; if (N) { var vn2 = dot(b.v, N); if (vn2 < 0) { hit = Math.max(hit, -vn2); b.v = mad(b.v, N, -vn2 * (1 + 0.05)); } var vt = off(b.v, N), sl = len(vt), most = Q.drag * (1 - S.borne) * G0 * h * (1 + Math.max(0, -vn2) * 4); b.v = sl > 1e-6 ? mad(b.v, vt, -Math.min(1, most / sl)) : b.v; } }
    if (hit > 1.2 && !(S.hitAt > S.t - 0.25)) { S.hitAt = S.t; if (!S.leap) say(S, 'land', null, S.pos, hit); }
    frame(S, V, h); S.acc = mul(sub(S.pos, old), 1 / h);
  }
  // the lumps are drawn back to the places they have in the body, turned as the body is now; that is found from themselves
  function shape(S, V, firm, h) {
    var L = S.lumps, n = L.length, c = [0, 0, 0], v = [0, 0, 0], k; for (k = 0; k < n; k++) { c = mad(c, L[k].p, 1 / n); v = mad(v, L[k].v, 1 / n); } var c0 = S.mid0 || (S.mid0 = V.lumps.reduce(function (a, q) { return mad(a, q.at, 1 / n); }, [0, 0, 0]));
    // how it has turned: from what the lumps go round the middle (their own spin, kept)
    var W = [0, 0, 0], I = 1e-6, err = [0, 0, 0]; for (k = 0; k < n; k++) { var r = sub(L[k].p, c), q = body(S.R, sub(V.lumps[k].at, c0)); W = add(W, cross(r, sub(L[k].v, v))); err = add(err, cross(q, r)); I += dot(r, r); } S.w = mix(S.w, mul(W, 1.5 / I), ease(60, h)); S.R = turnRows(S.R, add(mul(S.w, h), mul(err, 0.35 / I)));
    var st = ease(lerp(3, 60, firm), h), bk = ease(lerp(2, 26, firm), h); for (k = 0; k < n; k++) { q = add(c, body(S.R, sub(V.lumps[k].at, c0))); var d = sub(q, L[k].p), l = len(d), most = lerp(0.9, 0.15, firm) * V.r, far = l > most ? 1 - most / l : 0; L[k].p = mad(L[k].p, d, Math.max(st * 0.5, far)); L[k].v = mix(mad(L[k].v, d, lerp(20, 160, firm) * h), add(v, cross(S.w, sub(L[k].p, c))), bk); }
  }
  function frame(S, V) { var L = S.lumps, n = L.length, c = [0, 0, 0], v = [0, 0, 0], k; for (k = 0; k < n; k++) { c = mad(c, L[k].p, 1 / n); v = mad(v, L[k].v, 1 / n); } S.pos = mad(c, body(S.R, S.mid0), -1); S.vel = v; }

  // what does not go anywhere, or only under the ground
  function still(S, V, Q, inp, env, h, sp) {
    S.load = [0, 0, 0]; if (Q.under) { var v = mix(S.vel, S.held == null && (inp.to || sp > 0) ? S.want : [0, 0, 0], ease(3, h)); S.vel = [v[0], 0, v[2]]; S.pos = mad(S.pos, S.vel, h); S.pos[1] = env.terrain(S.pos[0], S.pos[2]) - 1.2 * V.r; S.lumps.forEach(function (l, k) { l.p = add(S.pos, body(S.R, V.lumps[k].at)); }); return; }
    var breathe = 1 + 0.05 * Math.sin(1.3 * S.t), pull = [0, 0, 0]; S.arms.forEach(function (a) { if (a.m === 'hold' && a.A) pull = mad(pull, unit(sub(a.A, a.root)), 0.05 * V.r); }); S.lean = mix(S.lean || [0, 0, 0], pull, ease(5, h)); S.lumps.forEach(function (l, k) { var q = mul(V.lumps[k].at, breathe), s = clamp((q[1] + V.r) / (2 * V.r), 0, 1); l.p = mad(add(S.pos, body(S.R, q)), add(S.lean, [0.04 * V.r * Math.sin(0.9 * S.t + k), 0, 0.04 * V.r * Math.cos(0.7 * S.t + k)]), s); });
  }

  // ------------------------------------------------------------------ out of the ground
  /* Each arm has a hole of its own. It looks for a place near what it is after - a ring that it closes - comes up, stands and turns its tip about as if it
     smelt, leans to where it felt something, and strikes when that is near enough. One that finds nothing goes down again and comes up somewhere else. */
  function buried(S, V, Q, inp, env, h) {
    var items = env.items || [], it = prey(S, V, inp, env), aim = it >= 0 ? items[it].p : null, i, a, A, out = 0, nerve = Q.nerve; S.arms.forEach(function (b) { if (!b.hide) out++; });
    for (i = 0; i < S.arms.length; i++) {
      a = S.arms[i]; A = V.arms[i]; if (a.hide) { a.rest -= h; a.L = 0.02 * A.len; if (a.rest > 0 || out > Math.ceil(0.8 * S.arms.length) || !aim && !(inp.show == null ? inp.speed > 0 : inp.show)) continue;
          var c = aim || S.pos, v = it >= 0 && items[it].v || [0, 0, 0], R = (aim ? lerp(0.30, 0.95, rnd(S)) : lerp(0.2, 1.3, rnd(S))) * A.len, an = 6.283 * rnd(S), x = c[0] + 0.55 * v[0] + R * Math.cos(an), z = c[2] + 0.55 * v[2] + R * Math.sin(an), near = S.arms.some(function (b) { return b !== a && b.out && !b.hide && Math.hypot(b.out[0] - x, b.out[2] - z) < 0.16 * A.len; }); if (near || aim && dist(aim, S.pos) > 4.5 * V.L) { a.rest = 0.05; continue; }
          a.out = [x, env.terrain(x, z) - 0.04, z]; a.N = normal(env, x, z); a.hide = false; a.t = 0; a.born = S.t; a.U = null; a.tw = 0; a.stay = lerp(1.6, 4.5, rnd(S)); a.L = 0.05 * A.len; for (var k = 0; k <= V.n; k++) { a.P[k] = mad(a.out, Y, -0.02 * (V.n - k) / V.n); a.Q[k] = a.P[k].slice(); } a.m = 'free'; say(S, 'emerge', a, a.out, 1); out++; continue; }
      a.root = a.out; if (a.m === 'free' && a.t > a.stay || a.sink) { if (!a.sink) { a.sink = true; say(S, 'sink', a, a.out, 1); } a.L = Math.max(0.02 * A.len, a.L - 2.2 * A.len * h); if (a.L <= 0.03 * A.len) { a.hide = true; a.sink = false; a.out = a.out; a.rest = lerp(0.1, 1.0, rnd(S)); } }
    }
  }

  // ------------------------------------------------------------------ what it wants to have
  function prey(S, V, inp, env) { var it = env.items || [], b = -1, bd = 1e9; if (S.held != null && it[S.held] && !it[S.held].gone) return S.held; if (typeof inp.hunt === 'number') return it[inp.hunt] && !it[inp.hunt].gone ? inp.hunt : -1; if (!inp.hunt) return -1; it.forEach(function (q, i) { if (q.gone || q.spared > S.t || q.by && q.by !== S) return; var d = Math.hypot(q.p[0] - S.pos[0], q.p[2] - S.pos[2]); if (d < bd) { bd = d; b = i; } }); return b; }
  function hunt(S, V, Q, inp, env, h) {
    var items = env.items || [], it = prey(S, V, inp, env), i, q; S.hunger -= h; if (S.held != null && (!items[S.held] || items[S.held].gone)) { drop(S, V, Q, env, null); } if (it < 0 || inp.let) { if (inp.let && S.held != null) drop(S, V, Q, env, null); return; } q = items[it];
    var held = S.arms.filter(function (a) { return a.m === 'hold'; }).length, out = S.arms.filter(function (a) { return a.m === 'shoot' && a.item >= 0; }).length, wants = clamp(Math.ceil(q.m / (0.55 * V.strong * V.mass) + 1), 1, Math.max(2, Math.round(0.35 * S.arms.length))); if (Q.under || Q.fixed) wants = Math.min(wants + 1, Math.ceil(0.6 * S.arms.length)); if (held + out >= wants || S.hunger > 0 || S.calm > 0.8) return;
    // the one that reaches it best strikes; where there are more, they come a moment after one another
    var best = null, bs = -1e9; S.arms.forEach(function (a) { if (a.hide || a.sink || a.m === 'hold' || a.m === 'shoot' || a.group && Q.bundle && S.legs[a.group - 1].on && a.m === 'grip' || a.missed > S.t - 0.5 || Q.under && a.t < 0.35 || !a.root) return; var A = V.arms[a.i], d = sub(q.p, a.root), l = len(d), far = Math.min(V.stretch * 0.95, Math.max(1.7, Q.far)) * A.len; if (l - q.r > far || V.limits && aside(S, V, a, q.p) > 1.45) return; var s = -l / A.len + (a.out ? 0 : 0.8 * dot(unit(d), body(S.R, A.dir))) - (a.m === 'grip' ? 0.6 : 0); if (s > bs) { bs = s; best = a; } });
    if (!best) return; if (best.m === 'grip') letGo(S, V, Q, best); shoot(S, V, Q, best, q.p, Y, { item: it, strike: true, dart: Math.max(Q.dart, 6.5), way: Q.under ? 'whip' : 'dart' }); S.hunger = held ? 0.10 + 0.15 * rnd(S) : out ? 0.06 : 0.25 + 0.3 * rnd(S);
  }
  function drop(S, V, Q, env, v) { var it = env.items && S.held != null ? env.items[S.held] : null; S.arms.forEach(function (a) { if (a.m === 'hold') letGo(S, V, Q, a); }); if (it) { it.by = null; it.spared = S.t + 2.5; if (v && !it.pulled) it.v = v; } S.held = null; S.took = null; S.fling = null; }

  /* The things: they fall, roll and lie, and are drawn to where it wants them by the arms that have them, with no more than those can pull. What they pull
     at it pulls back at them. */
  function things(S, V, Q, inp, env, h) {
    var items = env.items; if (!items) return; items.forEach(function (q, k) {
      if (q.gone) return; if (!q.v) q.v = [0, 0, 0]; if (q.by && q.by !== S || !q.by && env.keeps && env.keeps !== S) return; var mine = k === S.held ? S.arms.filter(function (a) { return a.m === 'hold' && a.item === k; }) : [], g = env.terrain(q.p[0], q.p[2]); if (!q.pulled) q.v[1] -= G0 * h;
      if (mine.length) {
        var t = S.t - S.took, root = mine.reduce(function (s, a) { return mad(s, a.root, 1 / mine.length); }, [0, 0, 0]), c = Q.under ? root : S.pos, want, most = mine.length * V.strong * V.mass * G0 * 0.9, out = [Math.cos(S.h), 0, Math.sin(S.h)], rr = V.r + q.r;
        if (Q.under) want = [root[0], env.terrain(root[0], root[2]) + (inp.swallow && t > 1.2 ? -1.5 * (t - 1.2) : 0.9 * q.r), root[2]]; else if (q.m > 0.9 * V.mass * mine.length * V.strong) want = mad(c, unit(sub(q.p, c)), 1.1 * rr); else { var up = Q.fixed ? 1.5 * rr : Math.max(1.15 * rr, 0.75 * V.L); want = add(c, [0.35 * rr * out[0], up + 0.10 * V.L * Math.sin(2.1 * t), 0.35 * rr * out[2]]); if (t < 0.7) want = mix(q.p, want, smooth(0, 0.7, t)); }
        // thrown: first back, then round and away
        if (inp.toss && !S.fling) S.fling = { t: 0 }; if (S.fling) { S.fling.t += h; var ft = S.fling.t, arc = lerp(-0.9, 1.15, smooth(0.25, 0.52, ft)); want = add(c, add(mul(out, 0.95 * V.L * Math.sin(arc)), [0, 0.95 * V.L * Math.cos(arc), 0])); most *= 2.2; if (ft > 0.43) { var vt = q.pulled ? null : add(mul(out, 3.2 * Math.sqrt(V.L)), [0, 1.8 * Math.sqrt(V.L), 0]); say(S, 'toss', mine[0], q.p, 4, q.kind || 'item'); var qv = vt && mix(q.v, vt, 0.6); drop(S, V, Q, env, qv); return; } }
        var ks = S.fling ? 220 : 60, f = add(mul(sub(want, q.p), ks * q.m), mul(q.v, -2 * 0.8 * Math.sqrt(ks) * q.m)); f[1] += q.m * G0; var fl = len(f); if (fl > most) f = mul(f, most / fl); if (q.pulled) q.pulled(q.p, f, h); else q.v = mad(q.v, f, h / q.m); S.load = add(S.load || [0, 0, 0], f);
        mine.forEach(function (a) { a.A = q.p.slice(); a.u = Math.min(most, len(f)) / mine.length; if (dist(a.root, q.p) > 1.15 * V.stretch * V.arms[a.i].len) { letGo(S, V, Q, a); } }); if (!S.arms.some(function (a) { return a.m === 'hold'; })) drop(S, V, Q, env, null);
      }
      if (q.pulled || !mine.length && (q.by || env.keeps && env.keeps !== S)) return; q.p = mad(q.p, q.v, h); if (q.p[1] < g + q.r && !(Q.under && mine.length && inp.swallow)) { q.p[1] = g + q.r; if (q.v[1] < -0.6) { if (q.v[1] < -1.5) say(S, 'thud', null, q.p, -q.v[1], q.kind || 'item'); q.v[1] *= -0.25; } else if (q.v[1] < 0) q.v[1] = 0; var s2 = Math.hypot(q.v[0], q.v[2]), fr = Math.min(1, (q.slip == null ? 3.5 : q.slip) * h / Math.max(s2, 1e-6)); q.v[0] *= 1 - fr; q.v[2] *= 1 - fr; } if (q.p[1] < g - 2 * q.r - 0.3) { q.gone = true; say(S, 'sink', null, [q.p[0], g, q.p[2]], 2, q.kind || 'item'); }
    });
  }

  // ------------------------------------------------------------------ an arm as it lies: a rope with muscles in it
  function rope(S, V, Q, a, env, h) {
    var pt, A = V.arms[a.i], n = V.n, P = a.P, O = a.Q, i, k, t = S.t, nerve = V.nerve == null ? Q.nerve : V.nerve, R = a.root = a.out || rootOf(S, V, a), len0 = A.len, d0 = a.out ? a.N || Y : body(S.R, A.dir); if (a.hide) { for (i = 0; i <= n; i++) { P[i] = R.slice(); O[i] = R.slice(); } return; }
    // ---- how long it is now
    var tip = null, Lw, rate = 9, gripLay = 0; if (a.m === 'shoot') {
      var s = clamp(a.t / a.T, 0, 1), e = a.item >= 0 || a.way === 'dart' ? s * s * (1.6 - 0.6 * s) : a.way === 'whip' ? s * s * s * (s * (6 * s - 15) + 10) : s * s * (3 - 2 * s); if (s >= 1) e = 1; tip = mix(a.from, a.A, e); var lob = a.lob * 4 * e * (1 - e); tip = add(tip, mul(a.item >= 0 ? Y : unit(add(Y, mul(a.N, 0.5))), lob)); if (a.way === 'whip') tip = mad(tip, unit(cross(sub(a.A, a.from), Y)), a.side * 0.35 * lob * Math.sin(PI * e)); Lw = Math.max(dist(R, tip) * (a.way === 'dart' ? 1.01 : 1.12 - 0.10 * e), 0.25 * len0); rate = 60;
    } else if (a.m === 'grip' || a.m === 'hold') { var l = dist(R, a.A), load = clamp(a.u / (0.35 * V.strong * V.mass * G0), -1, 1); a.lay = Math.min(1, a.lay + h / 0.16); gripLay = a.lay; var wrapL = a.m === 'hold' && S.grab !== 0 && env.items && env.items[a.item] ? Math.min(0.42 * len0, 3.6 * env.items[a.item].r) : 0.20 * len0; Lw = Math.max(l * (1.01 + 0.10 * (1 - Math.max(0, load)) + 0.06 * Math.max(0, -load)) + wrapL * gripLay, 0.22 * len0); rate = 30; }
    else { var idle = a.sink ? a.L / len0 : Q.loose === 'trail' ? 0.62 + 0.10 * Math.sin(0.9 * t + a.ph) : Q.loose === 'star' ? 0.72 : Q.loose === 'up' ? (a.out ? 0.80 : 0.9) + 0.14 * Math.sin(0.5 * t + a.ph) : Q.bundle && a.group ? 0.62 : 0.70 + 0.16 * Math.sin(0.43 * t + a.ph) + 0.12 * (1 - S.calm) * Math.sin(1.1 * t + 2.3 * a.ph); Lw = idle * len0; rate = a.snap > 0.05 ? 7 : a.out ? 2.6 : 3; a.snap = (a.snap || 0) * Math.exp(-5 * h); }
    a.L += (Lw - a.L) * ease(rate, h); a.L = clamp(a.L, 0.02 * len0, V.stretch * len0 * 1.35); var seg = a.L / n, lay = gripLay * (a.m === 'hold' ? 4.2 : 2.2) / n * 1.0, nl = a.m === 'grip' || a.m === 'hold' ? Math.round(n * (a.m === 'hold' ? 0.42 : 0.22)) : 0, lies = len0 / n;      // (what lies on the ground neither stretches nor slides)
   
    // ---- it flies on, and falls
    var air = Math.exp(-(a.m === 'free' ? Q.loose === 'trail' ? 1.6 : 3.2 : 5) * h), gv = a.out ? 1.5 : Q.loose === 'up' || Q.loose === 'star' ? 1.5 : a.m === 'free' ? 7 : 5; for (i = 1; i <= n; i++) { var p = P[i], q = O[i], x = p[0], y = p[1], z = p[2]; p[0] += (x - q[0]) * air; p[1] += (y - q[1]) * air - gv * h * h; p[2] += (z - q[2]) * air; q[0] = x; q[1] = y; q[2] = z; } P[0] = R.slice(); O[0] = R.slice();
    // ---- its muscles: the way it grows at the root, waves along it, and what it is doing
    var sx = cross(d0, Math.abs(d0[1]) < 0.9 ? Y : [1, 0, 0]), sy; sx = unit(sx); sy = cross(sx, d0); var ms = a.m === 'free' ? (Q.loose === 'star' ? 26 : Q.loose === 'up' ? 11 : Q.loose === 'trail' ? 3.5 : 8) : a.m === 'shoot' ? 14 : 6, calm = 1 - 0.75 * S.calm, c0 = R, dir = d0, stiff;
    if (a.m === 'free') {
      var w1 = (a.out ? 1.1 : 0.9) * (1 + 0.5 * nerve), amp = (Q.loose === 'star' ? 0.10 : Q.loose === 'trail' ? 0.25 : 0.42) * (0.5 + nerve) * calm, base = d0, aim = null; if (Q.loose === 'up' || a.out) { base = unit(mad(d0, Y, 0.9)); aim = a.out && S.prey1 ? S.prey1 : null; } else if (Q.loose === 'feel') base = unit(add(mad(d0, Y, 0.15), mul(S.way, 0.35))); else if (Q.loose === 'sway') base = unit(mad(d0, Y, a.group ? -0.9 : 0.35)); else if (Q.loose === 'trail') base = unit(mad(d0, S.vel, -0.22));
      if (aim) { var ad = sub(aim, R), al = len(ad); base = unit(mad(base, mul(ad, 1 / (al || 1)), 0.55 * smooth(2.6 * len0, 0.7 * len0, al) * smooth(0.2, 0.8, a.t))); }
      c0 = R; dir = base; var px = unit(cross(dir, Math.abs(dir[1]) < 0.9 ? Y : [1, 0, 0])), py = cross(px, dir), T = R.slice(), cu = 0.35 * Math.sin(0.31 * t + 1.7 * a.ph); for (i = 1; i <= n; i++) { var f = i / n, b1 = amp * f * (Math.sin(2.1 * w1 * t - 4.2 * f + a.ph) + 0.6 * Math.sin(3.7 * w1 * t - 7 * f + 2.1 * a.ph)) + cu * f, b2 = amp * f * (Math.cos(1.7 * w1 * t - 3.6 * f + 1.3 * a.ph) + 0.5 * Math.sin(2.9 * w1 * t - 6 * f + a.ph)), cd = unit(add(add(dir, mul(px, 1.5 * b1)), mul(py, 1.5 * b2))); if (Q.loose === 'feel' && !a.out) cd = unit(mad(cd, Y, -1.1 * f)); T = mad(T, cd, seg); k = ease(ms * (1.25 - f), h) * (Q.loose === 'trail' ? 1 : 0.8); P[i] = mix(P[i], T, k); }
      // feelers touch the ground now and then
      if (Q.loose === 'feel' && !a.out) { var te = P[n], tg = env.terrain(te[0], te[2]); if (te[1] - tg < 0.03 && !a.touch) { a.touch = true; if (rnd(S) < 0.35) say(S, 'tap', a, te, 0.5); } else if (te[1] - tg > 0.08) a.touch = false; }
    } else if (a.m === 'shoot') {
      // each link is led round from where it pointed to where it is to point, the first ones first: so a bend runs along it, and its end flies where that takes it
      if (!a.was) { a.was = []; for (i = 1; i <= n; i++) { var w0 = sub(P[i], P[i - 1]), wl = len(w0); a.was.push([wl > 1e-6 ? mul(w0, 1 / wl) : d0, wl, 0]); } } var l2 = Math.max(dist(R, a.A), 1e-3), sd = mul(sub(a.A, R), 1 / l2), up3 = unit(off(add(Y, mul(a.N, 0.5)), sd), Y), late = a.way === 'dart' ? 0.15 : a.way === 'whip' ? 0.62 : 0.50, arch = Math.min(a.way === 'dart' ? 0.02 : 0.16, a.lob / l2), now = clamp(a.t / a.T, 0, 1), at2 = R.slice(), prev = R.slice();
      for (i = 1; i <= n; i++) { f = i / n; var u1 = clamp((now - late * f) / (1 - late), 0, 1), part = now >= 1 ? 1 : a.item >= 0 || a.way === 'dart' ? u1 * u1 * (1.9 - 0.9 * u1) : u1 * u1 * (3 - 2 * u1), tg2 = mad(mad(R, sd, l2 * f), up3, arch * l2 * Math.sin(PI * f)), wd = sub(tg2, prev), ln = len(wd), W0 = a.was[i - 1], to1 = mul(wd, 1 / (ln || 1)); prev = tg2; var left1 = part >= 1 ? 1 : clamp((part - W0[2]) / (1 - W0[2]), 0, 1); W0[0] = toward(W0[0], to1, left1 * Math.acos(clamp(dot(W0[0], to1), -1, 1))); W0[1] = lerp(W0[1], ln, left1); W0[2] = part; if (part < 1 && i > 1) W0[0] = toward(a.was[i - 2][0], W0[0], 0.9); at2 = mad(at2, W0[0], W0[1]); if (now < 1) at2[1] = Math.max(at2[1], env.terrain(at2[0], at2[2]) + 0.5 * lerp(A.r[0], A.r[1], f)); P[i] = at2; } a.L = a.was.reduce(function (q, w) { return q + w[1]; }, 0);
    } else {
      // it holds: its last part lies on what it holds, and the rest hangs in a bow, or stands like a post where it pushes
      var An = a.A, Nn = a.N, it2 = a.m === 'hold' && env.items ? env.items[a.item] : null, m1 = n - nl, pushes = clamp(-a.u / (0.25 * V.mass * G0), 0, 1), th = V.arms[a.i].r[1] * 1.2; if (it2) { var ca = unit(sub(R, it2.p)), rr2 = it2.r + A.r[1] * 1.5, full = Math.min(5.2, 0.85 * nl), sp = full * rr2 / Math.max(1, nl); a.ax = unit(off(a.ax || cross(ca, Math.abs(ca[1]) < 0.8 ? Y : [1, 0, 0]), ca), [1, 0, 0]); var ax2 = a.ax, ay2 = cross(ax2, ca), sg2 = a.turn > 3.14 ? 1 : -1, b0 = Math.acos(clamp(rr2 / Math.max(dist(R, it2.p), rr2), 0, 1)), t0 = add(it2.p, mul(add(mul(ca, Math.cos(b0)), mul(ax2, Math.sin(b0) * sg2)), rr2)), bk = unit(sub(R, t0), ca);      // (it comes to it along a tangent, and goes on round)
        for (i = m1; i <= n; i++) { var sl = (i - n + nl * gripLay) * sp, an2 = Math.max(0, sl) / rr2, rr3 = it2.r + lerp(A.r[0], A.r[1], i / n) * 0.8; pt = sl < 0 ? mad(t0, bk, -sl) : add(it2.p, add(mul(add(mul(ca, Math.cos(b0 + an2)), mul(ax2, Math.sin(b0 + an2) * sg2)), rr3), mul(ay2, (an2 / full) * 0.6 * it2.r))); P[i] = mix(P[i], pt, lerp(0.5, 0.9, gripLay)); } }
      else if (a.rod && a.rod.c) { var rd = a.rod, bx = unit(off(sub(R, An), rd.axis), Nn), by = cross(rd.axis, bx), rc = rd.c.r + th, base2 = mad(An, Nn, -rd.c.r), a00 = Math.atan2(dot(Nn, by), dot(Nn, bx)), far2 = len(off(sub(R, base2), rd.axis)), b1 = Math.acos(clamp(rc / Math.max(far2, rc), 0, 1)) * (a.side || 1); a00 += b1; var t1 = add(base2, mul(add(mul(bx, Math.cos(a00)), mul(by, Math.sin(a00))), rc)), back = unit(sub(R, t1), Nn), sp1 = 3.6 * rc / Math.max(1, nl); for (i = m1; i <= n; i++) { sl = (i - n + nl * gripLay) * sp1; an2 = a00 + Math.max(0, sl) / rc * (a.side || 1); f = Math.max(0, sl) / (3.6 * rc); P[i] = mix(P[i], mad(add(base2, add(mul(add(mul(bx, Math.cos(an2)), mul(by, Math.sin(an2))), rc), mul(rd.axis, 0.10 * len0 * f))), back, Math.max(0, -sl)), 0.7); } P[m1] = mad(t1, back, (1 - gripLay) * nl * sp1); }
      else { var ld = a.ld || (a.ld = unit(off(sub(An, R), Nn), S.way)), sw = cross(Nn, ld), cu2 = 0.5 * Math.sin(a.ph); var back2 = unit(sub(R, An), Nn), off3 = mad(An, Nn, th); for (i = m1; i <= n; i++) { sl = (i - n + nl * gripLay) * lies; f = Math.max(0, sl) / lies; pt = mad(add(off3, add(mul(ld, f * lies * Math.cos(cu2 * f * 0.5)), mul(sw, f * lies * Math.sin(cu2 * f * 0.5)))), back2, Math.max(0, -sl)); pt[1] = Math.max(pt[1], env.terrain(pt[0], pt[2]) + th); P[i] = mix(P[i], pt, 0.8); } P[m1] = mad(off3, back2, (1 - gripLay) * nl * lies); }
      var E = P[m1], dl = dist(R, E), sd2 = mul(sub(E, R), 1 / (dl || 1)), bow = a.bow = unit(off(mix(a.bow || Y, unit(add(off(d0, sd2), mul(off(Y, sd2), 0.7 + 0.8 * pushes)), Y), a.bow ? ease(7, h) : 1), sd2), Y), sag = Math.sqrt(Math.max(0, a.L * (m1 / n) * (a.L * (m1 / n)) - dl * dl)) * 0.42, tense = clamp(Math.abs(a.u) / (0.3 * V.mass * G0), 0, 1); for (i = 1; i < m1; i++) { f = i / m1; pt = add(mad(R, sd2, dl * f), mul(bow, sag * Math.sin(PI * Math.pow(f, 0.85)))); pt = mad(pt, unit(cross(sd2, bow)), 0.05 * len0 * (1 - tense) * Math.sin(2 * PI * f + 2.2 * t + a.ph) * calm); P[i] = mix(P[i], pt, lerp(0.12, 0.30, tense)); }
    }
    // ---- no link longer than it is, none in the ground, none in the body
    var fix = a.m === 'free' ? n + 1 : n - nl, rods = S.rods, it; if (a.m === 'shoot') { if (a.swell >= 0) a.swell -= 2.4 * h; if (!a.out) for (i = 2; i < n; i++) { var bs = sub(P[i], S.pos), bq2 = len(bs), need2 = 0.80 * V.r + lerp(A.r[0], A.r[1], i / n); if (bq2 < need2 && bq2 > 1e-6) P[i] = mad(P[i], bs, 0.5 * (need2 / bq2 - 1)); } for (i = 1; i < n; i++) P[i][1] = Math.max(P[i][1], env.terrain(P[i][0], P[i][2]) + 0.5 * lerp(A.r[0], A.r[1], i / n)); for (i = 1; i <= n; i++) O[i] = mix(P[i], O[i], 0.3); return; } for (it = 0; it < 3; it++) { for (i = 1; i <= n; i++) { var u = P[i - 1], v = P[i], ex = v[0] - u[0], ey = v[1] - u[1], ez = v[2] - u[2], ll = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6, g = (ll - seg) / ll, wa = i - 1 === 0 || i - 1 >= fix ? 0 : 1, wb = i >= fix ? 0 : 1; if (!wa && !wb) continue; if (a.m === 'free' && wa) { wa = 0.35; wb = 0.65; } else { var ws = wa + wb; wa /= ws; wb /= ws; } u[0] += ex * g * wa; u[1] += ey * g * wa; u[2] += ez * g * wa; v[0] -= ex * g * wb; v[1] -= ey * g * wb; v[2] -= ez * g * wb; } for (i = 1; i < n; i++) { if (i >= fix) break; var ka = P[i - 1], kb = P[i + 1], kx = kb[0] - ka[0], ky = kb[1] - ka[1], kz = kb[2] - ka[2], kd = Math.sqrt(kx * kx + ky * ky + kz * kz), want = 1.70 * seg; if (kd >= want) continue; if (kd < 1e-5) { kx = d0[0]; ky = d0[1]; kz = d0[2]; kd = 1; } var km = 0.5 * (want - kd) / kd, fa = i - 1 === 0 || i - 1 >= fix ? 0 : 1, fb = i + 1 >= fix ? 0 : 1; if (!fa && !fb) continue; fa /= fa + fb; fb = 1 - fa; ka[0] -= 2 * kx * km * fa; ka[1] -= 2 * ky * km * fa; ka[2] -= 2 * kz * km * fa; kb[0] += 2 * kx * km * fb; kb[1] += 2 * ky * km * fb; kb[2] += 2 * kz * km * fb; }      // (no link turns further than some 60 degrees against the one before)
      if (it < 2) for (i = 2; i < n; i++) { if (i >= fix) break; var bend = a.m === 'free' ? 0.10 : 0.06, ma = P[i - 1], mb = P[i + 1], mm = P[i]; mm[0] += (0.5 * (ma[0] + mb[0]) - mm[0]) * bend; mm[1] += (0.5 * (ma[1] + mb[1]) - mm[1]) * bend; mm[2] += (0.5 * (ma[2] + mb[2]) - mm[2]) * bend; } }
    if (nl && !a.rod && a.m === 'grip') for (it = 0; it < 3; it++) for (i = Math.max(1, n - nl - 2); i <= Math.min(n - 1, n - nl + 1); i++) { ma = P[i - 1]; mb = P[i + 1]; mm = P[i]; k = 0.4; mm[0] += (0.5 * (ma[0] + mb[0]) - mm[0]) * k; mm[1] += (0.5 * (ma[1] + mb[1]) - mm[1]) * k; mm[2] += (0.5 * (ma[2] + mb[2]) - mm[2]) * k; }
    // (those that are free make room for what the others have)
    var big = a.m === 'free' && env.items ? env.items.filter(function (q) { return !q.gone && q.by === S; }) : null; if (big && !big.length) big = null;
    var thin = Math.sqrt(len0 / Math.max(a.L, 0.3 * len0)); for (i = 2; i <= n; i++) { if (a.out && i < 3) continue; var ra = lerp(A.r[0], A.r[1], i / n) * thin, pp = P[i], on = (i < fix || a.m === 'free') && !(a.m === 'hold' && a.out && it2 && it2.p[1] < env.terrain(it2.p[0], it2.p[2])) ? outOf(pp, ra, env, a.m === 'shoot' ? null : rods) : null; if (on) { O[i][0] += (pp[0] - O[i][0]) * 0.25; O[i][1] = Math.min(O[i][1], pp[1]); O[i][2] += (pp[2] - O[i][2]) * 0.25; } if (a.m === 'free' && big) for (k = 0; k < big.length; k++) { var bq = big[k], bw = (bq.wide || bq.r) + ra, bx = pp[0] - bq.p[0], by2 = pp[1] - bq.p[1], bz = pp[2] - bq.p[2], bl = Math.sqrt(bx * bx + by2 * by2 + bz * bz); if (bl < bw && bl > 1e-6) { bl = 0.4 * (bw / bl - 1); pp[0] += bx * bl; pp[1] += by2 * bl; pp[2] += bz * bl; } } if (!a.out && i > 2) { var bd = sub(pp, S.pos), b0 = len(bd), br = 0.80 * V.r + ra; if (b0 < br && b0 > 1e-6) { pp[0] += bd[0] * (br / b0 - 1) * 0.5; pp[1] += bd[1] * (br / b0 - 1) * 0.5; pp[2] += bd[2] * (br / b0 - 1) * 0.5; } } }
    // (nothing is thrown faster than an arm can go)
    { var top = ((a.m === 'free' ? 5.5 : 11) * Math.sqrt(len0 / 1.5) + 1.1 * (S.v + Math.abs(S.vel[1]))) * h; for (i = 1; i <= n; i++) { var dx = P[i][0] - O[i][0], dy = P[i][1] - O[i][1], dz = P[i][2] - O[i][2], dd = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dd > top) { k = top / dd; P[i][0] = O[i][0] + dx * k; P[i][1] = O[i][1] + dy * k; P[i][2] = O[i][2] + dz * k; } } }
    steady(P, O, n, a.m === 'free' ? n : n - nl, a.m !== 'free', seg, (a.m === 'free' ? 9 : 16) * h * Math.sqrt(1.5 / Math.max(len0, 0.4))); if (!(a.m === 'hold' && a.out)) for (i = a.out ? 3 : 1; i < (a.m === 'free' ? n + 1 : n - nl); i++) { var gy = env.terrain(P[i][0], P[i][2]) + 0.7 * lerp(A.r[0], A.r[1], i / n); if (P[i][1] < gy) P[i][1] = gy; }
    // what it swallows or pumps runs along it as a swelling, towards the body
    if (a.m === 'hold' || a.m === 'grip' && a.u > 0.12 * V.mass * G0) { if (a.swell < 0) a.swell = 1; } if (a.swell >= 0) { a.swell -= h * (a.m === 'hold' ? 1.3 : 2.4); if (a.swell < -0.15) a.swell = -1; }
  }

  /* No link turns faster than flesh can, and none against the one before it by more than some 50 degrees: from the root outwards, each is led from where it
     pointed to where it is to point. What is missing at the end, where it holds on, is shared out along it. */
  function toward(d, to, most) { var c = clamp(dot(d, to), -1, 1), an = Math.acos(c); if (an <= most) return to; var w = cross(d, to), l = len(w); if (l < 1e-6) { w = cross(d, Math.abs(d[1]) < 0.9 ? Y : [1, 0, 0]); l = len(w); } return unit(spun(d, mul(w, 1 / l), most)); }
  function steady(P, O, n, end, pinned, seg, most) {
    var q = P[0], d = null, i, k, fix = pinned ? P[end].slice() : null, N = [q]; for (i = 1; i <= end; i++) { var u = sub(P[i], P[i - 1]), l = len(u), o = sub(O[i], O[i - 1]), lo = len(o); u = l > 1e-9 ? mul(u, 1 / l) : d || Y; if (lo > 1e-9) u = toward(mul(o, 1 / lo), u, most); if (d) u = toward(d, u, 0.87); d = u; q = mad(q, u, clamp(l, 0.75 * seg, 1.3 * seg)); N.push(q); }
    if (pinned) { var e = sub(fix, N[end]); for (i = 1; i <= end; i++) { k = i / end; P[i] = mad(N[i], e, k * k * (3 - 2 * k)); } } else for (i = 1; i <= end; i++) P[i] = N[i];
  }

  // ------------------------------------------------------------------ where its arms may go
  /* An arm cannot leave the body any way it likes: it comes out the way it grew, and only further along is it free to go elsewhere. Nor does it go through what is hard
     about the body, a shell or a trunk. Only for bodies that say so:
       { body:  [{ shape: 'disc', at, axis, radius, half }              a thick disc with a round rim: at the distance d from its middle, half * sqrt(1 - (d / radius)^8) to either side
                 { shape: 'tube', from, to, radius: [there, here] }],   round, its ends flat
         limbs: [{ dir, spread, inside }] }                             for each arm (null: free): the way its first link points at rest, how far it may turn from that (radians), and how much of
                                                                        its length lies in flesh: so far it keeps to that, and from there on it is outside the body
     all seen from the middle of the body. `open` makes it from what a file says, which is seen from the bones. */
  var FREE = 4.5;      // radians an arm gains for each of its lengths once it is out
  function limits(o, V) {
    var solid = (o.body || []).filter(function (b) { return b.shape === 'disc' || b.shape === 'tube'; }).map(function (b) { return b.shape === 'disc' ? { shape: 'disc', at: b.at, axis: unit(b.axis), radius: b.radius, half: b.half } : b; });
    return { body: solid, limbs: V.arms.map(function (A, e) {
      var b = (o.limbs || [])[e], n = V.n, lim = [], out = [], k; if (!b || !b.dir) return null; var inside = b.inside || 0, spread = b.spread == null ? 0.45 : b.spread, c = inside / A.len, d = unit(b.dir), go = mad(A.at, d, inside); for (k = 0; k <= n; k++) { lim.push(spread + FREE * Math.max(0, (k - 1) / n - c)); out.push(k ? smooth(0, 1, (k / n - c) / 0.12 + 0.3) : 0); }
      // one that comes out of a face of a disc never goes over to the other
      return { dir: d, go: go, lim: lim, out: out, side: solid.map(function (q) { if (q.shape !== 'disc') return 0; var h = dot(sub(go, q.at), q.axis); return Math.abs(h) > 0.8 * q.half ? (h < 0 ? -1 : 1) : 0; }) };
    }) };
  }
  // how far from the way arm a grew the place p lies, seen from where it comes out (radians)
  function aside(S, V, a, p) { var K = V.limits.limbs[a.i]; return K && p && !a.out ? Math.acos(clamp(dot(unit(home(S.R, sub(p, add(S.pos, body(S.R, K.go))))), K.dir), -1, 1)) : 0; }
  // no link points further from the axis than it may. What its end loses by that is shared out along it, so that what holds stays where it holds as long as it can reach
  function rooted(P, axis, lim) {
    var n = P.length - 1, lens = [], fine = true, k, it, q = P, o, e, d, l; for (k = 1; k <= n; k++) { d = sub(P[k], P[k - 1]); l = len(d); lens.push(l); if (fine && lim[k] < PI && dot(d, axis) < l * Math.cos(lim[k]) - 1e-9) fine = false; } if (fine) return P;
    for (it = 0; ; it++) { o = [P[0]]; for (k = 1; k <= n; k++) { d = sub(q[k], q[k - 1]); l = len(d); o.push(mad(o[k - 1], lim[k] < PI ? toward(axis, unit(d, axis), lim[k]) : unit(d, axis), clamp(l, 0.85 * lens[k - 1], 1.15 * lens[k - 1]))); } e = sub(P[n], o[n]); if (it === 5 || len(e) < 0.01) return o; q = o.map(function (v, i) { return mad(v, e, smooth(0, 1, i / n)); }); }
  }
  // the nearest way out of one part of the body, for a place q on an arm that is r thick there; null if it is not in it
  function wayOut(b, q, r, side) {
    var h, d, R, l, f; if (b.shape === 'disc') { l = sub(q, b.at); h = dot(l, b.axis); f = mad(l, b.axis, -h); d = len(f); R = b.radius + r; if (d >= R) return null; var T = (b.half + r) * Math.sqrt(1 - Math.pow(d / R, 8)), s = side || (h < 0 ? -1 : 1), a = T - s * h; if (Math.abs(h) >= T) return null; return a <= R - d || d < 0.3 * R ? mul(b.axis, s * a) : mul(f, (R - d) / d); }
    var ax = sub(b.to, b.from), L = len(ax), u = mul(ax, 1 / (L || 1)); h = dot(sub(q, b.from), u); if (h < -r || h > L + r) return null; f = sub(q, mad(b.from, u, h)); d = len(f); R = lerp(b.radius[0], b.radius[1], clamp(h / (L || 1), 0, 1)) + r; if (d >= R) return null; return L + r - h < R - d || d < 1e-4 ? mul(u, L + r - h) : mul(f, (R - d) / d);
  }
  function confine(S, V, a, env) {
    var K = V.limits.limbs[a.i], A = V.arms[a.i], n = V.n, P = a.P, k; if (!K || a.out || a.hide) return; var N = rooted(P, body(S.R, K.dir), K.lim), holds = a.m === 'grip' || a.m === 'hold';
    for (k = 1; k <= n; k++) {
      var p = N[k], r = lerp(A.r[0], A.r[1], k / n); if (K.out[k]) V.limits.body.forEach(function (b, i) { var w = wayOut(b, home(S.R, sub(p, S.pos)), r, K.side[i]); if (w) p = mad(p, body(S.R, w), K.out[k]); }); if (p === P[k]) continue;
      if (!holds) { var g = env.terrain(p[0], p[2]) + 0.5 * r; if (p[1] < g) p = [p[0], g, p[2]]; } a.Q[k] = add(a.Q[k], sub(p, P[k])); P[k] = p;
    }
  }

  // ------------------------------------------------------------------ which way its under side looks
  /* The frames along it are carried from its root without any twist of their own; then it is turned, little by little towards its tip, so that its suckers
     are on what it holds. */
  function underOf(d) { var u = off([0, -1, 0], d); return len(u) > 0.25 ? unit(u) : unit(off([0, 0, d[1] > 0 ? 1 : -1], d)); }
  function along(P, n, i) { var a = P[i > 0 ? i - 1 : 0], b = P[i < n ? i + 1 : n], d = sub(b, a), l = len(d); return l > 1e-7 ? mul(d, 1 / l) : null; }
  function frames(P, n, u0, d0, twist, to) {      // [under, along] at each point
    var o = [], t = along(P, n, 0) || d0, u = unit(off(u0, t), underOf(t)), i; to = to || n; for (i = 0; i <= n; i++) { var s = i ? along(P, n, i) || t : t, c, w = cross(t, s), l = len(w); if (l > 1e-7) { c = Math.atan2(l, dot(t, s)); u = spun(u, mul(w, 1 / l), c); } u = unit(off(u, s), underOf(s)); t = s; o.push([twist ? spun(u, t, twist * smooth(0, to, i)) : u, t]); } return o;
  }
  function spun(v, k, a) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), q = cross(k, v); return [v[0] * c + q[0] * s + k[0] * d, v[1] * c + q[1] * s + k[1] * d, v[2] * c + q[2] * s + k[2] * d]; }
  function turnOver(S, V, a, env, h) {
    var n = V.n, want = 0, A = V.arms[a.i]; if (a.hide) return; if (a.m === 'grip' || a.m === 'hold') { var k = n - Math.round(n * (a.m === 'hold' ? 0.42 : 0.22)), it = a.m === 'hold' && env.items ? env.items[a.item] : null, to = it ? sub(it.p, a.P[k]) : mul(a.N, -1), f = frames(a.P, n, a.out ? underOf(a.N) : body(S.R, underOf(A.dir)), a.out ? a.N : body(S.R, A.dir), 0)[k], g = off(to, f[1]); if (len(g) > 0.05) { g = unit(g); want = Math.atan2(dot(cross(f[0], g), f[1]), dot(f[0], g)); want = (a.tw || 0) + wrap(want - (a.tw || 0)); if (Math.abs(want) > 4) want = wrap(want); } else want = a.tw || 0; }
    a.tw = (a.tw || 0) + clamp((want - (a.tw || 0)) * ease(a.m === 'free' ? 3 : 10, h), -7 * h, 7 * h);
    // each place along it goes on looking the way it did, and comes round to where it should look in its own time: so nothing ever flips over
    var Fr = frames(a.P, n, a.out ? underOf(a.N || Y) : body(S.R, underOf(A.dir)), a.out ? a.N || Y : body(S.R, A.dir), a.tw, Math.round(0.8 * n)), i, was = 0; if (!a.U) { a.U = Fr.map(function (f) { return f[0]; }); return; }
    for (i = 0; i <= n; i++) { var v = off(a.U[i], Fr[i][1]), lv = len(v); v = lv > 0.15 ? mul(v, 1 / lv) : i ? unit(off(a.U[i - 1], Fr[i][1]), Fr[i][0]) : Fr[i][0]; var an = Math.atan2(dot(cross(v, Fr[i][0]), Fr[i][1]), dot(v, Fr[i][0])); an = was + wrap(an - was); was = an; a.U[i] = spun(v, Fr[i][1], clamp(an * ease(9, h), -9 * h, 9 * h)); }
  }

  // ------------------------------------------------------------------ what is seen
  function pose(S, V, env) { if (!S.arms[0] || !S.arms[0].root) S.arms.forEach(function (a) { a.root = a.out || rootOf(S, V, a); }); S.pose = { root: S.pos, chest: S.pos, head: S.pos, heading: S.h, legs: [], props: [], at: S.pos, R: S.R, lumps: S.lumps.map(function (l) { return l.p; }), arms: S.arms.map(function (a) { var A = V.arms[a.i], n = V.n, thin = Math.sqrt(A.len / Math.max(a.L, 0.3 * A.len)), deep = a.out && a.L < A.len ? a.L / A.len : 1; if (deep < 1) thin = 1; return { p: a.P, hide: !!a.hide, how: a.m, u: a.u, look: a.U || null, r: a.P.map(function (_, i) { var f = 1 - deep * (1 - i / n), b = a.swell >= 0 ? 0.55 * Math.exp(-Math.pow((f - a.swell) / 0.09, 2)) : 0; return lerp(A.r[0], A.r[1], f) * clamp(thin, 0.55, 1.6) * (1 + b); }) }; }) }; }

  // ------------------------------------------------------------------ a model of one
  /* Any file with arms made of lines of bones: Tentacle1_1, Tentacle1_2 ... (or Arm, Feeler, Tendril with two numbers), three lines or more of four bones
     or more. What the file says of itself (asset.extras.clio.tentacles) is its style and measures; the rest is measured on its skin. Its soft body may have bones of its
     own, Core_1, Core_2 ..., which then go with the lumps. Where its arms may go it says in asset.extras.limits (`limits` above). */
  var ARM = /^(.*(?:tentacle|tendril|feeler|cirrus|arm)[a-z]*?[ _.-]*\d+|.*(?:tentacle|tendril|feeler)[^0-9]*)[ _.-]+(\d+|end)$/i, TAIL = /(?:^|[ _.:-])(end|tip|nub)$/i;
  return function (Glb) {
    function at4(M, v) { return [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]; }
    // what a file says of where its limbs may go (asset.extras.limits), seen from the middle of the body. Its places are in the space of `bone`, its directions in that of `parent`
    function told(L, n, rest, lines, mid) {
      function by(name) { for (var i = 0; i < n.length; i++) if (n[i].name === name) return rest[i]; return null; }
      function way(M, v) { return unit([M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]]); }
      function size(M) { return len([M[0], M[1], M[2]]); }
      return { body: (L.body || []).map(function (b) { var M = by(b.bone), s; if (!M) return {}; s = size(M); return b.shape === 'disc' ? { shape: 'disc', at: sub(at4(M, b.at), mid), axis: way(M, b.axis), radius: s * b.radius, half: s * b.half } : b.shape === 'tube' ? { shape: 'tube', from: sub(at4(M, b.from), mid), to: sub(at4(M, b.to), mid), radius: [s * b.radius[0], s * b.radius[1]] } : {}; }),
        limbs: lines.map(function (l) { var b = (L.limbs || []).filter(function (q) { return q.bone === n[l[0]].name; })[0], M = b && by(b.parent); return b && M ? { dir: way(M, b.dir), spread: b.spread, inside: (b.inside || 0) * size(M) } : null; }) };
    }
    function open(src, opt) {
      var g = src && src.nodes ? src : Glb.read(src), n = g.nodes, rest = Glb.worldOf(g), by = {}, order = [], ext = g.json.asset && g.json.asset.extras || {}, own = (ext.clio || {}).tentacles || {}; function pos(i) { return [rest[i][12], rest[i][13], rest[i][14]]; }
      n.forEach(function (q, i) { var m = ARM.exec(String(q.name || '').replace(/^.*[:|]/, '')); if (!m) return; if (!by[m[1]]) { by[m[1]] = []; order.push(m[1]); } by[m[1]].push(i); });
      var lines = order.map(function (k) { var l = by[k].filter(function (i) { return by[k].indexOf(n[i].parent) < 0; }); if (l.length !== 1) return null; var o = [l[0]], a = l[0]; for (;;) { var c = by[k].filter(function (i) { return n[i].parent === a; }); if (c.length !== 1) break; a = c[0]; o.push(a); } return o; }).filter(function (o) { return o && o.length >= 4; }); if (lines.length < 3) return null;
      var hull = n.map(function (q, i) { return i; }).filter(function (i) { return /^(body|core|root|hips)$/i.test(String(n[i].name || '')); })[0]; if (hull == null) hull = n[lines[0][0]].parent; var core = []; n.forEach(function (q, i) { if (/^core_\d+$/i.test(String(q.name || ''))) core.push(i); });
      // how thick each is, and how large the body: by the bone that holds each corner most
      var skin = {}, top = -1e9, low = 1e9; n.forEach(function (q, i) { if (q.mesh == null || q.skin == null) return; var js = g.json.skins[q.skin].joints, ib = g.array(g.json.skins[q.skin].inverseBindMatrices), M = js.map(function (j, e) { return Glb.mul(rest[j], Array.prototype.slice.call(ib, 16 * e, 16 * e + 16)); }); g.json.meshes[q.mesh].primitives.forEach(function (p) { if (p.attributes.JOINTS_0 == null) return; var P = g.array(p.attributes.POSITION), J = g.array(p.attributes.JOINTS_0), W = g.array(p.attributes.WEIGHTS_0), c = P.length / 3, k, e; for (k = 0; k < c; k++) { var b = 0; for (e = 1; e < 4; e++) if (W[4 * k + e] > W[4 * k + b]) b = e; var v = at4(M[J[4 * k + b]], [P[3 * k], P[3 * k + 1], P[3 * k + 2]]); (skin[js[J[4 * k + b]]] = skin[js[J[4 * k + b]]] || []).push(v); top = Math.max(top, v[1]); low = Math.min(low, v[1]); } }); });
      function thick(l, k, or) { var v = skin[l[k]], a = pos(l[k]), d = unit(sub(pos(l[Math.min(k + 1, l.length - 1)]), pos(l[Math.max(0, k - 1)]))), s = []; if (!v) return or; v.forEach(function (q) { s.push(len(off(sub(q, a), d))); }); s.sort(function (x, y) { return x - y; }); return s[Math.floor(0.6 * s.length)] || or; }
      var mid = pos(hull), links = Math.max.apply(null, lines.map(function (l) { return l.length; })) - 1, arms = lines.map(function (l) { var d = unit(sub(pos(l[l.length - 1]), pos(l[0]))), L = 0, k, e = TAIL.test(String(n[l[l.length - 1]].name || '')); for (k = 1; k < l.length; k++) L += dist(pos(l[k]), pos(l[k - 1])); if (!e) L *= l.length / (l.length - 1); var r0 = thick(l, 0, 0.05 * L), r1 = Math.min(thick(l, l.length - (e ? 2 : 1), 0.01 * L), 0.9 * r0); return { at: sub(pos(l[0]), mid), dir: d, len: L, r: own.thick ? [own.thick, own.tip || 0.2 * own.thick] : [r0, Math.max(r1 - (r0 - r1) / l.length, 0.06 * r0)] }; });
      var far = 0; [hull].concat(core).forEach(function (i) { (skin[i] || []).forEach(function (v) { far = Math.max(far, dist(v, mid)); }); }); var r = own.r || (far > 0 ? 0.9 * far : Math.max.apply(null, arms.map(function (a) { return len(a.at); })) * 1.2) || 0.2, o = {}; Object.keys(own).forEach(function (k) { o[k] = own[k]; }); o.arms = arms; o.r = r; o.n = clamp(links, 6, 20); if (core.length >= 3) o.lumps = core.map(function (i) { return { at: sub(pos(i), mid), r: (own.lump || 0.62 * r) }; });
      o.limits = ext.limits && !(opt && opt.limits === false) ? told(ext.limits, n, rest, lines, mid) : null; var V = character(o), line = {}; lines.forEach(function (l, a) { l.forEach(function (i, k) { line[i] = [a, k / (l.length - 1), k]; }); }); var R0 = lines.map(function (l) { var P = l.map(pos), d = arms[lines.indexOf(l)].dir; return { f: frames(P, P.length - 1, underOf(d), d, 0), r: P.map(function (_, k) { var A = arms[lines.indexOf(l)]; return lerp(A.r[0], A.r[1], k / (P.length - 1)); }) }; });
      /* One matrix for each bone. Each keeps its shape and is made larger or smaller as a whole; that an arm gets longer comes of the bones going apart, the skin between
         two of them following both. So it can be written into a file as it is (bake), and any engine plays it. */
      function put(A, B, s, p, c) { var m = new Array(16), i, j; for (j = 0; j < 3; j++) { for (i = 0; i < 3; i++) m[4 * j + i] = s * (A[0][i] * B[0][j] + A[1][i] * B[1][j] + A[2][i] * B[2][j]); m[4 * j + 3] = 0; } for (i = 0; i < 3; i++) m[12 + i] = p[i] - (m[i] * c[0] + m[4 + i] * c[1] + m[8 + i] * c[2]); m[15] = 1; return m; }
      var over = {}; for (var up9 = n[hull].parent; up9 >= 0; up9 = n[up9].parent) over[up9] = true; n.forEach(function (q, i) { if (q.skin != null) over[i] = true; });      // (what it all hangs from stays where it is)
      function three(f) { return [cross(f[0], f[1]), f[0], f[1]]; }
      function world(S, scale) {
        var s = scale || 1, D = new Array(n.length), i, E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], W = new Array(n.length); function big(p) { return mul(p, s); }
        D[hull] = put(S.R, E, s, big(S.pos), mid); core.forEach(function (c, k) { var l = S.lumps[k]; if (l) D[c] = put(S.R, E, s, big(l.p), pos(c)); });
        lines.forEach(function (l, a) { var q = S.pose.arms[a], A = V.arms[a], N = V.n, m = l.length - 1, P = q.p, r = q.r, arm = S.arms[a]; if (m !== N) { P = []; r = []; for (i = 0; i <= m; i++) { var x = N * i / m, e = Math.min(N - 1, Math.floor(x)); P.push(mix(q.p[e], q.p[e + 1], x - e)); r.push(lerp(q.r[e], q.r[e + 1], x - e)); } } var d0 = arm.out ? arm.N || Y : body(S.R, A.dir), F = frames(P, m, arm.out ? underOf(d0) : body(S.R, underOf(A.dir)), d0, 0); if (q.look) F.forEach(function (f, k) { f[0] = unit(off(q.look[m === N ? k : Math.round(N * k / m)], f[1]), f[0]); }); l.forEach(function (c, k) { var z = q.hide ? 0.002 : clamp(r[k] / R0[a].r[k], 0.02, 3); D[c] = put(three(F[k]), three(R0[a].f[k]), s * z, big(P[k]), pos(c)); }); });
        for (i = 0; i < n.length; i++) { var b = i; while (b >= 0 && !D[b]) b = n[b].parent; W[i] = b >= 0 ? Glb.mul(D[b], rest[i]) : over[i] ? rest[i].map(function (v, e) { return e === 15 || e % 4 === 3 ? v : v * s; }) : Glb.mul(D[hull], rest[i]); } return W;
      }
      return { glb: g, nodes: n, character: V, arms: lines, hull: hull, core: core, rest: rest, world: world, height: Math.max(top - Math.min(low, 0), 0.1), sound: own.sound || null };
    }

    // ------------------------------------------------------------------ clips
    /* No two rounds of it are alike, so a clip that goes round is a long one whose end runs over into its beginning. In place, looking the way the file does; `speed` is
       what to carry it on with. */
    var CLIPS = ['idle', 'move', 'strike', 'up'];
    function record(m, o) {
      o = o || {}; var V = m.character, Q = STYLES[V.style], fps = o.fps || 24, flat = { terrain: function () { return 0; } }, out = [];
      function still(S, x) { var a = PI / 2 - S.h, c = Math.cos(a), s = Math.sin(a); function q(v) { return [c * v[0] - s * v[2], v[1], s * v[0] + c * v[2]]; } function p(v) { return q([v[0] - x, v[1], v[2] - S.pz0]); } return { pos: p(S.pos), R: S.R.map(q), lumps: S.lumps.map(function (l) { return { p: p(l.p) }; }), arms: S.arms.map(function (b) { return { out: b.out ? p(b.out) : null, N: q(b.N || Y) }; }), pose: { arms: S.pose.arms.map(function (b) { return { p: b.p.map(p), r: b.r.slice(), hide: b.hide, look: b.look ? b.look.map(q) : null }; }) } }; }
      function blend(A, B, t) { return { pos: mix(A.pos, B.pos, t), R: (function () { var R = A.R.map(function (v, i) { return mix(v, B.R[i], t); }); R[2] = unit(R[2], A.R[2]); R[1] = unit(off(R[1], R[2]), A.R[1]); R[0] = cross(R[1], R[2]); return R; })(), lumps: A.lumps.map(function (l, i) { return { p: mix(l.p, B.lumps[i].p, t) }; }), arms: (t < 0.5 ? A : B).arms, pose: { arms: A.pose.arms.map(function (a, i) { var b = B.pose.arms[i]; return { p: a.p.map(function (p, k) { return mix(p, b.p[k], t); }), r: a.r.map(function (r, k) { return lerp(r, b.r[k], t); }), hide: a.hide && b.hide, look: a.look && b.look ? a.look.map(function (p, k) { return unit(mix(p, b.look[k], t), p); }) : a.look || b.look }; }) } }; }
      (o.clips || CLIPS).forEach(function (name) {
        var v = 0, T = 6, env = flat, S = create(V, env, {}), dt = 1 / fps, fr = [], i, n, over = Math.round(0.8 * fps), inp = { speed: 0 }; setSeed(S, o.seed || 7); S.pz0 = 0; if (name === 'move') { if (Q.fixed || Q.under) return; v = o.speed || 0.6 * V.vmax; T = 8; inp = { speed: v }; } else if (name === 'up' ? !Q.under : name !== 'idle' && name !== 'strike') return; if (Q.under) inp.show = true;
        if (name === 'strike') { env = { terrain: flat.terrain, items: [{ p: [0.95 * V.L + V.r, 0.35, 0], r: Math.max(0.12, 0.45 * V.r), m: 0.12 * V.mass, slip: 9 }] }; T = 3.2; }
        if (name !== 'up') for (i = 0; i < 3 * fps; i++) step(S, V, inp, {}, env, dt); var x0 = S.px, t0 = S.t; S.pz0 = S.pz; n = Math.round(T * fps); var loop = name === 'idle' || name === 'move', X = [], all = [];
        for (i = 0; i <= n + (loop ? over : 0); i++) { X.push(S.px); all.push(JSON.parse(JSON.stringify({ pos: S.pos, R: S.R, px: S.px, h: S.h, pz0: S.pz0, lumps: S.lumps, arms: S.arms.map(function (b) { return { out: b.out || null, N: b.N }; }), pose: { arms: S.pose.arms } }))); S.events.length = 0; step(S, V, name === 'strike' ? { speed: 0, hunt: i > 0.3 * fps, show: true, swallow: Q.under } : inp, {}, env, dt); }
        var w = v ? (X[n] - X[0]) / (n * dt) : 0; fr = all.map(function (q, i) { return still(q, x0 + w * i * dt); }); if (loop) { for (i = 0; i < over; i++) fr[i] = blend(fr[n + i], fr[i], smooth(0, over, i)); fr.length = n; } out.push({ name: name, loop: loop, duration: T, speed: w, frames: fr });
      }); return out;
    }
    // the clips, written into the file: every bone turned, moved and made larger or smaller
    function bake(m, clips, o) {
      o = o || {}; var g = m.glb, n = m.nodes, json = JSON.parse(JSON.stringify(g.json, function (k, v) { return k === 'cache' ? undefined : v; })), parts = [g.bin], size = g.bin.length; json.animations = (o.keep && json.animations || []).filter(function (a) { return !clips.some(function (c) { return c.name === a.name; }); });
      function local(W, i) { var p = n[i].parent; return Glb.split(p < 0 ? W[i] : Glb.mul(Glb.inv(W[p]), W[i])); }
      function put(arr, type, lo, hi) { while (size % 4) { parts.push(new Uint8Array(1)); size++; } var u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: u.length }); parts.push(u); size += u.length; var a = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: arr.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type: type }; if (lo) { a.min = lo; a.max = hi; } json.accessors.push(a); return json.accessors.length - 1; }
      var moved = {}; m.arms.forEach(function (l) { l.forEach(function (i) { moved[i] = true; }); }); m.core.concat([m.hull]).forEach(function (i) { moved[i] = true; }); var base = n.map(function (_, i) { return moved[i] ? local(m.rest, i) : null; });
      clips.forEach(function (c) {
        var fr = c.loop ? c.frames.concat([c.frames[0]]) : c.frames, k = fr.length, an = { name: c.name, channels: [], samplers: [] }, tm = new Float32Array(k), i, ti; for (i = 0; i < k; i++) tm[i] = c.duration * i / (k - 1); ti = put(tm, 'SCALAR', [0], [tm[k - 1]]); var L = fr.map(function (S) { var W = m.world(S, 1); return n.map(function (_, i) { return moved[i] ? local(W, i) : null; }); });
        n.forEach(function (_, i) { if (!moved[i]) return; var r = new Float32Array(4 * k), t = new Float32Array(3 * k), s = new Float32Array(3 * k), e, a; for (e = 0; e < k; e++) { var l = L[e][i], sg = e && l.r[0] * r[4 * e - 4] + l.r[1] * r[4 * e - 3] + l.r[2] * r[4 * e - 2] + l.r[3] * r[4 * e - 1] < 0 ? -1 : 1; for (a = 0; a < 4; a++) r[4 * e + a] = sg * l.r[a]; for (a = 0; a < 3; a++) { t[3 * e + a] = l.t[a]; s[3 * e + a] = l.s[a]; } } [['rotation', r, 'VEC4'], ['translation', t, 'VEC3'], ['scale', s, 'VEC3']].forEach(function (q) { an.samplers.push({ input: ti, output: put(q[1], q[2]), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: i, path: q[0] } }); }); });
        an.extras = { loop: !!c.loop, speed: c.speed || 0, frames: c.frames.length }; json.animations.push(an);
      });
      Object.keys(moved).forEach(function (i) { var q = json.nodes[i], l = base[i]; delete q.matrix; q.translation = l.t; q.rotation = l.r; q.scale = l.s; }); var bin = new Uint8Array(size), at = 0; parts.forEach(function (p) { bin.set(p, at); at += p.length; }); json.buffers[0] = { byteLength: size }; if (!json.animations.length) delete json.animations; return Glb.write(json, bin);
    }
    return { STYLES: STYLES, character: character, spread: spread, under: underOf, create: create, setSeed: setSeed, step: step, open: open, record: record, bake: bake };
  };
});
