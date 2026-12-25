// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - easing: a filter for the last bit of jerk
   A body in the core moves by rules that are exact: a foot stops where it lands, a hand is on what it holds, a leg is no longer
   than it is. Where one rule takes over from another, a part can change its speed from one step to the next. Flesh does not. This
   filter leaves a movement alone as long as it is smooth, however quick it is: nothing is late, nothing is rounded off. Where the
   speed of a part breaks - much more than it has been changing just before - the part goes on as it was going, and what
   that puts it beside its place wears off within a tenth of a second.

     var Ease = ClioEase(ClioMotion);      // it adds itself to the core; from then on
     style.ease = 1                        // 0 (or nothing): the movement as the rules have it; up to 1: with all breaks taken out
   S.pose is then the eased one, and S.raw the other.

   What must not be softened is not: a foot that stands stands, a hand stays on what it holds, and blows, shots and falls keep their
   snap (in part). The idea of carrying a jump on as an offset that wears off, in place of blending two movements, is David
   Bollo's inertialization (Gears of War, 2018); here nobody has to say where the jump is.                                          */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioEase = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0]; }
  function finite(p) { return isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2]); }

  // an offset e that wears off, with its speed d: a spring that does not swing, worked out exactly, so that long steps do no harm
  function settle(q, w, dt) { var x = Math.exp(-w * dt), i, c; for (i = 0; i < 3; i++) { c = q.d[i] + w * q.e[i]; q.e[i] = (q.e[i] + c * dt) * x; q.d[i] = c * x - w * q.e[i]; } }

  // how much of a break is let through, by what happened: a blow is a blow
  var SNAP = { fire: 0.85, hit: 0.6, knock: 0.6, thud: 0.5, die: 0.6, strike: 0.5, met: 0.7, punch: 0.5, trip: 0.3, slip: 0.3, impact: 0.4, jump: 0.3 };
  /* One point. floor: how much its speed (m/s, or radians a second for a direction) may always change in a step of 1/120 s; from
     there it is three times what it has been changing by lately. w: how fast what is left beside its place wears off. */
  function part(E, key, x, dt, floor, w, snap, k) {
    var q = E.at[key];
    if (!finite(x)) return x;
    if (!q || q.n !== E.n - 1) { E.at[key] = { x: x, v: null, m: 0, e: [0, 0, 0], d: [0, 0, 0], n: E.n }; return x; }
    var v = mul(sub(x, q.x), 1 / dt), i; q.n = E.n; q.x = x;
    if (!q.v) { q.v = v; return x; }
    var a = sub(v, q.v), l = len(a), lim = (floor + 3 * q.m) * 120 * dt; q.v = v;
    if (l > lim) { var out = k * (1 - snap) * (1 - lim / l); for (i = 0; i < 3; i++) q.d[i] -= a[i] * out; }
    q.m += (Math.min(l, lim) / (120 * dt) - q.m) * (1 - Math.exp(-14 * dt));
    // what is beside its place comes back to it, neither swinging nor dragging
    settle(q, w, dt);
    return add(x, q.e);
  }
  function way(E, key, d, dt, floor, w, snap, k) { return d ? unit(part(E, key, d, dt, floor, w, snap, k)) : d; }

  /* The same for the way a part lies: a quaternion (x y z w) in the frame of what it hangs from. floor in radians a second. For
     whoever turns a pose into bones (js/model.js): there the elbow goes round a thick chest and the hand round a grip, and both can
     change their mind. Called once a picture and not once a step; the time in between is taken from S.now. */
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function log(q) { var s = q[3] < 0 ? -1 : 1, l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), a = 2 * Math.atan2(l, s * q[3]), f = l > 1e-9 ? s * a / l : 2 * s; return [q[0] * f, q[1] * f, q[2] * f]; }
  function exp(v) { var a = len(v), f = a > 1e-9 ? Math.sin(a / 2) / a : 0.5; return [v[0] * f, v[1] * f, v[2] * f, Math.cos(a / 2)]; }
  function turn(S, key, q, floor) {
    var E = S.eased, T = E && (E.turns || (E.turns = {})), p, dt, v, a, l, lim, i, w = 20, out; if (!E || S.now == null || !(E.k > 0)) return q; p = T[key]; dt = p ? S.now - p.t : 0;
    if (!p || dt > 0.1 || dt < -1e-9) { T[key] = { q: q, t: S.now, v: null, m: 0, e: [0, 0, 0], d: [0, 0, 0], out: q }; return q; } if (dt < 1e-9) return p.out;
    v = mul(log(qmul(q, [-p.q[0], -p.q[1], -p.q[2], p.q[3]])), 1 / dt); p.q = q; p.t = S.now; if (!p.v) { p.v = v; return (p.out = q); }
    a = sub(v, p.v); l = len(a); p.v = v; lim = (floor + 3 * p.m) * 120 * dt; if (l > lim) { out = E.k * (1 - (l * dt > 0.25 ? 0 : 0.5) * (E.snap || 0)) * (1 - lim / l);      // (a part that turns over at once has not been struck: it was the rule that turned over)
      for (i = 0; i < 3; i++) p.d[i] -= a[i] * out; }
    p.m += (Math.min(l, lim) / (120 * dt) - p.m) * (1 - Math.exp(-14 * dt)); settle(p, w, dt);
    l = len(p.e); if (l > 2.6) { p.e = mul(p.e, 2.6 / l); } return (p.out = qmul(exp(p.e), q));
  }

  return function (M) {
    var DIRS = { gaze: 1, look: 1, hside: 1, u: 1, f: 1, dir: 1, axis: 1, up: 1, side: 1, t1: 1, t2: 1, hu: 1, cu: 1, across: 1 }, PTS = ['o', 'muzzle', 'body', 'grip', 'gripLow', 'fore', 'magA', 'magB'];
    function step(S, ch, dt, k, ev0) {      // ev0: how many events there were before this step
      var P = S.pose, E = S.eased || (S.eased = { at: {}, n: 0, root: null }), snap = 0, i, j, o = {}, q; k = clamp(k, 0, 1); if (!P || !P.root) return P;
      for (i = ev0 || 0; i < S.events.length; i++) snap = Math.max(snap, SNAP[S.events[i].type] || 0); E.k = k; E.snap = Math.max(snap, (E.snap || 0) * Math.exp(-dt / 0.03));
      E.n++; if (E.root && len(sub(P.root, E.root)) > 0.6 * (ch.L || 1) + 40 * dt) E.n += 2; E.root = P.root;      // (put somewhere else: that is no movement)
      for (q in P) o[q] = P[q];
      var W = 20, shift = {};
      function pt(key, x, floor, w, s) { return x ? part(E, key, x, dt, floor, w || W, s == null ? snap : s, k) : x; }
      function dir(key, x, floor) { return way(E, key, x, dt, floor, W, snap, k); }
      if (P.legs) o.legs = P.legs.map(function (l, i) {
        var r = {}, n, st = l.planted && P.down == null, w = st ? 70 : W, f = st ? 2.2 : 0.16, s = st ? 0 : snap; for (n in l) r[n] = l[n];
        for (n in r) if (n !== 'target' && Array.isArray(l[n]) && l[n].length === 3 && typeof l[n][0] === 'number') r[n] = /^(ankle|heel|toe|ball|foot|tip)$/.test(n) ? pt(n + i, l[n], f, w, s) : DIRS[n] ? dir(n + i, l[n], 0.15) : pt(n + i, l[n], n === 'hip' ? 0.06 : 0.10);      // (a foot that lands stops: that is as it should be)
        return r;
      });
      // a body that is not a person's: every point of it by itself
      if (P.kind !== 'biped') { for (q in P) if (q !== 'legs' && q !== 'size') o[q] = all(q, P[q], q); return o; }
      function all(key, x, name) {
        if (Array.isArray(x)) return x.length === 3 && typeof x[0] === 'number' ? DIRS[name] ? dir(key, x, 0.15) : pt(key, x, 0.06) : typeof x[0] === 'number' ? x : x.map(function (y, i) { return all(key + '.' + i, y, name); });
        if (x && typeof x === 'object') { var r = {}, n; for (n in x) r[n] = n === 'size' || n === 'target' ? x[n] : all(key + '.' + n, x[n], n); return r; }
        return x;
      }
      o.root = pt('root', P.root, 0.05); if (P.chest) o.chest = pt('chest', P.chest, 0.06); if (P.head) o.head = pt('head', P.head, 0.06);
      ['u', 'hu', 'cu', 'side', 'f', 'gaze', 'look', 'hside', 'axis', 'up'].forEach(function (n) { if (Array.isArray(P[n]) && P[n].length === 3) o[n] = dir(n, P[n], n === 'look' ? 1.0 : 0.15); });
      // what is held moves as one piece, and the hands that are on it go with it
      var held = []; if (P.props) o.props = P.props.map(function (p, i) {
        var g = pt('grip' + i + p.kind, p.grip, 0.10), d = dir('dir' + i + p.kind, p.dir, 0.3), u = way(E, 'up' + i + p.kind, p.up, dt, 0.3, W, snap, k), r = {}, n;
        u = unit(sub(u, mul(d, dot(u, d)))); var s0 = cross(p.dir, p.up), s1 = cross(d, u), map = function (x) { var y = sub(x, p.grip); return add(g, add(add(mul(d, dot(y, p.dir)), mul(u, dot(y, p.up))), mul(s1, dot(y, s0)))); };
        for (n in p) r[n] = p[n]; PTS.forEach(function (e) { if (p[e]) r[e] = map(p[e]); }); r.dir = d; r.up = u; held.push({ p: p, map: map }); return r;
      });
      if (P.carry && P.carry.c) { var c = P.carry, cf = dir('carryF', c.f, 0.3), cu = dir('carryU', c.u, 0.3), cc = pt('carry', c.c, 0.10); cu = unit(sub(cu, mul(cf, dot(cu, cf)))); var cs = cross(cf, cu); if (dot(cs, c.side) < 0) cs = mul(cs, -1); o.carry = {}; for (q in c) o.carry[q] = c[q]; o.carry.c = cc; o.carry.f = cf; o.carry.u = cu; o.carry.side = cs;
        held.push({ box: c, map: function (x) { var y = sub(x, c.c); return add(cc, add(add(mul(cf, dot(y, c.f)), mul(cu, dot(y, c.u))), mul(cs, dot(y, c.side)))); } }); }
      // a scabbard goes with the hips; as long as the blade's point is in it, with the blade, and so does the hand that holds it
      if (P.sheath) {
        var sc = P.sheath, w0 = held.length && held[0].p, a0 = 0, sy, so = add(sc.o, sub(o.root, P.root)), sd = sc.dir, su = sc.up, sm, ss0 = cross(sc.dir, sc.up), ss1;
        if (w0) { sy = sub(w0.muzzle, sc.o); a0 = dot(sy, sc.dir); a0 = smooth(0, 0.15, a0) * (1 - smooth(0.03, 0.08, len(sub(sy, mul(sc.dir, a0))))); }
        if (a0 > 0) { sm = held[0].map(sc.o); so = add(mul(so, 1 - a0), mul(sm, a0)); sd = unit(add(mul(sd, 1 - a0), mul(sub(held[0].map(add(sc.o, sc.dir)), sm), a0))); su = add(mul(su, 1 - a0), mul(sub(held[0].map(add(sc.o, sc.up)), sm), a0)); }
        su = unit(sub(su, mul(sd, dot(su, sd)))); ss1 = cross(sd, su); o.sheath = {}; for (q in sc) o.sheath[q] = sc[q]; o.sheath.o = so; o.sheath.dir = sd; o.sheath.up = su; o.sheath.end = add(so, mul(sd, len(sub(sc.end, sc.o))));
        if (sc.held > 0) held.push({ mouth: add(sc.o, mul(sc.dir, 0.03)), map: function (x) { var y = sub(x, sc.o); return add(so, add(add(mul(sd, dot(y, sc.dir)), mul(su, dot(y, sc.up))), mul(ss1, dot(y, ss0)))); } });
      }
      if (P.arms) o.arms = P.arms.map(function (a, i) {
        var r = {}, n, h, on = 0, m = null; for (n in a) r[n] = a[n]; r.shoulder = pt('sh' + i, a.shoulder, 0.08); r.elbow = pt('el' + i, a.elbow, 0.12); h = pt('ha' + i, a.hand, 0.12);
        held.forEach(function (q) { var d = 1e9; if (q.mouth) { if (i) d = len(sub(a.hand, q.mouth)); } else if (q.box) { var y = sub(a.hand, q.box.c); d = Math.abs(Math.abs(dot(y, q.box.side)) - q.box.size.w / 2) + Math.max(0, Math.abs(dot(y, q.box.f)) - q.box.size.d / 2) + Math.max(0, Math.abs(dot(y, q.box.u)) - q.box.size.h / 2); } else [q.p.grip, i ? q.p.fore : null].concat(i ? [q.p.magB] : []).forEach(function (g) { if (g) d = Math.min(d, len(sub(a.hand, g))); }); var w = 1 - clamp((d - 0.03) / 0.09, 0, 1); if (w > on) { on = w; m = q.map(a.hand); } });
        if (on > 0) h = add(mul(h, 1 - on), mul(m, on)); r.hand = h; shift[i] = sub(h, a.hand); return r;
      });
      if (P.item && P.item.c && shift[P.item.hand]) { o.item = {}; for (q in P.item) o.item[q] = P.item[q]; o.item.c = add(P.item.c, shift[P.item.hand]); }
      return o;
    }
    M.eased(step); M.easeTurn = turn; return { step: step, turn: turn };
  };
});
