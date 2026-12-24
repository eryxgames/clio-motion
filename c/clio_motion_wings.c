/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Wings with joints, of skin or of feathers, for a body that has none of its own or in place of its plain ones, and a person
   in the air on them. Ports of js/wings.js and js/winged.js; what they are after is told there. Checked against the replays in
   spec/falls/. The room they need (struct cm_wings) lies beside the state: cm_give_wings. */
#include "clio_motion_internal.h"
#include "clio_motion_v3.h"
#include <string.h>

#define G CM_G
#define DOWN 0.54                /* of a beat is the way down */
#define MAX_FEATHERS 150
typedef struct { double flap, hand, sweep, twist, fold, bend; } ang_t;      /* 0 at rest for all but flap and hand, which are heights above the level */
/* one wing's joints: where they are spread out, and what each may do */
typedef struct { double s; v3 p[3 + 3 * CM_WING_FINGERS]; double hA, hH, eW, fold[CM_WING_FINGERS], hand; v3 nA, nH, span_ax, bend_ax[CM_WING_FINGERS]; } wing_rig;
typedef struct { v3 o, x, y, z; } root_t;      /* where the shoulder is, and which way is forward, up and right */
typedef struct { int n, seg; double len, w, lift, fore; } row_t;

struct cm_wings {
  int kind, n, corners, indices;               /* n: fingers */
  wing_rig rig[2];
  unsigned short index[CM_WING_INDEX]; float color[3 * CM_WING_CORNERS];
  int panel[CM_WING_FINGERS], fing[CM_WING_FINGERS], front, arm, claw, n_feathers;
  struct { double u; int row, base; } feather[MAX_FEATHERS];
  double span, size, open, vo, flap[2], sweep[2], roll[2], big, up, want, hold, gl, ph;
  int has_up, has_want, has_hold, has_gl, has_last, has_v, ready, was;
  v3 last, v;
  struct { int on; double t, at[2]; cm_pose p; } touch;
  /* in the air */
  struct { int on, beats, next, has_y; unsigned rng; double vy, effort, glide, amp, rest, k, a, drift[2], push[2], roll[2], nod, bank, y, slow; } air;
  struct { int down, has_from, n_worn; double t, body, vb, leg[2][2], v0, dy; cm_prop_pose worn[CM_MAX_PROPS]; } soar;
  cm_state from;
  cm_wing_joints joints[2];
  float p[2][3 * CM_WING_CORNERS], nrm[2][3 * CM_WING_CORNERS];
};
typedef struct cm_wings wings_t;
int cm_wings_size(void) { return (int)sizeof(wings_t); }
void cm_give_wings(cm_state *S, void *room) { if (room) memset(room, 0, sizeof(wings_t)); S->wings = (wings_t *)room; }
int cm_wings_worn(const cm_state *S) { return S->wings && S->wings->kind; }

/* the joints of a right wing spread out, for a wing of length 1: x forward (towards the head), y up (the back), z out */
typedef struct { double S[3], E[3], W[3]; int n; double F[CM_WING_FINGERS][6], B[3], bone, claw; } bones_t;
static const bones_t BONES[4] = { { { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, 0, { { 0, 0, 0, 0, 0, 0 } }, { 0, 0, 0 }, 0, 0 },
  { { 0, 0, 0 }, { -0.12, 0.02, 0.20 }, { 0.09, 0.03, 0.45 }, 3, { { 0.02, 0.045, 0.75, -0.17, 0.02, 0.985 }, { -0.13, 0.04, 0.66, -0.40, 0.0, 0.79 }, { -0.17, 0.03, 0.50, -0.47, -0.01, 0.53 }, { 0, 0, 0, 0, 0, 0 } }, { -0.42, -0.02, 0.0 }, 0.016, 0.05 },
  { { 0, 0, 0 }, { -0.10, 0.03, 0.22 }, { 0.14, 0.05, 0.47 }, 4, { { 0.08, 0.07, 0.76, -0.12, 0.04, 0.99 }, { -0.06, 0.06, 0.72, -0.34, 0.02, 0.87 }, { -0.13, 0.05, 0.61, -0.45, 0.0, 0.67 }, { -0.14, 0.04, 0.48, -0.47, -0.01, 0.46 } }, { -0.40, -0.02, 0.0 }, 0.021, 0.085 },
  { { 0, 0, 0 }, { -0.10, 0.02, 0.21 }, { 0.06, 0.03, 0.46 }, 4, { { 0.05, 0.04, 0.70, -0.06, 0.03, 0.97 }, { -0.10, 0.03, 0.68, -0.29, 0.01, 0.86 }, { -0.14, 0.02, 0.50, -0.34, 0.0, 0.54 }, { -0.16, 0.01, 0.30, -0.36, -0.01, 0.27 } }, { -0.34, -0.02, 0.03 }, 0.015, 0 } };
static const unsigned COLORS[4][3] = { { 0, 0, 0 }, { 0x4a3733, 0x2e211f, 0x2a1f1e }, { 0x8f4a2a, 0x5c2a1c, 0x4b1f1a }, { 0xe9e6de, 0x8d8f93, 0xc9c5ba } };      /* skin, rim, bone */
/* long feathers from the hand to the shoulder, then rows of short ones over their roots, above and below */
static const row_t ROWS[6] = { { 26, 6, 1, 0.050, 0, 0.012 }, { 22, 4, 0.50, 0.046, 0.010, 0.012 }, { 18, 3, 0.26, 0.044, 0.018, 0.012 }, { 20, 4, 0.40, 0.046, -0.008, 0.012 }, { 30, 2, 0.15, 0.040, 0.024, 0.020 }, { 30, 2, 0.13, 0.040, -0.016, 0.018 } };

static double decay(double k, double dt) { return 1 - exp(-k * dt); }
static v4 q4(double x, double y, double z, double w) { v4 q; q.x = x; q.y = y; q.z = z; q.w = w; return q; }
static v4 about(v3 axis, double angle) { double s = sin(angle / 2); return q4(axis.x * s, axis.y * s, axis.z * s, cos(angle / 2)); }
static v4 qmul(v4 a, v4 b) { return q4(a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z); }
static double between_(v3 a, v3 b) { return acos(clamp(dot(unit(a), unit(b)), -1, 1)); }
static v3 upward(v3 n) { n = unit(n); return n.y < 0 ? mul(n, -1) : n; }
static double height_of(v3 a, v3 b, double s) { v3 d = sub(b, a); return atan2(d.y, d.z * s); }
static double way_round(v3 n, v3 from, v3 to) { return dot(cross(from, to), n) < 0 ? -1 : 1; }

/* ------------------------------------------------------------------------------------------ the joints of one wing */
static void make_rig(wing_rig *R, const bones_t *B, double s) {
  v3 S, E, W, far, last, mid = vec(0, 0, 0), back, tips[CM_WING_FINGERS], roots[CM_WING_FINGERS];
  double elbow, most = 0;
  int i, n = B->n;
  memset(tips, 0, sizeof tips); memset(roots, 0, sizeof roots);
#define PUT(a) vec((a)[0], (a)[1], (a)[2] * s)
  R->s = s; R->p[0] = S = PUT(B->S); R->p[1] = E = PUT(B->E); R->p[2] = W = PUT(B->W);
  for (i = 0; i < n; i++) {
    v3 w0 = V(B->W), m = V(B->F[i]), t = V(B->F[i] + 3), r = mix(w0, m, 0.10);
    R->p[3 + 3 * i] = roots[i] = vec(r.x, r.y, r.z * s); R->p[4 + 3 * i] = vec(m.x, m.y, m.z * s); R->p[5 + 3 * i] = tips[i] = vec(t.x, t.y, t.z * s);
  }
#undef PUT
  far = last = tips[0];
  for (i = 0; i < n; i++) { if (len(sub(tips[i], S)) > len(sub(far, S))) far = tips[i]; if (len(sub(tips[i], S)) < len(sub(last, S))) last = tips[i]; mid = add(mid, mul(tips[i], 1.0 / n)); }
  /* how high the arm and the hand stand at rest, and the two planes they lie in, both seen from above */
  R->hA = height_of(S, W, s); R->hH = height_of(W, mul(add(far, mid), 0.5), s); R->nA = upward(cross(sub(W, S), sub(last, S))); R->nH = upward(cross(sub(far, W), sub(last, W)));
  /* folding: the forearm back along the upper arm, the fingers back along the forearm. How far each has to go, and which way round */
  elbow = V3_PI - between_(sub(E, S), sub(W, E)); R->eW = way_round(R->nA, sub(W, E), sub(S, E)) * fmax(elbow - 0.55, 0); back = sub(E, W);
  for (i = 0; i < n; i++) { v3 d = sub(tips[i], roots[i]); R->fold[i] = way_round(R->nH, d, back) * fmax(between_(d, back) - 0.12 - 0.035 * (n - 1 - i), 0); if (fabs(R->fold[i]) > fabs(most)) most = R->fold[i]; }
  R->hand = 0.55 * most; R->span_ax = unit(sub(W, S));
  for (i = 0; i < n; i++) { v3 a = unit(cross(sub(tips[i], roots[i]), R->nH)); R->bend_ax[i] = turn(about(a, 0.1), sub(tips[i], roots[i])).y > sub(tips[i], roots[i]).y ? a : mul(a, -1); }      /* (positive: the tip goes up) */
}
static void rig_pose(const wing_rig *R, int n, const ang_t *a, v4 arm[3], v4 fing[CM_WING_FINGERS][2]) {
  double s = R->s;
  v3 X = vec(1, 0, 0);
  int i;
  v4 q = qmul(about(UP, s * -a->sweep), about(X, -s * (a->flap - R->hA)));
  q = qmul(q, about(R->span_ax, s * a->twist)); arm[0] = q; arm[1] = qmul(q, about(R->nA, a->fold * R->eW)); arm[2] = qmul(arm[1], qmul(about(X, -s * ((a->hand - R->hH) - (a->flap - R->hA))), about(R->nH, a->fold * R->hand)));
  for (i = 0; i < n; i++) { v4 g = qmul(arm[2], qmul(about(R->nH, a->fold * (R->fold[i] - R->hand)), about(R->bend_ax[i], 0.45 * a->bend))); fing[i][0] = g; fing[i][1] = qmul(g, about(R->bend_ax[i], a->bend)); }
}

/* ------------------------------------------------------------------------------------------ one beat */
/* the phase, slower on the way down; the hand a tenth of a beat behind */
static double warp(double p) { p = frac(p); return p < DOWN ? 0.5 * p / DOWN : 0.5 + 0.5 * (p - DOWN) / (1 - DOWN); }
static double wave(double p) { return cos(V3_TAU * warp(p)); }
static double lift_of(double p) { p = frac(p); return p < DOWN ? pow(sin(V3_PI * p / DOWN), 2) : 0; }
static double rise_of(double p) { p = frac(p); return p > DOWN ? pow(sin(V3_PI * (p - DOWN) / (1 - DOWN)), 2) : 0; }
static ang_t stroke(double ph, double A, double slow, double g, double tremble) {
  double r = rise_of(ph - 0.03), rh = rise_of(ph - 0.09);
  ang_t a;
  a.flap = lerp(0.10 + 0.05 * slow + A * wave(ph), 0.10 + tremble, g); a.hand = lerp(0.02 + 1.12 * A * wave(ph - 0.10) - 0.42 * A * rh, 0.03 + 0.6 * tremble, g);
  a.sweep = lerp(0.02 + (0.12 + 0.22 * slow) * wave(ph), 0.05, g); a.twist = lerp(-(0.24 - 0.10 * slow) * lift_of(ph) + (0.10 + 0.40 * slow) * r, 0.02, g);
  a.fold = lerp(0.03 + (0.30 + 0.12 * slow) * r, 0.05 + 0.3 * fmax(0, tremble), g); a.bend = lerp(0.30 * A * lift_of(ph - 0.05) - 0.24 * A * rh, 0.06, g);
  return a;
}

/* ------------------------------------------------------------------------------------------ what of a wing stays as it is */
static v3 colour(unsigned c) { return vec(pow((c >> 16 & 255) / 255.0, 2.2), pow((c >> 8 & 255) / 255.0, 2.2), pow((c & 255) / 255.0, 2.2)); }
/* a sheet of (a + 1) by (b + 1) corners: how they hang together. Returns the first */
static int grid(wings_t *w, int a, int b) {
  int base = w->corners, i, j;
  for (j = 0; j < b; j++) for (i = 0; i < a; i++) {
    int k = base + j * (a + 1) + i;
    unsigned short *q = w->index + w->indices;
    q[0] = (unsigned short)k; q[1] = (unsigned short)(k + 1); q[2] = (unsigned short)(k + a + 1); q[3] = (unsigned short)(k + 1); q[4] = (unsigned short)(k + a + 2); q[5] = (unsigned short)(k + a + 1); w->indices += 6;
  }
  w->corners += (a + 1) * (b + 1);
  return base;
}
static void tint(wings_t *w, int i, v3 c) { w->color[3 * i] = (float)c.x; w->color[3 * i + 1] = (float)c.y; w->color[3 * i + 2] = (float)c.z; }
static int rod(wings_t *w, int rings, v3 col) { int base = grid(w, 6, rings), i; for (i = base; i < w->corners; i++) tint(w, i, col); return base; }
static void make_form(wings_t *w, int kind) {
  const bones_t *B = &BONES[kind];
  v3 skin = colour(COLORS[kind][0]), rim = colour(COLORS[kind][1]), bone = colour(COLORS[kind][2]);
  int i, j, k, r;
  w->kind = kind; w->n = B->n; w->corners = w->indices = 0; w->n_feathers = 0; w->claw = -1;
  make_rig(&w->rig[0], B, 1); make_rig(&w->rig[1], B, -1);
  if (kind == CM_WINGS_FEATHERS) {
    for (r = 0; r < 6; r++) for (i = 0; i < ROWS[r].n; i++) {
      double u = (double)i / (ROWS[r].n - 1), sh = 0.90 + 0.10 * sin(12.9 * i + 7 * r), tone = r == 0 ? 0.55 * soft(0.55, 0.05, u) : r == 1 ? 0.16 : 0;
      int base = grid(w, 2, ROWS[r].seg);
      for (j = 0; j <= ROWS[r].seg; j++) for (k = 0; k <= 2; k++) { double b = (double)j / ROWS[r].seg, t = clamp(tone + (r == 0 ? 0.30 * soft(0.75, 1, b) : 0.12 * soft(0.6, 1, b)), 0, 1), f = sh * (k == 1 ? 1 : 0.80); tint(w, base + 3 * j + k, mul(mix(skin, rim, t), f)); }
      w->feather[w->n_feathers].u = u; w->feather[w->n_feathers].row = r; w->feather[w->n_feathers++].base = base;
    }
    w->arm = rod(w, 9, bone);
  } else {
    for (i = 0; i < B->n; i++) { w->panel[i] = grid(w, 7, 8); for (j = 0; j <= 8; j++) for (k = 0; k <= 7; k++) tint(w, w->panel[i] + j * 8 + k, mix(mix(skin, rim, 0.20 * fabs(2 * (k / 7.0) - 1)), rim, 0.65 * pow(j / 8.0, 5))); }
    w->front = grid(w, 6, 3); for (i = w->front; i < w->corners; i++) tint(w, i, mix(skin, rim, 0.25));
    w->arm = rod(w, 7, bone); for (i = 0; i < B->n; i++) w->fing[i] = rod(w, 6, bone);
    if (B->claw > 0) w->claw = rod(w, 3, colour(0xcfc6b4));
  }
}

/* ------------------------------------------------------------------------------------------ the corners, from the joints */
typedef struct { v3 S, E, W, f[CM_WING_FINGERS][3], up_arm, up_fore, up_hand; } jt;
static v3 in_world(const root_t *at, v3 v) { return add(add(mul(at->x, v.x), mul(at->y, v.y)), mul(at->z, v.z)); }
static jt joints_of(const wings_t *w, int side, const ang_t *a, const root_t *at, double sz) {
  const wing_rig *R = &w->rig[side > 0 ? 0 : 1];
  const v3 *p = R->p;
  v4 q[3], f[CM_WING_FINGERS][2];
  v3 t1, t2;
  jt J;
  int i;
  memset(&J, 0, sizeof J);
#define OUT(v) add(at->o, mul(in_world(at, v), sz))
  rig_pose(R, w->n, a, q, f); t1 = add(p[0], turn(q[0], sub(p[1], p[0]))); t2 = add(t1, turn(q[1], sub(p[2], p[1]))); J.S = OUT(p[0]); J.E = OUT(t1); J.W = OUT(t2);
  for (i = 0; i < w->n; i++) { v3 r = add(t2, turn(q[2], sub(p[3 + 3 * i], p[2]))), m = add(r, turn(f[i][0], sub(p[4 + 3 * i], p[3 + 3 * i]))), e = add(m, turn(f[i][1], sub(p[5 + 3 * i], p[4 + 3 * i]))); J.f[i][0] = OUT(r); J.f[i][1] = OUT(m); J.f[i][2] = OUT(e); }
#undef OUT
  J.up_arm = unit(in_world(at, turn(q[0], UP))); J.up_fore = unit(in_world(at, turn(q[1], UP))); J.up_hand = unit(in_world(at, turn(q[2], UP)));
  return J;
}
static v3 quad(v3 a, v3 b, v3 c, double t) { v3 m = mad(mad(mul(b, 2), a, -0.5), c, -0.5); return add(add(mul(a, (1 - t) * (1 - t)), mul(m, 2 * t * (1 - t))), mul(c, t * t)); }
/* the lines rods are laid along, and how thick they are there */
enum { LINE_ARM, LINE_FEATHER_ARM, LINE_FINGER, LINE_CLAW };
typedef struct { int kind, k; const jt *J; v3 hand, dc; double bone, claw, sz; } line_t;
static v3 arm_line(const jt *J, double t) { t *= 2; return t < 1 ? mix(J->S, J->E, t) : mix(J->E, J->W, t - 1); }
static v3 line_at(const line_t *L, double t) {
  const jt *J = L->J;
  if (L->kind == LINE_ARM) return arm_line(J, t);
  if (L->kind == LINE_FEATHER_ARM) return t < 0.75 ? arm_line(J, t / 0.75) : mix(J->W, L->hand, (t - 0.75) / 0.25);
  if (L->kind == LINE_FINGER) return quad(J->W, J->f[L->k][1], J->f[L->k][2], t);
  return add(mad(J->W, L->dc, L->claw * L->sz * t), mul(J->up_hand, -0.35 * L->claw * L->sz * t * t));
}
static double thick_at(const line_t *L, double t) {
  if (L->kind == LINE_ARM) return L->bone * L->sz * lerp(1.25, 0.85, t);
  if (L->kind == LINE_FEATHER_ARM) return L->bone * L->sz * lerp(1.35, 0.55, t);
  if (L->kind == LINE_FINGER) return L->bone * L->sz * lerp(0.62, 0.12, t);
  return L->bone * L->sz * 0.55 * (1 - 0.95 * t);
}
static void set_f(float *P, int i, v3 v) { P[3 * i] = (float)v.x; P[3 * i + 1] = (float)v.y; P[3 * i + 2] = (float)v.z; }
static void tube(float *P, float *N, const root_t *at, int base, int rings, const line_t *L) {
  int i, j;
  for (j = 0; j <= rings; j++) {
    double t = (double)j / rings, R = thick_at(L, t);
    v3 c = line_at(L, t), d = unit(sub(line_at(L, fmin(1, t + 0.04)), line_at(L, fmax(0, t - 0.04)))), a = unit(off(fabs(d.y) > 0.9 ? at->x : UP, d)), b = cross(d, a);
    for (i = 0; i <= 6; i++) { double h = V3_TAU * i / 6; v3 v = add(mul(a, cos(h)), mul(b, sin(h))); set_f(P, base + j * 7 + i, mad(c, v, R)); set_f(N, base + j * 7 + i, v); }
  }
}
static void lay_feathers(const wings_t *w, int side, const jt *J, const root_t *at, double sz, double bend, double fold, v3 back, float *P, float *N) {
  /* each long feather points between two fingers: those of the hand from the first to the second, those of the forearm on to the last, those of the upper arm to the body */
  v3 rays[4], last = sub(back, J->S), hand = mix(J->W, J->f[0][1], 0.62);
  line_t L;
  int f, i, j;
  for (i = 0; i < 4; i++) rays[i] = sub(J->f[i][2], J->f[i][0]);
  for (f = 0; f < w->n_feathers; f++) {
    const row_t *r = &ROWS[w->feather[f].row];
    int row = w->feather[f].row, base = w->feather[f].base;
    double u = w->feather[f].u, n, Ln, len0, wd, hand0, tilt, sl, st, cu, up2;      /* u: 0 the outermost, 1 next to the body */
    v3 root, dir, up, sd;
    if (u < 0.42) { n = u / 0.42; root = mix(hand, J->W, n); dir = mix(unit(rays[0]), unit(rays[1]), n); Ln = lerp(len(sub(J->f[0][2], hand)), len(rays[1]) * 0.98, pow(n, 0.8)); up = J->up_hand; }
    else if (u < 0.80) {
      n = (u - 0.42) / 0.38; root = mix(J->W, J->E, n); dir = n < 0.5 ? mix(unit(rays[1]), unit(rays[2]), 2 * n) : mix(unit(rays[2]), unit(rays[3]), 2 * n - 1);
      Ln = n < 0.5 ? lerp(len(rays[1]) * 0.98, len(rays[2]) * 0.90, 2 * n) : lerp(len(rays[2]) * 0.90, len(rays[3]) * 0.82, 2 * n - 1); up = unit(mix(J->up_hand, J->up_fore, soft(0, 0.4, n)));
    } else { n = (u - 0.80) / 0.20; root = mix(J->E, J->S, 0.85 * n); dir = mix(unit(rays[3]), unit(last), n); Ln = lerp(len(rays[3]) * 0.82, len(last) * 0.72, n) * (1 - 0.34 * fold); up = unit(mix(J->up_fore, J->up_arm, n)); }
    dir = unit(dir); up = unit_or(off(up, dir), UP); sd = cross(dir, up); len0 = Ln * r->len; wd = r->w * sz * (row ? 1 : lerp(0.80, 1.15, soft(0, 0.35, u))); hand0 = row == 0 ? 1 - soft(0.05, 0.42, u) : 0;
    /* the long ones lie over each other like tiles; under load their ends bend up and, at the wing's tip, stand apart */
    tilt = (r->lift < 0 ? -1 : 1) * side * 0.16; sl = cos(tilt); st = sin(tilt); cu = (0.10 + 0.05 * hand0) * len0; up2 = bend * (0.35 + 0.65 * hand0) * len0 * r->len + 0.018 * sin(41 * u + 3 * row) * len0 * 0.5;
    root = add(root, mul(up, r->lift * sz + 0.0022 * sz * u)); root = mad(root, dir, -r->fore * sz);
    for (j = 0; j <= r->seg; j++) {
      double t = (double)j / r->seg, wt = wd * 1 * (t < 0.15 ? lerp(0.35, 0.95, t / 0.15) : t > 0.72 ? sqrt(fmax(1 - pow((t - 0.72) / 0.29, 2), 0.02)) : 1);
      v3 c = add(mad(root, dir, len0 * t), mul(up, up2 * t * t - cu * 0.6 * t * t));
      if (hand0 > 0) wt *= 1 - 0.30 * hand0 * soft(0.45, 0.8, t);
      /* the shaft lies nearer the front edge of a long feather */
      for (i = 0; i <= 2; i++) { double x = (i - 1) * wt * 0.5 - 0.10 * wt * hand0; int k = base + j * 3 + i; set_f(P, k, add(c, add(mul(sd, x * sl), mul(up, x * st - (i == 1 ? -0.05 : 0) * wt)))); set_f(N, k, unit(add(add(mul(up, sl), mul(sd, -st)), mul(sd, 0.22 * (i - 1))))); }
    }
  }
  memset(&L, 0, sizeof L); L.kind = LINE_FEATHER_ARM; L.J = J; L.hand = hand; L.bone = BONES[w->kind].bone; L.sz = sz; tube(P, N, at, w->arm, 9, &L);
}
static void lay(const wings_t *w, int side, const jt *J, const root_t *at, double sz, double belly, double bend, double fold, float *P, float *N) {
  const bones_t *B = &BONES[w->kind];
  v3 back = add(at->o, mul(add(add(mul(at->x, B->B[0]), mul(at->y, B->B[1])), mul(at->z, side * B->B[2])), sz)), nA;
  int i, j, k;
  line_t L;
  memset(P, 0, 3 * w->corners * sizeof *P); memset(N, 0, 3 * w->corners * sizeof *N); fold = clamp(fold, 0, 1);
  if (w->kind == CM_WINGS_FEATHERS) { lay_feathers(w, side, J, at, sz, bend, fold, back, P, N); return; }
  /* skin: a sail from finger to finger, its free edge drawn in, and bellied by the air */
  nA = unit(cross(sub(J->f[0][2], J->W), sub(J->f[w->n - 1][2], J->W))); if (dot(nA, J->up_hand) < 0) nA = mul(nA, -1);
#define FING(k, t) quad(J->W, J->f[k][1], J->f[k][2], t)
  for (k = 0; k < w->n; k++) for (j = 0; j <= 8; j++) for (i = 0; i <= 7; i++) {
    double a = i / 7.0, v = j / 8.0, v2, ww;
    v3 c;
    if (k != w->n - 1) { v2 = v * (1 - 0.30 * 4 * a * (1 - a) * v * v); c = mix(FING(k, v2), FING(k + 1, v2), a); ww = 4 * a * (1 - a) * sin(V3_PI * fmin(v2, 1) * 0.75); }
    else {
      v3 in0, out0, ray, straight;
      double g;
      v2 = v * (1 - 0.34 * 4 * a * (1 - a) * v * v); in0 = a < 0.5 ? mix(J->W, J->E, 2 * a) : mix(J->E, J->S, 2 * a - 1); out0 = mix(J->f[k][2], back, a); ray = mix(FING(k, v2), mix(J->S, back, v2), soft(0, 1, a)); straight = mix(in0, out0, v2);
      g = soft(0, 0.25, a) * (1 - soft(0.8, 1, a)); c = mix(ray, straight, fmax(g, a > 0.5 ? soft(0.8, 0.3, a) : g)); if (i == 0) c = FING(k, v2); if (i == 7) c = mix(J->S, back, v2);
      ww = 4 * a * (1 - a) * sin(V3_PI * fmin(v2, 1) * 0.8);
    }
    set_f(P, w->panel[k] + j * 8 + i, mad(c, nA, (belly * 0.085 + 0.012) * sz * ww * (1 - 0.6 * fold)));
  }
#undef FING
  for (j = 0; j <= 3; j++) for (i = 0; i <= 6; i++) { double a = i / 6.0, u = j / 3.0; v3 onArm = arm_line(J, a), edge = mad(mix(J->S, J->W, a), at->x, 0); set_f(P, w->front + j * 7 + i, mix(onArm, mix(edge, onArm, 0.20 * 4 * a * (1 - a)), u)); }
  /* the skin's normals from its own faces */
  for (i = 0; i < w->indices; i += 3) {
    int q[3], m;
    v3 pa, e1, e2, nn;
    q[0] = w->index[i]; q[1] = w->index[i + 1]; q[2] = w->index[i + 2]; if (q[0] >= w->arm) continue;
#define AT(k) vec(P[3 * (k)], P[3 * (k) + 1], P[3 * (k) + 2])
    pa = AT(q[0]); e1 = sub(AT(q[1]), pa); e2 = sub(AT(q[2]), pa); nn = cross(e1, e2);
    for (m = 0; m < 3; m++) { N[3 * q[m]] = (float)(N[3 * q[m]] + nn.x); N[3 * q[m] + 1] = (float)(N[3 * q[m] + 1] + nn.y); N[3 * q[m] + 2] = (float)(N[3 * q[m] + 2] + nn.z); }
#undef AT
  }
  for (i = 0; i < w->arm; i++) { v3 nv = unit_or(vec(N[3 * i], N[3 * i + 1], N[3 * i + 2]), nA); if (dot(nv, nA) < 0) nv = mul(nv, -1); set_f(N, i, nv); }
  memset(&L, 0, sizeof L); L.J = J; L.bone = B->bone; L.claw = B->claw; L.sz = sz; L.kind = LINE_ARM; tube(P, N, at, w->arm, 7, &L);
  L.kind = LINE_FINGER; for (k = 0; k < w->n; k++) { L.k = k; tube(P, N, at, w->fing[k], 6, &L); }
  if (w->claw >= 0) { L.kind = LINE_CLAW; L.dc = unit(add(mul(unit(sub(J->W, J->E)), 0.6), mul(at->x, 0.8))); tube(P, N, at, w->claw, 3, &L); }
}

/* ------------------------------------------------------------------------------------------ whose they are, and how they lie now */
int cm_wear_wings(cm_state *S, const cm_character *ch, int kind, double span) {
  wings_t *w = S->wings;
  if (!w || (kind != 0 && !ch->human && !ch->has_fly)) return 0;
  if (S->mode == CM_MODE_SOAR) return 0;
  memset(w, 0, sizeof *w);
  if (kind < CM_WINGS_BAT || kind > CM_WINGS_FEATHERS) return kind == 0;
  if (span <= 0) span = ch->human ? 2.7 * ch->L / 0.92 * 1.75 : 2 * (ch->has_fly ? ch->fly_w1 + ch->fly_w2 : 2);
  make_form(w, kind); w->span = span; w->size = span / 2; w->big = 2.2;
  return 1;
}
/* the hips' and the chest's own ways of a pose, worked out if it has none */
static void ways_of_pose(cm_pose *p) {
  v3 u = unit(V(p->u)), hs = unit(sub(V(p->base.leg[0].hip), V(p->base.leg[1].hip))), hu;
  if (p->has_ways) return;
  hu = unit(off(unit(add(mul(UP, 0.65), mul(u, 0.35))), hs)); put(p->hu, hu); put(p->cu, unit(sub(mul(u, 1.25), mul(hu, 0.25)))); p->has_ways = 1;
}
/* the place on the back where they grow, and the ways of the chest */
static void back_of(const cm_state *S, const cm_character *ch, root_t at[2]) {
  const cm_pose *p = &S->last;
  int k;
  if (!ch->human) {
    v3 ax = V(p->axis), up = V(p->up), z = cross(ax, up);
    up = unit(off(up, ax));
    for (k = 0; k < 2; k++) { double s = k ? -1 : 1; at[k].o = add(V(p->base.root), add(add(mul(ax, ch->fly_at[0]), mul(up, ch->fly_at[1])), mul(z, s * ch->fly_at[2]))); at[k].x = ax; at[k].y = up; at[k].z = z; }
    return;
  } else {
    v3 u = unit(V(p->u)), sd = unit(V(p->side)), hs = unit_or(sub(V(p->base.leg[0].hip), V(p->base.leg[1].hip)), sd), hu = unit(off(p->has_ways ? V(p->hu) : unit(add(mul(UP, 0.65), mul(u, 0.35))), hs)), cu = p->has_ways ? V(p->cu) : unit(sub(mul(u, 1.25), mul(hu, 0.25))), d;
    double g = ch->L / 0.92;
    sd = unit(off(sd, cu)); d = mul(cross(cu, sd), -1);
    for (k = 0; k < 2; k++) { double s = k ? -1 : 1; at[k].o = add(V(p->chest), add(add(mul(d, 0.115 * g), mul(cu, -0.05 * g)), mul(sd, s * 0.055 * g))); at[k].x = cu; at[k].y = d; at[k].z = sd; }
  }
}
static void follow(double q[2], double f, double k, double c, double dt) { q[1] += (f - k * q[0] - c * q[1]) * dt; q[0] = clamp(q[0] + q[1] * dt, -0.5, 0.5); }
static void say(cm_state *S, int type, v3 pos, double hard, double last) { cm_event e; memset(&e, 0, sizeof e); e.type = type; e.leg = -1; put(e.pos, pos); e.hard = hard; e.last = last; if (S->wings) e.kind = S->wings->kind; cm_event_push(S, &e); }
int cm_dress(cm_state *S, const cm_character *ch, const cm_style *st, double dt, cm_wings_now *out) {
  static const ang_t HUMAN = { 0.33, 0.06, 0.90, 0.0, 1, 0 }, BEAST = { 0.34, 0.20, 0.92, 0.10, 1, 0 };      /* folded: the arm back along the body, the forearm forward again, the hand back over it */
  wings_t *w = S->wings;
  root_t at[2];
  double want, om, g = ch->L / 0.92, amp, slow, glide, effort, ph, life = st->life, breath;
  int fly = S->mode == CM_MODE_SOAR || S->mode == CM_MODE_FLY, k;
  v3 o0, v, acc;
  if (!w || !w->kind || !S->has_last) return 0;
  back_of(S, ch, at); want = w->has_want ? w->want : fly ? 1 : 0; dt = fmin(dt, 0.05);
  if ((want > 0.5) != w->was) { w->was = want > 0.5; say(S, w->was ? CM_EV_UNFOLD : CM_EV_FOLD, ch->human ? V(S->last.chest) : V(S->last.base.root), 0, 0); }
  /* they open quickly and fold with some care */
  om = want > w->open ? 9 : 4.5; w->vo += (om * om * (want - w->open) - 2 * 0.85 * om * w->vo) * dt; w->open = clamp(w->open + w->vo * dt, 0, 1.03);
  /* what hangs on the back is a little late */
  o0 = at[0].o; v = w->has_last && dt > 0 ? mul(sub(o0, w->last), 1 / dt) : vec(0, 0, 0); w->last = o0; w->has_last = 1;
  if (len(v) > 30) v = vec(0, 0, 0);
  if (!w->has_v) { w->v = v; w->has_v = 1; }
  acc = dt > 0 ? mul(sub(v, w->v), 1 / dt) : vec(0, 0, 0); w->v = mix(w->v, v, decay(14, dt)); acc = mul(acc, fmin(1, 40 / (len(acc) + 1e-6)));
  follow(w->flap, -0.35 * dot(acc, at[0].y) / g, 90, 7, dt); follow(w->sweep, 0.35 * dot(acc, at[0].x) / g, 110, 8, dt); follow(w->roll, -0.8 * S->om * 6 - 0.2 * dot(acc, at[0].z) / g, 70, 7, dt);
  breath = 0.018 * life * sin(1.5 * S->t);
  if (S->mode == CM_MODE_SOAR && w->air.on) { amp = w->air.amp; slow = w->air.slow; glide = w->air.glide; }
  else if (S->mode == CM_MODE_FLY) {
    effort = S->fly_effort; glide = ch->fly_glide ? 1 - soft(0.18, 0.42, effort) : 0; amp = ch->fly_amp * (0.62 + 0.40 * fmin(effort, 1)); slow = clamp(1 - (S->v - ch->fly_vmin) / fmax(ch->fly_vmax - ch->fly_vmin, 1), 0, 1) * 0.7;
    w->gl = w->has_gl ? w->gl + (glide - w->gl) * decay(4, dt) : glide; w->has_gl = 1; glide = w->gl;
  } else { amp = 0.7; slow = 1; glide = 0; }
  ph = S->mode == CM_MODE_SOAR ? S->phase : S->mode == CM_MODE_FLY ? fmod(S->phase + 0.75, 1) : w->ready ? 0.0 : 0.15;      /* (the core's own wings are at the top a quarter of a beat in) */
  for (k = 0; k < 2; k++) {
    double s = k ? -1 : 1, lean = S->mode == CM_MODE_SOAR && w->air.on ? clamp(w->air.bank, -0.6, 0.6) * s : clamp(S->bank.x, -0.6, 0.6) * s * 0.6, t, tt, down, up, load;
    ang_t a = stroke(ph, amp * (1 - 0.18 * lean), slow, glide, 0.025 * life * s * (sin(2.1 * S->t) + sin(3.4 * S->t + 1))), f = ch->human ? HUMAN : BEAST, b;
    jt J;
    int i, m;
    a.fold += 0.10 * fmax(0, lean);
    if (ch->human) { a.flap = 0.24 + 0.66 * (a.flap - 0.10); a.hand = 0.14 + 0.86 * a.hand; }      /* (they grow on the back and stop short of his arms) */
    if (w->ready) { a.flap = 0.80; a.hand = 0.62; }
    f.flap += w->flap[0] + s * 0.5 * w->roll[0] + breath; f.sweep += 0.6 * w->sweep[0]; f.hand += 1.3 * w->flap[0] + s * 0.4 * w->roll[0];
    /* on the way from folded to spread the hand opens last, and closes first */
    t = w->open; tt = soft(0, 1, t); b.flap = lerp(f.flap, a.flap, tt); b.hand = lerp(f.hand, a.hand, tt); b.sweep = lerp(f.sweep, a.sweep, tt); b.twist = lerp(f.twist, a.twist, tt); b.bend = lerp(f.bend, a.bend, tt); b.fold = lerp(1, a.fold, soft(0.15, 1, t));
    J = joints_of(w, k ? -1 : 1, &b, &at[k], w->size); down = pow(fmax(0, sin(V3_PI * clamp(ph / DOWN, 0, 1))), 2); up = ph > DOWN ? sin(V3_PI * (ph - DOWN) / (1 - DOWN)) : 0; load = (glide * 0.55 + (1 - glide) * (down * 1.1 - 0.5 * up)) * t;
    lay(w, k ? -1 : 1, &J, &at[k], w->size, load + 0.10 * (1 - t), 0.16 * load, b.fold, w->p[k], w->nrm[k]);
    put(w->joints[k].arm[0], J.S); put(w->joints[k].arm[1], J.E); put(w->joints[k].arm[2], J.W); for (i = 0; i < w->n; i++) for (m = 0; m < 3; m++) put(w->joints[k].finger[i][m], J.f[i][m]);
    put(w->joints[k].up_arm, J.up_arm); put(w->joints[k].up_fore, J.up_fore); put(w->joints[k].up_hand, J.up_hand);
  }
  if (out) {
    out->kind = w->kind; out->fingers = w->n; out->corners = w->corners; out->indices = w->indices; out->open = w->open; out->index = w->index; out->color = w->color;
    for (k = 0; k < 2; k++) { out->joints[k] = w->joints[k]; out->p[k] = w->p[k]; out->n[k] = w->nrm[k]; }
  }
  return 1;
}

/* ------------------------------------------------------------------------------------------ the flight (js/wings.js: step) */
/* The measures of a flier of span b and wing area s, shown as if it were 'big' times that size: time runs as the square root of the size. */
static void measures(double span, double area, double big, double *beat, double *cruise, double *g) {
  double b = span * big, s = area * big * big, m = pow(b / 1.2, 2.8), v = sqrt(2 * m * G / (1.225 * s * 0.9));
  *beat = pow(m, 3.0 / 8) * sqrt(G) * pow(b, -23.0 / 24) * pow(s, -1.0 / 3) * pow(1.225, -3.0 / 8); *cruise = 1.25 * v / big; *g = G / big;
}
typedef struct { double span, area, big, r, vmax; } flier_t;
static void fly_on(cm_state *S, const flier_t *w, const cm_input *inp, double height, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, int *gait, double *fr) {
  wings_t *H = S->wings;
  double life = st->life, span = w->span, K_beat, K_cruise, K_g, top = w->vmax, vT, cruise, he, omT, acc, was, u, need, f, p0, tip, St, want, ground, high, vyT, Hh, heave, bT, nT, ch1, sh1;
#define A_ H->air
  measures(span, w->area, w->big, &K_beat, &K_cruise, &K_g);
  if (!A_.on) {
    int e;
    memset(&A_, 0, sizeof A_); A_.on = 1; A_.rng = rng_from(S->seed, 12345); A_.effort = 0.9; A_.amp = 0.7; A_.next = 5 + (int)floor(4 * rng_next(&A_.rng)); A_.k = 1; A_.a = 1; A_.slow = 1; S->phase = 0.2;
    for (e = 0; e < 3; e++) rng_next(&A_.rng);
  }
  S->t += dt; vT = clamp(inp->speed, 0, top); cruise = fmin(K_cruise, 0.75 * top);
  /* the course */
  he = inp->has_heading ? atan2(sin(inp->heading - S->h), cos(inp->heading - S->h)) : 0; omT = inp->has_heading ? clamp(1.6 * he, -1, 1) : 0.9 * clamp(inp->steer, -1, 1); S->om += (omT - S->om) * decay(1.8, dt); S->h += S->om * dt; S->h = atan2(sin(S->h), cos(S->h));
  acc = 1.6 * K_g * (0.6 + 0.4 * A_.effort); was = S->v; S->v += clamp(vT - S->v, -acc * dt, acc * dt); S->a += ((S->v - was) / dt - S->a) * decay(6, dt);
  /* how hard it has to work: most to hang still, least at its own pace, more again when it hurries or climbs */
  u = S->v / cruise; need = (u < 1 ? 0.34 + 0.66 * pow(1 - u, 1.6) : 0.34 + 0.22 * pow(u - 1, 2)) + clamp(1.2 * A_.vy / cruise, -0.3, 0.6) + clamp(0.5 * S->a / K_g, -0.15, 0.5); A_.effort += (clamp(need, 0.05, 1.25) - A_.effort) * decay(3, dt); A_.slow += (clamp(1 - u, 0, 1) - A_.slow) * decay(3, dt);
  /* some beats, then a glide, as those do who can: only when there is speed to spare */
  if (A_.rest > 0) { A_.rest -= dt; if (A_.effort > 0.62) A_.rest = 0; }
  A_.glide += ((A_.rest > 0 ? 1 : 0) - A_.glide) * decay(A_.rest > 0 ? 5 : 9, dt);
  f = K_beat * (0.80 + 0.32 * A_.effort) * A_.k; p0 = S->phase; S->phase = A_.rest > 0 && (p0 < 0.12 || p0 > 0.97) ? p0 : frac(p0 + f * dt);
  if (S->phase < p0) {      /* the top: another beat begins */
    A_.beats++; A_.drift[0] = 0.85 * A_.drift[0] + 0.55 * (2 * rng_next(&A_.rng) - 1); A_.k = 1 + 0.05 * life * A_.drift[0]; A_.a = 1 + 0.10 * life * (2 * rng_next(&A_.rng) - 1); A_.drift[1] = 0.8 * A_.drift[1] + 0.6 * (2 * rng_next(&A_.rng) - 1);
    if (life > 0 && A_.beats >= A_.next && A_.effort < 0.55 && vT > 0.4 * cruise) { A_.rest = (0.9 + 1.4 * rng_next(&A_.rng)) / sqrt(K_beat); A_.beats = 0; A_.next = 4 + (int)floor(5 * rng_next(&A_.rng)); }
    else say(S, CM_EV_BEAT, vec(S->px, S->y != 0 ? S->y : 1, S->pz), A_.amp * f * span, DOWN / f);
  }
  /* how far the wings go: so that the tips draw their wave at a Strouhal number of about 0.3; more, the slower it flies */
  tip = 0.45 * span; St = 0.3 * S->v / (f * 2 * tip); want = clamp(fmax(St, lerp(0.52, 0.95, soft(0.35, 1.0, A_.effort))), 0.35, 1.0); A_.amp += (want * A_.a - A_.amp) * decay(3, dt);
  /* the height: over the ground by as much as it was given, a little restless */
  ground = terrain(S->px, S->pz, user); high = ground + w->r + height + 0 + 0.028 * span * life * (sin(0.43 * S->t + S->seed) + 0.6 * sin(0.27 * S->t + 2.0 * S->seed));
  if (!A_.has_y) { A_.y = high; A_.has_y = 1; }
  vyT = clamp(1.4 * (high - A_.y), -0.5 * cruise, 0.45 * cruise) - 0.10 * cruise * A_.glide; A_.vy += (vyT - A_.vy) * decay(2.2, dt); A_.y = fmax(A_.y + A_.vy * dt, ground + 0.75 * w->r);
  /* the body hangs from a lift that comes and goes: lowest in the middle of the way down */
  Hh = 0.85 * K_g / pow(V3_TAU * f, 2) * clamp(A_.effort + 0.3, 0, 1.2) * (1 - A_.glide); heave = -Hh * cos(V3_TAU * (S->phase - 0.5 * DOWN));
  if (inp->has_hit) { double hc0 = cos(S->h), hs0 = sin(S->h); A_.roll[1] += 1.6 * (inp->hit[2] * hc0 - inp->hit[0] * hs0) / sqrt(w->big); A_.push[0] += 0.5 * inp->hit[0]; A_.push[1] += 0.5 * inp->hit[2]; A_.effort = 1.2; A_.rest = 0; say(S, CM_EV_HIT, vec(S->px, S->y, S->pz), 0, 0); }
  A_.push[0] *= exp(-1.8 * dt); A_.push[1] *= exp(-1.8 * dt); A_.roll[1] += (-14 * A_.roll[0] - 3.4 * A_.roll[1]) * dt; A_.roll[0] += A_.roll[1] * dt;
  /* it leans into a turn, rears up when it hangs still, dips its nose to gather speed */
  bT = clamp(atan(S->v * S->om / K_g), -0.75, 0.75) + 0.03 * life * A_.drift[1] + clamp(A_.roll[0], -0.9, 0.9); A_.bank += (bT - A_.bank) * decay(3.2, dt); nT = 0.02 + 0.50 * soft(0.25, 1, A_.slow) + clamp(0.8 * A_.vy / fmax(S->v, 0.5 * cruise), -0.35, 0.35) - clamp(0.22 * S->a / K_g, -0.25, 0.2); A_.nod += (nT - A_.nod) * decay(2.4, dt);
  ch1 = cos(S->h); sh1 = sin(S->h); S->px += (S->v * ch1 + A_.push[0]) * dt; S->pz += (S->v * sh1 + A_.push[1]) * dt; S->x += S->v * dt; S->y = S->last_y = A_.y + heave; S->standing = S->v < 0.05;
  *gait = A_.glide > 0.6 ? CM_GAIT_GLIDING : S->v < 0.12 * cruise ? CM_GAIT_HANGING : CM_GAIT_FLYING; *fr = f;
}

/* ------------------------------------------------------------------------------------------ a person in the air */
static void unit_in(double a[3]) { put(a, unit(V(a))); }
/* between two poses a bone is a little short: the knees and elbows are put where they belong */
static v3 ik_mid(v3 a, v3 b, double l1, double l2, v3 pole) { double r[3], t[3], p[3], m[3], e[3]; put(r, a); put(t, b); put(p, pole); cm_ik2(r, t, l1, l2, p, m, e); return V(m); }
static void half_way(const cm_pose *a, const cm_pose *b, double t, const cm_character *ch, cm_pose *o) {
  int i;
  cm_blend_pose(a, b, t, o); unit_in(o->u); unit_in(o->cu); unit_in(o->hu); unit_in(o->f); unit_in(o->side); unit_in(o->gaze); unit_in(o->look); unit_in(o->hside);
  for (i = 0; i < 2; i++) { cm_leg_pose *l = &o->base.leg[i]; v3 h = V(l->hip), k = V(l->ankle); put(l->knee, ik_mid(h, k, ch->leg[i].upper, ch->leg[i].lower, sub(V(l->knee), mix(h, k, 0.5)))); }
  for (i = 0; i < 2; i++) { cm_arm_pose *r = &o->arm[i]; v3 h = V(r->shoulder), k = V(r->hand); put(r->elbow, ik_mid(h, k, ch->arm_upper, ch->arm_lower, sub(V(r->elbow), mix(h, k, 0.5)))); }
}
int cm_take_off(cm_state *S, const cm_character *ch) {
  wings_t *w = S->wings;
  if (!w || !w->kind || !ch->human || S->mode != CM_MODE_GROUND || S->jump.stage != CM_JUMP_NONE || w->has_up) return 0;
  w->has_up = 1; w->up = 0; w->has_want = 1; w->want = 1; w->ready = 1;
  return 1;
}
int cm_land(cm_state *S) { if (S->mode != CM_MODE_SOAR || !S->wings || S->wings->soar.down) return 0; S->wings->soar.down = 1; return 1; }
/* what is slung or holstered goes with the chest */
static void chest_ways(const cm_pose *p, v3 c[3]) { v3 cu = unit(V(p->has_ways ? p->cu : p->u)), cs = unit(off(V(p->side), cu)); c[0] = cross(cu, cs); c[1] = cu; c[2] = cs; }
#define EACH_PLACE(w, DO) do { DO((w)->o); DO((w)->muzzle); DO((w)->body); DO((w)->grip); DO((w)->grip_low); if ((w)->has_fore) DO((w)->fore); DO((w)->mag_a); DO((w)->mag_b); } while (0)
static void worn_by(const cm_pose *p, wings_t *w) {
  v3 c[3], o = V(p->chest);
  int k;
  chest_ways(p, c); w->soar.n_worn = p->n_props;
  for (k = 0; k < p->n_props; k++) {
    cm_prop_pose *q = &w->soar.worn[k];
    *q = p->prop[k];
#define IN(f) do { v3 v_ = sub(V(f), o); put(f, vec(dot(v_, c[0]), dot(v_, c[1]), dot(v_, c[2]))); } while (0)
    EACH_PLACE(q, IN);
#undef IN
#define IN(f) do { v3 v_ = V(f); put(f, vec(dot(v_, c[0]), dot(v_, c[1]), dot(v_, c[2]))); } while (0)
    IN(q->dir); IN(q->up);
#undef IN
  }
}
static void worn_on(const wings_t *w, cm_pose *p) {
  v3 c[3], o = V(p->chest);
  int k;
  chest_ways(p, c); p->n_props = w->soar.n_worn;
  for (k = 0; k < w->soar.n_worn; k++) {
    cm_prop_pose *q = &p->prop[k];
    *q = w->soar.worn[k];
#define ON(f) add(add(mul(c[0], (f)[0]), mul(c[1], (f)[1])), mul(c[2], (f)[2]))
#define OUT(f) put(f, add(o, ON(f)))
    EACH_PLACE(q, OUT);
#undef OUT
    put(q->dir, ON(q->dir)); put(q->up, ON(q->up));
#undef ON
  }
}
/* on the ground, before he leaves it: down on his haunches, wings up. 1: he is in the air now */
int cm_soar_before(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, cm_input *o) {
  wings_t *w = S->wings;
  double k = sqrt(ch->L / 0.92);
  (void)st; *o = *inp;
  if (!w->has_up) return 0;
  w->up += dt; o->crouch = w->up < 0.42 * k ? 0.75 : 0; o->jump = 0; o->take = 0; o->punch = 0; o->speed = fmin(o->speed, S->v + 0.02);
  if (!(w->up > 0.50 * k && S->mode == CM_MODE_GROUND)) return 0;
  w->has_up = 0; w->ready = 0; w->has_want = 0; memset(&w->soar, 0, sizeof w->soar);
  w->from = *S; w->from.n_events = 0; w->from.falls = 0; w->from.wings = 0; w->from.eased = 0; memset(&w->from.last, 0, sizeof w->from.last); w->from.has_last = 0;
  worn_by(&S->last, w); w->soar.has_from = 1; w->soar.body = 1.2; w->soar.v0 = S->v; w->air.on = 0; S->mode = CM_MODE_SOAR; S->act = CM_ACT_NONE; S->carry = 0; S->jump.stage = CM_JUMP_NONE;
  say(S, CM_EV_JUMP, vec(0, 0, 0), 0, 0);
  return 1;
}
static v3 tilted(v3 fw, double e) { return vec(cos(e) * fw.x, sin(e), cos(e) * fw.z); }
static v3 rolled(v3 v, v3 n, double cb, double sb) { double d = dot(n, v) * (1 - cb); v3 c = cross(n, v); return vec(v.x * cb + c.x * sb + n.x * d, v.y * cb + c.y * sb + n.y * d, v.z * cb + c.z * sb + n.z * d); }
void cm_soar_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt) {
  wings_t *w = S->wings;
  double g = ch->L / 0.92, y0 = S->y, hc, hs, cruise, el, ob = 3.2, beat, e1, e2, cb, sb, flat, touch, life = st->life, f = 1, height;
  flier_t fl;
  cm_input o = *inp;
  cm_pose p;
  int i, first = !w->air.on, gait = 0;
  v3 fw, rt0, roll, cu, sd, hu, cf, hf, u, root, chest, gz, nk;
#undef A_
#define A_ w->air
#define Q_ w->soar
  fl.span = w->span; fl.area = 0.33 * w->span * w->span * 0.52; fl.big = w->big; fl.r = 1.02 * ch->L; fl.vmax = 1.7 * w->span; Q_.t += dt;
  height = Q_.down ? -0.30 * ch->L : (inp->has_height ? inp->height : 0) + 0.45 * ch->L; if (Q_.down) o.speed = fmin(inp->speed, 1.0 * g);
  fly_on(S, &fl, &o, height, st, terrain, user, dt, &gait, &f);
  if (first) { S->phase = 0.02; A_.y = y0; A_.has_y = 1; A_.vy = 2.4 * g; A_.effort = 1.2; A_.amp = 1.0; S->v = Q_.v0; S->y = y0; }
  hc = cos(S->h); hs = sin(S->h); fw = vec(hc, 0, hs); rt0 = vec(-hs, 0, hc);
  if (Q_.down) { A_.rest = 0; A_.effort = fmax(A_.effort, 0.95); }
  /* how upright he is: the slower the more; coming down he rears up against the air */
  cruise = 0.45 * fl.vmax; el = lerp(1.18, 0.10, soft(0.05, 1, S->v / cruise)) + (Q_.down ? 0.25 : 0) + clamp(0.10 * A_.vy, -0.15, 0.25) - clamp(0.05 * S->a, -0.15, 0.15); el = clamp(el, -0.2, 1.5); Q_.vb += (ob * ob * (el - Q_.body) - 2 * ob * Q_.vb) * dt; Q_.body += Q_.vb * dt;
  beat = sin(V3_TAU * (S->phase - 0.10)) * (1 - A_.glide) * A_.amp; e1 = Q_.body + 0.07 * beat; e2 = Q_.body - 0.10 + 0.10 * sin(V3_TAU * (S->phase - 0.27)) * (1 - A_.glide) * A_.amp - 0.10 * soft(0.7, 0.2, Q_.body); cb = cos(A_.bank); sb = sin(A_.bank);
  roll = tilted(fw, Q_.body * 0.5); cu = unit(rolled(tilted(fw, e1), roll, cb, sb)); sd = unit(rolled(rt0, roll, cb, sb)); hu = unit(rolled(tilted(fw, e2), roll, cb, sb)); cf = cross(cu, sd); hf = cross(hu, sd); u = unit(mix(hu, cu, 0.5)); root = vec(S->px, S->y, S->pz); chest = mad(root, u, ch->torso_len);
  /* the head looks where he goes */
  gz = fw;
  if (inp->has_look || inp->has_aim) { v3 to = inp->has_look ? V(inp->look) : vec(inp->aim[0], inp->aim[1], inp->has_aim > 2 ? inp->aim[2] : S->pz), dl = sub(to, chest); if (dot(dl, fw) > 0) gz = unit(dl); }
  gz = unit(add(add(gz, mul(UP, -0.10 + 0.05 * sin(0.7 * S->t))), mul(rt0, clamp(0.5 * S->om, -0.4, 0.4) + 0.08 * life * sin(0.41 * S->t + S->seed)))); nk = unit(add(mul(cu, 0.75), mul(UP, 0.55)));
  memset(&p, 0, sizeof p); p.kind = ch->kind; p.body = CM_BODY_BIPED; p.base.heading = S->h; p.base.legs = 2; put(p.base.root, root); put(p.chest, chest); put(p.u, u); put(p.cu, cu); put(p.hu, hu); p.has_ways = 1; put(p.f, cf); put(p.side, sd); put(p.head, mad(chest, nk, ch->torso_neck + ch->torso_head_r * 0.75));
  put(p.gaze, gz); put(p.look, gz); put(p.hside, unit(off(sd, gz))); p.has_look = 1; p.down = 1; p.rising = 0.35; p.soaring = 1; p.has_across = 1;
  /* the legs trail: they hang by their weight when he is slow and stretch out behind him when he is fast, one a little more bent than the other, and answer each beat late */
  flat = 1 - soft(0.2, 1.1, Q_.body); touch = Q_.down ? soft(1.0, 0.15, (S->y - terrain(S->px, S->pz, user) - ch->L) / g) : 0;
  for (i = 0; i < 2; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    const cm_foot *F = &ld->foot;
    double s = i ? -1 : 1, *q = Q_.leg[i], own = 0.10 * sin(0.9 * S->t + 2.2 * i) * life, fq, bend, toe, aw, be;
    v3 hip, down, front, th, sh, kn, an, ff, fd, nn, ball, sho, wa, inw, el2, fo;
    fq = 0.10 + 0.24 * (1 - flat) * (i ? 1 : 0.55) - 0.16 * flat + 0.22 * sin(V3_TAU * (S->phase - 0.38 - 0.05 * i)) * (1 - A_.glide) * A_.amp * 0.5 + 0.03 * S->a + own * 0.5; q[1] += (60 * (fq - q[0]) - 9 * q[1]) * dt; q[0] += q[1] * dt;
    hip = add(mad(root, hu, ld->attach[1]), mul(sd, s * fabs(ld->attach[2]))); down = unit(mix(mul(hu, -1), vec(0, -1, 0), 0.55 * (1 - flat))); front = unit(off(hf, down)); th = unit(add(add(mul(down, cos(q[0])), mul(front, sin(q[0]))), mul(sd, s * 0.06)));
    bend = lerp(0.26 + 0.42 * (1 - flat) * (i ? 1 : 0.6) + 0.6 * fabs(q[0] - 0.1) + own, 0.35, touch); sh = unit(add(mul(th, cos(bend)), mul(unit(off(front, th)), -sin(bend)))); kn = mad(hip, th, ld->upper); an = mad(kn, sh, ld->lower);
    /* the feet are let hang, and turn up to meet the ground */
    toe = lerp(1.05, 0.25, touch); ff = unit(off(front, sh)); fd = unit(add(mul(ff, cos(toe)), mul(sh, sin(toe)))); nn = unit(cross(cross(fd, sh), fd)); if (dot(nn, sh) > 0) nn = mul(nn, -1);
    put(p.base.leg[i].hip, hip); put(p.base.leg[i].knee, kn); put(p.base.leg[i].ankle, an); put(p.base.leg[i].heel, mad(mad(an, fd, -F->hb), nn, -F->ah)); ball = mad(mad(an, fd, F->fb), nn, -F->ah); put(p.base.leg[i].ball, ball); put(p.base.leg[i].toe, mad(ball, fd, F->toe));
    p.base.leg[i].has_foot = 1; p.base.leg[i].side = i ? -1 : 1; put(p.across[i], sd);
    /* the arms: out for balance when he hangs, back along the body when he is fast */
    sho = add(mad(chest, cu, -0.04 * g), mul(sd, s * ch->torso_shoulder_w)); aw = 0.10 * sin(V3_TAU * (S->phase - 0.2)) * (1 - A_.glide); wa = unit(add(add(mul(cu, -1), mul(sd, s * lerp(0.62 + aw, 0.24, flat))), mul(cf, lerp(0.30, -0.10, flat) + 0.05 * own)));
    be = lerp(0.75, 0.22, flat) + 0.5 * aw; inw = unit(off(add(cf, mul(sd, -0.35 * s)), wa)); el2 = mad(sho, wa, ch->arm_upper); fo = unit(add(mul(wa, cos(be)), mul(inw, sin(be))));
    put(p.arm[i].shoulder, sho); put(p.arm[i].elbow, el2); put(p.arm[i].hand, mad(el2, fo, ch->arm_lower)); p.arm[i].side = i ? -1 : 1;
  }
  /* out of the crouch into the air, by way of both */
  if (Q_.has_from) {
    double t = soft(0, 0.42, Q_.t);
    if (t >= 1) Q_.has_from = 0;
    else {
      cm_input one;
      cm_pose c, h;
      memset(&one, 0, sizeof one); one.kit = S->kit; cm_step(&w->from, ch, &one, st, terrain, user, dt, &c); w->from.n_events = 0; c = w->from.last; ways_of_pose(&c);
      half_way(&c, &p, t, ch, &h); p = h; p.down = 1; p.rising = lerp(1, 0.35, t); p.soaring = 1; put(p.across[0], sd); put(p.across[1], sd);
    }
  }
  worn_on(w, &p);
  p.base.Fr = 0; p.base.stride = S->v / f; p.base.period = 1 / f; p.base.duty = DOWN; p.base.run = 0; p.base.v = S->v; p.base.turn = S->om;
  p.base.gait = A_.glide > 0.6 ? CM_GAIT_GLIDING : Q_.down ? CM_GAIT_COMING_DOWN : S->v < 0.1 * cruise ? CM_GAIT_HANGING : CM_GAIT_FLYING;
  S->last = p; S->has_last = 1;
  /* his feet are on the ground */
  if (Q_.down) {
    double low = 9;
    for (i = 0; i < 2; i++) low = fmin(low, p.base.leg[i].ankle[1] - terrain(p.base.leg[i].ankle[0], p.base.leg[i].ankle[2], user) - 0.08 * g);
    if (low < 0.02 * g) {
      double v = S->v;
      w->touch.on = 1; w->touch.p = p; ways_of_pose(&w->touch.p); w->ph = S->phase; cm_place(S, ch, terrain, user, S->px, S->pz, S->h); S->mode = CM_MODE_GROUND; S->v = fmin(v, 1.2 * ch->L / 0.92); S->standing = S->v < 0.05; A_.on = 0; memset(&Q_, 0, sizeof Q_); S->phase = 0;
      say(S, CM_EV_ALIGHT, vec(S->px, terrain(S->px, S->pz, user), S->pz), 1.2, 0); w->touch.t = 0; w->touch.at[0] = S->px; w->touch.at[1] = S->pz; w->has_want = 1; w->want = 1; w->has_hold = 1; w->hold = 0.25;
    }
  }
#undef Q_
#undef A_
}
/* and on the ground again: the knees take it up, the wings beat once more and close */
void cm_soar_after(cm_state *S, const cm_character *ch, double dt) {
  wings_t *w = S->wings;
  double t;
  cm_pose a, b, o;
  v3 d;
  int i;
  if (w->has_hold) { w->hold -= dt; if (w->hold <= 0) { w->has_hold = 0; w->has_want = 0; } }
  if (!w->touch.on) return;
  w->touch.t += dt; t = soft(0, 0.38, w->touch.t);
  if (t >= 1) { w->touch.on = 0; return; }
  /* the pose he came down with goes on at his pace and sinks into the ground's hold */
  d = vec(S->px - w->touch.at[0], 0, S->pz - w->touch.at[1]); a = w->touch.p; b = S->last;
#define GO(f) put(f, add(V(f), d))
  GO(a.base.root); GO(a.chest); GO(a.head);
  for (i = 0; i < 2; i++) { cm_leg_pose *l = &a.base.leg[i]; GO(l->hip); GO(l->knee); GO(l->ankle); GO(l->ball); GO(l->heel); GO(l->toe); GO(a.arm[i].shoulder); GO(a.arm[i].elbow); GO(a.arm[i].hand); }
#undef GO
  ways_of_pose(&b); half_way(&a, &b, t, ch, &o); o.down = 1; o.rising = t; o.has_grenade = 1; o.has_across = 1; memcpy(o.across[0], w->touch.p.side, sizeof o.across[0]); memcpy(o.across[1], w->touch.p.side, sizeof o.across[1]); S->last = o;
}
