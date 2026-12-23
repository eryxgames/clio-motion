// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Models from elsewhere (js/model.js), tried on the library's own figure (js/figure.js) under four ways of naming bones
   and under none, in centimetres and lying down as other programs write it, in a pose that is not the skin's, slight
   and heavy. The bones are found, the character has the model's lengths, the feet stay where they are put, nothing
   goes through the ground, the arms stay outside the body, and clips written into the file play back the same.
     node js/test/model_test.js [another.glb ...]      tries those files too */
const M = require('../core.js'), R = require('../rig.js'), G = require('../glb.js'), B = require('../bake.js')(M, R), Models = require('../model.js')(M, G), Figure = require('../figure.js')(G), fs = require('fs');
let bad = 0; function ok(c, t) { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }
const STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, flat = { terrain: () => 0 }, D = 180 / Math.PI;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// the corners of a model as the skin puts them, every step-th one, in the world of the pose
function skin(m, w, step) {
  const out = [], j = m.glb.json;
  m.nodes.forEach((nd) => { if (nd.mesh == null || nd.skin == null) return; const s = m.skins[nd.skin], jm = s.joints.map((q, e) => G.mul(w[q], Array.from(s.ibm.subarray(16 * e, 16 * e + 16))));
    j.meshes[nd.mesh].primitives.forEach((pr) => { const v = m.glb.array(pr.attributes.POSITION), J = m.glb.array(pr.attributes.JOINTS_0), W = m.glb.array(pr.attributes.WEIGHTS_0); for (let i = 0; i < v.length / 3; i += step) { let x = 0, y = 0, z = 0, t = 0; for (let k = 0; k < 4; k++) { const c = W[4 * i + k]; if (!c) continue; const p = G.apply(jm[J[4 * i + k]], [v[3 * i], v[3 * i + 1], v[3 * i + 2]]); x += c * p[0]; y += c * p[1]; z += c * p[2]; t += c; } out.push([x / t, y / t, z / t]); } }); });
  return out;
}
function drive(m, inp, secs, each, hz) { const S = m.state(flat), n = Math.round(secs * (hz || 60)); for (let i = 0; i < n; i++) { const p = M.step(S, m.character, typeof inp === 'function' ? inp(i / (hz || 60)) : inp, STYLE, flat, 1 / (hz || 60)); S.events.length = 0; each(i / (hz || 60), p, S, m.pose(p, S)); } }

function whole(name, m, quick) {
  const b = m.bones, s = m.scale; let ankle = 0, slip = 0, nan = false, low = 0, under = 1e9, wrist = 1e9;
  for (const v of quick ? [1.4, 3.5] : [0, 1.4, 3.5]) { const last = [null, null];
    drive(m, (t) => ({ speed: v, steer: t > 4 ? 0.5 : 0 }), 7, (t, p, S, mv) => {
      mv.q.forEach((q, i) => { if (q.concat(mv.t[i]).some((x) => x !== x)) nan = true; });
      p.legs.forEach((l, k) => { ankle = Math.max(ankle, dist(mv.t[b.leg[k].foot], l.ankle)); if (b.leg[k].toe != null) { const q = mv.t[b.leg[k].toe]; if (l.planted && last[k] && l.heel[1] - l.ball[1] < 0.005) slip = Math.max(slip, Math.hypot(q[0] - last[k][0], q[2] - last[k][2])); last[k] = l.planted && l.heel[1] - l.ball[1] < 0.005 ? q : null; } });
      if (Math.round(t * 60) % 7 === 0 && t > 1) { const w = m.matrices(mv, 'world'), c = skin(m, w, 5); let lo = 1e9; for (const q of c) lo = Math.min(lo, q[1] / s); low = Math.min(low, lo); under = Math.min(under, -lo); }
      if (v < 2 && b.arm[0].hand != null) for (const k of [0, 1]) { const h = mv.t[b.arm[k].hand], c = Math.cos(p.heading), n = Math.sin(p.heading), fwd = (h[0] - p.root[0]) * c + (h[2] - p.root[2]) * n, lat = -(h[0] - p.root[0]) * n + (h[2] - p.root[2]) * c; if (Math.abs(fwd) < 0.08) wrist = Math.min(wrist, (k ? -1 : 1) * lat); }
    });
  }
  ok(!nan && ankle < 0.004, `${name}: walking, running and turning, each ankle is within ${(ankle * 1000).toFixed(1)} mm of where the motion has it`);
  ok(slip < 0.0035, `${name}: a sole flat on the ground does not slide (${(slip * 1000).toFixed(2)} mm in a step at most)`);
  ok(low > -0.03, `${name}: nothing goes further than ${(-low * 1000).toFixed(0)} mm into the ground`);
  return wrist;
}

const bytes = Figure({ fine: 2 }), base = Models.open(bytes);
{ const f = base.measures, w = (x, y) => Math.abs(x * base.scale - y) < 0.004;
  ok(!base.missing.length && !base.byShape, 'the figure: every bone found by its name');
  ok(w(f.legUpper, 0.430) && w(f.legLower, 0.413) && w(f.armUpper, 0.285) && w(f.armLower, 0.255) && w(f.hipW, 0.095), `its lengths are read: thigh ${(f.legUpper * base.scale).toFixed(3)}, shin ${(f.legLower * base.scale).toFixed(3)}, upper arm ${(f.armUpper * base.scale).toFixed(3)}, forearm ${(f.armLower * base.scale).toFixed(3)} m`);
  ok(Math.abs(base.height - 1.782) < 0.02, `its height: ${base.height.toFixed(2)} m`); }
{ const all = (b) => JSON.stringify([b.hips, b.spine, b.neck, b.head, b.arm.map((a) => [a.collar, a.upper, a.lower, a.hand, a.fingers.length]), b.leg.map((l) => [l.upper, l.lower, l.foot, l.toe])]);
  for (const names of ['mixamo', 'unreal', 'vrm']) { const m = Models.open(Figure({ fine: 4, names })); ok(all(m.bones) === all(base.bones), `bones named as ${names} has them: the same bones`); }
  const m = Models.open(Figure({ fine: 4, names: 'none' })), a = m.bones, b = base.bones; ok(m.byShape && a.hips === b.hips && a.leg.every((l, k) => l.upper === b.leg[k].upper && l.lower === b.leg[k].lower && l.foot === b.leg[k].foot && l.toe === b.leg[k].toe) && a.arm.every((x, k) => x.upper === b.arm[k].upper && x.lower === b.arm[k].lower && x.hand === b.arm[k].hand && x.collar === b.arm[k].collar) && a.head === b.head, 'bones with no names to go by: found by their places'); }
{ const T = { 'mixamorig:LeftForeArm': 'armLower1', mixamorig1RightUpLeg: 'legUpper0', upperarm_twist_01_l: null, thigh_r: 'legUpper0', 'Left leg': 'legLower1', 'J_Bip_R_LowerArm': 'armLower0', LeftToe_End: 'toeEnd1', 'DEF-shin.L': 'legLower1', 'Bip001 L Calf': 'legLower1', headfront: null, Spine02: 'spine', 'CC_Base_L_Clavicle': 'collar1', RightHandIndex1: 'finger0', 'ORG-hand.R': 'hand0' };
  const wrong = Object.keys(T).filter((n) => { const r = Models.roleOf(n); return (r ? r.r + (r.side == null ? '' : r.side) : null) !== T[n]; }); ok(!wrong.length, `names from other programs are read (${Object.keys(T).length})` + (wrong.length ? ': not ' + wrong.map((n) => n + ' as ' + JSON.stringify(Models.roleOf(n))).join(', ') : '')); }

const wr = whole('the figure', base); ok(wr > 0.16, `the figure: the hands hang outside the hips (never nearer than ${(100 * wr).toFixed(0)} cm to the middle)`);
{ const m = Models.open(Figure({ fine: 2, build: 1.45 })), w = whole('a heavy body', m, true); ok(w > wr + 0.03, `a heavy body: the hands hang further out (${(100 * w).toFixed(0)} cm)`); }

// the same body as other programs write it: centimetres, lying on its back under a node that turns and shrinks it; and in a pose that is not the skin's
function rewrite(change) { const g = G.read(bytes), j = JSON.parse(JSON.stringify(g.json)); let bin = Uint8Array.from(g.bin); bin = change(j, bin) || bin; return Models.open(G.write(j, bin)); }
{ const k = 100, q = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], m = rewrite((j, bin) => {
    const arm = j.nodes.findIndex((n) => n.name === 'Armature'), f = new Float32Array(bin.buffer, 0, bin.length >> 2), put = (a, w, fn) => { const c = j.accessors[a], o = (j.bufferViews[c.bufferView].byteOffset + (c.byteOffset || 0)) / 4; for (let i = 0; i < c.count; i++) fn(f, o + i * w); };
    j.nodes[arm].rotation = [Math.SQRT1_2, 0, 0, Math.SQRT1_2].map((x, i) => i === 0 ? -x : x); j.nodes[arm].scale = [0.01, 0.01, 0.01];
    // the bones' own places turned the other way about and a hundred times larger
    const hips = j.nodes[j.nodes[arm].children[0]], t = hips.translation; j.nodes.forEach((n, i) => { if (j.skins[0].joints.indexOf(i) >= 0) n.translation = n.translation.map((x) => x * k); }); hips.translation = [t[0] * k, -t[2] * k, t[1] * k]; hips.rotation = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    j.meshes[0].primitives.forEach((p) => put(p.attributes.POSITION, 3, (f, o) => { const y = f[o + 1], z = f[o + 2]; f[o] *= k; f[o + 1] = -z * k; f[o + 2] = y * k; }));
    // the skin's matrices for that: turned back up, then moved to the bone
    put(j.skins[0].inverseBindMatrices, 16, (f, o) => { const T = [f[o + 12], f[o + 13], f[o + 14]]; f.set([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, T[0] * k, T[1] * k, T[2] * k, 1], o); });
  });
  ok(!m.missing.length && Math.abs(m.scale - base.scale) < 1e-3 && Math.abs(m.height - base.height) < 1e-3 && Math.abs(m.measures.torso - base.measures.torso) < 1e-3, `centimetres, lying down under a node that sets it right: read as the same body (${m.height.toFixed(2)} m)`); whole('that one', m, true); }
{ const m = rewrite((j) => { ['LeftArm', 'RightUpLeg', 'Spine1', 'Hips'].forEach((n, i) => { const a = 0.5 + 0.2 * i; j.nodes[j.nodes.findIndex((x) => x.name === n)].rotation = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]; }); });
  let off = 0; m.rest0.forEach((p, i) => { if (base.skins[0].joints.indexOf(i) >= 0) off = Math.max(off, dist(p, base.rest0[i])); }); ok(m.fromSkin && off < 1e-3, `bones left in the middle of a clip: the rest pose is read from the skin (${(off * 1000).toFixed(2)} mm off)`); }

// clips written into the file
{ const clips = B.recordAll(base.character, { frames: 12, clips: ['idle', 'walk', 'run', 'jump', 'die'], seed: 5 }), out = base.bake(clips), g = G.read(out); let worst = 0, n = 0;
  ok(g.json.animations.length === clips.length, `clips written into the model: ${g.json.animations.map((a) => a.name).join(', ')} (${Math.round(out.length / 1024)} KB)`);
  clips.forEach((c, k) => { const T = G.clipLength(g, k); c.frames.forEach((f, i) => { base.air = 0; base.lastT = null; const m = c.loop ? c.frames.length : c.frames.length - 1, S = { t: T * i / m, v: c.speed || 0, phase: i / m, stats: { run: c.name === 'run' ? 1 : 0 } }, want = base.matrices(base.pose(f, c.loop ? S : null)), got = G.worldOf(g, G.sample(g, k, T * i / m)); base.skins[0].joints.forEach((q) => { worst = Math.max(worst, dist(want[q].slice(12, 15), got[q].slice(12, 15))); n++; }); }); });
  ok(worst < 0.002, `and played back: ${n} places of bones, ${(worst * 1000).toFixed(2)} mm apart at most`);
  const again = Models.open(out); ok(again.scale === base.scale || Math.abs(again.scale - base.scale) < 1e-5, 'the file with clips opens as a model again'); }
{ let said = ''; try { const g = G.read(bytes), j = JSON.parse(JSON.stringify(g.json)); delete j.skins; delete j.nodes[0].skin; Models.open(G.write(j, g.bin)); } catch (e) { said = e.message; } ok(/no skeleton/.test(said), 'a shape without a skeleton is turned away with the reason'); }

process.argv.slice(2).forEach((f) => { const m = Models.open(fs.readFileSync(f)); console.log(`\n${f}: ${m.nodes[m.bones.hips].name} ..., ${m.height.toFixed(2)} m, missing: ${m.missing.join(', ') || 'nothing'}`); whole(f.replace(/^.*\//, ''), m); });
console.log(bad ? bad + ' FAILED' : 'models: all passed'); process.exit(bad ? 1 : 0);
