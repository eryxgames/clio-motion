// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion and CLIo Rig - somebody else's gun in a character's hands
   A model of a weapon says nothing about how it is held: it may be a metre long or two, lie along any axis, and point either way. This
   looks at its outline from the side, as a person would: which way is thin, which way is up, at which end nothing hangs down
   (there the shot comes out), where the grip sticks down behind the trigger, whether there is a stock behind that, a magazine
   before it, and what the other hand can take hold of.

     var Thing = ClioThing, t = Thing.read(pos, idx, o);        // corners (x y z ...) and faces of the model, in its own measure
     o (all optional): like 'rifle' | 'shotgun' | 'pistol' | 'chaingun' | 'launcher'; len: metres from end to end; mass: kg; flip: the other
        end is the muzzle; muzzle: [x, y, z] the way it points; up: [x, y, z] and thin: [x, y, z] where they are not to be guessed; grip, gripLow (where his little finger is), fore: [along, up] and bores: [[along, up, right], ...] in shares of its length;
        butt, eye: how high on its rear end his shoulder is, and the line he looks along, in the same shares;
        salvo: how many barrels go off with one shot (1: one after another)
     t { like, len, scale, mass, com, grip, gripLow, fore, near, magA, magB, body, butt, eye, bores, m: [16], sure, seen, front }
        bores: where shots come out, [along, up, to the right] each: one, or as many as it has barrels
        m: from the model's own coordinates to the core's for a thing (x along it from its rear end, y up, z to its right; metres)
     ch.things[t.like] = Thing.numbers(t);                      // from then on the character holds it by its own grip, and feels its weight
   Everything it finds can be said instead. How it goes about it is in the comments; tried on five guns out of image-to-3D services
   and on the built-in ones (js/test/thing_test.js).                                                                             */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioThing = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // what each kind is by itself: its length, what a cubic metre of its outline weighs (hollow, as guns are), how far the hands are apart
  var KINDS = { pistol: { kick: 1.6, rise: 3, was: 1.0, len: 0.26, dense: 1500, least: 0.6, most: 3 }, rifle: { kick: 1.5, rise: 5, was: 4.1, len: 0.80, dense: 900, least: 2.2, most: 11, reach: 0.30 }, shotgun: { kick: 3.4, rise: 10, was: 3.7, len: 0.92, dense: 900, least: 2.5, most: 11, reach: 0.34 }, chaingun: { kick: 0.32, rise: 0.5, was: 22, len: 1.05, dense: 900, least: 8, most: 40, reach: 0.32 }, launcher: { kick: 2.2, rise: 3, was: 9, len: 0.98, dense: 500, least: 4, most: 20, reach: 0.20 } };
  var NX = 240;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : 0; }

  function read(pos, idx, o) {
    o = o || {}; var n = pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], i, k; for (i = 0; i < pos.length; i++) { k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
    var ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], up, thin, along;
    // glTF has y up, and so have the services. A gun is thinnest from side to side; lying flat, it is thinnest upwards
    if (o.thin) thin = axis(o.thin); else { thin = ext[0] < ext[2] ? 0 : 2; if (!o.up && ext[1] < 0.6 * ext[thin]) thin = 1; }
    if (o.up) up = axis(o.up); else up = thin !== 1 ? 1 : ext[0] < ext[2] ? 0 : 2; if (o.muzzle) { along = axis(o.muzzle); if (along === up) up = along === 1 ? 2 : 1; thin = 3 - along - up; } along = 3 - thin - up; var su = o.up && o.up[up] < 0 ? -1 : 1;

    // its outline from the side, in squares, 240 along it
    var L = ext[along], H = ext[up], cell = Math.max(L, H) / NX, W = Math.ceil(L / cell) + 1, V = Math.ceil(H / cell) + 1, map = new Uint8Array(W * V), near = new Float32Array(W * V).fill(1e9), far = new Float32Array(W * V).fill(-1e9);
    for (i = 0; i < idx.length; i += 3) {
      var a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2], ax = (pos[a + along] - lo[along]) / cell, ay = (pos[a + up] - lo[up]) / cell, bx = (pos[b + along] - lo[along]) / cell, by = (pos[b + up] - lo[up]) / cell, cx = (pos[c + along] - lo[along]) / cell, cy = (pos[c + up] - lo[up]) / cell, z0 = Math.min(pos[a + thin], pos[b + thin], pos[c + thin]), z1 = Math.max(pos[a + thin], pos[b + thin], pos[c + thin]);
      var x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.floor(Math.max(ax, bx, cx)), y0 = Math.floor(Math.min(ay, by, cy)), y1 = Math.floor(Math.max(ay, by, cy)), d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), e = d < 0 ? -1 : 1, x, y;
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        if (x1 > x0 || y1 > y0) { var px = x + 0.5, py = y + 0.5; if (e * ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) < -0.5 * (Math.abs(bx - ax) + Math.abs(by - ay)) || e * ((cx - bx) * (py - by) - (cy - by) * (px - bx)) < -0.5 * (Math.abs(cx - bx) + Math.abs(cy - by)) || e * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) < -0.5 * (Math.abs(ax - cx) + Math.abs(ay - cy))) continue; }
        k = y * W + x; map[k] = 1; if (z0 < near[k]) near[k] = z0; if (z1 > far[k]) far[k] = z1;
      }
    }
    // seen with the muzzle to the right and the top up
    function at(x, y) { return x >= 0 && y >= 0 && x < W && y < V && map[(su < 0 ? V - 1 - y : y) * W + x] === 1; }
    function cols(front) {
      var C = []; for (var x = 0; x < W; x++) { var xx = front > 0 ? x : W - 1 - x, t = -1, b = -1, m = 0, y; for (y = 0; y < V; y++) if (at(xx, y)) { if (b < 0) b = y; t = y; m++; } C.push({ top: t, bot: b, n: m }); } return C;
    }
    /* Which end is the muzzle? Where nothing hangs down: the grip and the stock are at the other. Each end's lowest point counts, and
       on which side of the middle most of what lies low is. */
    var A = cols(1), e1 = ends(A, 0.10), low = 0, ln = 0; A.forEach(function (q, x) { for (var y = 0; y < 0.42 * V; y++) if (at(x, y)) { low += x; ln++; } });
    var front = (e1[1].bot - e1[0].bot) / V + 1.2 * (0.5 - (ln ? low / ln / W : 0.5)) >= 0 ? 1 : -1, sure = Math.abs((e1[1].bot - e1[0].bot) / V + 1.2 * (0.5 - (ln ? low / ln / W : 0.5))); if (o.muzzle) { front = o.muzzle[along] < 0 ? -1 : 1; sure = 1; } if (o.flip) front = -front;
    var C = cols(front), has = function (x, y) { return at(front > 0 ? x : W - 1 - x, y); };
    function ends(Q, share) { var w = Math.max(2, Math.round(share * W)), f = function (a) { a = a.filter(function (q) { return q.n; }); return { top: median(a.map(function (q) { return q.top; })), bot: median(a.map(function (q) { return q.bot; })) }; }; return [f(Q.slice(0, w)), f(Q.slice(W - w))]; }

    // the bore: the middle of what is there at the muzzle. The underside: where the body ends below, over its front half
    var mz = ends(C, 0.05)[1], bore = 0.5 * (mz.top + mz.bot), topLine = median(C.filter(function (q) { return q.n; }).map(function (q) { return q.top; })), under = median(C.slice(Math.round(0.45 * W)).filter(function (q) { return q.n; }).map(function (q) { return q.bot; }));
    /* What hangs down: seen level by level from the top, each piece that comes loose from the body below it, as far down as it goes. A trigger
       guard that joins two of them for a moment does not end them; something wide that is hung on below (a silencer on a chain) does. */
    function runsAt(y) { var R = [], s0 = -1, x; for (x = 0; x <= W; x++) { var on = x < W && has(x, y); if (on && s0 < 0) s0 = x; if (!on && s0 >= 0) { if (x - s0 >= 0.012 * W) R.push([s0, x - 1]); s0 = -1; } } return R; }
    function meet(p, r) { return Math.min(p[1], r[1]) - Math.max(p[0], r[0]) + 1; }
    var many = 0.36 * W, hung = [], live = [], over = [], y0, all;
    for (y0 = V - 1; y0 >= -1; y0--) {
      all = y0 < 0 ? [] : runsAt(y0); var taken = [];
      live = live.filter(function (h) {
        var to = null, wide1 = null; all.forEach(function (r) { var m = meet(h.last, r); if (m <= 0 || taken.indexOf(r) >= 0) return; if (r[1] - r[0] < many) { if (!to || m > meet(h.last, to)) to = r; } else wide1 = r; });
        if (to) { h.last = to; h.run.push([y0, to[0], to[1]]); h.lost = 0; taken.push(to); return true; } if (wide1 && ++h.lost < 0.07 * V) return true; hung.push(h); return false;
      });
      all.forEach(function (r) { if (r[1] - r[0] >= many || taken.indexOf(r) >= 0 || !over.some(function (q) { return meet(q, r) > 0; })) return; live.push({ last: r, run: [[y0, r[0], r[1]]], lost: 0 }); }); over = all;
    }
    // each begins where it is no longer much wider than it is for the most part: a stock may run straight into the grip
    hung = hung.map(function (h) {
      var R = h.run, k0 = 0, i, wd = function (a, b) { return median(R.slice(Math.floor(a * R.length), Math.max(Math.floor(a * R.length) + 1, Math.floor(b * R.length))).map(function (r) { return r[2] - r[1] + 1; })); }, grow = wd(0.1, 0.4) / Math.max(wd(0.7, 1), 1); for (i = 1; i < R.length - 6; i++) if (R[i][1] - R[i - 1][1] > 0.08 * W && R[i - 1][1] < 0.08 * W) R = R.slice(i); var lower = R.slice(Math.floor(0.4 * R.length)), w0 = median(lower.map(function (r) { return r[2] - r[1] + 1; })); while (k0 < R.length - 1 && R[k0][2] - R[k0][1] + 1 > 1.5 * w0) k0++; R = R.slice(k0);
      // and where a trigger guard has led from one to the other for a moment, it is the one it follows for longer
      var part = [[]]; R.forEach(function (r) { var p = part[part.length - 1], l = p[p.length - 1], m = 0.5 * (r[1] + r[2]); if (r[2] - r[1] + 1 > 1.7 * w0) return; if (l && Math.abs(m - 0.5 * (l[1] + l[2])) > 0.05 * W) part.push([r]); else p.push(r); }); part.sort(function (p, q) { return q.length - p.length; }); if (part.length > 1) R = part[0];
      return { top: R[0][0], bot: R[R.length - 1][0], tall: R[0][0] - R[R.length - 1][0] + 1, wide: w0, grow: grow, from: Math.min.apply(null, R.map(function (r) { return r[1]; })), mid: function (y) { var b = R[0]; R.forEach(function (r) { if (Math.abs(r[0] - y) < Math.abs(b[0] - y)) b = r; }); return 0.5 * (b[1] + b[2]); }, run: R };
    }).filter(function (h) { return h.tall > 0.04 * W && h.wide > 0.028 * W; }).sort(function (p, q) { return p.mid(p.top) - q.mid(q.top); });
    // the grip is the one furthest back; what is at the very end, with something longer before it, is the toe of a stock
    var grip = null; hung.some(function (h, i) { if (h.from < 0.08 * W && hung.slice(i + 1).some(function (q) { return q.tall > (h.grow > 1.8 ? 0.5 : 1) * h.tall && q.mid(q.top) < 0.62 * W; })) return false; grip = h; return true; });
    if (!grip) { var gx = 0.27 * W; grip = { top: under, bot: under - 0.15 * W, tall: 0.15 * W, wide: 0.06 * W, run: [[under, gx - 0.03 * W, gx + 0.03 * W]], mid: function () { return gx; } }; }
    var tall = grip.tall, g1 = grip.top - 0.36 * tall, g2 = grip.top - 0.75 * tall, m1 = grip.mid(g1), m2 = grip.mid(g2);
    // a stock: something behind the grip that has the body above it
    var rear = 0; for (rear = 0; rear < W; rear++) if (C[rear].n && C[rear].top > 0.5 * V) break; var stock = (m1 - rear) / W, wide, solid = 0, across = 0, sx = 0, sy = 0, q;
    for (q = 0; q < map.length; q++) if (map[q]) { var th = Math.max(0, far[q] - near[q]); solid++; across += th; var qx = q % W, qy = Math.floor(q / W); sx += th * ((front > 0 ? qx : W - 1 - qx) + 0.5); sy += th * ((su < 0 ? V - 1 - qy : qy) + 0.5); } wide = across / Math.max(solid, 1);
    var like = o.like || (stock < 0.20 ? 'pistol' : 'rifle'), K = KINDS[like] || KINDS.rifle, len = o.len || K.len, long = like === 'pistol' ? W - rear : W, s = len / (long * cell), px1 = function (x) { return (x + 0.5 - (like === 'pistol' ? rear : 0)) * cell * s; }, py1 = function (y) { return (y + 0.5 - bore) * cell * s; };
    // a hand is no broader than it is, however long the grip or whatever hangs on it
    tall = Math.min(tall, 0.115 / (cell * s)); g1 = grip.top - 0.36 * tall; g2 = grip.top - 0.75 * tall; m1 = grip.mid(g1); m2 = grip.mid(g2);
    var mass = o.mass || clamp(across * cell * cell * s * s * s * K.dense, K.least, K.most), com = across > 0 ? [px1(sx / across - 0.5), py1(sy / across - 0.5)] : [0.45 * len, 0];
    // a magazine: the next thing that hangs down before the grip
    var mg = like === 'pistol' ? null : hung.filter(function (h) { return h.mid(h.top) > m1 + 0.03 * W && h !== grip && h.top <= bore && h.tall > 0.35 * tall; })[0] || null, mx = mg ? mg.mid(mg.top) : m1 + (like === 'pistol' ? 0 : 0.14 * W), mt = mg ? mg.top : like === 'pistol' ? grip.top : under, mb = mg ? mg.bot : mt - 0.5 * tall, mx2 = mg ? mg.mid(mg.bot) : mx - 0.02 * W, mw = mg ? Math.max.apply(null, mg.run.map(function (r) { return r[2]; })) : 0;
    /* The other hand: as far ahead of the first as is comfortable, but clear of the magazine and not past the end; it takes the thing from below. */
    var fore = null; if (like !== 'pistol') { var fx = m1 + K.reach / (cell * s), lim = Math.round(0.90 * W), xg; if (mg && fx < mw + 0.05 / (cell * s)) fx = mw + 0.05 / (cell * s); fx = Math.min(fx, lim); var bs = [], fi; for (fi = Math.round(fx - 0.03 * W); fi <= fx + 0.03 * W; fi++) if (C[clamp(fi, 0, W - 1)].n) bs.push(C[clamp(fi, 0, W - 1)].bot); fore = [px1(fx), py1(median(bs)) + 0.012]; }
    /* For the shoulder and the eye: the middle of the butt plate, and the line one looks along: over the top of it, or, where something stands up there
       that is longer than a sight and shorter than the gun, through that: a scope. */
    var rr = C.slice(rear, rear + Math.max(2, Math.round(0.03 * W))).filter(function (q) { return q.n; }), butt = py1(0.5 * (median(rr.map(function (q) { return q.top; })) + median(rr.map(function (q) { return q.bot; })))), over1 = C.slice(Math.round(m1), Math.round(0.85 * W)).filter(function (q) { return q.n; }).map(function (q) { return q.top; }).sort(function (x, y) { return x - y; }), line1 = over1.length ? over1[over1.length >> 1] : topLine, eye = py1(over1.length ? over1[Math.floor(0.6 * over1.length)] : topLine) + 0.006, cm = 0.01 / (cell * s), hi0 = -1, x2;
    if (like !== 'pistol') for (x2 = Math.round(0.5 * m1); x2 <= W; x2++) { var up2 = x2 < W && C[x2].n && C[x2].top > line1 + 2.0 * cm; if (up2 && hi0 < 0) hi0 = x2; if (!up2 && hi0 >= 0) { if (x2 - hi0 > 5 * cm && x2 - hi0 < 36 * cm) eye = py1(median(C.slice(hi0, x2).map(function (q) { return q.top; }))) - 0.018; hi0 = -1; } }
    eye = clamp(eye, 0.012, 0.13); butt = clamp(butt, -0.16, 0.05);
    var near1 = fore ? Math.max(px1(m1) + 0.17, fore[0] - 0.14, mg ? Math.min(px1(mw) + 0.05, fore[0]) : 0) : 0;
    var held = like === 'rifle' || like === 'shotgun', t = { butt: held ? butt : null, eye: eye, near: held ? near1 : null, like: like, len: len, scale: s, mass: Math.round(100 * mass) / 100, com: com, grip: o.grip ? [o.grip[0] * len, o.grip[1] * len] : [px1(m1), py1(g1)], gripLow: [px1(m2), py1(g2)], fore: o.fore ? [o.fore[0] * len, o.fore[1] * len] : fore, magA: [px1(mx), py1(mt)], magB: [px1(mx2), py1(mb)], body: 0.6 * len, wide: wide * s, high: H * s, stock: stock, sure: sure, seen: { map: map, W: W, V: V, cell: cell * s } };
    // from the model's own coordinates
    var m = new Array(16).fill(0), ca = front > 0 ? 1 : -1; m[4 * along] = ca * s; m[4 * up + 1] = su * s; var hand = det(along, up, thin) * ca * su; m[4 * thin + 2] = hand * s; m[15] = 1;
    m[12] = -ca * s * (front > 0 ? lo[along] : hi[along]) - (like === 'pistol' ? rear * cell * s : 0); m[13] = -su * s * (su > 0 ? lo[up] : hi[up]) - (bore) * cell * s; m[14] = -hand * s * (lo[thin] + hi[thin]) / 2; t.m = m;
    // what is said and not found: the lower end of the grip goes along with it, and so does where his other hand is as he carries it
    if (o.gripLow) t.gripLow = [o.gripLow[0] * len, o.gripLow[1] * len]; else if (o.grip) t.gripLow = [t.gripLow[0] + t.grip[0] - px1(m1), t.gripLow[1] + t.grip[1] - py1(g1)];
    if (held && o.butt != null) t.butt = o.butt * len; if (o.eye != null) t.eye = o.eye * len; if (held && (o.fore || o.grip)) t.near = Math.min(t.fore[0], Math.max(t.grip[0] + 0.15, t.fore[0] - 0.14));
    t.front = ahead(pos, idx, t); t.found = barrels(t.front, t); t.bores = o.bores && o.bores.length ? o.bores.map(function (b) { return [b[0] * len, b[1] * len, (b[2] || 0) * len]; }) : t.found; t.salvo = clamp(Math.round(o.salvo || 1), 1, t.bores.length); return t;
  }

  /* It seen from the front, in squares: how far forward (metres from its rear end) the first thing is that one meets there; -1: nothing.
     N squares each way, cell metres wide, the first one's corner at y0 (down) and z0 (left as he holds it). */
  var NF = 180;
  function ahead(pos, idx, t) {
    var m = t.m, n = pos.length / 3, Q = new Float64Array(3 * n), i, k, from = 0.55 * t.len, lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (i = 0; i < n; i++) { var x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2]; for (k = 0; k < 3; k++) Q[3 * i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]; if (Q[3 * i] > from) for (k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], Q[3 * i + 1 + k]); hi[k] = Math.max(hi[k], Q[3 * i + 1 + k]); } }
    var N = NF, cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], 1e-6) / (N - 6), y0 = 0.5 * (lo[0] + hi[0]) - 0.5 * N * cell, z0 = 0.5 * (lo[1] + hi[1]) - 0.5 * N * cell, D = new Float32Array(N * N).fill(-1), most = 0;
    for (i = 0; i < idx.length; i += 3) {
      var a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2]; if (Math.max(Q[a], Q[b], Q[c]) < from) continue;
      var ax = (Q[a + 2] - z0) / cell - 0.5, ay = (Q[a + 1] - y0) / cell - 0.5, bx = (Q[b + 2] - z0) / cell - 0.5, by = (Q[b + 1] - y0) / cell - 0.5, cx = (Q[c + 2] - z0) / cell - 0.5, cy = (Q[c + 1] - y0) / cell - 0.5, A = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(A) < 1e-9) continue;
      for (var v = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 1e-6)); v <= Math.min(N - 1, Math.floor(Math.max(ay, by, cy) + 1e-6)); v++) for (var u = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-6)); u <= Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) + 1e-6)); u++) {
        var wa = ((bx - u) * (cy - v) - (cx - u) * (by - v)) / A, wb = ((cx - u) * (ay - v) - (ax - u) * (cy - v)) / A, wc = 1 - wa - wb; if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue; var d = wa * Q[a] + wb * Q[b] + wc * Q[c]; if (d > D[v * N + u]) D[v * N + u] = d; if (d > most) most = d;
      }
    }
    return { D: D, N: N, cell: cell, y0: y0, z0: z0, most: most };
  }
  /* The barrels. That picture is filled as if it lay on its back in the rain: whatever holds water, is round, and has its rim at the front is the mouth of a
     barrel. Of several, those count that are as wide as the widest and reach about as far forward: a lamp under the barrel or the cap of
     a magazine tube is narrower or further back. Without a hollow (the muzzle is closed, or only painted), what stands out furthest is taken. */
  function barrels(F, t) {
    var N = F.N, D = F.D, i, k, low = 0.5 * t.len, B = 512, lev = new Int16Array(N * N), W = new Int16Array(N * N).fill(-1), heap = [], q; for (i = 0; i <= B; i++) heap.push([]);
    for (i = 0; i < N * N; i++) lev[i] = D[i] <= low ? 0 : Math.max(1, Math.round((D[i] - low) / Math.max(F.most - low, 1e-6) * B));
    function put(p, w) { if (W[p] >= 0) return; W[p] = Math.max(w, lev[p]); heap[W[p]].push(p); }
    for (i = 0; i < N; i++) { put(i, 0); put(N * (N - 1) + i, 0); put(i * N, 0); put(i * N + N - 1, 0); }
    for (k = 0; k <= B; k++) while (heap[k].length) { q = heap[k].pop(); if (q % N > 0) put(q - 1, k); if (q % N < N - 1) put(q + 1, k); if (q >= N) put(q - N, k); if (q < N * (N - 1)) put(q + N, k); }
    function pieces(on) {                                       // what hangs together, and how round it is
      var seen = new Uint8Array(N * N), L = [], p, s; for (p = 0; p < N * N; p++) if (!seen[p] && on(p)) {
        var S = [p], P = []; seen[p] = 1; while (S.length) { s = S.pop(); P.push(s); [s % N > 0 ? s - 1 : -1, s % N < N - 1 ? s + 1 : -1, s - N, s + N < N * N ? s + N : -1].forEach(function (e) { if (e >= 0 && !seen[e] && on(e)) { seen[e] = 1; S.push(e); } }); }
        var u = 0, v = 0, r = 0, x = 0; P.forEach(function (e) { u += e % N + 0.5; v += Math.floor(e / N) + 0.5; x = Math.max(x, W[e]); }); u /= P.length; v /= P.length; P.forEach(function (e) { r = Math.max(r, Math.hypot(e % N + 0.5 - u, Math.floor(e / N) + 0.5 - v) + 0.5); });
        L.push({ n: P.length, r: Math.sqrt(P.length / Math.PI) * F.cell, round: P.length / (Math.PI * r * r), x: low + x / B * (F.most - low), y: F.y0 + v * F.cell, z: F.z0 + u * F.cell });
      } return L;
    }
    var deep = Math.max(2, Math.round(0.006 * t.len / Math.max(F.most - low, 1e-6) * B)), L = pieces(function (p) { return W[p] - lev[p] >= deep; }).filter(function (h) { return h.n >= 12 && h.round > 0.36 && h.r > 0.0018 && h.r < 0.10 && F.most - h.x < 0.20 * t.len; });
    if (!L.length) { var top = Math.round(B * (1 - 0.02 * t.len / Math.max(F.most - low, 1e-6))); L = pieces(function (p) { return lev[p] >= top; }).filter(function (h) { return h.n >= 12 && h.round > 0.30; }); }
    if (!L.length) return [[t.len, 0, 0]];
    L.forEach(function (h) { h.worth = h.r * Math.min(1, h.round + 0.3) * (1 - 3 * (F.most - h.x) / t.len); }); L.sort(function (p, q) { return q.worth - p.worth; });
    var best = L[0]; return L.filter(function (h) { return h === best || h.r > 0.84 * best.r && h.r < 1.19 * best.r && Math.abs(h.x - best.x) < Math.max(0.010 * t.len, 0.5 * best.r); }).slice(0, 8).sort(function (p, q) { return Math.abs(p.y - q.y) > best.r ? q.y - p.y : p.z - q.z; }).map(function (h) { return [h.x, h.y, h.z]; });
  }
  function axis(v) { var a = v.map(Math.abs); return a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2; }
  // the third axis so that nothing comes out a mirror image: along, up, side as x, y, z (right-handed)
  function det(a, b, c) { return (a - b) * (b - c) * (c - a) / 2 > 0 ? 1 : -1; }
  // what the core wants to know of it (core.js, ch.things)
  // (a gun that is heavier than ours of its kind is taken to fire something heavier, too: how hard it kicks follows, unless it is said)
  function numbers(t) { var K = KINDS[t.like] || {}, x = K.was && t.mass > K.was ? Math.pow(t.mass / K.was, 0.9) : 1; return { kick: t.kick || (K.kick || 1.5) * x, rise: t.rise || (K.rise || 5) * Math.sqrt(x), len: t.len, body: t.body, grip: t.grip, gripLow: t.gripLow, fore: t.fore, near: t.near, butt: t.butt, eye: t.eye, magA: t.magA, magB: t.magB, mass: t.mass, feed: 0, com: t.com, bores: t.bores, salvo: t.salvo }; }
  return { read: read, numbers: numbers, KINDS: KINDS };
});
