// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The stage heard: js/foley.js played live as the figures move, and the same sounds mixed for a film.

   StageSound(a) -> { on, set, toggle, mark, put, film, names, where }
     a: { sheet(): model and floor of the moment as a cue sheet has them, tell(text), sync() }
     mark(m)      a mark of the core as it happens
     film(sheet)  -> Promise of { mix, log, wav, track }: the sound of a film, `track` ready for ClioMp4, or null where the browser
                  has no encoder that an .mp4 can hold                                                                              */
var StageSound = function (a) {
  'use strict';
  var B = window.BFX, Foley = ClioFoley(B), Sheet = ClioSoundSheet(Foley), SR = Foley.SR, set = { nature: 'auto', floor: 'auto', space: 'room', mass: 0, shoe: 'auto', body: 0.5, breath: 0.5, air: 0.5, room: 0.5, volume: 0.6 }, me = { on: false, set: set, Foley: Foley, Sheet: Sheet };
  var end = null, ac = null, out = null, wet = null, echo = null, place = null, F = null, key = '', kept = {}, busy = [], nr = null, nrs = 0;
  function db(x) { return Math.pow(10, x / 20); }
  function buffer(L, R) { var b = ac.createBuffer(R ? 2 : 1, L.length, SR); b.copyToChannel(L, 0); if (R) b.copyToChannel(R, 1); return b; }
  function now() { var s = a.sheet(); return { m: s.model, land: s.film.land, seed: s.film.seed, slow: s.film.slow }; }
  me.where = function () { var q = now(); return Sheet.where(q.m, q.land, Object.assign({}, set, { mass: set.mass || undefined, seed: q.seed, slow: q.slow > 1 })); };
  // a new place, body or floor: its sounds are made in the pauses between two pictures, the steps first
  function settle() {
    var w = me.where(), k = JSON.stringify([w.nature, w.floor, w.space, w.mass, w.legs, w.seed, w.shoe, w.kit, w.body, w.breath, w.air, w.room, w.slow]); if (k === key && F) return; key = k; F = Foley.make(w); kept = {}; var m = now().m; nr = Sheet.legs(m); nrs = nr && nr.length ? Math.max.apply(null, nr) : 0;
    var E = F.echo(); if (echo) echo.disconnect(); echo = null; if (E) { echo = ac.createConvolver(); echo.normalize = false; echo.buffer = buffer(E.L, E.R); wet.connect(echo); echo.connect(out); }
    if (place) { place.stop(); place = null; } var T = F.tone(6 * SR); if (T) { place = ac.createBufferSource(); place.buffer = buffer(T.L, T.R); place.loop = true; place.connect(out); place.start(); }
    busy = F.first(); a.tell('Making the sounds'); more(k);
  }
  function more(k) { if (k !== key) return; var t = performance.now(); while (busy.length && performance.now() - t < 10) { var q = busy.shift(); take(q[0], q[1]); } if (busy.length) setTimeout(function () { more(k); }, 6); else a.tell(''); }
  function take(k, i) { var id = k + '#' + i; return kept[id] || (kept[id] = { b: buffer(F.sound(k, i).ch), hit: F.sound(k, i).hit, g: F.level(k) }); }
  me.put = function (k, v) { set[k] = v; if (ac && me.on) { if (k === 'volume') out.gain.setTargetAtTime(loud(), ac.currentTime, 0.03); else settle(); } a.sync(); };
  function loud() { return set.volume <= 0 ? 0 : db(-19 + (set.volume - 0.6) * 40); }
  me.toggle = function () {
    me.on = !me.on; if (me.on) { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR, latencyHint: 'interactive' }); out = ac.createGain(); wet = ac.createGain(); var h = ac.createDynamicsCompressor(); h.threshold.value = -4; h.knee.value = 2; h.ratio.value = 16; h.attack.value = 0.001; h.release.value = 0.03; out.connect(h); h.connect(ac.destination); end = h; } ac.resume(); out.gain.value = loud(); F = null; settle(); } else if (ac) ac.suspend(); a.sync();
  };
  me.refresh = function () { if (me.on) settle(); };
  me.mark = function (m) {
    if (!me.on || !F || ac.state !== 'running') return; var q = Object.assign({}, m), t0 = ac.currentTime + 0.005; q.t = t0; q.lead = m.who ? 0.3 : 1; if (nr) { q.nr = nr[m.leg]; q.nrs = nrs; }
    F.hear(q).forEach(function (e) {
      var s = take(e.key, e.i), n = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null, at = e.t - s.hit / e.rate, sd = ac.createGain(); n.buffer = s.b; n.playbackRate.value = e.rate; g.gain.value = e.gain * s.g; if (e.cut) { var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = e.cut; n.connect(lp); lp.connect(g); } else n.connect(g);
      if (p) { p.pan.value = Math.max(-0.7, Math.min(0.7, 0.6 * e.x)); g.connect(p); g = p; } g.connect(out); sd.gain.value = e.send || 1; g.connect(sd); sd.connect(wet); if (at < ac.currentTime) n.start(0, (ac.currentTime - at) * e.rate); else n.start(at); me.played = (me.played || 0) + 1;
    });
  };

  // ------------------------------------------------------------- for a recording (bench/record.js)
  me.line = function () { return ac && end && me.on ? { ac: ac, node: end } : null; };      // where it leaves for the loudspeaker
  // the encoder there is, and how many samples it and its decoder put before the sound: tried once, on a burst of noise
  var known; me.codec = async function () {
    if (known !== undefined) return known; known = null; if (!window.AudioEncoder) return null; var list = codecs(), cfg = null, i; for (i = 0; i < 2 && !cfg; i++) try { if ((await AudioEncoder.isConfigSupported(list[i])).supported) cfg = list[i]; } catch (e) { } if (!cfg) return null;
    var all = 30720, x = new Float32Array(2 * all), frames = [], desc = null, enc = new AudioEncoder({ output: function (c, m) { var d = new Uint8Array(c.byteLength); c.copyTo(d); frames.push({ data: d, dur: Math.round((c.duration || 0) * SR / 1e6) }); if (m && m.decoderConfig && m.decoderConfig.description) { var q = m.decoderConfig.description; desc = q instanceof ArrayBuffer ? new Uint8Array(q.slice(0)) : new Uint8Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength)); } }, error: function () { } }), r = 1;
    for (i = 8192; i < 12288; i++) { r = (r * 16807) % 2147483647; x[i] = x[all + i] = 0.4 * (r / 1073741824 - 1) * Math.sin(Math.PI * (i - 8192) / 4096); } enc.configure(cfg); enc.encode(new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: all, numberOfChannels: 2, timestamp: 0, data: x })); await enc.flush(); enc.close(); var aac = cfg.codec !== 'opus';
    return known = { cfg: cfg, kind: aac ? 'aac' : 'opus', late: await lag(frames, cfg, desc, x, all, aac ? 1024 : frames[0] && frames[0].dur || 960).catch(function () { return aac ? 1024 : 312; }) };
  };
  function codecs() { return [{ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 192000 }, { codec: 'opus', sampleRate: SR, numberOfChannels: 2, bitrate: 160000 }]; }
  // ------------------------------------------------------------- for a film
  me.film = async function (sheet, o) {
    var r = Sheet.make(sheet, Object.assign({}, set, { mass: set.mass || undefined, lufs: -21 + (set.volume - 0.6) * 25, file: o && o.file, date: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19) })); r.wavBytes = function () { return r.wav(B); }; r.track = null;
    if (!window.AudioEncoder) return r; var list = codecs(), cfg = null, i;
    for (i = 0; i < 2 && !cfg; i++) try { if ((await AudioEncoder.isConfigSupported(list[i])).supported) cfg = list[i]; } catch (e) { } if (!cfg) return r;
    // the loop with the end of the turn before in front of it and the beginning of the next behind, so that the encoder has settled and nothing is cut
    var L = r.mix.L, R = r.mix.R, n = L.length, PRE = 5760, all = n + 2 * PRE, x = new Float32Array(2 * all), frames = [], desc = null, err = null, loops = sheet.film.loops; for (i = 0; i < all; i++) { var k = i - PRE, inn = loops || k >= 0 && k < n, j = ((k % n) + n) % n; x[i] = inn ? L[j] : 0; x[all + i] = inn ? R[j] : 0; }
    var enc = new AudioEncoder({ output: function (c, m) { var d = new Uint8Array(c.byteLength); c.copyTo(d); frames.push({ data: d, dur: Math.round((c.duration || 0) * SR / 1e6) }); if (m && m.decoderConfig && m.decoderConfig.description) { var q = m.decoderConfig.description; desc = q instanceof ArrayBuffer ? new Uint8Array(q.slice(0)) : new Uint8Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength)); } }, error: function (e) { err = e; } });
    enc.configure(cfg); for (i = 0; i < all; i += 4800) { var m = Math.min(4800, all - i), d = new Float32Array(2 * m); d.set(x.subarray(i, i + m)); d.set(x.subarray(all + i, all + i + m), m); var ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / SR), data: d }); enc.encode(ad); ad.close(); } await enc.flush(); enc.close(); if (err || !frames.length) return r;
    var aac = cfg.codec !== 'opus', per = aac ? 1024 : frames[0].dur || 960, late = await lag(frames, cfg, desc, x, all, per).catch(function () { return aac ? 1024 : 312; });
    r.track = { kind: aac ? 'aac' : 'opus', desc: desc, rate: SR, channels: 2, per: per, frames: frames.map(function (f) { return f.data; }), start: PRE + late, length: n, bitrate: cfg.bitrate, late: late }; return r;
  };
  // how many samples an encoder and its decoder put before the sound: the beginning is decoded again and laid against what went in
  async function lag(frames, cfg, desc, x, all, per) {
    if (!window.AudioDecoder) throw 0; var got = [], n = 0, q = { codec: cfg.codec, sampleRate: SR, numberOfChannels: 2 }; if (desc) q.description = desc; var dec = new AudioDecoder({ output: function (d) { var b = new Float32Array(d.numberOfFrames); d.copyTo(b, { planeIndex: 0, format: 'f32-planar' }); got.push(b); n += b.length; d.close(); }, error: function () { } }); dec.configure(q);
    for (var i = 0; i < frames.length && i * per < 3 * SR; i++) dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(i * per * 1e6 / SR), data: frames[i] })); await dec.flush(); dec.close(); var y = new Float32Array(n), p = 0; got.forEach(function (b) { y.set(b, p); p += b.length; });
    var W = 4096, best = 0, at = 4096, k, s; for (i = 4096; i + W < Math.min(n - 4096, all); i += 1024) { s = 0; for (k = 0; k < W; k += 4) s += x[i + k] * x[i + k]; if (s > best) { best = s; at = i; } } if (!best) throw 0; var win = 0, top = -1; for (var l = 0; l < 4000; l++) { s = 0; for (k = 0; k < W; k += 2) s += x[at + k] * y[at + k + l]; if (s > top) { top = s; win = l; } } return win;
  }
  return me;
};
