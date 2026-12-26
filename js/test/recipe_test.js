// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Characters from recipes (js/recipe.js, js/form.js), what looks clips over (js/clipcheck.js), and what hangs (js/trail.js).
     node js/test/recipe_test.js */
'use strict';
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', '..'), G = require('../glb.js'), Form = require('../form.js'), R = require('../recipe.js')(G, Form), Check = require('../clipcheck.js')(G), Look = require('../../tools/look.js');
let bad = 0; function ok(name, yes, say) { if (!yes) bad++; console.log((yes ? 'ok    ' : 'FAIL  ') + name + (say === undefined ? '' : '  ' + say)); }
const len = (a) => Math.hypot(a[0], a[1], a[2]), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function skinOf(bytes) { const g = G.read(bytes), j = g.json, s = j.skins[0], out = []; j.meshes[0].primitives.forEach((p) => { const a = p.attributes, P = g.array(a.POSITION), J = g.array(a.JOINTS_0), W = g.array(a.WEIGHTS_0), N = g.array(a.NORMAL), I = g.array(p.indices); out.push({ P, J, W, N, I }); }); return { g, prims: out, names: s.joints.map((q) => j.nodes[q].name) }; }
function clipFrames(g, name) { const c = g.json.animations.findIndex((a) => a.name === name), T = G.clipLength(g, c), at = {}; g.nodes.forEach((n, i) => { at[n.name] = i; }); return { T, at: (t, n) => { const m = G.worldOf(g, G.sample(g, c, t * T))[at[n]]; return [m[12], m[13], m[14]]; } }; }

// ---- the examples and the guide's own text: made without a word against them
const guide = fs.readFileSync(path.join(root, 'docs', 'recipes.md'), 'utf8'), texts = { 'the guide\'s first': /```json\n([\s\S]*?)```/.exec(guide)[1] }, dir = path.join(root, 'examples', 'recipes');
fs.readdirSync(dir).filter((f) => /\.json$/.test(f)).forEach((f) => { texts[f] = fs.readFileSync(path.join(dir, f), 'utf8'); }); const made = {};
Object.keys(texts).forEach((k) => {
  const r = made[k] = R.make(texts[k]), said = r.problems.filter((p) => p.level !== 'note'); ok(k + ' is made', !!r.bytes && !said.length, said.map((p) => p.where + ': ' + p.say).join(' | ') || r.facts.faces + ' faces'); if (!r.bytes) return;
  const q = Check(r.bytes), w = q.problems.filter((p) => p.level === 'warning'); ok(k + ': nothing wrong with its clips', !w.length, w.map((p) => p.where + ': ' + p.say).join(' | ') || q.clips.length + ' clips');
  const s = skinOf(r.bytes); let sum = 0, odd = 0, far = 0, faces = 0; s.prims.forEach((p) => { faces += p.I.length / 3; for (let i = 0; i < p.W.length; i += 4) { const t = p.W[i] + p.W[i + 1] + p.W[i + 2] + p.W[i + 3]; sum = Math.max(sum, Math.abs(t - 1)); for (let c = 0; c < 4; c++) if (p.J[i + c] >= s.names.length) odd++; } for (let i = 0; i < p.N.length; i += 3) far = Math.max(far, Math.abs(Math.hypot(p.N[i], p.N[i + 1], p.N[i + 2]) - 1)); });
  const want = R.read(texts[k]).recipe.faces || 8000; ok(k + ': weights and faces', sum < 1e-3 && !odd && far < 1e-3 && faces <= want + 2, faces + ' of ' + want);
  // a corner is never carried by both sides' legs, nor by an arm and a leg
  let both = 0; s.prims.forEach((p) => { for (let i = 0; i < p.W.length; i += 4) { const g = {}; for (let c = 0; c < 4; c++) if (p.W[i + c] > 0.12) { const n = s.names[p.J[i + c]]; const m = /^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/.exec(n) || /^(Leg[LRC]\d)/.exec(n); if (m) g[m[2] ? m[1] : m[1]] = 1; if (/^(Left|Right)(ForeArm|Hand)$/.test(n)) g.arm = 1; } if (Object.keys(g).length > 1) both++; } });
  ok(k + ': no limb holds on to another', both <= (k === 'lamplighter.json' ? 250 : 40), both + ' corners');      // (but where the legs meet; and his coat is one skirt round both, and says so)
  r.clips.filter((c) => c.loop).forEach((c) => { const a = c.frames[0]; let m = 0; q.clips.filter((x) => x.name === c.name).forEach((x) => { m = x.seam.gap; }); if (m > 1e-5) ok(k + ': ' + c.name + ' closes', false, m); });
});

// ---- the surface is closed and looks outwards
{
  const r = R.make({ skeleton: 'person', faces: 3000, parts: [{ name: 'body', like: 'skeleton' }] }), s = skinOf(r.bytes), p = s.prims[0], key = (i) => p.P.slice(3 * i, 3 * i + 3).join(), at = {}, id = []; for (let i = 0; i < p.P.length / 3; i++) { const k = key(i); id.push(at[k] == null ? at[k] = i : at[k]); }
  const e = {}; let vol = 0; for (let t = 0; t < p.I.length; t += 3) { const v = [id[p.I[t]], id[p.I[t + 1]], id[p.I[t + 2]]]; for (let c = 0; c < 3; c++) { const a = v[c], b = v[(c + 1) % 3]; e[a + '_' + b] = (e[a + '_' + b] || 0) + 1; } const A = p.P.slice(3 * v[0], 3 * v[0] + 3), B = p.P.slice(3 * v[1], 3 * v[1] + 3), C = p.P.slice(3 * v[2], 3 * v[2] + 3); vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6; }
  const open = Object.keys(e).filter((k) => { const q = k.split('_'); return e[k] !== e[q[1] + '_' + q[0]]; }).length; ok('one closed skin', open === 0, open + ' open edges'); ok('of a person\'s volume', vol > 0.045 && vol < 0.085, (1000 * vol).toFixed(0) + ' litres');
}

// ---- feet stay while the hips go about; joints close the right way; hands get to where they are to be
{
  const r = R.make({ skeleton: { like: 'person', height: 1.8 }, faces: 2000, parts: [{ name: 'b', like: 'skeleton' }], clips: {
    Sway: { seconds: 1, moves: { Hips: { move: { wave: [0.10, -0.12, 0.08], mid: [0, -0.16, 0] }, turn: { wave: 25 } } } },
    Bend: { seconds: 1, feet: 'free', moves: { LeftLeg: { bend: [[0, 0], [0.5, 90]] }, LeftForeArm: { bend: [[0, 0], [0.5, 90]] } } },
    Ways: { seconds: 1, moves: { LeftArm: { swing: 90 }, RightArm: { side: 90 }, Head: { nod: 40 } } },
    Touch: { seconds: 1, moves: { LeftHand: { reach: [0.25, 1.3, 0.35] }, RightHand: { reach: ['Head', -0.02, 0.05, 0.16] }, Spine1: { turn: { wave: 15 } } } },
    Leap: { seconds: 1, loop: false, poses: [{ at: 0.2, Hips: { move: [0, -0.2, 0] } }, { at: 0.5, Hips: { move: [0, 0.5, 0] } }, { at: 0.8, Hips: { move: [0, -0.15, 0] } }, { at: 1, Hips: { move: [0, 0, 0] } }] },
    March: { seconds: 0.9, steps: { stride: 1.1, down: 0.6, lift: 0.1 } } } });
  ok('test clips are made', !!r.bytes && !r.problems.filter((p) => p.level !== 'note').length, r.problems.map((p) => p.say).join(' | ')); const g = G.read(r.bytes); let c = clipFrames(g, 'Sway'), m = 0; const f0 = c.at(0, 'LeftToeBase'), h0 = c.at(0, 'RightFoot'); for (let i = 0; i <= 20; i++) m = Math.max(m, len(sub(c.at(i / 20, 'LeftToeBase'), f0)), len(sub(c.at(i / 20, 'RightFoot'), h0))); ok('feet stay', m < 0.002, (1000 * m).toFixed(2) + ' mm');
  c = clipFrames(g, 'Bend'); const kn = c.at(0.5, 'LeftLeg'), an = c.at(0.5, 'LeftFoot'), el = c.at(0.5, 'LeftForeArm'), ha = c.at(0.5, 'LeftHand'); ok('a knee closes backwards', an[2] < kn[2] - 0.35, (an[2] - kn[2]).toFixed(2)); ok('an elbow closes forwards', ha[2] > el[2] + 0.18, (ha[2] - el[2]).toFixed(2));
  c = clipFrames(g, 'Ways'); const s1 = c.at(0, 'LeftArm'), e1 = c.at(0, 'LeftForeArm'), s2 = c.at(0, 'RightArm'), e2 = c.at(0, 'RightForeArm'); ok('swing 90: straight ahead', e1[2] - s1[2] > 0.26 && Math.abs(e1[1] - s1[1]) < 0.03, sub(e1, s1).map((x) => x.toFixed(2)).join(' ')); ok('side 90: level, outwards', s2[0] - e2[0] > 0.26 && Math.abs(e2[1] - s2[1]) < 0.03, sub(e2, s2).map((x) => x.toFixed(2)).join(' '));
  c = clipFrames(g, 'Touch'); m = 0; for (let i = 0; i < 20; i++) m = Math.max(m, len(sub(c.at(i / 20, 'LeftHand'), [0.25, 1.3, 0.35]))); ok('a hand stays where it reaches', m < 0.012, (1000 * m).toFixed(1) + ' mm');
  c = clipFrames(g, 'Leap'); ok('jumped', c.at(0.5, 'LeftToeBase')[1] > 0.3 && c.at(0.2, 'LeftToeBase')[1] < 0.03, c.at(0.5, 'LeftToeBase')[1].toFixed(2) + ' m'); const q = Check(r.bytes, { clips: ['March', 'Leap', 'Sway'] }); ok('a march that does not slide', q.clips.find((x) => x.name === 'March').feet.every((f) => f.slide < 0.03), q.clips.find((x) => x.name === 'March').feet.map((f) => (100 * f.slide).toFixed(1) + ' cm').join(', ')); ok('none of these sinks', !q.problems.some((p) => /into the ground/.test(p.say)));
}

// ---- mistakes are named, with what to do about them
{
  const why = (t) => R.make(t).problems, has = (l, level, re) => l.some((p) => p.level === level && re.test(p.where + ' ' + p.say + ' ' + p.hint)), P = [{ name: 'b', like: 'skeleton' }];
  ok('text round the JSON, comments, commas', !!R.make('Here you are:\n```json\n{ "skeleton": "person", // yes\n "faces": 1000, "parts": [{ "name": "b", "like": "skeleton" },], }\n```').bytes); ok('no JSON', has(why('{ "a": 0.7/2 }'), 'error', /not JSON/));
  ok('a wrong bone, and the right one', has(why({ skeleton: 'person', parts: [{ name: 'b', shapes: [{ limb: 'LeftForearms', r: 0.1 }] }] }), 'error', /Did you mean LeftForeArm/)); ok('no thickness', has(why({ skeleton: 'person', parts: [{ name: 'b', shapes: [{ limb: 'Spine' }] }] }), 'error', /thickness/));
  ok('left on the right', has(why({ bones: { Hips: [null, [0, 1, 0]], LeftUpLeg: ['Hips', [-0.1, 0.9, 0]] }, mirror: false, parts: [{ name: 'b', shapes: [{ ball: 'Hips', r: 0.1 }] }] }), 'error', /left bone lies on the right/)); ok('a ring of parents', has(why({ bones: { A: ['B', [0, 1, 0]], B: ['A', [0, 2, 0]] }, parts: P }), 'error', /after it|ring/));
  ok('too far for a hand', has(why({ skeleton: 'person', faces: 1000, parts: P, clips: { X: { seconds: 1, moves: { LeftHand: { reach: [1.5, 1.5, 0] } } } } }), 'warning', /does not get there/)); ok('something that floats', has(why({ skeleton: 'person', faces: 1000, parts: P.concat({ name: 'hat', shapes: [{ ball: 'Head', at: [0, 0.6, 0], r: 0.1 }] }) }), 'warning', /floats/));
  ok('a loop that does not close', has(why({ skeleton: 'person', faces: 1000, parts: P, clips: { X: { seconds: 1, moves: { Head: { nod: [[0, 0], [1, 30]] } } } } }), 'warning', /does not close/));
  const r = R.make({ skeleton: 'person', faces: 2000, parts: P, clips: { Kick: { seconds: 1, moves: { RightLeg: { swing: [[0, 0], [0.5, 80]] } } }, Skate: { seconds: 1, feet: 'free', moves: { LeftUpLeg: { swing: { wave: 25 } }, RightUpLeg: { swing: { wave: 25, at: 0.5 } } } }, Sink: { seconds: 1, feet: 'free', moves: { Hips: { move: { wave: [0, 0.2, 0] } } } }, Wring: { seconds: 1, moves: { LeftForeArm: { twist: [[0, 0], [0.5, 175]] } } } } }), q = Check(r.bytes).problems;
  ok('a knee the wrong way', q.some((p) => p.where === 'Kick' && /wrong way/.test(p.say))); ok('feet that slide', q.some((p) => p.where === 'Skate' && /slide/.test(p.say))); ok('into the ground', q.some((p) => p.where === 'Sink' && /into the ground/.test(p.say))); ok('wrung skin', q.some((p) => p.where === 'Wring' && /wrung/.test(p.say)));
  // clips that others have written: a jolt at the seam, and an end that is not the beginning
  const g = G.read(made['pot-cactus.json'].bytes), an = g.json.animations.find((a) => a.name === 'Sway'), ch = an.channels.find((x) => x.target.path === 'rotation' && g.json.nodes[x.target.node].name === 'Stem_1'), acc = g.json.accessors[an.samplers[ch.sampler].output], v = g.json.bufferViews[acc.bufferView], bin = g.bin.slice(), F = new Float32Array(bin.buffer, bin.byteOffset + v.byteOffset, 4 * acc.count); for (let i = 0; i < acc.count; i++) { const a = 0.5 * i / (acc.count - 1); F.set([0, 0, Math.sin(a / 2), Math.cos(a / 2)], 4 * i); }
  const o = Check(G.write(JSON.parse(JSON.stringify(g.json, (k, x) => k === 'cache' ? undefined : x)), bin), { clips: ['Sway'] }); ok('an end that is not the beginning', o.problems.some((p) => /does not close/.test(p.say)), o.problems.map((p) => p.say).join(' | '));
}

// ---- they walk by themselves, and what hangs goes along
{
  const M = require('../core.js'), B = require('../bake.js')(M, require('../rig.js')), Models = require('../model.js')(M, G), STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 };
  ['lamplighter.json', 'moss-hound.json', 'kettle-crab.json'].forEach((k) => {
    const m = Models.open(made[k].bytes), clips = m.record(B, { frames: 24, fps: 24, clips: ['idle', 'walk', 'run'], kit: 'hands', style: STYLE }), out = m.bake(clips, { keep: true }), g = G.read(out), names = g.json.animations.map((a) => a.name), q = Check(out, { clips: ['idle', 'walk', 'run'] }), w = q.problems.filter((p) => p.level === 'warning');
    ok(k + ' stands, walks and runs, its own clips kept', names.length === made[k].clips.length + 3 && !w.length, w.map((p) => p.where + ': ' + p.say).join(' | ') || names.join(', '));
  });
  const m = Models.open(made['lamplighter.json'].bytes), env = { terrain: () => 0 }, S = m.state(env), T = m.trails; ok('his scarf is found', !!T && T.chains.length === 1 && T.chains[0].bones.length === 4); let worst = 0, nan = false, near = 1e9, back = 0, n = 0, prev = null, jump = 0;
  for (let i = 0; i < 480; i++) { const v = i < 120 ? 0 : i < 300 ? 3.6 : 0, p = M.step(S, m.character, { speed: v, steer: i > 200 && i < 260 ? 1 : 0 }, STYLE, env, 1 / 60), mv = m.pose(p, S), c = T.chains[0], w = m.matrices(mv, 'world'), P = c.bones.map((b) => mv.t[b]); P.push([0, 1, 2].map((e) => S.trailing.c[0].p[3][e])); c.l.forEach((l, k) => { worst = Math.max(worst, Math.abs(len(sub(P[k + 1], P[k])) - l)); }); P.forEach((x) => x.forEach((y) => { if (!(Math.abs(y) < 1e4)) nan = true; })); const sp = m.bones.spine[1], d = len(sub(P[4], mv.t[sp])); near = Math.min(near, d); if (prev) jump = Math.max(jump, len(sub(P[4], prev))); prev = P[4]; if (i > 240 && i < 300) { const f = [Math.cos(S.h), 0, Math.sin(S.h)], o = sub(P[4], P[0]); back += -(o[0] * f[0] + o[2] * f[2]); n++; } if (!w[c.bones[0]]) nan = true; }
  ok('its links keep their length', worst < 1e-6 && !nan, worst.toExponential(1)); ok('it stays out of his back', near > 0.08, near.toFixed(3) + ' m'); ok('it streams behind him as he runs', back / n > 0.12, (back / n).toFixed(2) + ' m'); ok('and never jumps', jump < 0.15, jump.toFixed(3) + ' m a picture');
}

// ---- "rest" by itself, for whatever the hand or the bone does in the clip
{ const t = (last) => R.make({ skeleton: 'person', faces: 2000, parts: [{ name: 'body', like: 'skeleton' }], clips: { Nod: { seconds: 2, loop: false, poses: [{ at: 0.4, Head: { lean: 20, turn: 30 }, RightHand: { reach: [-0.1, 1.5, 0.3] } }, Object.assign({ at: 1 }, last)] } } }), a = t({ Head: 'rest', RightHand: 'rest' }), b = t({ Head: { lean: 0, turn: 0 }, RightHand: { reach: 'rest' } }); ok('"rest" by itself takes a bone or a hand back', a.bytes && !a.problems.length && Buffer.compare(Buffer.from(a.bytes), Buffer.from(b.bytes)) === 0, a.problems.map((p) => p.say).join(' ')); }

// ---- hardly a face looks inwards
Object.keys(made).filter((k) => /json/.test(k)).forEach((k) => { let n = 0, all = 0; skinOf(made[k].bytes).prims.forEach((p) => { for (let t = 0; t < p.I.length; t += 3) { const [a, b, c] = [p.I[t], p.I[t + 1], p.I[t + 2]].map((i) => p.P.slice(3 * i, 3 * i + 3)), e = sub(b, a), h = sub(c, a), x = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]], m = [0, 1, 2].map((q) => p.N[3 * p.I[t] + q] + p.N[3 * p.I[t + 1] + q] + p.N[3 * p.I[t + 2] + q]), ar = len(x); all += ar; if (x[0] * m[0] + x[1] * m[1] + x[2] * m[2] < 0) n += ar; } }); ok(k + ': no face looks inwards', n / all < 0.0002, (100 * n / all).toFixed(3) + '% of the surface'); });

// ---- pictures
{ const s = Look.look(G, made['pot-cactus.json'].bytes, { size: 90, moments: 3 }), b = Look.png(s.rgba, s.w, s.h); let seen = 0; for (let i = 0; i < s.rgba.length; i += 4) if (s.rgba[i + 1] > s.rgba[i] + 25) seen++; ok('a picture of it', b[1] === 80 && s.w === 360 && s.h === 270 && seen > 500, s.w + ' by ' + s.h + ', ' + seen + ' green points'); }
console.log(bad ? bad + ' failed' : 'all as it should be'); process.exit(bad ? 1 : 0);
