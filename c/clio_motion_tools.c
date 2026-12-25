/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Work with tools: hammer, axe, pickaxe and shovel. js/tools.js in C; what it does and why is said there and in
   notes/life-and-models.md, 21. All a blow needs to be told is what is worked on and which way the tool goes into it: how far he bends his
   back and his knees for that, how the handle lies as it lands and where his hands are then follows from there, and the blow is laid
   backwards from that one place. */
#include "clio_motion_internal.h"
#include <math.h>
#include <string.h>

#define PI 3.14159265358979323846
#define BACK 0.30      /* how much of a bend the hips take back */
#define ARM 0.90       /* how far an arm goes as it is swung */
#define NECK 0.04      /* how far the shoulders are below the chest's point */

/* at: where on it the work is done (along it from its end, up); left: the hand that stays (from the end, m; less than nothing: it holds the work instead), far, near, high: the right hand as it
   lands, while it carries the head up, and at the top; carry: where it has it when it is only carried, hang: how the tool lies then; up, down, stay: seconds; arc: how far the arms go up, turn: how far
   the tool turns; rise: how far out the hands are at the top, fold: how much nearer on the way there; snap: how much of the hands' speed is left as it lands; out: how far it leans out to the side
   at the top; time: a shovelful (s); bite: how deep it goes in; tilt: how far the handle may be from square to its way, skew: what that costs; want: how far out the arms should be; bow, sink: how far back
   and knees go into it at least; top: knees and back at the top; most: the most he bends his knees; front, back, wide, fout: his feet; load: what is on it (kg) */
typedef struct { double at[2], left, far_, near_, high, carry, hang, up, down, stay, arc, turn, rise, fold, snap, out, time, bite, tilt, skew, want, bow, sink, top[2], most, front, back, wide, fout[2], load; } tool_def;
static const tool_def TOOLS[4] = {
  { { 0.315, -0.055 }, -1, 0.07, 0.07, 0.07, 0.07, -0.45, 0.32, 0.18, 0, 1.05, 1.95, 1, 0, 0.55, 0.55, 0, 0, 0.35, 0.35, 0.82, 0.16, 0.08, { 0.04, 0.02 }, 1.4, 0.10, 0.11, 0.02, { 0.05, 0.40 }, 0 },      /* hammer */
  { { 0.825, -0.115 }, 0.07, 0.21, 0.62, 0.34, 0.68, 0.10, 1.00, 0.36, 0.50, 1.95, 2.35, 0.80, 0.26, 0.30, 0, 0, 0.045, 0.60, 0.35, 0.84, 0.42, 0.28, { 0, -0.14 }, 0.8, 0.04, 0.05, 0.12, { 0.15, 0.15 }, 0 },      /* axe */
  { { 0.855, -0.29 }, 0.08, 0.24, 0.58, 0.36, 0.70, 0.08, 0.85, 0.36, 0.40, 1.65, 1.95, 0.82, 0.24, 0.30, 0, 0, 0.09, 0.95, 0.12, 0.84, 0.60, 0.30, { 0.08, 0.02 }, 0.7, 0.14, 0.16, 0.10, { 0.05, 0.35 }, 0 },      /* pickaxe */
  { { 1.22, 0 }, 0.44, 0.05, 0.05, 0, 0.62, -0.06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3.4, 0.17, 0.70, 0.2, 0.55, 0.55, 0.30, { 0.05, 0.06 }, 0.7, 0.24, 0.22, 0.07, { 0.10, 0.60 }, 3.2 }      /* shovel */
};
int cm_kit_tool(int kit) { return kit >= CM_KIT_HAMMER && kit <= CM_KIT_SHOVEL ? kit - CM_KIT_HAMMER + CM_PROP_HAMMER : -1; }
static const tool_def *tool_of(int prop) { return &TOOLS[prop - CM_PROP_HAMMER]; }

static void set3(double o[3], double x, double y, double z) { o[0] = x; o[1] = y; o[2] = z; }
static void copy3(double o[3], const double a[3]) { memcpy(o, a, 3 * sizeof(double)); }
static void add3(const double a[3], const double b[3], double o[3]) { set3(o, a[0] + b[0], a[1] + b[1], a[2] + b[2]); }
static void sub3(const double a[3], const double b[3], double o[3]) { set3(o, a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
static void mul3(const double a[3], double k, double o[3]) { set3(o, a[0] * k, a[1] * k, a[2] * k); }
static void mad3(const double a[3], const double b[3], double k, double o[3]) { set3(o, a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k); }
static double dot3(const double a[3], const double b[3]) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static double len3(const double a[3]) { return sqrt(dot3(a, a)); }
static void unit3(double a[3]) { double l = len3(a); if (l == 0) l = 1; set3(a, a[0] / l, a[1] / l, a[2] / l); }
static void cross3(const double a[3], const double b[3], double o[3]) { set3(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); }
static void lerp3(const double a[3], const double b[3], double t, double o[3]) { set3(o, cm_lerp(a[0], b[0], t), cm_lerp(a[1], b[1], t), cm_lerp(a[2], b[2], t)); }
static void square(double n[3], const double d[3]) { double q = -dot3(n, d); mad3(n, d, q, n); unit3(n); }      /* n made square to d, and one long */

typedef struct { double o[3], d[3], n[3]; } lie;
typedef struct { double x, g; } ground_at;      /* where he is along his own line, and how high the ground is there */
/* the middle between his shoulders with his knees bent by c and his back by th, in his own frame */
static void mid(ground_at S, const cm_character *ch, double c, double th, double m[3]) { double Ts = ch->torso_len - NECK; set3(m, S.x + Ts * sin(th) * (1 - BACK), S.g + ch->root_height * (1 - ch->crouch_drop * c) + Ts * cos(th), 0); }
/* the plane of a blow: into, which way the tool goes; e, the way from his hands to the work as far as it is square to that, a little upwards where that can be */
static void plane(ground_at S, const cm_character *ch, const tool_def *L, const double at[3], const double into[3], double e[3]) {
  double m[3], a[3], up[3] = { 0, 1, 0 };
  mid(S, ch, 0.1, 0.25, m); if (L->left < 0) m[2] += ch->torso_shoulder_w;
  sub3(at, m, a); mad3(a, into, -dot3(a, into), a); mad3(up, into, -dot3(up, into), up); mad3(a, up, 0.6, e); unit3(e);
}
/* how the tool lies as it lands */
static void landed(const tool_def *L, const double at[3], const double into[3], const double e[3], double dl, double deep, lie *w) {
  double c = cos(dl), s = sin(dl), p[3]; int i;
  for (i = 0; i < 3; i++) { w->d[i] = e[i] * c + into[i] * s; w->n[i] = e[i] * s - into[i] * c; }
  mad3(at, into, deep, p); mad3(p, w->d, -L->at[0], w->o); mad3(w->o, w->n, -L->at[1], w->o);
}
static void dug(const tool_def *L, const double at[3], const double into[3], double dl, double deep, lie *w) {      /* (its upper end is beside him and not before him: it points a little to the left) */
  double e[3], p[3]; int i;
  for (i = 0; i < 3; i++) e[i] = (i ? 0 : 1) - into[i] * into[0];
  unit3(e); for (i = 0; i < 3; i++) w->d[i] = into[i] * cos(dl) + e[i] * sin(dl) + (i == 2 ? -0.18 : 0);
  unit3(w->d); mad3(at, into, deep, p); mad3(p, w->d, -L->at[0], w->o);
  set3(w->n, -w->d[1] * w->d[0], w->d[0] * w->d[0] + w->d[2] * w->d[2], -w->d[1] * w->d[2]); unit3(w->n);
}
static double thick_of(const cm_character *ch) { return ch->bulk ? fmax(0, ch->bulk->front - 0.12) : 0; }
/* how far a hand is before him, at its height */
static double before(const cm_character *ch, const double h[3], const double m[3], double th) { double Ts = ch->torso_len - NECK, y = Ts * cos(th), q = cm_clamp((h[1] - m[1]) / y + 1, 0, 1); return h[0] - (m[0] - Ts * sin(th) * (1 - q)); }
typedef struct { double cost, c, th, dl; } way;
/* of all the ways to stand there and hit it the one that costs least: a bent back, bent knees, a handle that is not square to its way, arms that are too long or too short */
static way plan(ground_at S, const cm_character *ch, const tool_def *L, const double at[3], const double into[3], double deep) {
  double thick = thick_of(ch), Ra = ARM * (ch->arm_upper + ch->arm_lower), e[3], sw = ch->torso_shoulder_w;
  way best; int i, j, k, first = 1, two = L->left >= 0;
  best.cost = best.c = best.th = best.dl = 0; plane(S, ch, L, at, into, e);
  for (k = 0; k <= 7; k++) {
    double dl = L->tilt * k / 7, hr[3], hl[3];
    lie w;
    if (L->time > 0) dug(L, at, into, dl, deep, &w); else landed(L, at, into, e, dl, deep, &w);
    mad3(w.o, w.d, L->far_, hr); mad3(w.o, w.d, two ? L->left : 0, hl);
    for (i = 0; i <= 14; i++) for (j = 0; j <= 24; j++) {
      double c = 0.1 * i, th = 0.05 * j, m[3], s[3], r, q, cost;
      if (c > L->most || th < 0.2 * c) continue;
      mid(S, ch, c, th, m); set3(s, m[0], m[1], m[2] + sw); sub3(hr, s, s); r = len3(s); q = L->want * Ra; if (two) { set3(s, m[0], m[1], m[2] - sw); sub3(hl, s, s); q = len3(s); }
      cost = 40 * (fmax(r - Ra, 0) + fmax(q - Ra, 0)) + 4 * (fmax(L->want * Ra - r, 0) + fmax(L->want * Ra - q, 0)) + 20 * ((L->time > 0 ? 0 : fmax(0.20 + thick - before(ch, hr, m, th), 0)) + (two ? fmax(0.22 + thick - before(ch, hl, m, th), 0) : 0)) + c * (1 + 0.3 * c) + 0.6 * th * (1 + 0.8 * th) + 2.5 * fmax(L->bow - th, 0) + 2.5 * fmax(L->sink - c, 0) + L->skew * dl * (1 + dl);
      if (first || cost < best.cost) { first = 0; best.cost = cost; best.c = c; best.th = th; best.dl = dl; }
    }
  }
  return best;
}
static ground_at stands(const cm_state *S) { ground_at g; g.x = S->x; g.g = S->g_ref.x; return g; }
/* what is worked on, in his own frame */
static void local(const cm_bctx *B, const double at[3], const double into[3], double a[3], double i[3]) { double q[3]; add3(at, into, q); cm_to_l(&B->fr, q, i); cm_to_l(&B->fr, at, a); sub3(i, a, i); }
static cm_work_plan planned(const cm_state *S, const cm_character *ch, const cm_bctx *B, const tool_def *L, const double at[3], const double into[3], double deep) {
  cm_work_plan p; double a[3], i[3]; way w;
  local(B, at, into, a, i); unit3(i); w = plan(stands(S), ch, L, a, i, deep); copy3(p.at, at); copy3(p.into, into); p.deep = deep; p.c = w.c; p.th = w.th; p.dl = w.dl; return p;
}
static cm_work_plan mixed(const cm_work_plan *a, const cm_work_plan *b, double t) {
  cm_work_plan p; if (t >= 1) return *b;
  lerp3(a->at, b->at, t, p.at); lerp3(a->into, b->into, t, p.into); unit3(p.into); p.deep = cm_lerp(a->deep, b->deep, t); p.c = cm_lerp(a->c, b->c, t); p.th = cm_lerp(a->th, b->th, t); p.dl = cm_lerp(a->dl, b->dl, t); return p;
}
static void down_way(const tool_def *L, double o[3]) { if (L->time > 0) set3(o, 0.42, -0.9, 0); else set3(o, 0, -1, 0); }

double cm_work_from(const cm_character *ch, int kit, const double at[3], const double *into_, double deep, double heading, double ground, double out[3]) {
  const tool_def *L; ground_at S; double into[3], h = heading, flat, c, s, il[3], x, z, far_ = 0, cost = 0; int first = 1;
  if (cm_kit_tool(kit) < 0) return -1;
  L = tool_of(cm_kit_tool(kit)); S.x = 0; S.g = ground; if (into_) { copy3(into, into_); unit3(into); } else { down_way(L, into); unit3(into); }
  flat = sqrt(into[0] * into[0] + into[2] * into[2]); z = L->left < 0 ? ch->torso_shoulder_w : 0; if (deep < 0) deep = L->bite;
  if (flat > 0.5) h = L->left < 0 ? atan2(into[2], into[0]) : L->time > 0 ? h : atan2(into[0], -into[2]);
  c = cos(h); s = sin(h); if (L->time > 0) set3(il, sqrt(1 - into[1] * into[1]), into[1], 0); else set3(il, into[0] * c + into[2] * s, into[1], -into[0] * s + into[2] * c);
  for (x = 0.24; x <= 1.5; x += 0.02) { double p[3], q; set3(p, x, at[1], z); q = plan(S, ch, L, p, il, deep).cost + 0.5 * fabs(x - (L->bite > 0.05 ? 0.7 : 0.6)); if (first || q < cost - 1e-9) { first = 0; cost = q; far_ = x; } }
  out[0] = at[0] - far_ * c + z * s; out[1] = at[2] - far_ * s - z * c; out[2] = h; return far_;
}
int cm_work_spot(const cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int side, double at[3], double into[3], double to[3]) {
  const tool_def *L; int prop = cm_kit_tool(S->kit); double k = ch->L / 0.92, c = cos(S->h), s = sin(S->h), g = S->g_ref.x, dir[3], fd[3], o[3] = { 0, 0, 0 }, f[3], x, z, y;
  if (prop < 0) return 0;
  L = tool_of(prop); y = side ? (L->left < 0 ? 1.36 : 0.78) * k : prop == CM_PROP_HAMMER ? ch->root_height + ch->torso_len - NECK - ch->arm_upper - 0.30 * k : prop == CM_PROP_AXE ? 0.72 * k : 0;
  if (!side) down_way(L, dir); else if (L->left < 0) set3(dir, 1, 0, 0); else { set3(dir, 0, -0.45, -1); unit3(dir); }
  copy3(fd, dir); if (side && L->left >= 0) set3(fd, dir[2] * -1, dir[1], 0);
  o[1] = y; x = cm_work_from(ch, S->kit, o, fd, -1, 0, 0, f); z = L->left < 0 ? ch->torso_shoulder_w : 0;
  set3(at, S->px + x * c - z * s, 0, S->pz + x * s + z * c); set3(to, S->px + 0.35 * k * c - -1.9 * k * s, 0, S->pz + 0.35 * k * s + -1.9 * k * c);
  at[1] = y > 0 ? g + y : terrain(at[0], at[2], user); to[1] = terrain(to[0], to[2], user);
  set3(into, dir[0] * c - dir[2] * s, dir[1], dir[0] * s + dir[2] * c); unit3(into); return 1;
}

void cm_work_begin(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_bctx *B, double k) {
  int prop = cm_kit_tool(S->kit); const tool_def *L = tool_of(prop); const cm_held *D = cm_thing_of(ch, prop); cm_work *a = &S->work; double at[3], into[3], to[3], deep = L->bite; int has_to = 0, has_hold = 0; double hold[3] = { 0, 0, 0 };
  if (inp->work == 1) { cm_work_spot(S, ch, B->fr.fn, B->fr.user, 0, at, into, to); has_to = 1; unit3(into); }
  else {
    double c = cos(S->h), s = sin(S->h), dn[3];
    copy3(at, inp->work_at); down_way(L, dn); if (inp->work_has_into) { copy3(into, inp->work_into); unit3(into); } else set3(into, dn[0] * c, dn[1], dn[0] * s);
    if (inp->work_has_deep) deep = inp->work_deep;
    has_to = inp->work_has_to; if (has_to) copy3(to, inp->work_to); else set3(to, 0, 0, 0);
    has_hold = inp->work_has_hold; if (has_hold) copy3(hold, inp->work_hold);
  }
  memset(a, 0, sizeof *a); a->tool = prop; a->kit = S->kit; a->on = 1; a->amp = prop == CM_PROP_HAMMER ? 0.55 : 0.9; a->p0 = planned(S, ch, B, L, at, into, deep); a->p1 = a->p = a->p0;
  a->has_to = has_to; if (has_to) copy3(a->to, to); a->has_hold = has_hold; copy3(a->hold, hold); a->slow = pow(D->was > 0 ? D->mass / D->was : 1, 0.27) * k;
}
/* the three parts of a blow, for so many in a second */
static void secs(const cm_work *a, const tool_def *L, double rate, double T[3]) {
  double all, want;
  T[0] = L->up * a->slow; T[1] = L->down * a->slow; T[2] = L->stay * a->slow; all = T[0] + T[1] + T[2]; if (!(rate > 0)) return;
  want = cm_clamp(1 / rate, 0.22, 8); if (want >= all) { T[2] = T[2] + want - all; return; }
  T[2] = fmax(0, T[2] - (all - want)); all = T[0] + T[1] + T[2]; if (want < all) { double q = want / all; T[0] *= q; T[1] *= q; T[2] *= q; }
}
/* the next one goes where the work is now */
static void renew(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_bctx *B, const tool_def *L) {
  cm_work *a = &S->work; double i1[3], d1, q[3], r[3];
  a->p0 = a->p1; if (!a->on || inp->work != 2) return;
  if (inp->work_has_into) { copy3(i1, inp->work_into); unit3(i1); } else copy3(i1, a->p1.into);
  d1 = inp->work_has_deep ? inp->work_deep : L->bite; sub3(inp->work_at, a->p1.at, q); sub3(i1, a->p1.into, r);
  if (len3(q) + len3(r) + fabs(d1 - a->p1.deep) > 0.002) a->p1 = planned(S, ch, B, L, inp->work_at, i1, d1);
}

/* One shovelful: the right hand (3), how the shovel points (up; to the left is less than nothing), how it is turned about itself, knees, back, turn of the shoulders, by a line through these places */
#define KEYS 7
static void key(double K[KEYS][10], int m, double r[10]) { int q = ((m % KEYS) + KEYS) % KEYS; memcpy(r, K[q], 10 * sizeof(double)); r[0] += m < 0 ? -1 : m >= KEYS ? 1 : 0; }
static void scoop(const cm_state *S, const cm_character *ch, const cm_bctx *B, const cm_work *a, const tool_def *L, double o[9]) {
  double at[3], into[3], k = ch->L / 0.92, g[3], p, y0, hip = S->g_ref.x + ch->root_height, to[3], yt, c = a->p.c, th = a->p.th, X = S->x, up[3], x = a->x, k0[10], k1[10], k2[10], k3[10], H, t, t2, t3, K[KEYS][10]; int i = KEYS - 1, j; lie w;
  local(B, a->p.at, a->p.into, at, into); unit3(into); dug(L, at, into, a->p.dl, a->p.deep, &w); mad3(w.o, w.d, L->far_, g); p = asin(cm_clamp(w.d[1], -1, 1)); y0 = atan2(w.d[2], w.d[0]);
  if (a->has_to) cm_to_l(&B->fr, a->to, to); else set3(to, S->x + 0.35 * k, 0, -1.9 * k);
  yt = cm_clamp(atan2(to[2], to[0] - S->x), -1.9, 1.9); mad3(g, w.d, -0.20, up);
#define ROW(n, a0, a1, a2, a3, a4, a5, a6, a7, a8, a9) { double *q = K[n]; q[0] = a0; q[1] = a1; q[2] = a2; q[3] = a3; q[4] = a4; q[5] = a5; q[6] = a6; q[7] = a7; q[8] = a8; q[9] = a9; }
  ROW(0, 0, up[0], up[1], up[2], p, y0, 0, 0.75 * c, 0.80 * th, 0)
  ROW(1, 0.13, g[0], g[1], g[2], p, y0, 0, c, th, 0)
  ROW(2, 0.24, g[0] - 0.03 * k, g[1] - 0.14 * k, g[2], p + 0.34, y0, 0, c, th, 0)
  ROW(3, 0.44, X + 0.10 * k, hip + 0.06 * k, 0.24 * k, -0.50, 0.30 * yt, 0, 0.55 * c, 0.62 * th, 0.18 * yt)
  ROW(4, 0.60, X + 0.17 * k, hip + 0.12 * k, 0.22 * k, -0.26, 0.66 * yt, 0, 0.30 * c, 0.40 * th, 0.42 * yt)
  ROW(5, 0.70, X + 0.22 * k, hip + 0.10 * k, 0.18 * k, 0.12, 0.92 * yt, -0.15, 0.25 * c, 0.34 * th, 0.60 * yt)
  ROW(6, 0.78, X + 0.22 * k, hip + 0.10 * k, 0.17 * k, 0.20, 1.00 * yt, -0.75, 0.30 * c, 0.36 * th, 0.64 * yt)
#undef ROW
  while (i > 0 && x < K[i][0]) i--;
  key(K, i - 1, k0); key(K, i, k1); key(K, i + 1, k2); key(K, i + 2, k3); H = k2[0] - k1[0]; t = (x - k1[0]) / H; t2 = t * t; t3 = t2 * t;
  for (j = 1; j < 10; j++) {
    double m1 = (k2[j] - k0[j]) / (k2[0] - k0[0]), m2 = (k3[j] - k1[j]) / (k3[0] - k1[0]);
    if ((k2[j] - k1[j]) * (k1[j] - k0[j]) <= 0) m1 = 0;
    if ((k3[j] - k2[j]) * (k2[j] - k1[j]) <= 0) m2 = 0;
    o[j - 1] = (2 * t3 - 3 * t2 + 1) * k1[j] + (t3 - 2 * t2 + t) * H * m1 + (3 * t2 - 2 * t3) * k2[j] + (t3 - t2) * H * m2;
  }
}

int cm_work_tick(cm_state *S, const cm_character *ch, const cm_input *inp, double dt, const cm_bctx *B, double k, cm_tool_act *AC) {
  cm_work *a = &S->work; const tool_def *L = tool_of(a->tool);
  int ok = inp->work && S->standing && S->kit == a->kit && (inp->armed || ch->mount_civil) && S->jump.stage == CM_JUMP_NONE, i, blow = !(L->time > 0);
  double q, w, on, c, th, tw, hy, side = 0, lat = 0, sb = 0, sp, sl, wide, rate = inp->work == 2 ? inp->work_rate : 0;
  a->t += dt; if (!ok && a->on && (!S->standing || !(a->stage == 1 && a->x > 0.25) || !blow)) a->on = 0;
  a->w = cm_clamp(a->w + (a->on ? dt / (0.55 * k) : -dt / ((S->standing ? 0.55 : 0.28) * k)), 0, 1); if (!a->on && a->w <= 0) return 0;
  w = cm_smooth(0, 1, a->w); on = a->on ? 1 : 0;
  if (inp->work == 2) { if (inp->work_has_to) { a->has_to = 1; copy3(a->to, inp->work_to); } a->has_hold = inp->work_has_hold; if (a->has_hold) copy3(a->hold, inp->work_hold); }
  if (!blow) {
    static const struct { int kind; double at; } MARK[3] = { { CM_WORK_DIG, 0.13 }, { CM_WORK_LIFT, 0.42 }, { CM_WORK_THROW, 0.70 } };
    double T0 = rate > 0 ? cm_clamp(1 / rate, 1.6, 12) : L->time * a->slow, J[9];
    q = a->x; a->x += dt / T0; if (a->x >= 1) { a->x -= 1; a->n++; renew(S, ch, inp, B, L); }
    a->p = mixed(&a->p0, &a->p1, cm_smooth(0.80, 1, a->x)); if (a->x < 0.5) a->p = a->p1;
    for (i = 0; i < 3; i++) if (a->on && (q < MARK[i].at || q > a->x) && a->x >= MARK[i].at && a->x < MARK[i].at + 0.2 && a->w > 0.6) a->hit = MARK[i].kind;
    if (a->hit == CM_WORK_DIG) a->load = 1;
    scoop(S, ch, B, a, L, J); c = J[6]; th = J[7]; tw = J[8]; hy = -0.45 * tw; AC->lean += w * (th - 0.42 * c);
  } else {
    double T[3], ease, l0[3], il[3];
    secs(a, L, rate, T); a->x += (a->on ? a->n || a->w > 0.7 || a->x > 0 ? 1 : 0 : a->stage == 0 ? -1.3 : a->stage == 1 ? 1 : 0) * dt / T[a->stage]; a->x = fmax(a->x, 0);
    for (i = 0; i < 3 && a->x >= 1; i++) {
      double over = (a->x - 1) * T[a->stage];
      if (a->stage == 1) { a->n++; if (a->w > 0.6) a->hit = CM_WORK_HIT; a->stage = 2; } else if (a->stage == 0) { a->stage = 1; if (a->w > 0.6) a->hit = CM_WORK_SWING; } else a->stage = 0;
      if (a->stage == 2 && T[2] < 1e-6) a->stage = 0;
      if (a->stage == 0) { renew(S, ch, inp, B, L); a->amp = a->tool == CM_PROP_HAMMER ? cm_clamp(0.36 + 1.64 * (T[0] + T[1] - 0.25), 0.3, 1) : 1; }
      a->x = over / fmax(T[a->stage], 1e-6);
    }
    q = cm_clamp(a->x, 0, 1); ease = q * q * (3 - 2 * q);
    if (a->stage == 0) { a->sh = L->left < 0 ? sin(0.5 * PI * q) : q * q * q * (10 - 15 * q + 6 * q * q); a->st = L->left < 0 ? sin(0.5 * PI * fmin(1, 1.12 * q)) : cm_smooth(0, 0.96, q); sb = sl = cm_smooth(0.08, 1, q); sp = cm_smooth(0.15, 0.95, q); a->p = mixed(&a->p0, &a->p1, ease); }
    else if (a->stage == 1) { a->sh = 1 - ((1 - L->snap) * ease + L->snap * pow(q, 1.7)); a->st = 1 - pow(q, 2.5); sb = 1 - cm_smooth(0, 0.80, q); sp = 1 - cm_smooth(0, 0.62, q); sl = 1 - cm_smooth(0, 0.48, q); a->p = a->p1; }
    else { a->sh = a->st = sb = sp = sl = 0; a->p = a->p1; }
    local(B, a->p.at, a->p.into, l0, il); lat = L->left < 0 ? 0 : cm_clamp(-il[2], -1, 1); c = cm_lerp(a->p.c, L->top[0], sb * a->amp); th = cm_lerp(a->p.th, L->top[1] + 0.15 * fabs(lat), sl * a->amp);
    tw = cm_lerp(-0.18 * lat, L->left < 0 ? 0.22 : 0.85 * lat + 0.16, sb * a->amp); hy = cm_lerp(0.30 * lat + (L->left < 0 ? 0.06 : 0), L->left < 0 ? -0.10 : -0.62 * lat - 0.10, sp * a->amp); side = lat * cm_lerp(0.03, -0.06, sb);
    AC->lean += w * (th - 0.42 * c); if (L->left >= 0) S->act_rise = fmax(S->act_rise, 0.16 * w * sb * (1 - fabs(lat)));
  }
  S->act_crouch = fmax(S->act_crouch, w * c); S->act_back = w * BACK * (ch->torso_len - NECK) * sin(fmax(th, 0)); AC->tw += w * tw; AC->side += w * side; S->bl.hy += w * hy; S->bl.side = blow ? -0.05 * w * lat * cm_lerp(1, -1, sb) : 0;
  /* (a tree is felled with one foot well ahead, and his weight goes over from the right one to the left) */
  wide = fabs(lat); S->bl.f[0][0] = -on * (L->back + 0.10 * wide); S->bl.f[0][1] = on * L->wide; S->bl.f[1][0] = on * (L->front + 0.12 * wide); S->bl.f[1][1] = -on * L->wide; S->bl.fast = 1;
  AC->has_out = 1; AC->out[0] = on * cm_lerp(L->fout[1], 0.5, wide); AC->out[1] = on * L->fout[0]; S->bl.heel[0] = L->left < 0 ? 0 : 0.35 * w * wide * (1 - sb); S->bl.heel[1] = 0;
  return 1;
}

/* the tool at work, in his frame: where the right hand has it, its bearing, the hands along it. now: the middle between his shoulders as it is */
typedef struct { double g[3], d[3], n[3], h, left; } hold_t;
static void turned_in(const double q[3], const double e[3], const double up[3], const double v[3], double f, double o[3]) {
  double x = dot3(q, e), y = dot3(q, up), z = dot3(q, v), c = cos(f), s = sin(f); int i;
  for (i = 0; i < 3; i++) o[i] = e[i] * (x * c - y * s) + up[i] * (x * s + y * c) + v[i] * z;
}
static void working(const cm_state *S, const cm_character *ch, const cm_bctx *B, const cm_work *a, const double now[3], hold_t *H) {
  const tool_def *L = tool_of(a->tool); const cm_work_plan *p = &a->p; int i;
  if (L->time > 0) {
    double J[9], cp, sp, cy, sy, n1[3], r1[3];
    scoop(S, ch, B, a, L, J); cp = cos(J[3]); sp = sin(J[3]); cy = cos(J[4]); sy = sin(J[4]); set3(H->g, J[0], J[1], J[2]); set3(H->d, cp * cy, sp, cp * sy); set3(n1, -sp * cy, cp, -sp * sy); cross3(H->d, n1, r1);
    for (i = 0; i < 3; i++) H->n[i] = n1[i] * cos(J[5]) + r1[i] * sin(J[5]);
    H->h = L->far_; H->left = cm_lerp(L->left, L->left - 0.08, cm_smooth(0.44, 0.7, a->x) * (1 - cm_smooth(0.8, 1, a->x)));
  } else {
    double at[3], into[3], up[3], e[3], v[3], dl, ref = L->left < 0 ? L->far_ : L->left, m0[3], P0[3], Q[3], r[3], f1, f2, rho, P[3], q[3], sm; lie w;
    local(B, p->at, p->into, at, into); unit3(into); mul3(into, -1, up); plane(stands(S), ch, L, at, into, e); cross3(e, up, v);
    dl = p->dl + (a->stage == 2 && L->left >= 0 ? 0.09 * sin(2 * PI * a->x) * sin(PI * a->x) : 0); landed(L, at, into, e, dl, p->deep, &w); mid(stands(S), ch, p->c, p->th, m0); mad3(w.o, w.d, ref, P0);
    if (L->left < 0) mad3(P0, e, -0.95 * ch->arm_lower, Q); else copy3(Q, m0);
    sub3(P0, Q, r); f1 = L->arc * a->amp * a->sh; f2 = L->turn * a->amp * a->st; rho = cm_lerp(1, L->rise, a->sh) * (a->stage == 0 ? 1 - L->fold * sin(PI * cm_clamp(a->x, 0, 1)) : 1);
    turned_in(r, e, up, v, f1, q); sm = cm_smooth(0, 0.35, a->sh); for (i = 0; i < 3; i++) P[i] = Q[i] + q[i] * rho + (now[i] - m0[i]) * sm;
    turned_in(w.d, e, up, v, f2, H->d); turned_in(w.n, e, up, v, f2, H->n);
    H->h = a->stage == 0 ? cm_lerp(cm_lerp(L->far_, L->near_, cm_smooth(0.02, 0.42, a->x)), L->high, cm_smooth(0.45, 1, a->x)) : a->stage == 1 ? cm_lerp(L->high, L->far_, cm_smooth(0.05, 0.85, a->x)) : L->far_;
    if (L->out > 0) { mad3(P, v, 0.12 * L->out * a->amp * a->sh, P); mad3(H->d, v, L->out * a->amp * a->st, H->d); unit3(H->d); square(H->n, H->d); }
    mad3(P, H->d, H->h - ref, H->g); H->left = L->left;
  }
}
/* From one bearing to another as w goes from 0 to 1, and back: it turns from however it lies just then (m), by as much as is left to do in the time that is left; so it does not
   matter that the two move meanwhile, or lie the opposite way round, where there is no telling which way is the shorter */
static void over(cm_lies *m, double w, const double d0[3], const double n0[3], const double d1[3], const double n1[3]) {
  double d[3], n[3];
  if (w <= 0) { copy3(d, d0); copy3(n, n0); w = 0; } else if (w >= 1) { copy3(d, d1); copy3(n, n1); w = 1; }
  else if (!m->on) cm_turn_to(d0, n0, d1, n1, w, d, n);
  else if (w >= m->w) cm_turn_to(m->d, m->n, d1, n1, (w - m->w) / (1 - m->w), d, n);
  else cm_turn_to(m->d, m->n, d0, n0, 1 - w / m->w, d, n);
  m->on = 1; m->w = w; copy3(m->d, d); copy3(m->n, n);
}
/* what the work does, for whoever listens */
static void told(cm_state *S, const cm_character *ch, const cm_bctx *B, cm_work *a, const tool_def *L, const cm_prop_pose *W, double dt) {
  double p[3], pt[3], l = len3(a->vel); int i;
  for (i = 0; i < 3; i++) p[i] = W->o[i] + W->dir[i] * L->at[0] + W->up[i] * L->at[1];
  cm_to_w(&B->fr, p, pt);
  if (a->hit) {
    cm_event e; memset(&e, 0, sizeof e); e.type = CM_EV_WORK; e.leg = -1; e.gun = a->tool; e.kind = a->hit; e.hand = a->n; e.speed = l;
    copy3(e.pos, a->hit == CM_WORK_HIT || a->hit == CM_WORK_DIG ? a->p.at : pt); e.hard = a->hit == CM_WORK_LIFT || a->hit == CM_WORK_THROW ? L->load : cm_thing_of(ch, a->tool)->mass;
    if (a->hit == CM_WORK_HIT) { copy3(e.vel, a->p.into); unit3(e.vel); } else if (l > 1e-6) mul3(a->vel, 1 / l, e.vel); else set3(e.vel, 0, -1, 0);
    e.x = e.vel[0]; e.y = e.vel[1]; e.z = e.vel[2]; e.way = a->has_to;
    if (a->hit == CM_WORK_THROW) {
      double q[3], to[3];
      mad3(W->o, W->dir, L->at[0] - 0.13, q); cm_to_w(&B->fr, q, e.pos); if (a->has_to) copy3(to, a->to); else { set3(q, S->x + 0.35, S->g_ref.x, -1.9); cm_to_w(&B->fr, q, to); }
      cm_lob(e.pos, to, 6, e.vel); copy3(e.point, to); e.last = (e.vel[1] + sqrt(fmax(0, e.vel[1] * e.vel[1] + 19.62 * (e.pos[1] - (a->has_to ? a->to[1] : S->g_ref.x))))) / 9.81; a->load = 0;
    }
    cm_event_push(S, &e); a->hit = 0;
  }
  if (a->has_prev) { sub3(pt, a->prev, a->vel); mul3(a->vel, 1 / dt, a->vel); } else set3(a->vel, 0, 0, 0);
  a->has_prev = 1; copy3(a->prev, pt);
}
void cm_tool_held(cm_state *S, const cm_character *ch, const cm_tool_body *X, const cm_bctx *B, const cm_prop_pose *stow, double e, double dt, cm_tool_hold *O) {
  int prop = cm_kit_tool(S->kit), i; const tool_def *L = tool_of(prop); const cm_held *D = cm_thing_of(ch, prop); cm_work *a = S->act == CM_ACT_WORK && S->work.tool == prop ? &S->work : 0;
  double k = ch->L / 0.92, Ra = 0.965 * (ch->arm_upper + ch->arm_lower), thick = thick_of(ch), w = a ? cm_smooth(0, 1, a->w) : 0, pt = L->hang + 0.9 * (X->free_[0] - X->sh[0][0]), g[3], d[3], n[3], h = L->carry, left = -1, two = 0, o[3];
  memset(O, 0, sizeof *O); copy3(g, X->free_); set3(d, cos(pt), sin(pt), -0.10); unit3(d); set3(n, -sin(pt), cos(pt), 0); square(n, d);      /* carried: it hangs from the hand and goes with it */
  S->tool_up += ((X->over ? 1 : 0) - S->tool_up) * (1 - exp(-6 / k * dt));
  if (prop != CM_PROP_HAMMER && S->tool_up > 0.001) {      /* or lies on the shoulder, and the hand holds its end down */
    double s = cm_smooth(0, 1, S->tool_up), c[3], g2[3], d2[3], n2[3], d3[3], n3[3], top = 0.075 + (ch->bulk ? 0.05 : 0);
    for (i = 0; i < 3; i++) { c[i] = X->sh[0][i] + X->u[i] * top + X->side[i] * -0.03; g2[i] = X->sh[0][i] + X->f[i] * (0.25 * k + thick) + X->u[i] * (-0.15 * k) + X->side[i] * -0.03; n2[i] = prop == CM_PROP_SHOVEL ? -X->u[i] : -X->side[i] + X->u[i] * 0.25; }
    sub3(c, g2, d2); unit3(d2); square(n2, d2); cm_turn_to(d, n, d2, n2, s, d3, n3); lerp3(g, g2, s, g); mad3(g, X->f, 0.12 * sin(PI * s), g); copy3(d, d3); copy3(n, n3); h = cm_lerp(h, prop == CM_PROP_SHOVEL ? 0.36 : 0.22, s);
  }
  if (a) {
    double now[3]; hold_t p;
    add3(X->sh[0], X->sh[1], now); mul3(now, 0.5, now); working(S, ch, B, a, now, &p);
    over(&a->lies, w, d, n, p.d, p.n); lerp3(g, p.g, w, g); if (w < 1) mad3(g, X->f, 0.10 * sin(PI * w), g);
    copy3(d, a->lies.d); copy3(n, a->lies.n); h = cm_lerp(h, p.h, w); left = p.left; two = left < 0 ? 0 : cm_smooth(0.35, 0.95, a->w);
    if (left >= 0 && !(L->time > 0)) {
      /* the end of the handle goes past his belly, not through it; the hand that slides takes hold nearer where it does not reach as far as it would */
      double e1[3], a1, a2, a3, o1[3], v1[3], b1, c1, q1, m1, x1;
      mad3(g, d, -h, e1); sub3(e1, X->chest, e1); a1 = dot3(e1, X->u); a2 = 0.135 * k + thick - dot3(e1, X->f); a3 = w * (1 - cm_smooth(0.0, 0.25, a1)); if (a2 > -0.05) mad3(g, X->f, a3 * (a2 > 0.05 ? a2 : 5 * (a2 + 0.05) * (a2 + 0.05)), g);
      mad3(g, d, -h, o1); sub3(o1, X->sh[0], v1); b1 = dot3(v1, d); c1 = dot3(v1, v1) - 0.86 * Ra * Ra; q1 = b1 * b1 - c1; m1 = fmax(sqrt(fmax(q1, 0) + 0.0225) - 0.15 - b1, left + 0.12); x1 = h - m1;
      if (x1 > -0.04) { h -= w * (x1 > 0.04 ? x1 : 6.25 * (x1 + 0.04) * (x1 + 0.04)); mad3(o1, d, h, g); }
    }
    /* no further from either shoulder than the arm is long: the whole of it comes nearer, gently */
    for (i = 0; i < 8; i++) {
      int s1 = i & 1; double hold = s1 ? two : cm_smooth(0, 0.4, a->w), q[3], r[3], l, l0 = 0.93 * Ra, l1 = 0.07 * Ra;
      if (s1 && left < 0) continue;
      mad3(g, d, s1 ? left - h : 0, q); sub3(q, X->sh[s1], r); l = len3(r); if (l > l0) mad3(g, r, -hold * (l - l0 - l1 * (1 - exp((l0 - l) / l1))) / l, g);
    }
  }
  e = cm_clamp(e / 0.96, 0, 1);
  if (e < 1) { double q[3]; over(&S->tool_lies, e, stow->dir, stow->up, d, n); mad3(stow->o, stow->dir, h, q); lerp3(q, g, e, g); copy3(d, S->tool_lies.d); copy3(n, S->tool_lies.n); } else S->tool_lies.on = 0;
  mad3(g, d, -h, o); cm_prop_along(prop, D, o, d, n, &O->w); copy3(O->w.grip, g); O->w.has_fore = left >= 0; if (left >= 0) mad3(o, d, left, O->w.fore); O->w.load = a && L->time > 0 && a->load ? 1 : 0;
  if (a) told(S, ch, B, a, L, &O->w, dt);
  O->two = two; O->k = w;
  if (L->left < 0 && a) {      /* (his left hand on the work, a hand's breadth from the nail) */
    double q[3];
    if (a->has_hold) copy3(q, a->hold); else { double r[3]; const double *in = a->p.into; set3(r, -sin(S->h), 0, cos(S->h)); square(r, in); for (i = 0; i < 3; i++) q[i] = a->p.at[i] + r[i] * -0.13 + in[i] * -0.02; }
    O->has_left = 1; cm_to_l(&B->fr, q, O->left); O->left_k = w;
  }
}
