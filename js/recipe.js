// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A character from a recipe: a short text (JSON) that a person or a language model can write, and a skinned model with
   motions out of it. The recipe names bones, shapes and poses; all exact work is done here. docs/recipes.md tells how to
   write one, and is meant to be given to a language model as it is.

   var R = ClioRecipe(ClioGlb, ClioForm);
   var r = R.make(text);          text or object -> { bytes, problems, facts, bones, clips }: a .glb, and what was wrong
     problems   [{ level: 'error' | 'warning' | 'note', where, say, hint }]: in words that say what to change. With an
                error there are no bytes.
   R.read(text)                   only the reading: { recipe, problems }
   R.skeleton(recipe)             only the bones: [{ name, parent, p, end }]

   Axes: y up, the character looks along +z, so its left is +x; metres; the ground is y = 0. Every bone's rest rotation is
   nought, which is what other programs like best and what js/model.js and js/creature.js read without a question. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ClioRecipe = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI = Math.PI, DEG = PI / 180;
  function add(a, b, k) { k = k == null ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function unit(a, or) { var l = len(a); return l > 1e-9 ? mul(a, 1 / l) : or || [0, 1, 0]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function off(a, d) { return sub(a, mul(d, dot(a, d))); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
  function about(axis, a) { var s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; }
  function spin(v) { var a = len(v); return a < 1e-9 ? [0, 0, 0, 1] : about(mul(v, 1 / a), a); }      // a turn from its axis times its angle
  function between(a, b) { var c = cross(a, b), w = 1 + dot(a, b), l; if (w < 1e-6) return about(unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), PI); l = Math.sqrt(dot(c, c) + w * w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
  function slerp(a, b, k) { var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1, ka = 1 - k, kb = k, o, l; d = Math.min(Math.abs(d), 1); if (d < 0.9995) { var th = Math.acos(d); ka = Math.sin((1 - k) * th) / Math.sin(th); kb = Math.sin(k * th) / Math.sin(th); } o = [0, 1, 2, 3].map(function (i) { return a[i] * ka + b[i] * kb * s; }); l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]); return o.map(function (x) { return x / l; }); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function isVec(x) { return Array.isArray(x) && x.length === 3 && x.every(isNum); }
  function frameOf(x, up) { x = unit(x); var z = unit(cross(x, up), Math.abs(x[1]) < 0.9 ? unit(cross(x, [0, 1, 0])) : unit(cross(x, [0, 0, 1]))), y = cross(z, x); return [x, y, z]; }

  // ------------------------------------------------------------------ names
  function mirrorName(n) {
    var m; if (/^Left/.test(n)) return n.replace(/^Left/, 'Right'); if (/^Right/.test(n)) return n.replace(/^Right/, 'Left'); if (/^left/.test(n)) return n.replace(/^left/, 'right'); if (/^right/.test(n)) return n.replace(/^right/, 'left');
    if ((m = /([a-z])([LR])(?=\d|_|$)/.exec(n))) return n.slice(0, m.index + 1) + (m[2] === 'L' ? 'R' : 'L') + n.slice(m.index + 2);
    if ((m = /([_.])([lrLR])$/.exec(n))) return n.slice(0, m.index + 1) + { l: 'r', r: 'l', L: 'R', R: 'L' }[m[2]]; return n;
  }
  function sideOf(n) { var m = mirrorName(n); if (m === n) return 0; return /^left|^Left/.test(n) || /([a-z])L(?=\d|_|$)/.test(n) && !/^right|^Right/.test(n) || /[_.][lL]$/.test(n) ? 1 : -1; }      // 1 left, -1 right, 0 neither
  function base(n) { return n.replace(/^(left|right)/i, '').replace(/[_.][lrLR]$/, '').replace(/([a-z])[LR]$/, '$1'); }
  var ROLE = [['collar', /^(shoulder|clavicle|collar)$/i], ['upperArm', /^(arm|upperarm|uparm)$/i], ['lowerArm', /^(forearm|lowerarm)$/i], ['hand', /^hand$/i], ['upperLeg', /^(upleg|upperleg|thigh)$/i], ['lowerLeg', /^(leg|lowerleg|shin|calf)$/i], ['foot', /^foot$/i], ['toes', /^(toebase|toe|toes|ball)$/i]];
  function roleOf(n) { if (!sideOf(n)) return null; var b = base(n); for (var i = 0; i < ROLE.length; i++) if (ROLE[i][1].test(b)) return ROLE[i][0]; return null; }
  var TRUNK = /^(root|body|hips|pelvis|spine\d*|spine_\d+|chest|upperchest|neck\d*|head|head_\d+|neck_\d+)$/i, LINK = /^(.*[A-Za-z\d])_(\d+)$/;
  // how far two words are from one another: for "did you mean"
  function far(a, b) { a = a.toLowerCase(); b = b.toLowerCase(); var d = [], i, j; for (i = 0; i <= a.length; i++) { d[i] = [i]; for (j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; } return d[a.length][b.length]; }
  function near(n, list) { var b = null, m = 1e9; list.forEach(function (q) { var d = far(n, q); if (d < m) { m = d; b = q; } }); return b && m <= Math.max(2, 0.45 * n.length) ? ' Did you mean ' + b + '?' : ''; }

  // ------------------------------------------------------------------ reading: as forgiving as can be without guessing
  function read(text) {
    var P = [], r = null; if (text && typeof text === 'object') r = JSON.parse(JSON.stringify(text)); else {
      var s = String(text == null ? '' : text), m = /```(?:json|js|javascript)?\s*([\s\S]*?)```/i.exec(s); if (m) s = m[1]; var a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) s = s.slice(a, b + 1);
      try { r = JSON.parse(s); } catch (e) { var s2 = plain(s); try { r = JSON.parse(s2); P.push({ level: 'note', where: 'the text', say: 'It had comments or a comma too many; they were left out.', hint: '' }); } catch (e2) { P.push({ level: 'error', where: 'the text', say: 'It is not JSON: ' + e2.message + spot(s2, e2.message), hint: 'Names and texts in double quotes, a comma between entries and none after the last, no sums: write 0.35, not 0.7/2.' }); return { recipe: null, problems: P }; } }
    }
    if (!r || typeof r !== 'object' || Array.isArray(r)) { P.push({ level: 'error', where: 'the text', say: 'A recipe is one { ... }.', hint: '' }); return { recipe: null, problems: P }; }
    return { recipe: r, problems: P };
  }
  // without comments and commas before a closing bracket, but not inside texts
  function plain(s) { var o = '', q = false, i, c; for (i = 0; i < s.length; i++) { c = s[i]; if (q) { o += c; if (c === '\\') o += s[++i]; else if (c === '"') q = false; continue; } if (c === '"') { q = true; o += c; continue; } if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; o += '\n'; continue; } if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2); if (i < 0) break; i++; continue; } if (c === ',') { var j = i + 1; while (/\s/.test(s[j] || '') || s[j] === '/' && (s[j + 1] === '/' || s[j + 1] === '*')) { if (s[j] === '/') { j = s[j + 1] === '/' ? s.indexOf('\n', j) : s.indexOf('*/', j) + 2; if (j < 1) j = s.length; } else j++; } if (s[j] === '}' || s[j] === ']') continue; } if (c === '+' && /[\s,\[:]/.test(s[i - 1] || ' ') && /[\d.]/.test(s[i + 1] || '')) continue; o += c; } return o; }
  function spot(s, msg) { var m = /position (\d+)/.exec(msg); return m ? ' Near: "' + s.slice(Math.max(0, +m[1] - 30), +m[1] + 20).replace(/\s+/g, ' ') + '"' : ''; }

  // ------------------------------------------------------------------ ready skeletons
  /* A person: the bones and names of the library's own figure (js/figure.js), at any height and proportion. */
  function person(o) {
    var h = o.height || 1.75, s = h / 1.78, lg = o.legs || 1, sh = o.shoulders || 1, hp = o.hips || 1, ar = o.arms || 1, nk = o.neck || 1, dn = (o.armsDown == null ? 40 : o.armsDown) * DEG, L = 0.93 * lg, U = (1.78 - L) / 0.85, B = [];
    function b(n, p, x, y, z, end) { B.push({ name: n, parent: p, p: [x * s, y * s, z * s], end: end && mul(end, s) }); }
    function u(y) { return L + (y - 0.93) * U; } var ny = u(1.475), hy = ny + (1.565 - 1.475) * U * nk;
    b('Hips', null, 0, u(0.97), 0); b('Spine', 'Hips', 0, u(1.06), 0); b('Spine1', 'Spine', 0, u(1.17), -0.005); b('Spine2', 'Spine1', 0, u(1.29), -0.01); b('Neck', 'Spine2', 0, ny, -0.02); b('Head', 'Neck', 0, hy, 0, [0, Math.max(1.78, hy + 0.12), 0.01]);
    var d = [Math.cos(dn), -Math.sin(dn), 0], a = [0.175 * sh, u(1.425), -0.015], e = add(a, d, 0.285 * ar), w = add(add(e, d, 0.255 * ar), [0, 0, 0.012]), t = add(w, d, 0.17 * Math.sqrt(ar));
    b('LeftShoulder', 'Spine2', 0.035, u(1.43), -0.005); b('LeftArm', 'LeftShoulder', a[0], a[1], a[2]); b('LeftForeArm', 'LeftArm', e[0], e[1], e[2]); b('LeftHand', 'LeftForeArm', w[0], w[1], w[2], t);
    b('LeftUpLeg', 'Hips', 0.095 * hp, L, 0); b('LeftLeg', 'LeftUpLeg', 0.100 * hp, 0.50 * lg, 0.010); b('LeftFoot', 'LeftLeg', 0.105 * hp, 0.088 * Math.min(lg, 1), -0.022); b('LeftToeBase', 'LeftFoot', 0.112 * hp, 0.020, 0.105, [0.114 * hp, 0.018, 0.175]);
    return B;
  }
  /* A creature: legs along a spine, a tail, a head. Named as js/creature.js wants it, so it walks as soon as it is there. */
  function creature(o) {
    var n = Math.max(2, Math.round(o.legs || 4)), pairs = Math.floor(n / 2), odd = n % 2, h = o.height || 0.7, l = o.length || 1.3 * h, w0 = 0.35 * h, nb = clamp(Math.round(o.legBones || 3), 2, 4), ns = clamp(Math.round(o.spine || (pairs > 2 ? 2 : 3)), 0, 8), B = [], i, k;
    function each(v, k) { return Array.isArray(v) ? v[Math.min(k, v.length - 1)] : v; }      // (one number for all pairs of legs, or a list)
    function b(nm, p, at, end) { B.push({ name: nm, parent: p, p: at, end: end }); } var names = ns < 2 ? ['Body'] : ['Hips'], zs = [ns < 2 ? 0 : -l / 2]; if (ns >= 2) { for (i = 1; i < ns - 1; i++) names.push('Spine' + i); names.push('Chest'); for (i = 1; i < ns; i++) zs.push(-l / 2 + l * i / (ns - 1) * (ns - 1) / ns); }
    names.forEach(function (nm, i) { b(nm, i ? names[i - 1] : null, [0, h * (1 + (pairs > 2 ? 0 : 0.03 * Math.sin(PI * i / Math.max(1, names.length - 1)))), zs[i]], i === names.length - 1 ? [0, h, ns < 2 ? 0.3 * l : l / 2] : null); });
    function holder(z) { var q = 0; zs.forEach(function (v, i) { if (v <= z + 1e-6 || i === 0) q = i; }); return names[q]; }
    for (k = 0; k < pairs; k++) {
      var f = pairs === 1 ? 0.5 : k / (pairs - 1), z = pairs === 1 ? 0 : (0.46 - 0.92 * f) * l, w = each(o.width, k) || w0, x = w / 2, X = (each(o.stance, k) || (pairs > 2 ? 2.4 * h : 1.15 * w)) / 2, nm = 'LegL' + (k + 1), J, top = [x, h * (pairs > 2 ? 1 : 0.96), z], from = holder(z), lean = pairs > 2 ? (0.5 - f) * 0.9 * h : 0;
      if (pairs > 2) J = nb === 2 ? [top, [x + 0.45 * (X - x), 1.35 * h, z + 0.45 * lean], [X, 0, z + lean]] : [top, [x + 0.40 * (X - x), 1.40 * h, z + 0.4 * lean], [x + 0.86 * (X - x), 0.42 * h, z + 0.86 * lean], [X, 0, z + lean]];
      else if (k === 0 && pairs > 1) J = nb === 2 ? [top, [x, 0.50 * h, z - 0.08 * h], [X, 0, z + 0.02 * h]] : [top, [x, 0.52 * h, z - 0.10 * h], [X, 0.10 * h, z], [X, 0, z + 0.13 * h]];      // a fore leg: its elbow points back
      else J = nb === 2 ? [top, [x, 0.52 * h, z + 0.10 * h], [X, 0, z - 0.04 * h]] : [top, [x, 0.56 * h, z + 0.13 * h], [X, 0.27 * h, z - 0.14 * h], [X, 0, z + 0.02 * h]];                              // a hind leg: the knee to the front, the hock to the back
      if (nb === 4) { var a1 = J[3], a0 = J[2], m = pairs > 2 ? mix(a0, a1, 0.7) : [a1[0], 0.035 * h, a1[2] - 0.07 * h]; J = [J[0], J[1], a0, m, pairs > 2 ? a1 : [a1[0], 0, a1[2] + 0.05 * h]]; }
      for (i = 0; i < nb; i++) b(nm + '_' + (i + 1), i ? nm + '_' + i : from, J[i]); b(nm + '_end', nm + '_' + nb, J[nb]);
    }
    if (odd) { var zc = 0.62 * l; for (i = 0; i < 3; i++) b('LegC1_' + (i + 1), i ? 'LegC1_' + i : names[names.length - 1], [[0, h, 0.48 * l], [0, 1.2 * h, 0.8 * l], [0, 0.4 * h, 1.0 * l]][i]); b('LegC1_end', 'LegC1_3', [0, 0, 1.05 * l + 0 * zc]); }
    var nt = o.tail == null ? 0 : Math.round(o.tail === true ? 5 : o.tail || 0), tl = o.tailLength || 0.7 * l, tu = (o.tailUp == null ? 10 : o.tailUp) * DEG; for (i = 0; i <= nt && nt; i++) b(i < nt ? 'Tail_' + (i + 1) : 'Tail_end', i ? 'Tail_' + i : names[0], [0, h * 1.0 + Math.sin(tu) * tl * i / nt, zs[0] - 0.05 * l - Math.cos(tu) * tl * i / nt]);
    if (o.head !== false) { var hl = isNum(o.head) ? o.head : 0.28 * l, kn = clamp(Math.round(o.neck || 0), 0, 8), nl = o.neckLength || (kn ? 0.35 * l : 0.06 * l), nu = (o.neckUp == null ? 45 : o.neckUp) * DEG, p0 = [0, h * 1.02, l / 2], p1 = add(p0, [0, Math.sin(nu), Math.cos(nu)], nl); if (kn) { for (i = 0; i < kn; i++) b('Head_' + (i + 1), i ? 'Head_' + i : names[names.length - 1], mix(p0, p1, i / kn)); b('Head_' + (kn + 1), 'Head_' + kn, p1); b('Head_end', 'Head_' + (kn + 1), add(p1, [0, -0.05 * hl, hl])); } else { b('Head', names[names.length - 1], p1); b('Head_end', 'Head', add(p1, [0, -0.05 * hl, hl])); } if (o.jaw) { var hd = kn ? 'Head_' + (kn + 1) : 'Head'; b('Jaw', hd, add(p1, [0, -0.12 * hl, 0.15 * hl])); b('Jaw_end', 'Jaw', add(p1, [0, -0.22 * hl, 0.9 * hl])); } }
    return B;
  }

  /* A body on wheels (js/wheels.js drives it): for every axle a wheel on a hub, on an arm that swings up and down, with a second arm above
     it and a spring with its rod between arm and body. Lengths in metres, the front axle first. */
  function wheeled(o) {
    var all = Math.max(3, Math.round(o.wheels || 4)), one = all % 2, n = (all + one) / 2, r = o.radius || 0.3, base = o.base || (n > 1 ? 2.5 * r * (n - 1) * (n > 2 ? 1 : 2) : 0), track = o.track || 4.2 * r, wide = o.wide || 0.7 * r, h = o.height || 1.9 * r, xi = (o.inner || 0.34 * track) / 2, xh = track / 2 - 0.36 * wide, B = [], i;
    function b(nm, p, at, end) { B.push({ name: nm, parent: p, p: at, end: end || null }); } b('Body', null, [0, h, 0], [0, h, Math.max(0.35 * base, 0.6 * r)]);
    for (i = 0; i < n; i++) {
      var k = 'L' + (i + 1), z = n > 1 ? base * (0.5 - i / (n - 1)) : 0, W = [track / 2, r, z]; if (one && !i) { b('HubM1', 'Body', [0, r, z], [0, h, z]); b('WheelM1', 'HubM1', [0, r, z], [wide / 2, r, z]); continue; }      // (an odd one goes in front, in the middle, in a fork)
      if (o.arms !== false) {
        var dz = (i < n / 2 ? -1 : 1) * 0.16 * r, low = [xi, 0.86 * r, z], j = [xh, 0.72 * r, z], top = [xi + 0.04 * r, 1.42 * r, z], m = mix(low, j, 0.62), t = [xi + 0.10 * r, h + 0.42 * r, z + dz]; m = [m[0], m[1] + 0.05 * r, m[2] + dz];
        b('Link' + k, 'Body', low, j); b('Hub' + k, 'Link' + k, j, W); b('Wheel' + k, 'Hub' + k, W, add(W, [wide / 2, 0, 0])); b('Top' + k, 'Body', top, [xh, 0.72 * r + 0.56 * r, z]); b('Shock' + k, 'Body', t, m); b('Rod' + k, 'Link' + k, m, t);
      } else b('Wheel' + k, 'Body', W, add(W, [wide / 2, 0, 0]));
    }
    if (o.turret) { var q = isVec(o.turret) ? o.turret : [0, h + 0.9 * r, 0.2 * base], a = 0.55 * r; b('Turret', 'Body', q, add(q, [0, a, 0])); b('Head', 'Turret', add(q, [0, a, 0]), add(q, [0, a, 0.7 * r])); }
    return B;
  }

  /* Something to sit astride: on two wheels in a line, or on none. The front wheel hangs in a fork that leans back and steers, and its lower half slides; the back
     one is on an arm. With it goes where its rider has his seat, his hands and his feet (left side; js/rider.js puts him there). */
  function cycle(o, floats) {
    var B = [], r = o.radius || 0.31, base = o.base || (floats ? 1.5 : 1.42), rake = (isNum(o.rake) ? clamp(o.rake, 0, 50) : floats ? 30 : 26) * DEG, seat = o.seat || 0.80, hb = o.bars || seat + 0.22, wide = o.wide || [0.12, 0.17], zf = base / 2, zr = -base / 2, yh = o.head || seat + 0.06, lift = floats ? isNum(o.lift) ? o.lift : 0.35 : 0;
    function b(nm, p, at, end) { B.push({ name: nm, parent: p, p: at, end: end || null }); } if (!Array.isArray(wide)) wide = [wide, 1.3 * wide];
    b('Body', null, [0, 0.76 * seat, 0], [0, 0.76 * seat, 0.35 * base]); var zh = floats ? 0.34 * base : zf - (yh - r) * Math.tan(rake), head = [0, yh, zh];
    if (!floats) {
      var axle = [0, r, zf], mid = mix(head, axle, 0.48), piv = [0, 1.25 * r, zr + 0.36 * base];
      b('Fork', 'Body', head, mid); b('Slider', 'Fork', mid, axle); b('WheelM1', 'Slider', axle, [wide[0] / 2, r, zf]); b('Swing', 'Body', piv, [0, r, zr]); b('WheelM2', 'Swing', [0, r, zr], [wide[1] / 2, r, zr]);
      var top = [0, seat - 0.14, zr + 0.34 * base], low = mix(piv, [0, r, zr], 0.42); low[1] += 0.03; b('ShockM2', 'Body', top, low); b('RodM2', 'Swing', low, top);
    } else b('Bars', 'Body', head, add(head, [0, Math.cos(rake), -Math.sin(rake)], 0.16));
    B.rider = { seat: [0, seat, isNum(o.sit) ? o.sit : -0.14 * base], bars: [o.grip || 0.33, hb, zh - (hb - yh) * Math.tan(rake) - 0.02], pegs: o.pegs || [0.21, seat - 0.47, isNum(o.sit) ? o.sit + 0.08 : -0.08 * base] }; B.hover = lift; return B;
  }

  // ------------------------------------------------------------------ the bones of a recipe
  function facesOf(r, B) { return isNum(r.faces) ? clamp(Math.round(r.faces), 300, 200000) : B.some(function (b) { return /^Wheel/.test(b.name); }) && VEHICLE.test(String(r.skeleton && r.skeleton.like || r.skeleton || '').toLowerCase()) ? 16000 : 8000; }
  function skeleton(r, P) {
    P = P || []; var B = [], at = {}, sk = r.skeleton, h = r.height, kind = null;
    if (typeof sk === 'string') sk = { like: sk }; if (sk && typeof sk === 'object') {
      var o = {}, k; for (k in sk) o[k] = sk[k]; kind = String(o.like || '').toLowerCase(); if (o.height == null && h && !VEHICLE.test(kind)) o.height = h;
      if (kind === 'person' || kind === 'human' || kind === 'humanoid') B = person(o); else if (kind === 'creature' || kind === 'animal') B = creature(o); else if (CYCLE.test(kind) || FLOATS.test(kind)) { B = cycle(o, FLOATS.test(kind)); kind = 'cycle'; } else if (VEHICLE.test(kind)) { B = wheeled(o); kind = 'vehicle'; } else P.push({ level: 'error', where: 'skeleton', say: 'There is no ready skeleton "' + o.like + '".', hint: 'Use "person", "creature", "vehicle", "motorcycle" or "hovercycle", or leave it out and give all bones in "bones".' });
      Object.keys(o).forEach(function (q) { var ok = kind === 'creature' || kind === 'animal' ? ['like', 'height', 'legs', 'length', 'width', 'stance', 'legBones', 'spine', 'tail', 'tailLength', 'tailUp', 'head', 'neck', 'neckLength', 'neckUp', 'jaw'] : kind === 'cycle' ? ['like', 'radius', 'wide', 'base', 'rake', 'seat', 'sit', 'bars', 'grip', 'head', 'pegs', 'lift'] : kind === 'vehicle' ? ['like', 'wheels', 'radius', 'wide', 'base', 'track', 'height', 'inner', 'arms', 'turret'] : ['like', 'height', 'legs', 'shoulders', 'hips', 'arms', 'neck', 'armsDown']; if (ok.indexOf(q) < 0) P.push({ level: 'warning', where: 'skeleton.' + q, say: 'That is not a measure of this skeleton; it was passed over.' + near(q, ok), hint: 'There are: ' + ok.join(', ') + '.' }); });
      if (kind === 'vehicle' && o.wheels < 3) P.push({ level: 'warning', where: 'skeleton.wheels', say: 'With fewer than three wheels it does not stand, and nothing here keeps its balance: it got three.', hint: 'Give 3 (one in front), 4, 6 or 8.' });
      if (kind !== 'vehicle' && kind !== 'cycle') ['width', 'stance'].forEach(function (q) { var v = o[q], n = Math.floor((o.legs || 4) / 2); if (Array.isArray(v) && v.length !== n) P.push({ level: 'warning', where: 'skeleton.' + q, say: v.length + ' numbers for ' + n + ' pairs of legs.', hint: 'One number for all, or one for each pair, from the front.' }); });
    }
    B.forEach(function (b, i) { at[b.name] = i; b.ready = true; });
    function put(b) { if (at[b.name] != null) { var q = B[at[b.name]]; if (b.p) q.p = b.p; if (b.end) q.end = b.end; if (b.parent != null) q.parent = b.parent; } else { at[b.name] = B.length; B.push(b); } }
    var own = r.bones && typeof r.bones === 'object' ? r.bones : {}, links = {};
    Object.keys(own).forEach(function (n) {
      var v = own[n], w = 'bones.' + n; if (Array.isArray(v)) v = { from: v[0], at: v[1], end: v[2] }; if (!v || typeof v !== 'object') return P.push({ level: 'error', where: w, say: 'A bone is [parent, [x, y, z]].', hint: '"' + n + '": ["Hips", [0, 1.1, 0]]' });
      var par = v.from === undefined ? v.parent : v.from; if (par === '' || par === undefined) par = null; var o = v.by && par != null && at[par] != null ? B[at[par]].p : [0, 0, 0];
      if (par != null && at[par] == null && own[par] === undefined) return P.push({ level: 'error', where: w, say: 'Its parent "' + par + '" is not there.' + near(String(par), Object.keys(at).concat(Object.keys(own))), hint: 'A parent is a bone given before it, or null for the first bone.' });
      if (par != null && at[par] == null) return P.push({ level: 'error', where: w, say: 'Its parent "' + par + '" comes after it.', hint: 'Give parents first.' });
      if (v.through) {      // a chain of links along a line
        if (!Array.isArray(v.through) || v.through.length < 2 || !v.through.every(isVec)) return P.push({ level: 'error', where: w + '.through', say: 'It takes two places or more, [[x, y, z], [x, y, z]].', hint: '' });
        var T = v.through.map(function (p) { return v.by === true || v.near ? add(par != null ? B[at[par]].p : [0, 0, 0], p) : p; }), n2 = clamp(Math.round(v.links || T.length - 1), 1, 40), ln = [0], i; for (i = 1; i < T.length; i++) ln.push(ln[i - 1] + len(sub(T[i], T[i - 1])));
        var along = function (s) { for (var e = 1; e < T.length; e++) if (s <= ln[e] + 1e-9) return mix(T[e - 1], T[e], ln[e] > ln[e - 1] ? (s - ln[e - 1]) / (ln[e] - ln[e - 1]) : 0); return T[T.length - 1]; };
        for (i = 0; i <= n2; i++) put({ name: i < n2 ? n + '_' + (i + 1) : n + '_end', parent: i ? n + '_' + i : par, p: along(ln[ln.length - 1] * i / n2) }); links[n] = n2; return;
      }
      var p = isVec(v.by) ? add(o, v.by) : v.at; if (!isVec(p) && at[n] == null) return P.push({ level: 'error', where: w, say: 'It has no place.', hint: 'Give [x, y, z] in metres: x to its left, y up from the ground, z to the front.' });
      put({ name: n, parent: par, p: isVec(p) ? p.slice() : null, end: isVec(v.end) ? v.end.slice() : null });
    });
    if (!B.length) { P.push({ level: 'error', where: 'bones', say: 'There are no bones.', hint: 'Give "skeleton": { "like": "person" } or "creature", or "bones".' }); return B; }
    // the other side: whatever is given for the left alone is there on the right too
    if (r.mirror !== false) B.slice().forEach(function (b) { if (sideOf(b.name) !== 1) return; var m = mirrorName(b.name); if (at[m] != null && !B[at[m]].copy) return; at[m] = at[m] == null ? B.length : at[m]; B[at[m]] = { name: m, parent: b.parent == null ? null : mirrorName(b.parent), p: [-b.p[0], b.p[1], b.p[2]], end: b.end && [-b.end[0], b.end[1], b.end[2]], copy: true, ready: b.ready }; });
    // parents before children
    var order = [], done = {}, busy = {}; function visit(b) { if (done[b.name]) return true; if (busy[b.name]) return false; busy[b.name] = true; if (b.parent != null) { var q = B[at[b.parent]]; if (!q) { P.push({ level: 'error', where: 'bones.' + b.name, say: 'Its parent "' + b.parent + '" is not there.' + near(b.parent, Object.keys(at)), hint: '' }); return false; } if (!visit(q)) return false; } done[b.name] = true; order.push(b); return true; }
    B.forEach(function (b) { if (!visit(b) && !P.some(function (q) { return q.level === 'error'; })) P.push({ level: 'error', where: 'bones.' + b.name, say: 'It hangs from itself: its parents go round in a ring.', hint: '' }); }); if (P.some(function (q) { return q.level === 'error'; })) return [];
    var roots = order.filter(function (b) { return b.parent == null; }); if (roots.length > 1) P.push({ level: 'warning', where: 'bones', say: 'There are ' + roots.length + ' bones without a parent (' + roots.map(function (b) { return b.name; }).join(', ') + '). The others were hung from ' + roots[0].name + '.', hint: 'Only the first bone has no parent.' }); roots.slice(1).forEach(function (b) { b.parent = roots[0].name; });
    B = order; at = {}; B.forEach(function (b, i) { at[b.name] = i; }); B.forEach(function (b) { b.up = b.parent; b.parent = b.parent == null ? -1 : at[b.parent]; b.kids = []; b.side = sideOf(b.name); b.role = roleOf(b.name); }); B.forEach(function (b, i) { if (b.parent >= 0) B[b.parent].kids.push(i); });
    finish(B, at); B.at = at; B.kind = kind; return B;
  }
  // where each bone ends, what belongs to the trunk, and which limb is which
  function finish(B, at) {
    B.forEach(function (b) {
      var m = LINK.exec(b.name), next = null; if (m) next = at[m[1] + '_' + (+m[2] + 1)]; if (next == null) next = at[(m ? m[1] : b.name) + '_end']; if (next == null && b.kids.length === 1) next = b.kids[0];
      if (next == null && b.kids.length) { var t = b.kids.filter(function (q) { return !B[q].side && TRUNK.test(B[q].name); }); next = t.length ? t[0] : b.role ? b.kids[0] : null; }
      if (!b.end && next != null) b.end = B[next].p.slice(); b.isEnd = /_end$/.test(b.name);
    });
    B.forEach(function (b) { if (!b.end) { var q = b.parent >= 0 ? B[b.parent] : null, d = q ? sub(b.p, q.p) : [0, 0.1, 0], l = len(d); b.end = add(b.p, l > 1e-6 ? mul(d, clamp(0.6 * l, 0.03, 0.25) / l) : [0, 0.05, 0]); } b.len = Math.max(len(sub(b.end, b.p)), 1e-4); b.d = unit(sub(b.end, b.p)); });
    B.forEach(function (b) { b.trunk = !b.side && (b.parent < 0 || TRUNK.test(b.name) && B[b.parent].trunk); });
    B.forEach(function (b, i) { if (b.trunk) return; var q = B[b.parent], m = LINK.exec(b.name), same = !q.trunk && (q.kids.filter(function (k) { return !B[k].isEnd; }).length === 1 || m && LINK.exec(q.name) && LINK.exec(q.name)[1] === m[1] || b.role && q.role && q.kids.filter(function (k) { return B[k].role; }).length === 1); b.limb = same ? q.limb : b.name; b.depth = same ? q.depth + 1 : 0; b.near = b.depth === 0 || b.depth === 1 && (q.role === 'collar' || q.len < 0.5 * b.len); });
  }

  // ------------------------------------------------------------------ parts: the shapes on the bones
  var VEHICLE = /^(vehicle|rover|car|buggy|truck|motorcycle|motorbike|bike|hovercycle|hoverbike)$/, CYCLE = /^(motorcycle|motorbike|bike)$/, FLOATS = /^(hovercycle|hoverbike)$/, TYPES = ['limb', 'chain', 'ball', 'egg', 'rod', 'path', 'box', 'ring'], COLOR = /^#[0-9a-f]{6}$/i, ALSO = { sphere: 'ball', ellipsoid: 'egg', capsule: 'limb', cone: 'limb', cylinder: 'limb', cube: 'box', torus: 'ring', tube: 'path' }, NAMED = { black: '#1c1c1c', white: '#f2f0ea', grey: '#8c8c8c', gray: '#8c8c8c', silver: '#b9bcc0', red: '#b5342c', orange: '#d9772b', yellow: '#e3bd3f', gold: '#c99a3a', green: '#4f8a4a', teal: '#2f7f7c', cyan: '#4bb3c4', blue: '#3a64a8', navy: '#26355a', purple: '#6d4a96', violet: '#7d5ab0', pink: '#dd86a0', brown: '#6e4a30', tan: '#c39b6d', beige: '#d8c8a8' };
    var PARTWORDS = ['name', 'about', 'color', 'shapes', 'like', 'over', 'bones', 'stop', 'from', 'to', 'grow', 'blend', 'soft', 'skin', 'hard', 'rough', 'metal', 'glow', 'material', 'paint', 'build', 'cell'], SHAPEWORDS = TYPES.concat(Object.keys(ALSO), ['name', 'about', 'at', 'along', 'to', 'r', 'through', 'size', 'round', 'turn', 'wide', 'span', 'color', 'cut', 'bones', 'blend', 'mirror', 'right', 'fine', 'material', 'paint']);
  function parts(r, B, Form, P, o2) {
    var out = [], byName = {}, at = B.at, names = B.map(function (b) { return b.name; }), chains = {}; names.forEach(function (n) { var m = LINK.exec(n); if (m) (chains[m[1]] = chains[m[1]] || []).push(at[n]); });
    var list = Array.isArray(r.parts) ? r.parts : r.parts && typeof r.parts === 'object' ? Object.keys(r.parts).map(function (n) { var p = r.parts[n]; if (p && !p.name) p.name = n; return p; }) : [];
    if (!list.length) { P.push({ level: 'error', where: 'parts', say: 'There are no parts, so there is nothing to see.', hint: '"parts": [{ "name": "body", "color": "#8899aa", "shapes": [{ "limb": "Spine", "r": 0.13 }] }]' }); return out; }
    function color(c, w, or) { if (c == null) return or; if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + c.slice(1).split('').map(function (x) { return x + x; }).join(''); if (COLOR.test(c)) return c.toLowerCase(); if (NAMED[String(c).toLowerCase()]) return NAMED[String(c).toLowerCase()]; P.push({ level: 'warning', where: w, say: 'The colour "' + c + '" was not understood; grey was taken.', hint: 'Write colours as "#rrggbb".' }); return or || '#9a9a9a'; }
    function isTurned(s) { return !!s && typeof s === 'object' && (s.wheel != null || s.spring != null || s.coil != null); }
    function radii(v, w, d) { if (isNum(v)) v = [v]; if (!Array.isArray(v) || !v.length || !v.every(isNum)) { P.push({ level: 'error', where: w, say: v == null ? 'It has no "r", its thickness.' : '"r" was not understood.', hint: '"r": 0.06, or "r": [0.07, 0.05] from the joint to the end' }); return null; } if (v.some(function (x) { return x <= 0; })) { v = v.map(function (x) { return Math.max(Math.abs(x), 0.002); }); P.push({ level: 'warning', where: w, say: 'A radius of nought or less was made 2 mm.', hint: 'A tip is a small radius, not 0.' }); } return v; }
    out.turned = []; list.forEach(function (p, pi) {
      var W = 'parts[' + pi + ']' + (p && p.name ? ' (' + p.name + ')' : ''); if (!p || typeof p !== 'object') return P.push({ level: 'error', where: W, say: 'A part is { "name", "color", "shapes": [...] }.', hint: '' });
      if (Array.isArray(p.shapes) && p.shapes.some(isTurned)) { p.shapes.forEach(function (s, i) { if (isTurned(s)) turnedPart(s, p, W, i); }); var p2 = {}, k2; for (k2 in p) p2[k2] = p[k2]; p2.shapes = p.shapes.filter(function (s) { return !isTurned(s); }); if (!p2.shapes.length && p.over == null && p.like == null) { if (p.material || p.paint) P.push({ level: 'note', where: W, say: 'Wheels and springs have their colours, "rough" and "metal"; nothing is painted on them.', hint: '' }); return; } p = p2; }
      ['shapes', 'over', 'like'].some(function (k) { return p[k] != null; }) || P.push({ level: 'error', where: W, say: 'It has none of "shapes", "over" and "like".', hint: '' });
      var q = { name: p.name || 'part' + (pi + 1), color: color(p.color, W, '#9a9a9a'), rough: isNum(p.rough) ? clamp(p.rough, 0, 1) : 0.85, metal: isNum(p.metal) ? clamp(p.metal, 0, 1) : 0, roughIn: isNum(p.rough) ? 1 : null, metalIn: isNum(p.metal) ? 1 : null, glow: p.glow, hard: p.skin === 'hard' || p.hard === true || p.skin == null && r.skin === 'hard', shapes: [], grow: 0, blendIn: p.blend, softIn: p.soft, where: W, h: isNum(p.cell) ? p.cell : 0 };
      if (byName[q.name]) { P.push({ level: 'warning', where: W, say: 'Two parts have this name.', hint: 'Give every part a name of its own.' }); } else byName[q.name] = q;
      strange(p, PARTWORDS, W);
      if (p.over != null) {
        var u = byName[p.over]; if (!u || u === q) return P.push({ level: 'error', where: W + '.over', say: 'There is no part "' + p.over + '" before it.' + near(String(p.over), Object.keys(byName)), hint: '"over" names a part that is given earlier; this one lies over it like cloth.' });
        q.over = u.name; q.grow = u.grow + (isNum(p.grow) ? p.grow : 0.012); var ids = bonesOf(p.bones, W + '.bones', true), stop = {}, st = p.stop || {}; Object.keys(st).forEach(function (n) { var l = bonesOf([n], W + '.stop', true); if (l) l.forEach(function (i) { stop[i] = +st[n]; }); }); var ends = ['from', 'to'].map(function (k) { var v = p[k]; if (v == null) return null; if (!Array.isArray(v) || at[v[0]] == null || !isNum(v[1])) { P.push({ level: 'error', where: W + '.' + k, say: '"' + k + '" is [bone, how far along it from 0 to 1].' + (Array.isArray(v) ? near(String(v[0]), names) : ''), hint: '"from": ["Spine", 0.1], "to": ["Spine", 0.6]' }); return null; } return v; });
        u.shapes.forEach(function (s) {
          if (s.cut) { q.shapes.push(s); return; } if (ids && ids.indexOf(s.b) < 0) return; var a = B[s.b].parent, gone = false; while (a >= 0) { if (stop[a] != null) gone = true; a = B[a].parent; } if (gone) return; var t = {}, k; for (k in s) t[k] = s[k]; t.color = q.color; t.own = false; t.mat = null; t.copied = true; if (stop[s.b] != null) slice(t, B[s.b], stop[s.b]); ends.forEach(function (v, k) { if (!v) return; var b = at[v[0]], m = B[b].side && B[s.b].side && B[s.b].side !== B[b].side ? at[mirrorName(v[0])] : b; slice(t, B[m == null ? b : m], v[1], !k); }); q.shapes.push(t);
        }); q.softIn = q.softIn == null ? u.soft : q.softIn; q.blendIn = q.blendIn == null ? u.blend : q.blendIn; if (q.hard === false && u.hard) q.hard = true; if (!q.shapes.some(function (s) { return !s.cut; }) && !(p.shapes || []).length) return P.push({ level: 'error', where: W, say: 'Nothing of "' + p.over + '" is left to lie over.', hint: 'See "bones" and "stop": they name bones that have shapes in "' + p.over + '".' });
      }
      // flesh for a ready skeleton, so that only what is special has to be written
      var own = (Array.isArray(p.shapes) ? p.shapes : p.shapes ? [p.shapes] : []), more1 = []; if (p.like != null) { more1 = flesh(B, isNum(p.build) ? clamp(p.build, 0.4, 2.5) : 1); if (!more1.length) return P.push({ level: 'error', where: W + '.like', say: 'There is no ready flesh for these bones.', hint: '"like": "skeleton" goes with "skeleton": { "like": "person" } or "creature". Otherwise give shapes.' }); var only = bonesOf(p.bones, W + '.bones', true); if (only) more1 = more1.filter(function (s) { var t = TYPES.filter(function (t) { return s[t] != null; })[0], i = at[s[t]] != null ? at[s[t]] : chains[s[t]][0]; return only.indexOf(i) >= 0; }); }
      q.shapes = q.shapes.concat(shapesOf(more1.concat(own), W, q.color, more1.length)); q.material = materialOf(p, q, W); q.paint = paintOf(p, q, W);
      var solid = q.shapes.filter(function (s) { return !s.cut; }); if (!solid.length) return; var mid = solid.map(function (s) { return s.r; }).sort(function (a, b) { return a - b; })[solid.length >> 1];
      q.blend = isNum(q.blendIn) ? Math.max(q.blendIn, 1e-4) : q.hard ? 1e-4 : clamp(0.45 * mid, 0.002, 0.08); q.soft = isNum(q.softIn) ? Math.max(q.softIn, 1e-4) : clamp(0.46 * mid, 0.004, 0.08); out.push(q);
    });
    /* Wheels and springs are turned, not modelled: tyre with its tread, rim and spokes; wire round a line from one bone to another. They come as meshes of their
       own beside the rest (Form.wheel, Form.coil), on both sides if they are given for the left. */
    function fineness() { return clamp(0.5 * facesOf(r, B) / Math.max(1, B.filter(function (b) { return /^Wheel/.test(b.name); }).length) / 5800, 0, 1); }
    function turnedPart(s, p, W, si) {
      var w = W + '.shapes[' + si + ']', all = [], sp = s.spring || s.coil, n = s.wheel || (Array.isArray(sp) ? sp[0] : sp); function two(c, or) { return color(c, w, or); }
      if (s.wheel === 'all') names.forEach(function (x) { if (/^Wheel/.test(x) && B[at[x]].side >= 0) all.push(x); }); else all.push(n);
      all.forEach(function (n) {
        if (at[n] == null) return P.push({ level: 'error', where: w, say: 'There is no bone "' + n + '".' + near(String(n), names), hint: s.wheel ? '{ "wheel": "WheelL1", "r": 0.3, "wide": 0.2 }, or "all"' : '{ "spring": ["ShockL1", "RodL1"], "r": 0.04 }' }); var sides = [n]; if (r.mirror !== false && s.mirror !== false && B[at[n]].side === 1 && at[mirrorName(n)] != null) sides.push(mirrorName(n));
        if (s.wheel != null) {
          var b0 = B[at[n]], rr = isNum(s.r) ? s.r : b0.p[1], wd = isNum(s.wide) ? s.wide : isNum(s.w) ? s.w : 0.65 * rr; if (!(rr > 0) || !(wd > 0)) return P.push({ level: 'error', where: w, say: 'A wheel needs a radius above nought.', hint: '{ "wheel": "' + n + '", "r": 0.3, "wide": 0.2 }' }); if (Math.abs(b0.d[0]) < 0.9) return P.push({ level: 'error', where: w, say: 'The bone "' + n + '" does not lie along its axle.', hint: '"at": [0.5, 0.3, 0.6], "end": [0.6, 0.3, 0.6]: from the middle of the wheel outwards.' });
          if (Math.abs(b0.p[1] - rr) > 0.02 * rr + 0.004) P.push({ level: 'warning', where: w, say: 'Its axle is ' + b0.p[1].toFixed(2) + ' above the ground and its radius ' + rr.toFixed(2) + ': it ' + (b0.p[1] > rr ? 'hangs in the air.' : 'is in the ground.'), hint: 'The height of the bone is the radius.' });
          var m = Form.wheel({ both: /M\d/.test(n), fine: fineness(), r: rr, w: wd, rim: isNum(s.rim) ? clamp(s.rim, 0.15, 0.9) : 0.58, tread: { blocks: 'blocks', offroad: 'blocks', ribs: 'ribs', road: 'ribs', plain: 'plain', slick: 'plain' }[String(s.tread || 'blocks').toLowerCase()] || 'blocks', lugs: s.lugs, spokes: isNum(s.spokes) ? clamp(Math.round(s.spokes), 0, 24) : 6 }), look = [[two(s.color || p.color, '#1b1c1e'), 0.92, 0, 'tyres'], [two(s.rimColor || s.inner, '#565b60'), isNum(s.rough) ? s.rough : 0.42, isNum(s.metal) ? s.metal : 0.85, 'rims'], ['#17181a', 0.7, 0.3, 'hubs']];
          sides.forEach(function (x) { var b = B[at[x]], sg = b.d[0] < 0 ? -1 : 1, O = look.map(function () { return { pos: [], nor: [], idx: [], j: [], w: [], col: [], map: {} }; }); for (var i = 0; i < m.idx.length; i += 3) [0, sg > 0 ? 1 : 2, sg > 0 ? 2 : 1].forEach(function (e) { var v = m.idx[i + e], q = O[m.tone[v]]; if (q.map[v] === undefined) { q.map[v] = q.pos.length / 3; q.pos.push(b.p[0] + sg * m.pos[3 * v], b.p[1] + m.pos[3 * v + 1], b.p[2] + m.pos[3 * v + 2]); q.nor.push(sg * m.nor[3 * v], m.nor[3 * v + 1], m.nor[3 * v + 2]); q.j.push(at[x], 0, 0, 0); q.w.push(1, 0, 0, 0); q.col.push(0); } q.idx.push(q.map[v]); }); O.forEach(function (q, k) { delete q.map; q.color = [look[k][0]]; q.part = { name: look[k][3], where: w, rough: look[k][1], metal: look[k][2], color: look[k][0] }; out.turned.push(q); }); });
        } else {
          var two2 = Array.isArray(sp) && sp[1] != null ? sp[1] : n.replace(/^Shock/, 'Rod'); if (at[two2] == null) return P.push({ level: 'error', where: w, say: 'A spring goes from one bone to another, and there is no "' + two2 + '".', hint: '{ "spring": ["ShockL1", "RodL1"], "r": 0.04, "wire": 0.008, "turns": 7 }' });
          sides.forEach(function (x) { var y = x === n ? two2 : mirrorName(two2); if (at[y] == null) return; var a = B[at[x]].p, c = B[at[y]].p, ax = unit(sub(c, a)), l = len(sub(c, a)), f0 = isNum(s.from) ? s.from : 0.12, t0 = isNum(s.to) ? s.to : 0.78, L2 = l * (t0 - f0), rad = isNum(s.r) ? s.r : 0.13 * l, m = Form.coil({ fine: fineness(), r: rad, wire: isNum(s.wire) ? s.wire : 0.17 * rad, l: L2, turns: isNum(s.turns) ? clamp(s.turns, 1, 40) : 7 }), q = between([0, 1, 0], ax), o = add(a, ax, f0 * l), k = m.pos.length / 3, z = { pos: [], nor: [], idx: m.idx.slice(), j: [], w: [], col: [] }, cl = two(s.color || p.color, '#b5342c'); for (var i = 0; i < k; i++) { var v = add(o, turn(q, [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]])), nn = turn(q, [m.nor[3 * i], m.nor[3 * i + 1], m.nor[3 * i + 2]]), g = clamp((f0 + (t0 - f0) * m.along[i] - f0) / (t0 - f0), 0, 1); z.pos.push(v[0], v[1], v[2]); z.nor.push(nn[0], nn[1], nn[2]); z.j.push(at[x], at[y], 0, 0); z.w.push(1 - g, g, 0, 0); z.col.push(0); } z.color = [cl]; z.part = { name: p.name || 'springs', where: w, rough: isNum(s.rough) ? s.rough : 0.38, metal: isNum(s.metal) ? s.metal : 0.5, color: cl }; out.turned.push(z); });
        }
      });
    }
    function bonesOf(l, w, both) { if (l == null) return null; if (typeof l === 'string') l = [l]; if (!Array.isArray(l)) return null; var o = []; l.forEach(function (n) { var i = at[n] != null ? [at[n]] : chains[n]; if (!i) return P.push({ level: 'error', where: w, say: 'There is no bone "' + n + '".' + near(String(n), names), hint: '' }); i.forEach(function (k) { o.push(k); if (both && r.mirror !== false && B[k].side === 1 && at[mirrorName(B[k].name)] != null) o.push(at[mirrorName(B[k].name)]); }); }); return o; }
    // words that nothing here reads: mostly slips of the pen
    function strange(x, known, w) { Object.keys(x).forEach(function (k) { if (known.indexOf(k) < 0 && x[k] !== undefined) P.push({ level: 'note', where: w, say: 'Nothing here reads "' + k + '".' + near(k, known), hint: '' }); }); }
    function shapesOf(list, W, def, skip) {
      var out = []; list.forEach(function (s, si) { si -= skip || 0;
        var w = W + '.shapes[' + si + ']'; if (s && typeof s === 'object') Object.keys(ALSO).forEach(function (k) { if (s[k] != null && s[ALSO[k]] == null) { s[ALSO[k]] = s[k]; delete s[k]; } }); var type = s && typeof s === 'object' && TYPES.filter(function (t) { return s[t] != null; })[0]; if (!type) return P.push({ level: 'error', where: w, say: 'It has no kind.' + (s && typeof s === 'object' ? near(Object.keys(s)[0] || '', TYPES) : ''), hint: 'A shape begins with its kind and its bone: { "limb": "LeftArm", "r": [0.05, 0.04] }. Kinds: ' + TYPES.join(', ') + '.' });
        var n = s[type], ids = type === 'chain' ? chains[n] || (at[n] != null ? [at[n]] : null) : at[n] != null ? [at[n]] : null; if (!ids && type === 'limb' && chains[n]) { ids = chains[n]; type = 'chain'; }
        if (!ids) return P.push({ level: 'error', where: w, say: 'There is no bone "' + n + '".' + near(String(n), names.concat(Object.keys(chains))), hint: type === 'chain' ? 'A chain is named without its numbers: "Tail" for Tail_1, Tail_2 ...' : '' });
        ids = ids.filter(function (i) { return !B[i].isEnd; }); var one = lay(type, s, ids, w), col = color(s.color, w, def), more = s.bones && bonesOf(s.bones, w + '.bones', false), mat = materialOf(s, {}, w); if (!one) return;
        one.forEach(function (x) { x.color = col; x.own = s.color != null && s.paint !== true; x.mat = mat; x.cut = !!s.cut; x.soft = s.cut && isNum(s.blend) ? s.blend : 0; x.apart = s.blend === 0 || s.blend === false; if (more) x.bs = more; out.push(x); });
        if (si >= 0) strange(s, SHAPEWORDS, w);
        // its other side
        var side = B[ids[0]].side, m = s.mirror == null ? r.mirror !== false && side === 1 && (!s.right) : !!s.mirror; if (!m || type === 'chain' && side && s.mirror === false) return;
        one.forEach(function (x) { var y = flip(x), nb = side ? at[mirrorName(B[x.b].name)] : x.b; if (nb == null) return; y.b = nb; if (more) y.bs = more.map(function (i) { var t = at[mirrorName(B[i].name)]; return t == null ? i : t; }); y.color = x.color; y.own = x.own; y.mat = x.mat; y.cut = x.cut; y.soft = x.soft; y.apart = x.apart; out.push(y); });
      });
      return out;
    }
    // what it is made of, and what is painted on it (js/paint.js)
    function materialOf(p, q, W) {
      var m = p.material; if (m == null) return null; if (typeof m === 'string') m = { of: m }; var all = o2.paint ? Object.keys(o2.paint.MATERIALS) : null, n = String(m.of || m.like || '').toLowerCase(); n = { knit: 'wool', knitted: 'wool', fabric: 'cloth', linen: 'cloth', cotton: 'cloth', canvas: 'cloth', denim: 'cloth', hair: 'fur', ceramic: 'clay', pottery: 'clay', plastic: 'plain', rubber: 'plain', rock: 'stone', steel: 'metal', iron: 'metal', copper: 'metal', brass: 'metal', gold: 'metal', rusty: 'rust', planks: 'wood', scale: 'scales', feather: 'feathers' }[n] || n;
      if (all && all.indexOf(n) < 0) { P.push({ level: 'warning', where: W + '.material', say: 'There is no material "' + (m.of || m.like) + '"; it was left plain.' + near(n, all), hint: 'There are: ' + all.join(', ') + '.' }); return null; } q.asks = true; return { of: n, size: isNum(m.size) && m.size > 0 ? m.size : null, much: isNum(m.much) ? clamp(m.much, 0, 3) : null, rough: isNum(m.rough) ? clamp(m.rough, 0, 1) : null };
    }
    function paintOf(p, q, W) {
      var l = p.paint; if (l == null) return null; if (!Array.isArray(l)) l = [l]; var KIND = o2.paint ? o2.paint.LAYERS : {}, names2 = Object.keys(KIND), AS = { tartan: 'checks', plaid: 'checks', check: 'checks', stripe: 'stripes', bands: 'stripes', dot: 'dots', patches: 'spots', stains: 'spots', gradient: 'fade', text: 'letters', shape: 'mark', shapes: 'mark', worn: 'wear', edges: 'wear', mud: 'dirt' }, out = []; if (l.length) q.asks = true; if (!o2.paint) return null;
      l.forEach(function (x, i) {
        var w = W + '.paint[' + i + ']'; if (!x || typeof x !== 'object') return P.push({ level: 'error', where: w, say: 'A layer of paint is { "stripes": "#rrggbb", "every": 0.05 } and the like.', hint: '' }); if (!('text' in x && 'letters' in x)) Object.keys(AS).forEach(function (k) { if (x[k] != null && x[AS[k]] == null) { x[AS[k]] = x[k]; } });
        var kind = names2.filter(function (k) { return x[k] != null; })[0], L = {}; if (!kind && TYPES.concat(Object.keys(ALSO)).some(function (t) { return x[t] != null; })) { kind = 'mark'; var y = {}, z; for (z in x) if (['soft', 'raise', 'rough', 'metal', 'glow', 'on', 'in', 'face', 'deep'].indexOf(z) < 0) y[z] = x[z]; x = { mark: [y], color: x.color, soft: x.soft, raise: x.raise, rough: x.rough, metal: x.metal, glow: x.glow, on: x.on, 'in': x.in, face: x.face, deep: x.deep }; }
        if (!kind) return P.push({ level: 'error', where: w, say: 'It has no kind.' + near(Object.keys(x)[0] || '', names2), hint: 'There are: ' + names2.join(', ') + '; or a shape, { "egg": "Head", "at": [...], "r": [...], "color": "#rrggbb" }, whose place is painted.' });
        strange(x, [kind, 'color', 'on', 'in', 'about', 'name'].concat(KIND[kind] || [], Object.keys(AS).filter(function (k) { return AS[k] === kind; })), w);
        L.kind = kind; L.where = w; L.color = color(kind === 'mark' || kind === 'letters' || typeof x[kind] !== 'string' ? x.color : x[kind], w, '#2a2a2a'); if (x.on != null) L.on = bonesOf(x.on, w + '.on', true); if (x.in != null) { L.within = shapesOf(Array.isArray(x.in) ? x.in : [x.in], w + '.in', '#000000'); if (!L.within.length) return; }
        function num(v, d, a, b) { return isNum(v) ? clamp(v, a, b) : d; } var t = B.legLen ? Math.max(0.5, B.legLen / 0.93) : 1;
        if (kind === 'stripes') { L.every = num(x.every, 0.07 * t, 0.002, 10); L.wide = num(x.wide, 0.5, 0.02, 0.98); L.way = /along|length/.test(x.way || '') ? 'along' : /up|level/.test(x.way || '') ? 'up' : 'round'; L.at = num(x.at, 0, -10, 10); L.wild = num(x.wild, 0, 0, 2); }
        else if (kind === 'checks') { L.every = num(x.every, 0.05 * t, 0.002, 10); L.second = x.second ? color(x.second, w, '#e8e0d0') : null; }
        else if (kind === 'dots') { L.every = num(x.every, 0.06 * t, 0.002, 10); L.r = num(x.r, 0.25 * L.every, 0.0005, 5); }
        else if (kind === 'spots') { L.size = num(x.size, 0.08 * t, 0.003, 10); L.much = num(x.much, 0.4, 0, 1); }
        else if (kind === 'fade') { L.much = num(x.much, 1, 0, 1); if (x.from != null || x.to != null) { var e = ['from', 'to'].map(function (k) { var v = x[k]; if (typeof v === 'string') v = [v, k === 'to' ? 1 : 0]; if (Array.isArray(v) && at[v[0]] != null) { var b = B[at[v[0]]]; return mix(b.p, b.end, isNum(v[1]) ? v[1] : 0); } return null; }); if (!e[0] || !e[1]) return P.push({ level: 'error', where: w, say: '"from" and "to" are [bone, how far along it from 0 to 1].', hint: '{ "fade": "#442211", "from": ["LeftLeg", 0], "to": ["LeftLeg", 1] }' }); L.a = e[0]; L.b = e[1]; } else L.side = { down: 'down', below: 'down', belly: 'down', under: 'down', up: 'up', top: 'up', above: 'up', back: 'back', front: 'front', sides: 'sides', side: 'sides' }[String(x.side || 'down').toLowerCase()] || 'down'; }
        else if (kind === 'mark') { L.shapes = shapesOf(Array.isArray(x.mark) ? x.mark : [x.mark], w, '#000000'); if (!L.shapes.length) return; L.soft = num(x.soft, 0, 0, 1); L.face = { front: 'front', back: 'back', left: 'left', right: 'right', up: 'up', top: 'up', down: 'down', below: 'down' }[x.face] || null; L.deep = num(x.deep, 0.05 * t, 0.001, 10); L.raise = num(x.raise, 0, -0.05, 0.05); L.rough = isNum(x.rough) ? clamp(x.rough, 0, 1) : null; L.metal = isNum(x.metal) ? clamp(x.metal, 0, 1) : null; L.glow = x.glow === true ? 1 : num(x.glow, 0, 0, 1); }
        else if (kind === 'letters') { L.text = String(x.letters).toUpperCase().slice(0, 40); var bn = x.bone || (Array.isArray(x.on) ? x.on[0] : x.on); if (at[bn] == null) return P.push({ level: 'error', where: w, say: 'It does not say where: "bone" is the bone it sits on.' + (bn ? near(String(bn), names) : ''), hint: '{ "letters": "07", "bone": "Spine2", "at": [0, 0.05, 0], "size": 0.12, "face": "back", "color": "#ffffff" }' }); L.o = add(B[at[bn]].p, isVec(x.at) ? x.at : [0, 0, 0]); L.size = num(x.size, 0.1 * t, 0.004, 10); L.face = { back: 'back', left: 'left', right: 'right' }[x.face] || 'front'; L.on = x.bone && x.on != null ? L.on : null; }
        else if (kind === 'wear') L.much = num(x.much, 0.6, 0, 1); else if (kind === 'dirt') { L.much = num(x.much, 0.6, 0, 1); L.up = num(x.up, 0, 0, 10); } out.push(L);
      }); return out.length ? out : null;
    }
    /* The plain flesh of the ready skeletons, as shapes like any others. b: how heavy */
    function flesh(B, b) {
      var o = [], l = Math.pow(b, 0.7), H = B.at, q = function (x) { return Math.round(x * 1e4) / 1e4; };
      if (B.kind === 'creature' || B.kind === 'animal') {
        var h = B.legLen || 0.7, n = B.legs.length, w = B.legs.reduce(function (s, x) { return Math.max(s, 2 * Math.abs(B[x.root].p[0])); }, 0) || 0.3 * h, tr = B.filter(function (x) { return x.trunk && !/^(head|neck)/i.test(x.name); }), k = n > 4 ? 0.55 : 1, fat = (n > 4 ? 0.44 : 0.56) * w * b, hd = B.filter(function (x) { return /^head/i.test(x.name) && !x.isEnd; }), sk = hd[hd.length - 1];
        tr.forEach(function (x, i) { o.push({ limb: x.name, r: [q(fat * (0.92 + 0.16 * i / Math.max(1, tr.length - 1))), q(fat * (0.92 + 0.16 * (i + 1) / Math.max(1, tr.length - 1)))] }); }); if (tr.length > 1 && n < 5) o.push({ egg: tr[tr.length - 1].name, along: 0.4, at: [0, q(-0.18 * fat), 0], r: [q(1.05 * fat), q(1.30 * fat), q(1.35 * fat)] });
        B.legs.forEach(function (x) { if (x.side < 0 && r.mirror !== false) return; x.bones.forEach(function (i, e) { var t = [[0.150, 0.088], [0.082, 0.056], [0.054, 0.046], [0.046, 0.040]][Math.min(e, 3)]; o.push({ limb: B[i].name, r: [q(t[0] * h * k * l), q(t[1] * h * k * l)], mirror: x.side > 0 }); }); });
        var nl = hd.slice(0, -1).reduce(function (s, x) { return s + x.len; }, 0), na = Math.min(0.80 * fat, 0.42 * nl), nb = sk ? Math.min(0.26 * sk.len * l, na) : na, nk = hd.length - 1; hd.slice(0, -1).forEach(function (x, i) { o.push({ limb: x.name, r: [q(na + (nb - na) * Math.sqrt(i / nk)), q(na + (nb - na) * Math.sqrt((i + 1) / nk))] }); }); if (sk) { var hl = sk.len; o.push({ egg: sk.name, along: 0.22, r: [q(0.27 * hl * l), q(0.27 * hl * l), q(0.34 * hl)] }, { rod: sk.name, at: [0, 0, q(0.35 * hl)], to: [0, q(-0.06 * hl), q(0.88 * hl)], r: [q(0.19 * hl * l), q(0.12 * hl * l)] }); } if (H.Jaw != null) o.push({ limb: 'Jaw', r: [q(0.10 * (sk ? sk.len : 0.3) * l), q(0.075 * (sk ? sk.len : 0.3) * l)] }); if (H.Tail_1 != null) o.push({ chain: 'Tail', r: [q(0.34 * fat), q(0.26 * fat), q(0.08 * fat)] }); return o;
      }
      if (B.kind !== 'person' && B.kind !== 'human' && B.kind !== 'humanoid') return o; var s = Math.max(0.3, (B[H.Head].end[1])) / 1.78; function m(v, f) { return v.map(function (x) { return q(x * s * f); }); }
      o.push({ egg: 'Hips', at: m([0, -0.02, 0], 1), r: [q(0.150 * s * b), q(0.10 * s), q(0.110 * s * b)] }, { limb: 'Spine', r: q(0.116 * s * b), wide: 1.18 }, { egg: 'Spine1', at: m([0, 0.05, 0.005], 1), r: [q(0.150 * s * b), q(0.13 * s), q(0.110 * s * b)] }, { egg: 'Spine2', at: m([0, 0.045, 0], 1), r: [q(0.165 * s * b), q(0.12 * s), q(0.112 * s * b)] }, { limb: 'Neck', r: m([0.062, 0.052], l) }, { limb: 'LeftShoulder', r: m([0.050, 0.056], l) }, { limb: 'LeftArm', r: m([0.056, 0.050, 0.043], l) }, { limb: 'LeftForeArm', r: m([0.043, 0.044, 0.030], l) }, { limb: 'LeftUpLeg', r: m([0.088, 0.074, 0.058], l) }, { limb: 'LeftLeg', r: m([0.057, 0.058, 0.040], l) },
        { limb: 'LeftFoot', at: m([0, 0.020, 0], 1), r: m([0.042, 0.040], 1) }, { limb: 'LeftToeBase', at: m([0, 0.018, 0], 1), r: m([0.040, 0.032], 1) }, { rod: 'LeftFoot', at: m([0, -0.045, -0.02], 1), to: m([0, -0.045, 0.05], 1), r: m([0.036, 0.038], 1) });
      var hb = B[H.LeftHand], a = Math.atan2(hb.d[1], hb.d[0]) / DEG; o.push({ egg: 'LeftHand', along: 0.40, r: m([0.064, 0.022, 0.040], 1), turn: [0, 0, q(a)] }, { egg: 'LeftHand', along: 0.80, r: m([0.042, 0.015, 0.034], 1), turn: [0, 0, q(a)] }, { rod: 'LeftHand', along: 0.12, at: m([0, -0.004, 0.018], 1), to: m([0.045 * hb.d[0], 0.045 * hb.d[1] - 0.010, 0.056], 1), r: m([0.015, 0.011], 1) });
      o.push({ egg: 'Head', at: m([0, 0.107, -0.006], 1), r: m([0.076, 0.096, 0.094], 1) }, { egg: 'Head', at: m([0, 0.055, 0.024], 1), r: m([0.058, 0.066, 0.064], 1) }, { rod: 'Head', at: m([0, 0.088, 0.082], 1), to: m([0, 0.062, 0.098], 1), r: m([0.007, 0.0105], 1) }, { egg: 'Head', at: m([0.077, 0.074, -0.006], 1), r: m([0.011, 0.029, 0.018], 1), mirror: true }); return o;
    }
    // a slice through a bone at right angles: what is beyond it is taken away
    function slice(s, b, t, front) { var f = s.f, c = mix(b.p, b.end, t), d = front ? mul(b.d, -1) : b.d; s.f = function (x, y, z) { var a = f(x, y, z), e = (x - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2]; return a > e ? a : e; }; }
    function flip(s) { var f = s.f; return { r: s.r, fine: s.fine, lo: [-s.hi[0], s.lo[1], s.lo[2]], hi: [-s.lo[0], s.hi[1], s.hi[2]], f: function (x, y, z) { return f(-x, y, z); } }; }
    function lay(type, s, ids, w) {
      var b = B[ids[0]], S = Form.shape, o = [], T = isVec(s.turn) ? qmul(about([0, 0, 1], s.turn[2] * DEG), qmul(about([1, 0, 0], s.turn[0] * DEG), about([0, 1, 0], s.turn[1] * DEG))) : null, c = add(mix(b.p, b.end, isNum(s.along) ? s.along : 0), isVec(s.at) ? s.at : [0, 0, 0]), rr, i;
      if (s.at != null && !isVec(s.at)) { P.push({ level: 'error', where: w + '.at', say: '"at" is [x, y, z], metres from the joint.', hint: '' }); return null; }
      function wide(d) { if (!isNum(s.wide) || s.wide === 1) return null; var x = Math.abs(d[0]) < 0.75 ? [1, 0, 0] : [0, 0, 1]; return { d: unit(off(x, d)), k: s.wide }; }
      function row(p, rad) { // cones along a line, the radii spread evenly over its length
        var ln = [0], k; for (k = 1; k < p.length; k++) ln.push(ln[k - 1] + len(sub(p[k], p[k - 1]))); var all = ln[ln.length - 1] || 1, at2 = {}; ln.forEach(function (x) { at2[(x / all).toFixed(5)] = 1; }); rad.forEach(function (x, k) { at2[(rad.length > 1 ? k / (rad.length - 1) : 0).toFixed(5)] = 1; });
        function R(t) { if (rad.length === 1) return rad[0]; var x = clamp(t, 0, 1) * (rad.length - 1), k = Math.min(Math.floor(x), rad.length - 2); return rad[k] + (rad[k + 1] - rad[k]) * (x - k); }
        var ts = Object.keys(at2).map(Number).sort(function (a, b) { return a - b; }), pt = function (t) { var x = t * all; for (var e = 1; e < p.length; e++) if (x <= ln[e] + 1e-6) return [mix(p[e - 1], p[e], ln[e] > ln[e - 1] ? clamp((x - ln[e - 1]) / (ln[e] - ln[e - 1]), 0, 1) : 0), e - 1]; return [p[p.length - 1], p.length - 2]; };
        for (k = 1; k < ts.length; k++) { if (ts[k] - ts[k - 1] < 1e-4) continue; var a = pt(ts[k - 1]), z = pt(ts[k]), d = unit(sub(z[0], a[0])), x = S.cone(a[0], R(ts[k - 1]), z[0], R(ts[k]), wide(d)); x.seg = pt(0.5 * (ts[k] + ts[k - 1]))[1]; o.push(x); }
      }
      if (type === 'limb') { if (!(rr = radii(s.r, w))) return null; var sp = Array.isArray(s.span) && s.span.length === 2 ? s.span : [0, 1]; row([add(mix(b.p, b.end, sp[0]), isVec(s.at) ? s.at : [0, 0, 0]), add(mix(b.p, b.end, sp[1]), isVec(s.at) ? s.at : [0, 0, 0])], rr); o.forEach(function (x) { x.b = ids[0]; }); }
      else if (type === 'chain') { if (!(rr = radii(s.r, w))) return null; var pts = ids.map(function (k) { return add(B[k].p, isVec(s.at) ? s.at : [0, 0, 0]); }).concat([add(B[ids[ids.length - 1]].end, isVec(s.at) ? s.at : [0, 0, 0])]); row(pts, rr); o.forEach(function (x) { x.b = ids[x.seg]; }); }
      else if (type === 'ball') { if (!(rr = radii(s.r, w))) return null; o.push(rr.length === 3 ? S.egg(c, rr, T) : S.egg(c, [rr[0], rr[0], rr[0]], null)); }
      else if (type === 'egg') { if (!(rr = radii(s.r, w))) return null; if (rr.length !== 3) { P.push({ level: rr.length === 1 ? 'note' : 'error', where: w, say: 'An egg takes three radii: across, up, and front to back.', hint: '"r": [0.09, 0.12, 0.10]' }); if (rr.length !== 1) return null; rr = [rr[0], rr[0], rr[0]]; } o.push(S.egg(c, rr, T)); }
      else if (type === 'rod' || type === 'path') { var th = type === 'rod' ? [isVec(s.at) ? s.at : [0, 0, 0], s.to] : s.through; if (!Array.isArray(th) || th.length < 2 || !th.every(isVec)) { P.push({ level: 'error', where: w, say: type === 'rod' ? 'A rod goes from "at" to "to", both [x, y, z] from the joint.' : 'A path goes "through" two places or more, each [x, y, z] from the joint.', hint: '' }); return null; } if (!(rr = radii(s.r, w))) return null; var o0 = mix(b.p, b.end, isNum(s.along) ? s.along : 0); row(th.map(function (v) { return add(o0, type === 'path' && isVec(s.at) ? add(v, s.at) : v); }), rr); }
      else if (type === 'box') { if (!isVec(s.size) || s.size.some(function (x) { return x <= 0; })) { P.push({ level: 'error', where: w, say: 'A box takes "size": [width, height, depth], whole lengths in metres.', hint: '' }); return null; } var hs = mul(s.size, 0.5), mn = Math.min(hs[0], hs[1], hs[2]); o.push(S.box(c, hs, clamp(isNum(s.round) ? s.round : 0.25 * mn, 0.0005, 0.98 * mn), T)); }
      else if (type === 'ring') { if (!(rr = radii(s.r, w))) return null; if (rr.length !== 2) { P.push({ level: 'error', where: w, say: 'A ring takes "r": [radius of the ring, thickness of its rim].', hint: '' }); return null; } o.push(S.ring(c, rr[0], rr[1], T)); }
      o.forEach(function (x) { if (x.b == null) x.b = ids[0]; }); return o;
    }
    return out;
  }

  // ------------------------------------------------------------------ values that change through a clip
  // slopes that never overshoot what is written, so a foot said to be on the ground is not under it between two keys (Fritsch and Butland)
  function curve(keys, loop) {
    var n = keys.length, T = keys.map(function (k) { return k[0]; }), V = keys.map(function (k) { return k[1]; }), hit = keys.map(function (k) { return k[2] === 'hit'; }), D = V[0].length, m0 = [], m1 = [], i, d;
    if (n === 1) return function () { return V[0]; };
    function gap(i) { return i < n - 1 ? T[i + 1] - T[i] : loop ? 1 - T[n - 1] + T[0] : 0; } function rise(i, d) { var j = (i + 1) % n, g = gap(i); return g > 1e-9 ? (V[j][d] - V[i][d]) / g : 0; }
    for (i = 0; i < n; i++) { m0[i] = []; m1[i] = []; for (d = 0; d < D; d++) { var a = i || loop ? rise((i - 1 + n) % n, d) : 0, b = i < n - 1 || loop ? rise(i, d) : 0, ga = i || loop ? gap((i - 1 + n) % n) : 0, gb = gap(i), s = 0; if (a * b > 0) { var w1 = 2 * gb + ga, w2 = gb + 2 * ga; s = (w1 + w2) / (w1 / a + w2 / b); } m0[i][d] = hit[i] ? 2.2 * a : s; m1[i][d] = hit[i] ? 0 : s; } }      // m0: coming in, m1: going out
    return function (t) {
      if (loop) t = frac(t); else t = clamp(t, 0, 1); var i, u; if (t < T[0] || t >= T[n - 1]) { if (!loop) return t < T[0] ? V[0] : V[n - 1]; i = n - 1; } else { i = 0; while (i < n - 2 && t >= T[i + 1]) i++; }
      var j = (i + 1) % n, g = gap(i); if (g < 1e-9) return V[j]; u = (t < T[i] ? t + 1 - T[i] : t - T[i]) / g; var u2 = u * u, u3 = u2 * u, o = []; for (var d = 0; d < D; d++) o.push((2 * u3 - 3 * u2 + 1) * V[i][d] + (u3 - 2 * u2 + u) * g * m1[i][d] + (3 * u2 - 2 * u3) * V[j][d] + (u3 - u2) * g * m0[j][d]); return o;
    };
  }
  var WAY = { up: [0, 1, 0], down: [0, -1, 0], forward: [0, 0, 1], front: [0, 0, 1], back: [0, 0, -1], backward: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0] };
  var TURNS = { swing: 'swing', lean: 'swing', nod: 'swing', forward: 'swing', side: 'side', tilt: 'side', out: 'side', spread: 'side', twist: 'twist', turn: 'twist', yaw: 'twist', roll: 'side', pitch: 'swing', bend: 'bend', curl: 'bend', rot: 'rot', point: 'point', move: 'move', size: 'size', step: 'step', heel: 'heel', reach: 'reach', elbow: 'elbow', knee: 'knee', drive: 'drive', wheel: 'drive' };
  var VEC = { rot: 1, point: 1, move: 1, size: 1, step: 1, reach: 1, elbow: 1, knee: 1 };

  function clipOf(name, c, B, P, r) {
    var W = 'clips.' + name, at = B.at, names = B.map(function (b) { return b.name; }), loop = c.loop !== false, secs = isNum(c.seconds) && c.seconds > 0.05 ? c.seconds : 1, ch = {}, chains = {}, legs = B.legs, arms = B.arms, limbs = {}, i;
    if (!isNum(c.seconds)) P.push({ level: 'note', where: W, say: 'It has no length; one second was taken.', hint: '"seconds": 1.2' });
    names.forEach(function (n) { var m = LINK.exec(n); if (m && !/^(Head|Neck|Spine)$/.test(m[1])) (chains[m[1]] = chains[m[1]] || []).push(at[n]); }); legs.forEach(function (l) { limbs[l.key] = l; }); arms.forEach(function (a) { limbs[a.key] = a; });
    var CLIP = ['seconds', 'loop', 'poses', 'moves', 'steps', 'feet', 'arms', 'trail', 'speed', 'fps', 'about']; Object.keys(c).forEach(function (k) { if (CLIP.indexOf(k) < 0) { if (at[k] != null || chains[k] || limbs[k]) { (c.moves = c.moves || {})[k] = c[k]; } else P.push({ level: 'warning', where: W + '.' + k, say: 'It was passed over: no such setting and no such bone.' + near(k, CLIP.concat(names)), hint: '' }); } });
    function vecOf(kind, v, bone, w) {      // one value: a number list
      if (kind === 'reach') { if (v === null || v === 'rest' || v === 'free') return { free: true }; if (typeof v === 'string' && at[v] != null) return { ref: at[v], v: [0, 0, 0] }; if (Array.isArray(v) && typeof v[0] === 'string') { if (at[v[0]] == null) { P.push({ level: 'error', where: w, say: 'There is no bone "' + v[0] + '".' + near(v[0], names), hint: '' }); return null; } return { ref: at[v[0]], v: [v[1] || 0, v[2] || 0, v[3] || 0] }; } }
      if (kind === 'point' && (v === null || v === 'rest' || v === 'free')) return { free: true };
      if ((kind === 'point' || kind === 'elbow' || kind === 'knee') && typeof v === 'string') { var o = [0, 0, 0], ok = true; v.toLowerCase().split(/[\s+,]+/).filter(Boolean).forEach(function (q) { var s = B[bone].side || 1, d = q === 'out' ? [s, 0, 0] : q === 'in' ? [-s, 0, 0] : WAY[q]; if (!d) ok = false; else o = add(o, d); }); if (ok && len(o) > 0.1) return unit(o); P.push({ level: 'error', where: w, say: 'The way "' + v + '" was not understood.', hint: 'Use up, down, forward, back, left, right, out, in, or two together: "up+forward"; or [x, y, z].' }); return null; }
      if (kind === 'size' && isNum(v)) return [v, v, v]; if (VEC[kind]) { if (isVec(v)) return kind === 'point' || kind === 'elbow' || kind === 'knee' ? unit(v) : v.slice(); P.push({ level: 'error', where: w, say: '"' + kind + '" takes [x, y, z].', hint: '' }); return null; }
      if (isNum(v)) return [v]; P.push({ level: 'error', where: w, say: '"' + kind + '" takes a number of degrees.', hint: '' }); return null;
    }
    function valueOf(kind, v, bone, w) {      // a value, or keys, or a wave: { f(t) } or { keys } for places to reach
      var one = function (x, u) { return vecOf(kind, x, bone, u || w); };
      // round and round: a wheel, a brush, a propeller
      if (v && typeof v === 'object' && !Array.isArray(v) && v.spin != null) {
        if (!isNum(v.spin) || VEC[kind] || kind === 'reach') { P.push({ level: 'error', where: w, say: '"spin" is a number of whole turns, for "turn", "lean" or "side".', hint: '{ "turn": { "spin": 2 } }' }); return null; } var rounds = v.spin; if (loop && Math.abs(rounds - Math.round(rounds)) > 1e-6) { rounds = Math.round(rounds) || 1; P.push({ level: 'warning', where: w, say: 'A loop holds whole turns only: ' + v.spin + ' was made ' + rounds + '.', hint: '' }); }
        return { f: function (t) { return [360 * rounds * t + (isNum(v.at) ? v.at : 0)]; }, rounds: rounds };
      }
      // a wheel on the ground: it turns forwards, and as far as the way it goes asks for
      if (kind === 'drive') {
        var bn = B[bone], r0 = bn.p[1], ground = (isNum(c.speed) ? c.speed : c.steps && isNum(c.steps.stride) ? c.steps.stride / secs : 0) * secs, all = ground / (2 * PI * Math.max(r0, 1e-3)), goes = v === true ? all : v, to = axleOf(bn);
        if (v !== true && !isNum(v)) { P.push({ level: 'error', where: w, say: '"drive" is true, or a number of whole turns forwards.', hint: '"' + bn.name + '": { "drive": true }' }); return null; }
        if (!to) { P.push({ level: 'error', where: w, say: 'A wheel needs a bone that lies along its axle, from the middle of the wheel outwards. This one points elsewhere.', hint: '"at": [0.24, 0.12, 0.2], "end": [0.30, 0.12, 0.2]' }); return null; }
        if (v === true && !ground) { P.push({ level: 'warning', where: w, say: 'How far the wheel turns follows from the speed of the clip, and there is none. One turn was taken.', hint: '"speed": ' + (2 * PI * r0 / secs).toFixed(2) }); goes = all = 1; }
        if (loop) { var whole = Math.round(goes) || (goes < 0 ? -1 : 1); if (v !== true && Math.abs(whole - goes) > 1e-6) P.push({ level: 'warning', where: w, say: 'A loop holds whole turns only: ' + v + ' was made ' + whole + '.', hint: '' }); goes = whole; }
        if (ground && Math.abs(goes - all) > 0.08 * Math.abs(all)) P.push({ level: 'warning', where: w, say: 'The wheel slides: on a radius of ' + r0.toFixed(2) + ' (the height of its axle) ' + Math.abs(goes) + (Math.abs(goes) === 1 ? ' turn is ' : ' turns are ') + (2 * PI * r0 * goes).toFixed(2) + ' m, and the clip goes ' + ground.toFixed(2) + ' m.', hint: '"speed": ' + (2 * PI * r0 * goes / secs).toFixed(2) });
        return { f: function (t) { return [360 * goes * to * t]; }, rounds: goes * to, rolls: true };
      }
      // a hand that goes to and fro about a place: the places on the way
      if (kind === 'reach' && v && typeof v === 'object' && !Array.isArray(v) && v.wave != null) {
        if (!isVec(v.wave) || !Array.isArray(v.mid)) { P.push({ level: 'error', where: w, say: 'A hand that waves needs how far, "wave": [x, y, z], and about which place, "mid": [x, y, z] or ["Head", x, y, z].', hint: '{ "reach": { "wave": [0.1, 0, 0], "times": 2, "mid": [0.42, 1.72, 0.12] } }' }); return null; }
        var many = Math.max(1, Math.round(v.times || 1)), said = v.mid.slice(), first = said.length - 3, way = []; for (var qi = 0; qi < 8 * many + (loop ? 0 : 1); qi++) { var ct = Math.cos(2 * PI * (qi / 8 - many * (v.at || 0))); way.push([qi / (8 * many), said.slice(0, first).concat([0, 1, 2].map(function (e) { return said[first + e] + v.wave[e] * ct; }))]); } v = way;
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && v.wave != null) {
        var A = one(v.wave), M0 = v.mid == null ? null : one(v.mid), nT = isNum(v.times) ? v.times : 1, pk = isNum(v.at) ? v.at : 0; if (!A) return null; if (loop && Math.abs(nT - Math.round(nT)) > 1e-6) { P.push({ level: 'warning', where: w, say: 'A loop holds whole waves only: ' + nT + ' was made ' + Math.max(1, Math.round(nT)) + '.', hint: '' }); nT = Math.max(1, Math.round(nT)); }
        return { f: function (t) { var c = Math.cos(2 * PI * nT * (t - pk)); return A.map(function (a, i) { return (M0 ? M0[i] || 0 : 0) + a * c; }); }, delay: v.delay || 0 };
      }
      var keys = null, dl = 0; if (v && typeof v === 'object' && !Array.isArray(v) && v.keys) { dl = v.delay || 0; v = v.keys; } if (Array.isArray(v) && v.length && Array.isArray(v[0]) && isNum(v[0][0])) keys = v; else if (v && typeof v === 'object' && !Array.isArray(v)) keys = Object.keys(v).filter(function (k) { return isFinite(+k); }).map(function (k) { return [+k, v[k]]; });
      if (!keys) { var x = one(v); return x ? { keys: [[0, x]], f: kind === 'point' ? ways([[0, x]]) : x.length ? function () { return x; } : null } : null; }
      if (keys.some(function (k) { return k[0] < -1e-6 || k[0] > 1 + 1e-6; })) { P.push({ level: 'warning', where: w, say: 'Times go from 0 (the start) to 1 (the end); some are outside.', hint: loop ? 'They were wrapped round.' : 'They were put at the ends.' }); }
      keys = keys.map(function (k) { return [k[0] >= 0 && k[0] <= 1 ? k[0] : loop ? frac(k[0]) : clamp(k[0], 0, 1), one(k[1], w + ' at ' + k[0]), k[2]]; }).filter(function (k) { return k[1]; }).sort(function (a, b) { return a[0] - b[0]; }); if (!keys.length) return null;
      if (loop && keys[keys.length - 1][0] > 1 - 1e-6) { var z = keys.pop(); if (!keys.length || keys[0][0] > 1e-6) keys.unshift([0, z[1], z[2]]); else if (z[1].length && keys[0][1].length && z[1].some(function (x, i) { return Math.abs(x - keys[0][1][i]) > 1e-3; })) P.push({ level: 'warning', where: w, say: 'The loop does not close: it ends elsewhere than it begins. The beginning was taken for both.', hint: 'In a loop the value at 1 is the value at 0; leave the 1 out.' }); }
      // what is done once begins as it stands at rest, unless another beginning is written
      if (!loop && keys[0][0] > 1e-6 && kind !== 'elbow' && kind !== 'knee') keys.unshift([0, kind === 'reach' || kind === 'point' ? { free: true } : keys[0][1].map(function () { return kind === 'size' ? 1 : 0; })]);
      keys = keys.filter(function (k, i) { return !i || k[0] - keys[i - 1][0] > 1e-5; }); return { keys: keys, f: kind === 'point' ? ways(keys) : keys.every(function (k) { return k[1].length; }) ? curve(keys, loop) : null, delay: dl };
    }
    // a way to point, and as a fourth number how far that holds: where the bone is let go it is nought
    function ways(keys) { var P = keys.map(function (k) { return k[1].free ? null : k[1]; }), n = keys.length; if (P.every(function (p) { return p; })) { var g = curve(keys, loop); return function (t) { return g(t).concat([1]); }; } P = P.map(function (p, i) { for (var e = 1; !p && e <= n; e++) p = P[(i - e + n) % n] || P[(i + e) % n]; return p || [0, -1, 0]; }); var a = curve(keys.map(function (k, i) { return [k[0], P[i], k[2]]; }), loop), b = curve(keys.map(function (k) { return [k[0], [k[1].free ? 0 : 1], k[2]]; }), loop); return function (t) { return a(t).concat(b(t)); }; }
    function targets(n, w) { if (limbs[n]) return [n]; if (at[n] != null) return [n]; if (chains[n]) return chains[n].map(function (i) { return B[i].name; }).filter(function (q) { return !/_end$/.test(q); }); P.push({ level: 'error', where: w, say: 'There is no bone "' + n + '".' + near(n, names.concat(Object.keys(chains), Object.keys(limbs))), hint: '' }); return []; }
    function set(n, kind, v, w) { (ch[n] = ch[n] || {})[kind] = v; if (v) v.where = w; }
    // poses: at a time, what each bone does. Turned into keys by bone
    var moves = {}; Object.keys(c.moves || {}).forEach(function (n) { moves[n] = c.moves[n]; });
    if (c.poses) {
      var lp = Array.isArray(c.poses) ? c.poses.map(function (q) { return Array.isArray(q) ? [q[0], q[1], q[2]] : q && typeof q === 'object' ? [q.at, q, q.hit ? 'hit' : null] : [null]; }) : Object.keys(c.poses).map(function (k) { return [+k, c.poses[k]]; }), acc = {};
      var idle = []; lp.forEach(function (q, k) { if (!isNum(q[0]) || !q[1] || typeof q[1] !== 'object') return P.push({ level: 'error', where: W + '.poses[' + k + ']', say: 'A pose is { "at": time from 0 to 1, bone: { ... } }.', hint: '{ "at": 0.3, "LeftArm": { "point": "up" } }' }); Object.keys(q[1]).forEach(function (n) { if (n === 'at' || n === 'hit' || n === 'about') return; var v = q[1][n]; if (v === 'rest' || v === 0) { idle.push([n, q[0], q[2]]); return; } if (!v || typeof v !== 'object') return P.push({ level: 'error', where: W + '.poses[' + k + '].' + n, say: 'It takes { "swing": degrees } and the like.', hint: '' }); Object.keys(v).forEach(function (kd) { if (kd === 'mirror' || kd === 'later') { var mn = moves[n] = moves[n] && typeof moves[n] === 'object' ? moves[n] : {}; if (mn[kd] == null) mn[kd] = v[kd]; return; } var a = acc[n] = acc[n] || {}; (a[kd] = a[kd] || []).push([q[0], v[kd], q[2]]); }); }); });
      /* "rest": back to where it was in all that it does in this clip */
      idle.forEach(function (z) { var a = acc[z[0]]; if (a) Object.keys(a).forEach(function (kd) { if (kd === 'elbow') return; a[kd].push([z[1], kd === 'reach' || kd === 'point' ? 'rest' : kd === 'size' ? 1 : kd === 'step' || kd === 'move' ? [0, 0, 0] : 0, z[2]]); a[kd].sort(function (x, y) { return x[0] - y[0]; }); }); });
      // what the first pose does not name is at rest then: otherwise a thing named once would be so all the time
      var t0 = lp.filter(function (q) { return isNum(q[0]) && q[1] && typeof q[1] === 'object'; }).map(function (q) { return q[0]; }).sort(function (a, b) { return a - b; })[0], NIL = { reach: null, point: null, size: [1, 1, 1], move: [0, 0, 0], step: [0, 0, 0], rot: [0, 0, 0] };
      if (lp.length > 1) Object.keys(acc).forEach(function (n) { Object.keys(acc[n]).forEach(function (kd) { var k = TURNS[kd]; if (k && k !== 'elbow' && k !== 'knee' && !acc[n][kd].some(function (e) { return Math.abs(e[0] - t0) < 1e-9; })) acc[n][kd].unshift([t0, k in NIL ? NIL[k] : 0]); }); });
      Object.keys(acc).forEach(function (n) { var m = moves[n] = moves[n] && typeof moves[n] === 'object' ? moves[n] : {}; Object.keys(acc[n]).forEach(function (kd) { if (m[kd] == null) m[kd] = acc[n][kd]; }); });
    }
    var like = [];
    Object.keys(moves).forEach(function (n) {
      var v = moves[n], w = W + '.' + n; if (!v || typeof v !== 'object') return P.push({ level: 'error', where: w, say: 'It takes { "swing": ..., "side": ..., "twist": ... }.', hint: '' }); var T = targets(n, w); if (!T.length) return;
      if (v.like != null) { like.push([T, v, w]); return; }
      T.forEach(function (tn, li) { Object.keys(v).forEach(function (kd) { if (kd === 'delay' || kd === 'mirror' || kd === 'later') return; var k = TURNS[kd]; if (!k) { if (!li) P.push({ level: 'warning', where: w + '.' + kd, say: 'It was passed over: no such movement.' + near(kd, Object.keys(TURNS)), hint: 'There are swing, side, twist, bend, point, rot, move, size; for feet step and heel; for hands reach and elbow.' }); return; } var L = limbs[tn], bone = at[tn] != null ? at[tn] : L.bones[0]; if ((k === 'step' || k === 'heel' || k === 'knee') && !(L && L.leg)) { if (!li) P.push({ level: 'error', where: w + '.' + kd, say: '"' + kd + '" is for feet: ' + legs.map(function (l) { return l.key; }).join(', ') + '.', hint: '' }); return; } if ((k === 'reach' || k === 'elbow') && !(L && L.arm)) { if (!li) P.push({ level: 'error', where: w + '.' + kd, say: '"' + kd + '" is for hands: ' + (arms.map(function (l) { return l.key; }).join(', ') || 'this skeleton has none that are known') + '.', hint: '' }); return; } var x = valueOf(k, v[kd], bone, w + '.' + kd); if (!x) return; var dl = (x.delay || v.delay || 0) * li; if (dl && x.f) { var f0 = x.f; x = { f: function (t) { return f0(t - dl); } }; } set(tn, k === 'drive' ? 'twist' : k, x, w + '.' + kd); }); });
      // the other side does the same, mirrored: where that is said, and wheels by themselves
      if (v.mirror || v.mirror == null && Object.keys(v).some(function (kd) { return TURNS[kd] === 'drive'; })) T.forEach(function (tn) { var o = mirrorName(tn); if (o === tn || at[o] == null && !limbs[o]) { if (v.mirror) P.push({ level: 'note', where: w + '.mirror', say: '"' + tn + '" has no other side.', hint: '' }); return; } if (!moves[o]) like.push([[o], { like: tn, later: isNum(v.later) ? v.later : 0 }, w]); });
    });
    // "like" another, later: the other leg half a round behind, the left arm as the right one
    like.forEach(function (q) { var links = !limbs[q[1].like] && at[q[1].like] == null && chains[q[1].like] ? chains[q[1].like].map(function (i) { return B[i].name; }) : null; q[0].forEach(function (tn, ti) { var a = links ? ch[links[Math.min(ti, links.length - 1)]] : ch[q[1].like], from = links ? links[0] : q[1].like, s1 = side(tn), s0 = side(from), lt = q[1].later || 0, m = s1 && s0 && s1 !== s0; if (!a) return ti || P.push({ level: 'error', where: q[2] + '.like', say: '"' + q[1].like + '" has no movement of its own in this clip.' + near(String(q[1].like), Object.keys(ch)), hint: '' }); Object.keys(a).forEach(function (k) { var x = a[k], f = x.f; set(tn, k, { f: f && function (t) { var v = f(t - lt); return m && VEC[k] && k !== 'size' ? k === 'rot' ? [v[0], -v[1], -v[2]] : [-v[0]].concat(v.slice(1)) : v; }, keys: x.keys && x.keys.map(function (e) { var v = e[1]; if (m && v.v) { var b = mirrorName(B[v.ref].name); v = { ref: at[b] != null ? at[b] : v.ref, v: [-v.v[0], v.v[1], v.v[2]] }; } else if (m && v.length === 3) v = [-v[0], v[1], v[2]]; return [frac(e[0] + lt), v, e[2]]; }).sort(function (a, b) { return a[0] - b[0]; }) }, q[2]); }); }); });
    // what goes round on one side only, or the wrong way
    Object.keys(ch).forEach(function (n) {
      var x = ch[n].twist, b = B[at[n]], o = mirrorName(n); if (!x || !x.rounds || !b) return;
      if (o !== n && at[o] != null && !(ch[o] && ch[o].twist)) P.push({ level: 'warning', where: x.where, say: '"' + n + '" goes round and "' + o + '" stands still. A movement is for the bone that is named, not for the other side.', hint: '"mirror": true beside it' });
      var to = axleOf(b), far = 2 * PI * b.p[1] * Math.abs(x.rounds), v0 = isNum(c.speed) ? c.speed * secs : 0; if (!x.rolls && to && v0 && far > 0.5 * Math.abs(v0) && far < 2 * Math.abs(v0) && x.rounds * to * v0 < 0) P.push({ level: 'warning', where: x.where, say: 'If this is a wheel, it rolls backwards while the clip goes forwards.', hint: '"' + n + '": { "drive": true }' });
    });
    // whether a bone lies along an axle, and which sense of "turn" rolls it forwards (the top of the wheel goes to +z)
    function axleOf(b) { var d = b.d || unit(sub(b.end || b.p, b.p)); return Math.abs(d[0]) < 0.9 ? 0 : twistOf(d, b.side)[0] > 0 ? 1 : -1; }
    function side(n) { return limbs[n] ? limbs[n].side : at[n] != null ? B[at[n]].side : 0; }
    // steps: every foot down for its share of the round, carried back at one speed, then lifted and brought forward
    var speed = isNum(c.speed) ? c.speed : 0, st = c.steps; if (st && typeof st === 'object') {
      var S = isNum(st.stride) ? st.stride : 0, D = clamp(isNum(st.down) ? st.down : 0.6, 0.08, 0.92), lf = isNum(st.lift) ? st.lift : 0.12 * (B.legLen || 1), way = isVec(st.way) ? unit(st.way) : [0, 0, 1], od = st.order || {}, nL = legs.length; speed = S / secs;
      Object.keys(od).forEach(function (n) { if (!limbs[n] || !limbs[n].leg) P.push({ level: 'error', where: W + '.steps.order.' + n, say: 'That is no foot. The feet are ' + legs.map(function (l) { return l.key; }).join(', ') + '.' + near(n, legs.map(function (l) { return l.key; })), hint: '' }); });
      legs.forEach(function (l, k) { if (ch[l.key] && ch[l.key].step) return; var ph = isNum(od[l.key]) ? od[l.key] : l.side >= 0 ? (l.nr || 0) % 2 ? 0 : (nL > 2 ? 0.5 : 0) : (l.nr || 0) % 2 ? 0.5 : (nL > 2 ? 0 : 0.5); set(l.key, 'step', { f: function (t) { var u = frac(t - ph), z, y = 0; if (u < D) z = S * D * (0.5 - u / D); else { var e = (u - D) / (1 - D), g = 1 - D, e2 = e * e, e3 = e2 * e, A = -0.5 * S * D, Z = 0.5 * S * D, m = -S * g; z = (2 * e3 - 3 * e2 + 1) * A + (e3 - 2 * e2 + e) * m + (3 * e2 - 2 * e3) * Z + (e3 - e2) * m; y = lf * Math.pow(Math.sin(PI * Math.pow(e, 0.85)), 1.5); } return [way[0] * z, y, way[2] * z]; } }, W + '.steps'); if (l.toes >= 0 && !(ch[l.key].heel)) set(l.key, 'heel', { f: function (t) { var u = frac(t - ph), k = Math.min(1, S * D / (0.8 * l.long)); return [k * (u < D ? 40 * Math.pow(smooth(0.55, 1, u / D), 1.3) - 16 * (1 - smooth(0, 0.22, u / D)) : 40 - 56 * smooth(0, 0.75, (u - D) / (1 - D)))]; } }, W + '.steps'); });
    }
    return { name: name, loop: loop, seconds: secs, ch: ch, speed: speed, trail: c.trail, feet: c.feet, arms: c.arms, fps: isNum(c.fps) ? clamp(c.fps, 8, 120) : 30, chains: chains, limbs: limbs, about: c.about, where: W };
  }

  // the axis of "turn" of a bone that points along d
  function twistOf(d, s) { return mul(d, Math.abs(d[1]) > 0.25 ? (d[1] > 0 ? 1 : -1) * (s || 1) : -(d[2] >= 0 ? 1 : -1) * (s || 1)); }

  // legs and arms, as far as the names say
  function limbsOf(B) {
    var at = B.at, legs = [], arms = [];
    B.forEach(function (b, i) {
      var m = /^(Leg([RLC])(\d+))_1$/.exec(b.name); if (m) { var l = { key: m[1], leg: true, side: m[2] === 'L' ? 1 : m[2] === 'R' ? -1 : 0, nr: +m[3], bones: [], toes: -1 }, k = 1; while (at[m[1] + '_' + k] != null) l.bones.push(at[m[1] + '_' + k++]); if (l.bones.length >= 2) { l.end = B[l.bones[l.bones.length - 1]].end; if (l.bones.length === 4) l.toes = 3; legs.push(l); } return; }
      if (b.role === 'upperLeg') { var c = down(i, ['lowerLeg', 'foot', 'toes']); if (c[1] != null && c[2] != null) legs.push({ key: B[c[2]].name, leg: true, person: true, side: b.side, nr: 0, bones: [i, c[1], c[2]].concat(c[3] != null ? [c[3]] : []), toes: c[3] != null ? 3 : -1, end: c[3] != null ? B[c[3]].end : B[c[2]].end }); }
      if (b.role === 'upperArm') { var a = down(i, ['lowerArm', 'hand']); if (a[1] != null && a[2] != null) arms.push({ key: B[a[2]].name, arm: true, side: b.side, bones: [i, a[1], a[2]] }); }
    });
    function down(i, roles) { var o = [i], q = i; roles.forEach(function (r) { var k = q == null ? null : B[q].kids.filter(function (e) { return B[e].role === r; })[0]; o.push(k); q = k; }); return o; }
    legs.forEach(function (l) { var b = l.bones, p = b.map(function (i) { return B[i].p; }), d, k; l.root = b[0]; l.l1 = len(sub(p[1], p[0])); l.l2 = b[2] != null ? len(sub(p[2], p[1])) : len(sub(l.end, p[1])); l.ankle = b[2] != null ? p[2] : l.end; l.long = p[0][1]; d = unit(sub(l.ankle, p[0])); k = off(sub(p[1], p[0]), d); l.pole = len(k) > 0.004 * l.l1 && !(l.person && k[2] < 0.01 * l.l1) ? unit(k) : unit(off([0, 0, 1], d)); l.n = unit(cross(d, l.pole)); l.ball = l.toes >= 0 ? [B[b[l.toes]].p[0], 0, B[b[l.toes]].p[2]] : [l.end[0], 0, l.end[2]]; l.heel = [l.ankle[0], 0, l.ankle[2] - 0.35 * Math.max(0.02, Math.abs(l.ball[2] - l.ankle[2]))]; });
    arms.forEach(function (a) { var p = a.bones.map(function (i) { return B[i].p; }), s = a.side || 1; a.l1 = len(sub(p[1], p[0])); a.l2 = len(sub(p[2], p[1])); a.pole = unit([0.55 * s, -0.75, -0.55]); });
    B.legs = legs; B.arms = arms; B.legLen = legs.length ? legs.reduce(function (s, l) { return s + l.long; }, 0) / legs.length : 0;
  }

  // two bones to a place: the turns of both, the joint between them towards the pole
  // (soft: an arm that is nearly stretched gives a little, or its elbow would snap straight)
  function two(H, T, l1, l2, pole, soft) { var d = sub(T, H), l = len(d), l0 = l, top = 0.9995 * (l1 + l2), s0 = soft ? 0.05 * top : 0; if (soft && l > top - s0) l = top - s0 * Math.exp(-(l - top + s0) / s0); var L = clamp(l, 1.0001 * Math.abs(l1 - l2) + 1e-6, 0.9995 * (l1 + l2)), u = unit(d, [0, -1, 0]), k = unit(off(pole, u), unit(off([0, 0, 1], u), [1, 0, 0])), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c), J = add(add(H, u, l1 * c), k, l1 * s); return { joint: J, end: add(H, u, L), over: soft ? Math.max(0, l0 - top) : l - L }; }

  /* A clip's frames: every bone's turn, place and size against its parent. The order: the turns that are written, the
     hips, then the legs to where the feet are to be, the hands to what they reach for, and last what trails. */
  function play(B, C, P) {
    var n = B.length, at = B.at, N = Math.max(2, Math.round(C.seconds * C.fps)), M = C.loop ? N : N + 1, F = [], i, k, root = 0, ax = B.map(axes), notes = { drop: 0, short: {} }, legs = B.legs, arms = B.arms;
    // arms hang, whatever way the skeleton holds them at rest, and are turned from there; the elbow a little bent
    var loose = C.arms !== 'rest', first = B.map(function (b) { if (!loose || !b.side) return null; if (b.role === 'upperArm') return between(b.d, unit([0.17 * b.side, -1, 0.02])); if (b.role === 'lowerArm' && b.parent >= 0 && B[b.parent].role === 'upperArm') return about(axes(b).bend, 14 * DEG); return null; });
    B.forEach(function (b, i) { if (first[i] && b.role === 'upperArm') { var h = {}, k; for (k in b) h[k] = b[k]; h.d = turn(first[i], b.d); ax[i] = axes(h); } }); var hinge = B.map(function (b) { return axes(b).swing; });
    function axes(b) {
      var d = b.d, s = b.side, out = s ? [s, 0, 0] : [1, 0, 0], sw = b.trunk || /^jaw/i.test(b.name) ? [1, 0, 0] : Math.abs(d[2]) > 0.8 ? unit(cross(d, [0, 1, 0])) : unit(cross(d, [0, 0, 1])),      // (the body, the head and the jaw: forwards and down, whichever way they lie)
        si = Math.abs(d[0]) > 0.93 ? unit(cross(d, [0, 1, 0])) : unit(cross(d, out)), tw = twistOf(d, s), be = sw;
      if (b.role === 'lowerLeg') be = mul(sw, -1); else if (/^Leg[RLC]\d+_\d+$/.test(b.name) && b.parent >= 0) { var c = cross(B[b.parent].d, d); if (len(c) > 0.09) be = unit(c); } return { swing: sw, side: si, twist: tw, bend: be };
    }
    var ch = B.map(function (b) { return C.ch[b.name] || null; }), free = legs.map(function (l) { var c = C.ch[l.key]; if (c && (c.step || c.heel)) return false; if (C.feet === 'free') return true; return l.bones.slice(0, 2).some(function (i) { return ch[i] && (ch[i].swing || ch[i].side || ch[i].bend || ch[i].rot || ch[i].point); }); });
    function v(c, k, t, or) { return c && c[k] && c[k].f ? c[k].f(t) : or; }
    // everything but what trails, at a time; drop: how far the hips give way so that the feet reach
    function frame(t, drop, ask) {
      var q = new Array(n), T = new Array(n), S = new Array(n), lq = new Array(n), lt = new Array(n), ls = new Array(n), need = 0, i, k;
      function body(i) {
        var b = B[i], c = ch[i], a = ax[i], o = b.parent >= 0 ? sub(b.p, B[b.parent].p) : b.p.slice(), r = first[i] || [0, 0, 0, 1], sz = [1, 1, 1];
        if (c) {
          var sw = v(c, 'swing', t), si = v(c, 'side', t), tw = v(c, 'twist', t), be = v(c, 'bend', t), ro = v(c, 'rot', t), mv = v(c, 'move', t), pt = v(c, 'point', t), w = [0, 0, 0]; if (sw) w = add(w, a.swing, sw[0] * DEG); if (si) w = add(w, a.side, (si[0] - (first[i] && b.role === 'upperArm' ? 9.65 * clamp(si[0] / 90, 0, 1) : 0)) * DEG); /* (an arm hangs a little away from the body: at 90 it is level all the same) */ if (be) w = add(w, a.bend, be[0] * DEG);
          if (tw) r = qmul(about(a.twist, tw[0] * DEG), r); r = qmul(spin(w), r); if (ro) r = qmul(qmul(about([0, 0, 1], ro[2] * DEG), qmul(about([0, 1, 0], ro[1] * DEG), about([1, 0, 0], ro[0] * DEG))), r); if (mv) o = add(o, mv); sz = v(c, 'size', t, sz);
          if (pt && pt[3] > 1e-4) { var g0 = b.parent >= 0 ? q[b.parent] : [0, 0, 0, 1], g1 = qmul(g0, r), u = turn(g1, b.d), g = qmul(between(u, unit(pt, u)), g1); r = slerp(r, qmul(qinv(g0), g), Math.min(1, pt[3])); }
        }
        if (i === root) o = add(o, [0, -drop, 0]); lq[i] = r; lt[i] = o; ls[i] = sz; hang(i);
      }
      function hang(i) { var p = B[i].parent; if (p < 0) { q[i] = lq[i]; T[i] = lt[i]; S[i] = ls[i]; return; } q[i] = qmul(q[p], lq[i]); T[i] = add(T[p], turn(q[p], [S[p][0] * lt[i][0], S[p][1] * lt[i][1], S[p][2] * lt[i][2]])); S[i] = [S[p][0] * ls[i][0], S[p][1] * ls[i][1], S[p][2] * ls[i][2]]; }
      function put(i, g) { var p = B[i].parent; lq[i] = p < 0 ? g : qmul(qinv(q[p]), g); hang(i); }
      function rest(i) { B[i].kids.forEach(function (k) { hang(k); rest(k); }); }
      for (i = 0; i < n; i++) body(i);
      // ---- feet
      legs.forEach(function (l, e) {
        if (free[e]) return; var c = C.ch[l.key], b = l.bones, s = v(c, 'step', t, [0, 0, 0]), hl = v(c, 'heel', t, [0])[0] * DEG, y = Math.max(s[1], 0), H = T[l.root], SS = S[B[l.root].parent] || [1, 1, 1]; if (Math.abs(SS[0] - 1) + Math.abs(SS[1] - 1) + Math.abs(SS[2] - 1) > 1e-3) return;
        // in the air a foot that nothing is said about hangs its toes
        if (!(c && c.heel) && y > 0) hl = 0.6 * smooth(0, 0.3 * l.long, y); var piv = hl >= 0 ? l.ball : l.heel, X = l.toes >= 0 || b.length > 2 ? about([1, 0, 0], hl) : [0, 0, 0, 1], base = [s[0], y, s[2]], A = add(add(piv, turn(X, sub(l.ankle, piv))), base), R = 0.9995 * (l.l1 + l.l2), dist = len(sub(A, H));
        // too far: the hips give way for a foot on the ground; one below a body that has gone up is pulled off it
        if (dist > R) { var hx = Math.hypot(A[0] - H[0], A[2] - H[2]), nd = hx < R ? H[1] - (A[1] + Math.sqrt(R * R - hx * hx)) : 1e3, rise = (v(ch[root], 'move', t, [0, 0, 0])[1] || 0) + drop; if (ask) { if (y < 0.03 * l.long && rise < 0.04 * l.long) need = Math.max(need, nd); } else if (rise > 0.04 * l.long || y >= 0.03 * l.long) { A = add(H, unit(sub(A, H)), R); if (l.toes >= 0 && !(c && c.heel)) { X = about([1, 0, 0], Math.min(0.9, hl + 4 * (dist - R) / l.long)); } } else if (dist - R > 0.004 * l.long) { var o = notes.short[l.key]; if (!o || dist - R > o[0]) notes.short[l.key] = [dist - R, t]; } } if (ask) return;
        var g = q[B[l.root].parent], pole = turn(slerp([0, 0, 0, 1], g, 0.6), l.pole), kn = v(c, 'knee', t); if (kn) pole = kn; var w = two(H, A, l.l1, l.l2, pole), d0 = sub(B[b[1]].p, B[b[0]].p), d1 = sub(l.ankle, B[b[1]].p), nn = unit(cross(sub(w.end, H), sub(w.joint, H)), l.n), f0 = frameOf(sub(l.ankle, B[b[0]].p), l.pole);
        put(b[0], turnTo(d0, l.n, sub(w.joint, H), nn)); put(b[1], turnTo(d1, l.n, sub(w.end, w.joint), nn));
        for (k = 2; k < b.length; k++) put(b[k], k === l.toes ? (hl > 0 && y < 0.02 * l.long ? about([1, 0, 0], 0.1 * hl) : hl > 0 ? about([1, 0, 0], 0.7 * hl) : X) : X); rest(b[b.length - 1]);
      });
      if (ask) return need;
      // ---- arms whose ways are given: the elbow stays a hinge, so that no forearm is wrung
      arms.forEach(function (a) { var b = a.bones; if (!(ch[b[0]] && ch[b[0]].point || ch[b[1]] && ch[b[1]].point)) return; var du = turn(q[b[0]], B[b[0]].d), df = turn(q[b[1]], B[b[1]].d), n0 = hinge[b[0]], now = turn(q[b[0]], n0), nn = cross(du, df), l = len(nn); if (l < 0.05) nn = now; else { nn = mul(nn, (dot(nn, now) < 0 ? -1 : 1) / l); nn = unit(mix(unit(off(now, du), now), nn, smooth(0.05, 0.3, l))); } var h = lq[b[2]]; put(b[0], turnTo(B[b[0]].d, n0, du, nn)); put(b[1], turnTo(B[b[1]].d, n0, df, nn)); lq[b[2]] = h; hang(b[2]); rest(b[2]); });
      // ---- hands
      arms.forEach(function (a) {
        var c = C.ch[a.key]; if (!c || !c.reach || !c.reach.keys) return; var K = c.reach.keys, on = K.map(function (e) { return [e[0], [e[1].free ? 0 : 1], e[2]]; }), pts = K.map(function (e) { var x = e[1]; if (x.free) return null; return x.v ? add(T[x.ref], turn(q[x.ref], x.v)) : x; }), k1 = curve(on, C.loop)(t)[0]; if (k1 < 1e-4) return;
        // where nothing is reached for, the last place reached for stands in
        var b = a.bones, W0 = T[b[2]]; pts = pts.map(function (p, i) { return p || nearest(pts, i) || W0; }); var A = curve(K.map(function (e, i) { return [e[0], pts[i], e[2]]; }), C.loop)(t), H = T[b[0]], pole = v(c, 'elbow', t); if (!pole) { var qp = q[B[b[0]].parent], sd = a.side || 1, cr = smooth(-0.1, 0.5, (turn(qinv(qp), sub(A, H))[0] + B[b[0]].p[0]) * sd / a.l1); pole = turn(qp, unit([0.55 * sd, -0.75, 0.15 - 0.70 * cr])); } var w = two(H, A, a.l1, a.l2, pole, true);      // (behind him and a little out; a hand that reaches across him has the elbow in front, or the arm would go through the ribs)
        if (w.over > 0.004) { var o = notes.short[a.key]; if ((!o || w.over > o[0]) && k1 > 0.98) notes.short[a.key] = [w.over, t, w.end]; } // the elbow is a hinge: it closes to the front of the arm, and all turning about the arm's length is the shoulder's
        var q0 = q[b[0]], q1 = q[b[1]], h = lq[b[2]], du = unit(sub(w.joint, H)), df = unit(sub(w.end, w.joint)), nn = cross(du, df), n0 = hinge[b[0]]; nn = len(nn) > 0.02 ? unit(nn) : unit(cross(du, mul(pole, -1)), n0); put(b[0], slerp(q0, turnTo(B[b[0]].d, n0, du, nn), k1)); put(b[1], slerp(q1, turnTo(B[b[1]].d, n0, df, nn), k1)); lq[b[2]] = h; hang(b[2]); rest(b[2]);
      });
      function nearest(p, i) { for (var e = 1; e < p.length; e++) { var a = p[(i - e + p.length) % p.length], z = p[(i + e) % p.length]; if (a) return a; if (z) return z; } return null; }
      return { q: q, t: T, lq: lq, lt: lt, ls: ls, S: S, hang: hang };
    }
    function turnTo(d0, n0, d1, n1) { var a = frameOf3(d0, n0), b = frameOf3(d1, n1), m = []; for (var r = 0; r < 3; r++) for (var s = 0; s < 3; s++) m[3 * r + s] = b[0][r] * a[0][s] + b[1][r] * a[1][s] + b[2][r] * a[2][s]; return quatOf(m); }
    function frameOf3(x, z) { x = unit(x); z = unit(off(z, x)); return [x, cross(z, x), z]; }
    function quatOf(m) { var t = m[0] + m[4] + m[8], s, q; if (t > 0) { s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; } else if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; } else if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; } else { s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; } return q; }
    // how far the hips have to give way, made smooth: the most that is asked for round about, then evened out
    var need = [], dr = [], w0 = Math.max(1, Math.round(0.08 * C.fps)); for (i = 0; i < M; i++) need.push(frame(i / N, 0, true)); var most = Math.max.apply(null, need);
    if (most > 1e-4) { var ix = function (e) { return C.loop ? (e % M + M) % M : clamp(e, 0, M - 1); }, hi = need.map(function (_, e) { var m = 0; for (var a = -w0; a <= w0; a++) m = Math.max(m, Math.min(need[ix(e + a)], 0.6 * B.legLen)); return m; }); dr = hi.map(function (_, e) { var s = 0, c = 0; for (var a = -w0; a <= w0; a++) { var g = 1 + Math.cos(PI * a / (w0 + 1)); s += g * hi[ix(e + a)]; c += g; } return s / c; }); notes.drop = Math.min(most, 0.6 * B.legLen); } else dr = need;
    for (i = 0; i < M; i++) F.push(frame(i / N, dr[i], false));

    // ---- what trails: each link does what the bone it hangs from did a moment ago, and hangs back from where that goes
    var tr = C.trail, list = []; if (tr !== false) Object.keys(C.chains).forEach(function (n) { if (/^Leg[RLC]\d+$/.test(n) || /^(Arm|Wing)[RL]/.test(n)) return; var l = C.chains[n].filter(function (i) { return !B[i].isEnd; }); if (!l.length || l.some(function (i) { return ch[i]; })) return; var o = {}; if (Array.isArray(tr)) { if (tr.indexOf(n) < 0) return; } else if (tr && typeof tr === 'object') { if (tr[n] === false) return; o = tr[n] || tr.all || {}; } list.push([l, o]); });
    list.forEach(function (q) {
      var l = q[0], o = q[1], dl = (isNum(o.delay) ? o.delay : 0.07) / C.seconds, up = B[l[0]].parent, still = isNum(o.stiff) ? clamp(o.stiff, 0, 1) : 0.55, drag = isNum(o.drag) ? o.drag : 0.10, wave = o.wave;
      function when(a, t) { var x = C.loop ? frac(t) * N : clamp(t, 0, 1) * N, i0 = Math.floor(x), u = x - i0, i1 = C.loop ? (i0 + 1) % M : Math.min(i0 + 1, M - 1); i0 = C.loop ? i0 % M : Math.min(i0, M - 1); return a(i0, i1, u); }
      var L = 1 / l.length, res = F.map(function (_, e) { return l.map(function (b, k) {
        var t = e / N - (k + 1) * dl, Q = when(function (a, b2, u) { return slerp(F[a].q[up], F[b2].q[up], u); }, t), yaw = [0, Q[1], 0, Q[3]], ly = Math.hypot(yaw[1], yaw[3]) || 1; yaw = [0, yaw[1] / ly, 0, yaw[3] / ly]; var g = slerp(yaw, Q, still), h = 0.5 / N, p1 = when(function (a, b2, u) { return mix(F[a].t[up], F[b2].t[up], u); }, t + h * 2), p0 = when(function (a, b2, u) { return mix(F[a].t[up], F[b2].t[up], u); }, t - h * 2), vel = mul(sub(p1, p0), 1 / (4 * h * C.seconds)); vel = add(vel, turn(yaw, [0, 0, C.speed]));
        var d = turn(g, B[b].d), dv = off(vel, d), a = Math.min(1.1, drag * len(dv) * (0.6 + 0.8 * (k + 1) * L)), ax2 = unit(cross(d, mul(unit(dv), -1)), [1, 0, 0]); if (len(dv) > 1e-6) g = qmul(about(ax2, a), g); if (wave && isNum(wave.by)) g = qmul(about(ax[b][TURNS[wave.of] || 'side'], wave.by * DEG * Math.cos(2 * PI * (Math.max(1, Math.round(wave.times || 1)) * e / N - (k + 1) * (wave.delay || 0.1)))), g); return g; }); });
      F.forEach(function (f, e) { l.forEach(function (b, k) { var p = B[b].parent; f.lq[b] = qmul(qinv(f.q[p]), res[e][k]); f.hang(b); B[b].kids.forEach(function (x) { f.hang(x); }); }); });
    });
    return { name: C.name, loop: C.loop, seconds: C.seconds, speed: C.speed, frames: F, N: N, notes: notes, at: at };
  }

  // ------------------------------------------------------------------ the file
  function lin(h) { return [1, 3, 5].map(function (i) { var c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }); }
  // stiff pieces on different bones are pieces of their own: one skin over all of them would fold where they turn against each other
  function loosen(L) {
    var out = []; L.forEach(function (q) { var by = {}, l = []; if (q.hard) q.shapes.forEach(function (s) { if (!s.cut && l.indexOf(s.b) < 0) l.push(s.b); }); if (l.length < 2) return out.push(q); l.forEach(function (b) { var p = {}, k; for (k in q) p[k] = q[k]; p.shapes = q.shapes.filter(function (s) { return s.cut || s.b === b; }); out.push(p); }); }); return out;
  }
  /* What "drive" says of how it goes, for js/wheels.js; and of what one sits on, where its rider has his seat, hands and feet. */
  function driven(r, P) {
    var D = r.drive && typeof r.drive === 'object' ? r.drive : {}, sk = r.skeleton, like = String(sk && sk.like || sk || '').toLowerCase(), rides = CYCLE.test(like) || FLOATS.test(like), dv = {}, tv = Array.isArray(D.travel) ? D.travel : isNum(D.travel) ? [D.travel / 2, D.travel / 2] : null, all = ['steer', 'speed', 'mass', 'travel', 'grip', 'lock', 'soft', 'wheels', 'bank', 'sound', 'seat', 'bars', 'pegs'];
    if (!rides && !(r.drive && typeof r.drive === 'object')) return null; ['speed', 'mass', 'grip', 'lock', 'soft'].forEach(function (k) { if (isNum(D[k]) && D[k] > 0) dv[k] = D[k]; }); if (isNum(D.bank) && D.bank > 0) dv.bank = clamp(D.bank, 5, 65) * DEG; if (/^(front|all|none)$/.test(D.steer)) dv.steer = D.steer; if (/^(front|rear|all)$/.test(D.wheels)) dv.drive = D.wheels; if (/^(electric|engine|hover)$/.test(D.sound)) dv.sound = D.sound;
    if (tv && isNum(tv[0]) && isNum(tv[1])) { dv.up = Math.max(0.002, tv[0]); dv.down = Math.max(0.002, tv[1]); } if (rides) { var q = cycle(typeof sk === 'object' ? sk : {}, FLOATS.test(like)); dv.rider = q.rider; if (q.hover) dv.hover = q.hover; } ['seat', 'bars', 'pegs'].forEach(function (k) { if (isVec(D[k])) (dv.rider = dv.rider || {})[k] = D[k]; });
    Object.keys(D).forEach(function (k) {
      var W = { steer: 'front, all or none', wheels: 'all, front or rear', travel: 'a number, or [in, out] in metres', sound: 'electric, engine or hover', seat: 'a place, [x, y, z]', bars: 'the place of the left hand, [x, y, z]', pegs: 'the place of the left foot, [x, y, z]' };
      if (all.indexOf(k) < 0) P.push({ level: 'warning', where: 'drive.' + k, say: 'That is not a word of "drive"; it was passed over.' + near(k, all), hint: 'There are: ' + all.join(', ') + '.' });
      else if (k === 'steer' ? !dv.steer : k === 'wheels' ? !dv.drive : k === 'travel' ? dv.up == null : /^(seat|bars|pegs)$/.test(k) ? !isVec(D[k]) : dv[k] == null) P.push({ level: 'warning', where: 'drive.' + k, say: JSON.stringify(D[k]) + ' says nothing here; it was passed over.', hint: 'Give ' + (W[k] || 'a number above 0') + '.' });
    }); return dv;
  }
  function file(G, r, B, mesh, clips, maps, Jpeg, P) {
    var name = String(r.name || 'Character'), json = { asset: { version: '2.0', generator: 'CLIo Motion recipe', extras: { clio: { rig: 1, name: name, kind: r.kind === 'machine' || B.kind === 'vehicle' ? 'machine' : 'creature', recipe: 1 } } }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes: [{ name: name, mesh: 0, skin: 0 }, { name: 'Armature', children: [2] }], meshes: [{ name: name, primitives: [] }], skins: [{ joints: [], skeleton: 2 }], accessors: [], bufferViews: [], materials: [], buffers: [] }, bin = [], size = 0;
    var dv = driven(r, P); if (dv) json.asset.extras.clio.vehicle = dv;
    function put(arr, type, ct, norm, box, target) { while (size % 4) { bin.push(new Uint8Array(1)); size++; } var u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), w = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type], a = { bufferView: json.bufferViews.length, componentType: ct, count: arr.length / w, type: type }, v = { buffer: 0, byteOffset: size, byteLength: u.length }; if (target) v.target = target; json.bufferViews.push(v); bin.push(u); size += u.length; if (norm) a.normalized = true; if (box) { a.min = []; a.max = []; for (var i = 0; i < w; i++) { var lo = Infinity, hi = -Infinity; for (var e = i; e < arr.length; e += w) { if (arr[e] < lo) lo = arr[e]; if (arr[e] > hi) hi = arr[e]; } a.min.push(lo); a.max.push(hi); } } json.accessors.push(a); return json.accessors.length - 1; }
    function r6(v) { return v.map(function (x) { return Math.round(x * 1e6) / 1e6; }); }
    B.forEach(function (b, i) { var q = b.parent >= 0 ? B[b.parent].p : [0, 0, 0], nd = { name: b.name, translation: r6(sub(b.p, q)) }; json.nodes.push(nd); if (b.parent >= 0) { var u = json.nodes[2 + b.parent]; (u.children = u.children || []).push(2 + i); } json.skins[0].joints.push(2 + i); });
    var ibm = new Float32Array(16 * B.length); B.forEach(function (b, i) { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.p[0], -b.p[1], -b.p[2], 1], 16 * i); }); json.skins[0].inverseBindMatrices = put(ibm, 'MAT4', 5126);
    // parts of one material go together
    var by = {}, keys = []; if (maps) paper(); (maps ? mesh.bare || [] : mesh.concat(mesh.bare || [])).forEach(function (m) { var p = m.part, g = p.glow, gl = g ? COLOR.test(g) ? g : p.color : null, k = [p.rough, p.metal, gl || ''].join('|'); if (!by[k]) { by[k] = { list: [], p: p, glow: gl, much: isNum(g) ? clamp(g, 0, 1) : 1 }; keys.push(k); } by[k].list.push(m); });
    keys.forEach(function (k) {
      var g = by[k], n = 0, f = 0; g.list.forEach(function (m) { n += m.pos.length / 3; f += m.idx.length; }); var pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), col = new Uint16Array(4 * n), J = B.length < 256 ? new Uint8Array(4 * n) : new Uint16Array(4 * n), W = new Uint8Array(4 * n), idx = n < 65536 ? new Uint16Array(f) : new Uint32Array(f), v = 0, e = 0;
      g.list.forEach(function (m) { var c = m.color.map(function (h) { return lin(h).map(function (x) { return Math.round(65535 * x); }); }), q = m.pos.length / 3, i, a; pos.set(m.pos, 3 * v); nor.set(m.nor, 3 * v); for (i = 0; i < q; i++) { var h = c[m.col[i]]; col[4 * (v + i)] = h[0]; col[4 * (v + i) + 1] = h[1]; col[4 * (v + i) + 2] = h[2]; col[4 * (v + i) + 3] = 65535; var left = 255, top = 0; for (a = 0; a < 4; a++) { var x = Math.round(255 * m.w[4 * i + a]); W[4 * (v + i) + a] = x; left -= x; if (m.w[4 * i + a] > m.w[4 * i + top]) top = a; J[4 * (v + i) + a] = x ? m.j[4 * i + a] : 0; } W[4 * (v + i) + top] += left; } for (i = 0; i < m.idx.length; i++) idx[e++] = m.idx[i] + v; v += q; });
      var mt = { name: g.list.map(function (m) { return m.part.name; }).join(' ').slice(0, 60), pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: g.p.metal, roughnessFactor: g.p.rough } }; if (g.glow) mt.emissiveFactor = lin(g.glow).map(function (x) { return Math.round(1e4 * x * g.much) / 1e4; }); json.materials.push(mt);
      json.meshes[0].primitives.push({ attributes: { POSITION: put(pos, 'VEC3', 5126, false, true, 34962), NORMAL: put(nor, 'VEC3', 5126, false, false, 34962), COLOR_0: put(col, 'VEC4', 5123, true, false, 34962), JOINTS_0: put(J, 'VEC4', J.BYTES_PER_ELEMENT === 1 ? 5121 : 5123, false, false, 34962), WEIGHTS_0: put(W, 'VEC4', 5121, true, false, 34962) }, indices: put(idx, 'SCALAR', n < 65536 ? 5123 : 5125, false, false, 34963), material: json.materials.length - 1 });
    });
    // all of it one piece with one set of pictures
    function paper() {
      var n = 0, f = 0, v = 0, e = 0, i, a; mesh.forEach(function (m) { n += m.pos.length / 3; f += m.idx.length; }); var pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), tan = new Float32Array(4 * n), uv = new Float32Array(2 * n), J = B.length < 256 ? new Uint8Array(4 * n) : new Uint16Array(4 * n), W = new Uint8Array(4 * n), idx = n < 65536 ? new Uint16Array(f) : new Uint32Array(f);
      mesh.forEach(function (m) { var q = m.pos.length / 3; pos.set(m.pos, 3 * v); nor.set(m.nor, 3 * v); tan.set(m.tan, 4 * v); for (i = 0; i < q; i++) { uv[2 * (v + i)] = m.uv[2 * i]; uv[2 * (v + i) + 1] = 1 - m.uv[2 * i + 1]; var left = 255, top = 0; for (a = 0; a < 4; a++) { var x = Math.round(255 * m.w[4 * i + a]); W[4 * (v + i) + a] = x; left -= x; if (m.w[4 * i + a] > m.w[4 * i + top]) top = a; J[4 * (v + i) + a] = x ? m.j[4 * i + a] : 0; } W[4 * (v + i) + top] += left; } for (i = 0; i < m.idx.length; i++) idx[e++] = m.idx[i] + v; v += q; });
      json.images = []; json.textures = []; json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }]; function picture(name, bytes, type) { while (size % 4) { bin.push(new Uint8Array(1)); size++; } json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length }); bin.push(bytes); size += bytes.length; json.images.push({ name: name, mimeType: type || 'image/jpeg', bufferView: json.bufferViews.length - 1 }); json.textures.push({ sampler: 0, source: json.images.length - 1 }); return { index: json.textures.length - 1 }; }
      var prim = { attributes: { POSITION: put(pos, 'VEC3', 5126, false, true, 34962), NORMAL: put(nor, 'VEC3', 5126, false, false, 34962), TANGENT: put(tan, 'VEC4', 5126, false, false, 34962), TEXCOORD_0: put(uv, 'VEC2', 5126, false, false, 34962), JOINTS_0: put(J, 'VEC4', J.BYTES_PER_ELEMENT === 1 ? 5121 : 5123, false, false, 34962), WEIGHTS_0: put(W, 'VEC4', 5121, true, false, 34962) }, indices: put(idx, 'SCALAR', n < 65536 ? 5123 : 5125, false, false, 34963), material: 0 }; json.meshes[0].primitives.push(prim);
      var orm = picture('orm', Jpeg(maps.orm, maps.w, maps.w, 88, 3)), mt = { name: name, pbrMetallicRoughness: { baseColorTexture: maps.skin ? picture('base', maps.skin.bytes, maps.skin.type) : picture('base', Jpeg(maps.base, maps.w, maps.w, 91, 3)), metallicRoughnessTexture: orm, metallicFactor: 1, roughnessFactor: 1 }, occlusionTexture: { index: orm.index, strength: 0.8 }, normalTexture: picture('normal', Jpeg(maps.normal, maps.w, maps.w, 93, 3)) }; if (maps.glow) { mt.emissiveTexture = picture('glow', Jpeg(maps.glow, maps.w, maps.w, 88, 3)); mt.emissiveFactor = [1, 1, 1]; } json.materials.push(mt);
    }
    if (clips.length) json.animations = clips.map(function (c) {
      var M = c.loop ? c.N + 1 : c.N + 1, tm = new Float32Array(M), an = { name: c.name, channels: [], samplers: [], extras: { loop: c.loop, speed: c.speed, own: true } }, i; for (i = 0; i < M; i++) tm[i] = c.seconds * i / c.N; var ti = put(tm, 'SCALAR', 5126, false, true);
      B.forEach(function (b, e) {
        var q = new Float32Array(4 * M), t = new Float32Array(3 * M), s = new Float32Array(3 * M), dq = 0, dt = 0, ds = 0, last = null, r0 = b.parent >= 0 ? sub(b.p, B[b.parent].p) : b.p; for (i = 0; i < M; i++) { var f = c.frames[i % c.frames.length], x = f.lq[e]; if (last && x[0] * last[0] + x[1] * last[1] + x[2] * last[2] + x[3] * last[3] < 0) x = x.map(function (y) { return -y; }); last = x; q.set(x, 4 * i); t.set(f.lt[e], 3 * i); s.set(f.ls[e], 3 * i); dq = Math.max(dq, Math.abs(x[0]) + Math.abs(x[1]) + Math.abs(x[2])); dt = Math.max(dt, len(sub(f.lt[e], r0))); ds = Math.max(ds, len(sub(f.ls[e], [1, 1, 1]))); }
        // every bone that any clip of the file turns has its turn in every clip, so that none is left as another clip had it
        [['rotation', q, 'VEC4', dq > 1e-5 || c.uses.q[e]], ['translation', t, 'VEC3', dt > 1e-6 || c.uses.t[e]], ['scale', s, 'VEC3', ds > 1e-6 || c.uses.s[e]]].forEach(function (z) { if (!z[3]) return; an.samplers.push({ input: ti, output: put(z[1], z[2], 5126), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: 2 + e, path: z[0] } }); });
      });
      if (!an.channels.length) { an.samplers.push({ input: ti, output: put(new Float32Array(4 * M).map(function (_, i) { return i % 4 === 3 ? 1 : 0; }), 'VEC4', 5126), interpolation: 'LINEAR' }); an.channels.push({ sampler: 0, target: { node: 2, path: 'rotation' } }); } return an;
    });
    var out = new Uint8Array(size), at = 0; bin.forEach(function (u) { out.set(u, at); at += u.length; }); json.buffers.push({ byteLength: size }); return G.write(json, out);
  }

  // ------------------------------------------------------------------ all of it
  var TOP = ['recipe', 'name', 'about', 'kind', 'height', 'drive', 'skeleton', 'bones', 'mirror', 'skin', 'parts', 'faces', 'clips', 'live', 'manner', 'ground', 'texture', 'shade', 'tint'];
  // More (if there are to be pictures on the surface): { paint: ClioPaint, unwrap: ClioUnwrap, jpeg: ClioJpeg }
  return function (G, Form, More) {
    More = More || {}; var Painter = More.paint && More.unwrap && More.jpeg ? More.paint(Form) : null;
    function make(text, o) {
      o = o || {}; var a = read(text), r = a.recipe, P = a.problems, R = { bytes: null, problems: P, recipe: r, facts: {} }; if (!r) return R; function bad() { return P.some(function (q) { return q.level === 'error'; }); }
      Object.keys(r).forEach(function (k) { if (TOP.indexOf(k) < 0) P.push({ level: 'warning', where: k, say: 'It was passed over: a recipe has no such entry.' + near(k, TOP), hint: 'There are: ' + TOP.join(', ') + '.' }); });
      var B = skeleton(r, P); if (bad()) return R; limbsOf(B); R.bones = B; judge(B, P); var L = parts(r, B, Form, P, More); if (bad() || !L.length && !L.turned.length) return R;
      if (r.tint != null && !/^#[0-9a-f]{6}$/i.test(r.tint)) P.push({ level: 'warning', where: 'tint', say: 'The colour "' + r.tint + '" was not understood; the usual one was taken.', hint: 'Write colours as "#rrggbb".' }); var tx = o.texture == null ? r.texture : o.texture || false, map = tx === false ? 0 : isNum(tx) ? clamp(Math.round(tx / 256) * 256, 256, 4096) : tx || L.some(function (p) { return p.asks || p.shapes.some(function (s) { return s.mat; }); }) ? 1024 : 0; if (map && !Painter) { map = 0; P.push({ level: 'note', where: 'texture', say: 'There is nothing here to paint with: the colours are in the corners.', hint: '' }); }
      // (wheels and springs are made first; the rest of the faces is for what is modelled, and that is never less than a good third)
      var faces = facesOf(r, B), bare = L.turned, spent = bare.reduce(function (x, m) { return x + m.idx.length / 3; }, 0), mesh = Form.build(B, loosen(L), { faces: Math.max(faces - spent, Math.round(0.35 * faces), 300), bend: 0.011 * Math.max(0.3, size(B)) / 1.7, map: map, unwrap: More.unwrap }), lo = 1e9, hi = -1e9, n = 0, f = 0; mesh.forEach(function (m) { n += m.pos.length / 3; f += m.idx.length / 3; for (var i = 1; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } }); if (spent > 0.65 * faces) P.push({ level: 'note', where: 'faces', say: 'Wheels and springs alone take ' + spent + ' of the ' + faces + ' faces asked for, as simple as they get; it has ' + (f + spent) + ' in all.', hint: 'Ask for more, or give fewer "spokes", "tread": "plain", springs with fewer "turns".' }); mesh.bare = bare; bare.forEach(function (m) { n += m.pos.length / 3; f += m.idx.length / 3; for (var i = 1; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } });
      if (!f) { P.push({ level: 'error', where: 'parts', say: 'The shapes left no surface.', hint: '' }); return R; }
      loose(B, L, mesh, P);
      // what has legs stands on the ground
      if (B.legs.length && r.ground !== false && Math.abs(lo) > 0.0015) { if (Math.abs(lo) > 0.035 * Math.max(0.5, hi - lo)) P.push({ level: 'note', where: 'the whole', say: 'Its lowest point was ' + cm(Math.abs(lo)) + (lo < 0 ? ' under' : ' above') + ' the ground; all of it was ' + (lo < 0 ? 'lifted' : 'lowered') + ' by that.', hint: 'The ground is y = 0, the sole\'s height, not the ankle\'s.' }); B.forEach(function (b) { b.p[1] -= lo; b.end[1] -= lo; }); mesh.forEach(function (m) { for (var i = 1; i < m.pos.length; i += 3) m.pos[i] -= lo; }); hi -= lo; lo = 0; limbsOf(B); }
      var clips = [], src = r.clips && typeof r.clips === 'object' ? r.clips : {}; if (Array.isArray(src)) { var q0 = {}; src.forEach(function (c, i) { q0[c && c.name || 'clip' + (i + 1)] = c; if (c) delete c.name; }); src = q0; } Object.keys(src).forEach(function (k) { if (!src[k] || typeof src[k] !== 'object') return P.push({ level: 'error', where: 'clips.' + k, say: 'A clip is { "seconds": 1, "poses": [...] }.', hint: '' }); clips.push(clipOf(k, src[k], B, P, r)); }); if (bad()) return R;
      var done = clips.map(function (c) { var p = play(B, c, P); Object.keys(p.notes.short).forEach(function (k) { var s = p.notes.short[k], arm = B.arms.some(function (a) { return a.key === k; }); P.push({ level: 'warning', where: c.where + '.' + k, say: 'It does not get there: ' + cm(s[0]) + ' too far at ' + s[1].toFixed(2) + '.', hint: arm ? 'As it stands then, it can reach [' + s[2].map(function (x) { return x.toFixed(2); }).join(', ') + ']. Reach for something nearer, or lean or turn the body towards it.' : 'A shorter step, or the hips lower or nearer to that foot.' }); }); if (p.notes.drop > 0.12 * B.legLen) P.push({ level: 'warning', where: c.where, say: 'The feet are so far from the hips that these had to go ' + cm(p.notes.drop) + ' lower than written.', hint: 'Shorter steps, or let the hips go along with the foot.' }); else if (p.notes.drop > 0.004) p.said = 'the hips go ' + cm(p.notes.drop) + ' lower than written, so that the feet reach'; return p; });
      var use = { q: [], t: [], s: [] }; done.forEach(function (c) { B.forEach(function (b, e) { var r0 = b.parent >= 0 ? sub(b.p, B[b.parent].p) : b.p; c.frames.forEach(function (f) { var x = f.lq[e]; if (Math.abs(x[0]) + Math.abs(x[1]) + Math.abs(x[2]) > 1e-5) use.q[e] = true; if (len(sub(f.lt[e], r0)) > 1e-6) use.t[e] = true; if (len(sub(f.ls[e], [1, 1, 1])) > 1e-6) use.s[e] = true; }); }); }); done.forEach(function (c) { c.uses = use; });
      var maps = null; if (map) { maps = Painter(B, mesh, { shade: isNum(r.shade) ? clamp(r.shade, 0, 1) : null, tint: /^#[0-9a-f]{6}$/i.test(r.tint) ? r.tint : null, tall: Math.max(hi - lo, 0.7 * size(B)) }); if (o.skin) maps.skin = o.skin; R.maps = maps; } R.bytes = file(G, r, B, mesh, done, maps, More.jpeg, P); R.clips = done; R.facts = { name: r.name || 'Character', height: hi - lo, bones: B.length, faces: f, corners: n, before: mesh.before, hidden: mesh.hidden, parts: mesh.concat(mesh.bare).map(function (m) { return { name: m.part.name, faces: m.idx.length / 3 }; }), legs: B.legs.length, clips: done.map(function (c) { return { name: c.name, seconds: c.seconds, loop: c.loop, speed: c.speed, said: c.said }; }), live: r.live === undefined ? null : r.live }; return R;
    }
    function size(B) { var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; B.forEach(function (b) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.p[i]); hi[i] = Math.max(hi[i], b.p[i]); } }); return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); }
    function cm(x) { return x < 0.0995 ? (100 * x).toFixed(1) + ' cm' : x < 1 ? Math.round(100 * x) + ' cm' : x.toFixed(2) + ' m'; }
    // whether the bones make sense: sides, front, size
    function judge(B, P) {
      var wrong = B.filter(function (b) { return b.side && b.p[0] * b.side < -0.004; }); if (wrong.length) P.push({ level: 'error', where: 'bones.' + wrong[0].name, say: (wrong[0].side > 0 ? 'A left bone lies on the right' : 'A right bone lies on the left') + (wrong.length > 1 ? ' (and ' + (wrong.length - 1) + ' more)' : '') + '.', hint: 'It looks along +z, so its left is +x: left bones have x above 0, right ones below.' });
      B.legs.filter(function (l) { return l.person && l.toes >= 0; }).forEach(function (l) { if (B[l.bones[l.toes]].p[2] < l.ankle[2]) P.push({ level: 'error', where: 'bones.' + B[l.bones[l.toes]].name, say: 'The toes point backwards.', hint: 'The front is +z: toes have a greater z than the ankle.' }); });
      var s = size(B); if (s > 12 || s < 0.08) P.push({ level: 'warning', where: 'bones', say: 'It is ' + (s < 1 ? cm(s) : s.toFixed(1) + ' m') + ' large. Places are in metres.', hint: '' });
      B.forEach(function (b, i) { if (b.parent >= 0 && len(sub(b.p, B[b.parent].p)) < 1e-5 && b.kids.length) P.push({ level: 'warning', where: 'bones.' + b.name, say: 'It is in the same place as its parent ' + B[b.parent].name + '.', hint: '' }); });
    }
    function span(m) { var a = 1e9, b = -1e9; for (var i = 1; i < m.pos.length; i += 3) { a = Math.min(a, m.pos[i]); b = Math.max(b, m.pos[i]); } return b - a; }
    // parts that touch nothing, and bones that carry nothing
    function loose(B, L, mesh, P) {
      mesh.forEach(function (m) { if (mesh.length < 2 || !m.pos.length) return; var near1 = 1e9, who = ''; mesh.forEach(function (q) { if (q === m) return; for (var i = 0; i < m.pos.length; i += 3) { var d = q.f(m.pos[i], m.pos[i + 1], m.pos[i + 2]); if (d < near1) { near1 = d; who = q.part.name; } } if (q.part.over || m.part.over) near1 = Math.min(near1, 0); }); if (near1 > 0.004 && !mesh.some(function (q) { return q !== m && q.part.name === who && span(q) < span(m); })) P.push({ level: 'warning', where: m.part.where, say: 'It floats: ' + cm(near1) + ' away from the nearest other part (' + who + ').', hint: 'Move it, or make it larger, so that it goes a little into what it sits on.' }); });
      var has = {}; mesh.concat(mesh.bare || []).forEach(function (m) { for (var i = 0; i < m.w.length; i++) if (m.w[i] > 0.3) has[m.j[i]] = true; }); var bare = B.filter(function (b, i) { return !has[i] && !b.isEnd && b.role !== 'collar' && !(b.ready && /^(Link|Hub|Top|Shock|Rod)[LRM]\d|^(Fork|Slider|Swing|Bars)$/.test(b.name)) && !(b.kids.length && b.kids.some(function (k) { return has[k]; }) && b.trunk); }); if (bare.length) P.push({ level: 'warning', where: 'parts', say: 'Nothing is carried by ' + bare.slice(0, 6).map(function (b) { return b.name; }).join(', ') + (bare.length > 6 ? ' and ' + (bare.length - 6) + ' more' : '') + '.', hint: 'Give them shapes, or leave these bones out.' });
      mesh.forEach(function (m) { if (!m.pos.length) P.push({ level: 'warning', where: m.part.where, say: 'Nothing of it is seen: it is hidden, or cut away.', hint: '' }); });
    }
    return { make: make, read: read, skeleton: function (r) { var B = skeleton(r, []); limbsOf(B); return B; }, mirrorName: mirrorName };
  };
});
