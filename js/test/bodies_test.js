#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Bodies on skeletons of their own (js/creature.js): made here with four, five, six and eight legs, a tail, a tongue, a
   jaw and pincers, uneven as a body caught in the middle of a step. Feet stay where they are put, no leg is asked to reach
   further than it can, nothing jumps, thick legs do not go through each other, and clips written into the file play back the same.
     node js/test/bodies_test.js [rigged.glb ...]      tries those files too (CLIo Rig writes them) */
const M = require('../core.js'), R = require('../rig.js'), G = require('../glb.js'), B = require('../bake.js')(M, R), Models = require('../model.js')(M, G), fs = require('fs');
let bad = 0; function ok(c, t) { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), G0 = 9.81;

// a skeleton as a .glb: bones [name, parent's name, x y z in the world], one small face hung on each
function make(name, kind, bones, thick) {
  const J = [], at = {}, idx = {}, pos = [], jo = [], we = [], ix = [], chunks = []; let size = 0; const views = [], acc = [];
  bones.forEach((b, i) => { at[b[0]] = b[2]; idx[b[0]] = i; const p = b[1] ? at[b[1]] : [0, 0, 0]; J.push({ name: b[0], translation: b[2].map((x, k) => x - p[k]) }); if (b[1]) (J[idx[b[1]]].children = J[idx[b[1]]].children || []).push(i); });
  const real = bones.map((b, i) => i).filter((i) => !/_end$/.test(bones[i][0])), ibm = new Float32Array(16 * real.length);
  real.forEach((i, e) => { const p = bones[i][2]; for (const d of [0, 5, 10, 15]) ibm[16 * e + d] = 1; for (let k = 0; k < 3; k++) ibm[16 * e + 12 + k] = -p[k]; for (const d of [[0.01, 0, 0], [0, 0.01, 0], [0, 0, 0.01]]) { ix.push(pos.length / 3); pos.push(...p.map((x, k) => x + d[k])); jo.push(e, 0, 0, 0); we.push(1, 0, 0, 0); }
    // legs as thick as `thick` says: rings of corners round each of their bones
    const kid = thick && /^Leg/.test(bones[i][0]) && bones.find((b) => b[1] === bones[i][0]); if (kid) { const d = kid[2].map((x, k) => x - p[k]), l = Math.hypot(...d), u = d.map((x) => x / l), a = Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1], c = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]], cl = Math.hypot(...c), v = c.map((x) => x / cl), w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], r = thick * (/_1$/.test(bones[i][0]) ? 1 : 0.6);
      for (let h = 0; h < 9; h++) for (let g = 0; g < 9; g++) { const t = 2 * Math.PI * g / 9; ix.push(pos.length / 3); pos.push(...p.map((x, k) => x + d[k] * h / 8 + r * (Math.cos(t) * v[k] + Math.sin(t) * w[k]))); jo.push(e, 0, 0, 0); we.push(1, 0, 0, 0); } }
  });
  const put = (arr, type, comp, count, more) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); views.push({ buffer: 0, byteOffset: size, byteLength: b.length }); chunks.push(b, Buffer.alloc((4 - b.length % 4) % 4)); size += b.length + (4 - b.length % 4) % 4; acc.push(Object.assign({ bufferView: views.length - 1, componentType: comp, count, type }, more)); return acc.length - 1; };
  const lo = [9, 9, 9], hi = [-9, -9, -9]; pos.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); }); const n = pos.length / 3;
  const prim = { attributes: { POSITION: put(Float32Array.from(pos), 'VEC3', 5126, n, { min: lo, max: hi }), JOINTS_0: put(Uint8Array.from(jo), 'VEC4', 5121, n), WEIGHTS_0: put(Float32Array.from(we), 'VEC4', 5126, n) }, indices: put(Uint16Array.from(ix), 'SCALAR', 5123, ix.length) }, inv = put(ibm, 'MAT4', 5126, real.length);
  return G.write({ asset: { version: '2.0', extras: { clio: { rig: 1, name, kind } } }, scene: 0, scenes: [{ nodes: [0, J.length] }], nodes: J.concat([{ name: 'Model', mesh: 0, skin: 0 }]), meshes: [{ primitives: [prim] }], skins: [{ joints: real, inverseBindMatrices: inv }], accessors: acc, bufferViews: views, buffers: [{ byteLength: size }] }, new Uint8Array(Buffer.concat(chunks)));
}
// a leg: from its hip out and down; bones 3 (a claw to stand on) or 4 (toes)
function leg(name, from, hip, foot, bones, knee) {
  const mid = hip.map((x, k) => 0.5 * (x + foot[k])), kn = mid.map((x, k) => x + knee[k]), an = [foot[0] * 0.98 + kn[0] * 0.02, foot[1] + 0.3 * (hip[1] - foot[1]), foot[2] - 0.03], o = [[name + '_1', from, hip], [name + '_2', name + '_1', kn], [name + '_3', name + '_2', an]];
  if (bones === 4) { const toe = [foot[0], foot[1] + 0.03, foot[2]]; o.push([name + '_4', name + '_3', toe], [name + '_end', name + '_4', [foot[0], foot[1] + 0.01, foot[2] + 0.08]]); } else o.push([name + '_end', name + '_3', foot]); return o;
}
function chain(name, from, a, d, n) { const o = []; for (let i = 0; i <= n; i++) o.push([i < n ? name + '_' + (i + 1) : name + '_end', i ? name + '_' + i : from, a.map((x, k) => x + d(i / n)[k])]); return o; }
const body = [['Hips', null, [0, 0.5, -0.3]], ['Spine1', 'Hips', [0, 0.52, -0.05]], ['Chest', 'Spine1', [0, 0.52, 0.2]]], head = [['Head', 'Chest', [0, 0.56, 0.4]], ['Head_end', 'Head', [0, 0.5, 0.75]], ['Jaw', 'Head', [0, 0.5, 0.42]], ['Jaw_end', 'Jaw', [0, 0.3, 0.66]]];
const tail = chain('Tail', 'Hips', [0, 0.5, -0.45], (u) => [0, 0.5 * u * u, -0.6 * u], 7), tongue = chain('Tongue', 'Head', [0, 0.48, 0.5], (u) => [0, -0.2 * u, 0.4 * u], 5);
const four = body.concat(head, tail, tongue, [['PincerR_1', 'Tail_7', [-0.03, 1, -1.05]], ['PincerR_end', 'PincerR_1', [-0.08, 1.0, -0.9]], ['PincerL_1', 'Tail_7', [0.03, 1, -1.05]], ['PincerL_end', 'PincerL_1', [0.08, 1.0, -0.9]]],
  leg('LegR1', 'Chest', [-0.12, 0.45, 0.2], [-0.24, 0, 0.36], 3, [-0.05, 0, -0.12]), leg('LegL1', 'Chest', [0.12, 0.45, 0.2], [0.2, 0, 0.12], 3, [0.05, 0, -0.12]), leg('LegR2', 'Hips', [-0.12, 0.45, -0.3], [-0.26, 0, -0.45], 4, [-0.05, 0, 0.16]), leg('LegL2', 'Hips', [0.12, 0.45, -0.3], [0.25, 0, -0.1], 4, [0.05, 0, 0.16]));
const six = body.concat(head, tail, [].concat(...[['1', 'Chest', 0.24, 0.40], ['2', 'Spine1', -0.02, 0.02], ['3', 'Hips', -0.28, -0.42]].map(([n, f, z, fz]) => leg('LegR' + n, f, [-0.12, 0.42, z], [-0.27, 0, fz], n === '1' ? 3 : 4, [-0.04, 0.10, 0]).concat(leg('LegL' + n, f, [0.12, 0.42, z], [0.27, 0, fz], n === '1' ? 3 : 4, [0.04, 0.10, 0])))));
const round = (n, c) => [['Body', null, [0, 0.7, 0]], ['Shell', 'Body', [0, 0.9, 0]], ['Shell_end', 'Shell', [0, 1.4, 0]], ['Gun', 'Body', [0.3, 0.8, 0]], ['Gun_end', 'Gun', [0.35, 0.8, 0.5]]].concat(...Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * (i + (c ? 0 : 0.5)) / n, s = Math.sin(a), z = Math.cos(a), name = Math.abs(s) < 1e-6 ? 'LegC1' : s < 0 ? 'LegR' + (c ? n - i : n - i) : 'LegL' + (c ? i : i + 1); return leg(name, 'Body', [0.2 * s, 0.62, 0.2 * z], [0.75 * s, 0, 0.75 * z], 3, [0.05 * s, 0.35, 0.05 * z]); }));

function trial(name, bytes) {
  const m = Models.open(bytes), ch = m.character, L = ch.L, hz = 120, dt = 1 / hz, legs = m.legs, flat = () => 0, rough = (x, z = 0) => 0.08 * L * Math.sin(1.6 * x / L * 0.6 + 1) + 0.06 * L * Math.sin(1.2 * z / L * 0.7);
  if (!m.creature) return ok(false, name + ': not taken for a creature'); const pairs = []; legs.forEach((a, i) => legs.forEach((b, j) => { if (j > i) a.balls.forEach((x) => b.balls.forEach((y) => pairs.push([i, x, j, y, Math.min(x.r + y.r, dist(x.c, y.c))]))); }));
  const spin = (q, v) => { const c = [q[1] * v[2] - q[2] * v[1], q[2] * v[0] - q[0] * v[2], q[0] * v[1] - q[1] * v[0]].map((x) => 2 * x); return [0, 1, 2].map((k) => v[k] + q[3] * c[k] + q[(k + 1) % 3] * c[(k + 2) % 3] - q[(k + 2) % 3] * c[(k + 1) % 3]); }; let into = 0;
  let off = 0, slip = 0, g = 0, nan = 0, low = 1e9, still = 0, tailMoves = 0;
  for (const [v, steer, T] of [[0, 0, flat], [0.35, 0, flat], [1, 0, flat], [0.6, 0.6, flat], [0.6, 0, rough]]) {
    const env = { terrain: T }, S = M.createState(ch, env), P = [], last = []; let y0 = null, y1 = null;
    for (let i = 0; i < hz * 9; i++) {
      const p = M.step(S, ch, { speed: v * ch.vmax, steer }, { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, env, dt), mv = m.pose(p, S); S.events.length = 0; mv.q.forEach((q, e) => { if (q.concat(mv.t[e]).some((x) => !(Math.abs(x) < 1e6))) nan++; });
      P.push(mv.t); if (P.length > 3) P.shift(); if (i < 2 * hz) { S.creature.over = 0; continue; }      // (after the first steps)
      for (const b of m.animated) { const a = P[2][b], c = P[1][b], d = P[0][b]; g = Math.max(g, Math.hypot(...[0, 1, 2].map((k) => a[k] - 2 * c[k] + d[k])) * hz * hz / G0 / 1); }
      if (pairs.length && i % 4 === 0) { const at = legs.map((l) => l.balls.map((b) => { const j = l.bones[b.j], r = spin(mv.q[j], b.s); return mv.t[j].map((x, k) => x + r[k]); })); legs.forEach((l, i) => l.balls.forEach((b, k) => { b.nr = k; })); for (const [a, x, b, y, d] of pairs) into = Math.max(into, d - dist(at[a][x.nr], at[b][y.nr])); }
      legs.forEach((l, e) => {      // the point of the foot that is to be on the ground, as its bone carries it
        const j = l.bones[l.toes > 0 ? l.toes : l.bones.length - 1], u = mv.q[j], d = [0, 1, 2].map((k) => l.c0[k] - m.rest0[j][k]), c = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]].map((x) => 2 * x), q = [0, 1, 2].map((k) => mv.t[j][k] + d[k] + u[3] * c[k] + [u[1] * c[2] - u[2] * c[1], u[2] * c[0] - u[0] * c[2], u[0] * c[1] - u[1] * c[0]][k]);
        low = Math.min(low, q[1] - T(q[0], q[2])); if (p.legs[e].planted) { off = Math.max(off, Math.abs(q[1] - T(q[0], q[2])) - (T === rough ? 0.004 * L : 0)); if (last[e]) slip = Math.max(slip, Math.hypot(q[0] - last[e][0], q[2] - last[e][2])); last[e] = q; } else last[e] = null; });
      const tl = m.nodes.findIndex((q) => q.name === 'Tail_end'); if (v === 0 && tl >= 0) { const z = mv.t[tl][2]; y0 = y0 == null ? z : Math.min(y0, z); y1 = y1 == null ? z : Math.max(y1, z); }
    }
    if (y0 != null) tailMoves = y1 - y0; still = Math.max(still, S.creature.over || 0);
  }
  ok(!nan && still < 0.015 * L, `${name}: ${legs.length} legs, up to ${ch.vmax.toFixed(1)} m/s; no leg is asked to reach further than it can (${(1000 * still).toFixed(1)} mm)`);
  ok(off < 0.006 * L && slip < 0.004 * L && low > -0.012 * L, `${name}: standing, walking, at full speed, turning and on rough ground the feet keep the ground (${(1000 * off).toFixed(1)} mm) and do not slide (${(1000 * slip).toFixed(2)} mm in a step of the clock)`);
  if (pairs.length) ok(into < 0.075 * L, `${name}: no leg goes through another, turning and on rough ground as well (${(1000 * into).toFixed(0)} mm at most, legs up to ${(2000 * Math.max(...legs.map((l) => Math.max(...l.balls.map((b) => b.r))))).toFixed(0)} mm thick)`);
  ok(g < 190, `${name}: nothing jumps (${g.toFixed(0)} g at the sharpest)`);
  if (m.nodes.some((q) => q.name === 'Tail_end')) ok(tailMoves > 0.02, `${name}: standing, the tail is not still (${(100 * tailMoves).toFixed(0)} cm from side to side)`);
  const clips = m.record(B, { frames: 12, fps: 12, seed: 0, clips: ['idle', 'walk'] }), file = m.bake(clips), k = Models.open(file), g2 = k.glb; let far = 0;
  clips.forEach((c, ci) => c.frames.forEach((p, f) => { const w = m.matrices(m.pose(p, c.loop ? { t: c.duration * f / c.frames.length, v: c.speed || 0, phase: f / c.frames.length, stats: { run: 0 }, lifeNow: 0 } : null)); const x = G.worldOf(g2, G.sample(g2, ci, c.duration * f / c.frames.length)); m.animated.forEach((i) => { if (!/^(Tail|Tongue|Shell)/.test(m.nodes[i].name)) far = Math.max(far, dist(w[i].slice(12, 15), x[i].slice(12, 15))); }); }));
  ok(clips.length === 2 && k.creature && far < 0.004, `${name}: idle and walk written into the file (${(file.length / 1024).toFixed(0)} KB) and played back, ${(1000 * far).toFixed(1)} mm apart at most`);
}
for (const f of [['four legs, tail, tongue and pincers', make('Four', 'creature', four)], ['six legs', make('Six', 'creature', six)], ['six thick legs', make('Thick', 'creature', six, 0.06)], ['four thick legs', make('Thick four', 'creature', four, 0.05)], ['a machine on five', make('Five', 'machine', round(5, true))], ['a machine on eight', make('Eight', 'machine', round(8))]]) trial(f[0], f[1]);
for (const f of process.argv.slice(2)) trial(f.split(/[\\/]/).pop(), fs.readFileSync(f));
console.log(bad ? 'creatures: ' + bad + ' FAILED' : 'creatures: all passed'); process.exit(bad ? 1 : 0);
