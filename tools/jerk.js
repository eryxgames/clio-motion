// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Where a movement jerks: a figure is sent through everything it can do, and each moment at which a part of it changes its
   speed within one step, much more than just before and after, is listed: when, which part, by how much, and what went on.

   node tools/jerk.js [model.glb] [--only word] [--all] [--smooth]       the plain figure if no model is given

   A knee or a hand that is quick is not a jerk; one whose speed breaks is. For a place: metres a second gained within 1/120 s
   beyond three times what is usual around it; for the way a part lies: the same in radians a second. */
'use strict';
const fs = require('fs'), path = require('path'), M = require('../js/core.js'), R = require('../js/rig.js'), B = require('../js/bake.js')(M, R), Fall = require('../js/fall.js')(M), Rise = require('../js/rise.js')(M), Stumble = require('../js/stumble.js')(M), G = require('../js/glb.js'), Ease = require('../js/ease.js')(M), Tools = require('../js/tools.js')(M), Models = require('../js/model.js')(M, G);
const DT = 1 / 120, STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 };
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const LAND = { flat: () => 0, rough: (x, z = 0) => 0.10 * Math.sin(x / 1.7) + 0.07 * Math.sin(z / 1.3 + 1) + 0.05 * Math.sin(x / 0.67 + 1.3) * Math.sin(z / 0.9), hills: (x, z = 0) => 1.1 * Math.sin(x / 5.2) * Math.cos(z / 6.1), stairs: (x) => { const q = Math.abs(((x + 1000) % 12) - 6); return 0.17 * cl(Math.floor((6 - q - 1.6) / 0.29) + 1, 0, 10); } };
const at = (S, f, y, z) => [S.px + f * Math.cos(S.h) - z * Math.sin(S.h), y, S.pz + f * Math.sin(S.h) + z * Math.cos(S.h)];
const once = (t0, o) => (t, S) => Math.abs(t - t0) < DT / 2 ? (typeof o === 'function' ? o(S) : o) : {};
// name, seconds, what is asked of it at each moment, land
const PLAN = {
  'stands': [8, () => ({ speed: 0 })], 'strolls 0.7': [8, () => ({ speed: 0.7 })], 'walks 1.4': [10, () => ({ speed: 1.4 })], 'walks 1.4, rough': [10, () => ({ speed: 1.4 }), 'rough'], 'walks fast 2.0': [8, () => ({ speed: 2.0 })], 'runs 3.0': [8, () => ({ speed: 3 })], 'runs 5.0': [8, () => ({ speed: 5 })],
  'sets off and stops': [12, (t) => ({ speed: t % 4 < 2.2 ? 1.4 : 0 })], 'runs and stops': [12, (t) => ({ speed: t % 4 < 2.4 ? 3.5 : 0 })], 'from walk to run and back': [14, (t) => ({ speed: t % 7 < 3.5 ? 1.4 : 3.0 })], 'the pace is changed slowly': [16, (t) => ({ speed: 0.2 + 0.25 * t })],
  'turns as he walks': [10, (t) => ({ speed: 1.4, steer: Math.sin(t * 0.9) })], 'turns on the spot': [8, (t) => ({ speed: 0, steer: t % 4 < 2 ? 0.8 : -0.8 })], 'other way': [10, (t) => ({ speed: 1.4, heading: t % 5 < 2.5 ? 0 : 2.4 })], 'sideways and back': [10, (t) => ({ speed: 1.2, dir: [0, 1.6, 3.1, -1.6][Math.floor(t / 2.5) % 4] })],
  'crouches': [8, (t) => ({ speed: 1, crouch: t % 4 < 2 ? 1 : 0 })], 'jumps': [8, (t, S) => ({ speed: 2, jump: Math.abs(t % 3 - 1.5) < DT / 2 })], 'stairs 1.2': [16, () => ({ speed: 1.2 }), 'stairs'], 'stairs, running': [12, () => ({ speed: 3 }), 'stairs'], 'hills': [10, () => ({ speed: 1.6 }), 'hills'],
  'looks about': [8, (t, S) => ({ speed: 1.2, look: t % 3 < 1.5 ? at(S, 2, 1.8, 2) : null })], 'is hit': [8, (t, S) => ({ speed: 1.4, hit: Math.abs(t % 3 - 1.5) < DT / 2 ? { impulse: [-1.2, 0, 0.6] } : null })],
  'takes and puts back': [12, (t, S) => ({ speed: 0, take: Math.abs(t - 2) < DT / 2 ? { at: at(S, 0.55, 0.95, 0.18), kind: 'apple' } : null, place: Math.abs(t - 7) < DT / 2 ? { at: at(S, 0.5, 0.92, 0.12) } : null })],
  'picks up a crate': [14, (t, S) => ({ speed: t > 5 && t < 9 ? 1 : 0, pickup: Math.abs(t - 2) < DT / 2 ? { at: at(S, 0.6, 0, 0), size: { w: 0.44, h: 0.36, d: 0.5 } } : null, putdown: Math.abs(t - 10) < DT / 2 })],
  'guard and punches': [8, (t) => ({ speed: 0, guard: t > 1 && t < 6, punch: Math.abs(t - 2.5) < DT / 2 ? 'jab' : Math.abs(t - 3.3) < DT / 2 ? 'cross' : Math.abs(t - 4.2) < DT / 2 ? 'hook' : null })],
};
['rifle', 'pistols', 'shotgun', 'rpg', 'chaingun', 'chainguns', 'flamer', 'sword', 'longsword', 'katana', 'pistol'].forEach((k) => { const arm = (o) => Object.assign({ kit: k, armed: true }, o); PLAN[k + ', walks'] = [8, () => arm({ speed: 1.4 }), 'flat', k]; PLAN[k + ', runs'] = [7, () => arm({ speed: 3 }), 'flat', k]; PLAN[k + ', aims, fires and loads'] = [12, (t, S) => arm({ speed: t > 6 ? 1.2 : 0, aim: t > 1 && t < 10 ? at(S, 8, 1.4, t % 4 < 2 ? 3 : -3) : null, fire: t % 2 > 1.4 && t < 9, reload: Math.abs(t - 9.5) < DT / 2, swing: M.KITS[k].blade && Math.abs(t % 1.5 - 0.7) < DT / 2 ? { kind: ['slash', 'backhand', 'chop', 'thrust', 'rise'][Math.floor(t / 1.5) % (k === 'sword' ? 4 : 5)] } : null }), 'flat', k]; PLAN[k + ', draws and puts away'] = [8, (t) => Object.assign(arm({ speed: 0.8 }), { armed: t % 4 > 1 && t % 4 < 3 }), 'flat', k]; });
['hammer', 'axe', 'pickaxe', 'shovel'].forEach((k) => { const arm = (o) => Object.assign({ kit: k, armed: true }, o); PLAN[k + ', walks'] = [8, () => arm({ speed: 1.4 }), 'flat', k]; PLAN[k + ', works, goes and works again'] = [16, (t) => arm({ speed: t > 7 && t < 9 ? 1.2 : 0, work: t > 1 && t < 6 || t > 10 && t < 15 ? true : null }), 'flat', k]; PLAN[k + ', on the shoulder and at work'] = [12, (t) => arm({ stance: t > 5 && t < 8 ? null : 'shoulder', work: t > 5 && t < 8 ? true : null, speed: t > 9 ? 1.3 : 0 }), 'flat', k]; });
['front', 'back', 'left', 'right'].forEach((w, i) => { PLAN['falls from ' + w + ' and gets up'] = [14, (t, S, ch, env) => { if (Math.abs(t - 1.5) < DT / 2) { const a = S.h + [0, Math.PI, Math.PI / 2, -Math.PI / 2][i]; Fall.knock(S, ch, env, { push: [-260 * Math.cos(a), 6, -260 * Math.sin(a)], at: 'chest', up: 1 }); } return { speed: 1.2 }; }]; });
PLAN['trips'] = [14, (t, S) => ({ speed: 1.8 }), 'flat', null, () => ({ things: [3, 7, 11, 16, 21].map((x) => ({ at: [x, 0], size: [0.3, 0.2, 1.2], yaw: 0.2 })) })];
PLAN['slips'] = [14, (t, S) => ({ speed: 1.3 }), 'flat', null, () => ({ friction: (x) => x % 5 > 3.2 ? 0.08 : 0.7 })];

const argv = process.argv.slice(2), opt = (n) => { const i = argv.indexOf('--' + n); return i < 0 ? null : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true; };
STYLE.ease = opt('smooth') ? +(opt('smooth') === true ? 1 : opt('smooth')) : 0;
const file = argv.find((a, i) => /\.glb$/.test(a)), only = opt('only'), SHOWN = +(opt('show') || 0);
function run(name, seed) {
  const [secs, ask, land, kit, more] = PLAN[name], env = Object.assign({ terrain: LAND[land || 'flat'] }, more ? more() : {}); let model = null, ch;
  if (file) { model = Models.open(fs.readFileSync(file), { base: 'soldier' }); ch = model.character; } else ch = M.CHARACTERS[kit ? 'soldier' : 'person'];
  if (kit === undefined && ch.mount.kit !== 'hands') ch = M.CHARACTERS.person === ch ? ch : Object.assign({}, ch, { mount: Object.assign({}, M.CHARACTERS.person.mount) }); if (model) model.character = ch;
  const S = M.createState(ch, env); M.setSeed(S, seed); if (more) Stumble.mind(S, { heed: 0, up: 0.7 });
  const T = {}, note = [], n = Math.round(secs / DT), look = opt('at') ? +opt('at') : null, part = opt('part'); let pv = null, lastP = null;
  for (let i = 0; i < n; i++) {
    const t = i * DT, inp = ask(t, S, ch, env) || {}; Object.keys(inp).forEach((k) => { if (inp[k] == null || inp[k] === false) delete inp[k]; }); if (env.things && !S.path) Stumble.mind(S, { heed: 0, up: 0.7 });
    M.step(S, ch, inp, STYLE, env, DT); S.lifeNow = 1; const p = S.pose; S.events.forEach((e) => { note.push([i, e.type]); }); S.events.length = 0; if (S.mode !== pv) { note.push([i, 'mode ' + S.mode]); pv = S.mode; }
    const put = (k, v) => { (T[k] || (T[k] = [])).push(v); };
    if (model) { const m = model.pose(p, S), b = model.bones; const two = (k, i2) => { if (i2 == null) return; put(k, m.t[i2]); put(k + '~', m.q[i2]); }; two('hips', b.hips); two('chest', b.spine[b.spine.length - 1]); two('head', b.head); [0, 1].forEach((k) => { const s = k ? 'L' : 'R', a = b.arm[k], l = b.leg[k]; two('elbow' + s, a.lower); two('upperarm' + s, a.upper); two('hand' + s, a.hand); if (a.fingers[0]) two('finger' + s, a.fingers[1 % a.fingers.length].bones[1]); two('knee' + s, l.lower); two('thigh' + s, l.upper); two('foot' + s, l.foot); if (l.toe != null) two('toe' + s, l.toe); }); }
    else { put('hips', p.root); put('chest', p.chest); put('head', p.head); p.arms.forEach((a, k) => { const s = k ? 'L' : 'R'; put('hand' + s, a.hand); put('elbow' + s, a.elbow); }); p.legs.forEach((a, k) => { const s = k ? 'L' : 'R'; put('knee' + s, a.knee); put('ankle' + s, a.ankle); }); }
    (p.props || []).forEach((w, k) => { put('muzzle' + k, w.muzzle); });
    if (look != null && Math.abs(t - look) < (+(opt('span') || 0.06)) && part) { const v = T[part][T[part].length - 1], w = lastP || v; console.log('  ' + t.toFixed(3), part, v.map((x) => x.toFixed(3).padStart(8)).join(''), ' speed', v.map((x, q) => ((x - w[q]) / DT).toFixed(2).padStart(7)).join(''), '| v', S.v.toFixed(2), 'ph', S.phase.toFixed(3), 'run', S.run.toFixed(2), 'drop', S.reachDrop.toFixed(3), S.standing ? 'standing' : '', S.legs.map((l) => (l.swing ? 'sw' + l.swing.s.toFixed(2) + (l.swing.manual ? 'm' : '') + (l.swing.air ? 'air' : '') + (l.swing.early ? 'e' : '') : 'st') + ' a' + l.alpha.toFixed(2) + ' ball ' + l.ball.map((x, q) => (q ? x : x - S.x).toFixed(3)).join(',') + (l.swing && l.swing.tx != null ? ' to ' + (l.swing.tx - S.x).toFixed(3) + ',' + (l.swing.tz || 0).toFixed(3) : '')).join(' / '), S.mode === 'ground' ? '' : S.mode, S.jump ? S.jump.stage : '', S.act ? S.act.name + S.act.t.toFixed(2) : ''); } lastP = part && T[part] ? T[part][T[part].length - 1] : null;
  }
  const out = [], mid = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1] || 0; };
  for (const k in T) {
    const x = T[k], turn = k.endsWith('~'), J = new Float64Array(x.length); if (x.length < n) continue;
    const vel = (i) => { if (!turn) return [0, 1, 2].map((q) => (x[i][q] - x[i - 1][q]) / DT); const a = x[i - 1], b = x[i], s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, B2 = b.map((v) => v * s), w = [B2[0] * a[3] - B2[3] * a[0] - B2[1] * a[2] + B2[2] * a[1], B2[1] * a[3] - B2[3] * a[1] - B2[2] * a[0] + B2[0] * a[2], B2[2] * a[3] - B2[3] * a[2] - B2[0] * a[1] + B2[1] * a[0]]; return w.map((v) => 2 * v / DT); };
    let v0 = vel(1); for (let i = 2; i < x.length; i++) { const v = vel(i); J[i] = Math.hypot(v[0] - v0[0], v[1] - v0[1], v[2] - v0[2]); v0 = v; }
    for (let i = 60; i < x.length - 1; i++) { if (J[i] < J[i - 1] || J[i] < J[i + 1]) continue; const near = []; for (let e = -18; e <= 18; e++) if (Math.abs(e) > 3 && J[i + e] != null) near.push(J[i + e]); const kink = J[i] - 3 * mid(near), lim = turn ? 0.9 : 0.09; if (kink > lim) out.push({ t: i * DT, k, by: kink, w: kink / lim, why: note.filter((q) => i - q[0] >= -1 && i - q[0] < 4).map((q) => q[1]).join('+') }); }
  }
  return out;
}
const names = Object.keys(PLAN).filter((k) => !only || k.includes(only)); let total = 0;
for (const name of names) {
  let o; try { o = run(name, 7); } catch (e) { console.log(name.padEnd(36) + ' ' + e.message); if (only) console.log(e.stack); continue; } const secs = PLAN[name][0]; total += o.length; o.sort((a, b) => b.w - a.w);
  const times = [...new Set(o.map((q) => Math.round(q.t * 20)))].length; console.log(name.padEnd(36) + String((times / secs).toFixed(1)).padStart(5) + ' a second' + (o.length ? ', worst: ' + o.filter((q, i) => o.findIndex((r) => r.k === q.k) === i).slice(0, 5).map((q) => q.k + ' ' + q.by.toFixed(2) + (q.k.endsWith('~') ? ' rad/s' : ' m/s') + ' @' + q.t.toFixed(2) + (q.why ? ' (' + q.why + ')' : '')).join('; ') : ''));
  for (const q of o.slice(0, SHOWN)) console.log('      ' + q.t.toFixed(3) + ' ' + q.k + ' ' + q.by.toFixed(2) + ' ' + q.why);
}
