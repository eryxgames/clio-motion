// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The stage's creatures of tentacles (js/tentacles.js): what there is round them to hold on to, to take and to catch, and what is seen of it.

   var Swarm = StageSwarm(a)
     a: { M, T (js/tentacles.js), Fall, G, set, height(x, z), capsule(list, rod, s), figure() -> Promise of { model, shapes }, marked(t, mark), say(text), changed() }
   Swarm.begin(t)                       a new troupe;  Swarm.create(V, env, at, seed) -> S
   Swarm.step(c, k, inp, t, once, env, dt), Swarm.after(t, env, dt)
   Swarm.show(t, s) -> { rods, things, people, puffs }     what is drawn besides the creature itself
   set.arms: { style, nerve, stretch, firm }, set.around: '' | 'pillars', set.prey: '' | 'things' | 'balls' | 'person', set.hunts                   */
var StageSwarm = function (a) {
  'use strict';
  var me = {}, set = a.set, PI = Math.PI, M = a.M, Fall = a.Fall, T = a.T, fig = null, asked = false;
  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; } function smooth(p, q, x) { x = clamp((x - p) / (q - p), 0, 1); return x * x * (3 - 2 * x); } function wrap(x) { return Math.atan2(Math.sin(x), Math.cos(x)); }
  function hash(x, y, k) { var s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); } function any(w) { return hash(w.n++, set.seed, 3.1); }
  var STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1, ease: 1 };

  // ------------------------------------------------------------- pillars with beams between them, for ever in every direction
  function pillars(L) {
    var D = 2.0 * L, H = 2.3 * L, kept = {}; function post(i, j) { return [(i + 0.5) * D + 0.5 * L * (hash(i, j, 1) - 0.5), (j + 0.5) * D + 0.5 * L * (hash(i, j, 2) - 0.5)]; }
    function cell(i, j) { var k = i + ',' + j; if (kept[k]) return kept[k]; var p = post(i, j), g = a.height(p[0], p[1]), h = H * (0.85 + 0.35 * hash(i, j, 3)), o = [{ a: [p[0], g - 0.3, p[1]], b: [p[0], g + h, p[1]], r: 0.062 * L }]; [[1, 0, 4], [0, 1, 5]].forEach(function (e) { if (hash(i, j, e[2]) > 0.62) return; var q = post(i + e[0], j + e[1]), y = g + 0.94 * Math.min(h, H * (0.85 + 0.35 * hash(i + e[0], j + e[1], 3))); o.push({ a: [p[0], y, p[1]], b: [q[0], a.height(q[0], q[1]) - g + y, q[1]], r: 0.046 * L }); }); o.at = p; return kept[k] = o; }
    return function (p, far) { var i0 = Math.floor((p[0] - far) / D) - 1, i1 = Math.floor((p[0] + far) / D), j0 = Math.floor((p[2] - far) / D) - 1, j1 = Math.floor((p[2] + far) / D), o = [], i, j; for (i = i0; i <= i1; i++) for (j = j0; j <= j1; j++) o = o.concat(cell(i, j)); return o; };
  }

  // ------------------------------------------------------------- a troupe, and what lies about for it
  me.restyle = function (m) { var V = m.character, o = m.asBuilt || (m.asBuilt = { style: V.style, nerve: V.nerve, stretch: V.stretch, firm: V.firm, vmax: V.vmax, stated: !!(m.drives && m.drives.stated) }), q = set.arms; V.style = q.style || o.style; V.nerve = q.nerve == null ? o.nerve : q.nerve; V.stretch = q.stretch == null ? o.stretch : q.stretch; V.firm = q.firm == null ? o.firm : q.firm; V.vmax = V.style === o.style ? o.vmax : T.STYLES[V.style].vmax; };
  me.create = function (V, env, at, seed) { var S = T.create(V, env, { x: at[0], z: at[1], h: 0 }); T.setSeed(S, seed); return S; };
  me.begin = function (t) { t.sw = { items: [], clods: [], dust: [], n: 1, man: null, wait: 0, pits: [], holds: null, kind: null }; };
  me.style = function (V) { return T.STYLES[V.style]; };
  function around(w, t, env) { var V = t.cast[0].ch, e = w.env || (w.env = Object.create(env)); if (set.around && !(w.holds && w.holds.L === V.L)) { w.holds = pillars(V.L); w.holds.L = V.L; } e.holds = set.around ? w.holds : null; e.items = w.items; e.keeps = t.cast[0].S; return e; }
  // where something new comes to lie: ahead of it, or, for one that stays where it is, within its reach
  function spot(w, S, V, near, far) { var Q = T.STYLES[V.style], h = Q.fixed ? 6.283 * any(w) : S.h + 1.3 * (any(w) - 0.5), d = Q.fixed ? V.L * (1.0 + 0.5 * any(w)) + V.r : V.L * (near + (far - near) * any(w)), x = S.pos[0] + d * Math.cos(h), z = S.pos[2] + d * Math.sin(h); return [x, a.height(x, z), z]; }
  var KINDS = { crate: { kind: 'crate', r: 0.24, m: 34, half: 0.15 }, stone: { kind: 'stone', r: 0.17, m: 46, half: 0.065, big: 1.25 }, log: { kind: 'log', r: 0.15, m: 40, half: 0.10 }, ball: { kind: 'ball', r: 0.17, m: 9, slip: 0.5 } };
  function fresh(w, S, V, i) { var k = KINDS[set.prey === 'balls' ? 'ball' : ['crate', 'stone', 'log'][i % 3]], g = clamp(V.L / 1.5, 0.4, 1.25), p = spot(w, S, V, 1.3, 2.8), y = 6.283 * any(w), q = { kind: k.kind, r: k.r * g, m: k.m * g * g * g, slip: k.slip, big: (k.big || 1) * g, p: [p[0], p[1] + k.r * g, p[2]], v: [0, 0, 0], R: [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]], w: [0, 0, 0], col: ['#c8553d', '#e0b040', '#4b7f9c'][i % 3] }; return q; }
  function spin(R, w, h) { var l = Math.hypot(w[0], w[1], w[2]); if (l < 1e-6) return R; var k = w.map(function (x) { return x / l; }), A = l * h, c = Math.cos(A), s = Math.sin(A); return R.map(function (v) { var d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d]; }); }

  // ------------------------------------------------------------- somebody who walks by
  /* A person of the library, moved by it as everywhere else. What has an arm round him pulls at him, and that is all it does: he falls, is dragged and lifted as a
     body of his weight is (js/fall.js), and when he is let go he gets up and runs. */
  function somebody(w, t, env) {
    var V = t.cast[0].ch, S = t.cast[0].S, ch = M.CHARACTERS.person, Q = T.STYLES[V.style], e = { terrain: function (x, z) { var y = a.height(x, z); w.pits.forEach(function (p) { var d = Math.hypot(x - p.x, z - p.z); if (d < p.r) y -= p.d * (1 - smooth(0.55 * p.r, p.r, d)); }); return y; } }, h = Q.fixed ? 6.283 * any(w) : S.h + 0.9 * (any(w) - 0.5), d = Math.max(2.0, V.L * (Q.fixed ? 1.9 : 2.1)), P = M.createState(ch, e), x = S.pos[0] + d * Math.cos(h), z = S.pos[2] + d * Math.sin(h); M.setSeed(P, set.seed + w.n);
    M.place(P, ch, e, x, z, h + (Q.fixed || Q.under ? PI + 0.5 * (any(w) < 0.5 ? -1 : 1) : 1.3 * (any(w) < 0.5 ? -1 : 1))); var man = { S: P, ch: ch, env: e, fear: 0, pose: null, F: [0, 0, 0], n: 0, part: any(w) < 0.5 ? 'foot' : 'hips', side: any(w) < 0.5 ? 1 : 0, turn: any(w) < 0.5 ? -1 : 1 }; if (Q.under) man.part = 'foot';
    var it = { kind: 'person', r: man.part === 'foot' ? 0.075 : 0.15, wide: 0.30, m: 75, p: [x, 0.5, z], v: [0, 0, 0], man: man, pulled: function (at, f) { man.F[0] += f[0]; man.F[1] += f[1]; man.F[2] += f[2]; man.n++; } }; man.it = it; M.step(P, ch, { speed: 1, kit: 'hands' }, STYLE, e, 1 / 240); man.pose = P.pose; hold(man); return man;
  }
  function hold(q) { var h = Fall.held(q.S, q.part, q.side); q.it.p = h.p; q.it.v = h.v; if (q.part === 'foot' && q.S.mode !== 'fall') q.it.p[1] += 0.06; }
  function live(w, t, q, env, dt) {
    var S = q.S, c = t.cast[0], V = c.ch, B = c.S, Q = T.STYLES[V.style], f = q.n ? q.F.map(function (x) { return x / q.n; }) : null, dx = S.px - B.pos[0], dz = S.pz - B.pos[2], far = Math.hypot(dx, dz), inp = { speed: 1.15, kit: 'hands' }; q.F = [0, 0, 0]; q.n = 0;
    if (f) { if (S.mode !== 'fall') { var l = Math.hypot(f[0], f[2]) || 1, J = clamp(0.14 * l, 90, 230); Fall.knock(S, q.ch, q.env, { push: [J * f[0] / l, 0, J * f[2] / l], at: q.part === 'foot' ? 'knees' : 'hips', out: false, steady: 0, up: 0.5, rise: { pace: 1.3 } }); } Fall.tug(S, q.part, f, q.side); q.fear = 1; } else if (S.mode === 'fall') Fall.tug(S, q.part, null);
    // he sees it, and runs as long as his fright lasts; otherwise he goes by, round it
    q.fear = Math.max(0, q.fear - 0.45 * dt); var away = Math.atan2(dz, dx), to = q.fear > 0.3 ? away : far > V.L * 3.2 ? away + PI : away + q.turn * (1.45 + 0.5 * clamp((far - 1.6 * V.L) / V.L, -0.8, 1)); inp.speed += 2.9 * smooth(0.25, 0.7, q.fear); inp.heading = S.h + clamp(wrap(to - S.h), -0.9, 0.9);
    q.pose = M.step(S, q.ch, inp, STYLE, q.env, dt); q.pose = S.pose; S.events.forEach(function (e) { if (e.type === 'thud') a.marked(t, { t: t.clock + dt, who: 9, type: 'thud', part: e.part, hard: e.hard, share: e.share, at: e.pos }); }); S.events.length = 0; hold(q);
    if (S.pose.root[1] < a.height(S.px, S.pz) - 1.3) { q.it.gone = true; return false; } return !(far > 7 * V.L && !q.it.by);
  }

  // ------------------------------------------------------------- what each of them is asked
  me.step = function (c, k, inp, t, once, env, dt) {
    var w = t.sw, S = c.S, V = c.ch, Q = T.STYLES[V.style], e = around(w, t, env), q = { speed: inp.speed, steer: inp.steer, high: 1 - 0.5 * (set.crouch || 0), calm: clamp(1 - STYLE.life, 0, 1) }, aim = null, best = 1e9, man = w.man && w.man.it; STYLE.life = a.life(t); q.calm = clamp(1 - STYLE.life, 0, 1); if (inp.heading != null) q.heading = inp.heading; if (once.jump) q.leap = true; if (once.hit) { var hw = S.h + 1.2 + 0.9 * k; q.push = [2.6 * V.mass * Math.cos(hw), 0.9 * V.mass, 2.6 * V.mass * Math.sin(hw)]; } if (once.toss) q.toss = true; if (once.let) q.let = true;
    if (set.hunts && set.prey) { q.hunt = true; if (S.held == null) w.items.forEach(function (i) { if (i.gone || i.by || i.spared > S.t) return; var d = Math.hypot(i.p[0] - S.pos[0], i.p[2] - S.pos[2]); if (d < best) { best = d; aim = i; } }); if (aim && best < 5 * V.L && !set.steer && !Q.fixed && set.speed > 0.02) { q.to = aim.p; q.near = Q.under ? 0.1 : 0.6 * V.L; if (Q.under) q.speed = Math.max(q.speed, 0.8 * V.vmax); } }
    if (Q.under) { q.show = set.hunts ? !aim || best > 2 * V.L : !set.prey; q.swallow = !(once.toss); if (man && man.by === S) pit(w, S, man, dt); }
    // it carries what it has for some seconds, and then throws it away
    if (S.held != null && !Q.under && set.hunts) { c.carry = (c.carry || 0) + dt; if (c.carry > 3.2 + 2 * hash(k, S.took || 0, 9)) { q.toss = true; if (c.carry > 7) q.let = true; } } else if (S.held == null) c.carry = 0;
    c.pose = T.step(S, V, q, STYLE, e, dt); S.events.forEach(function (ev) { heard(w, t, c, k, ev, dt); }); S.events.length = 0;
  };
  // the ground gives way under him
  function pit(w, S, it, dt) { var q = w.pits.filter(function (p) { return p.of === it; })[0], held = S.took == null ? 0 : S.t - S.took; if (!q) w.pits.push(q = { of: it, x: it.p[0], z: it.p[2], r: 1.25, d: 0 }); if (held > 1.2) { q.d = Math.min(3.2, q.d + 1.1 * dt); } else { q.x = it.p[0]; q.z = it.p[2]; } }
  function heard(w, t, c, k, e, dt) {
    var V = c.ch, g = V.L / 1.5, man = w.man; if (man && (e.type === 'emerge' || e.type === 'shoot' || e.type === 'catch' || e.type === 'land') && Math.hypot(e.pos[0] - man.S.px, e.pos[2] - man.S.pz) < 1.5 * V.L) man.fear = Math.min(1, man.fear + (e.type === 'shoot' ? 0.35 : 0.2));
    if (e.type === 'emerge') { w.clods.push({ p: e.pos, r: 1.5 * V.arms[e.arm].r[0], at: t.clock, a: c.S.arms[e.arm], n: w.n++ }); if (w.clods.length > 60) w.clods.shift(); }
    var d = { emerge: [0.20, 5], sink: [0.10, 2], land: [0.16, 4], thud: [0.13, 3], grip: [0.055, 1], leap: [0.15, 4] }[e.type]; if (d && e.what !== 'rod') { var i, y = a.height(e.pos[0], e.pos[2]); for (i = 0; i < d[1]; i++) w.dust.push({ p: [e.pos[0] + d[0] * g * (any(w) - 0.5), y + 0.03 * g, e.pos[2] + d[0] * g * (any(w) - 0.5)], r: d[0] * g * (0.6 + 0.6 * any(w)), at: t.clock, v: [any(w) - 0.5, 0.25 + 0.5 * any(w), any(w) - 0.5], n: w.n }); while (w.dust.length > 90) w.dust.shift(); }
    a.marked(t, { t: t.clock + dt, who: k, type: 'arm', kind: e.type, what: e.what, hard: e.hard, size: V.L, speed: c.S.v, at: e.pos });
  }
  me.after = function (t, env, dt) {
    var w = t.sw, c = t.cast[0], V = c.ch, S = c.S, i; if (w.kind !== set.prey) { w.items.forEach(function (q) { q.gone = true; }); w.kind = set.prey; w.items = []; w.man = null; w.wait = 0.15; t.cast.forEach(function (q) { if (q.S.held != null) { q.S.held = null; q.S.arms.forEach(function (b) { if (b.m === 'hold') { b.m = 'free'; b.A = null; b.item = -1; b.rest = 0.2; } }); } }); }
    if (w.wait > 0) w.wait -= dt; gaze(w, t, dt);
    if (set.prey === 'person') { me.ready(); if (!w.man && w.wait <= 0 && fig) { w.man = somebody(w, t, env); w.items = [w.man.it]; } if (w.man && !live(w, t, w.man, env, dt)) { w.man.it.gone = true; w.pits = []; w.wait = 1.4; w.man = null; } return; }
    if (!set.prey) return; var n = set.prey === 'balls' ? 4 : 3; if (w.wait <= 0) for (i = 0; i < n; i++) { var q = w.items[i]; if (!q || q.gone && t.clock - (q.out || (q.out = t.clock)) > 0.8 || !q.by && Math.hypot(q.p[0] - S.pos[0], q.p[2] - S.pos[2]) > (T.STYLES[V.style].fixed ? 1.1 * V.stretch + 0.4 : 4.2) * V.L && !(q.spared > S.t)) w.items[i] = fresh(w, S, V, i); }
    w.items.forEach(function (q) { if (q.gone) return; var on = q.p[1] < a.height(q.p[0], q.p[2]) + 1.15 * q.r, want = on && !q.by ? [q.v[2] / q.r, 0, -q.v[0] / q.r] : q.by ? [0.4, 0.9, 0.2] : q.w, u = 1 - Math.exp(-(on ? 20 : 4) * dt); q.w = q.w.map(function (x, e) { return x + (want[e] - x) * u; }); if (on && !q.by && Math.hypot(q.v[0], q.v[2]) < 0.15) { q.w = [0, 0, 0]; if (q.kind !== 'ball') { var y = q.R[1], l = Math.hypot(y[0], y[2]); if (l > 0.01) { var s = y[1] < 0 ? -1 : 1, an = Math.asin(clamp(l, 0, 1)) * Math.min(1, 9 * dt); q.R = spin(q.R, [-y[2] / l * an * s / dt, 0, y[0] / l * an * s / dt], dt); } } } q.R = spin(q.R, q.w, dt); });
  };

  // ------------------------------------------------------------- what is seen of it
  // where to look: at it, and a little towards whoever it is after
  function gaze(w, t, dt) { var c = t.cast[0], S = c.S, V = c.ch, Q = T.STYLES[V.style], g = a.height(S.px, S.pz), m = w.man, d = m ? Math.hypot(m.S.px - S.px, m.S.pz - S.pz) : 1e9, f = m ? (Q.under ? 0.85 : 0.42) * (1 - smooth(2.8 * V.L, 5.5 * V.L, d)) : 0, to = [S.px, Q.under ? g + 0.38 * V.L : g + Math.max(0.30 * V.L, 0.72 * (S.y - g)), S.pz], u = w.eye ? 1 - Math.exp(-3 * dt) : 1; w.drawn = (w.drawn || 0) + (f - (w.drawn || 0)) * u; if (m) { to[0] += w.drawn * (m.S.px - S.px); to[2] += w.drawn * (m.S.pz - S.pz); } if (!w.eye || Math.hypot(to[0] - w.eye[0], to[2] - w.eye[2]) > 3 * V.L) w.eye = to; else { var x = 1 - Math.exp(-(Q.under ? 4 : 12) * dt); w.eye = w.eye.map(function (v, i) { return v + (to[i] - v) * (i === 1 ? 1 - Math.exp(-5 * dt) : x); }); } }
  me.eye = function (t) { if (!t.sw.eye) gaze(t.sw, t, 0); return t.sw.eye; };
  me.ready = function () { if (!asked) asked = a.figure().then(function (f) { fig = f; a.changed(); }); return asked; }; me.person = function () { return fig; };
  me.show = function (t, s) {
    var w = t.sw, rods = [], things = [], people = [], puffs = [], c = t.cast[0], V = c.ch; if (!w) return null; var eye = a.eye(); function rod(p, q, r, col) { a.capsule(rods, { a: p, b: q, r: r, col: col }, s); }
    // (a pillar right before the camera gets thin: what it hides is what one came to see)
    function near(q) { var d = [0, 1, 2].map(function (i) { return q.b[i] - q.a[i]; }), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1, t = clamp(((eye[0] / s - q.a[0]) * d[0] + (eye[1] / s - q.a[1]) * d[1] + (eye[2] / s - q.a[2]) * d[2]) / l, 0, 1); return smooth(0.35, 1.0, Math.hypot(eye[0] / s - q.a[0] - t * d[0], eye[1] / s - q.a[1] - t * d[1], eye[2] / s - q.a[2] - t * d[2]) / V.L); }
    if (set.around && w.env && w.env.holds) w.env.holds(c.S.pos, 4.2 * V.L).forEach(function (q) { var nr = near(q); if (nr > 0.03) rod(q.a, q.b, q.r * nr, q.r > 0.055 * V.L ? '#8f938c' : '#79614c'); });
    w.items.forEach(function (q) { if (q.gone || q.man) return; if (q.kind === 'ball') { rod(q.p, null, q.r, q.col); var e = q.R[0], f = q.R[1]; [[e, 1], [e, -1], [f, 1], [f, -1]].forEach(function (z) { rod(q.p.map(function (x, i) { return x + z[1] * 0.45 * q.r * z[0][i]; }), null, 0.57 * q.r, '#efe7d6'); }); return; } var R = q.R, b = q.big * s, h = { crate: 0.15, stone: 0.065, log: 0.10 }[q.kind], o = [0, 1, 2].map(function (i) { return q.p[i] - R[1][i] * h * q.big - (i === 1 ? q.r - h * q.big : 0) * (q.by ? 0 : 1); }); things.push({ kind: q.kind, part: 'scene', m: [R[0][0] * q.big, R[0][1] * q.big, R[0][2] * q.big, 0, R[1][0] * q.big, R[1][1] * q.big, R[1][2] * q.big, 0, R[2][0] * q.big, R[2][1] * q.big, R[2][2] * q.big, 0, o[0], o[1], o[2], 1] }); });
    if (w.man && w.man.pose && fig) people.push(w.man);
    w.clods = w.clods.filter(function (q) { q.out = q.a.out === q.p0 || !q.p0 ? (q.p0 = q.a.out, !q.a.hide) : false; if (q.out) q.last = t.clock; return t.clock - (q.last || q.at) < 5; }); w.clods.forEach(function (q) { var up = smooth(0, 0.18, t.clock - q.at) * (1 - smooth(3.5, 5, t.clock - (q.last || q.at))), i, n = 9; for (i = 0; i < n; i++) { var A = 6.283 * (i + 0.6 * hash(q.n, i, 1)) / n, r = q.r * (1.05 + 0.55 * hash(q.n, i, 2)), x = q.p[0] + r * Math.cos(A), z = q.p[2] + r * Math.sin(A), b = q.r * (0.22 + 0.26 * hash(q.n, i, 3)); rod([x, a.height(x, z) - b + 1.5 * b * up, z], null, b, i % 3 ? '#6b5543' : '#57442f'); } });
    w.dust = w.dust.filter(function (q) { return t.clock - q.at < 1.1; }); w.dust.forEach(function (q) { var g = t.clock - q.at, u = g / 1.1, go = 0.5 * (1 - Math.exp(-4 * g)) * V.L / 1.5; puffs.push((q.p[0] + q.v[0] * go) * s, (q.p[1] + q.v[1] * go * 0.7) * s, (q.p[2] + q.v[2] * go) * s, q.r * (0.5 + 2.2 * Math.sqrt(u)) * s, 0, 0, 0, 2, 0.62, 0.55, 0.46, 0.26 * (1 - u) * Math.min(1, g / 0.04), 6.28 * hash(q.n, q.r, 1)); });
    return { rods: rods, things: things, people: people, puffs: puffs };
  };
  return me;
};
