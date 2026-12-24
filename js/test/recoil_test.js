// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
// A shot pushes whoever fires it, he stands to a heavy gun, and one pistol is held in both hands.
const M = require('../core.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL  ' + m); } }, DT = 1 / 120, D = 180 / Math.PI, env = { terrain: () => 0 }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const st = (weight, o) => Object.assign({ bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 0, weight }, o);
const fin = (o) => typeof o === 'number' ? isFinite(o) : !o || typeof o !== 'object' || Object.keys(o).every((k) => fin(o[k]));
const turn = (p) => { const a = p.arms[0].shoulder, b = p.arms[1].shoulder; return Math.atan2(-(a[0] - b[0]), a[2] - b[2]) * D; }, lean = (p) => Math.atan2(p.chest[0] - p.root[0], p.chest[1] - p.root[1]) * D;
/* Stands and aims, and at 3 s pulls the trigger for so long. What he does is counted from where he was a moment before. */
function shoot(kit, held, o) {
  o = o || {}; const ch = Object.assign({}, M.CHARACTERS[o.id || 'soldier'], o.ch, { things: o.things || null }), S = M.createState(ch, env), r = { back: 0, chest: 0, head: 0, lean: 0, turn: 0, up: 0, off: 0, fore: 0, slip: 0, shots: 0, at: [], t: [], fin: true }; let b = null, w0 = null;
  const wait = (M.KITS[kit].spin || 0);
  for (let i = 0; i < (o.secs || 7) / DT; i++) {
    const t = i * DT, p = M.step(S, ch, Object.assign({ kit, armed: true, aim: [S.px + 25 * Math.cos(S.h), 1.4, S.pz + 25 * Math.sin(S.h)], fire: t >= 3 && t < 3 + wait + held, speed: 0 }, o.ask ? o.ask(t) : null), st(o.weight == null ? 1 : o.weight), env, DT);
    r.shots += S.events.filter((e) => e.type === 'fire').length; S.events.length = 0; if (!fin(p)) r.fin = false; const w = p.props[0];
    if (t > 3 + wait - 2 * DT && !b) { b = { gun: w.o[0], chest: p.chest[0], head: p.head[0], lean: lean(p), turn: turn(p), hips: p.root[1], feet: p.legs.map((l) => l.ball.slice()) }; r.rest = b; }
    if (b) { const x = [w.o[0] - b.gun, p.chest[0] - b.chest, p.head[0] - b.head]; r.at.push(x[1]); r.t.push(t); r.back = Math.min(r.back, x[0]); r.chest = Math.min(r.chest, x[1]); r.fore = Math.max(r.fore, x[1]); r.head = Math.min(r.head, x[2]); r.lean = Math.min(r.lean, lean(p) - b.lean); r.turn = Math.max(r.turn, turn(p) - b.turn);
      if (!S.act) { r.up = Math.max(r.up, Math.asin(w.dir[1]) * D); r.off = Math.max(r.off, Math.abs(Math.atan2(w.dir[2], w.dir[0])) * D); } p.legs.forEach((l, k) => { r.slip = Math.max(r.slip, far(l.ball, b.feet[k])); }); r.end = x[1]; }
  }
  r.S = S; r.ch = ch; return r;
}
const mm = (x) => (1000 * x).toFixed(0) + ' mm';

// a single shot: he is pushed back and comes forward again, a shotgun does more of it than a rifle, and the feet stay where they are
const rifle = shoot('rifle', 0.03), gauge = shoot('shotgun', 0.03);
ok(rifle.fin && rifle.shots === 1 && gauge.shots === 1, 'not one shot each: ' + [rifle.shots, gauge.shots]);
ok(rifle.back < -0.020 && rifle.back > -0.060, 'a rifle goes back ' + mm(rifle.back)); ok(gauge.back < 1.6 * rifle.back && gauge.back > -0.130, 'a shotgun goes back ' + mm(gauge.back) + ', a rifle ' + mm(rifle.back));
ok(rifle.chest < -0.015 && rifle.chest > rifle.back - 0.005 && gauge.chest < 1.6 * rifle.chest, 'the chest goes back ' + mm(rifle.chest) + ' and ' + mm(gauge.chest));
ok(rifle.lean < -1.2 && rifle.lean > -5 && gauge.lean < rifle.lean - 1, 'he is tipped back by ' + rifle.lean.toFixed(1) + ' and ' + gauge.lean.toFixed(1) + ' degrees'); ok(rifle.turn > 1 && gauge.turn > rifle.turn, 'the shoulder with the gun is not the one that goes back: ' + [rifle.turn, gauge.turn]);
ok(Math.abs(rifle.end) < 0.015 && Math.abs(gauge.end) < 0.020, 'he does not come back to where he stood: ' + mm(rifle.end) + ', ' + mm(gauge.end)); ok(rifle.slip < 0.001 && gauge.slip < 0.001, 'a foot moves: ' + mm(Math.max(rifle.slip, gauge.slip)));
ok(rifle.off < 1.2 && gauge.off < 2, 'the gun is turned off what he aims at: ' + rifle.off.toFixed(1) + ', ' + gauge.off.toFixed(1)); ok(rifle.up > 1 && gauge.up > rifle.up, 'the muzzle does not climb');
// the head lags behind the chest: it is not hung on it stiffly
{ const S = []; let lag = 0; const ch = M.CHARACTERS.soldier, T = M.createState(ch, env); let b = null; for (let i = 0; i < 400; i++) { const t = i * DT, p = M.step(T, ch, { kit: 'shotgun', armed: true, aim: [25, 1.4, 0], fire: t >= 3 && t < 3.03 }, st(1), env, DT); T.events.length = 0; if (t < 3) b = p.head[0] - p.chest[0]; else if (t < 3.1) lag = Math.max(lag, p.head[0] - p.chest[0] - b); } ok(lag > 0.002 && lag < 0.05, 'the head stays behind by ' + mm(lag)); }

// a burst: he gives way first, then leans into it, and when it stops he comes forward before he stands as before
{ const b = shoot('rifle', 1.6), i = (t) => b.at[b.t.findIndex((x) => x >= t)]; ok(b.shots > 12 && b.chest < 1.8 * rifle.chest && b.chest > -0.16, 'a burst pushes him ' + mm(b.chest)); ok(i(4.55) > b.chest + 0.02, 'he does not lean into it: ' + mm(i(4.55)) + ' after ' + mm(b.chest)); ok(b.fore > 0.015 && b.fore < 0.12, 'he does not come forward when it stops: ' + mm(b.fore)); ok(b.slip < 0.001, 'a foot moves: ' + mm(b.slip)); ok(b.off < 3, 'the gun wanders off by ' + b.off.toFixed(1)); }

// he stands to a heavy gun: one foot ahead, the feet further apart, lower; to a sword or with empty hands he does not
{ const c = shoot('chaingun', 1.5), f = (r) => r.rest.feet[1][0] - r.rest.feet[0][0], wide = (r) => r.rest.feet[0][2] - r.rest.feet[1][2]; ok(c.fin && c.shots > 25, 'the chaingun does not fire');
  ok(f(c) > f(rifle) + 0.08 && f(rifle) > 0.1, 'the left foot is ahead by ' + mm(f(rifle)) + ' with a rifle, ' + mm(f(c)) + ' with a chaingun'); ok(wide(c) > wide(rifle) + 0.06, 'and no wider apart: ' + mm(wide(rifle)) + ', ' + mm(wide(c)));
  ok(c.rest.hips < rifle.rest.hips - 0.03, 'and no lower: ' + mm(c.rest.hips) + ', ' + mm(rifle.rest.hips)); ok(c.off < 3 && c.up < 3, 'the chaingun wanders off by ' + [c.off, c.up].map((x) => x.toFixed(1))); ok(c.chest < -0.05 && c.fore > 0.05 && c.fore < 0.2, 'the chaingun pushes him ' + mm(c.chest) + ', then he comes forward ' + mm(c.fore));
  const S = M.createState(M.CHARACTERS.soldier, env); let q = 0; for (let i = 0; i < 400; i++) { M.step(S, M.CHARACTERS.soldier, { kit: 'sword', armed: true, aim: [25, 1.4, 0] }, st(1), env, DT); q = S.recoil.q.x; } ok(q < 1e-3, 'he stands to a sword as to a gun');
  const g = M.createState(M.CHARACTERS.soldier, env); let b0, b1; for (let i = 0; i < 1100; i++) { const t = i * DT; M.step(g, M.CHARACTERS.soldier, { kit: 'rifle', armed: true, aim: t < 3 ? [25, 1.4, 0] : null }, st(1), env, DT); if (i === 350) b0 = g.pose.legs[1].ball[0] - g.pose.legs[0].ball[0]; } b1 = g.pose.legs[1].ball[0] - g.pose.legs[0].ball[0]; ok(b0 > 0.1 && b1 < 0.05, 'his feet do not come back together once he has done: ' + mm(b0) + ', ' + mm(b1)); }

// what it depends on: the body and what is on it, the gun and what it fires; and more than he can stand sends him back a step
{ const big = shoot('shotgun', 0.03, { ch: { mass: 130 } }); ok(big.chest > 0.8 * gauge.chest, 'a man of 130 kg is pushed as far: ' + mm(big.chest) + ', ' + mm(gauge.chest));
  const soft = shoot('shotgun', 0.03, { things: { shotgun: { kick: 1.2 } } }); ok(soft.chest > 0.5 * gauge.chest, 'a light load kicks as hard: ' + mm(soft.chest)); const S = shoot('shotgun', 0.03, { things: { shotgun: { kick: 10 } } }); ok(S.fin && S.S.px < -0.15 && S.S.px > -0.9 && S.slip > 0.1, 'three times the kick does not send him back a step: ' + mm(S.S.px)); ok(Math.abs(gauge.S.px) < 1e-6, 'an ordinary one does: ' + mm(gauge.S.px)); }
// without weight there is none of it, half of it is half
{ const o = shoot('shotgun', 0.03, { weight: 0 }), h = shoot('shotgun', 0.03, { weight: 0.5 }); ok(o.S.recoil === null, 'recoil without weight'); ok(h.chest < 0.3 * gauge.chest && h.chest > 0.85 * gauge.chest, 'half the weight, ' + mm(h.chest) + ' of ' + mm(gauge.chest)); }
// on the move, and from every other kind of gun
{ const w = shoot('rifle', 2, { ask: () => ({ speed: 1.4 }) }); ok(w.fin && w.shots > 14 && w.S.v > 1.2 && w.off < 6, 'walking: ' + [w.shots, w.S.v, w.off]); for (const k of ['pistols', 'chainguns', 'rpg', 'flamer', 'pistol']) for (const id of ['soldier', 'gunner', 'commando']) { const r = shoot(k, 1.2, { id }); ok(r.fin && r.shots && r.chest > -0.2 && r.fore < 0.2, id + ' with ' + k + ': ' + [r.shots, mm(r.chest), mm(r.fore)]); } }

// one pistol in both hands: before the middle of him, both hands at its grip, the arms long; the other hand loads it; and it is put away
{ const ch = M.CHARACTERS.soldier, S = M.createState(ch, env), got = { apart: 0, off: 0, z: 0, reach: 9, pouch: 9, away: 0 }; let shots = 0, loaded = 0, near = 9, many = 0;
  for (let i = 0; i < 9 / DT; i++) { const t = i * DT, p = M.step(S, ch, { kit: 'pistol', armed: t < 7.5, aim: [25, 1.4, 0], fire: t > 2 && t < 5.2 }, st(1), env, DT), w = p.props[0], L = S.local; S.events.forEach((e) => { if (e.type === 'fire') shots++; if (e.type === 'loaded') loaded++; }); S.events.length = 0;
    if (t > 1 && (p.props.length !== 1 || w.kind !== 'pistol')) many++; if (t > 1.5 && t < 7.4 && !S.act) { got.off = Math.max(got.off, far(p.arms[0].hand, w.grip)); got.apart = Math.max(got.apart, far(p.arms[0].hand, p.arms[1].hand)); got.z = Math.max(got.z, Math.abs(L.props[0].grip[2] - L.chest[2])); got.reach = Math.min(got.reach, far(p.arms[0].hand, p.arms[0].shoulder)); }
    if (S.act && S.act.name === 'reload') { got.pouch = Math.min(got.pouch, L.arms[1].hand[1] - L.root[1]); near = Math.min(near, far(p.arms[1].hand, w.magB)); } if (t > 8.7) got.away = Math.max(got.away, far(p.arms[1].hand, w.grip)); }
  ok(!many, 'there is not one pistol'); ok(shots === 12 && loaded === 1, 'twelve rounds and a new magazine: ' + [shots, loaded]); ok(got.off < 0.012 && got.apart < 0.08, 'the hands are off its grip: ' + mm(got.off) + ', ' + mm(got.apart) + ' from each other'); ok(got.z > 0.02 && got.z < 0.045, 'it is not before the right eye: ' + mm(got.z)); ok(got.reach > 0.36, 'the arms are not held out: ' + mm(got.reach)); ok(got.pouch < 0.2 && near < 0.02, 'no magazine is fetched: ' + [got.pouch, near]); ok(got.away > 0.3 && S.pose.props[0].stow > 0.95, 'it is not put away'); }
console.log(bad ? bad + ' failed' : 'recoil, stance and the pistol in both hands: all passed'); process.exit(bad ? 1 : 0);
