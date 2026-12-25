# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""What the hands do (js/hands.js in Python): loose at the end of a hanging arm, half closed in a run, fists on guard, and
for each thing that is held the way it is held.  The motion core's hands are points; this gives them fingers, for models
that have some (model.py).

    H = hands.create(seed)                          # one for each body
    right, left = hands.step(H, pose, S, life)      # {"f": 19 numbers, "at": how much is held, "kind", "thumb"}

The 19: for the index, middle, ring and little finger the bend of the three joints (knuckle, middle, tip); how far the
fingers are spread; the thumb's direction (along the hand, out to its side, across the palm) and the bend of its two joints;
the bend of the wrist.  Radians.  Where the numbers come from: notes/life-and-models.md."""
from __future__ import annotations

import math

from .kernel import clamp, smooth

N = 19
# index, middle, ring, little (three each); spread; thumb: along, out, across, two bends; wrist
_ROWS = {
    "ease": (27, 26, 10, 32, 27, 10, 24, 32, 8, 29, 34, 12, 0.8, 0.86, 0.40, 0.30, 18, 10, -8),
    "loose": (48, 50, 22, 53, 54, 24, 54, 58, 26, 52, 56, 26, 0.5, 0.80, 0.26, 0.54, 22, 18, -10),
    "fist": (78, 104, 72, 84, 106, 74, 86, 106, 74, 84, 102, 72, 0.2, 0.70, 0.22, 0.68, 58, 52, -6),
    "flat": (4, 5, 2, 3, 4, 2, 4, 5, 2, 6, 7, 3, 0.7, 0.82, 0.55, 0.12, 6, 4, 0),
    "splay": (-6, 12, 6, -4, 11, 6, -5, 12, 6, -7, 14, 7, 2.6, 0.58, 0.81, 0.05, 2, 2, -22),
    "open": (14, 26, 12, 14, 28, 12, 16, 28, 12, 18, 28, 12, 1.6, 0.62, 0.62, 0.48, 6, 8, -16),
    "hook": (40, 92, 52, 44, 94, 54, 46, 94, 54, 46, 88, 50, 0.3, 0.76, 0.20, 0.62, 28, 34, 2),
    "ledge": (58, 42, 14, 58, 44, 14, 58, 44, 14, 60, 42, 14, 0.8, 0.80, 0.42, 0.42, 10, 12, -20),
    "grip": (56, 72, 42, 62, 76, 44, 66, 78, 44, 66, 74, 42, 0.4, 0.70, 0.20, 0.68, 24, 30, -14),
    "trigger": (30, 26, 12, 62, 78, 44, 66, 80, 44, 66, 76, 42, 0.5, 0.78, 0.18, 0.60, 16, 18, -8),
    "pump": (44, 58, 30, 48, 62, 32, 50, 62, 32, 50, 60, 30, 0.6, 0.76, 0.28, 0.60, 28, 34, -14),
    "cradle": (30, 38, 20, 34, 40, 22, 36, 42, 22, 36, 42, 22, 0.9, 0.62, 0.66, 0.42, 10, 14, -12),
    "support": (50, 60, 30, 54, 64, 32, 56, 64, 32, 56, 62, 30, 0.3, 0.84, 0.44, 0.30, 8, 6, -14),
    "cup": (46, 74, 40, 52, 76, 40, 58, 80, 42, 54, 72, 36, 0.5, 0.74, 0.20, 0.64, 18, 34, -10),
    "pinch": (52, 42, 18, 56, 48, 20, 52, 50, 22, 46, 46, 20, 0.6, 0.70, 0.20, 0.68, 20, 14, -14),
    "ball": (36, 42, 24, 38, 44, 24, 40, 44, 24, 42, 44, 24, 1.7, 0.60, 0.44, 0.66, 14, 22, -14),
    "book": (46, 18, 8, 48, 18, 8, 48, 20, 8, 48, 22, 8, 0.5, 0.72, 0.30, 0.62, 16, 10, -10),
}
SHAPES = {k: [v if 12 <= i < 16 else v * (math.pi / 180) for i, v in enumerate(row)] for k, row in _ROWS.items()}
# where the middle of what is held lies: this far along the hand and this far out of the palm, in lengths of the palm
GRASP = {"hook": (1.12, 0.30), "ledge": (1.30, 0.16), "grip": (0.88, 0.32), "trigger": (0.88, 0.32), "cradle": (0.72, 0.42), "pump": (0.78, 0.36), "support": (0.80, 0.62), "cup": (1.15, 0.50), "pinch": (1.36, 0.62), "ball": (1.02, 0.60), "book": (1.15, 0.34)}
ITEM = {0: "pinch", 1: "pinch", 2: "cup", 3: "book", 4: "ball"}
LONG = frozenset(("rifle", "shotgun", "launcher", "chaingun", "sidegun", "flamer", "pistol"))
TAU = 2 * math.pi


def _blend(a, b, k):
    return [x + (y - x) * k for x, y in zip(a, b)]


def _rnd(H):
    H["rng"] = (H["rng"] * 1664525 + 1013904223) & 0xFFFFFFFF
    return H["rng"] / 4294967296


def create(seed=0):
    H = {"seed": seed or 0, "rng": ((((seed or 0) & 0xFFFFFFFF) * 2654435761) ^ 0x2F6E2B1) & 0xFFFFFFFF, "t": None, "two": [], "own": [], "idle": []}
    for _ in range(3):
        _rnd(H)
    for _ in (0, 1):
        H["own"].append([2 * _rnd(H) - 1 if seed else 0 for _ in range(4)])
        H["idle"].append({"what": "", "t": 0.0, "dur": 0.0, "wait": 2 + 6 * _rnd(H)})
        H["two"].append(None)
    H["close"] = 2 * _rnd(H) - 1 if seed else 0
    H["runs"] = 2 * _rnd(H) - 1 if seed else 0
    H["restless"] = _rnd(H) if seed else 0.5
    return H


def holds(pose, on_ledge=False):
    """What is in each hand, or under it: [{"kind", "hold": 0..1, "thumb": the way the thumb lies along it, or None}]."""
    out = [{"kind": "", "hold": 0, "thumb": None}, {"kind": "", "hold": 0, "thumb": None}]
    arms = pose.get("arms")
    if not arms:
        return out
    hd = pose.get("heading") or 0
    fw = [math.cos(hd), 0.0, math.sin(hd)]
    side = pose.get("side") or [-fw[2], 0.0, fw[0]]

    def inward(sg):
        return [-sg * x for x in side]

    def outward(sg):
        return [sg * x for x in side]

    def along(w, h):
        """The hand under a long gun may be nearer than the fore-end: a shotgun is worked with it, and a short arm takes hold where it reaches."""
        fr, d, g = w["fore"], w["dir"], w["grip"]
        a = sum((h[i] - fr[i]) * d[i] for i in range(3))
        a = max(-0.55 * math.sqrt(sum((x - y) ** 2 for x, y in zip(fr, g))), min(a, 0))
        return [fr[i] + a * d[i] for i in range(3)]

    def near(p, r, kind, thumb, only=None):
        if p:
            for k in (0, 1) if only is None else (only,):
                a = arms[k]["hand"]
                h = 1 - smooth(r, r + 0.06, math.sqrt((a[0] - p[0]) ** 2 + (a[1] - p[1]) ** 2 + (a[2] - p[2]) ** 2))
                if h > out[k]["hold"]:
                    out[k] = {"kind": kind, "hold": h, "thumb": thumb(-1 if k else 1) if callable(thumb) else thumb}
    for w in pose.get("props") or ():
        kd = w["kind"]
        if kd == "case":
            near(w.get("grip"), 0.05, "hook", fw)
        elif kd == "trolley":
            near(w.get("grip"), 0.05, "hook", inward)
        elif kd in ("sword", "longsword", "katana"):
            near(w.get("grip"), 0.05, "grip", w["dir"], 0)
            near(w.get("fore"), 0.04, "grip", w["dir"], 1)
        elif kd in ("hammer", "axe", "pickaxe", "shovel"):
            near(w.get("grip"), 0.05, "grip", w["dir"], 0)
            near(w.get("fore"), 0.05, "grip", w["dir"], 1)
        elif kd == "shield":
            near(w.get("grip"), 0.05, "grip", w["up"])
        elif kd == "pistol" and w.get("fore"):               # one pistol in both hands: the left one round the right
            near(w.get("grip"), 0.04, "trigger", w["up"], 0)
            near(w["fore"], 0.04, "support", w["up"], 1)
        elif kd == "chaingun":                              # the bar over its barrels, from above
            near(w.get("grip"), 0.04, "trigger", w["up"], 0)
            near(w.get("fore"), 0.04, "grip", [-x for x in w["dir"]], 1)
        elif kd in LONG:
            near(w.get("grip"), 0.04, "trigger", w["up"])
            near(along(w, arms[1]["hand"]) if w.get("fore") else None, 0.04, "pump" if kd == "shotgun" else "cradle", outward)
            if w.get("load", 0) > 0:
                near(w["magB"], 0.05, "pinch", w["up"], 1)
    sc = pose.get("sheath")                                  # the other hand at a scabbard, just behind its mouth, the thumb up to the guard
    if sc and sc["held"] > 0:
        near([sc["o"][k] + 0.03 * sc["dir"][k] for k in range(3)], 0.05, "grip", [-x for x in sc["dir"]], 1)
    c = pose.get("carry")
    if c and c.get("held") is not False and c.get("size"):
        for k in (0, 1):
            q = [x - y for x, y in zip(arms[k]["hand"], c["c"])]

            def d(a, q=q):
                return abs(q[0] * a[0] + q[1] * a[1] + q[2] * a[2])
            if d(c["side"]) < c["size"]["w"] / 2 + 0.06 and d(c["f"]) < c["size"]["d"] / 2 + 0.08 and d(c["u"]) < c["size"]["h"] / 2 + 0.08 and out[k]["hold"] < 0.9:
                out[k] = {"kind": "hook", "hold": 0.9, "thumb": [x + 0.6 * y for x, y in zip(c["u"], c["f"])]}
    it = pose.get("item")
    if it:
        out[it["hand"]] = {"kind": ITEM.get(it.get("kind"), "pinch"), "hold": 1, "thumb": [0.0, 1.0, 0.0]}
    if pose.get("climbing"):
        out = [{"kind": "ledge" if on_ledge else "hook", "hold": 1, "thumb": inward(-1 if k else 1)} for k in (0, 1)]
    return out


def step(H, pose, S=None, life=0.0):
    """The two hands after a step of the core; with no state S, a pose by itself: at once where they are going."""
    dt = min(S.t - H["t"], 0.1) if S is not None and H["t"] is not None and S.t > H["t"] else 0
    first = S is None or H["t"] is None or S.t < H["t"]
    if S is not None:
        H["t"] = S.t
    hold, act, down = holds(pose, S is not None and S.mode == "ledge"), S.act if S is not None else None, pose.get("down")
    stats = getattr(S, "stats", None) if S is not None else None
    run = (stats.get("run") or 0) if isinstance(stats, dict) and "run" in stats else (S.gait.run if S is not None and getattr(S, "gait", None) is not None else 0)
    v = (S.v or 0) if S is not None else 0
    guard, air = (clamp(S.guard.x, 0, 1), S.air_b or 0) if S is not None else (0, 0)
    hit, moving, life = clamp(2.2 * abs(S.flinch.x), 0, 1) if S is not None else 0, clamp(v / 1.2, 0, 1), life or 0
    out = []
    name = act["name"] if act else None
    for k in (0, 1):
        q, own, I, speed, kind = hold[k], H["own"][k], H["idle"][k], 9, ""
        # taking hold and letting go take a moment: the palm comes to a thing as the hand gets there, and leaves it by degrees
        if name == "take" and act["got"] is None and not q["hold"] > 0 and (act["hand"] == k or act["hand"] < 0 and not k):
            q = {"kind": ITEM.get(act["kind"], "pinch"), "hold": smooth(0.45, 1, act["r"] if act["hop"] else act["t"] / act["tc"]), "thumb": [0, 1, 0]}
        at = H.setdefault("at", [{"x": 0.0, "v": 0.0, "q": None}, {"x": 0.0, "v": 0.0, "q": None}])[k]
        if first or at["q"] is None:
            at["x"], at["v"] = q["hold"], 0.0
        if q["hold"] > 0 or at["q"] is None:
            at["q"] = dict(q)
        if dt > 0:
            nh = max(1, math.ceil(dt * 120 - 0.01))
            hh = dt / nh
            for _ in range(nh):
                at["v"] += (900 * (q["hold"] - at["x"]) - 60 * at["v"]) * hh
                at["x"] += at["v"] * hh
            at["x"] = clamp(at["x"], 0, 1)
        if at["x"] < 1e-3 and not q["hold"] > 0:
            at["x"] = at["v"] = 0.0
        q = {"kind": q["kind"] if q["hold"] > 0 else at["q"]["kind"] if at["x"] > 0 else "", "hold": at["x"], "thumb": q["thumb"] if q["hold"] > 0 else at["q"]["thumb"]}
        free = 1 - q["hold"]
        # at ease: some people's hands are more closed than others'; a runner's half close; a walker's lag behind the arm
        want = _blend(SHAPES["ease"], SHAPES["loose"], clamp(0.16 * H["close"] + run * (0.75 + 0.35 * H["runs"]), -0.3, 1.1))
        want = _blend(want, SHAPES["fist"], clamp(run * (H["runs"] - 0.55), 0, 0.4))
        if S is not None and getattr(S, "manner", None):
            want = _blend(want, SHAPES["fist"], 0.8 * S.manner["fist"] * (1 - 0.4 * run))
        if S is not None and not down:
            lag = 0.07 * moving * (1 - 0.5 * run) * math.sin(TAU * (S.phase + 0.5 * k) + 0.9)
            for i in range(12):
                want[i] += lag
        for i in range(4):
            want[3 * i] += 0.05 * own[i]
            want[3 * i + 1] += 0.07 * own[i]
        # restless hands: each finger drifts; now and then a hand closes, the thumb rubs the finger, the fingers drum, or it is stretched
        if life > 0 and S is not None:
            for i in range(4):
                w = math.sin(S.t * (0.61 + 0.13 * i) + 2.1 * i + 3 * k) + math.sin(S.t * (0.37 + 0.09 * i) + 4.7 * k + i)
                want[3 * i] += 0.028 * life * w
                want[3 * i + 1] += 0.040 * life * w
            busy = free < 0.5 or bool(act) or guard > 0.1 or bool(pose.get("swimming")) or bool(down) or air > 0.1
            if dt > 0:
                I["t"] += dt
                if busy and I["what"] and I["what"] != "regrip":
                    I["what"], I["t"] = "", 0.0
                if I["what"] and I["t"] > I["dur"]:
                    I["what"], I["t"] = "", 0.0
                    I["wait"] = (3 + 11 * _rnd(H)) * (1.4 - 0.8 * H["restless"]) * (1 + 0.8 * moving + run)
                elif not I["what"] and not busy and I["t"] > I["wait"]:
                    a, b = _rnd(H), _rnd(H)
                    I["t"] = 0.0
                    if moving > 0.3:
                        I["what"], I["dur"] = "close" if a < 0.7 else "stretch", 0.8 + 0.7 * b
                    else:
                        I["what"] = "close" if a < 0.35 else "rub" if a < 0.65 else "drum" if a < 0.85 else "stretch"
                        I["dur"] = 1.4 + 1.6 * b if I["what"] == "rub" else 0.9 + 0.5 * b if I["what"] == "drum" else 0.9 + 0.8 * b
            what = I["what"]
            u = I["t"] / I["dur"] if what else 0
            env = math.sin(math.pi * clamp(u, 0, 1)) * life * free * (1 - guard) if what else 0
            if what == "close":
                want = _blend(want, SHAPES["fist"], 0.62 * env)
            elif what == "stretch":
                want = _blend(want, SHAPES["splay"], 0.75 * env)
            elif what == "rub":
                want = _blend(want, SHAPES["pinch"], 0.7 * min(1, 2 * env))
                rb = math.sin(15 * I["t"]) * env
                want[17] += 0.12 * rb
                want[1] += 0.10 * rb
                want[15] += 0.05 * rb
            elif what == "drum":
                for i in range(4):
                    dr = max(0, math.sin(TAU * (2 * u - 0.13 * (3 - i)))) * env
                    want[3 * i] += 0.34 * dr
                    want[3 * i + 1] += 0.12 * dr
        # in the air and struck: hands fly open; swimming they are flat; on the ground after a fall they lie open
        if air > 0:
            want, speed = _blend(want, SHAPES["open"], 0.8 * air), 14
        if pose.get("swimming"):
            want, speed = _blend(want, SHAPES["flat"], 0.85), 8
        if hit > 0:
            want, speed = _blend(want, SHAPES["splay"], 0.7 * hit), 22
        if down:
            want = _blend(want, SHAPES["ease"], 0.6)
        if S is not None and S.stun > 0:
            want, speed = _blend(want, SHAPES["splay"], 0.8 * clamp(S.brace_h or 0, 0, 1)), 18
        # on guard: fists, not quite closed until one is thrown
        if guard > 0:
            tight = (1 if act["hand"] == k else 0.9) if name == "punch" else 0.86
            want, kind, speed = _blend(want, SHAPES["fist"], guard * tight), "fist", 34 if name == "punch" else 16
        # something is held
        if q["hold"] > 0:
            tr, kind = SHAPES[q["kind"]], q["kind"]
            if kind == "trigger":
                for p in pose.get("props") or ():
                    if (p.get("flash") or 0) > 0.05 and p.get("grip") and math.dist(pose["arms"][k]["hand"], p["grip"]) < 0.1:
                        tr = [x + y for x, y in zip(SHAPES[kind], [0.10, 0.42, 0.22] + [0] * 16)]
            want, speed = _blend(want, tr, q["hold"]), max(speed, 16)
            # now and then a long hold is shifted: the fingers let go a little and close again
            if life > 0 and S is not None and dt > 0 and q["hold"] > 0.9 and kind in ("hook", "grip", "cradle", "pump") and not pose.get("climbing"):
                if I["what"] != "regrip" and I["t"] > I["wait"]:
                    I["what"], I["t"], I["dur"] = "regrip", 0.0, 0.55 + 0.3 * _rnd(H)
                if I["what"] == "regrip":
                    for i in range(12):
                        want[i] *= 1 - 0.30 * life * math.pow(math.sin(math.pi * clamp(I["t"] / I["dur"] - 0.09 * (i // 3), 0, 1)), 2)
        # going to take something, or putting it down: the hand opens on the way, closes on it, and opens to let it go
        if name in ("take", "place") and (act["hand"] == k or act["hand"] < 0 and not k):
            it = pose.get("item")
            shape = SHAPES[ITEM.get(act["kind"] if name == "take" else it["kind"] if it else 0, "pinch")]
            if name == "take" and act["got"] is None:
                r = act["r"] if act["hop"] else act["t"] / act["tc"]
                want = _blend(_blend(want, shape, smooth(0.45, 1, r)), SHAPES["open"], smooth(0, 0.62, r) * (1 - smooth(0.70, 1, r)))
                speed, kind = 22, "reach"
            elif name == "place" and act["got"] is not None:
                want = _blend(want, SHAPES["open"], 1 - smooth(0.25 * act["back"], 0.8 * act["back"], act["t"] - act["got"]))
                speed, kind = 20, "release"
        if name == "throw" and k == 0:
            tq = act["t"] / act["dur"]
            want = _blend(want, SHAPES["ball"], smooth(0.08, 0.2, tq) * (1 - smooth(0.55, 0.6, tq)))
            want, speed = _blend(want, SHAPES["splay"], smooth(0.57, 0.63, tq) * (1 - smooth(0.72, 0.95, tq))), 26
        if name == "pickup" and act["t"] < 0.42 * act["dur"] or name == "putdown" and act["t"] > 0.60 * act["dur"]:
            pq = act["t"] / act["dur"]
            want = _blend(want, SHAPES["open"], smooth(0.05, 0.2, pq) * (1 - smooth(0.34, 0.42, pq)) if name == "pickup" else smooth(0.60, 0.66, pq) * (1 - smooth(0.8, 0.95, pq)))
            speed = 20
        # the fingers take a moment: a spring for each joint, the ring and little finger a touch slower
        st = H["two"][k]
        if first or not st:
            st = H["two"][k] = {"x": list(want), "v": [0.0] * N}
        if dt > 0:
            x, vel = st["x"], st["v"]
            for i in range(N):
                om = speed * (0.9 if 5 < i < 12 else 1)
                n = max(1, math.ceil(dt * om / 0.5))
                h = dt / n
                for _ in range(n):
                    vel[i] += (om * om * (want[i] - x[i]) - 2 * om * vel[i]) * h
                    x[i] += vel[i] * h
        out.append({"f": list(st["x"]), "at": q["hold"], "kind": kind, "thumb": q["thumb"]})
    return out
