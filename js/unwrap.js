// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A surface cut into pieces that lie flat, and the pieces packed into one square picture: where each corner of each face is in it.
     ClioUnwrap(pos, idx, w, { gap, fine })   pos: x y z for each corner, idx: three corners a face, w: the picture's width in points,
                                              gap: how many points stay free between pieces, fine(face): how many times as large a face is drawn
     -> { u, v: by face and corner (3 * face + corner), in points; chart: by face; charts: [{ T, B, sign }]; scale: points for a metre }
   T, B: where to the right and up in the picture point in space. The same way as CLIo Rig's (src/repaint.js) does it. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioUnwrap = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function pieces(P, I) {      // from the largest face not yet taken, over every edge, as long as the faces look roughly one way
    var n = I.length / 3, N = [], A = new Float64Array(n), edge = new Map(), next = [], t, e; for (t = 0; t < n; t++) next.push([]);
    for (t = 0; t < n; t++) {
      var a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], q = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]), l = Math.sqrt(dot(q, q)); A[t] = l / 2; N.push(l > 0 ? [q[0] / l, q[1] / l, q[2] / l] : [0, 0, 0]);
      for (e = 0; e < 3; e++) { var x = I[3 * t + e], y = I[3 * t + (e + 1) % 3], k = Math.min(x, y) * 4194304 + Math.max(x, y), o = edge.get(k); if (o === undefined) edge.set(k, t); else if (o !== t) { next[t].push(o); next[o].push(t); } }
    }
    var of = new Int32Array(n).fill(-1), order = Array.from(A.keys()).sort(function (x, y) { return A[y] - A[x]; }), out = [];
    function grow(seed, least, id) {
      var sum = N[seed].map(function (x) { return x * A[seed]; }), list = [seed], open = next[seed].slice(), i, t, k; of[seed] = id;
      while (open.length) { var bi = -1, bd = least, m = unit(sum); for (i = open.length - 1; i >= 0 && i > open.length - 400; i--) { t = open[i]; if (of[t] >= 0) { open.splice(i, 1); if (bi > i) bi--; continue; } var d = dot(N[t], m); if (A[t] < 1e-12) d = 1; if (d > bd) { bd = d; bi = i; if (d > 0.985) break; } } if (bi < 0) break; t = open.splice(bi, 1)[0]; of[t] = id; list.push(t); for (k = 0; k < 3; k++) sum[k] += N[t][k] * A[t]; next[t].forEach(function (q) { if (of[q] < 0) open.push(q); }); }
      return { list: list, n: unit(sum) };
    }
    order.forEach(function (t) { if (of[t] < 0) out.push(grow(t, 0.60, out.length)); });
    // scraps go to the neighbour they lie flattest against
    for (var pass = 0; pass < 3; pass++) out.forEach(function (q, c) {
      if (!q.list.length || q.list.length > 8) return; var by = new Map(), best = -1, bs = 0; q.list.forEach(function (t) { next[t].forEach(function (o) { if (of[o] !== c) by.set(of[o], (by.get(of[o]) || 0) + 1); }); });
      by.forEach(function (w, o) { var flat = Math.min.apply(null, q.list.map(function (t) { return A[t] < 1e-12 ? 1 : dot(N[t], out[o].n); })); if (flat > 0.30 && w * flat > bs) { bs = w * flat; best = o; } }); if (best < 0) return; q.list.forEach(function (t) { of[t] = best; out[best].list.push(t); }); q.list = [];
    });
    return { charts: out.filter(function (q) { return q.list.length; }), N: N, A: A };
  }
  function regroup(list, set, I) {      // faces left over, as pieces that hang together
    var left = new Set(list), out = [], byv = new Map(); list.forEach(function (t) { for (var e = 0; e < 3; e++) { var i = I[3 * t + e]; if (!byv.has(i)) byv.set(i, []); byv.get(i).push(t); } });
    while (left.size) { var s = left.values().next().value, g = [s], sum = set.N[s].map(function (x) { return x * set.A[s]; }); left.delete(s); for (var i = 0; i < g.length; i++) for (var e = 0; e < 3; e++) byv.get(I[3 * g[i] + e]).forEach(function (o) { if (left.has(o) && dot(set.N[o], set.N[s]) > 0.60) { left.delete(o); g.push(o); for (var k = 0; k < 3; k++) sum[k] += set.N[o][k] * set.A[o]; } }); out.push({ list: g, n: unit(sum) }); }
    return out;
  }
  return function (P, I, w, o) {
    o = o || {}; var gap = o.gap || 4, set = pieces(P, I), todo = set.charts, laid = [], nf = I.length / 3, i, t;
    // each on its own plane; faces that would lie over others of the same piece make a new one
    function flatten() { while (todo.length) {
      var q = todo.pop(), u0 = unit(Math.abs(q.n[1]) < 0.9 ? cross([0, 1, 0], q.n) : cross([1, 0, 0], q.n)), v0 = cross(q.n, u0), at = new Map(), f = 0, area = 0, best = null, a, k; q.list.forEach(function (t) { area += set.A[t]; f += set.A[t] * (o.fine ? o.fine(t) : 1); }); f = area > 0 ? f / area : 1;
      q.list.forEach(function (t) { for (var e = 0; e < 3; e++) { var i = I[3 * t + e]; if (!at.has(i)) at.set(i, [f * (P[3 * i] * u0[0] + P[3 * i + 1] * u0[1] + P[3 * i + 2] * u0[2]), f * (P[3 * i] * v0[0] + P[3 * i + 1] * v0[1] + P[3 * i + 2] * v0[2])]); } }); area *= f * f;
      for (a = 0; a < 90; a += 6) { var c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; at.forEach(function (p) { var x = c * p[0] + s * p[1], y = -s * p[0] + c * p[1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }); var m = (x1 - x0) * (y1 - y0); if (!best || m < best.m * 0.97) best = { m: m, c: c, s: s, x0: x0, y0: y0, w: x1 - x0, h: y1 - y0 }; }
      var to = new Map(), T = [0, 1, 2].map(function (k) { return best.c * u0[k] + best.s * v0[k]; }), B = [0, 1, 2].map(function (k) { return -best.s * u0[k] + best.c * v0[k]; }), up = best.h > best.w; at.forEach(function (p, i) { var x = best.c * p[0] + best.s * p[1] - best.x0, y = -best.s * p[0] + best.c * p[1] - best.y0; to.set(i, up ? [y, best.w - x] : [x, y]); }); if (up) { var T0 = T; T = B; B = T0.map(function (x) { return -x; }); }
      var W = Math.max(best.w, best.h), H = Math.min(best.w, best.h);
      // does it lie over itself? drawn small, face by face
      var g = 96 / Math.max(W, 1e-9), gw = 98, gh = Math.ceil(H * g) + 2, map = new Int32Array(gw * gh).fill(-1), over = new Set(q.list.filter(function (t) { return set.A[t] > 1e-10 && dot(set.N[t], q.n) < 0.12; })), sorted = q.list.slice().sort(function (a, b) { return set.A[b] - set.A[a]; });
      if (q.list.length > 1) sorted.forEach(function (t) { var z = [0, 1, 2].map(function (e) { return to.get(I[3 * t + e]).map(function (x) { return x * g + 0.5; }); }), a = z[0], b = z[1], c = z[2], d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(d) < 1e-6) return; var hit = 0, all = 0, px = [], x, y; for (y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(gh - 1, Math.max(a[1], b[1], c[1])); y++) for (x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(gw - 1, Math.max(a[0], b[0], c[0])); x++) { var v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, r = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d; if (v < 0.02 || r < 0.02 || v + r > 0.98) continue; all++; if (map[y * gw + x] >= 0) hit++; px.push(y * gw + x); } if (hit > 1 && hit > 0.15 * all) over.add(t); else px.forEach(function (i) { map[i] = t; }); });
      if (over.size && over.size < q.list.length && !(q.tries > 6)) { var tr = (q.tries || 0) + 1; todo.push({ list: q.list.filter(function (t) { return !over.has(t); }), n: q.n, tries: tr }); regroup(q.list.filter(function (t) { return over.has(t); }), set, I).forEach(function (c) { c.tries = tr; todo.push(c); }); continue; }
      laid.push({ list: q.list, n: q.n, to: to, W: W, H: H, area: area, T: T, B: B, f: f });
    } }
    flatten();
    // a piece much longer than the picture could be wide would make all the others small: it is cut across
    var most = 0.80 * Math.sqrt(laid.reduce(function (s, q) { return s + q.area; }, 0) / 0.62); laid = laid.filter(function (q) { var n = Math.ceil(q.W / most), cut = []; if (n < 2 || q.list.length < 2 * n) return true; q.list.forEach(function (t) { var x = 0, e; for (e = 0; e < 3; e++) x += q.to.get(I[3 * t + e])[0] / 3; var k = Math.max(0, Math.min(n - 1, Math.floor(n * x / q.W))); (cut[k] = cut[k] || []).push(t); }); cut.forEach(function (l) { todo.push({ list: l, n: q.n }); }); return false; }); flatten();
    /* Packed by their outlines: the largest first, each at the first place where it lies clear of the others. The picture is
       divided into squares for that; a piece takes the squares it touches, and nobody else may touch the ones beside those. */
    laid.sort(function (a, b) { return b.W * b.H - a.W * a.H; }); var total = laid.reduce(function (s, q) { return s + q.area; }, 0), cell = Math.max(2, Math.round(gap * 0.75)), g2 = Math.floor(w / cell), words = Math.ceil(g2 / 32) + 1;
    function outline(q, scale, turned) {
      var W = Math.ceil((q.W * scale + 1) / cell) + 1, H = Math.ceil((q.H * scale + 1) / cell) + 1, cw = turned ? H : W, chh = turned ? W : H, bits = new Uint8Array(cw * chh), k = scale / cell, rows = [], x, y; function put(x, y) { var a = turned ? y : x, b = turned ? x : y; if (a >= 0 && b >= 0 && a < cw && b < chh) bits[b * cw + a] = 1; }
      q.list.forEach(function (t) { var z = [0, 1, 2].map(function (e) { var p = q.to.get(I[3 * t + e]); return [p[0] * k + 0.5 / cell, p[1] * k + 0.5 / cell]; }), a = z[0], b = z[1], c = z[2], x0 = Math.floor(Math.min(a[0], b[0], c[0])), x1 = Math.floor(Math.max(a[0], b[0], c[0])), y0 = Math.floor(Math.min(a[1], b[1], c[1])), y1 = Math.floor(Math.max(a[1], b[1], c[1])), E = [[a, b], [b, c], [c, a]], turn = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) || 1; for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var no = false; for (var e = 0; e < 3; e++) { var p = E[e][0], r = E[e][1], ex = r[0] - p[0], ey = r[1] - p[1]; if (turn * (ex * (y + 0.5 - p[1]) - ey * (x + 0.5 - p[0])) < -0.5 * (Math.abs(ex) + Math.abs(ey))) { no = true; break; } } if (!no) put(x, y); } });
      for (y = 0; y < chh; y++) { var r = new Uint32Array(Math.ceil((cw + 2) / 32) + 1); for (x = 0; x < cw; x++) if (bits[y * cw + x]) r[x >> 5] |= 1 << (x & 31); rows.push(r); } return { w: cw, h: chh, rows: rows, bits: bits };
    }
    function find(used, m, from, before) { var n = Math.ceil(m.w / 32); for (var y = from; y + m.h <= g2; y++) { if (before && y >= before.y) return before; for (var x = 0; x + m.w <= g2; x++) { var d = x >> 5, e = x & 31, ok = true; for (var r = 0; r < m.h && ok; r++) { var U = used[y + r], R = m.rows[r]; for (var k = 0; k < n; k++) { var v = R[k]; if (!v) continue; if (U[d + k] & (v << e) || e && U[d + k + 1] & (v >>> (32 - e))) { ok = false; break; } } } if (ok) return { x: x, y: y, m: m }; } } return before; }
    function place(scale) {
      var used = [], floor = 0, i; for (i = 0; i < g2 + 2; i++) used.push(new Uint32Array(words + 2));
      for (i = 0; i < laid.length; i++) {
        var q = laid[i], small = q.area * scale * scale < 40 * cell * cell, at = null, k, x, y, a, b; for (k = 0; k < (small ? 1 : 2); k++) { var m = outline(q, scale, !!k); if (m.w > g2 || m.h > g2) continue; var was = at; at = find(used, m, small ? floor : 0, at); if (at && at !== was) at.turned = !!k; } if (!at) return false; q.x = at.x * cell; q.y = at.y * cell; q.turned = at.turned; m = at.m;
        for (y = 0; y < m.h; y++) for (x = 0; x < m.w; x++) if (m.bits[y * m.w + x]) for (b = -1; b <= 1; b++) { var Y = at.y + y + b; if (Y < 0 || Y >= g2) continue; for (a = -1; a <= 1; a++) { var X = at.x + x + a; if (X >= 0 && X < g2) used[Y][X >> 5] |= 1 << (X & 31); } }
        if (small) while (floor < g2) { var full = true; for (k = 0; k < Math.floor(g2 / 32); k++) if (used[floor][k] !== 0xffffffff) { full = false; break; } if (!full) break; floor++; }
      }
      return true;
    }
    var scale = Math.sqrt(0.80 * w * w / Math.max(total, 1e-12)); for (i = 0; i < 40 && !place(scale); i++) scale *= 0.955;
    var U = new Float32Array(3 * nf), V = new Float32Array(3 * nf), C = new Int32Array(nf); laid.forEach(function (q, c) { q.list.forEach(function (t) { C[t] = c; for (var e = 0; e < 3; e++) { var p = q.to.get(I[3 * t + e]), a = q.turned ? p[1] : p[0], b = q.turned ? p[0] : p[1]; U[3 * t + e] = q.x + 0.5 + a * scale; V[3 * t + e] = q.y + 0.5 + b * scale; } }); });
    return { u: U, v: V, chart: C, scale: scale, charts: laid.map(function (q) { var T = q.turned ? q.B : q.T, B = q.turned ? q.T : q.B; return { T: T, B: B, sign: q.turned ? -1 : 1, scale: scale * q.f, faces: q.list.length }; }), filled: total * scale * scale / (w * w) };
  };
});
