// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
/* People move as people have been measured to (notes/life-and-models.md has the sources):
   running at 2.5, 3.5 and 4.5 m/s against the means of 28 runners, the turn of hips and shoulders, a head held steady;
   then what st.life adds (no two strides quite alike, looking about) and what a seed does (a person's own ways). */
const M = require('../core.js'), D = 180 / Math.PI;
let bad = 0; function ok(c, t) { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; }
const flat = { terrain: () => 0 }, STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(a[0], a[1], a[2]);
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * D;
function go(id, inp, o) {
  o = o || {}; const ch = M.CHARACTERS[id], st = Object.assign({}, STYLE, o.style), S = M.createState(ch, flat), hz = o.hz || 120; let p;
  if (o.seed) M.setSeed(S, o.seed);
  const R = { S, R: {}, lands: [], n: 0 }, put = (k, x) => { const r = R.R[k] || (R.R[k] = { lo: 1e9, hi: -1e9 }); r.lo = Math.min(r.lo, x); r.hi = Math.max(r.hi, x); };
  for (let i = 0; i < (o.t || 12) * hz; i++) {
    p = M.step(S, ch, typeof inp === 'function' ? inp(i / hz, S) : inp, st, flat, 1 / hz);
    S.events.forEach(e => { if (e.type === 'land' && i / hz > 4) R.lands.push([i / hz, e.leg, e.x, e.z]); }); S.events.length = 0;
    if (i / hz > (o.from || 6)) {
      const L = p.legs[0], th = sub(L.knee, L.hip), sh = sub(L.ankle, L.knee), hh = sub(p.legs[0].hip, p.legs[1].hip), ss = sub(p.arms[0].shoulder, p.arms[1].shoulder);
      put('thigh', Math.atan2(th[0], -th[1]) * D); put('knee', ang(th, sh)); put('hips', Math.atan2(hh[0], hh[2]) * D); put('shoulders', Math.atan2(ss[0], ss[2]) * D);
      put('head', Math.atan2(p.gaze[2], p.gaze[0]) * D); put('hand', p.arms[0].hand[2] - p.chest[2]); put('bob', p.root[1]);
      if (o.each) o.each(i / hz, S, p);
    }
  }
  R.p = p; return R;
}
// ---- against 28 runners (Fukuchi and others 2017): stride, strides a minute, the most the knee bends; two standard deviations either way
for (const [v, str, sS, cad, sC, knee, sK] of [[2.5, 1.86, .11, 80.8, 4.6, 93.5, 10.4], [3.5, 2.46, .15, 85.7, 5.3, 108.7, 10.7], [4.5, 2.96, .20, 91.7, 6.7, 119.1, 10.4]]) {
  const r = go('person', { speed: v }), q = r.S.stats, x = r.R;
  ok(Math.abs(q.stride - str) < 2 * sS && Math.abs(60 / q.period - cad) < 2 * sC, `running at ${v} m/s: a stride of ${q.stride.toFixed(2)} m (people ${str}), ${(60 / q.period).toFixed(0)} a minute (people ${cad.toFixed(0)})`);
  ok(Math.abs(x.knee.hi - knee) < 2 * sK, `  the knee bends to ${x.knee.hi.toFixed(0)} degrees (people ${knee.toFixed(0)})`);
  ok(x.thigh.hi > 30 && x.thigh.hi < 60 && x.thigh.lo > -45, `  the thigh goes from ${x.thigh.lo.toFixed(0)} to ${x.thigh.hi.toFixed(0)} degrees`);
  ok(x.shoulders.hi - x.shoulders.lo > 20 && x.shoulders.hi - x.shoulders.lo < 45 && x.hips.hi - x.hips.lo > 10 && x.hips.hi - x.hips.lo < 21, `  shoulders turn ${(x.shoulders.hi - x.shoulders.lo).toFixed(0)} degrees, hips ${(x.hips.hi - x.hips.lo).toFixed(0)} (people 24 to 45, and 16 to 21)`);
  ok(x.head.hi - x.head.lo < 8, `  the head ${(x.head.hi - x.head.lo).toFixed(1)}`);
  ok(x.hand.lo < 0.10 && x.hand.hi > 0.18, `  the hand comes in to ${(100 * x.hand.lo).toFixed(0)} cm from the middle in front, and is ${(100 * x.hand.hi).toFixed(0)} cm out behind`);
}
{ const r = go('person', { speed: 1.4 }), x = r.R; ok(x.shoulders.hi - x.shoulders.lo > 6 && x.shoulders.hi - x.shoulders.lo < 14 && x.hips.hi - x.hips.lo > 6 && x.knee.hi > 50 && x.knee.hi < 80, `walking at 1.4 m/s: shoulders ${(x.shoulders.hi - x.shoulders.lo).toFixed(0)} degrees, hips ${(x.hips.hi - x.hips.lo).toFixed(0)}, knee to ${x.knee.hi.toFixed(0)}`); }
{ let opp = 0, n = 0; go('person', { speed: 3 }, { each: (t, S, p) => { const h = sub(p.legs[0].ball, p.root)[0], a = sub(p.arms[0].hand, p.chest)[0] - sub(p.arms[1].hand, p.chest)[0], g = h - sub(p.legs[1].ball, p.root)[0]; n++; if (a * g < 0) opp++; } }); ok(opp / n > 0.75, `each arm goes with the leg of the other side (${(100 * opp / n).toFixed(0)} % of the time)`); }
{ const a = go('soldier', { speed: 1.4, armed: true, aim: [100, 1.4, 0] }).R; ok(a.shoulders.hi - a.shoulders.lo < 1.5, `a soldier taking aim keeps his shoulders still (${(a.shoulders.hi - a.shoulders.lo).toFixed(1)} degrees)`); }

// ---- life: nothing changes without it; with it no two strides are alike, by about as much as people's
const cv = (r) => { const t = r.lands.filter(l => l[1] === 0), d = t.slice(1).map((l, i) => l[2] - t[i][2]), m = d.reduce((a, b) => a + b, 0) / d.length; return [Math.sqrt(d.reduce((a, b) => a + (b - m) * (b - m), 0) / d.length) / m, d.length]; };
{ const a = cv(go('person', { speed: 1.4 }, { t: 60, hz: 240 })), b = cv(go('person', { speed: 1.4 }, { t: 60, hz: 240, style: { life: 1 } })), c = cv(go('person', { speed: 3.5 }, { t: 60, hz: 240, style: { life: 1 } }));
  ok(a[0] < 0.004, `no life: every stride the same (${(100 * a[0]).toFixed(2)} % over ${a[1]} strides)`);
  ok(b[0] > 0.01 && b[0] < 0.04 && c[0] > 0.01 && c[0] < 0.04, `life: strides differ by ${(100 * b[0]).toFixed(1)} % walking, ${(100 * c[0]).toFixed(1)} % running (people: about 2 to 3)`); }
{ const f = s => { const r = go('person', { speed: 1.6 }, { t: 8, seed: s, style: { life: 1 } }); return JSON.stringify(r.p); };
  ok(f(5) === f(5) && f(5) !== f(6) && f(5) !== f(0), 'the same seed gives the same walk, another seed another person');
  const w = [3, 4, 5, 6, 7, 8].map(s => { const r = go('person', { speed: 1.4 }, { seed: s }); return r.S.stats.period; }); ok(Math.max(...w) - Math.min(...w) > 0.02, `their steps differ even with no life: a stride of ${w.map(x => x.toFixed(2)).join(' ')} s`); }

// ---- the leg through a walking stride, against the averages of two gait laboratories (Pinzone and others 2014), every 4 % of
// the stride from the foot's landing: how far the knee bends, and the thigh from upright (their hip less their pelvis' tilt)
{ const KNEE = [6.1, 12.2, 17.9, 19.9, 18.6, 16, 13.2, 10.6, 8.4, 6.8, 6, 6.8, 9.9, 15.7, 25, 37.3, 50.1, 59, 61.4, 57.6, 48.9, 36.6, 22.8, 10.3, 3.9], THIGH = [24, 24.1, 23.1, 20, 15.5, 10.4, 5.4, 0.5, -4, -8.3, -12.3, -15.7, -18, -18.5, -16.2, -10.7, -2.9, 5.3, 12.3, 17.8, 21.7, 24, 24.7, 24.2, 23.5];
  for (const v of [1.1, 1.3, 1.5]) {
    const sum = KNEE.map(() => [0, 0, 0]); let last = [], jolt = 0;
    go('person', { speed: v }, { t: 24, each: (t, S, p) => { const L = p.legs[0], th = sub(L.knee, L.hip), i = Math.round(S.legs[0].psi * 25) % 25, q = sum[i]; q[0] += ang(th, sub(L.ankle, L.knee)); q[1] += Math.atan2(th[0], -th[1]) * D; q[2]++; last.push(L.knee.slice()); if (last.length > 2) { const [a, b, c] = last.slice(-3); jolt = Math.max(jolt, Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1], a[2] - 2 * b[2] + c[2]) * 14400); } } });
    const rms = (T, e) => Math.sqrt(T.reduce((s, x, i) => s + (sum[i][e] / sum[i][2] - x) ** 2, 0) / 25), k = rms(KNEE, 0), h = rms(THIGH, 1);
    ok(k < 9 && h < 6 && jolt < 500, `walking at ${v} m/s: the knee is ${k.toFixed(1)} degrees from people's through the stride, the thigh ${h.toFixed(1)} (people differ from one another by about 6 to 7); the knee's sharpest change ${(jolt / 9.81).toFixed(0)} g`); } }
{ let lo = 1e9, hi = 0; go('person', { speed: 0 }, { t: 60, each: (t, S, p) => { const L = p.legs[0], k = ang(sub(L.knee, L.hip), sub(L.ankle, L.knee)); lo = Math.min(lo, k); hi = Math.max(hi, k); } }); ok(hi < 30, `standing at ease, the knees bend by ${lo.toFixed(0)} to ${hi.toFixed(0)} degrees`); }

// ---- looking about
for (const [name, v] of [['standing', 0], ['walking', 1.4], ['running', 3.5]]) {
  let n = 0, side = 0, down = 0, fast = 0, last = null, most = 0, led = 0, shifts = 0, prevEye = 0;
  go('person', { speed: v }, { t: 240, hz: 60, style: { life: 1 }, seed: 3, each: (t, S, p) => { const y = Math.atan2(p.gaze[2], p.gaze[0]) * D, e = Math.atan2(p.look[2], p.look[0]) * D; n++; if (Math.abs(e) > 14) side++; if (Math.asin(p.look[1]) * D < -20) down++; if (last != null) fast = Math.max(fast, Math.abs(y - last) * 60); last = y; most = Math.max(most, Math.abs(y));
    if (Math.abs(S.look.yaw * D - prevEye) > 20) { shifts++; } prevEye = S.look.yaw * D; if (Math.abs(e) > 20 && Math.abs(e) >= Math.abs(y)) led++; } });
  ok(side / n > 0.10 && side / n < 0.65 && down > 0 && shifts > 20, `${name}: looks to a side ${(100 * side / n).toFixed(0)} % of the time and down ${(100 * down / n).toFixed(0)} %, ${shifts} large glances in 4 minutes, the head ${most.toFixed(0)} degrees at most and ${fast.toFixed(0)} a second at the fastest`);
  ok(most < 65 && fast < 320, `  as a neck can`);
}
{ const T = [6, 2.2, 6], r = go('person', (t, S) => ({ speed: 0, look: T }), { t: 8 }), y = Math.atan2(r.p.gaze[2], r.p.gaze[0]) * D, e = Math.atan2(r.p.look[2], r.p.look[0]) * D; ok(Math.abs(e - 45) < 1 && y > 30 && y < 45, `asked to look at a point 45 degrees to the right: the eyes ${e.toFixed(0)}, the head ${y.toFixed(0)}`); }
{ let lead = 0, n = 0; for (const seed of [9, 10, 11, 12]) go('person', (t) => ({ speed: 1.4, steer: 1 }), { t: 40, hz: 60, style: { life: 1 }, seed, each: (t, S, p) => { const g = Math.atan2(p.look[2], p.look[0]) - S.h; lead += Math.atan2(Math.sin(g), Math.cos(g)) * D; n++; } }); ok(lead / n > 8, `a turn is looked into (${(lead / n).toFixed(0)} degrees on average)`); }
{ let worst = 0, last = [null, null], turned = 0; go('person', () => ({ speed: 1.4, steer: 0.8 }), { t: 12, each: (t, S, p) => { turned = S.h; p.legs.forEach((l, i) => { const y = Math.atan2(l.toe[2] - l.heel[2], l.toe[0] - l.heel[0]); if (l.planted && last[i] !== null) { const d = y - last[i]; worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * D); } if (!l.planted) last[i] = null; else if (last[i] === null) last[i] = y; }); } }); ok(worst < 4, `walking round in circles, a foot on the ground turns by at most ${worst.toFixed(1)} degrees before it is lifted`); }
{ let l = 0, r = 0, n = 0; go('person', { speed: 0 }, { t: 120, hz: 60, style: { life: 1 }, seed: 4, each: (t, S, p) => { const z = p.root[2]; n++; if (z > 0.025) r++; if (z < -0.025) l++; } }); ok(l / n > 0.15 && r / n > 0.15, `standing about, the weight is on the left leg ${(100 * l / n).toFixed(0)} % of the time and on the right ${(100 * r / n).toFixed(0)} %`); }
console.log(bad ? bad + ' FAILED' : 'people: all passed'); process.exit(bad ? 1 : 0);
