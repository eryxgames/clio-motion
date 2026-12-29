/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   CLIo Motion, C99. Stage 1: the numeric kernel that everything else is built on, a port of js/core.js
   checked against spec/kernel_vectors.txt, which the JavaScript version writes. Stage 2, further down:
   the ground step.
   Units: metres, seconds, radians. Vectors are double[3]: x forward, y up, z to the right. */
#ifndef CLIO_MOTION_H
#define CLIO_MOTION_H
#ifdef __cplusplus
extern "C" {
#endif

#define CM_G 9.81
#define CM_MAX_LEGS 8

double cm_clamp(double x, double a, double b);
double cm_lerp(double a, double b, double t);
double cm_frac(double x);
double cm_smooth(double a, double b, double x);
double cm_decay(double rate, double dt);
double cm_ease(double s, double snap);
double cm_wrap_pi(double a);
double cm_idle_noise(double t, double period, double k);

/* A damped spring: the one piece of real-time physics used everywhere. */
typedef struct { double x, v; } cm_spring;
void cm_spring_step(cm_spring *s, double target, double omega, double zeta, double dt);

/* Two-bone inverse kinematics. The joint bends in the plane that holds root, target and the pole direction. */
void cm_ik2(const double root[3], const double target[3], double l1, double l2, const double pole[3], double mid[3], double end[3]);

/* Launch velocity that lobs something from p to t, no faster than vmax. */
void cm_lob(const double p[3], const double t[3], double vmax, double vel[3]);

/* Links of fixed length from a to a point b that the last one must reach if it can. pts holds n + 1 points:
   a first guess on the way in, the fitted chain on the way out. most: the share of its full length it may stretch to. */
void cm_reach_chain(double (*pts)[3], int n, const double a[3], const double b[3], double seg, double most);

/* Gait rules. One gait: when each leg lands in the cycle, and the share of the cycle a foot is down (slow, fast). */
typedef struct { double phases[CM_MAX_LEGS]; double duty[2]; } cm_gait;
typedef struct {
  double L, crouch_drop, run_stride, fr_run, fr_max;
  int legs, has_run, has_gallop;
  cm_gait walk, run, gallop;
  double gallop_fr, gallop_fr_max;
  int human;                                   /* a person's own stride at a speed */
} cm_gait_config;
/* What carries over from step to step: the blends between gaits, and which side of each switch the body is on. */
typedef struct { double run, gal; int run_want, gal_want; } cm_gait_state;
typedef struct { double Leff, Tn, Fr, run, stride, period, duty, moving, Aw, Ar, gal; double phases[CM_MAX_LEGS]; } cm_gait_params;
void cm_gait_params_step(const cm_gait_config *c, cm_gait_state *s, double v, double crouch, double style_stride, double dt, cm_gait_params *out);

/* ---------------------------------------------------------------------------------------------------------
   Stage 2: the ground step.  Where the feet go and what the hips do: speed and turning, travel in any
   direction, the gait, foot planning with feet planted in the world, jumps and pounces, body height and pitch
   over uneven ground, and the legs' inverse kinematics.  A port of stepGround in js/core.js, checked against
   the replays in spec/ground/.  The upper body (spine, arms, head, tail, weapons) is stage 3. */

#define CM_MAX_EVENTS 32
#define CM_MAX_EDGES 40                        /* the edges of steps a person looks out for */
#define CM_MAX_CHAIN 12                        /* links in a tail */
enum { CM_BIPED, CM_MECH, CM_QUAD, CM_HEX, CM_FISH, CM_WORM, CM_BLOB };
#define CM_MAX_SPINE 20                        /* links in a fish, a snake or a worm */
#define CM_BLOB_N 14                           /* the points of a blob */
#define CM_MAX_TRAIL 96                        /* points kept of a snake's or worm's path */
enum { CM_EV_HIT = 1, CM_EV_JUMP, CM_EV_LAND, CM_EV_FIRE, CM_EV_RELOAD, CM_EV_LOADED, CM_EV_THROW, CM_EV_GRAB, CM_EV_PUTDOWN, CM_EV_PUNCH, CM_EV_STRIKE, CM_EV_DROP,
       CM_EV_BITE, CM_EV_POUNCE, CM_EV_PINCH, CM_EV_STING, CM_EV_INK, CM_EV_GRIP, CM_EV_TOP, CM_EV_DIE, CM_EV_MOUNT, CM_EV_DISMOUNT,
       CM_EV_TAKE, CM_EV_PLACE, CM_EV_FALL, CM_EV_BUMP, CM_EV_IMPACT, CM_EV_SPLASH, CM_EV_DART,
       /* knocked down, up again, tripping and slipping, wings (clio_motion_falls.c, clio_motion_wings.c) */
       CM_EV_KNOCK, CM_EV_THUD, CM_EV_RISE, CM_EV_SET, CM_EV_UP, CM_EV_FETCHED, CM_EV_TRIP, CM_EV_SLIP, CM_EV_BEAT, CM_EV_ALIGHT, CM_EV_FOLD, CM_EV_UNFOLD, CM_EV_PUMP,
       CM_EV_MET, CM_EV_SCABBARD, CM_EV_WORK };      /* scabbard: way 0 the blade begins to slide out, 1 its point is free, 2 the point goes in, 3 it is home */
enum { CM_MODE_GROUND, CM_MODE_LADDER, CM_MODE_RAGDOLL, CM_MODE_SWIM, CM_MODE_FLY, CM_MODE_LEDGE, CM_MODE_RIDE, CM_MODE_FALL, CM_MODE_RISE, CM_MODE_SOAR };
enum { CM_PART_HIP, CM_PART_BACK, CM_PART_SHOULDER, CM_PART_HEAD, CM_PART_ELBOW, CM_PART_HAND, CM_PART_KNEE, CM_PART_FOOT, CM_PART_GUN };      /* what meets the ground */
#define CM_MAX_THINGS 64                       /* things that lie about, as far as one body looks out for them */
enum { CM_MOUNT_HELD, CM_MOUNT_FIXED, CM_MOUNT_TURRET, CM_MOUNT_JAW };
/* the last three kits are for people who are not soldiers (and only for them): nothing in the hands, a case, a case on wheels */
enum { CM_KIT_NONE, CM_KIT_RIFLE, CM_KIT_PISTOLS, CM_KIT_SWORD, CM_KIT_HANDS, CM_KIT_CASE, CM_KIT_TROLLEY, CM_KIT_CHAINGUN, CM_KIT_CHAINGUNS, CM_KIT_SHOTGUN, CM_KIT_RPG, CM_KIT_FLAMER, CM_KIT_PISTOL, CM_KIT_LONGSWORD, CM_KIT_KATANA,
       CM_KIT_HAMMER, CM_KIT_AXE, CM_KIT_PICKAXE, CM_KIT_SHOVEL };      /* any body that bears arms carries any weapon, and everybody a tool */
enum { CM_PROP_RIFLE, CM_PROP_PISTOL, CM_PROP_SWORD, CM_PROP_SHIELD, CM_PROP_CASE, CM_PROP_TROLLEY, CM_PROP_CHAINGUN, CM_PROP_SIDEGUN, CM_PROP_SHOTGUN, CM_PROP_LAUNCHER, CM_PROP_FLAMER, CM_PROP_LONGSWORD, CM_PROP_KATANA, CM_PROP_HAMMER, CM_PROP_AXE, CM_PROP_PICKAXE, CM_PROP_SHOVEL, CM_PROPS };
enum { CM_ACT_NONE, CM_ACT_RELOAD, CM_ACT_THROW, CM_ACT_PICKUP, CM_ACT_PUTDOWN, CM_ACT_PUNCH, CM_ACT_SWING, CM_ACT_BITE, CM_ACT_PINCH, CM_ACT_STING, CM_ACT_GRAB, CM_ACT_TAKE, CM_ACT_PLACE, CM_ACT_WORK };
enum { CM_WORK_SWING = 1, CM_WORK_HIT, CM_WORK_DIG, CM_WORK_LIFT, CM_WORK_THROW };      /* what a tool does: it starts down, it lands; the shovel goes in, comes up, throws */
enum { CM_ITEM_NONE, CM_ITEM_MUSHROOM, CM_ITEM_TEACUP, CM_ITEM_BOOK, CM_ITEM_APPLE };      /* small things taken in one hand */
enum { CM_BODY_BIPED, CM_BODY_MECH, CM_BODY_BEAST, CM_BODY_QUAD, CM_BODY_OCTO, CM_BODY_ARTHRO, CM_BODY_SPIDER, CM_BODY_FISH, CM_BODY_WORM, CM_BODY_BLOB };
enum { CM_PUNCH_JAB = 1, CM_PUNCH_CROSS, CM_PUNCH_HOOK };
enum { CM_SWING_SLASH = 1, CM_SWING_CHOP, CM_SWING_THRUST, CM_SWING_BACKHAND, CM_SWING_RISE, CM_SWING_DRAW };      /* rise: from below, with both hands on the hilt; draw: out of the scabbard (a katana) */
enum { CM_STANCE_ANY, CM_STANCE_MIDDLE, CM_STANCE_HIGH, CM_STANCE_BESIDE, CM_STANCE_LOW, CM_STANCE_SHOULDER };      /* how a sword is held with both hands between blows; a tool: on the shoulder */
enum { CM_GAIT_STANDING, CM_GAIT_WALK, CM_GAIT_RUN, CM_GAIT_TROT, CM_GAIT_GALLOP, CM_GAIT_JUMP, CM_GAIT_DOWN, CM_GAIT_RISING, CM_GAIT_FLYING, CM_GAIT_GLIDING, CM_GAIT_HANGING, CM_GAIT_COMING_DOWN };

typedef struct { double fb, hb, toe, ah, heel_lift, strike; } cm_foot;
/* How a body whose chest is thick holds what it holds (cm_bulk_fit): for each CM_PROP_... where it is from the chest, how
   far it is turned to the left and where along it the other hand is; how far the chest reaches to the front, and the hips and
   an arm to the side. rest: a gun for the shoulder; then that place is where the middle of its butt is (butt: how high that is on it)
   when it is aimed, and low its height when it is not. */
typedef struct { double front, side; struct { int on; double x, y, z, yaw, fore; int rest; double butt, low; } at[CM_PROPS]; } cm_bulk;
/* A point of a body's surface that stands out: what it lies on when it lies, and what is kept out of the ground. part: 0 hips,
   1 chest, 2 head (x forward, y up, z right, from the middle of the hips, of the shoulders, of the head); 3 4 upper arms, 5 6
   forearms, 7 8 hands (x along, from the shoulder, the elbow, the wrist; right before left); 9 10 thighs, 11 12 shins (x along, y
   to the front, z to the right); 13 14 feet (from the ankle: x to the toes, y up, z right). r: a ball there. Part after part. */
#define CM_MAX_HULL 512
/* A thing to hold, from its rear end: along it, and up. mass in kg, feed: of what it is loaded with when full, com: where that weight is;
   len: to its muzzle; grip, grip_low: where the right hand is on it, and which way that grip goes; fore: the other hand; mag_a, mag_b:
   the magazine from its top to its lower end; kick, rise: what a shot does to it; rate: rounds a second (0: as its kit has it). */
typedef struct {
  double len, body, grip[2], grip_low[2]; int has_fore; double fore[2], mag_a[2], mag_b[2], kick, rise; int rounds; double reload, seat;
  double mass, feed, com[2], back, pump, wheel, rate, was;
  double butt, eye, near_, each;
  /* where the shots come out, when that is not its end: along it, up, to the right; and how many go off together (0, 1: one after another) */
  int n_bores, salvo; double bores[8][3];
} cm_held;
typedef struct { int part; double x, y, z, r; } cm_hull_point;
/* What a blade can meet, as rounded rods in the world: from a to b, r thick. give: how much it gives way (0: hard, the blade springs back; 1: it goes through and is only
   told; less than 0: as usual for what it is). who: whatever number you like, the event has it. cm_shapes makes them of a body: head, trunk, arms, legs, shield (a row) and sword. */
enum { CM_ROD_NONE, CM_ROD_HEAD, CM_ROD_TRUNK, CM_ROD_ARM, CM_ROD_LEG, CM_ROD_SHIELD, CM_ROD_SWORD, CM_ROD_THING };
#define CM_MAX_RODS 24                         /* so many at most from one body */
typedef struct { double a[3], b[3], r, give; int what, who; } cm_rod;
/* a chain of links (a tail, an arm in the water): how many, how long, how it hangs and how stiff it is */
typedef struct { int n; double seg, rest, curl, omega, zeta, soft, sag, bend, inert; } cm_chain_def;
typedef struct { double attach[3], rest[2], upper, lower, pole[3]; int side, has_foot; cm_foot foot; } cm_leg_def;
typedef struct {
  const char *id;
  int kind;
  double L, root_height, crouch_drop, run_drop, vmax, jump_h, bob, sway, lift_walk, lift_run;
  cm_gait_config gait;
  int legs;
  cm_leg_def leg[CM_MAX_LEGS];
  int has_beast, beast_mid; double beast_flex, beast_rock;
  int has_fight; double fight_stance[CM_MAX_LEGS][2];
  double arthro_rock;
  /* the upper body (stage 3) */
  int mount_type, mount_kit, mount_n, mount_has_yaw, mount_civil;      /* civil: a person who is not a soldier, and carries the civil kits */
  double mount_rate, mount_kick, mount_rise, mount_omega, mount_aim_omega, mount_min, mount_max, mount_yaw, mount_body_kick;
  double torso_len, torso_neck, torso_head_r, torso_shoulder_w, arm_upper, arm_lower;
  double pod_h, pod_r, pod_gun_z, pod_gun_len;
  /* animals: body, neck and jaws; the tail as a chain; an arthropod's body, claws and sting; the octopus; wings */
  double beast_half, beast_back, beast_neck, beast_neck_up, beast_skull, beast_jaw, beast_tilt;
  int has_tail, tail_n;
  double tail_at[2], tail_seg, tail_rest, tail_curl, tail_omega, tail_zeta, tail_soft, tail_sag, tail_bend, tail_lift, tail_wag, tail_alert, tail_sway, tail_inert;
  int has_arthro, arthro_both, arthro_under, arthro_has_thorax, arthro_has_head, arthro_has_sting_at, has_claw, claw_has_strike_at;
  double arthro_half, arthro_strike, arthro_thorax[4], arthro_head[2], arthro_sting_at[2];
  double claw_at[3], claw_upper, claw_lower, claw_hand, claw_rest[3], claw_strike_at[3];
  int has_octo; double octo_mantle, octo_arm_seg;
  int has_fly, fly_zfold; double fly_at[3], fly_w1, fly_w2, fly_chord, fly_sweep;
  /* off the ground (stage 4): the octopus in the water, fliers in the air */
  double octo_vswim; cm_chain_def octo_arm;
  int fly_hover, fly_glide;
  double fly_beat, fly_amp, fly_vmin, fly_vmax, fly_turn, fly_acc, fly_climb, fly_sink, fly_height, fly_low, fly_heave, fly_pitch0, fly_slow_pitch, fly_hang[2];
  /* where a rider sits, if this body can be ridden: the seat from the body's root (along, up); the stirrups and the
     place for the hands from the seat (along, up, to the side); reins: 0 none, 1 to the mouth, 2 to a strap round the neck */
  int has_saddle, saddle_reins; double saddle_at[2], saddle_stirrup[3], saddle_hands[3];
  /* room for the feet: how thick a leg is at the foot (m), and how near two feet may come (-1: twice that and a little);
     where a claw's elbow points; how near a hanging tail may come to a hind leg (0: no matter) and the most it may
     point forwards; how thick an octopus's arm is at its root and its tip */
  double thick, clear; int claw_has_pole; double claw_pole[3], tail_keep; int tail_has_fore; double tail_fore, octo_arm_thick[2];
  /* in the water: a body that swims (its speed, and its weight for its size against water's); a fish (links, the
     most a link turns, waves on the body, water covered in a beat in lengths, height and width in lengths, tail fin
     and back fin, a dart's speed against the top speed, beats a second when hanging still) */
  int has_swim; double swim_v, swim_density;
  int has_fish, fish_n; double fish_amp, fish_wave, fish_stride, fish_deep, fish_wide, fish_tail, fish_fin, fish_burst, fish_idle;
  /* no legs, on land: a snake (worm_side 1) or a worm (0): links, radius in lengths, waves on the body, a snake's
     bends to each side in lengths or how much a worm's link shortens, how high the head is carried, how far a
     strike reaches in lengths; a blob: radius, how hard its points are drawn back, how fast a wobble dies, how much
     of a squash it lets stand, how high it hops in radii */
  int has_worm, worm_n, worm_side; double worm_thick, worm_waves, worm_amp, worm_head, worm_strike;
  int has_blob; double blob_r, blob_stiff, blob_damp, blob_give, blob_hop;
  /* a person: walks and runs as people do; how much higher than root_height the hips are held when nothing else is asked of them */
  int human; double tall;
  double loose;                                /* how loosely the body keeps time when it lives (cm_style.life); 0: by its legs */
  /* what a model that wears armour adds, in a copy of the character (0: as it is): how it holds things, and its surface */
  const cm_bulk *bulk; const cm_hull_point *hull; int n_hull;
  /* and what it carries (cm_style.weight): the body's own mass in kg (0: 75), a pack on the back and armour on it; and things of its own
     in place of the built-in ones, eleven of them, one for each CM_PROP_... (0: the built-in ones; cm_thing_plain fills one in) */
  double mass, burden_back, burden_body; const cm_held *held;
  /* where the neck begins, from the point between the shoulders (ahead, up), and how long it is up to the joint of the head; where a line
     of sight passes the head, from that joint (ahead, up, right: before the right eye, or beside a helmet too wide for a stock to be under the
     eye); how far in front of the line of the back the hollow of the right shoulder is. Without them: as the stand-in has them */
  int has_nape, has_face, has_pocket; double nape[3], face[3], pocket;
} cm_character;
/* The built-in thing of a kind. Copy it into place CM_PROP_... of an array of CM_PROPS, change what differs (its length, its grips, its
   mass), leave the others with len 0, and point ch->held at the array. */
int cm_thing_plain(int kind, cm_held *out);

/* Where to stand for a piece of work with the tool of that kit: out x, z and the heading; into: 0 for down; deep: less than 0 for as deep as it goes; heading: which way he
   would rather face (what is hit from the side is before him, and the way into it to his left); ground: how high the floor is. Returns how far off that is, or -1. */
double cm_work_from(const cm_character *ch, int kit, const double at[3], const double *into, double deep, double heading, double ground, double out[3]);

/* The built-in characters (clio_motion_characters.c, written by tools/spec.js from the reference). */
int cm_character_count(void);
const cm_character *cm_character_at(int i);
const cm_character *cm_character_find(const char *id);

typedef struct { int active, air, manual, early, has_start_w, has_tz, has_z0, has_tread; double s, rate, start[3], alpha0, roll0, on, tx, ty, tz, psi0, start_w[3], t_rem, z0, tread, hold[2]; int has_from, has_off; double from[4], off[4], off_a; int has_was, was_standing, has_shy; double was[2], shy[2]; int has_to; double to; } cm_swing;      /* from: where the foot was when the step changed its mind; off: what that is beside the new way */
typedef struct { double ball[3]; cm_swing swing; double alpha; cm_spring strike; int has_join; double join, slope, fwd, drop, ref_y, roll, turn, up; int has_w; double w[3], hd, psi, over, behind; } cm_leg_state;
enum { CM_JUMP_NONE, CM_JUMP_PREP, CM_JUMP_PUSH, CM_JUMP_AIR, CM_JUMP_LAND };
typedef struct { int stage, landed, pounce, struck, bumped, fell; double t, vy, y, v0, phi, acc, vx, top; } cm_jump;
/* land: leg, side, x y z, hd.  fire, reload, loaded: gun; fire: kind, the barrel (cm_held, bores).  throw: pos, vel, point (the target).  putdown: pos, hd.
   punch: kind, hand, pos, vel (the way the fist was going), miss.  strike: kind, pos (hilt), point, vel (the way the point is going).
   bite: pos (the muzzle), vel (the way it points), miss.  pounce: pos.  pinch: pos, hand (which claw), miss.
   sting: pos, miss.  grab by an octopus: pos, hand (which arm), miss.  ink: pos, vel.
   take, place: pos (where the thing was, or is put), hand, kind (CM_ITEM_...).  drop of a small thing: pos, hd.
   fall: nothing.  bump: x y z (the top edge of the face), over (how far above the feet), speed.
   impact: speed (downwards), drop (the height fallen), hard (0: nothing; 1: from three body lengths).
   splash: pos (on the surface), speed (downwards), drop (how deep the water is there).  dart: nothing.
   knock: pos, hard (m/s given to the body).  thud: part (CM_PART_...), pos, hard (m/s), share (of the weight).  rise: way
   (CM_WAY_...), pos.  set (a hand, knee or foot put down on the way up): part, pos, hard, share.  up: nothing.  fetched (what was
   dropped is in the hand again): kind (CM_PROP_...), pos.  trip: leg, pos, hard (m/s of the foot), over (1: more than can be
   caught).  slip: leg, pos, over.  beat (of wings, with the next one's way down): pos, hard, last (s).  alight: pos, hard.
   fold, unfold: pos.  pump (a fore-end that is worked): way and over (0 back, 1 home again), kind (1: a fired case comes out).
   work (with a tool): kind (CM_WORK_...), gun (the tool, CM_PROP_...), hand (how many blows before this one, or with it), pos, vel (the way it goes; thrown: how fast), speed (of what
   hits, m/s), hard (what it weighs, kg), and for what is thrown point (where it should come down) and last (when, s).
   met (a blade met something): kind (CM_SWING_...), part (what: CM_ROD_...), gun (who), pos, vel (the way it went there), speed (m/s), hard (its push, N s), over (how much that gives way). */
typedef struct { int type, leg, side, gun, kind, hand; double x, y, z, hd, pos[3], vel[3], point[3], miss, speed, drop, hard, over; int part, way; double share, last; } cm_event;
/* A timed action that takes over part of the upper body while the legs carry on. */
typedef struct {
  int kind, hand, done, live, gun, n_queue, queue[2], has_target, has_prev, has_rel0[2], has_prev_tip, side, arm;
  double t, dur, hit, target[3], prev[3], tw0, rel0[2][3], prev_tip[3];
  /* take and place: how far the knees and the back bend, the rise on the toes, the hop, the turn, the times out and back */
  double c, th, rise, hop, turn, tc, back, got, r, dmin; int has_got, aired, item;
  /* loading round by round: how many, how many are in, into an empty gun, broken off, when the hand goes back, where it was last */
  int n, k, empty, cut, has_at; double end, at[3];
  /* a blow: with what (blade: CM_PROP_...); how far it is in its own time (T), a second of which takes per; whether he goes on from it, and stood when it began; and from where hips,
     shoulders, hand, blade and shield came */
  int blade, go, still, has_from, leg0; double T, per, y, hy0, x0, v0, l0, foot, u0, rm[3], k0, pole[3], c0[3], from_p[3], from_d[3], from_n[3];
  /* the next one may begin; how much of the cut is done (s); how long the step (on, step), how far round, up and out it is laid for its target; stopped: when, where, by what
     that gives way, and how far on the hips were; what it has gone through; and where it will land, for whoever wants to meet it */
  int open, stopped, n_through, through[16], has_due; double s, on, step, yaw, tip, far_, keep, stop_T, stop_s, stop_give, stop_x, stop_l, due_at[3], due_dir[3], due_blade[3], due_t;
} cm_action;
/* Work with a tool: what is worked on, which way the tool goes into it and how deep, and how he bends for that (knees, back, the handle from square) */
typedef struct { double at[3], into[3], deep, c, th, dl; } cm_work_plan;
typedef struct { int on; double w, d[3], n[3]; } cm_lies;      /* how a thing lay at the last step, on its way from one hold to another */
typedef struct {
  int tool, kit, on, stage, n, hit, has_hold, has_to, has_prev, load;      /* stage: 0 up, 1 down, 2 stays in it; hit: what is to be told of (CM_WORK_...) */
  double t, w, x, amp, slow, sh, st, hold[3], to[3], prev[3], vel[3]; cm_work_plan p0, p1, p; cm_lies lies;
} cm_work;
typedef struct { double at[3], size[3], yaw, ca, hk; int held; } cm_carry;        /* size: depth, height, width */
/* A tail's links: each has an angle up or down (th), an angle to the side (ps), and their turning speeds. */
typedef struct { int n; double th[CM_MAX_CHAIN], ps[CM_MAX_CHAIN], vth[CM_MAX_CHAIN], vps[CM_MAX_CHAIN], by, vy, ay, dr[2], ax, az; } cm_chain;


typedef struct {
  double speed, crouch, steer;                 /* m/s; 0..1; -1..1 */
  int has_heading; double heading;             /* a direction to face, radians (instead of steer) */
  double dir;                                  /* the way to go, measured from the way the body faces */
  double jump;                                 /* 0 none; 1 a full jump; 0.3 to 1: that part of the full height */
  int has_hit; double hit[3];                  /* a blow that does not floor the body */
  int has_move; double move[2];                /* drift in the world while standing */
  int has_pounce, has_pounce_target; double pounce_target[3];
  /* the upper body (stage 3) */
  int has_aim; double aim[3];                  /* a point of the world to aim at: 0 none, 3 given (2: no z, the body's own is used) */
  int fire, armed, kit, reload;                /* armed: weapons out; kit: CM_KIT_... to change to, or 0 */
  int has_throw; double throw_target[3];       /* 1 throw ahead, 2 at the target */
  int has_pickup, pickup_has_at, pickup_has_heading, pickup_has_size; double pickup_at[3], pickup_heading, pickup_size[3];
  int putdown, guard, block;
  int punch, has_punch_target, has_track; double punch_target[3], track[3];      /* CM_PUNCH_... */
  int swing, swing_go; double swing_pace;      /* CM_SWING_...; 1: he goes on from where it took him; how fast (0, 1: as fast as people are) */
  int stance;                                  /* CM_STANCE_...: how a sword is held with both hands between blows (0: before him, and lower when he has stood for a while) */
  /* work with the tool in his hands, for as long as this is given and he stands: 1 at something before him (cm_work_spot), 2 at work_at; which way the tool goes into it (else down); how deep; blows in a
     second (0: as people do); where his other hand holds what the hammer hits; where he throws what he digs up. cm_work_from says where to stand. */
  int work, work_has_into, work_has_deep, work_has_hold, work_has_to; double work_at[3], work_into[3], work_deep, work_rate, work_hold[3], work_to[3];
  int has_swing_target; double swing_target[3];      /* what a blow should go through: he steps as far as that takes (track moves it until the cut begins) */
  /* what a blade can meet on its way: it is stopped there, and CM_EV_MET tells of it. They stay yours, and have to last as long as the step. */
  const cm_rod *near_; int n_near;
  /* a blow comes to parry_at, going parry_dir, with a blade that points along parry_blade (cm_coming gives the three): it is met before it gets there, for as long as this is
     given, with the shield if it comes from the left, from above or straight on, with the blade if from the right; or as parry_by says (1 the shield, 2 the sword) */
  int has_parry, has_parry_blade, parry_by; double parry_at[3], parry_dir[3], parry_blade[3];
  int hit_on;                                  /* what the blow falls on: 1 the shield, 2 the sword (that is knocked aside, and the body gets a part of it), 3 or 0 the body */
  /* animals: 1 at nothing in particular, 2 at the target */
  int bite, pinch, sting, grab, ink; double bite_target[3], pinch_target[3], sting_target[3], grab_target[3];
  /* off the ground (stage 4) */
  int has_depth; double depth;                 /* swimming: metres above the bottom */
  int has_height; double height;               /* flying: metres above the ground */
  int climb, drop;                             /* hanging from a ledge: pull up; let go */
  int die; double die_impulse[3];              /* knocked down: 1 from straight ahead, 2 with this push (world) */
  /* something small, with one hand: take it from where it is (hand: 0 the body chooses, 1 the right, 2 the left; item: CM_ITEM_...), put it down */
  int take, take_hand, take_item, place; double take_at[3], place_at[3];
  double dive;                                 /* a swimmer: how far under the surface it wants to be, in metres */
  int dart;                                    /* a fish: a burst of speed */
  int has_look; double look[3];                /* a person: a point to look at, without aiming at it */
  double low;                                  /* 0..1: with nothing to aim at, how far the muzzle points down */
  double pickup_mass;                          /* what the crate weighs, in kg (0: as a parcel of its size does) */
} cm_input;
/* How the motion is styled: 1 is the plain setting for the first five. still (0..1) takes the life out of a standing
   body: no shifting of weight, no breathing, no looking about (0: alive, the usual).
   life (0..1), for people: how much changes from one step to the next, how much they look about and shift from leg to
   leg when they stand (0: every stride the same, as a clip that loops needs it; 1: as people are).
   stairs (0..1), for people: how much they take steps in the ground as steps (1: a foot whole on each tread; 0: as any
   uneven ground).
   weight (0..1), for people: how much what they carry is felt - guns, a case, a crate, a pack, armour (see cm_character): they lean
   against it, take shorter steps, start, stop and turn slower, and what they hold lags and swings.
   ease (0..1): how much of the breaks in a part's speed are taken out of the pose (js/ease.js). It keeps its own memory, so either ask
   for it at every step or not at all.
   Start from CM_STYLE, so that a field added later has its usual value. */
typedef struct { double bounce, stride, arm, lean, step, snap, still, life, stairs, weight, ease; } cm_style;
extern const cm_style CM_STYLE;                /* 1, 1, 1, 1, 1, 0.3, 0, 0, 1, 0, 0 */
/* How somebody goes about walking, against the average person. Times what that one does: stride, hips (how far they tip), turn (how far they
   turn), sway, twist (of the shoulders against the hips), arm (their swing), width (between the feet), toes (turned out), bounce, own (how much
   one step differs from the next). As it is: chest (how much of the sway the chest leaves out; 0.5 for the average, less than nothing and the
   shoulders roll). Added: out (elbows away from the body), elbow (bent), lean, chin (radians), fist (0..1, for the hands of a model). */
typedef struct { double stride, hips, turn, sway, chest, twist, arm, width, toes, bounce, own, out, elbow, lean, chin, fist; } cm_manner;
enum { CM_MANNER_NONE, CM_MANNER_MAN, CM_MANNER_WOMAN, CM_MANNER_TRAINED_MAN, CM_MANNER_TRAINED_WOMAN };
const cm_manner *cm_manner_of(int which);      /* one of the above; CM_MANNER_NONE: the average person */

/* Ground height at a point of the world. */
typedef double (*cm_terrain_fn)(double x, double z, void *user);

typedef struct { double hip[3], knee[3], ankle[3], ball[3], heel[3], toe[3], target[3]; int planted, has_foot, has_target, side; } cm_leg_pose;
typedef struct {
  double root[3], pitch, heading, crouch;      /* points are in world coordinates */
  int legs;
  cm_leg_pose leg[CM_MAX_LEGS];
  int gait;                                    /* CM_GAIT_... */
  double Fr, stride, period, duty, run, v, turn;
} cm_ground_pose;

typedef struct { double shoulder[3], elbow[3], hand[3]; int side; } cm_arm_pose;
/* A thing held in the hands. For a sword 'muzzle' is its point and 'body' where the blade starts. work: how far back a fore-end that is worked
   is now (m); load: 1 while the other hand has the round it is loaded with, which lies from mag_a to mag_b. bore: of a gun with barrels of its own (cm_held), the
   one the last shot went through; cm_muzzles gives their places. */
typedef struct { int kind, has_fore; double o[3], muzzle[3], body[3], grip[3], grip_low[3], fore[3], mag_a[3], mag_b[3], dir[3], up[3], flash, stow, work, load; int has_bore, bore; double meets; } cm_prop_pose;      /* meets: how far a blade is put in the way of a blow */
/* What a blade is drawn from, at the left hip: its mouth, the way it goes, the side the blade's back is on, its end; kind: whose it is (CM_PROP_...); held: how much the
   left hand has it, at its mouth. */
typedef struct { int kind; double o[3], dir[3], up[3], end[3], held; } cm_sheath_pose;
#define CM_MAX_PROPS 4
typedef struct { double c[3], f[3], u[3], side[3], size[3]; int held; } cm_carry_pose;
typedef struct { double c[3]; int hand, kind; } cm_item_pose;
typedef struct { double joint[3], base[3], tip[3], dir[3], flash; int side; } cm_mount_pose;
typedef struct { double shoulder[3], elbow[3], wrist[3], tip[3], finger_a[3], finger_b[3], open; int side; } cm_claw_pose;
typedef struct { double root[3], mid[3], tip[3], t1[3], t2[3], chord; int side; } cm_wing_pose;
typedef struct {
  int kind;                                    /* CM_BIPED, ... */
  cm_ground_pose base;                         /* root, pitch, heading, crouch, legs, gait */
  double lean, pack, chest[3], head[3], gaze[3], u[3], f[3], side[3];
  double cheek;                                /* how much the head is behind the sights of what is aimed (0..1) */
  int has_look; double look[3], hside[3];      /* where the eyes look (gaze is the way the face points); the head's own right-hand side */
  cm_arm_pose arm[2];                          /* bipeds: right, left */
  int n_props; cm_prop_pose prop[CM_MAX_PROPS];      /* (more than two only while something lies on the ground that was dropped) */
  int has_sheath; cm_sheath_pose sheath;
  int has_carry; cm_carry_pose carry;
  int has_item; cm_item_pose item;             /* a small thing in one hand */
  double grenade[3]; int grenade_held;
  int n_mounts; cm_mount_pose mount[2];        /* the mech's guns; one gun, jaw or sting for the others */
  /* horizontal bodies */
  int body;                                    /* CM_BODY_...: which of the fields below are filled */
  double axis[3], up[3], back[3], front[3], neck[3], eye[3], dome[3], tail[3], jaw, alert, flex;
  int n_tail_pts; double tail_pts[CM_MAX_CHAIN + 1][3];
  int n_claws; cm_claw_pose claw[2];
  int has_thorax; double thorax[2][3];
  int n_arms; double arms[CM_MAX_LEGS][7][3];  /* the octopus's arms, seven points each */
  int has_mantle; double mantle_c[3], mantle_tip[3], mantle_r;
  int n_wings; cm_wing_pose wing[2];
  int swimming, flying, climbing;              /* in the water; in the air; on a ladder or a ledge (then no carry, grenade or side) */
  int down, no_tail;                           /* lying as a ragdoll (no carry or grenade); a body with no tail point */
  int riding, n_reins; double reins[2][2][3];  /* in the saddle; the reins, each from a hand to the bit or the neck strap */
  /* bodies with no legs: a fish, a snake or a worm is a spine of n_spine + 1 points from the nose back (radii: how
     thick a snake or worm is at each); a fish has a roll, four fins (tail, back, right, left: each from its root to
     its tip) and may be aground (then swimming is 0); a snake has a tongue (how far out); a blob has CM_BLOB_N points
     of radius blob_r, its size (long, tall, wide) and two eyes. mouth: where the mouth is */
  int n_spine; double spine[CM_MAX_SPINE + 1][3], radii[CM_MAX_SPINE + 1], roll, tongue, fins[4][2][3], mouth[3];
  double blob_pts[CM_BLOB_N][3], blob_r, blob_size[3], eyes[2][3];
  /* a person who lies, gets up or flies: the hips and the chest each have their own way up, and the body bends between them;
     rising: how far he is his standing self again (0 to 1); the axis each foot turns about; a hand flat on the ground: how
     much, and which way its fingers point; has_grenade: there is one although he is down */
  int has_ways, soaring, has_grenade; double hu[3], cu[3], rising; int has_across; double across[2][3], press[2], press_way[2][3];
} cm_pose;

/* Things that lie about, and how somebody goes about them. A thing: where its middle is (x, z), how deep (along x when yaw is
   0), high and wide it is. What a person sees he steps over or onto, what he does not see he trips over; where the floor gives
   less hold than a step asks of it he slips. heed: how often he sees a thing, 0 to 1, and how careful he is where it is
   slippery; steady: how well he catches himself, 1 as people do; up: he gets up again after so many seconds (below 0: he stays). */
typedef struct { double at[2], size[3], yaw; } cm_thing;
enum { CM_WAY_ANY, CM_WAY_SIT, CM_WAY_KNEES };
typedef struct { int has_to; double to; int way; double pace; int leave; } cm_rise_wish;      /* to: the heading he ends with; pace: 1 as people do (0 is 1 too); leave: what he dropped stays where it is */
typedef struct { double heed, steady, up; cm_rise_wish rise; } cm_minds;
typedef struct {
  int on, busy; unsigned rng; unsigned char saw[CM_MAX_THINGS];      /* 1 seen, 2 overlooked */
  struct { int on, leg, thing, back, late, fall, down, has_y; double t, at[3], top, over, y; } trip;
  struct { int on, said; double v[2], d[2], t, over; } slide[2];
  int has_toe[2], side[2], which[2]; double toe[2][2][3], lift[2], care, wary, arms, now, back;
} cm_path;

/* The ragdoll: the joints as point masses in the body's forward-up plane (each keeps its sideways offset), held
   together by bone lengths, a few limits and the ground; tails and claws as limp chains. */
#define CM_RAG_MAX 24
typedef struct { double p[2], q[2], z, r, w; int hit; } cm_particle;
typedef struct { int a, b, has_dz; double rest, dz; } cm_rag_link;
typedef struct { int a, b, c, sign; } cm_rag_sign;
typedef struct { int n, on; double p[CM_MAX_CHAIN + 1][3], q[CM_MAX_CHAIN + 1][3], seg[CM_MAX_CHAIN], r; } cm_limp;
typedef struct {
  double frame[5], h, t, still, aim, tw, gaze_off, dt;
  int asleep, wet, n, n_bones, n_mins, n_maxs, n_signs, n_upper, n_center, upper[2], center[2];      /* wet: it has been under water */
  cm_particle P[CM_RAG_MAX];
  cm_rag_link bones[CM_RAG_MAX], mins[CM_RAG_MAX], maxs[4];
  cm_rag_sign signs[CM_RAG_MAX];
  int root, chest, head, back, front, mid, knee[CM_MAX_LEGS], ankle[CM_MAX_LEGS], toe[CM_MAX_LEGS], elbow[2], hand[2], prop_s[2], prop_m[2];
  /* what is kept of the pose the body had when it went down */
  int legs, arm_side[2], n_props, prop_kind[2], n_mounts, mount_side[2], n_claws, claw_side[2];
  double arm_sh_z[2], mount_z[2];
  cm_limp tail, claw[2];
} cm_ragdoll;

/* A ladder standing in front of the body: x is how far ahead it is (in the frame the body had when it took hold),
   rung(k) the height of rung k, about y0 + k * spacing (the rungs need not be even). */
typedef struct { double x, y0, spacing; double (*rung)(int k, void *user); void *user; } cm_ladder;

/* Everything a character carries from one step to the next. */
enum { CM_HABIT_STRIDE, CM_HABIT_ARM, CM_HABIT_ARM_SIDE, CM_HABIT_ELBOW, CM_HABIT_ELBOW_SIDE, CM_HABIT_LEAN, CM_HABIT_TURN, CM_HABIT_CHIN, CM_HABIT_LOOK,
  CM_HABIT_WIDTH, CM_HABIT_BOUNCE, CM_HABIT_OUT, CM_HABIT_HIPS, CM_HABITS };
typedef struct cm_state {
  double t, x, y, v, a, phase, crouch;
  cm_gait_state gait;
  int standing;
  cm_spring g_ref, pitch, pack, hop, bank, side, lean, rise, flinch, guard, stance;
  double reach_drop, pack_vy, last_y, air_b, idle_t;
  double px, pz, h, om, kv[2];                 /* place in the world, heading, turn rate, slide after a blow */
  int flinch_dir, has_vl;
  double vl[2], tv[2], mv[2], lag;
  int carry, act;                              /* a crate is in hand or being handled; the action in progress (CM_ACT_...) */
  /* what a blow does to hips and feet: how much he stands ready for the next (q), the turn of the hips, how fast the body goes on, where each foot belongs
     from its usual place, how far the heels are up; the rest: as it was at the last step, for the next blow to begin there */
  struct { cm_spring q; double hy, v, f[2][2], heel[2], hy1, x1, v1, l1, f1, u1, k1, rm[3], pole[3], fought; int has_blade; double p[3], d[3], n[3]; int one; double fast, side, c1[3], at[4]; cm_spring out[2]; cm_spring hip, turn; int has_hold; double hold_p[3], hold_d[3], hold_n[3]; } bl;
  /* what he does to meet a blow, with the shield (a) and with the blade (b): how much of it is there, where the blow comes; not while his own arm is in the way (free); where the two are for
     it; and what blows do to them (ja, jb) */
  struct { cm_spring a, b, free_, ja[3], jb[3]; int has_at, has_blade, has_shield, has_sword; double at[3], dir[3], blade[3], so[3], sd[3], sn[3], p[3], d[3], n[3], up[3]; int hang; } ward;
  double act_crouch, act_back, act_rise, hop_want;      /* what the action in progress asks of the legs: a squat, the hips back, up on the toes, a hop */
  int has_item, item_kind, item_hand, faced;   /* a small thing in one hand; stopped against a face */
  int has_item_pos; double item_pos[3];        /* where it was in the world at the last step */
  cm_spring brace; double brace_h, stun;       /* out of a hard landing */
  cm_action action;
  cm_work work; double tool_up; cm_lies tool_lies;      /* work with a tool; how far it is on his shoulder; how it lies on its way off his back */
  cm_carry crate;
  cm_spring aim, twist, armed, kick[2], block;
  double draw_q;                               /* a blade: 0 at home in its scabbard, 1 in the hand, or in both */
  double flash[2], cool, ac_tw, ho_rel[2][3];
  int gun, kit, ammo[2], has_ho_rel[2], bore[2], shot[2];      /* bore: the barrel that is next, shot: the one the last shot went through */
  cm_spring jaw;
  double ink_t;
  cm_chain tail;
  /* off the ground (stage 4) */
  int mode;                                    /* CM_MODE_... */
  double swim_vm, fly_vy, fly_effort;
  cm_chain arm[CM_MAX_LEGS];                   /* the octopus's arms in the water */
  const cm_ladder *ladder;                     /* the ladder being climbed (must outlive the climb) */
  double lad_frame[5], lad_y;                  /* the frame the body had when it took hold: local x, px, pz, cos, sin */
  struct { int k, swinging, from, to; double s, dur, psi; } limb[4];
  struct { double ex, ey, t; int up; cm_spring sw; } ledge;
  int has_crate_pos; double crate_pos[3];
  int has_last; cm_pose last;                  /* the pose of the last step: what a ragdoll starts from */
  cm_ragdoll rag;
  const struct cm_state *mount; const cm_character *mount_ch;       /* riding: the body ridden (must outlive the ride) */
  struct { cm_spring d; int has_sy; double sy, svy, acc, pv; } ride;
  cm_jump jump;
  /* water: the surface (set with cm_set_water; none: no water, but a fish is then in water everywhere), how deep
     the body wades (0 to 1), and what a swimmer, a fish, a snake or worm, and a blob carry from step to step */
  cm_terrain_fn water; void *water_user;
  double wade;
  struct { int on; double vy, k, t, sub, work; cm_spring pit; } swim;
  struct { int on, dead, turn; double vm, dart, vy; cm_spring bend; } fish;
  struct { int on, dead, struck, n_trail; double trail[CM_MAX_TRAIL][2], ds, d0, u, strike; cm_spring limp; } worm;
  struct { int on, dead; double x[CM_BLOB_N][3], v[CM_BLOB_N][3], roll, air, vy_top, hop_t, dist; cm_spring flat; } blob;
  /* a person's own ways (cm_set_seed) and random numbers; what differs from step to step, asked for and reached; where the
     eyes and the head are; the leg rested on; how tall the body stands; whether it is aiming, eased */
  unsigned seed, rng;
  double habit[CM_HABITS], vary[8], vary_now[8], stride_k, aim_k, tall;
  /* how high or low it is aimed, and the back's part of that; how a gun for the shoulder is held (worked out when it is taken up); a fired case is still in it */
  double aim_up; cm_spring back; struct { const cm_held *of; cm_bulk at; } hold; int spent;
  /* the rhythm of the steps: the pace now, how it drifts, and for each leg how much sooner or later it steps, by habit, next
     time and now, how far beside its place it comes down and how high it is lifted */
  struct { int on; double k, slow[2], own[CM_MAX_LEGS], to[CM_MAX_LEGS], off[CM_MAX_LEGS], at[CM_MAX_LEGS][2], high[CM_MAX_LEGS]; } beat;
  struct { double t, wait, yaw, pitch, eye[2]; cm_spring head[2]; } look;
  struct { double t, wait; int side; cm_spring x; } rest;
  /* stairs, as a person feels them once a step: the edges ahead (where, how much up or down, the height before), the
     depth of the treads and the height of the steps, how many are taken in a stride, up (1) or down (-1), the way the
     ground slopes; how much the body is on stairs, eased; what speed it has gained going down; how far its steps are off the treads */
  struct { int n, many, way; double edge[CM_MAX_EDGES][3], deep, rise, slope, on, push, off; } tread;
  /* a person's manner (cm_set_manner); what is carried, as it is felt; how fast the squat is going */
  cm_manner manner; double crouch_v;
  struct { int on; cm_spring m, x, z; double hands, q, lean, side; int held, moved; double at[3], hd, v[3], yv, a[3], ya, o[3], d[3], r[2], e[2]; } load;
  /* a shot, as it goes through him, and how he stands to it (js/core.js, standTo): the hips forward and to the right (b, s, m); the trunk forward and to
     the right, the head (l, t, n, rad); how much he stands to it and his feet for it (q, w); the mean push (f, N), how much of it he has met (c); how
     long it has been going on and since the last shot; how much this gun asks for, whether it is at the hip, since when it is not used; where it takes hold */
  struct { int on, hip; cm_spring b, s, l, t, n, q, w; double f, c, age, last, hard, late, ly, lz; } recoil;
  int has_local; struct { double root[3]; int n; cm_prop_pose prop[2]; int carry; double crate[3]; } local;      /* where his things were at the last step, in his own frame */
  double crate_mass;
  struct cm_eased *eased;                      /* cm_give_ease: room for cm_style.ease */
  int legs;
  cm_leg_state leg[CM_MAX_LEGS];
  int n_events;                                /* read, then set to 0 */
  cm_event events[CM_MAX_EVENTS];
  /* what lies about and what the floor holds (cm_set_things, cm_set_friction), and how he goes about it */
  const cm_thing *things; int n_things; cm_terrain_fn friction; void *friction_user;
  cm_minds minds; cm_path path;
  struct cm_falls *falls; struct cm_wings *wings;      /* cm_give_falls, cm_give_wings */
} cm_state;

void cm_state_init(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
/* Water: a function that gives the height of the surface at a place in the world, or CM_NO_WATER where there is
   none. Set it once (0 to take it away again); it is asked at every step. */
#define CM_NO_WATER (-1e9)
void cm_set_water(cm_state *s, cm_terrain_fn water, void *user);
/* A person's own way of moving, from a whole number: the length of the step, how the arms are carried, how upright, how
   often they look about (0: none of it, the average person). The same number gives the same person in every language. */
void cm_set_seed(cm_state *s, unsigned seed);
/* His manner: one of cm_manner_of or your own; much: how much of it (1 all, 0.5 half way from the average person, 1.5 more than that); 0: none. */
void cm_set_manner(cm_state *s, const cm_manner *m, double much);
/* For cm_style.ease: room of its own beside the state, cm_ease_size() bytes, which stays where it is as long as the state is used (0 takes it
   away). Without it ease does nothing. */
int cm_ease_size(void);
void cm_give_ease(cm_state *s, void *room);
void cm_step_ground(cm_state *s, const cm_character *ch, const cm_input *in, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_ground_pose *out);

/* Stage 3: one step of a whole character on the ground: legs and hips, then the upper body, weapons and actions,
   for every built-in character, and from stage 4 in the water, in the air, on a ladder and on a ledge. Returns 0
   lying as a ragdoll or riding. in->die hands the body to its ragdoll from wherever it is. */
int cm_step(cm_state *s, const cm_character *ch, const cm_input *in, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *out);
/* Stage 4: off the ground. cm_step goes on stepping a character in whatever mode these put it in. Each returns 1 if
   it took effect. Leaving a mode stands the body on the ground where it is. */
int cm_enter_swim(cm_state *s, const cm_character *ch);                       /* the octopus */
int cm_leave_swim(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
int cm_enter_fly(cm_state *s, const cm_character *ch);                        /* the wasp, the dragon */
int cm_leave_fly(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
int cm_enter_ladder(cm_state *s, const cm_character *ch, const cm_ladder *ladder);      /* bipeds; speed climbs */
void cm_leave_ladder(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
int cm_grab_ledge(cm_state *s, const cm_character *ch, const double edge[3]);  /* bipeds; in.climb pulls up, in.drop lets go */
/* ------------------------------------------------------------------------------------------------ the skeleton, live
   Stage 5a. What a game needs to move a model, or to draw a character's parts, from a pose while it runs.
   The rigs are data (clio_motion_rigs.c, written by tools/spec.js): for each character, and each of the soldier's
   kits, its joints (with the template pose, the pose models are built in) and the parts those joints carry. */
#define CM_MAX_JOINTS 56
#define CM_MAX_PARTS 64
/* o, x, y, z: where the joint is in the template pose and how it is turned (y along its bone, x to its side).
   ref: which way its side is taken from (0 the body's left, 1 forwards). carried: a joint for something the body
   carries (weapon, magazine, pack, load). */
typedef struct { const char *name; int parent, ref, carried; double o[3], x[3], y[3], z[3]; } cm_rig_joint;
/* A part of the stand-in model, in its joint's own frame: a capsule from a to b of radius r (has_b 0: a ball).
   end: where a picture laid along the part ends, if not at b. on: the centre of the rounder part this one sits on
   (an eye on a head). color: 0xRRGGBB. layer: its place in the draw order of a side view (low is behind).
   shade: 0 dark to 4 light. part: the image part it is the bone of; of: the image part it belongs to. */
typedef struct {
  int joint, has_b, has_end, has_on; double a[3], b[3], end[3], on[3], r; unsigned color; const char *group; double layer; int shade;
  const char *part, *of; int raw, sq;
} cm_rig_part;
typedef struct { const char *name, *id; int kit; double ears; int n_joints, n_parts; const cm_rig_joint *joints; const cm_rig_part *parts; } cm_rig;
int cm_rig_count(void);
const cm_rig *cm_rig_at(int i);
const cm_rig *cm_rig_find(const char *name);     /* "soldier", "soldier_pistols", "horse", ... */
/* The rig a pose belongs to: the character's, or for a soldier the one of the kit in the pose. */
const cm_rig *cm_rig_for(const cm_character *ch, const cm_pose *pose);

/* Where a joint is and how it is turned, in the pose's axes (x forward, y up, z to the right). */
typedef struct { double o[3], x[3], y[3], z[3]; } cm_joint;
/* Keep one for each character and set it to zero before its first use: a bone seen end on keeps the turn it had. */
typedef struct {
  const cm_rig *rig; int n; cm_joint joint[CM_MAX_JOINTS]; double heading;
  struct { int on, shade; double layer; } held[3];           /* props 0 and 1 and the grenade: their draw layer now */
} cm_skeleton;
/* Every joint of the rig for this pose, in the rig's order. Returns the number of joints, or -1 if the pose does not
   fit any rig. */
int cm_skeleton_step(const cm_character *ch, const cm_pose *pose, cm_skeleton *sk);
/* The 4 x 4 matrix, in glTF axes (+Y up, +Z forward) and written column after column, that takes anything bound to
   joint j from the template pose to where it is now. For a model built on templates/3d: world = move * rest. */
void cm_joint_move(const cm_skeleton *sk, int j, double m[16]);
/* A part where its joint has carried it. key and level are filled by cm_parts_order. */
typedef struct { const cm_rig_part *def; double a[3], b[3], end[3], on[3], layer, key; int shade, level; } cm_part;
/* The parts the joints carry, in the rig's order: out must hold sk->rig->n_parts of them. Returns how many. */
int cm_skeleton_parts(const cm_skeleton *sk, cm_part *out);
/* Back to front for a view turned by yaw (0: from the body's right side when its heading is 0). Sets key and level
   (the shade, 0 dark to 4 light, -1 for a part that glows) on each part and writes the parts' numbers in drawing
   order. The body seen from its other side has its near and far parts change places. */
void cm_parts_order(cm_part *parts, int n, double heading, double yaw, int *order);

/* Where a part's picture goes on the screen. A picture: its size in pixels, how it is laid along its bone (CM_AXIS_...,
   as in js/rig.js, SLOTS), and, for a picture cut from a drawing, its box in the bone's frame in metres with the
   bone's length and radius as they were drawn (has_box). a, b: the bone's ends on the screen (b 0 for a part with
   no length); rs: the part's radius there; ppm: pixels to a metre; flip: the body is seen from its other side.
   Out: move to (x, y), turn by rot (radians, clockwise on a screen whose y runs down), scale by (fx, fy), then draw
   the picture into the box (dx, dy, dw, dh). */
enum { CM_AXIS_BALL, CM_AXIS_UP, CM_AXIS_DOWN, CM_AXIS_RIGHT };
typedef struct { int axis, w, h, has_box; double box[4], len, r; } cm_picture;
typedef struct { double x, y, rot, fx, fy, dx, dy, dw, dh; } cm_placing;
void cm_part_place(const cm_picture *im, const double a[2], const double *b, double rs, double ppm, int flip, cm_placing *out);

/* Riding. cm_mount_up puts a biped on a body that has a saddle (0 if it cannot be ridden); from then on step the mount
   first with cm_step, then the rider with cm_step. The rider's hips are held to the seat by a spring, the feet stay in
   the stirrups, the hands hold the reins until a weapon is drawn; aiming, firing, reloading, the sword and throwing all
   work from the saddle. cm_dismount stands the rider beside the mount, on its left. */
int cm_mount_up(cm_state *s, const cm_character *ch, const cm_state *mount, const cm_character *mount_ch);
int cm_dismount(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
/* Back on the feet where the body lies, after a fall (a switch: it is not a get-up animation). */
void cm_stand(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user);
/* Stand a character somewhere in the world, facing a given way, feet on the ground there. */
void cm_place(cm_state *s, const cm_character *ch, cm_terrain_fn terrain, void *user, double x, double z, double heading);

/* ------------------------------------------------------------------------------------------ knocked down, up again, on wings
   Ports of js/fall.js, rise.js, stumble.js, wings.js and winged.js, for upright bodies that walk as people do (ch->human).
   They need room of their own beside the state, which stays where it is as long as the state is used: cm_falls_size() bytes
   for falling and getting up, cm_wings_size() for wings.
     cm_give_falls(&S, malloc(cm_falls_size()));
     cm_knock k; cm_knock_init(&k); k.push[0] = 260; k.up = 0.6;      260 N s forwards; up again after 0.6 s
     cm_knock_down(&S, ch, &k, terrain, user);                        and cm_step as ever; S.mode is CM_MODE_FALL, then CM_MODE_RISE */
int cm_falls_size(void);
void cm_give_falls(cm_state *s, void *room);
enum { CM_KNOCK_NOT, CM_KNOCK_SWAYS, CM_KNOCK_STEPS, CM_KNOCK_STAGGERS, CM_KNOCK_FALLS };
enum { CM_AT_CHEST, CM_AT_HEAD, CM_AT_HIPS, CM_AT_KNEES, CM_AT_POINT };
/* push: newton-seconds in the world, for a person of 75 kg some 60 a shove in a crowd, 120 a real one, 250 a tackle, 500 a car;
   where it lands (CM_AT_...; CM_AT_POINT: at); out: knocked out; mass in kg (0: 75); steady: how well he stands, 1 as people do;
   up: he gets up again after lying still for so many seconds (below 0: he stays down). */
typedef struct { double push[3]; int where; double at[3]; int out; double mass, steady, up; cm_rise_wish rise; } cm_knock;
void cm_knock_init(cm_knock *k);
int cm_knock_down(cm_state *s, const cm_character *ch, const cm_knock *k, cm_terrain_fn terrain, void *user);      /* CM_KNOCK_... */
/* Up from the ground, when he lies there: the way he takes (CM_WAY_...), or 0 if he cannot. */
int cm_get_up(cm_state *s, const cm_character *ch, const cm_rise_wish *wish, cm_terrain_fn terrain, void *user);
/* What was dropped in a fall and still lies there, or is being fetched: how many things. They are in the pose's props. */
int cm_lost(const cm_state *s);
int cm_lies_still(const cm_state *s);          /* down, and nothing of him moves any more */
/* Things that lie about (not copied: they stay where they are; at most CM_MAX_THINGS), what the floor holds at a place (0.7
   dry, 0.25 wet tiles, 0.12 oil, 0.05 ice; 0: dry everywhere), and how he goes about it (0: he sees nothing, stands as people
   do and stays down). Without cm_give_falls he always catches himself. */
void cm_set_things(cm_state *s, const cm_thing *things, int n);
void cm_set_friction(cm_state *s, cm_terrain_fn friction, void *user);
void cm_set_minds(cm_state *s, const cm_minds *minds);
/* How a thick body holds things: how far its chest reaches to the front and to the sides, its hips to the side (0: as the
   chest), how thick a forearm is (0: 5 cm), how high the shoulders stand over the chest's middle (m). Set ch->bulk to out. */
void cm_bulk_fit(const cm_character *ch, double front, double wide, double hip, double arm, double top, cm_bulk *out);
/* The surface of a built-in person, from the stand-in model: writes at most CM_MAX_HULL points, returns how many. */
int cm_hull_of(const cm_character *ch, cm_hull_point *out);

int cm_wings_size(void);
void cm_give_wings(cm_state *s, void *room);
enum { CM_WINGS_NONE, CM_WINGS_BAT, CM_WINGS_DRAGON, CM_WINGS_FEATHERS };
#define CM_WING_FINGERS 4
#define CM_WING_CORNERS 2200
#define CM_WING_INDEX 11000
/* Puts a pair of wings on a body (span in metres, tip to tip; 0: as fits it), or takes them off. For a body with wings of its
   own (ch->has_fly) they take the place of those: draw the one or the other. */
int cm_wear_wings(cm_state *s, const cm_character *ch, int kind, double span);
int cm_take_off(cm_state *s, const cm_character *ch);      /* people only; then cm_step as ever: speed, steer, height */
int cm_land(cm_state *s);
/* The wings as they are now: call cm_dress once after each step. wing[0] is the right one. Corners and normals are in the
   world; index and color (r, g, b of each corner, 0 to 1, linear) stay the same as long as the kind does. */
typedef struct { double arm[3][3], finger[CM_WING_FINGERS][3][3], up_arm[3], up_fore[3], up_hand[3]; } cm_wing_joints;
typedef struct {
  int kind, fingers, corners, indices; double open;      /* open: 0 folded, 1 spread */
  const unsigned short *index; const float *color;
  cm_wing_joints joints[2]; const float *p[2], *n[2];
} cm_wings_now;
int cm_dress(cm_state *s, const cm_character *ch, const cm_style *st, double dt, cm_wings_now *out);      /* 0: it wears none */

/* Start a reload by hand (asked: reload full weapons too). Returns 1 if it started. */
int cm_start_reload(cm_state *s, const cm_character *ch, int asked);
/* Where the shots come out of a thing of pose->prop: the ends of the barrels the last one went through, or (all) of all it has (cm_held, bores). Returns how many. */
int cm_muzzles(const cm_character *ch, const cm_prop_pose *w, int all, double out[8][3]);
/* A body as a blade meets it (see cm_rod): for cm_input.near_ of whoever strikes at it. who: goes into each. Returns how many (at most CM_MAX_RODS). */
int cm_shapes(const cm_character *ch, const cm_pose *pose, int who, cm_rod *out);
/* How far from him a slash with that kit lands, with the arm and without the step (m; 0: it has no blade): for whoever keeps his distance. */
double cm_reach_of(const cm_character *ch, int kit);
/* A blow that is on its way: where the blade will be as it lands, which way it goes there and the way it points; returns in how many seconds, or 0 if there is none (any more).
   The three go into the other one's cm_input.parry_at, parry_dir and parry_blade. */
double cm_coming(const cm_state *S, double at[3], double dir[3], double blade[3]);
/* What he would work on if he is not told (inp->work = 1), with the tool in his hands: a nail on a bench, a log on a block, the ground before him; side: a nail in a wall, a tree.
   0: he has no tool. */
int cm_work_spot(const cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int side, double at[3], double into[3], double to[3]);

/* ------------------------------------------------------------------------------------------------ for other languages
   A body behind a handful of calls that take and give plain numbers, for a program that loads this library at run
   time (Python's ctypes, C#'s P/Invoke, GDExtension...). The shared library (make shared: libclio_motion.so, .dylib,
   clio_motion.dll) exports these and nothing else.

     void *b = malloc(cm_body_size());
     cm_body_init(b, "hyena", NULL);                 0, or -1 if there is no such character
     double in[CM_NIN] = { 0 }; in[0] = 1.4;         the inputs as numbers: see cm_input_from_numbers
     cm_body_step(b, in, 1.0 / 60);
     n = cm_body_joints(b, joints);                  n joints, twelve numbers each: place, then its x, y and z axes

   A body must stay where it is in memory (its rider, if it has one, points at it). The ground is flat unless
   cm_body_ground_... says otherwise. Nothing here is safe to call for one body from two threads at once. */
#if defined(CM_STATIC)
#  define CM_API
#elif defined(_WIN32)
#  if defined(CM_BUILD)
#    define CM_API __declspec(dllexport)
#  else
#    define CM_API __declspec(dllimport)
#  endif
#elif defined(__GNUC__)
#  define CM_API __attribute__((visibility("default")))
#else
#  define CM_API
#endif
/* Building the shared library on Linux: the maths it calls are asked for as the oldest C library has them, so that
   one built on a new system loads on an old one too. */
#if defined(CM_BUILD) && defined(__linux__)
#  include <math.h>
#  if defined(__GLIBC__) && defined(__x86_64__)
__asm__(".symver exp,exp@GLIBC_2.2.5"); __asm__(".symver pow,pow@GLIBC_2.2.5"); __asm__(".symver fmod,fmod@GLIBC_2.2.5");
__asm__(".symver log,log@GLIBC_2.2.5");
#  elif defined(__GLIBC__) && defined(__aarch64__)
__asm__(".symver exp,exp@GLIBC_2.17"); __asm__(".symver pow,pow@GLIBC_2.17"); __asm__(".symver fmod,fmod@GLIBC_2.17");
__asm__(".symver log,log@GLIBC_2.17");
#  endif
#endif
#define CM_VERSION "0.50.0"
#define CM_NIN 82                                  /* how many numbers the inputs are */
#define CM_NIN2 92                                 /* with the ones that came after 0.29 (cm_input_from_numbers_n) */
#define CM_NIN3 94                                 /* and with the ones that came with 0.31: 92 dive (metres under the surface)  93 dart */
#define CM_NIN4 98                                 /* and with 0.33: 94 look  95-97 at what point */
#define CM_NIN5 100                                /* and with 0.40: 98 low (how far the muzzle points down)  99 what the crate picked up weighs */
#define CM_NIN6 102                                /* and with 0.43: 100 swing_pace  101 swing_go */
#define CM_NIN7 120                                /* and with 0.44: 102 has_swing_target  103 swing_target[3]  106 has_parry  107 parry_at[3]  110 parry_dir[3]  113 has_parry_blade
                                                      114 parry_blade[3]  117 parry_by  118 hit_on  119 (what is near: see cm_body_near) */
#define CM_NIN8 121                                /* and with 0.45: 120 stance (CM_STANCE_...) */
#define CM_NIN9 140                                /* and with 0.46: 121 work (1 at what is before him, 2 at the place given)  122 at[3]  125 has_into  126 into[3]  129 rate  130 has_hold  131 hold[3]
                                                      134 has_deep  135 deep  136 has_to  137 to[3]: the 19 numbers of cm_body_work */
#define CM_NTHING 26                               /* how many numbers a thing is (cm_body_thing) */
#define CM_NEV 45                                  /* how many kinds of event there are (CM_EV_... run from 1) */

/* The inputs from CM_NIN numbers, in the order the recorded runs keep them (tools/golden.js: inputLine, inputLine3):
   0 speed  1 crouch  2 steer  3 a heading is given  4 heading  5 dir  6 jump (1 a full one, 0.3 to 1 that part of one)  7 a blow  8-10 its push  11 a drift
   12-13 its velocity  14 pounce  15 at a target  16-18 the target
   19 aim: how many numbers (0 none, 2, 3)  20-22 the point  23 fire  24 armed  25 kit (0 as it is, 1 rifle, 2 pistols,
   3 sword)  26 reload  27 throw (1, 2 at a target)  28-30  31 pickup  32 at a place  33-35  36 with a heading  37
   38 with a size  39-41  42 putdown  43 guard  44 block  45 punch (1 jab, 2 cross, 3 hook)  46 at a target  47-49
   50 track  51-53  54 swing (1 slash, 2 chop, 3 thrust, 4 backhand)  55 bite (1, 2 at a target)  56-58  59 pinch  60-62
   63 sting  64-66  67 grab  68-70  71 ink  72 a depth is given  73 depth  74 a height is given  75 height  76 climb
   77 drop  78 die (1 from straight ahead, 2 with a push)  79-81 the push */
CM_API void cm_input_from_numbers(const double *v, cm_input *in);
/* The same from n numbers. Past the first CM_NIN: 82 take  83-85 where  86 hand (0 the body chooses, 1 right, 2 left)
   87 item (CM_ITEM_...)  88 place  89-91 where  92 dive  93 dart  94 look  95-97 at what point  98 low  99 the crate's mass. What n leaves out is
   left unset. */
CM_API void cm_input_from_numbers_n(const double *v, int n, cm_input *in);

CM_API const char *cm_version(void);
CM_API int cm_body_size(void);
/* style: seven numbers (bounce stride arm lean step snap still), or NULL for the plain one. */
CM_API int cm_body_init(void *body, const char *character, const double *style);
/* The ground: flat; a sum of n waves (height kx kz phase each: height * sin(kx x + kz z + phase)) with, if has_wall,
   wall_h more beyond x = wall_x; or a grid of heights, nx by nz, cell apart, from (x0, z0), row after row along x -
   between its points the height is blended, beyond its edge it is the edge's. The grid is not copied: it has to stay.
   Stairs: from x on, n steps, each rise high and deep deep, up (rise below 0: down); top metres beyond the last edge as
   many the other way. They are added to the waves last given (or to flat ground), and gone when others are given.
   After changing the ground, cm_body_reset starts the body again on it, standing at the origin. */
CM_API void cm_body_ground_flat(void *body);
CM_API int cm_body_ground_waves(void *body, int n, const double *waves, int has_wall, double wall_x, double wall_h);
CM_API int cm_body_ground_steps(void *body, double x, double rise, double deep, int n, double top);
CM_API int cm_body_ground_grid(void *body, double x0, double z0, double cell, int nx, int nz, const double *heights);
CM_API void cm_body_reset(void *body);
CM_API void cm_body_place(void *body, double x, double z, double heading);
/* One step. in: CM_NIN numbers, or NULL for the same inputs as the last step. Returns 0, or -1 if the step failed. */
CM_API int cm_body_step(void *body, const double *in, double dt);
/* Something small, taken with one hand from a point of the world at the next step (hand: 0 the body chooses, 1 the
   right, 2 the left; item: CM_ITEM_...), or put down there. What the body does about it follows from where the point
   is: a squat, a lean, a stretch on the toes, a hop. A CM_EV_TAKE or CM_EV_PLACE event says that the hand got there. */
CM_API void cm_body_take(void *body, const double *at, int hand, int item);
CM_API void cm_body_put(void *body, const double *at);
/* Water: a level surface at that height (has 0: none; a fish is then in water everywhere). A swimmer's wish to be so
   far under it, from now on; a fish's burst of speed at the next step. */
CM_API void cm_body_water(void *body, int has, double level);
CM_API void cm_body_dive(void *body, double metres);
CM_API void cm_body_dart(void *body);
/* People: how alive they are (0..1: how much changes from step to step, how much they look about and shift their weight;
   0, as a new body has it: every stride the same) and a person's own ways from a whole number (0: the average person;
   the same number, the same person). Both stay through a reset. And a point of the world to look at without aiming at
   it, from now on; NULL: wherever they like. */
CM_API void cm_body_life(void *body, double amount, int seed);
CM_API void cm_body_look(void *body, const double *at);
/* People: how somebody goes about walking (which: CM_MANNER_...; own: sixteen numbers in the order of cm_manner instead, or NULL) and how
   much of it (1; 0.5 half way from the average person, up to 1.5). What they carry is felt (0..1; 0, as a new body has it: not at
   all); what the body itself weighs in kg (0: 75), a pack on its back and armour on it. And for every body, how much of the breaks in
   its movement are taken out of the pose (0..1). All stay through a reset. */
CM_API void cm_body_manner(void *body, int which, double much, const double *own);
CM_API void cm_body_weight(void *body, double felt, double mass, double back, double armour);
CM_API void cm_body_ease(void *body, double amount);
/* How far the muzzle points down while there is nothing to aim at (0..1), from now on. */
CM_API void cm_body_low(void *body, double amount);
/* What the crates picked up from now on weigh, in kg (0: as a parcel of their size does). */
CM_API void cm_body_parcel(void *body, double mass);
/* A thing of its own in place of the built-in one of a kind (CM_PROP_...), CM_NTHING numbers in the order of cm_held: len, body, grip (2), grip_low (2),
   whether there is a fore grip and where (2), mag_a (2), mag_b (2), kick, rise, rounds, reload, seat, mass, feed, com (2), back, pump, wheel, rate.
   NULL: the built-in one again. cm_body_thing_now gives the numbers as they are, to change some of them. Both return 0 for no such kind.
   js/thing.js and CLIo Rig work them out from the shape of a weapon. */
CM_API int cm_body_thing(void *body, int kind, const double *v);
CM_API int cm_body_thing_now(const void *body, int kind, double *out);
/* What a gun for the shoulder needs besides (rifle, shotgun; and of a pistol the second), four numbers: butt (how high on its rear end the middle of the
   butt plate is), eye (how high above the bore the line of sight runs), near (the nearest place along it for the other hand), each (seconds to load one
   round, for a gun loaded round by round; 0: by magazines). Give them after cm_body_thing, which takes them from the built-in thing; not a number (NaN)
   leaves one as it is. */
CM_API int cm_body_thing_hold(void *body, int kind, const double v[4]);
/* Where the shots come out of a gun, after cm_body_thing: n places (at most 8; 0: at its end), three numbers each: along it from its rear end, up, to the
   right; and how many go off together with one shot (1: they take turns). js/thing.js finds them on a model. */
CM_API int cm_body_thing_bores(void *body, int kind, int n, const double *places, int salvo);
/* And where that is now, for a flash: the ends of the barrels the last shot went through, or (all) of every one, of the i-th thing in the hands (0, or 1 for
   the second of two guns). out: room for eight places, three numbers each. Returns how many. */
CM_API int cm_body_muzzles(const void *body, int i, int all, double *out);
/* How the blows with a blade are done from now on (they are asked for with input 54): pace (0, 1: as fast as people are), and whether he goes on from where one
   took him instead of stepping back. */
CM_API void cm_body_blows(void *body, double pace, int go);
/* Two who fight. Where the blows go that are asked for from now on (x y z in the world; 0: straight ahead again); the input track moves it until a cut begins. */
CM_API void cm_body_strike_at(void *body, const double *at);
/* What his blade can meet, ten numbers each: from x y z, to x y z, how thick, how much it gives way (0 hard, 1 it goes through; below 0: as usual for what it is), what (CM_ROD_...),
   who. At most 64; they are copied, and hold until others are given (n 0: nothing). cm_body_near_body: the body of another one as it stands now, give it before every step.
   cm_body_shapes: that in numbers, at most n of them; it answers how many there are. */
CM_API void cm_body_near(void *body, int n, const double *rods);
CM_API void cm_body_near_body(void *body, const void *other, int who);
CM_API int cm_body_shapes(const void *body, int who, double *out, int n);
/* What the blade met in the last step: kind of blow, what, who, where x y z, which way it went x y z, how fast (m/s), its push (N s), how much that gives way. 0: nothing. */
CM_API int cm_body_met(const void *body, double out[12]);
/* His blow that is on its way: in how many seconds it lands (0: there is none), where, which way it goes there and which way the blade points (nine numbers). The other one's
   cm_body_parry takes them, for as long as he should ward it off (0: no more; the last three may be nothing); by: 0 as it comes, 1 with the shield, 2 with the blade. */
CM_API double cm_body_coming(const void *body, double out[9]);
CM_API void cm_body_parry(void *body, const double *coming, int by);
/* What the push of the next step (has_hit) falls on: 1 the shield, 2 the blade, 0 the body. */
CM_API void cm_body_hit_on(void *body, int on);
/* How a sword is held with both hands between blows, till it is said anew: CM_STANCE_... (0: before him, and lower when he has stood for a while). */
CM_API void cm_body_stance(void *body, int stance);
/* Work with the tool in his hands (the kits from CM_KIT_HAMMER on), for as long as it is given: 19 numbers, NULL: none.
   0 work (1 at what is before him, 2 at the place given)  1-3 at what  4 has_into  5-7 which way the tool goes into it (else down)  8 blows in a second (0: as people do)
   9 has_hold  10-12 where the other hand holds what the hammer hits  13 has_deep  14 how deep it goes in  15 has_to  16-18 where he throws what he digs up.
   A tool on the shoulder: cm_body_stance with CM_STANCE_SHOULDER. */
CM_API void cm_body_work(void *body, const double *work);
/* What he would work on if he is not told: at, into, to (cm_work_spot); side: a nail in a wall, a tree. 0: he has no tool. */
CM_API int cm_body_work_spot(const void *body, int side, double out[9]);
/* Where to stand for it: x z heading (cm_work_from). */
CM_API double cm_body_work_from(const void *body, int kit, const double at[3], const double *into, double deep, double heading, double ground, double out[3]);
/* What the tool did in the last step (0: nothing to tell): kind (CM_WORK_...), the tool (CM_PROP_...), the how manieth, where (3), the way it goes, or for a throw how fast (3), speed of
   the tool (m/s), what weighs that much (kg), where a throw comes down (3) and in how many seconds. */
CM_API int cm_body_worked(const void *body, double out[15]);
/* What is in the hands now and where, fourteen numbers each, at most n of them: kind (CM_PROP_...), its rear end (x y z), the way it points, its up,
   how far back its fore-end is, whether the other hand has a round for it, the flash at its muzzle, how much it is put away. Returns how many. In the
   world: x forward, y up, z right. */
CM_API int cm_body_props(const void *body, double *out, int n);
/* What a blade is drawn from: 0 if there is none, else 1 and out = whose it is (CM_PROP_...), its mouth (x y z), the way it goes, the side the blade's back is on, its end, and how
   much the left hand has it. */
CM_API int cm_body_scabbard(const void *body, double out[14]);
/* How far a blade is drawn: 0 at home, from 0.24 on it slides, from 0.7 on its point is free, 1 in the hand (or both). */
CM_API double cm_body_drawn(const void *body);
/* How far from him a slash with that kit lands, without the step (cm_reach_of). */
CM_API double cm_body_reach_of(const void *body, int kit);
/* The small thing in a hand: 0 if there is none, else 1 and out = its place (x y z), the hand (0 right, 1 left), its kind. */
CM_API int cm_body_item(const void *body, double out[5]);
/* A call that changes what the body is doing, by the numbers the recorded runs use: 1 dive in (swim), 2 out of the
   water, 3 take off, 4 land, 5 take hold of a ladder (args: x y0 spacing amp freq phase), 6 let go of it, 7 grab a
   ledge (args: x y z), 8 place (args: x z heading), 9 stand up, 11 dismount. Returns what the call returns (1 done).
   With room for falls (cm_body_give_falls): 20 knock (args, thirteen: the push x y z in newton-seconds, where 0 chest 1
   head 2 hips 3 knees, knocked out, mass or 0, steady 1, up again after so many seconds or -1, has heading, heading, way 0
   any 1 sit 2 knees, pace 1, fetch what was dropped 1; returns 0 not, 1 sways, 2 steps, 3 staggers, 4 falls), 21 get up
   (args, five: the last five of those; returns the way or 0). With room for wings: 22 wear (args: kind 0 none 1 bat 2
   dragon 3 feathers, span in metres or 0), 23 take off on them, 24 come down. */
CM_API int cm_body_call(void *body, int call, const double *args);
/* Riding: the rider on the mount (0 if it cannot be ridden). Each step, step the mount first, then the rider. */
CM_API int cm_body_mount(void *rider, void *mount);
/* out: where it is (x, z), its heading, its speed, its root's height, the mode it is in (0 ground, 1 ladder,
   2 ragdoll, 3 swim, 4 fly, 5 ledge, 6 ride, 7 falling or lying, 8 getting up, 9 in the air on wings), whether it lies still (a ragdoll at rest), its kit (0 none). */
CM_API void cm_body_state(const void *body, double out[8]);
/* How many of each kind of event since the last call: out[CM_EV_FIRE - 1] and so on. cm_body_events gives the first
   22 kinds (all there were up to 0.29, so a caller built for those is not written past its end); cm_body_events_n
   gives up to n kinds and answers how many there are (CM_NEV). Either call empties the count. */
CM_API void cm_body_events(void *body, int *out);
CM_API int cm_body_events_n(void *body, int *out, int n);
/* The skeleton of the pose as it is now. The rig's name ("soldier_pistols"); its joints, twelve numbers each (place,
   x, y, z axes; the pose's axes: x forward, y up, z right); each joint's move from the template pose, sixteen numbers
   (glTF's axes, column after column). Each returns the number of joints, or -1 if the pose fits no rig. */
CM_API const char *cm_body_rig(void *body);
CM_API int cm_body_joints(void *body, double *out);
CM_API int cm_body_moves(void *body, double *out);
/* What an engine needs to build the skeleton, or to find it in a model, with no rig file. Joint j of the rig the pose
   is on now: its name ("" past the end) and its parent's number (-1: none). The joints in the template pose, twelve
   numbers each as cm_body_joints gives them. The stand-in model's solid parts in the template pose, nine numbers
   each: the joint that carries it, the capsule's two ends (glTF's axes; a ball has them the same), its radius, its
   colour as 0xRRGGBB - for a model to look at, or as collision shapes for an engine's cloth. cm_body_capsules(b, 0)
   answers how many (at most CM_MAX_PARTS). cm_body_rest and cm_body_capsules return -1 if the pose fits no rig. */
CM_API const char *cm_body_joint_name(void *body, int j);
CM_API int cm_body_joint_parent(void *body, int j);
CM_API int cm_body_rest(void *body, double *out);
CM_API int cm_body_capsules(void *body, double *out);
/* Points carried by joints (a stand-in model's corners): n points, each with its joint and its place in that
   joint's frame; out: three numbers each, in the pose's axes - or, with frame (twelve numbers: three rows of a 3 x 3
   matrix, then an offset), as frame's matrix times the point plus the offset. Returns n, or -1. */
CM_API int cm_body_points(void *body, int n, const int *joint, const double *local, const double *frame, double *out);
/* A skin: n corners at rest in the template pose (glTF's axes, metres); corner k is carried by count[k] joints,
   listed one after another in joint and weight. out as for cm_body_points, from glTF's axes. Returns n, or -1. */
CM_API int cm_body_skin(void *body, int n, const double *rest, const int *count, const int *joint, const double *weight,
                        const double *frame, double *out);
/* People knocked down by a force, up again, tripping and slipping, and wings. Each needs room of its own beside the body,
   as many bytes as its size says, which stays where it is as long as the body is used (NULL takes it away). With room for
   falls a person's stand-in surface is what he lies on, until cm_body_hull says otherwise. */
CM_API int cm_body_falls_size(void);
CM_API void cm_body_give_falls(void *body, void *room);
CM_API int cm_body_wings_size(void);
CM_API void cm_body_give_wings(void *body, void *room);
/* What lies about: n things (copied; at most CM_MAX_THINGS), six numbers each: x and z of the middle, deep, high, wide, yaw.
   Slippery places: n of them (copied; at most 32), four numbers each: x z radius hold (0.25 wet tiles, 0.12 oil, 0.05 ice;
   0.7 everywhere else). How somebody goes about them: heed 0..1 (how often he sees a thing, how careful he is on ice),
   steady (1 as people do), up (up again after so many seconds; below 0: he stays down), way, pace, fetch as for a knock. */
CM_API void cm_body_things(void *body, int n, const double *things);
CM_API void cm_body_floor(void *body, int n, const double *places);
CM_API void cm_body_minds(void *body, double heed, double steady, double up, int way, double pace, int fetch);
/* A model that is thicker than the stand-in. Its surface, n points of five numbers (part x y z r: cm_hull_point; copied into
   the room for falls; at most CM_MAX_HULL); n 0: none, below 0: the stand-in's own. And how it holds things (five numbers: cm_bulk_fit;
   NULL: as the stand-in does). Both stay through a reset. */
CM_API int cm_body_hull(void *body, int n, const double *points);
CM_API void cm_body_bulk(void *body, const double *b);
/* Where such a model's head is, for aiming, seven numbers: how far in front the hollow of the right shoulder is (below -1: not known); where the neck
   begins (ahead, up from the point between the shoulders) and how long it is; where a line of sight passes the head, from the joint of the head
   (ahead, up, right). As js/model.js measures them (pocket, nape, face). NULL: as the stand-in has them. */
CM_API void cm_body_head(void *body, const double *v);
/* How many things it has dropped that still lie there. And what happened in the last step, eleven numbers for each event, at
   most n of them: CM_EV_..., leg (-1: none), part (CM_PART_...), kind, hard, share, over
   (of a pump and a scabbard: its way), x y z, last. Returns how many. */
CM_API int cm_body_lost(const void *body);
CM_API int cm_body_happened(const void *body, double *out, int n);
/* The wings that are worn: 0 for none, else 1 and out = corners, numbers in the index, fingers on each wing, kind. Their
   index (three corners to a face, the same for both wings) and colours (r g b of each corner, linear), which stay as long as the
   kind does. And one wing (0 the right one) as it is now: its corners and normals, three floats each, in the pose's axes or by
   frame as for cm_body_points; its joints: shoulder, elbow, wrist, then three to each finger. Any of the three may be NULL. */
CM_API int cm_body_wing_counts(void *body, int out[4]);
CM_API void cm_body_wing_look(void *body, int *index, float *color);
CM_API int cm_body_wing(void *body, int side, const double *frame, float *p, float *n, double *joints);


#ifdef __cplusplus
}
#endif
#endif
