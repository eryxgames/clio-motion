// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Somebody on a motorcycle or a hovercycle (js/wheels.js): his hands at the bars, his feet on the pegs or one of them on the ground,
   and a body that feels what goes on under it.

     It banks      he goes with it, a little later, for he is heavy; at a walk he stays upright while it lies over; his head stays
                   nearer to level than the rest of him and looks into the curve before it comes
     It dives      his weight goes forward and his arms take it up; when it pulls away they are stretched
     It jumps      he stands on the pegs, and his knees take the landing
     It stops      a foot comes down, and it leans on that
     He looks      at the road, into a mirror, over his shoulder; told to look behind he turns at the waist, and the hand on that side lets go
     He shoots     with one hand, left or right, wherever that arm can point; the other holds the bar

   var R = ClioRider(M);                                // M: js/core.js
   R.sit(S, ch, X, V);                                  // S, ch: a state and a body of the core; X, V: a state and the data of js/wheels.js; V.rider says where he sits
   W.step(X, V, { speed, steer }, style, env, dt);      // first the machine ...
   R.step(S, ch, X, V, inp, style, env, dt);            // ... then he. S.pose, S.events as ever
     inp: look: [x, y, z];  armed: true, aim: [x, y, z], fire: true, hand: 'left' | 'right' (else the nearer one);  tuck: 0 to 1, how low he lies at speed
   R.off(S, ch, env);                                   // he stands beside it
   S.seat: what this keeps in mind. R.bars(X, V): where the grips are now, [right, left]                                           */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioRider = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, G0 = 9.81, Y = [0, 1, 0];
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function mix(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function off(a, n) { return mad(a, n, -dot(a, n)); }
  function wrap(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }
  function rot(v, k, a) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; }
  function toward(a, b, most) { var d = Math.acos(clamp(dot(a, b), -1, 1)), x; if (d <= most || d < 1e-6) return b; x = cross(a, b); if (len(x) < 1e-6) x = cross(a, Math.abs(a[1]) < 0.9 ? Y : [1, 0, 0]); return rot(a, unit(x), most); }
  function sp() { return { x: 0, v: 0 }; }
  // how far a glance goes, how long, and how often: into a mirror, over the shoulder, at the dials, at what there is to see
  var GLANCE = [[0.34, 0.52, -0.02, 0.45], [0.16, 1.75, 0.02, 0.55], [0.18, 0.05, -0.62, 0.40], [0.32, 0.95, 0.04, 1.10]];
  var HIPS = 0.105;      // the hips' joints over the seat (m, for a leg of 0.92)

  return function (M) {
    var ik2 = M.ik2, spring = M.kernel.spring, decay = M.kernel.decay;
    function rnd(Q) { Q.rng = (Math.imul(Q.rng ^ Q.rng >>> 15, 2246822519) + 0x9e3779b9) >>> 0; return Q.rng / 4294967296; }

    // ---- the machine as he knows it
    function toW(X, V, p) { var q = sub(p, V.com), R = X.R; return [X.pos[0] + R[0][0] * q[0] + R[1][0] * q[1] + R[2][0] * q[2], X.pos[1] + R[0][1] * q[0] + R[1][1] * q[1] + R[2][1] * q[2], X.pos[2] + R[0][2] * q[0] + R[1][2] * q[1] + R[2][2] * q[2]]; }
    function bars(X, V) {
      var r = V.rider, f = r.fork; return [-1, 1].map(function (s) { var p = [s * r.bars[0], r.bars[1], r.bars[2]], w = [s, 0, 0]; if (f) { p = add(f.at, rot(sub(p, f.at), f.way, -(X.bar || 0))); w = rot(w, f.way, -(X.bar || 0)); } var R = X.R; return { p: toW(X, V, p), way: mul([R[0][0] * w[0] + R[1][0] * w[1] + R[2][0] * w[2], R[0][1] * w[0] + R[1][1] * w[1] + R[2][1] * w[2], R[0][2] * w[0] + R[1][2] * w[1] + R[2][2] * w[2]], -1) }; });      // (way: towards the middle)
    }

    function sit(S, ch, X, V) {
      if (!V.rider || ch.kind !== 'biped') return false; X.ridden = true; S.mode = 'ride'; S.ride = { d: sp(), sy: null, svy: 0, acc: 0 }; S.act = null; S.jump = null; S.v = 0; S.om = 0; S.crouch = 0; S.airB = 0; S.standing = false;
      S.seat = { fore: sp(), side: sp(), up: sp(), slip: sp(), turn: sp(), hy: sp(), hp: sp(), hr: sp(), A: [0, 0, 0], rate: 0, foot: X.v < 0.5 && !V.hover ? 1 : 0, free: [0, 0], look: { t: 0, wait: 2, yaw: 0, pitch: -0.05, on: 0 }, gun: { q: 0, side: 1, dir: null, on: 0 }, behind: 0, rng: (Math.imul((S.seed || 0) >>> 0, 2654435761) ^ 0x3c6ef372) >>> 0, lean0: null, t: 0 };
      rnd(S.seat); rnd(S.seat); S.seat.look.wait = 1 + 3 * rnd(S.seat); S.events.push({ type: 'mount' }); return true;
    }
    function getOff(S, ch, env, X) { if (S.mode !== 'ride') return false; var h = S.h, x = S.px + 0.75 * Math.sin(h), z = S.pz - 0.75 * Math.cos(h); if (X) X.ridden = false; S.seat = null; S.ride = null; S.mode = 'ground'; M.stand(S, ch, env); M.place(S, ch, env, x, z, h); S.events.push({ type: 'dismount' }); return true; }

    function step(S, ch, X, V, inp, st, env, dt) {
      inp = inp || {}; var Q = S.seat, r = V.rider, k = ch.L / 0.92, T = ch.torso, A = ch.arms, reach = A.upper + A.lower, life = st && st.life != null ? st.life : 1, R = X.R, F = R[2], U = R[1], Rt = mul(R[0], -1), v = X.v, i, j; Q.t += dt;
      var h = X.h, head0 = [Math.cos(h), 0, Math.sin(h)], right0 = [-head0[2], 0, head0[0]], bank = Math.asin(clamp(R[0][1], -1, 1)), nose = Math.asin(clamp(F[1], -1, 1)), rate = dot(X.w, F), ground = !X.off, vlow = 1 - smooth(2.5, 6.5, v), G = Q.gun;
      // what he feels: how it pulls, brakes and bumps, without the rattle
      var kA = decay(14, dt); for (i = 0; i < 3; i++) Q.A[i] += (clamp(X.acc[i], -3 * G0, 3 * G0) - Q.A[i]) * kA; var af = dot(Q.A, F) / G0, au = dot(Q.A, U) / G0;
      // ---- where he is asked to look, and with which hand he shoots
      function bearing(p) { var d = sub(p, add(X.pos, mul(U, 0.6))); return wrap(Math.atan2(d[2], d[0]) - h); }
      var aims = !!(inp.armed && inp.aim), ba = aims ? bearing(inp.aim) : 0, arm = inp.armed && !V.hands && !!ch.mount && M.kitFits(ch, 'pistol'); if (G.q < 0.02) { G.can = true; G.side = inp.hand === 'left' ? 1 : inp.hand === 'right' ? 0 : aims && ba > 0.35 ? 0 : 1; } else if (aims && !inp.hand && (Math.abs(ba) < 2.5 && (G.side ? ba > 0.95 : ba < -0.95) || G.can === false)) arm = false; if (aims && (arm || G.q > 0) && (G.side ? ba > 1.7 : ba < -1.7)) ba += G.side ? -2 * PI : 2 * PI;      // (out of that arm's reach: it is put away and the other one takes over)
      var busy = S.act && S.act.name === 'reload' ? clamp(S.act.t / S.act.dur, 0, 1) : -1; G.q = clamp(G.q + (arm ? dt / 0.72 : -dt / 0.55), 0, 1); var gs = G.side ? -1 : 1, gun = smooth(0.48, 1, G.q);

      // ---- his own weight, on springs
      var steer = clamp(v * (X.want || 0) * 0.85, -0.95, 0.95), on = smooth(0.15, 0.55, Math.abs(bank));
      spring(Q.fore, -0.13 * clamp(af, -1.3, 1.3) * (af < 0 ? 1.1 : 1) + 0.55 * nose + (inp.tuck == null ? 0.25 : inp.tuck) * 0.9 * smooth(0.45, 0.95, v / V.vmax) + 0.10 * Q.up.x / 0.1, 9 / Math.sqrt(k), 0.62, dt); Q.fore.v -= 0.9 * (af - (Q.af || 0)); Q.af = af;
      Q.side.v -= 0.62 * (rate - Q.rate); Q.rate = rate; spring(Q.side, lerp(0.10 * bank * on, -0.50 * bank, vlow) + (Q.foot > 0.5 ? 0.02 : 0), 8.5 / Math.sqrt(k), 0.75, dt); Q.side.x = clamp(Q.side.x, -0.42, 0.42);
      spring(Q.slip, 0.055 * k * clamp(bank / 0.6, -1, 1) * (1 - vlow), 7, 1, dt); Q.up.v -= 0.85 * G0 * clamp(au, -2.5, 2.5) * dt; spring(Q.up, ground ? 0 : 0.085 * k, 11 / Math.sqrt(k), 0.55, dt); if (Q.up.x < -0.015 * k) { Q.up.x = -0.015 * k; Q.up.v = Math.max(Q.up.v, 0); } if (Q.up.x > 0.15 * k) { Q.up.x = 0.15 * k; Q.up.v = Math.min(Q.up.v, 0); }

      // ---- what he looks at
      var K = Q.look, want = steer, tip = -0.06 + 0.25 * clamp(nose, -0.3, 0.3), told = !!inp.look || aims; if (told) { want = aims ? ba : bearing(inp.look); var tgt = aims ? inp.aim : inp.look, hx = sub(tgt, add(X.pos, mul(U, 0.9 * k))); tip = clamp(Math.atan2(hx[1], Math.hypot(hx[0], hx[2])), -0.9, 0.8); K.on = 0; K.t = 0; }
      else if (life > 0) {
        K.t += dt; if (K.on > 0) { K.on -= dt; if (K.on <= 0) { K.t = 0; K.wait = (2.2 + 5 * rnd(Q)) / (0.4 + 0.6 * life); } } else if (K.t > K.wait && Math.abs(bank) < 0.25 && Math.abs(steer) < 0.3) { var a = rnd(Q), b = rnd(Q), g = 0; while (g < 3 && a > GLANCE[g][0]) a -= GLANCE[g++][0]; if (v < 0.5) g = g === 1 ? 3 : g; K.yaw = GLANCE[g][1] * (rnd(Q) < 0.5 ? -1 : 1) * (0.85 + 0.3 * b); K.pitch = GLANCE[g][2]; K.on = GLANCE[g][3] * (0.8 + 0.6 * b) * (v < 0.5 ? 2 : 1); }
        if (K.on > 0) { want = steer + life * K.yaw; tip = K.pitch; }
      }
      // (straight behind him: round the side that he has begun with)
      if (!aims && Math.abs(want) > 2.4 && want * Q.turn.x < 0 && Math.abs(Q.turn.x) > 0.1) want += want < 0 ? 2 * PI : -2 * PI;
      var far = Math.abs(want), sg = want < 0 ? -1 : 1, twist = sg * 0.62 * smooth(0.95, 2.4, far) + 0.10 * clamp(steer, -1, 1);
      if (gun > 0 && aims) {      // the arm turns the shoulders as far as it needs them: outwards it goes further than across him
        var lo = gs > 0 ? -0.45 : -2.3, hi = gs > 0 ? 2.3 : 0.45, t0 = clamp(0.30 * ba, -0.5, 0.5); if (ba - t0 > hi) t0 = ba - hi; if (ba - t0 < lo) t0 = ba - lo; G.can = Math.abs(t0) < 0.86; twist = lerp(twist, clamp(t0, -0.82, 0.82), gun);
      }
      spring(Q.turn, clamp(twist, -0.82, 0.82), 7.5, 0.9, dt); var back = far > 2.0 && !aims ? 1 : 0; Q.behind = clamp(Q.behind + (back && v < 0.9 * V.vmax ? dt / 0.45 : -dt / 0.40), 0, 1); if (back) Q.side1 = sg;

      // ---- the feet: one goes down when it stands
      var stands = !V.hover && ground && v < 0.9 && !(Math.abs(inp.speed || 0) > 0.3); Q.foot = clamp(Q.foot + (stands ? dt / 0.42 : -dt / 0.38), 0, 1); var down = smooth(0, 1, Q.foot); X.foot = Q.foot > 0.25 ? -1 : 0;

      // ---- seat, hips, back
      var P0 = toW(X, V, r.seat), H = add(add(P0, mul(U, HIPS * k + Q.up.x)), mul(Rt, Q.slip.x)), grip = bars(X, V), tw = Q.turn.x, rl = Q.side.x, B, L;
      if (Q.lean0 == null) Q.lean0 = fit(0.87); L = Q.lean0 + Q.fore.x - 0.30 * Math.abs(tw) * (1 - 0.4 * gun); var least = fit(0.985, L); if (L < least) L = least; L = clamp(L, -0.25, 1.15);
      // the back leaning forwards by l, over to the right by rl, and turned at the waist by tw
      function back1(l, tw1) { var u = rot(add(mul(U, Math.cos(l)), mul(F, Math.sin(l))), F, rl), f = rot(add(mul(F, Math.cos(l)), mul(U, -Math.sin(l))), F, rl), s = rot(Rt, F, rl); f = rot(f, u, -tw1); s = rot(s, u, -tw1); var c = add(H, mul(u, T.len)); return { u: u, f: f, s: s, c: c, sh: [add(mad(c, u, -0.04), mul(s, T.shoulderW)), add(mad(c, u, -0.04), mul(s, -T.shoulderW))] }; }
      // how far he has to lean so that his hands get to the bars with the arms stretched by this much
      function fit(part, from) { var l = from == null ? -0.2 : from, n; for (n = 0; n < 48; n++) { var b = back1(l, tw), d = 0; for (i = 0; i < 2; i++) if (Q.free[i] < 0.5) d = Math.max(d, len(sub(grip[i].p, b.sh[i]))); if (d <= part * reach || l > 1.15) return l; l += 0.03; } return l; }
      B = back1(L, tw);

      // ---- the head: nearer to level than he is, and looking where he wants to go
      var tilt = bank + rl, level = clamp(0.60 * tilt, -0.45, 0.45), yawMax = 1.30, hyaw = clamp(want, tw - yawMax, tw + yawMax); spring(Q.hy, hyaw, told || K.on > 0 ? 9 : 6.5, 0.95, dt); spring(Q.hp, tip, 9, 1, dt); spring(Q.hr, tilt - level, 11, 0.9, dt);
      var gz = add(mul(head0, Math.cos(Q.hy.x)), mul(right0, Math.sin(Q.hy.x))), side = [-gz[2], 0, gz[0]]; gz = add(mul(gz, Math.cos(Q.hp.x)), mul(Y, Math.sin(Q.hp.x))); var tl = Q.hr.x * Math.cos(Q.hy.x), hs = rot(side, gz, tl), ht = mix(B.u, unit(cross(hs, gz)), 0.55), eye = want; eye = clamp(eye, Q.hy.x - 0.6, Q.hy.x + 0.6);
      var lk = add(mul(head0, Math.cos(eye)), mul(right0, Math.sin(eye))); lk = unit(add(mul(lk, Math.cos(tip)), mul(Y, Math.sin(tip)))); var hd = add(B.c, mul(unit(ht), T.neck + T.headR * 0.7));

      // ---- the hands: at the bars, unless there is something else for them to do
      var hand = [grip[0].p, grip[1].p], pole = [0, 1].map(function (e) { var s = e ? -1 : 1; return add(add(mul(U, -0.75), mul(B.f, -0.45)), mul(Rt, s * (0.62 + 0.25 * Math.max(0, s * bank)))); }), free = [0, 0], w = null, D = M.PROPS.pistol;
      if (Q.behind > 0) { j = Q.side1 > 0 ? 0 : 1; if (!(G.q > 0 && j === G.side)) { var qb = smooth(0, 1, Q.behind), rest = add(add(P0, mul(F, -0.26 * k)), add(mul(Rt, (j ? -1 : 1) * 0.15 * k), mul(U, 0.05 * k))); hand[j] = add(mix(grip[j].p, rest, qb), mul(Rt, (j ? -1 : 1) * 0.16 * k * Math.sin(PI * qb))); free[j] = qb; pole[j] = mix(pole[j], add(mul(Rt, j ? -1 : 1), mul(U, -0.1)), qb); } }
      if (arm || G.q > 0) {
        /* The pistol: from the bar to the holster at that hip, out, and up; with nothing to aim at it is held before the shoulder, its muzzle up. */
        j = G.side; var s1 = gs, out1 = mul(B.s, s1), Hq = smooth(0, 0.40, G.q), Uq = smooth(0.48, 1, G.q), holster = add(add(H, mul(B.u, 0.09 * k)), add(mul(Rt, s1 * (0.185 * k)), mul(F, -0.02 * k))), hdir = unit(add(mul(B.u, -0.92), mul(F, -0.35))), hup = unit(off(mul(F, 1), hdir)), sh = B.sh[j];
        var rd = add(add(sh, mul(B.f, 0.24 * k)), add(mul(out1, 0.05 * k), mul(B.u, -0.05 * k))), rdir = unit(add(mul(U, 0.9), mul(F, 0.42))), rup = unit(off(mul(F, -1), rdir)), goal = rd, gd = rdir, gu = rup;
        // the arm goes round to where he aims, on its own side of him, and out to it and back: never at once
        var on1 = aims && G.can !== false; G.out = G.q < 0.02 ? 0 : clamp((G.out || 0) + (on1 ? dt / 0.28 : -dt / 0.24), 0, 1); if (on1) {
          var dA = unit(sub(inp.aim, sh)), yA = ba + wrap(Math.atan2(dA[2], dA[0]) - h - ba), pA = Math.asin(clamp(dA[1], -1, 1)); if (G.by == null || G.out <= dt / 0.27) { G.by = yA; G.bp = pA; } else { G.by += clamp(16 * dt / (1 + 16 * dt) * (yA - G.by), -8.5 * dt, 8.5 * dt); G.bp += clamp(16 * dt / (1 + 16 * dt) * (pA - G.bp), -6 * dt, 6 * dt); }
        }
        if (G.out > 0 && G.by != null) {
          var d1 = add(mul(add(mul(head0, Math.cos(G.by)), mul(right0, Math.sin(G.by))), Math.cos(G.bp)), mul(Y, Math.sin(G.bp))), go = smooth(0, 1, G.out), full = mad(sh, d1, 0.965 * reach), n1 = unit(off(Y, d1)), mz = add(full, add(mul(d1, D.len - D.grip[0]), mul(n1, -D.grip[1]))), to1 = on1 ? unit(sub(inp.aim, mz)) : d1;
          goal = add(mix(rd, full, go), mul(out1, 0.10 * k * Math.sin(PI * go))); gd = unit(mix(rdir, to1, go)); gu = unit(off(mix(rup, Y, go), gd));
        }
        if (busy >= 0) { var lap = add(B.c, add(mul(B.f, 0.25 * k), add(mul(B.u, -0.24 * k), mul(out1, 0.03 * k)))), bq = smooth(0, 0.16, busy) * (1 - smooth(0.84, 1, busy)); goal = mix(goal, lap, bq); gd = unit(mix(gd, unit(add(mul(F, 0.8), mul(U, 0.5))), bq)); gu = unit(off(mix(gu, U, bq), gd)); }
        if (!G.dir || Uq < 0.02) { G.dir = hdir; G.up = hup; } G.dir = toward(G.dir, unit(mix(hdir, gd, Uq)), 11 * dt * (0.3 + 0.7 * Uq) + Math.acos(clamp(dot(G.dir, unit(mix(hdir, gd, Uq))), -1, 1)) * decay(16, dt)); G.up = unit(off(mix(G.up, unit(off(mix(hup, gu, Uq), G.dir)), decay(16, dt)), G.dir));
        var ready = goal, arc = Math.sin(PI * Uq), at = G.q < 0.44 ? add(mix(grip[j].p, holster, Hq), mul(Rt, s1 * 0.13 * k * Math.sin(PI * Hq))) : add(mix(holster, ready, Uq), add(mul(out1, 0.10 * k * arc), mul(F, 0.05 * k * arc))), kick = S.kick && S.kick[0] ? S.kick[0].x : 0, up1 = S.rise ? S.rise.x : 0, dd = G.dir, uu = G.up; G.hit = on1 && G.out >= 1 && busy < 0 && G.q >= 1 && Math.acos(clamp(dot(G.dir, gd), -1, 1)) < 0.05;
        if (G.q >= 0.44) { at = mad(at, dd, clamp(kick, -0.07, 0.02)); var d3 = add(mul(dd, Math.cos(up1)), mul(uu, Math.sin(up1))); uu = add(mul(uu, Math.cos(up1)), mul(dd, -Math.sin(up1))); dd = d3; } hand[j] = at; free[j] = smooth(0, 0.12, G.q); pole[j] = G.q < 0.44 ? mix(pole[j], add(mul(out1, 1), mul(B.f, -0.7)), Hq) : add(mul(U, -1), add(mul(out1, 0.35), mul(B.f, -0.1)));
        w = G.q < 0.44 ? M.propBy('pistol', holster, hdir, hup, ch) : { at: at, d: dd, n: uu };
      } else { G.dir = G.by = null; G.hit = false; G.out = 0; }
      // a new magazine: the other hand lets go of the bar for it
      if (busy >= 0 && G.q > 0.9) { var o1 = 1 - G.side, s2 = o1 ? -1 : 1, belt = add(add(H, mul(B.u, 0.10 * k)), add(mul(B.s, s2 * 0.16 * k), mul(B.f, 0.08 * k))), well = mad(hand[G.side], G.up, -0.12), p3 = busy < 0.25 ? mix(grip[o1].p, belt, smooth(0, 0.25, busy)) : busy < 0.36 ? belt : busy < 0.60 ? mix(belt, well, smooth(0.36, 0.58, busy)) : mix(well, grip[o1].p, smooth(0.62, 1, busy)); hand[o1] = p3; free[o1] = smooth(0, 0.1, busy) * (1 - smooth(0.94, 1, busy)); pole[o1] = add(mul(U, -0.8), mul(B.s, s2 * 0.6)); }
      Q.free = free; var arms = [0, 1].map(function (e) { var kj = ik2(B.sh[e], hand[e], A.upper, A.lower, pole[e]); return { shoulder: B.sh[e], elbow: kj.mid, hand: kj.end, side: e ? -1 : 1 }; });
      if (w && w.at) { var off1 = sub(arms[G.side].hand, w.at); w = M.propBy('pistol', add(w.at, off1), w.d, w.n, ch); w.stow = 0; } else if (w) w.stow = 1;

      // ---- the legs: knees at the tank, the one on the inner side a little out; or a foot on the ground
      var pu = unit(mix(U, B.u, 0.3)), legs = [0, 1].map(function (e) {
        var ld = ch.legs[e], f = ld.foot, s = e ? -1 : 1, hip = add(H, mul(Rt, s * Math.abs(ld.attach[2]))), fd = unit(add(mul(F, 1), mul(U, -0.10 + 1.6 * Q.up.x))), un = U, ball = toW(X, V, [-s * r.pegs[0], r.pegs[1], r.pegs[2]]), leg = ld.upper + ld.lower, acr = Rt, open = 0.22 + 0.55 * Math.max(0, s * bank) * (1 - vlow) + 0.15 * vlow, pl = add(add(mul(F, 1), mul(U, 0.45)), mul(Rt, s * open));
        ball = add(ball, [0, 0, 0]); if (e && down > 0) {
          var gx = add(P0, mul(head0, 0.13 * k)), wide = 0.20 * k, gp, a1 = 0, an, t; for (t = 0; t < 10; t++) { gp = add([gx[0], 0, gx[2]], mul(right0, s * wide)); gp[1] = env.terrain(gp[0], gp[2]); an = add(add(gp, mul(head0, -f.fb * Math.cos(a1) + f.ah * Math.sin(a1))), [0, f.ah * Math.cos(a1) + f.fb * Math.sin(a1), 0]); var dl = len(sub(an, hip)); if (dl > 0.985 * leg) { if (wide > 0.14 * k) wide -= 0.02 * k; else a1 = Math.min(a1 + 0.12, 0.9); } else if (dl < 0.94 * leg && wide < 0.34 * k) wide += 0.025 * k; else break; }
          var fg = add(mul(head0, Math.cos(a1)), [0, -Math.sin(a1), 0]); ball = add(mix(ball, gp, down), add(mul(Rt, s * 0.10 * k * Math.sin(PI * down)), mul(Y, 0.05 * k * Math.sin(PI * down)))); fd = unit(mix(fd, fg, down)); un = unit(off(mix(U, Y, down), fd)); acr = unit(mix(Rt, right0, down)); pl = mix(pl, add(head0, mul(right0, s * 0.35)), down);
        }
        un = unit(off(un, fd)); var ank = add(mad(ball, fd, -f.fb), mul(un, f.ah)), kj = ik2(hip, ank, ld.upper, ld.lower, pl), sh2 = sub(kj.end, ank); return { hip: hip, knee: kj.mid, ankle: kj.end, heel: add(mad(ball, fd, -f.fb - f.hb), sh2), toe: add(mad(ball, fd, f.toe), sh2), ball: add(ball, sh2), planted: true, target: null, side: s, across: acr };
      });

      // ---- the core does the rest: what is in the gun, its recoil, and what happens when it is let off
      var seat = { S: { local: { root: [0, H[1], 0], axis: [1, 0, 0], up: [0, 1, 0] }, mode: 'seat', x: 0, px: H[0], pz: H[2], h: h, v: v, a: 0, om: X.om, standing: false }, ch: { id: 'cycle', saddle: { at: [0, 0], stirrup: [0.1, -0.5, 0.25], hands: [0.35, 0.15, 0.3], reins: null } } }, inp2 = { armed: G.q >= 0.5 && !!inp.armed, kit: arm || G.q > 0 ? 'pistol' : S.kit, fire: !!inp.fire && !!G.hit, reload: inp.reload && G.q >= 1, aim: aims ? inp.aim : null };
      if (ch.mount && ch.mount.civil && !arm && !(G.q > 0)) inp2.kit = 'hands'; if (inp2.kit === 'pistol' && S.kit !== 'pistol' && !(ch.mount && M.kitFits(ch, 'pistol'))) inp2.kit = S.kit;
      M.step(S, ch, inp2, st, { terrain: env.terrain, mount: seat }, dt);
      var p = S.pose; p.riding = true; p.root = H; p.legs = legs; p.arms = arms; p.chest = B.c; p.head = hd; p.gaze = gz; p.look = lk; p.hside = hs; p.u = B.u; p.f = B.f; p.side = B.s; p.hu = pu; p.heading = h; p.cheek = 0; p.item = null; p.carry = null; p.sheath = null; p.props = w ? [w] : []; if (w) { w.flash = S.flash ? S.flash[0] : 0; }
      p.grips = [0, 1].map(function (e) { return free[e] < 0.5 ? { p: grip[e].p, way: grip[e].way } : null; }); p.pitch = 0; p.lean = L; p.seat = { bank: bank, lean: L, roll: rl, twist: tw, foot: down, free: free.slice() }; if (p.grenade) p.grenade = { p: add(H, mul(B.u, 0.05)), held: false };
      S.px = X.px; S.pz = X.pz; S.h = h; S.v = v; S.om = X.om; S.y = H[1]; S.stats.gait = 'Riding'; return p;
    }
    return { sit: sit, step: step, off: getOff, bars: bars };
  };
});
