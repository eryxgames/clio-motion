# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Checks CLIo Motion's C library as Python loads it (clio_motion.native) against the JavaScript reference and
against the Python: every recorded run of spec/body/ is played through the library and its skeleton, its events and
the mode it is in must come out as recorded; the inputs as numbers, a model's corners, a skin and a ground given as
a grid must be what the Python makes of them.

    python python/tests/test_native.py            # passed over, with a word, if the library is not there
    CLIO_MOTION_LIB=c/build/libclio_motion.so CLIO_MOTION_REQUIRE=1 python python/tests/test_native.py

Exits with 1 if anything is wrong (or if the library is required and not there).
"""
import ctypes
import glob
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import clio_motion as cm  # noqa: E402
from clio_motion import mesh, native  # noqa: E402
import test_body  # noqa: E402

TOL = 1e-6
TALLY = ("fire", "reload", "loaded", "throw", "grab", "putdown", "punch", "strike", "land", "jump", "hit", "drop", "bite", "pounce",
         "pinch", "sting", "ink", "grip", "top", "die", "mount", "dismount", "take", "place", "fall", "bump", "impact", "splash", "dart", "pump", "met", "scabbard", "work")
MODES = ("ground", "ladder", "ragdoll", "swim", "fly", "ledge", "ride")
bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print("FAIL  " + what)
    return ok


def numbers_of(joints, moves):
    """The joints' part of a skeleton's numbers, and the moves' (tools/golden.js: skeletonLine)."""
    v = []
    for j in range(len(joints) // 12):
        o, x, y, z = (joints[12 * j + 3 * k: 12 * j + 3 * k + 3] for k in range(4))
        v.append(o[0] + 0.7 * o[1] + 0.3 * o[2])
        v.append(0.9 * x[0] + 0.5 * x[1] + 0.2 * x[2] + 0.4 * y[0] + y[1] + 0.6 * y[2] + 0.3 * z[0] + 0.8 * z[1] + 1.1 * z[2])
    n = len(moves) // 16
    return v, sum(x * ((e % 4) + 1) for j in range(n) for e, x in enumerate(moves[16 * j: 16 * j + 16])) / n


def replay(path):
    """One recorded run through the library: (skeletons compared, how many wrong, the largest difference, what was
    wrong first)."""
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    head = lines[0].split()
    hz, steps, every = int(head[3]), int(head[4]), int(head[5])
    g = [float(x) for x in lines[1].split()[1:]]
    nw = int(g[0])
    waves, wall = [g[1 + 4 * k: 5 + 4 * k] for k in range(nw)], ((g[2 + 4 * nw], g[3 + 4 * nw]) if g[1 + 4 * nw] else None)
    changes, calls, mchanges, mcalls, wants, style, mname, ladder, more, seed = {}, {}, {}, {}, [], None, None, None, {}, 0
    ways, body_of, own = None, None, []
    things, foe, fchanges = [], None, {}                     # what a blade can meet; another one who fights him, and his inputs
    for ln in lines[2:]:
        w = ln.split()
        if not w:
            continue
        if w[0] in ("i", "j"):
            (changes if w[0] == "i" else mchanges)[int(w[1])] = (ctypes.c_double * native.NIN)(*[float(x) for x in w[2:2 + native.NIN]])
            if w[0] == "i":                                 # what came after 0.29: take, where, hand, item, place, where
                more[int(w[1])] = [float(x) for x in w[2 + native.NIN:]]
        elif w[0] in ("c", "d"):
            (calls if w[0] == "c" else mcalls).setdefault(int(w[1]), []).append([float(x) for x in w[2:]])
        elif w[0] == "s":
            style = dict(zip(("bounce", "stride", "arm", "lean", "step", "snap", "still", "life"), (float(x) for x in w[1:9])))
            seed = int(float(w[9]))
            if len(w) > 13:                                 # and with 0.40: weight felt, easing, a manner and how much of it
                style["weight"], style["ease"], ways = float(w[10]), float(w[11]), (test_body.MANNERS[int(float(w[12]))], float(w[13]))
        elif w[0] == "o":
            body_of = [float(x) for x in w[1:4]]
        elif w[0] == "n":
            v = [float(x) for x in w[1:]]
            things = [{"a": v[1 + 9 * q:4 + 9 * q], "b": v[4 + 9 * q:7 + 9 * q], "r": v[7 + 9 * q], "give": v[8 + 9 * q] if v[8 + 9 * q] >= 0 else None, "what": "thing"} for q in range(int(v[0]))]
        elif w[0] == "f":
            foe = (w[1], [float(x) for x in w[2:5]])
        elif w[0] == "q":
            fchanges[int(w[1])] = [float(x) for x in w[2:]]
        elif w[0] == "h":
            own.append([float(x) for x in w[1:]])
        elif w[0] == "m":
            mname = w[1]
        elif w[0] == "l":
            ladder = [float(x) for x in w[1:7]]
        elif w[0] == "p":
            wants.append([float(x) for x in w[2:]])
    skel = {}
    spath = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(path))), "skeleton", os.path.basename(path))
    with open(spath, encoding="utf-8") as f:
        for ln in f:
            w = ln.split()
            if w and w[0] == "k":
                skel[int(w[1])] = (w[2], int(w[3]), [float(x) for x in w[4:]])

    def make(name, seed=seed):
        b = native.Body(name, style)
        if seed:
            b.life((style or {}).get("life", 0), seed)
        if name == head[2]:
            if ways and ways[0]:
                b.manner(*ways)
            if body_of:
                b.weight(style.get("weight", 0.0), *body_of)
            for h in own:
                b.lib.cm_body_thing(b.ptr, int(h[0]), (ctypes.c_double * 26)(*h[1:27]))
                b.lib.cm_body_thing_hold(b.ptr, int(h[0]), (ctypes.c_double * 4)(*h[27:31]))
                if len(h) > 32:
                    b.lib.cm_body_thing_bores(b.ptr, int(h[0]), int(h[31]), (ctypes.c_double * (3 * int(h[31])))(*h[32:32 + 3 * int(h[31])]), int(h[32 + 3 * int(h[31])]))
        b.ground_waves(waves, wall)
        if len(g) > 11 + 4 * nw and g[6 + 4 * nw]:
            b.ground_steps(*g[7 + 4 * nw: 10 + 4 * nw], int(g[10 + 4 * nw]), g[11 + 4 * nw])
        if len(g) > 5 + 4 * nw and g[4 + 4 * nw]:
            b.water(g[5 + 4 * nw])
        b.reset()
        return b
    b, m = make(head[2]), (make(mname) if mname else None)
    zero = (ctypes.c_double * native.NIN)()
    inp, minp, extra = zero, zero, []

    def call(body, c):
        code = int(c[0])
        if code == 10:
            b.mount(m)
        elif code == 5:
            body.call(5, *ladder)
        else:
            body.call(code, *c[1:])
    other, fextra = None, []
    if foe:
        other = make(foe[0], 0)
        other.place(*foe[1])
    seen, blow = {}, {}

    def fights(me, x, him):                                  # what came with 0.44: where the blow goes, what comes at him, what his blade can meet
        if len(x) < 38:
            return None
        me.strike_at(x[21:24] if x[20] else None)
        if x[24] == 2:
            seen[me] = him.coming() or seen.get(me)
            me.parry(seen[me])
        else:
            seen.pop(me, None)
            me.parry({"at": x[25:28], "dir": x[28:31], "blade": x[32:35] if x[31] else None} if x[24] else None, (None, "shield", "sword")[int(x[35])])
        me.stance((None, "middle", "high", "beside", "low", "shoulder")[int(x[38])])
        w = x[39:58]
        me.work(None if not w or not w[0] else True if w[0] == 1 else {"at": w[1:4], "into": w[5:8] if w[4] else None, "rate": w[8], "hold": w[10:13] if w[9] else None,
                                                                       "deep": w[14] if w[13] else None, "to": w[16:19] if w[15] else None})
        me.near(him if x[37] == 2 else things if x[37] else (), "foe")
        me.hit_on((None, "shield", "sword", None)[int(x[36])])
        return blow.pop(me, None)

    def struck(me, him):
        met = me.met()
        if met and met["who"] == "foe":
            blow[him] = ([0.085 * met["push"] * x for x in met["dir"]], met["what"])

    def go(me, dt, v, b9):
        if b9:
            v = (ctypes.c_double * native.NIN)(*v)
            v[7], v[8], v[9], v[10] = 1.0, *b9[0]
            me.hit_on(b9[1])
        return me.step_numbers(dt, v)
    n = wrong = k = 0
    worst, first, tally = 0.0, None, dict.fromkeys(TALLY, 0)
    for i in range(steps):
        for c in mcalls.get(i, ()):
            call(m, c)
        for c in calls.get(i, ()):
            call(b, c)
        if m is not None:                                    # the mount is stepped first, then its rider
            minp = mchanges.get(i, minp)
            m.step_numbers(1 / hz, minp)
        if other is not None:                                # the other one first
            fextra = fchanges.get(i, fextra)
            go(other, 1 / hz, (ctypes.c_double * native.NIN)(*fextra[:native.NIN]), fights(other, fextra[native.NIN:], b))
            struck(other, b)
        inp = changes.get(i, inp)
        extra = more.get(i, extra)
        if len(extra) >= 10 and extra[0]:
            b.take(extra[1:4], int(extra[5]), int(extra[4]) - 1)
        if len(extra) >= 10 and extra[6]:
            b.put(extra[7:10])
        if len(extra) >= 12:                                 # what came with 0.31: dive, dart
            b.dive(extra[10])
            if extra[11]:
                b.dart()
        if len(extra) >= 16:                                 # and with 0.33: look
            b.look(extra[13:16] if extra[12] else None)
        if len(extra) >= 18:                                 # and with 0.40: the muzzle down, what the crate weighs
            b.low(extra[16])
            b.parcel(extra[17])
        if len(extra) >= 20:                                 # and with 0.43: a blow's pace, and whether he goes on from it
            b.blows(extra[18], extra[19])
        if go(b, 1 / hz, inp, fights(b, extra, other)) != 0:
            return n, wrong + 1, worst, "step %d failed" % i
        if other is not None:
            struck(b, other)
        for e in b.events():
            tally[e] += 1
        if i % every == every - 1:
            want = wants[k]
            got = [tally[t] for t in TALLY] + [MODES.index(b.mode)]
            if got != [int(x) for x in want[-2 - len(TALLY):-2]] + [int(want[-1])]:
                wrong += 1
                first = first or "sample %d: events and mode %s, expected %s" % (k, got, want[-2 - len(TALLY):])
            if k in skel:
                name, nj, nums = skel[k]
                joints, moves = numbers_of(b.joints(), b.moves())
                n += 1
                if b.rig() != name or len(joints) != 2 * nj:
                    wrong += 1
                    first = first or "sample %d: rig %s with %d joints, expected %s with %d" % (k, b.rig(), len(joints) // 2, name, nj)
                else:
                    e = max(abs(a - c) / (1 + abs(c)) for a, c in zip(joints + [moves], nums[:2 * nj] + [nums[-1]]))
                    if not e <= TOL:
                        wrong += 1
                        first = first or "sample %d: the skeleton is off by %.3g" % (k, e)
                    else:
                        worst = max(worst, e)
            k += 1
    return n, wrong, worst, first


def fallen(path):
    """One recorded fall, trip, slip or flight (spec/falls; tools/falls.js says what its lines hold)."""
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    head = lines[0].split()
    hz, steps, every, at = int(head[3]), int(head[4]), int(head[5]), 2
    g = [float(x) for x in lines[1].split()[1:]]
    nw = int(g[0])
    b, things, wet, style, seed, hull, bulk, minds = None, [], [], None, 0, False, None, None
    while lines[at][0] in "shbtwn":
        v = [float(x) for x in lines[at].split()[1:]]
        k = lines[at][0]
        if k == "s":
            style, seed = dict(zip(("bounce", "stride", "arm", "lean", "step", "snap", "still", "life"), v)), int(v[8])
        elif k == "h":
            hull = True
        elif k == "b":
            bulk = v
        elif k == "n":
            minds = v
        else:
            (things if k == "t" else wet).append(v)
        at += 1
    b = native.Body(head[2], style)
    b.life(style["life"], seed)
    b.ground_waves([g[1 + 4 * k: 5 + 4 * k] for k in range(nw)], (g[2 + 4 * nw], g[3 + 4 * nw]) if g[1 + 4 * nw] else None)
    if len(g) > 11 + 4 * nw and g[6 + 4 * nw]:
        b.ground_steps(*g[7 + 4 * nw: 10 + 4 * nw], int(g[10 + 4 * nw]), g[11 + 4 * nw])
    b.things(things)
    b.slippery(wet)
    if not hull:
        b.surface(())
    way = lambda w: (None, "sit", "knees")[int(w)]                                             # noqa: E731
    wish = lambda a: {"to": a[1] if a[0] else None, "way": way(a[2]), "pace": a[3], "fetch": a[4] != 0}      # noqa: E731
    if minds:
        b.minds(minds[0], minds[1], None if minds[2] < 0 else minds[2], way(minds[3]), minds[4], minds[5] != 0)
    if bulk:
        b.build(*bulk)
    b.reset()
    inp, n, wrong, worst, first = (ctypes.c_double * native.NIN)(), 0, 0, 0.0, None
    for i in range(steps):
        while lines[at] and lines[at][0] in "ci" and int(lines[at].split()[1]) == i:
            w = [float(x) for x in lines[at].split()[2:]]
            if lines[at][0] == "i":
                inp = (ctypes.c_double * native.NIN)(*w[:native.NIN])
            elif w[0] == 20:
                b.knock(w[1:4], ("chest", "head", "hips", "knees")[int(w[4])], None if w[8] < 0 else w[8], w[5] != 0, w[6], w[7], **wish(w[9:]))
            elif w[0] == 21:
                b.get_up(**wish(w[1:]))
            elif w[0] == 22:
                b.wear((None, "bat", "dragon", "feathers")[int(w[1])], w[2])
            else:
                b.call("take_off" if w[0] == 23 else "land")
            at += 1
        if b.step_numbers(1 / hz, inp) != 0:
            return n, wrong + 1, worst, "step %d failed" % i
        if i % every != every - 1:
            continue
        p = [float(x) for x in lines[at].split()[2:]]
        at += 1
        n += 1
        e = max(abs(b.x - p[0]), abs(b.z - p[1]), abs(b.height - p[4]))
        if b.mode != ("ground", "fall", "rise", "soar")[int(p[7])]:
            wrong, first = wrong + 1, first or "step %d: mode %s" % (i, b.mode)
        if lines[at] and lines[at][0] == "k":
            w = lines[at].split()
            at += 1
            joints, want = numbers_of(b.joints(), b.moves())[0], [float(x) for x in w[3:]]
            if b.rig() != w[1] or len(joints) != len(want):
                wrong, first = wrong + 1, first or "step %d: rig %s" % (i, b.rig())
            else:
                e = max(e, max(abs(a - c) / (1 + abs(c)) for a, c in zip(joints, want)))
        if not e <= TOL:
            wrong, first = wrong + 1, first or "step %d: off by %.3g" % (i, e)
        else:
            worst = max(worst, e)
    return n, wrong, worst, first


def flat_ground(x, z):
    return 0.0


def main():
    if native.load() is None:
        print("C library under Python: not checked - " + native.status())
        return 1 if os.environ.get("CLIO_MOTION_REQUIRE") else 0
    print(native.status())
    if os.environ.get("CLIO_MOTION_REQUIRE"):                # a library built from this tree is this version
        check(native.version() == cm.__version__, "the library is %s, the package %s" % (native.version(), cm.__version__))
        check(all(native.has_kit(k) for k in cm.KITS) and native.has_kit(None) and not native.has_kit("lance"), "the library knows every kit the package does")
    # 0. the skeleton from the library alone: names, parents and solid parts are the rig's
    for name in ("soldier", "horse", "blob"):
        b = native.Body(name)
        b.step_numbers(1 / 60, (ctypes.c_double * native.NIN)())
        rig = cm.rig.rigs()[b.rig()]
        caps = b.capsules()
        check(b.joint_names() == [j["name"] for j in rig["joints"]] and [p if p is not None else -1 for p in b.joint_parents()] == [j["parent"] if j["parent"] is not None else -1 for j in rig["joints"]],
              "%s: the library names its joints and their parents as the rig does" % name)
        check(len(caps) == len(rig["parts"]) and all(abs(c[3] - q["r"]) < 1e-12 and c[0] == q["joint"] for c, q in zip(caps, rig["parts"])) and len(b.rest()) == 12 * len(rig["joints"]),
              "%s: its solid parts are the rig's (%d)" % (name, len(caps)))
    # 1. the inputs as numbers: every line of inputs of every recorded run, to a dictionary and back
    lines = 0
    for path in sorted(glob.glob(os.path.join(HERE, "..", "..", "spec", "body", "*.txt"))):
        with open(path, encoding="utf-8") as f:
            for ln in f:
                if ln[:2] in ("i ", "j "):
                    v = [float(x) for x in ln.split()[2:2 + native.NIN]]
                    out = native.encode(test_body.inputs(v), [0.0] * native.NIN)
                    lines += 1
                    if out != v:
                        j = next(q for q in range(native.NIN) if out[q] != v[q])
                        check(False, "%s: inputs as numbers differ at %d: %r, recorded %r" % (os.path.basename(path), j, out[j], v[j]))
                        break
    print("inputs as numbers: %d lines of the recorded runs, to a dictionary and back" % lines)
    # 2. every recorded run through the library
    runs = total = wrong_runs = 0
    worst = 0.0
    for path in sorted(glob.glob(os.path.join(HERE, "..", "..", "spec", "body", "*.txt"))):
        n, wrong, w, first = replay(path)
        runs += 1
        total += n
        worst = max(worst, w)
        if wrong:
            wrong_runs += 1
            check(False, "%s: %d wrong; first: %s" % (os.path.basename(path), wrong, first))
    print("C library under Python: %d replays, %d skeletons, %d replays wrong, largest difference %.3g" % (runs, total, wrong_runs, worst))
    runs = total = 0
    worst = 0.0
    for path in sorted(glob.glob(os.path.join(HERE, "..", "..", "spec", "falls", "*.txt"))):
        n, wrong, w, first = fallen(path)
        runs, total, worst = runs + 1, total + n, max(worst, w)
        check(not wrong, "%s: %d wrong; first: %s" % (os.path.basename(path), wrong, first))
    check(runs > 10, "the recorded falls were found (%d)" % runs)
    print("falls and flights in the library under Python: %d replays, %d samples, largest difference %.3g" % (runs, total, worst))
    # what happened, and a wing's corners
    b = native.Body("person")
    b.wear("bat", 4.0)
    b.step(1 / 60, {"speed": 1.0})
    w = b.wings()
    check(w is not None and max(w["index"]) == len(w["color"]) // 3 - 1 and all(0 <= c <= 1 for c in w["color"]) and all(abs(c) < 10 for c in w["p"][0]), "a wing's corners, faces and colours")
    check(b.knock((280, 0, 0)) == "falls" and b.knock((0, 0, 10)) is None, "a tackle floors him; one who falls is not knocked down again")
    said = []
    for _ in range(200):
        b.step(1 / 60)
        said += [(e["type"], e["part"], e["hard"]) for e in b.happened()]
    check(sum(1 for t, _p, h in said if t == "thud" and h > 0) > 2 and b.mode == "fall" and b.still, "how hard each part met the ground is told; then he lies still")
    # 3. a model's corners and a skin, against the Python's; with and without a frame
    for name in ("soldier", "hyena", "octopus"):
        ch = cm.characters()[name]
        S, b = cm.create_state(ch, flat_ground), native.Body(name)
        rig = cm.rig.rigs()[name]
        model, lined = mesh.build(rig), mesh.lines(rig)
        bound, bl = native.bind(model), native.bind(lined)
        order = list(range(len(model["local"]) - 1, -1, -3))
        some = native.bind(model, order)
        rest = [(-p[2], p[1], p[0]) for p in mesh.rest(model)]                 # the template pose on glTF's axes
        carried = [[(model["joint"][k], 0.6), (rig["joints"][model["joint"][k]]["parent"] if rig["joints"][model["joint"][k]]["parent"] >= 0 else model["joint"][k], 0.4)]
                   for k in range(len(rest))]
        skin = native.Skin(rest, carried)
        frame = [0.0, 0.0, 0.4, 0.4, 0.0, 0.0, 0.0, 0.4, 0.0, 1.0, 2.0, 3.0]    # a turn of the axes, a size, a shift
        sk, far, far_skin = None, 0.0, 0.0
        for i in range(120):
            inp = {"speed": 1.3 if i < 80 else 0.0, "heading": 0.9, "armed": True}
            pose = cm.step(S, ch, inp, cm.STYLE, flat_ground, 1 / 60)
            del S.events[:]
            b.step(1 / 60, inp)
            if i % 40 == 39:
                sk = cm.rig.skeleton(ch, pose, sk)
                for bd, md, od in ((bound, model, None), (bl, lined, None), (some, model, order)):
                    want = mesh.place(md, sk)
                    want = want if od is None else [want[q] for q in od]
                    got = b.points(bd)
                    far = max(far, max(abs(got[3 * q + c] - want[q][c]) for q in range(len(want)) for c in range(3)))
                    got = b.points(bd, frame)
                    for q, p in enumerate(want):
                        f = (0.4 * p[2] + 1.0, 0.4 * p[0] + 2.0, 0.4 * p[1] + 3.0)
                        far = max(far, max(abs(got[3 * q + c] - f[c]) for c in range(3)))
                moves = [cm.rig.joint_move(sk, j) for j in range(len(rig["joints"]))]
                got = b.skin(skin)
                for q, p in enumerate(rest):
                    w = [0.0, 0.0, 0.0]
                    for j, wt in carried[q]:
                        mt = moves[j]
                        for c in range(3):
                            w[c] += wt * (mt[c] * p[0] + mt[4 + c] * p[1] + mt[8 + c] * p[2] + mt[12 + c])
                    far_skin = max(far_skin, max(abs(got[3 * q + c] - w[c]) for c in range(3)))
        check(far < 1e-6, "%s: a model's corners, whole, in lines and picked, with and without a frame, are the Python's (off by %.3g)" % (name, far))
        check(far_skin < 1e-6, "%s: a skin's corners are what the joints' moves make of them (off by %.3g)" % (name, far_skin))
        check(abs(b.x - S.px) < 1e-6 and abs(b.z - S.pz) < 1e-6 and abs(b.heading - S.h) < 1e-6 and abs(b.speed - S.v) < 1e-6 and b.mode == S.mode,
              "%s: where it is, its heading and its speed are the Python's" % name)
    # 4. a ground given as a grid: as the Python on the same ground, blended between the grid's points
    hills = [0.25 * math.sin(0.5 * i) + 0.15 * math.cos(0.7 * j) for j in range(12) for i in range(40)]

    def grid(x, z):
        u, v = min(max((x + 2.0) / 0.5, 0.0), 39.0), min(max((z + 3.0) / 0.5, 0.0), 11.0)
        i, j = min(int(u), 38), min(int(v), 10)
        fu, fv = u - i, v - j
        a = hills[j * 40 + i] * (1 - fu) + hills[j * 40 + i + 1] * fu
        c = hills[(j + 1) * 40 + i] * (1 - fu) + hills[(j + 1) * 40 + i + 1] * fu
        return a * (1 - fv) + c * fv
    ch = cm.characters()["hyena"]
    S, b = cm.create_state(ch, grid), native.Body("hyena")
    b.ground_grid(-2.0, -3.0, 0.5, 40, 12, hills)
    b.reset()
    far, sk = 0.0, None
    for i in range(240):
        inp = {"speed": 2.0, "heading": 0.15}
        pose = cm.step(S, ch, inp, cm.STYLE, grid, 1 / 60)
        del S.events[:]
        b.step(1 / 60, inp)
        if i % 60 == 59:
            sk = cm.rig.skeleton(ch, pose, sk)
            got = b.joints()
            far = max(far, max(abs(got[12 * j + c] - sk["frames"][j]["o"][c]) for j in range(len(sk["frames"])) for c in range(3)))
    check(far < 1e-6 and S.px > 5.0 and max(hills) - min(hills) > 0.5, "over a ground given as a grid, the same as the Python on that ground (off by %.3g)" % far)
    # 5. riding, flying and falling by name; what cannot be is refused
    rider, horse = native.Body("soldier"), native.Body("horse")
    check(rider.mount(horse) and not native.Body("soldier").mount(native.Body("hyena")), "a soldier mounts the horse, not the hyena")
    for _ in range(120):
        horse.step(1 / 60, {"speed": 6.0})
        rider.step(1 / 60, {"armed": True})
    check(rider.mode == "ride" and abs(rider.x - horse.x) < 1.0 and horse.x > 3.0, "and rides with it")
    wasp = native.Body("wasp")
    check(wasp.call("enter_fly") == 1 and native.Body("hyena").call("enter_fly") == 0, "the wasp takes off; the hyena cannot")
    for _ in range(90):
        wasp.step(1 / 60, {"speed": 4.0, "height": 2.0})
    check(wasp.mode == "fly" and wasp.height > 1.0, "and flies")
    wasp.step(1 / 60, {"die": {}})
    for _ in range(600):
        wasp.step(1 / 60)
    check(wasp.mode == "ragdoll" and wasp.still and "die" in wasp.events(), "knocked out of the air it falls, and lies still")
    try:
        native.Body("unicorn")
        check(False, "a character that is not there is refused")
    except ValueError:
        pass
    # 6. manners, weight, easing and a gun of one's own: as the Python has them
    from clio_motion import manner as give
    st = dict(cm.STYLE, life=0, weight=1.0, ease=0.0)
    for who, much in (("trained man", 1.0), ("woman", 1.5), ({"width": 1.3, "out": 0.2}, 1.0)):
        S, N = cm.create_state(cm.characters()["soldier"], lambda x, z=0.0: 0.0), native.Body("soldier", st)
        give(S, who, much)
        N.manner(who, much)
        far = 0.0
        for i in range(200):
            inp = {"speed": 1.4 if i < 140 else 0.0, "steer": 0.3, "armed": True}
            cm.step(S, cm.characters()["soldier"], inp, st, lambda x, z=0.0: 0.0, 1 / 60)
            N.step(1 / 60, inp)
            far = max(far, abs(S.px - N.x), abs(S.pz - N.z))
        check(far < 1e-9, "walking like %s: the same as the Python (off by %.3g)" % (who, far))
    # two who fight, by dictionaries: the same in the library as in the Python
    soldier, flat0, far, seen, mets, warded = cm.characters()["soldier"], (lambda x, z=0.0: 0.0), 0.0, 0.0, [], []
    for wards in (True, False):
        P, N = [cm.create_state(soldier, flat0) for _ in range(2)], [native.Body("soldier", st) for _ in range(2)]
        cm.place(P[1], soldier, flat0, 1.62, 0.0, math.pi)
        N[1].place(1.62, 0.0, math.pi)
        poses, hit = [None, None], None
        for i in range(260):
            one = {"armed": True, "kit": "sword"}
            two = dict(one, parry=cm.coming(P[0]) if wards else None)
            check(bool(two["parry"]) == bool(N[0].coming() if wards else None), "both see it coming") if i == 200 else None
            if i == 170:
                one["swing"] = {"kind": "slash", "target": [1.62, 1.5, 0.0]}
            seen = max(seen, (N[0].coming() or {"t": 0})["t"])
            if hit:
                two["hit"], hit = hit, None
            poses[0] = cm.step(P[0], soldier, dict(one, near=cm.shapes(soldier, poses[1], "him") if poses[1] else None), st, flat0, 1 / 60)
            N[0].step(1 / 60, dict(one, near=N[1] if poses[1] else None))
            a, b = [e for e in P[0].events if e["type"] == "met"], N[0].met()
            check(bool(a) == bool(b), "met in one, not in the other") if bool(a) != bool(b) else None
            if a and b:
                mets.append((a[0]["what"], b["what"], abs(a[0]["push"] - b["push"])))
                hit = {"impulse": [0.085 * a[0]["push"] * x for x in a[0]["dir"]], "on": a[0]["what"]}
            P[0].events.clear()
            poses[1] = cm.step(P[1], soldier, two, st, flat0, 1 / 60)
            N[1].step(1 / 60, two)
            far = max([far, abs(P[0].px - N[0].x), abs(P[1].px - N[1].x)] + [abs(x - y) for q, w in zip(poses[1]["props"], N[1].props()) for x, y in zip(q["dir"], w["dir"])])
    check(far < 1e-9 and len(mets) == 2 and all(m[0] == m[1] and m[2] < 1e-9 for m in mets) and mets[0][0] == "shield" and 0.3 < seen < 0.7, "a sword fight by dictionaries: %s, off by %.3g, seen %.2f s before" % (mets, far, seen))
    # a katana drawn, with a cut out of the scabbard, held as he is told, and put away; and how far a longsword reaches
    P, N, far, told, happened = cm.create_state(soldier, flat0), native.Body("soldier", st), 0.0, [], []
    for i in range(640):
        inp = {"armed": 120 < i < 460, "kit": "katana", "stance": "high" if i > 330 else None}
        if i == 121:
            inp["swing"] = {"kind": "draw"}
        if i in (300, 420):
            inp["swing"] = {"kind": "rise" if i == 420 else "chop"}
        pose = cm.step(P, soldier, inp, st, flat0, 1 / 60)
        N.step(1 / 60, inp)
        told += [e["way"] for e in P.events if e["type"] == "scabbard"]
        happened += [e["over"] for e in N.happened() if e["type"] == "scabbard"]
        P.events.clear()
        sc = N.scabbard()
        if not pose["sheath"] or not sc:                     # (he had something else yet)
            far = max(far, 0.0 if not pose["sheath"] and not sc else 1.0)
            continue
        far = max([far, abs(P.draw_q - N.drawn), abs(pose["sheath"]["held"] - sc["held"])] + [abs(x - y) for q, w in ((pose["sheath"], sc), (pose["props"][0], N.props()[0])) for key in ("o", "dir", "up") for x, y in zip(q[key], w[key])])
    check(far < 1e-9 and told == happened == [0, 1, 2, 3] and sc["kind"] == "katana", "a katana out of its scabbard and back: off by %.3g, %s, %s" % (far, told, happened))
    check(all(abs(N.reach_of(q) - cm.reach_of(soldier, q)) < 1e-12 for q in ("sword", "longsword", "katana", "rifle")) and min(N.reach_of(q) for q in ("sword", "longsword", "katana")) > 0.9 and N.reach_of("axe") == 0, "how far each sword reaches")
    # work with each tool, by dictionaries: the same in the library as in the Python
    for kit, job in (("hammer", {"at": [2.0, 1.02, 0.4]}), ("axe", {"at": [3.0, 0.8, -1.0], "into": [0, -0.35, -1.0]}), ("pickaxe", True), ("shovel", True)):
        P, N, far, told, happened = cm.create_state(soldier, flat0), native.Body("soldier", st), 0.0, [], []
        if job is not True:
            at, an = cm.work_from(soldier, kit, job), N.work_from(kit, job)
            far = max(abs(at[k] - an[k]) for k in an)
            cm.place(P, soldier, flat0, at["x"], at["z"], at["heading"])
            N.place(at["x"], at["z"], at["heading"])
        for i in range(460):
            inp = {"armed": True, "kit": kit, "work": job if 120 < i < 420 else None, "stance": "shoulder" if i > 440 else None}
            pose = cm.step(P, soldier, inp, st, flat0, 1 / 60)
            N.step(1 / 60, inp)
            w = N.worked()
            told += [(e["kind"], e["n"]) for e in P.events if e["type"] == "work"]
            happened += [(w["kind"], w["n"])] if w else []
            P.events.clear()
            q, w = pose["props"][0], N.props()[0]
            if q["kind"] == w["kind"]:
                far = max([far] + [abs(x - y) for key in ("o", "dir", "up") for x, y in zip(q[key], w[key])])
        sp, sn = cm.work_spot(P, soldier, flat0), N.work_spot()
        far = max([far] + [abs(x - y) for key in sp for x, y in zip(sp[key], sn[key])])
        check(far < 1e-9 and told == happened and len(told) >= 3, "work with a tool, %s: off by %.3g, %s, %s" % (kit, far, told, happened))
    N = native.Body("soldier", st)
    before = N.thing("rifle")
    now = N.thing("rifle", len=0.72, mass=4.9, fore=(0.2, -0.05), com=(0.12, 0.01))
    check(abs(now["mass"] - 4.9) < 1e-12 and now["fore"] == [0.2, -0.05] and now["rounds"] == before["rounds"], "a gun of its own: its numbers, the others as they were")
    check(N.thing("rifle") == before, "and the built-in one again")
    N.thing("shotgun", each=0.5)
    N.build(0.27, 0.29, 0.36, 0.08, 0.12)
    N.head(0.15, (-0.035, 0.0, 0.081), (0.26, 0.080, 0.124))
    far, got = 0.0, []
    for i in range(900):
        N.step(1 / 60, {"armed": True, "kit": "shotgun", "aim": [20, 1.4, 0], "fire": 300 < i < 700, "reload": i == 760})
        got += N.events()
        w = N.props()
        far = max([far] + [q["work"] for q in w])
    check(len(w) == 1 and w[0]["kind"] == "shotgun" and w[0]["dir"][0] > 0.99, "a shotgun on a thick body with a wide helmet: %s" % w)
    check(got.count("fire") >= 8 and got.count("pump") >= 16 and got.count("loaded") >= 4 and abs(far - 0.105) < 0.003, "fired, worked and loaded round by round")
    fast, slow = native.speed_of("hyena", 20000)
    print("a walking hyena: %.0f steps a second in the library, %.0f in Python (%.0f times)" % (fast, slow, fast / slow))
    print("%d failed" % bad if bad else "native: all passed")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
