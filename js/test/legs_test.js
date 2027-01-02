// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* More than eight legs (js/core.js, setSeed): every leg has a rhythm of its own, and a body with ten, fourteen or twenty walks
   and turns as one with six does.
     node js/test/legs_test.js */
'use strict';
const M = require('../core.js'), G = require('../glb.js'), R = require('../recipe.js')(G, require('../form.js')), C = require('../creature.js')(M, G); let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
const finite = (o) => typeof o === 'number' ? isFinite(o) : !o || typeof o !== 'object' || Object.keys(o).every((k) => finite(o[k])), env = { terrain: () => 0 }, style = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 };
for (const n of [6, 8, 10, 14, 20]) {
  const r = R.make({ skeleton: { like: 'creature', legs: n, height: 0.3, length: 0.16 * n, legBones: 2 }, faces: 1500, clips: [], parts: [{ name: 'body', like: 'skeleton' }] }), m = C.open(G.read(r.bytes), { clear: false }), ch = m.character;
  for (const seed of [0, 7]) {
    const S = M.createState(ch, env); M.setSeed(S, seed); let good = true, slide = 0, least = n, was = [], k;
    for (let i = 0; i < 900; i++) { const p = M.step(S, ch, { speed: 0.8 * ch.vmax, steer: i > 600 ? 0.5 : 0 }, style, env, 1 / 60); S.events.length = 0; good = good && finite(p) && finite(S.beat); let down = 0; for (k = 0; k < n; k++) { const l = S.legs[k], b = l.swing ? null : l.ball.slice(); if (b) down++; if (i < 590 && b && was[k]) slide = Math.max(slide, Math.hypot(b[0] - was[k][0], b[2] - was[k][2])); was[k] = b; } if (i > 120) least = Math.min(least, down); }
    ok(ch.legs.length === n && good && S.beat.own.length === Math.max(8, n) && S.x > 1 && least >= 2 && slide < 1e-3, `${n} legs, seed ${seed}: ${S.x.toFixed(1)} m in 15 s, never fewer than ${least} feet down, a standing foot moves ${(1000 * slide).toFixed(2)} mm a frame at most`);
  }
}
console.log(bad ? 'legs: ' + bad + ' FAILED' : 'legs: all passed'); process.exit(bad ? 1 : 0);
