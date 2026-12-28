/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Knocked down by a force, up again, tripping over what lies about and slipping on what is wet. Ports of js/fall.js,
   js/rise.js and js/stumble.js, statement for statement; what they are after is told there. Checked against the replays in
   spec/falls/. The body's room for it (struct cm_falls) lies beside its state: cm_give_falls. */
#include "clio_motion_internal.h"
#include "clio_motion_v3.h"
#include <string.h>

#define G CM_G
enum { HIP = 0, BELLY = 2, SHO = 3, HEAD = 5, ELB = 6, HAND = 8, KNEE = 10, ANK = 12, TOE = 14, N0 = 16 };
static const double SHARE[N0] = { 0.10, 0.10, 0.16, 0.12, 0.12, 0.08, 0.025, 0.025, 0.018, 0.018, 0.074, 0.074, 0.037, 0.037, 0.0115, 0.0115 };
static const double ROUND[N0] = { 0.105, 0.105, 0.105, 0.088, 0.088, 0.10, 0.045, 0.045, 0.032, 0.032, 0.058, 0.058, 0.07, 0.07, 0.03, 0.03 };
static const double GRIP[N0] = { 0.5, 0.5, 0.5, 0.5, 0.5, 0.45, 0.5, 0.5, 0.65, 0.65, 0.55, 0.55, 0.8, 0.8, 0.8, 0.8 };
static const int PART[N0] = { CM_PART_HIP, CM_PART_HIP, CM_PART_BACK, CM_PART_SHOULDER, CM_PART_SHOULDER, CM_PART_HEAD, CM_PART_ELBOW, CM_PART_ELBOW, CM_PART_HAND, CM_PART_HAND, CM_PART_KNEE, CM_PART_KNEE, CM_PART_FOOT, CM_PART_FOOT, CM_PART_FOOT, CM_PART_FOOT };
static const int PELVIS[3] = { 0, 1, 2 }, CHEST[3] = { 2, 3, 4 };
#define N_BETWEEN 12
static const int BETWEEN[N_BETWEEN][2] = { { 0, 10 }, { 1, 11 }, { 10, 12 }, { 11, 13 }, { 2, 3 }, { 2, 4 }, { 0, 2 }, { 1, 2 }, { 3, 6 }, { 4, 7 }, { 6, 8 }, { 7, 9 } };
static const struct { int n, m[3]; } PARTS[15] = { { 3, { 0, 1, 2 } }, { 3, { 3, 4, 2 } }, { 1, { 5, 0, 0 } }, { 2, { 3, 6, 0 } }, { 2, { 4, 7, 0 } }, { 2, { 6, 8, 0 } }, { 2, { 7, 9, 0 } }, { 1, { 8, 0, 0 } }, { 1, { 9, 0, 0 } },
  { 2, { 0, 10, 0 } }, { 2, { 1, 11, 0 } }, { 2, { 10, 12, 0 } }, { 2, { 11, 13, 0 } }, { 2, { 12, 14, 0 } }, { 2, { 13, 15, 0 } } };
#define PULL_HIP 170
#define PULL_KNEE 140
#define PULL_ANKLE 80
#define PULL_SPINE 190
#define PULL_SHOULDER 62
#define PULL_ELBOW 45
#define PULL_NECK 26
#define N_FAR 28
static const struct { int a, b; double d; } FAR[N_FAR] = { { 10, 11, 0.13 }, { 12, 13, 0.13 }, { 10, 13, 0.11 }, { 11, 12, 0.11 }, { 14, 15, 0.09 }, { 6, 2, 0.17 }, { 7, 2, 0.17 }, { 8, 2, 0.17 }, { 9, 2, 0.17 }, { 8, 0, 0.13 }, { 9, 1, 0.13 }, { 8, 1, 0.13 }, { 9, 0, 0.13 }, { 8, 5, 0.15 }, { 9, 5, 0.15 }, { 8, 9, 0.08 }, { 6, 0, 0.13 }, { 7, 1, 0.13 }, { 8, 10, 0.09 }, { 9, 11, 0.09 }, { 8, 11, 0.09 }, { 9, 10, 0.09 }, { 10, 2, 0.24 }, { 11, 2, 0.24 }, { 10, 3, 0.26 }, { 11, 4, 0.26 }, { 10, 5, 0.22 }, { 11, 5, 0.22 } };
#define LEAST 1e-6               /* what only just touches does not touch */

/* Places and speeds are kept to a fifth of a thousandth of a millimetre, so that every machine sees the same fall. */
static double grain(double x) { return floor(x * 8388608 + 0.5) / 8388608; }
static v3 grain3(v3 v) { return vec(grain(v.x), grain(v.y), grain(v.z)); }

typedef struct { cm_terrain_fn fn; void *user; const cm_thing *things; int n_things; cm_terrain_fn friction; void *friction_user; } env_t;
static double ter(const env_t *e, double x, double z) { return e->fn(x, z, e->user); }
static double fri(const env_t *e, double x, double z) { return e->friction(x, z, e->friction_user); }
static env_t env_of(const cm_state *S, cm_terrain_fn fn, void *user) {
  env_t e;
  e.fn = fn; e.user = user; e.things = S->n_things > 0 ? S->things : 0; e.n_things = e.things ? S->n_things : 0; e.friction = S->friction; e.friction_user = S->friction_user;
  return e;
}

typedef struct { v3 p, q, v; double m, w, r, r0, mu, n, on, off; int part; } mass;
typedef struct { int kind; const cm_held *D; double L; v3 up; mass a, b; } rod;
typedef struct { int part, n, m[3]; double x, y, z, r, w[3], s; } skin;
typedef struct { v3 hs, hu, hf, cs, cu, cf; } ways_t;
typedef struct { v3 o, x, y, z; } place_of;
typedef struct { double x, z, c, s, hx, hz, top, low; } box;
typedef struct { v3 leg[2], arm[2], back; double knee[2], elbow[2]; } hold_t;

/* getting up: his measures, a key (how he is at one moment), and the rows of moves */
typedef struct { double hw, sw, b, c, head, T; struct { double U, W, foot, A, B; } leg[2]; } sizes_t;
typedef struct { v3 mid; v4 qh, qc; v3 hd, el[2], ha[2], kn[2], an[2], to[2], d[2][4]; double far[2][2]; } key_t_;
enum { K_NOW, K_SIDE, K_LOOK, K_FLAT, K_FOUR, K_HALF, K_OVER, K_PROP, K_SAT, K_SQUAT, K_END, N_KEYS };
enum { T_MID, T_QH, T_QC, T_HD, T_EL, T_HA = T_EL + 2, T_KN = T_HA + 2, T_AN = T_KN + 2, T_TO = T_AN + 2, N_TRACKS = T_TO + 2 };
typedef struct { double from, till, lift; int to; } move_t;
typedef struct {
  int way, bare, f, n_pins, n_ev, seen, nt[N_TRACKS], has_bend[4];
  double t, pace, v, end, go, h;
  sizes_t L;
  key_t_ K[N_KEYS];
  move_t tr[N_TRACKS][8];
  struct { int i; double from, till; } pins[10];
  struct { double t, hard, share; int part, i, done; } ev[8];
  v3 bend[4], lay[N0], at, fw;
  cm_rise_wish o;
  cm_style st;
} rise_t;

struct cm_falls {
  int on, asleep, out, has_hull, n_hull, n_rods, n_worn, n_things, step_leg;
  mass P[N0];
  struct { int a, b; double l; } B[18];
  struct { int a, b; double d; } far[N_FAR];
  double t, still, m, g, h0, tone, met, prop, lying, hz, root_up;
  rod rods[2];
  cm_prop_pose worn[CM_MAX_PROPS];              /* seen from the chest: how far forward, up and to the right */
  cm_foot foot[2];
  hold_t start;
  v3 way;
  struct { int on; v3 J; double t, over, near[N0]; } push;
  struct { int on; double after; cm_rise_wish rise; } then;
  skin hull[CM_MAX_HULL];
  box boxes[CM_MAX_THINGS];
  /* a push on its way, what a body was at, getting up, what was dropped */
  struct { int on, wait_on, has_hit; double wait, hit[3]; cm_knock blow; } shove;
  int has_asked; cm_input asked; cm_style asked_st;
  rise_t R; cm_state two;
  int n_lost; struct { cm_prop_pose w; int hand, got; v3 at; } lost[2];
  struct { int on, begun, next, has_two; double t, has; cm_input inp; cm_style st; sizes_t L; } fetch; cm_state three;
};
typedef struct cm_falls fall_t;
typedef struct { int way_on, foot; v3 way; } trip_t;

int cm_falls_size(void) { return (int)sizeof(fall_t); }
void cm_give_falls(cm_state *S, void *room) { if (room) memset(room, 0, sizeof(fall_t)); S->falls = (fall_t *)room; }
void cm_falls_forget(cm_state *S) { fall_t *F = S->falls; if (F) { F->on = 0; F->shove.on = 0; F->n_lost = 0; F->fetch.on = 0; F->fetch.has_two = 0; } }
int cm_lost(const cm_state *S) { return S->falls ? S->falls->n_lost : 0; }
int cm_lies_still(const cm_state *S) { return S->mode == CM_MODE_FALL && S->falls && S->falls->asleep; }
void cm_knock_init(cm_knock *k) { memset(k, 0, sizeof *k); k->steady = 1; k->up = -1; k->rise.pace = 1; }
void cm_set_things(cm_state *S, const cm_thing *things, int n) { S->things = things; S->n_things = things ? (n < CM_MAX_THINGS ? n : CM_MAX_THINGS) : 0; memset(S->path.saw, 0, sizeof S->path.saw); }
void cm_set_friction(cm_state *S, cm_terrain_fn friction, void *user) { S->friction = friction; S->friction_user = user; }
void cm_set_minds(cm_state *S, const cm_minds *m) { if (m) S->minds = *m; else { memset(&S->minds, 0, sizeof S->minds); S->minds.steady = 1; S->minds.up = -1; S->minds.rise.pace = 1; } }

static cm_event blank(int type) { cm_event e; memset(&e, 0, sizeof e); e.type = type; e.leg = -1; return e; }
static void say(cm_state *S, int type, v3 pos) { cm_event e = blank(type); put(e.pos, pos); cm_event_push(S, &e); }
static v3 ik_mid(v3 a, v3 b, double l1, double l2, v3 pole, v3 *end) {
  double r[3], t[3], p[3], m[3], e[3];
  put(r, a); put(t, b); put(p, pole); cm_ik2(r, t, l1, l2, p, m, e);
  if (end) *end = V(e);
  return V(m);
}

/* ------------------------------------------------------------------------------------------ between two poses */
#define L3(f) for (i = 0; i < 3; i++) o->f[i] = cm_lerp(a->f[i], b->f[i], t)
void cm_blend_prop(const cm_prop_pose *a, const cm_prop_pose *b, double t, cm_prop_pose *o) {
  int i;
  cm_prop_pose r = *b;
  o = memcpy(o, &r, sizeof r);
  b = &r;
  L3(o); L3(muzzle); L3(body); L3(grip); L3(grip_low); if (a->has_fore && b->has_fore) L3(fore); L3(mag_a); L3(mag_b); L3(dir); L3(up);
  o->flash = cm_lerp(a->flash, b->flash, t); o->stow = cm_lerp(a->stow, b->stow, t); if (a->meets > 0 && b->meets > 0) o->meets = cm_lerp(a->meets, b->meets, t);
}
void cm_blend_pose(const cm_pose *a, const cm_pose *b, double t, cm_pose *o) {
  int i, k;
  *o = *b;
  L3(base.root); o->base.pitch = cm_lerp(a->base.pitch, b->base.pitch, t); o->base.heading = cm_lerp(a->base.heading, b->base.heading, t); o->base.crouch = cm_lerp(a->base.crouch, b->base.crouch, t);
  o->lean = cm_lerp(a->lean, b->lean, t); o->pack = cm_lerp(a->pack, b->pack, t);
  L3(chest); L3(head); L3(gaze); L3(u); L3(f); L3(side);
  if (a->has_look && b->has_look) { L3(look); L3(hside); }
  if (a->has_ways && b->has_ways) { L3(hu); L3(cu); }
  if (a->has_sheath && b->has_sheath) { L3(sheath.o); L3(sheath.dir); L3(sheath.up); L3(sheath.end); o->sheath.held = cm_lerp(a->sheath.held, b->sheath.held, t); }
  for (k = 0; k < b->base.legs && k < a->base.legs; k++) {
    const cm_leg_pose *la = &a->base.leg[k], *lb = &b->base.leg[k];
    cm_leg_pose *lo = &o->base.leg[k];
#define LL(f) for (i = 0; i < 3; i++) lo->f[i] = cm_lerp(la->f[i], lb->f[i], t)
    LL(hip); LL(knee); LL(ankle); LL(ball); if (la->has_foot && lb->has_foot) { LL(heel); LL(toe); } if (la->has_target && lb->has_target) LL(target);
#undef LL
  }
  for (k = 0; k < 2; k++) for (i = 0; i < 3; i++) {
    o->arm[k].shoulder[i] = cm_lerp(a->arm[k].shoulder[i], b->arm[k].shoulder[i], t); o->arm[k].elbow[i] = cm_lerp(a->arm[k].elbow[i], b->arm[k].elbow[i], t); o->arm[k].hand[i] = cm_lerp(a->arm[k].hand[i], b->arm[k].hand[i], t);
  }
  if ((a->has_grenade || !a->down) && (b->has_grenade || !b->down)) L3(grenade);
}
#undef L3
static void unit_in(double a[3]) { put(a, unit(V(a))); }
/* between two poses a bone is a little short: the knees and elbows are put where they belong */
static void bones(cm_pose *o, const sizes_t *L) {
  int i;
  for (i = 0; i < 2; i++) { cm_leg_pose *l = &o->base.leg[i]; v3 h = V(l->hip), a = V(l->ankle); put(l->knee, ik_mid(h, a, L->leg[i].U, L->leg[i].W, sub(V(l->knee), mix(h, a, 0.5)), 0)); }
  for (i = 0; i < 2; i++) { cm_arm_pose *r = &o->arm[i]; v3 h = V(r->shoulder), a = V(r->hand); put(r->elbow, ik_mid(h, a, L->leg[i].A, L->leg[i].B, sub(V(r->elbow), mix(h, a, 0.5)), 0)); }
}

/* ------------------------------------------------------------------------------------------ the push, and what it does */
static double mass_of(double m) { return m != 0 ? m : 75; }
static v3 place_at(const cm_state *S, int where, const double at[3]) {
  const cm_pose *p = &S->last;
  if (where == CM_AT_POINT) return V(at);
  if (where == CM_AT_HEAD) return V(p->head);
  if (where == CM_AT_HIPS) return V(p->base.root);
  if (where == CM_AT_KNEES) return mix(V(p->base.leg[0].knee), V(p->base.leg[1].knee), 0.5);
  return V(p->chest);
}
static void fall_down(cm_state *S, const cm_character *ch, const env_t *env, const cm_knock *b, const trip_t *T);
int cm_knock_down(cm_state *S, const cm_character *ch, const cm_knock *b, cm_terrain_fn terrain, void *user) {
  env_t env = env_of(S, terrain, user);
  fall_t *F = S->falls;
  double m, sc, dv, high, hc, hs, way, how, can, over, late, lJ;
  v3 J = V(b->push), at;
  cm_event e;
  if (!F || !ch->human || !S->has_last || S->last.body != CM_BODY_BIPED || S->mode == CM_MODE_FALL || S->mode == CM_MODE_RAGDOLL) return CM_KNOCK_NOT;
  if (S->mode == CM_MODE_RISE) { fall_down(S, ch, &env, b, 0); return CM_KNOCK_FALLS; }      /* (halfway up he stands on nothing much) */
  m = mass_of(b->mass); sc = sqrt(ch->L / 0.92); lJ = len(J); dv = lJ / m * sc; at = place_at(S, b->where, b->at); high = clamp((at.y - ter(&env, at.x, at.z)) / (1.05 * ch->L), 0, 1.8);
  /* high up a push tips him over sooner; low down it takes the feet from under him; going that way already, there is less to stop him with */
  hc = cos(S->h); hs = sin(S->h); way = lJ > 0 ? (J.x * hc + J.z * hs) / lJ : 0;
  how = dv / sc * (high < 0.6 ? 1.5 - 0.6 * high : 0.72 + 0.28 * high) * (1 + 0.16 * fmax(0, way * S->v)) * (S->v > 0.3 ? 1.1 : 1); can = 1.45 * b->steady; over = how / fmax(can, 1e-6);
  if (b->out) over = fmax(over, 1);
  e = blank(CM_EV_KNOCK); e.hard = dv; put(e.pos, at); cm_event_push(S, &e);
  if (over < 1 && S->mode == CM_MODE_GROUND) {
    memset(&F->shove, 0, sizeof F->shove); F->shove.on = 1; F->shove.has_hit = 1; F->shove.hit[0] = J.x / m * 1.4; F->shove.hit[2] = J.z / m * 1.4;
    return over < 0.35 ? CM_KNOCK_SWAYS : CM_KNOCK_STEPS;
  }
  late = b->out || S->mode != CM_MODE_GROUND ? 0 : 0.20 * clamp(2 - over, 0, 1);
  if (late > 0.02) {
    memset(&F->shove, 0, sizeof F->shove); F->shove.on = 1; F->shove.has_hit = 1; F->shove.hit[0] = J.x / m * 1.1; F->shove.hit[2] = J.z / m * 1.1;
    F->shove.wait_on = 1; F->shove.wait = late; F->shove.blow = *b; put(F->shove.blow.push, mul(J, 0.92));
    return CM_KNOCK_STAGGERS;
  }
  fall_down(S, ch, &env, b, 0);
  return CM_KNOCK_FALLS;
}

/* ------------------------------------------------------------------------------------------ from the pose to the masses */
static void points_of(const cm_pose *p, v3 o[N0]) {
  int k;
  for (k = 0; k < 2; k++) o[HIP + k] = V(p->base.leg[k].hip);
  o[BELLY] = mix(V(p->base.root), V(p->chest), 0.45);
  for (k = 0; k < 2; k++) {
    o[SHO + k] = V(p->arm[k].shoulder); o[ELB + k] = V(p->arm[k].elbow); o[HAND + k] = V(p->arm[k].hand); o[KNEE + k] = V(p->base.leg[k].knee); o[ANK + k] = V(p->base.leg[k].ankle);
    o[TOE + k] = mix(V(p->base.leg[k].ball), V(p->base.leg[k].toe), 0.6);
  }
  o[HEAD] = V(p->head);
}
/* how the parts lie now */
static ways_t ways_of(const v3 *X) {
  ways_t r;
  r.hs = unit_or(sub(X[0], X[1]), vec(0, 0, 1)); r.hu = unit_or(off(sub(X[2], mix(X[0], X[1], 0.5)), r.hs), UP);
  r.cs = unit_or(sub(X[3], X[4]), r.hs); r.cu = unit_or(off(sub(mix(X[3], X[4], 0.5), X[2]), r.cs), r.hu);
  r.hf = cross(r.hu, r.hs); r.cf = cross(r.cu, r.cs);
  return r;
}
static ways_t frames(const fall_t *F) { v3 X[5]; int i; for (i = 0; i < 5; i++) X[i] = F->P[i].p; return ways_of(X); }
static v3 seen_from(v3 v, v3 f, v3 u, v3 s) { return vec(dot(v, f), dot(v, u), dot(v, s)); }
static v3 out_of_ways(v3 v, v3 f, v3 u, v3 s) { return vec(v.x * f.x + v.y * u.x + v.z * s.x, v.x * f.y + v.y * u.y + v.z * s.y, v.x * f.z + v.y * u.z + v.z * s.z); }
static hold_t hold_of(const fall_t *F, const ways_t *fr) {      /* the way each bone points, seen from what it hangs on */
  hold_t o;
  int k;
  for (k = 0; k < 2; k++) {
    const mass *P = F->P;
    v3 t = unit(sub(P[KNEE + k].p, P[HIP + k].p)), s = unit(sub(P[ANK + k].p, P[KNEE + k].p)), a = unit(sub(P[ELB + k].p, P[SHO + k].p)), b = unit(sub(P[HAND + k].p, P[ELB + k].p));
    o.leg[k] = seen_from(t, fr->hf, fr->hu, fr->hs); o.knee[k] = acos(clamp(dot(t, s), -1, 1)); o.arm[k] = seen_from(a, fr->cf, fr->cu, fr->cs); o.elbow[k] = acos(clamp(dot(a, b), -1, 1));
  }
  o.back = seen_from(fr->cu, fr->hf, fr->hu, fr->hs);
  return o;
}
/* the places of a thing (not its ways) one after another */
#define EACH_PLACE(w, DO) do { DO((w)->o); DO((w)->muzzle); DO((w)->body); DO((w)->grip); DO((w)->grip_low); if ((w)->has_fore) DO((w)->fore); DO((w)->mag_a); DO((w)->mag_b); } while (0)
/* what is worn, seen from the chest, and back: it keeps its place on the body */
static void inside(const ways_t *fr, const cm_prop_pose *w, v3 chest, cm_prop_pose *o) {
  *o = *w;
#define IN(f) put(f, seen_from(sub(V(f), chest), fr->cf, fr->cu, fr->cs))
  EACH_PLACE(o, IN);
#undef IN
  put(o->dir, seen_from(V(w->dir), fr->cf, fr->cu, fr->cs)); put(o->up, seen_from(V(w->up), fr->cf, fr->cu, fr->cs));
}
static v3 on_chest(const ways_t *fr, const double q[3]) { return add(add(mul(fr->cf, q[0]), mul(fr->cu, q[1])), mul(fr->cs, q[2])); }
static void carried(const cm_prop_pose *w, const ways_t *fr, v3 chest, cm_prop_pose *o) {
  *o = *w;
#define OUT(f) put(f, add(chest, on_chest(fr, f)))
  EACH_PLACE(o, OUT);
#undef OUT
  put(o->dir, on_chest(fr, w->dir)); put(o->up, on_chest(fr, w->up));
}
/* slung on the back or in its sheath it gives way to the ground: it slides up along itself, and is lifted for the rest */
static void ride(cm_prop_pose *w, const env_t *env) {
  v3 d = V(w->dir), by, a;
  double need = fmax(ter(env, w->muzzle[0], w->muzzle[2]) + 0.03 - w->muzzle[1], 0), s = d.y < 0 ? fmin(need / fmax(-d.y, 0.35), 0.5) : 0;
  by = vec(-d.x * s, fmax(need, -d.y * s), -d.z * s); a = add(V(w->o), by); by.y += fmax(ter(env, a.x, a.z) + 0.03 - a.y, 0); a = add(V(w->mag_b), by); by.y += fmax(ter(env, a.x, a.z) + 0.03 - a.y, 0);
  if (!(need > 0 || by.y > 0)) return;
#define UPBY(f) put(f, add(V(f), by))
  EACH_PLACE(w, UPBY);
#undef UPBY
}
static void prop_now(const rod *r, cm_prop_pose *w) {
  double o[3], d[3], n[3];
  put(o, r->a.p); put(d, unit(sub(r->b.p, r->a.p))); put(n, r->up); cm_prop_along(r->kind, r->D, o, d, n, w);
}

static double side_of(double l, double w) { return sqrt(fmax(l * l - w * w, 1e-6)); }
/* the points of the surface, each with the masses that carry it and how much of it each does */
static void skin_of(fall_t *F, const cm_character *ch) {
  double hw, sw, lb, lc;
  int i, j;
  F->n_hull = 0; F->has_hull = 0;
  if (!ch->hull || ch->n_hull < 1) return;
  hw = F->B[0].l / 2; sw = F->B[3].l / 2; lb = side_of((F->B[1].l + F->B[2].l) / 2, hw); lc = side_of((F->B[4].l + F->B[5].l) / 2, sw);
  for (i = 0; i < ch->n_hull && i < CM_MAX_HULL; i++) {
    const cm_hull_point *h = &ch->hull[i];
    skin *q = &F->hull[F->n_hull];
    int part = h->part, n;
    if (part < 0 || part > 14) continue;
    n = PARTS[part].n; q->part = part; q->n = n; q->x = h->x; q->y = h->y; q->z = h->z; q->r = h->r; q->w[1] = q->w[2] = 0;
    for (j = 0; j < 3; j++) q->m[j] = PARTS[part].m[j];
    if (part < 2) { double up = clamp(part ? -h->y / lc : h->y / lb, 0, 1), rt = clamp(0.5 + h->z / (2 * (part ? sw : hw)), 0, 1); q->w[0] = (1 - up) * rt; q->w[1] = (1 - up) * (1 - rt); q->w[2] = up; }
    else if (n < 2) q->w[0] = 1;
    else {
      int k = part & 1 ? 0 : 1, o = 8 + 5 * k;
      double L = part < 5 ? F->B[o + 3].l : part < 7 ? F->B[o + 4].l : part < 11 ? F->B[o].l : part < 13 ? F->B[o + 1].l : F->B[o + 2].l, t = clamp(h->x / L, 0, 1);
      q->w[0] = 1 - t; q->w[1] = t;
    }
    for (q->s = 0, j = 0; j < n; j++) { if (q->w[j] < LEAST) q->w[j] = 0; q->s = q->s + q->w[j] * q->w[j]; }
    F->n_hull++;
  }
  F->has_hull = 1;
}
static void bone(fall_t *F, int i, const v3 *c, int x, int y, double l) { F->B[i].a = x; F->B[i].b = y; F->B[i].l = l > 0 ? l : len(sub(c[x], c[y])); }
static mass end_of(v3 p, v3 v, double r, double m) { mass q; memset(&q, 0, sizeof q); q.p = grain3(p); q.q = p; q.v = grain3(v); q.r = q.r0 = r; q.m = m; q.w = 1 / m; q.mu = 0.4; q.part = CM_PART_GUN; q.off = 9; return q; }
static v3 at_most(v3 v, double top) { double l = len(v); return l > top ? mul(v, top / l) : v; }

static void fall_down(cm_state *S, const cm_character *ch, const env_t *env, const cm_knock *b, const trip_t *T) {
  fall_t *F = S->falls;
  double dt = 1.0 / 240, m = mass_of(b->mass), g = ch->L / 0.92, near[N0], sum = 0;
  int i, k, ev = S->n_events, n0;
  v3 a[N0], c[N0], o0[CM_MAX_PROPS], m0[CM_MAX_PROPS], at;
  cm_input one;
  cm_style st = CM_STYLE;
  cm_pose now;
  const cm_pose *p;
  ways_t fr;
  /* one short step more shows how fast each part is going */
  points_of(&S->last, a); n0 = S->last.n_props;
  for (i = 0; i < n0; i++) { o0[i] = V(S->last.prop[i].o); m0[i] = V(S->last.prop[i].muzzle); }
  memset(&one, 0, sizeof one); one.speed = S->v; one.kit = S->kit; one.armed = !strcmp(ch->id, "soldier");
  if (F->has_asked) {
    const cm_input *w = &F->asked;
    one.steer = w->steer; one.has_heading = w->has_heading; one.heading = w->heading; one.dir = w->dir; one.crouch = w->crouch; one.has_aim = w->has_aim; memcpy(one.aim, w->aim, sizeof one.aim);
    one.has_look = w->has_look; memcpy(one.look, w->look, sizeof one.look); one.guard = w->guard; one.armed = w->armed; if (w->kit) one.kit = w->kit;
    st = F->asked_st;
  }
  st.ease = 0;
  F->shove.on = 0;
  cm_step(S, ch, &one, &st, env->fn, env->user, dt, &now);
  S->n_events = ev;
  p = &S->last; points_of(p, c);
  F->on = 1; F->t = 0; F->still = 0; F->asleep = 0; F->m = m; F->g = g; F->out = b->out != 0; F->tone = 1; F->met = 0; F->h0 = S->h; F->n_rods = 0; F->n_worn = 0; F->prop = 0; F->lying = 0;
  F->then.on = b->up >= 0; F->then.after = b->up; F->then.rise = b->rise;
  for (i = 0; i < N0; i++) {
    mass *q = &F->P[i];
    v3 v = mul(sub(c[i], a[i]), 1 / dt);
    double l = len(v);
    if (l > 9) v = mul(v, 9 / l);
    memset(q, 0, sizeof *q); q->p = grain3(c[i]); q->q = c[i]; q->v = grain3(v); q->m = SHARE[i] * m; q->w = 1 / (SHARE[i] * m); q->r = q->r0 = ROUND[i] * g; q->mu = GRIP[i]; q->part = PART[i]; q->off = 9;
  }
  bone(F, 0, c, 0, 1, 0); bone(F, 1, c, 0, 2, 0); bone(F, 2, c, 1, 2, 0); bone(F, 3, c, 3, 4, 0); bone(F, 4, c, 2, 3, 0); bone(F, 5, c, 2, 4, 0); bone(F, 6, c, 3, 5, 0); bone(F, 7, c, 4, 5, 0);
  for (k = 0; k < 2; k++) {
    int o = 8 + 5 * k;
    bone(F, o, c, HIP + k, KNEE + k, ch->leg[k].upper); bone(F, o + 1, c, KNEE + k, ANK + k, ch->leg[k].lower); bone(F, o + 2, c, ANK + k, TOE + k, 0); bone(F, o + 3, c, SHO + k, ELB + k, 0); bone(F, o + 4, c, ELB + k, HAND + k, 0);
  }
  /* the parts that must not go through each other: which, and how near they may come */
  for (i = 0; i < N_FAR; i++) {
    double arm = ch->bulk && ((i > 4 && i < 9) || (i > 8 && i < 13)) ? fmax(0, ch->bulk->front - 0.11) : 0;
    F->far[i].a = FAR[i].a; F->far[i].b = FAR[i].b; F->far[i].d = fmin(FAR[i].d * g + arm, 0.98 * len(sub(c[FAR[i].a], c[FAR[i].b])));
  }
  F->hz = len(sub(V(p->chest), mix(V(p->arm[0].shoulder), V(p->arm[1].shoulder), 0.5))); F->root_up = dot(sub(V(p->base.root), mix(c[0], c[1], 0.5)), V(p->u));
  for (k = 0; k < 2; k++) F->foot[k] = ch->leg[k].foot;
  /* the push itself: near where it lands most, but a body that stiffens takes half of it as a whole, down to the hips: the feet stand */
  at = place_at(S, b->where, b->at);
  for (i = 0; i < N0; i++) { v3 d = sub(F->P[i].p, at); near[i] = i >= ELB && i < KNEE ? 0 : F->P[i].m * exp(-dot(d, d) / (2 * 0.22 * 0.22 * g * g)); sum = sum + near[i]; }
  if (sum == 0) sum = 1;
  skin_of(F, ch);
  if (F->has_hull) for (i = 0; i < N0; i++) F->P[i].r *= 0.5;      /* (his own surface is known: the balls are only there for what it leaves out) */
  F->push.on = 1; F->push.J = mul(V(b->push), sqrt(g)); F->push.t = 0; F->push.over = 0.06;
  for (i = 0; i < N0; i++) F->push.near[i] = 0.5 * (i < KNEE ? SHARE[i] / 0.786 : 0) + 0.5 * near[i] / sum;
  F->way = T && T->way_on ? T->way : unit_or(vec(b->push[0], 0, b->push[2]), vec(-cos(S->h), 0, -sin(S->h)));
  fr = frames(F); F->start = hold_of(F, &fr); F->step_leg = dot(fr.hs, F->way) > 0 ? 0 : 1;
  if (p->base.leg[F->step_leg].planted && !p->base.leg[1 - F->step_leg].planted) F->step_leg = 1 - F->step_leg;
  if (T && T->foot >= 0) F->step_leg = 1 - T->foot;      /* (a foot that is caught does not step) */
  /* what he held falls on its own; what he wears stays on him */
  for (k = 0; k < p->n_props; k++) {
    const cm_prop_pose *w = &p->prop[k];
    rod *r;
    v3 wo = V(w->o), wm = V(w->muzzle);
    if (w->stow > 0.5) { if (F->n_worn < CM_MAX_PROPS) inside(&fr, w, V(p->chest), &F->worn[F->n_worn++]); continue; }
    if (F->n_rods >= 2) continue;
    r = &F->rods[F->n_rods++]; r->kind = w->kind; r->D = cm_thing_of(ch, w->kind); r->L = len(sub(wm, wo)); if (r->L == 0) r->L = 0.3;
    r->up = V(w->up);
    r->a = end_of(wo, at_most(mul(sub(wo, k < n0 ? o0[k] : wo), 1 / dt), 3), 0.035 * g, 1.6); r->b = end_of(wm, at_most(mul(sub(wm, k < n0 ? m0[k] : wm), 1 / dt), 3), 0.03 * g, 1.4);
  }
  S->mode = CM_MODE_FALL; S->jump.stage = CM_JUMP_NONE; S->v = 0; S->om = 0; S->kv[0] = S->kv[1] = 0; S->act = CM_ACT_NONE; S->carry = 0; S->has_item = 0; F->shove.on = 0;
  say(S, CM_EV_DIE, V(p->base.root));
}

/* ------------------------------------------------------------------------------------------ two parts turned against each other: nothing is gained or lost */
static v3 about(const mass *P, const int *ids, int n) { v3 c = vec(0, 0, 0); double m = 0; int i; for (i = 0; i < n; i++) { const mass *q = &P[ids[i]]; m += q->m; c.x += q->p.x * q->m; c.y += q->p.y * q->m; c.z += q->p.z * q->m; } return mul(c, 1 / m); }
static double heavy(const mass *P, const int *ids, int k, v3 c, v3 n) { double I = 0; int i; for (i = 0; i < k; i++) { v3 r = off(sub(P[ids[i]].p, c), n); I += P[ids[i]].m * dot(r, r); } return I + 1e-5; }
static v3 spin(const mass *P, const int *ids, int n, v3 c) {      /* how fast it turns */
  v3 L = vec(0, 0, 0), v = vec(0, 0, 0);
  double m = 0, I = 0;
  int i;
  for (i = 0; i < n; i++) { const mass *q = &P[ids[i]]; m += q->m; v = mad(v, q->v, q->m); }
  v = mul(v, 1 / m);
  for (i = 0; i < n; i++) { const mass *q = &P[ids[i]]; v3 r = sub(q->p, c); L = add(L, mul(cross(r, sub(q->v, v)), q->m)); I += q->m * dot(r, r); }
  return mul(L, (n > 2 ? 1.5 : 1) / (I + 1e-6));
}
static void kick(mass *P, const int *ids, int n, v3 c, v3 w) { int i; for (i = 0; i < n; i++) { mass *q = &P[ids[i]]; q->v = add(q->v, cross(w, sub(q->p, c))); } }
/* a muscle: turn part B, which points along d, towards the way 'to', holding on to part A. A muscle that is being stretched
   holds; one that has to shorten fast pulls with less (Hill) */
static void pull(fall_t *F, const int *A, int na, const int *B, int nb, v3 d, v3 to, double rate, double most, double h) {
  mass *P = F->P;
  v3 ca = about(P, A, na), cb = about(P, B, nb), ax = cross(d, to), want, have, dw, n;
  double s = len(ax), an = atan2(s, dot(d, to)), l, ia, ib, fast, J;
  want = s > 1e-6 ? mul(ax, an * rate / s) : vec(0, 0, 0); have = sub(spin(P, B, nb, cb), spin(P, A, na, ca)); dw = sub(want, have);
  if (nb < 3) dw = off(dw, d);
  l = len(dw);
  if (l < 1e-6) return;
  n = mul(dw, 1 / l); ia = heavy(P, A, na, ca, n); ib = heavy(P, B, nb, cb, n); fast = dot(have, n); J = fmin(l * 0.35 / (1 / ia + 1 / ib), most * h * (fast > 0 ? 1 / (1 + 0.6 * fast) : 1.25));
  kick(P, B, nb, cb, mul(n, J / ib)); kick(P, A, na, ca, mul(n, -J / ia));
}
/* a joint at its end: B does not turn further from where it may point, and comes back at no more than a walking pace */
static void limit(fall_t *F, const int *A, int na, const int *B, int nb, v3 d, v3 to) {
  mass *P = F->P;
  v3 ax = cross(d, to), n, ca, cb;
  double s = len(ax), an, dw, ia, ib, J;
  if (s < 1e-5) return;
  an = atan2(s, dot(d, to)); n = mul(ax, 1 / s); ca = about(P, A, na); cb = about(P, B, nb); dw = fmin(14 * an, 4) - dot(sub(spin(P, B, nb, cb), spin(P, A, na, ca)), n);
  if (dw <= 0) return;
  ia = heavy(P, A, na, ca, n); ib = heavy(P, B, nb, cb, n); J = 0.8 * dw / (1 / ia + 1 / ib); kick(P, B, nb, cb, mul(n, J / ib)); kick(P, A, na, ca, mul(n, -J / ia));
}

/* ------------------------------------------------------------------------------------------ what the muscles are at */
static void muscles(fall_t *F, const ways_t *fr, double h, double low) {
  mass *P = F->P;
  const hold_t *st = &F->start;
  const int nk[3] = { SHO, SHO + 1, HEAD };
  double U = F->m * F->g / 75, t = F->t, late = 0.10, save = F->out ? 0 : soft(late, late + 0.12, t), T = F->tone * U, lame, df, ds, laid, bend, side, chin;
  v3 dir = F->way, was, want, hd;
  int k;
  if (F->out) T *= 1 - soft(0.02, 0.10, t);
  lame = 0.05 * U; df = dot(dir, fr->hf); ds = dot(dir, fr->hs); laid = F->met > 0 ? soft(0.05, 0.55, t - F->met) : 0; save *= 1 - laid;
  /* the back: bent forward going backwards, held going forwards; at rest it lies as it likes */
  bend = lerp(0, clamp(-0.55 * df, -0.22, 0.6), save); side = 0.12 * ds * save; was = out_of_ways(st->back, fr->hf, fr->hu, fr->hs); want = unit(add(add(mul(fr->hu, 1), mul(fr->hf, tan(bend))), mul(fr->hs, tan(side))));
  pull(F, PELVIS, 3, CHEST, 3, fr->cu, unit(mix(was, want, fmax(save, laid))), 9, PULL_SPINE * (T * (1 - 0.85 * laid) + lame), h);
  /* the head: chin in going backwards, face up going forwards */
  hd = unit(sub(P[HEAD].p, mix(P[SHO].p, P[SHO + 1].p, 0.5))); chin = -0.75 * df * save + (df > 0 ? -0.35 * save : 0) + 0.12 * laid;
  pull(F, CHEST, 3, nk, 3, hd, unit(add(fr->cu, mul(fr->cf, tan(clamp(chin, -0.5, 0.8))))), 11, PULL_NECK * (T + 0.6 * lame), h);
  for (k = 0; k < 2; k++) {
    double sg = k ? -1 : 1, bent = st->knee[k], knee, give, near, el;
    v3 th = unit(sub(P[KNEE + k].p, P[HIP + k].p)), sh = unit(sub(P[ANK + k].p, P[KNEE + k].p)), hold = out_of_ways(st->leg[k], fr->hf, fr->hu, fr->hs), thW, soft_, ka, ft, ff, up, lo, ho, reach, guard, aw, slack, fold, ea;
    int going = k == F->step_leg && low > 0.55 && t < 0.7, leg[2], shin[2], foot[2], arm[2], fore[2];
    leg[0] = HIP + k; leg[1] = KNEE + k; shin[0] = KNEE + k; shin[1] = ANK + k; foot[0] = ANK + k; foot[1] = TOE + k; arm[0] = SHO + k; arm[1] = ELB + k; fore[0] = ELB + k; fore[1] = HAND + k;
    if (going) { thW = unit(add(add(mul(UP, -0.70), mul(dir, 0.80)), mul(fr->hs, 0.10 * sg))); knee = t < late + 0.16 ? 1.25 : 0.30 + 0.35 * fmax(0, -df); }      /* the step that might have saved him: the foot up, over, and down */
    else { thW = unit(add(add(mul(fr->hu, -1), mul(fr->hf, 0.45 + 1.15 * fmax(0, -df))), mul(fr->hs, 0.18 * sg))); knee = 0.9 + 0.9 * fmax(0, -df) + 0.15 * fmax(0, df); }
    give = going ? 1 : lerp(1, 0.30, save);      /* the leg he stands on gives way */
    soft_ = unit(add(add(mul(fr->hu, -1), mul(fr->hf, 0.22 + (k ? 0.18 : 0))), mul(fr->hs, 0.26 * sg)));
    thW = unit(mix(mix(hold, thW, save), soft_, laid)); knee = lerp(lerp(bent, knee, save), k ? 0.62 : 0.28, laid);
    pull(F, PELVIS, 3, leg, 2, th, thW, going ? 12 : 8, PULL_HIP * (T * (going ? 0.55 : give) * (1 - 0.9 * laid) + lame), h);
    /* the knee bends about the hips' cross axis: the shin goes back from the thigh */
    ka = unit_or(off(fr->hs, th), fr->hs); pull(F, leg, 2, shin, 2, sh, turned(th, ka, -knee), 9, PULL_KNEE * (T * give * (1 - 0.9 * laid) + 0.8 * lame), h);
    ft = unit(sub(P[TOE + k].p, P[ANK + k].p)); ff = cross(mul(sh, -1), ka); pull(F, shin, 2, foot, 2, ft, unit(add(ff, mul(sh, lerp(0.25, 0.75, laid)))), 9, PULL_ANKLE * (0.7 * T * give * (1 - 0.8 * laid) + 0.5 * lame), h);
    /* the arms: out towards the ground on the side he falls to, or up in front of him */
    up = unit(sub(P[ELB + k].p, P[SHO + k].p)); lo = unit(sub(P[HAND + k].p, P[ELB + k].p)); ho = out_of_ways(st->arm[k], fr->cf, fr->cu, fr->cs); near = clamp(0.5 + 0.9 * ds * sg, 0, 1);
    reach = unit(add(add(mul(dir, 0.85), mul(UP, -0.55)), mul(fr->cs, sg * (0.30 + 0.35 * fmax(0, -df))))); guard = unit(add(add(mul(fr->cf, 0.8), mul(fr->cu, -0.35)), mul(fr->cs, 0.15 * sg)));
    aw = fabs(ds) > 0.35 ? unit(mix(guard, reach, near)) : reach; el = fabs(ds) > 0.35 ? lerp(1.0, 0.35, near) : 0.42; slack = unit(add(add(mul(fr->cu, -0.75), mul(fr->cs, 0.62 * sg)), mul(fr->cf, 0.10)));
    aw = unit(mix(mix(ho, aw, save), slack, laid)); el = lerp(lerp(st->elbow[k], el, save), k ? 0.75 : 0.5, laid);
    pull(F, CHEST, 3, arm, 2, up, aw, 13, PULL_SHOULDER * (T * (1 - 0.9 * laid) + 0.7 * lame), h);
    fold = unit_or(off(save > 0.3 && laid < 0.5 ? mix(UP, mul(fr->cs, -1), 0.5) : fr->cf, up), fr->cf); ea = unit(cross(fold, up)); pull(F, arm, 2, fore, 2, lo, turned(up, ea, -el), 12, PULL_ELBOW * (T * (1 - 0.88 * laid) + 0.6 * lame), h);
  }
}

/* ------------------------------------------------------------------------------------------ how far joints go */
static v3 knee_axis(v3 th, v3 sh, v3 side) { v3 a = cross(sh, th), b = unit_or(off(side, th), side); double l = len(a); return l > 0.12 ? unit_or(mix(b, mul(a, 1 / l), clamp((l - 0.12) / 0.3, 0, 1)), b) : b; }
/* a hinge: bends one way, about an axis that can itself be turned by 'free', and no further than 'most' */
static void hinge(fall_t *F, const int *A, const int *B, v3 a, v3 b, v3 ax, double free_, double most) {
  v3 n = cross(b, a), m;
  double l = len(n), d = dot(a, b), an = atan2(l, d), c, t, s;
  if (l < 0.03 && d > 0) return;
  m = l > 1e-6 ? mul(n, 1 / l) : ax; c = clamp(dot(m, ax), -1, 1); t = acos(c);
  if (t <= free_ && an <= most) return;
  if (c < 0 && an < 1.2 && t > 2.0) { limit(F, A, 2, B, 2, b, a); return; }      /* bent the wrong way: straight again */
  s = atan2(dot(cross(ax, m), a), dot(ax, m)); m = turned(ax, a, clamp(s, -free_, free_)); limit(F, A, 2, B, 2, b, turned(a, m, -fmin(an, most)));
}
static void joints(fall_t *F, const ways_t *fr) {
  mass *P = F->P;
  const int nk[3] = { SHO, SHO + 1, HEAD };
  double f = dot(fr->cu, fr->hf), u = dot(fr->cu, fr->hu), s = dot(fr->cu, fr->hs), a = atan2(f, u), b = asin(clamp(s, -1, 1)), a1 = clamp(a, -0.40, 1.15), b1 = clamp(b, -0.5, 0.5), tw, ha, h1;
  v3 flat, mid, hd;
  int k;
  /* the back, its turn (the shoulders against the hips), and the neck */
  if (a != a1 || b != b1) limit(F, PELVIS, 3, CHEST, 3, fr->cu, unit(add(add(mul(fr->hf, sin(a1) * cos(b1)), mul(fr->hu, cos(a1) * cos(b1))), mul(fr->hs, sin(b1)))));
  flat = unit_or(off(fr->hs, fr->cu), fr->cs); tw = atan2(dot(cross(flat, fr->cs), fr->cu), dot(flat, fr->cs));
  if (fabs(tw) > 0.6) limit(F, PELVIS, 3, CHEST, 3, fr->cs, turned(flat, fr->cu, clamp(tw, -0.6, 0.6)));
  mid = mix(P[SHO].p, P[SHO + 1].p, 0.5); hd = unit(sub(P[HEAD].p, mid)); ha = atan2(dot(hd, fr->cf), dot(hd, fr->cu)); h1 = clamp(ha, -0.75, 0.95);
  if (ha != h1) limit(F, CHEST, 3, nk, 3, hd, unit(add(mul(fr->cf, sin(h1)), mul(fr->cu, cos(h1)))));
  for (k = 0; k < 2; k++) {
    double sg = k ? -1 : 1, x, y, z, fl, ab, f1, z1, q, r, q1, r1, ux, uz, uy, back, into;
    v3 th = unit(sub(P[KNEE + k].p, P[HIP + k].p)), sh = unit(sub(P[ANK + k].p, P[KNEE + k].p)), ka, ff, ft, up, lo, bow;
    int leg[2], shin[2], foot[2], arm[2], fore[2];
    leg[0] = HIP + k; leg[1] = KNEE + k; shin[0] = KNEE + k; shin[1] = ANK + k; foot[0] = ANK + k; foot[1] = TOE + k; arm[0] = SHO + k; arm[1] = ELB + k; fore[0] = ELB + k; fore[1] = HAND + k;
    /* the hip: back a little, forward a lot, out more than in */
    x = dot(th, fr->hf); y = -dot(th, fr->hu); z = dot(th, fr->hs) * sg; fl = atan2(x, y); ab = asin(clamp(z, -1, 1)); f1 = clamp(fl, -0.42, 2.1); z1 = clamp(ab, -0.30, 0.85);
    if (fl != f1 || ab != z1) { if (fl < -2.4) f1 = 2.1; limit(F, PELVIS, 3, leg, 2, th, unit(add(add(mul(fr->hf, sin(f1) * cos(z1)), mul(fr->hu, -cos(f1) * cos(z1))), mul(fr->hs, sin(z1) * sg)))); }
    hinge(F, leg, shin, th, sh, unit_or(off(fr->hs, th), fr->hs), 0.75, 2.45);
    /* the ankle: the foot stays in line with the shin */
    ka = knee_axis(th, sh, fr->hs); ff = cross(mul(sh, -1), ka); ft = unit(sub(P[TOE + k].p, P[ANK + k].p)); q = atan2(dot(ft, sh), dot(ft, ff)); r = asin(clamp(dot(ft, ka), -1, 1)); q1 = clamp(q, -0.25, 1.05); r1 = clamp(r, -0.3, 0.3);
    if (q != q1 || r != r1) limit(F, shin, 2, foot, 2, ft, unit(add(add(mul(ff, cos(q1) * cos(r1)), mul(sh, sin(q1) * cos(r1))), mul(ka, sin(r1)))));
    /* the shoulder goes almost anywhere but through the chest */
    up = unit(sub(P[ELB + k].p, P[SHO + k].p)); lo = unit(sub(P[HAND + k].p, P[ELB + k].p)); ux = dot(up, fr->cf); uz = dot(up, fr->cs) * sg; uy = dot(up, fr->cu);
    back = fmax(-0.80, -0.95 + 0.4 * fmax(0, uy)); into = ux > 0 ? -0.62 : -0.12;
    if (ux < back || uz < into) { double nx = fmax(ux, back), nz = fmax(uz, into), rest = sqrt(fmax(1 - nx * nx - nz * nz, 0.01)), ny = uy < 0 ? -rest : rest; limit(F, CHEST, 3, arm, 2, up, unit(add(add(mul(fr->cf, nx), mul(fr->cu, ny)), mul(fr->cs, nz * sg)))); }
    bow = unit_or(off(fabs(uy) > 0.8 || ux < 0.3 ? mul(fr->cs, -1) : mul(unit(add(mul(fr->cs, -1), mul(fr->cu, -sg * 0))), 1), up), mul(fr->cs, -1)); hinge(F, arm, fore, up, lo, bow, 1.75, 2.45);
  }
}

/* ------------------------------------------------------------------------------------------ what is in the way */
/* the foot: which way its toes point and which way is up from its sole, from the ankle and a point near the toes */
static void foot_frame(v3 a, v3 t, v3 sh, v3 ax, const cm_foot *Q, v3 *fd, v3 *fn) {
  v3 d = unit(sub(t, a)), nn = unit(cross(ax, d));
  double drop = asin(clamp(Q->ah * 0.75 / len(sub(t, a)), 0, 0.9));
  if (dot(nn, sh) > 0) nn = mul(nn, -1);
  d = unit(add(mul(d, cos(drop)), mul(nn, sin(drop)))); *fd = d; *fn = unit(off(nn, d));
}
/* where a part is and how it is turned: from the places X of the masses */
static void part_frames(const v3 *X, const ways_t *fr, const cm_foot *foot, place_of o[15]) {
  v3 sm = mix(X[SHO], X[SHO + 1], 0.5), hd = unit(sub(X[HEAD], sm)), hu = unit(mix(fr->cu, hd, 0.8)), gz = unit_or(off(fr->cf, hu), fr->cf);
  int k;
#define SET(i, O, A, B, C) do { o[i].o = O; o[i].x = A; o[i].y = B; o[i].z = C; } while (0)
  SET(0, mix(X[HIP], X[HIP + 1], 0.5), fr->hf, fr->hu, fr->hs); SET(1, sm, fr->cf, fr->cu, fr->cs); SET(2, X[HEAD], gz, hu, unit(cross(gz, hu)));
  for (k = 0; k < 2; k++) {
    v3 up = unit(sub(X[ELB + k], X[SHO + k])), lo = unit(sub(X[HAND + k], X[ELB + k])), th = unit(sub(X[KNEE + k], X[HIP + k])), sh = unit(sub(X[ANK + k], X[KNEE + k])), ka = knee_axis(th, sh, fr->hs), f0, f1;
    foot_frame(X[ANK + k], X[TOE + k], sh, ka, &foot[k], &f0, &f1);
    SET(3 + k, X[SHO + k], up, UP, UP); SET(5 + k, X[ELB + k], lo, UP, UP); SET(7 + k, X[HAND + k], lo, UP, UP); SET(9 + k, X[HIP + k], th, unit(cross(ka, th)), ka); SET(11 + k, X[KNEE + k], sh, unit(cross(ka, sh)), ka); SET(13 + k, X[ANK + k], f0, f1, ka);
  }
#undef SET
}
static v3 slope(const env_t *env, v3 p) {
  double e = 0.02, nx = (ter(env, p.x - e, p.z) - ter(env, p.x + e, p.z)) / (2 * e), nz = (ter(env, p.x, p.z - e) - ter(env, p.x, p.z + e)) / (2 * e);
  if (nx * nx + nz * nz > 9) nx = nz = 0;      /* (the face of a step is not a slope) */
  return unit(vec(nx, 1, nz));
}
/* friction: no more than its share of what bears it */
static void rub(mass *q, v3 n, double k, double mu) { v3 s = off(sub(q->p, q->q), n); double l = len(s); if (l > 1e-9) q->p = mad(q->p, s, -fmin(1, mu * k / l)); }
static double hold_there(const env_t *env, const mass *q) { return env->friction ? q->mu * fmin(fri(env, q->p.x, q->p.z) / 0.7, 1.5) : q->mu; }
/* how far a ball of radius r at p is inside a box, and which way out is */
static int in_box(v3 p, double r, const box *w, v3 *n, double *k) {
  double dx = p.x - w->x, dz = p.z - w->z, x = dx * w->c + dz * w->s, z = -dx * w->s + dz * w->c, ax = fabs(x) - w->hx, az = fabs(z) - w->hz, ay = p.y - w->top;
  v3 m;
  if (ax >= r || az >= r || ay >= r || p.y < w->low) return 0;
  if (ax <= 0 && az <= 0 && ay <= 0) {
    if (ay >= ax && ay >= az) { m = vec(0, 1, 0); *k = r - ay; } else if (ax >= az) { m = vec(x < 0 ? -1 : 1, 0, 0); *k = r - ax; } else { m = vec(0, 0, z < 0 ? -1 : 1); *k = r - az; }
  } else {
    double ex = fmax(ax, 0), ez = fmax(az, 0), ey = fmax(ay, 0), l = sqrt(ex * ex + ey * ey + ez * ez);
    if (l >= r) return 0;
    m = vec(ex / l * (x < 0 ? -1 : 1), ey / l, ez / l * (z < 0 ? -1 : 1)); *k = r - l;
  }
  if (!(*k > LEAST)) return 0;
  *n = vec(m.x * w->c - m.z * w->s, m.y, m.x * w->s + m.z * w->c);
  return 1;
}
/* the boxes near enough to matter */
static void near_things(fall_t *F, const env_t *env) {
  v3 c = F->P[2].p;
  int i;
  F->n_things = 0;
  for (i = 0; i < env->n_things; i++) {
    const cm_thing *w = &env->things[i];
    double a = w->at[0] - c.x, b = w->at[1] - c.z, far = 2.2 * F->g + (w->size[0] + w->size[2]) / 2, y;
    box *o = &F->boxes[F->n_things];
    if (a * a + b * b > far * far) continue;
    y = ter(env, w->at[0], w->at[1]); o->x = w->at[0]; o->z = w->at[1]; o->c = cos(w->yaw); o->s = sin(w->yaw); o->hx = w->size[0] / 2; o->hz = w->size[2] / 2; o->top = y + w->size[1]; o->low = y - 0.5; F->n_things++;
  }
}
static void move_skin(fall_t *F, v3 *X, const env_t *env, const skin *h, place_of *A, v3 n, double d, int hit) {
  double c = 0;
  int k;
  for (k = 0; k < h->n; k++) {
    int q = h->m[k];
    double a = d * h->w[k] / h->s;
    if (a <= 0) continue;
    X[q] = mad(X[q], n, a);
    if (hit) { mass *p = &F->P[q]; p->p = X[q]; if (n.y > 0.3) p->n += a; rub(p, n, a, hold_there(env, p)); X[q] = p->p; }
  }
  /* the part goes with its masses at once, so that its next point sees where it is now */
  for (k = 0; k < h->n; k++) c += h->w[k];
  A->o = mad(A->o, n, d * c * 0.9);
}
/* Every point of him out of the ground and out of the things that lie about. X: the places of the masses, set anew; most: the
   last part that is looked at; keep: how much of it is asked for, 0 to 1; hit: he is falling, and what it meets rubs */
static void out_of(fall_t *F, v3 *X, const ways_t *fr, const env_t *env, int boxes, int most, double keep, int hit) {
  place_of T[15], *A = T;
  int i, j, last = -1;
  part_frames(X, fr, F->foot, T);
  for (i = 0; i < F->n_hull; i++) {
    const skin *h = &F->hull[i];
    v3 p;
    double y, d;
    if (h->part > most || (h->part > 6 && h->part < 9 && most < 14)) continue;
    if (h->part != last) { last = h->part; A = &T[last]; }
    p = vec(A->o.x + A->x.x * h->x + A->y.x * h->y + A->z.x * h->z, A->o.y + A->x.y * h->x + A->y.y * h->y + A->z.y * h->z, A->o.z + A->x.z * h->x + A->y.z * h->y + A->z.z * h->z);
    y = ter(env, p.x, p.z); d = (y + h->r - p.y) * keep;
    if (d > LEAST) { v3 n = slope(env, p); move_skin(F, X, env, h, A, n, d * n.y, hit); }
    for (j = 0; j < boxes; j++) { v3 n; double k; if (in_box(p, h->r + 0.004, &F->boxes[j], &n, &k)) move_skin(F, X, env, h, A, n, k, hit); }
  }
}

/* ------------------------------------------------------------------------------------------ one short moment */
static void apart(mass *a, mass *b, double L) {
  double x = b->p.x - a->p.x, y = b->p.y - a->p.y, z = b->p.z - a->p.z, l = sqrt(x * x + y * y + z * z), k;
  if (l < 1e-9) return;
  k = (l - L) / (l * (a->w + b->w));
  a->p = vec(a->p.x + x * k * a->w, a->p.y + y * k * a->w, a->p.z + z * k * a->w); b->p = vec(b->p.x - x * k * b->w, b->p.y - y * k * b->w, b->p.z - z * k * b->w);
}
static void on_ground(mass *q, const env_t *env) {
  double y = ter(env, q->p.x, q->p.z), d = y + q->r - q->p.y, k;
  v3 n;
  if (d <= LEAST) return;
  n = slope(env, q->p); k = d * n.y; q->p = mad(q->p, n, k); q->n += k; rub(q, n, k, hold_there(env, q));
}
static void moment(cm_state *S, fall_t *F, const env_t *env, double h, mass **all, int na, double g0) {
  mass *P = F->P;
  double slow = 0.12 + (F->met ? 2.2 * soft(0.4, 1.6, F->t - F->met) : 0), low;
  ways_t fr = frames(F);
  int i, j, k;
  low = clamp((mix(P[0].p, P[1].p, 0.5).y - g0) / (0.92 * F->g), 0, 1.2);
  if (F->push.on && F->push.t < F->push.over) { double sh = fmin(h, F->push.over - F->push.t) / F->push.over; for (i = 0; i < N0; i++) P[i].v = mad(P[i].v, F->push.J, F->push.near[i] * sh * P[i].w); F->push.t += h; }
  /* which way he is going: where his weight is heading, seen from his feet */
  if (!F->met && F->push.on && F->push.t >= F->push.over) {
    double cx = 0, cz = 0, fl;
    for (i = 0; i < N0; i++) { const mass *q = &P[i]; cx += q->m * (q->p.x + q->v.x / 3.2); cz += q->m * (q->p.z + q->v.z / 3.2); }
    cx = cx / (1.0465 * F->m) - (P[ANK].p.x + P[ANK + 1].p.x) / 2; cz = cz / (1.0465 * F->m) - (P[ANK].p.z + P[ANK + 1].p.z) / 2; fl = sqrt(cx * cx + cz * cz);
    if (fl > 0.06 * F->g) F->way = unit_or(mix(F->way, vec(cx / fl, 0, cz / fl), 1 - exp(-h / 0.05)), F->way);
  }
  muscles(F, &fr, h, low); joints(F, &fr); joints(F, &fr);
  for (i = 0; i < na; i++) {
    mass *q = all[i];
    double l, top = 14 * sqrt(F->g);
    q->v = mul(q->v, 1 - slow * h); q->v.y -= G * h; l = len(q->v);
    if (l > top) q->v = mul(q->v, top / l);
    q->q = q->p; q->p = mad(q->p, q->v, h); q->n = 0;
  }
  for (j = 0; j < 3; j++) {
    for (i = 0; i < 18; i++) apart(&P[F->B[i].a], &P[F->B[i].b], F->B[i].l);
    for (i = 0; i < N_FAR; i++) { mass *A = &P[F->far[i].a], *B = &P[F->far[i].b]; v3 d = sub(A->p, B->p); if (dot(d, d) < F->far[i].d * F->far[i].d) apart(A, B, F->far[i].d); }
    for (i = 0; i < F->n_rods; i++) apart(&F->rods[i].a, &F->rods[i].b, F->rods[i].L);
    for (i = 0; i < na; i++) on_ground(all[i], env);
    for (k = 0; k < F->n_things; k++) {
      const box *w = &F->boxes[k];
      v3 n;
      double d;
      for (i = 0; i < na; i++) if (in_box(all[i]->p, all[i]->r, w, &n, &d)) { all[i]->p = mad(all[i]->p, n, d); if (n.y > 0.3) all[i]->n += d; rub(all[i], n, d, all[i]->mu); }
      for (i = 0; i < N_BETWEEN; i++) { mass *A = &P[BETWEEN[i][0]], *B = &P[BETWEEN[i][1]]; if (in_box(mix(A->p, B->p, 0.5), (A->r + B->r) / 2, w, &n, &d)) { A->p = mad(A->p, n, d); B->p = mad(B->p, n, d); if (n.y > 0.3) { A->n += d; B->n += d; } } }
    }
    if (F->has_hull) { v3 X[N0]; for (i = 0; i < N0; i++) X[i] = P[i].p; out_of(F, X, &fr, env, F->n_things, 14, 1, 1); }
  }
  for (i = 0; i < na; i++) {
    mass *q = all[i];
    double vy = q->v.y;
    v3 v = mul(sub(q->p, q->q), 1 / h);
    if (q->n > 0) {
      if (v.y > 0) v.y = fmin(v.y, 0.05);
      if (q->off > 0.10 && -vy > 0.35) { cm_event e = blank(CM_EV_THUD); e.part = q->part; e.hard = -vy; e.share = q->m / F->m; put(e.pos, q->p); cm_event_push(S, &e); }
      q->off = 0; q->on += h;
    } else { q->off += h; q->on = 0; }
    q->v = grain3(v); q->p = grain3(q->p);
  }
  F->way = grain3(F->way);
  /* down for good once the hips, the back or a shoulder lies on the ground */
  if (!F->met) for (i = 0; i < 5; i++) if (P[i].n > 0) F->met = F->t;
  F->t += h;
}

/* ------------------------------------------------------------------------------------------ and back to a pose */
static void pose_of(const cm_state *S, const cm_character *ch, const fall_t *F, const env_t *env, cm_pose *o) {
  const mass *P = F->P;
  ways_t fr = frames(F);
  v3 mid = mix(P[0].p, P[1].p, 0.5), sm = mix(P[3].p, P[4].p, 0.5), root0 = mad(mid, fr.hu, F->root_up), chest = mad(sm, fr.cu, F->hz), hd = unit(sub(P[HEAD].p, sm)), hu = unit(mix(fr.cu, hd, 0.8)), gz = unit_or(off(fr.cf, hu), fr.cf);
  int k;
  memset(o, 0, sizeof *o);
  o->kind = ch->kind; o->body = CM_BODY_BIPED; o->down = 1; o->base.heading = S->h; put(o->base.root, root0); put(o->chest, chest); put(o->u, unit(sub(chest, root0))); o->has_ways = 1; put(o->cu, fr.cu); put(o->hu, fr.hu); put(o->hside, unit(cross(gz, hu)));
  put(o->f, fr.cf); put(o->side, fr.cs); put(o->head, P[HEAD].p); put(o->gaze, gz); put(o->look, gz); o->has_look = 1; o->base.legs = 2; o->has_across = 1;
  for (k = 0; k < 2; k++) {
    v3 a = P[ANK + k].p, kn = P[KNEE + k].p, hp = P[HIP + k].p, t = P[TOE + k].p, th = unit(sub(kn, hp)), sh = unit(sub(a, kn)), ax = knee_axis(th, sh, fr.hs), d, nn, ball;
    const cm_foot *Q = &F->foot[k];
    cm_leg_pose *l = &o->base.leg[k];
    foot_frame(a, t, sh, ax, Q, &d, &nn);
    put(l->hip, hp); put(l->knee, kn); put(l->ankle, a); put(l->heel, mad(mad(a, d, -Q->hb), nn, -Q->ah)); ball = mad(mad(a, d, Q->fb), nn, -Q->ah); put(l->ball, ball); put(l->toe, mad(ball, d, Q->toe)); put(o->across[k], ax);
    l->planted = P[ANK + k].n > 0; l->has_foot = 1; l->side = k ? -1 : 1;
    put(o->arm[k].shoulder, P[SHO + k].p); put(o->arm[k].elbow, P[ELB + k].p); put(o->arm[k].hand, P[HAND + k].p); o->arm[k].side = k ? -1 : 1;
  }
  for (k = 0; k < F->n_worn && o->n_props < CM_MAX_PROPS; k++) { carried(&F->worn[k], &fr, chest, &o->prop[o->n_props]); ride(&o->prop[o->n_props++], env); }
  for (k = 0; k < F->n_rods && o->n_props < CM_MAX_PROPS; k++) prop_now(&F->rods[k], &o->prop[o->n_props++]);
}
static void lying_numbers(cm_pose *p, int gait) { p->base.Fr = 0; p->base.stride = 0; p->base.period = 1; p->base.duty = 1; p->base.run = 0; p->base.v = 0; p->base.turn = 0; p->base.gait = gait; }

static int rise_up(cm_state *S, const cm_character *ch, const env_t *env, const cm_rise_wish *o);
static void rise_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, const env_t *env, double dt);
static void fall_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, const env_t *env, double dt) {
  fall_t *F = S->falls;
  mass *all[N0 + 4];
  int i, n, na = 0;
  if (S->mode == CM_MODE_RISE) { rise_step(S, ch, inp, st, env, dt); return; }
  S->t += dt; S->flash[0] = S->flash[1] = 0;
  if (!F->asleep) {
    double fast = 0, g0 = ter(env, F->P[2].p.x, F->P[2].p.z);
    n = (int)fmax(1, ceil(dt * 960));
    for (i = 0; i < N0; i++) all[na++] = &F->P[i];
    for (i = 0; i < F->n_rods; i++) { all[na++] = &F->rods[i].a; all[na++] = &F->rods[i].b; }
    near_things(F, env);
    for (i = 0; i < n; i++) moment(S, F, env, dt / n, all, na, g0);
    /* he tries for as long as there is something to try; lying down, he lets go */
    F->tone = F->met ? fmax(0.10, F->tone * exp(-dt / 0.22)) : 1;
    for (i = 0; i < N0; i++) fast = fmax(fast, len(F->P[i].v));
    F->prop = !F->met && F->t > 0.8 && fast < 0.5 ? F->prop + dt : 0;
    if (F->prop > 0.25) F->met = F->t;      /* (on hands and knees he does not stay: he sinks down) */
    F->still = F->met && fast < 0.10 ? F->still + dt : 0;
    if (F->still > 0.7 || F->t > 9) F->asleep = 1;
    for (i = 0; i < F->n_rods; i++) {
      rod *r = &F->rods[i];
      v3 d = unit(sub(r->b.p, r->a.p)), f = off(UP, d);
      double l = len(f);
      if (r->a.n + r->b.n > 0 && l > 0.05) { v3 s, want; f = mul(f, 1 / l); s = r->kind == CM_PROP_SHIELD ? f : cross(d, f); want = dot(r->up, s) < 0 ? mul(s, -1) : s; r->up = unit(mix(r->up, want, 1 - exp(-dt / 0.09))); }
      r->up = grain3(unit_or(off(r->up, d), UP));
    }
  }
  F->lying = F->asleep || (F->met && F->t - F->met > 0.8 && F->still > 0) ? F->lying + dt : 0;
  pose_of(S, ch, F, env, &S->last); lying_numbers(&S->last, CM_GAIT_DOWN); S->has_last = 1;
  S->px = S->last.base.root[0]; S->pz = S->last.base.root[2]; S->y = S->last_y = S->last.base.root[1];
  if (F->then.on && F->lying > F->then.after) rise_up(S, ch, env, &F->then.rise);
}

/* the ground with the things on it: what hands and knees find when he gets up (with no sharp edge: a hand feels its way) */
static double over_fn(double x, double z, void *user) {
  const env_t *env = (const env_t *)user;
  double y = ter(env, x, z);
  int i;
  for (i = 0; i < env->n_things; i++) {
    const cm_thing *w = &env->things[i];
    double a = x - w->at[0], b = z - w->at[1], c = cos(w->yaw), s = sin(w->yaw), ex = fmax(fabs(a * c + b * s) - w->size[0] / 2, 0), ez = fmax(fabs(-a * s + b * c) - w->size[2] / 2, 0), d = sqrt(ex * ex + ez * ez);
    if (d < 0.14) y = fmax(y, lerp(ter(env, w->at[0], w->at[1]) + w->size[1], y, soft(0, 0.14, d)));
  }
  return y;
}
static env_t over_env(env_t *env) { env_t o = *env; if (!env->n_things) return o; o.fn = over_fn; o.user = env; o.things = 0; o.n_things = 0; o.friction = 0; return o; }

/* ------------------------------------------------------------------------------------------ getting up */
static double smooth5(double a, double b, double x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }      /* (starts and stops without a jerk) */
static double wrap(double a) { a = fmod(a + V3_PI, 2 * V3_PI); return a < 0 ? a + V3_PI : a - V3_PI; }
/* a body's three ways - forward, up, to the right - as one turn */
static v4 q4(double x, double y, double z, double w) { v4 q; q.x = x; q.y = y; q.z = z; q.w = w; return q; }
static v4 q_of(v3 u, v3 s) {
  v3 f;
  double t, r;
  u = unit_or(u, UP); s = unit_or(off(s, u), vec(0, 0, 1)); f = cross(u, s); t = f.x + u.y + s.z;
  if (t > 0) { r = sqrt(1 + t) * 2; return q4((u.z - s.y) / r, (s.x - f.z) / r, (f.y - u.x) / r, r / 4); }
  if (f.x > u.y && f.x > s.z) { r = sqrt(1 + f.x - u.y - s.z) * 2; return q4(r / 4, (u.x + f.y) / r, (s.x + f.z) / r, (u.z - s.y) / r); }
  if (u.y > s.z) { r = sqrt(1 + u.y - f.x - s.z) * 2; return q4((u.x + f.y) / r, r / 4, (s.y + u.z) / r, (s.x - f.z) / r); }
  r = sqrt(1 + s.z - f.x - u.y) * 2; return q4((s.x + f.z) / r, (s.y + u.z) / r, r / 4, (f.y - u.x) / r);
}
static v4 slerp(v4 a, v4 b, double t) {
  double d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = d < 0 ? -1 : 1, k0, k1, l;
  v4 o;
  d = fabs(d);
  if (d > 0.9995) { k0 = 1 - t; k1 = t; } else { double w = acos(d); k0 = sin((1 - t) * w) / sin(w); k1 = sin(t * w) / sin(w); }
  k1 *= s; o = q4(a.x * k0 + b.x * k1, a.y * k0 + b.y * k1, a.z * k0 + b.z * k1, a.w * k0 + b.w * k1); l = sqrt(o.x * o.x + o.y * o.y + o.z * o.z + o.w * o.w);
  return q4(o.x / l, o.y / l, o.z / l, o.w / l);
}
/* from one direction to another over the sphere; from one to its opposite by way of 'by' */
static v3 arc(v3 a, v3 b, double t, v3 by, double wide) {
  double c = clamp(dot(a, b), -1, 1), round_ = fmax(1 - soft(-0.97, -0.60, c), wide * (1 - soft(-0.4, 0.3, c)));
  v3 way = vec(0, 0, 0), m, u;
  int has = 0;
  if (c > 0.9995) return unit(mix(a, b, t));
  if (c > -0.999) { double o = acos(c), s = sin(o); way = unit(add(mul(a, sin((1 - t) * o) / s), mul(b, sin(t * o) / s))); has = 1; if (round_ <= 0) return way; }
  m = unit(add(off(by, a), mul(off(vec(0.31, 0.2, 0.93), a), 0.05))); u = t < 0.5 ? arc(a, m, 2 * t, UP, 0) : arc(m, b, 2 * t - 1, UP, 0);
  return has ? unit_or(mix(way, u, round_), u) : u;
}
static sizes_t sizes(const fall_t *F) {
  sizes_t L;
  int k;
  L.hw = F->B[0].l / 2; L.sw = F->B[3].l / 2; L.b = side_of((F->B[1].l + F->B[2].l) / 2, L.hw); L.c = side_of((F->B[4].l + F->B[5].l) / 2, L.sw); L.head = side_of((F->B[6].l + F->B[7].l) / 2, L.sw);
  for (k = 0; k < 2; k++) { int o = 8 + 5 * k; L.leg[k].U = F->B[o].l; L.leg[k].W = F->B[o + 1].l; L.leg[k].foot = F->B[o + 2].l; L.leg[k].A = F->B[o + 3].l; L.leg[k].B = F->B[o + 4].l; }
  L.T = L.b + L.c;
  return L;
}
/* where the six points of the trunk are, from the middle of the hips and the two turns */
static void trunk(const sizes_t *L, v3 mid, v4 qh, v4 qc, v3 hd, v3 *X) {
  v3 hu = turn(qh, UP), hs = turn(qh, vec(0, 0, 1)), cu = turn(qc, UP), cs = turn(qc, vec(0, 0, 1)), be = mad(mid, hu, L->b), sm = mad(be, cu, L->c);
  X[0] = mad(mid, hs, L->hw); X[1] = mad(mid, hs, -L->hw); X[2] = be; X[3] = mad(sm, cs, L->sw); X[4] = mad(sm, cs, -L->sw); X[5] = mad(sm, hd, L->head);
}
static v3 bend_of(v3 a, v3 b, v3 c, v3 d) { v3 l = unit(sub(c, a)), o = off(sub(b, a), l); double s = len(o); return unit(add(mul(o, 1), mul(unit_or(off(d, l), UP), 0.10 * (1 - soft(0.02, 0.12, s))))); }
/* seen from its root, where each limb's end is and which way it bends; a straight one bends as people's do */
static void ways_in(key_t_ *k, const v3 *p, const v3 *pole, const int *has_pole) {
  v3 hf = turn(k->qh, vec(1, 0, 0)), cf = turn(k->qc, vec(1, 0, 0)), cu = turn(k->qc, UP);
  int i;
  for (i = 0; i < 2; i++) {
    k->d[i][0] = unit(sub(k->ha[i], p[SHO + i])); k->d[i][1] = bend_of(p[SHO + i], k->el[i], k->ha[i], sub(mul(cf, -0.5), mul(cu, 0.3)));
    k->d[i][2] = unit(sub(k->an[i], p[HIP + i])); k->d[i][3] = bend_of(p[HIP + i], k->kn[i], k->an[i], has_pole && has_pole[i] ? pole[i] : hf);
    k->far[i][0] = len(sub(k->ha[i], p[SHO + i])); k->far[i][1] = len(sub(k->an[i], p[HIP + i]));
  }
}
/* what a key is asked for: the hips and the two turns, and where hands and feet go (fix, knee: as it is) */
typedef struct { v3 mid, hu, hs, cu, cs, hd; struct { int fix; v3 at, el, pole; } hand[2]; struct { int has_knee; v3 at, knee, pole, dir; } foot[2]; } ask_t;
static key_t_ make_key(const sizes_t *L, const ask_t *o) {
  key_t_ k;
  v3 p[6], pole[2];
  int i, has[2];
  k.mid = o->mid; k.qh = q_of(o->hu, o->hs); k.qc = q_of(o->cu, o->cs); k.hd = unit(o->hd); trunk(L, k.mid, k.qh, k.qc, k.hd, p);
  for (i = 0; i < 2; i++) {
    if (o->hand[i].fix) { k.el[i] = o->hand[i].el; k.ha[i] = o->hand[i].at; } else k.el[i] = ik_mid(p[SHO + i], o->hand[i].at, L->leg[i].A, L->leg[i].B, o->hand[i].pole, &k.ha[i]);
    if (o->foot[i].has_knee) { k.kn[i] = o->foot[i].knee; k.an[i] = o->foot[i].at; } else k.kn[i] = ik_mid(p[HIP + i], o->foot[i].at, L->leg[i].U, L->leg[i].W, o->foot[i].pole, &k.an[i]);
    k.to[i] = mad(k.an[i], unit(o->foot[i].dir), L->leg[i].foot); has[i] = !o->foot[i].has_knee; pole[i] = o->foot[i].pole;
  }
  ways_in(&k, p, pole, has);
  return k;
}
static key_t_ key_now(const v3 *P) {
  ways_t fr = ways_of(P);
  key_t_ k;
  int i;
  k.mid = mix(P[0], P[1], 0.5); k.qh = q_of(fr.hu, fr.hs); k.qc = q_of(fr.cu, fr.cs); k.hd = unit(sub(P[HEAD], mix(P[3], P[4], 0.5)));
  for (i = 0; i < 2; i++) { k.el[i] = P[ELB + i]; k.ha[i] = P[HAND + i]; k.kn[i] = P[KNEE + i]; k.an[i] = P[ANK + i]; k.to[i] = P[TOE + i]; }
  ways_in(&k, P, 0, 0);
  return k;
}

/* ------------------------------------------------------------------------------------------ the plan */
#define B_(t) (1u << (t))
#define ARM_(k) (B_(T_HA + (k)) | B_(T_EL + (k)))
#define LEG_(k) (B_(T_KN + (k)) | B_(T_AN + (k)) | B_(T_TO + (k)))
#define MID_ B_(T_MID)
#define QH_ B_(T_QH)
#define QC_ B_(T_QC)
#define HD_ B_(T_HD)
static void move_to(rise_t *R, unsigned parts, double from, double till, int to, double lift) {
  int i;
  for (i = 0; i < N_TRACKS; i++) if (parts & B_(i) && R->nt[i] < 8) { move_t *m = &R->tr[i][R->nt[i]++]; m->from = from; m->till = till; m->to = to; m->lift = lift; }
}
static void pin(rise_t *R, int i, double from, double till) { if (R->n_pins < 10) { R->pins[R->n_pins].i = i; R->pins[R->n_pins].from = from; R->pins[R->n_pins].till = till; R->n_pins++; } }
static void set_down(rise_t *R, double t, int part, int i, double hard, double share) { if (R->n_ev < 8) { R->ev[R->n_ev].t = t; R->ev[R->n_ev].part = part; R->ev[R->n_ev].i = i; R->ev[R->n_ev].hard = hard; R->ev[R->n_ev].share = share; R->ev[R->n_ev].done = 0; R->n_ev++; } }
static v3 on(const env_t *env, v3 p, double h) { p.y = ter(env, p.x, p.z) + h; return p; }
/* a foot with its toes on the ground and its ankle so high; back: the way the rest of it points */
static v3 tip(double h, v3 back, double tr, double fl) { double y = clamp((h - tr) / fl, 0, 0.98); return add(mul(back, sqrt(1 - y * y)), mul(UP, -y)); }
typedef struct { v3 knee, at, dir; } kneel_t;
static void foot_as(ask_t *o, int i, const kneel_t *k) { o->foot[i].has_knee = 1; o->foot[i].knee = k->knee; o->foot[i].at = k->at; o->foot[i].dir = k->dir; }
static void foot_to(ask_t *o, int i, v3 at, v3 pole, v3 dir) { o->foot[i].has_knee = 0; o->foot[i].at = at; o->foot[i].pole = pole; o->foot[i].dir = dir; }
static void hand_to(ask_t *o, int i, v3 at, v3 pole) { o->hand[i].fix = 0; o->hand[i].at = at; o->hand[i].pole = pole; }
/* Each part of him has a row of moves. Moves of one part may lie over each other, and those of different parts do not begin
   together: the head goes first, the chest before the hips. */
static void plan(const cm_state *S, const cm_character *ch, const env_t *env, fall_t *F, const cm_rise_wish *o, rise_t *R) {
  const mass *P = F->P;
  double g = F->g, len_, roll, hA, cost_sit, cost_knees, arm, kr = 0.058 * g, hr = 0.032 * g, ar = fmax(0.08 * g, ch->leg[0].foot.ah), ex = ar - 0.08 * g, tr = 0.03 * g, U, W, fl, T, sf;
  v3 X[N0], M0, S0, lo, a, ra, down, fw, rt, flat;
  ways_t fr = frames(F);
  sizes_t L = sizes(F);
  int way = o->way, i, f, e;
  ask_t k;
  memset(R, 0, sizeof *R); memset(&k, 0, sizeof k);
  for (i = 0; i < N0; i++) X[i] = P[i].p;
  M0 = mix(X[0], X[1], 0.5); S0 = mix(X[3], X[4], 0.5); lo = sub(S0, M0); lo.y = 0; len_ = len(lo);
  if (len_ < 0.12 * g) { lo = vec(fr.cu.x, 0, fr.cu.z); if (len(lo) < 0.2) lo = mul(vec(fr.cf.x, 0, fr.cf.z), fr.cu.y > 0 ? 1 : -1); }
  a = unit(lo);
  /* how he lies: 0 on his front, half a turn on his back, plus with his chest to the right as seen along him */
  ra = vec(-a.z, 0, a.x); down = mul(add(fr.cf, fr.hf), 0.5); roll = atan2(dot(down, ra), -down.y); hA = atan2(a.z, a.x);
  cost_sit = fmax(0, 1.9 - fabs(roll)) * 1.4 + (o->has_to ? 0.70 * fabs(wrap(o->to - hA - V3_PI)) : 0); cost_knees = fmax(0, fabs(roll) - 1.1) * 0.75 + (o->has_to ? 0.70 * fabs(wrap(o->to - hA)) : 0);
  if (way != CM_WAY_SIT && way != CM_WAY_KNEES) way = fabs(roll) > 1.25 && cost_sit <= cost_knees ? CM_WAY_SIT : CM_WAY_KNEES;
  R->way = way; R->L = L; R->o = *o; R->pace = 1.12 / (clamp(o->pace != 0 ? o->pace : 1, 0.2, 2.5) * (S->seed ? 1 + 0.10 * S->habit[CM_HABIT_ARM] : 1));
  for (i = 0; i < N0; i++) R->lay[i] = X[i];
  R->K[K_NOW] = key_now(X);
  arm = 0.5 * (L.leg[0].A + L.leg[0].B + L.leg[1].A + L.leg[1].B); U = L.leg[0].U; W = L.leg[0].W; fl = L.leg[0].foot; T = L.T;

  if (way == CM_WAY_KNEES) {
    double shift = 0.105 * g * roll, big = fabs(roll), tA = 0.22, tB = tA + 0.34 + 0.24 * big, wide = 0.13 * g, sy, ky, hy, up, t2, t3, t4, t5;
    v3 M1, Sm, hand[2], hm, d4, S2, M2, ankF, M3, d5, S3, kF, M4, d6, kF4, toeE, dirE, back;
    kneel_t kn[2];
    fw = a; rt = ra; flat = unit(add(mul(fw, sqrt(1 - 0.0625)), mul(UP, -(ar - tr) / fl))); M1 = on(env, mad(M0, rt, shift), 0.115 * g);
    /* the foot that goes forward: the one of the hip that is freer, otherwise as he is used to */
    f = big > 0.35 ? (roll > 0 ? 1 : 0) : S->seed ? (int)(S->seed & 1) : 0; e = 1 - f; sf = f ? -1 : 1;
    Sm = mad(M1, fw, T);
    for (i = 0; i < 2; i++) { double s = i ? -1 : 1; hand[i] = on(env, add(mad(Sm, fw, -0.09 * g), mul(rt, s * (L.sw + wide))), hr); }
    if (big > 1.3) {      /* over his side first: the free arm and the free knee go across and pull the rest after them */
      double sd = roll > 0 ? 1 : -1, r1 = sd * fmax(0.95, big * 0.42);
      int top = sd > 0 ? 1 : 0, bot = 1 - top;
      v3 ms = on(env, mad(M0, rt, 0.105 * g * (roll - r1)), 0.135 * g), smS = mad(ms, fw, T);
      k.mid = ms; k.hu = fw; k.hs = turned(rt, fw, -r1); k.cu = fw; k.cs = turned(rt, fw, -r1 * 0.8); k.hd = unit(add(fw, mul(UP, 0.18)));
      hand_to(&k, top, on(env, add(mad(smS, fw, 0.02 * g), mul(rt, sd * 0.36 * g)), hr), add(UP, mul(fw, -0.4))); hand_to(&k, bot, on(env, add(mad(smS, fw, 0.10 * g), mul(rt, sd * 0.30 * g)), hr), add(mul(fw, 0.3), mul(UP, -0.2)));
      foot_to(&k, top, on(env, add(mad(ms, fw, -0.40 * g), mul(rt, sd * 0.10 * g)), 0.09 * g + ex), add(mul(rt, sd), mul(fw, 0.8)), unit(add(mul(fw, -0.6), mul(rt, sd * 0.7))));
      foot_to(&k, bot, on(env, add(mad(ms, fw, -0.80 * g), mul(rt, -sd * 0.02 * g)), 0.07 * g + ex), mul(rt, sd), unit(add(mul(fw, -0.6), mul(rt, sd * 0.7))));
      R->K[K_SIDE] = make_key(&L, &k);
      move_to(R, HD_, 0, tA + 0.30, K_SIDE, 0); move_to(R, ARM_(top), 0.02, 0.62, K_SIDE, 0.10 * g); move_to(R, ARM_(bot), 0.10, 0.70, K_SIDE, 0.02); move_to(R, QC_, 0.08, 0.80, K_SIDE, 0); move_to(R, LEG_(top), 0.06, 0.78, K_SIDE, 0.06 * g);
      move_to(R, LEG_(bot), 0.10, 0.85, K_SIDE, 0); move_to(R, QH_ | MID_, 0.16, 0.86, K_SIDE, 0); tB = 1.12; tA = 0.62; set_down(R, 0.62, CM_PART_HAND, HAND + top, 0.5, 0.05);
    } else {
      k.mid = M0; k.hu = fr.hu; k.hs = fr.hs; k.cu = fr.cu; k.cs = fr.cs; k.hd = unit(add(add(mul(fr.cu, 0.8), mul(UP, 0.5)), mul(fr.cf, -0.1)));
      for (i = 0; i < 2; i++) { k.hand[i].fix = 1; k.hand[i].at = R->K[K_NOW].ha[i]; k.hand[i].el = R->K[K_NOW].el[i]; k.foot[i].has_knee = 1; k.foot[i].knee = R->K[K_NOW].kn[i]; k.foot[i].at = R->K[K_NOW].an[i]; k.foot[i].dir = UP; }
      R->K[K_LOOK] = make_key(&L, &k); move_to(R, HD_, 0, 0.34, K_LOOK, 0);
    }
    k.mid = M1; k.hu = add(fw, mul(UP, 0.02)); k.hs = rt; k.cu = add(fw, mul(UP, 0.10)); k.cs = rt; k.hd = unit(add(fw, mul(UP, 0.55)));
    for (i = 0; i < 2; i++) {
      double s = i ? -1 : 1;
      hand_to(&k, i, hand[i], add(add(mul(UP, 0.8), mul(fw, -0.7)), mul(rt, s * 0.45)));
      foot_to(&k, i, on(env, add(mad(M1, fw, -(U + W) * 0.96), mul(rt, s * 0.12 * g)), 0.09 * g + ex), add(mul(rt, s), mul(UP, -0.3)), tip(0.09 * g + ex, mul(fw, -1), tr, fl));
    }
    R->K[K_FLAT] = make_key(&L, &k);
    /* hands and knees */
    hm = mix(hand[0], hand[1], 0.5); sy = sqrt(pow(0.975 * arm, 2) - wide * wide) + hm.y; S2 = mad(hm, fw, -T); ky = ter(env, S2.x, S2.z) + kr; hy = ky + 0.985 * U; up = clamp((sy - hy) / T, -0.35, 0.5); d4 = unit(add(mul(fw, sqrt(1 - up * up)), mul(UP, up)));
    S2 = mad(hm, fw, -0.03 * g); S2.y = sy; M2 = mad(S2, d4, -T);
    for (i = 0; i < 2; i++) {
      double s = i ? -1 : 1, back_ = (i == e ? -0.02 : -0.05) * g, h;
      v3 n = on(env, add(mad(M2, fw, back_), mul(rt, s * (L.hw + 0.02 * g))), kr), dk = unit(add(mul(UP, -0.90), mul(fw, -0.43)));
      h = tr - fl * dk.y; kn[i].knee = n; kn[i].at = on(env, mad(n, fw, -sqrt(fmax(W * W - (h - kr) * (h - kr), 0.01))), h); kn[i].dir = dk;
    }
    k.mid = M2; k.hu = add(d4, mul(UP, -0.04)); k.hs = rt; k.cu = add(d4, mul(UP, 0.06)); k.cs = rt; k.hd = unit(add(fw, mul(UP, 0.75)));
    for (i = 0; i < 2; i++) { hand_to(&k, i, hand[i], add(mul(fw, -1), mul(rt, (i ? -1 : 1) * 0.5))); foot_as(&k, i, &kn[i]); }
    R->K[K_FOUR] = make_key(&L, &k);
    /* one foot forward, the other knee stays; the back comes up, a hand goes to the knee */
    ankF = on(env, add(mad(kn[e].knee, fw, 0.47 * g), mul(rt, sf * (2 * L.hw + 0.05 * g))), ar); M3 = mad(kn[e].knee, fw, 0.035 * g); M3 = add(M3, mul(rt, sf * (L.hw + 0.02 * g))); M3.y = kn[e].knee.y + 0.98 * U;
    d5 = unit(add(mul(fw, 0.50), mul(UP, 0.86))); S3 = mad(M3, d5, T); kF = ik_mid(mad(M3, rt, sf * L.hw), ankF, U, W, add(fw, UP), 0);
    hand_to(&k, f, add(add(kF, mul(UP, 0.075 * g)), mul(fw, -0.04 * g)), add(mul(rt, sf), mul(fw, -0.5))); hand_to(&k, e, add(add(mad(S3, UP, -0.50 * g), mul(fw, 0.16 * g)), mul(rt, -sf * (L.sw + 0.05 * g))), add(mul(fw, -1), mul(rt, -sf * 0.3)));
    foot_as(&k, e, &kn[e]); foot_to(&k, f, ankF, add(fw, mul(UP, 0.6)), flat);
    k.mid = M3; k.hu = add(d5, mul(UP, 0.35)); k.hs = rt; k.cu = d5; k.cs = turned(rt, UP, sf * 0.10); k.hd = unit(add(UP, mul(fw, 0.12))); R->K[K_HALF] = make_key(&L, &k);
    /* over the front foot */
    M4 = mad(ankF, fw, -0.17 * g); M4 = add(M4, mul(rt, -sf * (L.hw * 0.9))); M4.y = ter(env, ankF.x, ankF.z) + 0.66 * g; d6 = unit(add(mul(fw, 0.62), mul(UP, 0.80))); kF4 = ik_mid(mad(M4, rt, sf * L.hw), ankF, U, W, add(fw, UP), 0);
    toeE = mad(kn[e].at, unit(kn[e].dir), fl); dirE = unit(add(mul(UP, -0.97), mul(fw, -0.25))); back = mad(toeE, dirE, -fl);
    hand_to(&k, f, add(add(kF4, mul(UP, 0.075 * g)), mul(fw, -0.05 * g)), add(mul(rt, sf), mul(fw, -0.6))); hand_to(&k, e, add(add(mad(mad(M4, d6, T), UP, -0.50 * g), mul(fw, 0.14 * g)), mul(rt, -sf * (L.sw + 0.05 * g))), add(mul(fw, -1), mul(rt, -sf * 0.3)));
    foot_to(&k, e, back, add(fw, mul(UP, -0.2)), dirE);
    k.mid = M4; k.hu = add(d6, mul(UP, 0.3)); k.hs = rt; k.cu = d6; k.cs = rt; k.hd = unit(add(UP, mul(fw, 0.18))); R->K[K_OVER] = make_key(&L, &k);
    /* when */
    t2 = tB + 0.62; t3 = t2 + 0.74; t4 = t3 + 0.42; t5 = t4 + 0.62;
    move_to(R, ARM_(0), tA - 0.10, tB - 0.06, K_FLAT, 0.05 * g); move_to(R, ARM_(1), tA - 0.02, tB + 0.02, K_FLAT, 0.05 * g); move_to(R, QC_ | HD_, tA - 0.06, tB + 0.10, K_FLAT, 0); move_to(R, QH_ | MID_, tA, tB + 0.14, K_FLAT, 0); move_to(R, LEG_(0) | LEG_(1), tA, tB + 0.16, K_FLAT, 0);
    move_to(R, QC_, tB - 0.04, t2 - 0.06, K_FOUR, 0); move_to(R, HD_, tB, t2, K_FOUR, 0); move_to(R, MID_ | QH_, tB + 0.04, t2, K_FOUR, 0); move_to(R, ARM_(0) | ARM_(1), tB, t2, K_FOUR, 0); move_to(R, LEG_(e), tB - 0.02, t2 - 0.12, K_FOUR, 0.012); move_to(R, LEG_(f), tB + 0.10, t2 + 0.02, K_FOUR, 0.012);
    move_to(R, LEG_(f), t2 + 0.02, t3 - 0.12, K_HALF, 0.075 * g); move_to(R, ARM_(f), t2 - 0.02, t3 + 0.02, K_HALF, 0.05 * g); move_to(R, ARM_(e), t2 + 0.22, t3 + 0.10, K_HALF, 0); move_to(R, MID_, t2 - 0.04, t3 - 0.04, K_HALF, 0); move_to(R, QH_, t2, t3, K_HALF, 0); move_to(R, QC_, t2 + 0.10, t3 + 0.04, K_HALF, 0);
    move_to(R, HD_, t2, t3, K_HALF, 0); move_to(R, LEG_(e), t2, t3, K_HALF, 0);
    move_to(R, MID_ | QH_ | QC_ | HD_ | ARM_(0) | ARM_(1), t3 - 0.08, t4 + 0.10, K_OVER, 0); move_to(R, LEG_(f), t3 - 0.06, t4, K_OVER, 0); move_to(R, LEG_(e), t3 + 0.06, t4 + 0.06, K_OVER, 0);
    move_to(R, MID_, t4 - 0.10, t5, K_END, 0); move_to(R, QH_ | QC_, t4 - 0.04, t5 + 0.06, K_END, 0); move_to(R, HD_, t4 - 0.10, t5, K_END, 0); move_to(R, ARM_(f), t4 + 0.06, t5 + 0.12, K_END, 0); move_to(R, ARM_(e), t4 - 0.06, t5 + 0.06, K_END, 0); move_to(R, LEG_(f), t4 - 0.10, t5, K_END, 0);
    move_to(R, B_(T_AN + e) | B_(T_TO + e), t4 + 0.02, t5 + 0.02, K_END, 0.045 * g); move_to(R, B_(T_KN + e), t4 + 0.02, t5 + 0.02, K_END, 0);
    pin(R, HAND, tB - 0.06, t2 - 0.02 + (f == 0 ? 0 : 0.24)); pin(R, HAND + 1, tB + 0.02, t2 - 0.02 + (f == 1 ? 0 : 0.24)); pin(R, KNEE + e, t2 - 0.12, t3 + 0.04); pin(R, KNEE + f, t2, t2 + 0.04); pin(R, ANK + f, t3 - 0.12, 99); pin(R, ANK + e, t2 - 0.12, t3 - 0.04); pin(R, TOE + e, t2, t4 + 0.02);
    set_down(R, tB - 0.06, CM_PART_HAND, HAND, 0.45, 0.06); set_down(R, tB + 0.02, CM_PART_HAND, HAND + 1, 0.4, 0.06); set_down(R, t2 - 0.12, CM_PART_KNEE, KNEE + e, 0.35, 0.12); set_down(R, t2, CM_PART_KNEE, KNEE + f, 0.3, 0.12); set_down(R, t3 - 0.12, CM_PART_FOOT, ANK + f, 0.6, 0.15); set_down(R, t5, CM_PART_FOOT, ANK + e, 0.5, 0.12);
    R->end = t5 + 0.14; R->go = t5 - 0.12; R->f = f; R->at = ankF; R->fw = fw;
  } else {
    double lean, sD, late, q0, u1, u2, u3, u4, el, tw;
    int dS, n;
    v3 Mb, prop, fa[2], M6, d7, sm3, toeS, dirS, heel, hu6;
    fw = mul(a, -1); rt = vec(-fw.z, 0, fw.x); flat = unit(add(mul(fw, sqrt(1 - 0.0625)), mul(UP, -(ar - tr) / fl))); lean = dot(fr.cf, rt);
    dS = fabs(lean) > 0.15 ? (lean > 0 ? 0 : 1) : S->seed ? (int)((S->seed >> 1) & 1) : 0;      /* the arm he pushes with: on the side he lies on */
    f = 1 - dS; e = dS; sf = f ? -1 : 1; sD = -sf; Mb = on(env, M0, 0.115 * g); late = 0.16 * fmax(0, 2.4 - fabs(roll));
    prop = on(env, add(mad(Mb, fw, -0.20 * g), mul(rt, sD * (L.sw + 0.13 * g))), hr);
    fa[f] = on(env, add(mad(Mb, fw, 0.44 * g), mul(rt, sf * 0.10 * g)), ar); fa[e] = on(env, add(mad(Mb, fw, 0.335 * g), mul(rt, -sf * 0.10 * g)), ar);
    for (n = 0; n < 2; n++) {      /* on one arm, then sitting */
      v3 cu, sm, so;
      el = n ? 1.18 : 0.66; tw = n ? 0.30 : 0.42;
      k.mid = Mb; k.hu = add(mul(fw, -cos(el - 0.12)), mul(UP, sin(el - 0.12))); k.cu = cu = add(mul(fw, -cos(el + 0.10)), mul(UP, sin(el + 0.10))); k.hs = turned(rt, UP, -sD * tw * 0.25); k.cs = unit(off(turned(rt, unit(cu), -sD * tw), unit(cu)));
      sm = mad(mad(Mb, unit(k.hu), L.b), unit(cu), L.c); so = add(sm, mul(k.cs, sf * L.sw));
      hand_to(&k, dS, prop, add(mul(fw, -1), mul(rt, sD * 0.5))); hand_to(&k, f, add(add(so, mul(fw, 0.40 * g)), mul(UP, (n ? -0.04 : 0.02) * g)), add(mul(UP, -1), mul(rt, sf * 0.6)));
      for (i = 0; i < 2; i++) foot_to(&k, i, fa[i], add(UP, mul(fw, 0.6)), flat);
      k.hd = unit(add(add(unit(cu), mul(fw, n ? 0.35 : 0.55)), mul(UP, n ? 0.3 : 0.35))); R->K[n ? K_SAT : K_PROP] = make_key(&L, &k);
    }
    /* off the ground and over the feet */
    M6 = mad(mix(fa[0], fa[1], 0.5), fw, -0.19 * g); M6.y = ter(env, M6.x, M6.z) + 0.36 * g; d7 = unit(add(mul(fw, 0.72), mul(UP, 0.70))); hu6 = unit(add(mul(fw, 0.45), mul(UP, 0.9)));
    k.mid = M6; k.hu = hu6; k.hs = turned(rt, UP, -sD * 0.05); k.cu = d7; k.cs = turned(rt, UP, -sD * 0.10); k.hd = unit(add(UP, mul(fw, 0.35)));
    sm3 = mad(mad(M6, hu6, L.b), d7, L.c); toeS = mad(fa[e], flat, fl); dirS = unit(tip(0.13 * g + ex, fw, tr, fl)); heel = mad(toeS, dirS, -fl);
    hand_to(&k, f, add(add(sm3, mul(fw, 0.34 * g)), add(mul(UP, -0.26 * g), mul(rt, sf * 0.16 * g))), add(mul(UP, -1), mul(rt, sf * 0.7))); hand_to(&k, dS, add(add(sm3, mul(fw, 0.02 * g)), add(mul(UP, -0.46 * g), mul(rt, sD * 0.30 * g))), add(mul(fw, -1), mul(rt, sD * 0.5)));
    foot_to(&k, e, heel, add(fw, mul(UP, 0.3)), dirS); R->K[K_SQUAT] = make_key(&L, &k);
    q0 = 0.14; (void)q0; u1 = 0.74 + late; u2 = u1 + 0.46; u3 = u2 + 0.50; u4 = u3 + 0.74;
    move_to(R, HD_, 0, 0.42 + late, K_PROP, 0); move_to(R, ARM_(dS), 0.04, 0.46 + late, K_PROP, 0.05 * g); move_to(R, ARM_(f), 0.10, 0.62 + late, K_PROP, 0.08 * g); move_to(R, QC_, 0.12, u1, K_PROP, 0); move_to(R, QH_ | MID_, 0.22, u1 + 0.06, K_PROP, 0); move_to(R, LEG_(e), 0.06, 0.62 + late, K_PROP, 0.03 * g); move_to(R, LEG_(f), 0.22, 0.80 + late, K_PROP, 0.04 * g);
    move_to(R, QC_ | HD_, u1 - 0.10, u2 + 0.02, K_SAT, 0); move_to(R, QH_ | MID_, u1 - 0.06, u2 + 0.04, K_SAT, 0); move_to(R, ARM_(0) | ARM_(1) | LEG_(0) | LEG_(1), u1 - 0.08, u2, K_SAT, 0);
    move_to(R, QC_ | HD_, u2 - 0.12, u3 - 0.04, K_SQUAT, 0); move_to(R, QH_ | MID_, u2 - 0.04, u3, K_SQUAT, 0); move_to(R, ARM_(f), u2 - 0.14, u3 - 0.06, K_SQUAT, 0); move_to(R, ARM_(dS), u2 - 0.02, u3 + 0.06, K_SQUAT, 0.02 * g); move_to(R, LEG_(0) | LEG_(1), u2 - 0.02, u3, K_SQUAT, 0);
    move_to(R, MID_, u3 - 0.14, u4, K_END, 0); move_to(R, QH_ | QC_, u3 - 0.02, u4 + 0.08, K_END, 0); move_to(R, HD_, u3 - 0.10, u4, K_END, 0); move_to(R, ARM_(0), u3 - 0.02, u4 + 0.14, K_END, 0); move_to(R, ARM_(1), u3 + 0.02, u4 + 0.18, K_END, 0); move_to(R, LEG_(f), u3 - 0.12, u4, K_END, 0);
    move_to(R, B_(T_AN + e) | B_(T_TO + e), u4 - 0.34, u4 + 0.06, K_END, 0.035 * g); move_to(R, B_(T_KN + e), u3, u4 + 0.06, K_END, 0);
    pin(R, HAND + dS, 0.46 + late, u2 + 0.02); pin(R, ANK + e, 0.62 + late, u2 - 0.10); pin(R, ANK + f, 0.80 + late, 99); pin(R, TOE + e, 0.7 + late, u4 - 0.34);
    set_down(R, 0.46 + late, CM_PART_HAND, HAND + dS, 0.45, 0.06); set_down(R, 0.62 + late, CM_PART_FOOT, ANK + e, 0.35, 0.06); set_down(R, 0.80 + late, CM_PART_FOOT, ANK + f, 0.35, 0.06); set_down(R, u4 + 0.06, CM_PART_FOOT, ANK + e, 0.45, 0.12);
    R->end = u4 + 0.20; R->go = u4 - 0.10; R->f = f; R->at = fa[f]; R->fw = fw;
  }
  R->h = atan2(R->fw.z, R->fw.x);
}

/* ------------------------------------------------------------------------------------------ another of him, to go on by itself; and back into the first */
static void another(const cm_state *S, cm_state *w) { *w = *S; w->n_events = 0; memset(&w->last, 0, sizeof w->last); w->has_last = 0; w->falls = 0; w->wings = 0; w->eased = 0; }
static void become(cm_state *S, const cm_state *w) {
  static const int keep = CM_MAX_EVENTS;
  cm_event ev[CM_MAX_EVENTS];
  int n = S->n_events < keep ? S->n_events : keep, nt = S->n_things;
  double t = S->t;
  struct cm_falls *F = S->falls;
  struct cm_wings *W = S->wings;
  const cm_thing *things = S->things;
  cm_terrain_fn fr = S->friction;
  void *fu = S->friction_user;
  memcpy(ev, S->events, n * sizeof *ev);
  *S = *w; memcpy(S->events, ev, n * sizeof *ev); S->n_events = n; S->t = t; S->falls = F; S->wings = W; S->things = things; S->n_things = nt; S->friction = fr; S->friction_user = fu;
}
static void step_other(cm_state *w, const cm_character *ch, const cm_input *in, const cm_style *st, const env_t *env, double dt) {
  cm_pose p;
  w->things = env->things; w->n_things = env->n_things; w->friction = env->friction; w->friction_user = env->friction_user;
  cm_step(w, ch, in, st, env->fn, env->user, dt, &p);
}
static cm_input calm(const cm_input *inp, const rise_t *R) {
  cm_input o;
  memset(&o, 0, sizeof o); o.kit = inp->kit; o.armed = inp->armed; o.has_look = inp->has_look; memcpy(o.look, inp->look, sizeof o.look);
  if (R->bare) o.armed = 0;
  return o;
}
/* his own standing, which the end of it goes over into */
static void make_double(const cm_state *S, const cm_character *ch, const env_t *env, fall_t *F, const cm_input *inp, const cm_style *st) {
  cm_state *w = &F->two;
  rise_t *R = &F->R;
  cm_input one = calm(inp, R);
  int i;
  another(S, w); w->act = CM_ACT_NONE; w->carry = 0; w->has_item = 0; w->crouch = 0; w->jump.stage = CM_JUMP_NONE;
  if (R->bare) { w->armed.x = 0; w->armed.v = 0; }
  cm_place(w, ch, env->fn, env->user, R->at.x, R->at.z, R->h);
  for (i = 0; i < 24; i++) step_other(w, ch, &one, st, env, 1.0 / 60);
  cm_place(w, ch, env->fn, env->user, w->px + (R->at.x - w->last.base.leg[R->f].ankle[0]), w->pz + (R->at.z - w->last.base.leg[R->f].ankle[2]), R->h);
  for (i = 0; i < 24; i++) step_other(w, ch, &one, st, env, 1.0 / 60);
  w->n_events = 0; w->t = S->t;
}
static int rise_up(cm_state *S, const cm_character *ch, const env_t *env0, const cm_rise_wish *o) {
  fall_t *F = S->falls;
  env_t base = *env0, env = over_env(&base);
  cm_event e;
  cm_input was;
  if (!F || S->mode != CM_MODE_FALL || !F->on || (!F->met && F->t < 1.2)) return 0;
  memset(&was, 0, sizeof was); if (F->has_asked) was = F->asked;
  plan(S, ch, &env, F, o, &F->R); F->R.bare = F->n_rods > 0; F->R.st = F->has_asked ? F->asked_st : CM_STYLE;
  make_double(S, ch, &env, F, &was, &F->R.st); F->asleep = 0; F->push.on = 0;
  S->mode = CM_MODE_RISE; e = blank(CM_EV_RISE); e.way = F->R.way; put(e.pos, V(S->last.base.root)); cm_event_push(S, &e);
  return F->R.way;
}
int cm_get_up(cm_state *S, const cm_character *ch, const cm_rise_wish *wish, cm_terrain_fn terrain, void *user) {
  env_t env = env_of(S, terrain, user);
  cm_rise_wish w;
  memset(&w, 0, sizeof w); if (wish) w = *wish;
  return rise_up(S, ch, &env, &w);
}

/* ------------------------------------------------------------------------------------------ one step of it */
static const v3 *key_v3(const key_t_ *k, int t) {
  switch (t) {
    case T_MID: return &k->mid; case T_HD: return &k->hd; case T_EL: case T_EL + 1: return &k->el[t - T_EL]; case T_HA: case T_HA + 1: return &k->ha[t - T_HA];
    case T_KN: case T_KN + 1: return &k->kn[t - T_KN]; case T_AN: case T_AN + 1: return &k->an[t - T_AN]; default: return &k->to[t - T_TO];
  }
}
static v3 track(const rise_t *R, int n) {
  v3 v = *key_v3(&R->K[K_NOW], n);
  double a = 0;
  int i;
  for (i = 0; i < R->nt[n]; i++) { const move_t *m = &R->tr[n][i]; double w = smooth5(m->from, m->till, R->t); if (w <= 0) continue; v = mix(v, *key_v3(&R->K[m->to], n), w); if (m->lift != 0) a += m->lift * 16 * w * w * (1 - w) * (1 - w); }
  if (a != 0) v.y += a;
  return v;
}
static v4 track_turn(const rise_t *R, int n) {
  v4 v = n == T_QH ? R->K[K_NOW].qh : R->K[K_NOW].qc;
  int i;
  for (i = 0; i < R->nt[n]; i++) { const move_t *m = &R->tr[n][i]; double w = smooth5(m->from, m->till, R->t); if (w > 0) v = slerp(v, n == T_QH ? R->K[m->to].qh : R->K[m->to].qc, w); }
  return v;
}
/* A hand or a foot goes from place to place in a line. Where that line would take it through its own shoulder or hip, it goes round. */
static v3 track_end(const rise_t *R, const fall_t *F, const env_t *env, v4 qc, v3 a, int k, int n, int dir, double far) {
  const key_t_ *from = &R->K[K_NOW];
  v3 v = *key_v3(from, n + k), by = turn(qc, vec(0, 0, k ? -1 : 1));
  double lift = 0;
  int i, lg = dir / 2;
  for (i = 0; i < R->nt[n + k]; i++) {
    const move_t *m = &R->tr[n + k][i];
    const key_t_ *to = &R->K[m->to];
    double w = smooth5(m->from, m->till, R->t), near;
    v3 r0, r1, l, line, goal = *key_v3(to, n + k);
    if (w <= 0) { from = to; continue; }
    r0 = mul(from->d[k][dir], from->far[k][lg]); r1 = mul(to->d[k][dir], to->far[k][lg]); l = sub(r1, r0); near = len(mad(r0, l, clamp(-dot(r0, l) / fmax(dot(l, l), 1e-6), 0, 1)));
    near = (1 - soft(0.22, 0.45, near / far)) * (1 - soft(0.75, 0.95, near / fmax(fmin(len(r0), len(r1)), 1e-6)));
    line = mix(v, goal, w);
    if (near > 0) { v3 o = sub(v, a), bow = mad(a, arc(unit(o), to->d[k][dir], w, by, 1 - soft(0.20, 0.45, (a.y - ter(env, a.x, a.z)) / F->g)), lerp(len(o), to->far[k][lg], w)); line = mix(line, mix(bow, goal, soft(0.55, 1, w)), near); }
    v = line; if (m->lift != 0) lift += m->lift * 16 * w * w * (1 - w) * (1 - w);
    from = to;
  }
  v.y += lift;
  return v;
}
static void apart_w(v3 *X, const double *w, int a, int b, double L, int only) {
  v3 A = X[a], B = X[b];
  double x = B.x - A.x, y = B.y - A.y, z = B.z - A.z, l = sqrt(x * x + y * y + z * z), k;
  if (l < 1e-9 || (only && l >= L)) return;
  k = (l - L) / (l * (w[a] + w[b])); X[a] = vec(A.x + x * k * w[a], A.y + y * k * w[a], A.z + z * k * w[a]); X[b] = vec(B.x - x * k * w[b], B.y - y * k * w[b], B.z - z * k * w[b]);
}
/* from this pose into the core's own */
static void over_into(const cm_pose *a, const cm_pose *b, double w, const sizes_t *L, cm_pose *o) {
  v3 uW = unit(V(b->u)), hs = unit(sub(V(b->base.leg[0].hip), V(b->base.leg[1].hip))), hu = unit(off(unit(add(mul(UP, 0.65), mul(uW, 0.35))), hs)), cu = unit(sub(mul(uW, 1.25), mul(hu, 0.25)));
  int i;
  cm_blend_pose(a, b, w, o);
  o->has_ways = 1; put(o->hu, unit(mix(V(a->hu), hu, w))); put(o->cu, unit(mix(V(a->cu), cu, w)));
  unit_in(o->u); unit_in(o->gaze); unit_in(o->hside); unit_in(o->f); unit_in(o->side); unit_in(o->look);
  o->down = 1; o->rising = w; o->has_grenade = 1; o->has_across = 1; o->n_props = a->n_props;
  for (i = 0; i < a->n_props; i++) o->prop[i] = a->prop[i];
  for (i = 0; i < 2; i++) { memcpy(o->across[i], a->across[i], sizeof o->across[i]); o->press[i] = a->press[i]; memcpy(o->press_way[i], a->press_way[i], sizeof o->press_way[i]); }
  bones(o, L);
}
static void hide_lost(cm_state *S);
static void rise_finish(cm_state *S, fall_t *F) {
  int i, n = F->n_rods, leave = F->R.o.leave;
  cm_event e = blank(CM_EV_UP);
  cm_prop_pose w[2];
  for (i = 0; i < n; i++) prop_now(&F->rods[i], &w[i]);
  become(S, &F->two); F->on = 0; S->mode = CM_MODE_GROUND;
  if (n) {
    F->n_lost = n; for (i = 0; i < n; i++) { F->lost[i].w = w[i]; F->lost[i].hand = i % 2; F->lost[i].got = 0; }
    memset(&F->fetch, 0, sizeof F->fetch); F->fetch.on = !leave; F->fetch.st = F->R.st; hide_lost(S);
  }
  cm_event_push(S, &e);
}
static double angle_on(v3 v, v3 e1, v3 e2) { return atan2(dot(v, e2), dot(v, e1)); }
static void rise_step(cm_state *S, const cm_character *ch, const cm_input *inp0, const cm_style *st, const env_t *env0, double dt) {
  fall_t *F = S->falls;
  rise_t *R = &F->R;
  mass *P = F->P;
  const sizes_t *L = &R->L;
  cm_state *two = &F->two;
  env_t base = *env0, env = over_env(&base);
  cm_input inp = *inp0, still;
  double t, held[N0], w[N0], rest, full;
  v3 X[N0], E[N0], mid, hd;
  v4 qh, qc;
  cm_pose p;
  int i, j, k, m, going;
  S->t += dt; R->t += dt / R->pace; R->v = 1 / R->pace; t = R->t; going = t > R->go;
  if (R->bare) { inp.armed = 0; if (cm_kit_civil(inp.kit)) inp.kit = CM_KIT_HANDS; }
  still = calm(&inp, R); step_other(two, ch, going ? &inp : &still, st, &env, dt);
  if (going) for (i = 0; i < two->n_events; i++) cm_event_push(S, &two->events[i]);
  two->n_events = 0;
  points_of(&two->last, E); R->K[K_END] = key_now(E);
  /* every part on its way */
  mid = track(R, T_MID); qh = track_turn(R, T_QH); qc = track_turn(R, T_QC); hd = unit(track(R, T_HD)); trunk(L, mid, qh, qc, hd, X);
  for (k = 0; k < 2; k++) { X[ELB + k] = track(R, T_EL + k); X[HAND + k] = track(R, T_HA + k); X[KNEE + k] = track(R, T_KN + k); X[ANK + k] = track(R, T_AN + k); X[TOE + k] = track(R, T_TO + k); }
  for (k = 0; k < 2; k++) {
    v3 b0;
    X[HAND + k] = track_end(R, F, &env, qc, X[SHO + k], k, T_HA, 0, L->leg[k].A + L->leg[k].B); b0 = X[ANK + k];
    X[ANK + k] = track_end(R, F, &env, qc, X[HIP + k], k, T_AN, 2, L->leg[k].U + L->leg[k].W); X[TOE + k] = add(X[TOE + k], sub(X[ANK + k], b0));
  }
  for (i = 0; i < N0; i++) held[i] = 0;
  for (i = 0; i < R->n_pins; i++) { int q = R->pins[i].i; held[q] = fmax(held[q], fmin(soft(R->pins[i].from - 0.10, R->pins[i].from, t), 1 - soft(R->pins[i].till, R->pins[i].till + 0.10, t))); }
  /* where a limb bends to between two keys */
  for (k = 0; k < 2; k++) for (m = 0; m < 2; m++) {
    int m0 = m ? HIP : SHO, m1 = m ? KNEE : ELB, m2 = m ? ANK : HAND, tn = (m ? T_KN : T_EL) + k, dn = m ? 3 : 1, id = 2 * m + k;
    double l1 = m ? L->leg[k].U : L->leg[k].A, l2 = m ? L->leg[k].W : L->leg[k].B, wb, nw, by, floor_;
    v3 a = X[m0 + k], b = X[m1 + k], c = X[m2 + k], l, o, rd = R->K[K_NOW].d[k][dn], bw = turn(qc, vec(0, 0, k ? -1 : 1)), want, was, old, j0;
    /* the bend follows with a little delay, so that no knee and no elbow ever snaps over */
    wb = 1 - soft(0.45, 0.85, fmin(len(sub(b, a)) / l1, len(sub(c, b)) / l2)); l = unit_or(sub(c, a), mul(UP, -1)); o = off(sub(b, a), l);
    for (i = 0; i < R->nt[tn]; i++) { const move_t *q = &R->tr[tn][i]; double ww = smooth5(q->from, q->till, t); if (ww > 0) rd = arc(rd, R->K[q->to].d[k][dn], ww, bw, 0); }
    want = add(mul(o, (1 - wb) / 0.12), mul(off(rd, l), wb)); was = R->has_bend[id] ? R->bend[id] : R->K[K_NOW].d[k][dn]; nw = clamp(len(want), 0, 1);
    was = unit_or(off(was, l), unit(want)); old = was; by = nw * (1 - exp(-dt / R->pace / 0.07)); want = unit_or(want, was); was = unit_or(mix(was, want, by), was); R->bend[id] = was; R->has_bend[id] = 1;
    /* near the ground it comes round over the top, not through the ground */
    j0 = ik_mid(a, c, l1, l2, was, 0); floor_ = ter(&env, j0.x, j0.z) + P[m1 + k].r0;
    if (j0.y < floor_) {
      v3 cen = mad(a, l, dot(sub(j0, a), l)), e1 = off(UP, l);
      double rad = len(sub(j0, cen)), le = len(e1);
      if (rad > 0.01 && le > 0.05) {
        v3 e2;
        double fi, go, most = fmax(1.45, acos(clamp((floor_ - cen.y) / (rad * le), -1, 1)));
        e1 = mul(e1, 1 / le); e2 = cross(l, e1); fi = angle_on(old, e1, e2); go = angle_on(want, e1, e2);
        if (fabs(go) > 2.0) go = fabs(go) * (fi < 0 ? -1 : 1);
        fi = lerp(clamp(fi, -most, most), clamp(go, -most, most), by); was = add(mul(e1, cos(fi)), mul(e2, sin(fi))); R->bend[id] = was; j0 = mad(cen, was, rad);
      }
    }
    X[m1 + k] = held[m1 + k] != 0 ? mix(j0, b, held[m1 + k]) : j0;
  }
  rest = 1 - soft(0, 0.24, t); if (rest > 0) for (i = 0; i < N0; i++) if (i < HAND || i == KNEE || i == KNEE + 1) X[i] = mix(X[i], R->lay[i], rest);      /* (he begins exactly as he lies) */
  /* what he stands on stays; the rest gives way where a bone would stretch or a part go into the ground or into him */
  for (i = 0; i < N0; i++) w[i] = lerp(i < 6 ? 0.25 : i < HAND ? 1 : i < KNEE ? 0.6 : i < ANK ? 1 : 0.6, 0.004, held[i]);
  full = smooth5(R->go - 0.05, R->end, t);
  for (j = 0; j < 10; j++) {
    for (i = 0; i < 18; i++) apart_w(X, w, F->B[i].a, F->B[i].b, F->B[i].l, 0);
    for (i = 0; i < N_FAR; i++) apart_w(X, w, F->far[i].a, F->far[i].b, F->far[i].d * (1 - full), 1);
    for (i = 0; i < N0; i++) { double y = ter(&env, X[i].x, X[i].z) + (i == TOE || i == TOE + 1 ? 0.6 : 1) * P[i].r0 * (1 - 0.4 * full); if (X[i].y < y) X[i].y = y; }
    if (F->has_hull && full < 1) { ways_t fr = ways_of(X); out_of(F, X, &fr, &env, 0, 12, 0.6 * (1 - full), 0); }      /* (what he wears stays out of the ground on the way up, too) */
  }
  /* no hand and no foot goes faster than people's do, and no knee and no elbow swings round faster than a limb can */
  for (m = 0; m < 4; m++) {
    v3 d;
    double l, may = 7 * F->g * dt;
    i = m < 2 ? HAND + m : ANK + m - 2;
    if (held[i] > 0.5) continue;
    d = sub(X[i], P[i].p); l = len(d);
    if (l > may) { v3 c = mad(P[i].p, d, may / l); if (i >= ANK) X[i + 2] = add(X[i + 2], sub(c, X[i])); X[i] = c; }
  }
  for (k = 0; k < 2; k++) for (m = 0; m < 2; m++) {
    int m0 = m ? HIP : SHO, m1 = m ? KNEE : ELB, m2 = m ? ANK : HAND, low;
    v3 a = X[m0 + k], c = X[m2 + k], l = unit(sub(c, a)), n = off(sub(X[m1 + k], a), l), o = off(sub(P[m1 + k].p, P[m0 + k].p), l), e1 = off(UP, l), e2;
    double rad = len(n), le = len(e1), fn, fo, may, by, cen, floor_, most;
    if (rad < 0.004 || len(o) < 0.004) continue;
    e1 = unit_or(e1, vec(1, 0, 0)); e2 = cross(l, e1); fn = angle_on(n, e1, e2); fo = angle_on(o, e1, e2); may = 4.0 * F->g * dt / rad; by = wrap(fn - fo); cen = X[m1 + k].y - n.y;
    floor_ = ter(&env, X[m1 + k].x, X[m1 + k].z) + P[m1 + k].r0 - 0.015 * F->g; low = cen - rad * le < floor_; most = low ? fmax(1.3, acos(clamp((floor_ - cen) / (rad * le + 1e-9), -1, 1))) : 9;
    if (low && fabs(fn - fo) > V3_PI) by = fn - fo;      /* (not round by way of the ground) */
    if (fabs(by) <= may) continue;
    fo += by > 0 ? may : -may; if (low) fo = clamp(fo, -most, most);
    X[m1 + k] = ik_mid(a, c, m ? L->leg[k].U : L->leg[k].A, m ? L->leg[k].W : L->leg[k].B, add(mul(e1, cos(fo)), mul(e2, sin(fo))), 0);
  }
  for (i = 0; i < N0; i++) { P[i].v = mul(sub(X[i], P[i].p), 1 / dt); P[i].p = grain3(X[i]); P[i].n = 0; }
  for (i = 0; i < R->n_pins; i++) if (t >= R->pins[i].from && t <= R->pins[i].till) P[R->pins[i].i].n = 1;
  while (R->seen < R->n_ev) {
    int next = -1;
    cm_event e = blank(CM_EV_SET);
    for (i = 0; i < R->n_ev; i++) if (!R->ev[i].done && R->ev[i].t <= t) next = i;
    if (next < 0) break;
    R->ev[next].done = 1; R->seen++; e.part = R->ev[next].part; e.hard = R->ev[next].hard / sqrt(R->pace); e.share = R->ev[next].share; put(e.pos, P[R->ev[next].i].p); cm_event_push(S, &e);
  }
  pose_of(S, ch, F, &env, &p); p.rising = full;
  /* a hand that bears weight lies flat on the ground */
  for (i = 0; i < R->n_pins; i++) {
    double s, on_;
    v3 rt = vec(-R->fw.z, 0, R->fw.x);
    k = R->pins[i].i - HAND; if (k != 0 && k != 1) continue;
    on_ = fmin(soft(R->pins[i].from - 0.22, R->pins[i].from - 0.02, t), 1 - soft(R->pins[i].till - 0.02, R->pins[i].till + 0.20, t)); if (on_ <= 0) continue;
    s = k ? -1 : 1; p.press[k] = on_; put(p.press_way[k], unit(R->way == CM_WAY_KNEES ? add(R->fw, mul(rt, s * 0.25)) : add(mul(R->fw, -0.45), mul(rt, s))));
  }
  if (full > 0) over_into(&p, &two->last, full, L, &S->last); else S->last = p;
  lying_numbers(&S->last, CM_GAIT_RISING); S->has_last = 1; S->px = S->last.base.root[0]; S->pz = S->last.base.root[2]; S->y = S->last_y = S->last.base.root[1]; S->flash[0] = S->flash[1] = 0;
  if (t >= R->end) rise_finish(S, F);
}

/* ------------------------------------------------------------------------------------------ what he dropped */
static void shifted(const cm_prop_pose *q, v3 d, cm_prop_pose *o) {
  *o = *q;
#define SH(f) put(f, add(V(f), d))
  EACH_PLACE(o, SH);
#undef SH
}
/* what he has in one hand already while he reaches for the other thing goes along with that hand */
static void along(const cm_state *S, int i, cm_prop_pose *o) { const fall_t *F = S->falls; if (F->lost[i].got) shifted(&F->lost[i].w, sub(V(S->last.arm[F->lost[i].hand].hand), F->lost[i].at), o); else *o = F->lost[i].w; }
static void hide_lost(cm_state *S) {      /* what lies on the ground is not in his hands too */
  fall_t *F = S->falls;
  cm_pose *p = &S->last;
  int i, j, n = 0, used[2] = { 0, 0 };
  cm_prop_pose keep[CM_MAX_PROPS];
  for (i = 0; i < p->n_props; i++) { int hit = 0; for (j = 0; j < F->n_lost && !hit; j++) if (!used[j] && F->lost[j].w.kind == p->prop[i].kind) { used[j] = 1; hit = 1; } if (!hit) keep[n++] = p->prop[i]; }
  for (i = 0; i < F->n_lost && n < CM_MAX_PROPS; i++) along(S, i, &keep[n++]);
  p->n_props = n; for (i = 0; i < n; i++) p->prop[i] = keep[i];
}
/* Until he has it back his hands are empty; it lies there and is drawn there. If it is near enough he goes and takes it, one
   thing after another, each with the hand it belongs in; what he is told to do meanwhile waits. */
static void without(cm_state *S, const cm_character *ch, const cm_input *inp, double dt, cm_input *o) {
  fall_t *F = S->falls;
  int i, w = -1;
  double dx, dz, d, want, he, off_;
  const double *g;
  *o = *inp; o->armed = 0; o->fire = 0; if (cm_kit_civil(inp->kit) || !inp->kit) o->kit = CM_KIT_HANDS;
  if (F->fetch.on) { F->fetch.inp = *inp; if (F->fetch.has > 0) o->speed = 0; }
  if (!F->fetch.on || F->fetch.has > 0) return;
  for (i = 0; i < F->n_lost; i++) if (!F->lost[i].got && w < 0) w = i;
  if (w < 0) return;
  g = F->lost[w].w.grip; dx = g[0] - S->px; dz = g[2] - S->pz; d = sqrt(dx * dx + dz * dz); want = 0.40 * ch->L / 0.92; he = atan2(dz, dx); off_ = fabs(wrap(he - S->h)); F->fetch.t += dt;
  if (F->fetch.t > 14 || (!F->fetch.begun && d > 3.2 * ch->L)) { F->fetch.on = 0; return; }
  F->fetch.begun = 1;
  o->dir = 0; o->has_aim = 0; o->guard = 0; o->steer = 0; o->jump = 0; o->punch = 0; o->has_look = 0; o->speed = 0; o->has_heading = 1; o->heading = d > 0.12 ? he : S->h;
  if (S->act && (S->act == CM_ACT_TAKE || F->fetch.next)) return;
  F->fetch.next = 0;
  if (d > want + 0.10) o->speed = fmin(1.1, 0.35 + 1.1 * (d - want));
  else if (off_ < 0.35 && S->standing) { o->speed = 0; o->take = 1; memcpy(o->take_at, g, sizeof o->take_at); o->take_item = CM_ITEM_APPLE; o->take_hand = F->lost[w].hand + 1; }
}
static void lost_after(cm_state *S, const cm_character *ch, const env_t *env, double dt) {
  fall_t *F = S->falls;
  int i, j, w = -1, all, any = 0, left[2] = { 1, 1 };
  double t;
  cm_state *B = &F->three;
  cm_input in;
  cm_pose a, o;
  for (i = 0; i < F->n_lost; i++) if (!F->lost[i].got && w < 0) w = i;
  if (F->fetch.on && !(F->fetch.has > 0) && w >= 0) for (i = 0; i < S->n_events; i++) if (S->events[i].type == CM_EV_TAKE) {
    cm_event e = blank(CM_EV_FETCHED);
    F->lost[w].got = 1; F->lost[w].at = V(S->last.arm[F->lost[w].hand].hand); e.kind = F->lost[w].w.kind; put(e.pos, F->lost[w].at); S->events[i] = e; S->has_item = 0; S->last.has_item = 0; F->fetch.next = 1;
    for (all = 1, j = 0; j < F->n_lost; j++) if (!F->lost[j].got) all = 0;
    if (all) F->fetch.has = 1e-4;
    break;
  }
  for (i = 0; i < F->n_lost; i++) if (F->lost[i].got) any = 1;
  if (any) { S->has_item = 0; S->last.has_item = 0; }
  if (!F->fetch.on || !(F->fetch.has > 0)) { hide_lost(S); return; }
  /* it comes up with the hand: he goes over, thing and all, into himself holding it, who has been standing there all along */
  if (!F->fetch.has_two) {
    F->fetch.has_two = 1; another(S, B); B->act = CM_ACT_NONE; B->has_item = 0; B->act_crouch = B->act_back = B->act_rise = 0; B->armed.x = 1; B->armed.v = 0;
    for (i = 0; i < 2; i++) { F->fetch.L.leg[i].U = ch->leg[i].upper; F->fetch.L.leg[i].W = ch->leg[i].lower; F->fetch.L.leg[i].A = ch->arm_upper; F->fetch.L.leg[i].B = ch->arm_lower; }
  }
  F->fetch.has += dt; t = soft(0.12, 1.0, F->fetch.has); a = S->last; in = F->fetch.inp; in.speed = 0; step_other(B, ch, &in, &F->fetch.st, env, dt); B->n_events = 0;
  cm_blend_pose(&a, &B->last, t, &o); bones(&o, &F->fetch.L); unit_in(o.gaze); unit_in(o.look); unit_in(o.hside); unit_in(o.u); unit_in(o.f); unit_in(o.side); S->last = o;
  for (i = 0; i < B->last.n_props; i++) {
    int q = -1;
    cm_prop_pose x, y;
    for (j = 0; j < F->n_lost; j++) if (left[j] && F->lost[j].w.kind == B->last.prop[i].kind) { q = j; left[j] = 0; break; }
    if (q < 0) continue;
    along(S, q, &x); shifted(&B->last.prop[i], sub(V(S->last.arm[F->lost[q].hand].hand), V(B->last.arm[F->lost[q].hand].hand)), &y);
    cm_blend_prop(&x, &y, soft(0.25, 1, t), &S->last.prop[i]); unit_in(S->last.prop[i].dir); unit_in(S->last.prop[i].up);
  }
  if (F->fetch.has >= 1.0) { become(S, B); F->n_lost = 0; F->fetch.on = 0; F->fetch.has_two = 0; }
}

/* ------------------------------------------------------------------------------------------ tripping and slipping (js/stumble.js) */
typedef struct { double a, b; } two_t;
static two_t two_of(double a, double b) { two_t t; t.a = a; t.b = b; return t; }
/* a thing seen by somebody who faces h: how far it reaches along his way and across it, and where a place is from its middle */
static two_t seen(const cm_thing *w, double h) { double a = h - w->yaw, c = fabs(cos(a)), s = fabs(sin(a)); return two_of((c * w->size[0] + s * w->size[2]) / 2, (s * w->size[0] + c * w->size[2]) / 2); }
static two_t from_mid(const cm_thing *w, double h, double x, double z) { double dx = x - w->at[0], dz = z - w->at[1], c = cos(h), s = sin(h); return two_of(dx * c + dz * s, -dx * s + dz * c); }
static double base_of(const env_t *env, const cm_thing *w) { return ter(env, w->at[0], w->at[1]); }
static double clear_of(const cm_thing *w, double g) { return fmin(0.05 + 0.40 * w->size[1], 0.13) * g; }      /* how far over a thing the foot is carried */

/* What a step asks of the floor grows with its length: first the heel would slide forward, at the end the toes back; in a turn
   both would slide outward. Where that is more than there is, the foot goes, and the further it is from under him the more it
   is driven on. */
static void slides(cm_state *S, const cm_character *ch, const env_t *env, double g, double dt) {
  cm_path *P = &S->path;
  const cm_ground_pose *st = &S->last.base;
  double hc = cos(S->h), hs = sin(S->h);
  int i;
  for (i = 0; i < 2; i++) {
    cm_leg_state *lg = &S->leg[i];
    double mu, u, need, side, on_, fa, fs, f, v, ax, az, n0, n1, nv, top, gone;
#define SL P->slide[i]
    if (lg->swing.active || !lg->has_w || (S->standing && !SL.on)) { SL.on = 0; SL.v[0] = SL.v[1] = SL.d[0] = SL.d[1] = 0; SL.t = 0; continue; }
    mu = fri(env, lg->w[0], lg->w[2]); u = clamp(lg->psi / fmax(st->duty != 0 ? st->duty : 1, 0.2), 0, 1); need = fmin(0.47 * 0.25 * st->stride / (0.95 * ch->L), 0.36) * (1 - 0.30 * P->care); side = -clamp(S->v * S->om / G, -0.35, 0.35); on_ = clamp(-0.5 * S->a / G, -0.15, 0.15);
    fa = need * sin(V3_TAU * u) + on_ + 1.6 * (SL.d[0] * hc + SL.d[1] * hs) / ch->L; fs = side + 1.6 * (-SL.d[0] * hs + SL.d[1] * hc) / ch->L; f = sqrt(fa * fa + fs * fs); v = sqrt(SL.v[0] * SL.v[0] + SL.v[1] * SL.v[1]);
    if (!SL.on) {
      if (f <= mu || f < 1e-6) continue;
      SL.on = 1; SL.t = 0; SL.d[0] = SL.d[1] = SL.v[0] = SL.v[1] = 0; SL.said = 0;
      SL.over = (sqrt(need * need + side * side) + fabs(on_) - mu) / 0.13 * lerp(0.85, 1.15, rng_next(&P->rng)) * (u > 0.5 ? 0.45 : 1) / fmax(S->minds.steady, 1e-3);      /* (a foot that slides back at the end of its step costs him little) */
    }
    SL.t += dt; ax = 5 * G * (fa * hc - fs * hs); az = 5 * G * (fa * hs + fs * hc);
    if (v > 1e-6) { ax -= 5 * G * mu * SL.v[0] / v; az -= 5 * G * mu * SL.v[1] / v; } else { ax -= 5 * G * mu * (fa * hc - fs * hs) / f; az -= 5 * G * mu * (fa * hs + fs * hc) / f; }
    n0 = SL.v[0] + ax * dt; n1 = SL.v[1] + az * dt; nv = sqrt(n0 * n0 + n1 * n1); top = 2.4 * sqrt(g);
    if (v > 1e-6 && n0 * SL.v[0] + n1 * SL.v[1] < 0) { n0 = n1 = 0; nv = 0; }
    if (nv > top) { n0 = n0 * top / nv; n1 = n1 * top / nv; nv = top; }
    if (SL.over < 1 && SL.t > 0.13) { double k = exp(-dt / 0.06); n0 = n0 * k; n1 = n1 * k; nv *= k; }      /* he takes his weight off it */
    SL.v[0] = n0; SL.v[1] = n1; SL.d[0] = SL.d[0] + n0 * dt; SL.d[1] = SL.d[1] + n1 * dt; lg->w[0] = lg->w[0] + n0 * dt; lg->w[2] = lg->w[2] + n1 * dt; lg->w[1] = ter(env, lg->w[0], lg->w[2]);
    gone = sqrt(SL.d[0] * SL.d[0] + SL.d[1] * SL.d[1]);
    if (!SL.said && gone > 0.02 * g) { cm_event e = blank(CM_EV_SLIP); SL.said = 1; e.leg = i; e.over = SL.over; memcpy(e.pos, lg->w, sizeof e.pos); cm_event_push(S, &e); P->wary = 1; }
    if (gone > 0.035 * g) {
      double o = fmin(SL.over, 1.2), ahead = (SL.d[0] * hc + SL.d[1] * hs) / gone;
      P->back = ahead > 0 ? 1 : 0; P->arms = fmax(P->arms, 0.35 + 0.65 * fmin(o, 1)); S->lean.v -= 9 * o * ahead * dt / 0.12; S->side.v += 0.8 * g * o * (-SL.d[0] * hs + SL.d[1] * hc) / gone * dt / 0.12; S->hop.v -= 0.7 * o * g * dt / 0.12; S->v *= exp(-dt * 0.9 * o);
    }
    if (nv < 1e-4) SL.on = 0;
#undef SL
  }
}
/* before a step of the core: what lies ahead, what he makes of it, and whether he can catch himself */
static void stumble_before(cm_state *S, const cm_character *ch, const env_t *env, double dt, cm_input *o) {
  cm_path *P = &S->path;
  const cm_minds *Q = &S->minds;
  double g = ch->L / 0.92, kt = sqrt(g), hc = cos(S->h), hs = sin(S->h);
  int i, had;
  if (!P->on) { memset(P, 0, sizeof *P); P->on = 1; P->rng = rng_from(S->seed, 777); P->which[0] = P->which[1] = -1; }
  /* what lies ahead: does he see it? Once he is past it is forgotten */
  for (i = 0; i < env->n_things; i++) {
    const cm_thing *w = &env->things[i];
    two_t r = from_mid(w, S->h, S->px, S->pz);
    double far = sqrt(r.a * r.a + r.b * r.b), wide = (w->size[0] + w->size[2]) / 2;
    if (!P->saw[i] && far < 1.6 * g + 0.8 * S->v + wide) P->saw[i] = rng_next(&P->rng) < Q->heed ? 1 : 2; else if (P->saw[i] && far > 2.6 * g + 0.8 * S->v + wide) P->saw[i] = 0;
  }
  /* and is it slippery there? One who has just slipped looks out for it */
  if (env->friction) {
    double mu = fmin(fmin(fri(env, S->px + 0.45 * g * hc, S->pz + 0.45 * g * hs), fri(env, S->px + (0.9 * g + 0.4 * S->v) * hc, S->pz + (0.9 * g + 0.4 * S->v) * hs)), fri(env, S->px, S->pz)), want = clamp((0.34 - mu) / 0.20, 0, 1) * fmax(Q->heed, P->wary);
    P->care += (want - P->care) * (1 - exp(-(want > P->care ? 5 : 2) * dt));
  }
  P->wary *= exp(-dt / 6);
  for (i = 0; i < 2; i++) if (!S->leg[i].swing.active) { P->lift[i] = 0; P->side[i] = 0; P->has_toe[i] = 0; }
  if (P->care > 0.01) o->speed = fmin(o->speed, lerp(9, 0.95, sqrt(P->care)) * kt);
  had = P->trip.on;
  if (had && !P->trip.fall) {
    cm_leg_state *lg = &S->leg[P->trip.leg];
    double period = S->last.base.period != 0 ? S->last.base.period : 1;
    P->trip.t += dt; if (!lg->swing.active) P->trip.down = 1;
    if (!P->trip.down && lg->swing.active) {
      if (!P->trip.late) { if (P->trip.t < 0.20 * kt) S->phase = frac(S->phase - 0.75 * dt / period + 1); }      /* the leg he stands on gives him the time */
      else { double left = 0.11 * kt - P->trip.t, psi = lg->psi; if (psi > 0.3) S->phase = frac(S->phase + fmin((1 - psi) + 0.001, dt * (1 - psi) / fmax(left, dt))); }      /* down with it, at once */
    }
    /* and a few quick steps after it */
    if (P->trip.t < 0.9 * kt) o->speed = fmax(o->speed, 0) + 0.45 * P->trip.over * kt * soft(0.10, 0.25, P->trip.t) * (1 - soft(0.5, 0.9, P->trip.t)); else P->trip.on = 0;
  }
  if (env->friction && S->jump.stage == CM_JUMP_NONE) slides(S, ch, env, g, dt);
  if (!P->busy && S->falls) {
    /* more than he can catch */
    trip_t T;
    int down = 0;
    T.way_on = 1; T.foot = -1; T.way = vec(0, 0, 0);
    if (had && P->trip.fall) { down = 1; T.way = P->trip.back ? vec(-hc, 0, -hs) : vec(hc, 0, hs); T.foot = P->trip.leg; }
    for (i = 0; i < 2; i++) { double *d = P->slide[i].d, dd = sqrt(d[0] * d[0] + d[1] * d[1]); if (!down && P->slide[i].on && P->slide[i].over >= 1 && (dd > 0.11 * g || P->slide[i].t > 0.24)) { down = 1; T.way = dd > 1e-6 ? vec(-d[0] / dd, 0, -d[1] / dd) : vec(-hc, 0, -hs); } }
    if (down) {
      cm_knock k;
      cm_knock_init(&k); k.where = CM_AT_HIPS; k.up = Q->up; k.rise = Q->rise;
      P->busy = 1; fall_down(S, ch, env, &k, &T); P->busy = 0; P->trip.on = 0; P->arms = P->now = 0; P->has_toe[0] = P->has_toe[1] = 0;
      for (i = 0; i < 2; i++) { P->slide[i].on = 0; P->slide[i].v[0] = P->slide[i].v[1] = P->slide[i].d[0] = P->slide[i].d[1] = 0; P->slide[i].t = 0; }
    }
  }
}
/* a foot in the air: where it comes down */
void cm_stumble_aim(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int i, double T[3]) {
  cm_path *P = &S->path;
  env_t e0 = env_of(S, terrain, user), *env = &e0;
  const cm_foot *F = &ch->leg[i].foot;
  double g = ch->L / 0.92, hc = cos(S->h), hs = sin(S->h);
  int j, mine = P->trip.on && !P->trip.down && P->trip.leg == i;
  if (mine && !P->trip.late && !P->trip.back) { T[0] += 0.22 * ch->L * P->trip.over * hc; T[2] += 0.22 * ch->L * P->trip.over * hs; }      /* further on than he meant to: under a body that is falling forward */
  if (mine && P->trip.fall) return;
  for (j = 0; j < env->n_things; j++) {
    const cm_thing *w = &env->things[j];
    two_t e, r;
    double a, b, to;
    if (!P->saw[j]) continue;
    e = seen(w, S->h); r = from_mid(w, S->h, T[0], T[2]);
    if (fabs(r.b) > e.b + 0.05 * g) continue;
    a = -(e.a + F->toe + 0.10 * g); b = e.a + F->fb + F->hb + 0.10 * g;
    if (r.a <= a || r.a >= b) continue;
    if (2 * e.a >= 0.55 * g) { if (fabs(r.a) < e.a + 0.02 * g) T[1] = fmax(T[1], base_of(env, w) + w->size[1]); continue; }      /* too deep to step over: onto it */
    /* this side of it or beyond, whichever is nearer; and once he has made up his mind it stays so for that step */
    if (P->side[i] == 0 || P->which[i] != j) { P->side[i] = r.a - a < b - r.a ? -1 : 1; P->which[i] = j; }
    to = mine ? (P->trip.late ? a : b) : P->side[i] < 0 ? a : b;
    T[0] += (to - r.a) * hc; T[2] += (to - r.a) * hs; T[1] = ter(env, T[0], T[2]);
  }
}
/* where on its way from a to b a point goes into the thing, seen from above: 0 to 1, or -1 */
static double enters(const cm_thing *w, const double a[3], const double b[3]) {
  double c = cos(w->yaw), s = sin(w->yaw), p[2], q[2], lo = 0, hi = 1, half[2];
  int i;
  p[0] = (a[0] - w->at[0]) * c + (a[2] - w->at[1]) * s; p[1] = -(a[0] - w->at[0]) * s + (a[2] - w->at[1]) * c; q[0] = (b[0] - w->at[0]) * c + (b[2] - w->at[1]) * s; q[1] = -(b[0] - w->at[0]) * s + (b[2] - w->at[1]) * c;
  half[0] = w->size[0] / 2; half[1] = w->size[2] / 2;
  if (fabs(p[0]) < half[0] && fabs(p[1]) < half[1]) return -1;
  for (i = 0; i < 2; i++) {
    double d = q[i] - p[i], t0, t1;
    if (fabs(d) < 1e-12) { if (fabs(p[i]) >= half[i]) return -1; continue; }
    t0 = (-half[i] - p[i]) / d; t1 = (half[i] - p[i]) / d; lo = fmax(lo, fmin(t0, t1)); hi = fmin(hi, fmax(t0, t1));
  }
  return lo <= hi ? lo : -1;
}
/* and what is in its way. q: the ball of the foot in the world, now; s: how far through its swing it is */
void cm_stumble_foot(cm_state *S, const cm_character *ch, cm_terrain_fn terrain, void *user, int i, double q[3], double s, double dt) {
  cm_path *P = &S->path;
  env_t e_ = env_of(S, terrain, user), *env = &e_;
  const cm_foot *F = &ch->leg[i].foot;
  double g = ch->L / 0.92, kt = sqrt(g), hc = cos(S->h), hs = sin(S->h), was[2][3], want = 0;
  int j, k, had = P->has_toe[i];
  if (P->trip.on && !P->trip.down && P->trip.leg == i) {
    const double *at = P->trip.at;
    if (P->trip.fall) { memcpy(q, at, 3 * sizeof *q); return; }
    if (P->trip.late) { double d = soft(0, 0.11 * kt, P->trip.t), low = ter(env, at[0], at[2]); q[0] = lerp(at[0], q[0], d); q[2] = lerp(at[2], q[2], d); q[1] = fmax(lerp(at[1], low, d), low); return; }
    if (P->trip.thing < env->n_things) {
      const cm_thing *w = &env->things[P->trip.thing];
      double t0 = 0.08 * kt, rise = soft(t0, t0 + 0.12 * kt, P->trip.t), go = soft(t0 + 0.05 * kt, t0 + 0.26 * kt, P->trip.t), over = fmax(q[1], P->trip.top + clear_of(w, g)), x = lerp(at[0], q[0], go), z = lerp(at[2], q[2], go), gone, y;
      two_t e0 = seen(w, S->h), r0 = from_mid(w, S->h, x, z);
      gone = soft(e0.a + F->fb + F->hb - 0.02, e0.a + F->fb + F->hb + 0.20 * g, r0.a);
      y = lerp(at[1], lerp(over, q[1], gone), rise); if (P->trip.has_y) y = fmax(y, P->trip.y - 3.4 * kt * dt);
      P->trip.y = y; P->trip.has_y = 1; P->has_toe[i] = 0; q[0] = x; q[1] = y; q[2] = z;
    }
    return;
  }
  memcpy(was, P->toe[i], sizeof was);
  P->toe[i][0][0] = q[0] + F->toe * hc; P->toe[i][0][1] = q[1]; P->toe[i][0][2] = q[2] + F->toe * hs; P->toe[i][1][0] = q[0] - (F->fb + F->hb) * hc; P->toe[i][1][1] = q[1]; P->toe[i][1][2] = q[2] - (F->fb + F->hb) * hs; P->has_toe[i] = 1;
  for (j = 0; j < env->n_things; j++) {
    const cm_thing *w = &env->things[j];
    two_t e, r;
    double top;
    if (!P->saw[j]) continue;
    e = seen(w, S->h); r = from_mid(w, S->h, q[0], q[2]); top = base_of(env, w) + w->size[1];
    if (fabs(r.b) > e.b + 0.06 * g) continue;
    if (P->saw[j] == 1) {      /* carried over it, unless he puts it down this side of it */
      double front, rear, up;
      if (P->side[i] < 0 && P->which[i] == j) continue;
      front = r.a + F->toe + e.a; rear = r.a - F->fb - F->hb - e.a; up = soft(-0.42 * g, -0.05 * g, front) * (1 - soft(0.0, 0.20 * g, rear));
      if (up > 0) want = fmax(want, (top + clear_of(w, g) - q[1]) * up);
      continue;
    }
    if (!had || P->trip.on || S->jump.stage != CM_JUMP_NONE) continue;
    for (k = 0; k < 2; k++) {      /* does the tip of the foot, or its heel, run into a side of it? */
      const double *tip_ = P->toe[i][k];
      double h = enters(w, was[k], tip_), high, o, fast;
      v3 hit;
      cm_event ev;
      if (h < 0 || was[k][1] + (tip_[1] - was[k][1]) * h > top - 0.004) continue;
      hit = mix(V(was[k]), V(tip_), h); fast = len(sub(V(tip_), V(was[k]))) / dt; high = fmin(w->size[1] / ch->L, 0.35);
      memset(&P->trip, 0, sizeof P->trip); P->trip.on = 1; P->trip.leg = i; P->trip.thing = j; P->trip.top = top; P->trip.back = k == 1; P->trip.late = s > 0.55;
      put(P->trip.at, k ? vec(hit.x + (F->fb + F->hb) * hc, hit.y, hit.z + (F->fb + F->hb) * hs) : vec(hit.x - F->toe * hc, hit.y, hit.z - F->toe * hs));
      P->trip.over = S->v / (2.05 * kt) * (0.62 + 1.9 * high) * (s > 0.55 ? 1.12 : 1) * (k ? 2.3 : 1) * lerp(0.86, 1.14, rng_next(&P->rng)) / fmax(S->minds.steady, 1e-3);
      if (!S->falls) P->trip.over = fmin(P->trip.over, 0.99);      /* (there is no room for him to fall in: he catches himself) */
      P->trip.fall = P->trip.over >= 1; P->saw[j] = 1; P->back = k; P->arms = fmax(P->arms, 0.3 + 0.7 * fmin(P->trip.over, 1));
      ev = blank(CM_EV_TRIP); ev.leg = i; ev.hard = fast; ev.over = P->trip.over; put(ev.pos, hit); cm_event_push(S, &ev);
      o = fmin(P->trip.over, 1) * (k ? -1 : 1); S->lean.v += 5.5 * o; S->hop.v -= 0.5 * fabs(o) * g; S->v *= 1 - 0.22 * fabs(o); S->kv[0] += 0.30 * o * kt * hc; S->kv[1] += 0.30 * o * kt * hs; memcpy(q, P->trip.at, 3 * sizeof *q);
      return;
    }
  }
  /* no faster up or down than a leg can fold */
  P->lift[i] += clamp(want - P->lift[i], -3.0 * kt * dt, 3.4 * kt * dt); q[1] += P->lift[i];
}
/* and after it: arms that look for a hold */
static void stumble_after(cm_state *S, const cm_character *ch, double dt) {
  cm_path *P = &S->path;
  cm_pose *p = &S->last;
  double U = ch->arm_upper, W = ch->arm_lower, hc = cos(S->h), hs = sin(S->h);
  int k;
  if (p->body != CM_BODY_BIPED) return;
  P->now += (P->arms - P->now) * (1 - exp(-(P->arms > P->now ? 9 : 5) * dt)); P->arms *= exp(-dt / 0.35);
  if (P->now < 0.01 || S->act || S->carry || S->has_item) return;
  for (k = 0; k < p->n_props; k++) if (!(p->prop[k].stow > 0.5)) return;
  for (k = 0; k < 2; k++) {
    cm_arm_pose *a = &p->arm[k];
    double s = k ? -1 : 1, beat = 0.16 * sin(13 * S->t + 2.4 * k), fo = P->back ? 0.42 : 0.62, up = (P->back ? 0.30 : -0.18) + beat, out = 0.62 + 0.5 * beat, l = (U + W) * 0.86 / sqrt(fo * fo + up * up + out * out);
    v3 sh = V(a->shoulder), to = vec(sh.x + l * (fo * hc - s * out * hs), sh.y + l * up, sh.z + l * (fo * hs + s * out * hc)), hand = mix(V(a->hand), to, P->now), j, was, end;
    j = ik_mid(sh, hand, U, W, vec(-0.5 * hc - s * 0.4 * hs, -0.7, -0.5 * hs + s * 0.4 * hc), 0); was = mix(V(a->elbow), j, P->now); put(a->elbow, ik_mid(sh, hand, U, W, sub(was, mix(sh, hand, 0.5)), &end)); put(a->hand, end);
  }
}

/* ------------------------------------------------------------------------------------------ the step everybody calls */
static int step_it(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose);
/* (S->last stays as the rules have it: what is eased is the pose that is handed out) */
/* Longer than this and the springs run away, so a longer step is made in several: when a picture is late, and for whoever is small,
   on whose clock a picture takes long. What is done once, as a jump or a push, goes with the first of them. */
#define LONGEST (1.0 / 30)
static int one(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose);
int cm_step(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  double parts = ceil(dt / LONGEST - 0.01);
  int n = parts > 1 ? (int)(parts < 10000 ? parts : 10000) : 1, i, r;
  cm_input rest;
  if (n == 1) return one(S, ch, inp, st, terrain, user, dt, pose);
  r = one(S, ch, inp, st, terrain, user, dt / n, pose);
  rest = *inp;
  rest.jump = 0; rest.has_hit = rest.has_pounce = rest.has_throw = rest.has_pickup = rest.putdown = rest.take = rest.place = rest.punch = rest.swing = rest.reload = 0;
  rest.bite = rest.pinch = rest.sting = rest.grab = rest.ink = rest.dart = rest.climb = rest.drop = rest.die = 0;
  for (i = 1; i < n && !r; i++) r = one(S, ch, &rest, st, terrain, user, dt / n, pose);
  return r;
}
static int one(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  int ev0 = S->n_events, r;
  if (S->mode != CM_MODE_GROUND) S->recoil.on = 0;
  r = step_it(S, ch, inp, st, terrain, user, dt, pose);
  if (!r && ch->kind == CM_BIPED) { cm_wear_sheath(S, ch, pose); if (S->has_last) cm_wear_sheath(S, ch, &S->last); }
  if (!r && st->ease > 0 && S->eased) cm_ease_pose(S, ch, dt, st->ease, ev0, pose);
  return r;
}
static int step_it(cm_state *S, const cm_character *ch, const cm_input *inp, const cm_style *st, cm_terrain_fn terrain, void *user, double dt, cm_pose *pose) {
  fall_t *F = S->falls;
  env_t env = env_of(S, terrain, user);
  cm_input in;
  cm_style own;
  int r;
  if ((S->mode == CM_MODE_FALL || S->mode == CM_MODE_RISE) && F) { fall_step(S, ch, inp, st, &env, dt); *pose = S->last; return 0; }
  if (S->mode == CM_MODE_SOAR && S->wings) { cm_soar_step(S, ch, inp, st, terrain, user, dt); *pose = S->last; return 0; }
  if (!ch->human && !cm_wings_worn(S)) return cm_step_core(S, ch, inp, st, terrain, user, dt, pose);      /* nothing here is for it */
  in = *inp;
  if (cm_wings_worn(S) && cm_soar_before(S, ch, inp, st, dt, &in)) { cm_soar_step(S, ch, &in, st, terrain, user, dt); *pose = S->last; return 0; }
  if (F && F->n_lost) { cm_input o; without(S, ch, &in, dt, &o); in = o; }      /* (what he dropped still lies there) */
  if (F) { F->asked = in; F->asked_st = *st; F->has_asked = 1; }                 /* (what a body was at when it was knocked down) */
  if ((env.things || env.friction) && ch->human && S->mode == CM_MODE_GROUND) {
    stumble_before(S, ch, &env, dt, &in);
    if (S->path.care > 0.01) { own = *st; own.stride = st->stride * (1 - 0.25 * S->path.care); st = &own; }
    if (S->mode == CM_MODE_FALL) { fall_step(S, ch, &in, st, &env, dt); *pose = S->last; return 0; }
  } else S->path.on = 0;
  if (F && F->shove.on) {      /* a push that is on its way */
    if (!F->shove.wait_on) { F->shove.on = 0; in.has_hit = 1; memcpy(in.hit, F->shove.hit, sizeof in.hit); }
    else if (F->shove.has_hit) { F->shove.has_hit = 0; in.has_hit = 1; memcpy(in.hit, F->shove.hit, sizeof in.hit); }
    else {
      F->shove.wait -= dt;
      if (F->shove.wait <= 0) { cm_knock b = F->shove.blow; F->shove.on = 0; fall_down(S, ch, &env, &b, 0); }
      if (S->mode == CM_MODE_FALL) { fall_step(S, ch, &in, st, &env, dt); *pose = S->last; return 0; }
    }
  }
  r = cm_step_core(S, ch, &in, st, terrain, user, dt, pose);
  if (r) return r;
  if (S->path.on && S->mode == CM_MODE_GROUND) stumble_after(S, ch, dt);
  if (F && F->n_lost) lost_after(S, ch, &env, dt);
  if (cm_wings_worn(S)) cm_soar_after(S, ch, dt);
  *pose = S->last;
  return r;
}

/* ------------------------------------------------------------------------------------------ the surface of the library's own people (js/bake.js: hull) */
static double r6(double x) { return floor(x * 1e6 + 0.5) / 1e6; }
int cm_hull_of(const cm_character *ch, cm_hull_point *out) {
  static const char *LIMB[4][2] = { { "UpperArm", "LowerArm" }, { "LowerArm", "Hand" }, { "UpperLeg", "LowerLeg" }, { "LowerLeg", "Foot" } };
  static const int PARTN[4] = { 3, 5, 9, 11 };
  const cm_rig *rig = 0;
  const cm_rig_joint *ul[2] = { 0, 0 }, *ua[2] = { 0, 0 }, *ft[2] = { 0, 0 };
  v3 hip, sho;
  int i, j, e, n = 0;
  if (!ch->human) return 0;
  for (i = 0; i < cm_rig_count() && !rig; i++) if (!strcmp(cm_rig_at(i)->id, ch->id) && cm_rig_at(i)->kit == ch->mount_kit) rig = cm_rig_at(i);
  if (!rig) return 0;
  for (j = 0; j < rig->n_joints; j++) {
    const cm_rig_joint *q = &rig->joints[j];
    size_t l = strlen(q->name);
    int sd = l > 1 && q->name[l - 1] == 'L';
    if (!strncmp(q->name, "UpperLeg_", 9)) ul[sd] = q; else if (!strncmp(q->name, "UpperArm_", 9)) ua[sd] = q; else if (!strncmp(q->name, "Foot_", 5)) ft[sd] = q;
  }
  if (!ul[0] || !ul[1] || !ua[0] || !ua[1] || !ft[0] || !ft[1]) return 0;
#define HALF(a, b) vec((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  hip = HALF(ul[0]->o, ul[1]->o); sho = HALF(ua[0]->o, ua[1]->o);
#undef HALF
  for (i = 0; i < rig->n_parts; i++) for (e = 0; e < 2; e++) {
    const cm_rig_part *q = &rig->parts[i];
    const cm_rig_joint *J = &rig->joints[q->joint];
    const double *l = e ? q->b : q->a;
    const char *nm = J->name, *us = strrchr(nm, '_');
    int sd = us && us[1] == 'L' && !us[2], bl = us && (us[1] == 'L' || us[1] == 'R') && !us[2] ? (int)(us - nm) : (int)strlen(nm), part = -1, m;
    v3 p, w = vec(0, 0, 0);
    if (e && !q->has_b) continue;
#define IS(s) (bl == (int)strlen(s) && !strncmp(nm, s, bl))
    p = vec(J->o[0] + J->x[0] * l[0] + J->y[0] * l[1] + J->z[0] * l[2], J->o[1] + J->x[1] * l[0] + J->y[1] * l[1] + J->z[1] * l[2], J->o[2] + J->x[2] * l[0] + J->y[2] * l[1] + J->z[2] * l[2]);
    if (IS("Hips")) { part = 0; w = sub(p, hip); } else if (IS("Spine") || IS("Pack")) { part = 1; w = sub(p, sho); } else if (IS("Head")) { part = 2; w = sub(p, V(J->o)); }
    else if (IS("Hand")) part = 7 + sd; else if (IS("Foot") || IS("Toe")) { part = 13 + sd; w = sub(p, V(ft[sd]->o)); }
    else for (m = 0; m < 4; m++) if (IS(LIMB[m][0])) {
      const cm_rig_joint *K = 0;
      v3 ax, t, fr, s;
      double L, tt;
      for (j = 0; j < rig->n_joints; j++) if (rig->joints[j].parent == q->joint && !strncmp(rig->joints[j].name, LIMB[m][1], strlen(LIMB[m][1]))) K = &rig->joints[j];
      if (!K) break;
      ax = sub(V(K->o), V(J->o)); L = len(ax); if (L == 0) L = 1;
      ax = vec(ax.x / L, ax.y / L, ax.z / L); t = sub(p, V(J->o)); tt = dot(t, ax); part = PARTN[m] + sd;
      if (PARTN[m] < 9) w = vec(tt, 0, 0);
      else {
        fr = vec(1 - ax.x * ax.x, -ax.x * ax.y, -ax.x * ax.z); L = len(fr); if (L == 0) L = 1;
        fr = vec(fr.x / L, fr.y / L, fr.z / L); s = vec(fr.y * -ax.z + fr.z * ax.y, fr.z * -ax.x + fr.x * ax.z, fr.x * -ax.y + fr.y * ax.x); w = vec(tt, dot(t, fr), dot(t, s));
      }
    }
#undef IS
    if (part < 0 || n >= CM_MAX_HULL) continue;
    for (j = n; j > 0 && out[j - 1].part > part; j--) out[j] = out[j - 1];      /* part after part */
    out[j].part = part; out[j].x = r6(w.x); out[j].y = r6(w.y); out[j].z = r6(w.z); out[j].r = r6(q->r); n++;
  }
  return n;
}
