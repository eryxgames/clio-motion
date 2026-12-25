/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Stage 2: the ground step. A port of stepGround in js/core.js, kept statement for statement so that it gives
   the same numbers; checked against the replays in spec/ground/. */
#include "clio_motion_internal.h"
#include <math.h>
#include <string.h>

#define TAU 6.283185307179586
#define PI 3.141592653589793
#define G CM_G
#define FALL 0.5        /* a drop deeper than this part of a leg is fallen down, not stepped */
#define CLEAR 0.15      /* a face higher than this part of a leg is not cleared */
#define TIPTOE 0.6

const cm_style CM_STYLE = { 1.0, 1.0, 1.0, 1.0, 1.0, 0.3, 0.0, 0.0, 1.0, 0.0, 0.0 };

static double slope_at(const cm_frame *f, double x, double w) {
  double a = cm_ter(f, x + w, 0), b = cm_ter(f, x - w, 0), d = a - b;     /* across the edge of a step there is no slope: the foot is flat on one side of it */
  return fabs(d) > 2 * w || (fabs(d) > 0.25 * w && fabs(cm_ter(f, x, 0) - 0.5 * (a + b)) > 0.45 * fabs(d)) ? 0 : cm_clamp(atan2(d, 2 * w), -0.45, 0.45);
}
void cm_settle(cm_spring *s, double omega, double dt) { double x = exp(-omega * dt), c = s->v + omega * s->x; s->x = (s->x + c * dt) * x; s->v = c * x - omega * s->x; }
/* how far the toes are up (radians; 0 if they are not), and in the air (w) coming on by degrees, so that the foot is not jerked up by the heel */
/* a foot on the ground that its leg cannot quite reach: the heel comes up round the ball, until the ankle is R from the hip or as far as it
   goes (0.5 radians). The ball and the toes stay where they stand */
static void heel_give(double an[3], double heel[3], const double b[3], const double hip[3], double R) {
  double fx = b[0] - an[0], fz = b[2] - an[2], fl = sqrt(fx * fx + fz * fz), gx, gy, gz, ax, ay, hx, ra, rh, phi, t, c, s;
  int k;
  if (fl < 1e-6) return;
  fx /= fl; fz /= fl;
  gx = hip[0] - b[0]; gy = hip[1] - b[1]; gz = hip[2] - b[2]; ax = -fl; ay = an[1] - b[1]; hx = gx * fx + gz * fz;
  ra = sqrt(ax * ax + ay * ay); rh = sqrt(hx * hx + gy * gy); phi = atan2(ay * hx - ax * gy, ax * hx + ay * gy);
  if (phi <= 0 || rh < 1e-6) return;
  t = fmin(phi - acos(cm_clamp((ra * ra + gx * gx + gy * gy + gz * gz - R * R) / (2 * ra * rh), -1, 1)), 0.5);
  if (t <= 0) return;
  c = cos(t); s = sin(t);
  for (k = 0; k < 2; k++) {
    double *p = k ? heel : an, u = (p[0] - b[0]) * fx + (p[2] - b[2]) * fz, v = p[1] - b[1], w = u * c + v * s;
    p[0] += (w - u) * fx; p[1] = b[1] + v * c - u * s; p[2] += (w - u) * fz;
  }
}
double cm_heel_down(double a, double w) { return a >= w ? fmax(a, 0) : a <= -w ? 0 : (a + w) * (a + w) / (4 * w); }

/* ---- manners (js/core.js, 'manners'): how somebody goes about walking */
const cm_manner CM_PLAIN = { 1, 1, 1, 1, 0.5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0 };
static const cm_manner MANNERS[4] = {
  { 1.03, 0.88, 0.88, 1.1, -0.30, 1.0, 0.95, 1.30, 1.6, 1.0, 1.0, 0.10, 0.05, 0, 0, 0.2 },
  { 0.97, 1.65, 1.35, 1.5, 0.85, 1.2, 1.12, 0.80, 0.7, 0.95, 1.0, -0.03, 0.02, -0.01, 0, 0 },
  { 1.06, 0.72, 0.88, 1.35, -0.75, 1.35, 0.95, 1.60, 2.2, 0.95, 0.5, 0.24, 0.16, -0.04, 0.03, 0.55 },
  { 1.03, 1.35, 1.20, 1.2, 0.40, 1.25, 1.05, 0.95, 0.9, 0.95, 0.5, 0.06, 0.10, -0.04, 0.03, 0.3 }
};
const cm_manner *cm_manner_of(int which) { return which >= 1 && which <= 4 ? &MANNERS[which - 1] : &CM_PLAIN; }
void cm_set_manner(cm_state *s, const cm_manner *m, double much) {
  const double *a = (const double *)&CM_PLAIN, *b = (const double *)(m ? m : &CM_PLAIN);
  double *o = (double *)&s->manner;
  int i;
  for (i = 0; i < (int)(sizeof(cm_manner) / sizeof(double)); i++) o[i] = m ? cm_lerp(a[i], b[i], much) : a[i];
}

/* ---- people: how a foot travels through its swing, a person's own ways, what changes from step to step (js/core.js, 'People') */
static void humps(double s, double run, double *a, double *b) {
  *a = fmax(sin(PI * pow(s, cm_lerp(0.40, 0.68, run))), 0); *b = fmax(sin(PI * pow(s, cm_lerp(2.1, 2.7, run))), 0);
}
static double swing_up(double s, double run, double Fr) {
  double a, b;
  humps(s, run, &a, &b);
  return cm_lerp(0.046, cm_clamp(0.12 + 0.10 * Fr, 0, 0.40), run) * a * a * a + cm_lerp(0.020, 0.10, run) * b * sqrt(b);
}
/* how far along the foot is, 0 to 1, and its tilt from what it was at lift-off (from, still rising by on a swing) to what it lands with (to) */
static double swing_on(double s, double run) { return s * (cm_lerp(0.15, 0.20, run) + s * (cm_lerp(3.5, 1.54, run) + s * (cm_lerp(-3.55, 0.02, run) + s * cm_lerp(0.9, -0.76, run)))); }
static double swing_foot(double s, double run, double Fr, double from, double on, double to, double own) {
  double more = s < 0.2 ? on * s * (1 - 5 * s) * (1 - 5 * s) : 0, w = cm_lerp(from + more, to * cm_lerp(1.2, 1, cm_smooth(0.88, 1, s)), cm_smooth(0.05, 0.90, s)), a, b, q, r;
  if (run <= 0) return w;
  humps(s, 1, &a, &b); q = a * a;
  r = (from + more) * (1 - cm_smooth(0, 0.3, s)) + own * (cm_clamp(1.15 + 0.30 * Fr, 0, 1.95) * q * q - 0.25 * b) + to * cm_smooth(0.7, 1, s);
  return cm_lerp(w, r, run);
}
/* the heel of a walker's planted foot: how far it has come up (radians) when the hip is so far (in legs) in front of the ball, of the most it will be in this stride */
static double heel_up(double behind, double most, double moving) { return 0.075 * moving * cm_smooth(-0.15, 0.08, behind) + 1.15 * pow(cm_clamp(behind / most, 0, 1.1), 2.4); }
/* a person at ease stands with the ankles under the hips and the legs nearly straight: the feet are that much further forward for each bit the hips are higher */
#define EASY 1.3
/* and then the foot goes over its toes: how much of the toes' length the ball of the foot is off the ground by */
static double toe_roll(double behind, double most) { return 0.60 * cm_smooth(0.80, 1.05, behind / most); }
/* how high a walker's hips are above the ground: in the middle, and half the way between lowest and highest */
static void hips_at(const cm_character *ch, double stride, double o[2]) {
  double l = ch->leg[0].upper + ch->leg[0].lower, ah = ch->leg[0].foot.ah, x = fmin(0.23 * stride, 0.5 * l), hi = ah + 0.992 * l, lo = ah + 0.020 * l + sqrt(0.994 * l * l - x * x);
  o[0] = 0.5 * (hi + lo) - ch->leg[0].attach[1]; o[1] = fmax(0.5 * (hi - lo), 0);
}
/* how high the hips are in their rise and fall, twice a stride: -1..1 */
static double rise_at(double ph, double phi_mid, double snap) { double c = cos(2 * TAU * (ph - phi_mid)); return (c < 0 ? -1 : 1) * pow(fabs(c), 1 - 0.6 * snap); }
double cm_rnd(cm_state *s) { s->rng = (s->rng * 1664525u + 1013904223u) & 0xFFFFFFFFu; return s->rng / 4294967296.0; }
void cm_set_seed(cm_state *s, unsigned seed) {
  int i;
  s->seed = seed & 0xFFFFFFFFu; s->rng = ((s->seed * 2654435761u) ^ 0x5bd1e995u) & 0xFFFFFFFFu;
  for (i = 0; i < CM_HABITS + 3; i++) { double x = 2 * cm_rnd(s) - 1; if (i >= 3) s->habit[i - 3] = s->seed ? x : 0; }      /* (the first few of a new row are thrown away) */
  memset(s->vary, 0, sizeof s->vary); memset(s->vary_now, 0, sizeof s->vary_now); memset(&s->look, 0, sizeof s->look); memset(&s->rest, 0, sizeof s->rest);
  memset(&s->beat, 0, sizeof s->beat); s->beat.k = 1;
  for (i = 0; i < CM_MAX_LEGS; i++) { double x = 2 * cm_rnd(s) - 1; s->beat.own[i] = s->seed ? x : 0; }
}
static void new_step(cm_state *s) { int i; for (i = 0; i < 8; i++) s->vary[i] = 0.75 * s->vary[i] + 0.66 * (2 * cm_rnd(s) - 1); }
/* The rhythm of a walk: no body keeps time like a clock. The pace drifts, and each step comes a little sooner or later than
   its turn, one leg by habit always so (see the reference, js/core.js). */
static void new_beat(cm_state *s, int i) {
  if (i < 2) { s->beat.slow[0] = 0.90 * s->beat.slow[0] + 0.755 * (2 * cm_rnd(s) - 1); s->beat.slow[1] = 0.985 * s->beat.slow[1] + 0.30 * (2 * cm_rnd(s) - 1); }      /* (twice a stride, however many legs) */
  s->beat.to[i] = 0.008 * s->beat.own[i] + 0.014 * (2 * cm_rnd(s) - 1);
  s->beat.at[i][0] = 2 * cm_rnd(s) - 1; s->beat.at[i][1] = 2 * cm_rnd(s) - 1; s->beat.high[i] = 2 * cm_rnd(s) - 1;
}
static double loose_of(const cm_character *ch) { return ch->loose > 0 ? ch->loose : ch->human ? 0.85 : ch->legs < 4 ? 1.2 : ch->legs == 4 ? 1.5 : 2; }
static void beat(const cm_character *ch, cm_state *S, cm_gait_params *gp, double life, double dt) {
  double a = life * loose_of(ch) * (1 - S->tread.on), kd, k;      /* (on stairs the treads set the time) */ int i, n = ch->legs;
  if (!n || (a <= 0 && !S->beat.on)) return;
  S->beat.on = 1; kd = cm_decay(4.5 / gp->period, dt); S->beat.k += (1 + 0.015 * a * (S->beat.slow[0] + S->beat.slow[1] - (ch->human ? 0 : 1.2)) - S->beat.k) * kd; k = ch->human ? S->beat.k : fmin(S->beat.k, 1); gp->period *= k; gp->stride *= k;      /* (never longer than legs that were measured to reach so far) */
  for (i = 0; i < n; i++) { S->beat.off[i] += (a * S->beat.to[i] - S->beat.off[i]) * kd; gp->phases[i] = cm_frac(gp->phases[i] + S->beat.off[i] + 1); }
}
void cm_event_push(cm_state *s, const cm_event *e) { if (s->n_events < CM_MAX_EVENTS) s->events[s->n_events++] = *e; }
static void event(cm_state *s, int type, int leg, int side, double x, double y, double z, double hd) {
  cm_event e;
  memset(&e, 0, sizeof e);
  e.type = type; e.leg = leg; e.side = side; e.x = x; e.y = y; e.z = z; e.hd = hd;
  cm_event_push(s, &e);
}
/* a foot that leaves the ground is tilted as it stood there: with the ground */
static double tilt(cm_leg_state *lg) { lg->alpha = lg->alpha - lg->slope + lg->up; lg->slope = 0; lg->up = 0; return lg->alpha; }
static void swing_start(cm_leg_state *lg, int manual, double rate, double psi0, int air, int early, int with_target) {
  cm_swing *sw = &lg->swing;
  memset(sw, 0, sizeof *sw);
  sw->active = 1; sw->air = air; sw->manual = manual; sw->early = early; sw->rate = rate; sw->psi0 = psi0;
  sw->start[0] = lg->ball[0]; sw->start[1] = lg->ball[1]; sw->start[2] = lg->ball[2];
  sw->alpha0 = tilt(lg); sw->ty = lg->ball[1];
  if (with_target) { sw->tx = lg->ball[0]; sw->tz = lg->ball[2]; sw->has_tz = 1; }
}
/* what a person's step goes on with: how far the foot has gone over its toes, and how fast it tips (k: a swing's time, in natural periods) */
static void swing_from(cm_leg_state *lg, double k) { lg->swing.roll0 = lg->roll; lg->swing.on = lg->turn * k; }
/* stR, hip: how far his feet stand apart for a shot, one ahead, and whether the gun is at the hip */
static void rest_of(const cm_character *ch, int k, double stK, double easy, double stR, int hip, const double BF[4], double bK, double r[2]) {      /* BF: where a blow puts his feet, or 0 */
  r[0] = ch->leg[k].rest[0]; r[1] = ch->leg[k].rest[1];
  if (stK > 0) { r[0] = r[0] + stK * ch->fight_stance[k][0]; r[1] = r[1] + stK * ch->fight_stance[k][1]; }
  else if (ch->human) { r[0] = r[0] + EASY * easy + stR * (k ? 0.17 : -0.20); r[1] = r[1] + stR * (k ? -1 : 1) * (0.04 + 0.05 * hip); if (BF) { r[0] += BF[2 * k] * bK; r[1] += BF[2 * k + 1] * bK; } }
}
static int any_swing(const cm_state *s) {
  int i;
  for (i = 0; i < s->legs; i++) if (s->leg[i].swing.active) return 1;
  return 0;
}

void cm_state_init(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user) {
  double g0 = terrain(0.0, 0.0, user);
  int i;
  memset(s, 0, sizeof *s);
  s->y = g0 + ch->root_height; s->last_y = s->y;
  s->standing = 1;
  if (ch->has_fish) { s->mode = CM_MODE_SWIM; s->y = s->last_y = g0 + 1.5 * ch->L; }      /* a fish starts in the water, a length and a half above the bottom */
  s->g_ref.x = g0;
  s->flinch_dir = -1;
  s->tv[0] = 1;
  s->legs = ch->legs;
  s->armed.x = 1; s->draw_q = 1; s->ward.free_.x = 1; s->bl.fast = 1;
  s->stride_k = 1; s->tread.many = 1; s->manner = CM_PLAIN;
  cm_set_minds(s, 0);
  cm_set_seed(s, 0);
  s->kit = ch->mount_type == CM_MOUNT_HELD ? ch->mount_kit : CM_KIT_NONE;
  cm_kit_fill(s, ch);
  for (i = 0; i < ch->legs; i++) {
    cm_leg_state *lg = &s->leg[i];
    double fx = ch->leg[i].rest[0] + (ch->human ? EASY * ch->tall : 0);
    lg->ball[0] = fx; lg->ball[1] = terrain(fx, 0.0, user); lg->ball[2] = ch->leg[i].rest[1];
    lg->ref_y = g0;
  }
}

/* how close two feet of one body may come: ch->clear, or twice the leg's thickness at the foot and a little, or a ninth of the leg */
static double foot_clear(const cm_character *ch) { return ch->clear >= 0 ? ch->clear : ch->thick != 0 ? 2 * ch->thick + 0.02 * ch->L : 0.11 * ch->L; }
/* The room a foot has, for a body with three or more legs on a side: the least distance between the places of two
   neighbouring feet of one side, less the feet themselves; how far the furthest foot is from the middle; and how
   many sets of feet step one after another when it turns on the spot. Returns 0 for the other bodies. */
typedef struct { double gap, far, travel; int sets; } leg_room_t;
static int leg_room(const cm_character *ch, leg_room_t *r) {
  int n = ch->legs, i, j, side[2] = { 0, 0 };
  const double *ph = ch->gait.has_run ? ch->gait.run.phases : ch->gait.walk.phases;
  for (i = 0; i < n; i++) side[ch->leg[i].side > 0 ? 0 : 1]++;
  if ((side[0] > side[1] ? side[0] : side[1]) < 3) return 0;
  r->gap = 1e9; r->far = 0; r->sets = 0;
  for (i = 0; i < n; i++) {
    const double *a = ch->leg[i].rest;
    r->far = fmax(r->far, sqrt(a[0] * a[0] + a[1] * a[1]));
    for (j = i + 1; j < n; j++) if (ch->leg[j].side == ch->leg[i].side) { const double *b = ch->leg[j].rest; double d = sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); if (d < r->gap) r->gap = d; }
  }
  for (i = 0; i < n; i++) { for (j = 0; j < i; j++) if (fabs(cm_wrap_pi(TAU * (ph[i] - ph[j]))) <= 0.1) break; if (j == i) r->sets++; }
  r->travel = fmax(r->gap - foot_clear(ch), 0.3 * r->gap);
  return 1;
}
/* Room for the feet: shorter, quicker steps going sideways, turning tightly, and for many-legged bodies, so that no
   leg has to cross another (gaitRoom in the reference). */
static void gait_room(const cm_character *ch, const cm_state *S, cm_gait_params *gp, double dz_a) {
  double period = gp->period, duty = gp->duty, q4, Ts;
  leg_room_t room;
  int zi;
  if (dz_a > 1e-6) {
    double zr = 1e9;
    for (zi = 0; zi < ch->legs; zi++) zr = fmin(zr, fabs(ch->leg[zi].attach[2]) + 0.4 * (ch->leg[zi].upper + ch->leg[zi].lower) - 0.5 * foot_clear(ch));
    period = fmin(period, zr / (duty * S->v * dz_a + 1e-9));
  }
  if (fabs(S->om) > 1e-6) period = fmin(period, 0.45 / (duty * fabs(S->om)));
  if (leg_room(ch, &room)) period = fmin(period, room.travel / (duty * (S->v + fabs(S->om) * room.far) + 1e-9));
  if (period >= gp->period) return;
  gp->period = period; gp->stride = S->v * period;
  q4 = fmin(gp->stride / 4, 0.8 * gp->Leff); Ts = period / 2;
  gp->Aw = 0.3 * (gp->Leff - sqrt(gp->Leff * gp->Leff - q4 * q4));
  gp->Ar = fmin(G * Ts * Ts / (TAU * TAU) * (1 + 2 * fmax(0, 0.5 - duty)), 0.09 * gp->Leff);
}
double cm_water_at(const cm_state *S, double x, double z) { return S->water ? S->water(x, z, S->water_user) : CM_NO_WATER; }
double cm_float_depth(const cm_character *ch) { return ch->root_height + 0.72 * ch->torso_len; }
void cm_set_water(cm_state *s, cm_terrain_fn water, void *user) { s->water = water; s->water_user = user; }

void cm_step_ground(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_ground_pose *out) {
  cm_ground_core(S, ch, inp, st, terrain, user, dt, out, 0);
  /* The one thing the action layer feeds back into the ground step when nothing is being done:
     a mantis rocks like a leaf in the wind while it stands. */
  if (ch->arthro_rock != 0) S->act_back = S->standing ? ch->arthro_rock * sin(TAU * S->t / 1.4) : 0;
}

/* Steps, as a person takes them (js/core.js, 'Steps'): what lies ahead, looked at once a step */
static void feel(cm_state *S, const cm_frame *f, double L) {
  double x0 = S->x - 0.45 * L, st = 0.04 * L * (1 + 0.6 * cm_clamp(S->v / (1.4 * sqrt(G * L)), 0, 1)), h[40], sum = 0, dir = 0, up = 0;
  int i, k, n = 0, j, ne = 0;
  double (*e)[3] = S->tread.edge;
  for (i = 0; i < 40; i++) h[i] = cm_ter(f, x0 + i * st, 0);
  for (i = 1; i < 40; i++) {
    double d = h[i] - h[i - 1], a, b;
    if (fabs(d) < 0.07 * L || fabs(d) > FALL * L) continue;
    a = x0 + (i - 1) * st; b = a + st;
    for (k = 0; k < 6; k++) { double m = 0.5 * (a + b), hm = cm_ter(f, m, 0); if (fabs(hm - h[i - 1]) < fabs(hm - h[i])) a = m; else b = m; }
    e[ne][0] = 0.5 * (a + b); e[ne][1] = d; e[ne][2] = h[i - 1]; ne++;
  }
  for (i = 1; i < ne; i++) {
    double w = e[i][0] - e[i - 1][0];
    if (e[i][1] * e[i - 1][1] > 0 && w > 0.18 * L && w < 0.75 * L && e[i - 1][0] < S->x + 0.85 * L + 0.09 * S->v * S->v) { sum += w; n++; dir += e[i][1]; up += fabs(e[i][1]) + fabs(e[i - 1][1]); }
  }
  S->tread.n = ne; S->tread.deep = n ? sum / n : 0;
  if (n) S->tread.rise = 0.5 * up / n;
  S->tread.way = n ? (dir > 0 ? 1 : -1) : 0;
  j = (int)floor(0.9 * L / st + 0.5); S->tread.slope = cm_clamp((h[j] - h[0]) / (j * st), -1, 1);
  for (i = 1; i <= j; i++) if (fabs(h[i] - h[i - 1]) > FALL * L) S->tread.slope = 0;      /* (from half a leg behind to half a leg ahead) */
}
/* where on the treads a foot that would come down at x is to go: with the ball near the edge going down, and well on going up */
static double on_tread(const cm_state *S, double x, const cm_foot *F, int way, double L) {
  double lo = -1e9, hi = 1e9, a, b;
  int i;
  for (i = 0; i < S->tread.n; i++) { double q = S->tread.edge[i][0]; if (q <= x) lo = fmax(lo, q); else hi = fmin(hi, q); }
  a = lo + (way < 0 ? F->fb + F->hb + 0.02 * L : 0.09 * L); b = hi - (way < 0 ? 0.3 * F->toe : F->toe + 0.045 * L);
  return a > b ? (way < 0 ? b : 0.5 * (a + b)) : cm_clamp(x, a, b);
}
/* which tread: the one nearest to where the foot would come down, but as many treads on from the other foot as are taken in a stride, where that is not much more than a tread away from it */
static double pick_tread(const cm_state *S, double x, const cm_foot *F, int way, double L, int has_other, double other) {
  double a = on_tread(S, x, F, way, L);
  int i, k;
  if (!(S->tread.deep > 0) || !has_other) return a;
  for (k = 0; k < 2; k++) {
    int m = 0;
    double lo = -1e9, hi = 1e9, b;
    for (i = 0; i < S->tread.n; i++) { double q = S->tread.edge[i][0]; if (q <= a) { lo = fmax(lo, q); if (q > other) m++; } else hi = fmin(hi, q); }
    if (m == S->tread.many || (m > S->tread.many && lo < -1e8) || (m < S->tread.many && hi > 1e8)) break;
    b = on_tread(S, m > S->tread.many ? lo - 1e-3 * L : hi + 1e-3 * L, F, way, L);
    if (fabs(b - x) > 1.3 * S->tread.deep) break;
    a = b;
  }
  return a;
}
/* how high a foot on its way over the treads has to be at x: up before the edge, down only when the heel is past it */
static double over_edges(const cm_state *S, double x, const cm_foot *F, double L) {
  double y = -1e9;
  int i;
  for (i = 0; i < S->tread.n; i++) {
    const double *e = S->tread.edge[i];
    double c = e[1] > 0 ? e[2] + (e[1] + 0.04 * L) * cm_smooth(e[0] - 0.30 * L, e[0] - 0.8 * F->toe, x) : e[2] + e[1] * cm_smooth(e[0] + 0.02 * L, e[0] + F->fb + F->hb, x);
    if (x > e[0] - 0.30 * L && x < e[0] + (e[1] > 0 ? 0 : F->fb + F->hb)) y = fmax(y, c);
  }
  return y;
}

void cm_ground_core(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_ground_pose *out, cm_bctx *B) {
  const double *BF = 0; double bK = 0;      /* where a guard or a blow puts his feet, and how much of it */
  double L = ch->L, Tn0, he, om_spot, om_max, om_t, hc, hs, vT, a_max, dv, dx = 1, dz = 0, d_in;
  double duty, period, stance_travel, kd, mvx, mvz, mv_max, mvm, kmv, mvl[2], mvs, stK, stR;
  int RC;
  double mean_y = 0, mx = 0, sxx = 0, sxy = 0, pitch_t, pitch, flex = 0, cp, sn, h, phi_mid, c, bob, bob_a, bob_l, hp[2] = {0, 0}, sway, idle, P, ix, iy, bank_t, sway0, y0, need = 0, vy;
  double foot_yaw[CM_MAX_LEGS] = { 0 }, hips[CM_MAX_LEGS][3], ankles[CM_MAX_LEGS][3], heels[CM_MAX_LEGS][3], toes[CM_MAX_LEGS][3], balls[CM_MAX_LEGS][3];
  cm_gait_params gp;
  const cm_manner *W = &S->manner; double LQ = 0;
  double *hb = S->habit, *vn = S->vary_now, life = ch->human ? st->life : 0, hy = 0, hr = 0, own, going_down = 0, fall, stairs = ch->human && inp->dir == 0 && !S->has_vl ? st->stairs : 0;
  double gl = 0, mr = 0, g_hi = -1e9, g_lo = 1e9, wy, wd, wade, wk, lane[CM_MAX_LEGS], Rl;
  leg_room_t room_t;
  cm_jump *J = &S->jump;
  cm_frame fr;
  int n = S->legs, i, hasJ, air, standing;

  S->t += dt;
  Tn0 = TAU * sqrt(L / G);
  /* steering: a turn rate, limited by sideways grip at speed and by how fast the feet can shuffle on the spot */
  he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0.0;
  om_spot = 5 / Tn0 * cm_clamp(1.8 - S->lag / 0.2, 0.2, 1) * cm_clamp(1 - S->v / (0.5 * sqrt(G * L)), 0, 1);
  if (leg_room(ch, &room_t)) om_spot = fmin(om_spot, room_t.travel / (room_t.far * room_t.sets * 0.17 * Tn0));      /* many feet: no faster than they can all be brought round without crossing */
  om_max = fmax(om_spot, S->v > 0.01 ? fmin(0.35 * G / S->v, S->v / (1.1 * L)) : 0) * cm_clamp(1 - S->reach_drop / (0.05 * L), 0.1, 1);
  om_t = inp->has_heading ? cm_clamp(he * 6, -om_max, om_max) : cm_clamp(inp->steer, -1, 1) * om_max;
  if (S->load.on) om_t /= 1 + 0.8 * S->load.q;
  if (J->stage == CM_JUMP_AIR) om_t = S->om;
  S->om += (om_t - S->om) * cm_decay(16 / Tn0, dt);
  S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h);
  fr.s = S; fr.hc = hc; fr.hs = hs; fr.fn = terrain; fr.user = user; fr.seat = 0;

  /* Water. Wading costs speed - a little to the ankles, most of it to the chest - and takes the weight off the legs.
     A body that swims floats off its feet where the water is deep enough; one that does not walks on the bottom. */
  wy = cm_water_at(S, S->px, S->pz); wd = fmax(0, wy - cm_ter(&fr, S->x, 0)); wade = cm_clamp(wd / (1.2 * ch->root_height), 0, 1); wk = sqrt(wade);
  S->wade += (wade - S->wade) * cm_decay(8, dt);
  if (ch->has_swim && S->mode == CM_MODE_GROUND && wd > cm_float_depth(ch) && (J->stage != CM_JUMP_AIR || J->y - 0.5 * ch->root_height < wy)) {
    cm_to_swim(S, ch, terrain, user, J->stage == CM_JUMP_AIR ? J->vy : 0, J->stage == CM_JUMP_AIR ? J->y : S->y);
    S->t -= dt;
    return;                                    /* the caller goes on in the water (cm_step) */
  }
  /* a blow that does not floor the body: it slides, the torso snaps away, the knees give */
  if (inp->has_hit) {
    double hi[3] = { inp->hit[0], inp->hit[1], inp->hit[2] };
    double kq = sqrt(L / 0.92), hf, hlat, hm;
    if (inp->hit_on == 1 || inp->hit_on == 2) {      /* taken on the shield or on the blade: that is knocked aside, and the body gets a part of it */
      cm_spring *J = inp->hit_on == 1 ? S->ward.ja : S->ward.jb; double c0 = cos(S->h), s0 = sin(S->h);
      J[0].v += 1.3 * (hi[0] * c0 + hi[2] * s0); J[1].v += 1.3 * hi[1]; J[2].v += 1.3 * (-hi[0] * s0 + hi[2] * c0); hi[0] = 0.3 * hi[0]; hi[1] = 0; hi[2] = 0.3 * hi[2];
    }
    hf = hi[0] * hc + hi[2] * hs; hlat = -hi[0] * hs + hi[2] * hc; hm = sqrt(hf * hf + hlat * hlat);
    S->kv[0] += 0.6 * kq * hi[0]; S->kv[1] += 0.6 * kq * hi[2];
    S->lean.v += 7 * hf / kq; S->hop.v -= 1.1 * hm * kq; S->side.v += 1.2 * hlat * kq; S->rise.v += 8 * hm; S->flinch.v += 16 * hm;
    S->flinch_dir = hf < 0 ? -1 : 1;
    event(S, CM_EV_HIT, -1, 0, 0, 0, 0, 0);
  }
  {
    double crT = fmax(fmax(cm_clamp(inp->crouch, 0, 1), S->act_crouch), S->recoil.on ? 0.24 * S->recoil.q.x : 0), crW = 28 / Tn0;
    S->crouch_v += (crW * crW * (crT - S->crouch) - 2 * crW * S->crouch_v) * dt; S->crouch = fmax(S->crouch + S->crouch_v * dt, 0);
  }
  if (st->weight > 0 && ch->human) { cm_feel_load(S, ch, st, dt); LQ = S->load.q; } else S->load.on = 0;
  vT = cm_clamp(inp->speed, 0, ch->vmax * (1 - 0.65 * fmin(S->crouch, 1)) * (1 - 0.45 * fmin(LQ, 1)));
  if (S->stun > 0) { S->stun -= dt; vT = 0; }                               /* getting up out of a hard landing */
  if (wade > 0) vT = fmin(vT, ch->vmax * (1 - 0.88 * wk));
  if (S->carry) vT = S->act ? 0 : fmin(vT, 0.62 * sqrt(G * L));
  if (cm_kit_pace(S, ch) > 0) vT = fmin(vT, cm_kit_pace(S, ch) * sqrt(G * L));       /* nor is a case on wheels run with */
  if (S->load.on && S->load.hands > 9) vT = fmin(vT, cm_lerp(ch->vmax, sqrt(9 / S->load.hands) * 1.1 * sqrt(G * L), st->weight));      /* (nor with a heavy gun) */
  if (inp->has_heading) vT *= cm_clamp(1.5 - fabs(he) / 0.8, 0, 1);       /* brake for a sharp turn, pivot, then go */
  if (stairs > 0) {
    double there = S->tread.deep > 0 && S->v > 0.02 && J->stage == CM_JUMP_NONE && fabs(S->om) < 1.2 ? 1 : 0, vL0 = sqrt(G * L), quick, on, deep = S->tread.deep;
    int hurry = S->tread.way > 0 && vT > 0.55 * vL0;
    S->tread.on += (there - S->tread.on) * cm_decay((there > 0 ? 14 : 7) / Tn0, dt); on = S->tread.on;
    quick = (hurry ? 3.0 : cm_lerp(2.1, 4.2, cm_clamp((vT / vL0 - 0.45) / 0.8, 0, 1))) * (S->tread.way > 0 ? 0.9 : 1) * sqrt(0.92 / L);
    S->tread.many = deep > 0 ? (int)fmax(1, floor((hurry ? 0.62 : 0.31) * L / deep + 0.5)) : 1;
    if (on > 0.01 && deep > 0) vT = cm_lerp(vT, fmin(vT, S->tread.many * deep * quick), on * stairs);
    going_down = cm_clamp(-S->tread.slope / 0.5, 0, 1) * stairs * cm_smooth(0.02, 0.25, S->v / vL0);
    S->tread.push += (0.35 * going_down * S->v - S->tread.push) * cm_decay(going_down * 0.35 * S->v > S->tread.push ? 0.8 : 1.0, dt);
    vT = vT > 0 ? vT + (on > 0.5 && deep > 0 ? fmin(S->tread.push, fmax(4.1 * sqrt(0.92 / L) * S->tread.many * deep - vT, 0)) : S->tread.push) : 0;
  }
  a_max = (vT > S->v ? 0.4 : 0.65 * (1 - 0.85 * going_down)) * G;
  if (J->stage == CM_JUMP_LAND && J->pounce) a_max = 1.3 * G;              /* dig in after a pounce */
  if (S->stun > 0) a_max = (0.65 + 0.9 * S->brace_h) * G;                  /* and after coming down hard */
  a_max /= 1 + LQ;
  if (wade > 0) a_max *= vT > S->v ? 1 - 0.55 * wade : 1 + 1.5 * wade;     /* water holds a body back, and stops it sooner */
  dv = cm_clamp(vT - S->v, -a_max * dt, a_max * dt);
  if (J->stage == CM_JUMP_AIR) dv = 0;                                     /* no steering in the air */
  d_in = inp->dir;
  if (d_in != 0 || S->has_vl) {
    /* travel in any direction while facing another: the velocity is steered as a vector */
    double cA = cos(d_in), sA = sin(d_in), vK = 1 - 0.62 * sA * sA - (cA < 0 ? 0.5 * cA * cA : 0), tvx, tvz, tl, am, nv;
    if (!S->has_vl) { S->has_vl = 1; S->vl[0] = S->v; S->vl[1] = 0; }
    tvx = vT * vK * cA - S->vl[0]; tvz = vT * vK * sA - S->vl[1]; tl = sqrt(tvx * tvx + tvz * tvz); am = 0.55 * G * dt;
    if (J->stage != CM_JUMP_AIR) {
      if (tl > am) { tvx *= am / tl; tvz *= am / tl; }
      S->vl[0] += tvx; S->vl[1] += tvz;
    }
    nv = sqrt(S->vl[0] * S->vl[0] + S->vl[1] * S->vl[1]);
    dv = nv - S->v;
    if (nv > 1e-3) { S->tv[0] = S->vl[0] / nv; S->tv[1] = S->vl[1] / nv; }
    dx = S->tv[0]; dz = S->tv[1];
    if (d_in == 0 && fabs(S->vl[1]) < 1e-4 && S->vl[0] >= 0 && tl < 1e-6) { S->has_vl = 0; dx = 1; dz = 0; }   /* going straight ahead again */
  }
  S->a += (dv / dt - S->a) * cm_decay(30 / Tn0, dt);
  S->v += dv;
  cm_gait_params_step(&ch->gait, &S->gait, S->v, S->crouch, ch->human ? st->stride * S->stride_k : st->stride, dt, &gp);
  gait_room(ch, S, &gp, fabs(dz)); beat(ch, S, &gp, st->life * W->own, dt); if (LQ > 0) gp.duty = fmin(gp.duty + 0.06 * fmin(LQ, 1) * (1 - gp.run), 0.8);
  if (S->tread.on > 0.01 && S->tread.deep > 0) { gp.stride = cm_lerp(gp.stride, 2 * S->tread.many * S->tread.deep, S->tread.on * stairs); gp.period = fmax(gp.stride / fmax(S->v, 1e-4), 0.25 * gp.Tn); gp.stride = gp.period * S->v; }
  duty = gp.duty; period = gp.period; fall = FALL * L * (1 + 0.9 * S->tread.on * stairs);      /* (on stairs the body is always some way above or below the next tread) */

  /* jump: crouch (prep), leave the ground on a ballistic arc (air), absorb the landing with a spring (land) */
  if (inp->jump != 0 && J->stage == CM_JUMP_NONE && ch->jump_h != 0 && !S->carry && !(S->act > CM_ACT_RELOAD)) {
    memset(J, 0, sizeof *J);
    J->stage = CM_JUMP_PREP; J->v0 = sqrt(2 * G * ch->jump_h * L * (inp->jump == 1 ? 1 : cm_clamp(inp->jump, 0.3, 1)) * (1 - 0.85 * wade));
  }
  if (S->hop_want != 0) {                                                  /* a hop, to reach something overhead: no higher than it has to be */
    if (J->stage == CM_JUMP_NONE && ch->jump_h != 0) { memset(J, 0, sizeof *J); J->stage = CM_JUMP_PREP; J->v0 = sqrt(2 * G * S->hop_want); }
    S->hop_want = 0;
  }
  if (inp->has_pounce && J->stage == CM_JUMP_NONE && ch->has_beast && !S->act) {
    /* a leap onto something: a flat arc along the heading, far enough to bring the jaws down on the target */
    double pt0[3], pdist, pv0;
    if (inp->has_pounce_target) cm_to_l(&fr, inp->pounce_target, pt0); else { pt0[0] = S->x + 3.4 * L; pt0[1] = 0; pt0[2] = 0; }
    pdist = cm_clamp(pt0[0] - S->x - 1.3 * L - S->v * (0.11 * Tn0 + 0.12), 1.2 * L, 5.5 * L);
    pv0 = sqrt(0.3 * G * pdist);
    memset(J, 0, sizeof *J);
    J->stage = CM_JUMP_PREP; J->v0 = pv0; J->pounce = 1; J->vx = pdist * G / (2 * pv0);
  }
  hasJ = J->stage != CM_JUMP_NONE;
  if (hasJ) {
    J->t += dt;
    if (J->stage == CM_JUMP_PREP && J->t > 0.11 * Tn0) {
      /* push off: constant thrust over the crouch depth, so take-off speed is reached at standing height */
      J->stage = CM_JUMP_PUSH; J->t = 0; J->acc = J->v0 * J->v0 / (2 * fmax(-S->hop.x, 0.05 * L)); S->hop.v = 0;
    }
    if (J->stage == CM_JUMP_PUSH && S->hop.x >= 0) {
      /* the take-off speed belongs to standing height: what the last step went past it is taken off */
      J->stage = CM_JUMP_AIR; J->t = 0; J->vy = sqrt(fmax(J->v0 * J->v0 - 2 * G * (ch->human ? S->y - S->g_ref.x - ch->root_height : fmax(S->hop.x, 0)), 0.25 * J->v0 * J->v0)); J->y = J->top = S->y; S->reach_drop = 0;
      if (J->pounce) { S->v = fmax(S->v, J->vx); S->a = 0; }
      J->phi = cm_frac(0.02 - gp.phases[0] + 1);              /* the stride phase to land in */
      for (i = 0; i < n; i++) { swing_start(&S->leg[i], 1, 0, 0, 1, 0, 0); S->leg[i].swing.tx = S->leg[i].ball[0]; }
      event(S, CM_EV_JUMP, -1, 0, 0, 0, 0, 0);
    }
  }
  /* the ground under the body: the mean of what is under its feet's places - or, where an edge runs under the body, the highest */
  for (i = 0; i < n; i++) { double gk = cm_ter(&fr, S->x + ch->leg[i].rest[0], 0); gl += gk; g_hi = fmax(g_hi, gk); g_lo = fmin(g_lo, gk); mr += ch->leg[i].rest[0]; }
  gl /= n; mr /= n;
  if (g_hi - g_lo > CLEAR * L) gl = g_hi;
  if (J->stage != CM_JUMP_AIR && ch->jump_h != 0 && S->v > 0 && dx > 0 && S->mode == CM_MODE_GROUND) {
    /* a face too high to step up onto stops the body; the bump event says where its top edge is */
    double fx0 = S->x + mr, fx1 = fx0 + 0.2 * L + S->v * dt, gF = cm_ter(&fr, fx1, 0);
    if (gF - S->g_ref.x > FALL * L && gF - gl > FALL * L) {
      for (i = 0; i < 12; i++) { double fm = 0.5 * (fx0 + fx1); if (cm_ter(&fr, fm, 0) - S->g_ref.x > FALL * L) fx1 = fm; else fx0 = fm; }
      if (!S->faced) {
        double lf[3], wf[3]; cm_event e;
        S->faced = 1; lf[0] = fx1; lf[1] = gF; lf[2] = 0; cm_to_w(&fr, lf, wf);
        memset(&e, 0, sizeof e); e.type = CM_EV_BUMP; e.leg = -1; e.x = wf[0]; e.y = gF; e.z = wf[2]; e.over = gF - S->g_ref.x; e.speed = S->v;
        cm_event_push(S, &e);
      }
      S->v = 0; S->a = 0; if (S->has_vl) { S->vl[0] = 0; S->vl[1] = 0; }
    } else if (!(cm_ter(&fr, fx0 + 0.4 * L, 0) - S->g_ref.x > FALL * L)) S->faced = 0;
  }
  if (J->stage != CM_JUMP_AIR && ch->jump_h != 0 && S->g_ref.x - gl > fall) {
    /* the ground has gone from under the body: it falls, on the arc its speed gives */
    memset(J, 0, sizeof *J);
    J->stage = CM_JUMP_AIR; J->y = J->top = S->y; J->v0 = sqrt(2 * G * ch->jump_h * L); J->phi = cm_frac(0.02 - gp.phases[0] + 1); J->fell = 1;
    S->reach_drop = 0; S->hop.x = 0; S->hop.v = 0;
    for (i = 0; i < n; i++) { swing_start(&S->leg[i], 1, 0, 0, 1, 0, 0); S->leg[i].swing.tx = S->leg[i].ball[0]; }
    event(S, CM_EV_FALL, -1, 0, 0, 0, 0, 0);
    hasJ = 1;
  }
  air = J->stage == CM_JUMP_AIR;
  if (air) {
    double feet_y, bx0, bx1, gA;
    J->y += J->vy * dt - 0.5 * G * dt * dt; J->vy -= G * dt; J->top = fmax(J->top, J->y);        /* the arc exactly, whatever the step */
    /* a face in the way: what is just ahead stands higher than the feet can clear */
    feet_y = J->y - ch->root_height; bx0 = S->x + mr; bx1 = bx0 + 0.2 * L + S->v * dt; gA = cm_ter(&fr, bx1, 0);
    if (S->v > 0 && dx > 0 && gA - feet_y > CLEAR * L && gA - gl > CLEAR * L) {
      for (i = 0; i < 12; i++) { double bm = 0.5 * (bx0 + bx1); if (cm_ter(&fr, bm, 0) - feet_y > CLEAR * L) bx1 = bm; else bx0 = bm; }
      if (!J->bumped) {
        double lb[3], wb[3]; cm_event e;
        J->bumped = 1; S->faced = 1; lb[0] = bx1; lb[1] = gA; lb[2] = 0; cm_to_w(&fr, lb, wb);
        memset(&e, 0, sizeof e); e.type = CM_EV_BUMP; e.leg = -1; e.x = wb[0]; e.y = gA; e.z = wb[2]; e.over = gA - feet_y; e.speed = S->v;
        cm_event_push(S, &e);
      }
      S->v = 0; S->a = 0; if (S->has_vl) { S->vl[0] = 0; S->vl[1] = 0; }
    }
    if (J->vy < 0 && J->y <= gl + ch->root_height * (1 - ch->crouch_drop * S->crouch)) {
      J->stage = CM_JUMP_LAND; J->t = 0; J->landed = 1; air = 0;
      S->g_ref.x = gl; S->g_ref.v = 0; S->phase = J->phi;
      {
        /* how hard it lands: 0 up to the speed of coming down from one and a half jumps, 1 from three body lengths */
        double vi = -J->vy, vs = sqrt(2 * G * (1.5 * ch->jump_h * L + (ch->human ? 0.14 : 0))), vh = sqrt(2 * G * 3 * L), hard = cm_clamp((vi - vs) / (vh - vs), 0, 1.5) * (1 - 0.8 * wade);      /* water takes most of a landing */
        cm_event e;
        if (wd > 0.05 * L) {
          double ls[3], ws[3];
          ls[0] = S->x; ls[1] = wy; ls[2] = 0; cm_to_w(&fr, ls, ws);
          memset(&e, 0, sizeof e); e.type = CM_EV_SPLASH; e.leg = -1; e.pos[0] = ws[0]; e.pos[1] = ws[1]; e.pos[2] = ws[2]; e.speed = vi; e.drop = wd;
          cm_event_push(S, &e);
        }
        S->brace_h = fmin(hard, 1); S->stun = hard > 0 ? (0.10 + 0.22 * S->brace_h) * Tn0 : 0;
        memset(&e, 0, sizeof e); e.type = CM_EV_IMPACT; e.leg = -1; e.speed = vi; e.drop = J->top - J->y; e.hard = hard;
        cm_event_push(S, &e);
      }
      for (i = 0; i < n; i++) {
        cm_leg_state *lg = &S->leg[i];
        double lx = lg->ball[0], ly = cm_ter(&fr, lx, 0), wj[3];
        if (fabs(ly - gl) > CLEAR * L) { lx = S->x + ch->leg[i].rest[0]; ly = cm_ter(&fr, lx, 0); lg->ball[0] = lx; }      /* not on another level than the body comes down on */
        lg->drop = cm_clamp(lg->ball[1] - ly, 0, 0.1 * L); lg->ball[1] = ly; lg->swing.active = 0; lg->has_w = 0; lg->hd = S->h; lg->ref_y = ly;
        lg->slope = ch->leg[i].has_foot ? slope_at(&fr, lx, 0.5 * ch->leg[i].foot.fb) : 0; lg->has_join = 1; lg->join = lg->alpha + lg->slope;
        cm_to_w(&fr, lg->ball, wj);
        event(S, CM_EV_LAND, i, ch->leg[i].side, wj[0], ly, wj[2], S->h);
      }
    }
  }
  if (air) {      /* the arms and the hips go on, to the place in the stride that it lands in */
    double dph = cm_frac(J->phi - S->phase + 1), tlb = (J->vy + sqrt(J->vy * J->vy + 2 * G * fmax(0, J->y - (S->g_ref.x + ch->root_height)))) / G;
    S->phase = cm_frac(S->phase + (dph > 0.65 ? dph - 1 : dph) * fmin(dt / fmax(tlb, dt), 1) + 1);
  }
  S->air_b += ((air ? 1 : 0) - S->air_b) * cm_decay(24 / Tn0, dt);
  standing = vT <= 1e-4 && S->v < 0.05 * sqrt(G * L);
  if (standing && !S->standing) {
    /* stopping: let any foot in the air finish its step on its own clock */
    for (i = 0; i < n; i++) {
      cm_swing *sw0 = &S->leg[i].swing;
      if (sw0->active && !sw0->manual) {
        double tr = cm_clamp((1 - sw0->s) * (1 - duty) * period, 0.06 * gp.Tn, 0.2 * gp.Tn);
        sw0->manual = 1; sw0->rate = fmax(1 - sw0->s, 0.05) / tr; sw0->has_from = 1; memcpy(sw0->from, S->leg[i].ball, 3 * sizeof(double)); sw0->from[3] = S->leg[i].alpha;
      }
    }
  }
  if (!standing && S->standing && !any_swing(S)) S->phase = cm_frac(duty - gp.phases[0] + 1);     /* first leg is about to lift */
  S->standing = standing;
  if (!standing && !air) S->phase = cm_frac(S->phase + dt / period * (1 - cm_clamp(1.6 * S->tread.off * S->tread.on, -0.35, 0.35)));      /* (on stairs, sooner or later, until steps and treads agree) */
  S->x += S->v * dx * dt;
  kd = exp(-dt / (0.12 * Tn0));
  /* drift: slow movement in any direction without turning to face it; the feet shuffle to keep up */
  mvx = standing && inp->has_move ? inp->move[0] : 0; mvz = standing && inp->has_move ? inp->move[1] : 0;
  mv_max = 0.33 * sqrt(G * L); mvm = sqrt(mvx * mvx + mvz * mvz); kmv = cm_decay(20 / Tn0, dt);
  if (mvm > mv_max) { mvx *= mv_max / mvm; mvz *= mv_max / mvm; }
  S->mv[0] += (mvx - S->mv[0]) * kmv; S->mv[1] += (mvz - S->mv[1]) * kmv;
  mvl[0] = S->mv[0] * hc + S->mv[1] * hs; mvl[1] = -S->mv[0] * hs + S->mv[1] * hc; mvs = sqrt(mvl[0] * mvl[0] + mvl[1] * mvl[1]);
  S->px += (hc * S->v * dx - hs * S->v * dz + S->kv[0] + S->mv[0] + hc * S->bl.v) * dt; S->pz += (hs * S->v * dx + hc * S->v * dz + S->kv[1] + S->mv[1] + hs * S->bl.v) * dt;
  S->kv[0] *= kd; S->kv[1] *= kd;
  /* fighting stance: the feet stand staggered while on guard */
  cm_spring_step(&S->stance, standing && ch->has_fight && S->guard.x > 0.5 ? 1 : 0, 14, 1, dt);
  stK = ch->has_fight ? cm_clamp(S->stance.x, 0, 1) : 0;
  if (st->weight > 0 && ch->human) cm_stand_to(S, ch, inp, st, dt, standing); else S->recoil.on = 0;
  RC = S->recoil.on; stR = RC ? S->recoil.w.x * (1 - stK) * L / 0.92 : 0;
  /* (on the move a foot is not sent elsewhere all at once; on guard he goes slowly with the same foot ahead all the time) */
  if (ch->human) for (i = 0; i < 4; i++) S->bl.at[i] += (S->bl.f[i >> 1][i & 1] - S->bl.at[i]) * (standing ? 1 : cm_decay(7 / Tn0, dt));
  BF = ch->human ? S->bl.at : 0; bK = L / 0.92 * (standing ? 1 : 1 - cm_smooth(0.4, 1.3, S->v));
  /* feet are remembered in the world: find where each one is in the body's frame this step */
  for (i = 0; i < n; i++) {
    cm_leg_state *lg = &S->leg[i];
    cm_swing *swp = &lg->swing;
    if (swp->active && !swp->air) {
      if (!swp->has_start_w) { if (lg->has_w) memcpy(swp->start_w, lg->w, sizeof lg->w); else cm_to_w(&fr, swp->start, swp->start_w); swp->has_start_w = 1; }
      cm_to_l(&fr, swp->start_w, swp->start);
    } else if (!swp->active && lg->has_w) cm_to_l(&fr, lg->w, lg->ball);
  }
  S->idle_t = standing && !hasJ && fabs(S->om) < 0.2 ? S->idle_t + dt : 0;

  stance_travel = duty * gp.stride;
  if (ch->human) {
    for (i = 0; i < 8; i++) vn[i] += (life * W->own * S->vary[i] - vn[i]) * cm_decay(8 / Tn0, dt);
    S->stride_k = (1 + 0.05 * hb[CM_HABIT_STRIDE]) * (1 + 0.045 * vn[0]) * W->stride * (1 - 0.16 * fmin(LQ, 1));
  }
  /* two legs on a side, one behind the other: once the steps are long enough for the hind foot to come forward past
     where the fore foot goes back, the hind feet go down outside the fore feet, and the fore feet a little inside */
  Rl = foot_clear(ch);
  for (i = 0; i < n; i++) {
    int jl;
    lane[i] = 0;
    if (n < 4 || leg_room(ch, &room_t)) continue;
    for (jl = 0; jl < n; jl++) if (jl != i && ch->leg[jl].side == ch->leg[i].side) {
      double gx = ch->leg[i].rest[0] - ch->leg[jl].rest[0], wl2 = cm_clamp((stance_travel + 3 * Rl - fabs(gx)) / (2 * Rl), 0, 1);
      lane[i] = (ch->leg[i].side > 0 ? 1 : -1) * wl2 * Rl * (gx < 0 ? 1.2 : -0.3) * dx * dx;
    }
  }
  for (i = 0; i < n; i++) {
    cm_leg_state *lg = &S->leg[i];
    const cm_leg_def *ld = &ch->leg[i];
    cm_swing *sw;
    double psi;
    if (air) {
      /* feet trail the body: legs stretch at take-off, tuck at the top, reach down to land */
      double psi_l = cm_frac(J->phi + gp.phases[i]);
      double offx = psi_l < duty ? stance_travel * (0.5 - psi_l / duty) : -0.3 * stance_travel;
      double h_stand = ch->root_height + ld->attach[1];
      double lat = ld->rest[1] - ld->attach[2], lmx = 0.96 * (ld->upper + ld->lower);
      double ext = cm_clamp((sqrt(fmax(lmx * lmx - lat * lat, 0)) + (ld->has_foot ? ld->foot.ah : 0)) / h_stand, 1, 1.1);
      double tuck = fmax(0, 0.3 * (1 - pow(J->vy / J->v0, 2))), txa, tya, kA, t_land;
      if (J->pounce) offx += ch->beast_mid && J->vy < 0 ? 0.22 * L : ld->attach[0] > 0 ? (J->vy < 0 ? 0.50 : 0.30) * L : -0.30 * L * fmax(0, J->vy / J->v0);
      txa = S->x + ld->rest[0] + offx * dx;
      if (cm_ter(&fr, txa, 0) - gl > CLEAR * L && cm_ter(&fr, txa, 0) - (J->y - h_stand) > CLEAR * L) txa = S->x + ld->rest[0];      /* a face ahead: the foot stays this side of it */
      tya = fmax(J->y + ld->attach[1] - h_stand * ext * (1 - tuck), cm_ter(&fr, txa, 0) + 0.01 * L);
      /* (they are where they land by the time they land) */
      t_land = (J->vy + sqrt(J->vy * J->vy + 2 * G * fmax(0, J->y - (S->g_ref.x + ch->root_height)))) / G; kA = fmax(cm_decay(34 / Tn0, dt), fmin(dt / fmax(t_land, dt), 1));
      lg->ball[0] = cm_lerp(lg->ball[0] + S->v * dt, txa, kA); lg->ball[1] = cm_lerp(lg->ball[1], tya, kA); lg->ball[2] = cm_lerp(lg->ball[2], ld->rest[1], kA);
      lg->ball[1] = fmax(lg->ball[1], cm_ter(&fr, lg->ball[0], 0) + 0.004 * L);
      lg->alpha = ld->has_foot ? cm_lerp(lg->alpha, 0.12 + 0.6 * fmax(0, J->vy / J->v0), kA) : 0;
      lg->swing.tx = txa + S->v * t_land; lg->swing.ty = cm_ter(&fr, lg->swing.tx, 0);
      lg->ref_y = cm_ter(&fr, S->x + ld->rest[0], 0); lg->psi = psi_l; lg->drop = 0;
      continue;
    }
    psi = cm_frac(S->phase + gp.phases[i]);
    lg->psi = psi;
    lg->drop *= exp(-dt / 0.03);
    if (!lg->swing.active && !standing && psi >= duty) { swing_start(lg, 0, 0, fmin(psi, 0.97) - (ch->human ? dt / period : 0), 0, 0, 0); swing_from(lg, (1 - duty) * period / gp.Tn); if (stairs > 0) feel(S, &fr, L); }
    if (BF && standing && lg->swing.active && lg->swing.manual) {      /* sent somewhere else in the middle of a step: it takes another one from where the foot is */
      if (lg->swing.has_to && fabs(BF[2 * i] - lg->swing.to) > 0.1 && lg->swing.s > 0.25) { double r9 = lg->swing.rate; lg->has_w = 0; swing_start(lg, 1, r9, 0, 0, 0, 1); }
      lg->swing.has_to = 1; lg->swing.to = BF[2 * i];
    }
    sw = &lg->swing;
    if (sw->active) {
      int done = 0, up, over;
      double on0, t_rem, vL, lead, fwd, ang, ca, sa, rr[2], rx, rz, ch2, sh2, tx, tz, ty, e, bx, bz, dist, lift, own2, ey, eY, by;
      if (sw->manual) { sw->s += sw->rate * dt; if (sw->s >= 1) { sw->s = 1; done = 1; } }
      else if (psi < duty && !sw->early) { sw->s = 1; done = 1; }
      else { sw->s = fmax(sw->s, (psi - sw->psi0) / (1 - sw->psi0)); if (psi >= duty) sw->early = 0; }
      t_rem = done ? 0 : sw->manual ? (1 - sw->s) / sw->rate : (1 - psi) * period;
      sw->t_rem = t_rem;
      /* land ahead of the hip so that mid-stance ends up under it; allow for speeding up or slowing down */
      vL = cm_clamp(S->v + S->a * t_rem, 0, ch->vmax);
      lead = (0.5 * duty + (ch->human ? 0.013 * (1 - gp.run) : 0)) * gp.stride * pow(cm_clamp(vL / fmax(S->v, 0.05 * sqrt(G * L)), 0.4, 1.8), 0.6);
      if (sw->manual) {
        double pl = cm_frac(psi + t_rem / period);
        lead = standing || pl >= duty ? 0 : S->v * period * (duty - pl - duty / 2);
      }
      /* where the foot's place under the body will be when it lands: the body will have moved on and turned */
      fwd = S->v * t_rem + 0.5 * S->a * t_rem * t_rem * (standing ? 0 : 1); ang = S->om * t_rem; ca = cos(ang); sa = sin(ang);
      rest_of(ch, i, stK, fmax(S->tall, 0) * (1 - gp.moving), stR, S->recoil.hip, BF, bK, rr); rx = rr[0] + lead * dx; rz = rr[1] + lead * dz + lane[i]; ch2 = cos(ang / 2); sh2 = sin(ang / 2);
      own2 = ch->human ? 0 : st->life * loose_of(ch); if (own2 > 0 && !standing) { rx += 0.008 * L * own2 * S->beat.at[i][0]; rz += 0.006 * L * own2 * S->beat.at[i][1]; }
      /* on the move a person's feet come down nearer the middle line than they stand, as near as the legs are thick; no two steps quite alike */
      if (ch->human) rz = cm_lerp(rz, (ld->side > 0 ? 1 : -1) * fmax(cm_lerp(0.66, 0.56, gp.run) * fabs(rr[1]) * W->width + 0.012 * hb[CM_HABIT_WIDTH] + 0.017 * vn[1], 0.95 * ch->thick),
        gp.moving * dx * dx * (1 - 0.7 * cm_clamp(fabs(S->om) / 1.5, 0, 1)));
      if (dz != 0) {
        /* going sideways, a foot closes up to the other but does not cross it, nor come nearer than the legs are thick:
           the feet are set that much wider apart, as a side step is taken */
        double zmin = 0.5 * foot_clear(ch), sgz = ld->side > 0 ? 1 : -1;
        rz += sgz * fmax(0, zmin + fabs(lead * dz) - fabs(rr[1]));
        rz = sgz > 0 ? fmax(rz, zmin) : fmin(rz, -zmin);
      }
      if (ch->human && sw->manual) {      /* he sets off in the middle of a step that was meant for standing: its place goes over to the new one, and does not leap there */
        if (sw->has_was && !standing && (sw->was_standing || fabs(sw->was[0] - rx - (sw->has_shy ? sw->shy[0] : 0)) > 0.06 * L)) { sw->has_shy = 1; sw->shy[0] = sw->was[0] - rx; sw->shy[1] = sw->was[1] - rz; }
        if (sw->has_shy) { double fade = exp(-6 / Tn0 * dt); rx += sw->shy[0]; rz += sw->shy[1]; sw->shy[0] *= fade; sw->shy[1] *= fade; }
        sw->has_was = 1; sw->was[0] = rx; sw->was[1] = rz; sw->was_standing = standing;
      }
      tx = S->x + fwd * (dx * ch2 - dz * sh2) + rx * ca - rz * sa; tz = fwd * (dx * sh2 + dz * ch2) + rx * sa + rz * ca;
      if (standing && mvs > 1e-4) { double ahead = t_rem + 0.09 * gp.Tn; tx += mvl[0] * ahead; tz += mvl[1] * ahead; }   /* drifting: step to where the body is going */
      if (stairs > 0 && !standing && S->tread.n && ld->has_foot) {
        int way = S->tread.way ? S->tread.way : cm_ter(&fr, tx, tz) < sw->start[1] - 0.05 * L ? -1 : 1;
        /* (chosen again when the body has slowed down meanwhile, and would not get there) */
        if (!sw->has_tread || (way > 0 && sw->s < 0.5 && fabs(sw->tread - tx) > 0.5 * L)) { int jo = 1 - i, seen = n == 2 && !S->leg[jo].swing.active; double snap = pick_tread(S, tx, &ld->foot, way, L, seen, seen ? S->leg[jo].ball[0] : 0); S->tread.off = cm_clamp((snap - tx) / gp.stride, -0.5, 0.5); sw->has_tread = 1; sw->tread = snap; }
        tx = cm_lerp(tx, sw->tread, stairs * (1 - cm_clamp(1.5 * fabs(S->om), 0, 1)) * cm_clamp(2.6 - fabs(sw->tread - tx) / (0.3 * L), 0, 1));
      }
      /* not onto another foot, nor across it: a target inside another foot's clearance is drawn back toward this leg's
         own place until it is outside */
      if (n > 1) {
        double Rc = foot_clear(ch), ox = S->x + rr[0], oz = rr[1], tx0 = tx, tz0 = tz, hx, hz;
        int j2;
        for (j2 = 0; j2 < n; j2++) {
          const cm_leg_state *lj = &S->leg[j2];
          double qx, qz, ex, ez, e2, ux2, uz2, ul, eb, sq;
          if (j2 == i) continue;
          if (lj->swing.active) { if (lj->swing.air || !lj->swing.has_tz) continue; qx = lj->swing.tx; qz = lj->swing.tz; }
          else { if (!standing && cm_frac(S->phase + gp.phases[j2]) + t_rem / period >= duty + 0.35 * (1 - duty)) continue; qx = lj->ball[0]; qz = lj->ball[2]; }
          ex = tx - qx; ez = tz - qz; e2 = ex * ex + ez * ez;
          if (e2 >= Rc * Rc) continue;
          ux2 = ox - tx; uz2 = oz - tz; ul = sqrt(ux2 * ux2 + uz2 * uz2);
          if (ul < 1e-9) { ux2 = 0; uz2 = ld->side > 0 ? 1 : -1; ul = 1; }
          ux2 /= ul; uz2 /= ul;
          eb = ex * ux2 + ez * uz2; sq = fmin(-eb + sqrt(fmax(eb * eb - (e2 - Rc * Rc), 0)), ul);
          tx += sq * ux2; tz += sq * uz2;
        }
        /* when the way is free again it is let go by degrees, and not at all when this foot is about to land */
        hx = tx - tx0; hz = tz - tz0;
        if (!sw->has_tread && hx * hx + hz * hz < sw->hold[0] * sw->hold[0] + sw->hold[1] * sw->hold[1]) { double keep = cm_lerp(exp(-20 / Tn0 * dt), 1, cm_smooth(0.35, 0.75, sw->s)); hx = cm_lerp(hx, sw->hold[0], keep); hz = cm_lerp(hz, sw->hold[1], keep); tx = tx0 + hx; tz = tz0 + hz; }
        sw->hold[0] = hx; sw->hold[1] = hz;
      }
      ty = cm_ter(&fr, tx, tz);
      over = ch->jump_h != 0 && ty < S->g_ref.x - fall;
      if (ch->jump_h != 0 && ty > S->g_ref.x + fall && !(sw->has_tread && ty - sw->start[1] < fall)) {
        /* nor onto what is too high to step up onto in one: the foot comes down this side of the rise, as far on as it can */
        double ux = S->x + rr[0], lo = 0, hi = 1, um;
        int it;
        for (it = 0; it < 8; it++) { um = 0.5 * (lo + hi); if (cm_ter(&fr, cm_lerp(ux, tx, um), cm_lerp(rr[1], tz, um)) > S->g_ref.x + fall) hi = um; else lo = um; }
        um = sqrt((tx - ux) * (tx - ux) + (tz - rr[1]) * (tz - rr[1])); if (ld->has_foot && stairs > 0 && um > 1e-6) lo = fmax(0, lo - ld->foot.toe / um);      /* (with its toes this side of it too) */
        tx = cm_lerp(ux, tx, lo); tz = cm_lerp(rr[1], tz, lo); ty = cm_ter(&fr, tx, tz);
      }
      if (over) ty = S->g_ref.x;                             /* nothing there to step on: the foot goes out over the drop */
      if (S->path.on) {                                      /* what lies in the way (clio_motion_falls.c) */
        double pt[3], pw[3];
        pt[0] = tx; pt[1] = ty; pt[2] = tz; cm_to_w(&fr, pt, pw); cm_stumble_aim(S, ch, terrain, user, i, pw); cm_to_l(&fr, pw, pt); tx = pt[0]; ty = pt[1]; tz = pt[2];
      }
      sw->tx = tx; sw->ty = ty; sw->tz = tz; sw->has_tz = 1;
      on0 = sw->roll0 != 0 ? (ld->foot.toe - sqrt(ld->foot.toe * ld->foot.toe - sw->roll0 * sw->roll0)) * dx : 0;
      e = ch->human && !sw->manual ? swing_on(sw->s, gp.run) : cm_ease(sw->s, st->snap);
      bx = cm_lerp(sw->start[0] + on0, tx, e); bz = cm_lerp(sw->start[2], tz, e);
      /* on its way the foot keeps as far out to its side as where it left the ground or where it is going, and goes
         round a planted foot of the other side, on its own side of it */
      if (!sw->has_z0) { sw->has_z0 = 1; sw->z0 = sw->start[2]; }
      if (n > 1 && !sw->air) { double sgq = ld->side > 0 ? 1 : -1, zf = sgq * fmin(sgq * sw->z0, sgq * tz); if (sgq * (zf - bz) > 0) bz = zf; }
      if (n > 1) {
        double Rp = foot_clear(ch), sgp = ld->side > 0 ? 1 : -1;
        int jp;
        Rp += fmin(0.4 * fabs(S->om) * S->v / G * ch->root_height, 0.6 * Rp);      /* leaning into a turn brings the knees over: more room */
        for (jp = 0; jp < n; jp++) {
          double px2, zl;
          if (jp == i || S->leg[jp].swing.active || ch->leg[jp].side == ld->side) continue;
          px2 = bx - S->leg[jp].ball[0]; zl = S->leg[jp].ball[2] + sgp * (Rp - 0.5 * px2 * px2 / Rp);
          bz += sgp * cm_heel_down(sgp * (zl - bz), 0.02 * L);      /* (in a bow, not in a zigzag) */
        }
      }
      dist = sqrt(pow(tx - sw->start[0], 2) + pow(tz - sw->start[2], 2));
      lift = L * cm_lerp(ch->lift_walk, ch->lift_run, S->gait.run) * st->step * cm_clamp(dist / (0.3 * L), 0.2, 1) * (sw->manual ? 0.7 : 1) * (1 + 0.12 * own2 * S->beat.high[i]);
      up = ty > sw->start[1];
      ey = up ? 1 - pow(1 - sw->s, 3) : pow(sw->s, 3);       /* rise early onto a ledge, drop late off one */
      if (stairs > 0) ey = cm_lerp(ey, up ? cm_smooth(0, 0.68, sw->s) : cm_smooth(0.28, 1, sw->s), stairs);      /* (a person sets the foot down, and does not stamp) */
      eY = cm_lerp(e, ey, cm_clamp(fabs(ty - sw->start[1]) / (0.1 * L), 0, 1));
      own = ch->human && !sw->manual ? cm_clamp(dist / (0.3 * L), 0.2, 1) * st->step * (1 + 0.12 * vn[6]) : 0;      /* a person's step (a shuffle on the spot is anybody's) */
      by = cm_lerp(sw->start[1], ty, eY) + (own != 0 ? own * L * swing_up(sw->s, S->gait.run, gp.Fr) + sw->roll0 * (1 - cm_smooth(0, 0.45, sw->s)) : lift * sin(PI * sw->s));
      if (stairs > 0 && S->tread.n && ld->has_foot && fabs(S->om) < 0.6) { double cl = over_edges(S, bx, &ld->foot, L); if (cl > by) by = cm_lerp(by, cl, stairs * cm_smooth(0, 0.12, sw->s) * (1 - cm_smooth(0.92, 1, sw->s))); }
      by = fmax(by, cm_ter(&fr, bx, bz) + 0.004 * L);
      /* a step that has changed its mind (the body stops): it goes on from where the foot is, and what that differs from the new way wears off on the way down */
      if (sw->has_from) { sw->has_off = 1; sw->off[0] = sw->from[0] - bx; sw->off[1] = sw->from[1] - by; sw->off[2] = sw->from[2] - bz; sw->off[3] = fmin(sw->s, 0.95); }
      if (sw->has_off) { double ko = 1 - cm_smooth(sw->off[3], 1, sw->s); bx += sw->off[0] * ko; by = fmax(by + sw->off[1] * ko, cm_ter(&fr, bx, bz + 0) + 0.004 * L); bz += sw->off[2] * ko; }
      if (S->path.on) {
        double pt[3], pw[3];
        pt[0] = bx; pt[1] = by; pt[2] = bz; cm_to_w(&fr, pt, pw); cm_stumble_foot(S, ch, terrain, user, i, pw, sw->s, dt); cm_to_l(&fr, pw, pt); bx = pt[0]; by = pt[1]; bz = pt[2];
      }
      if (ld->has_foot) {
        double land_a = -ld->foot.strike * (1 - 0.8 * S->gait.run) * cm_clamp(dist / (0.3 * L), 0, 1) * (sw->manual ? 0.3 : 1);
        if (stairs > 0 && !over) land_a = cm_lerp(land_a, 0.38, cm_clamp((sw->start[1] - ty) / (0.13 * L), 0, 1) * stairs * (sw->manual ? 0.5 : 1));      /* down a step the front of the foot lands first */
        lg->alpha = own != 0 ? swing_foot(sw->s, S->gait.run, gp.Fr, sw->alpha0, sw->on, land_a, own)
          : sw->alpha0 * (1 - cm_smooth(0, 0.55, sw->s)) + land_a * cm_smooth(0.5, 0.95, sw->s);
        if (stairs > 0 && up && lg->alpha > 0.15) lg->alpha = cm_lerp(lg->alpha, 0.15, 0.8 * stairs * cm_clamp((ty - sw->start[1]) / (0.13 * L), 0, 1) * cm_smooth(0, 0.22, sw->s));      /* up a step the toes are held up */
        if (sw->has_from) sw->off_a = sw->from[3] - lg->alpha;
        if (sw->has_off) lg->alpha += sw->off_a * (1 - cm_smooth(sw->off[3], 1, sw->s));
      }
      sw->has_from = 0;
      if (done && over) { done = 0; sw->s = 1; }
      if (done) {
        double gy = cm_ter(&fr, bx, bz), wl[3];
        if (S->path.on) gy = fmax(gy, ty);
        lg->drop = by - gy; lg->ball[0] = bx; lg->ball[1] = gy; lg->ball[2] = bz; sw->active = 0; lg->has_w = 0; lg->hd = S->h;
        lg->slope = ld->has_foot ? slope_at(&fr, bx, 0.5 * ld->foot.fb) : 0; lg->has_join = 1; lg->join = lg->alpha + lg->slope;
        lg->ref_y = gy;
        if (life > 0) new_step(S);
        if (st->life > 0) new_beat(S, i);
        if (stairs > 0 && sw->start[1] - gy > 0.05 * L && !sw->manual) { double fell = sqrt(2 * G * fmin(sw->start[1] - gy, 0.4 * L)) * stairs; S->lean.v += 0.20 * fell; S->rise.v += 0.6 * fell; }      /* and is caught */
        cm_to_w(&fr, lg->ball, wl);
        event(S, CM_EV_LAND, i, ld->side, wl[0], gy, wl[2], S->h);
      } else {
        lg->ball[0] = bx; lg->ball[1] = by; lg->ball[2] = bz;
        /* (down a step the weight stays on the leg behind, and comes down late) */
        lg->ref_y = stairs > 0 && !over ? cm_lerp(ty, cm_lerp(sw->start[1], ty, ty < sw->start[1] ? cm_smooth(0.10 - 0.2 * gp.run, 0.95 - 0.3 * gp.run, sw->s) : cm_smooth(-0.10, 0.60, sw->s)), stairs) : ty;
      }
    } else lg->ref_y = lg->ball[1];
  }
  if (!standing) S->lag = 0;
  if (standing && !any_swing(S)) {
    /* standing still (or turning on the spot): bring the worst-placed foot back under the body */
    int worst = -1;
    double worst_d = 0.09 * L, offs[CM_MAX_LEGS], most = 0;
    const double *grp = ch->gait.has_run ? ch->gait.run.phases : ch->gait.walk.phases;
    for (i = 0; i < n; i++) {
      const double *bl = S->leg[i].ball;
      double rs[2], off;
      rest_of(ch, i, stK, fmax(S->tall, 0) * (1 - gp.moving), stR, S->recoil.hip, BF, bK, rs);
      off = sqrt(pow(bl[0] - (S->x + rs[0]), 2) + pow(bl[2] - rs[1], 2)) + 0.2 * L * fabs(cm_wrap_pi(S->h - S->leg[i].hd));
      if (S->bl.one && S->bl.one != i + 1) off = 0;      /* (in a blow it is one foot's turn, and the other one waits) */
      offs[i] = off;
      if (i == 0 || off > most) most = off;
      /* of feet equally badly placed, as mirrored ones are, the first: a later one has to be worse by more than a billionth of a leg */
      if (off > worst_d + (worst < 0 ? 0 : 1e-9 * L)) { worst_d = off; worst = i; }
    }
    S->lag = most / L;
    for (i = 0; worst >= 0 && i < n; i++) {
      /* legs that move together in the gait step together here too (the spider's tripods) */
      if (i != worst && (offs[i] < 0.045 * L || fabs(cm_wrap_pi(TAU * (grp[i] - grp[worst]))) > 0.1)) continue;
      swing_start(&S->leg[i], 1, S->bl.fast / ((0.17 - 0.05 * cm_clamp(mvs / (0.5 * mv_max), 0, 1)) * gp.Tn), 0, 0, 0, 1);
    }
  }

  /* body height follows the feet, softened by a spring */
  for (i = 0; i < n; i++) { mean_y += S->leg[i].ref_y; mx += ch->leg[i].rest[0]; }
  mean_y /= n; mx /= n;
  cm_spring_step(&S->g_ref, mean_y, 27 / Tn0, 1, dt);
  for (i = 0; i < n; i++) { double rx = ch->leg[i].rest[0] - mx; sxx += rx * rx; sxy += rx * (S->leg[i].ref_y - mean_y); }
  pitch_t = sxx > 1e-6 ? cm_clamp(atan(sxy / sxx), -0.4, 0.4) : 0;
  if (air && J->pounce) pitch_t = cm_clamp(0.8 * atan2(J->vy, fmax(S->v, 0.5)), -0.45, 0.45);      /* nose follows the arc */
  cm_spring_step(&S->pitch, pitch_t, 20 / Tn0, 1, dt);
  pitch = S->pitch.x;
  if (ch->has_beast && gp.gal > 1e-3) {
    /* gallop: the back stretches out as the hind legs drive and bunches up in the air */
    flex = -ch->beast_flex * gp.gal * cos(TAU * (S->phase - 0.42));
    pitch += ch->beast_rock * gp.gal * cos(TAU * (S->phase - 0.10));
  }
  cp = cos(pitch); sn = sin(pitch);

  if (ch->human) hips_at(ch, gp.stride, hp);
  if (ch->human) S->tall += ((hasJ || S->act || S->carry || S->stun > 0 || inp->guard || S->guard.x > 0.05 ? 0 : cm_lerp(cm_lerp(ch->tall, hp[0] - ch->root_height, gp.moving * (1 - gp.run)),
      ch->leg[0].foot.ah + 0.97 * (ch->leg[0].upper + ch->leg[0].lower) - ch->leg[0].attach[1] - ch->root_height - 0.5 * S->tread.rise * S->tread.many - (S->tread.way < 0 ? 0.11 * Tn0 * S->tread.rise * S->tread.many / period : 0), S->tread.on * stairs) * (1 - S->crouch) * (1 - 0.4 * gp.run) * (1 - S->wade) * dx * dx) - S->tall) * cm_decay(12 / Tn0, dt);
  h = ch->root_height * (1 - ch->crouch_drop * S->crouch) * (1 - ch->run_drop * gp.run) + S->tall - 0.035 * L * fmin(LQ, 1);
  phi_mid = duty / 2 - gp.phases[0];
  c = rise_at(S->phase, phi_mid, st->snap);
  bob_a = st->bounce * (1 + 0.15 * hb[CM_HABIT_BOUNCE]) * W->bounce * (1 - 0.3 * fmin(LQ, 1)) * ch->bob * gp.moving * ((1 - gp.run) * (ch->human ? cm_lerp(gp.Aw, hp[1], dx * dx * (1 - S->crouch)) : gp.Aw) - gp.run * gp.Ar) * (1 - 0.6 * S->wade) * (1 - 0.85 * S->tread.on * stairs); bob = bob_a * c;
  bob_l = ch->human ? (bob_a * rise_at(-gp.phases[0], phi_mid, st->snap) - bob) * (1 - gp.run) : 0;      /* how much lower a walker's hips will be when a foot comes down */
  if (gp.gal > 1e-3) bob = cm_lerp(bob, st->bounce * ch->bob * 0.075 * L * cos(TAU * (S->phase - 0.95)), gp.gal);   /* one rise and fall a stride */
  sway = 0.02 * L * ch->sway * W->sway * (1 - gp.run) * gp.moving * cos(TAU * (S->phase - phi_mid)) * ch->leg[0].side;
  /* idle: slow weight shifts; the planted feet stay put, so the knees and hips do the work */
  idle = (1 - gp.moving) * (hasJ ? 0 : 1) * (1 - st->still); P = 2.1 * TAU * sqrt(L / G);      /* still: no life in a standing body */
  ix = 0.012 * L * idle * cm_idle_noise(S->t, P, 1.0) - S->act_back + (RC ? S->recoil.b.x : 0); iy = -0.008 * L * idle * (1 + cm_idle_noise(S->t, P, 3.0));
  if (S->act_rise != 0 && ch->leg[0].has_foot) iy += S->act_rise * ch->leg[0].foot.fb * sin(TIPTOE);      /* up on the toes */
  sway += 0.03 * L * idle * cm_idle_noise(S->t, P, 2.0) + (ch->human ? S->bl.side * L / 0.92 : 0);
  /* a person who stands about rests on one leg, then on the other: the hips go over it and tip down on the side that is let go */
  if (life > 0 && standing && !hasJ && !S->act) {
    S->rest.t += dt;
    if (S->rest.t >= S->rest.wait) {
      double ra = cm_rnd(S), rb = cm_rnd(S);
      S->rest.side = ra < 0.2 ? 0 : S->rest.side > 0 ? -1 : S->rest.side < 0 ? 1 : ra < 0.6 ? 1 : -1; S->rest.wait = 4 + 9 * rb; S->rest.t = 0;
    }
  }
  if (ch->human) {
    cm_spring_step(&S->rest.x, standing && !hasJ && !S->act && !S->carry && S->guard.x < 0.05 && dx > 0 ? life * S->rest.side : 0, standing ? 3.2 : 12, 1, dt);
    sway += 0.052 * L * S->rest.x.x + (RC ? S->recoil.s.x : 0);
  }
  /* lean into a turn, from the feet up, by the angle that balances the sideways pull */
  cm_spring_step(&S->bank, cm_clamp(atan(S->v * S->om / G) * st->lean, -0.4, 0.4), 30 / Tn0, 1, dt);
  cm_spring_step(&S->side, 0, 26 / Tn0, 0.7, dt);
  bank_t = tan(S->bank.x); sway0 = sway + S->side.x;
  sway = sway0 + bank_t * h;
  if (hasJ && J->stage == CM_JUMP_PREP) cm_spring_step(&S->hop, -0.22 * h, 30 / Tn0, 1, dt);
  else if (hasJ && J->stage == CM_JUMP_PUSH) { S->hop.v += J->acc * dt; S->hop.x += S->hop.v * dt; }
  else if (!air) {
    /* (the step in which it lands has already been moved through the air: the spring takes over from the next) */
    if (hasJ && J->landed) { J->landed = 0; S->hop.x = J->y - (S->g_ref.x + h + bob); S->hop.v = J->vy; }
    else cm_spring_step(&S->hop, S->stun > 0 ? -0.30 * h * S->brace_h : 0, 21 / Tn0, 0.75, dt);
    if (hasJ && J->stage == CM_JUMP_LAND && J->t > 0.3 * Tn0 && fabs(S->hop.x) < 0.01 * L) J->stage = CM_JUMP_NONE;
  } else { S->hop.x = 0; S->hop.v = 0; }
  S->hop.x = fmax(S->hop.x, -0.45 * h);
  y0 = air ? J->y : S->g_ref.x + h + bob + iy + S->hop.x;
  /* a person's hips turn with the legs (hy: right side forward) and tip down on the side of the leg in the air (hr: right side up) */
  if (ch->human) {
    double ps_r = cm_frac(S->phase + gp.phases[0]), hk = gp.moving * (1 + 0.2 * hb[CM_HABIT_HIPS]) * (1 - 0.5 * S->wade), ht = W->turn * (1 - 0.35 * fmin(LQ, 1));
    hy = cm_lerp(0.080, 0.125, gp.run) * ht * hk * dx * cos(TAU * (ps_r - cm_lerp(1, 0.6, gp.run)));
    hr = cm_lerp(0.055, 0.080, gp.run) * W->hips * ch->sway * hk * cos(TAU * (ps_r - cm_lerp(0.22, 0.13, gp.run))) + 0.055 * S->rest.x.x;
    if (RC) hy -= 0.22 * S->recoil.w.x;      /* (the hips turned to the foot that is behind) */
    hy += S->bl.hy;
  }

  for (i = 0; i < n; i++) {
    cm_leg_state *lg = &S->leg[i];
    const cm_leg_def *ld = &ch->leg[i];
    const double *at = ld->attach;
    double cpl = cp, snl = sn, raw, *hip = hips[i], *ball = balls[i], *ankle = ankles[i];
    if (flex != 0) { double fa = pitch + (at[0] < 0 ? flex : -flex); cpl = cos(fa); snl = sin(fa); }     /* each end of a bending spine carries its own legs */
    hip[0] = S->x + ix + at[0] * cpl - at[1] * snl; hip[1] = y0 + at[0] * snl + at[1] * cpl; hip[2] = at[2] + sway;
    if (ch->human) { hip[0] += at[2] * sin(hy); hip[1] += at[2] * sin(hr); hip[2] -= at[2] * (1 - cos(hy) * cos(hr)); }
    ball[0] = lg->ball[0]; ball[1] = lg->ball[1] + lg->drop; ball[2] = lg->ball[2];
    ankle[0] = ball[0]; ankle[1] = ball[1]; ankle[2] = ball[2];
    if (ld->has_foot) {
      const cm_foot *F = &ld->foot;
      double al, rot, ca, sa, ta, b2[3], up2;
      if (!lg->swing.active) {
        double behind, most, was = lg->alpha, heel_a;
        behind = (hip[0] - ball[0]) / L; most = ch->human ? fmax(cm_lerp(0.42, (0.5 * duty - 0.013) * gp.stride / L, 0.8), 0.2) : 1;
        heel_a = (ch->human ? cm_lerp(heel_up(behind, most, gp.moving), F->heel_lift * (cm_smooth(0.06, 0.46, behind) + 0.25 * cm_smooth(0.44, 0.60, behind)), gp.run)
          : F->heel_lift * cm_smooth(0.2, 0.62, behind)) * (0.4 + 0.6 * gp.moving);
        /* it lands as it was held in the air, and from there is let down on to the ground: not with a jolt, and quickly */
        if (lg->has_join) { lg->strike.x = lg->join - heel_a; lg->strike.v = 0; lg->has_join = 0; } else cm_settle(&lg->strike, 2 / ((ch->human ? 0.026 : 0.035) * gp.Tn), dt);
        lg->alpha = lg->strike.x + heel_a;
        lg->turn = ch->human ? cm_clamp((lg->alpha - was) / dt * gp.Tn, 0, 15) : 0;      /* how fast it tips, for the swing to go on with */
        lg->roll = ch->human ? F->toe * toe_roll(behind, most) * gp.moving * (1 - gp.run) : 0;
      }
      lg->up = lg->swing.active ? 0 : TIPTOE * S->act_rise + (ch->human && i < 2 ? fmax(0, S->bl.heel[i] - 0.7 * fmax(lg->alpha, 0)) : 0);      /* (up on his toes for something, and not twice as far where the heel is up already) */
      al = lg->alpha + lg->up; rot = al - (lg->swing.active ? 0 : lg->slope);
      ca = cos(rot); sa = sin(rot);
      up2 = lg->swing.active ? 0 : lg->roll;
      b2[0] = ball[0] + (up2 != 0 ? F->toe - sqrt(F->toe * F->toe - up2 * up2) : 0); b2[1] = ball[1] + (F->fb + F->hb) * sin(cm_heel_down(-al, lg->swing.active && !lg->swing.air ? 0.25 * cm_smooth(0, 0.2, lg->swing.s) * (1 - cm_smooth(0.85, 1, lg->swing.s)) : 0)) + up2; b2[2] = ball[2];     /* toes up: pivot on the heel */
      ankle[0] = b2[0] - F->fb * ca + F->ah * sa; ankle[1] = b2[1] + F->fb * sa + F->ah * ca; ankle[2] = b2[2];
      heels[i][0] = b2[0] - (F->fb + F->hb) * ca; heels[i][1] = b2[1] + (F->fb + F->hb) * sa; heels[i][2] = b2[2];
      /* the toes: flat on the ground while the heel comes up; in the air, in line with the foot */
      ta = rot > 0 ? (ch->human && lg->swing.active && !lg->swing.air ? cm_lerp(asin(cm_clamp(lg->swing.roll0 / F->toe, 0, 1)), rot, cm_smooth(0, 0.25, lg->swing.s)) : 0) : rot;
      if (up2 != 0) { toes[i][0] = ball[0] + F->toe; toes[i][1] = ball[1]; }
      else if (ta == 0) { toes[i][0] = b2[0] + F->toe; toes[i][1] = b2[1]; } else { toes[i][0] = b2[0] + F->toe * cos(ta); toes[i][1] = b2[1] - F->toe * sin(ta); }
      toes[i][2] = b2[2];
      ball[0] = b2[0]; ball[1] = b2[1]; ball[2] = b2[2];
      if (ch->human) {
        /* the foot keeps the way it was put down while the body turns over it (turning on the spot it pivots half-way), and swings
           round to the body's new way in the air; people's toes point a little out */
        double fo, cf, sf, q;
        foot_yaw[i] = cm_clamp(cm_wrap_pi(lg->hd - S->h), -0.9, 0.9) * cm_lerp(0.5, 1, gp.moving) * (lg->swing.active ? lg->swing.air ? 1 - S->air_b : 1 - cm_smooth(0, 0.7, lg->swing.s) : 1);
        foot_yaw[i] += (ld->side > 0 ? 1 : -1) * (i < 2 ? S->bl.out[i].x : 0);
        fo = foot_yaw[i] + (ld->side > 0 ? 1 : -1) * cm_lerp(0.12, 0.04, gp.run) * W->toes * fabs(dx); cf = cos(fo); sf = sin(fo);
        q = ankle[0] - b2[0]; ankle[0] = b2[0] + q * cf; ankle[2] = b2[2] + q * sf;
        q = heels[i][0] - b2[0]; heels[i][0] = b2[0] + q * cf; heels[i][2] = b2[2] + q * sf;
        q = toes[i][0] - b2[0]; toes[i][0] = b2[0] + q * cf; toes[i][2] = b2[2] + q * sf;
      }
    }
    if (!lg->swing.active) {
      double l_max = (ch->human ? cm_lerp(0.9965, 0.9925, gp.run) : 0.985) * (ld->upper + ld->lower);
      double dh2 = pow(ankle[0] - hip[0], 2) + pow(ankle[2] - hip[2], 2);
      double top = ankle[1] + sqrt(fmax(l_max * l_max - dh2, 0));
      lg->over = hip[1] - top; lg->behind = hip[0] - ankle[0];
      need = fmax(need, ch->human ? cm_heel_down(lg->over, 0.006 * L) : lg->over);      /* (the last of the reach is given up by degrees, or the knee would lock with a snap) */
      /* a planted foot that the body has been carried across in a side step has run out of room as surely as one out of reach */
      if (dz != 0 && (ch->leg[i].side > 0 ? 1 : -1) * lg->ball[2] < 0.25 * foot_clear(ch)) { lg->over = fmax(lg->over, 0.04 * L); lg->behind = fmax(lg->behind, 1e-3); }
    } else {
      /* a foot on its way down: what its leg will want when it lands is let in as the landing nears */
      const cm_swing *sw3 = &lg->swing;
      double ws = sw3->air || !sw3->has_tz ? 0 : cm_smooth(0.45, 1, sw3->s);
      lg->over = 0;
      if (ws > 0) {
        double lm2 = (ch->human ? cm_lerp(0.9965, 0.9925, gp.run) : 0.985) * (ld->upper + ld->lower), hx3 = hip[0] + S->v * dx * sw3->t_rem;
        double px3 = ankle[0] + sw3->tx - lg->ball[0], py3 = ankle[1] + sw3->ty - lg->ball[1], pz3 = ankle[2] + sw3->tz - lg->ball[2];
        double d3 = pow(px3 - hx3, 2) + pow(pz3 - hip[2], 2);
        need = fmax(need, ws * (hip[1] + bob_l - (py3 + sqrt(fmax(lm2 * lm2 - d3, 0)))));
      }
    }
    raw = cm_clamp((lg->ball[0] - hip[0]) / (0.5 * stance_travel + 0.08 * L), -1, 1);
    lg->fwd += (raw - lg->fwd) * cm_decay(40 / Tn0, dt);
  }
  /* a trailing foot that has run out of reach steps early, as long as enough other feet are down */
  if (!standing) {
    int down = 0, least = (n >> 1) - 1;
    if (least < 1) least = 1;
    for (i = 0; i < n; i++) if (!S->leg[i].swing.active) down++;
    for (i = 0; i < n; i++) {
      cm_leg_state *lg = &S->leg[i];
      if (!lg->swing.active && lg->over > (ch->human ? 0.015 + 0.10 * S->tread.on * stairs : 0.03) * L && lg->behind > 0 && down - 1 >= least && lg->psi < duty - 0.02) {
        if (lg->psi > duty - 0.2) { swing_start(lg, 0, 0, lg->psi, 0, 1, 1); swing_from(lg, (1 - duty) * period / gp.Tn); if (stairs > 0) feel(S, &fr, L); }     /* close to its normal lift-off: start the real step a little early */
        else swing_start(lg, 1, 1 / fmax(0.7 * (1 - duty) * period, 0.08 * gp.Tn), 0, 0, 0, 1);   /* far out of step: one quick corrective step */
        down--;
      }
    }
  }
  /* if a planted leg still cannot reach, the body sinks instead of the foot sliding */
  need = fmin(need, 0.4 * h);
  S->reach_drop += (need - S->reach_drop) * (need > S->reach_drop ? cm_decay(J->stage == CM_JUMP_LAND && J->t < 0.06 * Tn0 ? 10 : 50, dt) : cm_decay(1 / (0.08 * gp.Tn), dt));
  S->y = y0 - S->reach_drop;

  /* backpack / tail: a loose spring dragged along by the body's vertical motion */
  vy = (S->y - S->last_y) / dt; S->last_y = S->y;
  S->pack.v -= (vy - S->pack_vy) * 0.6; S->pack_vy = vy;
  cm_spring_step(&S->pack, 0, 60 / Tn0, 0.35, dt);

  if (out) {
    double root[3];
    out->legs = n;
    for (i = 0; i < n; i++) {
      const cm_leg_state *lg = &S->leg[i];
      const cm_leg_def *ld = &ch->leg[i];
      cm_leg_pose *o = &out->leg[i];
      double hip[3], knee[3], end[3];
      hip[0] = hips[i][0]; hip[1] = hips[i][1] - S->reach_drop; hip[2] = hips[i][2];
      if (ch->human) {      /* a leg comes gently to its full length, and not with a snap */
        double *an = ankles[i], full = ld->upper + ld->lower, d0 = hip[0] - an[0], d1 = hip[1] - an[1], d2 = hip[2] - an[2], r0 = sqrt(d0 * d0 + d1 * d1 + d2 * d2) / full;
        /* (in the air its knee stays a little bent; on the ground, as it leaves it and as it comes back to it, hardly) */
        double fs0 = lg->swing.active && !lg->swing.air ? fmax(cm_smooth(0.80, 1, lg->swing.s), 1 - cm_smooth(0, 0.30, lg->swing.s)) : 1, r1 = cm_lerp(0.980, 0.9925, fs0), room1 = cm_lerp(0.016, 0.004, fs0);
        if (r0 > r1) {
          /* (with the foot on the ground it is the heel that gives, not the hold of the ball) */
          double ex0 = r0 - r1 - room1 * (1 - exp((r1 - r0) / room1)), in1[3], l1, k0; int e;
          if (ld->has_foot) heel_give(an, heels[i], balls[i], hip, full * (r0 - fs0 * ex0));
          for (e = 0; e < 3; e++) in1[e] = hip[e] - an[e];
          l1 = sqrt(in1[0] * in1[0] + in1[1] * in1[1] + in1[2] * in1[2]); k0 = fmax(0, l1 - full * (r0 - ex0)) / l1;
          for (e = 0; e < 3; e++) { double m = in1[e] * k0; an[e] += m; balls[i][e] += m; if (ld->has_foot) { heels[i][e] += m; toes[i][e] += m; } }
        }
      }
      if (ch->human) { double kp[3]; kp[0] = 1; kp[1] = 0; kp[2] = (ld->side > 0 ? 0.14 : -0.14) * gp.moving + 0.5 * foot_yaw[i]; cm_ik2(hip, ankles[i], ld->upper, ld->lower, kp, knee, end); }      /* a person's knees point a little out, and half-way to where the foot points */
      else cm_ik2(hip, ankles[i], ld->upper, ld->lower, ld->pole, knee, end);
      if (B) { memcpy(B->hip[i], hip, sizeof hip); memcpy(B->knee[i], knee, sizeof knee); memcpy(B->ankle[i], end, sizeof end); }
      memset(o, 0, sizeof *o);
      cm_to_w(&fr, hip, o->hip); cm_to_w(&fr, knee, o->knee); cm_to_w(&fr, end, o->ankle); cm_to_w(&fr, balls[i], o->ball);
      o->has_foot = ld->has_foot; o->side = ld->side; o->planted = !lg->swing.active; o->has_target = lg->swing.active;
      if (ld->has_foot) { cm_to_w(&fr, heels[i], o->heel); cm_to_w(&fr, toes[i], o->toe); }
      if (lg->swing.active) {
        double tg[3];
        tg[0] = lg->swing.tx; tg[1] = lg->swing.ty; tg[2] = lg->swing.has_tz ? lg->swing.tz : ld->rest[1];
        cm_to_w(&fr, tg, o->target);
      }
    }
    root[0] = S->x + ix; root[1] = S->y; root[2] = sway;
    cm_to_w(&fr, root, out->root);
    out->pitch = pitch; out->heading = S->h; out->crouch = S->crouch;
    out->gait = air ? CM_GAIT_JUMP : standing || S->v < 0.02 ? CM_GAIT_STANDING : gp.gal > 0.5 ? CM_GAIT_GALLOP
      : gp.run > 0.5 ? (ch->kind == CM_QUAD && n > 2 ? CM_GAIT_TROT : CM_GAIT_RUN) : CM_GAIT_WALK;
    out->Fr = gp.Fr; out->stride = gp.stride; out->period = period; out->duty = duty; out->run = gp.run; out->v = S->v; out->turn = S->om;
  }
  for (i = 0; i < n; i++) {
    cm_leg_state *lg = &S->leg[i];
    if (!lg->swing.active && !lg->has_w) { cm_to_w(&fr, lg->ball, lg->w); lg->has_w = 1; }
  }
  if (B) {
    double acc_lean = atan(S->a / G) * 0.55 * st->lean;
    B->fr = fr;
    B->root[0] = S->x + ix; B->root[1] = S->y; B->root[2] = sway;
    B->pitch = pitch; B->gp = gp; B->Tn = Tn0; B->idle = idle; B->P = P; B->bank = bank_t; B->sway0 = sway0; B->flex = flex;
    B->leg0_side = ch->leg[0].side;
    B->drift[0] = mvl[0] + S->kv[0] * hc + S->kv[1] * hs; B->drift[1] = mvl[1] - S->kv[0] * hs + S->kv[1] * hc;
    B->has_aim = inp->has_aim && !S->carry;
    if (B->has_aim) { double a3[3]; a3[0] = inp->aim[0]; a3[1] = inp->aim[1]; a3[2] = inp->has_aim > 2 ? inp->aim[2] : S->pz; cm_to_l(&fr, a3, B->aim); }
    B->prep = hasJ && (J->stage == CM_JUMP_PREP || J->stage == CM_JUMP_PUSH) ? cm_clamp(-S->hop.x / (0.22 * h), 0, 1) : 0;
    B->lean_base = ((0.03 + 0.05 * fmin(gp.Fr, 2) + 0.09 * gp.run) * st->lean * dx + acc_lean * dx + 0.42 * S->crouch) - 0.8 * S->hop.x / h - 0.06 * S->air_b
      + (ch->human ? 0.03 * hb[CM_HABIT_LEAN] + 0.015 * vn[7] - 0.045 * gp.run * dx + W->lean * (1 - 0.5 * gp.run) + (S->load.on ? S->load.lean : 0) + (RC ? (S->recoil.hip ? 0.02 : 0.08) * S->recoil.q.x : 0) : 0);
    B->human = ch->human; B->on_ground = 1; B->dx = dx; B->psi = cm_frac(S->phase + gp.phases[0]);
  }
}
