// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A person in clothes as a skinned model, made from nothing: the detailed body that comes with the library, and the
   test piece for models from elsewhere (js/model.js).

   var bytes = ClioFigure(ClioGlb)({ names: 'plain' });      // a .glb: about 25,000 corners, 58 bones with fingers and eyes
     names   how the bones are called: 'plain' (LeftArm, ...), 'mixamo' (mixamorig:LeftArm), 'unreal' (upperarm_l), 'vrm' (J_Bip_L_UpperArm)
     arms    how far the arms hang below level at rest, degrees (40; 0: a T)
     build   how heavy: 1 as drawn, 0.85 slight, 1.3 heavy
     fine    the size of a face for a face of the drawing (1; 1.6: a third of the corners)
     colors  { skin, hair, top, trousers, shoes, sole, trim } as '#rrggbb'

   The surface is where a smooth sum of rounded cones and ellipsoids is zero, laid with quads (surface nets). Each
   shape belongs to a bone; a corner is carried by the bones whose shapes are nearest to it, evened out along the skin. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioFigure = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return function (G) {
    var COLORS = { skin: '#c68e6a', hair: '#2b211c', top: '#2f5d62', trousers: '#39414b', shoes: '#26282c', sole: '#e8e4da', trim: '#e2711d', eyes: '#1c2224' };
    var NAMES = {
      plain: function (s, n) { return s + n; }, mixamo: function (s, n) { return 'mixamorig:' + s + n; },
      unreal: function (s, n) {
        var T = { Hips: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'head', Shoulder: 'clavicle', Arm: 'upperarm', ForeArm: 'lowerarm', Hand: 'hand', UpLeg: 'thigh', Leg: 'calf', Foot: 'foot', ToeBase: 'ball', Eye: 'eye' }, f = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(n);
        return (f ? f[1].toLowerCase() + '_0' + f[2] : T[n]) + (s ? s === 'Left' ? '_l' : '_r' : '');
      },
      vrm: function (s, n) {
        var T = { Hips: 'Hips', Spine: 'Spine', Spine1: 'Chest', Spine2: 'UpperChest', Neck: 'Neck', Head: 'Head', Shoulder: 'Shoulder', Arm: 'UpperArm', ForeArm: 'LowerArm', Hand: 'Hand', UpLeg: 'UpperLeg', Leg: 'LowerLeg', Foot: 'Foot', ToeBase: 'ToeBase', Eye: 'FaceEye' }, f = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(n);
        return 'J_Bip_' + (s ? s[0] : 'C') + '_' + (f ? (f[1] === 'Pinky' ? 'Little' : f[1]) + f[2] : T[n]);
      },
      // names that say nothing: only the bones' places are left to go by
      none: (function () { var k = 0; return function () { return 'joint_' + (k++); }; })()
    };
    function lin(h) { return [1, 3, 5].map(function (i) { return Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2); }).concat([1]); }

    return function (o) {
      o = o || {};
      var name = NAMES[o.names || 'plain'], down = (o.arms == null ? 40 : o.arms) * Math.PI / 180, W = o.build || 1, fine = o.fine || 1, C = {}, k; for (k in COLORS) C[k] = o.colors && o.colors[k] || COLORS[k];
      // ------------------------------------------------------------ the bones, each at its place in the world (left is +x, forwards is +z)
      var bones = [], at = {};
      function bone(id, parent, p) { at[id] = bones.length; bones.push({ id: id, parent: parent == null ? -1 : at[parent], p: p }); }
      var FL, FR, tips = {}, H = {}, parts = [], sheets = [], both = [1, -1], S = function (x) { return x > 0 ? 'Left' : 'Right'; };
      function add(a, b, t) { return [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t]; }
      function people() {
      bone('Hips', null, [0, 0.97, 0]); bone('Spine', 'Hips', [0, 1.06, 0]); bone('Spine1', 'Spine', [0, 1.17, -0.005]); bone('Spine2', 'Spine1', [0, 1.29, -0.01]); bone('Neck', 'Spine2', [0, 1.475, -0.02]); bone('Head', 'Neck', [0, 1.565, 0]);
      FL = { Thumb: [0.040, 0.032, 0.025], Index: [0.040, 0.025, 0.020], Middle: [0.044, 0.028, 0.021], Ring: [0.041, 0.026, 0.020], Pinky: [0.032, 0.020, 0.017] }; FR = { Thumb: 0.0108, Index: 0.0088, Middle: 0.0090, Ring: 0.0084, Pinky: 0.0074 };
      ['Left', 'Right'].forEach(function (s) {
        var x = s === 'Left' ? 1 : -1, d = [x * Math.cos(down), -Math.sin(down), 0], n = [x * Math.sin(down), Math.cos(down), 0], c = [0, 0, 1], sh = [x * (0.175 + 0.02 * (W - 1)), 1.425, -0.015], el = add(sh, d, 0.285), wr = add(add(el, d, 0.255), c, 0.012);
        bone(s + 'Eye', 'Head', [x * 0.030, 1.645, 0.0660]);
        bone(s + 'Shoulder', 'Spine2', [x * 0.035, 1.43, -0.005]); bone(s + 'Arm', s + 'Shoulder', sh); bone(s + 'ForeArm', s + 'Arm', el); bone(s + 'Hand', s + 'ForeArm', wr);
        H[s] = { d: d, n: n, c: c, wr: wr };
        [['Thumb', 0.022, 0.026], ['Index', 0.092, 0.0275], ['Middle', 0.096, 0.0085], ['Ring', 0.092, -0.0105], ['Pinky', 0.084, -0.0285]].forEach(function (f, i) {
          var g = f[0] === 'Thumb' ? [d[0] * 0.72 + c[0] * 0.62 - n[0] * 0.30, d[1] * 0.72 + c[1] * 0.62 - n[1] * 0.30, d[2] * 0.72 + c[2] * 0.62 - n[2] * 0.30] : add(d, c, (2 - i) * 0.055), l = Math.hypot(g[0], g[1], g[2]), p = add(add(add(wr, d, f[1]), c, f[2]), n, f[0] === 'Thumb' ? -0.008 : 0);
          g = g.map(function (q) { return q / l; });
          for (var j = 0; j < 3; j++) { bone(s + 'Hand' + f[0] + (j + 1), j ? s + 'Hand' + f[0] + j : s + 'Hand', p); p = add(p, g, FL[f[0]][j]); } tips[s + f[0]] = p;
        });
        bone(s + 'UpLeg', 'Hips', [x * 0.095, 0.93, 0]); bone(s + 'Leg', s + 'UpLeg', [x * 0.100, 0.50, 0.010]); bone(s + 'Foot', s + 'Leg', [x * 0.105, 0.088, -0.022]); bone(s + 'ToeBase', s + 'Foot', [x * 0.112, 0.020, 0.105]);
      });
      }
      function P(id) { return bones[at[id]].p; }

      // ------------------------------------------------------------ shapes: [bone, kind, ...]. cone: a, ra, b, rb; egg: centre, radii
      function cone(b, a, ra, c, rc) { var d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; return { b: at[b], lo: [0, 1, 2].map(function (i) { return Math.min(a[i] - ra, c[i] - rc); }), hi: [0, 1, 2].map(function (i) { return Math.max(a[i] + ra, c[i] + rc); }), f: function (x, y, z) { var px = x - a[0], py = y - a[1], pz = z - a[2], t = l2 > 0 ? (px * d[0] + py * d[1] + pz * d[2]) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; px -= d[0] * t; py -= d[1] * t; pz -= d[2] * t; return Math.sqrt(px * px + py * py + pz * pz) - (ra + (rc - ra) * t); } }; }
      function egg(b, c, r) { return { b: at[b], lo: [0, 1, 2].map(function (i) { return c[i] - r[i]; }), hi: [0, 1, 2].map(function (i) { return c[i] + r[i]; }), f: function (x, y, z) { var a = (x - c[0]) / r[0], e = (y - c[1]) / r[1], g = (z - c[2]) / r[2], k0 = Math.sqrt(a * a + e * e + g * g), k1 = Math.sqrt(a * a / (r[0] * r[0]) + e * e / (r[1] * r[1]) + g * g / (r[2] * r[2])); return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(r[0], r[1], r[2]); } }; }
      function smin(a, b, k) { var h = k - Math.abs(a - b); return Math.min(a, b) - (h > 0 ? h * h / (4 * k) : 0); }
      function m(v, x) { return [v[0] * x, v[1], v[2]]; }
      function limb(c, a) { a.forEach(function (s) { s.c = c; }); return a; }
      function clothes() {

      // the jacket, sleeves and all
      var top = [egg('Hips', [0, 1.005, 0.004], [0.152 * W, 0.062, 0.114 * W]), egg('Spine', [0, 1.085, 0.004], [0.137 * W, 0.115, 0.100 * W * W]), egg('Spine1', [0, 1.215, 0.002], [0.150 * W, 0.135, 0.108 * W]), egg('Spine2', [0, 1.325, -0.004], [0.160 * W, 0.125, 0.108 * W]), cone('Neck', [0, 1.462, -0.022], 0.064, [0, 1.502, -0.010], 0.059)];
      both.forEach(function (x) {
        var s = S(x), a = P(s + 'Arm'), e = P(s + 'ForeArm'), w = P(s + 'Hand'), cu = add(e, [w[0] - e[0], w[1] - e[1], w[2] - e[2]], 0.93);
        top.push(egg('Spine2', [x * 0.060, 1.350, 0.036], [0.084, 0.074, 0.054 * W]), egg('Spine2', [x * 0.072, 1.365, -0.052], [0.086, 0.098, 0.058]), cone(s + 'Shoulder', [x * 0.030, 1.468, -0.022], 0.044, [x * 0.140, 1.436, -0.016], 0.048));
        top.push.apply(top, limb(s, [cone(s + 'Arm', add(a, H[s].d, 0.008), 0.061 * Math.sqrt(W), add(a, H[s].d, 0.12), 0.053 * W), cone(s + 'Arm', add(a, H[s].d, 0.12), 0.053 * W, e, 0.043), cone(s + 'ForeArm', e, 0.043, add(e, H[s].d, 0.08), 0.043), cone(s + 'ForeArm', add(e, H[s].d, 0.08), 0.043, cu, 0.032)]));
      });
      parts.push({ color: C.top, h: 0.0105, k: 0.045, sig: 0.020, shapes: top, rough: 0.85, near: function (s, b) { return 0; } });
      // a zip and cuffs
      parts.push({ color: C.trim, h: 0.007, k: 0.004, sig: 0.006, rough: 0.6, shapes: both.map(function (x) { var s = S(x), e = P(s + 'ForeArm'), w = P(s + 'Hand'), v = [w[0] - e[0], w[1] - e[1], w[2] - e[2]]; return cone(s + 'ForeArm', add(e, v, 0.90), 0.0365, add(e, v, 0.945), 0.0345); }) });
      // the trousers
      var leg = [egg('Hips', [0, 0.955, 0.002], [0.146 * W, 0.092, 0.107 * W])];
      both.forEach(function (x) {
        var s = S(x), h = P(s + 'UpLeg'), kn = P(s + 'Leg');
        leg.push(egg('Hips', [x * 0.070, 0.915, -0.042], [0.084 * W, 0.088, 0.078 * W]), cone(s + 'UpLeg', [h[0], 0.890, 0.002], 0.087 * W, [x * 0.098, 0.68, 0.008], 0.074 * W), cone(s + 'UpLeg', [x * 0.098, 0.68, 0.008], 0.074 * W, kn, 0.058), cone(s + 'Leg', kn, 0.058, [x * 0.102, 0.36, -0.012], 0.056), cone(s + 'Leg', [x * 0.102, 0.36, -0.012], 0.056, [x * 0.105, 0.115, -0.018], 0.050));
      });
      parts.push({ color: C.trousers, h: 0.0105, k: 0.028, sig: 0.014, shapes: leg, rough: 0.95, split: true });
      // shoes: the upper, and the sole under it
      both.forEach(function (x) {
        var s = S(x), f = s + 'Foot', t = s + 'ToeBase', up = [cone(f, [x * 0.105, 0.118, -0.024], 0.041, [x * 0.107, 0.070, 0.022], 0.040), cone(f, [x * 0.105, 0.040, -0.058], 0.036, [x * 0.110, 0.040, 0.070], 0.043), cone(t, [x * 0.111, 0.036, 0.092], 0.044, [x * 0.112, 0.030, 0.142], 0.033)];
        parts.push({ color: C.shoes, h: 0.0075, k: 0.020, sig: 0.010, shapes: up, rough: 0.7, cut: function (d, px, y) { return Math.max(d, 0.016 - y); } });
        parts.push({ color: C.sole, h: 0.0065, k: 0.020, sig: 0.010, shapes: up, rough: 0.8, cut: function (d, px, y) { return Math.max(d - 0.0045, y - 0.021, 0.0005 - y); }, grow: 0.006 });
      });
      // hands
      both.forEach(function (x) {
        var s = S(x), q = H[s], sh = [], hb = s + 'Hand';
        function pt(a, c, n) { return add(add(add(q.wr, q.d, a), q.c, c), q.n, n); }
        sh.push(cone(s + 'ForeArm', pt(-0.045, 0, 0), 0.0245, pt(-0.004, 0, 0), 0.0235));
        [0.024, 0.008, -0.008, -0.023].forEach(function (c, i) { sh.push(cone(hb, pt(0.012, c * 0.75, 0), 0.0165, pt([0.086, 0.090, 0.086, 0.078][i], c * 1.08, 0), [0.0125, 0.0128, 0.0122, 0.0110][i])); });
        sh.push(cone(hb, pt(0.012, 0.016, -0.007), 0.0165, pt(0.050, 0.030, -0.010), 0.0135));
        ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(function (f) { var r = FR[f]; for (var j = 1; j <= 3; j++) { var a = P(s + 'Hand' + f + j), b = j < 3 ? P(s + 'Hand' + f + (j + 1)) : tips[s + f]; if (j === 3) b = add(b, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], -0.25); sh.push(cone(s + 'Hand' + f + j, a, r * (1.06 - 0.07 * j), b, r * (0.99 - 0.07 * j))); } });
        parts.push({ color: C.skin, h: 0.0043, k: 0.0065, sig: 0.0035, shapes: sh, rough: 0.6 });
      });
      // the head and the neck, kept simple as a drawn figure's is: a skull, a jaw, a nose, ears, two dark eyes that move, brows
      var hd = [egg('Head', [0, 1.672, -0.008], [0.0755, 0.096, 0.094]), egg('Head', [0, 1.622, 0.022], [0.0600, 0.072, 0.064]), egg('Head', [0, 1.576, 0.046], [0.032, 0.022, 0.028]), cone('Neck', [0, 1.450, -0.022], 0.054, [0, 1.575, -0.006], 0.049), cone('Head', [0, 1.652, 0.080], 0.0070, [0, 1.627, 0.0955], 0.0090)];
      both.forEach(function (x) { hd.push(egg('Head', [x * 0.077, 1.638, -0.008], [0.0105, 0.029, 0.018])); });
      parts.push({ color: C.skin, h: 0.0068, k: 0.022, sig: 0.014, shapes: hd, rough: 0.6 });
      both.forEach(function (x) { var e = P(S(x) + 'Eye'), b = S(x) + 'Eye'; parts.push({ color: C.eyes, h: 0.0026, k: 0.001, sig: 0.01, shapes: [egg(b, [e[0], e[1], e[2] + 0.0125], [0.0070, 0.0096, 0.0058])], rough: 0.15 }); });
      parts.push({ color: C.hair, h: 0.0021, k: 0.004, sig: 0.01, rough: 0.9, shapes: [].concat.apply([], both.map(function (x) { return limb('b' + x, [cone('Head', [x * 0.018, 1.6690, 0.0835], 0.0030, [x * 0.034, 1.6735, 0.0775], 0.0032), cone('Head', [x * 0.034, 1.6735, 0.0775], 0.0032, [x * 0.048, 1.6690, 0.0675], 0.0022)]); })) });
      // hair: a cap over the skull, open at the face and the ears
      parts.push({ color: C.hair, h: 0.0056, k: 0.02, sig: 0.02, rough: 0.9, shapes: [egg('Head', [0, 1.682, -0.013], [0.0850, 0.1005, 0.1025]), egg('Head', [0, 1.640, -0.055], [0.070, 0.075, 0.055])], cut: function (d, x, y, z) { var f = Math.sqrt(x * x * 1.05 + Math.pow((y - 1.618) * 0.92, 2) + Math.pow(z - 0.085, 2)) - 0.0935, g = Math.sqrt(Math.pow(Math.abs(x) - 0.088, 2) + Math.pow(y - 1.632, 2) + Math.pow(z - 0.004, 2)) - 0.037; return -smin(smin(-d, f, 0.006), g, 0.006); } });

      }
      // another body altogether (js/bat.js): its bones, its shapes, and sheets of skin that are laid by hand
      if (o.body) o.body({ bone: bone, P: P, at: at, cone: cone, egg: egg, parts: parts, sheets: sheets }); else { people(); clothes(); }

      // ------------------------------------------------------------ the surface
      function field(p) {
        var sh = p.shapes, k = p.k, cut = p.cut, n = sh.length;
        // legs do not melt into one another: each side by itself, then both
        if (p.split) return function (x, y, z) { var d = 1, e = 1, c = 1, i; for (i = 0; i < n; i++) { var v = sh[i].f(x, y, z), b = bones[sh[i].b].id; if (/^Left/.test(b)) d = smin(d, v, 0.008); else if (/^Right/.test(b)) e = smin(e, v, 0.008); else c = smin(c, v, k); } return smin(smin(c, d, k), e, y > 0.8 ? k * Math.min(1, (y - 0.8) / 0.06) + 1e-4 : 1e-4); };
        // the pieces of one limb (the same c) join end to end, without the swelling a smooth sum gives; then all together
        var runs = [], last = null; sh.forEach(function (s) { if (last && s.c && s.c === last.c) last.s.push(s); else runs.push(last = { c: s.c, s: [s] }); });
        return function (x, y, z) { var d = 1, i, j, e; for (i = 0; i < runs.length; i++) { var r = runs[i].s; e = r[0].f(x, y, z); for (j = 1; j < r.length; j++) e = smin(e, r[j].f(x, y, z), 0.008); d = smin(d, e, k); } return cut ? cut(d, x, y, z) : d; };
      }
      function nets(p) {
        var h = p.h * fine, f = field(p), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], i, j, q, g = (p.grow || 0) + 2.5 * h; p.shapes.forEach(function (s) { for (i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], s.lo[i] - g); hi[i] = Math.max(hi[i], s.hi[i] + g); } });
        var N = [0, 1, 2].map(function (i) { return Math.ceil((hi[i] - lo[i]) / h) + 1; }), nx = N[0], ny = N[1], nz = N[2], V = new Float32Array(nx * ny * nz).fill(1), B = 4, id = new Int32Array(nx * ny * nz).fill(-1), pos = [], quad = [];
        // only where the surface can be: blocks of the grid whose middle is nearer to it than their own size
        for (var bz = 0; bz < nz; bz += B) for (var by = 0; by < ny; by += B) for (var bx = 0; bx < nx; bx += B) {
          var d = f(lo[0] + (bx + B / 2) * h, lo[1] + (by + B / 2) * h, lo[2] + (bz + B / 2) * h); if (Math.abs(d) > 1.35 * B * h) { if (d < 0) for (q = bz; q < Math.min(bz + B, nz); q++) for (j = by; j < Math.min(by + B, ny); j++) for (i = bx; i < Math.min(bx + B, nx); i++) V[i + nx * (j + ny * q)] = -1; continue; }
          for (q = bz; q < Math.min(bz + B, nz); q++) for (j = by; j < Math.min(by + B, ny); j++) for (i = bx; i < Math.min(bx + B, nx); i++) V[i + nx * (j + ny * q)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + q * h);
        }
        var sx = 1, sy = nx, sz = nx * ny, E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
        for (q = 0; q < nz - 1; q++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
          var c = i + sy * j + sz * q, v = [V[c], V[c + sx], V[c + sy], V[c + sx + sy], V[c + sz], V[c + sx + sz], V[c + sy + sz], V[c + sx + sy + sz]], neg = 0, e; for (e = 0; e < 8; e++) if (v[e] < 0) neg++; if (!neg || neg === 8) continue;
          var x = 0, y = 0, z = 0, n = 0; for (e = 0; e < 12; e++) { var a = E[e][0], b = E[e][1]; if ((v[a] < 0) === (v[b] < 0)) continue; var t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
          id[c] = pos.length / 3; pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (q + z / n) * h);
        }
        for (q = 1; q < nz - 1; q++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
          c = i + sy * j + sz * q; var o0 = V[c] < 0;
          if (o0 !== V[c + sx] < 0) face(o0, id[c - sy - sz], id[c - sz], id[c], id[c - sy]);
          if (o0 !== V[c + sy] < 0) face(o0, id[c - sx - sz], id[c - sx], id[c], id[c - sz]);
          if (o0 !== V[c + sz] < 0) face(o0, id[c - sx - sy], id[c - sy], id[c], id[c - sx]);
        }
        function face(inside, a, b, c, d) { if (inside) quad.push(a, b, c, a, c, d); else quad.push(a, c, b, a, d, c); }
        // onto the surface itself, with its own normals
        var nor = new Float32Array(pos.length), e2 = 0.0012;
        for (i = 0; i < pos.length; i += 3) for (j = 0; j < 2; j++) {
          var X = pos[i], Y = pos[i + 1], Z = pos[i + 2], gx = f(X + e2, Y, Z) - f(X - e2, Y, Z), gy = f(X, Y + e2, Z) - f(X, Y - e2, Z), gz = f(X, Y, Z + e2) - f(X, Y, Z - e2), l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l;
          if (!j) { var dd = Math.max(-0.6 * h, Math.min(0.6 * h, f(X, Y, Z))); pos[i] -= gx * dd; pos[i + 1] -= gy * dd; pos[i + 2] -= gz * dd; } else { nor[i] = gx; nor[i + 1] = gy; nor[i + 2] = gz; }
        }
        return { pos: new Float32Array(pos), nor: nor, idx: quad };
      }
      // what carries each corner
      function weigh(p, g) {
        var n = g.pos.length / 3, ids = [], w, i, k, r; p.shapes.forEach(function (s) { if (ids.indexOf(s.b) < 0) ids.push(s.b); }); var K = ids.length; w = new Float32Array(n * K);
        for (i = 0; i < n; i++) { var x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2], best = 1e9, d = new Array(K).fill(1e9); p.shapes.forEach(function (s) { k = ids.indexOf(s.b); d[k] = Math.min(d[k], s.f(x, y, z)); best = Math.min(best, d[k]); }); var sum = 0; for (k = 0; k < K; k++) { w[i * K + k] = Math.exp(-(d[k] - best) / p.sig); if (w[i * K + k] < 0.01) w[i * K + k] = 0; sum += w[i * K + k]; } for (k = 0; k < K; k++) w[i * K + k] /= sum; }
        if (K > 1) for (r = 0; r < 6; r++) { var s = Float32Array.from(w), c = new Float32Array(n).fill(1); for (i = 0; i < g.idx.length; i += 3) for (var e = 0; e < 3; e++) { var a = g.idx[i + e], b = g.idx[i + (e + 1) % 3]; for (k = 0; k < K; k++) { s[a * K + k] += w[b * K + k]; s[b * K + k] += w[a * K + k]; } c[a]++; c[b]++; } for (i = 0; i < n; i++) for (k = 0; k < K; k++) w[i * K + k] = s[i * K + k] / c[i]; }
        var J = new Uint8Array(4 * n), U = new Uint8Array(4 * n);
        for (i = 0; i < n; i++) { var o4 = ids.map(function (b, k) { return [w[i * K + k], b]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 4), t = o4.reduce(function (a, b) { return a + b[0]; }, 0), left = 255; o4.forEach(function (q, k) { var v = Math.round(255 * q[0] / t); v = Math.min(v, left); left -= v; J[4 * i + k] = v ? q[1] : 0; U[4 * i + k] = v; }); U[4 * i] += left; if (!J[4 * i]) J[4 * i] = o4[0][1]; }
        return { j: J, w: U };
      }

      // ------------------------------------------------------------ the file
      var json = { asset: { version: '2.0', generator: 'CLIo Motion figure', copyright: '2026 Daniel Sandner, Apache License 2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes: [], meshes: [{ name: 'Figure', primitives: [] }], skins: [{ joints: [] }], accessors: [], bufferViews: [], materials: [], buffers: [] }, bin = [], size = 0;
      function put(arr, type, ct, norm, box, target) { while (size % 4) { bin.push(new Uint8Array(1)); size++; } var u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), n = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type], a = { bufferView: json.bufferViews.length, componentType: ct, count: arr.length / n, type: type }; json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: u.length }); if (target) json.bufferViews[json.bufferViews.length - 1].target = target; bin.push(u); size += u.length; if (norm) a.normalized = true; if (box) { a.min = [1e9, 1e9, 1e9]; a.max = [-1e9, -1e9, -1e9]; for (var i = 0; i < arr.length; i++) { a.min[i % 3] = Math.min(a.min[i % 3], arr[i]); a.max[i % 3] = Math.max(a.max[i % 3], arr[i]); } } json.accessors.push(a); return json.accessors.length - 1; }
      json.nodes.push({ name: 'Figure', mesh: 0, skin: 0 }, { name: 'Armature', children: [2] });
      bones.forEach(function (b, i) { var m2 = /^(Left|Right)?(.*)$/.exec(b.id), q = b.parent >= 0 ? bones[b.parent].p : [0, 0, 0]; json.nodes.push({ name: name(m2[1] || '', m2[2]), translation: [b.p[0] - q[0], b.p[1] - q[1], b.p[2] - q[2]].map(function (v) { return Math.round(v * 1e6) / 1e6; }) }); if (b.parent >= 0) { var pn = json.nodes[2 + b.parent]; (pn.children = pn.children || []).push(2 + i); } json.skins[0].joints.push(2 + i); });
      var ibm = new Float32Array(16 * bones.length); bones.forEach(function (b, i) { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.p[0], -b.p[1], -b.p[2], 1], 16 * i); }); json.skins[0].inverseBindMatrices = put(ibm, 'MAT4', 5126); json.skins[0].skeleton = 2;
      var byColor = {}, corners = 0;
      parts.forEach(function (p) { var g = nets(p), w = weigh(p, g), n = g.pos.length / 3; corners += n; if (byColor[p.color + p.rough] == null) { byColor[p.color + p.rough] = json.materials.length; json.materials.push({ pbrMetallicRoughness: { baseColorFactor: lin(p.color), metallicFactor: 0, roughnessFactor: p.rough } }); }
        json.meshes[0].primitives.push({ attributes: { POSITION: put(g.pos, 'VEC3', 5126, false, true, 34962), NORMAL: put(g.nor, 'VEC3', 5126, false, false, 34962), JOINTS_0: put(w.j, 'VEC4', 5121, false, false, 34962), WEIGHTS_0: put(w.w, 'VEC4', 5121, true, false, 34962) }, indices: put(n < 65536 ? new Uint16Array(g.idx) : new Uint32Array(g.idx), 'SCALAR', n < 65536 ? 5123 : 5125, false, false, 34963), material: byColor[p.color + p.rough] }); });
      sheets.forEach(function (g) {
        json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: g.rough }, doubleSided: true });
        json.meshes[0].primitives.push({ attributes: { POSITION: put(g.pos, 'VEC3', 5126, false, true, 34962), NORMAL: put(g.nor, 'VEC3', 5126, false, false, 34962), COLOR_0: put(g.col, 'VEC3', 5126, false, false, 34962), JOINTS_0: put(g.j, 'VEC4', 5121, false, false, 34962), WEIGHTS_0: put(g.w, 'VEC4', 5126, false, false, 34962) }, indices: put(g.idx, 'SCALAR', 5123, false, false, 34963), material: json.materials.length - 1 });
      });
      if (o.extras) json.asset.extras = o.extras; if (o.title) json.nodes[0].name = json.meshes[0].name = o.title;
      var out = new Uint8Array(size), q = 0; bin.forEach(function (u) { out.set(u, q); q += u.length; }); json.buffers.push({ byteLength: size });
      return G.write(json, out);
    };
  };
});
