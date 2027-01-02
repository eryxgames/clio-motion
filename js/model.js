// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A model of a person made elsewhere, moved by the motion core.

   var Models = ClioModel(MotionCore, ClioGlb), model = Models.open(bytes);      // a .glb with a skeleton in it
   var S = model.state(env), pose = MotionCore.step(S, model.character, input, style, env, dt);
   var world = model.matrices(model.pose(pose, S));                              // every node's matrix, ready for the skin

   Nothing is retargeted from another body. The model's own bones are measured and a character is made with those legs,
   arms, hips and feet, so the feet land where that body puts them and do not slide. Then every step's pose is given to
   the model's bones: the spine bends over all its bones, the collar bones go up with the arms, the neck takes its share
   of the head's turn, the eyes go where the body looks, forearms and hands turn about their length, fingers are relaxed
   or closed. The arms are kept off a body that is wider than ours.

   fit(nodes, order, places, surface, o)      the same from a skeleton that is not in a file (below)
   open(bytes, o)      o.fingers  false: hands without finger bones stay as they are (js/fingers.js gives them bones; .madeFingers says which)
                       o.base     whose character it is made from ('person', 'soldier', ...; default 'person')
                       o.map      { role: node name } for bones whose names say nothing
                       o.seed     whose ways of moving it has (see st.life and setSeed in core.js)
     .character        the character with this body's proportions
     .scale            metres of the file for one metre of the character. The core moves everybody at about our size: a
                       body twice as tall is stepped with dt / sqrt(scale) and its speeds and places times scale
     .bones            { role: node }          roles: hips spine[] neck[] head eyeR eyeL, and for each side k (0 right, 1 left)
                       arm[k]: { collar upper lower hand fingers[][] } leg[k]: { upper lower foot toe }
     .missing          the roles that no bone was found for
     .pose(pose, S)    each node's move from the rest pose: { q: [quaternions x y z w], t: [places] }, in the character's axes and metres
     .matrices(moves)  each node's matrix in the file's own world, the body in place there (its forward is the file's)
     .matrices(moves, frame)      the same in the world of the pose: frame 'world' (the core's axes, the file's metres)
     .bake(clips, o)   the .glb again with these clips in it: model.bake(model.record(GaitBake(...), { seed: 7, manner: 'trained man', much: 1 }))
   Hands at rest are as restless as S.lifeNow says (1 if unsaid; give it st.life): js/hands.js */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./hands.js'), require('./fingers.js'), require('./creature.js'), require('./trail.js')); else root.ClioModel = factory(root.ClioHands, root.ClioFingers, root.ClioCreature, root.ClioTrail); })(typeof self !== 'undefined' ? self : this, function (Hands, Fingers, Creature, Trail) {
  'use strict';
  return function (M, G) {
    var PI = Math.PI;
    // ---------------------------------------------------------------- vectors, quaternions (x y z w)
    function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function len(a) { return Math.sqrt(dot(a, a)); }
    function unit(a, or) { var l = len(a); return l > 1e-9 ? mul(a, 1 / l) : or || [0, 1, 0]; }
    function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
    function off(a, d) { return sub(a, mul(d, dot(a, d))); }                        // a without its part along the unit vector d
    function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
    function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
    function lerp(a, b, k) { return a + (b - a) * k; }
    function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
    function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
    function turn(q, v) { var t = mul(cross(q, v), 2); return add(add(v, mul(t, q[3])), cross(q, t)); }
    function about(axis, angle) { var s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
    function slerp(a, b, k) {
      var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1, th, ka, kb, o, l; d = Math.min(Math.abs(d), 1);
      if (d > 0.9995) { ka = 1 - k; kb = k; } else { th = Math.acos(d); ka = Math.sin((1 - k) * th) / Math.sin(th); kb = Math.sin(k * th) / Math.sin(th); }
      o = [0, 1, 2, 3].map(function (i) { return a[i] * ka + b[i] * kb * s; }); l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]);
      return o.map(function (x) { return x / l; });
    }
    function between(a, b) {                                                       // the shortest turn from one unit vector to another
      var c = cross(a, b), w = 1 + dot(a, b), l;
      if (w < 1e-6) { c = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]); c = unit(c); return [c[0], c[1], c[2], 0]; }
      l = Math.sqrt(dot(c, c) + w * w); return [c[0] / l, c[1] / l, c[2] / l, w / l];
    }
    // a frame from a direction and an axis across it, as a quaternion: the turn that takes x to dir and z to the axis
    function frame(dir, axis) {
      var x = unit(dir), z = unit(off(axis, x), Math.abs(x[2]) < 0.9 ? unit(off([0, 0, 1], x)) : unit(off([1, 0, 0], x))), y = cross(z, x);
      return G.quat([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1]);
    }

    // ---------------------------------------------------------------- which bone is which
    var FINGER = /(thumb|index|middle|ring|pinky|little)/;
    function plain(name) {                                                         // 'mixamorig:LeftForeArm', 'upperarm_l', 'J_Bip_L_UpperArm', 'Left arm' ... as side and base
      var n = String(name).replace(/^.*[:|]/, '').replace(/^(mixamorig\d*|meshyrig|bip0*1|bip|j_bip|j_sec|valvebiped|cc_base|def|org|rig|character\d*|armature)[\s_.\-]+/i, '').replace(/^mixamorig\d*/i, '');
      n = n.replace(/^bip0*1[\s_.\-]+/i, '').replace(/^c_/i, '');
      var side = null, m;
      n = n.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s.\-]+/g, '_');
      if ((m = /(^|_)(left|right)(_|$|(?=[a-z]))/.exec(n))) { side = m[2] === 'left' ? 1 : 0; n = n.slice(0, m.index) + m[1] + n.slice(m.index + m[0].length); }
      else if ((m = /(^|_)(l|r)(_|$)/.exec(n))) { side = m[2] === 'l' ? 1 : 0; n = n.slice(0, m.index) + '_' + n.slice(m.index + m[0].length); }
      return { side: side, base: n.replace(/_+/g, '').replace(/^jnt|jnt$|joint$|bone$/g, '') };
    }
    function roleOf(name) {
      var p = plain(name), b = p.base, f;
      if (/twist|roll|ik|pole|helper|socket|weapon|prop|end$|tip$|top$|front$|nub$|volume|corrective|metacarpal|hair|breast|skirt|cloth|jiggle|ctrl|target/.test(b) && !/toe/.test(b)) return null;
      if (p.side === null) {
        if (/^(hips?|pelvis)$/.test(b)) return { r: 'hips' };
        if (/^(spine|chest|upperchest|torso|abdomen|waist)\d*$/.test(b)) return { r: 'spine' };
        if (/^neck\d*$/.test(b)) return { r: 'neck' };
        if (/^head$/.test(b)) return { r: 'head' };
        return null;
      }
      if ((f = FINGER.exec(b))) return /toe/.test(b) ? null : { r: 'finger', side: p.side, f: f[1] === 'little' ? 'pinky' : f[1] };
      if (/toe.*end|toe_?tip|toenub/.test(b)) return { r: 'toeEnd', side: p.side };
      if (/^(shoulder|clavicle|collar(bone)?)$/.test(b)) return { r: 'collar', side: p.side };
      if (/^(arm|upperarm|uparm|armupper|bicep)$/.test(b)) return { r: 'armUpper', side: p.side };
      if (/^(forearm|lowerarm|lowarm|armlower|elbow|fore)$/.test(b)) return { r: 'armLower', side: p.side };
      if (/^(hand|wrist|fist)$/.test(b)) return { r: 'hand', side: p.side };
      if (/^(upleg|upperleg|thigh|legupper|hip)$/.test(b)) return { r: 'legUpper', side: p.side };
      if (/^(leg|lowerleg|lowleg|calf|shin|leglower|knee|shank)$/.test(b)) return { r: 'legLower', side: p.side };
      if (/^(foot|ankle)$/.test(b)) return { r: 'foot', side: p.side };
      if (/^(toebase|toes?|toe0|ball|toe\d)$/.test(b)) return { r: 'toe', side: p.side };
      if (/^eye(ball)?$/.test(b)) return { r: 'eye', side: p.side };
      return null;
    }

    function emptyBones() { return { hips: null, spine: [], neck: [], head: null, eyes: [null, null], arm: [{ fingers: [] }, { fingers: [] }], leg: [{}, {}] }; }
    // by name; nodes: [{ name, parent, children }], order: parents first
    function byName(nodes, order, only) {
      var b = emptyBones(), byF = [{}, {}];
      function under(i, top) { while (i >= 0) { if (i === top) return true; i = nodes[i].parent; } return false; }
      order.forEach(function (i) {
        var r = roleOf(nodes[i].name); if (!r || only && !only(i)) return;
        if (r.r === 'hips') { if (b.hips === null) b.hips = i; }
        else if (r.r === 'spine') b.spine.push(i);
        else if (r.r === 'neck') b.neck.push(i);
        else if (r.r === 'head') { if (b.head === null) b.head = i; }
        else if (r.r === 'eye') b.eyes[r.side] = i;
        else if (r.r === 'finger') (byF[r.side][r.f] = byF[r.side][r.f] || []).push(i);
        else if (r.r === 'toeEnd') b.leg[r.side].toeEnd = i;
        else {
          var part = { collar: ['arm', 'collar'], armUpper: ['arm', 'upper'], armLower: ['arm', 'lower'], hand: ['arm', 'hand'], legUpper: ['leg', 'upper'], legLower: ['leg', 'lower'], foot: ['leg', 'foot'], toe: ['leg', 'toe'] }[r.r], at = b[part[0]][r.side];
          if (at[part[1]] == null) at[part[1]] = i;
        }
      });
      [0, 1].forEach(function (k) {
        ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach(function (f) { if (byF[k][f] && b.arm[k].hand != null && under(byF[k][f][0], b.arm[k].hand)) b.arm[k].fingers.push({ name: f, bones: byF[k][f].slice(0, 3) }); });
        // a skeleton that calls the upper arm the shoulder, with nothing between it and the chest
        if (b.arm[k].upper == null && b.arm[k].collar != null) { b.arm[k].upper = b.arm[k].collar; b.arm[k].collar = null; }
      });
      if (b.hips === null && b.spine.length && b.leg[0].upper != null && under(b.leg[0].upper, b.spine[0])) b.hips = b.spine.shift();
      return b;
    }
    // by shape, for names that say nothing: at[i] a node's place in the file's world (y up)
    function byShape(nodes, order, at0, only, up3) {
      var at = at0; if (up3 && up3[1] < 0.9) at = at0.map(function (p) { return up3[2] > 0.9 ? [p[0], p[2], -p[1]] : up3[2] < -0.9 ? [p[0], -p[2], p[1]] : [p[1], p[0], -p[2]]; });      // (y up for this)
      var b = emptyBones(), ids = order.filter(only), leaves, i;
      if (!ids.length) return b;
      function kids(i) { return nodes[i].children.filter(only); }
      function up(i) { var o = []; while (i >= 0) { o.push(i); i = nodes[i].parent; } return o; }
      function fork(a, c) { var ua = up(a), uc = up(c), k; for (k = 0; k < ua.length; k++) if (uc.indexOf(ua[k]) >= 0) return ua[k]; return -1; }
      function chain(from, to) { var u = up(to), k = u.indexOf(from); return u.slice(0, k).reverse(); }
      function longest(c, n) {                                                     // the n + 1 joints that cut a chain into its longest pieces, in order
        while (c.length > n + 1) { var best = 1, least = 1e9, k, d; for (k = 1; k < c.length - 1; k++) { d = Math.min(len(sub(at[c[k]], at[c[k - 1]])), len(sub(at[c[k + 1]], at[c[k]]))); if (d < least) { least = d; best = k; } } c.splice(best, 1); }
        return c;
      }
      leaves = ids.filter(function (i) { return !kids(i).length; });
      var lo = 1e9, hi = -1e9; ids.forEach(function (i) { lo = Math.min(lo, at[i][1]); hi = Math.max(hi, at[i][1]); });
      var H = hi - lo, mid = ids.reduce(function (s, i) { return s + at[i][0]; }, 0) / ids.length;
      function best(list, f) { var o = -1, v = -1e9; list.forEach(function (i) { var x = f(i); if (x > v) { v = x; o = i; } }); return o; }
      // feet: the lowest ends on each side; hands: the ends furthest out above them; the head: the highest end near the middle
      var feet = [-1, 1].map(function (s) { return best(leaves.filter(function (i) { return s * (at[i][0] - mid) > 0 && at[i][1] < lo + 0.15 * H; }), function (i) { return -at[i][1]; }); });
      var hands = [-1, 1].map(function (s) { return best(leaves.filter(function (i) { return s * (at[i][0] - mid) > 0.1 * H && at[i][1] > lo + 0.3 * H; }), function (i) { return s * at[i][0]; }); });
      var top = best(leaves.filter(function (i) { return Math.abs(at[i][0] - mid) < 0.08 * H; }), function (i) { return at[i][1]; });
      if (feet[0] < 0 || feet[1] < 0) return b;
      b.hips = fork(feet[0], feet[1]);
      if (b.hips < 0) { b.hips = null; return b; }
      // the forward side: where the feet point. The file's left is then up x forward
      var fw = [0, 1].map(function (k) { var c = chain(b.hips, feet[k]); return c.length > 2 ? sub(at[c[c.length - 1]], at[c[c.length - 2]]) : [0, 0, 1]; }), front = fw[0][2] + fw[1][2] >= 0 ? 1 : -1;
      function sideOf(s) { return s * front > 0 ? 1 : 0; }                         // facing +z, the left is at +x
      [-1, 1].forEach(function (s, k) {
        var c = chain(b.hips, feet[k]), l = b.leg[sideOf(s)];
        // the ankle: the last joint clearly above the ground; whatever is past it is the foot
        var a = c.length - 1; while (a > 1 && at[c[a]][1] < lo + 0.06 * H && at[c[a - 1]][1] < lo + 0.2 * H) a--;
        var g = longest(c.slice(0, a + 1), 2); l.upper = g[0]; l.lower = g[1]; l.foot = g[2]; if (a + 1 < c.length) l.toe = c[a + 1];
      });
      if (top >= 0 && hands[0] >= 0 && hands[1] >= 0) {
        var chest = fork(hands[0], hands[1]), back = chain(b.hips, chest), nk = chain(chest, top);
        b.spine = back;
        if (nk.length) { b.head = nk.length > 2 ? nk[nk.length - 2] : nk[nk.length - 1]; b.neck = nk.slice(0, nk.indexOf(b.head)); }
        [-1, 1].forEach(function (s, k) {
          var c = chain(chest, hands[k]), a = b.arm[sideOf(s)];
          // fingers, if any, begin where the chain first forks
          var w = c.findIndex(function (i) { return kids(i).length > 1; }); if (w > 1) c = c.slice(0, w + 1);
          if (c.length > 3) { a.collar = c[0]; c = longest(c.slice(1), 2); } else c = longest(c, 2);
          a.upper = c[0]; a.lower = c[1]; a.hand = c[2];
        });
      }
      return b;
    }

    // ---------------------------------------------------------------- the model
    function open(bytes, o) {
      o = o || {};
      var g0 = bytes && bytes.nodes ? bytes : G.read(bytes), Cr = Creature && Creature(M, G);
      if (Cr && Cr.is(g0)) {      // a body that is not a person's: js/creature.js
        var beast = Cr.open(g0, o); beast.bake = function (clips, bo) { return bake(beast, clips, bo || {}); };
        beast.record = function (B, ro) { return B.recordAll(beast.character, ro); }; hangOn(beast); return beast;
      }
      var g = g0, nodes = g.nodes, n = nodes.length, j = g.json, i, k;
      var skins = (j.skins || []).map(function (s) { return { joints: s.joints, ibm: s.inverseBindMatrices != null ? g.array(s.inverseBindMatrices) : null }; });
      if (!skins.length) throw new Error('This model has no skeleton: it is a shape only. Have it rigged first (Meshy: Rig, then download the .glb again).');
      var isJoint = {}, ibm = {};
      skins.forEach(function (s) { s.joints.forEach(function (q, e) { isJoint[q] = true; if (s.ibm && !ibm[q]) ibm[q] = Array.prototype.slice.call(s.ibm, 16 * e, 16 * e + 16); }); });

      // the rest pose: the one the skin was made in. In many files the nodes stand in it; where they do not, it is read from the skin's own matrices
      var rest = G.worldOf(g), odd = 0, ref = null;
      Object.keys(ibm).forEach(function (q) { var m = G.mul(rest[q], ibm[q]); if (!ref) ref = m; for (var e = 0; e < 16; e++) odd = Math.max(odd, Math.abs(m[e] - ref[e]) / (e < 12 ? Math.hypot(ref[0], ref[1], ref[2]) : 1e9)); });
      var bound = false;
      if (odd > 0.02) {
        bound = true;
        // the skin's own space is the file's turned by quarter turns: of the 24, the one that stands the body up (feet below head), and else the nearest to what the nodes say
        var sc = Math.hypot(ref[0], ref[1], ref[2]), B = null, top = -1e9, nm = byName(nodes, g.order, null), pl = function (q) { var v = ibm[q] ? G.inv(ibm[q]) : null; return v && [v[12], v[13], v[14]]; };
        var hd = nm.head != null && pl(nm.head), ft = [0, 1].map(function (e) { return nm.leg[e].foot != null && pl(nm.leg[e].foot); }), upB = hd && ft[0] && ft[1] ? unit(sub(hd, mul(add(ft[0], ft[1]), 0.5))) : null;
        [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]].forEach(function (pm, pi) { for (var sg = 0; sg < 8; sg++) {
          var e = [sg & 1 ? -1 : 1, sg & 2 ? -1 : 1, sg & 4 ? -1 : 1]; if (e[0] * e[1] * e[2] * (pi < 3 ? 1 : -1) < 0) continue;
          var m = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], score = 0; for (k = 0; k < 3; k++) { m[4 * k + pm[k]] = e[k] * sc; score += e[k] * ref[4 * k + pm[k]] / sc; }
          if (upB) score += 10 * (m[1] * upB[0] + m[5] * upB[1] + m[9] * upB[2]) / sc; if (score > top) { top = score; B = m; }
        } });
        g.order.forEach(function (q) { var nd = nodes[q]; rest[q] = ibm[q] ? G.mul(B, G.inv(ibm[q])) : nd.parent < 0 ? rest[q] : G.mul(rest[nd.parent], G.mat(nd.t, nd.r, nd.s)); });
      }
      var at = rest.map(function (m) { return [m[12], m[13], m[14]]; });

      var pts = surface(g, skins, rest, ibm), model = fit(nodes, g.order, at, pts, o, isJoint);
      // hands without finger bones get them, where the shape has fingers (js/fingers.js)
      var bare = [0, 1].filter(function (k) { return model.bones.arm[k].hand != null && !model.bones.arm[k].fingers.length && !/fist|mitt|hook|claw/i.test(nodes[model.bones.arm[k].hand].name); });
      if (bare.length && Fingers && !(o && o.fingers === false) && !(!(o && o.fingers) && ((j.asset && j.asset.extras || {}).clio || {}).recipe)) {      // (a hand from a recipe is a mitten unless bones were given for its fingers)
        var grown = Fingers(G).add(g, bare.map(function (k) { var nm = nodes[model.bones.arm[k].hand].name; return { side: k ? 'Left' : 'Right', hand: model.bones.arm[k].hand, prefix: /hand/i.test(nm) ? nm : null }; }), rest);
        if (grown) { var o2 = {}; for (k in o || {}) o2[k] = o[k]; o2.fingers = false; var full = open(grown.bytes, o2); full.madeFingers = grown.made; return full; }
      }
      model.glb = g; model.skins = skins; model.rest = rest; model.fromSkin = bound;
      /* the matrices of all nodes. In the file's world the body stays where the character's frame puts it, turned to the
         file's own forward; with frame 'world', x forward, y up, z right as the core has them, in the file's metres */
      model.matrices = function (moves, frame) {
        var out = new Array(n), S = model.scale, F = frame === 'world' ? [S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0, 0, 0, 0, 1] : model.fromCharacter;
        for (var q = 0; q < n; q++) out[q] = G.mul(F, G.mul(moveOf(moves, q, model.rest0), G.mul(model.toCharacter, rest[q])));
        return out;
      };
      model.bake = function (clips, bo) { return bake(model, clips, bo || {}); };
      // the clips for bake: B is GaitBake(...); o as for its recordAll. The hands are recorded with them
      model.record = function (B, ro) {
        var q = {}, k1, now = null; for (k1 in ro) q[k1] = ro[k1];
        q.each = function (p, S) { now = handsOf(p, S, 0); }; q.mark = function (p, S) { p.hands = now || handsOf(p, S, 0); };
        return B.recordAll(model.character, q);
      };
      hangOn(model); return model;
    }
    /* A skeleton without its file: nodes [{ name, parent, children }], order (parents first), at (each node's place at
       rest; o.up says which way is up there, y if unsaid), pts { p: [x y z ...], j: [the node each corner hangs from], n }:
       the surface at rest, or no corners at all. Makes the character and .pose. */
    function fit(nodes, order, at, pts, o, isJoint) {
      o = o || {}; isJoint = isJoint || nodes.map(function () { return true; }); var n = nodes.length, i, k;
      // the bones
      var b = byName(nodes, order, null), shape = null, upA = unit(o.up || [0, 1, 0]);
      function gaps(b) {
        var out = [];
        if (b.hips == null) out.push('hips'); if (!b.spine.length) out.push('spine'); if (b.head == null) out.push('head');
        ['right', 'left'].forEach(function (s, k) {
          ['upper', 'lower', 'foot', 'toe'].forEach(function (p) { if (b.leg[k][p] == null) out.push(s + ' leg: ' + p); });
          ['upper', 'lower', 'hand'].forEach(function (p) { if (b.arm[k][p] == null) out.push(s + ' arm: ' + p); });
        });
        return out;
      }
      function core(b) { return b.hips != null && b.leg.every(function (l) { return l.upper != null && l.lower != null && l.foot != null; }); }
      if (!core(b) || b.arm[0].upper == null) { shape = byShape(nodes, order, at, function (i) { return isJoint[i]; }, upA); if (!core(b) || core(shape) && gaps(shape).length < gaps(b).length) b = shape; else shape = null; }
      if (o.map) Object.keys(o.map).forEach(function (r) {
        var q = -1, w = r.split('.'), t = b; for (k = 0; k < n; k++) if (nodes[k].name === o.map[r]) q = k; if (q < 0) return;
        for (k = 0; k < w.length - 1; k++) t = t[w[k]]; t[w[k]] = q;
      });
      if (!core(b)) throw new Error('The skeleton is not one of a person that can be read: no ' + gaps(b).slice(0, 4).join(', ') + '. Its bones: ' + Object.keys(isJoint).slice(0, 12).map(function (q) { return nodes[q].name; }).join(', ') + (Object.keys(isJoint).length > 12 ? ' ...' : ''));
      // the spine from the hips up, only the bones on the way to the head or the arms
      var way = {}, topAt = b.head != null ? b.head : b.arm[0].upper; for (i = topAt; i != null && i >= 0; i = nodes[i].parent) way[i] = 1;
      b.spine = b.spine.filter(function (q) { return way[q]; }).sort(function (x, y) { return order.indexOf(x) - order.indexOf(y); }); b.neck = b.neck.filter(function (q) { return way[q]; });

      // the character's axes in the file: x forward, y up, z to the right; the size: the legs as long as the character's
      var hipR = at[b.leg[0].upper], hipL = at[b.leg[1].upper], right = unit(off(sub(hipR, hipL), upA)), fwd = cross(upA, right);
      if (o.base && !M.CHARACTERS[o.base]) throw new Error('There is no character called ' + o.base + '.');
      var base = M.CHARACTERS[o.base || 'person'], bl = base.legs[0];
      var legUp = [0, 1].map(function (k) { return len(sub(at[b.leg[k].lower], at[b.leg[k].upper])); }), legLo = [0, 1].map(function (k) { return len(sub(at[b.leg[k].foot], at[b.leg[k].lower])); });
      var scale = (legUp[0] + legUp[1] + legLo[0] + legLo[1]) / 2 / (bl.upper + bl.lower), s = 1 / scale;

      // the surface at rest, in the file's world: the sole, how wide the body is, how thick the arms
      var low = 1e9, top = -1e9, hy; for (i = 0; i < pts.n; i++) { hy = pts.p[3 * i] * upA[0] + pts.p[3 * i + 1] * upA[1] + pts.p[3 * i + 2] * upA[2]; low = Math.min(low, hy); top = Math.max(top, hy); }
      if (!pts.n) low = Math.min(dot(at[b.leg[0].foot], upA), dot(at[b.leg[1].foot], upA)) - 0.08 * scale;
      var o0 = off(mul(add(hipR, hipL), 0.5), upA); o0 = add(o0, mul(upA, low));
      function toLib(p) { var d = sub(p, o0); return [dot(d, fwd) * s, dot(d, upA) * s, dot(d, right) * s]; }
      var p0 = at.map(toLib);
      var A = [fwd[0] * s, upA[0] * s, right[0] * s, 0, fwd[1] * s, upA[1] * s, right[1] * s, 0, fwd[2] * s, upA[2] * s, right[2] * s, 0, 0, 0, 0, 1], a0 = toLib([0, 0, 0]); A[12] = a0[0]; A[13] = a0[1]; A[14] = a0[2];
      var Ainv = G.inv(A);

      var fit = measure(b, p0, base, pts, toLib, nodes);
      var ch = {}, key; for (key in base) ch[key] = base[key];
      ch.id = base.id; ch.label = 'Model'; ch.legs = [0, 1].map(function (k) { var l = {}, q; for (q in base.legs[k]) l[q] = base.legs[k][q]; l.upper = fit.legUpper; l.lower = fit.legLower; l.attach = [0, 0, (k ? -1 : 1) * fit.hipW]; l.rest = [bl.rest[0], (k ? -1 : 1) * Math.max(fit.hipW, 0.075)]; l.foot = fit.foot; return l; });
      ch.torso = { len: fit.torso, neck: fit.neck, headR: base.torso.headR, shoulderW: fit.shoulderW };
      ch.nape = fit.nape; if (fit.face) ch.face = fit.face;
      ch.arms = { upper: fit.armUpper, lower: fit.armLower + 0.9 * fit.palm };      // the core's hand is where things are held: in the palm, past the wrist
      ch.L = base.L + fit.foot.ah - bl.foot.ah; ch.rootHeight = base.rootHeight + fit.foot.ah - bl.foot.ah; ch.thick = fit.thick; if (fit.hull) ch.hull = fit.hull;
      if (fit.deep) {      // how thick the chest and how broad the hips are, for what is held in front of them and beside them
        var band = function (a, lo, hi) { var m = 0; a.forEach(function (x, i) { var y = fit.wideFrom + (i + 0.5) / a.length * (fit.wideTo - fit.wideFrom); if (y > lo && y < hi) m = Math.max(m, x); }); return m; };
        M.bulk(ch, ch.broad = { front: band(fit.deep.front, fit.torso - 0.32, fit.torso), wide: band(fit.wide, fit.torso - 0.32, fit.torso - 0.04), hip: band(fit.wide, -0.30, 0.10), arm: fit.armR, top: fit.shoulderTop, pocket: fit.pocket });
      }

      var model = {
        nodes: nodes, order: order, rest0: p0, bones: b, missing: gaps(b), byShape: !!shape, character: ch, base: base.id, scale: scale, measures: fit, toCharacter: A, fromCharacter: Ainv, height: pts.n ? top - low : null, seed: o.seed || 0
      };
      model.state = function (env) { var S = M.createState(ch, env); if (model.seed) M.setSeed(S, model.seed); return S; };
      model.pose = poser(model);
      return model;
    }
    // what a body's hands are doing is kept with its state, so that one model can be many people
    function handsOf(pose, S, life) {
      if (!S) return Hands.step(Hands.create(0), pose, null, 0);
      if (!S.hands || S.hands.seed !== (S.seed || 0)) S.hands = Hands.create(S.seed);
      return Hands.step(S.hands, pose, S, life == null ? S.lifeNow == null ? 1 : S.lifeNow : life);
    }
    function moveOf(mv, i, p0) { var m = G.mat([0, 0, 0], mv.q[i], [1, 1, 1]), t = sub(mv.t[i], turn(mv.q[i], p0[i])); m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; return m; }

    // every corner of the skinned meshes at rest, with the node that carries most of it
    function surface(g, skins, rest, ibm) {
      var P = [], J = [], j = g.json;
      g.nodes.forEach(function (nd) {
        if (nd.mesh == null || nd.skin == null) return;
        var sk = skins[nd.skin], jm = sk.joints.map(function (q) { return ibm[q] ? G.mul(rest[q], ibm[q]) : rest[q]; });
        j.meshes[nd.mesh].primitives.forEach(function (pr) {
          var at = pr.attributes; if (at.POSITION == null || at.JOINTS_0 == null) return;
          var v = g.array(at.POSITION), jo = g.array(at.JOINTS_0), w = g.array(at.WEIGHTS_0), n = v.length / 3, step = Math.max(1, Math.floor(n / 60000));
          for (var i = 0; i < n; i += step) {
            var x = 0, y = 0, z = 0, best = 0, bi = 0, sum = 0;
            for (var k = 0; k < 4; k++) { var wk = w[4 * i + k]; if (!wk) continue; var m = jm[jo[4 * i + k]], q = G.apply(m, [v[3 * i], v[3 * i + 1], v[3 * i + 2]]); x += wk * q[0]; y += wk * q[1]; z += wk * q[2]; sum += wk; if (wk > best) { best = wk; bi = jo[4 * i + k]; } }
            if (!(sum > 0)) continue;
            P.push(x / sum, y / sum, z / sum); J.push(sk.joints[bi]);
          }
        });
      });
      return { p: P, j: J, n: J.length };
    }

    // a body's lengths, in the character's metres
    function measure(b, p0, base, pts, toLib, nodes) {
      function d(a, c) { return len(sub(p0[a], p0[c])); }
      function two(f) { var a = [0, 1].map(f).filter(function (x) { return x === x && x != null; }); return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
      var bf = base.legs[0].foot, B = base.torso, own = {}, i, k, foot = {}, q;
      // which part of the body a node belongs to: its nearest mapped forebear
      var part = {}; part[b.hips] = 'body'; b.spine.forEach(function (x) { part[x] = 'body'; }); b.neck.forEach(function (x) { part[x] = 'neck'; }); if (b.head != null) part[b.head] = 'head';
      [0, 1].forEach(function (k) { var a = b.arm[k], l = b.leg[k]; if (a.collar != null) part[a.collar] = 'body'; if (a.upper != null) part[a.upper] = 'arm' + k; if (a.lower != null) part[a.lower] = 'fore' + k; if (a.hand != null) part[a.hand] = 'hand' + k; part[l.upper] = 'thigh' + k; part[l.lower] = 'shank' + k; part[l.foot] = 'foot' + k; if (l.toe != null) part[l.toe] = 'foot' + k; });
      function partOf(x) { if (own[x] !== undefined) return own[x]; var y = x; while (y >= 0 && !part[y]) y = nodes[y].parent; return (own[x] = y >= 0 ? part[y] : ''); }

      // the foot: from the ankle to the ball, its ends from the sole's own corners
      var ank = two(function (k) { return p0[b.leg[k].foot][1]; }), toFwd = b.leg.every(function (l) { return l.toe != null; }) ? two(function (k) { return Math.hypot(p0[b.leg[k].toe][0] - p0[b.leg[k].foot][0], p0[b.leg[k].toe][2] - p0[b.leg[k].foot][2]); }) : null, tip = -1e9, heel = 1e9;
      var V = []; for (i = 0; i < pts.n; i++) { q = partOf(pts.j[i]); V.push({ p: toLib([pts.p[3 * i], pts.p[3 * i + 1], pts.p[3 * i + 2]]), g: q }); }
      V.forEach(function (v) { if (v.g === 'foot0' || v.g === 'foot1') { var x = v.p[0] - p0[b.leg[+v.g.slice(4)].foot][0]; tip = Math.max(tip, x); if (v.p[1] < Math.max(0.05, 0.5 * ank)) heel = Math.min(heel, x); } });
      // (a robot's or a toy's feet can be half as long as its legs: the upper limits are only there for a bone out of place)
      foot.ah = clamp(ank, 0.03, 0.6);
      // a foot in one piece (no toes, or a joint for them that is not at the ball) turns over its tip
      var whole = toFwd == null || tip > -1e8 && toFwd < 0.42 * tip;
      foot.fb = !whole ? clamp(toFwd, 0.04, 0.6) : tip > 0 ? clamp(0.86 * tip, 0.04, 0.6) : bf.fb;
      foot.toe = tip > -1e8 ? clamp(tip - foot.fb, 0.02, 0.3) : bf.toe; foot.hb = heel < 1e8 ? clamp(-heel, 0.0, 0.5) : bf.hb;
      foot.heelLift = bf.heelLift; foot.strike = bf.strike;
      // the hips and the shoulders
      var hipY = two(function (k) { return p0[b.leg[k].upper][1]; }), hipW = clamp(two(function (k) { return Math.abs(p0[b.leg[k].upper][2]); }), 0.05, 0.6);
      var hasArms = b.arm.every(function (a) { return a.upper != null && a.lower != null && a.hand != null; }), base0 = base.arms;
      var shY = hasArms ? two(function (k) { return p0[b.arm[k].upper][1]; }) : b.neck.length ? p0[b.neck[0]][1] - 0.05 : hipY + B.len - 0.04;
      var torso = clamp(shY - hipY + 0.04, 0.3, 0.85), headY = b.head != null ? p0[b.head][1] + 0.08 : hipY + torso + B.neck + 0.7 * B.headR;
      var out = { hipY: hipY, hipW: hipW, legUpper: two(function (k) { return d(b.leg[k].lower, b.leg[k].upper); }), legLower: two(function (k) { return d(b.leg[k].foot, b.leg[k].lower); }), foot: foot,
        torso: torso, neck: clamp(headY - hipY - torso - 0.7 * B.headR, 0.03, 0.3), shoulderW: hasArms ? clamp(two(function (k) { return Math.abs(p0[b.arm[k].upper][2]); }), 0.08, 0.4) : B.shoulderW,
        armUpper: hasArms ? two(function (k) { return d(b.arm[k].lower, b.arm[k].upper); }) : base0.upper, armLower: hasArms ? two(function (k) { return d(b.arm[k].hand, b.arm[k].lower); }) : base0.lower };
      // where the neck begins, from the point between the shoulders, and how long it is up to the head
      var n0 = b.neck.length ? p0[b.neck[0]] : null; out.nape = n0 && b.head != null && d(b.head, b.neck[0]) > 0.03 ? { x: n0[0], y: n0[1] - hipY - torso, r: d(b.head, b.neck[0]) } : { x: 0, y: 0, r: out.neck + 0.7 * B.headR - 0.08 };
      /* how far out the body reaches at each height (sixteen steps from the knees to the shoulders), and how thick the
         legs and the arms are: so that the arms hang outside the hips and the legs do not go through each other */
      var N = 16, y0 = 0.5 * hipY, y1 = shY, wide = [], fat = { fore: [], shank: [] };
      for (i = 0; i < N; i++) wide.push([]);
      V.forEach(function (v) {
        if (v.g === 'body' || v.g === 'thigh0' || v.g === 'thigh1') { k = Math.floor((v.p[1] - y0) / (y1 - y0) * N); if (k >= 0 && k < N) wide[k].push(Math.abs(v.p[2])); }
        else if (/^fore|^shank/.test(v.g)) { var arm = v.g[0] === 'f', side = +v.g.slice(-1); if (arm && b.arm[side].hand == null) return;      // (an arm that ends in a gun has no hand)
          var a = arm ? p0[b.arm[side].lower] : p0[b.leg[side].lower], c = arm ? p0[b.arm[side].hand] : p0[b.leg[side].foot], ax = unit(sub(c, a)), r = sub(v.p, a), t = dot(r, ax) / Math.max(len(sub(c, a)), 1e-6); if (t > 0.3 && t < 0.9) fat[arm ? 'fore' : 'shank'].push(len(off(r, ax))); }
      });
      function most(a, f) { if (!a.length) return 0; a.sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(f * a.length))]; }
      out.wide = wide.map(function (a) { return most(a, 0.98); }); out.wideFrom = y0 - hipY; out.wideTo = y1 - hipY;
      var mids = [0, 1].map(function (k) { var a = b.arm[k], f = a.fingers.filter(function (x) { return x.name === 'middle'; })[0] || a.fingers.filter(function (x) { return x.name === 'index'; })[0]; return a.hand != null && f ? d(f.bones[0], a.hand) : null; }).filter(function (x) { return x != null; });
      out.palm = clamp(mids.length ? mids.reduce(function (x, y) { return x + y; }, 0) / mids.length : 0.36 * out.armLower, 0.05, 0.14);
      out.armR = clamp(most(fat.fore, 0.7) || 0.045, 0.02, 0.12); out.thick = clamp(most(fat.shank, 0.6) || base.thick, 0.035, 0.085);
      if (hasArms && b.head != null && pts.n) surfaceOf(out, V, b, p0);
      return out;
    }
    /* The surface itself, for what it has to keep out of: a body that lies on the ground lies on its armour and its pack, and
       hands that hold something stay in front of the chest. .hull: points of the surface, furthest out in every direction, each
       with the part it goes with (js/fall.js, PARTS) and where it is from there. .deep: how far the body reaches to the front
       and to the back of the line from the hips to the shoulders, in the same sixteen steps as .wide. .pocket: how far in front the
       hollow of the shoulder is, where the butt of a gun goes. .face: where a line of sight passes the head, from the joint it turns
       on: before the right eye; beside a helmet that is too wide for a stock to be under the eye. */
    function surfaceOf(out, V, b, p0) {
      function mid(f) { return mul(add(p0[f(0)], p0[f(1)]), 0.5); }
      var hip = mid(function (k) { return b.leg[k].upper; }), sho = mid(function (k) { return b.arm[k].upper; }), head = add(p0[b.head], [0, 0.08, 0]), split = lerp(hip[1], sho[1], 0.45), sets = [], hull = [], N = out.wide.length, front = [], back = [], i, k, top = [];
      for (i = 0; i < 15; i++) sets.push([]); for (i = 0; i < N; i++) { front.push([]); back.push([]); }
      function limb(from, to, v) { var a = p0[from], ax = unit(sub(p0[to], a)), q = sub(v, a), t = dot(q, ax); return { t: t, r: len(off(q, ax)), ax: ax, q: q }; }
      V.forEach(function (v) {
        var g = v.g, sd = +g.slice(-1), a = b.arm[sd], l = b.leg[sd], q, y;
        if (g === 'body' || g === 'neck') { sets[v.p[1] < split ? 0 : 1].push(sub(v.p, v.p[1] < split ? hip : sho)); y = Math.floor((v.p[1] - hip[1] - out.wideFrom) / (out.wideTo - out.wideFrom) * N); if (y >= 0 && y < N && g === 'body') { if (Math.abs(v.p[2]) < 0.6 * out.wide[y] + 0.02) front[y].push(v.p[0] - hip[0]); back[y].push(hip[0] - v.p[0]); } if (g === 'body' && Math.abs(v.p[2]) > 0.6 * out.shoulderW) top.push(v.p[1] - sho[1]); }
        else if (g === 'head') sets[2].push(sub(v.p, head));
        else if (/^arm/.test(g)) { q = limb(a.upper, a.lower, v.p); sets[3 + sd].push([q.t, q.r]); if (q.t < 0.3 * out.armUpper) top.push(v.p[1] - sho[1]); }
        else if (/^fore/.test(g)) { q = limb(a.lower, a.hand, v.p); sets[5 + sd].push([q.t, q.r]); }
        else if (/^hand/.test(g)) { q = limb(a.lower, a.hand, v.p); sets[7 + sd].push([q.t - out.armLower, q.r]); }
        else if (/^thigh|^shank/.test(g)) { var th = g[0] === 't'; q = limb(th ? l.upper : l.lower, th ? l.lower : l.foot, v.p); var fr = unit(off([1, 0, 0], q.ax)); sets[(th ? 9 : 11) + sd].push([q.t, dot(q.q, fr), dot(q.q, cross(fr, mul(q.ax, -1)))]); }
        else if (/^foot/.test(g)) { q = sub(v.p, p0[l.foot]); var ya = l.toe != null ? clamp(Math.atan2(p0[l.toe][2] - p0[l.foot][2], p0[l.toe][0] - p0[l.foot][0]), -0.7, 0.7) : 0, cy = Math.cos(ya), sy = Math.sin(ya); sets[13 + sd].push([q[0] * cy + q[2] * sy, q[1], -q[0] * sy + q[2] * cy]); }      // (turned straight, as the pose has them)
      });
      sets.forEach(function (S, part) {
        if (S.length < 8) return;
        if (part >= 3 && part <= 8) {      // an arm is round enough: balls along it
          var lo = 1e9, hi = -1e9, n = part > 6 ? 2 : 4; S.forEach(function (q) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); });
          for (i = 0; i < n; i++) { var a = lerp(lo, hi, i / n), c = lerp(lo, hi, (i + 1) / n), m = S.filter(function (q) { return q[0] >= a && q[0] <= c; }).map(function (q) { return q[1]; }); if (m.length) { var R = most(m, 0.9); hull.push([part, clamp((a + c) / 2, lo + R, Math.max(hi - R, lo + R)), 0, 0, R]); } }
          return;
        }
        var got = {}, x, y, z; for (x = -1; x <= 1; x++) for (y = -1; y <= 1; y++) for (z = -1; z <= 1; z++) { if (!x && !y && !z) continue; var best = -1, bd = -1e9; for (i = 0; i < S.length; i++) { var d = x * S[i][0] + y * S[i][1] + z * S[i][2]; if (d > bd) { bd = d; best = i; } } if (!got[best]) { got[best] = 1; hull.push([part, S[best][0], S[best][1], S[best][2], 0]); } }
      });
      out.hull = hull; out.deep = { front: front.map(function (a) { return most(a, 0.97); }), back: back.map(function (a) { return most(a, 0.98); }) }; out.shoulderTop = most(top, 0.97);
      var zp = 0.76 * out.shoulderW - 0.035, hollow = [], hw = [], hf = [], wd; V.forEach(function (v) {
        if ((v.g === 'body' || /^arm/.test(v.g)) && Math.abs(Math.abs(v.p[2]) - zp) < 0.035 && Math.abs(v.p[1] - sho[1] - 0.04) < 0.05) hollow.push(v.p[0] - hip[0]);
        if (v.g === 'head') { var y = v.p[1] - p0[b.head][1]; if (y > 0 && y < 0.12) { hw.push(Math.abs(v.p[2] - p0[b.head][2])); hf.push(v.p[0] - p0[b.head][0]); } }
      });
      if (hollow.length > 5) out.pocket = clamp(most(hollow, 0.95), 0, 0.30);
      if (hw.length > 20) { wd = most(hw, 0.97); out.face = [clamp(most(hf, 0.97) - 0.025, 0.06, 0.26), lerp(0.092, 0.080, smooth(0.09, 0.115, wd)), lerp(0.032, wd - 0.015, smooth(0.09, 0.115, wd))]; }
      function most(a, f) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(f * a.length))]; }
    }

    // ---------------------------------------------------------------- the pose
    function poser(model) {
      var b = model.bones, p0 = model.rest0, nodes = model.nodes, n = nodes.length, F = model.measures, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
      var role = {}, R0 = {}, ns = b.spine.length, nn = b.neck.length;
      // rest frames: a direction and the axis its next joint bends about
      function hang(d, u, f) { return turn(between(mul(u, -1), d), f); }           // which way the elbow bends for an arm in direction d: forwards when it hangs, turned with it
      function legRest(k) {
        var l = b.leg[k], hip = p0[l.upper], kn = p0[l.lower], an = p0[l.foot];
        R0['u' + k] = frame(sub(kn, hip), Z); R0['l' + k] = frame(sub(an, kn), Z);
        // feet that stand turned out in the file are turned straight first: how far out they point is the pose's to say
        R0['f' + k] = about(Y, l.toe != null ? clamp(Math.atan2(p0[l.toe][2] - an[2], p0[l.toe][0] - an[0]), -0.7, 0.7) : 0);
      }
      function armRest(k) {
        var a = b.arm[k]; if (a.upper == null || a.lower == null || a.hand == null) return;
        var du = unit(sub(p0[a.lower], p0[a.upper])), df = unit(sub(p0[a.hand], p0[a.lower])), be = hang(du, Y, X), nx = cross(du, be), mid = null, dh;
        R0['au' + k] = frame(du, nx); R0['al' + k] = frame(df, nx);
        a.fingers.forEach(function (f) { if (f.name === 'middle' || f.name === 'index' && !mid) mid = f.bones[0]; });
        dh = mid != null ? unit(sub(p0[mid], p0[a.hand])) : df;
        // the palm looks at the body when the arm hangs, and turns with the arm: down for arms held out
        a.palmLen = F.palm;
        a.palm = unit(off(turn(between([0, -1, 0], du), [0, 0, k ? 1 : -1]), dh)); a.along = dh; R0['h' + k] = frame(dh, nx);
        a.out = cross(dh, a.palm); if (k) a.out = mul(a.out, -1);                      // towards the thumb
        // how each finger is bent and spread at rest, so that what it is told to do is the angle it has in the end
        a.fingers.forEach(function (f) {
          var bo = f.bones, seg = [], e, tip, ch0; for (e = 0; e + 1 < bo.length; e++) seg.push(unit(sub(p0[bo[e + 1]], p0[bo[e]])));
          ch0 = nodes[bo[bo.length - 1]].children; tip = ch0 && ch0.length ? sub(p0[ch0[0]], p0[bo[bo.length - 1]]) : null; seg.push(tip && len(tip) > 1e-4 ? unit(tip) : seg.length ? seg[seg.length - 1] : dh);
          f.seg = seg; f.rest = seg.map(function (d, e) { var fl = Math.atan2(dot(d, a.palm), dot(d, dh)); return e ? fl - Math.atan2(dot(seg[e - 1], a.palm), dot(seg[e - 1], dh)) : fl; });
          f.side = Math.atan2(dot(seg[0], a.out), Math.max(dot(seg[0], dh), 0.2)); f.axis = unit(cross(seg[0], a.palm));
        });
      }
      [0, 1].forEach(function (k) { legRest(k); armRest(k); });
      var hipMid = mul(add(p0[b.leg[0].upper], p0[b.leg[1].upper]), 0.5), armMid0 = b.arm[0].upper != null && b.arm[1].upper != null ? mul(add(p0[b.arm[0].upper], p0[b.arm[1].upper]), 0.5) : null;
      function setRole(i, f) { if (i != null) role[i] = f; }
      var eyeIn = b.eyes[0] != null || b.eyes[1] != null;

      return function (pose, S) {
        var q = new Array(n), t = new Array(n), c, k, i, set = {}, place = {};
        var u = pose.u || Y, hd = pose.heading || 0, fw = [Math.cos(hd), 0, Math.sin(hd)], rt = [-fw[2], 0, fw[0]], side = pose.side || rt, legs = pose.legs, run = S && S.stats ? S.stats.run || 0 : 0;
        // ---- the hips: they turn and tip with the legs, and lean a third as much as the back
        var hs = legs.length > 1 ? unit(sub(legs[0].hip, legs[1].hip), rt) : rt, grounded = !pose.climbing && !pose.swimming && (!pose.down || pose.rising > 0) && Math.abs(u[1]) > 0.5, hu = unit(off(pose.hu || (grounded ? unit(add(mul(Y, 0.65), mul(u, 0.35))) : u), hs)), hf = cross(hu, hs);
        var qh = frame(cross(hu, hs), hs), cu = pose.cu || unit(sub(mul(u, 1.25), mul(hu, 0.25))), cs = unit(off(side, cu)), breath = 0;
        // breathing: the chest opens and the shoulders lift; faster and deeper the harder it works
        // getting up again a body comes back into its own by degrees (js/rise.js)
        var calm = pose.down ? pose.rising || 0 : 1;
        if (S && calm > 0) { var br = S.breath || (S.breath = { at: 0, t: null }); if (br.t != null && S.t > br.t) br.at += (S.t - br.t) * lerp(0.25, 0.75, clamp(run + 0.15 * (S.v || 0), 0, 1)); br.t = S.t; breath = Math.sin(2 * PI * br.at) * lerp(0.012, 0.03, run) * calm; }
        var qc = qmul(frame(cross(cu, cs), cs), about(Z, breath));
        set[b.hips] = qh; place[b.hips] = add(pose.root, turn(qh, sub(p0[b.hips], hipMid)));
        for (i = 0; i < ns; i++) set[b.spine[i]] = slerp(qh, qc, (i + 1) / ns);
        var top = ns ? qc : qh;
        // lying down, the shoulders are where they lie: what the bones of this back do not reach by bending is shared out among them
        var slide = null; if (calm < 1 && ns && armMid0 && pose.arms) {
          var at0 = place[b.hips], from0 = p0[b.hips], turn0 = qh; for (i = 0; i < ns; i++) { at0 = add(at0, turn(turn0, sub(p0[b.spine[i]], from0))); from0 = p0[b.spine[i]]; turn0 = set[b.spine[i]]; }
          slide = sub(mix(pose.arms[0].shoulder, pose.arms[1].shoulder, 0.5), add(at0, turn(turn0, sub(armMid0, from0)))); slide = mul(slide, (1 - calm) * Math.min(1, 0.16 / Math.max(len(slide), 1e-6)) / ns);
        }
        // ---- the head, and the neck's share of its turn
        var gz = pose.gaze || fw, hz = pose.hside || side, qd = frame(gz, hz);
        for (i = 0; i < nn; i++) set[b.neck[i]] = slerp(top, qd, lerp(0.15, 0.45, calm) * (i + 1) / nn);
        if (b.head != null) set[b.head] = qd;
        if (eyeIn && pose.look) {
          var le = turn(qinv(qd), pose.look), ey = clamp(Math.atan2(le[2], le[0]), -0.5, 0.5), ep = clamp(Math.asin(clamp(le[1], -1, 1)), -0.35, 0.35), qe = qmul(qd, qmul(about(Y, -ey), about(Z, ep)));
          if (b.eyes[0] != null) set[b.eyes[0]] = qe; if (b.eyes[1] != null) set[b.eyes[1]] = qe;
        }
        // ---- legs: the thigh and the shin from the pose's joints, the hinge across them; the foot by its sole, the toes flat while the heel is up
        for (k = 0; k < 2; k++) {
          var L = legs[k], l = b.leg[k], th = unit(sub(L.knee, L.hip)), sh = unit(sub(L.ankle, L.knee)), hx = cross(sh, th), bent = len(hx);
          var facing = turn(between(mul(hu, -1), th), hf), hin = unit(cross(th, facing));      // a straight leg: the knee looks where the hips do
          if (bent > 0.02) { var hb = mul(hx, 1 / bent); if (dot(hb, hs) < 0 && bent < 0.3) hb = hin; hin = unit(mix(hin, hb, smooth(0.05, 0.35, bent)), hs); }
          set[l.upper] = qmul(frame(th, hin), qinv(R0['u' + k])); set[l.lower] = qmul(frame(sh, hin), qinv(R0['l' + k]));
          if (L.heel && L.toe) {
            var fd = unit(sub(L.ball, L.heel)), flat = [fd[0], 0, fd[2]], fl = len(flat), kf = cross(Y, hin); kf = unit([kf[0], 0, kf[2]], fw);
            // past the vertical the sole looks back: the foot's own way is then the other way round
            if (dot(flat, kf) < 0) flat = mul(flat, -1); flat = fl > 0.02 ? unit(mix(kf, unit(flat), smooth(0.1, 0.4, fl)), kf) : kf;
            // lying down there is no level to go by: the foot lies across the hinge of the knee
            var fs = L.across && pose.riding ? unit(off(L.across, fd)) : L.across && pose.down ? unit(mix(unit(off(L.across, fd)), [-flat[2], 0, flat[0]], calm)) : [-flat[2], 0, flat[0]], td = unit(sub(L.toe, L.ball)), qf = frame(fd, fs), qt = frame(td, fs);
            set[l.foot] = qmul(qf, R0['f' + k]); if (l.toe != null) { set[l.toe] = qmul(dot(td, fd) > 0.2 ? qt : qf, R0['f' + k]); if (S && S.eased && M.easeTurn) set[l.toe] = qmul(set[l.foot], M.easeTurn(S, 't' + k, qmul(qinv(set[l.foot]), set[l.toe]), 0.8)); }
          } else set[l.foot] = set[l.lower];
        }
        // what is not set follows what it hangs from; places are worked out from the hips down
        var ck = pose.cheek > 0 && pose.hside && b.head != null && calm === 1 ? pose.cheek : 0, seat = ck ? sub(pose.head, mul(cross(pose.hside, pose.gaze), 0.08)) : null;
        function run1(i) {
          var par = nodes[i].parent;
          // behind the sights of a gun: the neck takes the head to where the pose has it, all of it from its root
          if (ck && i === b.neck[0]) {
            var n0 = par >= 0 && t[par] ? add(t[par], turn(q[par], sub(p0[i], p0[par]))) : p0[i], hn = n0, e; for (e = 0; e < nn; e++) hn = add(hn, turn(set[b.neck[e]], sub(p0[e + 1 < nn ? b.neck[e + 1] : b.head], p0[b.neck[e]])));
            var qn = slerp([0, 0, 0, 1], between(unit(sub(hn, n0)), unit(sub(seat, n0))), ck); for (e = 0; e < nn; e++) set[b.neck[e]] = qmul(qn, set[b.neck[e]]);
          }
          q[i] = set[i] || (par >= 0 && q[par] ? q[par] : [0, 0, 0, 1]);
          t[i] = place[i] || (par >= 0 && t[par] ? add(t[par], turn(q[par], sub(p0[i], p0[par]))) : p0[i]);
          if (slide && b.spine.indexOf(i) >= 0) t[i] = add(t[i], slide);
          if (ck && i === b.head) { var hd3 = sub(seat, t[i]), h3 = len(hd3); t[i] = add(t[i], mul(hd3, ck * Math.min(1, 0.03 / Math.max(h3, 1e-6)))); }
          if (i === b.head && calm < 1 && pose.head) { var hd2 = sub(sub(pose.head, turn(qd, [0, 0.08, 0])), t[i]), hl = len(hd2); t[i] = add(t[i], mul(hd2, (1 - calm) * Math.min(1, 0.12 / Math.max(hl, 1e-6)))); }      // (lying down, the head is where it lies)
        }
        // nodes above the hips (an armature, a root) stay where the hips would have them
        c = b.hips; var above = []; while ((c = nodes[c].parent) >= 0) above.push(c);
        above.forEach(function (i) { set[i] = [0, 0, 0, 1]; });
        // ---- arms: they need the shoulders' places, so the back is worked out first
        var armOf = {}; [0, 1].forEach(function (k) { var a = b.arm[k]; if (R0['au' + k]) { armOf[a.collar != null ? a.collar : a.upper] = k; } });
        var hands = pose.hands || handsOf(pose, S), cf = turn(top, X), ct = turn(top, Y), cz = turn(top, Z);
        model.order.forEach(function (i) {
          k = armOf[i];
          if (k !== undefined) arm(k, i);
          run1(i);
        });
        function arm(k, first) {
          var a = b.arm[k], ap = pose.arms && pose.arms[k]; if (!ap) return;
          // how far the shoulder is from its place: up and round the butt of a gun, or driven back by it
          var give = calm === 1 && grounded && pose.side ? sub(ap.shoulder, add(add(pose.chest, mul(u, -0.04)), mul(pose.side, (k ? -1 : 1) * model.character.torso.shoulderW))) : null; if (give && len(give) > 0.12) give = null;
          var sg = k ? -1 : 1, par = nodes[first].parent, sh0, du = unit(sub(ap.elbow, ap.shoulder), [0, -1, 0]), df = unit(sub(ap.hand, ap.elbow), du), ql;
          if (a.collar != null) {
            // the collar bone: up with a raised arm, forward with one that reaches, a little with each breath
            var rise = 0.33 * smooth(0, 1.2, Math.acos(clamp(dot(du, mul(ct, -1)), -1, 1)) - 0.5) * 0.9 * lerp(0.4, 1, calm) + 1.2 * Math.max(breath, 0), reach = 0.16 * clamp(dot(du, cf), -1, 1);
            ql = qmul(about(ct, sg * reach), about(cf, -sg * rise)); set[a.collar] = qmul(ql, top);
            if (give) { var c0 = turn(set[a.collar], sub(p0[a.upper], p0[a.collar])); set[a.collar] = qmul(between(unit(c0), unit(add(c0, give))), set[a.collar]); }
            var qp = q[par] || top, cp = add(t[par], turn(qp, sub(p0[a.collar], p0[par])));
            sh0 = add(cp, turn(set[a.collar], sub(p0[a.upper], p0[a.collar])));
          } else sh0 = add(t[par], turn(q[par] || top, sub(p0[a.upper], p0[par])));
          var hh = hands[k], h = hh.at, lu = F.armUpper, lw = F.armLower, el = add(ap.elbow, sub(sh0, ap.shoulder)), hand = add(el, mul(df, lw));
          // lying down it is the hand that counts, not the shoulder: what is on the ground is on the ground
          if (calm < 1 && pose.down) { el = mix(ap.elbow, el, calm); hand = mix(sub(ap.hand, mul(df, 0.9 * a.palmLen)), hand, calm); }
          // an arm that hangs free stays outside the body, however wide that is
          if (h < 1 && grounded && F.wide) {
            var out = 0; [el, hand].forEach(function (e) {
              var r = sub(e, pose.root), y = dot(r, ct), w = F.wide, at = (y - F.wideFrom) / (F.wideTo - F.wideFrom) * w.length - 0.5, i0 = clamp(Math.floor(at), 0, w.length - 1), i1 = Math.min(i0 + 1, w.length - 1), fr = clamp(at - i0, 0, 1);
              if (at < -1 || at > w.length - 2) return;
              var need = lerp(w[i0], w[i1], fr) * Math.sqrt(Math.max(0, 1 - Math.pow(clamp(dot(r, cf) / 0.24, -1, 1), 2))) + F.armR + 0.005, have = sg * dot(r, cz); if (need > have) out = Math.max(out, Math.atan2(need - have, Math.max(Math.abs(dot(sub(e, sh0), ct)), 0.12)));
            });
            if (out > 0) { var qo = about(cf, -sg * Math.min(out, 0.8) * (1 - h) * calm); el = add(sh0, turn(qo, sub(el, sh0))); hand = add(sh0, turn(qo, sub(hand, sh0))); }
          }
          /* The hand is laid so that what it holds is in the fingers' grasp and not at the wrist. Where that is follows from how the
             hand is turned, and that from where the forearm comes from: so it is worked out, and once more from the result */
          var F19 = hh.f, across = unit(cross(a.along, a.palm)), reach0 = h > 0 && Hands.GRASP[hh.kind], held = ap.hand, loose = hand, hin, q2, qw, pro;
          if (h > 0) hand = mix(loose, sub(held, mul(df, 0.9 * a.palmLen)), h);
          var LET = 0.018;
          /* An arm that holds something goes round the chest, however thick that is: the elbow is let out, about the line from the
             shoulder to the hand, until the forearm is clear of it. But an elbow that stands out looks worse than a sleeve against the
             ribs, so each radian of it has to be worth LET (m). */
          if (h > 0 && F.deep && calm > 0) {
            var line = unit(sub(hand, sh0), df), m0 = mix(sh0, hand, 0.5), arm0 = sub(M.ik2(sh0, hand, lu, lw, sub(el, m0)).mid, m0), outw = dot(cross(line, arm0), cz) * sg > 0 ? 1 : -1, was0 = into(arm0), let0 = 0, best0 = was0, cost0 = was0, way0, phi, old0, now0, pay0;
            if (was0 > 0.004) for (way0 = 0; way0 < 2; way0++) for (phi = 0.12, old0 = was0; phi < 1.7; phi += 0.12) {      // outward first; the other way only if it is much better
              now0 = into(turn(about(line, (way0 ? -outw : outw) * phi), arm0)); pay0 = Math.max(now0, 0.004) + LET * phi + (way0 ? 0.02 : 0); if (pay0 < cost0) { cost0 = pay0; best0 = now0; let0 = (way0 ? -1 : 1) * phi; if (now0 <= 0.004) { let0 -= (way0 ? -1 : 1) * 0.12 * (0.004 - now0) / Math.max(old0 - now0, 1e-6); way0 = 2; break; } } old0 = now0;
            }
            if (let0) el = add(m0, turn(about(line, outw * let0 * h), arm0));
          }
          // how far the elbow and the forearm are in the chest, for an elbow there
          function into(e) {
            var x = 0, i, w = F.wide; for (i = 0; i < 4; i++) {
              var r = sub(mix(add(m0, e), hand, i * 0.28), pose.root), y = (dot(r, ct) - F.wideFrom) / (F.wideTo - F.wideFrom) * w.length - 0.5, i0 = Math.floor(y), a, d, ex; if (i0 < 0 || i0 > w.length - 2) continue; y -= i0; ex = dot(r, cf);
              a = lerp(w[i0], w[i0 + 1], y) + 0.9 * F.armR; d = ex > 0 ? lerp(F.deep.front[i0], F.deep.front[i0 + 1], y) : lerp(F.deep.back[i0], F.deep.back[i0 + 1], y); d = Math.max(d, 0.05) + 0.9 * F.armR; x = Math.max(x, (1 - Math.sqrt(ex * ex / (d * d) + Math.pow(dot(r, cz), 2) / (a * a))) * Math.min(a, d));
            }
            return x;
          }
          /* An arm all but straight has no hinge to go by, and what is worked out for it can turn over from one moment to the next. An
             upper arm does not: it goes round its own length no faster than so many radians a second. */
          var RL = S && S.eased && M.easeTurn && S.now != null ? S.eased.roll || (S.eased.roll = [null, null]) : null, was1 = RL && RL[k], gone = was1 ? S.now - was1.t : 1, roll = RL && gone < 0.1 && gone > -1e-9 && S.eased.k > 0 ? function (h, d) {
            var p = unit(off(turn(top, was1.h), d), h), an = Math.atan2(dot(cross(p, h), d), dot(p, h)), mx = 16 * gone; if (Math.abs(an) <= mx) return h; return turn(about(d, an < 0 ? -mx : mx), p);
          } : null;
          for (var pass = 0; pass < (reach0 ? 5 : 1); pass++) {
            var two = M.ik2(sh0, hand, lu, lw, sub(el, mix(sh0, hand, 0.5)));
            du = unit(sub(two.mid, sh0)); df = unit(sub(two.end, two.mid));
            // the hinge of the elbow: from the bend itself; for an arm nearly straight, from the way an arm in that direction bends
            var hx = cross(du, df), bent = len(hx), be = hang(du, ct, cf); hin = unit(cross(du, be));
            if (bent > 0.02) hin = unit(mix(hin, mul(hx, 1 / bent), smooth(0.08, 0.4, bent)), hin);
            if (roll) hin = roll(hin, du);
            /* the forearm turns the palm. The more level it is, the more the thumb is on top; hanging, the palm is turned a little
               back; and round something held, the thumb lies along it. The turn is made along the forearm, from nothing at the elbow to
               all of it at the wrist: a bone turns as one, so the hand has the most of it, and a bent elbow the least. An arm all but
               straight turns from the shoulder, too */
            q2 = qmul(frame(df, hin), qinv(R0['al' + k])); var level = smooth(0.25, 0.8, len(off(df, ct))), thumb0 = cross(hin, df);
            pro = towards(ct) * level - sg * (0.35 + 0.40 * (S && S.manner ? S.manner.fist : 0)) * (1 - level) * (1 - h);
            if (hh.thumb && h > 0) pro = lerp(pro, towards(hh.thumb), h * smooth(0.15, 0.5, len(off(unit(hh.thumb), df))));
            qw = qmul(about(df, pro), q2);
            if (reach0 && pass < 4) hand = mix(hand, mix(loose, sub(held, turn(qmul(qw, about(across, F19[18])), add(mul(a.along, reach0[0] * a.palmLen), mul(a.palm, reach0[1] * a.palmLen)))), h), pass ? 0.65 : 1);
          }
          if (RL && (!was1 || gone > 0 || !roll)) RL[k] = { t: S.now, h: turn(qinv(top), hin) };
          function towards(d) { var e = off(d, df), l = len(e); return l > 1e-6 ? clamp(Math.atan2(dot(cross(thumb0, e), df), dot(thumb0, e)), -1.5, 1.5) : 0; }
          var folded = Math.acos(clamp(dot(du, df), -1, 1)), whole = 0.45 * pro * h * (1 - smooth(0.15, 0.7, folded));
          set[a.upper] = qmul(about(du, whole), qmul(frame(du, hin), qinv(R0['au' + k])));
          set[a.lower] = qmul(about(df, whole + (pro - whole) * lerp(0.5, 0.25, smooth(0.4, 1.4, folded))), q2);
          var wv = S && calm > 0 ? Math.sin(2 * PI * (S.phase + 0.5 * k) + 0.6) * 0.10 * (1 - h) * clamp((S.v || 0) / 1.2, 0, 1) * calm : 0;
          // the wrist: loose, it trails the swing of the arm
          set[a.hand] = qmul(qw, about(across, F19[18] + wv));
          // where the elbow or the grip has changed its mind, that is taken gently (js/ease.js)
          if (S && S.eased && M.easeTurn) { var tq = qinv(top); set[a.upper] = qmul(top, M.easeTurn(S, 'u' + k, qmul(tq, set[a.upper]), 0.5)); set[a.lower] = qmul(top, M.easeTurn(S, 'l' + k, qmul(tq, set[a.lower]), 0.6)); set[a.hand] = qmul(top, M.easeTurn(S, 'h' + k, qmul(tq, set[a.hand]), 0.8)); }
          // leant on: the palm on the ground, the fingers forward
          if (ap.press) set[a.hand] = slerp(set[a.hand], qmul(frame(unit(off(ap.press.way, ap.press.up)), mul(ap.press.up, -1)), qinv(frame(a.along, a.palm))), ap.press.on);
          a.fingers.forEach(function (f, fi) {
            var hq = set[a.hand], bo = f.bones, e;
            if (f.name === 'thumb') {
              // the thumb: where it lies, then its two bends, towards the fingers' roots
              var d = unit(add(add(mul(a.along, F19[13]), mul(a.out, F19[14])), mul(a.palm, F19[15]))), t0 = bo.length > 2 ? 0 : 1, base = between(f.seg[0], d), bend = unit(cross(d, unit(add(mul(a.palm, 0.15), mul(a.out, -1))))), done = [0, 0, 0];
              for (e = 0; e < bo.length; e++) {
                // a rest pose has bends of its own: they are taken out first
                var stay = e ? between(turn(done.q, f.seg[e]), turn(done.q, f.seg[e - 1])) : null;
                done.q = e ? qmul(about(bend, F19[15 + Math.min(e + t0, 2)]), qmul(stay, done.q)) : base;
                set[bo[e]] = qmul(hq, done.q);
              }
              return;
            }
            var c = 3 * ({ index: 0, middle: 1, ring: 2, pinky: 3 })[f.name], fan = { index: 0.075, middle: 0, ring: -0.075, pinky: -0.165 }[f.name] * F19[12], b1 = F19[c], b2 = F19[c + 1], b3 = F19[c + 2];
            if (bo.length === 2) b2 += 0.6 * b3; else if (bo.length === 1) b1 += 0.6 * (b2 + b3);
            var acc = qmul(qmul(hq, about(across, b1 - f.rest[0])), about(a.palm, (k ? -1 : 1) * -(fan - f.side)));
            set[bo[0]] = acc;
            for (e = 1; e < bo.length; e++) set[bo[e]] = acc = qmul(acc, about(f.axis, (e === 1 ? b2 : b3) - f.rest[e]));
          });
        }
        return { q: q, t: t };
      };
    }
    // ---------------------------------------------------------------- the clips written into the file
    /* what hangs from it, with bones of its own that no part of the body is: hair, a scarf, a sash (js/trail.js). It moves
       with every pose that comes with a state, by the time that has passed since the last one. */
    function hangOn(model) {
      if (!Trail) return; var b = model.bones, had = {}, solid = [], sp = [b.hips].concat(b.spine || [], b.neck || []), k; function mark(i) { if (i != null) had[i] = true; }
      if (model.creature) model.animated.forEach(mark); else { sp.concat([b.head], b.eyes || []).forEach(mark); [0, 1].forEach(function (e) { ['upper', 'lower', 'foot', 'toe'].forEach(function (r) { mark(b.leg[e][r]); }); ['collar', 'upper', 'lower', 'hand'].forEach(function (r) { mark(b.arm[e][r]); }); b.arm[e].fingers.forEach(function (f) { f.bones.forEach(mark); }); if (b.leg[e].foot != null) solid.push([b.leg[e].upper, b.leg[e].lower], [b.leg[e].lower, b.leg[e].foot]); }); }
      sp = sp.concat(b.head != null ? [b.head] : []).filter(function (i) { return i != null; }); for (k = 1; k < sp.length; k++) solid.push([sp[k - 1], sp[k]]);
      var T = Trail.rig(model.nodes, model.order, model.rest0, function (i) { return !!had[i]; }, solid, (model.height || 1.7 * model.scale) / model.scale); if (!T.chains.length) return; model.trails = T;
      var pose0 = model.pose; model.pose = function (p, S) { var mv = pose0(p, S); if (S && S.t != null) { var C = S.trailing || (S.trailing = {}), dt = C.t == null ? 0 : S.t - C.t; C.t = S.t; Trail.step(T, C, mv, dt > 0 ? Math.min(dt, 0.2) : 0); } return mv; };
    }
    function bake(model, clips, o) {
      var g = model.glb, json = JSON.parse(JSON.stringify(g.json, function (k, v) { return k === 'cache' ? undefined : v; })), parts = [g.bin], size = g.bin.length, nodes = model.nodes, B = model.bones, ids = [B.hips].concat(B.spine, B.neck);
      [B.head, B.eyes[0], B.eyes[1]].forEach(function (i) { ids.push(i); });
      [0, 1].forEach(function (k) { ['upper', 'lower', 'foot', 'toe'].forEach(function (r) { ids.push(B.leg[k][r]); }); ['collar', 'upper', 'lower', 'hand'].forEach(function (r) { ids.push(B.arm[k][r]); }); B.arm[k].fingers.forEach(function (f) { f.bones.forEach(function (i) { ids.push(i); }); }); });
      ids = model.animated || ids.filter(function (i) { return i != null; }); if (model.trails) model.trails.chains.forEach(function (c) { ids = ids.concat(c.bones); });
      if (!o.keep) json.animations = []; json.animations = json.animations || [];
      // the bones stand in the rest pose, each with its own place, turn and size (a matrix cannot be animated)
      model.order.forEach(function (i) {
        if (!model.fromSkin && ids.indexOf(i) < 0) return;
        var par = nodes[i].parent, l = G.split(par < 0 ? model.rest[i] : G.mul(G.inv(model.rest[par]), model.rest[i])), nd = json.nodes[i];
        delete nd.matrix; nd.translation = l.t; nd.rotation = l.r; nd.scale = l.s;
      });
      function put(arr, type, min, max) {
        while (size % 4) { parts.push(new Uint8Array(1)); size++; }
        var u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: u.length }); parts.push(u); size += u.length;
        var a = { bufferView: json.bufferViews.length - 1, componentType: 5126, count: arr.length / (type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4), type: type }; if (min) { a.min = min; a.max = max; }
        json.accessors.push(a); return json.accessors.length - 1;
      }
      var slow = Math.sqrt(model.scale);      // a big body takes its steps slower, a small one faster
      clips.forEach(function (c) {
        var fr = c.loop ? c.frames.concat([c.frames[0]]) : c.frames, m = fr.length, tm = new Float32Array(m), rots = {}, trs = new Float32Array(3 * m), i, an = { name: c.name, channels: [], samplers: [] }, ti;
        for (i = 0; i < m; i++) tm[i] = c.loop ? c.duration * i / (m - 1) : c.duration * i / Math.max(m - 1, 1);
        var moves = fr.map(function (p, e) { return model.pose(p, c.loop ? { t: tm[e], v: c.speed || 0, phase: e / Math.max(m - 1, 1), stats: { run: c.name === 'run' ? 1 : 0 }, lifeNow: 0 } : null); });
        // what hangs is played through until its end leads into its beginning; the clip stays in place, so the air comes towards it
        if (model.trails && m > 2) { var dt = tm[1] - tm[0]; if (c.loop) { Trail.round(model.trails, moves.slice(0, m - 1), dt, [-(c.speed || 0), 0, 0]); moves[m - 1] = moves[0]; } else { var C = {}; for (i = 0; i < 60; i++) Trail.step(model.trails, C, moves[0], i ? 1 / 30 : 0); for (i = 1; i < m; i++) Trail.step(model.trails, C, moves[i], dt); } }
        fr.forEach(function (p, e) {
          var w = model.matrices(moves[e]);
          ids.forEach(function (i) {
            var par = nodes[i].parent, l = par < 0 ? w[i] : G.mul(G.inv(w[par]), w[i]), r = G.quat(l), prev = rots[i];
            if (!prev) prev = rots[i] = new Float32Array(4 * m);
            if (e && prev[4 * e - 4] * r[0] + prev[4 * e - 3] * r[1] + prev[4 * e - 2] * r[2] + prev[4 * e - 1] * r[3] < 0) r = r.map(function (x) { return -x; });
            prev.set(r, 4 * e); if (i === model.bones.hips) trs.set([l[12], l[13], l[14]], 3 * e);
          });
        });
        for (i = 0; i < m; i++) tm[i] *= slow;
        ti = put(tm, 'SCALAR', [0], [tm[m - 1]]);
        Object.keys(rots).forEach(function (i) { an.samplers.push({ input: ti, output: put(rots[i], 'VEC4'), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: +i, path: 'rotation' } }); });
        an.samplers.push({ input: ti, output: put(trs, 'VEC3'), interpolation: 'LINEAR' }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: model.bones.hips, path: 'translation' } });
        an.extras = { loop: !!c.loop, speed: (c.speed || 0) * model.scale / slow, frames: c.frames.length };
        json.animations.push(an);
      });
      var bin = new Uint8Array(size), at = 0; parts.forEach(function (p) { bin.set(p, at); at += p.length; });
      json.buffers = json.buffers && json.buffers.length ? json.buffers : [{}]; json.buffers[0] = { byteLength: size };
      return G.write(json, bin);
    }

    return { open: open, fit: fit, roleOf: roleOf, plain: plain };
  };
});
