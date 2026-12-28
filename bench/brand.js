// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The mark of another project in films from the Model Stage: a picture (.svg, .png, .jpg, .webp) in the place of the lab's logo, a
   line under it, and the source line. Empty margins of the picture are cut off, so that the mark stands where the words begin.
   A mark that is only a shape can take the colour of the letters, and is then seen on the light and on the dark background. */
var StageBrand = function (a) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, KEEP = 'clio-logo', HIGH = 640, own = { src: '', name: '', line: '', source: null, size: 1, ink: false }, art = null, inked = {};
  function said(t) { $('logoSay').textContent = t || ''; }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // the picture, drawn once as large as it will ever be needed, without its empty margins
  function read(src) {
    return new Promise(function (yes, no) { var im = new Image(); im.onload = function () { yes(im); }; im.onerror = function () { no(new Error('not a picture this browser can read')); }; im.src = src; }).then(function (im) {
      var w = im.naturalWidth || 300, h = im.naturalHeight || 150, svg = /^data:image\/svg/.test(src), k = svg ? Math.min(HIGH / h, 2400 / w) : Math.min(1, HIGH / h, 2400 / w), c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
      var d = g.getImageData(0, 0, c.width, c.height).data, x0 = c.width, y0 = c.height, x1 = -1, y1 = -1, x, y, n = 0, clear = 0, lo = [255, 255, 255], hi = [0, 0, 0]; for (y = 0; y < c.height; y++) for (x = 0; x < c.width; x++) { var i = 4 * (y * c.width + x), al = d[i + 3]; if (al < 250) clear++; if (al < 12) continue; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (al > 200) { n++; for (var e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], d[i + e]); hi[e] = Math.max(hi[e], d[i + e]); } } }
      if (x1 < 0) throw new Error('there is nothing in it to see'); var t = canvas(x1 - x0 + 1, y1 - y0 + 1); t.getContext('2d').drawImage(c, -x0, -y0);
      // one colour, black, grey or white, on nothing: a shape
      var one = n > 0 && clear > 0.02 * c.width * c.height && hi.every(function (v, e) { return v - lo[e] < 24; }) && Math.max(hi[0], hi[1], hi[2]) - Math.min(lo[0], lo[1], lo[2]) < 40; return { c: t, w: t.width, h: t.height, shape: clear > 0.02 * c.width * c.height, one: one };
    });
  }
  function tinted(ink) { if (!inked[ink]) { var c = canvas(art.w, art.h), g = c.getContext('2d'); g.drawImage(art.c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = ink; g.fillRect(0, 0, c.width, c.height); inked[ink] = c; } return inked[ink]; }
  // how high and wide it is in the film: 58 high like the lab's, but never wider than there is room
  function box(room) { if (!art) return null; var h = 58 * own.size, w = h * art.w / art.h, k = Math.min(1, room / w); return { w: w * k, h: h * k }; }
  function draw(g, x, y, room, ink) { var b = box(room); if (!b) return 0; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(own.ink && art.shape ? tinted(ink) : art.c, x, y, b.w, b.h); return b.h; }
  function keep() { try { localStorage.setItem(KEEP, JSON.stringify(own)); } catch (e) { return false; } return true; }
  function show() { $('logoSize').value = Math.round(100 * own.size); $('logoSizeOut').textContent = Math.round(58 * own.size) + ' px'; $('logoInk').setAttribute('aria-pressed', !!(own.ink && art && art.shape)); $('logoInk').hidden = !(art && art.shape); $('logoFile').textContent = art ? 'Another picture' : 'Choose a logo'; $('logoGone').hidden = !art; $('logoSizeRow').hidden = !art; if ($('logoLine').value !== own.line) $('logoLine').value = own.line; var s = own.source == null ? a.source : own.source; if ($('logoSource').value !== s) $('logoSource').value = s; a.changed(); }
  function set(src, name, fresh) { return read(src).then(function (p) { art = p; inked = {}; own.src = src; own.name = name; if (fresh) own.ink = p.one; if (fresh) said(keep() ? '' : 'It is too large to be kept for the next time.'); show(); return true; }); }
  function file(f) {
    return new Promise(function (yes, no) { var r = new FileReader(); r.onload = function () { yes(r.result); }; r.onerror = function () { no(new Error('it could not be read')); }; r.readAsDataURL(f); }).then(function (src) {
      if (/\.svg$/i.test(f.name) || f.type === 'image/svg+xml') { var t = decodeURIComponent(escape(atob(src.split(',')[1]))), d = new DOMParser().parseFromString(t, 'image/svg+xml'), e = d.documentElement; if (e.nodeName !== 'svg') throw new Error('not an .svg'); var v = (e.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number); if (v.length === 4 && v[2] > 0 && v[3] > 0) { e.setAttribute('width', v[2]); e.setAttribute('height', v[3]); } src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(d)))); }
      return set(src, f.name, true); }).catch(function (e) { said(f.name + ': ' + (e && e.message || 'not a picture this browser can read') + '. It takes .svg, .png, .jpg and .webp.'); return false; });
  }
  $('logoFile').addEventListener('click', function () { $('logoFiles').click(); }); $('logoFiles').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) file(f); });
  $('logoSize').addEventListener('input', function () { own.size = this.value / 100; keep(); show(); }); $('logoInk').addEventListener('click', function () { own.ink = !own.ink; keep(); show(); });
  $('logoLine').addEventListener('input', function () { own.line = this.value; keep(); a.changed(); }); $('logoSource').addEventListener('input', function () { own.source = this.value === a.source ? null : this.value; keep(); a.changed(); });
  $('logoGone').addEventListener('click', function () { art = null; inked = {}; own = { src: '', name: '', line: '', source: null, size: 1, ink: false }; try { localStorage.removeItem(KEEP); } catch (e) { } said(''); show(); });
  (function () { var was = null; try { was = JSON.parse(localStorage.getItem(KEEP)); } catch (e) { } if (was) { if (typeof was.line === 'string') own.line = was.line; if (typeof was.source === 'string') own.source = was.source; if (was.size > 0) own.size = Math.max(0.4, Math.min(4, +was.size)); own.ink = !!was.ink; if (/^data:image\//.test(was.src || '')) set(was.src, String(was.name || ''), false).catch(function () { }); } show(); })();
  return { box: box, draw: draw, file: file, get line() { return own.line.trim(); }, get source() { return (own.source == null ? a.source : own.source).trim(); }, get ready() { return !!art; }, put: function (o) { Object.assign(own, o); keep(); show(); } };
};
