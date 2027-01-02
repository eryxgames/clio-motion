// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Films from the Model Stage: a framed picture in the shape a feed or a story wants, with a title, that repeats without a
   jump. The stage's own parts come in as `a` (see the call in stage.js). A film is simulated first, frame by frame, then
   drawn at full size and handed to the browser's H.264 encoder, so a slow machine makes the same film, only later.

   Everything that matters stays inside `box`: a story's top and bottom are covered by the app, and a reel shows only its
   middle 4:5 in the feed. */
var StageFilm = function (a) {
  'use strict';
  var FPS = 30, RUN = 10, T = Math.tan(0.31), $ = function (id) { return document.getElementById(id); };
  var SHAPES = { '4:5': { w: 1080, h: 1350, box: [60, 58, 1020, 1292] }, '9:16': { w: 1080, h: 1920, box: [60, 300, 1020, 1580] }, '16:9': { w: 1920, h: 1080, box: [84, 66, 1836, 1014] } };
  var PALS = { light: { air: 'd5dcd7', floor: 'a9b3ab', lines: '7f8b83', accent: 'cf4f08', ink: '18201e' }, dark: { air: '131a19', floor: '3a4542', lines: '5d6b66', accent: 'ff7b2e', ink: 'e9eeea' } };
  var SOURCE = 'CLIo Motion, Daniel Sandner. doi.org/10.5281/zenodo.25193046';
  // films worth making: one thing shown in each, and said in one line (seed: a person who happens to look about within the few seconds)
  var IDEAS = {
    life: { set: { seed: 114, speed: 1.35, n: 1, kit: 'hands', slow: false, close: false }, cam: [0.62, 0.05], f: { shot: 'life', turn: 'still', secs: 8, act: 'none', head: 'Same walk, with and without life', sub: 'Every step, glance and sway comes out a little different.' } },
    skin: { set: { seed: 204, speed: 1.4, n: 1, kit: 'hands', slow: false, close: false }, cam: [0.75, 0.08], f: { shot: 'skin', turn: 'still', secs: 8, act: 'none', head: 'No recorded motion', sub: 'Rules move a simple body. The model follows it.' } },
    five: { set: { seed: 7, speed: 1.3, n: 5, kit: 'hands', slow: false, close: false }, cam: [-0.02, 0.20], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'none', head: 'Five people, one set of rules', sub: 'Each has a rhythm and a way of looking around.' } },
    hands: { set: { seed: 7, speed: 0, n: 1, kit: 'hands', slow: false, close: true }, cam: [0.95, 0.16], f: { shot: 'stage', turn: 'still', secs: 8, act: 'take', head: 'A hand is never quite still', sub: 'It opens on the way, then closes to fit what it takes.' } },
    run: { set: { seed: 7, speed: 3.8, n: 1, kit: 'hands', slow: true, close: false }, cam: [1.05, 0.04], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'none', head: 'A run, four times slower', sub: 'Shoulders, arms and head answer every step.' } },
    fall: { set: { seed: 7, speed: 2.6, n: 1, kit: 'hands', slow: true, close: false, blow: { push: 220, from: 'back', at: 'chest', out: false, up: false } }, cam: [1.15, 0.10], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'knock', head: 'Nobody animated this fall', sub: 'One push, and muscles that try to save him.' } },
    up: { set: { seed: 7, speed: 1.3, n: 1, kit: 'hands', slow: false, close: false, blow: { push: 240, from: 'front', at: 'chest', out: false, up: true, way: '', pace: 1 } }, cam: [0.95, 0.12], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'knock', head: 'Down, and up again', sub: 'How he gets up follows from how he fell.' } },
    wings: { set: { seed: 7, speed: 2.4, n: 1, kit: 'hands', slow: false, close: false, wear: 'feathers', high: 0.7 }, cam: [0.62, 0.06], f: { shot: 'stage', turn: 'sway', secs: 12, act: 'soar', head: 'Wings, worked out live', sub: 'They fold on the back and open to leave the ground.' } },
    trip: { set: { seed: 8, speed: 2.4, n: 1, kit: 'hands', slow: false, close: false, way: 'things', heed: 0, blow: { push: 220, from: 'front', at: 'chest', out: false, up: true, way: '', pace: 1.1 } }, cam: [1.05, 0.12], f: { shot: 'stage', turn: 'sway', secs: 13, act: 'none', head: 'He never looks down', sub: 'What he trips over, and how, is worked out live.' } },
    walks: { set: { seed: 7, speed: 1.4, n: 1, kit: 'hands', slow: false, close: false }, cam: [0.42, 0.05], f: { shot: 'walks', turn: 'still', secs: 8, act: 'none', head: 'Same bones, another walk', sub: 'Hips, shoulders and width of step: a few numbers.' } },
    weight: { set: { seed: 7, speed: 1.3, n: 1, kit: 'heavy', slow: false, close: false }, cam: [0.58, 0.05], f: { shot: 'weight', turn: 'still', secs: 8, act: 'none', head: 'A heavy gun is heavy', sub: 'The body stands against what it carries.' } },
    arms: { set: { seed: 7, speed: 0, n: 1, kit: 'arms', slow: false, close: false }, cam: [0.80, 0.06], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'fire', head: 'Up, on, and down again', sub: 'A heavy gun swings past what it is aimed at.' } },
    shot: { set: { seed: 7, speed: 0, n: 1, kit: 'arms', slow: true, close: false }, cam: [1.10, 0.05], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'shot', head: 'A shot, four times slower', sub: 'The push goes through him: shoulder, trunk, hips, head.' } },
    load: { set: { seed: 7, speed: 0, n: 1, kit: 'shotgun', slow: false, close: false }, cam: [0.62, 0.07, 2.35], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'load', head: 'Round by round', sub: 'The hand works the pump, then fetches every shell itself.' } },
    sights: { set: { seed: 7, speed: 0, n: 1, kit: 'arms', slow: false, close: false }, cam: [0.85, 0.05, 2.15], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'fire', head: 'Cheek to the stock', sub: 'The gun goes up to the eye, the head down to the gun.' } },
    blade: { set: { seed: 7, speed: 0, n: 1, kit: 'sword', slow: false, close: false, goOn: false, shield: false }, cam: [0.72, 0.07, 4.7], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'blows', head: 'The edge goes first', sub: 'Hips, shoulders, arm, blade: in that order.' } },
    cut: { set: { seed: 7, speed: 0, n: 1, kit: 'sword', slow: true, close: false, goOn: false, shield: false }, cam: [1.05, 0.06, 4.7], f: { shot: 'stage', turn: 'sway', secs: 7, act: 'blows', head: 'A cut, four times slower', sub: 'The foot comes down as the blade is at its fastest.' } },
    post: { set: { seed: 7, speed: 0, n: 1, kit: 'sword', slow: false, close: false, goOn: false, shield: false, foe: 'post' }, cam: [1.10, 0.07, 4.7], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'blows', head: 'What it meets, stops it', sub: 'The blade springs back, and the arm goes with it.' } },
    duel: { set: { seed: 4, speed: 0, n: 1, kit: 'sword', slow: false, close: false, goOn: false, shield: false, foe: 'duel' }, cam: [1.30, 0.07, 5.0], f: { shot: 'stage', turn: 'sway', secs: 14, act: 'duel', head: 'Nobody wrote this fight', sub: 'Each one sees a blow begin and has a moment to act.' } },
    draw: { set: { seed: 7, speed: 0, n: 1, kit: 'katana', slow: false, close: false, goOn: false, shield: false, home: true }, cam: [-0.62, 0.06, 3.95], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'draw', head: 'Drawn, and that is the cut', sub: 'One hand pulls the scabbard back, the other the blade.' } },
    both: { set: { seed: 7, speed: 0, n: 1, kit: 'longsword', slow: false, close: false, goOn: false, shield: false }, cam: [0.62, 0.07, 4.9], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'blows', head: 'Two hands on one hilt', sub: 'Heavier, so it starts later and goes on longer.' } },
    cross: { set: { seed: 6, speed: 0, n: 1, kit: 'longsword', foeKit: 'katana', slow: false, close: false, goOn: false, shield: false, foe: 'duel' }, cam: [1.30, 0.07, 5.0], f: { shot: 'stage', turn: 'sway', secs: 14, act: 'duel', head: 'Longsword against katana', sub: 'Without a shield, the blade has to do both.' } },
    log: { set: { seed: 7, kit: 'axe', site: '', speed: 0, n: 1, slow: false, close: false, work: true, shoulder: false, tempo: 1, foe: '' }, cam: [0.95, 0.08, 4.6], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'none', head: 'The log is in the way', sub: 'One hand slides down the handle as the axe falls.' } },
    tree: { set: { seed: 7, kit: 'axe', site: 'side', speed: 0, n: 1, slow: false, close: false, work: true, shoulder: false, tempo: 1, foe: '' }, cam: [0.62, 0.06, 4.8], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'none', head: 'It starts in the feet', sub: 'Weight, hips, shoulders, arms, and last the axe.' } },
    nail: { set: { seed: 7, kit: 'hammer', site: '', speed: 0, n: 1, slow: false, close: false, work: true, shoulder: false, tempo: 1, foe: '' }, cam: [0.80, 0.10, 3.5], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'none', head: 'Two blows a second', sub: 'The elbow lifts the hammer. The rest is weight.' } },
    pick: { set: { seed: 7, kit: 'pickaxe', site: '', speed: 0, n: 1, slow: false, close: false, work: true, shoulder: false, tempo: 1, foe: '' }, cam: [1.05, 0.08, 4.6], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'none', head: 'Hard ground', sub: 'How far he bends follows from where the point has to go.' } },
    dig: { set: { seed: 7, kit: 'shovel', site: '', speed: 0, n: 1, slow: false, close: false, work: true, shoulder: false, tempo: 1, foe: '' }, cam: [0.70, 0.10, 4.6], f: { shot: 'stage', turn: 'sway', secs: 11, act: 'none', head: 'One heap becomes two', sub: 'Dig, turn, throw: the back does the least it can.' } },
    wheels: { land: 'rough', set: { seed: 7, speed: 3, n: 1, kit: 'hands', slow: false, close: false }, cam: [0.95, 0.10, 3.4], f: { shot: 'stage', turn: 'sway', secs: 8, act: 'none', head: '', sub: '' } },
    leap: { set: { seed: 7, speed: 3, n: 1, kit: 'hands', slow: true, close: false }, cam: [1.20, 0.05, 3.5], f: { shot: 'stage', turn: 'still', secs: 7, act: 'jump', head: '', sub: '' } },
    halt: { set: { seed: 7, speed: 6, n: 1, kit: 'hands', slow: false, close: false }, cam: [1.50, 0.06, 3.5], f: { shot: 'stage', turn: 'still', secs: 6, act: 'halt', head: '', sub: '' } },
    hunt: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, prey: 'person' }, cam: [0.85, 0.14, 3.6], f: { shot: 'stage', turn: 'still', secs: 9, act: 'hunt', head: 'It takes what it can reach', sub: 'The arms pull, he falls. His weight pulls back at them.' } },
    toss: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, prey: 'things' }, cam: [0.95, 0.16, 3.8], f: { shot: 'stage', turn: 'sway', secs: 10, act: 'none', head: 'It takes, and it throws', sub: 'Arms go out, wind round, lift and fling.' } },
    swing: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, around: 'pillars', arms: 'haul' }, cam: [1.9, 0.02, 4.0], f: { shot: 'stage', turn: 'still', secs: 9, act: 'none', head: 'From beam to beam', sub: 'Arms shoot out, hold and let go. Its speed stays with it.' } },
    below: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, prey: 'person', arms: 'buried' }, cam: [0.8, 0.20, 3.4], f: { shot: 'stage', turn: 'still', secs: 9, act: 'hunt', head: 'Something under the ground', sub: 'They come up round him, feel for him and drag him down.' } },
    stilts: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, arms: 'stilt' }, cam: [0.95, 0.08, 3.4], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'none', head: 'Legs made of arms', sub: 'Bundles are set down in turn and carry it high.' } },
    wheel: { set: { seed: 7, speed: 1, n: 1, slow: false, close: false, arms: 'tumble' }, cam: [1.35, 0.10, 3.4], f: { shot: 'stage', turn: 'still', secs: 8, act: 'none', head: 'A wheel without a rim', sub: 'It rolls over its own arms and never stops falling.' } },
    lean: { set: { ride: 'motorcycle', seed: 7, speed: 13, n: 1, slow: false, close: false }, cam: [0.55, 0.06, 3.6], f: { shot: 'stage', turn: 'sway', secs: 10, act: 'weave', head: 'It steers left to go right', sub: 'The bike falls into the curve. The rider goes with it.' } },
    over: { set: { ride: 'motorcycle', seed: 7, speed: 14, n: 1, slow: false, close: false, drawn: true, mark: 'behind' }, cam: [0.95, 0.08, 3.6], f: { shot: 'stage', turn: 'sway', secs: 9, act: 'rearward', head: 'One hand on the bars', sub: 'He turns from the hips up, as far as his back lets him.' } },
    skim: { land: 'hills', set: { ride: 'hovercycle', seed: 7, speed: 12, n: 1, slow: false, close: false }, cam: [0.80, 0.07, 3.8], f: { shot: 'stage', turn: 'sway', secs: 11, act: 'rise', head: 'No wheels, no road', sub: 'It rides on air, jumps, and flies when asked to.' } },
    step: { set: { seed: 7, speed: 0, n: 1, kit: 'katana', slow: true, close: false, goOn: false, shield: false, foe: '', stance: '' }, cam: [1.10, 0.06, 4.7], f: { shot: 'stage', turn: 'sway', secs: 7, act: 'blows', head: 'The step is half the cut', sub: 'One foot goes, the other is drawn up behind it.' } },
    slip: { set: { seed: 3, speed: 1.5, n: 1, kit: 'hands', slow: false, close: false, way: 'wet', heed: 0, blow: { push: 220, from: 'front', at: 'chest', out: false, up: true, way: '', pace: 1.1 } }, cam: [1.05, 0.12], f: { shot: 'stage', turn: 'sway', secs: 10, act: 'none', head: 'Mind the ice', sub: 'The floor holds less than the step asks of it.' } }
  };
  var f = { on: false, shot: 'stage', shape: '4:5', secs: 8, loop: true, turn: 'still', title: 'lab', ground: 'light', act: 'none', head: '', sub: '', source: true, sound: true }, over = $('over'), og = over.getContext('2d'), at = null, busy = null, made = null, idea = 'stage', spare = document.createElement('canvas').getContext('2d');
  function rgb(h) { return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); }
  function linear(c) { return c.map(function (x) { return Math.pow(x, 2.2); }); }
  function pal() { return PALS[f.ground]; }

  // ------------------------------------------------------------- the lettering (which font and how large: js of its own, type.js)
  var Brand = StageBrand({ source: SOURCE, changed: function () { at = null; } });      // the mark of another project (brand.js)
  function source() { return f.title === 'own' ? Brand.source : SOURCE; }
  var Type = StageType({ words: function (r) { return r ? f[r].trim() : f.head + f.sub + f.head.toUpperCase() + f.sub.toUpperCase() + source() + Brand.line; }, changed: function () { at = null; } });
  function wrap(g, t, w) { var out = [], l = ''; t.split(/\s+/).forEach(function (x) { if (l && g.measureText(l + ' ' + x).width > w) { out.push(l); l = x; } else l = l ? l + ' ' + x : x; }); if (l) out.push(l); return out; }
  // where the words go and what is left for the figure, in the shape's own pixels
  function layout(g) {
    var s = SHAPES[f.shape], b = s.box, wide = s.w > s.h, W = wide ? 0.46 * s.w : b[2] - b[0], o = { b: b, lines: [], top: b[3] }, y = b[3], T1 = Type.type.head, T2 = Type.type.sub, big = T1.size, small = T2.size, size = 100 * big + 4, h, t;
    // (everything is counted in the heights of the first two fonts; a larger headline may take three lines)
    if (f.source && source()) { var z = 25 * small; g.font = Type.font('sub', z); z *= Math.min(1, W / g.measureText(source()).width); o.src = z; o.source = y - 4 * small; y -= Math.max(46 * z / 25, 30); }
    if (f.sub.trim()) { t = f.sub.trim(); if (T2.caps) t = t.toUpperCase(); g.font = Type.font('sub', 35 * small); o.sub = wrap(g, t, W); o.gap = 46 * small; o.emSub = Type.px('sub', 35 * small); y -= o.gap * o.sub.length; o.subY = y + 34 * small; y -= 14; }
    if (f.head.trim()) {
      t = f.head.trim(); if (T1.caps) t = t.toUpperCase(); var least = 60 * Math.min(1, big), lines = big > 1.2 ? 3 : 2; do { size -= 4; g.font = Type.font('head', size); h = wrap(g, t, W); var over1 = h.some(function (l) { return g.measureText(l).width > W; }); } while ((h.length > lines || over1) && size > (over1 ? 24 : least) || h.length === lines && size > 76 * big && g.measureText(h[lines - 1]).width < 0.3 * W);
      // letters with a mark above or a tail below need more room between the lines than bare capitals
      var up = 0, down = 0; h.forEach(function (l) { var m = g.measureText(l); up = Math.max(up, m.actualBoundingBoxAscent / size); down = Math.max(down, m.actualBoundingBoxDescent / size); }); o.pitch = size * Math.max(1, up + (down > 0.17 ? down + 0.06 : 0.1)); o.head = h; o.size = size; o.emHead = Type.px('head', size); o.tight = size < 100 * big - 0.5; y -= o.pitch * h.length; o.headY = y + 0.80 * size; y -= 8 + (up > 0.84 ? (up - 0.8) * size : 0);
    }
    o.top = y; var name = a.set.close && !wide ? 0.12 * s.w : 0, mark = f.title === 'own' ? Brand.box(wide ? W : b[2] - b[0]) : null, room = f.title === 'none' ? 0 : f.title === 'own' ? (mark ? mark.h + 4 : 0) + (mark && mark.h > 80 && Brand.line ? 40 : 0) : 62; o.mark = wide ? W : b[2] - b[0]; o.fig = wide ? [f.head.trim() || f.sub.trim() ? 0.40 * s.w : 0, b[1] - 10, s.w, b[3] - 6] : [name, b[1] + room, s.w, o.top - (f.shot === 'stage' ? 22 : 84)];
    return o;
  }
  function write(g, W, H, u) {
    var s = SHAPES[f.shape], k = W / s.w, p = pal(), o = layout(spare), b = o.b, ink = '#' + p.ink, wide = s.w > s.h, i; g.setTransform(k, 0, 0, k, 0, 0); g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
    // the floor's lines are quieter under the words
    if (o.head || o.sub) { var c = rgb(p.air).map(function (x) { return Math.round(255 * x); }).join(','), y0 = o.top - 130, q = wide ? g.createRadialGradient(0, s.h, 0, 0, s.h, 0.62 * s.w) : g.createLinearGradient(0, y0, 0, o.top + 60); q.addColorStop(wide ? 1 : 0, 'rgba(' + c + ',0)'); q.addColorStop(wide ? 0 : 1, 'rgba(' + c + ',.86)'); if (wide) q.addColorStop(0.55, 'rgba(' + c + ',.7)'); g.fillStyle = q; if (wide) g.fillRect(0, 0, 0.62 * s.w, s.h); else g.fillRect(0, y0, s.w, s.h - y0); }
    if (a.set.close && f.title !== 'none') { var c1 = rgb(p.air).map(function (x) { return Math.round(255 * x); }).join(','), q1 = g.createLinearGradient(0, 0, 0, b[1] + 230); [[0, 0.98], [0.55, 0.88], [1, 0]].forEach(function (e) { q1.addColorStop(e[0], 'rgba(' + c1 + ',' + e[1] + ')'); }); g.fillStyle = q1; g.fillRect(0, 0, s.w, b[1] + 230); }
    var cols = panels();
    if (pair()) {
      var mid = (cols[0].x + cols[0].w) * s.w; g.fillStyle = ink; g.globalAlpha = 0.28; g.fillRect(mid - 1.5, wide ? 0 : o.fig[1] - 10, 3, wide ? s.h : o.fig[3] - o.fig[1] + 74); g.globalAlpha = 1; g.textAlign = 'center'; g.font = Type.font('name', 46);
      cols.forEach(function (q, n) { g.fillStyle = n ? '#' + p.accent : ink; g.fillText(q.label, (q.x + q.w / 2) * s.w, wide ? b[3] : o.fig[3] + 48); });
    }
    if (f.shot === 'skin') {
      var x = sweep(u) * s.w, ly = wide ? b[3] : o.fig[3] + 48; g.fillStyle = '#' + p.accent; if (x > 1 && x < s.w - 1) { g.fillRect(x - 3, 0, 6, wide ? s.h : ly + 16); g.font = Type.font('name', 46); g.textAlign = 'right'; g.fillText('The rules', x - 24, ly); g.fillStyle = ink; g.textAlign = 'left'; g.fillText('The model', x + 24, ly); }
    }
    g.textAlign = 'left'; g.fillStyle = ink;
    if (f.title === 'lab') { var L = EigensoundLogo, z = 58 / L.h; g.save(); g.translate(b[0], b[1]); g.scale(z, z); g.fill(new Path2D(L.d), 'evenodd'); g.restore(); g.font = Type.font('name', 33); g.fillText('Model Stage', b[0] + 2, b[1] + 98); }
    if (f.title === 'own') { var mh = Brand.draw(g, b[0], b[1], o.mark, ink); if (Brand.line) { g.fillStyle = ink; g.font = Type.font('name', 33); g.fillText(Brand.line, b[0] + (mh ? 2 : 0), b[1] + (mh ? mh + 40 : 30)); } }
    if (f.title === 'page') { g.font = Type.font('head', 66); g.fillText('MODEL STAGE', b[0], b[1] + 52); }
    if (o.head) { g.font = Type.font('head', o.size); for (i = 0; i < o.head.length; i++) g.fillText(o.head[i], b[0], o.headY + o.pitch * i); }
    if (o.sub) { g.font = Type.font('sub', 35 * Type.type.sub.size); for (i = 0; i < o.sub.length; i++) g.fillText(o.sub[i], b[0], o.subY + o.gap * i); }
    if (o.source) { g.globalAlpha = 0.72; g.font = Type.font('sub', o.src); g.fillText(source(), b[0], o.source); g.globalAlpha = 1; }
    return o;
  }

  // ------------------------------------------------------------- the picture
  function sweep(u) { return 0.5 - 0.5 * Math.max(-1, Math.min(1, 1.22 * Math.cos(2 * Math.PI * u))); }
  function shot() { return f.shot === 'skin' && !a.model() ? 'stage' : f.shot; }
  var NAMED = { man: 'A man', woman: 'A woman', 'trained man': 'A trained man', 'trained woman': 'A trained woman' };
  // two of them side by side, that differ in one thing
  function pair() { var q = shot(); return q === 'life' || q === 'walks' || q === 'weight'; }
  function panels() {
    if (!pair()) return [{ x: 0, w: 1, life: null }];
    var s = SHAPES[f.shape], x0 = s.w > s.h && (f.head.trim() || f.sub.trim()) ? 0.40 : 0, w = (1 - x0) / 2, q = shot(), who = a.set.manner; function one(n, o) { o.x = x0 + n * w; o.w = w; if (o.life === undefined) o.life = null; return o; }
    if (q === 'walks') return [one(0, { who: who ? '' : 'woman', label: who ? 'Anybody' : NAMED.woman }), one(1, { who: who || 'man', label: NAMED[who || 'man'] })];
    if (q === 'weight') return [one(0, { heavy: 0, label: 'Weighs nothing' }), one(1, { heavy: a.set.heavy || 1, label: 'Weighs what it weighs' })];
    return [one(0, { life: 0, label: 'Life off' }), one(1, { life: a.set.life || 1, label: 'Life on' })];
  }
  // o: the layout; q: the panel; c: what the camera looks at
  function reach(who, c, yaw, pit, hw, hh) {
    var D = 0, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit), sc = a.scale(), H = 1.86 * a.tall() * sc;
    who.forEach(function (p) { [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(function (e) { var x = p.x - c[0], y = p.y + e[1] * H - c[1], z = p.z - c[2], r = -x * sy + z * cy + e[0] * 0.42 * sc, l = x * cy + z * sy + 0.18 * sc, d = l * cp + y * sp, v = -l * sp + y * cp; D = Math.max(D, d + Math.abs(r) / (T * hw), d + Math.abs(v) / (T * hh)); }); }); return D;
  }
  // how far away the camera has to be for two who fight (a.room), without haste, but never too near
  function unhurried(v) {
    var R = Math.round(0.7 * FPS), n = v.length, m = v.map(function (x, i) { for (var j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) x = Math.max(x, v[j]); return x; });
    return m.map(function (x, i) { var s = 0, w = 0; for (var j = -R; j <= R; j++) { var k = 1 - Math.abs(j) / (R + 1); s += k * m[Math.max(0, Math.min(n - 1, i + j))]; w += k; } return s / w; });
  }
  function view(o, q, c, u, D, least) {
    var s = SHAPES[f.shape], set = a.set, n = set.n, sc = a.scale(), tl = a.tall(), pw = q.w * s.w, x0 = Math.max(o.fig[0], q.x * s.w), x1 = Math.min(o.fig[2], (q.x + q.w) * s.w), h = o.fig[3] - o.fig[1];
    var tall = set.close ? 0.62 : a.riding() ? 2.15 : 2.02 * tl, wide = a.riding() && !set.close ? 2.5 * Math.abs(Math.sin(a.cam.yaw)) + 1.35 * Math.abs(Math.cos(a.cam.yaw)) : set.close ? 0.5 : a.long() ? 1.12 * a.long() * (Math.abs(Math.sin(a.cam.yaw)) + 0.45 * Math.abs(Math.cos(a.cam.yaw))) : (1.24 + 0.11 * set.speed + (a.armed() ? 0.5 * Math.abs(Math.sin(a.cam.yaw)) : 0)) * tl, span = f.act === 'soar' ? a.span() : 0, yaw = a.cam.yaw + (f.turn === 'sway' ? (n > 1 ? 0.2 : 0.32) * Math.sin(2 * Math.PI * u) : f.turn === 'round' ? 2 * Math.PI * u : 0), near = a.cam.dist / a.backOff(); if (span) { tall = Math.max(tall, 0.62 * span); wide = Math.max(wide, 0.92 * span * Math.abs(Math.cos(yaw)) + 0.45 * span * Math.abs(Math.sin(yaw))); near = 1; }
    if (o.room) return a.room(D, c, yaw, a.cam.pit, (x1 - x0) / s.h); if (typeof D !== 'number') D = n > 1 && !set.close ? reach(D, c, yaw, a.cam.pit, (x1 - x0) / s.h, h / s.h) : sc * Math.max(tall / (h / s.h), wide / ((x1 - x0) / s.h)) / (2 * T);
    if (o.ask) return D; D = Math.max(D * near, least || 0);
    return a.viewFrom(c, D, yaw, a.cam.pit, pw / s.h, (x0 + x1 - 2 * q.x * s.w) / pw - 1, 1 - (o.fig[1] + o.fig[3]) / s.h);
  }
  // frame by frame: who[i] the people of panel i, at[i] what its camera looks at, cell[i] its floor's squares
  function picture(who, eyes, cell, u, W, H, far, least) {
    var o = layout(spare), ps = panels(); a.fit(W, H);
    ps.forEach(function (q, i) {
      var r = [Math.round(q.x * W), 0, Math.round(q.w * W), H], v = view(o, q, eyes[i], u, far ? far[i] : who[i], least && least[i]); if (i === 0 && q.x > 0) { var r0 = [0, 0, r[0], H]; a.paint([], 'simple', { eye: v.eye, at: v.at, vp: v.vp }, r0, { cell: cell[i] }); }
      if (shot() === 'skin') { var x = Math.round(sweep(u) * W); if (x < W) a.paint(who[i], 'model', v, r, { cell: cell[i], cut: [x, 0, W - x, H] }); if (x > 0) a.paint(who[i], 'simple', v, r, { cell: cell[i], cut: [0, 0, x, H] }); }
      else a.paint(who[i], a.set.show, v, r, { cell: cell[i] });
    });
  }
  function middle(who) { if (a.tented() && !a.plays()) { var e0 = who[0].look; return who.length > 1 ? [who.reduce(function (q, p) { return q + p.x / who.length; }, 0), e0[1], who.reduce(function (q, p) { return q + p.z / who.length; }, 0)] : e0.slice(); } var s = a.scale(), x = 0, y = 0, z = 0, n = who.length; if (a.set.close && who[0].hand) return who[0].hand.slice(); who.forEach(function (p) { x += p.x / n; y += p.y / n; z += p.z / n; }); if (n > 1 && a.set.foe === 'duel') { var two = a.midst(who); x = two[0]; z = two[1]; } if (a.riding()) { var b = a.under(who[0]), g = a.height(x, z); return n > 1 || !b ? [x, y + 0.95, z] : [b[0], Math.max(b[1], g) + 0.52, b[2]]; } return [x + (f.act === 'blows' ? 0.42 * s : a.tooled() && a.set.work && a.set.speed < 0.05 ? 0.45 * s : f.act === 'draw' ? 0.28 * s : 0), a.driven() ? y + 0.46 * a.model().height : y + (0.89 - 0.32 * a.set.crouch + (n === 1 ? 0.95 * Math.max(0, 1 - a.cam.dist / 3.6) : 0)) * a.tall() * s, z]; }      // (nearer: the upper half of him; with a blade: he and the room it needs)

  // ------------------------------------------------------------- on the page, before the film is made
  function place() { var st = a.cv.parentElement, s = SHAPES[f.shape], w = st.clientWidth, h = st.clientHeight, k = Math.min((w - 16) / s.w, (h - 16) / s.h), W = Math.round(s.w * k), H = Math.round(s.h * k); [a.cv, over].forEach(function (c) { c.style.width = W + 'px'; c.style.height = H + 'px'; c.style.left = Math.round((w - W) / 2) + 'px'; c.style.top = Math.round((h - H) / 2) + 'px'; }); return [W, H]; }
  // the name in the corner, for a picture of any size: when the stage is recorded as it is used (bench/record.js)
  function corner(g, W, H, ink) {
    if (f.title === 'none') return; var k = 0.62 * Math.min(W, H) / 1080 * (W < H ? 1.25 : 1); g.save(); g.translate(0.035 * Math.min(W, H), 0.035 * Math.min(W, H)); g.scale(k, k); g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    if (f.title === 'own') { var h = Brand.draw(g, 0, 0, 0.6 * W / k, ink); if (Brand.line) { g.fillStyle = ink; g.font = Type.font('name', 33); g.fillText(Brand.line, h ? 2 : 0, h ? h + 40 : 30); } }
    else if (f.title === 'page') { g.font = Type.font('head', 66); g.fillText('MODEL STAGE', 0, 52); } else { var L = EigensoundLogo, z = 58 / L.h; g.save(); g.scale(z, z); g.fill(new Path2D(L.d), 'evenodd'); g.restore(); g.font = Type.font('name', 33); g.fillText('Model Stage', 2, 98); } g.restore();
  }
  var paired = '';
  var space = 0; function duels() { return a.set.foe === 'duel' && a.bladed() && !a.set.close; }
  function live() {
    var q = place(), dpr = Math.min(window.devicePixelRatio || 1, 2), rec = a.taken && a.taken(), W = rec ? rec.w : Math.round(q[0] * dpr), H = rec ? rec.h : Math.round(q[1] * dpr), u = performance.now() / 1000 / f.secs % 1, two = pair(), ps = two && panels(), as = two ? shot() + ps[1].who : ''; if (W < 8) return;
    if (as !== paired || two !== !!a.second()) { paired = as; if (two) { a.recast(); a.first().other = ps[1]; a.as(a.first()); a.second(a.troupe(ps[0].life, ps[0])); } else a.second(null); }
    var tr = a.second(), ws = two ? [a.grab(tr), a.grab(a.first())] : [a.grab(a.first())];
    if (!at || at.length !== ws.length) at = ws.map(middle); ws.forEach(function (w, i) { var m = middle(w); at[i] = at[i].map(function (x, e) { return Math.abs(m[e] - x) > 3 ? m[e] : e === 0 && !a.set.close ? m[e] : x + (m[e] - x) * 0.12; }); });
    var lay = layout(spare), want = 0; if (duels()) { lay.room = true; want = view(lay, panels()[0], at[0], u, ws[0]); space = space ? space + (want - space) * (want > space ? 0.2 : 0.02) : want; } else space = 0;
    picture(ws, at, ws.map(function () { return 1; }), u, W, H, null, [space]); if (over.width !== W || over.height !== H) { over.width = W; over.height = H; } og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, W, H); Type.tell(write(og, W, H, u));
  }

  // ------------------------------------------------------------- making it
  function rest() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function smoothed(p, L, round) {                                                  // a path without its small shaking; one that comes round is smoothed round
    var n = p.length, R = Math.round(0.5 * FPS), out = [], i, j; for (i = 0; i < n; i++) { var s = [0, 0, 0], w = 0; for (j = -R; j <= R; j++) { var q = i + j, sh = 0; if (round) { sh = Math.floor(q / n) * L; q = ((q % n) + n) % n; } else if (q < 0 || q >= n) continue; var k = Math.exp(-4.5 * j * j / (R * R)); s[0] += k * (p[q][0] + sh); s[1] += k * p[q][1]; s[2] += k * p[q][2]; w += k; } out.push([s[0] / w, s[1] / w, s[2] / w]); } return out;
  }
  function config(w, h) {
    if (!window.VideoEncoder) return Promise.resolve(null); var list = ['avc1.640028', 'avc1.64002a', 'avc1.4d0028', 'avc1.42e028', 'avc1.42002a'].map(function (c) { return { codec: c, width: w, height: h, framerate: FPS, bitrate: Math.round(w * h * FPS * 0.24), latencyMode: 'quality', avc: { format: 'avc' } }; });
    return list.reduce(function (p, c) { return p.then(function (r) { return r || VideoEncoder.isConfigSupported(c).then(function (s) { return s.supported ? c : null; }, function () { return null; }); }); }, Promise.resolve(null));
  }
  // the picture as video wants it: BT.709, limited range, colour at half size. Left to itself a browser may write full range, which some players show too dark
  function planes(d, W, H, o) {
    var Y = W * H, C = Y >> 2, w2 = W >> 1, x, y, i, j = 0, a, b, c, e; for (i = 0, x = 0; x < Y; x++, i += 4) o[x] = (11966 * d[i] + 40254 * d[i + 1] + 4064 * d[i + 2] + 1081344) >> 16;
    for (y = 0; y < H; y += 2) for (x = 0; x < w2; x++, j++) { a = 4 * (y * W + 2 * x); b = a + 4; c = a + 4 * W; e = c + 4; var R = d[a] + d[b] + d[c] + d[e], G = d[a + 1] + d[b + 1] + d[c + 1] + d[e + 1], B = d[a + 2] + d[b + 2] + d[c + 2] + d[e + 2]; o[Y + j] = (-6596 * R - 22188 * G + 28784 * B + 33685504) >> 18; o[Y + C + j] = (28784 * R - 26145 * G - 2639 * B + 33685504) >> 18; }
    return o;
  }
  // the simulated part: for each panel its people and its camera, frame by frame
  async function simulate(tell, stop) {
    var ps = panels(), want = Math.round(f.secs * FPS), seam = Math.round((a.set.speed > 0 ? 1.0 : 0.8) * FPS), dt = (a.set.slow ? 0.25 : 1) / FPS, act = a.set.foe === 'duel' && a.bladed() ? 'duel' : f.act === 'duel' || a.set.slow && !/^(knock|shot|blows|draw)$/.test(f.act) && !((a.driven() || a.riding()) && f.act === 'jump') ? 'none' : f.act, fades = f.loop && (a.plays() || a.driven() || a.tented() || a.riding() || act === 'knock' || act === 'duel' || act === 'soar' || a.set.way || a.tooled() && a.set.work || !(a.flat() && a.set.steer === 0)), exact = f.loop && !fades, logs = [], step = dt / Math.sqrt(a.scale()), free = exact && act === 'none' ? Math.round(1.2 * FPS) : 0, all = [], N = 0, i, k, n;
    if (act === 'take' && a.set.speed > 0) act = 'none';
    var slack = Math.max(0.15 * want, 0.45 / dt); seam = Math.round(Math.min(seam * (a.set.slow ? 2 : 1), 0.4 * want)); var len = exact ? Math.ceil(want + slack) + seam + free + 4 : want + (fades ? 15 : 0) + 1, ev = {}; function on(sec, g) { ev[Math.round(sec * FPS)] = g; }
    if (act === 'take') { on(1.1, function (t) { a.lay(t, 0); }); on(Math.max(3.4, 0.62 * f.secs - 0.3), a.putBack); } if (act === 'punch') on(1.1, a.box3); if (act === 'jump') on(1.1, function (t) { t.once.jump = true; }); if (act === 'hit') on(1.1, function (t) { t.once.hit = { impulse: [-1.0, 0, 1.3] }; }); if (act === 'soar') { on(1.0, function (t) { a.flight(t, false); }); if (f.secs > 7) on(f.secs - 3.4, function (t) { a.flight(t, true); }); } if (act === 'fire') { on(1.0, function (t) { t.aimT = f.secs > 6 ? 4.4 : 2.6; }); on(2.0, function (t) { t.fireT = 0.9; }); if (f.secs > 6) on(4.0, function (t) { t.fireT = 0.7; }); } 
    // one of tentacles waits for a second before it hunts
    var hunted = a.set.hunts; if (act === 'hunt') { a.set.hunts = false; on(0.7, function () { a.set.hunts = true; }); }
    // on a motorcycle or a hovercycle: from one curve into the other; a look back and some shots over the shoulder; a jump, then up and down again
    var each = null, kept = { steer: a.set.steer, fly: a.set.fly, firing: a.set.firing, drawn: a.set.drawn }; if (/^(weave|rearward|rise)$/.test(act) && !a.riding()) act = 'none';
    if (act === 'weave' || act === 'rise') each = function (i) { a.set.steer = (act === 'weave' ? 0.62 : 0.34) * Math.sin(2 * Math.PI * (act === 'weave' ? Math.max(1, Math.round(f.secs / 5)) : Math.max(1, Math.round(f.secs / 5.5))) * i / want); };
    if (act === 'rearward') { a.set.drawn = a.set.firing = false; on(0.6, function () { a.set.drawn = true; }); on(1.6, function () { a.set.firing = true; }); on(f.secs - 2.0, function () { a.set.firing = false; }); on(f.secs - 1.6, function () { a.set.drawn = false; }); }
    if (act === 'rise') { a.set.fly = false; on(0.8, function (t) { t.once.jump = true; }); on(0.34 * f.secs, function () { a.set.fly = true; }); on(0.66 * f.secs, function () { a.set.fly = false; }); }
    if (act === 'halt') { on(0.38 * f.secs, function () { a.set.brake = true; }); on(0.74 * f.secs, function () { a.set.brake = false; }); a.set.brake = false; }
    // one shot by itself, then as many as come; he has been aiming since before the film begins
    if (act === 'shot') { var sl = a.set.slow ? 0.25 : 1, sp = a.spin(); on(0.8, function (t) { t.fireT = sp + 0.03; }); on(Math.max(0.42 * f.secs, 0.8 + (sp + 0.75) / sl), function (t) { t.fireT = sp + (a.set.slow ? 0.45 : 1.1); }); }
    // a shot, two rounds to make up for it, and another shot: at the end there is as much in it as at the beginning
    if (act === 'load') { on(0.7, function (t) { t.fireT = 0.03; }); on(1.7, function (t) { t.once.reload = true; }); on(Math.max(0.62 * f.secs, 5.2), function (t) { t.fireT = 0.03; }); }
    // three cuts that run into each other, and a thrust by itself; four times slower there is time for one of them
    if (act === 'blows') { on(0.8, function (t) { a.strike(t, a.set.slow ? ['slash'] : ['slash', a.two() ? 'rise' : 'backhand', 'chop']); }); if (!a.set.slow && f.secs > 6) { var stands = a.set.foe === 'post'; on(stands ? 4.2 : Math.max(0.60 * f.secs, 5.0), function (t) { a.strike(t, stands ? ['thrust', 'slash'] : ['thrust']); }); } }
    // out of the scabbard with a cut, another cut, and home again
    if (act === 'draw') { a.set.home = true; on(0.7, function (t) { a.strike(t, a.set.slow ? ['draw'] : ['draw', 'chop', 'slash']); }); if (!a.set.slow) on(Math.max(0.56 * f.secs, 5.0), function (t) { a.strike(t, ['home']); }); }
    if (act === 'knock') on(a.set.slow ? 0.12 * f.secs : 1.2, function (t) { a.blow(t); });
    for (k = 0; k < ps.length; k++) {
      var t = a.troupe(ps[k].life, ps[k]), fr = []; if (act === 'take') a.lay(t, 0, true); if (act === 'shot' || act === 'load') t.aimT = 1e6;
      for (i = 0; i < (a.set.way ? 1 : 4) * FPS; i++) { a.run(t, 1 / FPS); if (i % 40 === 39) { await rest(); if (stop()) return null; } }
      if (act === 'load') a.short(t); t.log = []; t.clock = 0; t.fx = null; t.cast.forEach(function (c) { c.up = null; }); logs.push(t.log);
      for (i = 0; i < len; i++) { if (ev[i]) ev[i](t); if (each) each(i); a.run(t, dt); fr.push(a.grab(t)); if (i % 12 === 0) { tell('Moving', (k + i / len) / ps.length); await rest(); if (stop()) return null; } }
      all.push(fr);
    }
    if (a.riding()) for (k in kept) a.set[k] = kept[k]; a.set.hunts = hunted;
    tell('Finding the loop', 1); await rest();
    var out = [], order = ps.length > 1 ? [1, 0] : [0]; n = want;
    for (i = 0; i < order.length; i++) {
      k = order[i]; var L = exact ? ClioTake.loop(all[k], { want: want, slack: slack, free: free, seam: seam, N: N || undefined, match: i ? out[order[0]].who[0][0] : undefined }) : null, who = [], j; if (L) n = N = L.N; for (j = 0; j < n + (fades ? 15 : 0); j++) who.push(L ? ClioTake.at(all[k], L, j) : all[k][j]);
      var path = who.map(middle), D = L ? L.D : 0, eyes; if (L && !a.set.close) { var m = [0, 0, 0]; path.forEach(function (p, e) { m[0] += (p[0] - D * e / n) / n; m[1] += p[1] / n; m[2] += p[2] / n; }); eyes = path.map(function (p, e) { return [m[0] + D * e / n, m[1], m[2]]; }); } else eyes = smoothed(path, D, !!L);
      var d = Math.abs(D) / a.scale(), far = 0, lay = layout(spare); lay.ask = true; for (j = 0; j < n; j += 5) far = Math.max(far, view(lay, ps[k], eyes[j], j / n, who[j])); lay.room = duels(); var least = lay.room ? unhurried(who.map(function (w, j) { return view(lay, ps[k], eyes[Math.min(j, eyes.length - 1)], j / n, w); })) : null; out[k] = { least: least, cues: cues(logs[k], L, n, step, k), far: far, who: who, eyes: eyes, cell: d ? d / (5 * Math.max(1, Math.round(d / 5))) : 1, loop: L };
    }
    return { panels: out, N: n, fades: fades, exact: exact };
  }
  // the marks of one panel, moved to where they fall in the loop. In the seam the end of the take turns into its beginning: up to the middle of it the marks are the end's
  function cues(log, L, n, step, panel) {
    var out = [], g = a.scale(); log.forEach(function (e) {
      var F = e.t / step - 1, w = L && L.who[e.who], j = L ? (F - w.s) * L.N / w.n : F, x = e.at[0] * g, z = e.at[2] * g; if (L) { var half = 0.5 * L.seam; if (j < half) return; if (j >= L.N) { j -= L.N; if (j >= half) return; x -= w.dx; z -= w.dz; } } if (j < 0 || j >= n) return;
      if (L) { var u = j / L.N; x += -w.x0 - (w.dx - L.D) * u; z += -w.z0 - w.dz * u; }
      var o = {}; for (var q in e) o[q] = e[q]; o.t = j / FPS; o.at = [x, e.at[1] * g, z]; o.panel = panel; out.push(o);
    }); return out.sort(function (p, q) { return p.t - q.t; });
  }
  // the cue sheet of a film: the marks with where on the picture they are, 
  function sheet(S) {
    var ps = panels(), o = layout(spare), s = SHAPES[f.shape], m = a.model(), list = []; S.panels.forEach(function (p, k) { p.cues.forEach(function (e) {
      var j = Math.min(S.N - 1, Math.round(e.t * FPS)), v = view(o, ps[k], p.eyes[j], j / S.N, p.far, p.least && p.least[j]), q = e.at, M4 = v.vp, x = M4[0] * q[0] + M4[4] * q[1] + M4[8] * q[2] + M4[12], w = M4[3] * q[0] + M4[7] * q[1] + M4[11] * q[2] + M4[15]; e.x = +((2 * (ps[k].x + ps[k].w * (0.5 + 0.5 * x / w)) - 1)).toFixed(3); e.far = +w.toFixed(3); ['t', 'down', 'speed'].forEach(function (z) { if (e[z] != null) e[z] = +e[z].toFixed(4); }); e.at = q.map(function (z) { return +z.toFixed(3); }); list.push(e); }); });
    return { format: 'clio-cues', version: 1, film: { idea: idea, shape: f.shape, shot: shot(), head: f.head, slow: a.set.slow ? 4 : 1, speed: a.set.speed, seed: a.set.seed, land: a.heard().film.land, fps: FPS, frames: S.N, seconds: S.N / FPS, loops: S.exact }, model: a.heard().model,
      panels: ps.map(function (q) { return { x: q.x, w: q.w, life: q.life, who: q.who, heavy: q.heavy }; }), cues: list.sort(function (p, q) { return p.t - q.t; }), sweep: shot() === 'skin' ? Array.from({ length: S.N }, function (_, i) { return +sweep(i / S.N).toFixed(4); }) : null };
  }
  async function make(o) {
    o = o || {}; var s = SHAPES[f.shape], quit = false, tell = function (what, k) { if (o.tell) o.tell(what, k); }, stop = function () { return quit; }, cfg, enc, frames = [], info = null, err = null, i;
    busy = { stop: function () { quit = true; } };
    try {
      await Type.ready(f.head + f.sub + f.head.toUpperCase() + f.sub.toUpperCase() + source() + Brand.line);
      cfg = await config(s.w, s.h); if (!cfg) throw new Error('this browser has no H.264 encoder. Chrome, Edge and Safari have one');
      a.hold(true); if (a.rideReady) await a.rideReady(); var S = await simulate(tell, stop); if (!S) return null;
      var c = document.createElement('canvas'), g; c.width = s.w; c.height = s.h; g = c.getContext('2d', { alpha: false, willReadFrequently: true }); var yuv = new Uint8Array(s.w * s.h * 1.5), HD = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
      enc = new VideoEncoder({ output: function (ch, meta) { var d = new Uint8Array(ch.byteLength), n = Math.round(ch.timestamp * FPS / 1e6) - RUN; ch.copyTo(d); if (n >= 0) frames.push({ data: d, key: ch.type === 'key', at: n }); if (meta && meta.decoderConfig && meta.decoderConfig.description) { var q = meta.decoderConfig.description; info = { avcC: q instanceof ArrayBuffer ? new Uint8Array(q.slice(0)) : new Uint8Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength)), color: HD }; } }, error: function (e) { err = e; } });
      enc.configure(cfg);
      var show = function (j, u) { picture(S.panels.map(function (p) { return p.who[j]; }), S.panels.map(function (p) { return p.eyes[j]; }), S.panels.map(function (p) { return p.cell; }), u, s.w, s.h, S.panels.map(function (p) { return p.far; }), S.panels.map(function (p) { return p.least && p.least[j]; })); };
      for (i = 0; i < S.N; i++) {
        var u = i / S.N; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; if (S.fades && i < 15) { show(S.N + i, u); g.drawImage(a.cv, 0, 0); g.globalAlpha = (i + 0.5) / 15; } show(i, u); g.drawImage(a.cv, 0, 0); write(g, s.w, s.h, u);
        if (o.look) await o.look(c, i, S);
        planes(g.getImageData(0, 0, s.w, s.h).data, s.w, s.h, yuv);
        // an encoder needs some pictures to find out how fine it can be: it gets the first one a few times over, and those are thrown away
        for (var n = i ? RUN + i : 0; n <= RUN + i; n++) { var v = new VideoFrame(yuv, { format: 'I420', codedWidth: s.w, codedHeight: s.h, timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS), colorSpace: HD }); enc.encode(v, { keyFrame: n === 0 || n >= RUN && i % 60 === 0 }); v.close(); }
        tell('Drawing', i / S.N); while (enc.encodeQueueSize > 3) await new Promise(function (r) { setTimeout(r, 4); }); await rest(); if (err) throw err; if (quit) return null;
      }
      await enc.flush(); if (err) throw err; if (!info) throw new Error('the encoder gave no description of its stream');
      var name = 'clio-motion_' + idea + '_' + f.shape.replace(':', 'x') + '.mp4', marks = sheet(S), snd = null; if (f.sound && a.sound()) { tell('Making the sound', 1); await rest(); snd = await a.sound().film(marks, { file: name }); if (quit) return null; }
      return { bytes: ClioMp4({ width: s.w, height: s.h, fps: FPS, avcC: info.avcC, color: info.color, frames: frames, audio: snd && snd.track, meta: { title: f.head || 'CLIo Motion', artist: snd ? snd.log.author : '', comment: snd ? snd.comment : 'Motion: CLIo Motion, doi.org/10.5281/zenodo.25193046.' } }), secs: S.N / FPS, cues: marks, sound: snd, loops: S.exact, fades: S.fades, name: name };
    } finally { if (enc && enc.state !== 'closed') enc.close(); busy = null; a.hold(false); }
  }

  // ------------------------------------------------------------- the controls
  function put(k, v) { f[k] = v; at = null; if (k === 'ground') a.colours(); a.sync(); }
  function open(on) { f.on = on; if (on) Type.open(); at = null; document.body.classList.toggle('film', on); if (!on) { a.second(null); [a.cv, over].forEach(function (c) { c.removeAttribute('style'); }); } a.colours(); a.sync(); }
  // the same films with a creature or a machine in them: its own pace, and words that fit it
  var BEASTS = {
    life: { pace: 0.35, head: 'Same walk, with and without life', sub: 'Tail, jaw and head go their own way.', cam: [0.85, 0.10] },
    skin: { pace: 0.45, head: 'No recorded motion', sub: 'Its gait follows from the length and the places of its legs.', cam: [1.05, 0.10] },
    five: { pace: 0.40, head: 'Five of them, one set of rules', sub: 'Each has a rhythm of its own.', cam: [0.55, 0.26] },
    run: { pace: 0.95, head: 'At full speed, four times slower', sub: 'As fast as these legs can be brought round.', cam: [1.25, 0.08] }
  };
  var FLIERS = {
    life: { pace: 0.45, head: 'Same wings, with and without life', sub: 'It glides when it can. No two beats are alike.', cam: [0.70, 0.10] },
    skin: { pace: 0.50, head: 'No recorded motion', sub: 'Its beat follows from its weight and its span.', cam: [0.85, 0.10] },
    five: { pace: 0.45, head: 'Five of them, one set of rules', sub: 'Each beats in its own time.', cam: [0.55, 0.22] },
    run: { pace: 0.55, head: 'A wingbeat, four times slower', sub: 'Stretched on the way down, drawn in on the way up.', cam: [0.75, 0.10] }
  };
  // and with something on wheels
  var ROLLERS = {
    five: { pace: 0.30, head: 'Five of them, one set of rules', sub: 'None can step aside, so each thinks ahead.', cam: [0.55, 0.30, 6.0] },
    wheels: { pace: 0.30, head: 'Every wheel for itself', sub: 'Each finds the ground and springs by its own weight.', cam: [0.95, 0.10, 3.3] },
    leap: { pace: 0.35, head: 'A jump, four times slower', sub: 'The springs push off, hang out, and take it again.', cam: [1.20, 0.05, 3.3] },
    halt: { pace: 0.70, head: 'It brakes, and it shows', sub: 'The weight goes forward, and the springs give way.', cam: [1.50, 0.06, 3.5] }
  };
  // and with one that is nothing but arms
  var ARMED = {
    life: { pace: 0.5, head: 'Same arms, calm and restless', sub: 'Left: only what it needs. Right: every arm has a will of its own.', cam: [0.85, 0.16, 3.4] },
    five: { pace: 0.45, head: 'Five of them, one set of rules', sub: 'No two arms do the same thing.', cam: [0.55, 0.28, 6.0] },
    run: { pace: 0.95, head: 'At full speed, four times slower', sub: 'Every arm pulls, pushes or lets go.', cam: [1.25, 0.12, 3.4] },
    hunt: { pace: 0.6, cam: [0.85, 0.14, 3.6] }, toss: { pace: 0.5, cam: [0.95, 0.16, 3.8] }, swing: { pace: 0.6, cam: [1.9, 0.02, 4.0] }, below: { pace: 0.6, cam: [0.8, 0.20, 3.4] }, stilts: { pace: 0.5, cam: [0.95, 0.08, 3.4] }, wheel: { pace: 0.6, cam: [1.35, 0.10, 3.4] }
  };
  function idea4(id) { var q = IDEAS[id], m = a.model(), w = m && m.creature && (m.tent ? ARMED : m.drives ? ROLLERS : m.flies ? FLIERS : BEASTS)[id], o = { set: {}, f: {}, cam: q.cam }, k; for (k in q.set) o.set[k] = q.set[k]; for (k in q.f) o.f[k] = q.f[k]; if (w) { if (m.tent) a.arms(q.set.arms); o.set.speed = w.pace * m.character.vmax; o.set.seed = 7; if (w.head) { o.f.head = w.head; o.f.sub = w.sub; } o.cam = w.cam; } return o; }
  function pick(id) { var q = idea4(id), k; idea = id; if ((q.set.ride || '') !== (a.set.ride || '')) a.ride(q.set.ride || ''); a.set.gaze = ''; a.set.fly = a.set.drawn = a.set.firing = false; a.set.prey = a.set.around = ''; a.set.hunts = true; for (k in q.set) if (k !== 'kit' && k !== 'ride' && k !== 'arms') a.set[k] = k === 'blow' ? Object.assign({}, q.set.blow) : q.set[k]; if (q.set.kit != null) a.take(q.set.kit); if (id === 'weight' || id === 'arms' || id === 'shot' || id === 'load' || id === 'sights' || id === 'blade' || id === 'cut') a.set.wear = ''; if (/^(post|duel|draw|both|cross)$/.test(id)) a.set.wear = ''; a.set.foe = q.set.foe || ''; a.set.foeKit = q.set.foeKit || ''; a.set.home = !!q.set.home; a.set.stance = ''; for (k in q.f) f[k] = q.f[k]; a.cam.yaw = q.cam[0]; a.cam.pit = q.cam[1]; a.cam.dist = q.cam[2] || (q.set.n > 1 ? 5.6 : 3.6); a.set.steer = 0; a.set.crouch = 0; a.set.guard = false; a.set.brake = false; a.set.springs = a.set.holds = 1; a.level(IDEAS[id].land); a.recast(); at = null; if (f.on) a.colours(); else open(true); }
  function colours() { var p = pal(); return { fog: rgb(p.air), floor: linear(rgb(p.floor)), line: linear(rgb(p.lines)), accent: rgb(p.accent) }; }
  function own() { idea = 'stage'; }
  return { f: f, get on() { return f.on; }, over: over, corner: corner, size: function () { return [SHAPES[f.shape].w, SHAPES[f.shape].h]; }, live: live, colours: colours, make: make, stop: function () { if (busy) busy.stop(); }, get busy() { return !!busy; }, pick: pick, open: open, put: put, own: own, get idea() { return idea; }, type: Type, brand: Brand, IDEAS: IDEAS, SHAPES: SHAPES };
};
