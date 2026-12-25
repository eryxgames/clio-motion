/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Plays the falls, trips, slips and flights of spec/falls/ through the C version and compares every number of the pose, the
   wings, the live skeleton and the events with the JavaScript reference (tools/falls.js tells what each line holds).
     test_falls ../spec/falls/fall_back.txt ... */
#include "clio_motion.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXV 700
#define MAXLINE 20000
#define MAXT 16
typedef struct { int n; double w[8][4]; int wall; double wx, wh; int steps; double sx, rise, deep, top; int nw; double wet[MAXT][4]; } ground;
static int steps_at(double d, double deep, int n) { return d < 0 ? 0 : (int)fmin(floor(d / deep) + 1, n); }
static double height(double x, double z, void *user) {
  const ground *g = (const ground *)user;
  double y = 0;
  int i;
  for (i = 0; i < g->n; i++) y += g->w[i][0] * sin(g->w[i][1] * x + g->w[i][2] * z + g->w[i][3]);
  y += g->wall && x > g->wx ? g->wh : 0;
  return y + (g->steps ? g->rise * (steps_at(x - g->sx, g->deep, g->steps) - steps_at(x - g->sx - (g->steps - 1) * g->deep - g->top, g->deep, g->steps)) : 0);
}
static double hold(double x, double z, void *user) {
  const ground *g = (const ground *)user;
  int i;
  for (i = 0; i < g->nw; i++) { double a = x - g->wet[i][0], b = z - g->wet[i][1]; if (a * a + b * b < g->wet[i][2] * g->wet[i][2]) return g->wet[i][3]; }
  return 0.7;
}
static int numbers(char *p, double *v, int most) { int n = 0; char *e; for (;;) { double x = strtod(p, &e); if (e == p || n >= most) break; v[n++] = x; p = e; } return n; }
static void put3(double *v, int *n, const double *p) { v[(*n)++] = p[0]; v[(*n)++] = p[1]; v[(*n)++] = p[2]; }

#define NEVENTS 15
static const int EVENTS[NEVENTS] = { CM_EV_KNOCK, CM_EV_DIE, CM_EV_THUD, CM_EV_RISE, CM_EV_SET, CM_EV_UP, CM_EV_FETCHED, CM_EV_TRIP, CM_EV_SLIP, CM_EV_JUMP, CM_EV_BEAT, CM_EV_ALIGHT, CM_EV_FOLD, CM_EV_UNFOLD, CM_EV_TAKE };
static double carried(const cm_event *e) {
  double s = 0;
  if (e->type == CM_EV_DIE || e->type == CM_EV_UP || e->type == CM_EV_JUMP) return 0;
  s += e->hard + e->share + e->over + e->last + e->pos[0] + e->pos[1] + e->pos[2];
  if (e->type == CM_EV_THUD || e->type == CM_EV_SET) s += e->part;
  if (e->type == CM_EV_TRIP || e->type == CM_EV_SLIP) s += e->leg;
  return s;
}
/* px pz h x y v t mode, root chest head u f side gaze ... : see line() in tools/falls.js */
static int flatten(const cm_state *S, const cm_pose *p, const cm_wings_now *w, const int *tally, double sum, double *v) {
  int n = 0, k, i, j;
  v[n++] = S->px; v[n++] = S->pz; v[n++] = S->h; v[n++] = S->x; v[n++] = S->y; v[n++] = S->v; v[n++] = S->t; v[n++] = S->mode == CM_MODE_FALL ? 1 : S->mode == CM_MODE_RISE ? 2 : S->mode == CM_MODE_SOAR ? 3 : 0;
  put3(v, &n, p->base.root); put3(v, &n, p->chest); put3(v, &n, p->head); put3(v, &n, p->u); put3(v, &n, p->f); put3(v, &n, p->side); put3(v, &n, p->gaze);
  v[n++] = p->has_ways; if (p->has_ways) { put3(v, &n, p->hside); put3(v, &n, p->hu); put3(v, &n, p->cu); }
  v[n++] = p->rising;
  for (k = 0; k < 2; k++) { put3(v, &n, p->arm[k].shoulder); put3(v, &n, p->arm[k].elbow); put3(v, &n, p->arm[k].hand); v[n++] = p->press[k]; }
  for (k = 0; k < 2; k++) { const cm_leg_pose *l = &p->base.leg[k]; put3(v, &n, l->hip); put3(v, &n, l->knee); put3(v, &n, l->ankle); put3(v, &n, l->ball); put3(v, &n, l->heel); put3(v, &n, l->toe); v[n++] = l->planted; }
  v[n++] = p->n_props; for (k = 0; k < p->n_props; k++) { const cm_prop_pose *q = &p->prop[k]; v[n++] = q->kind; put3(v, &n, q->o); put3(v, &n, q->muzzle); put3(v, &n, q->grip); put3(v, &n, q->up); v[n++] = q->stow; }
  v[n++] = p->has_sheath; if (p->has_sheath) { put3(v, &n, p->sheath.o); put3(v, &n, p->sheath.dir); put3(v, &n, p->sheath.up); put3(v, &n, p->sheath.end); }
  v[n++] = w ? 2 : 0;
  if (w) for (k = 0; k < 2; k++) {
    double a = 0, b = 0;
    for (i = 0; i < 3; i++) put3(v, &n, w->joints[k].arm[i]);
    for (i = 0; i < w->fingers; i++) for (j = 0; j < 3; j++) put3(v, &n, w->joints[k].finger[i][j]);
    for (i = 0; i < 3 * w->corners; i++) { a += w->p[k][i] * ((i % 13) + 1); b += w->n[k][i] * ((i % 11) + 1); }
    v[n++] = a / (3 * w->corners); v[n++] = b / (3 * w->corners);
  }
  for (k = 0; k < NEVENTS; k++) v[n++] = tally[k];
  v[n++] = sum;
  return n;
}
static double apart_from(const double *got, const double *want, int n, int *at) { double w = 0; int k; for (k = 0; k < n; k++) { double e = fabs(got[k] - want[k]) / (1 + fabs(want[k])); if (!(e <= w)) { w = e; *at = k; } } return w; }

#define TOL 1e-6
static int play(const char *path, int *samples, double *worst, double *sk_worst, int *sk_n) {
  static char line[MAXLINE];
  static double v[MAXV], got[MAXV];
  static cm_state S;
  static cm_pose P;
  static cm_skeleton SK;
  static cm_hull_point hull[CM_MAX_HULL];
  static void *falls = 0, *wings = 0;
  FILE *f = fopen(path, "r");
  char id[64], name[64];
  int hz, steps, every, i = 0, k, n, bad = 0, shown = 0, tally[NEVENTS], nt = 0, have = 0;
  double sum = 0;
  ground g;
  cm_thing things[MAXT];
  cm_character ch;
  cm_bulk bulk;
  cm_minds minds;
  cm_input in;
  cm_style style = CM_STYLE;
  cm_wings_now W;
  if (!falls) falls = malloc((size_t)cm_falls_size());
  if (!wings) wings = malloc((size_t)cm_wings_size());
  if (!f || !falls || !wings) return -1;
  if (!fgets(line, MAXLINE, f) || sscanf(line, "# %63s %63s %d %d %d", id, name, &hz, &steps, &every) != 5 || !cm_character_find(name)) { fclose(f); return -1; }
  ch = *cm_character_find(name); memset(&g, 0, sizeof g); memset(tally, 0, sizeof tally); memset(&in, 0, sizeof in); memset(&SK, 0, sizeof SK);
  if (!fgets(line, MAXLINE, f) || line[0] != 'g') { fclose(f); return -1; }
  n = numbers(line + 1, v, MAXV); g.n = (int)v[0]; for (k = 0; k < g.n; k++) memcpy(g.w[k], v + 1 + 4 * k, 4 * sizeof(double));
  g.wall = v[1 + 4 * g.n] != 0; g.wx = v[2 + 4 * g.n]; g.wh = v[3 + 4 * g.n];
  if (n > 6 + 4 * g.n && v[6 + 4 * g.n] != 0) { const double *q = v + 7 + 4 * g.n; g.sx = q[0]; g.rise = q[1]; g.deep = q[2]; g.steps = (int)q[3]; g.top = q[4]; }
  cm_state_init(&S, &ch, height, &g); cm_give_falls(&S, falls); cm_give_wings(&S, wings);
  while (i < steps) {
    int due = steps;
    if (!have) { have = fgets(line, MAXLINE, f) ? 1 : -1; }
    if (have > 0) {
      n = numbers(line + 1, v, MAXV);
      if (line[0] == 's') { style.bounce = v[0]; style.stride = v[1]; style.arm = v[2]; style.lean = v[3]; style.step = v[4]; style.snap = v[5]; style.still = v[6]; style.life = v[7]; if (v[8] != 0) cm_set_seed(&S, (unsigned)v[8]); have = 0; continue; }
      if (line[0] == 'h') { ch.n_hull = cm_hull_of(&ch, hull); ch.hull = hull; have = 0; continue; }
      if (line[0] == 'b') { cm_bulk_fit(&ch, v[0], v[1], v[2], v[3], v[4], &bulk); ch.bulk = &bulk; have = 0; continue; }
      if (line[0] == 't') { cm_thing *t = &things[nt++]; t->at[0] = v[0]; t->at[1] = v[1]; t->size[0] = v[2]; t->size[1] = v[3]; t->size[2] = v[4]; t->yaw = v[5]; cm_set_things(&S, things, nt); have = 0; continue; }
      if (line[0] == 'w') { memcpy(g.wet[g.nw++], v, 4 * sizeof(double)); cm_set_friction(&S, hold, &g); have = 0; continue; }
      if (line[0] == 'n') { minds.heed = v[0]; minds.steady = v[1]; minds.up = v[2]; minds.rise.has_to = 0; minds.rise.to = 0; minds.rise.way = (int)v[3]; minds.rise.pace = v[4]; minds.rise.leave = v[5] == 0; cm_set_minds(&S, &minds); have = 0; continue; }
      if (line[0] == 'c' || line[0] == 'i') due = (int)v[0];
      if (due == i && line[0] == 'i') { cm_input_from_numbers_n(v + 1, n - 1, &in); have = 0; continue; }
      if (due == i && line[0] == 'c') {
        const double *a = v + 2;
        cm_rise_wish r;
        cm_knock b;
        switch ((int)v[1]) {
          case 20:
            cm_knock_init(&b); memcpy(b.push, a, 3 * sizeof(double)); b.where = (int)a[3]; b.out = a[4] != 0; b.mass = a[5]; b.steady = a[6]; b.up = a[7];
            b.rise.has_to = a[8] != 0; b.rise.to = a[9]; b.rise.way = (int)a[10]; b.rise.pace = a[11]; b.rise.leave = a[12] == 0; cm_knock_down(&S, &ch, &b, height, &g); break;
          case 21: r.has_to = a[0] != 0; r.to = a[1]; r.way = (int)a[2]; r.pace = a[3]; r.leave = a[4] == 0; cm_get_up(&S, &ch, &r, height, &g); break;
          case 22: cm_wear_wings(&S, &ch, (int)a[0], a[1]); break;
          case 23: cm_take_off(&S, &ch); break;
          case 24: cm_land(&S); break;
        }
        have = 0; continue;
      }
    }
    if (cm_step(&S, &ch, &in, &style, height, &g, 1.0 / hz, &P)) { fclose(f); return -1; }
    { int worn = cm_dress(&S, &ch, &style, 1.0 / hz, &W);
      for (k = 0; k < S.n_events; k++) { int t; for (t = 0; t < NEVENTS; t++) if (EVENTS[t] == S.events[k].type) { tally[t]++; sum += carried(&S.events[k]); } }
      S.n_events = 0;
      if (i % every == every - 1) {
        int at = 0, ng = flatten(&S, &P, worn ? &W : 0, tally, sum, got);
        double err;
        if (have <= 0 || line[0] != 'p') { fclose(f); return -1; }
        (*samples)++; have = 0;
        if (ng != (int)v[0] || ng != n - 1) { bad++; if (!shown++) printf("%s: sample at step %d has %d values, expected %d (mode %d)\n", id, i + 1, ng, n - 1, S.mode); }
        else { err = apart_from(got, v + 1, ng, &at); if (!(err <= TOL)) { bad++; if (!shown++) printf("%s: step %d (%.2f s) value %d of %d: got %.12g, expected %.12g\n", id, i + 1, (i + 1.0) / hz, at, ng, got[at], v[at + 1]); } else if (err > *worst) *worst = err; }
        if (*samples && fgets(line, MAXLINE, f)) {
          have = 1;
          if (line[0] == 'k') {
            char rig[64];
            int used = 0, kn = 0, nj = cm_skeleton_step(&ch, &P, &SK), m = 0;
            have = 0; sscanf(line + 1, "%63s %d%n", rig, &kn, &used); n = numbers(line + 1 + used, v, MAXV); (*sk_n)++;
            for (k = 0; k < nj; k++) { const cm_joint *q = &SK.joint[k]; got[m++] = q->o[0] + 0.7 * q->o[1] + 0.3 * q->o[2]; got[m++] = 0.9 * q->x[0] + 0.5 * q->x[1] + 0.2 * q->x[2] + 0.4 * q->y[0] + q->y[1] + 0.6 * q->y[2] + 0.3 * q->z[0] + 0.8 * q->z[1] + 1.1 * q->z[2]; }
            if (nj != kn || m != n || strcmp(SK.rig->name, rig)) { bad++; if (!shown++) printf("%s: step %d: %d joints on %s, expected %d on %s\n", id, i + 1, nj, nj > 0 ? SK.rig->name : "no rig", kn, rig); }
            else { err = apart_from(got, v, m, &at); if (!(err <= TOL)) { bad++; if (!shown++) printf("%s: step %d: joint %s %s: got %.12g, expected %.12g\n", id, i + 1, SK.rig->joints[at / 2].name, at % 2 ? "turned" : "placed", got[at], v[at]); } else if (err > *sk_worst) *sk_worst = err; }
          }
        }
      }
    }
    i++;
  }
  fclose(f);
  return bad;
}
int main(int argc, char **argv) {
  int a, runs = 0, wrong = 0, samples = 0, sk = 0;
  double worst = 0, sk_worst = 0;
  for (a = 1; a < argc; a++) { int bad = play(argv[a], &samples, &worst, &sk_worst, &sk); runs++; if (bad < 0) { printf("%s: cannot be read\n", argv[a]); wrong++; } else if (bad) wrong++; }
  printf("C falls and wings: %d replays, %d samples, %d skeletons, %d replays wrong, largest difference %.3g (skeletons %.3g)\n", runs, samples, sk, wrong, worst, sk_worst);
  if (!runs) printf("FAILED: no recorded runs were found. Run this from the c folder of the repository: it reads ../spec.\n");
  return wrong || !runs ? 1 : 0;
}
