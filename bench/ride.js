// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The stage's people on a motorcycle or a hovercycle (js/wheels.js, js/rider.js): the machines, what the rider is asked to do, and what
   of it goes to the graphics card. Two machines are made from their recipes when they are first asked for; one can be one's own.

   var Ride = StageRide(a)
     a: { G, Wheels, Rider, build(model) -> Promise of { shapes }, kitchen(), recipe(name) -> its text, rolling(glb, wheels), set, beast(), height(x, z), say(text, bad), changed() }
   Ride.take(id)         '' | 'motorcycle' | 'hovercycle' | 'own' -> Promise; Ride.own(glb, wheels, name) takes one's own
   Ride.on()             somebody rides now;  Ride.V(), Ride.set(): the machine's data, and its model with what is drawn of it
   Ride.begin(c, at, h, env), Ride.step(c, k, inp, t, style, env, dt)     c: one of the cast; c.X: what is under him                          */
var StageRide = function (a) {
  'use strict';
  var NAMES = { motorcycle: 'night-courier', hovercycle: 'dune-skimmer' }, kept = {}, now = null, busy = null, me = {}, set = a.set;
  function keep(id, glb, w, name) { var m = a.rolling(glb, w); m.label = m.label || name; return a.build(m).then(function (r) { return kept[id] = { id: id, model: m, shapes: r.shapes, drives: w, name: m.label || name, jData: null, jW: 0, jH: 0, jTex: null, worlds: [] }; }); }
  function machine(id) {
    if (kept[id]) return Promise.resolve(kept[id]); if (!NAMES[id]) return Promise.reject(new Error('There is no such machine.'));
    a.say('Making the ' + id + ' from its recipe: some seconds ...'); return new Promise(function (r) { setTimeout(r, 40); }).then(function () { var q = a.kitchen().make(a.recipe(NAMES[id]), { texture: 1024 }), g; if (!q.bytes) throw new Error('It could not be made.'); g = a.G.read(q.bytes); return keep(id, g, a.Wheels.open(g), id); });
  }
  me.take = function (id) {
    if (!id) { now = null; set.ride = ''; busy = null; a.changed(); return Promise.resolve(); } set.ride = id; var p = machine(id).then(function (m) { if (set.ride !== id) return; now = m; busy = null; a.changed(); a.say(''); }, function (e) { set.ride = ''; now = null; busy = null; a.say(e.message, true); a.changed(); }); busy = p; return p;
  };
  me.own = function (glb, w, name) { set.ride = 'own'; return keep('own', glb, w, name).then(function (m) { now = m; a.changed(); }); };
  me.ready = function () { return busy || Promise.resolve(); };
  me.on = function () { return !!(now && set.ride && !a.beast()); }; me.V = function () { return now && now.drives.vehicle; }; me.now = function () { return now; }; me.has = function (id) { return !!kept[id]; }; me.name = function (id) { return kept[id] ? kept[id].name : ''; };
  me.floats = function () { return me.on() && !!me.V().hover; };
  me.most = function () { return Math.min(30, Math.floor(me.V().vmax)); };
  me.begin = function (c, at, h, env) { var V = me.V(); c.X = a.Wheels.create(V, env, { x: at[0], z: at[1], h: h || 0 }); a.Wheels.setSeed(c.X, c.S.seed || 1); if (!a.Rider.sit(c.S, c.ch, c.X, V)) c.X = null; c.V = V; };
  // a place so far off in that direction from him, and as high as a man's chest there
  function there(X, way, far) { var h = X.h + way, x = X.px + far * Math.cos(h), z = X.pz + far * Math.sin(h); return [x, a.height(x, z) + 1.2, z]; }
  var WAYS = { ahead: 0.06, left: -1.45, right: 1.45, behind: Math.PI - 0.12 };
  me.step = function (c, k, inp, t, once, style, env, dt) {
    var X = c.X, V = c.V, q = { speed: inp.speed, steer: inp.steer, crouch: set.crouch, tuck: 0.3 }, clock = (t.clock || 0) + 1.7 * k; if (inp.heading != null) { q.heading = inp.heading; delete q.steer; } if (set.brake) q.brake = true; if (once.jump) q.jump = true; if (V.hover && set.fly) q.height = Math.max(set.high, 1); V.soft = set.springs;
    if (once.hit) { var w = X.h + 1.5 * (k % 2 ? -1 : 1), p = 0.75 * V.mass; q.push = [p * Math.cos(w), 0.1 * p, p * Math.sin(w)]; }
    if (set.gaze) q.look = there(X, WAYS[set.gaze], 18); else if (inp.look) q.look = inp.look;
    if (set.drawn) { q.armed = true; var m = set.mark; q.aim = m === 'pointer' && inp.look ? inp.look : there(X, m === 'sweep' || m === 'pointer' ? [-1.3, -0.2, 0.9, 2.6, -2.5][Math.floor(clock / 2.2) % 5] : WAYS[m] == null ? 0 : WAYS[m], 15); if (set.firing) q.fire = clock % 1.5 < 1.0; }
    a.Wheels.step(X, V, q, style, env, dt); return a.Rider.step(c.S, c.ch, X, V, q, style, env, dt);
  };
  me.world = function (c, s) { return now && c.X ? now.drives.world(c.X, s) : null; };
  return me;
};
