// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Limbs in 3D: do the solid parts of one limb pass through another limb?
   Every legged body is walked, run, turned, side-stepped, backed, stopped and started, spun on the spot and taken
   over rough ground. At each pose the rig's own capsules and balls (what an engine would skin) are tested pair by
   pair in three dimensions. Two limbs may not pass through one another (their centre lines nearer than a quarter
   of their two radii), nor sink into one another by more than a few centimetres; the many-legged bodies, whose
   legs this is about, may not touch at all beyond a centimetre. What a limb does against the body is printed. */
var M = require('../core.js'), R = require('../rig.js');
var STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0 }, fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL ' + msg); } }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function segDist(p1, q1, p2, q2) {
  var d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), s, t;
  if (a <= 1e-12 && e <= 1e-12) return Math.sqrt(dot(r, r));
  if (a <= 1e-12) { s = 0; t = clamp(f / e, 0, 1); }
  else {
    var c = dot(d1, r);
    if (e <= 1e-12) { t = 0; s = clamp(-c / a, 0, 1); }
    else { var b = dot(d1, d2), den = a * e - b * b; s = den > 1e-12 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } }
  }
  var c1 = [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s], c2 = [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t], d = sub(c1, c2);
  return Math.sqrt(dot(d, d));
}
function limbOf(g) { return /^(leg|arm|claw|tail)/.test(g) ? g : null; }
var SKIP = /^(wing|prop|gun|kit|case|item|grenade)/, ROOT = /_1$|Upper|Tail1$/;
var RUNS = {
  slow: function (t, ch) { return { speed: 0.12 * ch.vmax }; }, walk: function (t, ch) { return { speed: 0.3 * ch.vmax }; },
  mid: function (t, ch) { return { speed: 0.6 * ch.vmax }; }, fast: function (t, ch) { return { speed: ch.vmax }; },
  turnL: function (t, ch) { return { speed: 0.4 * ch.vmax, steer: 1 }; }, turnR: function (t, ch) { return { speed: 0.4 * ch.vmax, steer: -1 }; },
  side: function (t, ch) { return { speed: 0.4 * ch.vmax, dir: Math.PI / 2 }; }, back: function (t, ch) { return { speed: 0.3 * ch.vmax, dir: Math.PI }; },
  stopgo: function (t, ch) { return { speed: (t % 2) < 1 ? 0.6 * ch.vmax : 0 }; }, spin: function () { return { speed: 0, steer: 1 }; },
  rough: function (t, ch) { return { speed: 0.5 * ch.vmax }; }
};
function check(id, name, secs) {
  var ch = M.CHARACTERS[id], rough = name === 'rough';
  var env = { terrain: rough ? function (x, z) { return 0.12 * ch.L * (Math.sin(1.7 * x) + Math.sin(2.9 * x + 1) * 0.6 + Math.sin(1.3 * (z || 0))); } : function () { return 0; } }, S = M.createState(ch, env);
  var out = { limb: 0, body: 0, through: 0, where: '' }, i, a, b;
  for (i = 0; i < 120 * secs; i++) {
    var p = M.step(S, ch, RUNS[name](i / 120, ch), STYLE, env, 1 / 120); S.events.length = 0;
    if (i < 120 || i % 2) continue;
    var prims = R.buildPrims(p, ch, { flash: false }).filter(function (q) { return !q.fx && !q.raw && !SKIP.test(q.g); });
    for (a = 0; a < prims.length; a++) for (b = a + 1; b < prims.length; b++) {
      var A = prims[a], B = prims[b], la = limbOf(A.g), lb = limbOf(B.g);
      if (A.g === B.g || (!la && !lb)) continue;
      if (!la || !lb) { var Lp = la ? A : B, Ob = la ? B : A; if (Lp.j === Ob.j || /Upper|^Arm[0-9]+_1$|Tail[12]?$|Shoulder|Hip/.test(Lp.j || '')) continue; }      // a limb against the body it is joined to
      if (la && lb && ROOT.test(A.j || '') && ROOT.test(B.j || '')) { var r0 = sub(A.a, B.a); if (Math.sqrt(dot(r0, r0)) < A.r + B.r) continue; }      // two limbs that leave the body side by side
      var d = segDist(A.a, A.b || A.a, B.a, B.b || B.a), pen = A.r + B.r - d;
      if (pen <= 0) continue;
      if (la && lb) {
        var tails = /^tail/.test(la) || /^tail/.test(lb);
        if (!tails && pen > out.limb) { out.limb = pen; out.where = A.j + ' x ' + B.j + ' at ' + (i / 120).toFixed(2) + ' s'; }
        if (!tails && d < 0.25 * (A.r + B.r)) out.through++;
        if (tails) out.body = Math.max(out.body, pen);
      } else out.body = Math.max(out.body, pen);
    }
  }
  return out;
}
var ids = process.argv[2] ? process.argv[2].split(',') : Object.keys(M.CHARACTERS), names = Object.keys(RUNS);
ids.forEach(function (id) {
  var ch = M.CHARACTERS[id];
  if (!ch.legs.length) return;
  var many = ch.legs.length > 4, worst = { limb: 0, body: 0, through: 0, where: '', run: '' };
  names.forEach(function (nm) {
    var r = check(id, nm, 5);
    if (r.limb > worst.limb) { worst.limb = r.limb; worst.where = r.where; worst.run = nm; }
    worst.body = Math.max(worst.body, r.body); worst.through += r.through;
  });
  console.log((id + '          ').slice(0, 11) + '| limb in limb at most ' + (worst.limb * 1000).toFixed(0) + ' mm' + (worst.limb > 0 ? ' (' + worst.run + ': ' + worst.where + ')' : '') + ' | passed through ' + worst.through + ' times | limb or tail against the body at most ' + (worst.body * 1000).toFixed(0) + ' mm');
  ok(worst.through === 0, id + ': no limb passes through another');
  ok(worst.limb <= (many ? 0.012 : 0.065), id + ': limbs do not sink into one another');
});
console.log(fails ? fails + ' FAILED' : 'crossing: all passed');
process.exit(fails ? 1 : 0);
