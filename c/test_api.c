/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   The interface for other languages (cm_body_...), used from C: every call once, on every character, with what
   they give checked against the calls they stand for. python/tests/test_native.py plays the recorded runs
   through the same interface. */
#include "clio_motion.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int bad = 0;
static void check(int ok, const char *what, const char *who) { if (!ok) { bad++; printf("FAIL  %s: %s\n", who, what); } }
static double flat(double x, double z, void *user) { (void)x; (void)z; (void)user; return 0.0; }

int main(void) {
  int c, bodies = 0;
  for (c = 0; c < cm_character_count(); c++) {
    const cm_character *ch = cm_character_at(c);
    void *b = malloc((size_t)cm_body_size());
    static cm_state S; static cm_pose P; static cm_skeleton sk;
    cm_input in;
    double v[CM_NIN], st[8], joints[12 * CM_MAX_JOINTS], moves[16 * CM_MAX_JOINTS], pts[3 * 4], skin[3 * 2];
    double frame[12] = { 0, 0, 2, 2, 0, 0, 0, 2, 0, 5, 6, 7 }, local[12] = { 0, 0, 0, 0.1, 0.2, 0.3, 0, 0, 0, -0.2, 0.1, 0 };
    double rest[6] = { 0.1, 0.9, 0.2, -0.3, 0.4, 0.1 }, weight[3] = { 1.0, 0.25, 0.75 };
    int joint[4] = { 0, 0, 1, 1 }, count[2] = { 1, 2 }, sj[3] = { 0, 0, 1 }, ev[CM_NEV], i, n, lands = 0;
    double worst = 0, m0[16], m1[16], w[3];
    if (!b) return 2;
    check(cm_body_init(b, ch->id, NULL) == 0, "it starts", ch->id);
    cm_state_init(&S, ch, flat, NULL); memset(&sk, 0, sizeof sk);
    memset(v, 0, sizeof v); v[0] = 0.8 * (ch->vmax < 2 ? ch->vmax : 2); v[3] = 1; v[4] = 0.5; v[24] = 1;
    cm_input_from_numbers(v, &in);
    check(cm_body_joints(b, joints) == -1, "no skeleton before a step", ch->id);
    for (i = 0; i < 180; i++) {
      check(cm_body_step(b, i == 0 ? v : NULL, 1.0 / 60) == 0, "a step", ch->id);
      cm_step(&S, ch, &in, &CM_STYLE, flat, NULL, 1.0 / 60, &P); S.n_events = 0;
      cm_body_events(b, ev); lands += ev[CM_EV_LAND - 1];
    }
    cm_body_state(b, st);
    check(fabs(st[0] - S.px) < 1e-12 && fabs(st[1] - S.pz) < 1e-12 && fabs(st[2] - S.h) < 1e-12 && fabs(st[3] - S.v) < 1e-12 && st[5] == S.mode && st[0] > 0.3, "it is where the plain step puts it", ch->id);
    check(ch->legs == 0 || lands > 0, "its feet were put down", ch->id);
    n = cm_skeleton_step(ch, &P, &sk);
    check(cm_body_joints(b, joints) == n && cm_body_moves(b, moves) == n && n > 1 && !strcmp(cm_body_rig(b), sk.rig->name), "its skeleton is the pose's", ch->id);
    for (i = 0; i < n; i++) { int k; for (k = 0; k < 3; k++) { double d = fabs(joints[12 * i + k] - sk.joint[i].o[k]); if (d > worst) worst = d; d = fabs(joints[12 * i + 6 + k] - sk.joint[i].y[k]); if (d > worst) worst = d; } }
    check(worst < 1e-12, "joint for joint", ch->id);
    {                                                       /* what an engine builds the skeleton and its solid parts from */
      double rest12[12 * CM_MAX_JOINTS], caps[9 * CM_MAX_PARTS], mv[16], off = 0;
      cm_part posed[CM_MAX_PARTS];
      int np = cm_body_capsules(b, NULL), same = 1, q;
      for (i = 0; i < n; i++) same = same && !strcmp(cm_body_joint_name(b, i), sk.rig->joints[i].name) && cm_body_joint_parent(b, i) == sk.rig->joints[i].parent;
      check(same && !cm_body_joint_name(b, n)[0] && cm_body_joint_parent(b, n) == -1, "its joints have the rig's names and parents", ch->id);
      check(cm_body_rest(b, rest12) == n && fabs(rest12[0] - sk.rig->joints[0].o[0]) < 1e-12 && fabs(rest12[12 * (n - 1) + 7] - sk.rig->joints[n - 1].y[1]) < 1e-12, "its template pose is the rig's", ch->id);
      check(np == sk.rig->n_parts && cm_body_capsules(b, caps) == np && cm_skeleton_parts(&sk, posed) == np, "its solid parts are the rig's", ch->id);
      for (q = 0; q < np; q++) {                            /* a capsule moved by its joint's move is the part where the pose has it */
        const double *c = caps + 9 * q, *e = posed[q].def->has_b ? posed[q].b : posed[q].a;
        double want[6], got[6]; int k, h;
        want[0] = -posed[q].a[2]; want[1] = posed[q].a[1]; want[2] = posed[q].a[0]; want[3] = -e[2]; want[4] = e[1]; want[5] = e[0];
        cm_joint_move(&sk, (int)c[0], mv);
        for (h = 0; h < 2; h++) for (k = 0; k < 3; k++) got[3 * h + k] = mv[k] * c[1 + 3 * h] + mv[4 + k] * c[2 + 3 * h] + mv[8 + k] * c[3 + 3 * h] + mv[12 + k];
        for (k = 0; k < 6; k++) if (fabs(got[k] - want[k]) > off) off = fabs(got[k] - want[k]);
        if (c[7] != posed[q].def->r || (int)c[0] != posed[q].def->joint) off = 1;
      }
      if (off >= 2e-5) printf("      off by %.3g\n", off);
      check(off < 2e-5, "a capsule moved by its joint's move is the part where the pose has it (the template's axes are kept to six places)", ch->id);
    }
    check(cm_body_points(b, 4, joint, local, NULL, pts) == 4 && fabs(pts[0] - sk.joint[0].o[0]) < 1e-12 && fabs(pts[7] - sk.joint[1].o[1]) < 1e-12, "a point at a joint is the joint", ch->id);
    check(cm_body_points(b, 4, joint, local, frame, pts) == 4 && fabs(pts[0] - (2 * sk.joint[0].o[2] + 5)) < 1e-12 && fabs(pts[1] - (2 * sk.joint[0].o[0] + 6)) < 1e-12 && fabs(pts[2] - (2 * sk.joint[0].o[1] + 7)) < 1e-12, "and through a frame", ch->id);
    joint[3] = n;
    check(cm_body_points(b, 4, joint, local, NULL, pts) == -1, "a joint the rig has not is refused", ch->id);
    cm_joint_move(&sk, 0, m0); cm_joint_move(&sk, 1, m1);
    for (i = 0; i < 3; i++) w[i] = 0.25 * (m0[i] * rest[3] + m0[4 + i] * rest[4] + m0[8 + i] * rest[5] + m0[12 + i]) + 0.75 * (m1[i] * rest[3] + m1[4 + i] * rest[4] + m1[8 + i] * rest[5] + m1[12 + i]);
    check(cm_body_skin(b, 2, rest, count, sj, weight, NULL, skin) == 2 && fabs(skin[3] - w[0]) < 1e-12 && fabs(skin[4] - w[1]) < 1e-12 && fabs(skin[5] - w[2]) < 1e-12, "a skin's corner is its joints' moves, weighed", ch->id);
    /* knocked down, it falls and lies; stood up, it stands */
    memset(v, 0, sizeof v); v[78] = 1;
    cm_body_step(b, v, 1.0 / 60); v[78] = 0; cm_body_step(b, v, 1.0 / 60);
    for (i = 0; i < 600; i++) cm_body_step(b, NULL, 1.0 / 60);
    cm_body_state(b, st);
    check(ch->legs == 0 ? fabs(st[3]) < 0.05 : st[5] == 2 && st[6] == 1, "knocked down it lies still", ch->id);
    check(cm_body_call(b, 9, NULL) == 1 && (cm_body_step(b, NULL, 1.0 / 60), cm_body_state(b, st), st[5] == 0), "and stands again", ch->id);
    /* what came with 0.30: the old count of events writes its 22 kinds and no more; the new one gives them all */
    {
      int ev2[CM_NEV + 1], k, all;
      for (k = 0; k <= CM_NEV; k++) ev2[k] = -7;
      cm_body_events(b, ev2);
      check(ev2[21] >= 0 && ev2[22] == -7, "the old count of events stops at its 22 kinds", ch->id);
      all = cm_body_events_n(b, ev2, CM_NEV);
      check(all == CM_NEV && ev2[CM_NEV - 1] >= 0 && ev2[CM_NEV] == -7, "the new one gives every kind", ch->id);
    }
    if (ch->kind == CM_BIPED) {
      /* a cup from a table, by one hand; then put on a shelf */
      double cup[3] = { 0, 0, 0 }, shelf[3] = { 0, 0, 0 }, it[5], k2 = ch->L / 0.92;
      int ev2[CM_NEV], took = 0, put = 0, had = 0;
      cm_body_reset(b); memset(v, 0, sizeof v);
      for (i = 0; i < 30; i++) cm_body_step(b, i == 0 ? v : NULL, 1.0 / 60);
      cup[0] = 0.50 * k2; cup[1] = 0.76 * k2; cup[2] = -0.10 * k2; shelf[0] = 0.45 * k2; shelf[1] = 1.30 * k2; shelf[2] = 0.2 * k2;
      check(cm_body_item(b, it) == 0, "nothing in the hand to begin with", ch->id);
      cm_body_take(b, cup, 0, CM_ITEM_TEACUP);
      for (i = 0; i < 150; i++) { cm_body_step(b, NULL, 1.0 / 60); cm_body_events_n(b, ev2, CM_NEV); took += ev2[CM_EV_TAKE - 1]; }
      had = cm_body_item(b, it);
      check(took == 1 && had == 1 && it[4] == CM_ITEM_TEACUP && it[3] == 1 && it[1] > 0.5 * k2, "a cup is taken from a table, by the nearer hand", ch->id);
      cm_body_put(b, shelf);
      for (i = 0; i < 150; i++) { cm_body_step(b, NULL, 1.0 / 60); cm_body_events_n(b, ev2, CM_NEV); put += ev2[CM_EV_PLACE - 1]; took += ev2[CM_EV_TAKE - 1]; }
      check(put == 1 && took == 1 && cm_body_item(b, it) == 0, "and put on a shelf", ch->id);
    }
    if (ch->jump_h != 0) {
      /* off a drop of a leg and a half: a fall, and a landing */
      int ev2[CM_NEV], falls = 0, hits = 0;
      cm_body_ground_waves(b, 0, NULL, 1, 2.5 * ch->L, -1.5 * ch->L); cm_body_reset(b);
      memset(v, 0, sizeof v); v[0] = 0.5 * ch->vmax;
      for (i = 0; i < 600; i++) { cm_body_step(b, i == 0 ? v : NULL, 1.0 / 60); cm_body_events_n(b, ev2, CM_NEV); falls += ev2[CM_EV_FALL - 1]; hits += ev2[CM_EV_IMPACT - 1]; }
      cm_body_state(b, st);
      check(falls == 1 && hits == 1 && st[0] > 2.5 * ch->L && fabs(st[4] - (ch->root_height - 1.5 * ch->L)) < 0.4 * ch->L, "off a drop it falls, lands and goes on", ch->id);
      cm_body_ground_flat(b); cm_body_reset(b);
    }
    /* a ground as a grid: it stands on it */
    {
      double grid[6] = { 1.0, 1.0, 1.0, 2.0, 2.0, 2.0 };
      check(cm_body_ground_grid(b, -5, -5, 10, 3, 2, grid) == 0 && cm_body_ground_grid(b, 0, 0, 0, 3, 2, grid) == -1, "a grid is taken, one of no size refused", ch->id);
      cm_body_reset(b); cm_body_step(b, NULL, 1.0 / 60); cm_body_state(b, st);
      check(st[4] > 1.4 && st[4] < 1.6 + 3 * ch->L, "on a ground one and a half up it stands one and a half up", ch->id);
      cm_body_ground_flat(b); cm_body_reset(b);
    }
    check(cm_body_ground_waves(b, 9, local, 0, 0, 0) == -1, "nine waves are too many", ch->id);
    free(b); bodies++;
  }
  {
    void *r = malloc((size_t)cm_body_size()), *h = malloc((size_t)cm_body_size());
    double st[8];
    int i;
    check(cm_body_init(r, "soldier", NULL) == 0 && cm_body_init(h, "horse", NULL) == 0 && cm_body_init(r, "unicorn", NULL) == -1, "who is there starts, who is not does not", "riding");
    cm_body_init(r, "soldier", NULL);
    check(cm_body_mount(r, h) == 1, "the soldier mounts the horse", "riding");
    for (i = 0; i < 60; i++) { cm_body_step(h, NULL, 1.0 / 60); cm_body_step(r, NULL, 1.0 / 60); }
    cm_body_state(r, st);
    check(st[5] == 6, "and rides", "riding");
    check(cm_body_call(r, 11, NULL) == 1 && (cm_body_step(r, NULL, 1.0 / 60), cm_body_state(r, st), st[5] == 0), "and gets down", "riding");
    free(r); free(h);
  }
  {
    /* what came with 0.31: water. A person walks in and swims; goes under when asked; a fish darts */
    void *p = malloc((size_t)cm_body_size()), *f = malloc((size_t)cm_body_size());
    double st[8], v[CM_NIN] = { 0 }, y0;
    int ev[CM_NEV], i, darts = 0;
    cm_body_init(p, "person", NULL);
    cm_body_ground_waves(p, 0, NULL, 1, -1e9, -3.0); cm_body_water(p, 1, 0.0); cm_body_reset(p);
    v[0] = 1.0;
    for (i = 0; i < 360; i++) cm_body_step(p, i == 0 ? v : NULL, 1.0 / 60);
    cm_body_state(p, st); y0 = st[4];
    check(st[5] == 3 && st[4] > -1.2 && st[4] < 0 && st[3] > 0.3, "in deep water a person swims at the surface", "water");
    cm_body_dive(p, 1.5);
    for (i = 0; i < 300; i++) cm_body_step(p, NULL, 1.0 / 60);
    cm_body_state(p, st);
    check(st[5] == 3 && st[4] < y0 - 0.5, "and goes under when asked", "water");
    cm_body_water(p, 0, 0.0); cm_body_step(p, NULL, 1.0 / 60); cm_body_state(p, st);
    check(st[5] != 3, "with the water gone it is on its feet", "water");
    cm_body_init(f, "fish", NULL);
    v[0] = 1.0; cm_body_step(f, v, 1.0 / 60); cm_body_dart(f);
    for (i = 0; i < 120; i++) { cm_body_step(f, NULL, 1.0 / 60); cm_body_events_n(f, ev, CM_NEV); darts += ev[CM_EV_DART - 1]; }
    cm_body_state(f, st);
    check(darts == 1 && st[5] == 3 && st[0] > 1.0, "a fish with no water given swims, and darts once when told", "water");
    free(p); free(f);
  }
  {
    /* what came with 0.33: people. The same seed is the same person; another is not; a point is looked at */
    void *a = malloc((size_t)cm_body_size()), *b = malloc((size_t)cm_body_size()), *d = malloc((size_t)cm_body_size());
    double v[CM_NIN] = { 0 }, ja[12 * CM_MAX_JOINTS], jb[12 * CM_MAX_JOINTS], jd[12 * CM_MAX_JOINTS], same = 0, other = 0, at[3] = { 3, 1.6, 3 };
    int i, k, n = 0, head = -1;
    cm_body_init(a, "person", NULL); cm_body_init(b, "person", NULL); cm_body_init(d, "person", NULL);
    cm_body_life(a, 1, 7); cm_body_life(b, 1, 7); cm_body_life(d, 1, 8);
    v[0] = 1.4;
    for (i = 0; i < 240; i++) {
      cm_body_step(a, i ? NULL : v, 1.0 / 60); cm_body_step(b, i ? NULL : v, 1.0 / 60); cm_body_step(d, i ? NULL : v, 1.0 / 60);
      n = cm_body_joints(a, ja); cm_body_joints(b, jb); cm_body_joints(d, jd);
      for (k = 0; k < 12 * n; k++) { same = fmax(same, fabs(ja[k] - jb[k])); other = fmax(other, fabs(ja[k] - jd[k])); }
    }
    check(n > 0 && same == 0 && other > 0.05, "two people with one seed are one person, with another seed another", "life");
    v[0] = 0; cm_body_reset(a); cm_body_look(a, at);
    for (i = 0; i < 120; i++) cm_body_step(a, i ? NULL : v, 1.0 / 60);
    n = cm_body_joints(a, ja);
    for (k = 0; k < n; k++) if (!strcmp(cm_body_joint_name(a, k), "Head")) head = k;
    /* (a joint's x axis is its right-hand side) */
    check(head >= 0 && fabs(atan2(-ja[12 * head + 3], ja[12 * head + 5]) - 0.785 * 0.85) < 0.05, "a point to look at turns the head towards it", "life");
    free(a); free(b); free(d);
  }
  {
    /* what came with 0.39: knocked down by a force and up again, over what lies about, on wings; a thick chest */
    void *p = malloc((size_t)cm_body_size()), *falls = malloc((size_t)cm_body_falls_size()), *wings = malloc((size_t)cm_body_wings_size());
    double v[CM_NIN4] = { 0 }, st[8], j[12 * CM_MAX_JOINTS], hap[11 * CM_MAX_EVENTS], low = 9, high = 0, push[13] = { 240, 0, 30, 0, 0, 0, 1, 0.5, 0, 0, 0, 1, 1 }, log[6] = { 3.0, 0, 0.2, 0.2, 1.7, 0.1 }, ice[4] = { 3.5, 0, 1.2, 0.05 }, wear[2] = { 3, 0 }, bulk[5] = { 0.24, 0.26, 0.25, 0.07, 0.06 }, wj[45];
    int i, k, n, ev[CM_NEV], thuds = 0, ups = 0, trips = 0, slips = 0, downs = 0, said = 0, c[4], ok = 1, *index;
    float *q, *m;
    cm_body_init(p, "person", NULL);
    check(cm_body_call(p, 20, push) == -1, "with no room for a fall he is not knocked down", "falls");
    cm_body_give_falls(p, falls); v[0] = 1.3; for (i = 0; i < 90; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
    check(cm_body_call(p, 20, push) == 4 && cm_body_hull(p, -1, NULL) > 20, "240 N s: he falls", "falls");
    for (i = 0; i < 600; i++) {
      cm_body_step(p, NULL, 1.0 / 60); cm_body_state(p, st); n = cm_body_joints(p, j); if (n < 0) ok = 0;
      if (st[5] == 7) { for (k = 0; k < n; k++) if (strcmp(cm_body_joint_name(p, k), "Carry") && strcmp(cm_body_joint_name(p, k), "Pack")) low = fmin(low, j[12 * k + 1]); }      /* (the places for a crate and for a pack are no part of him) */
      n = cm_body_happened(p, hap, CM_MAX_EVENTS); for (k = 0; k < n; k++) if (hap[11 * k] == CM_EV_THUD && hap[11 * k + 4] > 0) said++;
      cm_body_events_n(p, ev, CM_NEV); thuds += ev[CM_EV_THUD - 1]; ups += ev[CM_EV_UP - 1];
    }
    check(ok && thuds > 2 && said == thuds && ups == 1 && st[5] == 0 && low > 0 && low < 0.15, "meets the ground, no joint under it, and gets up again and walks on", "falls");
    cm_body_things(p, 1, log); cm_body_minds(p, 0, 1, 0.5, 0, 1, 1); cm_body_reset(p); v[0] = 3.0;
    for (i = 0; i < 600; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); cm_body_events_n(p, ev, CM_NEV); trips += ev[CM_EV_TRIP - 1]; ups += ev[CM_EV_UP - 1]; }
    check(trips >= 1 && ups == 2, "running he trips over a log he does not see, and gets up", "falls");
    cm_body_things(p, 0, NULL); cm_body_floor(p, 1, ice); cm_body_reset(p); v[0] = 1.8;
    for (i = 0; i < 300; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); cm_body_events_n(p, ev, CM_NEV); slips += ev[CM_EV_SLIP - 1]; downs += ev[CM_EV_DIE - 1]; }
    check(slips >= 1 && downs >= 1, "on ice he slips and falls", "falls");
    cm_body_floor(p, 0, NULL); cm_body_give_wings(p, wings); cm_body_reset(p); v[0] = 1.0;
    check(cm_body_call(p, 22, wear) == 1, "wings are put on", "wings");
    for (i = 0; i < 60; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
    check(cm_body_wing_counts(p, c) == 1 && c[0] > 100 && c[0] <= CM_WING_CORNERS && c[1] % 3 == 0 && c[1] <= CM_WING_INDEX && c[2] == 4 && c[3] == 3, "a wing has corners and faces", "wings");
    q = (float *)malloc((size_t)c[0] * 3 * sizeof *q); m = (float *)malloc((size_t)c[0] * 3 * sizeof *m); index = (int *)malloc((size_t)c[1] * sizeof *index);
    cm_body_wing_look(p, index, q); for (i = 0; i < c[1]; i++) if (index[i] < 0 || index[i] >= c[0]) ok = 0;
    check(cm_body_call(p, 23, NULL) == 1, "he takes off", "wings"); v[0] = 5; v[74] = 1; v[75] = 2;
    for (i = 0; i < 360; i++) {
      cm_body_step(p, i ? NULL : v, 1.0 / 60); cm_body_state(p, st); high = fmax(high, st[4]); if (cm_body_wing(p, i & 1, NULL, q, m, wj) != c[0]) ok = 0;
      for (k = 0; k < 3 * c[0]; k++) if (!(fabs(q[k]) < 1e4) || !(fabs(m[k]) < 1.01)) ok = 0;
    }
    check(ok && st[5] == 9 && high > 2, "and flies", "wings"); cm_body_call(p, 24, NULL); v[0] = 1;
    for (i = 0; i < 480; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
    cm_body_state(p, st); check(st[5] == 0 && cm_body_joints(p, j) > 0, "comes down and walks on", "wings");
    free(q); free(m); free(index);
    /* a thick chest: the hands are further out in front of it */
    { double a = 0, b = 0; int r; cm_body_init(p, "soldier", NULL); memset(v, 0, sizeof v); v[24] = 1; v[25] = 1;
      for (r = 0; r < 2; r++) { double *to = r ? &b : &a; int hd = -1, ch = -1; if (r) cm_body_bulk(p, bulk); cm_body_reset(p); for (i = 0; i < 120; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60); n = cm_body_joints(p, j); for (k = 0; k < n; k++) { if (!strcmp(cm_body_joint_name(p, k), "Hand_R")) hd = k; if (!strcmp(cm_body_joint_name(p, k), "Spine")) ch = k; } *to = hd >= 0 && ch >= 0 ? j[12 * hd] - j[12 * ch] : 0; }
      check(b > a + 0.05, "a thick chest holds the rifle further out", "bulk"); }
    free(p); free(falls); free(wings);
  }
  {      /* weight, a manner, things of his own, easing */
    void *p = malloc((size_t)cm_body_size());
    double v[CM_NIN2] = { 0 }, w[CM_NTHING], st[8], sp[2] = { 0, 0 }, wide[3], j[12 * 64], how[16] = { 1, 1, 1, 1, 0.5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0 }, far_ = 0;
    int i, r, k, n, ok = 1;
    v[24] = 1; v[25] = 1;
    for (r = 0; r < 2; r++) {
      cm_body_init(p, "soldier", NULL); v[0] = 5; if (r) { cm_body_weight(p, 1, 70, 25, 12); check(cm_body_thing_now(p, 0, w) == 1 && w[18] == 3.6, "a thing's numbers can be read", "things"); w[18] = 14; check(cm_body_thing(p, 0, w) == 1 && cm_body_thing(p, CM_PROPS, w) == 0, "and changed", "things"); }
      for (i = 0; i < 300; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
      cm_body_state(p, st); sp[r] = st[3];
    }
    check(sp[1] < sp[0] - 0.8, "with a pack, armour and a heavy rifle he is slower", "weight");
    for (r = 0; r < 3; r++) {
      double a = 0; cm_body_init(p, "person", NULL); v[0] = 1.4; if (r == 1) cm_body_manner(p, CM_MANNER_TRAINED_MAN, 1, NULL); if (r == 2) { how[7] = 1.6; cm_body_manner(p, 0, 1, how); } cm_body_reset(p);
      for (i = 0; i < 480; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); if (i < 240) continue; n = cm_body_joints(p, j); for (k = 0; k < n; k++) { const char *nm = cm_body_joint_name(p, k); if (!strcmp(nm, "Foot_R")) a += j[12 * k + 2]; if (!strcmp(nm, "Foot_L")) a -= j[12 * k + 2]; } }
      wide[r] = a / 240;
    }
    check(wide[1] > wide[0] + 0.02 && wide[2] > wide[0] + 0.02, "a trained man's feet are further apart, also with numbers of one's own", "manner");
    cm_body_init(p, "soldier", NULL); cm_body_ease(p, 1);
    for (i = 0; i < 600; i++) { v[0] = i % 150 < 90 ? 3 : 0; cm_body_step(p, v, 1.0 / 60); n = cm_body_joints(p, j); if (n < 0) ok = 0; for (k = 0; k < 12 * n; k++) if (!(fabs(j[k]) < 1e4)) ok = 0; }
    cm_body_state(p, st); n = cm_body_joints(p, j); far_ = fabs(j[0] - st[0]); check(ok && far_ < 0.3, "eased he goes where he goes", "ease"); cm_body_reset(p); cm_body_step(p, v, 1.0 / 60);
    for (i = 0; i < cm_character_count(); i++) { cm_body_init(p, cm_character_at(i)->id, NULL); cm_body_ease(p, 1); v[0] = 1; for (k = 0; k < 120; k++) cm_body_step(p, k ? NULL : v, 1.0 / 60); n = cm_body_joints(p, j); check(n > 0 && fabs(j[0]) < 100, "every body can be eased", cm_character_at(i)->id); }
    /* a gun at the shoulder, asked for from outside: where it is, a fore-end that is worked, rounds one by one, a head in a wide helmet */
    {
      double q[14 * 4], four[4] = { -0.10, 0.05, 0.50, 0.5 }, head[7] = { 0.15, -0.035, 0, 0.081, 0.26, 0.080, 0.124 }, thick[5] = { 0.27, 0.29, 0.36, 0.08, 0.12 }, y0 = 0, y1, most = 0, held = 0;
      int ev[CM_NEV], loaded = 0, pumps = 0;
      cm_body_init(p, "soldier", NULL); memset(v, 0, sizeof v); v[24] = 1; v[25] = 9; v[19] = 3; v[20] = 20; v[21] = 1.4;
      for (r = 0; r < 2; r++) {
        if (r) { four[0] = NAN; four[2] = NAN; check(cm_body_thing_hold(p, 8, four) == 1 && cm_body_thing_hold(p, CM_PROPS, four) == 0, "a gun's sights", "hold"); cm_body_bulk(p, thick); cm_body_head(p, head); }
        for (i = 0; i < 300; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
        n = cm_body_props(p, q, 4); check(n == 1 && q[0] == 8 && fabs(q[4]) > 0.99 && q[13] < 1e-3, "what is in his hands", "props"); if (r) y1 = q[2]; else y0 = q[2];
      }
      check(fabs(y1 - y0) > 0.02, "other sights and another head: another height", "head");
      v[23] = 1; cm_body_events_n(p, ev, CM_NEV); for (i = 0; i < 360; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); cm_body_props(p, q, 4); most = fmax(most, q[10]); } cm_body_events_n(p, ev, CM_NEV); pumps = ev[CM_EV_PUMP - 1];
      v[23] = 0; v[26] = 1; cm_body_step(p, v, 1.0 / 60); v[26] = 0; for (i = 0; i < 420; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); cm_body_props(p, q, 4); held += q[11]; } cm_body_events_n(p, ev, CM_NEV); loaded = ev[CM_EV_LOADED - 1];
      /* a gun with four barrels that take turns, and then all at once; blows with a blade that take him forward */
      {
        static const double four_at[12] = { 0.90, 0.03, -0.03, 0.90, 0.03, 0.03, 0.90, -0.03, -0.03, 0.90, -0.03, 0.03 };
        double at[24], e11[11 * 16], seen = 0, x0, st2[8];
        int k, m;
        check(cm_body_thing_bores(p, 0, 4, four_at, 1) == 1 && cm_body_thing_bores(p, 0, 9, four_at, 1) == 0, "a gun's barrels", "bores");
        v[23] = v[26] = 0; v[25] = 1; for (i = 0; i < 240; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
        v[23] = 1; for (i = 0; i < 60; i++) { cm_body_step(p, i ? NULL : v, 1.0 / 60); m = cm_body_happened(p, e11, 16); for (k = 0; k < m; k++) if (e11[11 * k] == CM_EV_FIRE) seen += pow(10, e11[11 * k + 3]); }
        check(cm_body_muzzles(p, 0, 1, at) == 4 && cm_body_muzzles(p, 0, 0, at) == 1 && seen >= 2222 && seen < 3334, "the barrels take turns", "turns");
        cm_body_thing_bores(p, 0, 4, four_at, 4); cm_body_step(p, NULL, 1.0 / 60); check(cm_body_muzzles(p, 0, 0, at) == 4 && fabs(sqrt((at[0] - at[6]) * (at[0] - at[6]) + (at[1] - at[7]) * (at[1] - at[7]) + (at[2] - at[8]) * (at[2] - at[8])) - 0.06) < 1e-9, "or all at once", "salvo");
        v[23] = 0; v[25] = 3; v[19] = 0; for (i = 0; i < 240; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
        cm_body_blows(p, 1, 1); cm_body_state(p, st2); x0 = st2[0]; v[54] = 1; cm_body_step(p, v, 1.0 / 60); v[54] = 0; for (i = 0; i < 240; i++) cm_body_step(p, i ? NULL : v, 1.0 / 60);
        cm_body_state(p, st2); check(fabs(fabs(st2[0] - x0) - 0.69) < 0.08, "a blow he goes on from", "go");
      }
      /* two who fight: a blow at the other one's head, which he sees coming and stops with his shield; once more, at one with empty hands */
      {
        void *o = malloc((size_t)cm_body_size());
        double head_at[3] = { 1.7, 1.62, 0 }, c[9], m[12], rods[10 * CM_MAX_RODS], what[2] = { -1, -1 }, due = 0;
        int wards, nr;
        for (wards = 0; wards < 2; wards++) {
          cm_body_init(p, "soldier", NULL); cm_body_init(o, "soldier", NULL); cm_body_place(p, 0, 0, 0); cm_body_place(o, 1.7, 0, 3.14159265358979); memset(v, 0, sizeof v); v[24] = 1; v[25] = 3;
          for (i = 0; i < 300; i++) {
            double t;
            v[54] = i == 180 ? 1 : 0; cm_body_strike_at(p, head_at); if (i) cm_body_near_body(p, o, 1);
            cm_body_step(p, v, 1.0 / 60); v[54] = 0;
            t = cm_body_coming(p, c); if (t > due) due = t;
            cm_body_parry(o, wards && t > 0 ? c : NULL, 0);
            if (cm_body_met(p, m)) { double h[3]; what[wards] = m[1]; for (k = 0; k < 3; k++) h[k] = 0.085 * m[10] * m[6 + k]; v[7] = 1; memcpy(v + 8, h, sizeof h); cm_body_hit_on(o, m[1] == CM_ROD_SHIELD ? 1 : 0); }
            v[24] = wards; cm_body_step(o, v, 1.0 / 60); v[24] = 1; v[7] = v[8] = v[9] = v[10] = 0;
          }
        }
        nr = cm_body_shapes(o, 1, rods, CM_MAX_RODS); for (k = 0, i = 0; i < nr; i++) if (rods[10 * i + 8] == CM_ROD_SHIELD) k++;
        check(what[1] == CM_ROD_SHIELD, "a blow is stopped by a shield", "ward"); check(what[0] == CM_ROD_HEAD, "or it lands where it was aimed", "aim");
        check(due > 0.2 && due < 0.7 && nr == 17 && k == 5, "a blow is seen coming, a body in simple shapes", "shapes");
        cm_body_near(p, 0, NULL); free(o);
      }
      check(pumps >= 14 && fabs(most - 0.105) < 0.003, "the fore-end is worked", "pump"); check(loaded >= 7 && held > 60, "loaded round by round, two a second", "load");
    }
    /* a sword held with both hands: drawn from its scabbard, with a cut or without one; the hands on its hilt; how it is held */
    for (r = 0; r < 2; r++) {
      double q[14 * 4], h[14], g[3], hand[2][3] = { { 0 } }, high[2] = { 0, 0 }, line = 0, a, d; int ev[CM_NEV], kit = r ? CM_KIT_KATANA : CM_KIT_LONGSWORD, told = 0, cuts = 0, hj[2] = { -1, -1 }; cm_held D;
      cm_thing_plain(r ? CM_PROP_KATANA : CM_PROP_LONGSWORD, &D);
      cm_body_init(p, "soldier", NULL); memset(v, 0, sizeof v); v[25] = kit; for (i = 0; i < 300; i++) cm_body_step(p, v, 1.0 / 60);
      check(cm_body_drawn(p) == 0 && cm_body_scabbard(p, h) == 1 && cm_body_props(p, q, 4) == 1 && q[0] == h[0] && q[13] > 0.99, "a sword at home in its scabbard", "scabbard");
      cm_body_events_n(p, ev, CM_NEV); v[24] = 1; v[54] = r ? CM_SWING_DRAW : 0;
      for (i = 0; i < 150; i++) {
        cm_body_step(p, v, 1.0 / 60); v[54] = 0; cm_body_scabbard(p, h); cm_body_props(p, q, 4);
        if (cm_body_drawn(p) < 0.7) { for (a = 0, k = 0; k < 3; k++) a += (h[1 + k] - q[1 + k]) * q[4 + k]; for (d = 0, k = 0; k < 3; k++) d += pow(h[1 + k] - q[1 + k] - a * q[4 + k], 2); line = fmax(line, sqrt(d)); }
      }
      cm_body_events_n(p, ev, CM_NEV); told = ev[CM_EV_SCABBARD - 1]; cuts = ev[CM_EV_STRIKE - 1]; n = cm_body_joints(p, j); for (k = 0; k < n; k++) for (i = 0; i < 2; i++) if (!strcmp(cm_body_joint_name(p, k), i ? "Hand_L" : "Hand_R")) hj[i] = k;
      check(told == 2 && cuts == r && cm_body_drawn(p) == 1 && line < 0.004, r ? "a katana is drawn with a cut" : "a longsword is drawn", "scabbard");
      for (i = 0; i < 2; i++) if (hj[i] >= 0) memcpy(hand[i], j + 12 * hj[i], sizeof hand[i]);
      for (i = 0; i < 2; i++) { for (k = 0; k < 3; k++) g[k] = q[1 + k] + q[4 + k] * (i ? D.fore[0] : D.grip[0]) - hand[i][k]; check(hj[i] >= 0 && sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) < 0.02, "both hands are on the hilt", i ? "left" : "right"); }
      for (k = 0; k < 2; k++) { cm_body_stance(p, k ? CM_STANCE_HIGH : CM_STANCE_LOW); for (i = 0; i < 90; i++) cm_body_step(p, v, 1.0 / 60); cm_body_props(p, q, 4); high[k] = q[5]; } check(high[1] > high[0] + 0.8, "held high and low", "stance");
      check(cm_body_reach_of(p, kit) > 0.9 && cm_body_reach_of(p, CM_KIT_RIFLE) == 0, "how far it reaches", "reach");
    }
    /* work with tools: where to stand for it, the blows, what is dug up and thrown, and a tool on the shoulder */
    for (r = 0; r < 4; r++) {
      static const double up_at[4][3] = { { 2, 1.02, 0.4 }, { 3, 0.8, -1 }, { 1.5, 0.1, 0 }, { 1.4, 0, 0.3 } }, in_to[4][3] = { { 0, -1, 0 }, { 0, -0.35, -1 }, { 0.3, -1, 0 }, { 0.42, -0.9, 0 } };
      static const double least[4] = { 14, 3, 4, 1.9 }, fast[4] = { 3, 7, 6, 0 };
      double w[19] = { 2 }, at[3], q[14 * 4], o[15], sp[9], n_of[6] = { 0 }, off = 0, quick = 0, tip[3]; int kit = CM_KIT_HAMMER + r, last = -1, one = 1; cm_held D; static const double end[4][2] = { { 0.315, -0.055 }, { 0.825, -0.115 }, { 0.855, -0.29 }, { 1.22, 0 } };
      cm_thing_plain(CM_PROP_HAMMER + r, &D); cm_body_init(p, r & 1 ? "person" : "soldier", NULL); memset(v, 0, sizeof v); v[24] = 1; v[25] = kit;
      check(cm_body_work_from(p, kit, up_at[r], in_to[r], -1, 0, 0, at) < 2.5 && hypot(at[0] - up_at[r][0], at[1] - up_at[r][2]) < 1.5, "where to stand for it", "from"); cm_body_place(p, at[0], at[1], at[2]);
      check(cm_body_work_spot(p, 0, sp) == 0, "with nothing in his hands there is no work", "spot"); for (i = 0; i < 120; i++) cm_body_step(p, v, 1.0 / 60); check(cm_body_work_spot(p, 0, sp) == 1 && cm_body_worked(p, o) == 0, "what he would work on", "spot");
      memcpy(w + 1, up_at[r], sizeof at); w[4] = 1; memcpy(w + 5, in_to[r], sizeof at); if (r == 3) { w[15] = 1; w[16] = 0.3; w[18] = -1.6; } cm_body_work(p, w);
      for (i = 0; i < 600; i++) {
        cm_body_step(p, v, 1.0 / 60);
        if (cm_body_worked(p, o)) {
          n_of[(int)o[0]]++; one &= o[1] == CM_PROP_HAMMER + r; if (o[0] == CM_WORK_HIT) quick = fmax(quick, o[9]);
          if (o[0] == CM_WORK_HIT && last != CM_WORK_SWING) one = 0;
          if (o[0] == CM_WORK_THROW) { double t = o[14]; off = fmax(off, hypot(o[3] + o[6] * t - 0.3, o[5] + o[8] * t + 1.6)); one &= last == CM_WORK_LIFT; }
          last = (int)o[0];
          if (o[0] == CM_WORK_HIT) { cm_body_props(p, q, 4); for (k = 0; k < 3; k++) tip[k] = q[1 + k] + q[4 + k] * end[r][0] + q[7 + k] * end[r][1] - up_at[r][k]; off = fmax(off, sqrt(tip[0] * tip[0] + tip[1] * tip[1] + tip[2] * tip[2])); }
        }
      }
      check(one && n_of[r == 3 ? CM_WORK_THROW : CM_WORK_HIT] >= least[r] && quick >= fast[r] && off < (r == 3 ? 0.05 : 0.16), "a tool at work", r == 0 ? "hammer" : r == 1 ? "axe" : r == 2 ? "pickaxe" : "shovel");
      cm_body_work(p, NULL); cm_body_stance(p, CM_STANCE_SHOULDER); for (i = 0; i < 180; i++) cm_body_step(p, v, 1.0 / 60); cm_body_props(p, q, 4); check(cm_body_worked(p, o) == 0 && (r == 0 || q[5] > 0.3), "and on his shoulder", "shoulder");
    }
    free(p);
  }
  printf("C interface for other languages (%s): %d characters, %d wrong\n", cm_version(), bodies, bad);
  return bad ? 1 : 0;
}
