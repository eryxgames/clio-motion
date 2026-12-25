# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Blows with a blade (js/core.js, SWINGS and what follows it), and where a gun's shots come out.

A cut lies in a plane that has straight ahead in it and leans over to the right by ``plane`` (radians; less than nothing: to the left).  In it the
blade turns from ``a`` to ``b`` and the arm, a little ahead of it, from ``arm[0]`` to ``arm[1]`` about ``c``, the hand ``r`` from there: so the edge
goes first, all the way.  A thrust goes along its own line, ``way``.  ``wind``, ``cut``, ``back``: seconds to wind up, to cut, to come back;
``lands``: when it does, as a share of the cut.  He winds up with hips and shoulders (``hips``, ``turn``, ``lean``) and lets them go in that
order; the hips go ``on`` with it and the right foot comes down that far ahead (``foot``).  ``room``: how far the shield gets out of the way;
``low``: the same where the blow goes low.  A blow may have something it goes for (``target``), is stopped by what it meets on its way (``near``),
and can be met by whoever sees it ``coming`` (``parry``)."""

from __future__ import annotations

import math

from . import weight
from .kernel import clamp, decay, lerp, smooth, wrap_pi

SWINGS = {
    "slash": {"wind": 0.36, "cut": 0.46, "back": 0.46, "lands": 0.64, "plane": 0.85, "a": 2.25, "b": -1.05, "arm": [1.75, -0.85], "r": [0.34, 0.5, 0.4], "c": [0.04, -0.04, 0.1],
              "hips": [-0.48, 0.42], "turn": [0.7, -0.48], "lean": [-0.05, 0.14], "on": 0.27, "foot": 0.42, "pole": [-0.3, -0.5, 1], "room": [-0.16, -0.02, -0.15, 0.36, 0.7], "low": [-0.04, 0.08, -0.24]},
    "chop": {"wind": 0.4, "cut": 0.44, "back": 0.46, "lands": 0.68, "plane": 0.1, "a": 2.45, "b": -0.55, "arm": [1.95, -0.55], "r": [0.42, 0.51, 0.44], "c": [0.03, 0.02, 0.14],
             "hips": [-0.28, 0.28], "turn": [0.32, -0.28], "lean": [-0.1, 0.2], "on": 0.28, "foot": 0.44, "pole": [0.2, -0.3, 1], "room": [-0.06, 0, -0.04, 0.36, 0.7]},
    "backhand": {"wind": 0.36, "cut": 0.44, "back": 0.44, "lands": 0.62, "plane": -0.95, "a": 2.1, "b": -0.95, "arm": [1.55, -0.75], "r": [0.34, 0.5, 0.42], "c": [0.16, -0.06, 0.04],
                 "hips": [0.34, -0.3], "turn": [-0.6, 0.42], "lean": [0.02, 0.12], "on": 0.23, "foot": 0.36, "pole": [0.2, -0.8, 0.8], "room": [0.07, -0.3, -0.05, 0, 0.27], "low": [-0.16, -0.42, -0.24]},
    "thrust": {"wind": 0.32, "cut": 0.28, "back": 0.48, "lands": 0.85, "r": [0, 0.58, 0.58], "from": [-0.06, -0.1, 0.24], "way": [1, -0.02, -0.1],
               "hips": [-0.34, 0.42], "turn": [0.45, -0.62], "lean": [-0.02, 0.2], "on": 0.36, "foot": 0.56, "pole": [-0.6, -0.8, 0.7], "room": [-0.08, 0, -0.08, 0.25, 0.5]},
}


class Blow:
    """What a blow does to hips and feet, and where everything was at the last step, for the next blow to begin there."""

    __slots__ = ("q", "hy", "v", "f", "heel", "hy1", "x1", "v1", "l1", "f1", "u1", "k1", "rm", "pole", "fought", "blade", "one", "ward")

    def __init__(self, spring):
        self.q = spring()                                    # how much he stands ready for the next one, his left foot ahead
        self.hy = 0.0                                        # the hips' turn (right side forward)
        self.v = 0.0                                         # how fast the body goes on (m/s), where it does not come back
        self.f = [[0.0, 0.0], [0.0, 0.0]]                    # where each foot belongs from its usual place (right, left: forward, to the right)
        self.heel = [0.0, 0.0]
        self.rm, self.pole, self.fought, self.blade = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], 0.0, None
        self.one = False                                     # the right foot's turn, and the left one waits
        self.ward = Ward(spring)
        self.rest()

    def rest(self):
        self.hy1 = self.x1 = self.v1 = self.l1 = self.f1 = self.u1 = self.k1 = 0.0
        self.rm = [0.0, 0.0, 0.0]


class Ward:
    """What he does to meet a blow: with the shield (``a``) or with the blade (``b``), how much of it is there, and where; ``ja``, ``jb``: what the blow does to them."""

    __slots__ = ("a", "b", "at", "free", "shield", "sword", "ja", "jb")

    def __init__(self, spring):
        self.a, self.b, self.at, self.free = spring(), spring(), None, spring()
        self.free.x = 1.0
        self.shield = self.sword = None
        self.ja, self.jb = [spring() for _ in range(3)], [spring() for _ in range(3)]


GIVE = {"shield": 0, "sword": 0}
BITE, REST = 0.15, 0.10


def course(a):
    """How a blow goes that may be stopped on its way (``stop``: when, how far the cut had come, how much what it met gives way): when it is wound up, when
    the cut is over, when he stands again, when it would land, and how far his body is with it, which is stopped as well."""
    K, q = SWINGS[a["kind"]], a["stop"]
    c = q["T"] + REST if q else K["wind"] + K["cut"]
    return K["wind"], c, c + K["back"], K["wind"] + K["lands"] * K["cut"], q["T"] + 0.04 * (1 - math.exp((q["T"] - a["T"]) / 0.04)) if q and a["T"] > q["T"] else a["T"]


def cut_to(a, T):
    """How much of the cut is done, ``T`` into the blow: stopped by something hard it springs back a little, in something softer it goes on a little."""
    K, q = SWINGS[a["kind"]], a["stop"]
    if not q or T <= q["T"]:
        return clamp((T - K["wind"]) / K["cut"], 0, 1)
    d = T - q["T"]
    return clamp(q["s"] - 0.05 * max(0, 1 - 3 * q["give"]) * (1 - math.exp(-d / 0.035)) + 0.03 * q["give"] / K["cut"] * (1 - math.exp(-d / 0.03)), 0, 1)


def gap_of(a, b, c, d):
    """How near two lines come (a to b, c to d): how far they are from one another there, and how far along each."""
    u, v, w = _sub(b, a), _sub(d, c), _sub(a, c)
    A, E, f, g, h = _dot(u, u), _dot(v, v), _dot(v, w), _dot(u, w), _dot(u, v)
    n = A * E - h * h
    if E < 1e-9:
        t = 0
        s = 0 if A < 1e-9 else clamp(-g / A, 0, 1)
    else:
        s = clamp((h * f - g * E) / n, 0, 1) if n > 1e-9 else 0
        t = (h * s + f) / E
        if t < 0:
            t, s = 0, clamp(-g / (A or 1), 0, 1)
        elif t > 1:
            t, s = 1, clamp((h - g) / (A or 1), 0, 1)
    return _len(_sub(_add(a, _mul(u, s)), _add(c, _mul(v, t)))), s, t


def shapes(ch, pose, who=None):
    """A body as a blade meets it: rounded rods, in the world, ``{"a", "b", "r", "what", "who"}`` (what: ``head``, ``trunk``, ``arm``, ``leg``, ``shield``,
    ``sword``).  A shield is a row of them.  ``inp["near"]`` takes what this gives of somebody else, and anything of the kind besides: a post, a wall's
    edge.  ``give``: how much it gives way (0: hard, the blade springs back; 1: it goes through, and it is only told)."""
    if ch["kind"] != "biped" or not pose.get("arms"):
        return []
    T, B, c, r = ch["torso"], ch.get("bulk"), pose["chest"], pose["root"]
    o = []

    def put(a, b, rad, what):
        o.append({"a": a, "b": b, "r": rad, "what": what, "who": who})
    up = _sub(c, r)
    lt = _len(up) or 1
    side, rt = _mul(pose.get("side") or [0, 0, 1], 0.42 * T["shoulderW"]), max(0.105, 0.85 * B["front"]) if B else 0.105
    lo, hi = _add(r, _mul(up, 0.08 / lt)), _add(c, _mul(up, -0.03 / lt))
    put(pose["head"], pose["head"], T["headR"] + 0.012, "head")
    for i in (-1, 1):
        put(_add(lo, _mul(side, 0.8 * i)), _add(hi, _mul(side, i)), rt, "trunk")
    for a in pose["arms"]:
        put(a["shoulder"], a["elbow"], 0.052, "arm")
        put(a["elbow"], a["hand"], 0.046, "arm")
    for l in pose["legs"]:
        put(l["hip"], l["knee"], 0.075, "leg")
        put(l["knee"], l["ankle"], 0.055, "leg")
    for w in pose.get("props") or []:
        if w["stow"] > 0.5:
            continue
        if w["kind"] == "sword":
            put(w["body"], w["muzzle"], 0.012, "sword")
        if w["kind"] == "shield":
            x = _cross(w["dir"], w["up"])
            for i in range(-2, 3):
                put(_add(w["o"], _add(_mul(w["dir"], 0.05), _mul(x, 0.083 * i))), _add(w["o"], _add(_mul(w["dir"], 0.57), _mul(x, 0.083 * i))), 0.045, "shield")
    return o


def coming(S):
    """A blow that is on its way, for whoever wants to meet it: where the blade will be as it lands (``at``), which way it goes there (``dir``), the way it
    points (``blade``), and in how many seconds (``t``).  ``inp["parry"]`` takes it as it is.  None: there is none, or it is over."""
    a = S.act
    due = a["due"] if a and a["name"] == "swing" else None
    return due if due and not a["stop"] and due["t"] > 0 else None


def jolted(S, hit):
    """A blow (``inp["hit"]``) taken ``on`` the ``shield`` or the ``sword``: that is knocked aside, and the body gets a part of it."""
    i, W = hit["impulse"], S.bl.ward
    J = {"shield": W.ja, "sword": W.jb}.get(hit.get("on"))
    if not J:
        return i
    z, c, s = i[2] if len(i) > 2 else 0.0, math.cos(S.h), math.sin(S.h)
    J[0].v += 1.3 * (i[0] * c + z * s)
    J[1].v += 1.3 * (i[1] or 0)
    J[2].v += 1.3 * (-i[0] * s + z * c)
    return [0.3 * i[0], 0, 0.3 * z]


def ward_off(S, inp, B, a, free, k, dt):
    """``inp["parry"] = {"at", "dir", "blade", "by"}``: a blow comes to that place, going that way, with a blade that points so (``coming`` gives all three).
    It is met before it gets there, for as long as this is given: with the shield if it comes from the left, from above or straight on, with the blade
    if from the right; or ``by``: ``shield``, ``sword``.  Gives which of the two, or None."""
    W, p, by = S.bl.ward, inp.get("parry"), None
    if p and free and not (a and a["name"] == "swing" and not a["open"]):
        z = _sub(B["to_l"](_add(p["at"], p["dir"])), B["to_l"](p["at"]))[2]
        by = p.get("by") or ("sword" if z < -0.35 else "shield")
        W.at = p
    W.a.step(1 if by == "shield" else 0, 17 / k, 1, dt)
    W.b.step(1 if by == "sword" else 0, 17 / k, 1, dt)
    for q in range(3):
        W.ja[q].step(0, 15, 0.8, dt)
        W.jb[q].step(0, 15, 0.8, dt)
    return by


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


def _towards(a, b, t):
    c = _lerp3(a, b, t)
    return _mul(c, 1 / (_len(c) or 1))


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


def ready(S, a, g, k, blade, dt, warding=None):
    """How he stands between two blows: his left foot ahead, the hips turned away a little."""
    bl = S.bl
    swings = bool(a) and a["name"] == "swing"
    bl.fought = 2.4 if swings or warding else max(0, bl.fought - dt)
    if not swings or a["open"]:
        bl.q.step(1 if blade and (S.block.x > 0.2 or bl.fought > 0) else 0, 9 / k, 1, dt)
    bl.one = False
    bl.v = 0.0
    bl.hy = -0.12 * bl.q.x - 0.18 * g
    bl.heel = [0.0, 0.0]
    bl.f = [[-0.17 * bl.q.x, 0.03 * bl.q.x], [0.13 * bl.q.x, -0.03 * bl.q.x]]
    S.act_crouch = max(S.act_crouch, 0.10 * bl.q.x)


def begin(S, ch, st, swing, k):
    """One blow: ``{"kind": "slash" | "chop" | "backhand" | "thrust", "pace": 1, "go": False, "target": [x, y, z]}``.  It begins where the last one ended.
    ``target``: what it should go through; he steps as far as that takes, and ``inp["track"]`` moves it until the cut begins."""
    kind = swing.get("kind") if swing.get("kind") in SWINGS else "slash"
    pc = clamp(swing.get("pace") or 1, 0.3, 3)
    lag = math.pow(weight.swinging(ch, S, 0, "sword") / 0.138, 0.27)      # (what is harder to turn is slower)
    K, bl = SWINGS[kind], S.bl
    per = k * lerp(1, clamp(lag, 0.7, 1.8), st.get("weight") or 0) / pc
    B = bl.blade
    bl.ward.b.x = bl.ward.b.v = 0.0                          # (it begins where the blade is, wherever that was put)
    return {"name": "swing", "kind": kind, "t": 0.0, "T": 0.0, "per": per, "dur": (K["wind"] + K["cut"] + K["back"]) * per, "done": False, "live": False, "go": bool(swing.get("go")),
            "open": False, "stop": None, "s": 0.0, "due": None, "through": [], "target": list(swing["target"]) if swing.get("target") else None,
            "on": K["on"], "step": K["foot"], "yaw": S.twist.x, "tip": 0.0, "far": 0.0, "keep": 1,
            "still": S.standing, "from": (list(B[0]), list(B[1]), list(B[2])) if B else None, "y": 0.0, "prevTip": None,
            "tw0": S.ac_tw or 0, "hy0": bl.hy1, "x0": bl.x1, "v0": bl.v1, "l0": bl.l1, "foot": bl.f1, "u0": bl.u1, "rm": list(bl.rm), "k0": bl.k1, "pole": list(bl.pole)}


def strike(S, a, AC, k, dt, track=None):
    """Load the rear leg, step, and let go from below upwards: the hips turn first, then the shoulders, then the arm, and last the blade.
    The foot comes down as the blade is at its fastest, and is what the blow is braked against."""
    bl, K = S.bl, SWINGS[a["kind"]]
    t1 = a["T"] = a["t"] / a["per"]
    w1, c1, e1, hit, T = course(a)
    still = a["keep"] = 1 if a["still"] and S.standing else 0.3
    r1 = smooth(c1 + 0.04, e1, t1)
    a["open"] = t1 > (c1 if a["stop"] else c1 - 0.04 * K["cut"])      # the next one may begin
    a["dur"] = e1 * a["per"]
    if a["target"] and track and T < w1:
        a["target"] = list(track)
    g1, g2, g3 = smooth(w1 - 0.12, hit - 0.09, T), smooth(w1 - 0.05, hit + 0.02, T), smooth(w1 - 0.14, hit + 0.02, T)
    a["live"] = T > w1 + 0.25 * K["cut"] and t1 < c1 and not a["stop"]
    AC["hit"] = g2 * (1 - r1)
    AC["wind"] = smooth(0, w1, T) * (1 - g2)
    bl.hy = bl.hy1 = lerp(lerp(lerp(a["hy0"], K["hips"][0], smooth(0, 0.8 * w1, T)), K["hips"][1], g1), 0, r1) + bl.hy * r1
    AC["tw"] = lerp(lerp(lerp(a["tw0"], K["turn"][0], smooth(0, 0.95 * w1, T)), K["turn"][1], g2), 0, r1)
    AC["lean"] = bl.l1 = lerp(lerp(lerp(a["l0"], K["lean"][0], smooth(0, w1, T)), K["lean"][1], g2), 0, r1)
    xw = bl.x1
    x1 = lerp(lerp(a["x0"] + a["v0"] * T * (1 - smooth(0, 0.16, T)), -0.04 * still, smooth(0, w1 - 0.10, T)), a["on"] * still, g3)
    bl.x1 = x1 * (1 - r1)
    bl.v1 = (bl.x1 - xw) / dt * a["per"]
    S.act_back = -bl.x1 * k
    S.act_crouch = max(S.act_crouch, 0.10 + 0.08 * AC["hit"])
    bl.heel[1] = bl.u1 = lerp(a["u0"] * (1 - smooth(0, 0.8 * w1, T)), 0.38 * still, g2) * (1 - r1)
    bl.f1 = a["step"] if T > w1 - 0.09 and (t1 < c1 + 0.10 or (bl.f1 and S.legs[0].swing and t1 < e1)) else a["foot"] if T < w1 else 0
    if bl.f1 and a["still"]:
        bl.f[0] = [bl.f1, 0.02]
    bl.one = a["still"] and t1 < c1
    if a["go"] and a["still"] and t1 > c1:                   # (so far that the right foot is where it belongs in his stance, and the left one steps up past it)
        x = t1 - c1 - 0.04
        bl.v = (a["step"] + 0.17) * k * 6 * (x * (e1 - t1) / math.pow(e1 - c1 - 0.04, 3) if x > 0 and t1 < e1 else 0) / a["per"]


def shield_room(S, act):
    """How far the shield gets out of the way of a blow: forward, up, to the right."""
    K = SWINGS[act["kind"]]
    c1, R = course(act)[1], K["room"]
    to = _lerp3(R, K["low"], min(1, -act["tip"] / 0.7)) if K.get("low") and act["tip"] < 0 else R
    S.bl.rm = _mul(_lerp3(_mul(act["rm"], 1 - smooth(0, 0.8 * K["wind"], act["T"])), to, smooth(R[3], R[4], act["T"])), 1 - smooth(c1 + 0.12, c1 + K["back"], act["T"]))
    return S.bl.rm


def swung(S, ch, inp, dt, B, chest, u, tws, twd, twp, w, act):
    """The sword in a blow (``act``, or None) or against one (``S.bl.ward``).  A blow's way is laid where he faces, and not where his shoulders have turned to
    by then (they are turned later, all together: here it is turned back by as much).  Between blows this only keeps in mind where it is.  Gives the sword,
    how far the shoulder goes with the arm, and where the elbow points (how much, and which way)."""
    bl, T, A, W, D = S.bl, ch["torso"], ch["arms"], S.bl.ward, weight.thing(ch, "sword")
    tf, y0, k1, wb, ke = S.twist.x, chest[1], math.sqrt(ch["L"] / 0.92), W.b.x, 0
    thick = max(0, ch["bulk"]["front"] - 0.12) if ch.get("bulk") else 0
    s0, ra = _sub([0, 0, T["shoulderW"]], _mul(u, 0.04)), A["upper"] + A["lower"]
    give = pole = None

    def rot(v):                                              # (a blow at something: the whole of it is tipped up or down, and turned that way)
        ct, st, c, s = math.cos(act["tip"]), math.sin(act["tip"]), math.cos(tf), math.sin(tf)
        x = v[0] * ct - v[1] * st
        return [x * c - v[2] * s, v[0] * st + v[1] * ct, x * s + v[2] * c]

    def cut(s):
        p, d, n = cut_at(K, s)
        p = [p[0] + thick, p[1], p[2]]
        return rot(_mul(p, 1 + act["far"] * smooth(0, K["lands"], s) / (_len(p) or 1))), rot(d), rot(n)

    def within(p, much):                                     # the hand no further from the shoulder than the arm is long, to which it comes gently; the shoulder goes with it a little
        pg = twd(p, -tws)
        rv = _sub(pg, s0)
        rl = _len(rv) or 1
        sg = _mul(rv, clamp(rl - 0.86 * ra, 0, 0.06) / rl * much)
        r9 = _sub(rv, sg)
        l9, l8, l7 = _len(r9) or 1, 0.93 * ra, 0.055 * ra
        if l9 > l8:
            pg = _add(_add(s0, sg), _mul(r9, (l8 + l7 * (1 - math.exp((l8 - l9) / l7))) / l9))
        return pg, sg

    def edge(at, much):                                      # that blade in the body's frame, from the hilt to the point, and the hand
        g = _add(chest, twd(within(_add(at[0], [0, act["y"] - chest[1], 0]), much)[0], tws))
        return _add(g, _mul(at[1], D["body"] - D["grip"][0])), _add(g, _mul(at[1], D["len"] - D["grip"][0])), g
    d1, n1 = twd(w["dir"], tws), twd(w["up"], tws)
    p1 = _add(_sub(twp(w["grip"], chest, tws), chest), _mul([-0.06, -0.03, 0.09], clamp(W.a.x, 0, 1)))      # (the sword makes room for the shield)
    if act:
        K, t2 = SWINGS[act["kind"]], act["T"]
        cw, cc, ce, hit, _t = course(act)
        sweet = D["len"] - D["grip"][0] - 0.05 if K.get("way") else D["body"] + 0.72 * (D["len"] - D["body"]) - D["grip"][0]
        a9 = cut_at(K, K["lands"])
        v9 = _add([a9[0][0] + thick, a9[0][1], a9[0][2]], _mul(a9[1], sweet))
        if act["target"]:
            # what it takes to get there: how much of a step, how far up or down and round, and what the arm makes up for
            if t2 < cw:
                tv, hx = _sub(B["to_l"](act["target"]), chest), math.sqrt(v9[0] * v9[0] + v9[1] * v9[1])
                si = clamp(tv[1] / _len(v9), -0.8, 0.62)
                tip = clamp(math.asin(clamp(_len(v9) * si / hx, -1, 1)) - math.atan2(v9[1], v9[0]), -0.8, 0.5)
                v8 = [v9[0] * math.cos(tip) - v9[1] * math.sin(tip), 0, v9[2]]
                vf = S.v * math.cos(inp.get("dir") or 0) + S.mv[0] * math.cos(S.h) + S.mv[1] * math.sin(S.h)
                near = max(tv[0] - (act["on"] * act["keep"] - bl.x1) * k1, 0.2)
                yaw = clamp(wrap_pi(math.atan2(tv[2], near) - math.atan2(v8[2], v8[0])), -0.9, 0.9)
                need = (math.sqrt(tv[0] * tv[0] + tv[2] * tv[2]) - _len(v8) - vf * (hit - t2) * act["per"]) / k1 + bl.x1
                go, kq = clamp(need / act["keep"], -0.06, 0.52), decay(14, dt) if act["due"] else 1
                act["on"] += (go - act["on"]) * kq
                act["step"] = K["foot"] + 1.1 * (act["on"] - K["on"])
                act["far"] += (clamp((need - go * act["keep"]) * k1, -0.14, 0.05) - act["far"]) * kq
                act["tip"] += (tip - act["tip"]) * kq
                act["yaw"] += (yaw - act["yaw"]) * (kq if act["due"] else 0.2)
            tf = act["yaw"]
        if t2 < cw:
            act["y"] = chest[1]
        ke = lerp(act["k0"], 1, smooth(0, 0.20, t2)) * (1 - smooth(cc + 0.1, ce, t2))
        sn = cut_to(act, t2)
        if inp.get("near") and not act["stop"] and sn > act["s"]:
            if _meets(S, ch, inp["near"], B, act, K, cut, edge, sn, ke, D):
                cw, cc, ce, hit, _t = course(act)
                sn = cut_to(act, t2)
        act["s"] = max(act["s"], sn)
        ap, ad, an = cut(sn)
        if act["stop"]:                                      # (the body goes on a little; the hand does not)
            ap = _sub(ap, [(bl.x1 - act["stop"]["x"]) * k1, 0, 0])
        if t2 < K["wind"]:
            if not act["from"]:
                act["from"] = (p1, d1, n1)
            s2, F0 = smooth(0, K["wind"], t2), act["from"]
            d1, n1 = turn_to(F0[1], F0[2], ad, an, s2)
            p1 = _lerp3(F0[0], ap, s2)
        elif t2 < cc:
            p1, d1, n1, y0 = ap, ad, an, act["y"]
        else:
            s2 = smooth(cc, ce, t2)
            d1, n1 = turn_to(ad, an, d1, n1, s2)
            p1 = _lerp3(ap, p1, s2)
            y0 = lerp(act["y"], chest[1], s2)
        if t2 < hit and not act["stop"]:                     # for whoever wants to meet it
            a8, a7, on = cut(max(K["lands"] - 0.03, 0)), cut(K["lands"]), [(act["on"] * act["keep"] - bl.x1) * k1, 0, 0]
            q7 = _add(_add(chest, _add(a7[0], _mul(a7[1], sweet))), on)
            q8 = _add(_add(chest, _add(a8[0], _mul(a8[1], sweet))), on)
            o7, l7 = B["to_w"](q7), _len(_sub(q7, q8)) or 1
            act["due"] = {"at": o7, "dir": _mul(_sub(o7, B["to_w"](q8)), 1 / l7), "blade": _sub(B["to_w"](_add(q7, a7[1])), o7), "t": (hit - t2) * act["per"]}
        else:
            act["due"] = None
        p1 = _add(p1, [0, y0 - chest[1], 0])
    if wb > 0.002:
        # Across the way of the other blade, before it gets there: at right angles to it and to the way it comes, its point up, or down where the blow goes
        # low, or against one from above to the left; met with the strong part near the hilt, its edge towards it.
        P = W.at
        o2 = B["to_l"](P["at"])
        v2 = _sub(B["to_l"](_add(P["at"], P["dir"])), o2)
        b2 = _sub(B["to_l"](_add(P["at"], P["blade"])), o2) if P.get("blade") else [-1, 0, 0]
        c9, d2 = _sub(_sub(o2, _mul(v2, 0.16)), chest), _cross(v2, b2)
        dl = _len(d2)
        d2 = _mul(d2, 1 / dl) if dl > 0.25 else [0.2, 0.98, 0]
        if ((d2[1] < 0) != (c9[1] < -0.38)) if abs(d2[1]) > 0.35 else d2[2] > 0:
            d2 = _mul(d2, -1)
        d2 = _towards(d2, [1, 0.3, 0], 0.18)
        n2, g2 = _sub(v2, _mul(d2, _dot(v2, d2))), _sub(c9, _mul(d2, 0.30))
        n2 = _mul(n2, 1 / (_len(n2) or 1))
        g2[0] = max(g2[0], 0.26 + thick)
        r2 = _sub(g2, [0, 0, T["shoulderW"]])
        if _len(r2) > 0.95 * ra:
            g2 = _add([0, 0, T["shoulderW"]], _mul(r2, 0.95 * ra / _len(r2)))
        if not W.sword:
            W.sword = (g2, d2, n2)
        else:
            kw = decay(16, dt)
            W.sword = (_lerp3(W.sword[0], g2, kw), *turn_to(W.sword[1], W.sword[2], d2, n2, kw))
        x2 = clamp(wb, 0, 1)
        d1, n1 = turn_to(d1, n1, W.sword[1], W.sword[2], x2)
        p1 = _lerp3(p1, W.sword[0], x2)
    else:
        W.sword = None
    jb = [W.jb[0].x, W.jb[1].x, W.jb[2].x]
    if abs(jb[0]) + abs(jb[1]) + abs(jb[2]) > 1e-5:
        p1 = _add(p1, jb)
    if act or wb > 0.002:
        pg, give = within(p1, max(ke, clamp(wb, 0, 1) if wb > 0.002 else 0))
        way = (_lerp3(act["pole"], K["pole"], smooth(0, 0.20, t2)) if act["k0"] > 0 else list(K["pole"])) if act else None
        if wb > 0.002:
            way = _lerp3(way, [-0.2, -0.7, 0.9], clamp(wb, 0, 1)) if way else [-0.2, -0.7, 0.9]
            ke = max(ke, clamp(wb, 0, 1))
        bl.k1, bl.pole = ke, way
        pole = (ke, way)
        w = prop_by("sword", _add(chest, pg), twd(d1, -tws), twd(n1, -tws), ch)
    elif jb[0] or jb[1] or jb[2] or W.a.x > 1e-4:
        w = prop_by("sword", _add(chest, twd(p1, -tws)), twd(d1, -tws), twd(n1, -tws), ch)
    bl.blade = (p1, d1, n1)
    return w, give, pole


def _meets(S, ch, near, B, act, K, cut, edge, sn, ke, D):
    """Does the blade meet something on the way from where it was?  Looked for in small steps, and then closer.  True: that stops it."""
    rods = [(B["to_l"](q["a"]), B["to_l"](q["b"]), q["r"] + 0.012) for q in near]
    e = edge(cut(act["s"]), ke)
    was = [gap_of(e[0], e[1], q[0], q[1])[0] - q[2] for q in rods]
    N, lo, met = max(1, math.ceil((sn - act["s"]) / 0.012)), act["s"], None
    for i in range(1, N + 1):
        s9 = act["s"] + (sn - act["s"]) * i / N
        e = edge(cut(s9), ke)
        for j, q in enumerate(rods):
            if j in act["through"]:
                continue
            g = gap_of(e[0], e[1], q[0], q[1])[0] - q[2]
            if g < 0 and g < was[j] - 1e-9:
                l0, l1 = lo, s9
                for _ in range(6):
                    lm = 0.5 * (l0 + l1)
                    em = edge(cut(lm), ke)
                    if gap_of(em[0], em[1], q[0], q[1])[0] < q[2]:
                        l1 = lm
                    else:
                        l0 = lm
                if not met or l1 < met[0]:
                    met = (l1, j)
            was[j] = g
        if met:
            break
        lo = s9
    if not met:
        return False
    s, j = met
    q, e2, e1 = near[j], edge(cut(s), ke), edge(cut(max(s - 0.01, 0)), ke)
    at = gap_of(e2[0], e2[1], rods[j][0], rods[j][1])[1]
    pm, po = _add(e2[0], _mul(_sub(e2[1], e2[0]), at)), _add(e1[0], _mul(_sub(e1[1], e1[0]), at))
    vm = _sub(pm, po)
    vl, arm = _len(vm) or 1, _len(_sub(pm, e2[2]))
    give = q["give"] if q.get("give") is not None else GIVE.get(q.get("what"), BITE)
    speed = vl / (0.01 * (act["per"] * K["cut"]))
    # (as heavy as the sword is there, turned about the hand, and what comes along of the arm)
    o0, o1 = B["to_w"](pm), B["to_w"](_add(pm, _mul(vm, 1 / vl)))
    heavy = D["mass"] + 2 if K.get("way") else clamp(weight.swinging(ch, S, 0, "sword") / (arm * arm), 0.1, 3) + 0.6
    S.events.append({"type": "met", "kind": act["kind"], "what": q.get("what") or "", "who": q.get("who"), "at": o0, "dir": _sub(o1, o0), "speed": speed,
                     "push": heavy * speed, "give": give})
    if give < 1:
        act["stop"] = {"T": K["wind"] + s * K["cut"], "s": s, "give": give, "x": S.bl.x1}
        return True
    act["through"].append(j)
    return False


def warded(S, ch, dt, B, chest, u, tws, twd, w, act):
    """The shield against a blow: its middle goes to where the blow would pass a little before it gets there, as far as the arm lets it, and it turns to face it."""
    W, T, ra = S.bl.ward, ch["torso"], ch["arms"]["upper"] + ch["arms"]["lower"]
    off, d, n = [W.ja[0].x, W.ja[1].x, W.ja[2].x], w["dir"], w["up"]
    W.free.step(0 if act and not act["T"] > course(act)[1] + 0.2 else 1, 20, 1, dt)      # (not while his own arm is in the way)
    x = W.a.x * W.free.x
    if x > 0.002:
        P = W.at
        o2 = B["to_l"](P["at"])
        v2 = _sub(B["to_l"](_add(P["at"], P["dir"])), o2)
        go = _sub(twd(_sub(_sub(o2, _mul(v2, 0.20)), chest), -tws), _sub(w["body"], chest))
        n2 = _towards(n, twd(v2, -tws), 0.5)
        go[1] -= clamp(go[1], -0.15, 0.15)
        go[2] -= clamp(go[2], -0.05, 0.05)
        go = [clamp(go[0], -0.04, 0.14), clamp(go[1], -0.36, 0.24), clamp(go[2], -0.24, 0.16)]
        n2 = _sub(n2, _mul(d, 0.7 * _dot(n2, d)))
        d2 = _sub(d, _mul(n2, _dot(d, n2) / (_dot(n2, n2) or 1)))
        d2, n2 = _mul(d2, 1 / (_len(d2) or 1)), _mul(n2, 1 / (_len(n2) or 1))
        if not W.shield:
            W.shield = (go, d2, n2)
        else:
            q = decay(16, dt)
            W.shield = (_lerp3(W.shield[0], go, q), *turn_to(W.shield[1], W.shield[2], d2, n2, q))
        x2 = clamp(x, 0, 1)
        d, n = turn_to(d, n, W.shield[1], W.shield[2], x2)
        off = _add(off, _mul(W.shield[0], x2))
    else:
        W.shield = None
        if abs(off[0]) + abs(off[1]) + abs(off[2]) < 1e-5:
            return w
    gs, s1 = _add(w["grip"], off), _add(chest, _sub([0, 0, -T["shoulderW"]], _mul(u, 0.04)))
    r1 = _sub(gs, s1)
    l1, l8, l7 = _len(r1), 0.88 * ra, 0.07 * ra
    if l1 > l8:                                              # (no further than the arm is long)
        gs = _add(s1, _mul(r1, (l8 + l7 * (1 - math.exp((l8 - l1) / l7))) / l1))
    return prop_by("shield", gs, d, n, ch)
