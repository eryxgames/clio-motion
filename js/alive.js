// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Life for a file's own clips. A clip is the same every time, and five who play it are one seen five times. Here each of
   them plays it in his own time, looks about, breathes and lets his tail go its own way on top of it, and does one of the
   file's other clips now and then. With life 0 it is the clip as it is in the file, and all are in step.

   var A = ClioAlive(G)(glb, { clips, kind })    what may move: found once for a file (glb from js/glb.js)
         clips   [{ i, name, seconds, loop, speed }]; left out, they are read from the file
         kind    'machine' looks about in jerks and does not breathe; left out, the file is asked
   var L = A.start(seed, life, lead)             one of many: give each a seed of his own. The one who leads (true) begins at
                                                 the beginning, the others anywhere
   var v = A.step(L, k, life, dt)                on by dt in clip k (its place in A.clips); gives back how fast he goes now,
                                                 in metres a second: the clip's speed, as much faster or slower as he is
   A.pose(L)                                     { node: { t, r, s } } for G.worldOf
   L.doing                                       the clip he does besides, or null

   What stands on the ground (feet, wheels, the belly of a snake) and all that carries it is left as the clip has it: it
   would slide. A clip that is done once is done besides only if it ends where it began, and while he travels only if it
   leaves alone what carries him. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioAlive = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, DEG = PI / 180;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function about(x, y, z) { var a = Math.sqrt(x * x + y * y + z * z), s = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a; return [x * s, y * s, z * s, Math.cos(a / 2)]; }      // a turn from its axis times its angle
  function angle(a, b) { return 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))); }
  function unit(q) { var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
  function slerp(a, b, t) { var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1, x, k0 = 1 - t, k1 = t; d = Math.min(1, Math.abs(d)); if (d < 0.9995) { x = Math.acos(d); k0 = Math.sin((1 - t) * x) / Math.sin(x); k1 = Math.sin(t * x) / Math.sin(x); } k1 *= s; return unit([k0 * a[0] + k1 * b[0], k0 * a[1] + k1 * b[1], k0 * a[2] + k1 * b[2], k0 * a[3] + k1 * b[3]]); }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  return function (G) {
    return function (g, o) {
      o = o || {}; var n = g.nodes, ex = g.json.asset && g.json.asset.extras && g.json.asset.extras.clio || {}, robot = (o.kind || ex.kind) === 'machine', i;
      var clips = o.clips || (g.json.animations || []).map(function (a, i) { var x = a.extras || {}; return { i: i, name: a.name || 'clip ' + (i + 1), seconds: G.clipLength(g, i), loop: x.loop !== false, speed: x.speed || 0 }; }).filter(function (k) { return k.seconds > 0.05; });

      // ---- what stands on the ground: the bones with skin down there, and whatever they hang from
      var rest = G.worldOf(g), low = {}, lo = 1e9, hi = -1e9, wide = [1e9, -1e9, 1e9, -1e9], ground = {}, foot = {};
      (g.json.meshes || []).forEach(function (m, mi) {
        var at = n.findIndex(function (q) { return q.mesh === mi && q.skin != null; }); if (at < 0) return; var joints = g.json.skins[n[at].skin].joints;
        m.primitives.forEach(function (p) { if (p.attributes.JOINTS_0 == null) return; var v = g.array(p.attributes.POSITION), J = g.array(p.attributes.JOINTS_0), w = g.array(p.attributes.WEIGHTS_0); for (var k = 0; k < v.length / 3; k++) { var b = 0; for (var e = 1; e < 4; e++) if (w[4 * k + e] > w[4 * k + b]) b = e; var j = joints[J[4 * k + b]], y = v[3 * k + 1]; if (low[j] == null || y < low[j]) low[j] = y; if (y < lo) lo = y; if (y > hi) hi = y; wide = [Math.min(wide[0], v[3 * k]), Math.max(wide[1], v[3 * k]), Math.min(wide[2], v[3 * k + 2]), Math.max(wide[3], v[3 * k + 2])]; } });
      });
      var H = hi > lo ? hi - lo : 1, near = 0.03 * Math.max(H, hi > lo ? 0.3 * Math.max(wide[1] - wide[0], wide[3] - wide[2]) : 0); Object.keys(low).forEach(function (j) { if (low[j] > lo + near) return; foot[j] = true; for (var a = +j; a >= 0; a = n[a].parent) ground[a] = true; });
      // (a cloth that hangs to the ground is no foot; a body without feet of any kind stands on its root)
      if (!Object.keys(ground).length) g.order.forEach(function (i) { if (n[i].parent < 0) ground[i] = true; });

      // ---- who is who, by the names
      function bare(i) { return String(n[i].name).replace(/^.*[:|]/, ''); }
      var LINK = /^(.*[A-Za-z\d])_(\d+)$/, LIMB = /leg|foot|toe|thigh|calf|arm|hand|finger|thumb|index|middle|ring|pinky|shoulder|clavicle|wheel|wing|_end$/i, chains = {}, role = {}, trunk = [], head = [], jaw = -1;
      g.order.forEach(function (i) { var b = bare(i), m = LINK.exec(b); if (n[i].mesh != null) return; if (/^(spine|chest|upper ?chest|torso|abdomen|waist)[\d_.]*$/i.test(b) && !/_end$/.test(b)) trunk.push(i); else if (/^(neck|head)[\d_.]*$/i.test(b) && !/_end$/.test(b)) head.push(i); else if (/^jaw$/i.test(b)) jaw = i; else if (m && !LIMB.test(b)) (chains[m[1]] = chains[m[1]] || []).push(i); else if (/^(ear|antenna|feeler|tail)/i.test(b) && !LIMB.test(b)) chains[b] = [i]; });
      Object.keys(chains).forEach(function (c) { chains[c] = chains[c].filter(function (i) { return !ground[i]; }); if (!chains[c].length) delete chains[c]; }); trunk = trunk.filter(function (i) { return !ground[i]; }); var flat = head.length > 0 && head.every(function (i) { return ground[i]; });      // (a snake's head lies on the ground: it looks to the sides only)
      if (!flat) head = head.filter(function (i) { return !ground[i]; }); var names = Object.keys(chains), many = names.reduce(function (s, c) { return s + chains[c].length; }, 0);

      // ---- what each clip moves, how far, about which middle, and whether it comes back to where it began
      var facts = clips.map(function (k) {
        var N = 24, F = [], j, mv = {}, wide = {}, mid = {}, back = true, ends; for (j = 0; j <= N; j++) F.push(G.sample(g, k.i, k.seconds * j / N)); ends = [F[0], F[N]];
        Object.keys(F[0]).forEach(function (i) {
          var r0 = n[i].r, t0 = n[i].t, s0 = n[i].s, top = 0, far = 0, m = [0, 0, 0, 0], a; F.forEach(function (f) { var q = f[i]; if (q.r) { top = Math.max(top, angle(q.r, r0)); a = q.r[0] * F[0][i].r[0] + q.r[1] * F[0][i].r[1] + q.r[2] * F[0][i].r[2] + q.r[3] * F[0][i].r[3] < 0 ? -1 : 1; for (var e = 0; e < 4; e++) m[e] += a * q.r[e]; } if (q.t) far = Math.max(far, Math.hypot(q.t[0] - t0[0], q.t[1] - t0[1], q.t[2] - t0[2])); if (q.s) far = Math.max(far, 0.1 * H * Math.hypot(q.s[0] - s0[0], q.s[1] - s0[1], q.s[2] - s0[2])); });
          if (top > 1 * DEG || far > 0.002 * H) mv[i] = true; if (F[0][i].r) { mid[i] = unit(m); wide[i] = F.reduce(function (s, f) { return Math.max(s, angle(f[i].r, mid[i])); }, 0); if (top > 4 * DEG || far > 0.012 * H) mv[i] = 2; } else if (far > 0.012 * H) mv[i] = 2;
          if (ends[0][i].r && angle(ends[0][i].r, ends[1][i].r) > 8 * DEG || ends[0][i].t && Math.hypot(ends[0][i].t[0] - ends[1][i].t[0], ends[0][i].t[1] - ends[1][i].t[1], ends[0][i].t[2] - ends[1][i].t[2]) > 0.03 * H) back = false;
        });
        var busy = head.reduce(function (s, i) { return Math.max(s, wide[i] || 0); }, 0);
        return { moves: mv, wide: wide, mid: mid, back: back, calm: 1 - 0.65 * smooth(6 * DEG, 28 * DEG, busy), carries: Object.keys(mv).some(function (i) { return mv[i] === 2 && ground[i]; }) };
      });
      // which clips may be done besides clip k
      var besides = clips.map(function (k, a) { return !k.loop ? [] : clips.map(function (c, b) { return b; }).filter(function (b) { return b !== a && !clips[b].loop && !clips[b].speed && facts[b].back && (!k.speed || !facts[b].carries); }); });

      function start(seed, life, lead) {
        var x = Math.imul((seed >>> 0) ^ 0x9e3779b9, 2654435761) >>> 0 || 1; function r() { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; } r(); r(); r();
        var L = { seed: seed, rnd: r, k: -1, u: 0, t: 0, life: life == null ? 1 : life, at: 60 * r(), share: lead ? 0 * r() : r(), pace: 2 * r() - 1, much: 2 * r() - 1, own: {}, off: 0, look: { from: [0, 0], to: [0, 0], at: 0, next: 0, now: [0, 0] }, flick: {}, doing: null, dt: 0, wait: 0 };
        trunk.concat(head, [].concat.apply([], names.map(function (c) { return chains[c]; }))).forEach(function (i) { L.own[i] = 2 * r() - 1; }); return L;
      }
      function drift(L, w, s) { var t = L.t * (1 + 0.1 * L.pace) + L.at; return (Math.sin(w * t + s) + 0.6 * Math.sin(1.618 * w * t + 2.1 * s) + 0.4 * Math.sin(2.71 * w * t + 3.7 * s)) / 2; }
      function soon(L, life) { return (5 + 14 * L.rnd()) / clamp(life, 0.2, 1); }

      function step(L, k, life, dt) {
        life = life == null ? 1 : life; var c = clips[k], T = c.seconds, fresh = L.k !== k;
        if (fresh) { L.k = k; L.u = 0; L.doing = null; L.off = life > 0 ? L.share * T : 0; L.wait = soon(L, life); L.held = 0; L.look.next = L.t; L.gap = 0.8 + (life > 0 ? 1.6 * life * L.rnd() : 0); if (!c.loop && life > 0) { L.off = 0; L.held = 0.9 * T * L.share * Math.min(1, life); } }
        L.life = life; L.dt = dt; L.t += dt;
        // where he is in the clip is his own, and goes ahead and falls behind a little; it never runs away from the others
        var to = life > 0 ? L.share * T + Math.min(0.10 * T, 0.25) * life * drift(L, 0.45, 2) : 0; if (!c.loop) to = 0; if (c.loop) to = L.off + (to - L.off - T * Math.round((to - L.off) / T));
        var d = clamp(to - L.off, -0.25 * dt, 0.25 * dt), rate = dt > 0 ? (dt + d) / dt : 1; L.off += d;
        if (!c.loop) { rate = 1 + 0.08 * life * L.pace; if (L.held > 0) { L.held -= dt; rate = 0; } else { L.u += dt * rate; if (L.u > T + L.gap) { L.u -= T + L.gap; L.gap = 0.8 + 1.6 * life * L.rnd(); } } } else L.u += dt;
        // ---- something else now and then
        if (L.doing) { L.doing.u += dt * (1 + 0.08 * life * L.pace); if (L.doing.u >= clips[L.doing.k].seconds) { L.doing = null; L.wait = soon(L, life); } }
        else if (life > 0 && besides[k].length) { L.wait -= dt; if (L.wait <= 0) { var b = besides[k]; L.doing = { k: b[Math.min(b.length - 1, Math.floor(b.length * L.rnd()))], u: 0 }; } } else L.wait = Math.max(L.wait, 2);
        // ---- where he looks: there for a while, then somewhere else, quickly
        var q = L.look; if (L.t >= q.next) { q.from = q.now.slice(); q.to = L.rnd() < 0.3 ? [0, 0] : [26 * DEG * (2 * L.rnd() - 1), 9 * DEG * (2 * L.rnd() - 1)]; q.at = L.t; q.next = L.t + (robot ? 0.8 : 1.2) + 2.8 * L.rnd(); q.long = (robot ? 0.16 : 0.34) * (0.8 + 0.5 * L.rnd()); } var e = smooth(0, 1, (L.t - q.at) / q.long); q.now = [q.from[0] + (q.to[0] - q.from[0]) * e, q.from[1] + (q.to[1] - q.from[1]) * e];
        // ---- an ear that twitches
        names.forEach(function (nm) { if (!/ear/i.test(nm) || robot) return; var f = L.flick[nm] || (L.flick[nm] = { next: L.t + 6 * L.rnd(), at: -9 }); if (L.t > f.next) { f.at = L.t; f.next = L.t + 1.5 + 7 * L.rnd(); } });
        return (c.speed || 0) * rate;
      }

      function pose(L) {
        var c = clips[L.k], T = c.seconds, life = L.life, A = facts[L.k], u = c.loop ? L.u + L.off : Math.min(L.u, T), P = G.sample(g, c.i, c.loop ? u - T * Math.floor(u / T) : u); if (!(life > 0)) return P;
        var i, add = {}, calm = A.calm * (c.speed ? 0.7 : 1), D = L.doing, w = 0;
        // what the clip does with the trunk, the head and what hangs, each does a little more or less of
        trunk.concat(head).concat([].concat.apply([], names.map(function (nm) { return chains[nm]; }))).forEach(function (i) { var p = P[i]; if (!p || !p.r || !A.moves[i] || A.wide[i] > 60 * DEG || ground[i]) return; var k = 1 + 0.18 * life * L.own[i]; p.r = k <= 1 ? slerp(A.mid[i], p.r, k) : unit(qmul(A.mid[i], more(qmul(qinv(A.mid[i]), p.r), k))); });
        if (D) { var S = G.sample(g, clips[D.k].i, D.u), M = facts[D.k], TD = clips[D.k].seconds, soft = Math.min(0.3, 0.25 * TD); w = smooth(0, soft, D.u) * (1 - smooth(TD - soft, TD, D.u));
          Object.keys(S).forEach(function (i) { if (c.speed && (!M.moves[i] || ground[i])) return; var a = P[i] || (P[i] = {}), b = S[i]; if (b.r) a.r = slerp(a.r || n[i].r, b.r, w); if (b.t) a.t = lerp(a.t || n[i].t, b.t, w); if (b.s) a.s = lerp(a.s || n[i].s, b.s, w); }); }
        life *= 1 - 0.7 * w;
        // ---- on top of it, as turns about the body's own sides: x to its left, y up, z forwards
        var br = robot ? 0 : 0.9 * DEG * life * Math.sin(2 * PI * (L.t * (1 + 0.12 * L.pace) + L.at) / (3.1 * Math.sqrt(clamp(H, 0.1, 6) / 1.7))), nT = trunk.length, nH = head.length, lk = L.look.now, big = (1 + 0.35 * L.much) * life;
        if (!robot) trunk.forEach(function (i) { add[i] = [(-br + 1.5 * DEG * big * drift(L, 0.55, 4)) / nT, 2.6 * DEG * big * drift(L, 0.4, 1) / nT, 1.8 * DEG * big * drift(L, 0.5, 7) / nT]; });
        head.forEach(function (i) { add[i] = [flat ? 0 : (big * calm * lk[1] * (robot ? 0.7 : 1) + (robot || !nT ? 0 : 0.9 * br)) / nH, big * calm * lk[0] / nH, flat || robot ? 0 : big * calm * 0.16 * lk[0] / nH]; });
        if (jaw >= 0 && !ground[jaw] && !robot && !A.moves[jaw]) add[jaw] = [3 * DEG * life * (0.6 + drift(L, 0.6, 2)), 0, 0];
        names.forEach(function (nm, h) { var l = chains[nm], m = l.length, f = L.flick[nm], tw = f ? Math.exp(-Math.pow((L.t - f.at - 0.07) / 0.05, 2)) : 0; l.forEach(function (i, e) { var r = (e + 1) / m, much = (m > 1 ? 11 / m : 4) * DEG * big * (robot ? 0.5 : 1); add[i] = [much * drift(L, 0.8, 5 + 1.7 * h - 2 * r), much * 1.2 * drift(L, 0.7, 1.3 * h - 2.2 * r), tw * 22 * DEG * life * (e ? 0.4 : 1)]; }); });
        // a turn about the body's sides, given to a bone whose own sides lie otherwise
        var W = {}; function whole(i) { if (i < 0) return [0, 0, 0, 1]; if (W[i]) return W[i]; return W[i] = qmul(whole(n[i].parent), P[i] && P[i].r || n[i].r); }
        g.order.forEach(function (i) { var a = add[i]; if (!a) return; var Q = whole(n[i].parent), r = P[i] && P[i].r || n[i].r; (P[i] = P[i] || {}).r = unit(qmul(qmul(qmul(qinv(Q), about(a[0], a[1], a[2])), Q), r)); delete W[i]; });
        return P;
      }
      function more(q, k) { var s = q[3] < 0 ? -1 : 1, v = Math.hypot(q[0], q[1], q[2]), a = 2 * Math.atan2(v, s * q[3]) * k, z = v < 1e-9 ? 0 : s * a / v; return about(q[0] * z, q[1] * z, q[2] * z); }

      return { clips: clips, start: start, step: step, pose: pose, facts: { ground: ground, foot: foot, trunk: trunk, head: head, chains: chains, flat: flat, robot: robot, height: H, clips: facts, besides: besides } };
    };
  };
});
