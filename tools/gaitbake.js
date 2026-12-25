#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Command-line baker.
   node tools/gaitbake.js [character|all] [--out DIR] [--clips idle,walk,...] [--frames 8] [--frame 64x64]
                    [--clio-size 28] [--clio-view front|side] [--kit rifle|pistols|sword]
   Writes, per character: <id>.glb (skinned skeleton), <id>_parts.glb (separate rigid parts),
   <id>_sheet.png, <id>_sheet.json, <id>_cutout.png, <id>_cutout.json (the parts as pictures, and where each is
   in every frame: js/cutout.js plays them), <id>_clio.json

   node tools/gaitbake.js <character> --model my.glb [--kit ...] [--clips ...] [--out DIR] [--check]
   Puts the clips onto a model of your own that was built on the character's template (templates/3d): the file
   must have the rig's joints by name. Writes <my>_clips.glb. --check only says what it finds.

   node tools/gaitbake.js person --fit any.glb [--seed 7] [--kit case] [--clips idle,walk,run] [--frames 24] [--out DIR]
   For a model of a person made elsewhere (Meshy, Mixamo, Ready Player Me, VRoid, Unreal ...) with its own skeleton:
   a character with that body's lengths is made, moved, and its clips written into the file: <any>_clio.glb.
   node tools/gaitbake.js --figure [--names plain|mixamo|unreal|vrm] [--out DIR]
   The library's own detailed person, figure.glb, made from nothing (js/figure.js).

   (js/fight.js is an example of game code driving two characters; see the README.) */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const M = require('../js/core.js'), R = require('../js/rig.js'), Tools = require('../js/tools.js')(M), B = require('../js/bake.js')(M, R);

const args = process.argv.slice(2), opt = { out: 'out', frames: 8, fw: 64, fh: 64, clioSize: 28, clioView: 'front' };
let who = 'all';
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--out') opt.out = args[++i];
  else if (a === '--clips') opt.clips = args[++i].split(',');
  else if (a === '--frames') opt.frames = +args[++i];
  else if (a === '--frame') { const m = args[++i].split('x'); opt.fw = +m[0]; opt.fh = +m[1]; }
  else if (a === '--clio-size') opt.clioSize = +args[++i];
  else if (a === '--clio-view') opt.clioView = args[++i];
  else if (a === '--kit') opt.kit = args[++i];
  else if (a === '--model') opt.model = args[++i];
  else if (a === '--check') opt.check = true;
  else if (a === '--fit') opt.fit = args[++i];
  else if (a === '--seed') opt.seed = +args[++i];
  else if (a === '--manner') opt.manner = args[++i];
  else if (a === '--much') opt.much = +args[++i];
  else if (a === '--weight') opt.weight = +args[++i];
  else if (a === '--names') opt.names = args[++i];
  else if (a === '--figure') opt.figure = true;
  else if (a[0] !== '-') who = a;
}
if (opt.manner && !M.MANNERS[opt.manner]) { console.error('--manner is one of: ' + Object.keys(M.MANNERS).join(', ')); process.exit(1); }
const style = opt.weight ? { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, weight: opt.weight } : undefined;
if (opt.figure || opt.fit) {
  const G = require('../js/glb.js'); fs.mkdirSync(opt.out, { recursive: true });
  if (opt.figure) { const b = require('../js/figure.js')(G)({ names: opt.names }), f = path.join(opt.out, 'figure.glb'); fs.writeFileSync(f, b); console.log(f + ': ' + Math.round(b.length / 1024) + ' KB'); process.exit(0); }
  if (!fs.existsSync(opt.fit)) { console.error('No such file: ' + opt.fit); process.exit(1); }
  try {
    const m = require('../js/model.js')(M, G).open(fs.readFileSync(opt.fit), { base: M.CHARACTERS[who] ? who : 'person' }), kit = opt.kit && M.kitFits(m.character, opt.kit) ? opt.kit : 'hands';
    console.log(path.basename(opt.fit) + ': ' + m.height.toFixed(2) + ' m tall, bones found by their ' + (m.byShape ? 'places' : 'names') + (m.missing.length ? '; not found: ' + m.missing.join(', ') : ''));
    const clips = m.record(B, { frames: opt.frames === 8 ? 24 : opt.frames, fps: 24, clips: opt.clips, kit: kit, seed: opt.seed, manner: opt.manner, much: opt.much, style: style }), out = m.bake(clips), f = path.join(opt.out, path.basename(opt.fit).replace(/\.glb$/i, '') + '_clio.glb');
    fs.writeFileSync(f, out); console.log(f + ': ' + clips.length + ' clips (' + clips.map(c => c.name).join(', ') + '), ' + Math.round(out.length / 1024) + ' KB');
  } catch (e) { console.error(e.message); process.exit(1); }
  process.exit(0);
}
const ids = who === 'all' ? Object.keys(M.CHARACTERS) : [who];
if (opt.model) {
  // clips onto someone else's model
  const ch = M.CHARACTERS[who];
  if (!ch) { console.error('--model needs one character. Known: ' + Object.keys(M.CHARACTERS).join(', ')); process.exit(1); }
  if (!fs.existsSync(opt.model)) { console.error('No such file: ' + opt.model); process.exit(1); }
  const kit = ch.mount.type === 'held' && opt.kit && opt.kit !== ch.mount.kit ? opt.kit : null, bytes = fs.readFileSync(opt.model);
  const say = function (rep) { rep.errors.forEach(function (e) { console.log('ERROR    ' + e); }); rep.warnings.forEach(function (w) { console.log('WARNING  ' + w); }); };
  if (opt.check) {
    const rep = B.glbCheck(ch, bytes, { kit: kit }); say(rep);
    if (rep.ok) console.log('All ' + rep.joints + ' joints of ' + who + (kit ? ' (' + kit + ')' : '') + ' are there; the furthest is ' + (rep.offset * 1000).toFixed(1) + ' mm from the template.');
    process.exit(rep.ok ? 0 : 1);
  }
  const clips = B.recordAll(ch, { frames: opt.frames, clips: opt.clips, kit: kit, seed: opt.seed, manner: opt.manner, much: opt.much, style: style }), fit = B.glbFit(ch, clips, bytes, { kit: kit });
  say(fit.report);
  if (!fit.glb) process.exit(1);
  fs.mkdirSync(opt.out, { recursive: true });
  const outFile = path.join(opt.out, path.basename(opt.model).replace(/\.glb$/i, '') + '_clips.glb');
  fs.writeFileSync(outFile, fit.glb);
  const fol = B.glbFollows(ch, clips, fit.glb, B.templatePose(ch, { kit: kit }));
  console.log(outFile + ': ' + fit.report.clips + ' clips on ' + fit.report.joints + ' joints, ' + (fit.glb.length / 1024).toFixed(0) + ' KB. Joints follow the rig to ' + (fol.mean * 100).toFixed(2) + '% of leg length on average.');
  process.exit(0);
}
fs.mkdirSync(opt.out, { recursive: true });
for (const id of ids) {
  const ch = M.CHARACTERS[id];
  if (!ch) { console.error('Unknown character "' + id + '". Known: ' + Object.keys(M.CHARACTERS).join(', ')); process.exit(1); }
  const kit = ch.mount.type === 'held' && opt.kit && opt.kit !== ch.mount.kit ? opt.kit : null;
  if (kit && !M.KITS[kit]) { console.error('Unknown kit "' + kit + '". Known: ' + Object.keys(M.KITS).join(', ')); process.exit(1); }
  const name = kit ? id + '_' + kit : id;
  const clips = B.recordAll(ch, { frames: opt.frames, clips: opt.clips, kit: kit, seed: opt.seed, manner: opt.manner, much: opt.much, style: style });
  if (!clips.length || clips[0].name !== 'idle') { console.error('The clip list must include idle (it is the rest pose).'); process.exit(1); }
  const sh = B.sheet(ch, clips, { fw: opt.fw, fh: opt.fh, image: name + '_sheet.png' });
  const png = B.png(sh.w, sh.h, new Uint8Array(zlib.deflateSync(Buffer.from(B.pngScanlines(sh.rgba, sh.w, sh.h)), { level: 9 })));
  const glb = B.glbSkinned(ch, clips), parts = B.glb(ch, clips);
  const clio = B.clio(ch, clips, { size: opt.clioSize, view: opt.clioView, name: name });
  const cut = B.cutout(ch, clips, { name: name }), cutPng = B.png(cut.w, cut.h, new Uint8Array(zlib.deflateSync(Buffer.from(B.pngScanlines(cut.rgba, cut.w, cut.h)), { level: 9 })));
  fs.writeFileSync(path.join(opt.out, name + '_cutout.png'), cutPng);
  fs.writeFileSync(path.join(opt.out, name + '_cutout.json'), JSON.stringify(cut.json));
  fs.writeFileSync(path.join(opt.out, name + '_sheet.png'), png);
  fs.writeFileSync(path.join(opt.out, name + '_sheet.json'), JSON.stringify(sh.atlas, null, 1));
  fs.writeFileSync(path.join(opt.out, name + '.glb'), glb);
  fs.writeFileSync(path.join(opt.out, name + '_parts.glb'), parts);
  fs.writeFileSync(path.join(opt.out, name + '_clio.json'), JSON.stringify(clio, null, 1));
  console.log(name.padEnd(8), clips.map(c => c.name + ':' + c.frames.length + (c.loop ? '' : '*')).join(' '),
    '| sheet', sh.w + 'x' + sh.h, (png.length / 1024).toFixed(1) + ' KB', '| glb', (glb.length / 1024).toFixed(0) + ' KB',
    '| cutout', cut.json.sprites.length + ' pictures', cut.w + 'x' + cut.h, '| clio', clio[name].pixels[0].length + 'x' + clio[name].pixels.length);
}
