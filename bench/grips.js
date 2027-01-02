// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* How a thing is held: the thing seen from his right side, and marks on it that can be dragged - his hands, his shoulder,
   the line he looks along.

   var grips = StageGrips(canvas, { move: function (key, [along, up]) { ... }, pick: function (key) { ... }, done: function () { ... } });
   grips.thing(pos, idx, m, name)    its corners and faces, m from there to along, up, right (metres, column by column), and a name:
                                     the picture is made once for a name
   grips.draw(marks, o)              marks: [{ key, x, y, way: 'x' | 'y' | 'xy', kind: 'hand' | 'rest' | 'eye', low: [x, y] or null, now: [x, y] or null }]
                                     low: where his little finger is; now: where the hand is at this moment; o: { on: key, colors: { ink, muted, line, accent, bg } } */
(function (root) {
  'use strict';
  root.StageGrips = function (cv, o) {
    var W = 680, H = 300, PAD = 44, pic = null, name = '', box = [0, 0, 1, 1], k = 1, marks = [], held = null, off = [0, 0];
    cv.width = W; cv.height = H;
    function X(x) { return W / 2 + (x - (box[0] + box[2]) / 2) * k; } function Y(y) { return H / 2 - (y - (box[1] + box[3]) / 2) * k; }
    // each face once, what is nearer covers what is further, lit from the upper left
    function thing(pos, idx, m, nm) {
      if (nm === name) return; name = nm; var n = pos.length / 3, Q = new Float32Array(3 * n), i, e, lo = [1e9, 1e9], hi = [-1e9, -1e9];
      for (i = 0; i < n; i++) for (e = 0; e < 3; e++) { var v = m[e] * pos[3 * i] + m[4 + e] * pos[3 * i + 1] + m[8 + e] * pos[3 * i + 2] + m[12 + e]; Q[3 * i + e] = v; if (e < 2) { lo[e] = Math.min(lo[e], v); hi[e] = Math.max(hi[e], v); } }
      box = [lo[0], lo[1], hi[0], hi[1]]; k = Math.min((W - 2 * PAD) / Math.max(hi[0] - lo[0], 1e-3), (H - 2 * PAD) / Math.max(hi[1] - lo[1], 1e-3)); pic = document.createElement('canvas'); pic.width = W; pic.height = H;
      var c = pic.getContext('2d'), px = c.createImageData(W, H), Z = new Float32Array(W * H).fill(-1e9);
      for (i = 0; i < idx.length; i += 3) {
        var a = 3 * idx[i], b = 3 * idx[i + 1], d = 3 * idx[i + 2], ax = X(Q[a]), ay = Y(Q[a + 1]), bx = X(Q[b]), by = Y(Q[b + 1]), dx = X(Q[d]), dy = Y(Q[d + 1]), A = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay); if (Math.abs(A) < 1e-6) continue;
        var ux = Q[b] - Q[a], uy = Q[b + 1] - Q[a + 1], uz = Q[b + 2] - Q[a + 2], vx = Q[d] - Q[a], vy = Q[d + 1] - Q[a + 1], vz = Q[d + 2] - Q[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; if (nz < 0) l = -l;
        var g = Math.max(0.1, Math.min(1, 0.42 + 0.34 * (-0.35 * nx + 0.72 * ny + 0.6 * nz) / l)), y, x;
        for (y = Math.max(0, Math.floor(Math.min(ay, by, dy))); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by, dy))); y++) for (x = Math.max(0, Math.floor(Math.min(ax, bx, dx))); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, dx))); x++) {
          var wa = ((bx - x) * (dy - y) - (dx - x) * (by - y)) / A, wb = ((dx - x) * (ay - y) - (ax - x) * (dy - y)) / A, wc = 1 - wa - wb; if (wa < -0.001 || wb < -0.001 || wc < -0.001) continue; var z = wa * Q[a + 2] + wb * Q[b + 2] + wc * Q[d + 2], q = y * W + x; if (z <= Z[q]) continue; Z[q] = z; px.data[4 * q] = 232 * g; px.data[4 * q + 1] = 238 * g; px.data[4 * q + 2] = 235 * g; px.data[4 * q + 3] = 255; }
      }
      c.putImageData(px, 0, 0);
    }
    function draw(L, q) {
      marks = L; var c = cv.getContext('2d'), col = q.colors; c.clearRect(0, 0, W, H); if (!pic) return; c.drawImage(pic, 0, 0); c.lineCap = 'round'; c.lineJoin = 'round';
      L.forEach(function (m, i) {
        var x = X(m.x), y = Y(m.y), on = m.key === q.on, hue = m.kind === 'hand' ? col.accent : m.kind === 'rest' ? col.ink : col.muted;
        if (m.kind === 'eye') { c.setLineDash([9, 8]); c.lineWidth = 2; c.strokeStyle = hue; c.beginPath(); c.moveTo(Math.min(x, 20), y); c.lineTo(W - 12, y); c.stroke(); c.setLineDash([]); }
        if (m.low) { var lx = X(m.low[0]), ly = Y(m.low[1]), l = Math.hypot(lx - x, ly - y) || 1; lx = x + (lx - x) / l * 52; ly = y + (ly - y) / l * 52; c.lineWidth = 10; c.strokeStyle = col.bg; c.beginPath(); c.moveTo(x, y); c.lineTo(lx, ly); c.stroke(); c.lineWidth = 6; c.strokeStyle = hue; c.stroke(); }
        if (m.now && Math.hypot(X(m.now[0]) - x, Y(m.now[1]) - y) > 7) { c.lineWidth = 3; c.strokeStyle = hue; c.beginPath(); c.arc(X(m.now[0]), Y(m.now[1]), 13, 0, 7); c.stroke(); }
        c.beginPath(); c.arc(x, y, on ? 21 : 17, 0, 7); c.fillStyle = hue; c.fill(); c.lineWidth = on ? 5 : 3; c.strokeStyle = col.bg; c.stroke(); c.fillStyle = col.bg; c.font = '600 21px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), x, y + 1);
      });
    }
    function at(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H, r.width ? W / r.width : 1]; }
    cv.addEventListener('pointerdown', function (e) {
      var p = at(e), best = 30 * p[2], hit = null; marks.forEach(function (m) { var d = Math.hypot(X(m.x) - p[0], Y(m.y) - p[1]); if (d < best) { best = d; hit = m; } }); if (!hit) return;
      held = hit.key; off = [X(hit.x) - p[0], Y(hit.y) - p[1]]; cv.setPointerCapture(e.pointerId); e.preventDefault(); o.pick(held);
    });
    cv.addEventListener('pointermove', function (e) { if (!held) return; var p = at(e); o.move(held, [(p[0] + off[0] - W / 2) / k + (box[0] + box[2]) / 2, (H / 2 - p[1] - off[1]) / k + (box[1] + box[3]) / 2]); });
    ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { if (held) { held = null; o.done(); } }); });
    return { thing: thing, draw: draw, get box() { return box; }, get held() { return held; } };
  };
})(window);
