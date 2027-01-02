// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Help with a recipe: the ready pieces of the guide (docs/recipes.md), which of them suit the body at hand, and how one is
   put into a recipe; and a recipe written out so that it can be read.

   P = StagePieces(guide, ClioRecipe(...))
   P.list                       [{ group, name, say, json, needs: its bones, into: 'part' for paint and material }]
   P.bones(recipe)              [{ name, p, parent }] of a recipe, or [] if it has none yet
   P.fits(piece, recipe)        '' if it suits, else what it lacks
   P.put(piece, recipe, part)   the recipe with it (part: the name of the one that is painted); names that are taken get a number
   P.write(recipe)              its text */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.StagePieces = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return function (guide, R) {
    function copy(x) { return JSON.parse(JSON.stringify(x)); }
    // ---- out of the guide: a headline for a group, a bold name for a piece, a line about it, and its text
    var list = [], group = '', from = guide.indexOf('## Pieces to start from'), text = from < 0 ? '' : guide.slice(from), end = text.indexOf('\n## ', 5); if (end > 0) text = text.slice(0, end);
    text.split(/\n(?=### |\*\*)/).forEach(function (b) {
      var h = /^### ([^\n]*)/.exec(b); if (h) { group = h[1]; return; } var m = /^\*\*(.+?)\.?\*\*[ ]*([\s\S]*?)\n```json\n([\s\S]*?)```/.exec(b); if (!m) return; var q = JSON.parse(m[3]);
      list.push({ group: group, name: m[1], say: m[2].replace(/`/g, '').trim(), text: m[3].trim(), json: q, needs: needs(q), into: q.paint || q.material ? 'part' : '' });
    });
    // the bones it names that it does not bring with it
    function needs(q) {
      var own = {}, o = {}, SH = /^(limb|chain|ball|egg|rod|path|box|ring|wheel)$/; Object.keys(q.bones || {}).forEach(function (n) { own[n] = true; var f = q.bones[n]; f = Array.isArray(f) ? f[0] : f.from; if (f) o[f] = true; });
      (function walk(x) { if (Array.isArray(x)) { if (x.length > 1 && typeof x[0] === 'string' && typeof x[1] === 'number') o[x[0]] = true; x.forEach(walk); } else if (x && typeof x === 'object') Object.keys(x).forEach(function (k) { if (SH.test(k) && typeof x[k] === 'string') o[x[k] === 'all' ? 'WheelL2' : x[k]] = true; if (k === 'spring' && Array.isArray(x[k])) x[k].forEach(function (n) { o[n] = true; }); if (k === 'bones' && Array.isArray(x[k])) x[k].forEach(function (n) { o[n] = true; }); walk(x[k]); }); })(q.parts || []);
      (function walk(x) { if (Array.isArray(x)) { if (typeof x[0] === 'string' && typeof x[1] === 'number') o[x[0]] = true; x.forEach(walk); } else if (x && typeof x === 'object') Object.keys(x).forEach(function (k) { walk(x[k]); }); })(q.clips || {});
      Object.keys(q.clips || {}).forEach(function (n) { var c = q.clips[n]; Object.keys(c.moves || {}).forEach(function (b) { o[b] = true; }); (c.poses || []).forEach(function (p) { Object.keys(p).forEach(function (b) { if (b !== 'at' && b !== 'hit') o[b] = true; }); }); if (c.steps) o.Hips = true; });
      return Object.keys(o).filter(function (n) { return !own[n] && !own[n.replace(/_\d+$/, '')]; });
    }
    function bones(r) { try { return r && (r.skeleton || r.bones) ? R.skeleton(copy(r)) : []; } catch (e) { return []; } }
    // the head of one with a long neck is the last of its links
    function skull(B) { if (B.some(function (b) { return b.name === 'Head'; })) return 'Head'; var l = B.filter(function (b) { return /^Head_\d+$/.test(b.name); }); return l.length ? l[l.length - 1].name : null; }
    function has(B, n) { return B.some(function (b) { return b.name === n || b.name === n + '_1'; }) || n === 'Head' && !!skull(B); }
    function person(B) { return B.some(function (b) { return b.name === 'LeftArm'; }); }
    function kindOf(B) { return person(B) ? 'person' : B.some(function (b) { return /^Wheel[LM]?\d/.test(b.name); }) ? 'vehicle' : 'animal'; }
    function fits(q, r) { var B = bones(r); if (B.length && /motorcycle/.test(q.group) && !has(B, 'Fork')) return 'that is for a motorcycle'; var who = (/person|animal|vehicle/.exec(q.group) || [null])[0]; if (B.length && who && who !== kindOf(B)) return 'that is for ' + (who === 'animal' ? 'an animal' : who === 'vehicle' ? 'what goes on wheels' : 'a person'); if (!B.length) return q.into ? '' : 'it has no bones yet'; if (q.into && !(r.parts || []).length) return 'it has no parts yet'; var no = q.needs.filter(function (n) { return !has(B, n); }); return no.length ? 'it has no ' + no.join(', ') : ''; }
    function named(x, from, to) { return JSON.parse(JSON.stringify(x).split(JSON.stringify(from)).join(JSON.stringify(to))); }
    function put(q, r, part) {
      r = copy(r); var j = copy(q.json), B = bones(r), k = skull(B), have = {}, n; if (k && k !== 'Head') j = named(j, 'Head', k);
      Object.keys(j.bones || {}).forEach(function (b) { var free = b, i = 2; while (has(B, free) || r.bones && r.bones[free]) free = b.replace(/([LR]?)$/, function (z) { return i + z; }), i++; if (free !== b) j = named(j, b, free); });
      if (j.bones) { r.bones = r.bones || {}; for (n in j.bones) r.bones[n] = j.bones[n]; }
      (r.parts || []).forEach(function (p) { have[p.name] = true; }); (j.parts || []).forEach(function (p) { var free = p.name, i = 2; while (have[free]) free = p.name + ' ' + i++; p.name = free; have[free] = true; (r.parts = r.parts || []).push(p); });
      if (j.clips) { r.clips = r.clips || {}; Object.keys(j.clips).forEach(function (c) { var free = c, i = 2; while (r.clips[free]) free = c + ' ' + i++; r.clips[free] = j.clips[c]; }); }
      if (j.paint || j.material) { var p = (r.parts || []).filter(function (x) { return x.name === part; })[0] || (r.parts || [])[0]; if (p) { if (j.material) p.material = j.material; if (j.paint) p.paint = j.paint; } }
      return r;
    }
    // ---- written out: what fits into a line stays in one
    function write(x) {
      function flat(v) { if (Array.isArray(v)) return '[' + v.map(flat).join(', ') + ']'; if (v && typeof v === 'object') { var k = Object.keys(v); return k.length ? '{ ' + k.map(function (n) { return JSON.stringify(n) + ': ' + flat(v[n]); }).join(', ') + ' }' : '{}'; } return JSON.stringify(v); }
      return (function lay(v, pad, deep) { var one = flat(v); if (!v || typeof v !== 'object' || one.length + pad.length <= 150 && deep) return one; var in2 = pad + '  ', arr = Array.isArray(v), K = arr ? v : Object.keys(v); return (arr ? '[\n' : '{\n') + K.map(function (k) { return in2 + (arr ? lay(k, in2, deep + 1) : JSON.stringify(k) + ': ' + lay(v[k], in2, deep + 1)); }).join(',\n') + '\n' + pad + (arr ? ']' : '}'); })(x, '', 0) + '\n';
    }
    return { list: list, bones: bones, fits: fits, put: put, write: write };
  };
});
