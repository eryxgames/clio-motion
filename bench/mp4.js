// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Puts H.264 frames from the browser's own encoder (WebCodecs) into an .mp4 file: one picture track, no sound, the
   index in front so that a player can start at once.

   ClioMp4({ width, height, fps, avcC, color, frames }) -> Uint8Array
     avcC     the encoder's decoderConfig.description
     color    its decoderConfig.colorSpace, or nothing (BT.709 is written then)
     frames   [{ data: Uint8Array, key: bool, at: frame number }] in the order the encoder gave them                      */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioMp4 = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function u32(n) { return [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]; }
  function u16(n) { return [n >>> 8 & 255, n & 255]; }
  function str(s) { return s.split('').map(function (c) { return c.charCodeAt(0); }); }
  function zeros(n) { var o = []; while (n--) o.push(0); return o; }
  function box(name) { var b = [], i; for (i = 1; i < arguments.length; i++) b = b.concat(arguments[i]); return u32(b.length + 8).concat(str(name), b); }
  function table(list, f) { var o = u32(list.length); list.forEach(function (x) { o = o.concat(f(x)); }); return o; }
  var ONE = [0, 1, 0, 0], UNIT = u32(65536).concat(zeros(12), u32(65536), zeros(12), u32(0x40000000));

  return function (o) {
    var n = o.frames.length, per = Math.max(1, Math.round(o.fps)), scale = Math.round(o.fps * 1000), W = o.width, H = o.height, c = o.color || {};
    var prim = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }[c.primaries] || 1, trc = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13 }[c.transfer] || 1, mat = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }[c.matrix]; if (mat == null) mat = 1;
    var keys = [], late = false, chunks = [], pos = 0; o.frames.forEach(function (f, i) { if (f.key) keys.push(i + 1); if (f.at !== i) late = true; if (i % per === 0) chunks.push(pos); pos += f.data.length; });
    // frames shown in another order than stored need their delays written down; the edit list takes the first one's off again
    var delay = 0; if (late) o.frames.forEach(function (f, i) { delay = Math.max(delay, i - f.at); });
    var runs = [[1, Math.min(per, n)]]; if (n > per && n % per) runs.push([chunks.length, n % per]);
    function moov(at) {
      var entry = box('avc1', zeros(6), u16(1), zeros(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), [255, 255], box('avcC', Array.from(o.avcC)), box('colr', str('nclx'), u16(prim), u16(trc), u16(mat), [c.fullRange ? 128 : 0]), box('pasp', u32(1), u32(1)));
      var stbl = box('stbl', box('stsd', u32(0), u32(1), entry), box('stts', u32(0), u32(1), u32(n), u32(1000)), late ? box('ctts', u32(0), table(o.frames.map(function (f, i) { return f.at - i + delay; }), function (d) { return u32(1).concat(u32(d * 1000)); })) : [], box('stss', u32(0), table(keys, u32)), box('stsc', u32(0), table(runs, function (r) { return u32(r[0]).concat(u32(r[1]), u32(1)); })), box('stsz', u32(0), u32(0), table(o.frames, function (f) { return u32(f.data.length); })), box('stco', u32(0), table(chunks, function (p) { return u32(at + p); })));
      return box('moov',
        box('mvhd', u32(0), u32(0), u32(0), u32(scale), u32(n * 1000), ONE, [1, 0], zeros(10), UNIT, zeros(24), u32(2)),
        box('trak', box('tkhd', [0, 0, 0, 3], u32(0), u32(0), u32(1), u32(0), u32(n * 1000), zeros(8), zeros(8), UNIT, u32(W * 65536), u32(H * 65536)),
          delay ? box('edts', box('elst', u32(0), u32(1), u32(n * 1000), u32(delay * 1000), ONE)) : [],
          box('mdia', box('mdhd', u32(0), u32(0), u32(0), u32(scale), u32(n * 1000), [0x55, 0xc4], u16(0)), box('hdlr', u32(0), u32(0), str('vide'), zeros(12), str('Picture'), [0]),
            box('minf', box('vmhd', [0, 0, 0, 1], zeros(8)), box('dinf', box('dref', u32(0), u32(1), box('url ', [0, 0, 0, 1]))), stbl))));
    }
    var head = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41')), at = head.length + moov(0).length + 8, all = head.concat(moov(at), u32(pos + 8), str('mdat')), out = new Uint8Array(all.length + pos), p = all.length;
    out.set(all); o.frames.forEach(function (f) { out.set(f.data, p); p += f.data.length; }); return out;
  };
});
