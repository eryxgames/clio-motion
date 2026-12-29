// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* A group seen from above, for the panel: the outline, everybody where he is now, and round each the room that is his.

   var draw = StagePlan(canvas);
   draw(g, who, o)      g: what ClioGroup.places gave; who: [{ x, z, h, v }] where each is; o: { near, at: g.at, colors: { ink, muted, line, accent } }
   The way they face is up. */
(function (root) {
  'use strict';
  root.StagePlan = function (cv) {
    return function (g, who, o) {
      var W = cv.clientWidth || 300, H = cv.clientHeight || 170, r = Math.min(window.devicePixelRatio || 1, 2), c = cv.getContext('2d'), col = o.colors, B = g.box, near = o.near, pad = 14 + 6, A = who[0]; if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
      c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, H); if (!A) return;
      var wide = B[3] - B[2] + near, deep = B[1] - B[0] + near, k = Math.min((W - 2 * pad) / wide, (H - 2 * pad) / deep, 60), mx = (B[2] + B[3]) / 2, my = (B[0] + B[1]) / 2; function X(z) { return W / 2 + (z - mx) * k; } function Y(x) { return H / 2 - (x - my) * k; }
      var cs = Math.cos(A.h), sn = Math.sin(A.h), at = who.map(function (p) { var x = p.x - A.x, z = p.z - A.z; return [cs * x + sn * z, -sn * x + cs * z, p.h - A.h]; });
      // the outline goes with all of them, not with the leader alone
      if (o.at && o.at.length === at.length) { var ox = 0, oy = 0; at.forEach(function (p, i) { ox += (p[0] - o.at[i][0]) / at.length; oy += (p[1] - o.at[i][1]) / at.length; }); at.forEach(function (p) { p[0] -= ox; p[1] -= oy; }); }
      c.strokeStyle = col.muted; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); if (g.oval) c.ellipse(X(mx), Y(my), (B[3] - B[2]) / 2 * k, (B[1] - B[0]) / 2 * k, 0, 0, 2 * Math.PI); else if (o.outline) c.rect(X(B[2]), Y(B[1]), (B[3] - B[2]) * k, (B[1] - B[0]) * k); c.stroke(); c.setLineDash([]);
      at.forEach(function (p) { c.beginPath(); c.arc(X(p[1]), Y(p[0]), near / 2 * k, 0, 2 * Math.PI); c.fillStyle = col.line; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1; });
      at.forEach(function (p, i) { var x = X(p[1]), y = Y(p[0]), s = Math.max(3.2, Math.min(6, 0.16 * near * k)); c.fillStyle = i ? col.ink : col.accent; c.save(); c.translate(x, y); c.rotate(p[2]); c.beginPath(); c.moveTo(0, -1.7 * s); c.lineTo(s, 0.9 * s); c.quadraticCurveTo(0, 0.3 * s, -s, 0.9 * s); c.closePath(); c.fill(); c.restore(); });
    };
  };
})(typeof self !== 'undefined' ? self : this);
