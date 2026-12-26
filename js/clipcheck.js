// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Looks through the clips of any .glb with a skeleton and says in plain words what is wrong with them: whether a loop
   closes, in place and in speed; whether feet slide while they are down, and sink; whether the skin folds or thins where
   it bends; whether a knee bends the wrong way; whether something jumps from one key to the next.

   var Check = ClioClipCheck(ClioGlb);
   var r = Check(bytes, o);       { model, clips: [{ name, seconds, loop, speed, seam, feet, floor, folds, thin, knees, jump, problems }], problems }
     o.clips    only these, by name
     o.loop     { name: true | false } where the file does not say (a clip written by this library does)
     problems   [{ level: 'warning' | 'note', where, say, hint }]
   Nothing is changed. Speeds are the ground's against a figure that stays in place: a walk that was made in place wants
   to be moved along at `speed`. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioClipCheck = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function off(a, d) { var k = dot(a, d); return [a[0] - d[0] * k, a[1] - d[1] * k, a[2] - d[2] * k]; }
  function median(l) { var s = l.slice().sort(function (a, b) { return a - b; }); return s.length ? s[s.length >> 1] : 0; }
  function cm(x) { x = Math.abs(x); return x < 0.0095 ? (1000 * x).toFixed(0) + ' mm' : x < 0.0995 ? (100 * x).toFixed(1) + ' cm' : x < 1 ? Math.round(100 * x) + ' cm' : x.toFixed(2) + ' m'; }
  function word(n) { return String(n).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(); }
  var LOOPS = /walk|run|jog|sprint|idle|loop|gallop|trot|canter|hover|fly|flap|swim|crawl|breath|dance|stand|strafe/i;

  return function (G) {
    return function check(bytes, o) {
      o = o || {}; var g = bytes && bytes.nodes ? bytes : G.read(bytes), j = g.json, nodes = g.nodes, R = { model: {}, clips: [], problems: [] };
      var skins = (j.skins || []).map(function (s) { return { joints: s.joints, ibm: s.inverseBindMatrices != null ? g.array(s.inverseBindMatrices) : null }; }), prims = [], faces = 0, corners = 0;
      nodes.forEach(function (nd, i) { if (nd.mesh == null || nd.skin == null) return; j.meshes[nd.mesh].primitives.forEach(function (p) { var a = p.attributes; if (a.JOINTS_0 == null || p.mode != null && p.mode !== 4) return; var v = g.array(a.POSITION), idx = p.indices != null ? g.array(p.indices) : null; if (!idx) { idx = new Uint32Array(v.length / 3); for (var e = 0; e < idx.length; e++) idx[e] = e; } prims.push({ v: v, n: a.NORMAL != null ? g.array(a.NORMAL) : null, j: g.array(a.JOINTS_0), w: g.array(a.WEIGHTS_0), idx: idx, skin: nd.skin }); faces += idx.length / 3; corners += v.length / 3; }); });
      function say(list, level, where, text, hint) { var q = { level: level, where: where, say: text, hint: hint || '' }; list.push(q); }
      if (!prims.length) { say(R.problems, 'warning', 'the file', 'It has no skin on a skeleton, so there is nothing to bend.', 'It has to be rigged first.'); return R; } if (!(j.animations || []).length) { say(R.problems, 'note', 'the file', 'It has no clips.', ''); return R; }

      // what is looked at: all corners of a light model, a share of a heavy one's
      var every = Math.max(1, Math.ceil(faces / 40000)), P = [], seen = prims.map(function (p) { return new Int32Array(p.v.length / 3).fill(-1); }), tris = [], strong = [];
      function take(pi, e) { if (seen[pi][e] < 0) { seen[pi][e] = P.length; P.push([pi, e]); } return seen[pi][e]; }
      prims.forEach(function (p, pi) { for (var t = 0; t < p.idx.length; t += 3 * every) tris.push([take(pi, p.idx[t]), take(pi, p.idx[t + 1]), take(pi, p.idx[t + 2])]); });
      function placed(pose) {
        var W = G.worldOf(g, pose), M = skins.map(function (s) { return s.joints.map(function (q, e) { return s.ibm ? G.mul(W[q], Array.prototype.slice.call(s.ibm, 16 * e, 16 * e + 16)) : W[q]; }); }), n = P.length, X = new Float64Array(3 * n), N = new Float64Array(3 * n);
        for (var i = 0; i < n; i++) { var p = prims[P[i][0]], e = P[i][1], Q = M[p.skin], x = p.v[3 * e], y = p.v[3 * e + 1], z = p.v[3 * e + 2]; for (var c = 0; c < 4; c++) { var w = p.w[4 * e + c]; if (!w) continue; var m = Q[p.j[4 * e + c]]; X[3 * i] += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); X[3 * i + 1] += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); X[3 * i + 2] += w * (m[2] * x + m[6] * y + m[10] * z + m[14]); if (p.n) { var a = p.n[3 * e], b = p.n[3 * e + 1], d = p.n[3 * e + 2]; N[3 * i] += w * (m[0] * a + m[4] * b + m[8] * d); N[3 * i + 1] += w * (m[1] * a + m[5] * b + m[9] * d); N[3 * i + 2] += w * (m[2] * a + m[6] * b + m[10] * d); } } }
        return { X: X, N: N, W: W };
      }
      var rest = placed(null), lo = 1e9, hi = -1e9, i, e; for (i = 1; i < rest.X.length; i += 3) { lo = Math.min(lo, rest.X[i]); hi = Math.max(hi, rest.X[i]); } var H = hi - lo, floor = Math.abs(lo) < 0.03 * H ? 0 : lo;
      for (i = 0; i < P.length; i++) { var p = prims[P[i][0]], k = 0; e = P[i][1]; for (var c = 1; c < 4; c++) if (p.w[4 * e + c] > p.w[4 * e + k]) k = c; strong.push(skins[p.skin].joints[p.j[4 * e + k]]); }
      function folded(q) { var l = [], X = q.X, N = q.N; tris.forEach(function (t, ti) { var a = 3 * t[0], b = 3 * t[1], c = 3 * t[2], ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) l.push(ti); }); return l; }
      var was = {}; if (prims[0].n) folded(rest).forEach(function (t) { was[t] = true; });

      // feet: what of the skin is lowest at rest, by the bones that carry it; a foot and its toes are one
      var low = {}; for (i = 0; i < P.length; i++) if (rest.X[3 * i + 1] < lo + 0.035 * H) (low[strong[i]] = low[strong[i]] || []).push(i);
      var feet = []; Object.keys(low).map(Number).forEach(function (q) { var a = q, r = q; while (nodes[a].parent >= 0) { a = nodes[a].parent; if (low[a]) r = a; } var f = feet.filter(function (x) { return x.top === r; })[0]; if (!f) feet.push(f = { top: r, name: nodes[r].name, at: [] }); f.at = f.at.concat(low[q]); if (!(low[q].length <= f.most)) { f.most = low[q].length; f.name = nodes[q].name; } }); var body = {}; feet = feet.filter(function (f) { return f.at.length > 2; }); if (feet.length === 1 || Math.abs(lo) > 0.08 * H) body.single = true;      // (it stands on nothing, or on one thing: it slides, hops or hangs in the air)
      // corners shared by two bones: where the skin bends
      var bends = {}; for (i = 0; i < P.length; i++) { p = prims[P[i][0]]; e = P[i][1]; for (c = 0; c < 4; c++) { var w = p.w[4 * e + c]; if (w < 0.3 || w > 0.7) continue; var q = skins[p.skin].joints[p.j[4 * e + c]], par = nodes[q].parent; for (k = 0; k < 4; k++) if (k !== c && p.w[4 * e + k] >= 0.25 && skins[p.skin].joints[p.j[4 * e + k]] === par) (bends[q] = bends[q] || []).push(i); } }
      var knees = []; nodes.forEach(function (nd, i) { var s = word(nd.name); if (/(^|[^a-z])(lower_?leg|leg|calf|shin|knee)([^a-z]|$)/.test(s) && nd.parent >= 0 && /(up_?leg|upper_?leg|thigh)/.test(word(nodes[nd.parent].name)) && nd.children && nd.children.length) knees.push({ i: i, up: nd.parent, end: nd.children[0], name: nd.name }); });
      R.model = { height: H, floor: floor, bones: skins[0].joints.length, faces: faces, corners: corners, feet: feet.map(function (f) { return f.name; }), folded: Object.keys(was).length * every, looked: every === 1 ? 'all' : 'every ' + every + 'th face' };
      if (Object.keys(was).length > 0.01 * tris.length) say(R.problems, 'note', 'the rest pose', Object.keys(was).length * every + ' faces are turned inside out already at rest.', 'They were left out of what follows.');

      j.animations.forEach(function (an, ci) {
        var name = an.name || 'clip ' + (ci + 1); if (o.clips && o.clips.indexOf(name) < 0) return; var T = G.clipLength(g, ci), C = { name: name, seconds: T, problems: [] }, W = name, L = C.problems, i, k; R.clips.push(C); if (!(T > 0)) { say(L, 'note', W, 'It holds one pose only.', ''); return; }
        // looked at as finely as it was written, and no finer than sixty a second
        var keys = 0; an.samplers.forEach(function (s) { keys = Math.max(keys, j.accessors[s.input].count); }); var M = Math.max(12, Math.min(keys > 8 ? keys - 1 : 60, Math.ceil(60 * T), 240)), F = [], n = P.length; for (i = 0; i <= M; i++) F.push(placed(G.sample(g, ci, T * i / M))); var dt = T / M, ex = an.extras || {};
        // ---- does it close?
        var gap = 0, where = 0, d; for (i = 0; i < n; i++) { d = Math.hypot(F[0].X[3 * i] - F[M].X[3 * i], F[0].X[3 * i + 1] - F[M].X[3 * i + 1], F[0].X[3 * i + 2] - F[M].X[3 * i + 2]); if (d > gap) { gap = d; where = strong[i]; } } C.loop = o.loop && o.loop[name] != null ? !!o.loop[name] : ex.loop != null ? !!ex.loop : gap < 0.004 * H || LOOPS.test(name) && gap < 0.25 * H; C.sure = ex.loop != null || !!(o.loop && o.loop[name] != null);
        var jerk = [], per = []; for (i = 1; i < M + (C.loop ? 1 : 0); i++) { var a = F[i - 1], b = F[i], z = i < M ? F[i + 1] : null, m = 0, mq = 0; for (k = 0; k < n; k += 3) { var q0 = 0; for (e = 0; e < 3; e++) { var x = 3 * k + e, v0 = b.X[x] - a.X[x], v1 = z ? z.X[x] - b.X[x] : F[1].X[x] - F[0].X[x]; q0 += (v1 - v0) * (v1 - v0); } if (q0 > m) { m = q0; mq = k; } } jerk.push(Math.sqrt(m) / dt); per.push(mq); }
        var inside = jerk.slice(0, M - 1).sort(function (a, b) { return a - b; }), usual = inside[Math.floor(0.9 * (inside.length - 1))] || 0; C.seam = { gap: gap, jolt: C.loop ? jerk[M - 1] : null, usual: usual };
        if (C.loop && gap > 0.004 * H) say(L, 'warning', W, 'The loop does not close: the end is ' + cm(gap) + ' from the beginning (' + nodes[where].name + ').', 'The pose at 1 has to be the pose at 0. In a recipe, leave the key at 1 out.');
        else if (C.loop && jerk[M - 1] > 2.5 * usual && jerk[M - 1] > 0.5 * Math.sqrt(H)) say(L, 'warning', W, 'It closes in place but not in speed: a jolt of ' + jerk[M - 1].toFixed(1) + ' m/s where it starts again (' + nodes[strong[per[M - 1]]].name + '); elsewhere up to ' + usual.toFixed(1) + ' m/s.', 'Movement should come into the end as fast as it goes out of the beginning: use whole waves, or looping keys.');
        // ---- something that jumps
        var most = 0, mi = 0; for (i = 0; i < M; i++) skins[prims[0].skin].joints.forEach(function (q) { var A = F[i].W[q], B = F[i + 1].W[q], t = 0; for (var c = 0; c < 3; c++) { var u = [A[4 * c], A[4 * c + 1], A[4 * c + 2]], v = [B[4 * c], B[4 * c + 1], B[4 * c + 2]]; t += dot(unit(u), unit(v)); } var ang = Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180 / Math.PI; if (ang > most) { most = ang; mi = i; C.jump = { degrees: ang, bone: nodes[q].name, at: (i + 0.5) / M }; } });
        if (most > 60 && most / dt > 1500) say(L, 'warning', W, C.jump.bone + ' turns by ' + Math.round(most) + ' degrees from one key to the next at ' + C.jump.at.toFixed(2) + '.', 'It flips over. Mostly two poses that are more than half a turn apart, or a hand that passes close by the shoulder: put a pose between them.');
        // ---- feet: how the part that is lowest moves over the ground, against the one speed that fits best
        var down = [], tol = 0.005 * H; if (feet.length && !body.single) feet.forEach(function (f, fi) { for (i = 0; i < M; i++) { var b = -1, y = 1e9, A = F[i].X, B = F[i + 1].X; f.at.forEach(function (v) { var h = Math.max(A[3 * v + 1], B[3 * v + 1]); if (h < y) { y = h; b = v; } }); if (y < floor + tol) down.push([fi, i, (B[3 * b] - A[3 * b]) / dt, (B[3 * b + 2] - A[3 * b + 2]) / dt, y]); } });
        var gx = median(down.map(function (q) { return q[2]; })), gz = median(down.map(function (q) { return q[3]; })); if (Math.hypot(gx, gz) < 0.12 * Math.sqrt(H)) gx = gz = 0; if (ex.speed != null) { gx = 0; gz = -ex.speed; } C.speed = Math.hypot(gx, gz);
        // a foot that is brought forward close above the ground is not down on it
        if (C.speed) down = down.filter(function (q) { return -((q[2] - gx) * gx + (q[3] - gz) * gz) / C.speed < Math.max(0.5, 0.8 * C.speed); });
        C.feet = body.single ? [] : feet.map(function (f, fi) { var l = down.filter(function (q) { return q[0] === fi; }), s = 0, worst = 0, at = 0, last = -9, run = [0, 0], far = 0; l.forEach(function (q) { if (q[1] !== last + 1) run = [0, 0]; last = q[1]; run[0] += (q[2] - gx) * dt; run[1] += (q[3] - gz) * dt; s = Math.hypot(run[0], run[1]); if (s > worst) { worst = s; at = q[1] / M; } far = Math.max(far, floor - q[4]); }); return { name: f.name, down: l.length / M, slide: worst, at: at }; });
        var sl = C.feet.filter(function (f) { return f.slide > 0.025 * H; }).sort(function (a, b) { return b.slide - a.slide; }); if (sl.length) say(L, 'warning', W, (sl.length === 1 ? 'A foot slides' : sl.length + ' feet slide') + ' while down: ' + sl.slice(0, 3).map(function (f) { return f.name + ' ' + cm(f.slide); }).join(', ') + (C.speed ? ', with the ground going by at ' + C.speed.toFixed(2) + ' m/s' : '') + '.', 'A foot on the ground keeps its place, or goes back at one steady speed in a walk made in place. In a recipe feet stay by themselves; "steps" makes a gait that does not slide.');
        if (C.feet.length && !down.length && C.loop && LOOPS.test(name) && !/hover|fly|flap|swim/i.test(name)) say(L, 'note', W, 'No foot ever comes down to the ground.', '');
        // ---- through the floor
        var deep = 0; for (i = 0; i <= M; i++) for (k = 0; k < n; k++) { var h1 = floor - F[i].X[3 * k + 1]; if (h1 > deep) { deep = h1; C.floor = { deep: h1, at: i / M, bone: nodes[strong[k]].name }; } } if (floor === 0 && deep > 0.012 * H) say(L, 'warning', W, C.floor.bone + ' goes ' + cm(deep) + ' into the ground at ' + C.floor.at.toFixed(2) + '.', 'Raise it there, or lower the hips less.');
        // ---- skin: turned inside out, and thinned
        if (prims[0].n) { var worst = [], wi = 0; for (i = 0; i <= M; i++) { var l = folded(F[i]).filter(function (t) { return !was[t]; }); if (l.length > worst.length) { worst = l; wi = i; } } var by = {}; worst.forEach(function (t) { var q = strong[tris[t][0]]; by[q] = (by[q] || 0) + 1; }); var tops = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 2).map(function (q) { return nodes[q].name; }); C.folds = { share: worst.length / tris.length, faces: worst.length * every, at: wi / M, bones: tops }; if (C.folds.share > 0.006) say(L, 'warning', W, 'The skin folds over itself at ' + tops.join(' and ') + ': ' + C.folds.faces + ' faces (' + (100 * C.folds.share).toFixed(1) + '%) at ' + C.folds.at.toFixed(2) + '.', 'Bend less there, or share the skin over a longer stretch ("soft" in a recipe), or give it more faces.'); }
        C.thin = null; Object.keys(bends).forEach(function (q) { var l = bends[q]; if (l.length < 6) return; var r0 = l.map(function (v) { return len(sub([rest.X[3 * v], rest.X[3 * v + 1], rest.X[3 * v + 2]], [rest.W[q][12], rest.W[q][13], rest.W[q][14]])); }); for (i = 0; i <= M; i++) { var s = 0; l.forEach(function (v, e) { s += len(sub([F[i].X[3 * v], F[i].X[3 * v + 1], F[i].X[3 * v + 2]], [F[i].W[q][12], F[i].W[q][13], F[i].W[q][14]])) / Math.max(r0[e], 1e-6); }); s /= l.length; if (!C.thin || s < C.thin.to) C.thin = { to: s, bone: nodes[q].name, at: i / M }; } });
        if (C.thin && C.thin.to < 0.66) {      // wrung or squeezed? how much of the joint's turn is about the bone's own length
          var tq = nodes.findIndex(function (x) { return x.name === C.thin.bone; }), F1 = F[Math.round(C.thin.at * M)], up = nodes[tq].parent, D1 = G.mul(F1.W[tq], G.inv(rest.W[tq])), D0 = G.mul(F1.W[up], G.inv(rest.W[up])), rq = G.quat(G.mul(G.inv(D0), D1)), kid = (nodes[tq].children || [])[0], ax = kid == null ? [0, 1, 0] : unit(sub([rest.W[kid][12], rest.W[kid][13], rest.W[kid][14]], [rest.W[tq][12], rest.W[tq][13], rest.W[tq][14]])), all = 2 * Math.acos(Math.min(1, Math.abs(rq[3]))) * 180 / Math.PI, own = 2 * Math.atan2(Math.abs(rq[0] * ax[0] + rq[1] * ax[1] + rq[2] * ax[2]), Math.abs(rq[3])) * 180 / Math.PI; C.thin.turned = all; C.thin.wrung = own;
          if (own > 70) say(L, 'warning', W, 'The skin at ' + C.thin.bone + ' is wrung to ' + Math.round(100 * C.thin.to) + '% of its thickness at ' + C.thin.at.toFixed(2) + ': the bone is turned ' + Math.round(own) + ' degrees about its own length.', 'Share the turn with the bone before it, or turn less.');
          else if (C.thin.to < 0.55) say(L, 'warning', W, 'The skin at ' + C.thin.bone + ' is squeezed to ' + Math.round(100 * C.thin.to) + '% of its thickness at ' + C.thin.at.toFixed(2) + ': the joint is bent by ' + Math.round(all) + ' degrees.', 'Bend it less, or reach for something a little further away.');
        }
        // ---- knees
        C.knees = knees.map(function (q) { var most = 0, at = 0; for (i = 0; i <= M; i++) { var U = F[i].W[q.up], U0 = rest.W[q.up], K = F[i].W[q.i], E = F[i].W[q.end], up = unit(sub([K[12], K[13], K[14]], [U[12], U[13], U[14]])), dn = unit(sub([E[12], E[13], E[14]], [K[12], K[13], K[14]])), D = G.mul(U, G.inv(U0)), fr = unit(off(unit([D[8], D[9], D[10]]), up)), f = Math.asin(Math.max(-1, Math.min(1, dot(dn, fr)))) * 180 / Math.PI; if (f > most) { most = f; at = i / M; } } return { name: q.name, forward: most, at: at }; });
        var bad = C.knees.filter(function (q) { return q.forward > 14; }); if (bad.length) say(L, 'warning', W, bad.map(function (q) { return q.name; }).join(' and ') + ': the knee bends ' + Math.round(bad[0].forward) + ' degrees the wrong way at ' + bad[0].at.toFixed(2) + '.', 'A knee closes backwards: "bend" with a positive number does that; or say where the foot goes with "step" and leave the leg to be worked out.');
        R.problems = R.problems.concat(L);
      });
      return R;
    };
  };
});
