# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""CLIo Motion in Python: what is particular to people.  How a foot travels through its swing, a person's own way of
moving (a seed), what changes from one step to the next, and where a person looks.  A port of the section 'People' in
js/core.js; the sources of its numbers are in notes/life-and-models.md.

    set_seed(S, 7)                       # this body's own habits; 0: none, the average person
    style = dict(STYLE, life=1.0)        # 0: every stride the same (a clip that loops); 1: as people are
    step(S, ch, {"look": [x, y, z]}, style, ...)    # look at a point, without aiming at it
"""
from __future__ import annotations

import math

from .kernel import Spring, clamp, decay, lerp

STRIDE, ARM, ARM_SIDE, ELBOW, ELBOW_SIDE, LEAN, TURN, CHIN, LOOK, WIDTH, BOUNCE, OUT, HIPS = range(13)
N_HABITS = 13


def humps(s, run):
    a = math.sin(math.pi * math.pow(s, lerp(0.50, 0.68, run)))
    b = math.sin(math.pi * math.pow(s, 2.7))
    return max(a, 0), max(b, 0)


def swing_up(s, run, fr):
    """How high the ball of the foot is, as a share of the leg, s (0..1) of the way through its swing."""
    a, b = humps(s, run)
    return lerp(0.070, clamp(0.12 + 0.10 * fr, 0, 0.40), run) * a * a * a + lerp(0.085, 0.10, run) * b * math.sqrt(b)


def swing_foot(s, run, fr):
    """How far the foot is tipped, toes down (radians)."""
    a, b = humps(s, run)
    q = a * a
    return lerp(1.05, clamp(1.15 + 0.30 * fr, 0, 1.95), run) * q * lerp(1, q, run) - lerp(0.35, 0.25, run) * b


def rnd(S):
    S.rng = (S.rng * 1664525 + 1013904223) & 0xFFFFFFFF
    return S.rng / 4294967296


class Look:
    __slots__ = ("t", "wait", "yaw", "pitch", "eye", "head")

    def __init__(self):
        self.t = self.wait = self.yaw = self.pitch = 0.0
        self.eye = [0.0, 0.0]
        self.head = [Spring(), Spring()]


class Rest:
    __slots__ = ("t", "wait", "side", "x")

    def __init__(self):
        self.t = self.wait = 0.0
        self.side = 0
        self.x = Spring()


def set_seed(S, seed):
    """Give a body its own habits (a whole number; 0: none)."""
    S.seed = int(seed) & 0xFFFFFFFF
    S.rng = ((S.seed * 2654435761) & 0xFFFFFFFF) ^ 0x5bd1e995
    S.habit = [0.0] * N_HABITS
    for i in range(N_HABITS + 3):                           # (the first few of a new row are thrown away)
        x = 2 * rnd(S) - 1
        if i >= 3:
            S.habit[i - 3] = x if S.seed else 0.0
    S.vary = [0.0] * 8
    S.vary_now = [0.0] * 8
    S.look = Look()
    S.rest = Rest()
    return S


def new_step(S):
    for i in range(8):
        S.vary[i] = 0.75 * S.vary[i] + 0.66 * (2 * rnd(S) - 1)


def look_tick(S, st, dt, L):
    K, life, H = S.look, st.get("life") or 0, S.habit
    yaw = pitch = 0.0
    share = 1
    T = L["target"]
    if T:
        F = L["from"]
        yaw = clamp(math.atan2(T[2] - F[2], T[0] - F[0]), -1.35, 1.35)
        pitch = clamp(math.atan2(T[1] - F[1], math.sqrt(math.pow(T[0] - F[0], 2) + math.pow(T[2] - F[2], 2))), -0.9, 0.7)
    elif life > 0:
        K.t += dt
        if K.t >= K.wait:
            a, b, c, d = rnd(S), rnd(S), rnd(S), rnd(S)
            side = lerp(0.55, lerp(0.48, 0.30, L["run"]), L["moving"])
            if a < side:
                K.yaw = (-1 if b < 0.5 else 1) * lerp(0.25, 1.05, abs(2 * b - 1)) * (1 - 0.3 * L["run"])
                K.pitch = -0.12 + 0.28 * c
                K.wait = 0.6 + 2.4 * d
            elif a < side + 0.17:
                K.yaw = 0.3 * (b - 0.5)
                K.pitch = -0.42 - 0.18 * c
                K.wait = 0.35 + 0.6 * d
            else:
                K.yaw = 0.24 * (b - 0.5)
                K.pitch = -0.04 - 0.14 * c
                K.wait = 1.2 + 2.8 * d
            K.wait *= 1 - 0.35 * H[LOOK]
            K.t = 0.0
        yaw = life * K.yaw + clamp(0.55 * L["om"], -0.5, 0.5) * life
        pitch = life * K.pitch
        share = 0
    yaw *= L["free"]
    pitch *= L["free"]
    K.eye[0] += (yaw - K.eye[0]) * decay(45, dt)
    K.eye[1] += (pitch - K.eye[1]) * decay(45, dt)
    # the head's part of a glance: a quarter of a small one, most of a large one
    ay = abs(yaw)
    hy = 0.85 * ay if share else 0.25 * min(ay, 0.17) + 0.80 * max(ay - 0.17, 0)
    K.head[0].step(-hy if yaw < 0 else hy, 8.5, 1, dt)
    K.head[1].step((0.7 if share else 0.6) * pitch, 8.5, 1, dt)
    return K
