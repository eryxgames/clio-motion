#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A character from a recipe (docs/recipes.md), looked over, with pictures.
     node tools/recipe.js my.json [--texture 2048] [--maps] [--skin my_base.png] [--out DIR] [--live idle,walk,run | all | none] [--seed 7] [--manner woman] [--no-picture] [--json]
        my.glb        the model with its own clips, and with the library's made for that body (idle, walk, run; on wheels: idle, drive, rough, left, right, jump;
                      of tentacles: idle, move, strike, up)
        my.png        what it looks like, at rest and in its clips
        and in words what is wrong and what to change
        --texture: how many points wide the pictures on its surface are (0: none); --maps: the pictures as files of their own, too;
        --skin: a picture of your own in place of the painted one, on the same map: take my_base.png and paint over it
     node tools/recipe.js --check any.glb [--picture] [--json]      only looks over the clips of a model from anywhere
     node tools/recipe.js --bones my.json | person | creature       the bones and where they are */
'use strict';
const fs = require('fs'), path = require('path'), G = require('../js/glb.js'), Form = require('../js/form.js'), R = require('../js/recipe.js')(G, Form, { paint: require('../js/paint.js'), unwrap: require('../js/unwrap.js'), jpeg: require('../js/jpeg.js') }), Check = require('../js/clipcheck.js')(G), Look = require('./look.js');
const A = process.argv.slice(2), opt = {}; let file = null; for (let i = 0; i < A.length; i++) { const m = /^--(.*)$/.exec(A[i]); if (!m) file = A[i]; else if (['no-picture', 'picture', 'json', 'check', 'bones', 'maps'].indexOf(m[1]) >= 0) opt[m[1]] = true; else opt[m[1]] = A[++i]; }
function stop(t) { console.error(t); process.exit(1); } if (!file) stop('node tools/recipe.js my.json [--out DIR] [--live idle,walk,run]   (more at the top of tools/recipe.js)');
if (opt.bones) { const r = fs.existsSync(file) ? R.read(fs.readFileSync(file, 'utf8')).recipe : { skeleton: file }; if (!r) stop('That is no recipe.'); const B = R.skeleton(r); if (!B.length) stop('No bones came of it.'); B.forEach((b) => console.log(b.name.padEnd(16) + (b.parent >= 0 ? B[b.parent].name : '-').padEnd(16) + b.p.map((x) => x.toFixed(3).padStart(8)).join(''))); process.exit(0); }
if (!fs.existsSync(file)) stop('No such file: ' + file);
function tell(list) { const W = { error: 'WRONG  ', warning: 'LOOK   ', note: 'note   ' }; list.forEach((p) => console.log(W[p.level] + p.where + ': ' + p.say + (p.hint ? '\n         ' + p.hint : ''))); }
function table(q) { q.clips.forEach((c) => console.log('  ' + c.name.padEnd(22) + c.seconds.toFixed(2) + ' s' + (c.loop ? ', loop' : ', once') + (c.speed ? ', ground ' + c.speed.toFixed(2) + ' m/s' : '') + (c.feet.length ? ', feet slide ' + (100 * Math.max.apply(null, c.feet.map((f) => f.slide))).toFixed(1) + ' cm' : '') + (c.folds ? ', folded ' + c.folds.faces : ''))); }
const dir = opt.out || path.dirname(file), base = path.basename(file).replace(/\.[^.]*$/, ''), picture = (bytes, name, maps) => { const s = Look.look(G, bytes, { title: name, maps: maps }), f = path.join(dir, base + '.png'); fs.writeFileSync(f, Look.png(s.rgba, s.w, s.h)); return f; };
if (opt.check) { const b = fs.readFileSync(file), q = Check(b); if (opt.json) console.log(JSON.stringify(q, null, 1)); else { console.log(path.basename(file) + ': ' + (q.model.faces || 0) + ' faces, ' + (q.model.bones || 0) + ' bones, ' + q.clips.length + ' clips'); table(q); tell(q.problems); if (!q.problems.length) console.log('Nothing was found wrong.'); } if (opt.picture) console.log(picture(b, base)); process.exit(0); }

fs.mkdirSync(dir, { recursive: true }); const r = R.make(fs.readFileSync(file, 'utf8'), { texture: opt.texture == null ? null : +opt.texture, skin: opt.skin ? { bytes: fs.readFileSync(opt.skin), type: /\.png$/i.test(opt.skin) ? 'image/png' : 'image/jpeg' } : null }); let bytes = r.bytes, q = null, live = [];
if (bytes) {
  // the library's own ways of moving, made for this body and written beside the recipe's clips
  const W = require('../js/wheels.js')(G), T = require('../js/tentacles.js')(G), arms = r.recipe.skeleton && T.open(bytes), rolls = arms ? null : W.open(bytes);
  const want = opt.live != null ? opt.live : r.recipe.live === false ? 'none' : Array.isArray(r.recipe.live) ? r.recipe.live.join(',') : r.recipe.live || (rolls || arms ? 'all' : 'idle,walk,run');
  if (want !== 'none' && rolls) { live = W.record(rolls, { fps: 24, clips: want === 'all' ? null : want.split(',') }); bytes = W.bake(rolls, live, { keep: true }); }
  else if (want !== 'none' && arms) { live = T.record(arms, { fps: 24, clips: want === 'all' ? null : want.split(','), seed: opt.seed ? +opt.seed : 7 }); bytes = T.bake(arms, live, { keep: true }); }
  else if (want !== 'none') try {
    const M = require('../js/core.js'), Rig = require('../js/rig.js'); require('../js/tools.js')(M); const B = require('../js/bake.js')(M, Rig), m = require('../js/model.js')(M, G).open(bytes, { fingers: false });
    if (m.missing.filter(Boolean).length && !m.creature) r.problems.push({ level: 'note', where: 'live', say: 'It can be walked, but these were not found: ' + m.missing.join(', ') + '.', hint: '' });
    live = m.record(B, { frames: 24, fps: 24, clips: want === 'all' ? null : want.split(','), kit: 'hands', seed: opt.seed ? +opt.seed : 0, manner: opt.manner || r.recipe.manner, style: { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 } }); bytes = m.bake(live, { keep: true });
  } catch (e) { if (!R.skeleton(r.recipe).some((b) => /leg|wing/i.test(b.name))) r.problems.push({ level: 'note', where: 'live', say: 'It has neither legs nor wings, so the library does not walk it. Its own clips are in the file.', hint: '' }); else r.problems.push({ level: 'note', where: 'live', say: 'The library cannot walk this one by itself: ' + e.message, hint: 'It knows people by their bone names, and creatures with legs or wings named LegL1_1, WingL_1 ... Its own clips are in the file all the same.' }); }
  q = Check(bytes, {}); if (arms) q.problems = q.problems.filter((p) => !live.some((c) => String(p.where).split(/[.:]/)[0] === c.name));      // (arms thrown in a tenth of a second turn further from one picture to the next than a limb ever does, and those under the ground are not seen)
  r.problems = r.problems.concat(q.problems); fs.writeFileSync(path.join(dir, base + '.glb'), Buffer.from(bytes));
  if (opt.maps && r.maps) ['base', 'normal', 'orm', 'glow'].forEach((k) => { const m = r.maps[k], w = r.maps.w; if (!m) return; const a = new Uint8Array(4 * w * w); for (let i = 0; i < w * w; i++) { a[4 * i] = m[3 * i]; a[4 * i + 1] = m[3 * i + 1]; a[4 * i + 2] = m[3 * i + 2]; a[4 * i + 3] = 255; } const f = path.join(dir, base + '_' + k + '.png'); fs.writeFileSync(f, Look.png(a, w, w)); if (!opt.json) console.log('picture of the surface: ' + f); });
}
if (opt.json) { console.log(JSON.stringify({ problems: r.problems, facts: r.facts, clips: q && q.clips }, null, 1)); }
else { if (bytes) { const f = r.facts; console.log(f.name + ': ' + f.height.toFixed(2) + ' m, ' + f.bones + ' bones, ' + f.faces + ' faces, ' + Math.round(bytes.length / 1024) + ' KB -> ' + path.join(dir, base + '.glb')); table(q); f.clips.forEach((c) => { if (c.said) console.log('  ' + c.name + ': ' + c.said); }); } tell(r.problems); if (!r.problems.length) console.log('Nothing was found wrong.'); }
if (bytes && !opt['no-picture']) { const f = picture(bytes, base, opt.skin ? null : r.maps); if (!opt.json) console.log('picture: ' + f); } process.exit(bytes ? 0 : 1);
