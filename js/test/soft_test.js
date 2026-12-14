// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Bodies with no legs: an eel in the water; a snake and a worm on land; a blob. */
var M = require('../core.js');
var STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 }, fails = 0;
function ok(c, msg) { console.log((c ? 'ok    ' : 'FAIL  ') + msg); if (!c) fails++; }
function sim(id, secs, inputs, each, hz, terr) {
  var ch = M.CHARACTERS[id], env = { terrain: terr || function () { return 0; } }, S = M.createState(ch, env), i, ev = {}; hz = hz || 120;
  for (i = 0; i < hz * secs; i++) {
    var p = M.step(S, ch, inputs(i / hz, i, hz), STYLE, env, 1 / hz);
    S.events.forEach(function (e) { ev[e.type] = (ev[e.type] || 0) + 1; }); S.events.length = 0;
    if (each) each(p, S, i / hz, i);
  }
  return { S: S, ch: ch, ev: ev };
}
function finite(o) { return JSON.stringify(o).indexOf('null') < 0; }

// ---- eel
(function () {
  var r = sim('eel', 6, function () { return { speed: 1.2 }; }, null, 120, function () { return -3; }), st = r.S.stats, n = r.ch.fish.n;
  var head = 0, tail = 0, S = r.S, ch = r.ch, env = { terrain: function () { return -3; } }, i, lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (i = 0; i < 240; i++) { var p = M.step(S, ch, { speed: 1.2 }, STYLE, env, 1 / 120), c = Math.cos(S.h), s = Math.sin(S.h); [1, n].forEach(function (k, j) { var z = -(p.spine[k][0] - p.root[0]) * s + (p.spine[k][2] - p.root[2]) * c; lo[j] = Math.min(lo[j], z); hi[j] = Math.max(hi[j], z); }); }
  head = hi[0] - lo[0]; tail = hi[1] - lo[1];
  ok(st.St > 0.15 && st.St < 0.45, 'eel: at ' + S.v.toFixed(2) + ' m/s it beats ' + st.beat.toFixed(2) + ' times a second, ' + (st.stride / ch.L).toFixed(2) + ' lengths a beat; Strouhal number ' + st.St.toFixed(2));
  ok(head > 0.12 * tail, 'eel: the whole body takes part in the wave (behind the head it sweeps ' + (100 * head / ch.L).toFixed(1) + ' % of its length, the tail ' + (100 * tail / ch.L).toFixed(1) + ' %)');
})();

// ---- snake
(function () {
  var prev = null, slip = 0, along = 0, n = 0, lmin = 1e9, lmax = 0, fin = true, under = 0, terr = function (x, z) { return 0.06 * Math.sin(0.9 * x) + 0.04 * Math.sin(1.3 * z); };
  var r = sim('snake', 9, function (t) { return { speed: 1.0, steer: t > 4 && t < 6 ? 0.7 : 0 }; }, function (p, S, t) {
    var k; fin = fin && finite(p);
    for (k = 1; k < p.spine.length; k++) { var d = Math.hypot(p.spine[k][0] - p.spine[k - 1][0], p.spine[k][2] - p.spine[k - 1][2]); lmin = Math.min(lmin, d); lmax = Math.max(lmax, d); under = Math.max(under, terr(p.spine[k][0], p.spine[k][2]) + p.radii[k] - p.spine[k][1]); }
    if (prev && t > 1.5) for (k = 3; k < p.spine.length - 1; k++) {
      var dx = p.spine[k][0] - prev[k][0], dz = p.spine[k][2] - prev[k][2], tx = p.spine[k - 1][0] - p.spine[k + 1][0], tz = p.spine[k - 1][2] - p.spine[k + 1][2], tl = Math.hypot(tx, tz);
      slip += Math.abs(-dx * tz + dz * tx) / tl * 120; along += (dx * tx + dz * tz) / tl * 120; n++;
    }
    prev = p.spine.map(function (q) { return q.slice(); });
  }, 120, terr), ch = r.ch, seg = ch.L / ch.worm.n;
  ok(fin, 'snake: every number is a number');
  ok(Math.abs(lmin - seg) < 1e-9 && Math.abs(lmax - seg) < 1e-9, 'snake: its links keep their length (' + (lmin * 1000).toFixed(3) + ' to ' + (lmax * 1000).toFixed(3) + ' mm of ' + (seg * 1000).toFixed(0) + ')');
  ok(slip / n < 0.08 * along / n, 'snake: each part follows the part ahead of it - it slides along its own length at ' + (along / n).toFixed(2) + ' m/s and sideways at ' + (slip / n).toFixed(3) + ' m/s, straight and through a turn');
  ok(under < 1e-9, 'snake: it lies on the ground wherever the ground is');
  var bit = sim('snake', 3, function (t, i) { return { speed: 0, bite: i === 120 }; }), reach = 0, x0 = 0;
  sim('snake', 3, function (t, i) { return { speed: 0, bite: i === 120 }; }, function (p, S, t, i) { if (i === 119) x0 = p.spine[0][0]; reach = Math.max(reach, p.spine[0][0] - x0); });
  ok(bit.ev.bite === 1 && reach > 0.15 * ch.L, 'snake: a strike throws the head ' + (reach * 100).toFixed(0) + ' cm forward and brings it back; one bite');
  var dead = sim('snake', 4, function (t, i) { return { speed: 1, die: i === 240 }; });
  ok(dead.ev.die === 1 && dead.S.v === 0 && dead.S.stats.gait === 'Dead', 'snake: killed, it stops where it is and goes slack');
})();

// ---- worm
(function () {
  var vmin = 1e9, vmaxp = 0, prev = null, vol0 = null, volOff = 0, fin = true, x0 = 0, ch = M.CHARACTERS.worm, a = ch.worm.amp, slow = [];
  var r = sim('worm', 8, function () { return { speed: 0.3 }; }, function (p, S, t, i) {
    fin = fin && finite(p);
    if (i === 240) x0 = S.px;
    if (prev && t > 2) {
      var k, lo = 1e9, thick = 0, kt = 0;
      for (k = 1; k < p.spine.length - 1; k++) { var v = Math.hypot(p.spine[k][0] - prev[k][0], p.spine[k][2] - prev[k][2]) * 120; if (v < lo) lo = v; vmaxp = Math.max(vmaxp, v); if (p.radii[k] > thick) { thick = p.radii[k]; kt = k; } }
      vmin = Math.min(vmin, lo);
      slow.push(Math.hypot(p.spine[kt][0] - prev[kt][0], p.spine[kt][2] - prev[kt][2]) * 120);
      for (k = 2; k < p.spine.length - 3; k++) { var len = Math.hypot(p.spine[k + 1][0] - p.spine[k][0], p.spine[k + 1][2] - p.spine[k][2]), rr = 0.5 * (p.radii[k] + p.radii[k + 1]), vol = rr * rr * len; if (vol0 == null) vol0 = vol; volOff = Math.max(volOff, Math.abs(vol / vol0 - 1)); }
    }
    prev = p.spine.map(function (q) { return q.slice(); });
  }), st = r.S.stats, lam = ch.L / ch.worm.waves, mean = (r.S.px - x0) / 6, thickV = slow.reduce(function (s, x) { return s + x; }, 0) / slow.length;
  ok(fin, 'worm: every number is a number');
  ok(Math.abs(mean - 0.3) < 0.01 && Math.abs(st.beat * a * lam - 0.3) < 1e-6, 'worm: ' + st.beat.toFixed(2) + ' waves a second, each carrying it ' + (100 * a * lam).toFixed(0) + ' cm: ' + mean.toFixed(3) + ' m/s');
  ok(thickV < 0.12 * 0.3 && vmaxp > 1.6 * 0.3, 'worm: its thickest link stands almost still on the ground (' + (thickV * 1000).toFixed(0) + ' mm/s) while the thin ones go at up to ' + vmaxp.toFixed(2) + ' m/s');
  ok(volOff < 0.08, 'worm: a link that shortens thickens - its volume stays within ' + (100 * volOff).toFixed(1) + ' %');
})();

// ---- blob
(function () {
  var ch = M.CHARACTERS.blob, r = ch.blob.r, fin = true, tall = [], rest;
  rest = sim('blob', 3, function () { return { speed: 0 }; }, function (p) { fin = fin && finite(p); });
  var s0 = rest.S.pose.size; s0 = [s0.long, s0.tall, s0.wide];
  ok(fin && Math.abs(rest.S.v) < 0.01 && s0[1] < r && s0[0] > r, 'blob: left alone it comes to rest sagging under its own weight - ' + (100 * s0[1] / r).toFixed(0) + ' % of its height, ' + (100 * s0[0] / r).toFixed(0) + ' % of its width');
  var x1 = 0, x2 = 0, vol = [];
  var roll = sim('blob', 8, function () { return { speed: 1.5 }; }, function (p, S, t, i) { if (i === 360) x1 = S.px; if (i === 959) x2 = S.px; if (t > 3) vol.push(p.size.long * p.size.tall * p.size.wide); fin = fin && finite(p); });
  var vm = (x2 - x1) / (599 / 120), vlo = Math.min.apply(null, vol), vhi = Math.max.apply(null, vol);
  ok(fin && Math.abs(vm - 1.5) < 0.15, 'blob: asked for 1.5 m/s it rolls at ' + vm.toFixed(2) + ' m/s, wobbling between ' + (100 * vlo / (r * r * r)).toFixed(0) + ' and ' + (100 * vhi / (r * r * r)).toFixed(0) + ' % of the box it fills at rest');
  var rises = [30, 60, 120].map(function (hz) { var y0 = 0, top = 0, hit = 0; var q = sim('blob', 5, function (t, i) { return { speed: 0, jump: i === 2 * hz }; }, function (p, S, t, i) { if (i === 2 * hz - 1) y0 = S.y; if (i > 2 * hz) top = Math.max(top, S.y); }, hz); return { rise: top - y0, ev: q.ev }; });
  ok(rises.every(function (q) { return Math.abs(q.rise - ch.blob.hop * r) < 0.2 * ch.blob.hop * r && q.ev.jump === 1 && q.ev.impact === 1; }) && Math.abs(rises[0].rise - rises[2].rise) < 0.03,
    'blob: a hop takes it up ' + rises.map(function (q) { return q.rise.toFixed(2); }).join(', ') + ' m at 30, 60 and 120 steps a second (asked: ' + (ch.blob.hop * r).toFixed(2) + '); one jump, one landing');
  var squash = 1e9; sim('blob', 4, function (t, i) { return { speed: 0, jump: i === 240 }; }, function (p, S, t) { if (t > 2.3) squash = Math.min(squash, p.size.tall); });
  ok(squash < 0.9 * s0[1], 'blob: landing flattens it to ' + (100 * squash / s0[1]).toFixed(0) + ' % of its resting height before it springs back');
  var turn = sim('blob', 4, function () { return { speed: 1.2, steer: 1 }; });
  ok(Math.abs(turn.S.pz) > 0.5 && finite(turn.S.pose), 'blob: steered, it rolls round in a curve');
  var dead = sim('blob', 5, function (t, i) { return { speed: 1.5, die: i === 240 }; });
  ok(dead.ev.die === 1 && Math.abs(dead.S.v) < 0.02 && dead.S.pose.size.tall < 0.85 * s0[1], 'blob: killed, it stops and spreads out flat (' + (100 * dead.S.pose.size.tall / s0[1]).toFixed(0) + ' % of its resting height)');
})();
console.log(fails ? fails + ' failed' : 'soft bodies: all passed');
process.exit(fails ? 1 : 0);
