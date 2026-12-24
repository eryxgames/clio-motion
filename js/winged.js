// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - wings for a body that has none of its own
   A pair of wings with joints (js/wings.js), of skin or of feathers, worked out from nothing but a kind and a span: for the
   bench's dragon in place of its plain ones, and for people. On the ground they lie folded on the back and follow the body a
   little late; to take off he crouches, they open, and the first beat lifts him; in the air he lies the flatter the faster he
   goes, his legs trailing; to land he rears up, beats against the air, and walks on.

     var Winged = ClioWinged(ClioMotion, ClioWings(ClioMotion));
     Winged.wear(S, ch, { kind: 'feathers', span: 4.6 })     // kinds: 'bat', 'dragon' (skin), 'feathers'; null takes them off, once he is down
     Winged.takeOff(S, ch, env);  Winged.land(S, ch, env)    // people only; meanwhile ClioMotion.step as ever: speed, steer, height
     var two = Winged.dress(S, ch, env, dt)                  // after each step: the wings now, [right, left], each
         { joints: { arm: [shoulder, elbow, wrist], fingers: [[root, middle, tip], ...] }, p, n: corners and normals, form }
     Winged.spread(form, side, at, size), Winged.lay(...)    // for making a model of it: js/bat.js
     Winged.form(kind)   { index, color (r, g, b for each corner), count }: what stays the same, for the graphics card
     S.pose.wings of a character with wings of its own (ch.fly) are left as they are: draw the one or the other                */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioWinged = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, TAU = 2 * PI, Y = [0, 1, 0], G = 9.81;
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a, d) { var l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : d || [1, 0, 0]; }
  function off(a, n) { return mad(a, n, -dot(a, n)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function decay(k, dt) { return 1 - Math.exp(-k * dt); }
  function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
  function hex(h) { return [1, 3, 5].map(function (i) { return Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2); }); }

  // the joints of a right wing spread out, for a wing of length 1: x forward (towards the head), y up (the back), z out
  var BONES = {
    bat: { S: [0, 0, 0], E: [-0.12, 0.02, 0.20], W: [0.09, 0.03, 0.45], F: [[0.02, 0.045, 0.75, -0.17, 0.02, 0.985], [-0.13, 0.04, 0.66, -0.40, 0.0, 0.79], [-0.17, 0.03, 0.50, -0.47, -0.01, 0.53]], B: [-0.42, -0.02, 0.0], bone: 0.016, claw: 0.05 },
    dragon: { S: [0, 0, 0], E: [-0.10, 0.03, 0.22], W: [0.14, 0.05, 0.47], F: [[0.08, 0.07, 0.76, -0.12, 0.04, 0.99], [-0.06, 0.06, 0.72, -0.34, 0.02, 0.87], [-0.13, 0.05, 0.61, -0.45, 0.0, 0.67], [-0.14, 0.04, 0.48, -0.47, -0.01, 0.46]], B: [-0.40, -0.02, 0.0], bone: 0.021, claw: 0.085 },
    feathers: { S: [0, 0, 0], E: [-0.10, 0.02, 0.21], W: [0.06, 0.03, 0.46], F: [[0.05, 0.04, 0.70, -0.06, 0.03, 0.97], [-0.10, 0.03, 0.68, -0.29, 0.01, 0.86], [-0.14, 0.02, 0.50, -0.34, 0.0, 0.54], [-0.16, 0.01, 0.30, -0.36, -0.01, 0.27]], B: [-0.34, -0.02, 0.03], bone: 0.015, claw: 0 }
  };
  var COLORS = { bat: { skin: '#4a3733', rim: '#2e211f', bone: '#2a1f1e' }, dragon: { skin: '#8f4a2a', rim: '#5c2a1c', bone: '#4b1f1a' }, feathers: { skin: '#e9e6de', rim: '#8d8f93', bone: '#c9c5ba' } };
  var DOWN = 0.54;

  return function (M, Wings) {
    // ------------------------------------------------------------ the kinds
    var FORMS = {};
    function rest(kind, s) { var B = BONES[kind], p = [B.S, B.E, B.W], f = []; B.F.forEach(function (q) { var m = [q[0], q[1], q[2]], t = [q[3], q[4], q[5]], r = mix(B.W, m, 0.10); f.push([p.length, p.length + 1, p.length + 2]); p.push(r, m, t); }); return { p: p.map(function (v) { return [v[0], v[1], v[2] * s]; }), B: { arm: [0, 1, 2], fingers: f } }; }
    /* What of a wing stays as it is: how its corners hang together and what colour they have. Where they are is laid anew in
       every step, from the joints: no weights, and nothing that could tear. */
    function form(kind) {
      if (FORMS[kind]) return FORMS[kind]; var B = BONES[kind], C = COLORS[kind], F = { kind: kind, bones: B, colors: C, index: [], color: [], put: [], count: 0 }, skin = hex(C.skin), rim = hex(C.rim), bone = hex(C.bone), R = [1, -1].map(function (s) { var q = rest(kind, s); return { p: q.p, B: q.B, rig: Wings.rig(s > 0 ? 'R' : 'L', q.p, q.B) }; }); F.rigs = R; F.n = B.F.length;
      function corner(c) { F.color.push(c[0], c[1], c[2]); return F.count++; }
      function grid(a, b, at) { var i, j, base = F.count; for (j = 0; j <= b; j++) for (i = 0; i <= a; i++) corner(at(i / a, j / b)); for (j = 0; j < b; j++) for (i = 0; i < a; i++) { var k = base + j * (a + 1) + i; F.index.push(k, k + 1, k + a + 1, k + 1, k + a + 2, k + a + 1); } return base; }
      // a rod of so many rings round a line
      function rod(rings, col) { return grid(6, rings, function () { return col; }); }
      if (kind === 'feathers') {
        // long feathers from the hand to the shoulder, then two rows of short ones over their roots, above and below
        F.rows = [{ n: 26, len: 1, w: 0.050, lift: 0, seg: 6 }, { n: 22, len: 0.50, w: 0.046, lift: 0.010, seg: 4 }, { n: 18, len: 0.26, w: 0.044, lift: 0.018, seg: 3 }, { n: 20, len: 0.40, w: 0.046, lift: -0.008, seg: 4 }, { n: 30, len: 0.15, w: 0.040, lift: 0.024, seg: 2, fore: 0.020 }, { n: 30, len: 0.13, w: 0.040, lift: -0.016, seg: 2, fore: 0.018 }]; F.feathers = [];
        F.rows.forEach(function (r, ri) { for (var i = 0; i < r.n; i++) { var u = i / (r.n - 1), sh = 0.90 + 0.10 * Math.sin(12.9 * i + 7 * ri), tone = ri === 0 ? 0.55 * smooth(0.55, 0.05, u) : ri === 1 ? 0.16 : 0; F.feathers.push({ u: u, row: ri, base: grid(2, r.seg, function (a, b) { var t = clamp(tone + (ri === 0 ? 0.30 * smooth(0.75, 1, b) : 0.12 * smooth(0.6, 1, b)), 0, 1); return mix(skin, rim, t).map(function (x) { return x * sh * (a === 0.5 ? 1 : 0.80); }); }) }); } });
        F.arm = rod(9, bone);
      } else {
        F.panels = []; for (var i = 0; i < F.n; i++) F.panels.push(grid(7, 8, function (a, b) { var e = Math.pow(b, 5); return mix(mix(skin, rim, 0.20 * Math.abs(2 * a - 1)), rim, 0.65 * e); })); F.front = grid(6, 3, function () { return mix(skin, rim, 0.25); });
        F.arm = rod(7, bone); F.fing = B.F.map(function () { return rod(6, bone); }); if (B.claw) F.claw = rod(3, hex('#cfc6b4'));
      }
      F.index = new Uint16Array(F.index); F.color = new Float32Array(F.color); return FORMS[kind] = F;
    }

    // ------------------------------------------------------------ the corners, from the joints
    function joints(F, side, a, at, sz) {      // at: { o, x, y, z }: where the shoulder is, and which way is forward, up and right
      var R = F.rigs[side > 0 ? 0 : 1], q = R.rig.pose(a), p = R.p, B = R.B, t = [], w; function out(v) { return add(at.o, mul(add(add(mul(at.x, v[0]), mul(at.y, v[1])), mul(at.z, v[2])), sz)); }
      t[0] = p[0]; t[1] = add(t[0], turn(q[0], sub(p[1], p[0]))); t[2] = add(t[1], turn(q[1], sub(p[2], p[1]))); w = { arm: [out(t[0]), out(t[1]), out(t[2])], fingers: [], up: [] };
      B.fingers.forEach(function (f) { var r = add(t[2], turn(q[2], sub(p[f[0]], p[2]))), m = add(r, turn(q[f[0]], sub(p[f[1]], p[f[0]]))), e = add(m, turn(q[f[1]], sub(p[f[2]], p[f[1]]))); w.fingers.push([out(r), out(m), out(e)]); });
      function way(v) { return unit(add(add(mul(at.x, v[0]), mul(at.y, v[1])), mul(at.z, v[2]))); } w.upArm = way(turn(q[0], Y)); w.upFore = way(turn(q[1], Y)); w.upHand = way(turn(q[2], Y)); return w;
    }
    function lay(F, side, J, at, sz, o) {
      var P = new Float32Array(F.count * 3), N = new Float32Array(F.count * 3), S = J.arm[0], E = J.arm[1], W = J.arm[2], B = F.bones, back = add(at.o, mul(add(add(mul(at.x, B.B[0]), mul(at.y, B.B[1])), mul(at.z, side * B.B[2])), sz)), i, j, k, belly = o.belly || 0, fold = clamp(o.fold || 0, 0, 1);
      function set(i, v) { P[3 * i] = v[0]; P[3 * i + 1] = v[1]; P[3 * i + 2] = v[2]; }
      function norm(i, v) { N[3 * i] = v[0]; N[3 * i + 1] = v[1]; N[3 * i + 2] = v[2]; }
      function bow(a, b, c, t) { return t < 0.5 ? quad(a, b, c, t) : quad(a, b, c, t); } function quad(a, b, c, t) { var m = mad(mad(mul(b, 2), a, -0.5), c, -0.5); return add(add(mul(a, (1 - t) * (1 - t)), mul(m, 2 * t * (1 - t))), mul(c, t * t)); }
      function tube(base, rings, line, r) {      // a rod along a line of points
        for (var j = 0; j <= rings; j++) { var t = j / rings, c = line(t), d = unit(sub(line(Math.min(1, t + 0.04)), line(Math.max(0, t - 0.04)))), a = unit(off(Math.abs(d[1]) > 0.9 ? at.x : Y, d)), b = cross(d, a), R = r(t); for (var i = 0; i <= 6; i++) { var h = TAU * i / 6, v = add(mul(a, Math.cos(h)), mul(b, Math.sin(h))); set(base + j * 7 + i, mad(c, v, R)); norm(base + j * 7 + i, v); } }
      }
      function armLine(t) { t *= 2; return t < 1 ? mix(S, E, t) : mix(E, W, t - 1); }
      if (F.kind === 'feathers') {
        // each long feather points between two fingers: those of the hand from the first to the second, those of the forearm on to the last, those of the upper arm to the body
        var rays = J.fingers.map(function (f) { return sub(f[2], f[0]); }), last = sub(back, S), H1 = J.fingers[0][1], hand = mix(W, H1, 0.62), upH = J.upHand;
        F.feathers.forEach(function (q) {
          var r = F.rows[q.row], u = q.u, root, dir, up, L, n; // u: 0 the outermost, 1 next to the body
          if (u < 0.42) { n = u / 0.42; root = mix(hand, W, n); dir = mix(unit(rays[0]), unit(rays[1]), n); L = lerp(len(sub(J.fingers[0][2], hand)), len(rays[1]) * 0.98, Math.pow(n, 0.8)); up = upH; }
          else if (u < 0.80) { n = (u - 0.42) / 0.38; root = mix(W, E, n); dir = n < 0.5 ? mix(unit(rays[1]), unit(rays[2]), 2 * n) : mix(unit(rays[2]), unit(rays[3]), 2 * n - 1); L = n < 0.5 ? lerp(len(rays[1]) * 0.98, len(rays[2]) * 0.90, 2 * n) : lerp(len(rays[2]) * 0.90, len(rays[3]) * 0.82, 2 * n - 1); up = unit(mix(upH, J.upFore, smooth(0, 0.4, n))); }
          else { n = (u - 0.80) / 0.20; root = mix(E, S, 0.85 * n); dir = mix(unit(rays[3]), unit(last), n); L = lerp(len(rays[3]) * 0.82, len(last) * 0.72, n) * (1 - 0.34 * fold); up = unit(mix(J.upFore, J.upArm, n)); }
          dir = unit(dir); up = unit(off(up, dir), Y); var sd = cross(dir, up), len0 = L * r.len, wd = r.w * sz * (q.row ? 1 : lerp(0.80, 1.15, smooth(0, 0.35, u))), hand0 = q.row === 0 ? 1 - smooth(0.05, 0.42, u) : 0;
          // the long ones lie over each other like tiles; under load their ends bend up and, at the wing's tip, stand apart
          var tilt = (r.lift < 0 ? -1 : 1) * side * 0.16, sl = Math.cos(tilt), st = Math.sin(tilt), cu = (0.10 + 0.05 * hand0) * len0, up2 = (o.bend || 0) * (0.35 + 0.65 * hand0) * len0 * r.len + 0.018 * Math.sin(41 * u + 3 * q.row) * len0 * 0.5; root = add(root, mul(up, r.lift * sz + 0.0022 * sz * u)); root = mad(root, dir, -(r.fore || 0.012) * sz);
          for (j = 0; j <= r.seg; j++) {
            var t = j / r.seg, c = add(mad(root, dir, len0 * t), mul(up, up2 * t * t - cu * 0.6 * t * t)), wt = wd * (q.row ? 1 : 1) * (t < 0.15 ? lerp(0.35, 0.95, t / 0.15) : t > 0.72 ? Math.sqrt(Math.max(1 - Math.pow((t - 0.72) / 0.29, 2), 0.02)) : 1); if (hand0 > 0) wt *= 1 - 0.30 * hand0 * smooth(0.45, 0.8, t);
            // the shaft lies nearer the front edge of a long feather
            for (i = 0; i <= 2; i++) { var x = (i - 1) * wt * 0.5 - 0.10 * wt * hand0; k = q.base + j * 3 + i; set(k, add(c, add(mul(sd, x * sl), mul(up, x * st - (i === 1 ? -0.05 : 0) * wt)))); norm(k, unit(add(add(mul(up, sl), mul(sd, -st)), mul(sd, 0.22 * (i - 1))))); }
          }
        });
        tube(F.arm, 9, function (t) { return t < 0.75 ? armLine(t / 0.75) : mix(W, hand, (t - 0.75) / 0.25); }, function (t) { return B.bone * sz * lerp(1.35, 0.55, t); }); return { p: P, n: N };
      }
      // skin: a sail from finger to finger, its free edge drawn in, and bellied by the air
      var F1 = J.fingers, nA = unit(cross(sub(F1[0][2], W), sub(F1[F1.length - 1][2], W))); if (dot(nA, J.upHand) < 0) nA = mul(nA, -1);
      function fing(k, t) { return quad(W, F1[k][1], F1[k][2], t); }
      F.panels.forEach(function (base, k) {
        var lastOne = k === F.n - 1; for (j = 0; j <= 8; j++) for (i = 0; i <= 7; i++) {
          var a = i / 7, v = j / 8, in0, out0, v2, c, w; if (!lastOne) { v2 = v * (1 - 0.30 * 4 * a * (1 - a) * v * v); in0 = fing(k, v2); out0 = fing(k + 1, v2); c = mix(in0, out0, a); w = 4 * a * (1 - a) * Math.sin(PI * Math.min(v2, 1) * 0.75); }
          else { v2 = v * (1 - 0.34 * 4 * a * (1 - a) * v * v); in0 = a < 0.5 ? mix(W, E, 2 * a) : mix(E, S, 2 * a - 1); out0 = mix(F1[k][2], back, a); var ray = mix(fing(k, v2), mix(S, back, v2), smooth(0, 1, a)), straight = mix(in0, out0, v2), g = smooth(0, 0.25, a) * (1 - smooth(0.8, 1, a)); c = mix(ray, straight, Math.max(g, a > 0.5 ? smooth(0.8, 0.3, a) : g)); if (a === 0) c = fing(k, v2); if (a === 1) c = mix(S, back, v2); w = 4 * a * (1 - a) * Math.sin(PI * Math.min(v2, 1) * 0.8); }
          set(base + j * 8 + i, mad(c, nA, (belly * 0.085 + 0.012) * sz * w * (1 - 0.6 * fold)));
        }
      });
      for (j = 0; j <= 3; j++) for (i = 0; i <= 6; i++) { var a2 = i / 6, u2 = j / 3, onArm = armLine(a2), edge = mad(mix(S, W, a2), at.x, 0); set(F.front + j * 7 + i, mix(onArm, mix(edge, onArm, 0.20 * 4 * a2 * (1 - a2)), u2)); }
      // the skin's normals from its own faces
      var ix = F.index, upTo = F.arm; for (i = 0; i < ix.length; i += 3) { var A = ix[i], C = ix[i + 1], D = ix[i + 2]; if (A >= upTo) continue; var e1 = [P[3 * C] - P[3 * A], P[3 * C + 1] - P[3 * A + 1], P[3 * C + 2] - P[3 * A + 2]], e2 = [P[3 * D] - P[3 * A], P[3 * D + 1] - P[3 * A + 1], P[3 * D + 2] - P[3 * A + 2]], nn = cross(e1, e2); [A, C, D].forEach(function (q) { N[3 * q] += nn[0]; N[3 * q + 1] += nn[1]; N[3 * q + 2] += nn[2]; }); }
      for (i = 0; i < upTo; i++) { var nv = unit([N[3 * i], N[3 * i + 1], N[3 * i + 2]], nA); if (dot(nv, nA) < 0) nv = mul(nv, -1); norm(i, nv); }
      tube(F.arm, 7, armLine, function (t) { return B.bone * sz * lerp(1.25, 0.85, t); }); F.fing.forEach(function (base, k) { tube(base, 6, function (t) { return fing(k, t); }, function (t) { return B.bone * sz * lerp(0.62, 0.12, t); }); });
      if (F.claw != null) { var dc = unit(add(mul(unit(sub(W, E)), 0.6), mul(at.x, 0.8))); tube(F.claw, 3, function (t) { return add(mad(W, dc, B.claw * sz * t), mul(J.upHand, -0.35 * B.claw * sz * t * t)); }, function (t) { return B.bone * sz * 0.55 * (1 - 0.95 * t); }); }
      return { p: P, n: N };
    }

    // ------------------------------------------------------------ whose they are, and how they lie now
    function wear(S, ch, o) {
      if (!o) { if (S.mode === 'soar') return S.wear; S.wear = S.wings = null; return null; } var span = o.span || (ch.human ? 2.7 * ch.L / 0.92 * 1.75 : 2 * (ch.fly ? ch.fly.w1 + ch.fly.w2 : 2)), kind = BONES[o.kind] ? o.kind : 'bat';
      return S.wear = { kind: kind, span: span, size: span / 2, open: 0, vo: 0, flap: [0, 0], sweep: [0, 0], roll: [0, 0], last: null, big: o.big || 2.2 };
    }
    // the place on the back where they grow, and the ways of the chest
    function backOf(S, ch, p, w) {
      if (!ch.human) { var F = ch.fly, ax = p.axis || [Math.cos(S.h), 0, Math.sin(S.h)], up = p.up || Y, z = cross(ax, up); up = unit(off(up, ax)); return [1, -1].map(function (s) { return { o: add(p.root, add(add(mul(ax, F.at[0]), mul(up, F.at[1])), mul(z, s * F.at[2]))), x: ax, y: up, z: z }; }); }
      var u = unit(p.u || Y), sd = unit(p.side || [-Math.sin(S.h), 0, Math.cos(S.h)]), hs = p.legs && p.legs.length > 1 ? unit(sub(p.legs[0].hip, p.legs[1].hip), sd) : sd, hu = unit(off(p.hu || unit(add(mul(Y, 0.65), mul(u, 0.35))), hs)), cu = p.cu || unit(sub(mul(u, 1.25), mul(hu, 0.25))); sd = unit(off(sd, cu)); var d = mul(cross(cu, sd), -1), g = ch.L / 0.92;
      return [1, -1].map(function (s) { return { o: add(p.chest, add(add(mul(d, 0.115 * g), mul(cu, -0.05 * g)), mul(sd, s * 0.055 * g))), x: cu, y: d, z: sd }; });
    }
    // folded: the arm back along the body, the forearm forward again, the hand back over it
    var FOLDED = { human: { flap: 0.33, hand: 0.06, sweep: 0.90, twist: 0.0, fold: 1, bend: 0 }, beast: { flap: 0.34, hand: 0.20, sweep: 0.92, twist: 0.10, fold: 1, bend: 0 } };
    function blendA(a, b, t) { var o = {}, k; for (k in b) o[k] = lerp(a[k], b[k], t); return o; }
    function dress(S, ch, env, dt) {
      var w = S.wear, p = S.pose; if (!w || !p) return null; var F = form(w.kind), at = backOf(S, ch, p, w), Fo = FOLDED[ch.human ? 'human' : 'beast'], fly = S.mode === 'soar' || S.mode === 'fly', want = w.want != null ? w.want : fly ? 1 : 0, two = [], life = S.lifeNow == null ? 1 : S.lifeNow; dt = Math.min(dt || 0, 0.05);
      var cover = w.kind === 'feathers' ? 'feathers' : 'skin'; if ((want > 0.5) !== !!w.was) { w.was = want > 0.5; S.events.push({ type: w.was ? 'unfold' : 'fold', cover: cover, pos: p.chest || p.root }); } S.events.forEach(function (e) { if (e.type === 'beat') e.cover = cover; });
      // they open quickly and fold with some care
      var om = want > w.open ? 9 : 4.5; w.vo += (om * om * (want - w.open) - 2 * 0.85 * om * w.vo) * dt; w.open = clamp(w.open + w.vo * dt, 0, 1.03);
      // what hangs on the back is a little late
      var o0 = at[0].o, v = w.last && dt > 0 ? mul(sub(o0, w.last), 1 / dt) : [0, 0, 0], g = ch.L / 0.92; w.last = o0; if (len(v) > 30) v = [0, 0, 0]; if (w.v == null) w.v = v; var acc = dt > 0 ? mul(sub(v, w.v), 1 / dt) : [0, 0, 0]; w.v = mix(w.v, v, decay(14, dt)); acc = mul(acc, Math.min(1, 40 / (len(acc) + 1e-6)));
      function follow(q, f, k, c) { q[1] += (f - k * q[0] - c * q[1]) * dt; q[0] = clamp(q[0] + q[1] * dt, -0.5, 0.5); } follow(w.flap, -0.35 * dot(acc, at[0].y) / g, 90, 7); follow(w.sweep, 0.35 * dot(acc, at[0].x) / g, 110, 8); follow(w.roll, -0.8 * (S.om || 0) * 6 - 0.2 * dot(acc, at[0].z) / g, 70, 7);
      var A = S.air, amp, slow, glide, effort, breath = 0.018 * life * Math.sin(1.5 * (S.t || 0));
      if (S.mode === 'soar' && A) { amp = A.amp; slow = A.slow; glide = A.glide; effort = A.effort; } else if (S.fly) { effort = S.fly.effort; glide = ch.fly.glide ? 1 - smooth(0.18, 0.42, effort) : 0; amp = ch.fly.amp * (0.62 + 0.40 * Math.min(effort, 1)); slow = clamp(1 - (S.v - ch.fly.vmin) / Math.max(ch.fly.vmax - ch.fly.vmin, 1), 0, 1) * 0.7; w.gl = w.gl == null ? glide : w.gl + (glide - w.gl) * decay(4, dt); glide = w.gl; } else { amp = 0.7; slow = 1; glide = 0; effort = 0; }
      var ph = S.mode === 'soar' ? S.phase : S.mode === 'fly' ? (S.phase + 0.75) % 1 : w.ready ? 0.0 : 0.15;      // (the core's own wings are at the top a quarter of a beat in)
      [1, -1].forEach(function (s, k) {
        var lean = S.air ? clamp(S.air.bank, -0.6, 0.6) * s : clamp(S.bank ? S.bank.x : 0, -0.6, 0.6) * s * 0.6, a = Wings.stroke(ph, { amp: amp * (1 - 0.18 * lean), slow: slow, glide: glide, tremble: 0.025 * life * s * (Math.sin(2.1 * S.t) + Math.sin(3.4 * S.t + 1)) }); a.fold += 0.10 * Math.max(0, lean); if (ch.human) { a.flap = 0.24 + 0.66 * (a.flap - 0.10); a.hand = 0.14 + 0.86 * a.hand; }      // (they grow on the back and stop short of his arms)
        if (w.ready) { a.flap = 0.80; a.hand = 0.62; }
        var f = Object.assign({}, Fo); f.flap += w.flap[0] + s * 0.5 * w.roll[0] + breath; f.sweep += 0.6 * w.sweep[0]; f.hand += 1.3 * w.flap[0] + s * 0.4 * w.roll[0];
        // on the way from folded to spread the hand opens last, and closes first
        var t = w.open, b = blendA(f, a, smooth(0, 1, t)); b.fold = lerp(1, a.fold, smooth(0.15, 1, t)); var J = joints(F, s, b, at[k], w.size), down = Math.pow(Math.max(0, Math.sin(PI * clamp(ph / DOWN, 0, 1))), 2), up = ph > DOWN ? Math.sin(PI * (ph - DOWN) / (1 - DOWN)) : 0, load = (glide * 0.55 + (1 - glide) * (down * 1.1 - 0.5 * up)) * t, m = lay(F, s, J, at[k], w.size, { belly: load + 0.10 * (1 - t), bend: 0.16 * load, fold: b.fold });
        two.push({ joints: J, p: m.p, n: m.n, form: F, side: s, a: b });
      });
      return S.wings = two;
    }

    // ------------------------------------------------------------ a person in the air
    function self(S) { function copy(o) { if (Array.isArray(o)) return o.map(copy); if (o && typeof o === 'object') { var r = {}, k; for (k in o) r[k] = copy(o[k]); return r; } return o; } var skip = { pose: 1, local: 1, events: 1, asked: 1, stats: 1, breath: 1, wear: 1, wings: 1, air: 1, soar: 1, eased: 1, raw: 1 }, w = {}, k; for (k in S) if (S.hasOwnProperty(k) && !skip[k]) w[k] = copy(S[k]); w.inner = true; w.events = []; w.pose = w.local = w.stats = null; return w; }
    // between two poses a bone is a little short: the knees and elbows are put where they belong
    function between(a, b, t, ch) {
      var o = M.blendPose(Object.assign({}, a, { props: null }), b, t); ['u', 'cu', 'hu', 'f', 'side', 'gaze', 'look', 'hside'].forEach(function (k) { if (o[k]) o[k] = unit(o[k]); }); o.legs.forEach(function (l, i) { var j = M.ik2(l.hip, l.ankle, ch.legs[i].upper, ch.legs[i].lower, sub(l.knee, mix(l.hip, l.ankle, 0.5))); l.knee = j.mid; }); o.arms.forEach(function (r) { r.elbow = M.ik2(r.shoulder, r.hand, ch.arms.upper, ch.arms.lower, sub(r.elbow, mix(r.shoulder, r.hand, 0.5))).mid; }); o.props = b.props; return o;
    }
    function ways(p) { var u = unit(p.u || Y), hs = unit(sub(p.legs[0].hip, p.legs[1].hip)), hu = p.hu || unit(off(unit(add(mul(Y, 0.65), mul(u, 0.35))), hs)); return Object.assign({}, p, { hu: hu, cu: p.cu || unit(sub(mul(u, 1.25), mul(hu, 0.25))) }); }
    function takeOff(S, ch, env) { if (!S.wear || !ch.human || S.mode !== 'ground' || S.jump || S.wear.up != null) return false; S.wear.up = 0; S.wear.want = 1; S.wear.ready = true; return true; }
    function land(S) { if (S.mode !== 'soar' || S.soar.down) return false; S.soar.down = true; return true; }
    // on the ground, before he leaves it: down on his haunches, wings up
    function before(S, ch, inp, env, dt) {
      var w = S.wear; if (w.up == null) return inp; w.up += dt; var o = Object.assign({}, inp), k = Math.sqrt(ch.L / 0.92); o.crouch = w.up < 0.42 * k ? 0.75 : 0; o.jump = o.take = o.punch = null; o.speed = Math.min(o.speed || 0, S.v + 0.02);
      if (w.up > 0.50 * k && S.mode === 'ground') enter(S, ch, env); return o;
    }
    function enter(S, ch, env) {
      var w = S.wear, two = self(S), was = S.asked || {}; w.up = null; w.ready = false; w.want = null; S.soar = { t: 0, worn: wornBy(S.pose), from: { S: two, inp: was.inp || {}, st: was.st }, body: 1.2, vb: 0, leg: [[0, 0], [0, 0]], arm: [0, 0], down: false, spine: [0, 0] };
      S.air = null; S.mode = 'soar'; S.act = null; S.carry = null; S.jump = null; S.events.push({ type: 'jump' }); S.soar.v0 = S.v;
    }
    // what is slung or holstered goes with the chest
    function chestOf(p) { var cu = unit(p.cu || p.u), cs = unit(off(p.side, cu)); return [cross(cu, cs), cu, cs]; }
    function wornBy(p) { var c = chestOf(p); return (p.props || []).map(function (w) { var o = {}, k; for (k in w) o[k] = Array.isArray(w[k]) ? c.map(function (x) { return dot(k === 'dir' || k === 'up' ? w[k] : sub(w[k], p.chest), x); }) : w[k]; return o; }); }
    function wornOn(worn, p) { var c = chestOf(p); return worn.map(function (w) { var o = {}, k; for (k in w) if (!Array.isArray(w[k])) o[k] = w[k]; else { var v = add(add(mul(c[0], w[k][0]), mul(c[1], w[k][1])), mul(c[2], w[k][2])); o[k] = k === 'dir' || k === 'up' ? v : add(p.chest, v); } return o; }); }
    // the measures that the flight (js/wings.js) wants: those of his wings, as if he were a little larger than he is
    function flier(ch, w) { return w.flier || (w.flier = { L: ch.L, wing: { span: w.span, area: 0.33 * w.span * w.span * 0.52, big: w.big, r: 1.02 * ch.L, vmax: 1.7 * w.span } }); }
    function step(S, ch, inp, st, env, dt) {
      var w = S.wear, Q = S.soar, g = ch.L / 0.92, fl = flier(ch, w), o = Object.assign({}, inp), T = ch.torso, i, first = !S.air; Q.t += dt; delete o.crouch; delete o.jump;
      o.height = Q.down ? -0.30 * ch.L : (inp.height || 0) + 0.45 * ch.L; if (Q.down) o.speed = Math.min(inp.speed || 0, 1.0 * g);
      S.mode = first ? 'soar' : 'wings'; var y0 = S.y; Wings.step(S, fl, o, st, env, dt); if (first) { S.phase = 0.02; S.air.y = y0; S.air.vy = 2.4 * g; S.air.effort = 1.2; S.air.amp = 1.0; S.v = Q.v0; S.y = y0; } S.mode = 'soar'; var A = S.air, W = S.pose, ax = W.axis, hc = Math.cos(S.h), hs = Math.sin(S.h), fw = [hc, 0, hs], rt0 = [-hs, 0, hc];
      if (Q.down) { A.rest = 0; A.effort = Math.max(A.effort, 0.95); }
      // how upright he is: the slower the more; coming down he rears up against the air
      var cruise = 0.45 * fl.wing.vmax, el = lerp(1.18, 0.10, smooth(0.05, 1, S.v / cruise)) + (Q.down ? 0.25 : 0) + clamp(0.10 * A.vy, -0.15, 0.25) - clamp(0.05 * S.a, -0.15, 0.15); el = clamp(el, -0.2, 1.5); var ob = 3.2; Q.vb += (ob * ob * (el - Q.body) - 2 * ob * Q.vb) * dt; Q.body += Q.vb * dt;
      var beat = Math.sin(TAU * (S.phase - 0.10)) * (1 - A.glide) * A.amp, e1 = Q.body + 0.07 * beat, e2 = Q.body - 0.10 + 0.10 * Math.sin(TAU * (S.phase - 0.27)) * (1 - A.glide) * A.amp - 0.10 * smooth(0.7, 0.2, Q.body), cb = Math.cos(A.bank), sb = Math.sin(A.bank);
      function way(e) { return [Math.cos(e) * fw[0], Math.sin(e), Math.cos(e) * fw[2]]; } function rolled(v, n) { var d = dot(n, v) * (1 - cb), c = cross(n, v); return [v[0] * cb + c[0] * sb + n[0] * d, v[1] * cb + c[1] * sb + n[1] * d, v[2] * cb + c[2] * sb + n[2] * d]; }
      var roll = way(Q.body * 0.5), cu = unit(rolled(way(e1), roll)), sd = unit(rolled(rt0, roll)), hu = unit(rolled(way(e2), roll)), cf = cross(cu, sd), hf = cross(hu, sd), u = unit(mix(hu, cu, 0.5)), root = [S.px, S.y, S.pz], chest = mad(root, u, T.len), life = st.life == null ? 1 : st.life;
      // the head looks where he goes
      var look = inp.look || inp.aim, gz = fw; if (look) { var dl = sub(look, chest); if (dot(dl, fw) > 0) gz = unit(dl); } gz = unit(add(add(gz, mul(Y, -0.10 + 0.05 * Math.sin(0.7 * S.t))), mul(rt0, clamp(0.5 * S.om, -0.4, 0.4) + 0.08 * life * Math.sin(0.41 * S.t + (S.seed || 0))))); var nk = unit(add(mul(cu, 0.75), mul(Y, 0.55))), head = mad(chest, nk, T.neck + T.headR * 0.75), hside = unit(off(sd, gz));
      var p = { kind: 'biped', heading: S.h, root: root, pitch: 0, crouch: 0, pack: 0, lean: 0, chest: chest, u: u, cu: cu, hu: hu, f: cf, side: sd, head: head, gaze: gz, look: gz, hside: hside, legs: [], arms: [], props: [], down: true, rising: 0.35, soaring: true };
      // the legs trail: they hang by their weight when he is slow and stretch out behind him when he is fast, one a little more bent than the other, and answer each beat late
      var flat = 1 - smooth(0.2, 1.1, Q.body), touch = Q.down ? smooth(1.0, 0.15, (S.y - env.terrain(S.px, S.pz) - ch.L) / g) : 0;
      for (i = 0; i < 2; i++) {
        var s = i ? -1 : 1, q = Q.leg[i], own = 0.10 * Math.sin(0.9 * S.t + 2.2 * i) * life, fq = 0.10 + 0.24 * (1 - flat) * (i ? 1 : 0.55) - 0.16 * flat + 0.22 * Math.sin(TAU * (S.phase - 0.38 - 0.05 * i)) * (1 - A.glide) * A.amp * 0.5 + 0.03 * S.a + own * 0.5; q[1] += (60 * (fq - q[0]) - 9 * q[1]) * dt; q[0] += q[1] * dt;
        var hip = add(mad(root, hu, ch.legs[i].attach[1] || 0), mul(sd, s * Math.abs(ch.legs[i].attach[2]))), down = unit(mix(mul(hu, -1), [0, -1, 0], 0.55 * (1 - flat))), front = unit(off(hf, down)), th = unit(add(add(mul(down, Math.cos(q[0])), mul(front, Math.sin(q[0]))), mul(sd, s * 0.06))), bend = lerp(0.26 + 0.42 * (1 - flat) * (i ? 1 : 0.6) + 0.6 * Math.abs(q[0] - 0.1) + own, 0.35, touch), k = unit(cross(th, front)), sh = unit(add(mul(th, Math.cos(bend)), mul(unit(off(front, th)), -Math.sin(bend)))), kn = mad(hip, th, ch.legs[i].upper), an = mad(kn, sh, ch.legs[i].lower), Ft = ch.legs[i].foot;
        // the feet are let hang, and turn up to meet the ground
        var toe = lerp(1.05, 0.25, touch), ff = unit(off(front, sh)), fd = unit(add(mul(ff, Math.cos(toe)), mul(sh, Math.sin(toe)))), nn = unit(cross(cross(fd, sh), fd)); if (dot(nn, sh) > 0) nn = mul(nn, -1); var L = { hip: hip, knee: kn, ankle: an, planted: false, target: null, side: s, across: sd }; L.heel = mad(mad(an, fd, -Ft.hb), nn, -Ft.ah); L.ball = mad(mad(an, fd, Ft.fb), nn, -Ft.ah); L.toe = mad(L.ball, fd, Ft.toe); p.legs.push(L);
        // the arms: out for balance when he hangs, back along the body when he is fast
        var sho = add(mad(chest, cu, -0.04 * g), mul(sd, s * T.shoulderW)), aw = 0.10 * Math.sin(TAU * (S.phase - 0.2)) * (1 - A.glide), wa = unit(add(add(mul(cu, -1), mul(sd, s * lerp(0.62 + aw, 0.24, flat))), mul(cf, lerp(0.30, -0.10, flat) + 0.05 * own))), be = lerp(0.75, 0.22, flat) + 0.5 * aw, inw = unit(off(add(cf, mul(sd, -0.35 * s)), wa)), el2 = mad(sho, wa, ch.arms.upper), fo = unit(add(mul(wa, Math.cos(be)), mul(inw, Math.sin(be)))); p.arms.push({ shoulder: sho, elbow: el2, hand: mad(el2, fo, ch.arms.lower), side: s });
      }
      // out of the crouch into the air, by way of both
      if (Q.from) { var t = smooth(0, 0.42, Q.t); if (t >= 1) Q.from = null; else { M.step(Q.from.S, ch, { speed: 0, kit: S.kit, jump: false }, st, env, dt); Q.from.S.events.length = 0; var c = ways(Q.from.S.pose), dy = S.y - y0 + (Q.dy || 0); Q.dy = dy; p = Object.assign(between(c, p, t, ch), { down: true, rising: lerp(1, 0.35, t), soaring: true }); p.legs.forEach(function (l, i) { l.across = sd; }); } }
      p.props = wornOn(Q.worn, p); S.pose = S.local = p; S.stats.gait = A.glide > 0.6 ? 'Gliding' : Q.down ? 'Coming down' : S.v < 0.1 * cruise ? 'Hanging in the air' : 'Flying';
      // his feet are on the ground
      if (Q.down) { var low = 9; p.legs.forEach(function (l) { low = Math.min(low, l.ankle[1] - env.terrain(l.ankle[0], l.ankle[2]) - 0.08 * g); }); if (low < 0.02 * g) alight(S, ch, env, inp); }
    }
    function alight(S, ch, env, inp) {
      var p = ways(S.pose), v = S.v, w = S.wear, ev = S.events, ph = S.phase; M.place(S, ch, env, S.px, S.pz, S.h); S.mode = 'ground'; S.v = Math.min(v, 1.2 * ch.L / 0.92); S.standing = S.v < 0.05; S.events = ev; S.air = null; S.soar = null; S.phase = 0; ev.push({ type: 'alight', hard: 1.2, pos: [S.px, env.terrain(S.px, S.pz), S.pz] }); w.touch = { p: p, t: 0, at: [S.px, S.pz], v: v }; w.want = 1; w.hold = 0.25; w.ph = ph;
    }
    // and on the ground again: the knees take it up, the wings beat once more and close
    function after(S, ch, inp, st, env, dt) {
      var w = S.wear, c = w.touch; if (w.hold != null) { w.hold -= dt; if (w.hold <= 0) { w.hold = null; w.want = null; } } if (!c) return; c.t += dt; var t = smooth(0, 0.38, c.t); if (t >= 1) { w.touch = null; return; }
      // the pose he came down with goes on at his pace and sinks into the ground's hold
      var d = [S.px - c.at[0], 0, S.pz - c.at[1]], a = M.blendPose(c.p, c.p, 0); function go(o) { if (Array.isArray(o)) { if (o.length === 3 && typeof o[0] === 'number') return add(o, d); return o.map(go); } return o; } ['root', 'chest', 'head'].forEach(function (k) { a[k] = go(c.p[k]); }); a.legs = c.p.legs.map(function (l) { var o = {}, k; for (k in l) o[k] = k === 'across' ? l[k] : go(l[k]); return o; }); a.arms = c.p.arms.map(function (r) { var o = {}, k; for (k in r) o[k] = go(r[k]); return o; });
      var b = ways(S.pose), o = between(a, b, t, ch); o.down = true; o.rising = t; o.legs.forEach(function (l) { l.across = c.p.side; }); S.pose = o;
    }

    // the joints of a wing spread out flat, as it was made
    function spread(F, side, at, sz) { var R = F.rigs[side > 0 ? 0 : 1].rig.rest; return joints(F, side, { flap: R.arm, hand: R.hand, sweep: 0, twist: 0, fold: 0, bend: 0 }, at, sz); }

    var out = { spread: spread, lay: lay, wear: wear, takeOff: takeOff, land: land, dress: dress, form: form, joints: joints, KINDS: Object.keys(BONES), DOWN: DOWN, before: before, step: step, after: after };
    M.soar = out; return out;
  };
});
