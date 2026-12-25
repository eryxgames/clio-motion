/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Plays replays from spec/body/ through the whole C step (legs, upper body, weapons, actions) and compares every
   number of the pose, the count of each event and the sum of what the events carried, with the JavaScript reference.
     test_body spec/body/soldier_rifle.txt ... */
#include "clio_motion.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXW 8
#define MAXV 900
#define MAXLINE 20000
#define NIN 140

typedef struct { int n; double w[MAXW][4]; int wall; double wx, wh; int water; double level; int steps; double sx, rise, deep, top; } ground;
static double surface(double x, double z, void *user) { (void)x; (void)z; return ((const ground *)user)->level; }

/* how many steps of a flight a point d beyond its first edge has behind it */
static int steps_at(double d, double deep, int n) { return d < 0 ? 0 : (int)fmin(floor(d / deep) + 1, n); }
static double height(double x, double z, void *user) {
  const ground *g = (const ground *)user;
  double y = 0;
  int i;
  for (i = 0; i < g->n; i++) y += g->w[i][0] * sin(g->w[i][1] * x + g->w[i][2] * z + g->w[i][3]);
  y += g->wall && x > g->wx ? g->wh : 0;
  return y + (g->steps ? g->rise * (steps_at(x - g->sx, g->deep, g->steps) - steps_at(x - g->sx - (g->steps - 1) * g->deep - g->top, g->deep, g->steps)) : 0);
}
static int numbers(char *p, double *v, int most) {
  int n = 0;
  char *e;
  for (;;) { double x = strtod(p, &e); if (e == p || n >= most) break; v[n++] = x; p = e; }
  return n;
}
static void c3(double *d, const double *s) { d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; }
static void inputs(const double *v, cm_input *in) {
  const double *w = v + 19;
  memset(in, 0, sizeof *in);
  in->speed = v[0]; in->crouch = v[1]; in->steer = v[2]; in->has_heading = v[3] != 0; in->heading = v[4]; in->dir = v[5]; in->jump = v[6];
  in->has_hit = v[7] != 0; c3(in->hit, v + 8);
  in->has_move = v[11] != 0; in->move[0] = v[12]; in->move[1] = v[13];
  in->has_pounce = v[14] != 0; in->has_pounce_target = v[15] != 0; c3(in->pounce_target, v + 16);
  in->has_aim = (int)w[0]; c3(in->aim, w + 1);
  in->fire = w[4] != 0; in->armed = w[5] != 0; in->kit = (int)w[6]; in->reload = w[7] != 0;
  in->has_throw = (int)w[8]; c3(in->throw_target, w + 9);
  in->has_pickup = w[12] != 0; in->pickup_has_at = w[13] != 0; c3(in->pickup_at, w + 14);
  in->pickup_has_heading = w[17] != 0; in->pickup_heading = w[18]; in->pickup_has_size = w[19] != 0; c3(in->pickup_size, w + 20);
  in->putdown = w[23] != 0; in->guard = w[24] != 0; in->block = w[25] != 0;
  in->punch = (int)w[26]; in->has_punch_target = w[27] != 0; c3(in->punch_target, w + 28);
  in->has_track = w[31] != 0; c3(in->track, w + 32);
  in->swing = (int)w[35];
  in->bite = (int)w[36]; c3(in->bite_target, w + 37); in->pinch = (int)w[40]; c3(in->pinch_target, w + 41);
  in->sting = (int)w[44]; c3(in->sting_target, w + 45); in->grab = (int)w[48]; c3(in->grab_target, w + 49); in->ink = w[52] != 0;
  in->has_depth = w[53] != 0; in->depth = w[54]; in->has_height = w[55] != 0; in->height = w[56]; in->climb = w[57] != 0; in->drop = w[58] != 0;
  in->die = (int)w[59]; c3(in->die_impulse, w + 60);
  in->take = w[63] != 0; c3(in->take_at, w + 64); in->take_hand = (int)w[67]; in->take_item = (int)w[68];
  in->place = w[69] != 0; c3(in->place_at, w + 70);
  in->dive = w[73]; in->dart = w[74] != 0;
  in->has_look = w[75] != 0; memcpy(in->look, w + 76, 3 * sizeof(double)); in->low = w[79]; in->pickup_mass = w[80]; in->swing_pace = w[81]; in->swing_go = w[82] != 0;
  w += 83;
  in->has_swing_target = w[0] != 0; c3(in->swing_target, w + 1); in->has_parry = w[4] == 1; c3(in->parry_at, w + 5); c3(in->parry_dir, w + 8); in->has_parry_blade = w[11] != 0; c3(in->parry_blade, w + 12); in->parry_by = (int)w[15]; in->hit_on = (int)w[16]; in->stance = (int)w[18];
  w += 19;
  in->work = (int)w[0]; c3(in->work_at, w + 1); in->work_has_into = w[4] != 0; c3(in->work_into, w + 5); in->work_rate = w[8]; in->work_has_hold = w[9] != 0; c3(in->work_hold, w + 10); in->work_has_deep = w[13] != 0; in->work_deep = w[14]; in->work_has_to = w[15] != 0; c3(in->work_to, w + 16);
}
static void put3(double *v, int *n, const double *p) { v[(*n)++] = p[0]; v[(*n)++] = p[1]; v[(*n)++] = p[2]; }

/* every number of the pose in the order the reference writes them: keys in alphabetical order at every level */
static int flatten(const cm_pose *P, double *v) {
  int n = 0, i, j, b = P->body, up = b == CM_BODY_BIPED || b == CM_BODY_MECH, hd = b == CM_BODY_BIPED || b == CM_BODY_BEAST || b == CM_BODY_QUAD;
  if (b == CM_BODY_FISH || b == CM_BODY_WORM || b == CM_BODY_BLOB) {
    /* the bodies with no legs: axis crouch eye [eyes] [fins: dorsal left right tail] heading jaw lean mounts mouth pack pitch
       [pts r] [radii] [roll] root [side] [size: long tall wide] [spine] [swim] [tongue] up */
    const cm_mount_pose *m = &P->mount[0];
    put3(v, &n, P->axis); v[n++] = P->base.crouch; put3(v, &n, P->eye);
    if (b == CM_BODY_BLOB) { put3(v, &n, P->eyes[0]); put3(v, &n, P->eyes[1]); }
    if (b == CM_BODY_FISH) { static const int order[4] = { 1, 3, 2, 0 }; for (i = 0; i < 4; i++) { put3(v, &n, P->fins[order[i]][0]); put3(v, &n, P->fins[order[i]][1]); } }
    v[n++] = P->base.heading; v[n++] = P->jaw; v[n++] = P->lean;
    put3(v, &n, m->base); put3(v, &n, m->dir); v[n++] = m->flash; put3(v, &n, m->joint); v[n++] = m->side; put3(v, &n, m->tip);
    put3(v, &n, P->mouth); v[n++] = P->pack; v[n++] = P->base.pitch;
    if (b == CM_BODY_BLOB) { for (i = 0; i < CM_BLOB_N; i++) put3(v, &n, P->blob_pts[i]); v[n++] = P->blob_r; }
    if (b == CM_BODY_WORM) for (i = 0; i <= P->n_spine; i++) v[n++] = P->radii[i];
    if (b == CM_BODY_FISH) v[n++] = P->roll;
    put3(v, &n, P->base.root);
    if (b != CM_BODY_FISH) put3(v, &n, P->side);
    if (b == CM_BODY_BLOB) put3(v, &n, P->blob_size);
    else for (i = 0; i <= P->n_spine; i++) put3(v, &n, P->spine[i]);
    if (b == CM_BODY_FISH) v[n++] = P->swimming;
    if (b == CM_BODY_WORM) v[n++] = P->tongue;
    put3(v, &n, P->up);
    return n;
  }
  if (b == CM_BODY_BEAST) v[n++] = P->alert;
  if (b == CM_BODY_BIPED) for (i = 0; i < 2; i++) { put3(v, &n, P->arm[i].elbow); put3(v, &n, P->arm[i].hand); put3(v, &n, P->arm[i].shoulder); v[n++] = P->arm[i].side; }
  for (i = 0; i < P->n_arms; i++) for (j = 0; j < 7; j++) put3(v, &n, P->arms[i][j]);
  if (!up) { put3(v, &n, P->axis); put3(v, &n, P->back); }
  if (P->has_carry && !P->climbing) { put3(v, &n, P->carry.c); put3(v, &n, P->carry.f); v[n++] = P->carry.held; put3(v, &n, P->carry.side); put3(v, &n, P->carry.size); put3(v, &n, P->carry.u); }
  if (b == CM_BODY_BIPED && !P->climbing && !P->down && !P->swimming) v[n++] = P->cheek;
  if (up) put3(v, &n, P->chest);
  for (i = 0; i < P->n_claws; i++) {
    const cm_claw_pose *c = &P->claw[i];
    put3(v, &n, c->elbow); put3(v, &n, c->finger_a); put3(v, &n, c->finger_b); v[n++] = c->open; put3(v, &n, c->shoulder); v[n++] = c->side; put3(v, &n, c->tip); put3(v, &n, c->wrist);
  }
  v[n++] = P->base.crouch;
  if (b == CM_BODY_OCTO || b == CM_BODY_ARTHRO || b == CM_BODY_SPIDER) { put3(v, &n, P->dome); put3(v, &n, P->eye); }
  if (up) put3(v, &n, P->f);
  if (b == CM_BODY_BEAST) v[n++] = P->flex;
  if (P->flying) v[n++] = 1;
  if (!up) put3(v, &n, P->front);
  if (hd) put3(v, &n, P->gaze);
  if (b == CM_BODY_BIPED && !P->climbing && !P->down && !P->swimming) { v[n++] = P->grenade_held; put3(v, &n, P->grenade); }
  if (hd) put3(v, &n, P->head);
  v[n++] = P->base.heading;
  if (P->has_look) put3(v, &n, P->hside);
  if (P->has_item) { put3(v, &n, P->item.c); v[n++] = P->item.hand; v[n++] = P->item.kind; }
  if (b == CM_BODY_BEAST) v[n++] = P->jaw;
  v[n++] = P->lean;
  for (i = 0; i < P->base.legs; i++) {
    const cm_leg_pose *l = &P->base.leg[i];
    put3(v, &n, l->ankle); put3(v, &n, l->ball); if (l->has_foot) put3(v, &n, l->heel);
    put3(v, &n, l->hip); put3(v, &n, l->knee); v[n++] = l->planted; v[n++] = l->side;
    if (l->has_target) put3(v, &n, l->target);
    if (l->has_foot) put3(v, &n, l->toe);
  }
  if (P->has_look) put3(v, &n, P->look);
  if (P->has_mantle) { put3(v, &n, P->mantle_c); v[n++] = P->mantle_r; put3(v, &n, P->mantle_tip); }
  for (i = 0; i < P->n_mounts; i++) { const cm_mount_pose *m = &P->mount[i]; put3(v, &n, m->base); put3(v, &n, m->dir); v[n++] = m->flash; put3(v, &n, m->joint); v[n++] = m->side; put3(v, &n, m->tip); }
  if (b == CM_BODY_BEAST || b == CM_BODY_QUAD) put3(v, &n, P->neck);
  v[n++] = P->pack; v[n++] = P->base.pitch;
  for (i = 0; i < P->n_props; i++) {
    const cm_prop_pose *w = &P->prop[i];
    put3(v, &n, w->body); if (w->has_bore) v[n++] = w->bore; put3(v, &n, w->dir); v[n++] = w->flash; if (w->has_fore) put3(v, &n, w->fore);
    put3(v, &n, w->grip); put3(v, &n, w->grip_low); v[n++] = w->load; put3(v, &n, w->mag_a); put3(v, &n, w->mag_b); if (w->meets > 0) v[n++] = w->meets; put3(v, &n, w->muzzle); put3(v, &n, w->o); v[n++] = w->stow; put3(v, &n, w->up); v[n++] = w->work;
  }
  for (i = 0; i < P->n_reins; i++) { put3(v, &n, P->reins[i][0]); put3(v, &n, P->reins[i][1]); }
  put3(v, &n, P->base.root);
  if (P->has_sheath) { put3(v, &n, P->sheath.dir); put3(v, &n, P->sheath.end); v[n++] = P->sheath.held; put3(v, &n, P->sheath.o); put3(v, &n, P->sheath.up); }
  if ((up || hd) && !P->climbing && !(b == CM_BODY_BIPED && P->swimming)) put3(v, &n, P->side);
  if (P->swimming) v[n++] = 1;
  if (!up && b != CM_BODY_SPIDER && !P->no_tail) put3(v, &n, P->tail);
  for (i = 0; i < P->n_tail_pts; i++) put3(v, &n, P->tail_pts[i]);
  if (P->has_thorax) { put3(v, &n, P->thorax[0]); put3(v, &n, P->thorax[1]); }
  if (up) put3(v, &n, P->u); else put3(v, &n, P->up);
  for (i = 0; i < P->n_wings; i++) { const cm_wing_pose *w = &P->wing[i]; v[n++] = w->chord; put3(v, &n, w->mid); put3(v, &n, w->root); v[n++] = w->side; put3(v, &n, w->t1); put3(v, &n, w->t2); put3(v, &n, w->tip); }
  return n;
}
static int tally_slot(int type) {
  switch (type) {
    case CM_EV_FIRE: return 0; case CM_EV_RELOAD: return 1; case CM_EV_LOADED: return 2; case CM_EV_THROW: return 3; case CM_EV_GRAB: return 4; case CM_EV_PUTDOWN: return 5;
    case CM_EV_PUNCH: return 6; case CM_EV_STRIKE: return 7; case CM_EV_LAND: return 8; case CM_EV_JUMP: return 9; case CM_EV_HIT: return 10; case CM_EV_DROP: return 11;
    case CM_EV_BITE: return 12; case CM_EV_POUNCE: return 13; case CM_EV_PINCH: return 14; case CM_EV_STING: return 15; case CM_EV_INK: return 16;
    case CM_EV_GRIP: return 17; case CM_EV_TOP: return 18; case CM_EV_DIE: return 19; case CM_EV_MOUNT: return 20; case CM_EV_DISMOUNT: return 21;
    case CM_EV_TAKE: return 22; case CM_EV_PLACE: return 23; case CM_EV_FALL: return 24; case CM_EV_BUMP: return 25; case CM_EV_IMPACT: return 26;
    case CM_EV_SPLASH: return 27; case CM_EV_DART: return 28; case CM_EV_PUMP: return 29; case CM_EV_MET: return 30; case CM_EV_SCABBARD: return 31; case CM_EV_WORK: return 32;
  }
  return -1;
}

/* the sum of every number an event carries, as the reference adds them up */
static double carried(const cm_event *e) {
  double s3 = 0;
  switch (e->type) {
    case CM_EV_LAND: return e->leg + e->x + e->y + e->z + e->hd + e->side;
    case CM_EV_FIRE: return e->gun + e->kind;
    case CM_EV_RELOAD: case CM_EV_LOADED: return e->gun;
    case CM_EV_THROW: s3 = e->pos[0] + e->pos[1] + e->pos[2] + e->vel[0] + e->vel[1] + e->vel[2] + e->point[0] + e->point[1] + e->point[2]; return s3;
    case CM_EV_PUTDOWN: return e->pos[0] + e->pos[1] + e->pos[2] + e->hd;
    case CM_EV_PUNCH: return e->hand + e->pos[0] + e->pos[1] + e->pos[2] + e->vel[0] + e->vel[1] + e->vel[2] + e->miss;
    case CM_EV_STRIKE: return e->pos[0] + e->pos[1] + e->pos[2] + e->point[0] + e->point[1] + e->point[2] + e->vel[0] + e->vel[1] + e->vel[2];
    case CM_EV_BITE: return e->pos[0] + e->pos[1] + e->pos[2] + e->vel[0] + e->vel[1] + e->vel[2] + e->miss;
    case CM_EV_POUNCE: return e->pos[0] + e->pos[1] + e->pos[2];
    case CM_EV_PINCH: case CM_EV_GRAB: return e->pos[0] + e->pos[1] + e->pos[2] + e->hand + e->miss;
    case CM_EV_STING: return e->pos[0] + e->pos[1] + e->pos[2] + e->miss;
    case CM_EV_INK: return e->pos[0] + e->pos[1] + e->pos[2] + e->vel[0] + e->vel[1] + e->vel[2];
    case CM_EV_DROP: return e->pos[0] + e->pos[1] + e->pos[2] + e->hd;
    case CM_EV_GRIP: return e->hand;
    case CM_EV_PUMP: return e->gun + e->way + e->kind;
    case CM_EV_SCABBARD: return e->way;
    case CM_EV_WORK: s3 = e->hand + e->pos[0] + e->pos[1] + e->pos[2] + e->x + e->y + e->z + e->speed + e->hard; if (e->kind == CM_WORK_THROW) s3 += e->vel[0] + e->vel[1] + e->vel[2] + e->last + (e->way ? e->point[0] + e->point[1] + e->point[2] : 0); return s3;
    case CM_EV_MET: return e->pos[0] + e->pos[1] + e->pos[2] + e->vel[0] + e->vel[1] + e->vel[2] + e->speed + e->hard + e->over;
    case CM_EV_TAKE: case CM_EV_PLACE: return e->pos[0] + e->pos[1] + e->pos[2] + e->hand + e->kind;
    case CM_EV_BUMP: return e->x + e->y + e->z + e->over + e->speed;
    case CM_EV_IMPACT: return e->speed + e->drop + e->hard;
    case CM_EV_SPLASH: return e->pos[0] + e->pos[1] + e->pos[2] + e->speed + e->drop;
  }
  return s3;
}

/* The live skeleton of a pose boiled down to a few numbers, as tools/golden.js does it (skeletonLine). */
static int skeleton_numbers(cm_skeleton *sk, double *v) {
  static cm_part parts[CM_MAX_PARTS];
  int n = 0, i, e, np = cm_skeleton_parts(sk, parts);
  double p1 = 0, ok = 0, ol = 0, mv = 0, m[16];
  for (i = 0; i < sk->n; i++) {
    const cm_joint *f = &sk->joint[i];
    v[n++] = f->o[0] + 0.7 * f->o[1] + 0.3 * f->o[2];
    v[n++] = 0.9 * f->x[0] + 0.5 * f->x[1] + 0.2 * f->x[2] + 0.4 * f->y[0] + f->y[1] + 0.6 * f->y[2] + 0.3 * f->z[0] + 0.8 * f->z[1] + 1.1 * f->z[2];
  }
  for (i = 0; i < np; i++) p1 += ((i % 7) + 1) * (parts[i].a[0] + 0.7 * parts[i].a[1] + 0.3 * parts[i].a[2] + (parts[i].def->has_b ? 0.5 * parts[i].b[0] + 0.9 * parts[i].b[1] + 0.4 * parts[i].b[2] : 0));
  cm_parts_order(parts, np, sk->heading, 0.0, 0);
  for (i = 0; i < np; i++) { ok += parts[i].key * ((i % 5) + 1); ol += parts[i].level * ((i % 3) + 1); }
  for (i = 0; i < sk->n; i++) { cm_joint_move(sk, i, m); for (e = 0; e < 16; e++) mv += m[e] * ((e % 4) + 1); }
  v[n++] = p1 / np; v[n++] = ok; v[n++] = ol; v[n++] = mv / sk->n;
  return n;
}
static int sk_samples = 0, sk_bad = 0, sk_shown = 0;
static double sk_worst = 0;

/* a ladder as the replay gives it: rung k is at y0 + k * spacing + amp * sin(freq * k + phase) */
typedef struct { double y0, spacing, amp, freq, phase; } rungs;
static double rung(int k, void *user) { const rungs *r = (const rungs *)user; return r->y0 + k * r->spacing + r->amp * sin(r->freq * k + r->phase); }

/* Two who face each other: what one sees coming while he wards, and what he has been struck by; the other one's body for his blade to meet */
typedef struct { int seen, has_ward, ward_blade, has_blow, blow_on; double at[3], dir[3], blade[3], blow[3]; cm_rod rods[CM_MAX_RODS]; } facing;
static void face(facing *f, cm_input *in, int parry, int near_kind, const cm_state *other, const cm_character *och, const cm_pose *opose, const cm_rod *things, int n_things) {
  if (parry == 2) { double a[3], d[3], b[3]; if (cm_coming(other, a, d, b) > 0) { f->has_ward = 1; c3(f->at, a); c3(f->dir, d); c3(f->blade, b); } in->has_parry = f->has_ward; in->has_parry_blade = 1; c3(in->parry_at, f->at); c3(in->parry_dir, f->dir); c3(in->parry_blade, f->blade); }
  else f->has_ward = 0;
  in->near_ = 0; in->n_near = 0;
  if (near_kind == 1) { in->near_ = things; in->n_near = n_things; } else if (near_kind == 2 && opose) { in->n_near = cm_shapes(och, opose, 1, f->rods); in->near_ = f->rods; }
  if (f->has_blow) { in->has_hit = 1; c3(in->hit, f->blow); in->hit_on = f->blow_on; f->has_blow = 0; }
}
static void struck(const cm_state *S, facing *f) {
  int k, i;
  for (k = 0; k < S->n_events; k++) { const cm_event *e = &S->events[k]; if (e->type == CM_EV_MET && e->gun == 1) { f->has_blow = 1; for (i = 0; i < 3; i++) f->blow[i] = 0.085 * e->hard * e->vel[i]; f->blow_on = e->part == CM_ROD_SHIELD ? 1 : e->part == CM_ROD_SWORD ? 2 : 3; } }
}

static int play(const char *path, int *samples, double *worst) {
  static char line[MAXLINE];
  static double v[MAXV], got[MAXV];
  static cm_state S, Sm;                        /* Sm: the mount, in a run with a rider */
  static cm_pose P, Pm;
  static cm_skeleton SK;
  static char kline[MAXLINE], spath[1024];
  static double kv[MAXV], kgot[MAXV];
  FILE *kf = 0;
  int ksample = -1, kn = 0, nsample = 0;
  char krig[64];
  FILE *f = fopen(path, "r");
  char id[64], name[64];
  int hz, steps, every, i = 0, k, n, bad = 0, shown = 0, tally[33], pend = 0;
  rungs lr;
  cm_ladder ladder;
  ground g;
  const cm_character *ch, *mch = 0, *fch = 0;
  cm_input in, min, fin;
  static cm_state Sf; static cm_pose Pf; static cm_rod things[16]; static facing fc[2]; int n_things = 0, parry[2] = { 0, 0 }, near_kind[2] = { 0, 0 }, has_pf = 0, has_p = 0;      /* 0: he, 1: the other one */
  cm_style style = CM_STYLE;
  static cm_character own; static cm_held held[CM_PROPS]; static double eased[100000];
  int seed = 0, manner = 0, changed = 0; double much = 1;
  long next_step = -1;
  double pending[NIN] = { 0 }, evsum = 0;
  if (!f) return -1;
  if (!fgets(line, MAXLINE, f) || sscanf(line, "# %63s %63s %d %d %d", id, name, &hz, &steps, &every) != 5) { fclose(f); return -1; }
  ch = cm_character_find(name);
  if (!ch || !fgets(line, MAXLINE, f) || line[0] != 'g') { fclose(f); return -1; }
  n = numbers(line + 1, v, MAXV);
  memset(&g, 0, sizeof g); memset(tally, 0, sizeof tally); memset(&ladder, 0, sizeof ladder); memset(&lr, 0, sizeof lr);
  g.n = (int)v[0];
  if (g.n > MAXW || n < 4 + 4 * g.n) { fclose(f); return -1; }
  for (k = 0; k < g.n; k++) memcpy(g.w[k], v + 1 + 4 * k, 4 * sizeof(double));
  g.wall = v[1 + 4 * g.n] != 0; g.wx = v[2 + 4 * g.n]; g.wh = v[3 + 4 * g.n];
  if (n > 6 + 4 * g.n && v[6 + 4 * g.n] != 0) { const double *q = v + 7 + 4 * g.n; g.sx = q[0]; g.rise = q[1]; g.deep = q[2]; g.steps = (int)q[3]; g.top = q[4]; }
  g.water = v[4 + 4 * g.n] != 0; g.level = v[5 + 4 * g.n];
  cm_state_init(&S, ch, height, &g);
  if (g.water) cm_set_water(&S, surface, &g);
  /* what the live skeleton must make of every third sample: ../skeleton/<the same name> */
  memset(&SK, 0, sizeof SK);
  {
    const char *slash = strrchr(path, '/'), *base = slash ? slash + 1 : path;
    int dl = slash ? (int)(slash - path) : 0;
    if (dl >= 5 && !strncmp(path + dl - 5, "/body", 5) && dl + strlen(base) + 16 < sizeof spath) {
      sprintf(spath, "%.*s/skeleton/%s", dl - 5, path, base);
      kf = fopen(spath, "r");
    }
  }
#define NEXT_K() do { ksample = -1; while (kf && fgets(kline, MAXLINE, kf)) { int used = 0; if (kline[0] == 'k' && sscanf(kline + 1, "%d %63s %d%n", &ksample, krig, &kn, &used) == 3) { kn = numbers(kline + 1 + used, kv, MAXV); break; } ksample = -1; } } while (0)
  NEXT_K();
  memset(&in, 0, sizeof in); memset(&min, 0, sizeof min); memset(&fin, 0, sizeof fin); memset(fc, 0, sizeof fc);
  while (i < steps) {
    if (next_step < 0 && fgets(line, MAXLINE, f)) {
      if (line[0] == 'i') { n = numbers(line + 1, v, MAXV); if (n < NIN + 1) { fclose(f); return -1; } next_step = (long)v[0]; memcpy(pending, v + 1, NIN * sizeof(double)); pend = 'i'; }
      else if (line[0] == 'c') { n = numbers(line + 1, v, MAXV); if (n < 2) { fclose(f); return -1; } next_step = (long)v[0]; memset(pending, 0, sizeof pending); memcpy(pending, v + 1, (size_t)(n - 1) * sizeof(double)); pend = 'c'; }
      else if (line[0] == 'l') { n = numbers(line + 1, v, MAXV); if (n < 6) { fclose(f); return -1; } ladder.x = v[0]; ladder.y0 = v[1]; ladder.spacing = v[2]; ladder.rung = rung; ladder.user = &lr; lr.y0 = v[1]; lr.spacing = v[2]; lr.amp = v[3]; lr.freq = v[4]; lr.phase = v[5]; continue; }
      else if (line[0] == 's') { n = numbers(line + 1, v, MAXV); if (n < 9) { fclose(f); return -1; } style.bounce = v[0]; style.stride = v[1]; style.arm = v[2]; style.lean = v[3]; style.step = v[4]; style.snap = v[5]; style.still = v[6]; style.life = v[7]; seed = (int)v[8]; if (n > 12) { style.weight = v[9]; style.ease = v[10]; manner = (int)v[11]; much = v[12]; } changed = 1; continue; }
      else if (line[0] == 'o' || line[0] == 'h') {
        n = numbers(line + 1, v, MAXV); if (ch != &own) { own = *ch; ch = &own; memset(held, 0, sizeof held); } changed = 1;
        if (line[0] == 'o') { own.mass = v[0]; own.burden_back = v[1]; own.burden_body = v[2]; }
        else {
          cm_held *h = &held[(int)v[0]];
          if (n < 31) { fclose(f); return -1; }
          cm_thing_plain((int)v[0], h); own.held = held;
          h->len = v[1]; h->body = v[2]; h->grip[0] = v[3]; h->grip[1] = v[4]; h->grip_low[0] = v[5]; h->grip_low[1] = v[6]; h->has_fore = v[7] != 0; h->fore[0] = v[8]; h->fore[1] = v[9];
          h->mag_a[0] = v[10]; h->mag_a[1] = v[11]; h->mag_b[0] = v[12]; h->mag_b[1] = v[13]; h->kick = v[14]; h->rise = v[15]; h->rounds = (int)v[16]; h->reload = v[17]; h->seat = v[18];
          h->mass = v[19]; h->feed = v[20]; h->com[0] = v[21]; h->com[1] = v[22]; h->back = v[23]; h->pump = v[24]; h->wheel = v[25]; h->rate = v[26];
          h->butt = v[27]; h->eye = v[28]; h->near_ = v[29]; h->each = v[30];
          if (n > 32) { int bi; h->n_bores = (int)v[31]; for (bi = 0; bi < h->n_bores && bi < 8; bi++) memcpy(h->bores[bi], v + 32 + 3 * bi, sizeof h->bores[bi]); h->salvo = (int)v[32 + 3 * h->n_bores]; }
        }
        continue;
      }
      else if (line[0] == 'm') { if (sscanf(line + 1, "%63s", name) != 1 || !(mch = cm_character_find(name))) { fclose(f); return -1; } cm_state_init(&Sm, mch, height, &g); continue; }
      else if (line[0] == 'f') { double at[3]; if (sscanf(line + 1, "%63s %lf %lf %lf", name, at, at + 1, at + 2) != 4 || !(fch = cm_character_find(name))) { fclose(f); return -1; } cm_state_init(&Sf, fch, height, &g); cm_place(&Sf, fch, height, &g, at[0], at[1], at[2]); continue; }
      else if (line[0] == 'n') { int q; n = numbers(line + 1, v, MAXV); n_things = (int)v[0]; if (n_things > 16 || n < 1 + 9 * n_things) { fclose(f); return -1; } for (q = 0; q < n_things; q++) { const double *w = v + 1 + 9 * q; c3(things[q].a, w); c3(things[q].b, w + 3); things[q].r = w[6]; things[q].give = w[7]; things[q].what = (int)w[8]; things[q].who = 0; } continue; }
      else if (line[0] == 'q') { n = numbers(line + 1, v, MAXV); if (n < NIN + 1) { fclose(f); return -1; } next_step = (long)v[0]; memcpy(pending, v + 1, NIN * sizeof(double)); pend = 'q'; }
      else if (line[0] == 'j') { n = numbers(line + 1, v, MAXV); if (n < NIN + 1) { fclose(f); return -1; } next_step = (long)v[0]; memcpy(pending, v + 1, NIN * sizeof(double)); pend = 'j'; }
      else if (line[0] == 'd') { n = numbers(line + 1, v, MAXV); if (n < 2) { fclose(f); return -1; } next_step = (long)v[0]; memset(pending, 0, sizeof pending); memcpy(pending, v + 1, (size_t)(n - 1) * sizeof(double)); pend = 'd'; }
      else if (line[0] == 'p') next_step = steps + 1;
    }
    if (changed) {      /* what the header lines said about him: he starts as that */
      changed = 0; cm_state_init(&S, ch, height, &g); if (g.water) cm_set_water(&S, surface, &g);
      cm_set_seed(&S, (unsigned)seed); if (manner) cm_set_manner(&S, cm_manner_of(manner), much);
      if (style.ease > 0) { if ((size_t)cm_ease_size() > sizeof eased) { fclose(f); return -1; } cm_give_ease(&S, eased); }
    }
    if (next_step == i && (pend == 'c' || pend == 'd')) {
      cm_state *T = pend == 'd' ? &Sm : &S;         /* d: a call on the mount */
      const cm_character *tc = pend == 'd' ? mch : ch;
      switch ((int)pending[0]) {
        case 1: cm_enter_swim(T, tc); break; case 2: cm_leave_swim(T, tc, height, &g); break; case 3: cm_enter_fly(T, tc); break; case 4: cm_leave_fly(T, tc, height, &g); break;
        case 5: cm_enter_ladder(T, tc, &ladder); break; case 6: cm_leave_ladder(T, tc, height, &g); break; case 7: cm_grab_ledge(T, tc, pending + 1); break;
        case 8: cm_place(T, tc, height, &g, pending[1], pending[2], pending[3]); break; case 9: cm_stand(T, tc, height, &g); break;
        case 10: cm_mount_up(&S, ch, &Sm, mch); break; case 11: cm_dismount(&S, ch, height, &g); break;
      }
      next_step = -1; continue;
    }
    if (next_step == i) { inputs(pending, pend == 'j' ? &min : pend == 'q' ? &fin : &in); if (pend != 'j') { parry[pend == 'q'] = (int)pending[106]; near_kind[pend == 'q'] = (int)pending[119]; } next_step = -1; continue; }
    /* the mount is stepped first, then its rider */
    if (mch) { if (cm_step(&Sm, mch, &min, &style, height, &g, 1.0 / hz, &Pm) != 0) { fclose(f); return -1; } Sm.n_events = 0; }
    if (fch) {
      cm_input x = fin; face(&fc[1], &x, parry[1], near_kind[1], &S, ch, has_p ? &P : 0, things, n_things);
      if (cm_step(&Sf, fch, &x, &style, height, &g, 1.0 / hz, &Pf) != 0) { fclose(f); return -1; }
      has_pf = 1; struck(&Sf, &fc[0]); Sf.n_events = 0;
    }
    { cm_input x = in; if (fch || n_things) face(&fc[0], &x, parry[0], near_kind[0], &Sf, fch, has_pf ? &Pf : 0, things, n_things); if (cm_step(&S, ch, &x, &style, height, &g, 1.0 / hz, &P) != 0) { fclose(f); return -1; } has_p = 1; if (fch) struck(&S, &fc[1]); }
    for (k = 0; k < S.n_events; k++) { int t = tally_slot(S.events[k].type); if (t >= 0) tally[t]++; evsum += carried(&S.events[k]); }
    S.n_events = 0;
    if (i % every == every - 1) {
      int ng, nw;
      double err = 0;
      if (line[0] != 'p') { fclose(f); return -1; }
      nw = numbers(line + 1, v, MAXV) - 1;
      ng = flatten(&P, got);
      for (k = 0; k < 33; k++) got[ng++] = tally[k];
      got[ng++] = evsum; got[ng++] = S.mode;
      (*samples)++;
      if (ng != nw || ng != (int)v[0]) { bad++; if (!shown++) printf("%s: sample at step %d has %d values, expected %d\n", id, i + 1, ng, nw); }
      else {
        int at = 0;
        for (k = 0; k < ng; k++) { double e = fabs(got[k] - v[k + 1]) / (1 + fabs(v[k + 1])); if (!(e <= err)) { err = e; at = k; } }
        if (!(err <= 1e-6)) { bad++; if (!shown++) printf("%s: step %d value %d of %d: got %.12g, expected %.12g\n", id, i + 1, at, ng, got[at], v[at + 1]); }
        else if (err > *worst) *worst = err;
      }
      if (ksample == nsample) {
        int nj = cm_skeleton_step(ch, &P, &SK), ng2 = nj > 0 ? skeleton_numbers(&SK, kgot) : 0, at = 0;
        double e2 = 0;
        sk_samples++;
        if (nj <= 0 || strcmp(SK.rig->name, krig) || ng2 != kn) { sk_bad++; if (!sk_shown++) printf("%s: skeleton sample %d: rig %s with %d numbers, expected %s with %d\n", id, nsample, nj > 0 ? SK.rig->name : "none", ng2, krig, kn); }
        else {
          for (k = 0; k < kn; k++) { double e = fabs(kgot[k] - kv[k]) / (1 + fabs(kv[k])); if (!(e <= e2)) { e2 = e; at = k; } }
          if (!(e2 <= 1e-6)) { sk_bad++; if (!sk_shown++) printf("%s: skeleton sample %d, %s %s: got %.12g, expected %.12g\n", id, nsample, at < 2 * nj ? SK.rig->joints[at / 2].name : "", at < 2 * nj ? (at % 2 ? "(axes)" : "(place)") : at == 2 * nj ? "parts" : at == 2 * nj + 1 ? "draw order" : at == 2 * nj + 2 ? "shade" : "moves", kgot[at], kv[at]); }
          else if (e2 > sk_worst) sk_worst = e2;
        }
        NEXT_K();
      }
      nsample++;
      next_step = -1;
    }
    i++;
  }
  fclose(f);
  if (kf) fclose(kf);
  return bad;
}

int main(int argc, char **argv) {
  int a, runs = 0, wrong = 0, samples = 0;
  double worst = 0;
  for (a = 1; a < argc; a++) {
    int bad = play(argv[a], &samples, &worst);
    runs++;
    if (bad < 0) { printf("%s: cannot be read\n", argv[a]); wrong++; }
    else if (bad) wrong++;
  }
  printf("C whole body: %d replays, %d samples, %d replays wrong, largest difference %.3g\n", runs, samples, wrong, worst);
  printf("C live skeleton: %d samples, %d wrong, largest difference %.3g\n", sk_samples, sk_bad, sk_worst);
  if (sk_bad || !sk_samples) wrong++;
  if (!runs) printf("FAILED: no recorded runs were found. Run this from the c folder of the repository: it reads ../spec.\n");
  return wrong || !runs ? 1 : 0;
}
