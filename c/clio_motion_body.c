/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Stage 3: the upper body of upright characters, their weapons and their actions. A port of upperBody, actTick
   and fireControl in js/core.js, statement for statement; checked against the replays in spec/body/.
   Bipeds: spine, head, arms, sideways aim, the kits held and stowed, firing and recoil, reloading, the sword's
   swings and the shield's block, throwing, lifting and carrying a crate, the fighting stance and punches.
   The mech: the hull, its turn towards the aim, and its guns. */
#include "clio_motion_internal.h"
#include <math.h>
#include <string.h>

#define TAU 6.283185307179586
#define PI 3.141592653589793
#define G CM_G

/* what is held, and what it weighs: see cm_held (len body, grip, grip_low, fore, mag_a, mag_b, kick rise rounds reload seat, mass feed com, back pump wheel, rate was, butt eye near each) */
#define NO { 0, 0 }
static const cm_held PROPS[CM_PROPS] = {
  { 0.91, 0.57, { 0.24, -0.06 }, { 0.225, -0.115 }, 1, { 0.53, -0.035 }, { 0.35, -0.035 }, { 0.35, -0.15 }, 1.5, 5, 30, 1.7, 0.80, 3.6, 0.5, { 0.40, -0.03 }, 0, 0, 0, 0, 0, -0.045, 0.068, 0.39, 0, 0, 0, { { 0, 0, 0 } } },      /* rifle */
  { 0.20, 0.12, { 0.025, -0.03 }, { 0.0, -0.11 }, 0, NO, { 0.012, -0.045 }, { 0.012, -0.12 }, 1.6, 3, 12, 1.1, 0.60, 0.8, 0.2, { 0.07, -0.03 }, 0, 0, 0, 0, 0, 0, 0.034, 0, 0, 0, 0, { { 0, 0, 0 } } },                    /* pistol */
  { 0.95, 0.15, { 0.07, 0 }, { 0.13, -0.09 }, 0, NO, { 0.13, 0.09 }, { 0.13, -0.09 }, 0, 0, 0, 0, 0, 1.2, 0, { 0.27, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                                          /* sword */
  { 0.62, 0.31, { 0.31, 0.06 }, { 0.31, 0.02 }, 0, NO, { 0.26, 0.0 }, { 0.36, 0.0 }, 0, 0, 0, 0, 0, 4.5, 0, { 0.31, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                                           /* shield */
  /* what people who are not soldiers carry. A case by its handle: its rear end and muzzle are its top corners, the magazine's ends its
     bottom ones. A case on wheels: its rear end is the axle, 'body' where the case ends and the rods begin, the muzzle the grip; the
     magazine's ends are the middle line of the case itself */
  { 0.42, 0.21, { 0.21, 0.035 }, { 0.21, 0 }, 0, NO, { 0, -0.30 }, { 0.42, -0.30 }, 0, 0, 0, 0, 0, 6, 0, { 0.21, -0.17 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                                          /* case */
  { 0.98, 0.56, { 0.98, 0 }, { 0.90, 0 }, 0, NO, { 0.03, 0.11 }, { 0.56, 0.11 }, 0, 0, 0, 0, 0, 14, 0, { 0.30, 0.11 }, 0, 0, 0.035, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                                         /* trolley */
  /* a gunner's: a chaingun carried at the hip by its rear grip and the handle on top, its barrels from 'body' to the muzzle and its
     ammunition in a box under it; and the same gun as one of a pair, one in each hand */
  { 1.05, 0.50, { 0.10, -0.07 }, { 0.08, -0.16 }, 1, { 0.42, 0.11 }, { 0.30, -0.07 }, { 0.30, -0.24 }, 0.32, 0.5, 200, 3.2, 0.80, 15, 7, { 0.42, -0.06 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },          /* chaingun */
  { 1.05, 0.50, { 0.10, -0.07 }, { 0.08, -0.16 }, 0, NO, { 0.30, -0.07 }, { 0.30, -0.24 }, 0.32, 0.5, 150, 3.2, 0.80, 11, 5, { 0.42, -0.06 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                      /* sidegun */
  /* a shotgun: shouldered as a rifle is, its fore-end worked back and forward (pump) after every shot; its magazine is a shell at the port.
     a launcher: a tube on the right shoulder; its magazine is the rocket in its mouth (inside the tube, so far back, when there is none).
     a flamethrower: a lance at the hip, fed from the tanks on the back; its magazine is the canister under it */
  { 0.95, 0.50, { 0.26, -0.06 }, { 0.245, -0.115 }, 1, { 0.58, -0.045 }, { 0.42, -0.035 }, { 0.42, -0.08 }, 3.4, 10, 8, 2.2, 0.80, 3.3, 0.4, { 0.42, -0.03 }, 0, 0.105, 0, 0, 0, -0.092, 0.024, 0.53, 1.0, 0, 0, { { 0, 0, 0 } } },   /* shotgun */
  { 0.95, 0.30, { 0.50, -0.07 }, { 0.49, -0.16 }, 1, { 0.68, -0.06 }, { 0.92, 0 }, { 1.14, 0 }, 2.2, 3, 1, 2.8, 0.78, 6.4, 2.6, { 0.55, 0 }, 0.62, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                    /* launcher */
  { 0.90, 0.42, { 0.10, -0.07 }, { 0.08, -0.16 }, 1, { 0.40, -0.06 }, { 0.22, -0.06 }, { 0.22, -0.20 }, 0.04, 0, 120, 3.0, 0.80, 7, 2, { 0.35, -0.04 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },            /* flamer */
  /* swords for two hands: 'grip' is the right hand behind the guard, 'fore' the left one at the end of the hilt, mag_a to mag_b the guard. A katana has one edge, on the side
     its 'up' points away from, and is bent a little (17 mm), its point upwards */
  { 1.16, 0.26, { 0.205, 0 }, { 0.25, -0.09 }, 1, { 0.075, 0 }, { 0.25, 0.11 }, { 0.25, -0.11 }, 0, 0, 0, 0, 0, 1.5, 0, { 0.355, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                            /* longsword */
  { 1.04, 0.30, { 0.225, 0 }, { 0.29, -0.036 }, 1, { 0.085, 0 }, { 0.29, 0.036 }, { 0.29, -0.036 }, 0, 0, 0, 0, 0, 1.13, 0, { 0.41, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },                        /* katana */
  /* tools: they lie along their handle; what hits is on the side their 'up' points away from, mag_a to mag_b the head from its back to there. A shovel's blade is from 'body' to the end.
     'grip' and 'fore' are wherever the hands are on it just then (clio_motion_tools.c) */
  { 0.33, 0.28, { 0.07, 0 }, { 0.1, -0.02 }, 0, NO, { 0.315, 0.065 }, { 0.315, -0.055 }, 0, 0, 0, 0, 0, 0.68, 0, { 0.24, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },      /* hammer */
  { 0.86, 0.76, { 0.68, 0 }, { 0.71, -0.02 }, 1, { 0.07, 0 }, { 0.825, 0.055 }, { 0.825, -0.115 }, 0, 0, 0, 0, 0, 2.2, 0, { 0.66, -0.02 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },      /* axe */
  { 0.9, 0.81, { 0.7, 0 }, { 0.73, -0.02 }, 1, { 0.08, 0 }, { 0.855, 0.27 }, { 0.855, -0.29 }, 0, 0, 0, 0, 0, 3, 0, { 0.7, -0.01 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } },      /* pickaxe */
  { 1.22, 0.94, { 0.62, 0 }, { 0.65, -0.02 }, 1, { 0.66, 0 }, { 0, 0.055 }, { 0, -0.055 }, 0, 0, 0, 0, 0, 1.8, 0, { 0.76, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, { { 0, 0, 0 } } }      /* shovel */
};
#undef NO
/* his own, or the built-in one */
const cm_held *cm_thing_of(const cm_character *ch, int kind) { return ch && ch->held && ch->held[kind].len > 0 ? &ch->held[kind] : &PROPS[kind]; }
int cm_thing_plain(int kind, cm_held *out) { if (kind < 0 || kind >= CM_PROPS) return 0; *out = PROPS[kind]; out->was = out->mass + out->feed; return 1; }
/* civil: a kit for people who are not soldiers; in the hand whether or not weapons are asked for. pace: the fastest it is taken along.
   spin: seconds a chaingun's barrels take to come up to speed once the trigger is pulled. body_kick: how hard each round pushes
   the body back, where that is not the body's own */
typedef struct { int n, props[2]; double rate; int melee, civil; double pace, spin, body_kick; int reloads, both; } kit_def;      /* reloads: loaded again as soon as it has fired; both: one gun, both hands round its grip */
static const kit_def KITS[19] = {
  { 0, { 0, 0 }, 0, 0, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_RIFLE, 0 }, 9, 0, 0, 0, 0, 0, 0, 0 },
  { 2, { CM_PROP_PISTOL, CM_PROP_PISTOL }, 7, 0, 0, 0, 0, 0, 0, 0 },
  { 2, { CM_PROP_SWORD, CM_PROP_SHIELD }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 0, { 0, 0 }, 0, 1, 1, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_CASE, 0 }, 0, 1, 1, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_TROLLEY, 0 }, 0, 1, 1, 1.0, 0, 0, 0, 0 },
  { 1, { CM_PROP_CHAINGUN, 0 }, 22, 0, 0, 0.85, 0.35, 0.10, 0, 0 },
  { 2, { CM_PROP_SIDEGUN, CM_PROP_SIDEGUN }, 30, 0, 0, 0.70, 0.35, 0.10, 0, 0 },
  /* a shotgun kicks hard and is pumped between shots; a launcher is steadied for a moment before it fires (its spin) and is loaded
     again as soon as it has; a flamethrower is a stream of puffs for as long as the trigger is held, and is walked with */
  { 1, { CM_PROP_SHOTGUN, 0 }, 1.4, 0, 0, 0, 0, 0.9, 0, 0 },
  { 1, { CM_PROP_LAUNCHER, 0 }, 0.5, 0, 0, 0.85, 0.45, 1.3, 1, 0 },
  { 1, { CM_PROP_FLAMER, 0 }, 14, 0, 0, 0.80, 0, 0.02, 0, 0 },
  { 1, { CM_PROP_PISTOL, 0 }, 4, 0, 0, 0, 0, 0, 0, 1 },
  { 1, { CM_PROP_LONGSWORD, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_KATANA, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_HAMMER, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_AXE, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_PICKAXE, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 },
  { 1, { CM_PROP_SHOVEL, 0 }, 0, 1, 0, 0, 0, 0, 0, 0 }
};
/* an empty launcher has no rocket in its mouth: the one it is drawn with is drawn back inside the tube, out of sight */
static void unload(cm_prop_pose *w, const cm_character *ch) {
  double bk = cm_thing_of(ch, w->kind)->back;
  int k;
  if (bk == 0) return;
  for (k = 0; k < 3; k++) { w->mag_a[k] -= w->dir[k] * bk; w->mag_b[k] -= w->dir[k] * bk; }
}
/* any body that bears arms carries any weapon; people who are not soldiers carry their own things, and only those; tools are for everybody */
static int kit_fits(const cm_character *ch, int kit) { return ch->mount_type == CM_MOUNT_HELD && kit >= CM_KIT_RIFLE && kit <= CM_KIT_SHOVEL && (kit >= CM_KIT_HAMMER || !KITS[kit].civil == !ch->mount_civil); }
/* how fast what is in the hand lets the body go: 0 for as fast as it likes */
double cm_kit_pace(const cm_state *S, const cm_character *ch) { return ch->mount_type == CM_MOUNT_HELD && S->kit && S->armed.x > 0.5 ? KITS[S->kit].pace : 0; }
/* Blows with a blade (js/core.js, SWINGS). A cut lies in a plane that leans over to the right by plane; in it the blade turns from a to b and the arm
   from arm[0] to arm[1] about c, the hand r from it: at the start, as it lands, at the end. So the edge goes first, all the way. A thrust goes
   along way, from c. wind, cut, back: seconds; lands: a share of the cut; hips, turn, lean: wound up and let go; on, foot: how far
   the hips and the right foot go forward; room: how far the shield gets out of the way, from when till when; low: the same where the blow goes low.
   up: the blade rises, its edge first; bow: how far the hands go round in front of his face on their way back (m); one: with one hand.
   leg: the foot that goes with it (0: the right, for what comes from the right, 1: the left); load: how far his weight goes back over the other one first; deep: how low
   he is as it lands; side: how far he leans over to the side it goes to; follow: how far the foot behind is drawn up after it, where that leg was in front already; hold:
   how long he stays there before he goes back (part of back). */
typedef struct { double wind, cut, back, lands, plane, a, b, arm[2], r[3], c[3]; int thrust; double way[3], hips[2], turn[2], lean[2], on, foot, pole[3], room[5]; int has_low; double low[3]; int up; double bow; int one, leg; double load, deep, side, follow, hold; } swing_def;
#define NOCUT { 0, 0, 0, 0, 0, 0, 0, { 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, 0, { 0, 0, 0 }, { 0, 0 }, { 0, 0 }, { 0, 0 }, 0, 0, { 0, 0, 0 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0, 0, 0, 0, 0, 0, 0, 0 }
static const swing_def SWINGS[7] = {
  NOCUT,
  { 0.36, 0.46, 0.46, 0.64, 0.85, 2.25, -1.05, { 1.75, -0.85 }, { 0.34, 0.5, 0.4 }, { 0.04, -0.04, 0.1 }, 0, { 0, 0, 0 }, { -0.62, 0.52 }, { 0.8, -0.56 }, { -0.06, 0.18 }, 0.3, 0.5, { -0.3, -0.5, 1 }, { -0.16, -0.02, -0.15, 0.36, 0.7 }, 1, { -0.04, 0.08, -0.24 }, 0, 0, 0, 0, 0.08, 0.26, 0.1, 0, 0 },      /* slash */
  { 0.4, 0.44, 0.46, 0.68, 0.1, 2.45, -0.55, { 1.95, -0.55 }, { 0.42, 0.51, 0.44 }, { 0.03, 0.02, 0.14 }, 0, { 0, 0, 0 }, { -0.46, 0.36 }, { 0.44, -0.36 }, { -0.1, 0.24 }, 0.31, 0.52, { 0.2, -0.3, 1 }, { -0.06, 0, -0.04, 0.36, 0.7 }, 0, { 0, 0, 0 }, 0, 0, 0, 0, 0.08, 0.3, 0.03, 0, 0 },      /* chop */
  { 0.32, 0.28, 0.48, 0.85, 0, 0, 0, { 0, 0 }, { 0, 0.58, 0.58 }, { -0.06, -0.1, 0.24 }, 1, { 1, -0.02, -0.1 }, { -0.52, 0.52 }, { 0.56, -0.7 }, { -0.03, 0.24 }, 0.42, 0.7, { -0.6, -0.8, 0.7 }, { -0.08, 0, -0.08, 0.25, 0.5 }, 0, { 0, 0, 0 }, 0, 0, 0, 0, 0.07, 0.28, 0.02, 0, 0 },      /* thrust */
  { 0.36, 0.44, 0.44, 0.62, -0.95, 2.1, -0.95, { 1.55, -0.75 }, { 0.34, 0.5, 0.42 }, { 0.16, -0.06, 0.04 }, 0, { 0, 0, 0 }, { 0.4, -0.4 }, { -0.66, 0.5 }, { 0.02, 0.16 }, 0.27, 0.46, { 0.2, -0.8, 0.8 }, { 0.07, -0.3, -0.05, 0, 0.27 }, 1, { -0.16, -0.42, -0.24 }, 0, 0, 0, 1, 0.06, 0.24, -0.09, 0, 0 },      /* backhand */
  NOCUT,
  NOCUT
};
/* Each kind of sword has its own way. two: held with both hands; cuts: its blows (one it does not have is a slash); guard: where it is held between them (CM_STANCE_...):
   hand (forward, up, right of the point between his shoulders), way (the blade's), over (the axis it is raised about: says where the edge is), lead (0: the right foot is in
   front, 1: the left), hips and turn (as in a blow). feet: how he stands: front, how far ahead that foot is, back, how far behind the other, wide, how far each is further out than
   usual (m), out, how far each is turned out, the front and the rear one (radians), low, how deep he is in his knees, heel, how far the heel behind is up. The scabbard, at the left hip: at, its mouth (forward, up and right of the hips), way, down it, over; pull: how far the left hand draws it back; out: which way the hand
   goes that draws, roll: over, as the point comes free; via: the way it points in between, on its way to the front; hold: 1, the left hand is at its mouth; s_turn: how far
   the shoulders come round to the hilt; draw, away: seconds to draw it and to put it away. */
typedef struct { double hand[3], way[3], over[3]; int lead; double hips, turn; } guard_def;
typedef struct { double front, back, wide, out[2], low, heel; } feet_def;
typedef struct { int two; const swing_def *cuts; guard_def guard[5]; feet_def feet; double at[3], way[3], over[3], pull, out[3], roll[3]; int has_via; double via_way[3], via_over[3]; int hold; double s_turn, draw, away; } blade_def;
static const swing_def LONGSWORD[7] = {
  NOCUT,
  { 0.36, 0.44, 0.56, 0.62, 0.75, 2.3, -1, { 1.5, -1.2 }, { 0.36, 0.44, 0.42 }, { 0.08, -0.02, 0.06 }, 0, { 0, 0, 0 }, { -0.72, 0.58 }, { 0.62, -0.5 }, { -0.1, 0.28 }, 0.46, 0.78, { -0.2, -0.5, 0.9 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.06, 0, 0, 0.12, 0.42, 0.16, 0, 0 },      /* slash */
  { 0.38, 0.42, 0.56, 0.66, 0.08, 2.45, -0.5, { 1.5, -0.95 }, { 0.45, 0.42, 0.44 }, { 0.06, -0.02, 0.01 }, 0, { 0, 0, 0 }, { -0.54, 0.4 }, { 0.36, -0.28 }, { -0.14, 0.34 }, 0.46, 0.78, { -0.2, -0.5, 0.9 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.08, 0, 0, 0.12, 0.46, 0.02, 0, 0 },      /* chop */
  { 0.3, 0.26, 0.52, 0.85, 0, 0, 0, { 0, 0 }, { 0, 0.34, 0.34 }, { 0.17, -0.2, 0.13 }, 1, { 1, 0.08, -0.24 }, { -0.58, 0.5 }, { 0.48, -0.36 }, { -0.05, 0.3 }, 0.5, 0.84, { -0.5, -0.8, 0.6 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0, 0, 0, 0.1, 0.42, 0.02, 0, 0 },      /* thrust */
  { 0.36, 0.42, 0.54, 0.62, -0.8, 2.2, -0.95, { 1.45, -1.1 }, { 0.33, 0.42, 0.42 }, { 0.11, -0.02, 0.03 }, 0, { 0, 0, 0 }, { 0.44, -0.5 }, { -0.58, 0.46 }, { -0.03, 0.25 }, 0.4, 0.66, { 0, -0.7, 0.8 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.04, 0, 1, 0.11, 0.4, -0.16, 0, 0 },      /* backhand */
  { 0.4, 0.44, 0.58, 0.55, -0.7, -2.2, 1.25, { -1.3, 0.95 }, { 0.42, 0.44, 0.4 }, { 0.09, -0.03, 0.02 }, 0, { 0, 0, 0 }, { -0.64, 0.52 }, { 0.6, -0.46 }, { 0.2, 0.02 }, 0.42, 0.7, { -0.4, -0.5, 0.8 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 1, 0, 0, 0, 0.1, 0.16, -0.08, 0, 0 },      /* rise */
  NOCUT
};
static const swing_def KATANA[7] = {
  NOCUT,
  { 0.36, 0.3, 0.78, 0.76, 0.52, 2.25, -0.22, { 1.5, -1.05 }, { 0.37, 0.42, 0.45 }, { 0.08, -0.02, 0.04 }, 0, { 0, 0, 0 }, { -0.42, 0.28 }, { 0.4, -0.28 }, { -0.04, 0.14 }, 0.4, 0.62, { -0.2, -0.5, 0.9 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.07, 0, 0, 0.08, 0.36, 0.07, 0.28, 0.14 },      /* slash */
  { 0.36, 0.28, 0.82, 0.8, 0, 2.36, -0.08, { 1.5, -0.88 }, { 0.44, 0.41, 0.43 }, { 0.06, -0.02, 0 }, 0, { 0, 0, 0 }, { -0.16, 0.08 }, { 0.1, -0.06 }, { -0.06, 0.14 }, 0.42, 0.64, { -0.2, -0.5, 0.9 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.09, 0, 0, 0.08, 0.4, 0, 0.3, 0.14 },      /* chop */
  { 0.26, 0.2, 0.72, 0.85, 0, 0, 0, { 0, 0 }, { 0, 0.25, 0.25 }, { 0.25, -0.24, 0.02 }, 1, { 1, 0.12, -0.02 }, { -0.12, 0.12 }, { 0.1, -0.1 }, { -0.03, 0.17 }, 0.46, 0.7, { -0.4, -0.8, 0.5 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0, 0, 0, 0.06, 0.36, 0, 0.32, 0.14 },      /* thrust */
  { 0.36, 0.3, 0.78, 0.76, -0.52, 2.2, -0.22, { 1.45, -1 }, { 0.33, 0.41, 0.44 }, { 0.11, -0.02, 0.03 }, 0, { 0, 0, 0 }, { 0.26, -0.22 }, { -0.38, 0.28 }, { -0.02, 0.13 }, 0.38, 0.6, { 0, -0.7, 0.8 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0.05, 0, 0, 0.06, 0.36, -0.07, 0.26, 0.14 },      /* backhand */
  { 0.4, 0.32, 0.78, 0.55, -0.6, -2.25, 1, { -1.3, 0.8 }, { 0.41, 0.42, 0.41 }, { 0.09, -0.03, 0.01 }, 0, { 0, 0, 0 }, { -0.4, 0.34 }, { 0.5, -0.38 }, { 0.12, 0.05 }, 0.34, 0.56, { -0.4, -0.5, 0.8 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 1, 0, 0, 0, 0.07, 0.16, -0.06, 0.24, 0.14 },      /* rise */
  { 0.78, 0.3, 0.82, 0.62, -1.32, 2.45, -0.3, { 1.15, -0.7 }, { 0.42, 0.5, 0.5 }, { 0.08, 0.06, 0.06 }, 0, { 0, 0, 0 }, { 0.22, -0.34 }, { -0.3, 0.56 }, { 0.06, 0.12 }, 0.34, 0.6, { -0.2, -0.8, 0.7 }, { 0, 0, 0, 0, 0 }, 0, { 0, 0, 0 }, 0, 0, 1, 0, 0.05, 0.3, -0.07, 0.26, 0.14 }      /* draw */
};
static const blade_def BLADES[3] = {
  { 0, SWINGS, { { { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, 0, 0, 0 } },
    { 0.17, 0.19, 0.04, { 0.02, 0.5 }, 0.14, 0.05 }, { 0.03, -0.035, -0.17 }, { -0.43, -0.9, 0 }, { 0, 0, 1 }, 0, { 0.45, 0.74, 0.5 }, { 0, 0, 1 }, 0, { 0, 0, 0 }, { 0, 0, 0 }, 0, 0.22, 0.85, 1.1 },
  { 1, LONGSWORD, { { { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, 0, 0, 0 }, { { 0.27, -0.26, 0.15 }, { 0.9, 0.4, -0.16 }, { 0, 0, 1 }, 1, -0.46, 0.24 },
      { { 0.13, 0.04, 0.2 }, { -0.42, 0.9, 0.05 }, { 0, 0, 1 }, 1, -0.54, 0.36 },
      { { 0.27, 0.22, 0.16 }, { 0.95, -0.18, -0.25 }, { 0, 1, 0 }, 1, -0.56, 0.38 },
      { { 0.35, -0.46, 0.02 }, { 0.8, -0.6, 0 }, { 0, 0, 1 }, 0, 0.3, -0.12 } },
    { 0.21, 0.27, 0.05, { 0.04, 0.75 }, 0.19, 0.08 }, { 0.05, 0.05, -0.17 }, { -0.71, -0.69, -0.12 }, { 0, 0, 1 }, 0.07, { 0.38, 0.78, 0.5 }, { 0, 0, 1 }, 1, { 0.2, 0.35, -0.91 }, { 0, 1, 0 }, 1, 0.3, 1.15, 1.7 },
  { 1, KATANA, { { { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 }, 0, 0, 0 }, { { 0.37, -0.3, 0 }, { 0.94, 0.34, 0 }, { 0, 0, 1 }, 0, 0, 0 },
      { { 0.1, 0.44, -0.01 }, { -0.68, 0.72, 0.1 }, { 0, 0, 1 }, 1, -0.24, 0.06 },
      { { 0.11, 0.1, 0.17 }, { -0.5, 0.8, 0.22 }, { 0, 0, 1 }, 1, -0.6, 0.4 },
      { { 0.36, -0.42, 0 }, { 0.86, -0.5, 0 }, { 0, 0, 1 }, 0, 0, 0 } },
    { 0.19, 0.2, 0.01, { 0, 0.2 }, 0.16, 0.22 }, { 0.1, 0.03, -0.15 }, { -0.88, -0.42, -0.2 }, { 0, 0, 1 }, 0.11, { 0.74, 0.36, 0.56 }, { -0.5, 0.1, 0.85 }, 0, { 0, 0, 0 }, { 0, 0, 0 }, 1, 0.26, 1.05, 1.9 }
};
#undef NOCUT
/* of the time it takes to draw: the hand is at the hilt, the point is free */
#define AT_HILT 0.24
#define FREE 0.70
static const blade_def *blade_kind(int prop) { return prop == CM_PROP_SWORD ? &BLADES[0] : prop == CM_PROP_LONGSWORD ? &BLADES[1] : prop == CM_PROP_KATANA ? &BLADES[2] : 0; }
static const blade_def *blade_of(const cm_state *S) { return S->kit > 0 && S->kit <= CM_KIT_SHOVEL && KITS[S->kit].n ? blade_kind(KITS[S->kit].props[0]) : 0; }
static const swing_def *cut_of(const cm_action *a) { const blade_def *B = blade_kind(a->blade); return &(B ? B : &BLADES[0])->cuts[a->kind]; }
static double out_of(double q) { return cm_smooth(0.22, 0.95, q); }      /* how far it counts as drawn */
/* How a blow goes that may be stopped on its way: when it is wound up (w), when the cut is over (c), when he stands again (e), when it would land (hit), and how far his body
   is with it, which is stopped as well (T). */
typedef struct { double w, c, e, hit, T; } blow_course;
#define BITE 0.15
#define REST 0.10
static blow_course course(const cm_action *a) {
  const swing_def *K = cut_of(a);
  blow_course o;
  o.w = K->wind; o.c = K->wind + K->cut; if (a->stopped) o.c = a->stop_T + REST;
  o.e = o.c + K->back; o.hit = K->wind + K->lands * K->cut; o.T = a->stopped && a->T > a->stop_T ? a->stop_T + 0.04 * (1 - exp((a->stop_T - a->T) / 0.04)) : a->T;
  return o;
}
/* how much of the cut is done, T into the blow: stopped by something hard it springs back a little, in something softer it goes on a little */
static double cut_to(const cm_action *a, double T) {
  const swing_def *K = cut_of(a);
  double d;
  if (!a->stopped || T <= a->stop_T) return cm_clamp((T - K->wind) / K->cut, 0, 1);
  d = T - a->stop_T; return cm_clamp(a->stop_s - (K->thrust ? 0.05 : 0.16 / fabs(K->a - K->b)) * fmax(0, 1 - 3 * a->stop_give) * (1 - exp(-d / 0.035)) + 0.03 * a->stop_give / K->cut * (1 - exp(-d / 0.03)), 0, 1);
}
static const struct { int hand; double dur, hit; } PUNCH[4] = { { 0, 0, 0 }, { 1, 0.34, 0.36 }, { 0, 0.50, 0.42 }, { 1, 0.56, 0.46 } };
static const double CRATE[3] = { 0.44, 0.36, 0.50 };          /* depth, height, width */

typedef struct { double lean, tw, side, ext, load, wind, hit, jaw, alert, sting, rear, shut; int ink; } act_out;
typedef struct { double o[2], th, z, yaw, roll; } place_t;      /* yaw: turned about its rear end to the left; roll: turned about its own length, its top to the right */

static void add3(const double a[3], const double b[3], double o[3]) { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; }
static void sub3(const double a[3], const double b[3], double o[3]) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; }
static double dot3(const double a[3], const double b[3]) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static double len3(const double a[3]) { return sqrt(dot3(a, a)); }
static void lerp3(const double a[3], const double b[3], double t, double o[3]) { o[0] = cm_lerp(a[0], b[0], t); o[1] = cm_lerp(a[1], b[1], t); o[2] = cm_lerp(a[2], b[2], t); }
static void set3(double o[3], double x, double y, double z) { o[0] = x; o[1] = y; o[2] = z; }
/* Which way the elbow of a hand that holds something points. Low and near the body the upper arm hangs and the elbow is
   behind and close to the ribs; the higher the hand, the further out it goes; and one that is high on the other side has the elbow
   in front, or the arm would go through the chest. With a tool the back bends, and the arm with it. */
static void by_him(const double p[3], const double chest[3], const double f[3], const double u[3], int sg, int tool, double o[3]) {
  double x = p[0] - chest[0], y = p[1] - chest[1], hi = cm_smooth(-0.22, 0.10, x * u[0] + y * u[1] + 0.04), cr = hi * cm_smooth(-0.05, 0.15, -sg * (p[2] - chest[2])), a, b, c;
  if (!tool) { set3(o, cm_lerp(-0.45, 0.70, cr), cm_lerp(-0.95, -0.70, cr), sg * cm_lerp(cm_lerp(0.24 + 0.16 * cm_smooth(0.22, 0.42, x * f[0] + y * f[1]), 0.60, hi), 0.15, cr)); return; }
  a = cm_lerp(-0.50, -0.25, hi); b = cm_lerp(-0.80, -0.35, hi); c = cm_lerp(0.35, 1, fmax(hi, 0.7 * cm_smooth(0.35, 0.80, -f[1])));
  set3(o, f[0] * a + u[0] * b, f[1] * a + u[1] * b, sg * c);
}
static void copy3(double o[3], const double a[3]) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; }

static void scale3(const double a[3], double k, double o[3]) { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; }
static void axpy3(const double a[3], const double d[3], double k, double o[3]) { set3(o, a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k); }
static void unit3(double a[3]) { double l = len3(a); if (l == 0) l = 1; scale3(a, 1 / l, a); }
static void cross3(const double a[3], const double b[3], double o[3]) { set3(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); }

static const kit_def *held_kit(const cm_state *S, const cm_character *ch) { return ch->mount_type == CM_MOUNT_HELD && S->kit ? &KITS[S->kit] : 0; }
static void full_ammo(cm_state *S, const cm_character *ch) {
  const kit_def *k = &KITS[S->kit];
  int i;
  S->ammo[0] = S->ammo[1] = 0;
  for (i = 0; i < k->n; i++) S->ammo[i] = cm_thing_of(ch, k->props[i])->rounds;
}
void cm_kit_fill(cm_state *S, const cm_character *ch) { full_ammo(S, ch); }

/* A prop at a place: o is its rear end, th its angle in the body's forward-up plane, z how far to the side. */
static void prop_turned(const cm_character *ch, int kind, const double o[2], double th, double z, double yaw, double fore, double roll, cm_prop_pose *w) {      /* fore: where along it the other hand is, or 0 */
  const cm_held *D = cm_thing_of(ch, kind);
  double d[3], n[3];
  d[0] = cos(th); d[1] = sin(th); n[0] = -sin(th); n[1] = cos(th); d[2] = n[2] = 0;
  if (yaw != 0) { double cy = cos(yaw), sy = sin(yaw); d[2] = -d[0] * sy; d[0] = d[0] * cy; n[2] = -n[0] * sy; n[0] = n[0] * cy; }
  if (roll != 0) { double x[3], c = cos(roll), s = sin(roll); cross3(d, n, x); set3(n, n[0] * c + x[0] * s, n[1] * c + x[1] * s, n[2] * c + x[2] * s); }
  memset(w, 0, sizeof *w);
  w->kind = kind; w->has_fore = D->has_fore;
  set3(w->o, o[0], o[1], z);
#define PT(dst, ax, ay) set3(dst, o[0] + d[0] * (ax) + n[0] * (ay), o[1] + d[1] * (ax) + n[1] * (ay), yaw != 0 || roll != 0 ? z + d[2] * (ax) + n[2] * (ay) : z)
  PT(w->muzzle, D->len, 0); PT(w->body, D->body, 0); PT(w->grip, D->grip[0], D->grip[1]); PT(w->grip_low, D->grip_low[0], D->grip_low[1]);
  if (D->has_fore) PT(w->fore, fore != 0 ? fore : D->fore[0], D->fore[1]);
  PT(w->mag_a, D->mag_a[0], D->mag_a[1]); PT(w->mag_b, D->mag_b[0], D->mag_b[1]);
#undef PT
  set3(w->dir, d[0], d[1], d[2]); set3(w->up, n[0], n[1], n[2]);
}
static void prop_at(const cm_character *ch, int kind, const double o[2], double th, double z, cm_prop_pose *w) { prop_turned(ch, kind, o, th, z, 0, 0, 0, w); }
/* the same from where it is in the world, the way it points and its up: for things that lie about (clio_motion_falls.c) */
void cm_prop_along(int kind, const cm_held *D, const double o[3], const double d[3], const double n[3], cm_prop_pose *w) {
  memset(w, 0, sizeof *w);
  w->kind = kind; w->has_fore = D->has_fore; copy3(w->o, o);
#define PT(dst, ax, ay) set3(dst, o[0] + d[0] * (ax) + n[0] * (ay), o[1] + d[1] * (ax) + n[1] * (ay), o[2] + d[2] * (ax) + n[2] * (ay))
  PT(w->muzzle, D->len, 0); PT(w->body, D->body, 0); PT(w->grip, D->grip[0], D->grip[1]); PT(w->grip_low, D->grip_low[0], D->grip_low[1]);
  if (D->has_fore) PT(w->fore, D->fore[0], D->fore[1]);
  PT(w->mag_a, D->mag_a[0], D->mag_a[1]); PT(w->mag_b, D->mag_b[0], D->mag_b[1]);
#undef PT
  copy3(w->dir, d); copy3(w->up, n);
}
int cm_kit_civil(int kit) { return kit > 0 && kit <= CM_KIT_SHOVEL && KITS[kit].civil; }

/* How a body holds what it holds when its chest is thick: armour, or a broad build. A gun for two hands points as far to the
   left as it takes for the left hand to reach it, and when it is aimed the body turns by as much to the right, as a shooter does. */
typedef struct { double F, w, room, reach, sw, pocket; cm_bulk *H; const cm_character *ch; } thick_t;
static double chest_face(const thick_t *T, double z) { return fabs(z) >= T->w ? 0 : T->F * sqrt(1 - z * z / (T->w * T->w)); }
/* A gun for the shoulder (js/core.js, shoulderHold): the middle of its butt in the hollow of the right shoulder, the eye on its line of
   sight, the head bent and tilted to it, the shoulder raised to meet it; and as little to the left as lets the left hand reach a good place on it. */
#define AIM_SKULL 0.08
#define AIM_TILT 0.26
#define AIM_NOD 1.15
#define AIM_NECK 0.95
#define AIM_UP 0.065
#define AIM_ON 0.03
#define AIM_INW 0.035
#define AIM_LOW -0.055
static const double AIM_FACE[3] = { 0.085, 0.092, 0.032 };
static const double *face_of(const cm_character *ch) { return ch->has_face ? ch->face : AIM_FACE; }
static void nape_of(const cm_character *ch, double N[3]) { if (ch->has_nape) copy3(N, ch->nape); else set3(N, 0, 0, ch->torso_neck + 0.7 * ch->torso_head_r - AIM_SKULL); }
static void shoulder_hold(const thick_t *T, int kind) {
  const cm_held *D = cm_thing_of(T->ch, kind);
  const double *E = face_of(T->ch);
  double reach = 0.95 * (T->ch->arm_upper + T->ch->arm_lower), sw = T->sw, N[3], R, c = cos(AIM_TILT), s = sin(AIM_TILT), eu = E[1] * c - E[2] * s, er = E[1] * s + E[2] * c;
  double y, x = T->pocket, least = fmin(D->near_, D->fore[0]), z1 = 0.76 * sw - AIM_INW, z0 = fmin(0.10, z1), best = 0, b_z = 0, b_yaw = 0, b_f = 0, z, yaw, f;
  int i, any = 0;
  nape_of(T->ch, N); R = AIM_NECK * N[2];
  y = cm_clamp(N[1] + R * cos(AIM_NOD) + eu - D->eye + D->butt, -0.09, 0.07) - D->butt;
  for (z = z1; z >= z0 - 1e-9; z -= 0.02) for (yaw = 0; yaw <= 1 + 1e-9; yaw += 0.03) for (f = D->fore[0]; f >= least - 1e-9; f -= 0.02) {
    double cy = cos(yaw), sy = sin(yaw), l[3], g[3], t[3], p[3], dl, dg, b, far, cost;
    set3(l, x + f * cy, y + D->fore[1], z - f * sy); set3(g, x + D->grip[0] * cy, y + D->grip[1], z - D->grip[0] * sy);
    set3(t, l[0] - AIM_ON, l[1] + 0.04, l[2] + sw - 0.02); dl = len3(t); set3(t, g[0] - AIM_ON, g[1] + 0.04 - AIM_UP, g[2] - sw + AIM_INW); dg = len3(t);
    /* how near the base of the skull comes to its place behind the sights */
    set3(p, x - er * sy - N[0], y + D->eye - eu - N[1], z - er * cy); b = p[0] * cy - p[2] * sy; far = sqrt(fmax(0, dot3(p, p) - b * b));
    cost = yaw + 1.6 * (D->fore[0] - f) + 1.5 * (z1 - z) + 12 * (fmax(0, dl - reach) + fmax(0, dg - reach) + fmax(0, chest_face(T, l[2]) + T->room - l[0]) + fmax(0, chest_face(T, g[2]) + T->room - g[0]) + fmax(0, far - 0.98 * R));
    for (i = 1; i < 4; i++) cost += 4 * fmax(0, chest_face(T, cm_lerp(-sw, l[2], 0.25 * i)) + 0.5 * T->room - 0.25 * i * l[0]);      /* (and the arm has to come round the chest to it) */
    if (!any || cost < best) { any = 1; best = cost; b_z = z; b_yaw = yaw; b_f = f; }
  }
  T->H->at[kind].on = T->H->at[kind].rest = 1; T->H->at[kind].x = x; T->H->at[kind].y = y + D->butt; T->H->at[kind].z = b_z; T->H->at[kind].yaw = b_yaw; T->H->at[kind].fore = b_f;
  T->H->at[kind].butt = D->butt; T->H->at[kind].low = fmin(y + D->butt, AIM_LOW);
}
/* how this body holds this thing, where that is worked out: for a measured body once for all, for the others when they take it up; -1: it is not */
static int hold_of(cm_state *S, const cm_character *ch, int kind, const cm_bulk **H) {
  const cm_held *D = cm_thing_of(ch, kind);
  if (ch->bulk && ch->bulk->at[kind].on) { *H = ch->bulk; return kind; }
  if (!(D->near_ > 0) || !D->has_fore) return -1;
  if (S->hold.of != D) {
    thick_t T;
    memset(&S->hold, 0, sizeof S->hold); S->hold.of = D;
    T.F = 0.148; T.w = 0.17; T.room = 0.05; T.reach = 0; T.sw = ch->torso_shoulder_w; T.pocket = 0.09; T.H = &S->hold.at; T.ch = ch; shoulder_hold(&T, kind);
  }
  *H = &S->hold.at; return kind;
}
static void two_hands(const thick_t *T, int kind, double z, double y, double x, double least, double most) {
  const cm_held *D = cm_thing_of(T->ch, kind);
  double yaw, s, best = 0, b_yaw = 0, b_s = 0, sw = T->sw;
  int i, any = 0;
  for (yaw = 0; yaw <= most + 1e-9; yaw += 0.05) for (s = D->fore[0]; s >= least - 1e-9; s -= 0.02) {
    double c = cos(yaw), n = sin(yaw), l[3], g[3], dl, dg, cost;
    set3(l, x + s * c, y + D->fore[1], z - s * n); set3(g, x + D->grip[0] * c, y + D->grip[1], z - D->grip[0] * n);
    dl = sqrt(l[0] * l[0] + (l[1] + 0.04) * (l[1] + 0.04) + (l[2] + sw) * (l[2] + sw)); dg = sqrt(g[0] * g[0] + (g[1] + 0.04) * (g[1] + 0.04) + (g[2] - sw) * (g[2] - sw));
    cost = yaw + 1.6 * (D->fore[0] - s) + 12 * fmax(0, dl - T->reach) + 12 * fmax(0, dg - T->reach) + 12 * fmax(0, chest_face(T, l[2]) + T->room - l[0]) + 12 * fmax(0, chest_face(T, g[2]) + T->room - g[0]);
    for (i = 1; i < 4; i++) cost += 4 * fmax(0, chest_face(T, cm_lerp(-sw, l[2], 0.25 * i)) + 0.5 * T->room - 0.25 * i * l[0]);      /* (and the arm has to come round the chest to it) */
    if (!any || cost < best) { any = 1; best = cost; b_yaw = yaw; b_s = s; }
  }
  T->H->at[kind].on = 1; T->H->at[kind].x = x; T->H->at[kind].y = y; T->H->at[kind].z = z; T->H->at[kind].yaw = b_yaw; T->H->at[kind].fore = b_s;
}
void cm_bulk_fit(const cm_character *ch, double front, double wide, double hip, double arm, double top, cm_bulk *H) {
  thick_t T;
  double sw = ch->torso_shoulder_w, w = fmax(wide, 0.12), bz;
  if (arm == 0) arm = 0.05;
  if (hip == 0) hip = w;
  memset(H, 0, sizeof *H);
  T.F = front; T.w = w; T.room = 0.02 + arm; T.reach = 0.94 * (ch->arm_upper + ch->arm_lower); T.sw = sw; T.H = H; T.ch = ch;
  T.pocket = 0.02 + (ch->has_pocket ? ch->pocket : 0.75 * chest_face(&T, 0.7 * sw)); shoulder_hold(&T, CM_PROP_RIFLE); shoulder_hold(&T, CM_PROP_SHOTGUN);
  /* fired from the hip: beside the body, where it is not too broad for the left hand to come round */
  bz = fmax(w, hip) + arm + 0.008; bz = bz < 1.35 * sw ? fmax(sw, bz) : 0.6 * sw; two_hands(&T, CM_PROP_CHAINGUN, bz, -0.30, bz > w ? -0.04 : chest_face(&T, bz) + 0.03, 0.30, 1.1); two_hands(&T, CM_PROP_FLAMER, 0.6 * sw, -0.30, chest_face(&T, 0.6 * sw) + 0.03, 0.30, 1.1);
  two_hands(&T, CM_PROP_LAUNCHER, 0.85 * sw, fmax(0.06, top + 0.03), front + 0.04 - 0.50, 0.55, 0.9);
#define AT(k, X, Y, Z) H->at[k].on = 1; H->at[k].x = X; H->at[k].y = Y; H->at[k].z = Z
  AT(CM_PROP_SIDEGUN, 0.06, -0.34, fmax(0.25, hip + 0.08)); AT(CM_PROP_SWORD, fmax(0.20, front + 0.05), -0.24, fmax(0.21, 0.8 * sw)); AT(CM_PROP_SHIELD, fmax(0.30, front + 2 * arm + 0.03), -0.36, -0.20);
#undef AT
  H->front = front; H->side = hip + arm + 0.02;
}
/* the blade at home in its scabbard: the scabbard's mouth (m), which way it points (d) and its back (n). u, f, s: up, forward and right of the hips; wide: how far out the hip is */
static void home_of(const blade_def *Q, const double root[3], const double u[3], const double f[3], const double s[3], double wide, double m[3], double d[3], double n[3]) {
  double o[3], z = Q->at[2] + 0.17 - wide, l;
  int i;
  for (i = 0; i < 3; i++) { d[i] = f[i] * Q->way[0] + u[i] * Q->way[1] + s[i] * Q->way[2]; o[i] = f[i] * Q->over[0] + u[i] * Q->over[1] + s[i] * Q->over[2]; m[i] = root[i] + (f[i] * Q->at[0] + u[i] * Q->at[1] + s[i] * z); }
  cross3(o, d, n); scale3(d, 1 / len3(d), d); axpy3(n, d, -dot3(n, d), n); l = len3(n); scale3(n, 1 / l, n);
}
static double hip_wide(const cm_character *ch) { return fmax(0.17, ch->bulk ? ch->bulk->side - 0.09 : 0); }      /* (what is widest there are the pockets) */
static void sheathed(cm_pose *P, int kind, const cm_character *ch, const double o[3], const double d[3], const double n[3]) {
  const cm_held *D = cm_thing_of(ch, kind);
  P->has_sheath = 1; P->sheath.kind = kind; P->sheath.held = 0; copy3(P->sheath.o, o); copy3(P->sheath.dir, d); copy3(P->sheath.up, n); axpy3(o, d, D->len - D->body + 0.03, P->sheath.end);
}
/* where it hangs when nothing is done with it: on a ladder, in the water, on the way down */
void cm_wear_sheath(const cm_state *S, const cm_character *ch, cm_pose *P) {
  const blade_def *Q = ch->kind == CM_BIPED && ch->mount_type == CM_MOUNT_HELD ? blade_of(S) : 0;
  double u[3], f[3], s[3], l, m[3], d[3], n[3];
  if (!Q || P->has_sheath) return;
  if (P->n_props && blade_kind(P->prop[0].kind) && P->prop[0].stow > 0.99) { const cm_prop_pose *w = &P->prop[0]; axpy3(w->o, w->dir, cm_thing_of(ch, w->kind)->body, m); sheathed(P, w->kind, ch, m, w->dir, w->up); return; }      /* (the blade is in it) */
  if (P->has_ways) copy3(u, P->hu); else copy3(u, P->u);
  copy3(f, P->f); cross3(f, u, s); l = len3(s); scale3(s, 1 / (l != 0 ? l : 1), s); cross3(u, s, f); home_of(Q, P->base.root, u, f, s, hip_wide(ch), m, d, n); sheathed(P, KITS[S->kit].props[0], ch, m, d, n);
}
static place_t stow_place(int kind, int k, const double root[3], const double u[3], const double f[3], double zc) {
  double down = atan2(-u[1], -u[0]);
  place_t p;
  p.yaw = p.roll = 0;
  if (kind == CM_PROP_CHAINGUN) { p.o[0] = root[0] + 0.72 * u[0] - 0.25 * f[0]; p.o[1] = root[1] + 0.72 * u[1] - 0.25 * f[1]; p.th = down; p.z = zc - 0.02; }           /* across the back, and more of it */
  else if (kind == CM_PROP_SIDEGUN) { p.o[0] = root[0] + 0.72 * u[0] - 0.25 * f[0]; p.o[1] = root[1] + 0.72 * u[1] - 0.25 * f[1]; p.th = down; p.z = zc + (k == 0 ? 0.11 : -0.11); }
  else if (kind == CM_PROP_RIFLE || kind == CM_PROP_SHOTGUN || kind == CM_PROP_LAUNCHER || kind == CM_PROP_FLAMER) { p.o[0] = root[0] + 0.65 * u[0] - 0.22 * f[0]; p.o[1] = root[1] + 0.65 * u[1] - 0.22 * f[1]; p.th = down; p.z = zc - 0.02; }                  /* muzzle down across the back */
  else if (blade_kind(kind)) {      /* in a scabbard on the left hip, point down and back */
    static const double zax[3] = { 0, 0, 1 };
    double m[3], d[3], n[3], h, n0[3], r0[3], bd = PROPS[kind].body;
    home_of(blade_kind(kind), root, u, f, zax, 0.17, m, d, n); h = sqrt(d[0] * d[0] + d[2] * d[2]); p.th = atan2(d[1], -h); p.yaw = atan2(d[2], -d[0]);
    set3(n0, -sin(p.th) * cos(p.yaw), cos(p.th), sin(p.th) * sin(p.yaw)); cross3(d, n0, r0); p.o[0] = m[0] - d[0] * bd; p.o[1] = m[1] - d[1] * bd; p.z = m[2] - d[2] * bd; p.roll = atan2(dot3(n, r0), dot3(n, n0));
  }
  else if (kind == CM_PROP_HAMMER) { p.o[0] = root[0] - 0.20 * u[0] - 0.03 * f[0]; p.o[1] = root[1] - 0.20 * u[1] - 0.03 * f[1]; p.th = down + PI; p.z = root[2] + 0.19; }      /* in a loop at the right hip, its head up */
  else if (kind == CM_PROP_AXE || kind == CM_PROP_PICKAXE || kind == CM_PROP_SHOVEL) { double q = kind == CM_PROP_SHOVEL ? 0.42 : 0.18; p.o[0] = root[0] - q * u[0] - 0.23 * f[0]; p.o[1] = root[1] - q * u[1] - 0.23 * f[1]; p.th = down + PI; p.z = zc + 0.05; p.roll = kind == CM_PROP_SHOVEL ? 0 : 0.5 * PI; }      /* on the back, head up */
  else if (kind == CM_PROP_SHIELD) { p.o[0] = root[0] + 0.10 * u[0] - 0.20 * f[0]; p.o[1] = root[1] + 0.10 * u[1] - 0.20 * f[1]; p.th = down + PI; p.z = zc; }              /* slung on the back */
  else if (kind == CM_PROP_CASE) { p.o[0] = root[0] - 0.12 * u[0] - 0.21 * f[0]; p.o[1] = root[1] - 0.12 * u[1] - 0.21 * f[1]; p.th = atan2(f[1], f[0]); p.z = root[2] + 0.20; }   /* let go of: against the right thigh */
  else if (kind == CM_PROP_TROLLEY) { p.o[0] = root[0] - 0.80 * u[0] - 0.34 * f[0]; p.o[1] = root[1] - 0.80 * u[1] - 0.34 * f[1]; p.th = down + PI; p.z = zc + 0.22; }           /* let go of: standing behind */
  else { p.o[0] = root[0] + 0.05 * u[0] + 0.03 * f[0]; p.o[1] = root[1] + 0.05 * u[1] + 0.03 * f[1]; p.th = down + 0.2; p.z = root[2] + (k == 0 ? 0.15 : -0.15); }           /* hip holsters */
  return p;
}
static place_t ready_place(int kind, int k, const double chest[3], const double u[3], const double f[3], double W, double kick, const cm_character *ch, int both, const cm_bulk *Hb, double up, double roll) {      /* up: how far it is raised to the eye */
  place_t p;
  p.yaw = p.roll = 0;
  if (Hb && Hb->at[kind].rest) {
    double y = cm_lerp(Hb->at[kind].low, Hb->at[kind].y, up), x = Hb->at[kind].x, bt = Hb->at[kind].butt, c = cos(W), s = sin(W), cy = cos(Hb->at[kind].yaw), sy = sin(Hb->at[kind].yaw), n[3];
    set3(n, -s * cy, c, s * sy); if (roll != 0) { double d[3], q[3]; set3(d, c * cy, s, -c * sy); cross3(d, n, q); set3(n, n[0] * cos(roll) + q[0] * sin(roll), n[1] * cos(roll) + q[1] * sin(roll), n[2] * cos(roll) + q[2] * sin(roll)); }
    p.o[0] = chest[0] + y * u[0] + x * f[0] + c * kick - n[0] * bt; p.o[1] = chest[1] + y * u[1] + x * f[1] + s * kick - n[1] * bt; p.th = W; p.z = chest[2] + Hb->at[kind].z - n[2] * bt; p.yaw = Hb->at[kind].yaw; p.roll = roll;
    return p;
  }
  if (Hb && Hb->at[kind].on) {
    double hx = Hb->at[kind].x, hy = Hb->at[kind].y, hz = Hb->at[kind].z;
    p.o[0] = chest[0] + hy * u[0] + hx * f[0] + cos(W) * kick; p.o[1] = chest[1] + hy * u[1] + hx * f[1] + sin(W) * kick;
    p.th = kind == CM_PROP_SWORD ? 0.95 + 0.3 * W : kind == CM_PROP_SHIELD ? atan2(u[1], u[0]) - 0.12 : W; p.z = chest[2] + (k ? -hz : hz) * (kind == CM_PROP_SHIELD ? -1 : 1); p.yaw = Hb->at[kind].yaw;
    return p;
  }
  /* a chaingun is fired from the hip: it turns about a point in front of the right hip, and recoil drives it straight back.
     One of a pair is out at its own side */
  if (kind == CM_PROP_LAUNCHER) {      /* a launcher lies on the right shoulder, two fifths of it behind */
    p.o[0] = chest[0] + 0.06 * u[0] + cos(W) * (kick - 0.42); p.o[1] = chest[1] + 0.06 * u[1] + sin(W) * (kick - 0.42); p.th = W; p.z = chest[2] + 0.16;
  } else if (kind == CM_PROP_CHAINGUN || kind == CM_PROP_FLAMER) {
    p.o[0] = chest[0] - 0.36 * u[0] + 0.10 * f[0] + cos(W) * (kick - 0.30); p.o[1] = chest[1] - 0.36 * u[1] + 0.10 * f[1] + sin(W) * (kick - 0.30); p.th = W; p.z = chest[2] + (kind == CM_PROP_FLAMER ? 0.13 : 0.20);
  } else if (kind == CM_PROP_SIDEGUN) {
    p.o[0] = chest[0] - 0.34 * u[0] + 0.06 * f[0] + cos(W) * (kick - 0.26); p.o[1] = chest[1] - 0.34 * u[1] + 0.06 * f[1] + sin(W) * (kick - 0.26); p.th = W; p.z = chest[2] + (k == 0 ? 0.25 : -0.25);
  } else if (kind == CM_PROP_SWORD) { p.o[0] = chest[0] - 0.24 * u[0] + 0.20 * f[0]; p.o[1] = chest[1] - 0.24 * u[1] + 0.20 * f[1]; p.th = 0.95 + 0.3 * W; p.z = chest[2] + 0.21; }
  else if (kind == CM_PROP_SHIELD) { p.o[0] = chest[0] - 0.36 * u[0] + 0.30 * f[0]; p.o[1] = chest[1] - 0.36 * u[1] + 0.30 * f[1]; p.th = atan2(u[1], u[0]) - 0.12; p.z = chest[2] - 0.20; }
  /* a case hangs level from the right hand at the end of a straight arm; a case on wheels leans from its axle up to the hand held low behind */
  else if (kind == CM_PROP_CASE) { p.o[0] = chest[0] - 0.04 * u[0] - 0.19; p.o[1] = chest[1] - 0.04 * u[1] - 0.565 - (ch->arm_upper + ch->arm_lower - 0.56); p.th = 0; p.z = chest[2] + 0.25; }
  else if (kind == CM_PROP_TROLLEY) { p.o[0] = chest[0] - 0.04 * u[0] - 0.20 - 0.98 * cos(0.85); p.o[1] = chest[1] - 0.04 * u[1] - 0.50 - (ch->arm_upper + ch->arm_lower - 0.56) - 0.98 * sin(0.85); p.th = 0.85; p.z = chest[2] + 0.22; }
  else if (both) {      /* one pistol in both hands: in front of the middle of him, nearer when the muzzle is down; aimed, it is at arm's length before the right eye */
    const cm_held *D = cm_thing_of(ch, kind);
    const double *E = face_of(ch);
    double lv = cm_smooth(-0.45, -0.05, W), al = (ch->arm_upper + ch->arm_lower) / 0.56, rb = cm_lerp(0.37, 0.44, lv) * al + kick, wh = 0.97 * (ch->arm_upper + ch->arm_lower), sw = ch->torso_shoulder_w, hb = cm_lerp(-0.02, 0.12, lv), N[3], a[2], b[2], h[2], hd, ey, re = 0.42 * al;
    nape_of(ch, N); ey = N[1] + 0.98 * N[2] + E[1] - 0.012; a[0] = chest[0] + hb * u[0] + cos(W) * rb; a[1] = chest[1] + hb * u[1] + sin(W) * rb;
    /* (the line from the eye to the sights; the gun hangs under it, as far out as the arms reach) */
    b[0] = chest[0] + ey * u[0] + (N[0] + 0.2 * N[2]) * f[0] + sin(W) * D->eye; b[1] = chest[1] + ey * u[1] + (N[0] + 0.2 * N[2]) * f[1] - cos(W) * D->eye;
    h[0] = b[0] - chest[0] + 0.04 * u[0] - sin(W) * D->grip_low[1]; h[1] = b[1] - chest[1] + 0.04 * u[1] + cos(W) * D->grip_low[1]; hd = h[0] * cos(W) + h[1] * sin(W);
    re = fmin(re, sqrt(fmax(0.01, hd * hd - h[0] * h[0] - h[1] * h[1] - (sw + 0.03) * (sw + 0.03) + wh * wh)) - hd - D->grip[0]) + kick; b[0] = b[0] + cos(W) * re; b[1] = b[1] + sin(W) * re;
    p.o[0] = cm_lerp(a[0], b[0], up); p.o[1] = cm_lerp(a[1], b[1], up); p.th = W - 6 * kick; p.z = chest[2] + fmin(E[2], 0.032) * up;
  } else {
    double r = 0.50 + kick;                                    /* arm's length; recoil also flips the muzzle up */
    p.o[0] = chest[0] + 0.03 * u[0] + cos(W) * r; p.o[1] = chest[1] + 0.03 * u[1] + sin(W) * r; p.th = W - 8 * kick; p.z = chest[2] + (k == 0 ? 0.08 : -0.08);
  }
  return p;
}
static place_t belt_place(int k, const double root[3], const double u[3], const double f[3]) {      /* a pistol brought down to the magazine holder on the belt */
  place_t p;
  p.o[0] = root[0] + 0.20 * u[0] + 0.16 * f[0]; p.o[1] = root[1] + 0.20 * u[1] + 0.16 * f[1]; p.th = 0.1; p.z = root[2] + (k == 0 ? 0.12 : -0.12); p.yaw = p.roll = 0;
  return p;
}
static place_t mix_place(place_t a, place_t b, double t) {
  place_t p;
  p.o[0] = cm_lerp(a.o[0], b.o[0], t); p.o[1] = cm_lerp(a.o[1], b.o[1], t); p.th = a.th + cm_wrap_pi(b.th - a.th) * t; p.z = cm_lerp(a.z, b.z, t);
  p.yaw = a.yaw != 0 || b.yaw != 0 ? cm_lerp(a.yaw, b.yaw, t) : 0; p.roll = a.roll != 0 || b.roll != 0 ? cm_lerp(a.roll, b.roll, t) : 0;
  return p;
}
static void simple_event(cm_state *S, int type, int gun) {
  cm_event e;
  memset(&e, 0, sizeof e);
  e.type = type; e.gun = gun; e.leg = -1;
  cm_event_push(S, &e);
}
static cm_action *new_action(cm_state *S, int name, double dur) {
  memset(&S->action, 0, sizeof S->action);
  S->act = name; S->action.dur = dur;
  return &S->action;
}

/* Loading a gun round by round, and working its fore-end: js/core.js, LOAD and PUMP */
#define LOAD_GO 0.40
#define LOAD_TAKE 0.12
#define LOAD_AT 0.60
#define LOAD_IN 0.78
#define LOAD_BACK 0.32
#define LOAD_TILT 0.70
#define PUMP_FROM 0.05
#define PUMP_BACK 0.23
#define PUMP_HOME 0.42
static double stroke(double x) { return 0.5 * (x * x * (3 - 2 * x) + 1 - cos(0.5 * PI * x)); }      /* it does not slow down before its stop */
static double pumped(double t, double T) { double k = fmin(1, T / 0.50), a = PUMP_FROM * k, b = PUMP_BACK * k, c = PUMP_HOME * k; return t <= a || t >= c ? 0 : t < b ? stroke((t - a) / (b - a)) : 1 - stroke((t - b) / (c - b)); }

int cm_start_reload(cm_state *S, const cm_character *ch, int asked) {
  const kit_def *kit = held_kit(S, ch);
  int q[2], nq = 0, i;
  cm_action *a;
  if (!kit || kit->melee || S->act || S->armed.x < 0.8 || (S->mode != CM_MODE_GROUND && S->mode != CM_MODE_RIDE)) return 0;
  for (i = 0; i < kit->n; i++) if (S->ammo[i] < cm_thing_of(ch, kit->props[i])->rounds) q[nq++] = i;
  if (!nq && asked && !(cm_thing_of(ch, kit->props[0])->each > 0)) for (i = 0; i < kit->n; i++) q[nq++] = i;
  if (!nq) return 0;
  a = new_action(S, CM_ACT_RELOAD, cm_thing_of(ch, kit->props[q[0]])->reload * sqrt(ch->L / 0.92));
  a->n_queue = nq; a->queue[0] = q[0]; a->queue[1] = nq > 1 ? q[1] : 0; a->gun = q[0];
  if (kit->n == 1 && cm_thing_of(ch, kit->props[0])->each > 0) {
    const cm_held *D = cm_thing_of(ch, kit->props[0]);
    double k = sqrt(ch->L / 0.92);
    a->n = D->rounds - S->ammo[0]; a->k = 0; a->empty = !(S->ammo[0] > 0); a->end = (LOAD_GO + (a->n - 1 + LOAD_IN) * D->each) * k; a->dur = a->end + LOAD_BACK * k;
  }
  simple_event(S, CM_EV_RELOAD, q[0]);
  return 1;
}

/* ---- weight (js/core.js, 'weight'): what is carried is felt */
/* a lighter gun of the same power kicks harder */
static double lighter(const cm_held *D, const cm_style *st) { return st->weight > 0 && D->was > 0 ? cm_lerp(1, cm_clamp(D->was / (D->mass + D->feed), 0.2, 4), st->weight) : 1; }
double cm_heft(const cm_character *ch, const cm_state *S, int i, int kind) {
  const cm_held *D = cm_thing_of(ch, kind);
  return D->mass + D->feed * (D->rounds ? cm_clamp((double)S->ammo[i < 2 ? i : 1] / D->rounds, 0, 1) : D->feed != 0 ? 1 : 0);
}
/* how hard it is to swing round, held at its grip (kg m2) */
static double swinging(const cm_character *ch, const cm_state *S, int i, int kind) { const cm_held *D = cm_thing_of(ch, kind); double m = cm_heft(ch, S, i, kind), a = D->com[0] - D->grip[0]; return m * (a * a + D->len * D->len / 12); }
void cm_feel_load(cm_state *S, const cm_character *ch, const cm_style *st, double dt) {
  double w = st->weight, m = 0, x = 0, z = 0, h = 0, mb = ch->mass > 0 ? ch->mass : 75, k = ch->L / 0.92, om, arm;
  int i;
  if (!S->load.on) { memset(&S->load, 0, sizeof S->load); S->load.on = 1; }
  if (S->has_local) {
    for (i = 0; i < S->local.n; i++) {
      const cm_prop_pose *p = &S->local.prop[i];
      const cm_held *D = cm_thing_of(ch, p->kind);
      double g = cm_heft(ch, S, i, p->kind) * (p->kind == CM_PROP_TROLLEY ? 0.12 : 1);
      m += g; if (p->stow < 0.5) h = fmax(h, g);
      x += g * (p->o[0] + p->dir[0] * D->com[0] + p->up[0] * D->com[1] - S->local.root[0]); z += g * (p->o[2] + p->dir[2] * D->com[0] + p->up[2] * D->com[1] - S->local.root[2]);
    }
    if (S->local.carry && S->carry && S->crate.held) { double cm = S->crate_mass; m += cm; h = fmax(h, cm); x += cm * (S->local.crate[0] - S->local.root[0]); z += cm * (S->local.crate[2] - S->local.root[2]); }
  }
  m += ch->burden_back + ch->burden_body; x -= 0.20 * k * ch->burden_back;
  om = 7 / sqrt(k); cm_spring_step(&S->load.m, m, om, 1, dt); cm_spring_step(&S->load.x, x, om, 1, dt); cm_spring_step(&S->load.z, z, om, 1, dt); S->load.hands += (h - S->load.hands) * cm_decay(8, dt);
  /* the trunk, head and arms are some 55 % of the body, their middle a third of a metre above the hips: that is what there is to balance with */
  arm = 0.55 * mb * 0.36 * k; S->load.q = w * cm_clamp(S->load.m.x / mb, 0, 1.5);
  S->load.lean = -0.24 * tanh(0.60 * w * S->load.x.x / arm / 0.24); S->load.side = -0.17 * tanh(0.60 * w * S->load.z.x / arm / 0.17);
}
/* What is in the hands against the body that holds it: load.o, how far it is from its place (forward, up, right), load.r the same for the way
   it points (up, right). at: where the shoulders are in the world; hd: which way they face. Returns 0 the first time. */
static void hold_on(cm_state *S, const cm_character *ch, const cm_style *st, double dt, const double at[3], double hd, double m, double firm) {
  double w = st->weight, k = ch->L / 0.92, v[3], yv, dv[3], kd, om, ze, c, s, fr[3], a;
  int i, n;
  if (!S->load.held) { S->load.held = 1; S->load.moved = 0; copy3(S->load.at, at); S->load.hd = hd; S->load.yv = 0; S->load.ya = 0; for (i = 0; i < 3; i++) S->load.v[i] = S->load.a[i] = S->load.o[i] = S->load.d[i] = 0; for (i = 0; i < 2; i++) S->load.r[i] = S->load.e[i] = 0; return; }
  for (i = 0; i < 3; i++) v[i] = (at[i] - S->load.at[i]) / dt;
  yv = cm_wrap_pi(hd - S->load.hd) / dt; copy3(S->load.at, at); S->load.hd = hd; sub3(v, S->load.v, dv);
  if (!S->load.moved || len3(dv) > 6) { S->load.moved = 1; copy3(S->load.v, v); S->load.yv = yv; return; }
  kd = cm_decay(45, dt); for (i = 0; i < 3; i++) S->load.a[i] += (cm_clamp((v[i] - S->load.v[i]) / dt, -40, 40) - S->load.a[i]) * kd;
  S->load.ya += (cm_clamp((yv - S->load.yv) / dt, -60, 60) - S->load.ya) * kd; copy3(S->load.v, v); S->load.yv = yv;
  /* two arms and a shoulder hold a rifle to some 2.5 swings a second, a chaingun to one and a bit */
  om = 26 / sqrt(1 + m / 2.5) / sqrt(k) * (1 + 0.5 * firm); ze = 0.45 + 0.15 * firm; c = cos(hd); s = sin(hd);
  set3(fr, S->load.a[0] * c + S->load.a[2] * s, S->load.a[1], -S->load.a[0] * s + S->load.a[2] * c);
  n = (int)fmax(1, ceil(dt * 90)); a = dt / n;
  while (n-- > 0) {
    for (i = 0; i < 3; i++) { S->load.d[i] += (-om * om * S->load.o[i] - 2 * ze * om * S->load.d[i] - 0.55 * w * fr[i]) * a; S->load.o[i] += S->load.d[i] * a; }
    for (i = 0; i < 2; i++) { S->load.e[i] += (-om * om * S->load.r[i] - 2 * ze * om * S->load.e[i] - w * (i ? 0.5 * S->load.ya : 0.3 * fr[1] / k)) * a; S->load.r[i] += S->load.e[i] * a; }
  }
}
static double within(double x, double most) { return most * tanh(x / most); }

/* A shot pushes whoever fires it (js/core.js, standTo and shoved: what it does and where the numbers are from). How hard (N s) is the gun's mass
   times the speed it would fly back at if nobody held it. */
static double push_of(const cm_held *D) { return D->kick * fmax(D->was > 0 ? D->was : D->mass + D->feed, 2.5); }
void cm_stand_to(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, int standing) {
  const kit_def *kit = held_kit(S, ch);
  double k = sqrt(ch->L / 0.92), q = 0, wide = 0, M = (ch->mass > 0 ? ch->mass : 75) + (S->load.on ? S->load.m.x : 0), met, om, I, ol, ot;
  if (!S->recoil.on) { memset(&S->recoil, 0, sizeof S->recoil); S->recoil.on = 1; S->recoil.last = S->recoil.late = 9; }
  if (kit && !kit->melee) {
    const cm_held *D = cm_thing_of(ch, kit->props[0]);
    double J = push_of(D), m = cm_heft(ch, S, 0, kit->props[0]), up = cm_clamp(S->armed.x, 0, 1);
    S->recoil.hard = cm_clamp(0.10 + J * (D->rate > 0 ? D->rate : kit->rate) / 250 + J / 30 + fmax(m - 3, 0) / 30 + (kit->both ? 0.20 : 0), 0, 1);
    S->recoil.hip = kit->props[0] == CM_PROP_CHAINGUN || kit->props[0] == CM_PROP_SIDEGUN || kit->props[0] == CM_PROP_FLAMER; S->recoil.late = inp->has_aim || inp->fire ? 0 : S->recoil.late + dt;
    q = S->recoil.hard * up * (inp->fire ? 1 : S->recoil.late < 1.2 * k ? 0.8 : 0.35 * cm_clamp((m - 5) / 10, 0, 1)); wide = standing ? S->recoil.hard * up * (S->recoil.late < 1.2 * k ? 1 : cm_clamp((m - 5) / 10, 0, 1) * 0.6) : 0;
  } else S->recoil.late = 9;
  cm_spring_step(&S->recoil.q, st->weight * q, 8 / k, 1, dt); cm_spring_step(&S->recoil.w, st->weight * wide, 10 / k, 1, dt);
  /* a single shot is taken as it comes; what goes on for longer is leant against */
  S->recoil.last += dt; S->recoil.age = S->recoil.last < 0.4 * k ? S->recoil.age + dt : fmax(0, S->recoil.age - 3 * dt); S->recoil.f *= exp(-dt / (0.30 * k));
  met = S->recoil.last < 0.16 * k ? S->recoil.f * cm_smooth(0.10 * k, 0.6 * k, S->recoil.age) : 0; S->recoil.c += (met - S->recoil.c) * cm_decay((met < S->recoil.c ? 11 : 5) / k, dt);
  om = 1.7 / k * (1 + 0.4 * S->recoil.q.x); I = 4.2 * k * k * k * k * M / 90; ol = 4.6 / k * (1 + 0.6 * S->recoil.q.x); ot = 9 / k * (1 + 0.5 * S->recoil.q.x);
  /* (what he leans in by is what the mean push would move him by, and in front of that as far as it takes to be in balance under it) */
  cm_spring_step(&S->recoil.b, S->recoil.c / (M * om * om) + 0.35 * S->recoil.c * 1.2 * k * k / (M * G), om, 0.6, dt); cm_spring_step(&S->recoil.s, 0, om, 0.7, dt);
  cm_spring_step(&S->recoil.l, S->recoil.c * S->recoil.ly / (I * ol * ol) + 0.30 * S->recoil.c / (M * G), ol, 0.6, dt);
  cm_spring_step(&S->recoil.t, 0.7 * S->recoil.c * S->recoil.lz / (0.17 * I * ot * ot), ot, 0.55, dt); cm_spring_step(&S->recoil.n, 0, 13 / k, 0.5, dt);
}
static void shoved(cm_state *S, const cm_character *ch, const cm_style *st, int g, const cm_held *D) {
  const cm_prop_pose *w;
  double k = sqrt(ch->L / 0.92), M = (ch->mass > 0 ? ch->mass : 75) + (S->load.on ? S->load.m.x : 0), J = push_of(D) * st->weight, I = 4.2 * k * k * k * k * M / 90, ly, lz, v, away, c, s;
  if (!S->has_local || g >= S->local.n) return;
  w = &S->local.prop[g];
  /* where along its line it takes hold of him: how far above the hips, how far to the right of the spine (the butt is at the shoulder, however near to the middle the barrel is) */
  ly = cm_clamp(w->o[1] - S->local.root[1], 0.05 * k * k, 0.6 * k * k); lz = cm_clamp((w->o[2] - S->local.root[2]) * w->dir[0] - (w->o[0] - S->local.root[0]) * w->dir[2], -0.3 * k * k, 0.3 * k * k);
  if (w->kind == CM_PROP_RIFLE || w->kind == CM_PROP_SHOTGUN || w->kind == CM_PROP_LAUNCHER) lz = fmax(lz, 0.6 * ch->torso_shoulder_w);
  v = J / M; away = 1.4 * v * cm_smooth(0.22, 0.55, v); c = cos(S->h); s = sin(S->h);
  S->recoil.ly = ly; S->recoil.lz = lz; S->recoil.last = 0; S->recoil.f += J / (0.30 * k); S->recoil.b.v -= v * w->dir[0]; S->recoil.s.v -= v * w->dir[2];
  S->recoil.l.v -= J * ly / I * w->dir[0]; S->recoil.t.v += J * lz / (0.17 * I); S->recoil.n.v += 0.9 * J * ly / I * w->dir[0];
  if (away > 0) { S->kv[0] -= away * (w->dir[0] * c - w->dir[2] * s) * 1.6; S->kv[1] -= away * (w->dir[0] * s + w->dir[2] * c) * 1.6; }
}

static void fire_control(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt) {
  const kit_def *kit = held_kit(S, ch);
  int n = kit ? kit->n : ch->mount_n, i, g = -1;
  if (kit && kit->melee) { S->flash[0] = S->flash[1] = 0; return; }       /* blades are swung, not fired */
  S->cool -= dt;
  if (kit && kit->spin > 0 && !inp->fire) S->cool = kit->spin;      /* a chaingun's barrels come up to speed before the first round */
  for (i = 0; i < 2; i++) { S->flash[i] = fmax(0, S->flash[i] - dt / 0.06); cm_spring_step(&S->kick[i], 0, S->recoil.on ? 0.55 * ch->mount_omega : ch->mount_omega, S->recoil.on ? 0.7 : 0.6, dt); }
  cm_spring_step(&S->rise, 0, ch->mount_omega * 0.7, 0.7, dt);
  if (!inp->fire || S->cool > 0 || (S->mode != CM_MODE_GROUND && S->mode != CM_MODE_RIDE) || S->act > CM_ACT_RELOAD || ch->mount_type == CM_MOUNT_JAW) return;
  if (kit) {
    if (S->armed.x < 0.8) return;
    /* the next gun in turn that has rounds and is not being reloaded; with none left, fire starts a reload */
    for (i = 1; i <= n && g < 0; i++) { int c = (S->gun + i) % n; if (S->ammo[c] > 0 && !(S->act == CM_ACT_RELOAD && S->action.gun == c)) g = c; }
    if (g < 0 && S->act == CM_ACT_RELOAD && S->action.n && S->ammo[S->action.gun] > 0) {      /* enough of loading: he wants to fire */
      if (S->action.end > S->action.t) { S->action.cut = 1; S->action.end = S->action.t; S->action.dur = S->action.t + LOAD_BACK * sqrt(ch->L / 0.92); }
      return;
    }
    if (g < 0) { cm_start_reload(S, ch, 0); return; }
    S->ammo[g]--;
  } else g = n == 2 ? 1 - S->gun : 0;
  S->gun = g;
  {
    const cm_held *D = kit ? cm_thing_of(ch, kit->props[g]) : 0;
    double li = D ? lighter(D, st) : 1;
    S->cool = 1 / (D ? D->rate > 0 ? D->rate : kit->rate : ch->mount_rate); S->flash[g] = 1;
    S->kick[g].v -= (D ? D->kick : ch->mount_kick) * li; S->rise.v += (D ? D->rise : ch->mount_rise) * li;
    if (S->recoil.on && kit) shoved(S, ch, st, g, D);
    S->lean.v -= (kit && kit->body_kick != 0 ? kit->body_kick : ch->mount_body_kick != 0 ? ch->mount_body_kick : 0.5) * (S->recoil.on && kit ? 1 - st->weight : st->weight > 0 ? cm_lerp(1, 75 / (ch->mass > 0 ? ch->mass : 75), st->weight) : 1);
  }
  {
    const cm_held *D = kit ? cm_thing_of(ch, kit->props[g]) : 0;
    cm_event ev;
    memset(&ev, 0, sizeof ev); ev.type = CM_EV_FIRE; ev.leg = -1; ev.gun = g;
    if (D && D->n_bores > 0) { ev.kind = S->shot[g] = S->bore[g] % D->n_bores; S->bore[g] = (ev.kind + (D->salvo > 1 ? D->salvo : 1)) % D->n_bores; }
    S->spent = 1; cm_event_push(S, &ev);
  }
  if (kit && kit->reloads && S->ammo[g] == 0) cm_start_reload(S, ch, 0);      /* a launcher is loaded again as soon as it has fired */
}

static double fold_half(double a) { a = cm_wrap_pi(a); return a > PI / 2 ? a - PI : a < -PI / 2 ? a + PI : a; }

/* Something small, taken with one hand from wherever it is: the floor (a squat), a table (a lean), a shelf (a
   stretch, up on the toes), a branch out of reach (a hop). What the body does follows from where the thing is and
   how far the arm goes. */
#define TIPTOE 0.6
#define TOUCH 0.10
#define KNEE_COST 1.0
#define BACK_COST 0.6
#define HIPS_BACK 0.30
static void calm(cm_state *S) { memset(&S->bl, 0, sizeof S->bl); S->bl.fast = 1; memset(&S->ward, 0, sizeof S->ward); S->ward.free_.x = 1; }      /* no blow in him any more */
static cm_action *new_action(cm_state *S, int name, double dur);
static cm_action *reach_for(cm_state *S, const cm_character *ch, const cm_bctx *B, int name, const double at_in[3], int hand, int item, double k) {
  cm_action *a;
  double at[3], tl[3], dx, dz, d, Ra, Ts, g, H, shy, need, tip, c = 0, th = 0;
  int hop, i, j;
  at[0] = at_in[0]; at[1] = at_in[1]; at[2] = at_in[2];
  cm_to_l(&B->fr, at, tl);
  dx = tl[0] - S->x; dz = fmax(fabs(tl[2]) - ch->torso_shoulder_w, 0); d = sqrt(dx * dx + dz * dz);
  Ra = 0.94 * (ch->arm_upper + ch->arm_lower); Ts = ch->torso_len - 0.04; g = S->g_ref.x; H = ch->root_height; shy = g + H + Ts;
  /* how much higher it is than the hand goes from where the shoulder is, standing */
  need = at[1] - (shy + sqrt(fmax(Ra * Ra - d * d, 0))); tip = ch->leg[0].has_foot ? ch->leg[0].foot.fb * sin(TIPTOE) : 0;
  hop = name == CM_ACT_TAKE && need > tip && ch->jump_h != 0;
  if (at[1] < shy && dx > -0.12 * ch->L) {
    /* lower than the shoulder: bend the back, bend the knees, or both - whichever costs least and brings the
       shoulder within an arm's length; out of reach altogether, as near as it gets */
    double best = 1e9;
    for (i = 0; i <= 12; i++) for (j = 0; j <= 26; j++) {
      double ci = 0.125 * i, tj = 0.05 * j, sx, sy, ex, ey, miss, cost;
      if (tj < 0.2 * ci) continue;                             /* nobody squats bolt upright */
      sx = Ts * sin(tj) * (1 - HIPS_BACK); sy = g + H * (1 - ch->crouch_drop * ci) + Ts * cos(tj);
      ex = dx - sx; ey = at[1] - sy; miss = fmax(sqrt(ex * ex + ey * ey + dz * dz) - Ra, 0);
      cost = 40 * miss + KNEE_COST * ci * (1 + 0.3 * ci) + BACK_COST * tj * (1 + 0.8 * tj);
      if (cost < best) { best = cost; c = ci; th = tj; }
    }
  }
  a = new_action(S, name, 1e9);
  copy3(a->target, at); a->hand = name == CM_ACT_PLACE ? S->item_hand : hand; a->item = item;
  a->c = c; a->th = th; a->rise = hop ? 0 : cm_clamp(need / (tip != 0 ? tip : 1), 0, 1); a->hop = hop ? fmin(need + 0.05, ch->jump_h * ch->L) : 0;
  a->turn = cm_clamp(atan2(tl[2], fmax(dx, 0.05)), -0.6, 0.6); a->tc = (0.50 + 0.30 * c + 0.25 * th) * k; a->back = (0.42 + 0.28 * c + 0.20 * th) * k;
  a->has_got = 0; a->got = 0; a->r = 0; a->aired = 0; a->dmin = 1e9;
  return a;
}

/* Timed actions for upright characters. Each one takes over the hands and adds to the lean, the turn of the
   torso and the crouch, while the legs carry on underneath. */
static void act_tick(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, const cm_bctx *B, act_out *AC) {
  cm_action *a = &S->action;
  int has = S->act != CM_ACT_NONE, idle = !has && S->jump.stage == CM_JUMP_NONE, swung = 0, blade, iai;
  const blade_def *BL = blade_of(S);
  const guard_def *GD = BL && BL->two ? &BL->guard[inp->stance >= CM_STANCE_MIDDLE && inp->stance <= CM_STANCE_LOW ? inp->stance : CM_STANCE_MIDDLE] : 0;
  const feet_def *FE = &(BL ? BL : &BLADES[0])->feet;
  int ld = GD ? GD->lead : 1;
  double FT[2], OT[2];
  double k = sqrt(ch->L / 0.92), g, q;
  int ward = 0;      /* 1: with the shield, 2: with the blade */
  blade = BL && S->armed.x > 0.5 && !S->carry && S->jump.stage == CM_JUMP_NONE;
  FT[ld] = FE->front; FT[1 - ld] = -FE->back;
  memset(AC, 0, sizeof *AC);
  cm_spring_step(&S->guard, inp->guard && !S->carry && !S->has_item && !(has && S->act == CM_ACT_THROW) ? 1 : 0, 16, 1, dt);
  if (inp->has_parry && blade && !(has && S->act == CM_ACT_SWING && !a->open)) {
    double p0[3], p1[3];
    add3(inp->parry_at, inp->parry_dir, p1); cm_to_l(&B->fr, p1, p1); cm_to_l(&B->fr, inp->parry_at, p0);
    ward = BL->two ? 2 : inp->parry_by ? inp->parry_by : p1[2] - p0[2] < -0.35 ? 2 : 1; S->ward.has_at = 1; copy3(S->ward.at, inp->parry_at); copy3(S->ward.dir, inp->parry_dir); S->ward.has_blade = inp->has_parry_blade; copy3(S->ward.blade, inp->parry_blade);
  }
  cm_spring_step(&S->ward.a, ward == 1 ? 1 : 0, 17 / k, 1, dt); cm_spring_step(&S->ward.b, ward == 2 ? 1 : 0, 17 / k, 1, dt);
  { int j; for (j = 0; j < 3; j++) { cm_spring_step(&S->ward.ja[j], 0, 15, 0.8, dt); cm_spring_step(&S->ward.jb[j], 0, 15, 0.8, dt); } }
  cm_spring_step(&S->block, (inp->block && (inp->guard || (BL && S->armed.x > 0.5))) || ward == 1 ? 1 : 0, 24, 1, dt);
  g = cm_clamp(S->guard.x, 0, 1);
  S->act_crouch = 0.12 * g + 0.10 * cm_clamp(S->block.x, 0, 1); S->act_back = 0; S->act_rise = 0;
  /* what a blow does to the feet and hips, and how he stands between two of them: his left foot ahead */
  S->bl.fought = (has && S->act == CM_ACT_SWING) || ward ? 2.4 : fmax(0, S->bl.fought - dt);
  if (!has || S->act != CM_ACT_SWING || a->open) cm_spring_step(&S->bl.q, blade && (S->block.x > 0.2 || S->bl.fought > 0 || BL->two) ? 1 : 0, 9 / k, 1, dt);
  cm_spring_step(&S->bl.hip, GD ? GD->hips : -0.30, 9 / k, 1, dt); cm_spring_step(&S->bl.turn, GD ? GD->turn : 0, 9 / k, 1, dt); AC->tw = S->bl.turn.x * S->bl.q.x;
  if (BL && S->draw_q > 0 && S->draw_q < 1) AC->tw -= BL->s_turn * cm_smooth(0, 0.6 * AT_HILT, S->draw_q) * (1 - cm_smooth(0.45, 0.88, S->draw_q));      /* (his right shoulder comes round to the hilt) */
  S->bl.one = 0; S->bl.fast = 1; S->bl.v = 0; S->bl.side = 0; S->bl.hy = S->bl.hip.x * S->bl.q.x - 0.18 * g; S->bl.heel[ld] = 0; S->bl.heel[1 - ld] = FE->heel * S->bl.q.x;
  S->bl.f[0][0] = FT[0] * S->bl.q.x; S->bl.f[0][1] = FE->wide * S->bl.q.x; S->bl.f[1][0] = FT[1] * S->bl.q.x; S->bl.f[1][1] = -FE->wide * S->bl.q.x;
  S->act_crouch = fmax(S->act_crouch, FE->low * S->bl.q.x); OT[ld] = FE->out[0] * S->bl.q.x; OT[1 - ld] = FE->out[1] * S->bl.q.x;
  iai = BL && BL->cuts[CM_SWING_DRAW].wind > 0 && inp->swing == CM_SWING_DRAW && S->draw_q < 0.05 && inp->armed;      /* (it is drawn, and the draw is the blow) */
  if (inp->swing && BL && ((S->draw_q > (BL->two ? 0.97 : 0.75) && S->armed.x > 0.8) || iai) && !S->carry && S->jump.stage == CM_JUMP_NONE && (!has || (S->act == CM_ACT_SWING && a->open))) {
    int sk0 = inp->swing >= CM_SWING_SLASH && inp->swing <= CM_SWING_DRAW && BL->cuts[inp->swing].wind > 0 && (iai || inp->swing != CM_SWING_DRAW) ? inp->swing : CM_SWING_SLASH, bn0 = KITS[S->kit].props[0];
    const swing_def *K = &BL->cuts[sk0];
    double pc = cm_clamp(inp->swing_pace > 0 ? inp->swing_pace : 1, 0.3, 3), lag = pow(swinging(ch, S, 0, bn0) / 0.138, 0.27), tw0 = S->ac_tw;      /* (what is harder to turn is slower) */
    { double hy1 = has ? S->bl.hy1 : S->bl.hy; int leg0 = has ? cut_of(a)->leg : 0, on = has; a = new_action(S, CM_ACT_SWING, 0); a->hy0 = hy1; a->leg0 = leg0; if (on) copy3(a->c0, S->bl.c1); else set3(a->c0, S->act_crouch, 0, 0); } a->kind = sk0; a->blade = bn0; a->keep = 1; has = 1;
    a->T = 0; a->per = k * cm_lerp(1, cm_clamp(lag, 0.7, 1.8), st->weight) / pc; a->go = inp->swing_go; a->still = S->standing; a->has_from = S->bl.has_blade;
    copy3(a->from_p, S->bl.p); copy3(a->from_d, S->bl.d); copy3(a->from_n, S->bl.n);
    a->tw0 = tw0; a->x0 = S->bl.x1; a->v0 = S->bl.v1; a->l0 = S->bl.l1; a->foot = S->bl.f1; a->u0 = S->bl.u1; copy3(a->rm, S->bl.rm); a->k0 = S->bl.k1; copy3(a->pole, S->bl.pole);
    a->dur = (K->wind + K->cut + K->back) * a->per; S->ward.b.x = S->ward.b.v = 0;      /* (it begins where the blade is, wherever that was put) */
    a->on = K->on; a->step = K->foot; a->yaw = S->twist.x; a->has_target = inp->has_swing_target; if (a->has_target) copy3(a->target, inp->swing_target);
  }
  if (inp->has_throw && idle && !S->carry && !S->has_item && g < 0.3) {
    a = new_action(S, CM_ACT_THROW, 1.25 * k); has = 1;
    if (inp->has_throw > 1) { a->has_target = 1; copy3(a->target, inp->throw_target); }
  }
  if (inp->take && idle && !S->carry && !S->has_item && S->standing && g < 0.3) {
    a = reach_for(S, ch, B, CM_ACT_TAKE, inp->take_at, inp->take_hand == 1 ? 0 : inp->take_hand == 2 ? 1 : -1, inp->take_item, k); has = 1;
    S->hop_want = a->hop;
  }
  if (inp->place && idle && S->has_item && S->standing) { a = reach_for(S, ch, B, CM_ACT_PLACE, inp->place_at, -1, 0, k); has = 1; }
  if (inp->has_pickup && idle && !S->carry && !S->has_item && S->standing && g < 0.3) {
    cm_carry *c = &S->crate;
    memset(c, 0, sizeof *c);
    copy3(c->size, inp->pickup_has_size ? inp->pickup_size : CRATE);
    if (inp->pickup_has_at) copy3(c->at, inp->pickup_at);
    else { double lx = S->x + 0.20 * k + c->size[0] / 2, p[3]; set3(p, lx, cm_ter(&B->fr, lx, 0) + c->size[1] / 2, 0); cm_to_w(&B->fr, p, c->at); }
    c->yaw = inp->pickup_has_heading ? fold_half(inp->pickup_heading - S->h) : 0;
    S->carry = 1; S->crate_mass = inp->pickup_mass > 0 ? inp->pickup_mass : 150 * c->size[2] * c->size[1] * c->size[0];      /* (packed as a parcel is) */
    a = new_action(S, CM_ACT_PICKUP, 1.7 * k * (S->load.on ? 1 + 0.35 * cm_clamp((S->crate_mass - 10) / 20, 0, 1.5) : 1)); has = 1;
  }
  if (inp->putdown && idle && S->carry && S->crate.held && S->standing) {
    cm_carry *c = &S->crate;
    double lx = S->x + 0.20 * k + c->size[0] / 2, p[3];
    c->yaw = 0;
    set3(p, lx, cm_ter(&B->fr, lx, 0) + c->size[1] / 2, 0); cm_to_w(&B->fr, p, c->at);
    a = new_action(S, CM_ACT_PUTDOWN, 1.5 * k); has = 1;
  }
  if (inp->punch && g > 0.5 && !S->carry && (!has || (S->act == CM_ACT_PUNCH && a->t > 0.7 * a->dur))) {
    int kind = inp->punch >= CM_PUNCH_JAB && inp->punch <= CM_PUNCH_HOOK ? inp->punch : CM_PUNCH_JAB;
    /* a punch may follow another before that one is quite finished: start from where the hands and shoulders are */
    a = new_action(S, CM_ACT_PUNCH, PUNCH[kind].dur * k); has = 1;
    a->kind = kind; a->hand = PUNCH[kind].hand; a->hit = PUNCH[kind].hit; a->tw0 = S->ac_tw;
    if (inp->has_punch_target) { a->has_target = 1; copy3(a->target, inp->punch_target); }
    a->has_rel0[0] = S->has_ho_rel[0]; a->has_rel0[1] = S->has_ho_rel[1]; memcpy(a->rel0, S->ho_rel, sizeof a->rel0);
  }
  if (inp->work && idle && cm_kit_tool(S->kit) >= 0 && S->armed.x > 0.97 && S->standing && !S->carry && !S->has_item && g < 0.3) { a = new_action(S, CM_ACT_WORK, 1e9); has = 1; cm_work_begin(S, ch, inp, B, k); }      /* (clio_motion_tools.c) */
  if (has && S->act == CM_ACT_WORK) {
    cm_tool_act TA;
    memset(&TA, 0, sizeof TA); a->t += dt; if (!cm_work_tick(S, ch, inp, dt, B, k, &TA)) S->act = CM_ACT_NONE;
    AC->lean += TA.lean; AC->tw += TA.tw; AC->side += TA.side; if (TA.has_out) { OT[0] = TA.out[0]; OT[1] = TA.out[1]; }
  } else if (has && S->act != CM_ACT_RELOAD) {
    int name = S->act;
    a->t += dt; q = fmin(a->t / a->dur, 1);
    if (name == CM_ACT_THROW) {
      /* wind up turning away and leaning back, then whip round and through */
      AC->tw = 0.55 * cm_smooth(0.24, 0.50, q) - 1.0 * cm_smooth(0.56, 0.70, q) + 0.45 * cm_smooth(0.78, 1, q);
      AC->lean = -0.14 * cm_smooth(0.24, 0.50, q) + 0.36 * cm_smooth(0.56, 0.70, q) - 0.22 * cm_smooth(0.78, 1, q);
    } else if (name == CM_ACT_PICKUP || name == CM_ACT_PUTDOWN) {
      cm_carry *c = &S->crate;
      /* how far down the handles are decides how deep the squat is: a crate on a table needs none */
      double dk = cm_clamp((0.95 - (c->at[1] + 0.25 * c->size[1] - S->g_ref.x) / ch->L) / 0.66, 0.1, 1), down;
      if (name == CM_ACT_PICKUP) {
        down = cm_smooth(0, 0.34, q) * (1 - cm_smooth(0.48, 0.95, q));
        c->hk = cm_smooth(0.08, 0.36, q); c->ca = cm_smooth(0.45, 1, q);
        if (!c->held && q >= 0.42) { c->held = 1; simple_event(S, CM_EV_GRAB, 0); }
      } else {
        down = cm_smooth(0.04, 0.46, q) * (1 - cm_smooth(0.66, 1, q));
        c->ca = 1 - cm_smooth(0.14, 0.58, q); c->hk = 1 - cm_smooth(0.66, 0.95, q);
        if (c->held && q >= 0.60) {
          cm_event e;
          c->held = 0;
          memset(&e, 0, sizeof e); e.type = CM_EV_PUTDOWN; e.leg = -1; copy3(e.pos, c->at); e.hd = S->h;
          cm_event_push(S, &e);
        }
      }
      /* a proper squat: hips go back as they go down, and the back leans over the load */
      S->act_crouch = 1.25 * dk * down; S->act_back = 0.24 * k * dk * down; AC->lean = 0.47 * dk * down;
    } else if (name == CM_ACT_TAKE || name == CM_ACT_PLACE) {
      double gone = !a->has_got ? 0 : cm_smooth(0, a->back, a->t - a->got), out, dn;
      if (a->hop != 0) {
        /* the arm goes up as the legs fold and push; the hand closes on it in the air, or comes down empty */
        a->r = cm_smooth(0, 0.20 * k, a->t); out = a->r * (1 - gone);
        if (S->jump.stage == CM_JUMP_AIR) a->aired = 1;
        AC->lean = -0.06 * out;
      } else {
        a->r = cm_smooth(0.1 * a->tc, a->tc, a->t); out = a->r * (1 - gone);
        dn = !a->has_got ? cm_smooth(0, 0.8 * a->tc, a->t) : 1 - cm_smooth(0.15 * a->back, a->back, a->t - a->got);
        /* the hips go back as the shoulders go forward, so the weight stays over the feet */
        S->act_crouch = a->c * dn; S->act_back = HIPS_BACK * (ch->torso_len - 0.04) * sin(a->th) * dn; S->act_rise = a->rise * out;
        AC->lean = (a->th - 0.42 * a->c) * dn;
      }
      AC->tw = 0.5 * a->turn * out;
    } else if (name == CM_ACT_SWING) {
      /* load the rear leg, step, and let go from below upwards: the hips turn first, then the shoulders, then the arm, and last the blade; the foot comes down
         as the blade is at its fastest */
      const swing_def *K = cut_of(a);
      double Tq, w1, c1, e1, hit, still = a->keep = a->still ? a->keep + ((S->standing ? 1 : 0.3) - a->keep) * cm_decay(9 / k, dt) : 0.3, r1, g1, g2, g3, xw = S->bl.x1, x1, hd = K->hold, c4[3][3], base = S->act_crouch, wy = K->side;
      int gl = K->leg, j;
      blow_course co;
      a->T = a->t / a->per; swung = 1; co = course(a); Tq = co.T; w1 = co.w; c1 = co.c; e1 = co.e; hit = co.hit;
      a->open = a->T > (a->stopped ? c1 : c1 - 0.04 * K->cut); a->dur = e1 * a->per; if (a->has_target && inp->has_track && Tq < w1) copy3(a->target, inp->track);
      r1 = cm_smooth(c1 + 0.04 + hd, e1, a->T); g1 = cm_smooth(w1 - 0.12, hit - 0.09, Tq); g2 = cm_smooth(w1 - 0.05, hit + 0.02, Tq); g3 = cm_smooth(w1 - 0.14, hit + 0.02, Tq);
      a->live = Tq > w1 + 0.25 * K->cut && a->T < c1 && !a->stopped; AC->hit = g2 * (1 - r1); AC->wind = cm_smooth(0, w1, Tq) * (1 - g2);
      S->bl.hy = S->bl.hy1 = cm_lerp(cm_lerp(cm_lerp(a->hy0, K->hips[0], cm_smooth(0, 0.8 * w1, Tq)), K->hips[1], g1), 0, r1) + S->bl.hy * r1;
      AC->tw = cm_lerp(cm_lerp(cm_lerp(a->tw0, K->turn[0], cm_smooth(0, 0.95 * w1, Tq)), K->turn[1], g2), 0, r1) + AC->tw * r1;
      AC->lean = S->bl.l1 = cm_lerp(cm_lerp(cm_lerp(a->l0, K->lean[0], cm_smooth(0, w1, Tq)), K->lean[1], g2), 0, r1);
      x1 = cm_lerp(cm_lerp(a->x0 + a->v0 * Tq * (1 - cm_smooth(0, 0.16, Tq)), -K->load * still, cm_smooth(0, w1 - 0.10, Tq)), a->on * still, g3);
      S->bl.x1 = x1 * (1 - r1); S->bl.v1 = (S->bl.x1 - xw) / dt * a->per; S->act_back = -S->bl.x1 * k;
      set3(c4[0], FE->low + 0.05, K->deep, base); set3(c4[1], -0.7 * wy, wy, 0); set3(c4[2], 0.4 * wy * still, -0.15 * wy * still, 0);
      for (j = 0; j < 3; j++) S->bl.c1[j] = cm_lerp(cm_lerp(cm_lerp(a->c0[j], c4[j][0], cm_smooth(0, w1, Tq)), c4[j][1], g2), c4[j][2], r1);
      S->act_crouch = S->bl.c1[0]; AC->side = S->bl.c1[1]; S->bl.side = S->bl.c1[2];
      /* (the foot that stays behind turns on its ball, its heel up and out, as the hips go round over it) */
      S->bl.u1 = cm_lerp(a->u0 * (1 - cm_smooth(0, 0.8 * w1, Tq)), 0.46 * still, g2) * (1 - r1); S->bl.heel[1 - gl] = fmax(S->bl.heel[1 - gl] * r1, S->bl.u1);
      OT[gl] = cm_lerp(OT[gl], 0.04, cm_smooth(w1 - 0.10, w1 + 0.05, Tq) * (1 - r1)); OT[1 - gl] = cm_lerp(OT[1 - gl], FE->out[1], g1 * (1 - r1));
      S->bl.f1 = Tq > w1 - 0.09 && (a->T < c1 + 0.10 + hd || (S->bl.f1 != 0 && S->leg[gl].swing.active && a->T < e1)) ? a->step : Tq < w1 && a->leg0 == gl ? a->foot : 0; if (S->bl.f1 != 0 && a->still) { S->bl.f[gl][0] = S->bl.f1; S->bl.f[gl][1] = gl ? -0.03 : 0.03; }
      S->bl.one = a->still && a->T < c1 ? gl + 1 : 0;
      /* (the foot that was in front has gone on, and the other one is drawn up behind it, not past it; and goes back first) */
      if (K->follow > 0 && a->still && FT[gl] > 0 && Tq > hit - 0.02 && a->T < c1 + 0.12 + hd) { S->bl.f[1 - gl][0] += K->follow; S->bl.one = 2 - gl; S->bl.fast = 1.4; }
      else if (K->follow > 0 && a->still && FT[gl] > 0 && a->T > c1 && a->T < c1 + 0.38 + hd) { S->bl.one = 2 - gl; S->bl.fast = 1.4; }
      /* (so far that the right foot is where it belongs in his stance, and the left one steps up past it) */
      if (a->go && a->still && a->T > c1) S->bl.v = (a->step - FT[gl]) * k * 6 * (a->T - c1 - 0.04 > 0 && a->T < e1 ? (a->T - c1 - 0.04) * (e1 - a->T) / pow(e1 - c1 - 0.04, 3) : 0) / a->per;
    } else if (name == CM_ACT_PUNCH) {
      if (inp->has_track && q < 0.7 * a->hit) { a->has_target = 1; copy3(a->target, inp->track); }      /* still on its way out: follow the target */
      if (a->kind == CM_PUNCH_JAB) { AC->ext = cm_smooth(0, 0.36, q) * (1 - cm_smooth(0.46, 1, q)); AC->tw = 0.22 * AC->ext; AC->lean = 0.05 * AC->ext; S->bl.hy -= 0.20 * cm_smooth(0, 0.26, q) * (1 - cm_smooth(0.42, 1, q)); S->act_back = -0.05 * k * AC->ext; S->bl.heel[0] = 0.20 * AC->ext; }
      else if (a->kind == CM_PUNCH_CROSS) {
        /* the hips and shoulders turn first and the fist follows */
        AC->ext = cm_smooth(0.10, 0.42, q) * (1 - cm_smooth(0.52, 1, q)); AC->tw = -0.85 * cm_smooth(0.05, 0.42, q) * (1 - cm_smooth(0.52, 1, q)); AC->lean = 0.12 * AC->ext;
        S->bl.hy += 0.58 * cm_smooth(0, 0.32, q) * (1 - cm_smooth(0.50, 1, q)); S->act_back = -0.09 * k * AC->ext; S->bl.heel[0] = 0.55 * cm_smooth(0, 0.34, q) * (1 - cm_smooth(0.52, 0.95, q));
      } else {
        double sw = cm_smooth(0.22, 0.46, q), ret = cm_smooth(0.60, 1, q), sh0 = cm_smooth(0.16, 0.40, q);
        AC->load = cm_smooth(0, 0.22, q) * (1 - ret); AC->ext = sw * (1 - ret);
        AC->tw = 0.2 * cm_smooth(0, 0.22, q) * (1 - sw) - 0.6 * AC->ext; AC->lean = 0.04 * AC->ext;
        S->bl.hy += (0.14 * cm_smooth(0, 0.18, q) * (1 - sh0) - 0.36 * sh0) * (1 - ret); S->act_back = -0.05 * k * AC->ext; S->bl.heel[1] = 0.50 * sh0 * (1 - cm_smooth(0.60, 0.95, q));
      }
      if (a->t < 0.1) AC->tw = cm_lerp(a->tw0, AC->tw, cm_smooth(0, 0.1, a->t));
    }
    if (a->t >= a->dur || (a->has_got && a->t - a->got >= a->back)) { if (name == CM_ACT_PUTDOWN) S->carry = 0; S->act = CM_ACT_NONE; }
  }
  { int j; for (j = 0; j < 2; j++) cm_spring_step(&S->bl.out[j], OT[j] * (S->standing ? 1 : 1 - cm_smooth(0.7, 1.5, S->v)), 16 / k, 1, dt); }
  S->ac_tw = AC->tw + 0.20 * S->ward.b.x; AC->tw += 0.20 * S->ward.b.x - 0.12 * S->ward.a.x; AC->lean -= 0.03 * (S->ward.a.x + S->ward.b.x);
  if (S->carry) AC->lean -= 0.08 * S->crate.ca;                /* lean back against the load */
  if (!swung) { S->bl.hy1 = S->bl.x1 = S->bl.v1 = S->bl.l1 = S->bl.f1 = S->bl.k1 = S->bl.u1 = 0; set3(S->bl.rm, 0, 0, 0); set3(S->bl.c1, 0, 0, 0); }
  AC->tw += 0.35 * g; AC->lean += (0.05 - 0.10 * cm_clamp(S->block.x, 0, 1)) * g;
}

/* A beast's own actions. bite: the neck shoots out, the jaws snap. A pounce (handled with the jump) leaps onto a
   target with the jaws open. */
static void beast_tick(cm_state *S, const cm_character *ch, const cm_input *inp, double dt, act_out *AC) {
  cm_action *a = &S->action;
  const cm_jump *J = &S->jump;
  double k = sqrt(ch->L / 0.7), q;
  memset(AC, 0, sizeof *AC);
  S->act_back = 0; S->act_crouch = 0;
  if (inp->bite && !S->act && (S->mode == CM_MODE_GROUND || S->mode == CM_MODE_FLY) && J->stage == CM_JUMP_NONE) { a = new_action(S, CM_ACT_BITE, 0.46 * k); if (inp->bite > 1) { a->has_target = 1; copy3(a->target, inp->bite_target); } }
  if (S->act == CM_ACT_BITE) {
    a->t += dt; q = fmin(a->t / a->dur, 1);
    AC->ext = cm_smooth(0.05, 0.34, q) * (1 - cm_smooth(0.42, 1, q));
    AC->jaw = 0.9 * cm_smooth(0, 0.22, q) * (1 - cm_smooth(0.33, 0.37, q));
    AC->alert = 1; AC->lean = 0.10 * AC->ext; S->act_back = -0.12 * k * AC->ext; S->act_crouch = 0.2 * AC->ext;
    if (a->t >= a->dur) S->act = CM_ACT_NONE;
  }
  if (J->stage != CM_JUMP_NONE && J->pounce) {
    AC->alert = 1;
    AC->jaw = J->stage == CM_JUMP_AIR ? 0.85 : J->stage == CM_JUMP_LAND ? 0.85 * (1 - cm_smooth(0, 0.07, J->t)) : 0.25;
    AC->ext = J->stage == CM_JUMP_AIR ? 0.7 : J->stage == CM_JUMP_LAND ? 0.7 * (1 - cm_smooth(0, 0.3, J->t)) : 0;
  }
}
/* An arthropod's own actions. pinch: the nearer claw shoots out and shuts. sting: the tail rears back, then whips
   over the head onto the target. */
static void arthro_tick(cm_state *S, const cm_character *ch, const cm_input *inp, double dt, act_out *AC) {
  cm_action *a = &S->action;
  int free_ = !S->act && (S->mode == CM_MODE_GROUND || S->mode == CM_MODE_FLY);
  double q;
  memset(AC, 0, sizeof *AC);
  S->act_back = 0; S->act_crouch = 0;
  if (ch->arthro_rock != 0 && S->standing && S->mode == CM_MODE_GROUND) S->act_back = ch->arthro_rock * sin(TAU * S->t / 1.4);       /* a mantis rocks like a leaf in the wind */
  if (inp->pinch && free_) { a = new_action(S, CM_ACT_PINCH, ch->arthro_strike); if (inp->pinch > 1) { a->has_target = 1; copy3(a->target, inp->pinch_target); } }
  else if (inp->sting && free_ && ch->has_tail) { a = new_action(S, CM_ACT_STING, 0.72); if (inp->sting > 1) { a->has_target = 1; copy3(a->target, inp->sting_target); } }
  if (S->act == CM_ACT_PINCH || S->act == CM_ACT_STING) {
    a->t += dt; q = fmin(a->t / a->dur, 1); AC->alert = 1;
    if (S->act == CM_ACT_PINCH) {
      AC->ext = cm_smooth(0.05, 0.36, q) * (1 - cm_smooth(0.52, 1, q)); AC->jaw = cm_smooth(0, 0.2, q);
      AC->shut = cm_smooth(0.36, 0.41, q) * (1 - cm_smooth(0.62, 0.92, q)); S->act_back = -0.06 * AC->ext;
    } else {
      AC->rear = cm_smooth(0, 0.20, q) * (1 - cm_smooth(0.22, 0.32, q));
      AC->sting = cm_smooth(0.22, 0.40, q) * (1 - cm_smooth(0.52, 1, q)); S->act_back = -0.14 * AC->sting; AC->lean = 0.3 * AC->sting;
    }
    if (a->t >= a->dur) S->act = CM_ACT_NONE;
  }
}
/* grab: the nearest arm lifts off the ground, shoots out and curls round the target. ink: a puff of ink. */
static void octo_tick(cm_state *S, const cm_input *inp, double dt, act_out *AC) {
  cm_action *a = &S->action;
  double q;
  memset(AC, 0, sizeof *AC);
  S->act_back = 0; S->act_crouch = 0; S->ink_t = fmax(0, S->ink_t - dt);
  if (inp->grab && !S->act && S->mode == CM_MODE_GROUND) { a = new_action(S, CM_ACT_GRAB, 0.8); a->arm = -1; if (inp->grab > 1) { a->has_target = 1; copy3(a->target, inp->grab_target); } }
  if (S->act == CM_ACT_GRAB) {
    a->t += dt; q = fmin(a->t / a->dur, 1); AC->alert = 1;
    AC->ext = cm_smooth(0.04, 0.40, q) * (1 - cm_smooth(0.62, 1, q)); AC->lean = 0.15 * AC->ext; S->act_back = -0.05 * AC->ext;
    if (a->t >= a->dur) S->act = CM_ACT_NONE;
  }
  if (inp->ink && S->ink_t <= 0) { S->ink_t = 1.2; AC->ink = 1; S->jaw.v += 9; }
  cm_spring_step(&S->jaw, 0, 14, 0.6, dt);                     /* the mantle's squeeze, shared by ink and jets */
}

typedef struct { double lift, yaw, curl, pull_k; double (*pull_pts)[3]; int n_keep, has_fore; double keep[CM_MAX_LEGS][7], fore; } chain_ctl;      /* keep: legs the chain may not pass through (two ends and how near); fore: the most a hanging link may point forwards */

/* A tail as a row of links, each with its own direction and turning speed. A spring turns a link to carry on from
   the one before it, bent by 'curl', so a movement at the root runs down the chain and reaches the tip late. Each
   link is also a pendulum on a moving pivot: when the body speeds up, stops, bounces or turns, the links swing the
   other way. With pull_k > 0 the links are turned to pass through pull_pts (a strike). pts gets the n + 1 points,
   in the body's frame. */
static void chain_step(cm_state *S, cm_chain *C, const cm_chain_def *T, double l_size, const cm_frame *fr, const double dr[2], const double base[3], double body_ang, const chain_ctl *ctl, double dt, double (*pts)[3]) {
  int n = T->n, k, sub, nsub, pulling = ctl->pull_pts && ctl->pull_k > 0;
  double sz = sqrt(l_size / 0.7), om0 = T->omega / sz, zeta = T->zeta, soft = T->soft, seg = T->seg, bend = T->bend;
  double th0 = body_ang + PI + T->rest - ctl->lift, ps0 = cm_clamp(ctl->yaw, -1.2, 1.2), curl = T->curl + ctl->curl, sag = T->sag;
  double vy, kf, hdt, inert = T->inert, pth, pps, pvt, pvp;
  if (C->n != n) {
    memset(C, 0, sizeof *C);
    C->n = n; C->by = base[1]; C->dr[0] = dr[0]; C->dr[1] = dr[1];
    for (k = 0; k < n; k++) { C->th[k] = th0 + k * curl; C->ps[k] = ps0; }
  }
  /* how the root of the tail is being thrown about: forwards, up and down (the gait's bounce), sideways (a turn, a shove) */
  vy = (base[1] - C->by) / dt; kf = cm_decay(25, dt);
  C->ay += (cm_clamp((vy - C->vy) / dt, -3 * G, 3 * G) - C->ay) * kf; C->vy = vy; C->by = base[1];
  C->ax += (cm_clamp(S->a + (dr[0] - C->dr[0]) / dt, -4 * G, 4 * G) - C->ax) * kf;
  C->az += (cm_clamp(S->v * S->om + (dr[1] - C->dr[1]) / dt, -4 * G, 4 * G) - C->az) * kf; C->dr[0] = dr[0]; C->dr[1] = dr[1];
  /* worked in steps of 1/120 s at most, so that a game running at 30 steps a second gets the same tail */
  nsub = (int)ceil(dt * 120 - 1e-6); if (nsub < 1) nsub = 1;
  hdt = dt / nsub;
  for (sub = 0; sub < nsub; sub++) {
    copy3(pts[0], base); pth = th0 - curl; pps = ps0; pvt = 0; pvp = 0;
    for (k = 0; k < n; k++) {
      double om = om0 * (1 - soft * k / (n - 1 > 1 ? n - 1 : 1)), ell = fmax(0.5 * seg * (n - k), seg) * 2.2 / inert;
      double th = C->th[k], ps = C->ps[k], tt = pth + curl, tp = k == 0 ? pps : 0.94 * pps, cps = cos(ps), fth, fps, bmax, off, smax, gy, *q = pts[k + 1];
      const double *prev = pts[k];
      fth = -(-C->ax * sin(th) + (C->ay + sag * G) * cos(th)) / ell;
      fps = -(C->az * cps - C->ax * cos(th) * sin(ps)) / ell;
      C->vth[k] += (om * om * cm_wrap_pi(tt - th) - 2 * zeta * om * (C->vth[k] - pvt) + fth) * hdt;
      C->vps[k] += (om * om * (tp - ps) - 2 * zeta * om * (C->vps[k] - pvp) + fps) * hdt;
      th += C->vth[k] * hdt; ps += C->vps[k] * hdt - S->om * hdt * cos(th) * 0.8;       /* the body turns under a tail that would rather keep pointing where it did */
      if (pulling) {
        const double *a = ctl->pull_pts[k], *b = ctl->pull_pts[k + 1];
        double dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], dl = sqrt(dx * dx + dy * dy + dz * dz);
        if (dl == 0) dl = 1;
        th += cm_wrap_pi(atan2(dy, dx) - th) * ctl->pull_k; ps += (asin(cm_clamp(dz / dl, -1, 1)) - ps) * ctl->pull_k;
        C->vth[k] *= 1 - ctl->pull_k; C->vps[k] *= 1 - ctl->pull_k;
      }
      /* a tail that hangs does not swing through the body it hangs from */
      if (ctl->has_fore && cos(th) > ctl->fore) { th = (sin(th) < 0 ? -1 : 1) * acos(ctl->fore); if (C->vth[k] * sin(th) < 0) C->vth[k] = 0; }
      /* a link bends only so far from the one before, and does not go through the ground */
      bmax = pulling ? 2.5 : bend; off = cm_wrap_pi(th - tt);
      if (fabs(off) > bmax) { th = tt + cm_clamp(off, -bmax, bmax); C->vth[k] = 0; }
      smax = k == 0 ? 1.35 : fabs(pps) + bend;
      if (fabs(ps) > smax) { ps = cm_clamp(ps, -smax, smax); C->vps[k] = 0; }
      cps = cos(ps);
      set3(q, prev[0] + seg * cos(th) * cps, prev[1] + seg * sin(th) * cps, prev[2] + seg * sin(ps));
      gy = cm_ter(fr, q[0], q[2]) + 0.03;
      if (q[1] < gy && prev[1] >= gy - 1e-6) {
        double sv = cm_clamp((gy - prev[1]) / (seg * fmax(cps, 0.2)), -1, 1), a1 = asin(sv), a2 = PI - a1;
        th = fabs(cm_wrap_pi(a1 - th)) < fabs(cm_wrap_pi(a2 - th)) ? a1 : a2; if (C->vth[k] * cos(th) < 0) C->vth[k] = 0;
        set3(q, prev[0] + seg * cos(th) * cps, prev[1] + seg * sin(th) * cps, prev[2] + seg * sin(ps));
      }
      {
        /* nor through a leg: beside one the link is turned back to the middle side of it, though never across the middle */
        int kk;
        for (kk = 0; kk < ctl->n_keep; kk++) {
          const double *ka = ctl->keep[kk], *kb = ctl->keep[kk] + 3;
          double kx = kb[0] - ka[0], ky = kb[1] - ka[1], kz = kb[2] - ka[2], kl = kx * kx + ky * ky + kz * kz, kh, cx, cy, cz, d2, R2 = ctl->keep[kk][6] * ctl->keep[kk][6], zt;
          kh = cm_clamp(((q[0] - ka[0]) * kx + (q[1] - ka[1]) * ky + (q[2] - ka[2]) * kz) / (kl != 0 ? kl : 1), 0, 1);
          cx = ka[0] + kx * kh; cy = ka[1] + ky * kh; cz = ka[2] + kz * kh; d2 = (q[0] - cx) * (q[0] - cx) + (q[1] - cy) * (q[1] - cy);
          if (d2 >= R2) continue;
          zt = cz >= base[2] ? fmax(cz - sqrt(R2 - d2), base[2]) : fmin(cz + sqrt(R2 - d2), base[2]);
          if (cz >= base[2] ? q[2] <= zt : q[2] >= zt) continue;
          ps = asin(cm_clamp((zt - prev[2]) / seg, -1, 1)); cps = cos(ps);
          if ((cz >= base[2]) == (C->vps[k] > 0)) C->vps[k] = 0;
          set3(q, prev[0] + seg * cos(th) * cps, prev[1] + seg * sin(th) * cps, prev[2] + seg * sin(ps));
        }
      }
      C->th[k] = th; C->ps[k] = ps;
      pth = th; pps = ps; pvt = C->vth[k]; pvp = C->vps[k];
    }
  }
}

/* the mantle is soft and rides on the arms: where an arm comes up under it, it is carried that much higher */
static void mantle_clear(cm_pose *pose, const cm_character *ch) {
  double r0 = ch->octo_arm_thick[0], r1 = ch->octo_arm_thick[1];
  int pass, a, k;
  for (pass = 0; pass < 2; pass++) {
    double pen = 0, ab[3], ab2;
    sub3(pose->mantle_tip, pose->mantle_c, ab); ab2 = dot3(ab, ab); if (ab2 == 0) ab2 = 1;
    for (a = 0; a < pose->n_arms; a++) for (k = 2; k <= 7; k++) {
      /* the points of the arm's second to fourth links, and half way between them */
      double q[3], d[3], c[3], u = (k / 2.0 - 0.5) / 5, h;
      if (k % 2) lerp3(pose->arms[a][(k - 1) >> 1], pose->arms[a][(k + 1) >> 1], 0.5, q); else copy3(q, pose->arms[a][k >> 1]);
      sub3(q, pose->mantle_c, d); h = cm_clamp(dot3(d, ab) / ab2, 0, 1);
      axpy3(pose->mantle_c, ab, h, c); sub3(q, c, d);
      pen = fmax(pen, pose->mantle_r + cm_lerp(r0, r1, cm_clamp(u, 0, 1)) - len3(d));
    }
    if (pen <= 0) break;
    pose->mantle_c[1] += 1.15 * pen; pose->mantle_tip[1] += 1.15 * pen;
  }
}
static void tail_step(cm_state *S, const cm_character *ch, const cm_bctx *B, const double base[3], double body_ang, const chain_ctl *ctl, double dt, double (*pts)[3]) {
  cm_chain_def T;
  T.n = ch->tail_n; T.seg = ch->tail_seg; T.rest = ch->tail_rest; T.curl = ch->tail_curl; T.omega = ch->tail_omega; T.zeta = ch->tail_zeta;
  T.soft = ch->tail_soft; T.sag = ch->tail_sag; T.bend = ch->tail_bend; T.inert = ch->tail_inert;
  if (ch->tail_has_fore) { chain_ctl c2 = *ctl; c2.has_fore = 1; c2.fore = ch->tail_fore; chain_step(S, &S->tail, &T, ch->L, &B->fr, B->drift, base, body_ang, &c2, dt, pts); return; }
  chain_step(S, &S->tail, &T, ch->L, &B->fr, B->drift, base, body_ang, ctl, dt, pts);
}

/* An octopus arm through its leg: seven points on a curve from hip to tip, with links of one length. */
static void arm_curve(const double hip[3], const double knee[3], const double foot[3], double seg, double (*pts)[3]) {
  double c[3];
  int i, j;
  for (j = 0; j < 3; j++) c[j] = 2 * knee[j] - 0.5 * (hip[j] + foot[j]);
  for (i = 0; i <= 6; i++) { double u = i / 6.0, w = 1 - u; for (j = 0; j < 3; j++) pts[i][j] = w * w * hip[j] + 2 * w * u * c[j] + u * u * foot[j]; }
  cm_reach_chain(pts, 6, hip, foot, seg, 1);
}

static void wing_dir(const double ax[3], const double up[3], int s, double a, double sweep, double d[3]) {
  double c = cos(a), sn = sin(a), ss = sin(sweep);
  set3(d, up[0] * sn - ax[0] * ss * c, up[1] * sn - ax[1] * ss * c, s * c * cos(sweep));
}
/* which way the membrane hangs from a bone: behind it when spread, in against the body when folded */
static void wing_hang(const double up[3], int s, const double dv[3], double t[3]) {
  double tl;
  set3(t, s * (dv[1] * up[2] - dv[2] * up[1]), s * (dv[2] * up[0] - dv[0] * up[2]), s * (dv[0] * up[1] - dv[1] * up[0]));
  tl = len3(t); if (tl == 0) tl = 1;
  set3(t, t[0] * (1 / tl), t[1] * (1 / tl), t[2] * (1 / tl));
}
/* Two wings of two bones each. fa, fa2: how far the arm and the hand are raised; fold: 0 spread, 1 folded like a Z
   along the body (so no bone changes length). */
static void wing_pose(const cm_character *ch, const double root[3], const double ax[3], const double up[3], double fa, double fa2, double fold, cm_wing_pose out[2]) {
  int i;
  for (i = 0; i < 2; i++) {
    int s = i == 0 ? 1 : -1;
    cm_wing_pose *w = &out[i];
    double d1[3], d2[3];
    set3(w->root, root[0] + ax[0] * ch->fly_at[0] + up[0] * ch->fly_at[1], root[1] + ax[1] * ch->fly_at[0] + up[1] * ch->fly_at[1], root[2] + s * ch->fly_at[2]);
    wing_dir(ax, up, s, cm_lerp(fa, 0.22, fold), cm_lerp(ch->fly_sweep, 1.40, fold), d1);
    wing_dir(ax, up, s, cm_lerp(fa2, 0.30, fold), cm_lerp(ch->fly_sweep + 0.2, ch->fly_zfold ? -1.25 : 1.5, fold), d2);
    set3(w->mid, w->root[0] + d1[0] * ch->fly_w1, w->root[1] + d1[1] * ch->fly_w1, w->root[2] + d1[2] * ch->fly_w1);
    set3(w->tip, w->mid[0] + d2[0] * ch->fly_w2, w->mid[1] + d2[1] * ch->fly_w2, w->mid[2] + d2[2] * ch->fly_w2);
    wing_hang(up, s, d1, w->t1); wing_hang(up, s, d2, w->t2);
    w->chord = ch->fly_chord; w->side = s;
  }
}

/* turn a direction round the body's own long axis (u); a positive angle turns forward towards the right */
static void twd(const double u[3], const double v[3], double a, double o[3]) {
  double c = cos(a), s = sin(a), q = dot3(u, v) * (1 - c), r[3];
  r[0] = v[0] * c + (v[1] * u[2] - v[2] * u[1]) * s + u[0] * q;
  r[1] = v[1] * c + (v[2] * u[0] - v[0] * u[2]) * s + u[1] * q;
  r[2] = v[2] * c + (v[0] * u[1] - v[1] * u[0]) * s + u[2] * q;
  copy3(o, r);
}
static void twp(const double u[3], const double p[3], const double c0[3], double a, double o[3]) {
  double d[3], t[3];
  sub3(p, c0, d); twd(u, d, a, t); add3(c0, t, o);
}

/* a thing in the hands turned about the back by a */
static void turn_prop(cm_prop_pose *w, const double u[3], const double chest[3], double a) {
  twp(u, w->o, chest, a, w->o); twp(u, w->muzzle, chest, a, w->muzzle); twp(u, w->body, chest, a, w->body); twp(u, w->grip, chest, a, w->grip); twp(u, w->grip_low, chest, a, w->grip_low);
  if (w->has_fore) twp(u, w->fore, chest, a, w->fore);
  twp(u, w->mag_a, chest, a, w->mag_a); twp(u, w->mag_b, chest, a, w->mag_b); twd(u, w->dir, a, w->dir); twd(u, w->up, a, w->up);
}
/* where hand and blade are, s of the way through the cut (0..1): the hand from the point between his shoulders, the way the blade points, its back */
static void cut_at(const swing_def *K, double s, double p[3], double d[3], double n[3]) {
  double w = s * s * (3 - 2 * s), r = s < K->lands ? cm_lerp(K->r[0], K->r[1], cm_smooth(0, K->lands, s)) : cm_lerp(K->r[1], K->r[2], cm_smooth(K->lands, 1, s)), v, th, ph, e1, e2;
  if (K->thrust) { static const double zax[3] = { 0, 0, 1 }; scale3(K->way, 1 / len3(K->way), d); cross3(zax, d, n); scale3(n, 1 / len3(n), n); axpy3(K->c, d, K->r[1] * w, p); return; }
  v = pow(s, 1.2); th = cm_lerp(K->a, K->b, v * v * (3 - 2 * v)); ph = cm_lerp(K->arm[0], K->arm[1], w); e1 = cos(K->plane); e2 = sin(K->plane);
  set3(p, K->c[0] + r * cos(ph), K->c[1] + e1 * (r * sin(ph)), K->c[2] + e2 * (r * sin(ph))); set3(d, cos(th), e1 * sin(th), e2 * sin(th)); set3(n, -sin(th), e1 * cos(th), e2 * cos(th)); if (K->up) scale3(n, -1, n);
}
/* s of the way from one bearing (d0, n0: two directions at right angles) to another, the short way round */
void cm_turn_to(const double d0[3], const double n0[3], const double d1[3], const double n1[3], double s, double d[3], double n[3]) {
  double r0[3], r1[3], a[3], x[3], c, l, an, od[3], on[3];
  int i;
  cross3(d0, n0, r0); cross3(d1, n1, r1); c = cm_clamp((dot3(d0, d1) + dot3(n0, n1) + dot3(r0, r1) - 1) / 2, -1, 1);
  cross3(d0, d1, a); cross3(n0, n1, x); add3(a, x, a); cross3(r0, r1, x); add3(a, x, a); scale3(a, 0.5, a); l = len3(a); an = s * atan2(l, c);
  if (l < 1e-7) { if (c > 0) { copy3(od, d1); copy3(on, n1); copy3(d, od); copy3(n, on); return; } add3(d0, d1, a); l = len3(a); if (l < 1e-3) { add3(n0, n1, a); l = len3(a); } if (l < 1e-3) { add3(r0, r1, a); l = len3(a); if (l == 0) l = 1; } }
  scale3(a, 1 / l, a);
  for (i = 0; i < 2; i++) { const double *v = i ? n0 : d0; double q = dot3(a, v) * (1 - cos(an)), *o = i ? on : od; cross3(a, v, x); set3(o, v[0] * cos(an) + x[0] * sin(an) + a[0] * q, v[1] * cos(an) + x[1] * sin(an) + a[1] * q, v[2] * cos(an) + x[2] * sin(an) + a[2] * q); }
  copy3(d, od); copy3(n, on);
}
/* a thing from the way it points, its up and where its grip is */
static void prop_by(const cm_character *ch, int kind, const double g[3], const double d[3], const double n[3], cm_prop_pose *w) {
  const cm_held *D = cm_thing_of(ch, kind);
  double o[3];
  set3(o, g[0] - (d[0] * D->grip[0] + n[0] * D->grip[1]), g[1] - (d[1] * D->grip[0] + n[1] * D->grip[1]), g[2] - (d[2] * D->grip[0] + n[2] * D->grip[1]));
  memset(w, 0, sizeof *w); w->kind = kind; w->has_fore = D->has_fore; copy3(w->o, o);
#define PT(dst, ax, ay) set3(dst, o[0] + (d[0] * (ax) + n[0] * (ay)), o[1] + (d[1] * (ax) + n[1] * (ay)), o[2] + (d[2] * (ax) + n[2] * (ay)))
  PT(w->muzzle, D->len, 0); PT(w->body, D->body, 0); PT(w->grip, D->grip[0], D->grip[1]); PT(w->grip_low, D->grip_low[0], D->grip_low[1]);
  if (D->has_fore) PT(w->fore, D->fore[0], D->fore[1]);
  PT(w->mag_a, D->mag_a[0], D->mag_a[1]); PT(w->mag_b, D->mag_b[0], D->mag_b[1]);
#undef PT
  copy3(w->dir, d); copy3(w->up, n);
}
static void about_y(double p[3], double a) { double c = cos(a), s = sin(a), x = p[0] * c - p[2] * s; p[2] = p[0] * s + p[2] * c; p[0] = x; }
static void about_z(double p[3], double a) { double c = cos(a), s = sin(a), x = p[0] * c - p[1] * s; p[1] = p[0] * s + p[1] * c; p[0] = x; }
/* how near two lines come (a to b, c to d): how far they are from one another there; s, t: how far along each */
static double gap_of(const double a[3], const double b[3], const double c[3], const double d[3], double *s_, double *t_) {
  double u[3], v[3], w[3], A, E, f, g, h, n, s, t, r[3];
  int i;
  sub3(b, a, u); sub3(d, c, v); sub3(a, c, w); A = dot3(u, u); E = dot3(v, v); f = dot3(v, w); g = dot3(u, w); h = dot3(u, v); n = A * E - h * h;
  if (E < 1e-9) { t = 0; s = A < 1e-9 ? 0 : cm_clamp(-g / A, 0, 1); }
  else {
    s = n > 1e-9 ? cm_clamp((h * f - g * E) / n, 0, 1) : 0; t = (h * s + f) / E;
    if (t < 0) { t = 0; s = cm_clamp(-g / (A != 0 ? A : 1), 0, 1); } else if (t > 1) { t = 1; s = cm_clamp((h - g) / (A != 0 ? A : 1), 0, 1); }
  }
  for (i = 0; i < 3; i++) r[i] = a[i] + u[i] * s - (c[i] + v[i] * t);
  if (s_) *s_ = s;
  if (t_) *t_ = t;
  return len3(r);
}
/* A sword in a blow: its body, how far that is turned, and the blow itself. With both hands on the hilt (two): how much the left one is there (jh), and where, from the right one (hx0) */
typedef struct { const cm_action *a; const swing_def *K; const cm_held *D; const double *chest, *u; double tws, tf, thick, ra, sw, s0[3], much; int two; double jh, hx0; } blade_way;
/* what a blade asks of the arms: how far each shoulder goes along (sg), where the elbows point and how much (k); and the scabbard: its mouth, the way it goes, its back, how much
   the left hand has it (sk), where, and how far that hand has gone from there to the hilt (sj) */
typedef struct { int on, has_pole, has_sg[2]; double sg[2][3], k, pole[3], pole_l[3], so[3], sd[3], sn[3], sk, sj, shand[3]; } blade_out;
/* the hand no further from the shoulder than the arm is long, to which it comes gently; the shoulder goes with it a little (sg). p: from the chest, turned as he is; pg: before that turn */
static void within_reach(const blade_way *W, const double p[3], double much, double pg[3], double sg[3]) {
  double rv[3], r9[3], rl, l9, l8 = 0.93 * W->ra, l7 = 0.055 * W->ra;
  twd(W->u, p, -W->tws, pg); sub3(pg, W->s0, rv); rl = len3(rv); if (rl == 0) rl = 1;
  scale3(rv, cm_clamp(rl - 0.86 * W->ra, 0, 0.06) / rl * much, sg); sub3(rv, sg, r9); l9 = len3(r9); if (l9 == 0) l9 = 1;
  if (l9 > l8) { scale3(r9, (l8 + l7 * (1 - exp((l8 - l9) / l7))) / l9, r9); add3(W->s0, sg, pg); add3(pg, r9, pg); }
}
/* the same for both hands, one after the other till both reach (r: how much that counts for the right one) */
static void within_both(const blade_way *W, const double p[3], const double d[3], double much, double r, double pg[3], double sg[2][3]) {
  double dg[3], l8 = 0.93 * W->ra, l7 = 0.055 * W->ra;
  int m, i;
  twd(W->u, p, -W->tws, pg); twd(W->u, d, -W->tws, dg); set3(sg[0], 0, 0, 0); set3(sg[1], 0, 0, 0);
  for (m = 0; m < 4; m++) for (i = W->two && W->jh > 0 ? 1 : 0; i >= 0; i--) {
    double on = i ? W->jh : r, s3[3], rv[3], r9[3], rl, l9;
    set3(s3, -W->u[0] * 0.04, -W->u[1] * 0.04, (i ? -W->sw : W->sw) - W->u[2] * 0.04); axpy3(pg, dg, i ? W->hx0 : 0, rv); sub3(rv, s3, rv); rl = len3(rv); if (rl == 0) rl = 1;
    scale3(rv, 0.06 * cm_smooth(0.83 * W->ra, 0.83 * W->ra + 0.13, rl) / rl * much * on, sg[i]); sub3(rv, sg[i], r9); l9 = len3(r9); if (l9 == 0) l9 = 1;
    if (l9 > l8) axpy3(pg, r9, -(on * (l9 - l8 - l7 * (1 - exp((l8 - l9) / l7))) / l9), pg);
  }
}
/* the cut, s of the way through it: tipped up or down and turned to what it is meant for */
static void laid(const blade_way *W, double s, double p[3], double d[3], double n[3]) {
  double l;
  cut_at(W->K, s, p, d, n); p[0] += W->thick; l = len3(p); if (l == 0) l = 1; scale3(p, 1 + W->a->far_ * cm_smooth(0, W->K->lands, s) / l, p);
  about_z(p, W->a->tip); about_y(p, W->tf); about_z(d, W->a->tip); about_y(d, W->tf); about_z(n, W->a->tip); about_y(n, W->tf);
}
/* that blade in the body's frame, from the hilt to the point; g: the hand */
static void edge_at(const blade_way *W, double s, double ea[3], double eb[3], double g[3]) {
  double p[3], d[3], n[3], pg[3], sg[2][3], t[3];
  laid(W, s, p, d, n); p[1] += W->a->y - W->chest[1]; if (W->two && !W->K->one) within_both(W, p, d, W->much, 1, pg, sg); else within_reach(W, p, W->much, pg, sg[0]);
  twd(W->u, pg, W->tws, t); add3(W->chest, t, g);
  axpy3(g, d, W->D->body - W->D->grip[0], ea); axpy3(g, d, W->D->len - W->D->grip[0], eb);
}
/* where hand and blade are between two blows */
typedef struct { double p[3], d[3], n[3]; } bearing;
static void guard_at(const guard_def *g, double thick, bearing *o) {
  scale3(g->way, 1 / len3(g->way), o->d); cross3(g->over, o->d, o->n); scale3(o->n, 1 / len3(o->n), o->n); set3(o->p, g->hand[0] + thick, g->hand[1], g->hand[2]);
}
static void mix_bearing(const bearing *a, const bearing *b, double t, bearing *o) {
  double p[3], d[3], n[3];
  lerp3(a->p, b->p, t, p); cm_turn_to(a->d, a->n, b->d, b->n, t, d, n); copy3(o->p, p); copy3(o->d, d); copy3(o->n, n);
}
static void on_axes(const double f[3], const double u[3], const double v[3], double o[3]) { double x = v[0], y = v[1], z = v[2]; set3(o, x * f[0] + y * u[0], x * f[1] + y * u[1], z); }
/* A sword, all that is done with it: held before him with both hands, drawn and put away, in a blow (a: the blow, or 0). Its way is laid where he faces, or to what it is meant
   for, and not where his shoulders have turned to by then (they are turned later, all together: here it is turned back by as much). What it meets on its way stops it. Across the
   way of another blade it is a parry. Between all this it only keeps in mind where it is. */
#define CM_NEAR 64
static void swung_blade(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_bctx *B, double dt, const double root[3], const double chest[3], const double u[3], const double f[3], double tws,
  int heavy_on, cm_prop_pose *w, cm_action *a, blade_out *O) {
  const int kb = KITS[S->kit].props[0];
  const blade_def *BL = blade_of(S);
  const cm_held *D = cm_thing_of(ch, kb);
  const cm_spring *jb = S->ward.jb;
  const int two = BL->two, iaid = a && a->kind == CM_SWING_DRAW;
  double d1[3], n1[3], p1[3], wb = S->ward.b.x, ke = 0, k1 = sqrt(ch->L / 0.92), pg[3], pd[3], pn[3], aw = cm_clamp(S->ward.a.x, 0, 1), vw[3] = { 0, 0, 0 }, meets = 0, dq = S->draw_q;
  double hm[3], hd[3], hn[3], x3, pull, mo[3], ds[3], ns[3], tipd = D->len - D->grip[0], t[3], v[3], sgs[2][3], g[3];
  bearing DR;
  blade_way W;
  int i, has_vw = 0;
  static const double zax[3] = { 0, 0, 1 };
  memset(&DR, 0, sizeof DR); memset(sgs, 0, sizeof sgs);
  W.a = a; W.K = a ? cut_of(a) : 0; W.D = D; W.chest = chest; W.u = u; W.tws = tws; W.tf = S->twist.x; W.thick = ch->bulk ? fmax(0, ch->bulk->front - 0.12) : 0; W.ra = ch->arm_upper + ch->arm_lower; W.much = 0;
  W.sw = ch->torso_shoulder_w; W.two = two; W.jh = two ? cm_smooth(FREE + 0.02, 0.97, dq) : 0; W.hx0 = two ? D->fore[0] - D->grip[0] : 0;
  set3(W.s0, -u[0] * 0.04, -u[1] * 0.04, ch->torso_shoulder_w - u[2] * 0.04);
  twd(u, w->dir, tws, d1); twd(u, w->up, tws, n1); twp(u, w->grip, chest, tws, p1); sub3(p1, chest, p1); p1[0] += -0.06 * aw; p1[1] += -0.03 * aw; p1[2] += 0.09 * aw;      /* (the sword makes room for the shield) */
  if (two) {
    /* The guard: where hands and blade are between blows. Running, the blade goes up beside the head; whoever has stood for a while and has not been told how to hold it lets it sink. */
    int st = inp->stance >= CM_STANCE_MIDDLE && inp->stance <= CM_STANCE_LOW ? inp->stance : 0;
    double eas = 0.5 * fmax(cm_smooth(0.8, 2.2, S->idle_t), cm_clamp(inp->low, 0, 1)) * (B->has_aim ? 0 : 1) * (1 - cm_smooth(0, 1, S->bl.fought)), rm = B->gp.run * B->gp.moving, br0 = 0.02 * B->idle * sin(TAU * S->t / B->P), kh, ct = cos(W.tf), sn = sin(W.tf), up2[3], l;
    bearing G0, G1, H;
    guard_at(&BL->guard[st ? st : CM_STANCE_MIDDLE], W.thick, &G0);
    if (!st && eas > 0) { guard_at(&BL->guard[CM_STANCE_LOW], W.thick, &G1); mix_bearing(&G0, &G1, eas, &G0); }
    if (st != CM_STANCE_BESIDE && rm > 0) { guard_at(&BL->guard[CM_STANCE_BESIDE], W.thick, &G1); mix_bearing(&G0, &G1, cm_clamp(rm, 0, 1) * (1 - 0.7 * S->aim_k), &G0); }
    kh = cm_decay(9 / k1, dt);
    if (S->bl.has_hold) { copy3(H.p, S->bl.hold_p); copy3(H.d, S->bl.hold_d); copy3(H.n, S->bl.hold_n); mix_bearing(&H, &G0, kh, &H); } else H = G0;
    S->bl.has_hold = 1; copy3(S->bl.hold_p, H.p); copy3(S->bl.hold_d, H.d); copy3(S->bl.hold_n, H.n);
    copy3(p1, H.p); if (heavy_on) { p1[0] += within(S->load.o[0], 0.07); p1[1] += within(S->load.o[1], 0.09); p1[2] += within(S->load.o[2], 0.07); }
    set3(up2, -H.d[1], H.d[0], 0); axpy3(H.d, up2, br0, t); l = len3(t); scale3(t, 1 / (l != 0 ? l : 1), t);
#define YAW(V) do { double x_ = (V)[0], z_ = (V)[2]; (V)[0] = x_ * ct - z_ * sn; (V)[2] = x_ * sn + z_ * ct; } while (0)
    YAW(p1); copy3(d1, t); YAW(d1); copy3(n1, H.n); YAW(n1); axpy3(n1, d1, -dot3(n1, d1), n1); scale3(n1, 1 / len3(n1), n1);
#undef YAW
  }
  /* Drawing it, and putting it away: the same way back. As long as the point is in the scabbard, the blade lies on the line from the hand to the scabbard's mouth, and the scabbard
     with it; the left hand draws that back. */
  home_of(BL, root, u, f, zax, hip_wide(ch), hm, hd, hn); sub3(hm, chest, hm); x3 = cm_smooth(AT_HILT, FREE, dq); x3 = cm_lerp(x3 * x3, x3, 0.4); if (iaid && a->T >= W.K->wind) x3 = 1;
  pull = BL->pull * k1 * (dq < FREE || (iaid && dq <= FREE) ? x3 : 1 - cm_smooth(FREE + 0.03, 0.9, dq)); axpy3(hm, hd, pull, mo); copy3(ds, hd); copy3(ns, hn);
  if (dq < 1) {
    double h0[3], h1[3], at3[3], hq3 = cm_smooth(0.80 * AT_HILT, 1.35 * AT_HILT, dq), l;
    axpy3(hm, hd, -(D->body - D->grip[0]), h0); axpy3(hm, hd, BL->pull * k1, h1); on_axes(f, u, BL->out, v); axpy3(h1, v, 0.97 * tipd / len3(BL->out), h1); lerp3(h0, h1, x3, at3);
    within_both(&W, at3, hd, hq3, hq3, pg, sgs); on_axes(f, u, BL->roll, v); lerp3(hn, v, x3, DR.n); twd(u, pg, tws, DR.p); sub3(mo, DR.p, DR.d); l = len3(DR.d); scale3(DR.d, 1 / (l != 0 ? l : 1), DR.d);
    axpy3(DR.n, DR.d, -dot3(DR.n, DR.d), DR.n); l = len3(DR.n); scale3(DR.n, 1 / (l != 0 ? l : 1), DR.n);
    if (dq <= FREE) { copy3(ds, DR.d); copy3(ns, DR.n); } else cm_turn_to(DR.d, DR.n, hd, hn, cm_smooth(FREE, 0.92, dq), ds, ns);
    if (dq < FREE) { copy3(p1, DR.p); copy3(d1, DR.d); copy3(n1, DR.n); }
    else if (!iaid) {
      double x4 = cm_smooth(FREE, 1, dq);
      if (BL->has_via) {
        double vd[3], vn[3], a5d[3], a5n[3], a6d[3], a6n[3];
        on_axes(f, u, BL->via_way, vd); scale3(vd, 1 / len3(BL->via_way), vd); on_axes(f, u, BL->via_over, v); cross3(v, vd, vn); scale3(vn, 1 / len3(vn), vn);
        cm_turn_to(DR.d, DR.n, vd, vn, x4, a5d, a5n); cm_turn_to(vd, vn, d1, n1, x4, a6d, a6n); cm_turn_to(a5d, a5n, a6d, a6n, x4, d1, n1);
      } else cm_turn_to(DR.d, DR.n, d1, n1, x4, d1, n1);
      lerp3(DR.p, p1, x4, p1); p1[0] += 0.05 * sin(PI * x4);
    }
  }
  if (a) {
    const swing_def *K = W.K;
    double t2 = a->T, sweet = K->thrust ? D->len - D->grip[0] - 0.05 : D->body + 0.72 * (D->len - D->body) - D->grip[0], p9[3], d9[3], n9[3], v9[3], y0 = chest[1], s2, ap[3], ad[3], an[3], sn;
    blow_course co = course(a);
#define GONE(l, c) (ch->torso_len * sin((l) + 0.42 * (c)))
    double gone9 = GONE(K->lean[1], K->deep) - GONE(S->bl.l1, S->bl.c1[0]), gone_z = ch->torso_len * (sin(S->bl.c1[1]) - sin(K->side)) - 0.5 * (0.15 * K->side * a->keep + S->bl.c1[2]) * k1;      /* where his chest will have gone by then, over his hips */
    cut_at(K, K->lands, p9, d9, n9); set3(v9, p9[0] + W.thick + d9[0] * sweet, p9[1] + d9[1] * sweet, p9[2] + d9[2] * sweet);
    if (a->has_target) {
      /* what it takes to get there: how much of a step, how far up or down and round, and what the arm makes up for */
      if (t2 < K->wind) {
        double tl[3], tv[3], hx = sqrt(v9[0] * v9[0] + v9[1] * v9[1]), lv = len3(v9), si, tip, v8x, v8z, l8, vf, on9 = a->on * a->keep, near9, yw9, need, go9, kq9 = a->has_due ? cm_decay(14, dt) : 1;
        cm_to_l(&B->fr, a->target, tl); sub3(tl, chest, tv); tv[0] -= gone9; tv[2] -= gone_z; si = cm_clamp(tv[1] / lv, -0.8, 0.62); tip = cm_clamp(asin(cm_clamp(lv * si / hx, -1, 1)) - atan2(v9[1], v9[0]), -0.8, 0.5);
        v8x = v9[0] * cos(tip) - v9[1] * sin(tip); v8z = v9[2]; l8 = sqrt(v8x * v8x + v8z * v8z); vf = S->v * cos(inp->dir) + S->mv[0] * cos(S->h) + S->mv[1] * sin(S->h);
        near9 = fmax(tv[0] - (on9 - S->bl.x1) * k1, 0.2); yw9 = cm_clamp(cm_wrap_pi(atan2(tv[2], near9) - atan2(v8z, v8x)), -0.9, 0.9);
        need = (sqrt(tv[0] * tv[0] + tv[2] * tv[2]) - l8 - vf * (co.hit - t2) * a->per) / k1 + S->bl.x1; go9 = cm_clamp(need / a->keep, -0.06, 0.52);
        a->on += (go9 - a->on) * kq9; a->step = K->foot + 1.1 * (a->on - K->on); a->far_ += (cm_clamp((need - go9 * a->keep) * k1, -0.14, 0.05) - a->far_) * kq9; a->tip += (tip - a->tip) * kq9; a->yaw += (yw9 - a->yaw) * (a->has_due ? kq9 : 0.2);
      }
      W.tf = a->yaw;
    }
    if (t2 < K->wind) a->y = chest[1];
    ke = cm_lerp(a->k0, 1, cm_smooth(0, 0.20, t2)) * (1 - cm_smooth(co.c + 0.1, co.e, t2)); W.much = ke;
    sn = cut_to(a, t2);
    if (inp->near_ && inp->n_near > 0 && !a->stopped && sn > a->s) {
      /* does it meet something on the way from where it was? Looked for in small steps, and then closer */
      double ra[CM_NEAR][3], rb[CM_NEAR][3], rr[CM_NEAR], was[CM_NEAR], ea[3], eb[3], g[3], lo = a->s, met_s = 0;
      int n = inp->n_near < CM_NEAR ? inp->n_near : CM_NEAR, N = (int)fmax(1, ceil((sn - a->s) / 0.012)), j, k, met = -1;
      edge_at(&W, a->s, ea, eb, g);
      for (j = 0; j < n; j++) { cm_to_l(&B->fr, inp->near_[j].a, ra[j]); cm_to_l(&B->fr, inp->near_[j].b, rb[j]); rr[j] = inp->near_[j].r + 0.012; was[j] = gap_of(ea, eb, ra[j], rb[j], 0, 0) - rr[j]; }
      for (i = 1; i <= N && met < 0; i++) {
        double s9 = a->s + (sn - a->s) * i / N;
        edge_at(&W, s9, ea, eb, g);
        for (j = 0; j < n; j++) {
          double g9; int gone = 0;
          for (k = 0; k < a->n_through; k++) if (a->through[k] == j) gone = 1;
          if (gone) continue;
          g9 = gap_of(ea, eb, ra[j], rb[j], 0, 0) - rr[j];
          if (g9 < 0 && (g9 < was[j] - 1e-9 || (K->thrust && s9 > 0.25 && inp->near_[j].what == CM_ROD_SWORD && inp->near_[j].r > 0.026))) {      /* (a thrust along a blade that is there to meet it is met by it) */
            double l0 = lo, l1 = s9;
            for (k = 0; k < 6; k++) { double lm = 0.5 * (l0 + l1), ma[3], mb[3], mg[3]; edge_at(&W, lm, ma, mb, mg); if (gap_of(ma, mb, ra[j], rb[j], 0, 0) < rr[j]) l1 = lm; else l0 = lm; }
            if (met < 0 || l1 < met_s) { met = j; met_s = l1; }
          }
          was[j] = g9;
        }
        lo = s9;
      }
      if (met >= 0) {
        const cm_rod *qm = &inp->near_[met];
        double ha[3], hb[3], hg[3], gs, pm[3], po[3], vm[3], vl, arm, give = qm->give >= 0 ? qm->give : qm->what == CM_ROD_SHIELD || qm->what == CM_ROD_SWORD ? 0 : BITE, q[3], heavy;
        cm_event ev;
        edge_at(&W, met_s, ea, eb, g); edge_at(&W, fmax(met_s - 0.01, 0), ha, hb, hg); gap_of(ea, eb, ra[met], rb[met], &gs, 0);
        for (i = 0; i < 3; i++) { pm[i] = ea[i] + (eb[i] - ea[i]) * gs; po[i] = ha[i] + (hb[i] - ha[i]) * gs; }
        sub3(pm, po, vm); vl = len3(vm); if (vl == 0) vl = 1; sub3(pm, g, q); arm = len3(q);
        memset(&ev, 0, sizeof ev); ev.type = CM_EV_MET; ev.leg = -1; ev.kind = a->kind; ev.part = qm->what; ev.gun = qm->who; ev.speed = vl / (0.01 * (a->per * K->cut));
        heavy = K->thrust ? D->mass + 2 : cm_clamp(swinging(ch, S, 0, kb) / (arm * arm), 0.1, 3) + 0.6;      /* (as heavy as the sword is there, turned about the hand, and what comes along of the arm) */
        cm_to_w(&B->fr, pm, ev.pos); axpy3(pm, vm, 1 / vl, q); cm_to_w(&B->fr, q, q); sub3(q, ev.pos, ev.vel); ev.hard = heavy * ev.speed; ev.over = give; cm_event_push(S, &ev);
        if (give < 1) { a->stopped = 1; a->stop_T = K->wind + met_s * K->cut; a->stop_s = met_s; a->stop_give = give; a->stop_x = S->bl.x1; a->stop_l = GONE(S->bl.l1, S->bl.c1[0]); co = course(a); sn = cut_to(a, t2); }
        else if (a->n_through < 16) a->through[a->n_through++] = met;
      }
    }
    a->s = fmax(a->s, sn); laid(&W, sn, ap, ad, an); if (a->stopped) ap[0] -= (S->bl.x1 - a->stop_x) * k1 + GONE(S->bl.l1, S->bl.c1[0]) - a->stop_l;      /* (the body goes on a little; the hand does not) */
    if (iaid && t2 < co.c) {
      double s5 = cm_smooth(0, 0.30, sn);
      y0 = cm_lerp(chest[1], a->y, s5);
      if (t2 >= K->wind) { cm_turn_to(DR.d, DR.n, ad, an, s5, d1, n1); lerp3(DR.p, ap, s5, p1); }
    } else if (t2 < K->wind) {
      if (!a->has_from) { a->has_from = 1; copy3(a->from_p, p1); copy3(a->from_d, d1); copy3(a->from_n, n1); }
      s2 = cm_smooth(0, K->wind, t2); cm_turn_to(a->from_d, a->from_n, ad, an, s2, d1, n1); lerp3(a->from_p, ap, s2, p1); if (K->bow != 0) p1[0] += K->bow * sin(PI * s2);
    } else if (t2 < co.c) { copy3(p1, ap); copy3(d1, ad); copy3(n1, an); y0 = a->y; }
    else {      /* (what stopped it is still there: the hands come back before the body does) */
      int held = two && a->stopped;
      s2 = cm_smooth(co.c, co.e, t2); cm_turn_to(ad, an, d1, n1, held ? s2 * s2 : s2, d1, n1); lerp3(ap, p1, s2, p1); if (held) p1[0] -= 1.2 * fmax(S->bl.x1, 0) * k1 * s2;
      y0 = cm_lerp(a->y, chest[1], s2);
    }
    if (t2 < co.hit && !a->stopped) {      /* for whoever wants to meet it */
      double a8p[3], a8d[3], a8n[3], a7p[3], a7d[3], a7n[3], on7[3] = { (a->on * a->keep - S->bl.x1) * k1 + gone9, 0, gone_z }, q7[3], q8[3], t[3], l7;
      laid(&W, fmax(K->lands - 0.03, 0), a8p, a8d, a8n); laid(&W, K->lands, a7p, a7d, a7n);
      for (i = 0; i < 3; i++) { q7[i] = chest[i] + (a7p[i] + a7d[i] * sweet) + on7[i]; q8[i] = chest[i] + (a8p[i] + a8d[i] * sweet) + on7[i]; }
      cm_to_w(&B->fr, q7, a->due_at); sub3(q7, q8, t); l7 = len3(t); if (l7 == 0) l7 = 1; cm_to_w(&B->fr, q8, t); sub3(a->due_at, t, t); scale3(t, 1 / l7, a->due_dir);
      add3(q7, a7d, t); cm_to_w(&B->fr, t, t); sub3(t, a->due_at, a->due_blade); a->due_t = (co.hit - t2) * a->per; a->has_due = 1;
    } else a->has_due = 0;
    p1[1] += y0 - chest[1];
  }
  if (wb > 0.002) {
    /* across the way of the other blade, before it gets there: at right angles to it and to the way it comes, its point up, or down where the blow goes low, or against one from
       above to the left; met with the strong part near the hilt, its edge towards it */
    double o2[3], v2[3], b2[3] = { -1, 0, 0 }, c9[3], d2[3], n2[3], g2[3], r2[3], dl, x2 = cm_clamp(wb, 0, 1), kw2 = cm_decay(16, dt), lv = 0.16, sl = 0.30, sh[3];
    static const double ahead[3] = { 1, 0.3, 0 }, hung[3] = { 1, -0.3, 0 };
    set3(sh, 0, 0, ch->torso_shoulder_w);
    cm_to_l(&B->fr, S->ward.at, o2); add3(S->ward.at, S->ward.dir, t); cm_to_l(&B->fr, t, t); sub3(t, o2, v2);
    if (S->ward.has_blade) { add3(S->ward.at, S->ward.blade, t); cm_to_l(&B->fr, t, t); sub3(t, o2, b2); }
    copy3(vw, v2); has_vw = 1;
    if (two) {      /* (there is no shield: it is met before it comes to a shoulder, and where his hands can be, which is further up that blade) */
      if (b2[0] < -0.3 && v2[0] > -0.7) axpy3(o2, b2, cm_clamp((o2[0] - chest[0] - 0.36 - W.thick) / -b2[0], -0.55, 0), o2);
      lv = cm_clamp(fmin(v2[2] > 0.1 || v2[2] < -0.1 ? (0.30 + (o2[2] - chest[2]) * (v2[2] > 0 ? 1 : -1)) / fabs(v2[2]) : 9, v2[1] < -0.1 ? (0.16 - o2[1] + chest[1]) / -v2[1] : 9), 0.24, 0.42);
    }
    axpy3(o2, v2, -lv, c9); sub3(c9, chest, c9); cross3(v2, b2, d2); dl = len3(d2); if (dl > 0.25) scale3(d2, 1 / dl, d2); else set3(d2, 0.2, 0.98, 0);
    if (fabs(d2[1]) > 0.35 ? (d2[1] < 0) != (c9[1] < -0.38) : d2[2] > 0) scale3(d2, -1, d2);
    if (two) {      /* (the point up or hanging down, whichever way both hands reach it better; and that is not changed under way) */
      if (!S->ward.has_sword) {
        double far_[2];
        for (i = 0; i < 2; i++) { double gA[3], q[3], sgn = i ? -1 : 1, la, lb; axpy3(c9, d2, -0.30 * sgn, gA); sub3(gA, sh, q); la = len3(q); axpy3(gA, d2, sgn * W.hx0, q); q[2] += ch->torso_shoulder_w; lb = len3(q); far_[i] = fmax(la, lb); }
        S->ward.hang = v2[0] > -0.6 && far_[1] < far_[0] - 0.04; copy3(S->ward.up, d2);
      }
      if (dot3(d2, S->ward.up) < 0) scale3(d2, -1, d2);
      copy3(S->ward.up, d2); if (S->ward.hang) scale3(d2, -1, d2);
    }
    lerp3(d2, two && S->ward.hang ? hung : ahead, 0.18, d2); dl = len3(d2); scale3(d2, 1 / (dl != 0 ? dl : 1), d2);
    axpy3(v2, d2, -dot3(v2, d2), n2);
    if (two && v2[0] < -0.4) {      /* (a thrust is met further out, where the hands can be) */
      lv = cm_lerp(lv, cm_clamp((0.28 + W.thick + 0.30 * d2[0] + chest[0] - o2[0]) / -v2[0], 0.24, 0.62), cm_smooth(0.4, 0.8, -v2[0])); axpy3(o2, v2, -lv, c9); sub3(c9, chest, c9);
    }
    axpy3(c9, d2, -sl, g2); while (two && sl > 0.12) { sub3(g2, sh, t); if (!(len3(t) > 0.93 * W.ra)) break; sl -= 0.03; axpy3(c9, d2, -sl, g2); }
    dl = len3(n2); scale3(n2, 1 / (dl != 0 ? dl : 1), n2);
    g2[0] = fmax(g2[0], 0.26 + W.thick); copy3(r2, g2); r2[2] -= ch->torso_shoulder_w; dl = len3(r2); if (dl > 0.95 * W.ra) { scale3(r2, 0.95 * W.ra / dl, g2); g2[2] += ch->torso_shoulder_w; }
    if (!S->ward.has_sword) { S->ward.has_sword = 1; copy3(S->ward.p, g2); copy3(S->ward.d, d2); copy3(S->ward.n, n2); }
    else { cm_turn_to(S->ward.d, S->ward.n, d2, n2, kw2, S->ward.d, S->ward.n); lerp3(S->ward.p, g2, kw2, S->ward.p); }
    meets = x2; cm_turn_to(d1, n1, S->ward.d, S->ward.n, x2, d1, n1); lerp3(p1, S->ward.p, x2, p1);
  } else S->ward.has_sword = 0;
  if (fabs(jb[0].x) + fabs(jb[1].x) + fabs(jb[2].x) > 1e-5) for (i = 0; i < 3; i++) p1[i] += jb[i].x;
  O->on = 1; O->has_sg[0] = O->has_sg[1] = O->has_pole = 0;
#define LAID(G3) do { add3(chest, G3, g); twd(u, d1, -tws, pd); twd(u, n1, -tws, pn); prop_by(ch, kb, g, pd, pn, w); } while (0)
  if (a || wb > 0.002) {
    double x2 = wb > 0.002 ? cm_clamp(wb, 0, 1) : 0, pw[3] = { -0.2, -0.7, 0.9 };
    if (two) { within_both(&W, p1, d1, 1, 1, pg, O->sg); O->has_sg[0] = 1; O->has_sg[1] = W.jh > 0; } else { within_reach(&W, p1, fmax(ke, x2), pg, O->sg[0]); O->has_sg[0] = 1; }
    if (two && has_vw) set3(pw, vw[0] - 0.1, vw[1] - 0.4, vw[2]);      /* (with both hands on the hilt the elbows are behind the blade, seen from where the blow comes) */
    if (a) { if (a->k0 > 0) lerp3(a->pole, W.K->pole, cm_smooth(0, 0.20, a->T), O->pole); else copy3(O->pole, W.K->pole); set3(O->pole_l, O->pole[0], O->pole[1], -O->pole[2]); }
    if (wb > 0.002) { if (a) { lerp3(O->pole, pw, x2, O->pole); lerp3(O->pole_l, pw, x2, O->pole_l); } else { copy3(O->pole, pw); copy3(O->pole_l, pw); } ke = fmax(ke, x2); }
    O->has_pole = 1; O->k = S->bl.k1 = ke; copy3(S->bl.pole, O->pole); LAID(pg);
  } else if (dq < FREE) { if (dq > 0) { copy3(O->sg[0], sgs[0]); O->has_sg[0] = 1; } twd(u, p1, -tws, pg); LAID(pg); }
  else if (two) { within_both(&W, p1, d1, 1, 1, pg, O->sg); O->has_sg[0] = 1; O->has_sg[1] = W.jh > 0; LAID(pg); }
  else if (jb[0].x != 0 || jb[1].x != 0 || jb[2].x != 0 || S->ward.a.x > 1e-4 || dq < 1) { twd(u, p1, -tws, pg); LAID(pg); }
#undef LAID
  /* the scabbard, and the left hand that holds it at its mouth and goes from there to the hilt */
  add3(chest, mo, O->so); copy3(O->sd, ds); copy3(O->sn, ns); O->sk = BL->hold && dq < 1 ? cm_smooth(0, 0.18, dq) : 0; O->sj = W.jh; axpy3(O->so, ds, 0.03, O->shand);
  S->bl.has_blade = 1; copy3(S->bl.p, p1); copy3(S->bl.d, d1); copy3(S->bl.n, n1); w->meets = meets;
}
/* A blade is drawn and put away in its own time (draw_q, 0: at home, 1: in the hand, or in both): the hand goes to the hilt, the blade out of the scabbard, and its point, once it is
   free, round to the front. CM_EV_SCABBARD tells of it. */
static void drawn(cm_state *S, const blade_def *BL, int ready, const cm_character *ch, double dt) {
  double k = sqrt(ch->L / 0.92), q0, q;
  const cm_action *a = &S->action;
  int way;
  if (fabs(S->armed.x - out_of(S->draw_q)) > 1e-6) S->draw_q = S->armed.x <= 0 ? 0 : S->armed.x >= 1 ? 1 : 0.22 + 0.73 * (0.5 - sin(asin(1 - 2 * S->armed.x) / 3));      /* (something else has put it away) */
  q0 = S->draw_q;
  if (S->act == CM_ACT_SWING && a->kind == CM_SWING_DRAW) { blow_course c = course(a); q = a->T < c.w ? fmax(q0, FREE * a->T / c.w) : a->T < c.c ? FREE : cm_lerp(FREE, 1, cm_smooth(c.c, c.e, a->T)); }
  else q = cm_clamp(q0 + (ready ? dt / BL->draw : -dt / BL->away) / k, 0, 1);
  S->draw_q = q;
  for (way = 0; way < 4; way++) if (way == 0 ? q0 < AT_HILT && q >= AT_HILT : way == 1 ? q0 < FREE && q >= FREE : way == 2 ? q0 > FREE && q <= FREE : q0 > AT_HILT && q <= AT_HILT) {
    cm_event e;
    memset(&e, 0, sizeof e); e.type = CM_EV_SCABBARD; e.leg = -1; e.way = way; e.over = way; cm_event_push(S, &e);
  }
  S->armed.x = out_of(q); S->armed.v = 0; if (ready && q < 1) S->bl.fought = 2.4;
}
/* The shield against a blow: its middle goes to where the blow would pass a little before it gets there, as far as the arm lets it, and it turns to face it. */
static void warded_shield(cm_state *S, const cm_character *ch, const cm_bctx *B, double dt, const double chest[3], const double u[3], double tws, cm_prop_pose *w, const cm_action *a) {
  const cm_spring *ja = S->ward.ja;
  double x, off[3], d[3], n[3], gs[3], s1[3], r1[3], l1, l8, l7;
  set3(off, ja[0].x, ja[1].x, ja[2].x); copy3(d, w->dir); copy3(n, w->up);
  cm_spring_step(&S->ward.free_, a && !(a->T > course(a).c + 0.2) ? 0 : 1, 20, 1, dt); x = S->ward.a.x * S->ward.free_.x;      /* (not while his own arm is in the way) */
  if (x > 0.002) {
    double o2[3], v2[3], t[3], go[3], n2[3], d2[3], cur[3], l, x2 = cm_clamp(x, 0, 1), q9 = cm_decay(16, dt);
    cm_to_l(&B->fr, S->ward.at, o2); add3(S->ward.at, S->ward.dir, t); cm_to_l(&B->fr, t, t); sub3(t, o2, v2);
    axpy3(o2, v2, -0.20, t); sub3(t, chest, t); twd(u, t, -tws, go); sub3(w->body, chest, cur); sub3(go, cur, go);
    twd(u, v2, -tws, t); lerp3(n, t, 0.5, n2); l = len3(n2); scale3(n2, 1 / (l != 0 ? l : 1), n2);
    go[1] -= cm_clamp(go[1], -0.15, 0.15); go[2] -= cm_clamp(go[2], -0.05, 0.05); set3(go, cm_clamp(go[0], -0.04, 0.14), cm_clamp(go[1], -0.36, 0.24), cm_clamp(go[2], -0.24, 0.16));
    axpy3(n2, d, -0.7 * dot3(n2, d), n2); l = dot3(n2, n2); axpy3(d, n2, -dot3(d, n2) / (l != 0 ? l : 1), d2); l = len3(d2); scale3(d2, 1 / (l != 0 ? l : 1), d2); l = len3(n2); scale3(n2, 1 / (l != 0 ? l : 1), n2);
    if (!S->ward.has_shield) { S->ward.has_shield = 1; copy3(S->ward.so, go); copy3(S->ward.sd, d2); copy3(S->ward.sn, n2); }
    else { cm_turn_to(S->ward.sd, S->ward.sn, d2, n2, q9, S->ward.sd, S->ward.sn); lerp3(S->ward.so, go, q9, S->ward.so); }
    cm_turn_to(d, n, S->ward.sd, S->ward.sn, x2, d, n); axpy3(off, S->ward.so, x2, off);
  } else { S->ward.has_shield = 0; if (fabs(off[0]) + fabs(off[1]) + fabs(off[2]) < 1e-5) return; }
  add3(w->grip, off, gs); set3(s1, chest[0] - u[0] * 0.04, chest[1] - u[1] * 0.04, chest[2] + (-ch->torso_shoulder_w - u[2] * 0.04)); sub3(gs, s1, r1); l1 = len3(r1); l8 = 0.88 * (ch->arm_upper + ch->arm_lower); l7 = 0.07 * (ch->arm_upper + ch->arm_lower);
  if (l1 > l8) axpy3(s1, r1, (l8 + l7 * (1 - exp((l8 - l1) / l7))) / l1, gs);      /* (no further than the arm is long) */
  prop_by(ch, CM_PROP_SHIELD, gs, d, n, w);
}
/* A body as a blade meets it, and a blow that is on its way: see clio_motion.h */
int cm_shapes(const cm_character *ch, const cm_pose *P, int who, cm_rod *o) {
  int n = 0, i, k;
  double up[3], lt, side[3], rt, lo[3], hi[3], t1[3], t2[3], x[3];
  if (P->body != CM_BODY_BIPED) return 0;
#define ROD(A, B, R, WHAT) do { copy3(o[n].a, A); copy3(o[n].b, B); o[n].r = (R); o[n].give = -1; o[n].what = (WHAT); o[n].who = who; n++; } while (0)
  sub3(P->chest, P->base.root, up); lt = len3(up); if (lt == 0) lt = 1; scale3(P->side, 0.42 * ch->torso_shoulder_w, side); rt = ch->bulk ? fmax(0.105, 0.85 * ch->bulk->front) : 0.105;
  axpy3(P->base.root, up, 0.08 / lt, lo); axpy3(P->chest, up, -0.03 / lt, hi);
  ROD(P->head, P->head, ch->torso_head_r + 0.012, CM_ROD_HEAD);
  for (i = -1; i <= 1; i += 2) { axpy3(lo, side, 0.8 * i, t1); axpy3(hi, side, i, t2); ROD(t1, t2, rt, CM_ROD_TRUNK); }
  for (i = 0; i < 2; i++) { ROD(P->arm[i].shoulder, P->arm[i].elbow, 0.052, CM_ROD_ARM); ROD(P->arm[i].elbow, P->arm[i].hand, 0.046, CM_ROD_ARM); }
  for (i = 0; i < 2; i++) { ROD(P->base.leg[i].hip, P->base.leg[i].knee, 0.075, CM_ROD_LEG); ROD(P->base.leg[i].knee, P->base.leg[i].ankle, 0.055, CM_ROD_LEG); }
  for (k = 0; k < P->n_props; k++) {
    const cm_prop_pose *w = &P->prop[k];
    if (w->stow > 0.5) continue;
    if (blade_kind(w->kind)) ROD(w->body, w->muzzle, 0.012 + 0.025 * w->meets, CM_ROD_SWORD);      /* (put in the way of a blow it finds it, if it is only near enough) */
    if (w->kind == CM_PROP_SHIELD) { cross3(w->dir, w->up, x); for (i = -2; i <= 2; i++) { axpy3(w->o, w->dir, 0.05, t1); axpy3(t1, x, 0.083 * i, t1); axpy3(w->o, w->dir, 0.57, t2); axpy3(t2, x, 0.083 * i, t2); ROD(t1, t2, 0.045, CM_ROD_SHIELD); } }
  }
#undef ROD
  return n;
}
double cm_reach_of(const cm_character *ch, int kit) {
  const blade_def *B = kit > 0 && kit <= CM_KIT_SHOVEL && KITS[kit].n ? blade_kind(KITS[kit].props[0]) : 0;
  const swing_def *K;
  const cm_held *D;
  double p[3], d[3], n[3], l[3];
  if (!B) return 0;
  K = &B->cuts[CM_SWING_SLASH]; D = cm_thing_of(ch, KITS[kit].props[0]); cut_at(K, K->lands, p, d, n); axpy3(p, d, D->body + 0.72 * (D->len - D->body) - D->grip[0], l); l[0] += ch->torso_len * sin(K->lean[1] + 0.42 * K->deep); return sqrt(l[0] * l[0] + l[2] * l[2]);
}
double cm_coming(const cm_state *S, double at[3], double dir[3], double blade[3]) {
  const cm_action *a = &S->action;
  if (S->act != CM_ACT_SWING || !a->has_due || a->stopped || !(a->due_t > 0)) return 0;
  copy3(at, a->due_at); copy3(dir, a->due_dir); copy3(blade, a->due_blade); return a->due_t;
}
/* Where the shots come out: the ends of the barrels the last one went through, or of all of them (all). In the world, as the pose is. Returns how many (at most 8). */
int cm_muzzles(const cm_character *ch, const cm_prop_pose *w, int all, double out[8][3]) {
  const cm_held *D = cm_thing_of(ch, w->kind);
  double r[3];
  int i, n;
  if (D->n_bores < 1) { copy3(out[0], w->muzzle); return 1; }
  n = all ? D->n_bores : D->salvo > 1 ? (D->salvo < D->n_bores ? D->salvo : D->n_bores) : 1; cross3(w->dir, w->up, r);
  for (i = 0; i < n; i++) { const double *b = D->bores[all ? i : (w->bore + i) % D->n_bores]; set3(out[i], w->o[0] + (w->dir[0] * b[0] + (w->up[0] * b[1] + r[0] * b[2])), w->o[1] + (w->dir[1] * b[0] + (w->up[1] * b[1] + r[1] * b[2])), w->o[2] + (w->dir[2] * b[0] + (w->up[2] * b[1] + r[2] * b[2]))); }
  return n;
}
/* Where the weapon points. Up and down: a spring chases the aim point and recoil is added on top. Sideways: the
   upper body turns towards the point, as far as its limit allows; a point behind the body is let go. */
static double aim_from(cm_state *S, const cm_character *ch, const cm_bctx *B, const double pivot[3], double share, double dt) {
  double lim = ch->mount_has_yaw ? ch->mount_yaw : 1, want, yw;
  int round = lim >= PI;
  want = ch->mount_type == CM_MOUNT_HELD ? -0.5 * fmax(cm_smooth(0.8, 2.2, S->idle_t), cm_clamp(B->low, 0, 1)) : 0.12 * B->idle * cm_idle_noise(S->t, B->P != 0 ? B->P : 4, 6.0);
  yw = round ? S->twist.x - cm_wrap_pi(S->twist.x) : 0;
  if (B->has_aim) {
    double dx = B->aim[0] - pivot[0], dz = B->aim[2] - pivot[2], y = atan2(dz, dx), reach = 1;
    if (round) yw = S->twist.x + cm_wrap_pi(y - S->twist.x);
    else { reach = 1 - cm_smooth(lim + 0.25, lim + 0.8, fabs(y)); yw = cm_clamp(y, -lim, lim) * reach * share; }
    want = reach * atan2(B->aim[1] - pivot[1], fmax(sqrt(dx * dx + dz * dz), 0.05 * ch->L));
  }
  S->aim_up = B->has_aim ? cm_clamp(want, ch->mount_min, ch->mount_max) : 0;
  cm_spring_step(&S->aim, cm_clamp(want, ch->mount_min, ch->mount_max), ch->mount_aim_omega / B->hv, 0.9 / cm_clamp(sqrt(B->hv), 1, 1.5), dt);
  cm_spring_step(&S->twist, yw, ch->mount_aim_omega * 0.7 / B->hv, 1 / cm_clamp(sqrt(B->hv), 1, 1.45), dt);
  return S->aim.x + S->rise.x;
}

typedef struct { int on; double p[3], k, pole[3]; } hand_over;

/* Where a person looks (js/core.js, lookTick). Most of the time ahead along the way, now and then at the ground nearby or at something to
   the side; the eyes go first and the head follows part of the way. A turn is looked into before it is made. */
static void look_tick(cm_state *S, const cm_style *st, double dt, const cm_gait_params *gp, double free_, const double from[3], const double *target) {
  double life = st->life, yaw = 0, pitch = 0, ay, hy;
  int share = 1;
  if (target) {
    yaw = cm_clamp(atan2(target[2] - from[2], target[0] - from[0]), -1.35, 1.35);
    pitch = cm_clamp(atan2(target[1] - from[1], sqrt(pow(target[0] - from[0], 2) + pow(target[2] - from[2], 2))), -0.9, 0.7);
  } else if (life > 0) {
    S->look.t += dt;
    if (S->look.t >= S->look.wait) {
      double a = cm_rnd(S), b = cm_rnd(S), c = cm_rnd(S), d = cm_rnd(S), side = cm_lerp(0.55, cm_lerp(0.48, 0.30, gp->run), gp->moving);
      if (a < side) { S->look.yaw = (b < 0.5 ? -1 : 1) * cm_lerp(0.25, 1.05, fabs(2 * b - 1)) * (1 - 0.3 * gp->run); S->look.pitch = -0.12 + 0.28 * c; S->look.wait = 0.6 + 2.4 * d; }
      else if (a < side + 0.17) { S->look.yaw = 0.3 * (b - 0.5); S->look.pitch = -0.42 - 0.18 * c; S->look.wait = 0.35 + 0.6 * d; }
      else { S->look.yaw = 0.24 * (b - 0.5); S->look.pitch = -0.04 - 0.14 * c; S->look.wait = 1.2 + 2.8 * d; }
      S->look.wait *= 1 - 0.35 * S->habit[CM_HABIT_LOOK]; S->look.t = 0;
    }
    yaw = life * S->look.yaw + cm_clamp(0.55 * S->om, -0.5, 0.5) * life; pitch = life * S->look.pitch; share = 0;
  }
  yaw *= free_; pitch *= free_;
  S->look.eye[0] += (yaw - S->look.eye[0]) * cm_decay(45, dt); S->look.eye[1] += (pitch - S->look.eye[1]) * cm_decay(45, dt);
  /* the head's part of a glance: a quarter of a small one, most of a large one */
  ay = fabs(yaw); hy = share ? 0.85 * ay : 0.25 * fmin(ay, 0.17) + 0.80 * fmax(ay - 0.17, 0);
  cm_spring_step(&S->look.head[0], yaw < 0 ? -hy : hy, 8.5, 1, dt); cm_spring_step(&S->look.head[1], (share ? 0.7 : 0.6) * pitch, 8.5, 1, dt);
}
static void pos_event(cm_state *S, const cm_frame *fr, int type, const double local[3], int has_target, const double target[3], int which) {
  cm_event e;
  double d[3];
  memset(&e, 0, sizeof e); e.type = type; e.leg = -1; e.hand = which;
  cm_to_w(fr, local, e.pos);
  if (has_target) { sub3(e.pos, target, d); e.miss = len3(d); }
  cm_event_push(S, &e);
}

/* Horizontal bodies: animals, the quadruped robot, arthropods, the octopus, the spider mech. Worked out in the
   body's frame; cm_step moves the result to the world. */
static void horizontal(cm_state *S, const cm_character *ch, const cm_bctx *B, cm_pose *pose, const act_out *AC, double lean, double FL, double dt) {
  const double *root = B->root;
  double cp = cos(B->pitch + lean * 0.3), sn = sin(B->pitch + lean * 0.3), idle = B->idle, P = B->P;
  cm_action *act = &S->action;
  cm_mount_pose *mp = &pose->mount[0];
  int i;
#define LOC(dst, x, y, z) set3(dst, root[0] + (x) * cp - (y) * sn, root[1] + (x) * sn + (y) * cp, root[2] + (z))
  set3(pose->axis, cp, sn, 0); set3(pose->up, -sn, cp, 0);
  pose->n_mounts = 1; memset(mp, 0, sizeof *mp);
  if (ch->kind == CM_QUAD && ch->has_beast) {
    /* An animal's body: the spine bends in the middle (flex), the neck carries the head high at rest and low and
       forward at speed, the head turns to what it watches, the jaw is hinged, the tail is a chain. */
    const cm_gait_params *gq = &B->gp;
    double flex = B->flex, pa = B->pitch + lean * 0.3 + ch->beast_tilt, fa2 = pa - flex, nb[3], Wb, tb2, carry, na, nlen, hdp[3], ga2, gzb[3], sdb[3], gub[3], jo, hinge[3], jd[3], t[3], sdot;
    int bite = S->act == CM_ACT_BITE;
    cm_jump *Jb = &S->jump;
#define LOCB(dst, x, y) do { double a2_ = pa + ((x) < 0 ? flex : -flex), c2_ = cos(a2_), s2_ = sin(a2_); set3(dst, root[0] + (x) * c2_ - (y) * s2_, root[1] + (x) * s2_ + (y) * c2_, root[2]); } while (0)
    pose->body = CM_BODY_BEAST;
    LOCB(nb, ch->beast_half + 0.03, 0.10);
    Wb = aim_from(S, ch, B, nb, 1, dt); tb2 = S->twist.x;
    cm_spring_step(&S->jaw, AC->jaw, 60, 0.75, dt);
    carry = ch->beast_neck_up * (1 - 0.55 * gq->run - 0.3 * gq->gal) - 0.35 * AC->ext + 0.12 * idle * cm_idle_noise(S->t, P, 5.0) - 0.4 * fmax(0, FL);
    na = fa2 + carry + 0.5 * Wb; nlen = ch->beast_neck * (1 + 0.28 * AC->ext);
    set3(hdp, nb[0] + nlen * cos(na) * cos(0.6 * tb2), nb[1] + nlen * sin(na), nb[2] + nlen * cos(na) * sin(0.6 * tb2));
    ga2 = 0.35 * fa2 + 0.9 * Wb - 0.10 * (1 - AC->alert) + 0.10 * idle * cm_idle_noise(S->t, P, 6.0);
    set3(gzb, cos(ga2) * cos(tb2), sin(ga2), cos(ga2) * sin(tb2));
    if (bite && act->has_target && AC->ext > 0) {
      /* biting at something: the head goes to it as far as the neck will stretch, muzzle first */
      double tl[3], want[3], wd[3], wl, wmax = ch->beast_neck * 1.45, td2[3], tl2;
      cm_to_l(&B->fr, act->target, tl);
      axpy3(tl, gzb, -ch->beast_skull, want); sub3(want, nb, wd); wl = len3(wd); if (wl == 0) wl = 1;
      if (wl > wmax) axpy3(nb, wd, wmax / wl, want);
      lerp3(hdp, want, AC->ext, hdp);
      sub3(tl, hdp, td2); tl2 = len3(td2);
      if (tl2 > 1e-4) { scale3(td2, 1 / tl2, td2); lerp3(gzb, td2, 0.8 * AC->ext, gzb); unit3(gzb); }
    }
    set3(sdb, -sin(tb2), 0, cos(tb2));
    /* keep the head's side vector square to where it looks */
    sdot = dot3(sdb, gzb); axpy3(sdb, gzb, -sdot, sdb); unit3(sdb);
    cross3(sdb, gzb, gub);
    jo = cm_clamp(S->jaw.x, 0, 1.1);
    set3(hinge, hdp[0] + (gzb[0] * 0.02 + gub[0] * -0.035), hdp[1] + (gzb[1] * 0.02 + gub[1] * -0.035), hdp[2] + (gzb[2] * 0.02 + gub[2] * -0.035));
    set3(jd, gzb[0] * cos(jo) + gub[0] * -sin(jo), gzb[1] * cos(jo) + gub[1] * -sin(jo), gzb[2] * cos(jo) + gub[2] * -sin(jo));
    LOCB(pose->back, -ch->beast_back, 0); LOCB(pose->front, ch->beast_half, 0);
    copy3(pose->neck, nb); copy3(pose->head, hdp); copy3(pose->gaze, gzb); copy3(pose->side, sdb);
    copy3(mp->joint, hdp); copy3(mp->base, hinge); axpy3(hinge, jd, ch->beast_jaw, mp->tip); copy3(mp->dir, jd);
    pose->jaw = jo; pose->alert = AC->alert; pose->flex = flex;
    axpy3(hdp, gzb, ch->beast_skull, t);
    if (bite && !act->done && act->t >= 0.365 * act->dur) {
      cm_event e;
      double d[3];
      act->done = 1;
      memset(&e, 0, sizeof e); e.type = CM_EV_BITE; e.leg = -1;
      cm_to_w(&B->fr, t, e.pos);
      set3(e.vel, gzb[0] * cos(S->h) - gzb[2] * sin(S->h), gzb[1], gzb[0] * sin(S->h) + gzb[2] * cos(S->h));
      if (act->has_target) { sub3(e.pos, act->target, d); e.miss = len3(d); }
      cm_event_push(S, &e);
    }
    if (Jb->stage == CM_JUMP_LAND && Jb->pounce && !Jb->struck) { Jb->struck = 1; pos_event(S, &B->fr, CM_EV_POUNCE, t, 0, t, 0); }
    if (ch->has_tail) {
      /* the tail streams out at speed, goes up when the animal is roused, tucks under after a blow, and wags at rest */
      chain_ctl ctl;
      double tbase[3];
      memset(&ctl, 0, sizeof ctl);
      ctl.yaw = ch->tail_wag * idle * sin(4 * TAU * S->t / P) + 0.6 * ch->tail_wag * AC->alert * sin(19 * S->t) + ch->tail_sway * gq->moving * sin(TAU * S->phase);
      ctl.lift = ch->tail_lift * (0.45 * gq->run + 0.75 * gq->gal) + ch->tail_alert * AC->alert - 0.7 * fabs(FL);
      if (ch->tail_keep != 0) for (i = 0; i < ch->legs; i++) if (ch->leg[i].attach[0] < 0) { double *kq = ctl.keep[ctl.n_keep++]; copy3(kq, B->hip[i]); copy3(kq + 3, B->knee[i]); kq[6] = ch->tail_keep; }
      LOCB(tbase, ch->tail_at[0], ch->tail_at[1]);
      tail_step(S, ch, B, tbase, pa + flex, &ctl, dt, pose->tail_pts);
      pose->n_tail_pts = ch->tail_n + 1; copy3(pose->tail, pose->tail_pts[ch->tail_n]);
    } else LOCB(pose->tail, -ch->beast_half - 0.2, 0.05);
#undef LOCB
  } else if (ch->kind == CM_QUAD) {
    double hd[3], Wq, tq, dq[3], qs[3], qup[3], hb[3];
    pose->body = CM_BODY_QUAD;
    LOC(pose->neck, 0.40, 0.08, 0); LOC(hd, 0.60, 0.22, 0);
    Wq = (aim_from(S, ch, B, hd, 1, dt) + 0.2 * idle * cm_idle_noise(S->t, P, 5.0)) * 0.8; tq = S->twist.x;      /* the head turns on the neck */
    set3(dq, cos(Wq) * cos(tq), sin(Wq), cos(Wq) * sin(tq)); set3(qs, -sin(tq), 0, cos(tq));
    LOC(pose->back, -0.36, 0.02, 0); LOC(pose->front, 0.36, 0.02, 0); copy3(pose->head, hd); copy3(pose->gaze, dq); copy3(pose->side, qs);
    LOC(pose->tail, -0.72, 0.16 + pose->pack * 2.2, 0.09 * idle * sin(4 * TAU * S->t / P));
    /* the gun hangs under the head, fixed to it */
    cross3(qs, dq, qup);
    set3(hb, (hd[0] + dq[0] * S->kick[0].x) + qup[0] * -0.07, (hd[1] + dq[1] * S->kick[0].x) + qup[1] * -0.07, (hd[2] + dq[2] * S->kick[0].x) + qup[2] * -0.07);
    copy3(mp->joint, hd); copy3(mp->base, hb); axpy3(hb, dq, 0.34, mp->tip); copy3(mp->dir, dq); mp->flash = S->flash[0];
  } else if (ch->has_octo) {
    /* crawling: the mantle sits behind the head and wobbles after it; each arm is a curve through its leg */
    double breathe = 1 + 0.05 * sin(TAU * S->t / 1.9) - 0.2 * cm_clamp(S->jaw.x, 0, 1), piv[3], seg7 = ch->octo_arm_seg;
    int grab = S->act == CM_ACT_GRAB, k;
    pose->body = CM_BODY_OCTO;
    LOC(piv, 0.15, 0.1, 0); aim_from(S, ch, B, piv, 1, dt);
    LOC(pose->back, -0.2, 0, 0); LOC(pose->front, 0.2, 0, 0); LOC(pose->eye, 0.05, 0.17, 0);
    pose->n_arms = ch->legs;
    for (i = 0; i < ch->legs; i++) arm_curve(B->hip[i], B->knee[i], B->ankle[i], seg7, pose->arms[i]);
    if (grab) {
      /* the arm nearest the target leaves the ground and reaches for it, link by link */
      double gT[3], best = 1e9, guess[7][3], (*cur)[3], d[3];
      if (act->has_target) cm_to_l(&B->fr, act->target, gT); else LOC(gT, 0.85, 0.35, 0.2);
      if (act->arm < 0) for (i = 0; i < ch->legs; i++) { double dq; sub3(gT, B->hip[i], d); dq = len3(d); if (dq < best) { best = dq; act->arm = i; } }
      cur = pose->arms[act->arm];
      for (k = 0; k <= 6; k++) set3(guess[k], cur[k][0], cur[k][1] + 0.25 * sin(PI * k / 6), cur[k][2]);
      cm_reach_chain(guess, 6, B->hip[act->arm], gT, seg7, 0);
      for (k = 0; k <= 6; k++) lerp3(cur[k], guess[k], AC->ext, cur[k]);
      for (k = 1; k <= 6; k++) { double al2; sub3(cur[k], cur[k - 1], d); al2 = len3(d); if (al2 == 0) al2 = 1; axpy3(cur[k - 1], d, seg7 / al2, cur[k]); }     /* its links keep their length */
      if (!act->done && act->t >= 0.42 * act->dur) { act->done = 1; pos_event(S, &B->fr, CM_EV_GRAB, cur[6], act->has_target, act->target, act->arm); }
    }
    /* the mantle: carried behind the head and above the arms, and riding on them */
    pose->has_mantle = 1; LOC(pose->mantle_c, -0.18, 0.30, 0); LOC(pose->mantle_tip, -0.46, 0.38 + pose->pack * 2.5, 0.05 * idle * sin(2 * TAU * S->t / P));
    pose->mantle_r = ch->octo_mantle * breathe;
    mantle_clear(pose, ch);
    copy3(pose->dome, pose->mantle_c);
    if (AC->ink) {
      cm_event e;
      double ip[3];
      memset(&e, 0, sizeof e); e.type = CM_EV_INK; e.leg = -1;
      LOC(ip, -0.3, 0.1, 0); cm_to_w(&B->fr, ip, e.pos); set3(e.vel, -cos(S->h), 0.2, -sin(S->h));
      cm_event_push(S, &e);
    }
    copy3(pose->tail, pose->arms[0][6]);
    copy3(mp->joint, root); copy3(mp->base, root); copy3(mp->tip, pose->eye); set3(mp->dir, cp, sn, 0);
  } else if (ch->has_arthro) {
    /* A scorpion-like body: a low carapace, two clawed arms held out in front, and a tail curled up over the back.
       The claws drift towards what is being watched; one shoots out to pinch. The tail is the same chain as any
       other tail, with a rest shape that curls forward, and a strike that drags it onto a target. */
    int pinch = S->act == CM_ACT_PINCH, sting = S->act == CM_ACT_STING, has_pT = 0, cs;
    double piv[3], pT[3] = { 0, 0, 0 };
    pose->body = CM_BODY_ARTHRO;
    LOC(piv, ch->arthro_half, 0.05, 0); aim_from(S, ch, B, piv, 1, dt);
    cm_spring_step(&S->jaw, AC->jaw, 60, 0.8, dt);
    LOC(pose->back, -ch->arthro_half, 0, 0); LOC(pose->front, ch->arthro_half, 0, 0); LOC(pose->dome, 0.04, 0.05, 0);
    if (ch->arthro_has_head) LOC(pose->eye, ch->arthro_head[0], ch->arthro_head[1], 0); else LOC(pose->eye, ch->arthro_half + 0.02, 0.07, 0);
    if (ch->arthro_has_thorax) { pose->has_thorax = 1; LOC(pose->thorax[0], ch->arthro_thorax[0], ch->arthro_thorax[1], 0); LOC(pose->thorax[1], ch->arthro_thorax[2], ch->arthro_thorax[3], 0); }
    if (ch->has_claw && pinch) {
      has_pT = 1;
      if (act->has_target) cm_to_l(&B->fr, act->target, pT);
      else if (ch->claw_has_strike_at) LOC(pT, ch->claw_strike_at[0], ch->claw_strike_at[1], ch->claw_strike_at[2]);
      else LOC(pT, ch->claw_rest[0] + 0.28, ch->claw_rest[1] + 0.05, 0.12);
    }
    if (has_pT && !act->side) act->side = pT[2] - root[2] >= 0 ? 1 : -1;
    for (cs = 0; ch->has_claw && cs < 2; cs++) {
      int sg = cs == 0 ? 1 : -1, mine = has_pT && (ch->arthro_both || act->side == sg);
      cm_claw_pose *cl = &pose->claw[cs];
      double shc[3], tipT[3], open = 0.4 + 0.25 * AC->alert, rd[3], rl, hdv[3], tgt[3], pole[3], inw[3], io, fd3[3];
      LOC(shc, ch->claw_at[0], ch->claw_at[1], sg * ch->claw_at[2]);
      LOC(tipT, ch->claw_rest[0], ch->claw_rest[1] + 0.03 * idle * cm_idle_noise(S->t, P, 3 + cs), sg * ch->claw_rest[2]);
      if (B->has_aim) { tipT[1] += cm_clamp(0.3 * (B->aim[1] - tipT[1]), -0.08, 0.3); tipT[2] += cm_clamp(0.3 * (B->aim[2] - tipT[2]), -0.18, 0.18); }
      if (mine) {
        double to[3];
        copy3(to, pT); if (ch->arthro_both) to[2] = pT[2] + sg * 0.06;
        lerp3(tipT, to, AC->ext, tipT); open = (0.4 + 0.8 * cm_clamp(S->jaw.x, 0, 1)) * (1 - 0.9 * AC->shut);
      }
      /* the hand points mostly forwards, turning towards what it reaches for */
      sub3(tipT, shc, rd); rl = len3(rd); if (rl == 0) rl = 1;
      set3(hdv, 0.5 * cp + 0.5 * rd[0] / rl, 0.5 * sn + 0.5 * rd[1] / rl, 0.5 * rd[2] / rl); unit3(hdv);
      axpy3(tipT, hdv, -ch->claw_hand, tgt); if (ch->claw_has_pole) set3(pole, ch->claw_pole[0], ch->claw_pole[1], sg * ch->claw_pole[2]); else set3(pole, 0, 1, sg * 0.8);
      set3(tgt, tipT[0] - hdv[0] * ch->claw_hand, tipT[1] - hdv[1] * ch->claw_hand, tipT[2] - hdv[2] * ch->claw_hand);
      cm_ik2(shc, tgt, ch->claw_upper, ch->claw_lower, pole, cl->elbow, cl->wrist);
      copy3(cl->shoulder, shc); axpy3(cl->wrist, hdv, ch->claw_hand, cl->tip);
      set3(inw, 0, 0, -sg); io = dot3(inw, hdv); axpy3(inw, hdv, -io, inw); unit3(inw);
      axpy3(cl->wrist, hdv, 0.30 * ch->claw_hand, cl->finger_a);
      set3(fd3, hdv[0] * cos(open) + inw[0] * sin(open), hdv[1] * cos(open) + inw[1] * sin(open), hdv[2] * cos(open) + inw[2] * sin(open));
      axpy3(cl->finger_a, fd3, 0.72 * ch->claw_hand, cl->finger_b);
      cl->side = sg; cl->open = open; pose->n_claws = cs + 1;
      if (mine && !act->done && act->t >= 0.41 * act->dur) { act->done = 1; pos_event(S, &B->fr, CM_EV_PINCH, cl->tip, act->has_target, act->target, cs); }
    }
    if (ch->has_tail) {
      int n = ch->tail_n, rk;
      double tb3[3], sT[3] = { 0, 0, 0 }, rp[CM_MAX_CHAIN + 1][3], seg = ch->tail_seg, d[3];
      chain_ctl ctl;
      memset(&ctl, 0, sizeof ctl);
      LOC(tb3, ch->tail_at[0], ch->tail_at[1], 0);
      if (sting) {
        if (act->has_target) cm_to_l(&B->fr, act->target, sT);
        else if (ch->arthro_has_sting_at) LOC(sT, ch->arthro_sting_at[0], ch->arthro_sting_at[1], 0);
        else LOC(sT, ch->arthro_half + 0.42, 0.02, 0);
        if (AC->sting > 0) {
          /* a first guess that arches over the back, then links of the right length fitted to it
             (a wasp's sting curls round from below) */
          double top = ch->arthro_under ? fmin(tb3[1], sT[1]) - 0.3 * n * seg : fmax(tb3[1], sT[1]) + 0.42 * n * seg, clear_y = root[1] + 0.40;
          for (rk = 0; rk <= n; rk++) {
            double gt = (double)rk / n, g1 = 1 - gt;
            set3(rp[rk], g1 * g1 * tb3[0] + 2 * g1 * gt * (0.5 * tb3[0] + 0.5 * sT[0]) + gt * gt * sT[0], g1 * g1 * tb3[1] + 2 * g1 * gt * top + gt * gt * sT[1],
                 g1 * g1 * tb3[2] + 2 * g1 * gt * 0.5 * (tb3[2] + sT[2]) + gt * gt * sT[2]);
          }
          /* it must go over the body, not through it: links above the back are kept clear of it */
          cm_reach_chain(rp, n, tb3, sT, seg, 0.86);
          if (!ch->arthro_under) for (rk = 1; rk < n; rk++) if (rp[rk][0] < root[0] + ch->arthro_half + 0.12 && rp[rk][1] < clear_y) rp[rk][1] = clear_y;
          for (rk = 1; rk <= n; rk++) { double rl2; sub3(rp[rk], rp[rk - 1], d); rl2 = len3(d); if (rl2 == 0) rl2 = 1; axpy3(rp[rk - 1], d, seg / rl2, rp[rk]); }
          ctl.pull_pts = rp; ctl.pull_k = AC->sting;
        }
      }
      ctl.lift = -0.45 * AC->rear - 0.25 * fabs(FL); ctl.curl = -0.10 * AC->rear;
      ctl.yaw = ch->tail_wag * idle * sin(2 * TAU * S->t / P) + ch->tail_sway * B->gp.moving * sin(TAU * S->phase) + 0.4 * S->twist.x;
      tail_step(S, ch, B, tb3, B->pitch + lean * 0.3, &ctl, dt, pose->tail_pts);
      pose->n_tail_pts = n + 1; copy3(pose->tail, pose->tail_pts[n]);
      copy3(mp->joint, pose->tail_pts[n - 1]); copy3(mp->base, pose->tail_pts[n - 1]); copy3(mp->tip, pose->tail_pts[n]);
      sub3(pose->tail_pts[n], pose->tail_pts[n - 1], mp->dir); unit3(mp->dir);
      if (sting && !act->done && act->t >= 0.42 * act->dur) { act->done = 1; pos_event(S, &B->fr, CM_EV_STING, pose->tail_pts[n], act->has_target, act->target, 0); }
    } else { copy3(pose->tail, pose->back); copy3(mp->joint, root); copy3(mp->base, root); copy3(mp->tip, pose->eye); set3(mp->dir, cp, sn, 0); }
  } else {
    double tb[3], Wh, tt, dh[3], bb[3];
    pose->body = CM_BODY_SPIDER;
    LOC(tb, 0.05, 0.72, 0);
    Wh = aim_from(S, ch, B, tb, 1, dt); tt = S->twist.x;        /* the turret goes all the way round */
    set3(dh, cos(Wh) * cos(tt), sin(Wh), cos(Wh) * sin(tt));
    axpy3(tb, dh, S->kick[0].x, bb);
    LOC(pose->back, -0.5, 0.12, 0); LOC(pose->front, 0.5, 0.12, 0); LOC(pose->dome, -0.05, 0.36, 0); LOC(pose->eye, 1.0, 0.08, 0);
    copy3(mp->joint, tb); copy3(mp->base, bb); axpy3(bb, dh, 1.45, mp->tip); copy3(mp->dir, dh); mp->flash = S->flash[0];
  }
#undef LOC
}


static void point_w(const cm_frame *fr, double p[3]) { double t[3]; cm_to_w(fr, p, t); copy3(p, t); }
static void dir_w(const cm_frame *fr, double d[3]) {
  double x, z;
  if (fr->seat) { const cm_seat *q = fr->seat; double a = d[0], b = d[1], c = d[2]; set3(d, q->ax[0] * a + q->up[0] * b + q->sv[0] * c, q->ax[1] * a + q->up[1] * b + q->sv[1] * c, q->ax[2] * a + q->up[2] * b + q->sv[2] * c); }
  x = d[0] * fr->hc - d[2] * fr->hs; z = d[0] * fr->hs + d[2] * fr->hc; d[0] = x; d[2] = z;
}

typedef struct { const cm_frame *fr; const double *fixed; int roll; double c[3], ax[3], cs, sn; } xform;
static void x_dir(const xform *x, double d[3]) {
  if (x->roll) { double dp = dot3(x->ax, d) * (1 - x->cs), r[3]; cross3(x->ax, d, r); set3(d, d[0] * x->cs + r[0] * x->sn + x->ax[0] * dp, d[1] * x->cs + r[1] * x->sn + x->ax[1] * dp, d[2] * x->cs + r[2] * x->sn + x->ax[2] * dp); }
  else if (x->fixed) { double dx = d[0] * x->fixed[3] - d[2] * x->fixed[4], dz = d[0] * x->fixed[4] + d[2] * x->fixed[3]; d[0] = dx; d[2] = dz; }
  else dir_w(x->fr, d);
}
static void x_pt(const xform *x, double p[3]) {
  if (x->roll) { double v[3]; sub3(p, x->c, v); x_dir(x, v); add3(x->c, v, p); }
  else if (x->fixed) { double px = p[0] - x->fixed[0], pz = p[2]; set3(p, x->fixed[1] + px * x->fixed[3] - pz * x->fixed[4], p[1], x->fixed[2] + px * x->fixed[4] + pz * x->fixed[3]); }
  else point_w(x->fr, p);
}
/* every point and direction of a horizontal body's pose, rolled about its long axis or moved to the world */
static void x_pose(const xform *x, cm_pose *pose, int legs) {
  int k, j;
  x_dir(x, pose->axis); x_dir(x, pose->up); x_pt(x, pose->back); x_pt(x, pose->front); x_pt(x, pose->tail);
  if (pose->body == CM_BODY_BEAST || pose->body == CM_BODY_QUAD) { x_pt(x, pose->neck); x_pt(x, pose->head); x_dir(x, pose->gaze); x_dir(x, pose->side); }
  else { x_pt(x, pose->dome); x_pt(x, pose->eye); }
  x_pt(x, pose->mount[0].joint); x_pt(x, pose->mount[0].base); x_pt(x, pose->mount[0].tip); x_dir(x, pose->mount[0].dir);
  for (k = 0; k < pose->n_tail_pts; k++) x_pt(x, pose->tail_pts[k]);
  for (k = 0; k < pose->n_claws; k++) {
    cm_claw_pose *cl = &pose->claw[k];
    x_pt(x, cl->shoulder); x_pt(x, cl->elbow); x_pt(x, cl->wrist); x_pt(x, cl->tip); x_pt(x, cl->finger_a); x_pt(x, cl->finger_b);
  }
  if (pose->has_thorax) { x_pt(x, pose->thorax[0]); x_pt(x, pose->thorax[1]); }
  for (k = 0; k < pose->n_arms; k++) for (j = 0; j < 7; j++) x_pt(x, pose->arms[k][j]);
  if (pose->has_mantle) { x_pt(x, pose->mantle_c); x_pt(x, pose->mantle_tip); }
  for (k = 0; k < pose->n_wings; k++) { cm_wing_pose *w = &pose->wing[k]; x_pt(x, w->root); x_pt(x, w->mid); x_pt(x, w->tip); x_dir(x, w->t1); x_dir(x, w->t2); }
  if (legs) {
    x_pt(x, pose->base.root);
    for (k = 0; k < pose->base.legs; k++) { cm_leg_pose *l = &pose->base.leg[k]; x_pt(x, l->hip); x_pt(x, l->knee); x_pt(x, l->ankle); x_pt(x, l->ball); if (l->has_foot) { x_pt(x, l->heel); x_pt(x, l->toe); } }
  }
}

/* The upper body, weapons and actions, on legs that are already worked out. On the ground the legs in pose->base are
   in the world already; flying (wing_a, wing_a2: the wings' stroke), they are in the body's frame and are rolled and moved
   with the rest. */
/* a hand with nothing in it: where the elbow (eb) and the hand (fr_) are, from where the shoulder is */
typedef struct { const cm_state *S; const cm_character *ch; const cm_style *st; const cm_bctx *B; double lean, FL, cr; } arm_ctx;
static void free_arm(const arm_ctx *F, int s, const double sh[3], double eb[3], double fr_[3]) {
  const cm_state *S = F->S; const cm_character *ch = F->ch; const cm_style *st = F->st; const cm_bctx *Bp = F->B; const cm_gait_params *gp = &Bp->gp; const cm_manner *W0 = &S->manner; const double *hb = S->habit, *vn = S->vary_now;
  double lean = F->lean, FL = F->FL, cr = F->cr, th, el, ao = 0, ai = 0;
  int side = s == 0 ? 1 : -1;
  /* nothing in the hand: the arm swings against the leg on its own side */
  th = -st->arm * (0.42 + 0.45 * gp->run) * gp->moving * S->leg[s].fwd + lean * 0.3 + 0.9 * S->air_b - 0.6 * Bp->prep - 0.6 * FL * S->flinch_dir;
  el = 0.22 + 1.25 * gp->run + 0.35 * fmax(0, th) + 0.3 * S->crouch + 0.4 * S->air_b + 0.6 * fabs(FL);
  if (Bp->human) {
    /* a person's arms: further back than forward, the elbow more bent behind; going forward the hand comes in, going back the elbow goes out */
    double ca2 = side > 0 ? cr : -cr, w1 = gp->moving, amp = st->arm * W0->arm * (1 + 0.18 * hb[CM_HABIT_ARM] + 0.12 * side * hb[CM_HABIT_ARM_SIDE] + 0.16 * vn[s + 2]);
    th = w1 * (amp * cm_lerp(0.40, 0.86, gp->run) * ca2 - cm_lerp(0.06, 0.17, gp->run)) + lean * cm_lerp(0.3, 1, gp->run) + 0.9 * S->air_b - 0.6 * Bp->prep - 0.6 * FL * S->flinch_dir
      + 0.035 * Bp->idle * cm_idle_noise(S->t, Bp->P, 7 + 2 * s);
    el = cm_lerp(0.24 + w1 * (0.12 + 0.13 * ca2), 1.62 - 0.33 * ca2, gp->run) + (0.14 * hb[CM_HABIT_ELBOW] + 0.10 * side * hb[CM_HABIT_ELBOW_SIDE] + 0.12 * vn[4]) * (0.4 + 0.6 * gp->run)
      + 0.3 * S->crouch + 0.4 * S->air_b + 0.6 * fabs(FL) + 0.04 * Bp->idle * cm_idle_noise(S->t, Bp->P, 8 + 2 * s) + W0->elbow;
    ao = cm_lerp(0.13 + 0.04 * ca2 * w1, 0.31 - 0.12 * ca2, gp->run) + 0.06 * hb[CM_HABIT_OUT] + W0->out; ai = cm_lerp(0.02 + 0.10 * ca2 * w1, 0.44 + 0.36 * ca2, gp->run);
  }
  set3(eb, sh[0] + sin(th) * cos(ao) * ch->arm_upper, sh[1] - cos(th) * cos(ao) * ch->arm_upper, sh[2] + side * (Bp->human ? sin(ao) * ch->arm_upper : 0.03));
  set3(fr_, eb[0] + sin(th + el) * cos(ai) * ch->arm_lower, eb[1] - cos(th + el) * cos(ai) * ch->arm_lower, eb[2] - side * sin(ai) * ch->arm_lower);
  {
    /* a hand that hangs beside the hip stays outside it, however the body leans over it (the thigh goes out to the side in a side step) */
    double hz2 = Bp->hip[s][2], kz2 = 0.5 * (Bp->hip[s][2] + Bp->knee[s][2]), zh = side > 0 ? fmax(hz2, kz2) : fmin(hz2, kz2);
    double zo = zh + side * (2 * (ch->thick != 0 ? ch->thick : 0.06) + 0.03), wo = 1 - cm_smooth(Bp->hip[s][1] + 0.05, Bp->hip[s][1] + 0.30, fr_[1]);
    if (side * (zo - fr_[2]) > 0) fr_[2] += wo * (zo - fr_[2]);
    if (side * (zo - 0.02 * side - eb[2]) > 0) eb[2] += wo * (zo - 0.02 * side - eb[2]);
  }
}
static int body_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, const cm_bctx *Bp, cm_pose *pose, int flying, double wing_a, double wing_a2) {
  cm_bctx B = *Bp;
  act_out AC;
  const double *root;
  double lean, FL, bank, sway0, u[3], f[3], zax[3], br;
  const cm_bulk *SH = 0;      /* how a gun for the shoulder is held: at SH->at[sk] */
  int sk = -1;
  int biped = ch->kind == CM_BIPED, kit_want, busy, ready, i;
  const blade_def *BL;

  root = B.root;
  /* kits: the weapons are put away before changing to another set, then the new ones come up */
  kit_want = ch->mount_type == CM_MOUNT_HELD ? (kit_fits(ch, inp->kit) ? inp->kit : S->kit) : CM_KIT_NONE;
  if (biped) act_tick(S, ch, inp, st, dt, &B, &AC);
  else if (ch->has_beast) beast_tick(S, ch, inp, dt, &AC);
  else if (ch->has_arthro) arthro_tick(S, ch, inp, dt, &AC);
  else if (ch->has_octo) octo_tick(S, inp, dt, &AC);
  else memset(&AC, 0, sizeof AC);
  /* hands that are busy with a load or a fight cannot hold weapons: those are put away first */
  busy = S->carry || S->guard.x > 0.05 || (biped && inp->guard);
  ready = (inp->armed || ch->mount_civil) && kit_want == S->kit && !busy;
  if (ch->mount_type == CM_MOUNT_HELD && kit_want != S->kit && (blade_of(S) && S->armed.x > 0 ? S->draw_q <= 0 : S->armed.x < 0.04)) { S->kit = kit_want; if (blade_of(S)) S->draw_q = S->armed.x = S->armed.v = 0; full_ammo(S, ch); S->gun = 0; S->bore[0] = S->bore[1] = S->shot[0] = S->shot[1] = 0; }
  if (!ready && S->act == CM_ACT_RELOAD) S->act = CM_ACT_NONE;
  if (inp->reload) cm_start_reload(S, ch, 1);
  fire_control(S, ch, inp, st, dt);
  cm_spring_step(&S->brace, S->stun > 0 ? S->brace_h : 0, 60 / B.Tn, 1, dt);
  br = cm_clamp(S->brace.x, 0, 1);
  cm_spring_step(&S->lean, (B.lean_base + AC.lean) * (biped ? 1 : 0.45), 38 / B.Tn, 0.8, dt);
  {      /* (1: a rifle) */
    double LW = S->load.on && st->weight > 0 && S->kit && KITS[S->kit].n ? st->weight : 0;
    if (S->act == CM_ACT_SWING && S->action.has_target && !B.has_aim) { B.has_aim = 1; cm_to_l(&B.fr, S->action.target, B.aim); }
    B.hv = LW > 0 ? cm_lerp(1, sqrt((0.6 + swinging(ch, S, 0, KITS[S->kit].props[0])) / 1.1), LW) : 1; B.low = inp->low;
  }
  BL = biped ? blade_of(S) : 0;
  if (BL) drawn(S, BL, ready, ch, dt); else cm_spring_step(&S->armed, ready ? 1 : 0, 14 / cm_clamp(B.hv, 0.8, 1.8), 1, dt);
  cm_spring_step(&S->flinch, 0, 27 / B.Tn, 0.5, dt);
  if (S->kit && biped && KITS[S->kit].n) { sk = hold_of(S, ch, KITS[S->kit].props[0], &SH); if (sk >= 0 && !SH->at[sk].rest) sk = -1; }
  cm_spring_step(&S->back, sk >= 0 || (S->kit && KITS[S->kit].both) ? -0.4 * S->aim_up * S->armed.x : 0, 24 / B.Tn, 1, dt);      /* (the back takes a part of aiming high or low, so that the neck does not have to) */
  lean = S->lean.x + 0.55 * br + (S->recoil.on ? S->recoil.l.x : 0) + S->back.x; FL = cm_clamp(S->flinch.x, -0.3, 1.2); bank = B.bank; sway0 = B.sway0;      /* a hard landing folds the body forward over the knees */
  set3(u, sin(lean), cos(lean), 0); set3(f, cos(lean), -sin(lean), 0); set3(zax, 0, 0, 1);
  pose->lean = lean; pose->pack = cm_clamp(S->pack.x, -0.06 * ch->L, 0.06 * ch->L);

  if (!biped && ch->kind != CM_MECH) {
    xform x;
    horizontal(S, ch, &B, pose, &AC, lean, FL, dt);
    /* on the ground the wings are folded along the body */
    if (ch->has_fly) { wing_pose(ch, root, flying ? B.fly_ax : pose->axis, flying ? B.fly_up : pose->up, flying ? wing_a : 0, flying ? wing_a2 : 0, flying ? 0 : 1, pose->wing); pose->n_wings = 2; }
    memset(&x, 0, sizeof x); x.fr = &B.fr;
    if (flying) {
      /* the whole body banks: it is rolled about its long axis */
      x.roll = 1; copy3(x.c, root); copy3(x.ax, B.fly_ax); x.cs = cos(S->bank.x); x.sn = sin(S->bank.x);
      copy3(pose->base.root, root); pose->flying = 1;
      x_pose(&x, pose, 1);
      x.roll = 0;
    }
    x_pose(&x, pose, flying);
    return 0;
  }
  pose->body = biped ? CM_BODY_BIPED : CM_BODY_MECH;
  if (ch->kind == CM_MECH) {
    double pc[3], piv[3], Wm, tm, dm[3], d0[3];
    int g;
    set3(pc, root[0] + u[0] * ch->pod_h, root[1] + u[1] * ch->pod_h, root[2] + u[2] * ch->pod_h);
    pc[2] += bank * ch->pod_h;
    set3(piv, pc[0] + 0.1, pc[1] + -0.3, pc[2] + 0);
    Wm = aim_from(S, ch, &B, piv, 1, dt); tm = S->twist.x;        /* the hull turns on the hips */
    set3(d0, cos(Wm), sin(Wm), 0); twd(u, d0, tm, dm);
    copy3(pose->chest, pc); copy3(pose->u, u); twd(u, f, tm, pose->f); twd(u, zax, tm, pose->side);
    pose->n_mounts = 2;
    for (g = 0; g < 2; g++) {
      int sd = g == 0 ? 1 : -1;
      cm_mount_pose *mp = &pose->mount[g];
      double v[3], t[3], b[3];
      set3(v, 0.1 * f[0] - 0.3 * u[0], 0.1 * f[1] - 0.3 * u[1], sd * ch->pod_gun_z);
      twd(u, v, tm, t); add3(pc, t, mp->joint);
      set3(b, mp->joint[0] + dm[0] * S->kick[g].x, mp->joint[1] + dm[1] * S->kick[g].x, mp->joint[2] + dm[2] * S->kick[g].x);
      set3(mp->base, b[0] + dm[0] * -0.35, b[1] + dm[1] * -0.35, b[2] + dm[2] * -0.35);
      set3(mp->tip, b[0] + dm[0] * ch->pod_gun_len, b[1] + dm[1] * ch->pod_gun_len, b[2] + dm[2] * ch->pod_gun_len);
      copy3(mp->dir, dm); mp->flash = S->flash[g]; mp->side = sd;
      point_w(&B.fr, mp->joint); point_w(&B.fr, mp->base); point_w(&B.fr, mp->tip); dir_w(&B.fr, mp->dir);
    }
    point_w(&B.fr, pose->chest); dir_w(&B.fr, pose->u); dir_w(&B.fr, pose->f); dir_w(&B.fr, pose->side);
    return 0;
  }

  {
    const cm_gait_params *gp = &B.gp;
    const kit_def *kit = held_kit(S, ch);
    cm_action *act = &S->action;
    double e = S->armed.x, breath, chest[3], hl, hr_, head[3], piv[3], W, tws, bt = 0, tg = 0, cr = 0, eh, hyw, hpt, eyw, ept, *hb = S->habit, *vn = S->vary_now, rs = -1, q = 0, eP[2], eH[2], tk = 0, tk0, up, hy, wq = 0, away = 0, wk = 0, L1 = 1, ck, su, sf, give[2][3], cg_d[3], cg_r[3], nape[3], gA, swing, gz, fa[3], fal, g0[3];
    const cm_held *P0 = kit && kit->n > 0 ? cm_thing_of(ch, kit->props[0]) : 0;
    const cm_bulk *HB = 0;
    int bh = -1;
    double *hold[2] = { 0, 0 }, hp[3], pulled[3], nearer[3], rk_l[3] = { 0, 0, 0 };
    cm_action *rk;
    int an, np = 0, in_hand, s, ih;
    blade_out BW;      /* what a blade asks of the arms, and its scabbard */
    cm_prop_pose *props = pose->prop;
    hand_over HO[2];
    cm_arm_pose *arms = pose->arm;
    const cm_manner *W0 = &S->manner;
    int LD = S->load.on && st->weight > 0, HD = 0;
    const int RC = S->recoil.on, both = kit && kit->both;
    double roll = (LD ? S->load.side : 0) - AC.side, ty;
    cm_tool_hold TL;
    arm_ctx FA;
    int has_tl = 0;

    memset(&BW, 0, sizeof BW);
    breath = 0.007 * ch->L * B.idle * sin(TAU * S->t / B.P);
    set3(chest, root[0] + u[0] * ch->torso_len, root[1] + u[1] * ch->torso_len + breath, root[2] - W0->chest * sway0 + bank * ch->torso_len + roll * ch->torso_len);
    hl = lean * 0.35 + 0.5 * FL * S->flinch_dir + (RC ? S->recoil.n.x - 0.35 * S->recoil.l.x : 0);
    hr_ = ch->torso_neck + ch->torso_head_r * 0.7;
    set3(head, chest[0] + sin(hl) * hr_, chest[1] + cos(hl) * hr_, chest[2] + bank * hr_ + 0.3 * roll * hr_);
    /* (from where the line of fire starts: in the shoulder, before the eye, or at the breast) */
    hy = -0.11; up = cm_smooth(0, 0.9, S->aim_k); nape_of(ch, nape);
    if (sk >= 0) hy = cm_lerp(SH->at[sk].low, SH->at[sk].y, up) - SH->at[sk].butt; else if (both) hy = cm_lerp(0.12, nape[1] + 0.98 * nape[2] + face_of(ch)[1] - 0.012 - cm_thing_of(ch, CM_PROP_PISTOL)->eye, up);
    set3(piv, chest[0] + (u[0] * hy + f[0] * 0.10), chest[1] + (u[1] * hy + f[1] * 0.10), chest[2] + (u[2] * hy + f[2] * 0.10));
    W = aim_from(S, ch, &B, piv, cm_lerp(0.5, 1, e), dt) + st->bounce * 0.012 * gp->moving * sin(2 * TAU * S->phase) + 0.25 * FL;
    /* the turn of everything above the hips: sideways aim plus whatever the action adds */
    tws = S->twist.x + AC.tw + (RC ? S->recoil.t.x : 0);
    /* a person on the move: the shoulders turn against the hips, with the arms (tg: positive, to the right). A weapon being aimed, or anything held in both
       hands, keeps them still. cr: the right arm's place in its swing (1: forward) */
    eh = kit && kit->n > 0 ? (kit->civil ? 0.3 : 1) * e : 0;
    S->aim_k += ((B.has_aim || (inp->fire && kit && !kit->melee) ? 1 : 0) - S->aim_k) * cm_decay(12, dt);
    if (B.human) {
      cr = cos(TAU * (B.psi - cm_lerp(0.50, 0.38, gp->run))) * B.dx;
      tg = -cm_lerp(0.085, 0.26, gp->run) * W0->twist * (LD ? 1 - 0.25 * fmin(S->load.q, 1) : 1) * gp->moving * (1 + 0.2 * hb[CM_HABIT_TURN] + 0.2 * vn[5]) * (1 - eh * cm_lerp(0.7, 1, S->aim_k)) * (1 - 0.8 * (S->carry ? 1 : 0)) * (1 - S->guard.x) * cr;
      if (kit && kit->n > 0 && kit->props[0] == CM_PROP_TROLLEY) tg = 0;      /* its wheels are on the ground */
      tws += tg;
    }
    /* a gun held across a thick chest points ahead when the body is turned the other way (cm_bulk_fit); and as it is held to the right, a little less than that */
    if (kit && kit->n > 0) bh = hold_of(S, ch, kit->props[0], &HB);
    if (bh < 0) HB = 0;
    if (kit && kit->n > 0 && !kit->melee && (sk >= 0 || S->aim_k > 0.001)) {
      double bx = bh >= 0 ? HB->at[bh].x : 0, bz = bh >= 0 ? HB->at[bh].z : 0, by = bh >= 0 ? HB->at[bh].yaw : 0, tt = S->twist.x, sideways = bh >= 0 ? bx * sin(by) + bz * cos(by) : 0;
      double far = B.has_aim ? sqrt(pow(B.aim[0] - chest[0], 2) + pow(B.aim[2] - chest[2], 2)) : 20, off = atan2(sideways, fmax(far, 0.6));
      bt = by - off;
      /* (the back is not upright: turned about it, the muzzle also goes a little up or down and round) */
      for (i = 0; i < 3; i++) { double d0[3], dv[3]; set3(d0, cos(W + wq) * cos(by), sin(W + wq), -cos(W + wq) * sin(by)); twd(u, d0, tt + bt, dv); bt -= cm_wrap_pi(atan2(dv[2], dv[0]) + off - tt); wq += W - asin(cm_clamp(dv[1], -1, 1)); }
      bt *= (sk >= 0 ? cm_lerp(0.4, 1, S->aim_k) : S->aim_k) * e; wq *= S->aim_k * e; tws += bt;
    }

    /* the action in progress: rs is how far through the reload of gun act->gun we are, q how far through any other */
    if (S->act == CM_ACT_RELOAD && act->n && kit) {      /* round by round; away: how far the reload has taken the gun out of the aim */
      double lq;
      L1 = sqrt(ch->L / 0.92); act->t += dt; rs = fmin(act->t / act->dur, 1); lq = (act->t / L1 - LOAD_GO) / P0->each;
      if (act->k < act->n && !act->cut && lq >= act->k + LOAD_IN) { act->k++; S->ammo[0]++; S->kick[0].v += 0.35; simple_event(S, CM_EV_LOADED, 0); }
      away = cm_smooth(0, LOAD_GO * L1, act->t) * (1 - cm_smooth(act->end, act->dur, act->t));
      if (act->t >= act->dur) { if (act->empty && act->k > 0) S->cool = 1 / (P0->rate > 0 ? P0->rate : kit->rate); S->act = CM_ACT_NONE; rs = -1; away = 0; }      /* (the first round has to be brought up out of the tube) */
    } else if (S->act == CM_ACT_RELOAD && kit) {
      const cm_held *AD = cm_thing_of(ch, kit->props[act->gun]);
      act->t += dt; rs = act->t / act->dur;
      if (!act->done && rs >= AD->seat) { act->done = 1; S->ammo[act->gun] = AD->rounds; S->kick[act->gun].v += 0.6; simple_event(S, CM_EV_LOADED, act->gun); }
      if (rs >= 1) {
        act->queue[0] = act->queue[1]; act->n_queue--;
        if (act->n_queue > 0) { act->gun = act->queue[0]; act->t = 0; act->done = 0; act->dur = cm_thing_of(ch, kit->props[act->gun])->reload * sqrt(ch->L / 0.92); rs = 0; }
        else { S->act = CM_ACT_NONE; rs = -1; }
      }
      if (rs >= 0) away = cm_smooth(0, 0.12, rs) * (1 - cm_smooth(0.84, 1, rs));
    }
    an = S->act;
    q = an ? fmin(act->t / act->dur, 1) : 0;

    /* eP: how far each prop is out of its holster; eH: how much each hand is on its weapon.
       A throw takes the right hand away: the rifle is left to the other hand, a pistol goes back in its holster. */
    eP[0] = eP[1] = eH[0] = eH[1] = e;
    if (BL) eH[0] = cm_smooth(0, AT_HILT, S->draw_q);
    if (BL && BL->two) eH[1] = S->draw_q < 1 ? 0 : 1;
    if (an == CM_ACT_THROW) { tk = cm_smooth(0, 0.16, q) * (1 - cm_smooth(0.82, 1, q)); eH[0] = e * (1 - tk); if (kit && kit->props[0] == CM_PROP_PISTOL) eP[0] = eH[0]; }
    tk0 = tk; if (both) eH[1] = cm_smooth(0.45, 1, eP[0]);      /* the other hand meets it on its way up */

    /* what is in the hands is behind when they move off, and goes on when they stop */
    if (LD && kit && kit->n && S->mode == CM_MODE_GROUND) { double wc[3]; cm_to_w(&B.fr, chest, wc); hold_on(S, ch, st, dt, wc, S->h + S->twist.x, cm_heft(ch, S, 0, kit->props[0]), kit->civil ? 0 : S->aim_k); HD = 1; }
    /* a fore-end is worked between shots: back, which throws the empty case out, and forward again */
    if (P0 && P0->pump > 0 && S->cool > 0 && an != CM_ACT_RELOAD && e > 0.5) {
      double pT = 1 / (P0->rate > 0 ? P0->rate : kit->rate), pt = pT - S->cool, pk = fmin(1, pT / 0.50);
      wk = pumped(pt, pT);
      for (i = 0; i < 2; i++) { double at = (i ? PUMP_HOME : PUMP_BACK) * pk; if (pt >= at && pt - dt < at) { cm_event ev; memset(&ev, 0, sizeof ev); ev.type = CM_EV_PUMP; ev.leg = -1; ev.way = i; ev.over = i; if (!i) { ev.kind = S->spent; S->spent = 0; } cm_event_push(S, &ev); } }
    }
    up *= 1 - (sk >= 0 && an && act->n ? 0.75 * away : 0.35 * away);
    FA.S = S; FA.ch = ch; FA.st = st; FA.B = &B; FA.lean = lean; FA.FL = FL; FA.cr = cr;
    if (kit && cm_kit_tool(S->kit) >= 0) {
      /* a tool in the hand or at work (clio_motion_tools.c): that is laid where his shoulders are in the end, and turned back here by as much as everything will be turned further below */
      cm_tool_body X; cm_prop_pose stowed; place_t p; double t0[3], t1[3], eb0[3], fr0[3]; int kind = kit->props[0];
      memset(&X, 0, sizeof X); copy3(X.chest, chest); copy3(X.u, u); twd(u, f, tws, X.f); twd(u, zax, tws, X.side); X.over = inp->stance == CM_STANCE_SHOULDER;
      for (i = 0; i < 2; i++) { set3(t0, 0, 0, i ? -ch->torso_shoulder_w : ch->torso_shoulder_w); twd(u, t0, tws, t1); set3(X.sh[i], chest[0] + u[0] * -0.04 + t1[0], chest[1] + u[1] * -0.04 + t1[1], chest[2] + u[2] * -0.04 + t1[2]); }
      set3(t0, chest[0] + u[0] * -0.04, chest[1] + u[1] * -0.04, chest[2] + u[2] * -0.04 + ch->torso_shoulder_w); free_arm(&FA, 0, t0, eb0, fr0); twp(u, fr0, chest, tws, X.free_);
      p = stow_place(kind, 0, root, u, f, chest[2]); prop_turned(ch, kind, p.o, p.th, p.z, p.yaw, 0, p.roll, &stowed);
      cm_tool_held(S, ch, &X, &B, &stowed, eP[0], dt, &TL); has_tl = 1; turn_prop(&TL.w, u, chest, -tws); TL.w.stow = 1 - eP[0]; eH[1] = TL.two * eP[0]; props[np++] = TL.w;
    } else if (kit) for (i = 0; i < kit->n; i++) {
      int kind = kit->props[i];
      double rel = an == CM_ACT_RELOAD && act->gun == i ? rs : -1, Wi = W + wq, slide = 0;
      place_t place;
      cm_prop_pose *w = &props[np];
      if ((kind == CM_PROP_RIFLE || kind == CM_PROP_SHOTGUN || kind == CM_PROP_LAUNCHER) && rel >= 0) Wi = act->n ? cm_lerp(Wi, -0.12, 0.85 * away) : Wi - 0.32 * away;     /* muzzle dips while the hand is away */
      if (wk != 0) Wi -= 0.02 * wk;
      if (kind == CM_PROP_RIFLE || kind == CM_PROP_SHOTGUN || kind == CM_PROP_LAUNCHER) Wi -= 0.45 * tk;
      if ((kind == CM_PROP_CHAINGUN || kind == CM_PROP_SIDEGUN || kind == CM_PROP_FLAMER) && rel >= 0) Wi -= 0.5 * cm_smooth(0, 0.15, rel) * (1 - cm_smooth(0.8, 1, rel));      /* a new belt: the muzzle goes down while it is fed in */
      if (HD && kind != CM_PROP_TROLLEY && kind != CM_PROP_CASE) Wi += within(S->load.r[0], 0.12);
      place = ready_place(kind, i, chest, u, f, Wi, S->kick[i].x, ch, both, HB, up, an && act->n ? LOAD_TILT * away : 0);
      if (HD && kind != CM_PROP_TROLLEY) {
        place.o[0] += fmax(within(S->load.o[0], 0.07), ch->bulk ? -0.01 : -0.05); place.o[1] += within(S->load.o[1], 0.09); place.z += within(S->load.o[2], 0.07);
        if (kind != CM_PROP_CASE) place.yaw -= within(S->load.r[1], 0.12);
      }
      if (RC && S->recoil.t.x != 0) place.yaw += 0.75 * S->recoil.t.x * e;      /* (the shoulders are turned; what he aims stays on what he aims at, or nearly) */
      if (kind == CM_PROP_CASE || kind == CM_PROP_TROLLEY) place.z = fmax(fmax(place.z, B.hip[0][2] + 2 * ch->thick + 0.05), ch->bulk ? chest[2] + ch->bulk->side : -1);      /* what hangs from the hand hangs outside the hip, however the body leans */
      if (both && rel >= 0) {      /* brought near, the muzzle up, while the other hand is away */
        place_t nr;
        nr.o[0] = chest[0] + 0.30 * f[0] - 0.03 * u[0]; nr.o[1] = chest[1] + 0.30 * f[1] - 0.03 * u[1]; nr.th = Wi + 0.45; nr.z = chest[2] + 0.06; nr.yaw = nr.roll = 0;
        place = mix_place(place, nr, cm_smooth(0, 0.14, rel) * (1 - cm_smooth(0.82, 1, rel)));
      } else if (kind == CM_PROP_PISTOL && rel >= 0) {
        /* one-handed: the pistol comes down to the belt, the magazine drops into the holder and a fresh one is pushed home */
        place = mix_place(place, belt_place(i, root, u, f), cm_smooth(0, 0.3, rel) * (1 - cm_smooth(0.66, 1, rel)));
        slide = 0.10 * (cm_smooth(0.30, 0.42, rel) - cm_smooth(0.48, 0.60, rel));
      }
      if (kind == CM_PROP_CASE) {
        /* it swings a little with the arm that holds it, against the leg on that side */
        double cs = -0.09 * st->arm * gp->moving * S->leg[0].fwd;
        place.o[0] = place.o[0] + cs; place.o[1] = place.o[1] + 0.8 * cs * cs; place.th = 0.5 * cs;
      }
      if (kind == CM_PROP_TROLLEY) {
        /* the hand stays where it is; the axle is put on the ground behind, wherever the ground is there */
        const cm_held *PT = cm_thing_of(ch, CM_PROP_TROLLEY);
        double hx = place.o[0] + PT->len * cos(place.th), hy = place.o[1] + PT->len * sin(place.th);
        int pass;
        for (pass = 0; pass < 2; pass++) {                    /* twice: where the axle comes to rest depends on how high the ground is there */
          double gw = cm_ter(&B.fr, place.o[0], place.z);
          if (gw > hy - 1.3 * PT->len) {
            double tt = asin(cm_clamp((hy - gw - PT->wheel) / PT->len, 0.12, 0.97));
            place.o[0] = hx - PT->len * cos(tt); place.o[1] = hy - PT->len * sin(tt); place.th = tt;
          }
        }
      }
      if (kind == CM_PROP_SHIELD) {
        /* blocking brings the shield up and across in front of the face and chest; a blow with the sword makes it move aside */
        double bk2 = cm_clamp(S->block.x, 0, 1), rm[3] = { 0, 0, 0 };
        if (an == CM_ACT_SWING) {
          const swing_def *K6 = cut_of(act);
          double c6 = course(act).c, r0[3], room[3], lw = K6->has_low && act->tip < 0 ? fmin(1, -act->tip / 0.7) : 0;
          if (lw > 0) lerp3(K6->room, K6->low, lw, room); else copy3(room, K6->room);
          scale3(act->rm, 1 - cm_smooth(0, 0.8 * K6->wind, act->T), r0); lerp3(r0, room, cm_smooth(K6->room[3], K6->room[4], act->T), rm); scale3(rm, 1 - cm_smooth(c6 + 0.12, c6 + K6->back, act->T), rm); copy3(S->bl.rm, rm);
        }
        place.o[0] = place.o[0] + f[0] * (0.08 * bk2 + rm[0]) + u[0] * (0.20 * bk2 + rm[1]); place.o[1] = place.o[1] + f[1] * (0.08 * bk2 + rm[0]) + u[1] * (0.20 * bk2 + rm[1]);
        place.z = cm_lerp(place.z, chest[2] - 0.04, bk2) + rm[2];
      }
      if (!blade_kind(kind)) place = mix_place(stow_place(kind, i, root, u, f, chest[2]), place, eP[i]);
      prop_turned(ch, kind, place.o, place.th, place.z, place.yaw, bh >= 0 && i == 0 ? HB->at[bh].fore : 0, place.roll, w);
      if (blade_kind(kind)) swung_blade(S, ch, inp, &B, dt, root, chest, u, f, tws, HD, w, an == CM_ACT_SWING ? act : 0, &BW);
      if (kind == CM_PROP_SHIELD) warded_shield(S, ch, &B, dt, chest, u, tws, w, an == CM_ACT_SWING ? act : 0);
      if (kind == CM_PROP_SHIELD && an == CM_ACT_SWING) turn_prop(w, u, chest, -0.55 * AC.tw);      /* (it stays before him, whichever way his shoulders turn) */
      w->flash = S->flash[i]; w->stow = 1 - eP[i]; if (cm_thing_of(ch, kind)->n_bores > 0) { w->has_bore = 1; w->bore = S->shot[i]; }
      if (both) { lerp3(w->grip, w->grip_low, 0.35, w->fore); axpy3(w->fore, w->dir, 0.02, w->fore); w->has_fore = 1; }      /* where the other hand lies round the first */
      if (slide != 0) {
        w->mag_a[0] = w->mag_a[0] - w->up[0] * slide; w->mag_a[1] = w->mag_a[1] - w->up[1] * slide;
        w->mag_b[0] = w->mag_b[0] - w->up[0] * slide; w->mag_b[1] = w->mag_b[1] - w->up[1] * slide;
      }
      if (!(S->ammo[i] > 0)) unload(w, ch);
      np++;
    }
    pose->n_props = np;
    /* hands: the right hand holds prop 0; the left holds prop 1, or the foregrip of a two-handed prop */
    if (np) { hold[0] = props[0].grip; hold[1] = np > 1 ? props[1].grip : props[0].has_fore ? props[0].fore : 0; }
    /* the right shoulder comes up and round the butt, the left one goes with its hand, and up with it */
    su = sk >= 0 ? up * e * (1 - tk0) : 0; sf = sk >= 0 ? cm_lerp(0.4, 1, up) * e * (1 - tk0) : 0;
    for (i = 0; i < 2; i++) { double a = AIM_ON * sf, b = i ? 0.13 * fmax(0, sin(W + lean)) * su : AIM_UP * su; set3(give[i], f[0] * a + u[0] * b, f[1] * a + u[1] * b, i ? 0.02 * sf : -AIM_INW * sf); }
    /* a gun longer in the front than his arms are: the other hand takes it nearer, as far out as it reaches */
    if (np == 1 && hold[1]) {
      double s1[3], hr1[3], hb0, hc, *hf = props[0].dir;
      set3(s1, chest[0] - 0.04 * u[0] + give[1][0], chest[1] - 0.04 * u[1] + give[1][1], chest[2] - ch->torso_shoulder_w + give[1][2]); sub3(hold[1], s1, hr1); hb0 = dot3(hr1, hf);
      hc = dot3(hr1, hr1) - pow(0.985 * (ch->arm_upper + ch->arm_lower), 2);
      if (hc > 0 && hb0 > 0 && !has_tl) { double hs = hb0 - sqrt(fmax(hb0 * hb0 - hc, 0)), hg[3]; sub3(hold[1], hold[0], hg); axpy3(hold[1], hf, -fmin(hs, 0.6 * fmax(dot3(hg, hf), 0)), nearer); hold[1] = nearer; }
    }
    /* the fore-end goes back and forward, and the hand with it */
    if (wk != 0 && hold[1]) { props[0].work = P0->pump * wk; axpy3(hold[1], props[0].dir, -props[0].work, pulled); hold[1] = pulled; copy3(props[0].fore, pulled); }
    if (an == CM_ACT_RELOAD && act->n && np) {
      /* Round by round. The way of the hand is from live points, so it works on the move; wherever it is when it is wanted back, it goes from there. */
      cm_prop_pose *wl = &props[0];
      double fo[3], pch[3], prt[3], blw[3], lt = act->t / L1 - LOAD_GO, lx = 0;
      int inh = 0;
      if (hold[1]) copy3(fo, hold[1]); else copy3(fo, wl->fore);
      set3(pch, root[0] + 0.10 * u[0] + 0.13 * f[0], root[1] + 0.10 * u[1] + 0.13 * f[1], root[2] - 0.17); lerp3(wl->mag_a, wl->mag_b, 0.5, prt); axpy3(prt, wl->up, -0.02, prt);
      set3(blw, prt[0] + (wl->up[0] * -0.055 + wl->dir[0] * -0.02), prt[1] + (wl->up[1] * -0.055 + wl->dir[1] * -0.02), prt[2] + (wl->up[2] * -0.055 + wl->dir[2] * -0.02));
      if (act->t >= act->end) {
        if (act->has_at) { double la[3]; set3(la, chest[0] + f[0] * act->at[0] + u[0] * act->at[1], chest[1] + f[1] * act->at[0] + u[1] * act->at[1], chest[2] + act->at[2]); lerp3(la, fo, cm_smooth(act->end, act->dur, act->t), hp); } else copy3(hp, fo);
      } else if (lt < 0) lerp3(fo, pch, cm_smooth(-LOAD_GO, 0, lt), hp);
      else {
        lx = lt / P0->each - floor(lt / P0->each); inh = lx > LOAD_TAKE && lx < LOAD_IN;
        if (lx < LOAD_TAKE) set3(hp, pch[0], pch[1] + -0.03 * sin(PI * lx / LOAD_TAKE), pch[2]); else if (lx < LOAD_AT) lerp3(pch, blw, cm_smooth(LOAD_TAKE, LOAD_AT, lx), hp); else if (lx < LOAD_IN) lerp3(blw, prt, cm_smooth(LOAD_AT, LOAD_IN, lx), hp); else lerp3(prt, pch, cm_smooth(LOAD_IN, 1, lx), hp);
      }
      if (act->t < act->end) { double x = hp[0] - chest[0], y = hp[1] - chest[1]; act->has_at = 1; set3(act->at, x * f[0] + y * f[1], x * u[0] + y * u[1], hp[2] - chest[2]); }
      hold[1] = hp;
      if (inh) { double ld[3]; lerp3(f, wl->dir, cm_smooth(LOAD_TAKE, 0.8 * LOAD_AT, lx), ld); unit3(ld); wl->load = 1; axpy3(hp, wl->up, 0.022, wl->mag_b); axpy3(wl->mag_b, ld, 0.055, wl->mag_a); }
    } else if (an == CM_ACT_RELOAD && act->gun == 0 && np && (props[0].kind == CM_PROP_RIFLE || props[0].kind == CM_PROP_SHOTGUN || props[0].kind == CM_PROP_LAUNCHER || both)) {
      /* reloading the rifle: the off hand leaves the foregrip, takes the magazine to the pouch on the hip, comes back
         with a fresh one, seats it and returns. Every waypoint is a live point, so it works on the move. */
      cm_prop_pose *w0 = &props[0];
      double nn[3], seat[3], mlen = both ? 0.075 : 0.115, kq = 0, pouch[3], below[3];
      int mag_held = 1;
      copy3(nn, w0->up); copy3(seat, w0->mag_b);
      if (cm_thing_of(ch, w0->kind)->back != 0 && !(S->ammo[0] > 0)) axpy3(seat, w0->dir, cm_thing_of(ch, w0->kind)->back, seat);      /* an empty launcher is loaded at its mouth */
      set3(pouch, root[0] + 0.10 * u[0] + 0.12 * f[0], root[1] + 0.10 * u[1] + 0.12 * f[1], root[2] - 0.16);
      set3(below, seat[0] - 0.07 * nn[0], seat[1] - 0.07 * nn[1], seat[2]);
      if (rs < 0.16) { lerp3(w0->fore, seat, cm_smooth(0, 0.16, rs), hp); mag_held = 0; }
      else if (rs < 0.40) { double pull; kq = cm_smooth(0.16, 0.40, rs); lerp3(seat, pouch, kq, hp); pull = 0.06 * sin(PI * kq); hp[0] -= nn[0] * pull; hp[1] -= nn[1] * pull; }
      else if (rs < 0.50) { kq = 1; set3(hp, pouch[0], pouch[1] - 0.025 * sin(PI * (rs - 0.40) / 0.10), pouch[2]); }
      else if (rs < 0.74) { kq = 1 - cm_smooth(0.50, 0.74, rs); lerp3(below, pouch, kq, hp); }
      else if (rs < 0.80) lerp3(below, seat, cm_smooth(0.74, 0.80, rs), hp);
      else { lerp3(seat, w0->fore, cm_smooth(0.80, 1, rs), hp); mag_held = 0; }
      if (w0->kind == CM_PROP_LAUNCHER && rs < 0.40) mag_held = 0;      /* there is nothing in its mouth to take out: the hand goes for the next rocket empty */
      hold[1] = hp;
      if (mag_held) {
        double mx = cm_lerp(nn[0], u[0], kq), my = cm_lerp(nn[1], u[1], kq), ml = sqrt(mx * mx + my * my);
        if (ml == 0) ml = 1;
        copy3(w0->mag_b, hp); set3(w0->mag_a, hp[0] + mx / ml * mlen, hp[1] + my / ml * mlen, hp[2]);
      }
    }

    /* Hands taken over by an action. Each entry is a target for that hand, how firmly it applies (k) and which way
       the elbow points. Targets are worked out before the torso's turn is applied; a point that must stay put in
       the world or on the hips is turned back first (unturn), so that it ends up there. */
    memset(HO, 0, sizeof HO);
    gA = cm_clamp(S->guard.x, 0, 1);
#define FROM_CHEST(dst, fw, up2, right) set3(dst, chest[0] + f[0] * (fw) + u[0] * (up2), chest[1] + f[1] * (fw) + u[1] * (up2), chest[2] + (right))
    if (gA > 0.01) {
      /* on guard: lead (left) fist out in front of the chin, rear fist by the jaw; blocking pulls both in and up */
      double bk = cm_clamp(S->block.x, 0, 1), th0 = ch->bulk ? fmax(0, ch->bulk->front - 0.10) : 0;
      HO[0].on = 1; FROM_CHEST(HO[0].p, cm_lerp(0.17, 0.15, bk) + th0, cm_lerp(0.03, 0.12, bk), 0.08); HO[0].k = gA; set3(HO[0].pole, -0.2, -1, 0.5);
      HO[1].on = 1; FROM_CHEST(HO[1].p, cm_lerp(0.27, 0.20, bk) + th0, cm_lerp(0.05, 0.13, bk), -0.09); HO[1].k = gA; set3(HO[1].pole, -0.2, -1, -0.5);
      if (an == CM_ACT_PUNCH) {
        int ph = act->hand, sd2 = ph == 0 ? 1 : -1;
        double PT[3], t[3];
        if (act->has_target) { cm_to_l(&B.fr, act->target, t); twp(u, t, chest, -tws, PT); } else FROM_CHEST(PT, 0.62, 0.06, 0);
        if (act->kind == CM_PUNCH_HOOK) {
          /* the fist goes out to the side with the elbow raised, then the turn of the body brings it round */
          double sidep[3], m1[3], pl[3];
          FROM_CHEST(sidep, 0.20, 0.02, sd2 * 0.36);
          lerp3(HO[ph].p, sidep, AC.load, m1); lerp3(m1, PT, AC.ext, HO[ph].p);
          set3(pl, 0, 0.3, sd2); lerp3(HO[ph].pole, pl, AC.load, HO[ph].pole);
        } else lerp3(HO[ph].p, PT, AC.ext, HO[ph].p);
      }
      /* remember where the fists are, measured from the chest, so that the next punch can start from there */
      for (i = 0; i < 2; i++) {
        double hx2 = HO[i].p[0] - chest[0], hy2 = HO[i].p[1] - chest[1], hr[3];
        set3(hr, hx2 * f[0] + hy2 * f[1], hx2 * u[0] + hy2 * u[1], HO[i].p[2] - chest[2]);
        if (an == CM_ACT_PUNCH && act->has_rel0[i] && act->t < 0.1) { lerp3(act->rel0[i], hr, cm_smooth(0, 0.1, act->t), hr); FROM_CHEST(HO[i].p, hr[0], hr[1], hr[2]); }
        copy3(S->ho_rel[i], hr); S->has_ho_rel[i] = 1;
      }
    } else S->has_ho_rel[0] = S->has_ho_rel[1] = 0;
    if (an == CM_ACT_THROW) {
      /* right hand: to the belt for the grenade, back behind the shoulder, over the top, and through */
      double belt0[3], belt[3], back[3], fol[3], tp[3];
      set3(belt0, root[0] + 0.10 * u[0] + 0.06 * f[0], root[1] + 0.10 * u[1] + 0.06 * f[1], root[2] + 0.17);
      twp(u, belt0, chest, -tws, belt);
      FROM_CHEST(back, -0.22, 0.16, 0.30); FROM_CHEST(fol, 0.42, -0.06, 0.02);
      if (q < 0.24) copy3(tp, belt);
      else if (q < 0.56) lerp3(belt, back, cm_smooth(0.24, 0.52, q), tp);
      else if (q < 0.72) { double sq = cm_smooth(0.56, 0.72, q), arc = 0.34 * sin(PI * sq); lerp3(back, fol, sq, tp); tp[0] += u[0] * arc; tp[1] += u[1] * arc; }
      else copy3(tp, fol);
      HO[0].on = 1; copy3(HO[0].p, tp); HO[0].k = cm_smooth(0, 0.18, q) * (1 - cm_smooth(0.80, 1, q)); set3(HO[0].pole, -0.6, 0.1, 0.8);
    }
    if (S->carry) {
      /* the crate: resting at its place in the world, or held in front of the hips, or on the way between the two */
      const cm_carry *crate = &S->crate;
      const double *cz = crate->size;      /* d, h, w */
      double cb[3], at_l[3], cc[3], yr, fbx, fby, fbl, cf[3], cs[3], cu[3];
      set3(cb, root[0] + f[0] * (0.12 + cz[0] / 2) + u[0] * 0.17, root[1] + f[1] * (0.12 + cz[0] / 2) + u[1] * 0.17, root[2]);
      cm_to_l(&B.fr, crate->at, at_l); lerp3(at_l, cb, crate->ca, cc);
      yr = crate->yaw * (1 - crate->ca);
      if (crate->held && an) {
        /* while it is in the hands it cannot be further from the shoulders than the arms are long */
        double sm[3], hm[3], lat2, hmax, hd2[3], hdl;
        set3(sm, chest[0] - 0.04 * u[0], chest[1] - 0.04 * u[1], root[2]); set3(hm, cc[0], cc[1] + 0.25 * cz[1], cc[2]);
        lat2 = fmax(0, cz[2] / 2 + 0.015 - ch->torso_shoulder_w);
        hmax = sqrt(pow(0.99 * (ch->arm_upper + ch->arm_lower), 2) - lat2 * lat2);
        sub3(hm, sm, hd2); hdl = len3(hd2);
        if (hdl > hmax) { double kx = hmax / hdl - 1; set3(cc, cc[0] + hd2[0] * kx, cc[1] + hd2[1] * kx, cc[2] + hd2[2] * kx); }
      }
      /* it is kept nearly level: only a third of the body's lean reaches it */
      fbx = cm_lerp(1, f[0], 0.33 * crate->ca); fby = cm_lerp(0, f[1], 0.33 * crate->ca); fbl = sqrt(fbx * fbx + fby * fby);
      set3(cf, fbx / fbl * cos(yr), fby / fbl, fbx / fbl * sin(yr)); set3(cs, -sin(yr), 0, cos(yr));
      set3(cu, cs[1] * cf[2] - cs[2] * cf[1], cs[2] * cf[0] - cs[0] * cf[2], cs[0] * cf[1] - cs[1] * cf[0]);
      for (i = 0; i < 2; i++) {
        int sd2 = i == 0 ? 1 : -1;
        double a1 = 0.25 * cz[1], a2 = sd2 * (cz[2] / 2 + 0.015), p[3];
        set3(p, cc[0] + (cu[0] * a1 + cs[0] * a2), cc[1] + (cu[1] * a1 + cs[1] * a2), cc[2] + (cu[2] * a1 + cs[2] * a2));
        HO[i].on = 1; twp(u, p, chest, -tws, HO[i].p); HO[i].k = crate->hk; set3(HO[i].pole, -0.5, -0.7, sd2 * 0.7);
      }
      pose->has_carry = 1;
      copy3(pose->carry.c, cc); copy3(pose->carry.f, cf); copy3(pose->carry.u, cu); copy3(pose->carry.side, cs); copy3(pose->carry.size, cz); pose->carry.held = crate->held;
    }
    /* something small in one hand, or that hand on its way to it, or setting it down */
    rk = an == CM_ACT_TAKE || an == CM_ACT_PLACE ? act : 0;
    ih = rk ? rk->hand : S->has_item ? S->item_hand : -1;
    if (rk) cm_to_l(&B.fr, rk->target, rk_l);
    if (rk && ih < 0) ih = rk->hand = hold[0] ? 1 : hold[1] ? 0 : rk_l[2] >= 0 ? 0 : 1;      /* the hand that is free; of two free ones the nearer */
    if (ih >= 0) {
      int sd2 = ih == 0 ? 1 : -1;
      double keep[3], hp3[3], hk3 = 1, there[3];
      FROM_CHEST(keep, ch->bulk ? fmax(0.20, ch->bulk->front + 0.07) : 0.20, -0.33, sd2 * 0.15); copy3(hp3, keep);       /* where it is carried: in front of the hip */
      if (rk) {
        double bk3 = !rk->has_got ? 0 : cm_smooth(0, rk->back, rk->t - rk->got);
        twp(u, rk_l, chest, -tws, there);
        if (an == CM_ACT_TAKE) {
          if (!rk->has_got) { copy3(hp3, there); hk3 = rk->r; } else if (S->has_item) lerp3(there, keep, bk3, hp3); else { copy3(hp3, there); hk3 = 1 - bk3; }
        } else if (!rk->has_got) lerp3(keep, there, rk->r, hp3);
        else if (S->has_item) lerp3(there, keep, bk3, hp3); else { copy3(hp3, there); hk3 = 1 - bk3; }
      }
      HO[ih].on = 1; copy3(HO[ih].p, hp3); HO[ih].k = hk3;
      by_him(HO[ih].p, chest, f, u, sd2, 0, HO[ih].pole);
    }
#undef FROM_CHEST
    if (has_tl && TL.has_left && TL.left_k > 0 && !HO[1].on) { HO[1].on = 1; twp(u, TL.left, chest, -tws, HO[1].p); HO[1].k = TL.left_k * eP[0]; by_him(HO[1].p, chest, f, u, -1, 0, HO[1].pole); }      /* (it holds what the hammer hits) */
    /* the left hand at the scabbard, and from there to the hilt: no further than the arm is long, to which it comes gently */
    if (BW.on && BW.sk > 0 && !HO[1].on) {
      static const double at_sheath[3] = { -0.7, -0.4, -0.8 };
      double at_hilt[3], q7[3], s7[3], r7[3], l7, m7 = 0.92 * (ch->arm_upper + ch->arm_lower), k7 = 0.06 * (ch->arm_upper + ch->arm_lower);
      twp(u, BW.shand, chest, -tws, q7); set3(s7, chest[0] - 0.04 * u[0], chest[1] - 0.04 * u[1], chest[2] + (-ch->torso_shoulder_w - 0.04 * u[2])); sub3(q7, s7, r7); l7 = len3(r7); if (l7 == 0) l7 = 1;
      if (l7 > m7) axpy3(s7, r7, (m7 + k7 * (1 - exp((m7 - l7) / k7))) / l7, q7);
      HO[1].on = 1; lerp3(q7, props[0].fore, BW.sj, HO[1].p); HO[1].k = BW.sk; by_him(props[0].fore, chest, f, u, -1, 0, at_hilt); lerp3(at_sheath, at_hilt, BW.sj, HO[1].pole);
    }
    /* out of a hard landing: free hands go to the ground ahead of the feet */
    if (br > 0.01) for (i = 0; i < 2; i++) if (!hold[i] && !HO[i].on) {
      int sd2 = i == 0 ? 1 : -1;
      double gp3[3];
      set3(gp3, root[0] + 0.42 * ch->L, cm_ter(&B.fr, root[0] + 0.42 * ch->L, 0) + 0.04, root[2] + sd2 * 0.20);
      HO[i].on = 1; twp(u, gp3, chest, -tws, HO[i].p); HO[i].k = br; set3(HO[i].pole, -0.5, -0.6, sd2 * 0.8);
    }

    /* wading waist-deep and deeper: free hands are carried above the water, swinging a little with the stride */
    {
      double wu = cm_smooth(0.55, 0.85, S->wade);
      if (wu > 0.01) for (i = 0; i < 2; i++) if (!hold[i] && !HO[i].on) {
        int sd2 = i == 0 ? 1 : -1;
        double fw2 = 0.16 + 0.06 * sin(TAU * S->phase + i * PI);
        HO[i].on = 1; set3(HO[i].p, chest[0] + f[0] * fw2 + u[0] * -0.04, chest[1] + f[1] * fw2 + u[1] * -0.04, chest[2] + sd2 * 0.30); HO[i].k = wu; set3(HO[i].pole, -0.4, -0.5, sd2 * 0.9);
      }
    }
    /* reins or handles, unless the hand is busy */
    if (B.has_hands) for (i = 0; i < 2; i++) if (!HO[i].on || !(HO[i].k > 0)) { HO[i].on = 1; twp(u, B.hands[i], chest, -tws, HO[i].p); HO[i].k = 1 - eH[i]; set3(HO[i].pole, -0.2, -1, i == 0 ? 0.5 : -0.5); }
    swing = B.human ? 0 : st->arm * 0.2 * gp->moving * B.leg0_side * S->leg[0].fwd * (1 - 0.7 * e);
    for (s = 0; s < 2; s++) {
      int side = s == 0 ? 1 : -1;
      double sh[3], eb[3], fr_[3], hk, hand[3], pole[3], p0[3], p1[3], mid[3], end[3];
      set3(sh, chest[0] + u[0] * -0.04, chest[1] + u[1] * -0.04, chest[2] + u[2] * -0.04);
      sh[0] -= side * swing * ch->torso_shoulder_w; sh[2] = chest[2] + side * ch->torso_shoulder_w;
      if (RC && kit && !kit->melee) { double gv = np > 1 ? 0.25 * S->kick[s].x : (s ? 0.15 : both ? 0.25 : 0.6) * S->kick[0].x; sh[0] += gv * f[0]; sh[1] += gv * f[1]; }      /* (and the shoulder goes back with the butt) */
      if (sk >= 0) add3(sh, give[s], sh);
      if (BW.has_sg[s]) add3(sh, BW.sg[s], sh);
      free_arm(&FA, s, sh, eb, fr_);
      hk = hold[s] ? eH[s] : 0;
      if (hold[s]) lerp3(fr_, hold[s], hk, hand); else copy3(hand, fr_);
      set3(p0, -1, -0.25, side * (B.human ? cm_lerp(0.2, 0.7, gp->run) : 0.2)); if (hold[s]) by_him(hold[s], chest, f, u, side, 0, p1); else set3(p1, 0, 0, 0); lerp3(p0, p1, hk, pole);
      if (BW.has_pole && (s == 0 || (BL->two && hk > 0))) lerp3(pole, s ? BW.pole_l : BW.pole, BW.k, pole);
      if (has_tl && TL.k > 0 && hold[s]) { double pt[3]; by_him(hold[s], chest, f, u, side, 1, pt); lerp3(pole, pt, TL.k * hk, pole); }
      if (HO[s].on && HO[s].k > 0) { lerp3(hand, HO[s].p, HO[s].k, hand); lerp3(pole, HO[s].pole, HO[s].k, pole); }
      cm_ik2(sh, hand, ch->arm_upper, ch->arm_lower, pole, mid, end);
      /* sideways aim: everything above the hips turns about the spine */
      twp(u, sh, chest, tws, arms[s].shoulder); twp(u, mid, chest, tws, arms[s].elbow); twp(u, end, chest, tws, arms[s].hand);
      arms[s].side = side;
    }
    twp(u, head, chest, tws, head);
    for (i = 0; i < np; i++) turn_prop(&props[i], u, chest, props[i].kind == CM_PROP_PISTOL ? tws * eP[i] : tws);     /* holstered pistols stay with the hips */
    if (rk && !rk->has_got) {
      /* has the hand got there? At the moment it should have - or, hopping, at any moment in the air */
      double hl[3], hd3;
      int near, air_now = S->jump.stage == CM_JUMP_AIR, shut;
      sub3(arms[ih].hand, rk_l, hl); hd3 = len3(hl); near = hd3 < TOUCH;
      shut = air_now && near && (hd3 < 0.03 || hd3 > rk->dmin); rk->dmin = fmin(rk->dmin, hd3);
      if (rk->hop != 0 ? shut || (rk->aired && !air_now) : rk->t >= rk->tc) {
        rk->has_got = 1; rk->got = rk->t;
        if (near && (an == CM_ACT_TAKE || S->has_item)) {
          cm_event e;
          memset(&e, 0, sizeof e); e.leg = -1; copy3(e.pos, rk->target); e.hand = ih;
          if (an == CM_ACT_TAKE) { S->has_item = 1; S->item_kind = rk->item; S->item_hand = ih; e.type = CM_EV_TAKE; e.kind = rk->item; }
          else { e.type = CM_EV_PLACE; e.kind = S->item_kind; S->has_item = 0; }
          cm_event_push(S, &e);
        }
      }
    }
    pose->has_item = S->has_item;
    if (S->has_item) { copy3(pose->item.c, arms[S->item_hand].hand); pose->item.hand = S->item_hand; pose->item.kind = S->item_kind; }
    /* Behind the sights. ck: how much the head is there; the base of the skull is on a sphere round the root of the neck, and on it where the eye is on
       the line. A shot throws the gun up under the eye; the face goes up a quarter of the way with it. */
    ck = np && (sk >= 0 || both) && e > 0.01 ? cm_smooth(0.3, 0.97, S->aim_k) * cm_smooth(0.6, 1, e) * (1 - gA) * (1 - tk0) * (1 - away) : 0;
    if (ck > 0.001) {
      const cm_prop_pose *gw = &props[0];
      const double *Fc = face_of(ch);
      double ra = -0.75 * S->rise.x + (both ? 4.5 * S->kick[0].x : 0), gn[3], gr[3], hu1[3], f1[3], nr[3], p1[3], sk3[3], qh[3], tl = both ? 0.25 * AIM_TILT : AIM_TILT, Rn = (both ? 0.985 : AIM_NECK) * nape[2], b1, dc, sl, na, ql, nl, fr = both ? fmin(Fc[2], 0.032) : Fc[2], t1;
      int j;
      for (j = 0; j < 3; j++) { cg_d[j] = gw->dir[j] * cos(ra) + gw->up[j] * sin(ra); gn[j] = gw->up[j] * cos(ra) + gw->dir[j] * -sin(ra); }
      cross3(cg_d, gn, gr); for (j = 0; j < 3; j++) { hu1[j] = gn[j] * cos(tl) + gr[j] * sin(tl); cg_r[j] = gr[j] * cos(tl) + gn[j] * -sin(tl); }
      twd(u, f, tws, f1); for (j = 0; j < 3; j++) nr[j] = chest[j] + (u[j] * nape[1] + f1[j] * nape[0]);
      for (j = 0; j < 3; j++) p1[j] = (gw->o[j] + gn[j] * cm_thing_of(ch, gw->kind)->eye) - ((hu1[j] * Fc[1] + cg_r[j] * fr) + (cg_d[j] * Fc[0] + nr[j]));
      b1 = dot3(p1, cg_d); dc = b1 * b1 - dot3(p1, p1) + Rn * Rn; t1 = dc > 0 ? sqrt(dc) - b1 : -b1; axpy3(p1, cg_d, t1, sk3); sl = len3(sk3); if (sl == 0) sl = 1;
      if (sl > 1.04 * Rn) scale3(sk3, 1.04 * Rn / sl, sk3);      /* (out of reach of the neck: as near as it comes) */
      na = dot3(sk3, u); axpy3(sk3, u, -na, qh); ql = len3(qh); if (ql == 0) ql = 1;
      nl = len3(sk3); if (na < nl * cos(1.25)) for (j = 0; j < 3; j++) sk3[j] = u[j] * (nl * cos(1.25)) + qh[j] * (nl * sin(1.25) / ql);
      for (j = 0; j < 3; j++) head[j] = cm_lerp(head[j], nr[j] + sk3[j] + hu1[j] * AIM_SKULL, ck);
    }
    gz = W * 0.6 * (ch->human ? eh : e) * (1 - gA) + 0.3 * B.idle * cm_idle_noise(S->t, B.P, 5.0) - (an && act->n ? 0.30 * away : 0);
    copy3(pose->chest, chest); copy3(pose->head, head);
    if (BW.on) { sheathed(pose, kit->props[0], ch, BW.so, BW.sd, BW.sn); pose->sheath.held = BW.sk * (1 - BW.sj); }
    /* the head: it goes round with the aim, not with the shoulders' swing (a sixth of that is left in it), and looks where the person looks */
    ty = tws - bt - (RC ? 0.85 * S->recoil.t.x : 0) - (BL || an == CM_ACT_SWING || an == CM_ACT_PUNCH ? 0.85 * AC.tw : 0); hyw = ty; hpt = gz; eyw = ty; ept = gz;
    if (ch->human && B.on_ground) {
      double tgt[3];
      int at_work = !inp->has_look && an == CM_ACT_WORK && S->work.on;
      if (inp->has_look) cm_to_l(&B.fr, inp->look, tgt); else if (at_work) cm_to_l(&B.fr, S->work.p.at, tgt);
      look_tick(S, st, dt, gp, (1 - eh * S->aim_k) * (1 - gA) * (an ? 0.3 : 1), head, inp->has_look || at_work ? tgt : 0);
      hyw = ty - 0.84 * tg + S->look.head[0].x; hpt = gz + S->look.head[1].x + 0.05 * hb[CM_HABIT_CHIN] + W0->chin; eyw = ty - tg + S->look.eye[0]; ept = gz + S->look.eye[1];
    }
    set3(g0, cos(hpt), sin(hpt), 0); twd(u, g0, hyw, pose->gaze); set3(g0, cos(ept), sin(ept), 0); twd(u, g0, eyw, pose->look); twd(u, zax, hyw, pose->hside); pose->has_look = 1;
    if (ck > 0.001) { lerp3(pose->gaze, cg_d, ck, pose->gaze); unit3(pose->gaze); lerp3(pose->look, cg_d, ck, pose->look); unit3(pose->look); lerp3(pose->hside, cg_r, ck, pose->hside); unit3(pose->hside); }
    pose->cheek = ck;
    copy3(pose->u, u); twd(u, f, tws, pose->f); twd(u, zax, tws, pose->side);

    /* the grenade: on the belt until the hand has it, and let go at the top of the swing */
    in_hand = an == CM_ACT_THROW && q >= 0.20 && !act->done;
    sub3(arms[0].hand, arms[0].elbow, fa); fal = len3(fa); if (fal == 0) fal = 1;
    if (in_hand) set3(pose->grenade, arms[0].hand[0] + fa[0] * (0.05 / fal), arms[0].hand[1] + fa[1] * (0.05 / fal), arms[0].hand[2] + fa[2] * (0.05 / fal));
    else set3(pose->grenade, root[0] + 0.09 * u[0] + 0.07 * f[0], root[1] + 0.09 * u[1] + 0.07 * f[1], root[2] + 0.185);
    pose->grenade_held = in_hand;
    if (in_hand && q >= 0.635) {
      cm_event ev;
      double far_[3];
      act->done = 1;
      memset(&ev, 0, sizeof ev); ev.type = CM_EV_THROW; ev.leg = -1;
      cm_to_w(&B.fr, pose->grenade, ev.pos);
      if (act->has_target) copy3(ev.point, act->target); else { set3(far_, S->x + 9 * ch->L, S->g_ref.x, 0); cm_to_w(&B.fr, far_, ev.point); }
      cm_lob(ev.pos, ev.point, 15 * sqrt(ch->L / 0.92), ev.vel);
      cm_event_push(S, &ev);
    }
    if (an == CM_ACT_SWING && !act->done && act->T >= course(act).hit && !(act->stopped && act->stop_T < course(act).hit)) {
      /* as it lands, tell the game where the blade is (hilt and point) and which way it is travelling */
      cm_event ev;
      double bd[3], bl;
      act->done = 1;
      memset(&ev, 0, sizeof ev); ev.type = CM_EV_STRIKE; ev.leg = -1; ev.kind = act->kind;
      cm_to_w(&B.fr, props[0].body, ev.pos); cm_to_w(&B.fr, props[0].muzzle, ev.point);
      if (act->has_prev_tip) sub3(ev.point, act->prev_tip, bd); else set3(bd, 0, 0, 0);
      bl = len3(bd); if (bl == 0) bl = 1;
      set3(ev.vel, bd[0] * (1 / bl), bd[1] * (1 / bl), bd[2] * (1 / bl));
      cm_event_push(S, &ev);
    }
    if (an == CM_ACT_SWING) { cm_to_w(&B.fr, props[0].muzzle, act->prev_tip); act->has_prev_tip = 1; }
    if (an == CM_ACT_PUNCH) {
      /* at full reach, tell the game where the fist is and which way it was going: it decides what was hit */
      double fw[3];
      cm_to_w(&B.fr, arms[act->hand].hand, fw);
      if (!act->done && q >= act->hit) {
        cm_event ev;
        double pd[3], pl2 = 0, shw[3], dm[3];
        act->done = 1;
        if (act->has_prev) { sub3(fw, act->prev, pd); pl2 = len3(pd); }
        if (pl2 < 1e-6) { cm_to_w(&B.fr, arms[act->hand].shoulder, shw); sub3(fw, shw, pd); pl2 = len3(pd); if (pl2 == 0) pl2 = 1; }
        memset(&ev, 0, sizeof ev); ev.type = CM_EV_PUNCH; ev.leg = -1; ev.kind = act->kind; ev.hand = act->hand;
        copy3(ev.pos, fw); set3(ev.vel, pd[0] * (1 / pl2), pd[1] * (1 / pl2), pd[2] * (1 / pl2));
        if (act->has_target) { sub3(fw, act->target, dm); ev.miss = len3(dm); }
        cm_event_push(S, &ev);
      }
      copy3(act->prev, fw); act->has_prev = 1;
    }

    if (B.human && B.on_ground) {      /* where what he carries was, for its weight at the next step */
      S->has_local = 1; copy3(S->local.root, root); S->local.n = np < 2 ? np : 2; for (i = 0; i < S->local.n; i++) S->local.prop[i] = props[i];
      S->local.carry = pose->has_carry; if (pose->has_carry) copy3(S->local.crate, pose->carry.c);
    }
    /* the pose, worked out in the body's frame, goes to the world: points are moved and turned, directions only turned */
    point_w(&B.fr, pose->chest); point_w(&B.fr, pose->head); point_w(&B.fr, pose->grenade);
    dir_w(&B.fr, pose->gaze); dir_w(&B.fr, pose->look); dir_w(&B.fr, pose->hside); dir_w(&B.fr, pose->u); dir_w(&B.fr, pose->f); dir_w(&B.fr, pose->side);
    for (s = 0; s < 2; s++) { point_w(&B.fr, arms[s].shoulder); point_w(&B.fr, arms[s].elbow); point_w(&B.fr, arms[s].hand); }
    for (i = 0; i < np; i++) {
      cm_prop_pose *pw = &props[i];
      point_w(&B.fr, pw->o); point_w(&B.fr, pw->muzzle); point_w(&B.fr, pw->body); point_w(&B.fr, pw->grip); point_w(&B.fr, pw->grip_low);
      if (pw->has_fore) point_w(&B.fr, pw->fore);
      point_w(&B.fr, pw->mag_a); point_w(&B.fr, pw->mag_b); dir_w(&B.fr, pw->dir); dir_w(&B.fr, pw->up);
    }
    if (pose->has_sheath) { point_w(&B.fr, pose->sheath.o); point_w(&B.fr, pose->sheath.end); dir_w(&B.fr, pose->sheath.dir); dir_w(&B.fr, pose->sheath.up); }
    if (pose->has_item) { point_w(&B.fr, pose->item.c); copy3(S->item_pos, pose->item.c); }
    S->has_item_pos = pose->has_item;
    if (pose->has_carry) { point_w(&B.fr, pose->carry.c); dir_w(&B.fr, pose->carry.f); dir_w(&B.fr, pose->carry.u); dir_w(&B.fr, pose->carry.side); copy3(S->crate_pos, pose->carry.c); }
    S->has_crate_pos = pose->has_carry;
  }
  return 0;
}

/* ------------------------------------------------------------------------------------------- off the ground
   Stage 4: swimming (the octopus), flight (the wasp, the dragon), the ladder and the ledge (the soldier). Ports of
   stepSwim, stepFly, stepLadder, stepLedge and their enter and leave functions in js/core.js. */

static const double LAD_PH[4] = { 0, 0.5, 0.55, 0.05 }, LAD_OFF[4] = { 0.62, 0.62, -0.60, -0.60 };
#define LAD_DUTY 0.62

/* whatever the hands were doing stops: a crate is dropped, an action is given up */
static void let_go(cm_state *S) {
  if (S->carry && S->crate.held) {
    cm_event e;
    memset(&e, 0, sizeof e); e.type = CM_EV_DROP; e.leg = -1; e.hd = S->h;
    copy3(e.pos, S->has_crate_pos ? S->crate_pos : S->crate.at);
    cm_event_push(S, &e);
  }
  if (S->has_item) {
    cm_event e;
    memset(&e, 0, sizeof e); e.type = CM_EV_DROP; e.leg = -1; e.hd = S->h;
    if (S->has_item_pos) copy3(e.pos, S->item_pos); else set3(e.pos, S->px, S->y, S->pz);
    cm_event_push(S, &e);
  }
  calm(S);
  S->carry = 0; S->has_item = 0; S->act_crouch = 0; S->act_back = 0; S->act_rise = 0; S->hop_want = 0;
  if (S->act > CM_ACT_RELOAD) S->act = CM_ACT_NONE;
}
static void no_chains(cm_state *S) { int i; S->tail.n = 0; for (i = 0; i < CM_MAX_LEGS; i++) S->arm[i].n = 0; }

void cm_leave_ladder(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user) {
  double hc, hs;
  int i;
  S->mode = CM_MODE_GROUND; S->v = 0; S->standing = 1; S->reach_drop = 0; S->jump.stage = CM_JUMP_NONE; S->hop.x = S->hop.v = 0; S->air_b = 0;
  S->om = 0; S->kv[0] = S->kv[1] = 0; S->bank.x = S->bank.v = 0; S->side.x = S->side.v = 0;
  calm(S);
  S->mv[0] = S->mv[1] = 0; S->act_crouch = 0; S->act_back = 0; no_chains(S); S->has_vl = 0; S->tv[0] = 1; S->tv[1] = 0;
  S->guard.x = S->guard.v = 0; S->stance.x = S->stance.v = 0; S->mount = 0; S->mount_ch = 0;
  hc = cos(S->h); hs = sin(S->h);
  S->g_ref.x = terrain(S->px, S->pz, user); S->g_ref.v = 0; S->y = S->last_y = S->g_ref.x + ch->root_height;
  for (i = 0; i < ch->legs; i++) {
    const double *r = ch->leg[i].rest;
    cm_leg_state *lg = &S->leg[i];
    memset(lg, 0, sizeof *lg);
    set3(lg->ball, S->x + r[0], terrain(S->px + r[0] * hc - r[1] * hs, S->pz + r[0] * hs + r[1] * hc, user), r[1]);
    lg->ref_y = S->g_ref.x; lg->hd = S->h;
  }
}
void cm_place(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, double x, double z, double heading) {
  S->px = x; S->pz = z; S->h = heading; S->act = CM_ACT_NONE; S->carry = 0;
  S->swim.on = 0; S->fish.on = 0; S->worm.on = 0; S->blob.on = 0;
  cm_leave_ladder(S, ch, terrain, user);
}

int cm_enter_swim(cm_state *S, const cm_character *ch) {
  if (!ch->has_octo || S->mode != CM_MODE_GROUND) return 0;
  let_go(S); S->mode = CM_MODE_SWIM; S->swim_vm = 0; S->v = 0; S->a = 0; S->om = 0; no_chains(S); S->pitch.x = S->pitch.v = 0; S->jump.stage = CM_JUMP_NONE;
  S->kv[0] = S->kv[1] = 0; S->mv[0] = S->mv[1] = 0;
  return 1;
}
int cm_leave_swim(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user) {
  if (S->mode != CM_MODE_SWIM) return 0;
  cm_leave_ladder(S, ch, terrain, user);
  return 1;
}
/* inputs in the water: speed, steer or heading, depth (metres above the bottom), ink */
static void step_swim(cm_state *S, const cm_character *ch, const cm_input *inp, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  act_out AC;
  cm_frame fr;
  xform x;
  cm_mount_pose *mp = &pose->mount[0];
  double he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0, om_t = inp->has_heading ? cm_clamp(he * 3, -1.8, 1.8) : cm_clamp(inp->steer, -1, 1) * 1.8;
  double hc, hs, k, P, drag = 2.4, stroke, v0, floor_, yT, vy, cpi, sp2, hov, root[3], ax[3], up[3], squeeze, spread, ang, drift[2] = { 0, 0 };
  int i;
  S->t += dt;
  S->om += (om_t - S->om) * cm_decay(5, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h);
  fr.s = S; fr.hc = hc; fr.hs = hs; fr.fn = terrain; fr.user = user; fr.seat = 0;
  octo_tick(S, inp, dt, &AC);
  /* jets: a stroke takes the first third of the cycle; drag does the rest */
  S->swim_vm += (cm_clamp(inp->speed, 0, ch->octo_vswim) - S->swim_vm) * cm_decay(1.6, dt);
  k = S->swim_vm / ch->octo_vswim; P = cm_lerp(1.5, 0.8, k);
  S->phase = cm_frac(S->phase + dt / P);
  stroke = S->phase < 0.32 ? sin(PI * S->phase / 0.32) : 0; v0 = S->v;
  S->v += (drag * S->swim_vm / 0.204 * stroke - drag * S->v) * dt;
  if (AC.ink) S->v += 1.6;
  S->a += ((S->v - v0) / dt - S->a) * cm_decay(30, dt);
  /* depth: it climbs or sinks towards the height asked for, nose following the path */
  floor_ = cm_ter(&fr, S->x, 0); yT = floor_ + cm_clamp(inp->has_depth ? inp->depth : 1.2, 0.32, 8);
  vy = cm_clamp((yT - S->y) * 1.6, -0.9, 0.9) * (0.35 + 0.65 * fmin(1, S->v / 0.8 + 0.3));
  S->y = fmax(S->y + vy * dt, floor_ + 0.28); S->last_y = S->y;
  cm_spring_step(&S->pitch, cm_clamp(atan2(vy, fmax(S->v, 0.6)), -0.7, 0.7), 6, 1, dt);
  cm_spring_step(&S->bank, cm_clamp(S->v * S->om / G * 1.5, -0.5, 0.5), 8, 1, dt);
  cpi = cos(S->pitch.x); sp2 = sin(S->pitch.x);
  S->x += S->v * cpi * dt; S->px += hc * S->v * cpi * dt; S->pz += hs * S->v * cpi * dt;
  S->g_ref.x = floor_; S->standing = 0;
  cm_spring_step(&S->lean, 0, 10, 1, dt); cm_spring_step(&S->flinch, 0, 14, 0.5, dt);
  /* the body: it travels mantle first, so the mantle is ahead and the arms trail behind */
  hov = 1 - cm_smooth(0.05, 0.5, S->swim_vm);
  set3(root, S->x, S->y + 0.03 * hov * sin(TAU * S->t / 2.6), 0.05 * hov * sin(TAU * S->t / 3.7));
  set3(ax, cpi, sp2, 0); set3(up, -sp2, cpi, 0);
  squeeze = cm_clamp(0.9 * stroke * (0.3 + 0.7 * k) + S->jaw.x * 0.3, 0, 1);
#define AT(dst, f_, u_, z_) set3(dst, root[0] + ax[0] * (f_) + up[0] * (u_), root[1] + ax[1] * (f_) + up[1] * (u_), root[2] + (z_))
  pose->body = CM_BODY_OCTO; pose->swimming = 1; pose->base.pitch = S->pitch.x; pose->base.heading = S->h;
  copy3(pose->base.root, root); copy3(pose->axis, ax); copy3(pose->up, up);
  AT(pose->back, -0.2, 0, 0); AT(pose->front, 0.2, 0, 0); AT(pose->eye, 0.02, 0.10, 0);
  pose->has_mantle = 1; AT(pose->mantle_c, 0.16, 0.02, 0); AT(pose->mantle_tip, 0.16 + 0.34 * (1 + 0.3 * squeeze), 0.03, 0);
  pose->mantle_r = ch->octo_mantle * (1 - 0.22 * squeeze + 0.04 * sin(TAU * S->t / 1.7) * hov); copy3(pose->dome, pose->mantle_c);
  spread = cm_lerp(0.62, 0.10, cm_smooth(0, 0.6, squeeze)) + 0.5 * hov; ang = S->pitch.x;
  pose->n_arms = 8;
  for (i = 0; i < 8; i++) {
    double ra = TAU * (i + 0.5) / 8, sw = 0.22 * sin(TAU * S->t / 2.3 + 1.9 * i) * (0.4 + 0.6 * hov), base[3];
    chain_ctl ctl;
    memset(&ctl, 0, sizeof ctl);
    /* hovering, the arms hang below and spread like a skirt; under way they stream straight back */
    ctl.lift = -(spread * sin(ra) + sw) - 0.9 * hov; ctl.yaw = spread * cos(ra) * (1 + 0.8 * hov) + 0.5 * sw + 0.3 * S->bank.x;
    AT(base, -0.09, 0.05 * sin(ra), 0.06 * cos(ra));
    chain_step(S, &S->arm[i], &ch->octo_arm, ch->L, &fr, drift, base, ang, &ctl, dt, pose->arms[i]);
  }
  copy3(pose->tail, pose->arms[0][ch->octo_arm.n]);
  pose->n_mounts = 1; memset(mp, 0, sizeof *mp); copy3(mp->joint, root); copy3(mp->base, root); copy3(mp->tip, pose->eye); copy3(mp->dir, ax);
  if (AC.ink) {
    cm_event e;
    double ip[3];
    memset(&e, 0, sizeof e); e.type = CM_EV_INK; e.leg = -1;
    AT(ip, -0.05, -0.05, 0); cm_to_w(&fr, ip, e.pos); set3(e.vel, -hc * cpi, -sp2, -hs * cpi);
    cm_event_push(S, &e);
  }
#undef AT
  memset(&x, 0, sizeof x); x.fr = &fr;
  x_pose(&x, pose, 1);
}

int cm_enter_fly(cm_state *S, const cm_character *ch) {
  if (!ch->has_fly || S->mode != CM_MODE_GROUND) return 0;
  let_go(S); S->mode = CM_MODE_FLY; S->fly_vy = 0; S->fly_effort = 0.6; S->om = 0; S->jump.stage = CM_JUMP_NONE;
  S->kv[0] = S->kv[1] = 0; S->mv[0] = S->mv[1] = 0; S->a = 0; S->reach_drop = 0;
  return 1;
}
int cm_leave_fly(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user) {
  if (S->mode != CM_MODE_FLY) return 0;
  cm_leave_ladder(S, ch, terrain, user);
  return 1;
}
/* inputs in the air: speed, steer or heading, height (metres above the ground), aim, and the creature's own attacks */
static int step_fly(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  cm_bctx B;
  double L = ch->L, he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0;
  double om_t = inp->has_heading ? cm_clamp(he * 2.5, -ch->fly_turn, ch->fly_turn) : cm_clamp(inp->steer, -1, 1) * ch->fly_turn;
  double hc, hs, vT, dv, floor_, yT, slow, glide, amp_k, freq, ph, fa, fa2, heave, cp, sn, hov, root[3], ax[3], up[3];
  int i;
  S->t += dt;
  S->om += (om_t - S->om) * cm_decay(4, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h);
  memset(&B, 0, sizeof B);
  B.fr.s = S; B.fr.hc = hc; B.fr.hs = hs; B.fr.fn = terrain; B.fr.user = user;
  /* speed: a big flier cannot go slower than its wings will carry it */
  vT = cm_clamp(inp->speed, ch->fly_hover ? 0 : ch->fly_vmin, ch->fly_vmax); dv = cm_clamp(vT - S->v, -ch->fly_acc * dt, ch->fly_acc * dt);
  S->a += (dv / dt - S->a) * cm_decay(12, dt); S->v += dv;
  floor_ = cm_ter(&B.fr, S->x, 0); yT = floor_ + cm_clamp(inp->has_height ? inp->height : ch->fly_height, ch->fly_low, 40);
  S->fly_vy += (cm_clamp((yT - S->y) * 1.3, -ch->fly_sink, ch->fly_climb) - S->fly_vy) * cm_decay(3, dt);
  S->y = fmax(S->y + S->fly_vy * dt, floor_ + ch->fly_low * 0.8); S->last_y = S->y; S->g_ref.x = floor_; S->standing = 0;
  /* how hard the wings work: more to climb and to fly slowly, less at speed or coming down, where a glider stops beating */
  slow = ch->fly_hover ? 1 - 0.4 * S->v / ch->fly_vmax : 1 - (S->v - ch->fly_vmin) / (ch->fly_vmax - ch->fly_vmin);
  S->fly_effort += (cm_clamp(0.35 + 0.5 * slow + 0.6 * S->fly_vy / ch->fly_climb, 0, 1.3) - S->fly_effort) * cm_decay(4, dt);
  glide = ch->fly_glide ? 1 - cm_smooth(0.18, 0.42, S->fly_effort) : 0;
  amp_k = (0.55 + 0.45 * fmin(S->fly_effort, 1)) * (1 - 0.88 * glide); freq = ch->fly_beat * (0.75 + 0.45 * S->fly_effort);
  S->phase = cm_frac(S->phase + dt * freq);
  ph = TAU * S->phase; fa = ch->fly_amp * amp_k * sin(ph) + 0.14 * glide;
  fa2 = ch->fly_amp * amp_k * 1.15 * sin(ph - 0.8) - 0.3 * amp_k * fmax(0, cos(ph)) + 0.05 * glide;
  heave = -ch->fly_heave * amp_k * cos(ph - TAU / 4);          /* the body rises through each downstroke */
  cm_spring_step(&S->pitch, cm_clamp(ch->fly_pitch0 + 0.7 * atan2(S->fly_vy, fmax(S->v, 0.4 * ch->fly_vmax)) + ch->fly_slow_pitch * cm_smooth(0.55, 1, slow), -0.8, 1.0), 5, 1, dt);
  cm_spring_step(&S->bank, cm_clamp(atan(S->v * S->om / G) + 0.25 * S->om, -1.0, 1.0), 6, 1, dt);
  cp = cos(S->pitch.x); sn = sin(S->pitch.x);
  S->x += S->v * dt; S->px += hc * S->v * dt; S->pz += hs * S->v * dt;
  hov = ch->fly_hover ? 1 - cm_smooth(0.05, 0.5, S->v / ch->fly_vmax) : 0;
  set3(root, S->x, S->y + heave + 0.02 * L * hov * sin(TAU * S->t / 1.9), 0.05 * L * hov * sin(TAU * S->t / 2.7));
  set3(ax, cp, sn, 0); set3(up, -sn, cp, 0);
  /* legs: they hang (or are held tucked) under the body and swing back when it speeds up */
  pose->base.legs = ch->legs;
  for (i = 0; i < ch->legs; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    cm_leg_pose *o = &pose->base.leg[i];
    const double *at = ld->attach;
    double len2 = ld->upper + ld->lower, lag = cm_clamp(-0.03 * S->a, -0.2, 0.2) + 0.03 * sin(TAU * S->t / 1.3 + 1.7 * i), foot[3];
    memset(o, 0, sizeof *o);
    set3(o->hip, root[0] + ax[0] * at[0] + up[0] * at[1], root[1] + ax[1] * at[0] + up[1] * at[1], at[2]);
    set3(foot, o->hip[0] + (ch->fly_hang[0] + lag) * len2, o->hip[1] + ch->fly_hang[1] * len2, at[2] + ld->side * 0.3 * fabs(ld->rest[1] - at[2]));
    cm_ik2(o->hip, foot, ld->upper, ld->lower, ld->pole, o->knee, o->ankle);
    copy3(o->ball, o->ankle); o->side = ld->side;
  }
  copy3(B.root, root); copy3(B.fly_ax, ax); copy3(B.fly_up, up); B.pitch = S->pitch.x; B.Tn = TAU * sqrt(L / G); B.idle = hov; B.P = 2.1 * TAU * sqrt(L / G);
  B.gp.run = ch->fly_hover ? 0.3 : 1; B.gp.moving = 1 - hov; B.gp.Tn = B.Tn;
  B.has_aim = inp->has_aim != 0;
  if (B.has_aim) { double a3[3]; set3(a3, inp->aim[0], inp->aim[1], inp->has_aim > 2 ? inp->aim[2] : S->pz); cm_to_l(&B.fr, a3, B.aim); }
  pose->base.pitch = S->pitch.x; pose->base.heading = S->h; pose->base.crouch = S->crouch;
  return body_step(S, ch, inp, st, dt, &B, pose, 1, fa, fa2);
}

/* a point or a direction of the frame the body had when it took hold of a ladder or a ledge, in the world */
static void lf_pt(const double fr[5], double p[3]) { double x = p[0] - fr[0], z = p[2]; set3(p, fr[1] + x * fr[3] - z * fr[4], p[1], fr[2] + x * fr[4] + z * fr[3]); }
static void lf_dir(const double fr[5], double d[3]) { double x = d[0] * fr[3] - d[2] * fr[4], z = d[0] * fr[4] + d[2] * fr[3]; d[0] = x; d[2] = z; }
static void frame_now(const cm_state *S, double fr[5]) { fr[0] = S->x; fr[1] = S->px; fr[2] = S->pz; fr[3] = cos(S->h); fr[4] = sin(S->h); }
static int nearest_rung(const cm_ladder *lad, double y, int kmin) {
  int k0 = (int)floor((y - lad->y0) / lad->spacing + 0.5), best = k0, k;
  double bd = 1e9;
  for (k = k0 - 2; k <= k0 + 2; k++) { double d = fabs(lad->rung(k, lad->user) - y); if (d < bd) { bd = d; best = k; } }
  return best > kmin ? best : kmin;
}
int cm_enter_ladder(cm_state *S, const cm_character *ch, const cm_ladder *ladder) {
  double y;
  int i;
  if (ch->kind != CM_BIPED || !ladder || !ladder->rung) return 0;
  let_go(S);
  S->ladder = ladder; frame_now(S, S->lad_frame);          /* the ladder stands where the body faced it */
  S->mode = CM_MODE_LADDER; S->jump.stage = CM_JUMP_NONE; S->hop.x = S->hop.v = 0; S->air_b = 0; S->om = 0; S->kv[0] = S->kv[1] = 0; S->act = CM_ACT_NONE;
  S->twist.x = S->twist.v = 0;
  y = ladder->y0 + ch->root_height + 0.75; S->lad_y = y;
  for (i = 0; i < 4; i++) {
    S->limb[i].k = nearest_rung(ladder, y + LAD_OFF[i] + (i % 2 ? 0.15 : -0.15) * (i < 2 ? 1 : -1), -99);
    S->limb[i].swinging = 0; S->limb[i].psi = cm_frac(S->phase + LAD_PH[i]);
  }
  S->v = 0;
  return 1;
}
/* the weapons on their way to their stowed places: the rifle across the back, pistols in their holsters */
static void stowed_props(cm_state *S, const cm_character *ch, const double root[3], const double chest[3], const double u[3], const double f[3], double zc, cm_pose *pose) {
  const kit_def *kit = held_kit(S, ch);
  int i;
  pose->n_props = 0;
  if (kit) for (i = 0; i < kit->n; i++) {
    const cm_bulk *Hh = 0;
    int hh = hold_of(S, ch, kit->props[i], &Hh);
    place_t pl = mix_place(stow_place(kit->props[i], i, root, u, f, zc), ready_place(kit->props[i], i, chest, u, f, 0, 0, ch, 0, hh >= 0 ? Hh : 0, 0, 0), S->armed.x);
    cm_prop_pose *w = &pose->prop[pose->n_props++];
    prop_turned(ch, kit->props[i], pl.o, pl.th, pl.z, pl.yaw, hh >= 0 ? Hh->at[hh].fore : 0, pl.roll, w); w->stow = 1 - S->armed.x;
    if (!(S->ammo[i] > 0)) unload(w, ch);
  }
}
/* a climbing biped's pose, from the frame it took hold in to the world */
static void climb_to_world(const double fr[5], cm_pose *pose) {
  int i;
  lf_pt(fr, pose->base.root); lf_pt(fr, pose->chest); lf_pt(fr, pose->head); lf_dir(fr, pose->gaze); lf_dir(fr, pose->u); lf_dir(fr, pose->f);
  for (i = 0; i < 2; i++) {
    cm_leg_pose *l = &pose->base.leg[i];
    lf_pt(fr, l->hip); lf_pt(fr, l->knee); lf_pt(fr, l->ankle); lf_pt(fr, l->heel); lf_pt(fr, l->toe); lf_pt(fr, l->ball);
    lf_pt(fr, pose->arm[i].shoulder); lf_pt(fr, pose->arm[i].elbow); lf_pt(fr, pose->arm[i].hand);
  }
  for (i = 0; i < pose->n_props; i++) {
    cm_prop_pose *pw = &pose->prop[i];
    lf_pt(fr, pw->o); lf_pt(fr, pw->muzzle); lf_pt(fr, pw->body); lf_pt(fr, pw->grip); lf_pt(fr, pw->grip_low); if (pw->has_fore) lf_pt(fr, pw->fore);
    lf_pt(fr, pw->mag_a); lf_pt(fr, pw->mag_b); lf_dir(fr, pw->dir); lf_dir(fr, pw->up);
  }
}
/* Hands and feet each hold a real rung. A limb lets go, reaches for the rung nearest to where it wants to be, and
   the body is carried by the other three. */
static int step_ladder(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, double dt, cm_pose *pose) {
  const cm_ladder *lad = S->ladder;
  cm_input quiet;
  double vc, T, px, pz, pts[4][3], root[3], lean, u[3], f[3], chest[3], head[3], wr[3];
  int moving, i, held[4];
  if (!lad) return -1;
  S->t += dt;
  S->crouch += (0 - S->crouch) * cm_decay(6, dt);
  vc = cm_clamp(inp->speed * 0.3, 0, 1.3);
  S->v += cm_clamp(vc - S->v, -2 * dt, 2 * dt);
  T = 2 * lad->spacing / fmax(S->v, 0.05);
  moving = S->v > 0.03;
  if (moving) S->phase = cm_frac(S->phase + dt / T);
  S->lad_y += S->v * dt;
  px = lad->x - 0.36 + 0.012 * sin(2 * TAU * S->phase); pz = 0.02 * sin(TAU * S->phase);
  for (i = 0; i < 4; i++) {
    int hand = i < 2, side = i % 2 == 0 ? 1 : -1;
    double psi = cm_frac(S->phase + LAD_PH[i]), z = side * (hand ? 0.13 : 0.11), x0 = lad->x;
    if (!S->limb[i].swinging && moving && psi >= LAD_DUTY && S->limb[i].psi < LAD_DUTY) {
      double dur = (1 - LAD_DUTY) * T, want = S->lad_y + S->v * dur + LAD_OFF[i] + S->v * LAD_DUTY * T * 0.5;
      S->limb[i].swinging = 1; S->limb[i].s = 0; S->limb[i].dur = dur; S->limb[i].from = S->limb[i].k; S->limb[i].to = nearest_rung(lad, want, S->limb[i].k + 1);
    }
    S->limb[i].psi = psi;
    set3(pts[i], x0, lad->rung(S->limb[i].k, lad->user), z);
    if (S->limb[i].swinging) {
      S->limb[i].s += dt / S->limb[i].dur;
      if (S->limb[i].s >= 1) {
        cm_event e;
        S->limb[i].k = S->limb[i].to; S->limb[i].swinging = 0; set3(pts[i], x0, lad->rung(S->limb[i].k, lad->user), z);
        memset(&e, 0, sizeof e); e.type = CM_EV_GRIP; e.leg = -1; e.hand = i; cm_event_push(S, &e);
      } else {
        double e = cm_ease(S->limb[i].s, st->snap), arc = sin(PI * S->limb[i].s);
        set3(pts[i], x0 - (hand ? 0.10 : 0.13) * arc * st->step, cm_lerp(lad->rung(S->limb[i].from, lad->user), lad->rung(S->limb[i].to, lad->user), e) + 0.02 * arc, z);
      }
    }
    held[i] = !S->limb[i].swinging;
  }
  S->x = px; S->y = S->lad_y; S->last_y = S->y;
  set3(wr, px, 0, 0); lf_pt(S->lad_frame, wr); S->px = wr[0]; S->pz = wr[2];
  set3(root, px, S->lad_y, pz);
  pose->body = CM_BODY_BIPED; pose->climbing = 1; pose->base.legs = 2; pose->base.heading = S->h;
  for (i = 0; i < 2; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    const cm_foot *F = &ld->foot;
    cm_leg_pose *o = &pose->base.leg[i];
    const double *ball = pts[2 + i];
    double ankle[3], pole[3];
    memset(o, 0, sizeof *o);
    set3(o->hip, root[0] + ld->attach[0], root[1] + ld->attach[1], root[2] + ld->attach[2]);
    set3(ankle, ball[0] - F->fb, ball[1] + F->ah, ball[2]); set3(pole, 0.35, 0.1, ld->side);
    cm_ik2(o->hip, ankle, ld->upper, ld->lower, pole, o->knee, o->ankle);
    set3(o->heel, ball[0] - F->fb - F->hb, ball[1], ball[2]); set3(o->toe, ball[0] + F->toe, ball[1], ball[2]); copy3(o->ball, ball);
    o->planted = held[2 + i]; o->has_foot = 1; o->side = ld->side;
  }
  memset(&quiet, 0, sizeof quiet);
  fire_control(S, ch, &quiet, &CM_STYLE, dt);
  cm_spring_step(&S->lean, 0.15, 12, 1, dt); cm_spring_step(&S->armed, 0, 14, 1, dt); cm_spring_step(&S->pack, 0, 30, 0.4, dt);
  lean = S->lean.x; set3(u, sin(lean), cos(lean), 0); set3(f, cos(lean), -sin(lean), 0);
  set3(chest, root[0] + u[0] * ch->torso_len, root[1] + u[1] * ch->torso_len, root[2] * 0.5);
  set3(head, chest[0] + 0.03, chest[1] + ch->torso_neck + ch->torso_head_r * 0.7, chest[2]);
  for (i = 0; i < 2; i++) {
    int sd = i == 0 ? 1 : -1;
    double sh[3], pole[3];
    set3(sh, chest[0] + u[0] * -0.04, chest[1] + u[1] * -0.04, chest[2] + sd * ch->torso_shoulder_w); set3(pole, -0.4, -1, sd * 0.7);
    copy3(pose->arm[i].shoulder, sh); cm_ik2(sh, pts[i], ch->arm_upper, ch->arm_lower, pole, pose->arm[i].elbow, pose->arm[i].hand); pose->arm[i].side = sd;
  }
  stowed_props(S, ch, root, chest, u, f, chest[2], pose);
  copy3(pose->base.root, root); pose->lean = lean; copy3(pose->chest, chest); copy3(pose->head, head); set3(pose->gaze, cos(0.5), sin(0.5), 0); copy3(pose->u, u); copy3(pose->f, f);
  climb_to_world(S->lad_frame, pose);
  return 0;
}

int cm_grab_ledge(cm_state *S, const cm_character *ch, const double edge[3]) {
  double x, z;
  cm_event e;
  if (ch->kind != CM_BIPED || (S->mode != CM_MODE_GROUND && S->mode != CM_MODE_LADDER)) return 0;
  let_go(S);
  frame_now(S, S->lad_frame);
  x = edge[0] - S->lad_frame[1]; z = edge[2] - S->lad_frame[2];
  S->mode = CM_MODE_LEDGE; S->jump.stage = CM_JUMP_NONE; S->hop.x = S->hop.v = 0; S->air_b = 0; S->om = 0; S->kv[0] = S->kv[1] = 0; S->mv[0] = S->mv[1] = 0;
  S->act = CM_ACT_NONE; S->twist.x = S->twist.v = 0; S->has_vl = 0;
  S->ledge.ex = S->lad_frame[0] + x * S->lad_frame[3] + z * S->lad_frame[4]; S->ledge.ey = edge[1]; S->ledge.up = 0; S->ledge.t = 0;
  S->ledge.sw.x = cm_clamp(0.12 * S->v, 0, 0.5); S->ledge.sw.v = 0;
  S->v = 0; S->a = 0;
  memset(&e, 0, sizeof e); e.type = CM_EV_GRAB; e.leg = -1; cm_event_push(S, &e);
  return 1;
}
/* ------------------------------------------------------------------------------------------------------------
   In the water: a body that swims, and fish. On land with no legs: a snake, a worm and a blob.
   Ports of toSwim, stepSwimBody, stepFish, stepWorm and stepBlob in js/core.js. */
void cm_to_swim(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, double vy, double y) {
  double v = S->v, wy = cm_water_at(S, S->px, S->pz);
  (void)ch;
  let_go(S); S->act = CM_ACT_NONE;
  S->mode = CM_MODE_SWIM; memset(&S->swim, 0, sizeof S->swim); S->swim.on = 1; S->swim.vy = vy; S->swim.pit.x = 0.10;
  S->jump.stage = CM_JUMP_NONE; S->hop.x = S->hop.v = 0; S->reach_drop = 0; S->air_b = 0;
  S->y = S->last_y = y; S->v = v; S->standing = 0; S->has_vl = 0; S->stun = 0; S->wade = 1;
  if (vy < -1) {
    cm_event e;
    memset(&e, 0, sizeof e); e.type = CM_EV_SPLASH; e.leg = -1; set3(e.pos, S->px, wy, S->pz); e.speed = -vy; e.drop = wy - terrain(S->px, S->pz, user);
    cm_event_push(S, &e);
  }
}
static int ground_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose);
/* A person in deep water: treading upright when still, a crawl along the surface when moving, under it with dive. */
static int step_swim_body(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  double k = ch->L / 0.92, he, om_t, hc, hs, wy, floor_y, deep, d_out, shallow, P, va, pit, cp, sn, th, up2, top_of, top, bot, under, dive, yT, Lm, lift, go, pT;
  double u[3], f[3], tread, bob_y, root[3], chest[3], ha, head[3], roll, fr5[5];
  cm_input quiet;
  int i;
  S->t += dt; S->swim.t += dt;
  he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0;
  om_t = inp->has_heading ? cm_clamp(he * 2.5, -1.3, 1.3) : cm_clamp(inp->steer, -1, 1) * 1.3;
  S->om += (om_t - S->om) * cm_decay(4, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h);
  wy = cm_water_at(S, S->px, S->pz); floor_y = terrain(S->px, S->pz, user); deep = wy - floor_y; d_out = cm_float_depth(ch) - 0.22 * ch->torso_len;
  /* the bottom has come up (or the water gone): on its feet again, the legs taking what is left of the motion */
  if (deep < d_out && (S->swim.pit.x < 0.45 || deep < 0.6 * d_out)) {
    double y0 = S->y, v0 = S->v, vy0 = S->swim.vy;
    S->swim.on = 0; cm_leave_ladder(S, ch, terrain, user);
    S->v = v0; S->standing = 0; S->hop.x = cm_clamp(y0 - (S->g_ref.x + ch->root_height), -0.45 * ch->root_height, 0.6 * ch->root_height); S->hop.v = cm_clamp(vy0, -2, 2); S->t -= dt;
    return ground_step(S, ch, inp, st, terrain, user, dt, pose);
  }
  /* how hard it swims, and the stroke: one arm, then the other */
  shallow = cm_smooth(d_out, cm_float_depth(ch) + 0.35 * k, deep);
  S->swim.k += (cm_clamp(inp->speed, 0, ch->swim_v) / ch->swim_v * (0.35 + 0.65 * shallow) - S->swim.k) * cm_decay(2.2, dt);
  P = cm_lerp(1.9, 1.15, S->swim.k) * sqrt(k); va = S->v;
  S->phase = cm_frac(S->phase + dt / P);
  S->v += 1.6 * (S->swim.k * ch->swim_v * (1 + 0.30 * cos(2 * TAU * S->phase)) - S->v) * dt;
  S->a += ((S->v - va) / dt - S->a) * cm_decay(30, dt);
  /* up and down: the water pushed aside, the weight, the water's drag, and what the swimmer adds to keep its place */
  pit = S->swim.pit.x; cp = cos(pit); sn = sin(pit); th = 0.24 * k; up2 = ch->torso_len + ch->torso_neck + 2 * ch->torso_head_r;
  top_of = cp * up2 + 0.5 * th * fabs(sn); top = S->y + top_of; bot = S->y - fmax(cp, 0) * ch->root_height - 0.5 * th * fabs(sn);
  under = cm_clamp((wy - bot) / (top - bot), 0, 1); dive = cm_clamp(inp->dive, 0, fmax(0, deep - 0.6 * k));
  yT = dive > 0.25 * k ? wy - dive : wy + cm_lerp(0.22, 0.13, fabs(sn)) * k - top_of;
  Lm = (0.30 + 0.45 * fmax(S->swim.k, 0.4)) * G * under;
  lift = cm_clamp(G * (1 - under / ch->swim_density) + 10 * (yT - S->y) - 5 * S->swim.vy, -Lm, Lm);
  S->swim.vy += (G * (under / ch->swim_density - 1) + lift - under * (cm_lerp(0.9, 2.4, fabs(sn)) * S->swim.vy * fabs(S->swim.vy) + 1.2 * S->swim.vy)) * dt;
  S->swim.work = fabs(lift) / G;
  S->y += S->swim.vy * dt;
  if (S->y < floor_y + 0.30 * k) { S->y = floor_y + 0.30 * k; S->swim.vy = fmax(S->swim.vy, 0); }
  S->last_y = S->y; S->g_ref.x = floor_y; S->standing = 0; S->swim.sub = under;
  /* lying along the surface when under way, upright when not; nose down to go down */
  go = cm_smooth(0.10, 0.45, S->v / ch->swim_v) * shallow; pT = cm_lerp(0.10, 1.30, go);
  if (dive > 0.25 * k) pT += cm_clamp((S->y - yT) * 1.2, -0.5, 0.5) * go;
  cm_spring_step(&S->swim.pit, pT, 4.5, 1, dt);
  S->x += S->v * dt; S->px += hc * S->v * dt; S->pz += hs * S->v * dt;
  cm_spring_step(&S->lean, 0, 10, 1, dt); cm_spring_step(&S->flinch, 0, 14, 0.5, dt); cm_spring_step(&S->armed, 0, 14, 1, dt); cm_spring_step(&S->pack, 0, 30, 0.4, dt);
  memset(&quiet, 0, sizeof quiet); fire_control(S, ch, &quiet, &CM_STYLE, dt);
  /* the body */
  pit = S->swim.pit.x; cp = cos(pit); sn = sin(pit);
  set3(u, sn, cp, 0); set3(f, cp, -sn, 0); tread = 1 - go; bob_y = 0.02 * k * tread * sin(TAU * 2 * S->phase);
  set3(root, S->x, S->y + bob_y, 0); axpy3(root, u, ch->torso_len, chest); ha = pit - 0.62 * sn * go;
  set3(head, chest[0] + sin(ha) * (ch->torso_neck + ch->torso_head_r * 0.7), chest[1] + cos(ha) * (ch->torso_neck + ch->torso_head_r * 0.7), 0);
  roll = 0.45 * go * sin(TAU * S->phase);
  pose->body = CM_BODY_BIPED; pose->swimming = 1; pose->base.legs = 2; pose->base.heading = S->h; pose->base.pitch = 0; pose->base.crouch = 0; pose->lean = pit; pose->pack = 0;
  copy3(pose->base.root, root); copy3(pose->chest, chest); copy3(pose->head, head); set3(pose->gaze, cos(0.25 * tread), sin(0.25 * tread), 0); copy3(pose->u, u); copy3(pose->f, f);
  for (i = 0; i < 2; i++) {
    int sd = i == 0 ? 1 : -1;
    double q = cm_frac(S->phase + 0.5 * i), al, dp, lat, a2, sh[3], crawl[3], sc, scull[3], tgt[3], pole[3];
    set3(sh, chest[0] + u[0] * -0.04 + f[0] * sd * ch->torso_shoulder_w * sin(roll), chest[1] + u[1] * -0.04 + f[1] * sd * ch->torso_shoulder_w * sin(roll), chest[2] + sd * ch->torso_shoulder_w * cos(roll));
    /* the pull under the body, from as far ahead as the arm goes to the hip; then back over the water, elbow high */
    if (q < 0.55) { a2 = q / 0.55; al = cm_lerp(0.60, -0.50, cm_smooth(0, 1, a2)); dp = 0.10 + 0.26 * sin(PI * a2); lat = 0.10; }
    else { a2 = (q - 0.55) / 0.45; al = cm_lerp(-0.50, 0.60, cm_smooth(0, 1, a2)); dp = 0.02 - 0.16 * sin(PI * a2); lat = 0.22; }
    set3(crawl, sh[0] + u[0] * al * k + f[0] * dp * k, sh[1] + u[1] * al * k + f[1] * dp * k, sh[2] + sd * lat * k);
    /* treading: the hands scull out and in, in front of the chest */
    sc = sin(TAU * S->swim.t / (1.1 * sqrt(k)) + i * PI);
    set3(scull, sh[0] + u[0] * -0.12 * k + f[0] * (0.26 + 0.04 * sc) * k, sh[1] + u[1] * -0.12 * k + f[1] * (0.26 + 0.04 * sc) * k, sh[2] + sd * (0.26 + 0.14 * sc) * k);
    lerp3(scull, crawl, go, tgt);
    set3(pole, f[0] * -0.5 + u[0] * -0.3, f[1] * -0.5 + u[1] * -0.3, sd * 0.9);
    copy3(pose->arm[i].shoulder, sh); pose->arm[i].side = sd;
    cm_ik2(sh, tgt, ch->arm_upper, ch->arm_lower, pole, pose->arm[i].elbow, pose->arm[i].hand);
  }
  for (i = 0; i < 2; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    cm_leg_pose *l = &pose->base.leg[i];
    double hip[3], beat, push, kk, reach, dl[3], ankle[3], pole[3], fd[3], fl, fd2[3], fl2, perp[3], bl;
    set3(hip, root[0] + f[0] * ld->attach[0] + u[0] * ld->attach[1], root[1] + f[1] * ld->attach[0] + u[1] * ld->attach[1], root[2] + ld->attach[2]);
    /* under way the legs beat, three beats to an arm's stroke; treading they push down by turns, knees coming up */
    beat = sin(TAU * 3 * S->phase + i * PI); push = sin(TAU * S->swim.t / (0.9 * sqrt(k)) + i * PI);
    kk = cm_lerp(0.42 * push + 0.20, 0.26 * beat, go); reach = cm_lerp(0.80 + 0.12 * push, 0.95 - 0.04 * beat, go) * (ld->upper + ld->lower);
    set3(dl, u[0] * -cos(kk) + f[0] * sin(kk), u[1] * -cos(kk) + f[1] * sin(kk), 0);
    axpy3(hip, dl, reach, ankle);
    set3(pole, f[0], f[1], ld->side * 0.2);
    copy3(l->hip, hip);
    cm_ik2(hip, ankle, ld->upper, ld->lower, pole, l->knee, l->ankle);
    sub3(l->ankle, l->knee, fd); fl = len3(fd); if (fl == 0) fl = 1; set3(fd, fd[0] / fl, fd[1] / fl, fd[2] / fl);
    set3(fd2, fd[0] * cm_lerp(0.75, 1, go) + f[0] * cm_lerp(0.65, 0, go), fd[1] * cm_lerp(0.75, 1, go) + f[1] * cm_lerp(0.65, 0, go), fd[2] * cm_lerp(0.75, 1, go));      /* toes pointed when beating, feet flat when treading */
    fl2 = len3(fd2); if (fl2 == 0) fl2 = 1; set3(fd2, fd2[0] / fl2, fd2[1] / fl2, fd2[2] / fl2);
    bl = sqrt(ld->foot.fb * ld->foot.fb + ld->foot.ah * ld->foot.ah);
    axpy3(l->ankle, fd2, bl, l->ball);
    set3(perp, -fd2[1], fd2[0], 0); axpy3(l->ankle, perp, -ld->foot.hb, l->heel); axpy3(l->ball, fd2, ld->foot.toe, l->toe);
    l->planted = 0; l->has_target = 0; l->has_foot = 1; l->side = ld->side;
  }
  stowed_props(S, ch, root, chest, u, f, 0, pose);
  fr5[0] = S->x; fr5[1] = S->px; fr5[2] = S->pz; fr5[3] = hc; fr5[4] = hs;
  climb_to_world(fr5, pose);
  pose->base.v = S->v; pose->base.period = P; pose->base.stride = S->v * P; pose->base.duty = 0.55; pose->base.turn = S->om;
  return 0;
}

/* A fish: a wave of bending that runs down the body and grows towards the tail, one beat for every stretch of water
   of a fixed share of its length. With no water given it is in water everywhere; where the water is too shallow it
   lies on its side. Inputs: speed, steer or heading, depth (metres above the bottom), dart, bite, die. */
static int step_fish(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  double L = ch->L, wy, kv, om_max, he, om_t, hc, hs, floor_y, r, room, vt, va, fq, vy, cpi, spi, cr, sr, kw, live, amp, seg, raw[CM_MAX_SPINE + 1][3], wr = 0, wi = 0, sway;
  double ci, ct, cx, cz, root[3], ax[3], up[3], lat[3], tl[3], tll, hov, brake, opn, pb[3], db[3], fr5[5];
  int n = ch->fish_n, i, k, strand, darting, c0, i25, i42;
  if (!S->fish.on) { memset(&S->fish, 0, sizeof S->fish); S->fish.on = 1; S->fish.turn = 1; }
  S->t += dt;
  if (inp->die && !S->fish.dead) { cm_event e; S->fish.dead = 1; memset(&e, 0, sizeof e); e.type = CM_EV_DIE; e.leg = -1; cm_event_push(S, &e); }
  wy = S->water ? S->water(S->px, S->pz, S->water_user) : 1e9;
  kv = cm_clamp(S->v / ch->vmax, 0, 1);
  om_max = cm_lerp(4.0, 2.2, kv); he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0;
  om_t = S->fish.dead ? 0 : inp->has_heading ? cm_clamp(he * 4, -om_max, om_max) : cm_clamp(inp->steer, -1, 1) * om_max;
  S->om += (om_t - S->om) * cm_decay(8, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h);
  floor_y = terrain(S->px, S->pz, user); r = 0.5 * ch->fish_deep * L; room = wy - floor_y; strand = room < 2.2 * r;
  S->fish.vm += ((S->fish.dead ? 0 : cm_clamp(inp->speed, 0, strand ? 0.08 * ch->vmax : ch->vmax)) - S->fish.vm) * cm_decay(strand ? 8 : 3, dt);      /* aground it can only flap itself along */
  if (inp->dart && !strand && !S->fish.dead && S->fish.dart <= 0) { cm_event e; S->fish.dart = 0.35; S->fish.turn = S->om < 0 ? -1 : 1; memset(&e, 0, sizeof e); e.type = CM_EV_DART; e.leg = -1; cm_event_push(S, &e); }
  darting = S->fish.dart > 0; vt = darting ? ch->fish_burst * ch->vmax : S->fish.vm; va = S->v;
  if (darting) S->fish.dart -= dt;
  /* the beat: as often as the speed asks, a fixed stretch of water a beat; hanging still, slow and small */
  fq = S->fish.dead ? 0 : strand ? 3 : fmax(ch->fish_idle, fmax(vt, S->v) / (ch->fish_stride * L));
  S->phase = cm_frac(S->phase + fq * dt);
  S->v += (darting ? 12 : 3) * (vt * (1 + 0.2 * cos(2 * TAU * S->phase)) - S->v) * dt;
  S->a += ((S->v - va) / dt - S->a) * cm_decay(30, dt);
  if (strand) { S->fish.vy -= G * dt; S->y += S->fish.vy * dt; if (S->y < floor_y + 0.5 * ch->fish_wide * L) { S->y = floor_y + 0.5 * ch->fish_wide * L; S->fish.vy = 0; } vy = 0; }
  else {
    double yT = S->fish.dead ? wy - 0.4 * r : cm_clamp(floor_y + (inp->has_depth ? inp->depth : fmin(0.5 * room, 3 * L)), floor_y + r, wy - r);
    double vyM = S->fish.dead ? 0.25 : 0.5 * ch->vmax * (0.3 + 0.7 * fmin(1, S->v / (0.3 * ch->vmax) + 0.3));
    vy = cm_clamp((yT - S->y) * 2.5, -vyM, vyM);
    S->y = cm_clamp(S->y + vy * dt, floor_y + (S->fish.dead ? 0.5 * ch->fish_wide * L : r), fmax(wy - (S->fish.dead ? 0.4 * r : r), floor_y + r)); S->fish.vy = 0;
  }
  S->last_y = S->y; S->g_ref.x = floor_y; S->standing = 0;
  cm_spring_step(&S->pitch, S->fish.dead || strand ? 0 : cm_clamp(atan2(vy, fmax(S->v, 0.25 * ch->vmax)), -0.9, 0.9), 8, 1, dt);
  cm_spring_step(&S->bank, S->fish.dead ? PI : strand ? 1.45 : cm_clamp(S->v * S->om / G * 1.2, -0.6, 0.6), S->fish.dead ? 2 : 8, 1, dt);
  cm_spring_step(&S->fish.bend, cm_clamp(S->om * 0.22, -0.7, 0.7) + (darting ? 1.1 * S->fish.turn * sin(PI * cm_clamp(1 - S->fish.dart / 0.35, 0, 1)) : 0), 14, 0.8, dt);
  cm_spring_step(&S->jaw, 0, 18, 0.6, dt);
  if (inp->bite && !S->fish.dead) S->jaw.v += 22;
  cpi = cos(S->pitch.x); spi = sin(S->pitch.x); cr = cos(S->bank.x); sr = sin(S->bank.x);
  S->x += S->v * cpi * dt; S->px += hc * S->v * cpi * dt; S->pz += hs * S->v * cpi * dt;
  /* the body: links of one length, each turned from the line of travel by the wave where it is, and by the turn */
  kw = fmax(kv, cm_clamp(vt / ch->vmax, 0, 1)); live = 1 - st->still;
  amp = S->fish.dead ? 0 : ch->fish_amp * (strand ? 0.5 : cm_lerp(0.22 * live, 0.6 + 0.4 * kw, cm_smooth(0.02, 0.15, kw)) + 0.4 * cm_clamp((vt - S->v) / ch->vmax, 0, 1));
  seg = L / n; set3(raw[0], 0, 0, 0);
  for (i = 0; i < n; i++) {
    double s2 = (i + 0.5) / n, en = ch->fish_wave > 1.4 ? 0.45 + 0.55 * s2 : 0.10 + 0.90 * s2 * s2;
    double th = amp * en * sin(TAU * (S->phase - ch->fish_wave * s2)) + S->fish.bend.x * (s2 - 0.35);
    set3(raw[i + 1], raw[i][0] - seg * cos(th), 0, raw[i][2] - seg * sin(th));
    en *= i == n - 1 ? 1 + ch->fish_tail * n : 1; wr += en * cos(TAU * ch->fish_wave * s2); wi += en * sin(TAU * ch->fish_wave * s2);
  }
  sway = seg * amp * sqrt(wr * wr + wi * wi);
  /* carried at the point a third of the way along, where the body is heaviest */
  ci = 0.35 * n; c0 = (int)floor(ci); ct = ci - c0; cx = cm_lerp(raw[c0][0], raw[c0 + 1][0], ct); cz = cm_lerp(raw[c0][2], raw[c0 + 1][2], ct);
  set3(root, S->x, S->y, 0); set3(ax, cpi, spi, 0); set3(up, -spi * cr, cpi * cr, -sr); set3(lat, spi * sr, -cpi * sr, cr);
#define FAT(dst, fw, u2, z) set3(dst, root[0] + ax[0] * (fw) + up[0] * (u2) + lat[0] * (z), root[1] + ax[1] * (fw) + up[1] * (u2) + lat[1] * (z), root[2] + up[2] * (u2) + lat[2] * (z))
  for (i = 0; i <= n; i++) FAT(pose->spine[i], raw[i][0] - cx, 0, raw[i][2] - cz);
#undef FAT
  sub3(pose->spine[n], pose->spine[n - 1], tl); tll = len3(tl); if (tll == 0) tll = 1;
  hov = 1 - cm_smooth(0.05, 0.4, kv); brake = cm_clamp((S->v - vt) / ch->vmax, 0, 1);
  opn = S->fish.dead ? 1.2 : 0.30 + 0.55 * hov * (0.6 + 0.4 * live * sin(TAU * S->t * 1.6)) + 0.9 * brake;
  i25 = (int)floor(0.25 * n); i42 = (int)floor(0.42 * n);
  lerp3(pose->spine[i25], pose->spine[i25 + 1], 0.25 * n - i25, pb); lerp3(pose->spine[i42], pose->spine[i42 + 1], 0.42 * n - i42, db);
  pose->body = CM_BODY_FISH; pose->n_spine = n; pose->swimming = !strand; pose->base.legs = 0; pose->base.pitch = S->pitch.x; pose->roll = S->bank.x; pose->base.heading = S->h; pose->base.crouch = 0;
  copy3(pose->base.root, root); copy3(pose->axis, ax); copy3(pose->up, up);
  /* the fins: tail, back, right, left, each from its root to its tip */
  copy3(pose->fins[0][0], pose->spine[n]); axpy3(pose->spine[n], tl, ch->fish_tail * L / tll, pose->fins[0][1]);
  axpy3(db, up, 0.5 * ch->fish_deep * L, pose->fins[1][0]);
  set3(pose->fins[1][1], db[0] + up[0] * (0.5 + ch->fish_fin) * ch->fish_deep * L + ax[0] * -0.10 * L, db[1] + up[1] * (0.5 + ch->fish_fin) * ch->fish_deep * L + ax[1] * -0.10 * L, db[2] + up[2] * (0.5 + ch->fish_fin) * ch->fish_deep * L + ax[2] * -0.10 * L);
  for (k = 0; k < 2; k++) {
    double sd = k == 0 ? 1 : -1, *b = pose->fins[2 + k][0], *e2 = pose->fins[2 + k][1];
    set3(b, pb[0] + lat[0] * sd * 0.45 * ch->fish_wide * L + up[0] * -0.25 * ch->fish_deep * L, pb[1] + lat[1] * sd * 0.45 * ch->fish_wide * L + up[1] * -0.25 * ch->fish_deep * L, pb[2] + lat[2] * sd * 0.45 * ch->fish_wide * L + up[2] * -0.25 * ch->fish_deep * L);
    set3(e2, b[0] + ax[0] * -0.15 * L * cos(opn) + lat[0] * sd * 0.15 * L * sin(opn) + up[0] * -0.03 * L, b[1] + ax[1] * -0.15 * L * cos(opn) + lat[1] * sd * 0.15 * L * sin(opn) + up[1] * -0.03 * L,
         b[2] + ax[2] * -0.15 * L * cos(opn) + lat[2] * sd * 0.15 * L * sin(opn) + up[2] * -0.03 * L);
  }
  lerp3(pose->spine[0], pose->spine[1], 0.8, pose->eye); axpy3(pose->eye, up, 0.16 * ch->fish_deep * L, pose->eye);
  copy3(pose->mouth, pose->spine[0]); pose->jaw = cm_clamp(S->jaw.x, 0, 1);
  pose->n_mounts = 1; memset(&pose->mount[0], 0, sizeof pose->mount[0]);
  copy3(pose->mount[0].joint, pose->spine[1]); copy3(pose->mount[0].base, pose->spine[1]); copy3(pose->mount[0].tip, pose->spine[0]); copy3(pose->mount[0].dir, ax);
  fr5[0] = S->x; fr5[1] = S->px; fr5[2] = S->pz; fr5[3] = hc; fr5[4] = hs;
  if (inp->bite && !S->fish.dead) {
    cm_event e; double w0[3];
    copy3(w0, pose->spine[0]); lf_pt(fr5, w0);
    memset(&e, 0, sizeof e); e.type = CM_EV_BITE; e.leg = -1; copy3(e.pos, w0); set3(e.vel, hc * cpi, spi, hs * cpi);
    cm_event_push(S, &e);
  }
  /* to the world */
  lf_pt(fr5, pose->base.root); lf_dir(fr5, pose->axis); lf_dir(fr5, pose->up);
  for (i = 0; i <= n; i++) lf_pt(fr5, pose->spine[i]);
  for (i = 0; i < 4; i++) { lf_pt(fr5, pose->fins[i][0]); lf_pt(fr5, pose->fins[i][1]); }
  lf_pt(fr5, pose->eye); lf_pt(fr5, pose->mouth);
  lf_pt(fr5, pose->mount[0].joint); lf_pt(fr5, pose->mount[0].base); lf_pt(fr5, pose->mount[0].tip); lf_dir(fr5, pose->mount[0].dir);
  pose->base.v = S->v; pose->base.period = fq > 0 ? 1 / fq : 0; pose->base.stride = fq > 0 ? S->v / fq : 0; pose->base.duty = 1; pose->base.turn = S->om; pose->flex = 2 * sway;
  return 0;
}

/* the head's path: points a fixed step apart, the newest first; d0 is how far the head is past the newest */
static void trail_at(const cm_state *S, double hc, double hs, double s2, double o[2]) {
  const double (*T)[2] = S->worm.trail;
  double ds = S->worm.ds, d0 = S->worm.d0, q, t;
  int k;
  if (s2 <= 0) { o[0] = S->px - s2 * hc; o[1] = S->pz - s2 * hs; return; }                 /* ahead of the head: straight on */
  if (s2 <= d0) { o[0] = cm_lerp(S->px, T[0][0], s2 / d0); o[1] = cm_lerp(S->pz, T[0][1], s2 / d0); return; }
  q = (s2 - d0) / ds; k = (int)floor(q); if (k > S->worm.n_trail - 2) k = S->worm.n_trail - 2; t = q - k;
  o[0] = cm_lerp(T[k][0], T[k + 1][0], t); o[1] = cm_lerp(T[k][1], T[k + 1][1], t);
}
/* a point on the path, sT behind the head, off to its left-hand side */
static void trail_pt(const cm_state *S, double hc, double hs, double sT, double off, double o[3]) {
  double c[2], f[2], b2[2], tx, tz, tl;
  trail_at(S, hc, hs, sT, c); trail_at(S, hc, hs, sT - 0.5 * S->worm.ds, f); trail_at(S, hc, hs, sT + 0.5 * S->worm.ds, b2);
  tx = f[0] - b2[0]; tz = f[1] - b2[1]; tl = sqrt(tx * tx + tz * tz); if (tl == 0) tl = 1;
  set3(o, c[0] - off * tz / tl, 0, c[1] + off * tx / tl);
}
/* A snake (worm_side 1) or a worm (0). Inputs: speed, steer or heading, bite (a snake's strike), die. */
static int step_worm(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  double L = ch->L, seg, kv, om_max, he, om_t, hc, hs, va, vT, aM, adv, sq = 0, limp, live, idle, lam, r0, a = ch->worm_amp, lift, hd[3], hl, up[3], latv[3], ll, tq, fq, stride_now;
  double (*sp)[3] = pose->spine;
  int n = ch->worm_n, i, k, M2 = 4 * n + 6, ci;
  seg = L / n;
  if (!S->worm.on) { memset(&S->worm, 0, sizeof S->worm); S->worm.on = 1; S->worm.ds = 0.5 * seg; }
  S->t += dt;
  if (inp->die && !S->worm.dead) { cm_event e; S->worm.dead = 1; memset(&e, 0, sizeof e); e.type = CM_EV_DIE; e.leg = -1; cm_event_push(S, &e); }
  kv = cm_clamp(S->v / ch->vmax, 0, 1); om_max = (ch->worm_side ? cm_lerp(2.2, 1.4, kv) : 0.9) * (S->v < 0.02 * ch->vmax ? 0.6 : 1);
  he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0;
  om_t = S->worm.dead ? 0 : inp->has_heading ? cm_clamp(he * 4, -om_max, om_max) : cm_clamp(inp->steer, -1, 1) * om_max;
  S->om += (om_t - S->om) * cm_decay(8, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h); va = S->v; vT = S->worm.dead || S->worm.strike > 0 ? 0 : cm_clamp(inp->speed, 0, ch->vmax); aM = 2.5 * ch->vmax;
  S->v += cm_clamp(vT - S->v, -aM * dt, aM * dt); S->a += ((S->v - va) / dt - S->a) * cm_decay(30, dt);
  adv = S->v * dt; S->x += adv; S->px += hc * adv; S->pz += hs * adv; S->worm.u += adv;
  /* the path the head has taken, laid down a step at a time */
  if (M2 > CM_MAX_TRAIL) M2 = CM_MAX_TRAIL;
  if (!S->worm.n_trail) { for (k = 0; k < M2; k++) { S->worm.trail[k][0] = S->px - (k + 1) * S->worm.ds * hc; S->worm.trail[k][1] = S->pz - (k + 1) * S->worm.ds * hs; } S->worm.n_trail = M2; S->worm.d0 = S->worm.ds; }
  S->worm.d0 = sqrt((S->px - S->worm.trail[0][0]) * (S->px - S->worm.trail[0][0]) + (S->pz - S->worm.trail[0][1]) * (S->pz - S->worm.trail[0][1]));
  while (S->worm.d0 >= 2 * S->worm.ds) {
    double nx = S->worm.trail[0][0] + (S->px - S->worm.trail[0][0]) * S->worm.ds / S->worm.d0, nz = S->worm.trail[0][1] + (S->pz - S->worm.trail[0][1]) * S->worm.ds / S->worm.d0;
    memmove(S->worm.trail[1], S->worm.trail[0], (size_t)(S->worm.n_trail - 1) * sizeof S->worm.trail[0]);
    S->worm.trail[0][0] = nx; S->worm.trail[0][1] = nz; S->worm.d0 -= S->worm.ds;
  }
  if (S->worm.d0 < 1e-9) S->worm.d0 = 1e-9;
  /* a strike: the front of the body straightens and the head shoots forward, then draws back */
  if (inp->bite && ch->worm_strike != 0 && !S->worm.dead && S->worm.strike <= 0) { S->worm.strike = 0.42; S->worm.struck = 0; }
  if (S->worm.strike > 0) { double qs; S->worm.strike -= dt; qs = cm_clamp(1 - S->worm.strike / 0.42, 0, 1); sq = cm_smooth(0.18, 0.36, qs) * (1 - cm_smooth(0.45, 1, qs)); }
  cm_spring_step(&S->jaw, sq > 0.3 ? 1 : 0, 30, 0.7, dt);
  cm_spring_step(&S->worm.limp, S->worm.dead ? 1 : 0, 4, 1, dt);
  limp = cm_clamp(S->worm.limp.x, 0, 1); live = (1 - st->still) * (1 - limp); idle = (1 - cm_smooth(0.03, 0.2, kv)) * live;
  lam = L / ch->worm_waves; r0 = ch->worm_thick * L;
  if (ch->worm_side) {
    /* bends that stay where they are on the ground: the offset to the side depends only on how far along the path a
       point is, not on when. The head swings least. A strike takes the bends out of the front. */
    double A = ch->worm_amp * L, kap = 1 / sqrt(1 + 0.5 * pow(TAU * A / lam, 2)), s0 = -ch->worm_strike * L * sq, sA = 0, P[3], prev[3] = { 0, 0, 0 };
#define OFF_AT(sT, sg) (A * (0.25 + 0.75 * cm_smooth(0, 0.3, (sg))) * (1 - 0.8 * sq * (1 - cm_smooth(0.2, 0.6, (sg)))) * (1 - 0.5 * limp) * sin(TAU * (S->worm.u - (sT)) / lam))
    for (i = 0; i <= n; i++) {
      double sg = (double)i / n;
      if (i == 0) { sA = s0; trail_pt(S, hc, hs, sA, OFF_AT(sA, 0.0), P); }
      else {
        double dxp, dzp, dl;
        sA += seg * kap;
        for (k = 0; k < 2; k++) { trail_pt(S, hc, hs, sA, OFF_AT(sA, sg), P); sA += seg - sqrt(pow(P[0] - prev[0], 2) + pow(P[2] - prev[2], 2)); }
        trail_pt(S, hc, hs, sA, OFF_AT(sA, sg), P);
        dxp = P[0] - prev[0]; dzp = P[2] - prev[2]; dl = sqrt(dxp * dxp + dzp * dzp); if (dl == 0) dl = 1;
        set3(P, prev[0] + dxp * seg / dl, 0, prev[2] + dzp * seg / dl);      /* links keep their length exactly */
      }
      pose->radii[i] = r0 * (sg < 0.08 ? cm_lerp(0.85, 1, sg / 0.08) : sg < 0.6 ? 1 : cm_lerp(1, 0.22, (sg - 0.6) / 0.4));
      copy3(sp[i], P); copy3(prev, P);
    }
#undef OFF_AT
    fq = S->v / lam; stride_now = lam; S->phase = cm_frac(S->worm.u / lam);
  } else {
    /* squeezing along: a link's length is 1 + amp sin(wave), the wave running back along the body; the short, thick
       links stand still on the ground, so the body's speed is amp x wavelength x waves a second */
    double quest;
    fq = S->v / (a * lam); S->phase = cm_frac(S->phase + fq * dt); stride_now = a * lam;
    quest = 0.05 * L * idle * sin(TAU * S->t / 2.3);
    for (i = 0; i <= n; i++) {
      double xi = i * seg, th = TAU * (xi / lam - S->phase), sg2 = (double)i / n, strc = 1 + a * sin(th) * (1 - 0.6 * limp);
      trail_pt(S, hc, hs, xi - a * lam / TAU * cos(th) * (1 - 0.6 * limp), quest * pow(1 - cm_smooth(0, 0.3, sg2), 2), sp[i]);
      pose->radii[i] = r0 * (sg2 < 0.1 ? cm_lerp(0.7, 1, sg2 / 0.1) : sg2 > 0.85 ? cm_lerp(1, 0.55, (sg2 - 0.85) / 0.15) : 1) / sqrt(strc);
    }
  }
  /* on the ground, the head carried a little above it (higher when it stops to look about, and to strike) */
  lift = ch->worm_head * L * (0.5 + 0.5 * idle + 0.8 * sq) * (1 - limp);
  for (i = 0; i <= n; i++) { double sg3 = (double)i / n; sp[i][1] = terrain(sp[i][0], sp[i][2], user) + pose->radii[i] + lift * pow(1 - cm_smooth(0, ch->worm_side ? 0.22 : 0.3, sg3), 2); }
  sub3(sp[0], sp[1], hd); hl = len3(hd); if (hl == 0) hl = 1; set3(hd, hd[0] / hl, hd[1] / hl, hd[2] / hl);
  set3(up, 0, 1, 0); set3(latv, hd[1] * up[2] - hd[2] * up[1], hd[2] * up[0] - hd[0] * up[2], hd[0] * up[1] - hd[1] * up[0]);
  ll = len3(latv); if (ll == 0) ll = 1; set3(latv, latv[0] / ll, latv[1] / ll, latv[2] / ll);
  ci = (int)floor(0.4 * n);
  pose->body = CM_BODY_WORM; pose->n_spine = n; pose->base.legs = 0; pose->base.pitch = 0; pose->base.heading = S->h; pose->base.crouch = 0;
  copy3(pose->base.root, sp[ci]); copy3(pose->axis, hd); copy3(pose->up, up); copy3(pose->side, latv);
  axpy3(sp[0], hd, pose->radii[0], pose->mouth);
  /* a snake's tongue comes out now and then, more often when it has stopped */
  tq = cm_frac(S->t / (1.3 + 1.2 * kv));
  pose->tongue = ch->worm_side && !S->worm.dead && sq < 0.05 && tq < 0.25 ? 0.045 * L * sin(PI * tq / 0.25) * (0.75 + 0.25 * sin(TAU * 9 * S->t)) * (1 - st->still) : 0;
  if (S->worm.strike > 0 && !S->worm.struck && sq > 0.95) {
    cm_event e;
    S->worm.struck = 1; memset(&e, 0, sizeof e); e.type = CM_EV_BITE; e.leg = -1; copy3(e.pos, pose->mouth); copy3(e.vel, hd);
    cm_event_push(S, &e);
  }
  S->y = S->last_y = pose->base.root[1]; S->g_ref.x = terrain(S->px, S->pz, user); S->standing = S->v < 0.02 * ch->vmax;
  lerp3(sp[0], sp[1], 0.25, pose->eye); axpy3(pose->eye, up, 0.55 * pose->radii[0], pose->eye);
  pose->jaw = cm_clamp(S->jaw.x, 0, 1);
  pose->n_mounts = 1; memset(&pose->mount[0], 0, sizeof pose->mount[0]);
  copy3(pose->mount[0].joint, sp[1]); copy3(pose->mount[0].base, sp[1]); copy3(pose->mount[0].tip, sp[0]); copy3(pose->mount[0].dir, hd);
  pose->base.v = S->v; pose->base.period = fq > 0 ? 1 / fq : 0; pose->base.stride = stride_now; pose->base.duty = 1; pose->base.turn = S->om;
  return 0;
}

/* A blob: a handful of points drawn back to their places in its own shape (shape matching).
   Inputs: speed, steer or heading, jump (a hop: 1, or the part of a full one), bite, die. */
static int step_blob(cm_state *S, const cm_character *ch, const cm_input *inp, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  static double Q[CM_BLOB_N][3];
  static int have_q = 0;
  double r = ch->blob_r, rp = 0.42 * r, om_max = 2.4, he, om_t, hc, hs, vT, launch = 0, h, c[3] = { 0, 0, 0 }, vc[3] = { 0, 0, 0 }, floor_y, va, ext[3] = { 0, 0, 0 }, size[3], eye_m[3], latv[3];
  int N = CM_BLOB_N, i, j, k, nsub, sub2, on_g = 0, was_air;
  if (!have_q) {
    static const double AX[6][3] = { { 1, 0, 0 }, { -1, 0, 0 }, { 0, 1, 0 }, { 0, -1, 0 }, { 0, 0, 1 }, { 0, 0, -1 } };
    double kq = 1 / sqrt(3.0);
    int a, b, cc, m = 6;
    memcpy(Q, AX, sizeof AX);
    for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2) for (cc = -1; cc <= 1; cc += 2) { set3(Q[m], a * kq, b * kq, cc * kq); m++; }
    have_q = 1;
  }
  if (!S->blob.on) {
    double g0 = terrain(S->px, S->pz, user);
    memset(&S->blob, 0, sizeof S->blob); S->blob.on = 1;
    for (i = 0; i < N; i++) set3(S->blob.x[i], S->px + (r - rp) * Q[i][0], g0 + r + (r - rp) * Q[i][1], S->pz + (r - rp) * Q[i][2]);
  }
  S->t += dt;
  if (inp->die && !S->blob.dead) { cm_event e; S->blob.dead = 1; memset(&e, 0, sizeof e); e.type = CM_EV_DIE; e.leg = -1; cm_event_push(S, &e); }
  he = inp->has_heading ? cm_wrap_pi(inp->heading - S->h) : 0;
  om_t = S->blob.dead ? 0 : inp->has_heading ? cm_clamp(he * 4, -om_max, om_max) : cm_clamp(inp->steer, -1, 1) * om_max;
  S->om += (om_t - S->om) * cm_decay(6, dt); S->h = cm_wrap_pi(S->h + S->om * dt);
  hc = cos(S->h); hs = sin(S->h); vT = S->blob.dead ? 0 : cm_clamp(inp->speed, 0, ch->vmax);
  /* a hop: it gathers itself flat, then throws itself up and forward */
  if (inp->jump != 0 && !S->blob.dead && S->blob.hop_t <= 0 && S->blob.air < 0.05) S->blob.hop_t = 0.16;
  if (S->blob.hop_t > 0) { S->blob.hop_t -= dt; if (S->blob.hop_t <= 0) launch = 1.25 * sqrt(2 * G * ch->blob_hop * r * (inp->jump == 0 ? 1 : cm_clamp(inp->jump, 0.3, 1))); }
  cm_spring_step(&S->blob.flat, S->blob.dead ? 0.45 : S->blob.hop_t > 0 ? 0.4 : 0, 22, 0.8, dt);
  nsub = (int)ceil(dt * 120 - 1e-6); if (nsub < 1) nsub = 1; h = dt / nsub;
  for (sub2 = 0; sub2 < nsub; sub2++) {
    double vf, cr, sr, fl, wd, q[CM_BLOB_N][3], Apq[3][3] = { { 0, 0, 0 }, { 0, 0, 0 }, { 0, 0, 0 } }, qq, A[3][3], det, vs, gv, far = 0, drive;
    set3(c, 0, 0, 0); set3(vc, 0, 0, 0);
    for (i = 0; i < N; i++) for (k = 0; k < 3; k++) { c[k] += S->blob.x[i][k] / N; vc[k] += S->blob.v[i][k] / N; }
    /* it rolls on its skin: the shape turns about the axis across the way it is going, as fast as the ground goes by */
    vf = vc[0] * hc + vc[2] * hs;
    S->blob.roll = cm_wrap_pi(S->blob.roll - vf / r * h);
    cr = cos(S->blob.roll); sr = sin(S->blob.roll); fl = 1 - S->blob.flat.x; wd = 1 / sqrt(fl);
    for (i = 0; i < N; i++) {
      /* the shape's own point: rolled, flattened if it is gathering itself (and that much wider), turned to the heading */
      double x1 = (Q[i][0] * cr - Q[i][1] * sr) * wd, y1 = (Q[i][0] * sr + Q[i][1] * cr) * fl, z1 = Q[i][2] * wd;
      set3(q[i], (r - rp) * (x1 * hc - z1 * hs), (r - rp) * y1, (r - rp) * (x1 * hs + z1 * hc));
      for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) Apq[j][k] += (S->blob.x[i][j] - c[j]) * q[i][k];
    }
    /* how the whole body is squashed or stretched just now (the points' places against the shape's), its volume kept */
    qq = N * (r - rp) * (r - rp) / 3;
    for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) A[j][k] = Apq[j][k] / qq;
    det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
    vs = 1 / cbrt(cm_clamp(det, 0.2, 5)); gv = ch->blob_give;
    for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) { A[j][k] = A[j][k] * vs - (j == k ? 1 : 0); far += A[j][k] * A[j][k]; }
    far = sqrt(far); gv *= far > 0.9 ? 0.9 / far : 1;      /* (only so far out of shape: beyond that it is drawn back in full) */
    for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) A[j][k] = gv * A[j][k] + (j == k ? 1 : 0);
    /* it drives itself along while any of it is on the ground */
    drive = on_g > 0 || (sub2 == 0 && S->blob.air < 0.5) ? cm_clamp((vT - vf) * 5, -0.8 * G, 0.8 * G) : 0;
    on_g = 0;
    for (i = 0; i < N; i++) {
      double *X = S->blob.x[i], *V = S->blob.v[i], *qg = q[i], g[3], gy;
      int low;
      set3(g, c[0] + A[0][0] * qg[0] + A[0][1] * qg[1] + A[0][2] * qg[2], c[1] + A[1][0] * qg[0] + A[1][1] * qg[1] + A[1][2] * qg[2], c[2] + A[2][0] * qg[0] + A[2][1] * qg[1] + A[2][2] * qg[2]);
      gy = terrain(X[0], X[2], user) + rp; low = X[1] <= gy + 0.02 * r;
      for (k = 0; k < 3; k++) V[k] += (ch->blob_stiff * (g[k] - X[k]) - ch->blob_damp * (V[k] - vc[k])) * h;
      V[1] -= G * h;
      V[0] += drive * hc * h; V[2] += drive * hs * h; if (low) on_g++;
      if (launch > 0 && sub2 == 0) { V[1] += launch; V[0] += 0.5 * vT * hc; V[2] += 0.5 * vT * hs; }
      X[0] += V[0] * h; X[1] += V[1] * h; X[2] += V[2] * h;
      gy = terrain(X[0], X[2], user) + rp;
      if (X[1] < gy) {
        /* the ground: no going into it, and a grip on it - sideways across the way it rolls, altogether when it is dead */
        double vl, grip, vfp;
        X[1] = gy; if (V[1] < 0) V[1] = 0;
        vl = -V[0] * hs + V[2] * hc; grip = cm_decay(S->blob.dead ? 14 : 9, h); vfp = V[0] * hc + V[2] * hs;
        vl -= vl * grip; if (S->blob.dead || vT < 0.02) vfp -= vfp * cm_decay(S->blob.dead ? 10 : 4, h);
        V[0] = vfp * hc - vl * hs; V[2] = vfp * hs + vl * hc;
      }
    }
    if (launch > 0 && sub2 == 0) { cm_event e; memset(&e, 0, sizeof e); e.type = CM_EV_JUMP; e.leg = -1; cm_event_push(S, &e); }
  }
  set3(c, 0, 0, 0); set3(vc, 0, 0, 0);
  for (i = 0; i < N; i++) for (k = 0; k < 3; k++) { c[k] += S->blob.x[i][k] / N; vc[k] += S->blob.v[i][k] / N; }
  /* in the air, and coming down */
  was_air = S->blob.air > 0.5; floor_y = terrain(c[0], c[2], user);
  if (on_g == 0) { S->blob.air = fmin(1, S->blob.air + dt / 0.05); S->blob.vy_top = fmin(S->blob.vy_top, vc[1]); }
  else {
    if (was_air) {
      cm_event e;
      memset(&e, 0, sizeof e); e.type = CM_EV_IMPACT; e.leg = -1; e.speed = -S->blob.vy_top; e.drop = S->blob.vy_top * S->blob.vy_top / (2 * G); e.hard = cm_clamp(-S->blob.vy_top / sqrt(2 * G * 6 * r), 0, 1.5);
      cm_event_push(S, &e);
    }
    S->blob.air = 0; S->blob.vy_top = 0;
  }
  va = S->v; S->v = vc[0] * hc + vc[2] * hs; S->a += ((S->v - va) / dt - S->a) * cm_decay(30, dt);
  S->blob.dist += S->v * dt; S->phase = cm_frac(S->blob.dist / (TAU * r));
  S->px = c[0]; S->pz = c[2]; S->x += S->v * dt; S->y = S->last_y = c[1]; S->g_ref.x = floor_y; S->standing = fabs(S->v) < 0.03;
  /* how tall, long and wide it is just now */
  for (i = 0; i < N; i++) {
    double dxb = S->blob.x[i][0] - c[0], dzb = S->blob.x[i][2] - c[2];
    ext[0] = fmax(ext[0], fabs(dxb * hc + dzb * hs)); ext[1] = fmax(ext[1], fabs(S->blob.x[i][1] - c[1])); ext[2] = fmax(ext[2], fabs(-dxb * hs + dzb * hc));
  }
  set3(size, ext[0] + rp, ext[1] + rp, ext[2] + rp); set3(latv, -hs, 0, hc);
  cm_spring_step(&S->jaw, 0, 18, 0.6, dt);
  if (inp->bite && !S->blob.dead) {
    cm_event e;
    S->jaw.v += 22; memset(&e, 0, sizeof e); e.type = CM_EV_BITE; e.leg = -1; set3(e.pos, c[0] + hc * size[0], c[1], c[2] + hs * size[0]); set3(e.vel, hc, 0, hs);
    cm_event_push(S, &e);
  }
  set3(eye_m, c[0] + hc * 0.72 * size[0], c[1] + 0.35 * size[1], c[2] + hs * 0.72 * size[0]);
  pose->body = CM_BODY_BLOB; pose->base.legs = 0; pose->base.pitch = 0; pose->base.heading = S->h; pose->base.crouch = 0;
  copy3(pose->base.root, c); set3(pose->axis, hc, 0, hs); set3(pose->up, 0, 1, 0); copy3(pose->side, latv);
  for (i = 0; i < N; i++) copy3(pose->blob_pts[i], S->blob.x[i]);
  pose->blob_r = rp; copy3(pose->blob_size, size); copy3(pose->eye, eye_m);
  set3(pose->eyes[0], eye_m[0] + latv[0] * 0.3 * r, eye_m[1], eye_m[2] + latv[2] * 0.3 * r); set3(pose->eyes[1], eye_m[0] - latv[0] * 0.3 * r, eye_m[1], eye_m[2] - latv[2] * 0.3 * r);
  set3(pose->mouth, eye_m[0] + hc * 0.2 * r, eye_m[1] - 0.4 * r, eye_m[2] + hs * 0.2 * r); pose->jaw = cm_clamp(S->jaw.x, 0, 1);
  pose->n_mounts = 1; memset(&pose->mount[0], 0, sizeof pose->mount[0]);
  copy3(pose->mount[0].joint, c); copy3(pose->mount[0].base, c); copy3(pose->mount[0].tip, pose->mouth); set3(pose->mount[0].dir, hc, 0, hs);
  pose->base.v = S->v; pose->base.period = fabs(S->v) > 0.02 ? TAU * r / fabs(S->v) : 0; pose->base.stride = TAU * r; pose->base.duty = 1; pose->base.turn = S->om;
  return 0;
}

static int ground_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  cm_bctx B;
  memset(&B, 0, sizeof B);
  cm_ground_core(S, ch, inp, st, terrain, user, dt, &pose->base, &B);
  if (S->mode == CM_MODE_SWIM && S->swim.on) return step_swim_body(S, ch, inp, st, terrain, user, dt, pose);      /* it has floated off its feet */
  return body_step(S, ch, inp, st, dt, &B, pose, 0, 0, 0);
}
/* Hanging by the hands with the feet against the wall. climb (or jump) pulls up: chin to the edge, chest over, a knee
   up, stand. drop lets go. */
static int step_ledge(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  double k = ch->L / 0.92, ex = S->ledge.ex, ey = S->ledge.ey, q = 0, dur, a, b, c, sway, lean, u[3], f[3], top[2], cx, cy, chest[3], root[3], head[3], hr, off, wr[3], swx;
  cm_input quiet;
  cm_event ev;
  int i;
  S->t += dt; S->ledge.t += dt;
  S->crouch += (0 - S->crouch) * cm_decay(6, dt);
  memset(&quiet, 0, sizeof quiet);
  if (!S->ledge.up) {
    if (inp->drop) {
      cm_leave_ladder(S, ch, terrain, user);
      memset(&ev, 0, sizeof ev); ev.type = CM_EV_DROP; ev.leg = -1; cm_event_push(S, &ev);
      return ground_step(S, ch, &quiet, st, terrain, user, dt, pose);
    }
    if ((inp->climb || inp->jump) && S->ledge.t > 0.25) { S->ledge.up = 1; S->ledge.t = 0; }
  }
  dur = 1.5 * sqrt(k);
  if (S->ledge.up) q = fmin(S->ledge.t / dur, 1);
  cm_spring_step(&S->ledge.sw, 0, 5.5, 0.25, dt);              /* the swing left over from arriving dies away */
  swx = S->ledge.sw.x;
  /* where the chest is, and how far the back leans: hanging; pulled up; over the edge; standing on top */
  a = cm_smooth(0, 0.38, q); b = cm_smooth(0.33, 0.62, q); c = cm_smooth(0.56, 1, q); sway = 0.02 * sin(TAU * S->t / 2.6) * (1 - a);
  lean = cm_lerp(cm_lerp(cm_lerp(0.10, 0.36, a), 0.62, b), 0.06, c) - 0.5 * swx * (1 - a);
  set3(u, sin(lean), cos(lean), 0); set3(f, cos(lean), -sin(lean), 0);
  top[0] = ex + 0.22 * k + u[0] * ch->torso_len; top[1] = ey + ch->root_height + u[1] * ch->torso_len;
  cx = cm_lerp(cm_lerp(cm_lerp(ex - 0.20 * k, ex - 0.13 * k, a), ex + 0.10 * k, b), top[0], c) - 0.3 * swx * (1 - a);
  cy = cm_lerp(cm_lerp(cm_lerp(ey - 0.43 * k, ey + 0.10 * k, a), ey + 0.56 * k, b), top[1], c) + sway;
  set3(chest, cx, cy, 0); set3(root, cx - u[0] * ch->torso_len, cy - u[1] * ch->torso_len, 0);
  hr = ch->torso_neck + ch->torso_head_r * 0.7;
  set3(head, chest[0] + sin(lean * 0.4) * hr, chest[1] + cos(lean * 0.4) * hr, 0);
  pose->body = CM_BODY_BIPED; pose->climbing = 1; pose->base.legs = 2; pose->base.heading = S->h;
  /* hands: on the lip, pressing down on it as the body comes over, and off it at the end */
  off = cm_smooth(0.68, 0.92, q);
  for (i = 0; i < 2; i++) {
    int sd = i == 0 ? 1 : -1;
    double sh[3], grip[3], loose[3], hand[3], p0[3], p1[3], pole[3];
    set3(sh, chest[0] + u[0] * -0.04, chest[1] + u[1] * -0.04, sd * ch->torso_shoulder_w);
    set3(grip, ex - 0.01, ey + 0.02, sd * 0.17); set3(loose, sh[0] + 0.05, sh[1] - 0.50 * k, sd * 0.24); lerp3(grip, loose, off, hand);
    set3(p0, -0.3, -1, sd * 0.6); set3(p1, -0.8, 0.6, sd * 0.7); lerp3(p0, p1, b * (1 - off), pole);
    copy3(pose->arm[i].shoulder, sh); cm_ik2(sh, hand, ch->arm_upper, ch->arm_lower, pole, pose->arm[i].elbow, pose->arm[i].hand); pose->arm[i].side = sd;
  }
  /* feet: toes on the wall while hanging and pulling; then one foot up onto the top, then the other */
  for (i = 0; i < 2; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    const cm_foot *F = &ld->foot;
    cm_leg_pose *o = &pose->base.leg[i];
    double wall[3], on, upp[3], ball[3], ankle[3], pole[3], mid[3], end[3];
    memset(o, 0, sizeof *o);
    set3(o->hip, root[0] + ld->attach[0], root[1] + ld->attach[1], ld->attach[2]);
    set3(wall, ex - 0.03 - F->toe, o->hip[1] - cm_lerp(0.95, 0.74, a) * ch->L + (i ? 0.05 : 0) * k - 0.25 * swx, ld->attach[2]);
    wall[0] -= 0.35 * fmax(0, swx);
    on = cm_smooth(i ? 0.62 : 0.40, i ? 0.86 : 0.64, q); set3(upp, ex + (i ? 0.20 : 0.10) * k + (i ? 0.02 : 0.04), ey, ld->rest[1]);
    lerp3(wall, upp, on, ball); ball[1] += 0.16 * k * sin(PI * on); ball[0] -= 0.12 * k * sin(PI * on);
    set3(ankle, ball[0] - F->fb, ball[1] + F->ah, ball[2]); set3(pole, 1, 0.2, ld->side * 0.4);
    cm_ik2(o->hip, ankle, ld->upper, ld->lower, pole, mid, end);
    if (mid[0] > ex - 0.09 * k && mid[1] < ey) {               /* a knee that would go into the wall turns outwards instead */
      double lo = 0, hi = 1.45, km[3], ke[3];
      int j;
      for (j = 0; j < 7; j++) { double ph = 0.5 * (lo + hi); set3(pole, cos(ph), 0.2, ld->side * (0.4 + sin(ph))); cm_ik2(o->hip, ankle, ld->upper, ld->lower, pole, km, ke); if (km[0] > ex - 0.09 * k) lo = ph; else hi = ph; }
      set3(pole, cos(hi), 0.2, ld->side * (0.4 + sin(hi))); cm_ik2(o->hip, ankle, ld->upper, ld->lower, pole, mid, end);
    }
    copy3(o->knee, mid); copy3(o->ankle, end);
    set3(o->heel, ball[0] - F->fb - F->hb, ball[1], ball[2]); set3(o->toe, ball[0] + F->toe, ball[1], ball[2]); copy3(o->ball, ball);
    o->planted = on <= 0 || on >= 1; o->has_foot = 1; o->side = ld->side;
  }
  fire_control(S, ch, &quiet, &CM_STYLE, dt);
  cm_spring_step(&S->lean, lean, 12, 1, dt); cm_spring_step(&S->armed, 0, 14, 1, dt); cm_spring_step(&S->pack, 0, 30, 0.4, dt);
  stowed_props(S, ch, root, chest, u, f, 0, pose);
  S->x = root[0]; S->y = root[1]; S->last_y = S->y;
  set3(wr, root[0], 0, 0); lf_pt(S->lad_frame, wr); S->px = wr[0]; S->pz = wr[2];
  copy3(pose->base.root, root); pose->lean = lean; copy3(pose->chest, chest); copy3(pose->head, head);
  set3(pose->gaze, cos(0.45 * (1 - c)), sin(0.45 * (1 - c)), 0); copy3(pose->u, u); copy3(pose->f, f);
  climb_to_world(S->lad_frame, pose);
  if (q >= 1) {                                                /* on its feet on the top: the ground code takes over */
    cm_leave_ladder(S, ch, terrain, user);
    memset(&ev, 0, sizeof ev); ev.type = CM_EV_TOP; ev.leg = -1; cm_event_push(S, &ev);
  }
  return 0;
}

/* ------------------------------------------------------------------------------------------------ the ragdoll
   Stage 4b. A port of ragdollStart, stepRagdoll and ragPose in js/core.js. */

static double rag_d2(const cm_ragdoll *R, const cm_rag_link *c) {
  const cm_particle *a = &R->P[c->a], *b = &R->P[c->b];
  double x = a->p[0] - b->p[0], y = a->p[1] - b->p[1], z = c->has_dz ? c->dz : a->z - b->z;
  return sqrt(x * x + y * y + z * z);
}
static double rag_cross(const cm_particle *a, const cm_particle *b, const cm_particle *c) { return (b->p[0] - a->p[0]) * (c->p[1] - b->p[1]) - (b->p[1] - a->p[1]) * (c->p[0] - b->p[0]); }
typedef struct { cm_ragdoll *R; double vx0, vy0, dt0, L; } rag_build;
static int rb_add(rag_build *b, const double pos[3], double r, double w) {
  cm_particle *q = &b->R->P[b->R->n];
  q->p[0] = pos[0]; q->p[1] = pos[1]; q->z = pos[2]; q->r = r; q->w = w; q->hit = 0;
  q->q[0] = q->p[0] - b->vx0 * b->dt0; q->q[1] = q->p[1] - b->vy0 * b->dt0;
  return b->R->n++;
}
static void rb_link(rag_build *b, cm_rag_link *list, int *n, int pa, int pb, int has_dz, double dz, double rest) {
  cm_rag_link *c = &list[(*n)++];
  c->a = pa; c->b = pb; c->has_dz = has_dz; c->dz = dz;
  c->rest = rest != 0 ? rest : rag_d2(b->R, c);
}
#define RB_BONE(pa, pb) rb_link(b, R->bones, &R->n_bones, pa, pb, 0, 0, 0)
#define RB_MIN(pa, pb, f) rb_link(b, R->mins, &R->n_mins, pa, pb, 0, 0, f)
/* the joint keeps bending the way it bends now */
static void rb_sign(rag_build *b, int pa, int pb, int pc, int dflt) {
  cm_ragdoll *R = b->R;
  cm_rag_sign *g = &R->signs[R->n_signs++];
  double cr = rag_cross(&R->P[pa], &R->P[pb], &R->P[pc]);
  g->a = pa; g->b = pb; g->c = pc; g->sign = fabs(cr) > 1e-3 * b->L * b->L ? (cr > 0 ? 1 : -1) : dflt;
}
/* hip: which body particle each leg hangs from (0: all from one, given) */
static void rb_legs(rag_build *b, const cm_character *ch, const cm_pose *p, const int *hip_of, double knee_r, double foot_r, int bend_default) {
  cm_ragdoll *R = b->R;
  int i;
  for (i = 0; i < p->base.legs; i++) {
    const cm_leg_pose *l = &p->base.leg[i];
    const cm_leg_def *ld = &ch->leg[i];
    double len = ld->upper + ld->lower, an[3];
    int hip = hip_of[i];
    R->knee[i] = rb_add(b, l->knee, knee_r, 0.6);
    copy3(an, l->ankle); if (!ld->has_foot) an[1] += foot_r;
    R->ankle[i] = rb_add(b, an, foot_r, 0.8);
    rb_link(b, R->bones, &R->n_bones, hip, R->knee[i], 1, ld->attach[2] - l->knee[2], ld->upper);     /* the hip sits at its body particle, offset sideways */
    RB_BONE(R->knee[i], R->ankle[i]);
    rb_link(b, R->mins, &R->n_mins, hip, R->ankle[i], 1, ld->attach[2] - l->ankle[2], 0.3 * len);
    if (fabs(ld->rest[1] - ld->attach[2]) < 0.3 * len) rb_sign(b, hip, R->knee[i], R->ankle[i], bend_default);      /* legs splayed sideways have no bend side in this plane */
    if (ld->has_foot) {
      const cm_foot *F = &ld->foot;
      double fl = F->fb + F->toe, tp[3];
      set3(tp, l->toe[0], l->toe[1] + 0.4 * F->ah, l->toe[2]);
      R->toe[i] = rb_add(b, tp, 0.45 * F->ah, 1.2);
      RB_BONE(R->ankle[i], R->toe[i]); rb_sign(b, R->knee[i], R->ankle[i], R->toe[i], 1);
      /* the ankle stays between about 65 and 150 degrees */
      RB_MIN(R->knee[i], R->toe[i], sqrt(ld->lower * ld->lower + fl * fl - 2 * ld->lower * fl * cos(1.15)));
      rb_link(b, R->maxs, &R->n_maxs, R->knee[i], R->toe[i], 0, 0, sqrt(ld->lower * ld->lower + fl * fl - 2 * ld->lower * fl * cos(2.6)));
    }
  }
}
static void inv_pt(const double fr[5], double p[3]) { double x = p[0] - fr[1], z = p[2] - fr[2]; set3(p, fr[0] + x * fr[3] + z * fr[4], p[1], -x * fr[4] + z * fr[3]); }
static void inv_dir(const double fr[5], double d[3]) { double x = d[0] * fr[3] + d[2] * fr[4], z = -d[0] * fr[4] + d[2] * fr[3]; d[0] = x; d[2] = z; }
static void limp_from(cm_limp *Lc, double (*pts)[3], int n, double r) {
  int i;
  Lc->n = n; Lc->on = 1; Lc->r = r;
  for (i = 0; i < n; i++) { copy3(Lc->p[i], pts[i]); copy3(Lc->q[i], pts[i]); if (i) { double d[3]; sub3(pts[i], pts[i - 1], d); Lc->seg[i - 1] = len3(d); } }
}

/* Hand the body, as it was in its last pose, to its ragdoll. */
static void ragdoll_start(cm_state *S, const cm_character *ch, const cm_input *inp) {
  static cm_pose loc;
  cm_pose *p = &loc;
  cm_ragdoll *R = &S->rag;
  rag_build bb, *b = &bb;
  double L = ch->L, sc = sqrt(L / 0.92), wi[3], imp[2];
  int i, k, hip_of[CM_MAX_LEGS];
  memset(R, 0, sizeof *R);
  if (S->mode == CM_MODE_LADDER || S->mode == CM_MODE_LEDGE) memcpy(R->frame, S->lad_frame, sizeof R->frame); else frame_now(S, R->frame);
  R->h = S->h; R->aim = S->aim.x; R->tw = S->twist.x;
  /* the last pose, back in the frame it was worked out in */
  *p = S->last;
  inv_pt(R->frame, p->base.root); inv_pt(R->frame, p->chest); inv_pt(R->frame, p->head); inv_pt(R->frame, p->back); inv_pt(R->frame, p->front); inv_dir(R->frame, p->gaze);
  for (i = 0; i < p->base.legs; i++) { cm_leg_pose *l = &p->base.leg[i]; inv_pt(R->frame, l->knee); inv_pt(R->frame, l->ankle); inv_pt(R->frame, l->toe); }
  for (i = 0; i < 2; i++) { inv_pt(R->frame, p->arm[i].shoulder); inv_pt(R->frame, p->arm[i].elbow); inv_pt(R->frame, p->arm[i].hand); inv_pt(R->frame, p->mount[i].joint); }
  for (i = 0; i < p->n_props; i++) { inv_pt(R->frame, p->prop[i].o); inv_pt(R->frame, p->prop[i].muzzle); }
  for (i = 0; i < p->n_claws; i++) { cm_claw_pose *c = &p->claw[i]; inv_pt(R->frame, c->shoulder); inv_pt(R->frame, c->elbow); inv_pt(R->frame, c->wrist); inv_pt(R->frame, c->tip); }
  for (i = 0; i < p->n_tail_pts; i++) inv_pt(R->frame, p->tail_pts[i]);
  b->R = R; b->L = L; b->dt0 = 1.0 / 120;
  b->vy0 = S->jump.stage == CM_JUMP_AIR ? S->jump.vy : 0; b->vx0 = S->mode == CM_MODE_GROUND ? S->v : 0;
  R->legs = p->base.legs;
  if (ch->kind == CM_BIPED) {
    R->root = rb_add(b, p->base.root, 0.11, 0.25); R->chest = rb_add(b, p->chest, 0.15, 0.3); R->head = rb_add(b, p->head, 0.115, 0.9);
    RB_BONE(R->root, R->chest); RB_BONE(R->chest, R->head);
    RB_MIN(R->root, R->head, 0.86 * (rag_d2(R, &R->bones[0]) + rag_d2(R, &R->bones[1])));
    for (i = 0; i < CM_MAX_LEGS; i++) hip_of[i] = R->root;
    rb_legs(b, ch, p, hip_of, 0.07, 0.075, -1);
    for (i = 0; i < 2; i++) {
      R->elbow[i] = rb_add(b, p->arm[i].elbow, 0.055, 1); R->hand[i] = rb_add(b, p->arm[i].hand, 0.05, 1.3);
      RB_BONE(R->chest, R->elbow[i]); RB_BONE(R->elbow[i], R->hand[i]); rb_sign(b, R->chest, R->elbow[i], R->hand[i], 1);
      RB_MIN(R->chest, R->hand[i], 0.2 * (ch->arm_upper + ch->arm_lower)); RB_MIN(R->chest, R->knee[i], 0.9 * ch->torso_len);
      R->arm_sh_z[i] = p->arm[i].shoulder[2]; R->arm_side[i] = p->arm[i].side;
    }
    R->n_props = p->n_props;
    for (k = 0; k < p->n_props; k++) {                         /* whatever is in the hands is let go and falls on its own */
      const cm_prop_pose *w = &p->prop[k];
      double zm = (w->o[2] + w->muzzle[2]) / 2, a3[3], b3[3];
      R->prop_kind[k] = w->kind; R->prop_s[k] = -1;
      if (w->stow > 0.5) continue;
      set3(a3, w->o[0], w->o[1], zm); set3(b3, w->muzzle[0], w->muzzle[1], zm);
      R->prop_s[k] = rb_add(b, a3, 0.035, 1); R->prop_m[k] = rb_add(b, b3, 0.03, 1); RB_BONE(R->prop_s[k], R->prop_m[k]);
      R->P[R->prop_s[k]].q[1] -= 0.8 * b->dt0; R->P[R->prop_m[k]].q[0] -= 0.6 * b->dt0; R->P[R->prop_m[k]].q[1] -= 1.6 * b->dt0;
    }
    R->upper[0] = R->chest; R->upper[1] = R->head; R->n_upper = 2; R->center[0] = R->root; R->n_center = 1;
  } else if (ch->kind == CM_MECH) {
    double pr[3];
    copy3(pr, p->chest);
    R->root = rb_add(b, p->base.root, 0.3, 0.3); R->chest = rb_add(b, pr, ch->pod_r, 0.25); RB_BONE(R->root, R->chest);
    for (i = 0; i < CM_MAX_LEGS; i++) hip_of[i] = R->root;
    rb_legs(b, ch, p, hip_of, 0.3, 0.26, 1);
    for (i = 0; i < 2; i++) { RB_MIN(R->chest, R->knee[i], 0.6 * ch->pod_h); R->mount_z[i] = p->mount[i].joint[2]; R->mount_side[i] = p->mount[i].side; }
    R->n_mounts = p->n_mounts;
    R->upper[0] = R->chest; R->n_upper = 1; R->center[0] = R->root; R->n_center = 1;
  } else if (ch->kind == CM_QUAD) {
    int mid = ch->has_beast && ch->beast_mid;
    R->back = rb_add(b, p->back, 0.15, 0.3); R->front = rb_add(b, p->front, 0.15, 0.3); R->head = rb_add(b, p->head, 0.09, 0.9);
    RB_BONE(R->back, R->front); RB_BONE(R->front, R->head);
    RB_MIN(R->back, R->head, 0.88 * (rag_d2(R, &R->bones[0]) + rag_d2(R, &R->bones[1])));
    R->gaze_off = atan2(p->gaze[1], p->gaze[0]) - atan2(p->head[1] - p->front[1], p->head[0] - p->front[0]);
    R->mid = -1;
    if (mid) { R->mid = rb_add(b, p->base.root, 0.15, 0.3); RB_BONE(R->back, R->mid); RB_BONE(R->mid, R->front); }
    for (i = 0; i < ch->legs; i++) hip_of[i] = mid ? R->mid : ch->leg[i].attach[0] < 0 ? R->back : R->front;
    rb_legs(b, ch, p, hip_of, 0.05, 0.045, 1);
    R->upper[0] = R->front; R->upper[1] = R->head; R->n_upper = 2; R->center[0] = R->back; R->center[1] = R->front; R->n_center = 2;
  } else {
    double m3[3];
    R->back = rb_add(b, p->back, 0.5, 0.3); R->front = rb_add(b, p->front, 0.5, 0.3);
    set3(m3, (p->back[0] + p->front[0]) / 2, (p->back[1] + p->front[1]) / 2, 0);
    R->mid = rb_add(b, m3, 0.5, 0.3);
    RB_BONE(R->back, R->mid); RB_BONE(R->mid, R->front); RB_BONE(R->back, R->front);
    for (i = 0; i < ch->legs; i++) { double ax = ch->leg[i].attach[0]; hip_of[i] = ax > 0.3 ? R->front : ax < -0.3 ? R->back : R->mid; }
    rb_legs(b, ch, p, hip_of, 0.13, 0.06, 1);
    R->upper[0] = R->front; R->upper[1] = R->mid; R->n_upper = 2; R->center[0] = R->mid; R->n_center = 1;
  }
  /* limp chains start from where those parts were */
  R->n_claws = p->n_claws;
  for (i = 0; i < p->n_claws; i++) {
    double c4[4][3];
    copy3(c4[0], p->claw[i].shoulder); copy3(c4[1], p->claw[i].elbow); copy3(c4[2], p->claw[i].wrist); copy3(c4[3], p->claw[i].tip);
    limp_from(&R->claw[i], c4, 4, 0.05); R->claw_side[i] = p->claw[i].side;
  }
  if (p->n_tail_pts) limp_from(&R->tail, p->tail_pts, p->n_tail_pts, ch->has_beast ? 0.03 : 0.05);
  /* the blow: a push on the upper body, scaled so that big and small bodies fall alike */
  if (inp->die > 1) copy3(wi, inp->die_impulse); else set3(wi, -2.4 * R->frame[3], 1.0, -2.4 * R->frame[4]);     /* given in the world; default: from straight ahead */
  imp[0] = wi[0] * R->frame[3] + wi[2] * R->frame[4]; imp[1] = wi[1];
  for (i = 0; i < R->n_upper; i++) { R->P[R->upper[i]].q[0] -= imp[0] * sc * b->dt0; R->P[R->upper[i]].q[1] -= imp[1] * sc * b->dt0; }
  S->mode = CM_MODE_RAGDOLL; S->jump.stage = CM_JUMP_NONE; S->v = 0; S->om = 0; S->kv[0] = S->kv[1] = 0; S->act = CM_ACT_NONE;
  { cm_event e; memset(&e, 0, sizeof e); e.type = CM_EV_DIE; e.leg = -1; cm_event_push(S, &e); }
}
#undef RB_BONE
#undef RB_MIN

/* move two particles within the plane so that their true distance becomes rest */
static void rag_pull(cm_particle *A, cm_particle *B, double rest, double d) {
  double x = B->p[0] - A->p[0], y = B->p[1] - A->p[1], pl2 = x * x + y * y, k;
  if (pl2 < 0.01 * d * d) return;                              /* almost purely sideways: nothing to do in the plane */
  k = cm_clamp((d - rest) * d / pl2, -0.5, 0.5) / (A->w + B->w);
  A->p[0] += x * k * A->w; A->p[1] += y * k * A->w; B->p[0] -= x * k * B->w; B->p[1] -= y * k * B->w;
}
typedef struct { const double *fr; cm_terrain_fn fn; void *user; } rag_ground;
static double rg_at(const rag_ground *g, double x, double z) { return g->fn(g->fr[1] + (x - g->fr[0]) * g->fr[3] - z * g->fr[4], g->fr[2] + (x - g->fr[0]) * g->fr[4] + z * g->fr[3], g->user); }
/* a limp chain: points on links of fixed length, hanging from wherever its first point is put */
static void limp_step(cm_limp *Lc, const double anchor[3], const rag_ground *g, double dt, double (*out)[3]) {
  int n = Lc->n, i, j, it;
  double h = fmin(dt, 1.0 / 60);
  copy3(Lc->p[0], anchor);
  for (i = 1; i < n; i++) {
    double *p = Lc->p[i], *q = Lc->q[i], v[3];
    set3(v, (p[0] - q[0]) * 0.97, (p[1] - q[1]) * 0.97, (p[2] - q[2]) * 0.9);
    copy3(q, p); p[0] += v[0]; p[1] += v[1] - G * h * h; p[2] += v[2];
  }
  for (it = 0; it < 4; it++) for (i = 1; i < n; i++) {
    double *a = Lc->p[i - 1], *b = Lc->p[i], d[3], l, gy;
    sub3(b, a, d); l = len3(d); if (l == 0) l = 1;
    for (j = 0; j < 3; j++) b[j] = a[j] + d[j] / l * Lc->seg[i - 1];
    gy = rg_at(g, b[0], b[2]) + Lc->r;
    /* it drags on the ground (touching counts, so that every machine agrees) */
    if (b[1] < gy + 1e-7) { if (b[1] < gy) b[1] = gy; Lc->q[i][0] += (b[0] - Lc->q[i][0]) * 0.5; Lc->q[i][2] += (b[2] - Lc->q[i][2]) * 0.5; }
  }
  for (i = 0; i < n; i++) copy3(out[i], Lc->p[i]);
}

static void rp_pt(const cm_ragdoll *R, int k, double o[3]) { set3(o, R->P[k].p[0], R->P[k].p[1], R->P[k].z); }
static void unit2(const double a[3], const double c[3], double o[3]) { double x = c[0] - a[0], y = c[1] - a[1], l = sqrt(x * x + y * y); if (l == 0) l = 1; set3(o, x / l, y / l, 0); }
static void along2(const double o[3], const double d[3], double s, const double *n, double t, double r[3]) { set3(r, o[0] + d[0] * s + (n ? n[0] * t : 0), o[1] + d[1] * s + (n ? n[1] * t : 0), o[2]); }

/* the pose of the fallen body, in the frame it fell in */
static void rag_pose(cm_state *S, const cm_character *ch, const rag_ground *g, cm_pose *pose) {
  cm_ragdoll *R = &S->rag;
  double tw = R->tw;
  int k, i;
  pose->down = 1; pose->base.legs = R->legs;
#define LEGS(HIP) for (k = 0; k < R->legs; k++) { \
    const cm_leg_def *ld = &ch->leg[k]; cm_leg_pose *o = &pose->base.leg[k]; double an[3], d[3], n[3], tp[3]; \
    memset(o, 0, sizeof *o); HIP; rp_pt(R, R->knee[k], o->knee); rp_pt(R, R->ankle[k], an); copy3(o->ankle, an); copy3(o->ball, an); o->side = ld->side; o->has_foot = ld->has_foot; \
    if (ld->has_foot) { const cm_foot *F = &ld->foot; rp_pt(R, R->toe[k], tp); unit2(an, tp, d); set3(n, -d[1], d[0], 0); \
      along2(an, d, -F->hb, n, -F->ah, o->heel); along2(an, d, F->fb, n, -F->ah, o->ball); along2(an, d, F->fb + F->toe, n, -F->ah, o->toe); } \
    else { unit2(o->knee, an, d); along2(o->knee, d, ld->lower, 0, 0, o->ankle); } }
  if (ch->kind == CM_BIPED || ch->kind == CM_MECH) {
    double r[3], c[3], u[3], f[3], ct = cos(tw), sw = sin(tw), f3[3];
    rp_pt(R, R->root, r); rp_pt(R, R->chest, c); unit2(r, c, u); set3(f, u[1], -u[0], 0);
    set3(f3, f[0] * ct, f[1] * ct, sw);                         /* the turn it had is kept */
    pose->body = ch->kind == CM_BIPED ? CM_BODY_BIPED : CM_BODY_MECH;
    copy3(pose->base.root, r); copy3(pose->chest, c); copy3(pose->u, u); copy3(pose->f, f3); set3(pose->side, -f[0] * sw, -f[1] * sw, ct); pose->lean = atan2(u[0], u[1]);
    LEGS(set3(o->hip, r[0], r[1], ld->attach[2]))
    if (ch->kind == CM_BIPED) {
      rp_pt(R, R->head, pose->head); copy3(pose->gaze, f3);
      for (k = 0; k < 2; k++) {
        set3(pose->arm[k].shoulder, c[0] - u[0] * 0.04, c[1] - u[1] * 0.04, R->arm_sh_z[k]); rp_pt(R, R->elbow[k], pose->arm[k].elbow); rp_pt(R, R->hand[k], pose->arm[k].hand);
        pose->arm[k].side = R->arm_side[k];
      }
      pose->n_props = R->n_props;
      for (k = 0; k < R->n_props; k++) {
        cm_prop_pose *w = &pose->prop[k];
        if (R->prop_s[k] >= 0) { double s0[3], m0[3]; rp_pt(R, R->prop_s[k], s0); rp_pt(R, R->prop_m[k], m0); prop_at(ch, R->prop_kind[k], s0, atan2(m0[1] - s0[1], m0[0] - s0[0]), s0[2], w); }
        else { place_t pl = stow_place(R->prop_kind[k], k, r, u, f, c[2]); prop_turned(ch, R->prop_kind[k], pl.o, pl.th, pl.z, pl.yaw, 0, pl.roll, w); w->stow = 1; }
      }
    } else {
      double a = R->aim, dm[3];
      set3(dm, f3[0] * cos(a) + u[0] * sin(a), f3[1] * cos(a) + u[1] * sin(a), f3[2] * cos(a));
      pose->n_mounts = R->n_mounts;
      for (k = 0; k < R->n_mounts; k++) {
        cm_mount_pose *m = &pose->mount[k];
        set3(m->joint, c[0] + 0.1 * f[0] - 0.3 * u[0], c[1] + 0.1 * f[1] - 0.3 * u[1], R->mount_z[k]);
        along2(m->joint, dm, -0.35, 0, 0, m->base); along2(m->joint, dm, ch->pod_gun_len, 0, 0, m->tip); copy3(m->dir, dm); m->flash = 0; m->side = R->mount_side[k];
      }
    }
  } else {
    int mid = ch->has_beast && ch->beast_mid;
    double bk[3], fr[3], ax[3], up[3], md[3];
    cm_mount_pose *m = &pose->mount[0];
    rp_pt(R, R->back, bk); rp_pt(R, R->front, fr); unit2(bk, fr, ax); set3(up, -ax[1], ax[0], 0);
    if (mid) rp_pt(R, R->mid, md); else set3(md, (bk[0] + fr[0]) / 2, (bk[1] + fr[1]) / 2, 0);
    copy3(pose->back, bk); copy3(pose->front, fr); copy3(pose->axis, ax); copy3(pose->up, up); pose->base.pitch = atan2(ax[1], ax[0]); copy3(pose->base.root, md);
    LEGS({ const double *at = ld->attach; const double *o3 = mid ? md : ch->kind == CM_QUAD ? (at[0] < 0 ? bk : fr) : (at[0] > 0.3 ? fr : at[0] < -0.3 ? bk : md); set3(o->hip, o3[0], o3[1], at[2]); })
    pose->n_mounts = 1; memset(m, 0, sizeof *m);
    if (ch->kind == CM_QUAD) {
      double hd[3], ga, qc = cos(tw), qs = sin(tw), gz[3], sdq[3], gup[3], gb[3];
      rp_pt(R, R->head, hd); ga = atan2(hd[1] - fr[1], hd[0] - fr[0]) + R->gaze_off;
      set3(gz, cos(ga) * qc, sin(ga), cos(ga) * qs); set3(sdq, -qs, 0, qc); cross3(sdq, gz, gup);
      set3(gb, hd[0] - 0.07 * gup[0], hd[1] - 0.07 * gup[1], hd[2] - 0.07 * gup[2]);
      pose->body = ch->has_beast ? CM_BODY_BEAST : CM_BODY_QUAD;
      copy3(pose->side, sdq); copy3(pose->head, hd); copy3(pose->gaze, gz); copy3(pose->neck, fr); along2(bk, ax, -0.36, up, 0.10, pose->tail);
      copy3(m->joint, hd); copy3(m->base, gb); along2(gb, gz, 0.34, 0, 0, m->tip); copy3(m->dir, gz);
      if (ch->has_beast) {
        double hg[3], anchor[3];
        set3(hg, hd[0] + 0.02 * gz[0] - 0.035 * gup[0], hd[1] + 0.02 * gz[1] - 0.035 * gup[1], hd[2] + 0.02 * gz[2] - 0.035 * gup[2]);
        copy3(m->base, hg); along2(hg, gz, ch->beast_jaw, 0, 0, m->tip);
        along2(fr, ax, 0.03, up, 0.10, pose->neck);
        if (ch->has_tail && R->tail.on) {
          along2(bk, ax, ch->tail_at[0] + ch->beast_back, up, ch->tail_at[1], anchor);
          limp_step(&R->tail, anchor, g, R->dt, pose->tail_pts); pose->n_tail_pts = R->tail.n; copy3(pose->tail, pose->tail_pts[ch->tail_n]);
        }
      }
    } else {
      double ta = R->aim * 0.5, tc = cos(tw), tj[3], td[3];
      along2(md, ax, 0.05, up, 0.6, tj);
      set3(td, (ax[0] * cos(ta) + up[0] * sin(ta)) * tc, ax[1] * cos(ta) + up[1] * sin(ta), cos(ta) * sin(tw));
      pose->body = ch->has_octo ? CM_BODY_OCTO : ch->has_arthro ? CM_BODY_ARTHRO : CM_BODY_SPIDER;
      along2(md, ax, -0.05, up, 0.24, pose->dome); along2(fr, ax, 0.5, up, -0.04, pose->eye);
      copy3(m->joint, tj); copy3(m->base, tj); along2(tj, td, 1.45, 0, 0, m->tip); copy3(m->dir, td);
      if (ch->has_octo) {
        pose->n_arms = R->legs;
        for (i = 0; i < R->legs; i++) arm_curve(pose->base.leg[i].hip, pose->base.leg[i].knee, pose->base.leg[i].ankle, ch->octo_arm.seg, pose->arms[i]);
        pose->has_mantle = 1; along2(md, ax, -0.18, up, 0.30, pose->mantle_c); along2(md, ax, -0.46, up, 0.34, pose->mantle_tip); pose->mantle_r = ch->octo_mantle;
        copy3(pose->dome, pose->mantle_c); copy3(pose->tail, pose->arms[0][6]);
        along2(md, ax, 0.05, up, 0.17, pose->eye); copy3(m->joint, md); copy3(m->base, md); copy3(m->tip, pose->eye); copy3(m->dir, ax);
      }
      if (ch->has_arthro) {
        /* claws and tail are limp chains now: they hang from the body, fall with it and lie where they land */
        double hf = ch->arthro_half;
        pose->no_tail = 1; pose->n_claws = R->n_claws;
        for (i = 0; i < R->n_claws; i++) {
          cm_claw_pose *cl = &pose->claw[i];
          double sh[3], c4[4][3], hv[3];
          along2(fr, ax, ch->claw_at[0] - hf, up, ch->claw_at[1], sh); sh[2] = R->claw_side[i] * ch->claw_at[2];
          limp_step(&R->claw[i], sh, g, R->dt, c4);
          sub3(c4[3], c4[2], hv);
          copy3(cl->shoulder, c4[0]); copy3(cl->elbow, c4[1]); copy3(cl->wrist, c4[2]); copy3(cl->tip, c4[3]);
          set3(cl->finger_a, c4[2][0] + hv[0] * 0.3, c4[2][1] + hv[1] * 0.3, c4[2][2] + hv[2] * 0.3);
          set3(cl->finger_b, cl->finger_a[0] + hv[0] * 0.7, cl->finger_a[1] + hv[1] * 0.7, cl->finger_a[2] + hv[2] * 0.7);
          cl->finger_b[1] += 0.02; cl->finger_b[2] -= R->claw_side[i] * 0.05; cl->side = R->claw_side[i]; cl->open = 0.3;
        }
        if (ch->arthro_has_thorax) { pose->has_thorax = 1; along2(md, ax, ch->arthro_thorax[0], up, ch->arthro_thorax[1], pose->thorax[0]); along2(md, ax, ch->arthro_thorax[2], up, ch->arthro_thorax[3], pose->thorax[1]); }
        if (ch->arthro_has_head) along2(md, ax, ch->arthro_head[0], up, ch->arthro_head[1], pose->eye);
        if (ch->has_tail && R->tail.on) {
          double anchor[3];
          int n = ch->tail_n;
          along2(bk, ax, ch->tail_at[0] + hf, up, ch->tail_at[1], anchor);
          limp_step(&R->tail, anchor, g, R->dt, pose->tail_pts); pose->n_tail_pts = R->tail.n; copy3(pose->tail, pose->tail_pts[n]); pose->no_tail = 0;
          copy3(m->joint, pose->tail_pts[n - 1]); copy3(m->base, pose->tail_pts[n - 1]); copy3(m->tip, pose->tail_pts[n]);
          sub3(pose->tail_pts[n], pose->tail_pts[n - 1], m->dir); unit3(m->dir);
        }
      }
    }
  }
#undef LEGS
}

static void step_ragdoll(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  cm_ragdoll *R = &S->rag;
  rag_ground g;
  xform x;
  double L = ch->L, cx = 0, cy = 0;
  int i, it;
  g.fr = R->frame; g.fn = terrain; g.user = user;
  S->t += dt; R->t += dt; R->dt = dt;
  S->flash[0] = S->flash[1] = 0;
  if (!R->asleep) {
    double grav = G * dt * dt, fastest = 0, vm = 14 * sqrt(L) * dt;
    for (i = 0; i < R->n; i++) {
      cm_particle *q = &R->P[i];
      double vx = (q->p[0] - q->q[0]) * 0.998, vy = (q->p[1] - q->q[1]) * 0.998, vl = sqrt(vx * vx + vy * vy);
      if (vl > vm) { vx *= vm / vl; vy *= vm / vl; }
      {
        /* under water a body weighs next to nothing and the water holds it back: it sinks slowly, or floats up */
        double gq = grav, wq = S->water ? cm_water_at(S, R->frame[1] + (q->p[0] - R->frame[0]) * R->frame[3] - q->z * R->frame[4], R->frame[2] + (q->p[0] - R->frame[0]) * R->frame[4] + q->z * R->frame[3]) : -1e9;
        if (q->p[1] < wq) { double kq = cm_decay(3, dt); R->wet = 1; vx -= vx * kq; vy -= vy * kq; gq = grav * (1 - 1 / (ch->has_swim ? ch->swim_density : 1.06)); }
        q->q[0] = q->p[0]; q->q[1] = q->p[1]; q->p[0] += vx; q->p[1] += vy - gq; q->hit = 0;
      }
    }
    for (it = 0; it < 12; it++) {
      for (i = 0; i < R->n_bones; i++) { cm_rag_link *c = &R->bones[i]; rag_pull(&R->P[c->a], &R->P[c->b], c->rest, rag_d2(R, c)); }
      for (i = 0; i < R->n_mins; i++) { cm_rag_link *c = &R->mins[i]; double d = rag_d2(R, c); if (d < c->rest) rag_pull(&R->P[c->a], &R->P[c->b], c->rest, d); }
      for (i = 0; i < R->n_maxs; i++) { cm_rag_link *c = &R->maxs[i]; double d = rag_d2(R, c); if (d > c->rest) rag_pull(&R->P[c->a], &R->P[c->b], c->rest, d); }
      for (i = 0; i < R->n_signs; i++) {                       /* a knee or elbow never bends backwards: at worst it is straight */
        cm_rag_sign *c = &R->signs[i];
        cm_particle *A = &R->P[c->a], *Bm = &R->P[c->b], *C = &R->P[c->c];
        double cr = rag_cross(A, Bm, C);
        if (cr * c->sign < 0) {
          /* the joint has gone past straight: push all three points back, each by its share */
          double gcx = -(Bm->p[1] - A->p[1]), gcy = Bm->p[0] - A->p[0], gax = -(C->p[1] - Bm->p[1]), gay = C->p[0] - Bm->p[0], gbx = -gax - gcx, gby = -gay - gcy;
          double den = A->w * (gax * gax + gay * gay) + Bm->w * (gbx * gbx + gby * gby) + C->w * (gcx * gcx + gcy * gcy);
          if (den > 1e-12) {
            double lam = -cr / den * 0.6;
            A->p[0] += lam * A->w * gax; A->p[1] += lam * A->w * gay; Bm->p[0] += lam * Bm->w * gbx; Bm->p[1] += lam * Bm->w * gby; C->p[0] += lam * C->w * gcx; C->p[1] += lam * C->w * gcy;
          }
        }
      }
      for (i = 0; i < R->n; i++) { cm_particle *q = &R->P[i]; double gy = rg_at(&g, q->p[0], q->z) + q->r; if (q->p[1] < gy + 1e-7) { if (q->p[1] < gy) q->p[1] = gy; q->hit = 1; } }     /* touching counts */
    }
    for (i = 0; i < R->n; i++) {
      cm_particle *q = &R->P[i];
      if (q->hit) { q->q[0] = q->p[0] - (q->p[0] - q->q[0]) * 0.7; if (q->q[1] < q->p[1]) q->q[1] = q->p[1]; }      /* ground friction, no bounce */
      fastest = fmax(fastest, fabs(q->p[0] - q->q[0]) + fabs(q->p[1] - q->q[1]));
    }
    R->still = fastest < 0.06 * sqrt(L) * dt ? R->still + dt : 0;
    if (R->still > 0.5 || R->t > (R->wet ? 40 : 6)) R->asleep = 1;      /* (in water it takes its time going down) */
  }
  R->aim += (-0.45 - R->aim) * cm_decay(2.5, dt);
  rag_pose(S, ch, &g, pose);
  pose->base.heading = R->h;
  memset(&x, 0, sizeof x); x.fixed = R->frame;
  if (pose->body == CM_BODY_BIPED || pose->body == CM_BODY_MECH) {
    x_pt(&x, pose->base.root); x_pt(&x, pose->chest); x_dir(&x, pose->u); x_dir(&x, pose->f); x_dir(&x, pose->side);
    for (i = 0; i < pose->base.legs; i++) { cm_leg_pose *l = &pose->base.leg[i]; x_pt(&x, l->hip); x_pt(&x, l->knee); x_pt(&x, l->ankle); x_pt(&x, l->ball); x_pt(&x, l->heel); x_pt(&x, l->toe); }
    if (pose->body == CM_BODY_BIPED) {
      x_pt(&x, pose->head); x_dir(&x, pose->gaze);
      for (i = 0; i < 2; i++) { x_pt(&x, pose->arm[i].shoulder); x_pt(&x, pose->arm[i].elbow); x_pt(&x, pose->arm[i].hand); }
      for (i = 0; i < pose->n_props; i++) {
        cm_prop_pose *pw = &pose->prop[i];
        x_pt(&x, pw->o); x_pt(&x, pw->muzzle); x_pt(&x, pw->body); x_pt(&x, pw->grip); x_pt(&x, pw->grip_low); if (pw->has_fore) x_pt(&x, pw->fore);
        x_pt(&x, pw->mag_a); x_pt(&x, pw->mag_b); x_dir(&x, pw->dir); x_dir(&x, pw->up);
      }
    } else for (i = 0; i < pose->n_mounts; i++) { cm_mount_pose *m = &pose->mount[i]; x_pt(&x, m->joint); x_pt(&x, m->base); x_pt(&x, m->tip); x_dir(&x, m->dir); }
  } else {
    if (ch->has_fly) { wing_pose(ch, pose->base.root, pose->axis, pose->up, 0, 0, 1, pose->wing); pose->n_wings = 2; }      /* wings stay folded on a body that is down */
    x_pose(&x, pose, 1);
  }
  for (i = 0; i < R->n_center; i++) { cx += R->P[R->center[i]].p[0]; cy += R->P[R->center[i]].p[1]; }
  S->x = cx / R->n_center; S->y = S->last_y = cy / R->n_center;
  S->px = R->frame[1] + (S->x - R->frame[0]) * R->frame[3]; S->pz = R->frame[2] + (S->x - R->frame[0]) * R->frame[4];
}
void cm_stand(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user) { cm_falls_forget(S); cm_leave_ladder(S, ch, terrain, user); }

/* ---------------------------------------------------------------------------------------------------- riding
   A port of mountUp, dismount and stepRide in js/core.js. The mount is stepped first; what the rider needs of it
   (its frame, and its root, long axis, up, neck and mouth) is taken from the pose its last step left. */
int cm_mount_up(cm_state *S, const cm_character *ch, const cm_state *mount, const cm_character *mount_ch) {
  cm_event e;
  if (ch->kind != CM_BIPED || !mount || !mount_ch || !mount_ch->has_saddle || S->mode == CM_MODE_RAGDOLL) return 0;
  let_go(S); S->act = CM_ACT_NONE; S->jump.stage = CM_JUMP_NONE; S->ladder = 0;
  S->mode = CM_MODE_RIDE; memset(&S->ride, 0, sizeof S->ride); S->mount = mount; S->mount_ch = mount_ch;
  S->v = 0; S->a = 0; S->om = 0; S->crouch = 0; S->air_b = 0; S->standing = 0; S->guard.x = S->guard.v = 0; S->stance.x = S->stance.v = 0; S->has_vl = 0;
  memset(&e, 0, sizeof e); e.type = CM_EV_MOUNT; e.leg = -1; cm_event_push(S, &e);
  return 1;
}
int cm_dismount(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user) {
  cm_event e;
  if (S->mode != CM_MODE_RIDE) return 0;
  S->px += 0.95 * sin(S->h); S->pz -= 0.95 * cos(S->h);        /* down on the mount's left side */
  let_go(S); S->act = CM_ACT_NONE; cm_leave_ladder(S, ch, terrain, user);
  memset(&e, 0, sizeof e); e.type = CM_EV_DISMOUNT; e.leg = -1; cm_event_push(S, &e);
  return 1;
}
static int step_ride(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  const cm_state *Sm = S->mount;
  const cm_character *cmt = S->mount_ch;
  const cm_pose *Pm = Sm ? &Sm->last : 0;
  cm_bctx B;
  cm_seat seat;
  cm_spring *d = &S->ride.d;
  double fr[5], rootm[3], *ax = seat.ax, *up = seat.up, k = ch->L / 0.92, Tn = TAU * sqrt(ch->L / G), wy, vy, pv, pitch_seat, gal, run;
  int i, grounded, still, r;
  if (!Sm || !cmt || !cmt->has_saddle || !Sm->has_last || Pm->body == CM_BODY_BIPED || Pm->body == CM_BODY_MECH) {      /* nothing to sit on */
    cm_dismount(S, ch, terrain, user);
    return ground_step(S, ch, inp, st, terrain, user, dt, pose);
  }
  S->t += dt;
  /* the rider's pose is worked out in the mount's own frame */
  if (Sm->mode == CM_MODE_LADDER || Sm->mode == CM_MODE_LEDGE) { memcpy(fr, Sm->lad_frame, sizeof fr); S->h = Sm->h; }
  else if (Sm->mode == CM_MODE_RAGDOLL) { memcpy(fr, Sm->rag.frame, sizeof fr); S->h = Sm->rag.h; }
  else { frame_now(Sm, fr); S->h = Sm->h; }
  S->x = fr[0]; S->px = fr[1]; S->pz = fr[2];
  copy3(ax, Pm->axis); inv_dir(fr, ax); copy3(up, Pm->up); inv_dir(fr, up); copy3(rootm, Pm->base.root); inv_pt(fr, rootm);
  cross3(ax, up, seat.sv);
  for (i = 0; i < 3; i++) seat.o[i] = rootm[i] + ax[i] * cmt->saddle_at[0] + up[i] * cmt->saddle_at[1];
  memset(&B, 0, sizeof B);
  B.fr.s = S; B.fr.hc = fr[3]; B.fr.hs = fr[4]; B.fr.fn = terrain; B.fr.user = user; B.fr.seat = &seat;
  /* the saddle's own rise and fall throws the rider: a spring holds him to it, and he cannot sink into it */
  wy = seat.o[1]; vy = S->ride.has_sy ? (wy - S->ride.sy) / dt : 0;
  S->ride.acc += (cm_clamp((vy - S->ride.svy) / dt, -3 * G, 3 * G) - S->ride.acc) * cm_decay(30, dt); S->ride.sy = wy; S->ride.svy = vy; S->ride.has_sy = 1;
  d->v -= 0.9 * S->ride.acc * dt; cm_spring_step(d, 0, 13 / sqrt(k), 0.45, dt);
  if (d->x < -0.012 * k) { d->x = -0.012 * k; d->v = fmax(d->v, 0); }
  if (d->x > 0.11 * k) { d->x = 0.11 * k; d->v = fmin(d->v, 0); }
  if (inp->has_hit) {
    double hm = sqrt(inp->hit[0] * inp->hit[0] + inp->hit[2] * inp->hit[2]), hf = inp->hit[0] * fr[3] + inp->hit[2] * fr[4];
    cm_event e;
    S->lean.v += 7 * hf / sqrt(k); S->rise.v += 8 * hm; S->flinch.v += 16 * hm; S->flinch_dir = hf < 0 ? -1 : 1; d->v += 0.6 * hm;
    memset(&e, 0, sizeof e); e.type = CM_EV_HIT; e.leg = -1; cm_event_push(S, &e);
  }
  grounded = Sm->mode == CM_MODE_GROUND; gal = grounded ? Sm->gait.gal : 0; run = grounded ? Sm->gait.run : 0; still = grounded && Sm->standing;
  S->idle_t = still ? S->idle_t + dt : 0; S->standing = 0; S->v = Sm->v; S->crouch = 0; S->air_b = 0;
  set3(B.root, 0, d->x, 0);
  pose->base.legs = 2;
  for (i = 0; i < 2; i++) {
    const cm_leg_def *ld = &ch->leg[i];
    const cm_foot *F = &ld->foot;
    cm_leg_pose *o = &pose->base.leg[i];
    double sg = ld->side, tgt[3], pole[3];
    memset(o, 0, sizeof *o);
    set3(o->hip, B.root[0] + ld->attach[0], B.root[1] + ld->attach[1], ld->attach[2]);
    set3(o->ball, cmt->saddle_stirrup[0], cmt->saddle_stirrup[1], sg * cmt->saddle_stirrup[2]);
    set3(tgt, o->ball[0] - F->fb, o->ball[1] + F->ah, o->ball[2]); set3(pole, 0.6, 0.15, sg);
    cm_ik2(o->hip, tgt, ld->upper, ld->lower, pole, o->knee, o->ankle);
    set3(o->heel, o->ball[0] - F->fb - F->hb, o->ball[1], o->ball[2]); set3(o->toe, o->ball[0] + F->toe, o->ball[1], o->ball[2]);
    o->planted = 1; o->side = ld->side; o->has_foot = 1;
    S->leg[i].fwd = 0; S->leg[i].swing.active = 0;
    copy3(B.hip[i], o->hip); copy3(B.knee[i], o->knee); copy3(B.ankle[i], o->ankle);      /* (the upper body keeps the hands clear of these) */
  }
  pv = d->v - S->ride.pv; S->ride.pv = d->v; S->pack.v -= 0.6 * pv; cm_spring_step(&S->pack, 0, 60 / Tn, 0.35, dt);
  pitch_seat = asin(cm_clamp(ax[1], -1, 1));
  B.Tn = Tn; B.idle = still; B.P = 2.1 * TAU * sqrt(ch->L / G); B.bank = grounded ? tan(0.7 * Sm->bank.x) : 0; B.leg0_side = ch->leg[0].side;
  B.has_aim = inp->has_aim != 0;
  if (B.has_aim) { double a3[3]; set3(a3, inp->aim[0], inp->aim[1], inp->has_aim > 2 ? inp->aim[2] : S->pz); cm_to_l(&B.fr, a3, B.aim); }
  B.has_hands = 1;
  set3(B.hands[0], cmt->saddle_hands[0], cmt->saddle_hands[1], cmt->saddle_hands[2]); set3(B.hands[1], cmt->saddle_hands[0], cmt->saddle_hands[1], -cmt->saddle_hands[2]);
  /* forward with the pace, back against a climb or a dive, and up out of the saddle with the bounce */
  B.lean_base = 0.04 + 0.10 * run + 0.22 * gal + (grounded ? 0 : 0.22) + atan(Sm->a / G) * 0.4 - 0.65 * pitch_seat + 1.2 * d->x / k;
  copy3(pose->base.root, B.root); pose->base.heading = S->h;
  r = body_step(S, ch, inp, st, dt, &B, pose, 0, 0, 0);
  /* hips and legs, from the seat to the world */
  point_w(&B.fr, pose->base.root);
  for (i = 0; i < 2; i++) { cm_leg_pose *o = &pose->base.leg[i]; point_w(&B.fr, o->hip); point_w(&B.fr, o->knee); point_w(&B.fr, o->ankle); point_w(&B.fr, o->ball); point_w(&B.fr, o->heel); point_w(&B.fr, o->toe); }
  pose->riding = 1;
  if (cmt->saddle_reins && S->armed.x < 0.6 && Pm->n_mounts > 0 && (Pm->body == CM_BODY_BEAST || Pm->body == CM_BODY_QUAD)) {
    double bit[3];
    if (cmt->saddle_reins == 1) copy3(bit, Pm->mount[0].base); else set3(bit, Pm->neck[0] + 0.2 * Pm->up[0], Pm->neck[1] + 0.2 * Pm->up[1], Pm->neck[2] + 0.2 * Pm->up[2]);
    pose->n_reins = 2;
    for (i = 0; i < 2; i++) { copy3(pose->reins[i][0], pose->arm[i].hand); copy3(pose->reins[i][1], bit); }
  }
  S->y = S->last_y = pose->base.root[1];
  return r;
}

/* the core's own step, whatever mode the body is in; cm_step (clio_motion_falls.c) comes before and after it */
int cm_step_core(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  int r;
  if (ch->has_fish || ch->has_worm || ch->has_blob) {
    memset(pose, 0, sizeof *pose); pose->kind = ch->kind;
    r = ch->has_fish ? step_fish(S, ch, inp, st, terrain, user, dt, pose) : ch->has_worm ? step_worm(S, ch, inp, st, terrain, user, dt, pose) : step_blob(S, ch, inp, terrain, user, dt, pose);
    S->last = *pose; S->has_last = 1;
    return r;
  }
  if (inp->die) {
    if (S->mode == CM_MODE_SWIM) {
      if (ch->has_octo) cm_leave_swim(S, ch, terrain, user);
      else if (S->swim.on) { double ys = S->y; S->swim.on = 0; cm_leave_ladder(S, ch, terrain, user); S->y = S->last_y = ys; }
    }
    if (S->mode != CM_MODE_RAGDOLL && S->has_last && S->last.base.legs > 0) { let_go(S); ragdoll_start(S, ch, inp); }
  }
  memset(pose, 0, sizeof *pose);
  pose->kind = ch->kind;
  switch (S->mode) {
    case CM_MODE_SWIM: if (ch->has_octo) { step_swim(S, ch, inp, terrain, user, dt, pose); r = 0; } else r = step_swim_body(S, ch, inp, st, terrain, user, dt, pose); break;
    case CM_MODE_FLY: r = step_fly(S, ch, inp, st, terrain, user, dt, pose); break;
    case CM_MODE_LADDER: r = step_ladder(S, ch, inp, st, dt, pose); break;
    case CM_MODE_LEDGE: r = step_ledge(S, ch, inp, st, terrain, user, dt, pose); break;
    case CM_MODE_RAGDOLL: step_ragdoll(S, ch, terrain, user, dt, pose); r = 0; break;
    case CM_MODE_RIDE: r = step_ride(S, ch, inp, st, terrain, user, dt, pose); break;
    default: r = ground_step(S, ch, inp, st, terrain, user, dt, pose);
  }
  S->last = *pose; S->has_last = 1;
  return r;
}
