// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The rhythm of a walk: with life in it, no two strides last equally long, by about as much as in people and animals (a few
   per cent), a slow stride is followed more often by another slow one than chance would have it, and a machine keeps better
   time than either; without life every stride is the same.
     node js/test/rhythm_test.js                                                                                            */
'use strict';
const M = require('../core.js'), dt = 1 / 120, env = { terrain: () => 0 }; let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
function strides(id, v, life, seed, secs) {
  const ch = M.CHARACTERS[id], S = M.createState(ch, env), st = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life }, at = ch.legs.map(() => []); M.setSeed(S, seed); let slip = 0;
  for (let t = 0; t < secs; t += dt) { M.step(S, ch, { speed: v }, st, env, dt); for (const e of S.events) if (e.type === 'land' && t > 3) at[e.leg].push(t); S.events.length = 0; if (t > 3) slip = Math.max(slip, Math.abs(S.v - v)); }
  return { T: at.map((a) => a.slice(1).map((x, i) => x - a[i])), slip };
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, cv = (a) => { const m = mean(a); return 100 * Math.sqrt(mean(a.map((x) => (x - m) ** 2))) / m; }, after = (a) => { const m = mean(a), d = a.map((x) => x - m); return mean(d.slice(1).map((x, i) => x * d[i])) / mean(d.map((x) => x * x)); };
for (const [id, v, lo, hi] of [['person', 1.35, 1.4, 3.4], ['woman', 3, 1.4, 3.6], ['quad', 1.1, 1.6, 4], ['hyena', 2.7, 1.6, 4], ['horse', 4, 1.6, 4], ['scorpion', 0.6, 2.4, 6], ['wasp', 0.4, 2.4, 6], ['mech', 1.4, 0.5, 1.8], ['spider', 0.65, 0.5, 2]]) {
  const a = [3, 8, 21].map((s) => strides(id, v, 1, s, 70)), c = mean([].concat(...a.map((r) => r.T.map(cv)))), r = mean(a.map((q) => after(q.T[0]))), z = strides(id, v, 0, 3, 20);
  ok(c > lo && c < hi, `${id} at ${v} m/s: strides differ by ${c.toFixed(1)} % (one after another ${r.toFixed(2)})`); if (id === 'person' || id === 'hyena') ok(r > 0.1, `${id}: a slow stride is followed by a slow one`);
  ok(Math.max(...z.T.map(cv)) < 1.2, `${id}: without life they are alike (${Math.max(...z.T.map(cv)).toFixed(1)} %)`); ok(Math.max(...a.map((q) => q.slip)) < 0.02 * v + 0.02, `${id}: the pace asked for is kept`);
}
{ const a = strides('person', 1.35, 1, 5, 30).T[0].join(), b = strides('person', 1.35, 1, 5, 30).T[0].join(), c = strides('person', 1.35, 1, 6, 30).T[0].join(); ok(a === b && a !== c, 'the same seed walks the same way again, another seed another'); }
console.log(bad ? 'rhythm: ' + bad + ' FAILED' : 'rhythm: all passed'); process.exit(bad ? 1 : 0);
