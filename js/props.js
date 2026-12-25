// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - the things people hold, as meshes
   The core says where a rifle, a sword or a case is (pose.props) and what is where on it (PROPS in core.js: where it is gripped,
   where its magazine goes). These are the things themselves, made of a few boxes, tubes and plates to those measures, so that a
   hand that closes on 'grip' closes on a grip. Plain shapes of nobody's make.

     var Props = ClioProps(ClioMotion)
     Props.mesh(kind)        -> { main: mesh, mag: mesh or null, fore: mesh or null (a fore-end that is worked), sheath: mesh or null (what a blade is drawn from) }     mesh: { p, n, c (xyz, normals, rgb 0..1 linear), i, faces }
     Props.scene(kind)       -> mesh of a thing that lies about (Props.LIES: log, kerb, crate, stone; with its size as env.things wants it)
                                or of a slippery place (Props.WET: ice, puddle; with its radius and its friction)
     Props.places(pose.props, pose.sheath) -> [{ kind, part: 'main', 'mag', 'fore' or 'sheath', m: 4 x 4, column by column }]        where each stands now
   In a prop's own space x runs along it, y up from it, z to its right; metres. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioProps = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function lin(h) { return [16, 8, 0].map(function (s) { return Math.pow((h >> s & 255) / 255, 2.2); }); }
  var STEEL = lin(0x5b6168), DARK = lin(0x26292c), BLACK = lin(0x17191b), POLY = lin(0x35393a), OLIVE = lin(0x4d5640), SAND = lin(0x8d8266), WOOD = lin(0x6a4427), BRASS = lin(0xb08a45), BLADE = lin(0xc3c9cf), LEATHER = lin(0x4a2f20), TAN = lin(0x7c5433), RED = lin(0xb5402a), WHITE = lin(0xd9d6cc), CASE = lin(0x3b5058), GLASS = lin(0x3f8fa8), EDGE = lin(0xe6ebef), LACQUER = lin(0x1c1a22), CORD = lin(0x2b3a55), RAY = lin(0xcfc8b4), ASH = lin(0xb08a55), EARTH = lin(0x5b4330), EARTH2 = lin(0x6b5139);

  function shape() { return { p: [], n: [], c: [], i: [] }; }
  // a flat face, its corners in order seen from outside; every face has corners of its own, so that edges stay sharp
  function face(s, q, col) {
    q = q.filter(function (x, i) { var y = q[(i + 1) % q.length]; return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 1e-9; }); if (q.length < 3) return;
    var a = q[0], b = q[1], c = q[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1, at = s.p.length / 3, k;
    q.forEach(function (x) { s.p.push(x[0], x[1], x[2]); s.n.push(n[0] / l, n[1] / l, n[2] / l); s.c.push(col[0], col[1], col[2]); }); for (k = 1; k + 1 < q.length; k++) s.i.push(at, at + k, at + k + 1);
  }
  // a box between two corners with its edges taken off by e; f moves each corner, for what tapers or leans
  function box(s, a, b, e, col, f) {
    f = f || function (x) { return x; }; e = Math.min(e, 0.49 * (b[0] - a[0]), 0.49 * (b[1] - a[1]), 0.49 * (b[2] - a[2]));
    function P(i, j, k, ax) { var q = [i ? b[0] : a[0], j ? b[1] : a[1], k ? b[2] : a[2]], d = [i ? -e : e, j ? -e : e, k ? -e : e], m; for (m = 0; m < 3; m++) if (m !== ax) q[m] += d[m]; return f(q); }
    var ax, i, j, k; for (ax = 0; ax < 3; ax++) for (i = 0; i < 2; i++) { var u = (ax + 1) % 3, v = (ax + 2) % 3, c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (w) { var t = []; t[ax] = i; t[u] = w[0]; t[v] = w[1]; return P(t[0], t[1], t[2], ax); }); face(s, i ? c : c.reverse(), col); }
    if (e <= 0) return;
    // the twelve edges and the eight corners
    for (ax = 0; ax < 3; ax++) for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) { var u2 = (ax + 1) % 3, v2 = (ax + 2) % 3, t = function (w, on) { var r = []; r[ax] = w; r[u2] = i; r[v2] = j; return P(r[0], r[1], r[2], on); }, q = [t(0, u2), t(1, u2), t(1, v2), t(0, v2)]; face(s, (i ^ j) ? q : q.reverse(), col); }
    for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) for (k = 0; k < 2; k++) { var r = [P(i, j, k, 0), P(i, j, k, 1), P(i, j, k, 2)]; face(s, (i ^ j ^ k) ? r : r.reverse(), col); }
  }
  // a round thing about an axis: from a to b, with radii along it: [[how far 0..1, radius], ...]; closed at both ends
  function round(s, a, b, prof, col, many, turn) {
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), x = d.map(function (q) { return q / L; }), h = Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], y, z, k, i, m = many || 14, at;
    z = [x[1] * h[2] - x[2] * h[1], x[2] * h[0] - x[0] * h[2], x[0] * h[1] - x[1] * h[0]]; var zl = Math.sqrt(z[0] * z[0] + z[1] * z[1] + z[2] * z[2]); z = z.map(function (q) { return q / zl; }); y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; turn = turn || 0;
    function spot(t, r, w) { var c = Math.cos(w + turn), q = Math.sin(w + turn); return [0, 1, 2].map(function (e) { return a[e] + d[e] * t + r * (y[e] * c + z[e] * q); }); }
    for (k = 0; k + 1 < prof.length; k++) { var A = prof[k], B = prof[k + 1], sl = (A[1] - B[1]) / Math.max((B[0] - A[0]) * L, 1e-6), nl = 1 / Math.sqrt(1 + sl * sl); at = s.p.length / 3; for (i = 0; i <= m; i++) { var w = 2 * Math.PI * i / m, c = Math.cos(w + turn), q = Math.sin(w + turn), n = [0, 1, 2].map(function (e) { return (y[e] * c + z[e] * q) * nl + x[e] * sl * nl; }); [A, B].forEach(function (R) { var P = spot(R[0], R[1], w); s.p.push(P[0], P[1], P[2]); s.n.push(n[0], n[1], n[2]); s.c.push(col[0], col[1], col[2]); }); } for (i = 0; i < m; i++) { var v = at + 2 * i; s.i.push(v, v + 3, v + 1, v, v + 2, v + 3); } }
    [[prof[0], -1], [prof[prof.length - 1], 1]].forEach(function (E) { if (E[0][1] < 1e-4) return; var ring = []; for (i = 0; i < m; i++) ring.push(spot(E[0][0], E[0][1], 2 * Math.PI * i / m * E[1])); face(s, ring, col); });
  }
  function tube(s, a, b, r, col, many) { round(s, a, b, [[0, r], [1, r]], col, many); }
  function lump(s, c, r, col, k) { box(s, [-r, -0.72 * r, -r], [r, 0.72 * r, r], 0.55 * r, col, function (p) { var w = 1 + 0.16 * Math.sin(37 * p[0] + 2 * k) + 0.14 * Math.sin(41 * p[2] + 3 * k + 25 * p[1]); return [c[0] + p[0] * w, c[1] + p[1] * w, c[2] + p[2] * w]; }); }
  function ball(s, c, r, col) { var p = [], k; for (k = 0; k <= 8; k++) p.push([k / 8, r * Math.sin(Math.PI * k / 8) || 0]); round(s, [c[0] - r, c[1], c[2]], [c[0] + r, c[1], c[2]], p, col, 14); }
  // a grip that leans: from its top to its foot
  function grip(s, a, b, w, t, col) { var d = [b[0] - a[0], b[1] - a[1]], L = Math.sqrt(d[0] * d[0] + d[1] * d[1]), x = [d[0] / L, d[1] / L]; box(s, [0, -w / 2, -t / 2], [L, w / 2, t / 2], 0.3 * t, col, function (q) { var wide = 1 + 0.12 * Math.cos(5 * q[0] / L); return [a[0] + x[0] * q[0] - x[1] * q[1] * wide, a[1] + x[1] * q[0] + x[0] * q[1] * wide, q[2]]; }); }
  function guard(s, x0, x1, y0, y1, col) { box(s, [x0, y0, -0.004], [x1, y0 + 0.005, 0.004], 0.001, col); box(s, [x1 - 0.004, y0, -0.004], [x1, y1, 0.004], 0.001, col); box(s, [x0 + 0.45 * (x1 - x0), y0 + 0.012, -0.003], [x0 + 0.45 * (x1 - x0) + 0.006, y1, 0.003], 0.001, BLACK); }

  var MAKE = {
    rifle: function (s, D) {
      box(s, [0.20, -0.034, -0.012], [0.28, 0.006, 0.012], 0.004, DARK); box(s, [0.008, -0.10, -0.019], [0.215, 0.012, 0.019], 0.008, POLY, function (q) { var u = clamp((q[0] - 0.02) / 0.2); return [q[0], q[1] < -0.04 ? q[1] + 0.055 * u : q[1], q[2]]; }); box(s, [-0.006, -0.104, -0.018], [0.012, 0.014, 0.018], 0.005, BLACK);
      box(s, [0.262, -0.046, -0.021], [0.50, 0.026, 0.021], 0.006, STEEL); box(s, [0.33, -0.010, 0.0205], [0.41, 0.014, 0.0235], 0.001, BLACK); box(s, [0.272, 0.006, -0.027], [0.292, 0.016, 0.027], 0.002, BLACK);
      box(s, [0.495, -0.040, -0.024], [0.715, 0.024, 0.024], 0.010, POLY); for (var k = 0; k < 5; k++) { box(s, [0.52 + 0.037 * k, -0.016, -0.0252], [0.543 + 0.037 * k, 0.002, 0.0252], 0.001, BLACK); } box(s, [0.27, 0.024, -0.011], [0.70, 0.033, 0.011], 0.002, DARK); for (k = 0; k < 12; k++) box(s, [0.278 + 0.035 * k, 0.032, -0.011], [0.292 + 0.035 * k, 0.038, 0.011], 0.001, DARK);
      tube(s, [0.70, -0.004, 0], [0.87, -0.004, 0], 0.0095, STEEL); round(s, [0.855, -0.004, 0], [0.915, -0.004, 0], [[0, 0.012], [0.15, 0.015], [0.9, 0.015], [1, 0.012]], DARK, 10); box(s, [0.69, 0.018, -0.005], [0.70, 0.060, 0.005], 0.002, DARK);
      round(s, [0.315, 0.068, 0], [0.465, 0.068, 0], [[0, 0.021], [0.16, 0.021], [0.22, 0.0155], [0.72, 0.0155], [0.8, 0.023], [1, 0.023]], DARK, 16); tube(s, [0.464, 0.068, 0], [0.467, 0.068, 0], 0.018, GLASS, 16); box(s, [0.36, 0.034, -0.009], [0.42, 0.056, 0.009], 0.002, DARK);
      grip(s, [0.258, -0.040], [0.216, -0.135], 0.036, 0.028, POLY); guard(s, 0.268, 0.332, -0.074, -0.044, DARK);
    },
    pistol: function (s) {
      box(s, [-0.028, -0.004, -0.0145], [0.196, 0.030, 0.0145], 0.004, STEEL); for (var k = 0; k < 5; k++) box(s, [-0.018 + 0.009 * k, 0.002, -0.0152], [-0.0145 + 0.009 * k, 0.025, 0.0152], 0.0005, BLACK); tube(s, [0.19, 0.013, 0], [0.202, 0.013, 0], 0.008, BLACK, 12); box(s, [0.06, 0.016, 0.0140], [0.10, 0.031, 0.0155], 0.001, BLACK);
      box(s, [-0.020, -0.026, -0.0125], [0.165, -0.004, 0.0125], 0.003, POLY); grip(s, [0.012, -0.016], [-0.016, -0.118], 0.044, 0.027, POLY); guard(s, 0.034, 0.088, -0.056, -0.024, POLY); box(s, [0.182, 0.029, -0.002], [0.190, 0.036, 0.002], 0.0005, WHITE); box(s, [-0.022, 0.029, -0.008], [-0.014, 0.036, 0.008], 0.001, BLACK);
    },
    sword: function (s, D) {
      // the blade: four long faces and a point; its edges up and down
      var w = 0.024, t = 0.0045, a = 0.145, b = 0.86, e = D.len, c = 0.019, q = function (x, y, z) { return [x, y, z]; };
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (g) { var f = [q(a, 0, t * g[1]), q(b, 0, t * 0.8 * g[1]), q(b, c * g[0], 0), q(a, w * g[0], 0)], p = [q(b, 0, t * 0.8 * g[1]), q(e, 0, 0), q(b, c * g[0], 0)]; face(s, g[0] * g[1] > 0 ? f : f.slice().reverse(), BLADE); face(s, g[0] * g[1] > 0 ? p : p.slice().reverse(), BLADE); });
      box(s, [0.125, -0.098, -0.010], [0.147, 0.098, 0.010], 0.005, BRASS, function (p) { return [p[0] + 1.4 * p[1] * p[1], p[1], p[2]]; }); round(s, [0.0, 0, 0], [0.128, 0, 0], [[0, 0.0125], [0.5, 0.0155], [1, 0.0135]], LEATHER, 12); for (var k = 0; k < 7; k++) round(s, [0.012 + 0.0165 * k, 0, 0], [0.016 + 0.0165 * k, 0, 0], [[0, 0.0162], [1, 0.0162]], BLACK, 12); ball(s, [-0.012, 0, 0], 0.021, BRASS);
    },
    longsword: function (s, D) {
      var a = 0.252, b = 1.095, w = 0.0255, c = 0.0175, t = 0.0048, e = D.len; blade2(s, a, b, e, w, c, t); [1, -1].forEach(function (g) { box(s, [a, -0.0045, g > 0 ? 0.0036 : -0.0050], [0.62, 0.0045, g > 0 ? 0.0050 : -0.0036], 0.0006, STEEL); });      // (the groove along its middle)
      box(s, [0.234, -0.112, -0.0085], [0.252, 0.112, 0.0085], 0.004, STEEL, function (p) { return [p[0], p[1], p[2] * (1 + 1.6 * Math.abs(p[1]))]; }); round(s, [0.028, 0, 0], [0.236, 0, 0], [[0, 0.0120], [0.45, 0.0155], [0.55, 0.0165], [1, 0.0140]], LEATHER, 12); round(s, [0.128, 0, 0], [0.136, 0, 0], [[0, 0.0176], [1, 0.0176]], DARK, 12);
      for (var k = 0; k < 9; k++) round(s, [0.036 + 0.0105 * k, 0, 0], [0.0385 + 0.0105 * k, 0, 0], [[0, 0.0163], [1, 0.0163]], BLACK, 12); round(s, [0.006, 0, -0.014], [0.006, 0, 0.014], [[0, 0.018], [0.25, 0.026], [0.75, 0.026], [1, 0.018]], STEEL, 20); round(s, [0.006, 0, -0.016], [0.006, 0, 0.016], [[0, 0.011], [1, 0.011]], BRASS, 16);
    },
    katana: function (s, D) {
      // one edge, below; the blade is bent, and the hilt goes on in the same line
      var N = 18, k, L = D.len - D.body, side, A, B, at = function (i) { var x = L * i / N, r = clamp((x - 0.93 * L) / (0.07 * L)), y = bent(x), top = y + 0.0150 - 0.0030 * x / L, low = y - 0.0165 + 0.0045 * x / L; return { x: D.body + x, top: top, rid: top - 0.0095, low: low + (top - low) * r * r, t: 0.0036 * (1 - 0.35 * x / L), b: 0.0026 * (1 - 0.35 * x / L), ham: low + (top - low) * r * r + (0.0085 + 0.0016 * Math.sin(2.1 * i)) * (1 - r) }; };
      for (k = 0; k < N; k++) for (side = 1; side >= -1; side -= 2) {
        A = at(k); B = at(k + 1); if (k === N - 1) { B.rid = Math.min(B.rid, B.top); B.ham = B.low = B.top; B.rid = B.top; B.t = B.b = 0; } var quad = function (p, q, u, v, col) { var f = [p, q, u, v]; face(s, side > 0 ? f : f.reverse(), col); }, m = function (P) { return P.t * (P.ham - P.low) / Math.max(P.rid - P.low, 1e-5); };
        quad([A.x, A.rid, side * A.t], [B.x, B.rid, side * B.t], [B.x, B.top, side * B.b], [A.x, A.top, side * A.b], BLADE); quad([A.x, A.ham, side * m(A)], [B.x, B.ham, side * m(B)], [B.x, B.rid, side * B.t], [A.x, A.rid, side * A.t], BLADE); quad([A.x, A.low, 0], [B.x, B.low, 0], [B.x, B.ham, side * m(B)], [A.x, A.ham, side * m(A)], EDGE);
        if (side > 0) face(s, [[A.x, A.top, A.b], [B.x, B.top, B.b], [B.x, B.top, -B.b], [A.x, A.top, -A.b]], STEEL);
      }
      box(s, [0.296, -0.0175, -0.0048], [0.322, 0.0165, 0.0048], 0.0012, BRASS); round(s, [0.289, 0, 0], [0.2955, 0, 0], [[0, 0.036], [0.2, 0.0385], [0.8, 0.0385], [1, 0.036]], DARK, 26);
      var h = function (x) { return SLOPE * (x - 0.29); }, oval = function (p) { return [p[0], h(p[0]) + p[1], p[2]]; }; box(s, [0.012, -0.0165, -0.0115], [0.280, 0.0165, 0.0115], 0.0060, RAY, oval); for (k = 0; k < 13; k++) { var x0 = 0.016 + 0.0200 * k; [[-1, 1], [1, -1]].forEach(function (g) { box(s, [x0, -0.0178, -0.0126], [x0 + 0.0078, 0.0178, 0.0126], 0.0050, CORD, function (p) { return oval([p[0] + g[0] * 0.32 * p[1] * (p[2] > 0 ? 1 : -1) + 0.0, p[1], p[2]]); }); }); } box(s, [0.278, -0.0190, -0.0135], [0.290, 0.0190, 0.0135], 0.0055, DARK, oval); box(s, [0.000, -0.0185, -0.0130], [0.018, 0.0185, 0.0130], 0.0060, DARK, oval); box(s, [0.150, -0.0070, 0.0122], [0.182, 0.0010, 0.0146], 0.0010, BRASS, oval);
    },
    // tools: along their handle, what hits on the side 'up' points away from
    hammer: function (s, D) {
      box(s, [0.0, -0.0155, -0.0115], [0.302, 0.0155, 0.0115], 0.006, ASH, function (p) { var u = p[0] / 0.30, w = 0.80 + 0.35 * Math.pow(Math.abs(u - 0.62) / 0.62, 1.6) - (u > 0.9 ? 0.25 : 0); return [p[0], p[1] * w, p[2] * w]; });
      box(s, [0.298, -0.022, -0.0135], [0.330, 0.024, 0.0135], 0.005, STEEL); round(s, [0.314, -0.020, 0], [0.314, -0.057, 0], [[0, 0.0110], [0.35, 0.0105], [0.45, 0.0145], [0.92, 0.0145], [1, 0.0125]], STEEL, 14);
      [-1, 1].forEach(function (g) { for (var k = 0; k < 4; k++) { var y = 0.022 + 0.0125 * k; box(s, [0.300, y - 0.001, g > 0 ? 0.0016 : -0.0120], [0.327 - 0.004 * k, y + 0.0135, g > 0 ? 0.0120 : -0.0016], 0.0015, STEEL, function (p) { var q = Math.max(0, p[1] - 0.02); return [p[0] - 5.2 * q * q - 0.10 * q, p[1], p[2] * (1 - 2.5 * q) + g * 0.05 * q]; }); } });
    },
    axe: function (s, D) {
      // the handle: oval, a little bent, thicker at its end; the head: a wedge that widens to its bit
      var f = function (p) { var u = p[0] / 0.86, w = 0.86 + 0.42 * Math.pow(1 - u, 6) + 0.12 * u; return [p[0], p[1] * w + 0.030 * Math.sin(Math.PI * u) * (1 - u) - 0.012 * Math.pow(1 - u, 4), p[2] * (0.92 + 0.10 * w)]; }, N = 9, k; for (k = 0; k < N; k++) box(s, [0.868 * k / N - (k ? 0.003 : 0), -0.0185, -0.0120], [0.868 * (k + 1) / N + 0.003, 0.0185, 0.0120], 0.0065, ASH, f);
      wedge(s, [[0.788, 0.058], [0.862, 0.058], [0.860, 0.010], [0.866, -0.030], [0.892, -0.108], [0.8840, -0.1165], [0.772, -0.1165], [0.768, -0.108], [0.786, -0.030], [0.790, 0.010]], function (y) { return y > -0.03 ? 0.0165 : 0.0165 * (y + 0.1165) / 0.0865 + 0.0008; }, STEEL, 7, EDGE);
    },
    pickaxe: function (s, D) {
      box(s, [0.0, -0.0175, -0.0130], [0.905, 0.0175, 0.0130], 0.0065, ASH, function (p) { var u = p[0] / 0.90; return [p[0], p[1] * (0.86 + 0.55 * u * u * u), p[2] * (0.92 + 0.30 * u * u * u)]; }); box(s, [0.826, -0.036, -0.0225], [0.890, 0.036, 0.0225], 0.007, STEEL);
      var N = 9, k, g, mid = function (y) { return 0.872 - 0.21 * y * y; }; for (g = -1; g <= 1; g += 2) for (k = 0; k < N; k++) (function (g, k) { var y0 = 0.030 + 0.265 * k / N, y1 = 0.030 + 0.265 * (k + 1) / N, w = function (y) { return g < 0 ? 0.0155 * (1 - Math.pow((y - 0.03) / 0.28, 1.5)) + 0.0010 : 0.0150 * (1 - 0.72 * (y - 0.03) / 0.265); }, z = function (y) { return g < 0 ? 0.0145 * (1 - Math.pow((y - 0.03) / 0.28, 1.5)) + 0.0010 : 0.0145 + 0.045 * (y - 0.03); };
        box(s, [-1, y0 - (k ? 0.001 : 0), -1], [1, y1 + 0.001, 1], 0, STEEL, function (p) { return g > 0 ? [mid(p[1]) + p[0] * w(p[1]), p[1], p[2] * z(p[1])] : [mid(p[1]) - p[0] * w(p[1]), -p[1], p[2] * z(p[1])]; }); })(g, k);
    },
    shovel: function (s, D, m) {
      tube(s, [0.03, 0, 0], [0.965, 0, 0], 0.0155, ASH, 14); round(s, [0.86, 0, 0], [1.0, 0, 0], [[0, 0.0175], [0.7, 0.0185], [1, 0.0120]], DARK, 14); tube(s, [0.006, 0, -0.062], [0.006, 0, 0.062], 0.0140, ASH, 12); [-1, 1].forEach(function (g) { box(s, [0.004, -0.008, g * 0.056 - 0.006], [0.105, 0.008, g * 0.056 + 0.006], 0.003, DARK, function (p) { return [p[0], p[1], p[2] * (1 - 5.6 * Math.max(0, p[0] - 0.02))]; }); });
      // the blade: hollow above, its shoulders square, its end round
      var U = 10, V = 9, u, v, P = function (i, j, b) { var z = 2 * i / U - 1, t = j / V, w = 0.112 * (1 + 0.10 * t) * (t > 0.55 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.55) / 0.52, 2.4))) : 1), x = 0.945 + 0.275 * t; return [x, -0.022 + 0.030 * z * z + 0.020 * (1 - t) * (1 - z * z) * (t < 0.3 ? 1 - t / 0.3 : 0) - (b ? 0.0022 : 0), z * w]; };
      for (u = 0; u < U; u++) for (v = 0; v < V; v++) { face(s, [P(u, v), P(u + 1, v), P(u + 1, v + 1), P(u, v + 1)], STEEL); face(s, [P(u, v, 1), P(u, v + 1, 1), P(u + 1, v + 1, 1), P(u + 1, v, 1)], v > 6 ? BLADE : STEEL); } for (u = 0; u < U; u++) face(s, [P(u, 0, 1), P(u + 1, 0, 1), P(u + 1, 0), P(u, 0)], DARK);
    },
    shield: function (s, D) {
      // a board bent about its long axis; it faces the way 'up' points away from
      var W = 0.23, H = D.len, U = 6, V = 10, t = 0.010, u, v, bend = function (z) { return -0.062 + 0.062 * (z / W) * (z / W); };
      function P(i, j, back) { var z = W * (2 * i / U - 1), x = H * j / V, cut = Math.max(0, 0.055 - Math.min(x, H - x)); z = Math.sign(z) * Math.min(Math.abs(z), W - cut * 0.9); return [x, bend(z) + (back ? t : 0), z]; }
      for (u = 0; u < U; u++) for (v = 0; v < V; v++) { var a = [P(u, v), P(u, v + 1), P(u + 1, v + 1), P(u + 1, v)], stripe = v === 7, b = [P(u, v, 1), P(u + 1, v, 1), P(u + 1, v + 1, 1), P(u, v + 1, 1)]; face(s, a, stripe ? WHITE : v === 0 || v === V - 1 || u === 0 || u === U - 1 ? DARK : CASE); face(s, b, BLACK); }
      for (v = 0; v < V; v++) { face(s, [P(0, v), P(0, v, 1), P(0, v + 1, 1), P(0, v + 1)], STEEL); face(s, [P(U, v, 1), P(U, v), P(U, v + 1), P(U, v + 1, 1)], STEEL); } for (u = 0; u < U; u++) { face(s, [P(u, 0), P(u + 1, 0), P(u + 1, 0, 1), P(u, 0, 1)], STEEL); face(s, [P(u, V, 1), P(u + 1, V, 1), P(u + 1, V), P(u, V)], STEEL); }
      round(s, [0.31, -0.050, 0], [0.31, -0.086, 0], [[0, 0.062], [0.3, 0.056], [0.75, 0.034], [1, 0.0]], STEEL, 18); tube(s, [0.31, 0.052, -0.052], [0.31, 0.052, 0.052], 0.012, LEATHER, 10); [-0.052, 0.052].forEach(function (z) { box(s, [0.300, -0.052, z - 0.005], [0.320, 0.056, z + 0.005], 0.002, DARK); });
    },
    'case': function (s) {
      box(s, [0.004, -0.300, -0.068], [0.416, -0.004, 0.068], 0.020, TAN); box(s, [0.000, -0.304, -0.006], [0.420, 0.000, 0.006], 0.004, BRASS); [0.09, 0.33].forEach(function (x) { box(s, [x - 0.016, -0.032, -0.071], [x + 0.016, -0.004, 0.071], 0.003, BRASS); }); [[0, 0], [0.39, 0], [0, -0.274], [0.39, -0.274]].forEach(function (q) { box(s, [q[0] - 0.002, q[1] - 0.032, -0.0705], [q[0] + 0.032, q[1] + 0.002, 0.0705], 0.016, LEATHER); });
      [0.145, 0.275].forEach(function (x) { box(s, [x - 0.007, -0.008, -0.007], [x + 0.007, 0.036, 0.007], 0.003, BRASS); }); tube(s, [0.142, 0.036, 0], [0.278, 0.036, 0], 0.0115, LEATHER, 12);
    },
    trolley: function (s) {
      box(s, [0.022, 0.012, -0.175], [0.560, 0.205, 0.175], 0.034, CASE); for (var k = 0; k < 6; k++) { var z = -0.125 + 0.05 * k; box(s, [0.060, 0.200, z - 0.008], [0.522, 0.2115, z + 0.008], 0.005, CASE); } box(s, [0.018, 0.104, -0.178], [0.564, 0.112, 0.178], 0.003, BLACK); box(s, [0.556, 0.085, -0.05], [0.578, 0.13, 0.05], 0.006, BLACK);
      [-0.055, 0.055].forEach(function (z) { tube(s, [0.05, 0.002, z], [0.975, 0.002, z], 0.0065, STEEL, 10); }); tube(s, [0.98, 0, -0.064], [0.98, 0, 0.064], 0.0145, BLACK, 12); [-0.135, 0.135].forEach(function (z) { tube(s, [0, 0, z - 0.013], [0, 0, z + 0.013], 0.035, BLACK, 18); tube(s, [0, 0, z - 0.015], [0, 0, z + 0.015], 0.014, STEEL, 12); box(s, [-0.012, 0.0, z - 0.020], [0.05, 0.045, z + 0.020], 0.006, POLY); });
    },
    chaingun: function (s, D, one) {
      box(s, [0.02, -0.058, -0.052], [0.36, 0.052, 0.052], 0.014, STEEL); round(s, [0.35, 0, 0], [0.50, 0, 0], [[0, 0.062], [0.1, 0.066], [0.9, 0.066], [1, 0.050]], DARK, 20); var k; for (k = 0; k < 6; k++) { var w = k * Math.PI / 3; tube(s, [0.49, 0.031 * Math.cos(w), 0.031 * Math.sin(w)], [1.04, 0.031 * Math.cos(w), 0.031 * Math.sin(w)], 0.0095, STEEL, 9); } [0.64, 0.82, 1.0].forEach(function (x) { round(s, [x, 0, 0], [x + 0.022, 0, 0], [[0, 0.046], [1, 0.046]], DARK, 20); }); tube(s, [0.49, 0, 0], [1.02, 0, 0], 0.012, BLACK, 10);
      grip(s, [0.10, -0.050], [0.078, -0.175], 0.040, 0.030, POLY); guard(s, 0.115, 0.175, -0.086, -0.056, DARK); for (k = 0; k < 5; k++) box(s, [0.06 + 0.05 * k, 0.010, -0.0535], [0.085 + 0.05 * k, 0.030, 0.0535], 0.001, BLACK); if (!one) { box(s, [0.33, 0.045, -0.009], [0.35, 0.118, 0.009], 0.003, DARK); box(s, [0.495, 0.045, -0.009], [0.515, 0.118, 0.009], 0.003, DARK); tube(s, [0.325, 0.112, 0], [0.52, 0.112, 0], 0.014, BLACK, 12); }
    },
    sidegun: function (s, D) { MAKE.chaingun(s, D, true); },
    shotgun: function (s, D, m) {
      // a stock with a drop: the comb goes down to the heel, so that the eye comes to the bead
      function drop(q) { var u = clamp(q[0] / 0.24), top = -0.042 + 0.042 * u, low = -0.145 + 0.092 * u, y = (q[1] + 0.145) / 0.145; return [q[0], low + (top - low) * y, q[2]]; }
      box(s, [0.0, -0.145, -0.020], [0.24, 0, 0.020], 0.009, WOOD, drop); box(s, [-0.012, -0.149, -0.019], [0.006, 0.004, 0.019], 0.005, BLACK, drop); box(s, [0.235, -0.046, -0.020], [0.50, 0.022, 0.020], 0.007, STEEL); box(s, [0.36, -0.012, 0.0195], [0.44, 0.012, 0.0215], 0.001, BLACK);
      tube(s, [0.49, 0.003, 0], [0.95, 0.003, 0], 0.0125, STEEL, 14); tube(s, [0.49, -0.027, 0], [0.87, -0.027, 0], 0.0125, DARK, 14); box(s, [0.85, -0.034, -0.014], [0.866, 0.012, 0.014], 0.003, DARK); ball(s, [0.935, 0.019, 0], 0.004, BRASS); grip(s, [0.272, -0.038], [0.238, -0.13], 0.038, 0.029, WOOD); guard(s, 0.285, 0.35, -0.074, -0.044, DARK);
      round(m, [0.515, -0.027, 0], [0.655, -0.027, 0], [[0, 0.020], [0.08, 0.025], [0.92, 0.025], [1, 0.020]], WOOD, 14); for (var k = 0; k < 7; k++) round(m, [0.535 + 0.015 * k, -0.027, 0], [0.541 + 0.015 * k, -0.027, 0], [[0, 0.0262], [1, 0.0262]], BLACK, 14);
    },
    launcher: function (s) {
      round(s, [0, 0, 0], [0.95, 0, 0], [[0, 0.076], [0.03, 0.076], [0.11, 0.054], [0.88, 0.054], [0.9, 0.060], [1, 0.060]], OLIVE, 22); tube(s, [-0.002, 0, 0], [0.004, 0, 0], 0.062, BLACK, 20); tube(s, [0.947, 0, 0], [0.953, 0, 0], 0.049, BLACK, 20); [0.24, 0.62, 0.80].forEach(function (x) { round(s, [x, 0, 0], [x + 0.03, 0, 0], [[0, 0.0575], [1, 0.0575]], DARK, 22); }); box(s, [0.14, -0.082, -0.030], [0.32, -0.046, 0.030], 0.010, BLACK);
      box(s, [0.44, 0.045, -0.055], [0.60, 0.115, -0.012], 0.008, DARK); tube(s, [0.598, 0.082, -0.034], [0.603, 0.082, -0.034], 0.018, GLASS, 14); tube(s, [0.425, 0.082, -0.034], [0.442, 0.082, -0.034], 0.020, BLACK, 14); box(s, [0.46, -0.075, -0.018], [0.56, -0.048, 0.018], 0.006, DARK); grip(s, [0.505, -0.060], [0.485, -0.175], 0.040, 0.030, POLY); guard(s, 0.522, 0.585, -0.100, -0.070, DARK); grip(s, [0.68, -0.052], [0.68, -0.155], 0.034, 0.030, POLY);
    },
    flamer: function (s) {
      box(s, [0.0, -0.046, -0.030], [0.30, 0.036, 0.030], 0.010, STEEL); round(s, [0.29, 0, 0], [0.46, 0, 0], [[0, 0.034], [0.9, 0.034], [1, 0.022]], DARK, 16); tube(s, [0.45, 0, 0], [0.82, 0, 0], 0.0145, STEEL, 12); round(s, [0.80, 0, 0], [0.90, 0, 0], [[0, 0.018], [0.2, 0.031], [1, 0.034]], DARK, 16); tube(s, [0.30, 0.036, 0], [0.86, 0.036, 0], 0.0055, BRASS, 8); ball(s, [0.87, 0.037, 0], 0.010, RED); for (var k = 0; k < 4; k++) round(s, [0.52 + 0.06 * k, 0, 0], [0.535 + 0.06 * k, 0, 0], [[0, 0.022], [1, 0.022]], DARK, 14);
      grip(s, [0.10, -0.040], [0.078, -0.170], 0.040, 0.030, POLY); guard(s, 0.115, 0.175, -0.076, -0.044, DARK); grip(s, [0.40, -0.030], [0.40, -0.140], 0.034, 0.030, POLY); round(s, [0.01, -0.01, 0], [-0.09, -0.10, 0], [[0, 0.017], [1, 0.017]], BLACK, 10);
    }
  };
  // a flat thing with this outline (x, y), as thick at every height as half says; the edge (corner n to the next) is ground
  function wedge(s, q, half, col, n, edge) {
    var N = q.length, k, a = function (i, g) { var p = q[(i + N) % N]; return [p[0], p[1], g * half(p[1])]; }, c = [0.825, -0.03]; for (k = 0; k < N; k++) [1, -1].forEach(function (g) { var f = [[c[0], c[1], g * half(c[1])], a(k, g), a(k + 1, g)]; face(s, g > 0 ? f.reverse() : f, col); });
    for (k = 0; k < N; k++) face(s, [a(k, 1), a(k, -1), a(k + 1, -1), a(k + 1, 1)].reverse(), k >= n - 2 && k <= n ? edge : col);
  }
  // a straight blade with two edges, above and below: from a on, its point begins at b and ends at e; w, c: half as wide there; t: half as thick
  function blade2(s, a, b, e, w, c, t) { [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (g) { var f = [[a, 0, t * g[1]], [b, 0, t * 0.7 * g[1]], [b, c * g[0], 0], [a, w * g[0], 0]], p = [[b, 0, t * 0.7 * g[1]], [e, 0, 0], [b, c * g[0], 0]]; face(s, g[0] * g[1] > 0 ? f : f.reverse(), BLADE); face(s, g[0] * g[1] > 0 ? p : p.reverse(), BLADE); }); }
  // how a katana is bent: its middle line, x behind the guard. 17 mm deep, and its point a little above the line of the hilt
  var SLOPE = -0.062; function bent(x) { return SLOPE * x + 0.124 * x * x; }
  // what a blade is drawn from: x from its mouth down it, the blade's back above
  var SHEATH = {
    sword: function (s, L) { flat(s, L, 0.031, 0.010, TAN, BRASS); }, longsword: function (s, L) { flat(s, L, 0.033, 0.011, LEATHER, STEEL); },
    katana: function (s, L) {
      var N = 14, k, col = LACQUER, f = function (p) { return [p[0], p[1] + bent(clamp(p[0], 0, L)), p[2]]; }; for (k = 0; k < N; k++) box(s, [L * k / N - (k ? 0.004 : 0), -0.0195 + 0.003 * k / N, -0.0125], [L * (k + 1) / N + (k < N - 1 ? 0.004 : 0), 0.0190 - 0.003 * k / N, 0.0125], 0.0085, col, f);
      box(s, [-0.004, -0.0215, -0.0145], [0.014, 0.0210, 0.0145], 0.0070, DARK, f); box(s, [L - 0.020, -0.0190, -0.0135], [L + 0.006, 0.0180, 0.0135], 0.0080, DARK, f); box(s, [0.105, -0.0060, 0.0120], [0.130, 0.0080, 0.0200], 0.0030, DARK, f); for (k = 0; k < 4; k++) box(s, [0.110 + 0.010 * k, -0.0225, -0.0155], [0.117 + 0.010 * k, 0.0220, 0.0155], 0.0085, CORD, f);
    }
  };
  function flat(s, L, w, t, col, metal) {
    var f = function (p) { var u = clamp(p[0] / L); return [p[0], p[1] * (1 - 0.38 * u * u), p[2] * (1 - 0.25 * u)]; }; box(s, [0, -w, -t], [L, w, t], 0.0075, col, f); box(s, [-0.004, -w - 0.002, -t - 0.002], [0.045, w + 0.002, t + 0.002], 0.0080, metal, f); box(s, [L - 0.075, -w - 0.002, -t - 0.002], [L + 0.010, w + 0.002, t + 0.002], 0.0080, metal, f); [0.09, 0.17].forEach(function (x) { box(s, [x, -w - 0.003, -t - 0.003], [x + 0.022, w + 0.003, t + 0.003], 0.0080, BLACK, f); });
  }
  // what goes in and out: along x from where it is let in, so long
  var MAG = {
    rifle: function (s, L) { box(s, [-0.012, -0.019, -0.0125], [L + 0.012, 0.019, 0.0125], 0.004, DARK, function (q) { return [q[0], q[1] - 2.2 * q[0] * q[0], q[2]]; }); [0.03, 0.055, 0.08].forEach(function (x) { box(s, [x, -0.020 - 2.2 * x * x, -0.0135], [x + 0.006, 0.014 - 2.2 * x * x, 0.0135], 0.001, BLACK); }); },
    pistol: function (s, L) { box(s, [0.0, -0.017, -0.010], [L + 0.004, 0.017, 0.010], 0.002, DARK); box(s, [L - 0.001, -0.021, -0.0135], [L + 0.010, 0.021, 0.0135], 0.003, BLACK); },
    chaingun: function (s, L) { box(s, [0.0, -0.075, -0.062], [L, 0.075, 0.062], 0.012, OLIVE); box(s, [0.012, -0.078, -0.010], [0.030, 0.078, 0.010], 0.003, DARK); box(s, [-0.02, -0.022, -0.030], [0.01, 0.022, 0.030], 0.003, BRASS); },
    shotgun: function (s, L) { round(s, [0, 0, 0], [L, 0, 0], [[0, 0.0095], [0.7, 0.0095], [0.72, 0.0105], [1, 0.0105]], RED, 10); },
    launcher: function (s, L) { round(s, [0, 0, 0], [L, 0, 0], [[0, 0.040], [0.45, 0.046], [0.62, 0.046], [0.85, 0.026], [1, 0.006]], SAND, 18); },
    flamer: function (s, L) { round(s, [-0.012, 0, 0], [L + 0.02, 0, 0], [[0, 0.018], [0.10, 0.040], [0.88, 0.040], [1, 0.020]], RED, 18); round(s, [0.4 * L, 0, 0], [0.4 * L + 0.012, 0, 0], [[0, 0.0415], [1, 0.0415]], BLACK, 18); }
  }; MAG.sidegun = MAG.chaingun;
  // what lies on a shovel: a heap of earth, in the shovel's own space
  MAG.shovel = function (s) { [[1.03, 0.010, 0.012, 0.070], [1.075, -0.022, 0.016, 0.066], [1.10, 0.034, 0.006, 0.058], [1.135, 0.0, 0.002, 0.050], [1.00, -0.045, 0.002, 0.044]].forEach(function (q, i) { lump(s, [q[0], q[2], q[1]], q[3], i % 2 ? EARTH : EARTH2, i); }); };
  var UP = { rifle: 0.012, pistol: 0.020 };      // so that the grip, and not what is above it, fills the hand
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  // what lies about, to be fallen over: x along the way, y up, z across, on the ground at the middle; size: [deep, high, wide]
  var LIES = { log: { size: [0.20, 0.20, 1.7] }, kerb: { size: [0.16, 0.11, 1.8] }, crate: { size: [0.44, 0.30, 0.66] }, stone: { size: [0.24, 0.13, 0.34] } }, WET = { ice: { r: 1.0, friction: 0.05 }, puddle: { r: 0.9, friction: 0.12 } };
  var BARK = lin(0x5a4636), BARK2 = lin(0x8f6f49), EARTH3 = lin(0x3d2c1f), RING = lin(0xb08d62), PLANK = lin(0x9a7648), PLANK2 = lin(0x86653c), ROCK = lin(0x7d7f7a), CONC = lin(0x9b9d98), ICE = lin(0x6f8f9c), WATER = lin(0x4f6a72);
  function blot(s, r, y, col, wave) { var n = 40, k, at = s.p.length / 3; s.p.push(0, y, 0); s.n.push(0, 1, 0); s.c.push(col[0], col[1], col[2]); for (k = 0; k <= n; k++) { var a = 2 * Math.PI * k / n, q = r * (1 + wave * (0.5 * Math.sin(3 * a + 0.6) + 0.3 * Math.sin(5 * a + 2) + 0.2 * Math.sin(8 * a))); s.p.push(q * Math.cos(a), y, q * Math.sin(a)); s.n.push(0, 1, 0); s.c.push(col[0], col[1], col[2]); } for (k = 0; k < n; k++) s.i.push(at, at + 2 + k, at + 1 + k); }
  // half a billet, split down its middle: its flat side at x = 0, the round one behind it
  function halved(s, h, r) { var n = 10, k, P = function (i, y) { var a = Math.PI * i / n; return [-r * Math.sin(a), y, -r * Math.cos(a)]; }, lo = [], hi = []; for (k = 0; k < n; k++) face(s, [P(k, 0), P(k, h), P(k + 1, h), P(k + 1, 0)], BARK); for (k = 0; k <= n; k++) { hi.push(P(k, h)); lo.push(P(n - k, 0)); } face(s, hi.reverse(), RING); face(s, lo.reverse(), RING); face(s, [[0, 0, -r], [0, 0, r], [0, h, r], [0, h, -r]].reverse(), ASH); }
  var SCENE = {
    log: function (s) { round(s, [0, 0.10, -0.85], [0, 0.10, 0.85], [[0, 0.094], [0.01, 0.102], [0.3, 0.098], [0.55, 0.104], [0.8, 0.097], [0.99, 0.102], [1, 0.094]], BARK, 18); [-1, 1].forEach(function (g) { round(s, [0, 0.10, g * 0.845], [0, 0.10, g * 0.853], [[0, 0.088], [1, 0.088]], RING, 18); round(s, [0, 0.10, g * 0.85], [0, 0.10, g * 0.856], [[0, 0.050], [1, 0.050]], BARK, 14); }); round(s, [0.03, 0.15, 0.30], [0.10, 0.25, 0.34], [[0, 0.026], [1, 0.017]], BARK, 9); },
    kerb: function (s) { box(s, [-0.08, 0, -0.90], [0.08, 0.11, -0.302], 0.012, CONC); box(s, [-0.08, 0, -0.298], [0.08, 0.11, 0.298], 0.012, CONC); box(s, [-0.08, 0, 0.302], [0.08, 0.11, 0.90], 0.012, CONC); },
    crate: function (s) { var x = 0.22, z = 0.33, k; for (k = 0; k < 3; k++) { [-1, 1].forEach(function (g) { box(s, [g * x - 0.010, 0.012 + 0.096 * k, -z], [g * x + 0.010, 0.100 + 0.096 * k, z], 0.003, k % 2 ? PLANK : PLANK2); box(s, [-x, 0.012 + 0.096 * k, g * z - 0.010], [x, 0.100 + 0.096 * k, g * z + 0.010], 0.003, k % 2 ? PLANK2 : PLANK); }); } for (k = 0; k < 4; k++) box(s, [-x + 0.112 * k, 0.284, -z], [-x + 0.104 + 0.112 * k, 0.300, z], 0.003, k % 2 ? PLANK : PLANK2); [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (g) { box(s, [g[0] * (x - 0.02) - 0.02, 0, g[1] * (z - 0.02) - 0.02], [g[0] * (x - 0.02) + 0.02, 0.29, g[1] * (z - 0.02) + 0.02], 0.003, PLANK2); }); },
    stone: function (s) { box(s, [-0.12, -0.02, -0.17], [0.12, 0.13, 0.17], 0.045, ROCK, function (q) { return [q[0] * (1 - 0.7 * q[1]) + 0.12 * q[2] * q[1], q[1] * (1 - 0.45 * q[2]), q[2] * (1 - 0.8 * q[1])]; }); },
    // what tools are used on: a bench with a nail in it ('nail' by itself), a chopping block, a log on it and the two halves of one, a stump of a tree, a heap and a hole
    bench: function (s) { box(s, [-0.24, 0.71, -0.55], [0.24, 0.755, 0.55], 0.006, PLANK); [[-0.19, -0.48], [0.19, -0.48], [-0.19, 0.48], [0.19, 0.48]].forEach(function (q) { box(s, [q[0] - 0.035, 0, q[1] - 0.035], [q[0] + 0.035, 0.715, q[1] + 0.035], 0.005, PLANK2); }); box(s, [-0.185, 0.60, -0.50], [0.185, 0.70, -0.46], 0.004, PLANK2); box(s, [-0.185, 0.60, 0.46], [0.185, 0.70, 0.50], 0.004, PLANK2); box(s, [-0.05, 0.755, -0.30], [0.05, 0.795, 0.30], 0.004, ASH); },
    nail: function (s) { tube(s, [0, -0.045, 0], [0, 0.055, 0], 0.0022, BLADE, 8); round(s, [0, 0.053, 0], [0, 0.0570, 0], [[0, 0.0062], [1, 0.0062]], BLADE, 10); },
    block: function (s) { round(s, [0, 0, 0], [0, 0.40, 0], [[0, 0.270], [0.12, 0.245], [0.9, 0.238], [1, 0.232]], BARK, 22); round(s, [0, 0.398, 0], [0, 0.404, 0], [[0, 0.222], [1, 0.222]], RING, 22); round(s, [0, 0.4035, 0], [0, 0.4055, 0], [[0, 0.120], [1, 0.120]], BARK2, 20); round(s, [0, 0.405, 0], [0, 0.4065, 0], [[0, 0.112], [1, 0.112]], RING, 20); },
    billet: function (s) { round(s, [0, 0, 0], [0, 0.32, 0], [[0, 0.092], [0.02, 0.098], [0.98, 0.095], [1, 0.090]], BARK, 18); round(s, [0, 0.318, 0], [0, 0.3225, 0], [[0, 0.086], [1, 0.086]], RING, 18); round(s, [0, 0.322, 0], [0, 0.3235, 0], [[0, 0.046], [1, 0.046]], BARK2, 16); round(s, [0, 0.323, 0], [0, 0.3245, 0], [[0, 0.041], [1, 0.041]], RING, 16); },
    half: function (s) { halved(s, 0.32, 0.096); },
    heap: function (s) { var k; for (k = 0; k < 26; k++) { var a = 2.4 * k, r = 0.055 * Math.sqrt(k), h = 0.30 * Math.exp(-r * r / 0.05); lump(s, [r * 1.5 * Math.cos(a), 0.55 * h, r * 1.5 * Math.sin(a)], 0.09 + 0.05 * Math.sin(5 * k + 1) * Math.sin(5 * k + 1), k % 3 ? EARTH : EARTH2, k); } },
    wall: function (s) { var k; for (k = 0; k < 9; k++) box(s, [0, 0.02 + 0.25 * k, -0.62], [0.035, 0.265 + 0.25 * k, 0.62], 0.004, k % 2 ? PLANK : PLANK2); [-0.55, 0, 0.55].forEach(function (z) { box(s, [0.035, 0, z - 0.04], [0.115, 2.27, z + 0.04], 0.004, PLANK2); }); },
    pit: function (s) { blot(s, 0.34, 0.004, EARTH, 0.16); blot(s, 0.22, 0.007, EARTH3, 0.12); }, chip: function (s) { box(s, [-0.035, -0.006, -0.018], [0.035, 0.006, 0.018], 0.002, ASH, function (p) { return [p[0], p[1] * (1 - 9 * Math.max(p[0], 0)) + 3 * p[0] * p[0], p[2]]; }); },
    clod: function (s) { [[0, 0, 0, 0.060], [0.05, 0.01, 0.03, 0.045], [-0.045, 0, 0.02, 0.040], [0.0, 0.03, -0.045, 0.040]].forEach(function (q, i) { lump(s, [q[0], q[1], q[2]], q[3], i % 2 ? EARTH2 : EARTH, i); }); },
    tree: function (s) { round(s, [0, -0.02, 0], [0, 3.2, 0], [[0, 0.30], [0.03, 0.225], [0.08, 0.190], [0.5, 0.165], [1, 0.140]], BARK, 22); [[0.3, 0.05], [2.2, 0.04], [4.1, 0.05]].forEach(function (q) { round(s, [0.14 * Math.cos(q[0]), 0.20, 0.14 * Math.sin(q[0])], [0.46 * Math.cos(q[0]), -0.03, 0.46 * Math.sin(q[0])], [[0, 0.08], [1, 0.03]], BARK, 10); }); },
    ice: function (s) { blot(s, 1.0, 0.004, ICE, 0.10); }, puddle: function (s) { blot(s, 0.9, 0.004, WATER, 0.14); }
  };

  return function (M) {
    var made = {};
    function done(s) { return { p: new Float32Array(s.p), n: new Float32Array(s.n), c: new Float32Array(s.c), i: new Uint16Array(s.i), faces: s.i.length / 3 }; }
    function mesh(kind) {
      if (made[kind]) return made[kind]; var D = M.PROPS[kind], s = shape(), g = null, mv = shape(); if (!D || !MAKE[kind]) return null; MAKE[kind](s, D, mv); if (UP[kind]) for (var k = 1; k < s.p.length; k += 3) s.p[k] += UP[kind];
      if (MAG[kind]) { g = shape(); MAG[kind](g, Math.sqrt(Math.pow(D.magB[0] - D.magA[0], 2) + Math.pow(D.magB[1] - D.magA[1], 2))); } var sh = null; if (SHEATH[kind]) { sh = shape(); SHEATH[kind](sh, D.len - D.body + 0.03); }
      return made[kind] = { main: done(s), mag: g && done(g), fore: mv.i.length ? done(mv) : null, sheath: sh && done(sh) };
    }
    function at(o, x, y) { var l = Math.sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]) || 1, z; x = [x[0] / l, x[1] / l, x[2] / l]; l = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; y = [y[0] - x[0] * l, y[1] - x[1] * l, y[2] - x[2] * l]; l = Math.sqrt(y[0] * y[0] + y[1] * y[1] + y[2] * y[2]) || 1; y = [y[0] / l, y[1] / l, y[2] / l]; z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]; }
    function places(props, sheath) {
      var out = []; if (sheath && mesh(sheath.kind) && mesh(sheath.kind).sheath) out.push({ kind: sheath.kind, part: 'sheath', m: at(sheath.o, sheath.dir, sheath.up) }); (props || []).forEach(function (w) {
        var q = mesh(w.kind); if (!q) return; out.push({ kind: w.kind, part: 'main', m: at(w.o, w.dir, w.up) });
        if (q.fore) out.push({ kind: w.kind, part: 'fore', m: at([0, 1, 2].map(function (k) { return w.o[k] - w.dir[k] * (w.work || 0); }), w.dir, w.up) });
        if (q.mag && w.magA && w.magB) { var d = [0, 1, 2].map(function (k) { return w.magB[k] - w.magA[k]; }); if (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 1e-6 && (w.kind !== 'shotgun' && w.kind !== 'shovel' || w.load > 0)) out.push({ kind: w.kind, part: 'mag', m: w.kind === 'shovel' ? at(w.o, w.dir, w.up) : at(w.magA, d, Math.abs(d[0] * w.dir[0] + d[1] * w.dir[1] + d[2] * w.dir[2]) > 0.9 * Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) ? w.up : w.dir) }); }
      }); return out;
    }
    function scene(kind) { if (made['.' + kind]) return made['.' + kind]; var s = shape(); SCENE[kind](s); return made['.' + kind] = done(s); }
    return { mesh: mesh, scene: scene, places: places, KINDS: Object.keys(MAKE), LIES: LIES, WET: WET };
  };
});
