# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""What is carried weighs, and people go about walking in their own way: ports of the sections 'weight' and 'manners' of js/core.js.

    style["weight"] = 1                              # 0..1: how much of what he carries is felt
    ch = dict(ch, things={"rifle": {"mass": 9}}, burden={"back": 20, "body": 10}, mass=80)
    cm.manner(S, "trained man")                      # or "man", "woman", "trained woman", numbers of your own, None; and how much of it
"""
from __future__ import annotations

import math

from .kernel import Spring, clamp, decay, lerp, wrap_pi

# what the built-in things weigh (kg), what they are loaded with when full (feed), and where on them that weight is (com)
WEIGHTS = {"rifle": (3.6, 0.5, [0.40, -0.03]), "pistol": (0.8, 0.2, [0.07, -0.03]), "sword": (1.2, 0, [0.27, 0]), "shield": (4.5, 0, [0.31, 0]), "case": (6, 0, [0.21, -0.17]),
           "trolley": (14, 0, [0.30, 0.11]), "chaingun": (15, 7, [0.42, -0.06]), "sidegun": (11, 5, [0.42, -0.06]), "shotgun": (3.3, 0.4, [0.42, -0.03]),
           "launcher": (6.4, 2.6, [0.55, 0]), "flamer": (7, 2, [0.35, -0.04])}

PLAIN = {"stride": 1, "hips": 1, "turn": 1, "sway": 1, "chest": 0.5, "twist": 1, "arm": 1, "width": 1, "toes": 1, "bounce": 1, "own": 1, "out": 0, "elbow": 0, "lean": 0, "chin": 0, "fist": 0}
MANNERS = {
    "man": {"stride": 1.03, "hips": 0.88, "turn": 0.88, "sway": 1.1, "chest": -0.30, "twist": 1.0, "arm": 0.95, "width": 1.30, "toes": 1.6, "bounce": 1.0, "own": 1.0, "out": 0.10, "elbow": 0.05, "lean": 0, "chin": 0, "fist": 0.2},
    "woman": {"stride": 0.97, "hips": 1.65, "turn": 1.35, "sway": 1.5, "chest": 0.85, "twist": 1.2, "arm": 1.12, "width": 0.80, "toes": 0.7, "bounce": 0.95, "own": 1.0, "out": -0.03, "elbow": 0.02, "lean": -0.01, "chin": 0, "fist": 0},
    "trained man": {"stride": 1.06, "hips": 0.72, "turn": 0.88, "sway": 1.35, "chest": -0.75, "twist": 1.35, "arm": 0.95, "width": 1.60, "toes": 2.2, "bounce": 0.95, "own": 0.5, "out": 0.24, "elbow": 0.16, "lean": -0.04, "chin": 0.03, "fist": 0.55},
    "trained woman": {"stride": 1.03, "hips": 1.35, "turn": 1.20, "sway": 1.2, "chest": 0.40, "twist": 1.25, "arm": 1.05, "width": 0.95, "toes": 0.9, "bounce": 0.95, "own": 0.5, "out": 0.06, "elbow": 0.10, "lean": -0.04, "chin": 0.03, "fist": 0.3},
}


def manner(S, who, much=1.0):
    """How somebody goes about walking: a name of MANNERS, a dict with some of PLAIN's numbers, or None; much: how much of it (1.5: more than all)."""
    W = MANNERS[who] if isinstance(who, str) else who
    S.manner = {k: lerp(v, W[k] if W.get(k) is not None else v, much) for k, v in PLAIN.items()} if W else None
    return S


def thing(ch, kind):
    """The numbers of a thing as this character has it: ``ch["things"][kind]`` over the built-in ones."""
    from .body import PROPS
    D, T = PROPS[kind], (ch.get("things") or {}).get(kind)
    if not T:
        return D
    o = dict(D)
    o.update((k, v) for k, v in T.items() if v is not None)
    o["was"] = D["mass"] + (D.get("feed") or 0)
    return o


def lighter(D, st):
    """A lighter gun of the same power kicks harder."""
    w = st.get("weight") or 0
    return lerp(1, clamp(D["was"] / (D["mass"] + (D.get("feed") or 0)), 0.2, 4), w) if w > 0 and D.get("was") else 1


def heft(ch, S, i, kind):
    """What it weighs with what is left in it."""
    D = thing(ch, kind)
    feed = D.get("feed") or 0
    return (D.get("mass") or 0) + feed * (clamp((S.ammo[i] or 0) / D["rounds"], 0, 1) if D.get("rounds") and S.ammo else 1 if feed else 0)


def swinging(ch, S, i, kind):
    """How hard it is to swing round, held at its grip (kg m2)."""
    D = thing(ch, kind)
    a = (D["com"][0] if D.get("com") else 0.45 * D["len"]) - D["grip"][0]
    return heft(ch, S, i, kind) * (a * a + D["len"] * D["len"] / 12)


class Load:
    def __init__(self):
        self.m, self.x, self.z = Spring(), Spring(), Spring()
        self.hands = self.q = self.lean = self.side = 0.0
        self.hold = None


def feel_load(S, ch, st, dt):
    """What he carries, by where it was at the last step: how heavy it is for him, and how he has to lean against it."""
    if S.load is None:
        S.load = Load()
    F, w, P = S.load, st["weight"], S.had
    m = x = z = h = 0.0
    mb, k, B = ch.get("mass") or 75, ch["L"] / 0.92, ch.get("burden")
    if P:
        r = P["root"]
        for e, p in enumerate(P.get("props") or []):
            D = thing(ch, p["kind"])
            g = heft(ch, S, e, p["kind"]) * (0.12 if p["kind"] == "trolley" else 1)
            c = D.get("com") or [0.45 * D["len"], 0]
            m += g
            if p["stow"] < 0.5:
                h = max(h, g)
            x += g * (p["o"][0] + p["dir"][0] * c[0] + p["up"][0] * c[1] - r[0])
            z += g * (p["o"][2] + p["dir"][2] * c[0] + p["up"][2] * c[1] - r[2])
        if P.get("carry") and S.carry and S.carry["held"]:
            cm = S.carry.get("mass") or 0
            m += cm
            h = max(h, cm)
            x += cm * (P["carry"]["c"][0] - r[0])
            z += cm * (P["carry"]["c"][2] - r[2])
    if B:
        m += (B.get("back") or 0) + (B.get("body") or 0)
        x -= 0.20 * k * (B.get("back") or 0)
    om = 7 / math.sqrt(k)
    F.m.step(m, om, 1, dt)
    F.x.step(x, om, 1, dt)
    F.z.step(z, om, 1, dt)
    F.hands += (h - F.hands) * decay(8, dt)
    # the trunk, head and arms are some 55 % of the body, their middle a third of a metre above the hips: that is what there is to balance with
    arm = 0.55 * mb * 0.36 * k
    F.q = w * clamp(F.m.x / mb, 0, 1.5)
    F.lean = -0.24 * math.tanh(0.60 * w * F.x.x / arm / 0.24)
    F.side = -0.17 * math.tanh(0.60 * w * F.z.x / arm / 0.17)
    return F


def hold_on(S, ch, st, dt, at, hd, m, firm):
    """What is in the hands against the body that holds it: ``o``, how far it is from its place (forward, up, right), and ``r``, the same for the
    way it points (up, right).  at: where the shoulders are in the world; hd: which way they face."""
    F, w, k = S.load, st["weight"], ch["L"] / 0.92
    H = F.hold
    if H is None:
        F.hold = {"at": at, "hd": hd, "v": None, "yv": 0.0, "a": [0.0, 0.0, 0.0], "ya": 0.0, "o": [0.0, 0.0, 0.0], "d": [0.0, 0.0, 0.0], "r": [0.0, 0.0], "e": [0.0, 0.0]}
        return F.hold
    v = [(at[i] - H["at"][i]) / dt for i in range(3)]
    yv = wrap_pi(hd - H["hd"]) / dt
    H["at"], H["hd"] = at, hd
    if H["v"] is None or math.sqrt(sum((v[i] - H["v"][i]) ** 2 for i in range(3))) > 6:
        H["v"], H["yv"] = v, yv
        return H
    kd = decay(45, dt)
    a, o, d, r, e = H["a"], H["o"], H["d"], H["r"], H["e"]
    for i in range(3):
        a[i] += (clamp((v[i] - H["v"][i]) / dt, -40, 40) - a[i]) * kd
    H["ya"] += (clamp((yv - H["yv"]) / dt, -60, 60) - H["ya"]) * kd
    H["v"], H["yv"] = v, yv
    # two arms and a shoulder hold a rifle to some 2.5 swings a second, a chaingun to one and a bit
    om, ze = 26 / math.sqrt(1 + m / 2.5) / math.sqrt(k) * (1 + 0.5 * firm), 0.45 + 0.15 * firm
    c, s = math.cos(hd), math.sin(hd)
    fr = [a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c]
    n = max(1, math.ceil(dt * 90))
    t = dt / n
    for _ in range(n):
        for i in range(3):
            d[i] += (-om * om * o[i] - 2 * ze * om * d[i] - 0.55 * w * fr[i]) * t
            o[i] += d[i] * t
        for i in range(2):
            e[i] += (-om * om * r[i] - 2 * ze * om * e[i] - w * (0.5 * H["ya"] if i else 0.3 * fr[1] / k)) * t
            r[i] += e[i] * t
    return H


def within(x, most):
    return most * math.tanh(x / most)
