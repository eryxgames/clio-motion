// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* The letters in films from the Model Stage: which font, how large, how heavy, for the headline and for the small text. Fonts come
   from Google Fonts, from this device by their name, or from a file. A size means the same height on the screen in every font: the
   capitals of a headline (and the small letters of the text) are made as high as those of the two fonts the stage began with, so
   that a change of font shows another font and not another size.

   `type.px(role, n)` is n of those pixels in the font's own; `type.font(role, n)` is what a canvas takes. Roles: head, name (what
   goes with the headline: labels, the page's name), sub. */
var StageType = function (a) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, KEEP = 'clio-letters', REST = { head: '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif', sub: '"Instrument Sans", "Segoe UI", system-ui, sans-serif' };
  // [what they are like, [name, lightest, heaviest]]: every hundred between the two is there
  var FACES = [
    ['The stage\'s own', ['Big Shoulders Display', 100, 900], ['Gemunu Libre', 200, 800], ['Instrument Sans', 400, 700]],
    ['Narrow', ['Barlow Condensed', 100, 900], ['Saira Condensed', 100, 900], ['Oswald', 200, 700], ['Archivo Narrow', 400, 700], ['Teko', 300, 700], ['Bebas Neue', 400, 400], ['League Gothic', 400, 400], ['Anton', 400, 400]],
    ['Technical', ['Chakra Petch', 300, 700], ['Rajdhani', 300, 700], ['Exo 2', 100, 900], ['IBM Plex Mono', 100, 700]],
    ['Wide', ['Space Grotesk', 300, 700], ['Sora', 100, 800], ['Syne', 400, 800], ['Unbounded', 200, 900]],
    ['To read', ['Barlow', 100, 900], ['IBM Plex Sans', 100, 700], ['Source Serif 4', 200, 900], ['Fraunces', 100, 900]]
  ];
  var FIRST = { head: { face: 'Big Shoulders Display', size: 1, weight: 900, caps: true }, sub: { face: 'Instrument Sans', size: 1, weight: 500, caps: false } }, type = JSON.parse(JSON.stringify(FIRST)), which = 'head', mine = [], asked = {}, sizes = {}, g = document.createElement('canvas').getContext('2d');
  function clamp(x, l, h) { return Math.max(l, Math.min(h, x)); }
  function known(name) { var q = null; FACES.forEach(function (s) { s.slice(1).forEach(function (f) { if (f[0] === name) q = f; }); }); return q || mine.filter(function (f) { return f[0] === name; })[0] || null; }
  function quoted(name) { return '"' + name.replace(/["\\]/g, '') + '"'; }
  function heavy(role) { var t = type[role === 'sub' ? 'sub' : 'head'], q = known(t.face), w = role === 'name' ? Math.min(t.weight, 700) : t.weight; return q ? clamp(w, q[1], q[2]) : w; }
  function css(role, px) { var r = role === 'sub' ? 'sub' : 'head'; return heavy(role) + ' ' + px + 'px ' + quoted(type[r].face) + ', ' + REST[r]; }
  // how high its letters are, in parts of the font's size
  function high(font, c) { g.font = font; return g.measureText(c).actualBoundingBoxAscent / 200; }
  function fit(role) { var r = role === 'sub' ? 'sub' : 'head', k = role + css(role, 200), c = r === 'sub' ? 'x' : 'H'; if (sizes[k] == null) { var h = high(css(role, 200), c), h0 = r === 'sub' ? high('500 200px ' + REST.sub, 'x') : 0.8; sizes[k] = h > 0.05 && h0 > 0.05 && type[r].face !== FIRST[r].face ? clamp(h0 / h, 0.4, 2.5) : 1; } return sizes[k]; }
  function px(role, n) { return n * fit(role); }
  function font(role, n) { return css(role, Math.round(100 * px(role, n)) / 100); }
  var note = ''; function said(t) { note = t || ''; $('typeSay').textContent = [note, lacks()].filter(Boolean).join(' '); }
  // letters of the words that the font does not have (they come from the next one, and look like it)
  function lacks() {
    return ['head', 'sub'].map(function (r) { var t = type[r], w = a.words(r), l = []; if (t.caps) w = w.toUpperCase(); w.split('').forEach(function (c) { if (/\s/.test(c) || l.indexOf(c) >= 0) return; var q = ['monospace', 'serif'].map(function (b) { g.font = heavy(r) + ' 200px ' + quoted(t.face) + ', ' + b; return g.measureText(c).width; }); if (Math.abs(q[0] - q[1]) > 0.5) l.push(c); }); return l.length && l.length < 24 ? t.face + ' has no ' + l.join(' ') + '. ' : ''; }).filter(function (s, i, l) { return s && l.indexOf(s) === i; }).join('');
  }

  // ------------------------------------------------------------- getting them
  function here(name) { return ['monospace', 'serif'].some(function (b) { g.font = '80px ' + b; var w = g.measureText('mmmwwillI1@Qq').width; g.font = '80px ' + quoted(name) + ', ' + b; return Math.abs(g.measureText('mmmwwillI1@Qq').width - w) > 0.5; }); }
  function sheet(name, weights) { return new Promise(function (yes, no) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name).replace(/%20/g, '+') + (weights ? ':wght@' + weights : '') + '&display=swap'; l.onload = function () { yes(name); }; l.onerror = function () { l.remove(); no(new Error(name)); }; document.head.appendChild(l); }); }
  function every(lo, hi) { var l = [], w; for (w = lo; w <= hi; w += 100) l.push(w); return l.join(';'); }
  // the style sheet of a font, once; of one that is not in the list it has to be found out which weights there are
  function ask(name) {
    if (asked[name]) return asked[name]; var q = known(name); if (q && q[3]) return asked[name] = Promise.resolve(name); if (q && q[4]) return asked[name] = Promise.resolve(name);
    if (q) return asked[name] = here(name) ? Promise.resolve(name) : sheet(name, q[1] === q[2] ? '' : every(q[1], q[2])).catch(function (e) { delete asked[name]; throw e; });
    var tries = [[100, 900], [200, 900], [300, 900], [400, 900], [100, 800], [200, 800], [300, 800], [400, 800], [100, 700], [200, 700], [300, 700], [400, 700]], n = 0;
    return asked[name] = (function next() { var t = tries[n++]; if (t) return sheet(name, every(t[0], t[1])).then(function () { return t; }, next); return sheet(name, '400;700').then(function () { return [400, 700]; }, function () { return sheet(name, '').then(function () { return [400, 400]; }); }); })().then(function (t) { mine.push([name, t[0], t[1], false, true]); return name; }).catch(function (e) { delete asked[name]; throw e; });
  }
  // ready to be drawn: with the letters that are in `text`, since a font comes in pieces (Latin, letters with hooks and rings ...)
  function ready(text) {
    if (!document.fonts) return Promise.resolve(); var t = (text || '') + 'HxModel Stage'; return Promise.all(['head', 'name', 'sub'].map(function (r) { return ask(type[r === 'sub' ? 'sub' : 'head'].face).catch(function () { }).then(function () { return document.fonts.load(css(r, 60), t); }).catch(function () { }); })).then(function () { sizes = {}; });
  }
  function choose(name) {
    var t = type[which]; said('Getting ' + name + ' ...'); return ask(name).then(function () { t.face = name; var q = known(name); return ready(a.words()).then(function () { said(q && q[1] === q[2] && !q[3] ? name + ' has one weight.' : ''); keep(); draw(); toIt(); said(note); }); }, function () { said('There is no "' + name + '" on this device, and it did not come from Google Fonts.'); });
  }
  function byName(name) {
    name = name.trim().replace(/\s+/g, ' '); if (!name) return; var q = null; FACES.concat([[''].concat(mine)]).forEach(function (s) { s.slice(1).forEach(function (f) { if (f[0].toLowerCase() === name.toLowerCase()) q = f; }); }); if (q) return choose(q[0]);
    if (here(name)) { mine.push([name, 100, 900, false, true]); asked[name] = Promise.resolve(name); return choose(name); } return choose(name.replace(/(^|\s)[a-z]/g, function (c) { return c.toUpperCase(); }));
  }

  // ------------------------------------------------------------- files, and what is kept for the next time (in this browser only)
  function store(mode, f) { return new Promise(function (yes, no) { try { var r = indexedDB.open(KEEP, 1); r.onupgradeneeded = function () { r.result.createObjectStore('files'); }; r.onerror = function () { no(r.error); }; r.onsuccess = function () { try { var t = r.result.transaction('files', mode), q = f(t.objectStore('files')); t.oncomplete = function () { r.result.close(); yes(q && q.result); }; t.onerror = function () { no(t.error); }; } catch (e) { no(e); } }; } catch (e) { no(e); } }); }
  function add(name, bytes) { var f = new FontFace(name, bytes, { weight: '1 1000' }); return f.load().then(function () { mine = mine.filter(function (q) { return q[0] !== name; }); document.fonts.add(f); mine.unshift([name, 100, 900, f]); asked[name] = Promise.resolve(name); sizes = {}; return name; }); }
  function files(list) {
    var last = null, bad = []; return [].slice.call(list).reduce(function (p, f) { return p.then(function () { return f.arrayBuffer(); }).then(function (b) { var name = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\[.*\]/, '').trim() || 'My font'; return add(name, b.slice(0)).then(function () { last = name; return store('readwrite', function (s) { return s.put(b, name); }).catch(function () { }); }); }).catch(function () { bad.push(f.name); }); }, Promise.resolve())
      .then(function () { return last ? choose(last) : draw(); }).then(function () { if (bad.length) said(bad.join(', ') + ': not a font this browser can read. It takes .ttf, .otf, .woff and .woff2.'); });
  }
  function keep() { try { localStorage.setItem(KEEP, JSON.stringify({ type: type, names: mine.filter(function (q) { return q[4]; }).map(function (q) { return q.slice(0, 3); }) })); } catch (e) { } }
  function recall() {
    var was = null; try { was = JSON.parse(localStorage.getItem(KEEP)); } catch (e) { } if (was && was.names) was.names.forEach(function (q) { if (typeof q[0] === 'string') mine.push([q[0], +q[1] || 100, +q[2] || 900, false, true]); });
    var got = store('readonly', function (s) { return s.getAllKeys(); }).then(function (k) { return Promise.all((k || []).map(function (n) { return store('readonly', function (s) { return s.get(n); }).then(function (b) { return add(n, b); }).catch(function () { }); })); }).catch(function () { });
    got.then(function () { if (!was || !was.type) return; ['head', 'sub'].forEach(function (r) { var t = was.type[r] || {}; if (typeof t.face === 'string' && known(t.face)) type[r].face = t.face; if (t.size > 0) type[r].size = clamp(+t.size, 0.5, 2); if (t.weight > 0) type[r].weight = clamp(+t.weight, 100, 900); type[r].caps = !!t.caps; }); mine.filter(function (q) { return q[4] && (q[0] === type.head.face || q[0] === type.sub.face) && !here(q[0]); }).forEach(function (q) { asked[q[0]] = sheet(q[0], q[1] === q[2] ? '' : every(q[1], q[2])).catch(function () { }); }); return ready(a.words()); }).then(draw);
  }

  // ------------------------------------------------------------- the controls
  var built = false, seen = null;
  function row(f) { var b = document.createElement('button'), n = document.createElement('small'), s = document.createElement('span'); b.dataset.v = f[0]; n.textContent = f[0]; b.appendChild(n); b.appendChild(s); return b; }
  // (a font is fetched when its line comes into view)
  function build() {
    var box = $('faces'), y = box.scrollTop; box.textContent = ''; if (seen) seen.disconnect(); seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (l) { l.forEach(function (e) { if (!e.isIntersecting) return; seen.unobserve(e.target); var b = e.target; ask(b.dataset.v).then(function () { b.lastChild.style.fontFamily = quoted(b.dataset.v) + ', ' + REST.sub; }, function () { b.classList.add('off'); b.title = 'It did not come from Google Fonts'; }); }); }, { root: box, rootMargin: '120px' }) : null;
    (mine.length ? [['Mine'].concat(mine)] : []).concat(FACES).forEach(function (s) { var h = document.createElement('p'); h.className = 'soft'; h.textContent = s[0]; box.appendChild(h); s.slice(1).forEach(function (f) { var b = row(f); box.appendChild(b); if (seen) seen.observe(b); }); }); box.scrollTop = y; built = mine.length + 1;
  }
  function draw() {
    if (built !== mine.length + 1) build(); var t = type[which], q = known(t.face), w = a.words(which) || (which === 'head' ? 'Headline' : 'The line under it'); if (t.caps) w = w.toUpperCase(); if (w.length > 40) w = w.slice(0, 40);
    [].forEach.call($('faces').querySelectorAll('button'), function (b) { var f = known(b.dataset.v), on = b.dataset.v === t.face; b.setAttribute('aria-pressed', on); b.lastChild.textContent = w; b.lastChild.style.fontWeight = f ? clamp(t.weight, f[1], f[2]) : t.weight; });
    [].forEach.call($('letters').children, function (b) { b.setAttribute('aria-pressed', b.dataset.v === which); }); var s = $('typeSize'); s.value = Math.round(100 * t.size); var h = $('typeWeight'); h.min = q ? q[1] : 100; h.max = q ? q[2] : 900; h.disabled = h.min === h.max; h.value = q ? clamp(t.weight, q[1], q[2]) : t.weight; $('typeWeightOut').textContent = h.value; $('typeCaps').setAttribute('aria-pressed', t.caps); $('typeForget').hidden = !mine.length; $('typeBack').hidden = JSON.stringify(type) === JSON.stringify(FIRST); told = ''; a.changed();
  }
  // what came of it in the picture: the size of the letters, in pixels of the film
  var told = ''; function tell(o) { var t = which === 'head' ? o.emHead : o.emSub, s = t ? Math.round(t) + ' px' + (which === 'head' && o.tight ? ' max' : '') : ''; if (s !== told) { told = s; $('typeSizeOut').textContent = s; } }
  function toIt() { var on = $('faces').querySelector('[aria-pressed=true]'), box = $('faces'); if (!on) return; var y = on.getBoundingClientRect().top - box.getBoundingClientRect().top; if (y < 0 || y > box.clientHeight - 50) box.scrollTop += y - 60; }
  $('letters').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { which = b.dataset.v; draw(); toIt(); } });
  $('faces').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) choose(b.dataset.v); });
  $('typeSize').addEventListener('input', function () { type[which].size = this.value / 100; told = ''; keep(); draw(); }); $('typeWeight').addEventListener('input', function () { type[which].weight = +this.value; sizes = {}; keep(); draw(); ready(a.words()); }); $('typeCaps').addEventListener('click', function () { type[which].caps = !type[which].caps; keep(); draw(); });
  $('typeFile').addEventListener('click', function () { $('typeFiles').click(); }); $('typeFiles').addEventListener('change', function () { var l = [].slice.call(this.files); this.value = ''; if (l.length) files(l); });
  $('typeName').addEventListener('change', function () { var v = this.value; this.value = ''; byName(v); }); $('typeName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } });
  $('typeBack').addEventListener('click', function () { type.head = Object.assign({}, FIRST.head); type.sub = Object.assign({}, FIRST.sub); sizes = {}; said(''); keep(); draw(); });
  $('typeForget').addEventListener('click', function () { mine.forEach(function (q) { if (q[3]) document.fonts.delete(q[3]); delete asked[q[0]]; }); var gone = mine.map(function (q) { return q[0]; }); mine = []; ['head', 'sub'].forEach(function (r) { if (gone.indexOf(type[r].face) >= 0) type[r].face = FIRST[r].face; }); sizes = {}; said(''); store('readwrite', function (s) { return s.clear(); }).catch(function () { }); keep(); draw(); });
  recall();
  return { type: type, font: font, px: px, ready: ready, tell: tell, draw: function () { if (!built) return; draw(); ready(a.words()).then(function () { said(note); }); }, open: function () { draw(); toIt(); }, files: files, choose: function (r, name) { which = r; return byName(name); }, put: function (r, o) { Object.assign(type[r], o); sizes = {}; keep(); draw(); }, FACES: FACES };
};
