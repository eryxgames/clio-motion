// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A bat as a skinned model, made from nothing: a furred body, ears, two small feet, and wings with an arm, a hand and three
   long fingers with the skin between them. It has the bones that CLIo Rig gives a creature (WingR_1, WingR_F1_1, ...), so
   the stage flies it like any other (js/creature.js), and other programs open it as a file.

   var bytes = ClioBat(ClioFigure(ClioGlb), ClioWinged(ClioMotion, ClioWings(ClioMotion)))({ span: 1.9 });      // a .glb
     span    from tip to tip, m (1.9: far larger than any bat there is, as monsters are)
     fine    the size of a face for a face of the drawing (1)
     colors  { fur, belly, face, eyes } as '#rrggbb'; the wings have the colours of js/winged.js                       */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioBat = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var COLORS = { fur: '#54382a', belly: '#6f4d39', face: '#3a2822', eyes: '#0d0b0b' };
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  return function (Figure, Winged) {
    return function (o) {
      o = o || {}; var span = o.span || 1.9, k = span / 1.9, size = 0.5 * span * 0.955, C = {}, c; for (c in COLORS) C[c] = o.colors && o.colors[c] || COLORS[c];
      var UP = 1.0 * k, form = Winged.form('bat');
      return Figure({ title: 'Bat', names: 'plain', fine: o.fine || 1, extras: { clio: { rig: 1, name: 'Bat', kind: 'creature', legs: [], big: 2.6 } }, body: function (T) {
        // the file's x is the left, its z the way it looks
        function p(x, y, z) { return [x * k, UP + y * k, z * k]; }
        T.bone('Hips', null, p(0, 0, -0.17)); T.bone('Spine1', 'Hips', p(0, 0.008, -0.05)); T.bone('Chest', 'Spine1', p(0, 0.014, 0.07)); T.bone('Head', 'Chest', p(0, 0.045, 0.19)); T.bone('Head_end', 'Head', p(0, 0.05, 0.33));
        [1, -1].forEach(function (x) {
          var s = x > 0 ? 'L' : 'R'; T.bone('Feeler' + s + '1_1', 'Head', p(x * 0.034, 0.090, 0.205)); T.bone('Feeler' + s + '1_2', 'Feeler' + s + '1_1', p(x * 0.052, 0.140, 0.200)); T.bone('Feeler' + s + '1_end', 'Feeler' + s + '1_2', p(x * 0.066, 0.195, 0.190));
          T.bone('Stub' + s + '1_1', 'Hips', p(x * 0.036, -0.012, -0.200)); T.bone('Stub' + s + '1_2', 'Stub' + s + '1_1', p(x * 0.056, -0.020, -0.275)); T.bone('Stub' + s + '1_end', 'Stub' + s + '1_2', p(x * 0.058, -0.030, -0.335));
        });
        // the body: a barrel of a chest that tapers to the hips, a short neck, a fox's face
        var fur = [T.egg('Hips', p(0, 0, -0.165), [0.060 * k, 0.050 * k, 0.085 * k]), T.egg('Spine1', p(0, 0.002, -0.055), [0.076 * k, 0.066 * k, 0.105 * k]), T.egg('Chest', p(0, 0.006, 0.055), [0.090 * k, 0.082 * k, 0.105 * k]), T.cone('Chest', p(0, 0.022, 0.120), 0.056 * k, p(0, 0.042, 0.180), 0.048 * k), T.egg('Head', p(0, 0.052, 0.215), [0.052 * k, 0.050 * k, 0.058 * k])];
        [1, -1].forEach(function (x) { var s = x > 0 ? 'L' : 'R'; fur.push(T.cone('Chest', p(x * 0.050, 0.022, 0.076), 0.044 * k, p(x * 0.112, 0.032, 0.082), 0.020 * k), T.cone('Stub' + s + '1_1', p(x * 0.036, -0.012, -0.200), 0.020 * k, p(x * 0.056, -0.020, -0.275), 0.0105 * k)); });
        T.parts.push({ color: C.fur, h: 0.0085 * k, k: 0.030 * k, sig: 0.022 * k, shapes: fur, rough: 1 }); T.parts.push({ color: C.belly, h: 0.0085 * k, k: 0.03 * k, sig: 0.02 * k, rough: 1, shapes: [T.egg('Chest', p(0, -0.014, 0.066), [0.070 * k, 0.064 * k, 0.090 * k]), T.egg('Spine1', p(0, -0.012, -0.045), [0.058 * k, 0.053 * k, 0.092 * k])] });
        var face = [T.cone('Head', p(0, 0.040, 0.245), 0.031 * k, p(0, 0.033, 0.300), 0.0165 * k), T.egg('Head', p(0, 0.038, 0.312), [0.0125 * k, 0.010 * k, 0.010 * k])]; [1, -1].forEach(function (x) { var s = x > 0 ? 'L' : 'R'; face.push(T.cone('Stub' + s + '1_2', p(x * 0.056, -0.020, -0.275), 0.0105 * k, p(x * 0.058, -0.030, -0.312), 0.012 * k), T.cone('Stub' + s + '1_2', p(x * 0.058, -0.030, -0.312), 0.009 * k, p(x * 0.050, -0.040, -0.345), 0.004 * k), T.cone('Stub' + s + '1_2', p(x * 0.058, -0.030, -0.312), 0.009 * k, p(x * 0.068, -0.040, -0.345), 0.004 * k)); });
        T.parts.push({ color: C.face, h: 0.0055 * k, k: 0.010 * k, sig: 0.008 * k, shapes: face, rough: 0.7 });
        // the ears: leaves, hollow in front
        [1, -1].forEach(function (x) { var s = x > 0 ? 'L' : 'R', a = 'Feeler' + s + '1_1', b = 'Feeler' + s + '1_2'; T.parts.push({ color: C.face, h: 0.0052 * k, k: 0.016 * k, sig: 0.012 * k, rough: 0.9, shapes: [T.egg(a, p(x * 0.040, 0.112, 0.202), [0.026 * k, 0.042 * k, 0.013 * k]), T.egg(b, p(x * 0.056, 0.158, 0.194), [0.018 * k, 0.040 * k, 0.010 * k])], cut: function (d, X, Y, Z) { var u = (X / k - x * 0.047) / 0.019, v = ((Y - UP) / k - 0.135) / 0.050, w = (Z / k - 0.212) / 0.014; return Math.max(d, -(Math.sqrt(u * u + v * v + w * w) - 1) * 0.014 * k); } }); });
        [1, -1].forEach(function (x) { T.parts.push({ color: C.eyes, h: 0.0024 * k, k: 0.001, sig: 0.01, rough: 0.1, shapes: [T.egg('Head', p(x * 0.0355, 0.058, 0.252), [0.0085 * k, 0.0088 * k, 0.0080 * k])] }); });
        // the wings: joints, skin and bones of js/winged.js as they lie spread, and which joints carry each corner
        [1, -1].forEach(function (side) {
          var s = side > 0 ? 'R' : 'L', W = 'Wing' + s, at = { o: [0.085 * k, UP + 0.034 * k, side * 0.075 * k], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, J = Winged.spread(form, side, at, size), m = Winged.lay(form, side, J, at, size, { belly: 0.25, fold: 0 }), n = form.count, j = new Uint8Array(4 * n), w = new Float32Array(4 * n), pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), i, e, q;
          function file(v) { return [-v[2], v[1], v[0]]; } T.bone(W + '_1', 'Chest', file(J.arm[0])); T.bone(W + '_2', W + '_1', file(J.arm[1])); T.bone(W + '_3', W + '_2', file(J.arm[2])); J.fingers.forEach(function (f, i) { var b = W + '_F' + (i + 1); T.bone(b + '_1', W + '_3', file(f[0])); T.bone(b + '_2', b + '_1', file(f[1])); T.bone(b + '_end', b + '_2', file(f[2])); });
          for (i = 0; i < n; i++) { pos[3 * i] = -m.p[3 * i + 2]; pos[3 * i + 1] = m.p[3 * i + 1]; pos[3 * i + 2] = m.p[3 * i]; nor[3 * i] = -m.n[3 * i + 2]; nor[3 * i + 1] = m.n[3 * i + 1]; nor[3 * i + 2] = m.n[3 * i]; }
          function finger(f, v, g, o) { var b = W + '_F' + (f + 1), a = smooth(0.02, 0.22, v), c = smooth(0.42, 0.66, v); o[W + '_3'] = (o[W + '_3'] || 0) + g * (1 - a); o[b + '_1'] = (o[b + '_1'] || 0) + g * a * (1 - c); o[b + '_2'] = (o[b + '_2'] || 0) + g * a * c; return o; }
          function arm(t, g, o) { var a = smooth(0.42, 0.58, t), b = smooth(0.90, 1.02, t); [['_1', (1 - a) * (1 - b)], ['_2', a * (1 - b)], ['_3', b]].forEach(function (q) { o[W + q[0]] = (o[W + q[0]] || 0) + g * q[1]; }); return o; }
          function carry(i, o) { var l = Object.keys(o).map(function (b) { return [o[b], T.at[b]]; }).filter(function (q) { return q[0] > 1e-4; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 4), t = l.reduce(function (a, q) { return a + q[0]; }, 0); l.forEach(function (q, e) { j[4 * i + e] = q[1]; w[4 * i + e] = q[0] / t; }); }
          form.panels.forEach(function (base, f) { for (e = 0; e <= 8; e++) for (i = 0; i <= 7; i++) { var a = i / 7, v = e / 8, o = {}; if (f < form.n - 1) { finger(f, v, 1 - a, o); finger(f + 1, v, a, o); } else { finger(f, v, 1 - smooth(0, 0.75, a), o); var g = smooth(0, 0.75, a), body = g * smooth(0.55, 1, a), rest = g - body; arm(clamp(1 - a, 0, 1), rest * (1 - v), o); finger(f, v, rest * v * 0.4, o); o.Spine1 = body * (1 - v) * 0.6; o[W + '_1'] = (o[W + '_1'] || 0) + body * (1 - v) * 0.4; o.Hips = body * v + rest * v * 0.6; } carry(base + 8 * e + i, o); } });
          for (e = 0; e <= 3; e++) for (i = 0; i <= 6; i++) carry(form.front + 7 * e + i, arm(i / 6, 1, {})); for (e = 0; e <= 7; e++) for (i = 0; i <= 6; i++) carry(form.arm + 7 * e + i, arm(e / 7, 1, {})); form.fing.forEach(function (base, f) { for (e = 0; e <= 6; e++) for (i = 0; i <= 6; i++) carry(base + 7 * e + i, finger(f, e / 6, 1, {})); }); if (form.claw != null) for (q = form.claw; q < n; q++) { var o3 = {}; o3[W + '_3'] = 1; carry(q, o3); }
          T.sheets.push({ pos: pos, nor: nor, col: form.color, j: j, w: w, idx: form.index, rough: 0.8 });
        });
      } });
    };
  };
});
