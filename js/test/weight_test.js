// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// What is carried weighs, and people go about walking in their own way.
const M = require('../core.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL  ' + m); } }, DT = 1 / 120, D = 180 / Math.PI, env = { terrain: () => 0 };
const st = (weight, o) => Object.assign({ bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 0, weight }, o);
const fin = (o) => typeof o === 'number' ? isFinite(o) : !o || typeof o !== 'object' || Object.keys(o).every((k) => fin(o[k]));
function run(id, ask, secs, weight, each, o) {
  o = o || {}; const ch = Object.assign({}, M.CHARACTERS[id], { things: o.things || null }), S = M.createState(ch, env); if (o.manner !== undefined) M.manner(S, o.manner, o.much);
  for (let i = 0; i < secs / DT; i++) { M.step(S, ch, ask(i * DT, S), st(weight), env, DT); if (each) each(S.pose, S, i * DT, ch); S.events.length = 0; } return S;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, range = (a) => Math.max(...a) - Math.min(...a);
const lean = (p) => Math.atan2(p.chest[0] - p.root[0], p.chest[1] - p.root[1]) * D, tip = (p) => Math.atan2(p.chest[2] - p.root[2], p.chest[1] - p.root[1]) * D;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// nothing of it asked for: nothing is changed
{ const a = [], b = [], ask = () => ({ speed: 1.4, kit: 'rifle', armed: true }); run('soldier', ask, 4, 0, (p) => a.push(p.root, p.props[0].o)); run('soldier', ask, 4, undefined, (p) => b.push(p.root, p.props[0].o)); ok(same(a, b), 'weight 0 is not the same as none');
  const c = [], e = []; run('person', () => ({ speed: 1.4 }), 4, 1, (p) => c.push(p.root, p.arms[0].hand)); run('person', () => ({ speed: 1.4 }), 4, 0, (p) => e.push(p.root, p.arms[0].hand)); ok(same(c, e), 'empty hands weigh something');
  const g = []; run('person', () => ({ speed: 1.4 }), 4, 0, (p) => g.push(p.root, p.arms[0].hand), { manner: {} }); ok(same(g, e), 'a manner with nothing in it changes something'); }

// a load in front leans the body back, one at the side to the other side, and the heavier the more
{ const held = {}; for (const kit of ['rifle', 'chaingun']) { const L = [[], []]; [0, 1].forEach((w) => run('soldier', () => ({ speed: 1.2, kit, armed: true }), 8, w, (p, S, t) => { if (t > 3) L[w].push(lean(p)); })); held[kit] = mean(L[1]) - mean(L[0]); }
  ok(held.rifle < -0.8, 'the rifle does not lean him back: ' + held.rifle.toFixed(1)); ok(held.chaingun < held.rifle - 2, 'the chaingun leans him back no more than the rifle: ' + held.chaingun.toFixed(1)); ok(held.chaingun > -14, 'he falls over backwards');
  const cs = [], c0 = []; run('person', () => ({ speed: 1.2, kit: 'case' }), 8, 1, (p, S, t) => { if (t > 3) cs.push(tip(p)); }); run('person', () => ({ speed: 1.2, kit: 'case' }), 8, 0, (p, S, t) => { if (t > 3) c0.push(tip(p)); }); const side = mean(cs) - mean(c0); ok(side < -1.5 && side > -9, 'a case in the right hand does not lean him to the left: ' + side.toFixed(1)); }
// it is slower, takes longer to start and to stop, and the steps get shorter
{ const go = (kit) => { let v = 0, half = 0, slow = 0, len = 0; run('soldier', (t) => ({ speed: t > 2 && t < 8 ? 3 : 0, kit, armed: true }), 11, 1, (p, S, t) => { if (t > 7 && t < 8) { v = S.v; len = S.stats.step || S.v / S.stats.cadence; } if (!half && S.v > 1) half = t - 2; if (t > 8 && !slow && S.v < 0.5 * v) slow = (t - 8) / v; }); return { v, half, slow }; };
  const a = go('hands'), b = go('chaingun'); ok(b.v < a.v - 0.2, 'as fast with a chaingun as without'); ok(b.half > a.half * 1.1, 'off as quickly with it: ' + a.half + ' ' + b.half); ok(b.slow > a.slow * 1.1, 'stopped as quickly with it: ' + a.slow + ' ' + b.slow); }
// a heavy gun comes round later than a light one, and a light one of the same kind kicks more
{ const at = (kit, things) => { let t9 = 0; run('soldier', (t, S) => ({ kit, armed: true, aim: [S.px + 9 * Math.cos(t > 2 ? 0.7 : 0), 1.4, S.pz + 9 * Math.sin(t > 2 ? 0.7 : 0)] }), 4, 1, (p, S, t) => { if (t > 2 && !t9 && S.twist.x > 0.63) t9 = t - 2; }, { things }); return t9; };
  const p = at('pistols'), r = at('rifle'), c = at('chaingun'), h = at('rifle', { rifle: { mass: 11 } }); ok(p < r && r < c, 'aiming takes as long with every gun: ' + [p, r, c]); ok(h > r, 'an eleven kilo rifle comes round as fast as one of three and a half: ' + h);
  const kick = (mass) => { let k = 0; run('soldier', (t) => ({ kit: 'rifle', armed: true, aim: [9, 1.4, 0], fire: t > 1 }), 2, 1, (q, S) => { k = Math.max(k, Math.abs(S.kick[0].x)); }, { things: { rifle: { mass } } }); return k; }; ok(kick(2) > 1.2 * kick(8), 'a light rifle kicks no more than a heavy one'); }
// somebody else's gun: the hands go to its own grips, the weapon stays where the body holds it
for (const [kit, kind, t] of [['rifle', 'rifle', { len: 0.8, grip: [0.29, -0.13], gripLow: [0.24, -0.2], fore: [0.59, -0.08], mass: 11 }], ['shotgun', 'shotgun', { len: 0.92, grip: [0.22, -0.15], gripLow: [0.2, -0.2], fore: [0.59, -0.1], mass: 9 }]]) {
  let off = 0; run('soldier', (s) => ({ kit, armed: true, speed: s > 3 ? 1.4 : 0 }), 6, 1, (p, S, s) => { if (s < 1.5) return; const w = p.props[0], u = w.up, g = w.o.map((v, i) => v + w.dir[i] * t.grip[0] + u[i] * t.grip[1]), h = p.arms[1].hand.map((v, i) => v - w.o[i]), x = h[0] * w.dir[0] + h[1] * w.dir[1] + h[2] * w.dir[2], y = h[0] * u[0] + h[1] * u[1] + h[2] * u[2]; off = Math.max(off, Math.hypot(...g.map((v, i) => v - p.arms[0].hand[i])), Math.abs(y - t.fore[1]), Math.hypot(...h.map((v, i) => v - x * w.dir[i] - y * u[i])), x - t.fore[0], t.grip[0] + 0.18 - x); }, { things: { [kind]: t } }); ok(off < 0.02, kit + ' of his own: a hand is ' + (100 * off).toFixed(1) + ' cm from where it belongs'); }
// with nothing to aim at it points down if asked, and comes up for a target
{ let low = 0, up = 0; run('soldier', (t, S) => ({ kit: 'rifle', armed: true, speed: 1.4, low: 1, aim: t > 3 ? [S.px + 9, 1.4, S.pz] : null }), 5, 1, (p, S, t) => { if (Math.abs(t - 2.9) < 0.005) low = p.props[0].dir[1]; if (t > 4.9) up = p.props[0].dir[1]; }); ok(low < -0.3, 'the muzzle does not point down: ' + low); ok(up > -0.15, 'it stays down though he aims: ' + up); }

// the ways of walking differ as they are said to
{ const w = {}; for (const m of [null, 'man', 'trained man', 'woman', 'trained woman']) { const hip = [], turn = [], feet = [], el = [], ch = []; run('person', () => ({ speed: 1.35 }), 9, 0, (p, S, t) => { if (t < 4) return; const L = p.legs, h = L[0].hip.map((v, i) => v - L[1].hip[i]), s = p.arms[0].shoulder.map((v, i) => v - p.arms[1].shoulder[i]); hip.push(Math.asin(h[1] / Math.hypot(...h)) * D); turn.push(Math.atan2(s[0], s[2]) * D); feet.push(Math.abs(L[0].ankle[2] - L[1].ankle[2])); el.push(p.arms[0].elbow[2] - p.arms[0].shoulder[2]); ch.push(p.chest[2]); }, { manner: m }); w[m || 'any'] = { hip: range(hip), turn: range(turn), feet: mean(feet), el: mean(el), ch: range(ch) }; }
  ok(w.woman.hip > w.any.hip * 1.3 && w.man.hip < w.any.hip, 'the hips'); ok(w.woman.ch < w.man.ch && w['trained man'].ch > 1.3 * w.man.ch, 'the shoulders go from side to side'); ok(w['trained man'].feet > w.man.feet && w.man.feet > w.any.feet && w.any.feet > w.woman.feet, 'the feet apart'); ok(w['trained man'].el > w.any.el + 0.015, 'the elbows out'); }
// every one of them at every pace, in the hands of everybody, and half of it is half of it
for (const id of ['person', 'worker', 'soldier']) if (M.CHARACTERS[id]) for (const m in M.MANNERS) for (const speed of [0, 0.6, 1.4, 2.6, 4.5]) { let good = true; run(id, (t) => ({ speed, steer: t > 2 ? 0.5 : 0, crouch: t > 3 ? 0.6 : 0 }), 4, 1, (p) => { if (!fin(p)) good = false; }, { manner: m, much: 1.5 }); ok(good, id + ' as a ' + m + ' at ' + speed + ' breaks'); }
{ const S = M.createState(M.CHARACTERS.person, env); M.manner(S, 'woman', 0.5); ok(Math.abs(S.manner.hips - (1 + 0.5 * (M.MANNERS.woman.hips - 1))) < 1e-12, 'half a manner'); M.manner(S, null); ok(S.manner === null, 'taken back'); }
console.log(bad ? bad + ' wrong' : 'weight and manners: all passed'); process.exit(bad ? 1 : 0);
