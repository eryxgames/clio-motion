// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Bodies of other sizes and other shapes than ours: robots with feet as long as their shins, toys on short legs, creatures of a
   centimetre, and fifty of them at once. Soles stay on the ground, feet stay where they are put, nothing runs away when a picture
   takes long for so small a body, and clips written into the file are as slow or as quick as the body's size makes them.
     node js/test/size_test.js */
'use strict';
const M = require('../core.js'), R = require('../rig.js'), G = require('../glb.js'), B = require('../bake.js')(M, R), Models = require('../model.js')(M, G), Figure = require('../figure.js')(G);
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }, STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, flat = { terrain: () => 0 };

// the figure as a skeleton and its surface, every place sent through `change`
const g = G.read(Figure({ fine: 3 })), at = G.worldOf(g).map((m) => [m[12], m[13], m[14]]), corners = [];
g.json.meshes[0].primitives.forEach((p) => { const v = g.array(p.attributes.POSITION), J = g.array(p.attributes.JOINTS_0), W = g.array(p.attributes.WEIGHTS_0); for (let i = 0; i < v.length / 3; i += 3) { let b = 0; for (let k = 1; k < 4; k++) if (W[4 * i + k] > W[4 * i + b]) b = k; corners.push([[v[3 * i], v[3 * i + 1], v[3 * i + 2]], g.json.skins[0].joints[J[4 * i + b]]]); } });
function figure(change, without) {
  const pts = corners.map((c) => change(c[0])), nodes = without ? g.nodes.map((n) => Object.assign({}, n, { name: without.test(n.name) ? 'Barrel_' + n.name.length : n.name })) : g.nodes;
  return { m: Models.fit(nodes, g.order, at.map(change), { p: [].concat(...pts), j: corners.map((c) => c[1]), n: pts.length }, {}), pts };
}
const sized = (k) => (p) => p.map((x) => k * x), legs = (part, k) => (p) => { const a = 0.12, h = 0.93, y = p[1] < a ? p[1] : p[1] < h ? a + part * (p[1] - a) : p[1] - (1 - part) * (h - a); return [k * p[0], k * y, k * p[2]]; };

// walking, how far the soles go into the ground, in parts of the body's height
function sink(change) {
  const { m, pts } = figure(change), S = M.createState(m.character, flat), high = pts.map((p) => p[1]), tall = (Math.max(...high) - Math.min(...high)) / m.scale, feet = []; let low = 0;
  corners.forEach((c, i) => { if (m.bones.leg.some((l) => l.foot === c[1] || l.toe === c[1])) feet.push([c[1], G.apply(m.toCharacter, pts[i]).map((x, k) => x - m.rest0[c[1]][k])]); });
  for (let i = 0; i < 360; i++) { const mv = m.pose(M.step(S, m.character, { speed: 1.35 }, STYLE, flat, 1 / 60), S); S.events.length = 0; if (i > 120) for (const [j, d] of feet) { const [x, y, z, w] = mv.q[j]; low = Math.min(low, mv.t[j][1] + 2 * (x * y + z * w) * d[0] + (1 - 2 * (x * x + z * z)) * d[1] + 2 * (y * z - x * w) * d[2]); } }
  return -low / tall;
}
for (const [name, change, most] of [['a person', sized(1), 0.006], ['a person of 5 cm', sized(0.03), 0.006], ['a person of 9 m', sized(5), 0.006], ['a toy on short legs, 40 cm', legs(0.45, 0.3), 0.014], ['a robot nearly all feet, 5 cm', legs(0.3, 0.04), 0.01], ['the same robot, 6 m', legs(0.3, 4.9), 0.01]]) { const s = sink(change); ok(s < most, `${name}: walking, its soles go ${(100 * s).toFixed(1)} % of its height into the ground`); }
{ let said = ''; try { const { m } = figure(sized(3), /Hand/), S = M.createState(m.character, flat); m.pose(M.step(S, m.character, { speed: 1 }, STYLE, flat, 1 / 60), S); } catch (e) { said = e.message; } ok(!said, 'arms that end in guns, with no hands: read, and walks' + (said && ': ' + said)); }

// a creature on six legs in the file's metres, as large as k says
function crawler(k, lift) {
  const N = [['Hips', null, [0, 0.5, -0.3]], ['Spine1', 'Hips', [0, 0.52, -0.05]], ['Chest', 'Spine1', [0, 0.52, 0.2]]]; [['Chest', 0.24, 0.40], ['Spine1', -0.02, 0.02], ['Hips', -0.28, -0.42]].forEach(([from, z, fz], i) => [['R', -1], ['L', 1]].forEach(([s, x]) => { const n = 'Leg' + s + (i + 1); N.push([n + '_1', from, [0.12 * x, 0.42, z]], [n + '_2', n + '_1', [0.235 * x, 0.31, (z + fz) / 2]], [n + '_3', n + '_2', [0.27 * x, 0.126, fz - 0.03]], [n + '_end', n + '_3', [0.27 * x, 0, fz]]); }));
  const id = {}, P = N.map((b, i) => { id[b[0]] = i; return b[2].map((x, e) => k * (x - (e === 1 ? lift || 0 : 0))); }), J = N.map((b, i) => ({ name: b[0], translation: P[i].map((x, e) => x - (b[1] ? P[id[b[1]]][e] : 0)) })); N.forEach((b, i) => { if (b[1]) (J[id[b[1]]].children = J[id[b[1]]].children || []).push(i); });
  const real = N.map((b, i) => i).filter((i) => !/_end$/.test(N[i][0])), pos = [], jo = [], we = [], ix = [], ibm = new Float32Array(16 * real.length); real.forEach((i, e) => { for (const d of [0, 5, 10, 15]) ibm[16 * e + d] = 1; for (let c = 0; c < 3; c++) { ibm[16 * e + 12 + c] = -P[i][c]; ix.push(pos.length / 3); pos.push(...P[i].map((x, q) => x + (q === c ? 0.01 * k : 0))); jo.push(e, 0, 0, 0); we.push(1, 0, 0, 0); } });
  const parts = [], views = [], acc = []; let size = 0; const put = (a, type, comp, count, more) => { const b = Buffer.from(a.buffer), fill = Buffer.alloc((4 - b.length % 4) % 4); views.push({ buffer: 0, byteOffset: size, byteLength: b.length }); parts.push(b, fill); size += b.length + fill.length; return acc.push(Object.assign({ bufferView: views.length - 1, componentType: comp, count, type }, more)) - 1; }, n = pos.length / 3, ends = (f) => [0, 1, 2].map((c) => f(...pos.filter((x, i) => i % 3 === c)));
  const prim = { attributes: { POSITION: put(Float32Array.from(pos), 'VEC3', 5126, n, { min: ends(Math.min), max: ends(Math.max) }), JOINTS_0: put(Uint8Array.from(jo), 'VEC4', 5121, n), WEIGHTS_0: put(Float32Array.from(we), 'VEC4', 5126, n) }, indices: put(Uint16Array.from(ix), 'SCALAR', 5123, ix.length) }, inv = put(ibm, 'MAT4', 5126, real.length);
  return Models.open(G.write({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, J.length] }], nodes: J.concat([{ name: 'Model', mesh: 0, skin: 0 }]), meshes: [{ primitives: [prim] }], skins: [{ joints: real, inverseBindMatrices: inv }], accessors: acc, bufferViews: views, buffers: [{ byteLength: size }] }, new Uint8Array(Buffer.concat(parts))));
}
{ const hips = (k) => { const m = crawler(k, 0.5), S = M.createState(m.character, flat); return m.pose(M.step(S, m.character, { speed: 0 }, STYLE, flat, Math.sqrt(k) / 120), S).t[m.bones.hips][1] / k; }, a = hips(1), b = hips(0.02); ok(Math.abs(a - b) < 0.005 && a > 0.3, `a creature made about its middle, not on the ground, stands on its legs at 1 cm as at half a metre (hips at ${(100 * b).toFixed(0)} and ${(100 * a).toFixed(0)} % of its length)`); }

// fifty at once, each with its own seed, pace and way to turn, at sixty and at thirty pictures a second
for (const [name, m] of [['robots of 30 cm', figure(sized(0.17)).m], ['robots of 5 cm', figure(sized(0.028)).m], ['crawlers of 10 cm', crawler(0.2)], ['crawlers of 1 cm', crawler(0.02)]]) for (const hz of [60, 30]) {
  const ch = m.character, dt = 1 / hz / Math.sqrt(m.scale), all = Array.from({ length: 50 }, (_, i) => { const S = M.createState(ch, flat); M.setSeed(S, i + 1); return { S, last: [], inp: { speed: m.creature ? (0.4 + 0.01 * i) * ch.vmax : 0.9 + 0.012 * i, steer: 0.4 * Math.sin(i) } }; }); let slide = 0, far = 0, lost = 0;
  for (let f = 0; f < 4 * hz; f++) for (const q of all) {
    const p = M.step(q.S, ch, q.inp, STYLE, flat, dt), mv = m.pose(p, q.S), landed = q.S.events.some((e) => e.type === 'step' || e.type === 'land'); q.S.events.length = 0; if (f === hz && q.S.creature) q.S.creature.over = 0;
    p.legs.forEach((l, e) => { const x = l.ball || l.ankle; if (!(Math.hypot(x[0] - q.S.px, x[2] - q.S.pz) < 3 * ch.L)) lost++; if (l.planted && q.last[e] && !landed && f > hz) slide = Math.max(slide, Math.hypot(x[0] - q.last[e][0], x[2] - q.last[e][2]) / ch.L); q.last[e] = l.planted ? x.slice() : null; }); if (mv.t.some((t) => !(Math.abs(t[0]) < 1e4))) lost++;
  }
  all.forEach((q) => { far = Math.max(far, (q.S.creature && q.S.creature.over || 0) / ch.L); });
  ok(!lost && slide < 0.02 && far < 0.03 && new Set(all.map((q) => q.S.phase.toFixed(4))).size > 45, `fifty ${name} at ${hz} pictures a second: ${lost ? lost + ' legs lost' : 'no leg lost'}, feet slide ${(100 * slide).toFixed(1)} % of a leg at most, no two in step`);
}

// a long step is the same as short ones, and what is done once is done once
{ const go = (hz, k) => { const ch = M.CHARACTERS.person, S = M.createState(ch, flat); let jumps = 0; for (let i = 0; i < 6 * hz; i++) for (let j = 0; j < k; j++) { M.step(S, ch, { speed: 1.4, steer: 0.3, jump: i === 2 * hz && !j }, STYLE, flat, 1 / hz / k); jumps += S.events.filter((e) => e.type === 'jump').length; S.events.length = 0; } return [S.px, S.pz, S.h, S.phase, jumps]; }, a = go(10, 1), b = go(10, 3); ok(a.every((x, i) => Math.abs(x - b[i]) < 1e-9) && a[4] === 1, `ten pictures a second: the same walk as with thirty steps, and one jump (${a[4]})`); }

// clips in the file: how long a walk takes goes with the root of the size
{ const bytes = Figure({ fine: 3 }), small = JSON.parse(JSON.stringify(G.read(bytes).json)); small.nodes.push({ name: 'Small', scale: [0.1, 0.1, 0.1], children: small.scenes[0].nodes.slice() }); small.scenes[0].nodes = [small.nodes.length - 1];
  const walk = (file) => { const m = Models.open(file), c = m.record(B, { frames: 12, fps: 12, clips: ['walk'] }), k = G.read(m.bake(c)); return [G.clipLength(k, 0), k.json.animations[0].extras.speed, c[0], m.scale]; }, a = walk(bytes), b = walk(G.write(small, G.read(bytes).bin));
  ok(Math.abs(b[0] / a[0] - Math.sqrt(0.1)) < 0.01 && Math.abs(b[1] / a[1] - Math.sqrt(0.1)) < 0.01 && Math.abs(a[0] * a[1] - a[2].duration * a[2].speed * a[3]) < 1e-3, `a walk written into a file: ${a[0].toFixed(2)} s at ${a[1].toFixed(2)} m/s for a person, ${b[0].toFixed(2)} s at ${b[1].toFixed(2)} m/s for one of 18 cm`); }

console.log(bad ? bad + ' FAILED' : 'sizes: all passed'); process.exit(bad ? 1 : 0);
