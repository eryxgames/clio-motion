// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - tripping and slipping
   Things lie about, and floors are wet. What a person sees he steps over, and on ice he goes with care. What he does not see
   he trips over: the foot stops, the body goes on. Early in its swing the foot is lifted over the thing and comes down further
   on; late in its swing it is put down before it at once, and the other leg goes over (Eng, Winter and Patla 1994). Where the
   floor holds less than a step asks of it, the foot slides: a little and nobody notices, a hand's length and he throws his
   arms up, more and he goes down. Down he goes by js/fall.js, over the thing and all; see notes/life-and-models.md, 10.

     var Fall = ClioFall(ClioMotion), Stumble = ClioStumble(ClioMotion);      // (after js/fall.js; js/rise.js to get him up again)
     env.things = [{ at: [x, z], size: [deep, high, wide], yaw: 0 }]          // what lies about, in metres: deep along x and wide along z when yaw is 0
     env.friction = function (x, z) { return 0.7; }                           // what the floor holds: 0.7 dry, 0.25 wet tiles, 0.12 oil, 0.05 ice
     Stumble.mind(S, { heed: 0.5, steady: 1, up: 1.2 })                       // how he goes about it, all of them optional:
         heed    how often he sees what lies there, 0 never to 1 always; and how careful he is where it is slippery   (0)
         steady  how well he catches himself: 1 as people do, 2 twice as well                                         (1)
         up      he gets up again after lying still for so many seconds (rise: { to, way, pace, fetch })              (no)
     S.events: { type: 'trip', leg, hard (m/s of the foot), over (1: more than he can catch), pos } and { type: 'slip', leg, over, pos }  */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioStumble = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G = 9.81, TAU = 2 * Math.PI, DRY = 0.7;
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }

  return function (M) {
    if (!M.fall) throw new Error('js/stumble.js needs js/fall.js before it');
    function rnd(P) { P.rng = (P.rng * 1664525 + 1013904223) >>> 0; return P.rng / 4294967296; }
    function fresh(S) { return { rng: ((S.seed || 0) * 2654435761 + 777) >>> 0, saw: [], trip: null, slide: [{ on: false, v: [0, 0], d: [0, 0], t: 0, over: 0 }, { on: false, v: [0, 0], d: [0, 0], t: 0, over: 0 }], toe: [null, null], lift: [0, 0], side: [0, 0], which: [-1, -1], care: 0, wary: 0, arms: 0, now: 0, back: 0, busy: false }; }
    function mind(S, o) { S.minds = { heed: o.heed || 0, steady: o.steady == null ? 1 : o.steady, up: o.up == null ? false : o.up, rise: o.rise || null }; return S.minds; }
    function mindOf(S) { return S.minds || { heed: 0, steady: 1, up: false, rise: null }; }
    // a thing seen by somebody who faces h: how far it reaches along his way and across it, and where p is from its middle
    function seen(w, h) { var a = h - (w.yaw || 0), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(c * w.size[0] + s * w.size[2]) / 2, (s * w.size[0] + c * w.size[2]) / 2]; }
    function from(w, h, x, z) { var dx = x - w.at[0], dz = z - w.at[1], c = Math.cos(h), s = Math.sin(h); return [dx * c + dz * s, -dx * s + dz * c]; }
    function baseOf(env, w) { return env.terrain(w.at[0], w.at[1]); }
    function clearOf(w, g) { return Math.min(0.05 + 0.40 * w.size[1], 0.13) * g; }      // how far over a thing the foot is carried: 6 cm over one of 2.5 cm (Chen and others 1991), more over a higher one

    // ------------------------------------------------------------ before a step of the core
    function before(S, ch, inp, env, dt) {
      var P = S.path || (S.path = fresh(S)), Q = mindOf(S), g = ch.L / 0.92, kt = Math.sqrt(g), i, w, o = inp, hc = Math.cos(S.h), hs = Math.sin(S.h), T = P.trip;
      // what lies ahead: does he see it? Once he is past it is forgotten
      if (env.things) for (i = 0; i < env.things.length; i++) {
        w = env.things[i]; var r = from(w, S.h, S.px, S.pz), far = Math.sqrt(r[0] * r[0] + r[1] * r[1]), wide = (w.size[0] + w.size[2]) / 2;
        if (!P.saw[i] && far < 1.6 * g + 0.8 * S.v + wide) P.saw[i] = rnd(P) < Q.heed ? 1 : 2; else if (P.saw[i] && far > 2.6 * g + 0.8 * S.v + wide) P.saw[i] = 0;
      }
      // and is it slippery there? One who has just slipped looks out for it
      if (env.friction) {
        var mu = Math.min(env.friction(S.px + 0.45 * g * hc, S.pz + 0.45 * g * hs), env.friction(S.px + (0.9 * g + 0.4 * S.v) * hc, S.pz + (0.9 * g + 0.4 * S.v) * hs), env.friction(S.px, S.pz)), want = clamp((0.34 - mu) / 0.20, 0, 1) * Math.max(Q.heed, P.wary);
        P.care += (want - P.care) * (1 - Math.exp(-(want > P.care ? 5 : 2) * dt));
      }
      P.wary *= Math.exp(-dt / 6); for (i = 0; i < 2; i++) if (!S.legs[i].swing) { P.lift[i] = 0; P.side[i] = 0; P.toe[i] = null; }
      if (P.care > 0.01) { o = Object.assign({}, o); o.speed = Math.min(o.speed || 0, lerp(9, 0.95, Math.sqrt(P.care)) * kt); }
      if (T && !T.fall) {
        T.t += dt; var lg = S.legs[T.leg], period = S.stats && S.stats.period || 1; if (!lg.swing) T.down = true;
        if (!T.down && lg.swing) {
          if (!T.late) { if (T.t < 0.20 * kt) S.phase = frac(S.phase - 0.75 * dt / period + 1); }      // the leg he stands on gives him the time
          else { var left = 0.11 * kt - T.t, psi = lg.psi; if (psi > 0.3) S.phase = frac(S.phase + Math.min((1 - psi) + 0.001, dt * (1 - psi) / Math.max(left, dt))); }      // down with it, at once
        }
        // and a few quick steps after it
        if (T.t < 0.9 * kt) { if (o === inp) o = Object.assign({}, o); o.speed = Math.max(o.speed || 0, 0) + 0.45 * T.over * kt * smooth(0.10, 0.25, T.t) * (1 - smooth(0.5, 0.9, T.t)); } else P.trip = null;
      }
      if (env.friction && !S.jump) slides(S, ch, env, P, Q, g, dt);
      if (!P.busy) {
        // more than he can catch
        var down = T && T.fall ? { way: T.back ? [-hc, 0, -hs] : [hc, 0, hs], foot: T.leg } : null;
        for (i = 0; i < 2; i++) { var sl = P.slide[i], dd = Math.sqrt(sl.d[0] * sl.d[0] + sl.d[1] * sl.d[1]); if (!down && sl.on && sl.over >= 1 && (dd > 0.11 * g || sl.t > 0.24)) down = { way: dd > 1e-6 ? [-sl.d[0] / dd, 0, -sl.d[1] / dd] : [-hc, 0, -hs], foot: -1 }; }
        if (down) { P.busy = true; M.fall.down(S, ch, env, { push: [0, 0, 0], way: down.way, foot: down.foot, up: Q.up === false ? null : Q.up, rise: Q.rise, at: 'hips' }); P.busy = false; P.trip = null; P.arms = P.now = 0; P.toe = [null, null]; P.slide.forEach(function (z) { z.on = false; z.v = [0, 0]; z.d = [0, 0]; z.t = 0; }); }
      }
      return o;
    }

    // ------------------------------------------------------------ a foot on a floor that does not hold it
    /* What a step asks of the floor grows with its length: first the heel would slide forward, at the end the toes back; in
       a turn both would slide outward. Where that is more than there is, the foot goes, and the further it is from under him
       the more it is driven on. */
    function slides(S, ch, env, P, Q, g, dt) {
      var st = S.stats || {}, hc = Math.cos(S.h), hs = Math.sin(S.h), i;
      for (i = 0; i < 2; i++) {
        var lg = S.legs[i], s = P.slide[i]; if (lg.swing || !lg.w || S.standing && !s.on) { s.on = false; s.v = [0, 0]; s.d = [0, 0]; s.t = 0; continue; }
        var mu = env.friction(lg.w[0], lg.w[2]), u = clamp((lg.psi || 0) / Math.max(st.duty || 1, 0.2), 0, 1), need = Math.min(0.47 * 0.25 * (st.stride || 0) / (0.95 * ch.L), 0.36) * (1 - 0.30 * P.care), side = -clamp(S.v * S.om / G, -0.35, 0.35), on = clamp(-0.5 * S.a / G, -0.15, 0.15);
        var fa = need * Math.sin(TAU * u) + on + 1.6 * (s.d[0] * hc + s.d[1] * hs) / ch.L, fs = side + 1.6 * (-s.d[0] * hs + s.d[1] * hc) / ch.L, f = Math.sqrt(fa * fa + fs * fs), v = Math.sqrt(s.v[0] * s.v[0] + s.v[1] * s.v[1]);
        if (!s.on) {
          if (f <= mu || f < 1e-6) continue; s.on = true; s.t = 0; s.d = [0, 0]; s.v = [0, 0]; s.said = false;
          s.over = (Math.sqrt(need * need + side * side) + Math.abs(on) - mu) / 0.13 * lerp(0.85, 1.15, rnd(P)) * (u > 0.5 ? 0.45 : 1) / Math.max(Q.steady, 1e-3);      // (a foot that slides back at the end of its step costs him little: his weight is on its way to the other)
        }
        s.t += dt; var ax = 5 * G * (fa * hc - fs * hs), az = 5 * G * (fa * hs + fs * hc); if (v > 1e-6) { ax -= 5 * G * mu * s.v[0] / v; az -= 5 * G * mu * s.v[1] / v; } else { ax -= 5 * G * mu * (fa * hc - fs * hs) / f; az -= 5 * G * mu * (fa * hs + fs * hc) / f; }
        var n = [s.v[0] + ax * dt, s.v[1] + az * dt], nv = Math.sqrt(n[0] * n[0] + n[1] * n[1]), top = 2.4 * Math.sqrt(g); if (v > 1e-6 && n[0] * s.v[0] + n[1] * s.v[1] < 0) { n = [0, 0]; nv = 0; } if (nv > top) { n = [n[0] * top / nv, n[1] * top / nv]; nv = top; }
        if (s.over < 1 && s.t > 0.13) { var k = Math.exp(-dt / 0.06); n = [n[0] * k, n[1] * k]; nv *= k; }      // he takes his weight off it
        s.v = n; s.d = [s.d[0] + n[0] * dt, s.d[1] + n[1] * dt]; lg.w = [lg.w[0] + n[0] * dt, lg.w[1], lg.w[2] + n[1] * dt]; lg.w[1] = env.terrain(lg.w[0], lg.w[2]);
        var gone = Math.sqrt(s.d[0] * s.d[0] + s.d[1] * s.d[1]);
        if (!s.said && gone > 0.02 * g) { s.said = true; S.events.push({ type: 'slip', leg: i, over: s.over, pos: lg.w.slice() }); P.wary = 1; }
        if (gone > 0.035 * g) { var o = Math.min(s.over, 1.2), ahead = (s.d[0] * hc + s.d[1] * hs) / gone; P.back = ahead > 0 ? 1 : 0; P.arms = Math.max(P.arms, 0.35 + 0.65 * Math.min(o, 1)); S.lean.v -= 9 * o * ahead * dt / 0.12; S.side.v += 0.8 * g * o * (-s.d[0] * hs + s.d[1] * hc) / gone * dt / 0.12; S.hop.v -= 0.7 * o * g * dt / 0.12; S.v *= Math.exp(-dt * 0.9 * o); }
        if (nv < 1e-4) { s.on = false; }
      }
    }

    // ------------------------------------------------------------ a foot in the air: where it comes down, and what is in its way
    function aim(S, ch, env, i, T) {
      var P = S.path, F = ch.legs[i].foot, g = ch.L / 0.92, j, w, hc = Math.cos(S.h), hs = Math.sin(S.h), Tr = P.trip, mine = Tr && !Tr.down && Tr.leg === i;
      if (mine && !Tr.late && !Tr.back) { T[0] += 0.22 * ch.L * Tr.over * hc; T[2] += 0.22 * ch.L * Tr.over * hs; }      // further on than he meant to: under a body that is falling forward
      if (mine && Tr.fall) return T;
      for (j = 0; env.things && j < env.things.length; j++) {
        w = env.things[j]; if (!P.saw[j]) continue; var e = seen(w, S.h), r = from(w, S.h, T[0], T[2]); if (Math.abs(r[1]) > e[1] + 0.05 * g) continue;
        var a = -(e[0] + F.toe + 0.10 * g), b = e[0] + F.fb + F.hb + 0.10 * g; if (r[0] <= a || r[0] >= b) continue;
        if (2 * e[0] >= 0.55 * g) { if (Math.abs(r[0]) < e[0] + 0.02 * g) T[1] = Math.max(T[1], baseOf(env, w) + w.size[1]); continue; }      // too deep to step over: onto it
        // this side of it or beyond, whichever is nearer; and once he has made up his mind it stays so for that step
        if (P.side[i] === 0 || P.which[i] !== j) { P.side[i] = r[0] - a < b - r[0] ? -1 : 1; P.which[i] = j; } var to = mine ? (Tr.late ? a : b) : P.side[i] < 0 ? a : b;
        T[0] += (to - r[0]) * hc; T[2] += (to - r[0]) * hs; T[1] = env.terrain(T[0], T[2]);
      }
      return T;
    }
    // q: the ball of the foot in the world, now; s: how far through its swing it is
    function foot(S, ch, env, i, q, s, dt) {
      var P = S.path, F = ch.legs[i].foot, g = ch.L / 0.92, kt = Math.sqrt(g), j, k, hc = Math.cos(S.h), hs = Math.sin(S.h), T = P.trip;
      if (T && !T.down && T.leg === i) {
        if (T.fall) return T.at.slice();
        if (T.late) { var d = smooth(0, 0.11 * kt, T.t), low = env.terrain(T.at[0], T.at[2]); return [lerp(T.at[0], q[0], d), Math.max(lerp(T.at[1], low, d), low), lerp(T.at[2], q[2], d)]; }
        var t0 = 0.08 * kt, rise = smooth(t0, t0 + 0.12 * kt, T.t), go = smooth(t0 + 0.05 * kt, t0 + 0.26 * kt, T.t), over = Math.max(q[1], T.top + clearOf(env.things[T.thing], g));
        var e0 = seen(env.things[T.thing], S.h), at = [lerp(T.at[0], q[0], go), 0, lerp(T.at[2], q[2], go)], r0 = from(env.things[T.thing], S.h, at[0], at[2]), gone = smooth(e0[0] + F.fb + F.hb - 0.02, e0[0] + F.fb + F.hb + 0.20 * g, r0[0]);
        at[1] = lerp(T.at[1], lerp(over, q[1], gone), rise); if (T.y != null) at[1] = Math.max(at[1], T.y - 3.4 * kt * dt); T.y = at[1]; P.toe[i] = null; return at;
      }
      var tips = [[q[0] + F.toe * hc, q[1], q[2] + F.toe * hs], [q[0] - (F.fb + F.hb) * hc, q[1], q[2] - (F.fb + F.hb) * hs]], was = P.toe[i], want = 0; P.toe[i] = tips;
      for (j = 0; env.things && j < env.things.length; j++) {
        var w = env.things[j]; if (!P.saw[j]) continue; var e = seen(w, S.h), r = from(w, S.h, q[0], q[2]), top = baseOf(env, w) + w.size[1]; if (Math.abs(r[1]) > e[1] + 0.06 * g) continue;
        if (P.saw[j] === 1) {      // carried over it, unless he puts it down this side of it
          if (P.side[i] < 0 && P.which[i] === j) continue;
          var front = r[0] + F.toe + e[0], rear = r[0] - F.fb - F.hb - e[0], up = smooth(-0.42 * g, -0.05 * g, front) * (1 - smooth(0.0, 0.20 * g, rear)); if (up > 0) want = Math.max(want, (top + clearOf(w, g) - q[1]) * up); continue;
        }
        if (!was || T || S.jump) continue;
        for (k = 0; k < 2; k++) {      // does the tip of the foot, or its heel, run into a side of it?
          var h = enters(w, was[k], tips[k]); if (h < 0 || was[k][1] + (tips[k][1] - was[k][1]) * h > top - 0.004) continue;
          var hit = mix(was[k], tips[k], h), at0 = k ? [hit[0] + (F.fb + F.hb) * hc, hit[1], hit[2] + (F.fb + F.hb) * hs] : [hit[0] - F.toe * hc, hit[1], hit[2] - F.toe * hs], fast = len(sub(tips[k], was[k])) / dt, high = Math.min(w.size[1] / ch.L, 0.35), Q = mindOf(S);
          T = P.trip = { leg: i, t: 0, thing: j, at: at0, top: top, back: k === 1, late: s > 0.55, over: S.v / (2.05 * kt) * (0.62 + 1.9 * high) * (s > 0.55 ? 1.12 : 1) * (k ? 2.3 : 1) * lerp(0.86, 1.14, rnd(P)) / Math.max(Q.steady, 1e-3), fall: false, down: false, y: null };
          T.fall = T.over >= 1; P.saw[j] = 1; P.back = k; P.arms = Math.max(P.arms, 0.3 + 0.7 * Math.min(T.over, 1)); S.events.push({ type: 'trip', leg: i, hard: fast, over: T.over, pos: hit });
          var o = Math.min(T.over, 1) * (k ? -1 : 1); S.lean.v += 5.5 * o; S.hop.v -= 0.5 * Math.abs(o) * g; S.v *= 1 - 0.22 * Math.abs(o); S.kv[0] += 0.30 * o * kt * hc; S.kv[1] += 0.30 * o * kt * hs; return at0;
        }
      }
      // no faster up or down than a leg can fold
      P.lift[i] += clamp(want - P.lift[i], -3.0 * kt * dt, 3.4 * kt * dt); q[1] += P.lift[i]; return q;
    }
    // where on its way from a to b a point goes into the thing, seen from above: 0 to 1, or -1
    function enters(w, a, b) {
      var c = Math.cos(w.yaw || 0), s = Math.sin(w.yaw || 0), p = [(a[0] - w.at[0]) * c + (a[2] - w.at[1]) * s, -(a[0] - w.at[0]) * s + (a[2] - w.at[1]) * c], q = [(b[0] - w.at[0]) * c + (b[2] - w.at[1]) * s, -(b[0] - w.at[0]) * s + (b[2] - w.at[1]) * c], lo = 0, hi = 1, half = [w.size[0] / 2, w.size[2] / 2], i;
      if (Math.abs(p[0]) < half[0] && Math.abs(p[1]) < half[1]) return -1;
      for (i = 0; i < 2; i++) { var d = q[i] - p[i]; if (Math.abs(d) < 1e-12) { if (Math.abs(p[i]) >= half[i]) return -1; continue; } var t0 = (-half[i] - p[i]) / d, t1 = (half[i] - p[i]) / d; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1)); }
      return lo <= hi ? lo : -1;
    }

    // ------------------------------------------------------------ and after it: arms that look for a hold
    function after(S, ch, inp, env, dt) {
      var P = S.path, p = S.pose; if (!P || !p || !p.arms) return; P.now += (P.arms - P.now) * (1 - Math.exp(-(P.arms > P.now ? 9 : 5) * dt)); P.arms *= Math.exp(-dt / 0.35); if (P.now < 0.01 || S.act || S.carry || S.item) return;
      if (p.props && p.props.some(function (w) { return !(w.stow > 0.5); })) return; var U = ch.arms.upper, W = ch.arms.lower, hc = Math.cos(S.h), hs = Math.sin(S.h), k;
      for (k = 0; k < 2; k++) {
        var a = p.arms[k], s = k ? -1 : 1, beat = 0.16 * Math.sin(13 * S.t + 2.4 * k), fo = P.back ? 0.42 : 0.62, up = (P.back ? 0.30 : -0.18) + beat, out = 0.62 + 0.5 * beat, l = (U + W) * 0.86 / Math.sqrt(fo * fo + up * up + out * out), to = [a.shoulder[0] + l * (fo * hc - s * out * hs), a.shoulder[1] + l * up, a.shoulder[2] + l * (fo * hs + s * out * hc)];
        var hand = mix(a.hand, to, P.now), j = M.ik2(a.shoulder, hand, U, W, [-0.5 * hc - s * 0.4 * hs, -0.7, -0.5 * hs + s * 0.4 * hc]), was = mix(a.elbow, j.mid, P.now), f = M.ik2(a.shoulder, hand, U, W, sub(was, mix(a.shoulder, hand, 0.5))); a.elbow = f.mid; a.hand = f.end;
      }
    }
    function style(S, st) { return S.path && S.path.care > 0.01 ? Object.assign({}, st, { stride: st.stride * (1 - 0.25 * S.path.care) }) : st; }

    var out = { mind: mind, before: before, aim: aim, foot: foot, after: after, style: style, DRY: DRY }; M.stumble = out; return out;
  };
});
