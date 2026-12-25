/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   CLIo Motion, for other languages: a body behind calls that take and give plain numbers (see clio_motion.h). */
#include "clio_motion.h"
#include <stddef.h>
#include <math.h>
#include <string.h>

#define MAXW 8
#define MAXWET 32

typedef struct cm_body {
  const cm_character *ch;
  cm_state S;
  cm_pose P;
  cm_skeleton sk;
  int has_pose, sk_n;                    /* sk_n: the skeleton's joints for this pose (0: not worked out yet) */
  cm_style style;
  cm_input in;
  int ground;                            /* 0 flat, 1 waves, 2 a grid */
  int nw, wall; double w[MAXW][4], wx, wh;
  int steps; double sx, rise, deep, top; /* stairs on the waves: up from sx, and down again */
  double gx0, gz0, gcell; int gnx, gnz; const double *gh;
  cm_ladder ladder; double rungs[5];     /* y0 spacing amp freq phase */
  struct cm_body *mount;
  int tally[CM_NEV];
  int seed, looks; double look_at[3];    /* a person's own ways; a point to look at */
  int has_water, dart; double water_level, dive;      /* a level water surface; a fish's burst at the next step; how far under a swimmer wants to be */
  int take, take_hand, take_item, put; double take_at[3], put_at[3];      /* asked for the next step */
  void *falls, *wings;                   /* room given for them */
  cm_character own; cm_bulk bulk;        /* the character with a surface or a build of its own */
  int n_things, n_wet; cm_thing things[CM_MAX_THINGS]; double wet[MAXWET][4]; int has_minds; cm_minds minds;
  int n_last;                            /* events of the last step */
  int dressed; cm_wings_now W;
  int aims, wards, ward_by, hits_on, n_near, has_met, works, has_worked; double strike_at[3], ward[9], met[12], work[19], worked[15]; cm_rod near_[64];      /* where his blows go, what comes at him, what his blade can meet, and what it met */
  double low, parcel, pace; int go, stance;                                      /* how far the muzzle points down with nothing to aim at */
  int manner; cm_manner how; double much;          /* 0 none, else how */
  int has_bulk, eases; double bulk_in[5]; cm_held held[CM_PROPS];      /* things of his own (len 0: the built-in one) */
} cm_body;
/* the room for easing lies behind the body itself (cm_body_size) */
static size_t body_room(void) { return (sizeof(cm_body) + 15) / 16 * 16; }
static double floor_hold(double x, double z, void *user) {
  const cm_body *b = (const cm_body *)user;
  int i;
  for (i = 0; i < b->n_wet; i++) { double dx = x - b->wet[i][0], dz = z - b->wet[i][1]; if (dx * dx + dz * dz < b->wet[i][2] * b->wet[i][2]) return b->wet[i][3]; }
  return 0.7;
}
/* the character is the library's until something about it is changed */
static cm_character *own_ch(cm_body *b) { if (b->ch != &b->own) { b->own = *b->ch; b->ch = &b->own; } return &b->own; }
/* the surface's points lie behind the room for falls */
static size_t falls_room(void) { return ((size_t)cm_falls_size() + 15) / 16 * 16; }
static cm_hull_point *hull_room(cm_body *b) { return (cm_hull_point *)(void *)((char *)b->falls + falls_room()); }
static void own_hull(cm_body *b, int n) {
  if (n < 0) n = cm_hull_of(b->ch, hull_room(b));
  if (n > 0 || b->ch->hull) { cm_character *c = own_ch(b); c->hull = n > 0 ? hull_room(b) : 0; c->n_hull = n > 0 ? n : 0; }
}

/* how many steps of a flight a point d beyond its first edge has behind it */
static int steps_at(double d, double deep, int n) { return d < 0 ? 0 : (int)fmin(floor(d / deep) + 1, n); }
static double height(double x, double z, void *user) {
  const cm_body *b = (const cm_body *)user;
  if (b->ground == 1) {
    double y = 0;
    int i;
    for (i = 0; i < b->nw; i++) y += b->w[i][0] * sin(b->w[i][1] * x + b->w[i][2] * z + b->w[i][3]);
    y += b->wall && x > b->wx ? b->wh : 0;
    return y + (b->steps ? b->rise * (steps_at(x - b->sx, b->deep, b->steps) - steps_at(x - b->sx - (b->steps - 1) * b->deep - b->top, b->deep, b->steps)) : 0);
  }
  if (b->ground == 2) {
    double u = (x - b->gx0) / b->gcell, v = (z - b->gz0) / b->gcell, fu, fv;
    int i, j;
    const double *h = b->gh;
    if (u < 0) u = 0; else if (u > b->gnx - 1) u = b->gnx - 1;
    if (v < 0) v = 0; else if (v > b->gnz - 1) v = b->gnz - 1;
    i = (int)u; j = (int)v;
    if (i > b->gnx - 2) i = b->gnx - 2;
    if (j > b->gnz - 2) j = b->gnz - 2;
    if (i < 0) i = 0;
    if (j < 0) j = 0;
    fu = u - i; fv = v - j;
    if (b->gnx < 2) fu = 0;
    if (b->gnz < 2) fv = 0;
    {
      int i1 = b->gnx < 2 ? i : i + 1, j1 = b->gnz < 2 ? j : j + 1;
      double a = h[j * b->gnx + i] * (1 - fu) + h[j * b->gnx + i1] * fu, c = h[j1 * b->gnx + i] * (1 - fu) + h[j1 * b->gnx + i1] * fu;
      return a * (1 - fv) + c * fv;
    }
  }
  return 0.0;
}
static double rung(int k, void *user) {
  const double *r = (const double *)user;
  return r[0] + k * r[1] + r[2] * sin(r[3] * k + r[4]);
}
static void c3(double *d, const double *s) { d[0] = s[0]; d[1] = s[1]; d[2] = s[2]; }

CM_API void cm_input_from_numbers(const double *v, cm_input *in) {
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
}
/* work with a tool, 19 numbers (NULL: none) */
static void work_numbers(const double *w, cm_input *in) {
  in->work = w ? (int)w[0] : 0; if (!w) return;
  c3(in->work_at, w + 1); in->work_has_into = w[4] != 0; c3(in->work_into, w + 5); in->work_rate = w[8]; in->work_has_hold = w[9] != 0; c3(in->work_hold, w + 10);
  in->work_has_deep = w[13] != 0; in->work_deep = w[14]; in->work_has_to = w[15] != 0; c3(in->work_to, w + 16);
}
/* The same with the numbers that came after 0.29: n says how many there are. Past CM_NIN come take, its place (3),
   hand and item, then place and its place (3): CM_NIN2 numbers in all. */
CM_API void cm_input_from_numbers_n(const double *v, int n, cm_input *in) {
  cm_input_from_numbers(v, in);
  if (n >= CM_NIN2) {
    const double *x = v + CM_NIN;
    in->take = x[0] != 0; c3(in->take_at, x + 1); in->take_hand = (int)x[4]; in->take_item = (int)x[5];
    in->place = x[6] != 0; c3(in->place_at, x + 7);
  }
  if (n >= CM_NIN3) { in->dive = v[CM_NIN2]; in->dart = v[CM_NIN2 + 1] != 0; }
  if (n >= CM_NIN4) { in->has_look = v[CM_NIN3] != 0; c3(in->look, v + CM_NIN3 + 1); }
  if (n >= CM_NIN5) { in->low = v[CM_NIN4]; in->pickup_mass = v[CM_NIN4 + 1]; }
  if (n >= CM_NIN6) { in->swing_pace = v[CM_NIN5]; in->swing_go = v[CM_NIN5 + 1] != 0; }
  if (n >= CM_NIN7) {
    const double *x = v + CM_NIN6;
    in->has_swing_target = x[0] != 0; c3(in->swing_target, x + 1); in->has_parry = x[4] != 0; c3(in->parry_at, x + 5); c3(in->parry_dir, x + 8); in->has_parry_blade = x[11] != 0; c3(in->parry_blade, x + 12); in->parry_by = (int)x[15]; in->hit_on = (int)x[16];
  }
  if (n >= CM_NIN8) in->stance = (int)v[CM_NIN7];
  if (n >= CM_NIN9) work_numbers(v + CM_NIN8, in);
}
static double body_water(double x, double z, void *user) { (void)x; (void)z; return ((const cm_body *)user)->water_level; }

CM_API const char *cm_version(void) { return CM_VERSION; }
CM_API int cm_body_size(void) { return (int)(body_room() + (size_t)cm_ease_size()); }

CM_API void cm_body_reset(void *body) {
  cm_body *b = (cm_body *)body;
  cm_state_init(&b->S, b->ch, height, b);
  if (b->has_water) cm_set_water(&b->S, body_water, b);
  if (b->seed) cm_set_seed(&b->S, (unsigned)b->seed);
  memset(&b->P, 0, sizeof b->P); memset(&b->sk, 0, sizeof b->sk); memset(&b->in, 0, sizeof b->in); memset(b->tally, 0, sizeof b->tally);
  b->in.armed = 1;
  b->has_pose = 0; b->sk_n = 0; b->mount = 0; b->n_last = 0; b->dressed = 0;
  if (b->falls) cm_give_falls(&b->S, b->falls);
  if (b->wings) cm_give_wings(&b->S, b->wings);
  cm_set_things(&b->S, b->things, b->n_things); cm_set_friction(&b->S, b->n_wet ? floor_hold : 0, b);
  if (b->has_minds) cm_set_minds(&b->S, &b->minds);
  if (b->manner) cm_set_manner(&b->S, &b->how, b->much);
  if (b->style.ease > 0) cm_give_ease(&b->S, (char *)b + body_room());
}
CM_API int cm_body_init(void *body, const char *character, const double *style) {
  cm_body *b = (cm_body *)body;
  const cm_character *ch = cm_character_find(character);
  if (!ch) return -1;
  memset(b, 0, sizeof *b);
  b->ch = ch;
  b->style = CM_STYLE;
  if (style) { b->style.bounce = style[0]; b->style.stride = style[1]; b->style.arm = style[2]; b->style.lean = style[3]; b->style.step = style[4]; b->style.snap = style[5]; b->style.still = style[6]; }
  cm_body_reset(b);
  return 0;
}
CM_API void cm_body_ground_flat(void *body) { ((cm_body *)body)->ground = 0; }
CM_API int cm_body_ground_waves(void *body, int n, const double *waves, int has_wall, double wall_x, double wall_h) {
  cm_body *b = (cm_body *)body;
  if (n < 0 || n > MAXW) return -1;
  if (n) memcpy(b->w, waves, (size_t)n * 4 * sizeof(double));
  b->nw = n; b->wall = has_wall != 0; b->wx = wall_x; b->wh = wall_h; b->steps = 0; b->ground = 1;
  return 0;
}
CM_API int cm_body_ground_steps(void *body, double x, double rise, double deep, int n, double top) {
  cm_body *b = (cm_body *)body;
  if (n < 0 || !(deep > 0) || !(top >= 0)) return -1;
  if (b->ground != 1) { b->nw = 0; b->wall = 0; b->ground = 1; }
  b->sx = x; b->rise = rise; b->deep = deep; b->steps = n; b->top = top;
  return 0;
}
CM_API int cm_body_ground_grid(void *body, double x0, double z0, double cell, int nx, int nz, const double *heights) {
  cm_body *b = (cm_body *)body;
  if (nx < 1 || nz < 1 || !(cell > 0) || !heights) return -1;
  b->gx0 = x0; b->gz0 = z0; b->gcell = cell; b->gnx = nx; b->gnz = nz; b->gh = heights; b->ground = 2;
  return 0;
}
CM_API void cm_body_place(void *body, double x, double z, double heading) {
  cm_body *b = (cm_body *)body;
  cm_place(&b->S, b->ch, height, b, x, z, heading);
  b->sk_n = 0;
}
/* Something small, taken with one hand at the next step: at is a point of the world; hand 0 (the body chooses),
   1 (the right) or 2 (the left); item one of CM_ITEM_... . And putting it down again. Each is for one step. */
CM_API void cm_body_take(void *body, const double *at, int hand, int item) {
  cm_body *b = (cm_body *)body;
  b->take = 1; c3(b->take_at, at); b->take_hand = hand; b->take_item = item;
}
/* Water: a level surface at that height (has 0: none; a fish is then in water everywhere). It stays through a reset. */
CM_API void cm_body_water(void *body, int has, double level) {
  cm_body *b = (cm_body *)body;
  b->has_water = has != 0; b->water_level = level;
  cm_set_water(&b->S, b->has_water ? body_water : 0, b);
}
/* A swimmer: how far under the surface it wants to be, in metres (0: at the surface), from now on. A fish: a burst of speed, at the next step. */
CM_API void cm_body_dive(void *body, double metres) { ((cm_body *)body)->dive = metres; }
CM_API void cm_body_dart(void *body) { ((cm_body *)body)->dart = 1; }
/* People: how alive (0..1), and whose ways (a whole number; 0: the average person's). Both stay through a reset. */
CM_API void cm_body_life(void *body, double amount, int seed) {
  cm_body *b = (cm_body *)body;
  b->style.life = amount;
  if (seed != b->seed) { b->seed = seed; cm_set_seed(&b->S, (unsigned)seed); }
}
/* A point to look at without aiming at it, from now on. NULL: wherever the body likes. */
CM_API void cm_body_look(void *body, const double *at) {
  cm_body *b = (cm_body *)body;
  b->looks = at != 0; if (at) c3(b->look_at, at);
}
CM_API void cm_body_put(void *body, const double *at) {
  cm_body *b = (cm_body *)body;
  b->put = 1; c3(b->put_at, at);
}
CM_API int cm_body_step(void *body, const double *in, double dt) {
  cm_body *b = (cm_body *)body;
  int k;
  if (in) cm_input_from_numbers(in, &b->in);
  b->in.take = b->take; c3(b->in.take_at, b->take_at); b->in.take_hand = b->take_hand; b->in.take_item = b->take_item;
  b->in.place = b->put; c3(b->in.place_at, b->put_at);
  b->take = 0; b->put = 0;
  b->in.low = b->low; b->in.pickup_mass = b->parcel; b->in.swing_pace = b->pace; b->in.swing_go = b->go; b->in.dive = b->dive; b->in.dart = b->dart; b->dart = 0;
  b->in.has_look = b->looks; c3(b->in.look, b->look_at);
  b->in.has_swing_target = b->aims; c3(b->in.swing_target, b->strike_at); b->in.has_parry = b->wards; b->in.has_parry_blade = b->ward[6] != 0 || b->ward[7] != 0 || b->ward[8] != 0; c3(b->in.parry_at, b->ward); c3(b->in.parry_dir, b->ward + 3); c3(b->in.parry_blade, b->ward + 6); b->in.parry_by = b->ward_by;
  b->in.stance = b->stance; b->in.hit_on = b->hits_on; b->hits_on = 0; b->in.near_ = b->near_; b->in.n_near = b->n_near; b->has_met = b->has_worked = 0; work_numbers(b->works ? b->work : 0, &b->in);
  if (cm_step(&b->S, b->ch, &b->in, &b->style, height, b, dt, &b->P) != 0) return -1;
  for (k = 0; k < b->S.n_events; k++) { int t = b->S.events[k].type; if (t >= 1 && t <= CM_NEV) b->tally[t - 1]++; }
  for (k = 0; k < b->S.n_events; k++) if (b->S.events[k].type == CM_EV_MET && !b->has_met) {
    const cm_event *e = &b->S.events[k];
    b->has_met = 1; b->met[0] = e->kind; b->met[1] = e->part; b->met[2] = e->gun; c3(b->met + 3, e->pos); c3(b->met + 6, e->vel); b->met[9] = e->speed; b->met[10] = e->hard; b->met[11] = e->over;
  }
  for (k = 0; k < b->S.n_events; k++) if (b->S.events[k].type == CM_EV_WORK) {
    const cm_event *e = &b->S.events[k];
    b->has_worked = 1; b->worked[0] = e->kind; b->worked[1] = e->gun; b->worked[2] = e->hand; c3(b->worked + 3, e->pos); c3(b->worked + 6, e->vel); b->worked[9] = e->speed; b->worked[10] = e->hard; c3(b->worked + 11, e->point); b->worked[14] = e->last;
  }
  b->dressed = b->wings ? cm_dress(&b->S, b->ch, &b->style, dt, &b->W) : 0;
  for (; k < b->S.n_events; k++) { int t = b->S.events[k].type; if (t >= 1 && t <= CM_NEV) b->tally[t - 1]++; }      /* (wings that open or close) */
  b->n_last = b->S.n_events; b->S.n_events = 0;
  b->has_pose = 1; b->sk_n = 0;
  return 0;
}
CM_API int cm_body_call(void *body, int call, const double *args) {
  cm_body *b = (cm_body *)body;
  cm_state *S = &b->S;
  const cm_character *ch = b->ch;
  b->sk_n = 0;
  switch (call) {
    case 1: return cm_enter_swim(S, ch);
    case 2: return cm_leave_swim(S, ch, height, b);
    case 3: return cm_enter_fly(S, ch);
    case 4: return cm_leave_fly(S, ch, height, b);
    case 5:
      if (!args) return -1;
      b->ladder.x = args[0]; b->ladder.y0 = args[1]; b->ladder.spacing = args[2]; b->ladder.rung = rung; b->ladder.user = b->rungs;
      b->rungs[0] = args[1]; b->rungs[1] = args[2]; b->rungs[2] = args[3]; b->rungs[3] = args[4]; b->rungs[4] = args[5];
      return cm_enter_ladder(S, ch, &b->ladder);
    case 6: cm_leave_ladder(S, ch, height, b); return 1;
    case 7: return args ? cm_grab_ledge(S, ch, args) : -1;
    case 8: if (!args) return -1; cm_place(S, ch, height, b, args[0], args[1], args[2]); return 1;
    case 9: cm_stand(S, ch, height, b); return 1;
    case 11: b->mount = 0; return cm_dismount(S, ch, height, b);
    case 20: case 21: {
      cm_knock k;
      const double *r = call == 20 ? args + 8 : args;
      if (!args || !b->falls) return -1;
      cm_knock_init(&k); k.rise.has_to = r[0] != 0; k.rise.to = r[1]; k.rise.way = (int)r[2]; k.rise.pace = r[3]; k.rise.leave = r[4] == 0;
      if (call == 21) return cm_get_up(S, ch, &k.rise, height, b);
      c3(k.push, args); k.where = (int)args[3]; k.out = args[4] != 0; k.mass = args[5]; k.steady = args[6]; k.up = args[7];
      return cm_knock_down(S, ch, &k, height, b);
    }
    case 22: return args && b->wings ? cm_wear_wings(S, ch, (int)args[0], args[1]) : -1;
    case 23: return cm_take_off(S, ch);
    case 24: return cm_land(S);
  }
  return -1;
}
CM_API int cm_body_mount(void *rider, void *mount) {
  cm_body *r = (cm_body *)rider, *m = (cm_body *)mount;
  int ok = cm_mount_up(&r->S, r->ch, &m->S, m->ch);
  if (ok) r->mount = m;
  r->sk_n = 0;
  return ok;
}
CM_API void cm_body_state(const void *body, double out[8]) {
  const cm_body *b = (const cm_body *)body;
  out[0] = b->S.px; out[1] = b->S.pz; out[2] = b->S.h; out[3] = b->S.v; out[4] = b->S.y; out[5] = b->S.mode;
  out[6] = b->has_pose && b->P.down && (cm_lies_still(&b->S) || (b->S.mode == CM_MODE_RAGDOLL && b->S.rag.asleep)) ? 1 : 0; out[7] = b->S.kit;
}
/* The first 22 kinds, as in every version up to 0.29 (a caller built for those has room for no more). */
CM_API void cm_body_events(void *body, int *out) {
  cm_body *b = (cm_body *)body;
  memcpy(out, b->tally, 22 * sizeof b->tally[0]);
  memset(b->tally, 0, sizeof b->tally);
}
/* Up to n kinds; the answer is how many kinds there are (CM_NEV). */
CM_API int cm_body_events_n(void *body, int *out, int n) {
  cm_body *b = (cm_body *)body;
  if (n > CM_NEV) n = CM_NEV;
  if (n > 0) memcpy(out, b->tally, (size_t)n * sizeof b->tally[0]);
  memset(b->tally, 0, sizeof b->tally);
  return CM_NEV;
}
/* The small thing in a hand: 0 if there is none, else 1 with out = x y z, hand (0 right, 1 left), kind. */
CM_API int cm_body_item(const void *body, double out[5]) {
  const cm_body *b = (const cm_body *)body;
  if (!b->has_pose || !b->P.has_item) return 0;
  c3(out, b->P.item.c); out[3] = b->P.item.hand; out[4] = b->P.item.kind;
  return 1;
}
static int skeleton(cm_body *b) {
  if (!b->has_pose) return -1;
  if (!b->sk_n) { int n = cm_skeleton_step(b->ch, &b->P, &b->sk); b->sk_n = n > 0 ? n : -1; }
  return b->sk_n;
}
CM_API const char *cm_body_rig(void *body) {
  cm_body *b = (cm_body *)body;
  return skeleton(b) > 0 ? b->sk.rig->name : "";
}
CM_API int cm_body_joints(void *body, double *out) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b), j;
  for (j = 0; j < n; j++) { const cm_joint *f = &b->sk.joint[j]; c3(out + 12 * j, f->o); c3(out + 12 * j + 3, f->x); c3(out + 12 * j + 6, f->y); c3(out + 12 * j + 9, f->z); }
  return n;
}
CM_API int cm_body_moves(void *body, double *out) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b), j;
  for (j = 0; j < n; j++) cm_joint_move(&b->sk, j, out + 16 * j);
  return n;
}
CM_API const char *cm_body_joint_name(void *body, int j) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b);
  return j >= 0 && j < n ? b->sk.rig->joints[j].name : "";
}
CM_API int cm_body_joint_parent(void *body, int j) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b);
  return j >= 0 && j < n ? b->sk.rig->joints[j].parent : -1;
}
CM_API int cm_body_rest(void *body, double *out) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b), j;
  for (j = 0; j < n; j++) { const cm_rig_joint *t = &b->sk.rig->joints[j]; c3(out + 12 * j, t->o); c3(out + 12 * j + 3, t->x); c3(out + 12 * j + 6, t->y); c3(out + 12 * j + 9, t->z); }
  return n;
}
CM_API int cm_body_capsules(void *body, double *out) {
  cm_body *b = (cm_body *)body;
  int n = skeleton(b), j, i, np;
  cm_skeleton t;
  cm_part parts[CM_MAX_PARTS];
  if (n < 0) return -1;
  np = b->sk.rig->n_parts;
  if (!out) return np;
  memset(&t, 0, sizeof t);
  t.rig = b->sk.rig; t.n = n;
  for (j = 0; j < n; j++) { const cm_rig_joint *r = &t.rig->joints[j]; c3(t.joint[j].o, r->o); c3(t.joint[j].x, r->x); c3(t.joint[j].y, r->y); c3(t.joint[j].z, r->z); }
  cm_skeleton_parts(&t, parts);
  for (i = 0; i < np; i++) {                              /* the pose's axes to glTF's: (-z, y, x) */
    const cm_part *q = &parts[i];
    const double *e = q->def->has_b ? q->b : q->a;
    double *o = out + 9 * i;
    o[0] = q->def->joint; o[1] = -q->a[2]; o[2] = q->a[1]; o[3] = q->a[0]; o[4] = -e[2]; o[5] = e[1]; o[6] = e[0]; o[7] = q->def->r; o[8] = (double)q->def->color;
  }
  return np;
}
static void framed(const double *f, double x, double y, double z, double *out) {
  if (!f) { out[0] = x; out[1] = y; out[2] = z; return; }
  out[0] = f[0] * x + f[1] * y + f[2] * z + f[9];
  out[1] = f[3] * x + f[4] * y + f[5] * z + f[10];
  out[2] = f[6] * x + f[7] * y + f[8] * z + f[11];
}
CM_API int cm_body_points(void *body, int n, const int *joint, const double *local, const double *frame, double *out) {
  cm_body *b = (cm_body *)body;
  int nj = skeleton(b), k;
  if (nj < 0) return -1;
  for (k = 0; k < n; k++) {
    const double *l = local + 3 * k;
    const cm_joint *f;
    if (joint[k] < 0 || joint[k] >= nj) return -1;
    f = &b->sk.joint[joint[k]];
    framed(frame, f->o[0] + f->x[0] * l[0] + f->y[0] * l[1] + f->z[0] * l[2], f->o[1] + f->x[1] * l[0] + f->y[1] * l[1] + f->z[1] * l[2],
           f->o[2] + f->x[2] * l[0] + f->y[2] * l[1] + f->z[2] * l[2], out + 3 * k);
  }
  return n;
}
CM_API int cm_body_skin(void *body, int n, const double *rest, const int *count, const int *joint, const double *weight,
                        const double *frame, double *out) {
  cm_body *b = (cm_body *)body;
  static const double none[16] = { 0 };
  double m[CM_MAX_JOINTS][16];
  int nj = skeleton(b), k, c, at = 0, j;
  if (nj < 0) return -1;
  for (j = 0; j < nj; j++) cm_joint_move(&b->sk, j, m[j]);
  for (k = 0; k < n; k++) {
    const double *p = rest + 3 * k;
    double x = 0, y = 0, z = 0;
    for (c = 0; c < count[k]; c++, at++) {
      const double *a = joint[at] >= 0 && joint[at] < nj ? m[joint[at]] : none, wgt = weight[at];
      x += wgt * (a[0] * p[0] + a[4] * p[1] + a[8] * p[2] + a[12]);
      y += wgt * (a[1] * p[0] + a[5] * p[1] + a[9] * p[2] + a[13]);
      z += wgt * (a[2] * p[0] + a[6] * p[1] + a[10] * p[2] + a[14]);
    }
    framed(frame, x, y, z, out + 3 * k);
  }
  return n;
}
CM_API int cm_body_falls_size(void) { return (int)(falls_room() + CM_MAX_HULL * sizeof(cm_hull_point)); }
CM_API void cm_body_give_falls(void *body, void *room) {
  cm_body *b = (cm_body *)body;
  if (!room && b->falls) own_hull(b, 0);
  b->falls = room; cm_give_falls(&b->S, room);
  if (room) own_hull(b, -1);
}
CM_API int cm_body_wings_size(void) { return cm_wings_size(); }
CM_API void cm_body_give_wings(void *body, void *room) { cm_body *b = (cm_body *)body; b->wings = room; b->dressed = 0; cm_give_wings(&b->S, room); }
CM_API void cm_body_things(void *body, int n, const double *things) {
  cm_body *b = (cm_body *)body;
  int i;
  if (n > CM_MAX_THINGS) n = CM_MAX_THINGS;
  for (i = 0; i < n; i++) { const double *t = things + 6 * i; cm_thing *o = &b->things[i]; o->at[0] = t[0]; o->at[1] = t[1]; c3(o->size, t + 2); o->yaw = t[5]; }
  b->n_things = n > 0 ? n : 0; cm_set_things(&b->S, b->things, b->n_things);
}
CM_API void cm_body_floor(void *body, int n, const double *places) {
  cm_body *b = (cm_body *)body;
  if (n > MAXWET) n = MAXWET;
  if (n > 0) memcpy(b->wet, places, (size_t)n * 4 * sizeof(double));
  b->n_wet = n > 0 ? n : 0; cm_set_friction(&b->S, b->n_wet ? floor_hold : 0, b);
}
CM_API void cm_body_minds(void *body, double heed, double steady, double up, int way, double pace, int fetch) {
  cm_body *b = (cm_body *)body;
  memset(&b->minds, 0, sizeof b->minds);
  b->minds.heed = heed; b->minds.steady = steady; b->minds.up = up; b->minds.rise.way = way; b->minds.rise.pace = pace; b->minds.rise.leave = fetch == 0; b->has_minds = 1;
  cm_set_minds(&b->S, &b->minds);
}
CM_API int cm_body_hull(void *body, int n, const double *points) {
  cm_body *b = (cm_body *)body;
  int i;
  if (!b->falls) return -1;
  if (n > CM_MAX_HULL) n = CM_MAX_HULL;
  for (i = 0; i < n; i++) { const double *q = points + 5 * i; cm_hull_point *o = hull_room(b) + i; o->part = (int)q[0]; o->x = q[1]; o->y = q[2]; o->z = q[3]; o->r = q[4]; }
  own_hull(b, n);
  return b->ch->n_hull;
}
CM_API void cm_body_bulk(void *body, const double *v) {
  cm_body *b = (cm_body *)body;
  cm_character *c = own_ch(b);
  if (v) { memmove(b->bulk_in, v, sizeof b->bulk_in); cm_bulk_fit(c, v[0], v[1], v[2], v[3], v[4], &b->bulk); }
  b->has_bulk = v != 0; c->bulk = v ? &b->bulk : 0;
}
CM_API void cm_body_ease(void *body, double amount) {
  cm_body *b = (cm_body *)body;
  if (amount > 0 && !(b->style.ease > 0)) cm_give_ease(&b->S, (char *)b + body_room());
  b->style.ease = amount > 0 ? amount : 0;
}
CM_API void cm_body_weight(void *body, double felt, double mass, double back, double armour) {
  cm_body *b = (cm_body *)body;
  b->style.weight = felt;
  if (mass > 0 || back > 0 || armour > 0 || b->ch == &b->own) { cm_character *c = own_ch(b); c->mass = mass; c->burden_back = back; c->burden_body = armour; }
}
CM_API void cm_body_low(void *body, double amount) { ((cm_body *)body)->low = amount; }
CM_API void cm_body_parcel(void *body, double mass) { ((cm_body *)body)->parcel = mass; }
CM_API void cm_body_blows(void *body, double pace, int go) { ((cm_body *)body)->pace = pace; ((cm_body *)body)->go = go != 0; }
CM_API void cm_body_strike_at(void *body, const double *at) { cm_body *b = (cm_body *)body; b->aims = at != 0; if (at) c3(b->strike_at, at); }
CM_API void cm_body_near(void *body, int n, const double *r) {
  cm_body *b = (cm_body *)body;
  int i;
  b->n_near = n < 0 || !r ? 0 : n > 64 ? 64 : n;
  for (i = 0; i < b->n_near; i++, r += 10) { cm_rod *q = &b->near_[i]; c3(q->a, r); c3(q->b, r + 3); q->r = r[6]; q->give = r[7]; q->what = (int)r[8]; q->who = (int)r[9]; }
}
CM_API void cm_body_near_body(void *body, const void *other, int who) { cm_body *b = (cm_body *)body; const cm_body *o = (const cm_body *)other; b->n_near = o && o->has_pose ? cm_shapes(o->ch, &o->P, who, b->near_) : 0; }
CM_API int cm_body_shapes(const void *body, int who, double *out, int n) {
  const cm_body *b = (const cm_body *)body;
  cm_rod r[CM_MAX_RODS];
  int i, m = b->has_pose ? cm_shapes(b->ch, &b->P, who, r) : 0;
  for (i = 0; i < m && i < n; i++, out += 10) { c3(out, r[i].a); c3(out + 3, r[i].b); out[6] = r[i].r; out[7] = r[i].give; out[8] = r[i].what; out[9] = r[i].who; }
  return m;
}
CM_API int cm_body_met(const void *body, double out[12]) { const cm_body *b = (const cm_body *)body; if (b->has_met) memcpy(out, b->met, sizeof b->met); return b->has_met; }
CM_API double cm_body_coming(const void *body, double out[9]) { return cm_coming(&((const cm_body *)body)->S, out, out + 3, out + 6); }
CM_API void cm_body_parry(void *body, const double *coming, int by) { cm_body *b = (cm_body *)body; b->wards = coming != 0; b->ward_by = by; if (coming) memcpy(b->ward, coming, sizeof b->ward); }
CM_API void cm_body_hit_on(void *body, int on) { ((cm_body *)body)->hits_on = on; }
CM_API void cm_body_stance(void *body, int stance) { ((cm_body *)body)->stance = stance; }
CM_API void cm_body_work(void *body, const double *work) { cm_body *b = (cm_body *)body; b->works = work && work[0] != 0; if (work) memcpy(b->work, work, sizeof b->work); }
CM_API int cm_body_work_spot(const void *body, int side, double out[9]) { const cm_body *b = (const cm_body *)body; return cm_work_spot(&b->S, b->ch, height, (void *)body, side, out, out + 3, out + 6); }
CM_API double cm_body_work_from(const void *body, int kit, const double at[3], const double *into, double deep, double heading, double ground, double out[3]) { return cm_work_from(((const cm_body *)body)->ch, kit, at, into, deep, heading, ground, out); }
CM_API int cm_body_worked(const void *body, double out[15]) { const cm_body *b = (const cm_body *)body; if (b->has_worked) memcpy(out, b->worked, sizeof b->worked); return b->has_worked; }
CM_API void cm_body_manner(void *body, int which, double much, const double *own) {
  cm_body *b = (cm_body *)body;
  b->manner = own || (which > 0 && which <= 4); b->much = much;
  if (own) memcpy(&b->how, own, sizeof b->how); else b->how = *cm_manner_of(which);
  cm_set_manner(&b->S, b->manner ? &b->how : 0, much);
}
/* a thing's 26 numbers, one after another as in the header */
static void thing_numbers(cm_held *h, double *v, int out) {
  double fore = h->has_fore, rounds = h->rounds;
  double *at[CM_NTHING];
  int i;
  at[0] = &h->len; at[1] = &h->body; at[2] = &h->grip[0]; at[3] = &h->grip[1]; at[4] = &h->grip_low[0]; at[5] = &h->grip_low[1]; at[6] = &fore; at[7] = &h->fore[0]; at[8] = &h->fore[1];
  at[9] = &h->mag_a[0]; at[10] = &h->mag_a[1]; at[11] = &h->mag_b[0]; at[12] = &h->mag_b[1]; at[13] = &h->kick; at[14] = &h->rise; at[15] = &rounds; at[16] = &h->reload; at[17] = &h->seat;
  at[18] = &h->mass; at[19] = &h->feed; at[20] = &h->com[0]; at[21] = &h->com[1]; at[22] = &h->back; at[23] = &h->pump; at[24] = &h->wheel; at[25] = &h->rate;
  for (i = 0; i < CM_NTHING; i++) { if (out) v[i] = *at[i]; else *at[i] = v[i]; }
  if (!out) { h->has_fore = fore != 0; h->rounds = (int)rounds; }
}
CM_API int cm_body_thing(void *body, int kind, const double *v) {
  cm_body *b = (cm_body *)body;
  cm_character *c;
  if (kind < 0 || kind >= CM_PROPS) return 0;
  c = own_ch(b); c->held = b->held; b->S.hold.of = 0;
  if (!v) memset(&b->held[kind], 0, sizeof b->held[kind]);
  else { double w[CM_NTHING]; memcpy(w, v, sizeof w); cm_thing_plain(kind, &b->held[kind]); thing_numbers(&b->held[kind], w, 0); if (b->held[kind].near_ > 0) b->held[kind].near_ = fmin(b->held[kind].fore[0], fmax(b->held[kind].grip[0] + 0.18, b->held[kind].fore[0] - 0.14)); }
  if (b->has_bulk) cm_bulk_fit(c, b->bulk_in[0], b->bulk_in[1], b->bulk_in[2], b->bulk_in[3], b->bulk_in[4], &b->bulk);
  return 1;
}
CM_API int cm_body_thing_hold(void *body, int kind, const double v[4]) {
  cm_body *b = (cm_body *)body;
  cm_character *c;
  if (kind < 0 || kind >= CM_PROPS || !v) return 0;
  c = own_ch(b); c->held = b->held; b->S.hold.of = 0; if (!(b->held[kind].len > 0)) cm_thing_plain(kind, &b->held[kind]);
  if (v[1] == v[1]) b->held[kind].eye = v[1];
  if (b->held[kind].near_ > 0) { if (v[0] == v[0]) b->held[kind].butt = v[0]; if (v[2] > 0) b->held[kind].near_ = v[2]; if (v[3] == v[3]) b->held[kind].each = v[3]; }
  if (b->has_bulk) cm_bulk_fit(c, b->bulk_in[0], b->bulk_in[1], b->bulk_in[2], b->bulk_in[3], b->bulk_in[4], &b->bulk);
  return 1;
}
CM_API int cm_body_thing_bores(void *body, int kind, int n, const double *places, int salvo) {
  cm_body *b = (cm_body *)body;
  int i;
  if (kind < 0 || kind >= CM_PROPS || n < 0 || n > 8 || (n && !places)) return 0;
  own_ch(b)->held = b->held; b->S.hold.of = 0; if (!(b->held[kind].len > 0)) cm_thing_plain(kind, &b->held[kind]);
  b->held[kind].n_bores = n; b->held[kind].salvo = salvo < 1 ? 1 : salvo > n ? n : salvo; for (i = 0; i < n; i++) c3(b->held[kind].bores[i], places + 3 * i);
  return 1;
}
CM_API int cm_body_muzzles(const void *body, int i, int all, double *out) {
  const cm_body *b = (const cm_body *)body;
  double at[8][3];
  int n, k;
  if (i < 0 || i >= b->P.n_props) return 0;
  n = cm_muzzles(b->ch, &b->P.prop[i], all, at); for (k = 0; k < n; k++) c3(out + 3 * k, at[k]);
  return n;
}
CM_API int cm_body_props(const void *body, double *out, int n) {
  const cm_body *b = (const cm_body *)body;
  int i;
  for (i = 0; i < b->P.n_props && i < n; i++) {
    const cm_prop_pose *w = &b->P.prop[i];
    double *o = out + 14 * i;
    o[0] = w->kind; c3(o + 1, w->o); c3(o + 4, w->dir); c3(o + 7, w->up); o[10] = w->work; o[11] = w->load; o[12] = w->flash; o[13] = w->stow;
  }
  return i;
}
CM_API int cm_body_scabbard(const void *body, double out[14]) {
  const cm_pose *P = &((const cm_body *)body)->P;
  if (!P->has_sheath) return 0;
  out[0] = P->sheath.kind; c3(out + 1, P->sheath.o); c3(out + 4, P->sheath.dir); c3(out + 7, P->sheath.up); c3(out + 10, P->sheath.end); out[13] = P->sheath.held; return 1;
}
CM_API double cm_body_drawn(const void *body) { return ((const cm_body *)body)->S.draw_q; }
CM_API double cm_body_reach_of(const void *body, int kit) { const cm_body *b = (const cm_body *)body; return cm_reach_of(b->ch, kit); }
CM_API void cm_body_head(void *body, const double *v) {
  cm_body *b = (cm_body *)body;
  cm_character *c = own_ch(b);
  c->has_pocket = v && v[0] >= -1; c->has_nape = c->has_face = v != 0; if (v) { c->pocket = v[0]; c3(c->nape, v + 1); c3(c->face, v + 4); }
  b->S.hold.of = 0; if (b->has_bulk) cm_bulk_fit(c, b->bulk_in[0], b->bulk_in[1], b->bulk_in[2], b->bulk_in[3], b->bulk_in[4], &b->bulk);
}
CM_API int cm_body_thing_now(const void *body, int kind, double *out) {
  const cm_body *b = (const cm_body *)body;
  cm_held h;
  if (kind < 0 || kind >= CM_PROPS) return 0;
  if (b->ch->held && b->ch->held[kind].len > 0) h = b->ch->held[kind]; else cm_thing_plain(kind, &h);
  thing_numbers(&h, out, 1);
  return 1;
}
CM_API int cm_body_lost(const void *body) { return cm_lost(&((const cm_body *)body)->S); }
CM_API int cm_body_happened(const void *body, double *out, int n) {
  const cm_body *b = (const cm_body *)body;
  int i;
  for (i = 0; i < b->n_last && i < n; i++) {
    const cm_event *e = &b->S.events[i];
    double *o = out + 11 * i;
    int own = e->type == CM_EV_LAND;             /* (where a step came down is in x, y, z) */
    o[0] = e->type; o[1] = e->leg; o[2] = e->part; o[3] = e->kind; o[4] = e->hard; o[5] = e->share; o[6] = e->over;
    o[7] = own ? e->x : e->pos[0]; o[8] = own ? e->y : e->pos[1]; o[9] = own ? e->z : e->pos[2]; o[10] = e->last;
  }
  return b->n_last < n ? b->n_last : n;
}
CM_API int cm_body_wing_counts(void *body, int out[4]) {
  cm_body *b = (cm_body *)body;
  if (!b->dressed) { out[0] = out[1] = out[2] = out[3] = 0; return 0; }
  out[0] = b->W.corners; out[1] = b->W.indices; out[2] = b->W.fingers; out[3] = b->W.kind;
  return 1;
}
CM_API void cm_body_wing_look(void *body, int *index, float *color) {
  cm_body *b = (cm_body *)body;
  int i;
  if (!b->dressed) return;
  if (index) for (i = 0; i < b->W.indices; i++) index[i] = b->W.index[i];
  if (color) memcpy(color, b->W.color, (size_t)b->W.corners * 3 * sizeof(float));
}
CM_API int cm_body_wing(void *body, int side, const double *frame, float *p, float *n, double *joints) {
  cm_body *b = (cm_body *)body;
  double turn[12], o[3];
  const cm_wing_joints *J;
  int i, k, s = side ? 1 : 0;
  if (!b->dressed) return -1;
  if (frame) { memcpy(turn, frame, 9 * sizeof *turn); turn[9] = turn[10] = turn[11] = 0; }
  for (i = 0; i < b->W.corners; i++) {
    const float *a = b->W.p[s] + 3 * i, *c = b->W.n[s] + 3 * i;
    if (p) { framed(frame, a[0], a[1], a[2], o); for (k = 0; k < 3; k++) p[3 * i + k] = (float)o[k]; }
    if (n) { framed(frame ? turn : 0, c[0], c[1], c[2], o); for (k = 0; k < 3; k++) n[3 * i + k] = (float)o[k]; }
  }
  J = &b->W.joints[s];
  if (joints) {
    for (i = 0; i < 3; i++) framed(frame, J->arm[i][0], J->arm[i][1], J->arm[i][2], joints + 3 * i);
    for (i = 0; i < b->W.fingers; i++) for (k = 0; k < 3; k++) framed(frame, J->finger[i][k][0], J->finger[i][k][1], J->finger[i][k][2], joints + 9 + 9 * i + 3 * k);
  }
  return b->W.corners;
}
