// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* What the tools are used on, on the stage: a bench with nails, a wall, a log on a chopping block, a tree, hard ground, a heap to be moved. A place is made for whoever
   stands still with a tool in his hands; it says what he should be asked to do (inp.work), hears what he did, and gives back what is to be drawn.
     var Sites = StageSites(ClioMotion, Tools)
     Sites.work(c, env, { side, tempo })   -> inp.work or null       c: { S, ch }; c.site is kept there
     Sites.heard(c, e)                        an event of his
     Sites.step(c, dt, env)
     Sites.things(c)                       -> [{ kind, part: 'scene', m: 4 x 4 }] */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.StageSites = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G = 9.81;
  function smooth(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  // where a thing stands: at p, turned by yaw, tipped over by tip about its own long edge, so big
  function put(p, yaw, tip, sx, sy, sz) { var c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(tip || 0), b = Math.sin(tip || 0); sx = sx || 1; sy = sy == null ? sx : sy; sz = sz == null ? sx : sz; return [c * a * sx, b * sx, s * a * sx, 0, -c * b * sy, a * sy, -s * b * sy, 0, -s * sz, 0, c * sz, 0, p[0], p[1], p[2], 1]; }
  return function (M, Tools) {
    function rnd(c) { c.seed = (c.seed * 16807) % 2147483647; return c.seed / 2147483647; }
    function make(c, env, side) {
      var S = c.S, k = c.ch.L / 0.92, tool = M.KITS[S.kit].tool, o = Tools.spot(S, c.ch, env, side), fl = env.terrain(o.at[0], o.at[2]);
      var P = c.site = { tool: tool, kit: S.kit, side: !!side, x: S.px, z: S.pz, h: S.h, k: k, at: o.at, into: o.into, to: o.to, floor: fl, bits: [], n: 0, seed: 7, grow: 0, age: 1 };
      if (tool === 'hammer') { P.nails = [0, 0.13, -0.13].map(function (d) { return { d: d, up: 0.055 }; }); P.now = 0; P.top = o.at[1] - 0.055 * k; }
      if (tool === 'axe' && !side) { P.deep = 0.30 * k; P.log = 1; }
      return P;
    }
    function axes(P) { return { f: [Math.cos(P.h), Math.sin(P.h)], r: [-Math.sin(P.h), Math.cos(P.h)] }; }
    function nailAt(P, q) { var A = axes(P), d = q.d * P.k; return P.side ? [P.at[0] + A.r[0] * d - A.f[0] * (q.up - 0.055) * P.k, P.at[1], P.at[2] + A.r[1] * d - A.f[1] * (q.up - 0.055) * P.k] : [P.at[0] + A.r[0] * d, P.top + q.up * P.k, P.at[2] + A.r[1] * d]; }
    function work(c, env, o) {
      var S = c.S, kt = M.KITS[S.kit]; o = o || {}; if (!kt || !kt.tool || S.mode !== 'ground' || S.v > 0.1 || !S.standing) { c.site = null; return null; }
      var P = c.site; if (P && (P.kit !== S.kit || P.side !== !!o.side && kt.tool !== 'pickaxe' && kt.tool !== 'shovel' || Math.abs(P.x - S.px) + Math.abs(P.z - S.pz) > 0.25)) P = null; if (!P) { if (S.armed.x < 0.6) return null; P = make(c, env, o.side && (kt.tool === 'hammer' || kt.tool === 'axe')); }
      var W = { at: P.at, into: P.into, to: P.to }; if (P.deep != null) W.deep = P.deep; if (P.nails) { W.at = nailAt(P, P.nails[P.now]); var A = axes(P), b = nailAt(P, { d: P.nails[P.now].d - 0.15, up: P.side ? -0.03 : 0.035 }); W.hold = P.side ? [b[0] - 0.09 * P.k * A.f[0], b[1] - 0.03 * P.k, b[2] - 0.09 * P.k * A.f[1]] : b; } if (o.tempo && Math.abs(o.tempo - 1) > 0.02) W.rate = o.tempo * { hammer: 2, axe: 0.54, pickaxe: 0.62, shovel: 0.294 }[P.tool]; return W;
    }
    function bit(P, kind, p, v, o) { var b = { kind: kind, p: p.slice(), v: v.slice(), yaw: 6.28 * rnd(P), tip: 0, spin: 9 * (rnd(P) - 0.5), t: 0, size: 1, still: false }; for (var q in o) b[q] = o[q]; P.bits.push(b); if (P.bits.length > 26) P.bits.shift(); return b; }
    // the log breaks when the edge is in it: each half is pushed aside by the head as it comes down between them
    function split(P) { if (!P.log) return; var A = axes(P), d = P.k, i; P.log = 0; for (i = -1; i <= 1; i += 2) bit(P, 'half', [P.at[0], P.at[1] - 0.32 * d, P.at[2]], [A.r[0] * i * 1.5, 0.9, A.r[1] * i * 1.5], { yaw: P.h - i * Math.PI / 2, tip: 0, spin: 4.6 + 1.5 * rnd(P), fall: true, size: d }); }
    // how far the tool's edge has gone in past the place it is aimed at (less than nothing: it is not there yet), and how far beside it is
    function into(c) { var P = c.site, w = c.S.pose && c.S.pose.props && c.S.pose.props[0], T = Tools.TOOLS[P.tool]; if (!w || !w.up) return null; var q = [0, 1, 2].map(function (k) { return w.o[k] + w.dir[k] * T.at[0] + w.up[k] * T.at[1] - P.at[k]; }), f = q[0] * P.into[0] + q[1] * P.into[1] + q[2] * P.into[2]; return { deep: f, off: Math.sqrt(Math.max(0, q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - f * f)) }; }
    function heard(c, e) {
      var P = c.site, A, i, d; if (!P || e.type !== 'work' || e.kind === 'swing') return; A = axes(P); d = P.k; P.n++; P.age = 0;
      if (P.nails && e.kind === 'hit') { var q = P.nails[P.now]; q.up = Math.max(0, q.up - 0.055 / 4 * (0.6 + 0.09 * e.speed)); if (q.up < 0.004) { q.up = 0.001; P.now = (P.now + 1) % P.nails.length; if (P.nails.every(function (n) { return n.up < 0.004; })) P.fresh = 0.12; } }
      else if (P.tool === 'axe' && !P.side) split(P);
      else if (P.tool === 'axe') for (i = 0; i < 3; i++) bit(P, 'chip', P.at, [-0.9 * A.f[0] * rnd(P) - A.r[0] * (rnd(P) - 0.7) * 2, 1.2 + 1.5 * rnd(P), -0.9 * A.f[1] * rnd(P) - A.r[1] * (rnd(P) - 0.7) * 2], { size: 0.7 + 0.6 * rnd(P) });
      else if (P.tool === 'pickaxe') for (i = 0; i < 4; i++) bit(P, 'clod', P.at, [1.6 * (rnd(P) - 0.5), 0.7 + 1.2 * rnd(P), 1.6 * (rnd(P) - 0.5)], { size: 0.25 + 0.35 * rnd(P) });
      else if (e.kind === 'throw') { for (i = 0; i < 4; i++) bit(P, 'clod', [e.pos[0] + 0.06 * (rnd(P) - 0.5), e.pos[1] + 0.05 * rnd(P), e.pos[2] + 0.06 * (rnd(P) - 0.5)], [e.vel[0] * (0.9 + 0.2 * rnd(P)), e.vel[1] * (0.9 + 0.2 * rnd(P)), e.vel[2] * (0.9 + 0.2 * rnd(P))], { size: 0.7 + 0.5 * rnd(P), heap: i === 0 }); }
    }
    function step(c, dt, env) {
      var P = c.site; if (!P) return; P.age += dt; if (P.fresh != null) { P.fresh -= dt; if (P.fresh <= 0) { P.nails.forEach(function (n) { n.up = 0.055; }); delete P.fresh; } }
      var a = c.S.act; if (P.tool === 'axe' && !P.side && P.log && a && a.name === 'work' && a.stage > 0) { var in1 = into(c); if (in1 && in1.deep > 0.01 * P.k && in1.off < 0.16 * P.k) split(P); }
      if (P.tool === 'axe' && !P.side && !P.log && a && a.name === 'work' && a.stage === 0 && a.x > 0.45) { P.log = 1; P.born = 0; } if (P.born != null) { P.born += dt / 0.25; if (P.born >= 1) delete P.born; }
      P.bits.forEach(function (b) {
        if (b.still) return; b.t += dt; b.v[1] -= G * dt; for (var i = 0; i < 3; i++) b.p[i] += b.v[i] * dt; var fl = env.terrain(b.p[0], b.p[2]), low = b.kind === 'half' ? 0.096 * b.size * Math.sin(Math.min(b.tip, Math.PI / 2)) : 0.03 * b.size;
        if (b.fall) { b.tip = Math.min(Math.PI / 2, b.tip + b.spin * dt); } else b.yaw += b.spin * dt;
        if (b.p[1] < fl + low) { b.p[1] = fl + low; if (b.v[1] < -0.8) { b.v[1] *= -0.25; b.v[0] *= 0.5; b.v[2] *= 0.5; } else { b.v = [b.v[0] * 0.8, 0, b.v[2] * 0.8]; if (Math.abs(b.v[0]) + Math.abs(b.v[2]) < 0.05 && (!b.fall || b.tip >= Math.PI / 2)) { b.still = true; } } if (b.heap) { P.grow++; b.heap = false; P.where = P.where || [b.p[0], fl, b.p[2]]; } }
      });
    }
    function things(c) {
      var P = c.site, o = [], k, F; if (!P) return o; k = P.k; F = axes(P); function add(kind, m) { o.push({ kind: kind, part: 'scene', m: m }); }
      if (P.nails) {
        if (P.side) { add('wall', put([P.at[0] + F.f[0] * 0.057 * k, P.floor, P.at[2] + F.f[1] * 0.057 * k], P.h, 0, k)); P.nails.forEach(function (n) { var q = nailAt(P, n); add('nail', put([q[0] + F.f[0] * 0.055 * k, q[1], q[2] + F.f[1] * 0.055 * k], P.h, Math.PI / 2, k)); }); }
        else { add('bench', put([P.at[0], P.floor, P.at[2]], P.h, 0, k, (P.top - P.floor) / 0.795, k)); P.nails.forEach(function (n) { var q = nailAt(P, n); add('nail', put([q[0], q[1] - 0.057 * k, q[2]], P.h, 0, k)); }); }
      } else if (P.tool === 'axe') { if (P.side) add('tree', put([P.at[0] + 0.165 * k * P.into[0], P.floor, P.at[2] + 0.165 * k * P.into[2]], P.h, 0, k)); else { add('block', put([P.at[0], P.floor, P.at[2]], P.h, 0, k)); if (P.log) add('billet', put([P.at[0], P.at[1] - 0.32 * k, P.at[2]], P.h, 0, k * smooth(P.born == null ? 1 : P.born) + 1e-4)); } }
      else if (P.tool === 'pickaxe') add('pit', put([P.at[0], P.floor, P.at[2]], P.h, 0, k * (0.7 + 0.5 * (1 - Math.exp(-P.n / 9)))));
      else { add('heap', put([P.at[0] + 0.10 * k * F.f[0], P.floor - 0.10, P.at[2] + 0.10 * k * F.f[1]], P.h, 0, k, 0.75 * k * Math.max(0.35, 1 - 0.02 * P.grow))); if (P.where && P.grow > 1) add('heap', put([P.where[0], P.where[1] - 0.05, P.where[2]], P.h + 1, 0, 0.8 * k * Math.min(1, 0.45 + 0.05 * P.grow), 0.8 * k * Math.min(1.1, 0.15 + 0.07 * P.grow))); }
      P.bits.forEach(function (b) { add(b.kind, put(b.p, b.yaw, b.tip, b.size)); }); return o;
    }
    return { work: work, heard: heard, step: step, things: things };
  };
});
