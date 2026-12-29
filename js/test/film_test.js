// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The Model Stage's films: a loop of living people comes round without a jump, and the .mp4 is put together soundly. */
'use strict';
var M = require('../core.js'), R = require('../rig.js'), G = require('../glb.js'), Models = require('../model.js')(M, G), Take = require('../../bench/take.js'), Mp4 = require('../../bench/mp4.js'), Figure = require('../figure.js')(G);
var wrong = 0; function check(ok, what) { if (!ok) wrong++; console.log((ok ? 'ok   ' : 'WRONG ') + what); }
var ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, env = { terrain: function () { return 0; } }, model = Models.open(Figure({ fine: 2 }), {}), FPS = 30;

function film(speed, seeds, secs, slow) {
  var ch = model.character, who = seeds.map(function (q, k) { var S = M.createState(ch, env); M.setSeed(S, q); M.place(S, ch, env, 0, 0.95 * k, 0); return { S: S, p: null }; }), out = [], i, e;
  for (i = 0; i < 4 * 120 + secs * FPS * (slow ? 1 : 4); i++) {
    who.forEach(function (w) { w.p = M.step(w.S, ch, { speed: speed, steer: 0, kit: 'hands' }, ST, env, 1 / 120); w.S.events.length = 0; w.S.lifeNow = 1; });
    if (i >= 480 && (slow || i % 4 === 3)) out.push(who.map(function (w) { var d = []; R.buildPrims(w.p, ch, { flash: false }).forEach(function (q) { if (q.fx) return; var b = q.b || q.a; d.push(q.a[0], q.a[1], q.a[2], q.r, b[0], b[1], b[2], 0, 0, 0, 0); }); var G0 = 1.3; return { scale: G0, x: G0 * w.S.px, y: 0, z: G0 * w.S.pz, body: new Float32Array(d).map(function (x, i) { return i % 11 < 7 ? G0 * x : x; }), held: new Float32Array(0), hand: w.p.arms[0].hand.map(function (x) { return G0 * x; }), m: model.pose(w.p, w.S) }; }));      // (a model 1.3 times the body's size)
  }
  return out;
}
// how fast the bones speed up: the largest second difference of a bone's place, frame by frame
function jolts(frames, n) { return function (i) { var a = frames(i - 1), b = frames(i), c = frames(i + 1), m = 0; a.forEach(function (p, k) { p.m.t.forEach(function (t, j) { if (!t) return; var u = b[k].m.t[j], v = c[k].m.t[j]; m = Math.max(m, Math.hypot(t[0] - 2 * u[0] + v[0], t[1] - 2 * u[1] + v[1], t[2] - 2 * u[2] + v[2])); }); }); return m; }; }
[['one person walks', 1.4, [7], 11, false, 240, 30, 36], ['three people walk', 1.3, [7, 38, 69], 11, false, 240, 30, 36], ['one runs', 3.8, [7], 9, false, 180, 30, 36], ['one stands', 0, [7], 11, false, 240, 24, 36], ['a run at quarter speed', 3.8, [7], 14, true, 240, 48, 36]].forEach(function (q) {
  var fr = film(q[1], q[2], q[3], q[4]), L = Take.loop(fr, { want: q[5], free: q[7], seam: q[6], slack: q[4] ? 54 : 0 }), at = function (i) { return Take.at(fr, L, i); }, j = jolts(at), raw = jolts(function (i) { return fr[i]; }), most = 0, seam = 0, i;
  for (i = 1; i < fr.length - 1; i += 1) most = Math.max(most, raw(i)); for (i = -2; i <= L.seam; i++) seam = Math.max(seam, j(i));
  var a = at(0), b = at(L.N), gap = 0; a.forEach(function (p, k) { p.m.t.forEach(function (t, e) { if (t) gap = Math.max(gap, Math.hypot(b[k].m.t[e][0] - t[0] - L.D / 1.3, b[k].m.t[e][1] - t[1], b[k].m.t[e][2] - t[2])); }); });
  var hip = model.bones.hips, away = [1e9, -1e9]; for (i = 0; i < L.N; i++) at(i).forEach(function (p) { var x = p.m.t[hip][0] - p.x / 1.3; away = [Math.min(away[0], x), Math.max(away[1], x)]; });
  check(gap < 1e-6 && seam < 1.25 * most && away[1] - away[0] < 0.06, q[0] + ': ' + (L.N / FPS).toFixed(2) + ' s, ' + L.D.toFixed(2) + ' m on, comes round to ' + gap.toExponential(1) + ' m; sharpest change at the seam ' + (1000 * seam).toFixed(1) + ' mm a frame, in the take ' + (1000 * most).toFixed(1));
});

// the file: boxes nest and add up, and every frame is where the index says
(function () {
  function frame(n, v) { var d = new Uint8Array(n); d.fill(v); return d; }
  [false, true].forEach(function (late) {
    var n = 70, fr = [], i; for (i = 0; i < n; i++) fr.push({ data: frame(100 + 7 * i, i + 1), key: i % 30 === 0, at: late && i % 3 && i < 69 ? (i % 3 === 1 ? i + 1 : i - 1) : i });
    var f = Mp4({ width: 1080, height: 1350, fps: 30, avcC: new Uint8Array([1, 100, 0, 40, 255, 225, 0, 0, 1, 0, 0]), frames: fr }), dv = new DataView(f.buffer), found = {}, ok = true;
    (function walk(p, end) { while (p < end) { var l = dv.getUint32(p), nm = String.fromCharCode(f[p + 4], f[p + 5], f[p + 6], f[p + 7]); if (l < 8 || p + l > end) { ok = false; return; } found[nm] = p; if (/moov|trak|mdia|minf|stbl|dinf|edts/.test(nm)) walk(p + 8, p + l); p += l; } if (p !== end) ok = false; })(0, f.length);
    var co = found.stco, sz = found.stsz, c = dv.getUint32(co + 12), k = 0, good = true; for (i = 0; i < c; i++) { var p = dv.getUint32(co + 16 + 4 * i), e; for (e = 0; e < 30 && k < n; e++, k++) { var l = dv.getUint32(sz + 20 + 4 * k); if (l !== fr[k].data.length || f[p] !== k + 1 || f[p + l - 1] !== k + 1) good = false; p += l; } }
    check(ok && good && k === n && found.moov < found.mdat && !!found.ctts === late, 'an .mp4 of ' + n + ' frames' + (late ? ', some stored out of order' : ''));
  });
})();
// a recording (bench/record.js): pictures that stay for more than one frame's time, and the file in pieces
(function () {
  var hold = [1, 1, 3, 1, 7, 2, 2, 1], fr = hold.map(function (h, i) { return { data: new Uint8Array(50 + i).fill(i + 1), key: i === 0, at: i, hold: h }; }), all = hold.reduce(function (s, h) { return s + h; }, 0), o = { width: 640, height: 360, fps: 30, avcC: new Uint8Array([1, 100, 0, 40, 255, 225, 0, 0, 1, 0, 0]), frames: fr };
  var whole = Mp4(o), parts = Mp4(Object.assign({ parts: true }, o)), n = 0, same = Array.isArray(parts), at = 0; parts.forEach(function (p) { for (var i = 0; i < p.length; i++) if (whole[at + i] !== p[i]) same = false; at += p.length; }); same = same && at === whole.length;
  var t = Buffer.from(whole), p = t.indexOf('stts'), k = t.readUInt32BE(p + 8), sum = 0, count = 0; for (var i = 0; i < k; i++) { var c = t.readUInt32BE(p + 12 + 8 * i), d = t.readUInt32BE(p + 16 + 8 * i); count += c; sum += c * d; } var m = t.indexOf('mvhd'), len = t.readUInt32BE(m + 20);
  check(same && count === hold.length && sum === 1000 * all && len === 1000 * all, 'a recording: ' + hold.length + ' pictures that last ' + all + ' frames, whole and in pieces the same');
})();
console.log('films: ' + (wrong ? wrong + ' wrong' : 'all passed')); if (wrong) process.exit(1);
