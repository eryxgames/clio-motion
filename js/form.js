// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Skins for skeletons, from simple shapes: rounded cones, ellipsoids, boxes and rings that belong to bones, joined into
   one closed surface, made light, and shared out among the bones. js/recipe.js uses it.

   Form.shape.cone(a, ra, b, rb) .egg(c, r, turn) .box(c, half, round, turn) .ring(c, r, thick, turn)     { f, lo, hi }
   Form.build(bones, parts, o)      the meshes: [{ pos, nor, col, j, w, idx, part }], corners split where an edge is sharp
     bones   [{ name, parent, p, end, limb, near, trunk }] with every rest rotation nought (near: at the root of its limb)
     parts   [{ shapes: [{ b, bs, f, lo, hi, color, cut }], blend, soft, hard, color, grow, faces, ... }]
     o.faces how many triangles in all
     o.map   how many points wide a picture of the surface is to be (with o.unwrap: js/unwrap.js): then every mesh has uv, tan and face
             (the piece of each face) too, all have .charts and .w, and borders between colours need no edges in the mesh

   What makes the difference between a shape and a character that can be moved:
   - Shapes of different limbs never melt into one another, however near they are at rest: only those of the trunk do, and
     the first bone of a limb with what it hangs from.
   - A corner is carried by the bones whose shapes are nearest to it, and only by such as are neighbours in the skeleton.
     Then that is evened out along the skin, never through the air.
   - Where the surface is made light, corners are kept where bones share it, since that is where it has to bend. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioForm = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function at3(P, v) { return [P[3 * v], P[3 * v + 1], P[3 * v + 2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smin(a, b, k) { var h = k - Math.abs(a - b); return Math.min(a, b) - (h > 0 ? h * h / (4 * k) : 0); }

  // ------------------------------------------------------------------ shapes: a distance (negative inside) and a box round them
  // rows of a turn: what takes a place into the shape's own axes
  function into(q) { if (!q) return null; var x = q[0], y = q[1], z = q[2], w = q[3]; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]; }
  function around(c, h) { var r = Math.hypot(h[0], h[1], h[2]); return { lo: [c[0] - r, c[1] - r, c[2] - r], hi: [c[0] + r, c[1] + r, c[2] + r] }; }
  function within(c, h, R) { if (R) return around(c, h); return { lo: sub(c, h), hi: [c[0] + h[0], c[1] + h[1], c[2] + h[2]] }; }
  var shape = {
    /* wide: { d, k }: k times as wide along the unit vector d, which is at right angles to the cone */
    cone: function (a, ra, c, rc, wide) {
      if (wide && Math.abs(wide.k - 1) < 1e-6) wide = null; var d = sub(c, a), l2 = dot(d, d), k = wide ? 1 / wide.k - 1 : 0, u = wide && wide.d, m = Math.max(ra, rc), g = wide ? Math.max(wide.k, 1) : 1, thin = wide && wide.k < 1 ? wide.k : 1;
      return { r: Math.min(ra, rc) * thin, lo: [0, 1, 2].map(function (i) { return Math.min(a[i] - ra * g, c[i] - rc * g); }), hi: [0, 1, 2].map(function (i) { return Math.max(a[i] + ra * g, c[i] + rc * g); }), f: function (x, y, z) {
        var px = x - a[0], py = y - a[1], pz = z - a[2], t = l2 > 0 ? (px * d[0] + py * d[1] + pz * d[2]) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; px -= d[0] * t; py -= d[1] * t; pz -= d[2] * t; var r = ra + (rc - ra) * t;
        if (!u) return Math.sqrt(px * px + py * py + pz * pz) - r;
        // an oval: as an ellipsoid's distance is taken, near enough at the surface
        var s = (px * u[0] + py * u[1] + pz * u[2]) * k, k1, qx = px + s * u[0], qy = py + s * u[1], qz = pz + s * u[2], k0 = Math.sqrt(qx * qx + qy * qy + qz * qz); s = s / k * (1 / (wide.k * wide.k) - 1); qx = px + s * u[0]; qy = py + s * u[1]; qz = pz + s * u[2]; k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
        return k1 > 1e-9 ? k0 * (k0 - r) / k1 : -r * thin;
      } };
    },
    egg: function (c, r, q) {
      var R = into(q), b = within(c, r, R), m = Math.min(r[0], r[1], r[2]), i0 = 1 / r[0], i1 = 1 / r[1], i2 = 1 / r[2];
      return { r: m, lo: b.lo, hi: b.hi, f: function (x, y, z) {
        x -= c[0]; y -= c[1]; z -= c[2]; if (R) { var X = R[0] * x + R[1] * y + R[2] * z, Y = R[3] * x + R[4] * y + R[5] * z; z = R[6] * x + R[7] * y + R[8] * z; x = X; y = Y; }
        x *= i0; y *= i1; z *= i2; var k0 = Math.sqrt(x * x + y * y + z * z), k1 = Math.sqrt(x * x * i0 * i0 + y * y * i1 * i1 + z * z * i2 * i2); return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -m;
      } };
    },
    box: function (c, h, e, q) {
      var R = into(q), b = within(c, h, R), hx = h[0] - e, hy = h[1] - e, hz = h[2] - e;
      return { r: Math.min(h[0], h[1], h[2]), fine: Math.max(e, 0.12 * Math.min(h[0], h[1], h[2])), lo: b.lo, hi: b.hi, f: function (x, y, z) {
        x -= c[0]; y -= c[1]; z -= c[2]; if (R) { var X = R[0] * x + R[1] * y + R[2] * z, Y = R[3] * x + R[4] * y + R[5] * z; z = R[6] * x + R[7] * y + R[8] * z; x = X; y = Y; }
        x = Math.abs(x) - hx; y = Math.abs(y) - hy; z = Math.abs(z) - hz; var a = x > 0 ? x : 0, b2 = y > 0 ? y : 0, d = z > 0 ? z : 0; return Math.sqrt(a * a + b2 * b2 + d * d) + Math.min(Math.max(x, y, z), 0) - e;
      } };
    },
    // a ring lying flat (its hole looks up) unless it is turned
    ring: function (c, r, t, q) {
      var R = into(q), h = [r + t, t, r + t], b = within(c, h, R);
      return { r: t, lo: b.lo, hi: b.hi, f: function (x, y, z) { x -= c[0]; y -= c[1]; z -= c[2]; if (R) { var X = R[0] * x + R[1] * y + R[2] * z, Y = R[3] * x + R[4] * y + R[5] * z; z = R[6] * x + R[7] * y + R[8] * z; x = X; y = Y; } var a = Math.sqrt(x * x + z * z) - r; return Math.sqrt(a * a + y * y) - t; } };
    }
  };

  // ------------------------------------------------------------------ one part's surface as one distance
  /* The shapes are put in groups: the trunk's, and one for each limb with the limb (or the trunk) that it hangs from. Within
     a limb the pieces join with a small rounding only, or it would swell at every joint. */
  function field(bones, p) {
    var sh = p.shapes.filter(function (s) { return !s.cut; }), cuts = p.shapes.filter(function (s) { return s.cut; }), k = p.blend, ki = Math.min(k, Math.max(0.30 * k, 0.004)), G = {}, list = [], grow = p.grow || 0;
    function group(l) { if (G[l]) return G[l]; G[l] = { id: l, all: [], first: [], up: null }; list.push(G[l]); return G[l]; }
    sh.forEach(function (s, i) { s.i = i; var b = bones[s.b], g = group(b.trunk ? '' : b.limb); g.all.push(s); if (!b.trunk && b.near && !s.apart) g.first.push(s); });
    list.forEach(function (g) { if (!g.first.length) return; var b = bones[g.first[0].b], q = b.parent; while (q >= 0) { var u = G[bones[q].trunk ? '' : bones[q].limb]; if (u && u !== g) { g.up = u; break; } q = bones[q].parent; } });
    var tk = G[''] ? k : ki;
    function run(l, kk, x, y, z) { var d = l[0].f(x, y, z), i; for (i = 1; i < l.length; i++) d = smin(d, l[i].f(x, y, z), kk); return d; }
    var F = function (x, y, z) {
      var d = 1e3, i, g; for (i = 0; i < list.length; i++) { g = list[i]; g.d = run(g.all, g.id === '' ? tk : ki, x, y, z); if (g.d < d) d = g.d; }
      for (i = 0; i < list.length; i++) { g = list[i]; if (g.up && g.up.d < d + k + 0.01) { var e = smin(g.up.d, run(g.first, ki, x, y, z), k); if (e < d) d = e; } }
      d -= grow; for (i = 0; i < cuts.length; i++) { var c = -cuts[i].f(x, y, z); d = cuts[i].soft ? -smin(-d, -c, cuts[i].soft) : Math.max(d, c); } if (p.keep) d = p.keep(d, x, y, z); return d;
    };
    return F;
  }

  // ------------------------------------------------------------------ laid with squares where it is nought (surface nets)
  var E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  function nets(f, lo, hi, h) {
    var N = [0, 1, 2].map(function (i) { return Math.ceil((hi[i] - lo[i]) / h) + 1; }), nx = N[0], ny = N[1], nz = N[2], V = new Float32Array(nx * ny * nz).fill(1), B = 4, id = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [], i, j, q, bx, by, bz, e, d;
    for (bz = 0; bz < nz; bz += B) for (by = 0; by < ny; by += B) for (bx = 0; bx < nx; bx += B) {
      d = f(lo[0] + (bx + B / 2) * h, lo[1] + (by + B / 2) * h, lo[2] + (bz + B / 2) * h); var far = Math.abs(d) > 1.5 * B * h;
      for (q = bz; q < Math.min(bz + B, nz); q++) for (j = by; j < Math.min(by + B, ny); j++) for (i = bx; i < Math.min(bx + B, nx); i++) V[i + nx * (j + ny * q)] = far ? d < 0 ? -1 : 1 : f(lo[0] + i * h, lo[1] + j * h, lo[2] + q * h);
    }
    var sx = 1, sy = nx, sz = nx * ny, v = new Float64Array(8);
    for (q = 0; q < nz - 1; q++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var c = i + sy * j + sz * q, neg = 0; v[0] = V[c]; v[1] = V[c + sx]; v[2] = V[c + sy]; v[3] = V[c + sx + sy]; v[4] = V[c + sz]; v[5] = V[c + sx + sz]; v[6] = V[c + sy + sz]; v[7] = V[c + sx + sy + sz]; for (e = 0; e < 8; e++) if (v[e] < 0) neg++; if (!neg || neg === 8) continue;
      var x = 0, y = 0, z = 0, n = 0; for (e = 0; e < 12; e++) { var a = E[e][0], b = E[e][1]; if ((v[a] < 0) === (v[b] < 0)) continue; var t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
      id[c] = pos.length / 3; pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (q + z / n) * h);
    }
    function face(inside, a, b, c, d) { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (inside) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c); }
    for (q = 1; q < nz - 1; q++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
      c = i + sy * j + sz * q; var o0 = V[c] < 0;
      if (o0 !== V[c + sx] < 0) face(o0, id[c - sy - sz], id[c - sz], id[c], id[c - sy]);
      if (o0 !== V[c + sy] < 0) face(o0, id[c - sx - sz], id[c - sx], id[c], id[c - sz]);
      if (o0 !== V[c + sz] < 0) face(o0, id[c - sx - sy], id[c - sy], id[c], id[c - sx]);
    }
    return { pos: new Float64Array(pos), idx: new Uint32Array(tri) };
  }
  function slope(f, x, y, z, e, o) { o[0] = f(x + e, y, z) - f(x - e, y, z); o[1] = f(x, y + e, z) - f(x, y - e, z); o[2] = f(x, y, z + e) - f(x, y, z - e); var l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return l / (2 * e); }
  function settle(f, pos, h, times) { var g = [0, 0, 0], i, r; for (r = 0; r < times; r++) for (i = 0; i < pos.length; i += 3) { var s = slope(f, pos[i], pos[i + 1], pos[i + 2], 0.12 * h, g), d = clamp(f(pos[i], pos[i + 1], pos[i + 2]) / Math.max(s, 0.3), -0.6 * h, 0.6 * h); pos[i] -= g[0] * d; pos[i + 1] -= g[1] * d; pos[i + 2] -= g[2] * d; } }

  // onto an edge: where the surface is, and where it is as near to the one piece as to the other
  function brim(pos, i, f, two, h) {
    var a = [0, 0, 0], b = [0, 0, 0], r, e, i3 = 3 * i, from = [pos[i3], pos[i3 + 1], pos[i3 + 2]]; for (r = 0; r < 4; r++) { var x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2], u = f(x, y, z), v = two(x, y, z), su = slope(f, x, y, z, 0.1 * h, a), sv = slope(two, x, y, z, 0.1 * h, b), c = dot(a, b), D = 1 - c * c; if (su < 0.2 || sv < 0.1 || D < 0.05) break; u /= su; v /= sv; var p = -(u - c * v) / D, q = -(v - c * u) / D, l = 0; for (e = 0; e < 3; e++) l += (p * a[e] + q * b[e]) * (p * a[e] + q * b[e]); l = Math.sqrt(l); var k = l > 0.5 * h ? 0.5 * h / l : 1; for (e = 0; e < 3; e++) pos[i3 + e] += k * (p * a[e] + q * b[e]); if (l < 0.004 * h) break; }
    if (Math.hypot(pos[i3] - from[0], pos[i3 + 1] - from[1], pos[i3 + 2] - from[2]) > 1.1 * h || Math.abs(f(pos[i3], pos[i3 + 1], pos[i3 + 2])) > 0.2 * h) for (e = 0; e < 3; e++) pos[i3 + e] = from[e];
  }

  // ------------------------------------------------------------------ what carries each corner
  function kin(bones, a, b) {      // may a corner of the one be carried by the other too?
    if (a === b) return true; var A = bones[a], B = bones[b]; if (A.trunk && B.trunk) return true; var q = a, n; for (n = 0; n < 2; n++) { q = bones[q].parent; if (q < 0) break; if (q === b) return true; } q = b; for (n = 0; n < 2; n++) { q = bones[q].parent; if (q < 0) break; if (q === a) return true; }
    return A.trunk && B.near || B.trunk && A.near ? up(bones, a, b) || up(bones, b, a) : false;
  }
  function up(bones, a, b) { while (a >= 0) { if (a === b) return true; a = bones[a].parent; } return false; }
  function apart(p, a, b) { var d = sub(b, a), l = dot(d, d), t = l > 0 ? clamp(dot(sub(p, a), d) / l, 0, 1) : 0; return len(sub(p, [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t])); }
  function weigh(bones, p, g, h) {
    var n = g.pos.length / 3, sh = p.shapes.filter(function (s) { return !s.cut; }), ids = [], i, k, r, s;
    sh.forEach(function (s) { (s.bs || [s.b]).forEach(function (b) { if (ids.indexOf(b) < 0) ids.push(b); }); });
    var K = ids.length, w = new Float32Array(n * K), at = {}; ids.forEach(function (b, k) { at[b] = k; }); var d = new Float64Array(sh.length), KIN = sh.map(function (a) { return sh.map(function (b) { return kin(bones, a.b, b.b); }); });
    for (i = 0; i < n; i++) {
      var x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2], best = 0; for (s = 0; s < sh.length; s++) { d[s] = sh[s].f(x, y, z); if (d[s] < d[best]) best = s; }
      var o = i * K, sum = 0; if (p.hard) { share(sh[best], 1); } else for (s = 0; s < sh.length; s++) { if (!KIN[best][s]) continue; var e = Math.exp(-(d[s] - d[best]) / p.soft); if (e > 0.01) share(sh[s], e); }
      for (k = 0; k < K; k++) sum += w[o + k]; for (k = 0; k < K; k++) w[o + k] /= sum;
    }
    // a shape of one bone goes with it. One of several is shared by them by how near they are: one over the fourth power of the distance
    function share(s, e) { if (!s.bs) { if (e > w[o + at[s.b]]) w[o + at[s.b]] = e; return; } var t = 0, q = s.bs.map(function (b) { var v = Math.pow(Math.max(apart([x, y, z], bones[b].p, bones[b].end), 0.004), -4); t += v; return v; }); s.bs.forEach(function (b, k) { var v = e * q[k] / t; if (v > w[o + at[b]]) w[o + at[b]] = v; }); }
    if (K > 1 && !p.hard) for (r = clamp(Math.round(2.2 * p.soft * p.soft / (h * h)), 2, 40); r > 0; r--) {
      var u = Float32Array.from(w), c = new Float32Array(n).fill(1); for (i = 0; i < g.idx.length; i += 3) for (e = 0; e < 3; e++) { var a = g.idx[i + e], b = g.idx[i + (e + 1) % 3]; for (k = 0; k < K; k++) { u[a * K + k] += w[b * K + k]; u[b * K + k] += w[a * K + k]; } c[a]++; c[b]++; } for (i = 0; i < n; i++) for (k = 0; k < K; k++) w[i * K + k] = u[i * K + k] / c[i];
    }
    var J = new Uint16Array(4 * n), W = new Float32Array(4 * n);
    for (i = 0; i < n; i++) { var l = []; for (k = 0; k < K; k++) if (w[i * K + k] > 0.004) l.push([w[i * K + k], ids[k]]); l.sort(function (a, b) { return b[0] - a[0]; }); l = l.slice(0, 4); sum = l.reduce(function (a, b) { return a + b[0]; }, 0); for (k = 0; k < l.length; k++) { J[4 * i + k] = l[k][1]; W[4 * i + k] = l[k][0] / sum; } }
    return { j: J, w: W };
  }

  // ------------------------------------------------------------------ made light (edges taken away by what that costs)
  /* Garland and Heckbert's quadrics, with two costs more: corners that differ in what carries them, and in colour, are kept
     apart. m: { pos, idx, j, w, tag }, tag: a number by corner that may not be mixed (its part). */
  function lighten(m, want, bend) {
    var P = m.pos, n = P.length / 3, F = m.idx, nf = F.length / 3, Q = new Float64Array(10 * n), area = new Float64Array(n), rim = m.rim, of = new Array(n), alive = new Uint8Array(nf).fill(1), gone = new Uint8Array(n), ver = new Uint32Array(n), out = new Float64Array(3 * n), i, e, left = nf;
    for (i = 0; i < n; i++) of[i] = [];
    function normal(a, b, c, o) { a *= 3; b *= 3; c *= 3; var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]); }
    var N = [0, 0, 0], N2 = [0, 0, 0];
    for (i = 0; i < nf; i++) {
      var a = F[3 * i], b = F[3 * i + 1], c = F[3 * i + 2], l = normal(a, b, c, N); if (l < 1e-14) { alive[i] = 0; left--; continue; } var A = 0.5 * l * (m.see ? m.see[i] : 1), nx = N[0] / l, ny = N[1] / l, nz = N[2] / l, d = -(nx * P[3 * a] + ny * P[3 * a + 1] + nz * P[3 * a + 2]);
      [a, b, c].forEach(function (v) { of[v].push(i); area[v] += A / 3; out[3 * v] += N[0]; out[3 * v + 1] += N[1]; out[3 * v + 2] += N[2]; var q = 10 * v; Q[q] += A * nx * nx; Q[q + 1] += A * nx * ny; Q[q + 2] += A * nx * nz; Q[q + 3] += A * nx * d; Q[q + 4] += A * ny * ny; Q[q + 5] += A * ny * nz; Q[q + 6] += A * ny * d; Q[q + 7] += A * nz * nz; Q[q + 8] += A * nz * d; Q[q + 9] += A * d * d; });
    }
    // a border between colours keeps its line: a plane stands on each piece of it
    if (rim) for (i = 0; i < nf; i++) if (alive[i]) for (e = 0; e < 3; e++) { a = F[3 * i + e]; b = F[3 * i + (e + 1) % 3]; if (!rim[a] || !rim[b]) continue; l = normal(F[3 * i], F[3 * i + 1], F[3 * i + 2], N) || 1; var ex = P[3 * b] - P[3 * a], ey = P[3 * b + 1] - P[3 * a + 1], ez = P[3 * b + 2] - P[3 * a + 2], px = ey * N[2] - ez * N[1], py = ez * N[0] - ex * N[2], pz = ex * N[1] - ey * N[0], pl = Math.sqrt(px * px + py * py + pz * pz) || 1; px /= pl; py /= pl; pz /= pl; var pd = -(px * P[3 * a] + py * P[3 * a + 1] + pz * P[3 * a + 2]), pw = 1.5 * (ex * ex + ey * ey + ez * ez); [a, b].forEach(function (v) { var q = 10 * v; Q[q] += pw * px * px; Q[q + 1] += pw * px * py; Q[q + 2] += pw * px * pz; Q[q + 3] += pw * px * pd; Q[q + 4] += pw * py * py; Q[q + 5] += pw * py * pz; Q[q + 6] += pw * py * pd; Q[q + 7] += pw * pz * pz; Q[q + 8] += pw * pz * pd; Q[q + 9] += pw * pd * pd; }); }
    function err(q, r, x, y, z) { var s = 0, k = [x * x, 2 * x * y, 2 * x * z, 2 * x, y * y, 2 * y * z, 2 * y, z * z, 2 * z, 1]; for (var i = 0; i < 10; i++) s += (Q[q + i] + Q[r + i]) * k[i]; return Math.abs(s); }
    function differ(a, b) { var s = 0, i, k, w; for (i = 0; i < 4; i++) { w = m.w[4 * a + i]; if (!w) continue; for (k = 0; k < 4; k++) if (m.w[4 * b + k] && m.j[4 * b + k] === m.j[4 * a + i]) w -= m.w[4 * b + k]; s += Math.abs(w); } for (k = 0; k < 4; k++) { w = m.w[4 * b + k]; if (!w) continue; var has = false; for (i = 0; i < 4; i++) if (m.w[4 * a + i] && m.j[4 * a + i] === m.j[4 * b + k]) has = true; if (!has) s += w; } return 0.5 * s; }
    var best = [0, 0, 0, 0];
    function cost(a, b) {      // where the two had best meet, and what it costs
      var q = 10 * a, r = 10 * b, c = 1e30, t, l2 = 0; for (var i = 0; i < 3; i++) l2 += (P[3 * a + i] - P[3 * b + i]) * (P[3 * a + i] - P[3 * b + i]);
      for (var e = 0; e < 3; e++) { t = e === 2 ? 0.5 : e; if (rim && (rim[a] && !rim[b] && e !== 0 || rim[b] && !rim[a] && e !== 1)) continue; var x = P[3 * a] + (P[3 * b] - P[3 * a]) * t, y = P[3 * a + 1] + (P[3 * b + 1] - P[3 * a + 1]) * t, z = P[3 * a + 2] + (P[3 * b + 2] - P[3 * a + 2]) * t, s = err(q, r, x, y, z); if (s < c) { c = s; best[0] = x; best[1] = y; best[2] = z; best[3] = t; } }
      var w = differ(a, b), A2 = area[a] + area[b], kc = m.tone && m.tone[a] !== m.tone[b] ? 1 : 0; return c + A2 * (bend * bend * w * w + 0.02 * l2 + (kc ? 0.35 * l2 : 0));
    }
    function side2(t) { var s = 0; for (var e = 0; e < 3; e++) { var u = 3 * F[3 * t + e], v = 3 * F[3 * t + (e + 1) % 3]; s = Math.max(s, (P[u] - P[v]) * (P[u] - P[v]) + (P[u + 1] - P[v + 1]) * (P[u + 1] - P[v + 1]) + (P[u + 2] - P[v + 2]) * (P[u + 2] - P[v + 2])); } return s; }      // its longest side, squared
    // a heap of edges, cheapest first
    var H = [], HC = [], HA = [], HB = [], HV = [];
    function push(a, b) { var i = H.length, id = HC.length; HC.push(cost(a, b)); HA.push(a); HB.push(b); HV.push(ver[a] + ver[b]); H.push(id); while (i > 0) { var p = (i - 1) >> 1; if (HC[H[p]] <= HC[id]) break; H[i] = H[p]; i = p; } H[i] = id; }
    function pop() { var t = H[0], l = H.pop(), n = H.length, i = 0; if (n) { for (;;) { var c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && HC[H[c + 1]] < HC[H[c]]) c++; if (HC[H[c]] >= HC[l]) break; H[i] = H[c]; i = c; } H[i] = l; } return t; }
    for (i = 0; i < nf; i++) if (alive[i]) for (e = 0; e < 3; e++) { a = F[3 * i + e]; b = F[3 * i + (e + 1) % 3]; if (a < b) push(a, b); }
    var mark = new Uint32Array(n), stamp = 0;
    while (left > want && H.length) {
      var id = pop(); a = HA[id]; b = HB[id]; if (gone[a] || gone[b] || HV[id] !== ver[a] + ver[b]) continue;
      // the surface stays one that has an inside: the two may share two neighbours only
      stamp++; var share = 0, ok = true, fa = of[a], fb = of[b], k; for (i = 0; i < fa.length; i++) for (e = 0; e < 3; e++) mark[F[3 * fa[i] + e]] = stamp; var seen = {}; for (i = 0; i < fb.length; i++) for (e = 0; e < 3; e++) { k = F[3 * fb[i] + e]; if (k !== a && k !== b && mark[k] === stamp && !seen[k]) { seen[k] = 1; share++; } } if (share !== 2) continue;
      cost(a, b); var X = best.slice(), pa = [P[3 * a], P[3 * a + 1], P[3 * a + 2]], pb = [P[3 * b], P[3 * b + 1], P[3 * b + 2]], both = fa.concat(fb), old = [];
      for (i = 0; ok && i < both.length; i++) { k = both[i]; var h0 = F[3 * k] === a || F[3 * k + 1] === a || F[3 * k + 2] === a, h1 = F[3 * k] === b || F[3 * k + 1] === b || F[3 * k + 2] === b; if (h0 && h1) continue; old.push([k, normal(F[3 * k], F[3 * k + 1], F[3 * k + 2], N), N[0], N[1], N[2], side2(k)]); }
      for (i = 0; i < 3; i++) P[3 * a + i] = P[3 * b + i] = X[i];
      for (i = 0; ok && i < old.length; i++) { k = old[i]; var l1 = normal(F[3 * k[0]], F[3 * k[0] + 1], F[3 * k[0] + 2], N2), o0 = 3 * F[3 * k[0]], o1 = 3 * F[3 * k[0] + 1], o2 = 3 * F[3 * k[0] + 2]; if (N2[0] * (out[o0] + out[o1] + out[o2]) + N2[1] * (out[o0 + 1] + out[o1 + 1] + out[o2 + 1]) + N2[2] * (out[o0 + 2] + out[o1 + 2] + out[o2 + 2]) < 0) { ok = false; break; } if (k[1] < 0.06 * k[5]) continue; /* (a sliver has no side that could be kept) */ if (N2[0] * k[2] + N2[1] * k[3] + N2[2] * k[4] < 0.35 * l1 * k[1] || l1 < 0.04 * side2(k[0])) ok = false; }
      if (!ok) { for (i = 0; i < 3; i++) { P[3 * a + i] = pa[i]; P[3 * b + i] = pb[i]; } continue; }
      blendInto(a, b, X[3]); if (m.tone && X[3] > 0.5) m.tone[a] = m.tone[b]; if (rim && rim[b]) rim[a] = 1; for (i = 0; i < 10; i++) Q[10 * a + i] += Q[10 * b + i]; area[a] += area[b]; for (i = 0; i < 3; i++) out[3 * a + i] += out[3 * b + i]; gone[b] = 1; ver[a]++;
      var keep = []; both.forEach(function (k) { if (!alive[k]) return; var ia = -1, ib = -1; for (var e = 0; e < 3; e++) { if (F[3 * k + e] === a) ia = e; if (F[3 * k + e] === b) ib = e; } if (ia >= 0 && ib >= 0) { alive[k] = 0; left--; var o = F[3 * k + 3 - ia - ib]; of[o] = of[o].filter(function (q) { return q !== k; }); return; } if (ib >= 0) F[3 * k + ib] = a; keep.push(k); }); of[a] = keep; of[b] = null;
      stamp++; for (i = 0; i < keep.length; i++) for (e = 0; e < 3; e++) { k = F[3 * keep[i] + e]; if (k !== a && mark[k] !== stamp) { mark[k] = stamp; push(a, k); } }
    }
    function blendInto(a, b, t) {
      if (t === 0) return; var i, k; if (t === 1) { for (i = 0; i < 4; i++) { m.j[4 * a + i] = m.j[4 * b + i]; m.w[4 * a + i] = m.w[4 * b + i]; } return; }
      var l = {}; for (i = 0; i < 4; i++) { if (m.w[4 * a + i]) l[m.j[4 * a + i]] = (l[m.j[4 * a + i]] || 0) + (1 - t) * m.w[4 * a + i]; if (m.w[4 * b + i]) l[m.j[4 * b + i]] = (l[m.j[4 * b + i]] || 0) + t * m.w[4 * b + i]; }
      var o = Object.keys(l).map(function (q) { return [l[q], +q]; }).sort(function (x, y) { return y[0] - x[0]; }).slice(0, 4), s = o.reduce(function (x, y) { return x + y[0]; }, 0); for (k = 0; k < 4; k++) { m.j[4 * a + k] = k < o.length ? o[k][1] : 0; m.w[4 * a + k] = k < o.length ? o[k][0] / s : 0; }
    }
    // what is left, numbered afresh
    var to = new Int32Array(n).fill(-1), from = [], idx = [], face = []; for (i = 0; i < nf; i++) if (alive[i]) { face.push(i); for (e = 0; e < 3; e++) { k = F[3 * i + e]; if (to[k] < 0) { to[k] = from.length; from.push(k); } idx.push(to[k]); } }
    var pos = new Float64Array(3 * from.length), J = new Uint16Array(4 * from.length), W = new Float32Array(4 * from.length), tone = m.tone && new Int32Array(from.length), rims = rim && new Uint8Array(from.length); from.forEach(function (v, i) { for (e = 0; e < 3; e++) pos[3 * i + e] = P[3 * v + e]; for (e = 0; e < 4; e++) { J[4 * i + e] = m.j[4 * v + e]; W[4 * i + e] = m.w[4 * v + e]; } if (tone) tone[i] = m.tone[v]; if (rims) rims[i] = rim[v]; });
    return { pos: pos, idx: new Uint32Array(idx), j: J, w: W, tone: tone, rim: rims, from: from, face: face };
  }

  // what is still turned over lies mostly along a longer face: the edge between the two is laid the other way across them
  function mend(L, pv, made) {
    var P = L.pos, I = L.idx, nf = I.length / 3, g = [0, 0, 0], round, k; function up(a, b, c) {
      var A = 3 * a, B = 3 * b, C = 3 * c, x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], u = P[C] - P[A], v = P[C + 1] - P[A + 1], w = P[C + 2] - P[A + 2], q = made[pv[a]], n = [y * w - z * v, z * u - x * w, x * v - y * u]; slope(q.f, (P[A] + P[B] + P[C]) / 3, (P[A + 1] + P[B + 1] + P[C + 1]) / 3, (P[A + 2] + P[B + 2] + P[C + 2]) / 3, 0.3 * q.h, g); return (n[0] * g[0] + n[1] * g[1] + n[2] * g[2]) / (len(n) || 1); }
    for (round = 0; round < 4; round++) {
      var bad = [], at = new Map(), done = 0; for (k = 0; k < nf; k++) if (up(I[3 * k], I[3 * k + 1], I[3 * k + 2]) < 0) bad.push(k); if (!bad.length) return; for (k = 0; k < 3 * nf; k++) { var a = I[k], b = I[k % 3 === 2 ? k - 2 : k + 1], key = a * 4294967 + b; at.set(key, at.has(key) ? -1 : k); }
      var fresh = new Set(); bad.forEach(function (t) {
        if (fresh.has(t)) return; var best = null, much = 0.05; for (var e = 0; e < 3; e++) { var a = I[3 * t + e], b = I[3 * t + (e + 1) % 3], c = I[3 * t + (e + 2) % 3], o = at.get(b * 4294967 + a); if (o == null || o < 0 || L.rim && L.rim[a] && L.rim[b]) continue; var to = Math.floor(o / 3), d = I[3 * to + (o % 3 + 2) % 3]; if (fresh.has(to) || d === c || at.has(c * 4294967 + d) || at.has(d * 4294967 + c)) continue; var w = Math.min(up(a, d, c), up(d, b, c)); if (w > much) { much = w; best = [to, a, b, c, d]; } }
        if (!best) return; var q = best; I.set([q[1], q[4], q[3]], 3 * t); I.set([q[4], q[2], q[3]], 3 * q[0]); fresh.add(t); fresh.add(q[0]); done++; }); if (!done) break;
    }
    // and if that does not help either, a corner of it is drawn into one of its neighbours, where all faces round it then look outwards
    var gone = new Set(), of = pv.map(function () { return []; }); for (k = 0; k < 3 * nf; k++) of[I[k]].push(Math.floor(k / 3)); function ring(v) { var s = new Set(); of[v].forEach(function (t) { if (!gone.has(t)) for (var e = 0; e < 3; e++) if (I[3 * t + e] !== v) s.add(I[3 * t + e]); }); return s; }
    // (three faces that close round a corner are a fold standing on it: the one face under them takes their place)
    function from(v, a, not) { var l = []; of[v].forEach(function (t) { if (gone.has(t) || t === not) return; for (var e = 0; e < 3; e++) if (I[3 * t + e] === v && I[3 * t + (e + 1) % 3] === a) l.push([t, I[3 * t + (e + 2) % 3]]); }); return l; }
    for (k = 0; k < nf; k++) { if (gone.has(k) || up(I[3 * k], I[3 * k + 1], I[3 * k + 2]) >= 0) continue; for (var e0 = 0; e0 < 3; e0++) { var v0 = I[3 * k + e0], a0 = I[3 * k + (e0 + 1) % 3], b0 = I[3 * k + (e0 + 2) % 3], got = null; from(v0, b0, k).forEach(function (s) { from(v0, s[1], k).forEach(function (r) { if (!got && r[1] === a0 && r[0] !== s[0] && s[1] !== a0 && up(a0, b0, s[1]) > 0.15) got = [s[0], r[0], s[1]]; }); }); if (!got) continue; I.set([a0, b0, got[2]], 3 * k); of[got[2]].push(k); gone.add(got[0]); gone.add(got[1]); break; } }
    for (k = 0; k < nf; k++) {
      if (gone.has(k) || up(I[3 * k], I[3 * k + 1], I[3 * k + 2]) >= 0) continue; var pick = null, least = 0.15; for (var e = 0; e < 3; e++) { var v = I[3 * k + e], rv = ring(v); if (L.rim && L.rim[v]) continue; rv.forEach(function (u) { if (pv[u] !== pv[v] || L.tone && L.tone[u] !== L.tone[v]) return; var ru = ring(u), both = 0, w = 1; rv.forEach(function (x) { if (ru.has(x)) both++; }); if (both !== 2) return; of[v].forEach(function (t) { if (gone.has(t)) return; var z = [I[3 * t], I[3 * t + 1], I[3 * t + 2]]; if (z.indexOf(u) >= 0) return; w = Math.min(w, up(z[0] === v ? u : z[0], z[1] === v ? u : z[1], z[2] === v ? u : z[2])); }); if (w > least) { least = w; pick = [v, u]; } }); }
      if (pick) of[pick[0]].forEach(function (t) { if (gone.has(t)) return; if (I[3 * t] === pick[1] || I[3 * t + 1] === pick[1] || I[3 * t + 2] === pick[1]) { gone.add(t); return; } for (var e = 0; e < 3; e++) if (I[3 * t + e] === pick[0]) I[3 * t + e] = pick[1]; of[pick[1]].push(t); });
    }
    if (gone.size) { var I2 = new Uint32Array(3 * (nf - gone.size)), F2 = [], j = 0; for (k = 0; k < nf; k++) if (!gone.has(k)) { I2[j++] = I[3 * k]; I2[j++] = I[3 * k + 1]; I2[j++] = I[3 * k + 2]; F2.push(L.face[k]); } L.idx = I2; L.face = F2; }
  }

  // ------------------------------------------------------------------ all of it
  function build(bones, parts, o) {
    o = o || {}; var made = [], total = 0;
    parts.forEach(function (p, pi) {
      var solid = p.shapes.filter(function (s) { return !s.cut; }); if (!solid.length) return; var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], thin = 1e9, i;
      solid.forEach(function (s) { thin = Math.min(thin, s.fine || s.r); for (i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], s.lo[i]); hi[i] = Math.max(hi[i], s.hi[i]); } });
      var size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), h = p.h || clamp(0.42 * (thin + (p.grow || 0)), size / 170, size / 14), f = field(bones, p), m2 = (p.grow || 0) + 2.6 * h; for (i = 0; i < 3; i++) { lo[i] -= m2; hi[i] += m2; }
      var g = nets(f, lo, hi, h); if (!g.idx.length) { made.push(null); return; } settle(f, g.pos, h, 2);
      // where one colour meets another, stiff pieces meet, or something is cut away, there is to be an edge: corners near it are slid onto it
      var colors = [], cuts = p.shapes.filter(function (s) { return s.cut && !s.soft; }), crisp = p.hard || p.blend < 0.0015, part = solid.map(function (s, k) { if (colors.indexOf(s.color) < 0) colors.push(s.color); return crisp ? k : o.map ? 0 : colors.indexOf(s.color); }), many = Math.max.apply(null, part) + 1, tone = null;
      if (many > 1 || cuts.length) {
        var gr = [0, 0, 0], nn = [0, 0, 0], n = g.pos.length / 3, vals = new Float64Array(solid.length); tone = new Int32Array(n); g.rim = new Uint8Array(n);
        // which piece the surface belongs to here (a cut counts as one), and how far this place is from the next one's
        var piece = function (x, y, z) { var a = 1e9, k = 0, c; solid.forEach(function (s, q) { var d = s.f(x, y, z); if (d < a) { a = d; k = part[q]; } }); a -= p.grow || 0; for (c = 0; c < cuts.length; c++) { var v = -cuts[c].f(x, y, z); if (v > a) { a = v; k = many + c; } } return k; };
        var gap = function (own) { return function (x, y, z) { var a = 1e9, b = 1e9, c, q, m, v; for (q = 0; q < solid.length; q++) { v = solid[q].f(x, y, z); if (part[q] === own) { if (v < a) a = v; } else if (v < b) b = v; } m = Math.min(a, b) - (p.grow || 0); if (own < many) { v = b - a; for (c = 0; c < cuts.length; c++) v = Math.min(v, m + cuts[c].f(x, y, z)); return v; } v = -cuts[own - many].f(x, y, z); q = v - m; for (c = 0; c < cuts.length; c++) if (c !== own - many) q = Math.min(q, v + cuts[c].f(x, y, z)); return q; }; };
        g.gaps = {}; g.gapOf = function (k) { return g.gaps[k] || (g.gaps[k] = gap(k)); };
        for (i = 0; i < n; i++) { var x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2], c0 = piece(x, y, z), two = g.gapOf(c0), d = two(x, y, z); tone[i] = c0; if (d < 1.2 * h) { var s = slope(two, x, y, z, 0.1 * h, gr); slope(f, x, y, z, 0.12 * h, nn); var q = dot(gr, nn), t2 = 1 - q * q; if (t2 > 0.06 && s > 0.15) { var st = d / s / t2; if (st < 0.62 * h) { g.rim[i] = 1; for (var e = 0; e < 3; e++) g.pos[3 * i + e] -= st * (gr[e] - q * nn[e]); brim(g.pos, i, f, two, h); } } } }
      }
      var w = weigh(bones, p, g, h); g.j = w.j; g.w = w.w; g.tone = tone; g.h = h; g.f = f; g.part = p; g.pi = pi; g.solid = solid; g.colors = colors; g.size = size; made.push(g); total += g.idx.length / 3;
    });
    made = made.filter(Boolean);
    // what a close-fitting layer covers is not seen: it is made as light as can be, and taken out at the end
    made.forEach(function (g) { var over = made.filter(function (q) { return q.part.over === g.part.name && g.part.name; }).map(function (q) { var k = {}, e; for (e in q.part) k[e] = q.part[e]; k.shapes = k.shapes.filter(function (s) { return s.copied || s.cut; }); return k.shapes.some(function (s) { return !s.cut; }) ? { f: field(bones, k) } : null; }).filter(Boolean); if (!over.length) return; /* (only what bends just as it does hides it) */ g.see = new Float64Array(g.idx.length / 3).fill(1); g.hid = function (x, y, z, by) { return over.some(function (q) { return q.f(x, y, z) < -by; }); }; for (var i = 0; i < g.see.length; i++) { var a = 3 * g.idx[3 * i], b = 3 * g.idx[3 * i + 1], c = 3 * g.idx[3 * i + 2]; if (g.hid((g.pos[a] + g.pos[b] + g.pos[c]) / 3, (g.pos[a + 1] + g.pos[b + 1] + g.pos[c + 1]) / 3, (g.pos[a + 2] + g.pos[b + 2] + g.pos[c + 2]) / 3, 0.003)) g.see[i] = 1e-3; } });
    // small things are looked at more closely than large ones: an eye gets more faces than its size alone would give it
    var big = 0; made.forEach(function (g) { big = Math.max(big, g.size); }); made.forEach(function (g) { var k = clamp(Math.pow(big / g.size, 0.75), 1, 14), n = g.idx.length / 3; if (k > 1.05) { if (!g.see) g.see = new Float64Array(n).fill(1); for (var i = 0; i < n; i++) g.see[i] *= k; } });
    var want = o.faces || 8000, before = total;
    // all parts in one go, so that the faces go where there is something to show
    var n = 0, nf = 0, all; made.forEach(function (g) { g.v0 = n; g.f0 = nf; n += g.pos.length / 3; nf += g.idx.length / 3; });
    all = { pos: new Float64Array(3 * n), idx: new Uint32Array(3 * nf), j: new Uint16Array(4 * n), w: new Float32Array(4 * n), tone: new Int32Array(n), rim: new Uint8Array(n), see: new Float64Array(nf).fill(1) };
    made.forEach(function (g, k) { all.pos.set(g.pos, 3 * g.v0); all.j.set(g.j, 4 * g.v0); all.w.set(g.w, 4 * g.v0); for (var i = 0; i < g.idx.length; i++) all.idx[3 * g.f0 + i] = g.idx[i] + g.v0; for (i = 0; i < g.pos.length / 3; i++) all.tone[g.v0 + i] = g.tone ? g.tone[i] : 0; if (g.see) all.see.set(g.see, g.f0); if (g.rim) all.rim.set(g.rim, g.v0); });
    var bend = o.bend == null ? 0.010 : o.bend, L = nf > want ? lighten(all, want, bend) : null; if (!L) { L = all; L.from = []; for (var i0 = 0; i0 < n; i0++) L.from.push(i0); L.face = []; for (i0 = 0; i0 < nf; i0++) L.face.push(i0); }
    var out = made.map(function (g) { return { part: g.part, pos: [], nor: [], col: [], j: [], w: [], idx: [], uv: [], face: [], g: g, map: {} }; }), whose = function (list, key, v) { var a = 0, b = list.length - 1; while (a < b) { var m = (a + b + 1) >> 1; if (list[m][key] <= v) a = m; else b = m - 1; } return a; };
    // back onto the surface, part by part
    var pv = L.from.map(function (v) { return whose(made, 'v0', v); }), one = new Float64Array(3), kk; for (kk = 0; kk < pv.length; kk++) { var g1 = made[pv[kk]]; one[0] = L.pos[3 * kk]; one[1] = L.pos[3 * kk + 1]; one[2] = L.pos[3 * kk + 2]; if (g1.gapOf && L.rim[kk]) brim(one, 0, g1.f, g1.gapOf(L.tone[kk]), g1.h); else settle(g1.f, one, 1.5 * g1.h, 2); L.pos[3 * kk] = one[0]; L.pos[3 * kk + 1] = one[1]; L.pos[3 * kk + 2] = one[2]; }
    // here and there a small face has been turned over by that: its corners are drawn towards their neighbours and laid down again
    var nb = null, tries, gn = [0, 0, 0]; for (tries = 0; tries < 10; tries++) { var odd = {}, any = 0; for (kk = 0; kk < L.face.length; kk++) { var A = 3 * L.idx[3 * kk], Bb = 3 * L.idx[3 * kk + 1], Cc = 3 * L.idx[3 * kk + 2], Q = L.pos, g3 = made[pv[L.idx[3 * kk]]], ux = Q[Bb] - Q[A], uy = Q[Bb + 1] - Q[A + 1], uz = Q[Bb + 2] - Q[A + 2], vx = Q[Cc] - Q[A], vy = Q[Cc + 1] - Q[A + 1], vz = Q[Cc + 2] - Q[A + 2]; slope(g3.f, (Q[A] + Q[Bb] + Q[Cc]) / 3, (Q[A + 1] + Q[Bb + 1] + Q[Cc + 1]) / 3, (Q[A + 2] + Q[Bb + 2] + Q[Cc + 2]) / 3, 0.12 * g3.h, gn); if ((uy * vz - uz * vy) * gn[0] + (uz * vx - ux * vz) * gn[1] + (ux * vy - uy * vx) * gn[2] < 0) { any++; odd[A / 3] = odd[Bb / 3] = odd[Cc / 3] = 1; } } if (!any) break;
      if (!nb) { nb = pv.map(function () { return []; }); for (kk = 0; kk < L.idx.length; kk += 3) for (var e3 = 0; e3 < 3; e3++) nb[L.idx[kk + e3]].push(L.idx[kk + (e3 + 1) % 3]); } Object.keys(odd).map(Number).forEach(function (v) { var s = [0, 0, 0], l = nb[v], g4 = made[pv[v]]; var edge = L.rim && L.rim[v] && g4.gapOf; if (edge) l = l.filter(function (q) { return L.rim[q]; }); if (!l.length) return; l.forEach(function (q) { for (var e = 0; e < 3; e++) s[e] += L.pos[3 * q + e] / l.length; }); for (var e = 0; e < 3; e++) one[e] = 0.5 * (s[e] + L.pos[3 * v + e]); if (edge) brim(one, 0, g4.f, g4.gapOf(L.tone[v]), g4.h); else settle(g4.f, one, 1.5 * g4.h, 1); for (e = 0; e < 3; e++) L.pos[3 * v + e] = one[e]; }); }
    mend(L, pv, made); var gg = [0, 0, 0], hidden = 0, cut = null, seen2 = [];
    if (o.map) {      // the pieces of the picture are cut before the corners are parted, from what is seen only
      for (kk = 0; kk < L.face.length; kk++) { var gm = made[whose(made, 'f0', L.face[kk])], t3 = [L.idx[3 * kk], L.idx[3 * kk + 1], L.idx[3 * kk + 2]]; if (gm.hid && t3.every(function (v) { return gm.hid(L.pos[3 * v], L.pos[3 * v + 1], L.pos[3 * v + 2], 0.002); })) continue; seen2.push(kk); }
      var ix2 = new Uint32Array(3 * seen2.length), big2 = made.reduce(function (s, g) { return Math.max(s, g.size); }, 0); seen2.forEach(function (k, e) { for (var i = 0; i < 3; i++) ix2[3 * e + i] = L.idx[3 * k + i]; }); cut = o.unwrap(L.pos, ix2, o.map, { gap: Math.max(3, Math.round(o.map / 250)), fine: function (t) { var g = made[whose(made, 'f0', L.face[seen2[t]])]; return clamp(Math.pow(big2 / g.size, 0.30), 1, 2.6) * (g.part.fine || 1); } }); cut.at = {}; seen2.forEach(function (k, e) { cut.at[k] = e; });
    }
    for (kk = 0; kk < L.face.length; kk++) {
      var k1 = whose(made, 'f0', L.face[kk]), g2 = made[k1], u = out[k1], t = [L.idx[3 * kk], L.idx[3 * kk + 1], L.idx[3 * kk + 2]], m = [0, 0, 0], e2; for (e2 = 0; e2 < 3; e2++) for (var a2 = 0; a2 < 3; a2++) m[a2] += L.pos[3 * t[e2] + a2] / 3; var own = cross(sub(at3(L.pos, t[1]), at3(L.pos, t[0])), sub(at3(L.pos, t[2]), at3(L.pos, t[0]))), ol = len(own), broad = ol > 0.02 * g2.h * g2.h;
      if (g2.hid && t.every(function (v) { return g2.hid(L.pos[3 * v], L.pos[3 * v + 1], L.pos[3 * v + 2], 0.002); }) && g2.hid(m[0], m[1], m[2], 0.002)) { hidden++; continue; }
      var c = 0, ck = cut ? cut.at[kk] : -1; if (cut && ck === undefined) { hidden++; continue; } if (cut) c = cut.chart[ck]; else if (g2.colors.length > 1) { var bd = 1e9; g2.solid.forEach(function (s) { var d = s.f(m[0], m[1], m[2]); if (d < bd) { bd = d; c = g2.colors.indexOf(s.color); } }); }
      for (e2 = 0; e2 < 3; e2++) {
        // the way the surface faces at this corner, seen from this face: so an edge stays an edge
        var v = t[e2], x = L.pos[3 * v], y = L.pos[3 * v + 1], z = L.pos[3 * v + 2], q = 0.12, X = x + (m[0] - x) * q, Y = y + (m[1] - y) * q, Z = z + (m[2] - z) * q; slope(g2.f, X, Y, Z, 0.06 * g2.h, gg);
        // (the narrow side of cloth: near its corner the surface still looks to the front, so the face says it itself)
        var od = broad ? (own[0] * gg[0] + own[1] * gg[1] + own[2] * gg[2]) / ol : 1; if (od < 0.15 && od > -0.5) gg = [own[0] / ol, own[1] / ol, own[2] / ol];
        var list = u.map[v] || (u.map[v] = []), hit = -1; for (a2 = 0; a2 < list.length; a2++) if (list[a2].c === c && list[a2].n[0] * gg[0] + list[a2].n[1] * gg[1] + list[a2].n[2] * gg[2] > 0.80) { hit = a2; break; }
        if (hit < 0) { hit = list.length; list.push({ c: c, n: gg.slice(), s: [0, 0, 0], i: u.pos.length / 3 }); u.pos.push(x, y, z); u.nor.push(0, 0, 0); u.col.push(c); if (cut) u.uv.push(cut.u[3 * ck + e2] / o.map, cut.v[3 * ck + e2] / o.map); for (a2 = 0; a2 < 4; a2++) { u.j.push(L.j[4 * v + a2]); u.w.push(L.w[4 * v + a2]); } }
        var r = list[hit]; for (a2 = 0; a2 < 3; a2++) r.s[a2] += gg[a2]; u.idx.push(r.i);
      }
      if (cut) u.face.push(c);
    }
    out.forEach(function (u) { Object.keys(u.map).forEach(function (v) { u.map[v].forEach(function (r) { var l = len(r.s) || 1; for (var i = 0; i < 3; i++) u.nor[3 * r.i + i] = r.s[i] / l; }); }); if (cut) {
      /* which way the map's first number grows along the surface, from the faces round each corner */
      var run = new Float64Array(u.pos.length), P = u.pos, U = u.uv; for (var f = 0; f < u.idx.length; f += 3) { var a = u.idx[f], b = u.idx[f + 1], c = u.idx[f + 2], v1 = U[2 * b + 1] - U[2 * a + 1], v2 = U[2 * c + 1] - U[2 * a + 1], D = (U[2 * b] - U[2 * a]) * v2 - (U[2 * c] - U[2 * a]) * v1 < 0 ? -1 : 1, g = [0, 1, 2].map(function (k) { return D * ((P[3 * b + k] - P[3 * a + k]) * v2 - (P[3 * c + k] - P[3 * a + k]) * v1); }); [a, b, c].forEach(function (i) { run[3 * i] += g[0]; run[3 * i + 1] += g[1]; run[3 * i + 2] += g[2]; }); }
      u.tan = []; for (var v = 0; v < u.pos.length / 3; v++) { var T = cut.charts[u.col[v]], tg = [run[3 * v], run[3 * v + 1], run[3 * v + 2]], tn = len(tg); if (tn > 1e-12) T = { T: [tg[0] / tn, tg[1] / tn, tg[2] / tn], sign: T.sign };
        var nx = u.nor[3 * v], ny = u.nor[3 * v + 1], nz = u.nor[3 * v + 2], d = T.T[0] * nx + T.T[1] * ny + T.T[2] * nz, tx = T.T[0] - d * nx, ty = T.T[1] - d * ny, tz = T.T[2] - d * nz, tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; u.tan.push(tx / tl, ty / tl, tz / tl, T.sign); } } u.color = u.g.colors; u.h = u.g.h; u.f = u.g.f; delete u.map; delete u.g; });
    if (cut) { out.charts = cut.charts; out.w = o.map; out.filled = cut.filled; } out.before = before; out.hidden = hidden; return out;
  }
  // ------------------------------------------------------------------ things that are turned on a lathe rather than modelled: tyres, rims, springs
  // flat faces become a mesh whose corners are parted where the surface bends by more than a third of a right angle or so
  function parted(P, F, tone) {
    var n = F.length / 3, N = [], by = {}, i, e, o = { pos: [], nor: [], idx: [], tone: [], from: [] }; for (i = 0; i < n; i++) { var a = F[3 * i], b = F[3 * i + 1], c = F[3 * i + 2], q = cross(sub(P[b], P[a]), sub(P[c], P[a])); N.push(q); [a, b, c].forEach(function (v) { (by[v] = by[v] || []).push(i); }); }
    var U = N.map(function (q) { var l = len(q) || 1; return [q[0] / l, q[1] / l, q[2] / l]; }), seen = {};
    for (i = 0; i < n; i++) for (e = 0; e < 3; e++) { var v = F[3 * i + e], s = [0, 0, 0]; by[v].forEach(function (t) { if (dot(U[t], U[i]) > 0.80) { s[0] += N[t][0]; s[1] += N[t][1]; s[2] += N[t][2]; } }); var l = len(s) || 1; s = [s[0] / l, s[1] / l, s[2] / l]; var k = v + '|' + tone[i] + '|' + s.map(function (x) { return Math.round(64 * x); }).join(), at = seen[k]; if (at === undefined) { at = seen[k] = o.pos.length / 3; o.pos.push(P[v][0], P[v][1], P[v][2]); o.nor.push(s[0], s[1], s[2]); o.tone.push(tone[i]); o.from.push(v); } o.idx.push(at); }
    return o;
  }
  /* An arm without bones: z along it from its root (0 to l), y the way its under side looks, x to the side. Along that side it has suckers in rows, or hooks.
     o: { l, r(f): how thick at f of its length, faces, suckers (rows), hooks (rows), from (where they begin), rings (ridges round it, as a worm has), flat }
     tone: 0 its skin, 1 what is in the suckers, 2 their rims and the hooks;  along: f of each corner; under: 1 on the under side, 0 on its back */
  function arm(o) {
    var l = o.l, R = o.r, PI = Math.PI, rows = o.suckers || 0, hooks = o.hooks || 0, part = rows || hooks ? 0.56 : 1, n = clamp(Math.round(Math.sqrt(part * o.faces / 2 / 2.8)), 5, 16), m = Math.max(8, Math.round(part * o.faces / 2 / n)), P = [], N = [], F = [], T = [], A = [], U = [], i, k, e;
    if (o.rings) { m = Math.max(m, 4 * o.rings); n = Math.max(5, Math.round(part * o.faces / 2 / m)); } function rad(f) { return R(f) * (o.rings ? 1 + 0.085 * Math.sin(2 * PI * o.rings * f) : 1); } function corner(x, y, z, a, b, c, t, f, u) { P.push(x, y, z); N.push(a, b, c); T.push(t); A.push(f); U.push(u); return A.length - 1; }
    for (i = 0; i <= m; i++) { var f = i / m, r = rad(f), d = (rad(Math.min(1, f + 1e-3)) - rad(Math.max(0, f - 1e-3))) / (2e-3 * l) * (f > 0 && f < 1 ? 1 : 0.5); for (k = 0; k < n; k++) { var a = 2 * PI * k / n, s = Math.sin(a), c = Math.cos(a), y = c * (c > 0 ? 1 - (o.flat || 0) : 1), q = Math.sqrt(1 + d * d); corner(r * s, r * y, f * l, s / q, c / q, -d / q, 0, f, smoothstep(0.1, 0.75, c)); } }
    for (i = 0; i < m; i++) for (k = 0; k < n; k++) { a = i * n + k; var b = i * n + (k + 1) % n; F.push(a, a + n, b, b, a + n, b + n); } var tip = corner(0, 0, l + rad(1) * 0.7, 0, 0, 1, 0, 1, 0); for (k = 0; k < n; k++) F.push(m * n + k, tip, m * n + (k + 1) % n);
    // cups, or hooks, as close together as they are large, and no more than there are faces for
    var rw = rows || hooks, each = rows ? 18 : 8, most = Math.floor((o.faces - 2 * n * m - n) / each / Math.max(rw, 1)), f0 = o.from == null ? 0.10 : o.from, sum = 0, step, at; if (!rw || most < 3) return out(); var wide = rw === 1 ? 0.52 : 0.40; for (at = f0; at < 0.97; at += 0.01) sum += 0.01 * l / R(at); step = Math.max(sum / most, 2.15 * wide);
    for (e = 0; e < rw; e++) { at = f0 + (e % 2 ? 0.5 * step * R(f0) / l : 0); while (at < 0.97) { r = rad(at); var g = rw === 1 ? 0 : (e / (rw - 1) - 0.5) * 1.15, sg = Math.sin(g), cg = Math.cos(g), w = wide * r, bot = r * (1 - (o.flat || 0)) * 0.95; (rows ? cup : hook)([sg * r * 0.95, cg * bot, at * l], [sg, cg, 0], w, at); at += step * r / l; } }
    return out();
    function cup(c, d, w, f) { var s = [d[1], -d[0], 0], z = [0, 0, 1], h = 0.55 * w, rim = [], in1 = [], base = [], j, K = 6; for (j = 0; j < K; j++) { var a = 2 * PI * j / K, x = [s[0] * Math.cos(a) + z[0] * Math.sin(a), s[1] * Math.cos(a), Math.sin(a)]; base.push(corner(c[0] + w * x[0], c[1] + w * x[1], c[2] + w * x[2], x[0], x[1], x[2], 2, f, 1)); rim.push(corner(c[0] + 0.92 * w * x[0] + h * d[0], c[1] + 0.92 * w * x[1] + h * d[1], c[2] + 0.92 * w * x[2], 0.5 * x[0] + 0.8 * d[0], 0.5 * x[1] + 0.8 * d[1], 0.5 * x[2], 2, f, 1)); } var mid = corner(c[0] + 0.15 * h * d[0], c[1] + 0.15 * h * d[1], c[2], d[0], d[1], 0, 1, f, 1); for (j = 0; j < K; j++) { a = (j + 1) % K; F.push(base[j], base[a], rim[j], rim[j], base[a], rim[a], rim[j], rim[a], mid); } }
    function hook(c, d, w, f) { var s = [d[1], -d[0], 0], h = 2.6 * w, b = [], j, K = 4; for (j = 0; j < K; j++) { var a = 2 * PI * j / K, x = [s[0] * Math.cos(a), s[1] * Math.cos(a), Math.sin(a)]; b.push(corner(c[0] + 0.5 * w * x[0], c[1] + 0.5 * w * x[1], c[2] + 0.8 * w * x[2], x[0], x[1], x[2], 2, f, 1)); } var mid = [c[0] + 0.62 * h * d[0], c[1] + 0.62 * h * d[1], c[2] - 0.15 * w], m2 = b.map(function (_, j) { var a = 2 * PI * j / K; return corner(mid[0] + 0.28 * w * s[0] * Math.cos(a), mid[1] + 0.28 * w * s[1] * Math.cos(a), mid[2] + 0.40 * w * Math.sin(a), s[0] * Math.cos(a), s[1] * Math.cos(a), Math.sin(a), 2, f, 1); }), end = corner(c[0] + h * d[0], c[1] + h * d[1], c[2] - 0.9 * w, d[0], d[1], 0, 2, f, 1); for (j = 0; j < K; j++) { a = (j + 1) % K; F.push(b[j], b[a], m2[j], m2[j], b[a], m2[a], m2[j], m2[a], end); } }
    function out() { // every face looks outwards: those of the cups are turned by their corners' own directions
      for (i = 0; i < F.length; i += 3) { a = 3 * F[i]; b = 3 * F[i + 1]; c = 3 * F[i + 2]; var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * (N[a] + N[b] + N[c]) + y * (N[a + 1] + N[b + 1] + N[c + 1]) + z * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { k = F[i + 1]; F[i + 1] = F[i + 2]; F[i + 2] = k; } }
      for (i = 0; i < N.length; i += 3) { var g = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= g; N[i + 1] /= g; N[i + 2] /= g; } return { pos: P, nor: N, idx: F, tone: T, along: A, under: U }; }
  }
  function smoothstep(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }

  /* A wheel: x along its axle, outwards, y up, z forwards, its middle at nought. tone: 0 the tyre, 1 the rim, 2 what is dark in it.
     o: { r, w, rim (of r), tread: 'blocks' | 'ribs' | 'plain', lugs, spokes, deep (how deep the tread is, of r) } */
  function wheel(o) {
    var r = o.r, w = o.w, rb = r * (o.rim || 0.58), h = r - rb, g = (o.deep || 0.05) * r, fine = o.fine == null ? 1 : o.fine, tread = o.tread || 'blocks', lugs = o.lugs || Math.max(12, Math.round((fine < 0.3 ? 0.75 : 1) * 2 * Math.PI * r / Math.max(0.36 * r, 0.02))), P = [], F = [], T = [], PI = Math.PI;
    function quad(a, b, c, d, t) { F.push(a, c, b, a, d, c); T.push(t, t); }
    // rows from the inner edge over the tread to the outer one: [x, height, kind]; kind 1: the shoulder blocks, 2: the middle ones
    var half = w / 2, row = [[-0.40, -h, 0], [-0.49, -0.72 * h, 0], [-0.50, -0.40 * h, 0], [-0.47, -0.16 * h, 1], [-0.43, 0, 1], [-0.22, 0, 1], [-0.19, 0, 2], [0, 0.012 * r, 2], [0.19, 0, 2], [0.22, 0, 1], [0.43, 0, 1], [0.47, -0.16 * h, 1], [0.50, -0.40 * h, 0], [0.49, -0.72 * h, 0], [0.40, -h, 0]], rows = row.length, cols, ang = [], up = [];
    if (tread === 'blocks') { var cut = fine > 0.6 ? [0, 0.05, 0.40, 0.45, 0.50, 0.55, 0.90, 0.95] : [0.02, 0.43, 0.52, 0.93]; cols = cut.length * lugs; for (var i = 0; i < lugs; i++) cut.forEach(function (u, e) { ang.push((i + u) / lugs * 2 * PI); up.push(e); }); } else { cols = Math.max(Math.round(20 + 8 * fine), Math.round(40 * Math.sqrt(r / 0.3) * (0.6 + 0.4 * fine))); for (i = 0; i < cols; i++) { ang.push(i / cols * 2 * PI); up.push(1); } }
    function raised(e, kind) { return fine > 0.6 ? kind === 2 ? e === 1 || e === 2 : e === 5 || e === 6 : kind === 2 ? e < 2 : e > 1; }      // (blocks in the middle and at the shoulders, in turns)
    for (i = 0; i < cols; i++) row.forEach(function (q, k) {
      var x = q[0] * w, e = up[i], rr = r + q[1], a = ang[i]; if (q[2] && tread === 'blocks') { if (!raised(e, q[2])) rr -= g * (q[1] < -0.01 * r ? 0.5 : 1); a += (q[2] === 2 ? 0.35 : 0.18) * (Math.abs(q[0]) / 0.5) * 2 * PI / lugs; }
      if (tread === 'ribs' && (k === 5 || k === 6 || k === 8 || k === 9)) rr -= g; P.push([x, rr * Math.cos(a), rr * Math.sin(a)]);
    });
    for (i = 0; i < cols; i++) for (var k = 0; k + 1 < rows; k++) { var i2 = (i + 1) % cols; quad(i * rows + k, i * rows + k + 1, i2 * rows + k + 1, i2 * rows + k, 0); }
    // the rim: a profile that is turned, from the inside over the dish to the cap. Where it is open between the spokes one sees the drum behind
    function lathe(prof, n, t, shut) { var at = P.length, e; for (i = 0; i < n; i++) { var a = i / n * 2 * PI; prof.forEach(function (q) { P.push([q[0] * w, q[1] * rb * Math.cos(a), q[1] * rb * Math.sin(a)]); }); } var m = prof.length; for (i = 0; i < n; i++) for (e = 0; e + 1 < m; e++) { i2 = (i + 1) % n; quad(at + i * m + e, at + i * m + e + 1, at + i2 * m + e + 1, at + i2 * m + e, t); } if (shut) { var mid = P.length, j = shut > 0 ? m - 1 : 0; P.push([prof[j][0] * w, 0, 0]); for (i = 0; i < n; i++) { var a1 = at + i * m + j, a2 = at + ((i + 1) % n) * m + j; if (shut > 0) F.push(a1, a2, mid); else F.push(a2, a1, mid); T.push(t); } } }
    var n = Math.max(Math.round(12 + 8 * fine), Math.round(34 * Math.sqrt(r / 0.3) * (0.5 + 0.5 * fine))); if (!o.both) { lathe([[-0.28, 0.90], [-0.28, 0.10]], n, 2, 1); lathe([[-0.34, 0.10], [-0.34, 0.90], [-0.42, 1.04]], n, 2, -1); lathe([[0.39, 1.05], [0.44, 1.04], [0.425, 0.95], [0.34, 0.89], [0.20, 0.86], [-0.29, 0.88]], n, 1, 0); lathe([[0.02, 0.80], [0.02, 0.30]], n, 2, 0);
    lathe([[0.00, 0.34], [0.20, 0.33], [0.235, 0.29], [0.24, 0.16], [0.31, 0.15], [0.325, 0.11]], 14, 1, 1); }
    else {      // one that is seen from both sides, as on a motorcycle: open between the spokes, a hub with two caps, a brake disc on either side
      lathe([[0.39, 1.05], [0.44, 1.04], [0.425, 0.95], [0.34, 0.89], [0.20, 0.86], [-0.20, 0.86], [-0.34, 0.89], [-0.425, 0.95], [-0.44, 1.04], [-0.39, 1.05]], n, 1, 0);
      lathe([[-0.52, 0.08], [-0.50, 0.10], [-0.44, 0.11], [-0.40, 0.17], [-0.16, 0.19], [0.16, 0.19], [0.40, 0.17], [0.44, 0.11], [0.50, 0.10], [0.52, 0.08]], 16, 1, -1); lathe([[0.44, 0.11], [0.50, 0.10], [0.52, 0.08]], 16, 1, 1);
      [-1, 1].forEach(function (e) { var a = [[0.37 * e, 0.36], [0.37 * e, 0.66], [0.33 * e, 0.66], [0.33 * e, 0.36]]; if (e > 0) a.reverse(); lathe(a.concat([a[0]]), n, 2, 0); });
    }
    // spokes, and the bolts round the middle
    var sp = o.spokes == null ? 6 : o.spokes; function box(a, r0, r1, w0, w1, x0, x1, xo, t) { var c = Math.cos(a), s = Math.sin(a), at = P.length; [[x0, r0, w0], [x0 + xo, r1, w1], [x1, r0, w0], [x1 + xo, r1, w1]].forEach(function (q) { [-1, 1].forEach(function (d) { var y = q[1] * rb, z = d * q[2] * rb; P.push([q[0] * w, y * c - z * s, y * s + z * c]); }); }); [[4, 5, 7, 6], [1, 0, 2, 3], [0, 4, 6, 2], [5, 1, 3, 7], [2, 6, 7, 3], [0, 1, 5, 4]].forEach(function (q) { quad(at + q[0], at + q[1], at + q[2], at + q[3], t); }); }
    if (o.both) { for (i = 0; i < sp; i++) box(i / sp * 2 * PI, 0.15, 0.90, 0.07, 0.05, -0.10, 0.10, 0, 1); for (i = 0; i < 6; i++) { box((i + 0.5) / 6 * 2 * PI, 0.15, 0.40, 0.03, 0.03, 0.34, 0.36, 0, 2); box((i + 0.5) / 6 * 2 * PI, 0.15, 0.40, 0.03, 0.03, -0.36, -0.34, 0, 2); } return parted(P, F, T); }
    for (i = 0; i < sp; i++) box(i / sp * 2 * PI, 0.26, 0.90, 0.13, 0.085, 0.07, 0.22, 0.10, 1); for (i = 0; i < 5; i++) box((i + 0.5) / 5 * 2 * PI, 0.20, 0.27, 0.035, 0.035, 0.20, 0.27, 0, 2);
    return parted(P, F, T);
  }
  /* A spring: wire round the line from nought to (0, l, 0). along: for every corner how far up it is, 0 to 1. */
  function coil(o) {
    var R = o.r, w = o.wire, l = o.l, turns = o.turns || 7, few = o.fine != null && o.fine < 0.6, S = few ? 4 : 6, seg = few ? 9 : 12, n = Math.round(turns * seg), P = [], F = [], T = [], along = [], i, k, PI = Math.PI; for (i = 0; i <= n; i++) { var t = i / n, a = 2 * PI * turns * t, flat = clamp((t - 0.06) / 0.88, 0, 1), y = w + (l - 2 * w) * flat, c = [Math.cos(a), 0, Math.sin(a)]; for (k = 0; k < S; k++) { var b = 2 * PI * k / S; P.push([c[0] * (R + w * Math.cos(b)), y + w * Math.sin(b), c[2] * (R + w * Math.cos(b))]); along.push(y / l); } }
    for (i = 0; i < n; i++) for (k = 0; k < S; k++) { var k2 = (k + 1) % S, p = i * S + k, q = i * S + k2, r = p + S, s = q + S; F.push(p, q, s, p, s, r); T.push(0, 0); } [0, n].forEach(function (e) { for (k = 1; k + 1 < S; k++) { if (e) F.push(e * S, e * S + k, e * S + k + 1); else F.push(0, k + 1, k); T.push(0); } });
    var m = parted(P, F, T); m.along = m.from.map(function (v) { return along[v]; }); return m;
  }

  return { shape: shape, build: build, wheel: wheel, coil: coil, arm: arm, field: field, nets: nets, lighten: lighten, smin: smin };
});
