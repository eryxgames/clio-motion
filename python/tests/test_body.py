# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Plays the replays in spec/body/ through the whole Python step (legs, upper body, weapons, actions) and compares
every number of the pose, the count of each event and the sum of what the events carried, with the JavaScript reference.

    python python/tests/test_body.py            every replay
    python python/tests/test_body.py soldier    those whose name starts so
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "python"))
sys.path.insert(0, HERE)

import clio_motion as cm  # noqa: E402
from test_ground import ground, inputs as ground_inputs, steps_of  # noqa: E402

TOL = 1e-6
KITS = (None, "rifle", "pistols", "sword", "hands", "case", "trolley", "chaingun", "chainguns", "shotgun", "rpg", "flamer", "pistol", "longsword", "katana",
        "hammer", "axe", "pickaxe", "shovel")
PUNCHES = (None, "jab", "cross", "hook")
SWINGS = (None, "slash", "chop", "thrust", "backhand", "rise", "draw")
STANCES = (None, "middle", "high", "beside", "low", "shoulder")
TALLY = ("fire", "reload", "loaded", "throw", "grab", "putdown", "punch", "strike", "land", "jump", "hit", "drop", "bite", "pounce", "pinch", "sting", "ink",
         "grip", "top", "die", "mount", "dismount", "take", "place", "fall", "bump", "impact", "splash", "dart", "pump", "met", "scabbard", "work")
PARRIES = (None, "shield", "sword")
STRUCK = (None, "shield", "sword", "body")
ITEMS = (None, "mushroom", "teacup", "book", "apple")
THINGS = ("rifle", "pistol", "sword", "shield", "case", "trolley", "chaingun", "sidegun", "shotgun", "launcher", "flamer", "longsword", "katana", "hammer", "axe", "pickaxe", "shovel")
MANNERS = (None, "man", "woman", "trained man", "trained woman")
MODES = ("ground", "ladder", "ragdoll", "swim", "fly", "ledge", "ride")


def inputs(v):
    inp = ground_inputs(v)
    w = v[19:]
    if w[0]:
        inp["aim"] = w[1:4] if w[0] > 2 else w[1:3]
    inp["fire"], inp["armed"], inp["reload"] = bool(w[4]), bool(w[5]), bool(w[7])
    if w[6]:
        inp["kit"] = KITS[int(w[6])]
    if w[8]:
        inp["throw"] = {"target": w[9:12]} if w[8] > 1 else {}
    if w[12]:
        pk = {}
        if w[13]:
            pk["at"] = w[14:17]
        if w[17]:
            pk["heading"] = w[18]
        if w[19]:
            pk["size"] = {"d": w[20], "h": w[21], "w": w[22]}
        inp["pickup"] = pk
    inp["putdown"], inp["guard"], inp["block"] = bool(w[23]), bool(w[24]), bool(w[25])
    if w[26]:
        inp["punch"] = {"kind": PUNCHES[int(w[26])]}
        if w[27]:
            inp["punch"]["target"] = w[28:31]
    if w[31]:
        inp["track"] = w[32:35]
    if w[35]:
        inp["swing"] = {"kind": SWINGS[int(w[35])]}
    for k, name in enumerate(("bite", "pinch", "sting", "grab")):
        how = w[36 + 4 * k]
        if how:
            inp[name] = {"target": w[37 + 4 * k: 40 + 4 * k]} if how > 1 else {}
    inp["ink"] = bool(w[52])
    if w[53]:
        inp["depth"] = w[54]
    if w[55]:
        inp["height"] = w[56]
    inp["climb"], inp["drop"] = bool(w[57]), bool(w[58])
    if w[59]:
        inp["die"] = {"impulse": w[60:63]} if w[59] > 1 else {}
    if len(w) > 72:
        if w[63]:
            tk = {"at": w[64:67]}
            if w[67]:
                tk["hand"] = int(w[67]) - 1
            if w[68]:
                tk["item"] = ITEMS[int(w[68])]
            inp["take"] = tk
        if w[69]:
            inp["place"] = {"at": w[70:73]}
    if len(w) > 74:
        if w[73]:
            inp["dive"] = w[73]
        if w[74]:
            inp["dart"] = True
    if len(w) > 78 and w[75]:
        inp["look"] = w[76:79]
    if len(w) > 80:
        inp["low"] = w[79]
        if w[80] and "pickup" in inp:
            inp["pickup"]["mass"] = w[80]
    if len(w) > 82 and "swing" in inp:
        inp["swing"].update(pace=w[81], go=bool(w[82]))
    if len(w) > 100:
        if w[83] and "swing" in inp:
            inp["swing"]["target"] = w[84:87]
        if w[87]:                                            # (2: what he sees coming, worked out as it is played)
            inp["parry"] = "seen" if w[87] > 1 else {"at": w[88:91], "dir": w[91:94], "blade": w[95:98] if w[94] else None, "by": PARRIES[int(w[98])]}
        if w[99] and "hit" in inp:
            inp["hit"]["on"] = STRUCK[int(w[99])]
        if w[100]:
            inp["near"] = "foe" if w[100] > 1 else "things"
    if len(w) > 101:
        inp["stance"] = STANCES[int(w[101])]
    if len(w) > 120 and w[102]:
        x = w[102:]
        inp["work"] = True if x[0] == 1 else {"at": x[1:4], "into": x[5:8] if x[4] else None, "rate": x[8], "hold": x[10:13] if x[9] else None, "deep": x[14] if x[13] else None,
                                              "to": x[16:19] if x[15] else None}
    return inp


class Facing:
    """Two who face each other: what this one sees coming while he wards, what he has been struck by, and the other one's body for his blade to meet."""

    def __init__(self):
        self.seen = self.blow = None

    def of(self, inp, other, och, opose, things):
        o = dict(inp)
        if inp.get("near"):
            o["near"] = things if inp["near"] == "things" else cm.shapes(och, opose, "foe") if opose else None
        if inp.get("parry") == "seen":
            self.seen = cm.coming(other) or self.seen
            o["parry"] = self.seen
        else:
            self.seen = None
        if self.blow:
            o["hit"], self.blow = self.blow, None
        return o

    def struck(self, S):
        for e in S.events:
            if e["type"] == "met" and e["who"] == "foe":
                self.blow = {"impulse": [0.085 * e["push"] * x for x in e["dir"]], "on": e["what"] if e["what"] in ("shield", "sword") else "body"}


def flat(v, acc):
    """Every number of a pose, keys in alphabetical order at every level: the order the reference writes them in."""
    if isinstance(v, bool):
        acc.append(1 if v else 0)
    elif isinstance(v, (int, float)):
        acc.append(v)
    elif isinstance(v, list):
        for x in v:
            flat(x, acc)
    elif isinstance(v, dict):
        for k in sorted(v):
            flat(v[k], acc)
    return acc


def skeleton_numbers(sk):
    """The live skeleton of a pose boiled down to a few numbers, as tools/golden.js does it (skeletonLine)."""
    v = []
    for f in sk["frames"]:
        o, x, y, z = f["o"], f["x"], f["y"], f["z"]
        v.append(o[0] + 0.7 * o[1] + 0.3 * o[2])
        v.append(0.9 * x[0] + 0.5 * x[1] + 0.2 * x[2] + 0.4 * y[0] + y[1] + 0.6 * y[2] + 0.3 * z[0] + 0.8 * z[1] + 1.1 * z[2])
    P = cm.rig.parts(sk)
    p1 = sum(((i % 7) + 1) * (q["a"][0] + 0.7 * q["a"][1] + 0.3 * q["a"][2] + (0.5 * q["b"][0] + 0.9 * q["b"][1] + 0.4 * q["b"][2] if q["b"] else 0)) for i, q in enumerate(P))
    cm.rig.order(P, sk["heading"], 0.0)
    ok = sum(q["key"] * ((i % 5) + 1) for i, q in enumerate(P))
    ol = sum(q["level"] * ((i % 3) + 1) for i, q in enumerate(P))
    mv = sum(x * ((e % 4) + 1) for j in range(len(sk["frames"])) for e, x in enumerate(cm.rig.joint_move(sk, j)))
    return v + [p1 / len(P), ok, ol, mv / len(sk["frames"])]


SKEL = {"samples": 0, "bad": 0, "worst": 0.0, "first": None}


def play(path):
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    head = lines[0].split()
    ch = cm.characters()[head[2]]
    hz, steps, every = int(head[3]), int(head[4]), int(head[5])
    g = [float(x) for x in lines[1].split()[1:]]
    nw = int(g[0])
    terrain = ground([g[1 + 4 * k: 5 + 4 * k] for k in range(nw)], (g[2 + 4 * nw], g[3 + 4 * nw]) if g[1 + 4 * nw] else None, steps_of(g))
    level = g[5 + 4 * nw] if len(g) > 5 + 4 * nw and g[4 + 4 * nw] else None
    water = (lambda x, z: level) if level is not None else None
    seed, who, much = 0, 0, 1.0
    changes, calls, wants, ladder = {}, {}, [], None
    things, foe, fchanges = [], None, {}                     # what a blade can meet; another one who fights him, and his inputs
    style = cm.STYLE
    mch, mchanges, mcalls = None, {}, {}                     # a run with a rider: the mount, its inputs and the calls on it
    for ln in lines[2:]:
        w = ln.split()
        if not w:
            continue
        if w[0] == "i":
            changes[int(w[1])] = inputs([float(x) for x in w[2:]])
        elif w[0] == "c":
            calls.setdefault(int(w[1]), []).append([float(x) for x in w[2:]])
        elif w[0] == "s":
            style = dict(zip(("bounce", "stride", "arm", "lean", "step", "snap", "still", "life"), (float(x) for x in w[1:9])))
            seed = int(float(w[9])) if len(w) > 9 else 0
            if len(w) > 13:
                style["weight"], style["ease"], who, much = float(w[10]), float(w[11]), int(float(w[12])), float(w[13])
        elif w[0] == "o":                                    # what he weighs, a pack, armour
            ch = dict(ch, mass=float(w[1]), burden={"back": float(w[2]), "body": float(w[3])})
        elif w[0] == "h":                                    # a thing of his own
            v = [float(x) for x in w[1:]]
            T = {"len": v[1], "body": v[2], "grip": v[3:5], "gripLow": v[5:7], "fore": v[8:10] if v[7] else None, "magA": v[10:12], "magB": v[12:14], "kick": v[14], "rise": v[15],
                 "rounds": int(v[16]), "reload": v[17], "seat": v[18], "mass": v[19], "feed": v[20], "com": v[21:23], "back": v[23], "pump": v[24], "wheel": v[25], "rate": v[26],
                 "butt": v[27], "eye": v[28], "near": v[29], "each": v[30]}
            if len(v) > 31:
                T.update(bores=[v[32 + 3 * b:35 + 3 * b] for b in range(int(v[31]))], salvo=int(v[32 + 3 * int(v[31])]))
            ch = dict(ch, things=dict(ch.get("things") or {}, **{THINGS[int(v[0])]: T}))
        elif w[0] == "n":
            v = [float(x) for x in w[1:]]
            things = [{"a": v[1 + 9 * b:4 + 9 * b], "b": v[4 + 9 * b:7 + 9 * b], "r": v[7 + 9 * b], "give": v[8 + 9 * b] if v[8 + 9 * b] >= 0 else None, "what": "thing"} for b in range(int(v[0]))]
        elif w[0] == "f":
            foe = (cm.characters()[w[1]], [float(x) for x in w[2:5]])
        elif w[0] == "q":
            fchanges[int(w[1])] = inputs([float(x) for x in w[2:]])
        elif w[0] == "m":
            mch = cm.characters()[w[1]]
        elif w[0] == "j":
            mchanges[int(w[1])] = inputs([float(x) for x in w[2:]])
        elif w[0] == "d":
            mcalls.setdefault(int(w[1]), []).append([float(x) for x in w[2:]])
        elif w[0] == "l":
            lx, y0, spacing, amp, freq, phase = [float(x) for x in w[1:7]]
            ladder = cm.Ladder(lx, y0, spacing, lambda k, y0=y0, spacing=spacing, amp=amp, freq=freq, phase=phase: y0 + k * spacing + amp * math.sin(freq * k + phase))
        else:
            wants.append([float(x) for x in w[2:]])
    # what the live skeleton must make of every third sample
    skel, sk = {}, None
    spath = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(path))), "skeleton", os.path.basename(path))
    if os.path.exists(spath):
        with open(spath, encoding="utf-8") as f:
            for ln in f:
                w = ln.split()
                if w and w[0] == "k":
                    skel[int(w[1])] = (w[2], int(w[3]), [float(x) for x in w[4:]])
    S = cm.create_state(ch, terrain)
    if seed:
        cm.set_seed(S, seed)
    if who:
        cm.manner(S, MANNERS[who], much)
    Sm = cm.create_state(mch, terrain) if mch else None
    mount = (Sm, mch) if mch else None
    if foe:
        fch, at = foe
        Sf = cm.create_state(fch, terrain)
        cm.place(Sf, fch, terrain, *at)
    Sf, fch = (Sf, fch) if foe else (None, None)
    here, there, finp, pose, fpose = Facing(), Facing(), {}, None, None
    inp, minp, dt, k, tally, evsum = {}, {}, 1 / hz, 0, [0] * len(TALLY), 0.0
    bad, worst, first = 0, 0.0, None

    def call(S, ch, c):
        code = int(c[0])
        if code == 1:
            cm.enter_swim(S, ch)
        elif code == 2:
            cm.leave_swim(S, ch, terrain)
        elif code == 3:
            cm.enter_fly(S, ch)
        elif code == 4:
            cm.leave_fly(S, ch, terrain)
        elif code == 5:
            cm.enter_ladder(S, ch, ladder)
        elif code == 6:
            cm.leave_ladder(S, ch, terrain)
        elif code == 7:
            cm.grab_ledge(S, ch, c[1:4])
        elif code == 8:
            cm.place(S, ch, terrain, c[1], c[2], c[3])
        elif code == 9:
            cm.stand(S, ch, terrain)
        elif code == 10:
            cm.mount_up(S, ch, mount)
        elif code == 11:
            cm.dismount(S, ch, terrain)

    for i in range(steps):
        for c in mcalls.get(i, ()):
            call(Sm, mch, c)
        for c in calls.get(i, ()):
            call(S, ch, c)
        if mch:                                              # the mount is stepped first, then its rider
            minp = mchanges.get(i, minp)
            cm.step(Sm, mch, minp, style, terrain, dt)
            Sm.events.clear()
        if foe:                                              # the other one first
            finp = fchanges.get(i, finp)
            fpose = cm.step(Sf, fch, there.of(finp, S, ch, pose, things), style, terrain, dt)
            here.struck(Sf)
            Sf.events.clear()
        inp = changes.get(i, inp)
        pose = cm.step(S, ch, here.of(inp, Sf, fch, fpose, things) if foe or things else inp, style, terrain, dt, mount, water)
        if foe:
            there.struck(S)
        for e in S.events:
            if e["type"] in TALLY:
                tally[TALLY.index(e["type"])] += 1
            evsum += sum(flat(e, []))
        S.events.clear()
        if i % every == every - 1:
            got, want = flat(pose, []) + tally + [evsum, MODES.index(S.mode)], wants[k]
            if k in skel:
                sk = cm.rig.skeleton(ch, pose, sk)
                name, nj, nums = skel[k]
                mine = skeleton_numbers(sk)
                SKEL["samples"] += 1
                if sk["rig"]["name"] != name or len(mine) != len(nums):
                    SKEL["bad"] += 1
                    SKEL["first"] = SKEL["first"] or "%s sample %d: rig %s with %d numbers, expected %s with %d" % (os.path.basename(path), k, sk["rig"]["name"], len(mine), name, len(nums))
                else:
                    e2 = max(abs(a - b) / (1 + abs(b)) for a, b in zip(mine, nums))
                    if not e2 <= TOL:
                        SKEL["bad"] += 1
                        if SKEL["first"] is None:
                            j = max(range(len(mine)), key=lambda q: abs(mine[q] - nums[q]))
                            what = "joint %s (%s)" % (sk["rig"]["joints"][j // 2]["name"], "place" if j % 2 == 0 else "axes") if j < 2 * nj else ("parts", "draw order", "shade", "moves")[j - 2 * nj]
                            SKEL["first"] = "%s sample %d, %s: got %r, expected %r" % (os.path.basename(path), k, what, mine[j], nums[j])
                    else:
                        SKEL["worst"] = max(SKEL["worst"], e2)
            k += 1
            if len(got) != len(want):
                bad += 1
                first = first or "sample %d (t %.2f s): %d values, expected %d" % (k, (i + 1) * dt, len(got), len(want))
                continue
            err = max(abs(a - b) / (1 + abs(b)) for a, b in zip(got, want))
            if not err <= TOL:
                bad += 1
                if first is None:
                    j = max(range(len(got)), key=lambda q: abs(got[q] - want[q]))
                    first = "sample %d (t %.2f s) value %d of %d: got %r, expected %r" % (k, (i + 1) * dt, j, len(got), got[j], want[j])
            else:
                worst = max(worst, err)
    return k, bad, worst, first


def main(prefix=""):
    d = os.path.join(ROOT, "spec", "body")
    runs = total = wrong = 0
    worst = 0.0
    for name in sorted(os.listdir(d)):
        if not name.endswith(".txt") or not name.startswith(prefix):
            continue
        n, bad, w, first = play(os.path.join(d, name))
        runs += 1
        total += n
        worst = max(worst, w)
        if bad:
            wrong += 1
            print("%-24s %d of %d samples differ; first: %s" % (name[:-4], bad, n, first))
    print("Python whole body: %d replays, %d samples, %d replays wrong, largest difference %.3g" % (runs, total, wrong, worst))
    if SKEL["first"]:
        print("first skeleton difference: " + SKEL["first"])
    print("Python live skeleton: %d samples, %d wrong, largest difference %.3g" % (SKEL["samples"], SKEL["bad"], SKEL["worst"]))
    return 1 if wrong or not runs or SKEL["bad"] or not SKEL["samples"] else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else ""))
