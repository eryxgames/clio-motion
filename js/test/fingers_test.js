#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Finger bones for hands that have none (js/fingers.js). The library's own figure has fingers with bones: they are
   taken out of the file, found again on the shape alone, and compared with where they were.
     node js/test/fingers_test.js [another.glb ...]      also says what it finds in those files */
const M = require('../core.js'), G = require('../glb.js'), R = require('../rig.js'), B = require('../bake.js')(M, R), Models = require('../model.js')(M, G), Figure = require('../figure.js')(G), fs = require('fs');
let bad = 0; function ok(c, t) { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), at = (m, i) => m.rest[i].slice(12, 15);

// the file with the fingers' hold given to the hand, and their bones gone from under it
function strip(bytes) {
  const g = G.read(bytes), m = Models.open(bytes), j = JSON.parse(JSON.stringify(g.json)), bin = g.bin.slice(), dv = new DataView(bin.buffer), to = {};
  for (const k of [0, 1]) for (const f of m.bones.arm[k].fingers) for (const i of f.bones) to[i] = m.bones.arm[k].hand;
  j.nodes.forEach((n, i) => { if (n.skin == null) return; const s = j.skins[n.skin]; j.meshes[n.mesh].primitives.forEach((p) => { const a = j.accessors[p.attributes.JOINTS_0], v = j.bufferViews[a.bufferView], J = g.array(p.attributes.JOINTS_0), o = (v.byteOffset || 0) + (a.byteOffset || 0), w = a.componentType === 5121 ? 1 : 2; for (let q = 0; q < J.length; q++) { const nd = s.joints[J[q]]; if (to[nd] != null) dv[w === 1 ? 'setUint8' : 'setUint16'](o + q * w, s.joints.indexOf(to[nd]), true); } }); });
  for (const k of [0, 1]) delete j.nodes[m.bones.arm[k].hand].children; Object.keys(to).forEach((i) => { j.nodes[i].name = 'gone_' + i; });
  return { bytes: G.write(j, bin), was: m };
}
for (const [name, opt] of [['figure', { fine: 2 }], ['coarse figure', { fine: 1 }], ['heavy figure', { fine: 2, build: 1.4 }]]) {
  let bytes; try { bytes = Figure(opt); } catch (e) { continue; }
  const s = strip(bytes), bare = Models.open(s.bytes, { fingers: false }), m = Models.open(s.bytes);
  ok(bare.bones.arm.every((a) => !a.fingers.length) && m.madeFingers && m.madeFingers.length === 2 && m.bones.arm.every((a) => a.fingers.length === 5 && a.fingers.every((f) => f.bones.length === 3)), `${name}: a thumb and four fingers of three bones each, both hands (${m.madeFingers ? m.madeFingers.map((x) => x.how).join('; ') : 'none'})`);
  if (!m.madeFingers) continue; let off = 0, n = 0, most = 0, H = m.madeFingers[0].length;
  for (const k of [0, 1]) for (const f of m.bones.arm[k].fingers) { const o = s.was.bones.arm[k].fingers.find((x) => x.name === f.name); f.bones.forEach((i, e) => { if (f.name === 'thumb' && e === 0) return; const d = dist(at(m, i), at(s.was, o.bones[e])); off += d; n++; most = Math.max(most, d); }); }
  ok(off / n < 0.09 * H && most < 0.2 * H, `${name}: the joints are on average ${(1000 * off / n).toFixed(1)} mm from where they were, ${(1000 * most).toFixed(0)} mm at most, in a hand of ${(1000 * H).toFixed(0)} mm`);
  // what the skin says is still whole: every corner's holds add up to one, and at rest nothing has moved
  let sum = 0, moved = 0; const w = m.rest, g = m.glb;
  m.nodes.forEach((nd) => { if (nd.skin == null) return; const sk = m.skins[nd.skin], jm = sk.joints.map((q, e) => G.mul(w[q], Array.from(sk.ibm.subarray(16 * e, 16 * e + 16)))); g.json.meshes[nd.mesh].primitives.forEach((p) => { const v = g.array(p.attributes.POSITION), J = g.array(p.attributes.JOINTS_0), W = g.array(p.attributes.WEIGHTS_0), M0 = G.mul(s.was.rest[s.was.skins[0].joints[0]], Array.from(s.was.skins[0].ibm.subarray(0, 16)));
    for (let i = 0; i < v.length / 3; i++) { let t = 0, q0 = [0, 0, 0]; for (let q = 0; q < 4; q++) { const c = W[4 * i + q]; t += c; if (!c) continue; const r = G.apply(jm[J[4 * i + q]], [v[3 * i], v[3 * i + 1], v[3 * i + 2]]); for (let e = 0; e < 3; e++) q0[e] += c * r[e]; } sum = Math.max(sum, Math.abs(t - 1)); moved = Math.max(moved, dist(q0, G.apply(M0, [v[3 * i], v[3 * i + 1], v[3 * i + 2]]))); } }); });
  ok(sum < 0.01 && moved < 2e-5, `${name}: each corner is held once over (${sum.toFixed(4)} off at most), and nothing moves at rest (${(1e6 * moved).toFixed(1)} micrometres)`);
  // the fist closes: the fingertips come to the palm
  const S = m.state({ terrain: () => 0 }), Hands = require('../hands.js'); let p; for (let i = 0; i < 60; i++) p = M.step(S, m.character, { speed: 0, kit: 'hands' }, { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 0 }, { terrain: () => 0 }, 1 / 60);
  const reach = (shape) => { p.hands = [0, 1].map(() => ({ at: 0, f: Hands.SHAPES[shape].slice(), kind: shape })); const x = m.matrices(m.pose(p, S), 'world'); return [0, 1].map((k) => { const a = m.bones.arm[k], h = x[a.hand].slice(12, 15); let r = 0; for (const f of a.fingers) if (f.name !== 'thumb') r += dist(x[m.nodes[f.bones[2]].children[0]].slice(12, 15), h) / 4; return r / H; }); };
  const fist = reach('fist'), flat = reach('flat'); ok(fist.every((x) => x < 0.55) && flat.every((x) => x > 0.85), `${name}: in a fist the fingertips are ${fist.map((x) => x.toFixed(2)).join(' and ')} of a hand's length from the wrist, held flat ${flat.map((x) => x.toFixed(2)).join(' and ')}`);
  // and the clips written into the file have the fingers in them
  const file = m.bake(m.record(B, { clips: ['idle'], frames: 8, fps: 8, kit: 'hands', seed: 1 })), g2 = G.read(file), names = g2.json.animations[0].channels.map((c) => g2.nodes[c.target.node].name);
  ok(names.some((x) => /RightHandIndex2$/.test(x)) && names.some((x) => /LeftHandThumb1$/.test(x)) && Models.open(file).bones.arm[1].fingers.length === 5, `${name}: the clips move them too, and the file opens again with its fingers`);
}
for (const f of process.argv.slice(2)) { const m = Models.open(fs.readFileSync(f)); console.log(f, m.madeFingers ? m.madeFingers.map((x) => x.side + ': ' + x.fingers.join(' ') + ' (' + x.how + ')').join(' | ') : 'has its own fingers, or none to find'); }
console.log(bad ? 'fingers: ' + bad + ' FAILED' : 'fingers: all passed'); process.exit(bad ? 1 : 0);
