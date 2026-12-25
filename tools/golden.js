#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Recorded runs: what a whole character does, step by step, for the ports to be checked against.

   spec/scenarios.json describes each run as data only: the character, the ground, and the inputs with the
   time each one starts.  This tool plays them through the JavaScript reference and writes spec/golden/<id>.txt:
     line 1    # id character steps-a-second
     others    time  mode  n  v1 ... vn      every number in the pose, keys in alphabetical order at every level

     node tools/golden.js            write the files
     node tools/golden.js --check    play again and compare with the files (exit 1 on a difference)
     node tools/golden.js --check --events    also list the events each run gave

   A run marked "stage": 2 uses only what the ground step reads (speed, crouch, steer, heading, dir, jump, hit,
   move, pounce).  For those, spec/ground/<id>.txt is written too, a replay that needs no JSON reader:
     # id character steps-a-second steps sample-every
     g nwaves [height kx kz phase]... wall x h  water level  and, if there are any, steps: 1 x rise deep n top
     i step  <19 input numbers>           the inputs from this step on (see inputLine below)
     p n v1 ... vn                        what the ground step left behind (see groundLine below)

   A run marked "stage": 2, 3 or 4 is written to spec/body/<id>.txt instead of spec/golden/, the same way
   (stage 4 runs also swim, fly, climb a ladder or a ledge: they have c lines, "c step call arguments", with call
   1 enterSwim, 2 leaveSwim, 3 enterFly, 4 leaveFly, 5 enterLadder, 6 leaveLadder, 7 grabLedge x y z, 8 place x z heading, 9 stand,
   and an l line for a ladder: x y0 spacing amp freq phase): i lines with every input (see inputLine3 below), and p lines with the
   whole pose (every number, keys in alphabetical order at every level) followed by how many of each event
   there have been so far (fire reload loaded throw grab putdown punch strike land jump hit drop bite pounce pinch
   sting ink grip top die mount dismount take place fall bump impact splash dart), and the sum of
   every number the events have carried (positions, velocities, which gun or hand), and the mode the body is in
   (0 ground, 1 ladder, 2 ragdoll, 3 swim, 4 fly, 5 ledge, 6 ride).

   The ground:  { "waves": [[height, kx, kz, phase], ...], "wall": { "x": 3, "h": 2.3 }, "steps": { "x": 3, "rise": 0.17, "deep": 0.29, "n": 10, "top": 1.5 } }
   steps: from x on, n steps of that rise, their treads that deep; top beyond the last edge, the same number the other way.
   height(x, z) = sum of height * sin(kx * x + kz * z + phase), plus h beyond the wall.  No waves: flat.
   "water": level puts a level water surface at that height (a fish with no water given is in water everywhere).
   For every third sample of a whole-body run, spec/skeleton/<id>.txt has what the live skeleton makes of that pose
   (B.liveSkeleton, B.liveParts, B.jointMove), boiled down so that the files stay small:
     k sample rig n  a b  a b ...  parts order shade move
   for each of the n joints, a = its place and b = its three axes, each weighed into one number (see skeletonLine);
   then the parts those joints carry, their draw order and shading seen from the side, and the joints' moves from
   the template pose, each as one number.

   A run with "style": { ... } is played with those style settings over the usual ones; its replay has an s line:
   bounce stride arm lean step snap still life, and the seed ("seed": a whole number, a person's own ways; 0: none); then, if any of them
   is given, weight, ease, the manner ("manner": 1 a man, 2 a woman, 3 a trained man, 4 a trained woman) and how much of it ("much").
   "load": { "mass": 80, "back": 20, "body": 10 } (what he weighs, a pack, armour) gives an o line with the three. "things": { "rifle": { ... } }
   gives an h line for each: which (0 rifle, 1 pistol, 2 sword, ...), then len body, grip, gripLow, 1 and fore (or 0 0 0), magA, magB, kick rise
   rounds reload seat, mass feed com, back pump wheel rate, butt eye near each - 30 numbers; and where it has barrels of its own ("bores": [[along, up, right], ...],
   "salvo": how many go off together), how many they are, their places, and the salvo.

   A run with a rider has "mount": the character ridden, and "mountScript": its own script.  The replay then has
   an m line (the mount's character), j lines (the mount's inputs, like i lines) and d lines (calls on the mount,
   like c lines); calls 10 mountUp and 11 dismount are the rider's.  Each step the mount is stepped first, then
   the rider; the p lines are the rider's.

   "near": [{ "a": [x, y, z], "b": [x, y, z], "r": 0.06, "give": 0.05 }, ...] gives an n line: how many things there are that a blade can meet, and nine numbers
   for each: a, b, r, give (-1: not said) and what it is (7: something). The input "near": "things" puts them before him.
   "foe": a character, "foeAt": [x, z, heading] and "foeScript" put somebody else there (an f line, and q lines with his inputs, like i lines). In each step the foe is
   stepped first. The input "near": "foe" gives a blade the other one's body to meet (M.shapes), and "parry": "seen" lets one ward off the other's blow as he sees it
   coming (M.coming, the last there was for as long as the input is given). What a blade meets is taken by the other one in the next step: 0.085 times its push.

   A script entry: [time, { input: value, ... }] changes inputs from that time on; an input named with a "!"
   in front is given for one step only ("!jump": true).  [time, "call", name, ...arguments] calls one of
   enterSwim, leaveSwim, enterFly, leaveFly, enterLadder, leaveLadder, grabLedge, place. */
const fs = require('fs'), path = require('path');
const M = require('../js/core.js'), R = require('../js/rig.js'), Tools = require('../js/tools.js')(M), B = require('../js/bake.js')(M, R);
const dir = path.join(__dirname, '..', 'spec'), out = path.join(dir, 'golden');
const STYLE0 = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, still: 0, life: 0, weight: 0, ease: 0 };
const MANNERN = { man: 1, woman: 2, 'trained man': 3, 'trained woman': 4 }, PROPN = ['rifle', 'pistol', 'sword', 'shield', 'case', 'trolley', 'chaingun', 'sidegun', 'shotgun', 'launcher', 'flamer', 'longsword', 'katana', 'hammer', 'axe', 'pickaxe', 'shovel'];
require('../js/ease.js')(M);

function ground(g) {
  g = g || {};
  const w = g.waves || [], wall = g.wall, st = g.steps;
  const count = function (d) { return d < 0 ? 0 : Math.min(Math.floor(d / st.deep) + 1, st.n); };
  return function (x, z) {
    let y = 0; z = z || 0;
    for (let i = 0; i < w.length; i++) y += w[i][0] * Math.sin(w[i][1] * x + w[i][2] * z + w[i][3]);
    return y + (wall && x > wall.x ? wall.h : 0) + (st ? st.rise * (count(x - st.x) - count(x - st.x - (st.n - 1) * st.deep - st.top)) : 0);
  };
}
// water: a level surface at the height given ("water": -0.2), or none
function waterOf(g) { return g && g.water != null ? function () { return g.water; } : null; }
function flat(v, acc) {
  if (typeof v === 'number') acc.push(v);
  else if (typeof v === 'boolean') acc.push(v ? 1 : 0);
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) flat(v[i], acc);
  else if (v && typeof v === 'object') Object.keys(v).sort().forEach(function (k) { flat(v[k], acc); });
  return acc;
}
function fmt17(x) { return Number(x).toPrecision(17).replace(/\.?0+$/, '').replace(/\.?0+e/, 'e'); }
/* The inputs the ground step reads, as numbers: speed crouch steer hasHeading heading dir jump (0, 1 a full one, or the part of one) hasHit hx hy hz
   hasMove mx mz hasPounce hasTarget tx ty tz */
function inputLine(inp) {
  const h = inp.hit && inp.hit.impulse, m = inp.move, pc = inp.pounce, t = pc && pc.target;
  return [inp.speed || 0, inp.crouch || 0, inp.steer || 0, inp.heading != null ? 1 : 0, inp.heading || 0, inp.dir || 0, inp.jump === true ? 1 : +inp.jump || 0,
    h ? 1 : 0, h ? h[0] : 0, h ? h[1] : 0, h ? h[2] || 0 : 0, m ? 1 : 0, m ? m[0] || 0 : 0, m ? m[1] || 0 : 0, pc ? 1 : 0, t ? 1 : 0, t ? t[0] : 0, t ? t[1] : 0, t ? t[2] || 0 : 0].map(fmt17).join(' ');
}
/* Everything a whole biped or mech reads: the 19 numbers of inputLine, then
   aim (0 none, 2 or 3 numbers given) ax ay az, fire, armed, kit (0 unsaid, 1 rifle, 2 pistols, 3 sword, 4 hands, 5 case, 6 trolley, 7 chaingun, 8 chainguns, 9 shotgun, 10 rpg, 11 flamer, 12 pistol, 13 longsword, 14 katana, 15 hammer, 16 axe, 17 pickaxe, 18 shovel), reload,
   throw (0, 1 no target, 2 target) tx ty tz, pickup, hasAt ax ay az, hasHeading heading, hasSize d h w, putdown, guard, block,
   punch (0, 1 jab, 2 cross, 3 hook), hasTarget tx ty tz, hasTrack tx ty tz, swing (0, 1 slash, 2 chop, 3 thrust, 4 backhand, 5 rise, 6 draw),
   then bite, pinch, sting and grab, each as (0, 1 no target, 2 target) tx ty tz, and ink,
   then hasDepth depth (swimming), hasHeight height (flying), climb, drop (hanging from a ledge),
   then die (0, 1 knocked down from straight ahead, 2 with the impulse given) ix iy iz,
   then take, ax ay az, hand (0 unsaid, 1 the right, 2 the left), item (0 unsaid, 1 mushroom, 2 teacup, 3 book, 4 apple), place, ax ay az,
   then dive (how far under the surface a swimmer wants to be, in metres) and dart (a fish's burst),
   then look, x y z (a point to look at without aiming at it), low (how far the muzzle points down with nothing to aim at) and what the crate
   that is picked up weighs (0: as a parcel does), a blow's pace (0: 1) and whether he goes on from it,
   then hasTarget and x y z of a blow, parry (0, 1 as given here, 2 as he sees it coming) at x y z, dir x y z, hasBlade x y z, by (0 unsaid, 1 the shield, 2 the sword),
   what a hit falls on (0 unsaid, 1 the shield, 2 the sword, 3 the body), and what is near (0 nothing, 1 the things of the n line, 2 the other one),
   then how a sword is held with both hands (0 unsaid, 1 in front, 2 high, 3 beside, 4 low; 5: a tool on the shoulder),
   then work with a tool (0, 1 at something before him, 2 at the place given) x y z, hasInto x y z (which way the tool goes into it), rate, hasHold x y z, hasDeep deep, hasTo x y z */
const KITN = { rifle: 1, pistols: 2, sword: 3, hands: 4, 'case': 5, trolley: 6, chaingun: 7, chainguns: 8, shotgun: 9, rpg: 10, flamer: 11, pistol: 12, longsword: 13, katana: 14, hammer: 15, axe: 16, pickaxe: 17, shovel: 18 }, STANCEN = { middle: 1, high: 2, beside: 3, low: 4, shoulder: 5 }, PUNCHN = { jab: 1, cross: 2, hook: 3 }, SWINGN = { slash: 1, chop: 2, thrust: 3, backhand: 4, rise: 5, draw: 6 };
const TALLY = ['fire', 'reload', 'loaded', 'throw', 'grab', 'putdown', 'punch', 'strike', 'land', 'jump', 'hit', 'drop', 'bite', 'pounce', 'pinch', 'sting', 'ink', 'grip', 'top', 'die', 'mount', 'dismount', 'take', 'place', 'fall', 'bump', 'impact', 'splash', 'dart', 'pump', 'met', 'scabbard', 'work'];
const ITEMN = { mushroom: 1, teacup: 2, book: 3, apple: 4 };
const MODES = ['ground', 'ladder', 'ragdoll', 'swim', 'fly', 'ledge', 'ride'], CALLS = ['', 'enterSwim', 'leaveSwim', 'enterFly', 'leaveFly', 'enterLadder', 'leaveLadder', 'grabLedge', 'place', 'stand', 'mountUp', 'dismount'];
// a ladder as data: rung k is at y0 + k * spacing + amp * sin(freq * k + phase), so the rungs can be uneven
function ladderOf(l) { return { x: l.x, y0: l.y0, spacing: l.spacing, rung: function (k) { return l.y0 + k * l.spacing + (l.amp || 0) * Math.sin((l.freq || 0) * k + (l.phase || 0)); } }; }
function inputLine3(inp) {
  const v3 = function (a) { return a ? [a[0], a[1], a[2] || 0] : [0, 0, 0]; };
  const aimed = function (x) { return [x ? (x.target ? 2 : 1) : 0].concat(v3(x && x.target)); };
  const a = inp.aim, th = inp.throw, pk = inp.pickup, pu = inp.punch, tr = inp.track, sw = inp.swing, sz = pk && pk.size, tk = inp.take, pl = inp.place, py = inp.parry, wk = inp.work;
  const v = [a ? a.length : 0].concat(v3(a), [inp.fire ? 1 : 0, inp.armed ? 1 : 0, KITN[inp.kit] || 0, inp.reload ? 1 : 0,
    th ? (th.target ? 2 : 1) : 0], v3(th && th.target), [pk ? 1 : 0, pk && pk.at ? 1 : 0], v3(pk && pk.at), [pk && pk.heading != null ? 1 : 0, pk && pk.heading || 0,
    sz ? 1 : 0, sz ? sz.d : 0, sz ? sz.h : 0, sz ? sz.w : 0, inp.putdown ? 1 : 0, inp.guard ? 1 : 0, inp.block ? 1 : 0,
    pu ? PUNCHN[pu.kind] || 1 : 0, pu && pu.target ? 1 : 0], v3(pu && pu.target), [tr ? 1 : 0], v3(tr), [sw ? SWINGN[sw.kind] || 1 : 0],
    aimed(inp.bite), aimed(inp.pinch), aimed(inp.sting), aimed(inp.grab), [inp.ink ? 1 : 0],
    [inp.depth === undefined ? 0 : 1, inp.depth || 0, inp.height === undefined ? 0 : 1, inp.height || 0, inp.climb ? 1 : 0, inp.drop ? 1 : 0],
    [inp.die ? (inp.die.impulse ? 2 : 1) : 0], v3(inp.die && inp.die.impulse),
    [tk ? 1 : 0], v3(tk && tk.at), [tk && (tk.hand === 0 || tk.hand === 1) ? tk.hand + 1 : 0, tk ? ITEMN[tk.item] || 0 : 0, pl ? 1 : 0], v3(pl && pl.at), [inp.dive || 0, inp.dart ? 1 : 0, inp.look ? 1 : 0], v3(inp.look), [inp.low || 0, pk && pk.mass || 0, sw && sw.pace || 0, sw && sw.go ? 1 : 0, sw && sw.target ? 1 : 0], v3(sw && sw.target), [py ? py === 'seen' ? 2 : 1 : 0], v3(py && py.at), v3(py && py.dir), [py && py.blade ? 1 : 0], v3(py && py.blade), [py ? { shield: 1, sword: 2 }[py.by] || 0 : 0, inp.hit ? { shield: 1, sword: 2, body: 3 }[inp.hit.on] || 0 : 0, inp.near === 'foe' ? 2 : inp.near ? 1 : 0, STANCEN[inp.stance] || 0],
    [wk ? wk === true ? 1 : 2 : 0], v3(wk && wk.at), [wk && wk.into ? 1 : 0], v3(wk && wk.into), [wk && wk.rate || 0, wk && wk.hold ? 1 : 0], v3(wk && wk.hold), [wk && wk.deep != null ? 1 : 0, wk && wk.deep || 0, wk && wk.to ? 1 : 0], v3(wk && wk.to));
  return inputLine(inp) + ' ' + v.map(fmt17).join(' ');
}
/* What the ground step leaves behind: px pz h x y v a phase om crouch run gal ground pitch-state reach-drop hop bank side,
   root (3) and pitch as drawn, landings and jumps so far, then for each leg: planted, hip, knee, ankle, ball,
   heel and toe if it has a foot, and the place it is stepping to if it is in the air.  Points are in the world. */
function groundLine(S, ch, lands, jumps) {
  const P = S.pose, v = [S.px, S.pz, S.h, S.x, S.y, S.v, S.a, S.phase, S.om, S.crouch, S.run, S.gal || 0, S.gRef.x, S.pitch.x, S.reachDrop, S.hop.x, S.bank.x, S.side.x]
    .concat(P.root, [P.pitch, lands, jumps]);
  P.legs.forEach(function (l, k) {
    v.push(l.planted ? 1 : 0); [].push.apply(v, l.hip.concat(l.knee, l.ankle, l.ball));
    if (ch.legs[k].foot) [].push.apply(v, l.heel.concat(l.toe));
    if (!l.planted) [].push.apply(v, l.target);
  });
  return v.length + ' ' + v.map(fmt).join(' ');
}
function fmt(x) { return Number.isFinite(x) ? Number(x.toPrecision(10)).toString() : 'nan'; }

/* The live skeleton of a pose as a few numbers. sk: B.liveSkeleton's answer. */
const SIDE = R.projector({ cx: 0, cy: 0, cz: 0, yaw: 0, pit: 0, ppm: 1, ox: 0, oy: 0 });
function skeletonLine(sk) {
  const v = [];
  sk.frames.forEach(function (f) {
    v.push(f.o[0] + 0.7 * f.o[1] + 0.3 * f.o[2]);
    v.push(0.9 * f.x[0] + 0.5 * f.x[1] + 0.2 * f.x[2] + 0.4 * f.y[0] + f.y[1] + 0.6 * f.y[2] + 0.3 * f.z[0] + 0.8 * f.z[1] + 1.1 * f.z[2]);
  });
  const parts = B.liveParts(sk); let p1 = 0, ok = 0, ol = 0, mv = 0;
  parts.forEach(function (q, i) { p1 += ((i % 7) + 1) * (q.a[0] + 0.7 * q.a[1] + 0.3 * q.a[2] + (q.b ? 0.5 * q.b[0] + 0.9 * q.b[1] + 0.4 * q.b[2] : 0)); });
  R.order(parts, SIDE);
  parts.forEach(function (q, i) { ok += q.k * ((i % 5) + 1); ol += q.lv * ((i % 3) + 1); });
  sk.frames.forEach(function (f, j) { B.jointMove(sk, j).forEach(function (x, e) { mv += x * ((e % 4) + 1); }); });
  return sk.rig.name + ' ' + sk.frames.length + ' ' + v.concat([p1 / parts.length, ok, ol, mv / sk.frames.length]).map(fmt).join(' ');
}

function play(sc) {
  const STYLE = Object.assign({}, STYLE0, sc.style || {});
  const own = sc.things || sc.load, ch = own ? Object.assign({}, M.CHARACTERS[sc.character], sc.things ? { things: JSON.parse(JSON.stringify(sc.things)) } : {}, sc.load ? { mass: sc.load.mass || 75, burden: { back: sc.load.back || 0, body: sc.load.body || 0 } } : {}) : M.CHARACTERS[sc.character], env = { terrain: ground(sc.ground) };
  if (own) Object.keys(M.KITS).forEach((k) => { const plain = M.CHARACTERS[sc.character]; if (M.kitFits(plain, k)) B.rigData(plain, { kit: k }); });      // (the rigs are those of the plain body, whatever this one carries)
  if (waterOf(sc.ground)) env.water = waterOf(sc.ground);
  if (sc.ladder) env.ladder = ladderOf(sc.ladder);
  const cmt = sc.mount ? M.CHARACTERS[sc.mount] : null, envM = { terrain: env.terrain }, Sm = cmt ? M.createState(cmt, envM) : null, inpM = { speed: 0 }, scriptM = (sc.mountScript || []).slice();
  let atM = 0, lastInM = null;
  const chF = sc.foe ? M.CHARACTERS[sc.foe] : null, envF = { terrain: env.terrain }, Sf = chF ? M.createState(chF, envF) : null, inpF = { speed: 0 }, scriptF = (sc.foeScript || []).slice(), rods = (sc.near || []).map(function (q) { return Object.assign({ what: 'thing' }, q); });
  let atF = 0, lastInF = null; const wards = [null, null], blow = [null, null];      // what each of the two sees coming; what he has been struck by
  // the inputs of one of the two, with what he sees and what stands before him
  function facing(o, k, other, chO) {
    if (o.near || o.parry) o = Object.assign({}, o); if (o.near) o.near = o.near === 'foe' ? other.pose ? M.shapes(chO, other.pose, 'foe') : null : rods;
    if (o.parry === 'seen') { const c = M.coming(other); if (c) wards[k] = { at: c.at.slice(), dir: c.dir.slice(), blade: c.blade.slice() }; o.parry = wards[k]; } else wards[k] = null;
    if (blow[k]) { o = Object.assign({}, o, { hit: blow[k] }); blow[k] = null; } return o;
  }
  function struck(S, k) { S.events.forEach(function (e) { if (e.type === 'met' && e.who === 'foe') blow[k] = { impulse: e.dir.map(function (x) { return 0.085 * e.push * x; }), on: e.what === 'shield' || e.what === 'sword' ? e.what : 'body' }; }); }
  if (cmt) env.mount = { S: Sm, ch: cmt };
  const S = M.createState(ch, env); if (sc.seed) M.setSeed(S, sc.seed); if (sc.manner) M.manner(S, sc.manner, sc.much);
  const hz = sc.hz || 60, dt = 1 / hz, every = sc.every || 10, n = Math.round(sc.seconds * hz);
  const inp = { speed: 0 }, script = sc.script.slice(), lines = ['# ' + sc.id + ' ' + sc.character + ' ' + hz];
  let at = 0, lastIn = null, lands = 0, jumps = 0;
  const G2 = sc.stage === 2 ? [] : null, gw = (sc.ground && sc.ground.waves) || [], wl = sc.ground && sc.ground.wall;
  const waterText = sc.ground && sc.ground.water != null ? ' 1 ' + fmt17(sc.ground.water) : ' 0 0', so = sc.ground && sc.ground.steps, stepsText = so ? ' 1 ' + [so.x, so.rise, so.deep, so.n, so.top].map(fmt17).join(' ') : '';
  if (G2) {
    G2.push('# ' + sc.id + ' ' + sc.character + ' ' + hz + ' ' + n + ' ' + every);
    G2.push('g ' + gw.length + ' ' + [].concat.apply([], gw).map(fmt17).join(' ') + (gw.length ? ' ' : '') + (wl ? '1 ' + fmt17(wl.x) + ' ' + fmt17(wl.h) : '0 0 0') + waterText + stepsText);
  }
  play.ground = G2;
  // a whole-body replay for every run that stays on the ground (no calls into other modes)
  const whole = sc.stage === 2 || sc.stage === 3 || sc.stage === 4;
  const B3 = whole ? ['# ' + sc.id + ' ' + sc.character + ' ' + hz + ' ' + n + ' ' + every, G2 ? G2[1] : 'g ' + gw.length + ' ' + [].concat.apply([], gw).map(fmt17).join(' ') + (gw.length ? ' ' : '') + (wl ? '1 ' + fmt17(wl.x) + ' ' + fmt17(wl.h) : '0 0 0') + waterText + stepsText] : null;
  if (B3 && sc.ladder) B3.push('l ' + [sc.ladder.x, sc.ladder.y0, sc.ladder.spacing, sc.ladder.amp || 0, sc.ladder.freq || 0, sc.ladder.phase || 0].map(fmt17).join(' '));
  if (B3 && cmt) B3.push('m ' + sc.mount);
  if (B3 && chF) { M.place(Sf, chF, envF, sc.foeAt[0], sc.foeAt[1], sc.foeAt[2]); B3.push('f ' + sc.foe + ' ' + sc.foeAt.map(fmt17).join(' ')); }
  if (B3 && rods.length) B3.push('n ' + [rods.length].concat([].concat.apply([], rods.map(function (q) { return q.a.concat(q.b, [q.r, q.give == null ? -1 : q.give, 7]); }))).map(fmt17).join(' '));
  if (B3 && (sc.style || sc.seed || sc.manner)) B3.push('s ' + [STYLE.bounce, STYLE.stride, STYLE.arm, STYLE.lean, STYLE.step, STYLE.snap, STYLE.still, STYLE.life, sc.seed || 0].concat(STYLE.weight || STYLE.ease || sc.manner ? [STYLE.weight, STYLE.ease, MANNERN[sc.manner] || 0, sc.much == null ? 1 : sc.much] : []).map(fmt17).join(' '));
  if (B3 && sc.load) B3.push('o ' + [ch.mass, ch.burden.back, ch.burden.body].map(fmt17).join(' '));
  if (B3) PROPN.forEach(function (k, i) { if (sc.things && sc.things[k]) { const D = M.thing(ch, k); B3.push('h ' + [i, D.len, D.body].concat(D.grip, D.gripLow, D.fore ? [1].concat(D.fore) : [0, 0, 0], D.magA, D.magB, [D.kick, D.rise, D.rounds, D.reload, D.seat, D.mass, D.feed || 0], D.com, [D.back || 0, D.pump || 0, D.wheel || 0, D.rate || 0, D.butt || 0, D.eye || 0, D.near || 0, D.each || 0], D.bores ? [D.bores.length].concat([].concat.apply([], D.bores), [D.salvo || 1]) : []).map(fmt17).join(' ')); } });
  const tally = TALLY.map(function () { return 0; });
  let lastIn3 = null, evsum = 0;
  play.body = B3;
  const K3 = whole ? ['# ' + sc.id + ' ' + sc.character] : null; let skPrev = null, nSample = 0;
  play.skeleton = K3;
  const seen = play.events = [];
  for (let i = 0; i < n; i++) {
    const t = i * dt, once = [], onceM = [];
    while (cmt && atM < scriptM.length && scriptM[atM][0] <= t + 1e-9) {
      const e = scriptM[atM++];
      if (e[1] === 'call') { M[e[2]].apply(null, [Sm, cmt, envM].concat(e.slice(3))); B3.push('d ' + i + ' ' + CALLS.indexOf(e[2]) + ' ' + [].concat.apply([], e.slice(3)).map(fmt17).join(' ')); }
      else Object.keys(e[1]).forEach(function (k) { if (k[0] === '!') { inpM[k.slice(1)] = e[1][k]; onceM.push(k.slice(1)); } else inpM[k] = e[1][k]; });
    }
    while (at < script.length && script[at][0] <= t + 1e-9) {
      const e = script[at++];
      if (e[1] === 'call') {
        if (e[2] === 'mountUp') M.mountUp(S, ch, env, env.mount); else M[e[2]].apply(null, [S, ch, env].concat(e.slice(3)));
        if (B3) B3.push('c ' + i + ' ' + CALLS.indexOf(e[2]) + ' ' + [].concat.apply([], e.slice(3)).map(fmt17).join(' '));
      }
      else Object.keys(e[1]).forEach(function (k) { if (k[0] === '!') { inp[k.slice(1)] = e[1][k]; once.push(k.slice(1)); } else inp[k] = e[1][k]; });
    }
    if (B3) { const iv3 = inputLine3(inp); if (iv3 !== lastIn3) { B3.push('i ' + i + ' ' + iv3); lastIn3 = iv3; } }
    if (G2) { const iv = inputLine(inp); if (iv !== lastIn) { G2.push('i ' + i + ' ' + iv); lastIn = iv; } }
    if (cmt) {
      const ivm = inputLine3(inpM); if (ivm !== lastInM) { B3.push('j ' + i + ' ' + ivm); lastInM = ivm; }
      M.step(Sm, cmt, inpM, STYLE, envM, dt); Sm.events.length = 0; onceM.forEach(function (k) { delete inpM[k]; });
    }
    if (chF) {
      const onceF = []; while (atF < scriptF.length && scriptF[atF][0] <= t + 1e-9) { const e = scriptF[atF++]; Object.keys(e[1]).forEach(function (k) { if (k[0] === '!') { inpF[k.slice(1)] = e[1][k]; onceF.push(k.slice(1)); } else inpF[k] = e[1][k]; }); }
      const ivf = inputLine3(inpF); if (ivf !== lastInF) { B3.push('q ' + i + ' ' + ivf); lastInF = ivf; }
      M.step(Sf, chF, facing(inpF, 1, S, ch), STYLE, envF, dt); struck(Sf, 0); Sf.events.length = 0; onceF.forEach(function (k) { delete inpF[k]; });
    }
    M.step(S, ch, chF || rods.length ? facing(inp, 0, Sf, chF) : inp, STYLE, env, dt); if (chF) struck(S, 1);
    S.events.forEach(function (e) { if (e.type === 'land') lands++; else if (e.type === 'jump') jumps++; });
    S.events.forEach(function (e) { const k = TALLY.indexOf(e.type); if (k >= 0) tally[k]++; flat(e, []).forEach(function (x) { evsum += x; }); });
    S.events.forEach(function (e) { seen.push(e.type); });
    S.events.length = 0;
    once.forEach(function (k) { delete inp[k]; });
    if (G2 && i % every === every - 1) G2.push('p ' + groundLine(S, ch, lands, jumps));
    if (B3 && i % every === every - 1) {
      const v3 = flat(S.pose, []).concat(tally, [evsum, MODES.indexOf(S.mode)]); B3.push('p ' + v3.length + ' ' + v3.map(fmt).join(' '));
      if (nSample % 3 === 0) { skPrev = B.liveSkeleton(ch, S.pose, skPrev); K3.push('k ' + nSample + ' ' + skeletonLine(skPrev)); }
      nSample++;
    }
    if (i % every === every - 1) { const v = flat(S.pose, []); lines.push(fmt((i + 1) * dt) + ' ' + S.mode + ' ' + v.length + ' ' + v.map(fmt).join(' ')); }
  }
  return lines.join('\n') + '\n';
}

module.exports = { ground: ground, fmt17: fmt17, fmt: fmt, inputLine3: inputLine3 };      // for tools/falls.js
if (require.main === module) main();
function main() {
const scenarios = JSON.parse(fs.readFileSync(path.join(dir, 'scenarios.json'), 'utf8')).scenarios, check = process.argv.indexOf('--check') >= 0;
let bad = 0, samples = 0, bytes = 0, grounds = 0, bodies = 0;
if (!check) fs.mkdirSync(out, { recursive: true });
scenarios.forEach(function (sc) {
  const text = play(sc), file = path.join(out, sc.id + '.txt');
  if (process.argv.indexOf('--events') >= 0) console.log(sc.id + ': ' + play.events.join(' '));
  if (/ nan/.test(text)) { bad++; console.log(sc.id + ': a pose value is not a number'); }
  samples += text.split('\n').length - 2; bytes += text.length;
  if (play.ground) {
    const gt = play.ground.join('\n') + '\n', gf = path.join(dir, 'ground', sc.id + '.txt'); grounds++;
    if (/ nan/.test(gt)) { bad++; console.log(sc.id + ': a ground value is not a number'); }
    if (check) { if (!fs.existsSync(gf) || fs.readFileSync(gf, 'utf8') !== gt) { bad++; console.log(sc.id + ': ground replay differs from the recorded one'); } }
    else { fs.mkdirSync(path.join(dir, 'ground'), { recursive: true }); fs.writeFileSync(gf, gt); }
  }
  if (play.body) {
    const bt = play.body.join('\n') + '\n', bf = path.join(dir, 'body', sc.id + '.txt'); bodies++;
    if (/ nan/.test(bt)) { bad++; console.log(sc.id + ': a body value is not a number'); }
    if (check) { if (!fs.existsSync(bf) || fs.readFileSync(bf, 'utf8') !== bt) { bad++; console.log(sc.id + ': body replay differs from the recorded one'); } }
    else { fs.mkdirSync(path.join(dir, 'body'), { recursive: true }); fs.writeFileSync(bf, bt); }
  }
  if (play.skeleton) {
    const kt = play.skeleton.join('\n') + '\n', kf = path.join(dir, 'skeleton', sc.id + '.txt');
    if (/ nan/.test(kt)) { bad++; console.log(sc.id + ': a skeleton value is not a number'); }
    if (check) { if (!fs.existsSync(kf) || fs.readFileSync(kf, 'utf8') !== kt) { bad++; console.log(sc.id + ': skeleton differs from the recorded one'); } }
    else { fs.mkdirSync(path.join(dir, 'skeleton'), { recursive: true }); fs.writeFileSync(kf, kt); }
  }
  if (play.body) return;                                    // the whole-body replay holds the same poses
  if (check) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { bad++; console.log(sc.id + ': differs from the recorded run'); } }
  else fs.writeFileSync(file, text);
});
/* Clips: spec/clips.txt has every clip of every character (and of each of the soldier's kits), as the baker records
   it with eight poses to a cycle. One line a clip:
     c character kit|- name poses loops seconds speed travel rise  then one number for each pose
   where a pose's number is the sum of its values, each times (its place in the pose mod 11) + 1, over how many. */
const clipLines = [];
let nClips = 0, nClipPoses = 0;
Object.keys(M.CHARACTERS).forEach(function (id) {
  const ch = M.CHARACTERS[id];
  (B.kitsKept(ch)).forEach(function (kit) {
    B.recordAll(ch, { frames: 8, kit: kit === ch.mount.kit ? null : kit }).forEach(function (c) {
      const nums = c.frames.map(function (p) { const v = flat(p, []); let s = 0; v.forEach(function (x, i) { s += x * ((i % 11) + 1); }); return s / v.length; });
      clipLines.push('c ' + id + ' ' + (kit && kit !== ch.mount.kit ? kit : '-') + ' ' + c.name + ' ' + c.frames.length + ' ' + (c.loop ? 1 : 0) + ' '
        + [c.duration, c.speed, c.travel, c.rise].concat(nums).map(fmt).join(' '));
      nClips++; nClipPoses += c.frames.length;
    });
  });
});
{
  const ct = clipLines.join('\n') + '\n', cf = path.join(dir, 'clips.txt');
  if (/ nan/.test(ct)) { bad++; console.log('clips: a value is not a number'); }
  if (check) { if (!fs.existsSync(cf) || fs.readFileSync(cf, 'utf8') !== ct) { bad++; console.log('clips differ from the recorded ones'); } }
  else fs.writeFileSync(cf, ct);
  console.log((check ? 'checked ' : 'recorded ') + nClips + ' clips, ' + nClipPoses + ' poses');
}
console.log((check ? 'checked ' : 'recorded ') + scenarios.length + ' runs, ' + samples + ' poses, ' + Math.round(bytes / 1024) + ' KB, ' + grounds + ' ground replays, ' + bodies + ' body replays' + (bad ? ', ' + bad + ' wrong' : ''));
process.exit(bad ? 1 : 0);
}
