// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* What hangs from a model and has bones of its own: hair, a scarf, the ends of a sash, a tail on somebody who is not an
   animal. Each link is a small weight on a stick: it falls, the air holds it back, it wants to keep the shape it was made
   in, and it stays outside the body. js/model.js finds such chains by their names (Scarf_1, Scarf_2 ...; or hair, skirt,
   cape, tail and the like, numbered) and calls this for every pose.

   var T = Trail.rig(nodes, order, p0, taken, solid)     the chains: nodes [{ name, parent, children }], p0 their places at rest,
                                                         taken(i): whether something else moves the bone; solid: bones [from, to] that they stay clear of
   Trail.step(T, state, moves, dt, air)                  moves { q, t } of all nodes gets the turns of the chains' bones; state: {} at first
   Trail.round(T, list, dt, air)                         the same for the moves of a loop, so that its end leads into its beginning

   The axes are the character's: x forward, y up. Lengths in its metres. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioTrail = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function add(a, b, k) { k = k == null ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a, or) { var l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : or; }
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function turn(q, v) { var t = cross(q, v); t = [2 * t[0], 2 * t[1], 2 * t[2]]; return add(add(v, t, q[3]), cross(q, t)); }
  function between(a, b) { var c = cross(a, b), w = 1 + dot(a, b), l; if (w < 1e-6) { c = unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]), [0, 0, 1]); return [c[0], c[1], c[2], 0]; } l = Math.sqrt(dot(c, c) + w * w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
  function nearest(p, a, b) { var d = sub(b, a), l = dot(d, d), t = l > 0 ? dot(sub(p, a), d) / l : 0; return add(a, d, t < 0 ? 0 : t > 1 ? 1 : t); }
  var LINK = /^(.*?[A-Za-z])[\s_.\-]*0*(\d+)$/, WORDS = /hair|scarf|skirt|cape|cloak|coat|tail|ribbon|braid|sash|cloth|strap|feeler|antenna|ear|tassel|beard|mane|robe|tie|rope|chain|veil|hood/i, NOT = /twist|roll|ik|end$|nub|target|pole|socket|attach|finger|thumb|index|middle|ring|pinky|spine|neck|toe|eye|jaw/i;

  // these have a shape of their own that they come back to; cloth and long hair have none
  var FIRM = /ear|hood|mane|antenna|feeler|tail|beard|horn|tassel/i;
  function rig(nodes, order, p0, taken, solid, high) {
    var list = [], used = {};
    order.forEach(function (i) {
      if (used[i] || taken(i) || nodes[i].parent < 0) return; var m = LINK.exec(nodes[i].name), own = m && /_1$/.test(nodes[i].name); if (!m || NOT.test(nodes[i].name) || !own && !WORDS.test(m[1])) return; var up = nodes[i].parent; if (used[up]) return;
      var c = [i], q = i; for (;;) { var k = (nodes[q].children || []).filter(function (e) { var n = LINK.exec(nodes[e].name); return n && n[1] === m[1] && !taken(e) && !NOT.test(nodes[e].name); })[0]; if (k == null) break; c.push(k); q = k; } if (c.length < 2) return; c.forEach(function (e) { used[e] = true; });
      var end = (nodes[q].children || [])[0], P = c.map(function (e) { return p0[e]; }); P.push(end != null && len(sub(p0[end], p0[q])) > 1e-4 ? p0[end] : add(p0[q], sub(p0[q], p0[nodes[q].parent]))); if (len(sub(P[1], P[0])) < 1e-5) return;
      var L = { bones: c, up: up, name: m[1], d: [], l: [], clear: [], firm: FIRM.test(m[1]) ? 7 : 1 }; c.forEach(function (e, k) { var d = sub(P[k + 1], P[k]); L.l.push(Math.max(len(d), 1e-4)); L.d.push(unit(d, [0, -1, 0])); L.clear.push(solid.map(function (s) { return Math.min(0.92 * len(sub(P[k + 1], nearest(P[k + 1], p0[s[0]], p0[s[1]]))), 0.13 * high); })); }); list.push(L);
    });
    // whatever else hangs from the links goes with them
    var rest = []; order.forEach(function (i) { var q = nodes[i].parent; if (!used[i] && q >= 0 && (used[q] || rest.some(function (r) { return r[0] === q; }))) rest.push([i, q, sub(p0[i], p0[q])]); });
    return { chains: list, solid: solid, rest: rest };
  }
  var DT = 1 / 90, G = 9.81;
  /* one small step. from, to: where the bones that matter were and are, share: how far between the two */
  function small(T, L, s, anchor, Q, dt, air, body) {
    var P = s.p, V = s.v, prev = anchor, up = Q, n = P.length, k, e;
    for (k = 0; k < n; k++) {
      var d = turn(up, L.d[k]), stiff = 26 * L.firm * (1 - 0.45 * k / n), rel = sub(V[k], air), sp = len(rel), a = add([0, -G, 0], rel, -((L.firm > 1 ? 7 : 1.5) + 0.55 * sp)), want = add(prev, d, L.l[k]);
      a = add(a, sub(want, P[k]), stiff * 1.0 / (0.25 + L.l[k])); V[k] = add(V[k], a, dt); var np = add(P[k], V[k], dt), u = unit(sub(np, prev), d);
      // no link folds back further than a hand's breadth would, and none goes into the body
      var c = dot(u, d); if (c < -0.2) u = unit(add(sub(u, [d[0] * c, d[1] * c, d[2] * c]), d, -0.2), d); np = add(prev, u, L.l[k]);
      for (e = 0; e < body.length; e++) { var q = nearest(np, body[e][0], body[e][1]), o = sub(np, q), r = len(o), min = L.clear[k][e]; if (r < min) { np = add(q, unit(o, [-1, 0, 0]), min); np = add(prev, unit(sub(np, prev), d), L.l[k]); } }
      var nv = [(np[0] - P[k][0]) / dt, (np[1] - P[k][1]) / dt, (np[2] - P[k][2]) / dt], sv = len(nv); if (sv > 12) nv = [nv[0] * 12 / sv, nv[1] * 12 / sv, nv[2] * 12 / sv]; V[k] = nv; P[k] = np; up = qmul(between(turn(up, L.d[k]), unit(sub(np, prev), d)), up); prev = np;
    }
  }
  function mixq(a, b, k) { var s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, o = [0, 1, 2, 3].map(function (i) { return a[i] * (1 - k) + s * b[i] * k; }), l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]) || 1; return [o[0] / l, o[1] / l, o[2] / l, o[3] / l]; }
  function step(T, S, mv, dt, air) {
    if (!T.chains.length) return mv; air = air || [0, 0, 0]; var body = T.solid.map(function (s) { return [mv.t[s[0]], mv.t[s[1]]]; }); S.c = S.c || [];
    T.chains.forEach(function (L, ci) {
      var s = S.c[ci], A = mv.t[L.up], Q = mv.q[L.up], J = mv.t[L.bones[0]], k;
      if (!s) { s = S.c[ci] = { p: [], v: [], j: J, q: Q, b: body }; var a = J; L.d.forEach(function (d, k) { a = add(a, turn(Q, d), L.l[k]); s.p.push(a); s.v.push([0, 0, 0]); }); }
      var jump = sub(J, s.j); if (len(jump) > 1.2) { s.p = s.p.map(function (p) { return add(p, jump); }); s.j = J; s.b = body; }
      if (dt > 0) { var n = Math.min(12, Math.max(1, Math.round(dt / DT))), h = Math.min(dt, 12 * DT) / n; for (var i = 1; i <= n; i++) { var u = i / n; small(T, L, s, add(s.j, sub(J, s.j), u), mixq(s.q, Q, u), h, air, body.map(function (b, e) { return [add(s.b[e][0], sub(b[0], s.b[e][0]), u), add(s.b[e][1], sub(b[1], s.b[e][1]), u)]; })); } }
      s.j = J; s.q = Q; s.b = body; var prev = J, up = Q; L.bones.forEach(function (b, k) { up = qmul(between(turn(up, L.d[k]), unit(sub(s.p[k], prev), turn(up, L.d[k]))), up); mv.q[b] = up; mv.t[b] = prev; prev = s.p[k]; });
    });
    T.rest.forEach(function (r) { mv.q[r[0]] = mv.q[r[1]]; mv.t[r[0]] = add(mv.t[r[1]], turn(mv.q[r[1]], r[2])); }); return mv;
  }
  function round(T, list, dt, air) { if (!T.chains.length) return list; var S = {}, turns = Math.max(2, Math.ceil(3 / (dt * list.length))), i, k; for (k = 0; k < turns; k++) for (i = 0; i < list.length; i++) step(T, S, list[i], dt, air); return list; }
  return { rig: rig, step: step, round: round };
});
