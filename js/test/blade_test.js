// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Blows with a blade: the edge goes first, no faster than people are, the hips before the shoulders before the blade, the foot down as it is at its
   fastest, clear of the shield and of his own head; one after another without a jump; and punches that begin at the hips. */
const M = require('../core.js'), ST = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1, weight: 1 }, env = { terrain: () => 0 }, so = M.CHARACTERS.soldier;
const add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]), mul = (a, k) => a.map((x) => x * k), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), len = (a) => Math.sqrt(dot(a, a)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const deg = (x) => (57.3 * x).toFixed(0) + ' deg', cm = (x) => (100 * x).toFixed(1) + ' cm'; let n = 0, bad = 0; function ok(c, t) { n++; if (!c) { bad++; console.log('FAIL ' + t); } }
function start(ch, o, DT) { const S = M.createState(ch, env); let p; for (let i = 0; i < 3 / DT; i++) p = M.step(S, ch, Object.assign({ kit: 'sword', armed: true }, o), ST, env, DT); S.events.length = 0; return S; }
function nearShield(p) {
  const s = p.props[1], w = p.props[0], r = cross(s.dir, s.up); let best = 9;
  for (const [a, b, rad] of [[p.arms[0].elbow, p.arms[0].hand, 0.04], [w.o, w.muzzle, 0.01]]) for (let i = 0; i <= 14; i++) { const v = sub(add(a, mul(sub(b, a), i / 14)), s.o), x = dot(v, s.dir); best = Math.min(best, Math.hypot(Math.max(0, -x, x - 0.62), Math.max(0, Math.abs(dot(v, s.up)) - 0.03), Math.max(0, Math.abs(dot(v, r)) - 0.21)) - rad); } return best;
}
const angle = (a) => Math.atan2(a[0], a[2]);
// one blow, looked at closely
function blow(ch, kind, o, DT) {
  const S = start(ch, o, DT), K = M.SWINGS[kind], q = { tip: [0, 0], hips: [0, 0], turn: [0, 0], edge: 0, land: null, shield: 9, head: 9, grip: 0, strike: null, line: [], x0: [S.px, S.pz] }; let was = null, p;
  for (let i = 0; i < 1.9 / DT; i++) {
    p = M.step(S, ch, Object.assign({ kit: 'sword', armed: true, swing: i ? null : Object.assign({ kind }, o && o.how) }, o), ST, env, DT); const t = (i + 1) * DT, w = p.props[0], mid = add(w.grip, mul(w.dir, 0.6)), hy = angle(sub(p.legs[0].hip, p.legs[1].hip)), ty = angle(p.side), T = S.act ? S.act.T : 9;
    if (was) {
      const v = len(sub(w.muzzle, was.tip)) / DT, vm = mul(sub(mid, was.mid), 1 / DT), vp = sub(vm, mul(w.dir, dot(vm, w.dir))); if (v > q.tip[0]) q.tip = [v, t];
      if (kind !== 'thrust' && S.act && S.act.live && len(vp) > 4) q.edge = Math.max(q.edge, Math.acos(Math.max(-1, Math.min(1, -dot(vp, w.up) / len(vp)))));
      if (T > K.wind - 0.14 && T < K.wind + K.cut) { const a = Math.abs(hy - was.hy) / DT, b = Math.abs(ty - was.ty) / DT; if (a > q.hips[0]) q.hips = [a, t]; if (b > q.turn[0]) q.turn = [b, t]; }
    }
    if (T > K.wind && T < K.wind + K.cut) q.line.push(w.muzzle.slice()); q.shield = Math.min(q.shield, nearShield(p)); for (let e = 0; e <= 10; e++) q.head = Math.min(q.head, len(sub(add(w.o, mul(sub(w.muzzle, w.o), e / 10)), p.head)) - 0.12);
    for (let e = 0; e < 2; e++) q.grip = Math.max(q.grip, len(sub(p.arms[e].hand, p.props[e].grip)));
    S.events.forEach((e) => { if (e.type === 'land' && e.leg === K.leg && q.land == null && t > K.wind - 0.05) q.land = t; if (e.type === 'strike') q.strike = { t, e }; }); S.events.length = 0; was = { tip: w.muzzle.slice(), mid, hy, ty };
  } q.S = S; q.p = p; q.went = Math.hypot(S.px - q.x0[0], S.pz - q.x0[1]); return q;
}
const DT = 1 / 240, FE = M.BLADES.sword.feet;
for (const kind of Object.keys(M.SWINGS)) {
  const q = blow(so, kind, {}, DT), K = M.SWINGS[kind], hit = K.wind + K.lands * K.cut, to = kind + ': ';
  if (kind === 'thrust') { const a = q.line[0], d = sub(q.line[q.line.length - 1], a), l = len(d); let off = 0; q.line.forEach((x) => { const r = sub(x, a); off = Math.max(off, len(sub(r, mul(d, dot(r, d) / l / l)))); }); ok(off < 0.02, to + 'the point leaves its line by ' + cm(off)); ok(q.tip[0] > 3.5 && q.tip[0] < 7, to + 'at ' + q.tip[0].toFixed(1) + ' m/s'); }
  else { ok(q.edge < 0.07, to + 'the edge is ' + deg(q.edge) + ' off its way'); ok(q.tip[0] > 11 && q.tip[0] < 16, to + 'the point goes at ' + q.tip[0].toFixed(1) + ' m/s'); }
  ok(q.strike && Math.abs(q.strike.t - hit) < 0.02, to + 'lands when it says'); ok(q.strike && q.strike.e.point[0] - q.x0[0] > 1.4, to + 'it reaches ' + (q.strike ? (q.strike.e.point[0] - q.x0[0]).toFixed(2) : 0) + ' m');
  ok(q.hips[1] < q.turn[1] - 0.02, to + 'the hips are at their fastest after ' + q.hips[1].toFixed(2) + ' s, the shoulders after ' + q.turn[1].toFixed(2)); ok(kind === 'thrust' || q.turn[1] < q.tip[1] - 0.02, to + 'and the blade after them');
  ok(q.land != null && Math.abs(q.land - hit) < 0.09, to + 'the foot comes down at ' + (q.land || 0).toFixed(2) + ' s, the blade lands at ' + hit.toFixed(2)); ok(q.shield > 0, to + 'arm and blade pass the shield by ' + cm(q.shield)); ok(q.head > 0.03, to + 'and his head by ' + cm(q.head)); ok(q.grip < 0.004, to + 'hands ' + cm(q.grip) + ' off their grips'); ok(q.went < 0.01, to + 'he is back where he was');
  const w = blow(so, kind, { speed: 1.4 }, DT); ok(w.edge < 0.09 && w.shield > -0.005 && w.grip < 0.004, to + 'on the move, too: ' + deg(w.edge) + ', ' + cm(w.shield)); const a = blow(so, kind, { aim: [6, 1.4, 5] }, DT); ok(Math.abs(Math.atan2(a.strike.e.point[2] - a.x0[1], a.strike.e.point[0] - a.x0[0]) - Math.atan2(5, 6)) < 0.25, to + 'it goes where he aims');
  const c = blow(so, kind, {}, 1 / 30); ok(len(sub(c.strike.e.point, q.strike.e.point)) < 0.45, to + 'the same at 30 steps a second'); const f = blow(so, kind, { how: { pace: 2 } }, DT); ok(Math.abs(f.strike.t - hit / 2) < 0.02, to + 'twice as fast when asked');
  const g = blow(so, kind, { how: { go: true } }, DT); ok(Math.abs(g.went - (K.foot + (K.leg ? -FE.front : FE.back))) < 0.02, to + 'he goes on by ' + g.went.toFixed(2) + ' m'); ok(g.p.legs.every((l) => l.planted), to + 'and stands');
}
// a sword that is harder to turn is slower; a small body has a small one's time
{ const big = Object.assign({}, so, { things: { sword: { len: 1.2, mass: 2.4, com: [0.5, 0] } } }), a = blow(so, 'slash', {}, DT), b = blow(big, 'slash', {}, DT); ok(b.strike.t > 1.25 * a.strike.t, 'a big sword lands after ' + b.strike.t.toFixed(2) + ' s, ours after ' + a.strike.t.toFixed(2)); }
// one after another, as soon as it may be and somewhere on the way back: nothing jumps
for (const at of [0, 0.10, 0.25]) {
  const L = ['slash', 'backhand', 'chop', 'slash', 'thrust', 'backhand'], S = start(so, {}, 1 / 120), P = {}; let i = 0, worst = ['', 0], hits = 0;
  for (let t = 0; t < 8; t += 1 / 120) {
    const K = S.act && M.SWINGS[S.act.kind], go = i < L.length && (!K || S.act.T > K.wind + 0.98 * K.cut + at), p = M.step(S, so, { kit: 'sword', armed: true, swing: go ? { kind: L[i] } : null }, ST, env, 1 / 120); if (go) i++;
    S.events.forEach((e) => { if (e.type === 'strike') hits++; }); S.events.length = 0;
    const Q = { hand: p.arms[0].hand, elbow: p.arms[0].elbow, shield: p.props[1].o, 'left elbow': p.arms[1].elbow, chest: p.chest, head: p.head, hip: p.legs[0].hip };
    for (const k in Q) { const h = P[k] || (P[k] = []); h.push(Q[k].slice()); if (h.length > 3) h.shift(); if (h.length === 3) { const a = len(h[0].map((x, j) => x - 2 * h[1][j] + h[2][j])) * 120 * 120; if (a > worst[1]) worst = [k, a]; } }
  } ok(hits === L.length, 'six blows, ' + hits + ' land'); ok(worst[1] < 260, 'the next blow ' + at + ' s later: ' + worst[0] + ' at ' + worst[1].toFixed(0) + ' m/s2');
}
// punches begin at the hips
for (const [kind, side] of [['jab', -1], ['cross', 1], ['hook', -1]]) {
  const S = M.createState(so, env); let p; for (let i = 0; i < 240; i++) p = M.step(S, so, { guard: true }, ST, env, 1 / 120); const h0 = angle(sub(p.legs[0].hip, p.legs[1].hip)); let most = 0, at = 0, fist = 0, hit = 0, was = null, heel = 0, h1 = p.legs[side > 0 || kind === 'jab' ? 0 : 1].heel[1];
  for (let i = 0; i < 90; i++) { p = M.step(S, so, { guard: true, punch: i ? null : { kind } }, ST, env, 1 / 120); const y = side * (angle(sub(p.legs[0].hip, p.legs[1].hip)) - h0), f = p.arms[kind === 'cross' ? 0 : 1].hand; if (y > most) { most = y; at = i; } if (was) { const v = len(sub(f, was)); if (v > fist && i < 40) { fist = v; hit = i; } } was = f.slice(); heel = Math.max(heel, p.legs[side > 0 || kind === 'jab' ? 0 : 1].heel[1] - h1); }
  ok(most > (kind === 'cross' ? 0.35 : 0.12), kind + ': the hips turn by ' + deg(most)); ok(heel > (kind === 'jab' ? 0.02 : 0.06), kind + ': and the heel comes up by ' + cm(heel)); ok(kind !== 'cross' || at < hit + 12, kind + ': before the fist is there');
}
// the sword held high or beside the head: neither forearm goes through the chest (1: its surface, an ellipse of 20 by 12 cm about the line from the hips to the neck)
for (const stance of ['high', 'beside']) for (const speed of [0, 1.2]) {
  const S = M.createState(so, env); let near = 9; for (let i = 0; i < 260; i++) { const p = M.step(S, so, { kit: 'longsword', armed: true, stance, speed }, ST, env, 1 / 60); if (i < 130) continue; const lo = mul(add(p.legs[0].hip, p.legs[1].hip), 0.5), ax = sub(p.chest, lo), L = len(ax);
    for (const a of p.arms) for (let q = 0; q <= 10; q++) { const d = sub(add(a.elbow, mul(sub(a.hand, a.elbow), q / 10)), lo), t = Math.max(0, Math.min(L + 0.05, dot(d, ax) / L)), r = sub(d, mul(ax, t / L)), x = dot(r, p.side), z = Math.sqrt(Math.max(0, dot(r, r) - x * x)); near = Math.min(near, Math.hypot(x / 0.20, z / 0.12)); } }
  ok(near > 1.2, 'longsword ' + stance + (speed ? ', walking' : '') + ': a forearm at ' + near.toFixed(2) + ' of the chest'); }
console.log(bad ? 'blades: ' + bad + ' of ' + n + ' FAILED' : 'blades: all ' + n + ' passed'); process.exit(bad ? 1 : 0);
