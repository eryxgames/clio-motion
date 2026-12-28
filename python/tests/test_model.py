# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Models from elsewhere: the Python against what the JavaScript made of the same skeleton (spec/model.json)."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from clio_motion import manner, model, step                                                     # noqa: E402

J = json.load(open(os.path.join(HERE, "..", "..", "spec", "model.json"), encoding="utf-8"))
bad = 0


def ok(c, text):
    global bad
    bad += not c
    print(("ok    " if c else "FAIL  ") + text)


def flat(x, z=0.0):
    return 0.0


def numbers(x):
    if isinstance(x, dict):
        return [y for k in sorted(x) for y in numbers(x[k])]
    if isinstance(x, (list, tuple)):
        return [y for v in x for y in numbers(v)]
    return [x] if isinstance(x, (int, float)) else []


assert J["order"] == list(range(len(J["order"]))) or True
order = J["order"]                                            # parents before children: the numbers are the file's, so they are renumbered
new = {old: i for i, old in enumerate(order)}
nodes = [(J["nodes"][o][0], new.get(J["nodes"][o][1], -1)) for o in order]
places, points = [J["at"][o] for o in order], [p[:3] + [new[p[3]]] for p in J["points"]]
m = model.fit(nodes, places, points)
d = max(abs(a - b) for a, b in zip(numbers(m.measures), numbers(J["measures"])))
ok(len(numbers(m.measures)) == len(numbers(J["measures"])) and d < 1e-9 and abs(m.scale - J["scale"]) < 1e-9, "the figure's lengths: %d numbers, %.1e apart at most" % (len(numbers(J["measures"])), d))
n = worst = 0
armed = model.fit(nodes, places, points, base="soldier")
plain = m
for r in J["runs"]:
    m = armed if r.get("base") else plain
    S, inp, changes = m.state(flat, r["seed"]), None, dict((e[0], e[1]) for e in r["inputs"])
    if r.get("manner"):
        manner(S, r["manner"])
    m.air, m.last_t = 0.0, None
    for i in range(1 + max(int(k) for k in r["steps"])):
        inp = changes.get(i, inp)
        q, t = m.pose(step(S, m.character, inp, dict(J["style"], **(r.get("style") or {})), flat, 1 / r["hz"]), S)
        want = r["steps"].get(str(i))
        if want:
            n += 1
            for o in order:
                a, b = want[7 * o:7 * o + 7], q[new[o]] + t[new[o]]
                s = -1 if sum(x * y for x, y in zip(a[:4], b[:4])) < 0 else 1
                worst = max(worst, max(abs(x - y * (s if e < 4 else 1)) for e, (x, y) in enumerate(zip(a, b))))
m = plain
ok(worst < 1e-6, "its bones walking, running, standing, with a case, looking, falling, with fists, taking an apple, hands at rest, behind the sights: %d poses of %d bones, %.1e apart at most" % (n, len(nodes), worst))
z = model.fit(nodes, [[p[0], -p[2], p[1]] for p in places], [[p[0], -p[2], p[1], p[3]] for p in points], up=(0, 0, 1))
ok(max(abs(a - b) for a, b in zip(numbers(z.measures), numbers(m.measures))) < 1e-9 and max(math.dist(z.from_character(a), [p[0], -p[2], p[1]]) for a, p in zip(z.rest, places)) < 1e-9,
   "the same with z up, as Blender has it")
s = model.fit([("joint_%d" % i, p) for i, (_, p) in enumerate(nodes)], places, points)
ok(s.by_shape and s.bones["hips"] == m.bones["hips"] and all(s.bones["leg"][k][x] == m.bones["leg"][k][x] for k in (0, 1) for x in ("upper", "lower", "foot", "toe"))
   and all(s.bones["arm"][k][x] == m.bones["arm"][k][x] for k in (0, 1) for x in ("collar", "upper", "lower", "hand")), "bones with no names to go by: found by their places")
ok(model.role_of("DEF-shin.L") == ("legLower", 1, None) and model.role_of("upperarm_twist_01_l") is None and model.role_of("mixamorig:LeftForeArm")[0] == "armLower", "names from other programs are read")
# a robot nearly all feet, whose arms end in guns: what is below the ankles stays, the legs above are a third as long
up = lambda p: [p[0], p[1] if p[1] < 0.12 else 0.12 + 0.3 * (p[1] - 0.12) if p[1] < 0.93 else p[1] - 0.7 * 0.81, p[2]]
r = model.fit([("Barrel_%d" % i if "Hand" in n else n, p) for i, (n, p) in enumerate(nodes)], [up(p) for p in places], [up(p) + [p[3]] for p in points])
f, g = r.measures["foot"], m.measures["foot"]
ok(r.bones["arm"][0].get("hand") is None and all(abs(f[k] * r.scale - g[k] * m.scale) < 1e-6 for k in ("ah", "fb", "toe", "hb")), "a robot nearly all feet, with guns for hands: read, and its feet are as long as they are (%.2f of a leg)" % (f["fb"] + f["toe"]))
# a picture that is late: the same as on time, and what is done once is done once
flat0, person = (lambda x, z=0.0: 0.0), m.character
def go(hz, k):
    S, jumps = m.state(flat0, 3), 0
    for i in range(4 * hz):
        for j in range(k):
            step(S, person, {"speed": 1.4, "steer": 0.3, "jump": i == 2 * hz and j == 0}, J["style"], flat0, 1 / hz / k)
            jumps += sum(e["type"] == "jump" for e in S.events)
            S.events.clear()
    return S.px, S.pz, S.h, jumps
a, b = go(10, 1), go(10, 3)
ok(a[3] == b[3] == 1 and max(abs(x - y) for x, y in zip(a, b)) < 1e-9, "ten pictures a second: the same walk as with thirty steps, and one jump")
print("%d FAILED" % bad if bad else "models: all passed")
sys.exit(1 if bad else 0)
