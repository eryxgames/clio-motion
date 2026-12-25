# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Easing: a filter for the last bit of jerk.  A port of js/ease.js: ``style["ease"]`` (0..1) asks for it.

A movement is left alone as long as it is smooth, however quick it is.  Where the speed of a part breaks - much more than it has been
changing just before - the part goes on as it was going, and what that puts it beside its place wears off within a tenth of a second.
A foot that stands stands, a hand stays on what it holds, and blows and shots keep their snap.  ``S.pose`` is then the eased pose and
``S.raw`` the other."""
from __future__ import annotations

import math

from .kernel import clamp, smooth

SNAP = {"fire": 0.85, "hit": 0.6, "knock": 0.6, "thud": 0.5, "die": 0.6, "strike": 0.5, "punch": 0.5, "trip": 0.3, "slip": 0.3, "impact": 0.4, "jump": 0.3}
DIRS = frozenset(("gaze", "look", "hside", "u", "f", "dir", "axis", "up", "side", "t1", "t2", "hu", "cu", "across"))
FEET = frozenset(("ankle", "heel", "toe", "ball", "foot", "tip"))
PTS = ("o", "muzzle", "body", "grip", "gripLow", "fore", "magA", "magB")


def _add(a, b):
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def _mul(a, k):
    return [a[0] * k, a[1] * k, a[2] * k]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _len(a):
    return math.sqrt(_dot(a, a))


def _unit(a):
    q = _len(a)
    return _mul(a, 1 / q) if q > 1e-9 else [0, 1, 0]


def _vec(x):
    return isinstance(x, (list, tuple)) and len(x) == 3 and isinstance(x[0], (int, float))


class Eased:
    def __init__(self):
        self.at, self.n, self.root = {}, 0, None
        self.k, self.snap, self.turns, self.roll = 0.0, 0.0, {}, [None, None]


def _qmul(a, b):
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]


def turn(S, key, q, floor):
    """The same for the way a part lies: a quaternion (x y z w) in the frame of what it hangs from, for whoever turns a pose into bones (model.py).
    floor in radians a second.  Called once a picture and not once a step; the time in between is taken from ``S.now``."""
    E = S.eased
    if E is None or not E.k > 0:
        return q
    p = E.turns.get(key)
    dt = S.now - p["t"] if p else 0
    if not p or dt > 0.1 or dt < -1e-9:
        E.turns[key] = {"q": q, "t": S.now, "v": None, "m": 0.0, "e": [0.0, 0.0, 0.0], "d": [0.0, 0.0, 0.0], "out": q}
        return q
    if dt < 1e-9:
        return p["out"]
    r = _qmul(q, [-p["q"][0], -p["q"][1], -p["q"][2], p["q"][3]])
    s, m = -1 if r[3] < 0 else 1, math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2])
    f = s * 2 * math.atan2(m, s * r[3]) / m if m > 1e-9 else 2 * s
    v = [r[0] * f / dt, r[1] * f / dt, r[2] * f / dt]
    p["q"], p["t"] = q, S.now
    if p["v"] is None:
        p["v"], p["out"] = v, q
        return q
    a = _sub(v, p["v"])
    size, w = _len(a), 20
    p["v"] = v
    lim = (floor + 3 * p["m"]) * 120 * dt
    if size > lim:                                          # (a part that turns over at once has not been struck: it was the rule that turned over)
        out = E.k * (1 - (0 if size * dt > 0.25 else 0.5) * E.snap) * (1 - lim / size)
        p["d"] = [p["d"][i] - a[i] * out for i in range(3)]
    p["m"] += (min(size, lim) / (120 * dt) - p["m"]) * (1 - math.exp(-14 * dt))
    g = math.exp(-w * dt)
    for i in range(3):
        c = p["d"][i] + w * p["e"][i]
        p["e"][i] = (p["e"][i] + c * dt) * g
        p["d"][i] = c * g - w * p["e"][i]
    size = _len(p["e"])
    if size > 2.6:
        p["e"] = _mul(p["e"], 2.6 / size)
        size = 2.6
    f = math.sin(size / 2) / size if size > 1e-9 else 0.5
    p["out"] = _qmul([p["e"][0] * f, p["e"][1] * f, p["e"][2] * f, math.cos(size / 2)], q)
    return p["out"]


def _part(E, key, x, dt, floor, w, snap, k):
    """One point.  floor: how much its speed (m/s, or radians a second for a direction) may always change in a step of 1/120 s; from there it is
    three times what it has been changing by lately.  w: how fast what is left beside its place wears off."""
    if not all(map(math.isfinite, x)):
        return x
    q = E.at.get(key)
    if q is None or q["n"] != E.n - 1:
        E.at[key] = {"x": x, "v": None, "m": 0.0, "e": [0.0, 0.0, 0.0], "d": [0.0, 0.0, 0.0], "n": E.n}
        return x
    v = _mul(_sub(x, q["x"]), 1 / dt)
    q["n"], q["x"] = E.n, x
    if q["v"] is None:
        q["v"] = v
        return x
    a = _sub(v, q["v"])
    size, lim = _len(a), (floor + 3 * q["m"]) * 120 * dt
    q["v"] = v
    if size > lim:
        out = k * (1 - snap) * (1 - lim / size)
        q["d"] = [q["d"][i] - a[i] * out for i in range(3)]
    q["m"] += (min(size, lim) / (120 * dt) - q["m"]) * (1 - math.exp(-14 * dt))
    # what is beside its place comes back to it, neither swinging nor dragging: worked out exactly, so that long steps do no harm
    g = math.exp(-w * dt)
    for i in range(3):
        c = q["d"][i] + w * q["e"][i]
        q["e"][i] = (q["e"][i] + c * dt) * g
        q["d"][i] = c * g - w * q["e"][i]
    return _add(x, q["e"])


def soften(S, ch, dt, k, ev0=0):
    """The pose of this step, eased.  ev0: how many events there were before it."""
    P = S.pose
    if not P or not P.get("root"):
        return P
    if S.eased is None:
        S.eased = Eased()
    E = S.eased
    k = clamp(k, 0, 1)
    snap = max([SNAP.get(e["type"], 0) for e in S.events[ev0:]] or [0])
    E.k, E.snap = k, max(snap, E.snap * math.exp(-dt / 0.03))
    E.n += 1
    if E.root and _len(_sub(P["root"], E.root)) > 0.6 * (ch.get("L") or 1) + 40 * dt:      # (put somewhere else: that is no movement)
        E.n += 2
    E.root = P["root"]
    o, W = dict(P), 20

    def pt(key, x, floor, w=W, s=None):
        return _part(E, key, x, dt, floor, w, snap if s is None else s, k) if x else x

    def way(key, x, floor):
        return _unit(_part(E, key, x, dt, floor, W, snap, k)) if x else x

    def every(key, x, name):
        if _vec(x):
            return way(key, x, 0.15) if name in DIRS else pt(key, x, 0.06)
        if isinstance(x, (list, tuple)):
            return x if not x or isinstance(x[0], (int, float)) else [every(key + "." + str(i), y, name) for i, y in enumerate(x)]
        if isinstance(x, dict):
            return {n: y if n in ("size", "target") else every(key + "." + str(n), y, n) for n, y in x.items()}
        return x

    if P.get("legs"):
        legs = []
        for i, leg in enumerate(P["legs"]):
            r, st = dict(leg), leg["planted"] and P.get("down") is None
            for n, x in leg.items():
                if n == "target" or not _vec(x):
                    continue
                if n in FEET:                               # (a foot that lands stops: that is as it should be)
                    r[n] = pt(n + str(i), x, 2.2 if st else 0.16, 70 if st else W, 0 if st else snap)
                elif n in DIRS:
                    r[n] = way(n + str(i), x, 0.15)
                else:
                    r[n] = pt(n + str(i), x, 0.06 if n == "hip" else 0.10)
            legs.append(r)
        o["legs"] = legs
    if P["kind"] != "biped":                                # a body that is not a person's: every point of it by itself
        for q in P:
            if q not in ("legs", "size"):
                o[q] = every(q, P[q], q)
        return o
    o["root"] = pt("root", P["root"], 0.05)
    for n in ("chest", "head"):
        if P.get(n):
            o[n] = pt(n, P[n], 0.06)
    for n in ("u", "hu", "cu", "side", "f", "gaze", "look", "hside", "axis", "up"):
        if _vec(P.get(n)):
            o[n] = way(n, P[n], 1.0 if n == "look" else 0.15)
    # what is held moves as one piece, and the hands that are on it go with it
    held = []

    def mover(g0, d0, u0, s0, g1, d1, u1, s1):
        def move(x):
            y = _sub(x, g0)
            return _add(g1, _add(_add(_mul(d1, _dot(y, d0)), _mul(u1, _dot(y, u0))), _mul(s1, _dot(y, s0))))
        return move

    if P.get("props"):
        props = []
        for i, p in enumerate(P["props"]):
            nm = str(i) + p["kind"]
            g, d, u = pt("grip" + nm, p["grip"], 0.10), way("dir" + nm, p["dir"], 0.3), way("up" + nm, p["up"], 0.3)
            u = _unit(_sub(u, _mul(d, _dot(u, d))))
            move = mover(p["grip"], p["dir"], p["up"], _cross(p["dir"], p["up"]), g, d, u, _cross(d, u))
            r = dict(p)
            for e in PTS:
                if p.get(e):
                    r[e] = move(p[e])
            r["dir"], r["up"] = d, u
            held.append((p, None, move))
            props.append(r)
        o["props"] = props
    c = P.get("carry")
    if c and c.get("c"):
        cf, cu, cc = way("carryF", c["f"], 0.3), way("carryU", c["u"], 0.3), pt("carry", c["c"], 0.10)
        cu = _unit(_sub(cu, _mul(cf, _dot(cu, cf))))
        cs = _cross(cf, cu)
        if _dot(cs, c["side"]) < 0:
            cs = _mul(cs, -1)
        o["carry"] = dict(c, c=cc, f=cf, u=cu, side=cs)
        held.append((None, c, mover(c["c"], c["f"], c["u"], c["side"], cc, cf, cu, cs)))
    # a scabbard goes with the hips; as long as the blade's point is in it, with the blade, and so does the hand that holds it
    sc = P.get("sheath")
    if sc:
        so, sd, su, a0 = _add(sc["o"], _sub(o["root"], P["root"])), sc["dir"], sc["up"], 0
        if P.get("props"):
            y = _sub(P["props"][0]["muzzle"], sc["o"])
            a0 = _dot(y, sd)
            a0 = smooth(0, 0.15, a0) * (1 - smooth(0.03, 0.08, _len(_sub(y, _mul(sd, a0)))))
        if a0 > 0:
            move = held[0][2]
            m = move(sc["o"])
            so = _add(_mul(so, 1 - a0), _mul(m, a0))
            sd = _unit(_add(_mul(sd, 1 - a0), _mul(_sub(move(_add(sc["o"], sc["dir"])), m), a0)))
            su = _add(_mul(su, 1 - a0), _mul(_sub(move(_add(sc["o"], sc["up"])), m), a0))
        su = _unit(_sub(su, _mul(sd, _dot(su, sd))))
        o["sheath"] = dict(sc, o=so, dir=sd, up=su, end=_add(so, _mul(sd, _len(_sub(sc["end"], sc["o"])))))
        if sc["held"] > 0:
            held.append((None, None, mover(sc["o"], sc["dir"], sc["up"], _cross(sc["dir"], sc["up"]), so, sd, su, _cross(sd, su))))
    shift = [None, None]
    if P.get("arms"):
        arms = []
        for i, a in enumerate(P["arms"]):
            r = dict(a)
            r["shoulder"], r["elbow"] = pt("sh" + str(i), a["shoulder"], 0.08), pt("el" + str(i), a["elbow"], 0.12)
            h, on, best = pt("ha" + str(i), a["hand"], 0.12), 0.0, None
            for p, box, move in held:
                if not p and not box:                        # (the scabbard, just behind its mouth)
                    d = _len(_sub(a["hand"], _add(sc["o"], _mul(sc["dir"], 0.03)))) if i else 1e9
                elif box:
                    y, z = _sub(a["hand"], box["c"]), box["size"]
                    d = abs(abs(_dot(y, box["side"])) - z["w"] / 2) + max(0, abs(_dot(y, box["f"])) - z["d"] / 2) + max(0, abs(_dot(y, box["u"])) - z["h"] / 2)
                else:
                    d = min(_len(_sub(a["hand"], q)) for q in ([p["grip"], p.get("fore"), p["magB"]] if i else [p["grip"]]) if q)
                w = 1 - clamp((d - 0.03) / 0.09, 0, 1)
                if w > on:
                    on, best = w, move(a["hand"])
            if on > 0:
                h = _add(_mul(h, 1 - on), _mul(best, on))
            r["hand"] = h
            shift[i] = _sub(h, a["hand"])
            arms.append(r)
        o["arms"] = arms
    item = P.get("item")
    if item and item.get("c") and shift[item["hand"]]:
        o["item"] = dict(item, c=_add(item["c"], shift[item["hand"]]))
    return o
