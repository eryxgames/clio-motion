# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Blows with a blade (js/core.js, SWINGS and what follows it), and where a gun's shots come out.

A cut lies in a plane that has straight ahead in it and leans over to the right by ``plane`` (radians; less than nothing: to the left).  In it the
blade turns from ``a`` to ``b`` and the arm, a little ahead of it, from ``arm[0]`` to ``arm[1]`` about ``c``, the hand ``r`` from there: so the edge
goes first, all the way.  A thrust goes along its own line, ``way``.  ``wind``, ``cut``, ``back``: seconds to wind up, to cut, to come back;
``lands``: when it does, as a share of the cut.  He winds up with hips and shoulders (``hips``, ``turn``, ``lean``) and lets them go in that
order; the hips go ``on`` with it and the right foot comes down that far ahead (``foot``).  ``room``: how far the shield gets out of the way."""

from __future__ import annotations

import math

from . import weight
from .kernel import clamp, lerp, smooth

SWINGS = {
    "slash": {"wind": 0.36, "cut": 0.46, "back": 0.46, "lands": 0.64, "plane": 0.85, "a": 2.25, "b": -1.05, "arm": [1.75, -0.85], "r": [0.34, 0.5, 0.4], "c": [0.04, -0.04, 0.1],
              "hips": [-0.48, 0.42], "turn": [0.7, -0.48], "lean": [-0.05, 0.14], "on": 0.27, "foot": 0.42, "pole": [-0.3, -0.5, 1], "room": [-0.16, -0.02, -0.15, 0.36, 0.7]},
    "chop": {"wind": 0.4, "cut": 0.44, "back": 0.46, "lands": 0.68, "plane": 0.1, "a": 2.45, "b": -0.55, "arm": [1.95, -0.55], "r": [0.42, 0.51, 0.44], "c": [0.03, 0.02, 0.14],
             "hips": [-0.28, 0.28], "turn": [0.32, -0.28], "lean": [-0.1, 0.2], "on": 0.28, "foot": 0.44, "pole": [0.2, -0.3, 1], "room": [-0.06, 0, -0.04, 0.36, 0.7]},
    "backhand": {"wind": 0.36, "cut": 0.44, "back": 0.44, "lands": 0.62, "plane": -0.95, "a": 2.1, "b": -0.95, "arm": [1.55, -0.75], "r": [0.34, 0.5, 0.42], "c": [0.16, -0.06, 0.04],
                 "hips": [0.34, -0.3], "turn": [-0.6, 0.42], "lean": [0.02, 0.12], "on": 0.23, "foot": 0.36, "pole": [0.2, -0.8, 0.8], "room": [0.07, -0.3, -0.05, 0, 0.27]},
    "thrust": {"wind": 0.32, "cut": 0.28, "back": 0.48, "lands": 0.85, "r": [0, 0.58, 0.58], "from": [-0.06, -0.1, 0.24], "way": [1, -0.02, -0.1],
               "hips": [-0.34, 0.42], "turn": [0.45, -0.62], "lean": [-0.02, 0.2], "on": 0.36, "foot": 0.56, "pole": [-0.6, -0.8, 0.7], "room": [-0.08, 0, -0.08, 0.25, 0.5]},
}


class Blow:
    """What a blow does to hips and feet, and where everything was at the last step, for the next blow to begin there."""

    __slots__ = ("q", "hy", "v", "f", "heel", "hy1", "x1", "v1", "l1", "f1", "u1", "k1", "rm", "pole", "fought", "blade")

    def __init__(self, spring):
        self.q = spring()                                    # how much he stands ready for the next one, his left foot ahead
        self.hy = 0.0                                        # the hips' turn (right side forward)
        self.v = 0.0                                         # how fast the body goes on (m/s), where it does not come back
        self.f = [[0.0, 0.0], [0.0, 0.0]]                    # where each foot belongs from its usual place (right, left: forward, to the right)
        self.heel = [0.0, 0.0]
        self.rm, self.pole, self.fought, self.blade = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], 0.0, None
        self.rest()

    def rest(self):
        self.hy1 = self.x1 = self.v1 = self.l1 = self.f1 = self.u1 = self.k1 = 0.0
        self.rm = [0.0, 0.0, 0.0]


def _add(a, b):
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def _mul(a, s):
    return [a[0] * s, a[1] * s, a[2] * s]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _len(a):
    return math.sqrt(_dot(a, a))


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _lerp3(a, b, t):
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]


def _about_y(v, a):
    c, s = math.cos(a), math.sin(a)
    return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]


def cut_at(K, s):
    """Where hand and blade are, ``s`` of the way through the cut (0..1): the hand from the point between his shoulders, the way the blade points, its back."""
    w = s * s * (3 - 2 * s)
    r = lerp(K["r"][0], K["r"][1], smooth(0, K["lands"], s)) if s < K["lands"] else lerp(K["r"][1], K["r"][2], smooth(K["lands"], 1, s))
    if K.get("way"):
        d = _mul(K["way"], 1 / _len(K["way"]))
        n = _cross([0, 0, 1], d)
        return _add(K["from"], _mul(d, K["r"][1] * w)), d, _mul(n, 1 / _len(n))
    v = math.pow(s, 1.2)
    th, ph = lerp(K["a"], K["b"], v * v * (3 - 2 * v)), lerp(K["arm"][0], K["arm"][1], w)
    e = [0.0, math.cos(K["plane"]), math.sin(K["plane"])]
    return (_add(K["c"], _add([r * math.cos(ph), 0.0, 0.0], _mul(e, r * math.sin(ph)))), _add([math.cos(th), 0.0, 0.0], _mul(e, math.sin(th))),
            _add([-math.sin(th), 0.0, 0.0], _mul(e, math.cos(th))))


def turn_to(d0, n0, d1, n1, s):
    """``s`` of the way from one bearing (two directions at right angles) to another, the short way round."""
    r0, r1 = _cross(d0, n0), _cross(d1, n1)
    c = clamp((_dot(d0, d1) + _dot(n0, n1) + _dot(r0, r1) - 1) / 2, -1, 1)
    a = _mul(_add(_add(_cross(d0, d1), _cross(n0, n1)), _cross(r0, r1)), 0.5)
    l = _len(a)
    an = s * math.atan2(l, c)
    if l < 1e-7:
        if c > 0:
            return list(d1), list(n1)
        a, l = n0, 1.0
    a = _mul(a, 1 / l)

    def by(v):
        q = _dot(a, v) * (1 - math.cos(an))
        return _add(_add(_mul(v, math.cos(an)), _mul(_cross(a, v), math.sin(an))), _mul(a, q))
    return by(d0), by(n0)


def prop_by(kind, g, d, n, ch):
    """A thing from the way it points (``d``), its up (``n``) and where its grip is."""
    D = weight.thing(ch, kind)
    o = _sub(g, _add(_mul(d, D["grip"][0]), _mul(n, D["grip"][1])))

    def pt(a):
        return _add(o, _add(_mul(d, a[0]), _mul(n, a[1])))
    return {"kind": kind, "o": o, "muzzle": pt([D["len"], 0]), "body": pt([D["body"], 0]), "grip": pt(D["grip"]), "gripLow": pt(D["gripLow"]),
            "fore": pt(D["fore"]) if D["fore"] else None, "magA": pt(D["magA"]), "magB": pt(D["magB"]), "dir": d, "up": n, "flash": 0, "stow": 0, "work": 0.0, "load": 0}


def muzzles(ch, w, every=False):
    """Where the shots of the thing ``w`` (of ``pose["props"]``) come out: the ends of the barrels the last one went through, or of every one it has
    (``bores`` in ``ch["things"]``: along it, up, to the right; ``salvo``: how many go off together)."""
    D = weight.thing(ch, w["kind"])
    L = D.get("bores")
    if not L:
        return [list(w["muzzle"])]
    r = _cross(w["dir"], w["up"])
    n = len(L) if every else min(D.get("salvo") or 1, len(L))
    return [_add(w["o"], _add(_mul(w["dir"], b[0]), _add(_mul(w["up"], b[1]), _mul(r, b[2]))))
            for b in (L[i if every else ((w.get("bore") or 0) + i) % len(L)] for i in range(n))]


def ready(S, a, g, k, blade, dt):
    """How he stands between two blows: his left foot ahead, the hips turned away a little."""
    bl = S.bl
    swings = bool(a) and a["name"] == "swing"
    bl.fought = 2.4 if swings else max(0, bl.fought - dt)
    if not swings or a["T"] > SWINGS[a["kind"]]["wind"] + SWINGS[a["kind"]]["cut"]:
        bl.q.step(1 if blade and (S.block.x > 0.2 or bl.fought > 0) else 0, 9 / k, 1, dt)
    bl.v = 0.0
    bl.hy = -0.12 * bl.q.x - 0.18 * g
    bl.heel = [0.0, 0.0]
    bl.f = [[-0.17 * bl.q.x, 0.03 * bl.q.x], [0.13 * bl.q.x, -0.03 * bl.q.x]]
    S.act_crouch = max(S.act_crouch, 0.10 * bl.q.x)


def begin(S, ch, st, swing, k):
    """One blow: ``{"kind": "slash" | "chop" | "backhand" | "thrust", "pace": 1, "go": False}``.  It begins where the last one ended."""
    kind = swing.get("kind") if swing.get("kind") in SWINGS else "slash"
    pc = clamp(swing.get("pace") or 1, 0.3, 3)
    lag = math.pow(weight.swinging(ch, S, 0, "sword") / 0.138, 0.27)      # (what is harder to turn is slower)
    K, bl = SWINGS[kind], S.bl
    per = k * lerp(1, clamp(lag, 0.7, 1.8), st.get("weight") or 0) / pc
    B = bl.blade
    return {"name": "swing", "kind": kind, "t": 0.0, "T": 0.0, "per": per, "dur": (K["wind"] + K["cut"] + K["back"]) * per, "done": False, "live": False, "go": bool(swing.get("go")),
            "still": S.standing, "from": (list(B[0]), list(B[1]), list(B[2])) if B else None, "y": 0.0, "prevTip": None,
            "tw0": S.ac_tw or 0, "hy0": bl.hy1, "x0": bl.x1, "v0": bl.v1, "l0": bl.l1, "foot": bl.f1, "u0": bl.u1, "rm": list(bl.rm), "k0": bl.k1, "pole": list(bl.pole)}


def strike(S, a, AC, k, dt):
    """Load the rear leg, step, and let go from below upwards: the hips turn first, then the shoulders, then the arm, and last the blade.
    The foot comes down as the blade is at its fastest, and is what the blow is braked against."""
    bl, K = S.bl, SWINGS[a["kind"]]
    T = a["T"] = a["t"] / a["per"]
    w1 = K["wind"]
    c1 = w1 + K["cut"]
    e1 = c1 + K["back"]
    hit = w1 + K["lands"] * K["cut"]
    still = 1 if a["still"] and S.standing else 0.3
    r1 = smooth(c1 + 0.04, e1, T)
    g1, g2, g3 = smooth(w1 - 0.12, hit - 0.09, T), smooth(w1 - 0.05, hit + 0.02, T), smooth(w1 - 0.14, hit + 0.02, T)
    a["live"] = w1 + 0.25 * K["cut"] < T < c1
    AC["hit"] = g2 * (1 - r1)
    AC["wind"] = smooth(0, w1, T) * (1 - g2)
    bl.hy = bl.hy1 = lerp(lerp(lerp(a["hy0"], K["hips"][0], smooth(0, 0.8 * w1, T)), K["hips"][1], g1), 0, r1) + bl.hy * r1
    AC["tw"] = lerp(lerp(lerp(a["tw0"], K["turn"][0], smooth(0, 0.95 * w1, T)), K["turn"][1], g2), 0, r1)
    AC["lean"] = bl.l1 = lerp(lerp(lerp(a["l0"], K["lean"][0], smooth(0, w1, T)), K["lean"][1], g2), 0, r1)
    xw = bl.x1
    x1 = lerp(lerp(a["x0"] + a["v0"] * T * (1 - smooth(0, 0.16, T)), -0.04 * still, smooth(0, w1 - 0.10, T)), K["on"] * still, g3)
    bl.x1 = x1 * (1 - r1)
    bl.v1 = (bl.x1 - xw) / dt * a["per"]
    S.act_back = -bl.x1 * k
    S.act_crouch = max(S.act_crouch, 0.10 + 0.08 * AC["hit"])
    bl.heel[1] = bl.u1 = lerp(a["u0"] * (1 - smooth(0, 0.8 * w1, T)), 0.38 * still, g2) * (1 - r1)
    bl.f1 = K["foot"] if w1 - 0.09 < T < c1 + 0.10 else a["foot"] if T < w1 else 0
    if bl.f1 and a["still"]:
        bl.f[0] = [bl.f1, 0.02]
    if a["go"] and a["still"] and T > c1:                    # (so far that the right foot is where it belongs in his stance, and the left one steps up past it)
        x = T - c1 - 0.04
        bl.v = (K["foot"] + 0.17) * k * 6 * (x * (e1 - T) / math.pow(e1 - c1 - 0.04, 3) if x > 0 and T < e1 else 0) / a["per"]


def shield_room(S, act):
    """How far the shield gets out of the way of a blow: forward, up, to the right."""
    K = SWINGS[act["kind"]]
    c1, R = K["wind"] + K["cut"], K["room"]
    S.bl.rm = _mul(_lerp3(_mul(act["rm"], 1 - smooth(0, 0.8 * K["wind"], act["T"])), R, smooth(R[3], R[4], act["T"])), 1 - smooth(c1 + 0.12, c1 + K["back"], act["T"]))
    return S.bl.rm


def swung(S, ch, chest, u, tws, twd, twp, w, act):
    """The sword in a blow (``act``, or None).  Its way is laid where he faces, and not where his shoulders have turned to by then (they are turned later, all
    together: here it is turned back by as much).  Between blows this only keeps in mind where it is.  Gives the sword, how far the shoulder goes with the
    arm, and where the elbow points (how much, and which way)."""
    d1, n1, p1 = twd(w["dir"], tws), twd(w["up"], tws), _sub(twp(w["grip"], chest, tws), chest)
    give = pole = None
    if act:
        K, t2, tf, T, A = SWINGS[act["kind"]], act["T"], S.twist.x, ch["torso"], ch["arms"]
        c2 = K["wind"] + K["cut"]
        ap, ad, an = (_about_y(v, tf) for v in cut_at(K, clamp((t2 - K["wind"]) / K["cut"], 0, 1)))
        if t2 < K["wind"]:
            if not act["from"]:
                act["from"] = (p1, d1, n1)
            s2, F0 = smooth(0, K["wind"], t2), act["from"]
            d1, n1 = turn_to(F0[1], F0[2], ad, an, s2)
            p1 = _lerp3(F0[0], ap, s2)
            y0 = act["y"] = chest[1]
        elif t2 < c2:
            p1, d1, n1, y0 = ap, ad, an, act["y"]
        else:
            s2 = smooth(c2, c2 + K["back"], t2)
            d1, n1 = turn_to(ad, an, d1, n1, s2)
            p1 = _lerp3(ap, p1, s2)
            y0 = lerp(act["y"], chest[1], s2)
        p1 = [p1[0], p1[1] + (y0 - chest[1]), p1[2]]
        pg, s0, ra, kw = twd(p1, -tws), _sub([0, 0, T["shoulderW"]], _mul(u, 0.04)), A["upper"] + A["lower"], smooth(0, 0.20, t2)
        rv = _sub(pg, s0)
        rl = _len(rv) or 1
        ke = lerp(act["k0"], 1, kw) * (1 - smooth(c2 + 0.1, c2 + K["back"], t2))
        give = _mul(rv, clamp(rl - 0.86 * ra, 0, 0.06) / rl * ke)
        r9 = _sub(rv, give)
        l9, l8, l7 = _len(r9) or 1, 0.93 * ra, 0.055 * ra
        if l9 > l8:                                          # (that comes gently to its full length)
            pg = _add(_add(s0, give), _mul(r9, (l8 + l7 * (1 - math.exp((l8 - l9) / l7))) / l9))
        S.bl.k1 = ke
        S.bl.pole = _lerp3(act["pole"], K["pole"], kw) if act["k0"] > 0 else list(K["pole"])
        pole = (ke, S.bl.pole)
        w = prop_by("sword", _add(chest, pg), twd(d1, -tws), twd(n1, -tws), ch)
    S.bl.blade = (p1, d1, n1)
    return w, give, pole
