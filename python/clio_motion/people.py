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

from .kernel import G, Spring, clamp, decay, frac, lerp, smooth

STRIDE, ARM, ARM_SIDE, ELBOW, ELBOW_SIDE, LEAN, TURN, CHIN, LOOK, WIDTH, BOUNCE, OUT, HIPS = range(13)
N_HABITS = 13


def humps(s, run):
    a = math.sin(math.pi * math.pow(s, lerp(0.40, 0.68, run)))
    b = math.sin(math.pi * math.pow(s, lerp(2.1, 2.7, run)))
    return max(a, 0), max(b, 0)


def swing_up(s, run, fr):
    """How high the ball of the foot is, as a share of the leg, s (0..1) of the way through its swing."""
    a, b = humps(s, run)
    return lerp(0.046, clamp(0.12 + 0.10 * fr, 0, 0.40), run) * a * a * a + lerp(0.020, 0.10, run) * b * math.sqrt(b)


def swing_on(s, run):
    """How far along the foot is, 0 to 1: it leaves slowly, is quickest half-way, and is all but still when it lands."""
    return s * (lerp(0.15, 0.20, run) + s * (lerp(3.5, 1.54, run) + s * (lerp(-3.55, 0.02, run) + s * lerp(0.9, -0.76, run))))


def swing_foot(s, run, fr, start, on, to, own):
    """How far the foot is tipped, toes down (radians): from what it was at lift-off (start, still rising by `on` a
    swing) to what it lands with (to)."""
    more = on * s * (1 - 5 * s) * (1 - 5 * s) if s < 0.2 else 0
    w = lerp(start + more, to * lerp(1.2, 1, smooth(0.88, 1, s)), smooth(0.05, 0.90, s))
    if run <= 0:
        return w
    a, b = humps(s, 1)
    q = a * a
    r = (start + more) * (1 - smooth(0, 0.3, s)) + own * (clamp(1.15 + 0.30 * fr, 0, 1.95) * q * q - 0.25 * b) + to * smooth(0.7, 1, s)
    return lerp(w, r, run)


def heel_up(behind, most, moving):
    """The heel of a walker's planted foot: how far it has come up (radians) when the hip is so far (in legs) in front of
    the ball, of the most it will be in this stride."""
    return 0.075 * moving * smooth(-0.15, 0.08, behind) + 1.15 * math.pow(clamp(behind / most, 0, 1.1), 2.4)


# a person at ease stands with the ankles under the hips and the legs nearly straight: the feet are that much further
# forward for each bit the hips are higher
EASY = 1.3


def toe_roll(behind, most):
    """And then the foot goes over its toes: how much of the toes' length the ball of the foot is off the ground by."""
    return 0.60 * smooth(0.80, 1.05, behind / most)


def hips_at(ch, stride):
    """How high a walker's hips are above the ground: in the middle, and half the way between lowest and highest."""
    g = ch["legs"][0]
    n, ah = g["upper"] + g["lower"], g["foot"]["ah"]
    x = min(0.23 * stride, 0.5 * n)
    hi = ah + 0.992 * n
    lo = ah + 0.020 * n + math.sqrt(0.994 * n * n - x * x)
    return 0.5 * (hi + lo) - g["attach"][1], max(0.5 * (hi - lo), 0)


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


class Tread:
    """Stairs, as a person feels them once a step: the edges ahead (where, how much up or down, the height before), the
    depth of the treads and the height of the steps, how many are taken in a stride, up (1) or down (-1), the way the
    ground slopes; how much the body is on stairs, eased; what speed it has gained going down; how far its steps are off
    the treads."""
    __slots__ = ("edges", "deep", "rise", "many", "way", "slope", "on", "push", "off")

    def __init__(self):
        self.edges = []
        self.deep = self.rise = self.slope = self.on = self.push = self.off = 0.0
        self.many = 1
        self.way = 0


def feel(S, terrain, L, most):
    """What lies ahead: 40 places along the way; a drop or a face higher than most legs is no step."""
    T = S.tread
    x0 = S.x - 0.45 * L
    st = 0.04 * L * (1 + 0.6 * clamp(S.v / (1.4 * math.sqrt(G * L)), 0, 1))
    h = [terrain(x0 + i * st) for i in range(40)]
    e = []
    for i in range(1, 40):
        d = h[i] - h[i - 1]
        if abs(d) < 0.07 * L or abs(d) > most * L:
            continue
        a = x0 + (i - 1) * st
        b = a + st
        for _ in range(6):
            m = 0.5 * (a + b)
            hm = terrain(m)
            if abs(hm - h[i - 1]) < abs(hm - h[i]):
                a = m
            else:
                b = m
        e.append((0.5 * (a + b), d, h[i - 1]))
    total = way = up = 0.0
    n = 0
    for i in range(1, len(e)):
        w = e[i][0] - e[i - 1][0]
        if e[i][1] * e[i - 1][1] > 0 and 0.18 * L < w < 0.75 * L and e[i - 1][0] < S.x + 0.85 * L + 0.09 * S.v * S.v:
            total += w
            n += 1
            way += e[i][1]
            up += abs(e[i][1]) + abs(e[i - 1][1])
    T.edges = e
    T.deep = total / n if n else 0.0
    if n:
        T.rise = 0.5 * up / n
    T.way = (1 if way > 0 else -1) if n else 0
    j = math.floor(0.9 * L / st + 0.5)
    T.slope = clamp((h[j] - h[0]) / (j * st), -1, 1)
    if any(abs(h[i] - h[i - 1]) > most * L for i in range(1, j + 1)):      # (from half a leg behind to half a leg ahead)
        T.slope = 0.0


def on_tread(T, x, F, way, L):
    """Where on the treads a foot that would come down at x is to go: with the ball near the edge going down, and well on going up."""
    lo, hi = -1e9, 1e9
    for e in T.edges:
        if e[0] <= x:
            lo = max(lo, e[0])
        else:
            hi = min(hi, e[0])
    a = lo + (F["fb"] + F["hb"] + 0.02 * L if way < 0 else 0.09 * L)
    b = hi - (0.3 * F["toe"] if way < 0 else F["toe"] + 0.045 * L)
    return (b if way < 0 else 0.5 * (a + b)) if a > b else clamp(x, a, b)


def pick_tread(T, x, F, way, L, other):
    """Which tread: the one nearest to where the foot would come down, but as many treads on from the other foot as are
    taken in a stride, where that is not much more than a tread away from it."""
    a = on_tread(T, x, F, way, L)
    if not T.deep or other is None:
        return a
    for _ in range(2):
        m, lo, hi = 0, -1e9, 1e9
        for e in T.edges:
            if e[0] <= a:
                lo = max(lo, e[0])
                m += e[0] > other
            else:
                hi = min(hi, e[0])
        if m == T.many or (m > T.many and lo < -1e8) or (m < T.many and hi > 1e8):
            break
        b = on_tread(T, lo - 1e-3 * L if m > T.many else hi + 1e-3 * L, F, way, L)
        if abs(b - x) > 1.3 * T.deep:
            break
        a = b
    return a


def over_edges(T, x, F, L):
    """How high a foot on its way over the treads has to be at x: up before the edge, down only when the heel is past it."""
    y = -1e9
    for at, d, h in T.edges:
        if at - 0.30 * L < x < at + (0 if d > 0 else F["fb"] + F["hb"]):
            y = max(y, h + (d + 0.04 * L) * smooth(at - 0.30 * L, at - 0.8 * F["toe"], x) if d > 0 else h + d * smooth(at + 0.02 * L, at + F["fb"] + F["hb"], x))
    return y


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
    n = max(8, len(S.legs))
    S.beat = Beat(n)
    for i in range(n):
        x = 2 * rnd(S) - 1
        S.beat.own[i] = x if S.seed else 0.0
    return S


class Beat:
    """The rhythm of the steps: the pace now, how it drifts, and for each leg how much sooner or later it steps, by habit,
    next time and now, how far beside its place it comes down and how high it is lifted."""

    __slots__ = ("on", "k", "slow", "own", "to", "off", "at", "high")

    def __init__(self, n=8):
        self.on, self.k, self.slow = False, 1.0, [0.0, 0.0]
        self.own, self.to, self.off, self.high = [0.0] * n, [0.0] * n, [0.0] * n, [0.0] * n
        self.at = [(0.0, 0.0)] * n


def new_beat(S, i):
    """A foot has come down: when, where and how its next step will differ (see the reference, js/core.js)."""
    b = S.beat
    if i < 2:                                               # (twice a stride, however many legs)
        b.slow[0] = 0.90 * b.slow[0] + 0.755 * (2 * rnd(S) - 1)
        b.slow[1] = 0.985 * b.slow[1] + 0.30 * (2 * rnd(S) - 1)
    b.to[i] = 0.008 * b.own[i] + 0.014 * (2 * rnd(S) - 1)
    x = 2 * rnd(S) - 1
    b.at[i] = (x, 2 * rnd(S) - 1)
    b.high[i] = 2 * rnd(S) - 1


def loose_of(ch):
    n = len(ch["legs"])
    return ch.get("loose") or (0.85 if ch.get("human") else 1.2 if n < 4 else 1.5 if n == 4 else 2)


def beat(ch, S, gp, life, dt):
    """No body keeps time like a clock: the pace drifts, and each step comes a little sooner or later than its turn."""
    b, n, a = S.beat, len(ch["legs"]), life * loose_of(ch) * (1 - S.tread.on)      # (on stairs the treads set the time)
    if not n or (a <= 0 and not b.on):
        return
    b.on = True
    kd = decay(4.5 / gp["period"], dt)
    b.k += (1 + 0.015 * a * (b.slow[0] + b.slow[1] - (0 if ch.get("human") else 1.2)) - b.k) * kd
    k = b.k if ch.get("human") else min(b.k, 1)             # (never longer than legs that were measured to reach so far)
    gp["period"] *= k
    gp["stride"] *= k
    for i in range(n):
        b.off[i] += (a * b.to[i] - b.off[i]) * kd
        gp["phases"][i] = frac(gp["phases"][i] + b.off[i] + 1)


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
