// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* From a film's cue sheet to its sound: where it happens if nobody says otherwise, the marks as js/foley.js wants them, the log
   and what is written into the files. A cue sheet is what bench/film.js notes while a film is taken.

   ClioSoundSheet(Foley).make(sheet, o) -> { mix, log, title, comment, wav(B) -> bytes }
     o { nature, floor, space, mass, body, breath, room, seed, lufs, focus: 'all' or 'lead', file, date, author }              */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioSoundSheet = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FLOOR = { flat: 'concrete', rough: 'dirt', stairs: 'wood', hills: 'grass' }, VERSION = '0.54.0';
  return function (Foley) {
    // what a model is likely to be made of, by its name and kind
    function guess(m) { if (!m || m.kind === 'person') return 'person'; if (m.arms) return 'soft'; if (m.kind === 'machine') return (m.legs || []).length > 4 || m.height > 1.4 ? 'hydraulic' : 'servo'; return (m.legs || []).length > 4 ? 'insect' : 'beast'; }
    function legs(m) { return m && m.kind !== 'person' && m.legs ? m.legs.map(function (n) { return +n.replace(/^\D*/, '') || 1; }) : null; }
    function where(m, land, o) { var nature = o.nature && o.nature !== 'auto' ? o.nature : guess(m), nr = legs(m); return { nature: nature, floor: o.floor && o.floor !== 'auto' ? o.floor : FLOOR[land] || 'concrete', space: o.space || 'room', mass: o.mass || m && m.mass || (m && m.kind !== 'person' ? Foley.weigh(nature, m.leg || 0.5 * (m.height || 1), nr.length) : nature === 'person' ? 72 : 90), legs: nr && nr.length ? nr.length : 2, seed: o.seed || 1, slow: !!o.slow, shoe: o.shoe && o.shoe !== 'auto' ? o.shoe : m && m.soldier ? 'boot' : 'hard', kit: o.kit || m && m.kit || 'hands', air: o.air, body: o.body, breath: o.breath, room: o.room }; }
    function make(sheet, o) {
      o = o || {}; var f = sheet.film, m = sheet.model, w = where(m, f.land, Object.assign({}, o, { seed: o.seed || f.seed || 1, slow: f.slow > 1 })), F = Foley.make(w), nr = legs(m), nrs = nr && nr.length ? Math.max.apply(null, nr) : 0, two = sheet.panels && sheet.panels.length > 1, main = two ? sheet.panels.reduce(function (b, p, i) { return p.life > sheet.panels[b].life ? i : b; }, 0) : 0;
      // one figure leads: of two pictures the livelier one, of several people the first; the others are heard softly or not at all
      var marks = sheet.cues.map(function (c) { var q = Object.assign({}, c); q.lead = two ? (c.panel || 0) === main ? 1 : o.focus === 'all' ? 0.3 : 0 : c.who ? o.focus === 'lead' ? 0 : 0.3 : 1; if (nr) { q.nr = nr[c.leg]; q.nrs = nrs; } return q; });
      var ev = F.score(marks, f.seconds), mix = F.mix(ev, f.seconds, { lufs: o.lufs }), by = {}; ev.forEach(function (e) { by[e.key + '#' + e.i] = 1; });
      function r3(x) { return Math.round(x * 1000) / 1000; }
      var log = { format: 'clio-sound', version: 1, made_by: 'CLIo Motion ' + VERSION, doi: '10.5281/zenodo.25193046', engine: { name: 'Ballistic Foley Lab', version: '0.1.0', commit: '8ba1a10', doi: '10.5281/zenodo.25106204' }, author: o.author || 'Daniel Sandner', date: o.date || null, synthetic: 'every sound is computed; no recording is used', film: Object.assign({ file: o.file || null }, f), model: m, where: F.where, loudness: { lufs: r3(mix.lufs), gain: r3(mix.gain) },
        made: Object.keys(by).sort().map(function (k) { var q = k.split('#'); return Object.assign({ id: k }, F.sound(q[0], +q[1]).how); }), sounds: ev.sort(function (a, b) { return a.t - b.t; }).map(function (e) { return { t: Math.round(e.t * 1e4) / 1e4, id: e.key + '#' + e.i, part: e.part, leg: nr && m.legs[e.leg] || e.leg, db: r3(20 * Math.log(e.gain) / Math.LN10), x: r3(e.x), rate: r3(e.rate) }; }) };
      var what = Foley.NATURES[w.nature].name.toLowerCase() + (w.nature === 'person' ? ' in ' + Foley.SHOES[w.shoe].name.toLowerCase() : '') + ', ' + w.floor + ', ' + w.space, title = (f.head || 'CLIo Motion') + (m && m.name ? ' (' + m.name + ')' : ''), comment = 'Motion and sound: CLIo Motion ' + VERSION + ', doi.org/10.5281/zenodo.25193046; steps with Ballistic Foley Lab 0.1.0, doi.org/10.5281/zenodo.25106204. Sound: ' + what + ', ' + w.mass + ' kg, seed ' + w.seed + '. No recordings.';
      function wav(B) {      // 24 bits, 48 kHz, with bext, iXML and XMP as Ballistic writes them, and a mark at every step
        var en = new TextEncoder(), land = marks.filter(function (c) { return c.type === 'land' && c.lead; }), b = new Uint8Array(B.encodeWav(mix.L, mix.R, { title: title, note: comment, date: (o.date || '2026-01-01T00:00:00').slice(0, 19), project: 'CLIo Motion', scene: f.idea || '', take: String(w.seed), tags: ['Foley/Footsteps', 'Foley/' + Foley.NATURES[w.nature].name], source: 'CLIo Motion', creator: o.author || 'Daniel Sandner', user: [['Nature', w.nature], ['Shoe', w.nature === 'person' ? w.shoe : 'none'], ['Floor', w.floor], ['Space', w.space], ['Mass', w.mass + ' kg'], ['Seed', w.seed]] })), parts = [en.encode('adtl')], cue = new DataView(new ArrayBuffer(12 + 24 * land.length)), i;
        cue.setUint32(0, 0x63756520); cue.setUint32(4, 4 + 24 * land.length, true); cue.setUint32(8, land.length, true);
        land.forEach(function (c, k) { var p = 12 + 24 * k, s = Math.round(c.t * 48000), t = en.encode((nr ? m.legs[c.leg] : c.side > 0 ? 'right foot' : 'left foot') + '\0'), l = new Uint8Array(12 + t.length + (t.length & 1)), d = new DataView(l.buffer); cue.setUint32(p, k + 1, true); cue.setUint32(p + 4, s, true); cue.setUint32(p + 8, 0x64617461); cue.setUint32(p + 20, s, true); l.set(en.encode('labl')); d.setUint32(4, 4 + t.length, true); d.setUint32(8, k + 1, true); l.set(t, 12); parts.push(l); });
        var n = parts.reduce(function (x, y) { return x + y.length; }, 0), out = new Uint8Array(b.length + cue.byteLength + 8 + n), v = new DataView(out.buffer), at = b.length; out.set(b); out.set(new Uint8Array(cue.buffer), at); at += cue.byteLength; out.set(en.encode('LIST'), at); v.setUint32(at + 4, n, true); at += 8; parts.forEach(function (p) { out.set(p, at); at += p.length; }); v.setUint32(4, out.length - 8, true); return out;
      }
      return { mix: mix, log: log, title: title, comment: comment, wav: wav, foley: F, marks: marks };
    }
    return { make: make, where: where, guess: guess, legs: legs, FLOOR: FLOOR };
  };
});
