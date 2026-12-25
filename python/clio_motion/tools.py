# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Work with tools: a hammer, an axe, a pickaxe and a shovel (js/tools.js; notes/life-and-models.md, 21).

A tool has a place where it works, a hand that stays and one that slides, and a way of its own.  All a blow needs to be told is what is worked on (``at``) and which way the tool
goes into it (``into``): how far he bends his back and his knees for that, how the handle lies as it lands and where his hands are then follows from there.  From that one place the
blow is laid backwards: the hands go up on an arc about the shoulders (a hammer: about the elbow), the tool turns further than they do, and on the way down it comes after them and
overtakes them.  A right hand near the head carries an axe up and slides down to the other one as it falls.

    inp["kit"], inp["armed"] = "axe", True           # in the hand; inp["stance"] = "shoulder": he carries it on his shoulder
    inp["work"] = {"at": [x, y, z], "into": [0, -1, 0]}      # for as long as this is given he works there, standing; True: at something before him
        at     what is hit; the ground where he digs
        into   which way the tool goes into it: down on a log or a nail, level into a wall or a tree (down, if not given)
        rate   blows in a second (else as people do, and slower with a heavier tool)
        deep   how deep it goes in (m)
        hold   where his other hand holds what the hammer hits; to: where he throws what he digs up
    work_from(ch, "axe", {"at": at, "into": into}, heading)      # where to stand for that
    work_spot(S, ch, terrain)                                     # what True means for him
    S.events: {"type": "work", "tool", "kind": "swing" (it starts down) | "hit" | "dig" | "lift" | "throw", "n", "pos", "dir", "speed" (m/s), "mass", "vel" (what is thrown), "falls" (s)}
"""
from __future__ import annotations

import math

from . import weight
from .kernel import clamp, lerp, smooth

# at: where on it the work is done (along it from its end, up); left: the hand that stays (from the end, m; None: it holds the work instead), far and near: the right hand as it lands and
# while it carries the head up; high: and at the top; carry: where it has it when it is only carried, hang: how the tool lies then (radians, up); up, down, stay: seconds; arc: how far
# the arms go up, turn: how far the tool turns (radians), rise: how far out the hands are at the top, of what they are as it lands, fold: how much nearer on the way there; snap: how much of
# the hands' speed is left as it lands; out: how far the tool leans out to the side at the top, past his shoulder; time: a shovelful (s); bite: how deep it goes in (m); tilt: how far the
# handle may be from square to its way, skew: what that costs; want: how far out the arms should be, of their length; bow, sink: how far his back and his knees go into it at least; top:
# knees and back at the top; most: the most he bends his knees; feet as in BLADES; load: what is on it (kg)
TOOLS = {
    "hammer": {"at": [0.315, -0.055], "left": None, "far": 0.07, "near": 0.07, "high": 0.07, "carry": 0.07, "hang": -0.45, "up": 0.32, "down": 0.18, "stay": 0,
               "arc": 1.05, "turn": 1.95, "rise": 1, "fold": 0, "snap": 0.55, "out": 0.55, "bite": 0, "tilt": 0.35, "skew": 0.35, "want": 0.82, "bow": 0.16,
               "sink": 0.08, "top": [0.04, 0.02], "most": 1.4, "feet": {"front": 0.1, "back": 0.11, "wide": 0.02, "out": [0.05, 0.4]}},
    "axe": {"at": [0.825, -0.115], "left": 0.07, "far": 0.21, "near": 0.62, "high": 0.34, "carry": 0.68, "hang": 0.1, "up": 1, "down": 0.36, "stay": 0.5, "arc": 1.95,
            "turn": 2.35, "rise": 0.8, "fold": 0.26, "snap": 0.3, "bite": 0.045, "tilt": 0.6, "skew": 0.35, "want": 0.84, "bow": 0.42, "sink": 0.28, "top": [0, -0.14],
            "most": 0.8, "feet": {"front": 0.04, "back": 0.05, "wide": 0.12, "out": [0.15, 0.15]}},
    "pickaxe": {"at": [0.855, -0.29], "left": 0.08, "far": 0.24, "near": 0.58, "high": 0.36, "carry": 0.7, "hang": 0.08, "up": 0.85, "down": 0.36, "stay": 0.4,
                "arc": 1.65, "turn": 1.95, "rise": 0.82, "fold": 0.24, "snap": 0.3, "bite": 0.09, "tilt": 0.95, "skew": 0.12, "want": 0.84, "bow": 0.6, "sink": 0.3,
                "top": [0.08, 0.02], "most": 0.7, "feet": {"front": 0.14, "back": 0.16, "wide": 0.1, "out": [0.05, 0.35]}},
    "shovel": {"at": [1.22, 0], "left": 0.44, "far": 0.05, "near": 0.05, "carry": 0.62, "hang": -0.06, "time": 3.4, "bite": 0.17, "tilt": 0.7, "skew": 0.2, "want": 0.55,
               "bow": 0.55, "sink": 0.3, "top": [0.05, 0.06], "most": 0.7, "feet": {"front": 0.24, "back": 0.22, "wide": 0.07, "out": [0.1, 0.6]}, "load": 3.2},
}
BACK, ARM, NECK = 0.30, 0.90, 0.04                           # how much of a bend the hips take back; how far an arm goes as it is swung; how far the shoulders are below the chest's point


def _add(a, b):
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def _mul(a, k):
    return [a[0] * k, a[1] * k, a[2] * k]


def _mad(a, b, k):
    return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _len(a):
    return math.sqrt(_dot(a, a))


def _unit(a):
    l = _len(a) or 1
    return [a[0] / l, a[1] / l, a[2] / l]


def _lerp3(a, b, t):
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]


def _thick(ch):
    return max(0, ch["bulk"]["front"] - 0.12) if ch.get("bulk") else 0


def _mid(x, ground, ch, c, th):
    """The middle between his shoulders with his knees bent by ``c`` and his back by ``th``, in his own frame."""
    Ts = ch["torso"]["len"] - NECK
    return [x + Ts * math.sin(th) * (1 - BACK), ground + ch["rootHeight"] * (1 - ch["crouchDrop"] * c) + Ts * math.cos(th), 0]


def _plane(x, ground, ch, L, at, into):
    """The way from his hands to the work as far as it is square to ``into``, a little upwards where that can be (a nail in a wall is hit with the hammer upright)."""
    m, up = _mid(x, ground, ch, 0.1, 0.25), [0, 1, 0]
    if L["left"] is None:
        m[2] += ch["torso"]["shoulderW"]
    a = _sub(at, m)
    a = _mad(a, into, -_dot(a, into))
    return _unit(_mad(a, _mad(up, into, -_dot(up, into)), 0.6))


def _landed(L, at, into, e, dl, deep):
    """How the tool lies as it lands: its rear end, the way it points, its back."""
    c, s = math.cos(dl), math.sin(dl)
    d, n = _add(_mul(e, c), _mul(into, s)), _sub(_mul(e, s), _mul(into, c))
    return _mad(_mad(_mad(at, into, deep), d, -L["at"][0]), n, -L["at"][1]), d, n


def _dug(L, at, into, dl, deep):
    """The same for a shovel: its upper end is beside him and not before him, so it points a little to the left."""
    e = _unit([(0 if i else 1) - into[i] * into[0] for i in range(3)])
    d = _unit(_add(_add(_mul(into, math.cos(dl)), _mul(e, math.sin(dl))), [0, 0, -0.18]))
    return _mad(_mad(at, into, deep), d, -L["at"][0]), d, _unit([-d[1] * d[0], d[0] * d[0] + d[2] * d[2], -d[1] * d[2]])


def plan(x, ground, ch, name, at, into, deep=None):
    """Of all the ways to stand there and hit it the one that costs least: a bent back, bent knees, a handle that is not square to its way, arms that are too long or too short.
    Gives that cost, how far his knees and his back are bent, and how the handle lies."""
    L, T, thick, Ra, best = TOOLS[name], ch["torso"], _thick(ch), ARM * (ch["arms"]["upper"] + ch["arms"]["lower"]), None
    e, Ts, sw, want = _plane(x, ground, ch, L, at, into), T["len"] - NECK, T["shoulderW"], L["want"] * Ra
    if deep is None:
        deep = L["bite"]
    ways = []
    for i in range(15):
        c = 0.1 * i
        for j in range(25):
            th = 0.05 * j
            if not (c > L["most"] or th < 0.2 * c):
                ways.append((c, th, _mid(x, ground, ch, c, th), Ts * math.cos(th), Ts * math.sin(th),
                             c * (1 + 0.3 * c), 0.6 * th * (1 + 0.8 * th), 2.5 * max(L["bow"] - th, 0), 2.5 * max(L["sink"] - c, 0)))
    for k in range(8):
        dl = L["tilt"] * k / 7
        o, d, _n = _dug(L, at, into, dl, deep) if L.get("time") else _landed(L, at, into, e, dl, deep)
        hr, hl = _mad(o, d, L["far"]), None if L["left"] is None else _mad(o, d, L["left"])
        for c, th, m, y, s, c1, c2, c3, c4 in ways:
            r = _len(_sub(hr, [m[0], m[1], m[2] + sw]))
            q = _len(_sub(hl, [m[0], m[1], m[2] - sw])) if hl else want

            def before(h):                                   # how far a hand is before him, at its height
                return h[0] - (m[0] - s * (1 - clamp((h[1] - m[1]) / y + 1, 0, 1)))
            cost = (40 * (max(r - Ra, 0) + max(q - Ra, 0)) + 4 * (max(want - r, 0) + max(want - q, 0))
                    + 20 * ((0 if L.get("time") else max(0.20 + thick - before(hr), 0)) + (max(0.22 + thick - before(hl), 0) if hl else 0))
                    + c1 + c2 + c3 + c4 + L["skew"] * dl * (1 + dl))
            if best is None or cost < best[0]:
                best = (cost, c, th, dl)
    return best


def _planned(S, ch, B, name, at, into, deep):
    a = B["to_l"](at)
    _cost, c, th, dl = plan(S.x, S.g_ref.x, ch, name, a, _unit(_sub(B["to_l"](_add(at, into)), a)), deep)
    return {"at": list(at), "into": list(into), "deep": deep, "c": c, "th": th, "dl": dl}


def _mixed(a, b, t):
    if t >= 1:
        return b
    return {"at": _lerp3(a["at"], b["at"], t), "into": _unit(_lerp3(a["into"], b["into"], t)), "deep": lerp(a["deep"], b["deep"], t), "c": lerp(a["c"], b["c"], t),
            "th": lerp(a["th"], b["th"], t), "dl": lerp(a["dl"], b["dl"], t)}


def _down(name):
    return [0.42, -0.9, 0] if TOOLS[name].get("time") else [0, -1, 0]


def work_from(ch, name, work, heading=0.0, ground=0.0):
    """Where to stand for a piece of work (``{"at", "into", "deep"}``): ``x``, ``z``, ``heading``, ``cost``, ``far``.  ``heading``: which way he would rather face; what is hit from the
    side (a tree) is before him, and the way into it to his left.  ``ground``: how high the floor is there."""
    L, at, into, h, best = TOOLS[name], work["at"], _unit(work.get("into") or _down(name)), heading or 0, None
    z = ch["torso"]["shoulderW"] if L["left"] is None else 0
    if math.sqrt(into[0] * into[0] + into[2] * into[2]) > 0.5:
        h = math.atan2(into[2], into[0]) if L["left"] is None else h if L.get("time") else math.atan2(into[0], -into[2])
    c, s = math.cos(h), math.sin(h)
    il = [math.sqrt(1 - into[1] * into[1]), into[1], 0] if L.get("time") else [into[0] * c + into[2] * s, into[1], -into[0] * s + into[2] * c]
    x = 0.24
    while x <= 1.5:
        cost = plan(0, ground, ch, name, [x, at[1], z], il, work.get("deep"))[0] + 0.5 * abs(x - (0.7 if L["bite"] > 0.05 else 0.6))
        if best is None or cost < best[0] - 1e-9:
            best = (cost, x)
        x += 0.02
    return {"x": at[0] - best[1] * c + z * s, "z": at[2] - best[1] * s - z * c, "heading": h, "cost": best[0], "far": best[1]}


def work_spot(S, ch, terrain, side=False):
    """What he works on if he is not told: a nail on a bench, a log on a block, the ground before him; ``side``: a nail in a wall, a tree.  None: he has no tool in his hands."""
    name = S.kit
    if name not in TOOLS:
        return None
    L, T, k, c, s, one = TOOLS[name], ch["torso"], ch["L"] / 0.92, math.cos(S.h), math.sin(S.h), TOOLS[name]["left"] is None
    way = ([1, 0, 0] if one else _unit([0, -0.45, -1])) if side else None
    y = ((1.36 if one else 0.78) * k if side else ch["rootHeight"] + T["len"] - NECK - ch["arms"]["upper"] - 0.30 * k if name == "hammer" else 0.72 * k if name == "axe" else 0)
    into = way or _down(name)
    x, z = work_from(ch, name, {"at": [0, y, 0], "into": [-way[2], way[1], 0] if way and not one else into}, 0)["far"], T["shoulderW"] if one else 0

    def w(a, b):
        return [S.px + a * c - b * s, 0, S.pz + a * s + b * c]
    at, to = w(x, z), w(0.35 * k, -1.9 * k)
    at[1] = S.g_ref.x + y if y > 0 else terrain(at[0], at[2])
    to[1] = terrain(to[0], to[2])
    return {"at": at, "into": _unit([into[0] * c - into[2] * s, into[1], into[0] * s + into[2] * c]), "to": to}


def begin(S, ch, B, work, k):
    name = S.kit
    L, D, o, c, s, dn = TOOLS[name], weight.thing(ch, name), work_spot(S, ch, B["ground"]) if work is True else work, math.cos(S.h), math.sin(S.h), _down(name)
    into = _unit(o["into"]) if o.get("into") else [dn[0] * c, dn[1], dn[0] * s]
    p = _planned(S, ch, B, name, o["at"], into, o["deep"] if o.get("deep") is not None else L["bite"])
    return {"name": "work", "tool": name, "t": 0.0, "dur": 1e9, "done": False, "on": True, "w": 0.0, "stage": 0, "x": 0.0, "n": 0, "amp": 0.55 if name == "hammer" else 0.9,
            "p0": p, "p1": p, "p": p, "hold": list(o["hold"]) if o.get("hold") else None, "to": list(o["to"]) if o.get("to") else None,
            "slow": math.pow(D["mass"] / D["was"] if D.get("was") else 1, 0.27) * k, "hit": None, "prev": None, "vel": [0, 0, 0], "sh": 0.0, "st": 0.0, "load": 0, "lies": None}


def _secs(a, L, rate):
    """Of the three parts of a blow, for so many in a second."""
    T = [L["up"] * a["slow"], L["down"] * a["slow"], L["stay"] * a["slow"]]
    if not rate:
        return T
    al, want = T[0] + T[1] + T[2], clamp(1 / rate, 0.22, 8)
    if want >= al:
        return [T[0], T[1], T[2] + want - al]
    T[2] = max(0, T[2] - (al - want))
    al = T[0] + T[1] + T[2]
    return [t * (want / al) for t in T] if want < al else T


def tick(S, ch, inp, dt, B, AC, a, k):
    """One step of it.  Gives how far each foot is turned out, or None: he has done with it."""
    L, W, bl = TOOLS[a["tool"]], inp.get("work"), S.bl
    told, rate = isinstance(W, dict), (W.get("rate") or 0) if isinstance(W, dict) else 0
    ok = bool(W) and S.standing and S.kit == a["tool"] and bool(inp.get("armed") or ch["mount"].get("civil")) and not S.jump
    a["t"] += dt
    if not ok and a["on"] and (not S.standing or not (a["stage"] == 1 and a["x"] > 0.25) or L.get("time")):
        a["on"] = False
    a["w"] = clamp(a["w"] + (dt / (0.55 * k) if a["on"] else -dt / ((0.55 if S.standing else 0.28) * k)), 0, 1)
    if not a["on"] and a["w"] <= 0:
        S.act = None
        return None
    w, F, on, one = smooth(0, 1, a["w"]), L["feet"], 1 if a["on"] else 0, L["left"] is None
    if told:
        a["to"] = list(W["to"]) if W.get("to") else a["to"]
        a["hold"] = list(W["hold"]) if W.get("hold") else None

    def renew():                                             # the next one goes where the work is now
        a["p0"] = a["p1"]
        if not a["on"] or not told:
            return
        i1, d1, was = _unit(W["into"]) if W.get("into") else a["p1"]["into"], W["deep"] if W.get("deep") is not None else L["bite"], a["p1"]
        if _len(_sub(W["at"], was["at"])) + _len(_sub(i1, was["into"])) + abs(d1 - was["deep"]) > 0.002:
            a["p1"] = _planned(S, ch, B, a["tool"], W["at"], i1, d1)
    side = lat = 0
    sb = None
    if L.get("time"):
        q = a["x"]
        a["x"] += dt / (clamp(1 / rate, 1.6, 12) if rate else L["time"] * a["slow"])
        if a["x"] >= 1:
            a["x"] -= 1
            a["n"] += 1
            renew()
        a["p"] = a["p1"] if a["x"] < 0.5 else _mixed(a["p0"], a["p1"], smooth(0.80, 1, a["x"]))
        for kind, x in (("dig", 0.13), ("lift", 0.42), ("throw", 0.70)):
            if a["on"] and (q < x or q > a["x"]) and x <= a["x"] < x + 0.2 and a["w"] > 0.6:
                a["hit"] = kind
        if a["hit"] == "dig":
            a["load"] = 1
        J = _scoop(S, ch, B, a, L)
        c, th, tw = J[6], J[7], J[8]
        hy = -0.45 * tw
        AC["lean"] += w * (th - 0.42 * c)
    else:
        T = _secs(a, L, rate)
        # (first he puts it to where it is to go, and then he lifts it; called away, he lets it down again the way it came)
        a["x"] = max(a["x"] + ((1 if a["n"] or a["w"] > 0.7 or a["x"] > 0 else 0) if a["on"] else -1.3 if a["stage"] == 0 else 1 if a["stage"] == 1 else 0) * dt / (T[a["stage"]] or 1e-300), 0)
        for _ in range(3):
            if a["x"] < 1:
                break
            over = (a["x"] - 1) * T[a["stage"]]
            if a["stage"] == 1:
                a["n"] += 1
                if a["w"] > 0.6:
                    a["hit"] = "hit"
                a["stage"] = 2
            elif a["stage"] == 0:
                a["stage"] = 1
                if a["w"] > 0.6:
                    a["hit"] = "swing"
            else:
                a["stage"] = 0
            if a["stage"] == 2 and T[2] < 1e-6:
                a["stage"] = 0
            if a["stage"] == 0:
                renew()
                a["amp"] = clamp(0.36 + 1.64 * (T[0] + T[1] - 0.25), 0.3, 1) if a["tool"] == "hammer" else 1
            a["x"] = over / max(T[a["stage"]], 1e-6)
        q = clamp(a["x"], 0, 1)
        ease = q * q * (3 - 2 * q)
        if a["stage"] == 0:
            a["sh"] = math.sin(0.5 * math.pi * q) if one else q * q * q * (10 - 15 * q + 6 * q * q)
            a["st"] = math.sin(0.5 * math.pi * min(1, 1.12 * q)) if one else smooth(0, 0.96, q)
            sb, sp = smooth(0.08, 1, q), smooth(0.15, 0.95, q)
            sl = sb
            a["p"] = _mixed(a["p0"], a["p1"], ease)
        elif a["stage"] == 1:                                # (his back takes a moment to follow, so it is asked for sooner)
            a["sh"], a["st"] = 1 - ((1 - L["snap"]) * ease + L["snap"] * math.pow(q, 1.7)), 1 - math.pow(q, 2.5)
            sb, sp, sl = 1 - smooth(0, 0.80, q), 1 - smooth(0, 0.62, q), 1 - smooth(0, 0.48, q)
            a["p"] = a["p1"]
        else:
            a["sh"] = a["st"] = sb = sp = sl = 0
            a["p"] = a["p1"]
        p, amp = a["p"], a["amp"]
        lat = 0 if one else clamp(-_sub(B["to_l"](_add(p["at"], p["into"])), B["to_l"](p["at"]))[2], -1, 1)
        c, th = lerp(p["c"], L["top"][0], sb * amp), lerp(p["th"], L["top"][1] + 0.15 * abs(lat), sl * amp)
        tw = lerp(-0.18 * lat, 0.22 if one else 0.85 * lat + 0.16, sb * amp)
        hy = lerp(0.30 * lat + (0.06 if one else 0), -0.10 if one else -0.62 * lat - 0.10, sp * amp)
        side = lat * lerp(0.03, -0.06, sb)
        AC["lean"] += w * (th - 0.42 * c)
        if not one:
            S.act_rise = max(S.act_rise, 0.16 * w * sb * (1 - abs(lat)))
    S.act_crouch = max(S.act_crouch, w * c)
    S.act_back = w * BACK * (ch["torso"]["len"] - NECK) * math.sin(max(th, 0))
    AC["tw"] += w * tw
    AC["side"] += w * side
    bl.hy += w * hy
    bl.side = -0.05 * w * lat * (0 if sb is None else lerp(1, -1, sb))
    # (a tree is felled with one foot well ahead, and his weight goes over from the right one to the left)
    wide = abs(lat)
    bl.f = [[-on * (F["back"] + 0.10 * wide), on * F["wide"]], [on * (F["front"] + 0.12 * wide), -on * F["wide"]]]
    bl.fast = 1.0
    bl.heel = [0.0 if one else 0.35 * w * wide * (1 - (sb or 0)), 0.0]
    return [on * lerp(F["out"][1], 0.5, wide), on * F["out"][0]]


def _scoop(S, ch, B, a, L):
    """One shovelful: the right hand (3), how the shovel points (up; to the left is less than nothing), how it is turned about itself, knees, back, turn of the shoulders, by a line
    through these places, in his own frame.  In with the foot and the arms, prised loose, up with the legs and a straighter back, round, and off."""
    P, k, X, hip = a["p"], ch["L"] / 0.92, S.x, S.g_ref.x + ch["rootHeight"]
    at = B["to_l"](P["at"])
    o, d, _n = _dug(L, at, _unit(_sub(B["to_l"](_add(P["at"], P["into"])), at)), P["dl"], P["deep"])
    g, p, y0, to = _mad(o, d, L["far"]), math.asin(clamp(d[1], -1, 1)), math.atan2(d[2], d[0]), B["to_l"](a["to"]) if a["to"] else [S.x + 0.35 * k, 0, -1.9 * k]
    yt, c, th, up = clamp(math.atan2(to[2], to[0] - S.x), -1.9, 1.9), P["c"], P["th"], _mad(g, d, -0.20)
    K = ((0, up[0], up[1], up[2], p, y0, 0, 0.75 * c, 0.80 * th, 0),
         (0.13, g[0], g[1], g[2], p, y0, 0, c, th, 0),
         (0.24, g[0] - 0.03 * k, g[1] - 0.14 * k, g[2], p + 0.34, y0, 0, c, th, 0),
         (0.44, X + 0.10 * k, hip + 0.06 * k, 0.24 * k, -0.50, 0.30 * yt, 0, 0.55 * c, 0.62 * th, 0.18 * yt),
         (0.60, X + 0.17 * k, hip + 0.12 * k, 0.22 * k, -0.26, 0.66 * yt, 0, 0.30 * c, 0.40 * th, 0.42 * yt),
         (0.70, X + 0.22 * k, hip + 0.10 * k, 0.18 * k, 0.12, 0.92 * yt, -0.15, 0.25 * c, 0.34 * th, 0.60 * yt),
         (0.78, X + 0.22 * k, hip + 0.10 * k, 0.17 * k, 0.20, 1.00 * yt, -0.75, 0.30 * c, 0.36 * th, 0.64 * yt))
    n, x = len(K), a["x"]
    i = n - 1
    while i > 0 and x < K[i][0]:
        i -= 1

    def key(m):
        r = K[m % n]
        return (r[0] + (-1 if m < 0 else 1 if m >= n else 0),) + r[1:]
    k0, k1, k2, k3 = key(i - 1), key(i), key(i + 1), key(i + 2)
    H = k2[0] - k1[0]
    t = (x - k1[0]) / H
    t2, out = t * t, []
    t3 = t2 * t
    for j in range(1, 10):
        m1 = 0 if (k2[j] - k1[j]) * (k1[j] - k0[j]) <= 0 else (k2[j] - k0[j]) / (k2[0] - k0[0])
        m2 = 0 if (k3[j] - k2[j]) * (k2[j] - k1[j]) <= 0 else (k3[j] - k1[j]) / (k3[0] - k1[0])
        out.append((2 * t3 - 3 * t2 + 1) * k1[j] + (t3 - 2 * t2 + t) * H * m1 + (3 * t2 - 2 * t3) * k2[j] + (t3 - t2) * H * m2)
    return out


def _working(S, ch, B, a, now):
    """The tool at work, in his frame: where the right hand has it, its bearing, the hands along it (right, left).  ``now``: the middle between his shoulders as it is."""
    L, p, x = TOOLS[a["tool"]], a["p"], a["x"]
    if L.get("time"):
        J = _scoop(S, ch, B, a, L)
        cp, sp, cy, sy = math.cos(J[3]), math.sin(J[3]), math.cos(J[4]), math.sin(J[4])
        d, n = [cp * cy, sp, cp * sy], [-sp * cy, cp, -sp * sy]
        return J[:3], d, _add(_mul(n, math.cos(J[5])), _mul(_cross(d, n), math.sin(J[5]))), L["far"], lerp(L["left"], L["left"] - 0.08, smooth(0.44, 0.7, x) * (1 - smooth(0.8, 1, x)))
    at, one = B["to_l"](p["at"]), L["left"] is None
    into = _unit(_sub(B["to_l"](_add(p["at"], p["into"])), at))
    up, e = _mul(into, -1), _plane(S.x, S.g_ref.x, ch, L, at, into)
    v, dl = _cross(e, up), p["dl"] + (0.09 * math.sin(2 * math.pi * x) * math.sin(math.pi * x) if a["stage"] == 2 and not one else 0)      # (it is worked loose)
    o, wd, wn = _landed(L, at, into, e, dl, p["deep"])
    ref, m0 = L["far"] if one else L["left"], _mid(S.x, S.g_ref.x, ch, p["c"], p["th"])
    P0 = _mad(o, wd, ref)
    Q = _mad(P0, e, -0.95 * ch["arms"]["lower"]) if one else m0
    r = _sub(P0, Q)
    f2, rho = L["turn"] * a["amp"] * a["st"], lerp(1, L["rise"], a["sh"]) * (1 - L["fold"] * math.sin(math.pi * clamp(x, 0, 1)) if a["stage"] == 0 else 1)

    def rot(q, f):
        x1, y1, z1, c, s = _dot(q, e), _dot(q, up), _dot(q, v), math.cos(f), math.sin(f)
        return _add(_add(_mul(e, x1 * c - y1 * s), _mul(up, x1 * s + y1 * c)), _mul(v, z1))
    P = _add(_add(Q, _mul(rot(_add(_add(_mul(e, _dot(r, e)), _mul(up, _dot(r, up))), _mul(v, _dot(r, v))), L["arc"] * a["amp"] * a["sh"]), rho)), _mul(_sub(now, m0), smooth(0, 0.35, a["sh"])))
    d, n = rot(wd, f2), rot(wn, f2)
    h = (lerp(lerp(L["far"], L["near"], smooth(0.02, 0.42, x)), L["high"], smooth(0.45, 1, x)) if a["stage"] == 0 else lerp(L["high"], L["far"], smooth(0.05, 0.85, x)) if a["stage"] == 1 else L["far"])
    if L.get("out"):
        P = _mad(P, v, 0.12 * L["out"] * a["amp"] * a["sh"])
        d = _unit(_mad(d, v, L["out"] * a["amp"] * a["st"]))
        n = _unit(_mad(n, d, -_dot(n, d)))
    return _mad(P, d, h - ref), d, n, h, L["left"]


def _over(turn, m, w, d0, n0, d1, n1):
    """From one bearing to another as ``w`` goes from 0 to 1, and back: it turns from however it lies just then (``m``, None at first), by as much as is left to do in the time that is
    left; so it does not matter that the two move meanwhile, or lie the opposite way round, where there is no telling which way is the shorter."""
    if w <= 0:
        return d0, n0, 0
    if w >= 1:
        return d1, n1, 1
    d, n = turn(d0, n0, d1, n1, w) if not m else turn(m[0], m[1], d1, n1, (w - m[2]) / (1 - m[2])) if w >= m[2] else turn(m[0], m[1], d0, n0, 1 - w / m[2])
    return d, n, w


def held(S, ch, X, B, act, e, dt):
    """The tool in the hand, on the shoulder, at work, and on its way between those.  ``X``: ``chest``, ``u``, ``f``, ``side`` (his axes), ``free`` (where the free right hand would be),
    ``sh`` (where his shoulders are: right, left), all as they are in the end, ``over`` (he carries it on his shoulder), and ``turn``, ``by``, ``stow`` from the body.  Gives the tool, how much
    the left hand is on it, how much he is at work, and a place for the left hand with how much it is there, or None."""
    name, k, thick, Ra = S.kit, ch["L"] / 0.92, _thick(ch), 0.965 * (ch["arms"]["upper"] + ch["arms"]["lower"])
    L, D, u, f = TOOLS[name], weight.thing(ch, name), X["u"], X["f"]
    a = act if act and act["name"] == "work" and act["tool"] == name else None
    w, sr = smooth(0, 1, a["w"]) if a else 0, X["sh"][0]
    # carried: it hangs from the hand and goes with it
    g, h, left, two, pt = X["free"], L["carry"], None, 0, L["hang"] + 0.9 * (X["free"][0] - sr[0])
    d, n = _unit([math.cos(pt), math.sin(pt), -0.10]), [-math.sin(pt), math.cos(pt), 0]
    n = _unit(_mad(n, d, -_dot(n, d)))
    S.tool_up += ((1 if X["over"] else 0) - S.tool_up) * (1 - math.exp(-6 / k * dt))
    if name != "hammer" and S.tool_up > 0.001:               # or lies on the shoulder, and the hand holds its end down
        s = smooth(0, 1, S.tool_up)
        c = _add(sr, _add(_mul(u, 0.075 + (0.05 if ch.get("bulk") else 0)), _mul(X["side"], -0.03)))
        g2 = _add(sr, _add(_add(_mul(f, 0.25 * k + thick), _mul(u, -0.15 * k)), _mul(X["side"], -0.03)))
        d2, n2 = _unit(_sub(c, g2)), _mul(u, -1) if name == "shovel" else _mad(_mul(X["side"], -1), u, 0.25)
        n2 = _unit(_mad(n2, d2, -_dot(n2, d2)))
        d, n = X["turn"](d, n, d2, n2, s)
        g = _add(_lerp3(g, g2, s), _mul(f, 0.12 * math.sin(math.pi * s)))
        h = lerp(h, 0.36 if name == "shovel" else 0.22, s)
    if a:
        g1, d1, n1, h1, left = _working(S, ch, B, a, _mul(_add(X["sh"][0], X["sh"][1]), 0.5))
        b = a["lies"] = _over(X["turn"], a["lies"], w, d, n, d1, n1)
        g, h = _lerp3(g, g1, w), lerp(h, h1, w)
        if w < 1:
            g = _add(g, _mul(f, 0.10 * math.sin(math.pi * w)))
        d, n = b[0], b[1]
        two = 0 if left is None else smooth(0.35, 0.95, a["w"])
        if left is not None and not L.get("time"):
            # the end of the handle goes past his belly, not through it
            e1 = _sub(_mad(g, d, -h), X["chest"])
            a2 = 0.135 * k + thick - _dot(e1, f)
            if a2 > -0.05:
                g = _mad(g, f, w * (1 - smooth(0.0, 0.25, _dot(e1, u))) * (a2 if a2 > 0.05 else 5 * (a2 + 0.05) * (a2 + 0.05)))
            # the hand that slides takes hold nearer where it does not reach as far as it would
            o1 = _mad(g, d, -h)
            v1 = _sub(o1, sr)
            b1 = _dot(v1, d)
            x1 = h - max(math.sqrt(max(b1 * b1 - (_dot(v1, v1) - 0.86 * Ra * Ra), 0) + 0.0225) - 0.15 - b1, left + 0.12)
            if x1 > -0.04:
                h -= w * (x1 if x1 > 0.04 else 6.25 * (x1 + 0.04) * (x1 + 0.04))
                g = _mad(o1, d, h)
        for i in range(8):                                   # no further from either shoulder than the arm is long: the whole of it comes nearer, gently
            s1 = i & 1
            if s1 and left is None:
                continue
            r = _sub(_mad(g, d, left - h if s1 else 0), X["sh"][s1])
            l, l0, l1 = _len(r), 0.93 * Ra, 0.07 * Ra
            if l > l0:
                g = _mad(g, r, -(two if s1 else smooth(0, 0.4, a["w"])) * (l - l0 - l1 * (1 - math.exp((l0 - l) / l1))) / l)
    e = clamp(e / 0.96, 0, 1)
    if e < 1:
        st = X["stow"](name)
        b = S.tool_lies = _over(X["turn"], S.tool_lies, e, st["dir"], st["up"], d, n)
        g = _lerp3(_mad(st["o"], st["dir"], h), g, e)
        d, n = b[0], b[1]
    else:
        S.tool_lies = None
    o = _mad(g, d, -h)
    W = X["by"](name, o, d, n)
    W["grip"], W["fore"], W["load"] = list(g), None if left is None else _mad(o, d, left), 1 if a and L.get("time") and a["load"] else 0
    if a:
        _told(S, B, a, L, D, W, dt)
    return W, two, w, (B["to_l"](a["hold"] or _beside(S, a)), w) if L["left"] is None and a else None


def _beside(S, a):
    """His left hand on the work, a hand's breadth from the nail."""
    i, r = a["p"]["into"], [-math.sin(S.h), 0, math.cos(S.h)]
    r = _unit(_mad(r, i, -_dot(r, i)))
    return _add(a["p"]["at"], _add(_mul(r, -0.13), _mul(i, -0.02)))


def _told(S, B, a, L, D, W, dt):
    """What the work does, for whoever listens."""
    from .body import lob
    pt, v, hit = B["to_w"](_add(W["o"], _add(_mul(W["dir"], L["at"][0]), _mul(W["up"], L["at"][1])))), a["vel"], a["hit"]
    l = _len(v)
    if hit:
        ev = {"type": "work", "tool": a["tool"], "kind": hit, "n": a["n"], "pos": list(a["p"]["at"]) if hit in ("hit", "dig") else list(pt),
              "dir": _unit(a["p"]["into"]) if hit == "hit" else _mul(v, 1 / l) if l > 1e-6 else [0, -1, 0], "speed": l, "mass": L["load"] if hit in ("lift", "throw") else D["mass"]}
        if hit == "throw":
            bc = B["to_w"](_mad(W["o"], W["dir"], L["at"][0] - 0.13))
            ev["pos"], ev["to"] = bc, list(a["to"]) if a["to"] else None
            ev["vel"] = vl = lob(bc, a["to"] or B["to_w"]([S.x + 0.35, S.g_ref.x, -1.9]), 6)
            ev["falls"] = (vl[1] + math.sqrt(max(0, vl[1] * vl[1] + 19.62 * (bc[1] - (ev["to"][1] if ev["to"] else S.g_ref.x))))) / 9.81
            a["load"] = 0
        S.events.append(ev)
        a["hit"] = None
    a["vel"] = _mul(_sub(pt, a["prev"]), 1 / dt) if a["prev"] else [0, 0, 0]
    a["prev"] = pt
