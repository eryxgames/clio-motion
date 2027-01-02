// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* CLIo Motion - a creature opens its mouth
   For bodies on skeletons of their own (js/creature.js). Left alone the jaw works with the breath; told to, the mouth bites, roars,
   shows itself slowly, or stays as far open as it is asked to. Head, neck and body go with it; the feet stay where they stand.

     inp.mouth = 0.6                    held so far open: 0 shut, 1 as wide as it goes. null: left to itself again
     inp.mouth = 'bite'                 once: wide open and back, forward, shut ('bite' event as the jaws meet)
     inp.mouth = 'roar'                 once: takes breath, head up, wide open and trembling ('roar' event, with how long it lasts)
     inp.mouth = 'reveal'               once: what hangs round the mouth parts first, the jaw follows, waits, and goes all the way
                                        ('reveal' event when it is wide open)
     inp.mouth = { do: 'bite', target: [x, y, z], much: 1, hold: 2 }      target: where the head turns to; much: how big the movement is;
                                        hold: seconds it stays open (roar, reveal). Infinity: until it is told something else
   A word may stay there for as long as one likes: it is done once. To have it again, take it away for a step in between.

   What moves. A bone called Jaw is enough: how far it goes is then guessed. A file may say it, in asset.extras.clio.mouth, and have other
   bones take part, as pincers, lips or feelers:
     { "Jaw": { "axis": [1, 0, 0], "shut": -25, "wide": 20 }, "FeelerL1_1": { "axis": [0, 0, 1], "wide": 40 } }
   degrees from how it is in the file, about an axis of the file (x left, y up, z ahead) that turns with the bone's parent. A hinge called
   Jaw in asset.extras.hinges is read the same way.

     Mouth.read(extras, o, gape) -> { bone name: { axis (the character's), shut, wide: rad } }
     Mouth.step(S, ch, inp, dt)         a step: S.mouth { k: how far it is told, 0..1, open, part: the jaw and the rest, 0..1, nod, reach, yaw, shake } */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ClioMouth = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, RAD = PI / 180;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function wrap(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }
  // through [time, value] pairs, gently at each
  function along(keys, t) { var i = 0; if (t <= keys[0][0]) return keys[0][1]; while (i < keys.length - 1 && t > keys[i + 1][0]) i++; return i === keys.length - 1 ? keys[i][1] : keys[i][1] + (keys[i + 1][1] - keys[i][1]) * smooth(keys[i][0], keys[i + 1][0], t); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  function read(extras, o, gape) {
    extras = extras || {}; var say = o && o.mouth || extras.clio && extras.clio.mouth || null, h = extras.hinges && extras.hinges.Jaw, out = {}, k;
    var all = {}; if (h && (isNum(h.shut) || isNum(h.wide))) all.Jaw = h; for (k in say || {}) all[k] = say[k];
    function one(q, shut, wide) { var a = q.axis === 'y' ? [0, 1, 0] : q.axis === 'z' ? [0, 0, 1] : Array.isArray(q.axis) && q.axis.length === 3 ? q.axis : [1, 0, 0], l = Math.hypot(a[0], a[1], a[2]) || 1; return { axis: [a[2] / l, a[1] / l, -a[0] / l], shut: isNum(q.shut) ? q.shut * RAD : shut, wide: isNum(q.wide) ? q.wide * RAD : wide }; }
    for (k in all) { var q = all[k] || {}; out[k] = one(q, 0, k === 'Jaw' ? clamp(0.9 - (isNum(q.shut) ? -q.shut * RAD : 0), 0.3, 0.9) : 0); out[k].told = true; }
    // not told: shut is no further than the jaw goes when it breathes, which has never hurt anybody
    if (!out.Jaw && gape != null) out.Jaw = one({}, -0.35 * gape, clamp(1.05 - gape, 0.3, 0.8));
    return out;
  }

  /* The moves, as [seconds, how much] for a body whose legs swing in 1.4 s; larger ones take longer. open: the jaw; part: whatever else
     belongs to the mouth; nod: the head, up; reach: the body, ahead */
  var MOVES = {
    bite: function () { return { open: [[0, 0.1], [0.24, 1], [0.31, 1], [0.37, 0], [0.56, 0]], part: [[0, 0], [0.22, 1], [0.32, 1], [0.40, 0]], nod: [[0, 0], [0.24, 0.30], [0.37, -0.22], [0.50, -0.14], [0.78, 0]], reach: [[0, 0], [0.22, -0.45], [0.37, 1], [0.48, 0.85], [0.80, 0]], go: [0.56, 0.80], at: 0.365 }; },
    roar: function (h) { h = h == null ? 1.2 : h; var e = 0.66 + h; return { open: [[0, 0.1], [0.36, 0.22], [0.66, 1], [e, 0.92], [e + 0.55, 0.05]], part: [[0, 0], [0.36, 0.1], [0.66, 1], [e, 0.9], [e + 0.6, 0]], nod: [[0, 0], [0.36, -0.20], [0.72, 0.38], [e, 0.30], [e + 0.7, 0]], reach: [[0, 0], [0.36, -0.55], [0.72, 0.40], [e, 0.25], [e + 0.7, 0]], shake: [[0.5, 0], [0.7, 1], [e, 0.8], [e + 0.2, 0]], go: [e + 0.45, e + 0.8], at: 0.52, last: h + 0.3 }; },
    reveal: function (h) { h = h == null ? 1.6 : h; var e = 3.1 + h; return { open: [[0, 0], [0.9, 0], [1.35, 0.20], [1.8, 0.24], [3.1, 1], [e, 1], [e + 1.1, 0]], part: [[0, 0], [1.5, 0.75], [3.0, 1], [e, 1], [e + 1.3, 0]], nod: [[0, 0], [1.2, -0.10], [3.1, 0.20], [e, 0.20], [e + 1.2, 0]], reach: [[0, 0], [1.4, -0.15], [3.1, 0.30], [e, 0.30], [e + 1.2, 0]], shake: [[2.6, 0], [3.1, 0.25], [e, 0.25], [e + 0.3, 0]], go: [e + 1.1, e + 1.5], at: 3.05 }; }
  };
  var LATE = { bite: 0.40 };      // a bite that has met may be followed by the next

  function step(S, ch, inp, dt) {
    var w = inp && inp.mouth, m = S.mouth; if (w == null && !m) return; if (!m) m = S.mouth = { k: 0, open: 0, part: 0, nod: 0, reach: 0, yaw: 0, shake: 0, v: 0, act: null, was: null };
    var T = clamp(2 * PI * Math.sqrt(ch.L / 9.81) / 1.4, 0.45, 2), word = typeof w === 'string' ? w : w && typeof w === 'object' ? w.do : null, more = w && typeof w === 'object' ? w : {}, hold = isNum(w) ? clamp(w, 0, 1) : null, a = m.act;
    if (S.mode === 'ragdoll' || S.mode === 'fall') { a = m.act = null; word = hold = null; }
    if (word !== m.was) { m.was = word; if (MOVES[word] && (!a || a.name !== word || a.t > (LATE[word] || 1e9) * T)) a = m.act = { name: word, t: 0, move: MOVES[word](more.hold == null ? null : clamp(+more.hold || 0, 0, 1e9)), much: isNum(more.much) ? clamp(more.much, 0, 1.5) : 1, target: more.target || null, from: { k: m.k, open: m.open, part: m.part, nod: m.nod, reach: m.reach }, done: false }; }
    if (hold != null && a) { m.v = 0; a = m.act = null; }
    if (a) {
      // from wherever it was when it was told
      var t0 = a.t, c = a.move, s, q; a.t += dt; s = a.t / T; q = smooth(0, 0.14, s); var F = a.from, M = a.much, Mo = Math.min(M, 1);
      m.k = Math.max(F.k * (1 - q), q) * (1 - smooth(c.go[0], c.go[1], s)); m.open = F.k * F.open * (1 - q) + (1 - F.k * (1 - q)) * Mo * along(c.open, s); m.part = F.part * (1 - q) + q * Mo * along(c.part, s); m.nod = F.nod * (1 - q) + q * M * along(c.nod, s); m.reach = F.reach * (1 - q) + q * M * along(c.reach, s); m.shake = c.shake ? M * along(c.shake, s) : 0;
      // the head turns to what it is after, and back again at the end
      var g = a.target, at = S.mouthAt || S.pose && S.pose.root, to = 0, up = 0; if (g && at) { to = clamp(wrap(Math.atan2(g[2] - S.pz, g[0] - S.px) - S.h), -0.9, 0.9); up = clamp(Math.atan2(g[1] - at[1], Math.max(Math.hypot(g[0] - S.px, g[2] - S.pz), 0.5 * ch.L)), -0.5, 0.5); }
      var turnBack = 1 - smooth(c.go[0], c.go[1], s), r = 1 - Math.exp(-dt * 16 / T); m.yaw += (to * turnBack - m.yaw) * r; m.up = (m.up || 0) + (up * turnBack - (m.up || 0)) * r;
      if (!a.done && a.t >= c.at * T && S.events) { a.done = true; var e = { type: a.name, pos: at ? at.slice() : null, dir: [Math.cos(S.h + m.yaw), 0, Math.sin(S.h + m.yaw)] }; if (c.last != null) e.last = c.last * T; if (g && at) e.miss = Math.hypot(g[0] - at[0], g[1] - at[1], g[2] - at[2]); S.events.push(e); }
      if (s >= c.go[1]) { m.act = null; m.k = m.nod = m.reach = m.shake = m.part = 0; }
    } else {
      var w0 = 13 / T, n = Math.max(1, Math.ceil(dt * w0 / 0.5)), h = dt / n, d = 1 - Math.exp(-dt * 7 / T); if (hold != null) { if (m.k < 0.01) { m.open = 0.1; m.v = 0; } while (n-- > 0) { m.v += (w0 * w0 * (hold - m.open) - 1.8 * w0 * m.v) * h; m.open += m.v * h; } m.open = clamp(m.open, 0, 1); }
      m.part += ((hold != null ? hold : 0) - m.part) * d; m.k += ((hold != null ? 1 : 0) - m.k) * (hold != null ? 1 - Math.exp(-dt * 14 / T) : d); m.nod += ((hold || 0) * 0.10 - m.nod) * d; m.reach -= m.reach * d; m.shake -= m.shake * d; m.yaw -= m.yaw * d; m.up = (m.up || 0) * (1 - d); if (hold == null && m.k < 1e-3) { m.k = 0; m.open = 0; m.v = 0; }
    }
    m.t = (m.t || 0) + dt;
  }
  // how far a bone of the mouth is turned: idle: where it would be by itself
  function angle(m, b, idle, jaw) { if (!m) return idle; var x = b.shut + (b.wide - b.shut) * (jaw ? m.open : m.part); if (!jaw) return idle + x * m.k; return idle + (x + (b.wide - b.shut) * 0.045 * m.shake * (Math.sin(51 * m.t) + 0.6 * Math.sin(83 * m.t + 1)) - idle) * m.k; }
  return { read: read, step: step, angle: angle, MOVES: Object.keys(MOVES) };
});
