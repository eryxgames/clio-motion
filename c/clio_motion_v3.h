/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Vectors as values, for the files that say much with them (clio_motion_falls.c, clio_motion_wings.c). Not part of the interface. */
#ifndef CLIO_MOTION_V3_H
#define CLIO_MOTION_V3_H
#include <math.h>
#if defined(__GNUC__)
#  define V3F static inline __attribute__((unused))
#else
#  define V3F static
#endif
#define V3_TAU 6.283185307179586
#define V3_PI 3.141592653589793

typedef struct { double x, y, z; } v3;
typedef struct { double x, y, z, w; } v4;      /* a turn, as a quaternion */
V3F v3 vec(double x, double y, double z) { v3 a; a.x = x; a.y = y; a.z = z; return a; }
V3F v3 V(const double a[3]) { return vec(a[0], a[1], a[2]); }
V3F void put(double o[3], v3 a) { o[0] = a.x; o[1] = a.y; o[2] = a.z; }
V3F v3 add(v3 a, v3 b) { return vec(a.x + b.x, a.y + b.y, a.z + b.z); }
V3F v3 sub(v3 a, v3 b) { return vec(a.x - b.x, a.y - b.y, a.z - b.z); }
V3F v3 mul(v3 a, double k) { return vec(a.x * k, a.y * k, a.z * k); }
V3F v3 mad(v3 a, v3 b, double k) { return vec(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k); }
V3F double dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V3F v3 cross(v3 a, v3 b) { return vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
V3F double len(v3 a) { return sqrt(dot(a, a)); }
V3F v3 unit_or(v3 a, v3 d) { double l = len(a); return l > 1e-9 ? vec(a.x / l, a.y / l, a.z / l) : d; }
V3F v3 unit(v3 a) { return unit_or(a, vec(1, 0, 0)); }
V3F v3 off(v3 a, v3 n) { return mad(a, n, -dot(a, n)); }                      /* what of a is square to n */
V3F double clamp(double x, double a, double b) { return x < a ? a : x > b ? b : x; }
V3F double lerp(double a, double b, double t) { return a + (b - a) * t; }
V3F v3 mix(v3 a, v3 b, double t) { return vec(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)); }
V3F double soft(double a, double b, double x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
V3F double frac(double x) { return x - floor(x); }
V3F v3 turned(v3 v, v3 k, double a) {
  double c = cos(a), s = sin(a), d = dot(k, v) * (1 - c);
  v3 w = cross(k, v);
  return vec(v.x * c + w.x * s + k.x * d, v.y * c + w.y * s + k.y * d, v.z * c + w.z * s + k.z * d);
}
V3F v3 turn(v4 q, v3 v) { v3 u = vec(q.x, q.y, q.z), t = mul(cross(u, v), 2); return add(add(v, mul(t, q.w)), cross(u, t)); }
#define UP vec(0, 1, 0)

/* the random numbers of js/stumble.js and js/wings.js: x * 1664525 + 1013904223, and a start from a seed */
V3F unsigned rng_from(double seed, double k) { return (unsigned)fmod(seed * 2654435761.0 + k, 4294967296.0); }
V3F double rng_next(unsigned *r) { *r = (*r * 1664525u + 1013904223u) & 0xffffffffu; return *r / 4294967296.0; }
#endif
