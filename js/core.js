// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Motion core. No DOM, no rendering, no engine calls: it turns a character
   description and an input (speed, crouch, aim, fire) into joint positions.
   Units: metres, seconds, radians.
   Axes: x forward, y up, z to the character's right (the near side in a side view).
   A 2D game uses x and y; a 3D game uses all three. The maths is the same. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MotionCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var G = 9.81, TAU = Math.PI * 2;

  // ---------------------------------------------------------------- helpers
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function frac(x) { return x - Math.floor(x); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function towards(a, b, t) { var c = lerp3(a, b, t); return mul(c, 1 / (len(c) || 1)); }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function decay(rate, dt) { return 1 - Math.exp(-rate * dt); }

  // A damped spring: the one piece of real-time physics used everywhere
  // (ground following, lean, aim, recoil, backpack and tail).
  function spring(s, target, omega, zeta, dt) {
    if (omega * dt > 0.8) { var n = Math.ceil(2 * omega * dt), k; for (k = 0; k < n; k++) spring(s, target, omega, zeta, dt / n); return; }      // a stiff one and a long step: it would swing ever wider
    var a = -2 * zeta * omega * s.v - omega * omega * (s.x - target);
    s.v += a * dt; s.x += s.v * dt;
  }

  // The same on its way back to nothing, without swinging, worked out exactly: for one so stiff that a long step would upset it
  function settle(s, omega, dt) { var x = Math.exp(-omega * dt), c = s.v + omega * s.x; s.x = (s.x + c * dt) * x; s.v = c * x - omega * s.x; }

  // Two-bone inverse kinematics. Works unchanged in 2D and 3D: the joint
  // bends in the plane that holds root, target and the pole direction.
  function ik2(root, target, l1, l2, pole) {
    var d = sub(target, root), dist = len(d);
    var maxR = (l1 + l2) * 0.999, minR = Math.abs(l1 - l2) + 1e-4;
    var reach = clamp(dist, minR, maxR);
    var dir = dist > 1e-6 ? mul(d, 1 / dist) : [0, -1, 0];
    var cosA = clamp((l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach), -1, 1);
    var sinA = Math.sqrt(1 - cosA * cosA);
    var perp = sub(pole, mul(dir, dot(pole, dir))), pl = len(perp);
    perp = pl > 1e-6 ? mul(perp, 1 / pl) : [1, 0, 0];
    return {
      mid: add(root, add(mul(dir, l1 * cosA), mul(perp, l1 * sinA))),
      end: add(root, mul(dir, reach))
    };
  }

  // ------------------------------------------------------------- characters
  // Everything that differs between a soldier and a spider mech is data.
  function leg(name, side, attach, rest, upper, lower, pole, foot) {
    return { name: name, side: side, attach: attach, rest: rest, upper: upper, lower: lower, pole: pole, foot: foot || null };
  }
  var HUMAN_FOOT = { fb: 0.15, hb: 0.06, toe: 0.07, ah: 0.08, heelLift: 1.05, strike: 0.28 };
  var RAPTOR_FOOT = { fb: 0.12, hb: 0.02, toe: 0.15, ah: 0.24, heelLift: 0.9, strike: 0.15 };     // walks on its toes: the 'ankle' is high off the ground
  var MECH_FOOT = { fb: 0.50, hb: 0.30, toe: 0.22, ah: 0.26, heelLift: 0.55, strike: 0.10 };

  var CHARACTERS = {
    soldier: {
      id: 'soldier', label: 'Soldier', kind: 'biped', L: 0.92, rootHeight: 0.89, crouchDrop: 0.40, runDrop: -0.022,
      vmax: 6.5, viewH: 2.25, jumpH: 0.45, bob: 1, sway: 1, liftWalk: 0.075, liftRun: 0.30, runStride: 1,
      legs: [
        leg('R', 1, [0, 0, 0.10], [0.02, 0.10], 0.44, 0.43, [1, 0, 0], HUMAN_FOOT),
        leg('L', -1, [0, 0, -0.10], [0.02, -0.10], 0.44, 0.43, [1, 0, 0], HUMAN_FOOT)
      ],
      gait: { walk: { phases: [0, 0.5], duty: [0.66, 0.58] }, run: { phases: [0, 0.5], duty: [0.37, 0.25] }, frRun: 0.5, frMax: 5 },
      human: true,        // walks and runs as people do: see 'People' below
      tall: 0.022,        // how much higher than rootHeight the hips are held when nothing is being done but standing, walking or running (m)
      torso: { len: 0.50, neck: 0.13, headR: 0.115, shoulderW: 0.19 },
      arms: { upper: 0.29, lower: 0.27 },
      // in water: how fast it swims, and its weight for its size against water's (with kit, a little more: it has to work to stay up)
      swim: { v: 1.2, density: 1.01 },
      mount: { type: 'held', kit: 'rifle', omega: 38, aimOmega: 16, min: -0.9, max: 1.1, yaw: 1.0 },
      fight: { stance: [[-0.17, 0.05], [0.16, -0.03]] }       // on guard: right foot back, left foot forward
    },
    mech: {
      id: 'mech', label: 'Heavy mech', kind: 'mech', loose: 0.6, L: 2.6, rootHeight: 2.8, crouchDrop: 0.32, runDrop: 0.04,
      vmax: 5.4, viewH: 6.4, jumpH: 0.16, bob: 1.1, sway: 1, liftWalk: 0.09, liftRun: 0.18, runStride: 1.1,
      legs: [
        leg('R', 1, [0, 0, 0.60], [0.10, 0.62], 1.35, 1.50, [-1, 0.1, 0], MECH_FOOT),
        leg('L', -1, [0, 0, -0.60], [0.10, -0.62], 1.35, 1.50, [-1, 0.1, 0], MECH_FOOT)
      ],
      gait: { walk: { phases: [0, 0.5], duty: [0.70, 0.60] }, run: { phases: [0, 0.5], duty: [0.46, 0.38] }, frRun: 0.5, frMax: 1.4 },
      pod: { h: 1.05, r: 0.9, gunZ: 1.12, gunLen: 1.75 },
      mount: { type: 'fixed', n: 2, rate: 2.6, kick: 9, rise: 1.2, omega: 13, aimOmega: 6, min: -0.5, max: 0.7, yaw: 1.3, bodyKick: 0.9 }
    },
    quad: {
      id: 'quad', label: 'Quadruped', kind: 'quad', L: 0.62, rootHeight: 0.56, crouchDrop: 0.42, runDrop: 0.04,
      vmax: 4.4, viewH: 1.55, jumpH: 0.7, bob: 0.6, sway: 0.4, liftWalk: 0.10, liftRun: 0.20, runStride: 1.1,
      legs: [
        leg('RH', 1, [-0.36, 0, 0.13], [-0.40, 0.16], 0.33, 0.35, [-1, 0.2, 0]),
        leg('RF', 1, [0.36, 0, 0.13], [0.38, 0.16], 0.33, 0.35, [-1, 0.2, 0]),
        leg('LH', -1, [-0.36, 0, -0.13], [-0.40, -0.16], 0.33, 0.35, [-1, 0.2, 0]),
        leg('LF', -1, [0.36, 0, -0.13], [0.38, -0.16], 0.33, 0.35, [-1, 0.2, 0])
      ],
      // walk: one foot at a time; run here is a trot, diagonal pairs together
      gait: { walk: { phases: [0, 0.75, 0.5, 0.25], duty: [0.74, 0.62] }, run: { phases: [0, 0.5, 0.5, 0], duty: [0.46, 0.32] }, frRun: 0.5, frMax: 3 },
      mount: { type: 'fixed', n: 1, rate: 5, kick: 2.2, rise: 2, omega: 30, aimOmega: 12, min: -0.6, max: 0.8, yaw: 0.9, bodyKick: 0.4 }
    },
    hyena: {
      // a living quadruped: sloping back (long forelegs), heavy neck and head, a jaw to bite with, a short tail
      id: 'hyena', label: 'Hyena', kind: 'quad', L: 0.70, rootHeight: 0.68, crouchDrop: 0.36, runDrop: 0.05,
      vmax: 11, viewH: 1.9, jumpH: 0.75, bob: 0.7, sway: 0.5, liftWalk: 0.09, liftRun: 0.16, runStride: 1.05,
      legs: [
        leg('RH', 1, [-0.34, -0.07, 0.10], [-0.36, 0.12], 0.34, 0.36, [-1, 0.25, 0]),
        leg('RF', 1, [0.34, 0.05, 0.11], [0.37, 0.13], 0.38, 0.39, [1, 0.1, 0]),
        leg('LH', -1, [-0.34, -0.07, -0.10], [-0.36, -0.12], 0.34, 0.36, [-1, 0.25, 0]),
        leg('LF', -1, [0.34, 0.05, -0.11], [0.37, -0.13], 0.38, 0.39, [1, 0.1, 0])
      ],
      // (the hind legs bend back at the hock, the forelegs forward at the wrist)
      // walk, then trot (diagonal pairs), then a gallop: hind feet land one after the other, then the fore feet, then the body flies
      gait: { walk: { phases: [0, 0.75, 0.5, 0.25], duty: [0.72, 0.60] }, run: { phases: [0, 0.5, 0.5, 0], duty: [0.46, 0.36] }, frRun: 0.5, frMax: 2.2,
        gallop: { phases: [0.88, 0.43, 0, 0.55], duty: [0.34, 0.24], fr: 2.2, frMax: 14 } },
      beast: { half: 0.36, neck: 0.27, neckUp: 0.55, skull: 0.21, jaw: 0.17, flex: 0.20, rock: 0.08 },
      tail: { at: [-0.40, 0.01], keep: 0.095, fore: 0.1, n: 4, seg: 0.085, rest: 1.05, curl: 0.10, omega: 12, zeta: 0.35, soft: 0.5, sag: 0.15, lift: 0.9, wag: 0.35, alert: 1.0, sway: 0.3 },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 11, min: -0.7, max: 0.7, yaw: 1.0, bodyKick: 0 }
    },
    horse: {
      // a riding horse: long legs under a deep chest, a long neck, a tail of hair. Walk, trot, gallop; it can be ridden (saddle)
      id: 'horse', label: 'Horse', kind: 'quad', L: 1.05, rootHeight: 1.12, crouchDrop: 0.30, runDrop: 0.03,
      vmax: 16, viewH: 2.9, jumpH: 0.9, bob: 0.75, sway: 0.35, liftWalk: 0.10, liftRun: 0.17, runStride: 1.06,
      legs: [
        leg('RH', 1, [-0.52, -0.10, 0.15], [-0.56, 0.17], 0.52, 0.57, [-1, 0.25, 0]),
        leg('RF', 1, [0.50, 0.04, 0.16], [0.54, 0.17], 0.57, 0.62, [1, 0.1, 0]),
        leg('LH', -1, [-0.52, -0.10, -0.15], [-0.56, -0.17], 0.52, 0.57, [-1, 0.25, 0]),
        leg('LF', -1, [0.50, 0.04, -0.16], [0.54, -0.17], 0.57, 0.62, [1, 0.1, 0])
      ],
      gait: { walk: { phases: [0, 0.75, 0.5, 0.25], duty: [0.70, 0.60] }, run: { phases: [0, 0.5, 0.5, 0], duty: [0.45, 0.36] }, frRun: 0.5, frMax: 2.4,
        gallop: { phases: [0.88, 0.43, 0, 0.55], duty: [0.32, 0.22], fr: 2.4, frMax: 16 } },
      beast: { half: 0.55, neck: 0.62, neckUp: 0.78, skull: 0.44, jaw: 0.30, flex: 0.06, rock: 0.05, look: 'horse' },
      tail: { at: [-0.75, 0.17], keep: 0.145, fore: -0.15, n: 5, seg: 0.15, rest: 0.9, curl: 0.16, omega: 9, zeta: 0.4, soft: 0.6, sag: 0.2, lift: 0.75, wag: 0.25, alert: 0.25, sway: 0.25 },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.7, max: 0.5, yaw: 0.9, bodyKick: 0 },
      // where a rider sits: the seat from the body's root (along, up); stirrups and hands from the seat (along, up, to the side)
      saddle: { at: [0.02, 0.33], stirrup: [0.10, -0.50, 0.33], hands: [0.34, 0.20, 0.10], reins: 'bit' }
    },
    raptor: {
      // a dinosaur on two legs: the body lies level over the hips, with the neck and head out in front and a long tail behind to balance them
      id: 'raptor', label: 'Raptor', kind: 'quad', L: 0.95, rootHeight: 0.92, crouchDrop: 0.34, runDrop: 0.06,
      vmax: 12, viewH: 2.7, jumpH: 0.6, bob: 0.9, sway: 0.8, liftWalk: 0.10, liftRun: 0.24, runStride: 1.12,
      legs: [
        leg('R', 1, [0, 0, 0.13], [0.05, 0.14], 0.42, 0.48, [1, 0, 0], RAPTOR_FOOT),
        leg('L', -1, [0, 0, -0.13], [0.05, -0.14], 0.42, 0.48, [1, 0, 0], RAPTOR_FOOT)
      ],
      gait: { walk: { phases: [0, 0.5], duty: [0.64, 0.56] }, run: { phases: [0, 0.5], duty: [0.38, 0.24] }, frRun: 0.5, frMax: 6 },
      beast: { half: 0.46, back: 0.30, neck: 0.44, neckUp: 0.85, skull: 0.30, jaw: 0.25, flex: 0, rock: 0, mid: true, tilt: 0.08, look: 'raptor' },
      tail: { at: [-0.30, 0.0], n: 8, seg: 0.17, rest: -0.06, curl: -0.012, omega: 11, zeta: 0.4, soft: 0.5, sag: 0.05, bend: 0.28, lift: 0.2, wag: 0.09, alert: 0.3, sway: 0.16 },      // a stiff tail: each link bends only a little from the last
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 10, min: -0.8, max: 0.6, yaw: 1.1, bodyKick: 0 }
    },
    spider: {
      id: 'spider', label: 'Spider mech', kind: 'hex', loose: 0.7, L: 1.0, rootHeight: 0.95, crouchDrop: 0.45, runDrop: 0,
      saddle: { at: [-0.50, 0.40], stirrup: [0.22, -0.40, 0.30], hands: [0.32, 0.14, 0.17], reins: null },      // a seat behind the turret, footrests, two handles
      vmax: 2.6, viewH: 3.4, jumpH: 0.3, bob: 0.45, sway: 0.3, liftWalk: 0.26, liftRun: 0.26, runStride: 1,
      legs: [
        leg('R1', 1, [0.55, 0.05, 0.38], [1.05, 1.15], 1.0, 1.5, [0.2, 1, 0.3]),
        leg('R2', 1, [0.0, 0.05, 0.45], [0.0, 1.38], 1.0, 1.5, [0, 1, 0.3]),
        leg('R3', 1, [-0.55, 0.05, 0.38], [-1.05, 1.15], 1.0, 1.5, [-0.2, 1, 0.3]),
        leg('L1', -1, [0.55, 0.05, -0.38], [1.05, -1.15], 1.0, 1.5, [0.2, 1, -0.3]),
        leg('L2', -1, [0.0, 0.05, -0.45], [0.0, -1.38], 1.0, 1.5, [0, 1, -0.3]),
        leg('L3', -1, [-0.55, 0.05, -0.38], [-1.05, -1.15], 1.0, 1.5, [-0.2, 1, -0.3])
      ],
      // alternating tripod: R1, L2, R3 move together, then L1, R2, L3
      gait: { walk: { phases: [0, 0.5, 0, 0.5, 0, 0.5], duty: [0.68, 0.52] }, run: null, frRun: 0.7, frMax: 1 },
      mount: { type: 'fixed', n: 1, rate: 2, kick: 4, rise: 1.5, omega: 20, aimOmega: 8, min: -0.25, max: 0.9, yaw: Math.PI, bodyKick: 0.5 }
    }
  };

  // ------------------------------------------------------------ gait rules
  CHARACTERS.scorpion = (function () {
    // eight legs, four a side, stepping in two alternating sets of four; claws in front; a tail that stings
    var legs = [], ax = [0.30, 0.12, -0.06, -0.24], rx = [0.56, 0.20, -0.18, -0.54], rz = [0.50, 0.66, 0.66, 0.52], nm = ['1', '2', '3', '4'];
    [1, -1].forEach(function (sd) { for (var k = 0; k < 4; k++) legs.push(leg((sd > 0 ? 'R' : 'L') + nm[k], sd, [ax[k], 0.02, sd * 0.15], [rx[k], sd * rz[k]], 0.40, 0.52, [0.15 * (1.5 - k), 1, sd * 0.3])); });
    return {
      id: 'scorpion', label: 'Scorpion', kind: 'hex', L: 0.55, rootHeight: 0.30, crouchDrop: 0.35, runDrop: 0,
      vmax: 2.4, viewH: 2.3, jumpH: 0, bob: 0.3, sway: 0.25, liftWalk: 0.16, liftRun: 0.16, runStride: 1,
      legs: legs,
      gait: { walk: { phases: [0, 0.5, 0, 0.5, 0.5, 0, 0.5, 0], duty: [0.70, 0.55] }, run: null, frRun: 0.7, frMax: 1.2 },
      arthro: { half: 0.38, claw: { at: [0.45, 0.03, 0.09], upper: 0.30, lower: 0.32, hand: 0.24, rest: [0.95, 0.10, 0.30], pole: [0.5, 1, 0.15] } },      // the claws leave the front of the shell, clear of the first legs
      tail: { at: [-0.42, 0.05], n: 6, seg: 0.22, rest: -1.0, curl: -0.44, omega: 12, zeta: 0.5, soft: 0.3, sag: 0.08, lift: 0, wag: 0.10, alert: 0, sway: 0.08 },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 9, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 }
    };
  })();

  // Dynamic similarity: animals of different sizes move alike at the same
  // Froude number v^2 / (g L). This is what makes the mech stride slowly
  // and the soldier quickly without tuning either by hand.
  // how close two feet of one body may come: ch.clear, or twice the leg's thickness at the foot (ch.thick) and a little, or a ninth of the leg
  function footClear(ch) { return ch.clear != null ? ch.clear : ch.thick ? 2 * ch.thick + 0.02 * ch.L : 0.11 * ch.L; }
  /* The room a foot has, for a body with three or more legs on a side: the least distance between the places of two
     neighbouring feet of one side, less the feet themselves; and how far the furthest foot is from the middle. */
  function legRoom(ch) {
    if (ch.room !== undefined) return ch.room;
    var n = ch.legs.length, i, j, gap = 1e9, far = 0, side = [0, 0];
    for (i = 0; i < n; i++) side[ch.legs[i].side > 0 ? 0 : 1]++;
    if (Math.max(side[0], side[1]) < 3) return (ch.room = null);
    for (i = 0; i < n; i++) {
      var a = ch.legs[i].rest; far = Math.max(far, Math.sqrt(a[0] * a[0] + a[1] * a[1]));
      for (j = i + 1; j < n; j++) if (ch.legs[j].side === ch.legs[i].side) { var b = ch.legs[j].rest, d = Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); if (d < gap) gap = d; }
    }
    // feet that step together when the body turns on the spot make one set; the sets step one after another
    var ph = (ch.gait.run || ch.gait.walk).phases, sets = 0;
    for (i = 0; i < n; i++) { for (j = 0; j < i; j++) if (Math.abs(wrapPi(TAU * (ph[i] - ph[j]))) <= 0.1) break; if (j === i) sets++; }
    return (ch.room = { gap: gap, far: far, travel: Math.max(gap - footClear(ch), 0.3 * gap), sets: sets });
  }
  function gaitParams(ch, S, st, dt) {
    var Leff = ch.L * (1 - 0.5 * ch.crouchDrop * S.crouch);
    var Tn = TAU * Math.sqrt(Leff / G);              // natural swing period of the leg
    var Fr = S.v * S.v / (G * Leff);
    var gw = ch.gait.walk, gr = ch.gait.run;
    if (gr) {
      S.runWant = Fr > ch.gait.frRun * (S.runWant ? 0.8 : 1);   // hysteresis around the walk-run switch
      S.run += ((S.runWant ? 1 : 0) - S.run) * decay(1 / (0.11 * Tn), dt);
    } else S.run = 0;
    var run = S.run;
    // stride length: Alexander's relation, stride / leg length = 2.3 Fr^0.3
    var reach = ch.human ? lerp(2.5 * Math.pow(Math.max(Fr, 1e-6), 0.3), 2.4 * Math.pow(Math.max(Fr, 1e-6), 0.395), run) * (S.strideK || 1) : 2.3 * Math.pow(Math.max(Fr, 1e-6), 0.3) * lerp(1, ch.runStride, run);
    var stride = Leff * reach * st.stride * (1 - 0.45 * S.crouch);   // crouched steps are short
    var period = stride / Math.max(S.v, 1e-4);
    if (period > Tn) { period = Tn; stride = S.v * Tn; }       // legs never swing slower than a pendulum
    var wd = lerp(gw.duty[0], gw.duty[1], clamp(Fr / ch.gait.frRun, 0, 1));
    var rd = gr ? lerp(gr.duty[0], gr.duty[1], clamp((Fr - ch.gait.frRun) / (ch.gait.frMax - ch.gait.frRun), 0, 1)) : wd;
    var duty = lerp(wd, rd, run);
    var phases = gw.phases.map(function (p, i) {
      if (!gr) return p;
      var q = gr.phases[i], d = q - p; d -= Math.round(d);     // shortest way round the cycle
      return frac(p + d * run + 1);
    });
    var gg = ch.gait.gallop, gal = 0;
    if (gg) {
      S.galWant = Fr > gg.fr * (S.galWant ? 0.8 : 1);
      S.gal = (S.gal || 0) + ((S.galWant ? 1 : 0) - (S.gal || 0)) * decay(1 / (0.16 * Tn), dt); gal = S.gal;
      duty = lerp(duty, lerp(gg.duty[0], gg.duty[1], clamp((Fr - gg.fr) / (gg.frMax - gg.fr), 0, 1)), gal);
      phases = phases.map(function (p, i) { var d = gg.phases[i] - p; d -= Math.round(d); return frac(p + d * gal + 1); });
    }
    var moving = smooth(0.02, 0.25, S.v / Math.sqrt(G * Leff));
    // walk: the hip vaults over the planted foot like an inverted pendulum (highest mid-step)
    var q4 = Math.min(stride / 4, 0.8 * Leff);
    var Aw = 0.3 * (Leff - Math.sqrt(Leff * Leff - q4 * q4));
    // run: the leg is a spring (lowest mid-step); bounce size follows from step time and gravity
    var Ts = period / 2;
    var Ar = Math.min(G * Ts * Ts / (TAU * TAU) * (1 + 2 * Math.max(0, 0.5 - duty)), 0.09 * Leff);
    return { Leff: Leff, Tn: Tn, Fr: Fr, run: run, stride: stride, period: period, duty: duty, phases: phases, moving: moving, Aw: Aw, Ar: Ar, gal: gal };
  }

  /* Room for the feet. The gait above gives the stride a body of that leg length takes at that speed; three things
     can make it take shorter, quicker ones instead, so that no leg has to cross another.
     Going sideways, a foot has only the room between the other foot and as far out as its leg reaches.
     Turning tightly, the body comes round over a planted foot: no more than a quarter of a right angle or so a step.
     With three or more legs on a side, a foot is never carried back as far as the next foot behind it comes forward:
     the ground a foot covers while planted is no more than the room between it and its neighbour (a turn moves the
     outer feet further than the body: that counts too), and the body goes faster by stepping more often. */
  function gaitRoom(ch, S, gp, dzA) {
    var period = gp.period, duty = gp.duty, zi;
    if (dzA > 1e-6) {
      var zr = 1e9;
      for (zi = 0; zi < ch.legs.length; zi++) zr = Math.min(zr, Math.abs(ch.legs[zi].attach[2]) + 0.4 * (ch.legs[zi].upper + ch.legs[zi].lower) - 0.5 * footClear(ch));
      period = Math.min(period, zr / (duty * S.v * dzA + 1e-9));
    }
    if (Math.abs(S.om) > 1e-6) period = Math.min(period, 0.45 / (duty * Math.abs(S.om)));
    var room = legRoom(ch);
    if (room) period = Math.min(period, room.travel / (duty * (S.v + Math.abs(S.om) * room.far) + 1e-9));
    if (period >= gp.period) return;
    gp.period = period; gp.stride = S.v * period;
    var q4 = Math.min(gp.stride / 4, 0.8 * gp.Leff), Ts = period / 2;
    gp.Aw = 0.3 * (gp.Leff - Math.sqrt(gp.Leff * gp.Leff - q4 * q4));
    gp.Ar = Math.min(G * Ts * Ts / (TAU * TAU) * (1 + 2 * Math.max(0, 0.5 - duty)), 0.09 * gp.Leff);
  }

  /* People. The rules above are for any body on legs; these are for a body with ch.human, and come from what has been
     measured on people (notes/life-and-models.md): how long a stride is at a speed, how a foot travels through its
     swing (the heel comes up behind, high in a run; the toes turn up before it lands), how the hips and shoulders turn
     against each other, how the arms are carried.

     swingUp(s, run, Fr): how high the ball of the foot is, as a share of the leg, s (0..1) of the way through its swing.
     swingFoot(s, run, Fr): how far the foot is tipped, toes down (radians).
     Each is two humps: one early, as the leg folds, and one late, as the shin comes through. */
  function humps(s, run) {
    var a = Math.sin(Math.PI * Math.pow(s, lerp(0.40, 0.68, run))), b = Math.sin(Math.PI * Math.pow(s, lerp(2.1, 2.7, run)));
    return [Math.max(a, 0), Math.max(b, 0)];
  }
  function swingUp(s, run, Fr) {
    var h = humps(s, run);
    return lerp(0.046, clamp(0.12 + 0.10 * Fr, 0, 0.40), run) * h[0] * h[0] * h[0] + lerp(0.020, 0.10, run) * h[1] * Math.sqrt(h[1]);
  }
  /* The same for how far along the foot is, 0 to 1 (swingOn), and its tilt from what it was at lift-off (from, still
     rising by on a swing) to what it lands with (to). A walker's foot leaves slowly, is quickest half-way, and is all but still when it lands. */
  function gait0(v) { return smooth(0.02, 0.25, v); }
  function swingOn(s, run) { return s * (lerp(0.15, 0.20, run) + s * (lerp(3.5, 1.54, run) + s * (lerp(-3.55, 0.02, run) + s * lerp(0.9, -0.76, run)))); }
  function swingFoot(s, run, Fr, from, on, to, own) {
    var w = lerp(from + (s < 0.2 ? on * s * (1 - 5 * s) * (1 - 5 * s) : 0), to * lerp(1.2, 1, smooth(0.88, 1, s)), smooth(0.05, 0.90, s)); if (run <= 0) return w;
    var h = humps(s, 1), q = h[0] * h[0], r = (from + (s < 0.2 ? on * s * (1 - 5 * s) * (1 - 5 * s) : 0)) * (1 - smooth(0, 0.3, s)) + own * (clamp(1.15 + 0.30 * Fr, 0, 1.95) * q * q - 0.25 * h[1]) + to * smooth(0.7, 1, s);
    return lerp(w, r, run);
  }
  /* The heel of a walker's planted foot: how far it has come up (radians) when the hip is so far (in legs) in front of
     the ball, of the most it will be in this stride. It eases off the ground from mid-step on, and rises quickly at the end. */
  function heelUp(behind, most, moving) { return 0.075 * moving * smooth(-0.15, 0.08, behind) + 1.15 * Math.pow(clamp(behind / most, 0, 1.1), 2.4); }
  /* Steps, as a person takes them: a foot is put down whole on a tread and not over its edge, one tread a step (two
     when running up), no faster than feet can follow. Going down, the front of the foot lands first, the weight comes down
     after it and is caught with the knee, and the pull of the ground on the way down makes the body faster than it meant
     to go: it carries that on for a few steps where the stairs end, and stops later.
     What lies ahead is looked at once a step (feel), 40 places along the way: the edges, their height, the way it slopes. */
  function feel(S, terrain, L) {
    var x0 = S.x - 0.45 * L, st = 0.04 * L * (1 + 0.6 * clamp(S.v / (1.4 * Math.sqrt(G * L)), 0, 1)), h = [], e = [], i, k, T = S.tread, sum = 0, n = 0, dir = 0, up = 0;
    for (i = 0; i < 40; i++) h.push(terrain(x0 + i * st));
    for (i = 1; i < 40; i++) {
      var d = h[i] - h[i - 1]; if (Math.abs(d) < 0.07 * L || Math.abs(d) > FALL * L) continue;
      var a = x0 + (i - 1) * st, b = a + st; for (k = 0; k < 6; k++) { var m = 0.5 * (a + b), hm = terrain(m); if (Math.abs(hm - h[i - 1]) < Math.abs(hm - h[i])) a = m; else b = m; }
      e.push([0.5 * (a + b), d, h[i - 1]]);
    }
    for (i = 1; i < e.length; i++) { var w = e[i][0] - e[i - 1][0]; if (e[i][1] * e[i - 1][1] > 0 && w > 0.18 * L && w < 0.75 * L && e[i - 1][0] < S.x + 0.85 * L + 0.09 * S.v * S.v) { sum += w; n++; dir += e[i][1]; up += Math.abs(e[i][1]) + Math.abs(e[i - 1][1]); } }
    T.edges = e; T.deep = n ? sum / n : 0; if (n) T.rise = 0.5 * up / n; T.way = n ? (dir > 0 ? 1 : -1) : 0; var j = Math.round(0.9 * L / st); T.slope = clamp((h[j] - h[0]) / (j * st), -1, 1); for (i = 1; i <= j; i++) if (Math.abs(h[i] - h[i - 1]) > FALL * L) T.slope = 0;      // (from half a leg behind to half a leg ahead)
  }
  // where on the treads a foot that would come down at x is to go: with the ball near the edge going down, and well on going up
  function onTread(T, x, F, way, L) {
    var e = T.edges, i, lo = -1e9, hi = 1e9; for (i = 0; i < e.length; i++) { if (e[i][0] <= x) lo = Math.max(lo, e[i][0]); else hi = Math.min(hi, e[i][0]); }
    var a = lo + (way < 0 ? F.fb + F.hb + 0.02 * L : 0.09 * L), b = hi - (way < 0 ? 0.3 * F.toe : F.toe + 0.045 * L);
    return a > b ? (way < 0 ? b : 0.5 * (a + b)) : clamp(x, a, b);
  }
  /* Which tread: the one nearest to where the foot would come down, but as many treads on from the other foot as are
     taken in a stride, where that is not much more than a tread away from it. */
  function pickTread(T, x, F, way, L, other) {
    var a = onTread(T, x, F, way, L), e = T.edges, i, k; if (!T.deep || other == null) return a;
    for (k = 0; k < 2; k++) {
      var m = 0, lo = -1e9, hi = 1e9; for (i = 0; i < e.length; i++) { if (e[i][0] <= a) { lo = Math.max(lo, e[i][0]); if (e[i][0] > other) m++; } else hi = Math.min(hi, e[i][0]); }
      if (m === T.many || m > T.many && lo < -1e8 || m < T.many && hi > 1e8) break;
      var b = onTread(T, m > T.many ? lo - 1e-3 * L : hi + 1e-3 * L, F, way, L); if (Math.abs(b - x) > 1.3 * T.deep) break; a = b;
    }
    return a;
  }
  // how far the toes are up (radians; 0 if they are not), and in the air (w) coming on by degrees, so that the foot is not jerked up by the heel
  function heelDown(a, w) { return a >= w ? Math.max(a, 0) : a <= -w ? 0 : (a + w) * (a + w) / (4 * w); }
  /* a foot on the ground that its leg cannot quite reach: the heel comes up round the ball, until the ankle is R from the hip or as far as it
     goes (0.5 radians). The ball and the toes stay where they stand */
  function heelGive(an, hip, R) {
    var a = an.ankle, b = an.ball, fx = b[0] - a[0], fz = b[2] - a[2], fl = Math.sqrt(fx * fx + fz * fz); if (fl < 1e-6) return;
    fx /= fl; fz /= fl;
    var gx = hip[0] - b[0], gy = hip[1] - b[1], gz = hip[2] - b[2], ax = -fl, ay = a[1] - b[1], hx = gx * fx + gz * fz;
    var ra = Math.sqrt(ax * ax + ay * ay), rh = Math.sqrt(hx * hx + gy * gy), phi = Math.atan2(ay * hx - ax * gy, ax * hx + ay * gy); if (phi <= 0 || rh < 1e-6) return;
    var t = Math.min(phi - Math.acos(clamp((ra * ra + gx * gx + gy * gy + gz * gz - R * R) / (2 * ra * rh), -1, 1)), 0.5); if (t <= 0) return;
    var c = Math.cos(t), s = Math.sin(t);
    ['ankle', 'heel'].forEach(function (q) { var p = an[q]; if (!p) return; var u = (p[0] - b[0]) * fx + (p[2] - b[2]) * fz, v = p[1] - b[1], w = u * c + v * s; an[q] = [p[0] + (w - u) * fx, b[1] + v * c - u * s, p[2] + (w - u) * fz]; });
  }
  // how high a foot on its way over the treads has to be at x: up before the edge, down only when the heel is past it
  function overEdges(T, x, F, L) {
    var e = T.edges, y = -1e9, i; for (i = 0; i < e.length; i++) {
      var c = e[i][1] > 0 ? e[i][2] + (e[i][1] + 0.04 * L) * smooth(e[i][0] - 0.30 * L, e[i][0] - 0.8 * F.toe, x) : e[i][2] + e[i][1] * smooth(e[i][0] + 0.02 * L, e[i][0] + F.fb + F.hb, x);
      if (x > e[i][0] - 0.30 * L && x < e[i][0] + (e[i][1] > 0 ? 0 : F.fb + F.hb)) y = Math.max(y, c);
    }
    return y;
  }
  // a person at ease stands with the ankles under the hips and the legs nearly straight: the feet are that much further forward for each bit the hips are higher
  var EASY = 1.3;
  // and then the foot goes over its toes: how much of the toes' length the ball of the foot is off the ground by
  function toeRoll(behind, most) { return 0.60 * smooth(0.80, 1.05, behind / most); }
  /* How high a walker's hips are above the ground: nearly the whole leg over the planted foot, and as low as two nearly
     straight legs allow when both are down. [in the middle, half the way between lowest and highest] */
  function hipsAt(ch, stride) {
    var l = ch.legs[0].upper + ch.legs[0].lower, F = ch.legs[0].foot, x = Math.min(0.23 * stride, 0.5 * l), hi = F.ah + 0.992 * l, lo = F.ah + 0.020 * l + Math.sqrt(0.994 * l * l - x * x);
    return [0.5 * (hi + lo) - ch.legs[0].attach[1], Math.max(0.5 * (hi - lo), 0)];
  }

  /* A person's own way of moving, and what changes from one step to the next.
     S.seed (setSeed) makes the habits: thirteen numbers of -1..1 that stay with the body. A body with no seed has none:
     it is the average person. st.life (0..1) is how much changes from step to step and how much the body looks about;
     at 0 every stride is the same, as a clip that loops needs it. Both are drawn from the body's own random numbers,
     which are plain whole-number arithmetic, so that they come out the same in every language. */
  function rnd(S) { S.rng = (Math.imul(S.rng, 1664525) + 1013904223) >>> 0; return S.rng / 4294967296; }
  var HABITS = ['stride', 'arm', 'armSide', 'elbow', 'elbowSide', 'lean', 'turn', 'chin', 'look', 'width', 'bounce', 'out', 'hips'];
  function setSeed(S, seed) {
    S.seed = seed >>> 0; S.rng = (Math.imul(S.seed, 2654435761) ^ 0x5bd1e995) >>> 0;
    for (var i = 0; i < HABITS.length + 3; i++) { var x = 2 * rnd(S) - 1; if (i >= 3) S.habit[HABITS[i - 3]] = S.seed ? x : 0; }      // (the first few of a new row are thrown away)
    for (i = 0; i < 8; i++) S.vary[i] = S.varyNow[i] = 0;
    S.look = newLook(); S.rest = { t: 0, wait: 0, side: 0, x: sp(0) };
    S.beat = { on: false, k: 1, slow: [0, 0], own: [], to: [], off: [], at: [], high: [] }; var n = Math.max(8, S.legs.length); for (i = 0; i < n; i++) { x = 2 * rnd(S) - 1; S.beat.own.push(S.seed ? x : 0); S.beat.to.push(0); S.beat.off.push(0); S.beat.at.push([0, 0]); S.beat.high.push(0); }
    return S;
  }
  function newLook() { return { t: 0, wait: 0, yaw: 0, pitch: 0, eye: [0, 0], head: [sp(0), sp(0)] }; }
  // a foot has come down: a new set of small differences for the steps to come, each partly what it was before
  function newStep(S) { for (var i = 0; i < 8; i++) S.vary[i] = 0.75 * S.vary[i] + 0.66 * (2 * rnd(S) - 1); }

  /* The rhythm of a walk. No body keeps time like a clock: the pace drifts, over some ten steps and over some fifty, and each
     step comes a little sooner or later than its turn, one leg by habit always so; a step on more than two legs is also set
     down a little beside its place, now higher, now lower. st.life (0..1) says how much of it there is, ch.loose how loosely
     the body keeps time: a person least, more with more legs, which have less to lose by it, and a machine half as much. */
  function newBeat(S, i) {
    var b = S.beat; if (i < 2) { b.slow[0] = 0.90 * b.slow[0] + 0.755 * (2 * rnd(S) - 1); b.slow[1] = 0.985 * b.slow[1] + 0.30 * (2 * rnd(S) - 1); }      // (twice a stride, however many legs)
    b.to[i] = 0.008 * b.own[i] + 0.014 * (2 * rnd(S) - 1); b.at[i] = [2 * rnd(S) - 1, 2 * rnd(S) - 1]; b.high[i] = 2 * rnd(S) - 1;
  }
  function beat(ch, S, gp, life, dt) {
    var b = S.beat, n = ch.legs.length, i, a = life * looseOf(ch) * (1 - S.tread.on), kd; if (!n || a <= 0 && !b.on) return;      // (on stairs the treads set the time)
    b.on = true; kd = decay(4.5 / gp.period, dt); b.k += (1 + 0.015 * a * (b.slow[0] + b.slow[1] - (ch.human ? 0 : 1.2)) - b.k) * kd; var k = ch.human ? b.k : Math.min(b.k, 1); gp.period *= k; gp.stride *= k;      // (never longer than legs that were measured to reach so far)
    for (i = 0; i < n; i++) { b.off[i] += (a * b.to[i] - b.off[i]) * kd; gp.phases[i] = frac(gp.phases[i] + b.off[i] + 1); }
  }
  function looseOf(ch) { return ch.loose || (ch.human ? 0.85 : ch.legs.length < 4 ? 1.2 : ch.legs.length === 4 ? 1.5 : 2); }

  /* Where a person looks. Most of the time ahead along the way, now and then at the ground nearby or at something to
     the side; the eyes go first and the head follows part of the way. A turn is looked into before it is made. The head
     does not go round with the shoulders: it is held nearly still. */
  function lookTick(S, ch, inp, st, dt, L) {
    var K = S.look, life = st.life || 0, H = S.habit, yaw = 0, pitch = 0, share = 1;
    if (L.target) { yaw = clamp(Math.atan2(L.target[2] - L.from[2], L.target[0] - L.from[0]), -1.35, 1.35); pitch = clamp(Math.atan2(L.target[1] - L.from[1], Math.sqrt(Math.pow(L.target[0] - L.from[0], 2) + Math.pow(L.target[2] - L.from[2], 2))), -0.9, 0.7); }
    else if (life > 0) {
      K.t += dt;
      if (K.t >= K.wait) {
        var a = rnd(S), b = rnd(S), c = rnd(S), d = rnd(S), side = lerp(0.55, lerp(0.48, 0.30, L.run), L.moving);
        if (a < side) { K.yaw = (b < 0.5 ? -1 : 1) * lerp(0.25, 1.05, Math.abs(2 * b - 1)) * (1 - 0.3 * L.run); K.pitch = -0.12 + 0.28 * c; K.wait = 0.6 + 2.4 * d; }
        else if (a < side + 0.17) { K.yaw = 0.3 * (b - 0.5); K.pitch = -0.42 - 0.18 * c; K.wait = 0.35 + 0.6 * d; }
        else { K.yaw = 0.24 * (b - 0.5); K.pitch = -0.04 - 0.14 * c; K.wait = 1.2 + 2.8 * d; }
        K.wait *= 1 - 0.35 * H.look; K.t = 0;
      }
      yaw = life * K.yaw + clamp(0.55 * L.om, -0.5, 0.5) * life; pitch = life * K.pitch; share = 0;
    }
    yaw *= L.free; pitch *= L.free;
    K.eye[0] += (yaw - K.eye[0]) * decay(45, dt); K.eye[1] += (pitch - K.eye[1]) * decay(45, dt);
    // the head's part of a glance: a quarter of a small one, most of a large one
    var ay = Math.abs(yaw), hy = share ? 0.85 * ay : 0.25 * Math.min(ay, 0.17) + 0.80 * Math.max(ay - 0.17, 0);
    spring(K.head[0], yaw < 0 ? -hy : hy, 8.5, 1, dt); spring(K.head[1], (share ? 0.7 : 0.6) * pitch, 8.5, 1, dt);
    return K;
  }

  // Idle motion is built from three harmonics of one period, so an idle clip loops exactly.
  function idleNoise(t, P, k) {
    var a = TAU * t / P;
    return (Math.sin(a + k) + 0.6 * Math.sin(2 * a + 2.3 * k) + 0.4 * Math.sin(3 * a + 4.1 * k)) / 2;
  }
  function idlePeriod(ch) { return 2.1 * TAU * Math.sqrt(ch.L / G); }

  function ease(s, snap) {
    var sm = s * s * s * (s * (6 * s - 15) + 10);
    return lerp(s, sm, 0.4 + 0.6 * snap);
  }

  // ------------------------------------------------------------------ frames
  /* The body has a place on the ground (px, pz) and a heading h (0 = facing +x, positive turns
     towards +z, the character's right). All the walking maths is done in the body's own frame,
     x forward and z to the right, and the finished pose is turned into the world at the end.
     Feet, though, are remembered in the world, so a planted foot stays put while the body turns. */
  function wrapPi(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
  function frameNow(S) { return { ox: S.x, px: S.px, pz: S.pz, c: Math.cos(S.h), s: Math.sin(S.h), h: S.h }; }
  function frameOf(S) { return S.mode === 'ladder' || S.mode === 'ledge' ? S.ladFrame : S.mode === 'ragdoll' ? S.rag.frame : S.mode === 'fall' || S.mode === 'rise' ? S.fall.frame : frameNow(S); }
  function l2w(fr, p) { var x = p[0] - fr.ox, z = p[2] || 0; return [fr.px + x * fr.c - z * fr.s, p[1], fr.pz + x * fr.s + z * fr.c]; }
  function w2l(fr, p) { var x = p[0] - fr.px, z = (p[2] || 0) - fr.pz; return [fr.ox + x * fr.c + z * fr.s, p[1], -x * fr.s + z * fr.c]; }
  var DIR_KEYS = { gaze: 1, look: 1, hside: 1, u: 1, f: 1, dir: 1, axis: 1, up: 1, side: 1, t1: 1, t2: 1 };
  function poseToWorld(o, fr, key) {
    if (Array.isArray(o)) {
      if (o.length === 3 && typeof o[0] === 'number') return DIR_KEYS[key] ? [o[0] * fr.c - o[2] * fr.s, o[1], o[0] * fr.s + o[2] * fr.c] : l2w(fr, o);
      return o.map(function (v) { return poseToWorld(v, fr, key); });
    }
    if (o && typeof o === 'object') { var r = {}; for (var k in o) r[k] = poseToWorld(o[k], fr, k); return r; }
    return o;
  }

  // ------------------------------------------------------------------ state
  function sp(x) { return { x: x || 0, v: 0 }; }
  function createState(ch, env) {
    var g0 = env.terrain(0);
    var S = {
      t: 0, x: 0, y: g0 + ch.rootHeight, v: 0, a: 0, phase: 0, run: 0, runWant: false, standing: true, crouch: 0,
      gRef: sp(g0), pitch: sp(0), reachDrop: 0, lean: sp(0), aim: sp(0), armed: sp(1),
      kick: [sp(0), sp(0)], rise: sp(0), flash: [0, 0], cool: 0, gun: 0, bore: [0, 0], shot: [0, 0], pack: sp(0), lastY: g0 + ch.rootHeight,
      mode: 'ground', lad: null, events: [], stats: null, pose: null,
      jump: null, hop: sp(0), airB: 0, idleT: 0,
      px: 0, pz: 0, h: 0, om: 0, kv: [0, 0], bank: sp(0), side: sp(0), flinch: sp(0), flinchDir: -1, local: null, ladFrame: null,
      twist: sp(0), kit: ch.mount.kit || null, ammo: ch.mount.kit ? fullAmmo(ch.mount.kit, ch) : null, act: null,
      jaw: sp(0), gal: 0, galWant: false, chains: {}, vl: null, tv: [1, 0],
      guard: sp(0), block: sp(0), stance: sp(0), carry: null, mv: [0, 0], actCrouch: 0, actBack: 0, acTw: 0, bl: noBlow(), draw: { q: 1 }, blHy: 0, blX: 0, blV: 0, blL: 0, blF: 0, blR: [0, 0, 0], blK: 0, blU: 0, blP: [0, 0, 0], blC: [0, 0, 0], blAt: [0, 0, 0, 0], toolUp: 0, toolLies: null, fought: 0, blade: null, ward: wardNow(), hoRel: [null, null],
      item: null, actRise: 0, hopWant: 0, brace: sp(0), braceH: 0, stun: 0, faced: false, wade: 0, swim: null,
      tread: { edges: [], deep: 0, rise: 0, many: 1, way: 0, slope: 0, on: 0, push: 0, off: 0 }, seed: 0, rng: 0, habit: {}, vary: [], varyNow: [], look: null, rest: null, strideK: 1, aimK: 0, aimUp: 0, back: sp(0), hold: null, tall: 0
    };
    S.legs = ch.legs.map(function (l) {
      var fx = l.rest[0] + (ch.human ? EASY * ch.tall : 0); return { ball: [fx, env.terrain(fx), l.rest[1]], swing: null, alpha: 0, strike: sp(0), join: null, slope: 0, fwd: 0, drop: 0, refY: g0, w: null, hd: 0 };
    });
    S.crouchV = 0; S.manner = null; S.load = null; S.recoil = null; S.had = null; setSeed(S, 0); if (ch.manner) manner(S, ch.manner);
    if (ch.fish) { S.mode = 'swim'; S.y = S.lastY = g0 + 1.5 * ch.L; }
    return S;
  }

  // the slope under a foot; across the edge of a step there is none: the foot is flat on one side of it
  function slopeAt(terrain, x, w) { var a = terrain(x + w), b = terrain(x - w), d = a - b; return Math.abs(d) > 2 * w || Math.abs(d) > 0.25 * w && Math.abs(terrain(x) - 0.5 * (a + b)) > 0.45 * Math.abs(d) ? 0 : clamp(Math.atan2(d, 2 * w), -0.45, 0.45); }
  // a foot that leaves the ground is tilted as it stood there: with the ground
  function tilt(lg) { var a = lg.alpha = lg.alpha - lg.slope + (lg.up || 0); lg.slope = 0; lg.up = 0; return a; }

  // ------------------------------------------------------- ground movement
  function stepGround(S, ch, inp, st, env, dt) {
    var L = ch.L, i, lg, ld;
    S.t += dt;
    var Tn0 = TAU * Math.sqrt(L / G);
    // steering: a turn rate, limited by sideways grip at speed and by how fast the feet can shuffle on the spot.
    // inp.heading asks for a direction (the body slows down for a sharp turn); inp.steer (-1..1) just turns.
    var he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0;
    // on the move: no tighter than about one leg length of radius, no more than a third of g sideways.
    // on the spot: as fast as the feet can shuffle, easing off whenever a foot falls behind
    var omSpot = 5 / Tn0 * clamp(1.8 - (S.lag || 0) / 0.2, 0.2, 1) * clamp(1 - S.v / (0.5 * Math.sqrt(G * L)), 0, 1);
    var roomT = legRoom(ch);
    if (roomT) omSpot = Math.min(omSpot, roomT.travel / (roomT.far * roomT.sets * 0.17 * Tn0));      // many feet: no faster than they can all be brought round without crossing
    var omMax = Math.max(omSpot, S.v > 0.01 ? Math.min(0.35 * G / S.v, S.v / (1.1 * L)) : 0) * clamp(1 - S.reachDrop / (0.05 * L), 0.1, 1);   // and never faster than the legs can reach
    var omT = inp.heading != null ? clamp(he * 6, -omMax, omMax) : clamp(inp.steer || 0, -1, 1) * omMax;
    if (S.load) omT /= 1 + 0.8 * S.load.q;
    if (S.jump && S.jump.stage === 'air') omT = S.om;
    S.om += (omT - S.om) * decay(16 / Tn0, dt);
    S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    function toW(p) { var x = p[0] - S.x, z = p[2] || 0; return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]; }
    function toL(p) { var x = p[0] - S.px, z = (p[2] || 0) - S.pz; return [S.x + x * hc + z * hs, p[1], -x * hs + z * hc]; }
    // ground height under a point given in the body's frame
    var terrain = function (lx, lz) { return env.terrain(S.px + (lx - S.x) * hc - (lz || 0) * hs, S.pz + (lx - S.x) * hs + (lz || 0) * hc); };
    /* Water. env.water(x, z), when the game gives it, is the height of the surface there (null where there is none).
       Wading costs speed - a little to the ankles, most of it to the chest - and takes the weight off the legs, so
       the bounce goes out of the step and a jump out of the legs. A body that swims (ch.swim) floats off its feet
       where the water is deep enough; one that does not walks on the bottom. */
    var wy = waterAt(env, S.px, S.pz), wd = Math.max(0, wy - terrain(S.x, 0)), wade = clamp(wd / (1.2 * ch.rootHeight), 0, 1), wk = Math.sqrt(wade);
    S.wade += (wade - S.wade) * decay(8, dt);
    if (ch.swim && S.mode === 'ground' && wd > floatDepth(ch) && (!S.jump || S.jump.stage !== 'air' || S.jump.y - 0.5 * ch.rootHeight < wy)) {
      toSwim(S, ch, env, S.jump && S.jump.stage === 'air' ? S.jump.vy : 0, S.jump && S.jump.stage === 'air' ? S.jump.y : S.y);
      S.t -= dt; return stepSwimBody(S, ch, inp, st, env, dt);
    }
    // a blow that does not floor the body: it slides, the torso snaps away, the knees give, the aim is thrown
    if (inp.hit) {
      var hi = jolted(S, inp.hit), kq = Math.sqrt(L / 0.92), hf = hi[0] * hc + (hi[2] || 0) * hs, hlat = -hi[0] * hs + (hi[2] || 0) * hc, hm = Math.sqrt(hf * hf + hlat * hlat);
      S.kv[0] += 0.6 * kq * hi[0]; S.kv[1] += 0.6 * kq * (hi[2] || 0);
      S.lean.v += 7 * hf / kq; S.hop.v -= 1.1 * hm * kq; S.side.v += 1.2 * hlat * kq; S.rise.v += 8 * hm; S.flinch.v += 16 * hm; S.flinchDir = hf < 0 ? -1 : 1;
      S.events.push(inp.hit.on ? { type: 'hit', on: inp.hit.on } : { type: 'hit' });
    }
    // an action can ask for a deeper crouch than the player does (squatting down to a crate)
    var crT = Math.max(clamp(inp.crouch || 0, 0, 1), S.actCrouch || 0, S.recoil ? 0.24 * S.recoil.q.x : 0), crW = 28 / Tn0; S.crouchV += (crW * crW * (crT - S.crouch) - 2 * crW * S.crouchV) * dt; S.crouch = Math.max(S.crouch + S.crouchV * dt, 0);
    var W = S.manner || PLAIN, LD = st.weight > 0 && ch.human ? feelLoad(S, ch, st, dt) : (S.load = null), LQ = LD ? LD.q : 0;
    var vT = clamp(inp.speed || 0, 0, ch.vmax * (1 - 0.65 * Math.min(S.crouch, 1)) * (1 - 0.45 * Math.min(LQ, 1)));
    if (S.stun > 0) { S.stun -= dt; vT = 0; }                  // getting up out of a hard landing
    if (wade > 0) vT = Math.min(vT, ch.vmax * (1 - 0.88 * wk));
    if (S.carry) vT = S.act ? 0 : Math.min(vT, 0.62 * Math.sqrt(G * L));       // a load is walked, not run; lifting and setting down are done standing
    var kitNow = heldKit(S, ch);
    if (kitNow && kitNow.pace && S.armed.x > 0.5) vT = Math.min(vT, kitNow.pace * Math.sqrt(G * L));       // nor is a case on wheels run with
    if (LD && LD.hands > 9) vT = Math.min(vT, lerp(ch.vmax, Math.sqrt(9 / LD.hands) * 1.1 * Math.sqrt(G * L), st.weight));      // (nor with a heavy gun)
    if (inp.heading != null) vT *= clamp(1.5 - Math.abs(he) / 0.8, 0, 1);      // brake for a sharp turn, pivot, then go
    var Tr = S.tread, down = 0, stairs = ch.human && !inp.dir && !S.vl ? st.stairs == null ? 1 : st.stairs : 0;
    if (stairs > 0) {
      var there = Tr.deep > 0 && S.v > 0.02 && !S.jump && Math.abs(S.om) < 1.2 ? 1 : 0; Tr.on += (there - Tr.on) * decay((there ? 14 : 7) / Tn0, dt);
      var hurry = Tr.way > 0 && vT > 0.55 * Math.sqrt(G * L), quick = (hurry ? 3.0 : lerp(2.1, 4.2, clamp((vT / Math.sqrt(G * L) - 0.45) / 0.8, 0, 1))) * (Tr.way > 0 ? 0.9 : 1) * Math.sqrt(0.92 / L);
      Tr.many = Tr.deep > 0 ? Math.max(1, Math.round((hurry ? 0.62 : 0.31) * L / Tr.deep)) : 1;
      if (Tr.on > 0.01 && Tr.deep > 0) vT = lerp(vT, Math.min(vT, Tr.many * Tr.deep * quick), Tr.on * stairs);
      down = clamp(-Tr.slope / 0.5, 0, 1) * stairs * gait0(S.v / Math.sqrt(G * L));
      Tr.push += (0.35 * down * S.v - Tr.push) * decay(down * 0.35 * S.v > Tr.push ? 0.8 : 1.0, dt); vT = vT > 0 ? vT + (Tr.on > 0.5 && Tr.deep > 0 ? Math.min(Tr.push, Math.max(4.1 * Math.sqrt(0.92 / L) * Tr.many * Tr.deep - vT, 0)) : Tr.push) : 0;
    }
    var aMax = (vT > S.v ? 0.4 : 0.65 * (1 - 0.85 * down)) * G;
    if (S.jump && S.jump.pounce && S.jump.stage === 'land') aMax = 1.3 * G;      // dig in after a pounce
    if (S.stun > 0) aMax = (0.65 + 0.9 * S.braceH) * G;        // and after coming down hard
    aMax /= 1 + LQ;
    if (wade > 0) aMax *= vT > S.v ? 1 - 0.55 * wade : 1 + 1.5 * wade;      // water holds a body back, and stops it sooner
    var dv = clamp(vT - S.v, -aMax * dt, aMax * dt), dx = 1, dz = 0;
    if (S.jump && S.jump.stage === 'air') dv = 0;              // no steering in the air
    if (inp.dir || S.vl) {
      /* Travel in any direction while facing another: inp.dir is the way to go, measured from the way the body
         faces (0 forwards, pi backwards, +pi/2 to its right). The velocity is steered as a vector, so going
         from forwards to backwards slows, stops and sets off again. Backwards is slower than forwards and
         sideways slower still. (dx, dz) is the direction of travel in the body's frame. */
      var dA = inp.dir || 0, cA = Math.cos(dA), sA = Math.sin(dA), vK = 1 - 0.62 * sA * sA - (cA < 0 ? 0.5 * cA * cA : 0);
      if (!S.vl) S.vl = [S.v, 0];
      var tvx = vT * vK * cA - S.vl[0], tvz = vT * vK * sA - S.vl[1], tl = Math.sqrt(tvx * tvx + tvz * tvz), am = 0.55 * G * dt;
      if (!(S.jump && S.jump.stage === 'air')) { if (tl > am) { tvx *= am / tl; tvz *= am / tl; } S.vl[0] += tvx; S.vl[1] += tvz; }
      var nv = Math.sqrt(S.vl[0] * S.vl[0] + S.vl[1] * S.vl[1]);
      dv = nv - S.v;
      if (nv > 1e-3) S.tv = [S.vl[0] / nv, S.vl[1] / nv];
      dx = S.tv[0]; dz = S.tv[1];
      if (!inp.dir && Math.abs(S.vl[1]) < 1e-4 && S.vl[0] >= 0 && tl < 1e-6) { S.vl = null; dx = 1; dz = 0; }       // going straight ahead again
    }
    S.a += (dv / dt - S.a) * decay(30 / Tn0, dt);
    S.v += dv;
    var gp = gaitParams(ch, S, st, dt); gaitRoom(ch, S, gp, Math.abs(dz)); beat(ch, S, gp, (st.life || 0) * W.own, dt); if (LQ > 0) gp.duty = Math.min(gp.duty + 0.06 * Math.min(LQ, 1) * (1 - gp.run), 0.8);
    if (Tr.on > 0.01 && Tr.deep > 0) { gp.stride = lerp(gp.stride, 2 * Tr.many * Tr.deep, Tr.on * stairs); gp.period = Math.max(gp.stride / Math.max(S.v, 1e-4), 0.25 * gp.Tn); gp.stride = gp.period * S.v; }
    // jump: crouch (prep), leave the ground on a ballistic arc (air), absorb the landing with a spring (land)
    var J = S.jump, n = S.legs.length;
    // inp.jump: true for a full jump, or a number (0.3 to 1) for that part of the full height
    if (inp.jump && !J && ch.jumpH && !S.carry && !(S.act && S.act.name !== 'reload')) J = S.jump = { stage: 'prep', t: 0, vy: 0, y: 0, v0: Math.sqrt(2 * G * ch.jumpH * L * (inp.jump === true ? 1 : clamp(inp.jump, 0.3, 1)) * (1 - 0.85 * wade)), phi: 0, landed: false };
    if (S.hopWant) {                                           // a hop, to reach something overhead: no higher than it has to be
      if (!J && ch.jumpH) J = S.jump = { stage: 'prep', t: 0, vy: 0, y: 0, v0: Math.sqrt(2 * G * S.hopWant), phi: 0, landed: false };
      S.hopWant = 0;
    }
    if (inp.pounce && !J && ch.beast && !S.act) {
      // a leap onto something: a flat arc along the heading, far enough to bring the jaws down on the target
      var pt0 = inp.pounce.target ? toL(inp.pounce.target) : [S.x + 3.4 * L, 0, 0];
      // (the muzzle is well ahead of the hips when it lands, and a running start covers ground before the feet leave it)
      var pdist = clamp(pt0[0] - S.x - 1.3 * L - S.v * (0.11 * Tn0 + 0.12), 1.2 * L, 5.5 * L), pv0 = Math.sqrt(0.3 * G * pdist);
      J = S.jump = { stage: 'prep', t: 0, vy: 0, y: 0, v0: pv0, phi: 0, landed: false, pounce: true, vx: pdist * G / (2 * pv0), struck: false };
    }
    if (J) {
      J.t += dt;
      if (J.stage === 'prep' && J.t > 0.11 * Tn0) {
        // push off: constant thrust over the crouch depth, so take-off speed is reached at standing height
        J.stage = 'push'; J.t = 0; J.acc = J.v0 * J.v0 / (2 * Math.max(-S.hop.x, 0.05 * L)); S.hop.v = 0;
      }
      if (J.stage === 'push' && S.hop.x >= 0) {
        // (the take-off speed belongs to standing height: what the last step went past it is taken off, so the top of the
        // jump is where it should be however long the steps are)
        J.stage = 'air'; J.t = 0; J.vy = Math.sqrt(Math.max(J.v0 * J.v0 - 2 * G * (ch.human ? S.y - S.gRef.x - ch.rootHeight : Math.max(S.hop.x, 0)), 0.25 * J.v0 * J.v0)); J.y = J.top = S.y; S.reachDrop = 0;
        if (J.pounce) { S.v = Math.max(S.v, J.vx); S.a = 0; }
        J.phi = frac(0.02 - gp.phases[0] + 1);                 // the stride phase to land in
        for (i = 0; i < n; i++) {
          lg = S.legs[i];
          lg.swing = { air: true, s: 0, manual: true, rate: 0, start: lg.ball.slice(), alpha0: tilt(lg), tx: lg.ball[0], ty: lg.ball[1] };
        }
        S.events.push({ type: 'jump' });
      }
    }
    /* The ground under the body: the mean of what is under its feet's places - or, where that differs by more
       than a foot could clear (an edge runs under the body), the highest of them: it stands on what holds it up. */
    var gl = 0, mr = 0, gHi = -1e9, gLo = 1e9, gk;
    for (i = 0; i < n; i++) { gk = terrain(S.x + ch.legs[i].rest[0]); gl += gk; gHi = Math.max(gHi, gk); gLo = Math.min(gLo, gk); mr += ch.legs[i].rest[0]; }
    gl /= n; mr /= n;
    if (gHi - gLo > CLEAR * L) gl = gHi;
    if (!(J && J.stage === 'air') && ch.jumpH && S.v > 0 && dx > 0 && S.mode === 'ground') {
      // a face too high to step up onto stops the body; the 'bump' event says where its top edge is
      var fx0 = S.x + mr, fx1 = fx0 + 0.2 * L + S.v * dt, gF = terrain(fx1);
      if (gF - S.gRef.x > FALL * L && gF - gl > FALL * L) {
        for (i = 0; i < 12; i++) { var fm = 0.5 * (fx0 + fx1); if (terrain(fm) - S.gRef.x > FALL * L) fx1 = fm; else fx0 = fm; }
        if (!S.faced) { S.faced = true; var wf = toW([fx1, gF, 0]); S.events.push({ type: 'bump', x: wf[0], y: gF, z: wf[2], over: gF - S.gRef.x, v: S.v }); }
        S.v = 0; S.a = 0; if (S.vl) S.vl = [0, 0];
      } else if (!(terrain(fx0 + 0.4 * L) - S.gRef.x > FALL * L)) S.faced = false;
    }
    var fall = FALL * L * (1 + 0.9 * Tr.on * stairs);      // (on stairs the body is always some way above or below the next tread)
    if (!(J && J.stage === 'air') && ch.jumpH && S.gRef.x - gl > fall) {
      // the ground has gone from under the body (walked, run or pushed off an edge): it falls, on the arc its speed gives
      J = S.jump = { stage: 'air', t: 0, vy: 0, y: S.y, top: S.y, v0: Math.sqrt(2 * G * ch.jumpH * L), phi: frac(0.02 - gp.phases[0] + 1), landed: false, fell: true };
      S.reachDrop = 0; S.hop.x = S.hop.v = 0;
      for (i = 0; i < n; i++) { lg = S.legs[i]; lg.swing = { air: true, s: 0, manual: true, rate: 0, start: lg.ball.slice(), alpha0: tilt(lg), tx: lg.ball[0], ty: lg.ball[1] }; }
      S.events.push({ type: 'fall' });
    }
    var air = !!J && J.stage === 'air';
    if (air) {
      J.y += J.vy * dt - 0.5 * G * dt * dt; J.vy -= G * dt; J.top = Math.max(J.top, J.y);       // the arc exactly, whatever the step
      /* A face in the way: what is just ahead stands higher than the feet can clear. The body stops against it and
         drops. The 'bump' event gives the edge at the top of the face (in the world) and how far above the feet it
         is, for a game that wants the hands to catch it (grabLedge). */
      var feetY = J.y - ch.rootHeight, bx0 = S.x + mr, bx1 = bx0 + 0.2 * L + S.v * dt, gA = terrain(bx1);
      if (S.v > 0 && dx > 0 && gA - feetY > CLEAR * L && gA - gl > CLEAR * L) {
        for (i = 0; i < 12; i++) { var bm = 0.5 * (bx0 + bx1); if (terrain(bm) - feetY > CLEAR * L) bx1 = bm; else bx0 = bm; }
        if (!J.bumped) { J.bumped = S.faced = true; var wb = toW([bx1, gA, 0]); S.events.push({ type: 'bump', x: wb[0], y: gA, z: wb[2], over: gA - feetY, v: S.v }); }
        S.v = 0; S.a = 0; if (S.vl) S.vl = [0, 0];
      }
      if (J.vy < 0 && J.y <= gl + ch.rootHeight * (1 - ch.crouchDrop * S.crouch)) {
        J.stage = 'land'; J.t = 0; J.landed = true; air = false;
        S.gRef.x = gl; S.gRef.v = 0; S.phase = J.phi;
        /* How hard it lands: 0 up to the speed of coming down from one and a half jumps, 1 from three body lengths.
           A hard landing is taken deep, with the hands going out to the ground, and the feet dig in until it is over. What it does to
           the body beyond that (a roll, a knock-down, damage) is the game's to say: the 'impact' event carries the
           speed, the height fallen and this number. */
        var vi = -J.vy, vs = Math.sqrt(2 * G * (1.5 * ch.jumpH * L + (ch.human ? 0.14 : 0))), vh = Math.sqrt(2 * G * 3 * L), hard = clamp((vi - vs) / (vh - vs), 0, 1.5) * (1 - 0.8 * wade);      // water takes most of a landing
        if (wd > 0.05 * L) S.events.push({ type: 'splash', pos: toW([S.x, wy, 0]), v: vi, depth: wd });
        S.braceH = Math.min(hard, 1); S.stun = hard > 0 ? (0.10 + 0.22 * S.braceH) * Tn0 : 0;
        S.events.push({ type: 'impact', v: vi, drop: J.top - J.y, hard: hard });
        for (i = 0; i < n; i++) {
          lg = S.legs[i];
          var lx = lg.ball[0], ly = terrain(lx);
          if (Math.abs(ly - gl) > CLEAR * L) { lx = S.x + ch.legs[i].rest[0]; ly = terrain(lx); }      // not on another level than the body comes down on
          lg.drop = clamp(lg.ball[1] - ly, 0, 0.1 * L); lg.ball = [lx, ly, lg.ball[2]]; lg.swing = null; lg.w = null; lg.hd = S.h; lg.refY = ly;
          lg.slope = ch.legs[i].foot ? slopeAt(terrain, lx, 0.5 * ch.legs[i].foot.fb) : 0; lg.join = lg.alpha + lg.slope;
          var wj = toW(lg.ball); S.events.push({ type: 'land', leg: i, x: wj[0], y: ly, z: wj[2], hd: S.h, side: ch.legs[i].side });
        }
      }
    }
    if (air) {      // the arms and the hips go on, to the place in the stride that it lands in
      var dph = frac(J.phi - S.phase + 1), tlb = (J.vy + Math.sqrt(J.vy * J.vy + 2 * G * Math.max(0, J.y - (S.gRef.x + ch.rootHeight)))) / G;
      S.phase = frac(S.phase + (dph > 0.65 ? dph - 1 : dph) * Math.min(dt / Math.max(tlb, dt), 1) + 1);
    }
    S.airB += ((air ? 1 : 0) - S.airB) * decay(24 / Tn0, dt);
    var standing = vT <= 1e-4 && S.v < 0.05 * Math.sqrt(G * L);
    if (standing && !S.standing) {
      // stopping: let any foot in the air finish its step on its own clock
      for (i = 0; i < S.legs.length; i++) {
        var sw0 = S.legs[i].swing;
        if (sw0 && !sw0.manual) {
          var tr = clamp((1 - sw0.s) * (1 - gp.duty) * gp.period, 0.06 * gp.Tn, 0.2 * gp.Tn);
          sw0.manual = true; sw0.rate = Math.max(1 - sw0.s, 0.05) / tr; sw0.from = [S.legs[i].ball[0], S.legs[i].ball[1], S.legs[i].ball[2], S.legs[i].alpha];
        }
      }
    }
    if (!standing && S.standing) {
      var anySwing = S.legs.some(function (l) { return l.swing; });
      if (!anySwing) S.phase = frac(gp.duty - gp.phases[0] + 1);  // first leg is about to lift
    }
    S.standing = standing;
    if (!standing && !air) S.phase = frac(S.phase + dt / gp.period * (1 - clamp(1.6 * Tr.off * Tr.on, -0.35, 0.35)));      // (on stairs, sooner or later, until steps and treads agree)
    S.x += S.v * dx * dt;
    var kd = Math.exp(-dt / (0.12 * Tn0));
    // drift: slow movement in any direction without turning to face it (footwork, sidesteps, backing off).
    // inp.move = [vx, vz] in the world; used only while not walking, and the feet shuffle to keep up
    var mvx = standing && inp.move ? inp.move[0] || 0 : 0, mvz = standing && inp.move ? inp.move[1] || 0 : 0;
    var mvMax = 0.33 * Math.sqrt(G * L), mvm = Math.sqrt(mvx * mvx + mvz * mvz), kmv = decay(20 / Tn0, dt);
    if (mvm > mvMax) { mvx *= mvMax / mvm; mvz *= mvMax / mvm; }
    S.mv[0] += (mvx - S.mv[0]) * kmv; S.mv[1] += (mvz - S.mv[1]) * kmv;
    var mvl = [S.mv[0] * hc + S.mv[1] * hs, -S.mv[0] * hs + S.mv[1] * hc], mvs = Math.sqrt(mvl[0] * mvl[0] + mvl[1] * mvl[1]);
    S.px += (hc * S.v * dx - hs * S.v * dz + S.kv[0] + S.mv[0] + hc * S.bl.v) * dt; S.pz += (hs * S.v * dx + hc * S.v * dz + S.kv[1] + S.mv[1] + hs * S.bl.v) * dt; S.kv[0] *= kd; S.kv[1] *= kd;
    // fighting stance: the feet stand staggered, one ahead and one behind, while on guard
    spring(S.stance, standing && ch.fight && S.guard.x > 0.5 ? 1 : 0, 14, 1, dt);
    var stK = ch.fight ? clamp(S.stance.x, 0, 1) : 0, RC = st.weight > 0 && ch.human ? standTo(S, ch, inp, st, dt, standing) : (S.recoil = null), stR = RC ? RC.w.x * (1 - stK) * L / 0.92 : 0;
    if (ch.human) for (i = 0; i < 4; i++) { var bq = i >> 1, br = i & 1; S.blAt[i] += (S.bl.f[bq][br] - S.blAt[i]) * (standing ? 1 : decay(7 / Tn0, dt)); }      // (on the move a foot is not sent elsewhere all at once)
    var BF = ch.human ? [[S.blAt[0], S.blAt[1]], [S.blAt[2], S.blAt[3]]] : null, bK = L / 0.92 * (standing ? 1 : 1 - smooth(0.4, 1.3, S.v));      // (on guard he goes slowly with the same foot ahead all the time)
    function restOf(k) { var r0 = ch.legs[k].rest, so = stK > 0 ? ch.fight.stance[k] : null; return so ? [r0[0] + stK * so[0], r0[1] + stK * so[1]] : ch.human ? [r0[0] + EASY * Math.max(S.tall, 0) * (1 - gp.moving) + stR * (k ? 0.17 : -0.20) + (BF ? BF[k][0] * bK : 0), r0[1] + stR * (k ? -1 : 1) * (0.04 + 0.05 * (RC ? RC.hip : 0)) + (BF ? BF[k][1] * bK : 0)] : r0; }
    // feet are remembered in the world: find where each one is in the body's frame this step
    for (i = 0; i < S.legs.length; i++) {
      lg = S.legs[i]; var swp = lg.swing;
      if (swp && !swp.air) { if (!swp.startW) swp.startW = lg.w ? lg.w.slice() : toW(swp.start); swp.start = toL(swp.startW); }
      else if (!swp && lg.w) lg.ball = toL(lg.w);
    }
    S.idleT = standing && !J && Math.abs(S.om) < 0.2 ? S.idleT + dt : 0;

    var stanceTravel = gp.duty * gp.stride, hb = S.habit, vn = S.varyNow, life = ch.human ? st.life || 0 : 0;
    if (ch.human) {
      for (i = 0; i < 8; i++) vn[i] += (life * W.own * S.vary[i] - vn[i]) * decay(8 / Tn0, dt);
      S.strideK = (1 + 0.05 * hb.stride) * (1 + 0.045 * vn[0]) * W.stride * (1 - 0.16 * Math.min(LQ, 1));
    }
    /* Two legs on a side, one behind the other: once the steps are long enough for the hind foot to come forward
       past where the fore foot goes back, they cannot share a track. The hind feet then go down outside the fore
       feet, and the fore feet a little inside, as a trotting or galloping animal's do. */
    var lane = [], Rl = footClear(ch);
    for (i = 0; i < n; i++) {
      lane.push(0);
      if (n < 4 || legRoom(ch)) continue;
      for (var jl = 0; jl < n; jl++) if (jl !== i && ch.legs[jl].side === ch.legs[i].side) {
        var gx = ch.legs[i].rest[0] - ch.legs[jl].rest[0], wl = clamp((stanceTravel + 3 * Rl - Math.abs(gx)) / (2 * Rl), 0, 1);
        lane[i] = (ch.legs[i].side > 0 ? 1 : -1) * wl * Rl * (gx < 0 ? 1.2 : -0.3) * dx * dx;      // (not in a side step)
      }
    }
    for (i = 0; i < S.legs.length; i++) {
      lg = S.legs[i]; ld = ch.legs[i];
      if (air) {
        // feet trail the body: legs stretch at take-off, tuck at the top, reach down to land
        var psiL = frac(J.phi + gp.phases[i]);
        var offx = psiL < gp.duty ? stanceTravel * (0.5 - psiL / gp.duty) : -0.3 * stanceTravel;
        var hStand = ch.rootHeight + ld.attach[1];
        var lat = ld.rest[1] - ld.attach[2], lmx = 0.96 * (ld.upper + ld.lower);
        var ext = clamp((Math.sqrt(Math.max(lmx * lmx - lat * lat, 0)) + (ld.foot ? ld.foot.ah : 0)) / hStand, 1, 1.1);
        var tuck = Math.max(0, 0.3 * (1 - Math.pow(J.vy / J.v0, 2)));
        if (J.pounce) offx += ch.beast.mid && J.vy < 0 ? 0.22 * L : ld.attach[0] > 0 ? (J.vy < 0 ? 0.50 : 0.30) * L : -0.30 * L * Math.max(0, J.vy / J.v0);    // forelegs reach for the landing, hind legs trail
        var txa = S.x + ld.rest[0] + offx * dx;
        if (terrain(txa) - gl > CLEAR * L && terrain(txa) - (J.y - hStand) > CLEAR * L) txa = S.x + ld.rest[0];      // a face ahead: the foot stays this side of it
        var tya = Math.max(J.y + ld.attach[1] - hStand * ext * (1 - tuck), terrain(txa) + 0.01 * L);
        // (they are where they land by the time they land)
        var tl = (J.vy + Math.sqrt(J.vy * J.vy + 2 * G * Math.max(0, J.y - (S.gRef.x + ch.rootHeight)))) / G, kA = Math.max(decay(34 / Tn0, dt), Math.min(dt / Math.max(tl, dt), 1));
        lg.ball = [lerp(lg.ball[0] + S.v * dt, txa, kA), lerp(lg.ball[1], tya, kA), lerp(lg.ball[2], ld.rest[1], kA)];
        lg.ball[1] = Math.max(lg.ball[1], terrain(lg.ball[0]) + 0.004 * L);      // (over an edge that comes up under it, too)
        lg.alpha = ld.foot ? lerp(lg.alpha, 0.12 + 0.6 * Math.max(0, J.vy / J.v0), kA) : 0;
        lg.swing.tx = txa + S.v * tl; lg.swing.ty = terrain(lg.swing.tx);
        lg.refY = terrain(S.x + ld.rest[0]); lg.psi = psiL; lg.drop = 0;
        continue;
      }
      var psi = frac(S.phase + gp.phases[i]);
      lg.psi = psi;
      lg.drop *= Math.exp(-dt / 0.03);
      if (!lg.swing && !standing && psi >= gp.duty) {
        lg.swing = { s: 0, psi0: Math.min(psi, 0.97) - (ch.human ? dt / gp.period : 0), start: lg.ball.slice(), alpha0: tilt(lg), roll0: lg.roll || 0, on: (lg.turn || 0) * (1 - gp.duty) * gp.period / gp.Tn, manual: false, rate: 0, ty: lg.ball[1] };
        if (stairs > 0) feel(S, terrain, L);
      }
      if (BF && standing && lg.swing && lg.swing.manual) {      // sent somewhere else in the middle of a step: it takes another one from where the foot is
        if (lg.swing.to != null && Math.abs(BF[i][0] - lg.swing.to) > 0.1 && lg.swing.s > 0.25) lg.w = null, lg.swing = { s: 0, psi0: 0, start: lg.ball.slice(), alpha0: tilt(lg), manual: true, rate: lg.swing.rate, tx: lg.ball[0], ty: lg.ball[1], tz: lg.ball[2] }; lg.swing.to = BF[i][0];
      }
      var sw = lg.swing;
      if (sw) {
        var done = false;
        if (sw.manual) { sw.s += sw.rate * dt; if (sw.s >= 1) { sw.s = 1; done = true; } }
        else if (psi < gp.duty && !sw.early) { sw.s = 1; done = true; }
        else { sw.s = Math.max(sw.s, (psi - sw.psi0) / (1 - sw.psi0)); if (psi >= gp.duty) sw.early = false; }
        var tRem = done ? 0 : sw.manual ? (1 - sw.s) / sw.rate : (1 - psi) * gp.period;
        sw.tRem = tRem;
        // land ahead of the hip so that mid-stance ends up under it; allow for speeding up or slowing down
        var vL = clamp(S.v + S.a * tRem, 0, ch.vmax);
        var lead = (0.5 * gp.duty + (ch.human ? 0.013 * (1 - gp.run) : 0)) * gp.stride * Math.pow(clamp(vL / Math.max(S.v, 0.05 * Math.sqrt(G * L)), 0.4, 1.8), 0.6);
        if (sw.manual) {
          var pl = frac(psi + tRem / gp.period);
          lead = standing || pl >= gp.duty ? 0 : S.v * gp.period * (gp.duty - pl - gp.duty / 2);
        }
        // where the foot's place under the body will be when it lands: the body will have moved on and turned
        var fwd = S.v * tRem + 0.5 * S.a * tRem * tRem * (standing ? 0 : 1), ang = S.om * tRem, ca = Math.cos(ang), sa = Math.sin(ang);
        var rr = restOf(i), rx = rr[0] + lead * dx, rz = rr[1] + lead * dz + lane[i], own2 = ch.human ? 0 : (st.life || 0) * looseOf(ch), ch2 = Math.cos(ang / 2), sh2 = Math.sin(ang / 2);
        if (own2 > 0 && !standing) { rx += 0.008 * L * own2 * S.beat.at[i][0]; rz += 0.006 * L * own2 * S.beat.at[i][1]; }
        // on the move a person's feet come down nearer the middle line than they stand, as near as the legs are thick; no two steps quite alike
        if (ch.human) rz = lerp(rz, (ld.side > 0 ? 1 : -1) * Math.max(lerp(0.66, 0.56, gp.run) * Math.abs(rr[1]) * W.width + 0.012 * hb.width + 0.017 * vn[1], 0.95 * ch.thick), gp.moving * dx * dx * (1 - 0.7 * clamp(Math.abs(S.om) / 1.5, 0, 1)));
        if (dz) {
          // going sideways, a foot closes up to the other but does not cross it, nor come nearer than the legs are thick:
          // the feet are set that much wider apart, as a side step is taken
          var zmin = 0.5 * footClear(ch), sgz = ld.side > 0 ? 1 : -1;
          rz += sgz * Math.max(0, zmin + Math.abs(lead * dz) - Math.abs(rr[1]));
          rz = sgz > 0 ? Math.max(rz, zmin) : Math.min(rz, -zmin);
        }
        if (ch.human && sw.manual) {      // he sets off in the middle of a step that was meant for standing: its place goes over to the new one, and does not leap there
          if (sw.was && !standing && (sw.was[2] || Math.abs(sw.was[0] - rx - (sw.shy ? sw.shy[0] : 0)) > 0.06 * L)) sw.shy = [sw.was[0] - rx, sw.was[1] - rz]; if (sw.shy) { rx += sw.shy[0]; rz += sw.shy[1]; var fade = Math.exp(-6 / Tn0 * dt); sw.shy = [sw.shy[0] * fade, sw.shy[1] * fade]; } sw.was = [rx, rz, standing];
        }
        var tx = S.x + fwd * (dx * ch2 - dz * sh2) + rx * ca - rz * sa, tz = fwd * (dx * sh2 + dz * ch2) + rx * sa + rz * ca;
        if (standing && mvs > 1e-4) { var ahead = tRem + 0.09 * gp.Tn; tx += mvl[0] * ahead; tz += mvl[1] * ahead; }   // drifting: step to where the body is going
        if (stairs > 0 && !standing && Tr.edges.length && ld.foot) {
          var way = Tr.way || (terrain(tx, tz) < sw.start[1] - 0.05 * L ? -1 : 1); if (sw.tread == null || way > 0 && sw.s < 0.5 && Math.abs(sw.tread - tx) > 0.5 * L) {      // (chosen again when the body has slowed down meanwhile, and would not get there)
            sw.tread = pickTread(Tr, tx, ld.foot, way, L, n === 2 && !S.legs[1 - i].swing ? S.legs[1 - i].ball[0] : null); Tr.off = clamp((sw.tread - tx) / gp.stride, -0.5, 0.5); }
          tx = lerp(tx, sw.tread, stairs * (1 - clamp(1.5 * Math.abs(S.om), 0, 1)) * clamp(2.6 - Math.abs(sw.tread - tx) / (0.3 * L), 0, 1));
        }
        /* Not onto another foot, nor across it. Any foot that will be on the ground when this one comes down - one
           planted now that stays, or one in the air, at the place it is going to - keeps its clearance: a target inside
           it is drawn back toward this leg's own place until it is outside. When the way is free again (the other foot has
           lifted) it is let go by degrees, and not at all when this one is about to land. */
        if (n > 1) {
          var Rc = footClear(ch), ox = S.x + rr[0], oz = rr[1], j2, tx0 = tx, tz0 = tz;
          for (j2 = 0; j2 < n; j2++) {
            if (j2 === i) continue;
            var lj = S.legs[j2], qx, qz;
            if (lj.swing) { if (lj.swing.air || lj.swing.tz == null) continue; qx = lj.swing.tx; qz = lj.swing.tz; }
            else { if (!standing && frac(S.phase + gp.phases[j2]) + tRem / gp.period >= gp.duty + 0.35 * (1 - gp.duty)) continue; qx = lj.ball[0]; qz = lj.ball[2]; }      // (one that will have lifted, and be well on its way, is not in the way)
            var ex = tx - qx, ez = tz - qz, e2 = ex * ex + ez * ez;
            if (e2 >= Rc * Rc) continue;
            var ux2 = ox - tx, uz2 = oz - tz, ul = Math.sqrt(ux2 * ux2 + uz2 * uz2);
            if (ul < 1e-9) { ux2 = 0; uz2 = ld.side > 0 ? 1 : -1; ul = 1; }
            ux2 /= ul; uz2 /= ul;
            var eb = ex * ux2 + ez * uz2, sq = -eb + Math.sqrt(Math.max(eb * eb - (e2 - Rc * Rc), 0));      // how far back along that line the clearance ends
            sq = Math.min(sq, ul);
            tx += sq * ux2; tz += sq * uz2;
          }
          var hx = tx - tx0, hz = tz - tz0;
          if (sw.hold && sw.tread == null && hx * hx + hz * hz < sw.hold[0] * sw.hold[0] + sw.hold[1] * sw.hold[1]) { var keep = lerp(Math.exp(-20 / Tn0 * dt), 1, smooth(0.35, 0.75, sw.s)); hx = lerp(hx, sw.hold[0], keep); hz = lerp(hz, sw.hold[1], keep); tx = tx0 + hx; tz = tz0 + hz; }
          sw.hold = [hx, hz];
        }
        var ty = terrain(tx, tz), over = !!ch.jumpH && ty < S.gRef.x - fall;
        if (ch.jumpH && ty > S.gRef.x + fall && !(sw.tread != null && ty - sw.start[1] < fall)) {
          // nor onto what is too high to step up onto in one: the foot comes down this side of the rise, as far on as it can
          var ux = S.x + rr[0], lo = 0, hi = 1, um, it;
          for (it = 0; it < 8; it++) { um = 0.5 * (lo + hi); if (terrain(lerp(ux, tx, um), lerp(rr[1], tz, um)) > S.gRef.x + fall) hi = um; else lo = um; }
          um = Math.sqrt((tx - ux) * (tx - ux) + (tz - rr[1]) * (tz - rr[1])); if (ld.foot && stairs > 0 && um > 1e-6) lo = Math.max(0, lo - ld.foot.toe / um);      // (with its toes this side of it too)
          tx = lerp(ux, tx, lo); tz = lerp(rr[1], tz, lo); ty = terrain(tx, tz);
        }
        if (over) ty = S.gRef.x;                                   // nothing there to step on: the foot goes out over the drop, and the body follows it down
        if (S.path) { var tw0 = api.stumble.aim(S, ch, env, i, toW([tx, ty, tz])), tl0 = toL(tw0); tx = tl0[0]; ty = tl0[1]; tz = tl0[2]; }      // (what lies in the way: js/stumble.js)
        sw.tx = tx; sw.ty = ty; sw.tz = tz;
        var on0 = sw.roll0 ? (ld.foot.toe - Math.sqrt(ld.foot.toe * ld.foot.toe - sw.roll0 * sw.roll0)) * dx : 0;
        var e = ch.human && !sw.manual ? swingOn(sw.s, gp.run) : ease(sw.s, st.snap);
        var bx = lerp(sw.start[0] + on0, tx, e), bz = lerp(sw.start[2], tz, e);
        // on its way the foot keeps as far out to its side as where it left the ground or where it is going, whichever
        // is nearer the middle (the body turning over it would otherwise draw it in under the body and through the
        // other leg), and it goes round a planted foot of the other side, on its own side of it
        if (sw.z0 == null) sw.z0 = sw.start[2];
        if (n > 1 && !sw.air) { var sgq = ld.side > 0 ? 1 : -1, zf = sgq * Math.min(sgq * sw.z0, sgq * tz); if (sgq * (zf - bz) > 0) bz = zf; }
        if (n > 1) {
          var Rp = footClear(ch), sgp = ld.side > 0 ? 1 : -1, jp;
          Rp += Math.min(0.4 * Math.abs(S.om) * S.v / G * ch.rootHeight, 0.6 * Rp);      // leaning into a turn brings the knees over: more room
          for (jp = 0; jp < n; jp++) {
            if (jp === i || S.legs[jp].swing || ch.legs[jp].side === ld.side) continue;
            var px2 = bx - S.legs[jp].ball[0], zl = S.legs[jp].ball[2] + sgp * (Rp - 0.5 * px2 * px2 / Rp);
            bz += sgp * heelDown(sgp * (zl - bz), 0.02 * L);      // (in a bow, not in a zigzag)
          }
        }
        var dist = Math.sqrt(Math.pow(tx - sw.start[0], 2) + Math.pow(tz - sw.start[2], 2));
        var lift = L * lerp(ch.liftWalk, ch.liftRun, S.run) * st.step * clamp(dist / (0.3 * L), 0.2, 1) * (sw.manual ? 0.7 : 1) * (1 + 0.12 * own2 * S.beat.high[i]);
        var up = ty > sw.start[1];
        var ey = up ? 1 - Math.pow(1 - sw.s, 3) : Math.pow(sw.s, 3);    // rise early onto a ledge, drop late off one
        if (stairs > 0) ey = lerp(ey, up ? smooth(0, 0.68, sw.s) : smooth(0.28, 1, sw.s), stairs);      // (a person sets the foot down, and does not stamp)
        var eY = lerp(e, ey, clamp(Math.abs(ty - sw.start[1]) / (0.1 * L), 0, 1));
        var own = ch.human && !sw.manual ? clamp(dist / (0.3 * L), 0.2, 1) * st.step * (1 + 0.12 * vn[6]) : 0;      // a person's step (a shuffle on the spot is anybody's)
        var by = lerp(sw.start[1], ty, eY) + (own ? own * L * swingUp(sw.s, S.run, gp.Fr) + (sw.roll0 || 0) * (1 - smooth(0, 0.45, sw.s)) : lift * Math.sin(Math.PI * sw.s));
        if (stairs > 0 && Tr.edges.length && ld.foot && Math.abs(S.om) < 0.6) { var cl = overEdges(Tr, bx, ld.foot, L); if (cl > by) by = lerp(by, cl, stairs * smooth(0, 0.12, sw.s) * (1 - smooth(0.92, 1, sw.s))); }
        by = Math.max(by, terrain(bx, bz) + 0.004 * L);
        // a step that has changed its mind (the body stops): it goes on from where the foot is, and what that differs from the new way wears off on the way down
        if (sw.from) { sw.off = [sw.from[0] - bx, sw.from[1] - by, sw.from[2] - bz, Math.min(sw.s, 0.95)]; }
        if (sw.off) { var ko = 1 - smooth(sw.off[3], 1, sw.s); bx += sw.off[0] * ko; by = Math.max(by + sw.off[1] * ko, terrain(bx, bz) + 0.004 * L); bz += sw.off[2] * ko; }
        if (S.path) { var qw0 = toL(api.stumble.foot(S, ch, env, i, toW([bx, by, bz]), sw.s, dt)); bx = qw0[0]; by = qw0[1]; bz = qw0[2]; }
        if (ld.foot) {
          var landA = -ld.foot.strike * (1 - 0.8 * S.run) * clamp(dist / (0.3 * L), 0, 1) * (sw.manual ? 0.3 : 1);
          if (stairs > 0 && !over) landA = lerp(landA, 0.38, clamp((sw.start[1] - ty) / (0.13 * L), 0, 1) * stairs * (sw.manual ? 0.5 : 1));      // down a step the front of the foot lands first
          lg.alpha = own ? swingFoot(sw.s, S.run, gp.Fr, sw.alpha0, sw.on || 0, landA, own)
            : sw.alpha0 * (1 - smooth(0, 0.55, sw.s)) + landA * smooth(0.5, 0.95, sw.s);
          if (stairs > 0 && up && lg.alpha > 0.15) lg.alpha = lerp(lg.alpha, 0.15, 0.8 * stairs * clamp((ty - sw.start[1]) / (0.13 * L), 0, 1) * smooth(0, 0.22, sw.s));      // up a step the toes are held up
          if (sw.from) sw.offA = sw.from[3] - lg.alpha;
          if (sw.off) lg.alpha += sw.offA * (1 - smooth(sw.off[3], 1, sw.s));
        }
        sw.from = null;
        if (done && over) { done = false; sw.s = 1; }
        if (done) {
          var gy = S.path ? Math.max(terrain(bx, bz), ty) : terrain(bx, bz);
          lg.drop = by - gy; lg.ball = [bx, gy, bz]; lg.swing = null; lg.w = null; lg.hd = S.h;
          lg.slope = ld.foot ? slopeAt(terrain, bx, 0.5 * ld.foot.fb) : 0; lg.join = lg.alpha + lg.slope;
          lg.refY = gy;
          if (life > 0) newStep(S);
          if (st.life > 0) newBeat(S, i);
          if (stairs > 0 && sw.start[1] - gy > 0.05 * L && !sw.manual) { var fell = Math.sqrt(2 * G * Math.min(sw.start[1] - gy, 0.4 * L)) * stairs; S.lean.v += 0.20 * fell; S.rise.v += 0.6 * fell; }      // and is caught
          var wl = toW(lg.ball); S.events.push({ type: 'land', leg: i, x: wl[0], y: gy, z: wl[2], hd: S.h, side: ld.side });
        } else { lg.ball = [bx, by, bz]; lg.refY = stairs > 0 && !over ? lerp(ty, lerp(sw.start[1], ty, ty < sw.start[1] ? smooth(0.10 - 0.2 * gp.run, 0.95 - 0.3 * gp.run, sw.s) : smooth(-0.10, 0.60, sw.s)), stairs) : ty; }      // (down a step the weight stays on the leg behind, and comes down late)
      } else lg.refY = lg.ball[1];
    }
    if (!standing) S.lag = 0;
    if (standing && !S.legs.some(function (l) { return l.swing; })) {
      // standing still (or turning on the spot): bring the worst-placed foot back under the body.
      // A foot counts as badly placed when it is off its spot or still points the old way. Feet that mirror each other
      // are equally badly placed, to the last digit or two: of those the first is taken (a later one has to be worse by
      // more than a billionth of a leg), so that every language and every maths library picks the same.
      var worst = -1, worstD = 0.09 * L, offs = [];
      for (i = 0; i < S.legs.length; i++) {
        var bl = S.legs[i].ball, rs = restOf(i);
        var off = Math.sqrt(Math.pow(bl[0] - (S.x + rs[0]), 2) + Math.pow(bl[2] - rs[1], 2)) + 0.2 * L * Math.abs(wrapPi(S.h - S.legs[i].hd)); if (S.bl.one && S.bl.one !== i + 1) off = 0;      // (in a blow it is one foot's turn, and the other one waits)
        offs.push(off);
        if (off > worstD + (worst < 0 ? 0 : 1e-9 * L)) { worstD = off; worst = i; }
      }
      S.lag = Math.max.apply(null, offs) / L;
      for (i = 0; worst >= 0 && i < S.legs.length; i++) {
        // legs that move together in the gait step together here too (the spider's tripods)
        var grp = (ch.gait.run || ch.gait.walk).phases;
        if (i !== worst && (offs[i] < 0.045 * L || Math.abs(wrapPi(TAU * (grp[i] - grp[worst]))) > 0.1)) continue;
        lg = S.legs[i];
        lg.swing = { s: 0, psi0: 0, start: lg.ball.slice(), alpha0: tilt(lg), manual: true, rate: S.bl.fast / ((0.17 - 0.05 * clamp(mvs / (0.5 * mvMax), 0, 1)) * gp.Tn), tx: lg.ball[0], ty: lg.ball[1], tz: lg.ball[2] };
      }
    }

    // body height follows the feet, softened by a spring
    var meanY = 0, mx = 0;
    for (i = 0; i < S.legs.length; i++) { meanY += S.legs[i].refY; mx += ch.legs[i].rest[0]; }
    meanY /= S.legs.length; mx /= S.legs.length;
    spring(S.gRef, meanY, 27 / Tn0, 1, dt);
    var sxx = 0, sxy = 0;
    for (i = 0; i < S.legs.length; i++) {
      var rx = ch.legs[i].rest[0] - mx; sxx += rx * rx; sxy += rx * (S.legs[i].refY - meanY);
    }
    var pitchT = sxx > 1e-6 ? clamp(Math.atan(sxy / sxx), -0.4, 0.4) : 0;
    if (air && J.pounce) pitchT = clamp(0.8 * Math.atan2(J.vy, Math.max(S.v, 0.5)), -0.45, 0.45);       // nose follows the arc
    spring(S.pitch, pitchT, 20 / Tn0, 1, dt);
    var pitch = S.pitch.x, flex = 0;
    if (ch.beast && gp.gal > 1e-3) {
      // gallop: the back stretches out as the hind legs drive and bunches up in the air; the body rocks from hind to fore
      flex = -ch.beast.flex * gp.gal * Math.cos(TAU * (S.phase - 0.42));
      pitch += ch.beast.rock * gp.gal * Math.cos(TAU * (S.phase - 0.10));
    }
    var cp = Math.cos(pitch), sn = Math.sin(pitch);

    if (ch.human) S.tall += ((J || S.act || S.carry || S.stun > 0 || inp.guard || S.guard.x > 0.05 ? 0 : lerp(lerp(ch.tall, hipsAt(ch, gp.stride)[0] - ch.rootHeight, gp.moving * (1 - gp.run)), ch.legs[0].foot.ah + 0.97 * (ch.legs[0].upper + ch.legs[0].lower) - ch.legs[0].attach[1] - ch.rootHeight - 0.5 * Tr.rise * Tr.many - (Tr.way < 0 ? 0.11 * Tn0 * Tr.rise * Tr.many / gp.period : 0), Tr.on * stairs) * (1 - S.crouch) * (1 - 0.4 * gp.run) * (1 - S.wade) * dx * dx) - S.tall) * decay(12 / Tn0, dt);
    var h = ch.rootHeight * (1 - ch.crouchDrop * S.crouch) * (1 - ch.runDrop * gp.run) + S.tall - 0.035 * L * Math.min(LQ, 1);
    var phiMid = gp.duty / 2 - gp.phases[0];
    function rise(ph) { var c0 = Math.cos(2 * TAU * (ph - phiMid)); return (c0 < 0 ? -1 : 1) * Math.pow(Math.abs(c0), 1 - 0.6 * st.snap); }
    var c = rise(S.phase);
    var bobA = st.bounce * (1 + 0.15 * hb.bounce) * W.bounce * (1 - 0.3 * Math.min(LQ, 1)) * ch.bob * gp.moving * ((1 - gp.run) * (ch.human ? lerp(gp.Aw, hipsAt(ch, gp.stride)[1], dx * dx * (1 - S.crouch)) : gp.Aw) - gp.run * gp.Ar) * (1 - 0.6 * S.wade) * (1 - 0.85 * Tr.on * stairs), bob = bobA * c;
    var bobL = ch.human ? (bobA * rise(-gp.phases[0]) - bob) * (1 - gp.run) : 0;      // how much lower a walker's hips will be when a foot comes down
    if (gp.gal > 1e-3) bob = lerp(bob, st.bounce * ch.bob * 0.075 * L * Math.cos(TAU * (S.phase - 0.95)), gp.gal);   // one rise and fall a stride, highest in flight
    var sway = 0.02 * L * ch.sway * W.sway * (1 - gp.run) * gp.moving * Math.cos(TAU * (S.phase - phiMid)) * ch.legs[0].side;
    // idle: slow weight shifts; the planted feet stay put, so the knees and hips do the work
    // style.still (0..1) takes the life out of a standing body: no shifting of weight, no breathing, no looking about
    var idle = (1 - gp.moving) * (J ? 0 : 1) * (1 - (st.still || 0)), P = idlePeriod(ch);
    var ix = 0.012 * L * idle * idleNoise(S.t, P, 1.0) - (S.actBack || 0) + (RC ? RC.b.x : 0), iy = -0.008 * L * idle * (1 + idleNoise(S.t, P, 3.0));
    if (S.actRise && ch.legs[0].foot) iy += S.actRise * ch.legs[0].foot.fb * Math.sin(TIPTOE);      // up on the toes
    sway += 0.03 * L * idle * idleNoise(S.t, P, 2.0) + (ch.human ? S.bl.side * L / 0.92 : 0);
    // a person who stands about rests on one leg, then on the other: the hips go over it and tip down on the side that is let go
    if (life > 0 && standing && !J && !S.act) {
      var W0 = S.rest; W0.t += dt;
      if (W0.t >= W0.wait) { var ra = rnd(S), rb = rnd(S); W0.side = ra < 0.2 ? 0 : W0.side > 0 ? -1 : W0.side < 0 ? 1 : ra < 0.6 ? 1 : -1; W0.wait = 4 + 9 * rb; W0.t = 0; }
    }
    if (ch.human) spring(S.rest.x, standing && !J && !S.act && !S.carry && S.guard.x < 0.05 && dx > 0 ? life * S.rest.side : 0, standing ? 3.2 : 12, 1, dt);
    sway += ch.human ? 0.052 * L * S.rest.x.x + (RC ? RC.s.x : 0) : 0;
    // lean into a turn, from the feet up, by the angle that balances the sideways pull
    spring(S.bank, clamp(Math.atan(S.v * S.om / G) * st.lean, -0.4, 0.4), 30 / Tn0, 1, dt);
    spring(S.side, 0, 26 / Tn0, 0.7, dt);
    var bankT = Math.tan(S.bank.x), sway0 = sway + S.side.x;
    sway = sway0 + bankT * h;
    if (J && J.stage === 'prep') spring(S.hop, -0.22 * h, 30 / Tn0, 1, dt);
    else if (J && J.stage === 'push') { S.hop.v += J.acc * dt; S.hop.x += S.hop.v * dt; }
    else if (!air) {
      // (the step in which it lands has already been moved through the air: the spring takes over from the next)
      if (J && J.landed) { J.landed = false; S.hop.x = J.y - (S.gRef.x + h + bob); S.hop.v = J.vy; }
      else spring(S.hop, S.stun > 0 ? -0.30 * h * S.braceH : 0, 21 / Tn0, 0.75, dt);       // out of a hard landing the body stays down until it has gathered itself
      if (J && J.stage === 'land' && J.t > 0.3 * Tn0 && Math.abs(S.hop.x) < 0.01 * L) S.jump = null;
    } else { S.hop.x = 0; S.hop.v = 0; }
    S.hop.x = Math.max(S.hop.x, -0.45 * h);
    var y0 = air ? J.y : S.gRef.x + h + bob + iy + S.hop.x;

    /* A person's hips turn with the legs, forward on the side of the leg that comes forward, and tip down on the side of
       the leg in the air. hy: right side forward; hr: right side up. */
    var hy = 0, hr = 0;
    if (ch.human) {
      var psR = frac(S.phase + gp.phases[0]), hk = gp.moving * (1 + 0.2 * hb.hips) * (1 - 0.5 * S.wade), ht = W.turn * (1 - 0.35 * Math.min(LQ, 1));
      hy = lerp(0.080, 0.125, gp.run) * ht * hk * dx * Math.cos(TAU * (psR - lerp(1, 0.6, gp.run)));
      hr = lerp(0.055, 0.080, gp.run) * W.hips * ch.sway * hk * Math.cos(TAU * (psR - lerp(0.22, 0.13, gp.run))) + 0.055 * S.rest.x.x;
      if (RC) hy -= 0.22 * RC.w.x;      // (the hips turned to the foot that is behind)
      hy += S.bl.hy;
    }
    var hips = [], ankles = [], footYaw = [], need = 0;
    for (i = 0; i < S.legs.length; i++) {
      lg = S.legs[i]; ld = ch.legs[i];
      var at = ld.attach;
      var cpl = cp, snl = sn;
      if (flex) { var fa = pitch + (at[0] < 0 ? flex : -flex); cpl = Math.cos(fa); snl = Math.sin(fa); }      // each end of a bending spine carries its own legs
      var hip = [S.x + ix + at[0] * cpl - at[1] * snl, y0 + at[0] * snl + at[1] * cpl, at[2] + sway];
      if (ch.human) { hip[0] += at[2] * Math.sin(hy); hip[1] += at[2] * Math.sin(hr); hip[2] -= at[2] * (1 - Math.cos(hy) * Math.cos(hr)); }
      var ball = [lg.ball[0], lg.ball[1] + lg.drop, lg.ball[2]];
      var ankle = ball, heel = null, toe = null, fy = 0;
      if (ld.foot) {
        var F = ld.foot;
        if (!lg.swing) {
          var behind = (hip[0] - ball[0]) / L, most = ch.human ? Math.max(lerp(0.42, (0.5 * gp.duty - 0.013) * gp.stride / L, 0.8), 0.2) : 1;
          var was = lg.alpha, heelA = (ch.human ? lerp(heelUp(behind, most, gp.moving), F.heelLift * (smooth(0.06, 0.46, behind) + 0.25 * smooth(0.44, 0.60, behind)), gp.run) : F.heelLift * smooth(0.2, 0.62, behind)) * (0.4 + 0.6 * gp.moving);
          // it lands as it was held in the air, and from there is let down on to the ground: not with a jolt, and quickly
          if (lg.join != null) { lg.strike = sp(lg.join - heelA); lg.join = null; } else settle(lg.strike, 2 / ((ch.human ? 0.026 : 0.035) * gp.Tn), dt);
          lg.alpha = lg.strike.x + heelA;
          lg.turn = ch.human ? clamp((lg.alpha - was) / dt * gp.Tn, 0, 15) : 0;      // how fast it tips, for the swing to go on with
          lg.roll = ch.human ? F.toe * toeRoll(behind, most) * gp.moving * (1 - gp.run) : 0;
        }
        lg.up = lg.swing ? 0 : TIPTOE * (S.actRise || 0) + (ch.human && i < 2 ? Math.max(0, S.bl.heel[i] - 0.7 * Math.max(lg.alpha, 0)) : 0);      // (up on his toes for something, and not twice as far where the heel is up already)
        var al = lg.alpha + lg.up, rot = al - (lg.swing ? 0 : lg.slope);
        var ca = Math.cos(rot), sa = Math.sin(rot);
        var up2 = lg.swing ? 0 : lg.roll, b2 = [ball[0] + (up2 ? F.toe - Math.sqrt(F.toe * F.toe - up2 * up2) : 0), ball[1] + (F.fb + F.hb) * Math.sin(heelDown(-al, lg.swing && !lg.swing.air ? 0.25 * smooth(0, 0.2, lg.swing.s) * (1 - smooth(0.85, 1, lg.swing.s)) : 0)) + up2, ball[2]];   // toes up: pivot on the heel
        ankle = [b2[0] - F.fb * ca + F.ah * sa, b2[1] + F.fb * sa + F.ah * ca, b2[2]];
        heel = [b2[0] - (F.fb + F.hb) * ca, b2[1] + (F.fb + F.hb) * sa, b2[2]];
        // the toes: flat on the ground while the heel comes up; in the air, in line with the foot
        var ta = rot > 0 ? (ch.human && lg.swing && !lg.swing.air ? lerp(Math.asin(clamp((lg.swing.roll0 || 0) / F.toe, 0, 1)), rot, smooth(0, 0.25, lg.swing.s)) : 0) : rot;
        toe = up2 ? [ball[0] + F.toe, ball[1], ball[2]] : ta === 0 ? [b2[0] + F.toe, b2[1], b2[2]] : [b2[0] + F.toe * Math.cos(ta), b2[1] - F.toe * Math.sin(ta), b2[2]];
        ball = b2;
        if (ch.human) {
          /* the foot keeps the way it was put down while the body turns over it, and swings round to the body's new way in the air; people's toes point a little out */
          fy = wrapPi(lg.hd - S.h); fy = clamp(fy, -0.9, 0.9) * lerp(0.5, 1, gp.moving) * (lg.swing ? lg.swing.air ? 1 - S.airB : 1 - smooth(0, 0.7, lg.swing.s) : 1);
          fy += (ld.side > 0 ? 1 : -1) * (i < 2 ? S.bl.out[i].x : 0);
          var fo = fy + (ld.side > 0 ? 1 : -1) * lerp(0.12, 0.04, gp.run) * W.toes * Math.abs(dx), cf = Math.cos(fo), sf = Math.sin(fo);
          ankle = [b2[0] + (ankle[0] - b2[0]) * cf, ankle[1], b2[2] + (ankle[0] - b2[0]) * sf]; heel = [b2[0] + (heel[0] - b2[0]) * cf, heel[1], b2[2] + (heel[0] - b2[0]) * sf]; toe = [b2[0] + (toe[0] - b2[0]) * cf, toe[1], b2[2] + (toe[0] - b2[0]) * sf];
        }
      }
      footYaw[i] = fy; hips.push(hip); ankles.push({ ankle: ankle, heel: heel, toe: toe, ball: ball });
      if (!lg.swing) {
        var Lmax = (ch.human ? lerp(0.9965, 0.9925, gp.run) : 0.985) * (ld.upper + ld.lower);
        var dh2 = Math.pow(ankle[0] - hip[0], 2) + Math.pow(ankle[2] - hip[2], 2);
        var top = ankle[1] + Math.sqrt(Math.max(Lmax * Lmax - dh2, 0));
        lg.over = hip[1] - top; lg.behind = hip[0] - ankle[0];
        need = Math.max(need, ch.human ? heelDown(lg.over, 0.006 * L) : lg.over);      // (the last of the reach is given up by degrees, or the knee would lock with a snap)
        // a planted foot that the body has been carried across in a side step has run out of room as surely as one out of reach
        if (dz && (ld.side > 0 ? 1 : -1) * lg.ball[2] < 0.25 * footClear(ch)) { lg.over = Math.max(lg.over, 0.04 * L); lg.behind = Math.max(lg.behind, 1e-3); }
      } else {
        lg.over = 0;
        /* A foot on its way down: what its leg will want when it lands is let in as the landing nears, so that the
           hips are already there and do not drop the moment it touches. */
        var sw3 = lg.swing, ws = sw3.air || sw3.tx == null || sw3.tz == null ? 0 : smooth(0.45, 1, sw3.s);
        if (ws > 0) {
          var Lm2 = (ch.human ? lerp(0.9965, 0.9925, gp.run) : 0.985) * (ld.upper + ld.lower), hx3 = hip[0] + S.v * dx * (sw3.tRem || 0);
          var px3 = ankle[0] + sw3.tx - lg.ball[0], py3 = ankle[1] + sw3.ty - lg.ball[1], pz3 = ankle[2] + sw3.tz - lg.ball[2];
          var d3 = Math.pow(px3 - hx3, 2) + Math.pow(pz3 - hip[2], 2);
          need = Math.max(need, ws * (hip[1] + bobL - (py3 + Math.sqrt(Math.max(Lm2 * Lm2 - d3, 0)))));
        }
      }
      var raw = clamp((lg.ball[0] - hip[0]) / (0.5 * stanceTravel + 0.08 * L), -1, 1);
      lg.fwd += (raw - lg.fwd) * decay(40 / Tn0, dt);
    }
    // a trailing foot that has run out of reach steps early, as long as enough other feet are down
    if (!standing) {
      var down = S.legs.filter(function (l) { return !l.swing; }).length;
      for (i = 0; i < S.legs.length; i++) {
        lg = S.legs[i];
        if (!lg.swing && lg.over > (ch.human ? 0.015 + 0.10 * Tr.on * stairs : 0.03) * L && lg.behind > 0 && down - 1 >= Math.max(1, (S.legs.length >> 1) - 1) && lg.psi < gp.duty - 0.02) {
          if (lg.psi > gp.duty - 0.2) {
            // close to its normal lift-off: simply start the real step a little early
            if (stairs > 0) feel(S, terrain, L);
            lg.swing = { s: 0, psi0: lg.psi, early: true, start: lg.ball.slice(), alpha0: tilt(lg), roll0: lg.roll || 0, on: (lg.turn || 0) * (1 - gp.duty) * gp.period / gp.Tn, manual: false, rate: 0, tx: lg.ball[0], ty: lg.ball[1], tz: lg.ball[2] };
          } else {
            // far out of step (a gait change): one quick corrective step
            lg.swing = { s: 0, psi0: 0, start: lg.ball.slice(), alpha0: tilt(lg), manual: true, rate: 1 / Math.max(0.7 * (1 - gp.duty) * gp.period, 0.08 * gp.Tn), tx: lg.ball[0], ty: lg.ball[1], tz: lg.ball[2] };
          }
          down--;
        }
      }
    }
    // if a planted leg still cannot reach, the body sinks instead of the foot sliding
    need = Math.min(need, 0.4 * h);
    // (just down from the air the hips are coming down anyway: the reach is taken up gently)
    S.reachDrop += (need - S.reachDrop) * (need > S.reachDrop ? decay(J && J.stage === 'land' && J.t < 0.06 * Tn0 ? 10 : 50, dt) : decay(1 / (0.08 * gp.Tn), dt));
    S.y = y0 - S.reachDrop;

    var legs = [];
    for (i = 0; i < S.legs.length; i++) {
      lg = S.legs[i]; ld = ch.legs[i];
      hips[i][1] -= S.reachDrop;
      if (ch.human) {      // a leg comes gently to its full length, and not with a snap
        var an = ankles[i], full = ld.upper + ld.lower, r0 = len(sub(an.ankle, hips[i])) / full;
        // (in the air its knee stays a little bent; on the ground, as it leaves it and as it comes back to it, hardly)
        var fs0 = lg.swing && !lg.swing.air ? Math.max(smooth(0.80, 1, lg.swing.s), 1 - smooth(0, 0.30, lg.swing.s)) : 1, r1 = lerp(0.980, 0.9925, fs0), room1 = lerp(0.016, 0.004, fs0);
        if (r0 > r1) {
          // (with the foot on the ground it is the heel that gives, not the hold of the ball)
          var ex0 = r0 - r1 - room1 * (1 - Math.exp((r1 - r0) / room1)); if (an.heel) heelGive(an, hips[i], full * (r0 - fs0 * ex0));
          var in1 = sub(hips[i], an.ankle), l1 = len(in1), in0 = mul(in1, Math.max(0, l1 - full * (r0 - ex0)) / l1); ['ankle', 'heel', 'toe', 'ball'].forEach(function (q) { if (an[q]) an[q] = add(an[q], in0); });
        }
      }
      var k = ik2(hips[i], ankles[i].ankle, ld.upper, ld.lower, ch.human ? [1, 0, (ld.side > 0 ? 0.14 : -0.14) * gp.moving + 0.5 * footYaw[i]] : ld.pole);      // (a person's knees point a little out, and half-way to where the foot points)
      legs.push({
        hip: hips[i], knee: k.mid, ankle: k.end, heel: ankles[i].heel, toe: ankles[i].toe, ball: ankles[i].ball,
        planted: !lg.swing, target: lg.swing ? [lg.swing.tx, lg.swing.ty, lg.swing.tz === undefined ? ld.rest[1] : lg.swing.tz] : null, side: ld.side
      });
    }

    // backpack / tail: a loose spring dragged along by the body's vertical motion
    var vy = (S.y - S.lastY) / dt; S.lastY = S.y;
    S.pack.v -= (vy - (S.packVy || 0)) * 0.6; S.packVy = vy;
    spring(S.pack, 0, 60 / Tn0, 0.35, dt);

    S.stats = {
      Fr: gp.Fr, stride: gp.stride, period: gp.period, duty: gp.duty, run: gp.run, phases: gp.phases, v: S.v,
      gait: air ? (J.fell ? 'Fall' : 'Jump') : standing || S.v < 0.02 ? 'Standing' : S.wade > 0.3 ? 'Wading' : gp.gal > 0.5 ? 'Gallop' : gp.run > 0.5 ? (ch.kind === 'quad' && S.legs.length > 2 ? 'Trot' : 'Run') : 'Walk',
      idlePeriod: P,
      steps: S.v > 0.02 ? 60 * S.legs.length / gp.period : 0,
      air: ch.gait.run ? Math.max(0, 1 - 2 * gp.duty) : 0
    };
    var accLean = Math.atan(S.a / G) * 0.55 * st.lean;
    S.local = upperBody(S, ch, inp, st, dt, legs, {
      root: [S.x + ix, S.y, sway], pitch: pitch, gp: gp, Tn: Tn0, idle: idle, P: P, bank: bankT, sway0: sway0,
      aim: inp.aim && !S.carry ? toL([inp.aim[0], inp.aim[1], inp.aim.length > 2 ? inp.aim[2] : S.pz]) : null,
      toL: toL, toW: toW, terrain: terrain, env: env, flex: flex,
      human: ch.human ? { dx: dx, psi: frac(S.phase + gp.phases[0]) } : null, om: S.om,
      drift: [mvl[0] + S.kv[0] * hc + S.kv[1] * hs, mvl[1] - S.kv[0] * hs + S.kv[1] * hc],
      prep: J && (J.stage === 'prep' || J.stage === 'push') ? clamp(-S.hop.x / (0.22 * h), 0, 1) : 0,
      leanBase: ((0.03 + 0.05 * Math.min(gp.Fr, 2) + 0.09 * gp.run) * st.lean * dx + accLean * dx + 0.42 * S.crouch) - 0.8 * S.hop.x / h - 0.06 * S.airB + (ch.human ? 0.03 * hb.lean + 0.015 * vn[7] - 0.045 * gp.run * dx + W.lean * (1 - 0.5 * gp.run) + (LD ? LD.lean : 0) + (RC ? (RC.hip ? 0.02 : 0.08) * RC.q.x : 0) : 0)
    });
    S.local.heading = S.h; if (ch.human) S.had = S.local;      // (where what he carries was, for its weight at the next step)
    if (ch.fly) S.local.wings = wingPose(ch, S.local.root, S.local.axis, S.local.up, 0, 0, 1);
    for (i = 0; i < S.legs.length; i++) { lg = S.legs[i]; if (!lg.swing && !lg.w) lg.w = toW(lg.ball); }
    S.stats.heading = S.h; S.stats.turn = S.om; S.stats.ammo = S.ammo ? S.ammo.slice() : null; S.stats.kit = S.kit; S.stats.action = S.act ? S.act.name : null;
    S.pose = poseToWorld(S.local, { ox: S.x, px: S.px, pz: S.pz, c: hc, s: hs });
  }

  // ------------------------------------------------- props, kits and firing
  /* A prop is a thing held in the hands. Its points are [along, up] in metres from its rear end, in the
     prop's own plane. A kit is the set of props a character carries. Every prop has a place when held
     ready and a place when stowed: the rifle across the back, pistols in hip holsters.
     mass: what it weighs (kg), feed: and what it is loaded with when full; com: where on it that weight is.
     A gun for the shoulder also has butt: how high on its rear end the middle of the butt plate is, eye: how high above the bore whoever
     aims looks along it, and near: the nearest place on it for the other hand (fore: the place it likes best).
     pump: how far its fore-end goes back between shots; each: seconds to load one round, for a gun loaded one at a time.
     ch.things = { rifle: { ... } } says how a character's own rifle differs: any of these numbers, and rate (rounds a second). */
  var PROPS = {
    rifle: { mass: 3.6, feed: 0.5, com: [0.40, -0.03], len: 0.91, body: 0.57, grip: [0.24, -0.06], gripLow: [0.225, -0.115], fore: [0.53, -0.035], magA: [0.35, -0.035], magB: [0.35, -0.15], butt: -0.045, eye: 0.068, near: 0.39,
      kick: 1.5, rise: 5, rounds: 30, reload: 1.7, seat: 0.80 },
    pistol: { mass: 0.8, feed: 0.2, com: [0.07, -0.03], len: 0.20, body: 0.12, grip: [0.025, -0.03], gripLow: [0.0, -0.11], fore: null, magA: [0.012, -0.045], magB: [0.012, -0.12], eye: 0.034,
      kick: 1.6, rise: 3, rounds: 12, reload: 1.1, seat: 0.60 },
    // a sword: 'muzzle' is its point, 'body' where the blade starts. A shield: a board held by a grip behind its middle; it faces the way its 'up' points away from
    sword: { mass: 1.2, com: [0.27, 0], len: 0.95, body: 0.15, grip: [0.07, 0], gripLow: [0.13, -0.09], fore: null, magA: [0.13, 0.09], magB: [0.13, -0.09], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    shield: { mass: 4.5, com: [0.31, 0], len: 0.62, body: 0.31, grip: [0.31, 0.06], gripLow: [0.31, 0.02], fore: null, magA: [0.26, 0.0], magB: [0.36, 0.0], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    // what people who are not soldiers carry. A case by its handle: 'o' and 'muzzle' are its top corners, 'magA' and 'magB' its bottom ones.
    // A case on wheels pulled by its handle: 'o' is the axle, 'body' where the case ends and the handle's rods begin, 'muzzle' the grip;
    // 'magA' to 'magB' is the middle line of the case itself, which lies on the side of the rods away from the ground.
    'case': { mass: 6, com: [0.21, -0.17], len: 0.42, body: 0.21, grip: [0.21, 0.035], gripLow: [0.21, 0], fore: null, magA: [0, -0.30], magB: [0.42, -0.30], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    trolley: { mass: 14, com: [0.30, 0.11], len: 0.98, body: 0.56, grip: [0.98, 0], gripLow: [0.90, 0], fore: null, magA: [0.03, 0.11], magB: [0.56, 0.11], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0, wheel: 0.035 },
    // a gunner's: a chaingun carried at the hip by its rear grip and the handle on top, its barrels from 'body' to the muzzle and its
    // ammunition in a box under it ('magA' to 'magB'); and the same gun as one of a pair, one in each hand
    chaingun: { mass: 15, feed: 7, com: [0.42, -0.06], len: 1.05, body: 0.50, grip: [0.10, -0.07], gripLow: [0.08, -0.16], fore: [0.42, 0.11], magA: [0.30, -0.07], magB: [0.30, -0.24], kick: 0.32, rise: 0.5, rounds: 200, reload: 3.2, seat: 0.80 },
    sidegun: { mass: 11, feed: 5, com: [0.42, -0.06], len: 1.05, body: 0.50, grip: [0.10, -0.07], gripLow: [0.08, -0.16], fore: null, magA: [0.30, -0.07], magB: [0.30, -0.24], kick: 0.32, rise: 0.5, rounds: 150, reload: 3.2, seat: 0.80 },
    // a shotgun: shouldered as a rifle is, its fore-end worked back and forward after every shot; 'magA' to 'magB' is a shell at the port
    // a launcher: a tube on the right shoulder; 'magA' to 'magB' is the rocket in its mouth (inside the tube when there is none: 'back')
    // a flamethrower: a lance at the hip, fed from the tanks on the back; 'magA' to 'magB' is the canister under it
    shotgun: { mass: 3.3, feed: 0.4, com: [0.42, -0.03], len: 0.95, body: 0.50, grip: [0.26, -0.06], gripLow: [0.245, -0.115], fore: [0.58, -0.045], magA: [0.42, -0.035], magB: [0.42, -0.08], butt: -0.092, eye: 0.024, near: 0.53, kick: 3.4, rise: 10, rounds: 8, reload: 2.2, seat: 0.80, pump: 0.105, each: 1.0 },
    launcher: { mass: 6.4, feed: 2.6, com: [0.55, 0], len: 0.95, body: 0.30, grip: [0.50, -0.07], gripLow: [0.49, -0.16], fore: [0.68, -0.06], magA: [0.92, 0], magB: [1.14, 0], kick: 2.2, rise: 3, rounds: 1, reload: 2.8, seat: 0.78, back: 0.62 },
    flamer: { mass: 7, feed: 2, com: [0.35, -0.04], len: 0.90, body: 0.42, grip: [0.10, -0.07], gripLow: [0.08, -0.16], fore: [0.40, -0.06], magA: [0.22, -0.06], magB: [0.22, -0.20], kick: 0.04, rise: 0, rounds: 120, reload: 3.0, seat: 0.80 },
    // swords for two hands: 'grip' is the right hand behind the guard, 'fore' the left one at the end of the hilt, 'magA' to 'magB' the guard. A katana has one
    // edge, on the side its 'up' points away from, and is bent a little, its point upwards (curve: how deep, m)
    longsword: { mass: 1.5, com: [0.355, 0], len: 1.16, body: 0.26, grip: [0.205, 0], gripLow: [0.25, -0.09], fore: [0.075, 0], magA: [0.25, 0.11], magB: [0.25, -0.11], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    katana: { mass: 1.13, com: [0.41, 0], len: 1.04, body: 0.30, grip: [0.225, 0], gripLow: [0.29, -0.036], fore: [0.085, 0], magA: [0.29, 0.036], magB: [0.29, -0.036], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0, curve: 0.017 },
    // tools: they lie along their handle, which begins at 'o'; what hits is on the side their 'up' points away from, 'magA' to 'magB' the head from its back to there. A shovel's blade is from 'body' to
    // the end, and what is on it lies on the side of its 'up'. 'grip' and 'fore' are wherever the hands are on it just then (js/tools.js)
    hammer: { mass: 0.68, com: [0.24, 0], len: 0.33, body: 0.28, grip: [0.07, 0], gripLow: [0.10, -0.02], fore: null, magA: [0.315, 0.065], magB: [0.315, -0.055], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    axe: { mass: 2.2, com: [0.66, -0.02], len: 0.86, body: 0.76, grip: [0.68, 0], gripLow: [0.71, -0.02], fore: [0.07, 0], magA: [0.825, 0.055], magB: [0.825, -0.115], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    pickaxe: { mass: 3.0, com: [0.70, -0.01], len: 0.90, body: 0.81, grip: [0.70, 0], gripLow: [0.73, -0.02], fore: [0.08, 0], magA: [0.855, 0.27], magB: [0.855, -0.29], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 },
    shovel: { mass: 1.8, com: [0.76, 0], len: 1.22, body: 0.94, grip: [0.62, 0], gripLow: [0.65, -0.02], fore: [0.66, 0], magA: [0, 0.055], magB: [0, -0.055], kick: 0, rise: 0, rounds: 0, reload: 0, seat: 0 }
  };
  // civil: a kit for people who are not soldiers (and only for them); it is in the hand whether or not weapons are asked for.
  // pace: the fastest it can be taken along, as a Froude number's root (1 is a hurried jog)
  // spin: seconds a chaingun's barrels take to come up to speed once the trigger is pulled - let go of it and they must come up
  // again. bodyKick: how hard each round pushes the body back, where that is not the body's own (0.5)
  var KITS = { rifle: { props: ['rifle'], rate: 9 }, pistols: { props: ['pistol', 'pistol'], rate: 7 }, sword: { props: ['sword', 'shield'], rate: 0, melee: true, blade: 'sword' },
    hands: { props: [], rate: 0, melee: true, civil: true }, 'case': { props: ['case'], rate: 0, melee: true, civil: true },
    trolley: { props: ['trolley'], rate: 0, melee: true, civil: true, pace: 1.0 },
    chaingun: { props: ['chaingun'], rate: 22, spin: 0.35, pace: 0.85, bodyKick: 0.10 }, chainguns: { props: ['sidegun', 'sidegun'], rate: 30, spin: 0.35, pace: 0.70, bodyKick: 0.10 },
    // a shotgun kicks hard and is pumped between shots; a launcher is steadied for a moment before it fires (its 'spin') and is loaded
    // again as soon as it has (auto); a flamethrower is a stream of puffs for as long as the trigger is held, and is walked with
    shotgun: { props: ['shotgun'], rate: 1.4, bodyKick: 0.9 }, rpg: { props: ['launcher'], rate: 0.5, spin: 0.45, pace: 0.85, bodyKick: 1.3, auto: true },
    flamer: { props: ['flamer'], rate: 14, pace: 0.80, bodyKick: 0.02, stream: true },
    pistol: { props: ['pistol'], rate: 4, both: true },      // one gun, both hands round its grip
    longsword: { props: ['longsword'], rate: 0, melee: true, blade: 'longsword' }, katana: { props: ['katana'], rate: 0, melee: true, blade: 'katana' },
    // tools, for soldiers and for everybody else (any): inp.work, js/tools.js
    hammer: { props: ['hammer'], rate: 0, melee: true, tool: 'hammer', any: true }, axe: { props: ['axe'], rate: 0, melee: true, tool: 'axe', any: true }, pickaxe: { props: ['pickaxe'], rate: 0, melee: true, tool: 'pickaxe', any: true }, shovel: { props: ['shovel'], rate: 0, melee: true, tool: 'shovel', any: true } };
  // Any body that bears arms carries any weapon; people who are not soldiers carry their own things, and only those; tools are for everybody.
  function kitFits(ch, name) { return ch.mount.type === 'held' && !!KITS[name] && (KITS[name].any ? !!api.tools : !KITS[name].civil === !ch.mount.civil); }
  // the kits a character can carry; none for one that holds nothing in its hands
  function kitsOf(ch) { return ch.mount.type === 'held' ? Object.keys(KITS).filter(function (k) { return kitFits(ch, k); }) : []; }
  /* Blows with a blade. A cut lies in a plane that has straight ahead in it and leans over to the right by plane (radians; less than nothing: to the left).
     In it the blade turns from a to b (0: straight ahead, up from there), and the arm, a little ahead of the blade, from arm[0] to arm[1] about
     c (forward, up, right of the point between his shoulders), the hand as far from it as r says: at the start, as it lands, at the end. As
     both turn in one plane, the edge goes first, all the way. A thrust goes along its own line by r.
     wind, cut, back: seconds to wind up, to cut, to come back; lands: when it does, as a share of the cut. Whoever does it winds up with hips and shoulders
     (hips: right side forward; turn: to the right) and lets them go in that order, the hips first; lean: forward; on: how far the
     hips go forward with it, foot: how far ahead the right foot comes down for that (m). room: how far the shield gets out of the way (forward, up, right),
     from when till when; low: the same where the blow goes low. up: the blade rises, its edge first; bow: how far the hands go round in front of his face on
     their way back (m); one: with one hand. */
  var SWINGS = {
    slash: { wind: 0.36, cut: 0.46, back: 0.46, lands: 0.64, plane: 0.85, a: 2.25, b: -1.05, arm: [1.75, -0.85], r: [0.34, 0.50, 0.40], c: [0.04, -0.04, 0.10], hips: [-0.62, 0.52], turn: [0.80, -0.56], lean: [-0.06, 0.18], on: 0.3, foot: 0.5, leg: 0, load: 0.08, deep: 0.26, side: 0.10, pole: [-0.3, -0.5, 1], room: [-0.16, -0.02, -0.15, 0.36, 0.70], low: [-0.04, 0.08, -0.24] },
    chop: { wind: 0.40, cut: 0.44, back: 0.46, lands: 0.68, plane: 0.10, a: 2.45, b: -0.55, arm: [1.95, -0.55], r: [0.42, 0.51, 0.44], c: [0.03, 0.02, 0.14], hips: [-0.46, 0.36], turn: [0.44, -0.36], lean: [-0.10, 0.24], on: 0.31, foot: 0.52, leg: 0, load: 0.08, deep: 0.3, side: 0.03, pole: [0.2, -0.3, 1], room: [-0.06, 0, -0.04, 0.36, 0.70] },
    backhand: { wind: 0.36, cut: 0.44, back: 0.44, lands: 0.62, plane: -0.95, a: 2.10, b: -0.95, arm: [1.55, -0.75], r: [0.34, 0.50, 0.42], c: [0.16, -0.06, 0.04], hips: [0.40, -0.40], turn: [-0.66, 0.50], lean: [0.02, 0.16], on: 0.27, foot: 0.46, leg: 1, load: 0.06, deep: 0.24, side: -0.09, pole: [0.2, -0.8, 0.8], room: [0.07, -0.30, -0.05, 0, 0.27], low: [-0.16, -0.42, -0.24] },
    thrust: { wind: 0.32, cut: 0.28, back: 0.48, lands: 0.85, r: [0, 0.58, 0.58], from: [-0.06, -0.10, 0.24], way: [1, -0.02, -0.10], hips: [-0.52, 0.52], turn: [0.56, -0.70], lean: [-0.03, 0.24], on: 0.42, foot: 0.7, leg: 0, load: 0.07, deep: 0.28, side: 0.02, pole: [-0.6, -0.8, 0.7], room: [-0.08, 0, -0.08, 0.25, 0.50] }
  };
  /* Each kind of sword has its own way (BLADES). two: held with both hands; cuts: its blows, by the same names (one it does not have is a slash); guards: where it is held between
     them, by the name inp.stance gives: hand (forward, up, right of the point between his shoulders), way (the blade's), over (the axis it is raised about: says where the
     edge is), lead (0: the right foot is in front, 1: the left), hips and turn (as in a blow). feet: how he stands: front, how far ahead that foot is, back, how far
     behind the other, wide, how far each is further out than usual (m), out, how far each is turned out, the front and the rear one (radians), low, how deep he is in his knees, heel, how far the
     heel behind is up (radians).
     In a blow: leg, the foot that goes with it (0: the right, for what comes from the right, 1: the left); load, how far his weight goes back over the other one first (m); deep, how low he is as it
     lands; side, how far he leans over to the side it goes to (radians); follow, how far the foot behind is drawn up after it, where that leg was in front already (m); hold, how long he stays there before he goes back (s; it is part of back).
     sheath: at the left hip: at, its mouth (forward, up and right of the hips), way, down it, over; pull: how far the left hand draws it back; out: which way the hand goes
     that draws, roll: over, as the point comes free; draw, away: seconds to draw it and to put it away; hold: 1, the left hand is at its mouth */
  var CUTS = {
    longsword: {
      slash: { wind: 0.36, cut: 0.44, back: 0.56, lands: 0.62, plane: 0.75, a: 2.30, b: -1.00, arm: [1.50, -1.20], r: [0.36, 0.44, 0.42], c: [0.08, -0.02, 0.06], hips: [-0.72, 0.58], turn: [0.62, -0.50], lean: [-0.10, 0.28], on: 0.46, foot: 0.78, leg: 0, load: 0.12, deep: 0.42, side: 0.16, pole: [-0.2, -0.5, 0.9], bow: 0.06 },
      chop: { wind: 0.38, cut: 0.42, back: 0.56, lands: 0.66, plane: 0.08, a: 2.45, b: -0.50, arm: [1.50, -0.95], r: [0.45, 0.42, 0.44], c: [0.06, -0.02, 0.01], hips: [-0.54, 0.40], turn: [0.36, -0.28], lean: [-0.14, 0.34], on: 0.46, foot: 0.78, leg: 0, load: 0.12, deep: 0.46, side: 0.02, pole: [-0.2, -0.5, 0.9], bow: 0.08 },
      backhand: { wind: 0.36, cut: 0.42, back: 0.54, lands: 0.62, plane: -0.80, a: 2.20, b: -0.95, arm: [1.45, -1.10], r: [0.33, 0.42, 0.42], c: [0.11, -0.02, 0.03], hips: [0.44, -0.50], turn: [-0.58, 0.46], lean: [-0.03, 0.25], on: 0.40, foot: 0.66, leg: 1, load: 0.11, deep: 0.40, side: -0.16, pole: [0, -0.7, 0.8], bow: 0.04 },
      thrust: { wind: 0.30, cut: 0.26, back: 0.52, lands: 0.85, r: [0, 0.34, 0.34], from: [0.17, -0.20, 0.13], way: [1, 0.08, -0.24], hips: [-0.58, 0.50], turn: [0.48, -0.36], lean: [-0.05, 0.30], on: 0.50, foot: 0.84, leg: 0, load: 0.10, deep: 0.42, side: 0.02, pole: [-0.5, -0.8, 0.6] },
      rise: { wind: 0.40, cut: 0.44, back: 0.58, lands: 0.55, plane: -0.70, up: true, a: -2.20, b: 1.25, arm: [-1.30, 0.95], r: [0.42, 0.44, 0.40], c: [0.09, -0.03, 0.02], hips: [-0.64, 0.52], turn: [0.60, -0.46], lean: [0.20, 0.02], on: 0.42, foot: 0.70, leg: 0, load: 0.10, deep: 0.16, side: -0.08, pole: [-0.4, -0.5, 0.8] }
    },
    katana: {
      slash: { wind: 0.36, cut: 0.30, back: 0.78, lands: 0.76, plane: 0.52, a: 2.25, b: -0.22, arm: [1.50, -1.05], r: [0.37, 0.42, 0.45], c: [0.08, -0.02, 0.04], hips: [-0.42, 0.28], turn: [0.40, -0.28], lean: [-0.04, 0.14], on: 0.40, foot: 0.62, leg: 0, load: 0.08, deep: 0.36, side: 0.07, follow: 0.28, hold: 0.14, pole: [-0.2, -0.5, 0.9], bow: 0.07 },
      chop: { wind: 0.36, cut: 0.28, back: 0.82, lands: 0.80, plane: 0, a: 2.36, b: -0.08, arm: [1.50, -0.88], r: [0.44, 0.41, 0.43], c: [0.06, -0.02, 0], hips: [-0.16, 0.08], turn: [0.10, -0.06], lean: [-0.06, 0.14], on: 0.42, foot: 0.64, leg: 0, load: 0.08, deep: 0.40, side: 0, follow: 0.30, hold: 0.14, pole: [-0.2, -0.5, 0.9], bow: 0.09 },
      backhand: { wind: 0.36, cut: 0.30, back: 0.78, lands: 0.76, plane: -0.52, a: 2.20, b: -0.22, arm: [1.45, -1.00], r: [0.33, 0.41, 0.44], c: [0.11, -0.02, 0.03], hips: [0.26, -0.22], turn: [-0.38, 0.28], lean: [-0.02, 0.13], on: 0.38, foot: 0.60, leg: 0, load: 0.06, deep: 0.36, side: -0.07, follow: 0.26, hold: 0.14, pole: [0, -0.7, 0.8], bow: 0.05 },
      thrust: { wind: 0.26, cut: 0.20, back: 0.72, lands: 0.85, r: [0, 0.25, 0.25], from: [0.25, -0.24, 0.02], way: [1, 0.12, -0.02], hips: [-0.12, 0.12], turn: [0.10, -0.10], lean: [-0.03, 0.17], on: 0.46, foot: 0.70, leg: 0, load: 0.06, deep: 0.36, side: 0, follow: 0.32, hold: 0.14, pole: [-0.4, -0.8, 0.5] },
      rise: { wind: 0.40, cut: 0.32, back: 0.78, lands: 0.55, plane: -0.60, up: true, a: -2.25, b: 1.00, arm: [-1.30, 0.80], r: [0.41, 0.42, 0.41], c: [0.09, -0.03, 0.01], hips: [-0.40, 0.34], turn: [0.50, -0.38], lean: [0.12, 0.05], on: 0.34, foot: 0.56, leg: 0, load: 0.07, deep: 0.16, side: -0.06, follow: 0.24, hold: 0.14, pole: [-0.4, -0.5, 0.8] },
      draw: { wind: 0.78, cut: 0.30, back: 0.82, lands: 0.62, plane: -1.32, a: 2.45, b: -0.30, arm: [1.15, -0.70], r: [0.42, 0.50, 0.50], c: [0.08, 0.06, 0.06], hips: [0.22, -0.34], turn: [-0.30, 0.56], lean: [0.06, 0.12], on: 0.34, foot: 0.6, leg: 0, load: 0.05, deep: 0.3, side: -0.07, follow: 0.26, hold: 0.14, pole: [-0.2, -0.8, 0.7], one: true }
    }
  };
  var BLADES = {
    sword: { two: false, cuts: SWINGS, guards: null, feet: { front: 0.17, back: 0.19, wide: 0.04, out: [0.02, 0.50], low: 0.14, heel: 0.05 },
      sheath: { at: [0.03, -0.035, -0.17], way: [-0.43, -0.90, 0], over: [0, 0, 1], pull: 0, out: [0.45, 0.74, 0.50], roll: [0, 0, 1], hold: 0, turn: 0.22 }, draw: 0.85, away: 1.10 },
    longsword: { two: true, cuts: CUTS.longsword, feet: { front: 0.21, back: 0.27, wide: 0.05, out: [0.04, 0.75], low: 0.19, heel: 0.08 }, guards: {
        middle: { hand: [0.27, -0.26, 0.15], way: [0.90, 0.40, -0.16], over: [0, 0, 1], lead: 1, hips: -0.46, turn: 0.24 }, high: { hand: [0.13, 0.04, 0.20], way: [-0.42, 0.90, 0.05], over: [0, 0, 1], lead: 1, hips: -0.54, turn: 0.36 },
        beside: { hand: [0.27, 0.22, 0.16], way: [0.95, -0.18, -0.25], over: [0, 1, 0], lead: 1, hips: -0.56, turn: 0.38 }, low: { hand: [0.35, -0.46, 0.02], way: [0.80, -0.60, 0], over: [0, 0, 1], lead: 0, hips: 0.30, turn: -0.12 } },
      sheath: { at: [0.05, 0.05, -0.17], way: [-0.71, -0.69, -0.12], over: [0, 0, 1], pull: 0.07, out: [0.38, 0.78, 0.50], roll: [0, 0, 1], via: { way: [0.20, 0.35, -0.91], over: [0, 1, 0] }, hold: 1, turn: 0.30 }, draw: 1.15, away: 1.70 },
    katana: { two: true, cuts: CUTS.katana, feet: { front: 0.19, back: 0.20, wide: 0.01, out: [0, 0.20], low: 0.16, heel: 0.22 }, guards: {
        middle: { hand: [0.37, -0.30, 0], way: [0.94, 0.34, 0], over: [0, 0, 1], lead: 0, hips: 0, turn: 0 }, high: { hand: [0.10, 0.44, -0.01], way: [-0.68, 0.72, 0.10], over: [0, 0, 1], lead: 1, hips: -0.24, turn: 0.06 },
        beside: { hand: [0.11, 0.10, 0.17], way: [-0.50, 0.80, 0.22], over: [0, 0, 1], lead: 1, hips: -0.60, turn: 0.40 }, low: { hand: [0.36, -0.42, 0], way: [0.86, -0.50, 0], over: [0, 0, 1], lead: 0, hips: 0, turn: 0 } },
      sheath: { at: [0.10, 0.03, -0.15], way: [-0.88, -0.42, -0.20], over: [0, 0, 1], pull: 0.11, out: [0.74, 0.36, 0.56], roll: [-0.50, 0.10, 0.85], hold: 1, turn: 0.26 }, draw: 1.05, away: 1.90 }
  };
  // of the time it takes to draw: the hand is at the hilt, the point is free
  var AT_HILT = 0.24, FREE = 0.70;
  function bladeOf(S) { return S.kit && KITS[S.kit].blade ? BLADES[KITS[S.kit].blade] : null; }
  function cutOf(a) { return (BLADES[a.blade] || BLADES.sword).cuts[a.kind]; }
  function outOf(q) { return smooth(0.22, 0.95, q); }      // how far it counts as drawn
  // how far from him a slash lands, with the arm and without the step (m): for whoever keeps his distance
  function reachOf(ch, kit) { var bn = KITS[kit] && KITS[kit].blade; if (!bn) return 0; var K = BLADES[bn].cuts.slash, D = thing(ch, bn), q = cutAt(K, K.lands), l = add(q.p, mul(q.d, D.body + 0.72 * (D.len - D.body) - D.grip[0])); var g = ch.torso.len * Math.sin(K.lean[1] + 0.42 * K.deep); return Math.sqrt((l[0] + g) * (l[0] + g) + l[2] * l[2]); }
  // where hand and blade are, s of the way through the cut (0..1): the hand from that point between his shoulders, the way the blade points, its back
  function cutAt(K, s) {
    var w = s * s * (3 - 2 * s), r = s < K.lands ? lerp(K.r[0], K.r[1], smooth(0, K.lands, s)) : lerp(K.r[1], K.r[2], smooth(K.lands, 1, s));
    if (K.way) { var l = len(K.way), d = mul(K.way, 1 / l), n = cross([0, 0, 1], d), nl = len(n); return { p: add(K.from, mul(d, K.r[1] * w)), d: d, n: mul(n, 1 / nl) }; }
    var v = Math.pow(s, 1.2), th = lerp(K.a, K.b, v * v * (3 - 2 * v)), ph = lerp(K.arm[0], K.arm[1], w), e = [0, Math.cos(K.plane), Math.sin(K.plane)];
    return { p: add(K.c, add([r * Math.cos(ph), 0, 0], mul(e, r * Math.sin(ph)))), d: add([Math.cos(th), 0, 0], mul(e, Math.sin(th))), n: mul(add([-Math.sin(th), 0, 0], mul(e, Math.cos(th))), K.up ? -1 : 1) };
  }
  /* How a blow goes that may be stopped on its way (stop: when, how far the cut had come, and how much what it met gives way). w, c, e: when it is wound up,
     when the cut is over, when he stands again; hit: when it would land; T: how far his body is with it, which is stopped as well. */
  var GIVE = { shield: 0, sword: 0 }, BITE = 0.15, REST = 0.10;
  function course(a) {
    var K = cutOf(a), q = a.stop, c = K.wind + K.cut; if (q) c = q.T + REST;
    return { w: K.wind, c: c, e: c + K.back, hit: K.wind + K.lands * K.cut, T: q && a.T > q.T ? q.T + 0.04 * (1 - Math.exp((q.T - a.T) / 0.04)) : a.T };
  }
  // how much of the cut is done, T into the blow: stopped by something hard it springs back a little, in something softer it goes on a little
  function cutTo(a, T) {
    var K = cutOf(a), q = a.stop, d; if (!q || T <= q.T) return clamp((T - K.wind) / K.cut, 0, 1);
    d = T - q.T; return clamp(q.s - (K.way ? 0.05 : 0.16 / Math.abs(K.a - K.b)) * Math.max(0, 1 - 3 * q.give) * (1 - Math.exp(-d / 0.035)) + 0.03 * q.give / K.cut * (1 - Math.exp(-d / 0.03)), 0, 1);
  }
  // how near two lines come (a to b, c to d): how far they are from one another there, and how far along each
  function gapOf(a, b, c, d) {
    var u = sub(b, a), v = sub(d, c), w = sub(a, c), A = dot(u, u), E = dot(v, v), f = dot(v, w), g = dot(u, w), h = dot(u, v), n = A * E - h * h, s, t;
    if (E < 1e-9) { t = 0; s = A < 1e-9 ? 0 : clamp(-g / A, 0, 1); } else { s = n > 1e-9 ? clamp((h * f - g * E) / n, 0, 1) : 0; t = (h * s + f) / E; if (t < 0) { t = 0; s = clamp(-g / (A || 1), 0, 1); } else if (t > 1) { t = 1; s = clamp((h - g) / (A || 1), 0, 1); } }
    var r = sub(add(a, mul(u, s)), add(c, mul(v, t))); return { d: len(r), s: s, t: t };
  }
  /* A body as a blade meets it: rounded rods, in the world: { a, b, r, what: 'head', 'trunk', 'arm', 'leg', 'shield' or 'sword', who }. A shield is a row of them.
     inp.near takes what this gives of somebody else, and anything of the kind besides: a post, a wall's edge. give: how much it gives way
     (0: hard, the blade springs back; 1: it goes through, and it is only told). */
  function shapes(ch, pose, who) {
    var o = [], T = ch.torso, B = ch.bulk, i, c = pose.chest, r = pose.root; if (ch.kind !== 'biped' || !pose.arms) return o;
    function put(a, b, rad, what) { o.push({ a: a, b: b, r: rad, what: what, who: who }); }
    var up = sub(c, r), lt = len(up) || 1, side = mul(pose.side || [0, 0, 1], 0.42 * T.shoulderW), rt = B ? Math.max(0.105, 0.85 * B.front) : 0.105, lo = add(r, mul(up, 0.08 / lt)), hi = add(c, mul(up, -0.03 / lt));
    put(pose.head, pose.head, T.headR + 0.012, 'head'); for (i = -1; i <= 1; i += 2) put(add(lo, mul(side, 0.8 * i)), add(hi, mul(side, i)), rt, 'trunk');
    pose.arms.forEach(function (a) { put(a.shoulder, a.elbow, 0.052, 'arm'); put(a.elbow, a.hand, 0.046, 'arm'); });
    pose.legs.forEach(function (l) { put(l.hip, l.knee, 0.075, 'leg'); put(l.knee, l.ankle, 0.055, 'leg'); });
    (pose.props || []).forEach(function (w) {
      if (w.stow > 0.5) return; if (BLADES[w.kind]) put(w.body, w.muzzle, 0.012 + 0.025 * (w.meets || 0), 'sword');      // (put in the way of a blow it finds it, if it is only near enough)
      if (w.kind === 'shield') { var x = cross(w.dir, w.up); for (i = -2; i <= 2; i++) put(add(w.o, add(mul(w.dir, 0.05), mul(x, 0.083 * i))), add(w.o, add(mul(w.dir, 0.57), mul(x, 0.083 * i))), 0.045, 'shield'); }
    });
    return o;
  }
  /* A blow that is on its way, for whoever wants to meet it: where the blade will be as it lands (at), which way it goes there (dir), the way it points
     (blade), and in how many seconds (t). inp.parry takes it as it is. null: there is none, or it is over. */
  function coming(S) { var a = S.act; return a && a.name === 'swing' && a.due && !a.stop && a.due.t > 0 ? a.due : null; }
  // what he does to meet a blow: with the shield (a) or with the blade (b), how much of it is there, and where; jolt: what the blow does to them
  function wardNow() { return { a: sp(0), b: sp(0), at: null, free: { x: 1, v: 0 }, shield: null, sword: null, ja: [sp(0), sp(0), sp(0)], jb: [sp(0), sp(0), sp(0)] }; }
  // s of the way from one bearing (d, n: two directions at right angles) to another, the short way round
  function turnTo(d0, n0, d1, n1, s) {
    var r0 = cross(d0, n0), r1 = cross(d1, n1), c = clamp((dot(d0, d1) + dot(n0, n1) + dot(r0, r1) - 1) / 2, -1, 1), a = mul(add(add(cross(d0, d1), cross(n0, n1)), cross(r0, r1)), 0.5), l = len(a), an = s * Math.atan2(l, c);
    if (l < 1e-7) { if (c > 0) return [d1.slice(), n1.slice()]; a = add(d0, d1); l = len(a); if (l < 1e-3) { a = add(n0, n1); l = len(a); } if (l < 1e-3) { a = add(r0, r1); l = len(a) || 1; } } a = mul(a, 1 / l);
    function by(v) { var q = dot(a, v) * (1 - Math.cos(an)); return add(add(mul(v, Math.cos(an)), mul(cross(a, v), Math.sin(an))), mul(a, q)); } return [by(d0), by(n0)];
  }
  function thing(ch, kind) {
    var D = PROPS[kind], T = ch && ch.things && ch.things[kind], o, k; if (!T || !D) return D; if (T.full) return T.full;
    o = {}; for (k in D) o[k] = D[k]; for (k in T) if (T[k] != null) o[k] = T[k]; if (D.butt == null) { delete o.butt; delete o.near; } else if ((T.fore || T.grip) && T.near == null) o.near = Math.min(o.fore[0], Math.max(o.grip[0] + 0.18, o.fore[0] - 0.14)); o.was = D.mass + (D.feed || 0); T.full = o; return o;
  }
  function fullAmmo(kitName, ch) { return KITS[kitName].props.map(function (k) { return thing(ch, k).rounds; }); }
  function heldKit(S, ch) { return ch.mount.type === 'held' && S.kit ? KITS[S.kit] : null; }

  // A prop at a place: o is its rear end, th its angle in the body's forward-up plane, z how far to the side.
  function propAt(kind, o, th, z, yaw, fore, ch, roll) {      // yaw: turned about its rear end to the left; fore: where along it the other hand is; roll: turned about its own length, its top to the right
    var D = thing(ch, kind), d = [Math.cos(th), Math.sin(th), 0], n = [-Math.sin(th), Math.cos(th), 0];
    if (yaw) { var cy = Math.cos(yaw), sy = Math.sin(yaw); d = [d[0] * cy, d[1], -d[0] * sy]; n = [n[0] * cy, n[1], -n[0] * sy]; }
    if (roll) n = add(mul(n, Math.cos(roll)), mul(cross(d, n), Math.sin(roll)));
    function pt(a) { return [o[0] + d[0] * a[0] + n[0] * a[1], o[1] + d[1] * a[0] + n[1] * a[1], yaw || roll ? z + d[2] * a[0] + n[2] * a[1] : z]; }
    return { kind: kind, o: [o[0], o[1], z], muzzle: pt([D.len, 0]), body: pt([D.body, 0]), grip: pt(D.grip), gripLow: pt(D.gripLow), fore: D.fore ? pt(fore ? [fore, D.fore[1]] : D.fore) : null,
      magA: pt(D.magA), magB: pt(D.magB), dir: d, up: n, flash: 0, stow: 0, work: 0, load: 0 };
  }
  // the same from the way it points (d), its up (n) and where its grip is
  function propBy(kind, g, d, n, ch) {
    var D = thing(ch, kind), o = sub(g, add(mul(d, D.grip[0]), mul(n, D.grip[1]))); function pt(a) { return add(o, add(mul(d, a[0]), mul(n, a[1]))); }
    return { kind: kind, o: o, muzzle: pt([D.len, 0]), body: pt([D.body, 0]), grip: pt(D.grip), gripLow: pt(D.gripLow), fore: D.fore ? pt(D.fore) : null, magA: pt(D.magA), magB: pt(D.magB), dir: d, up: n, flash: 0, stow: 0, work: 0, load: 0 };
  }
  /* Where the shots come out: the ends of the barrels the last one went through, or of all of them. A gun has one at its end, unless its thing says
     where they are (bores: [along, up, right] each) and how many go off together (salvo); else they take turns. */
  function muzzles(ch, w, all) {
    var D = thing(ch, w.kind), L = D && D.bores, r, i, o = []; if (!L) return [w.muzzle.slice()]; r = cross(w.dir, w.up);
    for (i = 0; i < (all ? L.length : Math.min(D.salvo || 1, L.length)); i++) { var b = L[all ? i : ((w.bore || 0) + i) % L.length]; o.push(add(w.o, add(mul(w.dir, b[0]), add(mul(w.up, b[1]), mul(r, b[2] || 0))))); } return o;
  }
  // the blade at home in its scabbard: its rear end (o), the scabbard's mouth (m), which way it points (d) and its back (n). u, f, s: up, forward and right of the hips; wide: how far out the hip is
  function homeOf(BL, D, root, u, f, s, wide) {
    var Q = BL.sheath, ax = function (v) { return add(add(mul(f, v[0]), mul(u, v[1])), mul(s, v[2])); }, d = ax(Q.way), n = cross(ax(Q.over), d), m = add(root, ax([Q.at[0], Q.at[1], Q.at[2] + 0.17 - wide]));
    d = mul(d, 1 / len(d)); n = sub(n, mul(d, dot(n, d))); n = mul(n, 1 / len(n)); return { o: sub(m, mul(d, D.body)), m: m, d: d, n: n };
  }
  // a scabbard: its mouth (o), the way it goes (dir), the side its blade's back is on (up), its end, and what belongs in it
  function hipWide(ch) { return Math.max(0.17, ch.bulk ? ch.bulk.side - 0.09 : 0); }      // (what is widest there are the pockets)
  // where it hangs when nothing is done with it: on a ladder, in the water, on the way down. The blade is in it, or it was lost
  function worn(S, ch, p) {
    var u = p.hu || p.u, f = p.f, s, q, w = p.props[0]; if (w && BLADES[w.kind] && w.stow > 0.99) return sheathed(w.kind, ch, add(w.o, mul(w.dir, thing(ch, w.kind).body)), w.dir.slice(), w.up.slice());
    if (!u || !f) return null; s = cross(f, u); s = mul(s, 1 / (len(s) || 1)); f = cross(u, s); q = homeOf(bladeOf(S), thing(ch, KITS[S.kit].blade), p.root, u, f, s, hipWide(ch)); return sheathed(KITS[S.kit].blade, ch, q.m, q.d, q.n);
  }
  function sheathed(kind, ch, o, d, n) { var D = thing(ch, kind); return { kind: kind, held: 0, o: o, dir: d, up: n, end: add(o, mul(d, D.len - D.body + 0.03)) }; }
  function stowPlace(kind, k, root, u, f, zc) {
    var down = Math.atan2(-u[1], -u[0]);
    if (kind === 'rifle' || kind === 'shotgun' || kind === 'launcher' || kind === 'flamer') return { o: [root[0] + 0.65 * u[0] - 0.22 * f[0], root[1] + 0.65 * u[1] - 0.22 * f[1]], th: down, z: zc - 0.02 };       // muzzle down across the back
    if (kind === 'chaingun') return { o: [root[0] + 0.72 * u[0] - 0.25 * f[0], root[1] + 0.72 * u[1] - 0.25 * f[1]], th: down, z: zc - 0.02 };    // the same, and more of it
    if (kind === 'sidegun') return { o: [root[0] + 0.72 * u[0] - 0.25 * f[0], root[1] + 0.72 * u[1] - 0.25 * f[1]], th: down, z: zc + (k === 0 ? 0.11 : -0.11) };
    if (BLADES[kind]) {      // in a scabbard on the left hip, point down and back
      var Q = homeOf(BLADES[kind], thing(null, kind), root, u, f, [0, 0, 1], 0.17), h = Math.sqrt(Q.d[0] * Q.d[0] + Q.d[2] * Q.d[2]), th = Math.atan2(Q.d[1], -h), yw = Math.atan2(Q.d[2], -Q.d[0]), n0 = [-Math.sin(th) * Math.cos(yw), Math.cos(th), Math.sin(th) * Math.sin(yw)], r0 = cross(Q.d, n0);
      return { o: [Q.o[0], Q.o[1]], th: th, z: Q.o[2], yaw: yw, roll: Math.atan2(dot(Q.n, r0), dot(Q.n, n0)) };
    }
    if (kind === 'hammer') return { o: [root[0] - 0.20 * u[0] - 0.03 * f[0], root[1] - 0.20 * u[1] - 0.03 * f[1]], th: down + Math.PI, z: root[2] + 0.19 };      // in a loop at the right hip, its head up
    if (kind === 'axe' || kind === 'pickaxe' || kind === 'shovel') return { o: [root[0] - (kind === 'shovel' ? 0.42 : 0.18) * u[0] - 0.23 * f[0], root[1] - (kind === 'shovel' ? 0.42 : 0.18) * u[1] - 0.23 * f[1]], th: down + Math.PI, z: zc + 0.05, roll: kind === 'shovel' ? 0 : 0.5 * Math.PI };      // on the back, head up
    if (kind === 'shield') return { o: [root[0] + 0.10 * u[0] - 0.20 * f[0], root[1] + 0.10 * u[1] - 0.20 * f[1]], th: down + Math.PI, z: zc };             // slung on the back, face outwards
    if (kind === 'case') return { o: [root[0] - 0.12 * u[0] - 0.21 * f[0], root[1] - 0.12 * u[1] - 0.21 * f[1]], th: Math.atan2(f[1], f[0]), z: root[2] + 0.20 };    // let go of: against the right thigh
    if (kind === 'trolley') return { o: [root[0] - 0.80 * u[0] - 0.34 * f[0], root[1] - 0.80 * u[1] - 0.34 * f[1]], th: down + Math.PI, z: zc + 0.22 };            // let go of: standing behind
    return { o: [root[0] + 0.05 * u[0] + 0.03 * f[0], root[1] + 0.05 * u[1] + 0.03 * f[1]], th: down + 0.2, z: root[2] + (k === 0 ? 0.15 : -0.15) };  // hip holsters
  }
  /* A gun for the shoulder. The middle of its butt is in the hollow of the right shoulder, and it turns about that place. When it is aimed
     the eye is on its line of sight: the head goes forward and down to it (AIM.nod: how far the neck is bent, of a neck that is then a
     little shorter, AIM.neck) and tilts towards the stock (AIM.tilt), and the shoulder comes up, forward and in to meet the butt (AIM.up, on,
     inw). So the head says how high the gun is, and the left arm how far the gun points to the left of the chest: as little as lets the
     hand reach a good place on it. Whoever aims turns his trunk by as much to the right. When he does not aim the butt is a little lower.
     ch.nape { x, y, r }: where the neck begins, from the chest point, and how long it is to the base of the skull; ch.face [ahead, up,
     right]: where a line of sight passes a head, from there: before the right eye, or beside a helmet too wide for that.
     o { front, wide: the chest (m), room: what a forearm needs before it, pocket: how far in front the hollow of the shoulder is } */
  var AIM = { skull: 0.08, face: [0.085, 0.092, 0.032], tilt: 0.26, nod: 1.15, neck: 0.95, up: 0.065, on: 0.03, inw: 0.035, low: -0.055 };
  function napeOf(ch) { return ch.nape || { x: 0, y: 0, r: ch.torso.neck + 0.7 * ch.torso.headR - AIM.skull }; }
  function shoulderHold(ch, kind, o) {
    var D = thing(ch, kind), A = ch.arms, reach = 0.95 * (A.upper + A.lower), sw = ch.torso.shoulderW, F = o.front, w = o.wide, room = o.room, E = ch.face || AIM.face, N = napeOf(ch), R = AIM.neck * N.r;
    var c = Math.cos(AIM.tilt), s = Math.sin(AIM.tilt), eu = E[1] * c - E[2] * s, er = E[1] * s + E[2] * c, y = clamp(N.y + R * Math.cos(AIM.nod) + eu - D.eye + D.butt, -0.09, 0.07) - D.butt, x = o.pocket, least = Math.min(D.near, D.fore[0]), z1 = 0.76 * sw - AIM.inw, z0 = Math.min(0.10, z1), best = null, z, yaw, f, i;
    function face(q) { return Math.abs(q) >= w ? 0 : F * Math.sqrt(1 - q * q / (w * w)); }
    for (z = z1; z >= z0 - 1e-9; z -= 0.02) for (yaw = 0; yaw <= 1 + 1e-9; yaw += 0.03) for (f = D.fore[0]; f >= least - 1e-9; f -= 0.02) {
      var cy = Math.cos(yaw), sy = Math.sin(yaw), l = [x + f * cy, y + D.fore[1], z - f * sy], g = [x + D.grip[0] * cy, y + D.grip[1], z - D.grip[0] * sy];
      var dl = len([l[0] - AIM.on, l[1] + 0.04, l[2] + sw - 0.02]), dg = len([g[0] - AIM.on, g[1] + 0.04 - AIM.up, g[2] - sw + AIM.inw]);
      // how near the base of the skull comes to its place behind the sights
      var p = [x - er * sy - N.x, y + D.eye - eu - N.y, z - er * cy], b = p[0] * cy - p[2] * sy, far = Math.sqrt(Math.max(0, dot(p, p) - b * b));
      var cost = yaw + 1.6 * (D.fore[0] - f) + 1.5 * (z1 - z) + 12 * (Math.max(0, dl - reach) + Math.max(0, dg - reach) + Math.max(0, face(l[2]) + room - l[0]) + Math.max(0, face(g[2]) + room - g[0]) + Math.max(0, far - 0.98 * R));
      for (i = 1; i < 4; i++) cost += 4 * Math.max(0, face(lerp(-sw, l[2], 0.25 * i)) + 0.5 * room - 0.25 * i * l[0]);      // (and the arm has to come round the chest to it)
      if (!best || cost < best.cost) best = { cost: cost, z: z, yaw: yaw, fore: f };
    }
    return { x: x, y: y + D.butt, z: best.z, yaw: best.yaw, fore: best.fore, butt: D.butt, low: Math.min(y + D.butt, AIM.low) };
  }
  // how this body holds this thing, where that is worked out: for a measured body (bulk) once for all, for the others when they take it up
  function holdOf(S, ch, kind) {
    if (ch.bulk && ch.bulk[kind]) return ch.bulk[kind]; var D = thing(ch, kind); if (D.butt == null || !D.fore) return null;
    if (!S.hold || S.hold.D !== D) S.hold = { D: D, H: shoulderHold(ch, kind, { front: 0.148, wide: 0.17, room: 0.05, pocket: 0.09 }) };
    return S.hold.H;
  }
  /* How a body holds what it holds when its chest is thick: armour, or a broad build. o { front, wide: how far the chest reaches
     to the front and to the sides (m), hip: how far the hips do, arm: how thick a forearm is, top: how high the shoulders stand }.
     pocket: how far in front the hollow of the right shoulder is, where that was measured (else it is taken from the chest).
     A gun for two hands points as far to the left as it takes for the left hand to reach it, and when it is aimed the body turns by as
     much to the right, as a shooter does. What it gives goes into ch.bulk. */
  function bulk(ch, o) {
    var H = {}, A = ch.arms, reach = 0.94 * (A.upper + A.lower), sw = ch.torso.shoulderW, F = o.front, w = Math.max(o.wide, 0.12), room = 0.02 + (o.arm || 0.05);
    function face(z) { return Math.abs(z) >= w ? 0 : F * Math.sqrt(1 - z * z / (w * w)); }
    function two(kind, z, y, x, least, most) {
      var D = thing(ch, kind), best = null, yaw, s, i; for (yaw = 0; yaw <= most + 1e-9; yaw += 0.05) for (s = D.fore[0]; s >= least - 1e-9; s -= 0.02) {
        var c = Math.cos(yaw), n = Math.sin(yaw), l = [x + s * c, y + D.fore[1], z - s * n], g = [x + D.grip[0] * c, y + D.grip[1], z - D.grip[0] * n], dl = Math.sqrt(l[0] * l[0] + (l[1] + 0.04) * (l[1] + 0.04) + (l[2] + sw) * (l[2] + sw)), dg = Math.sqrt(g[0] * g[0] + (g[1] + 0.04) * (g[1] + 0.04) + (g[2] - sw) * (g[2] - sw)), cost = yaw + 1.6 * (D.fore[0] - s) + 12 * Math.max(0, dl - reach) + 12 * Math.max(0, dg - reach) + 12 * Math.max(0, face(l[2]) + room - l[0]) + 12 * Math.max(0, face(g[2]) + room - g[0]);
        for (i = 1; i < 4; i++) cost += 4 * Math.max(0, face(lerp(-sw, l[2], 0.25 * i)) + 0.5 * room - 0.25 * i * l[0]);      // (and the arm has to come round the chest to it)
        if (!best || cost < best.cost) best = { cost: cost, x: x, y: y, z: z, yaw: yaw, fore: s };
      }
      H[kind] = { x: best.x, y: best.y, z: best.z, yaw: best.yaw, fore: best.fore };
    }
    var P = { front: F, wide: w, room: room, pocket: 0.02 + (o.pocket != null ? o.pocket : 0.75 * face(0.7 * sw)) }; H.rifle = shoulderHold(ch, 'rifle', P); H.shotgun = shoulderHold(ch, 'shotgun', P);
    // fired from the hip: beside the body, clear of the ribs, where it is not too broad for the left hand to come round
    var bz = Math.max(w, o.hip || 0) + (o.arm || 0.05) + 0.008; bz = bz < 1.35 * sw ? Math.max(sw, bz) : 0.6 * sw; two('chaingun', bz, -0.30, bz > w ? -0.04 : face(bz) + 0.03, 0.30, 1.1); two('flamer', 0.6 * sw, -0.30, face(0.6 * sw) + 0.03, 0.30, 1.1); two('launcher', 0.85 * sw, Math.max(0.06, (o.top || 0) + 0.03), F + 0.04 - 0.50, 0.55, 0.9);
    H.sidegun = { x: 0.06, y: -0.34, z: Math.max(0.25, (o.hip || w) + 0.08), yaw: 0, fore: 0 }; H.sword = { x: Math.max(0.20, F + 0.05), y: -0.24, z: Math.max(0.21, 0.8 * sw), yaw: 0, fore: 0 }; H.shield = { x: Math.max(0.30, F + 2 * (o.arm || 0.05) + 0.03), y: -0.36, z: -0.20, yaw: 0, fore: 0 };
    H.front = F; H.side = (o.hip || w) + (o.arm || 0.05) + 0.02; return ch.bulk = H;
  }
  function readyPlace(kind, k, chest, u, f, W, kick, ch, both, Hb, up, roll) {            // kick: how far recoil has driven the prop back (negative); up: how far it is raised to the eye
    if (Hb && Hb.butt != null) {
      var y = lerp(Hb.low, Hb.y, up), c = Math.cos(W), s = Math.sin(W), cy = Math.cos(Hb.yaw), sy = Math.sin(Hb.yaw), n = [-s * cy, c, s * sy]; if (roll) n = add(mul(n, Math.cos(roll)), mul(cross([c * cy, s, -c * sy], n), Math.sin(roll)));
      return { o: [chest[0] + y * u[0] + Hb.x * f[0] + c * kick - n[0] * Hb.butt, chest[1] + y * u[1] + Hb.x * f[1] + s * kick - n[1] * Hb.butt], th: W, z: chest[2] + Hb.z - n[2] * Hb.butt, yaw: Hb.yaw, roll: roll };
    }
    if (Hb) return { o: [chest[0] + Hb.y * u[0] + Hb.x * f[0] + Math.cos(W) * kick, chest[1] + Hb.y * u[1] + Hb.x * f[1] + Math.sin(W) * kick], th: kind === 'sword' ? 0.95 + 0.3 * W : kind === 'shield' ? Math.atan2(u[1], u[0]) - 0.12 : W, z: chest[2] + (k ? -Hb.z : Hb.z) * (kind === 'shield' ? -1 : 1), yaw: Hb.yaw };
    // a chaingun is fired from the hip: it turns about a point in front of the right hip, and recoil drives it straight back.
    // One of a pair is out at its own side
    if (kind === 'chaingun' || kind === 'flamer') return { o: [chest[0] - 0.36 * u[0] + 0.10 * f[0] + Math.cos(W) * (kick - 0.30), chest[1] - 0.36 * u[1] + 0.10 * f[1] + Math.sin(W) * (kick - 0.30)], th: W, z: chest[2] + (kind === 'flamer' ? 0.13 : 0.20) };
    // a launcher lies on the right shoulder, two fifths of it behind
    if (kind === 'launcher') return { o: [chest[0] + 0.06 * u[0] + Math.cos(W) * (kick - 0.42), chest[1] + 0.06 * u[1] + Math.sin(W) * (kick - 0.42)], th: W, z: chest[2] + 0.16 };
    if (kind === 'sidegun') return { o: [chest[0] - 0.34 * u[0] + 0.06 * f[0] + Math.cos(W) * (kick - 0.26), chest[1] - 0.34 * u[1] + 0.06 * f[1] + Math.sin(W) * (kick - 0.26)], th: W, z: chest[2] + (k === 0 ? 0.25 : -0.25) };
    // sword: held low at the right side, point up and forward. shield: upright on the left forearm, in front of the body
    if (kind === 'sword') return { o: [chest[0] - 0.24 * u[0] + 0.20 * f[0], chest[1] - 0.24 * u[1] + 0.20 * f[1]], th: 0.95 + 0.3 * W, z: chest[2] + 0.21 };
    if (kind === 'shield') return { o: [chest[0] - 0.36 * u[0] + 0.30 * f[0], chest[1] - 0.36 * u[1] + 0.30 * f[1]], th: Math.atan2(u[1], u[0]) - 0.12, z: chest[2] - 0.20 };
    // a case hangs level from the right hand at the end of a straight arm; a case on wheels leans from its axle up to the hand held low behind
    if (kind === 'case') return { o: [chest[0] - 0.04 * u[0] - 0.19, chest[1] - 0.04 * u[1] - 0.565 - (ch.arms.upper + ch.arms.lower - 0.56)], th: 0, z: chest[2] + 0.25 };
    if (kind === 'trolley') return { o: [chest[0] - 0.04 * u[0] - 0.20 - 0.98 * Math.cos(0.85), chest[1] - 0.04 * u[1] - 0.50 - (ch.arms.upper + ch.arms.lower - 0.56) - 0.98 * Math.sin(0.85)], th: 0.85, z: chest[2] + 0.22 };
    // one pistol in both hands: in front of the middle of him, nearer when the muzzle is down; aimed, it is at arm's length before the right eye
    if (both) {
      var lv = smooth(-0.45, -0.05, W), al = (ch.arms.upper + ch.arms.lower) / 0.56, rb = lerp(0.37, 0.44, lv) * al + kick, wh = 0.97 * (ch.arms.upper + ch.arms.lower), sw = ch.torso.shoulderW, hb = lerp(-0.02, 0.12, lv), E = ch.face || AIM.face, N = napeOf(ch), D = thing(ch, kind), a = [chest[0] + hb * u[0] + Math.cos(W) * rb, chest[1] + hb * u[1] + Math.sin(W) * rb], ey = N.y + 0.98 * N.r + E[1] - 0.012, re = 0.42 * al;
      // (the line from the eye to the sights; the gun hangs under it, as far out as the arms reach)
      var b = [chest[0] + ey * u[0] + (N.x + 0.2 * N.r) * f[0] + Math.sin(W) * D.eye, chest[1] + ey * u[1] + (N.x + 0.2 * N.r) * f[1] - Math.cos(W) * D.eye], h = [b[0] - chest[0] + 0.04 * u[0] - Math.sin(W) * D.gripLow[1], b[1] - chest[1] + 0.04 * u[1] + Math.cos(W) * D.gripLow[1]], hd = h[0] * Math.cos(W) + h[1] * Math.sin(W);
      re = Math.min(re, Math.sqrt(Math.max(0.01, hd * hd - h[0] * h[0] - h[1] * h[1] - (sw + 0.03) * (sw + 0.03) + wh * wh)) - hd - D.grip[0]) + kick; b = [b[0] + Math.cos(W) * re, b[1] + Math.sin(W) * re];
      return { o: [lerp(a[0], b[0], up), lerp(a[1], b[1], up)], th: W - 6 * kick, z: chest[2] + Math.min(E[2], 0.032) * up };
    }
    var r = 0.50 + kick;                                           // arm's length; recoil also flips the muzzle up
    return { o: [chest[0] + 0.03 * u[0] + Math.cos(W) * r, chest[1] + 0.03 * u[1] + Math.sin(W) * r], th: W - 8 * kick, z: chest[2] + (k === 0 ? 0.08 : -0.08) };
  }
  // an empty launcher has no rocket in its mouth: the one it is drawn with is drawn back inside the tube, out of sight
  function unload(w, ch) {
    var bk = thing(ch, w.kind).back, k;
    if (!bk) return;
    for (k = 0; k < 3; k++) { w.magA[k] -= w.dir[k] * bk; w.magB[k] -= w.dir[k] * bk; }
  }
  function beltPlace(k, root, u, f) {                               // a pistol brought down to the magazine holder on the belt
    return { o: [root[0] + 0.20 * u[0] + 0.16 * f[0], root[1] + 0.20 * u[1] + 0.16 * f[1]], th: 0.1, z: root[2] + (k === 0 ? 0.12 : -0.12) };
  }
  function mixPlace(a, b, t) { return { o: [lerp(a.o[0], b.o[0], t), lerp(a.o[1], b.o[1], t)], th: a.th + wrapPi(b.th - a.th) * t, z: lerp(a.z, b.z, t), yaw: a.yaw || b.yaw ? lerp(a.yaw || 0, b.yaw || 0, t) : 0, roll: a.roll || b.roll ? lerp(a.roll || 0, b.roll || 0, t) : 0 }; }

  // Actions are timed sequences that take over part of the upper body while the legs carry on. Reload is the first.
  // asked: the player asked for it, so full weapons are reloaded too; otherwise only those that are short
  function startReload(S, ch, asked) {
    var kit = heldKit(S, ch), q = [], i;
    if (!kit || kit.melee || S.act || S.armed.x < 0.8 || (S.mode !== 'ground' && S.mode !== 'ride')) return false;
    var D = thing(ch, kit.props[0]), k = Math.sqrt(ch.L / 0.92);
    for (i = 0; i < kit.props.length; i++) if (S.ammo[i] < thing(ch, kit.props[i]).rounds) q.push(i);
    if (!q.length && asked && !D.each) for (i = 0; i < kit.props.length; i++) q.push(i);
    if (!q.length) return false;
    S.act = { name: 'reload', queue: q, gun: q[0], t: 0, done: false, dur: thing(ch, kit.props[q[0]]).reload * k };
    if (D.each && kit.props.length === 1) {      // round by round: n of them, k already in; end: when the hand goes back to the fore-end; worked: the first one has to be brought up by hand
      S.act.n = D.rounds - S.ammo[0]; S.act.k = 0; S.act.empty = !(S.ammo[0] > 0); S.act.end = (LOAD.go + (S.act.n - 1 + LOAD.in) * D.each) * k; S.act.dur = S.act.end + LOAD.back * k;
    }
    S.events.push({ type: 'reload', gun: q[0] });
    return true;
  }
  /* Loading a gun round by round. The other hand goes to the pouch (go: seconds), and then for each: it takes one (till take, a share of the
     time for one), brings it under the port (till at) and pushes it in (till in); and then for the next. After the last, or as soon as
     whoever holds it wants to fire, it goes back to the fore-end (back: seconds). */
  var LOAD = { go: 0.40, take: 0.12, at: 0.60, in: 0.78, back: 0.32, tilt: 0.70 };
  /* A pump: how far back the fore-end is, t seconds after the shot, for a gun that can fire again after T. The hand begins as the gun
     comes back at him, throws the fore-end to the rear against its stop, and without a pause to the front again. */
  var PUMP = { from: 0.05, back: 0.23, home: 0.42 };
  function pumped(t, T) { var k = Math.min(1, T / 0.50), a = PUMP.from * k, b = PUMP.back * k, c = PUMP.home * k; return t <= a || t >= c ? 0 : t < b ? stroke((t - a) / (b - a)) : 1 - stroke((t - b) / (c - b)); }
  function stroke(x) { return 0.5 * (x * x * (3 - 2 * x) + 1 - Math.cos(0.5 * Math.PI * x)); }      // it does not slow down before its stop

  function fireControl(S, ch, inp, dt, st) {
    var m = ch.mount, kit = heldKit(S, ch), n = kit ? kit.props.length : (m.n || 1), i, g = -1;
    if (kit && kit.melee) { for (i = 0; i < 2; i++) S.flash[i] = 0; return; }      // blades are swung, not fired: see inp.swing
    S.cool -= dt;
    if (kit && kit.spin && !inp.fire) S.cool = kit.spin;      // a chaingun's barrels come up to speed before the first round
    for (i = 0; i < 2; i++) { S.flash[i] = Math.max(0, S.flash[i] - dt / 0.06); spring(S.kick[i], 0, S.recoil ? 0.55 * m.omega : m.omega, S.recoil ? 0.7 : 0.6, dt); }
    spring(S.rise, 0, m.omega * 0.7, 0.7, dt);
    if (!inp.fire || S.cool > 0 || (S.mode !== 'ground' && S.mode !== 'ride') || (S.act && S.act.name !== 'reload') || m.type === 'jaw') return;
    if (kit) {
      if (S.armed.x < 0.8) return;
      // the next gun in turn that has rounds and is not being reloaded; with none left, fire starts a reload
      for (i = 1; i <= n && g < 0; i++) { var c = (S.gun + i) % n; if (S.ammo[c] > 0 && !(S.act && S.act.gun === c)) g = c; }
      if (g < 0 && S.act && S.act.n && S.ammo[S.act.gun] > 0) { if (S.act.end > S.act.t) { S.act.cut = true; S.act.end = S.act.t; S.act.dur = S.act.t + LOAD.back * Math.sqrt(ch.L / 0.92); } return; }      // enough of loading: he wants to fire
      if (g < 0) { startReload(S, ch); return; }
      S.ammo[g]--;
    } else g = n === 2 ? 1 - S.gun : 0;
    S.gun = g;
    var D = kit ? thing(ch, kit.props[g]) : m;
    S.cool = 1 / (kit ? D.rate || kit.rate : m.rate); S.flash[g] = 1; S.kick[g].v -= D.kick * lighter(D, st); S.rise.v += D.rise * lighter(D, st);
    if (S.recoil && kit) shoved(S, ch, st, g, D);
    S.lean.v -= ((kit && kit.bodyKick) || m.bodyKick || 0.5) * (S.recoil && kit ? 1 - st.weight : st && st.weight > 0 ? lerp(1, 75 / (ch.mass || 75), st.weight) : 1);
    var ev0 = { type: 'fire', gun: g }; if (D.bores) { ev0.bore = S.shot[g] = S.bore[g] % D.bores.length; S.bore[g] = (ev0.bore + (D.salvo || 1)) % D.bores.length; }
    S.spent = true; S.events.push(ev0);
    if (kit && kit.auto && S.ammo[g] === 0) startReload(S, ch);      // a launcher is loaded again as soon as it has fired
  }

  // ------------------------------------------------------------------------- weight
  /* What is carried has weight (st.weight, 0..1: how much of that is minded; 0 is a body that does not feel it).
     Standing: the body leans the other way, so that it and its load together are over its feet. A gun held in front leans
     him back, a pack or a rifle on the back forward, a case in one hand to the other side.
     Going: shorter steps with both feet down for longer, hips that turn less, slower to start, to stop and to turn.
     And what is in the hands is held as if by springs, softer for its weight: it stays behind when the body sets off and goes
     on when it stops, it dips with every step, comes round after him in a turn and swings past what he aims at.
     Loads: S.had.props and S.carry, by where they are; ch.burden { back, body } in kg for a pack and for armour. ch.mass
     is the body itself (75). Sources: notes/life-and-models.md. */
  function lighter(D, st) { return st && st.weight > 0 && D.was ? lerp(1, clamp(D.was / (D.mass + (D.feed || 0)), 0.2, 4), st.weight) : 1; }      // a lighter gun of the same power kicks harder
  /* A shot pushes whoever fires it. How hard (N s) is the gun's mass times the speed it would fly back at if nobody held it, its kick:
     some 6 for a rifle, 12 for a shotgun. The push goes along the barrel and into the body where the gun is held, so the trunk is
     tipped back and turned towards that shoulder, the hips go with it and the head stays behind. Whoever knows his gun stands to it
     (R.q): one foot ahead, knees bent, leaning into it; and in a burst he leans further, until the pushes are met (R.c). More than a
     stance can hold sends him back a step. R: b, s the hips forward and to the right (m); l, t the trunk forward and to the right,
     n the head (radians); q how much he stands to it; w his feet for it; f, c the mean push (N) and how much of it he has met.
     How far things go is fitted to what was measured on people: notes/life-and-models.md. Only for bodies that mind weight. */
  function pushOf(D) { return D.kick * Math.max(D.was || D.mass + (D.feed || 0), 2.5); }
  function standTo(S, ch, inp, st, dt, standing) {
    var R = S.recoil || (S.recoil = { b: sp(0), s: sp(0), l: sp(0), t: sp(0), n: sp(0), q: sp(0), w: sp(0), f: 0, c: 0, age: 0, last: 9, hard: 0, hip: 0, late: 9, ly: 0, lz: 0 }), kit = heldKit(S, ch), k = Math.sqrt(ch.L / 0.92), q = 0, wide = 0, M = (ch.mass || 75) + (S.load ? S.load.m.x : 0);
    if (kit && !kit.melee) {
      var D = thing(ch, kit.props[0]), J = pushOf(D), m = heft(ch, S, 0, kit.props[0]), up = clamp(S.armed.x, 0, 1); R.hard = clamp(0.10 + J * (D.rate || kit.rate) / 250 + J / 30 + Math.max(m - 3, 0) / 30 + (kit.both ? 0.20 : 0), 0, 1);
      R.hip = kit.props[0] === 'chaingun' || kit.props[0] === 'sidegun' || kit.props[0] === 'flamer' ? 1 : 0; R.late = inp.aim || inp.fire ? 0 : R.late + dt;
      q = R.hard * up * (inp.fire ? 1 : R.late < 1.2 * k ? 0.8 : 0.35 * clamp((m - 5) / 10, 0, 1)); wide = standing ? R.hard * up * (R.late < 1.2 * k ? 1 : clamp((m - 5) / 10, 0, 1) * 0.6) : 0;
    } else R.late = 9;
    spring(R.q, st.weight * q, 8 / k, 1, dt); spring(R.w, st.weight * wide, 10 / k, 1, dt);
    // a single shot is taken as it comes; what goes on for longer is leant against
    R.last += dt; R.age = R.last < 0.4 * k ? R.age + dt : Math.max(0, R.age - 3 * dt); R.f *= Math.exp(-dt / (0.30 * k)); var met = R.last < 0.16 * k ? R.f * smooth(0.10 * k, 0.6 * k, R.age) : 0; R.c += (met - R.c) * decay((met < R.c ? 11 : 5) / k, dt);
    var om = 1.7 / k * (1 + 0.4 * R.q.x), I = 4.2 * k * k * k * k * M / 90, ol = 4.6 / k * (1 + 0.6 * R.q.x), ot = 9 / k * (1 + 0.5 * R.q.x);
    // (what he leans in by is what the mean push would move him by, and in front of that as far as it takes to be in balance under it)
    spring(R.b, R.c / (M * om * om) + 0.35 * R.c * 1.2 * k * k / (M * G), om, 0.6, dt); spring(R.s, 0, om, 0.7, dt);
    spring(R.l, R.c * R.ly / (I * ol * ol) + 0.30 * R.c / (M * G), ol, 0.6, dt); spring(R.t, 0.7 * R.c * R.lz / (0.17 * I * ot * ot), ot, 0.55, dt); spring(R.n, 0, 13 / k, 0.5, dt); return R;
  }
  function shoved(S, ch, st, g, D) {
    var R = S.recoil, P = S.had, w = P && P.props && P.props[g], k = Math.sqrt(ch.L / 0.92), M = (ch.mass || 75) + (S.load ? S.load.m.x : 0), J = pushOf(D) * st.weight, I = 4.2 * k * k * k * k * M / 90; if (!w) return;
    // where along its line it takes hold of him: how far above the hips, how far to the right of the spine
    var ly = clamp(w.o[1] - P.root[1], 0.05 * k * k, 0.6 * k * k), lz = clamp((w.o[2] - P.root[2]) * w.dir[0] - (w.o[0] - P.root[0]) * w.dir[2], -0.3 * k * k, 0.3 * k * k), v = J / M, away = 1.4 * v * smooth(0.22, 0.55, v), c = Math.cos(S.h), s = Math.sin(S.h);
    if (w.kind === 'rifle' || w.kind === 'shotgun' || w.kind === 'launcher') lz = Math.max(lz, 0.6 * ch.torso.shoulderW);      // (the butt is at the shoulder, however near to the middle the barrel is)
    R.ly = ly; R.lz = lz; R.last = 0; R.f += J / (0.30 * k); R.b.v -= v * w.dir[0]; R.s.v -= v * w.dir[2]; R.l.v -= J * ly / I * w.dir[0]; R.t.v += J * lz / (0.17 * I); R.n.v += 0.9 * J * ly / I * w.dir[0];
    if (away > 0) { S.kv[0] -= away * (w.dir[0] * c - w.dir[2] * s) * 1.6; S.kv[1] -= away * (w.dir[0] * s + w.dir[2] * c) * 1.6; }
  }
  function heft(ch, S, i, kind) { var D = thing(ch, kind); return (D.mass || 0) + (D.feed || 0) * (D.rounds && S.ammo ? clamp((S.ammo[i] || 0) / D.rounds, 0, 1) : D.feed ? 1 : 0); }
  // how hard it is to swing round, held at its grip (kg m2)
  function swinging(ch, S, i, kind) { var D = thing(ch, kind), m = heft(ch, S, i, kind), a = (D.com ? D.com[0] : 0.45 * D.len) - D.grip[0]; return m * (a * a + D.len * D.len / 12); }
  function feelLoad(S, ch, st, dt) {
    var F = S.load || (S.load = { m: sp(0), x: sp(0), z: sp(0), hands: 0, q: 0, lean: 0, side: 0, hold: null }), w = st.weight, P = S.had, m = 0, x = 0, z = 0, h = 0, i, mb = ch.mass || 75, k = ch.L / 0.92, B = ch.burden;
    if (P && P.root) {
      (P.props || []).forEach(function (p, e) {
        var D = thing(ch, p.kind), g = heft(ch, S, e, p.kind) * (p.kind === 'trolley' ? 0.12 : 1), c = D.com || [0.45 * D.len, 0]; m += g; if (p.stow < 0.5) h = Math.max(h, g);
        x += g * (p.o[0] + p.dir[0] * c[0] + p.up[0] * c[1] - P.root[0]); z += g * (p.o[2] + p.dir[2] * c[0] + p.up[2] * c[1] - P.root[2]);
      });
      if (P.carry && S.carry && S.carry.held) { var cm = S.carry.mass || 0; m += cm; h = Math.max(h, cm); x += cm * (P.carry.c[0] - P.root[0]); z += cm * (P.carry.c[2] - P.root[2]); }
    }
    if (B) { m += (B.back || 0) + (B.body || 0); x -= 0.20 * k * (B.back || 0); }
    var om = 7 / Math.sqrt(k); spring(F.m, m, om, 1, dt); spring(F.x, x, om, 1, dt); spring(F.z, z, om, 1, dt); F.hands += (h - F.hands) * decay(8, dt);
    // the trunk, head and arms are some 55 % of the body, their middle a third of a metre above the hips: that is what there is to balance with. The hips and ankles do a part of it
    var arm = 0.55 * mb * 0.36 * k; F.q = w * clamp(F.m.x / mb, 0, 1.5); F.lean = -0.24 * Math.tanh(0.60 * w * F.x.x / arm / 0.24); F.side = -0.17 * Math.tanh(0.60 * w * F.z.x / arm / 0.17); return F;
  }
  /* What is in the hands against the body that holds it: o, how far it is from its place (forward, up, right), and the same for the way
     it points (up, right). at: where the shoulders are in the world; hd: which way they face. */
  function holdOn(S, ch, st, dt, at, hd, m, firm) {
    var F = S.load, H = F.hold, w = st.weight, k = ch.L / 0.92, i, n, a, c, s, fr; if (!H) { F.hold = { at: at, hd: hd, v: null, yv: 0, a: [0, 0, 0], ya: 0, o: [0, 0, 0], d: [0, 0, 0], r: [0, 0], e: [0, 0] }; return F.hold; }
    var v = [(at[0] - H.at[0]) / dt, (at[1] - H.at[1]) / dt, (at[2] - H.at[2]) / dt], yv = wrapPi(hd - H.hd) / dt; H.at = at; H.hd = hd; if (!H.v || len(sub(v, H.v)) > 6) { H.v = v; H.yv = yv; return H; }
    var kd = decay(45, dt); for (i = 0; i < 3; i++) H.a[i] += (clamp((v[i] - H.v[i]) / dt, -40, 40) - H.a[i]) * kd; H.ya += (clamp((yv - H.yv) / dt, -60, 60) - H.ya) * kd; H.v = v; H.yv = yv;
    // two arms and a shoulder hold a rifle to some 2.5 swings a second, a chaingun to one and a bit
    var om = 26 / Math.sqrt(1 + m / 2.5) / Math.sqrt(k) * (1 + 0.5 * firm), ze = 0.45 + 0.15 * firm; c = Math.cos(hd); s = Math.sin(hd); fr = [H.a[0] * c + H.a[2] * s, H.a[1], -H.a[0] * s + H.a[2] * c];
    n = Math.max(1, Math.ceil(dt * 90)); a = dt / n; while (n-- > 0) {
      for (i = 0; i < 3; i++) { H.d[i] += (-om * om * H.o[i] - 2 * ze * om * H.d[i] - 0.55 * w * fr[i]) * a; H.o[i] += H.d[i] * a; }
      for (i = 0; i < 2; i++) { H.e[i] += (-om * om * H.r[i] - 2 * ze * om * H.e[i] - w * (i ? 0.5 * H.ya : 0.3 * fr[1] / k)) * a; H.r[i] += H.e[i] * a; }
    }
    return H;
  }
  function noBlow() { return { q: sp(0), hy: 0, v: 0, f: [[0, 0], [0, 0]], heel: [0, 0], out: [sp(0), sp(0)], side: 0, one: 0, fast: 1, hip: sp(0), turn: sp(0), hold: null }; }
  function calm(S) { S.bl = noBlow(); S.blHy = S.blX = S.blV = S.blL = S.blF = S.blK = S.blU = S.fought = 0; S.blR = [0, 0, 0]; S.blP = [0, 0, 0]; S.blC = [0, 0, 0]; S.blAt = [0, 0, 0, 0]; S.blade = null; S.ward = wardNow(); }      // no blow in him any more
  function within(x, most) { return most * Math.tanh(x / most); }

  // ------------------------------------------- manners
  /* How somebody goes about walking: a man, a woman, and the same trained - a soldier, somebody who lifts and carries. All numbers
     say how that differs from the average person: stride, hips (how far they tip), turn (how far they turn), sway (go from side to
     side), chest (how much of that sway the chest leaves out: 0.5; less than nothing, and the shoulders roll), twist (of the shoulders
     against the hips), arm (their swing), width (between the feet), toes (turned out), bounce, own (how much one step differs from the next)
     are times that; out (elbows away from the body), elbow (bent), lean, chin (radians) and fist (0..1) are added.
     M.manner(S, 'trained man'), M.manner(S, 'woman', 0.5), M.manner(S, { arm: 1.3 }) or M.manner(S, null).
     Where these come from is in notes/life-and-models.md; how much, by eye. */
  var PLAIN = { stride: 1, hips: 1, turn: 1, sway: 1, chest: 0.5, twist: 1, arm: 1, width: 1, toes: 1, bounce: 1, own: 1, out: 0, elbow: 0, lean: 0, chin: 0, fist: 0 };
  var MANNERS = {
    man: { stride: 1.03, hips: 0.88, turn: 0.88, sway: 1.1, chest: -0.30, twist: 1.0, arm: 0.95, width: 1.30, toes: 1.6, bounce: 1.0, own: 1.0, out: 0.10, elbow: 0.05, lean: 0, chin: 0, fist: 0.2 },
    woman: { stride: 0.97, hips: 1.65, turn: 1.35, sway: 1.5, chest: 0.85, twist: 1.2, arm: 1.12, width: 0.80, toes: 0.7, bounce: 0.95, own: 1.0, out: -0.03, elbow: 0.02, lean: -0.01, chin: 0, fist: 0 },
    'trained man': { stride: 1.06, hips: 0.72, turn: 0.88, sway: 1.35, chest: -0.75, twist: 1.35, arm: 0.95, width: 1.60, toes: 2.2, bounce: 0.95, own: 0.5, out: 0.24, elbow: 0.16, lean: -0.04, chin: 0.03, fist: 0.55 },
    'trained woman': { stride: 1.03, hips: 1.35, turn: 1.20, sway: 1.2, chest: 0.40, twist: 1.25, arm: 1.05, width: 0.95, toes: 0.9, bounce: 0.95, own: 0.5, out: 0.06, elbow: 0.10, lean: -0.04, chin: 0.03, fist: 0.3 }
  };
  function manner(S, who, much) {
    var W = typeof who === 'string' ? MANNERS[who] : who, o = null, k; if (W) { much = much == null ? 1 : much; o = {}; for (k in PLAIN) o[k] = lerp(PLAIN[k], W[k] == null ? PLAIN[k] : W[k], much); }
    S.manner = o; return S;
  }

  // ------------------------------------------- actions with the hands and body
  /* Timed actions for upright characters. Each one takes over the hands and adds to the lean, the turn of the
     torso and the crouch, while the legs carry on underneath.
       inp.throw   = { target: [x, y, z] }            overarm throw; the 'throw' event gives the release point and velocity
       inp.pickup  = { at: [x, y, z], heading, size } squat, take a crate by its handles, stand up with it ('grab' event)
       inp.putdown = true                             set it down in front ('putdown' event)
       inp.guard, inp.block                           fists up in a fighting stance; cover up
       inp.punch   = { kind: 'jab' | 'cross' | 'hook', target: [x, y, z] }   the 'punch' event tells where the fist is at full reach */
  var CRATE = { d: 0.44, h: 0.36, w: 0.50 };
  var PUNCH = { jab: { hand: 1, dur: 0.34, hit: 0.36 }, cross: { hand: 0, dur: 0.50, hit: 0.42 }, hook: { hand: 1, dur: 0.56, hit: 0.46 } };
  function foldHalf(a) { a = wrapPi(a); return a > Math.PI / 2 ? a - Math.PI : a < -Math.PI / 2 ? a + Math.PI : a; }
  // launch velocity that lobs something from p to t (world), no faster than vmax
  function lob(p, t, vmax) {
    var dx = t[0] - p[0], dz = (t[2] || 0) - (p[2] || 0), dy = t[1] - p[1], d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.3) { dx = dx / (d || 1) * 0.3 || 0.3; dz = dz / (d || 1) * 0.3; d = 0.3; }
    var th = d < 3 ? 0.95 : 0.72, den = d * Math.tan(th) - dy;
    if (den < 0.15 * d) { th = Math.min(Math.atan2(dy, d) + 0.5, 1.35); den = Math.max(d * Math.tan(th) - dy, 0.05 * d); }
    var c = Math.cos(th), v = Math.min(Math.sqrt(G * d * d / (2 * c * c * den)), vmax || 15);
    return [v * c * dx / d, v * Math.sin(th), v * c * dz / d];
  }
  /* Something small, taken with one hand from wherever it is: the floor (a squat), a table (a lean), a shelf (a
     stretch, up on the toes), a branch out of reach (a hop). What the body does follows from where the thing is
     and how far the arm goes: nothing is chosen by name. */
  var FALL = 0.5, CLEAR = 0.15;                                 // a drop deeper than this part of a leg is fallen down, not stepped; a face higher than this is not cleared
  var ITEMS = { mushroom: 1, teacup: 2, book: 3, apple: 4 }, TIPTOE = 0.6, TOUCH = 0.10, KNEE_COST = 1.0, BACK_COST = 0.6, HIPS_BACK = 0.30;
  function reachFor(S, ch, B, name, o, k) {
    var at = [o.at[0], o.at[1], o.at[2] || 0], tl = B.toL(at), T = ch.torso, A = ch.arms, ft = ch.legs[0].foot;
    var dx = tl[0] - S.x, dz = Math.max(Math.abs(tl[2]) - T.shoulderW, 0), d = Math.sqrt(dx * dx + dz * dz);
    var Ra = 0.94 * (A.upper + A.lower), Ts = T.len - 0.04, g = S.gRef.x, H = ch.rootHeight, shy = g + H + Ts;
    // how much higher it is than the hand goes from where the shoulder is, standing
    var need = at[1] - (shy + Math.sqrt(Math.max(Ra * Ra - d * d, 0))), tip = ft ? ft.fb * Math.sin(TIPTOE) : 0;
    var hop = name === 'take' && need > tip && !!ch.jumpH, c = 0, th = 0, i, j;
    if (at[1] < shy && dx > -0.12 * ch.L) {                      // (what is behind is not bent down to: the arm goes back as far as it goes)
      /* Lower than the shoulder: bend the back, bend the knees, or both. Of all the ways that bring the shoulder
         within an arm's length, the one that costs least is taken - a bent back is cheaper than bent knees, so a
         cup on a table is a lean and only the floor is a squat. Out of reach altogether: as near as it gets. */
      var best = 1e9, ci, tj, sx, sy, ex, ey, miss, cost;
      for (i = 0; i <= 12; i++) for (j = 0; j <= 26; j++) {
        ci = 0.125 * i; tj = 0.05 * j;
        if (tj < 0.2 * ci) continue;                              // nobody squats bolt upright
        sx = Ts * Math.sin(tj) * (1 - HIPS_BACK); sy = g + H * (1 - ch.crouchDrop * ci) + Ts * Math.cos(tj);
        ex = dx - sx; ey = at[1] - sy; miss = Math.max(Math.sqrt(ex * ex + ey * ey + dz * dz) - Ra, 0);
        cost = 40 * miss + KNEE_COST * ci * (1 + 0.3 * ci) + BACK_COST * tj * (1 + 0.8 * tj);      // either costs more the further it goes
        if (cost < best) { best = cost; c = ci; th = tj; }
      }
    }
    return { name: name, t: 0, dur: 1e9, done: false, at: at, hand: name === 'place' ? S.item.hand : o.hand === 0 || o.hand === 1 ? o.hand : -1, kind: ITEMS[o.item] || 0,
      c: c, th: th, rise: hop ? 0 : clamp(need / (tip || 1), 0, 1), hop: hop ? Math.min(need + 0.05, ch.jumpH * ch.L) : 0,
      turn: clamp(Math.atan2(tl[2], Math.max(dx, 0.05)), -0.6, 0.6), tc: (0.50 + 0.30 * c + 0.25 * th) * k, back: (0.42 + 0.28 * c + 0.20 * th) * k, got: null, r: 0, aired: false, dmin: 1e9 };
  }
  // a blow (inp.hit) taken on: 'shield' or 'sword': that is knocked aside, and the body gets a part of it
  function jolted(S, hit) {
    var i = hit.impulse, J = hit.on === 'shield' ? S.ward.ja : hit.on === 'sword' ? S.ward.jb : null, c = Math.cos(S.h), s = Math.sin(S.h); if (!J) return i;
    J[0].v += 1.3 * (i[0] * c + (i[2] || 0) * s); J[1].v += 1.3 * (i[1] || 0); J[2].v += 1.3 * (-i[0] * s + (i[2] || 0) * c); return [0.3 * i[0], 0, 0.3 * (i[2] || 0)];
  }
  function actTick(S, ch, inp, dt, B, st) {
    var AC = { lean: 0, tw: 0, ext: 0, load: 0, side: 0 }, a = S.act, k = Math.sqrt(ch.L / 0.92), q, c, sz;
    var ground = S.mode === 'ground' || S.mode === 'ride', idle = !a && ground && !S.jump;
    spring(S.guard, inp.guard && !S.carry && !S.item && ground && !(a && a.name === 'throw') ? 1 : 0, 16, 1, dt);
    /* inp.parry = { at, dir, blade, by }: a blow comes to that place, going that way, with a blade that points so (M.coming gives all three). It is met before it
       gets there, for as long as this is given: with the shield if it comes from the left, from above or straight on, with the blade if from the right; or by: 'shield', 'sword'. */
    var wd = S.ward, ward = null, BL = bladeOf(S); if (inp.parry && BL && S.armed.x > 0.5 && ground && !S.carry && !S.jump && !(a && a.name === 'swing' && !a.open)) {
      var pz = sub(B.toL(add(inp.parry.at, inp.parry.dir)), B.toL(inp.parry.at))[2]; ward = BL.two ? 'sword' : inp.parry.by || (pz < -0.35 ? 'sword' : 'shield'); wd.at = inp.parry;
    }
    spring(wd.a, ward === 'shield' ? 1 : 0, 17 / k, 1, dt); spring(wd.b, ward === 'sword' ? 1 : 0, 17 / k, 1, dt); for (q = 0; q < 3; q++) { spring(wd.ja[q], 0, 15, 0.8, dt); spring(wd.jb[q], 0, 15, 0.8, dt); }
    spring(S.block, inp.block && (inp.guard || (BL && S.armed.x > 0.5)) || ward === 'shield' ? 1 : 0, 24, 1, dt);
    var g = clamp(S.guard.x, 0, 1);
    S.actCrouch = 0.12 * g + 0.10 * clamp(S.block.x, 0, 1); S.actBack = 0; S.actRise = 0;
    /* What a blow does to the feet and hips (bl): hy the hips' turn (right side forward), f where each foot belongs from its usual place (right, left: forward,
       to the right), q how much he stands ready for the next one, with his left foot ahead; v how fast the body goes on (m/s), where it does not come back. */
    var bl = S.bl, blade = BL && S.armed.x > 0.5 && ground && !S.carry && !S.jump, SW, GD = BL && BL.guards ? BL.guards[inp.stance] || BL.guards.middle : null, FE = (BL || BLADES.sword).feet, ld = GD ? GD.lead : 1, FT = ld ? [-FE.back, FE.front] : [FE.front, -FE.back], OT = [0, 0];
    S.fought = a && a.name === 'swing' || ward ? 2.4 : Math.max(0, (S.fought || 0) - dt); if (!a || a.name !== 'swing' || a.open) spring(bl.q, blade && (S.block.x > 0.2 || S.fought > 0 || BL.two) ? 1 : 0, 9 / k, 1, dt);
    spring(bl.hip, GD ? GD.hips : -0.30, 9 / k, 1, dt); spring(bl.turn, GD ? GD.turn : 0, 9 / k, 1, dt); AC.tw = bl.turn.x * bl.q.x; if (BL && S.draw.q > 0 && S.draw.q < 1) AC.tw -= BL.sheath.turn * smooth(0, 0.6 * AT_HILT, S.draw.q) * (1 - smooth(0.45, 0.88, S.draw.q));      // (his right shoulder comes round to the hilt)
    bl.one = 0; bl.fast = 1; bl.v = 0; bl.side = 0; bl.hy = bl.hip.x * bl.q.x - 0.18 * g; bl.heel = [0, 0]; bl.f = [[FT[0] * bl.q.x, FE.wide * bl.q.x], [FT[1] * bl.q.x, -FE.wide * bl.q.x]]; bl.heel[ld ? 0 : 1] = FE.heel * bl.q.x; S.actCrouch = Math.max(S.actCrouch, FE.low * bl.q.x);
    OT[ld] = FE.out[0] * bl.q.x; OT[1 - ld] = FE.out[1] * bl.q.x;
    /* inp.swing = { kind: 'slash' | 'chop' | 'backhand' | 'thrust', pace: 1, go: false, target: [x, y, z] }: one blow with the blade. The next one can follow as soon as the cut is done
       (S.act.open), and begins where that one ended. target: what it should go through; he steps as far as that takes, and inp.track moves it until the cut begins. pace: how fast (1: as fast as people are); go: he goes on from where it took him instead of
       stepping back. The 'strike' event gives the blade (hilt and point) as it lands. */
    var iai = BL && BL.cuts.draw && inp.swing && inp.swing.kind === 'draw' && S.draw.q < 0.05 && inp.armed;      // (it is drawn, and the draw is the blow)
    if (inp.swing && BL && (S.draw.q > (BL.two ? 0.97 : 0.75) && S.armed.x > 0.8 || iai) && ground && !S.carry && !S.jump && (!a || (a.name === 'swing' && a.open))) {
      var bn0 = KITS[S.kit].blade, sk0 = BL.cuts[inp.swing.kind] && (iai || inp.swing.kind !== 'draw') ? inp.swing.kind : 'slash', pc = clamp(inp.swing.pace || 1, 0.3, 3), lag = Math.pow(swinging(ch, S, 0, bn0) / 0.138, 0.27); SW = BL.cuts[sk0];      // (what is harder to turn is slower: notes/life-and-models.md)
      a = S.act = { name: 'swing', kind: sk0, blade: bn0, t: 0, T: 0, per: k * lerp(1, clamp(lag, 0.7, 1.8), st.weight || 0) / pc, dur: 0, done: false, live: false, open: false, stop: null, s: 0, due: null, through: [], go: !!inp.swing.go, target: inp.swing.target ? inp.swing.target.slice() : null, on: SW.on, step: SW.foot, yaw: S.twist.x, tip: 0, far: 0, still: S.standing, keep: 1, from: S.blade ? { p: S.blade.p.slice(), d: S.blade.d.slice(), n: S.blade.n.slice() } : null, y: 0,
        tw0: S.acTw || 0, hy0: a ? S.blHy : bl.hy, x0: S.blX || 0, v0: S.blV || 0, l0: S.blL || 0, foot: S.blF || 0, leg0: a ? cutOf(a).leg : 0, u0: S.blU || 0, rm: S.blR.slice(), k0: S.blK, pole: S.blP.slice(), c0: a ? S.blC.slice() : [S.actCrouch, 0, 0] };
      a.dur = (SW.wind + SW.cut + SW.back) * a.per; wd.b.x = wd.b.v = 0;      // (it begins where the blade is, wherever that was put)
    }
    if (inp.throw && idle && !S.carry && !S.item && g < 0.3) a = S.act = { name: 'throw', t: 0, dur: 1.25 * k, done: false, target: inp.throw.target ? inp.throw.target.slice() : null };
    /* inp.take  = { at: [x, y, z], item: 'apple', hand: 0 | 1 }  take something small with one hand ('take' event, if the hand got there)
       inp.place = { at: [x, y, z] }                              put it down there ('place' event; out of reach, it stays in the hand) */
    if (inp.take && idle && !S.carry && !S.item && S.standing && g < 0.3) { a = S.act = reachFor(S, ch, B, 'take', inp.take, k); S.hopWant = a.hop; }
    if (inp.place && idle && S.item && S.standing) a = S.act = reachFor(S, ch, B, 'place', inp.place, k);
    if (inp.pickup && idle && !S.carry && !S.item && S.standing && g < 0.3) {
      sz = inp.pickup.size || CRATE;
      S.carry = {
        at: inp.pickup.at ? inp.pickup.at.slice() : B.toW([S.x + 0.20 * k + sz.d / 2, B.terrain(S.x + 0.20 * k + sz.d / 2, 0) + sz.h / 2, 0]),
        size: sz, yaw: inp.pickup.heading != null ? foldHalf(inp.pickup.heading - S.h) : 0, ca: 0, hk: 0, held: false, mass: inp.pickup.mass || 150 * sz.w * sz.h * sz.d      // (packed as a parcel is)
      };
      a = S.act = { name: 'pickup', t: 0, dur: 1.7 * k * (S.load ? 1 + 0.35 * clamp((S.carry.mass - 10) / 20, 0, 1.5) : 1), done: false };
    }
    if (inp.putdown && idle && S.carry && S.carry.held && S.standing) {
      c = S.carry; c.yaw = 0;
      c.at = B.toW([S.x + 0.20 * k + c.size.d / 2, B.terrain(S.x + 0.20 * k + c.size.d / 2, 0) + c.size.h / 2, 0]);
      a = S.act = { name: 'putdown', t: 0, dur: 1.5 * k, done: false };
    }
    if (inp.punch && g > 0.5 && ground && !S.carry && (!a || (a.name === 'punch' && a.t > 0.7 * a.dur))) {
      var kind = PUNCH[inp.punch.kind] ? inp.punch.kind : 'jab', pk = PUNCH[kind];
      // a punch may follow another before that one is quite finished: start from where the hands and shoulders are
      a = S.act = { name: 'punch', kind: kind, hand: pk.hand, hit: pk.hit, t: 0, dur: pk.dur * k, done: false, target: inp.punch.target ? inp.punch.target.slice() : null, prev: null,
        tw0: S.acTw || 0, rel0: S.hoRel ? S.hoRel.slice() : null };
    }
    if (inp.work && idle && S.kit && KITS[S.kit].tool && S.armed.x > 0.97 && S.standing && !S.carry && !S.item && g < 0.3 && api.tools) a = S.act = api.tools.begin(S, ch, B, inp.work, k, B.env);      // (js/tools.js)
    if (a && a.name === 'work') { api.tools.tick(S, ch, inp, dt, B, AC, a, k); if (AC.out) OT = AC.out; a = S.act; }
    else if (a && a.name !== 'reload') {
      a.t += dt; q = Math.min(a.t / a.dur, 1);
      if (a.name === 'throw') {
        // wind up turning away and leaning back, then whip round and through
        AC.tw = 0.55 * smooth(0.24, 0.50, q) - 1.0 * smooth(0.56, 0.70, q) + 0.45 * smooth(0.78, 1, q);
        AC.lean = -0.14 * smooth(0.24, 0.50, q) + 0.36 * smooth(0.56, 0.70, q) - 0.22 * smooth(0.78, 1, q);
      } else if (a.name === 'pickup' || a.name === 'putdown') {
        c = S.carry;
        // how far down the handles are decides how deep the squat is: a crate on a table needs none
        var dk = clamp((0.95 - (c.at[1] + 0.25 * c.size.h - S.gRef.x) / ch.L) / 0.66, 0.1, 1), down;
        if (a.name === 'pickup') {
          down = smooth(0, 0.34, q) * (1 - smooth(0.48, 0.95, q));
          c.hk = smooth(0.08, 0.36, q); c.ca = smooth(0.45, 1, q);
          if (!c.held && q >= 0.42) { c.held = true; S.events.push({ type: 'grab' }); }
        } else {
          down = smooth(0.04, 0.46, q) * (1 - smooth(0.66, 1, q));
          c.ca = 1 - smooth(0.14, 0.58, q); c.hk = 1 - smooth(0.66, 0.95, q);
          if (c.held && q >= 0.60) { c.held = false; S.events.push({ type: 'putdown', pos: c.at.slice(), heading: S.h }); }
        }
        // a proper squat: hips go back as they go down, and the back leans over the load
        S.actCrouch = 1.25 * dk * down; S.actBack = 0.24 * k * dk * down; AC.lean = 0.47 * dk * down;
      } else if (a.name === 'take' || a.name === 'place') {
        var gone = a.got == null ? 0 : smooth(0, a.back, a.t - a.got), out, dn;
        if (a.hop) {
          // the arm goes up as the legs fold and push; the hand closes on it in the air, or comes down empty
          a.r = smooth(0, 0.20 * k, a.t); out = a.r * (1 - gone);
          if (S.jump && S.jump.stage === 'air') a.aired = true;
          AC.lean = -0.06 * out;
        } else {
          a.r = smooth(0.1 * a.tc, a.tc, a.t); out = a.r * (1 - gone);
          dn = a.got == null ? smooth(0, 0.8 * a.tc, a.t) : 1 - smooth(0.15 * a.back, a.back, a.t - a.got);
          // the hips go back as the shoulders go forward, so the weight stays over the feet
          S.actCrouch = a.c * dn; S.actBack = HIPS_BACK * (ch.torso.len - 0.04) * Math.sin(a.th) * dn; S.actRise = a.rise * out;
          AC.lean = (a.th - 0.42 * a.c) * dn;
        }
        AC.tw = 0.5 * a.turn * out;
      } else if (a.name === 'swing') {
        /* Load the rear leg, step, and let go from below upwards: the hips turn first, then the shoulders, then the arm, and last the blade.
           The foot comes down as the blade is at its fastest, and is what the blow is braked against. */
        a.T = a.t / a.per; SW = cutOf(a); var co = course(a), Tq = co.T, w1 = co.w, c1 = co.c, e1 = co.e, hit = co.hit, still = a.keep = a.still ? a.keep + ((S.standing ? 1 : 0.3) - a.keep) * decay(9 / k, dt) : 0.3, hd = SW.hold || 0, r1 = smooth(c1 + 0.04 + hd, e1, a.T); a.open = a.T > (a.stop ? c1 : c1 - 0.04 * SW.cut); a.dur = e1 * a.per; if (a.target && inp.track && Tq < w1) a.target = inp.track.slice();
        var g1 = smooth(w1 - 0.12, hit - 0.09, Tq), g2 = smooth(w1 - 0.05, hit + 0.02, Tq), g3 = smooth(w1 - 0.14, hit + 0.02, Tq);
        function way(v0, v) { return lerp(lerp(lerp(v0, v[0], smooth(0, 0.8 * w1, Tq)), v[1], g1), 0, r1); }
        a.live = Tq > w1 + 0.25 * SW.cut && a.T < c1 && !a.stop; AC.hit = g2 * (1 - r1); AC.wind = smooth(0, w1, Tq) * (1 - g2);
        bl.hy = S.blHy = way(a.hy0, SW.hips) + bl.hy * r1; AC.tw = lerp(lerp(lerp(a.tw0, SW.turn[0], smooth(0, 0.95 * w1, Tq)), SW.turn[1], g2), 0, r1) + AC.tw * r1; AC.lean = S.blL = lerp(lerp(lerp(a.l0, SW.lean[0], smooth(0, w1, Tq)), SW.lean[1], g2), 0, r1);
        var xw = S.blX, gl = SW.leg, x1 = lerp(lerp(a.x0 + a.v0 * Tq * (1 - smooth(0, 0.16, Tq)), -SW.load * still, smooth(0, w1 - 0.10, Tq)), a.on * still, g3); S.blX = x1 * (1 - r1); S.blV = (S.blX - xw) / dt * a.per; S.actBack = -S.blX * k; function low(i, v0, v1, v2) { return S.blC[i] = lerp(lerp(lerp(a.c0[i], v0, smooth(0, w1, Tq)), v1, g2), v2, r1); }
        S.actCrouch = low(0, FE.low + 0.05, SW.deep, S.actCrouch); AC.side = low(1, -0.7 * SW.side, SW.side, 0); bl.side = low(2, 0.4 * SW.side * still, -0.15 * SW.side * still, 0);
        // (the foot that stays behind turns on its ball, its heel up and out, as the hips go round over it)
        S.blU = lerp(a.u0 * (1 - smooth(0, 0.8 * w1, Tq)), 0.46 * still, g2) * (1 - r1); bl.heel[1 - gl] = Math.max(bl.heel[1 - gl] * r1, S.blU); OT[gl] = lerp(OT[gl], 0.04, smooth(w1 - 0.10, w1 + 0.05, Tq) * (1 - r1)); OT[1 - gl] = lerp(OT[1 - gl], FE.out[1], g1 * (1 - r1));
        S.blF = Tq > w1 - 0.09 && (a.T < c1 + 0.10 + hd || S.blF && S.legs[gl].swing && a.T < e1) ? a.step : Tq < w1 && a.leg0 === gl ? a.foot : 0; if (S.blF && a.still) bl.f[gl] = [S.blF, gl ? -0.03 : 0.03]; bl.one = a.still && a.T < c1 ? gl + 1 : 0;
        if (SW.follow && a.still && FT[gl] > 0 && Tq > hit - 0.02 && a.T < c1 + 0.12 + hd) { bl.f[1 - gl][0] += SW.follow; bl.one = 2 - gl; bl.fast = 1.4; } else if (SW.follow && a.still && FT[gl] > 0 && a.T > c1 && a.T < c1 + 0.38 + hd) { bl.one = 2 - gl; bl.fast = 1.4; }      // (the foot that was in front has gone on, and the other one is drawn up behind it, not past it; and goes back first)
        if (a.go && a.still && a.T > c1) bl.v = (a.step - FT[gl]) * k * 6 * (a.T - c1 - 0.04 > 0 && a.T < e1 ? (a.T - c1 - 0.04) * (e1 - a.T) / Math.pow(e1 - c1 - 0.04, 3) : 0) / a.per;      // (so far that the right foot is where it belongs in his stance, and the left one steps up past it)
      } else if (a.name === 'punch') {
        if (inp.track && q < 0.7 * a.hit) a.target = inp.track.slice();        // still on its way out: follow the target
        // from below upwards here, too: the hips are ahead of the shoulders, and these of the fist; the heel behind comes up
        if (a.kind === 'jab') { AC.ext = smooth(0, 0.36, q) * (1 - smooth(0.46, 1, q)); AC.tw = 0.22 * AC.ext; AC.lean = 0.05 * AC.ext; bl.hy -= 0.20 * smooth(0, 0.26, q) * (1 - smooth(0.42, 1, q)); S.actBack = -0.05 * k * AC.ext; bl.heel[0] = 0.20 * AC.ext; }
        else if (a.kind === 'cross') {
          // the hips and shoulders turn first and the fist follows
          AC.ext = smooth(0.10, 0.42, q) * (1 - smooth(0.52, 1, q)); AC.tw = -0.85 * smooth(0.05, 0.42, q) * (1 - smooth(0.52, 1, q)); AC.lean = 0.12 * AC.ext;
          bl.hy += 0.58 * smooth(0, 0.32, q) * (1 - smooth(0.50, 1, q)); S.actBack = -0.09 * k * AC.ext; bl.heel[0] = 0.55 * smooth(0, 0.34, q) * (1 - smooth(0.52, 0.95, q));
        } else {
          var sw = smooth(0.22, 0.46, q), ret = smooth(0.60, 1, q);
          AC.load = smooth(0, 0.22, q) * (1 - ret); AC.ext = sw * (1 - ret);
          AC.tw = 0.2 * smooth(0, 0.22, q) * (1 - sw) - 0.6 * AC.ext; AC.lean = 0.04 * AC.ext;
          var sh0 = smooth(0.16, 0.40, q); bl.hy += (0.14 * smooth(0, 0.18, q) * (1 - sh0) - 0.36 * sh0) * (1 - ret); S.actBack = -0.05 * k * AC.ext; bl.heel[1] = 0.50 * sh0 * (1 - smooth(0.60, 0.95, q));
        }
        if (a.t < 0.1) AC.tw = lerp(a.tw0, AC.tw, smooth(0, 0.1, a.t));
      }
      if (a.t >= a.dur || (a.got != null && a.t - a.got >= a.back)) { if (a.name === 'putdown') S.carry = null; S.act = null; }
    }
    for (q = 0; q < 2; q++) spring(bl.out[q], OT[q] * (S.standing ? 1 : 1 - smooth(0.7, 1.5, S.v)), 16 / k, 1, dt);
    S.acTw = AC.tw + 0.20 * wd.b.x; AC.tw += 0.20 * wd.b.x - 0.12 * wd.a.x; AC.lean -= 0.03 * (wd.a.x + wd.b.x); if (!a || a.name !== 'swing') { S.blHy = S.blX = S.blV = S.blL = S.blF = S.blK = S.blU = 0; S.blR = [0, 0, 0]; S.blC = [0, 0, 0]; }
    if (S.carry) AC.lean -= 0.08 * S.carry.ca;                 // lean back against the load
    AC.tw += 0.35 * g; AC.lean += (0.05 - 0.10 * clamp(S.block.x, 0, 1)) * g;
    return AC;
  }

  // --------------------------------------------------- beasts: tails and jaws
  /* A tail (or any trailing chain: antennae, a long neck) is a row of points on sprung links. Each point is
     pulled towards its place in a rest shape that hangs off the body, and otherwise keeps going the way it was:
     so it lags when the body speeds up, swings wide in a turn and settles afterwards.
     ctl.lift raises the whole tail (radians), ctl.yaw swings it sideways. Points are in the body's frame. */
  function tailStep(S, ch, B, base, bodyAng, ctl, dt) { return chainStep(S, 'tail', ch.tail, ch.L, B, base, bodyAng, ctl, dt); }
  function chainStep(S, key, T, Lsize, B, base, bodyAng, ctl, dt) {
    /* Every link has its own direction (an angle up or down, an angle to the side) and turning speed. A spring
       turns it to carry on from the link before it, bent by 'curl': so a movement at the root runs down the
       chain and reaches the tip late, the way a real tail follows through. On top of that each link is a
       pendulum on a moving pivot: when the body speeds up, stops, bounces or turns, the links swing the other
       way, the more the nearer the tip. Links get softer towards the tip. ctl.pull, when given, turns the
       links to pass through a set of points (a strike). Working in angles keeps a long chain calm. */
    var n = T.n, C = S.chains[key], k, sub, sz = Math.sqrt(Lsize / 0.7), om0 = T.omega / sz, zeta = T.zeta || 0.45, soft = T.soft === undefined ? 0.5 : T.soft;
    var th0 = bodyAng + Math.PI + T.rest - ctl.lift, ps0 = clamp(ctl.yaw, -1.2, 1.2), curl = T.curl + (ctl.curl || 0), sag = T.sag === undefined ? 0.2 : T.sag, dr = B.drift || [0, 0];
    if (!C || C.n !== n || !C.th) {
      C = S.chains[key] = { n: n, th: [], ps: [], vth: [], vps: [], by: base[1], vy: 0, ay: 0, dr: dr.slice(), ax: 0, az: 0 };
      for (k = 0; k < n; k++) { C.th.push(th0 + k * curl); C.ps.push(ps0); C.vth.push(0); C.vps.push(0); }
    }
    // how the root of the tail is being thrown about: forwards (speeding up, a shove), up and down (the gait's bounce), sideways (a turn, a shove)
    var vy = (base[1] - C.by) / dt, kf = decay(25, dt);
    C.ay += (clamp((vy - C.vy) / dt, -3 * G, 3 * G) - C.ay) * kf; C.vy = vy; C.by = base[1];
    C.ax += (clamp(S.a + (dr[0] - C.dr[0]) / dt, -4 * G, 4 * G) - C.ax) * kf;
    C.az += (clamp(S.v * S.om + (dr[1] - C.dr[1]) / dt, -4 * G, 4 * G) - C.az) * kf; C.dr = dr.slice();
    // (worked in steps of 1/120 s at most, so that a game running at 30 steps a second gets the same tail)
    var nsub = Math.max(1, Math.ceil(dt * 120 - 1e-6)), hdt = dt / nsub, pts, pth, pps, pvt, pvp, inert = T.inert === undefined ? 1 : T.inert;
    for (sub = 0; sub < nsub; sub++) {
    pts = [base.slice()]; pth = th0 - curl; pps = ps0; pvt = 0; pvp = 0;
    for (k = 0; k < n; k++) {
      var om = om0 * (1 - soft * k / Math.max(n - 1, 1)), ell = Math.max(0.5 * T.seg * (n - k), T.seg) * 2.2 / inert;
      var th = C.th[k], ps = C.ps[k], tt = pth + curl, tp = k === 0 ? pps : 0.94 * pps, cps = Math.cos(ps);
      var fth = -(-C.ax * Math.sin(th) + (C.ay + sag * G) * Math.cos(th)) / ell;
      var fps = -(C.az * cps - C.ax * Math.cos(th) * Math.sin(ps)) / ell;
      C.vth[k] += (om * om * wrapPi(tt - th) - 2 * zeta * om * (C.vth[k] - pvt) + fth) * hdt;
      C.vps[k] += (om * om * (tp - ps) - 2 * zeta * om * (C.vps[k] - pvp) + fps) * hdt;
      th += C.vth[k] * hdt; ps += C.vps[k] * hdt - S.om * hdt * Math.cos(th) * 0.8;       // the body turns under a tail that would rather keep pointing where it did
      if (ctl.pull && ctl.pull.k > 0) {
        var a = ctl.pull.pts[k], b = ctl.pull.pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        th += wrapPi(Math.atan2(dy, dx) - th) * ctl.pull.k; ps += (Math.asin(clamp(dz / dl, -1, 1)) - ps) * ctl.pull.k;
        C.vth[k] *= 1 - ctl.pull.k; C.vps[k] *= 1 - ctl.pull.k;
      }
      // a tail that hangs (T.fore: the most it may point forwards) does not swing through the body it hangs from
      if (T.fore != null && Math.cos(th) > T.fore) { th = (Math.sin(th) < 0 ? -1 : 1) * Math.acos(T.fore); if (C.vth[k] * Math.sin(th) < 0) C.vth[k] = 0; }
      // a link bends only so far from the one before, and does not go through the ground
      var bmax = ctl.pull && ctl.pull.k > 0 ? 2.5 : T.bend || 1.3, off = wrapPi(th - tt); if (Math.abs(off) > bmax) { th = tt + clamp(off, -bmax, bmax); C.vth[k] = 0; }
      var smax = k === 0 ? 1.35 : Math.abs(pps) + (T.bend || 1.3); if (Math.abs(ps) > smax) { ps = clamp(ps, -smax, smax); C.vps[k] = 0; }
      cps = Math.cos(ps);
      var prev = pts[k], q = [prev[0] + T.seg * Math.cos(th) * cps, prev[1] + T.seg * Math.sin(th) * cps, prev[2] + T.seg * Math.sin(ps)];
      var gy = B.terrain(q[0], q[2]) + 0.03;
      if (q[1] < gy && prev[1] >= gy - 1e-6) {
        var sv = clamp((gy - prev[1]) / (T.seg * Math.max(cps, 0.2)), -1, 1), a1 = Math.asin(sv), a2 = Math.PI - a1;
        th = Math.abs(wrapPi(a1 - th)) < Math.abs(wrapPi(a2 - th)) ? a1 : a2; if (C.vth[k] * Math.cos(th) < 0) C.vth[k] = 0;
        q = [prev[0] + T.seg * Math.cos(th) * cps, prev[1] + T.seg * Math.sin(th) * cps, prev[2] + T.seg * Math.sin(ps)];
      }
      if (ctl.keep) {
        // nor through a leg: beside one (ctl.keep: its ends and how near the chain may come) the link is turned
        // back to the middle side of it, though never across the middle
        for (var kk = 0; kk < ctl.keep.length; kk++) {
          var ka = ctl.keep[kk][0], kb = ctl.keep[kk][1], kx = kb[0] - ka[0], ky = kb[1] - ka[1], kz = kb[2] - ka[2];
          var kh = clamp(((q[0] - ka[0]) * kx + (q[1] - ka[1]) * ky + (q[2] - ka[2]) * kz) / (kx * kx + ky * ky + kz * kz || 1), 0, 1);
          var cx = ka[0] + kx * kh, cy = ka[1] + ky * kh, cz = ka[2] + kz * kh, d2 = (q[0] - cx) * (q[0] - cx) + (q[1] - cy) * (q[1] - cy), R2 = ctl.keep[kk][2] * ctl.keep[kk][2];
          if (d2 >= R2) continue;
          var zt = cz >= base[2] ? Math.max(cz - Math.sqrt(R2 - d2), base[2]) : Math.min(cz + Math.sqrt(R2 - d2), base[2]);
          if (cz >= base[2] ? q[2] <= zt : q[2] >= zt) continue;
          ps = Math.asin(clamp((zt - prev[2]) / T.seg, -1, 1)); cps = Math.cos(ps);
          if ((cz >= base[2]) === (C.vps[k] > 0)) C.vps[k] = 0;
          q = [prev[0] + T.seg * Math.cos(th) * cps, prev[1] + T.seg * Math.sin(th) * cps, prev[2] + T.seg * Math.sin(ps)];
        }
      }
      C.th[k] = th; C.ps[k] = ps; pts.push(q);
      pth = th; pps = ps; pvt = C.vth[k]; pvp = C.vps[k];
    }
    }
    return pts;
  }
  // A limp chain: points on links of fixed length, hanging from wherever its first point is put. Used for the
  // tails and arms of a body that has been knocked down. ground(x, z) gives the height it may not go below.
  function limpStep(Lc, anchor, ground, dt) {
    var n = Lc.p.length, i, j, it, h = Math.min(dt, 1 / 60);
    Lc.p[0] = anchor.slice();
    for (i = 1; i < n; i++) {
      var p = Lc.p[i], q = Lc.q[i], v = [(p[0] - q[0]) * 0.97, (p[1] - q[1]) * 0.97, (p[2] - q[2]) * 0.9];
      Lc.q[i] = p.slice(); p[0] += v[0]; p[1] += v[1] - G * h * h; p[2] += v[2];
    }
    for (it = 0; it < 4; it++) for (i = 1; i < n; i++) {
      var a = Lc.p[i - 1], b = Lc.p[i], d = sub(b, a), l = len(d) || 1;
      for (j = 0; j < 3; j++) b[j] = a[j] + d[j] / l * Lc.seg[i - 1];
      var gy = ground(b[0], b[2]) + Lc.r;
      // it drags on the ground. (Touching counts as on the ground, to a tenth of a micron: a point that rests exactly on it
      // would otherwise drag or not by the last bit of a sum, and no two machines would agree.)
      if (b[1] < gy + 1e-7) { if (b[1] < gy) b[1] = gy; Lc.q[i][0] += (b[0] - Lc.q[i][0]) * 0.5; Lc.q[i][2] += (b[2] - Lc.q[i][2]) * 0.5; }
    }
    return Lc.p.map(function (x) { return x.slice(); });
  }
  function limpFrom(pts, r) { var seg = []; for (var i = 1; i < pts.length; i++) seg.push(len(sub(pts[i], pts[i - 1]))); return { p: pts.map(function (x) { return x.slice(); }), q: pts.map(function (x) { return x.slice(); }), seg: seg, r: r }; }
  // links of fixed length from a to a point b that the last one must reach (if it can), starting from a guess
  function reachChain(pts, a, b, seg, most) {
    var n = pts.length - 1, k, it, d, l, tot = n * seg * (most || 0.985), ab = sub(b, a), al = len(ab);
    if (al > tot) b = add(a, mul(ab, tot / al));
    for (it = 0; it < 5; it++) {
      pts[n] = b.slice();
      for (k = n - 1; k >= 1; k--) { d = sub(pts[k], pts[k + 1]); l = len(d) || 1; pts[k] = add(pts[k + 1], mul(d, seg / l)); }
      pts[0] = a.slice();
      for (k = 1; k <= n; k++) { d = sub(pts[k], pts[k - 1]); l = len(d) || 1; pts[k] = add(pts[k - 1], mul(d, seg / l)); }
    }
    return pts;
  }
  // A beast's own actions. inp.bite = { target: [x, y, z] }: the neck shoots out, the jaws snap ('bite' event).
  // inp.pounce (handled with the jump) leaps onto a target with the jaws open ('pounce' event on landing).
  function beastTick(S, ch, inp, dt, B) {
    var AC = { lean: 0, tw: 0, ext: 0, load: 0, jaw: 0, alert: 0 }, a = S.act, k = Math.sqrt(ch.L / 0.7), q, J = S.jump;
    S.actBack = 0; S.actCrouch = 0;
    if (inp.bite && !a && (S.mode === 'ground' || S.mode === 'fly') && !J) a = S.act = { name: 'bite', t: 0, dur: 0.46 * k, done: false, target: inp.bite.target ? inp.bite.target.slice() : null };
    if (a && a.name === 'bite') {
      a.t += dt; q = Math.min(a.t / a.dur, 1);
      AC.ext = smooth(0.05, 0.34, q) * (1 - smooth(0.42, 1, q));
      AC.jaw = 0.9 * smooth(0, 0.22, q) * (1 - smooth(0.33, 0.37, q));
      AC.alert = 1; AC.lean = 0.10 * AC.ext; S.actBack = -0.12 * k * AC.ext; S.actCrouch = 0.2 * AC.ext;
      if (a.t >= a.dur) S.act = null;
    }
    if (J && J.pounce) {
      AC.alert = 1;
      AC.jaw = J.stage === 'air' ? 0.85 : J.stage === 'land' ? 0.85 * (1 - smooth(0, 0.07, J.t)) : 0.25;
      AC.ext = J.stage === 'air' ? 0.7 : J.stage === 'land' ? 0.7 * (1 - smooth(0, 0.3, J.t)) : 0;
    }
    return AC;
  }

  // An arthropod's own actions. inp.pinch = { target }: the nearer claw shoots out and shuts ('pinch' event).
  // inp.sting = { target }: the tail rears back, then whips over the head onto the target ('sting' event).
  function arthroTick(S, ch, inp, dt, B) {
    var AC = { lean: 0, tw: 0, ext: 0, load: 0, jaw: 0, alert: 0, sting: 0, rear: 0, shut: 0 }, a = S.act, q, free = !a && (S.mode === 'ground' || S.mode === 'fly');
    S.actBack = 0; S.actCrouch = 0;
    if (ch.arthro.rock && S.standing && S.mode === 'ground') S.actBack = ch.arthro.rock * Math.sin(TAU * S.t / 1.4);       // a mantis rocks like a leaf in the wind
    if (inp.pinch && free) a = S.act = { name: 'pinch', t: 0, dur: ch.arthro.strike || 0.5, done: false, target: inp.pinch.target ? inp.pinch.target.slice() : null, side: 0 };
    else if (inp.sting && free && ch.tail) a = S.act = { name: 'sting', t: 0, dur: 0.72, done: false, target: inp.sting.target ? inp.sting.target.slice() : null };
    if (a && (a.name === 'pinch' || a.name === 'sting')) {
      a.t += dt; q = Math.min(a.t / a.dur, 1); AC.alert = 1;
      if (a.name === 'pinch') {
        AC.ext = smooth(0.05, 0.36, q) * (1 - smooth(0.52, 1, q)); AC.jaw = smooth(0, 0.2, q);
        AC.shut = smooth(0.36, 0.41, q) * (1 - smooth(0.62, 0.92, q)); S.actBack = -0.06 * AC.ext;
      } else {
        AC.rear = smooth(0, 0.20, q) * (1 - smooth(0.22, 0.32, q));
        AC.sting = smooth(0.22, 0.40, q) * (1 - smooth(0.52, 1, q)); S.actBack = -0.14 * AC.sting; AC.lean = 0.3 * AC.sting;
      }
      if (a.t >= a.dur) S.act = null;
    }
    return AC;
  }

  var PROP_PTS = ['o', 'muzzle', 'body', 'grip', 'gripLow', 'fore', 'magA', 'magB'];
  /* A blade is drawn and put away in its own time (S.draw.q, 0: at home, 1: in the hand, or in both): the hand goes to the hilt, the blade out of the scabbard, and its point,
     once it is free, round to the front. The event 'scabbard' tells it: way 0 it begins to slide out, 1 the point is free, 2 the point goes in, 3 it is home. */
  function drawn(S, BL, ready, ch, dt) {
    var D = S.draw, k = Math.sqrt(ch.L / 0.92), a = S.act, q0, c, w; if (Math.abs(S.armed.x - outOf(D.q)) > 1e-6) D.q = S.armed.x <= 0 ? 0 : S.armed.x >= 1 ? 1 : 0.22 + 0.73 * (0.5 - Math.sin(Math.asin(1 - 2 * S.armed.x) / 3));      // (something else has put it away)
    q0 = D.q; if (a && a.name === 'swing' && a.kind === 'draw') { c = course(a); w = c.w; D.q = a.T < w ? Math.max(D.q, FREE * a.T / w) : a.T < c.c ? FREE : lerp(FREE, 1, smooth(c.c, c.e, a.T)); }
    else D.q = clamp(D.q + (ready ? dt / BL.draw : -dt / BL.away) / k, 0, 1);
    if (q0 < AT_HILT && D.q >= AT_HILT) S.events.push({ type: 'scabbard', way: 0 }); if (q0 < FREE && D.q >= FREE) S.events.push({ type: 'scabbard', way: 1 });
    if (q0 > FREE && D.q <= FREE) S.events.push({ type: 'scabbard', way: 2 }); if (q0 > AT_HILT && D.q <= AT_HILT) S.events.push({ type: 'scabbard', way: 3 });
    S.armed.x = outOf(D.q); S.armed.v = 0; if (ready && D.q < 1) S.fought = 2.4;
  }
  function upperBody(S, ch, inp, st, dt, legs, B) {
    var root = B.root, m = ch.mount, pose = { kind: ch.kind, root: root, pitch: B.pitch, legs: legs, crouch: S.crouch };
    // kits: the weapons are put away before changing to another set, then the new ones come up
    var kitWant = m.type === 'held' ? (inp.kit && kitFits(ch, inp.kit) ? inp.kit : S.kit) : null;
    var AC = ch.kind === 'biped' ? actTick(S, ch, inp, dt, B, st) : ch.beast ? beastTick(S, ch, inp, dt, B) : ch.arthro ? arthroTick(S, ch, inp, dt, B) : ch.octo ? octoTick(S, ch, inp, dt) : { lean: 0, tw: 0, ext: 0, load: 0 };
    // hands that are busy with a load or a fight cannot hold weapons: those are put away first
    var busy = !!S.carry || S.guard.x > 0.05 || (ch.kind === 'biped' && !!inp.guard);
    var ready = (!!inp.armed || !!m.civil) && kitWant === S.kit && !busy;
    if (kitWant !== S.kit && (bladeOf(S) && S.armed.x > 0 ? S.draw.q <= 0 : S.armed.x < 0.04)) { S.kit = kitWant; if (bladeOf(S)) { S.draw.q = 0; S.armed.x = S.armed.v = 0; } S.ammo = fullAmmo(S.kit, ch); S.gun = 0; S.bore = [0, 0]; S.shot = [0, 0]; }
    if (!ready && S.act && S.act.name === 'reload') S.act = null;
    if (inp.reload) startReload(S, ch, true);
    fireControl(S, ch, inp, dt, st);
    spring(S.brace, S.stun > 0 ? S.braceH : 0, 60 / B.Tn, 1, dt);
    var br = clamp(S.brace.x, 0, 1); if (S.act && S.act.name === 'swing' && S.act.target && !B.aim) B.aim = B.toL(S.act.target);
    spring(S.lean, (B.leanBase + AC.lean) * (ch.kind === 'biped' ? 1 : 0.45), 38 / B.Tn, 0.8, dt);
    var LW = S.load && st.weight > 0 && S.kit && KITS[S.kit].props.length ? st.weight : 0, hv = LW ? lerp(1, Math.sqrt((0.6 + swinging(ch, S, 0, KITS[S.kit].props[0])) / 1.1), LW) : 1;      // (1: a rifle)
    var BL = ch.kind === 'biped' ? bladeOf(S) : null; if (BL) drawn(S, BL, ready, ch, dt); else spring(S.armed, ready ? 1 : 0, 14 / clamp(hv, 0.8, 1.8), 1, dt);
    spring(S.flinch, 0, 27 / B.Tn, 0.5, dt);
    var RC = S.recoil, SK = S.kit && ch.kind === 'biped' && KITS[S.kit].props.length ? holdOf(S, ch, KITS[S.kit].props[0]) : null; if (SK && SK.butt == null) SK = null;      // (how a gun for the shoulder is held)
    spring(S.back, SK || S.kit && KITS[S.kit].both ? -0.4 * S.aimUp * S.armed.x : 0, 24 / B.Tn, 1, dt);      // (the back takes a part of aiming high or low, so that the neck does not have to)
    var lean = S.lean.x + 0.55 * br + (RC ? RC.l.x : 0) + S.back.x, FL = clamp(S.flinch.x, -0.3, 1.2), bank = B.bank || 0, sway0 = B.sway0 || 0;       // a hard landing folds the body forward over the knees
    var u = [Math.sin(lean), Math.cos(lean), 0], f = [Math.cos(lean), -Math.sin(lean), 0];
    pose.lean = lean; pose.pack = clamp(S.pack.x, -0.06 * ch.L, 0.06 * ch.L);
    // turn a direction round the body's own long axis (u); a positive angle turns forward towards the right
    function twd(v, a) {
      var c = Math.cos(a), s = Math.sin(a), q = dot(u, v) * (1 - c);
      return [v[0] * c + (v[1] * u[2] - v[2] * u[1]) * s + u[0] * q, v[1] * c + (v[2] * u[0] - v[0] * u[2]) * s + u[1] * q, v[2] * c + (v[0] * u[1] - v[1] * u[0]) * s + u[2] * q];
    }
    function twp(p, c0, a) { return add(c0, twd(sub(p, c0), a)); }

    /* Where the weapon points. Up and down: a spring chases the aim point and recoil is added on top.
       Sideways: the upper body (torso, hull, head or turret) turns towards the point, as far as its limit
       allows; a point behind the body is out of reach and is let go. share: how much of the turn is taken. */
    function aimFrom(pivot, share) {
      var lim = m.yaw === undefined ? 1 : m.yaw, round = lim >= Math.PI;
      var want = m.type === 'held' ? -0.5 * Math.max(smooth(0.8, 2.2, S.idleT), clamp(inp.low || 0, 0, 1)) : 0.12 * (B.idle || 0) * idleNoise(S.t, B.P || 4, 6.0);
      var yw = round ? S.twist.x - wrapPi(S.twist.x) : 0;
      if (B.aim) {
        var dx = B.aim[0] - pivot[0], dz = B.aim[2] - pivot[2], y = Math.atan2(dz, dx), reach = 1;
        if (round) yw = S.twist.x + wrapPi(y - S.twist.x);
        else { reach = 1 - smooth(lim + 0.25, lim + 0.8, Math.abs(y)); yw = clamp(y, -lim, lim) * reach * share; }
        want = reach * Math.atan2(B.aim[1] - pivot[1], Math.max(Math.sqrt(dx * dx + dz * dz), 0.05 * ch.L));
      }
      S.aimUp = B.aim ? clamp(want, m.min, m.max) : 0;
      spring(S.aim, clamp(want, m.min, m.max), m.aimOmega / hv, 0.9 / clamp(Math.sqrt(hv), 1, 1.5), dt);
      spring(S.twist, yw, m.aimOmega * 0.7 / hv, 1 / clamp(Math.sqrt(hv), 1, 1.45), dt);
      return S.aim.x + S.rise.x;
    }

    if (ch.kind === 'biped') {
      var T = ch.torso, A = ch.arms, gp = B.gp, kit = heldKit(S, ch), e = S.armed.x, i, W0 = S.manner || PLAIN, LD = S.load && st.weight > 0 ? S.load : null, HD = null, roll = (LD ? LD.side : 0) - AC.side;
      var breath = 0.007 * ch.L * B.idle * Math.sin(TAU * S.t / B.P);
      var chest = [root[0] + u[0] * T.len, root[1] + u[1] * T.len + breath, root[2] - W0.chest * sway0 + bank * T.len + roll * T.len];
      var hl = lean * 0.35 + 0.5 * FL * S.flinchDir + (RC ? RC.n.x - 0.35 * RC.l.x : 0);
      var head = [chest[0] + Math.sin(hl) * (T.neck + T.headR * 0.7), chest[1] + Math.cos(hl) * (T.neck + T.headR * 0.7), chest[2] + bank * (T.neck + T.headR * 0.7) + 0.3 * roll * (T.neck + T.headR * 0.7)];
      // (from where the line of fire starts: in the shoulder, before the eye, or at the breast)
      var hy = -0.11, up = smooth(0, 0.9, S.aimK); if (SK) hy = lerp(SK.low, SK.y, up) - SK.butt; else if (kit && kit.both) hy = lerp(0.12, napeOf(ch).y + 0.98 * napeOf(ch).r + (ch.face || AIM.face)[1] - 0.012 - thing(ch, 'pistol').eye, up);
      var W = aimFrom(add(chest, add(mul(u, hy), mul(f, 0.10))), lerp(0.5, 1, e)) + st.bounce * 0.012 * gp.moving * Math.sin(2 * TAU * S.phase) + 0.25 * FL;
      // the turn of everything above the hips: sideways aim plus whatever the action adds
      var tws = S.twist.x + AC.tw + (RC ? RC.t.x : 0);
      /* A person on the move: the shoulders turn against the hips, with the arms (tg: positive, to the right). A weapon
         being aimed, or anything held in both hands, keeps them still. cr: the right arm's place in its swing (1: forward). */
      var hu = B.human, hb = S.habit, vn = S.varyNow, tg = 0, cr = 0, eh = kit && kit.props.length ? (kit.civil ? 0.3 : 1) * e : 0;
      S.aimK += ((B.aim || inp.fire && kit && !kit.melee ? 1 : 0) - S.aimK) * decay(12, dt);
      if (hu) {
        cr = Math.cos(TAU * (hu.psi - lerp(0.50, 0.38, gp.run))) * hu.dx;
        tg = -lerp(0.085, 0.26, gp.run) * W0.twist * (LD ? 1 - 0.25 * Math.min(LD.q, 1) : 1) * gp.moving * (1 + 0.2 * hb.turn + 0.2 * vn[5]) * (1 - eh * lerp(0.7, 1, S.aimK)) * (1 - 0.8 * (S.carry ? 1 : 0)) * (1 - S.guard.x) * cr;
        if (kit && kit.props[0] === 'trolley') tg = 0;      // its wheels are on the ground
        tws += tg;
      }
      // a gun held across a thick chest points ahead when the body is turned the other way (bulk, above); and as it is held to the right, a little less than that
      var bh = kit && kit.props.length ? holdOf(S, ch, kit.props[0]) : null, bt = 0, wq = 0; if (kit && kit.props.length && !kit.melee && (SK || S.aimK > 0.001)) {
        var by = bh ? bh.yaw : 0, tt = S.twist.x, sideways = bh ? bh.x * Math.sin(by) + bh.z * Math.cos(by) : 0, far = B.aim ? Math.sqrt(Math.pow(B.aim[0] - chest[0], 2) + Math.pow((B.aim[2] || 0) - chest[2], 2)) : 20, off = Math.atan2(sideways, Math.max(far, 0.6)); bt = by - off;
        for (i = 0; i < 3; i++) { var dv = twd([Math.cos(W + wq) * Math.cos(by), Math.sin(W + wq), -Math.cos(W + wq) * Math.sin(by)], tt + bt); bt -= wrapPi(Math.atan2(dv[2], dv[0]) + off - tt); wq += W - Math.asin(clamp(dv[1], -1, 1)); }      // (the back is not upright: turned about it, the muzzle also goes a little up or down and round)
        bt *= (SK ? lerp(0.4, 1, S.aimK) : S.aimK) * e; wq *= S.aimK * e; tws += bt;
      }

      // the action in progress: rs is how far through the reload of gun act.gun we are, q how far through any other
      var act = S.act, rs = -1, away = 0;      // away: how far the reload has taken the gun out of the aim
      if (act && act.name === 'reload' && act.n && kit) {
        var L1 = Math.sqrt(ch.L / 0.92), LD1 = thing(ch, kit.props[0]), lq; act.t += dt; rs = Math.min(act.t / act.dur, 1);
        lq = (act.t / L1 - LOAD.go) / LD1.each; if (act.k < act.n && !act.cut && lq >= act.k + LOAD.in) { act.k++; S.ammo[0]++; S.kick[0].v += 0.35; S.events.push({ type: 'loaded', gun: 0 }); }
        away = smooth(0, LOAD.go * L1, act.t) * (1 - smooth(act.end, act.dur, act.t));
        if (act.t >= act.dur) { if (act.empty && act.k > 0) S.cool = 1 / (LD1.rate || kit.rate); S.act = act = null; rs = -1; away = 0; }      // (the first round has to be brought up out of the tube)
      } else if (act && act.name === 'reload' && kit) {
        act.t += dt; rs = act.t / act.dur;
        var AD = thing(ch, kit.props[act.gun]);
        if (!act.done && rs >= AD.seat) { act.done = true; S.ammo[act.gun] = AD.rounds; S.kick[act.gun].v += 0.6; S.events.push({ type: 'loaded', gun: act.gun }); }
        if (rs >= 1) {
          act.queue.shift();
          if (act.queue.length) { act.gun = act.queue[0]; act.t = 0; act.done = false; act.dur = thing(ch, kit.props[act.gun]).reload * Math.sqrt(ch.L / 0.92); rs = 0; }
          else { S.act = act = null; rs = -1; }
        }
        if (rs >= 0) away = smooth(0, 0.12, rs) * (1 - smooth(0.84, 1, rs));
      }
      var an = act ? act.name : null, q = act ? Math.min(act.t / act.dur, 1) : 0;

      // eP: how far each prop is out of its holster; eH: how much each hand is on its weapon.
      // A throw takes the right hand away: the rifle is left to the other hand, a pistol goes back in its holster.
      var eP = [e, e], eH = [e, e], tk = 0, tk0; if (BL) eH[0] = smooth(0, AT_HILT, S.draw.q); if (BL && BL.two) eH[1] = S.draw.q < 1 ? 0 : 1;
      if (an === 'throw') { tk = smooth(0, 0.16, q) * (1 - smooth(0.82, 1, q)); eH[0] = e * (1 - tk); if (kit && kit.props[0] === 'pistol') eP[0] = eH[0]; }
      tk0 = tk; if (kit && kit.both) eH[1] = smooth(0.45, 1, eP[0]);      // the other hand meets it on its way up

      // a hand with nothing in it: where the elbow and the hand are, from where the shoulder is
      var swing = hu ? 0 : st.arm * 0.2 * gp.moving * legs[0].side * S.legs[0].fwd * (1 - 0.7 * e);
      function freeArm(s, sh) {
        var side = s === 0 ? 1 : -1;
        // nothing in the hand: the arm swings against the leg on its own side
        var th = -st.arm * (0.42 + 0.45 * gp.run) * gp.moving * S.legs[s].fwd + lean * 0.3 + 0.9 * S.airB - 0.6 * B.prep - 0.6 * FL * S.flinchDir;
        var el = 0.22 + 1.25 * gp.run + 0.35 * Math.max(0, th) + 0.3 * S.crouch + 0.4 * S.airB + 0.6 * Math.abs(FL);
        var ao = 0, ai = 0;
        if (hu) {
          /* A person's arms. They swing further back than forward; the elbow is more bent behind than in front; going
             forward the hand comes in towards the middle, going back the elbow goes out. ao: the upper arm out to the
             side, ai: the forearm in (radians). No two swings are quite alike (S.varyNow), nor the two arms (habit). */
          var ca2 = side > 0 ? cr : -cr, w1 = gp.moving, amp = st.arm * W0.arm * (1 + 0.18 * hb.arm + 0.12 * side * hb.armSide + 0.16 * vn[s + 2]);
          th = w1 * (amp * lerp(0.40, 0.86, gp.run) * ca2 - lerp(0.06, 0.17, gp.run)) + lean * lerp(0.3, 1, gp.run) + 0.9 * S.airB - 0.6 * B.prep - 0.6 * FL * S.flinchDir
            + 0.035 * B.idle * idleNoise(S.t, B.P, 7 + 2 * s);
          el = lerp(0.24 + w1 * (0.12 + 0.13 * ca2), 1.62 - 0.33 * ca2, gp.run) + (0.14 * hb.elbow + 0.10 * side * hb.elbowSide + 0.12 * vn[4]) * (0.4 + 0.6 * gp.run)
            + 0.3 * S.crouch + 0.4 * S.airB + 0.6 * Math.abs(FL) + 0.04 * B.idle * idleNoise(S.t, B.P, 8 + 2 * s) + W0.elbow;
          ao = lerp(0.13 + 0.04 * ca2 * w1, 0.31 - 0.12 * ca2, gp.run) + 0.06 * hb.out + W0.out; ai = lerp(0.02 + 0.10 * ca2 * w1, 0.44 + 0.36 * ca2, gp.run);
        }
        var eb = [sh[0] + Math.sin(th) * Math.cos(ao) * A.upper, sh[1] - Math.cos(th) * Math.cos(ao) * A.upper, sh[2] + side * (hu ? Math.sin(ao) * A.upper : 0.03)];
        var free = [eb[0] + Math.sin(th + el) * Math.cos(ai) * A.lower, eb[1] - Math.cos(th + el) * Math.cos(ai) * A.lower, eb[2] - side * Math.sin(ai) * A.lower];
        // a hand that hangs beside the hip stays outside it, however the body leans over it
        var zh = side > 0 ? Math.max(legs[s].hip[2], 0.5 * (legs[s].hip[2] + legs[s].knee[2])) : Math.min(legs[s].hip[2], 0.5 * (legs[s].hip[2] + legs[s].knee[2]));      // (the thigh goes out to the side in a side step)
        var zo = zh + side * (2 * (ch.thick || 0.06) + 0.03), wo = 1 - smooth(legs[s].hip[1] + 0.05, legs[s].hip[1] + 0.30, free[1]);
        if (side * (zo - free[2]) > 0) free[2] += wo * (zo - free[2]);
        if (side * (zo - 0.02 * side - eb[2]) > 0) eb[2] += wo * (zo - 0.02 * side - eb[2]);
        return { eb: eb, free: free };
      }
      var props = [], hold = [null, null], SG = [null, null], sp0 = null, SC = null;      // SC: the scabbard, and the left hand at it
      /* The sword in a blow. Its way is laid where he faces, and not where his shoulders have turned to by then (they are turned
         further below, all together: here it is turned back by as much). Between blows this only keeps in mind where it is. */
      function swung(w) {
        var tf = S.twist.x, y0 = chest[1], d1, n1, p1, t2, s2, K, k1 = Math.sqrt(ch.L / 0.92), kb = KITS[S.kit].blade, two = BL.two, Dw = thing(ch, kb), hx0 = two ? Dw.fore[0] - Dw.grip[0] : 0, jh = two ? smooth(FREE + 0.02, 0.97, S.draw.q) : 0, thick = ch.bulk ? Math.max(0, ch.bulk.front - 0.12) : 0, s0 = sub([0, 0, T.shoulderW], mul(u, 0.04)), ra = A.upper + A.lower, wb = S.ward.b.x, ke = 0, vw = null, meets = 0;
        // (a blow at something: the whole of it is tipped up or down, and turned that way)
        function rot(v) { var ct = Math.cos(act.tip), st1 = Math.sin(act.tip), c = Math.cos(tf), s = Math.sin(tf), x = v[0] * ct - v[1] * st1; return [x * c - v[2] * s, v[0] * st1 + v[1] * ct, x * s + v[2] * c]; }
        function cut(s) { var q = cutAt(K, s), p = [q.p[0] + thick, q.p[1], q.p[2]], l = len(p) || 1; return { p: rot(mul(p, 1 + act.far * smooth(0, K.lands, s) / l)), d: rot(q.d), n: rot(q.n) }; }
        // the hand no further from the shoulder than the arm is long, to which it comes gently; the shoulder goes with it a little (sg)
        function within1(p, much) { var pg = twd(p, -tws), rv = sub(pg, s0), rl = len(rv) || 1, sg = mul(rv, clamp(rl - 0.86 * ra, 0, 0.06) / rl * much), r9 = sub(rv, sg), l9 = len(r9) || 1, l8 = 0.93 * ra, l7 = 0.055 * ra; if (l9 > l8) pg = add(add(s0, sg), mul(r9, (l8 + l7 * (1 - Math.exp((l8 - l9) / l7))) / l9)); return { pg: pg, sg: sg }; }
        // the same for both hands (jh: how much the left one is on the hilt), one after the other till both reach
        function within2(p, d, much, r) {
          var pg = twd(p, -tws), dg = twd(d, -tws), sg = [null, null], l8 = 0.93 * ra, l7 = 0.055 * ra, i, m; for (m = 0; m < 4; m++) for (i = two && jh > 0 ? 1 : 0; i >= 0; i--) {
            var on = i ? jh : r == null ? 1 : r, s3 = sub([0, 0, i ? -T.shoulderW : T.shoulderW], mul(u, 0.04)), rv = sub(add(pg, mul(dg, i ? hx0 : 0)), s3), rl = len(rv) || 1, g3 = mul(rv, 0.06 * smooth(0.83 * ra, 0.83 * ra + 0.13, rl) / rl * much * on), r9 = sub(rv, g3), l9 = len(r9) || 1; sg[i] = g3;
            if (l9 > l8) pg = sub(pg, mul(r9, on * (l9 - l8 - l7 * (1 - Math.exp((l8 - l9) / l7))) / l9));
          }
          return { pg: pg, sg: sg };
        }
        // that blade in the body's frame, from the hilt to the point
        function edge(at, much) { var g = add(chest, twd((two && !K.one ? within2(add(at.p, [0, act.y - chest[1], 0]), at.d, much) : within1(add(at.p, [0, act.y - chest[1], 0]), much)).pg, tws)); return { a: add(g, mul(at.d, Dw.body - Dw.grip[0])), b: add(g, mul(at.d, Dw.len - Dw.grip[0])), g: g }; }
        d1 = twd(w.dir, tws); n1 = twd(w.up, tws); p1 = add(sub(twp(w.grip, chest, tws), chest), mul([-0.06, -0.03, 0.09], clamp(S.ward.a.x, 0, 1)));      // (the sword makes room for the shield)
        if (two) {
          /* The guard: where hands and blade are between blows. Running, the blade goes up beside the head; whoever has stood for a while and has not been told how to hold it lets it sink. */
          var GN = BL.guards, gd = GN[inp.stance] || GN.middle, eas = 0.5 * Math.max(smooth(0.8, 2.2, S.idleT), clamp(inp.low || 0, 0, 1)) * (B.aim ? 0 : 1) * (1 - smooth(0, 1, S.fought)), Go = function (g) { var d = mul(g.way, 1 / len(g.way)), n = cross(g.over, d); return { p: [g.hand[0] + thick, g.hand[1], g.hand[2]], d: d, n: mul(n, 1 / len(n)) }; };
          var G0 = Go(gd), mixG = function (a, b, t) { var q = turnTo(a.d, a.n, b.d, b.n, t); return { p: lerp3(a.p, b.p, t), d: q[0], n: q[1] }; }, br0 = 0.02 * B.idle * Math.sin(TAU * S.t / B.P);
          if (!inp.stance && eas > 0) G0 = mixG(G0, Go(GN.low), eas); if (gd !== GN.beside && gp.run * gp.moving > 0) G0 = mixG(G0, Go(GN.beside), clamp(gp.run * gp.moving, 0, 1) * (1 - 0.7 * S.aimK));
          S.bl.hold = S.bl.hold ? mixG(S.bl.hold, G0, decay(9 / k1, dt)) : G0; var Gh = S.bl.hold, ct2 = Math.cos(tf), st2 = Math.sin(tf), yaw2 = function (v) { return [v[0] * ct2 - v[2] * st2, v[1], v[0] * st2 + v[2] * ct2]; }, up2 = [-Gh.d[1], Gh.d[0], 0];
          p1 = yaw2(add(Gh.p, HD ? [within(HD.o[0], 0.07), within(HD.o[1], 0.09), within(HD.o[2], 0.07)] : [0, 0, 0])); d1 = yaw2(towards(Gh.d, add(Gh.d, mul(up2, br0)), 1)); n1 = yaw2(Gh.n); n1 = sub(n1, mul(d1, dot(n1, d1))); n1 = mul(n1, 1 / len(n1));
        }
        /* Drawing it, and putting it away: the same way back. As long as the point is in the scabbard, the blade lies on the line from the hand to the scabbard's mouth, and the
           scabbard with it; the left hand draws that back. */
        var dq = S.draw.q, Qs = BL.sheath, home = homeOf(BL, Dw, root, u, f, [0, 0, 1], hipWide(ch)), hm = sub(home.m, chest), ax2 = function (v) { return [v[0] * f[0] + v[1] * u[0], v[0] * f[1] + v[1] * u[1], v[2]]; }, x3 = smooth(AT_HILT, FREE, dq), iaid = an === 'swing' && act.kind === 'draw'; x3 = lerp(x3 * x3, x3, 0.4); if (iaid && act.T >= cutOf(act).wind) x3 = 1;
        var pull = Qs.pull * k1 * (dq < FREE || iaid && dq <= FREE ? x3 : 1 - smooth(FREE + 0.03, 0.9, dq)), mo = add(hm, mul(home.d, pull)), ds = home.d, ns = home.n, tipd = Dw.len - Dw.grip[0], DR = null;
        if (dq < 1) {
          var h0 = sub(hm, mul(home.d, Dw.body - Dw.grip[0])), h1 = add(add(hm, mul(home.d, Qs.pull * k1)), mul(ax2(Qs.out), 0.97 * tipd / len(Qs.out))), at3 = lerp3(h0, h1, x3), hq3 = smooth(0.80 * AT_HILT, 1.35 * AT_HILT, dq), wq3 = within2(at3, home.d, hq3, hq3), n3 = lerp3(home.n, ax2(Qs.roll), x3), d3; at3 = twd(wq3.pg, tws); d3 = sub(mo, at3); d3 = mul(d3, 1 / (len(d3) || 1)); n3 = sub(n3, mul(d3, dot(n3, d3))); n3 = mul(n3, 1 / (len(n3) || 1));
          DR = { p: at3, d: d3, n: n3, sg: wq3.sg }; if (dq <= FREE) { ds = d3; ns = n3; } else { var bk3 = turnTo(d3, n3, home.d, home.n, smooth(FREE, 0.92, dq)); ds = bk3[0]; ns = bk3[1]; }
          if (dq < FREE) { p1 = at3; d1 = d3; n1 = n3; } else if (!iaid) { var x4 = smooth(FREE, 1, dq), t4 = turnTo(d3, n3, d1, n1, x4); if (Qs.via) { var vd = mul(ax2(Qs.via.way), 1 / len(Qs.via.way)), vn = cross(ax2(Qs.via.over), vd), v5, v6; vn = mul(vn, 1 / len(vn)); v5 = turnTo(d3, n3, vd, vn, x4); v6 = turnTo(vd, vn, d1, n1, x4); t4 = turnTo(v5[0], v5[1], v6[0], v6[1], x4); } p1 = add(lerp3(at3, p1, x4), [0.05 * Math.sin(Math.PI * x4), 0, 0]); d1 = t4[0]; n1 = t4[1]; }
        }
        if (an === 'swing') {
          K = cutOf(act); t2 = act.T; var co = course(act), sweet = K.way ? Dw.len - Dw.grip[0] - 0.05 : Dw.body + 0.72 * (Dw.len - Dw.body) - Dw.grip[0], a9 = cutAt(K, K.lands), gone = function (l, c) { return T.len * Math.sin(l + 0.42 * c); }, gone9 = [gone(K.lean[1], K.deep) - gone(S.blL, S.blC[0]), 0, T.len * (Math.sin(S.blC[1]) - Math.sin(K.side)) - 0.5 * (0.15 * K.side * act.keep + S.blC[2]) * k1], v9 =      // (gone9: where his chest will have gone by then, over his hips)
            add([a9.p[0] + thick, a9.p[1], a9.p[2]], mul(a9.d, sweet));
          if (act.target) {
            // what it takes to get there: how much of a step, how far up or down and round, and what the arm makes up for
            if (t2 < K.wind) {
              var tv = sub(sub(B.toL(act.target), chest), gone9), hx = Math.sqrt(v9[0] * v9[0] + v9[1] * v9[1]), si = clamp(tv[1] / len(v9), -0.8, 0.62), tip = clamp(Math.asin(clamp(len(v9) * si / hx, -1, 1)) - Math.atan2(v9[1], v9[0]), -0.8, 0.5), v8 = [v9[0] * Math.cos(tip) - v9[1] * Math.sin(tip), 0, v9[2]], vf = S.v * Math.cos(inp.dir || 0) + S.mv[0] * Math.cos(S.h) + S.mv[1] * Math.sin(S.h);
              var on9 = act.on * act.keep, near9 = Math.max(tv[0] - (on9 - S.blX) * k1, 0.2), yw9 = clamp(wrapPi(Math.atan2(tv[2], near9) - Math.atan2(v8[2], v8[0])), -0.9, 0.9), need = (Math.sqrt(tv[0] * tv[0] + tv[2] * tv[2]) - len(v8) - vf * (co.hit - t2) * act.per) / k1 + S.blX, go9 = clamp(need / act.keep, -0.06, 0.52), kq9 = act.due ? decay(14, dt) : 1;
              act.on += (go9 - act.on) * kq9; act.step = K.foot + 1.1 * (act.on - K.on); act.far += (clamp((need - go9 * act.keep) * k1, -0.14, 0.05) - act.far) * kq9; act.tip += (tip - act.tip) * kq9; act.yaw += (yw9 - act.yaw) * (act.due ? kq9 : 0.2);
            }
            tf = act.yaw;
          }
          if (t2 < K.wind) act.y = chest[1];
          ke = lerp(act.k0, 1, smooth(0, 0.20, t2)) * (1 - smooth(co.c + 0.1, co.e, t2));
          var sn = cutTo(act, t2), hs9 = act.per * K.cut, near = inp.near;
          if (near && near.length && !act.stop && sn > act.s) {
            // does it meet something on the way from where it was? Looked for in small steps, and then closer
            var rods = near.map(function (q) { return { a: B.toL(q.a), b: B.toL(q.b), r: q.r + 0.012 }; }), e0 = edge(cut(act.s), ke), was = rods.map(function (q) { return gapOf(e0.a, e0.b, q.a, q.b).d - q.r; }), N9 = Math.max(1, Math.ceil((sn - act.s) / 0.012)), i9, j9, lo9 = act.s, met = null;
            for (i9 = 1; i9 <= N9 && !met; i9++) {
              var s9 = act.s + (sn - act.s) * i9 / N9, e9 = edge(cut(s9), ke);
              for (j9 = 0; j9 < rods.length; j9++) {
                if (act.through.indexOf(j9) >= 0) continue; var g9 = gapOf(e9.a, e9.b, rods[j9].a, rods[j9].b).d - rods[j9].r;
                if (g9 < 0 && (g9 < was[j9] - 1e-9 || K.way && s9 > 0.25 && near[j9].what === 'sword' && near[j9].r > 0.026)) {      // (a thrust along a blade that is there to meet it is met by it)
                  var l0 = lo9, l1 = s9, b9; for (b9 = 0; b9 < 6; b9++) { var lm = 0.5 * (l0 + l1), em = edge(cut(lm), ke); if (gapOf(em.a, em.b, rods[j9].a, rods[j9].b).d < rods[j9].r) l1 = lm; else l0 = lm; } if (!met || l1 < met.s) met = { s: l1, j: j9 }; }
                was[j9] = g9;
              }
              lo9 = s9;
            }
            if (met) {
              var qm = near[met.j], e2 = edge(cut(met.s), ke), e1 = edge(cut(Math.max(met.s - 0.01, 0)), ke), gm = gapOf(e2.a, e2.b, rods[met.j].a, rods[met.j].b), pm = add(e2.a, mul(sub(e2.b, e2.a), gm.s)), po = add(e1.a, mul(sub(e1.b, e1.a), gm.s)), vm = sub(pm, po), vl = len(vm) || 1, arm = len(sub(pm, e2.g)), give9 = qm.give != null ? qm.give : GIVE[qm.what] != null ? GIVE[qm.what] : BITE, speed = vl / (0.01 * hs9);
              // (as heavy as the sword is there, turned about the hand, and what comes along of the arm)
              var o0 = B.toW(pm), o1 = B.toW(add(pm, mul(vm, 1 / vl))), heavy = K.way ? Dw.mass + 2 : clamp(swinging(ch, S, 0, kb) / (arm * arm), 0.1, 3) + 0.6;
              S.events.push({ type: 'met', kind: act.kind, what: qm.what || '', who: qm.who, at: o0, dir: sub(o1, o0), speed: speed, push: heavy * speed, give: give9 });
              if (give9 < 1) { act.stop = { T: K.wind + met.s * K.cut, s: met.s, give: give9, x: S.blX, l: gone(S.blL, S.blC[0]) }; co = course(act); sn = cutTo(act, t2); } else act.through.push(met.j);
            }
          }
          act.s = Math.max(act.s, sn); var at = cut(sn); if (act.stop) at.p = sub(at.p, [(S.blX - act.stop.x) * k1 + gone(S.blL, S.blC[0]) - act.stop.l, 0, 0]);      // (the body goes on a little; the hand does not)
          if (iaid && t2 < co.c) { var s5 = smooth(0, 0.30, sn), w5 = turnTo(DR.d, DR.n, at.d, at.n, s5); y0 = lerp(chest[1], act.y, s5); if (t2 >= K.wind) { p1 = lerp3(DR.p, at.p, s5); d1 = w5[0]; n1 = w5[1]; } }
          else if (t2 < K.wind) { if (!act.from) act.from = { p: p1, d: d1, n: n1 }; s2 = smooth(0, K.wind, t2); var F0 = act.from, w1 = turnTo(F0.d, F0.n, at.d, at.n, s2); p1 = lerp3(F0.p, at.p, s2); if (K.bow) p1[0] += K.bow * Math.sin(Math.PI * s2); d1 = w1[0]; n1 = w1[1]; }
          else if (t2 < co.c) { p1 = at.p; d1 = at.d; n1 = at.n; y0 = act.y; }
          else { s2 = smooth(co.c, co.e, t2); var held = two && !!act.stop, w2 = turnTo(at.d, at.n, d1, n1, held ? s2 * s2 : s2); p1 = lerp3(at.p, p1, s2); if (held) p1[0] -= 1.2 * Math.max(S.blX, 0) * k1 * s2; d1 = w2[0]; n1 = w2[1]; y0 = lerp(act.y, chest[1], s2); }      // (what stopped it is still there: the hands come back before the body does)
          if (t2 < co.hit && !act.stop) {      // for whoever wants to meet it
            var a8 = cut(Math.max(K.lands - 0.03, 0)), a7 = cut(K.lands), on7 = add(gone9, [(act.on * act.keep - S.blX) * k1, 0, 0]), q7 = add(add(chest, add(a7.p, mul(a7.d, sweet))), on7), q8 = add(add(chest, add(a8.p, mul(a8.d, sweet))), on7), o7 = B.toW(q7), l7 = len(sub(q7, q8)) || 1;
            act.due = { at: o7, dir: mul(sub(o7, B.toW(q8)), 1 / l7), blade: sub(B.toW(add(q7, a7.d)), o7), t: (co.hit - t2) * act.per };
          } else act.due = null;
          p1 = add(p1, [0, y0 - chest[1], 0]);
        }
        if (wb > 0.002) {
          /* Across the way of the other blade, before it gets there: at right angles to it and to the way it comes, its point up, or down where the blow goes low, or against one from above to the left; met
             with the strong part near the hilt, its edge towards it. */
          var W1 = S.ward, P1 = W1.at, lv = 0.16, o2 = B.toL(P1.at), v2 = sub(B.toL(add(P1.at, P1.dir)), o2), b2 = P1.blade ? sub(B.toL(add(P1.at, P1.blade)), o2) : [-1, 0, 0], c9, d2, dl; vw = v2; if (two) {      // (there is no shield: it is met before it comes to a shoulder, and where his hands can be, which is further up that blade)
            if (b2[0] < -0.3 && v2[0] > -0.7) o2 = add(o2, mul(b2, clamp((o2[0] - chest[0] - 0.36 - thick) / -b2[0], -0.55, 0)));
            lv = Math.min(v2[2] > 0.1 || v2[2] < -0.1 ? (0.30 + (o2[2] - chest[2]) * (v2[2] > 0 ? 1 : -1)) / Math.abs(v2[2]) : 9, v2[1] < -0.1 ? (0.16 - o2[1] + chest[1]) / -v2[1] : 9); lv = clamp(lv, 0.24, 0.42);
          }
          c9 = sub(sub(o2, mul(v2, lv)), chest); d2 = cross(v2, b2); dl = len(d2); d2 = dl > 0.25 ? mul(d2, 1 / dl) : [0.2, 0.98, 0]; if (Math.abs(d2[1]) > 0.35 ? d2[1] < 0 !== c9[1] < -0.38 : d2[2] > 0) d2 = mul(d2, -1);      // (low down: its point down)
          if (two) {      // (the point up or hanging down, whichever way both hands reach it better; and that is not changed under way)
            if (!W1.sword) { var gA = sub(c9, mul(d2, 0.30)), gB = add(c9, mul(d2, 0.30)), far2 = function (g, d) { return Math.max(len(sub(g, [0, 0, T.shoulderW])), len(sub(add(g, mul(d, hx0)), [0, 0, -T.shoulderW]))); }; W1.hang = v2[0] > -0.6 && far2(gB, mul(d2, -1)) < far2(gA, d2) - 0.04; W1.up = d2; }
            if (dot(d2, W1.up) < 0) d2 = mul(d2, -1); W1.up = d2; if (W1.hang) d2 = mul(d2, -1);
          }
          d2 = towards(d2, W1.hang && two ? [1, -0.3, 0] : [1, 0.3, 0], 0.18); var n2 = sub(v2, mul(d2, dot(v2, d2))), g2, r2, sl = 0.30; if (two && v2[0] < -0.4) { lv = lerp(lv, clamp((0.28 + thick + 0.30 * d2[0] + chest[0] - o2[0]) / -v2[0], 0.24, 0.62), smooth(0.4, 0.8, -v2[0])); c9 = sub(sub(o2, mul(v2, lv)), chest); }      // (a thrust is met further out, where the hands can be)
          g2 = sub(c9, mul(d2, sl)); while (two && sl > 0.12 && len(sub(g2, [0, 0, T.shoulderW])) > 0.93 * ra) { sl -= 0.03; g2 = sub(c9, mul(d2, sl)); } n2 = mul(n2, 1 / (len(n2) || 1)); g2[0] = Math.max(g2[0], 0.26 + thick); r2 = sub(g2, [0, 0, T.shoulderW]); if (len(r2) > 0.95 * ra) g2 = add([0, 0, T.shoulderW], mul(r2, 0.95 * ra / len(r2)));
          if (!W1.sword) W1.sword = { p: g2, d: d2, n: n2 }; else { var kw2 = decay(16, dt), t9 = turnTo(W1.sword.d, W1.sword.n, d2, n2, kw2); W1.sword = { p: lerp3(W1.sword.p, g2, kw2), d: t9[0], n: t9[1] }; }
          meets = clamp(wb, 0, 1); var x2 = meets, t8 = turnTo(d1, n1, W1.sword.d, W1.sword.n, x2); p1 = lerp3(p1, W1.sword.p, x2); d1 = t8[0]; n1 = t8[1];
        } else S.ward.sword = null;
        var jb = S.ward.jb; if (Math.abs(jb[0].x) + Math.abs(jb[1].x) + Math.abs(jb[2].x) > 1e-5) p1 = add(p1, [jb[0].x, jb[1].x, jb[2].x]);
        if (an === 'swing' || wb > 0.002) {
          var wn = two ? within2(p1, d1, 1) : within1(p1, Math.max(ke, wb > 0.002 ? clamp(wb, 0, 1) : 0)), pol = an === 'swing' ? act.k0 > 0 ? lerp3(act.pole, K.pole, smooth(0, 0.20, t2)) : K.pole.slice() : null; SG = two ? wn.sg : [wn.sg, null];
          var pw = two && vw ? [vw[0] - 0.1, vw[1] - 0.4, vw[2]] : [-0.2, -0.7, 0.9], pl9 = pol && [pol[0], pol[1], -pol[2]];      // (with both hands on the hilt the elbows are behind the blade, seen from where the blow comes)
          if (wb > 0.002) { pol = pol ? lerp3(pol, pw, clamp(wb, 0, 1)) : pw; ke = Math.max(ke, clamp(wb, 0, 1)); pl9 = pl9 ? lerp3(pl9, pw, clamp(wb, 0, 1)) : pw; } sp0 = { k: S.blK = ke, pole: S.blP = pol, left: pl9 };
          w = propBy(kb, add(chest, wn.pg), twd(d1, -tws), twd(n1, -tws), ch);
        } else if (dq < FREE) { SG = dq > 0 ? DR.sg : [null, null]; w = propBy(kb, add(chest, twd(p1, -tws)), twd(d1, -tws), twd(n1, -tws), ch); }
        else if (two) { var wh = within2(p1, d1, 1); SG = wh.sg; w = propBy(kb, add(chest, wh.pg), twd(d1, -tws), twd(n1, -tws), ch); }
        else if (jb[0].x || jb[1].x || jb[2].x || S.ward.a.x > 1e-4 || dq < 1) w = propBy(kb, add(chest, twd(p1, -tws)), twd(d1, -tws), twd(n1, -tws), ch);
        // the scabbard, and the left hand that holds it at its mouth and goes from there to the hilt
        SC = { o: add(chest, mo), dir: ds, up: ns, k: Qs.hold ? dq < 1 ? smooth(0, 0.18, dq) : 0 : 0, j: jh, hand: add(add(chest, mo), mul(ds, 0.03)) };
        S.blade = { p: p1, d: d1, n: n1 }; if (meets > 0) w.meets = meets; return w;
      }
      /* The shield against a blow: its middle goes to where the blow would pass a little before it gets there, as far as the arm lets it, and it turns to face it. */
      function warded(w) {
        var W1 = S.ward, x, ja = W1.ja, off = [ja[0].x, ja[1].x, ja[2].x], d = w.dir, n = w.up;
        spring(W1.free, an === 'swing' && !(act.T > course(act).c + 0.2) ? 0 : 1, 20, 1, dt); x = W1.a.x * W1.free.x;      // (not while his own arm is in the way)
        if (x > 0.002) {
          var P1 = W1.at, o2 = B.toL(P1.at), v2 = sub(B.toL(add(P1.at, P1.dir)), o2), go = sub(twd(sub(sub(o2, mul(v2, 0.20)), chest), -tws), sub(w.body, chest)), n2 = towards(n, twd(v2, -tws), 0.5); go[1] -= clamp(go[1], -0.15, 0.15); go[2] -= clamp(go[2], -0.05, 0.05); go = [clamp(go[0], -0.04, 0.14), clamp(go[1], -0.36, 0.24), clamp(go[2], -0.24, 0.16)];
          n2 = sub(n2, mul(d, 0.7 * dot(n2, d))); var d2 = sub(d, mul(n2, dot(d, n2) / (dot(n2, n2) || 1))); d2 = mul(d2, 1 / (len(d2) || 1)); n2 = mul(n2, 1 / (len(n2) || 1));
          if (!W1.shield) W1.shield = { o: go, d: d2, n: n2 }; else { var q9 = decay(16, dt), t9 = turnTo(W1.shield.d, W1.shield.n, d2, n2, q9); W1.shield = { o: lerp3(W1.shield.o, go, q9), d: t9[0], n: t9[1] }; }
          var x2 = clamp(x, 0, 1), t8 = turnTo(d, n, W1.shield.d, W1.shield.n, x2); off = add(off, mul(W1.shield.o, x2)); d = t8[0]; n = t8[1];
        } else { W1.shield = null; if (Math.abs(off[0]) + Math.abs(off[1]) + Math.abs(off[2]) < 1e-5) return w; }
        var gs = add(w.grip, off), s1 = add(chest, sub([0, 0, -T.shoulderW], mul(u, 0.04))), r1 = sub(gs, s1), l1 = len(r1), l8 = 0.88 * (A.upper + A.lower), l7 = 0.07 * (A.upper + A.lower); if (l1 > l8) gs = add(s1, mul(r1, (l8 + l7 * (1 - Math.exp((l8 - l1) / l7))) / l1));      // (no further than the arm is long)
        return propBy('shield', gs, d, n, ch);
      }
      // a tool in the hand or at work (js/tools.js): that is laid where his shoulders are in the end, and turned back here by as much as everything will be turned further below
      function tooled() {
        var t0 = mul(u, -0.04), X = { chest: chest, u: u, f: twd(f, tws), side: twd([0, 0, 1], tws), sh: [add(add(chest, t0), twd([0, 0, T.shoulderW], tws)), add(add(chest, t0), twd([0, 0, -T.shoulderW], tws))], over: inp.stance === 'shoulder',
          free: twp(freeArm(0, add(add(chest, t0), [0, 0, T.shoulderW])).free, chest, tws), turn: turnTo, by: function (kind, o, d, n) { var D = thing(ch, kind); return propBy(kind, add(o, add(mul(d, D.grip[0]), mul(n, D.grip[1]))), d, n, ch); },
          stow: function (kind) { var p = stowPlace(kind, 0, root, u, f, chest[2]); return propAt(kind, p.o, p.th, p.z, p.yaw, 0, ch, p.roll); } };
        var H = api.tools.held(S, ch, X, B, act, eP[0], dt), w = H.w; PROP_PTS.forEach(function (q) { if (w[q]) w[q] = twp(w[q], chest, -tws); }); w.dir = twd(w.dir, -tws); w.up = twd(w.up, -tws); w.stow = 1 - eP[0]; eH[1] = H.two * eP[0]; return H;
      }
      // a fore-end is worked between shots: back, which throws the empty case out, and forward again
      var P0 = kit && kit.props.length ? thing(ch, kit.props[0]) : null, wk = 0;
      if (P0 && P0.pump && S.cool > 0 && an !== 'reload' && e > 0.5) {
        var pT = 1 / (P0.rate || kit.rate), pt = pT - S.cool, pk = Math.min(1, pT / 0.50); wk = pumped(pt, pT);
        if (pt >= PUMP.back * pk && pt - dt < PUMP.back * pk) { S.events.push({ type: 'pump', gun: 0, way: 0, spent: !!S.spent }); S.spent = false; } if (pt >= PUMP.home * pk && pt - dt < PUMP.home * pk) S.events.push({ type: 'pump', gun: 0, way: 1 });
      }
      up *= 1 - (SK && act && act.n ? 0.75 * away : 0.35 * away);
      // what is in the hands is behind when they move off, and goes on when they stop
      if (LD && kit && kit.props.length && S.mode === 'ground') HD = holdOn(S, ch, st, dt, B.toW(chest), S.h + S.twist.x, heft(ch, S, 0, kit.props[0]), kit.civil ? 0 : S.aimK);
      var TL = null; if (kit) for (i = 0; i < kit.props.length; i++) {
        if (kit.tool && api.tools) { TL = tooled(); props.push(TL.w); continue; }
        var kind = kit.props[i], rel = an === 'reload' && act.gun === i ? rs : -1, Wi = W + wq, place, slide = 0;
        if ((kind === 'rifle' || kind === 'shotgun' || kind === 'launcher') && rel >= 0) Wi = act.n ? lerp(Wi, -0.12, 0.85 * away) : Wi - 0.32 * away;          // muzzle dips while the hand is away
        if (wk) Wi -= 0.02 * wk;
        if (kind === 'rifle' || kind === 'shotgun' || kind === 'launcher') Wi -= 0.45 * tk;
        if ((kind === 'chaingun' || kind === 'sidegun' || kind === 'flamer') && rel >= 0) Wi -= 0.5 * smooth(0, 0.15, rel) * (1 - smooth(0.8, 1, rel));          // a new belt: the muzzle goes down while it is fed in
        if (HD && kind !== 'trolley' && kind !== 'case') Wi += within(HD.r[0], 0.12);
        place = readyPlace(kind, i, chest, u, f, Wi, S.kick[i].x, ch, kit.both, i ? holdOf(S, ch, kind) : bh, up, act && act.n ? LOAD.tilt * away : 0);
        if (HD && kind !== 'trolley') { place.o = [place.o[0] + Math.max(within(HD.o[0], 0.07), ch.bulk ? -0.01 : -0.05), place.o[1] + within(HD.o[1], 0.09)]; place.z += within(HD.o[2], 0.07); if (kind !== 'case') place.yaw = (place.yaw || 0) - within(HD.r[1], 0.12); }
        if (RC && RC.t.x) place.yaw = (place.yaw || 0) + 0.75 * RC.t.x * e;      // (the shoulders are turned; what he aims stays on what he aims at, or nearly)
        if (kind === 'case' || kind === 'trolley') place.z = Math.max(place.z, legs[0].hip[2] + 2 * ch.thick + 0.05, ch.bulk ? chest[2] + ch.bulk.side : -1);      // what hangs from the hand hangs outside the hip, however the body leans
        if (kit.both && rel >= 0) place = mixPlace(place, { o: [chest[0] + 0.30 * f[0] - 0.03 * u[0], chest[1] + 0.30 * f[1] - 0.03 * u[1]], th: Wi + 0.45, z: chest[2] + 0.06 }, smooth(0, 0.14, rel) * (1 - smooth(0.82, 1, rel)));      // brought near, the muzzle up, while the other hand is away
        else if (kind === 'pistol' && rel >= 0) {
          // one-handed: the pistol comes down to the belt, the magazine drops into the holder and a fresh one is pushed home
          place = mixPlace(place, beltPlace(i, root, u, f), smooth(0, 0.3, rel) * (1 - smooth(0.66, 1, rel)));
          slide = 0.10 * (smooth(0.30, 0.42, rel) - smooth(0.48, 0.60, rel));
        }
        if (kind === 'case') {
          // it swings a little with the arm that holds it, against the leg on that side
          var cs = -0.09 * st.arm * gp.moving * S.legs[0].fwd;
          place.o = [place.o[0] + cs, place.o[1] + 0.8 * cs * cs]; place.th = 0.5 * cs;
        }
        if (kind === 'trolley') {
          // the hand stays where it is; the axle is put on the ground behind, wherever the ground is there
          var PT = PROPS.trolley, hx = place.o[0] + PT.len * Math.cos(place.th), hy = place.o[1] + PT.len * Math.sin(place.th);
          for (var pass = 0; pass < 2; pass++) {             // twice: where the axle comes to rest depends on how high the ground is there
            var gw = B.terrain(place.o[0], place.z);
            if (gw > hy - 1.3 * PT.len) {
              var tt = Math.asin(clamp((hy - gw - PT.wheel) / PT.len, 0.12, 0.97));
              place = { o: [hx - PT.len * Math.cos(tt), hy - PT.len * Math.sin(tt)], th: tt, z: place.z };
            }
          }
        }
        if (kind === 'shield') {
          // blocking brings the shield up and across in front of the face and chest; a blow with the sword makes it move aside
          var bk2 = clamp(S.block.x, 0, 1), rm = [0, 0, 0]; if (an === 'swing') { var K6 = cutOf(act), c6 = course(act).c; rm = S.blR = mul(lerp3(mul(act.rm, 1 - smooth(0, 0.8 * K6.wind, act.T)), K6.low && act.tip < 0 ? lerp3(K6.room, K6.low, Math.min(1, -act.tip / 0.7)) : K6.room, smooth(K6.room[3], K6.room[4], act.T)), 1 - smooth(c6 + 0.12, c6 + K6.back, act.T)); }
          place.o = [place.o[0] + f[0] * (0.08 * bk2 + rm[0]) + u[0] * (0.20 * bk2 + rm[1]), place.o[1] + f[1] * (0.08 * bk2 + rm[0]) + u[1] * (0.20 * bk2 + rm[1])];
          place.z = lerp(place.z, chest[2] - 0.04, bk2) + rm[2];
        }
        if (!BLADES[kind]) place = mixPlace(stowPlace(kind, i, root, u, f, chest[2]), place, eP[i]);
        var w = propAt(kind, place.o, place.th, place.z, place.yaw, bh && i === 0 ? bh.fore : 0, ch, place.roll);
        if (BLADES[kind]) w = swung(w);
        if (kind === 'shield') w = warded(w);
        if (kind === 'shield' && an === 'swing') for (var q4 = 0, kt = -0.55 * AC.tw; q4 <= PROP_PTS.length; q4++) { if (q4 === PROP_PTS.length) { w.dir = twd(w.dir, kt); w.up = twd(w.up, kt); } else if (w[PROP_PTS[q4]]) w[PROP_PTS[q4]] = twp(w[PROP_PTS[q4]], chest, kt); }      // (it stays before him, whichever way his shoulders turn)
        w.flash = S.flash[i]; w.stow = 1 - eP[i]; if (thing(ch, kind).bores) w.bore = S.shot[i];
        if (kit.both) w.fore = add(lerp3(w.grip, w.gripLow, 0.35), mul(w.dir, 0.02));      // where the other hand lies round the first
        if (slide) { w.magA = [w.magA[0] - w.up[0] * slide, w.magA[1] - w.up[1] * slide, w.magA[2]]; w.magB = [w.magB[0] - w.up[0] * slide, w.magB[1] - w.up[1] * slide, w.magB[2]]; }
        if (!(S.ammo[i] > 0)) unload(w, ch);
        props.push(w);
      }
      // hands: the right hand holds prop 0; the left holds prop 1, or the foregrip of a two-handed prop
      if (props.length) { hold[0] = props[0].grip; hold[1] = props.length > 1 ? props[1].grip : props[0].fore; }
      // the right shoulder comes up and round the butt, the left one goes with its hand, and up with it
      var su = SK ? up * e * (1 - tk0) : 0, sf = SK ? lerp(0.4, 1, up) * e * (1 - tk0) : 0, give = [add(mul(f, AIM.on * sf), mul(u, AIM.up * su)), add(mul(f, AIM.on * sf), mul(u, 0.13 * Math.max(0, Math.sin(W + lean)) * su))]; give[0][2] = -AIM.inw * sf; give[1][2] = 0.02 * sf;
      // a gun longer in the front than his arms are: the other hand takes it nearer, as far out as it reaches
      if (props.length === 1 && hold[1]) {
        var s1 = [chest[0] - 0.04 * u[0] + give[1][0], chest[1] - 0.04 * u[1] + give[1][1], chest[2] - T.shoulderW + give[1][2]], hr1 = sub(hold[1], s1), hf = props[0].dir, hb0 = dot(hr1, hf), hc = dot(hr1, hr1) - Math.pow(0.985 * (A.upper + A.lower), 2), hd2 = hb0 * hb0 - hc;
        if (hc > 0 && hb0 > 0 && !TL) { var hs = hb0 - Math.sqrt(Math.max(hd2, 0)); hold[1] = sub(hold[1], mul(hf, Math.min(hs, 0.6 * Math.max(dot(sub(hold[1], hold[0]), hf), 0)))); }
      }
      // the fore-end goes back and forward, and the hand with it
      if (wk && hold[1]) { props[0].work = P0.pump * wk; hold[1] = sub(hold[1], mul(props[0].dir, props[0].work)); props[0].fore = hold[1]; }
      if (an === 'reload' && act.n && props.length) {
        /* Round by round. The way of the hand is from live points, so it works on the move; wherever it is when it is wanted back, it goes from there. */
        var wl = props[0], fo = hold[1], pch = [root[0] + 0.10 * u[0] + 0.13 * f[0], root[1] + 0.10 * u[1] + 0.13 * f[1], root[2] - 0.17], prt = add(lerp3(wl.magA, wl.magB, 0.5), mul(wl.up, -0.02)), blw = add(prt, add(mul(wl.up, -0.055), mul(wl.dir, -0.02))), lt = act.t / L1 - LOAD.go, lp, lx, inh = false;
        if (act.t >= act.end) lp = act.last ? lerp3(fromC(act.last), fo, smooth(act.end, act.dur, act.t)) : fo;
        else if (lt < 0) lp = lerp3(fo, pch, smooth(-LOAD.go, 0, lt));
        else {
          lx = lt / P0.each - Math.floor(lt / P0.each); inh = lx > LOAD.take && lx < LOAD.in;
          lp = lx < LOAD.take ? add(pch, [0, -0.03 * Math.sin(Math.PI * lx / LOAD.take), 0]) : lx < LOAD.at ? lerp3(pch, blw, smooth(LOAD.take, LOAD.at, lx)) : lx < LOAD.in ? lerp3(blw, prt, smooth(LOAD.at, LOAD.in, lx)) : lerp3(prt, pch, smooth(LOAD.in, 1, lx));
        }
        if (act.t < act.end) act.last = toC(lp); hold[1] = lp;
        if (inh) { var lk = smooth(LOAD.take, 0.8 * LOAD.at, lx), ld = lerp3(mul(f, 1), wl.dir, lk), ll = len(ld) || 1; ld = mul(ld, 1 / ll); wl.load = 1; wl.magB = add(lp, mul(wl.up, 0.022)); wl.magA = add(wl.magB, mul(ld, 0.055)); }
      } else if (an === 'reload' && act.gun === 0 && props.length && (props[0].kind === 'rifle' || props[0].kind === 'shotgun' || props[0].kind === 'launcher' || kit.both)) {
        // reloading the rifle: the off hand leaves the foregrip, takes the magazine to the pouch on the hip, comes back
        // with a fresh one, seats it and returns. Every waypoint is a live point, so it works on the move.
        var w0 = props[0], nn = w0.up, seat = w0.magB, mlen = kit.both ? 0.075 : 0.115, kq = 0, magHeld = true, hp;
        var bk0 = thing(ch, w0.kind).back; if (bk0 && !(S.ammo[0] > 0)) seat = [seat[0] + w0.dir[0] * bk0, seat[1] + w0.dir[1] * bk0, seat[2] + w0.dir[2] * bk0];      // an empty launcher is loaded at its mouth
        var pouch = [root[0] + 0.10 * u[0] + 0.12 * f[0], root[1] + 0.10 * u[1] + 0.12 * f[1], root[2] - 0.16];
        var below = [seat[0] - 0.07 * nn[0], seat[1] - 0.07 * nn[1], seat[2]];
        if (rs < 0.16) { hp = lerp3(w0.fore, seat, smooth(0, 0.16, rs)); magHeld = false; }
        else if (rs < 0.40) { kq = smooth(0.16, 0.40, rs); hp = lerp3(seat, pouch, kq); var pull = 0.06 * Math.sin(Math.PI * kq); hp[0] -= nn[0] * pull; hp[1] -= nn[1] * pull; }
        else if (rs < 0.50) { kq = 1; hp = [pouch[0], pouch[1] - 0.025 * Math.sin(Math.PI * (rs - 0.40) / 0.10), pouch[2]]; }
        else if (rs < 0.74) { kq = 1 - smooth(0.50, 0.74, rs); hp = lerp3(below, pouch, kq); }
        else if (rs < 0.80) hp = lerp3(below, seat, smooth(0.74, 0.80, rs));
        else { hp = lerp3(seat, w0.fore, smooth(0.80, 1, rs)); magHeld = false; }
        if (w0.kind === 'launcher' && rs < 0.40) magHeld = false;      // there is nothing in its mouth to take out: the hand goes for the next rocket empty
        hold[1] = hp;
        if (magHeld) {
          var mx = lerp(nn[0], u[0], kq), my = lerp(nn[1], u[1], kq), ml = Math.sqrt(mx * mx + my * my) || 1;
          w0.magB = hp.slice(); w0.magA = [hp[0] + mx / ml * mlen, hp[1] + my / ml * mlen, hp[2]];
        }
      }

      /* Hands taken over by an action. Each entry is a target for that hand, how firmly it applies (k) and
         which way the elbow points. Targets are worked out before the torso's turn is applied; a point that
         must stay put in the world or on the hips is turned back first (unturn), so that it ends up there. */
      function toC(p) { var x = p[0] - chest[0], y = p[1] - chest[1]; return [x * f[0] + y * f[1], x * u[0] + y * u[1], p[2] - chest[2]]; }
      function fromC(q) { return [chest[0] + f[0] * q[0] + u[0] * q[1], chest[1] + f[1] * q[0] + u[1] * q[1], chest[2] + q[2]]; }
      /* Which way the elbow of a hand that holds something points. Low and near the body the upper arm hangs and the elbow is
         behind and close to the ribs; the higher the hand, the further out it goes; and one that is high on the other side has the elbow
         in front, or the arm would go through the chest. With a tool the back bends, and the arm with it. */
      function byHim(p, sg, tool) {
        var x = p[0] - chest[0], y = p[1] - chest[1], hi = smooth(-0.22, 0.10, x * u[0] + y * u[1] + 0.04), cr = hi * smooth(-0.05, 0.15, -sg * (p[2] - chest[2])), a9, b9, c9;
        if (!tool) return [lerp(-0.45, 0.70, cr), lerp(-0.95, -0.70, cr), sg * lerp(lerp(0.24 + 0.16 * smooth(0.22, 0.42, x * f[0] + y * f[1]), 0.60, hi), 0.15, cr)];
        a9 = lerp(-0.50, -0.25, hi); b9 = lerp(-0.80, -0.35, hi); c9 = lerp(0.35, 1, Math.max(hi, 0.7 * smooth(0.35, 0.80, -f[1]))); return [f[0] * a9 + u[0] * b9, f[1] * a9 + u[1] * b9, sg * c9];
      }
      var HO = [null, null], gA = clamp(S.guard.x, 0, 1), crate = S.carry, sd2;
      var unturn = function (p) { return twp(p, chest, -tws); };
      var fromChest = function (fw, up2, right) { return [chest[0] + f[0] * fw + u[0] * up2, chest[1] + f[1] * fw + u[1] * up2, chest[2] + right]; };
      if (gA > 0.01) {
        // on guard: lead (left) fist out in front of the chin, rear fist by the jaw; blocking pulls both in and up
        var bk = clamp(S.block.x, 0, 1), th0 = ch.bulk ? Math.max(0, ch.bulk.front - 0.10) : 0;
        HO[0] = { p: fromChest(lerp(0.17, 0.15, bk) + th0, lerp(0.03, 0.12, bk), 0.08), k: gA, pole: [-0.2, -1, 0.5] };
        HO[1] = { p: fromChest(lerp(0.27, 0.20, bk) + th0, lerp(0.05, 0.13, bk), -0.09), k: gA, pole: [-0.2, -1, -0.5] };
        if (an === 'punch') {
          var ph = act.hand, PT = act.target ? unturn(B.toL(act.target)) : fromChest(0.62, 0.06, 0);
          sd2 = ph === 0 ? 1 : -1;
          if (act.kind === 'hook') {
            // the fist goes out to the side with the elbow raised, then the turn of the body brings it round
            HO[ph].p = lerp3(lerp3(HO[ph].p, fromChest(0.20, 0.02, sd2 * 0.36), AC.load), PT, AC.ext);
            HO[ph].pole = lerp3(HO[ph].pole, [0, 0.3, sd2], AC.load);
          } else HO[ph].p = lerp3(HO[ph].p, PT, AC.ext);
        }
        // remember where the fists are, measured from the chest, so that the next punch can start from there
        for (i = 0; i < 2; i++) {
          var hx2 = HO[i].p[0] - chest[0], hy2 = HO[i].p[1] - chest[1], hr = [hx2 * f[0] + hy2 * f[1], hx2 * u[0] + hy2 * u[1], HO[i].p[2] - chest[2]];
          if (an === 'punch' && act.rel0 && act.rel0[i] && act.t < 0.1) { hr = lerp3(act.rel0[i], hr, smooth(0, 0.1, act.t)); HO[i].p = fromChest(hr[0], hr[1], hr[2]); }
          S.hoRel[i] = hr;
        }
      } else S.hoRel = [null, null];
      if (an === 'throw') {
        // right hand: to the belt for the grenade, back behind the shoulder, over the top, and through
        var belt = unturn([root[0] + 0.10 * u[0] + 0.06 * f[0], root[1] + 0.10 * u[1] + 0.06 * f[1], root[2] + 0.17]);
        var back = fromChest(-0.22, 0.16, 0.30), fol = fromChest(0.42, -0.06, 0.02), tp;
        if (q < 0.24) tp = belt;
        else if (q < 0.56) tp = lerp3(belt, back, smooth(0.24, 0.52, q));
        else if (q < 0.72) { var sq = smooth(0.56, 0.72, q), arc = 0.34 * Math.sin(Math.PI * sq); tp = lerp3(back, fol, sq); tp[0] += u[0] * arc; tp[1] += u[1] * arc; }
        else tp = fol;
        HO[0] = { p: tp, k: smooth(0, 0.18, q) * (1 - smooth(0.80, 1, q)), pole: [-0.6, 0.1, 0.8] };
      }
      if (crate) {
        // the crate: resting at its place in the world, or held in front of the hips, or on the way between the two
        var cz = crate.size, cb = [root[0] + f[0] * (0.12 + cz.d / 2) + u[0] * 0.17, root[1] + f[1] * (0.12 + cz.d / 2) + u[1] * 0.17, root[2]];
        var cc = lerp3(B.toL(crate.at), cb, crate.ca), yr = crate.yaw * (1 - crate.ca);
        if (crate.held && act) {
          // while it is in the hands it cannot be further from the shoulders than the arms are long
          var sm = [chest[0] - 0.04 * u[0], chest[1] - 0.04 * u[1], root[2]], hm = [cc[0], cc[1] + 0.25 * cz.h, cc[2]];
          var lat2 = Math.max(0, cz.w / 2 + 0.015 - T.shoulderW), hmax = Math.sqrt(Math.pow(0.99 * (A.upper + A.lower), 2) - lat2 * lat2);
          var hd2 = sub(hm, sm), hdl = len(hd2);
          if (hdl > hmax) cc = add(cc, mul(hd2, hmax / hdl - 1));
        }
        // it is kept nearly level: only a third of the body's lean reaches it
        var fbx = lerp(1, f[0], 0.33 * crate.ca), fby = lerp(0, f[1], 0.33 * crate.ca), fbl = Math.sqrt(fbx * fbx + fby * fby);
        var cf = [fbx / fbl * Math.cos(yr), fby / fbl, fbx / fbl * Math.sin(yr)], cs = [-Math.sin(yr), 0, Math.cos(yr)];
        var cu = [cs[1] * cf[2] - cs[2] * cf[1], cs[2] * cf[0] - cs[0] * cf[2], cs[0] * cf[1] - cs[1] * cf[0]];
        for (i = 0; i < 2; i++) {
          sd2 = i === 0 ? 1 : -1;
          HO[i] = { p: unturn(add(cc, add(mul(cu, 0.25 * cz.h), mul(cs, sd2 * (cz.w / 2 + 0.015))))), k: crate.hk, pole: [-0.5, -0.7, sd2 * 0.7] };
        }
        pose.carry = { c: cc, f: cf, u: cu, side: cs, size: cz, held: crate.held };
      } else pose.carry = null;
      // something small in one hand, or that hand on its way to it, or setting it down
      var tk = act && (an === 'take' || an === 'place') ? act : null, ih = tk ? tk.hand : S.item ? S.item.hand : -1;
      if (tk && ih < 0) ih = tk.hand = hold[0] ? 1 : hold[1] ? 0 : B.toL(tk.at)[2] >= 0 ? 0 : 1;      // the hand that is free (of two that are full, the one that only steadies); of two free ones the nearer
      if (ih >= 0) {
        sd2 = ih === 0 ? 1 : -1;
        var keep = fromChest(ch.bulk ? Math.max(0.20, ch.bulk.front + 0.07) : 0.20, -0.33, sd2 * 0.15), hp3 = keep, hk3 = 1;       // where it is carried: in front of the hip, level
        if (tk) {
          var there = unturn(B.toL(tk.at)), bk3 = tk.got == null ? 0 : smooth(0, tk.back, tk.t - tk.got);
          if (an === 'take') {
            if (tk.got == null) { hp3 = there; hk3 = tk.r; } else if (S.item) hp3 = lerp3(there, keep, bk3); else { hp3 = there; hk3 = 1 - bk3; }
          } else if (tk.got == null) hp3 = lerp3(keep, there, tk.r);
          else if (S.item) hp3 = lerp3(there, keep, bk3); else { hp3 = there; hk3 = 1 - bk3; }
        }
        HO[ih] = { p: hp3, k: hk3, pole: byHim(hp3, sd2) };
      }

      if (TL && TL.left && TL.left.k > 0 && !HO[1]) HO[1] = { p: unturn(TL.left.p), k: TL.left.k * eP[0], pole: byHim(unturn(TL.left.p), -1) };      // (it holds what the hammer hits)
      if (SC && SC.k > 0 && !HO[1]) {      // (no further than the arm is long, to which it comes gently)
        var sh7 = unturn(SC.hand), s7 = add(chest, sub([0, 0, -T.shoulderW], mul(u, 0.04))), r7 = sub(sh7, s7), l7 = len(r7) || 1, m7 = 0.92 * (A.upper + A.lower), k7 = 0.06 * (A.upper + A.lower); if (l7 > m7) sh7 = add(s7, mul(r7, (m7 + k7 * (1 - Math.exp((m7 - l7) / k7))) / l7));
        HO[1] = { p: lerp3(sh7, props[0].fore, SC.j), k: SC.k, pole: lerp3([-0.7, -0.4, -0.8], byHim(props[0].fore, -1), SC.j) };
      }

      // out of a hard landing: free hands go to the ground ahead of the feet
      if (br > 0.01) for (i = 0; i < 2; i++) if (!hold[i] && !HO[i]) { sd2 = i === 0 ? 1 : -1; HO[i] = { p: unturn([root[0] + 0.42 * ch.L, B.terrain(root[0] + 0.42 * ch.L) + 0.04, root[2] + sd2 * 0.20]), k: br, pole: [-0.5, -0.6, sd2 * 0.8] }; }
      // wading waist-deep and deeper: free hands are carried above the water, swinging a little with the stride
      var wu = smooth(0.55, 0.85, S.wade);
      if (wu > 0.01) for (i = 0; i < 2; i++) if (!hold[i] && !HO[i]) { sd2 = i === 0 ? 1 : -1; HO[i] = { p: fromChest(0.16 + 0.06 * Math.sin(TAU * S.phase + i * Math.PI), -0.04, sd2 * 0.30), k: wu, pole: [-0.4, -0.5, sd2 * 0.9] }; }
      if (B.hands) for (i = 0; i < 2; i++) if (!HO[i] || !(HO[i].k > 0)) HO[i] = { p: unturn(B.hands[i]), k: 1 - eH[i], pole: [-0.2, -1, i === 0 ? 0.5 : -0.5] };      // reins or handles, unless the hand is busy
      var arms = [];
      for (var s = 0; s < 2; s++) {
        var side = s === 0 ? 1 : -1;
        var sh = add(chest, mul(u, -0.04)); sh[0] -= side * swing * T.shoulderW; sh[2] = chest[2] + side * T.shoulderW;
        if (SK) sh = add(sh, give[s]);
        if (SG[s]) sh = add(sh, SG[s]);
        if (RC && kit && !kit.melee) { var gv = props.length > 1 ? 0.25 * S.kick[s].x : (s ? 0.15 : kit.both ? 0.25 : 0.6) * S.kick[0].x; sh[0] += gv * f[0]; sh[1] += gv * f[1]; }      // (and the shoulder goes back with the butt)
        var fa9 = freeArm(s, sh), eb = fa9.eb, free = fa9.free;
        var hk = hold[s] ? eH[s] : 0;
        var hand = hold[s] ? lerp3(free, hold[s], hk) : free;
        var pole = lerp3(hu ? [-1, -0.25, side * lerp(0.2, 0.7, gp.run)] : [-1, -0.25, side * 0.2], hold[s] ? byHim(hold[s], side) : [0, 0, 0], hk);
        if (sp0 && (s === 0 || BL.two && hk > 0)) pole = lerp3(pole, s ? sp0.left : sp0.pole, sp0.k);
        if (TL && TL.k > 0 && hold[s]) pole = lerp3(pole, byHim(hold[s], side, 1), TL.k * hk);
        if (HO[s] && HO[s].k > 0) { hand = lerp3(hand, HO[s].p, HO[s].k); pole = lerp3(pole, HO[s].pole, HO[s].k); }
        var kj = ik2(sh, hand, A.upper, A.lower, pole);
        arms.push({ shoulder: sh, elbow: kj.mid, hand: kj.end, side: side });
      }
      // sideways aim: everything above the hips turns about the spine
      head = twp(head, chest, tws);
      for (i = 0; i < 2; i++) { arms[i].shoulder = twp(arms[i].shoulder, chest, tws); arms[i].elbow = twp(arms[i].elbow, chest, tws); arms[i].hand = twp(arms[i].hand, chest, tws); }
      for (i = 0; i < props.length; i++) {
        var pw = props[i], ta = pw.kind === 'pistol' ? tws * eP[i] : tws;       // holstered pistols stay with the hips
        for (var q2 = 0; q2 < PROP_PTS.length; q2++) if (pw[PROP_PTS[q2]]) pw[PROP_PTS[q2]] = twp(pw[PROP_PTS[q2]], chest, ta);
        pw.dir = twd(pw.dir, ta); pw.up = twd(pw.up, ta);
      }
      if (tk && tk.got == null) {
        // has the hand got there? At the moment it should have - or, hopping, at any moment in the air
        var hd3 = len(sub(arms[ih].hand, B.toL(tk.at))), near = hd3 < TOUCH, airNow = !!S.jump && S.jump.stage === 'air';
        // hopping: the hand closes when it is as near as it is going to get
        var shut = airNow && near && (hd3 < 0.03 || hd3 > tk.dmin); tk.dmin = Math.min(tk.dmin, hd3);
        if (tk.hop ? shut || (tk.aired && !airNow) : tk.t >= tk.tc) {
          tk.got = tk.t;
          if (near && an === 'take') { S.item = { kind: tk.kind, hand: ih }; S.events.push({ type: 'take', pos: tk.at.slice(), hand: ih, kind: tk.kind }); }
          else if (near && S.item) { S.events.push({ type: 'place', pos: tk.at.slice(), hand: ih, kind: S.item.kind }); S.item = null; }
        }
      }
      pose.item = S.item ? { c: arms[S.item.hand].hand.slice(), hand: S.item.hand, kind: S.item.kind } : null;
      /* Behind the sights. ck: how much the head is there; the base of the skull is on a sphere round the root of the neck, and on it where the eye is on
         the line. A shot throws the gun up under the eye; the face goes up a quarter of the way with it. */
      var ck = props.length && (SK || kit.both && !SK) && e > 0.01 ? smooth(0.3, 0.97, S.aimK) * smooth(0.6, 1, e) * (1 - gA) * (1 - tk0) * (1 - away) : 0, CG = null;
      if (ck > 0.001) {
        var gw0 = props[0], ra = -0.75 * S.rise.x + (kit.both ? 4.5 * S.kick[0].x : 0), gd = add(mul(gw0.dir, Math.cos(ra)), mul(gw0.up, Math.sin(ra))), gn = add(mul(gw0.up, Math.cos(ra)), mul(gw0.dir, -Math.sin(ra))), gr = cross(gd, gn), Dg = thing(ch, gw0.kind), Fc = ch.face || AIM.face, Np = napeOf(ch), tl = kit.both ? 0.25 * AIM.tilt : AIM.tilt;
        var hu1 = add(mul(gn, Math.cos(tl)), mul(gr, Math.sin(tl))), hr1 = add(mul(gr, Math.cos(tl)), mul(gn, -Math.sin(tl))), u1 = u, f1 = twd(f, tws), nr = add(chest, add(mul(u1, Np.y), mul(f1, Np.x))), Rn = (kit.both ? 0.985 : AIM.neck) * Np.r;
        var p1 = sub(add(gw0.o, mul(gn, Dg.eye)), add(add(mul(hu1, Fc[1]), mul(hr1, Math.min(Fc[2], kit.both ? 0.032 : 1))), add(mul(gd, Fc[0]), nr))), b1 = dot(p1, gd), dc = b1 * b1 - dot(p1, p1) + Rn * Rn, sk = add(p1, mul(gd, dc > 0 ? Math.sqrt(dc) - b1 : -b1)), sl = len(sk) || 1;
        if (sl > 1.04 * Rn) sk = mul(sk, 1.04 * Rn / sl);      // (out of reach of the neck: as near as it comes)
        var na = dot(sk, u1), qh = sub(sk, mul(u1, na)), ql = len(qh) || 1, nl = len(sk); if (na < nl * Math.cos(1.25)) sk = add(mul(u1, nl * Math.cos(1.25)), mul(qh, nl * Math.sin(1.25) / ql));
        CG = { d: gd, r: hr1 }; head = lerp3(head, add(add(nr, sk), mul(hu1, AIM.skull)), ck);
      }
      var gz = W * 0.6 * (ch.human ? eh : e) * (1 - gA) + 0.3 * B.idle * idleNoise(S.t, B.P, 5.0) - (act && act.n ? 0.30 * away : 0);
      /* The head: it goes round with the aim, not with the shoulders' swing (a sixth of that is left in it), and looks
         where the person looks. pose.gaze is the way the face points, pose.look where the eyes do. */
      var LK = null, ty = tws - bt - (RC ? 0.85 * RC.t.x : 0) - (BL || an === 'swing' || an === 'punch' ? 0.85 * AC.tw : 0), hyw = ty, hpt = gz, eyw = ty, ept = gz;
      if (ch.human && B.om != null) {
        LK = lookTick(S, ch, inp, st, dt, { run: gp.run, moving: gp.moving, om: S.om, free: (1 - eh * S.aimK) * (1 - gA) * (an ? 0.3 : 1), from: head, target: inp.look ? B.toL(inp.look) : an === 'work' && act.on ? B.toL(act.p.at) : null });
        hyw = ty - 0.84 * tg + LK.head[0].x; hpt = gz + LK.head[1].x + 0.05 * hb.chin + W0.chin; eyw = ty - tg + LK.eye[0]; ept = gz + LK.eye[1];
      }
      pose.chest = chest; pose.head = head; pose.gaze = twd([Math.cos(hpt), Math.sin(hpt), 0], hyw); pose.look = twd([Math.cos(ept), Math.sin(ept), 0], eyw); pose.hside = twd([0, 0, 1], hyw);
      if (CG) { pose.gaze = towards(pose.gaze, CG.d, ck); pose.look = towards(pose.look, CG.d, ck); pose.hside = towards(pose.hside, CG.r, ck); }
      pose.cheek = ck; pose.arms = arms; pose.props = props; pose.sheath = SC ? sheathed(kit.blade, ch, SC.o, SC.dir, SC.up) : null; if (SC) pose.sheath.held = SC.k * (1 - SC.j); pose.u = u; pose.f = twd(f, tws); pose.side = twd([0, 0, 1], tws);

      // the grenade: on the belt until the hand has it, and let go at the top of the swing
      var inHand = an === 'throw' && q >= 0.20 && !act.done, fa = sub(arms[0].hand, arms[0].elbow), fal = len(fa) || 1;
      pose.grenade = {
        p: inHand ? add(arms[0].hand, mul(fa, 0.05 / fal)) : [root[0] + 0.09 * u[0] + 0.07 * f[0], root[1] + 0.09 * u[1] + 0.07 * f[1], root[2] + 0.185],
        held: inHand
      };
      if (inHand && q >= 0.635) {
        act.done = true;
        var gw = B.toW(pose.grenade.p), tgt = act.target || B.toW([S.x + 9 * ch.L, S.gRef.x, 0]);
        S.events.push({ type: 'throw', pos: gw, vel: lob(gw, tgt, 15 * Math.sqrt(ch.L / 0.92)), target: tgt.slice() });
      }
      if (an === 'swing' && !act.done && act.T >= course(act).hit && !(act.stop && act.stop.T < course(act).hit)) {
        // as it lands, tell the game where the blade is (hilt and point) and which way it is travelling: the game decides what it cut
        act.done = true;
        var bh = B.toW(props[0].body), bp = B.toW(props[0].muzzle), bd = act.prevTip ? sub(bp, act.prevTip) : [0, 0, 0], bl = len(bd) || 1;
        S.events.push({ type: 'strike', kind: act.kind, hilt: bh, point: bp, dir: mul(bd, 1 / bl) });
      }
      if (an === 'swing') act.prevTip = B.toW(props[0].muzzle);
      if (an === 'punch') {
        // at full reach, tell the game where the fist is and which way it was going: it decides what was hit
        var fw = B.toW(arms[act.hand].hand);
        if (!act.done && q >= act.hit) {
          act.done = true;
          var pd = act.prev ? sub(fw, act.prev) : null, pl2 = pd ? len(pd) : 0;
          if (pl2 < 1e-6) { pd = sub(fw, B.toW(arms[act.hand].shoulder)); pl2 = len(pd) || 1; }
          S.events.push({ type: 'punch', kind: act.kind, hand: act.hand, pos: fw, dir: mul(pd, 1 / pl2), miss: act.target ? len(sub(fw, act.target)) : 0 });
        }
        act.prev = fw;
      }
    } else if (ch.kind === 'mech') {
      var P = ch.pod;
      var pc = add(root, mul(u, P.h)); pc[2] += bank * P.h;
      var Wm = aimFrom(add(pc, [0.1, -0.3, 0]), 1), tm = S.twist.x;          // the hull turns on the hips
      var dm = twd([Math.cos(Wm), Math.sin(Wm), 0], tm);
      pose.chest = pc; pose.u = u; pose.f = twd(f, tm); pose.side = twd([0, 0, 1], tm); pose.mounts = [];
      for (var g = 0; g < 2; g++) {
        var sd = g === 0 ? 1 : -1;
        var base = add(pc, twd([0.1 * f[0] - 0.3 * u[0], 0.1 * f[1] - 0.3 * u[1], sd * P.gunZ], tm));
        var b = add(base, mul(dm, S.kick[g].x));
        pose.mounts.push({ joint: base, base: add(b, mul(dm, -0.35)), tip: add(b, mul(dm, P.gunLen)), dir: dm, flash: S.flash[g], side: sd });
      }
    } else {
      // horizontal bodies: quadruped and spider mech
      var cp = Math.cos(B.pitch + lean * 0.3), sn = Math.sin(B.pitch + lean * 0.3);
      var loc = function (x, y, z) { return [root[0] + x * cp - y * sn, root[1] + x * sn + y * cp, root[2] + (z || 0)]; };
      pose.axis = [cp, sn, 0]; pose.up = [-sn, cp, 0];
      if (ch.kind === 'quad' && ch.beast) {
        /* An animal's body: the spine bends in the middle (flex), the neck carries the head high at rest and
           low and forward at speed, the head turns to what it watches, the jaw is hinged, the tail is a chain. */
        var Bz = ch.beast, flex = B.flex || 0, pa = B.pitch + lean * 0.3 + (Bz.tilt || 0), fa2 = pa - flex, gq = B.gp;
        var locB = function (x, y, z) { var a2 = pa + (x < 0 ? flex : -flex), c2 = Math.cos(a2), s2 = Math.sin(a2); return [root[0] + x * c2 - y * s2, root[1] + x * s2 + y * c2, root[2] + (z || 0)]; };
        var nb = locB(Bz.half + 0.03, 0.10);
        var Wb = aimFrom(nb, 1), tb2 = S.twist.x;
        spring(S.jaw, AC.jaw, 60, 0.75, dt);
        var carry = Bz.neckUp * (1 - 0.55 * gq.run - 0.3 * (gq.gal || 0)) - 0.35 * AC.ext + 0.12 * B.idle * idleNoise(S.t, B.P, 5.0) - 0.4 * Math.max(0, FL);
        var na = fa2 + carry + 0.5 * Wb, nlen = Bz.neck * (1 + 0.28 * AC.ext);
        var hdp = [nb[0] + nlen * Math.cos(na) * Math.cos(0.6 * tb2), nb[1] + nlen * Math.sin(na), nb[2] + nlen * Math.cos(na) * Math.sin(0.6 * tb2)];
        var ga2 = 0.35 * fa2 + 0.9 * Wb - 0.10 * (1 - AC.alert) + 0.10 * B.idle * idleNoise(S.t, B.P, 6.0);
        var gzb = [Math.cos(ga2) * Math.cos(tb2), Math.sin(ga2), Math.cos(ga2) * Math.sin(tb2)];
        var actB = S.act && S.act.name === 'bite' ? S.act : null;
        if (actB && actB.target && AC.ext > 0) {
          // biting at something: the head goes to it as far as the neck will stretch, muzzle first
          var tl = B.toL(actB.target), want = sub(tl, mul(gzb, Bz.skull)), wd = sub(want, nb), wl = len(wd) || 1, wmax = Bz.neck * 1.45;
          if (wl > wmax) want = add(nb, mul(wd, wmax / wl));
          hdp = lerp3(hdp, want, AC.ext);
          var td2 = sub(tl, hdp), tl2 = len(td2);
          if (tl2 > 1e-4) { gzb = lerp3(gzb, mul(td2, 1 / tl2), 0.8 * AC.ext); gzb = mul(gzb, 1 / (len(gzb) || 1)); }
        }
        var sdb = [-Math.sin(tb2), 0, Math.cos(tb2)], sl2 = 1;
        // keep the head's side vector square to where it looks
        var sdot = dot(sdb, gzb); sdb = sub(sdb, mul(gzb, sdot)); sl2 = len(sdb) || 1; sdb = mul(sdb, 1 / sl2);
        var gub = [sdb[1] * gzb[2] - sdb[2] * gzb[1], sdb[2] * gzb[0] - sdb[0] * gzb[2], sdb[0] * gzb[1] - sdb[1] * gzb[0]];
        var jo = clamp(S.jaw.x, 0, 1.1), hinge = add(hdp, add(mul(gzb, 0.02), mul(gub, -0.035)));
        var jd = add(mul(gzb, Math.cos(jo)), mul(gub, -Math.sin(jo))), jtip = add(hinge, mul(jd, Bz.jaw));
        pose.back = locB(-(Bz.back || Bz.half), 0); pose.front = locB(Bz.half, 0); pose.neck = nb; pose.head = hdp; pose.gaze = gzb; pose.side = sdb;
        pose.mounts = [{ joint: hdp, base: hinge, tip: jtip, dir: jd, flash: 0, side: 0 }];
        pose.jaw = jo; pose.alert = AC.alert; pose.flex = flex;
        if (actB && !actB.done && actB.t >= 0.365 * actB.dur) {
          actB.done = true;
          var mz = B.toW(add(hdp, mul(gzb, Bz.skull)));
          S.events.push({ type: 'bite', pos: mz, dir: [gzb[0] * Math.cos(S.h) - gzb[2] * Math.sin(S.h), gzb[1], gzb[0] * Math.sin(S.h) + gzb[2] * Math.cos(S.h)], miss: actB.target ? len(sub(mz, actB.target)) : 0 });
        }
        var Jb = S.jump;
        if (Jb && Jb.pounce && Jb.stage === 'land' && !Jb.struck) { Jb.struck = true; S.events.push({ type: 'pounce', pos: B.toW(add(hdp, mul(gzb, Bz.skull))) }); }
        if (ch.tail) {
          // the tail streams out at speed, goes up when the animal is roused, tucks under after a blow, and wags at rest
          // (the root of the tail also swings with the hips at every stride, and that swing runs down the chain)
          var Tl = ch.tail, wag = Tl.wag * B.idle * Math.sin(4 * TAU * S.t / B.P) + 0.6 * Tl.wag * AC.alert * Math.sin(19 * S.t) + Tl.sway * gq.moving * Math.sin(TAU * S.phase);
          pose.tailPts = tailStep(S, ch, B, locB(Tl.at[0], Tl.at[1]), pa + flex,
            { lift: Tl.lift * (0.45 * gq.run + 0.75 * (gq.gal || 0)) + Tl.alert * AC.alert - 0.7 * Math.abs(FL), yaw: wag,
              keep: Tl.keep ? legs.filter(function (l, k) { return ch.legs[k].attach[0] < 0; }).map(function (l) { return [l.hip, l.knee, Tl.keep]; }) : null }, dt);
          pose.tail = pose.tailPts[Tl.n];
        } else pose.tail = locB(-Bz.half - 0.2, 0.05);
      } else if (ch.kind === 'quad') {
        var neck = loc(0.40, 0.08), hd = loc(0.60, 0.22);
        var Wq = (aimFrom(hd, 1) + 0.2 * B.idle * idleNoise(S.t, B.P, 5.0)) * 0.8, tq = S.twist.x;      // the head turns on the neck
        var dq = [Math.cos(Wq) * Math.cos(tq), Math.sin(Wq), Math.cos(Wq) * Math.sin(tq)];
        pose.back = loc(-0.36, 0.02); pose.front = loc(0.36, 0.02); pose.neck = neck; pose.head = hd; pose.gaze = dq; pose.side = [-Math.sin(tq), 0, Math.cos(tq)];
        pose.tail = loc(-0.72, 0.16 + pose.pack * 2.2, 0.09 * B.idle * Math.sin(4 * TAU * S.t / B.P));
        // the gun hangs under the head, fixed to it
        var qs = pose.side, qup = [qs[1] * dq[2] - qs[2] * dq[1], qs[2] * dq[0] - qs[0] * dq[2], qs[0] * dq[1] - qs[1] * dq[0]];
        var hb = add(add(hd, mul(dq, S.kick[0].x)), mul(qup, -0.07));
        pose.mounts = [{ joint: hd, base: hb, tip: add(hb, mul(dq, 0.34)), dir: dq, flash: S.flash[0], side: 0 }];
      } else if (ch.octo) {
        // crawling: the mantle sits behind the head and wobbles after it; each arm is a curve through its leg
        var Oq = ch.octo, actO = S.act && S.act.name === 'grab' ? S.act : null, breathe = 1 + 0.05 * Math.sin(TAU * S.t / 1.9) - 0.2 * clamp(S.jaw.x, 0, 1);
        aimFrom(loc(0.15, 0.1), 1);
        pose.back = loc(-0.2, 0); pose.front = loc(0.2, 0); pose.eye = loc(0.05, 0.17);
        pose.arms = legs.map(function (l) { return armCurve(l.hip, l.knee, l.ankle, Oq.arm.seg); });
        if (actO) {
          // the arm nearest the target leaves the ground and reaches for it, link by link
          var gT = actO.target ? B.toL(actO.target) : loc(0.85, 0.35, 0.2), bestD = 1e9;
          if (actO.arm < 0) legs.forEach(function (l, k) { var dq = len(sub(gT, l.hip)); if (dq < bestD) { bestD = dq; actO.arm = k; } });
          var la = legs[actO.arm], cur = pose.arms[actO.arm], seg7 = Oq.arm.seg, guess7 = cur.map(function (q, k) { return [q[0], q[1] + 0.25 * Math.sin(Math.PI * k / 6), q[2]]; });
          var rc7 = reachChain(guess7, la.hip, gT, seg7);
          pose.arms[actO.arm] = cur.map(function (q, k) { return lerp3(q, rc7[k], AC.ext); });
          for (var ak = 1; ak <= 6; ak++) { var aq = pose.arms[actO.arm], ad = sub(aq[ak], aq[ak - 1]), al2 = len(ad) || 1; aq[ak] = add(aq[ak - 1], mul(ad, seg7 / al2)); }      // on the way out and back its links keep their length
          if (!actO.done && actO.t >= 0.42 * actO.dur) {
            actO.done = true;
            var gw7 = B.toW(pose.arms[actO.arm][6]); S.events.push({ type: 'grab', pos: gw7, arm: actO.arm, miss: actO.target ? len(sub(gw7, actO.target)) : 0 });
          }
        }
        octoMantle(pose, loc(-0.18, 0.30), loc(-0.46, 0.38 + pose.pack * 2.5, 0.05 * B.idle * Math.sin(2 * TAU * S.t / B.P)), Oq.mantle * breathe);      // carried behind the head and above the arms
        mantleClear(pose, Oq);
        if (AC.ink) S.events.push({ type: 'ink', pos: B.toW(loc(-0.3, 0.1)), dir: [-Math.cos(S.h), 0.2, -Math.sin(S.h)] });
        pose.tail = pose.arms[0][6];
        pose.mounts = [{ joint: root, base: root, tip: pose.eye, dir: [cp, sn, 0], flash: 0, side: 0 }];
      } else if (ch.arthro) {
        /* A scorpion-like body: a low carapace, two clawed arms held out in front, and a tail curled up over the
           back. The claws drift towards what is being watched; one shoots out to pinch. The tail is the same chain
           as any other tail, with a rest shape that curls forward, and a strike that drags it onto a target. */
        var Az = ch.arthro, Cw = Az.claw, actA = S.act && (S.act.name === 'pinch' || S.act.name === 'sting') ? S.act : null;
        aimFrom(loc(Az.half, 0.05), 1);
        spring(S.jaw, AC.jaw, 60, 0.8, dt);
        pose.back = loc(-Az.half, 0); pose.front = loc(Az.half, 0); pose.dome = loc(0.04, 0.05); pose.eye = Az.head ? loc(Az.head[0], Az.head[1]) : loc(Az.half + 0.02, 0.07);
        if (Az.thorax) pose.thorax = [loc(Az.thorax[0], Az.thorax[1]), loc(Az.thorax[2], Az.thorax[3])];
        var pT = Cw && actA && actA.name === 'pinch' ? (actA.target ? B.toL(actA.target) : Cw.strikeAt ? loc(Cw.strikeAt[0], Cw.strikeAt[1], Cw.strikeAt[2]) : loc(Cw.rest[0] + 0.28, Cw.rest[1] + 0.05, 0.12)) : null;
        if (pT && !actA.side) actA.side = pT[2] - root[2] >= 0 ? 1 : -1;
        pose.claws = [];
        for (var cs = 0; Cw && cs < 2; cs++) {
          var sg = cs === 0 ? 1 : -1, shc = loc(Cw.at[0], Cw.at[1], sg * Cw.at[2]);
          var tipT = loc(Cw.rest[0], Cw.rest[1] + 0.03 * B.idle * idleNoise(S.t, B.P, 3 + cs), sg * Cw.rest[2]), open = 0.4 + 0.25 * AC.alert;
          if (B.aim) { tipT[1] += clamp(0.3 * (B.aim[1] - tipT[1]), -0.08, 0.3); tipT[2] += clamp(0.3 * (B.aim[2] - tipT[2]), -0.18, 0.18); }
          if (pT && (Az.both || actA.side === sg)) { tipT = lerp3(tipT, Az.both ? [pT[0], pT[1], pT[2] + sg * 0.06] : pT, AC.ext); open = (0.4 + 0.8 * clamp(S.jaw.x, 0, 1)) * (1 - 0.9 * AC.shut); }
          // the hand points mostly forwards, turning towards what it reaches for
          var rd = sub(tipT, shc), rl = len(rd) || 1, hdv = [0.5 * cp + 0.5 * rd[0] / rl, 0.5 * sn + 0.5 * rd[1] / rl, 0.5 * rd[2] / rl], hl = len(hdv) || 1;
          hdv = mul(hdv, 1 / hl);
          var kc = ik2(shc, sub(tipT, mul(hdv, Cw.hand)), Cw.upper, Cw.lower, Cw.pole ? [Cw.pole[0], Cw.pole[1], sg * Cw.pole[2]] : [0, 1, sg * 0.8]), wr = kc.end, tipC = add(wr, mul(hdv, Cw.hand));
          var inw = [0, 0, -sg], io = dot(inw, hdv); inw = sub(inw, mul(hdv, io)); inw = mul(inw, 1 / (len(inw) || 1));
          var fa3 = add(wr, mul(hdv, 0.30 * Cw.hand)), fd3 = add(mul(hdv, Math.cos(open)), mul(inw, Math.sin(open)));
          pose.claws.push({ shoulder: shc, elbow: kc.mid, wrist: wr, tip: tipC, fingerA: fa3, fingerB: add(fa3, mul(fd3, 0.72 * Cw.hand)), side: sg, open: open });
          if (pT && (Az.both || actA.side === sg) && !actA.done && actA.t >= 0.41 * actA.dur) {
            actA.done = true;
            var cw2 = B.toW(tipC); S.events.push({ type: 'pinch', pos: cw2, claw: cs, miss: actA.target ? len(sub(cw2, actA.target)) : 0 });
          }
        }
        if (ch.tail) {
        var Ts = ch.tail, tb3 = loc(Ts.at[0], Ts.at[1]), pull = null, sT = null;
        if (actA && actA.name === 'sting') {
          sT = actA.target ? B.toL(actA.target) : Az.stingAt ? loc(Az.stingAt[0], Az.stingAt[1], 0) : loc(Az.half + 0.42, 0.02, 0);
          if (AC.sting > 0) {
            // a first guess that arches over the back, then links of the right length fitted to it
            var guess = [], top = Az.under ? Math.min(tb3[1], sT[1]) - 0.3 * Ts.n * Ts.seg : Math.max(tb3[1], sT[1]) + 0.42 * Ts.n * Ts.seg;      // a wasp's sting curls round from below
            for (var gk = 0; gk <= Ts.n; gk++) { var gt = gk / Ts.n, g1 = 1 - gt; guess.push([g1 * g1 * tb3[0] + 2 * g1 * gt * (0.5 * tb3[0] + 0.5 * sT[0]) + gt * gt * sT[0], g1 * g1 * tb3[1] + 2 * g1 * gt * top + gt * gt * sT[1], g1 * g1 * tb3[2] + 2 * g1 * gt * 0.5 * (tb3[2] + sT[2]) + gt * gt * sT[2]]); }
            // it must go over the body, not through it: links above the back are kept clear of it, and the tip lands where that leaves it
            var rp = reachChain(guess, tb3, sT, Ts.seg, 0.86), clearY = root[1] + 0.40, rk;
            if (!Az.under) for (rk = 1; rk < Ts.n; rk++) if (rp[rk][0] < root[0] + Az.half + 0.12 && rp[rk][1] < clearY) rp[rk][1] = clearY;
            for (rk = 1; rk <= Ts.n; rk++) { var rd2 = sub(rp[rk], rp[rk - 1]), rl2 = len(rd2) || 1; rp[rk] = add(rp[rk - 1], mul(rd2, Ts.seg / rl2)); }
            pull = { pts: rp, k: AC.sting };
          }
        }
        pose.tailPts = tailStep(S, ch, B, tb3, B.pitch + lean * 0.3,
          { lift: -0.45 * AC.rear - 0.25 * Math.abs(FL), curl: -0.10 * AC.rear, yaw: Ts.wag * B.idle * Math.sin(2 * TAU * S.t / B.P) + Ts.sway * B.gp.moving * Math.sin(TAU * S.phase) + 0.4 * S.twist.x, pull: pull }, dt);
        var tN = pose.tailPts[Ts.n], tM = pose.tailPts[Ts.n - 1], sd3 = sub(tN, tM);
        pose.tail = tN;
        pose.mounts = [{ joint: tM, base: tM, tip: tN, dir: mul(sd3, 1 / (len(sd3) || 1)), flash: 0, side: 0 }];
        if (actA && actA.name === 'sting' && !actA.done && actA.t >= 0.42 * actA.dur) {
          actA.done = true;
          var sw3 = B.toW(tN); S.events.push({ type: 'sting', pos: sw3, miss: actA.target ? len(sub(sw3, actA.target)) : 0 });
        }
        } else { pose.tail = pose.back; pose.mounts = [{ joint: root, base: root, tip: pose.eye, dir: [cp, sn, 0], flash: 0, side: 0 }]; }
      } else {
        var tb = loc(0.05, 0.72);
        var Wh = aimFrom(tb, 1), tt = S.twist.x;                                                           // the turret goes all the way round
        var dh = [Math.cos(Wh) * Math.cos(tt), Math.sin(Wh), Math.cos(Wh) * Math.sin(tt)];
        var bb = add(tb, mul(dh, S.kick[0].x));
        pose.back = loc(-0.5, 0.12); pose.front = loc(0.5, 0.12); pose.dome = loc(-0.05, 0.36); pose.eye = loc(1.0, 0.08);
        pose.mounts = [{ joint: tb, base: bb, tip: add(bb, mul(dh, 1.45)), dir: dh, flash: S.flash[0], side: 0 }];
      }
    }
    return pose;
  }

  CHARACTERS.mantis = (function () {
    var legs = [];
    [1, -1].forEach(function (sd) { legs.push(leg((sd > 0 ? 'R' : 'L') + '2', sd, [0.12, 0, sd * 0.07], [0.34, sd * 0.42], 0.42, 0.50, [0.1, 1, sd * 0.3])); legs.push(leg((sd > 0 ? 'R' : 'L') + '3', sd, [-0.08, 0, sd * 0.07], [-0.40, sd * 0.40], 0.42, 0.50, [-0.1, 1, sd * 0.3])); });
    return {
      // four walking legs, the front of the body held upright, and two folded forelegs that strike together
      id: 'mantis', label: 'Mantis', kind: 'hex', L: 0.6, rootHeight: 0.42, crouchDrop: 0.35, runDrop: 0,
      vmax: 2.2, viewH: 2.4, jumpH: 0, bob: 0.4, sway: 0.3, liftWalk: 0.2, liftRun: 0.2, runStride: 1,
      legs: legs,
      gait: { walk: { phases: [0, 0.5, 0.5, 0], duty: [0.72, 0.60] }, run: null, frRun: 0.7, frMax: 1.2 },
      arthro: { half: 0.22, look: 'mantis', both: true, strike: 0.34, rock: 0.035, thorax: [0.18, 0.04, 0.50, 0.50], head: [0.56, 0.60],
        claw: { at: [0.46, 0.44, 0.07], upper: 0.30, lower: 0.30, hand: 0.24, rest: [0.66, 0.50, 0.10], strikeAt: [1.12, 0.45, 0] } },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 9, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 }
    };
  })();
  CHARACTERS.wasp = (function () {
    var legs = [], ax = [0.10, 0.0, -0.10], rx = [0.30, 0.02, -0.28], rz = [0.30, 0.36, 0.32];
    [1, -1].forEach(function (sd) { for (var k = 0; k < 3; k++) legs.push(leg((sd > 0 ? 'R' : 'L') + (k + 1), sd, [ax[k], -0.03, sd * 0.07], [rx[k], sd * rz[k]], 0.26, 0.30, [0.15 * (1 - k), 1, sd * 0.3])); });
    return {
      // a giant wasp: six legs in two tripods on the ground, a hanging abdomen that curls round to sting, and wings that carry it
      id: 'wasp', label: 'Giant wasp', kind: 'hex', L: 0.34, rootHeight: 0.26, crouchDrop: 0.3, runDrop: 0,
      vmax: 1.6, viewH: 1.8, jumpH: 0, bob: 0.3, sway: 0.3, liftWalk: 0.2, liftRun: 0.2, runStride: 1,
      legs: legs,
      gait: { walk: { phases: [0, 0.5, 0, 0.5, 0, 0.5], duty: [0.66, 0.52] }, run: null, frRun: 0.7, frMax: 1.2 },
      arthro: { half: 0.16, look: 'wasp', claw: null, head: [0.27, 0.03], under: true, stingAt: [0.12, -0.30] },
      tail: { at: [-0.18, 0.0], n: 3, seg: 0.17, rest: 0.30, curl: 0.25, omega: 14, zeta: 0.5, soft: 0.2, sag: 0.05, bend: 0.5, lift: 0, wag: 0.05, alert: 0, sway: 0.05 },
      fly: { beat: 9, amp: 1.0, w1: 0.30, w2: 0.34, chord: 0.16, zfold: false, at: [0.02, 0.10, 0.07], vmin: 0, vmax: 7, hover: true, glide: false, turn: 3.2, acc: 9, climb: 3, sink: 3, height: 1.3, low: 0.5, heave: 0.012, pitch0: 0.25, hang: [-0.12, -0.75], view: 1.9 },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 9, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 }
    };
  })();
  CHARACTERS.dragon = {
    // four legs, a long neck and tail, and wings: it walks and trots, and it flies, but too heavy to hang in the air it must keep moving
    id: 'dragon', label: 'Dragon', kind: 'quad', L: 1.1, rootHeight: 1.12, crouchDrop: 0.35, runDrop: 0.04,
    vmax: 7, viewH: 4.8, jumpH: 0.45, bob: 0.7, sway: 0.5, liftWalk: 0.10, liftRun: 0.16, runStride: 1.05,
    legs: [
      leg('RH', 1, [-0.62, -0.06, 0.28], [-0.66, 0.36], 0.58, 0.62, [-1, 0.25, 0]),
      leg('RF', 1, [0.62, 0.0, 0.30], [0.66, 0.38], 0.60, 0.62, [1, 0.1, 0]),
      leg('LH', -1, [-0.62, -0.06, -0.28], [-0.66, -0.36], 0.58, 0.62, [-1, 0.25, 0]),
      leg('LF', -1, [0.62, 0.0, -0.30], [0.66, -0.38], 0.60, 0.62, [1, 0.1, 0])
    ],
    gait: { walk: { phases: [0, 0.75, 0.5, 0.25], duty: [0.72, 0.60] }, run: { phases: [0, 0.5, 0.5, 0], duty: [0.48, 0.38] }, frRun: 0.5, frMax: 2.5 },
    beast: { half: 0.70, neck: 1.0, neckUp: 0.7, skull: 0.50, jaw: 0.42, flex: 0, rock: 0, tilt: 0.04, look: 'dragon' },
    saddle: { at: [0.34, 0.44], stirrup: [0.12, -0.44, 0.40], hands: [0.36, 0.16, 0.10], reins: 'neck' },      // astride the shoulders, in front of the wings
    tail: { at: [-0.74, 0.0], n: 9, seg: 0.30, rest: 0.14, curl: 0.03, omega: 8, zeta: 0.45, soft: 0.55, sag: 0.06, bend: 0.3, lift: 0.12, wag: 0.07, alert: 0.2, sway: 0.16 },
    fly: { beat: 1.15, amp: 0.75, w1: 1.5, w2: 2.1, chord: 0.9, at: [0.30, 0.24, 0.26], vmin: 5, vmax: 16, hover: false, glide: true, turn: 0.8, acc: 4, climb: 3.5, sink: 4, height: 4.2, low: 1.7, heave: 0.16, pitch0: 0.04, slowPitch: 0.45, hang: [-0.30, -0.50], view: 2.1 },
    mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.8, max: 0.6, yaw: 0.9, bodyKick: 0 }
  };
  // ----------------------------------------------------------------- octopus
  /* Eight arms and no bones. On the ground it crawls: each arm is a leg to the gait rules (a tip that is planted,
     lifted and planted again), drawn as one smooth curve from the body through the bend to the tip, with the
     free end curling. In the water it swims mantle first by jets: a short squeeze that drives it forward, then a
     glide while the mantle refills. There the arms are eight of the same chains as a tail, trailing behind,
     drawn together by each stroke and spreading in the glide. */
  CHARACTERS.octopus = (function () {
    var legs = [], ang = [0.45, 1.15, 1.80, 2.35], nm = ['1', '2', '3', '4'];      // the last pair goes out beside the mantle, not under it
    [1, -1].forEach(function (sd) { for (var k = 0; k < 4; k++) legs.push(leg((sd > 0 ? 'R' : 'L') + nm[k], sd, [0.15 * Math.cos(ang[k]), -0.04, sd * 0.15 * Math.sin(ang[k])], [0.60 * Math.cos(ang[k]), sd * 0.60 * Math.sin(ang[k])], 0.40, 0.44, [0.2 * Math.cos(ang[k]), 1, sd * 0.3 * Math.sin(ang[k])])); });
    return {
      id: 'octopus', label: 'Octopus', kind: 'hex', L: 0.5, rootHeight: 0.24, crouchDrop: 0.4, runDrop: 0,
      vmax: 1.0, viewH: 2.3, jumpH: 0, bob: 0.5, sway: 0.5, liftWalk: 0.14, liftRun: 0.14, runStride: 1,
      legs: legs,
      // the arms move in a ripple, never more than two at a time
      gait: { walk: { phases: [0, 0.5, 0.25, 0.75, 0.5, 0, 0.75, 0.25], duty: [0.78, 0.70] }, run: null, frRun: 0.7, frMax: 1.2 },
      octo: { mantle: 0.20, head: 0.13, vswim: 3.0, arm: { n: 6, seg: 0.14, thick: [0.058, 0.016], rest: 0, curl: 0, omega: 8, zeta: 0.5, soft: 0.55, sag: 0.02, bend: 0.5, inert: 0.6 } },
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 }
    };
  })();
  /* People who are not soldiers: the same body in other clothes (the rig dresses them), with nothing in the
     hands or a case in one of them. They walk, run, crouch, jump, climb, ride, are hit and fall as a soldier does. */
  function civilian(id, label, kit) {
    var so = CHARACTERS.soldier, c = {}, k;
    for (k in so) c[k] = so[k];
    c.id = id; c.label = label; c.vmax = 5.2; c.tall = 0.053;      // they stand straighter than a soldier does
    c.swim = { v: 1.4, density: 0.98 };
    c.mount = { type: 'held', kit: kit, civil: true, omega: so.mount.omega, aimOmega: so.mount.aimOmega, min: so.mount.min, max: so.mount.max, yaw: so.mount.yaw };
    return c;
  }
  CHARACTERS.person = civilian('person', 'Person', 'hands');
  CHARACTERS.technician = civilian('technician', 'Technician', 'case');
  CHARACTERS.scientist = civilian('scientist', 'Scientist', 'hands');
  CHARACTERS.hazmat = civilian('hazmat', 'Scientist in a hazmat suit', 'hands');
  /* Gunners: the soldier's body, heavily built (the rig builds it), who come with a chaingun at the hip. (Any of the three
     bodies that bear arms can carry any weapon: a soldier a chaingun, a gunner a rifle.) */
  function gunner(id, label) {
    var so = CHARACTERS.soldier, c = {}, k;
    for (k in so) c[k] = so[k];
    c.id = id; c.label = label; c.vmax = 5.4; c.swim = { v: 1.0, density: 1.03 };
    // heavier legs stand a little wider apart
    c.legs = so.legs.map(function (l) { return leg(l.name, l.side, [l.attach[0], l.attach[1], l.side * 0.115], [l.rest[0], l.side * 0.125], l.upper, l.lower, l.pole, l.foot); });
    c.mount = { type: 'held', kit: 'chaingun', omega: so.mount.omega, aimOmega: so.mount.aimOmega, min: so.mount.min, max: so.mount.max, yaw: so.mount.yaw };
    return c;
  }
  CHARACTERS.woman = civilian('woman', 'Woman', 'hands');
  CHARACTERS.woman.sway = 1.35; CHARACTERS.woman.vmax = 5.0;      // the hips go from side to side a little more
  CHARACTERS.gunner = gunner('gunner', 'Gunner');
  /* Fish: one body plan in two sizes. L is the length from nose to the root of the tail. n links; amp, the most a
     link turns from the line of travel (at the tail, at full speed); wave, how many waves are on the body at once;
     stride, the water covered in one beat of the tail, in body lengths; deep and wide, the body's height and width;
     tail and fin, the lengths of the tail fin and the back fin; burst, a dart's speed against the top speed; idle,
     beats a second when hanging still. */
  function fish(id, label, L, vmax, o) {
    return { id: id, label: label, kind: 'fish', L: L, rootHeight: 0.5 * o.deep * L, crouchDrop: 0, runDrop: 0, vmax: vmax, viewH: Math.max(0.9, 1.2 * L), jumpH: 0, bob: 0, sway: 0,
      liftWalk: 0, liftRun: 0, runStride: 1, legs: [], gait: { walk: { phases: [0], duty: [1, 1] }, run: null, frRun: 1, frMax: 2 }, fish: o,
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 } };
  }
  CHARACTERS.fish = fish('fish', 'Fish', 0.42, 2.1, { n: 8, amp: 0.28, wave: 1.0, stride: 0.62, deep: 0.26, wide: 0.12, tail: 0.20, fin: 0.35, burst: 2.2, idle: 1.4 });
  CHARACTERS.shark = fish('shark', 'Shark', 2.4, 3.4, { n: 10, amp: 0.26, wave: 0.85, stride: 0.60, deep: 0.20, wide: 0.15, tail: 0.24, fin: 0.75, burst: 2.2, idle: 0.5 });
  CHARACTERS.commando = gunner('commando', 'Jungle commando');
  // an eel: the fish's body drawn out long, where the whole length takes part in the wave
  CHARACTERS.eel = fish('eel', 'Eel', 1.1, 1.5, { n: 14, amp: 0.36, wave: 1.7, stride: 0.42, deep: 0.075, wide: 0.06, tail: 0.04, fin: 0.25, burst: 2.0, idle: 0.6 });
  /* Bodies with no legs, on land. Both follow where the head has been: the body lies along the head's own path.
     A snake (side: 1) lays itself in bends along that path and slides through them, each part following the part
     ahead, so that the bends stay where they are on the ground. A worm (side: 0) goes by squeezing: a wave of
     shortening runs back along it; the short, thick parts grip the ground and the long, thin parts move.
     n links; thick, the body's radius in lengths; waves, how many are on the body at once; amp, a snake's bends to
     each side in lengths, or how much a worm's link shortens and lengthens; head, how high it is carried. */
  function crawler(id, label, L, vmax, o) {
    return { id: id, label: label, kind: 'worm', L: L, rootHeight: o.thick * L, crouchDrop: 0, runDrop: 0, vmax: vmax, viewH: Math.max(0.9, 0.8 * L), jumpH: 0, bob: 0, sway: 0,
      liftWalk: 0, liftRun: 0, runStride: 1, legs: [], gait: { walk: { phases: [0], duty: [1, 1] }, run: null, frRun: 1, frMax: 2 }, worm: o,
      mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 } };
  }
  CHARACTERS.snake = crawler('snake', 'Snake', 1.6, 1.8, { n: 16, side: 1, thick: 0.022, waves: 1.8, amp: 0.09, head: 0.10, strike: 0.22 });
  CHARACTERS.worm = crawler('worm', 'Worm', 0.9, 0.3, { n: 12, side: 0, thick: 0.05, waves: 1.5, amp: 0.3, head: 0.05, strike: 0 });
  /* A blob: a soft body with no parts. It is a handful of points that are drawn back, as if by springs, to the
     places they have in its own shape - turned and carried to wherever the body now is, and allowed to be squashed
     or stretched as a whole, keeping its volume (shape matching). The ground, gravity and its own rolling do the
     rest: it rolls along on its skin, sags under its weight, flattens when it lands and wobbles after.
     r, its radius at rest; stiff, how hard the points are drawn back (per second squared); damp, how fast a wobble
     dies; give, how much of a squash or stretch it lets stand (0: none, 1: all); hop, how high it jumps in radii. */
  CHARACTERS.blob = { id: 'blob', label: 'Blob', kind: 'blob', L: 0.45, rootHeight: 0.42, crouchDrop: 0, runDrop: 0, vmax: 2.2, viewH: 1.5, jumpH: 0, bob: 0, sway: 0,
    liftWalk: 0, liftRun: 0, runStride: 1, legs: [], gait: { walk: { phases: [0], duty: [1, 1] }, run: null, frRun: 1, frMax: 2 },
    blob: { r: 0.45, stiff: 600, damp: 6, give: 0.6, hop: 1.6 },
    mount: { type: 'jaw', n: 1, rate: 2, kick: 0, rise: 0, omega: 30, aimOmega: 8, min: -0.3, max: 0.5, yaw: 0.6, bodyKick: 0 } };
  // how thick each body's legs are at the foot (the radius, in metres): feet keep that far from each other
  (function () {
    var T = { soldier: 0.066, mech: 0.30, quad: 0.048, hyena: 0.045, horse: 0.05, raptor: 0.05, spider: 0.13, scorpion: 0.036, mantis: 0.027, wasp: 0.027, dragon: 0.09, octopus: 0.04,
      person: 0.06, technician: 0.064, scientist: 0.06, hazmat: 0.064, woman: 0.058, gunner: 0.081, commando: 0.077 }, k;
    for (k in T) CHARACTERS[k].thick = T[k];
  })();
  // an arm on the ground: six links of fixed length from the body to the planted tip, arching up through the bend of its leg
  function armCurve(hip, knee, foot, seg) {
    var c = [2 * knee[0] - 0.5 * (hip[0] + foot[0]), 2 * knee[1] - 0.5 * (hip[1] + foot[1]), 2 * knee[2] - 0.5 * (hip[2] + foot[2])], pts = [], i;
    for (i = 0; i <= 6; i++) { var u = i / 6, w = 1 - u; pts.push([w * w * hip[0] + 2 * w * u * c[0] + u * u * foot[0], w * w * hip[1] + 2 * w * u * c[1] + u * u * foot[1], w * w * hip[2] + 2 * w * u * c[2] + u * u * foot[2]]); }
    return reachChain(pts, hip, foot, seg, 1);
  }
  // inp.grab = { target }: the nearest arm lifts off the ground, shoots out and curls round the target ('grab' event).
  // inp.ink: a puff of ink ('ink' event), and in the water a burst of speed away from it.
  function octoTick(S, ch, inp, dt) {
    var AC = { lean: 0, tw: 0, ext: 0, load: 0, jaw: 0, alert: 0 }, a = S.act, q;
    S.actBack = 0; S.actCrouch = 0; S.inkT = Math.max(0, (S.inkT || 0) - dt);
    if (inp.grab && !a && S.mode === 'ground') a = S.act = { name: 'grab', t: 0, dur: 0.8, done: false, target: inp.grab.target ? inp.grab.target.slice() : null, arm: -1 };
    if (a && a.name === 'grab') {
      a.t += dt; q = Math.min(a.t / a.dur, 1); AC.alert = 1;
      AC.ext = smooth(0.04, 0.40, q) * (1 - smooth(0.62, 1, q)); AC.lean = 0.15 * AC.ext; S.actBack = -0.05 * AC.ext;
      if (a.t >= a.dur) S.act = null;
    }
    if (inp.ink && S.inkT <= 0) { S.inkT = 1.2; AC.ink = true; S.jaw.v += 9; }
    spring(S.jaw, 0, 14, 0.6, dt);                              // the mantle's squeeze, shared by ink and jets
    return AC;
  }
  function octoMantle(pose, c, tip, r) { pose.mantle = { c: c, tip: tip, r: r }; pose.dome = c; }
  // the mantle is soft and rides on the arms: where an arm comes up under it, it is carried that much higher
  function mantleClear(pose, O) {
    var m = pose.mantle, r0 = O.arm.thick[0], r1 = O.arm.thick[1], pass, a, k, h;
    for (pass = 0; pass < 2; pass++) {
      var pen = 0, ab = sub(m.tip, m.c), ab2 = dot(ab, ab) || 1;
      for (a = 0; a < pose.arms.length; a++) for (k = 2; k <= 7; k++) {
        // the points of the arm's second to fourth links, and half way between them
        var A = pose.arms[a], q = k % 2 ? lerp3(A[(k - 1) >> 1], A[(k + 1) >> 1], 0.5) : A[k >> 1], u = (k / 2 - 0.5) / 5;
        h = clamp(dot(sub(q, m.c), ab) / ab2, 0, 1);
        pen = Math.max(pen, m.r + lerp(r0, r1, clamp(u, 0, 1)) - len(sub(q, add(m.c, mul(ab, h)))));
      }
      if (pen <= 0) break;
      m.c = [m.c[0], m.c[1] + 1.15 * pen, m.c[2]]; m.tip = [m.tip[0], m.tip[1] + 1.15 * pen, m.tip[2]];
    }
    pose.dome = m.c;
  }

  function enterSwim(S, ch, env) {
    if (!ch.octo || S.mode !== 'ground') return false;
    letGo(S); S.mode = 'swim'; S.swim = { vm: 0, depth: 0.6 }; S.v = 0; S.a = 0; S.om = 0; S.chains = {}; S.pitch.x = S.pitch.v = 0; S.jump = null;
    S.kv = [0, 0]; S.mv = [0, 0];
    return true;
  }
  function leaveSwim(S, ch, env) { if (S.mode === 'swim') { S.swim = null; leaveLadder(S, ch, env); } }
  // inputs in the water: speed, steer or heading, depth (metres above the bottom), ink
  function stepSwim(S, ch, inp, st, env, dt) {
    var O = ch.octo, W = S.swim, i;
    S.t += dt;
    var he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0, omT = inp.heading != null ? clamp(he * 3, -1.8, 1.8) : clamp(inp.steer || 0, -1, 1) * 1.8;
    S.om += (omT - S.om) * decay(5, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    function toW(p) { var x = p[0] - S.x, z = p[2] || 0; return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]; }
    var terrain = function (lx, lz) { return env.terrain(S.px + (lx - S.x) * hc - (lz || 0) * hs, S.pz + (lx - S.x) * hs + (lz || 0) * hc); };
    var AC = octoTick(S, ch, inp, dt);
    // jets: a stroke takes the first third of the cycle; drag does the rest. Thrust is sized to give the speed asked for on average
    W.vm += (clamp(inp.speed || 0, 0, O.vswim) - W.vm) * decay(1.6, dt);
    var k = W.vm / O.vswim, P = lerp(1.5, 0.8, k), drag = 2.4;
    S.phase = frac(S.phase + dt / P);
    var stroke = S.phase < 0.32 ? Math.sin(Math.PI * S.phase / 0.32) : 0, v0 = S.v;
    S.v += (drag * W.vm / 0.204 * stroke - drag * S.v) * dt;
    if (AC.ink) S.v += 1.6;
    S.a += ((S.v - v0) / dt - S.a) * decay(30, dt);
    // depth: it climbs or sinks towards the height asked for, nose following the path
    var floor = terrain(S.x, 0), yT = floor + clamp(inp.depth === undefined ? 1.2 : inp.depth, 0.32, 8), vy = clamp((yT - S.y) * 1.6, -0.9, 0.9) * (0.35 + 0.65 * Math.min(1, S.v / 0.8 + 0.3));
    S.y = Math.max(S.y + vy * dt, floor + 0.28); S.lastY = S.y;
    spring(S.pitch, clamp(Math.atan2(vy, Math.max(S.v, 0.6)), -0.7, 0.7), 6, 1, dt);
    spring(S.bank, clamp(S.v * S.om / G * 1.5, -0.5, 0.5), 8, 1, dt);
    var cpi = Math.cos(S.pitch.x), sp2 = Math.sin(S.pitch.x);
    S.x += S.v * cpi * dt; S.px += hc * S.v * cpi * dt; S.pz += hs * S.v * cpi * dt;
    S.gRef.x = floor; S.standing = false;
    spring(S.lean, 0, 10, 1, dt); spring(S.flinch, 0, 14, 0.5, dt);
    // the body: it travels mantle first, so the mantle is ahead and the arms trail behind
    var hov = 1 - smooth(0.05, 0.5, W.vm), bobY = 0.03 * hov * Math.sin(TAU * S.t / 2.6), root = [S.x, S.y + bobY, 0.05 * hov * Math.sin(TAU * S.t / 3.7)];
    var ax = [cpi, sp2, 0], up = [-sp2, cpi, 0], squeeze = clamp(0.9 * stroke * (0.3 + 0.7 * k) + S.jaw.x * 0.3, 0, 1);
    var at = function (f, u2, z) { return [root[0] + ax[0] * f + up[0] * u2, root[1] + ax[1] * f + up[1] * u2, root[2] + (z || 0)]; };
    var pose = { kind: 'hex', root: root, pitch: S.pitch.x, crouch: 0, pack: 0, lean: 0, legs: [], axis: ax, up: up, swim: true };
    pose.back = at(-0.2, 0); pose.front = at(0.2, 0); pose.eye = at(0.02, 0.10);
    octoMantle(pose, at(0.16, 0.02), at(0.16 + 0.34 * (1 + 0.3 * squeeze), 0.03), O.mantle * (1 - 0.22 * squeeze + 0.04 * Math.sin(TAU * S.t / 1.7) * hov));
    var B = { drift: [0, 0], terrain: terrain }, spread = lerp(0.62, 0.10, smooth(0, 0.6, squeeze)) + 0.5 * hov, ang = S.pitch.x;
    pose.arms = [];
    for (i = 0; i < 8; i++) {
      var ra = TAU * (i + 0.5) / 8, sw = 0.22 * Math.sin(TAU * S.t / 2.3 + 1.9 * i) * (0.4 + 0.6 * hov);
      // hovering, the arms hang below and spread like a skirt; under way they stream straight back
      pose.arms.push(chainStep(S, 'arm' + i, O.arm, ch.L, B, at(-0.09, 0.05 * Math.sin(ra), 0.06 * Math.cos(ra)), ang,
        { lift: -(spread * Math.sin(ra) + sw) - 0.9 * hov, yaw: spread * Math.cos(ra) * (1 + 0.8 * hov) + 0.5 * sw + 0.3 * S.bank.x }, dt));
    }
    pose.tail = pose.arms[0][O.arm.n];
    pose.mounts = [{ joint: root, base: root, tip: pose.eye, dir: ax, flash: 0, side: 0 }];
    if (AC.ink) S.events.push({ type: 'ink', pos: toW(at(-0.05, -0.05)), dir: [-hc * cpi, -sp2, -hs * cpi] });
    S.local = pose; S.local.heading = S.h;
    S.stats = { Fr: 0, stride: S.v * P, period: P, duty: 0.32, run: 0, phases: [0], v: S.v, gait: W.vm > 0.08 ? 'Swim' : 'Hover', steps: 60 / P, air: 0, heading: S.h, turn: S.om, action: null };
    S.pose = poseToWorld(S.local, { ox: S.x, px: S.px, pz: S.pz, c: hc, s: hs });
  }

  // ------------------------------------------------------------------ flying
  /* Wings and flight. A flier has a wingbeat whose rate goes with how hard it is working (climbing, or flying
     slowly), a body that heaves with every stroke, a nose that follows its path, and a bank into every turn.
     Small fliers can hang in the air; big ones cannot and must keep their speed up, and they glide when going
     fast or coming down. Legs hang or tuck and trail a little; tails and necks are the same chains as on the
     ground. On the ground the wings are folded along the body. */
  function wingPose(ch, root, ax, up, fa, fa2, fold) {
    var F = ch.fly, out = [], sw0 = F.sweep || 0.15;
    [1, -1].forEach(function (s) {
      var wr = [root[0] + ax[0] * F.at[0] + up[0] * F.at[1], root[1] + ax[1] * F.at[0] + up[1] * F.at[1], root[2] + s * F.at[2]];
      // spread: out to the side, raised by the stroke angle; folded: swept back along the body
      function dir(a, sweep) { var c = Math.cos(a), sn = Math.sin(a), ss = Math.sin(sweep); return [up[0] * sn - ax[0] * ss * c, up[1] * sn - ax[1] * ss * c, s * c * Math.cos(sweep)]; }
      // (folded like a Z: the arm lies back along the body and the hand doubles forward over it, so no bone changes length)
      var d1 = dir(lerp(fa, 0.22, fold), lerp(sw0, 1.40, fold)), d2 = dir(lerp(fa2, 0.30, fold), lerp(sw0 + 0.2, F.zfold === false ? 1.5 : -1.25, fold));
      var mid = add(wr, mul(d1, F.w1)), tip = add(mid, mul(d2, F.w2));
      // which way the membrane hangs from each bone: behind it when spread, in against the body when folded
      function hang(dv) { var t = [s * (dv[1] * up[2] - dv[2] * up[1]), s * (dv[2] * up[0] - dv[0] * up[2]), s * (dv[0] * up[1] - dv[1] * up[0])], tl = len(t) || 1; return mul(t, 1 / tl); }
      out.push({ root: wr, mid: mid, tip: tip, t1: hang(d1), t2: hang(d2), chord: F.chord, side: s });
    });
    return out;
  }
  // roll a whole pose about a line (the body's long axis): points turn about it, directions just turn
  function rollPose(o, c, ax, ang, key) {
    if (Array.isArray(o)) {
      if (o.length === 3 && typeof o[0] === 'number') {
        var v = DIR_KEYS[key] ? o : sub(o, c), cs = Math.cos(ang), sn = Math.sin(ang), dp = dot(ax, v) * (1 - cs);
        var r = [v[0] * cs + (ax[1] * v[2] - ax[2] * v[1]) * sn + ax[0] * dp, v[1] * cs + (ax[2] * v[0] - ax[0] * v[2]) * sn + ax[1] * dp, v[2] * cs + (ax[0] * v[1] - ax[1] * v[0]) * sn + ax[2] * dp];
        return DIR_KEYS[key] ? r : add(c, r);
      }
      return o.map(function (q) { return rollPose(q, c, ax, ang, key); });
    }
    if (o && typeof o === 'object') { var out = {}; for (var k in o) out[k] = rollPose(o[k], c, ax, ang, k); return out; }
    return o;
  }
  function enterFly(S, ch, env) {
    if (!ch.fly || S.mode !== 'ground') return false;
    letGo(S); S.mode = 'fly'; S.fly = { vy: 0, effort: 0.6 }; S.om = 0; S.jump = null; S.kv = [0, 0]; S.mv = [0, 0]; S.a = 0; S.reachDrop = 0;
    return true;
  }
  function leaveFly(S, ch, env) { if (S.mode === 'fly') { S.fly = null; leaveLadder(S, ch, env); } }
  // inputs in the air: speed, steer or heading, height (metres above the ground), aim, and the creature's own attacks
  function stepFly(S, ch, inp, st, env, dt) {
    var F = ch.fly, W = S.fly, L = ch.L, i;
    S.t += dt;
    var he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0, omT = inp.heading != null ? clamp(he * 2.5, -F.turn, F.turn) : clamp(inp.steer || 0, -1, 1) * F.turn;
    S.om += (omT - S.om) * decay(4, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    function toW(p) { var x = p[0] - S.x, z = p[2] || 0; return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]; }
    function toL(p) { var x = p[0] - S.px, z = (p[2] || 0) - S.pz; return [S.x + x * hc + z * hs, p[1], -x * hs + z * hc]; }
    var terrain = function (lx, lz) { return env.terrain(S.px + (lx - S.x) * hc - (lz || 0) * hs, S.pz + (lx - S.x) * hs + (lz || 0) * hc); };
    // speed: a big flier cannot go slower than its wings will carry it
    var vT = clamp(inp.speed || 0, F.hover ? 0 : F.vmin, F.vmax), dv = clamp(vT - S.v, -F.acc * dt, F.acc * dt);
    S.a += (dv / dt - S.a) * decay(12, dt); S.v += dv;
    var floor = terrain(S.x, 0), yT = floor + clamp(inp.height === undefined ? F.height : inp.height, F.low, 40);
    W.vy += (clamp((yT - S.y) * 1.3, -F.sink, F.climb) - W.vy) * decay(3, dt);
    S.y = Math.max(S.y + W.vy * dt, floor + F.low * 0.8); S.lastY = S.y; S.gRef.x = floor; S.standing = false;
    // how hard the wings work: more to climb and to fly slowly, less at speed or coming down, where a glider stops beating
    var slow = F.hover ? 1 - 0.4 * S.v / F.vmax : 1 - (S.v - F.vmin) / (F.vmax - F.vmin);
    W.effort += (clamp(0.35 + 0.5 * slow + 0.6 * W.vy / F.climb, 0, 1.3) - W.effort) * decay(4, dt);
    var glide = F.glide ? 1 - smooth(0.18, 0.42, W.effort) : 0, ampK = (0.55 + 0.45 * Math.min(W.effort, 1)) * (1 - 0.88 * glide), freq = F.beat * (0.75 + 0.45 * W.effort);
    S.phase = frac(S.phase + dt * freq);
    var ph = TAU * S.phase, fa = F.amp * ampK * Math.sin(ph) + 0.14 * glide, fa2 = F.amp * ampK * 1.15 * Math.sin(ph - 0.8) - 0.3 * ampK * Math.max(0, Math.cos(ph)) + 0.05 * glide;
    var heave = -F.heave * ampK * Math.cos(ph - TAU / 4);       // the body rises through each downstroke
    spring(S.pitch, clamp(F.pitch0 + 0.7 * Math.atan2(W.vy, Math.max(S.v, 0.4 * F.vmax)) + (F.slowPitch || 0) * smooth(0.55, 1, slow), -0.8, 1.0), 5, 1, dt);      // flying slowly, a big flier rears up
    spring(S.bank, clamp(Math.atan(S.v * S.om / G) + 0.25 * S.om, -1.0, 1.0), 6, 1, dt);
    var cp = Math.cos(S.pitch.x), sn = Math.sin(S.pitch.x), ca = Math.cos(S.pitch.x - F.pitch0);
    S.x += S.v * dt; S.px += hc * S.v * dt; S.pz += hs * S.v * dt;
    var hov = F.hover ? 1 - smooth(0.05, 0.5, S.v / F.vmax) : 0;
    var root = [S.x, S.y + heave + 0.02 * L * hov * Math.sin(TAU * S.t / 1.9), 0.05 * L * hov * Math.sin(TAU * S.t / 2.7)], ax = [cp, sn, 0], up = [-sn, cp, 0];
    // legs: they hang (or are held tucked) under the body and swing back when it speeds up
    var legs = ch.legs.map(function (ld, k) {
      var at = ld.attach, len2 = ld.upper + ld.lower, hip = [root[0] + ax[0] * at[0] + up[0] * at[1], root[1] + ax[1] * at[0] + up[1] * at[1], at[2]];
      var lag = clamp(-0.03 * S.a, -0.2, 0.2) + 0.03 * Math.sin(TAU * S.t / 1.3 + 1.7 * k), hx = (F.hang[0] + lag) * len2, hy = F.hang[1] * len2;
      var foot = [hip[0] + hx, hip[1] + hy, at[2] + ld.side * 0.3 * Math.abs(ld.rest[1] - at[2])];
      var kj = ik2(hip, foot, ld.upper, ld.lower, [ld.pole[0], ld.pole[1], ld.pole[2]]);
      return { hip: hip, knee: kj.mid, ankle: kj.end, ball: kj.end, heel: null, toe: null, planted: false, target: null, side: ld.side };
    });
    var Tn0 = TAU * Math.sqrt(L / G);
    var pose = upperBody(S, ch, inp, st, dt, legs, {
      root: root, pitch: S.pitch.x, gp: { run: F.hover ? 0.3 : 1, gal: 0, moving: 1 - hov, Tn: Tn0, Fr: 0 }, Tn: Tn0, idle: hov, P: idlePeriod(ch), bank: 0, sway0: 0,
      aim: inp.aim ? toL([inp.aim[0], inp.aim[1], inp.aim.length > 2 ? inp.aim[2] : S.pz]) : null, prep: 0, leanBase: 0, toL: toL, toW: toW, terrain: terrain, flex: 0, drift: [0, 0]
    });
    pose.wings = wingPose(ch, root, ax, up, fa, fa2, 0); pose.flying = true;
    S.local = rollPose(pose, root, ax, S.bank.x); S.local.heading = S.h;
    var period = 1 / freq;
    S.stats = { Fr: 0, stride: S.v * period, period: period, duty: 0.5, run: 0, phases: [0], v: S.v, gait: glide > 0.6 ? 'Glide' : S.v < 0.08 * F.vmax && F.hover ? 'Hover' : 'Fly', steps: 60 * freq, air: 1, heading: S.h, turn: S.om, action: S.act ? S.act.name : null };
    S.pose = poseToWorld(S.local, { ox: S.x, px: S.px, pz: S.pz, c: hc, s: hs });
  }

  // ----------------------------------------------------------------- ladder
  // Hands and feet each hold a real rung. A limb lets go, reaches for the rung
  // nearest to where it wants to be, and the body is carried by the other three.
  var LAD_PH = [0, 0.5, 0.55, 0.05], LAD_OFF = [0.62, 0.62, -0.60, -0.60], LAD_DUTY = 0.62;
  function nearestRung(lad, y, kmin) {
    var k0 = Math.round((y - lad.y0) / lad.spacing), best = k0, bd = 1e9;
    for (var k = k0 - 2; k <= k0 + 2; k++) { var d = Math.abs(lad.rung(k) - y); if (d < bd) { bd = d; best = k; } }
    return Math.max(best, kmin);
  }
  function enterLadder(S, ch, env) {
    letGo(S);
    var lad = env.ladder;
    S.ladFrame = frameNow(S);                     // the ladder stands where the body faced it; lad.x is measured in that frame
    S.mode = 'ladder'; S.jump = null; S.hop.x = S.hop.v = 0; S.airB = 0; S.om = 0; S.kv = [0, 0]; S.act = null; S.twist.x = S.twist.v = 0;
    var y = lad.y0 + ch.rootHeight + 0.75;
    S.lad = { y: y, limbs: [] };
    for (var i = 0; i < 4; i++) {
      var k = nearestRung(lad, y + LAD_OFF[i] + (i % 2 ? 0.15 : -0.15) * (i < 2 ? 1 : -1), -99);
      S.lad.limbs.push({ k: k, swing: null, psi: frac(S.phase + LAD_PH[i]) });
    }
    S.v = 0;
  }
  function leaveLadder(S, ch, env) {
    S.mode = 'ground'; S.lad = null; S.v = 0; S.standing = true; S.reachDrop = 0; S.jump = null; S.hop.x = S.hop.v = 0; S.airB = 0;
    S.om = 0; S.kv = [0, 0]; S.bank.x = S.bank.v = 0; S.side.x = S.side.v = 0; S.ladFrame = null;
    S.mv = [0, 0]; S.actCrouch = 0; S.actBack = 0; calm(S); S.chains = {}; S.ride = null; S.vl = null; S.tv = [1, 0]; S.guard.x = S.guard.v = 0; S.stance.x = S.stance.v = 0;
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    S.gRef.x = env.terrain(S.px, S.pz); S.gRef.v = 0; S.y = S.lastY = S.gRef.x + ch.rootHeight;
    for (var i = 0; i < S.legs.length; i++) {
      var r = ch.legs[i].rest;
      S.legs[i] = { ball: [S.x + r[0], env.terrain(S.px + r[0] * hc - r[1] * hs, S.pz + r[0] * hs + r[1] * hc), r[1]], swing: null, alpha: 0, strike: sp(0), join: null, slope: 0, fwd: 0, drop: 0, refY: S.gRef.x, w: null, hd: S.h };
    }
  }
  // stand a character somewhere in the world, facing a given way, feet on the ground there
  function place(S, ch, env, x, z, heading) {
    S.px = x; S.pz = z || 0; S.h = heading || 0; S.act = null; S.carry = null; S.swim = null; S.worm = null; S.blob = null; leaveLadder(S, ch, env);
    if (ch.fish) { S.mode = 'swim'; S.y = S.lastY = S.gRef.x + 1.5 * ch.L; }
  }
  function stepLadder(S, ch, inp, st, env, dt) {
    var lad = env.ladder, Ld = S.lad, i;
    S.t += dt;
    S.crouch += (0 - S.crouch) * decay(6, dt);
    var vc = clamp((inp.speed || 0) * 0.3, 0, 1.3);
    S.v += clamp(vc - S.v, -2 * dt, 2 * dt);
    var T = 2 * lad.spacing / Math.max(S.v, 0.05);
    var moving = S.v > 0.03;
    if (moving) S.phase = frac(S.phase + dt / T);
    Ld.y += S.v * dt;
    var px = lad.x - 0.36 + 0.012 * Math.sin(2 * TAU * S.phase), pz = 0.02 * Math.sin(TAU * S.phase);
    var pts = [];
    for (i = 0; i < 4; i++) {
      var lm = Ld.limbs[i], hand = i < 2, side = i % 2 === 0 ? 1 : -1;
      var psi = frac(S.phase + LAD_PH[i]);
      if (!lm.swing && moving && psi >= LAD_DUTY && lm.psi < LAD_DUTY) {
        var dur = (1 - LAD_DUTY) * T;
        var want = Ld.y + S.v * dur + LAD_OFF[i] + S.v * LAD_DUTY * T * 0.5;
        lm.swing = { s: 0, dur: dur, from: lm.k, to: nearestRung(lad, want, lm.k + 1) };
      }
      lm.psi = psi;
      var z = side * (hand ? 0.13 : 0.11), x0 = lad.x - (hand ? 0 : 0.0);
      var p = [x0, lad.rung(lm.k), z];
      if (lm.swing) {
        var sw = lm.swing; sw.s += dt / sw.dur;
        if (sw.s >= 1) { lm.k = sw.to; lm.swing = null; p = [x0, lad.rung(lm.k), z]; S.events.push({ type: 'grip', limb: i }); }
        else {
          var e = ease(sw.s, st.snap), arc = Math.sin(Math.PI * sw.s);
          p = [x0 - (hand ? 0.10 : 0.13) * arc * st.step, lerp(lad.rung(sw.from), lad.rung(sw.to), e) + 0.02 * arc, z];
        }
      }
      pts.push({ p: p, held: !lm.swing });
    }
    S.x = px; S.y = Ld.y; S.lastY = S.y;
    var wr = l2w(S.ladFrame, [px, 0, 0]); S.px = wr[0]; S.pz = wr[2];
    var root = [px, Ld.y, pz], legs = [];
    for (i = 0; i < 2; i++) {
      var ld = ch.legs[i], F = ld.foot, ball = pts[2 + i].p;
      var hip = [root[0] + ld.attach[0], root[1] + ld.attach[1], root[2] + ld.attach[2]];
      var ankle = [ball[0] - F.fb, ball[1] + F.ah, ball[2]];
      var k = ik2(hip, ankle, ld.upper, ld.lower, [0.35, 0.1, ld.side]);
      legs.push({
        hip: hip, knee: k.mid, ankle: k.end, heel: [ball[0] - F.fb - F.hb, ball[1], ball[2]],
        toe: [ball[0] + F.toe, ball[1], ball[2]], ball: ball, planted: pts[2 + i].held, target: null, side: ld.side
      });
    }
    fireControl(S, ch, { fire: false }, dt);
    spring(S.lean, 0.15, 12, 1, dt);
    spring(S.armed, 0, 14, 1, dt);
    spring(S.pack, 0, 30, 0.4, dt);
    var lean = S.lean.x, u = [Math.sin(lean), Math.cos(lean), 0], f = [Math.cos(lean), -Math.sin(lean), 0];
    var Tt = ch.torso, A = ch.arms;
    var chest = [root[0] + u[0] * Tt.len, root[1] + u[1] * Tt.len, root[2] * 0.5];
    var head = [chest[0] + 0.03, chest[1] + Tt.neck + Tt.headR * 0.7, chest[2]];
    var arms = [];
    for (i = 0; i < 2; i++) {
      var sd = i === 0 ? 1 : -1;
      var sh = add(chest, mul(u, -0.04)); sh[2] = chest[2] + sd * Tt.shoulderW;
      var ka = ik2(sh, pts[i].p, A.upper, A.lower, [-0.4, -1, sd * 0.7]);
      arms.push({ shoulder: sh, elbow: ka.mid, hand: ka.end, side: sd });
    }
    // the weapons go to their stowed places: the rifle across the back, pistols in their holsters
    var kit = heldKit(S, ch), props = [];
    if (kit) for (i = 0; i < kit.props.length; i++) {
      var Hh = holdOf(S, ch, kit.props[i]), pl = mixPlace(stowPlace(kit.props[i], i, root, u, f, chest[2]), readyPlace(kit.props[i], i, chest, u, f, 0, 0, ch, 0, Hh, 0), S.armed.x);
      var w = propAt(kit.props[i], pl.o, pl.th, pl.z, pl.yaw, Hh ? Hh.fore : 0, ch, pl.roll); w.stow = 1 - S.armed.x; if (!(S.ammo[i] > 0)) unload(w, ch); props.push(w);
    }
    S.local = {
      kind: 'biped', heading: S.h, root: root, pitch: 0, lean: lean, legs: legs, crouch: 0, pack: 0, chest: chest, head: head,
      gaze: [Math.cos(0.5), Math.sin(0.5), 0], arms: arms, u: u, f: f,
      props: props
    };
    S.pose = poseToWorld(S.local, S.ladFrame);
    S.stats = { Fr: 0, stride: 2 * lad.spacing, period: T, duty: LAD_DUTY, run: 0, phases: LAD_PH, v: S.v, gait: moving ? 'Climb' : 'Holding', steps: moving ? 240 / T : 0, air: 0 };
  }

  // ------------------------------------------------------------------- ledge
  /* Hanging from an edge and climbing up onto it. M.grabLedge(S, ch, env, [x, y, z]) takes hold of the lip of
     a ledge at that point in the world (the wall is in front of the body, the top runs on ahead). The body
     hangs by its hands with its feet against the wall. inp.climb pulls it up: chin to the edge, chest over,
     a knee up, stand. inp.drop lets go. The game's ground function must know the top of the ledge, since
     that is where the feet end up. */
  function grabLedge(S, ch, env, edge) {
    if (ch.kind !== 'biped' || (S.mode !== 'ground' && S.mode !== 'ladder')) return false;
    letGo(S);
    S.ladFrame = frameNow(S);
    var e = w2l(S.ladFrame, edge);
    S.mode = 'ledge'; S.jump = null; S.hop.x = S.hop.v = 0; S.airB = 0; S.om = 0; S.kv = [0, 0]; S.mv = [0, 0]; S.act = null; S.twist.x = S.twist.v = 0; S.vl = null;
    S.ledge = { ex: e[0], ey: e[1], stage: 'hang', t: 0, sw: sp(clamp(0.12 * S.v, 0, 0.5)), top: false };
    S.v = 0; S.a = 0; S.events.push({ type: 'grab', what: 'ledge' });
    return true;
  }
  function stepLedge(S, ch, inp, st, env, dt) {
    var Lg = S.ledge, T = ch.torso, A = ch.arms, k = ch.L / 0.92, ex = Lg.ex, ey = Lg.ey, i, q = 0;
    S.t += dt; Lg.t += dt;
    S.crouch += (0 - S.crouch) * decay(6, dt);
    if (Lg.stage === 'hang') {
      if (inp.drop) { S.ledge = null; leaveLadder(S, ch, env); S.events.push({ type: 'drop', what: 'ledge' }); return stepGround(S, ch, { speed: 0 }, st, env, dt); }
      if ((inp.climb || inp.jump) && Lg.t > 0.25) { Lg.stage = 'up'; Lg.t = 0; }
    }
    var dur = 1.5 * Math.sqrt(k);
    if (Lg.stage === 'up') q = Math.min(Lg.t / dur, 1);
    spring(Lg.sw, 0, 5.5, 0.25, dt);                        // the swing left over from arriving dies away
    // where the chest is, and how far the back leans: hanging; pulled up; over the edge; standing on top
    var a = smooth(0, 0.38, q), b = smooth(0.33, 0.62, q), c = smooth(0.56, 1, q), sway = 0.02 * Math.sin(TAU * S.t / 2.6) * (1 - a);
    var lean = lerp(lerp(lerp(0.10, 0.36, a), 0.62, b), 0.06, c) - 0.5 * Lg.sw.x * (1 - a);
    var u = [Math.sin(lean), Math.cos(lean), 0], f = [Math.cos(lean), -Math.sin(lean), 0];
    var top = [ex + 0.22 * k + u[0] * T.len, ey + ch.rootHeight + u[1] * T.len];
    var cx = lerp(lerp(lerp(ex - 0.20 * k, ex - 0.13 * k, a), ex + 0.10 * k, b), top[0], c) - 0.3 * Lg.sw.x * (1 - a);
    var cy = lerp(lerp(lerp(ey - 0.43 * k, ey + 0.10 * k, a), ey + 0.56 * k, b), top[1], c) + sway;
    var chest = [cx, cy, 0], root = [cx - u[0] * T.len, cy - u[1] * T.len, 0];
    var head = [chest[0] + Math.sin(lean * 0.4) * (T.neck + T.headR * 0.7), chest[1] + Math.cos(lean * 0.4) * (T.neck + T.headR * 0.7), 0];
    // hands: on the lip, pressing down on it as the body comes over, and off it at the end
    var arms = [], legs = [], off = smooth(0.68, 0.92, q);
    for (i = 0; i < 2; i++) {
      var sd = i === 0 ? 1 : -1, sh = add(chest, mul(u, -0.04)); sh[2] = sd * T.shoulderW;
      var grip = [ex - 0.01, ey + 0.02, sd * 0.17], loose = [sh[0] + 0.05, sh[1] - 0.50 * k, sd * 0.24];
      var ka = ik2(sh, lerp3(grip, loose, off), A.upper, A.lower, lerp3([-0.3, -1, sd * 0.6], [-0.8, 0.6, sd * 0.7], b * (1 - off)));
      arms.push({ shoulder: sh, elbow: ka.mid, hand: ka.end, side: sd });
    }
    // feet: toes on the wall while hanging and pulling; then one foot up onto the top, then the other
    for (i = 0; i < 2; i++) {
      var ld = ch.legs[i], F = ld.foot, hip = [root[0] + ld.attach[0], root[1] + ld.attach[1], ld.attach[2]];
      var wall = [ex - 0.03 - F.toe, hip[1] - lerp(0.95, 0.74, a) * ch.L + (i ? 0.05 : 0) * k - 0.25 * Lg.sw.x, ld.attach[2]];
      wall[0] -= 0.35 * Math.max(0, Lg.sw.x);
      var on = smooth(i ? 0.62 : 0.40, i ? 0.86 : 0.64, q), up = [ex + (i ? 0.20 : 0.10) * k + (i ? 0.02 : 0.04), ey, ld.rest[1]];
      var ball = lerp3(wall, up, on); ball[1] += 0.16 * k * Math.sin(Math.PI * on); ball[0] -= 0.12 * k * Math.sin(Math.PI * on);
      var ankle = [ball[0] - F.fb, ball[1] + F.ah, ball[2]], kl = ik2(hip, ankle, ld.upper, ld.lower, [1, 0.2, ld.side * 0.4]);
      if (kl.mid[0] > ex - 0.09 * k && kl.mid[1] < ey) {     // a knee that would go into the wall turns outwards instead
        var lo = 0, hi = 1.45, kk, j;
        for (j = 0; j < 7; j++) { var ph = 0.5 * (lo + hi); kk = ik2(hip, ankle, ld.upper, ld.lower, [Math.cos(ph), 0.2, ld.side * (0.4 + Math.sin(ph))]); if (kk.mid[0] > ex - 0.09 * k) lo = ph; else hi = ph; }
        kl = ik2(hip, ankle, ld.upper, ld.lower, [Math.cos(hi), 0.2, ld.side * (0.4 + Math.sin(hi))]);
      }
      legs.push({ hip: hip, knee: kl.mid, ankle: kl.end, heel: [ball[0] - F.fb - F.hb, ball[1], ball[2]], toe: [ball[0] + F.toe, ball[1], ball[2]], ball: ball, planted: on <= 0 || on >= 1, target: null, side: ld.side });
    }
    fireControl(S, ch, { fire: false }, dt);
    spring(S.lean, lean, 12, 1, dt); spring(S.armed, 0, 14, 1, dt); spring(S.pack, 0, 30, 0.4, dt);
    var kit = heldKit(S, ch), props = [];
    if (kit) for (i = 0; i < kit.props.length; i++) {
      var Hh = holdOf(S, ch, kit.props[i]), pl = mixPlace(stowPlace(kit.props[i], i, root, u, f, 0), readyPlace(kit.props[i], i, chest, u, f, 0, 0, ch, 0, Hh, 0), S.armed.x);
      var w = propAt(kit.props[i], pl.o, pl.th, pl.z, pl.yaw, Hh ? Hh.fore : 0, ch, pl.roll); w.stow = 1 - S.armed.x; if (!(S.ammo[i] > 0)) unload(w, ch); props.push(w);
    }
    S.x = root[0]; S.y = root[1]; S.lastY = S.y;
    var wr = l2w(S.ladFrame, [root[0], 0, 0]); S.px = wr[0]; S.pz = wr[2];
    S.local = { kind: 'biped', heading: S.h, root: root, pitch: 0, lean: lean, legs: legs, crouch: 0, pack: 0, chest: chest, head: head,
      gaze: [Math.cos(0.45 * (1 - c)), Math.sin(0.45 * (1 - c)), 0], arms: arms, u: u, f: f, props: props };
    S.pose = poseToWorld(S.local, S.ladFrame);
    S.stats = { Fr: 0, stride: 0, period: dur, duty: 1, run: 0, phases: [0, 0.5], v: 0, gait: Lg.stage === 'hang' ? 'Hanging' : 'Climbing up', steps: 0, air: 0 };
    if (q >= 1) { S.ledge = null; leaveLadder(S, ch, env); S.events.push({ type: 'top' }); }      // on its feet on the top: the ground code takes over
  }


  /* ------------------------------------------------------------------------------------------------ water
     Swimming for bodies with arms and legs. What holds a swimmer up is the water it pushes aside: the part of the
     body under the surface, over its density, against its weight - so a body lighter than water floats with a
     little of itself out, and how much it keeps out beyond that it has to work for. Coming in from a height it goes
     under by its own speed and comes back up. Under way it lies along the surface and pulls with one arm after the
     other, the legs beating; standing still it treads water upright; where the bottom comes up it stands.
     Inputs: speed, steer or heading, dive (metres under the surface to swim at; 0 or nothing: at the surface). */
  function waterAt(env, x, z) { var w = env.water ? env.water(x, z) : null; return w == null ? -1e9 : w; }
  // how deep the water has to be for a swimmer to come off its feet: up to the collarbone
  function floatDepth(ch) { return ch.rootHeight + 0.72 * ch.torso.len; }
  function toSwim(S, ch, env, vy, y) {
    var v = S.v, wy = waterAt(env, S.px, S.pz);
    letGo(S); S.act = null;
    S.mode = 'swim'; S.swim = { vy: vy || 0, pit: sp(0.10), k: 0, t: 0 }; S.jump = null; S.hop.x = S.hop.v = 0; S.reachDrop = 0; S.airB = 0;
    S.y = S.lastY = y; S.v = v; S.standing = false; S.vl = null; S.stun = 0; S.wade = 1;
    if (vy < -1) S.events.push({ type: 'splash', pos: [S.px, wy, S.pz], v: -vy, depth: wy - env.terrain(S.px, S.pz) });
  }
  function stepSwimBody(S, ch, inp, st, env, dt) {
    var W = S.swim, T = ch.torso, A = ch.arms, Q = ch.swim, k = ch.L / 0.92, i;
    S.t += dt; W.t += dt;
    var he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0, omT = inp.heading != null ? clamp(he * 2.5, -1.3, 1.3) : clamp(inp.steer || 0, -1, 1) * 1.3;
    S.om += (omT - S.om) * decay(4, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    var terrain = function (lx, lz) { return env.terrain(S.px + (lx - S.x) * hc - (lz || 0) * hs, S.pz + (lx - S.x) * hs + (lz || 0) * hc); };
    var wy = waterAt(env, S.px, S.pz), floor = terrain(S.x, 0), deep = wy - floor, dOut = floatDepth(ch) - 0.22 * T.len;
    // the bottom has come up (or the water gone): on its feet again, the legs taking what is left of the motion
    if (deep < dOut && (W.pit.x < 0.45 || deep < 0.6 * dOut)) {
      var y0 = S.y, v0 = S.v, vy0 = W.vy;
      S.swim = null; leaveLadder(S, ch, env);
      S.v = v0; S.standing = false; S.hop.x = clamp(y0 - (S.gRef.x + ch.rootHeight), -0.45 * ch.rootHeight, 0.6 * ch.rootHeight); S.hop.v = clamp(vy0, -2, 2); S.t -= dt;
      return stepGround(S, ch, inp, st, env, dt);
    }
    // how hard it swims, and the stroke: one arm, then the other
    var shallow = smooth(dOut, floatDepth(ch) + 0.35 * k, deep);
    W.k += (clamp(inp.speed || 0, 0, Q.v) / Q.v * (0.35 + 0.65 * shallow) - W.k) * decay(2.2, dt);
    var P = lerp(1.9, 1.15, W.k) * Math.sqrt(k), va = S.v;
    S.phase = frac(S.phase + dt / P);
    S.v += 1.6 * (W.k * Q.v * (1 + 0.30 * Math.cos(2 * TAU * S.phase)) - S.v) * dt;
    S.a += ((S.v - va) / dt - S.a) * decay(30, dt);
    // up and down: the water pushed aside, the weight, the water's drag, and what the swimmer adds to keep its place
    var pit = W.pit.x, cp = Math.cos(pit), sn = Math.sin(pit), th = 0.24 * k, up2 = T.len + T.neck + 2 * T.headR;
    var topOf = cp * up2 + 0.5 * th * Math.abs(sn), top = S.y + topOf, bot = S.y - Math.max(cp, 0) * ch.rootHeight - 0.5 * th * Math.abs(sn);
    var under = clamp((wy - bot) / (top - bot), 0, 1), dive = clamp(inp.dive || 0, 0, Math.max(0, deep - 0.6 * k));
    var yT = dive > 0.25 * k ? wy - dive : wy + lerp(0.22, 0.13, Math.abs(sn)) * k - topOf;
    // what the swimmer adds: what its weight is short of being carried, and a push towards where it wants to be - as far as its strength goes, and only with what of it is in the water
    var Lm = (0.30 + 0.45 * Math.max(W.k, 0.4)) * G * under, lift = clamp(G * (1 - under / Q.density) + 10 * (yT - S.y) - 5 * W.vy, -Lm, Lm);
    W.vy += (G * (under / Q.density - 1) + lift - under * (lerp(0.9, 2.4, Math.abs(sn)) * W.vy * Math.abs(W.vy) + 1.2 * W.vy)) * dt;      // (feet first it goes through the water far more easily than flat)
    W.work = Math.abs(lift) / G;
    S.y += W.vy * dt;
    if (S.y < floor + 0.30 * k) { S.y = floor + 0.30 * k; W.vy = Math.max(W.vy, 0); }
    S.lastY = S.y; S.gRef.x = floor; S.standing = false; W.sub = under;
    // lying along the surface when under way, upright when not; nose down to go down
    var go = smooth(0.10, 0.45, S.v / Q.v) * shallow, pT = lerp(0.10, 1.30, go);
    if (dive > 0.25 * k) pT += clamp((S.y - yT) * 1.2, -0.5, 0.5) * go;
    spring(W.pit, pT, 4.5, 1, dt);
    S.x += S.v * dt; S.px += hc * S.v * dt; S.pz += hs * S.v * dt;
    spring(S.lean, 0, 10, 1, dt); spring(S.flinch, 0, 14, 0.5, dt); spring(S.armed, 0, 14, 1, dt); spring(S.pack, 0, 30, 0.4, dt);
    fireControl(S, ch, { fire: false }, dt);
    // the body
    pit = W.pit.x; cp = Math.cos(pit); sn = Math.sin(pit);
    var u = [sn, cp, 0], f = [cp, -sn, 0], tread = 1 - go, bobY = 0.02 * k * tread * Math.sin(TAU * 2 * S.phase);
    var root = [S.x, S.y + bobY, 0], chest = add(root, mul(u, T.len)), ha = pit - 0.62 * sn * go;
    var head = [chest[0] + Math.sin(ha) * (T.neck + T.headR * 0.7), chest[1] + Math.cos(ha) * (T.neck + T.headR * 0.7), 0];
    var roll = 0.45 * go * Math.sin(TAU * S.phase), arms = [], legs = [];
    for (i = 0; i < 2; i++) {
      var sd = i === 0 ? 1 : -1, q = frac(S.phase + 0.5 * i), al, dp, lat, a2;
      var sh = add(add(chest, mul(u, -0.04)), add(mul(f, sd * T.shoulderW * Math.sin(roll)), [0, 0, sd * T.shoulderW * Math.cos(roll)]));
      // the pull under the body, from as far ahead as the arm goes to the hip; then back over the water, elbow high
      if (q < 0.55) { a2 = q / 0.55; al = lerp(0.60, -0.50, smooth(0, 1, a2)); dp = 0.10 + 0.26 * Math.sin(Math.PI * a2); lat = 0.10; }
      else { a2 = (q - 0.55) / 0.45; al = lerp(-0.50, 0.60, smooth(0, 1, a2)); dp = 0.02 - 0.16 * Math.sin(Math.PI * a2); lat = 0.22; }
      var crawl = add(add(sh, mul(u, al * k)), add(mul(f, dp * k), [0, 0, sd * lat * k]));
      // treading: the hands scull out and in, in front of the chest
      var sc = Math.sin(TAU * W.t / (1.1 * Math.sqrt(k)) + i * Math.PI), scull = add(add(sh, mul(u, -0.12 * k)), add(mul(f, (0.26 + 0.04 * sc) * k), [0, 0, sd * (0.26 + 0.14 * sc) * k]));
      var ka = ik2(sh, lerp3(scull, crawl, go), A.upper, A.lower, add(mul(f, -0.5), add(mul(u, -0.3), [0, 0, sd * 0.9])));
      arms.push({ shoulder: sh, elbow: ka.mid, hand: ka.end, side: sd });
    }
    for (i = 0; i < 2; i++) {
      var ld = ch.legs[i], F = ld.foot, at = ld.attach, hip = add(add(root, mul(f, at[0])), add(mul(u, at[1]), [0, 0, at[2]]));
      // under way the legs beat, three beats to an arm's stroke; treading they push down by turns, knees coming up
      var beat = Math.sin(TAU * 3 * S.phase + i * Math.PI), push = Math.sin(TAU * W.t / (0.9 * Math.sqrt(k)) + i * Math.PI);
      var kk = lerp(0.42 * push + 0.20, 0.26 * beat, go), reach = lerp(0.80 + 0.12 * push, 0.95 - 0.04 * beat, go) * (ld.upper + ld.lower);
      var dl = add(mul(u, -Math.cos(kk)), mul(f, Math.sin(kk))), ankle = add(hip, mul(dl, reach)), kl = ik2(hip, ankle, ld.upper, ld.lower, add(f, [0, 0, ld.side * 0.2]));
      var fd = sub(kl.end, kl.mid), fl = len(fd) || 1; fd = mul(fd, 1 / fl);
      var fd2 = add(mul(fd, lerp(0.75, 1, go)), mul(f, lerp(0.65, 0, go))), fl2 = len(fd2) || 1; fd2 = mul(fd2, 1 / fl2);      // toes pointed when beating, feet flat when treading
      var ball = add(kl.end, mul(fd2, Math.sqrt(F.fb * F.fb + F.ah * F.ah)));
      legs.push({ hip: hip, knee: kl.mid, ankle: kl.end, heel: add(kl.end, mul([-fd2[1], fd2[0], 0], -F.hb)), toe: add(ball, mul(fd2, F.toe)), ball: ball, planted: false, target: null, side: ld.side });
    }
    var kit = heldKit(S, ch), props = [];
    if (kit) for (i = 0; i < kit.props.length; i++) {
      var Hh = holdOf(S, ch, kit.props[i]), pl = mixPlace(stowPlace(kit.props[i], i, root, u, f, 0), readyPlace(kit.props[i], i, chest, u, f, 0, 0, ch, 0, Hh, 0), S.armed.x);
      var w = propAt(kit.props[i], pl.o, pl.th, pl.z, pl.yaw, Hh ? Hh.fore : 0, ch, pl.roll); w.stow = 1 - S.armed.x; if (!(S.ammo[i] > 0)) unload(w, ch); props.push(w);
    }
    S.local = { kind: 'biped', heading: S.h, root: root, pitch: 0, lean: pit, legs: legs, crouch: 0, pack: 0, chest: chest, head: head,
      gaze: [Math.cos(0.25 * tread), Math.sin(0.25 * tread), 0], arms: arms, u: u, f: f, props: props, swim: true };
    S.pose = poseToWorld(S.local, { ox: S.x, px: S.px, pz: S.pz, c: hc, s: hs });
    S.stats = { Fr: 0, stride: S.v * P, period: P, duty: 0.55, run: 0, phases: [0, 0.5], v: S.v, gait: dive > 0.25 * k && under >= 1 ? 'Under water' : go > 0.5 ? 'Swimming' : 'Treading water', steps: 120 / P, air: 0,
      heading: S.h, turn: S.om, action: null, sub: under, depth: deep, work: W.work };
  }

  /* A fish. It swims by a wave of bending that runs down its body and grows towards the tail; the tail beats once
     for every stretch of water of a fixed share of its own length, so a faster fish beats faster, not wider. It
     weighs what the water does, so it stays at the depth it is at, and goes up or down by pointing there. A turn
     bends the whole body into it; a dart is a hard bend and a burst. Where the game gives no water (no env.water),
     it is taken to be in water everywhere; where the water is too shallow to hold it, it lies on its side and flaps.
     Inputs: speed, steer or heading, depth (metres above the bottom), dart, bite, die. */
  function stepFish(S, ch, inp, st, env, dt) {
    var Fp = ch.fish, L = ch.L, n = Fp.n, i;
    var W = S.swim || (S.swim = { vm: 0, bend: sp(0), dart: 0, vy: 0, dead: false, turn: 1 });
    S.t += dt;
    if (inp.die && !W.dead) { W.dead = true; S.events.push({ type: 'die' }); }
    var w0 = env.water ? env.water(S.px, S.pz) : 1e9, wy = w0 == null ? -1e9 : w0, kv = clamp(S.v / ch.vmax, 0, 1);
    var omMax = lerp(4.0, 2.2, kv), he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0;
    var omT = W.dead ? 0 : inp.heading != null ? clamp(he * 4, -omMax, omMax) : clamp(inp.steer || 0, -1, 1) * omMax;
    S.om += (omT - S.om) * decay(8, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h);
    function toW(p) { var x = p[0] - S.x, z = p[2] || 0; return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]; }
    var floor = env.terrain(S.px, S.pz), r = 0.5 * Fp.deep * L, room = wy - floor, strand = room < 2.2 * r;
    W.vm += ((W.dead ? 0 : clamp(inp.speed || 0, 0, strand ? 0.08 * ch.vmax : ch.vmax)) - W.vm) * decay(strand ? 8 : 3, dt);      // aground it can only flap itself along
    if (inp.dart && !strand && !W.dead && W.dart <= 0) { W.dart = 0.35; W.turn = S.om < 0 ? -1 : 1; S.events.push({ type: 'dart' }); }
    var darting = W.dart > 0, vt = darting ? Fp.burst * ch.vmax : W.vm, va = S.v;
    if (darting) W.dart -= dt;
    // the beat: as often as the speed asks, a fixed stretch of water a beat; hanging still, slow and small
    var fq = W.dead ? 0 : strand ? 3 : Math.max(Fp.idle, Math.max(vt, S.v) / (Fp.stride * L));
    S.phase = frac(S.phase + fq * dt);
    S.v += (darting ? 12 : 3) * (vt * (1 + 0.2 * Math.cos(2 * TAU * S.phase)) - S.v) * dt;

    S.a += ((S.v - va) / dt - S.a) * decay(30, dt);
    var vy;
    if (strand) { W.vy -= G * dt; S.y += W.vy * dt; if (S.y < floor + 0.5 * Fp.wide * L) { S.y = floor + 0.5 * Fp.wide * L; W.vy = 0; } vy = 0; }
    else {
      var yT = W.dead ? wy - 0.4 * r : clamp(floor + (inp.depth === undefined ? Math.min(0.5 * room, 3 * L) : inp.depth), floor + r, wy - r);
      var vyM = W.dead ? 0.25 : 0.5 * ch.vmax * (0.3 + 0.7 * Math.min(1, S.v / (0.3 * ch.vmax) + 0.3));
      vy = clamp((yT - S.y) * 2.5, -vyM, vyM);
      S.y = clamp(S.y + vy * dt, floor + (W.dead ? 0.5 * Fp.wide * L : r), Math.max(wy - (W.dead ? 0.4 * r : r), floor + r)); W.vy = 0;
    }
    S.lastY = S.y; S.gRef.x = floor; S.standing = false;
    spring(S.pitch, W.dead || strand ? 0 : clamp(Math.atan2(vy, Math.max(S.v, 0.25 * ch.vmax)), -0.9, 0.9), 8, 1, dt);
    spring(S.bank, W.dead ? Math.PI : strand ? 1.45 : clamp(S.v * S.om / G * 1.2, -0.6, 0.6), W.dead ? 2 : 8, 1, dt);
    spring(W.bend, clamp(S.om * 0.22, -0.7, 0.7) + (darting ? 1.1 * W.turn * Math.sin(Math.PI * clamp(1 - W.dart / 0.35, 0, 1)) : 0), 14, 0.8, dt);
    spring(S.jaw, 0, 18, 0.6, dt);
    if (inp.bite && !W.dead) S.jaw.v += 22;
    var cpi = Math.cos(S.pitch.x), spi = Math.sin(S.pitch.x), cr = Math.cos(S.bank.x), sr = Math.sin(S.bank.x);
    S.x += S.v * cpi * dt; S.px += hc * S.v * cpi * dt; S.pz += hs * S.v * cpi * dt;
    // the body: links of one length, each turned from the line of travel by the wave where it is, and by the turn
    // (st.still: hanging in the water without a movement, for a pose to draw a model in)
    var kw = Math.max(kv, clamp(vt / ch.vmax, 0, 1)), live = 1 - (st.still || 0), amp = W.dead ? 0 : Fp.amp * (strand ? 0.5 : lerp(0.22 * live, 0.6 + 0.4 * kw, smooth(0.02, 0.15, kw)) + 0.4 * clamp((vt - S.v) / ch.vmax, 0, 1));
    var seg = L / n, raw = [[0, 0, 0]], cx = 0, cz = 0, sway = 0, s2, th, en, wr = 0, wi = 0;
    for (i = 0; i < n; i++) {
      s2 = (i + 0.5) / n;
      en = Fp.wave > 1.4 ? 0.45 + 0.55 * s2 : 0.10 + 0.90 * s2 * s2;
      th = amp * en * Math.sin(TAU * (S.phase - Fp.wave * s2)) + W.bend.x * (s2 - 0.35);
      raw.push([raw[i][0] - seg * Math.cos(th), 0, raw[i][2] - seg * Math.sin(th)]);
      // how far the tip of the tail goes to each side: the links' turns added up, each in its own place in the wave (and the fin on the last)
      en *= i === n - 1 ? 1 + Fp.tail * n : 1; wr += en * Math.cos(TAU * Fp.wave * s2); wi += en * Math.sin(TAU * Fp.wave * s2);
    }
    sway = seg * amp * Math.sqrt(wr * wr + wi * wi);
    // carried at the point a third of the way along, where the body is heaviest
    var ci = 0.35 * n, c0 = Math.floor(ci), ct = ci - c0; cx = lerp(raw[c0][0], raw[c0 + 1][0], ct); cz = lerp(raw[c0][2], raw[c0 + 1][2], ct);
    var root = [S.x, S.y, 0], ax = [cpi, spi, 0], up = [-spi * cr, cpi * cr, -sr], lat = [spi * sr, -cpi * sr, cr];
    var at = function (fw, u2, z) { return [root[0] + ax[0] * fw + up[0] * u2 + lat[0] * z, root[1] + ax[1] * fw + up[1] * u2 + lat[1] * z, root[2] + up[2] * u2 + lat[2] * z]; };
    var spine = raw.map(function (p) { return at(p[0] - cx, 0, p[2] - cz); });
    var tl = sub(spine[n], spine[n - 1]), tll = len(tl) || 1, hov = 1 - smooth(0.05, 0.4, kv), brake = clamp((S.v - vt) / ch.vmax, 0, 1);
    var open = W.dead ? 1.2 : 0.30 + 0.55 * hov * (0.6 + 0.4 * live * Math.sin(TAU * S.t * 1.6)) + 0.9 * brake;
    var pb = lerp3(spine[Math.floor(0.25 * n)], spine[Math.floor(0.25 * n) + 1], 0.25 * n - Math.floor(0.25 * n)), db = lerp3(spine[Math.floor(0.42 * n)], spine[Math.floor(0.42 * n) + 1], 0.42 * n - Math.floor(0.42 * n));
    var fin = function (sd) { var b = add(add(pb, mul(lat, sd * 0.45 * Fp.wide * L)), mul(up, -0.25 * Fp.deep * L)); return [b, add(b, add(mul(ax, -0.15 * L * Math.cos(open)), add(mul(lat, sd * 0.15 * L * Math.sin(open)), mul(up, -0.03 * L))))]; };
    var pose = { kind: 'fish', root: root, pitch: S.pitch.x, roll: S.bank.x, crouch: 0, pack: 0, lean: 0, legs: [], axis: ax, up: up, spine: spine, swim: !strand,
      fins: { tail: [spine[n], add(spine[n], mul(tl, Fp.tail * L / tll))], dorsal: [add(db, mul(up, 0.5 * Fp.deep * L)), add(db, add(mul(up, (0.5 + Fp.fin) * Fp.deep * L), mul(ax, -0.10 * L)))], right: fin(1), left: fin(-1) },
      eye: add(lerp3(spine[0], spine[1], 0.8), mul(up, 0.16 * Fp.deep * L)), mouth: spine[0], jaw: clamp(S.jaw.x, 0, 1) };
    pose.mounts = [{ joint: spine[1], base: spine[1], tip: spine[0], dir: ax, flash: 0, side: 0 }];
    if (inp.bite && !W.dead) S.events.push({ type: 'bite', pos: toW(spine[0]), dir: [hc * cpi, spi, hs * cpi] });
    S.local = pose; S.local.heading = S.h;
    S.stats = { Fr: 0, stride: fq > 0 ? S.v / fq : 0, period: fq > 0 ? 1 / fq : 0, duty: 1, run: 0, phases: [], v: S.v, gait: W.dead ? 'Dead' : strand ? 'Stranded' : darting ? 'Darting' : W.vm > 0.05 * ch.vmax ? 'Swimming' : 'Hovering',
      steps: 60 * fq, air: 0, heading: S.h, turn: S.om, action: null, beat: fq, sway: 2 * sway, St: S.v > 0.05 ? fq * 2 * sway / S.v : 0, depth: room };
    S.pose = poseToWorld(S.local, { ox: S.x, px: S.px, pz: S.pz, c: hc, s: hs });
  }

  // ------------------------------------------------------- snake and worm
  // the head's path: points a fixed step apart, the newest first; d0 is how far the head is past the newest
  function trailAt(W, hx, hz, hc, hs, s2) {
    var T = W.trail, ds = W.ds, d0 = W.d0;
    if (s2 <= 0) return [hx - s2 * hc, hz - s2 * hs];                 // ahead of the head: straight on
    if (s2 <= d0) return [lerp(hx, T[0][0], s2 / d0), lerp(hz, T[0][1], s2 / d0)];
    var q = (s2 - d0) / ds, k = Math.min(Math.floor(q), T.length - 2), t = q - k;
    return [lerp(T[k][0], T[k + 1][0], t), lerp(T[k][1], T[k + 1][1], t)];
  }
  function stepWorm(S, ch, inp, st, env, dt) {
    var Wp = ch.worm, L = ch.L, n = Wp.n, seg = L / n, i, k;
    var W = S.worm || (S.worm = { trail: null, ds: 0.5 * seg, d0: 0, u: 0, dead: false, strike: 0, struck: false, limp: sp(0) });
    S.t += dt;
    if (inp.die && !W.dead) { W.dead = true; S.events.push({ type: 'die' }); }
    var kv = clamp(S.v / ch.vmax, 0, 1), omMax = (Wp.side ? lerp(2.2, 1.4, kv) : 0.9) * (S.v < 0.02 * ch.vmax ? 0.6 : 1);
    var he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0, omT = W.dead ? 0 : inp.heading != null ? clamp(he * 4, -omMax, omMax) : clamp(inp.steer || 0, -1, 1) * omMax;
    S.om += (omT - S.om) * decay(8, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h), va = S.v, vT = W.dead || W.strike > 0 ? 0 : clamp(inp.speed || 0, 0, ch.vmax), aM = 2.5 * ch.vmax;
    S.v += clamp(vT - S.v, -aM * dt, aM * dt); S.a += ((S.v - va) / dt - S.a) * decay(30, dt);
    var adv = S.v * dt; S.x += adv; S.px += hc * adv; S.pz += hs * adv; W.u += adv;
    // the path the head has taken, laid down a step at a time
    var T = W.trail, M2 = 4 * n + 6;
    if (!T) { T = W.trail = []; for (k = 0; k < M2; k++) T.push([S.px - (k + 1) * W.ds * hc, S.pz - (k + 1) * W.ds * hs]); W.d0 = W.ds; }
    W.d0 = Math.sqrt((S.px - T[0][0]) * (S.px - T[0][0]) + (S.pz - T[0][1]) * (S.pz - T[0][1]));
    while (W.d0 >= 2 * W.ds) { T.pop(); T.unshift([T[0][0] + (S.px - T[0][0]) * W.ds / W.d0, T[0][1] + (S.pz - T[0][1]) * W.ds / W.d0]); W.d0 -= W.ds; }
    if (W.d0 < 1e-9) W.d0 = 1e-9;
    // a strike: the front of the body straightens and the head shoots forward, then draws back
    if (inp.bite && Wp.strike && !W.dead && W.strike <= 0) { W.strike = 0.42; W.struck = false; }
    var sq = 0;
    if (W.strike > 0) { W.strike -= dt; var qs = clamp(1 - W.strike / 0.42, 0, 1); sq = smooth(0.18, 0.36, qs) * (1 - smooth(0.45, 1, qs)); }
    spring(S.jaw, sq > 0.3 ? 1 : 0, 30, 0.7, dt);
    spring(W.limp, W.dead ? 1 : 0, 4, 1, dt);
    var live = (1 - (st.still || 0)) * (1 - clamp(W.limp.x, 0, 1)), idle = (1 - smooth(0.03, 0.2, kv)) * live;
    var lam = L / Wp.waves, r0 = Wp.thick * L, spine = [], radii = [], P, prev = null, sA = 0, a = Wp.amp, strideNow = 0, fq = 0;
    function at(sT, off) {
      // a point on the path, sT behind the head, off to its left-hand side
      var c = trailAt(W, S.px, S.pz, hc, hs, sT), f = trailAt(W, S.px, S.pz, hc, hs, sT - 0.5 * W.ds), b2 = trailAt(W, S.px, S.pz, hc, hs, sT + 0.5 * W.ds);
      var tx = f[0] - b2[0], tz = f[1] - b2[1], tl = Math.sqrt(tx * tx + tz * tz) || 1;
      return [c[0] - off * tz / tl, 0, c[1] + off * tx / tl];
    }
    if (Wp.side) {
      /* Bends that stay where they are on the ground: the offset to the side depends only on how far along the
         path a point is (W.u - s), not on when. The head swings least. A strike takes the bends out of the front. */
      var A = Wp.amp * L, kap = 1 / Math.sqrt(1 + 0.5 * Math.pow(TAU * A / lam, 2)), s0 = -Wp.strike * L * sq;
      var offAt = function (sT, sg) { return A * (0.25 + 0.75 * smooth(0, 0.3, sg)) * (1 - 0.8 * sq * (1 - smooth(0.2, 0.6, sg))) * (1 - 0.5 * clamp(W.limp.x, 0, 1)) * Math.sin(TAU * (W.u - sT) / lam); };
      for (i = 0; i <= n; i++) {
        var sg = i / n;
        if (i === 0) { sA = s0; P = at(sA, offAt(sA, 0)); }
        else {
          sA += seg * kap;
          for (k = 0; k < 2; k++) { P = at(sA, offAt(sA, sg)); sA += seg - Math.sqrt(Math.pow(P[0] - prev[0], 2) + Math.pow(P[2] - prev[2], 2)); }
          P = at(sA, offAt(sA, sg));
          var dxp = P[0] - prev[0], dzp = P[2] - prev[2], dl = Math.sqrt(dxp * dxp + dzp * dzp) || 1;
          P = [prev[0] + dxp * seg / dl, 0, prev[2] + dzp * seg / dl];       // links keep their length exactly
        }
        radii.push(r0 * (sg < 0.08 ? lerp(0.85, 1, sg / 0.08) : sg < 0.6 ? 1 : lerp(1, 0.22, (sg - 0.6) / 0.4)));
        spine.push(P); prev = P;
      }
      fq = S.v / lam; strideNow = lam; S.phase = frac(W.u / lam);
    } else {
      /* Squeezing along: a link's length is 1 + amp sin(wave), the wave running back along the body; the short,
         thick links stand still on the ground, so the body's speed is amp x wavelength x waves a second. */
      fq = S.v / (a * lam); S.phase = frac(S.phase + fq * dt); strideNow = a * lam;
      var quest = 0.05 * L * idle * Math.sin(TAU * S.t / 2.3);
      for (i = 0; i <= n; i++) {
        var xi = i * seg, th = TAU * (xi / lam - S.phase), sg2 = i / n, str = 1 + a * Math.sin(th) * (1 - 0.6 * clamp(W.limp.x, 0, 1));
        P = at(xi - a * lam / TAU * Math.cos(th) * (1 - 0.6 * clamp(W.limp.x, 0, 1)), quest * Math.pow(1 - smooth(0, 0.3, sg2), 2));
        radii.push(r0 * (sg2 < 0.1 ? lerp(0.7, 1, sg2 / 0.1) : sg2 > 0.85 ? lerp(1, 0.55, (sg2 - 0.85) / 0.15) : 1) / Math.sqrt(str));
        spine.push(P);
      }
    }
    // on the ground, the head carried a little above it (higher when it stops to look about, and to strike)
    var lift = Wp.head * L * (0.5 + 0.5 * idle + 0.8 * sq) * (1 - clamp(W.limp.x, 0, 1));
    for (i = 0; i <= n; i++) { var sg3 = i / n; spine[i][1] = env.terrain(spine[i][0], spine[i][2]) + radii[i] + lift * Math.pow(1 - smooth(0, Wp.side ? 0.22 : 0.3, sg3), 2); }
    var hd = sub(spine[0], spine[1]), hl = len(hd) || 1; hd = mul(hd, 1 / hl);
    var up = [0, 1, 0], latv = [hd[1] * up[2] - hd[2] * up[1], hd[2] * up[0] - hd[0] * up[2], hd[0] * up[1] - hd[1] * up[0]], ll = len(latv) || 1; latv = mul(latv, 1 / ll);
    var ci = Math.floor(0.4 * n), root = spine[ci].slice(), mouth = add(spine[0], mul(hd, radii[0]));
    // a snake's tongue comes out now and then, more often when it has stopped
    var tq = frac(S.t / (1.3 + 1.2 * kv)), tongue = Wp.side && !W.dead && sq < 0.05 && tq < 0.25 ? 0.045 * L * Math.sin(Math.PI * tq / 0.25) * (0.75 + 0.25 * Math.sin(TAU * 9 * S.t)) * (1 - (st.still || 0)) : 0;
    if (W.strike > 0 && !W.struck && sq > 0.95) { W.struck = true; S.events.push({ type: 'bite', pos: mouth.slice(), dir: [hd[0], hd[1], hd[2]] }); }
    S.y = S.lastY = root[1]; S.gRef.x = env.terrain(S.px, S.pz); S.standing = S.v < 0.02 * ch.vmax;
    var pose = { kind: 'worm', root: root, pitch: 0, crouch: 0, pack: 0, lean: 0, legs: [], axis: hd, up: up, side: latv, spine: spine, radii: radii,
      eye: add(lerp3(spine[0], spine[1], 0.25), mul(up, 0.55 * radii[0])), mouth: mouth, jaw: clamp(S.jaw.x, 0, 1), tongue: tongue, heading: S.h };
    pose.mounts = [{ joint: spine[1], base: spine[1], tip: spine[0], dir: hd, flash: 0, side: 0 }];
    S.stats = { Fr: 0, stride: strideNow, period: fq > 0 ? 1 / fq : 0, duty: 1, run: 0, phases: [], v: S.v, gait: W.dead ? 'Dead' : W.strike > 0 ? 'Striking' : S.v < 0.02 * ch.vmax ? 'Still' : Wp.side ? 'Slithering' : 'Squeezing along',
      steps: 60 * fq, air: 0, heading: S.h, turn: S.om, action: W.strike > 0 ? 'strike' : null, beat: fq, waves: Wp.waves };
    S.local = pose; S.pose = pose;
  }

  // ------------------------------------------------------------------ blob
  // the points of a blob's shape, on a ball of radius 1: the six ends of the axes and the eight corners between them
  var BLOB_Q = (function () {
    var q = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], a, b, c, k = 1 / Math.sqrt(3);
    for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2) for (c = -1; c <= 1; c += 2) q.push([a * k, b * k, c * k]);
    return q;
  })();
  function stepBlob(S, ch, inp, st, env, dt) {
    var Bp = ch.blob, r = Bp.r, rp = 0.42 * r, N = BLOB_Q.length, i, j, k;
    var W = S.blob;
    if (!W) {
      W = S.blob = { x: [], v: [], roll: 0, air: 0, vyTop: 0, dead: false, squat: 0, hopT: 0, flat: sp(0) };
      var g0 = env.terrain(S.px, S.pz);
      for (i = 0; i < N; i++) { W.x.push([S.px + (r - rp) * BLOB_Q[i][0], g0 + r + (r - rp) * BLOB_Q[i][1], S.pz + (r - rp) * BLOB_Q[i][2]]); W.v.push([0, 0, 0]); }
    }
    S.t += dt;
    if (inp.die && !W.dead) { W.dead = true; S.events.push({ type: 'die' }); }
    var omMax = 2.4, he = inp.heading != null ? wrapPi(inp.heading - S.h) : 0, omT = W.dead ? 0 : inp.heading != null ? clamp(he * 4, -omMax, omMax) : clamp(inp.steer || 0, -1, 1) * omMax;
    S.om += (omT - S.om) * decay(6, dt); S.h = wrapPi(S.h + S.om * dt);
    var hc = Math.cos(S.h), hs = Math.sin(S.h), vT = W.dead ? 0 : clamp(inp.speed || 0, 0, ch.vmax);
    // a hop: it gathers itself flat, then throws itself up and forward
    if (inp.jump && !W.dead && W.hopT <= 0 && W.air < 0.05) W.hopT = 0.16;
    var launch = 0;
    if (W.hopT > 0) { W.hopT -= dt; if (W.hopT <= 0) launch = 1.25 * Math.sqrt(2 * G * Bp.hop * r * (inp.jump === true || !inp.jump ? 1 : clamp(inp.jump, 0.3, 1))); }
    spring(W.flat, W.dead ? 0.45 : W.hopT > 0 ? 0.4 : 0, 22, 0.8, dt);
    var nsub = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / nsub, sub2, c = [0, 0, 0], vc = [0, 0, 0], onG = 0;
    for (sub2 = 0; sub2 < nsub; sub2++) {
      c = [0, 0, 0]; vc = [0, 0, 0];
      for (i = 0; i < N; i++) for (k = 0; k < 3; k++) { c[k] += W.x[i][k] / N; vc[k] += W.v[i][k] / N; }
      // it rolls on its skin: the shape turns about the axis across the way it is going, as fast as the ground goes by
      var vf = vc[0] * hc + vc[2] * hs;
      W.roll = wrapPi(W.roll - vf / r * h);
      var cr = Math.cos(W.roll), sr = Math.sin(W.roll), fl = 1 - W.flat.x, wd = 1 / Math.sqrt(fl), q = [], Apq = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (i = 0; i < N; i++) {
        // the shape's own point: rolled, flattened if it is gathering itself (and that much wider), turned to the heading
        var b = BLOB_Q[i], x1 = (b[0] * cr - b[1] * sr) * wd, y1 = (b[0] * sr + b[1] * cr) * fl, z1 = b[2] * wd;
        var qi = [(r - rp) * (x1 * hc - z1 * hs), (r - rp) * y1, (r - rp) * (x1 * hs + z1 * hc)]; q.push(qi);
        for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) Apq[j][k] += (W.x[i][j] - c[j]) * qi[k];
      }
      // how the whole body is squashed or stretched just now (the points' places against the shape's), its volume kept
      var qq = N * (r - rp) * (r - rp) / 3, A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) A[j][k] = Apq[j][k] / qq;
      var det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
      var vs = 1 / Math.cbrt(clamp(det, 0.2, 5)), gv = Bp.give, far = 0;
      for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) { A[j][k] = A[j][k] * vs - (j === k ? 1 : 0); far += A[j][k] * A[j][k]; }
      // (only so far out of shape: beyond that it is drawn back in full)
      far = Math.sqrt(far); gv *= far > 0.9 ? 0.9 / far : 1;
      for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) A[j][k] = gv * A[j][k] + (j === k ? 1 : 0);
      // it drives itself along while any of it is on the ground
      var drive = onG > 0 || sub2 === 0 && W.air < 0.5 ? clamp((vT - vf) * 5, -0.8 * G, 0.8 * G) : 0;
      onG = 0;
      for (i = 0; i < N; i++) {
        var X = W.x[i], V = W.v[i], qg = q[i], g = [c[0] + A[0][0] * qg[0] + A[0][1] * qg[1] + A[0][2] * qg[2], c[1] + A[1][0] * qg[0] + A[1][1] * qg[1] + A[1][2] * qg[2], c[2] + A[2][0] * qg[0] + A[2][1] * qg[1] + A[2][2] * qg[2]];
        var gy = env.terrain(X[0], X[2]) + rp, low = X[1] <= gy + 0.02 * r;
        for (k = 0; k < 3; k++) V[k] += (Bp.stiff * (g[k] - X[k]) - Bp.damp * (V[k] - vc[k])) * h;
        V[1] -= G * h;
        V[0] += drive * hc * h; V[2] += drive * hs * h; if (low) onG++;
        if (launch > 0 && sub2 === 0) { V[1] += launch; V[0] += 0.5 * vT * hc; V[2] += 0.5 * vT * hs; }
        X[0] += V[0] * h; X[1] += V[1] * h; X[2] += V[2] * h;
        gy = env.terrain(X[0], X[2]) + rp;
        if (X[1] < gy) {
          // the ground: no going into it, and a grip on it - sideways across the way it rolls, altogether when it is dead
          X[1] = gy; if (V[1] < 0) V[1] = 0;
          var vl = -V[0] * hs + V[2] * hc, grip = decay(W.dead ? 14 : 9, h), vfp = V[0] * hc + V[2] * hs;
          vl -= vl * grip; if (W.dead || vT < 0.02) vfp -= vfp * decay(W.dead ? 10 : 4, h);
          V[0] = vfp * hc - vl * hs; V[2] = vfp * hs + vl * hc;
        }
      }
      if (launch > 0 && sub2 === 0) S.events.push({ type: 'jump' });
    }
    c = [0, 0, 0]; vc = [0, 0, 0];
    for (i = 0; i < N; i++) for (k = 0; k < 3; k++) { c[k] += W.x[i][k] / N; vc[k] += W.v[i][k] / N; }
    // in the air, and coming down
    var wasAir = W.air > 0.5, floorY = env.terrain(c[0], c[2]);
    if (onG === 0) { W.air = Math.min(1, W.air + dt / 0.05); W.vyTop = Math.min(W.vyTop, vc[1]); }
    else { if (wasAir) S.events.push({ type: 'impact', v: -W.vyTop, drop: W.vyTop * W.vyTop / (2 * G), hard: clamp(-W.vyTop / Math.sqrt(2 * G * 6 * r) , 0, 1.5) }); W.air = 0; W.vyTop = 0; }
    var va = S.v; S.v = vc[0] * hc + vc[2] * hs; S.a += ((S.v - va) / dt - S.a) * decay(30, dt);
    W.dist = (W.dist || 0) + S.v * dt; S.phase = frac(W.dist / (TAU * r));
    S.px = c[0]; S.pz = c[2]; S.x += S.v * dt; S.y = S.lastY = c[1]; S.gRef.x = floorY; S.standing = Math.abs(S.v) < 0.03;
    // how tall, long and wide it is just now, for the drawing and for whoever wants one squashed ball
    var ext = [0, 0, 0];
    for (i = 0; i < N; i++) { var dxb = W.x[i][0] - c[0], dzb = W.x[i][2] - c[2]; ext[0] = Math.max(ext[0], Math.abs(dxb * hc + dzb * hs)); ext[1] = Math.max(ext[1], Math.abs(W.x[i][1] - c[1])); ext[2] = Math.max(ext[2], Math.abs(-dxb * hs + dzb * hc)); }
    var size = [ext[0] + rp, ext[1] + rp, ext[2] + rp], ax = [hc, 0, hs], up = [0, 1, 0], latv = [-hs, 0, hc];
    spring(S.jaw, 0, 18, 0.6, dt); if (inp.bite && !W.dead) { S.jaw.v += 22; S.events.push({ type: 'bite', pos: [c[0] + hc * size[0], c[1], c[2] + hs * size[0]], dir: [hc, 0, hs] }); }
    var eyeM = [c[0] + hc * 0.72 * size[0], c[1] + 0.35 * size[1], c[2] + hs * 0.72 * size[0]];
    var eyeAt = function (sd) { return [eyeM[0] + latv[0] * sd * 0.3 * r, eyeM[1], eyeM[2] + latv[2] * sd * 0.3 * r]; };
    var pose = { kind: 'blob', root: c.slice(), pitch: 0, crouch: 0, pack: 0, lean: 0, legs: [], axis: ax, up: up, side: latv, pts: W.x.map(function (p2) { return p2.slice(); }), r: rp, size: { long: size[0], tall: size[1], wide: size[2] },
      eye: eyeM, eyes: [eyeAt(1), eyeAt(-1)], mouth: [eyeM[0] + hc * 0.2 * r, eyeM[1] - 0.4 * r, eyeM[2] + hs * 0.2 * r], jaw: clamp(S.jaw.x, 0, 1), heading: S.h };
    pose.mounts = [{ joint: c.slice(), base: c.slice(), tip: pose.mouth, dir: ax, flash: 0, side: 0 }];
    S.stats = { Fr: 0, stride: TAU * r, period: Math.abs(S.v) > 0.02 ? TAU * r / Math.abs(S.v) : 0, duty: 1, run: 0, phases: [], v: S.v, gait: W.dead ? 'Dead' : W.air > 0.5 ? 'In the air' : W.hopT > 0 ? 'Gathering' : Math.abs(S.v) > 0.05 ? 'Rolling' : 'Still',
      steps: 0, air: W.air, heading: S.h, turn: S.om, action: null, tall: size[1] / r, long: size[0] / r, wide: size[2] / r };
    S.local = pose; S.pose = pose;
  }

  // ---------------------------------------------------------------- ragdoll
  /* Death. The joints become point masses held together by their bone lengths; gravity,
     ground contact and a few joint limits do the rest. Each particle moves in the character's
     forward-up plane and keeps its sideways offset, which is what a side-view game needs.
     (A 3D engine would hand the skinned skeleton to its own ragdoll instead.) */
  // true length; z never changes. dz, when given, replaces the particles' own sideways gap
  // ----------------------------------------------------------------- riding
  /* A rider on another character. The game steps the mount first, then the rider with env.mount = { S, ch } set
     to the mount's state and character. The mount says where a rider sits (ch.saddle): the seat, measured from
     its body's root along the body and up from it; the stirrups and the place for the hands, measured from the
     seat; and whether there are reins ('bit': to the mouth, 'neck': to a strap round the neck).
     The rider's hips are held to the seat by a spring, so a trot or a gallop lifts him out of the saddle and the
     knees take it up; the feet stay in the stirrups; the back leans with the pace and stays upright when the mount
     pitches; in the air the whole rider rolls with the mount. The hands hold the reins until a weapon is drawn:
     aiming, firing, reloading, the sword and throwing all work from the saddle.
       M.mountUp(S, ch, env, { S: mountState, ch: mountCharacter })   false if that body cannot be ridden
       M.dismount(S, ch, env)                                          stands the rider beside the mount */
  function mountUp(S, ch, env, mount) {
    if (ch.kind !== 'biped' || !mount || !mount.ch || !mount.ch.saddle || !mount.S || S.mode === 'ragdoll') return false;
    letGo(S); S.act = null; S.jump = null; S.lad = null; S.ledge = null; S.ladFrame = null;
    S.mode = 'ride'; S.ride = { d: sp(0), sy: null, svy: 0, acc: 0 };
    S.v = 0; S.a = 0; S.om = 0; S.crouch = 0; S.airB = 0; S.standing = false; S.guard.x = S.guard.v = 0; S.stance.x = S.stance.v = 0; S.vl = null;
    S.events.push({ type: 'mount' });
    return true;
  }
  function dismount(S, ch, env) {
    if (S.mode !== 'ride') return false;
    S.px += 0.95 * Math.sin(S.h); S.pz -= 0.95 * Math.cos(S.h);       // down on the mount's left side
    letGo(S); S.act = null; leaveLadder(S, ch, env);
    S.events.push({ type: 'dismount' });
    return true;
  }
  function stepRide(S, ch, inp, st, env, dt) {
    var Mt = env.mount, Sm = Mt && Mt.S, cm = Mt && Mt.ch, Lm = Sm && Sm.local, sd = cm && cm.saddle, R = S.ride, i;
    if (!Lm || !sd || !Lm.axis || !Lm.up) { dismount(S, ch, env); return stepGround(S, ch, inp, st, env, dt); }      // nothing to sit on
    S.t += dt;
    // the rider's pose is worked out in the mount's own frame
    var fr = frameOf(Sm);
    S.x = fr.ox; S.px = fr.px; S.pz = fr.pz; S.h = fr.h === undefined ? Sm.h : fr.h;
    var ax = Lm.axis, up = Lm.up, sv = [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]];
    var seat = [Lm.root[0] + ax[0] * sd.at[0] + up[0] * sd.at[1], Lm.root[1] + ax[1] * sd.at[0] + up[1] * sd.at[1], Lm.root[2] + ax[2] * sd.at[0] + up[2] * sd.at[1]];
    // from the seat's frame (forward along the mount, up from its back, to its right) to the mount's frame, and back
    function toM(p) { return [seat[0] + ax[0] * p[0] + up[0] * p[1] + sv[0] * p[2], seat[1] + ax[1] * p[0] + up[1] * p[1] + sv[1] * p[2], seat[2] + ax[2] * p[0] + up[2] * p[1] + sv[2] * p[2]]; }
    function dirM(d) { return [ax[0] * d[0] + up[0] * d[1] + sv[0] * d[2], ax[1] * d[0] + up[1] * d[1] + sv[1] * d[2], ax[2] * d[0] + up[2] * d[1] + sv[2] * d[2]]; }
    function fromM(q) { var d = sub(q, seat); return [dot(d, ax), dot(d, up), dot(d, sv)]; }
    function seatPose(o, key) {
      if (Array.isArray(o)) {
        if (o.length === 3 && typeof o[0] === 'number') return DIR_KEYS[key] ? dirM(o) : toM(o);
        return o.map(function (v) { return seatPose(v, key); });
      }
      if (o && typeof o === 'object') { var r = {}; for (var k2 in o) r[k2] = seatPose(o[k2], k2); return r; }
      return o;
    }
    // the saddle's own rise and fall throws the rider: a spring holds him to it, and he cannot sink into it
    var k = ch.L / 0.92, Tn = TAU * Math.sqrt(ch.L / G), wy = seat[1], vy = R.sy === null ? 0 : (wy - R.sy) / dt;
    R.acc += (clamp((vy - R.svy) / dt, -3 * G, 3 * G) - R.acc) * decay(30, dt); R.sy = wy; R.svy = vy;
    R.d.v -= 0.9 * R.acc * dt; spring(R.d, 0, 13 / Math.sqrt(k), 0.45, dt);
    if (R.d.x < -0.012 * k) { R.d.x = -0.012 * k; R.d.v = Math.max(R.d.v, 0); }
    if (R.d.x > 0.11 * k) { R.d.x = 0.11 * k; R.d.v = Math.min(R.d.v, 0); }
    if (inp.hit) {
      var hi = inp.hit.impulse, hm = Math.sqrt(hi[0] * hi[0] + (hi[2] || 0) * (hi[2] || 0)), hf = hi[0] * fr.c + (hi[2] || 0) * fr.s;
      S.lean.v += 7 * hf / Math.sqrt(k); S.rise.v += 8 * hm; S.flinch.v += 16 * hm; S.flinchDir = hf < 0 ? -1 : 1; R.d.v += 0.6 * hm;
      S.events.push({ type: 'hit' });
    }
    var grounded = Sm.mode === 'ground', gal = grounded ? Sm.gal || 0 : 0, run = grounded ? Sm.run || 0 : 0, still = grounded && Sm.standing ? 1 : 0;
    S.idleT = still ? S.idleT + dt : 0; S.standing = false; S.v = Sm.v || 0; S.crouch = 0; S.airB = 0;
    var root = [0, R.d.x, 0], legs = [];
    for (i = 0; i < 2; i++) {
      var ld = ch.legs[i], F = ld.foot, sg = ld.side, hip = [root[0] + ld.attach[0], root[1] + ld.attach[1], ld.attach[2]];
      var ball = [sd.stirrup[0], sd.stirrup[1], sg * sd.stirrup[2]];
      var kj = ik2(hip, [ball[0] - F.fb, ball[1] + F.ah, ball[2]], ld.upper, ld.lower, [0.6, 0.15, sg]);
      legs.push({ hip: hip, knee: kj.mid, ankle: kj.end, heel: [ball[0] - F.fb - F.hb, ball[1], ball[2]], toe: [ball[0] + F.toe, ball[1], ball[2]], ball: ball, planted: true, target: null, side: sg });
      S.legs[i].fwd = 0; S.legs[i].swing = null;
    }
    var pv = (R.d.v - (R.pv || 0)); R.pv = R.d.v; S.pack.v -= 0.6 * pv; spring(S.pack, 0, 60 / Tn, 0.35, dt);
    var pitchSeat = Math.asin(clamp(ax[1], -1, 1));
    var pose = upperBody(S, ch, inp, st, dt, legs, {
      root: root, pitch: 0, gp: { moving: 0, run: 0, gal: 0, Fr: 0 }, Tn: Tn, idle: still, P: idlePeriod(ch),
      bank: grounded && Sm.bank ? Math.tan(0.7 * Sm.bank.x) : 0, sway0: 0, flex: 0, drift: [0, 0], prep: 0,
      aim: inp.aim ? fromM(w2l(fr, [inp.aim[0], inp.aim[1], inp.aim.length > 2 ? inp.aim[2] : S.pz])) : null,
      toL: function (p) { return fromM(w2l(fr, p)); }, toW: function (p) { return l2w(fr, toM(p)); }, terrain: function () { return -1e9; },
      hands: [[sd.hands[0], sd.hands[1], sd.hands[2]], [sd.hands[0], sd.hands[1], -sd.hands[2]]],
      // forward with the pace, back against a climb or a dive, and up out of the saddle with the bounce
      leanBase: 0.04 + 0.10 * run + 0.22 * gal + (grounded ? 0 : 0.22) + Math.atan((Sm.a || 0) / G) * 0.4 - 0.65 * pitchSeat + 1.2 * R.d.x / k
    });
    S.local = seatPose(pose); S.local.heading = S.h; S.local.riding = cm.id;
    if (sd.reins && S.armed.x < 0.6 && Lm.mounts && Lm.neck) {
      var bit = sd.reins === 'bit' ? Lm.mounts[0].base : [Lm.neck[0] + 0.2 * up[0], Lm.neck[1] + 0.2 * up[1], Lm.neck[2] + 0.2 * up[2]];
      S.local.reins = [[S.local.arms[0].hand, bit.slice()], [S.local.arms[1].hand, bit.slice()]];
    }
    S.y = S.local.root[1]; S.lastY = S.y;
    S.stats = { Fr: 0, stride: 0, period: 0, duty: 1, run: 0, phases: [0, 0.5], v: S.v, gait: 'Riding', steps: 0, air: 0, heading: S.h, turn: Sm.om || 0,
      ammo: S.ammo ? S.ammo.slice() : null, kit: S.kit, action: S.act ? S.act.name : null };
    S.pose = poseToWorld(S.local, fr);
  }

  function d2(a, b, dz) { var x = a.p[0] - b.p[0], y = a.p[1] - b.p[1], z = dz === undefined ? a.z - b.z : dz; return Math.sqrt(x * x + y * y + z * z); }
  function crossAt(a, b, c) { return (b.p[0] - a.p[0]) * (c.p[1] - b.p[1]) - (b.p[1] - a.p[1]) * (c.p[0] - b.p[0]); }
  function ragdollStart(S, ch, env, hit) {
    var p = S.local, L = ch.L, sc = Math.sqrt(L / 0.92), i, l, fr0 = frameOf(S);
    var R = { frame: fr0, P: {}, list: [], bones: [], mins: [], maxs: [], signs: [], t: 0, still: 0, asleep: false, base: p, aim: S.aim.x, tw: S.twist.x, upper: [], phases: ch.gait.walk.phases };
    var vy0 = S.jump && S.jump.stage === 'air' ? S.jump.vy : 0, vx0 = S.mode === 'ground' ? S.v : 0, dt0 = 1 / 120;
    function add(name, pos, r, w) {
      var q = { n: name, p: [pos[0], pos[1]], z: pos[2] || 0, r: r, w: w, hit: false }; q.q = [q.p[0] - vx0 * dt0, q.p[1] - vy0 * dt0];
      R.P[name] = q; R.list.push(q); return q;
    }
    function bone(a, b, dz, rest) { R.bones.push([R.P[a], R.P[b], rest || d2(R.P[a], R.P[b], dz), dz]); }
    function min(a, b, f, dz) { R.mins.push([R.P[a], R.P[b], f, dz]); }
    function max(a, b, f) { R.maxs.push([R.P[a], R.P[b], f]); }
    function sign(a, b, c, dflt) {          // the joint keeps bending the way it bends now
      var A = R.P[a], B = R.P[b], C = R.P[c], cr = crossAt(A, B, C);
      R.signs.push([A, B, C, Math.abs(cr) > 1e-3 * L * L ? (cr > 0 ? 1 : -1) : dflt]);
    }
    function legs(hipOf, kneeR, footR, bendDefault) {
      for (i = 0; i < p.legs.length; i++) {
        l = p.legs[i]; var ld = ch.legs[i], hip = hipOf(i), len = ld.upper + ld.lower;
        add('knee' + i, l.knee, kneeR, 0.6);
        add('ankle' + i, ld.foot ? l.ankle : [l.ankle[0], l.ankle[1] + footR, l.ankle[2]], footR, 0.8);
        var hz = ld.attach[2] - l.knee[2];                    // the hip sits at its body particle, offset sideways
        bone(hip, 'knee' + i, hz, ld.upper); bone('knee' + i, 'ankle' + i); min(hip, 'ankle' + i, 0.3 * len, ld.attach[2] - l.ankle[2]);
        if (Math.abs(ld.rest[1] - ld.attach[2]) < 0.3 * len) sign(hip, 'knee' + i, 'ankle' + i, bendDefault);   // legs splayed sideways have no bend side in this plane
        if (ld.foot) {
          var F = ld.foot, fl = F.fb + F.toe;
          add('toe' + i, [l.toe[0], l.toe[1] + 0.4 * F.ah, l.toe[2]], 0.45 * F.ah, 1.2);
          bone('ankle' + i, 'toe' + i); sign('knee' + i, 'ankle' + i, 'toe' + i, 1);
          min('knee' + i, 'toe' + i, Math.sqrt(ld.lower * ld.lower + fl * fl - 2 * ld.lower * fl * Math.cos(1.15)));   // ankle between about 65 and 150 degrees
          max('knee' + i, 'toe' + i, Math.sqrt(ld.lower * ld.lower + fl * fl - 2 * ld.lower * fl * Math.cos(2.6)));
        }
      }
    }
    if (ch.kind === 'biped') {
      add('root', p.root, 0.11, 0.25); add('chest', p.chest, 0.15, 0.3); add('head', p.head, 0.115, 0.9);
      bone('root', 'chest'); bone('chest', 'head'); min('root', 'head', 0.86 * (d2(R.P.root, R.P.chest) + d2(R.P.chest, R.P.head)));
      legs(function () { return 'root'; }, 0.07, 0.075, -1);
      for (i = 0; i < 2; i++) {
        add('elbow' + i, p.arms[i].elbow, 0.055, 1); add('hand' + i, p.arms[i].hand, 0.05, 1.3);
        bone('chest', 'elbow' + i); bone('elbow' + i, 'hand' + i); sign('chest', 'elbow' + i, 'hand' + i, 1);
        min('chest', 'hand' + i, 0.2 * (ch.arms.upper + ch.arms.lower)); min('chest', 'knee' + i, 0.9 * ch.torso.len);
      }
      (p.props || []).forEach(function (w, k) {       // whatever is in the hands is let go and falls on its own
        if (w.stow > 0.5) return;
        var zm = (w.o[2] + w.muzzle[2]) / 2, a = 'w' + k + 'S', b = 'w' + k + 'M';
        add(a, [w.o[0], w.o[1], zm], 0.035, 1); add(b, [w.muzzle[0], w.muzzle[1], zm], 0.03, 1); bone(a, b);
        R.P[a].q[1] -= 0.8 * dt0; R.P[b].q[0] -= 0.6 * dt0; R.P[b].q[1] -= 1.6 * dt0;
      });
      R.upper = ['chest', 'head']; R.center = ['root'];
    } else if (ch.kind === 'mech') {
      add('root', p.root, 0.3, 0.3); add('chest', p.chest, ch.pod.r, 0.25); bone('root', 'chest');
      legs(function () { return 'root'; }, 0.3, 0.26, 1);
      for (i = 0; i < 2; i++) min('chest', 'knee' + i, 0.6 * ch.pod.h);
      R.upper = ['chest']; R.center = ['root'];
    } else if (ch.kind === 'quad') {
      add('back', p.back, 0.15, 0.3); add('front', p.front, 0.15, 0.3); add('head', p.head, 0.09, 0.9);
      bone('back', 'front'); bone('front', 'head'); min('back', 'head', 0.88 * (d2(R.P.back, R.P.front) + d2(R.P.front, R.P.head)));
      R.gazeOff = Math.atan2(p.gaze[1], p.gaze[0]) - Math.atan2(p.head[1] - p.front[1], p.head[0] - p.front[0]);
      if (ch.beast && ch.beast.mid) { add('mid', p.root, 0.15, 0.3); bone('back', 'mid'); bone('mid', 'front'); }
      legs(function (k) { return ch.beast && ch.beast.mid ? 'mid' : ch.legs[k].attach[0] < 0 ? 'back' : 'front'; }, 0.05, 0.045, 1);
      R.upper = ['front', 'head']; R.center = ['back', 'front'];
    } else {
      add('back', p.back, 0.5, 0.3); add('front', p.front, 0.5, 0.3);
      add('mid', [(p.back[0] + p.front[0]) / 2, (p.back[1] + p.front[1]) / 2, 0], 0.5, 0.3);
      bone('back', 'mid'); bone('mid', 'front'); bone('back', 'front');
      legs(function (k) { var ax = ch.legs[k].attach[0]; return ax > 0.3 ? 'front' : ax < -0.3 ? 'back' : 'mid'; }, 0.13, 0.06, 1);
      R.upper = ['front', 'mid']; R.center = ['mid'];
    }
    // the blow: a push on the upper body, scaled so that big and small bodies fall alike
    var wi = hit && hit.impulse ? hit.impulse : [-2.4 * fr0.c, 1.0, -2.4 * fr0.s];        // given in the world; default: from straight ahead
    var imp = [wi[0] * fr0.c + (wi[2] || 0) * fr0.s, wi[1]];
    R.upper.forEach(function (n) { R.P[n].q[0] -= imp[0] * sc * dt0; R.P[n].q[1] -= imp[1] * sc * dt0; });
    S.mode = 'ragdoll'; S.rag = R; S.jump = null; S.lad = null; S.v = 0; S.om = 0; S.kv = [0, 0]; S.act = null;
    S.events.push({ type: 'die' });
  }

  // Move two particles within the plane so that their true distance becomes rest.
  function pull(A, B, rest, d) {
    var x = B.p[0] - A.p[0], y = B.p[1] - A.p[1], pl2 = x * x + y * y;
    if (pl2 < 0.01 * d * d) return;                        // almost purely sideways: nothing to do in the plane
    var k = clamp((d - rest) * d / pl2, -0.5, 0.5) / (A.w + B.w);
    A.p[0] += x * k * A.w; A.p[1] += y * k * A.w; B.p[0] -= x * k * B.w; B.p[1] -= y * k * B.w;
  }
  function stepRagdoll(S, ch, inp, st, env, dt) {
    var R = S.rag, fr = R.frame, P = R.list, L = ch.L, i, it, c, q, d;
    var terrain = function (q0) { return env.terrain(fr.px + (q0.p[0] - fr.ox) * fr.c - q0.z * fr.s, fr.pz + (q0.p[0] - fr.ox) * fr.s + q0.z * fr.c); };
    S.t += dt; R.t += dt; R.dt = dt; R.env = env;
    for (i = 0; i < 2; i++) { S.flash[i] = 0; }
    if (!R.asleep) {
      var g = G * dt * dt, fastest = 0;
      for (i = 0; i < P.length; i++) {
        q = P[i]; var vx = (q.p[0] - q.q[0]) * 0.998, vy = (q.p[1] - q.q[1]) * 0.998, vm = 14 * Math.sqrt(L) * dt, vl = Math.sqrt(vx * vx + vy * vy);
        if (vl > vm) { vx *= vm / vl; vy *= vm / vl; }
        // under water a body weighs next to nothing and the water holds it back: it sinks slowly, or floats up, as it is denser or lighter than water
        var gq = g, wq = env.water ? waterAt(env, fr.px + (q.p[0] - fr.ox) * fr.c - q.z * fr.s, fr.pz + (q.p[0] - fr.ox) * fr.s + q.z * fr.c) : -1e9;
        if (q.p[1] < wq) { R.wet = true; var kq = decay(3, dt); vx -= vx * kq; vy -= vy * kq; gq = g * (1 - 1 / (ch.swim ? ch.swim.density : 1.06)); }
        q.q[0] = q.p[0]; q.q[1] = q.p[1]; q.p[0] += vx; q.p[1] += vy - gq; q.hit = false;
      }
      for (it = 0; it < 12; it++) {
        for (i = 0; i < R.bones.length; i++) { c = R.bones[i]; pull(c[0], c[1], c[2], d2(c[0], c[1], c[3])); }
        for (i = 0; i < R.mins.length; i++) { c = R.mins[i]; d = d2(c[0], c[1], c[3]); if (d < c[2]) pull(c[0], c[1], c[2], d); }
        for (i = 0; i < R.maxs.length; i++) { c = R.maxs[i]; d = d2(c[0], c[1]); if (d > c[2]) pull(c[0], c[1], c[2], d); }
        for (i = 0; i < R.signs.length; i++) {      // a knee or elbow never bends backwards: at worst it is straight
          c = R.signs[i];
          var cr = crossAt(c[0], c[1], c[2]);
          if (cr * c[3] < 0) {
            // the joint has gone past straight: push all three points back, each by its share (no net push on the limb)
            var A = c[0], Bm = c[1], C = c[2];
            var gcx = -(Bm.p[1] - A.p[1]), gcy = Bm.p[0] - A.p[0], gax = -(C.p[1] - Bm.p[1]), gay = C.p[0] - Bm.p[0], gbx = -gax - gcx, gby = -gay - gcy;
            var den = A.w * (gax * gax + gay * gay) + Bm.w * (gbx * gbx + gby * gby) + C.w * (gcx * gcx + gcy * gcy);
            if (den > 1e-12) {
              var lam = -cr / den * 0.6;
              A.p[0] += lam * A.w * gax; A.p[1] += lam * A.w * gay; Bm.p[0] += lam * Bm.w * gbx; Bm.p[1] += lam * Bm.w * gby; C.p[0] += lam * C.w * gcx; C.p[1] += lam * C.w * gcy;
            }
          }
        }
        for (i = 0; i < P.length; i++) { q = P[i]; var gy = terrain(q) + q.r; if (q.p[1] < gy + 1e-7) { if (q.p[1] < gy) q.p[1] = gy; q.hit = true; } }      // (touching counts, as for limp chains)
      }
      for (i = 0; i < P.length; i++) {
        q = P[i];
        if (q.hit) { q.q[0] = q.p[0] - (q.p[0] - q.q[0]) * 0.7; if (q.q[1] < q.p[1]) q.q[1] = q.p[1]; }      // ground friction, no bounce
        fastest = Math.max(fastest, Math.abs(q.p[0] - q.q[0]) + Math.abs(q.p[1] - q.q[1]));
      }
      R.still = fastest < 0.06 * Math.sqrt(L) * dt ? R.still + dt : 0;
      if (R.still > 0.5 || R.t > (R.wet ? 40 : 6)) R.asleep = true;      // (in water it takes its time going down)
    }
    R.aim += (-0.45 - R.aim) * decay(2.5, dt);
    S.local = ragPose(S, ch); S.local.heading = fr.h;
    if (ch.fly) S.local.wings = wingPose(ch, S.local.root, S.local.axis, S.local.up, 0, 0, 1);      // wings stay folded on a body that is down
    S.pose = poseToWorld(S.local, fr);
    var cx = 0, cy = 0;
    R.center.forEach(function (n) { cx += R.P[n].p[0]; cy += R.P[n].p[1]; });
    S.x = cx / R.center.length; S.y = S.lastY = cy / R.center.length;
    var wc = l2w(fr, [S.x, 0, 0]); S.px = wc[0]; S.pz = wc[2];
    S.stats = { Fr: 0, stride: 0, period: 1, duty: 1, run: 0, phases: R.phases, v: 0, gait: 'Down', steps: 0, air: 0, idlePeriod: idlePeriod(ch), asleep: R.asleep };
  }
  function ragPose(S, ch) {
    var R = S.rag, b = R.base, i;
    function pt(n) { var q = R.P[n]; return [q.p[0], q.p[1], q.z]; }
    function unit(a, c) { var x = c[0] - a[0], y = c[1] - a[1], l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l, 0]; }
    function along(o, d, s, n, t) { return [o[0] + d[0] * s + (n ? n[0] * t : 0), o[1] + d[1] * s + (n ? n[1] * t : 0), o[2]]; }
    // a limp chain kept with the ragdoll, started from where that part was when the body went down
    function limp(name, anchor, from, r) {
      if (!R.limp) R.limp = {};
      var Lc = R.limp[name]; if (!Lc) Lc = R.limp[name] = limpFrom(from, r);
      var fq = R.frame, gnd = function (x, z) { return R.env ? R.env.terrain(fq.px + (x - fq.ox) * fq.c - (z || 0) * fq.s, fq.pz + (x - fq.ox) * fq.s + (z || 0) * fq.c) : -1e9; };
      if (!R.dt) { Lc.p[0] = anchor.slice(); return Lc.p.map(function (x) { return x.slice(); }); }
      return limpStep(Lc, anchor, gnd, R.dt);
    }
    function legsOf(hipOf) {
      return b.legs.map(function (bl, k) {
        var ld = ch.legs[k], hip = hipOf(k), knee = pt('knee' + k), ankle = pt('ankle' + k), heel = null, toe = null, ball = ankle;
        if (ld.foot) {
          var F = ld.foot, tp = pt('toe' + k);
          var d = unit(ankle, tp), n = [-d[1], d[0], 0];
          heel = along(ankle, d, -F.hb, n, -F.ah); ball = along(ankle, d, F.fb, n, -F.ah); toe = along(ankle, d, F.fb + F.toe, n, -F.ah);
        } else ankle = along(knee, unit(knee, ankle), ld.lower);
        return { hip: hip, knee: knee, ankle: ankle, heel: heel, toe: toe, ball: ball, planted: false, target: null, side: ld.side };
      });
    }
    var pose = { kind: ch.kind, pitch: 0, crouch: 0, pack: 0, lean: 0 };
    if (ch.kind === 'biped' || ch.kind === 'mech') {
      var r = pt('root'), c = pt('chest'), u = unit(r, c), f = [u[1], -u[0], 0];
      var ct = Math.cos(R.tw || 0), sw = Math.sin(R.tw || 0), f3 = [f[0] * ct, f[1] * ct, sw];        // the turn it had is kept
      pose.root = r; pose.chest = c; pose.u = u; pose.f = f3; pose.side = [-f[0] * sw, -f[1] * sw, ct]; pose.lean = Math.atan2(u[0], u[1]);
      pose.legs = legsOf(function (k) { return [r[0], r[1], ch.legs[k].attach[2]]; });
      if (ch.kind === 'biped') {
        pose.head = pt('head'); pose.gaze = f3;
        pose.arms = b.arms.map(function (ba, k) {
          return { shoulder: [c[0] - u[0] * 0.04, c[1] - u[1] * 0.04, ba.shoulder[2]], elbow: pt('elbow' + k), hand: pt('hand' + k), side: ba.side };
        });
        pose.props = (b.props || []).map(function (bp, k) {
          var w;
          if (R.P['w' + k + 'S']) { var s0 = pt('w' + k + 'S'), m0 = pt('w' + k + 'M'); w = propAt(bp.kind, s0, Math.atan2(m0[1] - s0[1], m0[0] - s0[0]), s0[2], 0, 0, ch); }
          else { var pl = stowPlace(bp.kind, k, r, u, f, c[2]); w = propAt(bp.kind, pl.o, pl.th, pl.z, pl.yaw, 0, ch, pl.roll); w.stow = 1; }
          return w;
        });
      } else {
        var a = R.aim, dm = [f3[0] * Math.cos(a) + u[0] * Math.sin(a), f3[1] * Math.cos(a) + u[1] * Math.sin(a), f3[2] * Math.cos(a)];
        pose.mounts = b.mounts.map(function (bm) {
          var j = [c[0] + 0.1 * f[0] - 0.3 * u[0], c[1] + 0.1 * f[1] - 0.3 * u[1], bm.joint[2]];
          return { joint: j, base: along(j, dm, -0.35), tip: along(j, dm, ch.pod.gunLen), dir: dm, flash: 0, side: bm.side };
        });
      }
    } else {
      var bk = pt('back'), fr = pt('front'), ax = unit(bk, fr), up = [-ax[1], ax[0], 0], md = [(bk[0] + fr[0]) / 2, (bk[1] + fr[1]) / 2, 0];
      if (ch.beast && ch.beast.mid) md = pt('mid');
      pose.back = bk; pose.front = fr; pose.axis = ax; pose.up = up; pose.pitch = Math.atan2(ax[1], ax[0]); pose.root = md;
      pose.legs = legsOf(function (k) {
        var at = ch.legs[k].attach, o = ch.beast && ch.beast.mid ? pt('mid') : ch.kind === 'quad' ? (at[0] < 0 ? bk : fr) : (at[0] > 0.3 ? fr : at[0] < -0.3 ? bk : md);
        return [o[0], o[1], at[2]];
      });
      if (ch.kind === 'quad') {
        var hd = pt('head'), ga = Math.atan2(hd[1] - fr[1], hd[0] - fr[0]) + R.gazeOff, qc = Math.cos(R.tw || 0), qs = Math.sin(R.tw || 0);
        var gz = [Math.cos(ga) * qc, Math.sin(ga), Math.cos(ga) * qs], sdq = [-qs, 0, qc];
        var gup = [sdq[1] * gz[2] - sdq[2] * gz[1], sdq[2] * gz[0] - sdq[0] * gz[2], sdq[0] * gz[1] - sdq[1] * gz[0]], gb = [hd[0] - 0.07 * gup[0], hd[1] - 0.07 * gup[1], hd[2] - 0.07 * gup[2]];
        pose.side = sdq;
        pose.head = hd; pose.gaze = gz; pose.neck = fr; pose.tail = along(bk, ax, -0.36, up, 0.10);
        pose.mounts = [{ joint: hd, base: gb, tip: along(gb, gz, 0.34), dir: gz, flash: 0, side: 0 }];
        if (ch.beast) {
          var hg = [hd[0] + 0.02 * gz[0] - 0.035 * gup[0], hd[1] + 0.02 * gz[1] - 0.035 * gup[1], hd[2] + 0.02 * gz[2] - 0.035 * gup[2]];
          pose.mounts = [{ joint: hd, base: hg, tip: along(hg, gz, ch.beast.jaw), dir: gz, flash: 0, side: 0 }];
          pose.jaw = 0; pose.alert = 0; pose.flex = 0;
          pose.neck = along(fr, ax, 0.03, up, 0.10);
          if (ch.tail) pose.tailPts = limp('tail', along(bk, ax, ch.tail.at[0] + (ch.beast.back || ch.beast.half), up, ch.tail.at[1]), b.tailPts, 0.03), pose.tail = pose.tailPts[ch.tail.n];
        }
      } else {
        var ta = R.aim * 0.5, tc = Math.cos(R.tw || 0), tj = along(md, ax, 0.05, up, 0.6);
        var td = [(ax[0] * Math.cos(ta) + up[0] * Math.sin(ta)) * tc, ax[1] * Math.cos(ta) + up[1] * Math.sin(ta), Math.cos(ta) * Math.sin(R.tw || 0)];
        pose.dome = along(md, ax, -0.05, up, 0.24); pose.eye = along(fr, ax, 0.5, up, -0.04);
        pose.mounts = [{ joint: tj, base: tj, tip: along(tj, td, 1.45), dir: td, flash: 0, side: 0 }];
        if (ch.octo) {
          pose.arms = pose.legs.map(function (l) { return armCurve(l.hip, l.knee, l.ankle, ch.octo.arm.seg); });
          octoMantle(pose, along(md, ax, -0.18, up, 0.30), along(md, ax, -0.46, up, 0.34), ch.octo.mantle); pose.tail = pose.arms[0][6];
          pose.eye = along(md, ax, 0.05, up, 0.17); pose.mounts = [{ joint: md, base: md, tip: pose.eye, dir: ax, flash: 0, side: 0 }];
        }
        if (ch.arthro) {
          // claws and tail are limp chains now: they hang from the body, fall with it and lie where they land
          var Cq = ch.arthro.claw, hf = ch.arthro.half, TQ = ch.tail;
          pose.claws = b.claws.map(function (bc, ci) {
            var sh = along(fr, ax, Cq.at[0] - hf, up, Cq.at[1]); sh[2] = bc.side * Cq.at[2];
            var c4 = limp('claw' + ci, sh, [bc.shoulder, bc.elbow, bc.wrist, bc.tip], 0.05), hv = sub(c4[3], c4[2]), hl = len(hv) || 1;
            var fa = add(c4[2], mul(hv, 0.3)), fb = add(fa, mul(hv, 0.7)); fb[1] += 0.02; fb[2] -= bc.side * 0.05;
            return { shoulder: c4[0], elbow: c4[1], wrist: c4[2], tip: c4[3], fingerA: fa, fingerB: fb, side: bc.side, open: 0.3 };
          });
          if (ch.arthro.thorax) pose.thorax = [along(md, ax, ch.arthro.thorax[0], up, ch.arthro.thorax[1]), along(md, ax, ch.arthro.thorax[2], up, ch.arthro.thorax[3])];
          if (ch.arthro.head) pose.eye = along(md, ax, ch.arthro.head[0], up, ch.arthro.head[1]);
          if (TQ) {
          var tq2 = limp('tail', along(bk, ax, TQ.at[0] + hf, up, TQ.at[1]), b.tailPts, 0.05), tqd = sub(tq2[TQ.n], tq2[TQ.n - 1]);
          pose.tailPts = tq2; pose.tail = tq2[TQ.n];
          pose.mounts = [{ joint: tq2[TQ.n - 1], base: tq2[TQ.n - 1], tip: tq2[TQ.n], dir: mul(tqd, 1 / (len(tqd) || 1)), flash: 0, side: 0 }];
          }
        }
      }
    }
    return pose;
  }
  // Back on the feet where the body lies (the bench cross-fades into this; it is not a get-up animation).
  // whatever the hands were doing stops; a load being carried is dropped where it is
  function letGo(S) {
    if (S.carry && S.carry.held) S.events.push({ type: 'drop', pos: S.pose && S.pose.carry ? S.pose.carry.c.slice() : S.carry.at.slice(), heading: S.h });
    if (S.item) S.events.push({ type: 'drop', pos: S.pose && S.pose.item ? S.pose.item.c.slice() : [S.px, S.y, S.pz], heading: S.h });
    S.carry = null; S.item = null; S.actCrouch = 0; S.actBack = 0; calm(S); S.actRise = 0; S.hopWant = 0;
    if (S.act && S.act.name !== 'reload') S.act = null;
  }
  function stand(S, ch, env) { S.rag = null; S.fall = null; S.shove = null; S.lost = null; S.fetch = null; leaveLadder(S, ch, env); }

  var api;                                       // what this file hands out: fall.js adds itself to it
  // st.ease (0..1): how much of the breaks in a part's speed is taken out at the end (js/ease.js)
  /* Longer than this and the springs run away, so a longer step is made in several: when a picture is late, and for whoever is small,
     on whose clock a picture takes long (a person of 30 cm lives 2.5 times as fast as we do). Creatures have their own (ch.finest,
     js/creature.js). What is done once, as a jump or a push, goes with the first of them. */
  var LONGEST = 1 / 30, ONCE = ['jump', 'hit', 'die', 'pounce', 'throw', 'pickup', 'putdown', 'take', 'place', 'punch', 'swing', 'reload', 'bite', 'pinch', 'sting', 'grab', 'ink', 'dart', 'climb', 'drop'];
  function step(S, ch, inp, st, env, dt) {
    var n = Math.min(Math.ceil(dt / (ch.finest || LONGEST) - 0.01), 10000), i, p, rest;
    if (!(n > 1)) return one(S, ch, inp, st, env, dt);
    rest = Object.assign({}, inp); ONCE.forEach(function (k) { delete rest[k]; });
    for (i = 0; i < n; i++) p = one(S, ch, i ? rest : inp, st, env, dt / n);
    return p;
  }
  function one(S, ch, inp, st, env, dt) {
    S.now = (S.now || 0) + dt; if (S.raw) { S.pose = S.raw; S.raw = null; } if (S.recoil && S.mode !== 'ground') S.recoil = null;
    var ev0 = S.events.length, p = move(S, ch, inp, st, env, dt); if (ch.mouth) ch.mouth(S, ch, inp, dt);      // (js/mouth.js)
    if (p && p.props && ch.kind === 'biped' && !p.sheath && bladeOf(S)) p.sheath = worn(S, ch, p);
    if (st.ease > 0 && api.soften && !S.inner) { S.raw = S.pose; p = S.pose = api.soften(S, ch, dt, st.ease, ev0); }
    return p;
  }
  function move(S, ch, inp, st, env, dt) {
    if (ch.own) { ch.own(S, ch, inp, st, env, dt); return S.pose; }      // a body with a way of its own to go (js/wings.js)
    if (S.mode === 'fall' || S.mode === 'rise') { api.fall.step(S, ch, inp, st, env, dt); return S.pose; }
    if (S.mode === 'soar') { api.soar.step(S, ch, inp, st, env, dt); return S.pose; }      // (on wings: js/winged.js)
    if (S.wear) { inp = api.soar.before(S, ch, inp, env, dt); if (S.mode === 'soar') { api.soar.step(S, ch, inp, st, env, dt); return S.pose; } }
    if (S.lost) inp = api.fall.rise.without(S, ch, inp, env, dt);      // (what he dropped still lies there)
    if (api.fall) S.asked = { inp: inp, st: st };      // (what a body was at when it was knocked down)
    if ((env.things || env.friction) && ch.human && api.stumble && S.mode === 'ground') { inp = api.stumble.before(S, ch, inp, env, dt); st = api.stumble.style(S, st); if (S.mode === 'fall') { api.fall.step(S, ch, inp, st, env, dt); return S.pose; } } else if (S.path) S.path = null;
    if (S.shove) { inp = api.fall.before(S, ch, inp, env, dt); if (S.mode === 'fall') { api.fall.step(S, ch, inp, st, env, dt); return S.pose; } }
    if (ch.fish) { stepFish(S, ch, inp, st, env, dt); return S.pose; }
    if (ch.worm) { stepWorm(S, ch, inp, st, env, dt); return S.pose; }
    if (ch.blob) { stepBlob(S, ch, inp, st, env, dt); return S.pose; }
    if (inp.die && S.mode === 'swim') { if (ch.octo) leaveSwim(S, ch, env); else if (S.swim) { var ys = S.y; S.swim = null; leaveLadder(S, ch, env); S.y = S.lastY = ys; } }
    if (inp.die && S.mode !== 'ragdoll' && S.local && S.local.legs && S.local.legs.length) { letGo(S); ragdollStart(S, ch, env, inp.die); }
    if (S.mode === 'ragdoll') stepRagdoll(S, ch, inp, st, env, dt);
    else if (S.mode === 'swim') (ch.octo ? stepSwim : stepSwimBody)(S, ch, inp, st, env, dt);
    else if (S.mode === 'fly') stepFly(S, ch, inp, st, env, dt);
    else if (S.mode === 'ledge') stepLedge(S, ch, inp, st, env, dt);
    else if (S.mode === 'ride') stepRide(S, ch, inp, st, env, dt);
    else if (S.mode === 'ladder') stepLadder(S, ch, inp, st, env, dt);
    else stepGround(S, ch, inp, st, env, dt);
    if (S.path && S.mode === 'ground') api.stumble.after(S, ch, inp, env, dt);
    if (S.lost) api.fall.rise.after(S, ch, inp, env, dt);
    if (S.wear) api.soar.after(S, ch, inp, st, env, dt);
    return S.pose;
  }

  // Blend two poses of the same character (used to cross-fade between modes).
  function blendPose(a, b, t) {
    if (typeof b === 'number') return typeof a === 'number' ? lerp(a, b, t) : b;
    if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length ? b.map(function (v, i) { return blendPose(a[i], v, t); }) : b;
    if (b && typeof b === 'object') {
      var o = {};
      for (var k in b) o[k] = a && typeof a === 'object' ? blendPose(a[k], b[k], t) : b[k];
      return o;
    }
    return b;
  }

  api = {
    G: G, CHARACTERS: CHARACTERS, createState: createState, setSeed: setSeed, step: step, enterLadder: enterLadder, leaveLadder: leaveLadder, stand: stand, place: place, enterSwim: enterSwim, leaveSwim: leaveSwim, enterFly: enterFly, leaveFly: leaveFly, grabLedge: grabLedge, mountUp: mountUp, dismount: dismount,
    // the numeric kernel on its own, for the ports in other languages to be checked against
    manner: manner, MANNERS: MANNERS, thing: thing,
    kernel: { clamp: clamp, lerp: lerp, frac: frac, smooth: smooth, decay: decay, spring: spring, ease: ease, idleNoise: idleNoise, idlePeriod: idlePeriod, gaitParams: gaitParams, reachChain: reachChain }, frameOf: frameOf, l2w: l2w, w2l: w2l, wrapPi: wrapPi,
    eased: function (f) { api.soften = f; }, blendPose: blendPose, bulk: bulk, ik2: ik2, PROPS: PROPS, KITS: KITS, kitFits: kitFits, kitsOf: kitsOf, CRATE: CRATE, PUNCH: PUNCH, SWINGS: SWINGS, BLADES: BLADES, reachOf: reachOf, propBy: propBy, shapes: shapes, coming: coming, gapOf: gapOf, muzzles: muzzles, lob: lob, startReload: startReload, LAD_PH: LAD_PH, LAD_DUTY: LAD_DUTY, idlePeriod: idlePeriod
  };
  return api;
});
