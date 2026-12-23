// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Finger bones for models whose hands have none. Rigs made by services such as Meshy end at the wrist: the fingers are
   there in the shape but cannot close on anything. Here they are found on the hand's own surface, given bones, and the
   hand's hold on its corners is shared out between them.

   Fingers = ClioFingers(ClioGlb)
   Fingers.add(g, hands, rest)     g: what ClioGlb.read gives; hands: [{ side: 'Right' | 'Left', hand: node }]; rest: each
                             node's matrix at rest. Returns { bytes, made: [{ side, fingers, how }] }, a .glb with the new
                             bones, or null where no hand has fingers to find.
   js/model.js calls it for a model that needs it (Models.open(bytes, { fingers: false }) leaves the hands as they are).

   How: over the surface of a hand, how far each corner is from the wrist, measured along the edges. The places that
   are further than all around them are fingertips; how far one has to go back before two of them join says how much of a
   finger each is. The one that joins first of all, from the side, is the thumb. Where fingers are modelled as one piece
   (a glove, a mitten) the block is parted by its width. The joints then lie along the middle of each finger, at the
   places anatomy has them: a finger's three parts are as 45 : 26 : 21 (Buryanov and Kotiuk 2010, see notes/life-and-models.md). */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioFingers = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function off(a, d) { return sub(a, mul(d, dot(a, d))); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  var NAMES = ['Index', 'Middle', 'Ring', 'Pinky'], LONG = [0.93, 1, 0.95, 0.80];
  // how far back from its tip each joint of a finger lies, in lengths of the hand (wrist to the longest tip)
  var ROOT = 0.53, MID = 0.274, END = 0.123, THUMB = [0.31, 0.155];
  var COMP = { 5121: ['Uint8', 1, 255], 5123: ['Uint16', 2, 65535], 5125: ['Uint32', 4, 1], 5126: ['Float32', 4, 1] };

  /* The hand's surface: its corners in the world at rest, those in one place made one; how much of each is the hand's. */
  function surface(G, g, rest, hand) {
    var P = [], own = [], tris = [], key = {}, uses = [];
    g.nodes.forEach(function (nd) {
      if (nd.mesh == null || nd.skin == null) return;
      var s = g.json.skins[nd.skin], e = s.joints.indexOf(hand); if (e < 0) return;
      var ibm = g.array(s.inverseBindMatrices), J = G.mul(rest[hand], Array.prototype.slice.call(ibm, 16 * e, 16 * e + 16));
      g.json.meshes[nd.mesh].primitives.forEach(function (pr) {
        var at = pr.attributes; if (at.JOINTS_0 == null || at.WEIGHTS_0 == null || (pr.mode != null && pr.mode !== 4)) return;
        var v = g.array(at.POSITION), jo = g.array(at.JOINTS_0), we = g.array(at.WEIGHTS_0), ix = pr.indices != null ? g.array(pr.indices) : null, n = v.length / 3, id = new Int32Array(n).fill(-1), i, q, t;
        for (i = 0; i < n; i++) {
          var h = 0; for (q = 0; q < 4; q++) if (jo[4 * i + q] === e) h += we[4 * i + q]; if (h < 0.02) continue;
          var p = G.apply(J, [v[3 * i], v[3 * i + 1], v[3 * i + 2]]), k = p.map(function (x) { return Math.round(x * 2e4); }).join();
          if (key[k] == null) { key[k] = P.length; P.push(p); own.push(h); } id[i] = key[k];
        }
        for (t = 0; t < (ix ? ix.length : n); t += 3) { var a = id[ix ? ix[t] : t], b = id[ix ? ix[t + 1] : t + 1], c = id[ix ? ix[t + 2] : t + 2]; if (a >= 0 && b >= 0 && c >= 0 && a !== b && b !== c && a !== c) tris.push([a, b, c]); }
        uses.push({ skin: nd.skin, joint: e, ja: at.JOINTS_0, wa: at.WEIGHTS_0, id: id });
      });
    });
    return { P: P, own: own, tris: tris, uses: uses };
  }

  /* The tips: corners further from the wrist, along the surface, than all around them. */
  function tips(P, own, tris, wrist) {
    var n = P.length, N = P.map(function () { return []; }), mid = [0, 0, 0], tot = 0, i;
    tris.forEach(function (t) { for (var q = 0; q < 3; q++) { var x = t[q], y = t[(q + 1) % 3], d = len(sub(P[x], P[y])); N[x].push([y, d]); N[y].push([x, d]); } });
    for (i = 0; i < n; i++) if (own[i] > 0.5) { mid = add(mid, P[i]); tot++; } if (tot < 40) return null;
    var along = unit(sub(mul(mid, 1 / tot), wrist)), H = 0; for (i = 0; i < n; i++) if (own[i] > 0.5) H = Math.max(H, dot(sub(P[i], wrist), along));
    var D = P.map(function (p, i) { var s = dot(sub(p, wrist), along); return own[i] > 0.3 && s < 0.12 * H ? s : own[i] > 0.3 ? 1e9 : 2e9; }), Q = [];
    for (i = 0; i < n; i++) if (D[i] < 1e8) Q.push(i);
    for (i = 0; i < Q.length; i++) N[Q[i]].forEach(function (e) { if (D[e[0]] < 1.5e9 && D[Q[i]] + e[1] < D[e[0]] - 1e-9 * H) { D[e[0]] = D[Q[i]] + e[1]; Q.push(e[0]); } });
    var order = []; for (i = 0; i < n; i++) if (D[i] < 1e8) order.push(i); order.sort(function (x, y) { return D[y] - D[x] || x - y; });
    // from the furthest inwards: where two parts meet, the nearer tip ends
    var up = {}, found = [];
    function find(x) { while (up[x] !== x) x = up[x]; return x; }
    order.forEach(function (x) {
      var r = null; up[x] = x;
      N[x].forEach(function (e) {
        var y = e[0]; if (up[y] == null || y === x) return; var q = find(y); if (r === null) { r = q; up[x] = q; return; } if (q === r) return;
        var hi = D[q] > D[r] ? q : r, lo = hi === q ? r : q; if (D[lo] - D[x] > 0.02 * H) found.push({ v: lo, D: D[lo], join: D[x] }); up[lo] = hi; r = hi;
      });
    });
    order.forEach(function (x) { if (up[x] === x && D[x] > 0.6 * H) found.push({ v: x, D: D[x], join: 0 }); });
    found.sort(function (a, b) { return b.D - b.join - (a.D - a.join); });
    return { along: along, H: H, D: D, N: N, found: found };
  }

  function plan(S, wrist) {
    var P = S.P, T = tips(P, S.own, S.tris, wrist), i; if (!T || !T.found.length) return null;
    var H = T.H, a0 = T.along, D = T.D, top = T.found[0], P0 = P[top.v];
    // the thumb: a tip well short of the furthest one, joined on far back, and away from the others
    var thumb = null; T.found.slice(1).forEach(function (t) { if (t.D < 0.9 * top.D && t.join < 0.75 * top.D && t.D - t.join > 0.09 * H && len(sub(P[t.v], P0)) > 0.25 * H && (!thumb || t.join < thumb.join)) thumb = t; });
    // the corners on the thumb: those that hang together with its tip beyond where it joins on
    var on = new Uint8Array(P.length); if (thumb) { var st = [thumb.v]; on[thumb.v] = 1; while (st.length) { var x = st.pop(); T.N[x].forEach(function (e) { if (!on[e[0]] && D[e[0]] < 1e8 && D[e[0]] > thumb.join + 1e-9 * H) { on[e[0]] = 1; st.push(e[0]); } }); } }
    /* points spread over the surface, so that a coarse hand has enough of them to measure by: [place, on the thumb] */
    var pts = []; S.tris.forEach(function (t) { var a = P[t[0]], b = P[t[1]], c = P[t[2]], th = on[t[0]] + on[t[1]] + on[t[2]] > 1, m = clamp(Math.ceil(Math.max(len(sub(a, b)), len(sub(b, c)), len(sub(a, c))) / (0.02 * H)), 1, 12), u, v; for (u = 0; u < m; u++) for (v = 0; u + v < m; v++) { var ku = (u + 1 / 3) / m, kv = (v + 1 / 3) / m; pts.push([add(add(mul(a, 1 - ku - kv), mul(b, ku)), mul(c, kv)), th]); } });
    var far = pts.filter(function (p) { return !p[1] && dot(sub(p[0], wrist), a0) > 0.6 * H; }); if (far.length < 12) return null;
    // the way the fingers lie side by side: the widest across the block
    var c = mul(far.reduce(function (s, p) { return add(s, p[0]); }, [0, 0, 0]), 1 / far.length), e1 = unit(Math.abs(a0[1]) < 0.9 ? cross(a0, [0, 1, 0]) : cross(a0, [1, 0, 0])), e2 = cross(a0, e1), xx = 0, yy = 0, xy = 0;
    far.forEach(function (p) { var q = sub(p[0], c), x = dot(q, e1), y = dot(q, e2); xx += x * x; yy += y * y; xy += x * y; });
    var an = 0.5 * Math.atan2(2 * xy, xx - yy), out = add(mul(e1, Math.cos(an)), mul(e2, Math.sin(an)));
    var tt = thumb ? P[thumb.v] : null; if (tt && dot(sub(tt, c), out) < 0) out = mul(out, -1);
    var lats = far.map(function (p) { return dot(sub(p[0], c), out); }).sort(function (x, y) { return x - y; }), lo = lats[Math.floor(0.01 * lats.length)], hi = lats[Math.floor(0.99 * lats.length)], wide = hi - lo;
    // the palm is on the side the thumb is on, or the side the fingers bend to
    var palm = unit(cross(out, a0)), bend = dot(sub(P0, c), palm), ps = tt ? dot(sub(tt, c), palm) : bend; if (ps < 0) palm = mul(palm, -1);
    var fs = T.found.filter(function (t) { return t !== thumb && dot(sub(P[t.v], wrist), a0) > 0.6 * H; }), how, n = fs.length, F;
    if (n >= 4) { fs = fs.slice(0, 4); how = 'found'; } else if (wide > 0.30 * H) { fs = null; n = 4; how = 'one block, parted by its width'; } else { fs = [top]; how = 'a mitten'; }
    if (fs) fs.sort(function (x, y) { return dot(sub(P[y.v], P[x.v]), out); });
    function at(name, tip, lat0, latR, L, js, end) {          // a finger's joints: the middle of what is there, that far back from its tip
      var bones = js.map(function (s) {
        var best = null, w = 0.035 * H, k; for (k = 0; k < 4 && !best; k++, w *= 1.5) {
          var q = pts.filter(function (p) { var b = dot(sub(tip, p[0]), a0), l = dot(sub(p[0], c), out), m = lat0 + (latR - lat0) * clamp(b / (ROOT * H), 0, 1); return !p[1] && Math.abs(b - s * L * H) < w && Math.abs(l - m) < end; });
          if (q.length > 5) { var lp = q.map(function (p) { return dot(sub(p[0], c), palm); }), mn = Math.min.apply(null, lp), mx = Math.max.apply(null, lp), g0 = mul(q.reduce(function (s0, p) { return add(s0, p[0]); }, [0, 0, 0]), 1 / q.length); best = add(g0, mul(palm, 0.5 * (mn + mx) - dot(sub(g0, c), palm))); }
        }
        var m1 = lat0 + (latR - lat0) * clamp(s * L / ROOT, 0, 1), p1 = best || sub(tip, mul(a0, s * L * H)); return add(p1, mul(out, m1 - dot(sub(p1, c), out)));
      });
      return { name: name, tip: tip, bones: bones };
    }
    var box = 0.5 * wide, cl = 0.5 * (lo + hi);
    if (fs && fs.length === 1) F = [at('Middle', P0, cl, cl, 1, [ROOT, MID], box)];
    else F = NAMES.map(function (nm, e) {
      var even = hi - wide * (e + 0.5) / 4, tp, l; if (fs) { tp = P[fs[e].v]; l = 0.5 * (dot(sub(tp, c), out) + even); }
      else { l = even; var b = -1e9; far.forEach(function (p) { var s = dot(sub(p[0], wrist), a0); if (Math.abs(dot(sub(p[0], c), out) - even) < wide / 9 && s > b) { b = s; tp = p[0]; } }); if (!tp) tp = P0; }
      return at(nm, tp, l, cl + 0.92 * (even - cl), LONG[e], [ROOT, MID, END], wide / 7);
    });
    if (tt) {
      // the thumb: its two free joints along its middle, and the root by the wrist, on its side
      var tm = pts.filter(function (p) { return p[1]; }), tc = mul(tm.reduce(function (s, p) { return add(s, p[0]); }, [0, 0, 0]), 1 / Math.max(tm.length, 1)), ta = unit(sub(tt, tc)), tb = THUMB.map(function (s) { var q = tm.filter(function (p) { return Math.abs(dot(sub(tt, p[0]), ta) - s * H) < 0.05 * H; }); return q.length > 5 ? mul(q.reduce(function (s0, p) { return add(s0, p[0]); }, [0, 0, 0]), 1 / q.length) : sub(tt, mul(ta, s * H)); });
      if (dot(sub(tb[1], tb[0]), ta) < 0.05 * H) tb[0] = sub(tt, mul(ta, THUMB[0] * H));
      F.unshift({ name: 'Thumb', tip: tt, bones: [mix(tb[0], add(wrist, mul(a0, 0.10 * H)), 0.62), tb[0], tb[1]] });
    }
    return { F: F, H: H, along: a0, out: out, palm: palm, on: on, c: c, cl: cl, wide: wide, join: thumb ? thumb.join : 0, D: D, N: T.N, how: how, thumb: !!tt };
  }

  /* How much each bone holds of each corner that is the hand's: w[corner] = [palm, bone, bone, ...], bones in the order of
     plan's fingers. Past a joint the next bone takes over within a short stretch; between fingers the nearest has it. */
  function weigh(S, L, wrist) {
    var P = S.P, H = L.H, F = L.F, first = [], n = 1, W; F.forEach(function (f) { first.push(n); n += f.bones.length; });
    var four = F.filter(function (f) { return f.name !== 'Thumb'; });
    function chain(f, p, from, soft) {                          // shares of [before, bone 1, bone 2, ...] along one finger
      var b = f.bones.concat([f.tip]), left = 1, o = [], k; for (k = 0; k < f.bones.length; k++) {
        var d0 = unit(sub(b[k], k ? b[k - 1] : from)), d1 = unit(sub(b[k + 1], b[k])), nn = unit(add(d0, d1)), t = dot(sub(p, b[k]), nn), s = smooth(-(k ? 0.045 : soft) * H, (k ? 0.045 : soft) * H, t); o.push(left * (1 - s)); left *= s;
      }
      o.push(left); return o;
    }
    W = P.map(function (p, i) {
      var w = new Float64Array(n), rest = 1, k; w[0] = 1; if (S.own[i] < 0.02) return w;
      if (L.thumb) {
        var f = F[0], c = chain(f, p, wrist, 0.06), a = f.bones[0], b = f.bones[1], ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1), far = len(sub(p, add(a, mul(ab, t)))) / H, all = L.on[i] ? 1 : 0;
        // the ball of the thumb goes with its first bone, less the further off
        if (!all) { var q = smooth(0.24, 0.07, far) * smooth(-0.06 * H, 0.10 * H, dot(sub(p, a), unit(ab))) * 0.85; c = [1 - q, q, 0, 0]; }
        for (k = 1; k < c.length; k++) { w[k] = c[k]; rest -= c[k]; }
      }
      if (!L.on[i]) {
        // which finger: by where it lies across the block, at this height
        var l = dot(sub(p, L.c), L.out), best = [], tot = 0; four.forEach(function (f, e) {
          var h = dot(sub(f.tip, p), L.along), z = clamp(h / Math.max(dot(sub(f.tip, f.bones[0]), L.along), 1e-6), 0, 1), m = dot(sub(mix(f.tip, f.bones[0], z), L.c), L.out); best.push([Math.abs(l - m), e]);
        });
        best.sort(function (x, y) { return x[0] - y[0]; });
        var gap = best.length > 1 ? (best[1][0] - best[0][0]) / (0.05 * H) : 1, k1 = 0.5 + 0.5 * clamp(gap, 0, 1);
        best.slice(0, 2).forEach(function (b, r) { var sh = r ? 1 - k1 : k1; if (sh <= 0) return; var f = four[b[1]], c = chain(f, p, wrist, 0.085), at = first[F.indexOf(f)]; for (var k = 1; k < c.length; k++) { var x = rest * sh * c[k]; w[at + k - 1] += x; tot += x; } });
        rest -= tot;
      }
      w[0] = Math.max(rest, 0); return w;
    });
    // evened out a little with the corners next to them, so that no fold is a crease (not between two fingers that only touch)
    for (var pass = 0; pass < 2; pass++) W = W.map(function (w, i) { var N = L.N[i]; if (!N.length || S.own[i] < 0.02) return w; var o = new Float64Array(n), t = 0; N.forEach(function (e) { var u = W[e[0]], s = 0, q; for (q = 0; q < n; q++) s += Math.min(w[q], u[q]); if (s < 0.25) return; for (q = 0; q < n; q++) o[q] += s * u[q]; t += s; }); if (!t) return w; for (var q = 0; q < n; q++) o[q] = 0.6 * w[q] + 0.4 * o[q] / t; return o; });
    return { W: W, first: first, n: n };
  }

  return function (G) {
    function give(g, hands, rest) {
      var json = JSON.parse(JSON.stringify(g.json, function (k, v) { return k === 'cache' ? undefined : v; })), bin = g.bin.slice(), made = [], more = [], size = bin.length;
      function put(arr) { var at = (size + 3) & ~3; more.push([at, new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)]); size = at + arr.byteLength; json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: arr.byteLength }); return json.bufferViews.length - 1; }
      var grown = {};          // skin: [joints added, their matrices]
      hands.forEach(function (h) {
        var R = rest[h.hand], wrist = [R[12], R[13], R[14]], S = surface(G, g, rest, h.hand); if (S.tris.length < 60) return;
        var L = plan(S, wrist); if (!L) return; var w = weigh(S, L, wrist), ids = [], pre = h.prefix || h.side + 'Hand', back = G.inv(R);
        var parent0 = h.hand; L.F.forEach(function (f) { var par = parent0, from = R; f.bones.concat([f.tip]).forEach(function (p, e) {
          var i = json.nodes.length, m = R.slice(); m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; var lt = G.apply(e ? G.inv(from) : back, p);
          json.nodes.push({ name: pre + f.name + (e < f.bones.length ? e + 1 : e > 2 ? 4 : '_end'), translation: lt }); (json.nodes[par].children = json.nodes[par].children || []).push(i); par = i; from = m; if (e < f.bones.length) ids.push([i, m]);
        }); });
        // the hand's own skins learn the new bones; each corner's four strongest holds are kept
        var seen = {};
        S.uses.forEach(function (u) {
          var tag = u.ja + ':' + u.wa; if (seen[tag]) return; seen[tag] = 1;
          var sk = json.skins[u.skin], gr = grown[u.skin] = grown[u.skin] || []; if (!gr[h.hand]) { gr[h.hand] = sk.joints.length; var ibm = g.array(g.json.skins[u.skin].inverseBindMatrices), M = G.mul(R, Array.prototype.slice.call(ibm, 16 * u.joint, 16 * u.joint + 16)); gr.mats = gr.mats || Array.prototype.slice.call(ibm); ids.forEach(function (q) { sk.joints.push(q[0]); gr.mats = gr.mats.concat(G.mul(G.inv(q[1]), M)); }); }
          var base = gr[h.hand], jo = g.array(u.ja), we = g.array(u.wa), n = jo.length / 4, i, q, now = grown['v' + tag] = grown['v' + tag] || { jo: Uint16Array.from(jo), we: Float32Array.from(we), ja: u.ja, wa: u.wa };
          for (i = 0; i < n; i++) {
            if (u.id[i] < 0) continue; var x = w.W[u.id[i]], own = 0, list = []; for (q = 0; q < 4; q++) { if (jo[4 * i + q] === u.joint) own += we[4 * i + q]; else if (we[4 * i + q] > 0) list.push([jo[4 * i + q], we[4 * i + q]]); }
            if (own <= 0) continue; for (q = 0; q < w.n; q++) if (x[q] > 0.004) list.push([q ? base + q - 1 : u.joint, own * x[q]]);
            list.sort(function (a, b) { return b[1] - a[1]; }); list = list.slice(0, 4); var s = list.reduce(function (s0, e) { return s0 + e[1]; }, 0);
            for (q = 0; q < 4; q++) { now.jo[4 * i + q] = list[q] ? list[q][0] : 0; now.we[4 * i + q] = list[q] ? list[q][1] / s : 0; }
          }
        });
        made.push({ side: h.side, how: L.how, thumb: L.thumb, fingers: L.F.map(function (f) { return f.name.toLowerCase(); }), length: L.H, palm: L.palm, out: L.out, along: L.along });
      });
      if (!made.length) return null;
      Object.keys(grown).forEach(function (k) {
        var v = grown[k]; if (k[0] !== 'v') { json.accessors.push({ bufferView: put(Float32Array.from(v.mats)), componentType: 5126, count: v.mats.length / 16, type: 'MAT4' }); json.skins[k].inverseBindMatrices = json.accessors.length - 1; return; }
        // in place where the file's own numbers can say it, so that the file hardly grows
        [[v.ja, v.jo], [v.wa, v.we]].forEach(function (e, isW) {
          var a = json.accessors[e[0]], bv = json.bufferViews[a.bufferView], C = COMP[a.componentType], most = 0, i; if (!isW) for (i = 0; i < e[1].length; i++) most = Math.max(most, e[1][i]);
          if (!isW && most > C[2]) { a.bufferView = put(Uint16Array.from(e[1])); a.byteOffset = 0; a.componentType = 5123; return; }
          var d = new DataView(bin.buffer, bin.byteOffset), step = bv.byteStride || 4 * C[1], o = (bv.byteOffset || 0) + (a.byteOffset || 0), n = e[1].length / 4, q;
          if (isW && C[0] !== 'Float32') for (i = 0; i < n; i++) { var sum = 0, big = 0; for (q = 0; q < 4; q++) { var r = Math.round(e[1][4 * i + q] * C[2]) / C[2]; e[1][4 * i + q] = r; sum += r; if (r > e[1][4 * i + big]) big = q; } if (sum > 0.5) e[1][4 * i + big] += 1 - sum; }      // (rounded, they still add up to one)
          for (i = 0; i < n; i++) for (q = 0; q < 4; q++) d['set' + C[0]](o + i * step + q * C[1], isW && C[0] !== 'Float32' ? Math.round(e[1][4 * i + q] * C[2]) : e[1][4 * i + q], true);
        });
      });
      var all = new Uint8Array(size); all.set(bin, 0); more.forEach(function (m) { all.set(m[1], m[0]); }); json.buffers[0].byteLength = size;
      return { bytes: G.write(json, all), made: made };
    }
    return { add: give };
  };
});
