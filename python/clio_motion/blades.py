# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Blows with a blade (js/core.js, SWINGS and what follows it), and where a gun's shots come out.

A cut lies in a plane that has straight ahead in it and leans over to the right by ``plane`` (radians; less than nothing: to the left).  In it the
blade turns from ``a`` to ``b`` and the arm, a little ahead of it, from ``arm[0]`` to ``arm[1]`` about ``c``, the hand ``r`` from there: so the edge
goes first, all the way.  A thrust goes along its own line, ``way``.  ``wind``, ``cut``, ``back``: seconds to wind up, to cut, to come back;
``lands``: when it does, as a share of the cut.  He winds up with hips and shoulders (``hips``, ``turn``, ``lean``) and lets them go in that
order; the hips go ``on`` with it and his foot comes down that far ahead (``foot``).  ``room``: how far the shield gets out of the way;
``low``: the same where the blow goes low.  A blow may have something it goes for (``target``), is stopped by what it meets on its way (``near``),
and can be met by whoever sees it ``coming`` (``parry``).  ``up``: the blade rises, its edge first; ``bow``: how far the hands go round in front of his face on
their way back (m); ``one``: with one hand.

Each kind of sword has its own way (``BLADES``).  ``two``: held with both hands; ``cuts``: its blows (one it does not have is a slash); ``guards``: where it is held between them,
by the name ``inp["stance"]`` gives (``hand``: forward, up, right of the point between his shoulders; ``way``: the blade's; ``over``: the axis it is raised about, which says
where the edge is; ``lead`` 0: the right foot is in front, 1: the left; ``hips`` and ``turn`` as in a blow); ``feet``: how he stands: ``front``, how far ahead that foot is, ``back``, how far
behind the other, ``wide``, how far each is further out than usual (m), ``out``, how far each is turned out, the front and the rear one, ``low``, how deep he is in his knees, ``heel``, how
far the heel behind is up.  In a blow: ``leg``, the foot that goes with it (0: the right, for what comes from the right, 1: the left); ``load``, how far his weight goes back over the
other one first (m); ``deep``, how low he is as it lands; ``side``, how far he leans over to the side it goes to (radians); ``follow``, how far the foot behind is drawn up after it, where
that leg was in front already (m); ``hold``, how long he stays there before he goes back (s; it is part of ``back``).  The ``sheath`` at the left hip: ``at``, its mouth, ``way``, down it, ``over``; ``pull``: how far the left hand
draws it back; ``out``: which way the hand goes that draws; ``roll``: ``over``, as the point comes free; ``via``: the way it points in between; ``hold``: the left hand is at its
mouth; ``turn``: how far the shoulders come round to the hilt.  ``draw``, ``away``: seconds to draw it and to put it away."""

from __future__ import annotations

import math

from . import weight
from .kernel import TAU, clamp, decay, lerp, smooth, wrap_pi

SWINGS = {
    "slash": {"wind": 0.36, "cut": 0.46, "back": 0.46, "lands": 0.64, "plane": 0.85, "a": 2.25, "b": -1.05, "arm": [1.75, -0.85], "r": [0.34, 0.5, 0.4],
             "c": [0.04, -0.04, 0.1], "hips": [-0.62, 0.52], "turn": [0.8, -0.56], "lean": [-0.06, 0.18], "on": 0.3, "foot": 0.5, "leg": 0, "load": 0.08, "deep": 0.26,
             "side": 0.1, "pole": [-0.3, -0.5, 1], "room": [-0.16, -0.02, -0.15, 0.36, 0.7], "low": [-0.04, 0.08, -0.24]},
    "chop": {"wind": 0.4, "cut": 0.44, "back": 0.46, "lands": 0.68, "plane": 0.1, "a": 2.45, "b": -0.55, "arm": [1.95, -0.55], "r": [0.42, 0.51, 0.44],
            "c": [0.03, 0.02, 0.14], "hips": [-0.46, 0.36], "turn": [0.44, -0.36], "lean": [-0.1, 0.24], "on": 0.31, "foot": 0.52, "leg": 0, "load": 0.08, "deep": 0.3,
            "side": 0.03, "pole": [0.2, -0.3, 1], "room": [-0.06, 0, -0.04, 0.36, 0.7]},
    "backhand": {"wind": 0.36, "cut": 0.44, "back": 0.44, "lands": 0.62, "plane": -0.95, "a": 2.1, "b": -0.95, "arm": [1.55, -0.75], "r": [0.34, 0.5, 0.42],
                "c": [0.16, -0.06, 0.04], "hips": [0.4, -0.4], "turn": [-0.66, 0.5], "lean": [0.02, 0.16], "on": 0.27, "foot": 0.46, "leg": 1, "load": 0.06, "deep": 0.24,
                "side": -0.09, "pole": [0.2, -0.8, 0.8], "room": [0.07, -0.3, -0.05, 0, 0.27], "low": [-0.16, -0.42, -0.24]},
    "thrust": {"wind": 0.32, "cut": 0.28, "back": 0.48, "lands": 0.85, "r": [0, 0.58, 0.58], "from": [-0.06, -0.1, 0.24], "way": [1, -0.02, -0.1], "hips": [-0.52, 0.52],
              "turn": [0.56, -0.7], "lean": [-0.03, 0.24], "on": 0.42, "foot": 0.7, "leg": 0, "load": 0.07, "deep": 0.28, "side": 0.02, "pole": [-0.6, -0.8, 0.7],
              "room": [-0.08, 0, -0.08, 0.25, 0.5]},
}

CUTS = {
    "longsword": {
        "slash": {"wind": 0.36, "cut": 0.44, "back": 0.56, "lands": 0.62, "plane": 0.75, "a": 2.3, "b": -1, "arm": [1.5, -1.2], "r": [0.36, 0.44, 0.42],
                 "c": [0.08, -0.02, 0.06], "hips": [-0.72, 0.58], "turn": [0.62, -0.5], "lean": [-0.1, 0.28], "on": 0.46, "foot": 0.78, "leg": 0, "load": 0.12, "deep": 0.42,
                 "side": 0.16, "pole": [-0.2, -0.5, 0.9], "bow": 0.06},
        "chop": {"wind": 0.38, "cut": 0.42, "back": 0.56, "lands": 0.66, "plane": 0.08, "a": 2.45, "b": -0.5, "arm": [1.5, -0.95], "r": [0.45, 0.42, 0.44],
                "c": [0.06, -0.02, 0.01], "hips": [-0.54, 0.4], "turn": [0.36, -0.28], "lean": [-0.14, 0.34], "on": 0.46, "foot": 0.78, "leg": 0, "load": 0.12, "deep": 0.46,
                "side": 0.02, "pole": [-0.2, -0.5, 0.9], "bow": 0.08},
        "backhand": {"wind": 0.36, "cut": 0.42, "back": 0.54, "lands": 0.62, "plane": -0.8, "a": 2.2, "b": -0.95, "arm": [1.45, -1.1], "r": [0.33, 0.42, 0.42],
                    "c": [0.11, -0.02, 0.03], "hips": [0.44, -0.5], "turn": [-0.58, 0.46], "lean": [-0.03, 0.25], "on": 0.4, "foot": 0.66, "leg": 1, "load": 0.11, "deep": 0.4,
                    "side": -0.16, "pole": [0, -0.7, 0.8], "bow": 0.04},
        "thrust": {"wind": 0.3, "cut": 0.26, "back": 0.52, "lands": 0.85, "r": [0, 0.34, 0.34], "from": [0.17, -0.2, 0.13], "way": [1, 0.08, -0.24], "hips": [-0.58, 0.5],
                  "turn": [0.48, -0.36], "lean": [-0.05, 0.3], "on": 0.5, "foot": 0.84, "leg": 0, "load": 0.1, "deep": 0.42, "side": 0.02, "pole": [-0.5, -0.8, 0.6]},
        "rise": {"wind": 0.4, "cut": 0.44, "back": 0.58, "lands": 0.55, "plane": -0.7, "up": True, "a": -2.2, "b": 1.25, "arm": [-1.3, 0.95], "r": [0.42, 0.44, 0.4],
                "c": [0.09, -0.03, 0.02], "hips": [-0.64, 0.52], "turn": [0.6, -0.46], "lean": [0.2, 0.02], "on": 0.42, "foot": 0.7, "leg": 0, "load": 0.1, "deep": 0.16,
                "side": -0.08, "pole": [-0.4, -0.5, 0.8]},
    },
    "katana": {
        "slash": {"wind": 0.36, "cut": 0.3, "back": 0.78, "lands": 0.76, "plane": 0.52, "a": 2.25, "b": -0.22, "arm": [1.5, -1.05], "r": [0.37, 0.42, 0.45],
                 "c": [0.08, -0.02, 0.04], "hips": [-0.42, 0.28], "turn": [0.4, -0.28], "lean": [-0.04, 0.14], "on": 0.4, "foot": 0.62, "leg": 0, "load": 0.08, "deep": 0.36,
                 "side": 0.07, "follow": 0.28, "hold": 0.14, "pole": [-0.2, -0.5, 0.9], "bow": 0.07},
        "chop": {"wind": 0.36, "cut": 0.28, "back": 0.82, "lands": 0.8, "plane": 0, "a": 2.36, "b": -0.08, "arm": [1.5, -0.88], "r": [0.44, 0.41, 0.43], "c": [0.06, -0.02, 0],
                "hips": [-0.16, 0.08], "turn": [0.1, -0.06], "lean": [-0.06, 0.14], "on": 0.42, "foot": 0.64, "leg": 0, "load": 0.08, "deep": 0.4, "side": 0, "follow": 0.3,
                "hold": 0.14, "pole": [-0.2, -0.5, 0.9], "bow": 0.09},
        "backhand": {"wind": 0.36, "cut": 0.3, "back": 0.78, "lands": 0.76, "plane": -0.52, "a": 2.2, "b": -0.22, "arm": [1.45, -1], "r": [0.33, 0.41, 0.44],
                    "c": [0.11, -0.02, 0.03], "hips": [0.26, -0.22], "turn": [-0.38, 0.28], "lean": [-0.02, 0.13], "on": 0.38, "foot": 0.6, "leg": 0, "load": 0.06,
                    "deep": 0.36, "side": -0.07, "follow": 0.26, "hold": 0.14, "pole": [0, -0.7, 0.8], "bow": 0.05},
        "thrust": {"wind": 0.26, "cut": 0.2, "back": 0.72, "lands": 0.85, "r": [0, 0.25, 0.25], "from": [0.25, -0.24, 0.02], "way": [1, 0.12, -0.02], "hips": [-0.12, 0.12],
                  "turn": [0.1, -0.1], "lean": [-0.03, 0.17], "on": 0.46, "foot": 0.7, "leg": 0, "load": 0.06, "deep": 0.36, "side": 0, "follow": 0.32, "hold": 0.14,
                  "pole": [-0.4, -0.8, 0.5]},
        "rise": {"wind": 0.4, "cut": 0.32, "back": 0.78, "lands": 0.55, "plane": -0.6, "up": True, "a": -2.25, "b": 1, "arm": [-1.3, 0.8], "r": [0.41, 0.42, 0.41],
                "c": [0.09, -0.03, 0.01], "hips": [-0.4, 0.34], "turn": [0.5, -0.38], "lean": [0.12, 0.05], "on": 0.34, "foot": 0.56, "leg": 0, "load": 0.07, "deep": 0.16,
                "side": -0.06, "follow": 0.24, "hold": 0.14, "pole": [-0.4, -0.5, 0.8]},
        "draw": {"wind": 0.78, "cut": 0.3, "back": 0.82, "lands": 0.62, "plane": -1.32, "a": 2.45, "b": -0.3, "arm": [1.15, -0.7], "r": [0.42, 0.5, 0.5],
                "c": [0.08, 0.06, 0.06], "hips": [0.22, -0.34], "turn": [-0.3, 0.56], "lean": [0.06, 0.12], "on": 0.34, "foot": 0.6, "leg": 0, "load": 0.05, "deep": 0.3,
                "side": -0.07, "follow": 0.26, "hold": 0.14, "pole": [-0.2, -0.8, 0.7], "one": True},
    },
}
BLADES = {
    "sword": {"two": False, "cuts": SWINGS, "draw": 0.85, "away": 1.1,
        "feet": {"front": 0.17, "back": 0.19, "wide": 0.04, "out": [0.02, 0.5], "low": 0.14, "heel": 0.05},
        "guards": None,
        "sheath": {"at": [0.03, -0.035, -0.17], "way": [-0.43, -0.9, 0], "over": [0, 0, 1], "pull": 0, "out": [0.45, 0.74, 0.5],
                   "roll": [0, 0, 1], "hold": 0, "turn": 0.22}},
    "longsword": {"two": True, "cuts": CUTS["longsword"], "draw": 1.15, "away": 1.7,
        "feet": {"front": 0.21, "back": 0.27, "wide": 0.05, "out": [0.04, 0.75], "low": 0.19, "heel": 0.08},
        "guards": {
            "middle": {"hand": [0.27, -0.26, 0.15], "way": [0.9, 0.4, -0.16], "over": [0, 0, 1], "lead": 1, "hips": -0.46, "turn": 0.24},
            "high": {"hand": [0.13, 0.04, 0.2], "way": [-0.42, 0.9, 0.05], "over": [0, 0, 1], "lead": 1, "hips": -0.54, "turn": 0.36},
            "beside": {"hand": [0.15, 0.24, 0.17], "way": [0.95, -0.18, -0.25], "over": [0, 1, 0], "lead": 1, "hips": -0.56, "turn": 0.38},
            "low": {"hand": [0.35, -0.46, 0.02], "way": [0.8, -0.6, 0], "over": [0, 0, 1], "lead": 0, "hips": 0.3, "turn": -0.12},
        },
        "sheath": {"at": [0.05, 0.05, -0.17], "way": [-0.71, -0.69, -0.12], "over": [0, 0, 1], "pull": 0.07, "out": [0.38, 0.78, 0.5],
                   "roll": [0, 0, 1], "via": {"way": [0.2, 0.35, -0.91], "over": [0, 1, 0]}, "hold": 1, "turn": 0.3}},
    "katana": {"two": True, "cuts": CUTS["katana"], "draw": 1.05, "away": 1.9,
        "feet": {"front": 0.19, "back": 0.2, "wide": 0.01, "out": [0, 0.2], "low": 0.16, "heel": 0.22},
        "guards": {
            "middle": {"hand": [0.37, -0.3, 0], "way": [0.94, 0.34, 0], "over": [0, 0, 1], "lead": 0, "hips": 0, "turn": 0},
            "high": {"hand": [0.1, 0.44, -0.01], "way": [-0.68, 0.72, 0.1], "over": [0, 0, 1], "lead": 1, "hips": -0.24, "turn": 0.06},
            "beside": {"hand": [0.11, 0.1, 0.17], "way": [-0.5, 0.8, 0.22], "over": [0, 0, 1], "lead": 1, "hips": -0.6, "turn": 0.4},
            "low": {"hand": [0.36, -0.42, 0], "way": [0.86, -0.5, 0], "over": [0, 0, 1], "lead": 0, "hips": 0, "turn": 0},
        },
        "sheath": {"at": [0.1, 0.03, -0.15], "way": [-0.88, -0.42, -0.2], "over": [0, 0, 1], "pull": 0.11, "out": [0.74, 0.36, 0.56],
                   "roll": [-0.5, 0.1, 0.85], "hold": 1, "turn": 0.26}},
}
# of the time it takes to draw: the hand is at the hilt, the point is free
AT_HILT, FREE = 0.24, 0.70


def blade_of(S):
    """The way of the sword he has (``BLADES``), or None."""
    return BLADES.get(S.kit)


def cut_of(a):
    return BLADES[a["blade"]]["cuts"][a["kind"]]


def out_of(q):
    return smooth(0.22, 0.95, q)                             # how far it counts as drawn


def reach_of(ch, kit):
    """How far from him a slash lands, with the arm and without the step (m): for whoever keeps his distance."""
    BL = BLADES.get(kit)
    if not BL:
        return 0
    K, D = BL["cuts"]["slash"], weight.thing(ch, kit)
    p, d, _n = cut_at(K, K["lands"])
    l = _add(p, _mul(d, D["body"] + 0.72 * (D["len"] - D["body"]) - D["grip"][0]))
    l[0] += ch["torso"]["len"] * math.sin(K["lean"][1] + 0.42 * K["deep"])
    return math.sqrt(l[0] * l[0] + l[2] * l[2])


def hip_wide(ch):
    return max(0.17, ch["bulk"]["side"] - 0.09 if ch.get("bulk") else 0)      # (what is widest there are the pockets)


def home_of(BL, root, u, f, s, wide):
    """The blade at home in its scabbard: the scabbard's mouth, which way it points, and its back.  ``u``, ``f``, ``s``: up, forward and right of the hips."""
    Q = BL["sheath"]

    def ax(v):
        return _add(_add(_mul(f, v[0]), _mul(u, v[1])), _mul(s, v[2]))
    d = ax(Q["way"])
    n = _cross(ax(Q["over"]), d)
    m = _add(root, ax([Q["at"][0], Q["at"][1], Q["at"][2] + 0.17 - wide]))
    d = _mul(d, 1 / _len(d))
    n = _sub(n, _mul(d, _dot(n, d)))
    return m, d, _mul(n, 1 / _len(n))


def sheathed(kind, ch, o, d, n, held=0):
    """A scabbard: its mouth (``o``), the way it goes, the side its blade's back is on (``up``), its end, and how much the left hand has it."""
    D = weight.thing(ch, kind)
    return {"kind": kind, "held": held, "o": o, "dir": d, "up": n, "end": _add(o, _mul(d, D["len"] - D["body"] + 0.03))}


def worn(S, ch, p):
    """Where the scabbard hangs when nothing is done with it: on a ladder, in the water, on the way down.  The blade is in it, or it was lost."""
    BL = blade_of(S)
    if not p or not BL or ch["kind"] != "biped" or p.get("props") is None or p.get("sheath"):
        return
    w = p["props"][0] if p["props"] else None
    if w and w["kind"] in BLADES and w["stow"] > 0.99:
        p["sheath"] = sheathed(w["kind"], ch, _add(w["o"], _mul(w["dir"], weight.thing(ch, w["kind"])["body"])), list(w["dir"]), list(w["up"]))
        return
    u, f = p.get("hu") or p.get("u"), p.get("f")
    if not u or not f:
        p["sheath"] = None
        return
    s = _cross(f, u)
    s = _mul(s, 1 / (_len(s) or 1))
    p["sheath"] = sheathed(S.kit, ch, *home_of(BL, p["root"], u, _cross(u, s), s, hip_wide(ch)))


def stowed(kind, root, u, f):
    """Its place at the left hip, point down and back, as ``_stow_place`` gives places."""
    m, d, n = home_of(BLADES[kind], root, u, f, [0, 0, 1], 0.17)
    o, h = _sub(m, _mul(d, weight.thing({}, kind)["body"])), math.sqrt(d[0] * d[0] + d[2] * d[2])
    th, yaw = math.atan2(d[1], -h), math.atan2(d[2], -d[0])
    n0 = [-math.sin(th) * math.cos(yaw), math.cos(th), math.sin(th) * math.sin(yaw)]
    return {"o": [o[0], o[1]], "th": th, "z": o[2], "yaw": yaw, "roll": math.atan2(_dot(n, _cross(d, n0)), _dot(n, n0))}


def drawn(S, BL, is_ready, ch, dt):
    """A blade is drawn and put away in its own time (``S.draw_q``, 0: at home, 1: in the hand, or in both): the hand goes to the hilt, the blade out of the scabbard, and its
    point, once it is free, round to the front.  The event ``scabbard`` tells of it: ``way`` 0 it begins to slide out, 1 the point is free, 2 the point goes in, 3 it is home."""
    k, a = math.sqrt(ch["L"] / 0.92), S.act
    if abs(S.armed.x - out_of(S.draw_q)) > 1e-6:             # (something else has put it away)
        S.draw_q = 0 if S.armed.x <= 0 else 1 if S.armed.x >= 1 else 0.22 + 0.73 * (0.5 - math.sin(math.asin(1 - 2 * S.armed.x) / 3))
    q0 = S.draw_q
    if a and a["name"] == "swing" and a["kind"] == "draw":
        cw, cc, ce, _hit, _t = course(a)
        q = max(q0, FREE * a["T"] / cw) if a["T"] < cw else FREE if a["T"] < cc else lerp(FREE, 1, smooth(cc, ce, a["T"]))
    else:
        q = clamp(q0 + (dt / BL["draw"] if is_ready else -dt / BL["away"]) / k, 0, 1)
    S.draw_q = q
    for way, told in enumerate((q0 < AT_HILT <= q, q0 < FREE <= q, q0 > FREE >= q, q0 > AT_HILT >= q)):
        if told:
            S.events.append({"type": "scabbard", "way": way})
    S.armed.x, S.armed.v = out_of(q), 0.0
    if is_ready and q < 1:
        S.bl.fought = 2.4


class Blow:
    """What a blow does to hips and feet, and where everything was at the last step, for the next blow to begin there."""

    __slots__ = ("q", "hy", "v", "f", "heel", "hy1", "x1", "v1", "l1", "f1", "u1", "k1", "rm", "pole", "fought", "blade", "one", "ward", "hip", "turn", "hold", "fast", "out", "side", "at", "c1")

    def __init__(self, spring):
        self.q = spring()                                    # how much he stands ready for the next one, his left foot ahead
        self.hy = 0.0                                        # the hips' turn (right side forward)
        self.v = 0.0                                         # how fast the body goes on (m/s), where it does not come back
        self.f = [[0.0, 0.0], [0.0, 0.0]]                    # where each foot belongs from its usual place (right, left: forward, to the right)
        self.heel = [0.0, 0.0]
        self.rm, self.pole, self.fought, self.blade = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], 0.0, None
        self.one = 0                                         # which foot's turn it is (1: the right one's, 2: the left one's), and the other one waits
        self.fast = 1.0                                      # how fast that step is
        self.out = [spring(), spring()]                      # how far each foot is turned out
        self.side = 0.0                                      # his weight to the right
        self.at = [0.0] * 4                                  # where the feet are sent: on the move not all at once
        self.ward = Ward(spring)
        self.hip, self.turn, self.hold = spring(), spring(), None      # the turn of hips and shoulders in his stance; where the blade is held
        self.rest()

    def rest(self):
        self.hy1 = self.x1 = self.v1 = self.l1 = self.f1 = self.u1 = self.k1 = 0.0
        self.rm, self.c1 = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]      # (c1: knees, lean to the side, weight to the side)


class Ward:
    """What he does to meet a blow: with the shield (``a``) or with the blade (``b``), how much of it is there, and where; ``ja``, ``jb``: what the blow does to them."""

    __slots__ = ("a", "b", "at", "free", "shield", "sword", "ja", "jb", "hang", "up")

    def __init__(self, spring):
        self.a, self.b, self.at, self.free = spring(), spring(), None, spring()
        self.free.x = 1.0
        self.shield = self.sword = self.up = None
        self.hang = False                                    # a blade held with both hands hangs across the way of the other one, its point down
        self.ja, self.jb = [spring() for _ in range(3)], [spring() for _ in range(3)]


GIVE = {"shield": 0, "sword": 0}
BITE, REST = 0.15, 0.10


def course(a):
    """How a blow goes that may be stopped on its way (``stop``: when, how far the cut had come, how much what it met gives way): when it is wound up, when
    the cut is over, when he stands again, when it would land, and how far his body is with it, which is stopped as well."""
    K, q = cut_of(a), a["stop"]
    c = q["T"] + REST if q else K["wind"] + K["cut"]
    return K["wind"], c, c + K["back"], K["wind"] + K["lands"] * K["cut"], q["T"] + 0.04 * (1 - math.exp((q["T"] - a["T"]) / 0.04)) if q and a["T"] > q["T"] else a["T"]


def cut_to(a, T):
    """How much of the cut is done, ``T`` into the blow: stopped by something hard it springs back a little, in something softer it goes on a little."""
    K, q = cut_of(a), a["stop"]
    if not q or T <= q["T"]:
        return clamp((T - K["wind"]) / K["cut"], 0, 1)
    d = T - q["T"]
    return clamp(q["s"] - (0.05 if K.get("way") else 0.16 / abs(K["a"] - K["b"])) * max(0, 1 - 3 * q["give"]) * (1 - math.exp(-d / 0.035)) + 0.03 * q["give"] / K["cut"] * (1 - math.exp(-d / 0.03)), 0, 1)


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
        if w["kind"] in BLADES:                              # (put in the way of a blow it finds it, if it is only near enough)
            put(w["body"], w["muzzle"], 0.012 + 0.025 * (w.get("meets") or 0), "sword")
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
        by = "sword" if blade_of(S)["two"] else p.get("by") or ("sword" if z < -0.35 else "shield")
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


def _gone(T, l, c):
    return T["len"] * math.sin(l + 0.42 * c)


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
            _mul(_add([-math.sin(th), 0.0, 0.0], _mul(e, math.cos(th))), -1 if K.get("up") else 1))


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
        for a in (_add(d0, d1), _add(n0, n1), _add(r0, r1)):
            l = _len(a)
            if l >= 1e-3:
                break
        l = l or 1.0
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


def ready(S, inp, AC, a, g, k, blade, dt, warding=None):
    """How he stands between two blows: a foot ahead, the hips turned away a little."""
    bl, BL = S.bl, blade_of(S)
    GD = BL["guards"].get(inp.get("stance")) or BL["guards"]["middle"] if BL and BL["guards"] else None
    FE, ld = (BL or BLADES["sword"])["feet"], GD["lead"] if GD else 1
    ahead, out = [FE["front"], -FE["back"]], [0.0, 0.0]
    if ld:
        ahead.reverse()
    swings = bool(a) and a["name"] == "swing"
    bl.fought = 2.4 if swings or warding else max(0, bl.fought - dt)
    if not swings or a["open"]:
        bl.q.step(1 if blade and (S.block.x > 0.2 or bl.fought > 0 or BL["two"]) else 0, 9 / k, 1, dt)
    bl.hip.step(GD["hips"] if GD else -0.30, 9 / k, 1, dt)
    bl.turn.step(GD["turn"] if GD else 0, 9 / k, 1, dt)
    AC["tw"] = bl.turn.x * bl.q.x
    if BL and 0 < S.draw_q < 1:                              # (his right shoulder comes round to the hilt)
        AC["tw"] -= BL["sheath"]["turn"] * smooth(0, 0.6 * AT_HILT, S.draw_q) * (1 - smooth(0.45, 0.88, S.draw_q))
    bl.one = 0
    bl.fast = 1.0
    bl.v = bl.side = 0.0
    bl.hy = bl.hip.x * bl.q.x - 0.18 * g
    bl.heel = [0.0, 0.0]
    bl.f = [[ahead[0] * bl.q.x, FE["wide"] * bl.q.x], [ahead[1] * bl.q.x, -FE["wide"] * bl.q.x]]
    bl.heel[1 - ld] = FE["heel"] * bl.q.x
    S.act_crouch = max(S.act_crouch, FE["low"] * bl.q.x)
    out[ld], out[1 - ld] = FE["out"][0] * bl.q.x, FE["out"][1] * bl.q.x
    return ahead, out, FE


def out_with_it(S, inp):
    """It is drawn, and the draw is the blow."""
    BL, w = blade_of(S), inp.get("swing")
    return bool(BL and "draw" in BL["cuts"] and w and w.get("kind") == "draw" and S.draw_q < 0.05 and inp.get("armed"))


def begin(S, ch, st, swing, k, iai=False):
    """One blow: ``{"kind": "slash" | "chop" | "backhand" | "thrust" | "rise" | "draw", "pace": 1, "go": False, "target": [x, y, z]}``.  It begins where the last one ended.
    ``target``: what it should go through; he steps as far as that takes, and ``inp["track"]`` moves it until the cut begins."""
    BL, was = blade_of(S), S.act
    kind = swing.get("kind") if swing.get("kind") in BL["cuts"] and (iai or swing.get("kind") != "draw") else "slash"
    pc = clamp(swing.get("pace") or 1, 0.3, 3)
    lag = math.pow(weight.swinging(ch, S, 0, S.kit) / 0.138, 0.27)      # (what is harder to turn is slower)
    K, bl = BL["cuts"][kind], S.bl
    per = k * lerp(1, clamp(lag, 0.7, 1.8), st.get("weight") or 0) / pc
    B = bl.blade
    bl.ward.b.x = bl.ward.b.v = 0.0                          # (it begins where the blade is, wherever that was put)
    return {"name": "swing", "kind": kind, "blade": S.kit, "t": 0.0, "T": 0.0, "per": per, "dur": (K["wind"] + K["cut"] + K["back"]) * per, "done": False, "live": False, "go": bool(swing.get("go")),
            "open": False, "stop": None, "s": 0.0, "due": None, "through": [], "target": list(swing["target"]) if swing.get("target") else None,
            "on": K["on"], "step": K["foot"], "yaw": S.twist.x, "tip": 0.0, "far": 0.0, "keep": 1,
            "still": S.standing, "from": (list(B[0]), list(B[1]), list(B[2])) if B else None, "y": 0.0, "prevTip": None,
            "tw0": S.ac_tw or 0, "hy0": bl.hy1 if was else bl.hy, "x0": bl.x1, "v0": bl.v1, "l0": bl.l1, "foot": bl.f1, "leg0": cut_of(was)["leg"] if was else 0, "c0": list(bl.c1) if was else [S.act_crouch, 0.0, 0.0], "u0": bl.u1, "rm": list(bl.rm), "k0": bl.k1, "pole": list(bl.pole)}


def strike(S, a, AC, k, dt, track, ahead, out, FE):
    """Load the rear leg, step, and let go from below upwards: the hips turn first, then the shoulders, then the arm, and last the blade.
    The foot comes down as the blade is at its fastest, and is what the blow is braked against."""
    bl, K = S.bl, cut_of(a)
    t1 = a["T"] = a["t"] / a["per"]
    w1, c1, e1, hit, T = course(a)
    still = a["keep"] = a["keep"] + ((1 if S.standing else 0.3) - a["keep"]) * decay(9 / k, dt) if a["still"] else 0.3
    hold, gl = K.get("hold") or 0, K["leg"]
    r1 = smooth(c1 + 0.04 + hold, e1, t1)
    a["open"] = t1 > (c1 if a["stop"] else c1 - 0.04 * K["cut"])      # the next one may begin
    a["dur"] = e1 * a["per"]
    if a["target"] and track and T < w1:
        a["target"] = list(track)
    g1, g2, g3 = smooth(w1 - 0.12, hit - 0.09, T), smooth(w1 - 0.05, hit + 0.02, T), smooth(w1 - 0.14, hit + 0.02, T)
    a["live"] = T > w1 + 0.25 * K["cut"] and t1 < c1 and not a["stop"]
    AC["hit"] = g2 * (1 - r1)
    AC["wind"] = smooth(0, w1, T) * (1 - g2)
    bl.hy = bl.hy1 = lerp(lerp(lerp(a["hy0"], K["hips"][0], smooth(0, 0.8 * w1, T)), K["hips"][1], g1), 0, r1) + bl.hy * r1
    AC["tw"] = lerp(lerp(lerp(a["tw0"], K["turn"][0], smooth(0, 0.95 * w1, T)), K["turn"][1], g2), 0, r1) + AC["tw"] * r1
    AC["lean"] = bl.l1 = lerp(lerp(lerp(a["l0"], K["lean"][0], smooth(0, w1, T)), K["lean"][1], g2), 0, r1)
    xw = bl.x1
    x1 = lerp(lerp(a["x0"] + a["v0"] * T * (1 - smooth(0, 0.16, T)), -K["load"] * still, smooth(0, w1 - 0.10, T)), a["on"] * still, g3)
    bl.x1 = x1 * (1 - r1)
    bl.v1 = (bl.x1 - xw) / dt * a["per"]
    S.act_back = -bl.x1 * k
    wy = K["side"]
    for i, (v0, v1, v2) in enumerate(((FE["low"] + 0.05, K["deep"], S.act_crouch), (-0.7 * wy, wy, 0), (0.4 * wy * still, -0.15 * wy * still, 0))):
        bl.c1[i] = lerp(lerp(lerp(a["c0"][i], v0, smooth(0, w1, T)), v1, g2), v2, r1)
    S.act_crouch, AC["side"], bl.side = bl.c1
    # (the foot that stays behind turns on its ball, its heel up and out, as the hips go round over it)
    bl.u1 = lerp(a["u0"] * (1 - smooth(0, 0.8 * w1, T)), 0.46 * still, g2) * (1 - r1)
    bl.heel[1 - gl] = max(bl.heel[1 - gl] * r1, bl.u1)
    out[gl] = lerp(out[gl], 0.04, smooth(w1 - 0.10, w1 + 0.05, T) * (1 - r1))
    out[1 - gl] = lerp(out[1 - gl], FE["out"][1], g1 * (1 - r1))
    bl.f1 = a["step"] if T > w1 - 0.09 and (t1 < c1 + 0.10 + hold or (bl.f1 and S.legs[gl].swing and t1 < e1)) else a["foot"] if T < w1 and a["leg0"] == gl else 0
    if bl.f1 and a["still"]:
        bl.f[gl] = [bl.f1, -0.03 if gl else 0.03]
    bl.one = gl + 1 if a["still"] and t1 < c1 else 0
    # (the foot that was in front has gone on, and the other one is drawn up behind it, not past it; and goes back first)
    if K.get("follow") and a["still"] and ahead[gl] > 0:
        if T > hit - 0.02 and t1 < c1 + 0.12 + hold:
            bl.f[1 - gl][0] += K["follow"]
            bl.one, bl.fast = 2 - gl, 1.4
        elif c1 < t1 < c1 + 0.38 + hold:
            bl.one, bl.fast = 2 - gl, 1.4
    if a["go"] and a["still"] and t1 > c1:                   # (so far that the right foot is where it belongs in his stance, and the left one steps up past it)
        x = t1 - c1 - 0.04
        bl.v = (a["step"] - ahead[gl]) * k * 6 * (x * (e1 - t1) / math.pow(e1 - c1 - 0.04, 3) if x > 0 and t1 < e1 else 0) / a["per"]


def shield_room(S, act):
    """How far the shield gets out of the way of a blow: forward, up, to the right."""
    K = cut_of(act)
    c1, R = course(act)[1], K["room"]
    to = _lerp3(R, K["low"], min(1, -act["tip"] / 0.7)) if K.get("low") and act["tip"] < 0 else R
    S.bl.rm = _mul(_lerp3(_mul(act["rm"], 1 - smooth(0, 0.8 * K["wind"], act["T"])), to, smooth(R[3], R[4], act["T"])), 1 - smooth(c1 + 0.12, c1 + K["back"], act["T"]))
    return S.bl.rm


def swung(S, ch, inp, dt, B, root, chest, u, f, tws, twd, twp, w, act, lag=None):
    """All that is done with a sword: held before him with both hands, drawn and put away, in a blow (``act``, or None) or against one (``S.bl.ward``).  A blow's way is
    laid where he faces, and not where his shoulders have turned to by then (they are turned later, all together: here it is turned back by as much).  Gives the sword, how
    far each shoulder goes with its arm, where the elbows point (how much, right, left), and the scabbard with the hand at it."""
    kind, BL = S.kit, blade_of(S)
    bl, T, A, W, D, two, dq = S.bl, ch["torso"], ch["arms"], S.bl.ward, weight.thing(ch, kind), BL["two"], S.draw_q
    tf, y0, k1, wb, ke = S.twist.x, chest[1], math.sqrt(ch["L"] / 0.92), W.b.x, 0
    thick = max(0, ch["bulk"]["front"] - 0.12) if ch.get("bulk") else 0
    s0, ra = _sub([0, 0, T["shoulderW"]], _mul(u, 0.04)), A["upper"] + A["lower"]
    hx0, jh = (D["fore"][0] - D["grip"][0], smooth(FREE + 0.02, 0.97, dq)) if two else (0, 0)
    give, pole, meets, K, vw = [None, None], None, 0, None, None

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

    def both(p, d, much, r=1):                               # the same for both hands (jh: how much the left one is on the hilt), one after the other till both reach
        pg, dg, sg, l8, l7 = twd(p, -tws), twd(d, -tws), [None, None], 0.93 * ra, 0.055 * ra
        for _m in range(4):
            for i in (1, 0) if two and jh > 0 else (0,):
                on = jh if i else r
                rv = _sub(_add(pg, _mul(dg, hx0 if i else 0)), _sub([0, 0, -T["shoulderW"] if i else T["shoulderW"]], _mul(u, 0.04)))
                rl = _len(rv) or 1
                sg[i] = _mul(rv, 0.06 * smooth(0.83 * ra, 0.83 * ra + 0.13, rl) / rl * much * on)
                r9 = _sub(rv, sg[i])
                l9 = _len(r9) or 1
                if l9 > l8:
                    pg = _sub(pg, _mul(r9, on * (l9 - l8 - l7 * (1 - math.exp((l8 - l9) / l7))) / l9))
        return pg, sg

    def edge(at, much):                                      # that blade in the body's frame, from the hilt to the point, and the hand
        p = _add(at[0], [0, act["y"] - chest[1], 0])
        g = _add(chest, twd((both(p, at[1], much) if two and not K.get("one") else within(p, much))[0], tws))
        return _add(g, _mul(at[1], D["body"] - D["grip"][0])), _add(g, _mul(at[1], D["len"] - D["grip"][0])), g
    d1, n1 = twd(w["dir"], tws), twd(w["up"], tws)
    p1 = _add(_sub(twp(w["grip"], chest, tws), chest), _mul([-0.06, -0.03, 0.09], clamp(W.a.x, 0, 1)))      # (the sword makes room for the shield)
    if two:
        p1, d1, n1 = _held(S, inp, B, BL["guards"], thick, tf, k1, lag, dt)
    # Drawing it, and putting it away: the same way back. As long as the point is in the scabbard, the blade lies on the line from the hand to the scabbard's mouth, and the
    # scabbard with it; the left hand draws that back.
    Q = BL["sheath"]
    iai = bool(act) and act["kind"] == "draw"
    hm, hd, hn = home_of(BL, root, u, f, [0, 0, 1], hip_wide(ch))
    hm = _sub(hm, chest)

    def axes(v):
        return [v[0] * f[0] + v[1] * u[0], v[0] * f[1] + v[1] * u[1], v[2]]
    x3 = smooth(AT_HILT, FREE, dq)
    x3 = 1 if iai and act["T"] >= cut_of(act)["wind"] else lerp(x3 * x3, x3, 0.4)
    mo = _add(hm, _mul(hd, Q["pull"] * k1 * (x3 if dq < FREE or (iai and dq <= FREE) else 1 - smooth(FREE + 0.03, 0.9, dq))))
    ds, ns, DR = hd, hn, None
    if dq < 1:
        h0 = _sub(hm, _mul(hd, D["body"] - D["grip"][0]))
        h1 = _add(_add(hm, _mul(hd, Q["pull"] * k1)), _mul(axes(Q["out"]), 0.97 * (D["len"] - D["grip"][0]) / _len(Q["out"])))
        hq = smooth(0.80 * AT_HILT, 1.35 * AT_HILT, dq)
        pg, sg3 = both(_lerp3(h0, h1, x3), hd, hq, hq)
        p3, n3 = twd(pg, tws), _lerp3(hn, axes(Q["roll"]), x3)
        d3 = _sub(mo, p3)
        d3 = _mul(d3, 1 / (_len(d3) or 1))
        n3 = _sub(n3, _mul(d3, _dot(n3, d3)))
        n3 = _mul(n3, 1 / (_len(n3) or 1))
        DR = (p3, d3, n3, sg3)
        ds, ns = (d3, n3) if dq <= FREE else turn_to(d3, n3, hd, hn, smooth(FREE, 0.92, dq))
        if dq < FREE:
            p1, d1, n1 = p3, d3, n3
        elif not iai:
            x4 = smooth(FREE, 1, dq)
            if Q.get("via"):
                vd = _mul(axes(Q["via"]["way"]), 1 / _len(Q["via"]["way"]))
                vn = _cross(axes(Q["via"]["over"]), vd)
                vn = _mul(vn, 1 / _len(vn))
                d1, n1 = turn_to(*turn_to(d3, n3, vd, vn, x4), *turn_to(vd, vn, d1, n1, x4), x4)
            else:
                d1, n1 = turn_to(d3, n3, d1, n1, x4)
            p1 = _add(_lerp3(p3, p1, x4), [0.05 * math.sin(math.pi * x4), 0, 0])
    if act:
        K, t2 = cut_of(act), act["T"]
        cw, cc, ce, hit, _t = course(act)
        sweet = D["len"] - D["grip"][0] - 0.05 if K.get("way") else D["body"] + 0.72 * (D["len"] - D["body"]) - D["grip"][0]
        a9 = cut_at(K, K["lands"])
        # (where his chest will have gone by then, over his hips)
        gone = [_gone(T, K["lean"][1], K["deep"]) - _gone(T, bl.l1, bl.c1[0]), 0, T["len"] * (math.sin(bl.c1[1]) - math.sin(K["side"])) - 0.5 * (0.15 * K["side"] * act["keep"] + bl.c1[2]) * k1]
        v9 = _add([a9[0][0] + thick, a9[0][1], a9[0][2]], _mul(a9[1], sweet))
        if act["target"]:
            # what it takes to get there: how much of a step, how far up or down and round, and what the arm makes up for
            if t2 < cw:
                tv, hx = _sub(_sub(B["to_l"](act["target"]), chest), gone), math.sqrt(v9[0] * v9[0] + v9[1] * v9[1])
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
            ap = _sub(ap, [(bl.x1 - act["stop"]["x"]) * k1 + _gone(T, bl.l1, bl.c1[0]) - act["stop"]["l"], 0, 0])
        if iai and t2 < cc:
            s5 = smooth(0, 0.30, sn)
            y0 = lerp(chest[1], act["y"], s5)
            if t2 >= K["wind"]:
                d1, n1 = turn_to(DR[1], DR[2], ad, an, s5)
                p1 = _lerp3(DR[0], ap, s5)
        elif t2 < K["wind"]:
            if not act["from"]:
                act["from"] = (p1, d1, n1)
            s2, F0 = smooth(0, K["wind"], t2), act["from"]
            d1, n1 = turn_to(F0[1], F0[2], ad, an, s2)
            p1 = _lerp3(F0[0], ap, s2)
            if K.get("bow"):
                p1[0] += K["bow"] * math.sin(math.pi * s2)
        elif t2 < cc:
            p1, d1, n1, y0 = ap, ad, an, act["y"]
        else:                                                # (what stopped it is still there: the hands come back before the body does)
            s2, stopped = smooth(cc, ce, t2), two and act["stop"]
            d1, n1 = turn_to(ad, an, d1, n1, s2 * s2 if stopped else s2)
            p1 = _lerp3(ap, p1, s2)
            if stopped:
                p1[0] -= 1.2 * max(bl.x1, 0) * k1 * s2
            y0 = lerp(act["y"], chest[1], s2)
        if t2 < hit and not act["stop"]:                     # for whoever wants to meet it
            a8, a7, on = cut(max(K["lands"] - 0.03, 0)), cut(K["lands"]), _add(gone, [(act["on"] * act["keep"] - bl.x1) * k1, 0, 0])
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
        vw, lv, sr = v2, 0.16, [0, 0, T["shoulderW"]]
        if two:                                              # (there is no shield: it is met before it comes to a shoulder, and where his hands can be, further up that blade)
            if b2[0] < -0.3 and v2[0] > -0.7:
                o2 = _add(o2, _mul(b2, clamp((o2[0] - chest[0] - 0.36 - thick) / -b2[0], -0.55, 0)))
            lv = min((0.30 + (o2[2] - chest[2]) * (1 if v2[2] > 0 else -1)) / abs(v2[2]) if abs(v2[2]) > 0.1 else 9, (0.16 - o2[1] + chest[1]) / -v2[1] if v2[1] < -0.1 else 9)
            lv = clamp(lv, 0.24, 0.42)
        c9, d2 = _sub(_sub(o2, _mul(v2, lv)), chest), _cross(v2, b2)
        dl = _len(d2)
        d2 = _mul(d2, 1 / dl) if dl > 0.25 else [0.2, 0.98, 0]
        if ((d2[1] < 0) != (c9[1] < -0.38)) if abs(d2[1]) > 0.35 else d2[2] > 0:
            d2 = _mul(d2, -1)
        if two:                                              # (the point up or hanging down, whichever way both hands reach it better; and that is not changed under way)
            if not W.sword:
                def far(g, d):
                    return max(_len(_sub(g, sr)), _len(_add(_add(g, _mul(d, hx0)), sr)))
                W.hang = v2[0] > -0.6 and far(_add(c9, _mul(d2, 0.30)), _mul(d2, -1)) < far(_sub(c9, _mul(d2, 0.30)), d2) - 0.04
                W.up = d2
            if _dot(d2, W.up) < 0:
                d2 = _mul(d2, -1)
            W.up = d2
            if W.hang:
                d2 = _mul(d2, -1)
        d2 = _towards(d2, [1, -0.3 if two and W.hang else 0.3, 0], 0.18)
        n2, sl = _sub(v2, _mul(d2, _dot(v2, d2))), 0.30
        if two and v2[0] < -0.4:                             # (a thrust is met further out, where the hands can be)
            lv = lerp(lv, clamp((0.28 + thick + 0.30 * d2[0] + chest[0] - o2[0]) / -v2[0], 0.24, 0.62), smooth(0.4, 0.8, -v2[0]))
            c9 = _sub(_sub(o2, _mul(v2, lv)), chest)
        g2 = _sub(c9, _mul(d2, sl))
        while two and sl > 0.12 and _len(_sub(g2, sr)) > 0.93 * ra:
            sl -= 0.03
            g2 = _sub(c9, _mul(d2, sl))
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
        x2 = meets = clamp(wb, 0, 1)
        d1, n1 = turn_to(d1, n1, W.sword[1], W.sword[2], x2)
        p1 = _lerp3(p1, W.sword[0], x2)
    else:
        W.sword = None
    jb = [W.jb[0].x, W.jb[1].x, W.jb[2].x]
    if abs(jb[0]) + abs(jb[1]) + abs(jb[2]) > 1e-5:
        p1 = _add(p1, jb)
    if act or wb > 0.002:
        if two:
            pg, give = both(p1, d1, 1)
        else:
            pg, g1 = within(p1, max(ke, clamp(wb, 0, 1) if wb > 0.002 else 0))
            give = [g1, None]
        way = (_lerp3(act["pole"], K["pole"], smooth(0, 0.20, t2)) if act["k0"] > 0 else list(K["pole"])) if act else None
        left = [way[0], way[1], -way[2]] if way else None
        # (with both hands on the hilt the elbows are behind the blade, seen from where the blow comes)
        pw = [vw[0] - 0.1, vw[1] - 0.4, vw[2]] if two and vw else [-0.2, -0.7, 0.9]
        if wb > 0.002:
            x2 = clamp(wb, 0, 1)
            way, left = _lerp3(way, pw, x2) if way else pw, _lerp3(left, pw, x2) if left else pw
            ke = max(ke, x2)
        bl.k1, bl.pole = ke, way
        pole = (ke, way, left)
        w = prop_by(kind, _add(chest, pg), twd(d1, -tws), twd(n1, -tws), ch)
    elif dq < FREE or two:
        pg, give = (twd(p1, -tws), DR[3] if dq > 0 else [None, None]) if dq < FREE else both(p1, d1, 1)
        w = prop_by(kind, _add(chest, pg), twd(d1, -tws), twd(n1, -tws), ch)
    elif jb[0] or jb[1] or jb[2] or W.a.x > 1e-4 or dq < 1:
        w = prop_by(kind, _add(chest, twd(p1, -tws)), twd(d1, -tws), twd(n1, -tws), ch)
    bl.blade = (p1, d1, n1)
    if meets > 0:
        w["meets"] = meets
    # the scabbard, and the left hand that holds it at its mouth and goes from there to the hilt
    o = _add(chest, mo)
    return w, give, pole, {"o": o, "dir": ds, "up": ns, "k": smooth(0, 0.18, dq) if Q["hold"] and dq < 1 else 0, "j": jh, "hand": _add(o, _mul(ds, 0.03))}


def _held(S, inp, B, guards, thick, tf, k1, lag, dt):
    """The guard: where hands and blade are between blows.  Running, the blade goes up beside the head; whoever has stood for a while and has not been told how to hold it lets it sink."""
    def at(g):
        d = _mul(g["way"], 1 / _len(g["way"]))
        n = _cross(g["over"], d)
        return [g["hand"][0] + thick, g["hand"][1], g["hand"][2]], d, _mul(n, 1 / _len(n))

    def mix(a, b, t):
        return (_lerp3(a[0], b[0], t), *turn_to(a[1], a[2], b[1], b[2], t))
    told, gp = inp.get("stance"), B["gp"]
    g = guards.get(told) or guards["middle"]
    now, eas = at(g), 0.5 * max(smooth(0.8, 2.2, S.idle_t), clamp(inp.get("low") or 0, 0, 1)) * (0 if B["aim"] else 1) * (1 - smooth(0, 1, S.bl.fought))
    if not told and eas > 0:
        now = mix(now, at(guards["low"]), eas)
    if g is not guards["beside"] and gp["run"] * gp["moving"] > 0:
        now = mix(now, at(guards["beside"]), clamp(gp["run"] * gp["moving"], 0, 1) * (1 - 0.7 * S.aim_k))
    p, d, n = S.bl.hold = mix(S.bl.hold, now, decay(9 / k1, dt)) if S.bl.hold else now
    c, s = math.cos(tf), math.sin(tf)

    def yaw(v):
        return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]
    if lag:
        p = _add(p, [weight.within(lag[0], 0.07), weight.within(lag[1], 0.09), weight.within(lag[2], 0.07)])
    d = yaw(_towards(d, _add(d, _mul([-d[1], d[0], 0], 0.02 * B["idle"] * math.sin(TAU * S.t / B["P"]))), 1))
    n = yaw(n)
    n = _sub(n, _mul(d, _dot(n, d)))
    return yaw(p), d, _mul(n, 1 / _len(n))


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
            # (a thrust along a blade that is there to meet it is met by it)
            if g < 0 and (g < was[j] - 1e-9 or (K.get("way") and s9 > 0.25 and near[j].get("what") == "sword" and near[j]["r"] > 0.026)):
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
    heavy = D["mass"] + 2 if K.get("way") else clamp(weight.swinging(ch, S, 0, S.kit) / (arm * arm), 0.1, 3) + 0.6
    S.events.append({"type": "met", "kind": act["kind"], "what": q.get("what") or "", "who": q.get("who"), "at": o0, "dir": _sub(o1, o0), "speed": speed,
                     "push": heavy * speed, "give": give})
    if give < 1:
        act["stop"] = {"T": K["wind"] + s * K["cut"], "s": s, "give": give, "x": S.bl.x1, "l": _gone(ch["torso"], S.bl.l1, S.bl.c1[0])}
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
