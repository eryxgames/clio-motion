// Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
/* Model Stage: a model from elsewhere (.glb, with a skeleton) moved live by the motion core. */
(function () {
  'use strict';
  var M = MotionCore, R = GaitRig, G = ClioGlb, B = GaitBake(M, R), Models = ClioModel(M, G);
  function $(id) { return document.getElementById(id); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function note(t, bad) { $('note').textContent = t; $('note').classList.toggle('bad', !!bad); }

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
  var LIT = 'uniform vec3 uSun, uEye, uSky, uFloor, uFog; uniform sampler2DShadow uShade; uniform float uFar;\n' +
    'float shade(vec4 s, float nl) { vec3 q = s.xyz / s.w * .5 + .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. || q.z > 1.) return 1.; float b = mix(.004, .0012, nl), v = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) v += texture(uShade, vec3(q.xy + vec2(i, j) * 1.3 / 2048., q.z - b)); return v / 9.; }\n' +
    'vec3 light(vec3 c, vec3 n, vec3 p, float sh, float rough) { float nl = max(dot(n, uSun), 0.), up = n.y * .5 + .5; vec3 v = normalize(uEye - p), h = normalize(v + uSun); float sp = pow(max(dot(n, h), 0.), mix(90., 12., rough)) * mix(.45, .06, rough), rim = pow(1. - max(dot(n, v), 0.), 3.) * .22;\n' +
    ' return c * (mix(uFloor, uSky, up) * .62 + vec3(1., .96, .9) * nl * sh * .92) + vec3(1., .97, .92) * sp * nl * sh + uSky * rim * up; }\n' +
    'vec3 out3(vec3 c, vec3 p) { float f = smoothstep(uFar * .45, uFar, length(p.xz - uEye.xz)); return mix(pow(c, vec3(1. / 2.2)), uFog, f); }\n';
  var SKIN = 'uniform highp sampler2D uJ; uniform int uRow; mat4 bone(uint i) { int c = int(i) * 4; return mat4(texelFetch(uJ, ivec2(c, uRow), 0), texelFetch(uJ, ivec2(c + 1, uRow), 0), texelFetch(uJ, ivec2(c + 2, uRow), 0), texelFetch(uJ, ivec2(c + 3, uRow), 0)); }\n';
  var body = program('layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec4 aC; layout(location=4) in uvec4 aJ; layout(location=5) in vec4 aW; uniform mat4 uVP, uSVP, uM; uniform bool uSkinned; out vec3 vN, vP; out vec2 vT; out vec4 vC, vS;\n' + SKIN +
    'void main() { mat4 m = uM; if (uSkinned) { float w = aW.x + aW.y + aW.z + aW.w; m = uM * (bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w) * (1. / max(w, 1e-5)); } vec4 p = m * vec4(aP, 1.); vP = p.xyz / p.w; vN = mat3(m) * aN; vT = aT; vC = aC; vS = uSVP * vec4(vP, 1.); gl_Position = uVP * vec4(vP, 1.); }',
    LIT + 'in vec3 vN, vP; in vec2 vT; in vec4 vC, vS; uniform sampler2D uTex, uBump; uniform bool uHasTex, uHasBump; uniform vec4 uCol; uniform float uCut, uRough; uniform vec3 uGlow; out vec4 o;\n' +
    'void main() { vec4 c = uCol * vec4(vC.rgb, vC.a); if (uHasTex) { vec4 t = texture(uTex, vT); c *= vec4(pow(t.rgb, vec3(2.2)), t.a); } if (c.a < uCut) discard; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;\n' +
    ' if (uHasBump) { vec3 q = texture(uBump, vT).xyz * 2. - 1.; vec3 e1 = dFdx(vP), e2 = dFdy(vP); vec2 a = dFdx(vT), b = dFdy(vT); vec3 t = cross(e2, n) * a.x + cross(n, e1) * b.x, s = cross(e2, n) * a.y + cross(n, e1) * b.y; float k = inversesqrt(max(max(dot(t, t), dot(s, s)), 1e-20)); n = normalize(mat3(t * k, s * k, n) * q); }\n' +
    ' o = vec4(out3(light(c.rgb, n, vP, shade(vS, max(dot(n, uSun), 0.)), uRough) + uGlow, vP), 1.); }');
  var dark = program('layout(location=0) in vec3 aP; layout(location=4) in uvec4 aJ; layout(location=5) in vec4 aW; uniform mat4 uVP, uM; uniform bool uSkinned;\n' + SKIN + 'void main() { mat4 m = uM; if (uSkinned) { float w = aW.x + aW.y + aW.z + aW.w; m = uM * (bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w) * (1. / max(w, 1e-5)); } gl_Position = uVP * (m * vec4(aP, 1.)); }', 'void main() {}');
  // our own simple shapes: capsules, each an instance: its two ends, its radius, its colour
  var CAPV = 'layout(location=0) in vec4 aQ; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec3 iC; void spot(out vec3 p, out vec3 n) { vec3 d = iB.xyz - iA.xyz; float l = length(d); vec3 y = l > 1e-5 ? d / l : vec3(0, 1, 0), x = normalize(abs(y.y) < .9 ? cross(y, vec3(0, 1, 0)) : cross(y, vec3(1, 0, 0))), z = cross(x, y); n = x * aQ.x + y * aQ.y + z * aQ.z; p = mix(iA.xyz, iB.xyz, aQ.w) + n * iA.w; }\n';
  var caps = program(CAPV + 'uniform mat4 uVP, uSVP; out vec3 vN, vP, vC; out vec4 vS; void main() { vec3 p, n; spot(p, n); vP = p; vN = n; vC = iC; vS = uSVP * vec4(p, 1.); gl_Position = uVP * vec4(p, 1.); }', LIT + 'in vec3 vN, vP, vC; in vec4 vS; out vec4 o; void main() { vec3 n = normalize(vN); o = vec4(out3(light(vC, n, vP, shade(vS, max(dot(n, uSun), 0.)), .7), vP), 1.); }');
  var capsDark = program(CAPV + 'uniform mat4 uVP; void main() { vec3 p, n; spot(p, n); gl_Position = uVP * vec4(p, 1.); }', 'void main() {}');
  var floor = program('layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP, uSVP; out vec3 vP, vN; out vec4 vS; void main() { vP = aP; vN = aN; vS = uSVP * vec4(aP, 1.); gl_Position = uVP * vec4(aP, 1.); }',
    LIT + 'in vec3 vP, vN; in vec4 vS; uniform vec3 uCol, uLine; out vec4 o; float grid(vec2 p, float w) { vec2 f = fwidth(p), d = abs(fract(p - .5) - .5) / max(f, 1e-4); return (1. - clamp(min(d.x, d.y) - w, 0., 1.)) * (1. - smoothstep(.25, .8, max(f.x, f.y))); }\n' +
    'void main() { vec3 n = normalize(vN); float sh = shade(vS, max(dot(n, uSun), 0.)); vec3 c = mix(uCol, uLine, max(grid(vP.xz, .0) * .55, grid(vP.xz * .2, .4) * .8)); c *= mix(uSky, vec3(1.), .5) * .5 + .62 * max(dot(n, uSun), 0.) / uSun.y * mix(.18, 1., sh); o = vec4(out3(c, vP), 1.); }');
  var line = program('layout(location=0) in vec3 aP; uniform mat4 uVP; void main() { gl_Position = uVP * vec4(aP, 1.); gl_PointSize = 7.; }', 'uniform vec4 uCol; out vec4 o; void main() { o = uCol; }');

  var mm = G.mul;
  function persp(f, a, n, fr) { var t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0]; }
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
    var q = Math.abs(((x + 1000) % 12) - 6); return 0.16 * clamp(Math.floor((6 - q) / 0.36) - 5, 0, 7);
  }
  function layLand(cx, cz) {
    var stairs = land.kind === 'stairs', c = stairs ? 0.12 : land.cell, cy = stairs ? 0.7 : land.cell, N = stairs ? 260 : land.N, Nz = stairs ? 60 : N, x0 = Math.round(cx / c) * c - N * c / 2, z0 = Math.round(cz / cy) * cy - Nz * cy / 2, k = x0 + ' ' + z0 + land.kind;
    if (Math.abs((land.cx == null ? 1e9 : land.cx) - cx) < 3 && Math.abs(land.cz - cz) < 3 && land.at === land.kind) return;
    land.at = land.kind; land.cx = cx; land.cz = cz; k = 0;
    var P = new Float32Array((N + 1) * (Nz + 1) * 3), Q = new Float32Array(P.length), I = new Uint32Array(N * Nz * 6), i, j, e = 0.02;
    for (j = 0; j <= Nz; j++) for (i = 0; i <= N; i++) { var x = x0 + i * c, z = z0 + j * cy, nx = stairs ? 0 : -(height(x + e, z) - height(x - e, z)) / (2 * e), nz = -(height(x, z + e) - height(x, z - e)) / (2 * e), l = Math.sqrt(nx * nx + nz * nz + 1); P[k] = x; P[k + 1] = height(x, z); P[k + 2] = z; Q[k] = nx / l; Q[k + 1] = 1 / l; Q[k + 2] = nz / l; k += 3; }
    k = 0; for (j = 0; j < Nz; j++) for (i = 0; i < N; i++) { var a = j * (N + 1) + i; I[k++] = a; I[k++] = a + N + 1; I[k++] = a + 1; I[k++] = a + 1; I[k++] = a + N + 1; I[k++] = a + N + 2; }
    gl.bindVertexArray(land.vao);
    [[land.p, P, 0], [land.n, Q, 1]].forEach(function (b) { gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, b[1], gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(b[2]); gl.vertexAttribPointer(b[2], 3, gl.FLOAT, false, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, land.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.DYNAMIC_DRAW); gl.bindVertexArray(null); land.count = I.length;
  }
  function tallNow() { return model && model.height ? clamp(model.height / model.scale / 1.76, 0.8, 1.8) : 1; }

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
        out.push({ vao: vao, n: ix.length, type: ix instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, node: ni, skin: sk ? nd.skin : -1, color: at.COLOR_0 != null, col: (sg && sg.diffuseFactor) || pb.baseColorFactor || [1, 1, 1, 1], tex: pb.baseColorTexture ? image(pb.baseColorTexture.index) : sg && sg.diffuseTexture ? image(sg.diffuseTexture.index) : null, bump: mt.normalTexture ? image(mt.normalTexture.index) : null, cut: mt.alphaMode === 'MASK' ? (mt.alphaCutoff != null ? mt.alphaCutoff : 0.5) : mt.alphaMode === 'BLEND' ? 0.35 : 0, two: !!mt.doubleSided, rough: pb.roughnessFactor != null ? pb.roughnessFactor : 0.8, glow: mt.emissiveTexture ? [0, 0, 0] : (mt.emissiveFactor || [0, 0, 0]) });
      });
    });
    return Promise.all(wait).then(function () { return { shapes: out, corners: corners, faces: faces }; });
  }

  // ------------------------------------------------------------- who is on the stage
  var set = { speed: 1.4, steer: 0, life: 1, crouch: 0, n: 1, show: 'model', kit: 'hands', seed: 7, watch: true, slow: false, paused: false, down: false, bones: false }, env = { terrain: height }, cast = [], STYLE = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3, life: 1 };
  var cam = { yaw: 0.75, pit: 0.12, dist: 3.6, at: [0, 0.9, 0], dt: 0 }, once = {}, clock = 0;
  function person(k) {
    var ch = model ? model.character : M.CHARACTERS[M.KITS[set.kit].civil || set.kit === 'hands' ? 'person' : 'soldier'], S = M.createState(ch, env); M.setSeed(S, set.seed + 31 * k);
    var side = k ? Math.ceil(k / 2) * (k % 2 ? 1 : -1) : 0; M.place(S, ch, env, k ? -0.35 * Math.abs(side) - 0.4 * (k % 3) : 0, side * 0.95, 0);
    return { S: S, ch: ch, pose: null, pace: k ? 0.95 + 0.1 * ((k * 37) % 10) / 10 : 1, air: {}, home: side * 0.95 };
  }
  function recast() { cast = []; for (var k = 0; k < set.n; k++) cast.push(person(k)); set.down = false; land.at = null; sync(); }
  function step(dt) {
    var s = model ? model.scale : 1, slow = Math.sqrt(s);
    STYLE.life = set.life;
    cast.forEach(function (c, k) {
      var S = c.S, lead = cast[0].S, inp = { speed: set.speed * c.pace, steer: k ? 0 : set.steer, crouch: set.crouch, kit: M.kitFits(c.ch, set.kit) ? set.kit : 'hands', armed: c.ch.id === 'soldier' }, e;
      if (k) { var hc = Math.cos(lead.h), hs = Math.sin(lead.h), lat = -(S.px - lead.px) * hs + (S.pz - lead.pz) * hc, ahead = (S.px - lead.px) * hc + (S.pz - lead.pz) * hs; inp.heading = lead.h + clamp((c.home - lat) * 0.35, -0.5, 0.5); if (set.speed > 0.05) inp.speed *= clamp(1 - 0.12 * (ahead + 0.35 * Math.abs(c.home)), 0.85, 1.15); }
      for (e in once) if (e !== 'pickup' || !k) inp[e] = once[e];
      if (guardT > 0 || set.guard) inp.guard = true;
      if (set.watch && set.n === 1 && lookNow()) inp.look = lookNow();
      c.pose = M.step(S, c.ch, inp, STYLE, env, dt); S.events.length = 0; S.lifeNow = set.life;
    });
    once = {}; guardT = Math.max(0, guardT - dt); if (punches.length && guardT < 2.0 - 0.35 * (3 - punches.length)) once.punch = punches.shift();
  }
  var guardT = 0, punches = [];
  function lookNow() { if (!ptr.on || set.down) return null; return ptr.at; }

  // ------------------------------------------------------------- a frame
  var vp = null, eye = [0, 0, 0], pal = {};
  function colours() {
    var cs = getComputedStyle(document.documentElement); function hex(n) { var h = cs.getPropertyValue(n).trim().slice(1); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); } function lin(c) { return c.map(function (x) { return Math.pow(x, 2.2); }); }
    pal = { fog: hex('--air'), floor: lin(hex('--floor')), line: lin(hex('--lines')), accent: hex('--accent') };
  }
  function lights(p, svp) { gl.uniform3f(p.u.uSun, SUN[0], SUN[1], SUN[2]); gl.uniform3fv(p.u.uEye, eye); gl.uniform3f(p.u.uSky, 0.78, 0.86, 0.95); gl.uniform3f(p.u.uFloor, 0.42, 0.38, 0.34); gl.uniform3fv(p.u.uFog, pal.fog); gl.uniform1f(p.u.uFar, 34); gl.uniform1i(p.u.uShade, 1); if (svp) gl.uniformMatrix4fv(p.u.uSVP, false, svp); }
  var SUN = (function () { var v = [0.45, 0.80, 0.42], l = Math.hypot(v[0], v[1], v[2]); return v.map(function (x) { return x / l; }); })();
  var ITEMS = { 1: [[[0, -0.035, 0], [0, 0.005, 0], 0.011, 0xe9dcc3], [[-0.012, 0.018, 0], [0.012, 0.018, 0], 0.026, 0xb5402f]], 2: [[[0.022, -0.026, 0], [0.022, 0.018, 0], 0.031, 0xf1ede4], [[-0.018, -0.018, 0], [-0.018, 0.012, 0], 0.006, 0xf1ede4]], 3: [[[-0.03, -0.07, 0], [0.05, -0.07, 0], 0.013, 0x7d2f3c], [[-0.03, -0.045, 0], [0.05, -0.045, 0], 0.013, 0x7d2f3c], [[-0.03, -0.02, 0], [0.05, -0.02, 0], 0.013, 0x7d2f3c], [[-0.03, 0.005, 0], [0.05, 0.005, 0], 0.013, 0x7d2f3c], [[-0.03, 0.03, 0], [0.05, 0.03, 0], 0.013, 0x7d2f3c], [[-0.03, 0.055, 0], [0.05, 0.055, 0], 0.013, 0x7d2f3c]], 4: [[[0, -0.004, 0], [0, 0.004, 0], 0.036, 0xb8322a], [[0, 0.034, 0], [0.004, 0.046, 0], 0.0025, 0x4b3320]] };
  function lin(n, s) { return Math.pow((n >> s & 255) / 255, 2.2); }
  function itemShape(it, s, d) {
    var a = it.at || it.c, c = it.turn ? Math.cos(it.turn) : 1, z = it.turn ? Math.sin(it.turn) : 0; (ITEMS[it.kind] || ITEMS[4]).forEach(function (q) { function p(v) { return [(a[0] + v[0] * c - v[2] * z) * s, (a[1] + v[1]) * s, (a[2] + v[0] * z + v[2] * c) * s]; } var A = p(q[0]), B = p(q[1]); d.push(A[0], A[1], A[2], q[2] * s, B[0], B[1], B[2], 0, lin(q[3], 16), lin(q[3], 8), lin(q[3], 0)); });
  }
  function capsuleData() {
    var d = [];
    cast.forEach(function (c) {
      if (!c.pose) return;
      var pr = R.buildPrims(c.pose, c.ch, { flash: false }), s = model ? model.scale : 1, only = model && set.show === 'model';
      if (c.pose.item) { itemShape(c.pose.item, s, d); if (c === cast[0]) onTable = null; } else if (c === cast[0] && onTable && c.S.act) itemShape(onTable, s, d);
      pr.forEach(function (q) {
        if (only && !/prop|gun|case|carry|item|kit|weapon|grenade/.test((q.part || '') + ' ' + (q.of || '') + ' ' + q.g)) return;
        if (q.fx) return; var b = q.b || q.a, n = parseInt(q.col.slice(1), 16), o = set.show === 'both' && model ? [1.0 * s, 0] : [0, 0];
        d.push(q.a[0] * s + o[1], q.a[1] * s, q.a[2] * s + o[0], q.r * s, b[0] * s + o[1], b[1] * s, b[2] * s + o[0], 0, Math.pow((n >> 16 & 255) / 255, 2.2), Math.pow((n >> 8 & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2));
      });
    });
    return new Float32Array(d);
  }
  function drawCaps(p, d) { gl.useProgram(p.p); gl.bindVertexArray(capVao); gl.bindBuffer(gl.ARRAY_BUFFER, capInst); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, capN, gl.UNSIGNED_SHORT, 0, d.length / 11); }
  var worlds = [];
  function skins() {
    worlds = []; if (!model || !shapes.length || set.show === 'simple') return;
    var sk = model.skins, w = 0; sk.forEach(function (s) { w = Math.max(w, s.joints.length); }); var W = 4 * w, H = cast.length * sk.length;
    if (!jData || jW !== W || jH !== H) { jW = W; jH = H; jData = new Float32Array(W * H * 4); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    cast.forEach(function (c, k) {
      var m = model.matrices(model.pose(c.pose, c.S), 'world'); worlds.push(m);
      sk.forEach(function (s, e) { s.joints.forEach(function (n, q) { jData.set(s.ibm ? mm(m[n], s.ibm.subarray(16 * q, 16 * q + 16)) : m[n], ((k * sk.length + e) * W + 4 * q) * 4); }); });
    });
    gl.bindTexture(gl.TEXTURE_2D, jTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, jData);
  }
  var ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function drawModel(p, dep) {
    if (!worlds.length) return; gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, jTex); gl.uniform1i(p.u.uJ, 2);
    shapes.forEach(function (s) {
      gl.bindVertexArray(s.vao); if (!s.color) gl.vertexAttrib4f(3, 1, 1, 1, 1);
      if (!dep) { gl.uniform4fv(p.u.uCol, s.col); gl.uniform1f(p.u.uCut, s.cut); gl.uniform1f(p.u.uRough, clamp(s.rough, 0.25, 1)); gl.uniform3fv(p.u.uGlow, s.glow); [[s.tex, 'uTex', 'uHasTex', 3], [s.bump, 'uBump', 'uHasBump', 4]].forEach(function (t) { var on = !!(t[0] && t[0].t); gl.uniform1i(p.u[t[2]], on ? 1 : 0); gl.uniform1i(p.u[t[1]], t[3]); if (on) { gl.activeTexture(gl.TEXTURE0 + t[3]); gl.bindTexture(gl.TEXTURE_2D, t[0].t); } }); }
      if (s.two || dep) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
      worlds.forEach(function (w, k) { gl.uniform1i(p.u.uSkinned, s.skin >= 0 ? 1 : 0); gl.uniformMatrix4fv(p.u.uM, false, s.skin >= 0 ? ONE : w[s.node]); if (s.skin >= 0) gl.uniform1i(p.u.uRow, k * model.skins.length + s.skin); gl.drawElements(gl.TRIANGLES, s.n, s.type, 0); });
    });
    gl.disable(gl.CULL_FACE);
  }
  function frame() {
    var w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2); if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var s = model ? model.scale : 1, c0 = cast[0], hd = cam.free ? 0 : c0.S.h, tgt = [c0.S.px * s, ((c0.S.mode === 'ground' || !c0.S.mode ? height(c0.S.px, c0.S.pz) : (c0.pose ? c0.pose.root[1] - 0.6 : 0)) + (set.down ? 0.45 : cam.lift || 0.88 * tallNow())) * s, c0.S.pz * s];
    if (set.show === 'both') { tgt[2] += 0.5 * s; }
    for (var i = 0; i < 3; i++) cam.at[i] += (tgt[i] - cam.at[i]) * (1 - Math.exp(-cam.dt * (i === 1 ? 5 : 26))); cam.dt = 0;
    if (Math.hypot(tgt[0] - cam.at[0], tgt[2] - cam.at[2]) > 3 * s) cam.at = tgt.slice();
    if (set.close && c0.pose && c0.pose.arms) { var hq = c0.pose.arms[0].hand; cam.hand = [hq[0] * s, hq[1] * s, hq[2] * s]; }
    if (cam.hand) cam.at = cam.hand.slice();
    var D = (set.close ? 0.26 : 1) * cam.dist * s * (cam.lift || cam.hand ? 1 : tallNow()) * Math.max(1, 0.8 * h / w), cp = Math.cos(cam.pit); eye = [cam.at[0] + D * cp * Math.cos(cam.yaw), cam.at[1] + D * Math.sin(cam.pit), cam.at[2] + D * cp * Math.sin(cam.yaw)];
    eye[1] = Math.max(eye[1], height(eye[0] / s, eye[2] / s) * s + 0.12 * s);
    vp = mm(persp(0.62, w / h, 0.05 * s, 90 * s), look(eye, cam.at));
    var R0 = (set.n > 6 ? 7 : set.n > 1 ? 3.4 : 1.9) * s, le = [cam.at[0] + SUN[0] * 12 * s, cam.at[1] + SUN[1] * 12 * s, cam.at[2] + SUN[2] * 12 * s], svp = mm(ortho(R0, R0, 1 * s, 24 * s), look(le, cam.at));
    layLand(c0.S.px, c0.S.pz); skins(); var d = capsuleData();
    gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    if (d.length) { gl.useProgram(capsDark.p); gl.uniformMatrix4fv(capsDark.u.uVP, false, svp); drawCaps(capsDark, d); }
    gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.u.uVP, false, svp); drawModel(dark, true); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(pal.fog[0], pal.fog[1], pal.fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.useProgram(floor.p); lights(floor, svp); gl.uniformMatrix4fv(floor.u.uVP, false, mm(vp, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1])); gl.uniformMatrix4fv(floor.u.uSVP, false, mm(svp, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1])); gl.uniform3fv(floor.u.uEye, eye.map(function (x) { return x / s; })); gl.uniform3fv(floor.u.uCol, pal.floor); gl.uniform3fv(floor.u.uLine, pal.line); gl.bindVertexArray(land.vao); gl.drawElements(gl.TRIANGLES, land.count, gl.UNSIGNED_INT, 0);
    if (d.length) { gl.useProgram(caps.p); lights(caps, svp); gl.uniform1f(caps.u.uFar, 34 * s); gl.uniformMatrix4fv(caps.u.uVP, false, vp); drawCaps(caps, d); }
    gl.useProgram(body.p); lights(body, svp); gl.uniform1f(body.u.uFar, 34 * s); gl.uniformMatrix4fv(body.u.uVP, false, vp); drawModel(body);
    if (set.bones && worlds.length) bones();
  }
  function bones() {
    var v = [], all = {}; model.skins.forEach(function (s) { s.joints.forEach(function (j) { all[j] = 1; }); });
    worlds.forEach(function (w) { model.nodes.forEach(function (n, i) { if (all[i] && n.parent >= 0 && all[n.parent]) v.push(w[i][12], w[i][13], w[i][14], w[n.parent][12], w[n.parent][13], w[n.parent][14]); }); });
    gl.disable(gl.DEPTH_TEST); gl.useProgram(line.p); gl.uniformMatrix4fv(line.u.uVP, false, vp); gl.uniform4f(line.u.uCol, pal.accent[0], pal.accent[1], pal.accent[2], 1); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, v.length / 3); gl.drawArrays(gl.POINTS, 0, v.length / 3); gl.enable(gl.DEPTH_TEST);
  }
  var last = 0, acc = 0, DT = 1 / 120;
  function tick(now) {
    requestAnimationFrame(tick); if (held) return; var dt = Math.min((now - last) / 1000, 0.05); last = now; advance(set.paused ? 0 : dt * (set.slow ? 0.25 : 1));
    frame();
  }
  function advance(dt) { cam.dt += dt || 1 / 60; acc += dt / Math.sqrt(model ? model.scale : 1); while (acc >= DT) { step(DT); acc -= DT; clock += DT; } if (cast.length && !cast[0].pose) step(DT); readings(); }
  var held = false;
  var had = false; function readings() { var it = !!cast[0].S.item; if (it !== had) { had = it; sync(); } var S = cast[0].S, st = S.stats || {}, k = model ? model.scale : 1; $('read').textContent = (st.gait || '') + '  ' + (S.v * Math.sqrt(k)).toFixed(1) + ' m/s' + (st.stride > 0.05 && S.v > 0.05 ? ', stride ' + (st.stride * k).toFixed(2) + ' m' : ''); }

  // ------------------------------------------------------------- the pointer: turn the view; where it rests, the person looks
  var ptr = { on: false, at: null }, fingers = {};
  cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); fingers[e.pointerId] = [e.clientX, e.clientY]; });
  cv.addEventListener('pointermove', function (e) {
    var f = fingers[e.pointerId], ids = Object.keys(fingers), r = cv.getBoundingClientRect();
    if (f) {
      if (ids.length === 2) { var o = fingers[ids[0] == e.pointerId ? ids[1] : ids[0]], d0 = Math.hypot(f[0] - o[0], f[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); cam.dist = clamp(cam.dist * d0 / Math.max(d1, 1), 0.7, 14); }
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
  cv.addEventListener('wheel', function (e) { e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 0.7, 14); }, { passive: false });

  // ------------------------------------------------------------- the controls
  function press(el, on) { el.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function seg(id, get, put) { $(id).addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; put(b.dataset.v); sync(); }); segs.push(function () { [].forEach.call($(id).children, function (b) { press(b, String(get()) === b.dataset.v); }); }); }
  var segs = [];
  seg('pace', function () { return set.speed; }, function (v) { set.speed = +v; if (set.down) up(); });
  seg('ground', function () { return land.kind; }, function (v) { land.kind = v; recast(); });
  seg('many', function () { return set.n; }, function (v) { set.n = +v; cam.dist = set.n > 6 ? 9 : set.n > 1 ? 5.6 : 3.6; recast(); });
  seg('show', function () { return set.show; }, function (v) { set.show = v; });
  // a soldier's weapons need a soldier: the same model made into a character once more, from the other body
  seg('kit', function () { return set.kit; }, function (v) { set.kit = v; var civil = !!M.KITS[v].civil || v === 'hands', want = civil ? 'person' : 'soldier'; if (model && model.base !== want) { model = Models.open(model.glb, { base: want }); recast(); } });
  function range(id, key, fmt) { $(id).addEventListener('input', function () { set[key] = +this.value; if (key === 'speed' && set.down) up(); sync(); }); segs.push(function () { $(id).value = set[key]; $(id + 'Out').textContent = fmt(set[key]); }); }
  range('speed', 'speed', function (v) { return v.toFixed(2) + ' m/s'; }); range('steer', 'steer', function (v) { return v === 0 ? 'straight' : v > 0 ? 'right' : 'left'; }); range('life', 'life', function (v) { return v.toFixed(2); }); range('crouch', 'crouch', function (v) { return Math.round(100 * v) + '%'; });
  var made = null; window.StageFigure = window.StageFigure || function () { return made || (made = ClioFigure(G)({ fine: 1.2 })); };
  function up() { cast.forEach(function (c) { M.stand(c.S, c.ch, env); }); set.down = false; }
  function act(id, f) { $(id).addEventListener('click', function () { f(); sync(); }); }
  act('jump', function () { once.jump = true; }); act('hit', function () { var h = cast[0].S.h + 2.4; once.hit = { impulse: [1.6 * Math.cos(h), 0, 1.6 * Math.sin(h)] }; });
  act('fists', function () { set.guard = !set.guard; });
  // something small at hip height in front, taken with the right hand; pressed again, it is put back
  var things = ['apple', 'teacup', 'book', 'mushroom'], nth = 0, onTable = null; function front(S, x, z, y) { var c = Math.cos(S.h), s = Math.sin(S.h), px = S.px + x * c - z * s, pz = S.pz + x * s + z * c; return [px, height(px, pz) + y, pz]; }
  act('take', function () { var S = cast[0].S; if (S.v > 0.3 || set.speed > 0) { set.speed = 0; return note('Standing still first: press it again.'); } if (S.item) once.place = { at: front(S, 0.5, 0.12, 0.92) }; else { onTable = { at: front(S, 0.55, 0.18, 0.95), kind: 1 + ['mushroom', 'teacup', 'book', 'apple'].indexOf(things[nth % 4]), item: things[nth++ % 4] }; once.take = { at: onTable.at, item: onTable.item, hand: 0 }; } });
  act('hands', function () { set.close = !set.close; if (!set.close) { cam.hand = null; } });
  act('drop', function () { if (set.down) up(); else { var h = cast[0].S.h; once.die = { impulse: [2.4 * Math.cos(h + 2.8), 1.0, 2.4 * Math.sin(h + 2.8)] }; set.down = true; } });
  act('punch', function () { guardT = 2.4; punches = ['jab', 'cross', 'hook']; }); act('other', function () { set.seed = 1 + Math.floor(Math.random() * 998); cast.forEach(function (c, k) { M.setSeed(c.S, set.seed + 31 * k); }); });
  act('pause', function () { set.paused = !set.paused; }); act('slow', function () { set.slow = !set.slow; }); act('bones', function () { set.bones = !set.bones; });
  function sync() {
    segs.forEach(function (f) { f(); }); press($('pause'), set.paused); press($('slow'), set.slow); press($('bones'), set.bones); press($('drop'), set.down); press($('fists'), !!set.guard); press($('hands'), !!set.close); $('take').textContent = cast[0] && cast[0].S.item ? 'Put it down' : 'Take something'; $('drop').textContent = set.down ? 'Get up' : 'Knock down'; $('who').textContent = 'person ' + set.seed;
    $('show').hidden = !model; $('bones').hidden = !model; $('save').hidden = !model || !canSave;
  }

  // ------------------------------------------------------------- a model comes in
  // saving: a plain page hands the file over itself; one shown inside a host asks it for the means to
  var inside = !!(window.claude && typeof window.claude.use === 'function'), canSave = !inside, saver = null, fileName = 'figure';
  if (inside) window.claude.use('downloads').then(function (d) { saver = d; canSave = !!d; sync(); }, function () { });
  function show(bytes, name) {
    try {
      var m = Models.open(bytes, {}); return build(m).then(function (r) {
        model = m; shapes = r.shapes; jData = null; fileName = String(name).replace(/\.[^.]*$/, ''); set.show = 'model'; recast(); report(name, m, r); window.StageReady = (window.StageReady || 0) + 1;
      });
    } catch (e) { note(e.message, true); return Promise.resolve(); }
  }
  function report(name, m, r) {
    var F = m.measures, s = m.scale, f = m.bones.arm[0].fingers.length + m.bones.arm[1].fingers.length;
    var rows = [['Height', m.height ? m.height.toFixed(2) + ' m' : 'unknown'], ['Leg, hip to sole', (F.hipY * s).toFixed(2) + ' m'], ['Arm', ((F.armUpper + F.armLower) * s).toFixed(2) + ' m'], ['Bones', m.skins[0].joints.length + (f ? ', with fingers' : ', no fingers')], ['Surface', r.faces.toLocaleString('en') + ' faces'], ['Bones found by', m.byShape ? 'their places' : 'their names']];
    $('facts').replaceChildren.apply($('facts'), [].concat.apply([], rows.map(function (q) { var a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = q[0]; b.textContent = q[1]; return [a, b]; }))); $('name').textContent = name;
    var miss = m.missing.filter(function (x) { return x; }); note(miss.length ? 'Not found in its skeleton: ' + miss.join(', ') + '. The rest moves without them.' : 'Every bone the motion needs was found.');
  }
  function take(file) { if (!file) return; if (!/\.glb$/i.test(file.name)) { note(/\.gltf$/i.test(file.name) ? 'A .gltf comes in several files. Export it as one .glb.' : 'This reads .glb files. In Meshy, choose GLB when you download.', true); return; } note('Reading ' + file.name + ' ...'); file.arrayBuffer().then(function (b) { return show(b, file.name); }).catch(function (e) { note(e.message, true); }); }
  $('file').addEventListener('change', function () { take(this.files[0]); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); document.body.classList.add('drag'); }); }); ['dragleave', 'drop'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); if (n === 'drop' || !e.relatedTarget) document.body.classList.remove('drag'); }); });
  document.addEventListener('drop', function (e) { take(e.dataTransfer && e.dataTransfer.files[0]); });
  $('save').addEventListener('click', function () {
    var bt = this; bt.disabled = true; note('Recording the clips ...'); setTimeout(function () {
      try {
        var clips = model.record(B, { frames: 24, fps: 24, kit: M.kitFits(model.character, set.kit) ? set.kit : 'hands', seed: set.seed }), out = new Blob([model.bake(clips)], { type: 'model/gltf-binary' }), nm = fileName.replace(/[^A-Za-z0-9 ._-]/g, '') + '_clio.glb';
        if (saver) out.arrayBuffer().then(function (ab) {
          return saver.save({ filename: nm, data: out }).catch(function (e) {      // a host that does not hand over .glb files gets it packed
            if (!/type|extension|format|support/i.test((e && e.code || '') + ' ' + (e && e.message || ''))) throw e; return saver.save({ filename: nm + '.zip', data: new Blob([B.zip([{ name: nm, data: new Uint8Array(ab) }])]) });
          });
        }).catch(function (e) { note('Not saved: ' + (e && e.message || 'declined') + '.', true); }); else { var u = URL.createObjectURL(out), a = document.createElement('a'); a.href = u; a.download = nm; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }
        note(clips.length + ' clips written into ' + nm + ': ' + clips.map(function (c) { return c.name; }).join(', ') + '.');
      } catch (e) { note('The clips could not be made: ' + e.message, true); } bt.disabled = false;
    }, 30);
  });
  $('own').addEventListener('click', function () { var f = window.StageFigure; if (f) show(f(), 'Figure'); });

  new MutationObserver(colours).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colours);
  // for tests and films: the clock in someone else's hands
  window.Stage = { set: set, cam: cam, show: show, hold: function (h) { held = h; }, advance: function (s) { while (s > 0) { advance(Math.min(s, 0.05)); s -= 0.05; } cam.hand = null; frame(); }, draw: frame, sync: sync, recast: recast, land: land, cast: function () { return cast; }, model: function () { return model; }, once: function (k, v) { once[k] = v; } };
  colours(); recast(); requestAnimationFrame(function (t) { last = t; tick(t); });
  if (window.StageFigure) show(window.StageFigure(), 'Figure'); else note('Drop a .glb with a skeleton on the page.');
})();
