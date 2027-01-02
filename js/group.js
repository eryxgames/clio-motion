// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Groups: where each of several stands, no nearer to another than so much and no further from the next than so much, within
   an outline if there is one; and how they keep that while they walk. Needs nothing else of the library.

   var g = Group.places({ n: 7, min: 0.8, max: 1.6, shape: 'wedge' })
     n         how many, the first of whom leads
     min       from the middle of one to the middle of any other, at the least (m)
     max       from the middle of one to the middle of whoever is nearest to him, at the most (m); not under min
     shape     loose   no outline: a handful of people, wide rather than deep, the leader in front
               line    side by side; column: one behind the other; wedge: the leader at the point; ring: round an open middle
               box, oval   anyhow, inside an outline
     size      [deep, wide] (m) of the outline. A line is broken into ranks where it would be wider than this, a column into
               files where it would be deeper. 0 or nothing: as much as they need
     seed      another number, another arrangement
     strict    line, column, wedge and ring in exact places: otherwise each is a little off, as far as min and max allow
     lap       (m) a field without ends: who walks out of it in front comes in again at the back, and that is counted as near
   g.at        [[ahead, right] ...] from the leader, who is at [0, 0]
   g.fits      how many found room: fewer than n if the outline is too small for that many at this distance
   g.box       [back, front, left, right]: the outline from the leader (or what they take up, where there is none)
   g.oval      true if that box is an oval's
   g.nearest, g.furthest    the least and the most distance from one to his nearest

   var want = Group.steer(who, places, o)    what each is to do next: [{ speed, heading }] (nothing for the leader)
     who       [{ x, z, v, h }] where each is, how fast he goes and which way; the first leads
     places    g.at
     o         { min, max, trail: [] kept from one time to the next (it holds the way the leader came), turn: how fast the leader
                 turns (rad/s), pace: how much faster than the leader one may go to catch up (1.35), size: how large they are,
                 for how close is close enough (1: people),
                 drives: how far its axles are apart, for what goes on wheels: it cannot step aside, so it comes over as it
                 drives on, waits where it is ahead of its place, and never turns on the spot }
   Everybody walks to his own place by the leader: those beside him turn with him, those behind go where he went. He gives
   way to whoever comes nearer than min, keeps room to stop behind the next, and stands still once he is there. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioGroup = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function wrap(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }
  function dice(seed) { var s = (seed || 1) * 2654435761 % 4294967296 || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // from one place to another, the short way round where the field has no ends
  function apart(a, b, lap) { var x = a[0] - b[0]; if (lap) x -= lap * Math.round(x / lap); return Math.sqrt(x * x + (a[1] - b[1]) * (a[1] - b[1])); }
  function nearest(P, k, lap) { var m = Infinity; for (var i = 0; i < P.length; i++) if (i !== k) m = Math.min(m, apart(P[i], P[k], lap)); return m; }

  /* Anyhow, but never too near and never alone: each new one stands somewhere round one who is there already, between min and
     max from him, if that is inside and no nearer than min to all the others. */
  function strew(n, lo, hi, inside, first, rnd, lap, tight) {
    var P = [first], open = [0], cell = lo / Math.SQRT2, grid = {}, wide = lap ? Math.max(1, Math.floor(lap / cell)) : 0; function key(p) { var c = Math.floor(p[0] / (lap ? lap / wide : cell)); if (lap) c = ((c % wide) + wide) % wide; return [c, Math.floor(p[1] / cell)]; } function put(p, i) { var c = key(p); (grid[c] = grid[c] || []).push(i); } put(first, 0);
    function free(p) { var c = key(p), a, b, q; for (a = -2; a <= 2; a++) for (b = -2; b <= 2; b++) { var x = c[0] + a; if (lap) x = ((x % wide) + wide) % wide; q = grid[[x, c[1] + b]]; if (q) for (var i = 0; i < q.length; i++) if (apart(P[q[i]], p, lap) < lo - 1e-9) return false; } return true; }
    while (P.length < n && open.length) {
      var w = tight ? 0 : Math.floor(rnd() * open.length), o = P[open[w]], done = false; for (var t = 0; t < 30 && !done; t++) {
        var a = 2 * PI * rnd(), u = rnd(), r = lo + (hi - lo) * (tight ? 0.04 * u : u), p = [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)]; if (lap) p[0] -= lap * Math.round(p[0] / lap); if (!inside(p) || !free(p)) continue; put(p, P.length); open.push(P.length); P.push(p); done = true;
      }
      if (!done) open.splice(w, 1);
    }
    return P;
  }
  // as close together as it goes: rows with every second one shifted by half
  function packed(n, lo, deep, wide, inside) {
    var P = [], h = lo * Math.sqrt(3) / 2; for (var r = 0; r * h <= deep + 1e-9; r++) for (var c = 0; c <= wide / lo + 1; c++) { var p = [deep / 2 - r * h, -wide / 2 + (r % 2 ? lo / 2 : 0) + c * lo]; if (inside(p)) P.push(p); }
    P.sort(function (a, b) { return Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]); }); return P.slice(0, n);
  }

  function places(o) {
    var n = Math.max(1, Math.round(o.n || 1)), lo = Math.max(o.min > 0 ? o.min : 0.8, 1e-3), hi = Math.max(o.max > 0 ? o.max : 2 * lo, lo), shape = o.shape || 'loose', rnd = dice(o.seed || 1), S = o.size || [], deep = S[0] > 0 ? S[0] : 0, wide = S[1] > 0 ? S[1] : 0, d = (lo + hi) / 2, P = [], lap = o.lap || 0, box = null, k, i, t;
    if (shape === 'line' || shape === 'column') {
      // ranks or files, and as many of them as it takes
      var line = shape === 'line', most = line ? wide : deep, row = most ? Math.max(1, Math.floor(most / d + 1e-9) + 1) : n; if (most && row * Math.max(1, Math.floor((line ? deep : wide) / d + 1e-9) + 1) < n) { d = lo; row = Math.max(1, Math.floor(most / d + 1e-9) + 1); } var beside = line ? deep : wide, may = beside ? Math.floor(beside / d + 1e-9) + 1 : n;
      for (k = 0; k < n; k++) { var r = Math.floor(k / row), q = k % row, c = line ? (q % 2 ? 1 : -1) * Math.ceil(q / 2) : q; if (r >= may) break; P.push(line ? [-r * d, c * d] : [-c * d, (r % 2 ? 1 : -1) * Math.ceil(r / 2) * d]); }
    } else if (shape === 'wedge') {
      var a = 40 * PI / 180; for (k = 0; k < n; k++) { t = Math.ceil(k / 2); P.push([-t * d * Math.sin(a), (k % 2 ? 1 : -1) * t * d * Math.cos(a)]); }
    } else if (shape === 'ring') {
      var R = n > 1 ? d / (2 * Math.sin(PI / n)) : 0; for (k = 0; k < n; k++) { t = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * PI / n; P.push([R * Math.cos(t), R * Math.sin(t)]); }
    } else {
      var oval = shape === 'oval' || shape === 'loose', free = shape === 'loose' && !deep && !wide, need = n * d * d * (oval ? 1.25 : 1.05) * 0.95, w = wide, h = deep, best = null, gone = 0; if (free) need *= 1.4;
      for (gone = 0; gone < 30; gone++) {
        // an outline nobody gave grows until all have room in it
        var grow = Math.pow(1.06, gone); if (!wide || !deep) { var ar = need * grow, el = oval ? 4 / PI : 1; if (!wide && !deep) { h = Math.sqrt(ar * el / 1.5); w = 1.5 * h; if (n < 4 && !lap) { w = Math.max(w, 2 * d); } } else if (!wide) w = ar * el / deep; else h = ar * el / wide; if (lap) { h = lap; if (!wide) w = ar * el / lap; } }
        var H = h, V = w, inside = oval ? function (p) { return 4 * p[0] * p[0] / (H * H) + 4 * p[1] * p[1] / (V * V) <= 1 + 1e-9; } : function (p) { return (lap || Math.abs(p[0]) <= H / 2 + 1e-9) && Math.abs(p[1]) <= V / 2 + 1e-9; };
        for (t = 0; t < (wide && deep ? 24 : 6); t++) {      // (an outline with room to spare: as far apart as lets everybody in, so that they fill it)
          var wd = wide && deep && t < 12 ? lerp(hi, lo, t / 11) : lo, Q = strew(n, wd, hi, inside, [oval ? 0.40 * h * (free || h > 2 * lo ? 1 : 0) : h > 2 * lo ? 0.40 * h : 0, 0], rnd, lap, wide && deep ? t > 16 : t % 6 === 5); if (!best || Q.length > best.length) { best = Q; box = [h, w]; } if (best.length >= n) break;
        }
        if (best.length >= n) break; if (!lap) { Q = packed(n, lo, h, w, inside); if (Q.length > best.length) { best = Q; box = [h, w]; } if (best.length >= n) break; } if (wide && deep) break;
      }
      P = best; if (free) box = null;
    }
    // each a little off his exact place: no more than leaves everybody between min and max
    if (!o.strict && P.length > 1 && hi > lo && !box && shape !== 'loose') for (k = 1; k < P.length; k++) for (t = 0; t < 8; t++) { var was = P[k], s = (hi - lo) * 0.30 * Math.pow(0.7, t), ag = 2 * PI * rnd(); P[k] = [was[0] + s * Math.cos(ag) * rnd(), was[1] + s * Math.sin(ag) * rnd()]; if (P.every(function (q, i) { var m = nearest(P, i); return m >= lo - 1e-9 && m <= hi + 1e-9; })) break; P[k] = was; }
    // the leader is whoever is furthest in front and nearest the middle
    var L = 0; if (box || shape === 'loose') P.forEach(function (p, i) { if (p[0] - 0.5 * Math.abs(p[1]) > P[L][0] - 0.5 * Math.abs(P[L][1]) + 1e-9) L = i; }); if (L) { t = P[0]; P[0] = P[L]; P[L] = t; }
    var at = P.map(function (p) { return [p[0] - P[0][0], p[1] - P[0][1]]; }), g = { at: at, fits: P.length, oval: shape === 'oval' && !!box, nearest: Infinity, furthest: 0 }, B = [0, 0, 0, 0];
    if (P.length > 1) for (i = 0; i < P.length; i++) { var m1 = nearest(at, i, lap); g.nearest = Math.min(g.nearest, m1); g.furthest = Math.max(g.furthest, m1); }
    if (box) B = [-box[0] / 2 - P[0][0], box[0] / 2 - P[0][0], -box[1] / 2 - P[0][1], box[1] / 2 - P[0][1]]; else at.forEach(function (p) { B = [Math.min(B[0], p[0]), Math.max(B[1], p[0]), Math.min(B[2], p[1]), Math.max(B[3], p[1])]; }); g.box = B; return g;
  }

  /* Where the leader has been: each step of the way, how he faced there, and how far along it was. Those behind him go where
     he went, as people in a column do, and do not swing out like the end of a stick when he turns. */
  function track(T, A, need, u) {
    var L = T[T.length - 1]; if (!L || Math.hypot(A.x - L.x, A.z - L.z) > 3 * u) { T.length = 0; L = null; } if (!L) { T.push({ x: A.x, z: A.z, h: A.h, s: 0 }); return; }
    var d = Math.hypot(A.x - L.x, A.z - L.z); if (d > 0.08 * u) T.push({ x: A.x, z: A.z, h: A.h, s: L.s + d }); while (T.length > 2 && T[T.length - 1].s - T[1].s > need + 1) T.shift();
  }
  function back(T, A, far) {      // the place so far back on his way: [x, z, heading, how much the way bends there]
    var L = T[T.length - 1], s = L.s + Math.hypot(A.x - L.x, A.z - L.z) - far; if (far <= 1e-6 || s >= L.s) { var q = far; return [A.x - q * Math.cos(A.h), A.z - q * Math.sin(A.h), A.h, 0]; }
    for (var i = T.length - 1; i > 0; i--) if (T[i - 1].s <= s) { var a = T[i - 1], b = T[i], k = (s - a.s) / Math.max(b.s - a.s, 1e-9), dh = wrap(b.h - a.h); return [a.x + k * (b.x - a.x), a.z + k * (b.z - a.z), a.h + k * dh, dh / Math.max(b.s - a.s, 1e-9)]; }
    var f = T[0], r = f.s - s; return [f.x - r * Math.cos(f.h), f.z - r * Math.sin(f.h), f.h, 0];      // (before he set out)
  }
  function steer(who, at, o) {
    o = o || {}; var A = who[0], om = o.turn || 0, lo = o.min || 0, hi = o.max > lo ? o.max : 1e9, u = o.size || 1, ru = Math.sqrt(u), pace = o.pace || 1.35, out = [null], n = Math.min(who.length, at.length), T = o.trail || [], need = 0, k, j;
    at.forEach(function (p) { need = Math.max(need, -p[0]); }); track(T, A, need, u); var stands = A.v < 0.06 && Math.abs(om) < 0.05;
    for (k = 1; k < n; k++) {
      var p = who[k], w = back(T, A, Math.max(0, -at[k][0])), c = Math.cos(w[2]), s = Math.sin(w[2]), f = Math.max(0, at[k][0]), r = at[k][1], ex = w[0] + c * f - s * r - p.x, ez = w[1] + s * f + c * r - p.z, off = Math.hypot(ex, ez);
      // as fast as his place moves (further out in a bend: faster), and back to it from where he is
      var on = Math.max(0, A.v * (1 - clamp(w[3], -1.5, 1.5) * r)) + (at[k][0] > -0.3 * u ? -om * r * (A.v < 0.3 ? 1 : 0) : 0), vx = on * c, vz = on * s, go = Math.min(off * 0.9 / ru, (stands ? 1.1 : 0.45 + 0.35 * A.v) * ru); if (off > 1e-6) { vx += ex / off * go; vz += ez / off * go; }
      if (o.drives) {      // (of two who stand face to face the later one waits)
        var L = Math.max(1.7 * o.drives, 0.9 * p.v), along = ex * c + ez * s, across = ez * c - ex * s, top = 1e9, hx = Math.cos(p.h), hz = Math.sin(p.h);
        for (j = 0; j < n; j++) { if (j === k) continue; var e = who[j], ax = e.x - p.x, az = e.z - p.z, ad = Math.hypot(ax, az) || 1e-6, fw = (ax * hx + az * hz) / ad, sd = (az * hx - ax * hz) / ad; if (ad < 1.1 * lo && Math.abs(fw) < 0.9) across -= (sd < 0 ? -1 : 1) * (1.1 * lo - ad); var same = hx * Math.cos(e.h) + hz * Math.sin(e.h); if (fw > 0.55 && (same > -0.3 || k > j)) top = Math.min(top, Math.max(0, e.v * same) + (ad - 0.85 * lo) * 1.1); }
        var v = stands ? (along > 0.10 * lo ? Math.min(0.9 * along, 0.5 + 0.9 * o.drives) : 0) : clamp(on + 0.8 * along, 0, pace * A.v + 0.5 * o.drives); out.push({ speed: clamp(v, 0, Math.max(0, top)), heading: w[2] + clamp(Math.atan2(across, L), -0.75, 0.75) }); continue;
      }
      var tight = 0, m = 1e9, mx = 0, mz = 0, most = 1e9, fx = Math.cos(p.h), fz = Math.sin(p.h);
      for (j = 0; j < n; j++) {
        if (j === k) continue; var q = who[j], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1e-6; if (d < m) { m = d; mx = dx; mz = dz; } if (d < lo) { var x = (lo - d) * 1.6 / ru; vx += dx / d * x; vz += dz / d * x; tight = Math.max(tight, (lo - d) / lo); }
        // behind somebody: no faster than leaves room to stop when he does
        var ahead = -(dx * fx + dz * fz) / d; if (ahead > 0.75) most = Math.min(most, Math.max(0, q.v * (fx * Math.cos(q.h) + fz * Math.sin(q.h))) + Math.max(0, d - lo) * 1.3 / ru);
      }
      if (m > hi && m < 1e8) { vx -= mx / m * Math.min(0.5 * (m - hi), 0.4); vz -= mz / m * Math.min(0.5 * (m - hi), 0.4); }
      var sp = Math.hypot(vx, vz), way = sp > 0.02 ? Math.atan2(vz, vx) : w[2];
      if (stands) {      // he stands: so does everybody who is where he belongs
        var still = p.v < 0.05 ? 0.22 * u : 0.10 * u; if (off < Math.max(still, Math.min(0.12 * lo, 0.35 * u)) && tight < 0.15) { out.push({ speed: 0, heading: A.h }); continue; } sp = clamp(sp, 0.35 * ru, 1.1 * ru); if (p.v > 0.6 * ru && Math.abs(wrap(way - p.h)) > 1.2) { sp = 0; way = p.h; }      // (still running: he stops before he turns back)
      } else { way = w[2] + clamp(wrap(way - w[2]), -0.6, 0.6); sp = clamp((vx * Math.cos(way) + vz * Math.sin(way)), 0.35 * A.v, pace * A.v + 0.15 * ru); }      // (under way nobody turns round for it)
      out.push({ speed: Math.min(sp, most), heading: way });
    }
    return out;
  }
  return { places: places, steer: steer, SHAPES: ['loose', 'line', 'column', 'wedge', 'ring', 'box', 'oval'] };
});
