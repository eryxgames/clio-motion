// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A picture as a .jpg, with no help from outside: what a .glb with pictures in it needs, in Node and in a browser alike.
     ClioJpeg(pixels, width, height, quality, channels)      pixels: 3 or 4 numbers 0..255 for each, row after row; -> Uint8Array
   Baseline JPEG (ITU-T T.81) with the standard's own tables; colour is kept as fine as brightness (4:4:4), since these
   pictures have hard edges between colours. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioJpeg = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
  var QY = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  var QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];
  var DCY = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], DCC = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
  function hex(s) { var o = [], i; for (i = 0; i < s.length; i += 2) o.push(parseInt(s.slice(i, i + 2), 16)); return o; }
  var ACY = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], hex('0102030004110512213141061351610722711432' + '8191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa')];
  var ACC = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], hex('0001020311040521310612415107617113223281' + '08144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa')];
  function codes(t) { var c = 0, k = 0, o = new Array(256), l, i; for (l = 1; l <= 16; l++) { for (i = 0; i < t[0][l - 1]; i++) o[t[1][k++]] = [c++, l]; c <<= 1; } return o; }
  var COS = []; for (var u = 0; u < 8; u++) for (var x = 0; x < 8; x++) COS.push(0.5 * (u ? 1 : Math.SQRT1_2) * Math.cos((2 * x + 1) * u * Math.PI / 16));

  return function (px, w, h, quality, ch) {
    quality = Math.max(1, Math.min(100, quality || 88)); ch = ch || 4; var s = quality < 50 ? 5000 / quality : 200 - 2 * quality, tab = function (q) { return q.map(function (v) { return Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100))); }); }, ty = tab(QY), tc = tab(QC), out = new Uint8Array(w * h * 1.2 + 4096 | 0), n = 0, bits = 0, have = 0;
    function byte(b) { if (n === out.length) { var o = new Uint8Array(2 * n); o.set(out); out = o; } out[n++] = b; } function word(v) { byte(v >> 8 & 255); byte(v & 255); }
    function put(v, l) { bits = bits << l | v; have += l; while (have >= 8) { have -= 8; var b = bits >> have & 255; byte(b); if (b === 255) byte(0); } bits &= (1 << have) - 1; }
    word(0xffd8); word(0xffe0); word(16); [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0].forEach(byte); word(0xffdb); word(132); [ty, tc].forEach(function (t, i) { byte(i); ZIG.forEach(function (z) { byte(t[z]); }); });
    word(0xffc0); word(17); byte(8); word(h); word(w); byte(3); [[1, 0], [2, 1], [3, 1]].forEach(function (c) { byte(c[0]); byte(0x11); byte(c[1]); });
    [[0, DCY], [16, ACY], [1, DCC], [17, ACC]].forEach(function (q) { word(0xffc4); word(19 + q[1][1].length); byte(q[0]); q[1][0].forEach(byte); q[1][1].forEach(byte); }); word(0xffda); word(12); byte(3); [[1, 0], [2, 17], [3, 17]].forEach(function (c) { byte(c[0]); byte(c[1]); }); byte(0); byte(63); byte(0);
    var B = [new Float64Array(64), new Float64Array(64), new Float64Array(64)], T = new Float64Array(64), Q = new Int32Array(64), last = [0, 0, 0], H = [[codes(DCY), codes(ACY)], [codes(DCC), codes(ACC)]], bx, by, c, i, j, k;
    function size(v) { v = v < 0 ? -v : v; var l = 0; while (v) { l++; v >>= 1; } return l; }
    function block(b, q, dc, ac, c) {
      var u, v, x, a, t; for (v = 0; v < 8; v++) for (u = 0; u < 8; u++) { a = 0; for (x = 0; x < 8; x++) a += b[8 * v + x] * COS[8 * u + x]; T[8 * v + u] = a; }
      for (u = 0; u < 8; u++) for (v = 0; v < 8; v++) { a = 0; for (x = 0; x < 8; x++) a += T[8 * x + u] * COS[8 * v + x]; Q[8 * v + u] = Math.round(a / q[8 * v + u]); }
      var d = Q[0] - last[c]; last[c] = Q[0]; t = size(d); put(dc[t][0], dc[t][1]); if (t) put(d < 0 ? d + (1 << t) - 1 : d, t); var run = 0, end = 63; while (end > 0 && !Q[ZIG[end]]) end--;
      for (i = 1; i <= end; i++) { a = Q[ZIG[i]]; if (!a) { run++; continue; } while (run > 15) { put(ac[240][0], ac[240][1]); run -= 16; } t = size(a); var e = ac[run << 4 | t]; put(e[0], e[1]); put(a < 0 ? a + (1 << t) - 1 : a, t); run = 0; } if (end < 63) put(ac[0][0], ac[0][1]);
    }
    for (by = 0; by < h; by += 8) for (bx = 0; bx < w; bx += 8) {
      for (j = 0; j < 8; j++) for (k = 0; k < 8; k++) { var p = ch * (Math.min(by + j, h - 1) * w + Math.min(bx + k, w - 1)), r = px[p], g = px[p + 1], b = px[p + 2], e = 8 * j + k; B[0][e] = 0.299 * r + 0.587 * g + 0.114 * b - 128; B[1][e] = -0.168736 * r - 0.331264 * g + 0.5 * b; B[2][e] = 0.5 * r - 0.418688 * g - 0.081312 * b; }
      for (c = 0; c < 3; c++) block(B[c], c ? tc : ty, H[c ? 1 : 0][0], H[c ? 1 : 0][1], c);
    }
    if (have) put((1 << 8 - have) - 1, 8 - have); word(0xffd9); return out.slice(0, n);
  };
});
