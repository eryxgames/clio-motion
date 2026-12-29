# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""A model of a person made elsewhere, moved by the motion core (js/model.js in Python).

    from clio_motion import model, create_state, set_seed, step, STYLE
    m = model.fit(nodes, places, points)          # nodes: [(name, parent number or -1)], parents first; places: [x, y, z] at rest
    S = create_state(m.character, ground)
    pose = step(S, m.character, {"speed": 1.4}, dict(STYLE, life=1), ground, 1 / 60)
    q, t = m.pose(pose, S)                        # each node's turn from its rest (x y z w) and its place, in the character's axes

The model's own bones are measured and a character is made with those lengths, so its feet land where that body puts them.
The size: ``m.scale`` metres of the model for one of the character. A body twice as tall is stepped with dt / sqrt(scale).
``m.to_character(p)`` and ``m.from_character(p)`` take places between the two; ``m.axes`` are the model's forward, up and
right.  In Blender: tools/blender/clio_motion_live.py, Person."""
from __future__ import annotations

import math
import re

from . import hands as _hands
from .ground import create_state
from . import eased as _eased
from .kernel import clamp, ik2, lerp, smooth
from .people import set_seed

PI = math.pi
X, Y, Z = [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]
NONE = [0.0, 0.0, 0.0, 1.0]


# ---------------------------------------------------------------- vectors, quaternions (x y z w)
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


def _unit(a, other=None):
    n = _len(a)
    return _mul(a, 1 / n) if n > 1e-9 else (other or [0.0, 1.0, 0.0])


def _mix(a, b, k):
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]


def _off(a, d):
    return _sub(a, _mul(d, _dot(a, d)))


def qmul(a, b):
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]


def _qinv(q):
    return [-q[0], -q[1], -q[2], q[3]]


def turn(q, v):
    t = _mul(_cross(q, v), 2)
    return _add(_add(v, _mul(t, q[3])), _cross(q, t))


def _about(axis, angle):
    s = math.sin(angle / 2)
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(angle / 2)]


def _slerp(a, b, k):
    d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
    s = -1 if d < 0 else 1
    d = min(abs(d), 1)
    if d > 0.9995:
        ka, kb = 1 - k, k
    else:
        th = math.acos(d)
        ka, kb = math.sin((1 - k) * th) / math.sin(th), math.sin(k * th) / math.sin(th)
    o = [a[i] * ka + b[i] * kb * s for i in range(4)]
    n = math.sqrt(sum(x * x for x in o))
    return [x / n for x in o]


def _between(a, b):
    c, w = _cross(a, b), 1 + _dot(a, b)
    if w < 1e-6:
        c = _unit(_cross(a, X) if abs(a[0]) < 0.9 else _cross(a, Y))
        return [c[0], c[1], c[2], 0.0]
    n = math.sqrt(_dot(c, c) + w * w)
    return [c[0] / n, c[1] / n, c[2] / n, w / n]


def _quat(a, b, c):
    """The turn whose three columns are a, b and c (as js/glb.js: quat)."""
    tr = a[0] + b[1] + c[2]
    if tr > 0:
        s = 2 * math.sqrt(tr + 1)
        return [(b[2] - c[1]) / s, (c[0] - a[2]) / s, (a[1] - b[0]) / s, s / 4]
    if a[0] > b[1] and a[0] > c[2]:
        s = 2 * math.sqrt(1 + a[0] - b[1] - c[2])
        return [s / 4, (b[0] + a[1]) / s, (c[0] + a[2]) / s, (b[2] - c[1]) / s]
    if b[1] > c[2]:
        s = 2 * math.sqrt(1 + b[1] - a[0] - c[2])
        return [(b[0] + a[1]) / s, s / 4, (c[1] + b[2]) / s, (c[0] - a[2]) / s]
    s = 2 * math.sqrt(1 + c[2] - a[0] - b[1])
    return [(c[0] + a[2]) / s, (c[1] + b[2]) / s, s / 4, (a[1] - b[0]) / s]


def _frame(d, axis):
    x = _unit(d)
    z = _unit(_off(axis, x), _unit(_off(Z, x)) if abs(x[2]) < 0.9 else _unit(_off(X, x)))
    return _quat(x, _cross(z, x), z)


# ---------------------------------------------------------------- which bone is which
_PRE = re.compile(r"^(mixamorig\d*|meshyrig|bip0*1|bip|j_bip|j_sec|valvebiped|cc_base|def|org|rig|character\d*|armature)[\s_.\-]+", re.I)


def plain(name):
    """(side, base) of a bone's name, whoever wrote it: side 0 right, 1 left, None the middle."""
    n = re.sub(r"^.*[:|]", "", str(name))
    n = _PRE.sub("", n, count=1)
    n = re.sub(r"^mixamorig\d*", "", n, flags=re.I)
    n = re.sub(r"^bip0*1[\s_.\-]+", "", n, flags=re.I)
    n = re.sub(r"^c_", "", n, flags=re.I)
    side = None
    n = re.sub(r"[\s.\-]+", "_", re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", n).lower())
    m = re.search(r"(^|_)(left|right)(_|$|(?=[a-z]))", n)
    if m:
        side = 1 if m.group(2) == "left" else 0
        n = n[:m.start()] + m.group(1) + n[m.end():]
    else:
        m = re.search(r"(^|_)(l|r)(_|$)", n)
        if m:
            side = 1 if m.group(2) == "l" else 0
            n = n[:m.start()] + "_" + n[m.end():]
    return side, re.sub(r"^jnt|jnt$|joint$|bone$", "", n.replace("_", ""))


_SKIP = re.compile(r"twist|roll|ik|pole|helper|socket|weapon|prop|end$|tip$|top$|front$|nub$|volume|corrective|metacarpal|hair|breast|skirt|cloth|jiggle|ctrl|target")
_FINGER = re.compile(r"(thumb|index|middle|ring|pinky|little)")
_MIDDLE = ((re.compile(r"^(hips?|pelvis)$"), "hips"), (re.compile(r"^(spine|chest|upperchest|torso|abdomen|waist)\d*$"), "spine"),
           (re.compile(r"^neck\d*$"), "neck"), (re.compile(r"^head$"), "head"))
_SIDED = tuple((re.compile(p), r) for p, r in (
    (r"toe.*end|toe_?tip|toenub", "toeEnd"), (r"^(shoulder|clavicle|collar(bone)?)$", "collar"), (r"^(arm|upperarm|uparm|armupper|bicep)$", "armUpper"),
    (r"^(forearm|lowerarm|lowarm|armlower|elbow|fore)$", "armLower"), (r"^(hand|wrist|fist)$", "hand"), (r"^(upleg|upperleg|thigh|legupper|hip)$", "legUpper"),
    (r"^(leg|lowerleg|lowleg|calf|shin|leglower|knee|shank)$", "legLower"), (r"^(foot|ankle)$", "foot"), (r"^(toebase|toes?|toe0|ball|toe\d)$", "toe"), (r"^eye(ball)?$", "eye")))


def role_of(name):
    """(role, side, finger) of a bone, or None."""
    side, b = plain(name)
    if _SKIP.search(b) and "toe" not in b:
        return None
    if side is None:
        for rx, r in _MIDDLE:
            if rx.search(b):
                return r, None, None
        return None
    f = _FINGER.search(b)
    if f:
        return None if "toe" in b else ("finger", side, "pinky" if f.group(1) == "little" else f.group(1))
    for rx, r in _SIDED:
        if rx.search(b):
            return r, side, None
    return None


def _empty():
    return {"hips": None, "spine": [], "neck": [], "head": None, "eyes": [None, None], "arm": [{"fingers": []}, {"fingers": []}], "leg": [{}, {}]}


_PART = {"collar": ("arm", "collar"), "armUpper": ("arm", "upper"), "armLower": ("arm", "lower"), "hand": ("arm", "hand"),
         "legUpper": ("leg", "upper"), "legLower": ("leg", "lower"), "foot": ("leg", "foot"), "toe": ("leg", "toe")}


def _by_name(names, parents):
    b, fingers = _empty(), [{}, {}]

    def under(i, top):
        while i >= 0:
            if i == top:
                return True
            i = parents[i]
        return False
    for i, nm in enumerate(names):
        r = role_of(nm)
        if not r:
            continue
        role, side, f = r
        if role in ("hips", "head"):
            if b[role] is None:
                b[role] = i
        elif role in ("spine", "neck"):
            b[role].append(i)
        elif role == "eye":
            b["eyes"][side] = i
        elif role == "finger":
            fingers[side].setdefault(f, []).append(i)
        elif role == "toeEnd":
            b["leg"][side]["toeEnd"] = i
        else:
            limb, part = _PART[role]
            b[limb][side].setdefault(part, i)
    for k in (0, 1):
        a = b["arm"][k]
        for f in ("thumb", "index", "middle", "ring", "pinky"):
            if f in fingers[k] and a.get("hand") is not None and under(fingers[k][f][0], a["hand"]):
                a["fingers"].append({"name": f, "bones": fingers[k][f][:3]})
        if a.get("upper") is None and a.get("collar") is not None:      # an upper arm called the shoulder
            a["upper"], a["collar"] = a["collar"], None
    if b["hips"] is None and b["spine"] and b["leg"][0].get("upper") is not None and under(b["leg"][0]["upper"], b["spine"][0]):
        b["hips"] = b["spine"].pop(0)
    return b


def _by_shape(parents, at):
    """By where the bones are, for names that say nothing; at: y up."""
    n = len(parents)
    b, ids = _empty(), range(n)
    kids = [[] for _ in ids]
    for i in ids:
        if parents[i] >= 0:
            kids[parents[i]].append(i)

    def up(i):
        o = []
        while i >= 0:
            o.append(i)
            i = parents[i]
        return o

    def fork(a, c):
        uc = up(c)
        return next((x for x in up(a) if x in uc), -1)

    def chain(frm, to):
        u = up(to)
        return u[:u.index(frm)][::-1]

    def longest(c, m):
        c = list(c)
        while len(c) > m + 1:
            best = min(range(1, len(c) - 1), key=lambda k: min(_len(_sub(at[c[k]], at[c[k - 1]])), _len(_sub(at[c[k + 1]], at[c[k]]))))
            del c[best]
        return c
    leaves = [i for i in ids if not kids[i]]
    lo, hi = min(p[1] for p in at), max(p[1] for p in at)
    H, mid = hi - lo, sum(p[0] for p in at) / n

    def best(lst, f):
        lst = list(lst)
        return max(lst, key=f) if lst else -1
    feet = [best((i for i in leaves if s * (at[i][0] - mid) > 0 and at[i][1] < lo + 0.15 * H), lambda i: -at[i][1]) for s in (-1, 1)]
    hands = [best((i for i in leaves if s * (at[i][0] - mid) > 0.1 * H and at[i][1] > lo + 0.3 * H), lambda i, s=s: s * at[i][0]) for s in (-1, 1)]
    top = best((i for i in leaves if abs(at[i][0] - mid) < 0.08 * H), lambda i: at[i][1])
    if feet[0] < 0 or feet[1] < 0:
        return b
    b["hips"] = fork(feet[0], feet[1])
    if b["hips"] < 0:
        b["hips"] = None
        return b
    fz = 0.0
    for k in (0, 1):
        c = chain(b["hips"], feet[k])
        fz += at[c[-1]][2] - at[c[-2]][2] if len(c) > 2 else 1
    front = 1 if fz >= 0 else -1
    for k, s in enumerate((-1, 1)):
        c, leg = chain(b["hips"], feet[k]), b["leg"][1 if s * front > 0 else 0]
        a = len(c) - 1
        while a > 1 and at[c[a]][1] < lo + 0.06 * H and at[c[a - 1]][1] < lo + 0.2 * H:
            a -= 1
        g = longest(c[:a + 1], 2)
        if len(g) == 3:
            leg["upper"], leg["lower"], leg["foot"] = g
        if a + 1 < len(c):
            leg["toe"] = c[a + 1]
    if top >= 0 and hands[0] >= 0 and hands[1] >= 0:
        chest = fork(hands[0], hands[1])
        b["spine"], nk = chain(b["hips"], chest), chain(chest, top)
        if nk:
            b["head"] = nk[-2] if len(nk) > 2 else nk[-1]
            b["neck"] = nk[:nk.index(b["head"])]
        for k, s in enumerate((-1, 1)):
            c, a = chain(chest, hands[k]), b["arm"][1 if s * front > 0 else 0]
            w = next((j for j, i in enumerate(c) if len(kids[i]) > 1), -1)      # fingers begin where the chain forks
            if w > 1:
                c = c[:w + 1]
            if len(c) > 3:
                a["collar"], c = c[0], longest(c[1:], 2)
            else:
                c = longest(c, 2)
            for part, i in zip(("upper", "lower", "hand"), c):
                a[part] = i
    return b


def _gaps(b):
    out = [r for r, x in (("hips", b["hips"]), ("spine", b["spine"] or None), ("head", b["head"])) if x is None]
    for k, s in enumerate(("right", "left")):
        out += ["%s leg: %s" % (s, p) for p in ("upper", "lower", "foot", "toe") if b["leg"][k].get(p) is None]
        out += ["%s arm: %s" % (s, p) for p in ("upper", "lower", "hand") if b["arm"][k].get(p) is None]
    return out


def _core(b):
    return b["hips"] is not None and all(leg.get(p) is not None for leg in b["leg"] for p in ("upper", "lower", "foot"))


# ---------------------------------------------------------------- the model
class Model:
    """What :func:`fit` makes: ``character``, ``scale``, ``bones``, ``missing``, ``measures``, ``rest`` (the places in the
    character's axes), ``height`` (None with no surface given), and :meth:`pose`."""

    def __init__(self, names, parents, bones, rest, measures, character, scale, axes, origin, height, by_shape):
        self.names, self.parents, self.bones, self.rest, self.measures, self.character = names, parents, bones, rest, measures, character
        self.scale, self.axes, self.origin, self.height, self.by_shape, self.missing = scale, axes, origin, height, by_shape, _gaps(bones)
        self._ready()

    def to_character(self, p):
        d = _sub(p, self.origin)
        return [_dot(d, a) / self.scale for a in self.axes]

    def from_character(self, p):
        o = self.origin
        for a, x in zip(self.axes, p):
            o = _add(o, _mul(a, x * self.scale))
        return o

    def state(self, ground, seed=0):
        S = create_state(self.character, ground)
        if seed:
            set_seed(S, seed)
        return S

    def hands(self, pose, S=None, life=None):
        """What the two hands do (hands.py); kept with the state, so that one model can be many people.  life: how restless
        hands with nothing to do are (S.life_now, or 1)."""
        if S is None:
            return _hands.step(_hands.create(0), pose)
        seed = getattr(S, "seed", 0) or 0
        if getattr(S, "hands", None) is None or S.hands["seed"] != seed:
            S.hands = _hands.create(seed)
        return _hands.step(S.hands, pose, S, getattr(S, "life_now", 1.0) if life is None else life)

    # rest frames: a direction and the axis its next joint bends about
    def _ready(self):
        b, p0, R0 = self.bones, self.rest, {}
        for k in (0, 1):
            leg = b["leg"][k]
            hip, kn, an = p0[leg["upper"]], p0[leg["lower"]], p0[leg["foot"]]
            R0["u%d" % k], R0["l%d" % k] = _frame(_sub(kn, hip), Z), _frame(_sub(an, kn), Z)
            toe = leg.get("toe")
            R0["f%d" % k] = _about(Y, clamp(math.atan2(p0[toe][2] - an[2], p0[toe][0] - an[0]), -0.7, 0.7) if toe is not None else 0)
            a = b["arm"][k]
            if a.get("upper") is None or a.get("lower") is None or a.get("hand") is None:
                continue
            du, df = _unit(_sub(p0[a["lower"]], p0[a["upper"]])), _unit(_sub(p0[a["hand"]], p0[a["lower"]]))
            nx, mid = _cross(du, _hang(du, Y, X)), None
            R0["au%d" % k], R0["al%d" % k] = _frame(du, nx), _frame(df, nx)
            for f in a["fingers"]:
                if f["name"] == "middle" or f["name"] == "index" and mid is None:
                    mid = f["bones"][0]
            dh = _unit(_sub(p0[mid], p0[a["hand"]])) if mid is not None else df
            a["palm"], a["along"] = _unit(_off(turn(_between([0, -1, 0], du), [0, 0, 1 if k else -1]), dh)), dh
            a["out"] = _cross(dh, a["palm"]) if not k else _mul(_cross(dh, a["palm"]), -1)          # towards the thumb
            # how each finger is bent and spread at rest, so that what it is told to do is the angle it has in the end
            for f in a["fingers"]:
                bo = f["bones"]
                seg = [_unit(_sub(p0[y], p0[x])) for x, y in zip(bo, bo[1:])]
                kid = next((i for i, pr in enumerate(self.parents) if pr == bo[-1]), None)
                tip = _sub(p0[kid], p0[bo[-1]]) if kid is not None else None
                seg.append(_unit(tip) if tip and _len(tip) > 1e-4 else seg[-1] if seg else dh)
                fl = [math.atan2(_dot(d, a["palm"]), _dot(d, dh)) for d in seg]
                f["seg"], f["rest"] = seg, [fl[0]] + [y - x for x, y in zip(fl, fl[1:])]
                f["side"], f["axis"] = math.atan2(_dot(seg[0], a["out"]), max(_dot(seg[0], dh), 0.2)), _unit(_cross(seg[0], a["palm"]))
        self.R0, self.hip_mid = R0, _mul(_add(p0[b["leg"][0]["upper"]], p0[b["leg"][1]["upper"]]), 0.5)

    def pose(self, pose, S=None):
        """The pose given to the model's bones: ``(q, t)``, each node's turn from its rest and its place."""
        b, p0, par, F, R0, n = self.bones, self.rest, self.parents, self.measures, self.R0, len(self.parents)
        q, t, put, place = [None] * n, [None] * n, {}, {}
        ns, nn = len(b["spine"]), len(b["neck"])
        u, hd = pose.get("u") or Y, pose.get("heading") or 0
        fw = [math.cos(hd), 0.0, math.sin(hd)]
        rt = [-fw[2], 0.0, fw[0]]
        side, legs = pose.get("side") or rt, pose["legs"]
        run = (S.stats.get("run") if isinstance(S.stats, dict) else None) if S is not None and getattr(S, "stats", None) else None
        run = run if run is not None else (S.gait.run if S is not None and getattr(S, "gait", None) is not None else 0) or 0
        v = S.v if S is not None else 0
        # the hips: they turn and tip with the legs, and lean a third as much as the back
        hs = _unit(_sub(legs[0]["hip"], legs[1]["hip"]), rt) if len(legs) > 1 else rt
        grounded = not pose.get("climbing") and not pose.get("swimming") and not pose.get("down") and abs(u[1]) > 0.5
        hu = _unit(_off(_unit(_add(_mul(Y, 0.65), _mul(u, 0.35))) if grounded else u, hs))
        hf = _cross(hu, hs)
        qh = _frame(hf, hs)
        cu = _unit(_sub(_mul(u, 1.25), _mul(hu, 0.25)))
        cs, breath = _unit(_off(side, cu)), 0.0
        if S is not None and not pose.get("down"):
            br = getattr(S, "breath", None)
            if br is None:
                br = S.breath = {"at": 0.0, "t": None}
            if br["t"] is not None and S.t > br["t"]:
                br["at"] += (S.t - br["t"]) * lerp(0.25, 0.75, clamp(run + 0.15 * (v or 0), 0, 1))
            br["t"] = S.t
            breath = math.sin(2 * PI * br["at"]) * lerp(0.012, 0.03, run)
        qc = qmul(_frame(_cross(cu, cs), cs), _about(Z, breath))
        put[b["hips"]], place[b["hips"]] = qh, _add(pose["root"], turn(qh, _sub(p0[b["hips"]], self.hip_mid)))
        for i in range(ns):
            put[b["spine"][i]] = _slerp(qh, qc, (i + 1) / ns)
        top = qc if ns else qh
        # the head, and the neck's share of its turn
        gz, hz = pose.get("gaze") or fw, pose.get("hside") or side
        qd = _frame(gz, hz)
        for i in range(nn):
            put[b["neck"][i]] = _slerp(top, qd, 0.45 * (i + 1) / nn)
        if b["head"] is not None:
            put[b["head"]] = qd
        if pose.get("look") and (b["eyes"][0] is not None or b["eyes"][1] is not None):
            le = turn(_qinv(qd), pose["look"])
            ey, ep = clamp(math.atan2(le[2], le[0]), -0.5, 0.5), clamp(math.asin(clamp(le[1], -1, 1)), -0.35, 0.35)
            for e in b["eyes"]:
                if e is not None:
                    put[e] = qmul(qd, qmul(_about(Y, -ey), _about(Z, ep)))
        # legs: the thigh and the shin from the pose's joints, the hinge across them; the foot by its sole
        for k in (0, 1):
            L, leg = legs[k], b["leg"][k]
            th, sh = _unit(_sub(L["knee"], L["hip"])), _unit(_sub(L["ankle"], L["knee"]))
            hx = _cross(sh, th)
            bent = _len(hx)
            hin = _unit(_cross(th, turn(_between(_mul(hu, -1), th), hf)))
            if bent > 0.02:
                hb = _mul(hx, 1 / bent)
                if _dot(hb, hs) < 0 and bent < 0.3:
                    hb = hin
                hin = _unit(_mix(hin, hb, smooth(0.05, 0.35, bent)), hs)
            put[leg["upper"]], put[leg["lower"]] = qmul(_frame(th, hin), _qinv(R0["u%d" % k])), qmul(_frame(sh, hin), _qinv(R0["l%d" % k]))
            if L.get("heel") and L.get("toe"):
                fd = _unit(_sub(L["ball"], L["heel"]))
                flat = [fd[0], 0.0, fd[2]]
                fl, kf = _len(flat), _cross(Y, hin)
                kf = _unit([kf[0], 0.0, kf[2]], fw)
                if _dot(flat, kf) < 0:                      # past the vertical the sole looks back
                    flat = _mul(flat, -1)
                flat = _unit(_mix(kf, _unit(flat), smooth(0.1, 0.4, fl)), kf) if fl > 0.02 else kf
                fs, td = [-flat[2], 0.0, flat[0]], _unit(_sub(L["toe"], L["ball"]))
                qf, qt = _frame(fd, fs), _frame(td, fs)
                put[leg["foot"]] = qmul(qf, R0["f%d" % k])
                if leg.get("toe") is not None:
                    put[leg["toe"]] = qmul(qt if _dot(td, fd) > 0.2 else qf, R0["f%d" % k])
                    if S is not None and getattr(S, "eased", None):
                        put[leg["toe"]] = qmul(put[leg["foot"]], _eased.turn(S, "t%d" % k, qmul(_qinv(put[leg["foot"]]), put[leg["toe"]]), 0.8))
            else:
                put[leg["foot"]] = put[leg["lower"]]
        i = par[b["hips"]]
        while i >= 0:                                       # an armature, a root: they stay
            put[i] = NONE
            i = par[i]
        two, cf, ct, cz = pose.get("hands") or self.hands(pose, S), turn(top, X), turn(top, Y), turn(top, Z)
        first = {}
        for k in (0, 1):
            if "au%d" % k in R0:
                a = b["arm"][k]
                first[a["collar"] if a.get("collar") is not None else a["upper"]] = k

        def arm(k, i0):
            a, arms = b["arm"][k], pose.get("arms")
            if not arms:
                return
            ap, sg, pr = arms[k], -1 if k else 1, par[i0]
            give = None                                     # how far the shoulder is from its place: up and round the butt of a gun, or driven back by it
            if grounded and pose.get("side"):
                give = _sub(ap["shoulder"], _add(_add(pose["chest"], _mul(u, -0.04)), _mul(pose["side"], sg * self.character["torso"]["shoulderW"])))
                give = give if _len(give) <= 0.12 else None
            du = _unit(_sub(ap["elbow"], ap["shoulder"]), [0, -1, 0])
            df = _unit(_sub(ap["hand"], ap["elbow"]), du)
            qp = (q[pr] if pr >= 0 else None) or top
            if a.get("collar") is not None:                 # up with a raised arm, forward with one that reaches
                rise = 0.33 * smooth(0, 1.2, math.acos(clamp(_dot(du, _mul(ct, -1)), -1, 1)) - 0.5) * 0.9 + 1.2 * max(breath, 0)
                reach = 0.16 * clamp(_dot(du, cf), -1, 1)
                put[a["collar"]] = qmul(qmul(_about(ct, sg * reach), _about(cf, -sg * rise)), top)
                if give:
                    c0 = turn(put[a["collar"]], _sub(p0[a["upper"]], p0[a["collar"]]))
                    put[a["collar"]] = qmul(_between(_unit(c0), _unit(_add(c0, give))), put[a["collar"]])
                cp = _add(t[pr], turn(qp, _sub(p0[a["collar"]], p0[pr])))
                sh0 = _add(cp, turn(put[a["collar"]], _sub(p0[a["upper"]], p0[a["collar"]])))
            else:
                sh0 = _add(t[pr], turn(qp, _sub(p0[a["upper"]], p0[pr])))
            hh, lu, lw = two[k], F["armUpper"], F["armLower"]
            h, el = hh["at"], _add(ap["elbow"], _sub(sh0, ap["shoulder"]))
            hand = _add(el, _mul(df, lw))
            if h < 1 and grounded and F.get("wide"):        # a free arm stays outside the body, however wide that is
                out, w = 0.0, F["wide"]
                for e in (el, hand):
                    r = _sub(e, pose["root"])
                    at = (_dot(r, ct) - F["wideFrom"]) / (F["wideTo"] - F["wideFrom"]) * len(w) - 0.5
                    if at < -1 or at > len(w) - 2:
                        continue
                    j0 = int(clamp(math.floor(at), 0, len(w) - 1))
                    j1 = min(j0 + 1, len(w) - 1)
                    need = lerp(w[j0], w[j1], clamp(at - j0, 0, 1)) * math.sqrt(max(0, 1 - math.pow(clamp(_dot(r, cf) / 0.24, -1, 1), 2))) + F["armR"] + 0.005
                    have = sg * _dot(r, cz)
                    if need > have:
                        out = max(out, math.atan2(need - have, max(abs(_dot(_sub(e, sh0), ct)), 0.12)))
                if out > 0:
                    qo = _about(cf, -sg * min(out, 0.8) * (1 - h))
                    el, hand = _add(sh0, turn(qo, _sub(el, sh0))), _add(sh0, turn(qo, _sub(hand, sh0)))
            # the hand is laid so that what it holds is in the fingers' grasp and not at the wrist: worked out, and again from the result
            F19, across, grasp, held, loose = hh["f"], _unit(_cross(a["along"], a["palm"])), _hands.GRASP.get(hh["kind"]) if h > 0 else None, ap["hand"], hand
            if h > 0:
                hand = _mix(loose, _sub(held, _mul(df, 0.9 * F["palm"])), h)
            # An arm all but straight has no hinge to go by, and what is worked out for it can turn over from one moment to the next. An upper arm
            # does not: it goes round its own length no faster than so many radians a second.
            RL = S.eased.roll if S is not None and getattr(S, "eased", None) else None
            was1 = RL[k] if RL else None
            gone = S.now - was1[0] if was1 else 1
            slow = RL is not None and -1e-9 < gone < 0.1 and S.eased.k > 0

            def roll(h1, d):
                pp = _unit(_off(turn(top, was1[1]), d), h1)
                an, mx = math.atan2(_dot(_cross(pp, h1), d), _dot(pp, h1)), 16 * gone
                return h1 if abs(an) <= mx else turn(_about(d, -mx if an < 0 else mx), pp)
            for turns in range(5 if grasp else 1):
                mid, end = ik2(sh0, hand, lu, lw, _sub(el, _mix(sh0, hand, 0.5)))
                du, df = _unit(_sub(mid, sh0)), _unit(_sub(end, mid))
                # the hinge of the elbow: from the bend itself; for an arm nearly straight, from the way an arm in that direction bends
                hx = _cross(du, df)
                bent, hin = _len(hx), _unit(_cross(du, _hang(du, ct, cf)))
                if bent > 0.02:
                    hin = _unit(_mix(hin, _mul(hx, 1 / bent), smooth(0.08, 0.4, bent)), hin)
                if slow:
                    hin = roll(hin, du)
                # the palm: a little back when the arm hangs; the more level the forearm, the more the thumb is on top; round something held, along it
                q2, level, thumb0 = qmul(_frame(df, hin), _qinv(R0["al%d" % k])), smooth(0.25, 0.8, _len(_off(df, ct))), _cross(hin, df)

                def towards(d, df=df, thumb0=thumb0):
                    e = _off(d, df)
                    return clamp(math.atan2(_dot(_cross(thumb0, e), df), _dot(thumb0, e)), -1.5, 1.5) if _len(e) > 1e-6 else 0
                pro = towards(ct) * level - sg * (0.35 + 0.40 * (S.manner["fist"] if S is not None and getattr(S, "manner", None) else 0)) * (1 - level) * (1 - h)
                if hh["thumb"] and h > 0:
                    pro = lerp(pro, towards(hh["thumb"]), h * smooth(0.15, 0.5, _len(_off(_unit(hh["thumb"]), df))))
                qw = qmul(_about(df, pro), q2)
                if grasp and turns < 4:
                    at = turn(qmul(qw, _about(across, F19[18])), _add(_mul(a["along"], grasp[0] * F["palm"]), _mul(a["palm"], grasp[1] * F["palm"])))
                    hand = _mix(hand, _mix(loose, _sub(held, at), h), 0.65 if turns else 1)
            if RL is not None and (not was1 or gone > 0 or not slow):
                RL[k] = (S.now, turn(_qinv(top), hin))
            # The turn is made along the forearm, from nothing at the elbow to all of it at the wrist: a bone turns as one, so the hand has the most
            # of it, and a bent elbow the least. An arm all but straight turns from the shoulder, too.
            folded = math.acos(clamp(_dot(du, df), -1, 1))
            whole = 0.45 * pro * h * (1 - smooth(0.15, 0.7, folded))
            put[a["upper"]] = qmul(_about(du, whole), qmul(_frame(du, hin), _qinv(R0["au%d" % k])))
            put[a["lower"]] = qmul(_about(df, whole + (pro - whole) * lerp(0.5, 0.25, smooth(0.4, 1.4, folded))), q2)
            wv = math.sin(2 * PI * (S.phase + 0.5 * k) + 0.6) * 0.10 * (1 - h) * clamp((v or 0) / 1.2, 0, 1) if S is not None and not pose.get("down") else 0
            put[a["hand"]] = qmul(qw, _about(across, F19[18] + wv))
            if S is not None and getattr(S, "eased", None):      # where the elbow or the grip has changed its mind, that is taken gently (eased.py)
                tq = _qinv(top)
                for nm, part, fl in (("u", "upper", 0.5), ("l", "lower", 0.6), ("h", "hand", 0.8)):
                    put[a[part]] = qmul(top, _eased.turn(S, nm + str(k), qmul(tq, put[a[part]]), fl))
            hq = put[a["hand"]]
            for f in a["fingers"]:
                bo = f["bones"]
                if f["name"] == "thumb":                    # where it lies, then its two bends, across the palm
                    d = _unit(_add(_add(_mul(a["along"], F19[13]), _mul(a["out"], F19[14])), _mul(a["palm"], F19[15])))
                    bend, done, more = _unit(_cross(d, _unit(_add(_mul(a["palm"], 0.15), _mul(a["out"], -1))))), _between(f["seg"][0], d), 0 if len(bo) > 2 else 1
                    put[bo[0]] = qmul(hq, done)
                    for e in range(1, len(bo)):
                        stay = _between(turn(done, f["seg"][e]), turn(done, f["seg"][e - 1]))
                        done = qmul(_about(bend, F19[15 + min(e + more, 2)]), qmul(stay, done))
                        put[bo[e]] = qmul(hq, done)
                    continue
                c, fan = {"index": (0, 0.075), "middle": (3, 0), "ring": (6, -0.075), "pinky": (9, -0.165)}[f["name"]]
                b1, b2, b3, fan = F19[c], F19[c + 1], F19[c + 2], fan * F19[12]
                if len(bo) == 2:
                    b2 += 0.6 * b3
                elif len(bo) == 1:
                    b1 += 0.6 * (b2 + b3)
                acc = put[bo[0]] = qmul(qmul(hq, _about(across, b1 - f["rest"][0])), _about(a["palm"], (-1 if k else 1) * -(fan - f["side"])))
                for e in range(1, len(bo)):
                    acc = put[bo[e]] = qmul(acc, _about(f["axis"], (b2 if e == 1 else b3) - f["rest"][e]))
        # behind the sights of a gun: the neck takes the head to where the pose has it, all of it from its root
        ck = pose.get("cheek") or 0 if b["head"] is not None and pose.get("hside") and not pose.get("down") else 0
        seat = _sub(pose["head"], _mul(_cross(pose["hside"], pose["gaze"]), 0.08)) if ck > 0 else None
        for i in range(n):
            if i in first:
                arm(first[i], i)
            pr = par[i]
            if ck > 0 and nn and i == b["neck"][0]:
                n0 = _add(t[pr], turn(q[pr], _sub(p0[i], p0[pr]))) if pr >= 0 else p0[i]
                hn, chain = n0, b["neck"] + [b["head"]]
                for e in range(nn):
                    hn = _add(hn, turn(put[chain[e]], _sub(p0[chain[e + 1]], p0[chain[e]])))
                qn = _slerp(NONE, _between(_unit(_sub(hn, n0)), _unit(_sub(seat, n0))), ck)
                for e in range(nn):
                    put[chain[e]] = qmul(qn, put[chain[e]])
            q[i] = put.get(i) or (q[pr] if pr >= 0 else NONE)
            t[i] = place.get(i) or (_add(t[pr], turn(q[pr], _sub(p0[i], p0[pr]))) if pr >= 0 else p0[i])
            if ck > 0 and i == b["head"]:
                h3 = _sub(seat, t[i])
                t[i] = _add(t[i], _mul(h3, ck * min(1, 0.03 / max(_len(h3), 1e-6))))
        return q, t


def _hang(d, u, f):
    return turn(_between(_mul(u, -1), d), f)


def _most(a, f):
    a = sorted(a)
    return a[min(len(a) - 1, int(math.floor(f * len(a))))] if a else 0


def _measure(b, p0, parents, base, points):
    """A body's lengths, in the character's metres. points: [(place, node)], in the character's axes."""
    def d(a, c):
        return _len(_sub(p0[a], p0[c]))

    def two(f):
        return (f(0) + f(1)) / 2
    legs, arms, bf, bt = b["leg"], b["arm"], base["legs"][0]["foot"], base["torso"]
    part = {b["hips"]: "body"}
    part.update((x, "body") for x in b["spine"])
    part.update((x, "neck") for x in b["neck"])
    if b["head"] is not None:
        part[b["head"]] = "head"
    for k in (0, 1):
        for key, nm in (("collar", "body"), ("upper", "arm%d" % k), ("lower", "fore%d" % k), ("hand", "hand%d" % k)):
            if arms[k].get(key) is not None:
                part[arms[k][key]] = nm
        part[legs[k]["upper"]], part[legs[k]["lower"]], part[legs[k]["foot"]] = "thigh%d" % k, "shank%d" % k, "foot%d" % k
        if legs[k].get("toe") is not None:
            part[legs[k]["toe"]] = "foot%d" % k
    own = {}

    def part_of(x):
        if x not in own:
            y = x
            while y >= 0 and y not in part:
                y = parents[y]
            own[x] = part[y] if y >= 0 else ""
        return own[x]
    pts = [(p, part_of(j)) for p, j in points]
    ank = two(lambda k: p0[legs[k]["foot"]][1])
    to = two(lambda k: math.hypot(p0[legs[k]["toe"]][0] - p0[legs[k]["foot"]][0], p0[legs[k]["toe"]][2] - p0[legs[k]["foot"]][2])) if all(x.get("toe") is not None for x in legs) else None
    tip, heel = -1e9, 1e9
    for p, g in pts:
        if g in ("foot0", "foot1"):
            x = p[0] - p0[legs[int(g[4])]["foot"]][0]
            tip = max(tip, x)
            if p[1] < max(0.05, 0.5 * ank):
                heel = min(heel, x)
    whole = to is None or tip > -1e8 and to < 0.42 * tip       # a foot in one piece turns over its tip
    fb = clamp(to, 0.04, 0.6) if not whole else clamp(0.86 * tip, 0.04, 0.6) if tip > 0 else bf["fb"]
    # a robot's or a toy's feet can be half as long as its legs: the upper limits are only there for a bone out of place
    foot = {"ah": clamp(ank, 0.03, 0.6), "fb": fb, "toe": clamp(tip - fb, 0.02, 0.3) if tip > -1e8 else bf["toe"], "hb": clamp(-heel, 0.0, 0.5) if heel < 1e8 else bf["hb"],
            "heelLift": bf["heelLift"], "strike": bf["strike"]}
    hip_y, hip_w = two(lambda k: p0[legs[k]["upper"]][1]), clamp(two(lambda k: abs(p0[legs[k]["upper"]][2])), 0.05, 0.6)
    has = all(a.get(x) is not None for a in arms for x in ("upper", "lower", "hand"))
    sh_y = two(lambda k: p0[arms[k]["upper"]][1]) if has else p0[b["neck"][0]][1] - 0.05 if b["neck"] else hip_y + bt["len"] - 0.04
    torso = clamp(sh_y - hip_y + 0.04, 0.3, 0.85)
    head_y = p0[b["head"]][1] + 0.08 if b["head"] is not None else hip_y + torso + bt["neck"] + 0.7 * bt["headR"]
    out = {"hipY": hip_y, "hipW": hip_w, "legUpper": two(lambda k: d(legs[k]["lower"], legs[k]["upper"])), "legLower": two(lambda k: d(legs[k]["foot"], legs[k]["lower"])),
           "foot": foot, "torso": torso, "neck": clamp(head_y - hip_y - torso - 0.7 * bt["headR"], 0.03, 0.3),
           "shoulderW": clamp(two(lambda k: abs(p0[arms[k]["upper"]][2])), 0.08, 0.4) if has else bt["shoulderW"],
           "armUpper": two(lambda k: d(arms[k]["lower"], arms[k]["upper"])) if has else base["arms"]["upper"],
           "armLower": two(lambda k: d(arms[k]["hand"], arms[k]["lower"])) if has else base["arms"]["lower"]}
    # where the neck begins, from the point between the shoulders, and how long it is up to the head
    n0 = p0[b["neck"][0]] if b["neck"] else None
    out["nape"] = ({"x": n0[0], "y": n0[1] - hip_y - torso, "r": d(b["head"], b["neck"][0])} if n0 and b["head"] is not None and d(b["head"], b["neck"][0]) > 0.03
                   else {"x": 0, "y": 0, "r": out["neck"] + 0.7 * bt["headR"] - 0.08})
    # how far out the body reaches at each height, and how thick the arms and the legs are
    N, y0, y1 = 16, 0.5 * hip_y, sh_y
    wide, fat = [[] for _ in range(N)], {"fore": [], "shank": []}
    for p, g in pts:
        if g in ("body", "thigh0", "thigh1"):
            k = math.floor((p[1] - y0) / (y1 - y0) * N)
            if 0 <= k < N:
                wide[k].append(abs(p[2]))
        elif g.startswith(("fore", "shank")):
            s = int(g[-1])
            if g[0] == "f" and arms[s].get("hand") is None:       # an arm that ends in a gun has no hand
                continue
            a, c = (p0[arms[s]["lower"]], p0[arms[s]["hand"]]) if g[0] == "f" else (p0[legs[s]["lower"]], p0[legs[s]["foot"]])
            ax, r = _unit(_sub(c, a)), _sub(p, a)
            if 0.3 < _dot(r, ax) / max(_len(_sub(c, a)), 1e-6) < 0.9:
                fat[g[:-1]].append(_len(_off(r, ax)))
    out["wide"] = [_most(a, 0.98) for a in wide]
    out["wideFrom"], out["wideTo"] = y0 - hip_y, y1 - hip_y
    mids = []
    for k in (0, 1):
        f = next((x for w in ("middle", "index") for x in arms[k]["fingers"] if x["name"] == w), None)
        if f and arms[k].get("hand") is not None:
            mids.append(d(f["bones"][0], arms[k]["hand"]))
    out["palm"] = clamp(sum(mids) / len(mids) if mids else 0.36 * out["armLower"], 0.05, 0.14)
    out["armR"], out["thick"] = clamp(_most(fat["fore"], 0.7) or 0.045, 0.02, 0.12), clamp(_most(fat["shank"], 0.6) or base["thick"], 0.035, 0.085)
    return out


def fit(nodes, places, points=(), base="person", up=(0.0, 1.0, 0.0), roles=None):
    """A :class:`Model` from a skeleton. nodes: ``[(name, parent)]``, parents before children, -1 for none; places: where
    each is at rest; points: ``[(x, y, z, node)]``, corners of the surface at rest with the node that carries most of each
    (some thousands are enough; with none the body's width and soles are guessed); up: which way is up there; base: the
    character it is made from; roles: ``{"head": "a bone's name", "arm.0.upper": ...}`` for names that say nothing."""
    from . import characters
    names, parents, at, up = [x[0] for x in nodes], [x[1] for x in nodes], [[float(c) for c in p] for p in places], _unit(list(up))
    b, shape = _by_name(names, parents), None
    if not _core(b) or b["arm"][0].get("upper") is None:
        flat = at if up[1] > 0.9 else [[p[0], p[2], -p[1]] for p in at] if up[2] > 0.9 else [[p[0], -p[2], p[1]] for p in at] if up[2] < -0.9 else [[p[1], p[0], -p[2]] for p in at]
        shape = _by_shape(parents, flat)
        if not _core(b) or _core(shape) and len(_gaps(shape)) < len(_gaps(b)):
            b = shape
        else:
            shape = None
    for r, nm in (roles or {}).items():
        if nm in names:
            w, o = r.split("."), b
            for x in w[:-1]:
                o = o[int(x) if x.isdigit() else x]
            o[int(w[-1]) if w[-1].isdigit() else w[-1]] = names.index(nm)
    if not _core(b):
        raise ValueError("The skeleton is not one of a person that can be read: no %s. Its bones: %s" % (", ".join(_gaps(b)[:4]), ", ".join(names[:12])))
    way, i = set(), b["head"] if b["head"] is not None else b["arm"][0].get("upper")
    while i is not None and i >= 0:
        way.add(i)
        i = parents[i]
    b["spine"], b["neck"] = sorted(x for x in b["spine"] if x in way), [x for x in b["neck"] if x in way]
    legs = b["leg"]
    hr, hl = at[legs[0]["upper"]], at[legs[1]["upper"]]
    right = _unit(_off(_sub(hr, hl), up))
    fwd, bc = _cross(up, right), characters()[base]
    bl = bc["legs"][0]
    scale = sum(_len(_sub(at[x["lower"]], at[x["upper"]])) + _len(_sub(at[x["foot"]], at[x["lower"]])) for x in legs) / 2 / (bl["upper"] + bl["lower"])
    s, hs = 1 / scale, [p[0] * up[0] + p[1] * up[1] + p[2] * up[2] for p in points]
    low = min(hs) if hs else min(_dot(at[legs[0]["foot"]], up), _dot(at[legs[1]["foot"]], up)) - 0.08 * scale
    o0 = _add(_off(_mul(_add(hr, hl), 0.5), up), _mul(up, low))

    def lib(p):
        d = _sub(p, o0)
        return [_dot(d, fwd) * s, _dot(d, up) * s, _dot(d, right) * s]
    p0 = [lib(p) for p in at]
    F = _measure(b, p0, parents, bc, [(lib(p), int(p[3])) for p in points])
    ch = dict(bc)
    ch["label"] = "Model"
    ch["legs"] = [dict(bc["legs"][k], upper=F["legUpper"], lower=F["legLower"], attach=[0, 0, (-1 if k else 1) * F["hipW"]],
                       rest=[bl["rest"][0], (-1 if k else 1) * max(F["hipW"], 0.075)], foot=F["foot"]) for k in (0, 1)]
    ch["torso"] = dict(bc["torso"], len=F["torso"], neck=F["neck"], shoulderW=F["shoulderW"])
    ch["nape"] = F["nape"]
    ch["arms"] = dict(bc["arms"], upper=F["armUpper"], lower=F["armLower"] + 0.9 * F["palm"])      # the core's hand is where things are held: in the palm
    da = F["foot"]["ah"] - bl["foot"]["ah"]
    ch["L"], ch["rootHeight"], ch["thick"] = bc["L"] + da, bc["rootHeight"] + da, F["thick"]
    return Model(names, parents, b, p0, F, ch, scale, (fwd, up, right), o0, max(hs) - low if hs else None, shape is not None)
