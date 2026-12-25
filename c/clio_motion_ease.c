/* Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE).
   SPDX-License-Identifier: Apache-2.0

   Easing: a filter for the last bit of jerk. A port of js/ease.js, checked against the recorded runs that ask for it
   (cm_style.ease). A movement is left alone as long as it is smooth, however quick it is; where the speed of a part breaks, the part
   goes on as it was going, and what that puts it beside its place wears off within a tenth of a second. A foot that stands
   stands, a hand stays on what it holds, and blows and shots keep their snap. */
#include "clio_motion_internal.h"
#include "clio_motion_v3.h"
#include <math.h>
#include <string.h>

/* one point, or one direction: where it was, its speed, how much that has been changing by lately, what it is beside its place and how fast that goes */
typedef struct { v3 x, v, e, d; double m; long n; int has_v; } eased_part;
enum { P_ROOT, P_CHEST, P_HEAD, P_U, P_HU, P_CU, P_SIDE, P_F, P_GAZE, P_LOOK, P_HSIDE, P_AXIS, P_UP, P_BACK, P_FRONT, P_NECK, P_EYE, P_DOME, P_TAIL, P_MOUTH, P_MANTLE_C, P_MANTLE_TIP,
  P_LEGS, P_ARMS = P_LEGS + 7 * CM_MAX_LEGS, P_PROPS = P_ARMS + 6, P_CARRY = P_PROPS + 3 * CM_MAX_PROPS, P_MOUNTS = P_CARRY + 3, P_CLAWS = P_MOUNTS + 8, P_WINGS = P_CLAWS + 12, P_THORAX = P_WINGS + 10,
  P_REINS = P_THORAX + 2, P_TAILPTS = P_REINS + 4, P_SPINE = P_TAILPTS + CM_MAX_CHAIN + 1, P_FINS = P_SPINE + CM_MAX_SPINE + 1, P_EYES = P_FINS + 8, P_BLOB = P_EYES + 2, P_OCTO = P_BLOB + CM_BLOB_N, P_ALL = P_OCTO + 7 * CM_MAX_LEGS };
typedef struct cm_eased { long n; int has_root, kind[CM_MAX_PROPS]; v3 root; eased_part at[P_ALL]; } eased;

int cm_ease_size(void) { return (int)sizeof(eased); }
void cm_give_ease(cm_state *s, void *room) { int i; s->eased = (struct cm_eased *)room; if (room) { memset(room, 0, sizeof(eased)); for (i = 0; i < P_ALL; i++) s->eased->at[i].n = -9; for (i = 0; i < CM_MAX_PROPS; i++) s->eased->kind[i] = -1; } }

static double snap_of(int type) {
  switch (type) {
    case CM_EV_FIRE: return 0.85;
    case CM_EV_HIT: case CM_EV_KNOCK: case CM_EV_DIE: return 0.6;
    case CM_EV_THUD: case CM_EV_STRIKE: case CM_EV_PUNCH: return 0.5;
    case CM_EV_IMPACT: return 0.4;
    case CM_EV_TRIP: case CM_EV_SLIP: case CM_EV_JUMP: return 0.3;
  }
  return 0;
}
/* what one step works with */
typedef struct { eased *E; double dt, k, snap; } now_t;
/* floor: how much its speed (m/s, or radians a second for a direction) may always change in a step of 1/120 s; from there it is three
   times what it has been changing by lately. w: how fast what is left beside its place wears off. */
static v3 part(const now_t *N, int key, v3 x, double floor_, double w, double snap) {
  eased_part *q = &N->E->at[key];
  double dt = N->dt, l, lim, m, e;
  v3 v, a, c;
  if (!isfinite(x.x) || !isfinite(x.y) || !isfinite(x.z)) return x;
  if (q->n != N->E->n - 1) { memset(q, 0, sizeof *q); q->x = x; q->n = N->E->n; return x; }
  v = mul(sub(x, q->x), 1 / dt); q->n = N->E->n; q->x = x;
  if (!q->has_v) { q->has_v = 1; q->v = v; return x; }
  a = sub(v, q->v); l = len(a); lim = (floor_ + 3 * q->m) * 120 * dt; q->v = v;
  if (l > lim) q->d = sub(q->d, mul(a, N->k * (1 - snap) * (1 - lim / l)));
  m = fmin(l, lim) / (120 * dt); q->m += (m - q->m) * (1 - exp(-14 * dt));
  /* what is beside its place comes back to it, neither swinging nor dragging: worked out exactly, so that long steps do no harm */
  e = exp(-w * dt); c = add(q->d, mul(q->e, w)); q->e = mul(add(q->e, mul(c, dt)), e); q->d = sub(mul(c, e), mul(q->e, w));
  return add(x, q->e);
}
static v3 whole(v3 a) { double l = len(a); return l > 1e-9 ? mul(a, 1 / l) : vec(0, 1, 0); }
static void pt(const now_t *N, int key, double p[3], double floor_) { put(p, part(N, key, V(p), floor_, 20, N->snap)); }
static void dir(const now_t *N, int key, double p[3], double floor_) { put(p, whole(part(N, key, V(p), floor_, 20, N->snap))); }

/* what is held, before and after: a point of it is carried from the one to the other */
typedef struct { v3 g, d, u, s, G, D, U, S; } held_t;
static v3 moved(const held_t *h, v3 x) { v3 y = sub(x, h->g); return add(h->G, add(add(mul(h->D, dot(y, h->d)), mul(h->U, dot(y, h->u))), mul(h->S, dot(y, h->s)))); }

void cm_ease_pose(cm_state *S, const cm_character *ch, double dt, double k, int ev0, cm_pose *P) {      /* ev0: how many events there were before this step */
  eased *E = S->eased;
  now_t N;
  int i, j, b = P->body;
  double snap = 0;
  if (!E || !(k > 0)) return;
  for (i = ev0; i < S->n_events; i++) snap = fmax(snap, snap_of(S->events[i].type));
  E->n++;
  if (E->has_root && len(sub(V(P->base.root), E->root)) > 0.6 * ch->L + 40 * dt) E->n += 2;      /* (put somewhere else: that is no movement) */
  E->root = V(P->base.root); E->has_root = 1;
  N.E = E; N.dt = dt; N.k = cm_clamp(k, 0, 1); N.snap = snap;

  for (i = 0; i < P->base.legs; i++) {
    cm_leg_pose *l = &P->base.leg[i];
    int st = l->planted && !P->down, q = P_LEGS + 7 * i;
    double w = st ? 70 : 20, f = st ? 2.2 : 0.16, s = st ? 0 : snap;      /* (a foot that lands stops: that is as it should be) */
    put(l->hip, part(&N, q, V(l->hip), 0.06, 20, snap)); put(l->knee, part(&N, q + 1, V(l->knee), 0.10, 20, snap));
    put(l->ankle, part(&N, q + 2, V(l->ankle), f, w, s)); put(l->ball, part(&N, q + 3, V(l->ball), f, w, s));
    if (l->has_foot) { put(l->heel, part(&N, q + 4, V(l->heel), f, w, s)); put(l->toe, part(&N, q + 5, V(l->toe), f, w, s)); }
    if (P->has_across && i < 2) dir(&N, q + 6, P->across[i], 0.15);
  }
  if (b != CM_BODY_BIPED) {      /* a body that is not a person's: every point of it by itself */
    pt(&N, P_ROOT, P->base.root, 0.06);
    if (b == CM_BODY_MECH) { pt(&N, P_CHEST, P->chest, 0.06); dir(&N, P_U, P->u, 0.15); dir(&N, P_F, P->f, 0.15); dir(&N, P_SIDE, P->side, 0.15); }
    else {
      dir(&N, P_AXIS, P->axis, 0.15); dir(&N, P_UP, P->up, 0.15);
      if (b == CM_BODY_BEAST || b == CM_BODY_QUAD) { pt(&N, P_HEAD, P->head, 0.06); pt(&N, P_NECK, P->neck, 0.06); dir(&N, P_GAZE, P->gaze, 0.15); }
      if (b == CM_BODY_BEAST || b == CM_BODY_QUAD || b == CM_BODY_WORM || b == CM_BODY_BLOB) dir(&N, P_SIDE, P->side, 0.15);
      if (b != CM_BODY_FISH && b != CM_BODY_WORM && b != CM_BODY_BLOB) { pt(&N, P_BACK, P->back, 0.06); pt(&N, P_FRONT, P->front, 0.06); if (b != CM_BODY_SPIDER && !P->no_tail) pt(&N, P_TAIL, P->tail, 0.06); } else pt(&N, P_MOUTH, P->mouth, 0.06);
      if (b != CM_BODY_BEAST && b != CM_BODY_QUAD) pt(&N, P_EYE, P->eye, 0.06);
      if (b == CM_BODY_OCTO || b == CM_BODY_ARTHRO || b == CM_BODY_SPIDER) pt(&N, P_DOME, P->dome, 0.06);
    }
    if (P->has_mantle) { pt(&N, P_MANTLE_C, P->mantle_c, 0.06); pt(&N, P_MANTLE_TIP, P->mantle_tip, 0.06); }
    for (i = 0; i < P->n_mounts; i++) { cm_mount_pose *m = &P->mount[i]; int q = P_MOUNTS + 4 * i; pt(&N, q, m->joint, 0.06); pt(&N, q + 1, m->base, 0.06); pt(&N, q + 2, m->tip, 0.06); dir(&N, q + 3, m->dir, 0.15); }
    for (i = 0; i < P->n_claws; i++) { cm_claw_pose *c = &P->claw[i]; int q = P_CLAWS + 6 * i; pt(&N, q, c->shoulder, 0.06); pt(&N, q + 1, c->elbow, 0.06); pt(&N, q + 2, c->wrist, 0.06); pt(&N, q + 3, c->tip, 0.06); pt(&N, q + 4, c->finger_a, 0.06); pt(&N, q + 5, c->finger_b, 0.06); }
    for (i = 0; i < P->n_wings; i++) { cm_wing_pose *w = &P->wing[i]; int q = P_WINGS + 5 * i; pt(&N, q, w->root, 0.06); pt(&N, q + 1, w->mid, 0.06); pt(&N, q + 2, w->tip, 0.06); dir(&N, q + 3, w->t1, 0.15); dir(&N, q + 4, w->t2, 0.15); }
    if (P->has_thorax) for (i = 0; i < 2; i++) pt(&N, P_THORAX + i, P->thorax[i], 0.06);
    for (i = 0; i < P->n_reins; i++) for (j = 0; j < 2; j++) pt(&N, P_REINS + 2 * i + j, P->reins[i][j], 0.06);
    for (i = 0; i < P->n_tail_pts; i++) pt(&N, P_TAILPTS + i, P->tail_pts[i], 0.06);
    if (b == CM_BODY_FISH || b == CM_BODY_WORM) for (i = 0; i <= P->n_spine; i++) pt(&N, P_SPINE + i, P->spine[i], 0.06);
    if (b == CM_BODY_FISH) for (i = 0; i < 4; i++) for (j = 0; j < 2; j++) pt(&N, P_FINS + 2 * i + j, P->fins[i][j], 0.06);
    if (b == CM_BODY_BLOB) { for (i = 0; i < 2; i++) pt(&N, P_EYES + i, P->eyes[i], 0.06); for (i = 0; i < CM_BLOB_N; i++) pt(&N, P_BLOB + i, P->blob_pts[i], 0.06); }
    for (i = 0; i < P->n_arms; i++) for (j = 0; j < 7; j++) pt(&N, P_OCTO + 7 * i + j, P->arms[i][j], 0.06);
    return;
  }
  {
    held_t held[CM_MAX_PROPS + 1], hs;
    v3 shift[2], root0 = V(P->base.root), mouth = root0;
    int n_held = 0;
    pt(&N, P_ROOT, P->base.root, 0.05); pt(&N, P_CHEST, P->chest, 0.06); pt(&N, P_HEAD, P->head, 0.06);
    dir(&N, P_U, P->u, 0.15); if (P->has_ways) { dir(&N, P_HU, P->hu, 0.15); dir(&N, P_CU, P->cu, 0.15); }
    if (len(V(P->side)) > 0.5) dir(&N, P_SIDE, P->side, 0.15);
    dir(&N, P_F, P->f, 0.15); dir(&N, P_GAZE, P->gaze, 0.15); if (P->has_look) { dir(&N, P_LOOK, P->look, 1.0); dir(&N, P_HSIDE, P->hside, 0.15); }
    /* what is held moves as one piece, and the hands that are on it go with it */
    for (i = 0; i < P->n_props; i++) {
      cm_prop_pose *p = &P->prop[i];
      held_t *h = &held[n_held++];
      int q = P_PROPS + 3 * i;
      if (E->kind[i] != p->kind) { E->kind[i] = p->kind; for (j = 0; j < 3; j++) E->at[q + j].n = -9; }
      h->g = V(p->grip); h->d = V(p->dir); h->u = V(p->up); h->s = cross(h->d, h->u);
      h->G = part(&N, q, h->g, 0.10, 20, snap); h->D = whole(part(&N, q + 1, h->d, 0.3, 20, snap)); h->U = whole(part(&N, q + 2, h->u, 0.3, 20, snap));
      h->U = whole(sub(h->U, mul(h->D, dot(h->U, h->D)))); h->S = cross(h->D, h->U);
    }
    if (P->has_carry) {
      held_t *h = &held[n_held];
      h->g = V(P->carry.c); h->d = V(P->carry.f); h->u = V(P->carry.u); h->s = V(P->carry.side);
      h->D = whole(part(&N, P_CARRY, h->d, 0.3, 20, snap)); h->U = whole(part(&N, P_CARRY + 1, h->u, 0.3, 20, snap)); h->G = part(&N, P_CARRY + 2, h->g, 0.10, 20, snap);
      h->U = whole(sub(h->U, mul(h->D, dot(h->U, h->D)))); h->S = cross(h->D, h->U); if (dot(h->S, h->s) < 0) h->S = mul(h->S, -1);
    }
    /* a scabbard goes with the hips; as long as the blade's point is in it, with the blade, and so does the hand that holds it */
    if (P->has_sheath) {
      cm_sheath_pose *q = &P->sheath;
      double a0 = 0;
      hs.g = V(q->o); hs.d = V(q->dir); hs.u = V(q->up); hs.s = cross(hs.d, hs.u); hs.G = add(hs.g, sub(V(P->base.root), root0)); hs.D = hs.d; hs.U = hs.u; mouth = add(hs.g, mul(hs.d, 0.03));
      if (P->n_props) { v3 y = sub(V(P->prop[0].muzzle), hs.g); a0 = dot(y, hs.d); a0 = cm_smooth(0, 0.15, a0) * (1 - cm_smooth(0.03, 0.08, len(sub(y, mul(hs.d, a0))))); }
      if (a0 > 0) {
        v3 m = moved(&held[0], hs.g);
        hs.G = add(mul(hs.G, 1 - a0), mul(m, a0)); hs.D = whole(add(mul(hs.D, 1 - a0), mul(sub(moved(&held[0], add(hs.g, hs.d)), m), a0)));
        hs.U = add(mul(hs.U, 1 - a0), mul(sub(moved(&held[0], add(hs.g, hs.u)), m), a0));
      }
      hs.U = whole(sub(hs.U, mul(hs.D, dot(hs.U, hs.D)))); hs.S = cross(hs.D, hs.U);
      put(q->end, add(hs.G, mul(hs.D, len(sub(V(q->end), hs.g))))); put(q->o, hs.G); put(q->dir, hs.D); put(q->up, hs.U);
    }
    for (i = 0; i < 2; i++) {
      cm_arm_pose *a = &P->arm[i];
      v3 h0 = V(a->hand), h, m = h0;
      double on = 0, d, w;
      put(a->shoulder, part(&N, P_ARMS + 3 * i, V(a->shoulder), 0.08, 20, snap)); put(a->elbow, part(&N, P_ARMS + 3 * i + 1, V(a->elbow), 0.12, 20, snap));
      h = part(&N, P_ARMS + 3 * i + 2, h0, 0.12, 20, snap);
      for (j = 0; j < P->n_props; j++) {
        const cm_prop_pose *p = &P->prop[j];
        d = len(sub(h0, V(p->grip))); if (i && p->has_fore) d = fmin(d, len(sub(h0, V(p->fore)))); if (i) d = fmin(d, len(sub(h0, V(p->mag_b))));
        w = 1 - cm_clamp((d - 0.03) / 0.09, 0, 1); if (w > on) { on = w; m = moved(&held[j], h0); }
      }
      if (P->has_carry) {      /* (size: depth, height, width) */
        v3 y = sub(h0, V(P->carry.c));
        d = fabs(fabs(dot(y, V(P->carry.side))) - P->carry.size[2] / 2) + fmax(0, fabs(dot(y, V(P->carry.f))) - P->carry.size[0] / 2) + fmax(0, fabs(dot(y, V(P->carry.u))) - P->carry.size[1] / 2);
        w = 1 - cm_clamp((d - 0.03) / 0.09, 0, 1); if (w > on) { on = w; m = moved(&held[n_held], h0); }
      }
      if (P->has_sheath && P->sheath.held > 0 && i) { d = len(sub(h0, mouth)); w = 1 - cm_clamp((d - 0.03) / 0.09, 0, 1); if (w > on) { on = w; m = moved(&hs, h0); } }
      if (on > 0) h = add(mul(h, 1 - on), mul(m, on));
      put(a->hand, h); shift[i] = sub(h, h0);
    }
    for (i = 0; i < P->n_props; i++) {
      cm_prop_pose *p = &P->prop[i];
      const held_t *h = &held[i];
      put(p->o, moved(h, V(p->o))); put(p->muzzle, moved(h, V(p->muzzle))); put(p->body, moved(h, V(p->body))); put(p->grip_low, moved(h, V(p->grip_low)));
      if (p->has_fore) put(p->fore, moved(h, V(p->fore)));
      put(p->mag_a, moved(h, V(p->mag_a))); put(p->mag_b, moved(h, V(p->mag_b))); put(p->grip, h->G); put(p->dir, h->D); put(p->up, h->U);
    }
    if (P->has_carry) { const held_t *h = &held[n_held]; put(P->carry.c, h->G); put(P->carry.f, h->D); put(P->carry.u, h->U); put(P->carry.side, h->S); }
    if (P->has_item) put(P->item.c, add(V(P->item.c), shift[P->item.hand ? 1 : 0]));
  }
}
