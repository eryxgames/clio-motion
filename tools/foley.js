#!/usr/bin/env node
// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Sound for a film of the Model Stage from its cue sheet: the same sound as the page makes, on the command line.
     node tools/foley.js film.cues.json [--video film.mp4] [--out folder] [--nature insect] [--shoe bare] [--floor dirt] [--space forest] [--mass 40]
                         [--body 0.5] [--breath 0.5] [--room 0.5] [--lufs -23] [--seed 1] [--parts 1]
   Writes film.wav (with its marks), film.sound.json (every sound: when, what, made how) and, with --video, film_sound.mp4
   (needs ffmpeg). --parts 1 also writes steps, body, breath and space as files of their own. */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
require('../vendor/ballistic/engine.js'); const B = globalThis.BFX, Foley = require('../js/foley.js')(B), Sheet = require('../js/soundsheet.js')(Foley);
const a = {}, v = process.argv.slice(2); for (let i = 0; i < v.length; i++) if (v[i].startsWith('--')) a[v[i].slice(2)] = v[++i]; else a._ = v[i];
if (!a._) { console.log(fs.readFileSync(__filename, 'utf8').split('/*')[1].split('*/')[0]); process.exit(1); }
const sheet = JSON.parse(fs.readFileSync(a._, 'utf8')), base = path.basename(a._).replace(/\.cues\.json$/, ''), out = a.out || path.dirname(a._); fs.mkdirSync(out, { recursive: true });
const num = (k) => a[k] == null ? undefined : +a[k], r = Sheet.make(sheet, { nature: a.nature, shoe: a.shoe, kit: a.kit, air: num('air'), floor: a.floor, space: a.space, mass: num('mass'), body: num('body'), breath: num('breath'), room: num('room'), seed: num('seed'), lufs: num('lufs'), focus: a.focus, file: base + '.mp4', date: new Date().toISOString().slice(0, 19) });
fs.writeFileSync(`${out}/${base}.wav`, r.wav(B)); fs.writeFileSync(`${out}/${base}.sound.json`, JSON.stringify(r.log, null, 1));
if (a.parts) for (const k in r.mix.parts) { const g = r.mix.gain, p = r.mix.parts[k]; fs.writeFileSync(`${out}/${base}_${k}.wav`, B.encodeWav(p.L.map((x) => x * g), p.R.map((x) => x * g))); }
if (a.video) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', a.video, '-i', `${out}/${base}.wav`, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', '-metadata', 'title=' + r.title, '-metadata', 'artist=Daniel Sandner', '-metadata', 'comment=' + r.comment, `${out}/${base}_sound.mp4`]);
console.log(`${base}: ${r.log.where.nature} on ${r.log.where.floor}, ${r.log.where.space}, ${r.log.where.mass} kg; ${r.log.sounds.length} sounds (${Object.keys(r.mix.parts).map((k) => k + ' ' + r.mix.parts[k].n).join(', ')}); ${r.mix.lufs.toFixed(1)} LUFS`);
module.exports = r;
