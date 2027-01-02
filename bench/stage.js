// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Model Stage: a model from elsewhere (.glb, with a skeleton) moved live by the motion core. */
(function () {
  'use strict';
  var M = MotionCore, Tools = ClioTools(M), Group = ClioGroup, Alive = ClioAlive(ClioGlb), Wheels = ClioWheels(ClioGlb), Rider = ClioRider(M), Tents = ClioTentacles(ClioGlb), Swarm = null, Ride = null, Sites = StageSites(M, Tools), R = GaitRig, G = ClioGlb, B = GaitBake(M, R), Models = ClioModel(M, G), Fall = ClioFall(M), Rise = ClioRise(M), Stumble = ClioStumble(M), Ease = ClioEase(M), Props = ClioProps(M), Wings = ClioWings(M), Winged = ClioWinged(M, Wings), Fence = GaitFence;
  function $(id) { return document.getElementById(id); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function note(t, bad) { $('note').hidden = !t; $('note').textContent = t; $('note').classList.toggle('bad', !!bad); }

  // ------------------------------------------------------------- drawing
  var cv = $('view'), gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { note('This page draws with WebGL 2, which this browser does not offer.', true); return; }
  gl.getExtension('EXT_color_buffer_float');
  function program(vs, fs) {
    var p = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var o = gl.createShader(s[0]); gl.shaderSource(o, '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n' + s[1]); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o);
    });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), i; for (i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }
  // the light: a sun with a soft-edged shadow, the sky above and the floor's own colour from below
  // (uFlash: where a shot lights things up just now, and how strongly)
  var LIT = 'uniform vec3 uSun, uEye, uSky, uFloor, uFog; uniform sampler2DShadow uShade; uniform float uFar; uniform vec4 uFlash;\n' +
    'vec3 shot(vec3 n, vec3 p) { if (uFlash.w <= 0.) return vec3(0.); vec3 d = uFlash.xyz - p; float r = dot(d, d) * 1156. / (uFar * uFar); return vec3(1., .66, .32) * uFlash.w * (.85 * max(dot(n, normalize(d)), 0.) + .10) / (.12 + r); }\n' +
    'float shade(vec4 s, float nl) { vec3 q = s.xyz / s.w * .5 + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. || q.z > 1.) return 1.; float b = mix(.004, .0012, nl), v = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) v += texture(uShade, vec3(q.xy + vec2(i, j) * 1.3 / 2048., q.z - b)); return v / 9.; }\n' +
    'vec3 light(vec3 c, vec3 n, vec3 p, float sh, float rough) { float nl = max(dot(n, uSun), 0.), up = n.y * .5 + .5; vec3 v = normalize(uEye - p), h = normalize(v + uSun); float sp = pow(max(dot(n, h), 0.), mix(90., 12., rough)) * mix(.45, .06, rough), rim = pow(1. - max(dot(n, v), 0.), 3.) * .22;\n' +
    ' return c * (mix(uFloor, uSky, up) * .62 + vec3(1., .96, .9) * nl * sh * .92 + shot(n, p)) + vec3(1., .97, .92) * sp * nl * sh + uSky * rim * up; }\n' +
    // what bare metal throws back: the sky, the floor and the line between them, the sharper the smoother it is
    'vec3 mirror(vec3 c, vec3 n, vec3 p, float ro) { vec3 v = normalize(uEye - p), r = reflect(-v, n), h = normalize(v + uSun); float w = mix(.06, .9, ro), k = smoothstep(-w, w, r.y + .05); return c * (mix(uFloor * .55, uSky * 1.25, k) * .95 + vec3(1., .95, .88) * pow(max(dot(n, h), 0.), mix(220., 10., ro)) * mix(2.2, .35, ro)); }\n' +
    'vec3 out3(vec3 c, vec3 p) { float f = smoothstep(uFar * .45, uFar, length(p.xz - uEye.xz)); return mix(pow(c, vec3(1. / 2.2)), uFog, f); }\n';
  var SKIN = 'uniform highp sampler2D uJ; uniform int uRow; mat4 bone(uint i) { int c = int(i) * 4; return mat4(texelFetch(uJ, ivec2(c, uRow), 0), texelFetch(uJ, ivec2(c + 1, uRow), 0), texelFetch(uJ, ivec2(c + 2, uRow), 0), texelFetch(uJ, ivec2(c + 3, uRow), 0)); }\n';
  var body = program('layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec4 aC; layout(location=4) in uvec4 aJ; layout(location=5) in vec4 aW; uniform mat4 uVP, uSVP, uM; uniform bool uSkinned; out vec3 vN, vP; out vec2 vT; out vec4 vC, vS;\n' + SKIN +
    'void main() { mat4 m = uM; if (uSkinned) { float w = aW.x + aW.y + aW.z + aW.w; m = uM * (bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w) * (1. / max(w, 1e-5)); } vec4 p = m * vec4(aP, 1.); vP = p.xyz / p.w; vN = mat3(m) * aN; vT = aT; vC = aC; vS = uSVP * vec4(vP, 1.); gl_Position = uVP * vec4(vP, 1.); }',
    LIT + 'in vec3 vN, vP; in vec2 vT; in vec4 vC, vS; uniform sampler2D uTex, uBump, uOrm, uLamp; uniform bool uHasTex, uHasBump, uHasOrm, uHasLamp, uTwo; uniform vec4 uCol; uniform float uCut, uRough, uMetal; uniform vec3 uGlow; out vec4 o;\n' +
    'void main() { vec4 c = uCol * vec4(vC.rgb, vC.a); if (uHasTex) { vec4 t = texture(uTex, vT); c *= vec4(pow(t.rgb, vec3(2.2)), t.a); } if (c.a < uCut) discard; vec3 n = normalize(vN); if (uTwo) { if (dot(n, uEye - vP) < 0.) n = -n; } else if (!gl_FrontFacing) n = -n;\n' +
    ' if (uHasBump) { vec3 q = texture(uBump, vT).xyz * 2. - 1.; vec3 e1 = dFdx(vP), e2 = dFdy(vP); vec2 a = dFdx(vT), b = dFdy(vT); vec3 t = cross(e2, n) * a.x + cross(n, e1) * b.x, s = cross(e2, n) * a.y + cross(n, e1) * b.y; float k = inversesqrt(max(max(dot(t, t), dot(s, s)), 1e-20)); n = normalize(mat3(t * k, -s * k, n) * q); }\n' +
    ' float ro = uRough, me = 0., ao = 1.; if (uHasOrm) { vec3 q = texture(uOrm, vT).rgb; ao = mix(1., q.r, .8); ro = clamp(uRough * q.g, .12, 1.); me = uMetal * q.b; } vec3 gl = uGlow; if (uHasLamp) gl *= pow(texture(uLamp, vT).rgb, vec3(2.2));\n' +
    ' vec3 l = light(c.rgb * (1. - .72 * me), n, vP, shade(vS, max(dot(n, uSun), 0.)), ro) * mix(1., ao, .75); if (me > 0.) l += me * ao * mirror(c.rgb, n, vP, ro);\n' +
    ' o = vec4(out3(l + gl, vP), 1.); }');
  var dark = program('layout(location=0) in vec3 aP; layout(location=4) in uvec4 aJ; layout(location=5) in vec4 aW; uniform mat4 uVP, uM; uniform bool uSkinned;\n' + SKIN + 'void main() { mat4 m = uM; if (uSkinned) { float w = aW.x + aW.y + aW.z + aW.w; m = uM * (bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w) * (1. / max(w, 1e-5)); } gl_Position = uVP * (m * vec4(aP, 1.)); }', 'void main() {}');
  // our own simple shapes: capsules, each an instance: its two ends, its radius, its colour
  var CAPV = 'layout(location=0) in vec4 aQ; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec3 iC; void spot(out vec3 p, out vec3 n) { vec3 d = iB.xyz - iA.xyz; float l = length(d); vec3 y = l > 1e-5 ? d / l : vec3(0, 1, 0), x = normalize(abs(y.y) < .9 ? cross(y, vec3(0, 1, 0)) : cross(y, vec3(1, 0, 0))), z = cross(x, y); n = x * aQ.x + y * aQ.y + z * aQ.z; p = mix(iA.xyz, iB.xyz, aQ.w) + n * iA.w; }\n';
  var caps = program(CAPV + 'uniform mat4 uVP, uSVP; out vec3 vN, vP, vC; out vec4 vS; void main() { vec3 p, n; spot(p, n); vP = p; vN = n; vC = iC; vS = uSVP * vec4(p, 1.); gl_Position = uVP * vec4(p, 1.); }', LIT + 'in vec3 vN, vP, vC; in vec4 vS; out vec4 o; void main() { vec3 n = normalize(vN); o = vec4(out3(light(vC, n, vP, shade(vS, max(dot(n, uSun), 0.)), .7), vP), 1.); }');
  var capsDark = program(CAPV + 'uniform mat4 uVP; void main() { vec3 p, n; spot(p, n); gl_Position = uVP * vec4(p, 1.); }', 'void main() {}');
  var floor = program('layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP, uSVP; out vec3 vP, vN; out vec4 vS; void main() { vP = aP; vN = aN; vS = uSVP * vec4(aP, 1.); gl_Position = uVP * vec4(aP, 1.); }',
    LIT + 'in vec3 vP, vN; in vec4 vS; uniform vec3 uCol, uLine; uniform float uCell; out vec4 o; float grid(vec2 p, float w) { vec2 f = fwidth(p), d = abs(fract(p - .5) - .5) / max(f, 1e-4); return (1. - clamp(min(d.x, d.y) - w, 0., 1.)) * (1. - smoothstep(.25, .8, max(f.x, f.y))); }\n' +
    'void main() { vec3 n = normalize(vN); float sh = shade(vS, max(dot(n, uSun), 0.)); vec3 c = mix(uCol, uLine, max(grid(vP.xz / uCell, .0) * .55, grid(vP.xz / uCell * .2, .4) * .8)); c *= mix(uSky, vec3(1.), .5) * .5 + .62 * max(dot(n, uSun), 0.) / uSun.y * mix(.18, 1., sh) + shot(n, vP); o = vec4(out3(c, vP), 1.); }');
  var line = program('layout(location=0) in vec3 aP; uniform mat4 uVP; void main() { gl_Position = uVP * vec4(aP, 1.); gl_PointSize = 7.; }', 'uniform vec4 uCol; out vec4 o; void main() { o = uCol; }');

  // the flash at a muzzle (0 a star, 1 a tongue along the barrel) and its smoke (2): small pictures that face the eye
  var puff = program('layout(location=0) in vec2 aQ; layout(location=1) in vec4 iP; layout(location=2) in vec4 iD; layout(location=3) in vec4 iC; layout(location=4) in float iS; uniform mat4 uVP; uniform vec3 uEye; out vec2 vQ; out vec4 vC; flat out float vK, vS;\n' +
    'void main() { vec3 p; if (iD.w > .5 && iD.w < 1.5) { vec3 s = normalize(cross(iD.xyz, uEye - iP.xyz)); p = iP.xyz + iD.xyz * (aQ.y * .5 + .5) + s * aQ.x * iP.w; } else { vec3 f = normalize(uEye - iP.xyz), x = normalize(cross(vec3(0, 1, 0), f)), y = cross(f, x); float c = cos(iS), s = sin(iS); vec2 q = mat2(c, s, -s, c) * aQ * iP.w; p = iP.xyz + x * q.x + y * q.y + f * iP.w * .15; } vQ = aQ; vC = iC; vK = iD.w; vS = iS; gl_Position = uVP * vec4(p, 1.); }',
    'in vec2 vQ; in vec4 vC; flat in float vK, vS; out vec4 o; void main() { float r = length(vQ), v; vec3 c = vC.rgb; if (vK < .5) { float a = atan(vQ.y, vQ.x), e = .42 + .58 * pow(abs(cos(a * 2.5 + vS)), 4.) * (.7 + .3 * sin(vS * 7. + a)); v = pow(clamp(1. - r / e, 0., 1.), .8); c = mix(c, vec3(1., .97, .85), smoothstep(.25, .8, v)); } else if (vK < 1.5) { float y = vQ.y * .5 + .5, w = (.18 + .75 * sin(3.14 * pow(y, .55))) * (1. - y * y); v = clamp(1. - abs(vQ.x) / max(w, .01), 0., 1.) * (1. - y); v = pow(v, .7); c = mix(c, vec3(1., .95, .8), smoothstep(.35, .8, v)); }\n' +
    ' else { v = pow(clamp(1. - r, 0., 1.), 1.4) * (.8 + .2 * sin(vQ.x * 5. + vS) * sin(vQ.y * 4. + vS * 2.)); o = vec4(c, 1.) * v * vC.a; return; } o = vec4(c * v, v * .65) * vC.a; }');
  // what a blade leaves behind it in the eye, and in a camera: a thin veil over where it has just been
  var veil = program('layout(location=0) in vec4 aP; uniform mat4 uVP; out float vA; void main() { vA = aP.w; gl_Position = uVP * vec4(aP.xyz, 1.); }', 'in float vA; uniform vec3 uCol; out vec4 o; void main() { o = vec4(uCol, 1.) * vA; }'), veilVao = null, veilBuf = null;
  var mm = G.mul;
  function persp(f, a, n, fr, sx, sy) { var t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, -(sx || 0), -(sy || 0), (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0]; }
  function look(e, c) {
    function un(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; } function cr(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; } function dt(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    var z = un([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = un(cr([0, 1, 0], z)), y = cr(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, e), -dt(y, e), -dt(z, e), 1];
  }
  function ortho(w, h, n, f) { return [1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (n + f) / (n - f), 1]; }

  // the shadow's picture
  var SH = 2048, shTex = gl.createTexture(), shFb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  function attr(loc, data, size, type, asInt, norm) {
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc);
    if (asInt) gl.vertexAttribIPointer(loc, size, type, 0, 0); else gl.vertexAttribPointer(loc, size, type, !!norm, 0, 0); return b;
  }
  // a capsule of 12 by 8: a direction on the ball, and which end it belongs to
  var capVao = gl.createVertexArray(), capN = 0, capInst = gl.createBuffer(); (function () {
    var v = [], ix = [], a, r, N = 18, K = 8; for (r = 0; r <= 2 * K + 1; r++) { var top = r > K, q = (top ? r - 1 - K : r - K) / K * Math.PI / 2; for (a = 0; a <= N; a++) { var t = a / N * 2 * Math.PI; v.push(Math.cos(q) * Math.cos(t), Math.sin(q), Math.cos(q) * Math.sin(t), top ? 1 : 0); } }
    for (r = 0; r < 2 * K + 1; r++) for (a = 0; a < N; a++) { var i = r * (N + 1) + a; ix.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2); }
    capN = ix.length; gl.bindVertexArray(capVao); attr(0, new Float32Array(v), 4, gl.FLOAT); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, capInst); [[1, 4, 0], [2, 4, 16], [3, 3, 32]].forEach(function (q) { gl.enableVertexAttribArray(q[0]); gl.vertexAttribPointer(q[0], q[1], gl.FLOAT, false, 44, q[2]); gl.vertexAttribDivisor(q[0], 1); }); gl.bindVertexArray(null);
  })();
  var lineBuf = gl.createBuffer(), lineVao = gl.createVertexArray(); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  // ------------------------------------------------------------- the ground
  var land = { kind: 'flat', vao: gl.createVertexArray(), p: gl.createBuffer(), n: gl.createBuffer(), i: gl.createBuffer(), count: 0, at: null, N: 120, cell: 0.35 };
  function height(x, z) {
    if (land.kind === 'flat') return 0;
    if (land.kind === 'rough') return 0.10 * Math.sin(x / 1.7) + 0.07 * Math.sin(z / 1.3 + 1) + 0.05 * Math.sin(x / 0.67 + 1.3) * Math.sin(z / 0.9);
    if (land.kind === 'hills') return 1.1 * Math.sin(x / 5.2) * Math.cos(z / 6.1);
    var q = Math.abs(((x + 1000) % 12) - 6); return 0.17 * clamp(Math.floor((6 - q - 1.6) / 0.29) + 1, 0, 10);
  }
  function layLand(cx, cz) {
    var stairs = land.kind === 'stairs', c = stairs ? 0.0725 : land.cell, cy = stairs ? 0.7 : land.cell, N = stairs ? 420 : land.N, Nz = stairs ? 40 : N, x0 = Math.round(cx / c) * c - N * c / 2, z0 = Math.round(cz / cy) * cy - Nz * cy / 2, k = x0 + ' ' + z0 + land.kind;
    if (Math.abs((land.cx == null ? 1e9 : land.cx) - cx) < 3 && Math.abs(land.cz - cz) < 3 && land.at === land.kind) return;
    land.at = land.kind; land.cx = cx; land.cz = cz; k = 0;
    var P = new Float32Array((N + 1) * (Nz + 1) * 3), Q = new Float32Array(P.length), I = new Uint32Array(N * Nz * 6), i, j, e = 0.02;
    for (j = 0; j <= Nz; j++) for (i = 0; i <= N; i++) { var x = x0 + i * c, z = z0 + j * cy, nx = stairs ? 0 : -(height(x + e, z) - height(x - e, z)) / (2 * e), nz = -(height(x, z + e) - height(x, z - e)) / (2 * e), l = Math.sqrt(nx * nx + nz * nz + 1); P[k] = x; P[k + 1] = height(x, z); P[k + 2] = z; Q[k] = nx / l; Q[k + 1] = 1 / l; Q[k + 2] = nz / l; k += 3; }
    k = 0; for (j = 0; j < Nz; j++) for (i = 0; i < N; i++) { var a = j * (N + 1) + i; I[k++] = a; I[k++] = a + N + 1; I[k++] = a + 1; I[k++] = a + 1; I[k++] = a + N + 1; I[k++] = a + N + 2; }
    gl.bindVertexArray(land.vao);
    [[land.p, P, 0], [land.n, Q, 1]].forEach(function (b) { gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, b[1], gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(b[2]); gl.vertexAttribPointer(b[2], 3, gl.FLOAT, false, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, land.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.DYNAMIC_DRAW); gl.bindVertexArray(null); land.count = I.length;
  }
  // a creature is framed by its length where it is longer than it is high
  function beast() { return !!(model && model.creature); }
  function riding() { return !!Ride && Ride.on(); }      // he sits on something: bench/ride.js
  function driven() { return !!(model && model.drives && !model.tent); }      // on wheels: js/wheels.js moves it
  function tented() { return !!(model && model.tent); }      // nothing but arms: js/tentacles.js moves it, bench/swarm.js has what is round it
  function longNow() { if (model.long) return model.long; var z = [1e9, -1e9]; model.glb.json.meshes.forEach(function (m) { m.primitives.forEach(function (p) { var a = model.glb.json.accessors[p.attributes.POSITION]; if (a.min) { z[0] = Math.min(z[0], a.min[2]); z[1] = Math.max(z[1], a.max[2]); } }); }); model.ahead = 0.5 * (z[0] + z[1]); return (model.long = z[1] - z[0]); }
  function tallNow() { if (beast()) return model.span || (model.span = Math.max(model.height, (driven() ? 1.2 : 0.8) * longNow(), model.flies ? 0.84 * model.character.wing.span : 0) / 1.76); return model && model.height ? clamp(model.height / model.scale / 1.76, 0.8, 1.8) : 1; }

  // ------------------------------------------------------------- the model
  var model = null, shapes = [], jTex = gl.createTexture(), jData = null, jW = 0, jH = 0;
  function texture(im, srgb) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); var an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; }
  function normals(p, ix) {
    var n = new Float32Array(p.length), i, k; for (i = 0; i < ix.length; i += 3) { var a = 3 * ix[i], b = 3 * ix[i + 1], c = 3 * ix[i + 2], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; [a, b, c].forEach(function (q) { n[q] += x; n[q + 1] += y; n[q + 2] += z; }); } return n;
  }
  function build(mo) {
    var g = mo.glb, j = g.json, wait = [], tex = {}, out = [], corners = 0, faces = 0;
    function image(ti) {
      if (tex[ti]) return tex[ti]; var tx = j.textures[ti], src = tx.source != null ? tx.source : tx.extensions && (tx.extensions.EXT_texture_webp || {}).source, im = src != null ? g.image(src) : null, h = tex[ti] = { t: null };
      if (im) wait.push(createImageBitmap(new Blob([im.bytes], { type: im.mime }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(function (b) { h.t = texture(b); }, function () { })); return h;
    }
    mo.nodes.forEach(function (nd, ni) {
      if (nd.mesh == null) return;
      j.meshes[nd.mesh].primitives.forEach(function (pr) {
        if (pr.mode != null && pr.mode !== 4 || pr.attributes.POSITION == null) return;
        var at = pr.attributes, P = g.array(at.POSITION), n = P.length / 3, ix = pr.indices != null ? g.array(pr.indices) : null, i, mt = pr.material != null ? j.materials[pr.material] : {}, pb = mt.pbrMetallicRoughness || {}, vao = gl.createVertexArray(), sk = nd.skin != null && at.JOINTS_0 != null;
        if (!ix) { ix = new Uint32Array(n); for (i = 0; i < n; i++) ix[i] = i; }
        gl.bindVertexArray(vao); attr(0, P, 3, gl.FLOAT); attr(1, at.NORMAL != null ? g.array(at.NORMAL) : normals(P, ix), 3, gl.FLOAT);
        if (at.TEXCOORD_0 != null) attr(2, Float32Array.from(g.array(at.TEXCOORD_0)), 2, gl.FLOAT);
        if (at.COLOR_0 != null) { var C = g.array(at.COLOR_0), w = j.accessors[at.COLOR_0].type === 'VEC3' ? 3 : 4, D = new Float32Array(4 * n), un = C instanceof Float32Array ? 1 : C instanceof Uint8Array ? 1 / 255 : 1 / 65535; for (i = 0; i < n; i++) { D[4 * i] = C[w * i] * un; D[4 * i + 1] = C[w * i + 1] * un; D[4 * i + 2] = C[w * i + 2] * un; D[4 * i + 3] = w === 4 ? C[w * i + 3] * un : 1; } attr(3, D, 4, gl.FLOAT); } else gl.vertexAttrib4f(3, 1, 1, 1, 1);
        if (sk) { attr(4, Uint16Array.from(g.array(at.JOINTS_0)), 4, gl.UNSIGNED_SHORT, true); attr(5, Float32Array.from(g.array(at.WEIGHTS_0)), 4, gl.FLOAT); }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); ix = ix instanceof Uint8Array ? Uint16Array.from(ix) : ix; gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null); corners += n; faces += ix.length / 3;
        var sg = mt.extensions && mt.extensions.KHR_materials_pbrSpecularGlossiness;
        out.push({ vao: vao, n: ix.length, type: ix instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, node: ni, skin: sk ? nd.skin : -1, color: at.COLOR_0 != null, col: (sg && sg.diffuseFactor) || pb.baseColorFactor || [1, 1, 1, 1], tex: pb.baseColorTexture ? image(pb.baseColorTexture.index) : sg && sg.diffuseTexture ? image(sg.diffuseTexture.index) : null, bump: mt.normalTexture ? image(mt.normalTexture.index) : null, cut: mt.alphaMode === 'MASK' ? (mt.alphaCutoff != null ? mt.alphaCutoff : 0.5) : mt.alphaMode === 'BLEND' ? 0.35 : 0, two: !!mt.doubleSided, rough: pb.roughnessFactor != null ? pb.roughnessFactor : pb.metallicRoughnessTexture ? 1 : 0.8, metal: pb.metallicFactor != null ? pb.metallicFactor : 1, orm: pb.metallicRoughnessTexture ? image(pb.metallicRoughnessTexture.index) : null, lamp: mt.emissiveTexture ? image(mt.emissiveTexture.index) : null, glow: mt.emissiveFactor || [0, 0, 0] });
      });
    });
    return Promise.all(wait).then(function () { return { shapes: out, corners: corners, faces: faces }; });
  }

  // ------------------------------------------------------------- who is on the stage
  var set = { clip: '', speed: 1.4, steer: 0, life: 1, crouch: 0, gape: 0, high: 0.6, wear: '', n: 1, show: 'model', kit: 'hands', seed: 7, watch: true, slow: false, paused: false, down: false, bones: false, blow: { push: 220, from: 'front', at: 'chest', out: false, up: true, way: '', pace: 1 }, way: '', heed: 0.3, manner: '', much: 1, chosen: false, heavy: 1, ease: 1, aim: false, group: { shape: 'loose', near: 0, far: 0, wide: 0, deep: 0 }, foe: '', foeKit: '', stance: '', home: false, work: true, shoulder: false, site: '', tempo: 1, gun: false, twin: false, kick: 1, grips: {}, grip: '', springs: 1, holds: 1, brake: false, arms: { style: '', nerve: null, stretch: null, firm: null }, around: '', prey: '', hunts: true, ride: '', gaze: '', drawn: false, firing: false, mark: 'behind', chase: true, fly: false }, env = { terrain: height }, tr = null, tr2 = null, cast = [], STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1, ease: 1 };
  var cam = { yaw: 0.75, pit: 0.12, dist: 3.6, at: [0, 0.9, 0], dt: 0 };
  /* What lies in his way: things to fall over and places to slip on, one after another, laid a few steps ahead of him as he
     goes. Whether he sees them is his affair (heed). */
  var field = { things: [], wet: [], seen: [], went: 0, next: 0, n: 0, last: null };
  function clearField() { field = { things: [], wet: [], seen: [], went: 0, next: 1.2, n: 0, last: null }; }
  function strew(S) {
    if (!set.way || beast() || riding()) { var hold = 0.7 * set.holds; env.things = null; env.friction = (driven() || riding()) && set.holds < 1 ? function () { return hold; } : null; if (field.n) clearField(); return; } var i, at = [S.px, S.pz], g = 1;
    if (!env.things || env.things !== field.things) { env.things = field.things; env.friction = function (x, z) { for (var i = 0; i < field.wet.length; i++) { var w = field.wet[i], a = x - w.x, b = z - w.z; if (a * a + b * b < w.r * w.r) return w.friction; } return 0.7; }; }
    if (field.last) field.went += Math.hypot(at[0] - field.last[0], at[1] - field.last[1]); field.last = at; if (S.mode !== 'ground' || field.went < field.next) return;
    var n = field.n++, r = Math.abs(Math.sin(12.9898 * (n + 1) + 78.233 * set.seed) * 43758.5453) % 1, r2 = Math.abs(Math.sin(39.346 * (n + 1) + 11.135 * set.seed) * 24634.6345) % 1, wet = set.way === 'wet' || set.way === 'both' && (n + set.seed) % 2 === 1, ahead = 3.0 + 0.55 * S.v, h = S.h, x = at[0], z = at[1], om = Math.abs(S.om) > 0.02 ? S.om : 0;
    for (i = 0; i < 12; i++) { h += om * ahead / Math.max(S.v, 0.4) / 12; x += Math.cos(h) * ahead / 12; z += Math.sin(h) * ahead / 12; }
    var kind = wet ? ['ice', 'puddle'][Math.floor(2 * r)] : ['log', 'crate', 'kerb', 'stone'][Math.floor(4 * r)], side = kind === 'stone' ? 0.10 : 0.25 * (r2 - 0.5), D = wet ? Props.WET[kind] : Props.LIES[kind]; x -= Math.sin(h) * side; z += Math.cos(h) * side; var yaw = h + 0.5 * (r2 - 0.5);
    if (wet) { field.wet.push({ x: x, z: z, r: D.r, friction: D.friction }); if (field.wet.length > 4) field.wet.shift(); }
    else { var slot = field.things.length < 6 ? field.things.length : field.turn = ((field.turn == null ? -1 : field.turn) + 1) % 6; field.things[slot] = { at: [x, z], size: D.size, yaw: yaw }; }
    field.seen.push({ kind: kind, x: x, z: z, yaw: yaw }); if (field.seen.length > 9) field.seen.shift(); field.next = field.went + ahead + 2.2 + 2.0 * r2;
  }
  function scenery() { return field.seen.map(function (o) { var c = Math.cos(o.yaw), s = Math.sin(o.yaw); return { kind: o.kind, part: 'scene', m: [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, o.x, height(o.x, o.z), o.z, 1] }; }); }
  /* A weapon somebody brought: its shapes, what was found out about it, and what he says otherwise (o). While it is in use it takes
     the place of the built-in one of its kind, in the character's hands (ch.things) and in the picture. */
  var gun = null, KITOF = { get pistol() { return set.twin ? 'pistols' : 'pistol'; }, rifle: 'rifle', shotgun: 'shotgun', launcher: 'rpg', chaingun: 'chaingun' };
  function measureGun() { gun.t = ClioThing.read(gun.pos, gun.idx, gun.o); }
  function arm(ch) {
    ch.things = gun && set.gun ? {} : null; if (ch.things) ch.things[gun.t.like] = ClioThing.numbers(gun.t);
    if (set.kick !== 1) (M.KITS[set.kit].props || []).forEach(function (k) { var D = M.PROPS[k]; if (D.kick) { ch.things = ch.things || {}; var T = ch.things[k] || (ch.things[k] = {}); T.kick = (T.kick || D.kick) * set.kick; T.rise = (T.rise || D.rise) * set.kick; } });
    (M.KITS[set.kit].props || []).forEach(function (k) { var g = set.grips[k], T; if (!g || gun && set.gun && gun.t.like === k) return; ch.things = ch.things || {}; T = ch.things[k] || (ch.things[k] = {}); Object.keys(g).forEach(function (e) { T[e] = g[e]; }); });      // (how somebody set that a thing of ours is held)
    if (ch.broad) M.bulk(ch, ch.broad); return ch; }
  function openGun(g, name) {
    var world = [], pos = [], idx = []; g.order.forEach(function (i) { var n = g.nodes[i], m = G.mat(n.t, n.r, n.s); world[i] = n.parent < 0 ? m : G.mul(world[n.parent], m); });
    g.nodes.forEach(function (n, i) { if (n.mesh == null) return; g.json.meshes[n.mesh].primitives.forEach(function (p) { if (p.mode != null && p.mode !== 4) return; var P = g.array(p.attributes.POSITION), I = p.indices != null ? g.array(p.indices) : null, at = pos.length / 3, w = world[i], e, c = I ? I.length : P.length / 3; for (e = 0; e < P.length; e += 3) pos.push(w[0] * P[e] + w[4] * P[e + 1] + w[8] * P[e + 2] + w[12], w[1] * P[e] + w[5] * P[e + 1] + w[9] * P[e + 2] + w[13], w[2] * P[e] + w[6] * P[e + 1] + w[10] * P[e + 2] + w[14]); for (e = 0; e < c; e++) idx.push(at + (I ? I[e] : e)); }); });
    if (!idx.length) throw new Error('There is no shape in this file.');
    return build({ glb: g, nodes: g.nodes }).then(function (r) {
      gun = { glb: g, name: name.replace(/\.glb$/i, ''), pos: pos, idx: idx, shapes: r.shapes, faces: r.faces, world: world, o: Object.assign({}, (g.json.asset && g.json.asset.extras && g.json.asset.extras.clio || {}).thing) }; measureGun(); set.gun = true; useGun();
      note('It is held as ' + { pistol: set.twin ? 'a pistol, one in each hand' : 'a pistol, in both hands', rifle: 'a rifle', shotgun: 'a shotgun', launcher: 'a launcher', chaingun: 'a chaingun' }[gun.t.like] + ', ' + gun.t.len.toFixed(2) + ' m long and ' + gun.t.mass.toFixed(1) + ' kg.' + (gun.t.sure < 0.12 ? ' Which end is the muzzle was hard to tell: turn it round if it is wrong.' : '') + (r.faces > 60000 ? ' With ' + r.faces.toLocaleString('en') + ' faces it is heavy for a game: CLIo Rig makes it light.' : '')); window.StageReady = (window.StageReady || 0) + 1;
    });
  }
  function useGun() { if (beast()) return; if (set.wear) set.wear = ''; hold(KITOF[gun.t.like]); }
  function hold(v) { set.kit = v; if (tooled(v)) { set.speed = 0; set.work = true; } suit(); recast(); }
  // a body that can hold what is to be held: the library's soldiers carry weapons, its people cases and nothing
  function suit() { if (!model || beast() || model.puppet) return; var v = set.kit, want = riding() ? 'soldier' : tooled(v) ? model.base : M.KITS[v].civil || v === 'hands' ? 'person' : 'soldier'; if (model.base !== want) { var own = model.own, made = model.madeFingers; model = Models.open(model.glb, { base: want }); model.own = own; if (made && !model.madeFingers) model.madeFingers = made; } }
  function person(k, at) {
    if (tented()) return { S: Swarm.create(model.character, env, at, set.seed + 31 * k), ch: model.character, pose: null, wings: null, nr: k, live: null };
    var ch = model ? model.character : M.CHARACTERS[M.KITS[set.kit].civil || set.kit === 'hands' ? 'person' : 'soldier'], S; if (driven()) { S = Wheels.create(ch, env, { x: at[0], z: at[1], h: 0 }); Wheels.setSeed(S, set.seed + 31 * k); return { S: S, ch: ch, pose: null, wings: null, nr: k, live: null }; } arm(ch); S = M.createState(ch, env); M.setSeed(S, set.seed + 31 * k); if (set.manner) M.manner(S, set.manner, set.much);
    M.place(S, ch, env, at[0], at[1], 0);
    if (riding()) { var c9 = { S: S, ch: ch, pose: null, wings: null, nr: k, live: null }; Ride.begin(c9, at, 0, env); return c9; } if (set.wear && !beast()) Winged.wear(S, ch, { kind: set.wear });
    return { S: S, ch: ch, pose: null, wings: null, nr: k, live: null };
  }
  /* Where each of a group stands (js/group.js): no nearer and no further than was asked, in metres of the body that is shown.
     What was not said follows from how large it is. */
  function girth() { if (riding()) return 1.15 * Math.max(Ride.V().size[2], Ride.V().base + 2 * Ride.V().r); if (!beast()) return 0.5 * tallNow(); if (!model.broadly) { var z = 0; (model.character.legs || []).forEach(function (l) { z = Math.max(z, 2 * Math.abs(l.rest[1])); }); model.broadly = 0.95 * Math.max(z, longNow(), model.flies ? 0.8 * model.character.wing.span : 0); } return model.broadly; }
  function limits() { var q = set.group, b = girth(), lo = Math.max(q.near || (driven() || riding() ? 1.5 * b : beast() ? 1.15 * b : 0.9 * tallNow()), b); return { least: b, near: lo, far: Math.max(q.far || 1.85 * lo, lo) }; }
  function gathered() { var q = set.group, L = limits(); return Group.places({ n: set.n, min: L.near, max: L.far, shape: q.shape, size: [q.deep, q.wide], seed: set.seed }); }
  function regroup() { if (duelling()) return; [tr, tr2].forEach(function (t) { if (!t) return; var g = gathered(); if (g.fits !== t.cast.length) return recast(); t.places = g; }); }
  function backOff() { if (set.n < 2) return 3.6; var B = gathered().box, w = Math.max(B[3] - B[2], 1.25 * (B[1] - B[0])) / tallNow(); return clamp(3.3 + 1.25 * w, 3.6, 30); }
  // a troupe: the people, what is asked of them next, and what lies ready to be taken. A film may need two of them
  // (other: what is different about them, for two side by side: who they walk like, or whether they feel a weight)
  function troupe(life, other) { clearField(); var t = { cast: [], once: {}, guardT: 0, punches: [], table: null, life: life, acc: 0, clock: 0, fx: null, other: other || null, trail: [] }, k; t.places = duelling() ? { at: [[0, 0], [0, 1]], fits: 2, box: [0, 0, 0, 1] } : gathered(); for (k = 0; k < t.places.fits; k++) t.cast.push(person(k, t.places.at[k])); if (tented()) { Swarm.begin(t); return t; } manners(t); if (duelling()) spar(t); return t; }
  /* Two of him with swords (js/fence.js). Who is hit so hard that he goes down falls as people fall, and gets up again. */
  function bladed(k) { return !!(M.KITS[k || set.kit] || {}).blade; } function twoHands(k) { var b = (M.KITS[k || set.kit] || {}).blade; return !!b && M.BLADES[b].two; }
  function tooled(k) { return !!(M.KITS[k || set.kit] || {}).tool; }
  function duelling() { return set.foe === 'duel' && bladed() && !beast(); }
  function spar(t) { t.duel = Fence.create({ M: M, chars: t.cast.map(function (c) { return c.ch; }), states: t.cast.map(function (c) { return c.S; }), kits: [set.kit, set.foeKit || set.kit], env: env, style: STYLE, seed: set.seed, health: 60, temper: [0.75, 0.75], up: true, down: function (f, h) { Fall.knock(f.S, f.ch, env, { push: [230 * h[0], 8, 230 * h[2]], at: 'chest', out: false, up: 0.9, rise: again() }); } }); t.sparks = []; }
  // a post to strike at, an arm and a sword's length and a step away; there is none while he walks
  function post(c) { var S = c.S; if (set.foe !== 'post' || !bladed() || set.n > 1 || beast() || S.mode && S.mode !== 'ground') return c.post = null; if (set.speed > 0.05 || S.v > 0.1) return c.post = null; if (!c.post) { var r = (1.52 + M.reachOf(c.ch, set.kit) - M.reachOf(c.ch, 'sword')) * c.ch.L / 0.92; c.post = { x: S.px + r * Math.cos(S.h), z: S.pz + r * Math.sin(S.h) }; } return c.post; }
  function posted(p, L) { var y = height(p.x, p.z), k = L / 0.92; return [{ a: [p.x, y, p.z], b: [p.x, y + 1.72 * k, p.z], r: 0.055 * k, what: 'post', give: 0.03, col: '#7b5a3a' }, { a: [p.x, y + 0.98 * k, p.z], b: [p.x, y + 1.46 * k, p.z], r: 0.085 * k, what: 'post', give: 0.05, col: '#b59a5f' }]; }
  function manners(t) { if (tented()) return; var o = t.other, w = o && o.who != null ? o.who : set.manner; t.cast.forEach(function (c) { M.manner(c.S, w || null, set.much); }); }
  function recast() { cam.room = 0; tr = troupe(null); cast = tr.cast; tr2 = null; set.down = false; land.at = null; sync(); }
  // what is heard of wheels: ten times a second how fast they roll, how hard they are pressed and whether they slide; and every knock
  function rolls(t, k, S, dt, V) {
    V = V || t.cast[k].ch; var c = t.cast[k], motor = riding() ? Ride.now().drives.sound || (V.hover ? 'hover' : 'engine') : driven() && model.drives.sound || '', n = S.wheels.length || 1, at = [S.px, S.y || 0, S.pz], now = t.clock + dt; S.events.forEach(function (e) { if (/^(land|stop|scrape|over|bump)$/.test(e.type)) marked(t, { t: now, who: k, type: 'wheel', kind: e.type, hard: e.speed || 1, speed: S.v, at: e.pos || at }); });
    c.rolled = (c.rolled || 0) + dt; if (k > 2 || c.rolled < 0.1 - 1e-6) return; c.rolled = c.rolled > 0.2 ? 0 : c.rolled - 0.1; var q = { t: now, who: k, type: 'roll', speed: S.v, turn: 0, on: 0, load: 0, slip: 0, pull: Math.abs(S.acc[0] * Math.cos(S.h) + S.acc[2] * Math.sin(S.h)), size: V.r, at: at }; if (motor) q.motor = motor; if (V.hover) { q.turn = S.v; q.work = S.fl ? S.fl.work : 1; }
    S.wheels.forEach(function (w, i) { q.turn += Math.abs(w.rate) * V.wheels[i].r / n; if (!w.on) return; q.on += 1 / n; q.load += w.load / V.wheels[i].bears / n; q.slip = Math.max(q.slip, w.slip, clamp(0.5 * (Math.abs(w.side || 0) - 0.8), 0, 1)); }); if (S.v > 0.03 || q.turn > 0.03 || motor === 'engine' || motor === 'hover') marked(t, q);
  }
  function marked(t, o) { if (t.log) t.log.push(o); else if (t === tr) { var g = model ? model.scale : 1, q = o.at; if (vp) { var x = vp[0] * q[0] * g + vp[4] * q[1] * g + vp[8] * q[2] * g + vp[12], w = vp[3] * q[0] * g + vp[7] * q[1] * g + vp[11] * q[2] * g + vp[15]; o.x = clamp(x / (w || 1), -1, 1); o.far = Math.max(1, w); } Sound.mark(o); } }
  // what a foley artist would mark: every foot as it lifts and lands, and whatever else the core reports, at the moment it happens
  function hear(t, k, S, dt) {
    function mark(o) { marked(t, o); }
    var c = t.cast[k], up = c.up || (c.up = []), v = c.vy || (c.vy = []), at = t.clock + dt;
    S.events.forEach(function (e) { if (e.type !== 'land') { var o = { t: at, who: k, speed: S.v }; for (var q in e) if (q !== 'who' && (typeof e[q] !== 'object' || q === 'pos')) o[q] = e[q]; if (e.who != null) o.whom = e.who; o.at = e.pos || e.at || [S.px, S.y || 0, S.pz]; mark(o); } });
    // the moment somebody who goes down reaches the floor
    var y0 = S.mode !== 'fall' && S.mode !== 'rise' && S.mode !== 'soar' && c.pose.root ? c.pose.root[1] - height(c.pose.root[0], c.pose.root[2]) : null; if (y0 != null) { if (y0 < 0.42 * c.ch.L && !c.fell) { c.fell = true; mark({ t: at, who: k, type: 'fall', speed: S.v, at: c.pose.root.slice() }); } else if (y0 > 0.6 * c.ch.L) c.fell = false; }
    if (S.mode === 'fall' || S.mode === 'rise' || S.mode === 'soar') { c.up = []; c.y0 = []; return; }      // (then every part that meets the ground says so itself)
    S.legs.forEach(function (l, i) {
      var p = c.pose.legs[i], b = p.ball || p.ankle, air = !!l.swing && !p.planted, y = b[1]; if (up[i] != null && air !== up[i]) mark({ t: at, who: k, type: air ? 'lift' : 'land', leg: i, side: c.ch.legs[i].side, at: b.slice(), down: air ? 0 : Math.max(0, -(v[i] || 0)), speed: S.v, stands: S.legs.filter(function (q, e) { return c.pose.legs[e].planted; }).length });
      if (c.y0 && c.y0[i] != null) { var w = (y - c.y0[i]) / dt; v[i] = Math.min(w, 0.8 * (v[i] || 0)); } (c.y0 || (c.y0 = []))[i] = y; up[i] = air;
    });
  }
  // one of the file's own clips instead of the library's moves: it stays where it stands, or goes along as fast as the clip says
  function plays() { return !!(model && model.own && model.own[set.clip]); }
  // (js/alive.js: each in his own time, with as much life as the slider says; at 0 it is the clip as it is in the file)
  function alive() { return model.alive || (model.alive = Alive(model.glb, { clips: model.own, kind: model.kind === 'puppet' ? null : model.kind })); }
  function clipWorld(c) { if (!c.live) { c.live = alive().start(set.seed + 31 * c.nr, set.life, !c.nr); alive().step(c.live, +set.clip, set.life, 0); } var W = G.worldOf(model.glb, alive().pose(c.live)), s = model.scale, S = c.S, A = mm(at4(S.px * s, height(S.px, S.pz) * s, S.pz * s, S.h, s), model.toCharacter); return W.map(function (m) { return mm(A, m); }); }
  function at4(x, y, z, h, s) { var c = Math.cos(h) * s, n = Math.sin(h) * s; return [c, 0, n, 0, 0, s, 0, 0, -n, 0, c, 0, x, y, z, 1]; }
  function step(t, dt) {
    if (plays() && t.cast[0].pose) { var A0 = alive(), much = t.life == null ? set.life : t.life, r0 = Math.sqrt(model.scale); t.cast.forEach(function (c) { if (!c.live) c.live = A0.start(set.seed + 31 * c.nr, much, !c.nr); var v = A0.step(c.live, +set.clip, much, dt * r0) / model.scale; c.S.px += v * dt * r0 * Math.cos(c.S.h); c.S.pz += v * dt * r0 * Math.sin(c.S.h); c.S.v = v / r0; }); return; }
    var life = t.life == null ? set.life : t.life, once = t.once; STYLE.life = life; STYLE.ease = set.ease; STYLE.weight = t.other && t.other.heavy != null ? t.other.heavy : set.heavy; if (t === tr || !tr || filming) strew(t.cast[0].S); if (set.way) t.cast.forEach(function (c) { if (c.S.path || !c.S.minds) Stumble.mind(c.S, { heed: set.heed, up: set.blow.up ? 0.7 : false, rise: again() }); });
    var LM = t.cast.length > 1 && !t.duel ? limits() : null, A = t.cast[0].S, want = LM ? Group.steer(t.cast.map(function (c) { return { x: c.S.px, z: c.S.pz, v: c.S.v || 0, h: c.S.h }; }), set.group.shape === 'loose' ? t.places.at.map(function (p, i) { var w = i ? 0.10 * (LM.far - LM.near) : 0, q = 0.3 * (t.clock || 0) + 2.1 * i; return [p[0] + w * Math.sin(q), p[1] + w * Math.sin(0.83 * q + i)]; }) : t.places.at, { min: LM.near, max: LM.far, trail: t.trail, turn: t.was != null ? clamp((A.h - t.was) / dt, -2, 2) : 0, drives: driven() ? model.character.base : riding() ? Ride.V().base : 0, size: beast() ? model.character.L / 0.92 : 1 }) : null; t.was = A.h;
    t.cast.forEach(function (c, k) {
      var S = c.S, lead = t.cast[0].S, inp = { speed: set.speed, steer: k ? 0 : set.steer, crouch: set.crouch, kit: M.kitFits(c.ch, set.kit) ? set.kit : 'hands', armed: c.ch.id === 'soldier' && !(set.home && bladed()) }, e; if (set.stance) inp.stance = set.stance;
      if (want && want[k]) { inp.heading = want[k].heading; inp.speed = want[k].speed; }
      if (t.duel) { var crouched = inp.crouch; inp = Fence.think(t.duel, t.duel.fighters[k], dt); inp.crouch = crouched; inp.steer = 0; }
      for (e in once) if (e !== 'pickup' || !k) inp[e] = once[e];
      if (t.guardT > 0 || set.guard) inp.guard = true;
      // blows with the blade, one after another: the next as soon as the last has gone through
      if (bladed() && !t.duel) { if (set.shield) inp.block = true; var Bl = c.blows || (c.blows = (t.blows || []).slice()), ab = S.act; if (Bl.length && Bl[0] === 'home' && !ab) { set.home = true; inp.armed = false; Bl.shift(); if (t === tr && !filming) sync(); } if (Bl.length && Bl[0] === 'draw' && !ab) { if (set.home || S.draw.q > 0.02) { set.home = S.draw.q > 0.02; inp.armed = !set.home; } if (S.draw.q <= 0.02) { set.home = false; inp.armed = true; inp.swing = { kind: Bl.shift() }; if (t === tr && !filming) sync(); } } else if (Bl.length && Bl[0] !== 'home' && !set.home && S.draw.q >= 1 && (!ab || ab.name === 'swing' && ab.open)) inp.swing = { kind: Bl.shift(), go: !!set.goOn && set.foe !== 'post' };
        var ps = post(c); if (ps) { var pk = c.ch.L / 0.92, py = height(ps.x, ps.z); inp.near = posted(ps, c.ch.L); inp.aim = [ps.x, py + 1.3 * pk, ps.z]; if (inp.swing) inp.swing.target = [ps.x, py + { slash: 1.36, backhand: 1.18, chop: 1.60, thrust: 1.24, rise: 1.15, draw: 1.40 }[inp.swing.kind] * pk, ps.z]; } }
      if (tooled()) { if (set.shoulder) inp.stance = 'shoulder'; var wk = set.work && !beast() && set.speed < 0.05 ? Sites.work(c, env, { side: set.site === 'side', tempo: set.tempo }) : c.site = null; if (wk) inp.work = wk; Sites.step(c, dt, env); } else c.site = null;
      // what he aims at: now here, now there, some way off
      if ((set.aim || t.fireT > 0 || t.aimT > 0) && inp.armed && !t.duel) { var tq = (t.clock || 0) + 0.7 * k, side = [0, 0.55, 0.2, -0.6, -0.1, 0.35][Math.floor(tq / 1.9) % 6], aw = S.h + (set.aim ? side : 0); inp.aim = [S.px + 9 * Math.cos(aw), 1.25 * c.ch.L / 0.92 + (set.aim ? 0.35 * Math.sin(2.1 * Math.floor(tq / 1.9)) : 0) + height(S.px, S.pz), S.pz + 9 * Math.sin(aw)]; }
      if (t.fireT > 0) inp.fire = true; if (!inp.aim) inp.low = 1 - 0.35 * clamp((S.v - 1.8) / 1.5, 0, 1);      // with nothing to aim at the muzzle points down
      if (!filming && set.watch && set.n === 1 && lookNow()) inp[beast() ? 'aim' : 'look'] = lookNow(); if (t.duel) { delete inp.look; t.duel.style = STYLE; }
      if (c.X) { inp.speed = k && want ? inp.speed : set.speed; c.pose = Ride.step(c, k, inp, t, once, STYLE, env, dt); if (t.log || Sound && Sound.on && !filming) { rolls(t, k, c.X, dt, c.V); S.events.forEach(function (e) { if (e.type === 'fire' || e.type === 'reload' || e.type === 'loaded') { var o = { t: t.clock + dt, who: k, speed: S.v, type: e.type, kit: 'pistol', at: c.pose.props[0] ? c.pose.props[0].o : c.pose.root }; marked(t, o); } }); } S.events.forEach(function (e) { if (e.type === 'fire') fired(t, c, e.gun); }); S.events.length = c.X.events.length = 0; return; }
      if (tented()) return Swarm.step(c, k, inp, t, once, env, dt);
      if (driven()) { c.ch.soft = set.springs; if (set.brake) inp.brake = true; if (once.hit) { var hw = S.h + 1.2 + 0.9 * k, hp = 1.5 * c.ch.mass * Math.sqrt(c.ch.r / 0.3); inp.push = [hp * Math.cos(hw), 0.25 * hp, hp * Math.sin(hw)]; } c.pose = Wheels.step(S, c.ch, inp, STYLE, env, dt); if (t.log || Sound && Sound.on && !filming) rolls(t, k, S, dt); S.events.length = 0; return; }
      if (c.ch.mouth) inp.mouth = once.mouth || (set.gape ? set.gape : null); if (S.wear || S.mode === 'wings') inp.height = set.high; c.pose = M.step(S, c.ch, inp, STYLE, env, dt); c.pose = S.pose; if (S.wear) { S.lifeNow = life; c.wings = Winged.dress(S, c.ch, env, dt); } if (t.log || Sound && Sound.on && !filming) hear(t, k, S, dt); if (!k && t === tr) S.events.forEach(function (e) { if (e.type === 'rise' && set.down) { set.down = false; sync(); } if (e.type === 'alight' || e.type === 'jump') sync(); }); S.events.forEach(function (e) { if (e.type === 'fire') fired(t, c, e.gun); else if (e.type === 'pump' && !e.way && e.spent) pumped(t, c, e.gun); else if (e.type === 'met') struck(t, e); else if (e.type === 'work') Sites.heard(c, e); }); if (t.duel) { Fence.heard(t.duel, t.duel.fighters[k], S.events); t.duel.fighters[k].events.length = 0; if (t.duel.log.length > 40) t.duel.log.length = 0; } S.events.length = 0; S.lifeNow = life;
    });
    if (tented()) Swarm.after(t, env, dt); if ((driven() || riding()) && t.cast.length > 1) Wheels.apart(t.cast.map(function (c) { return c.X ? { S: c.X, V: c.V } : { S: c.S, V: c.ch }; }), dt); if (t.duel) t.duel.t += dt; fly(t, dt); t.clock = (t.clock || 0) + dt; trace(t); t.once = {}; t.guardT = Math.max(0, t.guardT - dt); t.fireT = Math.max(0, (t.fireT || 0) - dt); t.aimT = Math.max(0, (t.aimT || 0) - dt); if (t.punches.length && t.guardT < 2.0 - 0.35 * (3 - t.punches.length)) t.once.punch = t.punches.shift();
  }
  /* As many steps as there is time for, and all of the same length. (Steps of a fixed length do not fit: a body of another size runs
     on another clock, and then every fifth or sixth picture is a step ahead of the others, which is seen as a jerk.) */
  function run(t, dt) { var T = dt / Math.sqrt(model ? model.scale : 1), n = Math.max(1, Math.round(T / DT)), i; if (T > 1e-9) for (i = 0; i < n; i++) step(t, T / n); if (t.cast.length && !t.cast[0].pose) step(t, DT); }
  var filming = false, Sound = null;
  function lookNow() { if (!ptr.on || set.down) return null; return ptr.at; }

  // ------------------------------------------------------------- a frame
  var vp = null, eye = [0, 0, 0], pal = {}, Film = null;
  function colours() {
    if (Film && Film.on) { pal = Film.colours(); return; } var cs = getComputedStyle(document.documentElement); function hex(n) { var h = cs.getPropertyValue(n).trim().slice(1); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); } function lin(c) { return c.map(function (x) { return Math.pow(x, 2.2); }); }
    pal = { fog: hex('--air'), floor: lin(hex('--floor')), line: lin(hex('--lines')), accent: hex('--accent') };
  }
  var flare = null;
  function lights(p, svp) { gl.uniform4f(p.u.uFlash, flare ? flare[0] : 0, flare ? flare[1] : 0, flare ? flare[2] : 0, flare ? flare[3] : 0); gl.uniform3f(p.u.uSun, SUN[0], SUN[1], SUN[2]); gl.uniform3fv(p.u.uEye, eye); gl.uniform3f(p.u.uSky, 0.78, 0.86, 0.95); gl.uniform3f(p.u.uFloor, 0.42, 0.38, 0.34); gl.uniform3fv(p.u.uFog, pal.fog); gl.uniform1f(p.u.uFar, 34); gl.uniform1i(p.u.uShade, 1); if (svp) gl.uniformMatrix4fv(p.u.uSVP, false, svp); }
  var SUN = (function () { var v = [0.45, 0.80, 0.42], l = Math.hypot(v[0], v[1], v[2]); return v.map(function (x) { return x / l; }); })();
  var ITEMS = { 1: [[[0, -0.035, 0], [0, 0.005, 0], 0.011, 0xe9dcc3], [[-0.012, 0.018, 0], [0.012, 0.018, 0], 0.026, 0xb5402f]], 2: [[[0.022, -0.026, 0], [0.022, 0.018, 0], 0.031, 0xf1ede4], [[-0.018, -0.018, 0], [-0.018, 0.012, 0], 0.006, 0xf1ede4]], 3: [[[-0.03, -0.07, 0], [0.05, -0.07, 0], 0.013, 0x7d2f3c], [[-0.03, -0.045, 0], [0.05, -0.045, 0], 0.013, 0x7d2f3c], [[-0.03, -0.02, 0], [0.05, -0.02, 0], 0.013, 0x7d2f3c], [[-0.03, 0.005, 0], [0.05, 0.005, 0], 0.013, 0x7d2f3c], [[-0.03, 0.03, 0], [0.05, 0.03, 0], 0.013, 0x7d2f3c], [[-0.03, 0.055, 0], [0.05, 0.055, 0], 0.013, 0x7d2f3c]], 4: [[[0, -0.004, 0], [0, 0.004, 0], 0.036, 0xb8322a], [[0, 0.034, 0], [0.004, 0.046, 0], 0.0025, 0x4b3320]] };
  function lin(n, s) { return Math.pow((n >> s & 255) / 255, 2.2); }
  function itemShape(it, s, d) {
    var a = it.at || it.c, c = it.turn ? Math.cos(it.turn) : 1, z = it.turn ? Math.sin(it.turn) : 0; (ITEMS[it.kind] || ITEMS[4]).forEach(function (q) { function p(v) { return [(a[0] + v[0] * c - v[2] * z) * s, (a[1] + v[1]) * s, (a[2] + v[0] * z + v[2] * c) * s]; } var A = p(q[0]), B = p(q[1]); d.push(A[0], A[1], A[2], q[2] * s, B[0], B[1], B[2], 0, lin(q[3], 16), lin(q[3], 8), lin(q[3], 0)); });
  }
  function capsule(d, q, s) { var b = q.b || q.a, n = parseInt(q.col.slice(1), 16); d.push(q.a[0] * s, q.a[1] * s, q.a[2] * s, q.r * s, b[0] * s, b[1] * s, b[2] * s, 0, Math.pow((n >> 16 & 255) / 255, 2.2), Math.pow((n >> 8 & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)); }
  // the things in the hands: each kind is sent to the card once
  var things3 = {}; function thing(kind, part) {
    var k = kind + part; if (things3[k]) return things3[k]; var q = part === 'scene' ? Props.scene(kind) : Props.mesh(kind)[part], vao = gl.createVertexArray(), D = new Float32Array(q.c.length / 3 * 4), i; for (i = 0; i < D.length / 4; i++) { D[4 * i] = q.c[3 * i]; D[4 * i + 1] = q.c[3 * i + 1]; D[4 * i + 2] = q.c[3 * i + 2]; D[4 * i + 3] = 1; }
    gl.bindVertexArray(vao); attr(0, q.p, 3, gl.FLOAT); attr(1, q.n, 3, gl.FLOAT); attr(3, D, 4, gl.FLOAT); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q.i, gl.STATIC_DRAW); gl.bindVertexArray(null); return things3[k] = { vao: vao, n: q.i.length };
  }
  function drawThings(p, dep, who, show) {
    var side = show === 'both' && model ? [0, model.scale] : [0];
    var any = who.some(function (w) { return w.things && w.things.length; }); if (!any) return; gl.useProgram(p.p); gl.vertexAttribI4ui(4, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.uniform1i(p.u.uJ, 2); gl.uniform1i(p.u.uSkinned, 0); if (!dep) { gl.uniform4fv(p.u.uCol, [1, 1, 1, 1]); gl.uniform1f(p.u.uCut, 0); gl.uniform1f(p.u.uRough, 0.42); gl.uniform3fv(p.u.uGlow, [0, 0, 0]); gl.uniform1i(p.u.uHasTex, 0); gl.uniform1i(p.u.uHasBump, 0); gl.uniform1i(p.u.uTex, 3); gl.uniform1i(p.u.uBump, 4); gl.uniform1i(p.u.uHasOrm, 0); gl.uniform1i(p.u.uHasLamp, 0); gl.uniform1i(p.u.uOrm, 5); gl.uniform1i(p.u.uLamp, 6); } gl.disable(gl.CULL_FACE);
    who.forEach(function (w) { (w.things || []).forEach(function (t) { if (t.kind === 'own') return; var q = thing(t.kind, t.part), s = w.scale, m = t.m; gl.bindVertexArray(q.vao); side.forEach(function (dz) { gl.uniformMatrix4fv(p.u.uM, false, [m[0] * s, m[1] * s, m[2] * s, 0, m[4] * s, m[5] * s, m[6] * s, 0, m[8] * s, m[9] * s, m[10] * s, 0, m[12] * s, m[13] * s, m[14] * s + dz, 1]); gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_SHORT, 0); }); }); });
  }
  function drawGun(p, dep, who, show) {
    if (!gun) return; var side = show === 'both' && model ? [0, model.scale] : [0], T = gun.t.m; gl.useProgram(p.p); gl.vertexAttribI4ui(4, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.uniform1i(p.u.uJ, 2); gl.uniform1i(p.u.uSkinned, 0); gl.disable(gl.CULL_FACE);
    gun.shapes.forEach(function (s) {
      gl.bindVertexArray(s.vao); if (!s.color) gl.vertexAttrib4f(3, 1, 1, 1, 1);
      if (!dep) { gl.uniform4fv(p.u.uCol, s.col); gl.uniform1f(p.u.uCut, s.cut); gl.uniform1f(p.u.uRough, s.orm ? s.rough : clamp(s.rough, 0.25, 1) * 0.6); gl.uniform1f(p.u.uMetal, s.metal || 0); gl.uniform3fv(p.u.uGlow, s.glow); [[s.tex, 'uTex', 'uHasTex', 3], [s.bump, 'uBump', 'uHasBump', 4], [s.orm, 'uOrm', 'uHasOrm', 5], [s.lamp, 'uLamp', 'uHasLamp', 6]].forEach(function (t) { var on = !!(t[0] && t[0].t); gl.uniform1i(p.u[t[2]], on ? 1 : 0); gl.uniform1i(p.u[t[1]], t[3]); if (on) { gl.activeTexture(gl.TEXTURE0 + t[3]); gl.bindTexture(gl.TEXTURE_2D, t[0].t); } }); }
      who.forEach(function (w) { (w.things || []).forEach(function (t) { if (t.kind !== 'own') return; var g = w.scale, m = t.m, q = mm(m.map(function (v, i) { return i % 4 === 3 ? (i === 15 ? 1 : 0) : v * g; }), mm(T, gun.world[s.node])); side.forEach(function (dz) { var r = q.slice(); r[14] += dz; gl.uniformMatrix4fv(p.u.uM, false, r); gl.drawElements(gl.TRIANGLES, s.n, s.type, 0); }); }); });
    });
  }
  // the things in their hands, his own weapon in place of ours of that kind
  function carried(props, sheath) { var L = Props.places(props, sheath); if (!gun || !set.gun) return L; var like = gun.t.like; return L.filter(function (t) { return t.kind !== like || t.part === 'main' || t.part === 'mag' && like === 'shotgun'; }).map(function (t) { return t.kind === like && t.part === 'main' ? { kind: 'own', part: 'main', m: t.m } : t; }); }
  // wings: what stays the same is sent to the card once for each kind, the corners anew in every picture
  var sails = {}; function sail(kind) {
    if (sails[kind]) return sails[kind]; var F = Winged.form(kind), vao = gl.createVertexArray(), D = new Float32Array(F.count * 4), i; for (i = 0; i < F.count; i++) { D[4 * i] = F.color[3 * i]; D[4 * i + 1] = F.color[3 * i + 1]; D[4 * i + 2] = F.color[3 * i + 2]; D[4 * i + 3] = 1; }
    gl.bindVertexArray(vao); var p = gl.createBuffer(), n = gl.createBuffer(); [[p, 0], [n, 1]].forEach(function (b) { gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, 12 * F.count, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(b[1]); gl.vertexAttribPointer(b[1], 3, gl.FLOAT, false, 0, 0); }); attr(3, D, 4, gl.FLOAT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, F.index, gl.STATIC_DRAW); gl.bindVertexArray(null); return sails[kind] = { vao: vao, p: p, n: n, count: F.index.length };
  }
  function drawWings(p, dep, who, show) {
    var side = show === 'both' && model ? [0, model.scale] : [0]; if (!who.some(function (w) { return w.wings; })) return; gl.useProgram(p.p); gl.vertexAttribI4ui(4, 0, 0, 0, 0); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.uniform1i(p.u.uJ, 2); gl.uniform1i(p.u.uSkinned, 0);
    if (!dep) { gl.uniform4fv(p.u.uCol, [1, 1, 1, 1]); gl.uniform1f(p.u.uCut, 0); gl.uniform1f(p.u.uRough, 0.75); gl.uniform3fv(p.u.uGlow, [0, 0, 0]); gl.uniform1i(p.u.uHasTex, 0); gl.uniform1i(p.u.uHasBump, 0); gl.uniform1i(p.u.uTex, 3); gl.uniform1i(p.u.uBump, 4); gl.uniform1i(p.u.uHasOrm, 0); gl.uniform1i(p.u.uHasLamp, 0); gl.uniform1i(p.u.uOrm, 5); gl.uniform1i(p.u.uLamp, 6); gl.uniform1i(p.u.uTwo, 1); } gl.disable(gl.CULL_FACE);
    who.forEach(function (w) { (w.wings || []).forEach(function (t) { var q = sail(t.kind), s = w.scale; gl.bindBuffer(gl.ARRAY_BUFFER, q.p); gl.bufferSubData(gl.ARRAY_BUFFER, 0, t.p); gl.bindBuffer(gl.ARRAY_BUFFER, q.n); gl.bufferSubData(gl.ARRAY_BUFFER, 0, t.n); gl.bindVertexArray(q.vao); side.forEach(function (dz) { gl.uniformMatrix4fv(p.u.uM, false, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, dz, 1]); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_SHORT, 0); }); }); }); if (!dep) gl.uniform1i(p.u.uTwo, 0);
  }
  // what there is to see of a troupe now: of each person the bones' moves, the simple shapes, and what is held
  function grab(t) {
    var s = model ? model.scale : 1; if (!t.cast[0].pose) step(t, DT); var SW = tented() && !plays() ? Swarm.show(t, s) : null;
    return t.cast.map(function (c, k) {
      var held = [], bod = [], ahead = beast() ? (longNow(), model.ahead) : 0, S = c.S, hq = c.pose.arms && c.pose.arms[0].hand;
      if (c.pose.item) itemShape(c.pose.item, s, held); if (!k && t.table) { var q = t.table, low = { mushroom: 0.046, teacup: 0.057, book: 0.083, apple: 0.040 }[q.item]; if (!c.pose.item) itemShape(q, s, held); held.push(q.at[0] * s, height(q.at[0], q.at[2]) * s, q.at[2] * s, 0.034 * s, q.at[0] * s, (q.at[1] - low - 0.033) * s, q.at[2] * s, 0, 0.13, 0.17, 0.16); }
      // a creature's plain body: a rod for each of its bones
      var mv = model ? model.pose(c.pose, S) : null; if (beast()) (plays() ? [] : model.animated).forEach(function (i) { var ends = model.nodes[i].children, a = mv.t[i]; ends.forEach(function (e) { if (/^Model$/.test(model.nodes[e].name)) return; var leg = /^Leg/.test(model.nodes[i].name); capsule(bod, { a: a, b: mv.t[e], r: (leg ? 0.055 : /^(Hips|Spine|Chest|Body)/.test(model.nodes[i].name) && !/^Leg/.test(model.nodes[e].name) ? 0.13 : 0.045) * model.character.L, col: leg ? '#d8602a' : '#8d9a93' }, s); }); });
      else R.buildPrims(c.pose, c.ch, { flash: false }).forEach(function (q) { if (q.part === 'grenade' && !(c.pose.grenade && c.pose.grenade.held)) return; if (!q.fx && !(/^prop\d/.test(q.g) && c.pose.props)) capsule(/prop|gun|case|carry|item|kit|weapon|grenade/.test((q.part || '') + ' ' + (q.of || '') + ' ' + q.g) ? held : bod, q, s); });
      if (c.post) posted(c.post, c.ch.L).forEach(function (q) { capsule(held, q, s); }); var fx = k ? null : seen(t, s, held); if (SW && !k) { Array.prototype.push.apply(held, SW.rods); if (SW.puffs.length) fx = { d: new Float32Array(SW.puffs), glow: null }; }
      return { post: c.post ? [c.post.x * s, height(c.post.x, c.post.z) * s, c.post.z * s] : null, fx: fx, veil: k ? null : veils(t, s), scale: s, x: (SW && !k ? Swarm.eye(t)[0] : S.px + ahead * Math.cos(S.h)) * s, men: SW && !k && SW.people.length && Swarm.person() ? SW.people.map(beside) : null, y: tented() ? plays() ? 0 : Math.max(height(S.px, S.pz), S.y - 0.45 * model.character.L) * s : driven() ? Math.max(height(S.px, S.pz), S.y - 0.1) * s : c.X ? (c.X.y - (c.V.hover ? c.V.hover * 0.3 : 0)) * s : (S.mode === 'wings' && S.air ? S.air.y - 0.86 * tallNow() : Math.max(height(S.px, S.pz), S.mode === 'soar' ? c.pose.root[1] - 1.02 * c.ch.L : -1e9) - (S.mode === 'fall' || S.mode === 'rise' ? 0.34 * clamp(1 - (c.pose.root[1] - height(S.px, S.pz)) / (0.95 * c.ch.L), 0, 1) : 0)) * s, z: (SW && !k ? Swarm.eye(t)[2] : S.pz + ahead * Math.sin(S.h)) * s, body: new Float32Array(bod), held: new Float32Array(held), m: mv, bike: c.X ? Ride.world(c, s) : null, bikeAt: c.X ? [c.X.px * s, c.X.y * s, c.X.pz * s] : null, w: plays() ? clipWorld(c) : tented() || driven() ? model.drives.world(S, s) : null, things: carried(c.pose.props, c.pose.sheath).concat(k ? [] : scenery()).concat(Sites.things(c)).concat(SW && !k ? SW.things : []), look: SW ? Swarm.eye(t).map(function (v) { return v * s; }) : null, wings: S.wear && c.wings ? c.wings.map(function (w) { return { kind: w.form.kind, p: w.p, n: w.n }; }) : null, hand: hq ? [hq[0] * s, hq[1] * s, hq[2] * s] : null };
    });
  }
  // somebody beside it, as he stands now: the library's own figure, in metres
  function beside(q) { var m = Swarm.person().model, f = 1 / m.scale; return { w: m.matrices(m.pose(q.S.pose, q.S), 'world').map(function (b) { return mm([f, 0, 0, 0, 0, f, 0, 0, 0, 0, f, 0, 0, 0, 0, 1], b); }) }; }
  function capsuleData(who, show) {
    var parts = [], n = 0, aside = show === 'both' && model ? (beast() ? 1.1 * tallNow() : 1.0) * model.scale : 0; if (!model) show = 'simple';
    function put(a, dz) { if (dz) { a = new Float32Array(a); for (var i = 2; i < a.length; i += 11) { a[i] += dz; a[i + 4] += dz; } } parts.push(a); n += a.length; }
    who.forEach(function (p) { put(p.held, 0); if (show !== 'model') put(p.body, aside); if (aside) put(p.held, aside); });
    var o = new Float32Array(n); n = 0; parts.forEach(function (a) { o.set(a, n); n += a.length; }); return o;
  }
  var puffVao = gl.createVertexArray(), puffInst = gl.createBuffer(); (function () {
    gl.bindVertexArray(puffVao); attr(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT); gl.bindBuffer(gl.ARRAY_BUFFER, puffInst); [[1, 4, 0], [2, 4, 16], [3, 4, 32], [4, 1, 48]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 52, a[2]); gl.vertexAttribDivisor(a[0], 1); }); gl.bindVertexArray(null);
  })();
  function drawPuffs(d) {
    if (!d || !d.length) return; gl.useProgram(puff.p); gl.uniformMatrix4fv(puff.u.uVP, false, vp); gl.uniform3fv(puff.u.uEye, eye); gl.bindVertexArray(puffVao); gl.bindBuffer(gl.ARRAY_BUFFER, puffInst); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.length / 13); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  /* A shot as it is seen: a flash for a twentieth of a second, a breath of smoke, and the empty case, which is thrown out to the right,
     falls, and lies there for a moment. star, tongue: metres; light: how much; smoke: puffs; shell: length, radius, colour (none: caseless) */
  var SHOT = { rifle: { star: 0.10, tongue: 0.24, light: 0.9, smoke: 1, shell: [0.045, 0.0052, 0xc9a24a] }, pistol: { star: 0.075, tongue: 0.14, light: 0.6, smoke: 1, shell: [0.022, 0.0052, 0xc9a24a] }, shotgun: { star: 0.17, tongue: 0.36, light: 1.7, smoke: 4, shell: [0.062, 0.0100, 0xa03226], pumped: true, far: 0.17 }, chaingun: { star: 0.13, tongue: 0.30, light: 1.0, smoke: 1, shell: [0.050, 0.0060, 0xc9a24a] }, sidegun: { star: 0.12, tongue: 0.26, light: 0.9, smoke: 1, shell: [0.050, 0.0060, 0xc9a24a] }, launcher: { star: 0.26, tongue: 0.55, light: 3, smoke: 6, back: 0.9 }, flamer: { star: 0.16, tongue: 1.3, light: 1.2, smoke: 1 } };
  function chance(n) { n = Math.sin(n * 127.1 + 3.7) * 43758.5453; return n - Math.floor(n); }
  function fired(t, c, g) {
    var w = c.pose.props && c.pose.props[g || 0], K = w && SHOT[w.kind], F, n, i; if (!K) return; F = t.fx || (t.fx = { shots: [], cases: [], n: 0 }); n = F.n++; var side = [w.dir[1] * w.up[2] - w.dir[2] * w.up[1], w.dir[2] * w.up[0] - w.dir[0] * w.up[2], w.dir[0] * w.up[1] - w.dir[1] * w.up[0]], vx = [c.S.v * Math.cos(c.S.h), 0, c.S.v * Math.sin(c.S.h)];
    M.muzzles(c.ch, w).forEach(function (p, b, L) { F.shots.push({ at: t.clock, n: b ? F.n++ : n, c: c, g: g || 0, k: w.kind, b: b, few: L.length > 1 ? 0.8 : 1, p: p, d: w.dir.slice(), o: w.o.slice(), v: vx }); if (F.shots.length > 60) F.shots.shift(); });
    if (!K.pumped) cast1(t, c, w, K, n, side, vx);
  }
  // the empty case: thrown out as the gun fires, or by the hand that works the fore-end
  function pumped(t, c, g) { var w = c.pose.props && c.pose.props[g || 0], K = w && SHOT[w.kind], F = t.fx || (t.fx = { shots: [], cases: [], n: 0 }); if (!K) return; cast1(t, c, w, K, F.n++, [w.dir[1] * w.up[2] - w.dir[2] * w.up[1], w.dir[2] * w.up[0] - w.dir[0] * w.up[2], w.dir[0] * w.up[1] - w.dir[1] * w.up[0]], [c.S.v * Math.cos(c.S.h), 0, c.S.v * Math.sin(c.S.h)]); }
  function cast1(t, c, w, K, n, side, vx) {
    var F = t.fx; if (K.shell) { var port = [0, 1, 2].map(function (e) { return w.grip[e] + w.dir[e] * (K.far || 0.07) + w.up[e] * 0.055 + side[e] * 0.03; }), out = 1.7 + 0.7 * chance(n), hi = 1.0 + 0.7 * chance(n + 0.3), bk = -0.5 * chance(n + 0.6); F.cases.push({ at: t.clock, p: port, v: [0, 1, 2].map(function (e) { return side[e] * out + w.up[e] * hi + w.dir[e] * bk + vx[e]; }), a: 6.28 * chance(n + 0.1), w: 14 + 10 * chance(n + 0.2), yaw: 6.28 * chance(n + 0.4), s: K.shell, y: 0 }); if (F.cases.length > 70) F.cases.shift(); }
  }
  var TRACE = 0.11;      // seconds
  function trace(t) {
    t.cast.forEach(function (c) {
      var S = c.S, w = c.pose.props && c.pose.props[0], L = c.trace; if (!w || !bladed(w.kind) || !S.act || S.act.name !== 'swing') { if (L && L.length && t.clock - L[L.length - 1].at > TRACE) c.trace = null; return; } if (!L) L = c.trace = [];
      var tip = w.muzzle.slice(), q = L[L.length - 1], v = q ? Math.hypot(tip[0] - q.b[0], tip[1] - q.b[1], tip[2] - q.b[2]) / Math.max(t.clock - q.at, 1e-3) : 0; L.push({ at: t.clock, b: tip, a: [0, 1, 2].map(function (e) { return w.body[e] + 0.35 * (w.muzzle[e] - w.body[e]); }), v: clamp((v - 4.5) / 8, 0, 1) }); while (L.length > 2 && t.clock - L[0].at > TRACE + 0.03) L.shift();
    });
  }
  function veils(t, s) {
    var o = []; t.cast.forEach(function (c) {
      var L = c.trace, i, k; if (!L || L.length < 2) return; function al(q) { return 0.62 * q.v * clamp(1 - (t.clock - q.at) / TRACE, 0, 1); } function at(q, e) { return [e[0] * s, e[1] * s, e[2] * s]; }
      // (between two moments the point goes round, not straight on: a curve through the neighbours)
      for (i = 0; i < L.length - 1; i++) { var p0 = L[Math.max(i - 1, 0)], p1 = L[i], p2 = L[i + 1], p3 = L[Math.min(i + 2, L.length - 1)], was = null; for (k = 0; k <= 4; k++) { var u = k / 4, m = function (n) { return [0, 1, 2].map(function (e) { var a = p0[n][e], b = p1[n][e], d = p2[n][e], g = p3[n][e]; return s * 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - g) * u * u + (3 * b - a - 3 * d + g) * u * u * u); }); }, A = m('a'), B = m('b'), f = al(p1) + (al(p2) - al(p1)) * u; if (was) [[was[0], 0.12 * was[2]], [was[1], was[2]], [B, f], [was[0], 0.12 * was[2]], [B, f], [A, 0.12 * f]].forEach(function (v) { o.push(v[0][0], v[0][1], v[0][2], v[1]); }); was = [A, B, f]; } }
    }); return o.length ? new Float32Array(o) : null;
  }
  function drawVeil(d) {
    if (!d) return; if (!veilVao) { veilVao = gl.createVertexArray(); veilBuf = gl.createBuffer(); gl.bindVertexArray(veilVao); gl.bindBuffer(gl.ARRAY_BUFFER, veilBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); }
    gl.useProgram(veil.p); gl.uniformMatrix4fv(veil.u.uVP, false, vp); var dk = pal.fog && pal.fog[0] + pal.fog[1] + pal.fog[2] < 1.2; gl.uniform3fv(veil.u.uCol, dk ? [0.93, 0.96, 1] : [0.42, 0.50, 0.53]); gl.bindVertexArray(veilVao); gl.bindBuffer(gl.ARRAY_BUFFER, veilBuf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, d.length / 4); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  // a blade on steel or on a shield's rim: a few sparks
  function struck(t, e) { var F = t.fx || (t.fx = { shots: [], cases: [], n: 0 }), hard = e.what === 'sword' ? 1 : e.what === 'shield' ? 0.6 : e.what === 'post' ? 0 : 0.5; F.n++; (F.hits || (F.hits = [])).push({ at: t.clock, p: e.at.slice(), d: e.dir.slice(), hard: hard, n: F.n }); if (F.hits.length > 12) F.hits.shift(); }
  function fly(t, dt) {
    var F = t.fx; if (!F) return; F.shots = F.shots.filter(function (q) { return t.clock - q.at < 1.1; }); F.cases = F.cases.filter(function (q) { return t.clock - q.at < 2.2; });
    F.cases.forEach(function (q) {
      if (t.clock < q.at) return; q.v[1] -= 9.81 * dt; for (var e = 0; e < 3; e++) q.p[e] += q.v[e] * dt; q.a += q.w * dt; var g = height(q.p[0], q.p[2]) + q.s[1];
      if (q.p[1] < g) { q.p[1] = g; if (q.v[1] < 0) q.v[1] = q.v[1] < -0.4 ? -0.35 * q.v[1] : 0; q.v[0] *= 0.55; q.v[2] *= 0.55; q.w *= -0.5; if (!q.v[1]) { q.a = Math.round(q.a / Math.PI) * Math.PI; q.w = 0; } }
    });
  }
  function seen(t, s, held) {
    var F = t.fx, d = [], glow = null, dim = pal.fog && pal.fog[0] + pal.fog[1] + pal.fog[2] < 1.2 ? 0.55 : 0.92; if (!F || !(F.shots.length || F.cases.length || F.hits && F.hits.length)) return null; function lin1(n, k) { return lin(n, k); }
    function one(p, size, ax, kind, col, a, seed) { d.push(p[0] * s, p[1] * s, p[2] * s, size * s, ax[0] * s, ax[1] * s, ax[2] * s, kind, col[0], col[1], col[2], a, seed); }
    F.shots.forEach(function (q) {
      var K = SHOT[q.k], age = t.clock - q.at, a = 1 - age / 0.055, i, z = 6.28 * chance(q.n + 0.5), big = (0.8 + 0.4 * chance(q.n + 0.7)) * q.few, w = q.c.pose.props && q.c.pose.props[q.g], m = w && a > 0 && M.muzzles(q.c.ch, w)[q.b] || q.p, u = w && a > 0 ? w.dir : q.d;
      for (i = 0; i < K.smoke; i++) { var sa = age / (0.5 + 0.35 * chance(q.n + i)), r = K.star * (0.5 + 2.2 * Math.sqrt(age) * (0.8 + 0.5 * chance(q.n + 2 * i))); if (sa < 1) one([0, 1, 2].map(function (e) { return q.p[e] + q.d[e] * (0.06 + (0.55 + 0.6 * chance(q.n + i * 3)) * (1 - Math.exp(-5 * age)) * 1.8 * K.tongue) + (e === 1 ? 0.22 * age : 0.10 * age * (chance(q.n + i * 5 + e) - 0.5)); }), r, [0, 0, 0], 2, [dim, dim, dim], 0.20 * (1 - sa) * Math.min(1, age / 0.03), z + i); }
      if (K.back && age < 0.9) for (i = 0; i < 5; i++) one([0, 1, 2].map(function (e) { return q.o[e] - q.d[e] * (0.1 + (0.5 + 0.35 * i) * (1 - Math.exp(-6 * age)) * K.back) + (e === 1 ? 0.15 * age : 0.2 * age * (chance(q.n + i * 7 + e) - 0.5)); }), 0.10 + 0.5 * Math.sqrt(age) * (0.7 + 0.5 * chance(i)), [0, 0, 0], 2, [dim, dim, dim], 0.30 * (1 - age / 0.9), z + i);
      if (a <= 0) return; one(m, K.star * big, [0, 0, 0], 0, [1, 0.62, 0.20], a, z); one(m, 0.34 * K.star * big, u.map(function (x) { return x * K.tongue * big; }), 1, [1, 0.55, 0.16], a, z); if (K.back) one(q.o, 0.5 * K.star, u.map(function (x) { return -x * K.back; }), 1, [1, 0.55, 0.16], a, z);
      var L = K.light * a * big; if (!glow || L > glow[3]) glow = [0, 1, 2].map(function (e) { return (m[e] + u[e] * 0.12) * s; }).concat([L]);
    });
    (F.hits || []).forEach(function (q) {
      var age = t.clock - q.at, i, a = 1 - age / 0.05; if (age < 0 || age > 0.35) return; if (a > 0 && q.hard) one(q.p, 0.07 * q.hard, [0, 0, 0], 0, [1, 0.80, 0.50], 0.8 * a, 6.28 * chance(q.n));
      for (i = 0; i < 9 * q.hard; i++) { var life = 0.12 + 0.2 * chance(q.n + i), u = 1 - age / life; if (u <= 0) continue; var v = [0, 1, 2].map(function (e) { return 2.6 * (chance(q.n * 1.7 + 3 * i + e) - 0.5) + (e === 1 ? 0.8 : 0) - 0.8 * q.d[e]; }), p = [0, 1, 2].map(function (e) { return q.p[e] + v[e] * age - (e === 1 ? 4.9 * age * age : 0); }); one(p, 0.006, v.map(function (x, e) { return 0.012 * (x - (e === 1 ? 9.8 * age : 0)); }), 1, [1, 0.70, 0.35], u, i); }
    });
    F.cases.forEach(function (q) { if (t.clock < q.at) return; var h = 0.5 * q.s[0] * Math.min(1, (2.2 - (t.clock - q.at)) / 0.3), x = Math.cos(q.a) * Math.cos(q.yaw) * h, y = Math.sin(q.a) * h, z = Math.cos(q.a) * Math.sin(q.yaw) * h; held.push((q.p[0] - x) * s, (q.p[1] - y) * s, (q.p[2] - z) * s, q.s[1] * s, (q.p[0] + x) * s, (q.p[1] + y) * s, (q.p[2] + z) * s, 0, lin(q.s[2], 16), lin(q.s[2], 8), lin(q.s[2], 0)); });
    return { d: new Float32Array(d), glow: glow };
  }
  function drawCaps(p, d) { gl.useProgram(p.p); gl.bindVertexArray(capVao); gl.bindBuffer(gl.ARRAY_BUFFER, capInst); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, capN, gl.UNSIGNED_SHORT, 0, d.length / 11); }
  var worlds = [];
  function skins(who, show) {
    worlds = []; if (!model || !shapes.length || show === 'simple') return;
    var sk = model.skins, w = 0; sk.forEach(function (s) { w = Math.max(w, s.joints.length); }); var W = 4 * w, H = who.length * sk.length;
    if (!jData || jW !== W || jH !== H) { jW = W; jH = H; jData = new Float32Array(W * H * 4); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    who.forEach(function (p, k) {
      var m = p.w || model.matrices(p.m, 'world'); worlds.push(m);
      sk.forEach(function (s, e) { s.joints.forEach(function (n, q) { jData.set(s.ibm ? mm(m[n], s.ibm.subarray(16 * q, 16 * q + 16)) : m[n], ((k * sk.length + e) * W + 4 * q) * 4); }); });
    });
    gl.bindTexture(gl.TEXTURE_2D, jTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, jData);
  }
  // another model in place of the one shown, for as long as f takes: the machine under a rider
  function using(m, f) { var was = [model, shapes, jTex, jData, jW, jH, worlds]; model = m.model; shapes = m.shapes; jTex = m.jTex || (m.jTex = gl.createTexture()); jData = m.jData; jW = m.jW; jH = m.jH; worlds = m.worlds; f(); m.jData = jData; m.jW = jW; m.jH = jH; m.worlds = worlds; model = was[0]; shapes = was[1]; jTex = was[2]; jData = was[3]; jW = was[4]; jH = was[5]; worlds = was[6]; }
  var WEAR = [{}, { top: '#8c3f33', trousers: '#4b463f', hair: '#6b4426', skin: '#e2b596', shoes: '#5a3a28', trim: '#e9e2d2' }, { top: '#d9cfb8', trousers: '#2f4260', hair: '#1a1614', skin: '#8a5a3c', shoes: '#e9e6df', trim: '#2f4260' }, { top: '#4a4f7c', trousers: '#8a7f6a', hair: '#a8895a', skin: '#edc6a8', shoes: '#3a3634', trim: '#c9b458' }, { top: '#c9952f', trousers: '#33383a', hair: '#141110', skin: '#6b432c', shoes: '#c9c4b8', trim: '#33383a' }, { top: '#5d7a4a', trousers: '#5a4a56', hair: '#8b8680', skin: '#d6a582', shoes: '#262a2c', trim: '#d8d2c2' }], OWN = { skin: '#c68e6a', hair: '#2b211c', top: '#2f5d62', trousers: '#39414b', shoes: '#26282c', trim: '#e2711d' };
  function hexLin(h) { var n = parseInt(h.slice(1), 16); return [lin(n, 16), lin(n, 8), lin(n, 0)]; }
  function dress() { shapes.forEach(function (s) { var k; for (k in OWN) { var c = hexLin(OWN[k]); if (Math.abs(c[0] - s.col[0]) + Math.abs(c[1] - s.col[1]) + Math.abs(c[2] - s.col[2]) < 0.004) s.wear = WEAR.map(function (w) { return hexLin(w[k] || OWN[k]).concat([1]); }); } }); }
  function wears(s, k) { return s.wear ? s.wear[((set.seed === 7 ? 0 : set.seed) + k) % WEAR.length] : s.col; }
  var ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function drawModel(p, dep) {
    if (!worlds.length) return; gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.uniform1i(p.u.uJ, 2);
    shapes.forEach(function (s) {
      gl.bindVertexArray(s.vao); if (!s.color) gl.vertexAttrib4f(3, 1, 1, 1, 1);
      if (!dep) { gl.uniform4fv(p.u.uCol, s.col); gl.uniform1f(p.u.uCut, s.cut); gl.uniform1f(p.u.uRough, s.orm ? s.rough : clamp(s.rough, 0.25, 1)); gl.uniform1f(p.u.uMetal, s.metal || 0); gl.uniform3fv(p.u.uGlow, s.glow); [[s.tex, 'uTex', 'uHasTex', 3], [s.bump, 'uBump', 'uHasBump', 4], [s.orm, 'uOrm', 'uHasOrm', 5], [s.lamp, 'uLamp', 'uHasLamp', 6]].forEach(function (t) { var on = !!(t[0] && t[0].t); gl.uniform1i(p.u[t[2]], on ? 1 : 0); gl.uniform1i(p.u[t[1]], t[3]); if (on) { gl.activeTexture(gl.TEXTURE0 + t[3]); gl.bindTexture(gl.TEXTURE_2D, t[0].t); } }); }
      if (s.two || dep) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
      worlds.forEach(function (w, k) { if (!dep && s.wear) gl.uniform4fv(p.u.uCol, wears(s, k)); gl.uniform1i(p.u.uSkinned, s.skin >= 0 ? 1 : 0); gl.uniformMatrix4fv(p.u.uM, false, s.skin >= 0 ? ONE : w[s.node]); if (s.skin >= 0) gl.uniform1i(p.u.uRow, k * model.skins.length + s.skin); gl.drawElements(gl.TRIANGLES, s.n, s.type, 0); });
    });
    gl.disable(gl.CULL_FACE);
  }
  function fit(cw, ch) { if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; } }
  // one picture: who, seen from where, in which part of the canvas (pixels from its lower left corner)
  function paint(who, show, view, rect, o) {
    var s = model ? model.scale : 1, at = view.at; o = o || {}; eye = view.eye; vp = view.vp;
    var GB = tr && tr.places && set.n > 1 ? tr.places.box : null, R0 = (GB ? clamp(0.55 * Math.hypot(GB[1] - GB[0], GB[3] - GB[2]) + 1.7 * tallNow(), 1.9, 16) : 1.9) * s, le = [at[0] + SUN[0] * 12 * s, at[1] + SUN[1] * 12 * s, at[2] + SUN[2] * 12 * s], svp = mm(ortho(R0, R0, 1 * s, 24 * s), look(le, at)), S3 = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
    flare = who[0] && who[0].fx && who[0].fx.glow; layLand(at[0] / s, at[2] / s); skins(who, show); var d = capsuleData(who, show), under = riding() && who.some(function (p) { return p.bike; }) ? Ride.now() : null; if (under) using(under, function () { skins(who.filter(function (p) { return p.bike; }).map(function (p) { return { w: p.bike }; }), 'model'); }); var men = who[0] && who[0].men && Swarm.person(); if (men) using(men, function () { skins(who[0].men, 'model'); });
    gl.disable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    if (d.length) { gl.useProgram(capsDark.p); gl.uniformMatrix4fv(capsDark.u.uVP, false, svp); drawCaps(capsDark, d); }
    gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.u.uVP, false, svp); drawModel(dark, true); if (under) using(under, function () { drawModel(dark, true); }); if (men) using(men, function () { drawModel(dark, true); }); drawThings(dark, true, who, show); drawGun(dark, true, who, show); drawWings(dark, true, who, show); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(rect[0], rect[1], rect[2], rect[3]); var cut = o.cut || rect; gl.enable(gl.SCISSOR_TEST); gl.scissor(cut[0], cut[1], cut[2], cut[3]);
    gl.clearColor(pal.fog[0], pal.fog[1], pal.fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.useProgram(floor.p); lights(floor, svp); if (flare) gl.uniform4f(floor.u.uFlash, flare[0] / s, flare[1] / s, flare[2] / s, flare[3]); gl.uniform1f(floor.u.uCell, o.cell || 1); gl.uniformMatrix4fv(floor.u.uVP, false, mm(vp, S3)); gl.uniformMatrix4fv(floor.u.uSVP, false, mm(svp, S3)); gl.uniform3fv(floor.u.uEye, eye.map(function (x) { return x / s; })); gl.uniform3fv(floor.u.uCol, pal.floor); gl.uniform3fv(floor.u.uLine, pal.line); gl.bindVertexArray(land.vao); gl.drawElements(gl.TRIANGLES, land.count, gl.UNSIGNED_INT, 0);
    if (d.length) { gl.useProgram(caps.p); lights(caps, svp); gl.uniform1f(caps.u.uFar, 34 * s); gl.uniformMatrix4fv(caps.u.uVP, false, vp); drawCaps(caps, d); }
    gl.useProgram(body.p); lights(body, svp); gl.uniform1f(body.u.uFar, 34 * s); gl.uniformMatrix4fv(body.u.uVP, false, vp); drawModel(body); if (under) using(under, function () { drawModel(body); }); if (men) using(men, function () { drawModel(body); }); drawThings(body, false, who, show); drawGun(body, false, who, show); drawWings(body, false, who, show); if (who[0] && who[0].veil) drawVeil(who[0].veil); if (who[0] && who[0].fx) drawPuffs(who[0].fx.d);
    if (set.bones && worlds.length) bones(); gl.disable(gl.SCISSOR_TEST);
  }
  // the camera: at what it looks, from how far, and (sx, sy: -1 to 1) where in the picture that comes to lie
  function viewFrom(at, D, yaw, pit, aspect, sx, sy) {
    var s = model ? model.scale : 1, cp = Math.cos(pit), e = [at[0] + D * cp * Math.cos(yaw), at[1] + D * Math.sin(pit), at[2] + D * cp * Math.sin(yaw)]; e[1] = Math.max(e[1], height(e[0] / s, e[2] / s) * s + 0.12 * s);
    return { eye: e, at: at, vp: mm(persp(0.62, aspect, 0.05 * s, 90 * s, sx, sy), look(e, at)) };
  }
  // two who fight, or one and his post: the middle between their furthest ends, as the camera sees them (one of them may lie there); and from how far all of that is in the picture
  function midst(who) {
    var x = -Math.sin(cam.yaw), z = Math.cos(cam.yaw), lo = 1e9, hi = -1e9, cx = 0, cz = 0; who.forEach(function (p) { cx += p.x / who.length; cz += p.z / who.length; for (var i = 0; i < p.body.length; i += 11) [i, i + 4].forEach(function (j) { var t = p.body[j] * x + p.body[j + 2] * z; if (t < lo) lo = t; if (t > hi) hi = t; }); if (p.post) { var t = p.post[0] * x + p.post[2] * z; lo = Math.min(lo, t); hi = Math.max(hi, t); } });
    var off = hi > lo ? 0.5 * (lo + hi) - (cx * x + cz * z) : 0; return [cx + off * x, cz + off * z];
  }
  function room(who, at, yaw, pit, hw) {
    var D = 0, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit), s = model ? model.scale : 1;
    function see(b, j) { var x = b[j] - at[0], z = b[j + 2] - at[2], r = -x * sy + z * cy, l = x * cy + z * sy; D = Math.max(D, l * cp + (b[j + 1] - at[1]) * sp + (Math.abs(r) + 0.16 * s) / (Math.tan(0.31) * hw)); }
    who.forEach(function (p) { for (var i = 0; i < p.body.length; i += 11) { see(p.body, i); see(p.body, i + 4); } if (p.post) see(p.post, 0); }); return D;
  }
  function frame() {
    if (Film && Film.on) return Film.live();
    var w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2); if (!w || !h) return; if (Rec && Rec.on) { w = Rec.w; h = Rec.h; dpr = 1; } fit(Math.round(w * dpr), Math.round(h * dpr));
    var s = model ? model.scale : 1, who = grab(tr), c0 = cast[0], tgt = [who[0].x, c0.S.mode === 'wings' && c0.S.air ? c0.S.air.y * s : ((c0.S.mode === 'ground' || c0.S.mode === 'fall' || c0.S.mode === 'rise' || !c0.S.mode ? height(c0.S.px, c0.S.pz) : (c0.pose ? c0.pose.root[1] - (c0.S.mode === 'soar' ? 0.95 * c0.ch.L : 0.6) : 0)) + (set.down ? 0.45 : cam.lift || (beast() ? 0.5 * model.height : 0.88 * tallNow()))) * s, who[0].z]; if (c0.X) tgt[1] = who[0].y + 0.80 * s; if (tented() && !plays()) tgt[1] = Swarm.eye(tr)[1] * s;
    if (who.length > 1 && !tr.duel && !set.close) { tgt[0] = tgt[2] = 0; who.forEach(function (p) { tgt[0] += p.x / who.length; tgt[2] += p.z / who.length; }); }      // (the middle of them all)
    var pair = tr.duel && who[1] || who[0].post; if (pair) { var mid = midst(who); tgt[0] = mid[0]; tgt[2] = mid[1]; }
    if (set.show === 'both') { tgt[2] += 0.5 * (beast() ? 1.1 * tallNow() : 1) * s; }
    for (var i = 0; i < 3; i++) cam.at[i] += (tgt[i] - cam.at[i]) * (1 - Math.exp(-cam.dt * (i === 1 ? 5 : 26))); cam.dt = 0;
    if (Math.hypot(tgt[0] - cam.at[0], tgt[2] - cam.at[2]) > 3 * s) cam.at = tgt.slice();
    if (set.close && who[0].hand) cam.hand = who[0].hand;
    if (cam.hand) cam.at = cam.hand.slice();
    var D = (set.close ? 0.26 : 1) * (c0.X ? 1.22 : 1) * cam.dist * s * (cam.lift || cam.hand ? 1 : tallNow()) * Math.max(1, 0.8 * h / w);
    if (pair && !set.close) { var far = room(who, tgt, cam.yaw, cam.pit, w / h) * (who[0].post ? 1.15 : 1); cam.room = cam.room ? cam.room + (far - cam.room) * (far > cam.room ? 0.12 : 0.02) : far; D = Math.max(D, cam.room); } else cam.room = 0;
    paint(who, set.show, viewFrom(cam.at, D, cam.yaw, cam.pit, w / h, 0, 0), [0, 0, cv.width, cv.height]);
  }
  function bones() {
    var v = [], all = {}; model.skins.forEach(function (s) { s.joints.forEach(function (j) { all[j] = 1; }); });
    worlds.forEach(function (w) { model.nodes.forEach(function (n, i) { if (all[i] && n.parent >= 0 && all[n.parent]) v.push(w[i][12], w[i][13], w[i][14], w[n.parent][12], w[n.parent][13], w[n.parent][14]); }); });
    gl.disable(gl.DEPTH_TEST); gl.useProgram(line.p); gl.uniformMatrix4fv(line.u.uVP, false, vp); gl.uniform4f(line.u.uCol, pal.accent[0], pal.accent[1], pal.accent[2], 1); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, v.length / 3); gl.drawArrays(gl.POINTS, 0, v.length / 3); gl.enable(gl.DEPTH_TEST);
  }
  var Rec = null, last = 0, held = false, DT = 1 / 120, pace = 1 / 60, late = 0;
  function tick(now) {
    requestAnimationFrame(tick); if (held) return; var was = Math.min((now - last) / 1000, 0.05), dt; last = now;
    // the screen shows its pictures at an even pace, though the browser may tell us of them a little early or late
    pace = Math.abs(was - pace) > 0.4 * pace ? was : pace + 0.08 * (was - pace); late += was - pace; dt = Math.max(pace + 0.1 * late, 0); late -= dt - pace; if (Math.abs(late) > 0.03) late = 0; advance(set.paused ? 0 : dt * (set.slow ? 0.25 : 1));
    frame(); if (Rec && Rec.on) Rec.frame();
  }
  function advance(dt) { var c9 = cast[0], h9 = c9 && c9.X ? c9.X.h : null; cam.dt += dt || 1 / 60; run(tr, dt); if (h9 != null && set.chase && cast[0] === c9 && !filming) cam.yaw += c9.X.h - h9; if (tr2) run(tr2, dt); readings(); }
  var had = false; function readings() { var it = !!cast[0].S.item; if (it !== had) { had = it; sync(); } var S = cast[0].S, st = S.stats || {}, k = model ? model.scale : 1; if (plays()) { var own = model.own[set.clip]; var also = cast[0].live && cast[0].live.doing; $('read').textContent = (also ? model.own[also.k].name + ', besides ' : '') + own.name + '  ' + own.seconds.toFixed(2) + ' s' + (own.speed ? ', ' + own.speed.toFixed(1) + ' m/s' : ''); return; } if (cast[0].X) { var X9 = cast[0].X, lie = Math.round(Math.abs(Math.asin(clamp(X9.R[0][1], -1, 1))) * 180 / Math.PI), up9 = X9.fl ? X9.fl.high + Ride.V().hover : 0; $('read').textContent = (X9.off > 0.08 ? 'In the air' : set.fly && Ride.floats() ? 'Flying ' + up9.toFixed(1) + ' m up' : X9.v < 0.1 ? 'Standing' : 'Riding') + '  ' + X9.v.toFixed(1) + ' m/s' + (lie > 4 ? ', leaning ' + lie + '\u00b0' : ''); return; } if (driven()) { $('read').textContent = (S.over > 0.3 ? 'On its back' : S.off > 0.07 ? 'In the air' : S.v < 0.05 ? 'Standing' : 'Driving') + '  ' + S.v.toFixed(1) + ' m/s'; return; } $('read').textContent = (st.gait || '') + '  ' + (S.v * Math.sqrt(k)).toFixed(1) + ' m/s' + (st.stride > 0.05 && S.v > 0.05 ? ', stride ' + (st.stride * k).toFixed(2) + ' m' : ''); }

  // ------------------------------------------------------------- the pointer: turn the view; where it rests, the person looks
  var ptr = { on: false, at: null }, fingers = {};
  cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); fingers[e.pointerId] = [e.clientX, e.clientY]; });
  cv.addEventListener('pointermove', function (e) {
    var f = fingers[e.pointerId], ids = Object.keys(fingers), r = cv.getBoundingClientRect();
    if (f) {
      if (ids.length === 2) { var o = fingers[ids[0] == e.pointerId ? ids[1] : ids[0]], d0 = Math.hypot(f[0] - o[0], f[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); cam.dist = clamp(cam.dist * d0 / Math.max(d1, 1), 0.7, set.n > 1 ? 40 : 14); }
      else { cam.yaw += (e.clientX - f[0]) * 0.008; cam.pit = clamp(cam.pit + (e.clientY - f[1]) * 0.006, -0.35, 1.4); }
      fingers[e.pointerId] = [e.clientX, e.clientY];
    }
    if (e.pointerType === 'mouse' && !f && vp) {
      // a point 2.2 m from the head, in the plane across the view through it
      var nx = (e.clientX - r.left) / r.width * 2 - 1, ny = 1 - (e.clientY - r.top) / r.height * 2, s = model ? model.scale : 1, c = cast[0], hd = c.pose && c.pose.head; if (!hd) return;
      var iv = look(eye, cam.at), a = r.width / r.height, t = Math.tan(0.31), dir = [0, 1, 2].map(function (i) { return iv[4 * i] * nx * t * a + iv[4 * i + 1] * ny * t - iv[4 * i + 2]; }), l = Math.hypot(dir[0], dir[1], dir[2]), k = Math.max(cam.dist - 1.1, 0.6);
      ptr.on = true; ptr.at = [eye[0] / s + dir[0] / l * k, eye[1] / s + dir[1] / l * k, eye[2] / s + dir[2] / l * k];
    }
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function (e) { delete fingers[e.pointerId]; }); }); cv.addEventListener('pointerleave', function () { ptr.on = false; });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 0.7, set.n > 1 ? 40 : 14); }, { passive: false });

  // ------------------------------------------------------------- the controls
  function press(el, on) { el.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function seg(id, get, put) { $(id).addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; put(b.dataset.v); sync(); }); segs.push(function () { [].forEach.call($(id).children, function (b) { press(b, String(get()) === b.dataset.v); }); }); }
  var segs = [];
  seg('pace', function () { return riding() ? { 0: 0, 5: 1.4, 12: 2.6, 22: 3.8 }[set.speed] : beast() ? { 0: 0, 0.35: 1.4, 0.65: 2.6, 1: 3.8 }[Math.round(100 * set.speed / model.character.vmax) / 100] : set.speed; }, function (v) { set.speed = riding() ? { 0: 0, 1.4: 5, 2.6: 12, 3.8: 22 }[+v] : beast() ? { 0: 0, 1.4: 0.35, 2.6: 0.65, 3.8: 1 }[+v] * model.character.vmax : +v; if (set.down) up(); });
  seg('ground', function () { return land.kind; }, function (v) { land.kind = v; recast(); });
  seg('way', function () { return set.way; }, function (v) { set.way = v; clearField(); if (v && land.kind === 'stairs') { land.kind = 'flat'; recast(); } if (v && set.speed < 0.3) set.speed = 1.4; });
  $('heed').addEventListener('input', function () { set.heed = +this.value; sync(); }); segs.push(function () { $('heed').value = set.heed; $('heedOut').textContent = set.heed < 0.05 ? 'never' : set.heed > 0.95 ? 'always' : Math.round(100 * set.heed) + '%'; $('heedRow').hidden = !set.way; });
  seg('many', function () { return set.n; }, function (v) { set.n = +v; cam.dist = backOff(); recast(); });
  // how a group stands: its shape, how near and how far, and within what
  var plan = StagePlan($('plan')); function drawPlan() { if (set.n < 2 || !tr || !tr.places || $('groupRow').hidden || !$('plan').offsetParent) return; var css = getComputedStyle(document.documentElement), v = function (n) { return css.getPropertyValue(n).trim(); }; plan(tr.places, tr.cast.map(function (c) { return { x: c.S.px, z: c.S.pz, h: c.S.h }; }), { near: limits().near, at: tr.places.at, outline: set.group.shape === 'box' || !!(set.group.wide || set.group.deep) && !/wedge|ring|loose/.test(set.group.shape), colors: { ink: v('--ink'), muted: v('--muted'), line: v('--line'), accent: v('--accent') } }); }
  seg('groupShape', function () { return set.group.shape; }, function (v) { set.group.shape = v; regroup(); cam.dist = backOff(); });
  [['near', 'near'], ['far', 'far'], ['wide', 'wide'], ['deep', 'deep']].forEach(function (q) { $('gr_' + q[0]).addEventListener('input', function () { var v = +this.value, L; set.group[q[1]] = v; if (q[0] === 'near' && set.group.far && set.group.far < v) set.group.far = v; if (q[0] === 'far') { L = limits(); if (v < L.near) set.group.near = v; } regroup(); sync(); }); $('gr_' + q[0]).addEventListener('change', function () { cam.dist = backOff(); }); });
  segs.push(function () {
    $('groupRow').hidden = set.n < 2 || duelling(); if ($('groupRow').hidden) return; var L = limits(), q = set.group, m = function (v) { return v.toFixed(v < 9.95 ? 2 : 1) + ' m'; }, out = /box|oval|line|column/.test(q.shape), n1 = $('gr_near'), f1 = $('gr_far'), k = L.least, st = k > 1.5 ? 0.1 : 0.05; n1.min = f1.min = Math.ceil(k / st) * st; n1.max = Math.round(8 * k); f1.max = Math.round(14 * k); n1.step = f1.step = st; n1.value = L.near; f1.value = L.far; $('gr_nearOut').textContent = m(L.near); $('gr_farOut').textContent = m(L.far);
    $('gr_wideRow').hidden = !out || q.shape === 'column'; $('gr_deepRow').hidden = !out || q.shape === 'line'; ['wide', 'deep'].forEach(function (e) { var r = $('gr_' + e); r.max = Math.round(28 * k); r.step = k > 1.5 ? 1 : 0.5; r.value = q[e]; $('gr_' + e + 'Out').textContent = q[e] ? m(q[e]) : 'as needed'; });
    var g = tr && tr.places; $('groupSay').textContent = !g ? '' : g.fits < set.n ? 'Only ' + g.fits + ' of ' + set.n + ' have room in there at this distance.' : 'They take up ' + (g.box[3] - g.box[2]).toFixed(1) + ' by ' + (g.box[1] - g.box[0]).toFixed(1) + ' m.'; drawPlan();
  });
  setInterval(function () { if (!document.hidden && !(Film && Film.on)) drawPlan(); }, 120);
  seg('show', function () { return set.show; }, function (v) { set.show = v; });
  /* The panel in eight parts, one of them open: an icon for each, or its number on the keyboard. A dot says that something of it is at work;
     what is not for this body is pale, and says so when it is opened. */
  var PARTS = [].map.call($('parts').children, function (b) { return b.dataset.v; });
  function partOff(v) { if (v === 'hands' && riding()) return 'While he rides, his hands are at the bars. His pistol is under Move.'; if (!model) return ''; if (model.puppet) return /^(move|hands|falls|sound)$/.test(v) ? 'This body plays the clips of its file. What is in here is for bodies that the library moves itself.' : ''; return v === 'hands' && beast() ? 'This is for people.' : ''; }
  function part(v) { if (PARTS.indexOf(v) < 0) return; var was = set.part; set.part = v; sync(); if (was !== v) { $('parts').parentNode.scrollTop = 0; if (window.scrollY > 0) window.scrollTo(0, 0); } }
  $('parts').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) part(b.dataset.v); });
  document.addEventListener('keydown', function (e) { if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return; var k = +e.key; if (k >= 1 && k <= PARTS.length) { part(PARTS[k - 1]); $('parts').children[k - 1].focus({ preventScroll: true }); } });
  segs.push(function () {
    var at = set.part || 'model', busy = { life: set.n > 1, hands: !beast() && (set.kit !== 'hands' || !!set.guard), falls: !!set.down || !!set.way, sound: Sound && Sound.on, film: Film && Film.on || Rec && Rec.on, model: plays() && !!model && !model.puppet };
    [].forEach.call($('parts').children, function (b) { var v = b.dataset.v, off = partOff(v); press(b, v === at); b.classList.toggle('off', !!off); b.classList.toggle('on', !!busy[v] && !off); $('part-' + v).hidden = v !== at || !!off; });
    var t = partOff(at); $('partSays').hidden = !t; $('partSays').textContent = t;
  });
  // a soldier's weapons need a soldier: the same model made into a character once more, from the other body
  seg('kit', function () { return set.kit; }, function (v) { hold(v); });
  act('aim', function () { set.aim = !set.aim; }); act('fire', function () { [tr, tr2].forEach(function (t) { if (t) t.fireT = 1.3; }); }); act('reload', function () { tell('reload', true); });
  function strikeWith(L) { [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { c.blows = (c.blows || []).concat(L).slice(0, 4); }); }); }
  act('slash', function () { strikeWith(['slash']); }); act('backhand', function () { strikeWith(['backhand']); }); act('chop', function () { strikeWith(['chop']); }); act('thrust', function () { strikeWith(['thrust']); }); act('shield', function () { set.shield = !set.shield; }); act('goOn', function () { set.goOn = !set.goOn; }); act('rise', function () { strikeWith(['rise']); }); act('draw', function () { strikeWith(['draw']); }); act('home', function () { set.home = !set.home; [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { c.blows = []; }); }); sync(); });
  seg('stance', function () { return set.stance; }, function (v) { set.stance = v; sync(); }); seg('foeKit', function () { return set.foeKit; }, function (v) { set.foeKit = v; recast(); });
  segs.push(function () { var two = twoHands(); $('bladeRow').hidden = !bladed(); press($('shield'), !!set.shield); press($('goOn'), !!set.goOn); $('shield').hidden = two; $('rise').hidden = !two; $('draw').hidden = !bladed() || !M.BLADES[M.KITS[set.kit].blade].cuts.draw; $('home').hidden = set.foe === 'duel'; press($('home'), !!set.home); $('stanceRow').hidden = !two || set.foe === 'duel' || beast(); $('foeKitRow').hidden = set.foe !== 'duel' || !bladed() || beast(); });
  act('atWork', function () { set.work = !set.work; if (set.work) { set.speed = 0; } }); act('shoulder', function () { set.shoulder = !set.shoulder; }); seg('site', function () { return set.site || ''; }, function (v) { set.site = v; tr.cast.forEach(function (c) { c.site = null; }); });
  $('tempo').addEventListener('input', function () { set.tempo = +this.value; sync(); });
  segs.push(function () { var on = tooled() && !beast(), w = { hammer: ['On a bench', 'In a wall'], axe: ['A log', 'A tree'] }[set.kit]; $('toolRow').hidden = !on; if (!on) return; press($('atWork'), !!set.work); press($('shoulder'), !!set.shoulder); $('shoulder').hidden = set.kit === 'hammer'; $('site').hidden = !w; if (w) [].forEach.call($('site').children, function (b, i) { b.textContent = w[i]; }); $('tempo').value = set.tempo; $('tempoOut').textContent = Math.round(100 * set.tempo) + ' %'; });
  seg('foe', function () { return set.foe; }, function (v) { set.foe = v; if (v) { set.speed = 0; if (set.n > 1) set.n = 1; if (v === 'duel') { cam.dist = Math.max(cam.dist, 4.6); } } recast(); }); segs.push(function () { $('foeRow').hidden = !bladed() || beast(); $('foeSay').hidden = set.foe !== 'duel'; });
  $('gunFile').addEventListener('change', function () { takeGun(this.files[0]); this.value = ''; }); act('gunAway', function () { set.gun = false; hold('hands'); });
  range('kick', 'kick', function (v) { return Math.round(100 * v) + ' %'; }); $('kick').addEventListener('input', function () { [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { arm(c.ch); }); }); });
  seg('gunLike', function () { return gun ? (gun.t.like === 'pistol' && set.twin ? 'pistols' : gun.t.like) : ''; }, function (v) { if (/^pistol/.test(v)) { set.twin = v === 'pistols'; v = 'pistol'; } gun.o.like = v; delete gun.o.len; delete gun.o.mass; measureGun(); useGun(); }); act('gunFlip', function () { gun.o.flip = !gun.o.flip; measureGun(); useGun(); });
  $('gunLen').addEventListener('input', function () { gun.o.len = +this.value; delete gun.o.mass; measureGun(); refit(); }); $('gunMass').addEventListener('input', function () { gun.o.mass = +this.value; measureGun(); refit(); });
  /* Where the shots come out, seen from the front (so his right is on the left), shaded by which way its surfaces face. A tap puts a mark there or takes one away. */
  function drawBores() {
    var cv2 = $('bores'), F = gun.t.front, N = F.N, c = cv2.getContext('2d'), px = c.createImageData(N, N), u, v, k = 480 / N, css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--accent').trim() || '#d8602a';
    function at(x, y) { return x < 0 || y < 0 || x >= N || y >= N ? -1 : F.D[y * N + x]; }
    for (v = 0; v < N; v++) for (u = 0; u < N; u++) { var d = at(N - 1 - u, N - 1 - v), e = 4 * (v * N + u); if (d < 0) continue; var gx = clamp((at(N - 2 - u, N - 1 - v) - at(N - u, N - 1 - v)) / (2 * F.cell), -2, 2), gy = clamp((at(N - 1 - u, N - 2 - v) - at(N - 1 - u, N - v)) / (2 * F.cell), -2, 2), l = (1 + 0.45 * gx + 0.55 * gy) / Math.sqrt(1 + gx * gx + gy * gy), far = clamp((F.most - d) / (0.22 * gun.t.len), 0, 1); l = clamp(0.30 + 0.45 * l, 0.12, 1) * (1 - 0.72 * far); px.data[e] = 236 * l; px.data[e + 1] = 240 * l; px.data[e + 2] = 238 * l; px.data[e + 3] = 255; }
    var o = document.createElement('canvas'); o.width = o.height = N; o.getContext('2d').putImageData(px, 0, 0); c.clearRect(0, 0, 480, 480); c.imageSmoothingEnabled = true; c.drawImage(o, 0, 0, 480, 480);
    gun.t.bores.forEach(function (b, i) { var x = 480 - (b[2] - F.z0) / F.cell * k, y = 480 - (b[1] - F.y0) / F.cell * k; c.beginPath(); c.arc(x, y, 19, 0, 7); c.fillStyle = ink; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1; c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = '#fff'; c.font = '600 24px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), x, y + 1); });
  }
  $('bores').addEventListener('click', function (e) {
    var r = this.getBoundingClientRect(), F = gun.t.front, x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, z1 = F.z0 + (1 - x) * F.N * F.cell, y1 = F.y0 + (1 - y) * F.N * F.cell, near = 24 / r.width * F.N * F.cell, L = gun.t.bores.slice(), hit = -1, best = near, i, j, d = -1, u = Math.floor((z1 - F.z0) / F.cell), v = Math.floor((y1 - F.y0) / F.cell);
    L.forEach(function (b, i) { var q = Math.hypot(b[2] - z1, b[1] - y1); if (q < best) { best = q; hit = i; } });
    if (hit >= 0) { if (L.length === 1) { note('It needs one place at least. Tap another one first.'); return; } L.splice(hit, 1); }
    else { for (i = -5; i <= 5; i++) for (j = -5; j <= 5; j++) if (u + i >= 0 && v + j >= 0 && u + i < F.N && v + j < F.N) d = Math.max(d, F.D[(v + j) * F.N + u + i]); if (d < 0) return; if (L.length > 7) { note('Eight places are the most.'); return; } L.push([d, y1, z1]); }
    setBores(L);
  });
  function setBores(L) { var all = gun.t.salvo > 1; if (L) gun.o.bores = L.map(function (b) { return b.map(function (x) { return x / gun.t.len; }); }); else delete gun.o.bores; gun.o.salvo = all ? (L || gun.t.found).length : 1; measureGun(); refit(); }
  act('boresFound', function () { setBores(null); }); seg('salvo', function () { return gun && gun.t.salvo > 1 ? 'all' : 'turn'; }, function (v) { gun.o.salvo = v === 'all' ? gun.t.bores.length : 1; measureGun(); refit(); });
  // the same file, with what was found and set written into it (asset.extras.clio.thing, as CLIo Rig does)
  act('gunSave', function () {
    var g = gun.glb, j = JSON.parse(JSON.stringify(g.json, function (k, v) { return k === 'cache' ? undefined : v; })), t = gun.t, x = (j.asset.extras = j.asset.extras || {}), c = (x.clio = x.clio || {}), way = [t.m[0], t.m[4], t.m[8]], l = Math.hypot(way[0], way[1], way[2]), nm = gun.name.replace(/[^A-Za-z0-9 ._-]/g, '') + '.glb'; function r(v) { return +v.toFixed(4); } function part(a) { return a.map(function (v) { return r(v / t.len); }); }
    c.thing = Object.assign({}, c.thing, { like: t.like, len: r(t.len), mass: t.mass, muzzle: way.map(function (v) { return r(v / l) + 0; }), grip: part(t.grip), bores: t.bores.map(part), salvo: t.salvo }); if (t.fore) c.thing.fore = part(t.fore); c.thing.gripLow = part(t.gripLow); ['butt', 'eye'].forEach(function (n) { if (gun.o[n] != null) c.thing[n] = r(t[n] / t.len); else delete c.thing[n]; });
    handOver(nm, new Blob([G.write(j, g.bin)], { type: 'model/gltf-binary' })).then(function () { note(nm + ' is saved with its ' + (t.bores.length > 1 ? t.bores.length + ' barrels' : 'barrel') + ', its grip and its weight.'); }, function (e) { note('Not saved: ' + (e && e.message || 'declined') + '.', true); });
  });
  function refit() { [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { arm(c.ch); }); }); sync(); }
  segs.push(function () { var on = !!gun && set.gun && !M.KITS[set.kit].civil && set.kit !== 'hands' && !bladed(); $('gunMore').hidden = !on; $('gunAway').hidden = !on; $('gunName').textContent = on ? gun.name : ''; if (on) { $('gunLen').value = gun.t.len; $('gunLenOut').textContent = gun.t.len.toFixed(2) + ' m'; $('gunMass').value = gun.t.mass; $('gunMassOut').textContent = gun.t.mass.toFixed(1) + ' kg'; press($('gunFlip'), !!gun.o.flip); var nb = gun.t.bores.length; $('salvo').hidden = nb < 2; $('gunSave').hidden = !canSave; $('boresFound').hidden = !gun.o.bores; $('boresSay').textContent = gun.o.bores ? (nb > 1 ? nb + ' places set' : 'One place set') : nb > 1 ? nb + ' barrels found' : 'One barrel found'; drawBores(); } $('armsRow').hidden = !!M.KITS[set.kit].civil || set.kit === 'hands' || bladed() || tooled(); $('kickRow').hidden = $('armsRow').hidden; press($('aim'), set.aim); });
  /* How it is held: marks on the thing from the side (bench/grips.js). Our own things keep what is set in set.grips, by their names, as ch.things
     wants it; a weapon that was brought keeps it with itself (gun.o), and is saved with it. */
  var gripped = StageGrips($('grips'), { pick: function (k) { set.grip = k; sync(); }, move: function (k, p) { setGrip(k, p[0], p[1]); }, done: function () { sync(); } });
  function gripKind() { var k = !beast() && (M.KITS[set.kit].props || [])[0]; return !k || k === 'case' || k === 'trolley' ? '' : k; }
  function gripMine() { return !!gun && set.gun && gun.t.like === gripKind(); }
  function gripMarks() {
    var k = gripKind(); if (!k) return []; var tool = M.KITS[set.kit].tool, own = gripMine(), g = set.grips[k] || {}, D = own ? gun.t : Object.assign({}, M.PROPS[k], g), L = [];
    if (tool) { var h = Object.assign({}, Tools.TOOLS[tool], g.hands); if (h.left != null) L.push({ key: 'left', say: tool === 'shovel' ? 'Left hand' : 'Hand that stays', x: h.left, y: 0, way: 'x', kind: 'hand' }); L.push({ key: 'far', say: h.near === h.far ? (h.left != null ? 'Right hand' : 'Hand') : 'The other, as it hits', x: h.far, y: 0, way: 'x', kind: 'hand' }); if (h.near !== h.far) L.push({ key: 'near', say: 'and as he lifts it', x: h.near, y: 0, way: 'x', kind: 'hand' }); return L; }
    var two = twoHands(), blade = bladed(), way = blade ? 'x' : 'xy'; L.push({ key: 'grip', say: two ? 'Front hand' : 'Hand', x: D.grip[0], y: D.grip[1], way: way, kind: 'hand', low: blade ? null : D.gripLow });
    if (D.fore) L.push({ key: 'fore', say: two ? 'Rear hand' : 'Other hand', x: D.fore[0], y: D.fore[1], way: way, kind: 'hand' }); if (D.butt != null) L.push({ key: 'butt', say: 'Shoulder', x: 0, y: D.butt, way: 'y', kind: 'rest' }); if (D.eye != null && !blade) L.push({ key: 'eye', say: 'Eye', x: Math.max(0.02, D.grip[0] - 0.10), y: D.eye, way: 'y', kind: 'eye' }); return L;
  }
  function gripNow(L) {      // where his hands really are on it, along it and up
    var w = cast[0] && cast[0].pose && cast[0].pose.props && cast[0].pose.props[0], k = gripKind(); if (!w || w.kind !== k || M.KITS[set.kit].tool) return; L.forEach(function (m) { var p = w[m.key]; if (m.kind !== 'hand' || !p || m.key !== 'fore') return; var d = [0, 1, 2].map(function (e) { return p[e] - w.o[e]; }), a = d[0] * w.dir[0] + d[1] * w.dir[1] + d[2] * w.dir[2], u = d[0] * w.up[0] + d[1] * w.up[1] + d[2] * w.up[2]; m.now = [a, u]; });
  }
  function setGrip(key, x, y, tilt) {
    var k = gripKind(), m = gripMarks().filter(function (q) { return q.key === key; })[0], own = gripMine(), g, B = gripped.box, r = function (v) { return Math.round(1e4 * v) / 1e4; }; if (!m) return; x = m.way === 'y' ? m.x : clamp(x, B[0] + 0.01, B[2] - 0.01); y = m.way === 'x' ? m.y : clamp(y, B[1] - 0.04, B[3] + 0.06);
    g = own ? gun.o : set.grips[k] || (set.grips[k] = {}); function put(n, v) { g[n] = own ? typeof v === 'number' ? v / gun.t.len : v.map(function (q) { return q / gun.t.len; }) : typeof v === 'number' ? r(v) : v.map(r); }
    if (M.KITS[set.kit].tool) { var T = Tools.TOOLS[M.KITS[set.kit].tool], h = g.hands || (g.hands = {}), same = T.near === T.far; h[key] = r(x); if (same && key === 'far') { h.near = h.carry = h.far; if (T.high != null) h.high = h.far; if (T.carry !== T.far) delete h.carry; } refit(); return; }
    if (key === 'grip') { var l = m.low ? [m.low[0] - m.x, m.low[1] - m.y] : null; put('grip', [x, y]); if (l) { if (tilt != null) { var n = Math.hypot(l[0], l[1]), a = tilt * Math.PI / 180; l = [-n * Math.sin(a), -n * Math.cos(a)]; } put('gripLow', [x + l[0], y + l[1]]); } else if (!own) { var P = M.PROPS[k]; put('gripLow', [P.gripLow[0] + x - P.grip[0], P.gripLow[1] + y - P.grip[1]]); } }
    else put(key, key === 'fore' ? [x, y] : y); if (own) measureGun(); refit();
  }
  function drawGrips() {
    var k = gripKind(); if (!k || $('gripRow').hidden || !$('grips').offsetParent) return; var L = gripMarks(), css = getComputedStyle(document.documentElement), v = function (n) { return css.getPropertyValue(n).trim(); }, q; gripNow(L);
    if (gripMine()) gripped.thing(gun.pos, gun.idx, gun.t.m, gun.name + gun.t.len + gun.t.m.join()); else { q = Props.mesh(k).main; gripped.thing(q.p, q.i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], k); }
    gripped.draw(L, { on: set.grip, colors: { ink: v('--ink'), muted: v('--muted'), line: v('--line'), accent: v('--accent'), bg: v('--chip') } });
    var f = L.filter(function (m) { return m.now; })[0], away = f ? Math.hypot(f.now[0] - f.x, f.now[1] - f.y) : 0, hands = L.filter(function (m) { return m.kind === 'hand'; }), tight = hands.length > 1 && !M.KITS[set.kit].tool && Math.hypot(hands[0].x - hands[1].x, hands[0].y - hands[1].y) < 0.085;
    $('gripSay').textContent = tight ? 'His hands are on top of each other: a hand is about 9 cm broad.' : away > 0.03 ? 'As he stands now he takes it ' + Math.round(100 * away) + ' cm nearer: ' + (set.aim ? 'his arm does not reach further while he aims.' : 'so it is carried. Aim to see the other way.') : '';
  }
  setInterval(function () { if (!document.hidden && !(Film && Film.on) && !gripped.held) drawGrips(); }, 150);
  $('gripOf').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { set.grip = b.dataset.v; sync(); } });
  ['gripX', 'gripY', 'gripT'].forEach(function (id) { $(id).addEventListener('input', function () { var m = gripMarks().filter(function (q) { return q.key === set.grip; })[0]; if (!m) return; setGrip(m.key, id === 'gripX' ? +this.value : m.x, id === 'gripY' ? +this.value : m.y, id === 'gripT' ? +this.value : null); }); });
  act('gripBack', function () { var k = gripKind(); if (gripMine()) { ['grip', 'gripLow', 'fore', 'butt', 'eye'].forEach(function (n) { delete gun.o[n]; }); measureGun(); } else delete set.grips[k]; refit(); });
  act('gripSee', function () { set.close = !set.close; if (!set.close) cam.hand = null; });
  $('gripCopy').addEventListener('click', function () { var k = gripKind(), o = {}; o[k] = set.grips[k]; var t = 'ch.things = ' + JSON.stringify(o) + ';', b = this; navigator.clipboard.writeText(t).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy the numbers'; }, 1600); }, function () { $('gripSay').textContent = t; }); });
  segs.push(function () {
    var L = gripMarks(), on = L.length > 0; $('gripRow').hidden = !on; if (!on) return; if (!L.some(function (m) { return m.key === set.grip; })) set.grip = L[0].key; var m = L.filter(function (q) { return q.key === set.grip; })[0], box = $('gripOf'), key = L.map(function (q) { return q.key + q.say; }).join();
    if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren.apply(box, L.map(function (q, i) { var b = document.createElement('button'); b.dataset.v = q.key; b.textContent = (i + 1) + '  ' + q.say; return b; })); } [].forEach.call(box.children, function (b) { press(b, b.dataset.v === set.grip); });
    drawGrips(); var B = gripped.box, cm = function (v) { return (100 * v).toFixed(1) + ' cm'; }; $('gripXRow').hidden = m.way === 'y'; $('gripYRow').hidden = m.way === 'x'; $('gripTRow').hidden = !m.low; $('gripX').min = B[0]; $('gripX').max = B[2]; $('gripX').value = m.x; $('gripXOut').textContent = cm(m.x - B[0]); $('gripY').min = B[1] - 0.04; $('gripY').max = B[3] + 0.06; $('gripY').value = m.y; $('gripYOut').textContent = cm(m.y);
    if (m.low) { var t = Math.round(Math.atan2(m.x - m.low[0], m.y - m.low[1]) * 180 / Math.PI); $('gripT').value = t; $('gripTOut').textContent = t + '\u00b0'; } var k = gripKind(), own = gripMine(); $('gripBack').hidden = own ? !(gun.o.grip || gun.o.fore || gun.o.butt != null || gun.o.eye != null) : !set.grips[k]; $('gripCopy').hidden = own || !set.grips[k]; press($('gripSee'), !!set.close);
  });
  // on wheels: brakes, springs, and what the floor is like
  act('brake', function () { set.brake = !set.brake; }); range('springs', 'springs', function (v) { return v < 0.7 ? 'soft' : v < 1.3 ? 'as built' : v < 1.9 ? 'hard' : 'very hard'; }); seg('holds', function () { return String(set.holds); }, function (v) { set.holds = +v; });
  segs.push(function () {
    var on = riding(), V = on && Ride.V(); $('rideMore').hidden = !on; $('rideOwn').hidden = !Ride.has('own'); if (Ride.has('own')) $('rideOwn').textContent = Ride.name('own'); press($('drawn'), set.drawn); press($('firing'), set.firing); $('firing').disabled = !set.drawn; $('mark2').hidden = !set.drawn; press($('chase'), set.chase); $('hover').hidden = !on || !V.hover; $('hover').textContent = set.fly ? 'Land' : 'Take off'; press($('hover'), set.fly); [].forEach.call(document.querySelectorAll('#part-falls .people'), function (e) { if (on) e.hidden = true; });
    if (on) $('rideIs').textContent = V.hover ? 'It has nothing to hold on to but its lean. ' + (set.fly ? 'Height is below.' : 'Jump and Take off get it off the ground.') : 'Nothing holds it up but steering: to go right the bars first turn a little to the left.';
  });
  seg('ride', function () { return set.ride; }, function (v) { mountUp(v); }); seg('gaze', function () { return set.gaze; }, function (v) { set.gaze = v; }); seg('mark2', function () { return set.mark; }, function (v) { set.mark = v; }); act('drawn', function () { set.drawn = !set.drawn; if (!set.drawn) set.firing = false; }); act('firing', function () { set.firing = !set.firing; }); act('chase', function () { set.chase = !set.chase; }); act('hover', function () { set.fly = !set.fly; if (set.fly && set.high < 2) set.high = 4; });
  // onto a machine, or off it
  function mountUp(id) { var was = !!set.ride; set.kit = 'hands'; set.guard = set.close = set.fly = set.drawn = set.firing = false; set.wear = set.foe = set.way = set.gaze = ''; set.clip = ''; cam.hand = null; var p = Ride.take(id); if (id && !was) { set.speed = 8; set.steer = 0; } if (!id && was) set.speed = 1.4; return p; }
  segs.push(function () { var on = driven() || riding(); $('driving').hidden = !on; [].forEach.call($('pace').children, function (b, i) { b.textContent = (on || tented() ? ['Stand', 'Slow', 'Brisk', 'Fast'] : ['Stand', 'Walk', 'Jog', 'Run'])[i]; }); $('crouch').parentNode.firstElementChild.textContent = on || tented() ? 'Low' : 'Crouch'; if (!on) return; $('springs').parentNode.hidden = !!(riding() && Ride.V().hover); $('holds').hidden = $('springs').parentNode.hidden; $('holds').previousElementSibling.hidden = $('holds').hidden; press($('brake'), !!set.brake); $('drivingIs').textContent = riding() ? '' : 'Every wheel finds the ground by itself and turns as far as it has come. ' + (model.character.skid ? 'None of them is steered: it turns as a tank does.' : 'In a curve the inner ones are turned further.') + ' This gives the look of driving; a driving game has its engine for the rest.'; });
  // nothing but arms: how it goes, what there is round it, what it is to do
  var WAYS2 = { crawl: 'Each arm goes for itself: no beat in it and no front. It pulls with some and pushes with others.', haul: 'Arms shot far ahead take hold, and it flings itself after them. With beams above it, it swings.', stilt: 'Bundles of arms carry it high, and are set down in turn.', tumble: 'It rolls over its own arms and never stops falling forwards.', ooze: 'Part of it goes ahead and holds, and the rest is drawn in after it, in slow beats.', lurk: 'It stays where it is, sways, and strikes at what comes within reach.', buried: 'Only its arms are seen. They come up round what they feel above them, and drag it down.' };
  function restyle(again) { set.arms.kept = true; Swarm.restyle(model); var V = model.character; if (again) { set.speed = Math.floor(20 * 0.6 * V.vmax) / 20; recast(); } }
  seg('armStyle', function () { return set.arms.style; }, function (v) { set.arms.style = v; restyle(true); }); seg('prey', function () { return set.prey; }, function (v) { set.prey = v; }); seg('around', function () { return set.around; }, function (v) { set.around = v; });
  act('hunts', function () { set.hunts = !set.hunts; }); act('leap', function () { tell('jump', true); }); act('toss', function () { tell('toss', true); }); act('letgo', function () { tell('let', true); }); act('armBack', function () { set.arms = { style: '', nerve: null, stretch: null, firm: null }; restyle(true); });
  [['nerve', 'nerve'], ['reach', 'stretch'], ['firm', 'firm']].forEach(function (q) { $(q[0]).addEventListener('input', function () { set.arms[q[1]] = +this.value; restyle(); sync(); }); });
  segs.push(function () { var on = tented(); $('tent').hidden = !on; document.body.classList.toggle('tent', on); if (!on) return; var V = model.character, Q = Tents.STYLES[V.style], nv = V.nerve == null ? Q.nerve : V.nerve, fm = V.firm == null ? Q.firm : V.firm; $('armIs').textContent = WAYS2[V.style]; $('nerve').value = nv; $('nerveOut').textContent = nv < 0.15 ? 'calm' : nv < 0.45 ? 'uneasy' : nv < 0.75 ? 'restless' : 'frantic'; $('reach').value = V.stretch; $('reachOut').textContent = V.stretch.toFixed(1) + ' times'; $('firm').value = fm; $('firmOut').textContent = fm < 0.2 ? 'runny' : fm < 0.5 ? 'soft' : fm < 0.8 ? 'firm' : 'hard'; press($('hunts'), set.hunts); $('leap').disabled = !!(Q.fixed || Q.under); $('toss').disabled = $('letgo').disabled = !(cast[0] && cast[0].S.held != null); $('firm').parentNode.hidden = !!Q.under; $('jump').parentNode.hidden = true; });
  segs.push(function () { if (!tented()) $('jump').parentNode.hidden = false; });
  // creatures: with wings they fly from the start, and there is no need to look for it
  seg('air', function () { if (!model || !model.flies) return ''; var x = set.speed / model.character.vmax; return x < 0.02 ? 'hover' : x < 0.35 ? 'slow' : x < 0.75 ? 'cruise' : 'fast'; }, function (v) { set.speed = Math.floor(20 * { hover: 0, slow: 0.22, cruise: 0.55, fast: 1 }[v] * model.character.vmax) / 20; sync(); });
  segs.push(function () { $('flight').hidden = !beast() || driven() || tented(); if (!beast()) return; $('air').hidden = !model.flies; $('flightIs').textContent = model.flies ? 'It has wings, so it flies from the moment it is opened. Steer it with Speed, Turn and Height at the top; how fast the wings beat follows from its weight and span.' : 'This one has no wings and stays on the ground. A model with wings flies by itself: CLIo Rig gives it their bones (a limb of the kind "wing" in its plan).'; });
  function mind() { [tr, tr2].forEach(function (t) { if (t) manners(t); }); }
  seg('manner', function () { return set.manner; }, function (v) { set.manner = v; set.chosen = true; mind(); });
  range('much', 'much', function (v) { return Math.round(100 * v) + '%'; }); $('much').addEventListener('input', mind); segs.push(function () { $('muchRow').hidden = !set.manner || beast(); });
  range('heavy', 'heavy', function (v) { return v < 0.03 ? 'not at all' : Math.round(100 * v) + '%'; }); range('ease', 'ease', function (v) { return v < 0.03 ? 'off' : Math.round(100 * v) + '%'; });
  function range(id, key, fmt) { $(id).addEventListener('input', function () { set[key] = +this.value; if (key === 'speed' && set.down) up(); sync(); }); segs.push(function () { $(id).value = set[key]; $(id + 'Out').textContent = fmt(set[key]); }); }
  range('speed', 'speed', function (v) { return v.toFixed(2) + ' m/s'; }); segs.unshift(function () { var most = riding() ? Ride.most() : set.ride ? 30 : beast() ? Math.floor(model.character.vmax * 20) / 20 : 6.5; $('speed').max = most; if (set.speed > most) set.speed = most; [].forEach.call(document.querySelectorAll('.people'), function (e) { e.hidden = beast(); }); [].forEach.call(document.querySelectorAll('.legs, .wheels, .arms'), function (e) { e.hidden = tented() ? !e.classList.contains('arms') : e.classList.contains('arms') || driven() !== e.classList.contains('wheels'); }); $('nature').hidden = !beast(); }); range('steer', 'steer', function (v) { return v === 0 ? 'straight' : v > 0 ? 'right' : 'left'; }); range('life', 'life', function (v) { return v.toFixed(2); }); range('crouch', 'crouch', function (v) { return Math.round(100 * v) + '%'; });
  var made = null; window.StageFigure = window.StageFigure || function () { return made || (made = ClioFigure(G)({ fine: 1.2 })); };
  function again() { return { way: set.blow.way || undefined, pace: set.blow.pace }; }
  function up() { [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { var S = c.S; if (S.mode === 'fall') { if (!Rise.up(S, c.ch, env, again())) S.fall.then = Object.assign({ after: 0 }, again()); } else if (S.mode === 'ragdoll') M.stand(S, c.ch, env); }); }); set.down = false; }
  function tell(k, v) { [tr, tr2].forEach(function (t) { if (t) t.once[k] = v; }); }
  function act(id, f) { $(id).addEventListener('click', function () { f(); sync(); }); }
  act('jump', function () { tell('jump', true); });
  // a creature's mouth (js/mouth.js)
  [['mBite', 'bite'], ['mRoar', 'roar'], ['mReveal', 'reveal']].forEach(function (b) { act(b[0], function () { set.gape = 0; tell('mouth', b[1]); }); });
  range('gape', 'gape', function (v) { return v ? Math.round(100 * v) + ' %' : 'no'; }); segs.push(function () { $('mouth').hidden = !(model && model.creature && model.mouth); });
  // wings for those who have none: off the ground and down again
  seg('wear', function () { return set.wear; }, function (v) { set.wear = v; if (v && set.kit !== 'hands') set.kit = 'hands'; [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c) { if (c.S.mode === 'soar') { M.place(c.S, c.ch, env, c.S.px, c.S.pz, c.S.h); c.S.mode = 'ground'; c.S.air = c.S.soar = null; } Winged.wear(c.S, c.ch, v ? { kind: v } : null); c.wings = null; }); }); });
  function flying() { return cast[0] && (cast[0].S.mode === 'soar' || cast[0].S.wear && cast[0].S.wear.up != null); }
  function flight(t, down) { t.cast.forEach(function (c) { if (down) Winged.land(c.S); else Winged.takeOff(c.S, c.ch, env); }); }
  act('soar', function () { if (set.kit !== 'hands') { set.kit = 'hands'; note('With empty hands: they are needed for balance.'); } var d = flying(); if (!d) cam.dist = Math.max(cam.dist, 6.4); [tr, tr2].forEach(function (t) { if (t) flight(t, d); }); });
  $('high').addEventListener('input', function () { set.high = +this.value; sync(); }); segs.push(function () { $('high').value = set.high; $('highOut').textContent = set.high.toFixed(1) + ' m'; $('soar').disabled = !set.wear; $('soar').textContent = flying() ? 'Land' : 'Take off'; $('highRow').hidden = !set.wear && !(model && model.flies) && !(riding() && Ride.floats() && set.fly); $('high').max = riding() && Ride.floats() ? 15 : 4; $('high').value = set.high; }); act('hit', function () { var h = cast[0].S.h + 2.4; tell('hit', { impulse: [1.6 * Math.cos(h), 0, 1.6 * Math.sin(h)] }); });
  act('fists', function () { set.guard = !set.guard; });
  // something small at hip height in front, taken with the right hand; pressed again, it is put back
  var things = ['apple', 'teacup', 'book', 'mushroom'], nth = 0; function front(S, x, z, y) { var c = Math.cos(S.h), s = Math.sin(S.h), px = S.px + x * c - z * s, pz = S.pz + x * s + z * c; return [px, height(px, pz) + y, pz]; }
  function lay(t, i, only) { var S = t.cast[0].S; if (!t.table || !only && Math.hypot(t.table.at[0] - S.px, t.table.at[2] - S.pz) > 0.75) t.table = { at: front(S, 0.55, 0.18, 0.95), kind: 1 + ['mushroom', 'teacup', 'book', 'apple'].indexOf(things[i % 4]), item: things[i % 4] }; if (!only) t.once.take = { at: t.table.at, item: t.table.item, hand: 0 }; }
  function putBack(t) { var S = t.cast[0].S, near = t.table && Math.hypot(t.table.at[0] - S.px, t.table.at[2] - S.pz) < 0.75; if (!near) t.table = null; t.once.place = { at: near ? t.table.at : front(S, 0.5, 0.12, 0.92) }; }
  act('take', function () { var S = cast[0].S; if (S.v > 0.3 || set.speed > 0) { set.speed = 0; return note('Standing still first: press it again.'); } var had = S.item; [tr, tr2].forEach(function (t) { if (t) { if (had) putBack(t); else lay(t, nth); } }); if (!had) nth++; });
  act('hands', function () { set.close = !set.close; if (!set.close) { cam.hand = null; } });
  // knocked down by a force: how hard, from where, and where it lands
  var WAY = { front: Math.PI, back: 0, left: Math.PI / 2, right: -Math.PI / 2 };
  function blow(t, who) { var c = t.cast[who || 0], b = set.blow, w = c.S.h + WAY[b.from] + 0.22 * Math.sin(7.3 * (t.clock || 0) + set.seed); return Fall.knock(c.S, c.ch, env, { push: [b.push * Math.cos(w), 0.03 * b.push, b.push * Math.sin(w)], at: b.at, out: b.out, up: b.up ? b.out ? 2.6 : 0.7 : false, rise: again() }); }
  act('drop', function () { if (set.down) return up(); var said = null; [tr, tr2].forEach(function (t) { if (t) said = blow(t) || said; }); if (said === 'falls' || said === 'staggers') set.down = true; else if (said) note(said === 'sways' ? 'Too light: he only sways.' : 'He takes a few steps and stays up. Push harder.'); });
  seg('from', function () { return set.blow.from; }, function (v) { set.blow.from = v; }); seg('where', function () { return set.blow.at; }, function (v) { set.blow.at = v; });
  $('push').addEventListener('input', function () { set.blow.push = +this.value; sync(); }); segs.push(function () { var p = set.blow.push; $('push').value = p; $('pushOut').textContent = p + ' N s'; $('pushIs').textContent = 'As hard as ' + (p < 90 ? 'a nudge.' : p < 160 ? 'a shove.' : p < 300 ? 'a tackle.' : p < 450 ? 'the kick of a horse.' : 'a car.'); press($('out'), set.blow.out); });
  act('out', function () { set.blow.out = !set.blow.out; }); act('getsup', function () { set.blow.up = !set.blow.up; }); seg('upway', function () { return set.blow.way; }, function (v) { set.blow.way = v; });
  $('uppace').addEventListener('input', function () { set.blow.pace = +this.value; sync(); }); segs.push(function () { var p = set.blow.pace; $('uppace').value = p; $('uppaceOut').textContent = p < 0.65 ? 'hurt' : p < 0.9 ? 'slow' : p < 1.2 ? 'as people do' : 'in a hurry'; press($('getsup'), set.blow.up); });
  function box3(t) { t.guardT = 2.4; t.punches = ['jab', 'cross', 'hook']; }
  act('punch', function () { box3(tr); if (tr2) box3(tr2); }); act('other', function () { set.seed = 1 + Math.floor(Math.random() * 998); [tr, tr2].forEach(function (t) { if (t) t.cast.forEach(function (c, k) { (tented() ? Tents : driven() ? Wheels : M).setSeed(c.S, set.seed + 31 * k); c.live = null; }); }); });
  act('pause', function () { set.paused = !set.paused; }); act('slow', function () { set.slow = !set.slow; }); act('bones', function () { set.bones = !set.bones; });
  function sync() {
    segs.forEach(function (f) { f(); }); press($('pause'), set.paused); press($('slow'), set.slow); press($('bones'), set.bones); press($('drop'), set.down); press($('fists'), !!set.guard); press($('hands'), !!set.close); $('take').textContent = cast[0] && cast[0].S.item ? 'Put it down' : 'Take something'; $('drop').textContent = set.down ? 'Get up' : 'Knock down'; $('who').textContent = 'person ' + set.seed;
    $('lifeClip').hidden = !plays(); $('lifeSays').hidden = plays(); $('who').textContent = (beast() ? 'number ' : 'person ') + set.seed; $('show').hidden = !model || driven() || tented(); $('bones').hidden = !model; $('save').hidden = !model || !canSave || !!model.puppet && !recipe.last;
  }

  // ------------------------------------------------------------- a model comes in
  // saving: a plain page hands the file over itself; one shown inside a host asks it for the means to
  var inside = !!(window.claude && typeof window.claude.use === 'function'), canSave = !inside, saver = null, fileName = 'figure';
  if (inside) window.claude.use('downloads').then(function (d) { saver = d; canSave = !!d; sync(); }, function () { });
  function handOver(name, blob) {
    if (saver) return saver.save({ filename: name, data: blob }).then(function () { return ''; });
    var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); return Promise.resolve('');
  }
  /* A file without a skeleton may be a weapon, or a figure that has yet to be rigged. That is not guessed: what was on the
     stage stays, and he says. Under "Your own weapon" it is known. */
  var asked = null; function askGun(g, name) { asked = g ? { g: g, name: name } : null; $('askGun').hidden = !g; if (g) note(name + ' has no skeleton, so it cannot move by itself. If it is a figure, CLIo Rig gives it one; then open it again. If it is a weapon, it can be held.'); }
  $('askGunYes').addEventListener('click', function () { var q = asked; if (!q) return; askGun(null); if (beast()) { note('What is on the stage has no hands to hold it. Open a person first.', true); return; } openGun(q.g, q.name).then(function () { part('hands'); }).catch(function (e) { note(e.message, true); }); });
  function takeGun(file) { if (!file) return; note('Reading ' + file.name + ' ...'); file.arrayBuffer().then(function (b) { var g = G.read(b); if (!(g.json.meshes || []).length) throw new Error('There is no shape in this file.'); if (beast()) throw new Error('What is on the stage has no hands to hold it. Open a person first.'); askGun(null); return openGun(g, file.name); }).then(function () { part('hands'); }, function (e) { note(e.message, true); }); }
  function show(bytes, name) {
    try {
      var g0 = G.read(bytes); askGun(null); if (!(g0.json.skins || []).length && (g0.json.meshes || []).length) { askGun(g0, String(name)); return Promise.resolve(); }
      var m, onWheels, says = ((g0.json.asset && g0.json.asset.extras || {}).clio || {}).tentacles, tn = says ? Tents.open(g0) : null; if (tn) m = armsOnly(g0, tn); else try { m = Models.open(bytes, {}); } catch (e) { if ((tn = Tents.open(g0))) m = armsOnly(g0, tn); else { if ((onWheels = Wheels.open(g0)) && onWheels.vehicle.rider) { var nm9 = String(name).replace(/\.[^.]*$/, ''), first = (!model || beast()) && window.StageFigure ? show(window.StageFigure(), 'Figure') : Promise.resolve(); return first.then(function () { mountUp(''); return Ride.own(g0, onWheels, nm9); }).then(function () { set.speed = 8; window.StageReady = (window.StageReady || 0) + 1; part('move'); note(Ride.name('own') + ': he rides it.'); sync(); }); } if (onWheels) m = rolling(g0, onWheels); else if (!(g0.json.animations || []).length || !(g0.json.skins || []).length) throw e; else m = puppet(g0); } }
      m.own = ownClips(m.glb); return build(m).then(function (r) {
        model = m; shapes = r.shapes; jData = null; set.brake = false; if (m.tent) { if (!set.arms.kept) set.arms = { style: '', nerve: null, stretch: null, firm: null }; Swarm.restyle(m); } set.clip = m.puppet ? '0' : ''; clipButtons(); if (!recipe.making) recipe.last = null; if (!set.chosen) set.manner = armoured(m) ? 'trained man' : ''; if (bytes === made) dress(); fileName = String(name).replace(/\.[^.]*$/, ''); set.show = 'model'; if (m.creature) { set.speed = 0.35 * m.character.vmax; set.guard = set.close = false; set.kit = 'hands'; cam.hand = null; } suit(); recast(); report(name, model, r); window.StageReady = (window.StageReady || 0) + 1;
      });
    } catch (e) { note(e.message, true); return Promise.resolve(); }
  }
  /* A skeleton that the library cannot move by itself, but with clips in the file: it only plays them. */
  function puppet(g) {
    var rest = G.worldOf(g), lo = 1e9, hi = -1e9, on = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], ex = g.json.asset && g.json.asset.extras && g.json.asset.extras.clio || {}; g.json.meshes.forEach(function (m) { m.primitives.forEach(function (p) { var a = g.json.accessors[p.attributes.POSITION]; if (a.min) { lo = Math.min(lo, a.min[1]); hi = Math.max(hi, a.max[1]); } }); });
    return { puppet: true, creature: true, kind: 'puppet', glb: g, nodes: g.nodes, order: g.order, rest: rest, skins: g.json.skins.map(function (s) { return { joints: s.joints, ibm: s.inverseBindMatrices != null ? g.array(s.inverseBindMatrices) : null }; }), legs: [], wings: [], animated: [], missing: [], label: ex.name, height: hi - lo, scale: 1, character: M.CHARACTERS.person, measures: {}, bones: { arm: [{ fingers: [] }, { fingers: [] }], leg: [{}, {}] }, toCharacter: on, pose: function () { return null; }, matrices: function () { return rest.map(function (m) { return mm(on, m); }); } };
  }
  /* On wheels: the same, but js/wheels.js drives it. */
  function rolling(g, w) { var m = puppet(g); m.puppet = false; m.kind = 'machine'; m.drives = w; m.character = w.vehicle; m.height = w.height; m.mass = w.vehicle.mass; return m; }
  /* Nothing but arms: the same, and js/tentacles.js moves it. */
  function armsOnly(g, w) { var m = puppet(g), V = w.character; m.puppet = false; m.kind = 'creature'; m.tent = true; m.drives = w; m.character = V; m.height = 1.15 * V.L; m.long = (Tents.STYLES[V.style].tall ? 2.0 : Tents.STYLES[V.style].rolls ? 3.1 : 2.5) * V.L; m.ahead = 0; m.mass = V.mass; return m; }
  function ownClips(g) { return (g.json.animations || []).map(function (a, i) { var x = a.extras || {}; return { i: i, name: a.name || 'clip ' + (i + 1), seconds: G.clipLength(g, i), loop: x.loop !== false, speed: x.speed || 0 }; }).filter(function (k) { return k.seconds > 0.05; }); }
  function clipButtons() {
    var L = model.own; $('clipsPart').hidden = !L.length; $('clipFound').hidden = true; $('clipSays').textContent = ''; document.body.classList.toggle('puppet', !!model.puppet); if (!L.length) return;
    $('clips').replaceChildren.apply($('clips'), (model.puppet ? [] : [['', 'None: it moves by itself']]).concat(L.map(function (k, i) { return [String(i), k.name]; })).map(function (q) { var b = document.createElement('button'); b.textContent = q[1]; b.dataset.v = q[0]; return b; }));
  }
  // what was found, as a list: what is wrong, and under it what to change
  function found(el, list) { el.hidden = !list.length; el.replaceChildren.apply(el, list.map(function (p) { var li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span'); li.className = p.level; b.textContent = p.where + ': ' + p.say; s.textContent = p.hint; li.appendChild(b); if (p.hint) li.appendChild(s); return li; })); }
  function asText(list) { return list.map(function (p) { return p.level.toUpperCase() + ' ' + p.where + ': ' + p.say + (p.hint ? ' ' + p.hint : ''); }).join('\n'); }
  // whoever is that broad in the chest wears armour, and walks like one who is used to it
  function armoured(m) { var b = m.character && m.character.broad; return !m.creature && !!b && b.wide > 0.21; }
  function report(name, m, r) {
    if (m.creature) return tellBeast(name, m, r);
    var F = m.measures, s = m.scale, f = m.bones.arm[0].fingers.length + m.bones.arm[1].fingers.length;
    var rows = [['Height', m.height ? m.height.toFixed(2) + ' m' : 'unknown'], ['Leg, hip to sole', (F.hipY * s).toFixed(2) + ' m'], ['Arm', ((F.armUpper + F.armLower) * s).toFixed(2) + ' m'], ['Bones', m.skins[0].joints.length + (f ? '' : ', no fingers')], ['Fingers', !f ? 'none found' : m.madeFingers ? 'given bones here' : 'its own'], ['Surface', r.faces.toLocaleString('en') + ' faces'], ['Bones found by', m.byShape ? 'their places' : 'their names']];
    $('facts').replaceChildren.apply($('facts'), [].concat.apply([], rows.map(function (q) { var a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = q[0]; b.textContent = q[1]; return [a, b]; }))); $('name').textContent = name;
    var miss = m.missing.filter(function (x) { return x; }); note(miss.length ? 'Not found in its skeleton: ' + miss.join(', ') + '. The rest moves without them.' : 'Every bone the motion needs was found.' + (m.madeFingers ? ' Its hands had no finger bones: they were put in, and are saved with the clips.' : ''));
  }
  function tellBeast(name, m, r) {
    if (m.tent) { var X = m.character; facts2([['What it is', 'nothing but arms'], ['Arms', X.arms.length + ', ' + X.L.toFixed(2) + ' m long'], ['They stretch', 'to ' + (X.stretch * X.L).toFixed(1) + ' m'], ['Links', X.n + ' in each'], ['Weight', X.mass.toFixed(0) + ' kg'], ['Surface', r.faces.toLocaleString('en') + ' faces'], ['Top speed', X.vmax.toFixed(1) + ' m/s']]); $('name').textContent = m.label || name; note((recipe.making ? 'Made from a recipe' : 'Its arms were found by their bones') + ': only its arms move it. How it goes, what it holds on to and what it hunts is under Move.'); return; }
    if (m.drives) { var V = m.character, W2 = m.drives; facts2([['What it is', 'on ' + V.wheels.length + ' wheels'], ['Wheels', (2 * V.r).toFixed(2) + ' m high, ' + V.wheels[0].w.toFixed(2) + ' broad'], ['Apart', V.base.toFixed(2) + ' m along, ' + V.track.toFixed(2) + ' across'], ['Springs', 'in by ' + (100 * V.up).toFixed(0) + ' cm, out by ' + (100 * V.down).toFixed(0)], ['Weight', V.mass.toFixed(0) + ' kg'], ['Hangs on', W2.wheels[0].link != null ? 'arms' + (W2.wheels[0].shock != null ? ' with springs' : '') : 'the body'], ['On top', [W2.turret != null ? 'a turret' : '', W2.whips.length ? W2.whips.length + (W2.whips.length > 1 ? ' antennas' : ' antenna') : ''].filter(Boolean).join(', ') || 'nothing that moves'], ['Surface', r.faces.toLocaleString('en') + ' faces'], ['Top speed', V.vmax.toFixed(1) + ' m/s']]); $('name').textContent = m.label || name; note((recipe.making ? 'Made from a recipe' : 'Its wheels were found by their bones') + ': it is driven live, every wheel on its own spring.'); return; }
    function facts2(rows) { $('facts').replaceChildren.apply($('facts'), [].concat.apply([], rows.map(function (q) { var a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = q[0]; b.textContent = q[1]; return [a, b]; }))); }
    if (m.puppet) { $('facts').replaceChildren(); $('name').textContent = m.label || name; note('The library does not know this skeleton, so it cannot walk it: it plays the clips in the file.'); return; }
    var rows = [['What it is', m.kind === 'machine' ? 'a machine' : 'a creature'], ['Height', m.height ? m.height.toFixed(2) + ' m' : 'unknown'], m.flies ? ['Wings', m.character.wing.span.toFixed(2) + ' m across'] : ['Legs', String(m.legs.length)], ['Bones', String(m.skins[0].joints.length)], ['Surface', r.faces.toLocaleString('en') + ' faces'], ['Top speed', m.character.vmax.toFixed(1) + ' m/s']]; if (m.flies) { var W = m.character.wing, K = Wings.measures(m.character); rows.push(['Moves as if', (W.span * W.big).toFixed(0) + ' m across, ' + Math.round(K.mass) + ' kg'], ['Beats', K.beat.toFixed(1) + ' a second']); }
    $('facts').replaceChildren.apply($('facts'), [].concat.apply([], rows.map(function (q) { var a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = q[0]; b.textContent = q[1]; return [a, b]; }))); $('name').textContent = m.label || name;
    note(m.flies ? 'A skeleton from CLIo Rig, with wings: how fast they beat follows from its weight and its span.' : (recipe.making ? 'Made from a recipe' : 'A skeleton from CLIo Rig') + ': its steps, its reach and its top speed follow from the length and the places of its own legs.');
  }
  function take(file) { if (!file) return; if (/\.(json|txt)$/i.test(file.name)) { file.text().then(function (t) { $('recipe').value = t; openRecipe(true); makeRecipe(t); }); return; } if (!/\.glb$/i.test(file.name)) { note(/\.gltf$/i.test(file.name) ? 'A .gltf comes in several files. Export it as one .glb.' : 'This reads .glb files. In Meshy, choose GLB when you download.', true); return; } note('Reading ' + file.name + ' ...'); file.arrayBuffer().then(function (b) { return show(b, file.name); }).catch(function (e) { note(e.message, true); }); }
  $('file').addEventListener('change', function () { take(this.files[0]); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); document.body.classList.add('drag'); }); }); ['dragleave', 'drop'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); if (n === 'drop' || !e.relatedTarget) document.body.classList.remove('drag'); }); });
  document.addEventListener('drop', function (e) { var l = e.dataTransfer && [].slice.call(e.dataTransfer.files), t = l && l.filter(function (q) { return /\.(ttf|otf|woff2?)$/i.test(q.name); }), pic = l && l.filter(function (q) { return /\.(svg|png|jpe?g|webp)$/i.test(q.name); })[0]; if (t && t.length) { if (!Film.on) Film.open(true); Film.type.files(t); part('film'); $('letters').scrollIntoView({ block: 'nearest' }); return; } if (pic) { if (!Film.on) Film.open(true); Film.put('title', 'own'); Film.brand.file(pic); part('film'); $('ownLogo').scrollIntoView({ block: 'nearest' }); return; } take(l && l[0]); });
  $('save').addEventListener('click', function () {
    var bt = this; bt.disabled = true; note('Recording the clips ...'); setTimeout(function () {
      try {
        var clips = tented() ? Tents.record(model.drives, { fps: 24, seed: set.seed }) : driven() ? Wheels.record(model.drives, { fps: 24 }) : model.record(B, { frames: 24, fps: 24, kit: M.kitFits(model.character, set.kit) ? set.kit : 'hands', seed: set.seed, manner: set.manner || null, much: set.much, style: Object.assign({}, STYLE, { weight: set.heavy, ease: 0 }) }), out = new Blob([tented() ? Tents.bake(model.drives, clips, { keep: true }) : driven() ? Wheels.bake(model.drives, clips, { keep: true }) : model.bake(clips, { keep: !!recipe.last })], { type: 'model/gltf-binary' }), nm = fileName.replace(/[^A-Za-z0-9 ._-]/g, '') + '_clio.glb';
        if (saver) out.arrayBuffer().then(function (ab) {
          return saver.save({ filename: nm, data: out }).catch(function (e) {      // a host that does not hand over .glb files gets it packed
            if (!/type|extension|format|support/i.test((e && e.code || '') + ' ' + (e && e.message || ''))) throw e; return saver.save({ filename: nm + '.zip', data: new Blob([B.zip([{ name: nm, data: new Uint8Array(ab) }])]) });
          });
        }).catch(function (e) { note('Not saved: ' + (e && e.message || 'declined') + '.', true); }); else { var u = URL.createObjectURL(out), a = document.createElement('a'); a.href = u; a.download = nm; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }
        note(clips.length + ' clips written into ' + nm + ': ' + clips.map(function (c) { return c.name; }).join(', ') + '.');
      } catch (e) { note('The clips could not be made: ' + e.message, true); } bt.disabled = false;
    }, 30);
  });
  // ------------------------------------------------------------- its own clips, and models from a recipe
  seg('clips', function () { return set.clip; }, function (v) { set.clip = v; tr.cast.forEach(function (c) { c.live = null; }); });
  $('lookOver').addEventListener('click', function () { var bt = this; bt.disabled = true; $('clipSays').textContent = 'Looking ...'; setTimeout(function () { try { var r = ClioClipCheck(G)(model.glb); found($('clipFound'), r.problems); $('clipSays').textContent = r.clips.length + (r.clips.length === 1 ? ' clip, ' : ' clips, ') + (r.problems.length ? r.problems.length + ' found' : 'nothing found wrong'); } catch (e) { $('clipSays').textContent = e.message; } bt.disabled = false; }, 30); });
  var recipe = { last: null, making: false, report: '' }, Recipes = null, library = window.StageRecipes || { guide: '', examples: {} };
  function openRecipe(on) { $('recipeMore').hidden = !on; $('recipeOpen').setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) layPieces(); }
  function tellRecipe(t, list) { $('recipeSay').textContent = t; found($('recipeFound'), list || []); recipe.report = asText(list || []); $('recipeTell').hidden = !(list || []).length; }
  function kitchen() { return Recipes = Recipes || ClioRecipe(G, ClioForm, { unwrap: ClioUnwrap, paint: ClioPaint, jpeg: ClioJpeg }); }
  // ---- help: the guide's ready pieces that suit this body, and its bones by name (bench/pieces.js)
  var Pieces = null, piece = { tab: 'on', was: null }; function cook() { return Pieces = Pieces || StagePieces(library.guide, kitchen()); }
  function written() { var q = kitchen().read($('recipe').value || '{}'); return q.recipe; }
  function layPieces() {
    if ($('recipeMore').hidden) return; var P = cook(), r = written(), box = $('pieces'), T = piece.tab, had = $('piecePart').value; [].forEach.call($('pieceTabs').children, function (b) { press(b, b.dataset.v === T); }); $('pieceInto').hidden = T !== 'surface' || !r || !(r.parts || []).length; $('pieceBack').hidden = piece.was == null;
    if (!r) { box.replaceChildren(); $('pieceSay').textContent = $('recipe').value.trim() ? 'The text above is not whole JSON yet.' : 'Take one of the examples above, or write a recipe.'; return; } $('pieceSay').textContent = '';
    $('piecePart').replaceChildren.apply($('piecePart'), (r.parts || []).map(function (p) { var o = document.createElement('option'); o.value = o.textContent = p.name || ''; return o; })); if (had && (r.parts || []).some(function (p) { return p.name === had; })) $('piecePart').value = had;
    function row(name, say, title, go) { var b = document.createElement('button'), s = document.createElement('small'); b.textContent = name; s.textContent = say; if (title) b.title = title; b.appendChild(s); b.addEventListener('click', go); return b; }
    if (T === 'bones') { box.replaceChildren.apply(box, P.bones(r).map(function (b) { return row(b.name, b.p.map(function (x) { return x.toFixed(2); }).join(', '), 'Puts this name where the cursor is', function () { var t = $('recipe'), i = t.selectionStart, j = t.selectionEnd; t.setRangeText('"' + b.name + '"', i, j, 'end'); t.focus(); }); })); if (!box.children.length) $('pieceSay').textContent = 'It has no bones yet.'; return; }
    var L = P.list.filter(function (q) { return (T === 'surface' ? !!q.into : T === 'move' ? /^Movements/.test(q.group) : /^On an? /.test(q.group)) && !P.fits(q, r); });
    box.replaceChildren.apply(box, L.map(function (q) { return row(q.name, q.say, q.text, function () { piece.was = $('recipe').value; $('recipe').value = P.write(P.put(q, r, $('piecePart').value)); var clip = Object.keys(q.json.clips || {})[0]; makeRecipe($('recipe').value).then(function (x) { layPieces(); $('pieceSay').textContent = x && x.bytes ? q.name + ': it is in.' : ''; if (clip && x && x.bytes) { var c = [].filter.call($('clips').children, function (b) { return b.textContent.indexOf(clip) === 0; }).pop(); if (c) c.click(); } }); }); })); if (!L.length) $('pieceSay').textContent = 'None of the ready pieces suits this body.';
  }
  $('pieceTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; piece.tab = b.dataset.v; layPieces(); }); $('recipe').addEventListener('change', layPieces);
  $('pieceBack').addEventListener('click', function () { if (piece.was == null) return; $('recipe').value = piece.was; piece.was = null; makeRecipe($('recipe').value).then(layPieces); });
  // where the text is broken, the cursor goes
  function pointAt(text) { try { JSON.parse(text); } catch (e) { var m = /position (\d+)/.exec(e.message), l = /line (\d+) column (\d+)/.exec(e.message), i = m ? +m[1] : l ? text.split('\n').slice(0, +l[1] - 1).join('\n').length + +l[2] : -1; if (i < 0 || $('recipe').value !== text) return; var a = text.lastIndexOf('\n', i - 1) + 1, b = text.indexOf('\n', i); $('recipe').focus(); $('recipe').setSelectionRange(a, b < 0 ? text.length : b); } }
  function makeRecipe(text, skin) {
    tellRecipe(/"(paint|material|texture)"/.test(text) ? 'Making and painting it: some seconds ...' : 'Making it ...'); $('recipeMaps').hidden = true; return new Promise(function (done) { setTimeout(function () {
      try {
        var r = kitchen().make(text, { skin: skin || null }), f = r.facts; if (!r.bytes) { tellRecipe('It could not be made. This has to be changed first:', r.problems); if (r.problems.some(function (p) { return p.where === 'the text'; })) pointAt(text); return done(r); }
        var c = ClioClipCheck(G)(r.bytes), all = r.problems.concat(c.problems.filter(function (p) { return p.level !== 'note'; })); recipe.making = true;
        show(r.bytes, f.name).then(function () { recipe.making = false; recipe.last = { text: text, name: f.name, bytes: r.bytes, maps: r.maps }; sync(); tellRecipe(f.bones + ' bones, ' + f.faces.toLocaleString('en') + ' faces, ' + f.clips.length + (f.clips.length === 1 ? ' clip' : ' clips') + ' of its own. ' + (all.length ? 'Found:' : 'Nothing was found wrong.'), all); done(r); });
      } catch (e) { recipe.making = false; tellRecipe('It could not be made: ' + e.message); done(null); }
    }, 30); });
  }
  function copy(text, bt, said) { var was = bt.textContent; function ok() { bt.textContent = said; setTimeout(function () { bt.textContent = was; }, 2500); } function byHand() { $('recipe').value = text; openRecipe(true); $('recipe').focus(); $('recipe').select(); $('recipeSay').textContent = 'Copying is not allowed here: the text is in the box, marked. Copy it from there.'; } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, byHand); else byHand(); }
  $('recipeHow').addEventListener('click', function () { copy(library.guide + '\n\nMake a recipe for: ', this, 'Copied'); }); $('recipeTell').addEventListener('click', function () { copy('The report on this recipe:\n' + recipe.report + '\nChange what it names and send the whole recipe again.', this, 'Copied'); });
  $('recipeOpen').addEventListener('click', function () { openRecipe($('recipeMore').hidden); }); $('recipeMake').addEventListener('click', function () { makeRecipe($('recipe').value).then(layPieces); });
  $('recipeSave').addEventListener('click', function () { handOver(((recipe.last && recipe.last.name) || 'recipe').replace(/[^A-Za-z0-9 ._-]/g, '') + '.json', new Blob([$('recipe').value], { type: 'application/json' })).catch(function (e) { $('recipeSay').textContent = 'Not saved: ' + (e && e.message || 'declined') + '.'; }); });
  // the picture round it: out to be painted over, and in again
  segs.push(function () { var m = recipe.last && recipe.last.maps; $('recipeMaps').hidden = !m; $('mapSave').hidden = !canSave; });
  $('mapSave').addEventListener('click', function () { var m = recipe.last && recipe.last.maps; if (!m) return; var c = document.createElement('canvas'), x = c.getContext('2d'), d, i; c.width = c.height = m.w; d = x.createImageData(m.w, m.w); for (i = 0; i < m.w * m.w; i++) { d.data[4 * i] = m.base[3 * i]; d.data[4 * i + 1] = m.base[3 * i + 1]; d.data[4 * i + 2] = m.base[3 * i + 2]; d.data[4 * i + 3] = 255; } x.putImageData(d, 0, 0); c.toBlob(function (b) { handOver(recipe.last.name.replace(/[^A-Za-z0-9 ._-]/g, '') + '_base.png', b).then(function (t) { if (t) $('recipeSay').textContent = t; }, function (e) { $('recipeSay').textContent = 'Not saved: ' + (e && e.message || 'declined') + '.'; }); }, 'image/png'); });
  $('mapUse').addEventListener('click', function () { $('mapFile').click(); }); $('mapFile').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (!f || !recipe.last) return; f.arrayBuffer().then(function (b) { b = new Uint8Array(b); var png = b[0] === 137 && b[1] === 80, jpg = b[0] === 255 && b[1] === 216; if (!png && !jpg) { $('recipeSay').textContent = 'That is neither a .png nor a .jpg.'; return; } makeRecipe(recipe.last.text, { bytes: b, type: png ? 'image/png' : 'image/jpeg' }); }); });
  $('recipes').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; $('recipe').value = library.examples[b.dataset.v] || ''; piece.was = null; makeRecipe($('recipe').value).then(layPieces); });
  var bat = null; $('bat').addEventListener('click', function () { bat = bat || ClioBat(ClioFigure(G), Winged)({}); show(bat, 'Bat'); });
  $('own').addEventListener('click', function () { var f = window.StageFigure; if (f) show(f(), 'Figure'); });

  new MutationObserver(colours).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colours);
  // ------------------------------------------------------------- the sound
  function heardNow() { var m = model; return { film: { land: land.kind, seed: set.seed, slow: set.slow ? 4 : 1 }, model: m ? { name: m.label || null, kind: m.kind || 'person', arms: m.tent ? m.character.arms.length : undefined, legs: m.legs ? m.legs.map(function (l) { return l.name; }) : ['R', 'L'], height: m.height, leg: m.character ? m.character.L * m.scale : null, kit: set.kit, mass: m.mass ? Math.round(m.mass) : undefined, soldier: !beast() && m.base === 'soldier' } : { kind: 'person', legs: ['R', 'L'], height: 1.75, leg: 0.92, kit: set.kit, soldier: !(M.KITS[set.kit].civil || set.kit === 'hands') } }; }
  Sound = StageSound({ sheet: heardNow, tell: function (t) { $('soundSay').textContent = t; }, sync: function () { sync(); } });
  act('sound', function () { Sound.toggle(); });
  [['madeOf', 'nature'], ['shoe', 'shoe'], ['tread', 'floor'], ['space', 'space']].forEach(function (q) { seg(q[0], function () { return Sound.set[q[1]]; }, function (v) { Sound.put(q[1], v); }); });
  [['volume', 'volume'], ['stir', 'body'], ['breath', 'breath'], ['air', 'air'], ['echo', 'room']].forEach(function (q) { $(q[0]).addEventListener('input', function () { Sound.put(q[1], +this.value); }); segs.push(function () { var v = Sound.set[q[1]]; $(q[0]).value = v; $(q[0] + 'Out').textContent = v <= 0 ? 'off' : Math.round(100 * v) + '%'; }); });
  $('mass').addEventListener('change', function () { Sound.put('mass', Math.round(Math.pow(10, +this.value))); }); $('mass').addEventListener('input', function () { $('massOut').textContent = Math.round(Math.pow(10, +this.value)) + ' kg'; });
  segs.push(function () { var w = Sound.where(), n = Sound.Foley.NATURES[w.nature].name + (model && model.flies ? ' on the wing.' : ' on ' + w.floor + '.'); press($('sound'), Sound.on); $('sound').textContent = Sound.on ? 'Sound is on' : 'Sound on'; $('mass').value = Math.log(w.mass) / Math.LN10; $('massOut').textContent = w.mass + ' kg'; $('heardAs').textContent = n; $('breathRow').hidden = !(Sound.Foley.NATURES[w.nature].breath || w.nature === 'person'); $('shoeRow').hidden = w.nature !== 'person'; Sound.refresh(); });
  // for tests and films: the clock in someone else's hands
  window.Stage = { ride: mountUp, set: set, cam: cam, show: show, make: makeRecipe, hold: function (h) { held = h; }, advance: function (s) { while (s > 0) { advance(Math.min(s, 0.05)); s -= 0.05; } cam.hand = null; frame(); }, draw: frame, sync: sync, part: part, recast: recast, land: land, cast: function () { return cast; }, model: function () { return model; }, once: tell, sound: Sound, aimFor: function (s) { tr.aimT = s; }, fireFor: function (s) { tr.fireT = s; } };
  Ride = StageRide({ G: G, Wheels: Wheels, Rider: Rider, build: build, kitchen: kitchen, recipe: function (n) { return library.examples[n]; }, rolling: rolling, set: set, beast: beast, height: height, say: function (t, bad) { if (t) note(t, bad); }, changed: function () { suit(); if (tr) recast(); sync(); } });
  Swarm = StageSwarm({ M: M, T: Tents, Fall: Fall, G: G, set: set, height: height, capsule: capsule, eye: function () { return eye; }, life: function (t) { return t.life == null ? set.life : t.life; }, marked: function (t, o) { if (t.log || Sound && Sound.on && !filming) marked(t, o); }, changed: sync, figure: function () { var b = window.StageFigure(), m = Models.open(b, {}); return build(m).then(function (r) { var was = shapes; shapes = r.shapes; dress(); shapes = was; return { model: m, shapes: r.shapes, jTex: null, jData: null, jW: 0, jH: 0, worlds: [] }; }); } });
  Film = StageFilm({ riding: riding, ride: mountUp, rideReady: function () { return Ride.ready().then(function () { return tented() && set.prey === 'person' ? Swarm.ready() : null; }); }, under: function (w) { return w && w.bikeAt; }, height: height, plays: plays, set: set, cam: cam, cv: cv, fit: fit, bladed: bladed, tooled: tooled, two: twoHands, grab: grab, paint: paint, viewFrom: viewFrom, midst: midst, backOff: backOff, room: room, troupe: troupe, as: manners, armed: function () { return !beast() && /rifle|shotgun|rpg|chaingun|flamer|pistol/.test(set.kit); }, spin: function () { return M.KITS[set.kit].spin || 0; }, take: function (k) { var own = gun && set.gun && !beast(); if (k === 'arms' || k === 'heavy') k = own ? KITOF[gun.t.like] : k === 'heavy' ? 'chaingun' : M.KITS[set.kit].civil || set.kit === 'hands' || bladed() ? 'rifle' : set.kit; if (beast()) { set.kit = 'hands'; recast(); } else hold(k); }, run: run, short: function (t) { t.cast.forEach(function (c) { if (c.S.ammo && !M.KITS[c.S.kit].melee) c.S.ammo[0] = Math.max(1, M.thing(c.ch, M.KITS[c.S.kit].props[0]).rounds - 1); }); }, strike: function (t, L) { t.cast.forEach(function (c) { c.blows = L.slice(); }); }, lay: lay, putBack: putBack, box3: box3, blow: blow, flight: flight, span: function () { return cast[0] && cast[0].S.wear ? cast[0].S.wear.span : 0; }, recast: recast, colours: colours, sync: sync, tall: tallNow,
    scale: function () { return model ? model.scale : 1; }, long: function () { return beast() ? longNow() : 0; }, model: function () { return model; }, first: function () { return tr; }, second: function (t) { if (t !== undefined) tr2 = t; return tr2; }, sound: function () { return Sound; }, taken: function () { return Rec && Rec.on ? Rec : null; }, heard: heardNow, flat: function () { return land.kind === 'flat'; }, level: function (k) { land.kind = k || 'flat'; }, driven: driven, tented: tented, eyeOf: function (t) { return Swarm.eye(t); }, arms: function (v) { if (!tented()) return; set.arms.style = v || ''; set.arms.nerve = set.arms.stretch = set.arms.firm = null; restyle(); }, hold: function (h) { held = filming = h; } });
  window.Stage.film = Film; window.Stage.record = record; Object.defineProperty(window.Stage, 'recorded', { get: function () { return live; } }); $('mark').setAttribute('viewBox', '0 0 ' + EigensoundLogo.w + ' ' + EigensoundLogo.h); $('mark').firstElementChild.setAttribute('d', EigensoundLogo.d);
  seg('ideas', function () { return Film.on ? Film.idea : ''; }, function (v) { Film.pick(v); Film.type.open(); note(''); });
  [['shape', 'shape'], ['shot', 'shot'], ['swing', 'turn'], ['title', 'title'], ['back', 'ground'], ['deed', 'act']].forEach(function (q) { seg(q[0], function () { return Film.f[q[1]]; }, function (v) { Film.put(q[1], v); if (q[0] === 'deed' && (v === 'duel') !== (set.foe === 'duel')) { set.foe = v === 'duel' ? 'duel' : ''; if (set.foe) { set.speed = 0; if (set.n > 1) set.n = 1; hold(bladed() ? set.kit : 'sword'); } else recast(); } if (q[0] === 'deed') { set.home = v === 'draw'; if (v === 'draw' && !bladed()) hold('katana'); } if (q[0] === 'shot' || q[0] === 'deed') Film.own(); }); });
  ['head', 'sub'].forEach(function (k) { $(k).addEventListener('input', function () { Film.f[k] = this.value; Film.type.draw(); }); segs.push(function () { if ($(k).value !== Film.f[k]) $(k).value = Film.f[k]; }); });
  $('secs').addEventListener('input', function () { Film.put('secs', +this.value); }); segs.push(function () { $('secs').value = Film.f.secs; $('secsOut').textContent = Film.f.secs + ' s'; });
  act('loop', function () { Film.put('loop', !Film.f.loop); }); act('source', function () { Film.put('source', !Film.f.source); }); act('slow2', function () { set.slow = !set.slow; }); act('withSound', function () { Film.put('sound', !Film.f.sound); }); act('film', function () { Film.open(!Film.on); });
  segs.push(function () { press($('loop'), Film.f.loop); press($('source'), Film.f.source); press($('slow2'), set.slow); press($('withSound'), Film.f.sound); press($('film'), Film.on); $('film').textContent = Film.on ? 'Back to the stage' : 'Make a video'; $('filmMore').hidden = !Film.on; document.querySelector('.title').dataset.t = Film.f.title; $('ownLogo').hidden = Film.f.title !== 'own'; $('deed').hidden = set.slow && !/^(knock|blows|shot|draw)$/.test(Film.f.act) && !riding(); [].forEach.call($('deed').children, function (b) { var on = b.classList.contains('riders'); if (on) b.hidden = !riding() || b.dataset.v === 'rise' && !Ride.floats(); else if (riding() && b.dataset.v !== 'none') b.hidden = true; }); });
  // ---- what happens on the stage, recorded as it is used (bench/record.js)
  var live = null, liveUrl = null; function clockOf(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  Rec = StageRecord({ cv: cv, film: function () { return Film; }, sound: Sound, back: function () { return Film.on ? '#000' : getComputedStyle(document.documentElement).getPropertyValue('--air').trim(); }, ink: function () { return getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(); }, changed: sync, fail: function (t) { note('Not recorded: ' + t + '.', true); } });
  function record() {
    if (Film.busy) return; if (!Rec.on) { $('recDone').hidden = true; $('clip').pause && $('clip').pause(); return Rec.start(); }
    return Rec.stop().then(function (r) {
      if (!r) { note('Nothing was recorded.', true); return; } live = r; if (liveUrl) URL.revokeObjectURL(liveUrl); liveUrl = URL.createObjectURL(r.blob); $('recClip').src = liveUrl; $('recDone').hidden = false; $('recSave').hidden = !canSave; $('recSay').textContent = clockOf(r.secs) + ', ' + Rec.w + ' by ' + Rec.h + ', ' + (r.blob.size / 1048576).toFixed(1) + ' MB. ' + (r.sound ? 'With sound.' : 'Without sound: turn it on before or while you record.'); part('film'); $('recDone').scrollIntoView({ block: 'nearest' });
    }, function (e) { note('Not recorded: ' + (e && e.message || e) + '.', true); });
  }
  act('rec', record); act('rec2', record); $('recSave').addEventListener('click', function () { if (live) handOver(live.name, live.blob).then(function (t) { if (t) $('recSay').textContent = t; }, function (e) { $('recSay').textContent = 'Not saved: ' + (e && e.message || 'declined') + '.'; }); });
  segs.push(function () { [$('rec'), $('rec2')].forEach(function (b, i) { press(b, Rec.on); b.classList.toggle('main', Rec.on); b.textContent = Rec.on ? 'Stop ' + clockOf(Rec.secs) : i ? 'Record as you go' : 'Record'; b.disabled = !!Film.busy; }); $('roll').disabled = Rec.on; [].forEach.call($('shape').children, function (b) { b.disabled = Rec.on; }); $('film').disabled = Rec.on; [].forEach.call($('ideas').children, function (b) { if (Rec.on && !Film.on) b.disabled = true; else if (!Rec.on) b.disabled = false; }); });
  window.addEventListener('beforeunload', function (e) { if (Rec.on) { e.preventDefault(); e.returnValue = ''; } });
  var clip = null, clipUrl = null, sounded = null;
  function also(id, ext, type, get) { $(id).addEventListener('click', function () { if (clip && sounded) handOver(clip.file.replace(/\.mp4$/, ext), new Blob([get(sounded)], { type: type })).then(function (t) { if (t) $('clipSay').textContent = t; }, function (e) { $('clipSay').textContent = 'Not saved: ' + (e && e.message || 'declined') + '.'; }); }); }
  also('wavSave', '.wav', 'audio/wav', function (r) { return r.wavBytes(); }); also('logSave', '.sound.json', 'application/json', function (r) { return JSON.stringify(r.log, null, 1); });
  function step2(t, k) { $('bar').value = k; $('barText').textContent = t; }
  $('roll').addEventListener('click', function () {
    if (Film.busy) { Film.stop(); return; } var bt = this; $('barRow').hidden = false; $('done').hidden = true; bt.textContent = 'Stop'; step2('Moving', 0);
    Film.make({ tell: function (t, k) { step2(t === 'Drawing' ? 'Drawing, ' + Math.round(100 * k) + '%' : t, k); } }).then(function (r) {
      if (r) { clip = new Blob([r.bytes], { type: 'video/mp4' }); clip.file = r.name; if (clipUrl) URL.revokeObjectURL(clipUrl); clipUrl = URL.createObjectURL(clip); sounded = r.sound; $('clip').src = clipUrl; $('clip').muted = !(r.sound && r.sound.track); var pl = $('clip').play(); if (pl) pl.catch(function () { $('clip').muted = true; var again = $('clip').play(); if (again) again.catch(function () { }); }); $('done').hidden = false; $('clipSave').hidden = !canSave; $('wavSave').hidden = $('logSave').hidden = !canSave || !r.sound; $('clipSay').textContent = r.secs.toFixed(1) + ' s, ' + (clip.size / 1048576).toFixed(1) + ' MB' + (r.loops ? ', repeats without a jump' : r.fades ? ', its end fades into its beginning' : '') + '. ' + (!r.sound ? 'No sound.' : !r.sound.track ? 'This browser cannot put sound into a video: save the sound and add it where you post or edit.' : r.sound.track.kind === 'opus' ? 'Its sound is Opus, which this browser has instead of AAC. Some apps do not take that: save the sound as well.' : 'With sound.') + (canSave ? '' : ' Saving is not offered in this view; open the page in a browser.'); }
    }, function (e) { $('done').hidden = true; note('No video: ' + (e && e.message || e) + '.', true); }).then(function () { $('barRow').hidden = true; bt.textContent = 'Record the video'; });
  });
  $('clipSave').addEventListener('click', function () { if (clip) handOver(clip.file, clip).then(function (t) { if (t) $('clipSay').textContent = t; }, function (e) { $('clipSay').textContent = 'Not saved: ' + (e && e.message || 'declined') + '.'; }); });
  colours(); recast(); requestAnimationFrame(function (t) { last = t; tick(t); });
  if (window.StageFigure) show(window.StageFigure(), 'Figure'); else note('Drop a .glb with a skeleton on the page.');
})();
