/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Shared between the library's own source files. Not part of the interface. */
#ifndef CLIO_MOTION_INTERNAL_H
#define CLIO_MOTION_INTERNAL_H
#include "clio_motion.h"

/* a rider's seat in the mount's frame: forward along the mount, up from its back, to its right */
typedef struct { double o[3], ax[3], up[3], sv[3]; } cm_seat;
/* the body's frame for one step: live place and local x from the state, heading fixed after the turn.
   seat: a rider works in the seat's frame, which sits in the mount's (then there is no ground under him) */
typedef struct { const cm_state *s; double hc, hs; cm_terrain_fn fn; void *user; const cm_seat *seat; } cm_frame;

static inline void cm_to_w(const cm_frame *f, const double p[3], double o[3]) {
  double x, y = p[1], z = p[2];
  if (f->seat) {
    const cm_seat *q = f->seat;
    x = q->o[0] + q->ax[0] * p[0] + q->up[0] * p[1] + q->sv[0] * p[2] - f->s->x;
    y = q->o[1] + q->ax[1] * p[0] + q->up[1] * p[1] + q->sv[1] * p[2];
    z = q->o[2] + q->ax[2] * p[0] + q->up[2] * p[1] + q->sv[2] * p[2];
  } else x = p[0] - f->s->x;
  o[0] = f->s->px + x * f->hc - z * f->hs; o[1] = y; o[2] = f->s->pz + x * f->hs + z * f->hc;
}
static inline void cm_to_l(const cm_frame *f, const double p[3], double o[3]) {
  double x = p[0] - f->s->px, z = p[2] - f->s->pz;
  o[0] = f->s->x + x * f->hc + z * f->hs; o[1] = p[1]; o[2] = -x * f->hs + z * f->hc;
  if (f->seat) {
    const cm_seat *q = f->seat;
    double d0 = o[0] - q->o[0], d1 = o[1] - q->o[1], d2 = o[2] - q->o[2];
    o[0] = d0 * q->ax[0] + d1 * q->ax[1] + d2 * q->ax[2]; o[1] = d0 * q->up[0] + d1 * q->up[1] + d2 * q->up[2]; o[2] = d0 * q->sv[0] + d1 * q->sv[1] + d2 * q->sv[2];
  }
}
/* ground height under a point given in the body's frame */
static inline double cm_ter(const cm_frame *f, double lx, double lz) {
  const cm_state *s = f->s;
  if (f->seat) return -1e9;
  return f->fn(s->px + (lx - s->x) * f->hc - lz * f->hs, s->pz + (lx - s->x) * f->hs + lz * f->hc, f->user);
}

/* what the ground step hands to the upper body */
typedef struct {
  cm_frame fr;
  double root[3], pitch, Tn, idle, P, bank, sway0, flex, prep, lean_base, aim[3], drift[2];
  double hip[CM_MAX_LEGS][3], knee[CM_MAX_LEGS][3], ankle[CM_MAX_LEGS][3];      /* the legs in the body's frame */
  int has_aim, leg0_side, has_hands;
  double hands[2][3];                          /* reins or handles for hands with nothing else to do */
  double fly_ax[3], fly_up[3];                 /* in the air: the body's long axis and its up, before the back's own lean */
  cm_gait_params gp;
  int human, on_ground;                        /* a person on the move (then dx, how far forwards, and psi, the right leg's place in the stride); stepped by the ground step */
  double dx, psi;
  double hv, low;                              /* how much harder what he holds is to swing round than a rifle; how far the muzzle points down */
} cm_bctx;

void cm_ground_core(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_ground_pose *out, cm_bctx *B);
void cm_event_push(cm_state *s, const cm_event *e);
double cm_rnd(cm_state *s);                    /* the body's own next random number, 0 to 1 */
void cm_kit_fill(cm_state *s, const cm_character *ch);                 /* full magazines for the kit in hand */
double cm_water_at(const cm_state *S, double x, double z);       /* the water's surface there, or CM_NO_WATER */
double cm_float_depth(const cm_character *ch);                    /* how deep the water has to be for a swimmer to come off its feet */
void cm_to_swim(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, double vy, double y);
void cm_prop_along(int kind, const cm_held *D, const double o[3], const double d[3], const double n[3], cm_prop_pose *w);
int cm_kit_civil(int kit);                     /* a kit for people who are not soldiers */
int cm_step_core(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose);
/* clio_motion_falls.c, for the ground step: where a foot comes down among things that lie about, and what it meets on its way */
void cm_stumble_aim(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int i, double T[3]);
void cm_stumble_foot(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int i, double q[3], double s, double dt);
void cm_falls_forget(cm_state *S);             /* the fall, the push on its way and what was dropped are gone */
/* clio_motion_wings.c, for cm_step: before a step on the ground (1: he has left it), a step in the air, and after one on the ground */
int cm_wings_worn(const cm_state *S);
int cm_soar_before(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, cm_input *out);
void cm_soar_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt);
void cm_soar_after(cm_state *S, const cm_character *ch, double dt);
/* between two poses of the same body, and of a thing in its hands: numbers and places in between, all else as in b */
void cm_blend_pose(const cm_pose *a, const cm_pose *b, double t, cm_pose *o);
void cm_blend_prop(const cm_prop_pose *a, const cm_prop_pose *b, double t, cm_prop_pose *o);
const cm_held *cm_thing_of(const cm_character *ch, int kind);       /* his own, or the built-in one */
double cm_heft(const cm_character *ch, const cm_state *S, int i, int kind);      /* what it weighs with what is left in it */
void cm_feel_load(cm_state *S, const cm_character *ch, const cm_style *st, double dt);
void cm_stand_to(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, int standing);      /* S->recoil, for this step */
extern const cm_manner CM_PLAIN;
void cm_settle(cm_spring *s, double omega, double dt);                 /* back to nothing without swinging, worked out exactly */
double cm_heel_down(double a, double w);
void cm_wear_sheath(const cm_state *S, const cm_character *ch, cm_pose *P);      /* the scabbard at the hip, where nobody has put it anywhere else */
void cm_ease_pose(cm_state *S, const cm_character *ch, double dt, double k, int ev0, cm_pose *P);
/* clio_motion_tools.c: work with a hammer, an axe, a pickaxe and a shovel */
typedef struct { double lean, tw, side; int has_out; double out[2]; } cm_tool_act;
typedef struct { double chest[3], u[3], f[3], side[3], sh[2][3], free_[3]; int over; } cm_tool_body;      /* his axes, where his shoulders are and where the free right hand would be, all as they are in the end; over: he carries it on his shoulder */
typedef struct { cm_prop_pose w; double two, k; int has_left; double left[3], left_k; } cm_tool_hold;      /* two: how much the left hand is on it, k: how much he is at work; left: a place for the left hand */
int cm_kit_tool(int kit);                      /* the tool of a kit, CM_PROP_..., or -1 */
void cm_turn_to(const double d0[3], const double n0[3], const double d1[3], const double n1[3], double s, double d[3], double n[3]);
void cm_work_begin(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_bctx *B, double k);
int cm_work_tick(cm_state *S, const cm_character *ch, const cm_input *inp, double dt, const cm_bctx *B, double k, cm_tool_act *AC);      /* 0: he has done with it */
void cm_tool_held(cm_state *S, const cm_character *ch, const cm_tool_body *X, const cm_bctx *B, const cm_prop_pose *stow, double e, double dt, cm_tool_hold *O);
double cm_kit_pace(const cm_state *s, const cm_character *ch);       /* how fast what is in the hand lets the body go: 0 for as fast as it likes */

#endif
