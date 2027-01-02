// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - work with tools: hammer, axe, pickaxe and shovel
   A tool has a place where it works (the hammer's face, the bit, the point), a hand that stays and one that slides, and a way of its own. All a blow
   needs to be told is what is worked on (at) and which way the tool goes into it (into): how far he bends his back and his knees for that, how the handle
   lies as it lands and where his hands are then follows from there, as it does where he takes something from a shelf (reachFor in js/core.js). From
   that one place the blow is laid backwards: the hands go up on an arc about the shoulders (a hammer: about the elbow), the tool turns further than
   they do, and on the way down it comes after them and overtakes them. A right hand near the head carries an axe up and slides down to the other
   one as it falls. Numbers and where they are from: notes/life-and-models.md, 21.

     var Tools = ClioTools(ClioMotion);                                       // kits 'hammer', 'axe', 'pickaxe', 'shovel', for everybody who has hands
     inp.kit = 'axe'; inp.armed = true;                                       // in the hand; inp.stance = 'shoulder': he carries it on his shoulder
     inp.work = { at: [x, y, z], into: [0, -1, 0], rate, hold, deep, to }         // for as long as this is given he works there, standing; or true, for something before him
         at     what is hit; the ground where he digs
         into   which way the tool goes into it: down on a log or a nail, level into a wall or a tree (down, if not given)
         rate   blows in a second (else as people do, and slower with a heavier tool)
         deep   how deep it goes in (m; through a log and to the block under it: as much as that is high)
         hold   where his other hand holds what the hammer hits; to: where he throws what he digs up
     Tools.from(ch, 'axe', { at, into }, heading)                             // where to stand for that: { x, z, heading }
     Tools.spot(S, ch, env, side)                                             // what inp.work = true means for him: { at, into, to }; side: a nail in a wall, a tree
     S.events: { type: 'work', tool, kind: 'swing' (it starts down) | 'hit' | 'dig' | 'lift' | 'throw', n, pos, dir, speed (m/s), mass, vel (what is thrown), falls (s) }  */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioTools = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function mad(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  /* at: where on it the work is done (along it from its end, up); left: the hand that stays (from the end, m; null: it holds the work instead), far and near: the right
     hand as it lands and while it carries the head up; high: and at the top; carry: where it has it when it is only carried, hang: how the tool lies then (radians, up);
     up, down, stay: seconds; arc: how far the arms go up, turn: how far the tool turns (radians), rise: how far out the hands are at the top, of what they are as it
     lands, fold: how much nearer on the way there; snap: how much of the hands' speed is left as it lands; out: how far the tool leans out to the side at the top, past his shoulder; bite: how deep it goes in (m); tilt: how far the handle may be
     from square to its way; want: how far out the arms should be, of their length; bow, sink: how far his back and his knees go into it at least; top: knees and back at the top; most: the most he bends his knees; feet as in BLADES */
  var TOOLS = {
    hammer: { at: [0.315, -0.055], left: null, far: 0.07, near: 0.07, high: 0.07, carry: 0.07, hang: -0.45, up: 0.32, down: 0.18, stay: 0, arc: 1.05, turn: 1.95, rise: 1, fold: 0, snap: 0.55, out: 0.55, bite: 0, tilt: 0.35, skew: 0.35, want: 0.82, bow: 0.16, sink: 0.08, top: [0.04, 0.02], most: 1.4, feet: { front: 0.10, back: 0.11, wide: 0.02, out: [0.05, 0.40] } },
    axe: { at: [0.825, -0.115], left: 0.07, far: 0.21, near: 0.62, high: 0.34, carry: 0.68, hang: 0.10, up: 1.00, down: 0.36, stay: 0.50, arc: 1.95, turn: 2.35, rise: 0.80, fold: 0.26, snap: 0.30, bite: 0.045, tilt: 0.60, skew: 0.35, want: 0.84, bow: 0.42, sink: 0.28, top: [0, -0.14], most: 0.8, feet: { front: 0.04, back: 0.05, wide: 0.12, out: [0.15, 0.15] } },
    pickaxe: { at: [0.855, -0.29], left: 0.08, far: 0.24, near: 0.58, high: 0.36, carry: 0.70, hang: 0.08, up: 0.85, down: 0.36, stay: 0.40, arc: 1.65, turn: 1.95, rise: 0.82, fold: 0.24, snap: 0.30, bite: 0.09, tilt: 0.95, skew: 0.12, want: 0.84, bow: 0.60, sink: 0.30, top: [0.08, 0.02], most: 0.7, feet: { front: 0.14, back: 0.16, wide: 0.10, out: [0.05, 0.35] } },
    shovel: { at: [1.22, 0], left: 0.44, far: 0.05, near: 0.05, carry: 0.62, hang: -0.06, time: 3.4, bite: 0.17, tilt: 0.70, skew: 0.2, want: 0.55, bow: 0.55, sink: 0.30, top: [0.05, 0.06], most: 0.7, feet: { front: 0.24, back: 0.22, wide: 0.07, out: [0.10, 0.60] }, load: 3.2 }
  };
  var BACK = 0.30, ARM = 0.90, NECK = 0.04;      // (as in reachFor: how much of a bend the hips take back; how far an arm goes, less than there, as it is swung; how far the shoulders are below the chest's point)

  return function install(M) {
    // how somebody holds his own (ch.things.axe = { hands: { left, far, near, high, carry } }, metres from its end): any of the numbers above
    function its(ch, name) { var h = ch && ch.things && ch.things[name] && ch.things[name].hands, L = TOOLS[name], o = {}, k; if (!h) return L; for (k in L) o[k] = L[k]; for (k in h) if (h[k] != null && L[k] != null) o[k] = h[k]; return o; }
    // the middle between his shoulders with his knees bent by c and his back by th, in his own frame
    function mid(S, ch, c, th) { var Ts = ch.torso.len - NECK; return [S.x + Ts * Math.sin(th) * (1 - BACK), S.gRef.x + ch.rootHeight * (1 - ch.crouchDrop * c) + Ts * Math.cos(th), 0]; }
    /* The plane of a blow: into, which way the tool goes; e, the way from his hands to the work as far as it is square to that, a little upwards where that can be
       (a nail in a wall is hit with the hammer upright); from: whence he swings */
    function plane(S, ch, L, at, into) {
      var m = mid(S, ch, 0.1, 0.25), a, up = [0, 1, 0]; if (L.left == null) m[2] += ch.torso.shoulderW; a = sub(at, m); a = mad(a, into, -dot(a, into)); up = mad(up, into, -dot(up, into)); return unit(mad(a, up, 0.6));
    }
    // how the tool lies as it lands: its rear end (o), the way it points (d), its back (n)
    function landed(D, L, at, into, e, dl, deep) {
      var c = Math.cos(dl), s = Math.sin(dl), d = add(mul(e, c), mul(into, s)), n = sub(mul(e, s), mul(into, c)), p = mad(at, into, deep); return { o: mad(mad(p, d, -L.at[0]), n, -L.at[1]), d: d, n: n };
    }
    function dug(L, at, into, dl, deep) { var e = unit([1, 0, 0].map(function (x, i) { return x - into[i] * into[0]; })), d = unit(add(add(mul(into, Math.cos(dl)), mul(e, Math.sin(dl))), [0, 0, -0.18])), p = mad(at, into, deep); return { o: mad(p, d, -L.at[0]), d: d, n: unit([-d[1] * d[0], d[0] * d[0] + d[2] * d[2], -d[1] * d[2]]) }; }      // (its upper end is beside him and not before him: it points a little to the left)
    /* Of all the ways to stand there and hit it the one that costs least: a bent back, bent knees, a handle that is not square to its way, arms that are too long or too short. */
    function plan(S, ch, name, at, into, deep) {
      var L = its(ch, name), D = M.thing(ch, name), T = ch.torso, thick = ch.bulk ? Math.max(0, ch.bulk.front - 0.12) : 0, Ra = ARM * (ch.arms.upper + ch.arms.lower), best = null, e = plane(S, ch, L, at, into), i, j, k; if (deep == null) deep = L.bite;
      // how far a hand is before him, at its height
      function before(h, m, th) { var Ts = T.len - NECK, y = Ts * Math.cos(th), q = clamp((h[1] - m[1]) / y + 1, 0, 1); return h[0] - (m[0] - Ts * Math.sin(th) * (1 - q)); }
      for (k = 0; k <= 7; k++) {
        var dl = L.tilt * k / 7, w = L.time ? dug(L, at, into, dl, deep) : landed(D, L, at, into, e, dl, deep), hr = mad(w.o, w.d, L.far), hl = L.left == null ? null : mad(w.o, w.d, L.left);
        for (i = 0; i <= 14; i++) for (j = 0; j <= 24; j++) {
          var c = 0.1 * i, th = 0.05 * j; if (c > L.most || th < 0.2 * c) continue;
          var m = mid(S, ch, c, th), r = len(sub(hr, [m[0], m[1], m[2] + T.shoulderW])), q = hl ? len(sub(hl, [m[0], m[1], m[2] - T.shoulderW])) : L.want * Ra;
          var cost = 40 * (Math.max(r - Ra, 0) + Math.max(q - Ra, 0)) + 4 * (Math.max(L.want * Ra - r, 0) + Math.max(L.want * Ra - q, 0)) + 20 * ((L.time ? 0 : Math.max(0.20 + thick - before(hr, m, th), 0)) + (hl ? Math.max(0.22 + thick - before(hl, m, th), 0) : 0)) + c * (1 + 0.3 * c) + 0.6 * th * (1 + 0.8 * th) + 2.5 * Math.max(L.bow - th, 0) + 2.5 * Math.max(L.sink - c, 0) + L.skew * dl * (1 + dl);
          if (!best || cost < best.cost) best = { cost: cost, c: c, th: th, dl: dl };
        }
      }
      return best;
    }
    function planned(S, ch, B, name, at, into, deep) { var a = B.toL(at), p = plan(S, ch, name, a, unit(sub(B.toL(add(at, into)), a)), deep); return { at: at.slice(), into: into.slice(), deep: deep, c: p.c, th: p.th, dl: p.dl }; }
    function mixed(a, b, t) { return t >= 1 ? b : { at: lerp3(a.at, b.at, t), into: unit(lerp3(a.into, b.into, t)), deep: lerp(a.deep, b.deep, t), c: lerp(a.c, b.c, t), th: lerp(a.th, b.th, t), dl: lerp(a.dl, b.dl, t) }; }

    // a body that stands on level ground at a place of its own, for asking where to stand
    function still(ch, y) { return { x: 0, gRef: { x: y || 0 } }; }
    /* Where to stand for a piece of work: { x, z, heading, cost }. heading: which way he would rather face; what is hit from the side (a tree) is before him, and the way into it to his left. */
    function from(ch, name, o, heading, ground) {
      var L = its(ch, name), S = still(ch, ground || 0), into = unit(o.into || down(name)), h = heading || 0, flat = Math.sqrt(into[0] * into[0] + into[2] * into[2]), best = null, x, c, s, z = L.left == null ? ch.torso.shoulderW : 0;
      if (flat > 0.5) h = L.left == null ? Math.atan2(into[2], into[0]) : L.time ? h : Math.atan2(into[0], -into[2]);
      c = Math.cos(h); s = Math.sin(h); var il = L.time ? [Math.sqrt(1 - into[1] * into[1]), into[1], 0] : [into[0] * c + into[2] * s, into[1], -into[0] * s + into[2] * c];
      for (x = 0.24; x <= 1.5; x += 0.02) { var p = plan(S, ch, name, [x, o.at[1], z], il, o.deep), cost = p.cost + 0.5 * Math.abs(x - (L.bite > 0.05 ? 0.7 : 0.6)); if (!best || cost < best.cost - 1e-9) best = { cost: cost, x: x }; }
      return { x: o.at[0] - best.x * c + z * s, z: o.at[2] - best.x * s - z * c, heading: h, cost: best.cost, far: best.x };
    }
    function down(name) { return TOOLS[name].time ? [0.42, -0.9, 0] : [0, -1, 0]; }
    // what he works on if he is not told: a nail on a bench, a log on a block, the ground before him
    function spot(S, ch, env, name, side) {
      var L = its(ch, name), T = ch.torso, k = ch.L / 0.92, c = Math.cos(S.h), s = Math.sin(S.h), g = S.gRef.x, dir = side ? L.left == null ? [1, 0, 0] : unit([0, -0.45, -1]) : null, y = side ? (L.left == null ? 1.36 : 0.78) * k : name === 'hammer' ? ch.rootHeight + T.len - NECK - ch.arms.upper - 0.30 * k : name === 'axe' ? 0.72 * k : 0, into = dir || down(name), f = from(ch, name, { at: [0, y, 0], into: dir && L.left != null ? [dir[2] * -1, dir[1], 0] : into }, 0), z = L.left == null ? T.shoulderW : 0, x = f.far;
      function w(a, b) { return [S.px + a * c - b * s, 0, S.pz + a * s + b * c]; } var at = w(x, z), to = w(0.35 * k, -1.9 * k); at[1] = y > 0 ? g + y : env.terrain(at[0], at[2]); to[1] = env.terrain(to[0], to[2]);
      return { at: at, into: unit([into[0] * c - into[2] * s, into[1], into[0] * s + into[2] * c]), to: to };
    }

    // ------------------------------------------------- the time of it
    function begin(S, ch, B, W, k, env) {
      var name = M.KITS[S.kit].tool, L = its(ch, name), D = M.thing(ch, name), o = W === true ? spot(S, ch, env, name) : W, c = Math.cos(S.h), s = Math.sin(S.h), dn = down(name), into = o.into ? unit(o.into) : [dn[0] * c, dn[1], dn[0] * s];
      var p = planned(S, ch, B, name, o.at, into, o.deep != null ? o.deep : L.bite); return { name: 'work', tool: name, held: L.left + ' ' + L.far, kit: S.kit, t: 0, dur: 1e9, done: false, on: true, w: 0, stage: 0, x: 0, n: 0, amp: name === 'hammer' ? 0.55 : 0.9, p0: p, p1: p, p: p, hold: o.hold ? o.hold.slice() : null, to: o.to ? o.to.slice() : null, slow: Math.pow(D.was ? D.mass / D.was : 1, 0.27) * k, hit: null, prev: null, vel: [0, 0, 0], sh: 0, st: 0, load: 0, lies: null };
    }
    function secs(a, L, W) {      // of the three parts of a blow, for so many in a second
      var T = [L.up * a.slow, L.down * a.slow, L.stay * a.slow], all = T[0] + T[1] + T[2], r = W && W.rate; if (!r) return T; var want = clamp(1 / r, 0.22, 8); if (want >= all) return [T[0], T[1], T[2] + want - all];
      T[2] = Math.max(0, T[2] - (all - want)); all = T[0] + T[1] + T[2]; if (want < all) { var q = want / all; T[0] *= q; T[1] *= q; T[2] *= q; } return T;
    }
    function tick(S, ch, inp, dt, B, AC, a, k) {
      var L = its(ch, a.tool), W = inp.work, ok = !!W && S.standing && S.kit === a.kit && !!(inp.armed || ch.mount.civil) && !S.jump, bl = S.bl, q; a.t += dt;
      if (!ok && a.on && (!S.standing || !(a.stage === 1 && a.x > 0.25) || L.time)) a.on = false;
      a.w = clamp(a.w + (a.on ? dt / (0.55 * k) : -dt / ((S.standing ? 0.55 : 0.28) * k)), 0, 1); if (!a.on && a.w <= 0) { S.act = null; return; }
      var w = smooth(0, 1, a.w), F = L.feet, on = a.on ? 1 : 0;
      if (W && W !== true) { a.to = W.to ? W.to.slice() : a.to; a.hold = W.hold ? W.hold.slice() : null; }
      function renew() {      // the next one goes where the work is now
        a.p0 = a.p1; var held = L.left + ' ' + L.far; if (!a.on || !W || W === true) return; var i1 = W.into ? unit(W.into) : a.p1.into, d1 = W.deep != null ? W.deep : L.bite; if (len(sub(W.at, a.p1.at)) + len(sub(i1, a.p1.into)) + Math.abs(d1 - a.p1.deep) > 0.002 || a.held !== held) { a.p1 = planned(S, ch, B, a.tool, W.at, i1, d1); a.held = held; }
      }
      var c, th, tw, hy, side = 0, lat, sb, sp, sl;
      if (L.time) {
        var T0 = (W && W.rate ? clamp(1 / W.rate, 1.6, 12) : L.time * a.slow); q = a.x; a.x += dt / T0; if (a.x >= 1) { a.x -= 1; a.n++; renew(); }
        a.p = mixed(a.p0, a.p1, smooth(0.80, 1, a.x)); if (a.x < 0.5) a.p = a.p1; [['dig', 0.13], ['lift', 0.42], ['throw', 0.70]].forEach(function (e) { if (a.on && (q < e[1] || q > a.x) && a.x >= e[1] && a.x < e[1] + 0.2 && a.w > 0.6) a.hit = e[0]; });
        if (a.hit === 'dig') a.load = 1; var J = scoop(S, ch, B, a, L); c = J[6]; th = J[7]; tw = J[8]; hy = -0.45 * tw; AC.lean += w * (th - 0.42 * c);
      } else {
        var T = secs(a, L, W), i; a.x += (a.on ? a.n || a.w > 0.7 || a.x > 0 ? 1 : 0 : a.stage === 0 ? -1.3 : a.stage === 1 ? 1 : 0) * dt / T[a.stage]; a.x = Math.max(a.x, 0);      // (first he puts it to where it is to go, and then he lifts it; called away, he lets it down again the way it came)
        for (i = 0; i < 3 && a.x >= 1; i++) {
          var over = (a.x - 1) * T[a.stage]; if (a.stage === 1) { a.n++; if (a.w > 0.6) a.hit = 'hit'; a.stage = 2; } else if (a.stage === 0) { a.stage = 1; if (a.w > 0.6) a.hit = 'swing'; } else a.stage = 0;
          if (a.stage === 2 && T[2] < 1e-6) a.stage = 0; if (a.stage === 0) { renew(); a.amp = a.tool === 'hammer' ? clamp(0.36 + 1.64 * (T[0] + T[1] - 0.25), 0.3, 1) : 1; } a.x = over / Math.max(T[a.stage], 1e-6);
        }
        q = clamp(a.x, 0, 1); var ease = q * q * (3 - 2 * q), P2;
        if (a.stage === 0) { P2 = L.left == null ? Math.sin(0.5 * Math.PI * q) : q * q * q * (10 - 15 * q + 6 * q * q); a.sh = P2; a.st = L.left == null ? Math.sin(0.5 * Math.PI * Math.min(1, 1.12 * q)) : smooth(0, 0.96, q); sb = smooth(0.08, 1, q); sp = smooth(0.15, 0.95, q); a.p = mixed(a.p0, a.p1, ease); }
        else if (a.stage === 1) { a.sh = 1 - ((1 - L.snap) * ease + L.snap * Math.pow(q, 1.7)); a.st = 1 - Math.pow(q, 2.5); sb = 1 - smooth(0, 0.80, q); sp = 1 - smooth(0, 0.62, q); sl = 1 - smooth(0, 0.48, q); a.p = a.p1; }
        else { a.sh = a.st = sb = sp = 0; a.p = a.p1; } if (sl == null) sl = sb;      // (his back takes a moment to follow, so it is asked for sooner)
        var il = sub(B.toL(add(a.p.at, a.p.into)), B.toL(a.p.at)); lat = L.left == null ? 0 : clamp(-il[2], -1, 1); c = lerp(a.p.c, L.top[0], sb * a.amp); th = lerp(a.p.th, L.top[1] + 0.15 * Math.abs(lat), sl * a.amp);
        tw = lerp(-0.18 * lat, L.left == null ? 0.22 : 0.85 * lat + 0.16, sb * a.amp); hy = lerp(0.30 * lat + (L.left == null ? 0.06 : 0), L.left == null ? -0.10 : -0.62 * lat - 0.10, sp * a.amp); side = lat * lerp(0.03, -0.06, sb);
        AC.lean += w * (th - 0.42 * c); if (L.left != null) S.actRise = Math.max(S.actRise, 0.16 * w * sb * (1 - Math.abs(lat)));
      }
      S.actCrouch = Math.max(S.actCrouch, w * c); S.actBack = w * BACK * (ch.torso.len - NECK) * Math.sin(Math.max(th, 0)); AC.tw += w * tw; AC.side += w * side; bl.hy += w * hy; bl.side = -0.05 * w * (lat || 0) * (sb == null ? 0 : lerp(1, -1, sb));
      // (a tree is felled with one foot well ahead, and his weight goes over from the right one to the left)
      var wide = Math.abs(lat || 0); bl.f = [[-on * (F.back + 0.10 * wide), on * F.wide], [on * (F.front + 0.12 * wide), -on * F.wide]]; bl.fast = 1; AC.out = [on * lerp(F.out[1], 0.5, wide), on * F.out[0]]; bl.heel = [L.left == null ? 0 : 0.35 * w * wide * (1 - (sb || 0)), 0];
    }

    // ------------------------------------------------- where it is
    /* One shovelful: the right hand (3), how the shovel points (up; to the left is less than nothing), how it is turned about itself, knees, back, turn of the shoulders, by a line through these places,
       in his own frame. In with the foot and the arms, prised loose, up with the legs and a straighter back, round, and off. */
    function scoop(S, ch, B, a, L) {
      var at = B.toL(a.p.at), into = unit(sub(B.toL(add(a.p.at, a.p.into)), at)), k = ch.L / 0.92, w = dug(L, at, into, a.p.dl, a.p.deep), g = mad(w.o, w.d, L.far), p = Math.asin(clamp(w.d[1], -1, 1)), y0 = Math.atan2(w.d[2], w.d[0]), hip = S.gRef.x + ch.rootHeight, to = a.to ? B.toL(a.to) : [S.x + 0.35 * k, 0, -1.9 * k], yt = clamp(Math.atan2(to[2], to[0] - S.x), -1.9, 1.9), c = a.p.c, th = a.p.th, X = S.x;
      var up = mad(g, w.d, -0.20), K = [
        [0, up[0], up[1], up[2], p, y0, 0, 0.75 * c, 0.80 * th, 0],
        [0.13, g[0], g[1], g[2], p, y0, 0, c, th, 0],
        [0.24, g[0] - 0.03 * k, g[1] - 0.14 * k, g[2], p + 0.34, y0, 0, c, th, 0],
        [0.44, X + 0.10 * k, hip + 0.06 * k, 0.24 * k, -0.50, 0.30 * yt, 0, 0.55 * c, 0.62 * th, 0.18 * yt],
        [0.60, X + 0.17 * k, hip + 0.12 * k, 0.22 * k, -0.26, 0.66 * yt, 0, 0.30 * c, 0.40 * th, 0.42 * yt],
        [0.70, X + 0.22 * k, hip + 0.10 * k, 0.18 * k, 0.12, 0.92 * yt, -0.15, 0.25 * c, 0.34 * th, 0.60 * yt],
        [0.78, X + 0.22 * k, hip + 0.10 * k, 0.17 * k, 0.20, 1.00 * yt, -0.75, 0.30 * c, 0.36 * th, 0.64 * yt]], n = K.length, x = a.x, i = n - 1, o = [], j, h;
      while (i > 0 && x < K[i][0]) i--; function key(m) { var q = ((m % n) + n) % n, r = K[q].slice(); r[0] += m < 0 ? -1 : m >= n ? 1 : 0; return r; }
      var k0 = key(i - 1), k1 = key(i), k2 = key(i + 1), k3 = key(i + 2), H = k2[0] - k1[0], t = (x - k1[0]) / H, t2 = t * t, t3 = t2 * t;
      for (j = 1; j < 10; j++) { var m1 = (k2[j] - k0[j]) / (k2[0] - k0[0]), m2 = (k3[j] - k1[j]) / (k3[0] - k1[0]); if ((k2[j] - k1[j]) * (k1[j] - k0[j]) <= 0) m1 = 0; if ((k3[j] - k2[j]) * (k2[j] - k1[j]) <= 0) m2 = 0; o.push((2 * t3 - 3 * t2 + 1) * k1[j] + (t3 - 2 * t2 + t) * H * m1 + (3 * t2 - 2 * t3) * k2[j] + (t3 - t2) * H * m2); }
      return o;
    }
    // the tool at work, in his frame: where the right hand has it (h), its bearing, the hands along it. now: the middle between his shoulders as it is
    function working(S, ch, B, a, now) {
      var L = its(ch, a.tool), D = M.thing(ch, a.tool), p = a.p;
      if (L.time) { var J = scoop(S, ch, B, a, L), cp = Math.cos(J[3]), sp = Math.sin(J[3]), cy = Math.cos(J[4]), sy = Math.sin(J[4]), d1 = [cp * cy, sp, cp * sy], n1 = [-sp * cy, cp, -sp * sy], r1 = cross(d1, n1); return { g: [J[0], J[1], J[2]], d: d1, n: add(mul(n1, Math.cos(J[5])), mul(r1, Math.sin(J[5]))), h: L.far, left: lerp(L.left, L.left - 0.08, smooth(0.44, 0.7, a.x) * (1 - smooth(0.8, 1, a.x))) }; }
      var at = B.toL(p.at), into = unit(sub(B.toL(add(p.at, p.into)), at)), up = mul(into, -1), e = plane(S, ch, L, at, into), v = cross(e, up), dl = p.dl + (a.stage === 2 && L.left != null ? 0.09 * Math.sin(2 * Math.PI * a.x) * Math.sin(Math.PI * a.x) : 0), w = landed(D, L, at, into, e, dl, p.deep), ref = L.left == null ? L.far : L.left, m0 = mid(S, ch, p.c, p.th), P0 = mad(w.o, w.d, ref);
      var Q = L.left == null ? mad(P0, e, -0.95 * ch.arms.lower) : m0, r = sub(P0, Q), ra = dot(r, e), rb = dot(r, up), rc = dot(r, v), f1 = L.arc * a.amp * a.sh, f2 = L.turn * a.amp * a.st, rho = lerp(1, L.rise, a.sh) * (a.stage === 0 ? 1 - L.fold * Math.sin(Math.PI * clamp(a.x, 0, 1)) : 1);
      function rot(q, f) { var x = dot(q, e), y = dot(q, up), z = dot(q, v), c = Math.cos(f), s = Math.sin(f); return add(add(mul(e, x * c - y * s), mul(up, x * s + y * c)), mul(v, z)); }
      var P = add(add(Q, mul(rot(add(add(mul(e, ra), mul(up, rb)), mul(v, rc)), f1), rho)), mul(sub(now, m0), smooth(0, 0.35, a.sh))), d = rot(w.d, f2), n = rot(w.n, f2), h = a.stage === 0 ? lerp(lerp(L.far, L.near, smooth(0.02, 0.42, a.x)), L.high, smooth(0.45, 1, a.x)) : a.stage === 1 ? lerp(L.high, L.far, smooth(0.05, 0.85, a.x)) : L.far;
      if (L.out) { P = mad(P, v, 0.12 * L.out * a.amp * a.sh); d = unit(mad(d, v, L.out * a.amp * a.st)); n = unit(mad(n, d, -dot(n, d))); }
      return { g: mad(P, d, h - ref), d: d, n: n, h: h, left: L.left };
    }
    /* From one bearing (d0, n0) to another as w goes from 0 to 1, and back: it turns from however it lies just then (m, null at first), by as much as is left to do in
       the time that is left; so it does not matter that the two move meanwhile, or lie the opposite way round, where there is no telling which way is the shorter. */
    function over(X, m, w, d0, n0, d1, n1) {
      if (w <= 0) return { d: d0, n: n0, w: 0 }; if (w >= 1) return { d: d1, n: n1, w: 1 }; var b = !m ? X.turn(d0, n0, d1, n1, w) : w >= m.w ? X.turn(m.d, m.n, d1, n1, (w - m.w) / (1 - m.w)) : X.turn(m.d, m.n, d0, n0, 1 - w / m.w); return { d: b[0], n: b[1], w: w };
    }
    /* The tool in the hand, on the shoulder, at work, and on its way between those. X: { chest, u, f, side: his axes, free: where the free right hand would be, sh: where the shoulders are (right, left), all as they are in the end;
       by, stow, turn: from the core }. Gives { w: the tool, k: how much he is at work, two: how much the left hand is on it, left: a place for the left hand, or null } */
    function held(S, ch, X, B, act, e, dt) {
      var name = M.KITS[S.kit].tool, L = its(ch, name), D = M.thing(ch, name), a = act && act.name === 'work' && act.tool === name ? act : null, k = ch.L / 0.92, Ra = 0.965 * (ch.arms.upper + ch.arms.lower), thick = ch.bulk ? Math.max(0, ch.bulk.front - 0.12) : 0, w = a ? smooth(0, 1, a.w) : 0, i;
      // carried: it hangs from the hand and goes with it
      var fw = X.free[0] - X.sh[0][0], pt = L.hang + 0.9 * fw, g = X.free, d = unit([Math.cos(pt), Math.sin(pt), -0.10]), n = [-Math.sin(pt), Math.cos(pt), 0], h = L.carry, left = null, two = 0; n = unit(mad(n, d, -dot(n, d)));
      S.toolUp += ((X.over ? 1 : 0) - S.toolUp) * (1 - Math.exp(-6 / k * dt)); if (name !== 'hammer' && S.toolUp > 0.001) {      // or lies on the shoulder, and the hand holds its end down
        var s = smooth(0, 1, S.toolUp), c = add(X.sh[0], add(mul(X.u, 0.075 + (ch.bulk ? 0.05 : 0)), mul(X.side, -0.03))), g2 = add(X.sh[0], add(add(mul(X.f, 0.25 * k + thick), mul(X.u, -0.15 * k)), mul(X.side, -0.03))), d2 = unit(sub(c, g2)), n2 = name === 'shovel' ? mul(X.u, -1) : mad(mul(X.side, -1), X.u, 0.25), b2; n2 = unit(mad(n2, d2, -dot(n2, d2))); b2 = X.turn(d, n, d2, n2, s); g = lerp3(g, g2, s); g = add(g, mul(X.f, 0.12 * Math.sin(Math.PI * s))); d = b2[0]; n = b2[1]; h = lerp(h, name === 'shovel' ? 0.36 : 0.22, s);
      }
      if (a) {
        var now = mul(add(X.sh[0], X.sh[1]), 0.5), p = working(S, ch, B, a, now), b;
        b = a.lies = over(X, a.lies, w, d, n, p.d, p.n); g = lerp3(g, p.g, w); if (w < 1) g = add(g, mul(X.f, 0.10 * Math.sin(Math.PI * w))); d = b.d; n = b.n; h = lerp(h, p.h, w); left = p.left;
        two = left == null ? 0 : smooth(0.35, 0.95, a.w);
        // the end of the handle goes past his belly, not through it
        if (left != null && !L.time) { var e1 = sub(mad(g, d, -h), X.chest), a1 = dot(e1, X.u), a2 = 0.135 * k + thick - dot(e1, X.f), a3 = w * (1 - smooth(0.0, 0.25, a1)); if (a2 > -0.05) g = mad(g, X.f, a3 * (a2 > 0.05 ? a2 : 5 * (a2 + 0.05) * (a2 + 0.05))); }
        // the hand that slides takes hold nearer where it does not reach as far as it would
        if (left != null && !L.time) { var o1 = mad(g, d, -h), v1 = sub(o1, X.sh[0]), b1 = dot(v1, d), c1 = dot(v1, v1) - 0.86 * Ra * Ra, q1 = b1 * b1 - c1, m1 = Math.max(Math.sqrt(Math.max(q1, 0) + 0.0225) - 0.15 - b1, left + 0.12), x1 = h - m1; if (x1 > -0.04) { h -= w * (x1 > 0.04 ? x1 : 6.25 * (x1 + 0.04) * (x1 + 0.04)); g = mad(o1, d, h); } }
        // no further from either shoulder than the arm is long: the whole of it comes nearer, gently
        for (i = 0; i < 8; i++) { var s1 = i & 1, on = s1 ? two : smooth(0, 0.4, a.w); if (s1 && left == null) continue; var q = mad(g, d, s1 ? left - h : 0), r = sub(q, X.sh[s1]), l = len(r), l0 = 0.93 * Ra, l1 = 0.07 * Ra; if (l > l0) g = mad(g, r, -on * (l - l0 - l1 * (1 - Math.exp((l0 - l) / l1))) / l); }
      }
      e = clamp(e / 0.96, 0, 1); if (e < 1) { var st = X.stow(name), b3 = S.toolLies = over(X, S.toolLies, e, st.dir, st.up, d, n); g = lerp3(mad(st.o, st.dir, h), g, e); d = b3.d; n = b3.n; } else S.toolLies = null;
      var o = mad(g, d, -h), W = X.by(name, o, d, n); W.grip = g.slice(); W.fore = left == null ? null : mad(o, d, left); W.load = a && L.time && a.load ? 1 : 0;
      if (a) told(S, B, a, L, D, W, dt);
      return { w: W, two: two, k: w, left: L.left == null && a ? { p: B.toL(a.hold || beside(S, a)), k: w } : null };
    }
    function beside(S, a) { var c = Math.cos(S.h), s = Math.sin(S.h), p = a.p, i = p.into, r = [-s, 0, c]; r = unit(mad(r, i, -dot(r, i))); return add(p.at, add(mul(r, -0.13), mul(i, -0.02))); }      // (his left hand on the work, a hand's breadth from the nail)
    // what the work does, for whoever listens
    function told(S, B, a, L, D, W, dt) {
      var pt = B.toW(add(W.o, add(mul(W.dir, L.at[0]), mul(W.up, L.at[1])))), v = a.vel, l = len(v);
      if (a.hit) {
        var ev = { type: 'work', tool: a.tool, kind: a.hit, n: a.n, pos: a.hit === 'hit' || a.hit === 'dig' ? a.p.at.slice() : pt.slice(), dir: a.hit === 'hit' ? unit(a.p.into) : l > 1e-6 ? mul(v, 1 / l) : [0, -1, 0], speed: l, mass: a.hit === 'lift' || a.hit === 'throw' ? L.load : D.mass };
        if (a.hit === 'throw') { var bc = B.toW(mad(W.o, W.dir, L.at[0] - 0.13)); ev.pos = bc; ev.to = a.to ? a.to.slice() : null; ev.vel = M.lob(bc, a.to || B.toW([S.x + 0.35, S.gRef.x, -1.9]), 6); ev.falls = (ev.vel[1] + Math.sqrt(Math.max(0, ev.vel[1] * ev.vel[1] + 19.62 * (bc[1] - (ev.to ? ev.to[1] : S.gRef.x))))) / 9.81; a.load = 0; }
        S.events.push(ev); a.hit = null;
      }
      a.vel = a.prev ? mul(sub(pt, a.prev), 1 / dt) : [0, 0, 0]; a.prev = pt;
    }

    var out = { TOOLS: TOOLS, begin: begin, tick: tick, held: held, from: from, spot: function (S, ch, env, side) { var kt = M.KITS[S.kit]; return kt && kt.tool ? spot(S, ch, env, kt.tool, side) : null; }, plan: plan }; M.tools = out; return out;
  };
});
