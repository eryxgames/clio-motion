// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
(function () {
  'use strict';
  var M = MotionCore, Tools = ClioTools(M), R = GaitRig, B = GaitBake(M, R), G = M.G, Winged = ClioWinged(M, ClioWings(M)), Ease = ClioEase(M);
  function $(id) { return document.getElementById(id); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  var PRESETS = {
    neutral: { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, fps: 0 },
    heavy: { bounce: 1.5, stride: 0.84, arm: 0.6, lean: 1.5, step: 0.8, snap: 0.62, fps: 0 },
    sneak: { bounce: 0.25, stride: 0.78, arm: 0.35, lean: 1.7, step: 1.7, snap: 0.1, fps: 0, crouch: 0.5 },
    cartoon: { bounce: 2.2, stride: 1.2, arm: 1.9, lean: 0.6, step: 2.0, snap: 0.9, fps: 12 }
  };
  var LIMB_NAMES = ['Hand R', 'Hand L', 'Foot R', 'Foot L'];

  var boot = (window.claude && window.claude.hot && window.claude.hot.data) || {};
  var set = {
    ch: boot.ch || 'soldier', speed: boot.speed != null ? boot.speed : 1.4, crouch: boot.crouch || 0, terrain: boot.terrain || 'rough',
    ladder: false, armed: boot.armed !== false, view: boot.view || 'side', fps: boot.fps || 0, overlays: boot.overlays !== false,
    preset: boot.preset || 'neutral', style: boot.style || { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 }, who: boot.who || 7, manner: boot.manner || '',
    paused: false, slow: false, down: false, steer: 0, heading: null, dir: 0, stance: '', work: true, shoulder: false, kit: M.KITS[boot.kit] ? boot.kit : 'rifle', joints: boot.joints !== false
  };
  if (!M.CHARACTERS[set.ch]) set.ch = 'soldier';
  if (set.style.life == null) set.style.life = 1; if (set.style.ease == null) set.style.ease = 1; if (set.style.weight == null) set.style.weight = 1;
  if (window.claude && window.claude.hot && window.claude.hot.snapshot) {
    window.claude.hot.snapshot(function () {
      return { ch: set.ch, speed: set.speed, crouch: set.crouch, terrain: set.terrain, armed: set.armed, kit: set.kit, view: set.view, fps: set.fps, overlays: set.overlays, preset: set.preset, style: set.style, who: set.who, gen: gen };
    });
  }

  // ------------------------------------------------------------- world
  var ch, env, S, yOff = 0, pose = null, footprints = [], trail = [], xf = null, held = null, keep = {};
  var cam = { y: 0, z: 0, look: 1, yaw: 0, pit: 0, fx: 0 }, aimScreen = null, firing = false, fireOnce = false, jumpOnce = false, dieOnce = null, hitOnce = null, reloadOnce = false, ladFrame = null, lastK = -1, simTick = 0;
  var rider = null, riderArmed = false;                          // a soldier on the back of the character on stage
  var IMG = { soldier: {}, mech: {}, quad: {}, hyena: {}, horse: {}, raptor: {}, scorpion: {}, octopus: {}, fish: {}, shark: {}, eel: {}, snake: {}, worm: {}, blob: {}, mantis: {}, wasp: {}, dragon: {}, spider: {}, person: {}, technician: {}, scientist: {}, hazmat: {}, woman: {}, gunner: {}, commando: {} };
  // Who a person is: what is worn other than the character's own, colours by name other than its own, build and height.
  var gen = { wear: {}, colors: {}, build: 1, height: null };
  if (boot.gen && typeof boot.gen === 'object') { gen.wear = boot.gen.wear || {}; gen.colors = boot.gen.colors || {}; gen.build = +boot.gen.build || 1; gen.height = +boot.gen.height || null; }
  var MAN = 1.70, HEIGHT = { woman: 1.61 };                        // metres to the top of the head: the body is one size; a height is a scale
  function civilNow() { return !!(ch && ch.mount && ch.mount.civil); }
  function heightNow() { return civilNow() ? (gen.height || HEIGHT[ch.id] || MAN) : MAN; }
  function look(more) {                                             // what the rig is asked for, for the person on stage
    if (!civilNow()) return more;
    var o = { wear: gen.wear, colors: gen.colors, build: gen.build }, k; if (more) for (k in more) o[k] = more[k];
    return o;
  }      // image parts per character and slot
  // things in the world that the actions deal with, and the two-character fight
  var wall = null, blocks = [], baseTerrain = null, climbOnce = false, dropOnce = false, swingOnce = null, blockHeld = false, camView = 2, pounceOnce = null, stingOnce = null, inkOnce = false, swimDown = false, inks = [], grenades = [], sparks = [], crateObj = null, cratePending = null, wantPick = false, wantPut = false, throwOnce = null, guardOn = false, punchOnce = null;
  var FT = typeof GaitFight !== 'undefined' ? GaitFight : null, FN = typeof GaitFence !== 'undefined' ? GaitFence : null, F = null, say = { text: '', t: 9 }, lastAim = null;
  var TEAM = [{ name: 'Orange', col: '#e2711d', pal: null }, { name: 'Blue', col: '#3d7cc0', pal: R.PAL.soldier2 }];
  function partsOf(id) { var o = IMG[id], k; for (k in o) return o; return null; }

  function makeTerrain(kind, L) {
    var base;
    if (kind === 'flat') base = function () { return 0; };
    else if (kind === 'rough') base = function (x) { return L * (0.10 * Math.sin(x / (1.9 * L)) + 0.05 * Math.sin(x / (0.73 * L) + 1.3)); };
    else if (kind === 'course') base = function (x) { return course ? courseY(x) : 0; };
    else if (kind === 'water') {
      // a pond, sized by the leg: a bank, a slope down to water over the head, a bottom, a slope up, a bank; then again. The water stands at 0
      var pk = Math.max(L / 0.92, 0.6), pd = Math.max(2.7 * pk, 2.6);
      base = function (x) { var xm = x / pk; xm = xm - Math.floor(xm / 44) * 44; var q = xm < 5 ? 0 : xm < 14 ? (xm - 5) / 9 : xm < 30 ? 1 : xm < 39 ? (39 - xm) / 9 : 0; return 0.28 * pk - (pd + 0.28 * pk) * q * q * (3 - 2 * q) + 0.06 * pk * q * Math.sin(1.7 * xm); };
    }
    else base = function (x) { var k = ((Math.floor(x / (1.3 * L)) % 8) + 8) % 8; return L * 0.17 * [0, 1, 2, 3, 3, 2, 1, 0][k]; };
    return function (x) { return base(x) + yOff; };
  }

  /* ------------------------------------------------------------------------------------------- the course
     A stretch of a game's level, a lap long: things to take from the ground, a table, a shelf and a branch, steps,
     a gap, a drop, a wall to catch the edge of, a long drop, and stairs back up. Everything is sized by the body's
     own leg. A runner can be left to do it alone; the panel measures what the body does on the way. */
  var course = null, pilotOn = true, takeOnce = false;
  var wasFish = false;
  function buildCourse() {
    if (!ch.jumpH) return null;
    var k = ch.L / 0.92, bip = ch.kind === 'biped', vrun = Math.min(0.72 * ch.vmax, 2.3 * Math.sqrt(G * ch.L)), air = 2 * Math.sqrt(2 * ch.jumpH * ch.L / G);
    var gap = Math.min(2.2 * k, 0.62 * vrun * air), pit = bip ? 1.7 * k : 0.45 * k, wallH = bip ? 1.9 * k : 0.4 * k, deep = bip ? 3.3 * k : 1.8 * k, st = [], i;
    st.push([11 * k, 0.3 * k], [12.2 * k, 0.3 * k], [15 * k, -pit], [15 * k + gap, pit], [20 * k, -1.6 * k], [24 * k, 0.4 * k], [27 * k, wallH], [31 * k, -deep]);
    for (i = 0; i < 8; i++) st.push([(34 + i) * k, 0.25 * k]);
    var C = { k: k, bip: bip, P: 46 * k, steps: st, vrun: vrun, gapAt: 15 * k, gapW: gap, wallAt: 27 * k, lap: 0, lapT: 0, lastLap: 0, laps: 0, i: 0, sent: -1, hang: 0, things: [], acts: [],
      air: null, lastAir: null, acc: 0, py: null, pv: null, slide: 0, feet: [], impact: null, impactT: 9, reach: null, missed: 0, note: '' };
    return C;
  }
  function courseY(x) {
    var C = course, xm = x - Math.floor(x / C.P) * C.P, y = 0, i;
    for (i = 0; i < C.steps.length; i++) if (xm > C.steps[i][0]) y += C.steps[i][1];
    return y;
  }
  // the furniture of one lap, and what the runner does with it
  function courseLap(lap) {
    var C = course, k = C.k, X = lap * C.P, T = [], A = [];
    C.lap = lap; C.i = 0; C.sent = -1; C.things = T; C.acts = A;
    C.table = { x: X + 5.6 * k, y: 0.72 * k }; C.shelf = { x: X + 7.9 * k, y: 1.76 * k }; C.stool = { x: X + 10.04 * k, y: 0.45 * k }; C.tree = { x: X + 9.9 * k, y: 2.22 * k }; C.ped = { x: X + 44 * k, y: 1.0 * k };
    if (!C.bip) return;
    T.push({ item: 'mushroom', at: [X + 3.0 * k, 0.04 * k, 0.12 * k], held: false }, { item: 'teacup', at: [C.table.x, C.table.y + 0.04 * k, -0.10 * k], held: false },
      { item: 'book', at: [C.shelf.x, C.shelf.y + 0.04 * k, 0.05 * k], held: false }, { item: 'apple', at: [C.tree.x, C.tree.y, 0], held: false });
    A.push({ take: 0, stand: T[0].at[0] - 0.42 * k },
      { put: [C.table.x, C.table.y + 0.04 * k, 0.16 * k], stand: C.table.x - 0.50 * k }, { take: 1, stand: C.table.x - 0.50 * k },
      { put: [C.shelf.x, C.shelf.y + 0.04 * k, -0.14 * k], stand: C.shelf.x - 0.28 * k }, { take: 2, stand: C.shelf.x - 0.28 * k },
      { put: [C.stool.x, C.stool.y + 0.03 * k, 0.26 * k], stand: C.tree.x - 0.30 * k }, { take: 3, stand: C.tree.x - 0.30 * k },
      { put: [C.ped.x, C.ped.y + 0.03 * k, 0], stand: C.ped.x - 0.45 * k });
  }
  function nearThing(reach) {                                      // the nearest thing lying ahead, within reach
    var best = null, bd = reach, i, t, d;
    for (i = 0; i < course.things.length; i++) { t = course.things[i]; d = t.at[0] - S.px; if (!t.held && !t.gone && d > -0.1 * course.k && d < bd) { bd = d; best = t; } }
    return best;
  }
  function coursePilot(inp, dt) {
    var C = course, k = C.k, lap = Math.floor(S.px / C.P);
    C.lapT += dt;
    if (lap !== C.lap) { if (lap > C.lap) { C.lastLap = C.lapT; C.laps++; } C.lapT = 0; courseLap(lap); }
    var quiet = S.mode === 'ground' && S.standing && !S.act && !S.jump && S.stun <= 0;
    if (!pilotOn) {
      // by hand: E takes the nearest thing in reach, or puts down what is held just ahead
      if (takeOnce && quiet && C.bip) {
        if (S.item) inp.place = { at: [S.px + 0.42 * k, placeHeight(S.px + 0.42 * k), 0.1 * k] };
        else { var t = nearThing(0.75 * k); if (t) { inp.take = { at: t.at, item: t.item }; C.want = t; } }
      }
      takeOnce = false;
      return;
    }
    takeOnce = false;
    inp.heading = 0; inp.steer = 0; inp.dir = 0; inp.crouch = 0; inp.aim = null; inp.fire = false; inp.guard = false;
    var a = C.acts[C.i], speed = C.vrun;
    while (a && S.px > a.stand + 0.35 * k && C.sent < 0) { C.missed++; a = C.acts[++C.i]; }      // run past: let it be
    if (a) {
      var dist = a.stand - S.px;
      if (dist > 0.02 * k) speed = Math.min(C.vrun, Math.max(0.3 * Math.sqrt(k), Math.sqrt(2 * 0.3 * G * dist)));
      else {
        speed = 0;
        if (quiet && C.sent < 0) {
          if (a.put) { if (S.item) inp.place = { at: a.put }; else C.i++; }
          else { var th = C.things[a.take]; inp.take = { at: th.at, item: th.item }; C.want = th; }
          if (inp.take || inp.place) C.sent = S.t;
        } else if (C.sent >= 0 && quiet && S.t - C.sent > 0.3) { C.sent = -1; C.missed++; C.i++; }      // it came back with nothing
      }
    }
    inp.speed = speed;
    // jumps: off the edge of the gap, and at the wall
    if (S.mode === 'ground' && !S.jump && speed > 0 && S.v > 0.5 * C.vrun) {
      var X = C.lap * C.P, dg = X + C.gapAt - S.px, dw = X + C.wallAt - S.px, lead = S.v * 0.34;
      if (dg > 0 && dg < lead + 0.30 * k) inp.jump = true;
      if (C.bip && dw > 0 && dw < lead + 0.75 * k) inp.jump = true;
    }
    if (S.mode === 'ledge') { C.hang += dt; if (C.hang > 0.35) inp.climb = true; } else C.hang = 0;
  }
  function placeHeight(x) {                                        // what is there to put a thing on, at x: the table, the shelf, the stool, the stand - or the ground
    var C = course, k = C.k, spots = [C.table, C.shelf, C.stool, C.ped], i;
    for (i = 0; i < spots.length; i++) if (Math.abs(spots[i].x - x) < 0.3 * k) return env.terrain(x) + spots[i].y + 0.04 * k;
    return env.terrain(x) + 0.04 * k;
  }
  function courseEvent(e) {
    var C = course, d3 = function (a, b) { return Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2)); };
    if (e.type === 'take' || e.type === 'place') {
      var ac = S.act || {}, hand = pose.arms[e.hand].hand;
      C.reach = { what: e.type, off: d3(hand, e.pos), c: ac.c || 0, th: ac.th || 0, rise: ac.rise || 0, hop: ac.hop || 0, h: e.pos[1] - S.gRef.x };
      if (e.type === 'take' && C.want) { C.want.held = true; C.held = C.want; C.want = null; }
      if (e.type === 'place' && C.held) { C.held.held = false; C.held.at = e.pos.slice(); C.held = null; }
      if (pilotOn && C.sent >= 0) { C.sent = -1; C.i++; }
    } else if (e.type === 'drop' && C.held) { C.held.held = false; C.held.at = [e.pos[0], env.terrain(e.pos[0]) + 0.04 * C.k, e.pos[2]]; C.held = null; }
    else if (e.type === 'impact') { C.impact = { v: e.v, drop: e.drop, hard: e.hard, g: 0 }; C.impactT = 0; }
    else if (e.type === 'bump' && C.bip && e.over > 0.6 * C.k && e.over < 2.3 * C.k && S.mode === 'ground') {      // an edge within reach of the hands, and too high to step onto: caught
      xf = { from: pose, t: 0, dur: 0.25 }; M.grabLedge(S, ch, env, [e.x, e.y, e.z]); }
  }
  function courseMeasure(dt) {
    var C = course, J = S.jump, y = pose.root[1], i;
    if (J && J.stage === 'air') {
      if (!C.air) C.air = { t0: S.t, y0: J.y, vy0: J.vy, x0: S.px, dev: 0, top: J.y, fell: !!J.fell };
      else { var tt = S.t - C.air.t0; C.air.dev = Math.max(C.air.dev, Math.abs(J.y - (C.air.y0 + C.air.vy0 * tt - 0.5 * G * tt * tt))); C.air.top = Math.max(C.air.top, J.y); }
    } else if (C.air) { C.lastAir = { dev: C.air.dev, len: S.px - C.air.x0, time: S.t - C.air.t0, rise: C.air.top - C.air.y0, fell: C.air.fell }; C.air = null; }
    // the hips' vertical acceleration, as a second difference; the largest of the last couple of seconds
    C.acc *= Math.exp(-dt / 2);
    if (C.py != null && S.mode === 'ground') { var v = (y - C.py) / dt; if (C.pv != null) { var g = Math.abs(v - C.pv) / dt / G; C.acc = Math.max(C.acc, g); if (C.impact && C.impactT < 0.35) C.impact.g = Math.max(C.impact.g, g); } C.pv = v; } else C.pv = null;
    C.py = y; C.impactT += dt;
    // how far a planted foot moves while it is planted
    C.slide *= Math.exp(-dt / 2);
    for (i = 0; i < pose.legs.length; i++) {
      var l = pose.legs[i], f = C.feet[i];
      if (l.planted && S.mode === 'ground' && !(J && J.stage === 'air')) {
        if (f) C.slide = Math.max(C.slide, Math.sqrt(Math.pow(l.ball[0] - f[0], 2) + Math.pow(l.ball[2] - f[2], 2)));
        else C.feet[i] = [l.ball[0], l.ball[1], l.ball[2]];
      } else C.feet[i] = null;
    }
  }

  function reset(keepSpeed) {
    ch = M.CHARACTERS[set.ch]; yOff = 0;
    if (ch.mount.type === 'held' && !M.kitFits(ch, set.kit)) set.kit = ch.mount.kit;       // a soldier's kits are not a person's
    wall = null; baseTerrain = makeTerrain(set.terrain, ch.L);
    if (set.terrain === 'course' && !ch.jumpH) set.terrain = 'steps';      // only for bodies that can leave the ground
    if (ch.fish) set.terrain = 'water';                                    // and a fish is nowhere else
    course = set.terrain === 'course' ? buildCourse() : null; if (course) courseLap(0);
    baseTerrain = makeTerrain(set.terrain, ch.L);
    blocks = [];
    env = { terrain: function (x, z) { var y = baseTerrain(x, z), i; for (i = 0; i < blocks.length; i++) if (x > blocks[i].x && x <= blocks[i].x1) y += blocks[i].h; return y; }, ladder: null,
      water: set.terrain === 'water' ? function () { return yOff; } : null };
    S = M.createState(ch, env); M.setSeed(S, set.who); if (ch.human) M.manner(S, set.manner); rider = null; riderArmed = false;
    if (ch.fish) { M.place(S, ch, env, 22 * Math.max(ch.L / 0.92, 0.6), 0, 0); set.crouch = 0.45; }      // in the middle of the pond, half-way down
    else if (wasFish) set.crouch = 0;
    wasFish = !!ch.fish;
    footprints = []; trail = []; xf = null; held = null; lastK = -1; set.ladder = false; set.down = false; set.steer = 0; set.heading = null; set.dir = 0; ladFrame = null; keep = {};
    grenades = []; sparks = []; inks = []; swimDown = false; crateObj = null; cratePending = null; wantPick = false; wantPut = false; throwOnce = null; guardOn = false; punchOnce = null; F = null;
    cam.y = S.gRef.x; cam.z = 0; cam.look = 1;
    crowdBuild();
    if (!keepSpeed) set.speed = B.walkSpeed(ch);
    set.speed = clamp(set.speed, 0, ch.vmax);
    pose = null; clearStrip();
    for (var i = 0; i < (course ? 2 : 360); i++) simStep(1 / 120);   // start mid-stride, not from a standstill (the course is begun from its beginning)
    syncUI(); syncSlots();
  }

  function aimWorld() {
    if (!aimScreen) return null;
    var P = projParams();
    var X = (aimScreen[0] - P.ox) / P.ppm, Yup = (P.oy - aimScreen[1]) / P.ppm;
    if (set.view !== 'side' && P.pit > 0.12) {
      // three-quarter view: the pointer picks a spot on a level plane at chest height, so it can be off to either side
      var yA = S.y + 0.3 * ch.L, D = clamp(((yA - P.cy) * Math.cos(P.pit) - Yup) / Math.sin(P.pit), -6 * ch.L, 6 * ch.L);
      return [P.cx + X * Math.cos(P.yaw) - D * Math.sin(P.yaw), yA, P.cz + X * Math.sin(P.yaw) + D * Math.cos(P.yaw)];
    }
    var dx = X / Math.cos(P.yaw), dy = (Yup - dx * Math.sin(P.yaw) * Math.sin(P.pit)) / Math.cos(P.pit);
    return [P.cx + dx, P.cy + dy, P.cz];          // side view: a point in the vertical plane through the body
  }

  // grenades in flight, the crate when nobody holds it, and short-lived marks (a pop, a landed punch)
  function worldStep(dt) {
    var i, g;
    for (i = grenades.length - 1; i >= 0; i--) {
      g = grenades[i]; g.t += dt;
      if (g.pop) { g.pop += dt; if (g.pop > 0.55) grenades.splice(i, 1); continue; }
      g.v[1] -= G * dt; g.p[0] += g.v[0] * dt; g.p[1] += g.v[1] * dt; g.p[2] += g.v[2] * dt;
      var gy = env.terrain(g.p[0]) + 0.036;
      if (g.p[1] < gy) {
        g.p[1] = gy;
        if (g.v[1] < -0.5) { g.v[1] *= -0.3; g.v[0] *= 0.5; g.v[2] *= 0.5; } else { g.v[1] = 0; g.v[0] *= Math.exp(-dt * 6); g.v[2] *= Math.exp(-dt * 6); }
      }
      if (g.t > 2.3) {
        // a harmless pop; anyone standing close is shoved away from it
        g.pop = 1e-6;
        var dx = S.px - g.p[0], dz = S.pz - g.p[2], d = Math.sqrt(dx * dx + dz * dz);
        if (!F && d < 2.4 && S.mode === 'ground') hitOnce = { impulse: [1.5 * dx / (d || 1), 0, 1.5 * dz / (d || 1)] };
      }
    }
    for (i = sparks.length - 1; i >= 0; i--) { sparks[i].t += dt; if (sparks[i].t > 0.22) sparks.splice(i, 1); }
    if (crateObj && crateObj.fall) {
      crateObj.vy -= G * dt; crateObj.pos[1] += crateObj.vy * dt;
      var cy = env.terrain(crateObj.pos[0]) + M.CRATE.h / 2;
      if (crateObj.pos[1] <= cy) { crateObj.pos[1] = cy; crateObj.fall = false; }
    }
    say.t += dt;
  }

  var TEXT = { jab: 'a jab', cross: 'a cross', hook: 'a hook', slash: 'a slash', backhand: 'a backhand', chop: 'a chop', thrust: 'a thrust', rise: 'a cut from below', draw: 'a cut from the scabbard' };
  // what he fights with, if it is a blade
  function blade(k) { var q = M.KITS[k || S.kit]; return q && q.blade ? M.BLADES[q.blade] : null; }
  function fightStep(dt) {
    var before = [F.fighters[0].S.pose, F.fighters[1].S.pose], mx = 0, mz = 0, my = 1e9;
    F.style = set.style;
    (F.wait ? FN : FT).step(F, dt);
    F.fighters.forEach(function (f, k) {
      f.events.forEach(function (e) {
        if (e.type === 'land') { e.who = k; footprints.push(e); if (footprints.length > 24) footprints.shift(); }
        if (e.type === 'getup') { f.xf = { from: before[k], t: 0, dur: 0.6 }; say.text = TEAM[k].name + ' gets up'; say.t = 0; }
      });
      f.events.length = 0;
      if (f.xf) { f.xf.t += dt / f.xf.dur; if (f.xf.t >= 1) f.xf = null; }
      mx += f.S.px / 2; mz += f.S.pz / 2; my = Math.min(my, f.S.mode === 'ground' ? f.S.gRef.x : env.terrain(f.S.px));
    });
    while (F.log.length) {
      var e = F.log.shift(), me = TEAM[e.by].name, op = TEAM[1 - e.by].name;
      if (e.type !== 'miss') sparks.push({ p: e.pos || e.at, t: 0, kind: e.type === 'ward' ? 'block' : e.type });
      if (e.type === 'hit') { say.text = me + ': ' + TEXT[e.kind] + ' to the ' + e.where; say.t = 0; }
      else if (e.type === 'block') { say.text = op + ' blocks ' + TEXT[e.kind]; say.t = 0; }
      else if (e.type === 'ward') { say.text = me + (e.on === 'sword' ? ' parries ' : ' takes on the shield ') + TEXT[e.kind]; say.t = 0; }
      else if (e.type === 'down') { say.text = op + ' is down'; say.t = -1.2; }
    }
    pose = F.fighters[0].S.pose;
    var ck = 1 - Math.exp(-dt * 4);
    cam.y += (my - cam.y) * ck; cam.z += (mz - cam.z) * ck; cam.fx += (mx - cam.fx) * ck;
    worldStep(dt);
  }

  // ------------------------------------------------------------------ many at once
  /* The same body many times over, moved in one of two ways. "Each stepped whole": every one has its own state and
     is stepped like the one on stage. "One stride shared": one body is stepped through a stride once and its parts
     kept as plain numbers at 24 moments; every other body is drawn from those, at the moment its own distance
     covered puts it in the stride - so its feet stay where they were put down - at its own pace, size and start.
     The readings time the two: the stepping, the making of drawable parts from a pose, and the drawing. */
  var crowd = null, crowdSet = { n: 0, mode: 'whole', near: 0, far: 0 }, crowdT = { step: 0, pose: 0, draw: 0 };
  function hash(k, j) { var x = Math.sin(k * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); }
  function crowdSpeed() { return Math.max(set.speed, 0.15 * ch.vmax); }
  function crowdCycle(v) {
    // one body walked on level ground until it is in its stride, then one stride of it kept
    var e2 = { terrain: function () { return 0; }, ladder: null, water: null }, Sl = M.createState(ch, e2), i, frames = [], last = 0, x0 = 0, on = false, tpl = null, pz;
    var inp = { speed: v, heading: 0 }, sty = {}, q; for (q in set.style) sty[q] = set.style[q]; sty.life = 0;      // one stride for everybody: it has to close
    for (i = 0; i < 120 * 4; i++) { M.step(Sl, ch, inp, sty, e2, DT); Sl.events.length = 0; }
    last = Sl.phase;
    for (i = 0; i < 1500 && frames.length < 600; i++) {
      var po = M.step(Sl, ch, inp, sty, e2, DT), wrapped = Sl.phase < last - 0.5; Sl.events.length = 0; last = Sl.phase;
      if (wrapped && on) break;
      if (wrapped) { on = true; x0 = Sl.px; }
      if (!on && i < 700) continue;
      if (!on) { on = true; x0 = Sl.px; }      // (a body with no stride to speak of: any stretch will do)
      var pr = R.buildPrims(po, ch, look({ flash: false })), fl = new Float32Array(pr.length * 6), k;
      if (!tpl) tpl = pr; else if (pr.length !== tpl.length) continue;
      for (k = 0; k < pr.length; k++) { var qa = pr[k].a, qb = pr[k].b || pr[k].a; fl[6 * k] = qa[0] - Sl.px; fl[6 * k + 1] = qa[1]; fl[6 * k + 2] = qa[2] - Sl.pz; fl[6 * k + 3] = qb[0] - Sl.px; fl[6 * k + 4] = qb[1]; fl[6 * k + 5] = qb[2] - Sl.pz; }
      frames.push(fl);
    }
    var K = Math.min(24, frames.length), keys = [];
    for (i = 0; i < K; i++) keys.push(frames[Math.floor(i * frames.length / K)]);
    return { keys: keys, tpl: tpl, stride: Math.max(Sl.px - x0, 1e-3), v: v, bytes: K * tpl.length * 24 };
  }
  // how near they may come and how far from the next: what was asked, but no nearer than the body is large
  function crowdRoom() { var hw = 0.3 * ch.L, i; for (i = 0; i < ch.legs.length; i++) hw = Math.max(hw, Math.abs(ch.legs[i].rest[1]), 0.8 * Math.abs(ch.legs[i].rest[0])); var least = Math.max(2 * hw + 0.12 * Math.max(ch.L, 0.5), 0.45), near = Math.max(crowdSet.near || 1.35 * least + 0.25, least); return { least: least, near: near, far: Math.max(crowdSet.far || 1.8 * near, near) }; }
  function crowdBuild() {
    crowd = null;
    if (!crowdSet.n || F) return;
    // a field without ends, three times as long as it is wide, and the one on stage among them (js/group.js)
    var n = crowdSet.n, k, W = crowdRoom(), d = 0.5 * (W.near + W.far), Lx = Math.sqrt(3 * n * d * d), g = ClioGroup.places({ n: n + 1, min: W.near, max: W.far, shape: 'box', lap: Lx, seed: 7 }), me = 0; g.at.forEach(function (p, i) { if (Math.hypot(p[0], p[1] - (g.box[2] + g.box[3]) / 2) < Math.hypot(g.at[me][0], g.at[me][1] - (g.box[2] + g.box[3]) / 2)) me = i; }); var at = g.at.filter(function (p, i) { return i !== me; }).map(function (p) { return [p[0] - g.at[me][0], p[1] - g.at[me][1]]; });
    crowd = { n: at.length, mode: crowdSet.mode, bodies: [], Lx: Lx, v: crowdSpeed(), cyc: null, ch: ch.id, t: 0, room: W }; n = at.length;
    if (crowd.mode === 'shared') crowd.cyc = crowdCycle(crowd.v);
    for (k = 0; k < n; k++) {
      // each quickens and slackens in his own time, by less than would bring him too near to anybody
      var b = { x: S.px + at[k][0], z: S.pz + at[k][1], own: at[k][0], w: 0.18 + 0.22 * hash(k, 3), p: 6.28 * hash(k, 1), drift: 0.12 * (W.far - W.near), size: 0.93 + 0.14 * hash(k, 4), off: hash(k, 5), dist: 0, S: null, prims: null };
      if (crowd.mode === 'whole') { b.S = M.createState(ch, env); M.setSeed(b.S, k + 1); M.place(b.S, ch, env, b.x, b.z, 0); }
      else b.prims = crowd.cyc.tpl.map(function (q) { var o = {}, key; for (key in q) o[key] = q[key]; o.a = [0, 0, 0]; if (q.b) o.b = [0, 0, 0]; o.r0 = q.r; return o; });
      crowd.bodies.push(b);
    }
  }
  function crowdStep(dt) {
    if (crowd.ch !== ch.id) { crowdBuild(); if (!crowd) return; }
    var t0 = performance.now(), i, b, v = crowdSpeed(), half = 0.5 * crowd.Lx; crowd.t += dt; if (crowd.v0 == null) crowd.v0 = S.px; crowd.v0 += v * dt; if (Math.abs(v - set.speed) < 0.01) crowd.v0 += (S.px - crowd.v0) * Math.min(1, 1.5 * dt);      // (where the middle of the field has got to: beside the one on stage, if he walks too)
    for (i = 0; i < crowd.n; i++) {
      b = crowd.bodies[i];
      var to = crowd.v0 + b.own + b.drift * Math.sin(b.w * crowd.t + b.p), off = to - b.x; off -= crowd.Lx * Math.round(off / crowd.Lx); var go = Math.max(0.6 * v, Math.min(1.4 * v, v + b.drift * b.w * Math.cos(b.w * crowd.t + b.p) + 0.6 * off));
      if (b.S) { M.step(b.S, ch, { speed: go, heading: Math.max(-0.3, Math.min(0.3, 0.5 * (b.z - b.S.pz))) }, set.style, env, dt); b.S.events.length = 0; b.x = b.S.px; }
      else { b.x += go * dt; b.dist += go * dt; }
    }
    crowdT.step += ((performance.now() - t0) * 1000 / crowd.n - crowdT.step) * 0.05;
    // one that has fallen out of the field comes in again at the other end
    for (i = 0; i < crowd.n; i++) {
      b = crowd.bodies[i];
      if (Math.abs(b.x - S.px) <= half) continue;
      b.x += b.x < S.px ? crowd.Lx : -crowd.Lx;
      if (b.S) M.place(b.S, ch, env, b.x, b.z, 0);
    }
  }
  function crowdLists(proj) {
    var t0 = performance.now(), out = [], i, k, b, pr, cyc = crowd.cyc;
    for (i = 0; i < crowd.n; i++) {
      b = crowd.bodies[i];
      if (b.S) { if (!b.S.pose) continue; pr = R.buildPrims(b.S.pose, ch, look({ flash: false })); pr.depth = proj(b.S.pose.root)[2]; }
      else {
        // where it is in the stride, by the ground it has covered; the two kept moments either side of that, mixed
        var K = cyc.keys.length, ph = (b.off + b.dist / (cyc.stride * b.size)) % 1 * K, i0 = Math.floor(ph) % K, i1 = (i0 + 1) % K, t = ph - Math.floor(ph), A = cyc.keys[i0], B2 = cyc.keys[i1], f = b.size, gy = env.terrain(b.x, b.z);
        pr = b.prims;
        for (k = 0; k < pr.length; k++) {
          var q = pr[k], o = 6 * k;
          q.a[0] = b.x + f * (A[o] + (B2[o] - A[o]) * t); q.a[1] = gy + f * (A[o + 1] + (B2[o + 1] - A[o + 1]) * t); q.a[2] = b.z + f * (A[o + 2] + (B2[o + 2] - A[o + 2]) * t);
          if (q.b) { q.b[0] = b.x + f * (A[o + 3] + (B2[o + 3] - A[o + 3]) * t); q.b[1] = gy + f * (A[o + 4] + (B2[o + 4] - A[o + 4]) * t); q.b[2] = b.z + f * (A[o + 5] + (B2[o + 5] - A[o + 5]) * t); }
          q.r = q.r0 * f; if (q.on) q.on = q.a;
        }
        pr.depth = proj([b.x, gy + ch.rootHeight, b.z])[2];
      }
      out.push(pr);
    }
    crowdT.pose += ((performance.now() - t0) * 1000 / crowd.n - crowdT.pose) * 0.1;
    return out;
  }
  function crowdReadings() {
    $('kN').textContent = crowd ? crowd.n + 1 : 1;
    if (!crowd) { ['kStep', 'kPose', 'kDraw', 'kCap', 'kKept'].forEach(function (id2) { $(id2).textContent = '–'; }); return; }
    var us = function (x) { return x >= 10 ? x.toFixed(0) + ' µs' : x.toFixed(2) + ' µs'; };
    $('kStep').textContent = crowdT.step < 0.01 ? 'under 0.01 \u00b5s' : us(crowdT.step); $('kPose').textContent = us(crowdT.pose); $('kDraw').textContent = crowdT.draw.toFixed(1) + ' ms';
    $('kCap').textContent = Math.round(1e6 / 60 / Math.max(crowdT.step + crowdT.pose, 1e-3)).toLocaleString('en-US');
    $('kKept').textContent = crowd.cyc ? crowd.cyc.keys.length + ' moments, ' + (crowd.cyc.bytes / 1024).toFixed(0) + ' kB' : 'a state each';
  }

  // what he works on, as plain as he is: a board with a nail, a log on a block, a heap
  function workPrims(out, a) {
    var p = a.p.at, i = a.p.into, k = ch.L / 0.92, wood = '#a87b4a', bark = '#6b5442', iron = '#c3c9cf', earth = '#6b5139', hc = Math.cos(S.h), hs = Math.sin(S.h); function at(f, u, s) { return [p[0] + (hc * f - hs * s) * k, p[1] + u * k, p[2] + (hs * f + hc * s) * k]; } function put(A, B, r, col, ly) { out.push({ a: A, b: B, r: r * k, col: col, g: 'work', ly: ly == null ? 2.6 : ly, sh: 2 }); }
    if (a.tool === 'hammer') { put(at(0, 0, 0), at(0, -0.05, 0), 0.006, iron, 2.7); put(at(-0.14, -0.09, 0), at(0.16, -0.09, 0), 0.035, wood); } else if (a.tool === 'axe') { if (a.stage !== 2) put(at(0, -0.09, 0), at(0, -0.24, 0), 0.085, wood, 2.65); put(at(0, -0.50, 0), [p[0], p[1] - 0.72 * k + 0.17 * k, p[2]], 0.17, bark); }
    else if (a.tool === 'shovel') { put(at(-0.05, -0.02, 0), at(0.22, -0.02, 0), 0.09, earth, 0.2); } else put(at(-0.06, -0.03, 0), at(0.08, -0.03, 0), 0.05, earth, 0.2);
  }
  function simStep(dt) {
    if (F) { fightStep(dt); return; }
    var busy = wantPick || wantPut;
    var tool = (M.KITS[set.kit] || {}).tool, works = tool && set.work && !busy && S.kit === set.kit; if (works && set.speed > 0.05) works = false;
    if (!set.armed && blade() && blade().cuts.draw && (firing || fireOnce) && S.draw.q <= 0 && freeHands()) { set.armed = true; swingOnce = { kind: 'draw' }; syncUI(); }      // (out of the scabbard, and that is the blow)
    var inp = { speed: busy ? 0 : set.speed, crouch: set.crouch, aim: aimWorld(), fire: firing || fireOnce, armed: set.armed, kit: set.kit, reload: reloadOnce, jump: jumpOnce, die: dieOnce, hit: hitOnce,
      steer: set.steer, heading: set.steer ? null : set.heading, dir: set.dir * Math.PI / 180, climb: climbOnce || (S.mode === 'ledge' && jumpOnce), drop: dropOnce, guard: guardOn, punch: punchOnce, throw: throwOnce,
      stance: blade() && blade().two ? set.stance : tool && set.shoulder ? 'shoulder' : null, work: works || null,
      swing: swingOnce || (blade() && set.armed && (firing || fireOnce) ? { kind: S.act && S.act.name === 'swing' && S.act.kind !== 'backhand' ? 'backhand' : 'slash' } : null), block: S.kit === 'sword' && blockHeld,
      bite: (ch.beast || ((ch.fish || ch.worm || ch.blob) && fireOnce)) && (firing || fireOnce) && !(rider && riderArmed) ? { target: aimWorld() } : null, pounce: pounceOnce,
      pinch: ch.arthro && ch.arthro.claw && (firing || fireOnce) ? { target: aimWorld() } : null,
      sting: stingOnce || (ch.arthro && !ch.arthro.claw && (firing || fireOnce) ? { target: aimWorld() } : null),
      grab: ch.octo && (firing || fireOnce) ? { target: aimWorld() } : null, ink: inkOnce, depth: ch.fish ? (env.water ? Math.max(0, env.water(S.px, S.pz) - env.terrain(S.px, S.pz)) : 6 * ch.L) * (0.08 + 0.84 * (1 - set.crouch)) : swimDown ? 0.3 : 0.4 + 1.6 * (1 - set.crouch),
      dive: 2.2 * set.crouch * ch.L / 0.92, dart: !!ch.fish && (jumpOnce || !!pounceOnce),
      height: ch.fly ? (swimDown ? ch.fly.low : ch.fly.low + (1 - set.crouch) * (1.6 * ch.fly.height - ch.fly.low)) : undefined };
    var quiet = S.mode === 'ground' && S.standing && !S.act && !S.jump;
    if (wantPick && quiet && !S.carry && crateObj && !crateObj.fall) inp.pickup = { at: crateObj.pos, heading: crateObj.heading };
    if (wantPut && quiet && S.carry) inp.putdown = true;
    if (course) coursePilot(inp, dt);
    // a fish left to itself turns back before the bank
    if (ch.fish && env.water && !set.steer) { var fa = 3.5 * ch.L + 0.8 * S.v, fd = env.water(S.px, S.pz) - env.terrain(S.px + Math.cos(S.h) * fa, S.pz + Math.sin(S.h) * fa); if (fd < 4 * ch.fish.deep * ch.L && S.stats && S.stats.gait !== 'Stranded') { set.heading = Math.abs(S.h) < 1.57 ? Math.PI : 0; inp.heading = set.heading; } }
    pose = M.step(S, ch, inp, set.style, env, dt);
    if (sails()) { S.lifeNow = set.style.life; Winged.dress(S, ch, env, dt); }
    if (crowd) crowdStep(dt);
    if (rider) {
      // the rider is stepped after its mount, with the mount handed to it
      var rin = { aim: aimWorld(), armed: riderArmed, fire: riderArmed && (firing || fireOnce), kit: 'rifle', die: inp.die, hit: inp.hit };
      M.step(rider.S, rider.ch, rin, set.style, { terrain: env.terrain, mount: { S: S, ch: ch } }, dt);
      rider.S.events.length = 0;
    }
    fireOnce = false; jumpOnce = false; dieOnce = null; hitOnce = null; reloadOnce = false; throwOnce = null; punchOnce = null; pounceOnce = null; stingOnce = null; inkOnce = false; swingOnce = null; climbOnce = false; dropOnce = false;
    // a wall ahead: on reaching it the soldier takes hold of the top and hangs; Space (or the button again) climbs up
    if (wall && !wall.done && S.mode === 'ground' && S.px > wall.x - 0.40 && S.px < wall.x) { xf = { from: pose, t: 0, dur: 0.3 }; M.grabLedge(S, ch, env, [wall.x, baseTerrain(wall.x) + wall.h, S.pz]); wall.done = true; set.speed = 0; syncUI(); }
    // the wall is a block with a far end: it stays where it is, and is walked (or fallen) off like any edge
    if (wall && wall.done && S.mode === 'ground' && S.px > wall.x1 + 0.5) { wall = null; syncUI(); }
    for (var i = 0; i < S.events.length; i++) {
      var e = S.events[i];
      if (e.type === 'land') { footprints.push(e); if (footprints.length > 18) footprints.shift(); }
      else if (e.type === 'ink') { for (var ik = 0; ik < 7; ik++) inks.push({ p: [e.pos[0] + 0.1 * Math.sin(ik * 2.4), e.pos[1] + 0.08 * Math.cos(ik * 1.7), e.pos[2] + 0.1 * Math.cos(ik * 2.9)], v: [e.dir[0] * (0.5 + 0.12 * ik), 0.1 * Math.sin(ik * 1.3), e.dir[2] * (0.5 + 0.12 * ik)], t: 0, r: 0.12 + 0.03 * (ik % 3) }); }
      else if (e.type === 'throw') grenades.push({ p: e.pos.slice(), v: e.vel.slice(), t: 0, pop: 0 });
      else if (e.type === 'putdown') cratePending = { pos: e.pos.slice(), heading: e.heading, vy: 0, fall: false };
      else if (e.type === 'drop' && !(course && course.held)) { crateObj = { pos: e.pos.slice(), heading: e.heading, vy: 0, fall: true }; cratePending = null; }
      if (course) courseEvent(e);
    }
    S.events.length = 0;
    if (course) courseMeasure(dt);
    // an octopus asked to crawl again first sinks to the bottom, then puts its arms down
    if (swimDown && S.mode === 'fly' && S.y - env.terrain(S.px) < ch.fly.low * 1.12) { xf = { from: pose, t: 0, dur: 0.5 }; M.leaveFly(S, ch, env); swimDown = false; set.speed = Math.min(set.speed, B.walkSpeed(ch)); syncUI(); }
    if (swimDown && S.mode === 'swim' && S.y - env.terrain(S.px) < 0.42) { xf = { from: pose, t: 0, dur: 0.5 }; M.leaveSwim(S, ch, env); swimDown = false; syncUI(); }
    for (var iq = inks.length - 1; iq >= 0; iq--) { var nk = inks[iq]; nk.t += dt; nk.p[0] += nk.v[0] * dt; nk.p[1] += nk.v[1] * dt; nk.p[2] += nk.v[2] * dt; nk.v[0] *= Math.exp(-dt * 1.8); nk.v[2] *= Math.exp(-dt * 1.8); if (nk.t > 3) inks.splice(iq, 1); }
    // the core draws the crate from the moment it is reached for until the hands are off it again
    if (S.carry) { if (crateObj && !crateObj.fall) crateObj = null; wantPick = false; }
    else if (cratePending) { crateObj = cratePending; cratePending = null; }
    if (wantPut && (!S.carry || (S.act && S.act.name === 'putdown'))) wantPut = false;
    if ((wantPick || wantPut) && S.mode !== 'ground') { wantPick = false; wantPut = false; }
    worldStep(dt);
    if ((simTick++ & 1) === 0) { trail.push([S.px, S.y, S.pz]); if (trail.length > 170) trail.shift(); }
    if (xf) { xf.t += dt / xf.dur; if (xf.t >= 1) xf = null; }
    var target = S.mode === 'ladder' || S.mode === 'ledge' ? S.y - ch.rootHeight : S.mode === 'ragdoll' ? env.terrain(S.px) : S.mode === 'swim' && !ch.octo ? S.y - (ch.fish ? 0.9 * ch.viewH * 0.4 : 0.9 * ch.rootHeight) : S.gRef.x, ck = 1 - Math.exp(-dt * 5);
    cam.y += (target - cam.y) * ck; cam.z += (S.pz - cam.z) * ck; cam.look += (Math.cos(S.h) - cam.look) * (1 - Math.exp(-dt * 2.5));
    var k = Math.floor(S.phase * 8) % 8;
    if (k !== lastK && S.stats.v > 0.02) { lastK = k; bake(k); }
  }

  // Knock down: the motion core hands the body to its ragdoll. The push comes from the pointer's side.
  function knockDown() {
    var imp = null, aim = aimWorld();
    if (aim) {
      var dx = S.px - aim[0], dy = (S.y + 0.3 * ch.L) - aim[1], dz = S.pz - aim[2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      imp = [2.6 * dx / l, Math.max(0.4, 2.6 * dy / l + 0.6), 2.6 * dz / l];
    }
    dieOnce = { impulse: imp }; set.down = true; set.steer = 0; footprints = []; held = null; syncUI();
  }
  // A lighter blow: the body staggers, takes a step or two and recovers.
  function hitOnceNow() {
    var aim = aimWorld(), hx = -Math.cos(S.h), hz = -Math.sin(S.h);          // no pointer: from straight ahead
    if (aim) { hx = S.px - aim[0]; hz = S.pz - aim[2]; var hl = Math.sqrt(hx * hx + hz * hz) || 1; hx /= hl; hz /= hl; }
    hitOnce = { impulse: [1.6 * hx, 0, 1.6 * hz] };
  }
  function getUp() {
    xf = { from: pose, t: 0, dur: 0.6 };
    env.ladder = null; ladFrame = null; set.ladder = false; set.down = false; set.heading = null;
    M.stand(S, ch, env); footprints = []; trail = []; held = null;
    if (rider) { M.stand(rider.S, rider.ch, env); M.step(S, ch, { speed: 0 }, set.style, env, 1 / 120); S.events.length = 0; M.mountUp(rider.S, rider.ch, env, { S: S, ch: ch }); rider.S.events.length = 0; }
    syncUI();
  }

  // a beast leaps at the ground under the place pointed at, if that is ahead of it; otherwise a standard leap
  function pounceNow() {
    if (!ch.beast || set.ladder || set.down || F) return;
    var am = aimWorld() || (lastAim && performance.now() - lastAim.t < 8000 ? lastAim.p : null), tg = null;
    if (am) { var ax = am[0] - S.px, az = (am.length > 2 ? am[2] : S.pz) - S.pz; if (ax * Math.cos(S.h) + az * Math.sin(S.h) > 0.8) tg = [am[0], env.terrain(am[0]), S.pz + az]; }
    pounceOnce = { target: tg };
  }
  // the tail strikes at the place pointed at (it reaches about a metre in front), or straight ahead
  function stingNow() {
    if (!ch.arthro || set.down || F) return;
    var am = aimWorld() || (lastAim && performance.now() - lastAim.t < 8000 ? lastAim.p : null);
    stingOnce = { target: am ? [am[0], am[1], am.length > 2 ? am[2] : S.pz] : null };
  }
  function swimNow() {
    if (ch.fly && !set.down && !F) {
      // take off, or come down: it descends first and puts its feet down when it is low enough
      if (S.mode === 'fly') swimDown = !swimDown;
      else { xf = { from: pose, t: 0, dur: 0.5 }; M.enterFly(S, ch, env); swimDown = false; footprints = []; set.speed = 0.55 * ch.fly.vmax; }
      syncUI(); return;
    }
    if (!ch.octo || set.down || F) return;
    if (S.mode === 'swim') swimDown = !swimDown;
    else { xf = { from: pose, t: 0, dur: 0.4 }; M.enterSwim(S, ch, env); swimDown = false; footprints = []; if (set.speed < 0.3) set.speed = 1.2; }
    syncUI();
  }
  // ---- hands and fists
  function freeHands() { return ch.kind === 'biped' && !F && !set.ladder && !set.down; }
  function throwNow() {
    if (!freeHands() || S.carry || guardOn) return;
    // to the ground under the pointer, if that is somewhere ahead; otherwise a standard lob
    var am = aimWorld() || (lastAim && performance.now() - lastAim.t < 8000 ? lastAim.p : null), tg = null;
    if (am) {
      var ax = am[0] - S.px, az = (am.length > 2 ? am[2] : S.pz) - S.pz, ahead = ax * Math.cos(S.h) + az * Math.sin(S.h);
      if (ahead > 1.2) tg = [am[0], env.terrain(am[0]), S.pz + az];
    }
    throwOnce = { target: tg };
  }
  function crateNow() {
    if (!freeHands() || S.act || guardOn) return;
    if (S.carry) { wantPut = true; set.speed = 0; syncUI(); return; }      // it is set down, and the walk does not carry on through it
    // a crate is set on the ground where the character will have come to a stop
    var stop = S.v * S.v / (2 * 0.65 * G), lx = S.x + stop + 0.20 + M.CRATE.d / 2, w = M.l2w(M.frameOf(S), [lx, 0, 0]);
    crateObj = { pos: [w[0], env.terrain(w[0]) + M.CRATE.h / 2, w[2]], heading: S.h, vy: 0, fall: false };
    wantPick = true; set.steer = 0; set.heading = S.h;
  }
  function guardNow(on) { if (!freeHands() || S.carry) return; guardOn = on; if (on) { wantPick = false; } syncUI(); }
  function punchNow(kind) {
    // with a blade the same keys are the blows; a fourth comes from below, with both hands on the hilt
    if (freeHands() && blade() && set.armed && !guardOn) { if (kind === 'low' && !blade().two) return; swingOnce = kind === 'low' ? { kind: 'rise' } : { kind: kind === 'jab' ? S.act && S.act.name === 'swing' && S.act.kind !== 'backhand' ? 'backhand' : 'slash' : kind === 'cross' ? 'chop' : 'thrust' }; return; }
    if (!freeHands() || !guardOn || kind === 'low') return; var am = aimWorld(); punchOnce = { kind: kind, target: am ? [am[0], am[1], am.length > 2 ? am[2] : S.pz] : null }; }
  function fightNow(on, blades) {
    if (!FT) return;
    if (!on) { reset(true); return; }
    if (set.ch !== 'soldier') { set.ch = 'soldier'; }
    var fk = blades ? blade(set.kit) ? set.kit : 'sword' : null; reset(true);
    F = (blades ? FN : FT).create({ kits: fk && [fk, fk], M: M, chars: [ch, ch], env: env, style: set.style, seed: ((Date.now() / 7) & 0xffff) + 1, at: [S.px + (blades ? 1.2 : 0.85), S.pz], temper: blades ? [0.7, 0.8] : [0.5, 0.65], health: blades ? 60 : 100 });
    S = F.fighters[0].S; cam.fx = S.px + 0.85; cam.z = S.pz; footprints = []; trail = []; say.text = ''; say.t = 9;
    for (var i = 0; i < 40; i++) fightStep(1 / 120);
    clearStrip(); syncUI();
  }

  // put a wall 2.3 m high a few steps ahead (the soldier faces along the track to meet it), or, when hanging from it, climb up
  function rideNow() {
    if (!ch.saddle || F || set.down) return;
    if (rider) { rider = null; riderArmed = false; syncUI(); return; }
    var rc = M.CHARACTERS.soldier, rs = M.createState(rc, env); M.setSeed(rs, set.who + 1);
    if (!S.local) return;
    if (M.mountUp(rs, rc, env, { S: S, ch: ch })) { rs.events.length = 0; rider = { S: rs, ch: rc }; }
    syncUI();
  }
  function ledgeNow() {
    if (ch.kind !== 'biped' || set.down || set.ladder || F) return;
    if (S.mode === 'ledge') { climbOnce = true; return; }
    if (wall) return;
    set.heading = 0; set.steer = 0; set.dir = 0; guardOn = false;
    wall = { x: S.px + 2.6 + S.v * 0.6, h: 2.3, done: false }; wall.x1 = wall.x + 6; blocks.push(wall);
    while (blocks.length > 6 && Math.abs(blocks[0].x1 - S.px) > 40) blocks.shift();
    if (set.speed < 0.3) set.speed = B.walkSpeed(ch); set.speed = Math.min(set.speed, 2.2); syncUI();
  }
  function toggleLadder(on) {
    if (ch.kind !== 'biped' || set.down) return;
    xf = { from: pose, t: 0, dur: 0.35 };
    if (on) {
      // the ladder stands 0.36 m ahead of the body, square to the way it faces
      var lx = S.x + 0.36, y0 = env.terrain(M.l2w(M.frameOf(S), [lx, 0, 0])[0]);
      env.ladder = { x: lx, y0: y0, spacing: 0.3, rung: function (k) { return y0 + k * 0.3 + 0.04 * Math.sin(k * 2.4); } };
      M.enterLadder(S, ch, env); ladFrame = S.ladFrame; set.steer = 0; set.heading = null;
    } else {
      // step off at the top: the ground is now wherever the climber got to
      yOff += (S.y - ch.rootHeight) - env.terrain(S.px);
      env.ladder = null; ladFrame = null;
      M.leaveLadder(S, ch, env);
    }
    set.ladder = on; footprints = []; trail = []; held = null;
    syncUI();
  }

  // --------------------------------------------------------- projection
  var stage = $('stage'), ctx = stage.getContext('2d'), W = 800, H = 400, dpr = 1;
  function projParams() {
    var vh = ch.viewH * (S.mode === 'fly' ? ch.fly.view : 1) * (crowd ? 2.4 : 1); camView += (vh - camView) * 0.06; if (Math.abs(camView - vh) > 3 * ch.viewH) camView = vh;
    var ppm = Math.min(H * 0.70 / camView, W / (camView * 1.75)) * heightNow() / MAN;      // a shorter person: the same body, seen smaller
    return { cx: F ? cam.fx : S.px + cam.look * (W * 0.09) / ppm, cy: cam.y, cz: cam.z, ppm: ppm, yaw: cam.yaw, pit: cam.pit, ox: W * 0.5, oy: H * 0.80 };
  }

  // ------------------------------------------------------------ drawing
  var TOK = {};
  function readTokens() {
    var cs = getComputedStyle(document.documentElement);
    ['stage', 'ink', 'muted', 'accent', 'trace', 'ground-top', 'ground-cut', 'outline', 'line'].forEach(function (k) { TOK[k] = cs.getPropertyValue('--' + k).trim(); });
    TOK.mono = cs.getPropertyValue('--mono').trim(); TOK.display = cs.getPropertyValue('--display').trim();
  }

  // wings with joints in place of the plain ones (js/winged.js), for those that fly on an arm: skin from finger to finger, and the bones over it
  function sails() { if (!set.joints || !ch.fly || ch.arthro) { if (S.wear) { S.wear = null; S.wings = null; } return false; } if (!S.wear) Winged.wear(S, ch, { kind: 'dragon' }); return true; }
  function sailPrims(list, d, proj) {
    S.wings.forEach(function (w, k) {
      var F = w.form, C = R.PAL[ch.id], nm = 'wing' + k, ly = k === 0 ? 3.6 : -3.6, sh = k === 0 ? 3 : 1, ps = [], sz = S.wear.size; function at(i) { return [w.p[3 * i] + d[0], w.p[3 * i + 1] + d[1], w.p[3 * i + 2] + d[2]]; } function on(v) { return [v[0] + d[0], v[1] + d[1], v[2] + d[2]]; }
      F.panels.forEach(function (b, e) {
        var pts = [], i, n = [0, 0, 0], c = [0, 0, 0]; for (i = 0; i <= 8; i++) pts.push(at(b + 8 * i)); for (i = 1; i <= 7; i++) pts.push(at(b + 64 + i)); for (i = 7; i >= 0; i--) pts.push(at(b + 8 * i + 7)); if (e === F.panels.length - 1) for (i = 6; i > 0; i--) pts.push(at(b + i));
        for (i = 0; i < 72; i++) for (var q = 0; q < 3; q++) n[q] += w.n[3 * (b + i) + q] / 72; pts.forEach(function (v) { for (var q = 0; q < 3; q++) c[q] += v[q] / pts.length; });
        // lit from above and in front; a sail seen from below lets some of it through
        var l = 0.72 + 0.34 * Math.abs(0.8 * n[1] + 0.35 * n[0] + 0.45 * n[2]) - 0.05 * (e % 2) - (sh === 1 ? 0.12 : 0), v = parseInt(C.wing.slice(1), 16), lit = 'rgb(' + [16, 8, 0].map(function (s) { return Math.round(Math.min(255, (v >> s & 255) * l)); }).join(',') + ')';
        ps.push({ a: c, b: null, r: 0, col: C.wing, css: lit, poly: pts, g: nm, ly: ly, sh: sh, z: proj(c)[2] });
      });
      ps.sort(function (x, y) { return x.z - y.z; }).forEach(function (q) { list.push(q); }); var rb = 0.045 * sz / 1.8, J = w.joints; function rod(a, b, r) { list.push({ a: on(a), b: on(b), r: r, col: C.wingBone || C.wing, g: nm, ly: ly, sh: sh }); }
      J.fingers.forEach(function (f) { [[J.arm[2], f[1], 0.36], [f[1], f[2], 0.20]].forEach(function (q) { list.push({ a: on(q[0]), b: on(q[1]), r: rb * q[2], col: C.wingBone || C.wing, g: nm, ly: ly, sh: sh, raw: true }); }); }); rod(J.arm[0], J.arm[1], rb); rod(J.arm[1], J.arm[2], rb * 0.85);
    }); return list;
  }

  // A picture laid along its bone. See GaitRig.SLOTS for what each axis means.
  function drawPart(c, q, im, ppm, dark, flip) {
    var o = R.partPlace(im, q.pa, q.pe || q.pb, q.r * ppm, ppm, flip);
    c.imageSmoothingEnabled = !!im.box;          // pictures from a drawing are smoothed; small pixel pictures are not
    c.save(); c.translate(o.x, o.y); if (o.rot) c.rotate(o.rot); if (o.fx !== 1 || o.fy !== 1) c.scale(o.fx, o.fy);
    c.drawImage(dark ? im.dark : im.img, o.dx, o.dy, o.dw, o.dh); c.restore();
  }

  function drawPrims(c, proj, ppm, prims, dz, outlineW, outlineCol, keepOrder, imgs) {
    var sorted = R.order(prims, proj), i, q;
    c.lineCap = 'round';
    for (i = 0; i < sorted.length; i++) {
      q = sorted[i];
      var lvl = R.level(q, dz);
      if (imgs) {
        if (q.of && imgs[q.of]) continue;
        if (q.part && imgs[q.part]) { drawPart(c, q, imgs[q.part], ppm, lvl < 2, sorted.flip); continue; }
      }
      if (q.poly) {
        c.beginPath(); q.poly.forEach(function (v, k) { var p = proj(v); if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); c.lineJoin = 'round';
        if (outlineW) { c.strokeStyle = outlineCol; c.lineWidth = 2 * outlineW; c.stroke(); } c.fillStyle = q.css; c.fill(); continue;
      }
      var col = R.shade(q.col, lvl).css, r = Math.max(q.r * ppm, 0.6);
      if (q.pb) {
        var bx = q.pb[0], by = q.pb[1];
        if (Math.abs(bx - q.pa[0]) + Math.abs(by - q.pa[1]) < 0.05) bx += 0.05;
        var ax = q.pa[0], ay = q.pa[1];
        c.lineCap = q.sq ? 'butt' : 'round';
        if (outlineW && !q.raw) {
          var ox = 0, oy = 0;
          if (q.sq) { var ol = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) || 1; ox = (bx - ax) / ol * outlineW; oy = (by - ay) / ol * outlineW; }   // a square end needs its outline carried past it
          c.strokeStyle = outlineCol; c.lineWidth = 2 * r + 2 * outlineW; c.beginPath(); c.moveTo(ax - ox, ay - oy); c.lineTo(bx + ox, by + oy); c.stroke();
        }
        c.strokeStyle = col; c.lineWidth = 2 * r; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
      } else {
        if (outlineW && !q.raw) { c.fillStyle = outlineCol; c.beginPath(); c.arc(q.pa[0], q.pa[1], r + outlineW, 0, 6.2832); c.fill(); }
        c.fillStyle = col; c.beginPath(); c.arc(q.pa[0], q.pa[1], r, 0, 6.2832); c.fill();
      }
    }
  }

  function addLadder(prims, yA, yB) {
    var tmp = [], fr = ladFrame || M.frameOf(S);
    R.ladderPrims(tmp, env.ladder, yA, yB);
    tmp.forEach(function (q) { q.a = M.l2w(fr, q.a); q.b = M.l2w(fr, q.b); prims.push(q); });
  }

  function drawGround(P, proj) {
    var half = W / P.ppm / Math.max(Math.cos(P.yaw), 0.5) * 0.5 + ch.viewH;
    var pad = (W * 0.09) / P.ppm, x0 = P.cx - half - pad, x1 = P.cx + half + pad, dx = ch.L * 0.035, zH = (ch.kind === 'hex' ? 2.0 : 1.5) * ch.L, zc = P.cz;
    var front = [], back = [], x;
    for (x = x0; x <= x1; x += dx) { var y = env.terrain(x); front.push(proj([x, y, zc + zH])); back.push(proj([x, y, zc - zH])); }
    var n = front.length, i;
    ctx.fillStyle = TOK['ground-cut'];
    ctx.beginPath(); ctx.moveTo(front[0][0], H + 2);
    for (i = 0; i < n; i++) ctx.lineTo(front[i][0], front[i][1]);
    ctx.lineTo(front[n - 1][0], H + 2); ctx.closePath(); ctx.fill();
    if (Math.abs(P.yaw) > 0.01) {
      ctx.fillStyle = TOK['ground-top'];
      ctx.beginPath(); ctx.moveTo(back[0][0], back[0][1]);
      for (i = 1; i < n; i++) ctx.lineTo(back[i][0], back[i][1]);
      for (i = n - 1; i >= 0; i--) ctx.lineTo(front[i][0], front[i][1]);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = TOK.muted; ctx.lineWidth = 1.25; ctx.beginPath();
    for (i = 0; i < n; i++) { if (i) ctx.lineTo(front[i][0], front[i][1]); else ctx.moveTo(front[i][0], front[i][1]); }
    ctx.stroke();
    // a tape measure along the track: real metres
    var stepM = [1, 2, 5, 10, 20].filter(function (s) { return s * P.ppm >= 64; })[0] || 50;
    ctx.font = '10.5px ' + TOK.mono; ctx.fillStyle = TOK.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.globalAlpha = 0.75; ctx.lineWidth = 1;
    var kH = heightNow() / MAN;                    // the tape is in real metres: a shorter person's world is that much smaller
    for (var mm = Math.ceil(x0 * kH); mm <= x1 * kH; mm++) {
      var m = mm / kH, gy = env.terrain(m), a = proj([m, gy, zc + zH]), major = mm % stepM === 0;
      if (Math.abs(P.yaw) > 0.01) { var b = proj([m, gy, zc - zH]); ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.globalAlpha = 0.75; }
      if (P.ppm >= 14 || major) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], a[1] + (major ? 9 : 5)); ctx.stroke(); }
      if (major) ctx.fillText(mm + ' m', a[0], a[1] + 12);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    var P = projParams(), proj = R.projector(P), i;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = TOK.stage; ctx.fillRect(0, 0, W, H);
    // the gait, set as a headline behind the action
    ctx.save(); ctx.globalAlpha = 0.07; ctx.fillStyle = TOK.ink; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.font = '900 ' + Math.round(Math.min(H * 0.5, W * 0.24)) + 'px ' + TOK.display;
    var big = F ? 'Fight' : S.carry ? 'Carry' : S.guard.x > 0.5 ? 'Guard' : S.stats.gait === 'Standing' ? 'Idle' : S.stats.gait;
    ctx.fillText(big.toUpperCase(), W - 14, H * 0.66); ctx.restore();

    drawGround(P, proj);
    if (course) drawCourse(P, proj);

    var shown = pose;
    if (xf) { var t = xf.t; shown = M.blendPose(xf.from, pose, t * t * (3 - 2 * t)); }
    if (set.fps > 0 && !F) {
      var fi = Math.floor(S.t * set.fps);
      if (!held || held.fi !== fi) held = { fi: fi, pose: shown, x0: S.px, y0: S.y, z0: S.pz };
      shown = R.shiftPose(held.pose, S.px - held.x0, S.mode === 'ladder' ? S.y - held.y0 : 0, S.pz - held.z0);
    } else held = null;

    if (set.overlays && S.mode === 'ground') {
      // footprints and the measured stride of the first leg
      var last = null, prev = null;
      for (i = 0; i < footprints.length; i++) {
        var fp = footprints[i], fc = Math.cos(fp.hd || 0) * ch.L, fs = Math.sin(fp.hd || 0) * ch.L;
        var a = proj([fp.x - 0.06 * fc, fp.y, fp.z - 0.06 * fs]), b = proj([fp.x + 0.1 * fc, fp.y, fp.z + 0.1 * fs]);
        ctx.strokeStyle = TOK.ink; ctx.globalAlpha = fp.side > 0 ? 0.85 : 0.35; ctx.lineWidth = 3.5; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(a[0], a[1] + 2.5); ctx.lineTo(b[0], b[1] + 2.5); ctx.stroke();
        if (fp.leg === 0) { prev = last; last = fp; }
      }
      ctx.globalAlpha = 1;
      var pa = last && prev ? proj([prev.x, prev.y, prev.z]) : null, strideLen = pa ? Math.sqrt(Math.pow(last.x - prev.x, 2) + Math.pow(last.z - prev.z, 2)) : 0;
      if (!F && pa && pa[0] > 40 && pa[0] < W - 40 && strideLen > 0.1 * ch.L && Math.abs(proj([last.x, last.y, last.z])[0] - pa[0]) > 30) {
        var pb = proj([last.x, last.y, last.z]), yy = Math.max(pa[1], pb[1]) + 34;
        ctx.strokeStyle = TOK.accent; ctx.fillStyle = TOK.accent; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pa[0], pa[1] + 8); ctx.lineTo(pa[0], yy + 4); ctx.moveTo(pb[0], pb[1] + 8); ctx.lineTo(pb[0], yy + 4); ctx.moveTo(pa[0], yy); ctx.lineTo(pb[0], yy); ctx.stroke();
        ctx.font = '600 11px ' + TOK.mono; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(strideLen.toFixed(2) + ' m stride', (pa[0] + pb[0]) / 2, yy + 4);
      }
    }
    if (set.overlays && trail.length > 2 && !F) {
      ctx.strokeStyle = TOK.trace; ctx.lineWidth = 1.75; ctx.lineJoin = 'round';
      for (i = 1; i < trail.length; i++) {
        var q0 = proj(trail[i - 1]), q1 = proj(trail[i]);
        ctx.globalAlpha = 0.85 * i / trail.length; ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // who is on stage: one character, or the two fighters (the one further from the camera is drawn first)
    var actors = F ? F.fighters.map(function (f, k) { var t2 = f.xf ? f.xf.t : 1; return { pose: f.xf ? M.blendPose(f.xf.from, f.S.pose, t2 * t2 * (3 - 2 * t2)) : f.S.pose, team: k, f: f }; }) : [{ pose: shown, team: 0 }];
    var lists = actors.map(function (a) {
      var joint = !F && S.wings && a.pose.wings && !(set.fps > 0), pr = R.buildPrims(joint ? Object.assign({}, a.pose, { wings: null }) : a.pose, ch, TEAM[a.team].pal ? { pal: TEAM[a.team].pal } : look()); if (joint) sailPrims(pr, [0, 1, 2].map(function (k) { return a.pose.root[k] - S.pose.root[k]; }), proj);
      if (!F && rider && rider.S.pose) { var dpt = proj(a.pose.root)[2]; pr = R.pair(pr, R.buildPrims(rider.S.pose, rider.ch)); pr.depth = dpt; return pr; }
      pr.depth = proj(a.pose.root)[2]; return pr;
    });
    if (!F) {
      if (env.ladder) addLadder(lists[0], Math.max(env.ladder.y0, P.cy - H / P.ppm), P.cy + H / P.ppm);
      if (crateObj) {
        var hc = Math.cos(crateObj.heading), hs = Math.sin(crateObj.heading);
        R.cratePrims(lists[0], { c: crateObj.pos, f: [hc, 0, hs], u: [0, 1, 0], side: [-hs, 0, hc], size: M.CRATE });
      }
    }
    if (!F && S.act && S.act.name === 'work') workPrims(lists[0], S.act);
    if (crowd && !F && crowd.ch === ch.id) lists = lists.concat(crowdLists(proj));
    var tDraw = performance.now();
    lists.sort(function (m, n) { return m.depth - n.depth; }).forEach(function (pr) { drawPrims(ctx, proj, P.ppm, pr, R.SPRITE[ch.id].dz, 1.5, TOK.outline, keep, rider || crowd ? null : partsOf(ch.id)); });
    crowdT.draw += (performance.now() - tDraw - crowdT.draw) * 0.1;

    for (i = 0; i < inks.length; i++) {
      var nk2 = inks[i], np = proj(nk2.p); ctx.globalAlpha = 0.5 * (1 - nk2.t / 3); ctx.fillStyle = '#1d1a22';
      ctx.beginPath(); ctx.arc(np[0], np[1], (nk2.r + 0.16 * nk2.t) * P.ppm, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
    }
    // grenades and the marks they and the punches leave
    for (i = 0; i < grenades.length; i++) {
      var gr = grenades[i], gp = proj(gr.p);
      if (!gr.pop) {
        var grr = Math.max(2.2, 0.036 * P.ppm);
        ctx.fillStyle = TOK.outline; ctx.beginPath(); ctx.arc(gp[0], gp[1], grr + 1.5, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#6b7a45'; ctx.beginPath(); ctx.arc(gp[0], gp[1], grr, 0, 6.2832); ctx.fill();
      } else {
        var pk = gr.pop / 0.55, rr = (0.25 + 1.3 * Math.sqrt(pk)) * P.ppm, flat = P.pit > 0.05 ? Math.max(Math.sin(P.pit), 0.2) : 0.16;
        ctx.strokeStyle = TOK.accent; ctx.globalAlpha = 1 - pk; ctx.lineWidth = 2.5 * (1 - pk) + 0.5;
        ctx.beginPath(); ctx.ellipse(gp[0], gp[1], rr, rr * flat, 0, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = TOK.muted; ctx.globalAlpha = 0.5 * (1 - pk);
        for (var pf = 0; pf < 5; pf++) { var pa2 = pf * 1.2566 + 0.4; ctx.beginPath(); ctx.arc(gp[0] + Math.cos(pa2) * rr * 0.45, gp[1] - (0.3 + 0.5 * pk) * P.ppm * (0.6 + 0.4 * Math.sin(pf * 2.1)), (0.1 + 0.16 * pk) * P.ppm, 0, 6.2832); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
    }
    for (i = 0; i < sparks.length; i++) {
      var sk = sparks[i], sp2 = proj(sk.p), st2 = sk.t / 0.22, sr = (sk.kind === 'block' ? 5 : 9) + 14 * st2;
      ctx.globalAlpha = 1 - st2; ctx.strokeStyle = sk.kind === 'block' ? TOK.muted : TOK.accent; ctx.lineWidth = sk.kind === 'block' ? 1.5 : 2.5; ctx.lineCap = 'round';
      ctx.beginPath();
      for (var sj = 0; sj < 7; sj++) { var sa = sj * 0.8976 + 0.3; ctx.moveTo(sp2[0] + Math.cos(sa) * sr * 0.45, sp2[1] + Math.sin(sa) * sr * 0.45); ctx.lineTo(sp2[0] + Math.cos(sa) * sr, sp2[1] + Math.sin(sa) * sr); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (F) {
      // health above each head, and what just happened
      actors.forEach(function (a) {
        var hp2 = proj([a.pose.head[0], a.pose.head[1] + 0.34, a.pose.head[2]]), bw = 46, frac = clamp(a.f.hp / F.health, 0, 1);
        if (a.f.S.mode !== 'ground') return;
        ctx.fillStyle = TOK.outline; ctx.fillRect(hp2[0] - bw / 2 - 1.5, hp2[1] - 4.5, bw + 3, 8);
        ctx.fillStyle = TOK.stage; ctx.fillRect(hp2[0] - bw / 2, hp2[1] - 3, bw, 5);
        ctx.fillStyle = TEAM[a.team].col; ctx.fillRect(hp2[0] - bw / 2, hp2[1] - 3, bw * frac, 5);
      });
      if (say.t < 1.4 && say.text) {
        ctx.globalAlpha = clamp((1.4 - say.t) / 0.3, 0, 1); ctx.fillStyle = TOK.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = '600 13px ' + TOK.mono; ctx.fillText(say.text, W / 2, F && F.wait ? 14 : 44); ctx.globalAlpha = 1;
      }
    }

    if (course) drawThings(P, proj, shown);
    if (env.water) drawWater(P, proj);
    var am = set.view !== 'side' && set.overlays && !set.down && !F ? aimWorld() : null;
    if (am && am.length === 3 && P.pit > 0.12) {
      // where the aim point is over the ground: a mark on the ground and a line up to it
      var g0 = proj([am[0], env.terrain(am[0]), am[2]]), g1 = proj(am);
      ctx.strokeStyle = TOK.accent; ctx.lineWidth = 1; ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(g0[0], g0[1], 9, 3.5, 0, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (set.overlays && S.mode === 'ground') {
      ctx.strokeStyle = TOK.accent; ctx.lineWidth = 1.5;
      actors.forEach(function (a) {
        if (!a.pose.legs) return;
        for (var li = 0; li < a.pose.legs.length; li++) {
          var tg = a.pose.legs[li].target;
          if (tg) { var tp = proj(tg); ctx.beginPath(); ctx.arc(tp[0], tp[1], 5, 0, 6.2832); ctx.stroke(); }
        }
      });
    }
  }

  // water: seen through, from its surface down to the ground, wherever the ground is below it
  function drawWater(P, proj) {
    var half = W / P.ppm / Math.max(Math.cos(P.yaw), 0.5) * 0.5 + ch.viewH, pad = (W * 0.09) / P.ppm, x0 = P.cx - half - pad, x1 = P.cx + half + pad, dx = ch.L * 0.07;
    var zH = (ch.kind === 'hex' ? 2.0 : 1.5) * ch.L, zc = P.cz, wl = env.water(P.cx, zc), x, run = null, runs = [], i, r, a, b;
    if (wl == null) return;
    for (x = x0; x <= x1 + dx; x += dx) { var g = env.terrain(x); if (g < wl && x <= x1) { if (!run) runs.push(run = []); run.push([x, g]); } else run = null; }
    for (i = 0; i < runs.length; i++) {
      r = runs[i]; if (r.length < 2) continue;
      ctx.fillStyle = 'rgba(58, 124, 150, 0.30)';
      ctx.beginPath(); a = proj([r[0][0], wl, zc + zH]); ctx.moveTo(a[0], a[1]); b = proj([r[r.length - 1][0], wl, zc + zH]); ctx.lineTo(b[0], b[1]);
      for (x = r.length - 1; x >= 0; x--) { a = proj([r[x][0], r[x][1], zc + zH]); ctx.lineTo(a[0], a[1]); }
      ctx.closePath(); ctx.fill();
      if (Math.abs(P.yaw) > 0.01) {
        ctx.fillStyle = 'rgba(120, 180, 200, 0.26)';
        ctx.beginPath(); a = proj([r[0][0], wl, zc - zH]); ctx.moveTo(a[0], a[1]); a = proj([r[r.length - 1][0], wl, zc - zH]); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); a = proj([r[0][0], wl, zc + zH]); ctx.lineTo(a[0], a[1]); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(40, 100, 128, 0.75)'; ctx.lineWidth = 1.5; ctx.beginPath(); a = proj([r[0][0], wl, zc + zH]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
  }
  // the course's furniture (behind the body) and the things on it (in front)
  function drawCourse(P, proj) {
    var C = course, k = C.k, line = function (a, b, w) { var p = proj(a), q = proj(b); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
    var lap, X, g;
    ctx.strokeStyle = TOK.muted; ctx.lineCap = 'round'; ctx.globalAlpha = 0.9;
    for (lap = C.lap - 1; lap <= C.lap + 1; lap++) {
      X = (lap - C.lap) * C.P;
      if (C.bip) {
        var t = C.table.x + X, sh = C.shelf.x + X, so = C.stool.x + X, tr = C.tree.x + X;
        line([t - 0.28 * k, C.table.y, 0], [t + 0.28 * k, C.table.y, 0], 4); line([t, C.table.y, 0], [t, 0, 0], 3); line([t - 0.16 * k, 0, 0], [t + 0.16 * k, 0, 0], 3);
        line([sh + 0.20 * k, 0, 0], [sh + 0.20 * k, C.shelf.y + 0.25 * k, 0], 4); line([sh - 0.20 * k, C.shelf.y, 0], [sh + 0.20 * k, C.shelf.y, 0], 4);
        line([so - 0.14 * k, C.stool.y, 0.26 * k], [so + 0.14 * k, C.stool.y, 0.26 * k], 4); line([so, C.stool.y, 0.26 * k], [so, 0, 0.26 * k], 3);
        line([tr + 0.45 * k, 0, 0], [tr + 0.40 * k, C.tree.y + 0.30 * k, 0], 7); line([tr + 0.40 * k, C.tree.y + 0.22 * k, 0], [tr - 0.12 * k, C.tree.y + 0.10 * k, 0], 4); line([tr, C.tree.y + 0.11 * k, 0], [tr, C.tree.y + 0.05 * k, 0], 1.5);
        g = env.terrain(C.ped.x + X);
        line([C.ped.x + X, g, 0], [C.ped.x + X, g + C.ped.y, 0], 9); line([C.ped.x + X - 0.16 * k, g + C.ped.y, 0], [C.ped.x + X + 0.16 * k, g + C.ped.y, 0], 4);
      }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
  var THING_COL = { mushroom: '#c8473a', teacup: '#e9e4d6', book: '#3f6ea5', apple: '#7fae3a' };
  function drawThings(P, proj, shown) {
    var C = course, k = C.k, r = Math.max(3, 0.05 * k * P.ppm), i;
    for (i = 0; i < C.things.length; i++) {
      var t = C.things[i], at = t.held && shown && shown.item ? shown.item.c : t.at, p = proj(at);
      ctx.fillStyle = THING_COL[t.item]; ctx.strokeStyle = TOK.outline; ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (t.item === 'book') ctx.rect(p[0] - 0.7 * r, p[1] - 1.2 * r, 1.4 * r, 2.4 * r);
      else if (t.item === 'teacup') ctx.rect(p[0] - r, p[1] - 0.8 * r, 2 * r, 1.6 * r);
      else if (t.item === 'mushroom') ctx.arc(p[0], p[1], 1.2 * r, Math.PI, 0);
      else ctx.arc(p[0], p[1], 1.15 * r, 0, 6.2832);
      ctx.fill(); ctx.stroke();
      if (t.item === 'mushroom') { ctx.fillStyle = THING_COL.teacup; ctx.fillRect(p[0] - 0.3 * r, p[1], 0.6 * r, 0.9 * r); }
    }
  }

  // ----------------------------------------------------- sprite baking
  var strip = $('strip'), sctx = strip.getContext('2d'), spr = $('sprite').getContext('2d');
  var off = document.createElement('canvas'), octx = off.getContext('2d', { willReadFrequently: true });
  function clearStrip() { sctx.clearRect(0, 0, 256, 112); spr.clearRect(0, 0, 64, 56); }
  // One frame as RGBA pixels. Shapes go through the hard-edged rasteriser that the exporter also uses;
  // image parts are drawn by the canvas and then cut to hard edges.
  function framePixels(p, prims, P, w, h) {
    var imgs = partsOf(ch.id), out = new Uint8ClampedArray(w * h * 4), i;
    if (!imgs) {
      var pal = B.newPalette(), idx = B.rasterize(prims, P, w, h, R.SPRITE[ch.id].dz, pal);
      for (i = 0; i < idx.length; i++) if (idx[i]) { var c = pal.list[idx[i] - 1]; out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255; }
      return out;
    }
    if (off.width !== w || off.height !== h) { off.width = w; off.height = h; }
    octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, w, h);
    drawPrims(octx, R.projector(P), P.ppm, prims, R.SPRITE[ch.id].dz, 0, null, null, imgs);
    var d = octx.getImageData(0, 0, w, h).data;
    for (i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 120) { out[i * 4] = d[i * 4]; out[i * 4 + 1] = d[i * 4 + 1]; out[i * 4 + 2] = d[i * 4 + 2]; out[i * 4 + 3] = 255; }
    return out;
  }
  function bake(k) {
    if (!pose) return;
    var sp = R.SPRITE[ch.id], ref = S.mode === 'ladder' ? S.y - ch.rootHeight - 0.1 : S.gRef.x;
    var P = { cx: S.px + sp.cx * Math.cos(S.h), cy: ref, cz: S.pz, ppm: sp.ppm, yaw: 0, pit: 0, ox: 32, oy: 53 };
    var prims = R.buildPrims(pose, ch, look());
    if (env.ladder) addLadder(prims, S.y - 4, S.y + 4);
    var img = new ImageData(framePixels(pose, prims, P, 64, 56), 64, 56);
    sctx.putImageData(img, (k % 4) * 64, (k >> 2) * 56); spr.putImageData(img, 0, 0);
  }

  // ------------------------------------------------------ image parts
  function storePart(id, slot, axis, source, w, h, label) {
    var cv = GaitDrawing.canvases(source, w, h);
    IMG[id][slot] = { img: cv.img, dark: cv.dark, w: w, h: h, axis: axis, label: label };
  }
  // A whole character drawn on its template (templates/2d, or "Save the template"): drawing.js cuts it into the
  // pictures of its parts.
  function loadDrawing(file) {
    var note = $('drawingNote'), c0 = ch, id = ch.id, rd = new FileReader();
    rd.onerror = function () { note.textContent = 'That file could not be read.'; };
    rd.onload = function () {
      GaitDrawing.read(rd.result, c0, R, { label: function (who) { return M.CHARACTERS[who] ? M.CHARACTERS[who].label.toLowerCase() : who; } }).then(function (art) {
        Object.keys(art.parts).forEach(function (slot) { var p = art.parts[slot]; p.label = file.name; IMG[id][slot] = p; });
        clearStrip(); if (ch.id === id) syncSlots();
        var n = art.done.length;
        note.textContent = (n ? 'Loaded ' + n + ' part' + (n > 1 ? 's' : '') + ' from ' + file.name + ': ' + art.done.join(', ') + '.' : 'No part could be drawn from ' + file.name + '.')
          + (art.failed.length ? ' Could not be drawn: ' + art.failed.join(', ') + '.' : '')
          + (art.linked.length ? ' Pictures linked from other files were left out of ' + art.linked.join(', ') + ': embed them in the drawing (in Inkscape: Extensions > Images > Embed Images).' : '')
          + (art.empty.length ? ' Left as shapes (empty layers): ' + art.empty.join(', ') + '.' : '') + (art.missing.length ? ' Missing from the file: ' + art.missing.join(', ') + '.' : '');
      }, function (e) { note.textContent = e && e.message ? e.message : String(e); });
    };
    rd.readAsText(file);
  }
  function loadPart(slot, axis, file) {
    var id = ch.id, url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var k = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight));
      storePart(id, slot, axis, im, Math.max(1, Math.round(im.naturalWidth * k)), Math.max(1, Math.round(im.naturalHeight * k)), file.name);
      URL.revokeObjectURL(url); clearStrip(); syncSlots();
    };
    im.onerror = function () { URL.revokeObjectURL(url); $('slots').dataset.error = slot; syncSlots('That file is not an image this browser can read. Try a PNG.'); };
    im.src = url;
  }
  // Stand-in pictures, drawn here so the feature can be tried without any files:
  // a small armour plate per part, sized from the rig's own proportions.
  function sampleParts() {
    var id = ch.id, prims = R.buildPrims(pose, ch, look({ flash: false })), seen = {};
    R.SLOTS[id].forEach(function (sl) {
      var q = prims.filter(function (p) { return p.part === sl[0]; })[0];
      if (!q || seen[sl[0]]) return; seen[sl[0]] = 1;
      var e = q.end || q.b, len = e ? Math.sqrt(Math.pow(e[0] - q.a[0], 2) + Math.pow(e[1] - q.a[1], 2) + Math.pow(e[2] - q.a[2], 2)) : 0;
      var long = len + 2 * q.r, wide = 2 * q.r * (sl[3] || 1.15), axis = sl[2], ball = axis === 'ball' || !e;
      var L = ball ? 28 : Math.max(14, Math.min(120, Math.round(long / wide * 14))), Wd = ball ? 28 : Math.max(5, Math.round(L * wide / long));
      var c = document.createElement('canvas'), horiz = axis === 'right'; c.width = horiz ? L : Wd; c.height = horiz ? Wd : L;
      var x = c.getContext('2d'), w = c.width, h = c.height, base = R.shade(q.col, -1).rgb;
      function rgb(f) { return 'rgb(' + base.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); }).join(',') + ')'; }
      function plate(inset, fill) {
        var rr = Math.min(w, h) / 2 - inset; x.fillStyle = fill; x.beginPath();
        if (x.roundRect) x.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, Math.max(rr, 1)); else x.rect(inset, inset, w - 2 * inset, h - 2 * inset);
        x.fill();
      }
      plate(0, '#16181d'); plate(1.2, rgb(0.78)); plate(2.6, rgb(1.08));
      x.fillStyle = rgb(1.32);
      if (horiz) x.fillRect(4, 3, w - 8, 2); else x.fillRect(w - 6, 4, 2, h - 8);                 // a highlight along one edge
      x.fillStyle = '#16181d';
      if (ball) { x.fillRect(w * 0.45, h * 0.36, w * 0.5, h * 0.2); x.fillStyle = '#ffd23f'; x.fillRect(w * 0.72, h * 0.4, 4, 3); }
      else if (horiz) { for (var i = 1; i < 4; i++) x.fillRect(Math.round(w * i / 4), 3, 1, h - 6); }
      else { for (var j = 1; j < 3; j++) x.fillRect(3, Math.round(h * j / 3), w - 6, 1); x.fillRect(w / 2 - 1, 4, 2, 2); x.fillRect(w / 2 - 1, h - 6, 2, 2); }
      storePart(id, sl[0], axis, c, w, h, 'sample');
    });
    clearStrip(); syncSlots();
  }
  function syncSlots(msg) {
    var box = $('slots'), parts = IMG[ch.id];
    box.textContent = '';
    R.SLOTS[ch.id].forEach(function (sl) {
      var row = document.createElement('div'); row.className = 'slot';
      var name = document.createElement('span'); name.textContent = sl[1];
      var st = document.createElement('span'); st.className = 'state'; st.textContent = parts[sl[0]] ? parts[sl[0]].label : 'shape';
      name.appendChild(document.createTextNode(' ')); name.appendChild(st);
      var pick = document.createElement('label'); pick.className = 'btn pick'; pick.textContent = 'Choose image';
      var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'part-' + sl[0]; inp.setAttribute('aria-label', 'Image for ' + sl[1]);
      inp.addEventListener('change', function () { if (inp.files && inp.files[0]) loadPart(sl[0], sl[2], inp.files[0]); });
      pick.appendChild(inp);
      var clr = document.createElement('button'); clr.className = 'btn'; clr.textContent = 'Remove'; clr.disabled = !parts[sl[0]];
      clr.setAttribute('aria-label', 'Remove image for ' + sl[1]);
      clr.addEventListener('click', function () { delete IMG[ch.id][sl[0]]; clearStrip(); syncSlots(); });
      row.appendChild(name); row.appendChild(pick); row.appendChild(clr); box.appendChild(row);
    });
    if (msg) { var p = document.createElement('p'); p.className = 'note'; p.setAttribute('role', 'alert'); p.textContent = msg; box.appendChild(p); }
  }

  // ------------------------------------------------------------ export
  var downloads = null;
  function deflate(raw) {
    if (typeof CompressionStream === 'undefined') return Promise.resolve(B.zlibStored(raw));
    try {
      var cs = new CompressionStream('deflate'), wr = cs.writable.getWriter();
      wr.write(raw); wr.close();
      return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); }).catch(function () { return B.zlibStored(raw); });
    } catch (e) { return Promise.resolve(B.zlibStored(raw)); }
  }
  function readme(id, clips, withImages) {
    return ['Gait Bench export: ' + id, '',
      id + '_sheet.png   sprite sheet, 64 x 64 pixel frames, one clip per row (long clips wrap)',
      id + '_sheet.json  atlas in the JSON-hash form (TexturePacker / Aseprite style): frames, animations, meta.frameTags',
      id + '_cutout.png  the character as a 2D cutout: every part a picture of its own' + (withImages ? ' (your image parts, and plain shapes for the rest)' : ''),
      id + '_cutout.json where each picture is in every frame of every clip. A game moves the pictures, so the motion is smooth at any frame rate.',
      '                  js/cutout.js in the repository plays it and says what the numbers mean; examples/cutout.html shows it.',
      id + '.glb         glTF 2.0, a skinned skeleton (one mesh, a joint hierarchy), one animation per clip',
      id + '_parts.glb   the same clips with every part as its own rigid node (no skin)',
      id + '_clio.json   an entry for CLIo sprites.json: palette letters, with walk and attack drawings (front view)', '',
      'Clips: ' + clips.map(function (c) { return c.name + ' (' + c.frames.length + ' frames, ' + (c.loop ? 'loops' : 'plays once') + ')'; }).join(', '),
      'All clips are in place. meta.clips in the atlas gives each clip\'s length in seconds and its ground speed in metres per second.',
      'The style sliders set on the bench at export time are baked in.',
      withImages ? 'The sheet and the cutout use your image parts. The glTF and CLIo files use the plain shapes.' : '',
      '', 'Unity: drop the .glb in with a glTF importer (glTFast); slice the sheet by 64 x 64 or import the atlas.',
      'Godot: the .glb imports directly; for 2D use the sheet with an AnimatedSprite2D or an Aseprite-JSON importer.',
      'Unreal: import the .glb through Interchange as a skeletal mesh with its animations.',
      'The die clip is a recorded ragdoll fall. It plays once and ends lying still.',
      'hit is a stagger from a blow from the front; turn is a half turn on the spot and ends facing the other way.',
      'With sword and shield (--kit sword on the command line), attack is a slash, chop, backhand and thrust are the other blows, and block brings the shield up. With both hands on the hilt (--kit longsword or --kit katana) rise is a cut from below. With a tool (--kit hammer, axe, pickaxe or shovel) work is one blow, or one shovelful, after another.',
      'back, left and right are walking backwards and stepping sideways while facing forwards; each clip is in place, with its speed in the atlas.',
      'hang is hanging from a ledge and climbup the climb onto it; both are in place, and the atlas gives how far climbup moves the body (metres forwards, metresUp).',
      'reload starts with empty magazines and reloads every weapon of the kit in turn.',
      'throw is an overarm grenade throw; the grenade leaves the hand about two thirds of the way through.',
      'pickup, carry and putdown go together: a crate 0.44 x 0.36 x 0.50 m, lifted from the ground, walked with, set down.',
      'In the sprite sheet the crate is drawn. In the glTF files it is not: attach your own box to the joint named Carry.',
      'guard is the fighting stance; jab, cross and hook start and end in it (recorded at 24 frames a second).',
      'For the octopus, walk is a crawl on the bottom, attack is an arm shot out to grab, swim is one jet cycle and hover hangs in the water.',
      'fly is one wingbeat at cruising speed, in place (its speed is in the atlas); hover, for those that can, is one beat hanging in the air.',
      'For the scorpion, attack is a pinch with one claw and sting is the tail strike.',
      'For an animal, attack is a bite and pounce is a leap; meta.clips gives the distance the pounce covers (metres).',
      'CLIo: python clio.py GAME --import-model ' + id + '.glb, or paste the entry from ' + id + '_clio.json into sprites.json.', ''].join('\n');
  }
  function doExport() {
    var btn = $('export'), note = $('exportNote'), id = ch.id, imgs = partsOf(id), enc = new TextEncoder();
    var kit = ch.mount.type === 'held' && set.kit !== ch.mount.kit ? set.kit : null, nm = kit ? id + '_' + kit : id;
    btn.disabled = true; note.textContent = 'Baking clips.';
    setTimeout(function () {
      var clips = B.recordAll(ch, { style: set.style, frames: 8, kit: kit, manner: ch.human ? set.manner : '' });
      var sh = B.sheet(ch, clips, imgs ? { render: function (p, c, fw, fh) { return framePixels(p, B.framePrims(ch, c, p), B.spriteView(ch, fw, fh, p, c.ladder), fw, fh); }, image: nm + '_sheet.png' } : { image: nm + '_sheet.png' });
      var glb = B.glbSkinned(ch, clips), parts = B.glb(ch, clips), cl = B.clio(ch, clips, { name: nm }), cut = B.cutout(ch, clips, { name: nm, parts: imgs }), cutZ;
      deflate(B.pngScanlines(cut.rgba, cut.w, cut.h)).then(function (z0) { cutZ = z0; return deflate(B.pngScanlines(sh.rgba, sh.w, sh.h)); }).then(function (z) {
        var zip = B.zip([
          { name: nm + '_sheet.png', data: B.png(sh.w, sh.h, z) },
          { name: nm + '_sheet.json', data: enc.encode(JSON.stringify(sh.atlas, null, 1)) },
          { name: nm + '_cutout.png', data: B.png(cut.w, cut.h, cutZ) },
          { name: nm + '_cutout.json', data: enc.encode(JSON.stringify(cut.json)) },
          { name: nm + '.glb', data: glb },
          { name: nm + '_parts.glb', data: parts },
          { name: nm + '_clio.json', data: enc.encode(JSON.stringify(cl, null, 1)) },
          { name: 'README.txt', data: enc.encode(readme(nm, clips, !!imgs)) }
        ]);
        return downloads.save({ filename: nm + '_gaitbench.zip', data: new Blob([zip]) });
      }).then(function () { note.textContent = 'Saved ' + clips.length + ' clips for the ' + ch.label.toLowerCase() + '.'; })
        .catch(function (e) {
          var code = e && e.code;
          note.textContent = code === 'declined' ? 'Nothing was saved.' : code === 'rate_limited' ? 'A save is already waiting for your answer. Try again in a moment.'
            : 'The file could not be saved here' + (code ? ' (' + code + ')' : '') + '. The command-line baker writes the same files.';
        }).then(function () { btn.disabled = false; });
    }, 30);
  }
  function exportReady(d) {
    downloads = d || null;
    $('export').hidden = !downloads; $('saveDrawing').hidden = !downloads; $('modelRow').hidden = !downloads; $('modelNote').hidden = !downloads;
    $('exportNote').textContent = downloads ? 'Bakes every clip, from idle to the ragdoll death, with the current style settings.'
      : 'Saving files is not available in this view. The command-line baker writes the same files.';
  }
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(exportReady, function () { exportReady(null); });
  else exportReady({ save: function (o) {                    // an ordinary web page: the browser's own download
    return new Promise(function (res) {
      var u = URL.createObjectURL(o.data), l = document.createElement('a');
      l.href = u; l.download = o.filename; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(function () { URL.revokeObjectURL(u); res(); }, 500);
    });
  } });
  $('export').addEventListener('click', function () { if (downloads) doExport(); });

  // -------------------------------------------------- footfall diagram
  var ff = $('footfall'), fctx = ff.getContext('2d');
  function drawFootfall() {
    var w = ff.clientWidth, h = ff.clientHeight;
    if (ff.width !== Math.round(w * dpr)) { ff.width = Math.round(w * dpr); ff.height = Math.round(h * dpr); }
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.clearRect(0, 0, w, h);
    var st = S.stats, ladder = S.mode === 'ladder', n = st.phases.length, lab = 44, bw = w - lab - 2, rh = Math.min(13, (h - 4) / n), i;
    fctx.font = '10.5px ' + TOK.mono; fctx.textBaseline = 'middle'; fctx.textAlign = 'left';
    for (i = 0; i < n; i++) {
      var y = 2 + i * ((h - 4) / n), name = ladder ? LIMB_NAMES[i] : ch.legs[i].name;
      fctx.fillStyle = TOK.muted; fctx.fillText(name, 0, y + rh / 2);
      fctx.fillStyle = TOK.line; fctx.fillRect(lab, y + rh / 2 - 0.5, bw, 1);
      var a = ((1 - st.phases[i]) % 1 + 1) % 1, b = a + st.duty;
      fctx.fillStyle = TOK.ink;
      fctx.fillRect(lab + a * bw, y + 1, (Math.min(b, 1) - a) * bw, rh - 3);
      if (b > 1) fctx.fillRect(lab, y + 1, (b - 1) * bw, rh - 3);
    }
    fctx.fillStyle = TOK.accent; fctx.fillRect(lab + S.phase * bw - 1, 0, 2, h);
  }

  // ----------------------------------------------------------------- UI
  function waterReadings(st) {
    var wl = env.water(S.px, S.pz), d = wl - env.terrain(S.px, S.pz), sw = S.mode === 'swim', stat = ch.torso ? ch.rootHeight + ch.torso.len + ch.torso.neck + 2 * ch.torso.headR : 2 * ch.rootHeight;
    $('wDepth').textContent = d > 0 ? d.toFixed(2) + ' m' : 'none';
    $('wState').textContent = ch.fish ? st.gait : sw ? st.gait : d > 0.02 ? 'On its feet' : 'Dry';
    $('wUnder').textContent = ch.fish ? (st.gait === 'Stranded' ? 'aground' : 'all') : Math.round(100 * (sw ? st.sub || 0 : clamp(d / stat, 0, 1))) + ' %';
    $('wPace').textContent = (S.v / ch.L).toFixed(2) + ' L/s';
    $('wBeat').textContent = ch.fish ? (st.beat || 0).toFixed(1) + ' /s' : sw ? (60 / st.period).toFixed(0) + ' /min' : '\u2013';
    $('wSweep').textContent = ch.fish ? (100 * (st.sway || 0) / ch.L).toFixed(0) + ' % L' : sw && st.work != null ? Math.round(100 * st.work) + ' % of weight' : '\u2013';
    $('wSt').textContent = ch.fish && st.St ? st.St.toFixed(2) : '\u2013';
    $('wSweepLabel').textContent = ch.fish ? 'Tail sweep' : 'Works to stay up';
  }
  function courseReadings() {
    var C = course, a = C.air || C.lastAir, im = C.impact, r = C.reach, mm = function (x) { return (1000 * x).toFixed(x < 0.0005 ? 3 : 1); };
    $('cAir').textContent = a ? (a.fell ? 'a fall' : 'a jump') + (a.len != null ? ' of ' + a.len.toFixed(2) + ' m' + (a.fell ? '' : ', ' + a.rise.toFixed(2) + ' m high') : '') : '\u2013';
    $('cArc').textContent = a ? mm(a.dev) + ' mm' : '\u2013';
    $('cLand').textContent = im ? im.v.toFixed(1) + ' m/s from ' + im.drop.toFixed(2) + ' m' : '\u2013';
    $('cHard').textContent = im ? im.hard.toFixed(2) + (im.hard >= 1 ? ' (as hard as it gets)' : im.hard > 0 ? ' (taken deep)' : ' (nothing)') : '\u2013';
    $('cAcc').textContent = C.acc.toFixed(1) + ' g';
    $('cSlide').textContent = mm(C.slide) + ' mm';
    $('cReach').textContent = r ? (r.what === 'take' ? 'taken' : 'put') + ' at ' + r.h.toFixed(2) + ' m: ' + (r.hop ? 'a hop of ' + r.hop.toFixed(2) + ' m' : r.rise > 0.05 ? 'on the toes' : r.c > 0.6 ? 'a squat' : r.th > 0.15 ? (r.c > 0.1 ? 'a lean, knees bent' : 'a lean') : 'a reach') : '\u2013';
    $('cHand').textContent = r ? mm(r.off) + ' mm' : '\u2013';
    $('cLap').textContent = C.laps ? C.lastLap.toFixed(1) + ' s' + (C.missed ? ', ' + C.missed + ' missed' : '') : (C.lapT.toFixed(1) + ' s so far');
  }
  var STYLE_IDS = { bounce: 'sBounce', stride: 'sStride', arm: 'sArm', lean: 'sLean', step: 'sStep', snap: 'sSnap', life: 'sLife', weight: 'sWeight', ease: 'sEase' };
  function press(el, on) { el.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function syncUI() {
    [].forEach.call($('crowdN').children, function (b) { press(b, +b.dataset.n === crowdSet.n); }); [].forEach.call($('crowdMode').children, function (b) { press(b, b.dataset.m === crowdSet.mode); }); $('crowdRoom').hidden = !crowdSet.n; if (crowdSet.n) { var CW = crowdRoom(); [['crowdNear', 'near'], ['crowdFar', 'far']].forEach(function (q) { var r = $(q[0]); r.min = Math.ceil(CW.least * 20) / 20; r.max = Math.round((q[1] === 'far' ? 12 : 7) * CW.least * 10) / 10; r.step = 0.05; r.value = CW[q[1]]; $(q[0] + 'Out').textContent = CW[q[1]].toFixed(2) + ' m'; }); }
    var biped = ch.kind === 'biped', civil = !!ch.mount.civil, k;
    [].forEach.call($('chars').children, function (b) { press(b, b.dataset.ch === set.ch); });
    [].forEach.call($('terrain').children, function (b) { press(b, b.dataset.t === set.terrain); b.disabled = set.ladder || (b.dataset.t === 'course' && !ch.jumpH) || (!!ch.fish && b.dataset.t !== 'water'); });
    $('waterBox').hidden = set.terrain !== 'water';
    $('courseBox').hidden = !course; $('pilot').hidden = !course; press($('pilot'), pilotOn); $('takeBtn').hidden = !course || pilotOn || !course.bip;
    [].forEach.call($('presets').children, function (b) { press(b, b.dataset.p === set.preset); });
    [].forEach.call($('fps').children, function (b) { press(b, +b.dataset.f === set.fps); });
    $('speed').max = ch.vmax; $('speed').value = set.speed;
    $('speedOut').textContent = (set.ladder ? clamp(set.speed * 0.3, 0, 1.3) : set.speed).toFixed(2) + ' m/s';
    $('crouch').value = set.crouch; $('crouchOut').textContent = Math.round(set.crouch * 100) + '%'; $('crouch').disabled = set.ladder;
    for (k in STYLE_IDS) { $(STYLE_IDS[k]).value = set.style[k]; $(STYLE_IDS[k] + 'Out').textContent = (+set.style[k]).toFixed(2); }
    $('lifeRow').hidden = $('weightRow').hidden = $('mannerRow').hidden = $('mannerWhat').hidden = $('whoRow').hidden = $('lifeNote').hidden = !ch.human; $('whoOut').textContent = 'person ' + set.who; [].forEach.call($('mannerRow').children, function (b) { press(b, b.dataset.v === set.manner); });
    $('ladder').hidden = !biped; $('ladderNote').hidden = !biped; $('jump').disabled = set.ladder || set.down; $('ladder').disabled = set.down;
    press($('knock'), set.down); $('knock').textContent = set.down ? 'Get up' : 'Knock down';
    var noTurn = set.ladder || set.down;
    $('turnRound').disabled = noTurn; $('steerL').disabled = noTurn; $('steerR').disabled = noTurn; $('hit').disabled = noTurn;
    press($('ladder'), set.ladder); $('ladder').textContent = set.ladder ? 'Step off the ladder' : 'Climb a ladder';
    syncGen();
    $('holdSeg').hidden = !biped || civil; press($('armedOn'), set.armed); press($('armedOff'), !set.armed);
    $('kitSeg').hidden = !biped; $('reload').hidden = !biped || civil; $('ammoNote').hidden = !biped || civil || !!(M.KITS[set.kit] || {}).melee; $('fire').hidden = civil;
    [].forEach.call($('kitSeg').children, function (b) { b.hidden = !M.kitFits(ch, b.dataset.kit); press(b, b.dataset.kit === set.kit); b.disabled = set.ladder || set.down; });
    var tl = biped && (M.KITS[set.kit] || {}).tool; $('atWork').hidden = !tl; $('shoulder').hidden = !tl || tl === 'hammer'; press($('atWork'), !!set.work && set.speed <= 0.05); press($('shoulder'), !!set.shoulder); if (tl) $('fire').hidden = $('reload').hidden = true;
    $('fire').disabled = set.ladder || set.down || (biped && !set.armed && !(blade(set.kit) && blade(set.kit).cuts.draw)) || civil;
    $('reload').disabled = set.ladder || set.down || !set.armed;
    [].forEach.call($('dirSeg').children, function (b) { press(b, +b.dataset.dir === set.dir); b.disabled = set.ladder || set.down || !!F || (S && (S.mode === 'swim' || S.mode === 'fly')); });
    $('ride').hidden = !ch.saddle; $('ride').disabled = set.down || !!F; press($('ride'), !!rider); $('ride').textContent = rider ? 'Take the rider off' : 'Put a rider on';
    $('riderArmed').hidden = !rider; press($('riderArmed'), riderArmed); $('rideNote').hidden = !rider;
    $('ledge').hidden = !biped; $('ledge').disabled = set.down || set.ladder || !!F || (!!wall && S.mode !== 'ledge'); press($('ledge'), !!wall);
    $('ledge').textContent = S && S.mode === 'ledge' ? 'Climb up' : wall ? 'Walking to the wall' : 'Wall ahead';
    $('pounce').hidden = !ch.beast; $('pounce').disabled = set.down; $('gGallop').hidden = !ch.gait.gallop;
    $('sting').hidden = !(ch.arthro && ch.tail && ch.arthro.claw); $('sting').disabled = set.down; if (!ch.jumpH && !ch.fish && !ch.blob) $('jump').disabled = true; $('jump').textContent = ch.fish ? 'Dart' : ch.blob ? 'Hop' : 'Jump';
    var swimming = !!(S && S.mode === 'swim'), flying = !!(S && S.mode === 'fly');
    $('joints').hidden = !ch.fly || !!ch.arthro; press($('joints'), set.joints); $('swim').hidden = !ch.octo && !ch.fly; $('ink').hidden = !ch.octo; $('swim').disabled = set.down; $('ink').disabled = set.down; press($('swim'), (swimming || flying) && !swimDown);
    $('swim').textContent = ch.fly ? (!flying ? 'Take off' : swimDown ? 'Coming down' : 'Land') : !swimming ? 'Swim' : swimDown ? 'Sinking to the bottom' : 'Back to crawling';
    $('speed').max = swimming ? (ch.octo ? ch.octo.vswim : ch.fish ? ch.vmax : ch.swim.v) : flying ? ch.fly.vmax : ch.vmax; $('speed').value = set.speed;
    if (flying) ['hit', 'jump', 'turnRound', 'pounce'].forEach(function (id2) { $(id2).disabled = true; });
    if (swimming) { ['hit', 'knock', 'fire', 'turnRound'].forEach(function (id2) { $(id2).disabled = true; }); }
    if (biped && blade(set.kit)) $('reload').disabled = true; $('stanceSeg').hidden = !(biped && blade(set.kit) && blade(set.kit).two); [].forEach.call($('stanceSeg').children, function (b) { press(b, b.dataset.g === set.stance); b.disabled = !!F || set.ladder || set.down; });
    $('fire').textContent = biped && blade(set.kit) ? !set.armed && blade(set.kit).cuts.draw ? 'Draw and cut' : 'Slash' : ch.beast ? 'Bite' : ch.arthro ? (!ch.arthro.claw ? 'Sting' : ch.arthro.both ? 'Strike' : 'Pinch') : ch.octo ? 'Grab' : ch.fish || ch.blob ? 'Bite' : ch.worm ? (ch.worm.strike ? 'Strike' : 'Nothing to do') : 'Hold to fire';
    $('weaponNote').textContent = civil ? 'A person in plain clothes is the soldier\u2019s body dressed otherwise. A case hangs from the right hand and swings a little with the arm; a case on wheels is pulled by its handle, its axle on the ground behind wherever the ground is, and is not run with.' : ch.fly ? (ch.arthro ? 'The abdomen is a chain that hangs behind and curls round from below to sting. In the air the wings beat faster the harder they work, the body banks into turns, and the legs hang and trail. The crouch slider sets the height.'
        : 'The head follows the pointer and bites. In the air the dragon cannot hang still: it keeps at least 5 m/s, beats harder when slow or climbing, and glides when fast or coming down. Neck and tail are the same chains as on the ground. The crouch slider sets the height.')
      : ch.arthro && ch.arthro.look === 'mantis' ? 'The forelegs are held folded, drift towards the pointer, and strike together. Standing, it rocks like a leaf.' : ch.octo ? 'On the bottom each arm is planted, lifted and planted again like a leg, and drawn as one curve. Grab lifts the nearest arm and reaches for the pointer. Swimming is by jets, mantle first, with the arms trailing as eight sprung chains. The crouch slider sets the swimming depth.' : ch.arthro ? 'The claws drift towards the pointer, and the nearer one shoots out to pinch. The sting whips the tail over the head onto the pointer, as far as it reaches. The tail is a chain of sprung links with a rest shape that curls forward.' : ch.beast ? 'The head follows the pointer. A bite shoots the neck out and snaps the jaws. A pounce is a leap along the way it faces that lands jaws first. The tail is a chain of sprung links.' : biped && blade(set.kit) && blade(set.kit).two ? 'Both hands are on the hilt. Stowed, the sword goes back into its scabbard at the left hip: the left hand holds the mouth of it and draws it back while the blade comes out. Whatever else he is to take comes when the blade is home.' : biped ? 'Weapons are separate objects with grip points. Stowed, the rifle goes across the back and pistols into hip holsters. Firing an empty weapon reloads it.'
      : ch.kind === 'hex' ? 'The turret tracks the pointer all the way round. Recoil pushes the gun back and tips the body.'
      : ch.kind === 'quad' ? 'The gun is fixed under the head, which turns to track the pointer. Recoil pushes it back and tips the body.'
      : 'The hull turns on the hips to track the pointer. Recoil pushes each gun back and tips the body.';
    $('gRun').textContent = ch.kind === 'quad' && ch.legs.length > 2 ? 'Trot' : ch.gait.run ? 'Run' : 'Fast';
    // hands and fists
    var fighting = !!F, off = set.ladder || set.down || fighting, carrying = !!(S && S.carry);
    $('actGroup').hidden = !biped;
    $('throw').disabled = off || carrying || guardOn;
    $('crate').disabled = off || guardOn; press($('crate'), carrying); $('crate').textContent = carrying ? 'Put the crate down' : 'Pick up a crate';
    $('guard').disabled = off || carrying; press($('guard'), guardOn); $('guard').textContent = guardOn ? 'Fists down' : 'Fists up';
    ['pJab', 'pCross', 'pHook'].forEach(function (id2) { $(id2).disabled = off || !guardOn; });
    $('fight').hidden = !FT; $('fightNote').hidden = !FT; press($('fight'), fighting && !F.wait); $('fight').textContent = fighting && !F.wait ? 'Stop the fight' : 'Start a fistfight'; press($('fence'), fighting && !!F.wait); $('fence').textContent = fighting && F.wait ? 'Stop the fight' : 'Start a sword fight'; $('fight').disabled = fighting && !!F.wait; $('fence').disabled = fighting && !F.wait;
    if (fighting) {
      ['speed', 'crouch', 'gStand', 'gWalk', 'gRun', 'turnRound', 'steerL', 'steerR', 'jump', 'hit', 'knock', 'ladder', 'fire', 'reload', 'armedOn', 'armedOff'].forEach(function (id2) { $(id2).disabled = true; });
      [].forEach.call($('kitSeg').children, function (b) { b.disabled = true; });
    } else ['speed', 'gStand', 'gWalk', 'gRun', 'knock', 'armedOn', 'armedOff'].forEach(function (id2) { $(id2).disabled = false; });
    if (!fighting && (carrying || guardOn)) { $('fire').disabled = true; $('reload').disabled = true; }
    press($('viewSide'), set.view === 'side'); press($('view34'), set.view !== 'side');
    press($('pause'), set.paused); $('pause').textContent = set.paused ? 'Play' : 'Pause';
    press($('slow'), set.slow); $('overlays').checked = set.overlays; $('legend').hidden = !set.overlays || set.ladder;
    $('hint').textContent = F ? 'Both fighters run on the same motion core. The pointer does nothing here.' : set.down ? 'The body is a ragdoll now: bone lengths, joint limits, gravity and the ground.' : set.ladder ? 'The speed slider sets the climbing speed.'
      : set.view !== 'side' ? 'The pointer picks a spot around the character and the upper body turns to aim at it. Press to fire.'
      : blade(set.kit) && blade(set.kit).two && ch.kind === 'biped' ? set.armed ? 'Both hands on the hilt. Press, or key 1, to slash, and again to cut back; 2 chops, 3 thrusts, 4 comes up from below. Arrow keys steer.' : blade(set.kit).cuts.draw ? 'In its scabbard. Press to draw it and cut in one.' : 'In its scabbard. Ready draws it.'
      : S.kit === 'sword' && set.armed && ch.kind === 'biped' ? 'Sword and shield. Press, or key 1, to slash, and again to cut back; 2 chops, 3 thrusts; hold B to bring the shield up. Arrow keys steer.'
      : guardOn ? 'Fists up. Keys 1, 2 and 3 throw a jab, a cross and a hook at the pointer. F lowers the fists.'
      : ch.fly ? (S.mode === 'fly' ? 'Flying. Speed sets the pace, the crouch slider the height, arrow keys steer. S comes down to land.' : 'S takes off. ' + (ch.arthro ? 'Press to sting at the pointer.' : 'Press to bite, P to pounce.'))
      : ch.octo ? (S.mode === 'swim' ? 'Swimming by jets. Speed sets the pace, the crouch slider the depth, arrow keys steer, I squirts ink.' : 'Press to grab at the pointer with the nearest arm. S swims, I squirts ink, arrow keys steer.')
      : ch.arthro && ch.arthro.both ? 'The forelegs follow the pointer. Press to strike with both, arrow keys to steer.'
      : ch.arthro ? 'The claws follow the pointer. Press to pinch, T to sting at the pointer, arrow keys to steer.'
      : ch.beast ? 'It watches the pointer. Press to bite, P to pounce at the pointer, Space to jump, arrow keys to steer.'
      : ch.kind === 'biped' ? 'Point to aim, press to fire. Space jumps, arrow keys steer. G throws a grenade at the pointer, C lifts a crate, F puts the fists up.'
      : 'Move the pointer over the stage to aim. Press to fire. Space to jump, arrow keys to steer.';
  }
  function setSpeed(v) { set.speed = clamp(v, 0, S.mode === 'swim' ? (ch.octo ? ch.octo.vswim : ch.fish ? ch.vmax : ch.swim.v) : S.mode === 'fly' ? ch.fly.vmax : ch.vmax); syncUI(); }

  $('chars').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; set.ch = b.dataset.ch; gen = { wear: {}, colors: {}, build: 1, height: null }; reset(false); });

  // ------------------------------------------------------------- who a person is
  var GEN_LABEL = { shape: 'Body', hair: 'Hair', hat: 'Hat', hood: 'Hood', coat: 'Coat', skirt: 'Skirt', sleeves: 'Sleeves', legs: 'Legs', band: 'Bright band', tank: 'Air tank', pack: 'Backpack', boots: 'Boots', box: 'Case' };
  var GEN_VALUE = { m: 'a man\u2019s', f: 'a woman\u2019s', none: 'none', on: 'yes', 'short': 'short', 'long': 'long', bun: 'a bun', tail: 'a tail', hard: 'hard hat', cap: 'peaked cap', lab: 'lab coat', knee: 'to the knee', bare: 'bare', brief: 'briefcase', tool: 'tool box' };
  var GEN_COLS = [['skin', 'Skin'], ['hair', 'Hair'], ['top', 'Top'], ['suit', 'Trousers'], ['skirt', 'Skirt'], ['shoe', 'Shoes'], ['hat', 'Hat'], ['pack', 'Pack'], ['box', 'Case']];
  var GEN_PRESET = {
    person: ['person', {}, {}, 1, null], woman: ['woman', {}, {}, 1, null],
    red: ['woman', { skirt: 'knee', legs: 'bare', sleeves: 'short' }, { top: '#b3202e', shoe: '#8f1a26', hair: '#2a1a14' }, 0.94, 1.64],
    tourist: ['person', { hat: 'cap', sleeves: 'short', legs: 'short', pack: 'on' }, { top: '#d8793a', suit: '#b9a57e', hat: '#2f6690', pack: '#3f7a4d', shoe: '#8a8f96' }, 1.08, 1.74],
    worker: ['person', { hat: 'hard', band: 'on', boots: 'on', hair: 'none', box: 'tool' }, { top: '#d9702a', suit: '#39414f', shoe: '#2c2622', box: '#3b6ea8' }, 1.12, 1.76],
    doctor: ['woman', { coat: 'lab', hair: 'bun' }, { top: '#f1f3f4', suit: '#3f6f8f', hair: '#7a4a2a' }, 0.96, 1.63]
  };
  var SKINS = ['#f1c9a5', '#dcae8e', '#c68e68', '#a56b46', '#7a4a2e', '#4f2f1f'], HAIRS = ['#17120f', '#3a2a1f', '#5a3620', '#8a5a2e', '#c9a24a', '#8d8f93', '#a23a1e'];
  var CLOTH = ['#b3202e', '#d8793a', '#e3c62f', '#3f7a4d', '#2f6690', '#4c5a73', '#3b4252', '#6a4a7c', '#8a5a78', '#eef0f2', '#22252b', '#b9a57e', '#6b4a2f'];
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function anyone() {
    var f = Math.random() < 0.5, w = { shape: f ? 'f' : 'm', hair: pick(f ? ['long', 'long', 'bun', 'tail', 'short'] : ['short', 'short', 'short', 'none', 'tail']) }, c = { skin: pick(SKINS), hair: pick(HAIRS), top: pick(CLOTH), suit: pick(CLOTH), shoe: pick(['#1e1e22', '#2c2622', '#8a8f96', '#6b4a2f', '#eef0f2']) };
    c.glove = c.skin;
    if (Math.random() < 0.2) { w.hat = 'cap'; c.hat = pick(CLOTH); }
    if (Math.random() < 0.3) w.sleeves = 'short';
    if (f && Math.random() < 0.45) { w.skirt = pick(['short', 'knee', 'knee', 'long']); w.legs = 'bare'; if (Math.random() < 0.5) c.skirt = pick(CLOTH); }
    else if (Math.random() < 0.2) w.legs = 'short';
    if (Math.random() < 0.15) w.coat = 'long';
    if (Math.random() < 0.2) { w.pack = 'on'; c.pack = pick(CLOTH); }
    return [f ? 'woman' : 'person', w, c, Math.round((0.85 + 0.4 * Math.random()) * 100) / 100, Math.round(((f ? 1.52 : 1.62) + 0.22 * Math.random()) * 100) / 100];
  }
  function genSpec() {                                              // what CLIo's models.json takes
    var m = { character: ch.id }, o = {}, k, n = 0, base = R.wearOf(ch.id), wear = {}, cols = {};
    if (set.kit && set.kit !== ch.mount.kit) m.kit = set.kit;
    for (k in gen.wear) if (R.OPTIONS[k] && R.OPTIONS[k].indexOf(gen.wear[k]) >= 0 && gen.wear[k] !== base[k]) { wear[k] = gen.wear[k]; n++; }
    if (n) m.wear = wear;
    if (gen.build && Math.abs(gen.build - 1) > 0.004) m.build = gen.build;
    if (Math.abs(heightNow() - MAN) > 0.004) m.height = heightNow();
    n = 0; for (k in gen.colors) if (gen.colors[k] && gen.colors[k] !== R.PAL[ch.id][k]) { cols[k] = gen.colors[k]; n++; }
    o.motion = Object.keys(m).length === 1 ? ch.id : m;
    if (n) o.colors = cols;
    return o;
  }
  function genBuildUI() {
    var k, h = '';
    for (k in R.OPTIONS) h += '<label>' + GEN_LABEL[k] + '<select data-o="' + k + '">' + R.OPTIONS[k].map(function (v) { return '<option value="' + v + '">' + (GEN_VALUE[v] || v) + '</option>'; }).join('') + '</select></label>';
    $('genOpts').innerHTML = h;
    $('genCols').innerHTML = GEN_COLS.map(function (c) { return '<label>' + c[1] + '<input type="color" data-c="' + c[0] + '"></label>'; }).join('');
  }
  function syncGen() {
    var on = civilNow(); $('genGroup').hidden = !on; if (!on) return;
    var w = R.wearOf(ch.id, gen.wear), pal = R.PAL[ch.id];
    [].forEach.call($('genOpts').querySelectorAll('select'), function (s) { s.value = w[s.dataset.o]; });
    [].forEach.call($('genCols').querySelectorAll('input'), function (i) { var k = i.dataset.c; i.value = gen.colors[k] || pal[k] || (k === 'skirt' ? (gen.colors.top || pal.top) : k === 'hat' ? '#f2c230' : '#22252b'); });
    $('genBuild').value = gen.build; $('genBuildOut').textContent = (+gen.build).toFixed(2);
    $('genHeight').value = heightNow(); $('genHeightOut').textContent = heightNow().toFixed(2) + ' m';
    $('genOut').value = '"someone": ' + JSON.stringify(genSpec());
  }
  genBuildUI();
  $('genOpts').addEventListener('change', function (e) { var s = e.target; if (!s.dataset.o) return; gen.wear[s.dataset.o] = s.value; syncUI(); });
  $('genCols').addEventListener('input', function (e) { var i = e.target; if (!i.dataset.c) return; gen.colors[i.dataset.c] = i.value; if (i.dataset.c === 'skin' && R.PAL[ch.id].glove === R.PAL[ch.id].skin) gen.colors.glove = i.value; $('genOut').value = '"someone": ' + JSON.stringify(genSpec()); });
  $('genBuild').addEventListener('input', function () { gen.build = +this.value; syncGen(); });
  $('genHeight').addEventListener('input', function () { gen.height = +this.value; syncGen(); });
  $('genReset').addEventListener('click', function () { gen = { wear: {}, colors: {}, build: 1, height: null }; syncUI(); });
  $('genCopy').addEventListener('click', function () { var t = $('genOut'); t.select(); try { navigator.clipboard.writeText(t.value); } catch (err) { try { document.execCommand('copy'); } catch (e2) { /* the text is selected: Ctrl+C */ } } });
  $('genPresets').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var g = b.dataset.g === 'random' ? anyone() : GEN_PRESET[b.dataset.g], was = set.ch;
    gen = { wear: JSON.parse(JSON.stringify(g[1])), colors: JSON.parse(JSON.stringify(g[2])), build: g[3], height: g[4] };
    set.ch = g[0]; if (was !== set.ch) reset(false); else syncUI();
  });
  $('crowdN').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; crowdSet.n = +b.dataset.n; if (crowdSet.n && set.view === 'side') { set.view = '34'; } crowdBuild(); syncUI(); });
  $('crowdNear').addEventListener('input', function () { crowdSet.near = +this.value; if (crowdSet.far && crowdSet.far < crowdSet.near) crowdSet.far = crowdSet.near; crowdBuild(); syncUI(); }); $('crowdFar').addEventListener('input', function () { crowdSet.far = +this.value; if (crowdRoom().near > crowdSet.far) crowdSet.near = crowdSet.far; crowdBuild(); syncUI(); });
  $('crowdMode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; crowdSet.mode = b.dataset.m; crowdBuild(); syncUI(); });
  $('speed').addEventListener('change', function () { if (crowd && crowd.mode === 'shared') crowdBuild(); });
  $('terrain').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; set.terrain = b.dataset.t; reset(true); });
  $('presets').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var p = PRESETS[b.dataset.p]; set.preset = b.dataset.p;
    set.style = { bounce: p.bounce, stride: p.stride, arm: p.arm, lean: p.lean, step: p.step, snap: p.snap, life: set.style.life, weight: set.style.weight, ease: set.style.ease };
    set.fps = p.fps; set.crouch = p.crouch || 0; held = null; syncUI();
  });
  $('fps').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; set.fps = +b.dataset.f; held = null; syncUI(); });
  $('speed').addEventListener('input', function () { setSpeed(+this.value); });
  $('crouch').addEventListener('input', function () { set.crouch = +this.value; syncUI(); });
  Object.keys(STYLE_IDS).forEach(function (k) {
    $(STYLE_IDS[k]).addEventListener('input', function () { set.style[k] = +this.value; set.preset = ''; syncUI(); });
  });
  $('who').addEventListener('click', function () { set.who = 1 + Math.floor(Math.random() * 998); if (S) M.setSeed(S, set.who); syncUI(); });
  $('mannerRow').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; set.manner = b.dataset.v; if (S && ch.human) M.manner(S, set.manner); syncUI(); });
  $('gStand').addEventListener('click', function () { setSpeed(0); });
  $('gWalk').addEventListener('click', function () { setSpeed(B.walkSpeed(ch)); });
  $('gRun').addEventListener('click', function () { setSpeed(B.runSpeed(ch)); });
  $('gGallop').addEventListener('click', function () { setSpeed(0.75 * ch.vmax); });
  $('pounce').addEventListener('click', pounceNow);
  $('ledge').addEventListener('click', ledgeNow);
  $('ride').addEventListener('click', rideNow);
  $('riderArmed').addEventListener('click', function () { riderArmed = !riderArmed; syncUI(); });
  $('dirSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; set.dir = +b.dataset.dir; if (set.speed < 0.1) set.speed = B.walkSpeed(ch); clearStrip(); syncUI(); });
  $('sting').addEventListener('click', stingNow);
  $('swim').addEventListener('click', swimNow);
  $('ink').addEventListener('click', function () { if (ch.octo) inkOnce = true; });
  $('ladder').addEventListener('click', function () { if (F) return; guardOn = false; toggleLadder(!set.ladder); });
  $('jump').addEventListener('click', function () { if (!F) jumpOnce = true; });
  $('pilot').addEventListener('click', function () { pilotOn = !pilotOn; if (course) { course.sent = -1; } syncUI(); });
  $('takeBtn').addEventListener('click', function () { takeOnce = true; });
  $('joints').addEventListener('click', function () { set.joints = !set.joints; syncUI(); });
  $('knock').addEventListener('click', function () { if (F) return; if (set.down) getUp(); else { guardOn = false; knockDown(); } });
  $('hit').addEventListener('click', function () { if (!set.down && !set.ladder && !F) hitOnceNow(); });
  $('turnRound').addEventListener('click', function () { if (set.down || set.ladder || F) return; set.heading = M.wrapPi((set.heading != null ? set.heading : S.h) + Math.PI); });
  function steerHold(btn, dir) {
    function on(e) { if (btn.disabled) return; set.steer = dir; set.heading = null; try { btn.setPointerCapture(e.pointerId); } catch (err) {} }
    function offFn() { if (set.steer === dir) { set.steer = 0; set.heading = S.h; } }
    btn.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { btn.addEventListener(n, offFn); });
    btn.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { set.steer = dir; set.heading = null; } });
    btn.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') offFn(); });
  }
  steerHold($('steerL'), -1); steerHold($('steerR'), 1);
  $('armedOn').addEventListener('click', function () { set.armed = true; syncUI(); });
  $('armedOff').addEventListener('click', function () { set.armed = false; syncUI(); });
  $('kitSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; set.kit = b.dataset.kit; set.armed = true; if ((M.KITS[set.kit] || {}).tool) { set.work = true; set.speed = 0; } clearStrip(); syncUI(); });
  $('atWork').addEventListener('click', function () { set.work = !(set.work && set.speed <= 0.05); if (set.work) set.speed = 0; syncUI(); }); $('shoulder').addEventListener('click', function () { set.shoulder = !set.shoulder; syncUI(); });
  $('stanceSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; set.stance = b.dataset.g; syncUI(); });
  $('reload').addEventListener('click', function () { reloadOnce = true; });
  $('throw').addEventListener('click', throwNow);
  $('crate').addEventListener('click', crateNow);
  $('guard').addEventListener('click', function () { guardNow(!guardOn); });
  $('pJab').addEventListener('click', function () { punchNow('jab'); });
  $('pCross').addEventListener('click', function () { punchNow('cross'); });
  $('pHook').addEventListener('click', function () { punchNow('hook'); });
  $('fight').addEventListener('click', function () { fightNow(!F); }); $('fence').addEventListener('click', function () { fightNow(!F, true); });
  $('viewSide').addEventListener('click', function () { set.view = 'side'; syncUI(); });
  $('view34').addEventListener('click', function () { set.view = '34'; syncUI(); });
  $('pause').addEventListener('click', function () { set.paused = !set.paused; syncUI(); });
  $('slow').addEventListener('click', function () { set.slow = !set.slow; syncUI(); });
  $('overlays').addEventListener('change', function () { set.overlays = this.checked; syncUI(); });
  $('sampleParts').addEventListener('click', sampleParts);
  $('clearParts').addEventListener('click', function () { IMG[ch.id] = {}; clearStrip(); syncSlots(); });
  $('drawing').addEventListener('change', function () { if (this.files && this.files[0]) loadDrawing(this.files[0]); this.value = ''; });
  $('saveDrawing').addEventListener('click', function () {
    if (!downloads) return;
    var note = $('drawingNote');
    downloads.save({ filename: ch.id + '_template.svg', data: new Blob([B.svgTemplate(ch)], { type: 'image/svg+xml' }) })
      .then(function () { note.textContent = 'Saved. Open it in Inkscape, draw each part in the layer that has its name, save, and load the file here.'; }, function () { note.textContent = 'Nothing was saved.'; });
  });
  $('saveModel').addEventListener('click', function () {
    if (!downloads) return;
    var note = $('modelNote'), kit = ch.mount.type === 'held' && set.kit !== ch.mount.kit ? set.kit : null, rig = B.rig(ch, { kit: kit }), enc = new TextEncoder();
    var zip = B.zip([{ name: rig.name + '.glb', data: B.glbTemplate(ch, { kit: kit, name: rig.name }) }, { name: rig.name + '.rig.json', data: enc.encode(JSON.stringify(rig, null, 1) + '\n') },
      { name: 'README.txt', data: enc.encode(['CLIo Motion 3D template: ' + rig.name, '',
        rig.name + '.rig.json  the skeleton as data: ' + rig.joints.length + ' joints, in the template pose. The Blender add-on (tools/blender/clio_motion_blender.py',
        '                      in the repository) builds the armature and a stand-in model from it, checks your model and exports it.',
        rig.name + '.glb       the same skeleton with the stand-in model, skinned, for any other program.', '',
        'Model round the skeleton and keep the bones\' names. Export a .glb, then in Gait Bench choose "Put the clips on my model",',
        'or run: node tools/gaitbake.js ' + ch.id + (kit ? ' --kit ' + kit : '') + ' --model your.glb', '',
        'https://github.com/eryxgames/clio-motion', ''].join('\n')) }]);
    downloads.save({ filename: rig.name + '_template3d.zip', data: new Blob([zip]) })
      .then(function () { note.textContent = 'Saved the skeleton and stand-in model of the ' + ch.label.toLowerCase() + (kit ? ' (' + kit + ')' : '') + '.'; }, function () { note.textContent = 'Nothing was saved.'; });
  });
  $('fitModel').addEventListener('change', function () {
    var file = this.files && this.files[0], note = $('modelNote'); this.value = '';
    if (!file || !downloads) return;
    var rd = new FileReader(), c0 = ch, kit = ch.mount.type === 'held' && set.kit !== ch.mount.kit ? set.kit : null;
    note.textContent = 'Baking clips for ' + file.name + '.';
    rd.onerror = function () { note.textContent = 'That file could not be read.'; };
    rd.onload = function () {
      setTimeout(function () {
        var fit;
        try { fit = B.glbFit(c0, B.recordAll(c0, { style: set.style, frames: 8, kit: kit, manner: c0.human ? set.manner : '' }), new Uint8Array(rd.result), { kit: kit }); }
        catch (e) { note.textContent = 'That model could not be read (' + (e && e.message ? e.message : e) + ').'; return; }
        var rep = fit.report, warn = rep.warnings.length ? ' ' + rep.warnings.join(' ') : '';
        if (!fit.glb) { note.textContent = rep.errors.join(' '); return; }
        // in a zip, like the other exports: not every view that can save files will save a bare .glb
        var base = file.name.replace(/\.glb$/i, '') + '_clips';
        downloads.save({ filename: base + '.zip', data: new Blob([B.zip([{ name: base + '.glb', data: fit.glb }])]) })
          .then(function () { note.textContent = 'Saved ' + base + '.glb (in a zip): ' + rep.clips + ' clips on the ' + rep.joints + ' joints of ' + file.name + '.' + warn; }, function () { note.textContent = 'Nothing was saved.' + warn; });
      }, 30);
    };
    rd.readAsArrayBuffer(file);
  });
  function typing(e) { var t = e.target && e.target.tagName; return t === 'BUTTON' || t === 'INPUT' || t === 'LABEL' || t === 'SELECT' || t === 'TEXTAREA'; }
  document.addEventListener('keydown', function (e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var free = !set.ladder && !set.down && !F;
    // letters and digits work wherever the focus is (there is nothing to type into on this page)
    if (e.code === 'KeyW' || e.code === 'KeyX' || e.code === 'KeyQ' || e.code === 'KeyE') { if (free) { set.dir = e.code === 'KeyW' ? 0 : e.code === 'KeyX' ? 180 : e.code === 'KeyQ' ? -90 : 90; if (set.speed < 0.1) set.speed = B.walkSpeed(ch); syncUI(); } return; }
    if (e.code === 'KeyL') { ledgeNow(); return; }
    if (e.code === 'KeyB') { blockHeld = true; return; }
    if (e.code === 'KeyP') { pounceNow(); return; }
    if (e.code === 'KeyT') { stingNow(); return; }
    if (e.code === 'KeyS') { swimNow(); return; }
    if (e.code === 'KeyI') { if (ch.octo) inkOnce = true; return; }
    if (e.code === 'KeyG') { throwNow(); return; }
    if (e.code === 'KeyC') { crateNow(); return; }
    if (e.code === 'KeyE') { if (course) takeOnce = true; return; }
    if (e.code === 'KeyF') { guardNow(!guardOn); return; }
    if (/^Digit[1-4]$/.test(e.code)) { punchNow({ Digit1: 'jab', Digit2: 'cross', Digit3: 'hook', Digit4: 'low' }[e.code]); return; }
    if (typing(e)) return;
    if (e.code === 'Space') { if (free) jumpOnce = true; e.preventDefault(); }
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { if (free) { set.steer = e.code === 'ArrowLeft' ? -1 : 1; set.heading = null; } e.preventDefault(); }
  });
  document.addEventListener('keyup', function (e) {
    if (e.code === 'KeyB') blockHeld = false;
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && set.steer) { set.steer = 0; set.heading = S.h; }
  });

  var fireBtn = $('fire');
  fireBtn.addEventListener('pointerdown', function (e) { if (fireBtn.disabled) return; firing = true; try { fireBtn.setPointerCapture(e.pointerId); } catch (err) {} });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { fireBtn.addEventListener(n, function () { firing = false; }); });
  fireBtn.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') fireOnce = true; });

  // the last place pointed at is remembered for a while, so that a button outside the stage can still use it
  function aimAt(e) { var r = stage.getBoundingClientRect(); aimScreen = [e.clientX - r.left, e.clientY - r.top]; lastAim = { p: aimWorld(), t: performance.now() }; }
  stage.addEventListener('pointermove', aimAt);
  stage.addEventListener('pointerdown', function (e) { aimAt(e); if (!$('fire').disabled && !F) firing = true; });   // (a disabled Fire button also blocks stage fire)
  ['pointerup', 'pointercancel'].forEach(function (n) { stage.addEventListener(n, function () { firing = false; }); });
  stage.addEventListener('pointerleave', function (e) { firing = false; if (e.pointerType === 'mouse') aimScreen = null; });

  function resize() {
    var box = $('stageBox');
    W = Math.max(box.clientWidth, 100); H = Math.max(box.clientHeight, 100); dpr = Math.min(window.devicePixelRatio || 1, 2);
    stage.width = Math.round(W * dpr); stage.height = Math.round(H * dpr);
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('stageBox'));
  window.addEventListener('resize', resize);
  new MutationObserver(readTokens).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', readTokens);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(readTokens);

  // ---------------------------------------------------------------- loop
  var lastT = 0, uiClock = 0, DT = 1 / 120, pace = 1 / 60, late = 0, uiCarry = false, uiKd = 0;
  function frame(now) {
    var real = Math.min((now - lastT) / 1000, 0.1); lastT = now;
    var wantYaw = set.view === 'side' ? 0 : -0.5, wantPit = set.view === 'side' ? 0 : 0.28, kk = 1 - Math.exp(-real * 7);
    cam.yaw += (wantYaw - cam.yaw) * kk; cam.pit += (wantPit - cam.pit) * kk;
    if (Math.abs(cam.yaw - wantYaw) < 0.002) { cam.yaw = wantYaw; cam.pit = wantPit; }
    if (!set.paused) {
      // even steps for even pictures, though the browser may tell us of them a little early or late
      pace = Math.abs(real - pace) > 0.4 * pace ? real : pace + 0.08 * (real - pace); late += real - pace; var dt = Math.max(pace + 0.1 * late, 0); late -= dt - pace; if (Math.abs(late) > 0.03) late = 0;
      dt *= set.slow ? 0.25 : 1; var ns = Math.max(1, Math.round(dt / DT)); if (dt > 1e-9) for (var is = 0; is < ns; is++) simStep(dt / ns);
    }
    render(); drawFootfall();
    uiClock += real;
    if (uiClock > 0.12) {
      uiClock = 0; var st = S.stats;
      $('rGait').textContent = st.gait === 'Standing' ? 'Idle' : st.gait; $('rSpeed').textContent = st.v.toFixed(2);
      $('rFr').textContent = S.mode === 'ladder' ? 'n/a' : st.Fr.toFixed(2);
      if (course) courseReadings();
      crowdReadings();
      if (set.terrain === 'water') waterReadings(st);
      $('rStride').textContent = st.stride.toFixed(2); $('rSteps').textContent = Math.round(st.steps);
      $('rDuty').textContent = Math.round(st.duty * 100);
      var cNow = !!S.carry;
      if (cNow !== uiCarry || (F && F.fighters[0].stats.knockdowns + F.fighters[1].stats.knockdowns !== uiKd)) {
        uiCarry = cNow; uiKd = F ? F.fighters[0].stats.knockdowns + F.fighters[1].stats.knockdowns : 0; syncUI();
        if (F) $('hint').textContent = 'Both fighters run on the same motion core. Knockdowns scored: orange ' + F.fighters[0].stats.knockdowns + ', blue ' + F.fighters[1].stats.knockdowns + '.';
      }
      if (st.ammo && S.kit && !M.KITS[S.kit].civil) {
        var cap = M.PROPS[M.KITS[S.kit].props[0]].rounds;
        $('ammoNote').textContent = 'Rounds ' + st.ammo.join(' + ') + ' of ' + cap + (st.ammo.length > 1 ? ' each' : '') + (st.action === 'reload' ? ', reloading' : '');
      }
    }
    requestAnimationFrame(frame);
  }

  readTokens(); resize();
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) set.paused = true;
  reset(boot.speed != null);
  requestAnimationFrame(function (t) { lastT = t; requestAnimationFrame(frame); });
})();
