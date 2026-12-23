// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Reading and writing .glb files: as much of glTF 2.0 as a skinned character needs, with no other library.

   read(bytes)            { json, bin, array(accessor), image(i), nodes: [{ name, parent, children, t, r, s, m }], ... }
   worldOf(g, pose)       each node's matrix in the file's world (16 numbers, column after column); pose[i] = { t, r, s }
                          replaces a node's own values
   sample(g, clip, time)  a pose for worldOf from one of the file's animations
   write(json, bin)       a .glb again

   Matrices are plain arrays of 16, column after column, as glTF has them. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioGlb = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  var WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  var NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

  function mat(t, r, s) {
    var x = r[0], y = r[1], z = r[2], w = r[3];
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
      2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
  }
  function mul(a, b) {
    var o = new Array(16), i, j;
    for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) o[4 * j + i] = a[i] * b[4 * j] + a[4 + i] * b[4 * j + 1] + a[8 + i] * b[4 * j + 2] + a[12 + i] * b[4 * j + 3];
    return o;
  }
  function inv(m) {                                              // of a matrix whose last row is 0 0 0 1
    var a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    var A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C, k = 1 / det;
    var o = [A * k, B * k, C * k, 0, (c * h - b * i) * k, (a * i - c * g) * k, (b * g - a * h) * k, 0, (b * f - c * e) * k, (c * d - a * f) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
    for (var r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
    return o;
  }
  function apply(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; }
  // the turn of a matrix, whatever its scale, as a quaternion x y z w
  function quat(m) {
    var c = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]], k;
    for (k = 0; k < 3; k++) { var l = Math.sqrt(c[k][0] * c[k][0] + c[k][1] * c[k][1] + c[k][2] * c[k][2]) || 1; c[k] = [c[k][0] / l, c[k][1] / l, c[k][2] / l]; }
    var a = c[0][0], e = c[1][1], i = c[2][2], tr = a + e + i, s;
    if (tr > 0) { s = 2 * Math.sqrt(tr + 1); return [(c[1][2] - c[2][1]) / s, (c[2][0] - c[0][2]) / s, (c[0][1] - c[1][0]) / s, s / 4]; }
    if (a > e && a > i) { s = 2 * Math.sqrt(1 + a - e - i); return [s / 4, (c[1][0] + c[0][1]) / s, (c[2][0] + c[0][2]) / s, (c[1][2] - c[2][1]) / s]; }
    if (e > i) { s = 2 * Math.sqrt(1 + e - a - i); return [(c[1][0] + c[0][1]) / s, s / 4, (c[2][1] + c[1][2]) / s, (c[2][0] - c[0][2]) / s]; }
    s = 2 * Math.sqrt(1 + i - a - e); return [(c[2][0] + c[0][2]) / s, (c[2][1] + c[1][2]) / s, s / 4, (c[0][1] - c[1][0]) / s];
  }
  function split(m) {                                            // a matrix as t, r, s
    var s = [0, 1, 2].map(function (k) { return Math.sqrt(m[4 * k] * m[4 * k] + m[4 * k + 1] * m[4 * k + 1] + m[4 * k + 2] * m[4 * k + 2]); });
    return { t: [m[12], m[13], m[14]], r: quat(m), s: s };
  }

  function read(data) {
    var u8 = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 20 || dv.getUint32(0, true) !== 0x46546C67) throw new Error('This is not a .glb file.');
    var at = 12, json = null, bin = new Uint8Array(0);
    while (at + 8 <= u8.length) {
      var n = dv.getUint32(at, true), kind = dv.getUint32(at + 4, true), part = u8.subarray(at + 8, at + 8 + n);
      if (kind === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(part)); else if (kind === 0x004E4942) bin = part;
      at += 8 + n;
    }
    if (!json) throw new Error('The .glb file has no scene in it.');
    var need = (json.extensionsRequired || []).filter(function (e) { return /draco|meshopt|quantization/i.test(e) && !/quantization/i.test(e); });
    if (need.length) throw new Error('The file is compressed (' + need.join(', ') + '). Export it again without compression.');
    var g = { json: json, bin: bin };
    g.array = function (i) {
      var a = json.accessors[i], w = WIDE[a.type], T = COMP[a.componentType], size = T.BYTES_PER_ELEMENT, out = new T(a.count * w), k, j;
      function fill(view, off, count, C, wide, put) {
        var bv = json.bufferViews[view], step = bv.byteStride || wide * C.BYTES_PER_ELEMENT, base = (bv.byteOffset || 0) + (off || 0), d = new DataView(bin.buffer, bin.byteOffset);
        var get = C === Float32Array ? 'getFloat32' : C === Uint32Array ? 'getUint32' : C === Uint16Array ? 'getUint16' : C === Int16Array ? 'getInt16' : C === Int8Array ? 'getInt8' : 'getUint8';
        for (var e = 0; e < count; e++) for (var q = 0; q < wide; q++) put(e, q, d[get](base + e * step + q * C.BYTES_PER_ELEMENT, true));
      }
      if (a.bufferView != null) {
        var bv0 = json.bufferViews[a.bufferView], o0 = (bv0.byteOffset || 0) + (a.byteOffset || 0);
        if (!bv0.byteStride || bv0.byteStride === w * size) out.set(new T(bin.slice(o0, o0 + a.count * w * size).buffer));
        else fill(a.bufferView, a.byteOffset, a.count, T, w, function (e, q, v) { out[e * w + q] = v; });
      }
      if (a.sparse) {
        var idx = []; fill(a.sparse.indices.bufferView, a.sparse.indices.byteOffset, a.sparse.count, COMP[a.sparse.indices.componentType], 1, function (e, q, v) { idx[e] = v; });
        fill(a.sparse.values.bufferView, a.sparse.values.byteOffset, a.sparse.count, T, w, function (e, q, v) { out[idx[e] * w + q] = v; });
      }
      if (a.normalized && NORM[a.componentType]) { var f = new Float32Array(out.length); for (k = 0, j = NORM[a.componentType]; k < out.length; k++) f[k] = Math.max(out[k] / j, -1); return f; }
      return out;
    };
    g.image = function (i) {
      var im = json.images[i]; if (im.bufferView == null) return null;
      var bv = json.bufferViews[im.bufferView]; return { mime: im.mimeType || 'image/png', bytes: bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength) };
    };
    g.nodes = (json.nodes || []).map(function (n, i) {
      var o = { name: n.name || 'node ' + i, parent: -1, children: n.children || [], mesh: n.mesh, skin: n.skin, t: (n.translation || [0, 0, 0]).slice(), r: (n.rotation || [0, 0, 0, 1]).slice(), s: (n.scale || [1, 1, 1]).slice() };
      if (n.matrix) { var q = split(n.matrix); o.t = q.t; o.r = q.r; o.s = q.s; }
      return o;
    });
    g.nodes.forEach(function (n, i) { n.children.forEach(function (c) { g.nodes[c].parent = i; }); });
    g.order = []; (function walk(list) { list.forEach(function (i) { g.order.push(i); walk(g.nodes[i].children); }); })(g.nodes.map(function (n, i) { return i; }).filter(function (i) { return g.nodes[i].parent < 0; }));
    return g;
  }
  function worldOf(g, pose) {
    var w = new Array(g.nodes.length);
    g.order.forEach(function (i) {
      var n = g.nodes[i], p = pose && pose[i], l = mat(p && p.t || n.t, p && p.r || n.r, p && p.s || n.s);
      w[i] = n.parent < 0 ? l : mul(w[n.parent], l);
    });
    return w;
  }
  function sample(g, clip, time) {
    var an = g.json.animations[clip], pose = {};
    an.cache = an.cache || an.samplers.map(function (s) { return { t: g.array(s.input), v: g.array(s.output), how: s.interpolation || 'LINEAR' }; });
    an.channels.forEach(function (c) {
      var s = an.cache[c.sampler], path = c.target.path, w = path === 'rotation' ? 4 : 3, n = s.t.length, k = 0, node = c.target.node;
      if (path === 'weights' || node == null) return;
      while (k < n - 2 && s.t[k + 1] <= time) k++;
      var k1 = Math.min(k + 1, n - 1), u = k1 > k ? Math.max(0, Math.min(1, (time - s.t[k]) / (s.t[k1] - s.t[k]))) : 0, st = s.how === 'CUBICSPLINE' ? 3 * w : w, o = s.how === 'CUBICSPLINE' ? w : 0, v = [], q, d = 0;
      if (s.how === 'STEP') u = 0;
      for (q = 0; q < w; q++) d += s.v[k * st + o + q] * s.v[k1 * st + o + q];
      for (q = 0; q < w; q++) v.push(s.v[k * st + o + q] * (1 - u) + s.v[k1 * st + o + q] * u * (w === 4 && d < 0 ? -1 : 1));
      if (w === 4) { var l = Math.hypot(v[0], v[1], v[2], v[3]) || 1; v = v.map(function (x) { return x / l; }); }
      (pose[node] = pose[node] || {})[path === 'rotation' ? 'r' : path === 'translation' ? 't' : 's'] = v;
    });
    return pose;
  }
  function clipLength(g, clip) { var an = g.json.animations[clip]; sample(g, clip, 0); return Math.max.apply(null, an.cache.map(function (s) { return s.t[s.t.length - 1]; })); }

  function write(json, bin) {
    var j = new TextEncoder().encode(JSON.stringify(json, function (k, v) { return k === 'cache' ? undefined : v; })), jp = (4 - j.length % 4) % 4, bp = (4 - bin.length % 4) % 4;
    var total = 12 + 8 + j.length + jp + 8 + bin.length + bp, out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, j.length + jp, true); dv.setUint32(16, 0x4E4F534A, true); out.set(j, 20); out.fill(32, 20 + j.length, 20 + j.length + jp);
    var b = 20 + j.length + jp; dv.setUint32(b, bin.length + bp, true); dv.setUint32(b + 4, 0x004E4942, true); out.set(bin, b + 8);
    return out;
  }
  return { read: read, write: write, worldOf: worldOf, sample: sample, clipLength: clipLength, mat: mat, mul: mul, inv: inv, apply: apply, quat: quat, split: split };
});
