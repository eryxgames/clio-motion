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
   WingR_1 WingR_2 WingR_3 WingR_F1_1 ..., and a second pair behind it, WingR2_1 ... WingR2_F1_1 ...; Tail_1 ..., Tongue_1 ..., Head, Jaw, Gun, Shell, PincerR_1, PincerL_1. It faces +z with y up, as glTF has it.

   A leg may have two bones or more. The first two are solved for; the rest keep the ground: toes lie flat and curl in the
   air, what is above them tips as the leg goes back, a claw leans half as far as the leg does. Tails and tongues are
   chains: each link takes up its neighbour's turn a little later, and waves run along them in step with the feet.

   The mouth opens on command: inp.mouth, a number or 'bite', 'roar', 'reveal' (js/mouth.js). */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./wings.js'), require('./mouth.js')); else root.ClioCreature = factory(root.ClioWings, root.ClioMouth); })(typeof self !== 'undefined' ? self : this, function (MakeWings, Mouth) {
  'use strict';
  return function (M, G) {
    var Wings = MakeWings && MakeWings(M);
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
    function spring(s, to, w, z, dt) { for (var n = Math.max(1, Math.ceil(dt * w / 0.8)), h = dt / n; n-- > 0;) { s[1] += (w * w * (to - s[0]) - 2 * z * w * s[1]) * h; s[0] += s[1] * h; } }      // (a small body's are stiff: in more steps)
    function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
    function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
    function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
    function about(axis, angle) { var s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
    function part(q, k) { var w = clamp(q[3], -1, 1), s = Math.sqrt(1 - w * w); return s < 1e-6 ? [0, 0, 0, 1] : about([q[0] / s, q[1] / s, q[2] / s], k * 2 * Math.acos(Math.abs(w)) * (w < 0 ? -1 : 1)); }
    function between(a, b) { var c = cross(a, b), w = 1 + dot(a, b), l; if (w < 1e-6) return about(unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), PI); l = Math.sqrt(dot(c, c) + w * w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
    function frame(x, z) { x = unit(x); z = unit(off(z, x), [0, 0, 1]); var y = cross(z, x); return G.quat([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1]); }

    // how one of many is unlike the others, each from -1 to 1; number 0 is as the rules have it
    function ways(seed) { var x = Math.imul((seed >>> 0) ^ 0x9e3779b9, 2654435761) >>> 0; function r() { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return seed ? x / 2147483648 - 1 : 0; } r(); r(); return { seed: seed, pace: r(), much: r(), head: r(), tail: r(), at: 50 * (r() + (seed ? 1 : 0)) }; }

    var LEG = /^(Leg([RLC])(\d+))_(\d+)$/, BODY = /^(Body|Hips|Spine\d*|Chest)$/, FLESH = /^(Body|Hips|Spine\d*|Chest|Tail_1)$/;
    function is(g) { var n = g.nodes, legs = 0, body = 0, wings = 0; n.forEach(function (q) { if (LEG.test(q.name)) legs++; if (BODY.test(q.name)) body++; if (/^Wing[RL]_1$/.test(q.name)) wings++; }); return (legs >= 4 || wings === 2 && !!Wings) && body >= 1; }

    /* How it carries itself, by kind: tuck: how far its feet stand under the hips from where the file has them (0: where the
       file has them); low: how much lower than in the file it may carry itself, to stride out; wave: how far the spine turns with the steps; look: how much the head goes about; lift, bob, sway: as in the core */
    var STYLE = { creature: { curl: 3.1, tuck: 0.5, low: 0.14, wave: 0.10, look: 1, lift: 0.17, bob: 0.45, sway: 0.4, still: 1, thick: 0.065 }, machine: { tuck: 0, low: 0.06, wave: 0, look: 0, lift: 0.20, bob: 0.30, sway: 0.15, still: 0.25, thick: 0.05 } };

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
      // what else hangs from it: feelers, stumps, arms that do not walk; and wings, each an arm, a hand and fingers
      var hangs = []; nodes.forEach(function (q) { var m = /^((Feeler|Stub|Arm)[RLC]?\d*)(_1)?$/.exec(q.name); if (m && !hangs.some(function (c) { return c.name === m[1]; })) { var c = chain(m[1]); if (c) { c.kind = m[2]; hangs.push(c); } } });
      var wings = !Wings ? [] : ['R', 'L', 'R2', 'L2'].filter(function (s) { return name['Wing' + s + '_1'] != null; }).map(function (s) { var w = 'Wing' + s, f = [], i = 1; while (name[w + '_F' + i + '_1'] != null) { var c = [name[w + '_F' + i + '_1'], name[w + '_F' + i + '_2'], name[w + '_F' + i + '_end']].filter(function (x) { return x != null; }); f.push(c); i++; } var W = Wings.rig(s[0], p0, { arm: [name[w + '_1'], name[w + '_2'], name[w + '_3']], fingers: f }); W.key = s; return W; }), flies = wings.length >= 2 && legs.length < 4;
      var ground = 1e9; legs.forEach(function (l) { ground = Math.min(ground, l.end[1]); }); var hipUp = 0; legs.forEach(function (l) { hipUp = Math.max(hipUp, p0[l.bones[0]][1] - ground); }); ground = Math.min(ground, 0) < -Math.min(0.02, 0.04 * hipUp) ? ground : 0;

      // the sole of each foot: the lowest corner that hangs from the leg's last bones (a foot may be in the air in the file);
      // and some of the corners of each bone, for how thick the legs are
      var sole = {}, skin = {}, flesh = []; nodes.forEach(function (nd) { if (nd.mesh == null || nd.skin == null) return; g.json.meshes[nd.mesh].primitives.forEach(function (pr) {
        var a = pr.attributes; if (a.JOINTS_0 == null) return; var v = g.array(a.POSITION), J = g.array(a.JOINTS_0), W = g.array(a.WEIGHTS_0), N = a.NORMAL != null ? g.array(a.NORMAL) : null, sk = skins[nd.skin], m0 = G.mul(rest[sk.joints[0]], Array.prototype.slice.call(sk.ibm, 0, 16)), some = Math.max(1, Math.floor(v.length / 3 / 30000));
        for (var e = 0; e < v.length / 3; e++) {
          var b = 0, w = 0; for (var c = 0; c < 4; c++) if (W[4 * e + c] > w) { w = W[4 * e + c]; b = J[4 * e + c]; }
          var x = v[3 * e], y0 = v[3 * e + 1], z = v[3 * e + 2], y = m0[1] * x + m0[5] * y0 + m0[9] * z + m0[13], i = sk.joints[b]; if (!(y > sole[i])) sole[i] = y;
          if (e % some || w <= 0.5 * (W[4 * e] + W[4 * e + 1] + W[4 * e + 2] + W[4 * e + 3])) continue; (skin[i] = skin[i] || []).push({ p: [m0[2] * x + m0[6] * y0 + m0[10] * z + m0[14], y, -(m0[0] * x + m0[4] * y0 + m0[8] * z + m0[12])],
            n: N && unit([m0[2] * N[3 * e] + m0[6] * N[3 * e + 1] + m0[10] * N[3 * e + 2], m0[1] * N[3 * e] + m0[5] * N[3 * e + 1] + m0[9] * N[3 * e + 2], -(m0[0] * N[3 * e] + m0[4] * N[3 * e + 1] + m0[8] * N[3 * e + 2])]) });
        }
        // the faces of the body, each as its middle and its area along the way it faces
        var I = pr.indices != null ? g.array(pr.indices) : null, nf = (I ? I.length : v.length / 3) / 3, of = []; if (pr.mode != null && pr.mode !== 4) return; function at(i) { var x = v[3 * i], y = v[3 * i + 1], z = v[3 * i + 2]; return [m0[2] * x + m0[6] * y + m0[10] * z + m0[14], m0[1] * x + m0[5] * y + m0[9] * z + m0[13], -(m0[0] * x + m0[4] * y + m0[8] * z + m0[12])]; }
        function trunk(i) { if (of[i] == null) { var b = 0, w = -1; for (var c = 0; c < 4; c++) if (W[4 * i + c] > w) { w = W[4 * i + c]; b = J[4 * i + c]; } of[i] = FLESH.test(nodes[sk.joints[b]].name); } return of[i]; }
        for (var f = 0; f < nf; f++) { var i0 = I ? I[3 * f] : 3 * f, i1 = I ? I[3 * f + 1] : 3 * f + 1, i2 = I ? I[3 * f + 2] : 3 * f + 2; if (!trunk(i0) || !trunk(i1) || !trunk(i2)) continue; var A = at(i0), B = at(i1), C = at(i2); flesh.push([mul(add(add(A, B), C), 1 / 3), mul(cross(sub(B, A), sub(C, A)), 0.5)]); }
      }); });
      // ---- the legs: what of each is solved for, where it touches the ground, how far it reaches
      if (!flies) {
      var L0 = 0; legs.forEach(function (l) { L0 += len(sub(p0[l.bones[0]], l.end)) / legs.length; });
      legs.forEach(function (l) {
        var b = l.bones, m = b.length; l.p = b.map(function (q) { return p0[q]; }).concat([l.end]); l.two = Math.min(2, m); l.toes = m > 3 ? m - 1 : -1;      // (toes: a last bone that lies on the ground)
        var t = l.toes > 0 ? l.p[l.toes] : l.end, floor = Math.min(l.end[1], t[1]); for (var fb = 2; fb < m; fb++) if (sole[b[fb]] < floor) floor = sole[b[fb]]; l.c0 = [t[0], floor, t[2]]; l.l1 = len(sub(l.p[1], l.p[0])); l.l2 = m > 1 ? len(sub(l.p[2], l.p[1])) : 0;
        // what is beyond the ankle can be tipped about the point it stands on, and adds that much to the reach
        var T = l.p[2], A = l.toes > 0 ? l.p[l.toes] : l.c0; l.r = m > 2 ? len(sub(T, A)) : 0; l.most = 0.985 * (l.l1 + l.l2); l.least = 1.02 * Math.abs(l.l1 - l.l2); l.reach = 0.95 * (l.l1 + l.l2) + 0.95 * l.r + (l.toes > 0 ? 0.6 * (A[1] - floor) : 0); l.h = l.p[0][1] - floor;
        // which way its knee points: off the line from hip to ankle
        var d = unit(sub(T, l.p[0])), kn = off(sub(l.p[1], l.p[0]), d); l.d0 = d; l.k0 = len(kn) > 1e-4 ? unit(kn) : unit(off([0, 1, 0], d), [1, 0, 0]); l.n0 = cross(d, l.k0);
        l.f = [frame(sub(l.p[1], l.p[0]), l.n0), m > 1 ? frame(sub(T, l.p[1]), l.n0) : null]; l.knee = 0; l.balls = balls(l, skin, p0, L0); l.outward = cross(d, l.k0)[2] * (l.side === 'L' ? -1 : 1) >= 0 ? 1 : -1;      // (outward: which way round the knee has to go to point away from the body)
      });
      // pairs are made even: a model may stand in the middle of a step
      var hip = {}; legs.forEach(function (l) { var o2 = legs.filter(function (q) { return q !== l && q.nr === l.nr && q.side !== l.side && l.side !== 'C' && q.side !== 'C'; })[0], a = l.p[0], c = l.c0, b = o2 ? o2.p[0] : a, e = o2 ? o2.c0 : c, s = l.side === 'C' ? 0 : l.side === 'R' ? 1 : -1; hip[l.name] = { x: 0.5 * (a[0] + b[0]), y: 0.5 * (a[1] - c[1] + b[1] - e[1]) + ground, z: s * 0.5 * (Math.abs(a[2]) + Math.abs(b[2])), cx: 0.5 * (c[0] + e[0]), cz: s ? s * 0.5 * (Math.abs(c[2]) + Math.abs(e[2])) : 0.5 * (c[2] + e[2]), reach: Math.min(l.reach, o2 ? o2.reach : 1e9) }; });
      var r0 = [0, 0, 0]; legs.forEach(function (l) { var h = hip[l.name]; r0[0] += h.x / legs.length; r0[1] += h.y / legs.length; });
      var L = 0; legs.forEach(function (l) { L += 0.5 * (hip[l.name].y - ground + hip[l.name].reach) / legs.length; });
      // ---- the character: the core's plainest body with many legs, with these legs under it
      var four = legs.length <= 4, ch = {}, base = M.CHARACTERS[four ? 'quad' : 'spider']; for (k in base) ch[k] = base[k]; delete ch.saddle; delete ch.room;
      ch.id = 'creature'; ch.finest = Math.min(0.1 * Math.sqrt(L / GRAV), 1 / 30); ch.loose = kind === 'machine' ? 0.6 : legs.length > 4 ? 1.6 : 1.15; ch.label = ex.name || 'Creature'; ch.L = L; ch.rootHeight = r0[1] - ground; ch.crouchDrop = 0.25; ch.runDrop = 0.02; ch.jumpH = four ? 0.5 : 0.15; ch.bob = st.bob; ch.sway = st.sway; ch.liftWalk = st.lift; ch.liftRun = 1.15 * st.lift; ch.runStride = 1.05; ch.thick = st.thick * L; ch.viewH = 2.2 * L;
      // on four legs a hind foot comes down where the fore foot stood: just outside it, so that neither waits for the other
      if (four) legs.forEach(function (l) { var f = legs.filter(function (q) { return q.side === l.side && q.nr === l.nr - 1; })[0], out = f && Math.abs(hip[f.name].cz) + 2 * ch.thick + 0.03 * L; if (f && Math.abs(hip[l.name].cz) < out) hip[l.name].cz = (hip[l.name].cz < 0 ? -1 : 1) * out; });
      ch.legs = legs.map(function (l) {
        var h = hip[l.name], reach = h.reach / 0.985, x = h.cx + st.tuck * (h.x - h.cx), z = h.cz;
        // no further out than it can stand and still step
        var most = Math.sqrt(Math.max(Math.pow(0.93 * reach, 2) - Math.pow(h.y - ground, 2), 0)), dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz); if (d > most && d > 0) { dx *= most / d; dz *= most / d; }
        return { name: l.name, side: l.side === 'L' ? -1 : 1, attach: [h.x - r0[0], h.y - r0[1], h.z], rest: [h.x + dx - r0[0], h.z + dz], upper: 0.5 * reach, lower: 0.5 * reach, pole: [0, 1, 0], foot: null };
      });
      ch.gait = gait(legs, ch); var tall = ch.rootHeight, low; for (low = 0; low <= st.low + 1e-9; low += 0.02) { ch.rootHeight = tall * (1 - low); ch.room = room(ch, ch.rootHeight); if (ch.room.travel > 0.75 * L) break; }
      var clear = o.clear === false ? null : settle();
      ch.vmax = Math.min(Math.sqrt(ch.gait.frMax * GRAV * L), ch.room.travel / ((ch.gait.run || ch.gait.walk).duty[1] * 0.27 * 2 * PI * Math.sqrt(L / GRAV)));      // (and no faster than its legs can be brought round)
      } else {
        // a body that lives in the air: no legs for the core, a way of its own to go, and measures from its wings
        var span = wings[0].span + wings[1].span, area = 0, low0 = 1e9, k2; wings.forEach(function (w) { var tips = w.fingers.map(function (f) { return p0[f[f.length - 1]]; }), a = [p0[w.arm[2]]].concat(tips), S0 = p0[w.arm[0]], i2; for (i2 = 0; i2 + 1 < a.length; i2++) area += 0.5 * len(cross(sub(a[i2], S0), sub(a[i2 + 1], S0))); });
        span += 0.35 * (len(sub(p0[wings[0].arm[2]], p0[wings[0].arm[0]])) + len(sub(p0[wings[1].arm[2]], p0[wings[1].arm[0]])));      // (in the file they may be held up)
        for (k2 in sole) low0 = Math.min(low0, sole[k2]); ground = Math.min(low0, 0) < 1e8 ? low0 : 0; var r0 = mul(p0[spine[0]], 1 / spine.length); spine.slice(1).forEach(function (q) { r0 = add(r0, mul(p0[q], 1 / spine.length)); }); r0[2] = 0; var L = 0.25 * span, ch = {}, k3; for (k3 in M.CHARACTERS.spider) ch[k3] = M.CHARACTERS.spider[k3];
        legs = []; ch.id = 'creature'; ch.kind = 'wings'; ch.label = ex.name || 'Creature'; ch.L = L; ch.legs = []; ch.rootHeight = r0[1] - ground; ch.jumpH = 0; ch.thick = 0.05 * L; ch.viewH = 2.2 * L; ch.wing = { span: span, area: area, big: o.big || ex.big || 5, r: r0[1] - ground + 0.12 * span, vmax: 1.6 * span, pairs: wings.length > 2 ? 2 : 1, rear: o.rear || ex.rear || 0 }; ch.vmax = ch.wing.vmax; ch.own = Wings.step; var clear = null, four = false;
      }
      var lo = 1e9, hi = -1e9; g.nodes.forEach(function (nd) { if (nd.mesh == null) return; g.json.meshes[nd.mesh].primitives.forEach(function (pr) { var a = g.json.accessors[pr.attributes.POSITION]; if (a.min && nd.skin != null) { lo = Math.min(lo, a.min[1]); hi = Math.max(hi, a.max[1]); } }); });

      var parentOf = nodes.map(function (q) { return q.parent; }), has = {}; spine.forEach(function (q) { has[q] = 1; });
      // the spine's own legs, for how it turns with the steps: the right leg that hangs from each piece
      var sp = spine.map(function (q) { var r = null; legs.forEach(function (l, e) { if (l.from === q && l.side === 'R') r = e; }); return { i: q, leg: r }; });
      var pinAxis = pin.length > 1 ? unit(cross(sub(pin[0].end, p0[pin[0].bones[0]]), sub(pin[1].end, p0[pin[1].bones[0]]))) : [0, 0, 1];
      var gape = jaw && head ? Math.acos(clamp(dot(unit(sub(jaw.end, p0[jaw.bones[0]])), unit(sub(head.end, p0[head.bones[0]]))), -1, 1)) : 0.4;
      // the mouth: the jaw, and what else the file says belongs to it, each with all that hangs from it
      var mouth = Mouth ? Mouth.read(g.json.asset && g.json.asset.extras, o, jaw ? gape : null) : {}, lips = [], kids = nodes.map(function () { return []; }); g.order.forEach(function (i) { var a = nodes[i].parent; if (a >= 0) kids[a].push(i); });
      function under(i) { return kids[i].reduce(function (l, c) { return l.concat(under(c)); }, [i]); } Object.keys(mouth).forEach(function (k) { if (name[k] == null) delete mouth[k]; else if (!jaw || name[k] !== jaw.bones[0]) lips.push({ i: name[k], m: mouth[k], all: under(name[k]) }); });
      var chew = jaw && mouth.Jaw || null, opens = !!(chew || lips.length), maw = jaw ? [jaw.from, mul(add(p0[jaw.bones[0]], jaw.end), 0.5)] : lips.length ? [nodes[lips[0].i].parent, lips.reduce(function (a, l) { return add(a, mul(p0[l.i], 1 / lips.length)); }, [0, 0, 0])] : null; if (opens) ch.mouth = Mouth.step;

      /* Legs that do not go through each other. Each leg is a row of balls as thick as its surface; the walk is played through
         on them, and the places of the feet, the way the knees point, the order of the steps, the height and the stride are
         changed until no two balls come closer than they may: than touching, or than they are in the file. */
      function settle() {
        var N = legs.length, pairs = [], nrs = [], best, now, i, j;
        legs.forEach(function (l) { if (nrs.indexOf(l.nr) < 0 && l.side !== 'C') nrs.push(l.nr); });
        for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) legs[i].balls.forEach(function (a, x) { legs[j].balls.forEach(function (b, y) { pairs.push([i, x, j, y, Math.min(a.r + b.r + 0.02 * L, len(sub(a.c, b.c)))]); }); });
        // how far a point is outside the body (less than nothing: inside)
        var gap = field(flesh, L), long = N > 4 || kind === 'machine';
        legs.forEach(function (l) { l.balls.forEach(function (b) { var g = gap(b.c); b.g = b.j || long && g > 0.4 * b.r ? Math.min(b.r, g) : -1e9; }); });      // (a thigh that is part of the body stays that; one that has come out of it stays out)
        var first = { high: ch.rootHeight / tall, travel: ch.room.travel, lag: 0, at: {}, wave: 0 }; nrs.forEach(function (nr) { first.at[nr] = { out: 0, fore: 0, knee: 0 }; });
        var rest1 = ch.legs.map(function (l) { return l.rest.slice(); }), gait1 = ch.gait, many = !gait1.run && N > 4 && N % 2 === 0;
        var sway = st.wave * (four ? 1 : 0.45), lead = legs.map(function (l, i) { var r = i; legs.forEach(function (o, e) { if (o.from === l.from && o.side === 'R') r = e; }); return r; });      // (the spine turns with the right leg of each girdle)
        var bend = legs.map(function (l) { var e = spine.indexOf(l.from); return kind === 'machine' || e < 0 || spine.length < 2 ? 0 : e / (spine.length - 1) - 0.4; });

        function lay(w) {      // puts a choice into the character
          ch.legs.forEach(function (cl, i) { var l = legs[i], a = w.at[l.nr], s = l.side === 'L' ? -1 : 1; if (l.side === 'C' || !a) return; cl.rest = [rest1[i][0] + a.fore, rest1[i][1] + s * a.out]; l.knee = a.knee * l.outward; });
          ch.rootHeight = tall * w.high; ch.gait = !w.wave ? gait1 : { walk: { phases: legs.map(function (l) { return frac((nrs.indexOf(l.nr)) * -w.lag + (l.side === 'R' ? 0 : 0.5)); }), duty: [0.76, 0.64] }, run: null, frRun: gait1.frRun, frMax: gait1.frMax };
        }
        function along(psi, du, T) { if (psi < du) return [T * (0.5 - psi / du), 0]; var s = (psi - du) / (1 - du), u = s * s * (3 - 2 * s); return [T * (u - 0.5), Math.sin(PI * s)]; }
        function cost(w, fine, few) {
          lay(w); var c = 0, most = 0, deep = 0, un = [0, 0, 0, 1], turns = fine ? 24 : few ? 8 : 12, R = room(ch, ch.rootHeight, true), T = w.travel, sets = [[ch.gait.walk, 0, T], [ch.gait.walk, 1, T]]; if (ch.gait.run) sets[1] = [ch.gait.run, 1, T]; if (T > R) c += 40 * Math.pow((T - R) / L, 2);
          sets.concat([[ch.gait.walk, 0, 0], [ch.gait.run || ch.gait.walk, 0, 0.9 * T, 0.35]]).forEach(function (g) {      // (slow, fast, standing, and in a turn)
            var du = g[0].duty[g[1]], T = g[2], es = T ? turns : 1; for (var e = 0; e < es; e++) {
              var at = legs.map(function (l, i) {
                var cl = ch.legs[i], a = T ? along(frac(e / es + g[0].phases[i]), du, T) : [0, 0], w = a[1], f = g[3] ? -g[3] * a[0] / T : 0, fx = cl.rest[0] + a[0], fz = cl.rest[1], cf = Math.cos(f), sf = Math.sin(f), qf = T ? about([0, 1, 0], (g[3] ? -0.7 * g[3] * bend[i] : 0) + sway * Math.cos(2 * PI * (e / es + g[0].phases[lead[i]] - 0.04))) : un, fr = p0[l.from], hh = add(fr, turn(qf, sub(l.p[0], fr))), H = [hh[0] - r0[0], hh[1] - r0[1] + ch.rootHeight, hh[2]], k = limb(l, H, qf, [cf * fx + sf * fz, w * st.lift * L, cf * fz - sf * fx], un, [0, 0, 1], w * w, false);
                if (k.over > 0) c += 40 * Math.pow(k.over / L, 2); return l.balls.map(function (b) { return add(k.t[b.j], turn(k.q[b.j], b.s)); });
              });
              for (var i = 0; i < pairs.length; i++) { var q = pairs[i], x = at[q[0]][q[1]], y = at[q[2]][q[3]], d = q[4], a = x[0] - y[0], b = x[1] - y[1], z = x[2] - y[2], r = a * a + b * b + z * z; if (r < d * d) { r = d - Math.sqrt(r); if (r > most) most = r; c += r * r / (L * L) * 100 / es; } }
              if (fine || !(e % 2)) legs.forEach(function (l, i) { if (l.side === 'L') return; l.balls.forEach(function (b, k) { if (b.g < -1e8) return; var c1 = at[i][k], r = b.g - gap([c1[0] + r0[0], c1[1] + r0[1] - ch.rootHeight, c1[2]]); if (r > 0) { if (r > deep) deep = r; c += 1.5 * r * r / (L * L) * 100 / es; } }); });
              // it has to stand on what is down: the middle of the body inside the feet
              if (N > 4 && T) { var f = ch.legs.map(function (cl, i) { var p = frac(e / es + g[0].phases[i]); return p < du ? [cl.rest[0] + along(p, du, T)[0], cl.rest[1]] : null; }).filter(Boolean), m = inside(f); if (m < 0.04 * L) c += Math.pow((0.04 * L - m) / L, 2) * 10; }
            }
          });
          nrs.forEach(function (nr) { var a = w.at[nr]; c += 0.10 * Math.pow(a.out / L, 2) + 0.10 * Math.pow(a.fore / L, 2) + 0.004 * a.knee * a.knee; }); c += 0.4 * Math.pow(Math.max(0, 0.75 * L - T) / L, 2) + 0.05 * Math.pow(1 - w.high, 2);
          return { c: c, most: most, deep: deep };
        }
        function inside(f) { var m = 1e9; if (f.length < 3) return -L; for (var a = 0; a < 24; a++) { var x = Math.cos(a * PI / 12), y = Math.sin(a * PI / 12), h = -1e9; f.forEach(function (q) { h = Math.max(h, q[0] * x + q[1] * y); }); m = Math.min(m, h); } return m; }
        function copy(w) { var c = { high: w.high, travel: w.travel, lag: w.lag, wave: w.wave, at: {} }; nrs.forEach(function (nr) { var a = w.at[nr]; c.at[nr] = { out: a.out, fore: a.fore, knee: a.knee }; }); return c; }
        // one knob after another, a step up or down, longer steps while it helps and shorter ones when it does not
        function search(w, few, rounds) {
          var fine = few ? 1 : 0.5, knobs = [['travel', 0.10 * L * fine, least, 1.2 * L], ['high', 0.03, 1 - st.low, 1]], v = cost(w, false, few).c, k, tries = 1; if (w.wave) knobs.push(['lag', 0.05, 0.08, 0.42]);
          nrs.forEach(function (nr) { knobs.push(['out', 0.06 * L * fine, -0.15 * L, 0.45 * L, nr], ['fore', 0.06 * L * fine, -0.4 * L, 0.4 * L, nr], ['knee', 0.25 * fine, -0.5, 1.2, nr]); });
          for (k = 0; k < rounds; k++) knobs.forEach(function (q) {
            var dir = q[5] || 1; for (var s = 0; s < 2; s++) { var t = copy(w), o = q[4] != null ? t.at[q[4]] : t, x = clamp(o[q[0]] + dir * q[1], q[2], q[3]); if (x !== o[q[0]]) { o[q[0]] = x; var c = cost(t, false, few).c; tries++; if (c < v - 1e-7) { v = c; w = t; q[5] = dir; q[1] *= 1.3; return; } } dir = -dir; } q[1] *= 0.5;
          });
          return { w: w, v: v, tries: tries };
        }
        var least = 0.12 * L; now = cost(first, true); if (now.most < 0.012 * L && now.deep < (kind === 'machine' ? 0.05 : 0.10) * L) {      // (what is soft hides a little of it)
          lay(first); return { before: now.most, after: now.most, deep: now.deep, tries: 1 }; }
        if (now.most < 0.012 * L) least = Math.max(least, Math.min(0.8 * first.travel, 0.8 * L));      // (legs that only brush the body do not have to trip along for it)
        // from several places, since the first answer found is seldom the best: knees as in the file or turned out, both orders of the steps
        var starts = [], tries = 0; [0, 0.5, 0.9].forEach(function (knee) { [0, 1].forEach(function (wave) { if (wave && !many) return; var w = copy(first); w.wave = wave; w.lag = 0.2; w.travel = Math.max(0.6 * L, least); nrs.forEach(function (nr) { w.at[nr].knee = knee; }); starts.push(w); }); });
        starts.map(function (w) { var r = search(w, true, 5); tries += r.tries; return r; }).sort(function (a, b) { return a.v - b.v; }).slice(0, 2).forEach(function (r) { r = search(r.w, false, 9); tries += r.tries; if (!best || r.v < best.v) best = r; }); best.tries = tries;
        var end = cost(best.w, true); while (end.most > 0.03 * L && best.w.travel > Math.max(0.2 * L, least)) { best.w.travel *= 0.94; end = cost(best.w, true); }
        lay(best.w); ch.room = room(ch, ch.rootHeight); ch.room.travel = best.w.travel;
        return { before: now.most, after: end.most, was: now.deep, deep: end.deep, cost: best.v, tries: best.tries, choice: best.w };
      }

      /* One leg: hung at H from a body turned by qf, its foot at `at`, turned by Qg; Z: the body's side; wave: how far it is
         through the air; l.knee: how far the knee is turned round the line from hip to ankle. */
      function limb(l, H, qf, at, Qg, Z, wave, air) {
        var m = l.bones.length;
        var u0 = turn(Qg, unit(sub(l.c0, l.p[0]))), u1 = unit(sub(at, H)), sweep = between(u0, u1), Q = [], O = { q: [], t: [], over: 0, far: 0 }, P = [], j, prev = at;
        // from the ground up: what is beyond the ankle
        for (j = m - 1; j >= 2; j--) {
          var ks = j === l.toes ? 0 : l.toes > 0 ? 0.45 : 0.5, curl = j === l.toes ? -0.75 * wave : -0.35 * wave * (kind === 'machine' ? 0.4 : 1); if (air) curl = -0.4;
          Q[j] = qmul(about(Z, curl), qmul(part(sweep, ks), Qg)); if (j === l.toes) { P[j] = add(at, turn(Q[j], sub(l.p[j], l.c0))); prev = P[j]; } else P[j] = add(prev, turn(Q[j], sub(l.p[j], j === m - 1 ? l.c0 : l.p[j + 1]))), prev = P[j];
        }
        var T = m > 2 ? P[2] : at, l1 = l.l1, l2 = l.l2 || 1e-6, most = 0.9995 * (l1 + l2);
        if (m > 2) {      // too far off, or too near, for the first two: the rest tips over the point it stands on until they are not
          var A = l.toes > 0 ? P[l.toes] : at, ah = sub(H, A), D = len(ah), at0 = sub(T, A), want = clamp(len(sub(T, H)), l.least, l.most);
          if (Math.abs(want - len(sub(T, H))) > 1e-9 && l.r > 1e-6) {
            var ux = unit(ah), uy = unit(off(at0, ux), turn(qf, l.k0)), ca = clamp((l.r * l.r + D * D - want * want) / (2 * l.r * D), -1, 1), to = add(mul(ux, ca), mul(uy, Math.sqrt(1 - ca * ca))), tip = between(unit(at0), to);
            for (j = 2; j < (l.toes > 0 ? l.toes : m); j++) { Q[j] = qmul(tip, Q[j]); P[j] = add(A, turn(tip, sub(P[j], A))); } T = P[2];
          }
        }
        var dv = sub(T, H), d = len(dv); O.over = d - most; O.far = d - 0.994 * most; d = clamp(d, 1.001 * Math.abs(l1 - l2), most); dv = unit(dv);
        // the first two: the knee stays on the side it is on in the file, turned with the leg
        var Qh = qmul(between(turn(qf, l.d0), dv), qf), kn = unit(off(turn(Qh, l.k0), dv)); if (l.knee) kn = turn(about(dv, l.knee), kn); var nn = cross(dv, kn), c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), K = add(H, add(mul(dv, l1 * c), mul(kn, l1 * Math.sqrt(1 - c * c)))), T1 = add(H, mul(dv, d));
        O.q[0] = qmul(frame(sub(K, H), nn), qinv(l.f[0])); O.t[0] = H; if (m > 1) { O.q[1] = qmul(frame(sub(T1, K), nn), qinv(l.f[1])); O.t[1] = K; }
        for (j = 2; j < m; j++) { O.q[j] = Q[j]; O.t[j] = j === 2 ? T1 : add(O.t[j - 1], turn(Q[j - 1], sub(l.p[j], l.p[j - 1]))); }
        return O;
      }

      function pose(p, S) {
        var q = new Array(n), t = new Array(n), up = p.up || p.u || [0, 1, 0], X = unit(p.axis || [Math.cos(p.heading), 0, Math.sin(p.heading)]), Z = unit(cross(X, up)), Rb = frame(X, Z), U = cross(Z, X), tm = S ? S.t : 0, v = S ? S.v || 0 : 0, om = S ? S.om || 0 : 0, moving = smooth(0.02, 0.25, v / Math.sqrt(GRAV * L)), life = S && S.lifeNow != null ? S.lifeNow : 1, Tn = 2 * PI * Math.sqrt(L / GRAV);
        var ph = S && S.stats && S.stats.phases || ch.gait.walk.phases, phase = S ? S.phase : 0, C = S ? S.creature || (S.creature = { t: tm, link: {}, y: p.root[1] }) : { t: tm, link: {}, y: p.root[1] }, dt = clamp(tm - C.t, 0, 0.1), root = sub(p.root, [0, C.sink || 0, 0]), far = 0; C.t = tm;      // (sink: the hips give way when a foot is far out)
        // whose ways it has (S.seed): its life runs by a clock of its own, a little faster or slower, and it carries head and tail as it likes
        var I = C.own && C.own.seed === (S && S.seed || 0) ? C.own : (C.own = ways(S && S.seed || 0)), lt = tm * (1 + 0.10 * I.pace) + I.at;
        // slow and never quite the same again: three waves whose lengths do not fit
        function drift(w, s) { return (Math.sin(w * lt + s) + 0.6 * Math.sin(1.618 * w * lt + 2.1 * s) + 0.4 * Math.sin(2.71 * w * lt + 3.7 * s)) / 2; }
        // ---- the weight on the legs: the body gives a little under every foot that takes its share, leans to where a foot is
        // missing, dips its nose when it brakes, and rocks once before it stands. A machine on stiff joints rings longer than an animal
        var W = C.w || (C.w = { y: [0, 0], roll: [0, 0], nod: [0, 0], hr: [0, 0], hn: [0, 0], up: [], v: v, a: 0, look: [0, 0], next: 0, from: [0, 0], to: [0, 0], at: 0 }), robot = kind === 'machine', soft = p.wing ? 0 : life * (robot ? 1 : 0.45), om0 = (robot ? 27 : 24) / Tn, wing = p.wing, zeta = robot ? 0.26 : 0.55;
        if (dt > 0 && soft > 0 && p.legs.length === legs.length) {
          var lean = 0, tip = 0, pace = clamp(0.35 + 0.65 * v / (0.5 * ch.vmax), 0.35, 1.3); W.a += ((v - W.v) / dt - W.a) * decay(14 / Tn, dt); W.v = v;
          legs.forEach(function (l, e) {
            var lg = S && S.legs && S.legs[e], air = !!(lg && lg.swing) && !p.legs[e].planted, sd = l.side === 'R' ? 1 : -1, x = clamp((l.p[0][0] - r0[0]) / L, -1, 1), part = 2 / legs.length;
            if (W.up[e] && !air) { W.y[1] -= (robot ? 1.9 : 0.34) * part * pace * L / Tn; W.roll[1] += sd * (robot ? 0.34 : 0.22) * part * pace / Tn; W.nod[1] -= x * (robot ? 0.34 : 0.20) * part * pace / Tn; W.hn[1] -= 0.16 * part * pace / Tn; }
            if (air) { lean += sd * part; tip += x * part; } W.up[e] = air;
          });
          spring(W.y, 0, om0, zeta, dt); spring(W.roll, 0.011 * lean, om0, zeta, dt); spring(W.nod, -0.012 * tip + clamp(0.055 * W.a / GRAV * 4, -0.05, 0.05), 0.7 * om0, zeta, dt);
          // the head is held level, and is late: what the body did is made good a moment after, and a little too much
          spring(W.hr, -0.85 * W.roll[0], 0.8 * om0, 0.5, dt); spring(W.hn, -0.85 * W.nod[0], 0.8 * om0, 0.5, dt);
        }
        // whoever stands shifts his weight from one side to the other; the feet stay where they are
        if (!wing && life > 0) root = add(root, add(mul(Z, 0.016 * L * life * (1 - moving) * (robot ? 0.5 : 1) * drift(0.42, 9)), mul(X, 0.012 * L * life * (1 - moving) * (robot ? 0.5 : 1) * drift(0.33, 6))));
        root = add(root, mul(U, soft * W.y[0])); var tilt = soft > 0 ? qmul(about(X, soft * W.roll[0]), about(Z, soft * W.nod[0])) : null; var Rg = Rb; if (tilt) Rb = qmul(tilt, Rb);      // (the feet keep to the ground)
        // told to bite, roar or show its mouth, it goes at it with all of its body
        var mo = opens && S && S.mouth && (S.mouth.k > 0 || S.mouth.act) ? S.mouth : null, nod = mo ? mo.nod + (mo.up || 0) : 0; if (mo) { root = add(root, mul(X, 0.11 * L * mo.reach)); Rb = qmul(qmul(about(U, -(head ? 0.15 : 0.6) * mo.yaw), about(Z, (head ? 0.22 : 0.5) * nod)), Rb); }
        // a machine looks about as one does: still, then quickly somewhere else, then still again; and its drives put it right now and then
        if (robot && dt > 0 && life > 0) { if (tm > W.next) { W.from = W.look.slice(); W.to = [0.42 * drift(3.1, 1), 0.10 * drift(2.3, 4)]; W.at = tm; W.next = tm + (1.4 + 1.3 * Math.abs(drift(5, 7))) * Tn / 1.4; } var gone = smooth(0, 1, (tm - W.at) / (0.28 * Tn / 1.4)); W.look = [0, 1].map(function (k) { return W.from[k] + (W.to[k] - W.from[k]) * gone; }); }
        // what has no head looks about with all of itself
        if (!head && !gun && !wing && life > 0) Rb = qmul(qmul(about(U, life * (1 - 0.6 * moving) * (robot ? 0.35 * W.look[0] : 0.09 * drift(0.5, 2))), about(Z, life * (1 - 0.6 * moving) * (robot ? 0.35 * W.look[1] : 0.03 * drift(0.6, 5)))), Rb);
        function put(i, rot) { var a = parentOf[i]; q[i] = rot; t[i] = a >= 0 && t[a] ? add(t[a], turn(q[a], sub(p0[i], p0[a]))) : add(root, turn(rot, sub(p0[i], r0))); }
        // ---- the spine: each girdle turns with its legs, the front leads into a turn, the back breathes
        var ys = sp.map(function (s, e) { var w = s.leg != null ? st.wave * moving * (four ? 1 : 0.45) * Math.cos(2 * PI * (phase + ph[s.leg] - 0.04)) : null; return w; });
        ys.forEach(function (y, e) { if (y == null) { var a = e - 1, b = e + 1; while (a >= 0 && ys[a] == null) a--; while (b < ys.length && ys[b] == null) b++; ys[e] = [a, b]; } });
        ys = ys.map(function (y) { if (typeof y === 'number') return y; var a = typeof ys[y[0]] === 'number' ? ys[y[0]] : null, b = typeof ys[y[1]] === 'number' ? ys[y[1]] : null; return a == null && b == null ? 0 : a == null ? b : b == null ? a : 0.5 * (a + b); });
        var lead = kind === 'machine' ? 0 : -clamp(0.30 * om * Math.sqrt(L / 0.5), -0.4, 0.4), breath = st.still * life * Math.sin(2 * PI * lt / (2.6 * Tn / 1.4)) * 0.012;
        sp.forEach(function (s, e) { var f = sp.length > 1 ? e / (sp.length - 1) - 0.4 : 0; // on the wing the back gives with every beat, the hips a little after the shoulders
          var give = wing ? 0.075 * wing.R.flap * 0 + 0.05 * (1 - (S && S.air ? S.air.glide : 0)) * (S && S.air ? S.air.amp : 0.5) * Math.sin(2 * PI * (phase - 0.16 * (1 - e / Math.max(sp.length - 1, 1)))) * (e - 0.5 * (sp.length - 1)) : 0;
          put(s.i, qmul(qmul(about(U, ys[e] + lead * f), about(Z, breath * (e ? 1 : -0.5) + give)), Rb)); });
        if (wing) wings.forEach(function (w) { var o = w.pose(wing[w.key]), a = nodes[w.arm[0]].parent; w.arm.forEach(function (b) { put(b, qmul(q[a], o[b])); }); w.fingers.forEach(function (f) { f.forEach(function (b) { if (o[b]) put(b, qmul(q[a], o[b])); }); }); });
        // ---- the head stays level and looks about; the jaw works with the breath
        var g0 = p.gaze || p.mounts && p.mounts[0] && p.mounts[0].dir || X, gy = Math.atan2(-dot(g0, Z), dot(g0, X)), gp = Math.asin(clamp(dot(g0, U), -1, 1)), bow = wing && ch.wing.rear ? -1.35 * Math.max(0, p.nod || 0) : 0;      // (what rears up keeps its face to the front)
        if (head) head.bones.forEach(function (b, e) { var s = (e + 1) / head.bones.length, idle = st.look * life * (1 - 0.6 * moving); put(b, qmul(qmul(about(U, s * (0.7 * clamp(gy, -0.9, 0.9) + 1.3 * lead + 0.30 * (1 + 0.4 * I.much) * idle * drift(0.9, 1) + (robot ? life * (1 - 0.55 * moving) * W.look[0] : 0))), about(Z, s * (bow + 0.7 * clamp(bow ? 0 : gp, -0.6, 0.6) + 0.10 * (1 + 0.4 * I.much) * idle * drift(0.7, 4) + 0.06 * life * I.head + 0.02 * moving * Math.sin(4 * PI * phase)) + (robot ? s * life * (1 - 0.55 * moving) * W.look[1] : 0) + s * soft * W.hn[0])), qmul(about(X, s * soft * W.hr[0]), Rb))); if (mo) put(b, qmul(qmul(about(U, -0.85 * s * mo.yaw), about(Z, 0.8 * s * nod + 0.012 * s * mo.shake * Math.sin(47 * mo.t))), q[b])); });
        if (jaw) {
          // (how far it is up; a jaw that is shut in the file goes down a little instead, so that it does not go into the head)
          var puff = 0.16 + life * (0.09 * Math.sin(2 * PI * lt / (1.9 * Tn)) + 0.10 * drift(0.6, 2)) - 0.10 * smooth(0.5, 1, v / ch.vmax), hang = gape * puff, told = chew && chew.told; if (told) hang = chew.shut < -0.05 ? Math.min(hang, -chew.shut) : -(chew.wide - chew.shut) * clamp(0.5 * puff, 0, 0.2) - chew.shut;
          var drop = chew ? Mouth.angle(mo, chew, -hang, true) : -hang; put(jaw.bones[0], qmul(q[jaw.from], about(chew ? chew.axis : [0, 0, -1], drop)));
        }
        if (gun) put(gun.bones[0], qmul(qmul(about(Z, 0.8 * clamp(gp, -0.6, 0.8) + 0.05 * life * drift(0.5, 3) + soft * W.hn[0]), about(U, robot && !head ? life * (1 - 0.55 * moving) * W.look[0] : 0)), q[gun.from]));
        if (shell) { C.y += (p.root[1] - C.y) * decay(16 / Tn, dt); var sag = clamp((C.y - p.root[1]) / L, -0.03, 0.03); put(shell.bones[0], qmul(about(Z, -0.5 * sag), q[shell.from])); t[shell.bones[0]] = add(t[shell.bones[0]], mul(U, 0.35 * sag * L)); }
        // ---- chains: each link turns after the one before it, and waves run out along it
        tails.forEach(function (c) {
          var m = c.bones.length, tongue = /^Tongue/.test(c.name), s = C.link[c.name], par = q[c.from], bx = turn(par, [1, 0, 0]), yaw = Math.atan2(-bx[2], bx[0]), a, b, w = (tongue ? 11 : 9) / Tn, e; if (!s) s = C.link[c.name] = { a: c.bones.map(function () { return yaw; }), y: c.bones.map(function () { return p.root[1]; }) };
          for (e = 0, a = yaw, b = t[c.from][1]; e < m; e++) { s.a[e] += wrap(a - s.a[e]) * decay(w, dt); s.y[e] += (b - s.y[e]) * decay(1.6 * w, dt); a = s.a[e]; b = s.y[e]; }
          var A = (tongue ? 0.05 : four ? 0.16 : 0.10) * moving, Y = (tongue ? 0.30 : 0.16) * (1 + 0.4 * I.much) * life * (1 - 0.4 * moving), f = tongue ? 1.5 : 0.75; for (e = 0; e < m; e++) {
            var r = (e + 1) / m, lag = clamp(wrap(s.a[e] - yaw), -1.1 * r, 1.1 * r), rise = clamp((s.y[e] - t[c.from][1]) / L, -0.15, 0.15), y = lag + r * (A * Math.sin(2 * PI * phase - 2.6 * r + 0.6) + Y * drift(f, 1.7 - 2.2 * r)), z = r * (0.6 * Y * drift(0.8 * f, 5 - 2.0 * r) + (tongue ? 0.10 * life * Math.sin(2 * PI * lt / (1.9 * Tn) - 2 * r) : 0.10 * life * I.tail)) - 0.9 * rise * r + (wing && ch.wing.rear ? st.curl * smooth(0.1, 1, S && S.air ? S.air.slow : 0) * r : 0);
            put(c.bones[e], qmul(qmul(about(U, y), about(Z, tongue && mo ? z - 0.45 * Math.max(0, drop || 0) * mo.k + 0.16 * r * mo.shake * Math.sin(31 * mo.t - 3 * r) : z)), par));
          }
        });
        // ---- what hangs: it trails with the speed, swings after the body when that turns, tips or bobs, and is never quite still
        if (hangs.length) {
          var vy = dt > 0 ? (p.root[1] - (C.hy == null ? p.root[1] : C.hy)) / dt : 0; C.hy = p.root[1]; C.hv = (C.hv || 0) + (vy - (C.hv || 0)) * decay(20 / Tn, dt); var fwd = clamp(v / (ch.vmax || 1), 0, 1), gain = clamp((S && S.a || 0) * 0.05, -0.2, 0.2);
          hangs.forEach(function (c, h) {
            var par = q[c.from], m = c.bones.length, bx = turn(par, [1, 0, 0]), yaw = Math.atan2(-bx[2], bx[0]), tilt = Math.asin(clamp(bx[1], -1, 1)), s = C.link[c.name] || (C.link[c.name] = { a: c.bones.map(function () { return yaw; }), n: c.bones.map(function () { return tilt; }), v: c.bones.map(function () { return 0; }) }), a = yaw, b = tilt, u = C.hv, e, w = (c.kind === 'Feeler' ? 6 : 11) / Tn, d0 = c.d0 || (c.d0 = unit(sub(c.end, p0[c.bones[0]]))), down = Math.max(0, -d0[1]), long = c.kind === 'Feeler' ? 1 : c.kind === 'Arm' ? 0.55 : 0.3;
            for (e = 0; e < m; e++) {
              s.a[e] += wrap(a - s.a[e]) * decay(w, dt); s.n[e] += (b - s.n[e]) * decay(w, dt); s.v[e] += (u - s.v[e]) * decay(1.5 * w, dt); a = s.a[e]; b = s.n[e]; u = s.v[e]; var r = (e + 1) / m, id = 1.7 * h;
              var y2 = clamp(wrap(s.a[e] - yaw), -0.9, 0.9) * long + long * life * 0.16 * r * drift(0.55, id - 1.6 * r), z2 = -down * long * (0.95 * fwd * (0.4 + 0.6 * r) + gain) + clamp(s.n[e] - tilt, -0.6, 0.6) * long - clamp(0.55 * (s.v[e] - C.hv) / Math.sqrt(GRAV * L) * 3, -0.35, 0.35) * r * long + long * life * 0.13 * r * drift(0.7, id + 4 - 1.9 * r);
              if (c.kind === 'Arm' && wing && ch.wing.rear) z2 -= 1.2 * Math.max(0, p.nod || 0) * (e ? 0.8 : 1);      // (its arms hang while it is reared up)
              if (c.kind === 'Arm') z2 += e === 1 ? 0.35 * fwd : e === 2 ? -0.25 * fwd + 0.10 * life * drift(0.8, id) : 0;
              put(c.bones[e], qmul(qmul(about(U, y2), about(Z, z2)), par));
            }
          });
        }
        pin.forEach(function (c, e) { var w = 0.10 + 0.16 * life * smooth(0.1, 0.8, drift(1.1, 2.2)) - 0.10 * life; c.bones.forEach(function (b, i) { put(b, qmul(q[parentOf[b]], about(pinAxis, (e ? 1 : -1) * w * (i ? 0.6 : 1)))); }); });
        // ---- the rest of the mouth
        lips.forEach(function (c) {
          var a = nodes[c.i].parent, P = q[a]; if (!P) return; if (!q[c.i]) put(c.i, P); if (!mo) return; var D = qmul(qmul(P, about(c.m.axis, Mouth.angle(mo, c.m, 0, false))), qinv(P));
          c.all.forEach(function (b) { if (q[b]) put(b, qmul(D, q[b])); });
        });
        if (S && maw && q[maw[0]]) S.mouthAt = add(t[maw[0]], turn(q[maw[0]], sub(maw[1], p0[maw[0]])));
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
          var hd = lg && lg.hd != null && S.h != null ? clamp(wrap(lg.hd - S.h), -0.7, 0.7) * (sw ? air ? 0 : 1 - smooth(0, 0.7, s) : 1) : 0, Qg = qmul(about(U, -hd), Rg);
          var w = limb(l, H, q[l.from], at, Qg, Z, sw ? Math.pow(Math.sin(PI * clamp(s, 0, 1)), 2) : 0, air); if (S && w.over > 0) C.over = Math.max(C.over || 0, w.over); far = Math.max(far, w.far);
          for (var j = 0; j < m; j++) { q[b[j]] = w.q[j]; t[b[j]] = w.t[j]; }
        });
        C.sink = clamp((C.sink || 0) + (far > 0 ? 1.5 * far * decay(60, dt) : -(C.sink || 0) * decay(5 / Tn, dt)), 0, 0.12 * L);
        g.order.forEach(function (i) { if (q[i]) return; var a = parentOf[i]; if (a >= 0 && q[a]) { q[i] = q[a]; t[i] = add(t[a], turn(q[a], sub(p0[i], p0[a]))); } else { q[i] = [0, 0, 0, 1]; t[i] = p0[i].slice(); } });
        return { q: q, t: t };
      }
      var animated = g.order.filter(function (i) { return has[i] || lips.some(function (c) { return c.i === i; }) || legs.concat(tails, hangs, wings.map(function (w) { return { bones: w.arm.concat.apply(w.arm, w.fingers.map(function (f) { return f.slice(0, 2); })) }; }), pin, [head, jaw, gun, shell].filter(Boolean)).some(function (c) { return c.bones.indexOf(i) >= 0; }); });
      var model = { glb: g, nodes: nodes, skins: skins, rest: rest, order: g.order, rest0: p0, character: ch, scale: 1, base: 'creature', kind: kind, creature: true, toCharacter: toCharacter, fromCharacter: fromCharacter, bones: { hips: spine[0], arm: [{ fingers: [] }, { fingers: [] }], leg: [{}, {}], spine: spine.slice(1), neck: [], head: head ? head.bones[0] : null, eyes: [null, null] }, animated: animated, legs: legs, clear: clear, missing: [], byShape: false, height: hi > lo ? hi - lo : null, label: ex.name || null, mouth: opens ? { bones: Object.keys(mouth), moves: Mouth.MOVES } : null,
        wings: wings, flies: flies, mass: flies ? Wings.measures(ch).mass : null, measures: { hipY: r0[1] - ground, L: L, legs: legs.length }, pose: pose, state: function (env) { return M.createState(ch, env); } };
      model.matrices = function (moves, fr) { var F = fr === 'world' ? null : fromCharacter, out = new Array(n); for (var i = 0; i < n; i++) { var m = G.mat([0, 0, 0], moves.q[i], [1, 1, 1]), d = sub(moves.t[i], turn(moves.q[i], p0[i])); m[12] = d[0]; m[13] = d[1]; m[14] = d[2]; m = G.mul(m, G.mul(toCharacter, rest[i])); out[i] = F ? G.mul(F, m) : m; } return out; };
      return model;
    }

    // a leg's surface as a row of balls: along each bone, where its corners are and how far from their middle most of them lie
    function balls(l, skin, p0, L) {
      var o = []; l.bones.forEach(function (b, j) {
        var a = l.p[j], d = sub(l.p[j + 1], a), ln = len(d), x = unit(d), n = clamp(Math.round(ln / (0.10 * L)), 1, 4), part = []; (skin[b] || []).forEach(function (c) { var e = Math.floor(clamp(dot(sub(c.p, a), x) / (ln || 1), 0, 0.999) * n); (part[e] = part[e] || []).push(c.p); });
        for (var e = 0; e < n; e++) { var q = part[e]; if (!q || q.length < 4) continue; var c = [0, 0, 0]; q.forEach(function (p) { c = add(c, mul(p, 1 / q.length)); }); var r = q.map(function (p) { return len(off(sub(p, c), x)); }).sort(function (u, v) { return u - v; })[Math.floor(0.7 * q.length)]; o.push({ j: j, c: c, s: sub(c, p0[b]), r: r }); }
      }); return o;
    }

    /* How far a point is from a surface, and on which side: the faces are gathered in cells, and from each place of a grid it is
       seen how much of the sky round it they take up (all of it: inside) and how far off the nearest is. Asked for a point, the
       eight places round it answer; each is worked out when it is first asked. */
    function field(faces, L) {
      if (!faces.length) return function () { return 1e9; }; var h = 0.09 * L, cell = {}, C = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], k;
      faces.forEach(function (f) { var a = len(f[1]); if (!(a > 0)) return; var q = f[0], key = Math.round(q[0] / h) + ',' + Math.round(q[1] / h) + ',' + Math.round(q[2] / h) + ',' + (f[1][0] > 0 ? 1 : 0) + (f[1][1] > 0 ? 1 : 0) + (f[1][2] > 0 ? 1 : 0), c = cell[key]; if (!c) { c = cell[key] = { p: [0, 0, 0], n: [0, 0, 0], a: 0 }; C.push(c); } for (k = 0; k < 3; k++) { c.p[k] += a * q[k]; c.n[k] += f[1][k]; lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } c.a += a; });
      C.forEach(function (c) { c.p = mul(c.p, 1 / c.a); c.u = unit(c.n); }); for (k = 0; k < 3; k++) { lo[k] -= 2 * h; hi[k] += 2 * h; }
      var vol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]), s = Math.max(0.8 * h, Math.cbrt(vol / 24000)), n = [0, 1, 2].map(function (k) { return Math.ceil((hi[k] - lo[k]) / s) + 1; }), V = new Float32Array(n[0] * n[1] * n[2]).fill(NaN);
      function V1(x, y, z) {
        var o = x + n[0] * (y + n[1] * z), i; if (V[o] === V[o]) return V[o]; var px = lo[0] + s * x, py = lo[1] + s * y, pz = lo[2] + s * z, w = 0, m = 1e9, b = null; for (i = 0; i < C.length; i++) { var c = C[i], a = c.p[0] - px, e = c.p[1] - py, d = c.p[2] - pz, r2 = a * a + e * e + d * d; if (r2 < m) { m = r2; b = c; } w += (c.n[0] * a + c.n[1] * e + c.n[2] * d) / Math.pow(r2 + 0.02 * h * h, 1.5); }
        m = Math.sqrt(m); var t = b.u[0] * (px - b.p[0]) + b.u[1] * (py - b.p[1]) + b.u[2] * (pz - b.p[2]); return V[o] = m < h ? t : w / (4 * PI) > 0.5 ? -m : m;      // (near a face: how far from its plane)
      }
      return function (p) {
        var X = (p[0] - lo[0]) / s, Y = (p[1] - lo[1]) / s, Z = (p[2] - lo[2]) / s, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); if (i < 0 || j < 0 || k < 0 || i > n[0] - 2 || j > n[1] - 2 || k > n[2] - 2) return 1e9; X -= i; Y -= j; Z -= k;
        return (1 - Z) * ((1 - Y) * ((1 - X) * V1(i, j, k) + X * V1(i + 1, j, k)) + Y * ((1 - X) * V1(i, j + 1, k) + X * V1(i + 1, j + 1, k))) + Z * ((1 - Y) * ((1 - X) * V1(i, j, k + 1) + X * V1(i + 1, j, k + 1)) + Y * ((1 - X) * V1(i, j + 1, k + 1) + X * V1(i + 1, j + 1, k + 1)));
      };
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
    function room(ch, high, only) {
      var L = ch.L, n = ch.legs.length, reach = 1e9, far = 0, lo = 0.05 * L, hi = 2 * L, it, i, j, e, ph = ch.gait.walk.phases, du = ch.gait.walk.duty[1], clear = 2 * ch.thick + 0.02 * L;
      ch.legs.forEach(function (l) { var y = l.attach[1] + high, z = l.rest[1] - l.attach[2], x = Math.abs(l.rest[0] - l.attach[0]), w = Math.sqrt(Math.max(Math.pow(0.92 * 2 * l.upper, 2) - y * y - z * z, 0)); reach = Math.min(reach, 2 * Math.max(w - x, 0.1 * L)); far = Math.max(far, Math.hypot(l.rest[0], l.rest[1])); });
      if (only) return Math.min(reach, hi);
      function along(psi, T) { psi = frac(psi); if (psi < du) return T * (0.5 - psi / du); var s = (psi - du) / (1 - du); s = s * s * (3 - 2 * s); return T * (s - 0.5); }
      for (it = 0; it < 18; it++) { var T = 0.5 * (lo + hi), ok = T < reach; for (e = 0; ok && e < 48; e++) for (i = 0; ok && i < n; i++) for (j = i + 1; j < n; j++) { var a = ch.legs[i], b = ch.legs[j]; if (Math.hypot(a.rest[0] + along(e / 48 + ph[i], T) - b.rest[0] - along(e / 48 + ph[j], T), a.rest[1] - b.rest[1]) < clear) { ok = false; break; } } if (ok) lo = T; else hi = T; }
      var sets = []; ph.forEach(function (p) { if (!sets.some(function (q) { return Math.abs(wrap(2 * PI * (p - q))) < 0.1; })) sets.push(p); });
      return { gap: lo + clear, far: far, travel: lo, sets: sets.length };
    }
    return { is: is, open: open, STYLE: STYLE };
  };
});
