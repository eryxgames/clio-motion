// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Creatures and machines on skeletons of their own: any number of legs, a spine, a tail, a tongue, a neck, a jaw, pincers,
   a gun, a loose shell. The core walks the body (js/core.js); this measures the skeleton, makes a character of it, and
   puts the core's pose on its bones. js/model.js hands over to it when a file has such a skeleton (CLIo Rig writes them).

   Creatures = ClioCreature(MotionCore, ClioGlb)
   Creatures.is(g)          whether the file's bones are named so (below)
   Creatures.open(g, o)     the same things as js/model.js gives: .character .scale .pose(pose, S) .matrices(moves, frame)
                            .missing .measures .height .bones ...; o.style: how it carries itself, over what is guessed (STYLE)

   Names. The body: Body, or Hips Spine1 Spine2 ... Chest. Limbs, numbered from the body outwards after an underscore, with
   an end that is not a bone: LegR1_1 LegR1_2 ... LegR1_end (right, first from the front), LegL1, LegC1 (in the middle);
   Tail_1 ..., Tongue_1 ..., Head, Jaw, Gun, Shell, PincerR_1, PincerL_1. It faces +z with y up, as glTF has it.

   A leg may have two bones or more. The first two are solved for; the rest keep the ground: toes lie flat and curl in the
   air, what is above them tips as the leg goes back, a claw leans half as far as the leg does. Tails and tongues are
   chains: each link takes up its neighbour's turn a little later, and waves run along them in step with the feet. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioCreature = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return function (M, G) {
    var PI = Math.PI, GRAV = 9.81;
    function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function len(a) { return Math.sqrt(dot(a, a)); }
    function unit(a, or) { var l = len(a); return l > 1e-9 ? mul(a, 1 / l) : or || [0, 1, 0]; }
    function off(a, d) { return sub(a, mul(d, dot(a, d))); }
    function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
    function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
    function frac(x) { return x - Math.floor(x); }
    function wrap(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }
    function decay(k, dt) { return 1 - Math.exp(-k * dt); }
    function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
    function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
    function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
    function about(axis, angle) { var s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
    function part(q, k) { var w = clamp(q[3], -1, 1), s = Math.sqrt(1 - w * w); return s < 1e-6 ? [0, 0, 0, 1] : about([q[0] / s, q[1] / s, q[2] / s], k * 2 * Math.acos(Math.abs(w)) * (w < 0 ? -1 : 1)); }
    function between(a, b) { var c = cross(a, b), w = 1 + dot(a, b), l; if (w < 1e-6) return about(unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), PI); l = Math.sqrt(dot(c, c) + w * w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
    function frame(x, z) { x = unit(x); z = unit(off(z, x), [0, 0, 1]); var y = cross(z, x); return G.quat([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1]); }

    var LEG = /^(Leg([RLC])(\d+))_(\d+)$/, BODY = /^(Body|Hips|Spine\d*|Chest)$/;
    function is(g) { var n = g.nodes, legs = 0, body = 0; n.forEach(function (q) { if (LEG.test(q.name)) legs++; if (BODY.test(q.name)) body++; }); return legs >= 4 && body >= 1; }

    /* How it carries itself, by kind: tuck: how far its feet stand under the hips from where the file has them (0: where the
       file has them); low: how much lower than in the file it may carry itself, to stride out; wave: how far the spine turns with the steps; look: how much the head goes about; lift, bob, sway: as in the core */
    var STYLE = { creature: { tuck: 0.5, low: 0.14, wave: 0.10, look: 1, lift: 0.17, bob: 0.45, sway: 0.4, still: 1, thick: 0.065 }, machine: { tuck: 0, low: 0.06, wave: 0, look: 0, lift: 0.20, bob: 0.30, sway: 0.15, still: 0.25, thick: 0.05 } };

    function open(g, o) {
      o = o || {}; var nodes = g.nodes, n = nodes.length, ex = g.json.asset && g.json.asset.extras && g.json.asset.extras.clio || {}, kind = o.kind || ex.kind || 'creature', st = {}, k, i; for (k in STYLE[kind]) st[k] = STYLE[kind][k]; for (k in o.style || {}) st[k] = o.style[k];
      var rest = G.worldOf(g), skins = (g.json.skins || []).map(function (s) { return { joints: s.joints, ibm: s.inverseBindMatrices != null ? g.array(s.inverseBindMatrices) : null }; });
      var toCharacter = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], fromCharacter = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1];      // the file's +z is the character's x, its x the character's left
      var p0 = rest.map(function (m) { return [m[14], m[13], -m[12]]; });
      var name = {}; nodes.forEach(function (q, e) { if (name[q.name] == null) name[q.name] = e; });
      function chain(pre) { var c = [], e = 1; if (name[pre] != null) c.push(name[pre]); while (name[pre + '_' + e] != null) c.push(name[pre + '_' + e++]); if (!c.length) return null; return { name: pre, bones: c, end: name[pre + '_end'] != null ? p0[name[pre + '_end']] : p0[c[c.length - 1]], from: nodes[c[0]].parent }; }
      var spine = g.order.filter(function (q) { return BODY.test(nodes[q].name); }), legNames = {}; nodes.forEach(function (q) { var m = LEG.exec(q.name); if (m) legNames[m[1]] = m; });
      var legs = Object.keys(legNames).sort().map(function (q) { var c = chain(q), m = legNames[q]; c.side = m[2]; c.nr = +m[3]; return c; });
      var head = chain('Head') || chain('Neck'), jaw = chain('Jaw'), gun = chain('Gun'), shell = chain('Shell'), pin = [chain('PincerR'), chain('PincerL')].filter(Boolean), tails = ['Tail', 'Tongue', 'Tail1', 'Tail2', 'Tail3', 'Tongue1', 'Tongue2'].map(chain).filter(Boolean);
      var ground = 1e9; legs.forEach(function (l) { ground = Math.min(ground, l.end[1]); }); ground = Math.min(ground, 0) < -0.02 ? ground : 0;

      // the sole of each foot: the lowest corner that hangs from the leg's last bones (a foot may be in the air in the file)
      var sole = {}; nodes.forEach(function (nd) { if (nd.mesh == null || nd.skin == null) return; g.json.meshes[nd.mesh].primitives.forEach(function (pr) {
        var a = pr.attributes; if (a.JOINTS_0 == null) return; var v = g.array(a.POSITION), J = g.array(a.JOINTS_0), W = g.array(a.WEIGHTS_0), sk = skins[nd.skin], m0 = G.mul(rest[sk.joints[0]], Array.prototype.slice.call(sk.ibm, 0, 16));
        for (var e = 0; e < v.length / 3; e++) { var b = 0, w = 0; for (var c = 0; c < 4; c++) if (W[4 * e + c] > w) { w = W[4 * e + c]; b = J[4 * e + c]; } var y = m0[1] * v[3 * e] + m0[5] * v[3 * e + 1] + m0[9] * v[3 * e + 2] + m0[13], i = sk.joints[b]; if (!(y > sole[i])) sole[i] = y; }
      }); });
      // ---- the legs: what of each is solved for, where it touches the ground, how far it reaches
      legs.forEach(function (l) {
        var b = l.bones, m = b.length; l.p = b.map(function (q) { return p0[q]; }).concat([l.end]); l.two = Math.min(2, m); l.toes = m > 3 ? m - 1 : -1;      // (toes: a last bone that lies on the ground)
        var t = l.toes > 0 ? l.p[l.toes] : l.end, floor = Math.min(l.end[1], t[1]); for (var fb = 2; fb < m; fb++) if (sole[b[fb]] < floor) floor = sole[b[fb]]; l.c0 = [t[0], floor, t[2]]; l.l1 = len(sub(l.p[1], l.p[0])); l.l2 = m > 1 ? len(sub(l.p[2], l.p[1])) : 0;
        // what is beyond the ankle can be tipped about the point it stands on, and adds that much to the reach
        var T = l.p[2], A = l.toes > 0 ? l.p[l.toes] : l.c0; l.r = m > 2 ? len(sub(T, A)) : 0; l.most = 0.985 * (l.l1 + l.l2); l.least = 1.02 * Math.abs(l.l1 - l.l2); l.reach = 0.95 * (l.l1 + l.l2) + 0.95 * l.r + (l.toes > 0 ? 0.6 * (A[1] - floor) : 0); l.h = l.p[0][1] - floor;
        // which way its knee points: off the line from hip to ankle
        var d = unit(sub(T, l.p[0])), kn = off(sub(l.p[1], l.p[0]), d); l.d0 = d; l.k0 = len(kn) > 1e-4 ? unit(kn) : unit(off([0, 1, 0], d), [1, 0, 0]); l.n0 = cross(d, l.k0);
        l.f = [frame(sub(l.p[1], l.p[0]), l.n0), m > 1 ? frame(sub(T, l.p[1]), l.n0) : null];
      });
      // pairs are made even: a model may stand in the middle of a step
      var hip = {}; legs.forEach(function (l) { var o2 = legs.filter(function (q) { return q !== l && q.nr === l.nr && q.side !== l.side && l.side !== 'C' && q.side !== 'C'; })[0], a = l.p[0], c = l.c0, b = o2 ? o2.p[0] : a, e = o2 ? o2.c0 : c, s = l.side === 'C' ? 0 : l.side === 'R' ? 1 : -1; hip[l.name] = { x: 0.5 * (a[0] + b[0]), y: 0.5 * (a[1] - c[1] + b[1] - e[1]) + ground, z: s * 0.5 * (Math.abs(a[2]) + Math.abs(b[2])), cx: 0.5 * (c[0] + e[0]), cz: s ? s * 0.5 * (Math.abs(c[2]) + Math.abs(e[2])) : 0.5 * (c[2] + e[2]), reach: Math.min(l.reach, o2 ? o2.reach : 1e9) }; });
      var r0 = [0, 0, 0]; legs.forEach(function (l) { var h = hip[l.name]; r0[0] += h.x / legs.length; r0[1] += h.y / legs.length; });
      var L = 0; legs.forEach(function (l) { L += 0.5 * (hip[l.name].y - ground + hip[l.name].reach) / legs.length; });
      // ---- the character: the core's plainest body with many legs, with these legs under it
      var four = legs.length <= 4, ch = {}, base = M.CHARACTERS[four ? 'quad' : 'spider']; for (k in base) ch[k] = base[k]; delete ch.saddle; delete ch.room;
      ch.id = 'creature'; ch.label = ex.name || 'Creature'; ch.L = L; ch.rootHeight = r0[1] - ground; ch.crouchDrop = 0.25; ch.runDrop = 0.02; ch.jumpH = four ? 0.5 : 0.15; ch.bob = st.bob; ch.sway = st.sway; ch.liftWalk = st.lift; ch.liftRun = 1.15 * st.lift; ch.runStride = 1.05; ch.thick = st.thick * L; ch.viewH = 2.2 * L;
      // on four legs a hind foot comes down where the fore foot stood: just outside it, so that neither waits for the other
      if (four) legs.forEach(function (l) { var f = legs.filter(function (q) { return q.side === l.side && q.nr === l.nr - 1; })[0], out = f && Math.abs(hip[f.name].cz) + 2 * ch.thick + 0.03 * L; if (f && Math.abs(hip[l.name].cz) < out) hip[l.name].cz = (hip[l.name].cz < 0 ? -1 : 1) * out; });
      ch.legs = legs.map(function (l) {
        var h = hip[l.name], reach = h.reach / 0.985, x = h.cx + st.tuck * (h.x - h.cx), z = h.cz;
        // no further out than it can stand and still step
        var most = Math.sqrt(Math.max(Math.pow(0.93 * reach, 2) - Math.pow(h.y - ground, 2), 0)), dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz); if (d > most && d > 0) { dx *= most / d; dz *= most / d; }
        return { name: l.name, side: l.side === 'L' ? -1 : 1, attach: [h.x - r0[0], h.y - r0[1], h.z], rest: [h.x + dx - r0[0], h.z + dz], upper: 0.5 * reach, lower: 0.5 * reach, pole: [0, 1, 0], foot: null };
      });
      ch.gait = gait(legs, ch); var tall = ch.rootHeight, low; for (low = 0; low <= st.low + 1e-9; low += 0.02) { ch.rootHeight = tall * (1 - low); ch.room = room(ch, ch.rootHeight); if (ch.room.travel > 0.75 * L) break; }
      ch.vmax = Math.min(Math.sqrt(ch.gait.frMax * GRAV * L), ch.room.travel / ((ch.gait.run || ch.gait.walk).duty[1] * 0.27 * 2 * PI * Math.sqrt(L / GRAV)));      // (and no faster than its legs can be brought round)
      var lo = 1e9, hi = -1e9; g.nodes.forEach(function (nd) { if (nd.mesh == null) return; g.json.meshes[nd.mesh].primitives.forEach(function (pr) { var a = g.json.accessors[pr.attributes.POSITION]; if (a.min && nd.skin != null) { lo = Math.min(lo, a.min[1]); hi = Math.max(hi, a.max[1]); } }); });

      var parentOf = nodes.map(function (q) { return q.parent; }), has = {}; spine.forEach(function (q) { has[q] = 1; });
      // the spine's own legs, for how it turns with the steps: the right leg that hangs from each piece
      var sp = spine.map(function (q) { var r = null; legs.forEach(function (l, e) { if (l.from === q && l.side === 'R') r = e; }); return { i: q, leg: r }; });
      var pinAxis = pin.length > 1 ? unit(cross(sub(pin[0].end, p0[pin[0].bones[0]]), sub(pin[1].end, p0[pin[1].bones[0]]))) : [0, 0, 1];
      var gape = jaw && head ? Math.acos(clamp(dot(unit(sub(jaw.end, p0[jaw.bones[0]])), unit(sub(head.end, p0[head.bones[0]]))), -1, 1)) : 0.4;

      function pose(p, S) {
        var q = new Array(n), t = new Array(n), up = p.up || p.u || [0, 1, 0], X = unit(p.axis || [Math.cos(p.heading), 0, Math.sin(p.heading)]), Z = unit(cross(X, up)), Rb = frame(X, Z), U = cross(Z, X), tm = S ? S.t : 0, v = S ? S.v || 0 : 0, om = S ? S.om || 0 : 0, moving = smooth(0.02, 0.25, v / Math.sqrt(GRAV * L)), life = S && S.lifeNow != null ? S.lifeNow : 1, Tn = 2 * PI * Math.sqrt(L / GRAV);
        var ph = S && S.stats && S.stats.phases || ch.gait.walk.phases, phase = S ? S.phase : 0, C = S ? S.creature || (S.creature = { t: tm, link: {}, y: p.root[1] }) : { t: tm, link: {}, y: p.root[1] }, dt = clamp(tm - C.t, 0, 0.1), root = sub(p.root, [0, C.sink || 0, 0]), far = 0; C.t = tm;      // (sink: the hips give way when a foot is far out)
        // slow and never quite the same again: three waves whose lengths do not fit
        function drift(w, s) { return (Math.sin(w * tm + s) + 0.6 * Math.sin(1.618 * w * tm + 2.1 * s) + 0.4 * Math.sin(2.71 * w * tm + 3.7 * s)) / 2; }
        function put(i, rot) { var a = parentOf[i]; q[i] = rot; t[i] = a >= 0 && t[a] ? add(t[a], turn(q[a], sub(p0[i], p0[a]))) : add(root, turn(rot, sub(p0[i], r0))); }
        // ---- the spine: each girdle turns with its legs, the front leads into a turn, the back breathes
        var ys = sp.map(function (s, e) { var w = s.leg != null ? st.wave * moving * (four ? 1 : 0.45) * Math.cos(2 * PI * (phase + ph[s.leg] - 0.04)) : null; return w; });
        ys.forEach(function (y, e) { if (y == null) { var a = e - 1, b = e + 1; while (a >= 0 && ys[a] == null) a--; while (b < ys.length && ys[b] == null) b++; ys[e] = [a, b]; } });
        ys = ys.map(function (y) { if (typeof y === 'number') return y; var a = typeof ys[y[0]] === 'number' ? ys[y[0]] : null, b = typeof ys[y[1]] === 'number' ? ys[y[1]] : null; return a == null && b == null ? 0 : a == null ? b : b == null ? a : 0.5 * (a + b); });
        var lead = kind === 'machine' ? 0 : -clamp(0.30 * om * Math.sqrt(L / 0.5), -0.4, 0.4), breath = st.still * life * Math.sin(2 * PI * tm / (2.6 * Tn / 1.4)) * 0.012;
        sp.forEach(function (s, e) { var f = sp.length > 1 ? e / (sp.length - 1) - 0.4 : 0; put(s.i, qmul(qmul(about(U, ys[e] + lead * f), about(Z, breath * (e ? 1 : -0.5))), Rb)); });
        // ---- the head stays level and looks about; the jaw works with the breath
        var g0 = p.gaze || p.mounts && p.mounts[0] && p.mounts[0].dir || X, gy = Math.atan2(-dot(g0, Z), dot(g0, X)), gp = Math.asin(clamp(dot(g0, U), -1, 1));
        if (head) head.bones.forEach(function (b, e) { var s = (e + 1) / head.bones.length, idle = st.look * life * (1 - 0.6 * moving); put(b, qmul(qmul(about(U, s * (0.7 * clamp(gy, -0.9, 0.9) + 1.3 * lead + 0.30 * idle * drift(0.9, 1))), about(Z, s * (0.7 * clamp(gp, -0.6, 0.6) + 0.10 * idle * drift(0.7, 4) + 0.02 * moving * Math.sin(4 * PI * phase)))), Rb)); });
        if (jaw) put(jaw.bones[0], qmul(q[jaw.from], about([0, 0, 1], gape * (0.16 + life * (0.09 * Math.sin(2 * PI * tm / (1.9 * Tn)) + 0.10 * drift(0.6, 2)) - 0.10 * smooth(0.5, 1, v / ch.vmax)))));
        if (gun) put(gun.bones[0], qmul(qmul(about(Z, 0.8 * clamp(gp, -0.6, 0.8) + 0.05 * life * drift(0.5, 3)), about(U, 0)), q[gun.from]));
        if (shell) { C.y += (p.root[1] - C.y) * decay(16 / Tn, dt); var sag = clamp((C.y - p.root[1]) / L, -0.03, 0.03); put(shell.bones[0], qmul(about(Z, -0.5 * sag), q[shell.from])); t[shell.bones[0]] = add(t[shell.bones[0]], mul(U, 0.35 * sag * L)); }
        // ---- chains: each link turns after the one before it, and waves run out along it
        tails.forEach(function (c) {
          var m = c.bones.length, tongue = /^Tongue/.test(c.name), s = C.link[c.name], par = q[c.from], bx = turn(par, [1, 0, 0]), yaw = Math.atan2(-bx[2], bx[0]), a, b, w = (tongue ? 11 : 9) / Tn, e; if (!s) s = C.link[c.name] = { a: c.bones.map(function () { return yaw; }), y: c.bones.map(function () { return p.root[1]; }) };
          for (e = 0, a = yaw, b = t[c.from][1]; e < m; e++) { s.a[e] += wrap(a - s.a[e]) * decay(w, dt); s.y[e] += (b - s.y[e]) * decay(1.6 * w, dt); a = s.a[e]; b = s.y[e]; }
          var A = (tongue ? 0.05 : four ? 0.16 : 0.10) * moving, I = (tongue ? 0.30 : 0.16) * life * (1 - 0.4 * moving), f = tongue ? 1.5 : 0.75; for (e = 0; e < m; e++) {
            var r = (e + 1) / m, lag = clamp(wrap(s.a[e] - yaw), -1.1 * r, 1.1 * r), rise = clamp((s.y[e] - t[c.from][1]) / L, -0.15, 0.15), y = lag + r * (A * Math.sin(2 * PI * phase - 2.6 * r + 0.6) + I * drift(f, 1.7 - 2.2 * r)), z = r * (0.6 * I * drift(0.8 * f, 5 - 2.0 * r) + (tongue ? 0.10 * life * Math.sin(2 * PI * tm / (1.9 * Tn) - 2 * r) : 0)) - 0.9 * rise * r;
            put(c.bones[e], qmul(qmul(about(U, y), about(Z, z)), par));
          }
        });
        pin.forEach(function (c, e) { var w = 0.10 + 0.16 * life * smooth(0.1, 0.8, drift(1.1, 2.2)) - 0.10 * life; c.bones.forEach(function (b, i) { put(b, qmul(q[parentOf[b]], about(pinAxis, (e ? 1 : -1) * w * (i ? 0.6 : 1)))); }); });
        // ---- the legs
        legs.forEach(function (l, e) {
          var pl = p.legs[e], lg = S && S.legs && S.legs[e], sw = lg && lg.swing, s = sw && !pl.planted ? sw.s : 0, air = sw && sw.air, b = l.bones, m = b.length, H = add(t[l.from], turn(q[l.from], sub(l.p[0], p0[l.from]))), at = pl.ball || pl.ankle;
          // a foot in the air that is sent to another place takes a moment to turn to it
          if (dt > 0) {
            var F = C.foot || (C.foot = []), k = F[e] || (F[e] = { b: at, v: [0, 0, 0], o: [0, 0, 0] }), step = sub(at, k.b), odd = sub(step, mul(k.v, dt));
            if (sw && len(odd) > (0.012 + 2.2 * dt * dt * GRAV / L) * L) k.o = sub(k.o, odd); else k.v = mul(step, 1 / dt); k.b = at; k.o = sw ? mul(k.o, Math.exp(-dt * 14 / Tn)) : [0, 0, 0];
            if (sw && !air) at = add(at, mul(k.o, 1 - smooth(0.45, 0.98, s)));
          }
          // a planted foot keeps the way it was put down; in the air it comes round to the body's
          var hd = lg && lg.hd != null && S.h != null ? clamp(wrap(lg.hd - S.h), -0.7, 0.7) * (sw ? air ? 0 : 1 - smooth(0, 0.7, s) : 1) : 0, Qg = qmul(about(U, -hd), Rb);
          var u0 = turn(Qg, unit(sub(l.c0, l.p[0]))), u1 = unit(sub(at, H)), sweep = between(u0, u1), wave = sw ? Math.pow(Math.sin(PI * clamp(s, 0, 1)), 2) : 0, Q = [], P = [], j, prev = at;
          // from the ground up: what is beyond the ankle
          for (j = m - 1; j >= 2; j--) {
            var ks = j === l.toes ? 0 : l.toes > 0 ? 0.45 : 0.5, curl = j === l.toes ? -0.75 * wave : -0.35 * wave * (kind === 'machine' ? 0.4 : 1); if (air) curl = -0.4;
            Q[j] = qmul(about(Z, curl), qmul(part(sweep, ks), Qg)); if (j === l.toes) { P[j] = add(at, turn(Q[j], sub(l.p[j], l.c0))); prev = P[j]; } else P[j] = add(prev, turn(Q[j], sub(l.p[j], j === m - 1 ? l.c0 : l.p[j + 1]))), prev = P[j];
          }
          var T = m > 2 ? P[2] : at, l1 = l.l1, l2 = l.l2 || 1e-6, most = 0.9995 * (l1 + l2);
          if (m > 2) {      // too far off, or too near, for the first two: the rest tips over the point it stands on until they are not
            var A = l.toes > 0 ? P[l.toes] : at, ah = sub(H, A), D = len(ah), at0 = sub(T, A), want = clamp(len(sub(T, H)), l.least, l.most);
            if (Math.abs(want - len(sub(T, H))) > 1e-9 && l.r > 1e-6) {
              var ux = unit(ah), uy = unit(off(at0, ux), kneeSide(q[l.from], l)), ca = clamp((l.r * l.r + D * D - want * want) / (2 * l.r * D), -1, 1), to = add(mul(ux, ca), mul(uy, Math.sqrt(1 - ca * ca))), tip = between(unit(at0), to);
              for (j = 2; j < (l.toes > 0 ? l.toes : m); j++) { Q[j] = qmul(tip, Q[j]); P[j] = add(A, turn(tip, sub(P[j], A))); } T = P[2];
            }
          }
          var dv = sub(T, H), d = len(dv); if (S && d > most) { C.over = Math.max(C.over || 0, d - most); } far = Math.max(far, d - 0.994 * most); d = clamp(d, 1.001 * Math.abs(l1 - l2), most); dv = unit(dv);
          // the first two: the knee stays on the side it is on in the file, turned with the leg
          var Qh = qmul(between(turn(q[l.from], l.d0), dv), q[l.from]), kn = unit(off(turn(Qh, l.k0), dv)), nn = cross(dv, kn), c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), K = add(H, add(mul(dv, l1 * c), mul(kn, l1 * Math.sqrt(1 - c * c)))), T1 = add(H, mul(dv, d));
          q[b[0]] = qmul(frame(sub(K, H), nn), qinv(l.f[0])); t[b[0]] = H; if (m > 1) { q[b[1]] = qmul(frame(sub(T1, K), nn), qinv(l.f[1])); t[b[1]] = K; }
          for (j = 2; j < m; j++) { q[b[j]] = Q[j]; t[b[j]] = j === 2 ? T1 : add(t[b[j - 1]], turn(Q[j - 1], sub(l.p[j], l.p[j - 1]))); }
        });
        C.sink = clamp((C.sink || 0) + (far > 0 ? 1.5 * far * decay(60, dt) : -(C.sink || 0) * decay(5 / Tn, dt)), 0, 0.12 * L);
        g.order.forEach(function (i) { if (q[i]) return; var a = parentOf[i]; if (a >= 0 && q[a]) { q[i] = q[a]; t[i] = add(t[a], turn(q[a], sub(p0[i], p0[a]))); } else { q[i] = [0, 0, 0, 1]; t[i] = p0[i].slice(); } });
        return { q: q, t: t };
      }
      function kneeSide(qf, l) { return turn(qf, l.k0); }
      var animated = g.order.filter(function (i) { return has[i] || legs.concat(tails, pin, [head, jaw, gun, shell].filter(Boolean)).some(function (c) { return c.bones.indexOf(i) >= 0; }); });
      var model = { glb: g, nodes: nodes, skins: skins, rest: rest, order: g.order, rest0: p0, character: ch, scale: 1, base: 'creature', kind: kind, creature: true, toCharacter: toCharacter, fromCharacter: fromCharacter, bones: { hips: spine[0], arm: [{ fingers: [] }, { fingers: [] }], leg: [{}, {}], spine: spine.slice(1), neck: [], head: head ? head.bones[0] : null, eyes: [null, null] }, animated: animated, legs: legs, missing: [], byShape: false, height: hi > lo ? hi - lo : null, label: ex.name || null,
        measures: { hipY: r0[1] - ground, L: L, legs: legs.length }, pose: pose, state: function (env) { return M.createState(ch, env); } };
      model.matrices = function (moves, fr) { var F = fr === 'world' ? null : fromCharacter, out = new Array(n); for (var i = 0; i < n; i++) { var m = G.mat([0, 0, 0], moves.q[i], [1, 1, 1]), d = sub(moves.t[i], turn(moves.q[i], p0[i])); m[12] = d[0]; m[13] = d[1]; m[14] = d[2]; m = G.mul(m, G.mul(toCharacter, rest[i])); out[i] = F ? G.mul(F, m) : m; } return out; };
      return model;
    }

    /* Which leg steps when. Four: one after another, hind foot before the fore foot of the same side, then a trot. Six or
       more in pairs: neighbours take turns (alternating tripods). An odd number: round the body, every second one, so that the
       two beside a lifted leg are always down. */
    function gait(legs, ch) {
      var n = legs.length, ph;
      if (n === 4 && legs.every(function (l) { return l.side !== 'C'; })) return { walk: { phases: legs.map(function (l) { return l.side === 'R' ? l.nr === 1 ? 0.75 : 0 : l.nr === 1 ? 0.25 : 0.5; }), duty: [0.76, 0.62] }, run: { phases: legs.map(function (l) { return (l.side === 'R') === (l.nr === 1) ? 0.5 : 0; }), duty: [0.52, 0.42] }, frRun: 0.5, frMax: 1.8 };
      if (n % 2 || legs.some(function (l) { return l.side === 'C'; })) { var a = ch.legs.map(function (l, i) { return [Math.atan2(l.rest[1], l.rest[0]), i]; }).sort(function (x, y) { return x[0] - y[0]; }); ph = []; a.forEach(function (q, i) { ph[q[1]] = frac(i * Math.floor(n / 2) / n); }); return { walk: { phases: ph, duty: [0.76, 0.64] }, run: null, frRun: 0.7, frMax: 0.7 }; }
      ph = legs.map(function (l) { return ((l.nr % 2 ? 0 : 0.5) + (l.side === 'R' ? 0 : 0.5)) % 1; }); return { walk: { phases: ph, duty: [0.70, 0.56] }, run: null, frRun: 0.7, frMax: 1.1 };
    }
    /* How far a foot may be carried back while it is down: as far as every leg reaches, from as far in front of its place to
       as far behind it, and no further than leaves the feet of one side clear of each other at every moment of the stride. */
    function room(ch, high) {
      var L = ch.L, n = ch.legs.length, reach = 1e9, far = 0, lo = 0.05 * L, hi = 2 * L, it, i, j, e, ph = ch.gait.walk.phases, du = ch.gait.walk.duty[1], clear = 2 * ch.thick + 0.02 * L;
      ch.legs.forEach(function (l) { var y = l.attach[1] + high, z = l.rest[1] - l.attach[2], x = Math.abs(l.rest[0] - l.attach[0]), w = Math.sqrt(Math.max(Math.pow(0.92 * 2 * l.upper, 2) - y * y - z * z, 0)); reach = Math.min(reach, 2 * Math.max(w - x, 0.1 * L)); far = Math.max(far, Math.hypot(l.rest[0], l.rest[1])); });
      function along(psi, T) { psi = frac(psi); if (psi < du) return T * (0.5 - psi / du); var s = (psi - du) / (1 - du); s = s * s * (3 - 2 * s); return T * (s - 0.5); }
      for (it = 0; it < 18; it++) { var T = 0.5 * (lo + hi), ok = T < reach; for (e = 0; ok && e < 48; e++) for (i = 0; ok && i < n; i++) for (j = i + 1; j < n; j++) { var a = ch.legs[i], b = ch.legs[j]; if (Math.hypot(a.rest[0] + along(e / 48 + ph[i], T) - b.rest[0] - along(e / 48 + ph[j], T), a.rest[1] - b.rest[1]) < clear) { ok = false; break; } } if (ok) lo = T; else hi = T; }
      var sets = []; ph.forEach(function (p) { if (!sets.some(function (q) { return Math.abs(wrap(2 * PI * (p - q))) < 0.1; })) sets.push(p); });
      return { gap: lo + clear, far: far, travel: lo, sets: sets.length };
    }
    return { is: is, open: open, STYLE: STYLE };
  };
});
