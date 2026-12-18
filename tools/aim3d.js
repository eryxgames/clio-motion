// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
/* How well does a weapon point at a target anywhere round the body, in three dimensions?  A measurement, not a test:

     node tools/aim3d.js [soldier,gunner,mech,...]

   For each body, standing and at half its top speed: a still target 12 m away at every 30 degrees round it and from
   40 degrees below to 60 above; after two seconds, the angle between the barrel and the line from the muzzle to the
   target, at its worst over a second.  '-' where the body has no weapon out. */
var M = require('../js/core.js');
var ids = process.argv[2] ? process.argv[2].split(',') : ['soldier', 'gunner', 'commando', 'mech', 'spider', 'quad'];
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function len(a) { return Math.hypot(a[0], a[1], a[2]); }
function ang(a, b) { var d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b)); return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI; }
function guns(pose) {
  var out = [];
  (pose.props || []).forEach(function (p) { if (p && p.muzzle && p.o) out.push([p.o, p.muzzle]); });
  (pose.mounts || []).forEach(function (g) { if (g && g.base && g.tip && g.dir) out.push([g.base, g.tip]); });
  return out;
}
ids.forEach(function (id) {
  var ch = M.CHARACTERS[id], style = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 };
  var env = { terrain: function () { return 0; } };
  [0, 0.5].forEach(function (speedF) {
    var rows = [];
    [-40, -20, 0, 20, 40, 60].forEach(function (pitch) {
      var row = [];
      for (var yaw = -150; yaw <= 150; yaw += 30) {
        var S = M.createState(ch, { terrain: env.terrain }), pose = null, worst = 0, t;
        for (t = 0; t < 180; t++) {
          var x = S.px || 0, z = S.pz || 0, h = S.h || 0;
          var a = h + yaw * Math.PI / 180, p = pitch * Math.PI / 180, R = 12, eye = 0.85 * (ch.L || 1) * 1.6;
          var tgt = [x + R * Math.cos(p) * Math.cos(a), eye + R * Math.sin(p), z + R * Math.cos(p) * Math.sin(a)];
          pose = M.step(S, ch, { speed: speedF * ch.vmax, aim: tgt, armed: true }, style, env, 1 / 60);
          if (t >= 120) guns(pose).forEach(function (g) { worst = Math.max(worst, ang(sub(g[1], g[0]), sub(tgt, g[1]))); });
        }
        row.push(guns(pose).length ? worst.toFixed(0) : '-');
      }
      rows.push((pitch + '    ').slice(0, 4) + '| ' + row.map(function (v) { return ('   ' + v).slice(-4); }).join(''));
    });
    console.log(id + ' at ' + speedF + ' vmax: degrees between the barrel and the line to the target (rows: target up/down; columns: -150..150 to the side)');
    console.log(rows.join('\n'));
  });
});
