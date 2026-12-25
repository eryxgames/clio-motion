// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A take: figures recorded frame by frame, and a piece of it that repeats without a jump.

   People who live never do the same step twice, so no stretch of a take ends exactly as it began. The loop is the
   stretch whose end comes closest to its beginning, over a second of movement and not in one frame only; in that
   second the end is turned into the beginning, bone by bone. Each figure has a stretch of its own, played a few
   percent faster or slower so that all come round together.

   frames: [[person, ...], ...], a person { x, y, z: where it is, body, held: capsules (11 numbers each: end, radius,
   end, 0, colour), m: { q: [[x y z w]], t: [[x y z]] } the bones' moves or null, hand: [x y z],
   things: [{ kind, part, m: 4 x 4 }] in the hands, fx: { d, glow } what its shots leave in the air, veil: [x, y, z, how much, ...] what a blade leaves behind it, wings: [{ kind, p, n: corners and normals }],
   scale }. All in the picture's metres but the bones' moves, the things and the wings, which are in the body's own: scale of the first to one of those.

   ClioTake.loop(frames, o)   o { want: frames, slack: how far off that may be, free: frames the start may move, seam: frames; N, match: the length and the
                              first person of another loop, to go in step with } -> { N, D, who: [{ s, n, dx, dz }] }
   ClioTake.at(frames, loop, i)  the people of frame i of the loop; where it wraps, x goes on by D                       */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioTake = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function mixQ(a, b, k) {
    if (!a || !b) return a || b; var s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -k : k, r = 1 - k, x = a[0] * r + b[0] * s, y = a[1] * r + b[1] * s, z = a[2] * r + b[2] * s, w = a[3] * r + b[3] * s, l = Math.sqrt(x * x + y * y + z * z + w * w) || 1; return [x / l, y / l, z / l, w / l];
  }
  function mix3(a, b, k) { return !a || !b ? a || b : [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function mixC(a, b, k) { if (a.length !== b.length) return k < 0.5 ? a : b; var o = new Float32Array(a.length), i; for (i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * k; return o; }
  // the things in the hands: each a place and the way it lies, a 4 x 4 of the body's own measure
  function mixM(a, b, k) {
    var o = [], c, e, l; for (e = 0; e < 16; e++) o[e] = a[e] + (b[e] - a[e]) * k; l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) || 1; for (e = 0; e < 3; e++) o[e] /= l; c = o[0] * o[4] + o[1] * o[5] + o[2] * o[6]; for (e = 0; e < 3; e++) o[4 + e] -= c * o[e]; l = Math.sqrt(o[4] * o[4] + o[5] * o[5] + o[6] * o[6]) || 1; for (e = 0; e < 3; e++) o[4 + e] /= l;
    o[8] = o[1] * o[6] - o[2] * o[5]; o[9] = o[2] * o[4] - o[0] * o[6]; o[10] = o[0] * o[5] - o[1] * o[4]; return o;
  }
  function mixT(a, b, k) { if (!a || !b || a.length !== b.length) return k < 0.5 ? a : b; return a.map(function (t, i) { return t.kind === b[i].kind && t.part === b[i].part ? { kind: t.kind, part: t.part, m: mixM(t.m, b[i].m, k) } : k < 0.5 ? t : b[i]; }); }
  // wings: their corners and which way those face
  function mixV(a, b, k) { if (!a || !b || a.length !== b.length || a[0] && a[0].kind !== b[0].kind) return k < 0.5 ? a : b; return a.map(function (w, i) { return { kind: w.kind, p: mixC(w.p, b[i].p, k), n: mixC(w.n, b[i].n, k) }; }); }
  function mix(a, b, k) {
    if (k <= 1e-4) return a; if (k >= 1 - 1e-4) return b;
    return { scale: a.scale, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, body: mixC(a.body, b.body, k), held: mixC(a.held, b.held, k), hand: mix3(a.hand, b.hand, k), things: mixT(a.things, b.things, k), wings: mixV(a.wings, b.wings, k), fx: k < 0.5 ? a.fx : b.fx, veil: k < 0.5 ? a.veil : b.veil,
      m: a.m && b.m ? { q: a.m.q.map(function (q, i) { return mixQ(q, b.m.q[i], k); }), t: a.m.t.map(function (t, i) { return mix3(t, b.m.t[i], k); }) } : a.m || b.m };
  }
  function moved(p, dx, dz) {
    var g = p.scale || 1;
    function caps(a) { var o = new Float32Array(a), i; for (i = 0; i < o.length; i += 11) { o[i] += dx; o[i + 4] += dx; o[i + 2] += dz; o[i + 6] += dz; } return o; }
    // what a shot leaves in the air: 13 numbers a puff, the first three its place; and the light of it
    function puffs(F) { var d = new Float32Array(F.d), i; for (i = 0; i < d.length; i += 13) { d[i] += dx; d[i + 2] += dz; } return { d: d, glow: F.glow && [F.glow[0] + dx, F.glow[1], F.glow[2] + dz, F.glow[3]] }; }
    function sheet(d) { var o = new Float32Array(d), i; for (i = 0; i < o.length; i += 4) { o[i] += dx; o[i + 2] += dz; } return o; }
    return { fx: p.fx && puffs(p.fx), veil: p.veil && sheet(p.veil), scale: p.scale, x: p.x + dx, y: p.y, z: p.z + dz, body: caps(p.body), held: caps(p.held), hand: p.hand && [p.hand[0] + dx, p.hand[1], p.hand[2] + dz], things: p.things && p.things.map(function (t) { var m = t.m.slice(); m[12] += dx / g; m[14] += dz / g; return { kind: t.kind, part: t.part, m: m }; }), wings: p.wings && p.wings.map(function (w) { var o = new Float32Array(w.p), i; for (i = 0; i < o.length; i += 3) { o[i] += dx / g; o[i + 2] += dz / g; } return { kind: w.kind, p: o, n: w.n }; }), m: p.m && { q: p.m.q, t: p.m.t.map(function (t) { return t && [t[0] + dx / g, t[1], t[2] + dz / g]; }) } };
  }
  function sample(frames, k, f) { var i = Math.min(Math.max(Math.floor(f), 0), frames.length - 1), j = Math.min(i + 1, frames.length - 1); return mix(frames[i][k], frames[j][k], f - i); }
  // how unlike two moments are: the mean square distance of the body's points, each taken from where the body is
  function unlike(a, b) {
    var A = a.body, B = b.body, n = Math.min(A.length, B.length), s = A.length === B.length ? 0 : n * 0.01, i; for (i = 0; i < n; i += 11) { var u = (A[i] - a.x) - (B[i] - b.x), v = A[i + 1] - B[i + 1], w = (A[i + 2] - a.z) - (B[i + 2] - b.z), p = (A[i + 4] - a.x) - (B[i + 4] - b.x), q = A[i + 5] - B[i + 5], r = (A[i + 6] - a.z) - (B[i + 6] - b.z); s += u * u + v * v + w * w + p * p + q * q + r * r; } return s / Math.max(n / 11, 1);
  }
  function stretch(frames, k, lo, hi, want, free, seam, match) {
    var best = null, last = frames.length - 1;
    function cost(s, n) { var c = 0, m = 0, i; for (i = 0; i <= seam; i += 3) { if (s + n + i > last) return 1e9; c += unlike(frames[s + i][k], frames[s + n + i][k]); m++; } return c / m; }
    for (var s = 0; s <= free; s += 2) for (var n = lo; n <= hi; n++) { var c = cost(s, n) * (1 + 0.6 * Math.abs(n - want) / want) + (match ? 0.2 * unlike(frames[s][k], match) : 0); if (!best || c < best.c) best = { s: s, n: n, c: c }; }
    // between two frames: where the parabola through the three costs is lowest
    if (best.n > lo && best.n < hi) { var a = cost(best.s, best.n - 1), b = cost(best.s, best.n), d = cost(best.s, best.n + 1), q = a - 2 * b + d; if (q > 1e-12 && a < 1e8 && d < 1e8) best.n += Math.max(-0.5, Math.min(0.5, 0.5 * (a - d) / q)); }
    return best;
  }
  function loop(frames, o) {
    var seam = o.seam, free = o.free || 0, slack = o.slack || 0.15 * o.want, near = 0.6 * slack, N, who = [], k, D, last = frames.length - 1 - seam - free;
    for (k = 0; k < frames[0].length; k++) {
      var w = k ? stretch(frames, k, Math.round(N - near), Math.min(Math.round(N + near), last), N, free, seam) : o.N ? stretch(frames, 0, Math.round(o.N - near), Math.min(Math.round(o.N + near), last), o.N, free, seam, o.match) : stretch(frames, 0, Math.max(Math.round(o.want - slack), 2), Math.min(Math.round(o.want + slack), last), o.want, free, seam);
      if (!k) N = o.N || Math.round(w.n);
      var a = sample(frames, k, w.s), b = sample(frames, k, w.s + w.n), r = frames[0][k], r0 = frames[0][0]; w.dx = b.x - a.x; w.dz = b.z - a.z; w.x0 = a.x - (r.x - r0.x); w.z0 = a.z - r.z; if (!k) D = Math.abs(w.dx) < 0.3 ? 0 : w.dx; who.push(w);
    }
    return { N: N, D: D, seam: seam, who: who };
  }
  function at(frames, L, i) {
    var turns = Math.floor(i / L.N), j = i - turns * L.N;
    return L.who.map(function (w, k) {
      var f = w.s + j * w.n / L.N, u = j / L.N, p = sample(frames, k, f); if (j < L.seam) { var v = j / L.seam; p = mix(moved(sample(frames, k, f + w.n), -w.dx, -w.dz), p, v * v * (3 - 2 * v)); }
      return moved(p, -w.x0 - (w.dx - L.D) * u + turns * L.D, -w.z0 - w.dz * u);
    });
  }
  return { loop: loop, at: at, mix: mix, moved: moved, unlike: unlike };
});
