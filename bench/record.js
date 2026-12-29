// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Records what is on the stage while somebody uses it, for as long as he likes: a drag of the view, a change of speed, another
   weapon, what is heard. Each picture goes to the browser's own encoder as it is drawn; where a picture took longer the one
   before it stays, so that a minute is a minute. When he stops it is put into an .mp4 (bench/mp4.js).

   var Rec = StageRecord({ cv: the canvas, film: () => the film (bench/film.js), sound: bench/sound.js, back: () => a colour, ink: () => another,
                           changed: called when it begins, ends, and once a second, fail: (text) })
   Rec.start(), Rec.stop() -> { blob, name, secs, sound }   stop resolves when the file is whole; null if nothing was recorded
   Rec.on, Rec.secs, Rec.bytes; Rec.w, Rec.h                the size of its pictures: the canvas is drawn at that size meanwhile
   Rec.frame()                                              after each picture that was drawn
   Without an H.264 encoder the browser's MediaRecorder is used, which gives .webm or .mp4 as it can. */
(function (root) {
  'use strict';
  var FPS = 30, TAP = 'registerProcessor("clio-tap", class extends AudioWorkletProcessor { constructor() { super(); this.n = 0; this.b = [new Float32Array(2048), new Float32Array(2048)]; } process(i) { const q = i[0], L = q && q[0], R = q && (q[1] || q[0]); for (let k = 0; k < 128; k++) { this.b[0][this.n] = L ? L[k] : 0; this.b[1][this.n] = R ? R[k] : 0; if (++this.n === 2048) { this.port.postMessage(this.b, this.b.map((x) => x.buffer)); this.n = 0; this.b = [new Float32Array(2048), new Float32Array(2048)]; } } return true; } });';
  root.StageRecord = function (a) {
    var me = { on: false, w: 0, h: 0, secs: 0, bytes: 0 }, S = null, sheet = document.createElement('canvas'), g = sheet.getContext('2d', { alpha: false });
    function even(x) { return Math.max(2, 2 * Math.round(x / 2)); }
    // the film's own size while a film is laid out; else the stage as it is, at up to 1080 lines
    function size() { var F = a.film(); if (F && F.on) return F.size(); var w = a.cv.clientWidth || 1280, h = a.cv.clientHeight || 720, k = Math.min(1920 / Math.max(w, h), 1080 / Math.min(w, h)); return [even(w * k), even(h * k)]; }
    async function config(w, h) {
      if (!window.VideoEncoder) return null; var list = ['avc1.640028', 'avc1.64002a', 'avc1.4d0028', 'avc1.42e028', 'avc1.42002a'];
      for (var i = 0; i < list.length; i++) { var c = { codec: list[i], width: w, height: h, framerate: FPS, bitrate: Math.round(w * h * FPS * 0.12), latencyMode: 'realtime', avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch (e) { } } return null;
    }
    function bytesOf(q) { return q instanceof ArrayBuffer ? new Uint8Array(q.slice(0)) : new Uint8Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength)); }
    me.start = async function () {
      if (me.on || S) return; var z = size(), T = { t0: 0, last: -1, frames: [], info: null, err: null, enc: null, rec: null, parts: [], a: null, hid: 0, film: !!(a.film() && a.film().on), said: 0 }; S = T;
      try {
        var cfg = await config(z[0], z[1]); T.codec = a.sound.codec ? await a.sound.codec() : null; me.w = z[0]; me.h = z[1]; sheet.width = me.w; sheet.height = me.h; me.secs = me.bytes = 0;
        if (cfg) {
          T.enc = new VideoEncoder({ output: function (c, m) { var d = new Uint8Array(c.byteLength); c.copyTo(d); T.frames.push({ data: d, key: c.type === 'key', on: Math.round(c.timestamp * FPS / 1e6) }); me.bytes += d.length; if (m && m.decoderConfig && m.decoderConfig.description) T.info = { avcC: bytesOf(m.decoderConfig.description), color: m.decoderConfig.colorSpace || null }; }, error: function (e) { T.err = e; } }); T.enc.configure(cfg);
        } else {
          if (!window.MediaRecorder || !sheet.captureStream) throw new Error('this browser cannot record a canvas');
          var kind = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].filter(function (k) { return MediaRecorder.isTypeSupported(k); })[0], st = sheet.captureStream(FPS), line = a.sound.line && a.sound.line(); if (line) { T.out = line.ac.createMediaStreamDestination(); line.node.connect(T.out); T.line = line; T.out.stream.getAudioTracks().forEach(function (t) { st.addTrack(t); }); }
          T.rec = new MediaRecorder(st, { mimeType: kind, videoBitsPerSecond: Math.round(me.w * me.h * FPS * 0.12) }); T.kind = kind; T.rec.ondataavailable = function (e) { if (e.data && e.data.size) { T.parts.push(e.data); me.bytes += e.data.size; } }; T.rec.start(1000);
        }
      } catch (e) { S = null; a.fail(e && e.message || String(e)); return; }
      T.t0 = performance.now(); me.on = true; a.changed();
    };
    // the picture as it is now, with the film's words on it or the name in the corner
    function draw() { var F = a.film(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = a.back(); g.fillRect(0, 0, me.w, me.h); g.drawImage(a.cv, 0, 0, me.w, me.h); if (F && F.on) g.drawImage(F.over, 0, 0, me.w, me.h); else if (F) F.corner(g, me.w, me.h, a.ink()); }
    me.frame = function () {
      if (!me.on || !S || S.hid) return; var T = S, t = (performance.now() - T.t0) / 1000, i = Math.floor(t * FPS); if (T.err) { var why = T.err; me.stop(); a.fail(why.message || String(why)); return; } if (i <= T.last) return; me.secs = t; if (Math.floor(t) !== T.said) { T.said = Math.floor(t); a.changed(); }
      if (T.rec) { draw(); T.last = i; return; } hear(T); if (T.enc.encodeQueueSize > 4) return;      // (it cannot keep up: this one is left out, and the one before it stays longer)
      draw(); var v = new VideoFrame(sheet, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); T.enc.encode(v, { keyFrame: T.last < 0 || i - (T.key || 0) >= 60 }); if (T.last < 0 || i - (T.key || 0) >= 60) T.key = i; v.close(); T.last = i;
    };
    // out of sight nothing is drawn: that time is left out
    document.addEventListener('visibilitychange', function () { if (!me.on || !S) return; if (document.hidden) { S.hid = performance.now(); if (S.rec) S.rec.pause(); } else if (S.hid) { S.t0 += performance.now() - S.hid; S.hid = 0; if (S.rec) S.rec.resume(); } });

    // ---- what is heard: tapped where it leaves for the loudspeaker, and encoded as it comes
    function hear(T) { var line = T.codec && a.sound.line && a.sound.line(); if (!line || T.a) return; var A = T.a = { line: line, frames: [], desc: null, n: 0, enc: null, node: null }; A.enc = new AudioEncoder({ output: function (c, m) { var d = new Uint8Array(c.byteLength); c.copyTo(d); A.frames.push(d); A.dur = A.dur || Math.round((c.duration || 0) * line.ac.sampleRate / 1e6); me.bytes += d.length; if (m && m.decoderConfig && m.decoderConfig.description) A.desc = bytesOf(m.decoderConfig.description); }, error: function () { A.gone = true; } }); A.enc.configure(T.codec.cfg);
      function got(L, R) { if (T.hid || !me.on || A.gone) return; var want = Math.round((performance.now() - T.t0) / 1000 * line.ac.sampleRate), gap = want - L.length - A.n; if (gap > 0.12 * line.ac.sampleRate || !A.n && gap > 0) quiet(A, gap); feed(A, L, R); }
      function plain() { var s = line.ac.createScriptProcessor(2048, 2, 2); s.onaudioprocess = function (e) { var b = e.inputBuffer; got(new Float32Array(b.getChannelData(0)), new Float32Array(b.getChannelData(b.numberOfChannels > 1 ? 1 : 0))); }; join(s); }
      function join(n) { if (!S || S !== T) return; A.node = n; A.mute = line.ac.createGain(); A.mute.gain.value = 0; line.node.connect(n); n.connect(A.mute); A.mute.connect(line.ac.destination); }      // (a node that leads nowhere is not run)
      if (line.ac.audioWorklet) { var u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); line.ac.audioWorklet.addModule(u).then(function () { var n = new AudioWorkletNode(line.ac, 'clio-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); n.port.onmessage = function (e) { got(e.data[0], e.data[1]); }; join(n); }).catch(plain).then(function () { URL.revokeObjectURL(u); }); } else plain();
    }
    function feed(A, L, R) { var n = L.length, d = new Float32Array(2 * n), sr = A.line.ac.sampleRate; d.set(L); d.set(R, n); var x = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(A.n * 1e6 / sr), data: d }); A.enc.encode(x); x.close(); A.n += n; }
    function quiet(A, n) { while (n > 0) { var m = Math.min(n, 48000); feed(A, new Float32Array(m), new Float32Array(m)); n -= m; } }

    me.stop = async function () {
      if (!me.on || !S) return null; var T = S, secs = T.hid ? (T.hid - T.t0) / 1000 : (performance.now() - T.t0) / 1000, A = T.a, name = 'clio-motion_' + new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-'); me.on = false; me.secs = secs; a.changed();
      try {
        if (T.rec) { await new Promise(function (r) { T.rec.onstop = r; T.rec.stop(); }); if (T.out) T.line.node.disconnect(T.out); return T.parts.length ? { blob: new Blob(T.parts, { type: T.kind.split(';')[0] }), name: name + (/mp4/.test(T.kind) ? '.mp4' : '.webm'), secs: secs, sound: !!T.out } : null; }
        await T.enc.flush(); var F = T.frames, n = Math.max(Math.round(secs * FPS), (F.length ? F[F.length - 1].on : 0) + 1), track = null; if (!F.length || !T.info) return null;
        F.forEach(function (f, i) { f.hold = (i + 1 < F.length ? F[i + 1].on : n) - f.on; f.at = i; }); F[0].hold += F[0].on;
        if (A && A.n && !A.gone) { var sr = A.line.ac.sampleRate, all = Math.round(n / FPS * sr); quiet(A, all + 4096 - A.n); await A.enc.flush(); track = { kind: T.codec.kind, desc: A.desc, rate: sr, channels: 2, per: T.codec.kind === 'aac' ? 1024 : A.dur || 960, frames: A.frames, start: T.codec.late, length: all, bitrate: T.codec.cfg.bitrate }; }
        return { blob: new Blob(ClioMp4({ width: me.w, height: me.h, fps: FPS, avcC: T.info.avcC, color: T.info.color, frames: F, audio: track, parts: true, meta: { title: 'CLIo Motion', artist: '', comment: 'Motion: CLIo Motion, doi.org/10.5281/zenodo.25193046.' } }), { type: 'video/mp4' }), name: name + '.mp4', secs: n / FPS, sound: !!track };
      } finally { if (A) { try { if (A.node) { A.line.node.disconnect(A.node); A.node.disconnect(); A.mute.disconnect(); } if (A.enc.state !== 'closed') A.enc.close(); } catch (e) { } } if (T.enc && T.enc.state !== 'closed') T.enc.close(); S = null; a.changed(); }
    };
    return me;
  };
})(typeof self !== 'undefined' ? self : this);
