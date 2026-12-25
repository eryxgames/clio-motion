#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Recorded runs of what js/fall.js, rise.js, stumble.js and winged.js do, for the ports to be checked against.

   spec/falls.json describes each run; this plays them through the JavaScript reference and writes spec/falls/<id>.txt, a
   replay that needs no JSON reader. Its lines:
     # id character steps-a-second steps sample-every
     g ...                                            the ground, as in spec/body (tools/golden.js)
     s bounce stride arm lean step snap still life seed
     h                                                 the body's own surface is used (ch.hull, from the rig: js/bake.js)
     b front wide hip arm top                          a thick body: M.bulk
     t x z deep high wide yaw                          a thing that lies about (one line each)
     w x z radius friction                             a slippery place (one line each); 0.7 everywhere else
     n heed steady up way pace fetch                   how he goes about it: up -1 he stays down; way 0 as he lies, 1 sit, 2 knees
     c step call arguments                             20 knock  px py pz  where (0 chest, 1 head, 2 hips, 3 knees)  out  mass  steady  up (-1: no)  has-to to way pace fetch
                                                       21 rise   has-to to way pace fetch      22 wear  kind (0 none, 1 bat, 2 dragon, 3 feathers) span
                                                       23 take off      24 land
     i step <inputs>                                   as in spec/body
     p n v1 ... vn                                     what came of it: see line() below
     k rig n  a b  a b ...                             the live skeleton of that pose, as in spec/skeleton but the joints alone
     node tools/falls.js            write the files
     node tools/falls.js --check    play again and compare
     node tools/falls.js --firm     how much of a rounding error each run makes in the end: those above 1e-7 are no use to compare with */
const fs = require('fs'), path = require('path');
const M = require('../js/core.js'), R = require('../js/rig.js'), Tools = require('../js/tools.js')(M), B = require('../js/bake.js')(M, R), Fall = require('../js/fall.js')(M), Rise = require('../js/rise.js')(M), Stumble = require('../js/stumble.js')(M), Winged = require('../js/winged.js')(M, require('../js/wings.js')(M));
const dir = path.join(__dirname, '..', 'spec'), out = path.join(dir, 'falls'), golden = require('./golden.js');
const { ground, fmt17, fmt, inputLine3 } = golden, STYLE0 = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0, life: 0 };
const WAYS = ['', 'sit', 'knees'], KINDS = ['', 'bat', 'dragon', 'feathers'], AT = ['chest', 'head', 'hips', 'knees'], MODES = ['ground', 'fall', 'rise', 'soar'], EVENTS = ['knock', 'die', 'thud', 'rise', 'set', 'up', 'fetched', 'trip', 'slip', 'jump', 'beat', 'alight', 'fold', 'unfold', 'take'];
const PARTN = { hip: 0, back: 1, shoulder: 2, head: 3, elbow: 4, hand: 5, knee: 6, foot: 7, gun: 8 }, PROPN = { rifle: 0, pistol: 1, sword: 2, shield: 3, 'case': 4, trolley: 5, chaingun: 6, sidegun: 7, shotgun: 8, launcher: 9, flamer: 10, longsword: 11, katana: 12, hammer: 13, axe: 14, pickaxe: 15, shovel: 16 };

/* px pz h x y v t mode, root chest head u f side gaze; 1 hside hu cu if the pose has them (0 if not); rising; each arm:
   shoulder elbow hand, how much it is pressed on the ground; each leg: hip knee ankle ball heel toe planted; how many props, each:
   kind o muzzle grip up stow; 1 and the scabbard's mouth, way, up and end if he has one (0 if not); how many wings, each: its joints (arm, fingers) and two sums over its corners and their normals; the events so far, one number for each kind, and the
   sum of all they carried */
function line(S, two, tally, sum) {
  const p = S.pose, v = [S.px, S.pz, S.h, S.x, S.y, S.v, S.t, MODES.indexOf(S.mode)].concat(p.root, p.chest, p.head, p.u, p.f, p.side, p.gaze); if (p.hu) v.push(1, ...p.hside, ...p.hu, ...p.cu); else v.push(0); v.push(p.rising || 0);
  p.arms.forEach((a) => v.push(...a.shoulder, ...a.elbow, ...a.hand, a.press ? a.press.on : 0)); p.legs.forEach((l) => v.push(...l.hip, ...l.knee, ...l.ankle, ...l.ball, ...l.heel, ...l.toe, l.planted ? 1 : 0));
  v.push(p.props.length); p.props.forEach((w) => v.push(PROPN[w.kind], ...w.o, ...w.muzzle, ...w.grip, ...w.up, w.stow)); if (p.sheath) v.push(1, ...p.sheath.o, ...p.sheath.dir, ...p.sheath.up, ...p.sheath.end); else v.push(0);
  v.push(two ? 2 : 0); (two || []).forEach((w) => { w.joints.arm.forEach((q) => v.push(...q)); w.joints.fingers.forEach((f) => f.forEach((q) => v.push(...q))); let a = 0, b = 0; for (let i = 0; i < w.p.length; i++) { a += w.p[i] * ((i % 13) + 1); b += w.n[i] * ((i % 11) + 1); } v.push(a / w.p.length, b / w.p.length); });
  return v.concat(tally, [sum]);
}
function carried(e) { let s = 0; ['hard', 'share', 'over', 'last'].forEach((k) => { if (typeof e[k] === 'number') s += e[k]; }); if (e.pos) e.pos.forEach((x) => { s += x; }); if (e.type === 'thud' || e.type === 'set') s += PARTN[e.part]; if (e.type === 'trip' || e.type === 'slip') s += e.leg; return s; }
function joints(sk) { const v = []; sk.frames.forEach((f) => { v.push(f.o[0] + 0.7 * f.o[1] + 0.3 * f.o[2]); v.push(0.9 * f.x[0] + 0.5 * f.x[1] + 0.2 * f.x[2] + 0.4 * f.y[0] + f.y[1] + 0.6 * f.y[2] + 0.3 * f.z[0] + 0.8 * f.z[1] + 1.1 * f.z[2]); }); return v; }

function play(sc, eps) {
  const STYLE = Object.assign({}, STYLE0, sc.style || {}), ch = Object.assign({}, M.CHARACTERS[sc.character]), env = { terrain: ground(sc.ground) }, hz = sc.hz || 60, n = Math.round(sc.seconds * hz), every = sc.every || 10, L = [];
  if (sc.hull) ch.hull = B.hull(ch); if (sc.bulk) M.bulk(ch, sc.bulk); if (sc.things) env.things = sc.things.map((t) => ({ at: [t[0], t[1]], size: [t[2], t[3], t[4]], yaw: t[5] }));
  if (sc.wet) env.friction = (x, z) => { for (const w of sc.wet) { const a = x - w[0], b = z - w[1]; if (a * a + b * b < w[2] * w[2]) return w[3]; } return 0.7; };
  const S = M.createState(ch, env); if (sc.seed) M.setSeed(S, sc.seed); if (sc.x) S.px += eps || 0; if (eps) S.px += eps; const mi = sc.mind; if (mi) Stumble.mind(S, { heed: mi.heed, steady: mi.steady, up: mi.up, rise: { way: mi.way, pace: mi.pace, fetch: mi.fetch } });
  const gw = (sc.ground && sc.ground.waves) || [], wl = sc.ground && sc.ground.wall, so = sc.ground && sc.ground.steps, num = (a) => a.map(fmt17).join(' ');
  L.push(`# ${sc.id} ${sc.character} ${hz} ${n} ${every}`, 'g ' + gw.length + ' ' + num([].concat(...gw)) + (gw.length ? ' ' : '') + (wl ? '1 ' + num([wl.x, wl.h]) : '0 0 0') + ' 0 0' + (so ? ' 1 ' + num([so.x, so.rise, so.deep, so.n, so.top]) : ''));
  L.push('s ' + num([STYLE.bounce, STYLE.stride, STYLE.arm, STYLE.lean, STYLE.step, STYLE.snap, STYLE.still, STYLE.life, sc.seed || 0])); if (sc.hull) L.push('h'); if (sc.bulk) L.push('b ' + num([sc.bulk.front, sc.bulk.wide, sc.bulk.hip, sc.bulk.arm, sc.bulk.top]));
  (sc.things || []).forEach((t) => L.push('t ' + num(t))); (sc.wet || []).forEach((t) => L.push('w ' + num(t))); const rs = (o) => [o.to != null ? 1 : 0, o.to || 0, Math.max(WAYS.indexOf(o.way || ''), 0), o.pace || 1, o.fetch === false ? 0 : 1];
  if (mi) L.push('n ' + num([mi.heed || 0, mi.steady == null ? 1 : mi.steady, mi.up == null ? -1 : mi.up].concat(rs(mi).slice(2))));
  const inp = { speed: 0, armed: false }, script = sc.script.slice(), tally = EVENTS.map(() => 0), vals = []; let at = 0, last = null, sum = 0, two = null, sk = null;
  for (let i = 0; i < n; i++) {
    while (at < script.length && script[at][0] <= i / hz + 1e-9) {
      const e = script[at++], o = e[2] || {}; if (typeof e[1] !== 'string') { Object.assign(inp, e[1]); continue; }
      if (e[1] === 'knock') { const r = o.rise || {}; L.push('c ' + i + ' 20 ' + num([].concat(o.push, [AT.indexOf(o.at || 'chest'), o.out ? 1 : 0, o.mass || 0, o.steady == null ? 1 : o.steady, o.up == null ? -1 : o.up], rs(r)))); Fall.knock(S, ch, env, o); }
      if (e[1] === 'rise') { L.push('c ' + i + ' 21 ' + num(rs(o))); Rise.up(S, ch, env, o); } if (e[1] === 'wear') { L.push('c ' + i + ' 22 ' + num([KINDS.indexOf(o.kind || ''), o.span || 0])); Winged.wear(S, ch, o.kind ? o : null); }
      if (e[1] === 'takeOff') { L.push('c ' + i + ' 23'); Winged.takeOff(S, ch, env); } if (e[1] === 'land') { L.push('c ' + i + ' 24'); Winged.land(S, ch, env); }
    }
    const iv = inputLine3(inp); if (iv !== last) { L.push('i ' + i + ' ' + iv); last = iv; }
    M.step(S, ch, inp, STYLE, env, 1 / hz); if (S.wear) { S.lifeNow = STYLE.life; two = Winged.dress(S, ch, env, 1 / hz); } else two = null;
    S.events.forEach((e) => { const k = EVENTS.indexOf(e.type); if (k >= 0) { tally[k]++; sum += carried(e); } }); S.events.length = 0;
    if (i % every === every - 1) { const v = line(S, two, tally, sum); vals.push(v); L.push('p ' + v.length + ' ' + v.map(fmt).join(' ')); if (vals.length % 3 === 1) { sk = B.liveSkeleton(ch, S.pose, sk); const j = joints(sk); L.push('k ' + sk.rig.name + ' ' + sk.frames.length + ' ' + j.map(fmt).join(' ')); } }
  }
  return { text: L.join('\n') + '\n', vals, tally, mode: S.mode };
}
const runs = JSON.parse(fs.readFileSync(path.join(dir, 'falls.json'), 'utf8')).runs, check = process.argv.includes('--check'); let bad = 0, bytes = 0, samples = 0; if (!check) fs.mkdirSync(out, { recursive: true });
if (process.argv.includes('--firm')) { runs.forEach((sc) => { const a = play(sc), b = play(sc, 3e-14); let w = 0, at = 0; a.vals.forEach((v, i) => { const u = b.vals[i]; v.forEach((x, k) => { const d = u.length === v.length ? Math.abs(x - u[k]) / (1 + Math.abs(x)) : 9; if (d > w) { w = d; at = i; } }); }); console.log(`${w < 1e-7 ? 'ok   ' : 'LOOSE'} ${sc.id} ${w.toExponential(1)} at sample ${at} of ${a.vals.length}  ${a.mode}  ${EVENTS.map((e, k) => a.tally[k] ? e + ' ' + a.tally[k] : '').filter(Boolean).join(', ')}`); }); process.exit(0); }
runs.forEach((sc) => { const r = play(sc), f = path.join(out, sc.id + '.txt'); if (/ nan/.test(r.text)) { bad++; console.log(sc.id + ': a value is not a number'); } samples += r.vals.length; bytes += r.text.length; if (check) { if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== r.text) { bad++; console.log(sc.id + ': differs from the recorded run'); } } else fs.writeFileSync(f, r.text); });
console.log(`${check ? 'checked' : 'recorded'} ${runs.length} falls and flights, ${samples} poses, ${Math.round(bytes / 1024)} KB${bad ? ', ' + bad + ' wrong' : ''}`); process.exit(bad ? 1 : 0);
